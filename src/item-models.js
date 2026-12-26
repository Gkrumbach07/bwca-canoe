// The items as things (content pass 1, stream D: the owner, 2026-10-25: "more 3d versions of items so they show up in
// hand, or on ground better"). Every item that is not a container or a long thing gets a low-poly model of its own, in
// the props' style (docs/look.md: simple shapes with believable construction, flat calm colours, the light doing the
// rest): stuff sacks in their colours, foil pouches and ziploc bags, the pot with its bail, a fish by species, a lure by
// kind, the saw folded, the axe, the net. containers.js draws them wherever the inventory says they are: in a hand, in a
// pile on the ground (each laid out where its cell is in the pile's grid), on the grate, and in the bilge of the canoe
// while you paddle with something in your hand.
//
// All of it is one material (prop-kit.js's atlas material, the props' own program) and one geometry per model and tint,
// built once on first use. Things that lie together are merged into one mesh (a pile, a grate, a stringer: one draw
// each, whatever is in it; mergeModels), so a camp full of set-down gear costs a draw per pile, not per thing.
//
//   modelKeyOf(itemId) → the model's key ('sack', 'pouch', 'fish', …) or null (a container or a long thing: those are
//                        containers.js's own). The key comes from, in order: the item's id (KEY_OF_ID), def.model (stream
//                        C's new items name theirs), def.icon (the outfitters' signature items), then def.kind.
//   modelGeometry(itemId, data?) → { geo, key, hold, size } (shared; never dispose): `geo` lies at rest in its own frame,
//                        bottom at y = 0, centred, its long side along +x; `hold` how a hand takes it (below); `size`
//                        its box [x, y, z] in metres; `scale` the size it is drawn at (a fish by its length)
//   modelFor(itemId, data?) → a THREE.Mesh of it at rest (for stream C's uniques lying in the world), or null
//   holdMatrix(item, hand, forward, right, side, out) → its world matrix in a hand (see HOLD)
//   mergeModels(list) → one BufferGeometry: list [{ id, data?, matrix }] (matrix: the model's frame into the merged one)
//   itemMaterial() → the material (prop-kit.js movingPropMaterial)
//
// HOLD, how a hand takes a thing (the walker's arms hang at his sides, so most things hang from the fist):
//   'hang'     by a loop, a bail, a cord or the gills: the grip point at the hand, the model's `up` axis ('x' for long
//              things carried by one end, 'y' for upright things with a handle on top) pointing up; a flat thing's
//              broad faces along the leg
//   'upright'  held in the fist the way it stands (a cup, a stove, a canister, a camera): its middle at the hand
//   'point'    a tool by its handle (the -x end), pointing ahead and down: the saw, the knife, the axe, the net
import * as THREE from 'three';
import { PropBuilder, propMaterial, movingPropMaterial, TILE } from './prop-kit.js';
import { itemDef } from './items.js';
import { restBow } from './bow-model.js';
import { clayModel, CLAY_KEYS } from './clay-shapes.js';
import { fishTris, lureTris } from './catch-models.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const C = (h) => new THREE.Color(h);
const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);

// --- the parts ------------------------------------------------------------------------------------------------------
// a part built in its own builder, moved by a matrix (positions and normals), added to `b`
function part(b, fn, m = null) { const s = new PropBuilder(); fn(s); const g = s.build(); if (m) g.applyMatrix4(m); b.addBuilt(g); return b; }
const M = (sx, sy, sz, tx = 0, ty = 0, tz = 0) => new THREE.Matrix4().makeScale(sx, sy, sz).setPosition(tx, ty, tz);
const xs = (n, a = -0.5, b = 0.5) => Array.from({ length: n }, (_, i) => V(a + ((b - a) * i) / (n - 1), 0, 0));
// a soft body along x of unit length and radius, its profile r(t) (t 0 at -x, 1 at +x), then sized L x H x W and set on
// the ground: a stuff sack, a bag, a pillow of a pouch. col(p) sees the unit position (p.y up, p.z across).
function soft(b, L, H, W, r, col, { sides = 10, n = 9, tile = TILE.CANVAS, x0 = 0, lift = 0, z0 = 0 } = {}) {
  return part(b, (s) => s.tube(xs(n), r, sides, tile, col, { cap0: true, cap1: true }), M(L, H / 2, W / 2, x0, H / 2 + lift, z0));
}
const flatBox = (b, cx, cy, cz, hx, hy, hz, tile, col, opts) => b.box(V(cx, cy, cz), X, Y, Z, hx, hy, hz, tile, col, opts);
// a cord along points
const cord = (b, pts, r, col, sides = 4) => b.tube(pts, r, sides, TILE.ROPE, col, { cap0: true, cap1: true });

// --- the colours ----------------------------------------------------------------------------------------------------
const COL = { rope: 0xcbbf9a };
// the length a fish is drawn at when none is known (cm)
const FISH_CM = { walleye: 45, pike: 70, smallmouth: 38, laketrout: 60, crappie: 25, perch: 22, fish: 40 };
// what a forage item looks like in its cup
const FORAGE_LOOK = {
  strawberries: 0xc8302a, juneberries: 0x4c2a48, blueberries: 0x3c4c8c, raspberries: 0xb8323a, pincherries: 0xb02424,
  bunchberries: 0xc83a2a, chanterelles: 0xe0a23a, hedgehogs: 0xe2c79a, lobsters: 0xd2532a, falsechanterelles: 0xe08a2a,
};

// --- the models -------------------------------------------------------------------------------------------------------
// Each: build(b, o) into a PropBuilder in its rest frame (o: { tint: Color|null, def, data, id }), hold, up, grip?
// (a point in the rest frame; defaults per hold), and tinted: true when the def's tint colours it (a geometry per tint).
const MODELS = {};
// The Unity game's pack items (clay-shapes.js) are most of them: here only how a hand takes each. The rest are below.
const UPRIGHT = 'bowl plate fillet pancakes bannock bar granola cup stove canister tube camera map toque cap card brooch reel book tin paper radio tincup makersplate board cartridge can butt lens foxfire chaga pie'.split(' ');
const POINT = 'saw axe hatchet knife net spoon pan'.split(' '), BY_THE_TOP = 'headlamp secchi crate berrypail'.split(' ');
for (const key of CLAY_KEYS) MODELS[key] = { clay: true, hold: UPRIGHT.includes(key) ? 'upright' : POINT.includes(key) ? 'point' : 'hang', up: BY_THE_TOP.includes(key) ? 'y' : 'x' };
// the ones whose look goes by the item itself (a sack of flour is not a bag of apricots): a geometry an item
const BY_ITEM = new Set('bag pouch bowl cup coffee tube tentbag stove sleepbag jacket net spoon can tin axe book glassbottle cedaryoke pad'.split(' '));
const model = (key, spec) => { MODELS[key] = { hold: 'hang', up: 'x', ...spec }; };
// the fish and the tackle: the ones on your line and your stringer too (catch-models.js)
// a fish lying on its side, built 1 m long (scaled to its length): head +x, back toward +z, the up side +y
model('fish', { grip: [0.44, 0.03, 0.02], tinted: false, build: (b, o) => fishTris(o.species, true).into(b, TILE.PLAIN) });
const LURE_LONG = { jig: 0.104, jigminnow: 0.104, spinner: 0.128, spinnerbait: 0.152, crankbait: 0.165, lazyike: 0.144, topwater: 0.144, cedarminnow: 0.144 }; // (metres; a spoon 0.128: a little bigger than life, so they read)
model('lure', { hold: 'upright', tinted: true, build: (b, o) => { const T = lureTris(o.lure || 'jig', o.tint), [x0, x1] = T.spanX(); return T.into(b, TILE.PLAIN, (LURE_LONG[o.lure] || 0.128) / (x1 - x0)); } });

// wood and the woods' things -------------------------------------------------------------------------------------------
// a dead branch, a short log, a dead pole, an armful of split wood (as chores.js's pieces, lying on the ground)
function wood(b, kind) {
  if (kind === 'pole') { b.tube([V(-1.05, 0.03, 0), V(-0.35, 0.031, 0.01), V(0.35, 0.028, -0.008), V(1.05, 0.024, 0)], (t) => 0.03 * (1 - 0.35 * t), 6, TILE.BARK, C(0x8b8276), { cap0: true, cap1: true }); return b; }
  if (kind === 'branch') {
    const bark = C(0x6b5d50), pts = [V(-0.55, 0.024, 0), V(-0.16, 0.026, 0.025), V(0.16, 0.022, -0.02), V(0.55, 0.018, 0.012)];
    b.tube(pts, (t) => 0.024 * (1 - 0.5 * t), 6, TILE.BARK, bark, { cap0: true, cap1: true });
    for (const [t, s] of [[1, 1], [2, -1]]) b.tube([pts[t].clone(), pts[t].clone().add(V(0.1, 0.012, s * 0.12))], (q) => 0.01 * (1 - 0.6 * q), 4, TILE.BARK, bark, { cap1: true });
    return b;
  }
  if (kind === 'log') { b.cyl(V(-0.24, 0.06, 0), V(0.24, 0.058, 0.01), 0.06, 0.056, 9, TILE.BARK, C(0x5d4c3c), { cap0: true, cap1: true, capCol: C(0xcdb48a) }); return b; }
  for (const [z, y] of [[-0.06, 0.05], [0.06, 0.05], [0, 0.13]]) b.cyl(V(-0.22, y, z), V(0.22, y, z), 0.05, 0.05, 7, TILE.BARK, C(0x6a5644), { cap0: true, cap1: true, capCol: C(0xcdb48a), arc: [Math.PI * 0.1, Math.PI * 1.3], flatTile: TILE.SPLIT, flatCol: C(0xc6a77c) });
  return b;
}
// throw.js: a flat stone off the shore, a sharpened stick, a harmonica; critters.js: small game, held by the feet
model('stone', { hold: 'upright', build: (b) => soft(b, 0.11, 0.032, 0.085, (t) => Math.sqrt(Math.max(0.02, 1 - (2 * t - 1) ** 2)), () => C(0x77787a), { tile: TILE.PLAIN, sides: 8, n: 7 }) || b });
model('spear', { hold: 'point', grip: [-0.12, 0.02, 0], build: (b) => {
  b.tube([V(-0.62, 0.02, 0), V(-0.1, 0.021, 0.008), V(0.46, 0.02, 0)], (t) => 0.018 * (1 - 0.15 * t), 7, TILE.BARK, C(0x6b5d50), { cap0: true, capCol: C(0xcdb48a) });
  b.tube([V(0.46, 0.02, 0), V(0.55, 0.02, 0), V(0.64, 0.02, 0)], (t) => 0.0155 * (1 - 0.93 * t), 7, TILE.WOOD, C(0xd9c59a), { cap1: true });
  return b;
} });
// bow.js: a bow strung and at rest, its arrows, the cord and the feather they are made with
model('bow', { hold: 'point', grip: [0, 0, 0], build: (b, o) => b.addBuilt(restBow(o.id)) });
model('arrow', { hold: 'point', grip: [0.02, 0.004, 0], build: (b, o) => {
  const own = o.id === 'arrow:stick', L = own ? 0.32 : 0.37, y = 0.012;
  b.tube([V(-L, y, 0), V(0, y + (own ? 0.003 : 0), own ? 0.004 : 0), V(L - 0.05, y, 0)], own ? 0.0055 : 0.0045, 6, own ? TILE.BARK : TILE.WOOD, C(own ? 0x7a6a58 : 0xcfa76a), { cap0: true });
  if (own) b.tube([V(L - 0.05, y, 0), V(L - 0.02, y, 0), V(L, y, 0)], (t) => 0.0052 * (1 - 0.92 * t), 6, TILE.WOOD, C(0xd9c59a), { cap1: true });
  else { b.tube([V(L - 0.055, y, 0), V(L - 0.03, y, 0)], 0.0052, 6, TILE.PLAIN, C(0x6a6e72)); for (const s of [-1, 1]) b.face([V(L - 0.035, y + s * 0.0006, -0.013), V(L - 0.035, y + s * 0.0006, 0.013), V(L, y + s * 0.0006, 0)], TILE.PLAIN, C(0xaab0b4), { ref: V(L - 0.02, y - s, 0) }); }
  for (let i = 0; i < (own ? 2 : 3); i++) { const a = (i / (own ? 2 : 3)) * Math.PI * 2 + 0.5, u = V(0, Math.cos(a), Math.sin(a)), n = V(0, -u.z, u.y), col = C(own ? 0x8a8076 : i ? 0xe8e2d2 : 0xe0642a), at = (x, r) => V(x, y, 0).addScaledVector(u, r); for (const s of [-1, 1]) b.face([at(-L + 0.02, 0.004), at(-L + 0.025, 0.02), at(-L + 0.06, 0.018), at(-L + 0.105, 0.004)].map((p) => p.addScaledVector(n, s * 0.0005)), TILE.PLAIN, col, { ref: V(-L + 0.05, y, 0).addScaledVector(n, -s) }); }
  return b;
} });
model('cord', { hold: 'upright', build: (b) => { for (let k = 0; k < 3; k++) cord(b, Array.from({ length: 15 }, (_, i) => { const a = (i / 14) * Math.PI * 2; return V(Math.cos(a) * (0.055 - 0.006 * k), 0.006 + 0.007 * k, Math.sin(a) * (0.03 - 0.003 * k)); }), 0.0042, C(k % 2 ? 0x9a4a2c : 0xb4582f), 5); b.cyl(V(-0.006, 0.013, 0.026), V(0.012, 0.013, 0.026), 0.013, 0.013, 7, TILE.ROPE, C(0xb4582f), { cap0: true, cap1: true, capTile: TILE.ROPE }); return b; } });
model('hide', { hold: 'hang', build: (b) => { b.cyl(V(-0.17, 0.06, 0), V(0.17, 0.06, 0), 0.06, 0.055, 9, TILE.CANVAS, C(0x8a6a48), { cap0: true, cap1: true, capTile: TILE.PLAIN }); for (const x of [-0.08, 0.09]) cord(b, Array.from({ length: 11 }, (_, i) => { const a = (i / 10) * Math.PI * 2; return V(x, 0.06 + Math.cos(a) * 0.062, Math.sin(a) * 0.062); }), 0.004, C(0xc9b98a)); return b; } });
model('feather', { hold: 'upright', build: (b) => {
  b.tube([V(-0.1, 0.004, 0), V(0, 0.008, 0), V(0.1, 0.012, 0)], (t) => 0.0022 * (1 - 0.6 * t), 4, TILE.PLAIN, C(0xe6dfcc), { cap0: true });
  for (const [s, w] of [[1, 0.021], [-1, 0.012]]) for (let i = 0; i < 6; i++) { const x0 = -0.055 + i * 0.026, x1 = x0 + 0.026, wa = w * Math.sin(Math.PI * (0.12 + i * 0.13)), wb = w * Math.sin(Math.PI * (0.12 + (i + 1) * 0.13)), y0 = 0.007 + 0.04 * (x0 + 0.05), y1 = 0.007 + 0.04 * (x1 + 0.05); for (const f of [1, -1]) b.face([V(x0, y0, 0), V(x1, y1, 0), V(x1 + 0.008, y1 + 0.004, s * wb), V(x0 + 0.008, y0 + 0.004, s * wa)], TILE.PLAIN, C(i % 2 ? 0x6e665c : 0x8d8478), { ref: V(x0, y0 - f, 0) }); }
  return b;
} });
// (pastimes.js: bannock dough wound on the pointed end, pale to golden by its tint)
model('doughstick', { hold: 'point', grip: [-0.12, 0.02, 0], tinted: true, build: (b, o) => { const c = o.tint || C(0xeadfc4), pts = []; b.tube([V(-0.62, 0.02, 0), V(-0.1, 0.021, 0.008), V(0.6, 0.02, 0)], (t) => 0.018 * (1 - 0.4 * t), 7, TILE.BARK, C(0x6b5d50), { cap0: true, cap1: true, capCol: C(0xcdb48a) }); for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 8; pts.push(V(0.28 + 0.27 * i / 40, 0.02 + Math.cos(a) * 0.022, Math.sin(a) * 0.022)); } b.tube(pts, (t) => 0.021 * Math.min(1, 6 * t + 0.4, 6 * (1 - t) + 0.4), 7, TILE.PLAIN, c, { cap0: true, cap1: true, capCol: c }); return b; } });
model('harmonica', { hold: 'upright', build: (b) => { flatBox(b, 0, 0.012, 0, 0.05, 0.005, 0.0135, TILE.WOOD, C(0x5a3420)); for (const y of [0.0195, 0.0045]) flatBox(b, 0, y, 0, 0.053, 0.0035, 0.013, TILE.PLAIN, C(0xb8bcc0)); return b; } });
model('game', { hold: 'hang', tinted: true, build: (b, o) => { const c = o.tint || C(0x8a7458); soft(b, 0.3, 0.09, 0.12, (t) => (t < 0.7 ? Math.sin(Math.PI * Math.min(1, t / 0.75 + 0.08)) : 0.42), () => c, { tile: TILE.CANVAS, sides: 9 }); for (const z of [-0.03, 0.03]) b.tube([V(0.12, 0.03, z), V(0.2, 0.03, z * 0.8)], 0.009, 5, TILE.CANVAS, c, { cap1: true }); return b; } });
model('branch', { build: (b) => wood(b, 'branch'), hold: 'point', grip: [-0.25, 0.02, 0] });
model('log', { build: (b) => wood(b, 'log'), hold: 'upright' });
model('pole', { build: (b) => wood(b, 'pole'), hold: 'point', grip: [-0.6, 0.03, 0] });
model('firewood', { build: (b) => wood(b, 'split'), hold: 'upright' });

// --- which model an item is ------------------------------------------------------------------------------------------
// the ids drawn as a particular model (with a tint), before def.model: the base items and those whose look the def's
// own words would get wrong (a summer sausage is not a jerky pack, a granola band is not a chocolate bar)
const KEY_OF_ID = {
  'meal:breakfast': ['bag', 0xd9c9a0], 'meal:supper': ['bag', 0xc29a6a], 'meal:freeze': ['pouch', 0x4e7a52], 'meal:pancakes': ['bag', 0xeadfc4],
  'meal:bannock': ['bag', 0xeee6d2], 'meal:chili': ['pouch', 0xa8402e],
  'snack:trailmix': ['trailmix'], 'snack:jerky': ['jerky'], 'snack:chocolate': ['bar'], 'snack:sausage': ['sausage', 0x9a2a22], 'snack:granola': ['granola'],
  'snack:apricots': ['bag', 0xd98a3a], 'snack:tortilla': ['tortilla'],
  'hot:breakfast': ['bowl', 0xcdb88a], 'hot:supper': ['bowl', 0xb9925a], 'hot:freeze': ['bowl', 0x9a6a3a],
  'hot:pancakes': ['pancakes'], 'hot:chili': ['bowl', 0x8a3a24], 'hot:bannock': ['bannock'],
  leeches: ['cup'], aframe: ['tentbag', 0xd0902c], dome: ['tentbag', 0x5f7f3a], fourseason: ['tentbag', 0xc9a23a],
  sleepingbag: ['sleepbag', 0x2f5f8a], bag3: ['sleepbag', 0x4a6a3a], bagdown: ['sleepbag', 0xa8402e], clothes: ['drybag', 0x4f7d9c],
  tarp: ['tarpsack', 0x55704a], pad: ['pad'], padair: ['padroll', 0xc96a2a], yokepads: ['yokepads'], yokecontour: ['cedaryoke'], dillybobs: ['dillybobs'],
  tablets: ['tube'], pump: ['pump'], gravity: ['gravity'], saw: ['saw'], camera: ['camera'], bottle: ['bottle'],
  stove: ['stove'], fuel: ['canister', 0x2f68a8], rainjacket: ['jacket', 0xc99a2e], headnet: ['headnet'], chair: ['chair', 0x3f5443],
  coffee: ['coffee'], cocoa: ['coffee', 0x6a3a22], headlamp: ['headlamp'], headlamp2: ['headlamp'], headlamp3: ['headlamp', 0xb4321f],
  net: ['net'], knife: ['knife'], axe: ['axe'], axehead: ['axe', 0x3a3532], tradesilver: ['brooch', 0xb9bbbd], brassreel: ['reel', 0xb8923a],
  matchsafe: ['tube', 0xa0a4a8], toque: ['toque', 0xa8322a], luckycap: ['cap', 0x6e2630], guidemap: ['map', 0xd8c9a2],
  'wood:branch': ['branch'], 'wood:log': ['log'], pole: ['pole'], firewood: ['firewood'],
  hatchet: ['hatchet'], chaga: ['chaga'],
  // the found and the kept things (the def's own model, where it names one, is a plain box)
  'lure:hapjigs': ['tin'], waltmatches: ['tin'], ertin: ['tin'], oldtin: ['can'], coffeecan: ['can'], woolsocks: ['socks'], guestbook: ['book'], redlens: ['lens'], foxfire: ['foxfire'],
  rye1928: ['glassbottle'], samplebottle: ['glassbottle'], leolid: ['board'], shovelblade: ['blade'], cigbutt: ['butt'], scanner: ['radio'],
  waltpan: ['pan'], waltspoon: ['spoon'], flarecase: ['cartridge'], geneslide: ['paper'], dennycard: ['paper'], dancard: ['paper'], receipt19: ['paper'], kosirfolder: ['paper'],
  mackinaw: ['jacket'], grandspoon: ['spoon'], builderplate: ['makersplate'], springcup: ['tincup'], 'snack:wildblue': ['berrypail'],
  litter: ['trashbag'], secchi: ['secchi'], // (stream A's tasks: litter packed out, the lake monitoring program's disk)
};
// the outfitters' signature items by their icon (inv-ui.js FAMILY)
const KEY_OF_ICON = {
  cedaryoke: ['cedaryoke'], net: ['net'], blanket: ['blanket'], jacket: ['jacket', 0x6a6a4a], cover: ['canvas'], copperspoon: ['lure'],
  tump: ['tump'], leaders: ['card'], kneelers: ['kneelers'], sail: ['sailroll'],
};
const KEY_OF_KIND = { food: ['bowl'], snack: ['bag', 0xc8a46a], meal: ['pouch'], fish: ['fish'], bait: ['cup'], lure: ['lure'], tool: ['box'], gear: ['sack'], map: ['map'], firewood: ['branch'], forage: ['cup'] };
// a small hard case: a fallback for a tool nobody named
model('box', { hold: 'upright', tinted: true, build: (b, o) => { const c = o.tint || C(0x4a5a4a); flatBox(b, 0, 0.025, 0, 0.06, 0.025, 0.04, TILE.PLAIN, c); flatBox(b, 0, 0.051, 0, 0.055, 0.002, 0.035, TILE.PLAIN, c.clone().multiplyScalar(0.8)); return b; } });
// stream A's: the litter packed out, in a small garbage bag twisted shut
model('trashbag', {
  hold: 'hang', up: 'y', grip: [0.05, 0.13, 0],
  build: (b) => {
    const bag = C(0x2a302a);
    soft(b, 0.2, 0.11, 0.16, (t) => (t > 0.8 ? 1 - (t - 0.8) * 3.2 : t < 0.06 ? 0.7 : 1), (p) => (p.y < -0.5 ? bag.clone().multiplyScalar(0.8) : bag), { tile: TILE.PLAIN, sides: 9 });
    b.cyl(V(0.1, 0.055, 0), V(0.14, 0.07, 0), 0.016, 0.006, 6, TILE.PLAIN, bag, { cap1: true, capTile: TILE.PLAIN });
    for (const s of [-1, 1]) b.tube([V(0.14, 0.07, 0), V(0.16, 0.08 + s * 0.006, s * 0.02), V(0.155, 0.065, s * 0.03)], 0.005, 4, TILE.PLAIN, bag, { cap1: true });
    return b;
  },
});

const look = (id) => {
  const d = itemDef(id); if (!d) return null;
  if (d.kind === 'container' || d.kind === 'long') return null;
  const s = String(id);
  let k = KEY_OF_ID[s];
  if (!k && s.startsWith('fish:')) k = ['fish'];
  if (!k && s.startsWith('fillet:')) k = ['fillet'];
  if (!k && s.startsWith('fried:')) k = ['plate'];
  if (!k && s.startsWith('sheet:')) k = ['map'];
  if (!k && d.kind === 'page' && !/map|chart/i.test(s)) k = ['paper'];
  if (!k && typeof d.model === 'string' && MODELS[d.model]) k = [d.model];
  if (!k && d.icon && KEY_OF_ICON[d.icon]) k = KEY_OF_ICON[d.icon];
  if (!k && d.kind === 'forage') k = ['cup', FORAGE_LOOK[s] || 0x3c4c8c];
  if (!k) k = KEY_OF_KIND[d.kind] || ['sack'];
  // the def's own tint (stream C) over the table's
  const tint = Number.isFinite(d.tint) ? d.tint : k[1] ?? null;
  return { key: k[0], tint, def: d };
};
export function modelKeyOf(itemId) { const l = look(itemId); return l ? l.key : null; }

// --- the geometries ----------------------------------------------------------------------------------------------------
const GEOS = new Map();
// baked shade (no bake: they are small): darker low down and facing down, a soft contact at the bottom
function shadeModel(geo) {
  geo.computeBoundingBox();
  const bb = geo.boundingBox, H = Math.max(0.01, bb.max.y - bb.min.y);
  const P = geo.getAttribute('position'), N = geo.getAttribute('normal'), O = geo.getAttribute('aOcc');
  for (let i = 0; i < O.count; i++) {
    const y = (P.getY(i) - bb.min.y) / H, ny = N.getY(i);
    O.setX(i, (0.6 + 0.4 * Math.min(1, y * 1.6)) * (ny < -0.5 ? 0.62 : ny < 0 ? 0.85 : 1) * (P.getY(i) - bb.min.y < 0.012 ? 0.8 : 1));
  }
  O.needsUpdate = true;
  return geo;
}
// a lure's shape by its id (lure:<this>) or, failing that, its fishing.js lure
const LURE_SHAPE = {
  jig: 'jig', mepps: 'spinner', daredevle: 'spoon', rapala: 'crankbait', silverminnow: 'silverminnow', lazyike: 'lazyike', spinnerbait: 'spinnerbait',
  jigminnow: 'jigminnow', topwater: 'topwater', cedarminnow: 'cedarminnow', spinner: 'spinner', spoon: 'spoon', crankbait: 'crankbait', leech: 'jig',
};
// the variant a def asks for: the species of a fish or a fillet, the lure's kind, a forage item, the chair open
function variantOf(l, id) {
  const d = l.def, s = String(id);
  const species = d.species || (s.startsWith('fish:') || s.startsWith('fillet:') || s.startsWith('fried:') ? s.split(':')[1] : null);
  const lure = l.key === 'lure' ? (d.icon === 'copperspoon' ? 'copperspoon' : LURE_SHAPE[s.replace(/^lure:/, '')] || LURE_SHAPE[d.lure] || 'jig') : null;
  return { species, lure, forage: d.kind === 'forage' };
}
export function modelGeometry(itemId, data = null, { open = false } = {}) {
  const l = look(itemId); if (!l) return null;
  let key = l.key;
  if (key === 'chair' && open) key = 'chairopen';
  const spec = MODELS[key] || MODELS.sack, v = variantOf(l, itemId);
  const tint = l.tint;
  const gk = `${key}|${tint ?? ''}|${v.species || ''}|${v.lure || ''}|${v.forage ? 1 : 0}|${BY_ITEM.has(key) ? itemId : ''}`;
  let g = GEOS.get(gk);
  if (!g) {
    const o = { tint: tint != null && spec.tinted !== false ? C(tint) : null, def: l.def, id: itemId, data, ...v, icon: l.def.icon }, clay = spec.clay ? clayModel(key, o) : null;
    const geo = shadeModel(clay ? clay.geo : spec.build(new PropBuilder(), o).build());
    geo.computeBoundingBox();
    const bb = geo.boundingBox;
    // set on the ground and centred on its footprint
    geo.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
    const shift = V(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
    geo.computeBoundingBox(); geo.computeBoundingSphere();
    const size = geo.boundingBox.getSize(V());
    const at = clay ? clay.grip : spec.grip ? V(...spec.grip) : null, grip = at ? at.add(shift) : null;
    g = { geo, key, hold: spec.hold, up: spec.up, grip, size: [size.x, size.y, size.z] };
    GEOS.set(gk, g);
  }
  // the size it is drawn at: a fish by its length (built a metre long), anything else as built
  const cm = data && Number.isFinite(+data.length) ? +data.length : key === 'fish' ? FISH_CM[v.species] || FISH_CM.fish : null;
  return { ...g, scale: key === 'fish' ? cm / 100 : 1 };
}
// the same thing upright and facing you, its parts told apart: for its icon (scripts/bake-icons.mjs), never in the game
export function pictureGeometry(itemId) {
  const l = look(itemId); if (!l) return null;
  const v = variantOf(l, itemId), clay = (MODELS[l.key] || {}).clay, catches = l.key === 'fish' || l.key === 'lure'; if (!clay && !catches) return null;
  const tint = l.tint != null ? C(l.tint) : null;
  if (clay) return { key: l.key, ...v, geo: clayModel(l.key, { tint, def: l.def, id: itemId, data: null, ...v, icon: l.def.icon, picture: true }).geo };
  // (a fish's side, a lure's up side toward you; its head up)
  const geo = MODELS[l.key].build(new PropBuilder(), { tint, ...v }).build(); geo.applyMatrix4(new THREE.Matrix4().set(0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1));
  return { key: l.key, ...v, geo };
}
export function itemMaterial() { return movingPropMaterial(); }
// a mesh of an item at rest (stream C's uniques lying in the world): bottom at y = 0, centred, the long side along +x
export function modelFor(itemId, data = null, opts = {}) {
  const m = modelGeometry(itemId, data, opts); if (!m) return null;
  const mesh = new THREE.Mesh(m.geo, propMaterial());
  mesh.scale.setScalar(m.scale);
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.name = `item:${itemId}`;
  mesh.userData.itemModel = m.key;
  return mesh;
}

// --- in a hand -------------------------------------------------------------------------------------------------------
const _b = new THREE.Matrix4(), _g = V(), _x = V(), _y = V(), _z = V(), _s = V();
// its world matrix in a hand: hand the hand's world position, forward and right the body's (unit, level), side +1 the
// right hand and -1 the left, m a modelGeometry; out a Matrix4
export function holdMatrix(m, hand, forward, right, side, out) {
  const s = m.scale || 1, up = Y, size = m.size;
  if (m.hold === 'point') {
    // ahead and down: the handle (-x) in the fist, the flat side to the side
    _x.copy(forward).multiplyScalar(Math.cos(0.75)).addScaledVector(up, -Math.sin(0.75)).normalize();
    _y.copy(right).multiplyScalar(side);
    _z.crossVectors(_x, _y);
    _g.copy(m.grip || V(-size[0] * 0.38, size[1] / 2, 0));
  } else if (m.hold === 'hang' && m.up === 'x') {
    // hung by its +x end: x up, its thickness (y) across the body, so the broad faces lie along the leg
    _x.copy(up); _y.copy(right).multiplyScalar(side); _z.crossVectors(_x, _y);
    _g.copy(m.grip || V(size[0] / 2, size[1] / 2, 0));
  } else {
    // upright, or hung by a handle on top: as it stands, its long side ahead
    _x.copy(forward); _y.copy(up); _z.crossVectors(_x, _y);
    _g.copy(m.grip || (m.hold === 'hang' ? V(0, size[1], 0) : V(0, size[1] * 0.5, 0)));
  }
  _b.makeBasis(_x, _y, _z);
  _s.set(s, s, s);
  out.copy(_b).scale(_s);
  _g.multiplyScalar(s).applyMatrix4(_b);
  out.setPosition(hand.x - _g.x, hand.y - _g.y, hand.z - _g.z);
  return out;
}

// --- many in one ---------------------------------------------------------------------------------------------------------
// [{ geo, matrix }] → one geometry (positions and normals moved, the rest copied), or null for none
export function mergeModels(list) {
  let n = 0;
  for (const it of list) n += it.geo.getAttribute('position').count;
  if (!n) return null;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), Cl = new Float32Array(n * 3), U = new Float32Array(n * 2), T = new Float32Array(n), O = new Float32Array(n);
  const nm = new THREE.Matrix3(), v = V();
  let o = 0;
  for (const it of list) {
    const g = it.geo, gp = g.getAttribute('position'), gn = g.getAttribute('normal');
    nm.getNormalMatrix(it.matrix);
    for (let i = 0; i < gp.count; i++) {
      v.fromBufferAttribute(gp, i).applyMatrix4(it.matrix); P[(o + i) * 3] = v.x; P[(o + i) * 3 + 1] = v.y; P[(o + i) * 3 + 2] = v.z;
      v.fromBufferAttribute(gn, i).applyMatrix3(nm).normalize(); N[(o + i) * 3] = v.x; N[(o + i) * 3 + 1] = v.y; N[(o + i) * 3 + 2] = v.z;
    }
    Cl.set(g.getAttribute('color').array, o * 3); U.set(g.getAttribute('aPropUv').array, o * 2); T.set(g.getAttribute('aPropTile').array, o); O.set(g.getAttribute('aOcc').array, o);
    o += gp.count;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(Cl, 3)); geo.setAttribute('aPropUv', new THREE.BufferAttribute(U, 2));
  geo.setAttribute('aPropTile', new THREE.BufferAttribute(T, 1)); geo.setAttribute('aOcc', new THREE.BufferAttribute(O, 1));
  geo.computeBoundingSphere();
  return geo;
}
// a cord with clips, for the stringer: from a to b (world or local points), sagging
export function cordGeometry(pts, r = 0.003, col = COL.rope) {
  const b = new PropBuilder();
  b.tube(pts, r, 4, TILE.ROPE, C(col), { cap0: true, cap1: true });
  return shadeModel(b.build());
}
export const MODEL_KEYS = Object.keys(MODELS);
