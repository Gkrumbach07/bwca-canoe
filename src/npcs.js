// People in the outfitters (hubs phase 3, stream C): the keeper behind every counter, and the season's visitors.
//
// The owner: "different characters might show up in there and you can talk to them, different NPCs that might be going
// on trips. So it's kind of like this community area"; "the people are kind of for information, and sometimes they will
// have a single task that you can do for them".
//
// Who is there. Every store (props.js storeLayout) has its keeper standing behind the counter at L.keeper, leaning on
// it, the head turning to look at you while you are in the store. Each week a store has nought to two visitors, picked by
// a hash of the entry point and the week from twelve kinds, each in their months and their hours of the day: a guide, a
// wilderness ranger, a photographer, a family (a parent and a child), an old-timer, the portage crew, a birder, the café
// cook, the mail carrier, two trippers, a fishing guide and a kid with a bucket of leeches. They stand by the stove, at
// the lure wall, reading the board, in the aisle or at the end of the counter; they sit in the chair by the stove or on
// the porch bench, or stand at the porch rail looking at the lake (a store with a stoop and no porch keeps them inside).
// Who is in a store is settled as you come near it and holds while you are there, so nobody comes or goes in front of you.
//
// Talking (the owner's 2026-10-24 feedback, stream F: everything people say goes through dialogue.js). As you walk by,
// people make passing remarks, shown by their heads with their names: a visitor as you come near or a moment after you
// come into the room, a hook when they have something to ask, two trippers or a parent and a child between themselves,
// the keeper's hello as you come in and goodbye as you go (outfitter.js asks keeperSays), and now and then a word from
// behind the counter while you browse. A store is one room: its people's remarks queue there, one at a time.
// E within two metres of someone you face opens a conversation, Witcher style: a visitor's tree is their greeting, then
// ask about the area (their hints, in turn), ask about them (lore), their task (asked, then taken on or not; how it is
// going; handed over and paid) and goodbye. The keeper's is the news (keeperLine's talk: the keeper's own lines, the
// season's, and their insider hints at standing 2), the place, the counter (its services) and goodbye; at the counter E
// is still the counter and Q opens the keeper's conversation; the first word of the day with a keeper raises your
// standing there a little. A visitor's hint names something real near by: a lake and its fish, a campsite, a portage
// and how the trail is, the weather the forecast is bringing, a moose in a bay, the route they paddle tomorrow. A hint
// that means a lake's fish, a moose's bay or a long carry is pencilled on the map as the keepers' hints are
// (outfitter.toldHints, which this module extends). Their one task, if they have one: fetch a thing from another
// outfitter (the fetch kind, also on the boards, by water only there), take a letter or a thing to another outfitter or
// ashore at a campsite (the npc kind), find a thing lost at a campsite (the board's own item kind, or the npc kind where
// that finds nothing), or a photo for the photographer (stream B's photo kind when it is in the build; a fetch until
// then). Water first; an errand by the road pays both rides on top. It pays money (sometimes a lure or a dozen leeches on
// top), is listed at the counter (never pinned on the board) and in the journal, and is handed over in their
// conversation or at the counter of the outfitter they were at; once it is paid they thank you. Who you talked to, what
// you asked them and what they gave you is saved under `bwca-canoe:people`, cleared with a new season.
//
// The figures. A pool of eight figures (round A-F: three before the parties' camps) on the paddler's own model and
// material (figure.js buildFigure with the paddler's material, so no new shader program is added and no light), each
// recoloured per person by vertex role (the figure is built once in key colours, and each vertex's role and baked
// occlusion are kept), posed with figure.js's Poser: standing, leaning on the counter, or sitting. Never more than eight
// are drawn (one not drawn is out of the scene graph), and a store's people are drawn together once you are within
// 40 m of its walls (so nobody appears as you come in the door, or as a tie-up puts you there); the walker is held off
// them as off a trunk.
//
// Hooks for later. A visitor going on a trip carries `party = { route, lakes, leaves, nights }` (a real chain of lakes
// out from the landing over the portages). Later they will put in as a party on the water that claims campsites through
// CampRegistry (camp.js); `People.parties()` lists them and `onParty` is the hook. "Join us" is switched off (JOIN_US).
//
// Content pass 1, stream B (the owner, 2026-10-25: "npc convos"). The keepers are people now (talk-keepers.js): a past
// told a line at a time, things to talk about that open as the season goes (trips come in, days you have talked, your
// standing), and an arc of three or four beats with a payoff, each beat in gold at the top of their talk when it is ready
// (a beat waits a day or more after the one before, and for something done out there: a trip, a fish, a night on a named
// lake, a pint of berries, loons seen, a carry walked); the payoff is a discount at their counter (dealAt, main.js wraps
// shop.priceMul), a real campsite pencilled on your map, or one of stream C's one-of-a-kind things. Their talk is four
// choices at most: the week's word on the water (talk-rumours.js: three rumours from their own country that point at real
// lakes, sites and portages, pencilled where they mean a place, then the weather and their own talk), the beat or "Ask
// about…" (their life, how you are doing and their advice for you, their topics, the place), the counter, goodbye. They
// remember you (talk-memory.js: your trips, catches, jobs and the loons you saw this season): the hello as you come in
// says so (back from a trip, a good fish, a job done, a long while away). Four more kinds of visitor (talk-visitors.js).
// Within a visit (outfitter.visit) nothing is said twice: every line is marked, and the next is one not marked.
//
//   new People({ world, scene, player, day, hud, tasks, outfitter, profile, weather, registry, mat })
//   people.attach({ trip, fishing, loons, inventory, uniques })   content B (main.js): what the memory and the arcs read
//   people.dealAt(ep), people.charOf(ep), people.arcBeat(ep), people.wordList(v), people.mem, people.visitLines
//   people.update(dt)  after the outfitter's prompt (main.js): who is drawn, their poses, the prompt and E / Q
//   people.claimsE     a visitor is the one you face: the outfitter's hotspot leaves E to the talk (outfitter.js)
//   people.quiet       () => true while something else owns the keys (stream B's camera, raised): no prompt, no E
//   people.roster(ep), people.at(ep), people.talkTo(key), people.parties(), people.toldHints(), people.stats()
//   people.dialogue    dialogue.js (main.js sets it): barks and conversations; without it the lines go to hud.note
//   people.keeperSays(ep, words, moment)  the keeper's hello or goodbye as a bark (outfitter.js); false: say it yourself
//   people.speakerOf(person, fig)         the speaker dialogue.js places on the screen (the figure's head)
import { CELL_M2, KM } from './scale.js'; // the small map
import * as THREE from 'three';
import { buildFigure } from './figure.js';
import { FolkBody, warmFolk } from './people-bodies.js'; // the people's own bodies, in the Unity game's shapes
import { folkFor } from './people-looks.js';
import { turnTo, makeBody, makeGait, newState, sitPose, placeFigure, makeLife, poseSnap, fadeStep, snapArms, blendArms } from './poses.js'; // r2: the people's own gait
import { Mesher, V3, ringPts, loft } from './loft.js';
import { registerKind, KINDS } from './tasks.js';
import { outfitterProfile, keeperLine, placeFacts, abundanceOf, KEEPER_FROM, OUTFITTER_EPS } from './outfitters.js';
import { STAFF } from './onboarding.js'; // (the summer help's names: no one else is given one)
import { STORY_ON } from './story-flag.js';
// (the join: a hand-written keeper who moved to the host that serves their old landing keeps their talk, by keeperKey)
const keeperKeyOf = (ep) => KEEPER_FROM[ep] ?? ep;
const keeperMoved = (ep) => Object.values(KEEPER_FROM).includes(ep) && KEEPER_FROM[ep] == null;
import { storeLayout, storeLayouts } from './props.js';
import { mulberry32 } from './rng.js';
import { save } from './save.js';
import { esc, word, fmtKm } from './hud.js';
import { inches, fmtDepth, miles } from './units.js';
import { monthDay } from './astro.js';
import { PRI } from './dialogue.js';
import { HAND as KEEPER_HAND, MANNER as KEEPER_MANNER, OPEN as KEEPER_OPEN, NO_WORD, NO_PAST, ASK_PROMPT, ASK_DONE, TASK_THANKS, MEM as MEM_WORDS, HOW as HOW_WORDS, RELS, COLLEGES, SUBJECTS, CITIES as K_CITIES } from './talk-keepers.js'; // content B
import { rumoursFor, leadIn, adviceFor } from './talk-rumours.js'; // content B
import { Memory, FISH_WORD, GOOD_CM } from './talk-memory.js'; // content B
import { VISITORS, VISITOR_HINTS, tripWords } from './talk-visitors.js'; // content B (gl-e: tripWords, a party's own trip)
import { FORAGE, inSeason } from './forage.js'; // content B: the berries in season (Bev's pie)
import { itemDef } from './items.js'; // content B: a keeper's one-of-a-kind (stream C's), given when its def is in the build
import { Smart, STEP as SMART_STEP } from './smart.js'; // gl-e: people act (smart objects)
import { grounding as GROUND } from './grounding.js'; // gl-e: lines only about what is true
import { guide } from './guide.js'; // r3 final: the main path's step kept clear of the store's people (act)
import { MOVE } from './parties.js'; // gl-e: a party's canoes go in the water MOVE.launch before the put-in

const NS = 'people';
const POOL = 8;               // figures drawn at most, at once (round A-F: 8, the people plan's budget, the parties' camps and a store's people together)
const DRAW_R = 40;            // metres from you to a store's walls within which its people are drawn
const DRAW_OUT = 44;          // and beyond which they are put away again
const STORE_R = 5;            // metres from a store's middle to its walls, about (8 x 6 m, and the porch)
const NEAR_STORE = 70;        // metres from a store within which its people are settled (and held)
const TALK_R = 2.0;           // metres within which E talks
const TALK_FACE = 0.5;        // cos of how squarely you must face someone to talk to them (60°)
const LOOK_R = 4.5;           // metres within which a visitor looks at you
const KEEPER_LOOK_R = 8;      // the keeper watches you anywhere in the store
const DECK_CLEAR = 1.2;       // m: no store spot on the dock this near your berth's deck point (a party loaded 0.9 m off it)
const COUNTER_CLEAR = 3.0;    // m: (ux) no store spot this near the counter while a talk is open there (counterTalk)
const FACED_CLEAR = 1.0;      // m: (ux) no store spot this near the shelf you face (its box: facedHot, boxDist)
// (ux) metres from (x, z) to a store hotspot's box (props.js hot(): x, z, hx, hz, heading; outfitter.js reachTo's sum)
const boxDist = (h, x, z) => { const c = Math.cos(h.heading || 0), s = Math.sin(h.heading || 0), dx = x - h.x, dz = z - h.z, a = dx * c - dz * s, b = dx * s + dz * c; return Math.hypot(Math.max(0, Math.abs(a) - (h.hx || 0)), Math.max(0, Math.abs(b) - (h.hz || 0))); };
const STEP_CLEAR = 1.6;       // m: no store spot this near the main path's step's target (act: the shelf, the staffer)
const BODY_KEEP = 0.62;       // metres the walker is held off a standing person (their body and his)
const SEAT_KEEP = 0.7;        // and off a sitting one's knees
const STANDING_CHAT = 0.05;   // standing for the first word of the day with a keeper
const ARRIVE_STORE = 40;      // metres from another outfitter's landing that count as arriving there
const ARRIVE_SITE = 32;       // metres from a campsite that count as there
const FETCH_PAY = { base: 15, km: 1, max: 50 };   // the hubs plan's fetch: $15 + $1 a km, up to $50
const LETTER_PAY = { base: 10, km: 1, max: 40 };
export const JOIN_US = false; // later: "Join us" on a visitor going on a trip
const REMARK_R = 4.5;         // metres within which a visitor remarks as you come near
const ROOM_R = 7.5;           // and, a moment after you come into their room (ROOM_SETTLE s), anyone this near
const ROOM_SETTLE = 2.5;
const REMARK_GAP = 50;        // seconds before the same visitor remarks again
const PAIR_AFTER = 7;         // seconds in the room before a pair talk between themselves
const KEEPER_IDLE_AFTER = 35; // seconds in the store before the keeper says something over the counter
// gl-e: the parties in the stores, and everyone at something
const STORE_P = {
  before: 1.5,   // h before a party's put-in they are in the store (browsing, the counter, the board)
  after: 1.0,    // h after a party coming out is in at the landing they are about (the porch, the stove, the counter)
  parties: 3,    // parties at a store at once, the soonest first (the rest are out in the lot)
  inside: 5,     // party members inside at once, all parties (the rest are at the dock)
  task: 0.35,    // the chance a party coming out left something at their last site
};
const STORE_LOT = { before: 0.75, after: 0.5, parties: 3 }; // a trailhead's lot: h before the canoes go in, h after the last leg
const LOT_WANTS = { in: { load: 3, wait: 1 }, out: { unload: 2.5, load: 1, wait: 1.2 } };
const WALK_V = 1.15;                 // m/s (real) a person walks between things in a store
const WALK_SPEC = Object.freeze({ pose: 'walk' });
const AISLE = { back: -1.7, front: 2.5 }; // the store's cross aisles (b, its own frame): behind the shelves and before them
const DOOR_WAIT = 6;                  // s (r2 2): the longest anyone waits to give way (at the door, or to someone in the way)
const APART = 0.5;                    // m (r2 2): a walker is kept this far from anyone (shoulder to shoulder)
const DOOR_A = -0.25;                // the door (a)
const ST_HD = 4.0;                   // the store's front wall (b): props.js ST.hD
// what each wants to be at, by weight (smart.js ranks them each five minutes)
const STORE_WANTS = {
  in: { browse: 3, pay: 1.1, read: 1.3, look: 1.4, wall: 0.8, warm: 0.3, rail: 0.4 },
  leadIn: { pay: 2.6, browse: 2, read: 1.2, look: 1.6, ask: 0.8 },
  out: { sit: 1.6, warm: 1.3, pay: 1.0, rail: 1.3, read: 0.6, browse: 0.5, ask: 0.6, wall: 0.4 },
  dockIn: { load: 3, wait: 1.2 }, dockOut: { unload: 3, wait: 1.4 },
  ranger: { read: 2, ask: 1.5, look: 1, rail: 0.8 }, photographer: { rail: 2, read: 1, look: 1, wall: 0.6 }, oldtimer: { sit: 3, warm: 1.5, rail: 0.5 },
  crew: { ask: 1.5, warm: 1.2, rail: 1, read: 0.6 }, birder: { rail: 2.5, sit: 1, read: 0.6 }, cook: { ask: 2, warm: 1.5 }, mail: { ask: 2, read: 1, pay: 0.8 },
  fishguide: { browse: 2.2, ask: 1.4, look: 0.6 }, kid: { sit: 1.2, browse: 1.6, rail: 1, fish: 1.6 }, firstfish: { browse: 1, sit: 1, rail: 1.2, fish: 0.8 },
  monitor: { read: 1.6, ask: 1.2, rail: 1.2, look: 1 }, local: { browse: 1, read: 1, warm: 1, look: 0.6 },
};
// the pose each act takes at its slot
function specFor(a, sl) {
  const act = a.act, d = (a.obj && a.obj.data) || {};
  if (sl.seat != null) return { pose: 'sit', seat: sl.seat };
  if (act === 'pay') return { pose: 'counter', counter: 0.55, top: d.top || 0.95, lean: 0.12 };
  if (act === 'look') return { pose: 'counter', counter: 0.5, top: d.top || 0.82, lean: 0.24, pitch: 0.45 };
  if (act === 'browse') return { pose: 'browse', lean: 0.04, pitch: 0.12 };
  if (act === 'read' || act === 'wall') return { pose: 'stand', lean: 0.02, pitch: -0.06 };
  // (the game-loop play: the crews at a store's dock and a trailhead's lot stooped over nothing, no canoe drawn by them;
  // they stoop only over a drawn canoe, a slot marked `canoe`, and otherwise stand by with an eye on the gear)
  if (act === 'cook' || ((act === 'load' || act === 'unload') && sl.canoe)) return { pose: 'stoop' };
  if (act === 'load' || act === 'unload') return { pose: 'stand', lean: 0.04, pitch: 0.18 };
  if (act === 'fish') return { pose: 'stand', lean: 0.05, hands: 'front', pitch: 0.25 };
  return { pose: 'stand', lean: 0.02 };
}
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MET_LINES = ['Hey, you were at the {store} store {when}!', 'It’s you, from the {store} store {when}. Small world.', 'We met at the {store} store {when}, didn’t we?', 'Hey! The {store} store, {when}. How’s your trip?'];
const hashKey = (s) => { let h = 2166136261; for (const c of String(s || '')) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

// --- small helpers ---------------------------------------------------------------------------------------------------
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const damp = (k, dt) => 1 - Math.exp(-k * dt);
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const pickR = (rng, list) => (list && list.length ? list[Math.floor(rng() * list.length)] : null);
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v[k] != null ? v[k] : m));
const absDay = (year, doy) => Math.round(Date.UTC(year, 0, doy) / 86400000); // as trip.js and tasks.js
const COMPASS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
const compass = (dx, dz) => COMPASS[Math.round((((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360) / 45) % 8];
const kmOf = (m) => fmtKm(m / KM);
const theWater = (name) => (/\bRiver$/.test(name || '') ? `the ${name}` : name);
// content B: {vars} with a capitalised key for the capitalised value ({Lake} → "Lake Two", {out} → "two nights", {Out})
const fillC = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => { if (v[k] != null) return v[k]; const lk = k[0].toLowerCase() + k.slice(1); return v[lk] != null ? cap(String(v[lk])) : m; });
// the lines of a pool that fit the hour (as outfitters.js keeperLine keeps "morning" to the morning)
function forHourPool(pool, h) { const off = h >= 12 ? /\bmorning\b/i : h < 11 ? /\b(tonight|this evening)\b/i : null, keep = off ? pool.filter((s) => !off.test(s)) : pool; return keep.length ? keep : pool; }
// the Forest Service ranger district an entry point lies in (near enough)
// numbers in words up to twenty ("eleven trips"), digits after
const NUMS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const num = (n) => NUMS[n] || String(n);
// a beat that gives you something (not one that only takes your pint of berries)
const isGift = (d) => !!(d && (d.give || d.deal || d.secret));
const districtOf = (ep) => (ep <= 20 ? 'LaCroix' : ep <= 33 ? 'Kawishiwi' : ep >= 40 && ep <= 70 ? 'Gunflint' : 'Tofte');
const seeded = (...n) => mulberry32(n.reduce((h, x, i) => (Math.imul(h ^ ((x | 0) + i * 0x9e3779b9), 2654435761) >>> 0), 0x7e0b1e5) >>> 0);
// "one portage in", "right off the dock", "6.2 km northeast of here"
function whereWords(l) {
  if (l.here) return ', right off the dock';
  if (l.hops === 0) return ', on this water';
  if (l.hops === 1) return ', one portage in';
  if (l.hops != null && l.hops <= 4) return `, ${word(l.hops)} portages in`;
  return `, ${kmOf(l.d)} miles ${l.dir} of here`;
}
const _e = new THREE.Euler();
// a body rotation as canoe.js has it: yaw (+ turns left), lean (+ forward), side (+ tips right)
const bodyQ = (yaw, lean, side, out = new THREE.Quaternion()) => out.setFromEuler(_e.set(side, yaw, -lean, 'YZX'));

// --- how people look ------------------------------------------------------------------------------------------------
// The figure's vertex roles (figure.js FIGURE_COLORS); the pool is built in a key colour per role so each vertex's role
// can be read back, and then dressed per person.
const ROLES = ['skin', 'shirt', 'cuff', 'pants', 'belt', 'pfd', 'pfdDark', 'strap', 'boot', 'sole', 'lace', 'hair', 'beard', 'hat', 'band'];
const KEY = Object.fromEntries(ROLES.map((k, i) => [k, new THREE.Color().setHSL(i / ROLES.length, 0.85, 0.5).getHex()]));
const KEY_LIN = ROLES.map((k) => new THREE.Color(KEY[k]));
const SKIN = [0xc8916a, 0xb98260, 0xa87150, 0x8a5a3c, 0x6e452e, 0xc28a62, 0x9c6a4b, 0xb07a58];
const HAIR = { dark: 0x3c2b1f, brown: 0x5b412d, fair: 0xa88a5a, red: 0x7a3e22, grey: 0x8a8580, white: 0xcbc7bf, black: 0x1f1a17 };
export const SHIRTS = [0x7a2e2a, 0x2f4f6a, 0x3f5a3a, 0x6a5a3a, 0x5a3a52, 0x4d6577, 0x8a6a3a, 0x40505a];
const PANTS = [0x3a4a5a, 0x4a4436, 0x34362f, 0x5a5444, 0x2f3a46];
const BOOTS = [0x5a3e29, 0x3a2e24, 0x6a4a2e];
const HATS = [0x9d8b61, 0x6a5a40, 0x4a4a3a, 0x7a6a4a, 0x3a4436];
const FEMALE = new Set(['Ada', 'Agnes', 'Alma', 'Bea', 'Clara', 'Dot', 'Edna', 'Elna', 'Ellen', 'Esther', 'Greta', 'Hazel', 'Helga', 'Ida', 'Inga', 'Ione', 'Joanne', 'Lempi', 'Kaija', 'Lois', 'Mae', 'Myrna', 'Nora', 'Sigrid', 'Sonja', 'Tess', 'Thea', 'Vi', 'Wilma', 'Ruth', 'Bev', 'Lise', 'Marit', 'Deb', 'Marge', 'Lorna', 'Anneli', 'Priya', 'Kate', 'Sue', 'Jo', 'Rosa', 'Nell', 'Britt', 'Maya', 'Hanna', 'Lucy', 'Liv', 'Ingrid', 'Pat', 'Dana', 'Gail']);
// a palette: { skin, shirt, cuff, pants, belt, pfd, pfdDark, boot, sole, lace, hair, beard, hat, band } and how the
// figure wears it: hat (bool), bun (bool), scale
export function dress(rng, { female = false, age = 'adult', shirt, pfd, pants, hat, hatChance = 0.5, beardChance = 0.35, hair, pitch = null, pace = null } = {}) {
  const skin = pickR(rng, SKIN);
  const hairC = hair != null ? hair : age === 'old' ? pickR(rng, [HAIR.white, HAIR.grey, HAIR.grey]) : pickR(rng, [HAIR.dark, HAIR.brown, HAIR.brown, HAIR.fair, HAIR.red, HAIR.black]);
  const sh = shirt != null ? shirt : pickR(rng, SHIRTS);
  const vest = pfd != null ? pfd : shade(sh, 0.7);
  const beard = !female && age !== 'kid' && rng() < (age === 'old' ? 0.8 : beardChance);
  const hatC = hat != null ? hat : pickR(rng, HATS);
  return {
    skin, shirt: sh, cuff: shade(sh, 1.18), pants: pants != null ? pants : pickR(rng, PANTS), belt: 0x3a2c20, pfd: vest, pfdDark: shade(vest, 0.66), strap: 0x2a2a2a,
    boot: pickR(rng, BOOTS), sole: 0x2a221c, lace: 0x3b2a1c, hair: hairC, beard: beard ? (age === 'old' ? hairC : shade(hairC, 1.15)) : skin, hat: hatC, band: shade(hatC, 0.55),
    wear: { hat: rng() < hatChance, bun: female && age !== 'kid' && rng() < 0.65, scale: age === 'kid' ? 0.62 : female ? 0.95 + rng() * 0.03 : 0.98 + rng() * 0.05 },
    voice: { female: !!female, age, ...(Number.isFinite(pitch) ? { pitch } : {}), ...(Number.isFinite(pace) ? { pace } : {}) }, // (ux: the murmur their lines are said in, audio-speech.js voiceOf; the cast's own pitch and pace)
  };
}
function shade(hex, k) { const c = new THREE.Color(hex); c.r = Math.min(1, c.r * k); c.g = Math.min(1, c.g * k); c.b = Math.min(1, c.b * k); return c.getHex(); }

// --- the twelve kinds of visitor -------------------------------------------------------------------------------------
// months: [from, to] (1 = January), hours: [from, to) of the day; at: how much each kind of outfitter draws them;
// spots: where they like to be, best first (a pair names a pair of spots); hints: what they tell you, in order; task:
// what they may ask (null: nothing); odds: how often they have one; wear: their clothes.
const CITIES = ['Minneapolis', 'St. Paul', 'Duluth', 'Des Moines', 'Madison', 'Chicago', 'Milwaukee', 'Rochester', 'Fargo', 'Iowa City', 'Thunder Bay', 'Winnipeg', 'Eau Claire', 'Ames'];
// (ux) a first name read as a woman's, for a voice with no figure behind it (a line `by` someone else in a talk)
export const femaleName = (name) => { const f = String(name || '').split(' ')[0]; return FEMALE.has(f) || F_NAMES.includes(f) || STORY_F.has(f); };
const STORY_F = new Set(['Josie', 'Mary', 'Tasha', 'Marlys', 'Sheila', 'Aili', 'Liisa', 'Danielle', 'Carol', 'Maggie', 'Heidi', 'Wendy', 'Yvonne', 'Agnes']);
const F_NAMES = ['Marit', 'Anneli', 'Priya', 'Kate', 'Sue', 'Jo', 'Rosa', 'Nell', 'Britt', 'Maya', 'Hanna', 'Lucy', 'Liv', 'Ingrid', 'Pat', 'Dana', 'Gail', 'Lorna'];
const M_NAMES = ['Jake', 'Dave', 'Wyatt', 'Sam', 'Anders', 'Russ', 'Luis', 'Ben', 'Mike', 'Eli', 'Gary', 'Hal', 'Cole', 'Rolf', 'Will', 'Joe', 'Drew', 'Kurt'];
const OLD_NAMES = ['Gunnar', 'Otto', 'Hjalmar', 'Clem', 'Arvo', 'Reino', 'Edna', 'Ione', 'Lauri', 'Elmer'];
const KID_NAMES = ['Tyler', 'Emma', 'Owen', 'Ava', 'Finn', 'Lily', 'Max', 'Ruby', 'Milo', 'Nora'];
// (the game-loop play: two Rosas, one in the store and one camped across the lake) the names a person takes only when
// the name drawn is already someone else's (NameBook): the draws above stay as they were, so who is who does not change
const F_MORE = ['Annika', 'Brenda', 'Cheryl', 'Darla', 'Freya', 'Heidi', 'Janet', 'Kirsten', 'Laila', 'Mira', 'Nadia', 'Paula', 'Renee', 'Sara', 'Tina', 'Vera', 'Wendy', 'Yvonne', 'Zoe', 'Gwen', 'Holly', 'Ilse', 'Lena', 'Olive'];
const M_MORE = ['Aaron', 'Bjorn', 'Curt', 'Doug', 'Erik', 'Fritz', 'Glen', 'Hank', 'Ivan', 'Jens', 'Karl', 'Lars', 'Mitch', 'Neil', 'Otis', 'Paul', 'Ray', 'Stan', 'Ted', 'Vic', 'Warren', 'Zach', 'Brad', 'Craig'];
const OLD_MORE = ['Alvin', 'Bernie', 'Delmar', 'Eldon', 'Floyd', 'Arlo', 'Mabel', 'Opal', 'Verna', 'Thelma', 'Orville', 'Lyman'];
const KID_MORE = ['Mia', 'Jack', 'Ella', 'Noah', 'Ivy', 'Sam', 'Zara', 'Eli', 'Hazel', 'Ben', 'Lucas', 'Grace'];
for (const n of [...F_MORE, 'Mabel', 'Opal', 'Verna', 'Thelma', ...(STORY_ON ? ['Josie'] : [])]) FEMALE.add(n); // (Josie: the summer help under STORY_ON, onboarding.js STAFF)
// the story's own people and the hand-written keepers: never a generated person's name (the keepers' are added from
// outfitters.js, the summer help's from onboarding.js)
const STORY_NAMES = ['Walt', 'Oskar']; // (the pools above hold no name of the story's cast: glf-f3 test 1a checks every list)
const NAME_STALE = 2; // days: a name not seen for this long (its person gone out of the trip's reach) is free again
// One name per person among the people you can meet at once: the store's people, the parties on the water and in camp,
// the keepers and the summer help. A person's name is the one drawn for them unless someone else seen in the last two
// days already has it; then the next free one along their list, then along the longer list behind it.
class NameBook {
  constructor(now) { this.now = now; this.claims = new Map(); this.reserved = new Set(STORY_NAMES); }
  reserve(n) { if (n) this.reserved.add(String(n)); }
  free(n, owner) { if (!n || this.reserved.has(n)) return false; const c = this.claims.get(n); return !c || c.owner === owner || this.now() - c.seen > NAME_STALE; }
  claim(owner, want, lists) {
    let n = this.free(want, owner) ? want : null;
    for (const list of lists) {
      if (n) break;
      const i0 = Math.max(0, list.indexOf(want));
      for (let k = 1; k <= list.length && !n; k++) { const c = list[(i0 + k) % list.length]; if (this.free(c, owner)) n = c; }
    }
    // (every name of the kind someone's: the drawn one with an initial, "Tom B.", as two Toms would be told apart)
    for (let k = 0; !n && k < 26; k++) { const c = `${want} ${String.fromCharCode(65 + ((hashKey(owner) + k) % 26))}.`; if (this.free(c, owner)) n = c; }
    n = n || want;
    this.claims.set(n, { owner, seen: this.now() });
    return n;
  }
  // a person seen again (drawn, in the roster): their name stays theirs, unless they were gone long enough for someone
  // else to be given it (then the next free one, as claim)
  keep(owner, n) { const c = this.claims.get(n); if (!c || c.owner === owner || this.now() - c.seen > NAME_STALE) { this.claims.set(n, { owner, seen: this.now() }); return n; } return this.claim(owner, n, poolOf(n)); }
  ownerOf(n) { const c = this.claims.get(n); return c && this.now() - c.seen <= NAME_STALE ? c.owner : null; }
  clear() { this.claims.clear(); }
}
// the lists a name drawn from `n`'s list moves along (its own first, then the longer one of its kind)
const poolOf = (n) => (KID_NAMES.includes(n) ? [KID_NAMES, KID_MORE] : OLD_NAMES.includes(n) ? [OLD_NAMES, OLD_MORE] : COOKS.includes(n) ? [COOKS, F_NAMES, F_MORE]
  : F_NAMES.includes(n) || FEMALE.has(n) ? [F_NAMES, F_MORE] : [M_NAMES, M_MORE]);
// gl-e: every name a generated person can have (the tests check the story's names are not among them)
export const nameLists = () => ({ F_NAMES, M_NAMES, OLD_NAMES, KID_NAMES, SURNAMES, COOKS, F_MORE, M_MORE, OLD_MORE, KID_MORE });
const SURNAMES = ['Olson', 'Lindqvist', 'Peterson', 'Nguyen', 'Hansen', 'Garcia', 'Kowalski', 'Larsen', 'Schmidt', 'Johnson', 'Haugen', 'Swanson'];
const COOKS = ['Marge', 'Lorna', 'Dolores', 'Arlene', 'Sue'];
const ARCH = {
  guide: { months: [6, 9], hours: [7, 20], at: { lodge: 1.3, 'river post': 0.8, 'trout camp': 1, 'bait shop': 0.6 }, spots: ['counterEnd', 'aisle', 'rail'], hints: ['fish', 'route', 'camp'], task: 'fetch', odds: 0.8, party: true,
    who: (v) => `a guide out of ${v.town}`, wear: { pfd: [0xd65428, 0xc8a22a, 0x2f6aa0], hatChance: 0.8 } },
  ranger: { months: [5, 10], hours: [8, 19], at: { lodge: 1, 'river post': 1.3, 'trout camp': 1, 'bait shop': 1 }, spots: ['board', 'counterEnd', 'rail'], hints: ['portage', 'rules', 'weather'], task: 'letterSite', odds: 0.75,
    who: () => 'a wilderness ranger with the Forest Service', wear: { shirt: 0x8c8a6c, pfd: 0x4a5a3a, pants: 0x3f4a32, hat: 0x55583a, hatChance: 1 } },
  photographer: { months: [5, 10], hours: [6, 21], at: { lodge: 1.2, 'river post': 1.1, 'trout camp': 0.9, 'bait shop': 0.8 }, spots: ['rail', 'board', 'aisle'], hints: ['moose', 'loons', 'light'], task: 'photo', odds: 0.9,
    who: (v) => `a photographer up from ${v.city}`, wear: { shirt: 0x6a6a5a, pfd: 0xa89a6a, hatChance: 0.7 } },
  family: { months: [6, 8], hours: [8, 20], at: { lodge: 1.4, 'river post': 0.7, 'trout camp': 0.8, 'bait shop': 1 }, spots: [['lures', 'kidLures'], ['rail', 'rail2'], ['aisle', 'mid']], hints: ['camp', 'swim'], task: 'lost', odds: 0.85, pair: 'kid', party: true,
    who: (v) => `up from ${v.city} with the kids`, wear: { pfd: [0xd8b02a, 0xd65428, 0x3a7aa0], hatChance: 0.4 } },
  oldtimer: { months: [5, 10], hours: [7, 21], at: { lodge: 1, 'river post': 1, 'trout camp': 1.2, 'bait shop': 1.3 }, spots: ['chair', 'bench', 'stove'], hints: ['history', 'weather', 'fish'], task: 'letterOutfitter', odds: 0.7, age: 'old',
    who: () => 'who has fished here since the fifties', wear: { shirt: 0x8a2a24, pfd: 0x2f2a26, hatChance: 0.6 } },
  crew: { months: [6, 9], hours: [7, 18], at: { lodge: 0.7, 'river post': 1.4, 'trout camp': 1, 'bait shop': 1.2 }, spots: ['counterEnd', 'stove', 'rail'], hints: ['portage', 'portage2'], task: 'fetch', odds: 0.75,
    who: (v) => `on the ${v.district} portage crew`, wear: { shirt: 0x6a7a5a, pfd: 0x3f4f3a, pants: 0x3f4a32, hat: 0x55583a, hatChance: 0.9 } },
  birder: { months: [5, 9], hours: [6, 20], at: { lodge: 1, 'river post': 1.2, 'trout camp': 1, 'bait shop': 0.9 }, spots: ['rail', 'bench', 'board'], hints: ['loons', 'eagle', 'owl'], task: 'lost', odds: 0.7,
    who: () => 'a birder with a long life list', wear: { shirt: 0x7a7a5a, pfd: 0x5a6a4a, hatChance: 0.9 } },
  cook: { months: [6, 9], hours: [9, 15], at: { lodge: 2.2, 'river post': 0, 'trout camp': 0, 'bait shop': 0 }, spots: ['counterEnd', 'stove'], hints: ['cafe', 'berries'], task: 'fetch', odds: 0.85,
    who: () => 'who cooks at the café', wear: { shirt: 0xd8d4c8, pfd: 0xe6e2d6, pants: 0x34362f, hatChance: 0 }, female: true },
  mail: { months: [5, 10], hours: [10, 15], at: { lodge: 1, 'river post': 1, 'trout camp': 1, 'bait shop': 1 }, spots: ['counterEnd', 'board'], hints: ['weather', 'road'], task: 'letterOutfitter', odds: 0.8,
    who: (v) => `who drives the mail up ${v.road}`, wear: { shirt: 0x5a6a80, pfd: 0x2f3a4a, pants: 0x2f3a46, hat: 0x2f3a4a, hatChance: 0.5 } },
  trippers: { months: [6, 9], hours: [7, 21], at: { lodge: 1.1, 'river post': 1.1, 'trout camp': 1, 'bait shop': 1 }, spots: [['rail', 'rail2'], ['board', 'mid'], ['aisle', 'mid']], hints: ['route', 'fish', 'camp'], task: 'lost', odds: 0.75, pair: 'adult', party: true,
    who: () => 'two trippers going in tomorrow', wear: { pfd: [0xd65428, 0x2f6aa0, 0xc8a22a, 0x3a6a3a], hatChance: 0.6 } },
  fishguide: { months: [5, 9], hours: [6, 20], at: { lodge: 1.2, 'river post': 0.6, 'trout camp': 1.6, 'bait shop': 1 }, spots: ['aisle', 'counterEnd', 'lures'], hints: ['fish', 'fish2'], task: 'fetch', odds: 0.85,
    who: () => 'a fishing guide', wear: { pfd: [0x3a5a3a, 0xb0402a], hatChance: 0.9 } },
  kid: { months: [6, 8], hours: [9, 19], at: { lodge: 0.7, 'river post': 0.5, 'trout camp': 0.6, 'bait shop': 1.0 }, spots: ['bench', 'lures', 'rail'], hints: ['dock', 'leeches'], task: 'deliverSite', odds: 0.85, age: 'kid',
    who: () => 'with a bucket of leeches', wear: { pfd: 0xe07a2a, hatChance: 0.2 } },
};
for (const [k, V] of Object.entries(VISITORS)) ARCH[k] = V.arch; // content B: four more kinds (talk-visitors.js)
export const ARCHETYPES = Object.keys(ARCH);
// gl-e: the kinds that were parties in all but name; now the parties' own members (parties.js) stand in for them
export const PARTY_ARCH = new Set(['guide', 'family', 'trippers', 'returning', 'scouts']);

// Where people stand or sit, in the store's own frame (props.js: a across, b toward the lake, y up from the floor):
// face is the way they face (a, b); pose stand or sit (seat: the seat's height); porch: only where the store has one.
const SPOTS = {
  stove: { a: -1.55, b: -1.95, face: [-0.55, -0.83], pose: 'stand' },
  chair: { a: -1.092, b: -2.73, face: [-0.94, 0.34], pose: 'sit', seat: 0.47 },
  lures: { a: -2.2, b: 1.35, face: [-0.9, 0.45], pose: 'stand' },
  kidLures: { a: -2.15, b: 0.62, face: [-0.6, 0.8], pose: 'stand' },
  board: { a: 2.25, b: 1.95, face: [0.85, 0.53], pose: 'stand' },
  mid: { a: 1.35, b: 2.5, face: [0.8, 0.6], pose: 'stand' },
  // (tuning, the content join's leftover: at (1.78, 0.95) whoever stood in the aisle stood in the middle of the right
  // aisle, a metre wide between the tackle shelf and the map table, and blocked it; now at its dead end by the counter)
  aisle: { a: 1.6, b: -1.95, face: [0.25, -0.97], pose: 'stand' },
  counterEnd: { a: 2.2, b: -1.95, face: [-0.35, -0.94], pose: 'stand' },
  bench: { a: 1.45, b: 4.36, face: [0, 1], pose: 'sit', seat: 0.46, porch: true },
  bench2: { a: 2.1, b: 4.36, face: [0, 1], pose: 'sit', seat: 0.46, porch: true },
  // (the game-loop play: the rail spots stood at the head of the steps; the porch's steps now run across its whole
  // front, props.js porchAndSteps, so they lean on the rails at its two ends, looking out past them to the lake)
  rail: { a: -2.75, b: 5.05, face: [-0.45, 1], pose: 'stand', porch: true, y: -0.04 },
  rail2: { a: 2.75, b: 5.1, face: [0.45, 1], pose: 'stand', porch: true, y: -0.04 },
};
const PORCH_FALLBACK = { bench: 'chair', bench2: 'stove', rail: 'board', rail2: 'mid' };

// --- the figure pool -------------------------------------------------------------------------------------------------
// Each vertex's role (the nearest key colour) and the colour last written there (so the occlusion the background bake
// multiplies in is read back as current / written, whenever it lands)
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
// a bun of hair at the nape, on the head bone (head-bone space: x forward, y up from the head joint)
function bunGeometry() {
  const m = new Mesher(), c = new THREE.Color(KEY.hair), rings = [];
  const P = [[-0.085, 0.07, 0.03], [-0.11, 0.072, 0.04], [-0.13, 0.075, 0.046], [-0.148, 0.08, 0.042], [-0.16, 0.085, 0.028], [-0.166, 0.088, 0.008]];
  for (const [x, y, r] of P) rings.push(ringPts(V3(x, y, 0), V3(0, 1, 0), V3(0, 0, 1), 10, [r * 0.9, r], { col: c }));
  loft(m, rings, { capStart: true, capEnd: true });
  return m.geometry();
}

export class Body {
  constructor(mat, scene, i) {
    const fig = this.fig = buildFigure(mat, KEY);
    this.group = fig.group; this.group.name = `person ${i}`; this.group.visible = false;
    const col = fig.mesh.geometry.getAttribute('color'), hcol = fig.hat.geometry.getAttribute('color');
    this.parts = [{ attr: col, roles: rolesOf(col.array), written: Float32Array.from(col.array) }, { attr: hcol, roles: rolesOf(hcol.array), written: Float32Array.from(hcol.array) }];
    const bun = this.bun = new THREE.Mesh(bunGeometry(), mat);
    bun.castShadow = true; bun.receiveShadow = true; bun.visible = false;
    fig.bones.head.add(bun);
    const bcol = bun.geometry.getAttribute('color');
    this.parts.push({ attr: bcol, roles: rolesOf(bcol.array), written: Float32Array.from(bcol.array) });
    // round A-F (ra-perf): a body not drawn is out of the scene graph (r186 walks hidden objects' matrices every frame:
    // eight parked figures would be ~250 objects in that walk); show() puts it back, park() takes it out
    this.scene = scene;
    this.who = null; // the figure of a person: { person, fig: 0 | 1 }
    this.s = { breath: Math.random() * 6, shift: Math.random() * 6, glanceT: 2 + Math.random() * 3, glanceYaw: 0, glancePitch: 0, yaw: 0, pitch: 0, turn: 0, look: 0 };
  }
  wear(look) {
    for (const p of this.parts) recolour(p.attr, p.roles, p.written, look);
    this.fig.hat.visible = !!look.wear.hat;
    this.bun.visible = !!look.wear.bun && !look.wear.hat;
    (this.folk || (this.folk = new FolkBody(this.fig, [this.bun]))).wear(look.folk || null); // (a look without one, a co-op friend's: the paddler's figure as above)
    this.group.scale.setScalar(look.wear.scale || 1);
  }
  // r2: drawn in a rig of its own (its place and heading, its size), posed by the gait the paddlers and the player walk
  // with (poses.js): the feet planted on the ground under them, the hips over them, the steps taken
  show() {
    const g = this.group, R = this.rig || this.makeRig();
    if (g.parent !== R) { R.add(g); g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); g.scale.setScalar(1); }
    if (R.parent !== this.scene) this.scene.add(R);
    g.visible = true; R.visible = true;
  }
  park() {
    this.group.visible = false;
    if (this.group.parent && this.group.parent !== this.rig) this.group.parent.remove(this.group);
    if (this.rig) this.rig.removeFromParent();
    this.pid = null;
  }
  makeRig() {
    this.rig = new THREE.Group(); this.rig.name = `${this.group.name} rig`;
    this.frame = new THREE.Object3D(); // (the gait's frame: the rig's place in a world scaled to the figure, a kid's steps)
    this.sc = 1; this.floorY = null; this.G = null;
    this.state = newState({ mode: 'walk' });
    this.pb = makeBody(this.fig, this.frame, this.state, { ground: (x, z) => this.footGround(x * this.sc, z * this.sc) / this.sc, life: makeLife(1) });
    this.gait = makeGait(this.pb);
    this.fade = null; this.kind = null; this.armW = 0; this.job = null; this.hd = 0; this.turn = { yaw: 0, w: 0 }; this.mvx = 1; this.mvz = 0; this.px = NaN; this.pz = NaN; this.vv = 0;
    return this.rig;
  }
  // what a foot stands on: the ground; on a floor or a deck (the figure's own height well over the ground under it)
  // level with that floor near them
  footGround(x, z) {
    const g = this.G ? this.G(x, z) : 0;
    return this.floorY == null ? g : Math.max(g, this.floorY);
  }
  // the frame's pose: f the person's figure (x, y, z, heading, spec, look), sTurn the feet turned to you, G the ground
  pose(f, dt, G) {
    const R = this.rig || this.makeRig(), st = this.state, spec = f.spec || { pose: 'stand' }, sc = (f.look && f.look.wear && f.look.wear.scale) || 1;
    const pid = f.key || f;
    this.fig.setPfd(false); // r4 body: ashore no one wears the life jacket (a keeper never: the actors' layer puts it on in a boat)
    if (this.pid !== pid) { // (a new person in this body: their own seed, the feet planted afresh)
      this.pid = pid; this.gait.heal(); this.fade = null; this.kind = null; this.armW = 0; this.hd = this.turn.yaw = f.heading + this.s.turn; this.turn.w = 0; this.state.lookYaw = 0; this.px = NaN; this.py = NaN;
      this.pb.life = makeLife(hashSeed(String(pid))); this.pb.idle.watch = null;
    }
    this.G = G; this.sc = sc;
    const g = G(f.x, f.z);
    // the feet on the ground under them: outside, the height is the ground's (a walk's straight line between its points
    // had them in the air or sunk on a slope); on a floor or a deck, that
    // (r2 2 final: one only ever on the ground (a camp's: onGround) is kept on it however far it moved under them: the
    // ground under a camp come into detail 0.6-1.2 m lower had been taken for a floor, a man standing on the air for frames)
    if (!(f.y > g + 0.12) || f.onGround) f.y = g;
    this.floorY = f.y > g + 0.12 ? f.y : null;
    // (r2 2 verify: the height they stand at moved over 12 cm in a frame (a store built again on new ground, its floor
    // 0.2 to 0.6 m up or down: follow()): the feet planted afresh there, or the planted ones held the hips in the old floor
    // for five frames, 0.35 m in the new one at the first)
    if (Number.isFinite(this.py) && Math.abs(f.y - this.py) > 0.12) this.gait.heal();
    this.py = f.y;
    // the heading eased round (a new job's facing turned to, never snapped), the speed from how far they really went
    const L = this.pb.life, want = f.heading + this.s.turn + (L ? L.oh : 0);
    if (!(dt > 0)) { this.turn.yaw = want; this.turn.w = 0; }
    this.hd = turnTo(this.turn, want, 8, dt, 4); // (begun and ended softly: poses.js)
    const px = f.x + (L ? L.ox : 0), pz = f.z + (L ? L.oz : 0);
    if (Number.isFinite(this.px) && dt > 0) { const mx = f.x - this.px, mz = f.z - this.pz, m = Math.hypot(mx, mz), d = m / dt; this.vv += ((d < 6 ? d : 0) - this.vv) * damp(12, dt); if (m > 1e-4) { this.mvx = mx / m; this.mvz = mz / m; } }
    this.px = f.x; this.pz = f.z;
    const yb = f.y + 0.1;
    R.position.set(px, yb, pz); R.rotation.set(0, this.hd, 0); R.scale.setScalar(sc);
    if (this.group.scale.x !== 1) this.group.scale.setScalar(1); // (the size is the rig's: wear() sizes the figure for the actors' lending)
    this.frame.position.set(px / sc, yb / sc, pz / sc); this.frame.rotation.set(0, this.hd, 0); this.frame.updateMatrix();
    // the pose changed kind (a seat, the counter, the walk): the bones eased from the old to the new
    const kind = spec.pose === 'sit' ? 'sit' : 'stand';
    if (this.kind && this.kind !== kind) { this.fade = poseSnap(this.fig, this.fade); this.fade.dur = 0.45; }
    this.kind = kind;
    // the head toward what they look at (look(): you, near by; else their own glance) and the job's own pitch
    // (a look well to the side is the chest's too, not all the neck's: state.lookYaw)
    {
      const y = this.s.yaw, a = Math.abs(y), far = Math.sign(y) * Math.max(0, a - 0.45), w = this.watch || (this.watch = { yaw: 0, pitch: 0 });
      w.yaw = y - far; w.pitch = -(this.s.pitch + (spec.pitch || 0)); this.pb.idle.watch = w; st.lookYaw = far;
    }
    if (kind === 'sit') {
      sitPose(this.pb, this.gait, dt, (f.y + (spec.seat || 0.45)) / sc);
    } else {
      const raw = this.vv, walking = raw > 0.12;
      st.speed += (raw - st.speed) * damp(12, dt);
      st.walkSpeed += ((walking ? 1 : 0) - st.walkSpeed) * damp(8, dt);
      // (the legs go the way he does: one stepping aside for you had walked ahead on the spot, sliding)
      const ch = Math.cos(this.hd), sh = Math.sin(this.hd), km = damp(10, dt);
      st.moveFwd += ((walking ? this.mvx * ch - this.mvz * sh : 0) - st.moveFwd) * km; st.moveLat += ((walking ? this.mvx * sh + this.mvz * ch : 0) - st.moveLat) * km;
      st.walk += raw * dt * 4.2;
      st.crouch = spec.pose === 'stoop' ? 1 : 0;
      st.lean = spec.pose === 'counter' ? (spec.lean || 0.12) : spec.pose === 'stoop' ? 0 : (spec.lean || 0.02);
      st.held = null; st.mode = 'walk';
      const busy = spec.pose === 'counter' || spec.hands === 'front' || (spec.pose === 'browse' && this.s.reach > 0) || spec.wave > 0.01;
      this.pb.handsBusy = busy;
      placeFigure(this.pb, 0, 0, 0);
      this.gait.walk(dt, null, null);
      // the hands at the job, eased in over the gait's: on the counter, out to a shelf, in front (a rod, a cup), a wave
      this.armW = Math.max(0, Math.min(1, this.armW + (busy && !walking ? dt * 3 : -dt * 3)));
      // (the job just left is the one the arms ease out of: they had dropped from the counter in a frame as it was left)
      if (busy) this.job = spec; else if (this.armW <= 0.01) this.job = null;
      if (this.armW > 0.01 && this.job) { snapArms(this.fig); this.jobArms(this.job, sc); blendArms(this.fig, this.armW * this.armW * (3 - 2 * this.armW)); }
    }
    fadeStep(this.fig, this.fade, dt);
  }
  // the arms at a job (figure space: the frame 0.1 over the floor, at the figure's size)
  jobArms(spec, sc) {
    const P = this.fig.poser, J = this.fig.joints, s = this.s, cq = J.chest.q, fy = (y) => (y - 0.1) / sc;
    for (const [k, sg] of [['L', -1], ['R', 1]]) {
      const sh = J['arm' + k].p;
      if (spec.pose === 'counter') { P.arm(k, V(spec.counter, fy(spec.top + 0.04), sg * 0.21), V(0, 0, 1), V(sh.x - 0.25, sh.y - 0.35, sh.z + sg * 0.45), V(0, -1, 0)); continue; }
      if (spec.hands === 'front') { P.arm(k, V(0.34, fy(0.98), sg * 0.1), V(1, 0, -sg * 0.15).applyQuaternion(cq), V(sh.x - 0.3, sh.y - 0.2, sh.z + sg * 0.35), V(0, 0, -sg).applyQuaternion(cq)); continue; }
      if (spec.pose === 'browse' && k === 'R') { const r0 = Math.min(1, Math.max(0, s.reach)), rr = r0 * r0 * (3 - 2 * r0); P.arm(k, V(sh.x + 0.25 + 0.3 * rr, sh.y - 0.42 + 0.3 * rr, sh.z + 0.05), V(1, 0, -sg * 0.15).applyQuaternion(cq), V(sh.x - 0.3, sh.y - 0.2, sh.z + sg * 0.35), V(0, 0, -sg).applyQuaternion(cq)); }
    }
    if (spec.wave > 0.01) {
      const w = Math.min(1, spec.wave), sh = J.armR.p, t = s.breath * 3.4;
      P.arm('R', V(sh.x + 0.1, sh.y + 0.5 * w - 0.55 * (1 - w), sh.z + 0.22 + 0.08 * Math.sin(t) * w), V(0, 1, 0), V(sh.x - 0.05, sh.y - 0.15, sh.z + 0.5), V(1, 0, 0));
    }
  }
}
const hashSeed = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619); return h >>> 0; };

// (r2: the store and camp people are posed by the gait, Body.pose above; the fixed pose they had is gone)

// --- the tasks: fetch (boards and visitors) and npc (a visitor's errand) ----------------------------------------------
// What one outfitter sends for from another, by the kind of place it comes from
const THINGS = {
  lodge: [['a box of pies from the café', 'pies'], ['a sack of coffee beans', 'coffee'], ['the café’s pie tins', 'pie tins']],
  'river post': [['a spare paddle', 'paddle'], ['a roll of canvas for the canoe seats', 'canvas']],
  'trout camp': [['a crate of smoked lake trout', 'smoked trout'], ['a card of hand-hammered spoons', 'spoons']],
  'bait shop': [['a cooler of leeches', 'leeches'], ['a bucket of minnows', 'minnows']],
};
const FETCH_TITLES = ['An errand to {place}', 'Pick-up at {place}', 'Fetch from {place}'];
// a landing reachable from here: by water within four portages (its hops) if there is one in range, else by the road
// (water: the water only); none another notice on the board already sends you to
function fetchTarget(T, c, ranges, { water = false } = {}) {
  const L = c.landing, reach = c.reach || new Map(), cands = [];
  const held = new Set((c.board || []).filter((t) => t && t.to != null).map((t) => t.to));
  for (const e of T.world.entryPoints) {
    if (e.ep === c.ep || held.has(e.ep)) continue;
    const d = Math.hypot(e.x - L.x, e.z - L.z);
    if (d < ranges[0] * 1000 || d > ranges[1] * 1000) continue;
    const r = reach.get(T.basinOf(e.lake));
    if (r && !T.inTime({ kind: 'fetch', from: c.ep, to: e.ep })) continue; // (the edge round: there and back in its days)
    cands.push({ e, d, hops: r ? r.hops : null });
  }
  const wet = cands.filter((x) => x.hops != null), pool = wet.length ? wet : water ? [] : cands;
  if (!pool.length) return null;
  pool.sort((a, b) => a.d - b.d);
  return pickR(c.rng, pool.slice(0, 4));
}
// a ride up the road (rides.js): $5 + $0.50 a road km (about 1.4 x the crow's), to the $5; a road errand pays both rides
const rideFare = (km) => 5 * Math.round((5 + 0.5 * 1.4 * km) / 5);
const BAND_KM = { local: [1, 7], medium: [5, 16], far: [12, 35] };
function fetchFields(T, c, { thing = null, ranges = null, sign = null, lead = null, forWhom = 'us', water = false } = {}) {
  const tg = fetchTarget(T, c, ranges || BAND_KM[c.band] || BAND_KM.medium, { water });
  if (!tg) return null;
  const to = T.landing(tg.e.ep), op = outfitterProfile(tg.e.ep, T.world), from = outfitterProfile(c.ep, T.world);
  const who = op && op.keeper ? op.keeper.name : `the keeper at ${to.name}`;
  const [what, short] = thing || pickR(c.rng, THINGS[op ? op.kind : 'lodge'] || THINGS.lodge);
  const km = +(tg.d / KM).toFixed(1), way = tg.hops == null ? ` (a ride up the road from the counter, ${fmtKm(km)} mi as the crow flies)` : tg.hops === 0 ? ' (on this water)' : ` (${word(tg.hops)} ${tg.hops === 1 ? 'portage' : 'portages'} over)`;
  const text = `${lead ? `${lead} ` : ''}${who} at ${to.name}, ${to.place}${way}, has ${what} for ${forWhom}. Pick it up at their dock and bring it back here.`;
  const title = fill(pickR(c.rng, FETCH_TITLES), { place: to.place });
  return { to: tg.e.ep, toName: to.name, toPlace: to.place, toKeeper: who, thing: what, short, hops: tg.hops, road: tg.hops == null, km, title, text, sign: sign || (from && from.keeper ? `${from.keeper.first}, behind the counter` : 'the counter'), hint: { x: to.x, z: to.z, r: 600 } };
}
// the player is at another outfitter's landing: tied up there, in its store, or near its dock
function arrivedAt(T, ep) {
  const p = T.player, o = T.outfitter, l = T.landing(ep);
  if (o && o.visit && o.visit.ep === ep) return true;
  if (l && Math.hypot(l.x - p.x, l.z - p.z) < ARRIVE_STORE) return true;
  const L = storeLayout(ep);
  return !!(L && Math.hypot(L.centre.x - p.x, L.centre.z - p.z) < 25);
}
registerKind('fetch', {
  label: 'An errand', weight: { local: 0.2, medium: 0.5, far: 0.45 },
  make(T, c) { return fetchFields(T, c, { water: true }); }, // the boards send you by water
  pay(t) { return t.road ? Math.min(60, FETCH_PAY.base + Math.round(FETCH_PAY.km * (t.km || 0)) + 2 * rideFare(t.km || 0)) : Math.min(FETCH_PAY.max, FETCH_PAY.base + Math.round(FETCH_PAY.km * (t.km || 0))); },
  update(T, t) {
    if (t.to == null || !arrivedAt(T, t.to)) return;
    t.status = 'done';
    const L = T.landing(t.from);
    T.note(`${t.toKeeper || 'The keeper'} hands you ${t.thing}${t.npcName ? ` for ${t.npcName}` : ''}. Bring it back to ${L ? L.name : 'the outfitter'}, entry point ${t.from}.`);
    T.changed(); T.boardChanged();
  },
  progress(t) { return `${t.short || 'it'} waiting at ${t.toPlace || 'the other landing'}`; },
});
// a letter or a thing taken to another outfitter (to) or to a campsite (site: { x, z, lake, words })
registerKind('npc', {
  label: 'A favour', weight: { local: 0, medium: 0, far: 0 }, // a visitor's, never pinned on a board
  make() { return null; },
  pay(t) { const n = (t.base ?? LETTER_PAY.base) + Math.round(LETTER_PAY.km * (t.km || 0)); return t.road ? Math.min(60, n + 2 * rideFare(t.km || 0)) : Math.min(LETTER_PAY.max, n); },
  update(T, t) {
    const p = T.player;
    let there = false;
    if (t.to != null) there = arrivedAt(T, t.to);
    else if (t.site) there = !!p.onFoot && Math.hypot(t.site.x - p.x, t.site.z - p.z) < ARRIVE_SITE; // ashore at the site
    if (!there) return;
    t.status = 'done';
    const L = T.landing(t.from);
    T.note(`${t.left || `You hand over ${t.thing}.`} Back to ${L ? L.name : 'the outfitter'}, entry point ${t.from}, to say so.`);
    T.changed(); T.boardChanged();
  },
  progress(t) { return t.to != null ? `${t.short || 'it'} for ${t.toPlace}` : `${t.short || 'it'} for the site on ${t.site && t.site.lake ? t.site.lake : 'a lake'}: land there`; },
});

// --- what visitors tell you: hints from the place ----------------------------------------------------------------------
const FISH_LURE = { walleye: 'a jig and a leech, slow', pike: 'a spoon over the weeds', smallmouth: 'a crankbait off the rocky points', laketrout: 'a spoon, deep and slow', crappie: 'a small jig at dusk', perch: 'leeches on a bobber' };
const FISH_NAME = { walleye: 'walleye', pike: 'northerns', smallmouth: 'smallmouth', laketrout: 'lakers', crappie: 'crappie', perch: 'perch' };
// the fish a lake is good for, by its water (as outfitters.js reads the keepers' hints), best first
function fishOf(l) {
  const out = [];
  const ab = (sp) => abundanceOf(l.id, sp, l.cells);
  if (l.depth >= 20) out.push(['laketrout', 2 + ab('laketrout')]);
  if (l.ha >= 60 && !l.river && l.secchi < 3.2) out.push(['walleye', 1.4 + ab('walleye')]);
  if (l.ha >= 20 && !l.river && (l.tp >= 12 || l.secchi < 2.3)) out.push(['pike', 1.1 + ab('pike')]);
  if (l.ha >= 40 && !l.river && l.secchi >= 3.4) out.push(['smallmouth', 1.1 + ab('smallmouth')]);
  if (l.ha >= 10 && l.ha <= 160 && !l.river && l.secchi < 3) out.push(['perch', 0.8]);
  return out.sort((a, b) => b[1] - a[1]);
}
const ringOf = (l, kind) => ({ kind, lake: l.name, x: Math.round(l.x), z: Math.round(l.z), r: Math.round(Math.max(500, Math.sqrt(((l.cells || 3000) * CELL_M2) / Math.PI) * 1.2 + 250)) });

// The hint writer for one visitor: real lakes, sites and portages near the landing, none the keeper already tells
class HintWriter {
  constructor(people, ep, rng) {
    this.P = people; this.world = people.world; this.ep = ep; this.rng = rng;
    this.f = placeFacts(ep, this.world) || { lakes: [], deep: [], carries: [], camps: 0 };
    const op = outfitterProfile(ep, this.world);
    this.op = op;
    this.taken = new Set((op && op.hints ? op.hints : []).map((h) => h.lake)); // the keeper's own hint lakes
    this.used = new Set(); // campsite lakes told already
  }
  lakes(maxD = 10000) { return this.f.lakes.filter((l) => l.name && (l.d < maxD || l.here) && !this.taken.has(l.name)); }
  pickLake(list, score) { const s = list.map((l) => [l, score(l) + this.rng() * 0.25]).filter(([, v]) => v > -Infinity).sort((a, b) => b[1] - a[1]); return s.length ? s[0][0] : null; }
  reachScore(l) { return (l.here ? 0.5 : l.hops === 0 ? 0.45 : l.hops === 1 ? 0.35 : l.hops != null ? 0.15 : 0) - l.d / 14000; }
  fish(avoid = null) {
    const l = this.pickLake(this.lakes().filter((x) => x.name !== avoid && fishOf(x).length), (x) => this.reachScore(x) + (fishOf(x)[0] || [0, 0])[1] * 0.4);
    if (!l) return null;
    const [sp, sc] = fishOf(l)[0];
    this.taken.add(l.name);
    return { sp, l, thick: sc - (sp === 'laketrout' ? 2 : sp === 'walleye' ? 1.4 : 1.1) >= 1.2, where: whereWords(l), ring: ringOf(l, sp) };
  }
  // the named lake a point is on, by each lake's size and middle (a circle of its area, and 150 m of shore round it)
  lakeByShape(x, z) {
    let best = null, bd = 150;
    for (const l of this.f.lakes) { const d = Math.hypot(l.x - x, l.z - z) - Math.sqrt(((l.cells || 0) * CELL_M2) / Math.PI); if (d < bd) { bd = d; best = l; } }
    return best;
  }
  camp(minD = 300) {
    const w = this.world, L = this.P.landingOf(this.ep), sites = [];
    // the sites near by and the water each is on (the record's name where it has one, else the nearest lake's)
    const T = this.P.tasks, near = [], on = new Map();
    for (const c of w.campsites) { if (c.past) continue; const d = Math.hypot(c.x - L.x, c.z - L.z); if (d <= 9 * KM && d >= minD) near.push({ c, d }); } // (the edge round: not past the band)
    near.sort((a, b) => a.d - b.d);
    for (const { c, d } of near.slice(0, 80)) {
      let lake = siteLake(c), l = lake ? this.f.lakes.find((x) => x.name === lake) : null;
      if (!l && T) { const id = T.lakeNear(c.x, c.z, 6); l = this.f.lakes.find((x) => x.id === id) || null; lake = l ? l.name : null; }
      if (!l) { l = this.lakeByShape(c.x, c.z); lake = l ? l.name : null; } // its tile not in: the lake whose round it is in
      if (!l || !lake || l.ha < 15 || this.used.has(lake)) continue;
      on.set(c, lake);
      sites.push({ c, l, lake, d, score: this.reachScore(l) + this.rng() * 0.3 });
    }
    if (!sites.length) return null;
    sites.sort((a, b) => b.score - a.score);
    const s = sites[0], n = near.filter((x) => on.get(x.c) === s.lake).length;
    const side = s.l.ha >= 25 ? compass(s.c.x - s.l.x, s.c.z - s.l.z) : null;
    this.used.add(s.lake);
    return { site: s.c, l: s.l, lake: s.lake, n, side, where: s.l.here ? ', on this water' : whereWords(s.l), name: side ? `the site on the ${side} shore of ${s.lake}` : `the site on ${s.lake}` };
  }
  portage(n = 0) {
    const w = this.world, L = this.P.landingOf(this.ep), out = [];
    // st-l: portagesPublic (no story carry)
    w.portagesPublic().forEach((p, i) => {
      if (!p.pts || !p.pts.length || p.rods < 25 || !p.launch || p.launch.length < 2) return;
      const d = Math.hypot(p.pts[0][0] - L.x, p.pts[0][1] - L.z);
      if (d > 9 * KM) return;
      const a = w.lakeName(p.launch[0].lake), b = w.lakeName(p.launch[1].lake);
      if (!a || !b || a === b) return;
      out.push({ p, i, d, a, b });
    });
    if (!out.length) return null;
    out.sort((x, y) => x.d - y.d);
    const pick = out[Math.min(out.length - 1, n + Math.floor(this.rng() * Math.min(3, out.length)))];
    const wet = this.P.weather && this.P.weather.wetness > 0.35, doy = this.P.day.doy;
    const how = wet ? 'muddy at the low end after the rain; put the packs down on the rocks, not in it'
      : doy < 165 ? 'flooded at the low end where the beavers have been at it; you’ll get your boots wet'
        : pickR(this.rng, ['clear now: we cut the blowdown out on Tuesday', 'rocky at the far landing, so mind the canoe getting out', 'a good trail with one wet spot in the middle', 'a steep pitch off the landing and easy after']);
    const ring = pick.p.rods >= 100 ? { kind: 'carry', lake: `${pick.a} – ${pick.b}`, x: Math.round(pick.p.pts[0][0]), z: Math.round(pick.p.pts[0][1]), r: 500 } : null;
    return { rods: pick.p.rods, a: pick.a, b: pick.b, how, ring };
  }
  weather() {
    const W = this.P.weather, d = this.P.day;
    if (!W || typeof W.forecast !== 'function') return null;
    const now = W.forecast(1)[0], wet = (s) => /rain|storm/.test(s);
    let ahead = null;
    for (let h = 2; h <= 30; h++) { const f = W.forecast(h); const ch = f.slice(1).find((x) => wet(x.state) !== wet(now.state) || (x.state === 'storm') !== (now.state === 'storm')); if (ch) { ahead = { h, ...ch }; break; } }
    if (!ahead) return { text: wet(now.state) ? 'This rain’s set in for the day. Dry socks in a bag, and a tarp over the fire.' : 'Settled weather for a day or two yet. Make the most of it.', when: null };
    const at = (d.hours + ahead.h) % 24, nextDay = d.hours + ahead.h >= 24;
    const when = ahead.h <= 2 ? 'within the hour or two' : nextDay ? (at < 10 ? 'by morning' : at < 14 ? 'tomorrow by noon' : 'tomorrow afternoon') : at < 12 ? 'later this morning' : at < 17 ? 'this afternoon' : at < 21 ? 'this evening' : 'tonight';
    const what = ahead.state === 'storm' ? 'a thunderstorm' : wet(ahead.state) ? 'rain' : 'it clearing';
    return { what, when, storm: ahead.state === 'storm', clearing: !wet(ahead.state) };
  }
  water(kind) { // a river or a weedy bay for a moose, a big lake for the eagles, any lake for the loons
    const list = this.lakes(9 * KM);
    if (kind === 'moose') { const l = this.pickLake(list.filter((x) => x.river || x.tp >= 12 || x.secchi < 2.2), (x) => this.reachScore(x)); if (l) this.taken.add(l.name); return l; }
    const l = kind === 'eagle' ? this.pickLake(list.filter((x) => x.ha >= 200), (x) => this.reachScore(x) + x.ha / 4000) : this.pickLake(list.filter((x) => x.ha >= 20 && !x.river), (x) => this.reachScore(x));
    if (l) this.taken.add(l.name);
    return l;
  }
  // --- content B: what the rumours, the keepers' arcs and the new visitors ask of the place ---------------------------
  fishOf(l) { return fishOf(l); }
  where(l) { return l.here ? ', right off the dock' : whereWords(l); }
  get landing() { return this.P.landingOf(this.ep); }
  lakeArea(name) { const l = this.f.lakes.find((x) => x.name === name); return l ? l.ha : 0; }
  // the named campsites near the landing (within 12 km), each with the lake it is on; made once per writer
  sites(maxD = 12000) {
    if (this._sites) return this._sites;
    const w = this.world, L = this.landing, out = [];
    if (!L) return (this._sites = out);
    for (const c of w.campsites) {
      if (c.past) continue; // (the edge round)
      const d = Math.hypot(c.x - L.x, c.z - L.z); if (d > maxD || d < 250) continue;
      const lake = this.P.lakeAt(c.x, c.z, this.f, c); if (!lake) continue;
      const l = this.f.lakes.find((x) => x.name === lake); if (!l) continue;
      out.push({ c, l, lake, d });
    }
    return (this._sites = out.sort((a, b) => a.d - b.d));
  }
  // a campsite on a lake, on a side of it (north: the most northern), else the one furthest from the lake's middle
  siteOn(lake, side = null) {
    const list = this.sites().filter((s) => s.lake === lake); if (!list.length) return null;
    const key = { north: (s) => -s.c.z, south: (s) => s.c.z, east: (s) => s.c.x, west: (s) => -s.c.x }[side] || ((s) => Math.hypot(s.c.x - s.l.x, s.c.z - s.l.z));
    list.sort((a, b) => key(b) - key(a));
    return this.siteWords(list[0]);
  }
  siteWords(s) {
    const n = this.sites().filter((x) => x.lake === s.lake).length, side = s.l.ha >= 25 ? compass(s.c.x - s.l.x, s.c.z - s.l.z) : null;
    return { site: s.c, l: s.l, lake: s.lake, n, side, where: s.l.here ? ', on this water' : whereWords(s.l), name: side ? `the site on the ${side} shore of ${theWater(s.lake)}` : `the site on ${theWater(s.lake)}` };
  }
  // a site with a view: on a big lake's east shore (it looks west, down the water into the sunset), or its west shore
  viewSite() {
    const list = this.sites(9 * KM).filter((s) => s.l.ha >= 120 && !this.taken.has(s.lake) && !this.used.has(s.lake));
    const R = (s) => Math.sqrt((s.l.cells * CELL_M2) / Math.PI);
    const east = list.filter((s) => s.c.x - s.l.x > R(s) * 0.3), west = list.filter((s) => s.l.x - s.c.x > R(s) * 0.3);
    const pool = east.length ? east : west; if (!pool.length) return null;
    const s = pool[Math.floor(this.rng() * Math.min(4, pool.length))];
    this.used.add(s.lake);
    return { ...this.siteWords(s), side: east.length ? 'east' : 'west', sunset: !!east.length };
  }
  // a party's way in: lakes out from the landing over the portages (the water graph), two to four of them
  route() {
    const T = this.P.tasks, w = this.world, L = this.P.landingOf(this.ep);
    if (!T || !L) return null;
    const adj = T.graph(), names = [], lakes = [];
    let basin = T.basinOf(L.lake);
    const seen = new Set([basin]), first = w.lakeName(L.lake);
    if (first) { names.push(first); lakes.push(L.lake); }
    for (let k = 0; k < 4; k++) {
      const next = (adj.get(basin) || []).filter((e) => !seen.has(e.to)).map((e) => ({ e, p: w.portages[e.portage] })).filter((x) => x.p && x.p.launch && x.p.launch[1 - x.e.end]);
      if (!next.length) break;
      const pick = next[Math.floor(this.rng() * next.length)], lake = pick.p.launch[1 - pick.e.end].lake, nm = w.lakeName(lake);
      seen.add(pick.e.to); basin = pick.e.to;
      if (nm && !names.includes(nm)) { names.push(nm); lakes.push(lake); }
      if (names.length >= 4 && this.rng() < 0.6) break;
    }
    return names.length >= 2 ? { names, lakes } : null;
  }
}
// "Lake One, Lake Two and Lake Three"
const siteLake = (c) => (c && c.name ? String(c.name).replace(/\s*#\s*\d+$/, '') : null); // "Saganaga Lake #60": the forest's own number off
const listWords = (a) => { const b = a.map(theWater); return b.length <= 1 ? b.join('') : `${b.slice(0, -1).join(', ')} and ${b[b.length - 1]}`; };

// Each visitor's lines: [the opener, ...] and what each hint sounds like in their mouth. A hint returns { text, ring? }
// or null when the place has nothing for it.
const HINTS = {
  fish(H, v) {
    const h = H.fish(); if (!h) return null;
    const lake = theWater(h.l.name), fishN = FISH_NAME[h.sp], lure = FISH_LURE[h.sp];
    const t = {
      guide: `Yesterday I had a party on ${lake}${h.where}. ${cap(fishN)} ${h.sp === 'laketrout' ? 'down deep' : 'on the windward points at dusk'}: ${lure}.`,
      fishguide: `${cap(lake)}${h.where}: the ${fishN} are ${h.sp === 'laketrout' ? 'sitting deep on the cold side of the thermocline' : 'on the fifteen-foot break'}. ${cap(lure)}.${h.thick ? ' Thick this year.' : ''}`,
      trippers: `We just came off ${lake}. ${cap(fishN)} ${h.sp === 'smallmouth' ? 'off every rocky point in the afternoon' : 'at dusk, right by the campsite'}. ${cap(lure)}.`,
      oldtimer: `When I was a boy my dad took ${fishN} out of ${lake}${h.where}. The same trick still works: ${lure}.`,
    }[v.arch] || `${cap(fishN)} in ${lake}${h.where}. ${cap(lure)}.`;
    return { text: t, ring: h.ring };
  },
  fish2(H, v) { return HINTS.fish(H, v); },
  camp(H, v) {
    const c = H.camp(); if (!c) return null;
    const t = {
      family: `The kids loved ${c.name}${c.where}. A sandy landing and a rock to jump off. ${c.n > 1 ? `There are ${word(c.n)} sites on it; that one’s the pick.` : ''}`.trim(),
      trippers: `If it’s open, take ${c.name}${c.where}. Flat rock for the tent and the sunset straight down the lake.`,
      guide: `If the island sites are taken, try ${c.name}${c.where}. It’s high and breezy, so the bugs leave you be.`,
      returning: `Best night of the trip was ${c.name}${c.where}. Flat rock for the tent and a breeze to keep the bugs off.`, // content B
      scouts: `We put the whole crew on ${c.name}${c.where}: three tents, just, and a beach for the boys to swim off.`,
    }[v.arch] || `There’s a good site: ${c.name}${c.where}.`;
    return { text: t };
  },
  swim(H) {
    const l = H.water('loons'); if (!l) return null;
    return { text: `There’s a swimming rock on ${theWater(l.name)}${whereWords(l)}. The water’s warm enough by July, if you don’t think about it.` };
  },
  portage(H, v, n = 0) {
    const p = H.portage(n); if (!p) return null;
    const t = v.arch === 'ranger' ? `The ${p.rods}-rod portage from ${p.a} to ${p.b} is ${p.how}.` : `We were on the ${p.rods}-rod carry, ${p.a} to ${p.b}, this week. It’s ${p.how}.`;
    return { text: t, ring: p.ring };
  },
  portage2(H, v) { return HINTS.portage(H, v, 2); },
  rules(H) {
    const n = H.f.camps || 0;
    return { text: `Nine to a group and four canoes at most, fires in the grates only, and pack out what you pack in.${n >= 10 ? ` There are ${n >= 100 ? 'over a hundred' : `${Math.floor(n / 10) * 10}-odd`} sites within a day of here; you’ll find one.` : ''}` };
  },
  weather(H, v) {
    const w = H.weather(); if (!w) return null;
    if (!w.when) return { text: w.text };
    const t = {
      oldtimer: w.clearing ? `My knee says it’ll clear ${w.when}. It’s never wrong.` : `My knee says ${w.what} ${w.when}. Hasn’t been wrong since ’62.`,
      mail: w.clearing ? `Radio in town says it clears ${w.when}.` : `Radio in town says ${w.what} ${w.when}.${w.storm ? ' Get off the big water before it comes.' : ''}`,
      ranger: w.clearing ? `The forecast has it clearing ${w.when}.` : `Forecast has ${w.what} ${w.when}. ${w.storm ? 'Get off the water and away from the tall pines when it comes.' : 'Keep the tarp handy.'}`,
    }[v.arch] || `${cap(w.what)} ${w.when}.`;
    return { text: t };
  },
  moose(H) {
    const l = H.water('moose'); if (!l) return null;
    return { text: `At first light a cow moose and her calf come to feed in the shallows of ${theWater(l.name)}${whereWords(l)}. Go slow and stay downwind.`, ring: ringOf(l, 'moose') };
  },
  loons(H) {
    const l = H.water('loons'); if (!l) return null;
    return { text: `A pair of loons with a chick on ${theWater(l.name)}${whereWords(l)}. Give the little islands a wide berth.` };
  },
  light(H) {
    const l = H.water('eagle') || H.water('loons'); if (!l) return null;
    return { text: `Go out on ${theWater(l.name)} at the end of the day. The light comes in low across the water for about twenty minutes, and then it’s gone.` };
  },
  eagle(H) {
    const l = H.water('eagle'); if (!l) return null;
    return { text: `Bald eagles nesting on ${theWater(l.name)}${whereWords(l)}: the big white pine on the point. They’ll scold you if you stop under it.` };
  },
  owl(H) {
    const c = H.camp(); if (!c) return null;
    return { text: `Half the night a barred owl called at ${c.name}${c.where}. “Who cooks for you.” Lovely, if you’re not trying to sleep.` };
  },
  history(H) {
    const l = (H.f.deep || []).find((x) => !H.taken.has(x.name)) || H.water('eagle');
    if (!l) return null;
    return { text: `In ’58 we carried a wood-canvas Chestnut into ${theWater(l.name)}${l.depth ? `. It goes down ${fmtDepth(l.depth).replace('ft', 'feet')}` : ''}, and we fished it a week and never saw another soul.` };
  },
  route(H, v) {
    const r = v.party && v.party.route ? v.party : null; if (!r) return null;
    const rest = r.route.slice(1), n = r.nights;
    return { text: v.arch === 'guide' ? `I take a party in tomorrow: ${listWords(rest)}, ${word(n)} nights. Three canoes of dentists from ${v.city}.` : `We go in tomorrow: ${listWords(rest)}. ${cap(word(n))} nights, if the weather holds.` };
  },
  cafe(H) {
    const h = H.fish(); if (!h) return null;
    return { text: `The café’s paying for ${FISH_NAME[h.sp]} this week. They’re in ${theWater(h.l.name)}${h.where}, if you’ve the patience. Bring one in cold.`, ring: h.ring };
  },
  berries(H, v, n, P) {
    const doy = P.day.doy;
    if (doy >= 190 && doy <= 235) { const l = H.water('eagle') || H.water('loons'); return { text: `Blueberries are on in the burns${l ? ` along ${theWater(l.name)}` : ''}. Bring a pint in and I’ll make it into a pie.` }; }
    return { text: doy < 190 ? 'Blueberries come on in the burns about the middle of July. Then I make pies until I can’t look at one.' : 'The blueberries are done for the year. It’s apple from the store now, and nobody’s happy.' };
  },
  road(H) {
    const f = H.f;
    return { text: `${f.town || 'Town'}’s ${f.townKm ? `${miles(f.townKm)} miles` : 'a long way'} back down ${f.road || 'the road'}. Washboard past the gravel pit, so tie your canoe down twice.` };
  },
  dock(H) {
    const L = H.P.landingOf(H.ep), name = H.world.lakeName(L.lake) || 'the lake';
    return { text: `I caught a perch right off the dock! ${cap(theWater(name))} has the best perch. You have to be really quiet.` };
  },
  leeches() { return { text: 'There’s leeches under the flat rocks by the dock. I got eleven. One got in my sock.' }; },
};
const OPENERS = {
  guide: ['Morning.', 'Hey there.', 'Heading out?'], ranger: ['Afternoon.', 'Hello.', 'Good to see you.'], photographer: ['Oh, hello.', 'Hi.', 'Hello there.'],
  family: ['Hi!', 'Hello there.', 'Oh, hi.'], oldtimer: ['Sit down a minute.', 'Well, now.', 'Afternoon.'], crew: ['Hey.', 'Afternoon.', 'How’s it going.'],
  birder: ['Shh. Oh, it’s gone. Hello.', 'Hello!', 'Hi there.'], cook: ['Hi, hon.', 'Hello, dear.', 'Oh, hi.'], mail: ['Morning.', 'Afternoon.', 'Hey.'],
  trippers: ['Hey!', 'Hi.', 'Hey, how’s it going.'], fishguide: ['Morning.', 'Yep.', 'Hey.'], kid: ['Hi!', 'Hey! Hey!', 'Want to see my leeches?'],
};
// a greeting for the hour: no "Morning" after noon, no "Afternoon" before it or in the evening (as keeperLine does)
function opener(arch, h, F = null) {
  const all = OPENERS[arch] || ['Hello.'], fit = all.filter((w) => !(/^Morning/.test(w) && h >= 12) && !(/^Afternoon/.test(w) && (h < 12 || h >= 18)) && (!F || GROUND.ok(w, F)));
  return pickR(Math.random, fit.length ? fit : ['Hello.']);
}
const BYE = {
  guide: 'Paddle safe.', ranger: 'Have a good trip. Fires in the grates.', photographer: 'Keep your eyes open out there.', family: 'Have a lovely trip!', oldtimer: 'Go on, then. The lake won’t wait for you.',
  crew: 'Watch your step on the carries.', birder: 'Listen for the loons tonight.', cook: 'Come by the café, hon.', mail: 'See you up the road.', trippers: 'Maybe we’ll see you out there.', fishguide: 'Tight lines.', kid: 'Bye! Don’t step on the leeches!',
};
const THANKS = {
  guide: 'Thanks. That saves my week.', ranger: 'Much obliged. That’s one less trip for me.', photographer: 'That’s a keeper. Thank you.', family: 'Thank you so much! The kids were heartbroken.', oldtimer: 'You’re a good one. Here.',
  crew: 'Good. That saves us a day.', birder: 'Oh, thank you! I’d have wept.', cook: 'Bless you, hon.', mail: 'Saved me a trip. Thanks.', trippers: 'You’re a lifesaver.', fishguide: 'That’ll do. Thanks.', kid: 'Did he like them? Here, you can have some!',
};

// --- the conversation trees and the passing remarks (stream F) -------------------------------------------------------
// Who each is, in a word or two, over their line on the screen
const ROLE = { keeper: 'the keeper', guide: 'guide', ranger: 'ranger', photographer: 'photographer', family: 'with the kids', oldtimer: 'old-timer', crew: 'portage crew', birder: 'birder', cook: 'café cook', mail: 'mail carrier', trippers: 'tripper', fishguide: 'fishing guide', kid: 'with the leeches' };
const roleOf = (v, fig) => (v.keeper ? ROLE.keeper : v.extra ? v.who || '' : v.inParty ? (v.trip && v.trip.members[fig] && v.trip.members[fig].age === 'kid' ? 'their kid' : v.dir === 'in' ? 'going in' : 'coming out') : v.arch === 'family' && fig === 1 ? 'their kid' : ROLE[v.arch] || ''); // (gl-e: a party member, someone another module stands)
// the first time you meet them: who they are, in their words
const INTRO = {
  guide: (v) => `I’m ${v.first}. I guide out of ${v.vars.town}.`,
  ranger: (v) => `${v.first}, with the Forest Service. I look after the sites round here.`,
  photographer: (v) => `${v.first}. I take pictures for a magazine in ${v.vars.city}, when the light lets me.`,
  family: (v) => `We’re the ${v.last}s, up from ${v.vars.city}. This one’s been up since five.`,
  oldtimer: (v) => `${v.first}. I’ve fished these lakes since the fifties.`,
  crew: (v) => `${v.first}, ${v.vars.district} portage crew. We keep the carries open.`,
  birder: (v) => `${v.first}. I’m here for the birds, I’m afraid. Everyone else is here for the fish.`,
  cook: (v) => `I’m ${v.first}, hon. I cook at the café.`,
  mail: (v) => `${v.first}. I drive the mail up ${v.vars.road}.`,
  trippers: (v) => `I’m ${v.first}${v.figNames && v.figNames[1] ? `, and that’s ${v.figNames[1]}` : ''}. We go in tomorrow.`,
  fishguide: (v) => `${v.first}. I guide for fish. Walleye, mostly.`,
  kid: (v) => `I’m ${v.first}! I have a bucket of leeches!`,
};
const AGAIN = { kid: ['Hi again!', 'You came back!'], oldtimer: ['Back, are you?', 'Well, now.'], cook: ['Hello again, hon.'], birder: ['Oh, hello again.'] };
// about them: their lore, in turn ('route' and 'history' are their hints of those names, when the place has them)
const LORE = {
  guide: [(v) => `Twelve seasons out of ${v.vars.town}. Most of my parties have never held a paddle; by the third day they’re arguing about J-strokes.`, 'route', 'The trick is the first portage. Get them over it laughing and the rest of the week looks after itself.'],
  ranger: [(v) => `I patrol the ${v.vars.district} district: the sites, the latrines, the fire grates. Mostly the latrines.`, 'Most people do it right. The ones who don’t leave fish guts on the rocks and wonder why the bear came.', 'Nine to a group, four canoes at most. It’s not me being difficult. It’s the place staying wild.'],
  photographer: ['One good frame a day, if I’m lucky. The rest is mosquitoes and waiting.', 'I’m after a moose standing in the mist with the sun behind it. Six summers now.'],
  family: ['It’s the kids’ first time in. We’ll see if it’s their last.', 'route', (v) => `${v.vars.city}’s a long drive, but they slept the whole way. I didn’t.`],
  oldtimer: ['My father brought me up in ’52 in a wood-canvas Chestnut. There were motorboats on half these lakes then.', 'history', 'I don’t paddle the big water any more. I sit here and tell people where the fish are. Most of them don’t listen.'],
  crew: [(v) => `We clear the ${v.vars.district} portages: blowdown, washouts, the odd beaver dam. Crosscut saws only, in the wilderness.`, 'Eight days in, six out. You get used to the bugs. No, you don’t.'],
  birder: ['Two hundred and eleven species for Minnesota. A boreal owl would make it twelve.', 'Listen at dusk for the white-throated sparrow: “Old Sam Peabody, Peabody.” Once you’ve heard it you’ll hear it everywhere.'],
  cook: ['Nine summers at the café. The walleye on the menu is whatever you lot bring in.', 'Saturday’s pie day. Blueberry when they’re on, apple when they’re not, and everyone complains either way.'],
  mail: [(v) => `Three days a week up ${v.vars.road} and back. Washboard the whole way.`, 'I know every dog between here and town by name. Not all of them like me.'],
  trippers: ['route', 'Our first time this far in. We practised the portages in the back yard with the canoe on our heads. The neighbours loved it.'],
  fishguide: ['Twenty years on these lakes. I could find the fish blindfolded; it’s the clients who need the glasses.', 'Fish follow the wind and the light. Learn those and you won’t need a guide. Don’t tell anyone I said so.'],
  kid: ['I’m going to catch the biggest fish in the whole lake. Grandpa said.', 'I named one of my leeches Gerald. He’s the long one.'],
};
const NO_MORE = { kid: 'That’s all I know. Do you want to see my leeches again?', oldtimer: 'That’s the lot. The rest you find out on the water, like I did.' };
const NO_SELF = { oldtimer: 'Oh, I could go on. Another time.', kid: 'That’s everything about me.' };
// what they say as you pass: their own, and the hour's and the weather's
const REMARKS = {
  guide: ['Cross the big water before the wind comes up.', 'Good day for it, if you’re going in.', 'Watch the big stretches after noon.'],
  ranger: ['Fires in the grates only, mind.', 'Nice to see a proper pack.', 'Hang your food tonight.', 'Somebody left cans and glass in a fire grate. Pack it out, people.'],
  photographer: ['The light’s all wrong today.', 'Did you hear the loons last night?', 'Shh. A chickadee, on the rail.'],
  family: ['Don’t touch that, honey.', 'Have you been out long?', 'Is it always this buggy?'],
  oldtimer: ['Sit a minute, if you’ve a minute.', 'Hm. Another one going in.', 'Fish are biting, if you know how.'],
  crew: ['Watch the third step on that trail. It’s loose.', 'Blowdown on every carry this week.', 'Mind the mud.'],
  birder: ['Was that a veery? Did you hear it?', 'Oh! A Blackburnian. No. Gone.', 'Boreal chickadee by the dock this morning.'],
  cook: ['Wipe your boots, dear.', 'Pie’s Saturday, hon.', 'You look hungry.'],
  mail: ['Washboard all the way up.', 'Nothing for you today, I’m afraid.', 'Road’s dusty.'],
  trippers: ['Going in, or coming out?', 'Have you done the long carry?', 'How’s the water out there?'],
  fishguide: ['They’re on the reefs at dusk.', 'Jigs or spoons?', 'Wind on the point, fish on the point.'],
  kid: ['I have leeches!', 'Do you want to see my leeches?', 'I caught a perch!'],
};
// a hook: muttered when they have something to ask and have not asked it yet
const HOOK = {
  guide: 'Short a paddle, and a party at six. Hm.', ranger: 'Somebody has to get that note out there…', photographer: 'One picture short. One.', family: 'We’ll never find it now…',
  oldtimer: 'I owe a letter I can’t carry myself any more.', crew: 'The saw’s gone dull, and the file’s up the road.', birder: 'How could I leave it behind…', cook: 'No flour, and Saturday’s pie day.',
  mail: 'One sack too many for the truck.', trippers: 'Rookie move, leaving it behind.', fishguide: 'Out of leeches, with a party at six.', kid: 'Grandpa forgot his leeches!',
};
const ACCEPT = { guide: 'Good. I owe you one.', ranger: 'Much obliged.', photographer: 'Wonderful. Thank you.', family: 'Oh, would you? Thank you!', oldtimer: 'Good. It’ll make their week.', crew: 'Good. Saves us a day.', birder: 'Oh, thank you!', cook: 'You’re a dear.', mail: 'Saves me a trip.', trippers: 'You’re a lifesaver.', fishguide: 'Good.', kid: 'Yay! Thank you!' };
const LATER = { kid: 'Okay… but soon?', oldtimer: 'It’s waited forty years. It’ll wait.', cook: 'No trouble, hon.' };
const NO_TASK = { kid: 'Never mind! Grandpa found them.', oldtimer: 'No, no. It’ll keep.' };
// two of a pair between themselves: [figure, words], in turn (family: 0 the parent, 1 the child)
const PAIRS = {
  trippers: [[[0, 'Did you pack the coffee?'], [1, 'You packed the coffee.']], [[0, 'How many portages tomorrow?'], [1, 'Don’t ask. Just carry.']], [[1, 'Think the wind will lie down?'], [0, 'It always does. Eventually.']]],
  family: [[[1, 'Can we get a lure? Please?'], [0, 'One lure. One.']], [[1, 'Is there a bathroom in the woods?'], [0, 'The whole woods is the bathroom, honey.']], [[1, 'I want to see a moose.'], [0, 'Then you’ll have to be very quiet.']]],
};
// content B: the four kinds of talk-visitors.js joined to the tables above, and a second farewell for the twelve (no
// line said twice in a visit)
for (const [k, V] of Object.entries(VISITORS)) {
  ROLE[k] = V.role; OPENERS[k] = V.openers; INTRO[k] = V.intro; AGAIN[k] = V.again; LORE[k] = V.lore; REMARKS[k] = V.remarks; BYE[k] = V.bye;
  if (V.hook) HOOK[k] = V.hook;
  if (V.accept) ACCEPT[k] = V.accept;
  if (V.later) LATER[k] = V.later;
  if (V.thanks) THANKS[k] = V.thanks;
  if (V.pairs) PAIRS[k] = V.pairs;
}
Object.assign(HINTS, VISITOR_HINTS);
const BYE2 = {
  guide: 'Keep your bow into the waves.', ranger: 'Leave it the way you found it.', photographer: 'If you see a moose, think of me.', family: 'Say goodbye, kids!', oldtimer: 'Mind the wind, now.',
  crew: 'If you see blowdown, tell the counter.', birder: 'Keep an ear out for the owls.', cook: 'Eat something hot tonight, dear.', mail: 'Drive safe on the washboard.', trippers: 'See you on the water.', fishguide: 'Fish the wind.', kid: 'Bye! Bye! Bye!',
};
for (const k of Object.keys(BYE)) if (!Array.isArray(BYE[k])) BYE[k] = [BYE[k], BYE2[k] || 'Good paddling.'];
const NO_MORE2 = ['That’s about all I know.', 'That’s the lot, I think.', 'Nothing else comes to mind.'];
// the keeper's words by manner: what they ask you, who they are, what they say over the counter while you browse
const KEEPER_ASK = { warm: 'What can I get you, dear?', dry: 'What’ll it be?', gruff: 'Yep?', 'old hand': 'Well, now. What do you need?', keen: 'Hi! What can I help with?', precise: 'How can I help?' };
const KEEPER_SELF = {
  warm: 'Twenty-odd summers behind this counter. Winters I knit and listen to the ice.', dry: 'I came up for one summer in ’98. The summer’s still going.', gruff: 'Born here. I’ll die here. Not today, though.',
  'old hand': 'Forty years. I sold the first Kevlar canoe on this road, and the man sank it in a week.', keen: 'It’s my first summer! I’m at the university in Duluth the rest of the year.', precise: 'Twenty years with the Forest Service, then this. The trails are the same; the paperwork is worse.',
};
const KEEPER_IDLE = {
  warm: ['Holler if you need anything, dear.', 'Coffee’s on, if you want a cup.'], dry: ['Take your time. The lake isn’t going anywhere.', 'Browsing is free. So far.'], gruff: ['Shelves are labelled.', 'Mm.'],
  'old hand': ['That shelf’s been there since ’71. So have I.', 'Ask if you can’t find it.'], keen: ['Let me know if you need help finding anything!', 'The new spoons just came in!'], precise: ['Everything’s priced. Ask if it isn’t.', 'Ask if you can’t find something.'],
};
// a task's words in the tree: the choice that hands it over, and the line about how it is going
function doneChoice(t) {
  if (t.kind === 'item') return `I found the ${t.label}.`;
  if (t.kind === 'photo') return 'Here’s the photo.';
  if (t.kind === 'fetch') return `Here’s ${t.short || 'it'}.`;
  return /^You find/.test(t.left || '') ? `I found ${t.short || 'it'}.` : 'It’s delivered.';
}
function doneRemark(t) {
  if (t.kind === 'item') return `You found the ${t.label}!`;
  if (t.kind === 'photo') return 'Did you get the picture?';
  if (t.kind === 'fetch') return `Is that ${t.short || 'it'}? Bring it here!`;
  return /^You find/.test(t.left || '') ? `You found ${t.short || 'it'}!` : 'Did it get there all right?';
}
const statusWords = (t) => ({ fetch: `Any luck at ${t.toPlace}?`, npc: `Still got ${t.short || 'it'}? No rush.`, item: `Did you find the ${t.label}? It’s at the site, I’m sure of it.`, photo: 'Any luck with the picture?' }[t.kind] || 'No rush.');
const aboutChoice = (t) => (t.kind === 'item' ? `About the ${t.label}…` : t.kind === 'photo' ? 'About the picture…' : `About ${t.short || 'the errand'}…`);

// (the game-loop playthrough) a visitor's task that would send you where a notice already does, or to a campsite a party
// holds today: not asked
function spotClash(T, r) {
  const sp = T && r && typeof T.spotOf === 'function' ? T.spotOf(r.fields) : null;
  return !!(sp && (T.spotTaken(sp.x, sp.z) || (sp.camp && T.partyHolds(sp.camp))));
}
// What each one asks of you, and the words for it: make(people, person) → { kind, fields } | Promise of one | null
const ASKS = {
  fetch(P, v, c) {
    const thing = { guide: ['a spare paddle', 'the paddle'], crew: ['a new saw file', 'the saw file'], cook: ['two sacks of flour', 'the flour'], fishguide: ['a cooler of leeches', 'the leeches'], photographer: ['a roll of slide film', 'the film'] }[v.arch] || null;
    const f = fetchFields(P.tasks, { ...c, band: 'medium' }, { thing, ranges: [2, 22], sign: v.name, forWhom: 'me', lead: { guide: 'My party’s short a paddle.', crew: 'The saw’s gone dull.', cook: 'We’re out of flour, and Saturday’s pie day.', fishguide: 'I’m out of leeches and I’ve got a party at six.', photographer: 'My film came up on the wrong truck.' }[v.arch] });
    if (!f) return null;
    f.title = { guide: 'A paddle for the guide', crew: 'A file for the crew’s saw', cook: 'Flour for the café', fishguide: 'Leeches for the guide', photographer: 'The photographer’s film' }[v.arch] || f.title;
    return { kind: 'fetch', fields: f, ask: { guide: `My party’s short a paddle. ${f.toKeeper} at ${f.toPlace} has one for me. Could you fetch it?`, crew: `The crosscut saw’s gone dull. ${f.toKeeper} at ${f.toPlace} is holding a new file for us. Fetch it?`, cook: `We’re out of flour and Saturday’s pie day. ${f.toKeeper} at ${f.toPlace} has two sacks for me. Would you?`, fishguide: `I’m out of leeches and I’ve a party at six. ${f.toKeeper} at ${f.toPlace} has a cooler for me. Bring it?`, photographer: `My film came up on the wrong truck: ${f.toKeeper} at ${f.toPlace} has it. Would you bring it down?` }[v.arch] || `${f.toKeeper} at ${f.toPlace} has ${f.thing} for me. Would you fetch it?` };
  },
  letterOutfitter(P, v, c) {
    const tg = fetchTarget(P.tasks, { ...c }, [3, 30]);
    const road = !!tg && tg.hops == null;
    if (!tg) return null;
    const to = P.tasks.landing(tg.e.ep), op = outfitterProfile(tg.e.ep, P.world), keeper = op && op.keeper ? op.keeper.name : 'the keeper';
    const km = +(tg.d / KM).toFixed(1), old = v.arch === 'oldtimer';
    const thing = old ? `a letter for ${keeper}` : `the last of the mail for ${to.place}`, short = old ? 'the letter' : 'the mail';
    const way = tg.hops == null ? 'up the road' : tg.hops === 0 ? 'on this water' : `${word(tg.hops)} ${tg.hops === 1 ? 'portage' : 'portages'} over`;
    return { kind: 'npc', fields: { to: tg.e.ep, toName: to.name, toPlace: to.place, thing, short, km, road, base: old ? 12 : 10, title: old ? `A letter for ${keeper}` : `The mail for ${to.place}`, text: `${old ? `A letter for ${keeper}, an old friend, at ${to.name}` : `The mail sack for ${to.name}`} (${to.place}, ${way}). Hand it over at their counter.`, sign: v.name, left: old ? `${keeper} reads the letter twice and laughs out loud.` : `${keeper} takes the mail and signs for it.`, hint: { x: to.x, z: to.z, r: 600 }, gift: old ? 'lure:daredevle' : null },
      ask: old ? `I owe ${keeper} at ${to.place} a letter, ${way}. Forty years we’ve been writing. Would you take it?` : `I’ve one more sack for ${to.place}, ${way}, and the truck’s full. Could you run it over?` };
  },
  letterSite(P, v, c) { return siteErrand(P, v, c, 'ranger'); },
  deliverSite(P, v, c) { return siteErrand(P, v, c, 'kid'); },
  async lost(P, v, c) {
    const k = KINDS.item; if (!k || !k.make) return null;
    let f = null;
    for (const band of v.arch === 'birder' ? ['local', 'medium'] : ['medium', 'local', 'far']) { f = await k.make(P.tasks, { ...c, band, board: [] }); if (f && P.tasks.pastNotice && P.tasks.pastNotice({ kind: 'item', ...f }, k)) f = null; if (f) break; } // (r4 loopfix: none past the edge)
    if (!f) return siteErrand(P, v, c, 'lost');
    const what = { locket: 'Grandma’s locket', 'dry bag': 'the blue dry bag', paddle: 'the spare paddle' }[f.label] || `the ${f.label}`, rest = String(f.text || '').replace(/^[^.]*\.\s*/, '');
    const lead = { family: `Our youngest left ${what} at a campsite, and there were tears all the way back.`, trippers: `We left ${what} behind at our last site. Rookie move.`, birder: `I set ${what} down at a campsite and paddled off without it.` }[v.arch] || `We left ${what} behind.`;
    const whose = { family: `The ${v.last}s’`, trippers: 'The trippers’', birder: 'The birder’s' }[v.arch] || 'A';
    return { kind: 'item', fields: { ...f, title: `${whose} ${f.label}`, text: `${lead} ${rest}`, sign: v.name, gift: v.arch === 'trippers' ? 'lure:silverminnow' : null },
      ask: `${lead} ${rest} Could you look for it?` };
  },
  async photo(P, v, c) {
    const k = KINDS.photo; // stream B's camera notices, when they are in the build
    if (k && typeof k.make === 'function') {
      try {
        const f = await k.make(P.tasks, { ...c, band: 'medium', board: [] });
        if (f && !(P.tasks.pastNotice && P.tasks.pastNotice({ kind: 'photo', ...f }, k))) return { kind: 'photo', fields: { ...f, sign: v.name }, ask: `I’m short one picture for the magazine: ${String(f.title || 'a photo').toLowerCase()}. ${f.text || ''} Would you take it for me?` };
      } catch (e) { console.warn('people: the photo notice', e); }
    }
    return ASKS.fetch(P, v, c); // no camera in the build yet: the film from another outfitter
  },
};
// gl-e: a party coming out left a thing at their own last site (the sweep's site for their last stay)
ASKS.partyLost = (P, v, c) => {
  const S = P.sched, p = v.trip; if (!S || !p || !p.stays.length) return null;
  const st = p.stays[p.stays.length - 1], i = S.block(st.start).site.get(st), site = i != null && i >= 0 ? P.world.campsites[i] : null;
  if (!site) return null;
  const id = S.stayLake(st), lake = id ? P.world.lakeName(id) : null, l = id ? P.world.lakes[id - 1] : null; if (!lake) return null;
  const side = l && l.cells >= 2500 ? compass(site.x - l.cx, site.z - l.cz) : null, name = side ? `our site on the ${side} shore of ${theWater(lake)}` : `our site on ${theWater(lake)}`;
  const r = seeded(hashKey(p.id), 0x1057), [thing, short] = pickR(r, [['a fillet knife in a leather sheath', 'the knife'], ['a blue enamel coffee pot', 'the coffee pot'], ['a folding saw', 'the saw'], ['a fly box', 'the fly box'], ['a red water bottle', 'the bottle']]);
  const km = +(Math.hypot(site.x - c.landing.x, site.z - c.landing.z) / KM).toFixed(1), lead = `We left ${thing} at ${name}, last night.`;
  return { kind: 'npc', fields: { site: { x: site.x, z: site.z, lake }, thing, short, km, base: 12, title: `The ${v.last}s’ ${short.replace(/^the /, '')}`, text: `${lead} By the fire grate, we think.`, sign: v.first, left: `You find ${thing} on the rock by the fire grate.`, hint: P.tasks && typeof P.tasks.hintFor === 'function' ? P.tasks.hintFor(id, site) : null },
    ask: `${lead} By the fire grate, we think. If you’re going that way, could you bring it back here?` };
};
// what party members say about themselves, by the kind of party (nothing about a place: that is their trip's)
const PARTY_LORE = {
  pair: ['Every summer since college. The canoe’s older than our marriage.', 'One of us packs too much and one of us packs too little. It works out.'],
  friends: ['Same four of us for nine years. Same arguments about the map.', 'Somebody always forgets the coffee. This year it was me.'],
  family: ['The kids paddle now. Well, they hold paddles.', 'We started coming when the youngest was three. She carries her own pack now.'],
  group: ['Getting nine people over a portage is a whole science.', 'The first day they complain. The last day they don’t want to leave.'],
  solo: ['Just me. I like the quiet, and nobody argues about where to camp.', 'People ask if I get lonely. The loons talk enough for two.'],
};
async function siteErrand(P, v, c, who) {
  const H = new HintWriter(P, c.ep, c.rng);
  // an errand worth the paddle, to a site in the wilderness you can get to in its days (the edge round: tasks.js pastNotice)
  let s = null; for (let k = 0; k < 6 && !s; k++) { s = H.camp(k < 4 ? 1500 : 600); if (s && P.tasks.pastNotice({ kind: 'npc', from: c.ep, site: { x: s.site.x, z: s.site.z, lake: s.site.lake }, lakeId: s.site.lake })) s = null; }
  if (!s) return null;
  const km = +(Math.hypot(s.site.x - c.landing.x, s.site.z - c.landing.z) / KM).toFixed(1);
  if (who === 'lost') {
    const [thing, short, lead] = { family: ['a stuffed moose', 'the moose', 'Our youngest left her stuffed moose at'], trippers: ['a fillet knife in a leather sheath', 'the knife', 'We left the fillet knife at'], birder: ['a pair of binoculars', 'the binoculars', 'I set my binoculars down at'] }[v.arch] || (VISITORS[v.arch] && VISITORS[v.arch].lost) || ['a mug', 'the mug', 'We left a mug at'];
    const whose = { family: `The ${v.last}s’`, trippers: 'The trippers’', birder: 'The birder’s', returning: 'The paddlers’', scouts: 'The Scouts’' }[v.arch] || 'A';
    return { kind: 'npc', fields: { site: { x: s.site.x, z: s.site.z, lake: s.lake }, thing, short, km, base: 12, title: `${whose} ${short.replace(/^the /, '')}`, text: `${lead} ${s.name}${s.where}. Somewhere by the fire grate, we think.`, sign: v.name, left: `You find ${thing} on the rock by the fire grate.`, hint: H.P.tasks.hintFor(s.l.id, s.site), gift: v.arch === 'trippers' ? 'lure:silverminnow' : null },
      ask: `${lead} ${s.name}${s.where}. Could you look for ${v.arch === 'birder' ? 'them' : 'it'}, if you’re going that way?` };
  }
  if (who === 'kid') {
    return { kind: 'npc', fields: { site: { x: s.site.x, z: s.site.z, lake: s.lake }, thing: 'a bucket of leeches', short: 'the leeches', km, base: 6, title: 'Leeches for Grandpa', text: `Grandpa’s camped at ${s.name}${s.where}, and he forgot his leeches. He’s the one with the pipe.`, sign: v.name, left: `Grandpa takes the bucket, puffs his pipe and says to thank ${v.name}.`, hint: H.P.tasks.hintFor(s.l.id, s.site), gift: 'leeches' },
      ask: `Grandpa’s camped at ${s.name}${s.where}, and he forgot his leeches! Can you take him the bucket? Please?` };
  }
  return { kind: 'npc', fields: { site: { x: s.site.x, z: s.site.z, lake: s.lake }, thing: 'the ranger’s note', short: 'the note', km, base: 10, title: `A note for ${s.lake}`, text: `A bear has been at the packs at ${s.name}${s.where}. Tack the ranger’s note up at the latrine for whoever camps there next.`, sign: v.name, left: 'You tack the ranger’s note up by the latrine: “Bear in the area. Hang your food.”', hint: H.P.tasks.hintFor(s.l.id, s.site) },
    ask: `A bear’s been into the packs at ${s.name}${s.where}. I can’t get there this week. Would you tack a note up at the latrine?` };
}

// --- the people --------------------------------------------------------------------------------------------------------
// content B: arcs (ep → { b: beats done, at: the day of the last }), word (ep → { week, n }: the week's word told so far),
// advised (advice id → the day it was given), deal (ep → the price there, ×), secret (ep → the site pencilled), topics
// (key → lines told), mem (talk-memory.js), visits (ep → the days you have talked to the keeper there)
// gl-e (v 2): met (party id → { abs, ep, where, exit, told }: the parties you talked to in a store, who know you out there;
// pruned a week after their trip ends). A v 1 save loads with met {}.
const blankState = () => ({ v: 2, talked: {}, tasks: {}, paid: {}, gifts: {}, names: {}, told: [], chat: {}, asked: {}, arcs: {}, word: {}, rumoured: {}, advised: {}, deal: {}, secret: {}, topics: {}, visits: {}, mem: null, met: {}, moved: 1 });
// glf-3: the game-loop round moved four hand keepers to the host that serves their old landing (outfitters.js
// KEEPER_FROM: Leon 14 → 16, Arvid 54 → 51, Lise 55 → 64, Ruth 30 → 31). What a save holds of them under the old landing
// (their arc, deal, secret site, the days you talked, the week's word, what they told you, the talk with them) moves
// to the new host once (s.moved); where the new host already has some, the further arc and the rest of the new host's
// own stay. The old landing is a trailhead now, so nothing is left there for a generated keeper to inherit.
export function moveKeepers(s) {
  if (!s || s.moved) return false;
  const has = (m, k) => m && Object.prototype.hasOwnProperty.call(m, k);
  const take = (m, from, to, better = null) => {
    if (!m || !has(m, from)) return;
    if (!has(m, to) || (better && better(m[from], m[to]))) m[to] = m[from];
    delete m[from];
  };
  for (const [to, from] of Object.entries(KEEPER_FROM)) {
    take(s.arcs, from, to, (a, b) => (a && a.b) > (b && b.b));
    for (const k of ['word', 'deal', 'secret', 'chat', 'rumoured']) take(s[k], from, to);
    take(s.visits, from, to, (a, b) => Array.isArray(a) && Array.isArray(b) && a.length > b.length);
    for (const k of Object.keys(s.topics || {})) if (k.startsWith(`${from}:`)) take(s.topics, k, `${to}:${k.slice(String(from).length + 1)}`);
    for (const m of ['talked', 'tasks', 'paid', 'gifts', 'names', 'asked']) for (const k of Object.keys(s[m] || {})) {
      if (k === `keeper:${from}` || k.startsWith(`keeper:${from}#`)) take(s[m], k, `keeper:${to}${k.slice(`keeper:${from}`.length)}`);
    }
    if (s.mem) for (const k of ['greet', 'heard']) take(s.mem[k], from, to);
  }
  s.moved = 1;
  return true;
}
const HEAD_V = new THREE.Vector3(), TOP_BOX = new THREE.Box3();
export class People {
  constructor({ world, scene, player, day, hud, tasks, outfitter = null, profile = null, weather = null, registry = null, mat }) {
    this.world = world; this.scene = scene; this.player = player; this.day = day; this.hud = hud; this.tasks = tasks; this.outfitter = outfitter; this.profile = profile; this.weather = weather; this.registry = registry;
    this.bodies = [];
    for (let i = 0; i < POOL; i++) this.bodies.push(new Body(mat, scene, i));
    this.rosters = new Map();   // ep -> the people settled there while you are near
    this.focus = null;          // { person, key: 'E' | 'Q', fig } the one you face
    this.qFocus = null;         // at the counter: the keeper, Q's (whoever else has E)
    this.claimsE = false;       // outfitter.js: a visitor takes E from the hotspot you also stand at
    this.onParty = null;        // later: (party) when a visitor's party puts in
    // round A-F: the parties out there (parties.js, party-camps.js). extra(): the party figures to draw this frame,
    // [{ person, fig, f, d }] with person from partyPerson(party), drawn from the same pool, nearest first with a
    // store's; partyWord(person, fig): what E on one of them says (a bark: their talk trees are a later phase)
    this.extra = null; this.partyWord = null; this.partyPeople = new WeakMap(); // (by the party itself: a new season makes new parties)
    this.names = new NameBook(() => this.today + (this.day ? this.day.hours : 0) / 24); // one name per person met at once
    for (const n of STAFF) this.names.reserve(n);
    for (const ep of OUTFITTER_EPS) { try { const k = outfitterProfile(ep, world); if (k && k.keeper) this.names.reserve(k.keeper.first); } catch { /* a world without it */ } }
    this.preparing = new Map(); // person key -> the promise writing up their task
    this.checkT = 0;
    this.quiet = null;          // () => true while something else owns the keys (the camera raised: stream B)
    this.dialogue = null;       // stream F: dialogue.js, set by main.js (barks by the speaker's head, the conversations)
    this.clock = 0;             // seconds of play, for the remarks' spacing
    this.roomEp = null; this.roomT = 0; // the store you are in, and how long you have been inside it
    // content B: the keepers as people, what they remember of you, and nothing said twice in a visit
    this.chars = new Map();      // ep -> the keeper's character (charOf)
    this.wordCache = new Map();  // "ep:week" -> the week's word there
    this.mem = new Memory(this); // talk-memory.js: your trips, catches and jobs this season
    this.said = new Set(); this.visitLines = []; this.kTalked = new Set(); this._visit = undefined;
    this.trip = null; this.fishing = null; this.inventory = null; this.uniquesOf = null; // attach() (main.js content B)
    this.s = this.load();
    // gl-e: the parties' schedule (attachParties: parties.js, party-moves.js), the smart objects, the ground outside a
    // store, who listens to the talk (onTalk), and the people others stand in a store (extraAt)
    this.sched = null; this.moves = null; this.ground = null;
    this.smart = new Smart({ day, seed: () => (this.sched ? this.sched.seed : 0) });
    this.talkFns = []; this.extrasAt = new Map(); this.storeSmart = new Map(); this.lots = new Map(); this.trailheadOf = null; this.smartT = 0; this.lastClock = null; this.partyT = 0;
    this.grounding = GROUND;
    if (profile && profile.onChange) profile.onChange((what) => { if (what === 'season') this.reset(); });
    // the visitors' words on the map, with the keepers' (hud.js reads outfitter.toldHints)
    if (outfitter && typeof outfitter.toldHints === 'function' && !outfitter.toldHints.people) {
      const base = outfitter.toldHints.bind(outfitter);
      const both = () => [...base(), ...this.toldHints()];
      both.people = true;
      outfitter.toldHints = both;
    }
  }

  // --- saved state: who you have talked to, the tasks they gave, the words on the map --------------------------------
  load() {
    const s = save.read(NS);
    const o = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
    const out = s && (s.v === 1 || s.v === 2) ? { v: 2, moved: s.moved ? 1 : 0, met: o(s.met), talked: s.talked || {}, tasks: s.tasks || {}, paid: s.paid || {}, gifts: s.gifts || {}, names: s.names || {}, told: Array.isArray(s.told) ? s.told : [], chat: s.chat || {}, asked: s.asked || {},
      arcs: o(s.arcs), word: o(s.word), rumoured: o(s.rumoured), advised: o(s.advised), deal: o(s.deal), secret: o(s.secret), topics: o(s.topics), visits: o(s.visits), mem: s.mem && s.mem.v === 1 ? s.mem : null } : blankState(); // (an older save: the content B fields start empty)
    if (moveKeepers(out)) save.write(NS, out); // glf-3: once, the moved keepers' talk to their new host
    return out;
  }
  write() { save.write(NS, this.s); }
  reset() { this.s = blankState(); this.weekCache = null; this.rosters.clear(); this.names.clear(); this.preparing.clear(); this.chars.clear(); if (this.mem) this.mem.reset(); this.write(); }

  get today() { const d = this.day; return absDay(d.year, d.doy); }
  get week() { return Math.floor(this.today / 7); }
  // content B: what the memory and the arcs read (main.js): the trip (its log and the logbook), the catch log, the loons,
  // the inventory (a pint of berries in reach) and stream C's uniques (a one-of-a-kind given into a hand), each optional
  attach({ trip = null, fishing = null, loons = null, inventory = null, uniques = null } = {}) {
    this.trip = trip; this.fishing = fishing; this.inventory = inventory;
    this.uniquesOf = typeof uniques === 'function' ? uniques : () => uniques;
    this.mem.attach({ trip, fishing, loons });
  }
  get uniques() { try { return (this.uniquesOf && this.uniquesOf()) || null; } catch { return null; } }
  // the price at ep's counter, ×: 0.9 once a keeper's arc has given you their discount (main.js wraps shop.priceMul)
  dealAt(ep) { const d = this.s.deal[Number(ep)]; return Number.isFinite(d) && d > 0 ? d : 1; }
  // the named lake a point is on: the campsite record's own name, the nearest water cell's lake, else the lake whose
  // round it is in (f: an outfitter's placeFacts, whose lakes it must be one of)
  lakeAt(x, z, f = null, site = null) {
    const w = this.world, own = siteLake(site);
    if (own && (!f || f.lakes.some((l) => l.name === own))) return own;
    const id = this.tasks && typeof this.tasks.lakeNear === 'function' ? this.tasks.lakeNear(x, z, 6) : 0;
    if (id) { if (f) { const l = f.lakes.find((q) => q.id === id); if (l) return l.name; } else { const n = w.lakeName(id); if (n) return n; } }
    let best = null, bd = 150;
    if (f) { for (const l of f.lakes) { const d = Math.hypot(l.x - x, l.z - z) - Math.sqrt(((l.cells || 0) * CELL_M2) / Math.PI); if (d < bd) { bd = d; best = l.name; } } return best; }
    for (const l of w.lakes) {
      if (!l || !l.name || !(l.cells >= 200) || Math.abs(l.cx - x) > 6000 || Math.abs(l.cz - z) > 6000) continue;
      const d = Math.hypot(l.cx - x, l.cz - z) - Math.sqrt((l.cells * CELL_M2) / Math.PI); if (d < bd) { bd = d; best = w.lakeName(l.id) || l.name; }
    }
    return best;
  }
  landingOf(ep) { const o = this.outfitter, l = o && o.landings ? o.landings.find((x) => x.ep === Number(ep)) : null; return l || (this.tasks ? this.tasks.landing(Number(ep)) : null); }

  // --- who is at a store -------------------------------------------------------------------------------------------
  // The keeper, and this week's visitors in their months and hours, with where each stands or sits (in world metres)
  roster(ep, L = storeLayout(ep)) {
    if (!L) return [];
    const op = outfitterProfile(ep, this.world), out = [];
    out.push(this.keeperOf(ep, L, op));
    for (const v of this.extraPeople(ep, L)) out.push(v); // gl-e: someone another module stands here (extraAt)
    for (const v of this.visitorsOf(ep, L, op)) if (this.inHours(v)) out.push(v); // (gl-e: the week's people, each in their hours)
    for (const v of this.partyVisitorsOf(ep, L)) out.push(v); // gl-e: the parties going in and coming out, by the schedule
    out.at = { y: L.floorY, x: L.centre.x, z: L.centre.z, dk: L.dockDeck ? L.dockDeck.y : null }; // the store they were placed in (follow(): built again since)
    out.partySig = this.partySig(ep);
    for (const v of out) if (!v.keeper && !v.party && v.figNames) this.keepNames(v, v.key);
    return out;
  }
  // A store built again on new ground (props.js stepOutfitters: a LiDAR chunk in or out under it) can stand at another
  // floor, and the people placed in the old one stayed at its height, floating over the new floor or sunk into it (the
  // owner: "people are floating"). They are moved by what the store moved.
  follow(list, L) {
    const at = list && list.at;
    if (!at || !L) return;
    const dy = L.floorY - at.y, dx = L.centre.x - at.x, dz = L.centre.z - at.z;
    if (Math.abs(dy) < 1e-3 && Math.abs(dx) < 1e-3 && Math.abs(dz) < 1e-3) return;
    // (r2 2 verify: only what stands on the store moves with its floor; one in the yard or on the dock stays on the ground
    // or the deck there as it is now. All had been moved by the floor's step: a yard walker raised 0.6 m with it walked on
    // in the air to the end of their walk, 20 s and more, over 0.6 m off the ground)
    const fr = L.axes ? this.frameOf(L) : null, dk = L.dockDeck ? L.dockDeck.y : null;
    const onStore = (q) => { if (!fr) return true; const c = fr.ab(q.x, q.z); return Math.abs(c.a) < 3.4 && c.b < 6.2 && c.b > -4.4; };
    const move = (q) => {
      const st = onStore(q); q.x += dx; q.z += dz;
      if (st) q.y += dy;
      else if (Number.isFinite(at.dk) && Number.isFinite(dk) && Math.abs(q.y - at.dk) < 0.06) q.y = dk;
      else { const y = this.groundAt(L, q.x, q.z); if (Number.isFinite(y)) q.y = y; }
    };
    for (const v of list) for (const f of v.figs) for (const q of [f, f.goal, ...(f.path || [])]) if (q) move(q);
    list.at = { y: L.floorY, x: L.centre.x, z: L.centre.z, dk };
  }
  // Nobody stands on the air: one standing still in a store's yard (off its floor, its porch and its dock) over the ground
  // as drawn, placed before it was in or at a guessed height, is set down on it.
  seat(list, L) {
    if (!list || !L || !L.axes || !this.ground) return;
    const fr = this.frameOf(L), dk = L.dockDeck ? L.dockDeck.y : null;
    for (const v of list) for (const f of v.figs) {
      if ((f.path && f.path.length) || (f.spec && f.spec.pose !== 'stand')) continue;
      const c = fr.ab(f.x, f.z);
      if (Math.abs(c.a) < 3.6 && c.b < 6.4 && c.b > -4.6) continue;
      if (Number.isFinite(dk) && Math.abs(f.y - dk) < 0.1) continue;
      if (this.world.shoreAt && this.world.shoreAt(f.x, f.z) < 0.3) continue; // (a boat, a dock over the water)
      const g = this.ground(f.x, f.z);
      if (!Number.isFinite(g) || f.y < g + 0.3) continue;
      f.y = g; if (f.goal && Math.hypot(f.goal.x - f.x, f.goal.z - f.z) < 0.3) f.goal.y = g;
    }
  }
  keeperOf(ep, L, op) {
    const k = op && op.keeper, name = k ? k.name : 'The keeper', first = k ? k.first : 'the keeper';
    const rng = seeded(ep, 0x4ee9);
    const manner = k ? k.manner : 'warm';
    const look = (k && k.look) || dress(rng, { female: FEMALE.has(first), age: manner === 'old hand' ? 'old' : manner === 'keen' ? 'young' : 'adult', hatChance: manner === 'gruff' || manner === 'old hand' ? 0.6 : 0.2,
      pfd: pickR(rng, [0x6a5a44, 0x3a3a3a, 0x8a7a5a, 0x2f4436, 0x5a3a2a]) });
    look.wear.scale = Math.min(look.wear.scale, 1.0);
    folkFor(look, { key: `keeper:${ep}`, name, role: 'keeper', manner });
    const kp = L.keeper;
    return { key: `keeper:${ep}`, ep, keeper: true, name, first, arch: 'keeper', who: 'behind the counter', figs: [{ x: kp.x, z: kp.z, y: L.floorY, heading: kp.heading, look, spec: { pose: 'counter', counter: 0.36, top: 0.95, lean: 0.1 } }] };
  }
  visitorsOf(ep, L, op) {
    const ck = `${ep}:${this.week}`, wc = this.weekCache || (this.weekCache = new Map());
    if (wc.has(ck) && wc.get(ck).L === L) return wc.get(ck).list;
    const list = this.weekVisitors(ep, L, op);
    if (wc.size > 8) wc.delete(wc.keys().next().value);
    wc.set(ck, { L, list });
    return list;
  }
  weekVisitors(ep, L, op) {
    const d = this.day, { month } = monthDay(d.year, d.doy), m = month + 1, h = d.hours, week = this.week;
    const kind = op ? op.kind : 'lodge', f = placeFacts(ep, this.world) || {};
    const rng = seeded(ep, week, 0x51717);
    const r = rng(), n = r < 0.22 ? 0 : r < 0.66 ? 1 : 2;
    if (!n) return [];
    // (gl-e: the guide, the family, the trippers, the paddlers just come out and the Scouts are real parties now:
    // partyVisitorsOf; the locals stay)
    const pool = ARCHETYPES.filter((a) => { const A = ARCH[a]; return !PARTY_ARCH.has(a) && m >= A.months[0] && m <= A.months[1] && (A.at[kind] || 0) > 0.2; });
    const out = [], usedSpots = new Set();
    let figures = 0;
    for (let k = 0; k < 6 && pool.length && figures < n; k++) {
      const tot = pool.reduce((s, a) => s + ARCH[a].at[kind], 0);
      let x = rng() * tot, j = 0;
      for (; j < pool.length - 1; j++) { x -= ARCH[pool[j]].at[kind]; if (x <= 0) break; }
      const arch = pool.splice(j, 1)[0], A = ARCH[arch], pair = !!A.pair;
      if (pair && figures > 0) continue;
      // (gl-e: the week's visitors are drawn whatever the hour; each is there in their own hours, inHours, so who is
      // in the store is a function of the week and the clock, not of when you came near)
      void h;
      const vr = seeded(ep, week, arch.length * 977 + arch.charCodeAt(0));
      const v = this.makeVisitor(ep, L, arch, vr, f, usedSpots);
      if (!v) continue;
      v.hours = A.hours;
      out.push(v);
      figures += v.figs.length;
      if (pair) break;
    }
    return out;
  }
  makeVisitor(ep, L, arch, rng, f, used) {
    const A = ARCH[arch], porch = !!(L.look && L.look.porch);
    const female = A.female ? true : arch === 'kid' ? rng() < 0.5 : rng() < 0.45;
    const list = arch === 'cook' ? COOKS : arch === 'kid' ? KID_NAMES : A.age === 'old' ? OLD_NAMES : female ? F_NAMES : M_NAMES;
    let name = arch === 'cook' && keeperKeyOf(ep) === 30 ? 'Deb' : pickR(rng, list); // Deb in Ruth's café (the fish notices are hers)
    for (let k = 0; k < 6 && used.has(`name:${name}`); k++) name = pickR(rng, list);
    used.add(`name:${name}`);
    const last = pickR(rng, SURNAMES), city = pickR(rng, CITIES);
    const district = districtOf(ep);
    const vars = { town: f.town || 'Ely', city, last, road: f.road || 'the road', district };
    // the spot (or pair of spots): the first free one they like, a porch one only where there is a porch
    const sp = (s) => (SPOTS[s].porch && !porch ? PORCH_FALLBACK[s] : s);
    let spots = null;
    for (const o of A.spots) {
      const want = Array.isArray(o) ? o.map(sp) : [sp(o)];
      if (want.every((s) => s && !used.has(s)) && new Set(want).size === want.length) { spots = want; break; }
    }
    if (!spots) return null;
    for (const s of spots) used.add(s);
    const wear = A.wear || {}, pfd = Array.isArray(wear.pfd) ? pickR(rng, wear.pfd) : wear.pfd;
    const figs = spots.map((s, i) => {
      const kidFig = (A.pair === 'kid' && i === 1) || arch === 'kid';
      const fem = i === 0 ? female : A.pair === 'adult' ? rng() < 0.5 : rng() < 0.5;
      const look = dress(rng, { ...wear, pfd: kidFig && arch !== 'kid' ? pickR(rng, [0xe07a2a, 0xd8b02a]) : i === 1 && Array.isArray(wear.pfd) ? pickR(rng, wear.pfd) : pfd, female: fem, age: kidFig ? 'kid' : A.age || 'adult', hatChance: kidFig ? 0.15 : wear.hatChance ?? 0.5 });
      folkFor(look, { key: `${ep}:${this.week}:${arch}#${i}`, role: kidFig ? 'kid' : arch });
      return this.placeAt(L, SPOTS[s], look);
    });
    let second = A.pair === 'adult' ? pickR(rng, rng() < 0.5 ? F_NAMES : M_NAMES) : null;
    const key = `${ep}:${this.week}:${arch}`;
    // each figure's own name, for the line over their head (the family's child: a name of their own, drawn apart so
    // the visitor's own draws are as they were); then each made theirs alone among the people about (NameBook)
    const other = seeded(ep, this.week, 0x6b1d);
    const drawn = figs.length < 2 ? [name] : [name, A.pair === 'adult' ? (second && second !== name ? second : pickR(other, M_NAMES.filter((n) => n !== name))) : pickR(other, KID_NAMES.filter((n) => n !== name))];
    const figNames = drawn.map((n, i) => (arch === 'cook' && keeperKeyOf(ep) === 30 && i === 0 ? n : this.names.claim(`${key}#${i}`, n, poolOf(n))));
    if (second && figNames[1]) second = figNames[1];
    name = figNames[0];
    const full = arch === 'family' ? `${name} ${last}` : second && second !== name ? `${name} and ${second}` : name;
    const v = { key, ep, arch, name: full, first: name, last, city, vars, figs };
    v.figNames = figNames;
    v.who = A.who(vars);
    v.hasTask = !!A.task && rng() < A.odds;
    if (A.party) v.party = this.partyFor(v, rng); // the hook for later: a party on the water
    return v;
  }
  placeAt(L, S, look) {
    const X = L.axes.a, Z = L.axes.b, c = L.centre;
    const x = c.x + X.x * S.a + Z.x * S.b, z = c.z + X.z * S.a + Z.z * S.b;
    const dx = X.x * S.face[0] + Z.x * S.face[1], dz = X.z * S.face[0] + Z.z * S.face[1];
    const heading = Math.atan2(-dz, dx);
    return { x, z, y: L.floorY + (S.y || 0), heading, look, spec: S.pose === 'sit' ? { pose: 'sit', seat: S.seat } : { pose: 'stand', lean: 0.02 } };
  }
  // a party's trip: a real chain of lakes out from the landing, the day they put in and the nights out (not run yet)
  partyFor(v, rng) {
    const H = new HintWriter(this, v.ep, rng), r = H.route();
    if (!r) return null;
    return { route: r.names, lakes: r.lakes, leaves: this.today + 1, nights: 2 + Math.floor(rng() * 4), join: JOIN_US };
  }
  // the visitors with a trip ahead, at every store settled near you (the hook for the parties on the water)
  parties() {
    const out = [];
    for (const list of this.rosters.values()) for (const v of list) if (v.party && v.party.leaves >= this.today) out.push({ key: v.key, ep: v.ep, who: v.name, ...v.party });
    return out;
  }
  // everyone at ep's store as now settled (the console and the tests)
  at(ep) { return this.rosters.get(Number(ep)) || this.roster(Number(ep)); }

  // --- gl-e: the people are real (the game-loop round, stream E) ------------------------------------------------------
  // main.js's gl-e block: the schedule (parties.js), the parties on the move (party-moves.js: they have a party from the
  // moment its canoes go in the water), the ground outside a store (tiles.groundAt)
  attachParties({ parties = null, moves = null, ground = null, trailheadLayout = null } = {}) {
    if (parties) this.sched = parties; if (moves) this.moves = moves; if (ground) this.ground = ground;
    if (typeof trailheadLayout === 'function') this.trailheadOf = trailheadLayout; // (stream B's trailhead.js; none: no people at the lots)
    return this;
  }
  // The parties at ep's store at (T, hour): going in from STORE_P.before hours before their put-in until their canoes go
  // in the water (MOVE.launch before it: party-moves.js has them at the landing from then), and coming out from the end
  // of their last leg (in at the landing, unloaded) for STORE_P.after hours. At most STORE_P.parties of them, the
  // soonest first: the others are in the lot. [{ party, dir: 'in' | 'out', from, to }]
  storeParties(ep, T = this.today, h = this.day.hours, W = STORE_P) {
    const P = this.sched; if (!P || typeof P.entering !== 'function') return [];
    ep = Number(ep);
    const ins = [], outs = [];
    for (const p of P.entering(ep, T)) {
      if (!p.stays || !p.stays.length) continue;
      const from = p.putIn - W.before, to = p.putIn - MOVE.launch;
      if (h >= from && h < to) ins.push({ party: p, dir: 'in', from, to });
    }
    if (typeof P.leaving === 'function') for (const p of P.leaving(ep, T)) {
      let plan = null; try { plan = P.legPlan(p, p.stays.length); } catch { plan = null; }
      const from = plan ? plan.end : 16.5, to = from + W.after;
      if (h >= from && h < to) outs.push({ party: p, dir: 'out', from, to });
    }
    ins.sort((a, b) => a.party.putIn - b.party.putIn); outs.sort((a, b) => a.from - b.from);
    const nOut = Math.min(outs.length, ins.length >= 2 ? 1 : W.parties - Math.min(ins.length, W.parties - 1));
    return [...ins.slice(0, W.parties - nOut), ...outs.slice(0, nOut)];
  }
  partySig(ep) { return this.storeParties(ep).map((e) => `${e.party.id}:${e.dir}`).join(','); }
  // the party members at the store, one record per party: the leader and as many as the room has inside (browsing,
  // the counter, the board; coming out: the porch, the stove), the rest at the dock (loading; unloading)
  partyVisitorsOf(ep, L, list = this.storeParties(ep)) {
    const out = [];
    let room = STORE_P.inside;
    for (const e of list) { const v = this.partyVisitor(ep, L, e, room); if (!v) continue; room -= v.figs.filter((f) => f.where === 'store').length; out.push(v); }
    return out;
  }
  partyVisitor(ep, L, e, room, lot = false) {
    const p = e.party, pv = this.partyPerson(p), n = pv.members.length;
    const arch = p.kind === 'group' ? (pv.who.startsWith('a scout') ? 'scouts' : 'guide') : p.kind === 'family' ? 'family' : e.dir === 'out' ? 'returning' : 'trippers';
    const inside = Math.max(1, Math.min(n, 1 + Math.min(2, Math.max(0, room - 1))));
    const where = (i) => (lot ? 'lot' : i < inside ? 'store' : 'dock');
    const home = lot ? { x: L.lot.x, z: L.lot.z, y: this.groundAt(L, L.lot.x, L.lot.z), heading: L.lot.heading || 0 } : this.byDoor(L);
    const name = n > 1 ? `${pv.members[0].name} and ${p.kind === 'family' ? 'family' : n === 2 ? pv.members[1].name : 'party'}` : pv.members[0].name;
    const who = e.dir === 'in' ? `${pv.who}, going in today` : `${pv.who}, just off the water`;
    const v = { key: `visit:${p.id}`, ep, arch, name, first: pv.members[0].name, last: pv.last, city: pv.city, vars: { ...pv.vars, town: (placeFacts(ep, this.world) || {}).town || 'Ely', road: 'the road', district: districtOf(ep) },
      who, trip: p, partyId: p.id, dir: e.dir, until: e.to, crew: pv.members.map((m, i) => ({ i, name: m.name, where: where(i) })), figNames: pv.members.map((m) => m.name), figs: [], inParty: true };
    // (r2 2: each at their own place as they come, not all at the door's one point: beside the door on the porch, or
    // round the lot's; they had walked off out of one another)
    const at = (i) => {
      if (!i) return home;
      const k = Math.ceil(i / 2), sd = i % 2 ? 1 : -1;
      if (!lot && L.axes) return this.byDoor(L, i);
      const a = i * 2.4; return { x: home.x + Math.cos(a) * 0.8 * k, z: home.z + Math.sin(a) * 0.8 * k, y: home.y, heading: home.heading };
    };
    v.figs = pv.members.map((m, i) => { const q = at(i); return { x: q.x, z: q.z, y: q.y, heading: q.heading, look: m.look, spec: { pose: 'stand', lean: 0.02 }, where: where(i), member: i, fresh: true }; });
    if (lot) v.lot = true;
    v.hasTask = e.dir === 'out' && seeded(hashKey(p.id), 0x7a5c)() < STORE_P.task;
    return v;
  }
  // People another module stands in a store (stream C's summer help at the counter): npcs.extraAt(ep, { key, name, look,
  // spot, lines, role, talk }) → handle { person, say(text), remove() }. spot: a SPOTS name ('counterEnd', 'stove', …) or
  // { x, z, heading } in the world; lines: what E on them says in turn (a bark), unless talk(person) opens its own
  // conversation (dialogue.js); look: a palette (dress()) or { seed } to dress one
  extraAt(ep, { key = null, name = 'the summer help', look = null, spot = 'counterEnd', lines = [], role = null, talk = null } = {}) {
    ep = Number(ep);
    const list = this.extrasAt.get(ep) || [];
    const rec = { key: key || `extra:${ep}:${list.length}`, name, look, spot, lines: lines || [], role, talk, n: 0 };
    list.push(rec); this.extrasAt.set(ep, list);
    // (into the store's people as they stand, if settled: nobody else is moved)
    { const r = this.rosters.get(ep), L = storeLayout(ep); if (r && L) r.splice(1, 0, ...this.extraPeople(ep, L, [rec])); }
    const self = this;
    let speaker = null;
    return {
      get person() { const r = self.rosters.get(ep) || null; return r ? r.find((v) => v.key === rec.key) || null : null; },
      // (r3 final: the talk's speaker and the guide's gem over the drawn head, as anyone's in the store (speakerOf): the
      // idles move the head, a half step the feet; the gem rode a fixed point over the spot and dipped into the hat by
      // 4 cm. The person looked up each time: the store's roster is made afresh. Not drawn: over the spot.)
      get speaker() {
        const h = this;
        return speaker || (speaker = { key: rec.key, person: rec.key, name, role: role || '',
          get voice() { const v = h.person, f = v && v.figs && v.figs[0]; return (f && f.look && f.look.voice) || null; }, // (ux: audio.speak)
          pos(out) {
            // drawn: the head, and the top of the hat over it (measured once on the skinned body), less the guide's hand
            // over a speaker's point (guide.speakerPos +0.35), so the gem's point rides just over the hat
            const v = h.person, b = v ? self.bodies.find((x) => x.who && !x.lent && x.who.person === v && x.who.fig === 0) : null;
            if (b && b.group.visible) {
              b.group.updateWorldMatrix(true, true); b.fig.bones.head.getWorldPosition(HEAD_V);
              if (rec.topOf !== b || !Number.isFinite(rec.topOff)) { TOP_BOX.setFromObject(b.group, true); rec.topOff = Math.max(0.12, Math.min(0.45, TOP_BOX.max.y - HEAD_V.y)); rec.topOf = b; }
              return out.set(HEAD_V.x, HEAD_V.y + rec.topOff + 0.02 - 0.35, HEAD_V.z);
            }
            const r = v ? self.speakerOf(v, 0).pos(HEAD_V) : null; // (into a Vector3: the guide's out is a plain { set })
            if (r) return out.set(r.x, r.y, r.z);
            const q = rec.spot; if (!q || typeof q !== 'object' || !Number.isFinite(q.x)) return null;
            const L = storeLayout(ep), y = Number.isFinite(q.y) ? q.y : L && Number.isFinite(L.floorY) ? L.floorY : L ? self.groundAt(L, q.x, q.z) : 0;
            return out.set(q.x, y + 1.62, q.z);
          } });
      },
      say(text) { const v = this.person; return v ? self.bark(v, 0, text, PRI.reply) : (self.hud ? self.hud.note(`${name}: “${text}”`, 6) : null); },
      remove() { const l = self.extrasAt.get(ep) || []; const i = l.indexOf(rec); if (i >= 0) l.splice(i, 1); const r = self.rosters.get(ep); if (r) { const j = r.findIndex((v) => v.extra === rec); if (j >= 0) r.splice(j, 1); } },
    };
  }
  extraPeople(ep, L, recs = this.extrasAt.get(Number(ep)) || []) {
    const out = [];
    for (const rec of recs) {
      const S = typeof rec.spot === 'string' ? SPOTS[rec.spot] || SPOTS.counterEnd : null;
      const look = rec.look && rec.look.wear ? rec.look : dress(seeded(hashKey(rec.key), 0x5ea), { female: FEMALE.has(String(rec.name).split(' ')[0]), hatChance: 0.2, ...(rec.look || {}) });
      folkFor(look, { key: String(rec.key), name: rec.name, role: 'extra' });
      const f = S ? this.placeAt(L, S, look) : { x: rec.spot.x, z: rec.spot.z, y: rec.spot.y ?? L.floorY, heading: rec.spot.heading || 0, look, spec: rec.spot.pose === 'sit' ? { pose: 'sit', seat: rec.spot.seat || 0.46 } : { pose: 'stand', lean: 0.02 } }; // (x: a spot may be a seat: the café's stools, seated and still)
      const first = String(rec.name).replace(/^the /, '');
      out.push({ key: rec.key, ep: Number(ep), arch: 'extra', name: rec.name, first: rec.name, who: rec.role || '', figs: [f], extra: rec, figNames: [first] });
    }
    return out;
  }

  // st-t: the story's hooks into the people (campaign-design §5.1, §15; stream T). None is used with the story off.
  //   addTalkSource(fn) → off   fn(v) → [{ id, text, pri, tag, go }]: story topics on a keeper, under "Ask about…"
  //   storyItems(v) → [items]   what the sources offer this keeper now (newest first)
  //   addPool(kind, fn) → off   fn(ctx) → { text } | null: a story line a pool may say ('word': the keeper's word on the
  //                             water), at most one in four of the pool's picks (ambient.js keeps the share)
  //   standAt({ x, z, y?, heading, pose? }, rec) → the extraAt handle | null   someone outdoors by a store (the porch
  //                             foot, the lot), seated on the ground (groundAt), drawn and settled with the store's people
  addTalkSource(fn) { const L = this.talkSources || (this.talkSources = []); L.push(fn); return () => { const i = L.indexOf(fn); if (i >= 0) L.splice(i, 1); }; }
  storyItems(v) {
    const L = this.talkSources; if (!L || !L.length || !v || !v.keeper) return [];
    const out = [];
    for (const fn of L) { try { for (const it of fn(v) || []) if (it && it.text && !out.some((x) => x.id === it.id)) out.push(it); } catch (e) { console.warn('people: a talk source', e); } }
    return out.sort((a, b) => (b.pri || 0) - (a.pri || 0));
  }
  addPool(kind, fn) { const M = this.pools || (this.pools = new Map()); if (!M.has(kind)) M.set(kind, []); M.get(kind).push(fn); return () => { const l = M.get(kind); const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); }; }
  poolLine(kind, ctx = {}) {
    const l = this.pools && this.pools.get(kind); if (!l || !l.length) return null;
    for (const fn of l) { try { const r = fn(ctx); if (r && r.text && !this.said.has(r.text) && this.grounded(r.text)) return r; } catch (e) { console.warn('people: a pool', e); } }
    return null;
  }
  standAt(spot, rec = {}) {
    if (!spot || !Number.isFinite(spot.x) || !Number.isFinite(spot.z)) return null;
    let best = null;
    for (const L of storeLayouts()) { const d = Math.hypot(L.centre.x - spot.x, L.centre.z - spot.z); if (d < NEAR_STORE && (!best || d < best.d) && (rec.ep == null || Number(rec.ep) === L.ep)) best = { L, d }; }
    if (!best) return null;
    const { ep: _ep, ...r } = rec; void _ep;
    const y = Number.isFinite(spot.y) ? spot.y : this.groundAt(best.L, spot.x, spot.z);
    return this.extraAt(best.L.ep, { ...r, spot: { x: spot.x, z: spot.z, y, heading: spot.heading || 0, ...(spot.pose === 'sit' ? { pose: 'sit', seat: spot.seat || 0.46 } : {}) } }); // (x: a seat's pose kept)
  }
  // /st-t

  // Each store near you: the parties come and go by the schedule (a party arrives at the door and walks in; one going
  // in walks out to the dock as its time comes, and is party-moves.js's at the landing from then); everyone but the
  // keeper is at something (smart.js: the shelves, the counter, the board, the map table, the stove, the porch, the
  // dock), walking between them along the store's aisles; the one you talk to stops and turns to you.
  storeTick(dt, near) {
    const clock = this.smart.clock, jump = this.lastClock == null || Math.abs(clock - this.lastClock) > 0.25;
    this.lastClock = clock;
    const sync = (this.partyT += dt) > 0.5 || jump;
    if (sync) this.partyT = 0;
    for (const ep of near) {
      const L = storeLayout(ep), list = this.rosters.get(ep);
      if (!L || !list) continue;
      if (this.storeSmart.get(ep) !== L) this.registerStore(L);
      if (sync) this.refreshParties(ep, L, list);
      const ds = Math.max(0, Math.hypot(L.centre.x - this.player.x, L.centre.z - this.player.z) - STORE_R), seen = ds < DRAW_OUT;
      this.act(ep, L, list, clock, jump || !seen, dt);
    }
    this.lotTick(dt, sync, clock, jump);
  }
  // gl-e: at a trailhead (stream B's trailhead.js: the entry points with no outfitter), the parties going in load at the
  // lot for STORE_LOT.before hours before their canoes go in the water, and those coming out unload there after
  lotTick(dt, sync, clock, jump) {
    const TH = this.trailheadOf; if (typeof TH !== 'function') return;
    const p = this.player;
    for (const e of this.world.entryPoints) {
      if (Math.abs(e.x - p.x) > 600 || Math.abs(e.z - p.z) > 600) { if (this.lots.has(e.ep)) this.lots.delete(e.ep); continue; }
      let T = null; try { T = TH(e.ep); } catch { T = null; } // (stream B's: a trailhead has no store)
      if (!T || !T.lot || !Number.isFinite(T.lot.x)) continue;
      const d = Math.hypot(T.lot.x - p.x, T.lot.z - p.z);
      if (d > NEAR_STORE) { if (d > NEAR_STORE + 20) this.lots.delete(e.ep); continue; }
      let list = this.lots.get(e.ep);
      if (!list || list.T !== T) { list = []; list.T = T; list.partySig = null; this.lots.set(e.ep, list); this.registerLot(e.ep, T); }
      if (sync || list.partySig == null) this.refreshLot(e.ep, T, list);
      this.act(e.ep, T, list, clock, jump || d > DRAW_OUT, dt, `lot:${e.ep}`);
    }
  }
  refreshLot(ep, T, list) {
    const now = this.storeParties(ep, this.today, this.day.hours, STORE_LOT), sig = now.map((e) => `${e.party.id}:${e.dir}`).join(',');
    if (sig === list.partySig) return;
    const keep = new Map(list.map((v) => [`${v.partyId}:${v.dir}`, v]));
    list.length = 0;
    for (const e of now) { const v = keep.get(`${e.party.id}:${e.dir}`) || this.partyVisitor(ep, T, e, 0, true); if (v) list.push(v); }
    list.partySig = sig;
  }
  registerLot(ep, T) {
    const where = `lot:${ep}`, S = this.smart, g = (x, z, h = 0) => ({ x, z, y: this.groundAt(T, x, z), heading: h });
    S.clear(where);
    const c = T.lot, hd = c.heading || 0, ax = Math.cos(hd), az = -Math.sin(hd), bx = -az, bz = ax;
    // (round the cars: ten spots on two rings, the inner for loading, the outer for standing about)
    const ring = []; for (let k = 0; k < 10; k++) { const r = k < 6 ? 1.8 : 3.4, t = (k / (k < 6 ? 6 : 4)) * Math.PI * 2 + (k < 6 ? 0 : 0.4), u = Math.cos(t) * r, w = Math.sin(t) * r; ring.push(g(c.x + ax * u + bx * w, c.z + az * u + bz * w, Math.atan2(-(-(az * u + bz * w)), -(ax * u + bx * w)))); }
    S.register({ where, act: 'load', slots: ring.slice(0, 6), x: c.x, z: c.z });
    S.register({ where, act: 'wait', slots: ring.slice(6), x: c.x, z: c.z });
    const L2 = T.landing && Number.isFinite(T.landing.x) ? T.landing : null;
    if (L2) S.register({ where, act: 'unload', slots: [g(L2.x + 1.2, L2.z), g(L2.x - 1.2, L2.z), g(L2.x, L2.z + 1.2)], x: L2.x, z: L2.z });
    else S.register({ where, act: 'unload', slots: ring.slice(0, 3), x: c.x, z: c.z });
  }
  // the parties at the store changed: keep those still here, add the new (at the door), let the gone go
  refreshParties(ep, L, list) {
    this.refreshLocals(ep, L, list);
    const now = this.storeParties(ep), sig = now.map((e) => `${e.party.id}:${e.dir}`).join(',');
    if (sig === list.partySig) return;
    const keep = new Map(list.filter((v) => v.inParty).map((v) => [`${v.partyId}:${v.dir}`, v]));
    for (let i = list.length - 1; i >= 0; i--) if (list[i].inParty) { if (!now.some((e) => `${e.party.id}:${e.dir}` === `${list[i].partyId}:${list[i].dir}`)) this.smart.forget(`${list[i].key}#`); list.splice(i, 1); }
    let room = STORE_P.inside;
    for (const e of now) {
      let v = keep.get(`${e.party.id}:${e.dir}`);
      if (v) { // (still here: as many inside as the room has now; one sent out walks to the dock)
        const inside = Math.max(1, Math.min(v.figs.length, 1 + Math.min(2, Math.max(0, room - 1))));
        v.figs.forEach((f, i) => { f.where = i < inside ? 'store' : 'dock'; if (v.crew[i]) v.crew[i].where = f.where; });
      } else v = this.partyVisitor(ep, L, e, room);
      if (!v) continue;
      room -= v.figs.filter((f) => f.where === 'store').length;
      list.push(v);
    }
    list.partySig = sig;
  }
  // the week's locals in their hours: one whose hours begin comes in at the door, one whose hours are over goes
  inHours(v) { const h = this.day.hours; return !v.hours || (h >= v.hours[0] && h < v.hours[1]); }
  refreshLocals(ep, L, list) {
    const op = outfitterProfile(ep, this.world), week = this.visitorsOf(ep, L, op), want = week.filter((v) => this.inHours(v)), sig = want.map((v) => v.key).join(',');
    if (list.localSig === undefined) list.localSig = list.filter((v) => !v.keeper && !v.extra && !v.inParty).map((v) => v.key).join(',');
    if (sig === list.localSig) return;
    for (let i = list.length - 1; i >= 0; i--) { const v = list[i]; if (!v.keeper && !v.extra && !v.inParty && !want.some((w) => w.key === v.key)) { this.smart.forget(`${v.key}#`); list.splice(i, 1); } }
    for (const w of want) if (!list.some((v) => v.key === w.key)) { for (const f of w.figs) { const q = this.byDoor(L); f.x = q.x; f.z = q.z; f.y = q.y; f.fresh = true; } w.arrive = true; list.push(w); }
    list.localSig = sig;
  }
  // what each kind wants to be at (weights): a party member by the way they go and where they are, a local by kind
  wantsOf(v, f) {
    if (v.inParty) {
      if (f.where === 'lot') return v.dir === 'in' ? LOT_WANTS.in : LOT_WANTS.out;
      if (f.where === 'dock') return v.dir === 'in' ? STORE_WANTS.dockIn : STORE_WANTS.dockOut;
      // going in, the last step before the canoes go in the water: out to the dock
      if (v.dir === 'in' && this.day.hours >= v.until - SMART_STEP) return STORE_WANTS.dockIn;
      return v.dir === 'in' ? (f.member === 0 ? STORE_WANTS.leadIn : STORE_WANTS.in) : STORE_WANTS.out;
    }
    return STORE_WANTS[v.arch] || STORE_WANTS.local;
  }
  // the store's smart objects, in its own frame (props.js: a across, b toward the lake), registered once per build
  registerStore(L) {
    const where = `store:${L.ep}`, S = this.smart;
    S.clear(where);
    this.storeSmart.set(L.ep, L);
    const at = (a, b, face, extra = {}) => { const p = this.placeAt(L, { a, b, face, pose: 'stand' }, null); return { x: p.x, z: p.z, y: L.floorY + (extra.y || 0), heading: p.heading }; };
    const reg = (act, slots, data = {}) => S.register({ where, act, slots, x: slots[0].x, z: slots[0].z, heading: slots[0].heading, data });
    for (const [a, bs] of [[-2.15, [0.2, 0.95]], [-0.1, [0.4, -0.35]], [1.76, [-0.6, 0.1]]]) reg('browse', bs.map((b) => at(a, b, [1, 0])));
    reg('pay', [at(0.6, -1.75, [0, -1]), at(1.45, -1.75, [0, -1])], { counter: 0.42, top: 0.95 });
    reg('ask', [at(SPOTS.counterEnd.a, SPOTS.counterEnd.b, SPOTS.counterEnd.face)]);
    reg('read', [at(2.24, 2.0, [1, 0]), at(SPOTS.mid.a, SPOTS.mid.b, SPOTS.mid.face)]);
    reg('look', [at(1.62, 1.3, [1, 0]), at(1.62, 1.9, [1, 0])], { counter: 0.42, top: 0.82 });
    reg('wall', [at(-2.24, 2.35, [-1, 0])]);
    reg('warm', [at(SPOTS.stove.a, SPOTS.stove.b, SPOTS.stove.face)]);
    reg('sit', [{ ...at(SPOTS.chair.a, SPOTS.chair.b, SPOTS.chair.face), seat: SPOTS.chair.seat }]);
    if (L.look && L.look.porch) {
      if (L.seats && L.seats.length) reg('sit', L.seats.map((q) => ({ x: q.x, z: q.z, y: q.y - 0.46, heading: q.heading, seat: 0.46 })));
      reg('rail', [at(SPOTS.rail.a, SPOTS.rail.b, SPOTS.rail.face, { y: SPOTS.rail.y }), at(SPOTS.rail2.a, SPOTS.rail2.b, SPOTS.rail2.face, { y: SPOTS.rail2.y })]);
    }
    // the dock: loading and unloading at the berths (on the deck, turned to the canoe's side), waiting at its foot, a
    // line off the end
    const berths = (L.dockBerths || []).map((q) => ({ x: q.deck.x, z: q.deck.z, y: q.deck.y, heading: Math.atan2(-(q.side.z - q.deck.z), q.side.x - q.deck.x), deck: true }));
    if (berths.length) { reg('load', berths); reg('unload', berths); }
    // (the game-loop play: a party of six stood on the porch and in the doorway, and the wait spots were the dock's foot,
    // its land end and the foot of the steps: the way up from the dock to the door. They wait in the yard beside it.)
    const wait = this.yardSpots(L);
    if (wait.length) reg('wait', wait);
    if (L.dockBerths && L.dockBerths[2]) { const q = L.dockBerths[2].deck; reg('fish', [{ x: q.x, z: q.z, y: q.y, heading: L.dockHeading ?? 0, deck: true }]); }
  }
  // the way from the dock up to the door (the store's frame): a lane down the middle of the flight to the dock's line
  // and on to the water, and the porch between the flight's head and the door. Nobody of the store's stands in it.
  laneOf(L) {
    const st = L.stairs || {}, ca = Number.isFinite(st.a) ? st.a : DOOR_A, hw = Math.max(0.8, (st.width || 1.5) / 2);
    const fr = this.frameOf(L), dock = L.dockLand ? fr.ab(L.dockLand.x, L.dockLand.z) : { a: ca, b: 12 };
    return { ca, hw, fr, dock, foot: Number.isFinite(st.foot) ? st.foot : 6 };
  }
  inLane(L, x, z) {
    const { ca, hw, fr, dock, foot } = this.laneOf(L), q = fr.ab(x, z), wh = Math.min(hw, 1.6); // (on the deck: the way to the door, not the whole porch)
    // the flight (from the deck's front to its foot), and on the deck the way narrowing from the flight's head to the door
    const deck = ST_HD + (L.look && L.look.porch ? 1.8 : 1.2);
    if (q.b >= deck && q.b < foot + 0.4 && Math.abs(q.a - ca) < hw + 0.35) return true;
    if (q.b > 3.6 && q.b < deck) { const t = clamp((q.b - ST_HD) / (deck - ST_HD), 0, 1), mid = DOOR_A + (ca - DOOR_A) * t, half = 0.6 + (wh - 0.6) * t; return Math.abs(q.a - mid) < half + 0.35; }
    if (q.b >= foot && q.b < dock.b + 0.5) { const t = Math.min(1, (q.b - foot) / Math.max(1, dock.b - foot)), mid = ca + (dock.a - ca) * t, half = wh + (1 - wh) * t; return Math.abs(q.a - mid) < half + 0.35; } // (from the flight's foot to the dock: a path 3 m wide narrowing to the dock's 2)
    return false;
  }
  // where people about the store stand to wait out of the way: the yard beside the foot of the steps and at the porch's
  // ends, and along the store's sides; never in the lane (inLane)
  yardSpots(L) {
    if (!L.axes) return [];
    const { ca, hw, fr, foot } = this.laneOf(L), out = [], face = Math.atan2(-(L.axes.b.z), L.axes.b.x); // (looking down to the lake)
    const want = [[ca - hw - 1.3, foot + 0.4], [ca + hw + 1.3, foot + 0.4], [-4.0, 5.2], [4.0, 5.2], [ca - hw - 2.6, foot - 0.6], [ca + hw + 2.6, foot - 0.6], [-4.2, 2.4], [4.2, 2.4]];
    for (const [a, b] of want) {
      const w = fr.w(a, b), y = this.groundAt(L, w.x, w.z);
      if (this.inLane(L, w.x, w.z) || !Number.isFinite(y)) continue;
      out.push({ x: w.x, z: w.z, y, heading: face, yard: true });
    }
    return out;
  }
  // when the yard is full: a step out of the lane to whichever side of it is nearer
  besideLane(L, f) {
    const { fr } = this.laneOf(L), q = fr.ab(f.x, f.z);
    for (let k = 1; k <= 12; k++) for (const s of [1, -1]) {
      const a = q.a + s * k * 0.5, w = fr.w(a, q.b);
      if (!this.inLane(L, w.x, w.z)) { const onDeck = q.b > 3.6 && q.b < ST_HD + (L.look && L.look.porch ? 1.8 : 1.2) && Math.abs(a) < 3.05, y = onDeck ? L.floorY - 0.04 : this.groundAt(L, w.x, w.z); return { x: w.x, z: w.z, y, heading: f.heading, yard: true }; }
    }
    return null;
  }
  // a yard spot nobody else stands at or is going to, the nearest to f
  spareSpot(L, figs, f) {
    let c = this.yardCache || (this.yardCache = new WeakMap()), list = c.get(L);
    if (!list) { list = this.yardSpots(L); c.set(L, list); }
    const busy = figs.map(([, g]) => g).filter((g) => g !== f).flatMap((g) => [g, g.goal].filter(Boolean));
    let best = null, bd = Infinity;
    for (const q of list) {
      if (busy.some((g) => Math.hypot(g.x - q.x, g.z - q.z) < 0.7)) continue;
      const d = Math.hypot(q.x - f.x, q.z - f.z); if (d < bd) { bd = d; best = q; }
    }
    return best;
  }
  groundAt(L, x, z) { let y = null; try { y = this.ground ? this.ground(x, z) : null; } catch { y = null; } return Number.isFinite(y) ? y : Number.isFinite(L.floorY) ? L.floorY - (L.site && L.site.rise ? L.site.rise : 0.6) : (this.world.heightAt ? this.world.heightAt(x, z) : 0); }
  // everyone at the store at something this step, and walking there
  act(ep, L, list, clock, snap, dt, where = `store:${ep}`) {
    const people = [], figs = [];
    for (const v of list) {
      if (v.keeper || v.extra) continue;
      v.figs.forEach((f, i) => { const key = `${v.key}#${i}`; f.key = key; people.push({ key, wants: this.wantsOf(v, f) }); figs.push([v, f, i]); });
    }
    const D = this.dialogue, p = this.player;
    for (const [v, f, i] of figs) { const held = !!(D && D.talking && D.talkingTo(`${v.key}#${i}`)); if (held !== !!f.held) { f.held = held; this.smart.hold(f.key, held); } }
    // (a slot where someone another module stood stays theirs: extraAt)
    let blocked = null;
    for (const v of list) if (v.extra) for (const f of v.figs) for (const o of this.smart.at(where)) o.slots.forEach((q, k) => { if (Math.hypot(q.x - f.x, q.z - f.z) < 0.6) (blocked || (blocked = new Set())).add(`${o.id}#${k}`); });
    // (r3 final: nobody of the store's loads, unloads or fishes at a berth that is yours or a friend's: the empty dock
    // before the staff talk lends the canoe, the loaned canoe tied there after, a friend's berth held for theirs)
    for (const d of this.takenDecks(ep, L)) for (const o of this.smart.at(where)) o.slots.forEach((q, k) => { if (q.deck && Math.hypot(q.x - d.x, q.z - d.z) < DECK_CLEAR) (blocked || (blocked = new Set())).add(`${o.id}#${k}`); });
    // (r3 final: and the main path's step in this store kept clear: nobody of the store's takes a spot by what the gem is
    // over (the tackle shelf, the food shelf, the summer help at the counter's end), so they never stand between you and
    // it and the dot goes to it, not to Dave browsing in front of it; the counter's pay slots by the staffer the same)
    { const q = this.stepAt(L); if (q) for (const o of this.smart.at(where)) o.slots.forEach((sl, k) => { if (Math.hypot(sl.x - q.x, sl.z - q.z) < STEP_CLEAR) (blocked || (blocked = new Set())).add(`${o.id}#${k}`); }); }
    // (ux 2026-11-13) and the shelf or counter you walk up to and face: whoever browses in front of it moves on, so the
    // dot meets the shelf and not Sue's back (held a few seconds after you turn away, so nobody steps in and out)
    // (ux 2026-11-13) a talk at the counter has the counter to itself: nobody of the store's stands in front of it or in
    // the aisle before it while it lasts (the opening talk was held in a crowd of ten, three in the camera's way)
    const counterTalk = this.counterTalk(ep, L);
    if (counterTalk) for (const o of this.smart.at(where)) o.slots.forEach((sl, k) => { if (Math.hypot(sl.x - L.counter.x, sl.z - L.counter.z) < COUNTER_CLEAR) (blocked || (blocked = new Set())).add(`${o.id}#${k}`); });
    const facedQ = this.facedHot(L);
    { const q = facedQ; if (q) for (const o of this.smart.at(where)) o.slots.forEach((sl, k) => { if (boxDist(q, sl.x, sl.z) < FACED_CLEAR) (blocked || (blocked = new Set())).add(`${o.id}#${k}`); }); }
    const m = this.smart.assign(where, people, clock, blocked);
    for (const [v, f] of figs) {
      if (f.held) { // talked to: stop, and turn to you
        f.path = null; f.spec = f.spec.pose === 'sit' ? f.spec : { pose: 'stand', lean: 0.02 };
        if (f.spec.pose !== 'sit') { const want = Math.atan2(-(p.z - f.z), p.x - f.x); f.heading += clamp(wrapPi(want - f.heading), -3 * dt, 3 * dt); }
        continue;
      }
      const a = m.get(f.key);
      if (a) {
        const id = `${a.obj.id}#${a.slot}`;
        if (f.at !== id) {
          f.at = id; f.act = a.act;
          const sl = a.obj.slots[a.slot], goal = { x: sl.x, z: sl.z, y: sl.y ?? L.floorY, heading: sl.heading ?? 0, spec: specFor(a, sl) };
          f.goal = goal;
          if (snap || (f.fresh && !v.inParty && !v.arrive)) this.settle(f);
          else f.path = this.route(L, f, goal);
          f.fresh = false;
        }
      } else if (!f.path && L.axes && this.inLane(L, f.x, f.z)) { // nothing free, and standing in the way (come in at the
        // door, say): out of the way to a spare spot in the yard (the game-loop play: six in the doorway and on the porch)
        const q = this.spareSpot(L, figs, f) || this.besideLane(L, f);
        if (q) { f.at = null; f.act = 'wait'; f.goal = { ...q, spec: { pose: 'stand', lean: 0.02 } }; if (snap) this.settle(f); else f.path = this.route(L, f, f.goal); }
        f.fresh = false;
      } else if (!f.path && f.spec && f.spec.pose !== 'sit' && ((counterTalk && Math.hypot(f.x - L.counter.x, f.z - L.counter.z) < COUNTER_CLEAR) || (facedQ && boxDist(facedQ, f.x, f.z) < FACED_CLEAR + 0.2))) { // (ux) out of the talk's way, or the shelf's you face
        const q = this.spareSpot(L, figs, f) || this.besideLane(L, f);
        if (q) { f.at = null; f.act = 'wait'; f.goal = { ...q, spec: { pose: 'stand', lean: 0.02 } }; f.path = this.route(L, f, f.goal); }
        f.fresh = false;
      } else if (f.fresh) { f.fresh = false; } // (nothing free: they stay where they stand)
      else if (!a && !f.path && f.spec && f.spec.pose !== 'sit') this.wander(L, figs, f, dt); // (r2: nor frozen there)
      if (a) f.wHome = null;
      if (f.path && f.path.length) this.walkOn(f, dt, this.giveWay(L, figs, f, dt));
    }
    this.keepApart(figs, dt);
  }
  // the main path's step's target when it is in or about this store ({ x, z }), else null (guide.js)
  // (ux) a talk open at this store's counter (the keeper's, the staffer's at its end): the room, or the speaker by it
  counterTalk(ep, L) {
    const D = this.dialogue, c = D && D.convo;
    if (!c || !L || !L.counter) return false;
    if (String(c.room) === String(ep)) return true;
    const h = D.headOf(c.speaker, this._ctV || (this._ctV = new THREE.Vector3()));
    return !!(h && Math.hypot(h.x - L.counter.x, h.z - L.counter.z) < 6);
  }
  // (ux) the store's hotspot (a shelf, the board, the counter) your line of sight meets within 3 m, kept 6 s after
  facedHot(L) {
    const p = this.player, now = performance.now(), hot = L && Array.isArray(L.hot) ? L.hot : null;
    const held = this._faced && this._faced.L === L && now < this._faced.until ? this._faced.q : null;
    if (!hot || !p.onFoot || !p.forward) return held;
    const fw = p.forward;
    for (let t = 0.5; t <= 3.0; t += 0.25) {
      const x = p.x + fw.x * t, z = p.z + fw.z * t;
      const h = hot.find((q) => !(q.key === 'counter' && this.dialogue && this.dialogue.talking) && boxDist(q, x, z) < 0.25);
      if (h) { this._faced = { L, q: h, until: now + 6000 }; return h; }
    }
    return held;
  }
  stepAt(L) {
    try {
      const cur = guide.current(), tg = cur && cur.target, q = tg && typeof tg.pos === 'function' ? tg.pos() : null;
      return q && Number.isFinite(q.x) && L && L.centre && Math.hypot(q.x - L.centre.x, q.z - L.centre.z) < 16 ? q : null;
    } catch { return null; }
  }
  // the decks of a store's berths kept for you or a friend (outfitter.js: this visit's berth, otherCanoes in a room)
  takenDecks(ep, L) {
    const o = this.outfitter, bs = L && Array.isArray(L.dockBerths) ? L.dockBerths : [];
    if (!o || !bs.length) return [];
    const sides = [];
    const v = o.visit; if (v && Number(v.ep) === Number(ep)) sides.push((v.berth && v.berth.side) || L.dockSide || null);
    else if (Number(ep) === Number(this.profile && this.profile.home) && L.dockSide) sides.push(L.dockSide); // (home: the canoe's own berth)
    try { if (typeof o.otherCanoes === 'function') sides.push(...o.otherCanoes()); } catch { /* a room's */ }
    const out = [];
    for (const s of sides) { if (!s || !Number.isFinite(s.x)) continue; let b = null, bd = 2.6; for (const q of bs) { const d = q.side ? Math.hypot(q.side.x - s.x, q.side.z - s.z) : Infinity; if (d < bd) { bd = d; b = q; } } if (b && b.deck) out.push(b.deck); } // (the nearest berth: the two sides of the dock lie close)
    return out;
  }
  // r2 2: nobody walks through anyone (the owner's leftover: a party going in at the door walked through each other).
  // At the door one at a time: someone about to go in or out waits outside it while another is in it coming the other
  // way, or too close ahead going theirs; elsewhere a walker slows behind someone in the way going their way, and the
  // one of two meeting head on with the later key waits a moment for the other to step by (keepApart). A wait gives up
  // after DOOR_WAIT s. True: hold this step
  giveWay(L, figs, f, dt) {
    const q = f.path && f.path[0]; if (!q) return false;
    const dx = q.x - f.x, dz = q.z - f.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
    const inDoor = L.axes ? this.doorZone(L) : null, mine = inDoor ? inDoor(f.x, f.z) : false;
    const ahead = { x: f.x + ux * Math.min(1.1, d + 0.4), z: f.z + uz * Math.min(1.1, d + 0.4) };
    const toDoor = inDoor && !mine && inDoor(ahead.x, ahead.z);
    if (mine) { f.waitT = 0; return false; } // (in the doorway already: on through it; the others wait, and not in it)
    const p = this.player;
    let hold = toDoor && p.onFoot && inDoor(p.x, p.z); // (nor in at it while you are)
    for (const [, g] of figs) {
      if (g === f || (g.spec && g.spec.pose === 'sit')) continue;
      const ox = g.x - f.x, oz = g.z - f.z, od = Math.hypot(ox, oz), walking = !!(g.path && g.path.length);
      if (toDoor && walking && inDoor(g.x, g.z)) {
        const gq = g.path[0], gx = gq.x - g.x, gz = gq.z - g.z, same = gx * ux + gz * uz > 0;
        if (!same || od < 1.1) { hold = true; break; }
      }
      if (od > 0.95 || od < 1e-4) continue;
      const fwd = (ox * ux + oz * uz) / od; if (fwd < 0.35) continue; // (not in front of them)
      if (walking) {
        const gq = g.path[0], gx = gq.x - g.x, gz = gq.z - g.z, gl = Math.hypot(gx, gz) || 1, dot = (gx * ux + gz * uz) / gl;
        if (dot > 0.3 && od < 0.85) { hold = true; break; } // (behind someone going their way)
        if (dot < -0.3 && f.key > g.key && od < 0.95) { hold = true; break; } // (head on: the later waits, the other steps by)
      }
    }
    f.waitT = hold ? (f.waitT || 0) + dt : 0;
    return hold && f.waitT < DOOR_WAIT;
  }
  // where they stand who have just come (the i-th of them): on the porch beside the door, by the foot of a stoop's steps;
  // never in the doorway (the walker was held out of the store)
  byDoor(L, i = 0) {
    if (!L.axes) return L.door;
    const porch = L.look && L.look.porch, side = 0.55 * (i % 3), row = 0.6 * Math.floor(i / 3), { ca, hw, fr, foot } = this.laneOf(L);
    const w = porch ? fr.w(DOOR_A - 1.25 - side, 4.55 + row) : fr.w(ca - hw - 0.9 - side, Math.max(foot + 0.5, 6.3) + row);
    return { x: w.x, z: w.z, y: porch ? L.door.y : this.groundAt(L, w.x, w.z), heading: L.door.heading };
  }
  // the door of the store (its own frame): from the front aisle inside, through the doorway, onto the porch
  doorZone(L) {
    const c = this.doorZ || (this.doorZ = new WeakMap());
    let fn = c.get(L);
    if (!fn) { const fr = this.frameOf(L); fn = (x, z) => { const q = fr.ab(x, z); return Math.abs(q.a - DOOR_A) < 0.85 && q.b > AISLE.front - 0.4 && q.b < 4.9; }; c.set(L, fn); }
    return fn;
  }
  // and those within APART of a walker eased off to either side of them (the walker steps round, never through)
  keepApart(figs, dt) {
    const k = damp(10, dt);
    for (let i = 0; i < figs.length; i++) for (let j = i + 1; j < figs.length; j++) {
      const a = figs[i][1], b = figs[j][1], wa = !!(a.path && a.path.length), wb = !!(b.path && b.path.length);
      if (!wa && !wb) continue;
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
      if (d >= APART || d < 1e-4) continue;
      // (and round each other, each to their own right: pushed straight back, two meeting in the doorway stood breast to
      // breast in it for a quarter of a minute, and you behind them)
      const push = (APART - d) * (wa && wb ? k : 1), ux = dx / d, uz = dz / d, r = Math.min(0.9, (dt * 0.8) / Math.max(1e-3, push)), nx = ux + uz * r, nz = uz - ux * r, sa = wa && wb ? 0.5 : wa ? 1 : 0, sb = 1 - sa;
      if (sa && !(a.spec && a.spec.pose === 'sit')) { a.x -= nx * push * sa; a.z -= nz * push * sa; }
      if (sb && !(b.spec && b.spec.pose === 'sit')) { b.x += nx * push * sb; b.z += nz * push * sb; }
    }
  }
  settle(f) { const g = f.goal; if (!g) return; f.x = g.x; f.z = g.z; f.y = g.y; f.heading = g.heading; f.spec = g.spec; f.path = null; }
  walkOn(f, dt, hold = false) {
    // r2: away from a standstill and into the stop at a walker's pace (it had started and stopped at full speed), the
    // stride the gait's by the speed made good (Body.pose), so the feet keep to the ground
    let rem = 0, ax = f.x, az = f.z;
    for (const q of f.path) { rem += Math.hypot(q.x - ax, q.z - az); ax = q.x; az = q.z; if (rem > 3) break; }
    const want = hold ? 0 : Math.min(WALK_V, 0.25 + Math.sqrt(2 * 1.1 * Math.max(0, rem))); // (r2 2: held: giving way, stopped)
    if (hold) { f.wv = Math.max(0, (f.wv || 0) - 3.5 * dt); if (!(f.wv > 0.02)) { f.spec = WALK_SPEC; return; } }
    f.wv = (f.wv || 0) + clamp(want - (f.wv || 0), -2.5 * dt, 1.5 * dt);
    let left = Math.max(0.05, f.wv) * dt;
    while (left > 0 && f.path.length) {
      const q = f.path[0], dx = q.x - f.x, dz = q.z - f.z, d = Math.hypot(dx, dz);
      if (d <= left) { f.x = q.x; f.z = q.z; f.y = q.y; left -= d; f.walked = (f.walked || 0) + d; f.path.shift(); continue; }
      // (r2 verify: over open ground a walk keeps to the ground under it, not to the straight line between its points: a
      // camp's walk from the bench down to the shore had them in the air over every hollow, the line taken for a floor;
      // onto a floor, a step or the dock, the line)
      const G = this.ground, open = G && !(f.y > G(f.x, f.z) + 0.12) && !(q.y > G(q.x, q.z) + 0.12);
      const k = left / d; f.x += dx * k; f.z += dz * k; f.y = open ? G(f.x, f.z) : f.y + (q.y - f.y) * k; f.walked = (f.walked || 0) + left;
      const want = Math.atan2(-dz, dx); f.heading += clamp(wrapPi(want - f.heading), -6 * dt, 6 * dt);
      left = 0;
    }
    if (!f.path.length) { f.path = null; f.wv = 0; this.settle(f); } else f.spec = WALK_SPEC;
  }
  // r2: someone with nothing to do does not stand frozen where they stopped: now and then they wander a step or two off
  // to another spot near where they began waiting (clear of the store's lanes and of everyone else), and stand there
  wander(L, figs, f, dt) {
    if (!f.wHome) f.wHome = { x: f.x, z: f.z };
    f.idleT = (f.idleT || 0) + dt;
    if (f.idleT < (f.idleAt || (f.idleAt = 9 + Math.random() * 14))) return;
    f.idleT = 0; f.idleAt = 10 + Math.random() * 16;
    const G = (x, z) => this.groundAt(L, x, z), W = this.world;
    for (let k = 0; k < 8; k++) {
      const a = Math.random() * Math.PI * 2, d = 0.9 + Math.random() * 1.6, x = f.wHome.x + Math.cos(a) * d, z = f.wHome.z + Math.sin(a) * d;
      if (L.axes && this.inLane(L, x, z)) continue;
      if (W.shoreAt && W.shoreAt(x, z) < 0.6) continue;
      const y = G(x, z), y0 = G(f.x, f.z);
      if (Math.abs(f.y - y0) > 0.12 || Math.abs(y - y0) > 0.6 || Math.hypot(G(x + 0.4, z) - G(x - 0.4, z), G(x, z + 0.4) - G(x, z - 0.4)) > 0.45) continue; // (off a deck no; nor up a steep bank)
      if (figs.some(([, g]) => g !== f && Math.hypot(g.x - x, g.z - z) < 0.9)) continue;
      const hd = f.heading + (Math.random() * 2 - 1) * 1.2;
      f.goal = { x, z, y, heading: hd, spec: f.spec && f.spec.pose !== 'walk' ? f.spec : { pose: 'stand', lean: 0.02 } };
      f.path = [{ x, z, y }];
      return;
    }
  }
  // a way from where a figure stands to a goal through the store: along the aisles (the left, the middle and the right
  // one, and the cross aisles behind and before the shelves), out the door, down the steps, to the dock
  route(L, f, goal) {
    if (!L.axes) return [{ x: goal.x, z: goal.z, y: goal.y }]; // (a trailhead's lot: straight there)
    const fr = this.frameOf(L), A = fr.ab(f.x, f.z), B = fr.ab(goal.x, goal.z), zone = (q) => (Math.abs(q.a) < 2.9 && Math.abs(q.b) < 3.9 ? 'in' : q.b > 3.9 && q.b < 6.2 && Math.abs(q.a) < 3.4 ? 'porch' : 'out');
    const za = zone(A), zb = zone(B), pts = [], floor = L.floorY;
    const P = (a, b, y = floor) => { const w = fr.w(a, b); return { x: w.x, z: w.z, y }; };
    const inside = (a0, b0, a1, b1) => { // in the room: to the nearer cross aisle, across, and along to it
      if (Math.abs(a0 - a1) < 0.45 || (Math.abs(b0 - b1) < 0.45 && (b0 < -1.05 || b0 > 1.45))) return;
      const bc = Math.abs(b0 - AISLE.back) + Math.abs(b1 - AISLE.back) <= Math.abs(b0 - AISLE.front) + Math.abs(b1 - AISLE.front) ? AISLE.back : AISLE.front;
      pts.push(P(a0, bc), P(a1, bc));
    };
    const door = [P(DOOR_A, AISLE.front), P(DOOR_A, 3.7), P(DOOR_A, 4.6)], steps = L.stepsFoot ? { x: L.stepsFoot.x, z: L.stepsFoot.z, y: this.groundAt(L, L.stepsFoot.x, L.stepsFoot.z) } : null;
    if (za === 'in' && zb === 'in') inside(A.a, A.b, B.a, B.b);
    else if (za === 'in') { inside(A.a, A.b, DOOR_A, AISLE.front); pts.push(...door.slice(1)); if (zb === 'out' && steps) pts.push(steps); }
    else if (zb === 'in') { if (za === 'out' && steps) pts.push(steps); pts.push(door[2], door[1], door[0]); inside(DOOR_A, AISLE.front, B.a, B.b); }
    else if (za === 'porch' && zb === 'out') { if (steps) pts.push(steps); }
    else if (za === 'out' && zb === 'porch') { if (steps) pts.push(steps); }
    if (zb === 'out' && goal.y > (L.dockDeck ? L.dockDeck.y - 0.05 : Infinity) && L.dockFoot) pts.push({ x: L.dockFoot.x, z: L.dockFoot.z, y: this.groundAt(L, L.dockFoot.x, L.dockFoot.z) }); // (onto the dock from its foot)
    pts.push({ x: goal.x, z: goal.z, y: goal.y });
    return pts;
  }
  frameOf(L) {
    const X = L.axes.a, Z = L.axes.b, c = L.centre;
    return { ab: (x, z) => ({ a: (x - c.x) * X.x + (z - c.z) * X.z, b: (x - c.x) * Z.x + (z - c.z) * Z.z }), w: (a, b) => ({ x: c.x + X.x * a + Z.x * b, z: c.z + X.z * a + Z.z * b }) };
  }
  // a figure's state (the tests and the console): where, facing, at what, walking
  figState(key, i = 0) {
    for (const list of this.rosters.values()) for (const v of list) if (v.key === key) {
      const f = v.figs[i]; if (!f) return null;
      const b = this.bodies.find((x) => x.who && x.who.person === v && x.who.fig === i);
      return { x: f.x, z: f.z, y: f.y, heading: f.heading + (b ? b.s.turn : 0), act: f.act || null, at: f.at || null, walking: !!(f.path && f.path.length), held: !!f.held, where: f.where || 'store', drawn: !!b, activity: this.smart.activityOf(`${key}#${i}`) };
    }
    return null;
  }

  // --- gl-e: who you talked to, and who listens -------------------------------------------------------------------
  // fn({ kind: 'visitor' | 'keeper' | 'party', partyId?, lakeId?, x, z, abs }) on each conversation or word (stream D's
  // creel notices hear a party's catch through it) → off
  onTalk(fn) { this.talkFns.push(fn); return () => { const i = this.talkFns.indexOf(fn); if (i >= 0) this.talkFns.splice(i, 1); }; }
  emitTalk(e) {
    const p = this.player, ev = { x: p.x, z: p.z, abs: this.today, ...e };
    if (ev.lakeId == null || !ev.lakeId) ev.lakeId = this.lakeHere() || ev.lakeId || 0;
    for (const fn of this.talkFns.slice()) { try { fn(ev); } catch (err) { console.warn('people.onTalk', err); } }
    return ev;
  }
  nameLists() { return nameLists(); } // (gl-e: the tests)
  // the 'storeparty' moment (main.js): in a store, a party member drawn within a few metres, none met yet, not talking
  partyHere() {
    const o = this.outfitter, p = this.player;
    if (!o || !o.visit || !o.visit.inside || Object.keys(this.s.met).length || (this.dialogue && this.dialogue.talking)) return false;
    return this.bodies.some((b) => { const f = b.who && !b.lent && b.who.person.inParty ? b.who.person.figs[b.who.fig] : null; return !!f && Math.hypot(f.x - p.x, f.z - p.z) < 5; });
  }
  // gl-e (scripts/gl-ground-lint.mjs): every line the people at store ep could say now, after grounding, as the pickers
  // see them: [{ src, text }]. raw: outfitters.js's keeper lines as written (read only), before any grounding
  lintLines(ep, { raw = false } = {}) {
    ep = Number(ep);
    const out = [], add = (src, list) => { for (const t of list || []) { const x = typeof t === 'string' ? t : t && t.text; if (x) out.push({ src, text: x }); } };
    const F = this.groundCtx(), ok = (list) => (list || []).filter((t) => GROUND.ok(typeof t === 'string' ? t : t && t.text, F)), h = this.day.hours;
    const op = outfitterProfile(ep, this.world);
    if (raw) {
      if (op && op.keeper) { for (const [k, l] of Object.entries(op.keeper.moments || {})) add(`outfitters:${k}`, l); for (let n = 0; n < 24; n++) add('outfitters:chat', [keeperLine(op, 'chat', { doy: this.day.doy, n, hours: h, rep: 0 })]); }
      return out;
    }
    const L = storeLayout(ep);
    for (const v of (L ? this.at(ep) : [])) {
      if (v.keeper) {
        const ch = this.charOf(ep), m = ch ? ch.manner : 'warm';
        if (op && op.keeper) for (const k of ['hello', 'goodbye']) add(`keeper:${k}`, ok(forHourPool(op.keeper.moments[k] || [], h)));
        add('keeper:idle', ok(KEEPER_IDLE[m] || KEEPER_IDLE.warm));
        add('keeper:word', this.wordList(v));
        const adv = adviceFor(this.adviceCtx(), {}, this.today).map((a) => a.text(m));
        add('keeper:advice', ok(adv));
        add('keeper:past', ok(ch ? ch.past : []));
        continue;
      }
      if (v.extra) continue;
      if (v.inParty) { add(`party:${v.dir}`, this.tripLines(v)); add(`party:${v.dir}:lore`, ok(PARTY_LORE[v.trip.kind] || [])); add('party:intro', [this.pIntro(v, 0)]); continue; }
      const pool = [...(REMARKS[v.arch] || [])];
      if (this.weather && this.weather.wetness > 0.35) pool.push('Wet one out there.', 'Shake off by the stove, if you like.');
      if (h < 9) pool.push('Early start, eh?');
      if (h >= 19) pool.push('Getting on for supper.');
      add(`visitor:${v.arch}:remark`, ok(pool));
      add(`visitor:${v.arch}:hint`, this.hintList(v));
      add(`visitor:${v.arch}:lore`, this.loreOf(v));
      add(`visitor:${v.arch}:open`, ok(OPENERS[v.arch] || []).filter((w) => !(/^Morning/.test(w) && h >= 12) && !(/^Afternoon/.test(w) && (h < 12 || h >= 18))));
    }
    return out;
  }
  lakeHere() { const p = this.player; try { return this.tasks && typeof this.tasks.lakeNear === 'function' ? this.tasks.lakeNear(p.x, p.z, 8) || 0 : 0; } catch { return 0; } }
  // a party's trip in their words (tests, the console): tripWords of storyOf, grounded
  partyLines(party, dir = null, T = this.today) { const P = this.sched; if (!P) return []; const S = P.storyOf(party, T), F = this.groundCtx(); return tripWords(S, { T, dir, size: party.size }).filter((x) => GROUND.ok(x.text, F)); }
  // a party you talked to in a store knows you out there (party-camps.js, party-moves.js): a line, once a day, or null
  meet(v) {
    if (!v || !v.partyId) return;
    const e = this.world.entryPoints.find((x) => x.ep === v.ep), where = (e && e.name) || 'the'; // ("the Moose Lake store")
    const had = this.s.met[v.partyId];
    this.s.met[v.partyId] = { abs: had ? had.abs : this.today, ep: v.ep, where, exit: v.trip ? v.trip.exit : this.today, told: had ? had.told : null, dir: v.dir };
    this.pruneMet(); this.write();
  }
  pruneMet() { for (const [k, m] of Object.entries(this.s.met)) if (!m || this.today > (m.exit ?? m.abs) + 7) delete this.s.met[k]; }
  metOf(partyId) { const m = this.s.met[partyId]; return m && this.today <= (m.exit ?? m.abs) + 7 ? m : null; }
  metLine(party, T = this.today) {
    const m = party && this.metOf(party.id);
    if (!m || m.told === T || m.abs === T && this.day.hours < 0) return null;
    m.told = T; this.write();
    const ago = T - m.abs, when = ago <= 0 ? 'this morning' : ago === 1 ? 'yesterday' : ago < 7 ? WEEKDAYS[(((m.abs + 4) % 7) + 7) % 7] : 'last week';
    const r = seeded(hashKey(party.id), T, 0x3e7);
    return fill(pickR(r, MET_LINES), { store: m.where, when });
  }

  // --- gl-e: grounding ---------------------------------------------------------------------------------------------
  // the facts the lines are held to: the store you are in (its porch, its kind), the lake you are on
  groundCtx() {
    const o = this.outfitter, vis = o && o.visit, L = vis && vis.L ? vis.L : vis ? storeLayout(vis.ep) : null;
    const op = vis ? outfitterProfile(vis.ep, this.world) : null, p = this.player;
    // (the lake: at a store its landing's, whose ice the world shows there; out on the water the one you are on)
    let e = vis ? this.world.entryPoints.find((x) => x.ep === vis.ep) : null;
    // (the join: at a trailhead, stream B's lot or landing with no store, its landing's lake as at a store)
    if (!e && o && typeof o.entryHere === 'function' && p.onFoot) { try { const h = o.entryHere(p.x, p.z); e = h && h.e ? h.e : null; } catch { e = null; } }
    let lake = e && e.lake > 0 ? e.lake : 0;
    if (!lake) { try { lake = this.tasks && typeof this.tasks.lakeNear === 'function' ? this.tasks.lakeNear(p.x, p.z, 8) : 0; } catch { lake = 0; } }
    return GROUND.facts({ store: L, kind: op ? op.kind : null, cafe: vis && keeperKeyOf(vis.ep) === 30, lake, ep: vis ? vis.ep : null });
  }
  grounded(t, F = null) { return GROUND.ok(t, F || this.groundCtx()); }

  // --- round A-F: the parties out there (parties.js, party-camps.js) -------------------------------------------
  // A party as people: one record per party (key and room 'party:<id>'), each member's look and name seeded by the
  // party (dress, the visitors' names), who they are in a few words. party-camps.js fills in figs (where each member
  // stands or sits this hour, by member index; null for one in the tent or out on the water), live (the camp is
  // drawn) and hear (how far a greeting carries).
  partyPerson(party) {
    let v = this.partyPeople.get(party);
    if (v) { if (this.names.now() - (v.seen || 0) > 0.02) { v.seen = this.names.now(); this.keepNames(v, `party:${party.id}`); } return v; }
    const rng = seeded(party.ep, party.day, party.slot, 0x7a11), used = new Set();
    // (the draw as it was, then the name made this member's alone among the people about: NameBook)
    const nameFor = (m, i) => { const list = m.age === 'kid' ? KID_NAMES : m.age === 'old' ? OLD_NAMES : m.female ? F_NAMES : M_NAMES; let n = pickR(rng, list); for (let k = 0; k < 6 && used.has(n); k++) n = pickR(rng, list); used.add(n); return this.names.claim(`party:${party.id}#${i}`, n, poolOf(n)); };
    const guidePfd = pickR(rng, [0xd65428, 0xc8a22a, 0x2f6aa0]), troop = pickR(rng, [0xc8a22a, 0xd65428, 0x2f6aa0, 0x3f6a4a]);
    const members = party.members.map((m, i) => ({
      ...m, name: nameFor(m, i),
      look: dress(rng, { female: m.female, age: m.age === 'young' ? 'adult' : m.age, hatChance: m.age === 'kid' ? 0.15 : 0.5, pfd: party.kind === 'group' ? (i === 0 ? guidePfd : troop) : undefined }),
    }));
    members.forEach((m, i) => folkFor(m.look, { key: `party:${party.id}#${i}`, role: m.age === 'kid' ? 'kid' : 'party', young: m.age === 'young' }));
    for (const m of members) if (m.age === 'young') m.look.wear.scale = Math.min(m.look.wear.scale, 0.9); // the troop's teenagers
    const last = pickR(rng, SURNAMES), city = pickR(rng, CITIES), n = party.size;
    const who = party.kind === 'solo' ? `a solo paddler from ${city}` : party.kind === 'pair' ? `two paddlers from ${city}` : party.kind === 'family' ? `the ${last}s, from ${city}`
      : party.kind === 'group' ? `${pickR(rng, ['a scout troop', 'a church group', 'a youth group'])} out of ${city}, ${word(n)} of them` : `a party of ${word(n)} from ${city}`;
    v = { key: `party:${party.id}`, room: `party:${party.id}`, party: true, partyId: party.id, kind: party.kind, arch: 'party', ep: party.ep, name: members[0].name, first: members[0].name, last, city, who,
      members, figNames: members.map((m) => m.name), figs: [], live: false, hear: null, vars: { city, last }, seen: this.names.now() };
    this.partyPeople.set(party, v);
    return v;
  }
  // a person's names kept theirs (NameBook.keep); one given away while they were gone is changed everywhere it is said
  keepNames(v, key) {
    v.figNames.forEach((n, i) => {
      const k = this.names.keep(`${key}#${i}`, n);
      if (k === n) return;
      const re = new RegExp(`(?<![\\w.])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w])`); // (a whole name: "Jo", not the Jo of "Joanne")
      v.figNames[i] = k;
      if (v.members && v.members[i]) v.members[i].name = k;
      if (v.first === n) v.first = k;
      if (typeof v.name === 'string') v.name = v.name.replace(re, k);
    });
  }
  // round A-F, for the actor layer (people phase 2): a body of the pool lent out, hidden from this module's drawing
  // and posing until it is given back; null when none is free
  lend(owner = true) {
    const b = this.bodies.find((x) => !x.who && !x.lent); if (!b) return null;
    b.lent = owner; return b;
  }
  giveBack(b) { if (b && b.lent) { b.lent = null; b.who = null; b.park(); } }

  // r2 2 (verify): who of those wanted has a body, the nearest first. With more people about than bodies (a busy store
  // morning: a party of nine and two more at Moose Lake), the nearest-first cut had people popping out and in a few
  // metres off as two of them walked past each other in the ranking (13 in 90 s seen from the doorway). Now one drawn
  // keeps their body while still wanted, and a body changes hands only between two out of sight (or far off): someone
  // in view is never put away nor brought out of nothing; a spare body still goes to the nearest at once.
  keepOf(want, free) {
    if (want.length <= free.length) return want;
    const cam = this.camera;
    if (!cam) return [...want.filter((w) => w.must), ...want.filter((w) => !w.must)].slice(0, free.length);
    const drawn = (w) => free.some((b) => b.who && b.who.person === w.person && b.who.fig === w.fig);
    const P = this._vp || (this._vp = new THREE.Vector3());
    const seen = (w) => { if (w.d > 45) return false; const f = w.f; P.set(f.x, (Number.isFinite(f.y) ? f.y : 0) + 1, f.z).project(cam); return P.z < 1 && Math.abs(P.x) < 1.25 && Math.abs(P.y) < 1.25; };
    const keep = want.filter(drawn), rest = want.filter((w) => !drawn(w));
    for (const w of rest) {
      if (keep.length < free.length) { keep.push(w); continue; }
      if (seen(w)) continue;
      let vi = -1;
      for (let i = 0; i < keep.length; i++) if (keep[i].d > w.d + 1.5 && !seen(keep[i]) && (vi < 0 || keep[i].d > keep[vi].d)) vi = i;
      if (vi >= 0) keep[vi] = w;
    }
    // (r3 final: the keeper and the staffer (an extraAt person: the guide's gem is over them, E talks to them) always
    // have a body. A busy morning, eight of a party and the photographer in the store, left the summer help undrawn: the
    // gem over empty air and E a word with whoever stood there. Someone else gives theirs up, one out of sight first,
    // else the farthest; only the must-haves past the pool's size go without)
    for (const w of want) {
      if (!w.must || keep.includes(w)) continue;
      if (keep.length < free.length) { keep.push(w); continue; }
      let vi = -1;
      for (let i = 0; i < keep.length; i++) { const k = keep[i]; if (k.must) continue; if (vi < 0) { vi = i; continue; } const a = !seen(k), b = !seen(keep[vi]); if (a !== b ? a : k.d > keep[vi].d) vi = i; }
      if (vi >= 0) keep[vi] = w;
    }
    return keep;
  }
  // --- per frame ---------------------------------------------------------------------------------------------------
  update(dt) {
    const p = this.player;
    // the stores near you: settle who is there as you come near, and let them go once you are well away
    const near = [];
    for (const L of storeLayouts()) {
      const d = Math.hypot(L.centre.x - p.x, L.centre.z - p.z);
      if (d < NEAR_STORE) { if (!this.rosters.has(L.ep)) { const list = this.roster(L.ep, L); this.rosters.set(L.ep, list); warmFolk(list.flatMap((v) => (v.figs || []).map((f) => f && f.look && f.look.folk))); } else this.follow(this.rosters.get(L.ep), L); this.seat(this.rosters.get(L.ep), L); near.push(L.ep); }
      else if (d > NEAR_STORE + 20 && this.rosters.has(L.ep)) this.rosters.delete(L.ep);
    }
    for (const ep of [...this.rosters.keys()]) if (!storeLayout(ep)) this.rosters.delete(ep); // its tile let it go
    try { this.storeTick(dt, near); } catch (e) { if (!this.tickWarned) { this.tickWarned = true; console.warn('people: the store tick', e); } } // gl-e
    // the figures to draw: a store's people all together once you are within DRAW_R of its walls (so nobody comes into
    // being as you walk in, or as a tie-up puts you at the door), kept to DRAW_OUT; the nearest first
    const want = [];
    for (const ep of near) {
      const L = storeLayout(ep), ds = L ? Math.max(0, Math.hypot(L.centre.x - p.x, L.centre.z - p.z) - STORE_R) : Infinity;
      for (const v of this.rosters.get(ep) || []) v.figs.forEach((f, i) => {
        const drawn = this.bodies.some((b) => b.who && b.who.person === v && b.who.fig === i);
        if (ds < DRAW_R || (drawn && ds < DRAW_OUT)) want.push({ person: v, fig: i, f, d: Math.hypot(f.x - p.x, f.z - p.z) - (v.keeper || v.extra ? 5 : 0), must: !!(v.keeper || v.extra) }); // (r3 final: the keeper and the staffer always drawn: keepOf)
      });
    }
    for (const [ep, list] of this.lots) { const T = list.T, ds = T ? Math.hypot(T.lot.x - p.x, T.lot.z - p.z) : Infinity; if (ds < DRAW_R + 20) for (const v of list) v.figs.forEach((f, i) => want.push({ person: v, fig: i, f, d: Math.hypot(f.x - p.x, f.z - p.z) })); void ep; } // gl-e: a trailhead's lot
    if (this.extra) { try { for (const w of this.extra() || []) if (w && w.f) want.push(w); } catch (e) { console.warn('people.extra', e); } } // round A-F: the parties' camps
    want.sort((a, b) => a.d - b.d);
    const free = this.bodies.filter((b) => !b.lent), keep = this.keepOf(want, free); // (round A-F: a body lent out is the borrower's)
    for (const b of free) if (b.who && !keep.some((w) => w.person === b.who.person && w.fig === b.who.fig)) { b.who = null; b.park(); }
    for (const w of keep) {
      if (free.some((b) => b.who && b.who.person === w.person && b.who.fig === w.fig)) continue;
      const b = free.find((x) => !x.who); if (!b) break;
      b.who = { person: w.person, fig: w.fig };
      b.wear(w.f.look);
      b.s.yaw = 0; b.s.pitch = 0; b.s.turn = 0;
      b.show();
    }
    for (const b of this.bodies) if (b.folk && (b.who || b.lent)) b.folk.near(p.x, p.z);
    // pose them, each looking at you when you are near
    const W = this.world, G = this.ground || ((x, z) => (W.tiles && W.tiles.groundAt ? W.tiles.groundAt(x, z) : W.heightAt ? W.heightAt(x, z) : 0));
    const eye = V(p.x, (p.foot ? p.foot.y : p.altitude || 0) + 1.62, p.z), inStore = !!(this.outfitter && this.outfitter.visit && this.outfitter.visit.inside);
    for (const b of this.bodies) {
      if (!b.who || b.lent) continue;
      const v = b.who.person, f = v.figs[b.who.fig];
      if (!f) { b.who = null; b.park(); continue; } // (round A-F: a party's figure gone in for the night)
      // (ux 2026-11-13) whoever you talk with turns to face you, the story's people too (Tauno said "That's BRM fourteen"
      // with his back to you: storeTick turns only the store's visitors it holds)
      { const D = this.dialogue; if (D && D.convo && !v.keeper && f.spec && f.spec.pose !== 'sit' && f.spec.pose !== 'walk' && !f.path && (D.talkingTo(v.key) || D.talkingTo(`${v.key}#${b.who.fig}`))) { const want = Math.atan2(-(p.z - f.z), p.x - f.x); f.heading += clamp(wrapPi(want - f.heading), -3 * dt, 3 * dt); } }
      this.look(b, v, f, eye, dt, inStore);
      b.s.walk = f.walked || 0; // gl-e: the stride follows the metres walked; a browser's hand to the shelf
      if (f.spec.pose === 'browse') { f.reachT = (f.reachT || 0) + dt; const c = (f.reachT % 7) / 7; b.s.reach = c < 0.12 ? c / 0.12 : c < 0.3 ? 1 : c < 0.42 ? (0.42 - c) / 0.12 : 0; } else b.s.reach = 0;
      // r2: posed by the gait on the exact ground; a figure over ground not yet loaded is not drawn till it is (never
      // guessed: the coarse ground under it would sink or float them)
      if (W.isReady && !W.isReady(f.x, f.z)) { b.group.visible = false; continue; }
      if (!b.group.visible || b.rig.parent !== this.scene) b.show();
      b.s.breath += dt * Math.PI * 2 * 0.22;
      b.pose(f, dt, G);
    }
    if (p.onFoot) this.holdOff(dt);
    this.visitTick(); // content B: a new visit, a clean slate of lines
    this.mem.update(dt); // content B: the catches, the jobs paid and the loons, into the memory
    this.prompt();
    this.murmur(dt);
    { const c = this.dialogue && this.dialogue.convo; if (c && c.node && c.node.say) this.mark(c.node.say); } // (whatever a conversation shows is said)
    if ((this.checkT += dt) > 0.5) { this.checkT = 0; this.checkTasks(); }
  }
  // the head (and a little of the chest) toward you within reach, else an idle glance now and then; a standing visitor
  // turns round to you when you stand by them a while
  look(b, v, f, eye, dt, inStore) {
    const s = b.s, sc = f.look.wear.scale || 1;
    // gl-e: walking, the eyes ahead; talked to, the feet come round to you (storeTick turns the heading itself)
    if (f.spec.pose === 'walk' || f.held) s.turn *= 1 - damp(4, dt);
    if (f.spec.pose === 'walk') { s.yaw += (0 - s.yaw) * damp(4, dt); s.pitch += (0.08 - s.pitch) * damp(4, dt); s.look = 0; return; }
    const h = f.heading + s.turn;
    // two talking between themselves look at, and turn to, each other (murmur: they had said it to the shelves)
    const o = f.chat && this.clock < f.chat.until ? f.chat.to : null, chat = !!o && Math.hypot(o.x - f.x, o.z - f.z) < 5;
    if (chat) eye = V(o.x, o.y + (o.spec && o.spec.pose === 'sit' ? (o.spec.seat || 0.45) + 0.78 : 1.62), o.z);
    const dx = eye.x - f.x, dz = eye.z - f.z, d = Math.hypot(dx, dz);
    const lx = (dx * Math.cos(h) - dz * Math.sin(h)), lz = (dx * Math.sin(h) + dz * Math.cos(h));
    const reach = v.keeper ? (inStore ? KEEPER_LOOK_R : LOOK_R) : LOOK_R;
    let ty = 0, tp = 0, k = 3;
    const ang = Math.atan2(-lz, lx);
    if (d < reach && (Math.abs(ang) < (s.look > 0 ? 2.35 : 2.0) || v.keeper || chat)) { // (one looking keeps you a little further round: no in and out at the edge)
      const headY = f.y + (f.spec.pose === 'sit' ? f.spec.seat + 0.78 : 1.66) * sc;
      ty = clamp(Math.abs(ang) > 2.2 && ang * s.yaw < 0 ? -ang : ang, -1.25, 1.25); // (right behind: over the shoulder he is already looking over)
      tp = clamp(Math.atan2(headY - eye.y, Math.max(0.3, d)), -0.45, 0.5); k = 5;
      s.look = Math.min(1, s.look + dt);
      // standing visitors turn their feet to you when you stay near and to one side
      if (!v.keeper && f.spec.pose === 'stand' && (chat || (d < TALK_R + 1 && s.look >= 1)) && Math.abs(ang) > 0.85) s.turn = wrapPi(s.turn + Math.sign(ang) * Math.min(Math.abs(ang) - 0.6, 1.1 * dt));
    } else {
      s.look = 0;
      if ((s.glanceT -= dt) <= 0) {
        const away = Math.abs(s.glanceYaw) > 0.01;
        s.glanceYaw = away ? 0 : (Math.random() * 2 - 1) * 0.7; s.glancePitch = away ? 0 : (Math.random() - 0.5) * 0.25;
        s.glanceT = away ? 3 + Math.random() * 5 : 1.2 + Math.random() * 2;
      }
      ty = s.glanceYaw; tp = s.glancePitch + (f.spec.pose === 'counter' ? 0.12 : 0);
      if (!v.keeper && Math.abs(s.turn) > 0.01 && d > TALK_R + 2) s.turn *= 1 - damp(0.6, dt); // back to what they were doing
    }
    s.yaw += (ty - s.yaw) * damp(k, dt); s.pitch += (tp - s.pitch) * damp(k, dt);
  }
  // the walker is held off the people as off a trunk
  holdOff(dt = 1 / 60) {
    const p = this.player, L = storeLayouts().find((q) => Math.hypot(q.centre.x - p.x, q.centre.z - p.z) < 8), inDoor = L ? this.doorZone(L) : null;
    for (const b of this.bodies) {
      if (!b.who || b.lent || !b.who.person.figs[b.who.fig]) continue;
      const f = b.who.person.figs[b.who.fig], sit = f.spec.pose === 'sit', fx = Math.cos(f.heading), fz = -Math.sin(f.heading);
      const cx = f.x + (sit ? fx * 0.25 : 0), cz = f.z + (sit ? fz * 0.25 : 0), keep = (sit ? SEAT_KEEP : BODY_KEEP) * (f.look.wear.scale || 1);
      if (b.who.person.keeper) continue; // behind the counter: the counter holds you off
      const dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
      // (in the doorway there is no way round them: a quarter of a second against them and he squeezes by)
      b.squeeze = inDoor && !sit && d < keep + 0.05 && inDoor(cx, cz) ? (b.squeeze || 0) + dt : 0;
      if (b.squeeze > 0.25) continue;
      if (d < keep && d > 1e-4) { p.x = cx + (dx / d) * keep; p.z = cz + (dz / d) * keep; }
    }
  }

  // --- the prompt and the keys ----------------------------------------------------------------------------------------
  // whom you face within reach: a visitor takes E (from a hotspot too, when you face them more squarely than it); the
  // keeper at the counter is Q, the counter keeping E
  prompt() {
    const p = this.player, o = this.outfitter;
    this.focus = null; this.qFocus = null; this.claimsE = false;
    const free = p.onFoot && !p.teleporting && !p.input.paused && !(this.hud && (this.hud.paper || this.hud.big)) && !(o && (o.open || o.bunking)) && !(p.fishing && p.fishing.rodUp);
    if (!free || (this.quiet && this.quiet())) return;
    const fw = p.forward;
    let best = null, keeper = null;
    for (const b of this.bodies) {
      if (!b.who || b.lent) continue;
      const v = b.who.person, f = v.figs[b.who.fig];
      if (!f) continue;
      const dx = f.x - p.x, dz = f.z - p.z, d = Math.hypot(dx, dz), reach = v.keeper ? TALK_R + 0.6 : TALK_R;
      if (d > reach) continue;
      const dot = d > 1e-3 ? (dx * fw.x + dz * fw.z) / d : 1;
      if (dot < TALK_FACE && d > 0.9) continue;
      const score = dot - d * 0.15, c = { person: v, fig: b.who.fig, d, dot, score };
      if (v.keeper) { if (!keeper || score > keeper.score) keeper = c; } else if (!best || score > best.score) best = c;
    }
    if (!best && !keeper) return;
    const s = this.hotSpot();
    // E: a visitor you face (more squarely than the hotspot you also stand at), else the keeper away from any hotspot;
    // at the counter Q is a word with the keeper, whoever else stands by
    let e = null;
    if (best) {
      const at = s && s.p.at, ax = s ? (at ? at.x : s.p.x) - p.x : 0, az = s ? (at ? at.z : s.p.z) - p.z : 0, al = Math.hypot(ax, az) || 1;
      if (!s || !((ax * fw.x + az * fw.z) / al > best.dot + 0.05 && best.d > 1.0)) e = { ...best, key: 'E' };
    }
    if (!e && keeper && !s) e = { ...keeper, key: 'E' };
    const q = keeper && s && s.key === 'counter' ? { ...keeper, key: 'Q' } : null;
    if (!e && !q) return;
    // (ux 2026-11-13) with the dot on (pointer.js, on foot) it alone says what E does: this facing-based line said "Talk
    // to Sue" while the dot's label said "Open · the provisions shelf" and E opened the shelf (the dot takes E first).
    // The dot already names a person you point at ("E Talk · Sue"); the keeper's Q at the counter is on its label too.
    const ptr = o && o.pointer;
    if (ptr && ptr.on) { this.focus = e || q; this.qFocus = q; return; }
    // (fb4 join) the dot on the counter has the keeper's Q on its own label (outfitter.js asks keeperWord): no line here
    if (!e && q && o && o.pointer) { this.focus = q; this.qFocus = q; return; }
    const qText = q ? ` &nbsp; <kbd>Q</kbd>A word with ${esc(q.person.first)}` : '';
    if (e) p.prompt = { key: 'E', text: `${e.person.keeper ? `A word with ${esc(e.person.name)} · ${esc(e.person.who)}` : this.promptText(e.person, e.fig)}${qText}` };
    else p.prompt = { key: 'E', text: `${p.prompt && p.prompt.text ? p.prompt.text : 'The counter'}${qText}` };
    this.focus = e || q; this.qFocus = q;
    this.claimsE = !!e;
    if (e && p.input.pressed('KeyE')) this.talkTo(e.person, e.fig);
    else if (q && p.input.pressed('KeyQ')) this.talkTo(q.person);
  }
  // the store's hotspot you look at, in outfitter.spot()'s shape ({ key, p: { x, z, at } }). fb4 join (stream D's find:
  // Q at the counter never opened a word with the keeper while the dot existed): with the pointer, spot() is null and
  // the hotspot is the one the dot is on
  hotSpot() {
    const o = this.outfitter, ptr = o && o.pointer, p = this.player;
    if (!ptr) return o && typeof o.spot === 'function' ? o.spot() : null;
    const t = ptr.target, hot = o.visit && o.visit.inside && o.visit.L && Array.isArray(o.visit.L.hot) ? o.visit.L.hot : null;
    const h = t && hot ? hot.find((q) => q.key === t.ref) : null;
    return h ? { key: h.key, p: { x: p.x, z: p.z, at: { x: h.x, z: h.z } } } : null;
  }
  // the counter's Q on the dot's label (outfitter.js targetOf): a word with the keeper drawn at store ep, or null
  keeperWord(ep) {
    const b = this.bodies.find((x) => x.who && x.who.person.keeper && x.who.person.ep === Number(ep));
    if (!b) return null;
    const v = b.who.person;
    return { verb: `A word with ${v.first}`, run: () => this.talkTo(v) };
  }
  promptText(v, fig = 0) {
    const n = this.s.talked[v.key] || 0, t = this.taskOf(v);
    if (v.extra) return `Talk to ${esc(v.name)}${v.who ? ` · ${esc(v.who)}` : ''}`; // gl-e: someone another module stands here
    const first = esc(v.inParty ? (v.figNames && v.figNames[fig]) || v.first : v.first);
    if (v.inParty && !n) return `Talk to ${first} · ${esc(v.who)}`; // gl-e: a party member
    if (!n) return `Talk to ${esc(v.name)} · ${esc(v.who)}`;
    if (t && t.status === 'done') return t.kind === 'item' ? `Give ${first} the ${esc(t.label)}` : t.kind === 'photo' ? `Show ${first} the photo` : t.kind === 'fetch' ? `Give ${first} ${esc(t.short || 'it')}` : `Tell ${first} it’s delivered`;
    if (v.hasTask && !t && !this.s.paid[v.key] && n === 1) return `${first} · “I could use a hand”`;
    return `Talk to ${first}`;
  }

  // --- talking ----------------------------------------------------------------------------------------------------------
  say(v, words, secs = 8, first = false) { if (this.hud && words) this.hud.note(`${first ? v.name : v.first}${v.keeper || !first ? '' : `, ${v.who}`}: “${words}”`, secs); }
  // E (or Q at the counter): a conversation (dialogue.js), else (no dialogue in the build) their line as a note
  talkTo(key, fig = 0) {
    const v = typeof key === 'string' ? this.find(key) : key;
    if (!v) return null;
    if (v.party) return this.partyWord ? this.partyWord(v, fig) : null; // round A-F: a word from a party out there (a bark; gl-e: party-camps.js tells onTalk)
    if (v.extra) return this.extraTalk(v); // gl-e: someone another module stands here
    if (v.inParty) return this.dialogue ? this.pConverse(v, fig) : this.pTalk(v, fig); // gl-e: a party member in a store
    if (this.dialogue) return v.keeper ? this.keeperConverse(v) : this.converse(v);
    return v.keeper ? this.keeperTalk(v) : this.visitorTalk(v);
  }
  find(key) { for (const list of [...this.rosters.values(), ...this.lots.values()]) for (const v of list) if (v.key === key) return v; return null; }

  // --- what dialogue.js needs: speakers, barks --------------------------------------------------------------------
  // The speaker of a person's figure: their name and role, and their head (the bone when drawn, else the spot they stand
  // or sit at) while they are settled here; null once they are let go
  speakerOf(v, fig = 0) {
    const list = v._sp || (v._sp = []);
    if (list[fig]) return list[fig];
    const self = this, names = v.figNames || [v.first];
    return (list[fig] = {
      key: `${v.key}#${fig}`, person: v.key, name: v.keeper ? v.first : names[fig] || v.first, role: roleOf(v, fig),
      hear: v.party ? v.hear || null : null, // round A-F: a party's greeting carries over the water (main.js: dialogue's reach)
      get voice() { const f = v.figs && v.figs[fig]; return (f && f.look && f.look.voice) || null; }, // (ux: audio.speak)
      pos(out) {
        const f = v.figs[fig], roster = v.party ? null : v.lot ? self.lots.get(v.ep) : self.rosters.get(v.ep); // (gl-e: or a trailhead's lot)
        if (!f || (v.party ? !v.live : !roster || !roster.includes(v))) return null; // (round A-F: a party's, while its camp is drawn)
        const sc = f.look.wear.scale || 1, b = self.bodies.find((x) => x.who && x.who.person === v && x.who.fig === fig);
        if (b) { b.fig.bones.head.getWorldPosition(out); out.y += 0.16 * sc; return out; }
        return out.set(f.x, f.y + (f.spec.pose === 'sit' ? f.spec.seat + 0.78 : 1.66) * sc, f.z);
      },
    });
  }
  // a line by a figure's head, queued in their store's room (or a note, without dialogue.js)
  bark(v, fig, text, pri = PRI.ambient, next = null) {
    if (!text) return null;
    if (this.dialogue) {
      const id = this.dialogue.bark(this.speakerOf(v, fig), text, { room: v.room ?? v.ep, pri, next }); // (round A-F: a party's room is 'party:<id>')
      if (id != null) { this.mark(text); if (next && next.text) this.mark(next.text); } // content B: said (a line dropped for a more pressing one is not)
      return id;
    }
    this.mark(text);
    if (this.hud) this.hud.note(`${(v.figNames && v.figNames[fig]) || v.first}: “${text}”`, 6);
    return null;
  }
  // the keeper's hello as you come in and goodbye as you go (outfitter.js): a bark by their head; false when there is
  // no dialogue or no keeper here (the caller writes the note itself)
  keeperSays(ep, words, moment = 'hello') {
    if (!this.dialogue || !words) return false;
    ep = Number(ep);
    let list = this.rosters.get(ep);
    if (!list) { const L = storeLayout(ep); if (!L) return false; list = this.roster(ep, L); this.rosters.set(ep, list); }
    const k = list.find((v) => v.keeper); if (!k) return false;
    // content B: coming in, what they know of you (back from a trip, a fish, a job, a long while) in place of a plain
    // hello; going, a goodbye not said yet this visit (or none)
    this.visitTick();
    if (moment === 'hello' || moment === 'passing' || moment === 'ride') { const mh = this.memoryHello(ep); if (mh) words = mh; }
    if (this.said.has(words) || !this.grounded(words)) { // (gl-e: or not true here and now)
      const op = outfitterProfile(ep, this.world), pool = op && op.keeper && op.keeper.moments ? op.keeper.moments[moment === 'goodbye' ? 'goodbye' : 'hello'] || [] : [];
      words = this.fresh(forHourPool(pool, this.day.hours));
      if (!words) return true; // (a nod: nothing new to say)
    }
    this.mark(words);
    this.dialogue.bark(this.speakerOf(k, 0), words, { room: ep, pri: moment === 'goodbye' ? PRI.reply : PRI.greet });
    return true;
  }
  // Passing remarks: a visitor as you come within REMARK_R, or anyone within ROOM_R a moment after you come into their
  // room (each once, then not for REMARK_GAP s, and then only now and then); a pair between themselves once you have
  // been in the room a while; the keeper over the counter once a visit while you browse. Who is pressing (a hook, a
  // thing you bring them) goes first; the queue in dialogue.js keeps it to one at a time in the room.
  murmur(dt) {
    const D = this.dialogue, p = this.player, o = this.outfitter, vis = o && o.visit;
    this.clock += dt;
    if (vis) { if (this.roomEp !== vis.ep) { this.roomEp = vis.ep; this.roomT = 0; } if (vis.inside) this.roomT += dt; } else { this.roomEp = null; this.roomT = 0; }
    if (!D || D.talking || !p.onFoot || p.teleporting || (this.quiet && this.quiet()) || (o && (o.open || o.bunking)) || (this.hud && this.hud.paper)) return;
    const inside = !!(vis && vis.inside);
    for (const b of this.bodies) {
      if (!b.who || b.lent || b.who.person.party || b.who.person.extra) continue; // (round A-F: a party's greeting is party-camps.js's; gl-e: and someone another module stands speaks for themselves)
      const v = b.who.person, fi = b.who.fig, f = v.figs[fi];
      const m = v._m || (v._m = { near: false, last: -1e9, n: 0, pair: false, idle: false });
      const d = Math.hypot(f.x - p.x, f.z - p.z), here = inside && this.roomEp === v.ep;
      if (v.keeper) {
        const hook = here && !m.hooked && this.roomT > 6 && this.clock - (m.spoke || -1e9) > 20 ? this.keeperHook(v.ep) : null; // content B
        if (hook && !this.said.has(hook)) { if (this.bark(v, 0, hook, PRI.hook) != null) m.hooked = true; continue; } // (while their hello waits, it waits too)
        if (here && !m.idle && this.roomT > KEEPER_IDLE_AFTER && this.clock - (m.spoke || -1e9) > 30) {
          m.idle = true;
          const op = outfitterProfile(v.ep, this.world), pool = KEEPER_IDLE[(op && op.keeper && op.keeper.manner) || 'warm'] || KEEPER_IDLE.warm;
          const w = this.fresh(pool);
          if (w) this.bark(v, 0, w, PRI.ambient);
        }
        continue;
      }
      if (fi !== 0) continue; // a pair's remarks are the first figure's; the second answers in their talk
      const near = d < REMARK_R || (here && this.roomT > ROOM_SETTLE && d < ROOM_R);
      if (near && !m.near && this.clock - m.last > REMARK_GAP && (m.n === 0 || Math.random() < 0.6)) {
        const w = this.remarkFor(v);
        if (w) { this.bark(v, 0, w.text, w.pri); m.last = this.clock; m.n++; }
      }
      m.near = near;
      const talk = v.inParty && (v.arch === 'family' || v.arch === 'guide' || v.arch === 'scouts' || v.figs.length < 2 || v.figs[1].where !== 'store') ? null : PAIRS[v.arch]; // (gl-e: a party's pair talk, two of them inside)
      if (talk && v.figs.length > 1 && !m.pair && here && this.roomT > PAIR_AFTER && d < 9.5) {
        m.pair = true;
        const fresh2 = talk.filter(([a2, c2]) => !this.said.has(a2[1]) && !this.said.has(c2[1])); // content B: not twice in a visit
        if (!fresh2.length) continue;
        const [a, c] = pickR(Math.random, fresh2);
        { const A = v.figs[a[0]], C = v.figs[c[0]]; if (A && C && A !== C) { const until = this.clock + 10; A.chat = { to: C, until }; C.chat = { to: A, until }; } }
        this.bark(v, a[0], a[1], PRI.ambient, { sp: this.speakerOf(v, c[0]), text: c[1], room: v.ep, pri: PRI.ambient + 0.4 });
      }
    }
  }
  // what a visitor says as you pass: what you bring them, what they need, thanks, else their own remarks and the hour's
  remarkFor(v) {
    const t = this.taskOf(v), ok = (text, pri) => (text && !this.said.has(text) ? { text, pri } : null); // content B: not twice in a visit
    if (t && t.status === 'done') return ok(doneRemark(t), PRI.hook);
    if (this.s.paid[v.key]) return Math.random() < 0.5 ? ok('Thanks again for that.', PRI.ambient) : null;
    if (t) return ok(statusWords(t), PRI.ambient);
    if (v.hasTask && HOOK[v.arch] && !this.said.has(HOOK[v.arch])) return { text: HOOK[v.arch], pri: PRI.hook };
    if (this.pools && Math.random() < 0.25) { const sl = this.poolLine('remark', { ep: v.ep, arch: v.arch }); if (sl) return { text: sl.text, pri: PRI.ambient }; } // st-t: a story bark, one in four at most
    const pool = [...(REMARKS[v.arch] || ['Hello.'])], h = this.day.hours, wet = this.weather && this.weather.wetness > 0.35;
    if (wet) pool.push('Wet one out there.', 'Shake off by the stove, if you like.');
    if (h < 9) pool.push('Early start, eh?');
    if (h >= 19) pool.push('Getting on for supper.');
    if (v.arch === 'monitor' && KINDS.secchi) pool.push('The lake monitors always want more readings. Ask at the counter if there’s a disk to borrow.'); // content B: stream A's secchi notices
    const w = this.fresh(pool);
    return w ? { text: w, pri: PRI.ambient } : null;
  }

  // --- the conversations (dialogue.js) --------------------------------------------------------------------------------
  asked(v) { return this.s.asked[v.key] || (this.s.asked[v.key] = { area: 0, self: 0, news: 0, place: 0 }); }
  // a visitor's tree: the greeting, then the area, them, their task and goodbye
  converse(v) {
    const n = this.s.talked[v.key] || 0;
    this.s.talked[v.key] = n + 1;
    this.emitTalk({ kind: 'visitor', ep: v.ep }); // gl-e
    if (v.hasTask && !this.s.paid[v.key] && !this.s.tasks[v.key]) this.prepare(v); // written up while you talk
    this.write();
    const first = n === 0, t = this.taskOf(v);
    let say;
    if (first) say = `${opener(v.arch, this.day.hours, this.groundCtx())} ${(INTRO[v.arch] || (() => ''))(v)}`.trim();
    else if (t && t.status === 'done') say = doneRemark(t);
    else if (t) say = statusWords(t);
    else if (this.s.paid[v.key]) say = THANKS[v.arch] || 'Thank you again.';
    else say = this.fresh(AGAIN[v.arch] || ['Hello again.', 'Back again?']);
    this.visitTick();
    if (!say || this.said.has(say)) say = this.fresh([...(AGAIN[v.arch] || []), 'Hello again.', 'Back again?', 'Oh, hello.']) || 'Mm?'; // content B: not twice in a visit
    this.mark(say);
    if (v._m) v._m.last = this.clock; // no remark straight after
    return this.dialogue.open({ speaker: this.speakerOf(v, 0), name: v.name, role: v.who, room: v.ep, start: () => ({ say, choices: this.vChoices(v) }), bye: () => { const b = this.fresh(BYE[v.arch] || ['Good paddling.']); if (b) this.mark(b); return b; } });
  }
  vChoices(v) {
    const a = this.asked(v), hints = this.hintList(v), lore = this.loreOf(v), t = this.taskOf(v), out = [];
    out.push({ text: a.area ? 'Anything else worth knowing?' : 'What’s good around here?', dim: a.area >= hints.length, go: () => this.vArea(v) });
    out.push({ text: a.self ? 'Go on.' : 'Tell me about yourself.', dim: a.self >= lore.length, go: () => this.vSelf(v) });
    if (t && t.status === 'done') out.push({ text: doneChoice(t), kind: 'task', go: () => this.vClaim(v, t) });
    else if (t) out.push({ text: aboutChoice(t), kind: 'task', go: () => ({ say: statusWords(t), choices: this.vChoices(v) }) });
    else if (v.hasTask && ARCH[v.arch] && ARCH[v.arch].task && !this.s.paid[v.key]) out.push({ text: 'Need a hand with anything?', kind: 'task', go: () => this.vAsk(v) }); // (content B: a kind with no task never asks)
    out.push({ text: 'Goodbye.', kind: 'bye', go: () => null });
    return out;
  }
  // their hints, in turn (each told on the map where it means some water), then that they have told you all they know
  hintList(v) {
    const A = ARCH[v.arch]; if (!A) return [];
    const at = this.today * 8 + Math.floor(this.day.hours / 3); // (gl-e: written again every three hours: the weather, the ground)
    if (v._hints && v._hintsAt === at) return v._hints;
    v._hintsAt = at;
    const H = new HintWriter(this, v.ep, seeded(v.ep, this.week, v.arch.length, 0x4a17)), out = [];
    const F = this.groundCtx();
    for (const k of A.hints) { const fn = HINTS[k]; if (!fn) continue; try { const h = fn(H, v, 0, this); if (h && h.text && !out.some((x) => x.text === h.text) && GROUND.ok(h.text, F)) out.push(h); } catch (e) { console.warn('people: a hint', k, e); } } // (gl-e: only what is true now)
    return (v._hints = out);
  }
  vArea(v) {
    const a = this.asked(v), list = this.hintList(v);
    let say;
    let h = null;
    if (a.area < list.length) { h = list[a.area++]; say = h.text; this.write(); }
    else say = this.fresh([NO_MORE[v.arch] || 'That’s about all I know. The rest you find out on the water.', ...NO_MORE2]) || NO_MORE2[0];
    this.mark(say);
    return { say, choices: this.markChoice(v, h && h.ring ? h : null, () => this.vChoices(v)) };
  }
  // about them: their lore lines, their route or their history where those are hints of theirs
  loreOf(v) {
    if (v._lore && v._loreAt === this.today) return v._lore;
    v._loreAt = this.today;
    const out = [];
    for (const l of LORE[v.arch] || []) {
      if (typeof l === 'function') { out.push(l(v)); continue; }
      if (typeof l === 'string' && l !== 'route' && l !== 'history' && !this.grounded(l)) continue; // gl-e
      if (l === 'route' || l === 'history') { try { const H = new HintWriter(this, v.ep, seeded(v.ep, this.week, 0x10e)), h = HINTS[l](H, v, 0, this); if (h && h.text) out.push(h.text); } catch { /* the place has none */ } continue; }
      out.push(l);
    }
    return (v._lore = out);
  }
  vSelf(v) {
    const a = this.asked(v), list = this.loreOf(v);
    let say;
    if (a.self < list.length) { say = list[a.self++]; this.write(); }
    else say = this.fresh([NO_SELF[v.arch] || 'Not much more to tell.', ...NO_MORE2]) || NO_MORE2[0];
    this.mark(say);
    return { say, choices: this.vChoices(v) };
  }
  // their task: asked (written up when the talk began; a lost thing may take a moment), then taken on or not
  vAsk(v) {
    const job = this.prepare(v);
    const ready = () => {
      const r = job && job.result, k = r ? KINDS[r.kind] : null;
      if (!r || !k || spotClash(this.tasks, r)) { v.hasTask = false; return { say: NO_TASK[v.arch] || 'No, I’m all right. Thanks, though.', choices: this.vChoices(v) }; }
      let p = 0;
      try { p = k.pay({ kind: r.kind, from: v.ep, band: 'medium', ...r.fields }); } catch { p = 0; }
      return { say: `${r.ask}${p ? ` ${pay(p)}` : ''}`, choices: [
        { text: 'I’ll do it.', kind: 'task', go: () => { const w = this.offer(v); return { say: w === 'wait' ? 'Hang on, let me think where it was.' : w ? ACCEPT[v.arch] || 'Thank you.' : NO_TASK[v.arch] || 'No, I’m all right. Thanks, though.', choices: this.vChoices(v) }; } },
        { text: 'Not right now.', go: () => ({ say: LATER[v.arch] || 'No trouble. I’m here a while yet.', choices: this.vChoices(v) }) },
      ] };
    };
    if (!job) return ready();
    return 'result' in job ? ready() : job.then(ready, ready);
  }
  vClaim(v, t) {
    const words = this.claimWith(v, t);
    return { say: words, choices: this.vChoices(v) };
  }
  // --- gl-e: a party member in a store: their trip, from their own schedule ------------------------------------------
  storyFor(v) {
    const P = this.sched; if (!P || !v.trip || typeof P.storyOf !== 'function') return null;
    try { return P.storyOf(v.trip, this.today); } catch (e) { console.warn('people: a story', e); return null; }
  }
  tripLines(v) {
    const S = this.storyFor(v), F = this.groundCtx();
    return tripWords(S, { T: this.today, dir: v.dir, size: v.trip ? v.trip.size : 2 }).filter((x) => GROUND.ok(x.text, F));
  }
  pIntro(v, fig) {
    const p = v.trip, n = p ? p.size : 2, name = (v.figNames && v.figNames[fig]) || v.first, op = opener(v.dir === 'out' ? 'returning' : 'trippers', this.day.hours, this.groundCtx());
    const lead = fig === 0 ? `I’m ${name}.` : `${name}. I’m with ${v.first}.`;
    if (v.dir === 'in') {
      const what = p && p.kind === 'group' ? `${cap(num(n))} of us in ${num(p.canoes)} canoes` : p && p.kind === 'family' ? 'The whole family' : n === 1 ? 'Just me' : `${cap(num(n))} of us`;
      return `${op} ${lead} ${what}, going in today.`;
    }
    const nights = p ? p.exit - p.day : 0;
    return `${op} ${lead} We just came off the water: ${num(nights)} ${nights === 1 ? 'night' : 'nights'}.`;
  }
  pConverse(v, fig = 0) {
    const n = this.s.talked[v.key] || 0;
    this.s.talked[v.key] = n + 1;
    this.meet(v);
    this.emitTalk({ kind: 'visitor', partyId: v.partyId, ep: v.ep, dir: v.dir });
    if (v.hasTask && !this.s.paid[v.key] && !this.s.tasks[v.key]) this.prepare(v);
    this.write();
    this.visitTick();
    const t = this.taskOf(v);
    let say = !n ? this.pIntro(v, fig) : t && t.status === 'done' ? doneRemark(t) : t ? statusWords(t) : this.fresh(['Hello again.', 'Back again?', 'Oh, hi.']) || 'Mm?';
    this.mark(say);
    if (v._m) v._m.last = this.clock;
    const name = (v.figNames && v.figNames[fig]) || v.first;
    return this.dialogue.open({ speaker: this.speakerOf(v, fig), name, role: v.who, room: v.ep, start: () => ({ say, choices: this.pChoices(v, fig) }),
      bye: () => { const b = this.fresh(v.dir === 'in' ? ['Maybe we’ll see you out there.', 'See you on the water.', 'Have a good one.'] : ['Enjoy it out there.', 'Go on, then. We’re jealous.', 'Paddle safe.']); if (b) this.mark(b); return b; } });
  }
  pChoices(v, fig) {
    const a = this.asked(v), out = [], lines = this.tripLines(v), t = this.taskOf(v);
    if (v.dir === 'in') out.push({ text: a.area ? 'Say that again?' : 'Where are you headed?', dim: a.area >= lines.length, go: () => this.pTrip(v, fig) });
    else out.push({ text: a.area ? 'What else?' : 'How was it?', dim: a.area >= lines.length, go: () => this.pTrip(v, fig) });
    const lore = PARTY_LORE[v.trip ? v.trip.kind : 'pair'] || PARTY_LORE.pair;
    out.push({ text: a.self ? 'Go on.' : v.dir === 'in' ? 'Been in before?' : 'Would you go again?', dim: a.self >= lore.length, go: () => this.pSelf(v, fig) });
    if (t && t.status === 'done') out.push({ text: doneChoice(t), kind: 'task', go: () => ({ say: this.claimWith(v, t), choices: this.pChoices(v, fig) }) });
    else if (t) out.push({ text: aboutChoice(t), kind: 'task', go: () => ({ say: statusWords(t), choices: this.pChoices(v, fig) }) });
    else if (v.hasTask && !this.s.paid[v.key]) out.push({ text: 'Need a hand with anything?', kind: 'task', go: () => this.vAsk(v) });
    out.push({ text: 'Goodbye.', kind: 'bye', go: () => null });
    return out;
  }
  pTrip(v, fig) {
    const a = this.asked(v), lines = this.tripLines(v);
    let say;
    if (a.area < lines.length) { say = lines[a.area++].text; this.write(); } else say = this.fresh(v.dir === 'in' ? ['That’s the plan, anyway.', 'If the wind lets us.'] : ['That’s the trip. I’d go back tomorrow.', 'That’s about it. Best week of the year.']) || 'That’s about it.';
    this.mark(say);
    return { say, choices: this.pChoices(v, fig) };
  }
  pSelf(v, fig) {
    const a = this.asked(v), lore = (PARTY_LORE[v.trip ? v.trip.kind : 'pair'] || PARTY_LORE.pair).filter((l) => this.grounded(l));
    let say;
    if (a.self < lore.length) { say = lore[a.self++]; this.write(); } else say = this.fresh(NO_MORE2) || NO_MORE2[0];
    this.mark(say);
    return { say, choices: this.pChoices(v, fig) };
  }
  // no dialogue in the build: their first line as a note
  pTalk(v, fig) { this.meet(v); const l = this.tripLines(v)[0]; const w = l ? l.text : this.pIntro(v, fig); this.say(v, w, 9, true); return w; }
  // someone another module stands in a store: their own conversation (talk), else their lines in turn as barks
  extraTalk(v) {
    const rec = v.extra;
    this.emitTalk({ kind: 'visitor', ep: v.ep, extra: rec.key });
    if (typeof rec.talk === 'function') { try { return rec.talk(v); } catch (e) { console.warn('people: extra talk', e); } }
    const lines = typeof rec.lines === 'function' ? rec.lines(v) : rec.lines || [];
    if (!lines.length) return null;
    const w = lines[Math.min(rec.n++, lines.length - 1)];
    this.bark(v, 0, w, PRI.reply);
    return w;
  }
  // --- content B: the keeper as a person (talk-keepers.js, talk-rumours.js, talk-memory.js) ------------------------
  // The keeper's tree (the owner's content pass, 2026-10-25): the week's word on the water (rumours that point at real
  // lakes, sites and portages, pencilled on the map), their arc's next beat in gold when it is ready (else "Ask about…":
  // their life, how you are doing and their advice, what else they talk about as the season opens it, the place), the
  // counter, goodbye. Four choices at most; nothing said twice in a visit.
  keeperConverse(v) {
    const op = outfitterProfile(v.ep, this.world), pr = this.profile, d = this.day, ch = this.charOf(v.ep), m = ch ? ch.manner : 'warm';
    const n = this.s.talked[v.key] || 0, stamp = `${d.year}-${d.doy}`;
    this.s.talked[v.key] = n + 1;
    this.emitTalk({ kind: 'keeper', ep: v.ep }); // gl-e
    if (pr && this.s.chat[v.ep] !== stamp) { this.s.chat[v.ep] = stamp; pr.raise(v.ep, STANDING_CHAT); } // the first word of the day
    const days = this.s.visits[v.ep] || (this.s.visits[v.ep] = []);
    if (!days.includes(this.today)) { days.push(this.today); if (days.length > 40) days.shift(); }
    this.write();
    if (v._m) v._m.spoke = this.clock;
    this.visitTick();
    const again = this.kTalked.has(v.ep), O = KEEPER_OPEN[m] || KEEPER_OPEN.warm;
    this.kTalked.add(v.ep);
    const say = this.fresh(again ? O.again : O.first) || this.fresh([...O.first, ...O.again]) || KEEPER_ASK[m] || 'What can I do for you?';
    this.mark(say);
    const L = this.landingOf(v.ep), name = L && L.name ? L.name : null;
    return this.dialogue.open({ speaker: this.speakerOf(v, 0), name: v.name, role: name ? `the keeper · ${name}` : 'the keeper', room: v.ep,
      start: () => ({ say, choices: this.kChoices(v) }),
      bye: () => this.kBye(v, op) });
  }
  // their goodbye: one not said yet this visit (none, and they let you go with a nod)
  kBye(v, op = outfitterProfile(v.ep, this.world)) {
    const pool = op && op.keeper && op.keeper.moments ? forHourPool(op.keeper.moments.goodbye || [], this.day.hours) : [];
    const w = this.fresh(pool);
    if (w) this.mark(w);
    return w;
  }
  kChoices(v) {
    const ch = this.charOf(v.ep), m = ch ? ch.manner : 'warm', ws = this.wordState(v.ep), list = this.wordList(v), out = [];
    // (the start round: what another module asks of a keeper first, starter.js's first night out; each (v) → a choice or null)
    for (const f of this.extraChoices || []) { try { const c = f(v); if (c) out.push(c); } catch (e) { console.warn('people: a keeper choice', e); } }
    const more = list.slice(ws.n).some((x) => !this.said.has(x.text)), none = this.fresh(NO_WORD[m] || NO_WORD.warm);
    if (more || none) out.push({ text: ws.n ? 'Anything else on the water?' : 'What’s the word on the water?', dim: !more, go: () => this.kWord(v) });
    const beat = this.arcBeat(v.ep);
    if (beat) out.push({ text: beat.ask, kind: 'arc', go: () => this.kBeat(v, beat) });
    if ((!beat || this.storyItems(v).length) && this.askList(v).length) out.push({ text: 'Ask about…', go: () => this.kAsk(v) }); // (st-t: a ready story topic keeps "Ask about…" beside the arc's beat; no sources: as before)
    out.push({ text: 'The counter, please: a ride, a bunk, what I’m owed.', kind: 'counter', go: () => ({ end: true, after: () => this.openCounter(v) }) });
    out.push({ text: 'Goodbye.', kind: 'bye', go: () => null });
    return out;
  }
  // the week's word: three rumours from their country, the weather coming, then the keeper's own talk of the season
  wordState(ep) {
    const w = this.s.word[ep];
    if (!w || w.week !== this.week) this.s.word[ep] = { week: this.week, n: 0 };
    return this.s.word[ep];
  }
  wordList(v) {
    const key = `${v.ep}:${this.week}`, ch = this.charOf(v.ep), m = ch ? ch.manner : 'warm', d = this.day;
    let base = this.wordCache.get(key);
    if (!base) {
      const H = new HintWriter(this, v.ep, seeded(v.ep, this.week, 0x5e11));
      const ctx = { doy: d.doy, year: d.year, hours: d.hours, manner: m, uniques: this.uniques, avoid: new Set(this.s.rumoured[v.ep] || []) };
      let rum = [];
      try { rum = rumoursFor(H, ctx); } catch (e) { console.warn('people: rumours', e); }
      base = rum.map((r, i) => ({ ...r, text: leadIn(m, r.text, i) }));
      // the keeper's own talk: the season's, the place's, the manner's, and their insider hints at standing 2
      const op = ch && ch.op, pr = this.profile, seen = new Set(base.map((x) => x.text));
      for (let k = 0, got = 0; op && k < 14 && got < 2; k++) {
        const t = keeperLine(op, 'chat', { rep: pr ? pr.outfitter(v.ep).rep : 0, doy: d.doy, n: this.week * 31 + k, hours: d.hours });
        if (t && !seen.has(t)) { seen.add(t); base.push({ id: `chat:${k}`, kind: 'chat', text: t, heard: true }); got++; }
      }
      if (this.wordCache.size > 12) this.wordCache.delete(this.wordCache.keys().next().value);
      this.wordCache.set(key, base);
    }
    // the weather, now (it changes within a week): after the rumours
    const F = this.groundCtx(), out = base.filter((x) => GROUND.ok(x.text, F)), wx = this.weatherWord(v.ep, m); // (gl-e: only what is true now)
    if (wx) out.splice(Math.min(3, out.length), 0, { id: 'weather', kind: 'weather', text: wx });
    if (this.pools && out.length >= 3) { const sl = this.poolLine('word', { ep: v.ep, keeper: v.name }); if (sl) out.splice(Math.min(2, out.length), 0, { id: `story:${sl.id || sl.text.slice(0, 24)}`, kind: 'story', text: sl.text, heard: false }); } // st-t: one in four at most
    return out;
  }
  weatherWord(ep, m) {
    let w = null;
    try { w = new HintWriter(this, ep, seeded(ep, this.today, 0x3a7)).weather(); } catch { w = null; }
    if (!w) return null;
    if (!w.when) return w.text;
    const t = { warm: `The radio says ${w.what} ${w.when}, dear.`, dry: `The radio promises ${w.what} ${w.when}. The radio lies, but not about that.`, gruff: `${cap(w.what)} ${w.when}.`, 'old hand': `My knee says ${w.what} ${w.when}. The radio agrees with my knee.`, keen: `Okay, the forecast says ${w.what} ${w.when}!`, precise: `Forecast: ${w.what} ${w.when}. The glass agrees.` }[m] || `${cap(w.what)} ${w.when}.`;
    return w.storm ? `${t} Be off the big water when it comes.` : t;
  }
  kWord(v) {
    const ch = this.charOf(v.ep), m = ch ? ch.manner : 'warm', ws = this.wordState(v.ep), list = this.wordList(v);
    let say = null, mark = null;
    while (ws.n < list.length && !say) {
      const it = list[ws.n++];
      if (this.said.has(it.text)) continue;
      say = it.text;
      if (it.ring || it.heard) mark = it; // (pencilled only when you ask: markChoice)
      if (it.kind !== 'chat' && it.kind !== 'weather' && it.id) { const r = this.s.rumoured[v.ep] || (this.s.rumoured[v.ep] = []); if (!r.includes(it.id)) { r.push(it.id); if (r.length > 15) r.shift(); } }
    }
    this.write();
    if (!say) say = this.fresh(NO_WORD[m] || NO_WORD.warm) || (NO_WORD[m] || NO_WORD.warm)[0];
    this.mark(say);
    return { say, choices: this.markChoice(v, mark, () => this.kChoices(v)) };
  }

  // "Ask about…": up to three things to ask, the newest first, and "That's all."
  askList(v) {
    const ch = this.charOf(v.ep); if (!ch) return [];
    const T = this.s.topics, told = (id) => T[`${v.ep}:${id}`] || 0, out = [];
    const visits = (this.s.visits[v.ep] || []).length, trips = this.mem.state.trips.length, rep = this.profile ? this.profile.outfitter(v.ep).rep : 0, doy = this.day.doy;
    const open = (g) => !g || ((g.trips == null || trips >= g.trips) && (g.visits == null || visits >= g.visits) && (g.rep == null || rep >= g.rep) && (g.from == null || doy >= g.from));
    for (const t of ch.topics) if (open(t.gate) && !told(t.id)) out.push({ id: t.id, text: t.ask, pri: t.gate ? 3 : 2, tag: t.gate ? 'new' : null, go: () => this.kTopic(v, t) });
    const st = this.mem.stats();
    if ((st.trips || st.fish || st.tasks) && T[`${v.ep}:how`] !== this.today) out.push({ id: 'how', text: 'How am I doing?', pri: 2.5, go: () => this.kHow(v) });
    if (told('self') < ch.past.length) out.push({ id: 'self', text: told('self') ? 'Tell me more about yourself.' : 'Tell me about yourself.', pri: told('self') ? 1.2 : 1.8, go: () => this.kPast(v) });
    const place = this.placeOf(v);
    if (told('place') < place.length) out.push({ id: 'place', text: told('place') ? 'What else about this place?' : 'Tell me about this place.', pri: told('place') ? 1 : 1.5, go: () => this.kPlace(v) });
    // st-t: the story's topics (addTalkSource), up to three of their own; the keeper's own fill the rest (four at most)
    const sti = this.storyItems(v);
    if (sti.length) { const mine = out.sort((a, b) => b.pri - a.pri).slice(0, Math.max(1, 3 - Math.min(3, sti.length))); return [...sti.slice(0, 3), ...mine]; }
    // /st-t
    return out.sort((a, b) => b.pri - a.pri).slice(0, 3);
  }
  askChoices(v) {
    const ch = this.charOf(v.ep), m = ch ? ch.manner : 'warm', list = this.askList(v);
    const out = list.map((t) => ({ text: t.text, tag: t.tag, go: t.go }));
    out.push({ text: list.length ? 'That’s all.' : 'Thanks.', go: () => { const say = this.fresh(ASK_DONE[m] || ASK_DONE.warm) || 'Mm.'; this.mark(say); return { say, filler: true, choices: this.kChoices(v) }; } });
    return out;
  }
  kAsk(v) {
    const ch = this.charOf(v.ep), m = ch ? ch.manner : 'warm';
    const say = this.fresh(ASK_PROMPT[m] || ASK_PROMPT.warm) || 'Go on.';
    this.mark(say);
    return { say, filler: true, choices: this.askChoices(v) };
  }
  // a line, and a second after "Go on." when there is one; then back to what else you can ask
  twoLines(v, lines, more = 'Go on.') {
    const [a, b] = lines.map((t) => this.words(this.charOf(v.ep), t));
    this.mark(a);
    if (!b) return { say: a, choices: this.askChoices(v) };
    return { say: a, choices: [{ text: more, go: () => { this.mark(b); return { say: b, choices: this.askChoices(v) }; } }] };
  }
  kTopic(v, t) { this.s.topics[`${v.ep}:${t.id}`] = (this.s.topics[`${v.ep}:${t.id}`] || 0) + 1; this.write(); return this.twoLines(v, t.say); }
  kPast(v) {
    const ch = this.charOf(v.ep), k = `${v.ep}:self`, i = this.s.topics[k] || 0;
    if (i >= ch.past.length) { const say = this.fresh(NO_PAST[ch.manner] || NO_PAST.warm) || 'That’s about it.'; this.mark(say); return { say, choices: this.askChoices(v) }; }
    this.s.topics[k] = i + 1; this.write();
    const say = ch.past[i]; this.mark(say);
    return { say, choices: this.askChoices(v) };
  }
  // the place in the keeper's words: what kind of place it is and where, the long carry, the deep water, the sites
  placeOf(v) {
    if (v._place) return v._place;
    const op = outfitterProfile(v.ep, this.world); if (!op) return [];
    const f = op.facts || {}, out = [];
    out.push(`We’re ${op.kindWords} on ${theWater(op.lake)}${op.area ? `, up ${op.area}` : ''}.${f.town ? ` ${f.town}’s ${miles(f.townKm)} miles back down the road.` : ''}`);
    if (f.longest) out.push(`The long carry round here is ${f.longest}. It sorts people out.`);
    if (f.deep && f.deep.length) out.push(`Deep water near by: ${listWords(f.deep)}. That’s lake trout country.`);
    if (f.camps >= 10) out.push(`There are ${f.camps >= 100 ? 'over a hundred' : `${Math.floor(f.camps / 10) * 10}-odd`} campsites within a day of here. You’ll find one.`);
    return (v._place = out);
  }
  kPlace(v) {
    const k = `${v.ep}:place`, i = this.s.topics[k] || 0, list = this.placeOf(v);
    let say;
    if (i < list.length) { say = list[i]; this.s.topics[k] = i + 1; this.write(); } else say = 'That’s the place. The rest is on the map.';
    this.mark(say);
    return { say, choices: this.askChoices(v) };
  }
  // how your season is going, in their words; then their advice for you
  kHow(v) {
    const ch = this.charOf(v.ep), m = ch ? ch.manner : 'warm', st = this.mem.stats();
    this.s.topics[`${v.ep}:how`] = this.today; this.write();
    let say;
    if (!st.trips && !st.fish) say = HOW_WORDS.none[m] || HOW_WORDS.none.warm;
    else {
      const bits = [];
      if (st.trips) bits.push(`${cap(num(st.trips))} ${st.trips === 1 ? 'trip' : 'trips'}`);
      if (st.nights) bits.push(`${num(st.nights)} ${st.nights === 1 ? 'night' : 'nights'} out`);
      if (st.fish) bits.push(`${num(st.fish)} fish`);
      if (st.tasks) bits.push(`${num(st.tasks)} ${st.tasks === 1 ? 'job' : 'jobs'} done`);
      const b = st.biggest, best = b && b.cm >= 30 ? `, the best a ${inches(b.cm)}-inch ${FISH_WORD[b.sp] || b.name}${b.lake ? ` out of ${theWater(b.lake)}` : ''}` : '';
      const head = bits.length > 1 ? `${bits.slice(0, -1).join(', ')} and ${bits[bits.length - 1]}` : cap(bits[0] || '');
      const rough = st.evacs > 0 || st.swims * 2 > st.trips || (st.trips >= 2 && !st.fish);
      say = `${cap(head)}${best}. ${(rough ? HOW_WORDS.rough : HOW_WORDS.good)[m] || HOW_WORDS.good.warm}`;
    }
    this.mark(say);
    return { say, choices: [{ text: 'Any advice?', go: () => this.kAdvice(v) }, { text: 'Thanks.', go: () => { const s2 = this.fresh(ASK_DONE[m] || ASK_DONE.warm) || 'Mm.'; this.mark(s2); return { say: s2, filler: true, choices: this.kChoices(v) }; } }] };
  }
  adviceCtx() {
    const W = this.weather, d = this.day;
    let rain = false, storm = false;
    try { if (W && typeof W.forecast === 'function') for (const f of W.forecast(12).slice(1)) { if (/storm/.test(f.state)) storm = true; if (/rain|storm/.test(f.state)) rain = true; } } catch { /* no forecast */ }
    return { st: this.mem.stats(), last: this.mem.lastTrip(), doy: d.doy, wet: !!(W && W.wetness > 0.35), rain, storm, sheets: this.profile && typeof this.profile.sheets === 'function' ? this.profile.sheets().length : 1 };
  }
  kAdvice(v) {
    const ch = this.charOf(v.ep), m = ch ? ch.manner : 'warm';
    const list = adviceFor(this.adviceCtx(), this.s.advised, this.today);
    let say = null;
    const F = this.groundCtx();
    for (const a of list) { const t = a.text(m); if (this.said.has(t) || !GROUND.ok(t, F)) continue; say = t; this.s.advised[a.id] = this.today; break; } // (gl-e: no fish advice on the ice)
    this.write();
    if (!say) say = { warm: 'You know it all now, dear. Go and do it.', dry: 'I’m out of advice. Use the old stuff.', gruff: 'Nothing new.', 'old hand': 'That’s all I’ve got. The lake teaches the rest.', keen: 'Honestly, you know more than me now!', precise: 'Nothing further to advise.' }[m] || 'That’s all I’ve got.';
    this.mark(say);
    return { say, choices: this.askChoices(v) };
  }

  // --- content B: the keeper's arc ------------------------------------------------------------------------------------
  // Who the keeper at ep is: their manner, their life, their topics, their arc and the real places it names (resolved
  // from the world data once, seeded by the entry point), and the words' {vars}
  charOf(ep) {
    ep = Number(ep);
    if (this.chars.has(ep)) return this.chars.get(ep);
    const op = outfitterProfile(ep, this.world); if (!op || !op.keeper) return null;
    const manner = op.keeper.manner || 'warm', H0 = keeperMoved(ep) ? null : KEEPER_HAND[op.keeperKey ?? keeperKeyOf(ep)] || null, M = KEEPER_MANNER[manner] || KEEPER_MANNER.warm;
    const rng = seeded(ep, 0xc4a7), f = placeFacts(ep, this.world) || { lakes: [], deep: [] };
    const [rel, his, names] = pickR(rng, RELS), col = pickR(rng, COLLEGES);
    const vars = { k: op.keeper.first, landing: theWater(op.lake), town: f.town || 'town', road: f.road || 'the road', rel, his, relName: pickR(rng, names), yy: String(72 + Math.floor(rng() * 27)),
      college: col[0], subject: pickR(rng, SUBJECTS), city: pickR(rng, K_CITIES), district: districtOf(ep) };
    let arc = H0 ? H0.arc : M.arc, places = arc ? this.arcPlaces(ep, arc, rng, f) : null;
    if (!places && !H0) { arc = KEEPER_MANNER.warm.arc; places = this.arcPlaces(ep, arc, rng, f); } // (a gruff keeper with no long carry near)
    if (!places) arc = null;
    const fill0 = (t) => fillC(t, vars);
    const ch = { ep, manner, op, hand: !!H0, past: (H0 ? H0.past : M.past).map(fill0), topics: (H0 ? H0.topics : M.topics) || [], arc, places: places || {}, vars: { ...vars, ...(places ? places.vars : {}) } };
    this.chars.set(ep, ch);
    return ch;
  }
  // the real places an arc names: each spec resolved from the keeper's own country, or null when one is missing
  arcPlaces(ep, arc, rng, f) {
    const H = new HintWriter(this, ep, rng), out = { vars: {} };
    for (const [name, spec] of Object.entries(arc.places || {})) {
      let r = null;
      try { r = this.placeFor(H, spec, f, out); } catch (e) { console.warn('people: an arc place', ep, name, e); }
      if (!r) return null;
      out[name] = r;
      if (r.carry) { out.vars[name] = r.carry; out.vars.carry = r.carry; out.vars.rods = r.rods; continue; }
      out.vars[name] = r.words || theWater(r.lake);
      out.vars[`${name}Where`] = r.where || '';
      out.vars[`${name}Way`] = cap(String(r.where || '').replace(/^,\s*/, '')) || 'Not far';
      if (r.rods != null) out.vars.rods = r.rods;
    }
    return out;
  }
  placeFor(H, spec, f, out) {
    const L = H.landing, lakes = f.lakes || [], fact = (name) => lakes.find((l) => l.name === name) || null;
    const lakeOf = (l) => (l ? { lake: l.name, l, where: H.where(l) } : null);
    const reachList = ([a, b]) => { let list = lakes.filter((l) => !l.here && l.name && l.ha >= 40 && !l.river && l.hops != null && l.hops >= a && l.hops <= b); if (!list.length) list = lakes.filter((l) => !l.here && l.name && l.ha >= 40 && !l.river && l.d < 9000); return list.sort((x, y) => x.d - y.d); };
    if (spec.lake) return lakeOf(fact(spec.lake));
    if (spec.deep) return lakeOf((f.deep || [])[0]);
    if (spec.reach) { const list = reachList(spec.reach); return lakeOf(list.length ? list[Math.floor(H.rng() * Math.min(4, list.length))] : null); }
    if (spec.carry) {
      const c = f.longest; if (!c || c.rods < 100) return null;
      return { carry: c.name, rods: c.rods, x: c.x, z: c.z };
    }
    if (spec.fish) {
      const list = reachList([0, 3]).concat(lakes.filter((l) => l.here)).filter((l) => fishOf(l).some(([sp]) => sp === 'walleye' || sp === 'pike' || sp === 'smallmouth'));
      if (!list.length) return null;
      const l = list[Math.floor(H.rng() * Math.min(3, list.length))], sp = fishOf(l).find(([s]) => s === 'walleye' || s === 'pike' || s === 'smallmouth')[0];
      const wall = (GOOD_CM[sp] || 50) + 3;
      Object.assign(out.vars, { spId: sp, sp: FISH_WORD[sp] || sp, cmWall: wall + 6, cm: wall, lenWall: inches(wall + 6), len: inches(wall) }); // (cm for the check, len in inches for the words)
      return lakeOf(l);
    }
    if (spec.site) {
      const S = spec.site;
      if (S.lake) { const s = H.siteOn(S.lake, S.side || null); if (!s) return null; const rods = this.carryBetween(L, s.l); return { lake: s.lake, l: s.l, where: s.where, site: s.site, words: s.name, rods }; }
      const ok = new Set(reachList(S.reach || [1, 3]).map((l) => l.name)), sites = H.sites().filter((s) => ok.has(s.lake));
      if (!sites.length) return null;
      const lakesWith = [...new Set(sites.map((s) => s.lake))], lake = lakesWith[Math.floor(H.rng() * Math.min(3, lakesWith.length))], s = H.siteOn(lake, null);
      return s ? { lake: s.lake, l: s.l, where: s.where, site: s.site, words: s.name } : null;
    }
    if (spec.secret) {
      const pref = spec.secret.prefer || [], taken = new Set(Object.values(out).filter((p) => p && p.lake).map((p) => p.lake));
      let sites = H.sites().filter((s) => !s.l.here && s.d >= 1500 && !taken.has(s.lake));
      const preferred = sites.filter((s) => pref.includes(s.lake));
      if (preferred.length) sites = preferred.sort((a, b) => pref.indexOf(a.lake) - pref.indexOf(b.lake));
      else { const ok = new Set(reachList([1, 3]).map((l) => l.name)); const r = sites.filter((s) => ok.has(s.lake)); if (r.length) sites = r; }
      if (!sites.length) return null;
      // an unnamed site, out of the way: the furthest from its lake's middle of the first lake's sites
      const lake = sites[0].lake, on = sites.filter((s) => s.lake === lake).sort((a, b) => (a.c.name ? 1 : 0) - (b.c.name ? 1 : 0) || Math.hypot(b.c.x - b.l.x, b.c.z - b.l.z) - Math.hypot(a.c.x - a.l.x, a.c.z - a.l.z));
      const s = H.siteWords(on[0]);
      return { lake: s.lake, l: s.l, where: s.where, site: s.site, words: s.name };
    }
    return null;
  }
  // the rods of the portage straight from a landing's water to a lake's, when one joins them
  carryBetween(L, l) {
    const T = this.tasks; if (!T || !L || !l) return null;
    const a = T.basinOf(L.lake), b = T.basinOf(l.id);
    for (const e of T.graph().get(a) || []) if (e.to === b) { const p = this.world.portages[e.portage]; if (p) return p.rods; }
    return null;
  }
  arcState(ep) { return this.s.arcs[ep] || (this.s.arcs[ep] = { b: 0, at: -1e9 }); }
  // the keeper's next beat, when it is ready: { i, B, ask }, else null
  arcBeat(ep) {
    const ch = this.charOf(ep); if (!ch || !ch.arc) return null;
    const st = this.arcState(ep), beats = ch.arc.beats; if (st.b >= beats.length) return null;
    const B = beats[st.b], gap = B.gap ?? 1;
    if (this.today - st.at < gap) return null;
    if (B.need && !this.needMet(ch, B.need, st)) return null;
    return { i: st.b, B, ask: this.words(ch, B.ask) };
  }
  needMet(ch, need, st) {
    const M = this.mem, m = M.state, place = (k) => ch.places[k] || null;
    if (need.trips != null && m.trips.length < need.trips) return false;
    if (need.caught && !M.caught(need.caught.sp, need.caught.lake ? this.words(ch, need.caught.lake).replace(/^the /, '') : null)) return false;
    if (need.bigger) { const sp = this.words(ch, need.bigger.sp), cm = Number(this.words(ch, need.bigger.cm)); if (!m.fish.some((f) => f.sp === sp && f.cm > cm)) return false; }
    if (need.camped) { const p = place(need.camped); if (!p || !m.campLakes.includes(p.lake)) return false; }
    if (need.visited) { const p = place(need.visited); if (!p || !(m.lakes.includes(p.lake) || m.campLakes.includes(p.lake))) return false; }
    if (need.carried) { const p = place(need.carried); if (!p || !m.carries.includes(p.carry)) return false; }
    if (need.holding && !this.berryHeld()) return false;
    if (need.loons && !m.loons.some((l) => l.day >= st.at)) return false;
    if (need.lakes != null && m.lakes.length < need.lakes) return false;
    return true;
  }
  // a pint of berries in reach (Bev's pie): the id, or null
  berryHeld() {
    const inv = this.inventory; if (!inv || typeof inv.count !== 'function') return null;
    for (const id of ['blueberries', 'raspberries', 'juneberries', 'strawberries']) { try { if (inv.count(id) > 0) return id; } catch { /* not an item */ } }
    return null;
  }
  // the arc's words: the keeper's vars and those of the moment (the berry in season, the loons you saw, your lakes, the fish)
  words(ch, t) {
    if (typeof t !== 'string') return t;
    if (!/\{/.test(t)) return t;
    const m = this.mem.state, d = this.day, st = this.arcState(ch.ep), v = { ...ch.vars };
    if (/\{berry\}/.test(t)) {
      const id = ['blueberries', 'raspberries', 'juneberries', 'strawberries'].find((k) => FORAGE[k] && inSeason(k, d.year, d.doy));
      v.berry = id ? `The ${FORAGE[id].name.replace(/^Wild /, '').toLowerCase()} are on now, round the campsites and along the trails.` : d.doy < 176 ? 'Come July the berries come on, round the campsites and along the trails.' : 'The berries are about done, but I’ll take a pint you kept.';
    }
    if (/loon/i.test(t)) {
      const l = [...m.loons].reverse().find((x) => x.day >= st.at) || m.loons[m.loons.length - 1];
      v.loonLake = l ? theWater(l.lake) : 'the lake';
      v.loonWord = l && l.chick ? `With a chick! That’s the first chick on ${theWater(l.lake)} this year.` : 'Two adults. That counts. That totally counts.';
    }
    if (/lakesWords/.test(t)) v.lakesWords = listWords(m.lakes.slice(-3));
    if (/cmGot/.test(t)) { const sp = v.spId, best = m.fish.filter((f) => f.sp === sp).sort((a, b) => b.cm - a.cm)[0]; v.cmGot = inches(best ? best.cm : v.cm); } // in inches
    return fillC(t, v);
  }
  // a beat: it is done as you ask it (the next waits a day or more); what it gives, it gives now
  kBeat(v, A) {
    const ch = this.charOf(v.ep), st = this.arcState(v.ep), B = A.B;
    st.b = A.i + 1; st.at = this.today;
    if (B.ring) this.arcRing(v, ch, B.ring);
    if (B.done) this.arcPay(v, ch, B.done);
    this.write();
    const lines = (B.say || []).map((t) => this.words(ch, t));
    this.mark(lines[0]);
    if (lines.length < 2) return { say: lines[0], choices: this.kChoices(v) };
    const more = isGift(B.done) ? 'Thank you.' : A.i % 2 ? 'And?' : 'Go on.';
    return { say: lines[0], choices: [{ text: more, go: () => { this.mark(lines[1]); return { say: lines[1], choices: this.kChoices(v) }; } }] };
  }
  // the place a beat pencils on your map: 'goal', 'goal:walleye', 'site', 'deep:laketrout', 'goal:fish', 'goal:carry', 'secret'
  arcRing(v, ch, spec) {
    const [name, k] = String(spec).split(':'), p = ch.places[name]; if (!p) return;
    let ring;
    if (p.site) ring = { kind: name === 'secret' ? 'site' : 'site', lake: p.lake, x: Math.round(p.site.x), z: Math.round(p.site.z), r: 220, label: name === 'secret' ? 'a site nobody knows' : 'the site' };
    else if (p.carry) ring = { kind: 'carry', lake: p.carry, x: Math.round(p.x), z: Math.round(p.z), r: 450 };
    else if (p.l) ring = { kind: k === 'fish' ? ch.vars.spId : k || 'lake', lake: p.lake, x: Math.round(p.l.x), z: Math.round(p.l.z), r: Math.round(Math.max(500, Math.sqrt(((p.l.cells || 3000) * CELL_M2) / Math.PI) * 1.2 + 250)) };
    if (ring) this.tell(v, { ring, text: `${ch.vars.k}: ${p.words || p.lake || p.carry}` });
  }
  // the payoff: one of a kind (stream C's, given into a hand where its uniques can), a lure, a discount, a site nobody knows
  arcPay(v, ch, done) {
    const first = ch.vars.k;
    let gave = false;
    if (done.give) {
      const id = done.give, U = this.uniques;
      if (itemDef(id)) {
        // (uniques.give says "<why> <name>, in your right hand.")
        try { gave = U && typeof U.give === 'function' ? !!U.give(id, { why: `${first} hands you` }) : !!(this.profile && this.profile.give(id)); } catch (e) { console.warn('people: a gift', id, e); }
        if (gave && !(U && typeof U.give === 'function') && this.hud) this.hud.note(`${first} gives you ${itemDef(id).name || 'something'}.`, 6);
      }
      if (!gave && done.or && !done.secret) { this.give(done.or, first); gave = true; }
    }
    if (done.deal) {
      this.s.deal[ch.ep] = done.deal;
      if (this.hud) this.hud.note(`${first}: ${Math.round((1 - done.deal) * 100)} percent off at this counter from now on.`, 6);
    }
    if (done.secret && !gave) {
      const p = ch.places.secret || ch.places.site || null;
      if (p && p.site) {
        this.s.secret[ch.ep] = { x: Math.round(p.site.x), z: Math.round(p.site.z), lake: p.lake };
        this.tell(v, { ring: { kind: 'site', lake: p.lake, x: Math.round(p.site.x), z: Math.round(p.site.z), r: 220, label: 'a site nobody knows' }, text: `${first}’s site: ${p.words}` });
        if (this.hud) this.hud.note(`${first} pencils a site on your map.`, 6);
      }
    }
    if (done.take === 'berry') { const id = this.berryHeld(); if (id && this.inventory && typeof this.inventory.remove === 'function') this.inventory.remove(id, 1); }
    this.write();
  }
  // the keeper's greeting as you come in, from what they know of you: back from a trip, a fish, a job, a long while
  memoryHello(ep) {
    const ch = this.charOf(ep); if (!ch) return null;
    const M = this.mem, m = M.state, today = this.today, last = m.greet[ep], heard = m.heard[ep] || (m.heard[ep] = {}), man = ch.manner;
    const W = (k) => (MEM_WORDS[k] && (MEM_WORDS[k][man] || MEM_WORDS[k].warm)) || [];
    let line = null;
    const t = M.lastTrip(), ti = m.trips.length;
    // (the content join: a job paid here since the last hello is thanked first: you come in from a trip nearly every
    // time, and with the trip's line first the thanks in a job's own words were never heard)
    const task = m.tasks.filter((x) => x.from === ep && x.day >= (last ?? -1e9) && x.day > (heard.task ?? -1e9) && !(KINDS[x.kind] && KINDS[x.kind].story)).pop(); // (a story favour asked in talk is not thanked as a board job)
    if (task) {
      heard.task = task.day; if (t && t.to === ep) heard.trip = ti;
      line = this.fresh((man !== 'gruff' && TASK_THANKS[task.kind]) || W('task').map((s) => fillC(s, { title: task.title }))); // (stream A's new kinds in their own words)
    }
    if (!line && t && t.to === ep && today - t.end <= 1 && heard.trip !== ti) {
      heard.trip = ti;
      const out = t.nights ? `${num(t.nights)} ${t.nights === 1 ? 'night' : 'nights'}` : 'a day';
      const lake = theWater(t.far || t.lakes[t.lakes.length - 1] || ch.op.lake);
      line = this.fresh(W(t.swim ? 'swim' : t.nights ? 'back' : 'day').map((s) => fillC(s, { lake, out })));
    }
    if (!line) {
      const f = M.bigFish(Math.max(last ?? -1e9, (heard.fish ?? -1e9) + 1));
      if (f) { heard.fish = f.day; line = this.fresh(W('fish').map((s) => fillC(s, { fish: FISH_WORD[f.sp] || f.name, cm: f.cm, len: inches(f.cm), flake: f.lake ? theWater(f.lake) : 'the lake' }))); }
    }
    if (!line && last != null && today - last >= 7) { const n = today - last; line = this.fresh(W('long').map((s) => fillC(s, { n: num(n) }))); }
    m.greet[ep] = today;
    this.write();
    return line;
  }
  // a keeper with something for you (their arc's payoff is ready) says so over the counter
  keeperHook(ep) {
    const A = this.arcBeat(ep); if (!A || !isGift(A.B.done)) return null;
    const ch = this.charOf(ep);
    return { warm: 'Come here a minute, dear. I’ve something for you.', dry: 'Don’t leave yet. I have a thing for you.', gruff: 'Got something for you.', 'old hand': 'Before you go: I’ve something for you.', keen: 'Wait, don’t go! I have something for you!', precise: 'A moment, if you would. Something for you.' }[ch.manner] || 'I’ve something for you.';
  }

  // --- content B: no line said twice in a visit ------------------------------------------------------------------
  // a visit (outfitter.visit: from coming near a store until afloat or away again) is the span over which nothing is
  // said twice: every line asked for (a bark, an answer) is marked, and the next pick is one not marked
  visitTick() {
    const vis = this.outfitter ? this.outfitter.visit : null;
    if (vis && vis !== this._visit) { this.said = new Set(); this.visitLines = []; this.kTalked = new Set(); }
    this._visit = vis;
  }
  mark(t) { if (!t || t === '…' || this.said.has(t)) return; this.said.add(t); this.visitLines.push(t); }
  // (gl-e: and only lines true here and now: grounding.js)
  fresh(pool, rng = Math.random) { const F = pool && pool.length ? this.groundCtx() : null, list = (pool || []).filter((t) => t && !this.said.has(t) && GROUND.ok(t, F)); return list.length ? list[Math.floor(rng() * list.length)] : null; }
  // the keeper's services: the counter opens (its counter tab: the bunk and the rides)
  openCounter(v) {
    const o = this.outfitter; if (!o || typeof o.show !== 'function') return;
    const l = typeof o.landing === 'function' ? o.landing(v.ep) : null;
    if (l) o.show(l, 'counter');
  }
  // the keeper's word across the counter: their talk, the season's, an insider hint to a friend of the house
  keeperTalk(v) {
    const op = outfitterProfile(v.ep, this.world), pr = this.profile, d = this.day;
    const n = (this.s.talked[v.key] || 0);
    let words = keeperLine(op, 'chat', { rep: pr ? pr.outfitter(v.ep).rep : 0, doy: d.doy, n: n + this.today * 3, hours: d.hours });
    for (let k = 1; k < 8 && words && !this.grounded(words); k++) words = keeperLine(op, 'chat', { rep: pr ? pr.outfitter(v.ep).rep : 0, doy: d.doy, n: n + this.today * 3 + k * 7, hours: d.hours }); // (gl-e)
    this.s.talked[v.key] = n + 1;
    const stamp = `${d.year}-${d.doy}`;
    if (pr && this.s.chat[v.ep] !== stamp) { this.s.chat[v.ep] = stamp; pr.raise(v.ep, STANDING_CHAT); }
    if (this.outfitter && typeof this.outfitter.heard === 'function') this.outfitter.heard(v.ep, words); // an insider hint goes on the map
    this.write();
    if (this.hud) this.hud.note(`${v.name}, behind the counter: “${words}”`, 8);
    return words;
  }
  // a visitor: the first word a hint; the second their task, taken on; then how it is going, the pay and the thanks
  visitorTalk(v) {
    const n = this.s.talked[v.key] || 0, t = this.taskOf(v);
    this.s.talked[v.key] = n + 1;
    let words;
    if (t && t.status === 'done') words = this.claimWith(v, t);
    else if (t) words = { fetch: `Any luck at ${t.toPlace}?`, npc: `Still got ${t.short || 'it'}? No rush.`, item: `Did you find the ${t.label}? It’s at the site, I’m sure of it.`, photo: 'Any luck with the picture?' }[t.kind] || 'No rush.';
    else if (n === 0) {
      const h = this.hint(v, 0);
      words = `${opener(v.arch, this.day.hours)} ${h ? h.text : ''}`.trim();
      if (v.hasTask && !this.s.paid[v.key]) this.prepare(v);
    } else if (v.hasTask && !this.s.paid[v.key] && !this.s.tasks[v.key]) {
      const r = this.offer(v);
      if (r === 'wait') words = 'Hang on, let me think where it was.';
      else if (r) words = r;
      else { const h = this.hint(v, n); words = h ? h.text : BYE[v.arch][0]; }
    } else if (this.s.paid[v.key]) words = n % 2 ? THANKS[v.arch] : (this.hint(v, n) || {}).text || BYE[v.arch][0];
    else { const h = this.hint(v, n); words = h ? h.text : (BYE[v.arch] || ['Good paddling.'])[0]; }
    this.write();
    if (words) this.say(v, words, 9, n === 0);
    return words;
  }
  // their nth hint (the lines go round), told on the map where it means some water
  hint(v, n) {
    const A = ARCH[v.arch]; if (!A) return null;
    const rng = seeded(v.ep, this.week, v.arch.length, 0x4a17);
    const H = new HintWriter(this, v.ep, rng);
    const order = A.hints, out = [];
    for (const k of order) { const fn = HINTS[k]; if (!fn) continue; try { const h = fn(H, v, 0, this); if (h && h.text) out.push(h); } catch (e) { console.warn('people: a hint', k, e); } }
    if (!out.length || (n > 0 && out.length < 2 && n % 2)) return null;
    const h = out[n % out.length];
    if (h.ring) this.tell(v, h);
    return h;
  }
  // The map is pencilled only when you ask (the owner, 2026-10-31: "a lot of times I'm discovering them without even knowing
  // where they came from ... maybe it's something that you like deliberately ask him to give you some information"): a
  // word that means some water comes with "Could you mark that on my map?" first among the choices; asked, they ring it,
  // and the ring carries their name (map-book.js). An insider hint (it.heard) is the outfitter's to pencil.
  markChoice(v, it, rest) {
    const out = rest();
    if (!it) return out;
    const id = it.ring ? `${v.key}:${it.ring.kind}:${it.ring.lake}` : null;
    if (id && this.s.told.some((x) => x.id === id)) return out;
    out.unshift({ text: 'Could you mark that on my map?', kind: 'map', tag: 'your map', go: () => {
      if (it.ring) this.tell(v, it);
      if (it.heard && this.outfitter && typeof this.outfitter.heard === 'function') this.outfitter.heard(v.ep, it.text);
      const say = this.fresh(['There. A ring round it, in pencil.', 'Here, give it over. ... There.', 'Sure. Just about there.', 'I’ll ring it for you. There.']) || 'There.';
      this.mark(say);
      if (this.hud) this.hud.note(`${v.name.split(' ')[0]} pencils it on your map.`, 4);
      return { say, choices: rest() };
    } });
    return out;
  }
  tell(v, h) {
    const id = `${v.key}:${h.ring.kind}:${h.ring.lake}`;
    if (this.s.told.some((x) => x.id === id)) return;
    this.s.told.push({ id, ...h.ring, text: h.text, ep: v.ep, by: v.name });
    if (this.s.told.length > 40) this.s.told.splice(0, this.s.told.length - 40);
    this.write();
  }
  toldHints() { return this.s.told.filter((h) => Number.isFinite(h.x) && Number.isFinite(h.z)); }

  // --- their task ---------------------------------------------------------------------------------------------------
  taskOf(v) { const id = this.s.tasks[v.key]; const t = id != null && this.tasks ? this.tasks.ads.get(id) || null : null; return t && t.status !== 'offered' ? t : null; }
  ctxFor(v) {
    const T = this.tasks, landing = T.landing(v.ep);
    return { ep: v.ep, band: 'medium', rng: seeded(v.ep, this.week, 0xa5c), landing, reach: T.reach(landing.lake), board: [] };
  }
  // write up what they will ask (a lost thing reads its site's tile, so it may take a moment)
  prepare(v) {
    if (this.preparing.has(v.key) || !this.tasks) return this.preparing.get(v.key);
    const fn = v.inParty ? ASKS.partyLost : ASKS[ARCH[v.arch] && ARCH[v.arch].task]; if (!fn) return null; // (gl-e: a party coming out left it at their own last site)
    const job = Promise.resolve().then(() => fn(this, v, this.ctxFor(v))).then((r) => { job.result = r || null; return r; }, (e) => { console.warn('people: a task', e); job.result = null; return null; });
    this.preparing.set(v.key, job);
    return job;
  }
  // the second word: they ask, and it is taken on (on the counter's list and in the journal)
  offer(v) {
    const job = this.prepare(v);
    if (!job) { v.hasTask = false; return null; }
    if (!('result' in job)) return 'wait';
    const r = job.result;
    if (!r) { v.hasTask = false; return null; }
    const T = this.tasks, k = KINDS[r.kind];
    T.board(v.ep); // the board kept first, so this is not pinned on it as an old save's notice would be
    if (!k) { v.hasTask = false; return null; }
    // (the playthrough) not to a place a notice taken since already sends you, nor a campsite a party holds today
    if (spotClash(T, r)) { v.hasTask = false; this.preparing.delete(v.key); return null; }
    const t = { id: T.nextId++, kind: r.kind, from: v.ep, fromName: T.landing(v.ep).name, band: 'medium', status: 'open', posted: T.today(), taken: T.today(), npc: v.key, npcName: v.name, ...r.fields };
    if (!t.sign) t.sign = v.name;
    t.pay = k.pay(t); t.clue = t.text;
    if (t.kind === 'fish' || t.kind === 'photo') t.cooler = t.cooler || [];
    T.ads.set(t.id, t);
    this.s.tasks[v.key] = t.id; this.s.names[v.key] = v.first;
    if (t.gift) this.s.gifts[v.key] = t.gift;
    this.preparing.delete(v.key);
    T.changed(); T.boardChanged();
    const gift = t.gift ? ` and ${giftWords(t.gift)}` : '';
    if (this.hud) setTimeout(() => this.hud.note(`Taken on: “${t.title}” · $${t.pay}${gift} · paid by ${v.first} or at ${t.fromName}`, 7), 50);
    return `${r.ask} ${pay(t.pay)}`;
  }
  // E with them when it is done: paid here, and their thanks
  claimWith(v, t) {
    // gl-e: with stream D's tally in the build (tasks.settle) a visitor's job is only done here; the pay lands at the trip's
    // end. Without it, paid here as before.
    if (this.tasks && typeof this.tasks.settle === 'function') {
      if (t.status !== 'done') return 'Not quite yet, I think.';
      t.handed = this.today; this.paid(v, t); this.tasks.changed && this.tasks.changed();
      return THANKS[v.arch] || 'Thank you.';
    }
    const r = this.tasks.claim(t.id, v.ep);
    if (!r || !r.ok) return 'Not quite yet, I think.';
    this.paid(v, t);
    return THANKS[v.arch] || 'Thank you.';
  }
  paid(v, t) {
    if (this.s.paid[v.key]) return;
    this.s.paid[v.key] = this.today;
    delete this.s.tasks[v.key];
    const gift = (t && t.gift) || this.s.gifts[v.key];
    delete this.s.gifts[v.key];
    if (gift) this.give(gift, v.first);
    this.write();
  }
  give(id, first) {
    const pr = this.profile; if (!pr) return;
    if (id === 'leeches') {
      const shop = this.outfitter && this.outfitter.shop;
      if (shop && pr.has('leeches') && shop.leeches >= 12) return; // the bucket is full already
      if (shop && shop.s) { shop.s.leeches = 12; if (typeof shop.write === 'function') shop.write(); }
      pr.give('leeches');
      if (this.hud) this.hud.note(`${first} fills your bait bucket: a dozen leeches.`, 6);
      return;
    }
    if (pr.has(id)) return;
    pr.give(id);
    if (this.hud) this.hud.note(`${first} gives you ${giftWords(id)}. It’s in your tackle box.`, 6);
  }
  // a task of theirs paid at the counter, or let go there: settled here too
  checkTasks() {
    const T = this.tasks; if (!T) return;
    for (const [key, id] of Object.entries(this.s.tasks)) {
      { const t = T.ads.get(id); if (t && t.status !== 'offered') continue; }
      if ((T.claimed || []).some((c) => c.id === id)) this.paid({ key, first: this.s.names[key] || 'They' }, null); // paid at the counter
      else { delete this.s.tasks[key]; delete this.s.gifts[key]; this.write(); } // let go at the counter: they will ask again
    }
  }

  // --- the console and the tests ----------------------------------------------------------------------------------------
  stats() {
    return { drawn: this.bodies.filter((b) => b.group.visible && b.who).map((b) => `${b.who.person.name}${b.who.fig ? ' (2)' : ''}`), rosters: [...this.rosters.entries()].map(([ep, l]) => ({ ep, people: l.map((v) => `${v.name} · ${v.arch}`) })), focus: this.focus ? `${this.focus.person.name} [${this.focus.key}]` : null };
  }
}
const GIFTS = { 'lure:daredevle': 'an old red-and-white Daredevle', 'lure:silverminnow': 'a Johnson Silver Minnow', 'lure:lazyike': 'a Lazy Ike', leeches: 'a dozen leeches' };
const giftWords = (id) => GIFTS[id] || 'something for the tackle box';
const pay = (n) => (n >= 30 ? `There’s $${n} in it.` : n >= 15 ? `$${n} for your trouble.` : `I can give you $${n}.`);
