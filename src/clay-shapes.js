// The Unity game's pack items (its Pack/Shapes*.cs), made here with clay.js: food in its bags and bowls, the fish, the
// lures, the camp's gear, what is worn, the small found things, and the barrels, the buckets and the pots. Centimetres,
// facing the thing (x right, y up, z toward you), made upright as you would look at it; `frame` is how it is set down
// (clay.js FRAMES) and `long` its longest side in metres (the size this game drew it at, or its own where the old
// model was a stand-in), so a pile, a hand and a grate hold it as they did.
//
//   clayModel(key, o) → { geo, grip } | null: o { id, tint, species, lure, forage, icon }; geo on the props' atlas, at
//                       rest, its foot at y = 0, centred; grip where a hand takes it (null: the holds' own place)
//   clayPot(item, { open, food, down }) → a pot's geometry, for the grate (cook.js) and the hand (containers.js)
//   clayBarrel, clayBucket, clayTackle → the containers' geometries at the sizes given
import { TILE } from './prop-kit.js';
import { Clay, P, hex, mix, dark, pale, hash, way, hoop, ring, coil } from './clay.js';

const PI = Math.PI, { PLAIN, WOOD, BARK, CANVAS, ROPE } = TILE;
const H = {
  black: hex(0x35363f), steel: hex(0xb9c0c4), iron: hex(0x5a5d66), brass: hex(0xc9a24a), cord: hex(0xdccba0), web: hex(0x3b3d48), leather: hex(0x8a5a3a),
  wood: hex(0xc99a62), white: hex(0xf4f0e2), cream: hex(0xefe3c4), red: hex(0xc8452e), blue: hex(0x3f6f9e), hook: hex(0x767b84), enamel: hex(0x4d6f95), foil: hex(0xc8ccce),
};
const S = {}; // key → { frame, long, make(c, o, t) }
const shape = (key, frame, long, make, sx = 1, sy = 1) => { S[key] = { frame, long, make, sx, sy }; }; // (sx, sy: made slimmer or lower, to lie in its cells)

// --- small helpers
const buckle = (c, x, y, z, s, col) => c.tube(col, s * 0.18, true, [P(x - s * 0.7, y - s * 0.6, z), P(x + s * 0.7, y - s * 0.6, z), P(x + s * 0.7, y + s * 0.6, z), P(x - s * 0.7, y + s * 0.6, z)], { sides: 4 });
const bail = (c, col, r, half, y0, rise) => c.tube(col, r, false, Array.from({ length: 11 }, (_, i) => { const a = (i / 10) * PI; return P(-Math.cos(a) * half, y0 + Math.sin(a) * rise); }), { sides: 4 });
const eye = (c, x, y, r = 0.55) => c.tube(hex(0x9a9fa6), 0.16, true, hoop(x, y, 0, r, r, 8));
function hook(c, x, y, s, treble, rz = 0) {
  for (const ry of treble ? [0, 180] : [0]) { c.at(x, y, 0.1, 0, ry, rz, s).tube(H.hook, 0.2, false, way(2, false, P(0, 0.4), P(0, -2.6), P(0.35, -3.9), P(1.4, -4.3), P(2.3, -3.6), P(2.4, -2.3))); c.tube(H.hook, 0.15, false, [P(2.4, -2.3), P(1.8, -2.9)]); }
  c.at();
}

// --- food -------------------------------------------------------------------------------------------------------------
// a clear bag with a zip: what is in it shows as crumbs of these colours
function clearBag(c, fill, bits, size) {
  c.of(PLAIN).loft(fill, 40, 2, [0, 6.2, 3.2, 4], [1.2, 7.4, 4.2, 3.4], [6, 7.8, 4.6, 3], [10.6, 7.2, 3.4, 3.2], [12.6, 6.8, 1.8, 4]);
  for (let k = 0; k < 15; k++) { const y = 1.9 + Math.floor(k / 5) * 3.1 + 0.5 * (k % 2), x = -5.2 + (k % 5) * 2.6 + (Math.floor(k / 5) % 2) * 0.9 - 0.4, z = 4.1 * Math.sqrt(Math.max(0.1, 1 - (x * x) / 66)); c.at(x, y, z, 0, x * 5, 40 * k).ball(bits[(k * 2 + Math.floor(k / 5)) % bits.length], 0, 0, 0, size * 1.25, size, 0.8, 12); }
  c.at().loft(pale(fill, 0.6), 32, 1, [12.4, 6.8, 1.7, 4], [14.4, 6.6, 0.7, 5], [16.4, 6.8, 0.5, 5]).box(H.blue, 0, 14.5, 0, 13.6, 0.9, 1.9);
}
function paperBag(c, t, cloth) {
  c.of(cloth ? CANVAS : PLAIN).loft(t, 48, 1, [0, 7.2, 4.6, 7], [0.8, 7.8, 5, 6], [9, 8, 5.1, 5], [16, 7.6, 4.4, 5], [20, 7.2, 2.6, 5]);
  if (cloth) c.loft(t, 30, 2, [19.6, 6.4, 2.6, 3], [21.4, 2.6, 1.6], [23, 3.6, 2], [26, 6.4, 2.6]).of(PLAIN).tube(H.red, 0.5, true, ring(0, 21.5, 0, 2.9, 1.9, 10));
  else c.box(dark(t, 0.1), 0, 21.4, 0.4, 14.6, 3.4, 2.4, 0.5).box(dark(t, 0.2), 0, 20.1, 1.7, 14.8, 0.5, 0.5);
  c.of(PLAIN);
}
shape('bag', 'lie', 0.2, (c, o, t) => {
  const id = o.id;
  if (id === 'snack:apricots') clearBag(c, hex(0xefc07a), [hex(0xd9782a), hex(0xe89a3e), hex(0xc8641e)], 1.7);
  else if (id === 'meal:supper') { // lentils
    paperBag(c, hex(0xcf9a68), false); c.box(hex(0xb5502c), 0, 9.6, 5.05, 9.4, 9.4, 0.5);
    for (let k = 0; k < 18; k++) c.ball(k % 3 === 0 ? H.cream : k % 3 === 1 ? hex(0xd9743a) : hex(0x8f3a22), -3.9 + 7.8 * hash(k, 1, 9), 5.8 + 7.7 * ((k * 0.618) % 1), 5.3, 0.85, 0.65, 0.35, 8);
  } else if (id === 'meal:breakfast') { // an ear of oats
    paperBag(c, t, false); c.box(H.cream, 0, 9.8, 5, 11.4, 10.4, 0.5).tube(hex(0x8a6a2e), 0.32, false, way(2, false, P(-0.8, 5.6, 5.5), P(-0.3, 9.4, 5.5), P(0.9, 13.6, 5.5)));
    for (let k = 0; k < 6; k++) { const s = k % 2 ? -1 : 1; c.at(s * 1.5 - 0.2 + k * 0.1, 7.6 + k * 1.05, 5.4, 0, 0, -s * 38).ball(hex(0xc98f2e), 0, 0, 0, 0.7, 1.45, 0.4, 10); } c.at();
  } else if (id === 'meal:pancakes') {
    paperBag(c, t, false); c.box(hex(0xb8432e), 0, 9.6, 5, 11.4, 11, 0.5); for (let k = 0; k < 4; k++) c.box(k % 2 ? hex(0xd49a48) : hex(0xe8b866), 0.3 - 0.3 * (k % 2), 6.1 + k * 1.5, 5.4, 7.6, 1.35, 0.5); c.box(hex(0xf6e6a0), 0.2, 12, 5.45, 2.4, 1.3, 0.5);
  } else if (id === 'meal:bannock') { // flour in a cloth sack
    paperBag(c, hex(0xe6dabb), true); for (const y of [12.6, 4.6]) c.box(hex(0x3f5f8a), 0, y, 5.05, 9, 1, 0.4); c.cut(hex(0xc9954a), 0.6, 5.3, -3.4, 7.4, -3.2, 9.6, 0, 10.7, 3.2, 9.6, 3.4, 7.4, 0, 6.8);
  } else clearBag(c, pale(t, 0.25), [t, dark(t, 0.2), pale(t, 0.35)], 1.4);
});
shape('trailmix', 'lie', 0.19, (c) => clearBag(c, hex(0xc9a470), [0x8a5a30, 0x4a2f2a, 0xe8c98a, 0xc8452e, 0x3a6fa8].map(hex), 1.15));
shape('jerky', 'lie', 0.19, (c, o, t) => {
  t = hex(0x7a3626);
  c.loft(t, 40, 2, [0, 6.8, 2, 5], [1, 7.4, 2.8, 4], [8, 7.5, 3.2, 4], [14, 7.2, 1.4, 5], [16.6, 7.2, 0.7, 6]).patch(H.cream, 1.15, 2.6, PI * 0.24, PI * 0.76);
  for (const x of [-2.2, 0.2, 2.5]) c.strap(hex(0x7c2f22), 0.75, P(1, 0, 0), way(2, false, P(x - 0.4, 5, 3.6), P(x + 0.5, 7.4, 3.8), P(x - 0.3, 9.6, 3.4)));
});
shape('pouch', 'lie', 0.21, (c, o, t) => {
  c.loft(t, 40, 2, [0, 7.6, 3.2, 4], [1, 8, 3.6, 4], [8, 8, 3, 4], [15, 7.8, 1, 6], [18.4, 7.8, 0.6, 6]).box(pale(t, 0.55), 0, 17.2, 0, 15.8, 1.1, 1.7).patch(H.cream, 0.95, 2.75, PI * 0.2, PI * 0.8, 0.12);
  if (o.id === 'meal:chili') c.at(0, 3.6, 4.0, -12).cut(H.red, 0.5, 0, 0, 0, -2.3, 1.4, -2, 3.6, -0.9, 4.8, -0.9, 6.6, 0.9, 5.2, 1.7, 3.8, 2.2, 1.6).cut(hex(0xf0b23a), 0.6, 0.15, 0, 0.4, -1.1, 1.3, -0.6, 2.6, 0.2, 3.6, 1, 2.2, 1, 1).at();
  else { const b = hex(0x3a5a6a); c.at(0, 6, 3.35, -14).cut(b, 0.4, 0, -4.2, -1.4, -3.4, -2.4, 3.4, -2.4, 4.2, -1.4); for (const x of [-2.2, 0, 2.2]) c.tube(b, 0.3, false, way(2, false, P(x, -0.4), P(x + 0.7, 0.8), P(x - 0.3, 2), P(x + 0.4, 3.1))); c.at(); }
});
// a bowl of it, or a plate: blue enamel, a white rim
function bowl(c, food, plate) {
  if (plate) c.lathe(H.enamel, 44, 5.4, 0, 6, 0.4, 9.4, 1.6, 9.8, 2.1, 9.3, 2.1, 6, 1.2, 0, 1.1).lathe(H.white, 44, 9.4, 1.95, 9.95, 1.95, 9.95, 2.4, 9.4, 2.4, 9.4, 1.95);
  else c.lathe(H.enamel, 44, 4.4, 0, 4.8, 0.8, 7.4, 3, 8.8, 6.4, 8.3, 6.5, 7, 4.4).lathe(H.white, 44, 8.3, 6.2, 9.1, 6.2, 9.1, 6.8, 8.3, 6.8, 8.3, 6.2).lathe(food, 40, 8.2, 5.6, 7.2, 6.9, 4.4, 7.9, 0, 8.4);
}
shape('bowl', 'stand', 0.2, (c, o, t) => {
  const oat = o.id === 'hot:breakfast', bits = (oat ? [0x4a5a94, 0x8a5a30] : o.id === 'hot:supper' ? [0xefe3c4, 0x7a9a4a, 0x8f3a22] : o.id === 'hot:chili' ? [0xf0cf80, 0x6a2418] : [0xe8c06a, 0x7a9a4a, 0xefe3c4]).map(hex);
  bowl(c, oat ? hex(0xe6cd98) : o.id === 'hot:freeze' ? hex(0xc98f4e) : t, false);
  for (let k = 0; k < 11; k++) { const a = k * 2.4, r = 1 + 5 * Math.sqrt(k / 11); c.ball(bits[k % bits.length], Math.cos(a) * r, 8.3 - r * 0.19, Math.sin(a) * r, 0.95, 0.6, 0.95, 10); }
  c.tube(H.steel, 0.45, false, [P(3.6, 7.6, 1), P(8.6, 11.8, -1), P(11.6, 14, -2)]);
});
shape('pancakes', 'stand', 0.2, (c) => {
  bowl(c, null, true); for (let k = 0; k < 4; k++) c.lathe(k % 2 ? hex(0xc98534) : hex(0xe2a850), 32, 5.6, 1.6 + k * 1.5, 6.3, 2 + k * 1.5, 6.3, 2.7 + k * 1.5, 5.6, 3.1 + k * 1.5);
  c.box(hex(0xf6e6a0), 0, 8, 0.4, 3, 1.2, 3, 0.4).box(hex(0x9a5420), 2, 7.7, 2.4, 3.4, 0.3, 4.4);
});
shape('bannock', 'stand', 0.2, (c) => {
  bowl(c, null, true); c.loft(hex(0xd29a4c), 40, 2, [1.4, 6.4], [3, 7.2], [5.4, 6], [6.8, 3], [7, 0.01]); for (const a of [40, 130]) c.at(0, 6.5, 0, 0, a, 0).box(hex(0x9a6428), 0, 0.2, 0, 9, 0.7, 0.8); c.at();
});
shape('bar', 'lie', 0.16, (c, o, t) => {
  t = hex(0x5a3424); c.box(t, 0, 10, 0, 9, 19, 1.4, 0.3); for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) c.box(pale(t, 0.12), -2.15 + i * 4.3, 13.3 + j * 4, 0.95, 3.7, 3.4, 1, 0.4);
  c.slab(hex(0xd7dadb), 1.9, 0, -5, 0.4, 5, 0.4, 5, 11.6, 3, 10.4, 1.4, 12, -0.6, 10.6, -2.6, 12.2, -5, 10.8).box(H.red, 0, 5, 0, 10.4, 8.6, 2.3, 0.3).box(H.cream, 0, 5.2, 1.2, 7, 2.6, 0.3);
});
shape('granola', 'lie', 0.16, (c, o, t) => {
  t = hex(0xc08a3a);
  for (const q of [P(-2.1, 9.4, -1.2), P(2.4, 8.6, 1.2)]) { c.at(q[0], q[1], q[2], 0, 0, q[0] < 0 ? 9 : -7).box(hex(0x3f7a54), 0, 0, 0, 6.6, 13.6, 2.4, 0.9); for (const s of [-1, 1]) c.box(hex(0x9cc0a0), 0, s * 7.6, 0, 6.8, 1.9, 0.6); c.box(t, 0, 0, 1.15, 6.7, 6, 0.5).box(H.cream, 0, 0, 1.45, 4.6, 1.6, 0.2); } c.at();
});
shape('sausage', 'lie', 0.25, (c, o, t) => {
  c.loft(t, 30, 2, [3, 0.6], [3.8, 2.4], [6, 3.2], [14, 3.35], [22, 3.2], [24.2, 2.4], [25, 0.6]);
  for (const [y, k] of [[2.6, -1], [25.4, 1]]) c.lathe(pale(t, 0.35), 16, 0.7, y - 0.5 * k, 0.6, y, 1.5, y + k * 1.9, 0.4, y + k * 2.1).lathe(H.brass, 12, 0.95, y - 0.3, 0.95, y + 0.3);
  c.sides = 12; c.label(H.cream, 0, 14, 3.35, 3.2, 4.6).label(hex(0x3a3b46), 0, 15.6, 3.35, 2.4, 0.8, 0.18);
});
// a stack of tortillas and a jar of peanut butter
shape('tortilla', 'stand', 0.22, (c, o, t) => {
  t = hex(0xb98a4a); for (let k = 0; k < 5; k++) c.at(-7.6, 0, 0).lathe(k % 2 ? hex(0xdcc08a) : hex(0xf0dcae), 36, 8.6, k * 0.95, 9.2, 0.25 + k * 0.95, 9.2, 0.7 + k * 0.95, 8.6, 0.95 + k * 0.95);
  for (let k = 0; k < 7; k++) { const a = k * 2.4, r = 5.8 * Math.sqrt(k / 7); c.at(-7.6 + r * Math.cos(a), 0, r * Math.sin(a)).lathe(t, 12, 0.9 + 0.4 * hash(k, 3, 2), 4.8, 0, 4.9); }
  c.at(8.4, 0, 1.4).lathe(t, 36, 4.9, 0, 5.4, 0.6, 5.4, 9.4, 4.4, 10.6).label(H.cream, 0.3, 5.2, 5.4, 4.2, 2.9).lathe(H.red, 36, 4.9, 10.4, 5, 10.8, 5, 13, 4.6, 13.4, 0, 13.4).at();
});
shape('coffee', 'lie', 0.17, (c, o, t) => {
  const cocoa = o.id === 'cocoa', mug = cocoa ? H.red : hex(0x3f6f8a); t = hex(cocoa ? 0x7a4a32 : 0x5a382a);
  c.box(t, 0, 7.6, 0, 11, 15, 6.4, 0.35).box(dark(t, 0.25), 0, 15.1, 0, 11.2, 0.7, 6.6).box(H.cream, 0, 7.4, 3.2, 8.6, 8.8, 0.4).tube(mug, 0.42, false, way(2, false, P(1.6, 7.8, 3.6), P(3.4, 7.4, 3.6), P(3.2, 5.4, 3.6), P(1.5, 5.2, 3.6))).box(mug, -0.5, 6.4, 3.55, 4.2, 4, 0.5);
  for (const x of [-1.5, 0.5]) c.tube(mix(mug, H.cream, 0.35), 0.3, false, way(2, false, P(x, 9, 3.5), P(x + 0.7, 9.9, 3.5), P(x, 10.8, 3.5)));
});
// berries in a birch-bark basket, mushrooms as they were picked, leeches in a cup, tea in an enamel mug, jam in its jar
function leaf(c, col, x, y, z, len, rz, rx = 0) { c.at(x, y, z, rx, 0, rz).slab(col, 0.3, 0, 0, 0, len * 0.24, len * 0.35, len * 0.16, len * 0.75, 0, len, -len * 0.16, len * 0.75, -len * 0.24, len * 0.35).at(); }
function berries(c, id, t) {
  const straw = id === 'strawberries', cher = id === 'pincherries' || id === 'bunchberries', rasp = id === 'raspberries', pail = id === 'snack:wildblue', top = pail ? 8.8 : 5.4;
  if (pail) { c.lathe(H.white, 40, 5.6, 0, 6, 0.5, 7.4, 9, 7.8, 9.2, 7.8, 9.7, 7, 9.7); bail(c, H.iron, 0.3, 7.7, 8.8, 8); }
  else { c.loft(hex(0xe9dfc8), 40, 1, [0, 6, 6, 5], [6, 7.6, 7.6, 4]).lathe(hex(0xb98a5a), 40, 7.2, 5.2, 8, 5.4, 8, 6.5, 7.2, 6.7); for (let k = 0; k < 4; k++) c.box(hex(0x57504a), -4.2 + k * 2.6, 2 + (k % 3), 6.45 + (k % 3) * 0.24, 1.5, 0.35, 0.4); }
  const n = straw ? 9 : rasp ? 12 : 14, s = straw ? 2.3 : rasp ? 2.1 : 1.8;
  for (let k = 0; k < n; k++) {
    const a = k * 2.4 + 0.6, r = 5.7 * Math.sqrt((k + 0.3) / n), y = top + 1.1 + (1 - r / 6) * 2.4, x = Math.cos(a) * r, z = Math.sin(a) * r, col = k % 3 === 0 ? pale(t, 0.16) : k % 3 === 1 ? t : dark(t, 0.16);
    if (straw) c.at(x, y, z, 20 + 30 * hash(k, 1), 60 * k, 0).loft(col, 10, 1, [-2, 0.4], [-0.8, 1.5], [0.8, 1.9], [1.7, 1]).lathe(hex(0x5f8f3f), 6, 1.5, 1.4, 0, 2.2).at();
    else { c.ball(col, x, y, z, s, s * 0.95, s, 12); if (cher) { if (k % 3 === 0) c.tube(hex(0x6f8f3f), 0.25, false, [P(x, y + s * 0.8, z), P(x + 1, y + s + 2.4, z)]); } else if (rasp) c.ball(pale(col, 0.2), x + 0.3, y + s * 0.6, z + s * 0.5, s * 0.5, s * 0.5, s * 0.5, 8); }
  }
  if (!pail && !cher) { leaf(c, hex(0x5f8a45), -4.4, 8.6, 4.4, 5, 62, -20); leaf(c, hex(0x7aa04e), 4.8, 8.8, 3.4, 4.6, -70, -20); }
}
function mushrooms(c, id, t) {
  const gold = /chanterelle/.test(id), lob = id === 'lobsters', stem = pale(t, gold ? 0.2 : 0.5);
  for (const [x, z, s, rz] of [[-4.6, -1, 0.86, 10], [5, -0.6, 0.72, -12], [0.6, 3.6, 1, -2]]) {
    c.at(x, 0, z, 0, 0, rz, s);
    if (gold) { c.loft(stem, 24, 2, [0, 1.4], [4, 1.5], [8, 3.4], [10, 6]).loft(t, 24, 1, [9.4, 5.8], [10.6, 6.6], [10.4, 4], [9.2, 0.01]); for (let k = 0; k < 4; k++) { const a = PI * (0.24 + k * 0.17); c.tube(dark(t, 0.14), 0.2, false, [P(Math.cos(a) * 1.6, 5, Math.sin(a) * 1.7), P(Math.cos(a) * 3.6, 8.2, Math.sin(a) * 3.7), P(Math.cos(a) * 5.7, 9.8, Math.sin(a) * 5.8)]); } }
    else { c.loft(stem, 20, 1, [0, 2], [3, 1.9], [8, 2.2]).loft(t, 24, 1, [6.8, 5.4, 5.4, lob ? 2.6 : 2], [8, 6.6, 6.6, lob ? 2.6 : 2], [10.4, 5.4], [lob ? 11 : 12, 1.6], [lob ? 10.6 : 12.2, 0.01]); if (lob) for (let k = 0; k < 6; k++) c.dab(dark(t, 0.3), 1.3 + 0.5 * (k % 3), PI * (0.15 + k * 0.13), 0.12, 0.14); }
  }
  c.at();
}
function mug(c, t, tea) { c.lathe(t, 36, 4.4, 0, 5, 0.6, 5.6, 8.2).lathe(H.white, 36, 5.3, 8, 6, 8.1, 6, 8.8, 5.3, 8.8, 5.3, 8).lathe(tea, 32, 5.35, 8.3, 0, 8.35).tube(t, 0.7, false, way(3, false, P(5.4, 7.2), P(9, 7), P(8.8, 3), P(5, 2.2))); }
shape('cup', 'stand', 0.13, (c, o, t) => {
  const id = o.id;
  if (/^hot:/.test(id)) return mug(c, H.blue, t);
  if (id === 'jam') return c.lathe(t, 36, 5, 0, 5.6, 0.7, 5.7, 7.6, 4.9, 8.8, 4.9, 9.4).label(H.cream, 0, 4, 5.7, 3.9, 2.2).loft((q, a) => (Math.floor(a / (PI / 8)) & 1 ? H.white : H.red), 40, 1, [8.6, 7.4], [9.4, 5.6], [11, 5.4], [12.2, 3], [12.4, 0.01]).tube(H.cord, 0.32, true, ring(0, 9.4, 0, 5.8, 5.8, 14));
  if (o.forage) return /chanterelle|hedgehog|lobster/.test(id) ? mushrooms(c, id, t) : berries(c, id, t);
  // the leeches' foam cup, one of them over its side
  const foam = hex(0xeeeee6); c.lathe(foam, 36, 3.6, 0, 3.8, 0.4, 4.6, 8.4, 4.9, 8.6, 4.9, 9, 4.2, 9, 4.1, 7.6).lathe(hex(0x57584c), 32, 4.2, 7.6, 0, 7.7);
  c.tube(hex(0x453731), (f) => 0.2 + 0.75 * Math.sin(PI * (0.08 + 0.86 * f)) ** 0.8, false, way(3, false, P(-1.6, 8, 1), P(0.4, 9, 3.4), P(1.8, 7.4, 4.9), P(1.2, 4.6, 4.8), P(2.4, 2.6, 4.4)), { sides: 6 });
});

// --- the fish: made head up, the back to the left; the same marks on both faces (one may see either) -------------------
const FISH = {
  walleye: [0x6a6430, 0xc0a648, 0xf6eed2, 0xa8924a, 0x5a5530, 5.7], pike: [0x4f6638, 0x7d9450, 0xefe6c4, 0xb87a3a, 0xe2dc9c, 4.1], smallmouth: [0x5a5630, 0x9a8a4c, 0xefe2bc, 0x7a7042, 0x57502c, 7],
  laketrout: [0x4f6266, 0x7f9496, 0xf0e6cc, 0xc9764a, 0xe6e2c6, 5.4], perch: [0x5f6a30, 0xe0b840, 0xf6ecc8, 0xe0702a, 0x4c5a2c, 6.8], crappie: [0x57646a, 0xb9c4bc, 0xf4efdc, 0x7a878a, 0x3f4a52, 9.6],
};
shape('fish', 'fish', 1.08, (c, o) => {
  const sp = FISH[o.species] ? o.species : 'walleye', F = FISH[sp], [back, side, belly, fin, mark] = F.slice(0, 5).map(hex), deep = F[5], pike = sp === 'pike', crap = sp === 'crappie', trout = sp === 'laketrout';
  const both = (fn) => { fn((a) => a); fn((a) => 2 * PI - a); };
  // the fins, behind the body; y is along it: the tail's root at 7, the nose at 45
  c.cut(fin, 0.5, 0, -deep * 0.2, 8.6, -deep * 0.62, 4, -deep * 0.86 - 1, -0.8, 0, 3.2, deep * 0.86 + 1, -0.8, deep * 0.62, 4, deep * 0.2, 8.6);
  if (sp === 'walleye') c.slab(H.white, 0.7, 0, deep * 0.86 + 0.9, -0.7, deep * 0.5, 0.9, deep * 0.62, 2.8, deep * 0.8, 2.4);
  let bx = -deep * 0.86;
  const dorsal = (y0, y1, h, spiny) => { const p = []; for (let k = 0; k < 7; k++) { const f = k / 6, up = spiny ? Math.sin(PI * (0.18 + 0.76 * f)) * (k % 2 ? 1.04 : 0.82) : Math.sin(PI * (0.12 + 0.74 * f)); p.push(bx - h * up, y0 + (y1 - y0) * f - h * 0.3); } p.push(bx + deep * 0.5, y1, bx + deep * 0.6, y0); c.slab(spiny ? dark(fin, 0.1) : fin, 0.45, 0, ...p); };
  if (crap) dorsal(16, 28, 4, false);
  else if (pike) { bx = -deep * 0.62; dorsal(11.5, 18, 3.2, false); }
  else if (trout) { dorsal(22.5, 28.5, 3, false); bx = -deep * 0.34; dorsal(12, 14, 1.4, false); }
  else { dorsal(24.5, 34, 3.2, true); dorsal(15, 23.5, 2.8, false); }
  const vx = deep * (pike ? 0.42 : 0.52); c.cut(fin, 0.45, 0, vx, 18.5, vx + 3.4, 14.4, vx + 2.2, 12, vx - 1.6, 12.6).cut(fin, 0.45, 0, deep * 0.8, 29.5, deep * 0.8 + 3.2, 24.4, deep * 0.8 + 1, 23.6, deep * 0.5, 26);
  const k1 = pike ? 0.86 : 1, k2 = pike ? 0.8 : 1;
  c.loft((t, a) => { const x = Math.cos(a); return x > 0.52 ? belly : x < -0.5 ? back : side; }, 40, 2, [6.5, deep * 0.24, 0.7], [11, deep * 0.3, 1.2], [18, deep * 0.72, 2.5, 2, 0.1], [26, deep, 3.4, 2, 0.2], [33, deep * 0.97, 3.4, 2, 0.1], [38.5, deep * 0.74 * k1, 2.8], [42.5, deep * 0.44 * k2, 1.9, 2.2, 0.2], [45, deep * 0.16, 0.7, 2.4, 0.3]);
  const spots = (n, a0, da, m, rt, ra) => { for (let k = 0; k < n; k++) both((A) => c.dab(mark, 0.9 + 3.7 * ((k * 0.618) % 1), A(PI * (a0 + da * (k % m))), rt * (0.8 + 0.5 * hash(k, 2)), ra, 0.1, 5)); };
  if (sp === 'walleye') for (let k = 0; k < 5; k++) both((A) => c.patch(mark, 1.0 + k * 0.72, 1.38 + k * 0.72, A(PI * 0.98), A(PI * 0.6), 0.1, 0.55));
  else if (pike) spots(20, 0.36, 0.09, 5, 0.11, 0.1);
  else if (sp === 'smallmouth') for (let k = 0; k < 8; k++) both((A) => c.patch(mark, 0.95 + k * 0.46, 1.13 + k * 0.46, A(PI * 0.84), A(PI * 0.38), 0.1, 0.5));
  else if (trout) spots(24, 0.36, 0.1, 6, 0.08, 0.08);
  else if (sp === 'perch') for (let k = 0; k < 6; k++) both((A) => c.patch(mark, 1.0 + k * 0.62, 1.3 + k * 0.62, A(PI * 0.98), A(PI * 0.33), 0.1, 0.75));
  else spots(22, 0.34, 0.11, 6, 0.12, 0.09);
  // the gill's edge, the side fin, the eye, the mouth
  const small = 5.7 / Math.max(5, deep), et = 5.42, ea = PI * 0.655, gx = deep * 0.18;
  both((A) => {
    c.patch(dark(side, 0.42), 4.4, 4.54, A(PI * 0.3), A(PI * 0.74), 0.12); c.patch(dark(side, 0.55), 6.05, 6.8, A(PI * 0.38), A(PI * 0.43), 0.12);
    c.dab(hex(sp === 'walleye' ? 0xf2ecc8 : sp === 'smallmouth' ? 0xc84a2a : 0xe8c860), et, A(ea), 0.26, 0.21 * small, 0.13, 9).dab(hex(0x262731), et, A(ea), 0.16, 0.13 * small, 0.22, 8);
  });
  for (const s of [1, -1]) c.at(gx, 31.2, 3.35 * s, 8 * s, 0, 200).slab(pale(fin, 0.15), 0.35, 0, 0, 0, 1.6, 2.4, 1.1, 5.6, -0.6, 5.8, -1.3, 2.6); c.at();
  c.grip = P(0, 42, 0);
});
shape('fillet', 'lie', 0.24, (c, o, t) => {
  const meat = o.species === 'game' ? t : o.species === 'laketrout' ? hex(0xe89a78) : hex(0xf0d8c4), skin = o.species === 'game' ? dark(t, 0.2) : hex((FISH[o.species] || FISH.walleye)[1]);
  for (const [x, z, r] of [[-3.2, 0, 5], [3.2, 0.3, -5]]) {
    c.at(x, 0, z, 0, 0, r).loft((q, a) => (a > PI * 1.02 ? skin : meat), 36, 2, [0, 0.5, 0.4], [3, 1.7, 0.8], [10, 2.9, 1.2], [18, 3.1, 1.3], [23, 2.3, 1], [25, 0.6, 0.5]).patch(dark(meat, 0.16), 0.5, 4.5, PI * 0.47, PI * 0.53);
    for (let k = 0; k < 5; k++) for (const [a0, a1] of [[0.56, 0.86], [0.44, 0.14]]) c.patch(mix(meat, H.white, 0.6), 0.9 + k * 0.75, 1.04 + k * 0.75, PI * a0, PI * a1, 0.1, 0.6);
  } c.at();
});
shape('plate', 'stand', 0.27, (c, o) => {
  c.loft(H.enamel, 40, 1, [0, 11, 5.4], [1.4, 15, 8.4], [1.9, 15.4, 8.8], [1.5, 13, 7]).loft(H.white, 40, 1, [1.7, 15.6, 9], [2.3, 15.6, 9], [2.31, 14.4, 8], [1.75, 14.4, 8]);
  const gold = o.species === 'game' ? hex(0x8a4a28) : mix(hex(0xd08a34), hex((FISH[o.species] || FISH.walleye)[1]), 0.22);
  for (const [x, y, z, r] of [[-0.6, 2.6, -2.4, 7], [0.8, 3.4, 2.2, -6]]) { c.at(x, y, z, 0, r, 90).loft(gold, 28, 2, [-11, 0.5, 0.6], [-8, 1.3, 2.2], [0, 1.6, 3], [7, 1.4, 2.4], [11, 0.5, 0.7]); for (let k = 0; k < 5; k++) c.dab(k % 2 ? pale(gold, 0.3) : dark(gold, 0.35), 0.9 + k * 0.55, PI * (0.05 + 0.09 * (k % 3)), 0.17, 0.3); }
  c.at(); leaf(c, hex(0x6f9a4a), 10, 2.6, 4.4, 5, -60, -60);
});

// --- tackle ------------------------------------------------------------------------------------------------------------
shape('lure', 'lie', 0.115, (c, o, t0) => {
  const k = o.lure || 'jig', t = o.tint;
  if (o.id === 'lure:hapjigs') return tin(c, 'jigs', hex(0xa0a4a8));
  if (k === 'jig' || k === 'jigminnow') {
    const min = k === 'jigminnow', q = t || hex(min ? 0xd96a2a : 0xd0b83a);
    c.tube(H.hook, 0.24, false, way(2, false, P(0, 5.6), P(0.2, 1), P(0.4, -3.4), P(1.6, -5), P(3.4, -4.4), P(3.9, -2.2))).tube(H.hook, 0.18, false, [P(3.9, -2.2), P(3, -3)]);
    if (min) c.loft((x, a) => hex(Math.cos(a) < -0.1 ? 0x5f7078 : 0xdfe4dc), 22, 1, [-7.4, 0.4, 0.3], [-3, 1.5, 0.9], [1.4, 1.8, 1.1], [4.4, 1.1, 0.9]).cut(hex(0x8fa0a4), 0.3, 0, 0, -6.8, -1.9, -10, 0, -9, 1.9, -10);
    else { c.loft(q, 22, 1, [-4.4, 1.1, 0.9], [-1, 1.4, 1.2], [3.6, 1.5, 1.3]); for (let i = 0; i < 4; i++) c.patch(dark(q, 0.25), 0.35 + i * 0.42, 0.48 + i * 0.42, PI * 0.12, PI * 0.88); c.tube(q, (f) => 1 - 0.55 * f, false, way(3, false, P(0, -4), P(-0.6, -6.6), P(-3, -7.8), P(-4.2, -5.6), P(-3, -4.2)), { sides: 5 }); }
    c.ball(min ? q : H.red, 0, 5.4, 0, 2.2).ball(H.white, 0.6, 5.9, 1.8, 0.75, 0.75, 0.4, 12).ball(H.black, 0.6, 5.9, 2.1, 0.4, 0.4, 0.3, 10); return eye(c, -1.6, 7.4);
  }
  if (k === 'spinner') {
    const b = t || H.brass; c.tube(hex(0x9a9fa6), 0.2, false, [P(0, 8), P(0, -6)]); eye(c, 0, 8.6, 0.7);
    c.at(1.4, 3.4, 0.9, 0, 0, -14).cut(b, 0.35, 0, 0, 4.6, 1.7, 2.4, 2.1, -1.4, 0, -4.4, -2.1, -1.4, -1.7, 2.4).at().lathe(H.red, 16, 0.5, -0.6, 1.05, 0, 1.05, 0.9, 0.5, 1.5).lathe(b, 18, 0.7, -4.4, 1.3, -3.6, 1.3, -1.6, 0.7, -0.8); return hook(c, 0, -5.6, 1.05, true);
  }
  if (k === 'spinnerbait') {
    const q = t || hex(0xb8d03a); c.tube(hex(0x9a9fa6), 0.24, false, way(2, false, P(-1, -2), P(-3.6, 3.4), P(-4.2, 5.2), P(-2.4, 5.4), P(4, 5.8))).at(5.4, 3.2, 0.5, 0, 0, 12).cut(H.brass, 0.35, 0, 0, 3.6, 1.5, 1.4, 1.4, -1.8, 0, -4.8, -1.4, -1.8, -1.5, 1.4).at(); hook(c, 0.2, -3, 1.1, false);
    for (let i = 0; i < 9; i++) { const f = i / 8 - 0.5; c.tube(i % 3 === 0 ? H.white : i % 3 === 1 ? q : dark(q, 0.2), (r) => 0.5 - 0.2 * r, false, [P(-0.8, -2, 0.4), P(0.6 + f * 4, -4.6, 0.9), P(1.2 + f * 8.4, -9.4 + Math.abs(f) * 2, 0.6)], { sides: 3 }); }
    return c.ball(q, -1.1, -1.4, 0.3, 1.7, 1.5, 1.7).ball(H.black, -0.8, -1, 1.8, 0.45, 0.45, 0.3, 10);
  }
  if (k === 'spoon' || k === 'silverminnow' || k === 'copperspoon') {
    const weed = k === 'silverminnow', copper = k === 'copperspoon', q = t || hex(copper ? 0xc8703a : weed ? 0xc7c9cc : 0xc8322e); hook(c, 0, -5.8, 1.05, !weed);
    c.loft(q, 24, 2, [-6.4, 0.7, 0.25], [-4.6, 2.3, 0.6], [-1, 3, 0.75], [3.4, 2.1, 0.6], [6.6, 1, 0.35], [7.6, 0.4, 0.25]);
    if (weed) c.tube(hex(0x8d939b), 0.18, false, way(2, false, P(0.2, 5.6, 0.8), P(1.7, 1, 1.6), P(2.4, -6, 1.4), P(2.5, -8.4, 0.6)));
    else if (copper) for (let i = 0; i < 14; i++) c.dab(i % 2 ? dark(q, 0.2) : pale(q, 0.4), 0.7 + 3.6 * ((i * 0.618) % 1), PI * (0.28 + 0.44 * hash(i, 3)), 0.17, 0.17, 0.08, 5);
    else c.patch(H.cream, 0.6, 3.9, PI * 0.38, PI * 0.62, 0.08);
    return eye(c, 0, 8.2, 0.6);
  }
  const top = k === 'topwater', ban = k === 'lazyike', joint = k === 'crankbait', q = t || hex(ban ? 0xd8b83a : top ? 0xe8e2d0 : 0x6f8a52);
  const back = joint ? hex(0x3a4f68) : top ? H.red : ban ? hex(0x3b3c46) : dark(q, 0.25), belly = ban ? q : top ? H.cream : H.white, side = joint ? hex(0xc3ced2) : top ? H.cream : ban ? q : hex(0xd9c88a);
  const pt = (n) => (u, a) => { const x = Math.cos(a); return top ? (u > 3.05 ? back : belly) : x < -0.35 ? back : x > 0.6 ? belly : side; };
  hook(c, 0.9, 2.6, 0.82, true, 24); hook(c, 0, -7.4, 0.82, true);
  if (ban) c.loft(pt(), 24, 2, [-7.4, 0.6, 0.6, 2, 1.4], [-4, 1.7, 1.5, 2, 0.1], [0, 2.1, 1.9, 2, -0.6], [4, 1.9, 1.8, 2, 0], [7.2, 1.5, 1.4, 2, 1.4], [8, 0.6, 0.6, 2, 1.8]);
  else if (joint) c.loft(pt(), 24, 1, [-7.6, 0.5, 0.4], [-4, 1.4, 1.1], [-1.4, 1.7, 1.3]).tube(H.steel, 0.2, true, hoop(0, -0.7, 0, 0.5, 0.9, 6)).loft(pt(), 24, 2, [0, 1.7, 1.3], [3.4, 2.1, 1.7], [6.6, 1.6, 1.3], [8.4, 0.5, 0.5]);
  else c.loft(pt(), 24, 2, [-7.6, 0.5, 0.4], [-4.6, 1.4, 1.1], [0.4, 2, 1.6], [5, 1.9, 1.6], [8, top ? 1.3 : 0.7, top ? 1.2 : 0.6], [8.6, top ? 0.9 : 0.2, top ? 0.8 : 0.2]);
  if (ban) for (let i = 0; i < 4; i++) c.dab(H.red, 1 + i * 0.7, PI * 0.45, 0.17, 0.35, 0.08, 6);
  else if (!top && !joint) for (let i = 0; i < 4; i++) c.patch(back, 1.1 + i * 0.6, 1.36 + i * 0.6, PI * 0.72, PI * 0.34, 0.08, 0.7);
  const et = joint ? 1.9 : 3.55; c.dab(H.white, et, PI * 0.55, 0.28, 0.42, 0.09, 8).dab(H.black, et, PI * 0.55, 0.15, 0.24, 0.16, 6);
  if (joint) c.at(1.4, 9, 0, 0, 0, -38).cut(hex(0xcfe0e2), 0.3, 0, -0.9, -1.4, 0.9, -1.4, 1.4, 2, 0, 3.2, -1.4, 2).at();
  eye(c, ban ? 0.6 : 0, ban ? 8.2 : 9.2);
});
// a flat tin, open: jigs in it, matches, or a letter; the match safe, shut
function tin(c, what, t) {
  c.box(t, 0, 1.5, 0, 14, 3, 10, 0.8).at(0, 3, -4.8, -52).box(pale(t, 0.1), 0, 0.4, 4.8, 14.2, 1.2, 10.2, 0.5).box(dark(t, 0.24), 0, -0.25, 4.8, 12.4, 0.2, 8.6).at().box(dark(t, 0.45), 0, 3.02, 0.1, 12.4, 0.2, 8.4);
  if (what === 'jigs') for (let k = 0; k < 3; k++) c.at(-3.9 + k * 3.9, 3.7, 0, 90).loft([hex(0xe0702a), H.white, hex(0x4f7a55)][k], 14, 1, [-1, 0.7, 0.7], [2, 1.2, 0.8], [4, 1.6, 0.6]).ball(k === 1 ? H.red : H.black, 0, -1.6, 0, 1.15, 1.15, 1.15, 12);
  else if (what === 'paper') c.box(H.cream, 0, 3.4, 0, 8, 0.6, 5);
  else for (let k = 0; k < 7; k++) c.at(-4.6 + k * 1.5, 3.6 + 0.1 * (k % 2), 0.2, 0, ((k % 3) - 1) * 5, 0).box(hex(0xe6cd9a), 0, 0, 0, 0.7, 0.7, 6).ball(H.red, 0, 0.1, 3.4, 0.62, 0.62, 0.8, 10);
  c.at();
}
shape('tin', 'stand', 0.13, (c, o, t) => tin(c, o.id === 'waltmatches' ? 'matches' : 'paper', o.id === 'waltmatches' ? hex(0xa8322a) : hex(0x4a6a4a)));
shape('net', 'down', 0.72, (c, o) => {
  const ash = o.id !== 'net', loop = hex(ash ? 0xc99a62 : 0x8fa6a0), cloth = hex(ash ? 0xe9dfc6 : 0x8fbaa4), knot = hex(ash ? 0xb8a478 : 0x5a8874), hy = 47;
  // (it lies flat: the bag fills the hoop and slumps to the ground under it)
  const w = (y) => 19.4 * Math.sqrt(Math.max(0.01, 1 - ((y - 49) / 16.6) ** 2)), ys = [32.6, 35, 41, 49, 57, 63, 65.4];
  c.of(CANVAS).loft(cloth, 24, 1, ...ys.map((y, i) => [y, w(y), [0.4, 1.3, 2.2, 2.5, 2.2, 1.3, 0.4][i], 2, 0, -1.6]));
  c.of(PLAIN); for (const s of [-1, 1]) for (let k = -3; k <= 3; k++) { const l = []; for (let j = 0; j <= 8; j++) { const y = 33 + j * 4, x = k * 7 + s * (y - 49) * 0.7, q = w(y); if (Math.abs(x) < q * 0.96) l.push(P(x, y, -1.6 + 2.65 * Math.sqrt(1 - ((y - 49) / 17) ** 2) * Math.sqrt(1 - (x / q) ** 2) + 0.25)); } if (l.length > 1) c.tube(knot, 0.3, false, l, { sides: 3 }); }
  c.of(ash ? WOOD : PLAIN).tube(loop, ash ? 1.3 : 1, true, hoop(0, hy + 2, 0, 20, 17, 22), { sides: 6 }).lathe(loop, 16, 1.6, hy + 18.4, 1.5, 72);
  if (ash) c.lathe(loop, 18, 1.7, 70, 2, 76, 2.4, 86, 2, 91, 0, 91.6).of(PLAIN).lathe(H.leather, 18, 2.4, 80, 2.7, 80.4, 2.7, 84, 2.4, 84.4); else c.lathe(H.black, 18, 2, 70, 2.4, 70.6, 2.5, 89, 2, 91, 0, 91.4);
  c.grip = P(0, 82, 0);
}, 0.78);
shape('knife', 'lie', 0.31, (c, o, t) => {
  c.cut(hex(0xc9d0d4), 0.3, 0, -1.3, 13, -1.3, 20, -1.1, 26, 0.2, 33.4, 0.7, 33, 1.1, 26, 1.4, 19, 1.3, 13).box(H.brass, 0, 12.6, 0, 3.6, 1.3, 1.8, 0.4).of(WOOD).loft(hex(0xc8a878), 24, 2, [0, 1.7, 1, 2.6], [1, 2, 1.2, 2.6, 0.2], [6, 1.7, 1.1, 2.6, -0.1], [12.2, 1.5, 1, 2.6]).of(PLAIN);
  for (const y of [3, 9]) c.at(0, y, 1.05, 90).lathe(H.brass, 10, 0.5, -0.1, 0.5, 0.15, 0, 0.2); c.at(); c.grip = P(0, 6, 0);
});

// --- camp ----------------------------------------------------------------------------------------------------------------
shape('tentbag', 'lie', 0.62, (c, o, t) => {
  const walt = o.id === 'walttent', h = o.id === 'fourseason' ? 66 : 58, r = walt ? 12 : 10.5, col = walt ? H.leather : H.web;
  c.of(CANVAS).loft(t, 44, 2, [0, r * 0.7, r * 0.6], [2.4, r * 0.96, r * 0.9], [h * 0.45, r * 1.02, r], [h * 0.9, r * 0.98, r * 0.95], [h * 0.965, r * 0.76, r * 0.72], [h * 0.99, r * 0.34, r * 0.3], [h * 1.03, r * 0.56, r * 0.42]).of(PLAIN).tube(H.cord, 0.6, true, ring(0, h * 0.985, 0, r * 0.42, r * 0.38, 12));
  for (const y of [h * 0.24, h * 0.68]) { c.lathe(col, 40, r, y - 1.3, r * 1.09, y - 1.2, r * 1.09, y + 1.2, r, y + 1.3); buckle(c, r * 0.12, y, r * 1.1, 2.1, walt ? H.brass : H.steel); }
  c.of(walt ? WOOD : PLAIN); for (let k = 0; k < 2; k++) c.at(r * 0.98 + k * 2.3 - 0.4, -1 + k * 2, r * 0.42).lathe(walt ? H.wood : hex(0xb9c0c4), 14, 1.1, 2, 1.1, h * 0.93, 0.6, h * 0.95); c.at().of(PLAIN);
  if (walt) c.box(hex(0xc98a58), -4.4, h * 0.45, r * 0.96, 7, 8, 1.2, 0.3);
  else { c.sides = 16; c.label(pale(t, 0.5), 0.1, h * 0.46, r * 1.03, 5.4, 4.4, 0.05); if (o.id === 'aframe') c.slab(dark(t, 0.35), 0.4, r * 1.05, -4.6, h * 0.41, -0.8, h * 0.52, 3, h * 0.41); else c.cut(dark(t, 0.35), 0.4, r * 1.05, -4.6, h * 0.41, -3.4, h * 0.48, -0.8, h * 0.51, 1.8, h * 0.48, 3, h * 0.41); }
}, 0.8);
shape('sleepbag', 'lie', 0.44, (c, o, t) => {
  const down = o.id === 'bagdown'; if (down) c.long = 0.32; const r = down ? 11.5 : 13, h = down ? 25 : 38, dk = dark(t, 0.28);
  c.of(CANVAS).loft(t, 48, 2, [0, r * 0.62], [1.6, r * 0.94], [h * 0.16, r * 1.02], [h * 0.5, r * 1.03], [h * 0.8, r * 1.02], [h * 0.92, r * 0.95], [h * 0.985, r * 0.72], [h, r * 0.3]).loft(dk, 28, 1, [h - 0.4, r * 0.4], [h + 1.4, r * 0.2], [h + 3.4, r * 0.44, r * 0.36], [h + 4.2, r * 0.5, r * 0.3]).of(PLAIN);
  c.tube(H.cord, 0.45, false, way(2, false, P(1.6, h + 1.4, 2), P(4.4, h + 0.8, 6), P(6, h - 1.4, r * 0.88), P(6.2, h - 6, r * 1.0))); for (const y of [0.27, 0.74]) c.lathe(dk, 44, r * 1.02, h * y - 1.2, r * 1.09, h * y - 1, r * 1.09, h * y + 1, r * 1.02, h * y + 1.2);
  c.label(H.cream, 0, h * 0.5, r * 1.03, 3.6, 2.3);
}, 0.88);
// a rolled pad, the spiral at its end
function roll(c, t, air) {
  const r = air ? 7.4 : 13, h = air ? 52 : 50, turns = air ? 2.2 : 2.6, n = 26, th = (r / (turns + 0.6)) * 0.8, a = [], b = [];
  for (let k = 0; k <= n; k++) { const f = k / n, g = f * turns * 2 * PI + 1.1, rr = r * (0.17 + 0.83 * f), q = Math.max(0.3, rr - th); a.push(Math.cos(g) * rr, Math.sin(g) * rr); b.unshift(Math.cos(g) * q, Math.sin(g) * q); }
  c.of(air ? PLAIN : CANVAS).at(0, h / 2, 0, -90).slab(t, h, 0, ...a, ...b).at().of(PLAIN);
  for (const y of [h * 0.22, h * 0.76]) { c.lathe(air ? H.black : H.web, 40, r * 0.96, y - 1.2, r * 1.06, y - 1, r * 1.06, y + 1, r * 0.96, y + 1.2); if (!air) buckle(c, 0, y, r * 1.07, 1.9, H.steel); }
  if (air) c.at(2.6, h, 4.4).lathe(H.brass, 14, 1.2, -1, 1.2, 2.4, 1.6, 2.5, 1.6, 3.8, 0, 4).at();
}
shape('pad', 'lie', 0.52, (c, o) => roll(c, o.tint || hex(0x5a7a8a), false), 0.72);
shape('padroll', 'lie', 0.44, (c, o, t) => roll(c, t, true));
// the tarp (and a hammock) folded, corded up, a brass eye at its corner
shape('tarpsack', 'stand', 0.36, (c, o, t) => {
  c.of(CANVAS, 'x'); for (let k = 0; k < 4; k++) c.box(k % 2 ? dark(t, 0.1) : t, 0.4 * (k % 2), 2 + k * 3.3, 0, 30 - k * 0.7, 3.7, 22 - k * 0.5, 1.7);
  c.of(PLAIN, 'y').tube(H.brass, 0.5, true, ring(12, 13.9, 8, 1.3, 1.3, 8)).strap(H.cord, 0.7, P(1, 0, 0), [P(-3, 0.6, 11.4), P(-3, 13.4, 10.6), P(-3, 14.2, 0), P(-3, 13.4, -10.6), P(-3, 0.6, -11.4)]).strap(H.cord, 0.7, P(0, 0, 1), [P(-15.4, 0.6, 1), P(-14.4, 13.4, 1), P(0, 14.4, 1), P(14.4, 13.4, 1), P(15.4, 0.6, 1)]);
  c.tube(H.cord, 0.6, false, way(3, false, P(-3, 14.6, 1), P(-7.6, 17.4, 3.4), P(-8, 15.2, 6), P(-3, 15, 1.4), P(2, 17.4, 3.6), P(2.6, 15.2, 6), P(-3, 14.8, 1)));
});
shape('sack', 'lie', 0.38, (c, o, t) => {
  c.of(CANVAS).loft(t, 44, 2, [0, 8, 6.4], [1.4, 10.4, 8.2], [8, 12, 9], [14, 9.4, 7.4], [17, 3.4, 2.9], [18.2, 2.8, 2.4], [20.4, 5.4, 4], [21.8, 6.4, 4.4]); for (let k = 0; k < 3; k++) c.patch(dark(t, 0.25), 2.0, 3.3, PI * (0.3 + 0.2 * k), PI * (0.33 + 0.2 * k));
  c.of(PLAIN).tube(H.cord, 0.55, true, ring(0, 17.8, 0, 3.4, 3, 12)).tube(H.cord, 0.4, false, way(2, false, P(2, 17.8, 2.6), P(5, 16.4, 5), P(5.4, 12.6, 8.2), P(4, 10.6, 9)));
}, 0.72);
shape('drybag', 'lie', 0.38, (c, o, t) => {
  c.of(CANVAS).loft(t, 40, 2, [0, 9, 8, 2.4], [1.4, 10.4, 9, 2.2], [12, 10.8, 9.4, 2.2], [21, 10.3, 7.4, 2.6], [26, 10.6, 2.2, 4], [28.4, 10.8, 1.2, 4]).at(0, 28.8, 0, 0, 0, 90).loft(dark(t, 0.22), 20, 1, [-11, 1.7], [11, 1.7]).at().of(PLAIN);
  for (const s of [-1, 1]) c.box(H.black, s * 11.4, 28.6, 0, 1.8, 3, 2.6, 0.6); c.strap(H.web, 0.9, P(0, 0, 1), way(2, false, P(-11.4, 29.6), P(-7.6, 34), P(0, 35.4), P(7.6, 34), P(11.4, 29.6))).box(H.white, 0, 13, 9.3, 11, 7, 0.8, 0.3).box(H.blue, 0, 13, 9.7, 7, 1.4, 0.3);
});
// the chair: two padded panels, a strap each side; folded shut, or open on the ground
shape('chair', 'stand', 0.46, (c, o, t) => {
  c.of(CANVAS, 'x').box(t, 0, 2, 0, 46, 4, 40, 1.8).box(t, 1, 6, 0, 43, 4, 40, 1.8).box(dark(t, 0.18), 1, 7.8, 0, 36, 1, 33, 0.4); for (const x of [-9, 1, 11]) c.box(dark(t, 0.4), x, 8.25, 0, 0.7, 0.4, 33);
  c.of(PLAIN, 'y'); for (const s of [-1, 1]) { c.strap(H.web, 1.4, P(1, 0, 0), [P(s * 12, 0.4, 20.6), P(s * 12, 8, 20.4), P(s * 12, 8.5, 16)]); buckle(c, s * 12, 4.4, 20.8, 2, H.black); }
});
shape('chairopen', 'front', 0.58, (c, o, t) => {
  c.of(CANVAS).box(t, 0, 2, 9, 40, 4, 38, 1.8).box(dark(t, 0.18), 0, 4, 9, 33, 1.2, 31, 0.5).at(0, 3, -9, -14).box(t, 0, 24, 0, 40, 46, 4, 1.8).box(dark(t, 0.18), 0, 24, 1.8, 33, 37, 1.2, 0.5);
  for (const y of [14, 24, 34]) c.box(dark(t, 0.4), 0, y, 2.4, 33, 0.7, 0.5); c.at().of(PLAIN);
  for (const s of [-1, 1]) { c.strap(H.web, 1.4, P(0, 1, 1), [P(s * 20.4, 41, -17.6), P(s * 20.6, 23, 4), P(s * 20.4, 3, 26.6)]); buckle(c, s * 20.9, 22.6, 5, 2, H.black); }
}, 1, 0.84);
shape('stove', 'stand', 0.125, (c, o) => {
  if (o.id !== 'waltstove') {
    c.lathe(H.brass, 24, 2, 0, 2.4, 0.4, 2.4, 3, 1.3, 3.6, 1.2, 7, 2, 8, 3.6, 8.6, 3.6, 9.6, 0, 10); for (let k = 0; k < 3; k++) { const a = PI * (0.17 + k * 0.667), x = Math.cos(a), z = Math.sin(a); c.tube(H.steel, 0.42, false, [P(x * 1.6, 6, z * 1.6), P(x * 6.4, 8, z * 6.4), P(x * 6.8, 11.6, z * 6.8), P(x * 3.4, 11.9, z * 3.4)]); }
    return c.tube(H.steel, 0.35, false, [P(1.6, 2, 1.6), P(5.6, 1.8, 4), P(6.6, 3, 4.4), P(6.6, 0.6, 4.4), P(5.4, 1.6, 4)]);
  }
  const t = o.tint || hex(0xa8823a); c.lathe(t, 36, 5.4, 0, 6.2, 0.8, 6.4, 5.4, 5.6, 6.8, 2.4, 7.6, 1.4, 9, 1.4, 11, 3, 11.8, 3.2, 12.8, 0, 13.4).at(-2.2, 3.2, 5.5, 0, -22).ball(dark(t, 0.32), 0, 0, 0, 1.9, 1.4, 0.7, 14).at().lathe(dark(t, 0.15), 36, 6.3, 1.7, 6.8, 1.9, 6.8, 2.3, 6.3, 2.5);
  c.at(5.6, 5.4, 2.6, 0, 0, -50).lathe(dark(t, 0.1), 14, 1.1, 0, 1.1, 1.8, 1.5, 1.9, 1.5, 2.8, 0, 3).at(); for (let k = 0; k < 3; k++) { const a = PI * (0.17 + k * 0.667), x = Math.cos(a), z = Math.sin(a); c.tube(H.steel, 0.42, false, [P(x * 5.2, 6.6, z * 5.2), P(x * 6.2, 14.6, z * 6.2), P(x * 2.6, 15.2, z * 2.6)]); }
});
shape('canister', 'stand', 0.125, (c, o, t) => {
  c.lathe(t, 40, 5.2, 0, 6, 0.6, 6.1, 1.8, 6.1, 7.4, 5.4, 9.2, 3.2, 10.4, 2, 10.6).label(H.cream, 0, 4.7, 6.1, 4.4, 2.3).cut(H.red, 0.3, 6.25, 0, 3, -1.1, 3.6, -1, 4.7, -0.2, 6.6, 0.9, 5, 1.1, 3.8).lathe(H.steel, 40, 5.4, 0, 6.35, 0.3, 6.35, 1, 6, 1.2).lathe(H.steel, 24, 2.1, 10.4, 2.1, 11, 1.4, 11.2, 1.4, 12.8, 0, 12.9);
});
shape('saw', 'lie', 0.46, (c) => {
  const b = [-1.4, 21, -0.6, 53]; for (let k = 0; k < 19; k++) { const f = k / 18; b.push(1.4 + 0.8 * Math.sin(PI * f) + (k % 2 ? 0 : 0.9), 52 - 31 * f); } const t = hex(0xc8662e);
  c.slab(hex(0xc3cace), 0.3, 0, ...b).cut(t, 2.4, 0, -2.4, 0, -2.9, 5, -1.8, 12, -2.2, 20, -0.8, 25, 1.6, 24.4, 2.2, 18, 1.6, 11, 2.7, 5, 2.4, 0.4, 0, -1).slab(H.black, 2.8, 0, -1.2, 3, -1.5, 7, -0.6, 14, 0.6, 14, 1, 7, 1, 3).at(0, 22, 0, 90).lathe(H.steel, 12, 1.2, -1.6, 1.2, 1.6).at(); c.grip = P(0, 9, 0);
});
// an axe, and the hatchet: the hatchet's shape, the axe's handle longer
const helve = (k) => (c, o, t) => {
  const y = (v) => v * k, e = 26 * (k - 1), old = o.id === 'axehead', iron = old ? hex(0x5a4a42) : hex(0x8a9098), grip = old ? null : t;
  c.of(WOOD).cut(H.wood, 2.2, 0, -1.2, y(26), -1.4, y(14), -2.4, y(5), -3, 0.6, -0.4, -0.6, 1.6, 0.6, 1.2, y(6), 1.2, y(14), 1.1, y(26)).of(PLAIN); if (grip) c.cut(grip, 2.6, 0, -1.7, y(12), -2.7, y(4.6), -3.3, 0.4, -0.4, -0.9, 1.9, 0.4, 1.5, y(6), 1.5, y(12));
  c.at(0, e, 0).slab(iron, 3.4, 0, -3.4, 22.4, 2.4, 22, 7, 18.6, 9.4, 20, 9.8, 24, 8.8, 28.4, 6.4, 28, 2.4, 27, -3.4, 26.8).slab(old ? pale(iron, 0.35) : hex(0xdfe4e6), 3.6, 0, 7.4, 19, 9.4, 20, 9.8, 24, 8.8, 28.4, 6.8, 28, 7.8, 24);
  if (old) for (let i = 0; i < 6; i++) c.at(-2 + 8 * hash(i, 2), e + 23 + 3.4 * ((i * 0.618) % 1), i % 2 ? 1.72 : -1.72, i % 2 ? 90 : -90).lathe(hex(0x9a5a34), 6, 0.6 + 0.4 * hash(i, 3), 0, 0, 0.08);
  c.at(); c.grip = P(0, y(6), 0);
};
shape('axe', 'lie', 0.486, helve(1.6)); shape('hatchet', 'lie', 0.34, helve(1));
shape('tube', 'lie', 0.1, (c, o, t) => {
  if (o.id === 'matchsafe') { c.loft(t, 24, 1, [0, 3, 2, 3], [0.6, 3.4, 2.3, 3], [9, 3.4, 2.3, 3], [9.4, 3.3, 2.2, 3]); for (const y of [1.2, 1.5, 1.8]) c.patch(dark(t, 0.35), y - 0.04, y + 0.04, PI * 0.3, PI * 0.5); return c.loft(pale(t, 0.2), 24, 1, [9.4, 3.6, 2.5, 3], [12, 3.6, 2.5, 3], [12.8, 2.8, 1.9, 3]).tube(H.steel, 0.3, true, hoop(0, 13.8, 0, 1.1, 1.1, 8)); }
  t = hex(0x7a4a22); c.lathe(t, 32, 3.2, 0, 3.6, 0.5, 3.6, 6.4, 2.6, 7.8, 2.6, 8.2).label(H.cream, 0, 3.7, 3.6, 3, 2.1).cut(H.blue, 0.2, 3.72, 0, 2.2, -0.9, 2.8, -0.8, 3.6, 0, 5.3, 0.8, 3.6, 0.9, 2.8).lathe(H.white, 32, 2.9, 8, 3.1, 8.2, 3.1, 10.6, 2.8, 11, 0, 11);
});
shape('pump', 'lie', 0.23, (c) => {
  const t = hex(0x3a5a6a); c.tube(hex(0x8fb3bd), 0.65, false, way(3, false, P(2, 3, 2), P(5.6, 1.4, 3), P(7.4, 6, 2.4), P(6.4, 13, 1), P(7.8, 18, 1), P(5.8, 21.6, 2), P(4.6, 18.4, 2.4))).lathe(t, 32, 3.4, 0, 4, 0.8, 4, 13, 3.4, 14).lathe(pale(t, 0.45), 32, 4.1, 8, 4.3, 8.2, 4.3, 9.6, 4.1, 9.8).lathe(H.black, 32, 3.2, 13.6, 3.6, 14, 3.6, 15.8, 2.8, 16.4).lathe(H.steel, 14, 0.8, 16, 0.8, 21).box(H.black, 0, 22, 0, 8.4, 2.4, 2.8, 1);
});
shape('gravity', 'lie', 0.36, (c) => {
  const t = hex(0x4a7a9a); c.tube(hex(0xa9c6cc), 0.7, false, way(3, false, P(0, 5, 1), P(0.4, 1.6, 2), P(4.4, 0.8, 3), P(9.6, 2, 3), P(12.6, 6, 2), P(11.8, 11, 1.4))).lathe(H.black, 20, 1.6, 3, 2.1, 3.4, 2.1, 7, 1.6, 7.4).loft(t, 40, 2, [6.4, 2, 1.4], [9, 7, 4, 2.4], [16, 10.6, 5.4, 2.6], [25, 10.8, 3.6, 3], [31, 11, 0.8, 6]);
  for (let k = 0; k < 4; k++) c.patch(pale(t, 0.6), 1.5 + 0.5 * k, 1.58 + 0.5 * k, PI * 0.62, PI * (k % 2 ? 0.55 : 0.5)); c.box(H.black, 0, 31.6, 0, 23.4, 2.6, 2.2, 0.7).strap(H.web, 0.8, P(0, 0, 1), way(2, false, P(-10.4, 32.4), P(-7, 37), P(0, 38.6), P(7, 37), P(10.4, 32.4))).at(1.8, 17, 5.45, -4).cut(H.white, 0.4, 0, 0, -2.4, -1.9, -0.8, -1.6, 1, 0, 4.2, 1.6, 1, 1.9, -0.8).at();
});
shape('bottle', 'lie', 0.24, (c) => {
  c.lathe(hex(0x4a98a8), 36, 4, 0, 4.7, 0.7, 4.8, 13, 4.2, 15.4, 3.2, 16.4, 3.2, 17); for (let k = 0; k < 5; k++) c.label(H.white, 0.55, 3.4 + k * 2, 4.8, k % 2 ? 0.7 : 1.1, 0.18); c.cut(H.white, 0.3, 4.85, -0.9, 4.4, -2.1, 5.6, -1.9, 7, -0.9, 9.4, 0.1, 7, 0.3, 5.6);
  c.lathe(H.black, 32, 3.4, 16.8, 3.7, 17, 3.7, 20, 3.3, 20.4, 0, 20.4).tube(H.black, 0.45, false, way(2, false, P(3.4, 19, 0.6), P(6, 18, 1.4), P(5.6, 15.4, 1.6), P(3.9, 15.4, 1.2)));
});

// --- on you ----------------------------------------------------------------------------------------------------------------
// a jacket laid flat, its arms folded in: the hood and the zip of a rain shell, the netting of a bug jacket, a plaid
shape('jacket', 'lie', 0.28, (c, o, t) => {
  const mack = o.id === 'mackinaw', net = !mack && o.id !== 'rainjacket', dk = dark(t, 0.2); c.of(CANVAS);
  for (const s of [-1, 1]) c.cut(dk, 3.4, -0.4, s * 11, 19.6, s * 17.4, 15, s * 20.4, 3, s * 21, -14, s * 15.6, -15, s * 13.4, 0, s * 11, 8);
  c.cut(t, 4.6, 0, -14.6, -21, -15, 0, -14, 14, -11.4, 20.4, -5, 22, 0, 20.6, 5, 22, 11.4, 20.4, 14, 14, 15, 0, 14.6, -21, 0, -22).of(PLAIN);
  if (mack) {
    const b = hex(0x33323c); for (const x of [-11.4, -4.4, 4.4, 11.4]) c.box(b, x, -1, 2.3, 3, 37, 0.3); for (const y of [-16, -8, 0, 8, 15]) c.box(b, 0, y, 2.36, 27.6, 2.8, 0.36);
    for (const s of [-1, 1]) c.slab(dark(t, 0.24), 1.4, 2.9, s * 8, 21, s * 0.6, 12, s * 0.6, 17.6, s * 4, 23); for (const y of [7, -2, -11]) c.at(2, y, 2.4, 90).lathe(hex(0xe6dabc), 10, 1.1, 0, 1.1, 0.7).at(); return;
  }
  c.at(0, 4, 1.4).of(CANVAS).loft(dk, 30, 2, [9, 3, 1.2], [12, 7.2, 2.2], [17, 7.4, 2.4], [20.6, 4, 1.4]).of(PLAIN).dab(net ? hex(0x56604c) : hex(0x4a3f34), 1.55, PI * 0.5, 0.75, 0.85, 0.12, 9).at();
  if (net) { for (let k = -3; k <= 3; k++) c.box(dark(t, 0.3), k * 3.6, -4, 2.26, 0.5, 30, 0.2); for (let k = 0; k < 7; k++) c.box(dark(t, 0.3), 0, -18 + k * 5, 2.28, 25.6, 0.5, 0.24); }
  c.box(net ? hex(0x56604c) : dark(t, 0.45), 0, -4.6, 2.3, 1.3, 32, 0.8); if (!net) for (const s of [-1, 1]) c.box(dk, s * 7.4, -9, 2.3, 8, 3, 1, 0.3);
});
// a head net over its hat
shape('headnet', 'stand', 0.21, (c) => {
  const straw = hex(0xc4a878); c.of(CANVAS).loft((q, a) => hex((Math.floor(a / (PI / 8)) + Math.floor(q * 2)) % 2 ? 0x57664f : 0x6a7a66), 40, 2, [0, 6, 5.4], [2, 9.2, 8], [9, 9.8, 8.8], [14, 8.4, 8]).tube(H.black, 0.55, true, ring(0, 1.2, 0, 8.2, 7.2, 14)).loft(straw, 36, 1, [13.8, 12, 11.4], [14.4, 12.4, 12], [14.8, 8, 7.8]).loft(straw, 36, 2, [14.6, 7.6, 7.4], [18, 7.2, 7], [20.4, 4.6, 4.4], [20.8, 0.01, 0.01]).of(PLAIN).lathe(hex(0x3a4a3a), 36, 7.7, 14.8, 8, 15, 7.9, 16.6, 7.5, 16.8);
});
shape('headlamp', 'stand', 0.18, (c, o, t) => {
  const body = o.tint || hex(0x565b68); c.of(CANVAS).at(0, 6, 0, 14).strap(hex(0x4c5260), 1.7, P(0, 1, 0), [...ring(0, 0, -5.4, 8, 6.6, 16), P(8, 0, -5.4)]).of(PLAIN).box(body, 0, 0, 2.6, 8.6, 6.4, 4.4, 1.6);
  c.at(-1.2, 5.9, 5, 104).lathe(dark(body, 0.3), 24, 2.5, -0.6, 2.8, 0, 2.8, 0.8, 2.4, 1).lathe(hex(0xfff0b8), 22, 2.2, 0.7, 1.4, 1.3, 0, 1.5).at(2.6, 6.4, 5, 104).lathe(o.tint ? hex(0xff8a6a) : pale(body, 0.3), 10, 1.1, -0.4, 1.1, 0.5, 0, 0.7).at();
  c.grip = P(0, 10.6, -11.6);
});
shape('toque', 'stand', 0.2, (c, o, t) => {
  c.of(CANVAS).loft(t, 44, 2, [3, 9, 8.4], [9, 9.2, 8.6], [14, 7, 6.6], [17, 2.8, 2.6], [17.4, 0.01, 0.01]); for (let k = 0; k < 14; k++) c.patch(dark(t, 0.2), 0.6, 2.6, PI * (0.11 + 0.143 * k), PI * (0.128 + 0.143 * k));
  c.of(CANVAS).loft((q, a) => (Math.floor(a / (PI / 8)) % 2 ? dark(t, 0.14) : pale(t, 0.1)), 44, 1, [0, 9.3, 8.7], [0.8, 10.2, 9.6], [5, 10.2, 9.6], [5.8, 9.2, 8.6]).ball(H.cream, 0, 19, 0, 3.4);
});
shape('cap', 'front', 0.25, (c, o, t) => {
  c.of(CANVAS).at(0, 3.4, 7, 12).loft(dark(t, 0.12), 40, 1, [-0.4, 8.4, 8.6, 2.3], [0, 8.9, 9.2, 2.3], [0.6, 8.7, 9, 2.3]).at().loft(t, 44, 2, [2.6, 9, 9.4], [7, 9.1, 9.4], [11, 7, 7.4], [13.4, 2.6, 2.8], [13.6, 0.01, 0.01]); for (const a of [0.22, 0.5, 0.78, 1.22, 1.5, 1.78]) c.patch(dark(t, 0.3), 0.1, 2.9, PI * a - 0.03, PI * a + 0.03);
  c.of(PLAIN).ball(dark(t, 0.2), 0, 13.8, 0, 1, 0.7, 1, 12).at(0, 7.2, 9.4, -10).box(H.cream, 0, 0, 0, 5.4, 4, 0.7).cut(H.blue, 0.4, 0.4, -1.8, -0.4, -0.4, 0.9, 1, 0, 1.9, 0.9, 1.8, -0.9, 1, -0.2, -0.4, -1.1).at();
});
shape('socks', 'stand', 0.2, (c) => {
  for (const [x, z, k] of [[2.6, -2.6, 0.1], [-2.2, 2.6, 0]]) { const w = dark(hex(0xa3a297), k); c.of(CANVAS).at(x, 0, z).tube(w, (f) => (f > 0.94 ? 2.6 : 3.3), false, way(3, false, P(-0.4, 21), P(-0.4, 14), P(-0.6, 7.4), P(-2, 4), P(-6, 3), P(-9.4, 2.8)), { sides: 9 }).ball(H.white, -9.4, 2.9, 0, 3.1, 3, 3.2, 16).ball(H.white, 0.6, 3.9, 0, 3.2, 3.1, 3.3, 16); for (const y of [19.6, 16.8]) c.at(x - 0.4, y, z).lathe(H.red, 24, 3.4, -0.8, 4, -0.6, 4, 0.6, 3.4, 0.8); } c.at();
});

// --- the canoe's ---------------------------------------------------------------------------------------------------------
const pads = (sheep) => (c) => { const t = hex(0x3a4a5a); for (const s of [-1, 1]) { c.at(s * 11.4, 0, 0, 0, s * 6, 0); if (!sheep) c.box(H.iron, 0, 2, 0, 5, 3, 9, 0.6); c.of(CANVAS).loft(sheep ? H.cream : t, 36, 1, [3, 7.4, 6.4, 3], [4, 9.2, 8, 3], [8, 9.4, 8.2, 3], [10.4, 7.4, 6.4, 3], [11, 3, 2.6]).of(PLAIN); if (sheep) for (let k = 0; k < 12; k++) { const a = k * 2.4, r = 6.4 * Math.sqrt((k + 0.4) / 12); c.ball(k % 2 ? hex(0xdccfae) : H.white, Math.cos(a) * r, 10.6 - r * 0.14, Math.sin(a) * r, 2, 1, 2, 10); } else c.tube(pale(t, 0.35), 0.35, true, ring(0, 7.2, 0, 9.4, 8.2, 16)); } c.at(); };
shape('yokepads', 'stand', 0.3, pads(false)); shape('kneelers', 'stand', 0.32, pads(true));
shape('cedaryoke', 'stand', 0.95, (c, o) => {
  const t = hex(o.icon === 'cedaryoke' ? 0xd8b080 : 0xb98a5a);
  c.of(WOOD, 'x').at(0, 4, 0, -90).cut(t, 3, 0, -45, -3.6, -30, -3.2, -20, -5.6, -11, -7.6, -7, -3.4, 0, -1.4, 7, -3.4, 11, -7.6, 20, -5.6, 30, -3.2, 45, -3.6, 45, 3.6, 30, 3.2, 18, 5, 0, 6, -18, 5, -30, 3.2, -45, 3.6).at().of(PLAIN, 'y');
  if (o.icon === 'cedaryoke') for (let k = 0; k < 3; k++) c.tube(dark(t, 0.24), 0.3, false, way(3, false, P(-36 + k * 3, 5.55, -1 + k), P(-16, 5.55, -1.6 + k * 1.4), P(0, 5.55, -4 + k * 1.2), P(16, 5.55, -1.6 + k * 1.4), P(36 - k * 2, 5.55, -1 + k)));
  else for (const s of [-1, 1]) c.at(s * 12, 5.4, 0.4).loft(H.black, 28, 1, [0, 5, 5, 3], [2.6, 5.4, 5.6, 3], [4, 3.8, 4, 3]).at();
  for (const s of [-1, 1]) c.at(s * 42, 5.5, 0).lathe(H.steel, 10, 1.3, 0, 1.3, 0.6, 0, 0.8).at();
});
shape('dillybobs', 'flat', 0.17, (c) => { for (const [x, col] of [[-3.6, 0x3f6f8a], [3.6, 0xd0532e]]) { const z = x > 0 ? 1 : 0, r = x > 0 ? -8 : 8; c.at(x, 0, z, 0, 0, r).tube(hex(col), 0.95, false, way(3, false, P(-0.6, -5), P(-3, 0), P(-2.8, 6), P(0, 8.6), P(2.8, 6), P(3, 0), P(0.6, -5))).lathe(H.black, 14, 1.4, -6.6, 1.7, -6.2, 1.7, -4.2, 1.3, -3.8).at(x, 0, z, 0, 0, r + 90).of(WOOD).lathe(H.wood, 14, 0.7, -4, 1.35, -3.4, 1.35, 3.4, 0.7, 4).of(PLAIN); } c.at(); });
shape('camera', 'stand', 0.2, (c) => {
  c.box(hex(0x4a4c56), 0, 4.6, 0, 14.6, 7.4, 4.6, 0.9).box(H.steel, 0, 8.8, 0, 14.2, 1.7, 4.4, 0.5).slab(H.steel, 4, 0, -3.2, 9, 3.2, 9, 2.2, 11.6, -2.2, 11.6).at(0, 5, 2.2, 90).lathe(H.steel, 32, 3.9, 0, 3.9, 1.2).lathe(H.black, 32, 3.6, 1, 3.6, 3.6, 3.2, 4, 2.6, 4, 2.4, 3.4).lathe(hex(0x5a7a9a), 28, 2.5, 3.3, 1.4, 3.7, 0, 3.8).at(-4.8, 9.6, 0).lathe(H.iron, 14, 1.5, 0, 1.5, 1.2).at(5, 9.6, 0).lathe(H.steel, 14, 1.1, 0, 1.1, 0.8, 0.5, 0.9, 0.5, 1.5).at();
  c.strap(H.leather, 0.7, P(0, 0, 1), way(3, false, P(-7.4, 8.6), P(-10.4, 6), P(-10, 1.6, 2), P(-5, 0.6, 5), P(3, 0.6, 5.6), P(9.4, 1.8, 3), P(10, 6), P(7.4, 8.6)));
});
shape('canvas', 'stand', 0.3, (c) => { const t = hex(0xb3754a); c.of(CANVAS, 'x'); for (let k = 0; k < 3; k++) c.box(k === 1 ? dark(t, 0.14) : t, 0, 2.2 + k * 4, 0, 34 - k, 4.4, 24 - k, 2); c.of(PLAIN, 'y').lathe(dark(t, 0.35), 32, 8, 12.4, 8.6, 12.8, 8.6, 14, 8, 14.4, 6.4, 14.4, 6.2, 13).lathe(hex(0x57302a), 28, 6.4, 13, 0, 13.1); for (const x of [-13, -6.5, 6.5, 13]) c.at(x, 6.4, 11.4, 90).lathe(H.brass, 10, 1.1, 0, 1.1, 0.5, 0, 0.7).at(); });
shape('sailroll', 'lie', 0.8, (c) => { c.of(WOOD); for (const s of [-1, 1]) c.at(s * 1.5, 0, -1.4, 0, 0, s * -0.7).lathe(H.wood, 14, 1.7, 0, 1.6, 80, 1.3, 152); c.at().of(CANVAS).loft(hex(0xe8e2d0), 28, 1, [20, 2.8, 2.8], [24, 6, 5], [78, 7, 5.6], [134, 6, 5], [138, 2.8, 2.8]).of(PLAIN); for (const y of [34, 62, 94, 122]) c.tube(H.cord, 0.9, true, ring(0, y, 0, 7.3, 6, 12)); c.box(H.red, 0, 78, 5.5, 7, 9, 0.6); });
shape('tump', 'stand', 0.2, (c) => { const t = hex(0x8a5a3a); c.of(CANVAS); for (let k = 0; k < 4; k++) c.strap(mix(t, pale(t, 0.3), k * 0.3), 2.4, P(0, 1, 0), coil(0, 2.6, 2.6, 0, 8.6 - k * 1.6, 6.8 - k * 1.5, 0.98, 14)); c.strap(t, 2.4, P(0, 1, 0), way(3, false, P(8.2, 2.6, 2), P(10.8, 2.4, 5), P(9.6, 2.4, 9), P(5, 2.4, 11))).tube(dark(t, 0.2), (f) => 1 - 0.4 * f, false, way(2, false, P(5.4, 1.2, 11), P(1, 0.9, 11.6), P(-3, 0.8, 10.4), P(-6, 0.7, 11.6))); });

// --- one of a kind, found, and small -----------------------------------------------------------------------------------------
shape('blanket', 'stand', 0.36, (c) => {
  const t = hex(0xe8dcc0), st = [0x3f3f4a, 0xd9a53a, 0xc8452e, 0x3f7a5a].map(hex); c.of(CANVAS, 'x'); for (let k = 0; k < 4; k++) c.box(k % 2 ? dark(t, 0.08) : t, 0, 2.4 + k * 4.2, 0, 38 - k * 0.6, 4.8, 28 - k * 0.4, 2.2);
  c.of(PLAIN, 'y'); for (let k = 0; k < 4; k++) { c.box(st[k], -13 + k * 4.2, 17.3, 0, 2.6, 0.4, 24); for (let j = 0; j < 4; j++) for (const s of [1, -1]) c.box(st[k], -13 + k * 4.2, 2.4 + j * 4.2, s * (13.95 - j * 0.2), 2.6, 2, 0.4); }
});
shape('card', 'flat', 0.15, (c) => { c.slab(H.cream, 0.4, 0, -6, -8, 6, -8, 6, 6.6, 4.6, 8, -4.6, 8, -6, 6.6).box(H.red, 0, 5.4, 0.2, 11.8, 2.4, 0.2); for (let k = 0; k < 5; k++) { const x = -4.2 + k * 2.1; c.tube(H.hook, 0.25, false, [P(x, 3, 0.45), P(x, -5.6, 0.45)]).ball(H.brass, x, -6, 0.5, 0.55, 0.8, 0.4, 10).tube(H.brass, 0.22, true, hoop(x, 3.4, 0.5, 0.6, 0.6, 6)); } });
// a sheet of map, folded in three; a page written on
shape('map', 'flat', 0.21, (c, o, t) => {
  for (let k = 0; k < 3; k++) { const x = -9 + k * 6, a = k === 1 ? 0.7 : 0; c.slab(k === 1 ? dark(t, 0.1) : t, 0.4, 0, x, -8 + a, x + 6, -7.3 - a, x + 6, 8.7 - a, x, 8 + a); }
  c.cut(hex(0x7fb0b8), 0.2, 0.25, -7, 1, -4, 5, 0, 4, 3, 6, 6, 2, 3, -1, 0, 1, -4, -3).tube(H.red, 0.26, false, way(3, false, P(-6.6, -5, 0.35), P(-2, -4, 0.35), P(1, -1, 0.35), P(5, -4, 0.35), P(7, 4.6, 0.35)));
});
shape('paper', 'lie', 0.18, (c, o) => {
  const t = hex(0xe8dcc0); c.slab(t, 0.4, 0, -6.4, -8.4, 6.4, -8.4, 6.4, 5.4, 3.4, 8.4, -6.4, 8.4).slab(dark(t, 0.16), 0.4, 0.2, 3.4, 8.4, 3.4, 5.4, 6.4, 5.4); for (let k = 0; k < 6; k++) c.box(hex(0x6a6870), k === 5 ? -1.6 : -0.2, 3.6 - k * 1.9, 0.2, k === 5 ? 6 : 9.4 - (k % 3) * 0.8, 0.45, 0.2);
});
shape('book', 'front', 0.18, (c, o) => {
  const t = hex(o.id === 'guestbook' ? 0x3f5443 : 0x7a4a34); c.box(H.white, 0.5, 2.6, 0, 22, 3.6, 28.4).of(CANVAS).box(t, 0, 0.6, 0, 24, 1, 30, 0.3).box(t, 0, 4.7, 0, 24, 1, 30, 0.3).box(dark(t, 0.16), -11.6, 2.6, 0, 1.4, 5.2, 30, 0.6).of(PLAIN).box(pale(t, 0.3), 1, 5.2, 0, 13, 0.3, 8).box(H.red, 5, 4.4, 15, 1.4, 0.4, 4);
});
shape('reel', 'stand', 0.1, (c, o, t) => {
  for (const s of [-1, 1]) c.at(s * 3.2, 6, 0, 0, 0, 90).lathe(t, 36, 4.6, -0.5, 5, -0.3, 5, 0.3, 4.6, 0.5); c.at(0, 6, 0, 0, 0, 90).lathe(hex(0xd9d2b4), 24, 3.2, -2.7, 3.4, 0, 3.2, 2.7).at(3.9, 6, 0, 0, 0, -90).lathe(dark(t, 0.2), 14, 1.4, 0, 1.4, 0.9).at().tube(t, 0.6, false, [P(4.9, 3.4, 1.6), P(4.9, 8.8, -1.2)]);
  for (const [y, z] of [[3.2, 1.7], [9, -1.3]]) c.ball(hex(0x3f3a3a), 5.8, y, z, 1.1, 0.9, 0.9, 12); c.box(t, 0, 0.6, 0, 8.4, 0.9, 3).tube(t, 0.5, false, [P(-3, 1.8, 3.6), P(3, 1.8, 3.6)]);
});
shape('brooch', 'lie', 0.085, (c, o, t) => { c.cut(t, 0.7, 0, 0, -7, -4, -3.4, -6.6, 1.4, -5.4, 5.2, -2.4, 5.6, 0, 3.6, 2.4, 5.6, 5.4, 5.2, 6.6, 1.4, 4, -3.4).cut(dark(t, 0.5), 1, 0, 0, -3.6, -2.4, -1.4, -3.4, 1, -2.4, 2.6, 0, 1, 2.4, 2.6, 3.4, 1, 2.4, -1.4).slab(pale(t, 0.2), 0.6, 0.45, -4.6, -0.5, 4.6, -0.5, 4.6, 0.5, -4.6, 0.5); for (const x of [-3, 0, 3]) c.ball(t, x, 6.6 - Math.abs(x) * 0.2, 0, 0.9, 0.9, 0.6, 12); });
shape('secchi', 'flat', 0.28, (c) => {
  for (let q = 0; q < 4; q++) { const l = [0, 0]; for (let k = 0; k <= 5; k++) { const a = (q + k / 5) * PI * 0.5; l.push(Math.cos(a) * 14, Math.sin(a) * 14); } c.slab(q % 2 ? hex(0xe8e2d0) : hex(0x3b3c46), 0.8, 0, ...l); }
  c.at(0, 0, 0.2, 90).lathe(H.steel, 12, 1.7, 0, 1.7, 0.9).at().tube(H.cord, 0.45, false, way(3, false, P(0, 0, 1.2), P(3, 5, 1.2), P(-3, 10, 1), P(2, 14.4, 0.9), P(8, 13.6, 0.9), P(10, 9, 1))); c.grip = P(0, 0, 10);
});
shape('crate', 'stand', 0.3, (c, o, t) => { const y = hex(0xd8c878); c.box(t, 0, 7.6, 0, 28, 15, 14, 0.7).box(pale(t, 0.08), 0, 16.2, 0, 29, 3, 15, 0.8).box(H.iron, 14.4, 13.4, 0, 1.4, 8, 5, 0.4).tube(H.iron, 0.6, false, [P(-6.6, 17.6), P(-6.4, 19.6), P(6.4, 19.6), P(6.6, 17.6)]); for (const [x, h, w, k] of [[-4, 10.6, 10, 2.4], [-2.6, 6.4, 13, 0.7], [-4.6, 4.6, 9, 0.7]]) c.box(y, x, h, 7, w, k, 0.2); });
shape('radio', 'lie', 0.27, (c) => { c.lathe(H.black, 14, 1.1, 17, 0.9, 18, 0.7, 28).box(hex(0x4c4e5a), 0, 9, 0, 8.6, 18, 4.4, 1.1).box(hex(0xa9c08a), 0, 12.8, 2.1, 6.2, 3.4, 0.6); for (let k = 0; k < 4; k++) c.box(hex(0x25262e), 0, 9.4 - k * 1.1, 2.15, 5.6, 0.5, 0.3); for (let k = 0; k < 6; k++) c.box(hex(0x8a8c98), -2 + (k % 3) * 2, 4 - Math.floor(k / 3) * 1.7, 2.2, 1.4, 1.1, 0.6); c.at(2.4, 18, 0).lathe(hex(0x8a8c98), 12, 1.2, 0, 1.2, 1.8).at(); });
shape('tincup', 'stand', 0.13, (c) => mug(c, hex(0x3a5a8a), pale(hex(0x3a5a8a), 0.55)));
shape('makersplate', 'flat', 0.16, (c) => { const t = hex(0xc9a24a), o = (k, m) => Array.from({ length: 20 }, (_, i) => [Math.cos((i * PI) / 10) * k, Math.sin((i * PI) / 10) * m]).flat(); c.slab(t, 0.6, 0, ...o(8.4, 6)).slab(dark(t, 0.3), 0.8, 0, ...o(7.3, 5)).slab(t, 1, 0, ...o(6.9, 4.7)); for (const y of [1, -1]) c.box(hex(0x4a3a20), 0, y, 0.45, y > 0 ? 8 : 5, 0.7, 0.3); for (const s of [-1, 1]) c.at(s * 5.9, 0, 0.5, 90).lathe(dark(t, 0.4), 8, 0.55, 0, 0.55, 0.15).at(); });
shape('spoon', 'lie', 0.17, (c, o) => { const t = hex(o.id === 'grandspoon' ? 0xb8923a : 0xc7c0b4); c.loft((q, a) => (a > PI && o.id !== 'grandspoon' ? hex(0xb87333) : t), 24, 2, [0, 1, 0.3], [1.6, 2.4, 0.7], [4, 2.8, 0.9], [6.6, 1.6, 0.5], [8.4, 0.6, 0.35]).loft(t, 14, 1, [8, 0.6, 0.35], [15, 0.55, 0.3], [18.6, 1.2, 0.3], [19.4, 0.7, 0.25]); for (let k = 0; k < 8; k++) c.at(-1.6 + 3.2 * hash(k, 2), 1.6 + 4 * hash(k, 5), 0.8, 90).lathe(dark(t, 0.2), 6, 0.3, -0.2, 0, 0.1); c.at(); });
shape('pan', 'stand', 0.48, (c) => { const k = hex(0x4a4c56); c.lathe(k, 44, 11.4, 0, 12, 0.5, 14, 4.4, 14.6, 4.6, 14, 4.9, 12, 1.4, 0, 1.3).box(k, -21.4, 3.8, 0, 15, 1.4, 4, 0.6).at(-30, 4.2, 0).lathe(k, 14, 2.4, -0.6, 2.7, 0, 2.4, 0.6).at(); });
shape('board', 'stand', 0.34, (c) => { const t = hex(0xb98a5a); c.of(WOOD, 'x').box(t, 0, 1.4, 0, 34, 2.6, 17, 0.3).of(PLAIN, 'y'); for (const z of [-2.8, 3]) c.box(dark(t, 0.32), 0, 2.7, z, 33.6, 0.16, 0.35); for (const s of [-1, 1]) for (const z of [-6, 0, 6]) c.at(s * 15.4, 2.7, z).lathe(hex(0x55504a), 6, 0.5, 0, 0, 0.2); c.at().tube(hex(0x6a3f22), 0.4, true, ring(0, 2.8, 1.6, 8.6, 5.6, 14)).box(hex(0x6a3f22), 0, 2.8, 1.6, 9, 0.3, 1); });
shape('blade', 'lie', 0.36, (c) => { const t = hex(0x8a4a32); c.cut(t, 1.2, 0, -12, 14, -12.6, 2, -10.4, -9, 0, -16.6, 10.4, -9, 12.6, 2, 12, 14, 6, 15.4, 0, 15.6, -6, 15.4).slab(dark(t, 0.2), 2, 0.5, -2.6, 2, 2.6, 2, 2.9, 17, 1.4, 20.4, 0.4, 18.2, -1, 21.4, -2.9, 18); for (let k = 0; k < 10; k++) { const a = k * 2.4, r = 10.4 * Math.sqrt((k + 1) / 11); c.at(Math.cos(a) * r, Math.sin(a) * r - 1, 0.6, 90).lathe(hex(k % 2 ? 0x5f3426 : 0xb8683a), 8, 0.9 + hash(k, 2), 0, 0, 0.12); } c.at(); });
shape('cartridge', 'lie', 0.12, (c) => { const t = hex(0xc8452e); c.lathe(t, 28, 2.5, 3.4, 2.5, 12.4, 2, 13).label(H.cream, 0, 8.6, 2.5, 1.4, 1.8).lathe(H.brass, 28, 2.9, 0, 2.9, 0.7, 2.65, 0.9, 2.65, 4, 2.5, 4.1); });
shape('can', 'stand', 0.17, (c, o) => {
  if (o.id === 'coffeecan') { const t = hex(0xa8322a); return c.lathe(t, 40, 6.3, 0, 6.6, 0.4, 6.6, 16.4, 6.3, 16.8).label(H.cream, 0, 8, 6.6, 5.2, 3.4).label(t, 0, 8, 6.6, 3.4, 1.5, 0.2).lathe(hex(0xd9d2bc), 40, 6.9, 14.8, 6.9, 17.4, 6.5, 17.8, 0, 17.8); }
  c.lathe(hex(0xa8a49a), 40, 5.2, 0, 5.4, 0.5, 5.1, 0.9, 5.1, 3.6, 5.35, 4, 5.1, 4.4, 5.1, 6.6, 5.35, 7, 5.1, 7.4, 5.1, 9.9, 5.4, 10.4, 5.2, 10.9, 4.7, 10.9, 4.6, 10.4, 0, 10.4).label(hex(0xe0d6b8), 0.35, 5.4, 5.35, 2.2, 1.7);
});
shape('glassbottle', 'lie', 0.29, (c, o) => {
  if (o.id === 'samplebottle') return c.lathe(hex(0xc8662e), 36, 3.8, 0, 4.3, 0.6, 4.3, 13, 3, 15.6).label(H.cream, 0, 7.6, 4.3, 3.6, 3).lathe(H.white, 36, 3.4, 15.4, 3.4, 20.6, 0, 20.8);
  c.lathe(hex(0x7a4a22), 36, 4.2, 0, 4.8, 0.6, 4.9, 15, 4.2, 17.6, 1.9, 20.4, 1.6, 21.4, 1.6, 26).label(H.cream, 0, 9, 4.9, 4.2, 4.2).label(hex(0x3a3b46), 0, 11, 4.9, 2.8, 0.6, 0.18).label(H.red, 0, 8.4, 4.9, 1.4, 1.3, 0.18).lathe(H.red, 20, 1.9, 23.4, 2.1, 24, 2.1, 27.6, 1.8, 28.2, 0, 28.3);
});
shape('butt', 'stand', 0.07, (c) => { c.at(0, 1.2, 0, 0, 18, 90).lathe(hex(0xd99a4a), 22, 1.15, -5, 1.2, -4.8, 1.2, 0.4, 1.15, 0.5).lathe(H.white, 22, 1.16, 0.4, 1.16, 4.4, 1, 4.8).lathe(hex(0x3a3b46), 22, 1.05, 4.6, 0.9, 5.8, 0, 6).at(); });
shape('lens', 'flat', 0.13, (c) => { c.of(CANVAS).cut(hex(0xb09a6a), 0.5, -0.6, -8, -5, -3, -8.4, 5, -7, 8.6, -2, 7, 5, 2, 8.4, -5.4, 7, -8.4, 2).of(PLAIN).at(0, 0, 0, 90).lathe(hex(0xb4321f), 40, 5.6, 0, 6, 0.4, 5.6, 1, 3, 1.6, 0, 1.8).at(); });
// a lump of chaga: a burnt black crust, broken open on its rusty inside
shape('chaga', 'stand', 0.12, (c) => {
  const t = hex(0x35302e); c.loft(t, 16, 1, [0, 3.4, 3], [1.4, 5.6, 4.6], [4.4, 6.2, 5], [7, 4.4, 3.8, 2, -0.6], [8.2, 1.6, 1.6, 2, -0.8]);
  for (let k = 0; k < 7; k++) { const a = 2.2 + k * 0.75, y = 2 + 4.4 * hash(k, 3); c.ball(k % 2 ? t : pale(t, 0.12), Math.cos(a) * 5.4, y, Math.sin(a) * 4.4, 1.7, 1.4, 1.6, 8); }
  c.dab(hex(0xb8662a), 1.7, 1.25, 0.85, 0.5, 0.16, 9).dab(hex(0xd9924a), 1.8, 1.3, 0.42, 0.26, 0.3, 7);
});
shape('foxfire', 'lie', 0.15, (c) => { c.of(BARK).loft(hex(0x5c6650), 32, 1, [0, 5], [4, 4.8, 4.9, 2, 0.4], [9, 4.9, 4.75, 2, -0.2], [13, 4.65]).of(PLAIN).at(0, 13, 0).lathe(hex(0xb6e88a), 32, 4.3, 0, 4.3, 0.12, 0, 0.14).at(); for (let k = 0; k < 6; k++) { const a = PI * (0.1 + 0.15 * k); c.ball(hex(k % 2 ? 0x7ad060 : 0xa8f07a), Math.cos(a) * 5, 2 + 8.4 * ((k * 0.618) % 1), Math.sin(a) * 5, 1.5, 1, 1, 12); } });
shape('pie', 'stand', 0.26, (c) => {
  const crust = hex(0xd9a050), h = (o) => Math.sqrt(121 - o * o); c.lathe(H.steel, 44, 9.6, 0, 11.6, 3.2, 12.6, 3.4, 12.6, 3.7, 11, 3.7).lathe(hex(0x3f3f7a), 44, 11, 3.6, 9, 4.6, 0, 5); for (const o of [-6.4, 0, 6.4]) c.box(crust, o, 5.4, 0, 2.2, 0.9, h(o) * 2, 0.3).box(pale(crust, 0.12), 0, 5.9, o, h(o) * 2, 0.9, 2.2, 0.3);
  for (let k = 0; k < 18; k++) { const a = (k * PI) / 9; c.ball(crust, Math.cos(a) * 11.6, 4.6, Math.sin(a) * 11.6, 2.2, 1.2, 2.2, 10); }
});
shape('berrypail', 'stand', 0.17, (c) => berries(c, 'snack:wildblue', hex(0x3f4f8a)));

export const CLAY_KEYS = Object.keys(S);
export function clayModel(key, o) {
  const s = S[key]; if (!s) return null;
  const c = new Clay(); s.make(c, o, o.tint || hex(0x8a7a5a));
  if (o.picture) return c.geometry({ sx: s.sx, sy: s.sy, centre: false, parts: true }); // upright, facing you, as it was made (its icon: scripts/bake-icons.mjs)
  return c.geometry({ ...s, long: c.long || s.long });
}

// --- the pots ---------------------------------------------------------------------------------------------------------------
// a pot by its item, at the size its def's scale gives it (the cook pot 17 cm across, as the grate's cells were laid out
// for); open: the lid off and the food in it; down: its bail folded down (on the grate), else up (in a hand)
export function clayPot(item, { open = false, down = false, scale = 1 } = {}) {
  const c = new Clay(), small = item === 'potsmall', big = item === 'potbig', food = hex(0xb9925a);
  if (item === 'junespot') {
    const t = hex(0x3a5a8a); c.lathe(t, 40, 7.4, 0, 8.2, 0.6, 7.6, 6, 5.4, 12, 5.2, 12.6).lathe(H.white, 40, 5.3, 12.2, 5.9, 12.3, 5.9, 13, 5.3, 13.1); if (open) c.lathe(food, 32, 5, 12.4, 0, 12.5); else c.lathe(t, 32, 5.2, 13, 3.4, 14.4, 0, 14.9).lathe(H.black, 12, 0.6, 14.6, 1, 15.6, 0.9, 16.4, 0, 16.6);
    c.tube(t, (f) => 1.9 - f, false, way(3, false, P(0, 5, 6.2), P(0, 6.6, 9.2), P(0, 9.6, 10.6), P(0, 12, 12.6)), { sides: 7 }).tube(H.black, 0.75, false, way(3, false, P(0, 11.6, -5.4), P(0, 11, -9.8), P(0, 7, -10.6), P(0, 3.6, -7.6)));
    for (let k = 0; k < 9; k++) { const a = PI * 2 * hash(k, 5), y = 1.4 + 9 * ((k * 0.618) % 1), r = 8.1 - (2.5 * y) / 12; c.ball(pale(t, 0.65), Math.cos(a) * r, y, Math.sin(a) * r, 0.4, 0.4, 0.4, 8); }
    return c.geometry({ scale: 1.03 * scale, centre: false }).geo;
  }
  if (item === 'tradekettle') {
    const t = hex(0xb8703a); c.lathe(t, 44, 7.4, 0, 10.4, 1.6, 11.4, 6, 9.6, 11, 8.6, 12.4, 9.6, 13.6, 9.8, 14.2, 8.8, 14.2, 8, 12.6).lathe(open ? food : dark(t, 0.55), 36, 8.6, 13.0, 0, 13.1).lathe(dark(t, 0.2), 44, 11.3, 5.6, 11.7, 5.8, 11.7, 6.4, 11.2, 6.6);
    c.at(0, 0, 0, 0, 90, 0); for (const s of [-1, 1]) c.box(dark(t, 0.2), s * 9.8, 13.4, 0, 1.4, 4, 3.2, 0.5); if (down) c.at(0, 13.6, 0, 78, 90, 0); else c.at(0, 13.6, 0, 0, 90, 0); bail(c, H.iron, 0.5, 10.2, 0, 11);
    return c.geometry({ scale: 0.8 * scale, centre: false }).geo;
  }
  const t = hex(small ? 0x9a9c9c : big ? 0xb0b2ae : 0x4a4a4c), r = small ? 6.2 : big ? 13 : 9.5, h = small ? 7.4 : big ? 14 : 12.5, lid = small || big ? pale(t, 0.2) : hex(0x6a6c75), k = (8.5 / r) * scale, ky = 10 / h / (8.5 / r);
  c.lathe(t, 44, r * 0.86, 0, r * 0.97, 0.8, r, 2.2, r, h - 0.4, r * 1.045, h, r * 1.045, h + 0.5, r * 0.93, h + 0.5, ...(open ? [r * 0.93, h * 0.7] : []));
  if (!open) c.lathe(lid, 44, r * 0.99, h + 0.5, r * 0.97, h + 1.1, r * 0.6, h + 1.9, 0, h + 2.2).lathe(H.black, 14, 0.7, h + 2, 0.6, h + 3, 1.5, h + 3.4, 1.2, h + 4.3, 0, h + 4.4); else c.lathe(food, 36, r * 0.93, h * 0.7, 0, h * 0.74);
  c.at(0, 0, 0, 0, 90, 0);
  for (const s of [-1, 1]) c.box(dark(t, 0.2), s * (r + 0.5), h - 2, 0, 1.4, 2.8, 2.6, 0.4);
  c.at(0, h - 1.6, 0, down ? 80 : 0, 90, 0); bail(c, H.iron, 0.4, r + 0.7, 0, down ? r * 0.98 : 10.5);
  return c.geometry({ scale: k, sy: ky, centre: false }).geo;
}

// --- the barrels, the bucket, the tackle box: at containers.js's own sizes (metres), standing at y 0 ----------------------------
export function clayBarrel(R, Ht, big) {
  const c = new Clay(), t = hex(0x2f68a8), r = R * 100, h = Ht * 100;
  c.lathe(t, 48, r * 0.86, 0, r * 0.95, 1.2, r * 0.99, 3, r, 5, r, h * 0.285, r * 1.03, h * 0.31, r, h * 0.335, r, h * 0.625, r * 1.03, h * 0.65, r, h * 0.675, r * 0.98, h * 0.86, r * 0.9, h * 0.89);
  c.lathe(H.black, 48, r * 0.99, h * 0.875, r * 1.03, h * 0.885, r * 1.03, h * 0.955, r * 0.97, h * 0.985, r * 0.8, h * 1.0, r * 0.76, h * 0.98, 0, h * 0.98).lathe(H.steel, 48, r * 0.98, h * 0.835, r * 1.05, h * 0.84, r * 1.05, h * 0.87, r * 0.98, h * 0.875);
  c.at(0, 0, 0, 0, -90, 0).box(H.steel, r * 0.3, h * 0.855, r * 1.05, r * 0.36, h * 0.06, 1.4, 0.4); // (the lever, on the far side of the harness)
  for (const y of [0.2, 0.48, 0.76]) c.at().lathe(H.web, 48, r * 1.0, h * (y - 0.022), r * 1.05, h * (y - 0.02), r * 1.05, h * (y + 0.02), r * 1.0, h * (y + 0.022));
  c.at(0, 0, 0, 0, -90, 0); for (const s of [-1, 1]) c.strap(H.web, 1.5, P(1, 0, -s * 0.5), [P(s * r * 0.5, h * 0.18, r * 0.95), P(s * r * 0.5, h * 0.48, r * 0.96), P(s * r * 0.5, h * 0.78, r * 0.95)]); c.at().sides = 16; c.label(H.white, PI / 2 + PI, h * 0.56, r * 1.0, r * 0.34, h * 0.055, 0.12);
  c.at(0, 0, 0, 0, 90, 0); // the harness on its +x side: the back panel and the shoulder straps (the big one), a webbing handle (the small)
  if (big) { c.of(CANVAS).box(hex(0x4a4c50), 0, h * 0.55, r + 2.4, 26, h * 0.48, 3.6, 1.6).of(PLAIN); for (const s of [-1, 1]) c.strap(H.web, 2.4, P(1, 0, 0), way(3, false, P(s * 7.5, h * 0.9, r + 2), P(s * 8.3, h * 0.8, r + 7), P(s * 9.8, h * 0.45, r + 7.5), P(s * 10.5, h * 0.16, r + 2.5))); }
  c.at(); return c.geometry({ centre: false }).geo;
}
export function clayBucket(R, Ht) {
  const c = new Clay(), r = R * 100, h = Ht * 100, t = hex(0xe8e2d0);
  c.lathe(t, 40, r * 0.78, 0, r * 0.83, 0.6, r, h * 0.86, r * 0.95, h * 0.87).lathe(pale(t, 0.5), 40, r * 1.03, h * 0.84, r * 1.07, h * 0.86, r * 1.07, h * 0.95, r * 1.02, h * 0.985, 0, h).lathe(dark(t, 0.12), 24, 4.2, h * 0.99, 4, h * 1.03, 0, h * 1.035);
  c.at(0, 0, 0, 0, 90, 0); const top = r * 1.1; c.at(0, h * 0.8, 0, 0, 90, 0); bail(c, H.steel, 0.4, r * 1.08, 0, top); c.at(0, h * 0.8 + top, 0, 0, 90, 90).of(WOOD).lathe(H.wood, 14, 1.2, -3.5, 1.2, 3.5).of(PLAIN).at(0, 0, 0, 0, 0, 0);
  const at = (x, y) => { const q = r * (0.83 + (0.17 * y) / (h * 0.86)) + 0.15; return P(x, y, Math.sqrt(Math.max(0, q * q - x * x))); }; // a leech inked on its side
  c.tube(hex(0x3a2f2a), (f) => 0.25 + 1.0 * Math.sin(PI * Math.min(1, f * 0.92 + 0.04)), false, way(3, false, at(-5.4, h * 0.36), at(-2.6, h * 0.48), at(0.6, h * 0.4), at(3.4, h * 0.48), at(5.6, h * 0.58)), { flat: true, wide: P(0, 1, 0) });
  return c.geometry({ centre: false }).geo;
}
export function clayTackle(B) {
  const c = new Clay(), w = B.x * 200, h = B.y * 200, d = B.z * 200, t = hex(0x4a6a4a);
  c.box(t, 0, h * 0.35, 0, w * 0.97, h * 0.7, d * 0.95, 1.4).box(dark(t, 0.16), 0, h * 0.84, 0, w, h * 0.32, d, 1.6).box(dark(t, 0.3), 0, h * 0.69, 0, w * 1.01, 1.1, d * 1.02, 0.4);
  for (const x of [-11, 11]) c.box(H.brass, x, h * 0.69, d * 0.505, 4, 4.6, 1.2, 0.4); for (const x of [-6.6, 6.6]) c.box(H.black, x, h + 1.2, 0, 2, 3, 3, 0.6); c.box(H.black, 0, h + 3, 0, 16, 2, 3.2, 0.9);
  return c.geometry({ centre: false }).geo;
}
