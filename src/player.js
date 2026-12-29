import { HS } from './scale.js'; // the small map
import { FLOAT_OFFSET, LENGTH } from './canoe.js';
import { onboarding } from './onboarding.js'; // r3 replay: no canoe to swim to before the staff talk lends one
import { resample, PUNCHEON_TOP, yardBlocked } from './props.js';
import { KIND, BOARDWALK, mireAt, trailMireAt } from './land.js'; // the wetlands underfoot
import { brushAt } from './thicket.js'; // the density round: the brush in the way
import { snowDepthHere } from './snow.js'; // the snow round: wading the pack
import { clamp, lerp, smoothstep } from './rng.js';
import { windHeight } from './waves.js';
import { GROUND, surfaceAt } from './terrain-build.js';
import { HULL, keelAt, section, SEATS, floorAt } from './hull.js'; // (wetlands round 2: SEATS, floorAt, the haul's walk through the hull)
import { bodyYaw } from './poses.js';
import { paceOf, LIFE, CANOE, MAX_LAPSE, SWIM_LAPSE, canoeLapse, footSeen, PADDLE_PHYS } from './pace.js';
import { burnLook } from './burns.js';
import { CarryBalance, BALANCE } from './balance.js'; // the canoe's balance on the shoulders (the owner, 2026-10-31)
import { fmtDist } from './units.js';
import { hold } from './hold.js'; // the wetlands round: the haul over a beaver dam is a held E
import { DAM, lowWater, brookWater, damShape } from './creeks.js'; import { isFlowage } from './water-build.js'; // the beaver dams, the low creeks of late summer, the brooks underfoot

export class Input {
  constructor() {
    this.down = new Set(); this.once = new Set();
    this.paused = false; // a panel is open: keys are not the paddle's
    window.addEventListener('keydown', (e) => { if (e.target && e.target.tagName === 'SELECT') return; if (e.repeat) return; this.down.add(e.code); this.once.add(e.code); if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); });
    window.addEventListener('keyup', (e) => this.down.delete(e.code));
    window.addEventListener('blur', () => this.down.clear());
  }
  held(...codes) { return !this.paused && codes.some((c) => this.down.has(c)); }
  pressed(code) { const p = this.once.has(code); this.once.delete(code); return p && !this.paused; }
  endFrame() { this.once.clear(); }
}

// The paddle at life pace (pace.js LIFE): a steady stroke holds 1.6 m/s (5.8 km an hour, a tripper's steady cruise)
// with the aluminium canoe and the ash paddle, Shift 2.0; about 57 strokes a minute of 1.6 m each. (It had been 1.11 m/s,
// a dawdle of 1.2 m strokes, the owner, 2026-10-23.) The thrust is pulsed over the first half of each stroke, so its mean
// is accel / pi, and the cruise is where that meets the drag: 0.31 v^2 + 0.12 v. Under way each stroke glides farther:
// the hull is moved at `speed` times the boost (updatePaddle; pace.js CANOE, about 7.8 at a steady stroke), while the
// stroke keeps life's cadence (times pace.js CANOE.stroke), and everything that reads `speed` (the energy, a capsize, a
// bump on the shore, the loons, the clock's "under way") reads the speed at life.
const PADDLE = PADDLE_PHYS; // (pace.js: the parties' canoes run the same physics, r2)
// m/s at life (pace.js LIFE): a walk, Shift a jog, and a carry before the load slows it; face: how fast the walker turns
// to where the keys point. On foot the walker is time-lapsed to the seen speed of where he is (pace.js footSeen: a carry,
// a trail, open land, a camp or a store): how he is seen to move, while the clock runs at its one rate.
const WALK = { speed: LIFE.walk, hustle: LIFE.jog, carry: LIFE.carry, carryHustle: LIFE.carryHustle, face: 7 };
// fb2 E: the load on foot without the canoe: it slows the walk only past kg, as (kg / LOAD.kg) ^ -walk (it had been the
// carry's ^ -0.6); up a flight of steps the walk slows by up to STAIRS.slow as the feet rise at STAIRS.climb m/s
const LOAD = { kg: 40, walk: 0.35 };
const STAIRS = { slow: 0.25, climb: [0.2, 0.6] };
// The boost on the water (pace.js) eases back to life only where the hull needs it: a bank dead ahead (AHEAD:
// the metres of open water along the bow, from AHEAD[0] none to AHEAD[1] all, so it does not hit the shore at speed), a
// slow stroke (the speed at life over the cruise, CRUISING) and a hard turn (the yaw rate over the paddle's, TURNING).
// A shore alongside, a creek, a landing or a dock leave it alone. It comes up over about a second and goes in a third.
// (one speed: AHEAD 5-16 m to 8-26 m and the reach 30 to 40, for a cruise seen at 12.5 m/s where it had been 6.3)
const BOOST = { ahead: [8, 26], reach: 40, cruising: [0.35, 0.85], turning: [0.35, 0.9], up: 1.1, down: 3.5 };
// On foot the walker has a height of his own (this.foot): the drawn ground, or the top of a rock, a log or a stump he
// has stepped, hopped, vaulted or climbed onto. STEP_UP is how high a step he takes without a hop (a low slab, a small
// rock, a thin log); BODY_R the body's reach round its centre, which every solid holds off (a trunk, a rock's or a
// log's parts, a cliff's blocks, a wall); HEAD how high he stands (a rock jutting over that is walked under); Space
// hops about HOP metres.
const STEP_UP = 0.35, BODY_R = 0.32, HEAD = 1.75, GRAVITY = 9.81, HOP = 0.42, HOP_V = Math.sqrt(2 * GRAVITY * HOP), ROCK_GRADE = Math.tan((38 * Math.PI) / 180);
const _push = { x: 0, z: 0 }, _held = { x: 0, z: 0, hit: false, trunk: null };
// fb C: getting over things (Space while moving into them). A vault takes him over something waist high and thin (a
// down log, a low rock: up to VAULT.max over the feet and VAULT.thin across) to the ground beyond; a climb takes him up
// onto something up to CLIMB.max high with room to stand on top (a boulder, a ledge, a bank, a dock from the water),
// hands then a knee then standing, in CLIMB.dur seconds from the lowest to the highest. A drop of more than DROP_MAX
// off a rock or a ledge is refused at its edge.
const VAULT = { max: 1.15, thin: 1.3, dur: 0.62 };
const CLIMB = { max: 2.05, fromWater: 1.05, dur: [0.8, 1.5] };
const DROP_MAX = 2.6;
// content join (the owner's call on the new-player review, 2026-10-25): the chance a tree knocks the canoe off your
// shoulders, only while you jog under it; at a walk it catches and you stop, but it stays up (it was 45 % at any pace)
const HULL_DROP = 0.15;
// LOW_OVER: the lowest thing Space gets over rather than hops at, a little under a step: the collision holds the body
// off a log whose top only peaks over a step at a ring of its stem, and that must be vaulted, not hopped into (the join)
const LOW_OVER = STEP_UP - 0.1;
// STRIDE_PROBE: the longest stretch of a frame's walk read in one go for what he steps up onto. A sprint up a flight
// (time-lapsed, or a slow frame) can cover two or three treads in a frame; read only at its end, the tread there is out
// of a step's reach from the feet and he dropped into the flight (the owner: "sprinting up stairs makes you sink into
// them sometimes"). Well under a tread's run (props.js STEP_RUN 0.28), and over a walk's stride in a frame at 60 fps
const STRIDE_PROBE = 0.1;
const EMBED_UP = 1.6; // r2 replay: feet this far under a store's floor or deck, inside it, are put up on it (walker update)
const SPACE = { early: 0.8, ahead: 1.0, reach: [0.35, 0.65, 1.0] }; // a Space pressed this long before, this far short of (looked for from each reach), a vault or a climb waits for it
// fb C: the water on foot. Wading slows you with the depth; past SWIM_DEPTH (chest deep) you swim, and you stand again
// under STAND_DEPTH; with the canoe overhead you go no deeper than CARRY_DEPTH. A swimmer is held off whatever stands
// within SWIM_CLEAR of the surface (a rock out of the water, a dock).
const SWIM_DEPTH = 1.15, STAND_DEPTH = 1.0, CARRY_DEPTH = 0.9, SWIM_CLEAR = 0.4;
const SWIM = { speed: 0.8, hustle: 1.2, turn: 1.6 };
// The broadside roll: risk is the wind-wave's height (waves.js windHeight, m) times how broadside the hull lies; past
// threshold (times the hull's steadiness, less as water sloshes in it: SEA.tender) the balance builds toward a capsize.
// cons B: 0.36 to 0.42, so a breeze on a big lake rolls you only broadside and in a real sea; the sea coming aboard
// (SEA) is now what a long crossing in a blow costs first.
const CAPSIZE = { threshold: 0.42, build: 1.1, recover: 0.6, beam: 2, still: 0.7 }; // (cons B: beam, the broadside's power, 1.2 to 2: quartering the waves holds, as it does; still: the risk sitting low with the rod up, where Space cannot brace)
// cons B (the owner, 2026-10-25: "wind-bound days … strong wind brings spray, so water comes into the hull. It slows you,
// and past a point it capsizes you. Simple bailing."): the sea coming aboard. On open water in a blow the waves
// (windHeight: the wind over the fetch, so a lee shore stays calm) throw spray off the bow from `spray` and come over
// the gunwale from `ship`: `rate` of a swamped hull a game minute per metre over `ship` (to the 1.5 power), by the
// angle the waves meet the hull (`angle`: degrees off running before them, 0 a following sea, 90 broadside, 180 head
// on, quartering the best), head on more again at a stroke (`head`, at the cruise), less in a steadier hull (gear
// stability). The water (this.bilge, 0 dry .. 1 swamped: hullwater.js BILGE, about 260 litres) drags (`slow`), sits
// the hull lower (`sink`, m) and makes it tender (`tender` of the roll's threshold lost); swamped, over you go. Q held
// with the paddle still bails `bail` a game minute; any landing tips it out; a hull righted after a capsize keeps
// `righted`. A head sea drags too (`seaDrag` per metre over 0.25 m). In the lee the canoe feels only part of the wind
// (water.js LEE: the drift and the weathercocking). Times are game minutes (the pace's one clock).
const SEA = {
  spray: 0.26, ship: 0.34, rate: 0.45, head: 0.6,
  angle: [[0, 0.45], [40, 0.3], [90, 1], [140, 0.3], [180, 0.6]],
  slow: 0.9, sink: 0.07, tender: 0.45, bail: 0.35, righted: 0.25, seaDrag: 0.6, grace: 4,
};
// the share of the sea that comes aboard at a degrees off running before it (SEA.angle, eased between its stops)
function seaAngle(a) {
  const T = SEA.angle;
  for (let i = 1; i < T.length; i++) if (a <= T[i][0]) { const k = smoothstep(T[i - 1][0], T[i][0], a); return T[i - 1][1] + (T[i][1] - T[i - 1][1]) * k; }
  return T[T.length - 1][1];
}
const LANDING_RADIUS = 28;
const ASHORE_RADIUS = 6;      // metres of water between the hull and a shore within which you can step out
// Round world (2026-11-02, the owner: "there is at least some landing where you can get off"): a campsite's landing
// (world.js c.access) within CAMP_LANDING.near metres of the hull is where E noses in; within CAMP_LANDING.far too, where
// the bank in reach is too steep to walk up (a site on a bluff) or there is none. Its way up and the latrine trail walk
// graded, as a trail does, within CAMP_LANDING.way metres of their lines.
const CAMP_LANDING = { near: 25, far: 50, way: 2.6 };
const TRAIL_WIDTH = 5;        // metres either side of a portage that walk like the trail
// The wetlands underfoot (land.js MIRE; the owner, 2026-10-31: "When I'm in a swamp, it shouldn't be like I'm walking
// over a nice rocky trail"): at a mire of 1 (an open bog, a marsh) the walk is slowed by `slow` (the trail's mud by
// `trail`), the boots sink `sink` metres into the moss (half that in a trail's mud), and the gait lifts the knees and
// sways (poses.js state.mire). On a trail's puncheon (props.js) the going is firm and the feet stand on the boards.
const MIRE_WALK = { slow: 0.42, trail: 0.25, board: 0.04, sink: 0.13, ease: 2.5 };
// The brush (the density round, 2026-11-01: thicket.js brushAt, how thick the alder, the cattail and the poles stand):
// pushing through a wall of it slows the walk by `slow` on top of the mire; the trail's tread is clear
const BRUSH_WALK = { slow: 0.3 };
// The snow (the snow round, snow.js snowDepthHere): wading the pack slows the walk by `slow` per metre of it, up to
// `max`; a trail's packed tread half as much
const SNOW_WALK = { slow: 0.9, max: 0.4, trail: 0.5 };
// what the HUD calls wet ground off the trails, by ground kind
const MIRE_PLACE = { [KIND.openBog]: 'Open bog', [KIND.coniferBog]: 'Spruce bog', [KIND.shrubSwamp]: 'Alder swamp', [KIND.marsh]: 'Marsh', [KIND.wetMeadow]: 'Wet meadow', [KIND.hardwoodSwamp]: 'Ash swamp', [KIND.water]: 'Beaver flowage' };
const TRAIL_TO_WATER = 2.5;   // tuning: a trail's end farther than this up the bank runs on down to the waterline (trailFor)
const TRAIL_PUT_MAX = 30;     // tuning: and no farther than this from the end to the waterline (a sanity bound: the Hudson–Lake Four end is 19 m)
const GROUNDS = 40;           // metres around an outfitter's landing that are its cleared yard and dock
const CAMP_AREA = 25;         // fb3 A: metres round a campsite within which you walk at life on the idle clock (camp.js AREA_R)
const FLOAT_SD = -3.5;        // shoreAt where a canoe floats clear (the paddle wants 1.2 m under the middle and 0.5 m under the ends)
const MAX_GRADE = Math.tan((40 * Math.PI) / 180);
const RODS = 5.0292;
const HULL_PIVOT_LIFT = 0.3;  // canoe.js dropHull stands the hull's pivot this far above the height it is given
// The hull's bottom in its own frame (+x bow, +y up, +z starboard), sampled for seating it on the ground: the keel
// from stem to stem and the bilges either side at five stations.
const HULL_BOTTOM = (() => {
  const pts = [], s = { y: 0, z: 0 }, half = HULL.L / 2;
  for (let k = -5; k <= 5; k++) { const u = k * 0.17; pts.push([u * half, keelAt(u), 0]); }
  for (const u of [-0.6, -0.3, 0, 0.3, 0.6]) for (const t of [0.3, 0.6]) { section(u, t, s); pts.push([u * half, s.y, s.z], [u * half, s.y, -s.z]); }
  return pts;
})();
const LAND = { rock: 'Bare rock', rockDark: 'A rock face', rockLichen: 'Bare rock', meadow: 'A clearing', burn: 'Burned ground', forest: 'The woods', forestLight: 'The woods', forestDark: 'Dark spruce' };
// the real burns (burns.js): on foot in an open burn, its name ("The Pagami Creek burn"), when it has one
const _burnHere = {};
const burnPlace = (x, z) => { const b = burnLook(x, z, _burnHere), n = b.rec && b.rec.name; return n && b.kind === 1 ? `The ${n.replace(/\s+fire$/i, '')} burn` : null; };
// wc C: sitting (sitAt / stand): a seat within reach m is walked to at walk m/s, sat down on over down s and stood up from
// over up s; the hips sit back m behind the seat's middle, and a seat without a stand spot is stood at front m before it
const SIT = { reach: 4.0, walk: 1.6, down: 0.45, up: 0.35, back: 0.07, front: 0.6 };

export class Player {
  constructor(world, canoe, input) {
    this.world = world; this.canoe = canoe; this.input = input;
    this.mode = 'paddle'; // 'paddle' | 'carry' (the canoe on your shoulders) | 'walk' (on foot, the canoe on the ground somewhere) | 'swim'
    this.x = world.meta.start.x; this.z = world.meta.start.z;
    this.heading = 0; this.speed = 0; this.groundSpeed = 0; this.yawRate = 0; this.time = 0;
    this.strokeCount = 0;
    this.prompt = null;
    // the pace (pace.js): 'trip' runs the one clock (pace.js CLOCK) and time-lapses travel; 'real' (a developer setting)
    // and 'life' (the camera raised) are life. boost is the time-lapse the canoe or the walker is seen to move at this
    // frame (1 at life); it never moves the clock, which runs at the pace's one rate (trip.js)
    this.pace = 'trip';
    this.boost = 1;
    this.lapsing = false;        // fb3 A: on foot under the time-lapse on a trail or open land (not a camp's area, a store or its yard): trip.travelling counts it as under way
    this.paceSpeed = 0;          // the speed made good at life, over the boost (the readout's km/h)
    this.trailCache = new Map(); // portage -> resampled trail, built on first use
    this.carry = null; // on foot: { trail, drop: { x, z, heading } | null, hitCooldown, from: { x, z } | null, choice }
    this.landing = null; // auto-pilot toward a portage launch point
    this.ashore = null;  // auto-pilot nosing in to a bank: { sx, sz, t }
    this.suppressNoseIn = 0; // seconds after a called-off nose-in before E noses in again (backOff)
    // the wetlands round (creeks.js): a route beaver dam the bow is up against (damHold), the haul over it under way
    // ({ from, to, at }), how low the seasonal creek under the hull runs (0..1), the brook underfoot ({ wet } or null)
    this.damAhead = null; this.haul = null; this.shallow = 0; this.brook = null; this._scrapeT = 1;
    this.placeName = null; this.campsite = null; this.onTrail = false; // where you are on foot, for the HUD
    this.placeCache = { ci: NaN, cj: NaN, id: 0 };
    this.ripples = null; this.water = null; this.audio = null; this.wind = null; // set by main
    this.balance = 0; this.extraRoll = 0; this.swim = null; // capsize meter and the swim after a capsize
    this.carryBal = new CarryBalance(); this.lashedN = 0; // the canoe's roll on the yoke (balance.js); things lashed in it (packs.js)
    // cons B: the water in the hull (0 dry .. 1 swamped) and the sea as the hull meets it, for the moments and the tests:
    // { H (the wind-wave here, m), shipping (of a swamped hull a game minute), spray (0..1), bailing, shelter, swamped }
    this.bilge = 0;
    this.sea = { H: 0, shipping: 0, spray: 0, bailing: false, shelter: 1, swamped: false };
    this._seaDrag = 1; this._sprayAcc = 0; this._bailAcc = 0; this._grace = 0;
    this.bubbleAcc = 0; this.prevStroke = 0; this.level = 0;
    this.teleporting = false;
    this.fishing = null; // set by main: while its rod is up the paddle rests and W / Space / E belong to it
    this.loadFactor = 1;          // the pack's weight on the portages: 1 empty, set by the trip (food, the canoe)
    this.suppressLanding = false; // at an outfitter's dock E is the outfitter's, not a portage's
    this.chase = null;            // set by main: the view's bearing (walking is read against it) and the cursor
    this.cursorSteer = false;     // settings: with W held the bow seeks the cursor's point on the water
    this.assist = 0;              // the eased steering toward where you point, when that is on
    this.footLatch = { keys: 4, h: 0 }; // on foot without mouse look: the bearing the held keys meant when pressed
    const d = world.deeperDir(this.x, this.z);
    this.heading = Math.atan2(-d.z, d.x);
    canoe.ground = (x, z) => this.footGround(x, z); // the walker's feet find the ground (or the rock) under each foot
    canoe.terrain = (x, z) => this.groundAt(x, z); // fb2 E: and the terrain alone, for how steep the hill is
    this.foot = null; // on foot: { y, vy, air, t, land, near, peak } (updateFoot)
    // fb C: what the body is doing, for the figure to animate (canoe.js; the contract in the 2026-10-24 brief):
    //   kind     'idle' | 'walk' | 'jog' | 'wade' | 'step' | 'vault' | 'climb' | 'jump' | 'fall' | 'land' | 'swim' |
    //            'tread' | 'paddle' | 'sit' (wc C: on a seat, top the seat's height, heading the way you face)
    //   t        seconds since this kind began; dur, u: a timed move's length and t / dur (0 and 0 for an open one)
    //   from, to { x, y, z } the feet where the move began and where it ends (both here for an open one); top: the
    //            top of what is stepped, vaulted or climbed (null otherwise); heading: the way it goes (as this.heading)
    //   speed    m/s over the ground at life; depth: water at the feet (m); carry: the canoe overhead
    //   nearD, far  for a vault or a climb: metres from `from` along `heading` to the near and far edges of what is got
    //            over (far -1 when it runs on: a ledge, a big rock); null otherwise
    this.move = { kind: 'paddle', t: 0, dur: 0, u: 0, from: { x: this.x, y: 0, z: this.z }, to: { x: this.x, y: 0, z: this.z }, top: null, heading: this.heading, speed: 0, depth: 0, carry: false };
    this.act = null;   // fb C: a vault or a climb under way (startAct, updateAct)
    this.restAt = null; // fb C: where restHull laid the hull (afterRig keeps it there through a swim from shore)
    // wc C: sitting (sitAt): { kind, id, x, y, z (the seat's top, world), heading, stand, path, phase: 'walk' | 'down' |
    // 'seated' | 'up', t, k, from } or null. E stands you up here too (the pointer takes the once-key when it points at
    // nothing, so it is read off the key itself): stream A's E Stand up and this both just stand.
    this.seat = null;
    if (typeof window !== 'undefined') window.addEventListener('keydown', (e) => { if (e.code === 'KeyE' && !e.repeat && this.seat && !this.input.paused) this.stand(); });
  }

  get forward() { return { x: Math.cos(this.heading), z: -Math.sin(this.heading) }; }
  get paceTable() { return paceOf(this.pace); }
  // the speed the water and the sound are shown at: the speed at life, scaled toward the game's old cruise while the
  // boost is up (the bow wave and the wash of a time-lapse read as a canoe under way, not a planing one)
  get feltSpeed() { return Math.abs(this.speed) * Math.min(this.boost, 2.1); }
  get lakeId() { return this.world.lakeIdAt(this.x, this.z); }
  get onFoot() { return this.mode === 'carry' || this.mode === 'walk'; }
  get altitude() { return this.onFoot ? (this.foot ? this.foot.y : this.groundAt(this.x, this.z)) : this.world.levelAt(this.x, this.z); }
  get waveHeightHere() { return this.wind && this.water ? windHeight(this.wind.speed, this.water.fetchAt(this.x, this.z)) : 0.05; }
  // Shift held, unless the stamina has run out (energy.js STAMINA: winded until it comes back some; main.js sets energy)
  hustleKey() { return this.input.held('ShiftLeft', 'ShiftRight') && !(this.energy && this.energy.winded); }
  // where the canoe lies when it is not with you (beached or set down), for the map
  get hullDown() { return this.carry && this.carry.drop ? this.carry.drop : null; }
  get modeLabel() {
    if (this.mode === 'carry') return this.onTrail ? 'Portaging' : 'Carrying the canoe';
    if (this.mode === 'walk') return 'On foot';
    return this.mode === 'swim' ? 'Swimming' : 'Paddling';
  }
  // the height things stand on: the terrain as it is drawn (tiles.js groundAt: the mesh's own triangles)
  groundAt(x, z) {
    const w = this.world, t = w.tiles, g = t ? t.groundAt(x, z) : surfaceAt(w, x, z);
    // (the season round: a frozen lake is walked on, its ice at the water's level; the snow is drawn on it, snow.js)
    return this.season && this.season.ice > 0.5 && w.shoreAt(x, z) < 0 && w.lakeIdAt(x, z) > 0 ? Math.max(g, w.levelAt(x, z)) : g;
  }
  // What the walker stands on at (x, z): the drawn ground, or whatever of the things near him (treesNear: a rock's own
  // geometry, a log's or a stump's top) rises over it there but no higher than `reach` (a step over the feet).
  supportAt(x, z, reach, near) {
    let y = this.groundAt(x, z);
    if (near) for (const t of near) {
      if (t.shape) { if (t.shape.maxY > y) { const h = t.shape.heightAt(x, z); if (h > y && h <= reach) y = h; } }
      else if (t.top !== undefined && t.top > y && t.top <= reach) {
        const dx = x - t.x, dz = z - t.z;
        if (t.box ? Math.abs(dx * t.ux + dz * t.uz) <= t.hx && Math.abs(-dx * t.uz + dz * t.ux) <= t.hz : dx * dx + dz * dz <= t.r * t.r) y = t.top;
      }
    }
    return y;
  }
  // How steep the rock the walker would stand on at (x, z) is there (rise over run, over 15 cm, on that rock's own
  // surface: a sample off its edge is left out, so the edge of a slab is a step, not a slope); 0 off any rock.
  rockSlope(x, z, reach, near, minTop = -Infinity) {
    let rock = null, top = -Infinity;
    for (const t of near) if (t.shape && t.shape.maxY > top && t.shape.maxY > minTop) { const h = t.shape.heightAt(x, z); if (h > top && h <= reach) { top = h; rock = t.shape; } }
    if (!rock) return 0;
    const e = 0.15, d = (dx, dz) => { const h = rock.heightAt(x + dx, z + dz); return h > -Infinity ? h - top : NaN; };
    const one = (a, b) => (a === a && b === b ? (a - b) / (2 * e) : a === a ? a / e : b === b ? -b / e : 0);
    return Math.hypot(one(d(e, 0), d(-e, 0)), one(d(0, e), d(0, -e)));
  }
  // the ground under a foot of the walker's (canoe.js plants the feet on it)
  footGround(x, z) {
    if (this.ride) return this.ride.floor; // (a friend's canoe: its floor)
    if (this.haul && this.haul.ground) return this.haul.ground(x, z); // wetlands round 2: the hull's floor, the dam's top
    const ft = this.foot;
    if (!(ft && ft.near && this.onFoot)) return this.groundAt(x, z);
    const s = this.supportAt(x, z, ft.y + STEP_UP, ft.near), M = this.mire;
    // the wetlands: the feet sink into the moss and the muck, or stand on the puncheon (on the bare ground only: a rock
    // or a log underfoot holds them up as ever)
    return M && M.sink && s <= this.groundAt(x, z) + 0.02 ? s - M.sink : s;
  }
  // The wetlands underfoot this frame (land.js MIRE), eased: { k soft 0..1, board on a trail's puncheon, sink metres,
  // kind the ground kind }. On a portage the trail's own (smoothed along it, as props.js lays its mud and its puncheon).
  updateMire(dt, trail) {
    const w = this.world, M = this.mire || (this.mire = { k: 0, board: false, sink: 0, kind: 0, onTrail: false });
    if (!w.chAt) return M;
    const read = this._mireRead || (this._mireRead = (n, x, z) => w.chAt(n, x, z));
    // (wetlands round 2: the going by the season, land.js mireAt: a marsh firmer once its water has gone down, frozen firm;
    // the puncheon stays where props.js laid it, by the ground's own softness)
    let want = mireAt(read, this.x, this.z, this.season), board = false;
    const pts = trail && trail.def.trailPts;
    if (pts && pts.length) {
      let bi = 0, bd = Infinity;
      for (let i = 0; i < pts.length; i++) { const dx = pts[i][0] - this.x, dz = pts[i][1] - this.z, d = dx * dx + dz * dz; if (d < bd) { bd = d; bi = i; } }
      const tm = trailMireAt(read, pts, bi);
      if (trail.dist < 1.6) { board = tm >= BOARDWALK && trail.dist < 0.75 && bi < pts.length - 1; want = board ? tm : trailMireAt(read, pts, bi, 3, this.season); }
    }
    M.k += (want - M.k) * (1 - Math.exp(-dt * MIRE_WALK.ease));
    M.board = board; M.onTrail = !!trail && trail.dist < 1.6;
    M.kind = w.chAt('ground', this.x, this.z);
    const brush = M.onTrail || this.campsite ? 0 : brushAt(w, this.x, this.z);
    M.brush = (M.brush || 0) + (brush - (M.brush || 0)) * (1 - Math.exp(-dt * MIRE_WALK.ease));
    const sinkWant = board ? -PUNCHEON_TOP : MIRE_WALK.sink * M.k * (M.onTrail ? 0.5 : 1);
    M.sink += (sinkWant - M.sink) * (1 - Math.exp(-dt * (board ? 12 : 3)));
    return M;
  }

  trailFor(p) {
    let t = this.trailCache.get(p);
    if (t && t.partial) { const e0 = p.pts[0], e1 = p.pts[p.pts.length - 1]; if (this.world.isReady(e0[0], e0[1]) && this.world.isReady(e1[0], e1[1])) t = null; }
    if (!t) {
      // tuning (the coordinator's check of content pass 1: "Go ashore · Portage" left the beached hull 8.1 m from the
      // trail at Lake One's 23-rod portage, whose end lies 7.9 m up the bank): an end more than TRAIL_TO_WATER m up the
      // bank runs on down to the waterline, the put-in updateLanding glides to, so the carry starts at the hull. Cached
      // once the ground there is in (a trail asked for before its tiles are has no put-in yet: partial, built again then)
      const w = this.world, raw = p.pts.slice();
      let ready = true;
      const toWater = (e) => {
        let x = e[0], z = e[1], sd = w.shoreAt(x, z);
        if (!w.isReady(x, z)) { ready = false; return null; }
        if (!(sd > TRAIL_TO_WATER)) return null;
        for (let i = 0; i < 24 && Math.abs(sd) > 0.15; i++) { const g = w.deeperDir(x, z); x += g.x * sd; z += g.z * sd; sd = w.shoreAt(x, z); }
        if (!w.isReady(x, z)) { ready = false; return null; }
        return Math.abs(sd) <= 0.5 && Math.hypot(x - e[0], z - e[1]) < TRAIL_PUT_MAX ? [x, z] : null; // (the put-in updateLanding glides to, no farther than a short walk)
      };
      const a = toWater(raw[0]), b = toWater(raw[raw.length - 1]);
      if (a) raw.unshift(a);
      if (b) raw.push(b);
      const pts = resample(raw, 1.5);
      const cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      t = { def: p, pts, cum, length: cum[cum.length - 1], partial: !ready };
      this.trailCache.set(p, t);
    }
    return t;
  }

  nearestLanding() {
    let best = null;
    for (const p of this.world.portages) {
      for (let end = 0; end < 2; end++) {
        const l = p.launch[end];
        if (l.road) continue; // (round 2: a portage-first start's road end)
        const d = Math.hypot(l.x - this.x, l.z - this.z);
        if (d < LANDING_RADIUS && (!best || d < best.d)) best = { def: p, end, d, launch: l };
      }
    }
    if (best) best.trail = this.trailFor(best.def);
    return best;
  }

  // the portage trail nearest (x, z) within r metres: { def, trail, dist, along } or null
  nearestTrail(x, z, r = 30) {
    let best = null;
    for (const p of this.world.portages) {
      const b = p.bbox;
      if (x < b[0] - r || x > b[2] + r || z < b[1] - r || z > b[3] + r) continue;
      const trail = this.trailFor(p), n = this.nearestOnTrail(trail, x, z);
      if (n.dist < r && (!best || n.dist < best.dist)) best = { def: p, trail, dist: n.dist, along: n.along };
    }
    return best;
  }

  // round world: the campsite whose landing (c.access.landing, the waterline's point) lies nearest the hull, within r:
  // { site, x, z, d } or null
  campLandingNear(r) {
    let best = null;
    for (const c of this.world.campsites) {
      const l = c.access && c.access.landing;
      if (!l) continue;
      const dx = l[0] - this.x, dz = l[1] - this.z;
      if (dx > r || dx < -r || dz > r || dz < -r) continue;
      const d = Math.hypot(dx, dz);
      if (d < r && (!best || d < best.d)) best = { site: c, x: l[0], z: l[1], d };
    }
    return best;
  }
  // round world: on a campsite's way up or its latrine trail (within r of either line)?
  onCampWay(x, z, r = CAMP_LANDING.way) {
    for (const c of this.world.campsites) {
      const A = c.access;
      if (!A) continue;
      const b = A.bbox;
      if (x < b[0] - r || x > b[2] + r || z < b[1] - r || z > b[3] + r) continue;
      for (const pts of [A.way, A.trail]) {
        if (!pts) continue;
        for (let i = 1; i < pts.length; i++) {
          const ax = pts[i - 1][0], az = pts[i - 1][1], ex = pts[i][0] - ax, ez = pts[i][1] - az, L2 = ex * ex + ez * ez || 1;
          const t = clamp(((x - ax) * ex + (z - az) * ez) / L2, 0, 1);
          if (Math.hypot(x - ax - ex * t, z - az - ez * t) < r) return true;
        }
      }
    }
    return false;
  }
  // round world: the bank behind a shore point { x, z, sd } too steep to walk up from the water (a bluff, a cliff)?
  steepBank(at) {
    const w = this.world, g = w.deeperDir(at.x, at.z), sx = at.x + g.x * at.sd, sz = at.z + g.z * at.sd;
    const y0 = this.groundAt(sx - g.x * 0.5, sz - g.z * 0.5), y1 = this.groundAt(sx - g.x * 3.5, sz - g.z * 3.5);
    return (y1 - y0) / 3 > MAX_GRADE;
  }

  nearCampsite(x, z, r = 10) {
    let best = null;
    for (const c of this.world.campsites) {
      const dx = c.x - x, dz = c.z - z;
      if (dx > r || dx < -r || dz > r || dz < -r) continue;
      const d = Math.hypot(dx, dz);
      if (d < r && (!best || d < best.d)) best = { site: c, d };
    }
    return best ? best.site : null;
  }

  // an outfitter's landing within r metres: its yard and dock are cleared ground
  nearEntry(x, z, r) {
    for (const e of this.world.entryPoints) {
      const dx = e.x - x, dz = e.z - z;
      if (dx < r && dx > -r && dz < r && dz > -r && dx * dx + dz * dz < r * r) return true;
    }
    return false;
  }

  // The move keys as a vector in the view's frame: W into the screen, D to its right.
  moveKeys() {
    const inp = this.input;
    const iy = (inp.held('KeyW', 'ArrowUp') ? 1 : 0) - (inp.held('KeyS', 'ArrowDown') ? 1 : 0);
    const ix = (inp.held('KeyD', 'ArrowRight') ? 1 : 0) - (inp.held('KeyA', 'ArrowLeft') ? 1 : 0);
    return { ix, iy, keys: (ix + 1) * 3 + (iy + 1), moving: ix !== 0 || iy !== 0 };
  }

  // Which way to face and which way to go, from the keys. With mouse look (first person, and on foot in
  // third person) the body faces the look at once and the keys move relative to it, A and D strafing.
  // Otherwise (swimming in third person) the keys name a bearing relative to the view, fixed while they are
  // held, and the body turns to face it at `face` rad/s and moves along its own heading.
  steerOnFoot(dt, face) {
    const { ix, iy, keys, moving } = this.moveKeys(), ch = this.chase, L = this.footLatch;
    if (ch && ch.mouseLook) {
      this.heading = ch.forwardYaw;
      const f = this.forward, r = { x: -f.z, z: f.x };
      const mx = f.x * iy + r.x * ix, mz = f.z * iy + r.z * ix, n = Math.hypot(mx, mz) || 1;
      return { moving, mx: mx / n, mz: mz / n };
    }
    if (moving && (keys !== L.keys || !ch || ch.dragging)) {
      const vy = ch ? ch.forwardYaw : this.heading;
      const fx = Math.cos(vy), fz = -Math.sin(vy), rx = -fz, rz = fx;
      L.h = Math.atan2(-(fz * iy + rz * ix), fx * iy + rx * ix);
    }
    L.keys = keys;
    if (moving) { let dh = L.h - this.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); this.heading += clamp(dh, -face * dt, face * dt); }
    const f = this.forward;
    return { moving, mx: f.x, mz: f.z };
  }

  // the lake whose water is nearest (x, z) within r cells, or 0; remembered per cell
  nearWater(x, z, r = 8) {
    const w = this.world, ci = w.cellI(x), cj = w.cellJ(z), pc = this.placeCache;
    if (pc.ci === ci && pc.cj === cj && pc.r === r) return pc.id;
    let best = 0, bd = Infinity;
    for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      const id = w.lakeCell(ci + di, cj + dj);
      if (!id) continue;
      const d = di * di + dj * dj;
      if (d < bd) { bd = d; best = id; }
    }
    pc.ci = ci; pc.cj = cj; pc.r = r; pc.id = best;
    return best;
  }

  update(dt) {
    this.time += dt;
    this.prompt = null; this.placeName = null; this.campsite = null; this.onTrail = false;
    if (!this.onFoot) { this.foot = null; this.act = null; } // stepping ashore again starts from the ground
    if (this.onFoot && this.bilge > 0) { this.bilge = 0; this.canoe.state.bilge = 0; } // cons B: a landing tips the water out
    if (this.seat && (this.mode !== 'walk' || this.teleporting)) this.seat = null; // wc C: a seat is left by anything that moves you
    if (this.ride && (this.mode !== 'walk' || this.teleporting)) this.ride = null; // two in one canoe (coop-ride.js)
    if (this.teleporting) { this.prompt = { key: null, text: 'Loading the map…' }; this.placeOnWater(); this.groundSpeed = 0; return; }
    const x0 = this.x, z0 = this.z;
    if (this.suppressNoseIn > 0) this.suppressNoseIn -= dt;
    if (this.landing || this.ashore) this.easeBoost(1, dt); // nosing in, a landing: at life
    else if (this.mode === 'swim') this.easeBoost(this.paceTable.lapse ? SWIM_LAPSE : 1, dt); // one speed: a swim a little time-lapsed (pace.js)
    if (this.landing) this.updateLanding(dt);
    else if (this.ashore) this.updateAshore(dt);
    else if (this.ride) this.updateRide(dt); // in a friend's canoe (coop-ride.js)
    else if (this.seat) this.updateSeat(dt); // wc C: on a seat (or walking to it, or getting up)
    else if (this.onFoot) this.updateFoot(dt);
    else if (this.mode === 'swim') this.updateSwim(dt);
    else if (this.haul) this.updateHaul(dt);
    else this.updatePaddle(dt);
    if ((this.mode === 'paddle' && !this.haul) || this.landing || this.ashore) this.setMove('paddle', dt, { y: this.level }); // fb C (wetlands round 2: the haul sets its own)
    // the speed made good over the ground, for the GPS fix and the tally: what was actually covered this frame, not
    // what the legs or the paddle asked for (a trunk, a wall or deep water holds you while `speed` still says you are
    // walking); a jump across the map is not a speed. paceSpeed is the same over the boost: the readout's km/h, which at
    // either pace is the speed at life (fb5 C: on open water at full boost also the ground a game hour covers; on foot,
    // where the clock runs ahead of the walk's time-lapse, more than it covers)
    const d = Math.hypot(this.x - x0, this.z - z0);
    if (dt > 0 && d < 4) {
      const k = 1 - Math.exp(-dt * 8);
      this.groundSpeed += (d / dt - this.groundSpeed) * k;
      // the readout's is averaged over about a second and a half, so it gives the pace the strokes or the steps make good
      // rather than the surge and the glide inside each one
      this.paceSpeed += (d / dt / Math.max(1, this.boost) - this.paceSpeed) * (1 - Math.exp(-dt * 0.7));
    }
  }

  // the boost toward `want`: up over about a second, down in a third of one
  easeBoost(want, dt) {
    const k = want > this.boost ? BOOST.up : BOOST.down;
    this.boost += (want - this.boost) * (1 - Math.exp(-dt * k));
    if (Math.abs(this.boost - want) < 0.002) this.boost = want;
  }
  // How clear the water is for the boost (0 to 1): the bank dead ahead along the bow (marched along the shore distance
  // field; a tile not yet in counts as shore, so the canoe never runs at speed into the edge of what has loaded). Only
  // the last few metres count: a shore alongside, a landing or a dock leave the speed alone.
  clearAhead() {
    const w = this.world, f = this.forward, dir = this.speed < 0 ? -1 : 1;
    let t = 2.5, hit = BOOST.reach;
    for (let i = 0; i < 16 && t < BOOST.reach; i++) {
      const px = this.x + f.x * t * dir, pz = this.z + f.z * t * dir;
      const sd = w.isReady(px, pz) ? w.shoreAt(px, pz) : 0;
      if (sd > -2) { hit = t; break; }
      t += Math.max(3, -sd - 2);
    }
    return smoothstep(BOOST.ahead[0], BOOST.ahead[1], hit);
  }

  updatePaddle(dt) {
    const inp = this.input, w = this.world, st = this.canoe.state;
    if (this.season && this.season.ice > 0.5) {
      // the lakes are frozen: nothing to paddle until ice-out in early May
      this.speed *= 0.9; this.yawRate = 0; st.power *= 0.9; this.easeBoost(1, dt);
      this.placeOnWater(dt);
      // (the season round: E walks you ashore over the ice, the canoe left where it is frozen in)
      // (loop tasks: in Adventure the date keys are off; the way out is the walk, or a rescue from the journal)
      const adv = typeof window !== 'undefined' && window.__game && window.__game.trip && window.__game.trip.adventure;
      this.prompt = { key: 'E', text: adv ? 'Frozen in · walk ashore over the ice' : 'Iced in until ice-out in early May (= steps the date) · walk ashore over the ice' };
      if (inp.pressed('KeyE')) this.stepOut();
      return;
    }
    const rodUp = !!(this.fishing && this.fishing.rodUp) || !!this.bowUp; // (bow.js: a bow drawn needs both hands too)
    const climbing = st.climb > 0; // still hauling yourself back in after a capsize
    const idleHands = rodUp || climbing;
    let fwd = idleHands ? 0 : (inp.held('KeyW', 'ArrowUp') ? 1 : 0) - (inp.held('KeyS', 'ArrowDown') ? 1 : 0);
    const turn = idleHands ? 0 : (inp.held('KeyA', 'ArrowLeft') ? 1 : 0) - (inp.held('KeyD', 'ArrowRight') ? 1 : 0);
    const hustle = this.hustleKey();
    const brace = !rodUp && inp.held('Space');           // a low brace steadies the hull but you cannot paddle
    if (brace) fwd = 0;
    const paddling = fwd !== 0 || turn !== 0;
    st.drive = fwd; st.hustle = hustle;
    // A/D turn while held, as sweep strokes. With steering by where you point switched on (settings) and
    // neither held, paddling forward brings the bow round toward the cursor's point on the water, or toward
    // the look in first person; the assist eases so the hull swings, not snaps.
    let steer = turn;
    if (this.cursorSteer) {
      let want = 0;
      if (turn === 0 && fwd > 0 && this.chase) {
        if (this.chase.mode === 'first') { // from the seat there is no cursor: the bow seeks the look
          const dh = this.chase.lookYaw;
          want = Math.abs(dh) < 0.04 ? 0 : clamp(dh / 0.3, -1, 1);
        } else {
          const pt = this.chase.cursorOnPlane(this.level);
          if (pt) {
            let dh = Math.atan2(-(pt.z - this.z), pt.x - this.x) - this.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
            want = Math.hypot(pt.x - this.x, pt.z - this.z) < 3 ? 0 : clamp(dh / 0.3, -1, 1);
          }
        }
      }
      this.assist += (want - this.assist) * (1 - Math.exp(-dt * 8));
      if (turn === 0) steer = this.assist;
    } else this.assist = 0;
    // stroke cycle drives both the animation and the thrust pulses: life's cadence (pace.js CANOE.stroke over it), calm
    // however fast the time-lapse carries the hull
    const rate = (hustle ? PADDLE.hustleRate : PADDLE.strokeRate) * CANOE.stroke;
    const biased = Math.abs(steer) > 0.15; // the paddle stays on the side that holds the course
    const phase0 = st.stroke, prate = paddling || st.stroke > 0.02 ? rate * (fwd < 0 ? 0.8 : 1) : 0; // for the thrust's steps
    if (paddling || st.stroke > 0.02) {
      const prev = st.stroke;
      st.stroke = (st.stroke + dt * rate * (fwd < 0 ? 0.8 : 1)) % 1;
      // every seventh stroke the paddle changes sides: decided at the exit, so the recovery carries it across
      if (prev < 0.5 && st.stroke >= 0.5 && !biased && (this.strokeCount + 1) % 7 === 0) st.side *= -1;
      if (st.stroke < prev) this.strokeCount++;
      if (!paddling && st.stroke < prev) st.stroke = 0;
    }
    if (biased) st.side = steer > 0 ? 1 : -1;
    st.turn = steer;
    st.power += ((paddling ? 1 : 0) - st.power) * (1 - Math.exp(-dt * 6));
    // the stroke's thrust pulses (the catch to the exit, the first half of the cycle) and the hull's drag, in steps of
    // no more than 1/40 s, so a slow frame (a longer dt) cruises as fast as a quick one
    const thrust = fwd > 0 ? (hustle ? PADDLE.hustle : PADDLE.accel) : fwd < 0 ? -PADDLE.reverse : turn !== 0 ? 0.29 : 0; // sweep strokes still push a little
    const cruise = this.gear ? this.gear.cruise : 1; // hubs 2B: the paddle and the hull's cruise (shop.js player.gear)
    const nSub = Math.max(1, Math.ceil(dt * 40)), h = dt / nSub;
    for (let k = 0; k < nSub; k++) {
      const ph = (phase0 + (k + 0.5) * h * prate) % 1;
      this.speed += thrust * (ph < 0.5 ? Math.sin((ph / 0.5) * Math.PI) : 0) * h;
      this.speed -= ((this.speed * Math.abs(this.speed) * PADDLE.drag) / cruise + this.speed * PADDLE.lin) / cruise * h * this._seaDrag; // cons B: water aboard, a head sea
    }
    const yawTarget = steer * PADDLE.yaw * (0.55 + 0.45 * clamp(Math.abs(this.speed) / 0.72, 0, 1)) * (this.speed < -0.1 ? -1 : 1);
    this.yawRate += (yawTarget - this.yawRate) * (1 - Math.exp(-dt * 3.5));
    // the pace (pace.js CANOE): under way on a forward stroke the hull is time-lapsed to the seen cruise (or hustle) over
    // life's on open water, eased off by a slow stroke, a hard turn and the last few metres of a bank dead ahead (not by a
    // shore alongside or a landing: the owner did not like it slowing there)
    const P = this.paceTable;
    let boostWant = 1;
    if (P.lapse && fwd > 0 && !idleHands) {
      const cruise = LIFE.cruise * (this.gear ? this.gear.cruise : 1);
      const k = smoothstep(BOOST.cruising[0], BOOST.cruising[1], this.speed / cruise)
        * (1 - 0.85 * smoothstep(BOOST.turning[0], BOOST.turning[1], Math.abs(this.yawRate) / PADDLE.yaw))
        * this.clearAhead();
      boostWant = 1 + (canoeLapse(hustle) - 1) * k;
    }
    this.easeBoost(boostWant, dt);
    const vb = this.speed * this.boost; // the speed the hull is moved at
    // the whole hull must stay in the water (and on a tile that has finished streaming in): centre, bow and stern are tested
    const ok = (x, z, h) => {
      const fx = Math.cos(h), fz = -Math.sin(h);
      return w.inBounds(x, z, 40) && w.isReady(x, z) && w.shoreAt(x, z) < -1.2 && w.shoreAt(x + fx * 2.3, z + fz * 2.3) < -0.5 && w.shoreAt(x - fx * 2.3, z - fz * 2.3) < -0.5 && this.floats(x, z); // (the season round: floats)
    };
    const newHeading = this.heading + this.yawRate * dt;
    if (ok(this.x, this.z, newHeading) || !ok(this.x, this.z, this.heading)) this.heading = newHeading; else this.yawRate = 0;
    const f = this.forward;
    const nx = this.x + f.x * vb * dt, nz = this.z + f.z * vb * dt;
    // (the season round: a hull already aground, a flowage's water gone from under it since it was left, poles off at a
    // crawl toward water no shallower than where it sits; else it could never move again)
    const depth = (x, z) => w.levelAt(x, z) - w.heightAt(x, z);
    const aground = !ok(this.x, this.z, this.heading) && w.shoreAt(this.x, this.z) < -0.5 && !this.floats(this.x, this.z);
    if (ok(nx, nz, this.heading)) { this.x = nx; this.z = nz; }
    else if (aground && w.shoreAt(nx, nz) < -0.5 && depth(nx, nz) >= depth(this.x, this.z) - 0.005) { this.x = nx; this.z = nz; this.speed = clamp(this.speed, -0.6, 0.6); }
    else if (ok(nx, this.z, this.heading)) { this.x = nx; this.speed *= 0.7; }
    else if (ok(this.x, nz, this.heading)) { this.z = nz; this.speed *= 0.7; }
    else {
      this.speed *= -0.15;
      if (!w.inBounds(nx, nz, 40)) this.prompt = { text: 'Past here is off your maps', key: null };
      else if (!w.isReady(nx, nz)) this.prompt = { text: 'Loading the lake ahead…', key: null };
    }
    this.damHold(); // a beaver dam across the creek holds the hull off (creeks.js)
    // the wind pushes the hull downwind and swings the bow off the wind (a solo canoe weathercocks)
    const shelter = this.water && this.water.shelterAt ? this.water.shelterAt(this.x, this.z) : 1; // cons B: the lee
    if (this.wind) {
      const wd = this.wind.gustDir || this.wind.dir, U = (this.wind.gustSpeed ?? this.wind.speed) * shelter; // (a gust pushes harder: wind.js PUFF)
      const drift = 0.022 * U * dt * this.boost; // the drift is time-lapsed with the hull
      const dx = this.x + wd.x * drift, dz = this.z + wd.z * drift;
      if (ok(dx, dz, this.heading)) { this.x = dx; this.z = dz; }
      let dh = Math.atan2(-wd.z, wd.x) - this.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      if (!this.sea.bailing) this.heading += Math.sin(dh) * 0.004 * U * dt; // (cons B: bailing, you hold her where she points)
    }
    // broadside to a big sea the canoe rolls; quartering the waves or bracing keeps it under you
    const H = this.waveHeightHere;
    const wd = this.wind ? this.wind.dir : { x: 0, z: 1 };
    const cosRel = f.x * wd.x + f.z * wd.z, broadside = Math.sqrt(Math.max(0, 1 - cosRel * cosRel));
    const risk = H * Math.pow(broadside, CAPSIZE.beam) * (brace ? 0.4 : rodUp ? CAPSIZE.still : 1); // (cons B: sitting low and still with the rod, steadier)
    const bailing = this.seaAboard(dt, H, cosRel, shelter, fwd !== 0 || turn !== 0, idleHands || brace); // cons B
    this._seaDrag *= this.creekDrag(dt); // a seasonal creek's low water in late summer
    // cons B: the roll builds in real seconds (a reflex)
    const dtr = dt;
    const steady = CAPSIZE.threshold * (this.gear ? this.gear.stability : 1) * (1 - SEA.tender * this.bilge); this.balance = clamp(this.balance + (risk > steady ? (risk - steady) * CAPSIZE.build : -CAPSIZE.recover) * dtr, 0, 1); // hubs 2B: a steadier hull takes more sea
    // cons B: no capsize while you haul yourself back in, and a few seconds' grace after (no capsize the moment you are in)
    if (climbing) { this.balance = 0; this._grace = SEA.grace; } else if (this._grace > 0) { this._grace -= dtr; this.balance = Math.min(this.balance, 0.6); }
    this.extraRoll = this.balance * 0.4 * Math.sin(this.time * 3.1) * (brace ? 0.5 : 1);
    this.placeOnWater(dt);
    this.emitWater(dt);
    if (this.balance >= 1 || this.bilge >= 1) { this.capsize(); return; }
    const warning = this.balance > 0.25;
    if (warning) this.prompt = rodUp ? { key: 'F', text: 'Rod down · broadside to the swell: then turn the bow into the waves' } // (cons B: Space is the rod's while it is up)
      : brace ? { key: 'Space', text: 'Bracing… · hold it until the swell passes, or turn the bow into the waves' } : { key: 'Space', text: 'Brace · broadside to the swell: turn the bow into the waves, or hold still' };
    if (climbing) { this.prompt = { key: null, text: 'Climbing back in…' }; return; }
    if (rodUp) return;
    // fb3 A (the owner, 2026-10-25: "when i get off to portage it immediately puts it on my shoulder which is not
    // possible. i should just go into shore like any other shore and then have to portage myself, no special portage
    // button"): a portage landing is a landing like any other. E noses in to the trail's put-in and you step out there
    // with the canoe beached (updateLanding ends as stepOut does); shouldering is your own Q on the hull, once it is
    // unloaded (packs.js hullAction). Any other bank close enough lets you step out where you are.
    const land = this.suppressLanding ? null : this.nearestLanding();
    const gap = this.shoreGap();
    if (this.damAhead && !warning) this.offerHaul(this.damAhead); // the dam's E outranks the shore's
    else if (land) {
      const p = land.def;
      if (!warning) this.prompt = { key: 'E', text: `Go ashore · Portage: ${p.name} · ${p.rods} rods (${fmtDist(p.lengthM / HS)})` }; // the sea's warning outranks the shore
      if (inp.pressed('KeyE') && !(this.suppressNoseIn > 0)) this.landing = { land, t: 0 };
    } else if (gap || this.world.campAccess) {
      // round world: a campsite's landing near, or one in reach where the bank here is too steep to walk up
      const cl = this.world.campAccess ? this.campLandingNear(gap ? CAMP_LANDING.far : CAMP_LANDING.near) : null;
      const camp = cl && (cl.d < CAMP_LANDING.near || this.steepBank(gap)) ? cl : null;
      if (camp) {
        if (!warning) this.prompt = { key: 'E', text: "Go ashore · the campsite's landing" };
        if (inp.pressed('KeyE') && !(this.suppressNoseIn > 0)) this.ashore = { sx: camp.x, sz: camp.z, t: 0, limit: 8 + camp.d / 1.1 };
      } else if (gap) {
        if (!warning) this.prompt = { key: 'E', text: 'Go ashore' };
        if (inp.pressed('KeyE') && !(this.suppressNoseIn > 0)) this.goAshore(gap);
      } else if (!warning && this.bilge > 0.04 && !paddling) this.prompt = { key: 'Q', text: 'Bail · hold' }; // cons B
    } else if (!warning && this.bilge > 0.04 && !paddling) this.prompt = { key: 'Q', text: 'Bail · hold' }; // cons B
    if (bailing) this.prompt = { key: 'Q', text: 'Bailing…' };
  }

  // cons B: the sea coming aboard (SEA): spray off the bow in a blow, water over the gunwale past SEA.ship, the drag and
  // the bail. H the wind-wave here (m), cosRel the bow on the wind (1 running before it, -1 into it), shelter the lee's
  // share of the wind, paddling a stroke or a sweep held, busy the hands on a brace, the rod or the climb. Q held with the
  // paddle still bails. Returns whether it is bailing.
  seaAboard(dt, H, cosRel, shelter, paddling, busy) {
    // game minutes this frame: the day's own clock (main.js sets this.day), stopped behind the pause card
    const d = this.day, gameMin = d && 'hoursPerTick' in d ? dt * d.hoursPerTick * 60 : (dt * (this.paceTable.clock || 1)) / 60;
    const S = this.sea, st = this.canoe.state;
    const steady = this.gear ? this.gear.stability : 1;
    const a = (Math.acos(clamp(cosRel, -1, 1)) * 180) / Math.PI; // 0 running before the sea .. 180 head on
    const cruise = LIFE.cruise * (this.gear ? this.gear.cruise : 1), pace = clamp(Math.abs(this.speed) / cruise, 0, 1.3);
    let share = seaAngle(a);
    if (a > 140) share *= 1 + SEA.head * smoothstep(140, 180, a) * pace; // driving into it ships it green over the bow
    const over = Math.max(0, H - SEA.ship);
    const shipping = (SEA.rate * Math.pow(over, 1.5) * share) / steady;
    this.bilge = Math.min(1, this.bilge + shipping * gameMin);
    // the bail: Q held, the paddle still, not with the camera up (its Q is the zoom)
    const bailing = this.bilge > 0.002 && !paddling && !busy && this.pace !== 'life' && this.input.held('KeyQ');
    if (bailing) this.bilge = Math.max(0, this.bilge - SEA.bail * gameMin);
    // the drag: the water's weight, and a head sea
    this._seaDrag = 1 + SEA.slow * this.bilge + SEA.seaDrag * Math.max(0, H - 0.25) * (0.5 - 0.5 * cosRel);
    st.bilge = this.bilge;
    S.H = H; S.shipping = shipping; S.bailing = bailing; S.shelter = shelter; S.swamped = this.bilge >= 1;
    S.spray = smoothstep(SEA.spray, SEA.spray + 0.35, H) * (0.35 + 0.65 * Math.min(1, share));
    this.emitSea(dt, cosRel, shipping, bailing);
    return bailing;
  }
  // the sea seen and heard: bursts of spray off the bow (head on), the windward side (broadside) or the stern (a following
  // sea), a slap when one comes aboard, and the bailer's throws over the side
  emitSea(dt, cosRel, shipping, bailing) {
    const S = this.sea, rp = this.ripples, f = this.forward, r = { x: -f.z, z: f.x };
    const wd = this.wind ? this.wind.dir : { x: 0, z: 1 }, U = (this.wind ? this.wind.speed : 0) * S.shelter;
    if (S.spray > 0.01 && rp) {
      this._sprayAcc += dt * 1.6 * S.spray; // bursts a second
      while (this._sprayAcc >= 1) {
        this._sprayAcc -= 1;
        const along = cosRel < -0.35 ? 2.3 : cosRel > 0.55 ? -2.3 : (Math.random() - 0.5) * 2.2;
        const side = -Math.sign(r.x * wd.x + r.z * wd.z) || 1; // the windward gunwale
        const px = this.x + f.x * along + r.x * side * 0.35, pz = this.z + f.z * along + r.z * side * 0.35;
        const n = 14 + Math.floor(22 * S.spray);
        for (let i = 0; i < n; i++) { // a sheet thrown up off the hull and blown back over it, fine drops and a few big blobs
          const k = 0.5 + Math.random() * 0.9, big = Math.random() < 0.3, sx = (Math.random() - 0.5) * 0.8;
          this.ripples.spawn(1, px + f.x * sx + (Math.random() - 0.5) * 0.3, this.level + 0.15 + Math.random() * 0.2, pz + f.z * sx + (Math.random() - 0.5) * 0.3,
            big ? 0.14 + Math.random() * 0.1 : 0.07 + Math.random() * 0.08, big ? 0.26 : 0.05, 0.6 + Math.random() * 0.6,
            wd.x * (0.5 + 0.15 * U) * k - r.x * side * 0.5 + (Math.random() - 0.5) * 0.8, 1.8 + Math.random() * 2.8, wd.z * (0.5 + 0.15 * U) * k - r.z * side * 0.5 + (Math.random() - 0.5) * 0.8);
        }
        if (this.audio && shipping > 0.002 && Math.random() < 0.7) this.audio.splash(0.35 + Math.min(0.6, shipping * 8));
      }
    } else this._sprayAcc = 0;
    if (bailing) {
      this._bailAcc += dt;
      if (this._bailAcc >= 0.9) { // a throw over the side
        this._bailAcc = 0;
        const side = this.canoe.state.side || 1, px = this.x + r.x * side * 0.6, pz = this.z + r.z * side * 0.6;
        if (rp) for (let i = 0; i < 7; i++) rp.spawn(1, px, this.level + 0.3, pz, 0.05 + Math.random() * 0.05, 0.03, 0.45 + Math.random() * 0.2, r.x * side * (1.2 + Math.random()), 0.8 + Math.random() * 0.8, r.z * side * (1.2 + Math.random()));
        if (this.audio) this.audio.splash(0.25);
      }
    } else this._bailAcc = 0.6; // the first throw comes soon after Q goes down
  }

  // The nearest shore to the hull (middle, bow and stern are tried): { x, z, sd } of the closest sample, or
  // null when there is more than ASHORE_RADIUS metres of water between.
  shoreGap() {
    const w = this.world, f = this.forward;
    let best = null;
    for (const t of [0, 2.4, -2.4]) {
      const px = this.x + f.x * t, pz = this.z + f.z * t, sd = w.shoreAt(px, pz);
      if (-sd < ASHORE_RADIUS && (!best || sd > best.sd)) best = { x: px, z: pz, sd };
    }
    return best;
  }

  // Nose in: steer for the point of the shoreline nearest the hull, then step out there.
  goAshore(at) {
    const g = this.world.deeperDir(at.x, at.z);
    this.ashore = { sx: at.x + g.x * at.sd, sz: at.z + g.z * at.sd, t: 0 };
  }

  // The owner: "I want to be able to escape a nose in. Sometimes I'll start to nose in when I didn't want to."
  // S (back-paddle, as on the water) or E again calls off a nose-in or a landing: you keep the canoe, backing off a
  // little. S counts only once it has been let go after the nose-in began (so a back-paddle held into it is no cancel).
  backOff(A) {
    const inp = this.input, back = inp.held('KeyS', 'ArrowDown');
    if (!back) A.armed = true;
    if (!((A.armed && back) || (A.t > 0.15 && inp.pressed('KeyE')))) return false;
    this.ashore = null; this.landing = null;
    this.speed = Math.min(this.speed, 0) - 0.4; // a back stroke off the bank
    this.suppressNoseIn = 1.0;                  // and a moment before E noses in again
    return true;
  }

  updateAshore(dt) {
    const A = this.ashore, w = this.world, st = this.canoe.state;
    A.t += dt;
    if (this.backOff(A)) return;
    const dx = A.sx - this.x, dz = A.sz - this.z, d = Math.hypot(dx, dz);
    const target = Math.atan2(-dz, dx);
    let dh = target - this.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    this.heading += dh * (1 - Math.exp(-dt * 2.5));
    this.speed = lerp(this.speed, 1.2, 1 - Math.exp(-dt * 2));
    const f = this.forward;
    this.x += f.x * this.speed * dt; this.z += f.z * this.speed * dt;
    st.power = 0.5; st.stroke = (st.stroke + dt * 0.8) % 1; st.drive = 1; st.turn = 0;
    this.placeOnWater(dt);
    this.emitWater(dt);
    this.prompt = { key: 'S', text: 'Nosing in… · back-paddle (or E) to call it off' };
    const bowSd = w.shoreAt(this.x + f.x * 2.6, this.z + f.z * 2.6);
    if (bowSd > 0.6 || d < 1.0 || A.t > (A.limit || 8)) this.stepOut(); // (round world: limit, the time a campsite's landing further off takes)
  }

  // The bow grounds: the hull is beached with its nose up the bank and its stern afloat, and you stand beside
  // it on the land with the choice of shouldering it or leaving it there.
  stepOut() {
    const w = this.world;
    let sx = this.x, sz = this.z, sd = w.shoreAt(sx, sz);
    for (let i = 0; i < 12 && Math.abs(sd) > 0.15; i++) { const g = w.deeperDir(sx, sz); sx += g.x * sd; sz += g.z * sd; sd = w.shoreAt(sx, sz); } // walk the distance field onto the waterline
    const g = w.deeperDir(sx, sz), lx = -g.x, lz = -g.z; // landward
    const heading = Math.atan2(-lz, lx);
    const hx = sx + lx * 0.8, hz = sz + lz * 0.8;
    const side = this.canoe.state.side || 1, rx = -lz, rz = lx;
    let px = sx + lx * 2.2 + rx * side * 1.3, pz = sz + lz * 2.2 + rz * side * 1.3;
    if (w.shoreAt(px, pz) < 0.3 || !w.isReady(px, pz)) { px = sx + lx * 3.0; pz = sz + lz * 3.0; }
    this.x = px; this.z = pz; this.heading = heading; this.speed = 0; this.yawRate = 0; this.boost = 1;
    this.mode = 'walk'; this.ashore = null; this.balance = 0; this.extraRoll = 0; this.bob = null;
    // (fb3 A: no "choice" after stepping out: the canoe is beached, nosed in, and the dot on it offers a held E Push it
    // off (fb4 A: it had read Get in, which put you back out at a launch point facing away) and Q Shoulder it)
    this.carry = { trail: null, drop: { x: hx, z: hz, heading }, hitCooldown: 0, from: null, choice: false };
    this.canoe.state.stroke = 0; this.canoe.state.power = 0;
    this.restHull(hx, hz, heading);
    this.placeOnGround();
    if (this.audio) this.audio.paddleDip();
  }

  // Over you go. The hull floats upside down and drifts downwind; you are in the water beside it, swimming.
  capsize() {
    const f = this.forward, r = { x: -f.z, z: f.x }, side = this.canoe.state.side;
    this.swim = { hull: { cx: this.x, cz: this.z, heading: this.heading }, t: 0 };
    this.x += r.x * side * 1.1; this.z += r.z * side * 1.1;
    this.mode = 'swim'; this.speed = 0; this.yawRate = 0; this.balance = 0; this.extraRoll = 0;
    this.sea.swamped = this.bilge >= 1; this.bilge = 0; // cons B: (righting it leaves SEA.righted in it)
    const st = this.canoe.state; st.bilge = 0;
    st.mode = 'swim'; st.swimHull = true; st.swimHeading = this.heading; st.power = 0; st.swimSide = side;
    if (this.audio) { this.audio.paddleDip(); this.audio.paddleDip(); }
    const h = this.swim.hull;
    if (this.ripples) for (let i = 0; i < 40; i++) {
      const a = Math.random() * Math.PI * 2, rr = 0.5 + Math.random() * 2.5;
      this.ripples.spawn(1, h.cx + Math.cos(a) * rr * 0.6, this.level + 0.05, h.cz + Math.sin(a) * rr * 0.6, 0.08 + Math.random() * 0.1, 0.05, 0.6 + Math.random() * 0.5, Math.cos(a) * rr, 1.5 + Math.random() * 2.5, Math.sin(a) * rr);
    }
  }

  // In the water: after a capsize beside the overturned hull (swim.hull), or from the shore past your depth with the
  // canoe left where it lies (swim.hull null). W swims a slow breaststroke (Shift a hard one), still you tread water;
  // the energy pays more for it (energy.js). A rock standing out of the water or a dock holds you off; from the shore,
  // where it is shallow enough you stand and wade out, and Space held into a rock, a dock or a bank low enough over the
  // water climbs you out onto it. E at the canoe: right it and climb in (a capsize), or push the beached canoe off and
  // climb in.
  updateSwim(dt) {
    const inp = this.input, w = this.world, sw = this.swim, st = this.canoe.state, rig = this.canoe.rig, hull = sw.hull;
    sw.t += dt;
    const hustle = this.hustleKey();
    const { moving, mx, mz } = this.steerOnFoot(dt, SWIM.turn * 3);
    this.speed += ((moving ? 1 : 0) * (hustle ? SWIM.hustle : SWIM.speed) - this.speed) * (1 - Math.exp(-dt * 3));
    const wd = this.wind ? this.wind.dir : { x: 0, z: 0 }, U = this.wind ? this.wind.speed : 0;
    // after a capsize you stay out where the hull is (no wading off and leaving it upside down); from the shore anywhere
    const swimOk = (x, z) => w.inBounds(x, z, 40) && w.isReady(x, z) && (!hull || w.shoreAt(x, z) < -0.5);
    let nx = this.x + (mx * this.speed * this.boost + wd.x * 0.01 * U) * dt, nz = this.z + (mz * this.speed * this.boost + wd.z * 0.01 * U) * dt;
    if (!swimOk(nx, nz)) { nx = this.x; nz = this.z; this.speed *= 0.5; }
    this.level = w.levelAt(nx, nz);
    // held off whatever stands within SWIM_CLEAR of the surface (as if his feet were there: clearOf holds off what
    // rises a step over the feet)
    const near = w.tiles ? w.tiles.treesNear(nx, nz, 4.5) : [], yb = this.level - SWIM_CLEAR - STEP_UP;
    // the overturned hull floats beside you: you swim round it, not through it
    if (hull) near.push({ x: hull.cx, z: hull.cz, ux: Math.cos(hull.heading), uz: -Math.sin(hull.heading), hx: 2.3, hz: 0.42, box: true });
    this.clearOf(nx, nz, yb, near, _held);
    if (_held.hit) {
      nx = _held.x; nz = _held.z;
      if (this.blockedAt(nx, nz, yb, near) && !this.blockedAt(this.x, this.z, yb, near)) { nx = this.x; nz = this.z; }
    }
    if (!hull && this.carry) { // (a swim from shore always has the canoe somewhere: this.carry.drop)
      // shallow enough to stand: on your feet, wading
      const bed = this.supportAt(nx, nz, this.level - 0.2, near);
      if (this.level - bed < STAND_DEPTH && w.shoreAt(nx, nz) > -40) { this.x = nx; this.z = nz; this.leaveWater(bed); this.setMove('wade', dt, { depth: this.level - bed }); return; }
      // Space held into something low enough over the water: climb out onto it
      if (moving && (inp.held('Space') || inp.pressed('Space'))) {
        const a = this.traverseAhead(this.x, this.z, this.level - 1.0, mx, mz, near, true);
        if (a) {
          this.leaveWater(this.level - 1.1);
          this.startAct(a, this.level - 1.1);
          this.prompt = null;
          return;
        }
      }
    }
    this.x = nx; this.z = nz;
    const waveS = this.water ? this.water.waveAt(this.x, this.z) : 0;
    if (hull) {
      // the empty hull drifts downwind faster than you swim, so do not dawdle
      const cx = hull.cx + wd.x * 0.035 * U * dt, cz = hull.cz + wd.z * 0.035 * U * dt;
      if (w.shoreAt(cx, cz) < -1.5 && w.isReady(cx, cz)) { hull.cx = cx; hull.cz = cz; }
      hull.heading += 0.05 * dt;
      const waveC = this.water ? this.water.waveAt(hull.cx, hull.cz) : 0;
      rig.position.set(hull.cx, w.levelAt(hull.cx, hull.cz) + 0.05 + waveC, hull.cz);
      rig.rotation.set(0, hull.heading, 0);
    } else {
      rig.position.set(this.x, this.level, this.z);
      rig.rotation.set(0, this.heading, 0);
    }
    this.canoe.swimmer.set(this.x, this.level + waveS - 0.15, this.z);
    st.mode = 'swim'; st.swimHull = !!hull; st.swimHeading = this.heading;
    // the stroke from what the swimmer actually makes good
    const moved = Math.hypot(this.x - (this._fx ?? this.x), this.z - (this._fz ?? this.z));
    const raw = dt > 0 && moved < 1 ? Math.min(3, moved / dt) : 0;
    this._fx = this.x; this._fz = this.z;
    st.speed += (raw - st.speed) * (1 - Math.exp(-dt * 12));
    st.walkSpeed += ((Math.abs(this.speed) > 0.05 ? 1 : 0) - st.walkSpeed) * (1 - Math.exp(-dt * 6));
    st.walk += (0.6 + Math.abs(this.speed)) * dt * 3.0;
    const bedHere = this.groundAt(this.x, this.z);
    this.setMove(this.speed > 0.15 ? 'swim' : 'tread', dt, { y: this.level, depth: Math.max(0, this.level - bedHere), speed: raw });
    if (hull) {
      const d = Math.hypot(hull.cx - this.x, hull.cz - this.z);
      if (d < 2.4) {
        this.prompt = { key: 'E', text: 'Right the canoe and climb back in' };
        if (inp.pressed('KeyE')) this.rightHull();
      } else this.prompt = { key: null, text: `You are in the water — swim to the canoe (${fmtDist(d)})` };
      return;
    }
    // from the shore: the canoe where you left it (r3 replay: none at all before the staff talk lends one)
    const drop = !onboarding.noCanoe && this.carry && this.carry.drop, dd = drop ? Math.hypot(drop.x - this.x, drop.z - this.z) : Infinity;
    if (dd < 3.4) {
      // fb4 A: in where it floats (or where a push would float it: packs.js pushPlan), as it lies; no launch point
      const pk = this.packs, floats = !!(pk && pk.afloat && pk.afloat(drop));
      this.prompt = { key: 'E', text: floats ? 'Climb into the canoe' : 'Push the canoe off and climb in' };
      if (inp.pressed('KeyE') && !this.swimIn()) this.prompt = { key: null, text: 'The canoe lies too far up the bank — wade ashore and launch it' };
      return;
    }
    const far = drop ? fmtDist(dd) : null;
    this.prompt = { key: null, text: `Swimming${far ? ` · the canoe is ${far} away` : ''}` };
  }

  // E beside the overturned hull (a capsize: swim.hull): the canoe rights itself and you haul in over the gunwale on your
  // side (co-op round 3: coop-boat.js calls it too, for a friend's hull just handed over)
  rightHull() {
    const hull = this.swim && this.swim.hull, st = this.canoe.state;
    if (this.mode !== 'swim' || !hull) return false;
    // which side of the hull you are on: the canoe rights itself and you haul in over that gunwale
    const rx = Math.sin(hull.heading), rz = Math.cos(hull.heading);
    st.climbSide = (this.x - hull.cx) * rx + (this.z - hull.cz) * rz >= 0 ? 1 : -1;
    st.climb = 1.4; // seconds of righting the hull and climbing in (canoe.js counts it down)
    this.mode = 'paddle'; this.x = hull.cx; this.z = hull.cz; this.heading = hull.heading; this.speed = 0; this.yawRate = 0;
    this.swim = null; st.mode = 'paddle'; st.swimHull = false; st.stroke = 0; st.power = 0; this.bob = null; this.balance = 0;
    this.bilge = SEA.righted; st.bilge = this.bilge; // cons B: righted, it comes up with water in it: bail
    // cons B: and you right it end on to the sea (bow up or down wind, whichever it lay nearer), not broadside, so
    // a blow that put you over does not put you straight over again
    if (this.wind) { const wd = this.wind.dir, down = Math.atan2(-wd.z, wd.x); let d = down - this.heading; d = Math.atan2(Math.sin(d), Math.cos(d)); this.heading = Math.abs(d) <= Math.PI / 2 ? down : down + Math.PI; st.swimHeading = this.heading; }
    this.placeOnWater();
    return true;
  }
  // E swimming beside the canoe left on the shore (a swim from shore): pushed off where a push floats it and climbed into
  // as it lies (co-op round 3: coop-boat.js too). False when it lies too far up the bank
  swimIn() {
    const drop = this.carry && this.carry.drop, st = this.canoe.state;
    if (this.mode !== 'swim' || !drop || onboarding.noCanoe) return false;
    const pk = this.packs, floats = !!(pk && pk.afloat && pk.afloat(drop)), plan = !floats && pk && pk.pushPlan ? pk.pushPlan(drop) : null;
    const at = floats ? drop : plan ? plan.to : null, L = at ? null : this.launchFrom(drop.x, drop.z, 10);
    if (!at && !L) return false;
    const side = (this.x - drop.x) * Math.sin(drop.heading) + (this.z - drop.z) * Math.cos(drop.heading) >= 0 ? 1 : -1;
    this.launch(at ? { x: at.x, z: at.z, heading: at.heading ?? drop.heading, inPlace: true } : L);
    if (this.mode === 'paddle') { st.climbSide = side; st.climb = 1.4; st.swimHull = false; }
    return true;
  }

  // fb C: after canoe.update (main.js). canoe.js's swim pose is the capsize's, the hull turned over beside the swimmer; a
  // swim from shore leaves the hull lying where it was beached, so it is put back there
  afterRig() {
    if (this.mode !== 'swim' || !this.swim || this.swim.hull || !this.restAt) return;
    const h = this.canoe.hull;
    if (h.parent === this.canoe.rig) return;
    h.position.copy(this.restAt.p); h.rotation.copy(this.restAt.r); h.updateMatrixWorld();
  }

  placeOnWater(dt = 1 / 60) {
    const w = this.world, rig = this.canoe.rig, st = this.canoe.state;
    const level = w.levelAt(this.x, this.z);
    this.level = level;
    const f = this.forward, r = { x: -f.z, z: f.x };
    const wave = (dx, dz) => (this.water ? this.water.waveAt(this.x + dx, this.z + dz) : 0);
    // a hull averages the water under it: sample five points along the keel, pitch from the ends
    const hb = wave(f.x * 2, f.z * 2), hs = wave(-f.x * 2, -f.z * 2), hm = wave(0, 0), h1 = wave(f.x, f.z), h2 = wave(-f.x, -f.z);
    const hr = wave(r.x * 0.5, r.z * 0.5), hl = wave(-r.x * 0.5, -r.z * 0.5);
    const y = level + FLOAT_OFFSET - SEA.sink * this.bilge + (hb + hs + hm + h1 + h2) / 5; // cons B: lower with water aboard
    const felt = Math.sign(this.speed) * this.feltSpeed; // the bow lifts, and the water line shows, as at the old cruise
    const pitch = Math.atan2(hb - hs, 4) * 0.6 + felt * 0.012;
    const roll = Math.atan2(hr - hl, 1) * 0.5 + this.yawRate * 0.12 + st.side * st.power * 0.035 * Math.sin(st.stroke * Math.PI * 2) + this.extraRoll;
    const k = 1 - Math.exp(-dt * 5);
    if (!this.bob || !Number.isFinite(this.bob.y)) this.bob = { y, pitch, roll };
    if (!Number.isFinite(y)) return;
    this.bob.y += (y - this.bob.y) * k; this.bob.pitch += (pitch - this.bob.pitch) * k; this.bob.roll += (roll - this.bob.roll) * k;
    rig.position.set(this.x, this.bob.y, this.z);
    rig.rotation.set(0, this.heading, 0);
    rig.rotateZ(-this.bob.pitch);
    rig.rotateX(this.bob.roll);
    st.mode = 'paddle'; st.speed = felt;
  }

  // wake rings behind the stern, a bow ripple, and splashes where the paddle bites
  emitWater(dt) {
    if (!this.ripples) return;
    // the flecks and the splashes read the felt speed (the speed at life, toward the old cruise under the boost), and
    // the flecks come as many to the metre as at life however fast the time-lapse carries the hull
    const sp = this.feltSpeed, f = this.forward, y = this.level + 0.04, st = this.canoe.state;
    // a few soft flecks shed from the bow wave and the stern eddy, left behind as a thin trail (the line round
    // the hull itself is canoe.js's water line)
    if (sp > 0.35) {
      const r = { x: -f.z, z: f.x };
      this.bubbleAcc += dt * (5 + 17 * Math.min(1, sp / 2.5)) * (this.boost / Math.min(this.boost, 2.1));
      while (this.bubbleAcc >= 1) {
        this.bubbleAcc -= 1;
        let t = Math.random() * 2 - 1;
        t = Math.sign(t) * Math.pow(Math.abs(t), 0.3);
        const side = Math.random() < 0.5 ? -1 : 1;
        const hw = 0.42 * Math.pow(1 - Math.pow(Math.abs(t), 4), 0.6) + 0.1;
        const along = t * 2.5;
        const px = this.x + f.x * along + r.x * side * hw, pz = this.z + f.z * along + r.z * side * hw;
        const out = 0.2 + Math.random() * 0.35, back = (0.05 + Math.random() * 0.2) * sp;
        this.ripples.spawn(3, px, this.level + 0.03, pz, 0.03 + Math.random() * 0.04, 0.07 + Math.random() * 0.08, 1.0 + Math.random() * 1.2,
          r.x * side * out - f.x * back, 0, r.z * side * out - f.z * back);
      }
    }
    if (st.power > 0.4) {
      const prev = this.prevStroke, cur = st.stroke;
      const catchNow = prev > 0.85 && cur < 0.15, exitNow = prev < 0.5 && cur >= 0.5;
      if (catchNow || exitNow) {
        if (catchNow && this.audio) this.audio.paddleDip();
        const b = st.blade.clone();
        this.canoe.rig.localToWorld(b);
        const n = catchNow ? 7 : 4;
        for (let i = 0; i < n; i++) {
          const a = Math.random() * Math.PI * 2, r = 0.4 + Math.random() * 1.2;
          this.ripples.spawn(1, b.x, y + 0.05, b.z, 0.07 + Math.random() * 0.08, 0.05, 0.55 + Math.random() * 0.3,
            Math.cos(a) * r + f.x * sp * 0.4, 1.2 + Math.random() * 1.8, Math.sin(a) * r + f.z * sp * 0.4);
        }
      }
      this.prevStroke = cur;
    }
  }

  updateLanding(dt) {
    // glide the canoe to the launch point and step out there, the canoe beached (fb3 A: it had gone straight onto
    // your shoulders at the trail end; now the landing is a landing, and the shoulder is your own Q on the hull).
    // The fb3 join: in to the trail's put-in, the waterline nearest the trail's end (an end can lie a few metres up the
    // bank), by way of the launch point off it when that is on the way. The glide had aimed at the trail's end itself and
    // stopped after 8 s, short of it from the edge of the prompt's 28 m, and the step-out then took the nearest shore:
    // once 23 m from the trail, off round a point, so the carry began through the trees.
    const L = this.landing, trail = L.land.trail, w = this.world;
    if (this.backOff(L)) return;
    if (!L.put) {
      const e = trail.def.pts[L.land.end === 0 ? 0 : trail.def.pts.length - 1];
      let sx = e[0], sz = e[1], sd = w.shoreAt(sx, sz);
      for (let i = 0; i < 24 && Math.abs(sd) > 0.15; i++) { const g = w.deeperDir(sx, sz); sx += g.x * sd; sz += g.z * sd; sd = w.shoreAt(sx, sz); }
      if (!w.isReady(sx, sz) || Math.abs(sd) > 0.5) { sx = e[0]; sz = e[1]; }
      const l = L.land.launch, dPut = Math.hypot(sx - this.x, sz - this.z);
      L.put = { x: sx, z: sz };
      L.via = l && Math.hypot(l.x - this.x, l.z - this.z) > 6 && dPut > Math.hypot(sx - l.x, sz - l.z) + 2 ? { x: l.x, z: l.z } : null;
      L.limit = 8 + (L.via ? Math.hypot(l.x - this.x, l.z - this.z) + Math.hypot(sx - l.x, sz - l.z) : dPut) / 1.2;
    }
    const aim = L.via || L.put, tx = aim.x, tz = aim.z;
    const dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz);
    const target = Math.atan2(-dz, dx);
    let dh = target - this.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    this.heading += dh * (1 - Math.exp(-dt * 2.5));
    this.speed = lerp(this.speed, 1.4 + Math.min(2.4, (L.via ? d + 12 : d) * 0.14), 1 - Math.exp(-dt * 2.5)); // (brisker from the prompt's edge)
    const f = this.forward;
    this.x += f.x * this.speed * dt; this.z += f.z * this.speed * dt;
    this.canoe.state.power = 0.5; this.canoe.state.stroke = (this.canoe.state.stroke + dt * 0.8) % 1; this.canoe.state.drive = 1; this.canoe.state.turn = 0;
    this.placeOnWater(dt);
    this.emitWater(dt);
    this.prompt = { key: 'S', text: 'Landing… · back-paddle (or E) to call it off' };
    L.t += dt;
    if (L.via) { if (d < 5 || w.shoreAt(this.x + f.x * 2.6, this.z + f.z * 2.6) > -0.3 || L.t > L.limit * 0.6) L.via = null; return; }
    if (w.shoreAt(this.x + f.x * 2.6, this.z + f.z * 2.6) > 0.6 || d < 1.0 || L.t > L.limit) {
      this.landing = null;
      this.stepOut();
    }
  }

  trailPoint(trail, dist) {
    const { pts, cum } = trail;
    let i = 1;
    while (i < cum.length - 1 && cum[i] < dist) i++;
    const t = clamp((dist - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]), 0, 1);
    const x = lerp(pts[i - 1][0], pts[i][0], t), z = lerp(pts[i - 1][1], pts[i][1], t);
    let tx = pts[i][0] - pts[i - 1][0], tz = pts[i][1] - pts[i - 1][1];
    const L = Math.hypot(tx, tz) || 1;
    return { x, z, tx: tx / L, tz: tz / L };
  }

  // The way the figure is turned: the heading at once from his own eyes, at a rod or over a vault; seen from outside the body
  // comes round after the look (poses.js bodyYaw: it had spun on the spot with the mouse, feet and all). How it looks only:
  // the heading, the keys and what he can reach are as they were.
  bodyTurn(dt, moving, exact) {
    const o = this.turned || (this.turned = { yaw: this.heading, w: 0 }), st = this.canoe.state;
    if (exact || !(dt > 0) || !Number.isFinite(o.yaw)) { o.yaw = this.heading; o.w = 0; st.lookYaw = 0; return o.yaw; }
    return bodyYaw(st, o, this.heading, moving, dt);
  }

  placeOnGround(yaw = this.bodyTurn(0, false, true)) {
    const rig = this.canoe.rig;
    rig.position.set(this.x, (this.foot ? this.foot.y : this.groundAt(this.x, this.z)) + 0.1, this.z);
    rig.rotation.set(0, yaw, 0);
    this.canoe.state.mode = this.carry && this.carry.drop ? 'walk' : 'carry';
  }

  // nearest point of the trail to (x, z): its distance, and how far along the trail it lies
  nearestOnTrail(trail, x, z) {
    const { pts, cum } = trail;
    let best = { dist: Infinity, along: 0 };
    for (let i = 1; i < pts.length; i++) {
      const ax = pts[i - 1][0], az = pts[i - 1][1], bx = pts[i][0], bz = pts[i][1];
      const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-6;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / L2, 0, 1);
      const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
      if (d < best.dist) best = { dist: d, along: cum[i - 1] + t * Math.sqrt(L2) };
    }
    return best;
  }

  // ---- fb C: the walker among things: what holds him, what is under him, what he can get over ----------------------

  // the water over the feet at (x, z) when they stand at y (0 on dry land)
  depthAt(x, z, y) {
    const w = this.world;
    return w.shoreAt(x, z) < 1 ? Math.max(0, w.levelAt(x, z) - y) : 0;
  }

  // The walker's circle at (x, z), the feet at y, held clear of everything in `near`: the trunks, the solids' parts that
  // rise more than a step over the feet (and start below his head), the props taller than a step (a wall, a tent, a
  // post; a deck no higher than a step is stood on). Round up to four times, as one push can send him into another.
  // Into out { x, z, hit, trunk } (trunk: a trunk or a small solid, a scree block or a stump, that held him: he eases
  // round it rather than standing stuck against it; a big rock or a wall he stands at, to climb it say).
  clearOf(x, z, y, near, out) {
    const level = y + STEP_UP, head = y + HEAD, R = BODY_R;
    out.hit = false; out.trunk = null; out.solid = null;
    const small = (s) => s.maxX - s.minX < 1.6 && s.maxZ - s.minZ < 1.6;
    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      for (const t of near) {
        if (t.shape) { if (t.shape.push(x, z, R, level, head, _push)) { x = _push.x; z = _push.z; moved = true; out.solid = t; if (small(t.shape)) out.trunk = t; } continue; }
        if (t.top !== undefined && t.top <= level) continue;
        if (t.box) {
          // fb2 E: the circle against the box itself, its corners round (the R-grown rectangle's square corners held a
          // walker passing a wall's end, a flight's side or a door post by a few centimetres his circle never touched)
          const px = x - t.x, pz = z - t.z, a = px * t.ux + pz * t.uz, b = -px * t.uz + pz * t.ux;
          const ca = clamp(a, -t.hx, t.hx), cb = clamp(b, -t.hz, t.hz), ea = a - ca, eb = b - cb, e2 = ea * ea + eb * eb;
          if (e2 >= R * R) continue;
          if (e2 > 1e-10) { // outside the box, within R of it: out along the line from its nearest point
            const e = Math.sqrt(e2), k = (R - e) / e, da = ea * k, db = eb * k;
            x += t.ux * da - t.uz * db; z += t.uz * da + t.ux * db;
          } else { // the middle inside it: out by the nearer side, as before
            const da = t.hx + R - Math.abs(a), db = t.hz + R - Math.abs(b);
            if (da < db) { const s = Math.sign(a) || 1; x += t.ux * s * da; z += t.uz * s * da; }
            else { const s = Math.sign(b) || 1; x += -t.uz * s * db; z += t.ux * s * db; }
          }
          moved = true;
          continue;
        }
        const dx = x - t.x, dz = z - t.z, d = Math.hypot(dx, dz), keep = t.r + R;
        if (d < keep) {
          if (d > 1e-4) { x = t.x + (dx / d) * keep; z = t.z + (dz / d) * keep; } else x = t.x + keep;
          moved = true;
          if (t.top === undefined && !t.tent) out.trunk = t;
        }
      }
      if (!moved) break;
      out.hit = true;
    }
    out.x = x; out.z = z;
    return out;
  }

  // does the walker's circle at (x, z), the feet at y, reach into anything (by more than a few centimetres)?
  blockedAt(x, z, y, near) {
    const level = y + STEP_UP, head = y + HEAD, R = BODY_R - 0.04;
    for (const t of near) {
      if (t.shape) { if (t.shape.overlaps(x, z, R, level, head, 0)) return true; continue; }
      if (t.top !== undefined && t.top <= level) continue;
      const dx = x - t.x, dz = z - t.z;
      if (t.box) { // (fb2 E: corners round, as clearOf's)
        const a = dx * t.ux + dz * t.uz, b = -dx * t.uz + dz * t.ux, ea = a - clamp(a, -t.hx, t.hx), eb = b - clamp(b, -t.hz, t.hz);
        if (ea * ea + eb * eb < R * R) return true;
        continue;
      }
      if (dx * dx + dz * dz < (t.r + R) ** 2) return true;
    }
    return false;
  }

  // the top of whatever is at (x, z) seen from above, for getting over it: the drawn ground, a solid's top there (a rock,
  // a log, a cliff's block), a prop's top; Infinity inside a trunk, a wall or a prop with no top. fb2 E: and inside a
  // store's stairs, its deck and the walls beside a flight (stream C's `stair`, `store` and `wall` boxes): they are
  // walked up (a tread is a step, STEP_UP), never climbed or vaulted, so Space is not offered at them
  topAt(x, z, near) {
    let y = this.groundAt(x, z);
    for (const t of near) {
      if (t.shape) { if (t.shape.maxY > y) { const h = t.shape.heightAt(x, z); if (h > y) y = h; } continue; }
      const dx = x - t.x, dz = z - t.z;
      const inside = t.box ? Math.abs(dx * t.ux + dz * t.uz) <= t.hx && Math.abs(-dx * t.uz + dz * t.ux) <= t.hz : dx * dx + dz * dz <= t.r * t.r;
      if (inside) { if (t.top === undefined || t.stair || t.store || t.wall) return Infinity; if (t.top > y) y = t.top; }
    }
    return y;
  }

  // can he stand at (x, z) at height y: on a solid's top no steeper than a rock's walkable grade, on the ground no
  // steeper than a hill's
  standable(x, z, y, near) {
    if (y > this.groundAt(x, z) + 0.05) return this.rockSlope(x, z, y + 0.02, near) <= ROCK_GRADE;
    const e = 0.4, gx = this.groundAt(x + e, z) - this.groundAt(x - e, z), gz = this.groundAt(x, z + e) - this.groundAt(x, z - e);
    return Math.hypot(gx, gz) / (2 * e) <= MAX_GRADE;
  }

  // What is ahead along (mx, mz) for Space to get over, from (x, z) with the feet at y0: { kind: 'vault' | 'climb', top,
  // nearD, far, dur, to: { x, y, z }, heading } or null. Its near edge is the first place, from the body's middle to
  // 0.7 m past its edge, where the top rises abruptly (steeper than a slope can be walked) more than a step over the
  // feet; its top the highest of it, sampled on until it falls back (the far edge) or 2.6 m on. A thin one no higher
  // than the waist is vaulted when there is room to land beyond it; otherwise he climbs onto it if there is room to
  // stand on top. From the water (y0 the feet as a swimmer's) only a climb.
  traverseAhead(x, z, y0, mx, mz, near, fromWater = false) {
    const S = 0.08, w = this.world, heading = Math.atan2(-mz, mx);
    let prev = this.topAt(x, z, near), nearD = -1;
    if (prev === Infinity) return null;
    for (let d = S; d <= BODY_R + 0.7; d += S) {
      const h = this.topAt(x + mx * d, z + mz * d, near);
      if (h === Infinity) return null; // a trunk or a wall first: nothing to get over
      if (h > y0 + LOW_OVER && h - prev > 0.06) { nearD = d; break; }
      prev = h;
    }
    if (nearD < 0) return null;
    let top = -Infinity, far = -1;
    for (let d = nearD; d <= nearD + 2.6; d += S) {
      const h = this.topAt(x + mx * d, z + mz * d, near);
      if (h === Infinity) { if (d - nearD < 0.5) return null; break; }
      if (h <= y0 + LOW_OVER || h < top - 0.5) { far = d; break; }
      if (h > top) top = h;
    }
    const h = top - y0;
    if (!(h > LOW_OVER)) return null;
    // over: a thin one no higher than the waist, with room to land beyond
    if (!fromWater && far >= 0 && h <= VAULT.max && far - nearD <= VAULT.thin) {
      for (const extra of [0.12, 0.3, 0.5]) {
        const d = far + BODY_R + extra, lx = x + mx * d, lz = z + mz * d;
        if (!w.isReady(lx, lz) || !w.inBounds(lx, lz, 40)) break;
        const ly = this.supportAt(lx, lz, y0 + STEP_UP, near);
        if (ly < y0 - DROP_MAX || this.depthAt(lx, lz, ly) > STAND_DEPTH) break;
        if (this.blockedAt(lx, lz, ly, near)) continue;
        return { kind: 'vault', top, nearD, far, dur: VAULT.dur + 0.2 * Math.max(0, h - 0.6), to: { x: lx, y: ly, z: lz }, heading };
      }
    }
    // onto: room to stand on top, the body just past the near edge (the top there, which on a sloping rock is lower
    // than its crown further in)
    for (const inset of [0.06, 0.2, 0.4, 0.65]) {
      const d = nearD + BODY_R + inset;
      if (far >= 0 && d > far - 0.04) break;
      const lx = x + mx * d, lz = z + mz * d, ly = this.topAt(lx, lz, near);
      if (ly === Infinity || ly <= y0 + STEP_UP * 0.6 || ly - y0 > CLIMB.max) continue;
      if (!this.standable(lx, lz, ly, near) || this.blockedAt(lx, lz, ly, near)) continue;
      const dur = CLIMB.dur[0] + (CLIMB.dur[1] - CLIMB.dur[0]) * clamp((ly - y0 - 0.5) / 1.5, 0, 1);
      return { kind: 'climb', top: ly, nearD, far, dur, to: { x: lx, y: ly, z: lz }, heading };
    }
    return null;
  }

  // a vault or a climb begins (traverseAhead's answer), from the feet at fromY
  startAct(a, fromY) {
    const ft = this.foot;
    this.act = { ...a, t: 0, from: { x: this.x, y: fromY, z: this.z }, speed: this.speed };
    ft.air = false; ft.vy = 0; ft.y = fromY;
    this.setMove(a.kind, 0, { restart: true, dur: a.dur, from: this.act.from, to: a.to, top: a.top, heading: a.heading, nearD: a.nearD, far: a.far });
    if (this.audio) this.audio.paddleDip();
  }

  // The body along a vault or a climb (the feet's path; canoe.js poses the limbs on it). A vault: a hand on the top and
  // up (the feet over it a little before halfway), across, and down on the far side, easing in and out. A climb: up
  // the face with the hands on the edge (to u 0.35, the feet as high as the hands let them), a knee onto the edge with
  // the body over it (to 0.7), then standing up and stepping in to where he stands.
  updateAct(dt) {
    const A = this.act, ft = this.foot;
    A.t += dt;
    const u = clamp(A.t / A.dur, 0, 1), fx = A.from.x, fz = A.from.z, tx = A.to.x, tz = A.to.z;
    const L = Math.hypot(tx - fx, tz - fz) || 1e-6, ux = (tx - fx) / L, uz = (tz - fz) / L;
    const ease = (k) => (1 - Math.cos(Math.PI * clamp(k, 0, 1))) / 2;
    let d, y;
    if (A.kind === 'vault') {
      const peak = A.top + 0.1;
      d = L * ease(u);
      y = u < 0.45 ? A.from.y + (peak - A.from.y) * Math.sin((u / 0.45) * Math.PI / 2) : peak + (A.to.y - peak) * (1 - Math.cos(((u - 0.45) / 0.55) * Math.PI / 2));
    } else {
      const edge = Math.max(0, A.nearD - BODY_R * 0.6), over = A.nearD + 0.04, hang = A.top - Math.min(0.95, 0.6 * (A.top - A.from.y));
      if (u < 0.35) { const k = ease(u / 0.35); d = edge * k; y = A.from.y + (hang - A.from.y) * k; }
      else if (u < 0.7) { const k = ease((u - 0.35) / 0.35); d = edge + (over - edge) * k; y = hang + (A.top - 0.3 - hang) * k; }
      else { const k = ease((u - 0.7) / 0.3); d = over + (L - over) * k; y = A.top - 0.3 + (A.to.y - A.top + 0.3) * k; }
    }
    this.x = fx + ux * d; this.z = fz + uz * d; ft.y = y; ft.air = false; ft.vy = 0;
    this.setMove(A.kind, dt, { dur: A.dur, from: A.from, to: A.to, top: A.top, heading: A.heading, nearD: A.nearD, far: A.far });
    if (u >= 1) {
      this.x = tx; this.z = tz; ft.y = A.to.y; ft.peak = ft.y;
      this.speed = A.kind === 'vault' ? A.speed : 0;
      if (A.kind === 'vault') ft.land = 0.5;
      this.act = null;
    }
  }

  // The move the body is making, for the figure (this.move, see the constructor): kind kept with its clock running, or
  // started afresh (restart, or a new kind); a timed one keeps its from, to and top, an open one is here
  setMove(kind, dt, o = {}) {
    const m = this.move, y = o.y ?? (this.foot ? this.foot.y : this.level);
    if (m.kind !== kind || o.restart) {
      m.kind = kind; m.t = 0; m.dur = o.dur || 0;
      m.from = o.from || { x: this.x, y, z: this.z };
      m.to = o.to || { x: this.x, y, z: this.z };
      m.top = o.top ?? null;
    } else {
      m.t += dt;
      if (!m.dur) { m.from.x = m.to.x = this.x; m.from.y = m.to.y = y; m.from.z = m.to.z = this.z; }
    }
    m.u = m.dur ? clamp(m.t / m.dur, 0, 1) : 0;
    m.heading = o.heading ?? this.heading;
    m.speed = o.speed ?? (this.onFoot || this.mode === 'swim' ? this.canoe.state.speed / Math.max(1, this.boost) : Math.abs(this.speed));
    m.depth = o.depth ?? 0;
    m.nearD = o.nearD ?? null; m.far = o.far ?? null;
    m.carry = this.mode === 'carry';
  }

  // --- wc C: sitting (a bench, a log seat, the latrine; stream A's E Sit calls these) --------------------------------
  // sitAt(spot): spot.seat { x, y, z } (or a flat x, z, y: the seat's top, world metres), spot.heading (the way you face
  // sitting, as this.heading), spot.stand { x, z } (where you stand before sitting; else SIT.front m in front of it),
  // spot.round { x, z, r } (the fire ring: walked round along an arc, never nearer its middle than r), spot.kind and id
  // (words). On foot only, within SIT.reach m, not mid-vault. You walk to the stand spot, sit down (this.move 'sit', top
  // the seat's height: canoe.js poseSit) and stay until stand(): E (the pointer's, or the key itself), any move key or
  // Space. sitAt while seated stands you up. False when nothing happened.
  get seated() { return !!this.seat; }
  sitAt(spot) {
    if (this.seat) { this.stand(); return true; }
    if (this.ride || !spot || this.mode !== 'walk' || this.teleporting || this.act) return false;
    const s = spot.seat || spot, x = +s.x, z = +s.z;
    if (!Number.isFinite(x) || !Number.isFinite(z) || Math.hypot(x - this.x, z - this.z) > SIT.reach) return false;
    const heading = Number.isFinite(spot.heading) ? spot.heading : this.heading;
    const fx = Math.cos(heading), fz = -Math.sin(heading);
    const y = Number.isFinite(s.y) ? s.y : this.groundAt(x, z) + 0.45;
    const stand = spot.stand && Number.isFinite(spot.stand.x) ? { x: spot.stand.x, z: spot.stand.z } : { x: x + fx * SIT.front, z: z + fz * SIT.front };
    if (this.fishing && this.fishing.rodUp) this.fishing.stow();
    const path = [], R = spot.round;
    if (R && Number.isFinite(R.x) && Number.isFinite(R.r)) {
      const a0 = Math.atan2(this.z - R.z, this.x - R.x), a1 = Math.atan2(stand.z - R.z, stand.x - R.x);
      const r0 = Math.max(R.r, Math.hypot(this.x - R.x, this.z - R.z)), r1 = Math.hypot(stand.x - R.x, stand.z - R.z);
      let da = a1 - a0; da = Math.atan2(Math.sin(da), Math.cos(da));
      const n = Math.max(1, Math.ceil(Math.abs(da) / 0.35));
      for (let i = 1; i <= n; i++) { const k = i / n, a = a0 + da * k, r = Math.max(R.r, r0 + (r1 - r0) * k); path.push({ x: R.x + Math.cos(a) * r, z: R.z + Math.sin(a) * r }); }
    }
    path.push(stand);
    this.seat = { kind: spot.kind || 'seat', id: spot.id || null, x, y, z, heading, stand, path, phase: 'walk', t: 0, k: 0, from: null };
    this.speed = 0; this.yawRate = 0;
    return true;
  }
  stand() {
    const S = this.seat;
    if (!S || S.phase === 'up') return;
    if (S.phase === 'walk') { this.seat = null; return; }
    S.phase = 'up'; S.t = 0; S.from = { x: this.x, z: this.z, heading: this.heading, k: S.k };
  }
  updateSeat(dt) {
    const S = this.seat, inp = this.input, st = this.canoe.state, w = this.world;
    S.t += dt;
    this.easeBoost(1, dt);
    const fx = Math.cos(S.heading), fz = -Math.sin(S.heading);
    const sx = S.x + fx * SIT.back, sz = S.z + fz * SIT.back; // the hips over the seat: the rig a little ahead of its middle
    const x0 = this.x, z0 = this.z;
    let walking = false;
    // a move key or Space pressed after the sit began stands you up at any phase (the join, 2026-10-24: W while still
    // sitting down was swallowed); a key still held from the walk up is not a press
    const moving = this.moveKeys().moving || inp.pressed('Space');
    if (!S.armed) S.armed = !moving; else if (moving && S.phase !== 'up') this.stand();
    if (S.phase === 'walk') {
      let step = SIT.walk * dt;
      while (step > 0 && S.path.length) {
        const q = S.path[0], dx = q.x - this.x, dz = q.z - this.z, d = Math.hypot(dx, dz);
        if (d <= step) { this.x = q.x; this.z = q.z; S.path.shift(); step -= d; continue; }
        this.x += (dx / d) * step; this.z += (dz / d) * step; this.heading = Math.atan2(-dz, dx); step = 0;
      }
      walking = true;
      if (!S.path.length || S.t > 4) { this.x = S.stand.x; this.z = S.stand.z; S.phase = 'down'; S.t = 0; S.from = { x: this.x, z: this.z, heading: this.heading }; }
    } else if (S.phase === 'down') {
      const k = S.k = smoothstep(0, 1, S.t / SIT.down);
      this.x = lerp(S.from.x, sx, k); this.z = lerp(S.from.z, sz, k);
      let dh = S.heading - S.from.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); this.heading = S.from.heading + dh * k;
      if (S.t >= SIT.down) { S.phase = 'seated'; S.t = 0; S.k = 1; }
    } else if (S.phase === 'seated') {
      this.x = sx; this.z = sz; this.heading = S.heading; S.k = 1;
    } else {
      const k = smoothstep(0, 1, S.t / SIT.up);
      S.k = (1 - k) * (S.from.k ?? 1);
      this.x = lerp(S.from.x, S.stand.x, k); this.z = lerp(S.from.z, S.stand.z, k);
      if (S.t >= SIT.up) { this.x = S.stand.x; this.z = S.stand.z; this.seat = null; }
    }
    // the feet on the ground (or the deck) under him, the body still
    const ft = this.foot || (this.foot = { y: this.groundAt(this.x, this.z), vy: 0, air: false, t: 0, land: 0, near: null, peak: 0 });
    ft.near = w.tiles ? w.tiles.treesNear(this.x, this.z, 4.5) : [];
    ft.y = this.footGround(this.x, this.z); ft.air = false; ft.vy = 0; ft.land = Math.max(0, ft.land - dt * 3); ft.peak = ft.y;
    st.air = false; st.land = ft.land; st.stagger = 0; st.hustle = false;
    // the gait: the walk to the seat strides, the rest stands
    const moved = Math.hypot(this.x - x0, this.z - z0), raw = dt > 0 && moved < 1 ? Math.min(8, moved / dt) : 0;
    st.speed += (raw - st.speed) * (1 - Math.exp(-dt * 12));
    st.walkSpeed += ((raw > 0.12 ? 1 : 0) - st.walkSpeed) * (1 - Math.exp(-dt * 8));
    st.walk += raw * dt * 4.2;
    const kd = 1 - Math.exp(-dt * 10);
    st.moveFwd += ((walking ? 1 : 0) - st.moveFwd) * kd; st.moveLat += (0 - st.moveLat) * kd;
    this._fx = this.x; this._fz = this.z;
    this.placeOnGround();
    const S2 = this.seat;
    if (!S2 || S2.phase === 'walk' || (S2.phase === 'up' && S2.k < 0.45)) this.setMove(walking ? 'walk' : 'idle', dt, {});
    else this.setMove('sit', dt, { top: S2.y, heading: S2.heading });
    // where you are, for the HUD header, and what you are doing
    const camp = this.nearCampsite(this.x, this.z); this.campsite = camp;
    if (camp) { const id = this.nearWater(camp.x, camp.z, 6); this.placeName = camp.name ? `${camp.name} campsite` : `Campsite${id ? ' · ' + (w.lakeName(id) || 'unnamed water') : ''}`; }
    else { const id = this.nearWater(this.x, this.z, 8); this.placeName = id ? `${w.lakeName(id) || 'Unnamed water'} shore` : 'The woods'; }
    if (S2) {
      const on = S2.kind === 'latrine' ? 'on the box' : S2.kind === 'bench' ? 'on the bench' : S2.kind === 'log' ? 'on the log' : S2.kind === 'chair' ? 'in the chair' : 'down';
      this.prompt = { key: null, text: S2.phase === 'seated' ? `Sitting ${on} · <kbd>E</kbd> or a move key to stand` : S2.phase === 'up' ? 'Standing up…' : 'Sitting down…' };
    }
  }

  // in over your depth on foot: you swim, the canoe left where it lies
  enterSwim() {
    const st = this.canoe.state, w = this.world;
    this.mode = 'swim'; this.swim = { hull: null, t: 0 }; this.act = null; this.foot = null;
    this.speed = Math.min(this.speed, SWIM.speed); this.level = w.levelAt(this.x, this.z);
    st.mode = 'swim'; st.swimHull = false; st.swimHeading = this.heading; st.power = 0; st.swimSide = 1;
    if (this.audio) this.audio.paddleDip();
    if (this.ripples) for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2, rr = 0.3 + Math.random() * 1.2;
      this.ripples.spawn(1, this.x + Math.cos(a) * 0.3, this.level + 0.05, this.z + Math.sin(a) * 0.3, 0.06 + Math.random() * 0.08, 0.05, 0.5 + Math.random() * 0.4, Math.cos(a) * rr, 1 + Math.random() * 1.5, Math.sin(a) * rr);
    }
  }
  // out of the water onto your feet at y (shallow enough to stand, or onto what you climbed)
  leaveWater(y) {
    this.mode = 'walk'; this.swim = null;
    this.foot = { y, vy: 0, air: false, t: 0, land: 0, near: null, peak: y };
    this.canoe.state.mode = 'walk'; this.canoe.state.swimHull = false;
    this.placeOnGround();
  }

  // On foot, with or without the canoe, anywhere on the land. A portage trail walks at full speed and so do the woods:
  // the bush does not slow you, only a hill does, with a 40° slope a wall, and the water does, with its depth. Every
  // solid holds you off at its drawn edge and you slide along it (clearOf); Space gets you over what you walk into
  // (traverseAhead: a vault, a climb) or hops. With the hull overhead it catches on trees and may come down. Past your
  // depth you swim (enterSwim), unless the canoe is on your shoulders.
  updateFoot(dt) {
    const inp = this.input, c = this.carry, st = this.canoe.state, w = this.world;
    const carrying = !c.drop;
    const hustle = this.hustleKey();
    c.hitCooldown -= dt;
    const ft = this.foot || (this.foot = { y: this.groundAt(this.x, this.z), vy: 0, air: false, t: 0, land: 0, near: null, peak: 0 });
    const footY0 = ft.y;
    const trail = this.nearestTrail(this.x, this.z), onTrail = !!trail && trail.dist < TRAIL_WIDTH;
    const camp = this.nearCampsite(this.x, this.z), yard = !camp && this.nearEntry(this.x, this.z, GROUNDS);
    const campArea = camp || this.nearCampsite(this.x, this.z, CAMP_AREA); // fb3 A: a site's area walks at life (pace.js)
    // round world: a site's way up, its latrine trail, and a store's yard with the way from its dock to its door (the owner:
    // the entry points' buildings "sometimes ... on cliffs and it's not super easy to get to them"): walked graded, as a trail
    const onWay = !onTrail && ((!!this.world.campAccess && this.onCampWay(this.x, this.z)) || (this.gradeYards !== false && yardBlocked(this.x, this.z, 0.5)));
    this.onTrail = onTrail; this.campsite = camp;
    const mire = this.updateMire(dt, onTrail ? trail : null);
    this.brookStep(); // a brook underfoot: a wading step (audio.js footfall)
    st.mire = mire.board ? 0 : mire.k; // (poses.js: the knees up out of the muck, the sway)
    const cls = GROUND[(w.coverCell(w.cellI(this.x), w.cellJ(this.z)) >> 16) & 255];
    let note = null, moving = false, mx = 0, mz = 0, nx = this.x, nz = this.z, swimNow = false, stepUp = -1;
    const f = this.forward;
    // wc C: the rod up on foot (fishing.js): you stand where you are and face the look; W reels, Space casts, E and K are the
    // catch's, so none of them walks, hops or shoulders the canoe here (the pointer is off too, pointer.js usable)
    const rodUp = !!(this.fishing && this.fishing.rodUp) && this.mode === 'walk';
    if (this.act) {
      this.updateAct(dt);
      ft.sup = undefined; // (the step-up's floor, below, starts afresh after a vault or a climb)
      nx = this.x; nz = this.z;
      ft.near = w.tiles ? w.tiles.treesNear(nx, nz, 4.5) : [];
    } else {
      ({ moving, mx, mz } = this.steerOnFoot(dt, WALK.face)); // (mx, mz): the way the walker goes; f: the way the body faces
      if (rodUp) moving = false;
      const fwd = moving ? 1 : 0;
      // the going: the woods walk at the same pace as a trail (a bushwhacking crawl is no fun); a trail, a campsite and
      // an outfitter's yard are graded, so the hill costs them less
      const cleared = onTrail || onWay || !!camp || yard;
      let going = 1;
      // the hill: the grade a step ahead in the direction of travel slows you and a 40° slope stops you; a trail is
      // graded, so half the penalty and never a wall; stood on a rock, a log or a deck the ground's grade is not yours
      const step = 1.5, onSolid = ft.y > this.groundAt(this.x, this.z) + 0.15;
      const grade = (this.groundAt(this.x + mx * step, this.z + mz * step) - this.groundAt(this.x, this.z)) / step;
      let wall = null;
      if (!onTrail && !onWay && !onSolid && grade > MAX_GRADE) wall = 'Too steep to climb here';
      else if (!onTrail && !onWay && !onSolid && grade < -1.2) wall = 'A drop — find another way down';
      // fb2 E: stood on something (a flight of steps, a rock, a deck) its own rise is the hill, not the ground's under it:
      // up a flight at about a stride a second (ft.climb, m/s), a little slower, as people take stairs
      else if (onSolid) going *= 1 - STAIRS.slow * smoothstep(STAIRS.climb[0], STAIRS.climb[1], ft.climb || 0);
      else if (grade > 0) going *= 1 - (cleared ? 0.45 : 0.7) * Math.pow(Math.min(1, grade / MAX_GRADE), 1.3);
      else going *= 1 - (cleared ? 0.2 : 0.4) * Math.min(1, -grade / MAX_GRADE);
      // a heavy pack (the trip's food, the canoe's weight) is a slower walk; the water drags at the legs. fb2 E: on foot
      // without the canoe a load slows you only past LOAD.kg, and gently (LOAD.walk): a pack on the back, a barrel on the
      // chest and the rod in hand (12-35 kg) walk the owner's 3 mph; 60 kg is about 13 % slower. Under the canoe the carry
      // keeps its own (the portage's 3 km an hour with 55 kg, pace.js)
      const base = carrying ? (hustle ? WALK.carryHustle : WALK.carry) / Math.pow(Math.max(1, this.loadFactor), 0.6)
        : (hustle ? WALK.hustle : WALK.speed) / Math.pow(Math.max(1, (this.loadKg || 0) / LOAD.kg), LOAD.walk);
      const wade = 1 - 0.5 * smoothstep(0.25, SWIM_DEPTH, this.depthAt(this.x, this.z, ft.y));
      if (fwd !== 0 && wall) note = wall;
      // Space: over or onto what you are walking into (a vault, a climb), else a hop; with the canoe overhead a
      // stagger under it (no one jumps with a canoe on their shoulders)
      // A press a stride early is kept SPACE.early seconds: something to get over that far ahead is walked up to and
      // got over, not hopped into (the fb join, 2026-10-24: Space a metre short of a 1.2 m rock only hopped)
      const tap = !rodUp && inp.pressed('Space'), held = !rodUp && inp.held('Space');
      if (tap) ft.spaceT = SPACE.early; else if (ft.spaceT > 0) ft.spaceT -= dt;
      let started = false;
      const nearNow = ft.near || (w.tiles ? w.tiles.treesNear(this.x, this.z, 4.5) : []);
      if (!ft.air && !carrying && moving && (tap || held || ft.spaceT > 0)) {
        const a = this.traverseAhead(this.x, this.z, ft.y, mx, mz, nearNow);
        if (a) { this.startAct(a, ft.y); started = true; ft.spaceT = 0; }
      }
      if (!started && tap && !ft.air) {
        if (carrying) { st.stagger = 1; this.carryBal.bump(1.2); } // (a stagger rocks it on the yoke: balance.js)
        else {
          // something to get over a stride or so ahead keeps the press for when he reaches it. Looked for from a few
          // points short of the stride, read from the feet there (downhill to a log they are lower): from a full stride
          // ahead a thin log a stride away is already underfoot, nothing rises, and he would hop into it (main, 2026-10-24)
          const ahead = moving && SPACE.reach.some((r) => {
            const ax = this.x + mx * r, az = this.z + mz * r;
            return this.traverseAhead(ax, az, this.supportAt(ax, az, ft.y + STEP_UP, nearNow), mx, mz, nearNow);
          });
          if (!ahead) { ft.air = true; ft.vy = HOP_V; ft.t = 0; ft.peak = ft.y; ft.hop = true; ft.spaceT = 0; }
        }
      }
      if (!started) {
        const soft = (1 - (mire.board ? MIRE_WALK.board : mire.onTrail ? MIRE_WALK.trail : MIRE_WALK.slow) * mire.k) * (1 - BRUSH_WALK.slow * (mire.brush || 0)) * (1 - Math.min(SNOW_WALK.max, SNOW_WALK.slow * snowDepthHere(this.season)) * (mire.onTrail ? SNOW_WALK.trail : 1)); // the wetlands' going, the brush, the snow
        const want = wall && !ft.air ? 0 : fwd * base * Math.max(0.55, going) * wade * soft;
        this.speed += (want - this.speed) * (1 - Math.exp(-dt * (ft.air ? 1.5 : 6))); // in the air the legs cannot push
        // one speed (pace.js footSeen): the walker time-lapsed so he is seen at the speed of where he is, whatever the
        // load: a carry (8 m/s), a trail on foot (5), open land (3.5), a campsite's area, a store and its yard (3), and
        // Shift's for each; the hill and the water still slow what is seen (they are in `want`, not `base`). The clock runs
        // at its one rate throughout, so this is how he is seen to move and nothing more. Wading, the time-lapse eases
        // toward the swimmer's (pace.js SWIM_LAPSE), so the water reads as slow going.
        const P = this.paceTable;
        let boostWant = 1;
        if (P.lapse && fwd) {
          const seen = footSeen(onTrail ? 'trail' : campArea || yard ? 'camp' : 'land', carrying, hustle);
          boostWant = clamp(seen / Math.max(0.1, base), 1, MAX_LAPSE);
          const wet = smoothstep(0.25, SWIM_DEPTH, this.depthAt(this.x, this.z, ft.y));
          if (wet > 0) boostWant += (Math.min(boostWant, SWIM_LAPSE) - boostWant) * wet;
        }
        this.lapsing = boostWant > 1 && (onTrail || (!campArea && !yard)); // (travelling: a trail or open land, as before; a camp's and a store's walk is not)
        this.easeBoost(boostWant, dt);
        nx = this.x + mx * this.speed * this.boost * dt; nz = this.z + mz * this.speed * this.boost * dt;
        if (!w.inBounds(nx, nz, 40)) { nx = this.x; nz = this.z; this.speed = 0; note = 'Past here is off your maps'; }
        else if (!w.isReady(nx, nz)) { nx = this.x; nz = this.z; this.speed = 0; note = 'Loading the land ahead…'; }
        const near = w.tiles ? w.tiles.treesNear(nx, nz, 4.5) : [];
        ft.near = near;
        // fb2 E: the feet's height for what holds him and what he steps up onto: what is under him now, if his feet are
        // still easing up to it (up a flight at a jog they lag a few centimetres, and the tread two up, 0.30 m over the
        // one he is on, must stay within a step of it)
        let feetY = ft.air ? ft.y : Math.max(ft.y, this.supportAt(this.x, this.z, ft.y + STEP_UP, near));
        // r2 replay: feet under a store's floor or deck, inside its footprint (a season begun at the door on a slow
        // machine: the feet fell to the ground under the door before the store's floor was there to hold them, walked a
        // step in, and the floor came round them: held by its sides for good). Up onto it, as if stepped up
        if (!ft.air) for (const t of near) {
          if (!t.box || !t.store || t.top === undefined || t.top <= feetY + STEP_UP || t.top - feetY > EMBED_UP) continue;
          const dx = this.x - t.x, dz = this.z - t.z;
          if (Math.abs(dx * t.ux + dz * t.uz) <= t.hx && Math.abs(-dx * t.uz + dz * t.ux) <= t.hz) { feetY = t.top; ft.y = t.top; ft.vy = 0; }
        }
        // a frame's walk longer than STRIDE_PROBE (a sprint up a flight) is read along the way, a tread at a time, so the
        // feet are carried up each one in turn and the tread at its end is within a step of them (stopped at anything
        // that holds him: what is past it is not reached). A walk's frame is not read here, and is as it was
        if (!ft.air) {
          const ddx = nx - this.x, ddz = nz - this.z, dl = Math.hypot(ddx, ddz);
          if (dl > STRIDE_PROBE) {
            const n = Math.min(24, Math.ceil(dl / STRIDE_PROBE));
            for (let i = 1; i < n; i++) {
              const px = this.x + (ddx * i) / n, pz = this.z + (ddz * i) / n;
              if (this.blockedAt(px, pz, feetY, near)) break;
              const sy = this.supportAt(px, pz, feetY + STEP_UP, near);
              if (sy > feetY) feetY = sy;
            }
          }
        }
        const reach = feetY + STEP_UP;
        // held off everything at its drawn edge, sliding along it; eased round a trunk to whichever side you were
        // already passing on; still caught in a corner between two after that, you stay where you were
        this.clearOf(nx, nz, feetY, near, _held);
        ft.easeAge = (ft.easeAge ?? 9) + dt;
        let pressed = false;
        if (_held.hit) {
          nx = _held.x; nz = _held.z; pressed = true;
          // a trunk or a small rock: eased round at once. A boulder you walk into nearly head on with nothing to get over
          // (no vault or climb offered): after a moment, eased round it too (a face to climb, a wall, a cliff: you stand)
          const made = Math.hypot(nx - this.x, nz - this.z) / Math.max(1e-6, dt * this.boost), sol = _held.solid;
          // (once easing round one, met again within half a second it is eased round at once: no stop and go)
          ft.stuck = moving && made < 0.3 * Math.max(0.3, this.speed) ? (ft.stuck || 0) + dt : 0;
          const big = sol && !sol.cliff && sol.shape.maxX - sol.shape.minX < 5 && sol.shape.maxZ - sol.shape.minZ < 5 && !ft.hint && (ft.stuck > 0.35 || (sol === ft.easing && ft.easeAge < 0.5));
          if (big) { ft.easing = sol; ft.easeAge = 0; }
          const t = _held.trunk || (big ? sol : null);
          if (t && moving) {
            const s = t.shape, cx = s ? (s.minX + s.maxX) / 2 : t.x, cz = s ? (s.minZ + s.maxZ) / 2 : t.z, side = Math.sign((nx - cx) * -mz + (nz - cz) * mx) || 1;
            const ease = (_held.trunk ? 1.2 : 0.9) * dt;
            nx += -mz * side * ease; nz += mx * side * ease;
            this.clearOf(nx, nz, feetY, near, _held); nx = _held.x; nz = _held.z;
          }
          if (this.blockedAt(nx, nz, feetY, near) && !this.blockedAt(this.x, this.z, feetY, near)) { nx = this.x; nz = this.z; }
        } else ft.stuck = 0;
        if (carrying) {
          for (const t of near) {
            if (t.shape || t.box) continue; // the hull rides above a boulder or a log; a wall already holds the walker off
            if (t.low) continue; // and over a post shorter than the shoulders: the portage sign at a trail's end (the fb3 join: the
            // landing now steps you out by the water, and the walk up to the trail swung the hull into the sign 1.15 m off the path)
            // the hull overhead is a 5 m log from 2.2 m behind the walker to 3 m ahead
            const px = t.x - nx, pz = t.z - nz, along = px * f.x + pz * f.z;
            if (along < -2.2 || along > 3.0) continue;
            const across = Math.abs(px * -f.z + pz * f.x);
            const hullHalf = 0.46 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs((along - 0.35) / 2.6), 4)), 0.6) + 0.05;
            if (across < t.r + hullHalf && c.hitCooldown <= 0) {
              c.hitCooldown = 1.3;
              nx = this.x; nz = this.z; this.speed = -0.25; this.carryBal.bump(2.2); // (and sets it rocking: balance.js)
              if (this.audio) this.audio.paddleDip();
              if (hustle && Math.random() < HULL_DROP) { this.dropHull(); note = 'The canoe hit a tree and came down'; } else note = 'The canoe caught a tree'; // (fb5 join: the why, not only that it fell; content join: only at a jog, the owner's call)
              break;
            }
          }
        }
        // the feet's height: on the ground or on what was stepped onto; a hop or a step off an edge flies until it meets
        // what is under it again (a bank too high to clear stops the hop's way forward)
        let support = this.supportAt(nx, nz, reach, near);
        if (ft.air && support > ft.y + STEP_UP) { nx = this.x; nz = this.z; this.speed *= 0.5; support = this.supportAt(nx, nz, reach, near); }
        // A step up onto a rock is onto a tread: where its surface is steeper than a walkable slope (a boulder's flank) the
        // walker is held at its foot as at a wall, sliding along it if he can, so he does not climb it a step at a time.
        // Read at the body's leading edge (the flank's foot is the rock's drawn edge on the ground); a rock no taller than a
        // step from the feet (a pebble, a low slab) is stepped onto whatever its slope.
        if (!ft.air && moving) {
          const flank = (px, pz, dx, dz) => {
            const lx = px + dx * BODY_R * 0.9, lz = pz + dz * BODY_R * 0.9, ly = this.supportAt(lx, lz, reach, near);
            return ly > ft.y + 0.05 && ly > this.groundAt(lx, lz) + 0.02 && this.rockSlope(lx, lz, reach, near, ft.y + STEP_UP) > ROCK_GRADE;
          };
          const sx = nx - this.x, sz = nz - this.z, sl = Math.hypot(sx, sz);
          if (sl > 1e-6 && flank(nx, nz, sx / sl, sz / sl)) {
            // slide: the step turned along the flank, the least turn whose leading edge is not on it
            let done = false;
            for (const a of [0.5, -0.5, 1.0, -1.0, 1.45, -1.45]) {
              const c = Math.cos(a), s = Math.sin(a), rx = (sx * c - sz * s) / sl, rz = (sx * s + sz * c) / sl;
              const qx = this.x + rx * sl * c, qz = this.z + rz * sl * c;
              if (!flank(qx, qz, rx, rz) && !this.blockedAt(qx, qz, ft.y, near)) { nx = qx; nz = qz; done = true; break; }
            }
            if (!done) { nx = this.x; nz = this.z; }
            support = this.supportAt(nx, nz, reach, near);
            pressed = true;
          }
        }
        // a long drop off a rock or a ledge is refused at its edge (into the water is a jump in, and is let go)
        if (!ft.air && support < ft.y - DROP_MAX && this.depthAt(nx, nz, support) < SWIM_DEPTH) {
          nx = this.x; nz = this.z; support = this.supportAt(nx, nz, reach, near); note = note || 'A long drop — find another way down';
        }
        // the water: with the canoe overhead no deeper than CARRY_DEPTH (a step back toward the bank always goes: a
        // portage whose trail ends out in the water, the Kawishiwi River end of the Lake One carry, shoulders the canoe
        // past it); without it, past your depth you swim. A dock's deck stands over the water (the depth is to it).
        const deep = this.depthAt(nx, nz, support);
        if (carrying && deep > CARRY_DEPTH && deep > this.depthAt(this.x, this.z, ft.y) + 0.005) {
          nx = this.x; nz = this.z; this.speed *= 0.3; note = 'Too deep to wade with the canoe overhead'; support = this.supportAt(nx, nz, reach, near);
        } else if (!carrying && deep > SWIM_DEPTH && (!ft.air || ft.y < w.levelAt(nx, nz) - 0.3)) swimNow = true;
        // rubbing along something bleeds a little of the walk (about three quarters of it stays, so a slide along a
        // face keeps going); held fast against it, most of it (the legs' own stride reads the ground made good)
        if (pressed && moving && dt > 0) {
          const made = Math.hypot(nx - this.x, nz - this.z) / (dt * this.boost);
          this.speed *= Math.exp(-dt * (made < 0.15 * this.speed ? 8 : 2));
        }
        // pressed against something to get over: say so
        ft.hint = false;
        if (pressed && moving && !carrying && !ft.air && !note) {
          const a = this.traverseAhead(nx, nz, ft.y, mx, mz, near);
          if (a) { note = a.kind === 'vault' ? '<kbd>Space</kbd>Vault over' : '<kbd>Space</kbd>Climb up'; ft.hint = true; }
        }
        if (ft.air) {
          ft.sup = undefined;
          ft.vy -= GRAVITY * dt; ft.y += ft.vy * dt; ft.t += dt; ft.peak = Math.max(ft.peak, ft.y);
          if (ft.vy <= 0 && ft.y <= support) {
            const fall = ft.peak - support;
            ft.land = Math.min(1, 0.4 + 0.2 * -ft.vy); ft.y = support; ft.vy = 0; ft.air = false; ft.hop = false; // the soundscape plays the landing (audio.js)
            if (fall > 0.6) ft.landT = 0.3;
            ft.sup = support;
          }
        } else if (support < ft.y - 0.22) { ft.air = true; ft.vy = 0; ft.t = 0.25; ft.peak = ft.y; ft.hop = false; ft.sup = undefined; } // off an edge: a short fall (no take-off)
        else {
          if (support > ft.y + 0.12) stepUp = support;
          if (support > ft.y) {
            // up a step the feet ease onto it, over about as much ground at a jog as at a walk: the ease runs faster by
            // how much faster than this place's walk he is going (seen), so up a flight at a sprint they keep up rather
            // than lagging a riser or two into the treads. And never further behind than the step just taken: they are
            // at least on what they stood on the frame before (ft.sup). At a walk neither changes anything.
            const went = dt > 0 ? Math.hypot(nx - this.x, nz - this.z) / dt : 0;
            const walkSeen = this.paceTable.lapse ? footSeen(onTrail ? 'trail' : campArea || yard ? 'camp' : 'land', carrying, false) : carrying ? WALK.carry : WALK.speed;
            const quick = Math.max(1, went / Math.max(0.1, walkSeen));
            ft.y += (support - ft.y) * (1 - Math.exp(-dt * 25 * quick));
            if (ft.sup !== undefined) ft.y = Math.max(ft.y, Math.min(support, ft.sup));
          } else ft.y = support;
          ft.sup = support;
        }
      }
    }
    // fb2 E: how fast the feet are rising (m/s at life), for the stairs' pace
    ft.climb = (ft.climb || 0) + ((dt > 0 && !ft.air && !this.act ? (ft.y - footY0) / (dt * Math.max(1, this.boost)) : 0) - (ft.climb || 0)) * (1 - Math.exp(-dt * 6));
    ft.land = Math.max(0, ft.land - dt * 3);
    st.air = ft.air; st.airT = ft.t; st.vy = ft.vy; st.land = ft.land;
    st.stagger = Math.max(0, (st.stagger || 0) - dt * 1.6);
    if (!c.drop && this.mode === 'carry') { const bn = this.balanceCarry(dt, hustle, onTrail, ft.near); if (bn) note = c.drop ? bn : note || bn; } // (a fall's words over a tree's)
    this.x = nx; this.z = nz;
    // the gait from the ground the feet actually cover (a trunk or a wall holds you while `speed` still walks; a vault
    // or a climb is not a stride)
    const moved = Math.hypot(this.x - (this._fx ?? this.x), this.z - (this._fz ?? this.z));
    const raw = dt > 0 && moved < 1 ? Math.min(8, moved / dt) : 0;
    st.speed += (raw - st.speed) * (1 - Math.exp(-dt * 12));
    const striding = !this.act && raw / Math.max(1, this.boost) > 0.12;
    st.walkSpeed += ((striding ? 1 : 0) - st.walkSpeed) * (1 - Math.exp(-dt * 8));
    if (!this.act) st.walk += raw * dt * 4.2;
    this._fx = this.x; this._fz = this.z; st.hustle = hustle;
    // which way the legs are going, in the body's frame, for the rig: ahead (1) or back (-1), and across to
    // the right (1) or left (-1); the pose blends a stride, a back-step and a side-step from these
    const yaw = this.bodyTurn(dt, striding, st.eyes || !!this.act || rodUp), fx = Math.cos(yaw), fz = -Math.sin(yaw);
    const goF = moving ? mx * fx + mz * fz : 0, goL = moving ? mx * -fz + mz * fx : 0, kd = 1 - Math.exp(-dt * 10);
    st.moveFwd += (goF - st.moveFwd) * kd; st.moveLat += (goL - st.moveLat) * kd;
    this.placeOnGround(yaw);
    // the move, for the figure
    const depth = this.depthAt(this.x, this.z, ft.y), A = this.act;
    if (A) { /* set in updateAct */ }
    else if (ft.air) this.setMove(ft.hop ? 'jump' : 'fall', dt, { depth });
    else if (ft.landT > 0) { this.setMove('land', dt, { dur: 0.3, depth }); ft.landT -= dt; }
    else if (stepUp > 0 && !(this.move.kind === 'step' && this.move.t < 0.15)) { this.setMove('step', dt, { restart: true, dur: 0.3, top: stepUp, to: { x: this.x + mx * 0.3, y: stepUp, z: this.z + mz * 0.3 }, depth }); }
    else if (this.move.kind === 'step' && this.move.t < this.move.dur) this.setMove('step', dt, { dur: this.move.dur, top: this.move.top, depth });
    else if (striding) this.setMove(depth > 0.3 ? 'wade' : hustle && raw / Math.max(1, this.boost) > WALK.speed * 1.15 ? 'jog' : 'walk', dt, { depth });
    else this.setMove('idle', dt, { depth });
    // where you are, for the HUD header
    if (camp) { const id = this.nearWater(camp.x, camp.z, 6); this.placeName = camp.name ? `${camp.name} campsite` : `Campsite${id ? ' · ' + (w.lakeName(id) || 'unnamed water') : ''}`; }
    else if (onTrail) this.placeName = trail.def.name;
    else { const id = this.nearWater(this.x, this.z, 8); this.placeName = id ? `${w.lakeName(id) || 'Unnamed water'} shore` : (cls === 'burn' && burnPlace(this.x, this.z)) || (mire.k > 0.3 && MIRE_PLACE[mire.kind]) || LAND[cls] || 'The woods'; }
    let trailText = null;
    if (onTrail) {
      const p = this.trailPoint(trail.trail, trail.along);
      let remaining = p.tx * f.x + p.tz * f.z >= 0 ? trail.trail.length - trail.along : trail.along;
      // (at an end, facing out of the trail: what lies ahead is the whole carry, not "0 rods to go": playtest r4-final,
      // the 75 lot's arrival)
      if (remaining < RODS * 0.5) remaining = trail.trail.length - remaining;
      const rods = Math.round(remaining / RODS);
      trailText = `${trail.def.name} · ${rods} ${rods === 1 ? 'rod' : 'rods'} to go`;
    }
    if (A || rodUp) this.prompt = null; // (the rod's own prompts follow, fishing.js)
    else this.footPrompts(c, trail, note, trailText);
    if (swimNow) this.enterSwim();
  }

  // The canoe's roll on the yoke (balance.js): the hands on the gunwales (what is not in a hand is on one: packs.js
  // canoe.state.held), the pace, the trail, the slope across and along the way, the wind across the hull under the trees
  // or in the open, and the things lashed in it (packs.js lashedN). Sets canoe.state.carryLean (radians) and
  // carryWobble; brings the canoe down past saving. Returns a note for the prompt line, or null.
  balanceCarry(dt, hustle, onTrail, near) {
    const st = this.canoe.state, f = this.forward, rx = -f.z, rz = f.x, held = st.held || {};
    const hands = (held.R ? 0 : 1) + (held.L ? 0 : 1);
    const wd = this.wind ? this.wind.gustDir || this.wind.dir : { x: 0, z: 0 }, U = this.wind ? this.wind.speed : 0;
    const side = (wd.x * rx + wd.z * rz) * U; // toward your right, m/s
    // the open: under trees the wind is less (a trunk within 4.5 m takes a share), by the water it is all there
    let trunks = 0;
    for (const t of near || []) if (!t.shape && !t.box && !t.low) trunks++;
    const shore = this.world.shoreAt(this.x, this.z);
    const exposure = Math.max(clamp(1 - 0.09 * trunks, 0, 1), shore < 25 ? 1 - shore / 50 : 0);
    const g = (a, b) => this.groundAt(this.x + a, this.z + b);
    const cross = (g(-rx * 0.6, -rz * 0.6) - g(rx * 0.6, rz * 0.6)) / 1.2; // + the ground falls away to the right
    const grade = (g(f.x * 1.5, f.z * 1.5) - g(0, 0)) / 1.5;
    const B = this.carryBal || (this.carryBal = new CarryBalance());
    const r = B.update(dt, { hands, moving: this.speed > 0.35, hustle, onTrail, side, gust: this.wind ? this.wind.puff || 0 : 0, exposure, cross, grade, lashed: this.lashedN || 0 });
    st.carryLean = r.lean * BALANCE.roll; st.carryWobble = r.wobbly ? 1 : 0;
    const au = this.audio;
    if (r.wobbly && au && typeof au.yokeCreak === 'function' && (this._creakT = (this._creakT ?? 0) - dt) <= 0) { this._creakT = 0.5 + Math.random() * 0.5; au.yokeCreak(0.5 + Math.min(0.6, Math.abs(r.lean))); }
    if (r.fall) {
      const gust = this.wind && this.wind.puff > 0.2 && Math.abs(side) > 3 && Math.sign(side) === r.side;
      this.dropHull(false, r.side);
      return gust ? 'A gust took the canoe off your shoulders' : 'The canoe tipped off your shoulders';
    }
    if (r.wobbly) return hands ? 'The canoe is wobbling · stop to steady it' : 'The canoe is wobbling, no hand on it · stop to steady it';
    return null;
  }

  // one prompt line: a note or where you are, then the keys that do something here
  say(info, ...acts) {
    const keys = acts.filter(Boolean).map(([k, t]) => `<kbd>${k}</kbd>${t}`).join(' &nbsp; ');
    const text = info ? (keys ? `${info} &nbsp;·&nbsp; ${keys}` : info) : keys;
    this.prompt = text ? { key: null, text } : null;
  }

  footPrompts(c, trail, note, trailText) {
    if (this.packs && this.packs.footPrompts(c, trail, note, trailText)) return; // trip core B: the packs take over the portage prompts where they change them (packs.js)
    const inp = this.input, w = this.world;
    const lakeOf = (id) => w.lakeName(id) || 'the water';
    if (c.drop) {
      // fb3 A: the canoe lying by has no keys of its own on this line: the dot on the hull offers E Get in (fb4 A: or,
      // beached, a held E Push it off) and Q Shoulder it (packs.js hullAction, nearby.js)
      // (no "The canoe is 80 ft away": packs.js says nothing of the canoe's distance outdoors, and this line was left to
      // speak only where packs.js steps aside, in a store and over its cards: the world shows the canoe, the game-loop play)
      c.choice = false;
      this.say(note || trailText || null);
      return;
    }
    // carrying: launch at a trail end where the map says, or at any shore with a metre of water within reach,
    // once you have walked a few steps from where you shouldered it (so E does not put it straight back in);
    // otherwise set it down
    if (c.from && Math.hypot(c.from.x - this.x, c.from.z - this.z) > 6) c.from = null;
    const away = !c.from;
    let L = null;
    if (trail && trail.dist < 12) {
      const pts = trail.trail.pts, e0 = pts[0], e1 = pts[pts.length - 1];
      const d0 = Math.hypot(e0[0] - this.x, e0[1] - this.z), d1 = Math.hypot(e1[0] - this.x, e1[1] - this.z);
      if (Math.min(d0, d1) < 5) { const l = trail.def.launch[d1 < d0 ? 1 : 0]; if (!l.road) L = { x: l.x, z: l.z, lake: l.lake, deep: true }; } // (round 2: a road end is no launch)
    }
    if (!L && w.shoreAt(this.x, this.z) < 8) L = this.launchFrom(this.x, this.z, 12);
    if (L && L.deep && away) {
      this.say(note || trailText, ['E', `Launch onto ${lakeOf(L.lake)}`], ['Q', 'Set the canoe down']);
      if (inp.pressed('KeyE')) this.launch(L); else if (inp.pressed('KeyQ')) this.dropHull(true);
    } else {
      this.say(note || trailText || (L && !L.deep ? 'Too shallow to launch here' : null), ['E', 'Set the canoe down']);
      if (inp.pressed('KeyE')) this.dropHull(true);
    }
  }

  // March from (x, z) toward deeper water: the first point where a canoe floats clear of the shore, and whether
  // a metre of depth lies within reach beyond it. null when no open water is within `reach` metres.
  launchFrom(x, z, reach = 14) {
    const w = this.world;
    let px = x, pz = z, sd = w.shoreAt(px, pz);
    for (let i = 0; i < reach && sd > FLOAT_SD; i++) { const g = w.deeperDir(px, pz); px += g.x; pz += g.z; sd = w.shoreAt(px, pz); }
    if (sd > FLOAT_SD || !w.isReady(px, pz) || !w.inBounds(px, pz, 40)) return null;
    const lx = px, lz = pz;
    let deep = false;
    for (let i = 0; i < 14 && !deep; i++) {
      if (w.levelAt(px, pz) - w.heightAt(px, pz) >= 1) deep = true;
      else { const g = w.deeperDir(px, pz); px += g.x; pz += g.z; }
    }
    return { x: lx, z: lz, deep, lake: w.lakeIdAt(lx, lz) };
  }

  // Lay the hull on the ground at (x, z), bow along heading. It takes the slope under it along its length (plus
  // pitchExtra for a hull that came down crooked) and across it, then settles until its bottom (the keel and the
  // bilges, sampled) rests on the drawn ground without cutting into it. Over water an end rests on the water.
  restHull(x, z, heading, pitchExtra = 0) {
    const w = this.world, fx = Math.cos(heading), fz = -Math.sin(heading), rx = -fz, rz = fx; // bow, starboard
    // (content join: and on top of a solid laid since the tiles were built, a notice's blowdown across a trail: set down
    // where the log held you, the hull lay through it)
    const dyn = ((w.tiles && w.tiles.dynamic) || []).filter((o) => o.box && Number.isFinite(o.top) && Math.hypot(o.x - x, o.z - z) < 4 + o.hx);
    const onTop = (px, pz, s) => { for (const o of dyn) { const dx = px - o.x, dz = pz - o.z; if (Math.abs(dx * o.ux + dz * o.uz) <= o.hx && Math.abs(-dx * o.uz + dz * o.ux) <= o.hz + 0.05) s = Math.max(s, o.top); } return s; };
    const under = (px, pz) => { const s = onTop(px, pz, this.groundAt(px, pz)); return w.shoreAt(px, pz) < 0 ? Math.max(s, w.levelAt(px, pz)) : s; };
    const hb = under(x + fx * 2.2, z + fz * 2.2), hs = under(x - fx * 2.2, z - fz * 2.2);
    let cross = 0;
    for (const a of [-1.4, 0, 1.4]) cross += under(x + fx * a + rx * 0.45, z + fz * a + rz * 0.45) - under(x + fx * a - rx * 0.45, z + fz * a - rz * 0.45);
    const pitch = Math.atan2(hb - hs, 4.4) + pitchExtra, roll = clamp(-Math.atan2(cross / 3, 0.9), -0.3, 0.3); // + roll lowers the starboard side
    const ch = Math.cos(heading), sh = Math.sin(heading), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
    let y = -Infinity;
    for (const [px, py, pz] of HULL_BOTTOM) {
      const y1 = py * cr - pz * sr, z1 = py * sr + pz * cr;           // roll about the keel line
      const x2 = px * cp - y1 * sp, y2 = px * sp + y1 * cp;           // pitch about the beam
      y = Math.max(y, under(x + x2 * ch + z1 * sh, z - x2 * sh + z1 * ch) - y2); // turned to the heading
    }
    this.canoe.dropHull(x, y - HULL_PIVOT_LIFT, z, heading, pitch);
    this.canoe.hull.rotation.set(roll, heading, pitch, 'YZX');
    this.canoe.hull.updateMatrixWorld();
    this.restAt = { p: this.canoe.hull.position.clone(), r: this.canoe.hull.rotation.clone() }; // fb C: kept there through a swim (afterRig)
  }

  dropHull(set = false, side = 0) { // (side: tipped off to the right (1) or the left (-1), it lands that way: balance.js)
    const c = this.carry, f = this.forward;
    const x = this.x + f.x * (set ? 1.4 : 0.9) - f.z * side * 0.9, z = this.z + f.z * (set ? 1.4 : 0.9) + f.x * side * 0.9, heading = this.heading + (set ? 0 : (Math.random() - 0.5) * 0.8);
    c.drop = { x, z, heading }; c.choice = false;
    this.restHull(x, z, heading, set ? 0 : 0.2);
    this.mode = 'walk'; this.canoe.state.mode = 'walk'; this.canoe.state.carryLean = 0;
    if (!set) this.dropCount = (this.dropCount || 0) + 1; // the journal counts the times the hull came down
    this.prompt = { key: null, text: set ? 'You set the canoe down' : 'The canoe came down' };
  }

  // Back on foot where a save left you (main.js, on load): at (x, z), the canoe on the ground where it lay. False when
  // either spot is not on land with its tile in (then the canoe goes back on the water, as for a trail or a carry).
  standAt({ x, z, heading = 0, drop }) {
    const w = this.world, land = (px, pz) => w.isReady(px, pz) && w.inBounds(px, pz, 40) && w.shoreAt(px, pz) > 0.3;
    if (!drop || !land(x, z) || !land(drop.x, drop.z)) return false;
    this.mode = 'walk'; this.x = x; this.z = z; this.heading = heading; this.speed = 0; this.yawRate = 0; this.foot = null; this.act = null; this.boost = 1;
    this.landing = null; this.ashore = null; this.swim = null; this.bob = null;
    this.carry = { trail: null, drop: { x: drop.x, z: drop.z, heading: drop.heading }, hitCooldown: 0, from: null, choice: false };
    this.restHull(drop.x, drop.z, drop.heading);
    this.placeOnGround();
    return true;
  }

  // r: begin (the run's checkpoint, campaign-design §8.5 step 3): back where a checkpoint was written, on foot with the
  // hull set down where it lay, or afloat in place (launch inPlace). teleport can't: it always puts you afloat 6 m off
  // the shore. → true when placed. Only story code calls it (checkpoint.js, under STORY_ON).
  async placeAt(pose, hull = null) {
    const w = this.world;
    if (!pose || !Number.isFinite(pose.x) || !Number.isFinite(pose.z)) return false;
    this.teleporting = true;
    try {
      if (w.tiles) await w.tiles.ensure(pose.x, pose.z, 130);
      this.act = null; this.seat = null; this.swim = null; this.landing = null; this.ashore = null; this.bob = null;
      if (pose.mode === 'walk' && hull && hull.down) {
        if (this.carry && this.carry.drop == null && this.mode === 'carry') this.canoe.pickUpHull();
        const ok = this.standAt({ x: pose.x, z: pose.z, heading: pose.heading || 0, drop: { x: hull.x, z: hull.z, heading: hull.h || 0 } });
        if (ok) return true;
      }
      if (this.carry && this.carry.drop) this.canoe.pickUpHull();
      this.mode = 'paddle'; this.carry = null; this.x = pose.x; this.z = pose.z; this.heading = pose.heading || 0;
      this.speed = 0; this.yawRate = 0; this.boost = 1; this.bilge = 0;
      this.canoe.state.stroke = 0; this.canoe.state.power = 0; this.canoe.state.mode = 'paddle';
      this.placeOnWater();
      return true;
    } finally { this.teleporting = false; }
  }
  // r: end

  pickUpHull() {
    this.canoe.pickUpHull();
    const c = this.carry;
    c.drop = null; c.hitCooldown = 1.0; c.choice = false; c.from = { x: this.x, z: this.z };
    this.mode = 'carry'; this.canoe.state.mode = 'carry';
    if (this.carryBal) this.carryBal.reset(); this.canoe.state.carryLean = 0; // (it comes up level)
  }

  // Jump to the nearest open water around a map point (minimap click, entry point). The tiles around the
  // target stream in first; the canoe sits still until they are there. Open water is looked for in tiers: a spot
  // 6 m off the shore within 120 m (the lakes); then, for a narrow river or a small lake that has none, the spot
  // nearest the point 2.5 m off the shore within 120 m (a canoe is under a metre wide); then 6 m off the shore
  // out to 600 m; only then is the jump refused.
  async teleport(x, z) {
    const w = this.world;
    if (this.teleporting) return false;
    this.teleporting = true;
    try {
      if (w.tiles) await w.tiles.ensure(x, z, 130);
      const nearest = (reach, step, sd) => {
        let best = null;
        for (let dz = -reach; dz <= reach; dz += step) for (let dx = -reach; dx <= reach; dx += step) {
          const d = Math.hypot(dx, dz);
          if (best && d >= best.d) continue;
          const px = x + dx, pz = z + dz;
          if (!w.inBounds(px, pz, 50) || !w.isReady(px, pz) || w.shoreAt(px, pz) > sd) continue;
          best = { x: px, z: pz, d };
        }
        return best;
      };
      let best = nearest(120, 5, -6) || nearest(120, 2, -2.5);
      if (!best) {
        if (w.tiles) await w.tiles.ensure(x, z, 610);
        best = nearest(600, 5, -6);
      }
      if (!best) return false;
      if (this.carry && this.carry.drop) this.canoe.pickUpHull(); // the canoe comes along
      this.mode = 'paddle'; this.carry = null; this.landing = null; this.ashore = null; this.swim = null;
      this.x = best.x; this.z = best.z; this.speed = 0; this.yawRate = 0; this.boost = 1; this.bilge = 0; // (cons B)
      if (w.tiles) await w.tiles.ensure(this.x, this.z, 20);
      const dir = w.deeperDir(this.x, this.z);
      this.heading = Math.atan2(-dir.z, dir.x);
      this.canoe.state.stroke = 0; this.canoe.state.power = 0; this.canoe.state.mode = 'paddle';
      this.bob = null;
      this.placeOnWater();
      return true;
    } finally { this.teleporting = false; }
  }

  // Back in the canoe at l (a portage launch point or a spot found by launchFrom), pushed off toward deeper water; or,
  // with l.inPlace (fb4 A: E Get in at a hull that floats, packs.js getIn), in it where it lies, facing as it lies
  // (l.heading), still: no teleport to a launch point. A spot the paddle could not move from (paddleOk: the middle or an
  // end too near the bank, as at a dock's side) is eased out along the deeper way, a little at a time, to the first that
  // it can.
  launch(l) {
    if (this.packs && this.packs.beforeLaunch(l) === false) return; // trip core B: the packs load up first, unless one is still back up the trail (packs.js)
    if (this.carry && this.carry.drop) this.canoe.pickUpHull();
    const w = this.world, inPlace = !!(l.inPlace && Number.isFinite(l.heading));
    let x = l.x, z = l.z;
    if (inPlace) for (let i = 0; i < 24 && !this.paddleOk(x, z, l.heading); i++) { const g = w.deeperDir(x, z); x += g.x * 0.25; z += g.z * 0.25; }
    const dir = w.deeperDir(x, z);
    this.mode = 'paddle'; this.carry = null; this.ashore = null; this.balance = 0; this.extraRoll = 0;
    this.x = x; this.z = z;
    this.heading = inPlace ? l.heading : Math.atan2(-dir.z, dir.x);
    this.speed = inPlace ? 0 : 0.5; this.yawRate = 0; this.boost = 1;
    this.canoe.state.stroke = 0; this.canoe.state.power = 0; this.canoe.state.mode = 'paddle';
    this.bob = null;
    this.placeOnWater();
  }
  // ---- the wetlands round: beaver dams, low creeks, brooks (creeks.js) ----------------------------------------------
  // A beaver dam across a paddled creek (a `route` dam) is a wall to the hull: each end and the middle are held DAM.keep
  // off its line (as whitewater.js holds a falls), the way into it taken off the speed. With the bow up against it from
  // either side and facing it, damAhead is the dam (the prompt: a held E hauls the canoe over).
  damHold() {
    this.damAhead = null;
    const C = this.world.creeks;
    if (!C) return;
    const f = this.forward;
    for (const d of C.damsNear(this.x, this.z, 30)) {
      if (!d.route) continue;
      const half = d.len / 2 + DAM.side, nx = d.az, nz = -d.ax; // (frame s runs along (nx, nz))
      const side = Math.sign(C.frame(d, this.x, this.z).s) || 1;
      for (const e of [2.3, 0, -2.3]) {
        const { u, s } = C.frame(d, this.x + f.x * e, this.z + f.z * e);
        if (Math.abs(u) > half || s * side >= DAM.keep) continue;
        const push = side * DAM.keep - s;
        this.x += nx * push; this.z += nz * push;
        if ((f.x * nx + f.z * nz) * -side * Math.sign(this.speed || 1) > 0) this.speed *= -0.15;
      }
      const bow = C.frame(d, this.x + f.x * 2.3, this.z + f.z * 2.3), facing = (f.x * nx + f.z * nz) * -side;
      if (Math.abs(bow.u) < half && bow.s * side < DAM.reach && facing > 0.35) this.damAhead = d;
    }
  }
  // where the canoe goes in below the dam: the first spot it floats clear, straight across from where it lies, then
  // fanned out (a creek rarely meets its dam square); null with no water there
  haulPlan(d) {
    const C = this.world.creeks, mid = C.frame(d, this.x, this.z), side = Math.sign(mid.s) || 1;
    const u0 = Math.max(-d.len / 2 + 0.5, Math.min(d.len / 2 - 0.5, mid.u)), bx = d.x + d.ax * u0, bz = d.z + d.az * u0;
    const ox = -side * d.az, oz = side * d.ax; // across the dam, away from you
    for (let r = 4; r <= 18; r += 0.5) for (const a of [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9]) {
      const c = Math.cos(a), sn = Math.sin(a), dx = ox * c - oz * sn, dz = ox * sn + oz * c;
      const px = bx + dx * r, pz = bz + dz * r, h = Math.atan2(-dz, dx);
      if (!this.paddleOk(px, pz, h) || Math.abs(C.frame(d, px, pz).s) < DAM.keep + 2.5) continue;
      return { from: { x: this.x, z: this.z, heading: this.heading }, to: { x: px, z: pz, heading: h }, dam: d };
    }
    return null;
  }
  offerHaul(d) {
    const plan = this.haulPlan(d);
    if (!plan) { this.prompt = { key: null, text: 'A beaver dam · no water below it to put in' }; return; }
    hold.offer('Haul over the beaver dam', null, {
      id: 'haul', key: 'KeyE', keys: ['KeyE', 'Mouse0'], label: 'Hauling over the dam', still: true,
      phases: [
        { name: 'Out on the dam', doing: 'Stepping out onto the dam', seconds: 1.8 },
        { name: 'Over', doing: 'Hauling the canoe over', seconds: 3.4 },
        { name: 'Back in', doing: 'Back in below the dam', seconds: 2.0 },
      ],
      onTick: (at) => { if (this.haul) this.haul.at = at; },
      onDone: () => {
        const H = this.haul; this.haul = null;
        if (!H) return;
        this.endHaul();
        this.x = H.to.x; this.z = H.to.z; this.heading = H.to.heading; this.speed = 0.3; this.yawRate = 0;
        this.placeOnWater();
        if (this.audio) this.audio.paddleDip();
      },
      onStop: () => { // let go before it is over: back where you were, still above the dam
        const H = this.haul; this.haul = null;
        this.endHaul();
        if (H) { this.x = H.from.x; this.z = H.from.z; this.heading = H.from.heading; this.speed = 0; this.bob = null; this.placeOnWater(); }
      },
    });
    if (hold.is('haul') && !this.haul) { this.haul = this.haulStart(plan); this.speed = 0; this.yawRate = 0; if (this.audio) this.audio.emit('scrape', { x: this.x, z: this.z }); }
  }
  // Wetlands round 2: the haul played out by the paddler (the owner: "the paddler steps out onto the dam, drags the canoe
  // over by the bow, gets back in on the far side"). The figure is the canoe rig's own, on foot (canoe.state.mode
  // 'walk'), the hull set down off its shoulders (canoe.dropHull) and moved here:
  //   out on the dam  up the hull from the stern seat, past the bow and onto the crest beside where the bow lies
  //   over            stooped on the dam beside it, he draws the hull up by the bow: it rides up the sticks, tips over
  //                   the crest (each end on the water or the dam, whichever is higher there) and slides down onto the
  //                   water below, swung round to lie as it will go on
  //   back in         down the dam's face (wading where it is deep), along the hull to the stern seat, and sat down in it
  // His feet stand on the hull's floor, the dam's top or the bed (footGround reads haul.ground).
  haulStart(plan) {
    const d = plan.dam, C = this.world.creeks, w = this.world;
    const S = damShape(d, (x, z) => w.levelAt(x, z), (x, z) => w.lakeIdAt(x, z), (x, z) => this.groundAt(x, z));
    const f0 = { x: Math.cos(plan.from.heading), z: -Math.sin(plan.from.heading) }, f1 = { x: Math.cos(plan.to.heading), z: -Math.sin(plan.to.heading) };
    // where the bow meets the dam, and the crest there (on the bow's line, the dam's bow taken in)
    const bx = plan.from.x + f0.x * 2.3, bz = plan.from.z + f0.z * 2.3, fb = C.frame(d, bx, bz);
    const u0 = clamp(fb.u, -S.half + 0.6, S.half - 0.6), s0 = S.bow(u0);
    const cx = d.x + d.ax * u0 + d.az * s0, cz = d.z + d.az * u0 - d.ax * s0;
    // he stands beside the bow, on the side with more dam, just back from its tip
    const r0 = { x: -f0.z, z: f0.x }, lat = (d.ax * r0.x + d.az * r0.z) * (u0 > 0 ? -1 : 1) >= 0 ? 1 : -1;
    const stand = { x: bx + r0.x * lat * 0.95 - f0.x * 0.3, z: bz + r0.z * lat * 0.95 - f0.z * 0.3 };
    const H = { ...plan, at: 0, S, f0, f1, stand, lat, crest: { x: cx, z: cz }, hull: { x: plan.from.x, z: plan.from.z, y: 0, heading: plan.from.heading, pitch: 0 }, fig: { x: this.x, z: this.z, heading: this.heading }, seated: false };
    H.level0 = w.levelAt(plan.from.x, plan.from.z); H.level1 = w.levelAt(plan.to.x, plan.to.z);
    // the walk out: the stern seat, up the middle of the hull past the bow, onto the dam
    const st0 = { x: plan.from.x + f0.x * SEATS.stern.x, z: plan.from.z + f0.z * SEATS.stern.x };
    H.out = [[st0.x, st0.z], [plan.from.x + f0.x * 1.7, plan.from.z + f0.z * 1.7], [stand.x, stand.z]];
    H.ground = (x, z) => this.haulGround(H, x, z);
    return H;
  }
  // what the feet stand on during the haul: the hull's floor inside it (while it floats), else the higher of the dam's
  // top and the ground (the bed under the water)
  haulGround(H, x, z) {
    const g = this.groundAt(x, z), d = H.dam, fr = this.world.creeks.frame(d, x, z);
    let y = H.S.top(fr.u, fr.s, g);
    const hl = H.hull, hf = { x: Math.cos(hl.heading), z: -Math.sin(hl.heading) }, lx = (x - hl.x) * hf.x + (z - hl.z) * hf.z, lz = -(x - hl.x) * hf.z + (z - hl.z) * hf.x;
    if (H.inHull && Math.abs(lx) < 2.2 && Math.abs(lz) < 0.36) y = Math.max(y, hl.y + floorAt(lx) + lx * Math.sin(hl.pitch) + 0.02);
    return y;
  }
  // the hull's place at a point of its way over: each end on the water (afloat) or the dam's top, whichever is higher
  haulHull(H, x, z, heading) {
    const w = this.world, C = w.creeks, f = { x: Math.cos(heading), z: -Math.sin(heading) };
    const rest = (px, pz) => {
      const fr = C.frame(H.dam, px, pz), g = this.groundAt(px, pz), top = H.S.top(fr.u, fr.s, g) + 0.12;
      return Math.max(top, w.lakeIdAt(px, pz) ? w.levelAt(px, pz) + FLOAT_OFFSET : g + 0.12);
    };
    const yb = rest(x + f.x * 2.0, z + f.z * 2.0), ys = rest(x - f.x * 2.0, z - f.z * 2.0), ym = rest(x, z);
    return { x, z, heading, y: Math.max((yb + ys) / 2, ym), pitch: Math.atan2(yb - ys, 4.0) };
  }
  // the end of a haul, whichever way: the hull back on the rig, the paddler kneeling
  endHaul() {
    const c = this.canoe, st = c.state;
    if (c.hull.parent !== c.rig) c.pickUpHull();
    st.crouch = 0; st.moveFwd = 0; st.moveLat = 0; st.mode = 'paddle'; this.bob = null;
  }
  // along a polyline by a fraction: { x, z, tx, tz } (its way there)
  alongPts(pts, k) {
    let L = 0; const seg = [];
    for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(l); L += l; }
    let d = clamp(k, 0, 1) * L;
    for (let i = 1; i < pts.length; i++) {
      const l = seg[i - 1];
      if (d <= l || i === pts.length - 1) { const t = l > 0 ? clamp(d / l, 0, 1) : 1, ax = pts[i - 1][0], az = pts[i - 1][1], dx = pts[i][0] - ax, dz = pts[i][1] - az; return { x: ax + dx * t, z: az + dz * t, tx: dx / (l || 1), tz: dz / (l || 1) }; }
      d -= l;
    }
    return { x: pts[0][0], z: pts[0][1], tx: 1, tz: 0 };
  }
  // the haul under way (the hold's own ring and words are the prompt)
  updateHaul(dt) {
    const H = this.haul, c = this.canoe, st = c.state;
    if (!hold.is('haul')) { this.haul = null; this.endHaul(); this.placeOnWater(dt); return; }
    const a = H.at, f0 = H.f0, f1 = H.f1, w = this.world;
    this.speed = 0; this.yawRate = 0; st.power = 0; st.drive = 0; st.turn = 0;
    const wrap = (v) => Math.atan2(Math.sin(v), Math.cos(v));
    // the hull: afloat where it was, then drawn over (phase 1), afloat below
    let hx = H.from.x, hz = H.from.z, hh = H.from.heading, ok = 0;
    if (a >= 1) {
      // the bow drawn to the crest first (the canoe straightens to come at it square), then the whole hull over
      ok = smoothstep(1.05, 1.95, a);
      hx = lerp(H.from.x, H.to.x, ok); hz = lerp(H.from.z, H.to.z, ok);
      hh = H.from.heading + wrap(H.to.heading - H.from.heading) * smoothstep(0.55, 1, ok);
    }
    const hp = a < 1 ? { x: hx, z: hz, heading: hh, y: w.levelAt(hx, hz) + FLOAT_OFFSET, pitch: 0 } : this.haulHull(H, hx, hz, hh);
    // eased into its new rest, so a step in the support (an end coming off the crest) settles rather than jumps
    if (H.hull.y && a >= 1) { const k = 1 - Math.exp(-dt * 10); hp.y = H.hull.y + (hp.y - H.hull.y) * k; hp.pitch = H.hull.pitch + (hp.pitch - H.hull.pitch) * k; }
    H.hull = hp;
    H.inHull = a < 0.75 || a > 2.2;
    // the figure
    const prev = { x: H.fig.x, z: H.fig.z };
    let fx, fz, face = null, crouch = 0;
    if (a < 1) {
      const p = this.alongPts(H.out, smoothstep(0, 1, a));
      fx = p.x; fz = p.z; face = Math.atan2(-p.tz, p.tx);
    } else if (a < 2) {
      // beside the bow, stooped to it, drawing it on over the dam and down the far side (wading where it goes in)
      const k = smoothstep(1, 2, a), hf = { x: Math.cos(hp.heading), z: -Math.sin(hp.heading) };
      fx = hp.x + hf.x * 2.0 - hf.z * H.lat * 0.95; fz = hp.z + hf.z * 2.0 + hf.x * H.lat * 0.95;
      const mv = Math.hypot(fx - prev.x, fz - prev.z);
      face = mv > 0.004 ? Math.atan2(-(fz - prev.z), fx - prev.x) : Math.atan2(-(hp.z + hf.z * 2.3 - fz), hp.x + hf.x * 2.3 - fx);
      crouch = 0.6 * Math.sin(Math.PI * Math.min(1, k * 1.1));
      if (this.audio && k > 0.08 && k < 0.92 && (this._scrapeT -= dt) <= 0) { this._scrapeT = 0.7 + Math.random() * 0.5; this.audio.emit('scrape', { x: hp.x, z: hp.z }); }
    } else {
      // down off the dam and along the hull to the stern seat
      if (!H.back) {
        const seat = { x: H.to.x + f1.x * SEATS.stern.x, z: H.to.z + f1.z * SEATS.stern.x }, side = { x: -f1.z, z: f1.x };
        const sg = (H.fig.x - H.to.x) * side.x + (H.fig.z - H.to.z) * side.z >= 0 ? 1 : -1;
        H.back = [[H.fig.x, H.fig.z], [H.to.x + side.x * sg * 0.75, H.to.z + side.z * sg * 0.75], [seat.x + side.x * sg * 0.7, seat.z + side.z * sg * 0.7], [seat.x, seat.z]];
      }
      const k = smoothstep(2, 2.8, a), p = this.alongPts(H.back, k);
      fx = p.x; fz = p.z; face = k < 0.98 ? Math.atan2(-p.tz, p.tx) : H.to.heading;
      if (a > 2.82 && !H.seated) H.seated = true;
    }
    if (H.seated) {
      // in: the hull back on the rig, kneeling at the seat (the pose blends down into it)
      if (c.hull.parent !== c.rig) c.pickUpHull();
      st.crouch = 0; this.x = H.to.x; this.z = H.to.z; this.heading = H.to.heading;
      this.placeOnWater(dt);
      this.setMove('paddle', dt, { y: this.level });
      return;
    }
    if (c.hull.parent === c.rig) c.dropHull(hp.x, hp.y - 0.3, hp.z, hp.heading, hp.pitch);
    else { c.hull.position.set(hp.x, hp.y, hp.z); c.hull.rotation.set(0, hp.heading, hp.pitch); c.hull.updateMatrixWorld(); }
    // the walker at (fx, fz), turned toward `face` (easing), on what haulGround stands him on
    H.fig.x = fx; H.fig.z = fz;
    let dh = wrap((face ?? H.fig.heading) - H.fig.heading);
    H.fig.heading += dh * (1 - Math.exp(-dt * 8));
    this.x = fx; this.z = fz; this.heading = H.fig.heading;
    const gy = this.haulGround(H, fx, fz), depth = Math.max(0, w.levelAt(fx, fz) - gy);
    c.rig.position.set(fx, gy + 0.1, fz); c.rig.rotation.set(0, H.fig.heading, 0);
    st.mode = 'walk'; st.crouch = crouch; st.air = false; st.stagger = 0; st.hustle = false; st.lookYaw = 0;
    const moved = Math.hypot(fx - prev.x, fz - prev.z), raw = dt > 0 && moved < 1 ? Math.min(8, moved / dt) : 0;
    st.speed += (raw - st.speed) * (1 - Math.exp(-dt * 12));
    st.walkSpeed += ((raw > 0.12 ? 1 : 0) - st.walkSpeed) * (1 - Math.exp(-dt * 8));
    st.walk += raw * dt * 4.2;
    const fh = { x: Math.cos(H.fig.heading), z: -Math.sin(H.fig.heading) }, mx = raw > 0.12 ? (fx - prev.x) / moved : 0, mz = raw > 0.12 ? (fz - prev.z) / moved : 0, kd = 1 - Math.exp(-dt * 10);
    st.moveFwd += ((mx * fh.x + mz * fh.z) - st.moveFwd) * kd; st.moveLat += ((mx * -fh.z + mz * fh.x) - st.moveLat) * kd;
    this.level = w.levelAt(fx, fz);
    this.setMove(depth > 0.12 && !H.inHull ? 'wade' : raw > 0.12 ? 'walk' : 'idle', dt, { y: gy, depth });
  }
  // A creek the bake marked seasonal runs low from late July through September (creeks.js lowWater): the hull drags
  // (a factor on the drag, as the sea's is) and scrapes the stones now and then; shallow is what the moment reads.
  // The season round: a flowage drawn down in late summer the same, by the water left under the hull.
  creekDrag(dt) {
    const w = this.world, id = w.lakeIdAt(this.x, this.z), L = id > 0 ? w.lakes[id - 1] : null;
    let low = L && L.creek && L.seasonal && this.season ? lowWater(this.season.doy) : 0;
    if (id > 0 && w.waterKinds && isFlowage(w.waterKinds[id])) low = Math.max(low, 1 - smoothstep(0.15, 0.55, w.levelAt(this.x, this.z) - w.heightAt(this.x, this.z)));
    this.shallow = low;
    if (low < 0.02) return 1;
    if (Math.abs(this.speed) > 0.25 && this.audio && (this._scrapeT -= dt * Math.abs(this.speed) * low) <= 0) {
      this._scrapeT = 1.0 + Math.random() * 1.6;
      this.audio.emit('scrape', { x: this.x, z: this.z });
    }
    return 1 + 4.5 * low;
  }
  // a brook underfoot (within its bed's width): its water now, for the step's sound
  brookStep() {
    const C = this.world.creeks, n = C ? C.brookAt(this.x, this.z, 0.7) : null;
    this.brook = n ? { wet: brookWater(this.season, n.b.perennial) } : null;
  }

  // the paddle's own test (updatePaddle ok): the hull's middle and both ends in the water, on a tile that is in
  paddleOk(x, z, h) {
    const w = this.world, fx = Math.cos(h), fz = -Math.sin(h);
    return w.inBounds(x, z, 40) && w.isReady(x, z) && w.shoreAt(x, z) < -1.2 && w.shoreAt(x + fx * 2.3, z + fz * 2.3) < -0.5 && w.shoreAt(x - fx * 2.3, z - fz * 2.3) < -0.5 && this.floats(x, z);
  }
  // the season round: a drawn-down flowage's mud flats: the hull grounds where under 0.1 m of water is left (only there:
  // a lake's shallows are as the shore distance has them)
  floats(x, z) {
    const w = this.world, id = w.lakeIdAt(x, z);
    return !(id > 0 && w.waterKinds && isFlowage(w.waterKinds[id])) || w.levelAt(x, z) - w.heightAt(x, z) > 0.1;
  }
}

// cons B: the two first-time moments of a wind-bound day (hints.js MOMENTS; main.js registers them as content C's are):
// the first whitecaps seen from the canoe by day, and the first water coming aboard (an episode while it is in the
// hull: the full line the first time, a short one after). SEA_CAPS: the wind-wave (m) somewhere within SEA_CAPS_R
// metres at which the caps are plain to see (water.js's whitecaps start faintly about 0.33).
const SEA_CAPS = 0.4, SEA_CAPS_R = 450, SEA_AWASH = [0.1, 0.03];
export function seaMoments(player, day) {
  const afloat = () => player.mode === 'paddle' && !player.teleporting && !player.landing && !player.ashore;
  let awash = false;
  return [
    { id: 'whitecaps', prio: 1, recur: 'once', text: 'Whitecaps. Stay near the shore or wait for evening.',
      due: () => afloat() && (!day || day.elevation > 2) && !!player.water && typeof player.water.seaNear === 'function' && player.water.seaNear(player.x, player.z, SEA_CAPS_R) >= SEA_CAPS },
    { id: 'swamping', prio: 2, recur: 'while', text: 'Taking on water: get to the lee, or ashore. Sit still and hold {Q} to bail.', short: 'Taking on water: {Q} bails.',
      due: () => {
        const b = afloat() ? player.bilge : 0;
        awash = b > SEA_AWASH[awash ? 1 : 0];
        return awash ? 1 - b : false;
      } },
  ];
}
