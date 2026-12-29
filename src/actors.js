import * as THREE from 'three';
import { buildFigure } from './figure.js';
import { buildHullGeometry, buildLidGeometry, buildPackGeometry, buildFarHullGeometry, HULL_PALETTES, PACK_AT, PACK2_AT, PACKS, SEATS, floorAt, keelAt, HULL } from './hull.js';
import { paddleMesher } from './gear.js';
import { FLOAT_OFFSET, makeBody, makeGait, makeMoves, makeStroke, newState, placeFigure, wrapPi, turnTo, swimPose, sitPose, rodArms, updateIdle, workArms, makeLife, poseSnap, fadeStep } from './poses.js';
import { PADDLE_PHYS, LIFE, CANOE } from './pace.js'; // r2: the parties' canoes near you paddle with the player's physics
import { mulberry32 } from './rng.js';
import { folkFor } from './people-looks.js';
import { resample } from './props.js';

// p2 A: the actor layer (people phase 2, docs/plans/people.md "Technical design"). The people out on the water and the
// trails: a figure from a pool plus a mover. A person walks a trail's polyline (ground from the tiles, no collision: the
// tread is clear), carries a canoe over it, stands at a spot, or kneels in a boat; a boat paddles a path on the water,
// the hull at the water's level, its crew stroking with the player's own stroke (poses.js) and a small wake behind.
// Each is driven from state handed to it (a pose state of canoe.state's shape and a place), so the parties' schedule
// drives it now and a remote player, later, is the same thing written from the wire.
//
//   const actors = new Actors({ scene, ground, world, water, ripples, material, lidMaterial, pool, reflectLayer })
//     ground(x, z)   the ground under a foot (main.js: the tiles' groundAt); world: levelAt for the hulls
//     material       the rig's own (canoe.material): hulls, figures, paddles and packs, so no program is added
//     pool           { take(look) -> body | null, give(body) }: bodies from a figure pool (npcs.js People.lend when the
//                    people have one; else a pool of this layer's own, built a figure a frame as they are needed). A
//                    body is { fig: buildFigure(...), group, wear(look) }; look: npcs.js dress()'s palette + wear
//   actors.update(dt, viewerX, viewerZ)      after the camera (main.js), dt at the clock's time-lapse
//   const a = actors.person({ key, look, name })
//     a.standAt({ x, z, heading })           still, breathing, the odd glance
//     a.walkAlong(pts, mps, { from, onEnd, pack })        pts [[x, z], ...] (a trail's trailPts)
//     a.carryAlong(pts, mps, { hull, from, onEnd, pack }) the canoe overhead (hull: aluminium | kevlar | forest)
//   const b = actors.boat({ key, hull, crew: [stern, bow], packs })  a canoe on the water, its crew kneeling in it
//     b.placeAt({ x, z, heading })           still on the water
//     b.paddleAlong(path, mps, { from, onEnd })            path [[x, z], ...] over open water
//   a.remove(), b.remove(); a.x, a.z, a.heading, a.state, a.mover.d (metres along), a.drawn
//   actors.stats()   what is drawn and what the last update cost; actors.demo() (test only, below)
// Budgets (the plan): figures only within 60 m, nearest first, eight at most; six hulls drawn whole within 250 m; past
// that a boat is a far hull (60 triangles, all of them one draw) out to 1.2 km, and nothing beyond. No light is added,
// and no program: everything draws with the rig's material as the player's own hull and figure do (the far hulls are
// one mesh rewritten each frame rather than an InstancedMesh, whose instanced variant would be a new program).

const FIG_R = [60, 66];        // m: a figure drawn within, put away past
const FIGS = 8;                // figures at most
const NEAR_R = [250, 270];     // m: a hull drawn whole within, put away past
const NEAR_HULLS = 6;
const FAR_R = 1200;            // m: a far hull out to here; nothing beyond
const FAR_SLOTS = 32;
const WAKE_R = 150;            // m: the wake's flecks shed only this near the viewer
const SWITCH_EVERY = 14;       // strokes on a side before the crew switch over (the bow calls it)
const HULL_PIVOT = 0;          // a hull's pivot sits at the canoe frame's origin (FLOAT_OFFSET above the water)
const PHYS_R = [400, 430];     // m (r2): a boat with its own hull physics within, its place on the plan beyond
const LOOK_R = 7;              // m (r2): a person standing this near you looks at you
const SEAT_ORDER = ['stern', 'bow', 'mid']; // p2 C: a third kneels in the middle, behind the yoke (a family's kid, a group's third)
const MID_X = -0.42;
const KEEL_A = 2.05;           // m (r2 2): where along the keel a hull by the bank is held off the ground (bow, stern; the middle too)
const seatX = (seat) => (seat === 'stern' ? SEATS.stern.x : seat === 'bow' ? SEATS.bow.x : MID_X);

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const ease = (k, dt) => 1 - Math.exp(-k * dt);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hashStr = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619); return h >>> 0; };
const _eye = new THREE.Vector3();
const toPts = (pts) => (pts || []).map((p) => (Array.isArray(p) ? [p[0], p[1]] : [p.x, p.z]));
// a move's world places for a figure posed at its own size, in a world scaled to it (bindFigure: a kid's steps)
const sv = (p, s) => ({ x: p.x / s, y: p.y / s, z: p.z / s });
const scaledMove = (m, s) => ({ ...m, from: sv(m.from, s), to: sv(m.to, s), top: Number.isFinite(m.top) ? m.top / s : m.top, nearD: Number.isFinite(m.nearD) ? m.nearD / s : m.nearD, far: m.far >= 0 ? m.far / s : m.far });

// --- a mover along a polyline --------------------------------------------------------------------------------------
// d metres along it at v (eased up to mps from a standstill and braked to stop at the end), and the way ahead: from where
// it is to `ahead` metres on (so a corner is rounded, not snapped)
class PathMover {
  constructor(pts, mps, { from = 0, onEnd = null, ahead = 1, accel = 0.9, wait = 0 } = {}) {
    this.pts = toPts(pts); this.mps = mps; this.onEnd = onEnd; this.ahead = ahead; this.accel = accel; this.wait = wait;
    this.cum = [0];
    for (let i = 1; i < this.pts.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(this.pts[i][0] - this.pts[i - 1][0], this.pts[i][1] - this.pts[i - 1][1]));
    this.L = this.cum[this.cum.length - 1] || 0;
    this.d = clamp(from, 0, this.L); this.v = 0; this.done = this.L <= 0.01;
    this.i = 1;
    this.at(this.d, (this.p = [0, 0]));
  }
  at(d, out) {
    const P = this.pts, C = this.cum;
    if (P.length < 2) { out[0] = P[0] ? P[0][0] : 0; out[1] = P[0] ? P[0][1] : 0; return out; }
    let i = Math.min(Math.max(1, this.i), C.length - 1);
    while (i < C.length - 1 && C[i] < d) i++;
    while (i > 1 && C[i - 1] > d) i--;
    this.i = i;
    const t = clamp((d - C[i - 1]) / Math.max(1e-6, C[i] - C[i - 1]), 0, 1);
    out[0] = P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t; out[1] = P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t;
    return out;
  }
  // advance: returns the way ahead's bearing (atan2(-dz, dx), as the player's heading) or null at a standstill
  step(dt) {
    if (this.wait > 0) { this.wait = Math.max(0, this.wait - dt); this.v = 0; }
    else if (!this.done) {
      const left = this.L - this.d, vmax = Math.sqrt(2 * this.accel * Math.max(0, left));
      const want = Math.min(this.mps, vmax);
      this.v += clamp(want - this.v, -this.accel * 2 * dt, this.accel * dt);
      this.d = Math.min(this.L, this.d + Math.max(0, this.v) * dt);
      if (this.L - this.d < 0.02) { this.d = this.L; this.v = 0; this.done = true; if (this.onEnd) { const f = this.onEnd; this.onEnd = null; f(); } }
    } else this.v = 0;
    this.at(this.d, this.p);
    const q = this.at(Math.min(this.L, this.d + this.ahead), [0, 0]);
    let dx = q[0] - this.p[0], dz = q[1] - this.p[1];
    if (Math.hypot(dx, dz) < 1e-3) { const n = this.pts.length; if (n < 2) return null; dx = this.pts[n - 1][0] - this.pts[n - 2][0]; dz = this.pts[n - 1][1] - this.pts[n - 2][1]; }
    return Math.atan2(-dz, dx);
  }
}

// --- the figures: this layer's own pool, used when no pool is handed in ----------------------------------------------
// As npcs.js dresses its people: the figure built once in a key colour per vertex role, each vertex's role read back, and
// recoloured per person keeping the occlusion the background bake multiplies in (current / last written).
const ROLES = ['skin', 'shirt', 'cuff', 'pants', 'belt', 'pfd', 'pfdDark', 'strap', 'boot', 'sole', 'lace', 'hair', 'beard', 'hat', 'band'];
const KEY = Object.fromEntries(ROLES.map((k, i) => [k, new THREE.Color().setHSL(i / ROLES.length, 0.85, 0.5).getHex()]));
const KEY_LIN = ROLES.map((k) => new THREE.Color(KEY[k]));
function rolesOf(arr) {
  const n = arr.length / 3, out = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const r = arr[i * 3], g = arr[i * 3 + 1], b = arr[i * 3 + 2];
    let best = 0, bd = Infinity;
    for (let k = 0; k < KEY_LIN.length; k++) { const c = KEY_LIN[k], d = (c.r - r) ** 2 + (c.g - g) ** 2 + (c.b - b) ** 2; if (d < bd) { bd = d; best = k; } }
    out[i] = best;
  }
  return out;
}
const _lin = ROLES.map(() => new THREE.Color());
function recolour(attr, roles, written, pal) {
  for (let k = 0; k < ROLES.length; k++) { _lin[k].set(pal[ROLES[k]] ?? KEY[ROLES[k]]); _lin[k].r = Math.max(0.002, _lin[k].r); _lin[k].g = Math.max(0.002, _lin[k].g); _lin[k].b = Math.max(0.002, _lin[k].b); }
  const a = attr.array;
  for (let i = 0, n = roles.length; i < n; i++) {
    const o = i * 3, w0 = written[o], w1 = written[o + 1], w2 = written[o + 2];
    const m = w0 >= w1 && w0 >= w2 ? 0 : w1 >= w2 ? 1 : 2, ao = written[o + m] > 1e-6 ? a[o + m] / written[o + m] : 1;
    const c = _lin[roles[i]];
    a[o] = c.r * ao; a[o + 1] = c.g * ao; a[o + 2] = c.b * ao;
    written[o] = c.r; written[o + 1] = c.g; written[o + 2] = c.b;
  }
  attr.needsUpdate = true;
}
class OwnBody {
  constructor(mat) {
    const fig = this.fig = buildFigure(mat, KEY);
    this.group = fig.group; this.group.name = 'actor figure';
    const col = fig.mesh.geometry.getAttribute('color'), hcol = fig.hat.geometry.getAttribute('color');
    this.parts = [{ attr: col, roles: rolesOf(col.array), written: Float32Array.from(col.array) }, { attr: hcol, roles: rolesOf(hcol.array), written: Float32Array.from(hcol.array) }];
  }
  wear(look) {
    for (const p of this.parts) recolour(p.attr, p.roles, p.written, look);
    this.fig.hat.visible = !!(look.wear && look.wear.hat);
    this.group.scale.setScalar((look.wear && look.wear.scale) || 1);
  }
}
class OwnPool {
  constructor(mat, max = FIGS) { this.mat = mat; this.max = max; this.made = 0; this.free = []; this.builtAt = -1; this.frame = 0; }
  take(look) {
    let b = this.free.pop();
    if (!b) {
      if (this.made >= this.max || this.builtAt === this.frame) return null; // one new figure a frame (about 10 ms each)
      b = new OwnBody(this.mat); this.made++; this.builtAt = this.frame;
    }
    b.wear(look);
    return b;
  }
  give(b) { this.free.push(b); }
  tick() { this.frame++; }
}

// a palette for a person out tripping (the demo, and anyone made without a look): npcs.js dress()'s shape
const SKIN = [0xc8916a, 0xb98260, 0xa87150, 0x8a5a3c, 0x6e452e, 0xc28a62];
const HAIR = [0x3c2b1f, 0x5b412d, 0xa88a5a, 0x7a3e22, 0x8a8580, 0x1f1a17];
const SHIRT = [0x7a2e2a, 0x2f4f6a, 0x3f5a3a, 0x6a5a3a, 0x5a3a52, 0x8a6a3a, 0x40505a, 0xb8b2a0];
const PFD = [0xd65428, 0x2f6aa0, 0xc8a22a, 0x3a6a3a, 0xb0402a, 0x2a2a2a];
const PANTS = [0x3a4a5a, 0x4a4436, 0x34362f, 0x5a5444];
const HAT = [0x9d8b61, 0x6a5a40, 0x4a4a3a, 0x7a6a4a, 0x3a4436];
const shade = (hex, k) => { const c = new THREE.Color(hex); c.r = Math.min(1, c.r * k); c.g = Math.min(1, c.g * k); c.b = Math.min(1, c.b * k); return c.getHex(); };
export function tripperLook(seed) {
  const r = mulberry32((seed * 2654435761) >>> 0), pick = (l) => l[Math.floor(r() * l.length)];
  const female = r() < 0.45, skin = pick(SKIN), hair = pick(HAIR), shirt = pick(SHIRT), pfd = pick(PFD), hat = pick(HAT);
  return {
    skin, shirt, cuff: shade(shirt, 1.18), pants: pick(PANTS), belt: 0x3a2c20, pfd, pfdDark: shade(pfd, 0.66), strap: 0x2a2a2a,
    boot: pick([0x5a3e29, 0x3a2e24, 0x6a4a2e]), sole: 0x2a221c, lace: 0x3b2a1c, hair, beard: !female && r() < 0.4 ? shade(hair, 1.15) : skin, hat, band: shade(hat, 0.55),
    wear: { hat: r() < 0.6, bun: false, scale: female ? 0.95 + r() * 0.03 : 0.98 + r() * 0.05 },
  };
}

// --- the hulls ----------------------------------------------------------------------------------------------------
// Six near hulls, each a pivot (the canoe frame: +x the bow, the origin FLOAT_OFFSET above the water) with the hull of its
// colour, the depth-only lid at the gunwales (so the water never shows inside it, as the player's) and two packs.
class NearHull {
  constructor(layer) {
    this.pivot = new THREE.Group(); this.pivot.name = 'actor hull';
    this.mesh = new THREE.Mesh(layer.hullGeo('aluminium'), layer.material);
    this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    this.lid = new THREE.Mesh(layer.lidGeo, layer.lidMaterial); this.lid.renderOrder = 5;
    this.packs = [0, 1].map((i) => { const m = new THREE.Mesh(layer.packGeo[i], layer.material); m.castShadow = true; m.receiveShadow = true; return m; });
    this.pivot.add(this.mesh, this.lid, ...this.packs);
    this.colour = 'aluminium'; this.owner = null;
    layer.reflect(this.pivot, true);
  }
  // in the hull as it lies on the water: n packs in their places, flap up
  dress(layer, colour, packs, carried) {
    if (colour !== this.colour) { this.colour = colour; this.mesh.geometry = layer.hullGeo(colour); }
    const n = carried ? 0 : packs, at = [PACK_AT, PACK2_AT];
    this.packs.forEach((m, i) => {
      m.visible = i < n;
      if (m.visible) { m.quaternion.copy(FLAT_Q); m.position.set(at[i].x, floorAt(at[i].x) + at[i].lift, 0); m.updateMatrix(); }
    });
    this.lid.visible = !carried;
  }
}
const FLAT_Q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI, 0, 0));
const BACK_Q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1)));

// The far hulls: one mesh of FAR_SLOTS hulls, rewritten each frame (60 triangles each, turned to the heading; the waves
// are nothing at that range), drawn with the rig's material.
class FarHulls {
  constructor(layer) {
    this.src = {};
    for (const k of Object.keys(HULL_PALETTES)) this.src[k] = buildFarHullGeometry(HULL_PALETTES[k]);
    const n = this.src.aluminium.attributes.position.count;
    this.n = n;
    const g = new THREE.BufferGeometry();
    const attr = () => new THREE.BufferAttribute(new Float32Array(FAR_SLOTS * n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', attr()); g.setAttribute('normal', attr()); g.setAttribute('color', attr());
    g.setDrawRange(0, 0);
    this.geo = g;
    this.mesh = new THREE.Mesh(g, layer.material);
    this.mesh.name = 'actor far hulls'; this.mesh.frustumCulled = false; this.mesh.castShadow = false; this.mesh.receiveShadow = true;
    this.mesh.matrixAutoUpdate = false;
    this.colours = new Array(FAR_SLOTS).fill(null);
    this.count = 0; this.layer = layer;
  }
  write(list, origin) {
    const P = this.geo.attributes.position.array, N = this.geo.attributes.normal.array, Cc = this.geo.attributes.color.array, n = this.n;
    let k = 0;
    for (const b of list) {
      if (k >= FAR_SLOTS) break;
      const s = this.src[b.hullColour] || this.src.aluminium, sp = s.attributes.position.array, sn = s.attributes.normal.array;
      const c = Math.cos(b.heading), sh = Math.sin(b.heading), ox = b.x - origin.x, oy = b.y, oz = b.z - origin.z, o = k * n * 3;
      for (let i = 0; i < n; i++) {
        const j = i * 3, x = sp[j], y = sp[j + 1], z = sp[j + 2];
        P[o + j] = ox + x * c + z * sh; P[o + j + 1] = oy + y; P[o + j + 2] = oz - x * sh + z * c;
        const nx = sn[j], nz = sn[j + 2];
        N[o + j] = nx * c + nz * sh; N[o + j + 1] = sn[j + 1]; N[o + j + 2] = -nx * sh + nz * c;
      }
      if (this.colours[k] !== b.hullColour) { this.colours[k] = b.hullColour; Cc.set(s.attributes.color.array, o); this.geo.attributes.color.needsUpdate = true; }
      k++;
    }
    this.count = k;
    this.geo.setDrawRange(0, k * n);
    if (k && !this.mesh.parent) this.layer.group.add(this.mesh); else if (!k && this.mesh.parent) this.mesh.removeFromParent();
    if (k) {
      this.geo.attributes.position.needsUpdate = true; this.geo.attributes.normal.needsUpdate = true;
      // (written about an origin near the viewer, for float32 precision at -20 km)
      this.mesh.matrix.makeTranslation(origin.x, 0, origin.z); this.mesh.matrixWorldNeedsUpdate = true;
    }
  }
}

// --- people and boats ----------------------------------------------------------------------------------------------
class Person {
  constructor(layer, { key, look = null, name = null, life = false } = {}) {
    this.layer = layer; this.key = key || `actor:${layer.seq++}`; this.look = look && look.skin != null ? look : { ...tripperLook(layer.seq * 7 + 3), ...(look || {}) }; this.name = name;
    if (this.look !== look || /:driver$/.test(this.key)) { this.look = { ...this.look }; folkFor(this.look, { key: this.key, name: name || '', role: 'party' }); } // (the people-looks shapes; a look handed in whole, a co-op friend's, stays as it is)
    this.lifeOn = !!life; // (r2: a person the game drives, not a friend: an idle with life, a look at you)
    this.x = 0; this.y = 0; this.z = 0; this.heading = 0; this.v = 0;
    this.state = newState({ mode: 'walk' });
    this.mode = 'stand';     // stand | walk | carry | crew | swim (co-op phase 3: a friend in the water, driven)
    this.mover = null; this.boat = null; this.seat = null;
    this.hullColour = null; this.pack = false;
    this.bind = null;        // the figure while drawn: { body, pb, gait, stroke, root, frame, s, kind, paddle, packMesh }
    this.hull = null;        // the near hull carried overhead
    this.dist = Infinity; this.removed = false;
  }
  get drawn() { return !!this.bind; }
  standAt({ x, z, heading = this.heading, y = null }) {
    this.leaveBoat(); this.mover = null; this.ext = false; this.mode = 'stand'; this.x = x; this.z = z; this.heading = heading; this.v = 0;
    this.y = y ?? this.layer.ground(x, z); return this;
  }
  walkAlong(pts, mps = 1.3, { from = 0, onEnd = null, pack = this.pack, wait = 0 } = {}) {
    this.leaveBoat(); this.ext = false; this.mode = 'walk'; this.pack = !!pack; this.hullColour = null;
    this.mover = new PathMover(pts, mps, { from, onEnd, wait, ahead: 0.9, accel: 0.9 });
    this.placeOnPath(); return this;
  }
  carryAlong(pts, mps = 1.1, { hull = 'aluminium', from = 0, onEnd = null, pack = this.pack, wait = 0 } = {}) {
    this.leaveBoat(); this.ext = false; this.mode = 'carry'; this.pack = !!pack; this.hullColour = HULL_PALETTES[hull] ? hull : 'aluminium';
    // the hull's middle walks the line and its ends swing (the plan's Risks: a bend's inside corner is tight with 5 m)
    this.mover = new PathMover(pts, mps, { from, onEnd, wait, ahead: 1.6, accel: 0.6 });
    this.placeOnPath(); return this;
  }
  placeOnPath() {
    const m = this.mover; m.at(m.d, m.p);
    const h = m.step(0);
    this.x = m.p[0]; this.z = m.p[1]; if (h !== null) this.heading = h;
    this.y = this.layer.ground(this.x, this.z);
  }
  // p2 C: driven from outside (the parties' plans, party-moves.js), a place a frame: { x, z, heading, v (m/s as seen),
  // mode: 'stand' | 'walk' | 'carry' | 'swim', pack, hull (the carried canoe's colour) }; the heading eases to the one given
  // co-op phase 3: anim, what the body is doing beyond the stride (coop-anim.js): { air, airT, vy, y (the frame's height
  // in the air), land, crouch, mk (the move: 'wade'), sit (a seat's top), fz (the rod's hands, poses.js rodArms), mv (a
  // vault or a climb: player.js's move), held ({ R, L }: a thing in that hand), arms ({ kind, t }: poses.js workArms) } or null
  // y (round 2): what the feet stand on as the friend's own screen has it (a rock, a dock's deck, a store's floor; the
  // water's level for a swimmer), else the tiles' ground
  drive({ x, z, heading = this.heading, v = 0, mode = 'stand', pack = false, hull = 'aluminium', snap = false, anim = null, y = null }) {
    this.leaveBoat(); this.mover = null; this.ext = true; this.anim = anim;
    this.footY = Number.isFinite(y) ? y : null;
    if (snap) { this.heading = heading; if (this.bind && this.bind.gait) this.bind.gait.heal(); this.fadeSnap = null; } // (r2: a jump: the feet planted afresh where they land)
    else if (this.bind && this.bind.gait && Math.abs(x - this.x) + Math.abs(z - this.z) > 0.9) this.bind.gait.heal(); // (r2 2: and so for any step of over a metre in a frame, called a jump or not: a foot left planted two metres back had held the hips a metre under the ground)
    this.mode = mode === 'carry' ? 'carry' : mode === 'walk' ? 'walk' : mode === 'swim' ? 'swim' : 'stand';
    if (this.mode === 'swim') pack = false;
    this.hullColour = this.mode === 'carry' ? (HULL_PALETTES[hull] ? hull : 'aluminium') : null;
    this.pack = !!pack; this.x = x; this.z = z; this.want = heading; this.vExt = v;
    return this;
  }
  // where the head is (the bone while drawn, else a guess over the feet): a speaker's place for dialogue.js
  headAt(out) {
    const B = this.bind;
    if (B && B.body && B.body.fig && B.body.fig.bones && B.body.fig.bones.head) { B.body.fig.bones.head.getWorldPosition(out); out.y += 0.16; return out; }
    if (this.boat) return out.set(this.boat.x, this.boat.y + 0.95, this.boat.z);
    return out.set(this.x, this.y + 1.66, this.z);
  }
  // the ground under a foot of this figure (its gait plants the feet on it): the tiles' ground; for one driven with the
  // height it stands on (co-op round 2), that height near it: flat on top of a rock or a deck it stands on, the ground's
  // own slope (and a sink into the moss) otherwise. Not in a hop, a vault or a climb: their feet go where the move says
  groundAt(x, z) {
    const g = this.layer.ground(x, z), f = this.footY, an = this.anim;
    if (!Number.isFinite(f) || this.mode === 'swim' || (an && (an.air || an.mv)) || Math.abs(x - this.x) + Math.abs(z - this.z) > 2.5) return g;
    const d = f - (Number.isFinite(this.gC) ? this.gC : g);
    if (!(d > 0.04)) return g + d;
    // up on something: when it is one of the world's own (a rock, a log, a stump, a deck: player.js supportAt finds the
    // same) the foot stands on it where it reaches and on the ground off its edge; else (a floor this layer does not
    // know) level with their feet
    if (this.onThingAt !== f) { const gc = Number.isFinite(this.gC) ? this.gC : this.layer.ground(this.x, this.z), cs = this.supportAt(this.x, this.z, f + 0.3, gc); this.onThingAt = f; this.onThing = Math.abs(cs - f) < 0.1 && cs > gc + 0.02; }
    return this.onThing ? this.supportAt(x, z, f + 0.3, g) : Math.max(g, f);
  }
  // what stands highest at (x, z) over the ground g but no higher than reach: a rock's surface, a log's, a stump's or a
  // deck's top (tiles.treesNear, kept for a metre's walk)
  supportAt(x, z, reach, g) {
    const w = this.layer.world, T = w && w.tiles;
    if (!T || !T.treesNear) return g;
    const nc = this.nearC;
    if (!nc || Math.abs(nc.x - this.x) + Math.abs(nc.z - this.z) > 1) this.nearC = { x: this.x, z: this.z, list: T.treesNear(this.x, this.z, 4.5) || [] };
    let y = g;
    for (const t of this.nearC.list) {
      if (t.shape) { if (t.shape.maxY > y) { const h = t.shape.heightAt(x, z); if (h > y && h <= reach) y = h; } }
      else if (t.top !== undefined && t.top > y && t.top <= reach) {
        const dx = x - t.x, dz = z - t.z;
        if (t.box ? Math.abs(dx * t.ux + dz * t.uz) <= t.hx && Math.abs(-dx * t.uz + dz * t.ux) <= t.hz : dx * dx + dz * dz <= t.r * t.r) y = t.top;
      }
    }
    return y;
  }
  leaveBoat() { if (this.boat) { const b = this.boat; b.crew = b.crew.filter((c) => c !== this); this.boat = null; this.seat = null; if (this.mode === 'crew') this.mode = 'stand'; } }
  remove() { this.layer.drop(this); }
  // round to a heading, the short way, the turn begun and ended softly (it had gone at one rate from the first frame to the
  // last, a turntable's); what is left of it is the head's and the chest's to make up (state.lookYaw): he looks, then turns
  turnBody(want, dt) {
    const o = this.turn || (this.turn = { yaw: this.heading, w: 0 }), carry = this.mode === 'carry';
    if (o.yaw !== this.heading) { o.yaw = this.heading; o.w = 0; } // (set by hand since: stood somewhere, a jump)
    this.heading = turnTo(o, want, carry ? 4.5 : 8, dt, carry ? 1.6 : 4.2);
    const e = carry || !(dt > 0) ? 0 : clamp(wrapPi(want - this.heading), -0.9, 0.9), st = this.state;
    st.lookYaw = (st.lookYaw || 0) + (e - (st.lookYaw || 0)) * ease(9, dt);
  }
  // the simulation, every frame wherever it is (cheap: a place along a line)
  tick(dt) {
    if (this.ext && this.mode !== 'crew') {
      // (p2 C) placed from outside: the heading eases round to the one wanted, the feet on the ground
      this.v = this.vExt || 0;
      this.turnBody(this.want ?? this.heading, dt);
      if (!(dt > 0)) this.heading = this.want ?? this.heading;
      // (the ground under the feet only while drawn or near: a hundred people far off cost nothing a frame)
      // (a swimmer's y is the water's level, not the bed's)
      // (round 2: or the height given, a friend's own: their rock, their deck, their water)
      if (this.bind || this.hull || this.dist < 80 || !Number.isFinite(this.y)) {
        this.gC = this.layer.ground(this.x, this.z); this.onThingAt = NaN; // (what they stand on, looked at afresh each frame)
        // (in a hop the height stays the ground they left, the anim flies the frame: coop-anim.js)
        const air = this.anim && this.anim.air && Number.isFinite(this.y);
        if (!air) this.y = Number.isFinite(this.footY) ? this.footY : this.mode === 'swim' ? this.layer.levelAt(this.x, this.z) : this.gC;
      }
      return;
    }
    if (this.mode === 'crew' || !this.mover) { this.v = 0; return; }
    const h = this.mover.step(dt);
    this.v = this.mover.v;
    this.x = this.mover.p[0]; this.z = this.mover.p[1];
    this.turnBody(h !== null ? h : this.heading, dt);
    this.y = this.layer.ground(this.x, this.z);
  }
  // the pose of the frame (drawn only), as player.js writes the walker's state for canoe.js
  pose(dt) {
    let B = this.bind;
    if (B.kind === 'crew') return; // (the boat poses its crew)
    // round A join: a carrier is posed at scale 1 (bindFigure's rule), so the hull rides in the drawn frame. One bound
    // at its own size while it walked or waited (its frame then an Object3D outside the scene) is bound afresh when it
    // shoulders the canoe: the hull went into that frame and was never drawn (the arms up round nothing)
    if (this.mode === 'carry' && B.frame !== B.root) {
      this.layer.unbind(this);
      if (!this.layer.bindFigure(this)) return;
      B = this.bind;
    }
    const st = this.state;
    const raw = this.v;
    if (this.mode === 'swim') { this.wasSwim = true; this.poseSwim(dt, raw); return; }
    if (this.wasSwim) { this.wasSwim = false; B.gait.heal(); } // (out of the water: the feet planted afresh)
    const an = this.mode === 'carry' ? null : this.anim; // (phase 3: a friend's jump, crouch, seat, rod)
    if (an && Number.isFinite(an.sit)) { this.wasSit = true; this.poseSit(dt, an.sit); return; }
    if (this.wasSit) { this.wasSit = false; B.gait.heal(); }
    st.speed += (raw - st.speed) * ease(12, dt);
    const striding = raw > 0.12;
    st.walkSpeed += ((striding ? 1 : 0) - st.walkSpeed) * ease(8, dt);
    st.walk += raw * dt * 4.2;
    // (which way the legs go, from the ground covered: a friend who steps back or aside facing you had walked on ahead, the feet
    // sliding the other way; so had anyone still turning)
    {
      const dx = this.x - (this.lx ?? this.x), dz = this.z - (this.lz ?? this.z), d = Math.hypot(dx, dz), k = ease(10, dt);
      if (striding && d > 1e-4 && d < 1) { const c = Math.cos(this.heading), s = Math.sin(this.heading); this.gf = (dx * c - dz * s) / d; this.gl = (dx * s + dz * c) / d; }
      st.moveFwd += ((striding ? this.gf ?? 1 : 0) - st.moveFwd) * k; st.moveLat += ((striding ? this.gl ?? 0 : 0) - st.moveLat) * k;
      this.lx = this.x; this.lz = this.z;
    }
    const air = !!(an && an.air);
    st.air = air; st.airT = air ? an.airT || 0 : 0; st.vy = air ? an.vy || 0 : 0;
    st.land = an && Number.isFinite(an.land) ? an.land : Math.max(0, st.land - dt * 3); st.stagger = Math.max(0, st.stagger - dt * 1.6);
    st.crouch = an ? an.crouch || 0 : 0;
    st.hustle = false; st.mode = this.mode === 'carry' ? 'carry' : 'walk';
    st.held = (this.anim && this.anim.held) || null; // (round 2: a hand with a thing in it hangs carrying it, under the canoe too)
    st.carryFrom = (this.mode === 'carry' && this.anim && this.anim.carryFrom) || null; // (r2 2 verify: a lift or a set-down: poses.js carry)
    const s = B.s, F = B.frame, R = B.root, yb = (air && Number.isFinite(an.y) ? an.y : this.y) + 0.1;
    // (r2: standing, the half step or the turn on the spot of an idle with life; and a look at you, near)
    const L = B.pb.life, px = this.x + (L ? L.ox : 0), pz = this.z + (L ? L.oz : 0), hd = this.heading + (L ? L.oh : 0);
    if (this.lifeOn && this.layer.eye) {
      const e = this.layer.eye(_eye), dx = e.x - this.x, dz = e.z - this.z, d = Math.hypot(dx, dz);
      const ang = wrapPi(Math.atan2(-dz, dx) - hd);
      B.pb.idle.watch = d < LOOK_R && Math.abs(ang) < 1.9 && raw < 0.3 && this.mode !== 'carry' ? { yaw: clamp(ang, -1.15, 1.15), pitch: clamp(Math.atan2(e.y - (this.y + 1.6), Math.max(0.4, d)), -0.4, 0.4) } : null;
    }
    F.position.set(px / s, yb / s, pz / s); F.rotation.set(0, hd, 0);
    if (F !== R) { R.position.set(px, yb, pz); R.rotation.set(0, hd, 0); R.scale.setScalar(s); }
    // round 2: a vault or a climb, the player's own (poses.js makeMoves), the frame riding the move's path as theirs does
    const mv = an && an.mv && this.mode === 'walk' ? an.mv : null;
    if (mv) {
      this.wasMove = true;
      B.moves[mv.kind === 'climb' ? 'climb' : 'vault'](dt, s === 1 ? mv : scaledMove(mv, s));
      this.moveN = (this.moveN || 0) + 1; // (the rig: frames posed in a move)
      return;
    }
    if (this.wasMove) { this.wasMove = false; B.moves.done(); B.gait.loco.init = false; } // (the feet planted afresh where the move left them)
    placeFigure(B.pb, 0, 0, 0);
    if (this.mode === 'carry' && this.hull) B.gait.carry(dt, this.hull.pivot);
    else B.gait.walk(dt, an ? an.mk || null : null, an ? an.fz || null : null);
    if (air) this.airN = (this.airN || 0) + 1; // (the rig: frames posed in the air)
    // round 2: the arms at a held job, eating or drinking, the camera up (poses.js workArms), eased in and out over the gait's
    const want = an && an.arms && (this.mode === 'walk' || this.mode === 'stand') && !an.fz ? an.arms : null; // (r2 2: standing too: a push off the bank)
    if (want) { this.arms = { kind: want.kind, t: want.t }; }
    this.armsW = clamp((this.armsW || 0) + (want ? dt * 5 : -dt * 4), 0, 1);
    if (this.arms && this.armsW > 0.01) { workArms(B.pb, this.arms.kind, this.arms.t, this.armsW * this.armsW * (3 - 2 * this.armsW)); this.armsN = (this.armsN || 0) + 1; }
    else if (!want) this.arms = null;
    fadeStep(B.body.fig, this.fadeSnap, dt); // (r2: out of a seat in the hull, the kneel eased into the stand)
  }
  // co-op phase 3: on a seat (poses.js sitPose), its top at world height top
  poseSit(dt, top) {
    const B = this.bind, s = B.s, F = B.frame, R = B.root;
    F.position.set(this.x / s, (this.y + 0.1) / s, this.z / s); F.rotation.set(0, this.heading, 0);
    if (F !== R) { R.position.set(this.x, this.y + 0.1, this.z); R.rotation.set(0, this.heading, 0); R.scale.setScalar(s); }
    sitPose(B.pb, B.gait, dt, (top + 0.1) / s, this.anim && this.anim.fz); // (+0.1: this frame stands that much over the ground, as the walk's; / s: a figure at its own size is posed in a world scaled to it)
    if (this.anim && this.anim.fz) rodArms(B.pb, this.anim.fz); // (fishing from a friend's bow)
    this.sitN = (this.sitN || 0) + 1;
  }
  // co-op phase 3: in the water (poses.js swimPose, the player's own swim): the figure's origin 0.15 under the surface, a
  // breaststroke while moving, treading water while still; the cycle as player.js runs it
  poseSwim(dt, raw) {
    const B = this.bind, st = this.state, s = B.s, F = B.frame, R = B.root;
    st.speed = raw; st.mode = 'swim';
    st.walkSpeed += ((raw > 0.05 ? 1 : 0) - st.walkSpeed) * (1 - Math.exp(-dt * 6));
    st.walk += (0.6 + raw) * dt * 3.0;
    const y = this.y - 0.15 + 0.03 * Math.sin(st.walk * 0.9);
    F.position.set(this.x / s, y / s, this.z / s); F.rotation.set(0, this.heading, 0);
    if (F !== R) { R.position.set(this.x, y, this.z); R.rotation.set(0, this.heading, 0); R.scale.setScalar(s); }
    placeFigure(B.pb, 0, 0, 0);
    updateIdle(B.pb.idle, dt, st.walkSpeed < 0.3);
    swimPose(B.pb, st.walkSpeed, st.walk);
    this.swimN = (this.swimN || 0) + 1; // (the rig: frames posed swimming)
  }
}

class Boat {
  constructor(layer, { key, hull = 'aluminium', crew = [], packs = 1 } = {}) {
    this.layer = layer; this.key = key || `boat:${layer.seq++}`;
    this.hullColour = HULL_PALETTES[hull] ? hull : 'aluminium'; this.packs = packs;
    this.x = 0; this.y = 0; this.z = 0; this.heading = 0; this.v = 0; this.yawRate = 0; this.pitch = 0; this.roll = 0; this.bobY = null;
    this.mover = null; this.near = null; this.dist = Infinity; this.removed = false;
    this.root = new THREE.Group(); this.root.name = 'actor boat';
    this.stroke = { phase: 0, side: 1, count: 0, power: 0, prev: 0 };
    this.crew = [];
    crew.slice(0, 3).forEach((p, i) => this.seatCrew(p, SEAT_ORDER[i]));
    this.wakeAcc = 0;
    this.hidden = false; this.ext = null; // p2 C: hidden while carried over a trail; ext: driven from outside (drive())
    this.sim = null; this.rock = { a: 0, v: 0 }; this.px = NaN; this.pz = NaN; // r2: the hull's own physics near you; its rocking
  }
  // r2: a person's weight onto the gunwale or off it: the hull rocks (k rad/s of roll), and settles
  impulse(k) { this.rock.v += k; }
  // p2 C: placed from outside, a frame at a time: { x, z, heading (the bow's, as the player's), v (m/s as seen) }; the
  // heading eases to it as a canoe turns (snap: at once)
  // co-op: exact (a remote player, already smoothed from the wire): the heading as given, not eased; stroke: { phase,
  // side, power } the paddler's own, so the stroke is theirs and not this layer's guess from the speed
  // co-op round 2: level, the water's level under the hull as the paddler's own screen has it (a creek's step, the
  // season's water), else the world's here
  // r2: sim, the parties' canoes: (x, z, heading, v) is where their plan has the canoe now, aim a point ahead on its
  // way, cruise the leg's steady speed (m/s seen), hold at rest there (the bank, a stop afloat). Within PHYS_R of you the
  // hull paddles itself there with the player's own physics (simTick); beyond, it is placed there
  drive({ x, z, heading = this.heading, v = 0, snap = false, exact = false, stroke = null, level = null, sim = false, aim = null, dock = false, cruise = 0, hold = false }) {
    this.mover = null; this.hidden = false; this.rest = null;
    if (snap || !this.ext) { this.heading = heading; this.bobY = null; this.sim = null; if (sim) { this.x = x; this.z = z; } }
    // (r2 2 verify: the aim copied: the parties hand every canoe the same scratch point, so each had steered at the last
    // one's, the bow into the bank a canoe's length off her own slot and then slid sideways into it)
    this.ext = { x, z, heading, v, exact, stroke, level: Number.isFinite(level) ? level : null, sim, aim: aim ? { x: aim.x, z: aim.z } : null, dock, cruise, hold };
    if (!sim || !this.simOn) { this.x = x; this.z = z; }
    return this;
  }
  hide() { this.hidden = true; this.ext = null; this.v = 0; this.sim = null; this.simOn = false; return this; }
  seatCrew(p, seat) {
    p.leaveBoat(); p.mover = null; p.mode = 'crew'; p.boat = this; p.seat = seat; p.hullColour = null; p.pack = false;
    this.crew.push(p);
  }
  // (co-op round 2: y and q, a canoe set down on land as its owner's screen lays it: the pivot's height and its turn, pitched
  // on the slope and rolled across it; without them it floats at the water's level here)
  placeAt({ x, z, heading = this.heading, y = null, q = null }) {
    this.mover = null; this.x = x; this.z = z; this.heading = heading; this.v = 0;
    this.rest = Number.isFinite(y) && q && [q.x, q.y, q.z, q.w].every(Number.isFinite) ? { y, q: (this.rest && this.rest.q ? this.rest.q : new THREE.Quaternion()).set(q.x, q.y, q.z, q.w).normalize() } : null;
    this.settle(0); return this;
  }
  paddleAlong(path, mps = 1.1, { from = 0, onEnd = null, wait = 0 } = {}) {
    this.rest = null; this.mover = new PathMover(path, mps, { from, onEnd, wait, ahead: 7, accel: 0.25 });
    const m = this.mover; m.at(m.d, m.p); const h = m.step(0);
    this.x = m.p[0]; this.z = m.p[1]; if (h !== null) this.heading = h;
    this.settle(0); return this;
  }
  remove() { this.layer.drop(this); }
  tick(dt) {
    // (r2: the parties' canoes near you paddle themselves to where the plan has them)
    const simOn = !!(this.ext && this.ext.sim && !this.hidden && this.dist < (this.simOn ? PHYS_R[1] : PHYS_R[0]));
    // (handed back to the plan: the way she was off it eased out over a few seconds, never a jump)
    if (simOn !== !!this.simOn) { this.simOn = simOn; this.sim = null; this.goff = !simOn && this.ext ? { x: this.x - this.ext.x, z: this.z - this.ext.z, h: wrapPi(this.heading - this.ext.heading) } : null; }
    if (!simOn && this.goff && this.ext && !this.hidden) {
      const k = Math.exp(-Math.max(0, dt) * 0.6), G = this.goff; G.x *= k; G.z *= k; G.h *= k;
      this.x = this.ext.x + G.x; this.z = this.ext.z + G.z;
      if (Math.hypot(G.x, G.z) < 0.05) this.goff = null;
    }
    if (simOn) { this.simTick(dt); this.settle(dt); this.measure(dt); return; }
    if (this.ext) {
      // (p2 C) placed from outside: the heading eases round as a canoe turns
      const h0 = this.heading, e = wrapPi(this.ext.heading - this.heading);
      if (this.ext.exact) this.heading = wrapPi(this.ext.heading);
      else this.heading = wrapPi(this.heading + clamp(e * 1.5, -0.6, 0.6) * Math.max(0, dt));
      this.v = this.ext.v || 0;
      this.yawRate += ((dt > 0 ? wrapPi(this.heading - h0) / dt : 0) - this.yawRate) * ease(4, dt);
    } else if (this.mover) {
      const h = this.mover.step(dt);
      this.v = this.mover.v; this.x = this.mover.p[0]; this.z = this.mover.p[1];
      const h0 = this.heading;
      if (h !== null) { const e = wrapPi(h - this.heading); this.heading = wrapPi(this.heading + clamp(e * 1.5, -0.45, 0.45) * dt); }
      this.yawRate += ((dt > 0 ? wrapPi(this.heading - h0) / dt : 0) - this.yawRate) * ease(4, dt);
    } else { this.v = 0; this.yawRate = 0; }
    // the stroke: the crew's together, faster as the hull goes faster; a switch of sides every SWITCH_EVERY strokes
    const S = this.stroke, paddling = this.v > 0.08, given = this.ext && this.ext.stroke;
    if (given) { S.phase = given.phase; S.side = given.side; S.power = given.power; } // (co-op: the paddler's own)
    else {
      S.power += ((paddling ? 1 : 0) - S.power) * ease(paddling ? 3 : 1.5, dt);
      if (paddling || S.phase > 0.02) {
        const prev = S.phase;
        S.phase = (S.phase + dt * clamp(0.45 + 0.4 * this.v, 0.5, 1.1)) % 1;
        if (prev < 0.5 && S.phase >= 0.5 && (S.count + 1) % SWITCH_EVERY === 0) S.side *= -1;
        if (S.phase < prev) { S.count++; if (!paddling) S.phase = 0; }
      }
    }
    this.settle(dt);
    this.measure(dt);
  }
  // the speed it is seen to go (r2: from how far it went, not what it was told)
  measure(dt) {
    if (Number.isFinite(this.px) && dt > 0) { const d = Math.hypot(this.x - this.px, this.z - this.pz) / dt; this.vSeen = d < 40 ? (this.vSeen || 0) + (d - (this.vSeen || 0)) * ease(10, dt) : this.vSeen || 0; if (this.simOn) this.v = this.vSeen; }
    this.px = this.x; this.pz = this.z;
  }
  // r2: the hull's own physics (player.js updatePaddle's, pace.js PADDLE_PHYS): each stroke's thrust pulsed over its
  // first half against the drag, so she surges on the stroke and glides between; the bow brought round by the stern's
  // steering (the yaw rate eased toward what the strokes can turn her, so she swings, and keeps swinging a moment); the
  // time-lapse she is seen at built as the stroke steadies, as the player's is; the wind's push. An autopilot paddles
  // her as a player would: the bow at a point ahead on the plan's way (pure pursuit), the strokes harder when the plan
  // is ahead of her and easier when it is behind, never placed. At rest (the bank, a stop) she is held where she lies.
  simTick(dt) {
    const E = this.ext, S = this.stroke, P = PADDLE_PHYS;
    let m = this.sim;
    const cruiseSeen = Math.max(E.cruise || 0, E.v || 0), bt = clamp(cruiseSeen / LIFE.cruise, 1, 9);
    if (!m) { m = this.sim = { speed: 0, boost: 1, thr: 0, yawRate: 0, steer: 0 }; if (E.v > 0.3 && !E.hold) { m.boost = bt; m.speed = E.v / bt; S.power = 1; } this.heading = this.heading ?? E.heading; }
    if (!(dt > 0)) return;
    const gx = E.x - this.x, gz = E.z - this.z, gd = Math.hypot(gx, gz);
    if (gd > 150 || bt > 8.9) { this.x = E.x; this.z = E.z; this.heading = E.heading; m.speed = E.v / bt; m.boost = bt; m.yawRate = 0; this.yawRate = 0; return; } // (fallen far behind, or a time-lapse past paddling: placed)
    // (r2 2 verify: held only once by her place: well off it (left on a shore the plan's way passed, or come in short of
    // her slot), she paddles there; held, she had been eased there however far, once 78 m in three seconds over a point)
    const holding = (E.hold || (E.v || 0) < 0.05) && gd < 8, wayOff = !holding && E.hold;
    let thr = 0, yawT = 0;
    if (holding) {
      // held where she lies (a hand on the bank, a paddle's draw): eased into her place, turned to lie as the plan has her
      // (r2 2 verify: drawn in no faster than a paddle's draw takes her sideways, 0.7 m/s)
      const k = gd > 1e-6 ? Math.min(ease(0.9, dt), (0.7 * dt) / gd) : 0;
      this.x += gx * k; this.z += gz * k;
      yawT = clamp(wrapPi(E.heading - this.heading) * 1.2, -0.6, 0.6);
      m.speed *= Math.exp(-dt * 1.6);
    } else {
      // (the point ahead on the way; fallen well off the plan's place, or held off the bank, the plan's place itself: it is
      // always on open water)
      m.stuck = Math.max(0, (m.stuck || 0) - dt);
      m.toG = m.toG ? gd > 7 : gd > 14;
      const toG = m.toG || m.stuck > 0 || wayOff, ax = toG ? E.x : E.aim ? E.aim.x : E.x + Math.cos(E.heading) * 15, az = toG ? E.z : E.aim ? E.aim.z : E.z - Math.sin(E.heading) * 15;
      // (steered as a paddler does: on where the bow will be in a moment, so she is straightened before she points there)
      // (r2 2 verify: coming in to where she lies, the last metres: the bow brought round to lie as the plan has her and her
      // way checked (a back stroke), so she comes to rest by her place alongside the bank. Steered at that point to the end,
      // she had reached the bank bow on, half a turn off how she lies there, and then swung round on the spot with her crew)
      const da = Math.hypot(ax - this.x, az - this.z), wantP = Math.atan2(-(az - this.z), ax - this.x), dk = E.dock && !toG ? 1 - sstep(3, 9, da) : 0;
      const want = dk > 0 ? wantP + wrapPi(E.heading - wantP) * dk : wantP, e = wrapPi(want - this.heading);
      if (dk > 0) m.speed *= Math.exp(-dt * 1.4 * dk);
      m.steer += (clamp((e - 0.9 * m.yawRate) / 0.35, -1, 1) - m.steer) * ease(5, dt);
      yawT = m.steer * P.yaw * (0.55 + 0.45 * clamp(m.speed / 0.72, 0, 1));
      // the speed she wants: the plan's, and more while the plan is ahead of her bow (less when she is ahead of it); held
      // to over a stroke or two (m.vAvg), not fought within each stroke's surge
      const along = gx * Math.cos(this.heading) - gz * Math.sin(this.heading);
      const vWant = Math.max(0, (E.v || 0) + clamp(along * 0.3, -0.6 * (E.v || 0), 4)), lifeWant = vWant / bt;
      thr = clamp((lifeWant / LIFE.cruise) ** 2 + 1.6 * (lifeWant - (m.vAvg ?? m.speed)), 0, 1.5) * (1 - 0.75 * dk);
      if (Math.abs(e) > 2.2 && m.speed < 0.3) thr = Math.min(thr, 0.25); // (turning round on the spot first)
    }
    m.thr = thr; m.vAvg = (m.vAvg ?? m.speed) + (m.speed - (m.vAvg ?? m.speed)) * ease(1.3, dt);
    m.yawRate += (yawT - m.yawRate) * ease(3.5, dt);
    this.heading = wrapPi(this.heading + m.yawRate * dt);
    // the strokes: life's cadence, a little quicker hard on; the crew change sides every SWITCH_EVERY
    const paddling = thr > 0.06, rate = P.strokeRate * CANOE.stroke * (0.85 + 0.2 * Math.min(thr, 1.3));
    const phase0 = S.phase, prate = paddling || S.phase > 0.02 ? rate : 0;
    if (paddling || S.phase > 0.02) {
      const prev = S.phase;
      S.phase = (S.phase + dt * rate) % 1;
      if (prev < 0.5 && S.phase >= 0.5 && (S.count + 1) % SWITCH_EVERY === 0) S.side *= -1;
      if (S.phase < prev) { S.count++; if (!paddling) S.phase = 0; }
    }
    S.power += ((paddling ? Math.min(1, 0.45 + thr) : 0) - S.power) * ease(6, dt);
    // the thrust pulses and the drag, in steps of no more than 1/40 s (player.js)
    const thrust = P.accel * thr, n = Math.max(1, Math.ceil(dt * 40)), h = dt / n;
    for (let k = 0; k < n; k++) {
      const ph = (phase0 + (k + 0.5) * h * prate) % 1;
      m.speed += thrust * (paddling && ph < 0.5 ? Math.sin((ph / 0.5) * Math.PI) : 0) * h;
      m.speed -= (m.speed * Math.abs(m.speed) * P.drag + m.speed * P.lin) * h;
    }
    // the time-lapse she is seen at (player.js's boost): built as the stroke steadies, eased off in a hard turn and at rest
    const kb = holding ? 0 : sstep(0.35, 0.85, m.speed / LIFE.cruise) * (1 - 0.85 * sstep(0.35, 0.9, Math.abs(m.yawRate) / P.yaw));
    const bw = 1 + (bt - 1) * kb;
    m.boost += (bw - m.boost) * ease(bw > m.boost ? 1.1 : 3.5, dt);
    const fx = Math.cos(this.heading), fz = -Math.sin(this.heading), vb = m.speed * m.boost;
    let nx = this.x + fx * vb * dt, nz = this.z + fz * vb * dt;
    // (r2 verify: fallen behind the plan, after a stop or the push-off, as the plan's time-lapsed way ran on ahead of a
    // stroke still building: she is brought up along her own way a little more each second the further back she is, so
    // she trails it by twenty-odd metres at worst. She had been snapped onto it 60 m ahead, 130 m from you, in view)
    if (!holding) { const al = gx * fx + gz * fz; if (al > 12) { const k = 1 - Math.exp(-dt * 0.02 * (al - 12)), d = Math.min(al * k, Math.max(4, 0.8 * (E.v || 0)) * dt); nx += fx * d; nz += fz * d; } } // (never a zip: at most 0.8 of the plan's speed more)
    // the wind: pushed downwind, the bow off it (time-lapsed with the hull, as the player's)
    const Wd = this.layer.wind;
    if (Wd && Wd.dir) {
      const U = Wd.gustSpeed ?? Wd.speed ?? 0, d = 0.022 * U * dt * m.boost;
      nx += Wd.dir.x * d; nz += Wd.dir.z * d;
      this.heading += Math.sin(wrapPi(Math.atan2(-Wd.dir.z, Wd.dir.x) - this.heading)) * 0.004 * U * dt;
    }
    // (never up the bank: a step that would take her within a metre of the shore is not taken, and she loses way: her
    // steering brings her round to where the plan has her, out on the water)
    const w = this.layer.world;
    if (!holding && w && w.shoreAt && w.shoreAt(nx, nz) > -1.0 && w.shoreAt(nx, nz) > w.shoreAt(this.x, this.z)) {
      // (r2 2 verify: glancing off it: the step's part along the shore kept, the part into it lost, as a hull scrapes along a
      // bank; she had stopped dead there, held against it while the plan ran on, then been thrown after it. Only if that
      // too would take her in does she lose all way)
      const s0 = w.shoreAt(this.x, this.z), gxs = w.shoreAt(this.x + 1, this.z) - w.shoreAt(this.x - 1, this.z), gzs = w.shoreAt(this.x, this.z + 1) - w.shoreAt(this.x, this.z - 1), gl = Math.hypot(gxs, gzs);
      let ok = false;
      if (gl > 1e-4) {
        const ux = gxs / gl, uz = gzs / gl, sx = nx - this.x, sz = nz - this.z, into = sx * ux + sz * uz, tx = this.x + sx - ux * Math.max(0, into) - ux * 0.02, tz = this.z + sz - uz * Math.max(0, into) - uz * 0.02;
        const s1 = w.shoreAt(tx, tz);
        if (!(s1 > -1.0 && s1 > s0)) { nx = tx; nz = tz; ok = true; m.speed *= Math.exp(-dt * 1.2); }
      }
      if (!ok) { nx = this.x; nz = this.z; m.speed *= Math.exp(-dt * 3); }
      m.stuck = 1.5;
    }
    this.x = nx; this.z = nz;
    this.yawRate = m.yawRate;
    this.boost = m.boost;
  }
  // on the water: the level, the swell under the hull (three points along the keel), the roll of the strokes
  settle(dt) {
    if (this.rest) { this.y = this.rest.y; this.bobY = null; this.pitch = 0; this.roll = 0; return; } // (round 2: set down on land as given)
    const L = this.layer, f = { x: Math.cos(this.heading), z: -Math.sin(this.heading) };
    // (p2 C: the level looked up again only after a few metres moved (a search of the cells round it); the swell only
    // for a hull drawn whole: a far hull rides the level)
    const lc = this.lvl;
    if (!lc || Math.abs(lc.x - this.x) + Math.abs(lc.z - this.z) > 4) this.lvl = { x: this.x, z: this.z, v: L.levelAt(this.x, this.z) };
    const given = this.ext && this.ext.level, level = Number.isFinite(given) ? given : this.lvl.v, full = !!this.near || this.dist < 260, w = (a) => (full ? L.waveAt(this.x + f.x * a, this.z + f.z * a) : 0);
    const hb = w(2), hs = w(-2), hm = w(0);
    let y = level + FLOAT_OFFSET + (hb + hs + hm) / 3, pitch = Math.atan2(hb - hs, 4) * 0.6 + this.v * 0.01;
    // r2 2: a hull by the bank rests on the ground under her where it rises over her keel: pulled in bow first, the bow up
    // the bank and the stern afloat (she had lain level with the bank's ground over her waterline, 0.4 to 1 m at the bow)
    let nb = -Infinity, ns = -Infinity, nm = -Infinity;
    if (full && this.ext && this.ext.sim && L.ground && L.world && L.world.shoreAt && L.world.shoreAt(this.x, this.z) > -7) { // (the parties' own: a friend's canoe lies as their screen has it)
      const need = (a) => L.ground(this.x + f.x * a, this.z + f.z * a) - keelAt(a / (HULL.L / 2)) + 0.01; // (the root's height that keeps her keel there over it)
      nb = need(KEEL_A); ns = need(-KEEL_A); nm = need(0);
      if (Math.max(nb, ns, nm) > y) {
        const yb = Math.max(y, nb), ys = Math.max(y, ns), sl = clamp((yb - ys) / (2 * KEEL_A), -0.35, 0.35);
        // (r2 2 verify: each end held over its own ground at the slope she is turned to: a bank steeper than the 0.35 she may
        // take had left the bow's keel in it (0.15 m), as the ends' middle height alone does once the slope is clamped)
        const sn = sl / Math.hypot(1, sl);
        y = Math.max(yb - sn * KEEL_A, ys + sn * KEEL_A, nm); pitch = -Math.atan(sl); // (placeRoot turns by -pitch: the bow up for a slope up to it)
        this.beached = sl;
      } else this.beached = 0;
    }
    // (r2: and the rock of someone stepping in or out, a damped spring)
    const rk = this.rock; if (dt > 0) { rk.v += (-30 * rk.a - 3.2 * rk.v) * dt; rk.a += rk.v * dt; rk.a = clamp(rk.a, -0.2, 0.2); }
    const roll = this.yawRate * 0.1 + 0.012 * this.stroke.power * Math.sin(this.stroke.phase * Math.PI * 2) + rk.a;
    if (this.bobY === null || !(dt > 0) || !Number.isFinite(this.bobY)) { this.bobY = y; this.pitch = pitch; this.roll = roll; }
    else { const k = ease(5, dt); this.bobY += (y - this.bobY) * k; this.pitch += (pitch - this.pitch) * k; this.roll += (roll - this.roll) * k + (rk.a - this.rockWas || 0); }
    // (r2 2 verify: eased, she had lagged the bank she runs up or swings over (her bow 0.3 m into it coming in, 0.7 m the
    // frame a finer ground came in under her): never lower than keeps her keel on the ground, at the pitch she has)
    if (nb > -Infinity) { const sp = KEEL_A * Math.sin(this.pitch), req = Math.max(nb + sp, ns - sp, nm); if (this.bobY < req) this.bobY = req; }
    this.rockWas = rk.a;
    this.y = Number.isFinite(this.bobY) ? this.bobY : level + FLOAT_OFFSET;
  }
  placeRoot() {
    const R = this.root;
    R.position.set(this.x, this.y, this.z);
    if (this.rest) { R.quaternion.copy(this.rest.q); R.updateMatrix(); return; } // (round 2: set down as its owner's screen lays it)
    R.rotation.set(0, this.heading, 0); R.rotateZ(-this.pitch); R.rotateX(this.roll);
    // co-op phase 3: a friend's capsized canoe, upside down and low in the water beside them (canoe.js poseSwim's hull)
    if (this.over) { R.position.y -= FLOAT_OFFSET + 0.25; R.rotateX(Math.PI); }
    // m: begin (a swamped loose hull, boats.js: low in the water with a list; unset on every other boat)
    if (this.sink) R.position.y -= this.sink;
    if (this.list) R.rotateX(this.list);
    // m: end
    R.updateMatrix();
  }
  // the crew's pose (each drawn one): kneeling at their seats, the stroke from poses.js on the boat's phase, the stern
  // on one side and the bow the other, the stern steering (the J flattens into a pry as it turns)
  poseCrew(dt) {
    const S = this.stroke;
    for (const p of this.crew) {
      const B = p.bind; if (!B || B.kind !== 'crew') continue;
      const st = p.state, stern = p.seat === 'stern', bow = p.seat === 'bow';
      // (p2 C: a third in the middle paddles on the stern's side, a beat behind)
      st.mode = 'paddle'; st.stroke = bow || stern ? S.phase : (S.phase + 0.92) % 1; st.side = bow ? -S.side : S.side; st.power = S.power; st.drive = this.v > 0.08 ? 1 : 0;
      st.turn = stern ? clamp(this.yawRate * 3, -1, 1) : 0; st.hustle = false; st.fishing = (p.anim && p.anim.fz) || null; st.speed = this.v; // (co-op phase 3: a friend's rod up afloat)
      const f = B.pb.paddler; f.scale.setScalar(1);
      placeFigure(B.pb, seatX(p.seat), 0, 0);
      B.stroke.pose(dt, B.paddle);
      fadeStep(B.body.fig, p.fadeSnap, dt); // (r2: from the step in over the gunwale, eased into the kneel)
      // (p2 C: a kid kneels smaller, the paddle with them: the pose made full size, then figure and paddle shrunk about
      // the seat, so the hands keep the grip)
      const k = clamp((p.look && p.look.wear && p.look.wear.scale) || 1, 0.6, 1);
      if (k < 0.97) {
        f.scale.setScalar(k); f.updateMatrix();
        if (B.paddle) { const P = B.paddle.position; P.x = f.position.x + (P.x - f.position.x) * k; P.y = f.position.y + (P.y - f.position.y) * k; P.z = f.position.z + (P.z - f.position.z) * k; B.paddle.scale.setScalar(k); }
      } else if (B.paddle && B.paddle.scale.x !== 1) B.paddle.scale.setScalar(1);
    }
  }
  // a small wake: flecks shed along the hull's sides as the player's, fewer
  wake(dt, ripples, near) {
    if (!ripples || !near || this.v < 0.3) return;
    const f = { x: Math.cos(this.heading), z: -Math.sin(this.heading) }, r = { x: -f.z, z: f.x }, sp = this.v;
    this.wakeAcc += dt * (2.5 + 6 * Math.min(1, sp / 2));
    const level = this.y - FLOAT_OFFSET;
    while (this.wakeAcc >= 1) {
      this.wakeAcc -= 1;
      let t = Math.random() * 2 - 1; t = Math.sign(t) * Math.pow(Math.abs(t), 0.3);
      const side = Math.random() < 0.5 ? -1 : 1, hw = 0.42 * Math.pow(1 - Math.pow(Math.abs(t), 4), 0.6) + 0.1, along = t * 2.5;
      const px = this.x + f.x * along + r.x * side * hw, pz = this.z + f.z * along + r.z * side * hw;
      const out = 0.2 + Math.random() * 0.3, back = (0.05 + Math.random() * 0.2) * sp;
      ripples.spawn(3, px, level + 0.03, pz, 0.03 + Math.random() * 0.04, 0.07 + Math.random() * 0.08, 1.0 + Math.random() * 1.2, r.x * side * out - f.x * back, 0, r.z * side * out - f.z * back);
    }
  }
}

// A portage's tread as drawn (props.js buildTrail: the bake's tread, or its points with the corners rounded, every 1.6 m),
// for walkAlong and carryAlong: the walker keeps to the drawn tread, which is clear by construction (placement.js TRAIL)
function rounded(pts) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], [cx, cz] = pts[i + 1];
    const l1 = Math.hypot(bx - ax, bz - az), l2 = Math.hypot(cx - bx, cz - bz), r = Math.min(2, l1 / 3, l2 / 3);
    const p0 = [bx + ((ax - bx) / l1) * r, bz + ((az - bz) / l1) * r], p2 = [bx + ((cx - bx) / l2) * r, bz + ((cz - bz) / l2) * r];
    for (let k = 0; k <= 4; k++) { const t = k / 4, u = 1 - t; out.push([u * u * p0[0] + 2 * u * t * bx + t * t * p2[0], u * u * p0[1] + 2 * u * t * bz + t * t * p2[1]]); }
  }
  out.push(pts[pts.length - 1]);
  return out;
}
export function trailOf(portage) {
  if (!portage || !portage.pts) return [];
  return toPts(portage.trailPts || (portage.trailPts = resample(rounded(portage.pts), 1.6)));
}

// --- the layer -----------------------------------------------------------------------------------------------------
export class Actors {
  constructor({ scene, ground = null, world = null, water = null, ripples = null, material, lidMaterial = null, pool = null, reflectLayer = null } = {}) {
    this.scene = scene; this.world = world; this.water = water; this.ripples = ripples; this.material = material;
    this.ground = ground || ((x, z) => (world && world.tiles ? world.tiles.groundAt(x, z) : 0));
    this.lidMaterial = lidMaterial || new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
    this.reflectLayer = reflectLayer;
    this.pool = pool || new OwnPool(material);
    this.group = new THREE.Group(); this.group.name = 'actors';
    scene.add(this.group);
    this.people = []; this.boats = []; this.seq = 1;
    this.hulls = []; this._hullGeo = {};
    for (const k of Object.keys(HULL_PALETTES)) this.hullGeo(k); // built once each, at load (about 10 ms a colour), not as a party comes near
    this.lidGeo = buildLidGeometry();
    this.packGeo = [buildPackGeometry('gear'), buildPackGeometry('food')];
    this.paddleGeo = paddleMesher().geometry();
    this.far = null; // built with the first boat
    this.origin = new THREE.Vector3();
    this.last = { ms: 0, figures: 0, near: 0, far: 0, people: 0, boats: 0 };
    this.cost = { ms: 0, n: 0, max: 0 };
  }
  // a hull geometry of a colour, built once (buildHullGeometry with the palette; about 10 ms) and shared
  hullGeo(colour) { return this._hullGeo[colour] || (this._hullGeo[colour] = buildHullGeometry(HULL_PALETTES[colour] || HULL_PALETTES.aluminium)); }
  reflect(o, on) { if (this.reflectLayer == null) return; o.traverse((c) => { if (on) c.layers.enable(this.reflectLayer); else c.layers.disable(this.reflectLayer); }); }
  levelAt(x, z) { const w = this.world; return w && w.levelAt ? w.levelAt(x, z) : 0; }
  waveAt(x, z) { const w = this.water; return w && w.waveAt ? w.waveAt(x, z) : 0; }

  person(opts = {}) { const p = new Person(this, opts); this.people.push(p); return p; }
  boat(opts = {}) {
    if (!this.far) this.far = new FarHulls(this);
    const b = new Boat(this, opts); this.boats.push(b); return b; // (its root joins the graph while it is drawn whole)
  }
  drop(a) {
    a.removed = true;
    if (a instanceof Boat) {
      for (const p of a.crew.slice()) p.remove();
      this.freeHull(a); a.root.removeFromParent();
      this.boats = this.boats.filter((b) => b !== a);
    } else {
      this.unbind(a); this.freeHull(a); a.leaveBoat();
      this.people = this.people.filter((p) => p !== a);
    }
  }
  clear() { for (const b of this.boats.slice()) b.remove(); for (const p of this.people.slice()) p.remove(); }

  // a figure for a person: a body from the pool, its pose body in the frame it stands in (its own root on foot; the
  // boat's frame in a boat), a paddle in a boat, a pack on the back
  bindFigure(p) {
    const body = this.pool.take(p.look);
    if (!body) return false;
    const crew = p.mode === 'crew' && p.boat;
    const s = crew || p.mode === 'carry' ? 1 : (body.group.scale.x || 1);
    body.group.scale.setScalar(1);
    body.group.visible = true;
    let root, frame;
    if (crew) { root = p.boat.root; frame = root; }
    else {
      root = new THREE.Group(); root.name = 'actor'; this.group.add(root);
      frame = s === 1 ? root : new THREE.Object3D(); // a scaled figure is posed in a world scaled to it (a kid's steps)
    }
    root.add(body.group);
    p.state = newState({ mode: crew ? 'paddle' : p.mode === 'carry' ? 'carry' : 'walk' });
    // (round 2: the person's own ground, a friend's rock or deck under their feet)
    const ground = s === 1 ? (x, z) => p.groundAt(x, z) : (x, z) => p.groundAt(x * s, z * s) / s;
    const pb = makeBody(body.fig, frame, p.state, { ground, life: p.lifeOn && !crew ? makeLife(hashStr(p.key)) : null });
    const B = { body, pb, root, frame, s, kind: crew ? 'crew' : 'foot', gait: null, stroke: null, paddle: null, packMesh: null, moves: null };
    if (crew) {
      B.stroke = makeStroke(pb, { seatX: seatX(p.seat) });
      B.paddle = new THREE.Mesh(this.paddleGeo, this.material); B.paddle.castShadow = true;
      root.add(B.paddle);
      this.reflect(body.group, true); this.reflect(B.paddle, true);
    } else {
      B.gait = makeGait(pb);
      B.moves = makeMoves(pb, B.gait);
      this.reflect(body.group, false);
    }
    p.bind = B;
    if (p.pack && !crew) this.packOn(p, true);
    return true;
  }
  // a Duluth pack on the back, as the player's rides (canoe.js seatPacks), or taken off
  packOn(p, on) {
    const B = p.bind; if (!B) return;
    if (!on) { if (B.packMesh) { B.packMesh.removeFromParent(); B.packMesh = null; } return; }
    if (B.packMesh) return;
    const P = PACKS.gear, m = new THREE.Mesh(this.packGeo[0], this.material);
    m.castShadow = true; m.receiveShadow = true;
    m.quaternion.copy(BACK_Q); m.position.set(-0.135 - P.D * 0.36, 0.1 - P.H / 2, 0);
    B.body.fig.bones.chest.add(m); B.packMesh = m;
  }
  unbind(p) {
    const B = p.bind; if (!B) return;
    if (B.packMesh) B.packMesh.removeFromParent();
    if (B.paddle) B.paddle.removeFromParent();
    if (p.hull && p.hull.pivot.parent === B.root) p.hull.pivot.removeFromParent();
    this.reflect(B.body.group, false);
    B.body.group.visible = false;
    B.body.group.position.set(0, 0, 0); B.body.group.rotation.set(0, 0, 0);
    B.body.group.removeFromParent(); // (out of the graph until it is drawn again: r186 walks hidden objects every frame)
    this.pool.give(B.body);
    if (B.kind === 'foot') B.root.removeFromParent();
    p.bind = null;
  }
  // a near hull for a boat or a carrier
  takeHull(a) {
    let h = this.hulls.find((x) => !x.owner);
    if (!h && this.hulls.length < NEAR_HULLS) { h = new NearHull(this); this.hulls.push(h); }
    if (!h) return false;
    h.owner = a; a.near = h;
    if (a instanceof Boat) { h.pivot.position.set(0, HULL_PIVOT, 0); h.pivot.rotation.set(0, 0, 0); a.root.add(h.pivot); h.packsShown = a.crew.some((c) => c.seat === 'mid') ? Math.min(1, a.packs) : a.packs; h.dress(this, a.hullColour, h.packsShown, false); this.reflect(h.pivot, true); }
    else { a.hull = h; h.packsShown = -1; h.dress(this, a.hullColour, 0, true); this.reflect(h.pivot, false); }
    h.pivot.visible = true;
    return true;
  }
  freeHull(a) {
    const h = a.near || a.hull; if (!h) return;
    h.owner = null; h.pivot.removeFromParent();
    a.near = null; if (a instanceof Person) a.hull = null;
  }

  // per frame: the movers, then who is drawn (hulls, then figures, nearest first), then their poses; the far hulls
  // (fx, fz): the way the view looks, when given: what is behind it counts as three times as far when the budgets choose
  update(dt, vx, vz, fx = 0, fz = 0) {
    const t0 = performance.now();
    if (!(dt >= 0)) dt = 0;
    if (this.pool.tick) this.pool.tick();
    // (r2 2 verify: how far each is before they move: a hull shown again (set down off a carry, out from the camp) had
    // ticked its first frame on the distance of where it last was, kilometres off, so not lying on the bank: 0.4 m of it
    // through the ground that frame)
    for (const b of this.boats) b.dist = Math.hypot(b.x - vx, b.z - vz);
    for (const b of this.boats) b.tick(dt);
    for (const p of this.people) p.tick(dt);
    const fl = Math.hypot(fx, fz), pri = (x, z, d) => (fl > 0 && (x - vx) * fx + (z - vz) * fz < -0.2 * d * fl ? 3 * d : d);
    for (const b of this.boats) { b.dist = Math.hypot(b.x - vx, b.z - vz); b.pri = pri(b.x, b.z, b.dist); }
    for (const p of this.people) { p.dist = p.boat ? p.boat.dist : Math.hypot(p.x - vx, p.z - vz); p.pri = p.boat ? p.boat.pri : pri(p.x, p.z, p.dist); }
    // the near hulls: boats within 250 m and carriers within a figure's reach, nearest first, six at most
    const hullWant = [];
    for (const b of this.boats) if (!b.hidden && b.dist < (b.near ? NEAR_R[1] : NEAR_R[0])) hullWant.push(b);
    for (const p of this.people) if (p.mode === 'carry' && !p.hidden && p.dist < (p.hull ? FIG_R[1] : FIG_R[0])) hullWant.push(p);
    hullWant.sort((a, b) => a.pri - b.pri);
    const keepH = new Set(hullWant.slice(0, NEAR_HULLS));
    for (const a of [...this.boats, ...this.people]) if ((a.near || a.hull) && !keepH.has(a)) this.freeHull(a);
    for (const a of keepH) if (!(a.near || a.hull)) this.takeHull(a);
    // the figures: within 60 m (kept to 66), a boat's crew only with its hull drawn, nearest first, eight at most
    // (a boat's crew all together or none, so no hull goes by with half its crew)
    const units = [];
    for (const p of this.people) if (!p.boat && !p.hidden && p.dist < (p.bind ? FIG_R[1] : FIG_R[0])) units.push({ pri: p.pri, ps: [p] }); // (r2 2: hidden: the camp has them)
    for (const b of this.boats) if (b.near && !b.hidden && b.crew.length && b.dist < (b.crew.some((c) => c.bind) ? FIG_R[1] : FIG_R[0])) units.push({ pri: b.pri, ps: b.crew });
    units.sort((a, b) => a.pri - b.pri);
    // (p2 C: as many as the pool has free besides those already drawn: a shared pool, npcs.js's eight, lends what the
    // store's people and the parties' camps leave; a unit that cannot be drawn whole is not drawn at all)
    const cap = Math.min(FIGS, typeof this.pool.free === 'function' ? this.people.filter((p) => p.bind).length + this.pool.free() : FIGS);
    const figWant = [];
    for (const u of units) if (figWant.length + u.ps.length <= cap) figWant.push(...u.ps);
    const keepF = new Set(figWant);
    for (const p of this.people) {
      if (p.bind && (!keepF.has(p) || (p.bind.kind === 'crew') !== (p.mode === 'crew' && !!p.boat) || (p.bind.kind === 'crew' && p.bind.root !== (p.boat && p.boat.root)))) {
        // (r2: into the hull or out of it in view: the pose it had kept, to ease the new one from)
        const swap = keepF.has(p) && (p.bind.kind === 'crew') !== (p.mode === 'crew' && !!p.boat);
        p.fadeSnap = swap ? poseSnap(p.bind.body.fig, p.fadeSnap) : null;
        if (p.fadeSnap) p.fadeSnap.dur = 0.5;
        this.unbind(p);
      }
    }
    for (const u of units) {
      if (!keepF.has(u.ps[0])) continue;
      for (const p of u.ps) if (!p.bind) this.bindFigure(p);
      if (u.ps.length > 1 && !u.ps.every((p) => p.bind)) for (const p of u.ps) if (p.bind) this.unbind(p);
    }
    // the poses
    for (const b of this.boats) {
      if (b.near) {
        if (!b.root.parent) this.group.add(b.root);
        // (p2 C: one pack in the hull with someone kneeling in the middle, two without)
        const n = b.crew.some((c) => c.seat === 'mid') ? Math.min(1, b.packs) : b.packs;
        if (b.near.packsShown !== n) { b.near.packsShown = n; b.near.dress(this, b.hullColour, n, false); }
        b.placeRoot(); b.poseCrew(dt);
      } else if (b.root.parent) b.root.removeFromParent();
      b.wake(dt, this.ripples, b.dist < WAKE_R && !!b.near);
    }
    // r4 body: the life jacket worn in a boat and swimming (as the player's: canoe.js), off ashore and over a portage
    for (const p of this.people) if (p.bind) p.bind.body.fig.setPfd(!p.noPfd && (p.mode === 'crew' || p.mode === 'swim')); // (round 4 join: noPfd, a co-op friend before their loan: coop.js)
    for (const p of this.people) {
      if (!p.bind) continue; // (a carrier's hull joins the graph on its shoulders, in the carry pose)
      if (p.bind.kind === 'foot' && !!p.bind.packMesh !== !!p.pack) this.packOn(p, p.pack); // (p2 C: a pack taken up or set down)
      p.pose(dt);
    }
    // (co-op round 2: what rides on a posed figure, placed from the pose of this frame: a friend's things in hand, the line)
    for (const p of this.people) if (p.onPosed) { try { p.onPosed(p, dt); } catch (e) { if (!p.onPosedWarned) { p.onPosedWarned = true; console.warn('actor onPosed', e); } } }
    // the far hulls: boats past the near ones, to 1.2 km
    if (this.far) {
      this.origin.set(Math.round(vx / 64) * 64, 0, Math.round(vz / 64) * 64);
      const far = this.boats.filter((b) => !b.near && !b.hidden && b.dist < FAR_R).sort((a, b) => a.dist - b.dist);
      this.far.write(far, this.origin);
    }
    const ms = performance.now() - t0;
    this.last = { ms, figures: this.people.filter((p) => p.bind).length, near: this.hulls.filter((h) => h.owner).length, far: this.far ? this.far.count : 0, people: this.people.length, boats: this.boats.length };
    this.cost.ms += ms; this.cost.n++; this.cost.max = Math.max(this.cost.max, ms);
  }
  trailOf(p) { return trailOf(typeof p === 'number' ? this.world && this.world.portages[p] : p); }
  stats() { const c = this.cost; return { ...this.last, mean: c.n ? +(c.ms / c.n).toFixed(4) : 0, max: +c.max.toFixed(3), frames: c.n }; }
  resetCost() { this.cost = { ms: 0, n: 0, max: 0 }; }

  // --- test only: two canoes crossing Lake One, and a party of four carrying over the Lake One - Kawishiwi River
  // portage (two with the canoes overhead, two with packs), so the layer can be seen before the parties drive it
  demo({ seed = 1 } = {}) {
    for (const a of [...this.boats, ...this.people]) if (a.key.startsWith('demo:')) a.remove();
    const w = this.world;
    if (!w) return { why: 'no world' };
    const out = {};
    // the crossings: straight lines over open water (8 m off any shore all the way) in Lake One's main basin, the second
    // within 250 m of the first and paddled the other way, so both are in one view
    const ep = (w.entryPoints || []).find((e) => e.name === 'Lake One') || { x: -19615, z: 16805, lake: 78 };
    const lake = (w.lakes || []).find((l) => l && l.id === ep.lake);
    const cx = lake ? lake.cx : ep.x, cz = lake ? lake.cz : ep.z + 1600;
    const open = (x, z) => w.inBounds(x, z, 40) && w.isReady(x, z) && w.shoreAt(x, z) < -8;
    const clearLine = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(L / 8); for (let i = 0; i <= n; i++) if (!open(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n)) return false; return true; };
    const lines = [], r = mulberry32(seed * 977 + 1);
    for (let k = 0; k < 2000 && lines.length < 2; k++) {
      const ax = cx + (r() * 2 - 1) * 1300, az = cz + (r() * 2 - 1) * 1300, ang = r() * Math.PI * 2, L = 350 + r() * 350;
      const a = [ax, az], b = [ax + Math.cos(ang) * L, az + Math.sin(ang) * L], mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      if (lines.length) { const m0 = lines[0].mid; if (Math.hypot(mid[0] - m0[0], mid[1] - m0[1]) > 250) continue; }
      if (!open(a[0], a[1]) || !clearLine(a, b)) continue;
      lines.push({ path: lines.length ? [b, a] : [a, b], mid });
    }
    out.boats = lines.map(({ path }, i) => {
      const crew = [this.person({ key: `demo:paddler:${i}:0`, look: tripperLook(seed * 31 + i * 2) }), this.person({ key: `demo:paddler:${i}:1`, look: tripperLook(seed * 31 + i * 2 + 1) })];
      const b = this.boat({ key: `demo:boat:${i}`, hull: i ? 'kevlar' : 'aluminium', crew, packs: 2 });
      const go = (back) => b.paddleAlong(back ? path.slice().reverse() : path, 1.1, { wait: back ? 8 : 0, onEnd: () => go(!back) });
      go(false);
      return { key: b.key, from: path[0].map(Math.round), to: path[1].map(Math.round), m: Math.round(Math.hypot(path[1][0] - path[0][0], path[1][1] - path[0][1])) };
    });
    // the carry: from the Lake One end; the canoes first, the packs a little behind
    const q = w.portagesPublic().find((t) => /^Lake One\s*[–-]\s*Kawishiwi River$/.test(t.name || ''));
    if (q) {
      let pts = trailOf(q);
      const l1 = q.launch.find((l) => /lake one/i.test(w.lakeName ? w.lakeName(l.lake) || '' : '')) || q.launch[0];
      if (Math.hypot(pts[0][0] - l1.x, pts[0][1] - l1.z) > Math.hypot(pts[pts.length - 1][0] - l1.x, pts[pts.length - 1][1] - l1.z)) pts = pts.reverse();
      // a gap of 6 s (6.6 m: a hull's length and a step) between them; at an end each waits for the rest and the last in
      // goes back first, so the order holds both ways and nobody passes on the tread
      const kinds = [{ hull: 'aluminium' }, { hull: 'kevlar' }, { pack: true }, { pack: true }], GAP = 6, n = kinds.length;
      const party = kinds.map((o, i) => {
        const p = this.person({ key: `demo:portage:${i}`, look: tripperLook(seed * 53 + i) });
        const go = (back, wait) => {
          const P = back ? pts.slice().reverse() : pts, onEnd = () => go(!back, 2 + 2 * GAP * (back ? i : n - 1 - i));
          if (o.hull) p.carryAlong(P, 1.1, { hull: o.hull, wait, onEnd }); else p.walkAlong(P, 1.1, { pack: o.pack, wait, onEnd });
        };
        go(false, i * GAP);
        return p.key;
      });
      out.portage = { name: q.name, m: Math.round(new PathMover(pts, 1).L), from: pts[0].map(Math.round), to: pts[pts.length - 1].map(Math.round), party };
    }
    return out;
  }
}
