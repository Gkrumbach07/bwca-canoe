// The rest of the pack's things in the same clay (clay.js; centimetres, facing you, made upright): the rods, the wood, the
// bow's arrows, the spear, the life jacket, the night line, the cards, the game, and the small things. The Unity game's own
// where it has them (Pack/Shapes*.cs: rod, paddle, log, pole, cord, litter), else made to sit beside them.
//
//   addGear(shape, H)              puts them in clay-shapes.js's table (o.picture: for the icon, long thin things thicker)
//   clayWood(kind, v, len)      →  a loose piece on the ground: 'branch' | 'log' | 'pole', variant 0..2, len metres
//   logInto(c, len, r, ...)        a round or a split length along y in a Clay, for the woodpile
//   clayRod(look, { fat, long }) → a rod, the butt at y 0, the reel toward +x
//   clayPaddle(look, bend)      →  a paddle for its icon (in the hand it is gear.js's)
//   clayMapCase()               →  the map case, standing
//   clayGrate(), clayStringer() →  for their icons
import { TILE } from './prop-kit.js';
import { Clay, P, hex, mix, dark, pale, hash, way, hoop, ring } from './clay.js';

const PI = Math.PI, { PLAIN, WOOD, BARK, CANVAS, ROPE } = TILE;
const RAW = hex(0xdcb886), PEELED = hex(0xe6cc98), CORD = hex(0xdccba0), RED = hex(0xc8452e), IRON = hex(0x5a5d66), STEEL = hex(0xb9c0c4), BLACK = hex(0x35363f), WHITE = hex(0xf4f0e2), CREAM = hex(0xefe3c4);
const PINE = hex(0x7a5a42), BIRCH = hex(0xdcd5c6), GREY = hex(0x958a7c);

// --- wood ---------------------------------------------------------------------------------------------------------------
// a length of wood along y from 0, where at() says: round, its bark in plates and rings on its ends, or split, a pale wedge
export function logInto(c, len, r, bark, wood = RAW, { split = false, seed = 0 } = {}) {
  const birch = bark.r + bark.g + bark.b > 1.5, low = dark(bark, birch ? 0.1 : 0.2);
  if (split) {
    const a0 = seed * 1.7, arc = Array.from({ length: 6 }, (_, k) => { const a = a0 + (k / 5) * 1.9; return [Math.cos(a) * r * 1.25 - Math.cos(a0 + 0.95) * r * 0.62, Math.sin(a) * r * 1.25 - Math.sin(a0 + 0.95) * r * 0.62]; }), h = [-Math.cos(a0 + 0.95) * r * 0.62, -Math.sin(a0 + 0.95) * r * 0.62], at = (q, y) => P(q[0], y, q[1]);
    c.of(BARK); for (let k = 0; k < 5; k++) c.quad(at(arc[k], 0), at(arc[k + 1], 0), at(arc[k + 1], len), at(arc[k], len), k % 2 ? low : bark); c.close();
    c.of(TILE.SPLIT); for (const [p, q, col] of [[h, arc[0], wood], [arc[5], h, dark(wood, 0.08)]]) { c.quad(at(p, 0), at(q, 0), at(q, len), at(p, len), col); c.close({ facing: norm2(p, q, [(arc[2][0] + arc[3][0]) / 2, (arc[2][1] + arc[3][1]) / 2]) }); }
    c.of(PLAIN); for (const [y, up] of [[0, -1], [len, 1]]) { for (let k = 0; k < 5; k++) c.tri(at(h, y), at(arc[k], y), at(arc[k + 1], y), pale(wood, 0.12)); c.close({ facing: [0, up, 0] }); }
    return c;
  }
  c.of(BARK).loft((q, a) => (Math.floor(a * 5.1 + Math.sin(q * 2 + seed) * 0.4) % 3 === 0 ? low : bark), 24, 1, [0, r, r], [len * 0.35, r * 0.96, r * 0.98, 2, r * 0.05], [len * 0.7, r * 0.98, r * 0.95, 2, -r * 0.03], [len, r * 0.93, r * 0.93]);
  c.of(PLAIN); if (birch) for (let k = 0; k < 4; k++) { const y = len * (0.16 + 0.22 * k), a = seed * 2 + k * 1.9; c.patch(hex(0x4a423a), y * 3 / len, (y * 3) / len + 0.06, a, a + 1.1 + 0.4 * (k % 2)); }
  for (const [y, s, k] of [[0, -1, 1], [len, 1, 0.93]]) { const q = r * k, disc = (ro, h, col) => (s > 0 ? c.lathe(col, 24, ro, y, ro, y + h, 0, y + h) : c.lathe(col, 24, 0, y - h, ro, y - h, ro, y)); disc(q * 0.86, 0.1, wood); const was = c.same; c.same = true; disc(q * 0.56, 0.16, dark(wood, 0.24)); disc(q * 0.42, 0.22, wood); c.same = was; }
  return c;
}
// (a side of the wedge faces away from its bark's middle)
function norm2(p, q, m) { const n = [q[1] - p[1], 0, p[0] - q[0]]; return n[0] * (m[0] - p[0]) + n[2] * (m[1] - p[1]) > 0 ? [-n[0], 0, -n[2]] : n; }
function stick(c, len, r, bark, v = 0, { twigs = 2, bend = 0.02, taper = 0.45, tipR = 0 } = {}) {
  const at = (f) => P(Math.sin(f * 5 + v * 2) * len * bend, f * len, Math.sin(f * 3.3 + v) * len * bend * 0.5), R = (f) => (tipR ? r + (tipR - r) * f : r * (1 - taper * f));
  c.of(BARK).tube(bark, R, false, [0, 0.2, 0.4, 0.6, 0.8, 1].map(at), { sides: 7 });
  for (let k = 0; k < twigs; k++) { const f = 0.34 + 0.26 * k + 0.05 * v, b = at(f), s = k % 2 ? -1 : 1, l = Math.min(len * 0.16, r * (tipR || len > 140 ? 2.6 : 6)); c.tube(dark(bark, 0.12), (q) => R(f) * (0.6 - 0.25 * q), false, [b, P(b[0] + s * l * 0.8, b[1] + l * 0.8, b[2] + l * 0.12)], { sides: 5 }); }
  c.of(PLAIN).lathe(RAW, 14, 0, -r * 0.14, r * 0.8, -r * 0.1, r * 0.8, 0.02); return at;
}
export function clayWood(kind, v, len) {
  const c = new Clay(), L = len * 100;
  if (kind === 'log') logInto(c, L, 5.6 + v * 1.2, v === 2 ? BIRCH : v ? mix(PINE, GREY, 0.4) : PINE, RAW, { seed: v });
  else if (kind === 'pole') stick(c, L, 2.7 + v * 0.3, GREY, v, { bend: 0.004, taper: 0.38, twigs: 3 });
  else stick(c, L, 2.4 + v * 0.6, v === 1 ? BIRCH : mix(PINE, GREY, 0.35), v, { bend: 0.028 });
  return c.geometry({ frame: 'lie' }).geo;
}

// --- the rod, the paddle ----------------------------------------------------------------------------------------------------
export function clayRod(look, { fat = 1, long = 183, picture = false } = {}) {
  const c = new Clay(), f = fat, cork = hex(look.cork ?? 0xd9b483), reel = hex(look.reel ?? 0x7a8088), L = long, wrap = hex(look.thread ?? 0xc8452e);
  c.tube(pale(hex(look.blank), 0.12), (q) => (1.7 - 0.9 * q) * f, false, [P(0, 30), P(0, L * 0.3), P(0, L * 0.6), P(0, L)], { sides: 7 });
  const g = 0.45 + 0.55 * f; // (the grip and the reel keep a hand's size)
  c.lathe(cork, 18, 1.5 * g, 0, 1.9 * g, 0.8, 1.6 * g, 12, 1.7 * g, 13).lathe(BLACK, 18, 1.55 * g, 12, 1.55 * g, 21).lathe(cork, 18, 1.6 * g, 20, 1.8 * g, 24, 1.3 * g, 31, 1.0 * g, 33);
  c.box(reel, 3.2, 16.6, 0, 4, 1.4, 1.6, 0.4).box(reel, 5.8, 15.4, 0, 4.4, 6, 4, 1.2).at(5.8, 18.4, 0).lathe(STEEL, 24, 2.6, 0, 2.8, 0.5, 2, 0.9, 2, 3, 2.8, 3.4, 2.8, 4, 1.4, 4.5, 0, 4.6).at();
  c.tube(STEEL, 0.35, false, way(2, false, P(3.2, 18.6), P(2.6, 21.6, 1), P(5.8, 23.6, 2), P(8.8, 20.8, 1))).tube(IRON, 0.4, false, [P(5.8, 14.8, 1.8), P(8.4, 13, 3.4)]).ball(BLACK, 9.2, 12.2, 3.6, 1.2, 1.2, 1.2, 12);
  [0.36, 0.52, 0.66, 0.78, 0.88].forEach((q, k) => { const r = (2.6 - 0.3 * k) * (0.5 + 0.5 * f), b = (1.7 - 0.9 * q) * f; c.tube(IRON, 0.4 * (0.4 + 0.6 * f), true, hoop(r * 0.8 + b, L * q, 0, r * 0.8, r, 10), { sides: 4 }).lathe(wrap, 12, b * 1.18, L * q - 1.7, b * 1.18, L * q + 1.7); });
  c.tube(IRON, 0.25, true, hoop(0.2, L + 0.6, 0, 0.7, 0.8, 8));
  return c.geometry({ centre: false, parts: picture }).geo;
}
export function clayPaddle(look, bend = false) {
  const c = new Clay(), t = hex(look.blade), s = hex(look.shaft), w = bend ? 9.6 : 8.8, top = 52;
  c.of(WOOD).tube(s, 1.6, false, [P(0, 50), P(0, 100), P(0, 141)], { sides: 8 }).of(PLAIN).loft(hex(look.grip), 26, 2, [138, 1.5, 1.5], [143, 2, 1.6], [147, 4.4, 1.7, 2.4], [149.4, 4.2, 1.6, 2.4], [150.4, 2, 0.8]);
  c.at(0, 52, 0, 0, 0, bend ? -5.5 : 0); c.of(WOOD).loft((q) => (q < 1.55 ? hex(look.tip) : t), 36, 2, [-top, w * 0.3, 0.5], [-top + 3, w * 0.78, 0.9], [-top + (bend ? 8 : 16), w, 1.2], [-top * 0.5, w * 0.86, 1.3], [-top * 0.2, w * 0.44, 1.4], [0, 1.6, 1.6], [3, 1.6, 1.6]);
  c.of(PLAIN).tube(hex(look.spine ?? look.shaft), 0.6, false, [P(0, -4, 1.5), P(0, -top * 0.55, 1.4), P(0, -top + 14, 1.2)]).lathe(hex(look.band ?? look.tip), 16, 1.9, -1.4, 1.9, 1.6);
  return c.at().geometry({ centre: false, parts: true }).geo;
}

// --- the map case: a clear sleeve, the map in it, its top rolled down and buckled -----------------------------------------------
export function clayMapCase({ picture = false } = {}) {
  const c = new Clay(), v = hex(0xa9c6cf);
  c.box(v, 0, 17.6, 0, 22, 35, 2.2, 0.7); for (const s of [1, -1]) { c.at(0, 0, 0, 0, s > 0 ? 0 : 180).box(hex(0xe6d9b4), 0, 17.4, 1.05, 18.4, 30.6, 0.3, 0.05); c.cut(hex(0x79adb6), 0.12, 1.26, -6.6, 22, -3, 28.6, 3.4, 27, 7.4, 22, 4, 17, -1.6, 18.4); c.cut(hex(0x79adb6), 0.12, 1.26, -5, 6, -1.4, 9.4, 3, 6.6, 0.4, 3.6); c.tube(RED, 0.4, false, way(2, false, P(-7.6, 12.6, 1.3), P(-2, 14.6, 1.3), P(2.4, 11.8, 1.3), P(7.4, 14, 1.3)), { sides: 4 }); }
  c.at(0, 36.6, 0, 0, 0, 90).loft(hex(0x4f6f7c), 20, 1, [-11.6, 1.9], [11.6, 1.9]).at(); for (const s of [-1, 1]) c.box(BLACK, s * 11.8, 36.4, 0, 1.6, 3.4, 3, 0.5);
  c.tube(CORD, 0.55, false, way(2, false, P(-9, 38), P(-5, 41), P(0, 42), P(5, 41), P(9, 38)));
  return c.geometry({ centre: false, parts: picture }).geo;
}
export function clayGrate() {
  const c = new Clay(), i = hex(0x4c4a54), rust = hex(0x7a4c38);
  for (const z of [-26, 26]) c.box(i, 0, 38, z, 78, 5, 5, 0.4); for (const x of [-37, 37]) c.box(i, x, 38, 0, 5, 5, 52, 0.4); for (let k = 1; k <= 6; k++) c.box(i, -37 + (74 * k) / 7, 39, 0, 3.4, 3.2, 52, 0.3); for (const x of [-37, 37]) for (const z of [-26, 26]) c.box(rust, x, 18, z, 5, 36, 5, 0.4);
  return c.geometry({ centre: false, parts: true }).geo;
}
export function clayStringer() {
  const c = new Clay(); c.tube(hex(0xe0b23a), 0.7, false, way(3, false, P(-6, 40), P(-2, 44), P(3, 40), P(0, 33), P(0, 20), P(0, 0)), { sides: 6 }).lathe(RED, 14, 0, -3, 1.3, -2.4, 1.3, 1, 0.4, 1.6);
  for (let k = 0; k < 5; k++) { const y = 4 + k * 6.4, s = k % 2 ? -1 : 1; c.lathe(IRON, 12, 1.2, y - 0.7, 1.2, y + 0.7).tube(STEEL, 0.5, true, way(2, true, P(s * 1, y), P(s * 6, y + 1.4), P(s * 8, y - 2.6), P(s * 5, y - 5.4), P(s * 2.4, y - 3)), { sides: 5 }); }
  return c.geometry({ centre: false, parts: true }).geo;
}

// --- game: what hangs from your fist by its feet (made feet up: +y the hind feet, the head down) ----------------------------------
const FUR = {
  squirrel: { l: 22, r: 4, tail: [17, 3.4, 1], ear: 1.6 }, chipmunk: { l: 16, r: 3.2, tail: [10, 1.4, 1], ear: 1.2, stripe: 0x3a2a20 }, hare: { l: 34, r: 6.4, tail: [4, 2.4, 0], ear: 8, legs: 1.5 }, fox: { l: 50, r: 7, tail: [32, 5, 2], ear: 4.4, sock: 0x2a2320 },
  otter: { l: 58, r: 7, tail: [30, 3, 0], ear: 1.4 }, mink: { l: 32, r: 3.6, tail: [15, 2, 0], ear: 1.2 }, marten: { l: 38, r: 4.6, tail: [18, 3, 0], ear: 2.4, bib: 0xe0a050 }, bat: { l: 8, r: 2.2, wing: 1, ear: 1.8 },
};
const FOWL = {
  jay: { cap: 0xe6e8ea, bill: 1.8 }, grouse: { bill: 1.6, fan: 0x3a2f26 }, heron: { bill: 9, neck: 15, legs: 16, cap: 0x2a2f3a, billC: 0xd8b04a }, duck: { cap: 0x2f6a4a, bill: 3.6, neck: 5, billC: 0xd8b04a, ring: 1 }, loon: { cap: 0x15181c, bill: 5, neck: 6, ring: 1, belly: 1 },
  gull: { cap: 0xf2f2ee, bill: 3.4, billC: 0xe0b83a, belly: 1 }, eagle: { cap: 0xf4f0e6, bill: 3.8, billC: 0xe8b43a, fan: 0xf4f0e6 }, raven: { bill: 4.4 }, merganser: { cap: 0x2a4a3e, bill: 4.6, neck: 5, billC: 0xc8452e, belly: 1 }, mergling: { cap: 0x9a5a34, bill: 3, billC: 0xb8604a },
  woodpecker: { cap: 0xc8322a, bill: 3.4, belly: 1 }, chickadee: { cap: 0x1c1d20, bill: 1, belly: 1 }, warbler: { cap: 0x3a3a2a, bill: 1.2 }, owl: { bill: 1.4, big: 1, fan: 0x4a3a2c }, osprey: { cap: 0xf0ece0, bill: 3, belly: 1 }, swallow: { bill: 1, belly: 1, cap: 0x1f3f6a },
};
function game(c, o, t) {
  const kind = String(o.id || '').slice(5), low = pale(t, 0.5), dk = dark(t, 0.28);
  if (kind === 'frog' || kind === 'turtle') {
    const tt = kind === 'turtle';
    for (const s of [-1, 1]) { c.tube(t, (f) => 1.7 - 0.7 * f, false, way(2, false, P(s * 3, 5), P(s * 8, tt ? 8 : 4), P(s * (tt ? 9 : 5), tt ? 13 : 13), P(s * (tt ? 11 : 7), tt ? 15 : 21))).tube(t, (f) => 1.2 - 0.4 * f, false, way(2, false, P(s * 3, -5), P(s * 8, -8), P(s * (tt ? 11 : 7), -13))); }
    c.loft(tt ? pale(t, 0.25) : t, 24, 2, [-15, 1.4, 1.2], [-12.6, tt ? 2.4 : 4.2, 2], [-9, tt ? 2 : 5, 2.4], [-5, 5, 2.6], [0, 5.4, 3], [6, 3.4, 2.4], [9, 0.6, 0.5]);
    if (tt) { c.loft(t, 24, 2, [-9, 2, 1], [-7, 7, 3], [0, 9.4, 5.4], [7, 7, 3], [9, 2, 1]); for (let k = 0; k < 6; k++) { const a = k * 1.047; c.at(Math.cos(a) * 4.8, Math.sin(a) * 4.4, 4.6, Math.sin(a) * -34, Math.cos(a) * 34).ball(k % 2 ? pale(t, 0.2) : hex(0xb08a3a), 0, 0, 0, 2.1, 2.1, 0.5, 10).at(); } }
    for (const s of [-1, 1]) c.ball(tt ? BLACK : hex(0xd8c04a), s * (tt ? 1.7 : 2.8), -13, 1.8, tt ? 0.5 : 1.2, 0, 0, 10); return;
  }
  const w = FOWL[kind];
  if (w) {
    const n = w.neck || 2.4, hy = -13 - n, cap = w.cap != null ? hex(w.cap) : t, bill = hex(w.billC ?? 0x3a3a3e), hr = w.big ? 4.6 : 3;
    for (const s of [-1, 1]) { c.tube(hex(0xb88a4a), 0.5, false, [P(s * 1.6, 8, 1), P(s * 1.2, 13 + (w.legs || 0) * 0.5, 1), P(s * 0.6, 17 + (w.legs || 0), 0.6)], { sides: 5 }); c.cut(dk, 1.4, 0, s * 4, 7, s * 9.4, 2, s * 13, -8, s * 11, -14, s * 7.6, -9, s * 5, -7); c.cut(t, 1.8, 0.5, s * 3.6, 7, s * 8, 3, s * 10, -5, s * 6.4, -6.4, s * 3, -4); }
    c.cut(hex(w.fan ?? 0).getHex() ? hex(w.fan) : dk, 1, -0.8, -2, 7, -5, 15, 0, 17, 5, 15, 2, 7);
    c.loft((q, a) => (w.belly && Math.sin(a) > 0.35 ? hex(0xf0ece0) : Math.sin(a) > 0.6 ? pale(t, 0.22) : t), 24, 2, [-13, 2.2, 2], [-9, 4.6, 4], [-2, 6.2, 5.4], [5, 4.4, 3.8], [10, 1.6, 1.2]).loft(t, 16, 2, [hy, 1.9, 1.8], [-13, 2.2, 2], [-10, 2.8, 2.6]); if (w.ring) c.lathe(hex(0xf0ece0), 14, 2.3, -14, 2.4, -13.4, 2.4, -12.6, 2.2, -12);
    c.ball(cap, 0, hy - 1.4, 0, hr, hr * 1.1, hr, 16).at(0, hy - 1.4 - hr * 0.9, 0.3, 180).lathe(bill, 12, 1.2, 0, 0.8, w.bill * 0.55, 0, w.bill + 1).at(); for (const s of [-1, 1]) c.ball(BLACK, s * hr * 0.62, hy - 1.8, hr * 0.74, 0.55, 0, 0, 8); return;
  }
  const f = FUR[kind] || FUR.hare, L = f.l, r = f.r, sock = f.sock ? hex(f.sock) : dk;
  for (const s of [-1, 1]) { c.tube(t, (q) => r * (0.4 - 0.14 * q), false, way(2, false, P(s * r * 0.5, L * 0.36), P(s * r * 0.8, L * 0.5), P(s * r * 0.35, L * (0.5 + 0.2 * (f.legs || 1))))).ball(sock, s * r * 0.35, L * (0.5 + 0.2 * (f.legs || 1)), 0.2, r * 0.3, r * 0.42, r * 0.34, 10).tube(sock, (q) => r * (0.26 - 0.08 * q), false, [P(s * r * 0.6, -L * 0.26, r * 0.3), P(s * r * 0.9, -L * 0.42, r * 0.5), P(s * r * 0.8, -L * 0.58, r * 0.6)]); }
  if (f.wing) for (const s of [-1, 1]) c.cut(dk, 0.3, -0.4, s * 1, 3, s * 6, 5, s * 10, 1, s * 8, -3, s * 6, -1.4, s * 4, -4, s * 1, -3);
  if (f.tail) { const [tl, tr, tip] = f.tail; c.tube(f.stripe ? dk : t, (q) => tr * (0.45 + 0.7 * Math.sin(PI * Math.min(1, q * 0.8 + 0.12))), false, way(3, false, P(0, L * 0.42, -r * 0.4), P(r * 0.9, L * 0.42 + tl * 0.18, -r * 0.7), P(r * 1.5, L * 0.42 - tl * 0.3, -r * 0.5), P(r * 1.5, L * 0.42 - tl * 0.8, 0)), { sides: 8 }); if (tip === 2) c.ball(WHITE, r * 1.5, L * 0.42 - tl * 0.86, 0, tr * 0.7, tr * 0.9, tr * 0.7, 12); }
  c.loft((q, a) => (f.stripe && Math.abs(Math.sin(a * 2)) < 0.3 ? hex(f.stripe) : Math.sin(a) > 0.55 ? low : t), 24, 2, [-L * 0.4, r * 0.55, r * 0.5], [-L * 0.28, r * 0.85, r * 0.8], [0, r * 0.86, r * 0.82], [L * 0.28, r, r * 0.9], [L * 0.44, r * 0.6, r * 0.5], [L * 0.48, 0.3, 0.3]);
  const hy = -L * 0.4 - r * 0.5; if (f.bib) c.ball(hex(f.bib), 0, -L * 0.36, r * 0.42, r * 0.5, r * 0.6, r * 0.3, 12);
  c.loft(t, 20, 2, [hy - r * 1.05, r * 0.2, r * 0.2], [hy - r * 0.6, r * 0.42, r * 0.4], [hy, r * 0.74, r * 0.7], [hy + r * 0.5, r * 0.62, r * 0.6], [hy + r * 0.8, r * 0.3, r * 0.3]).ball(BLACK, 0, hy - r * 1.05, 0.1, r * 0.15, 0, 0, 8);
  for (const s of [-1, 1]) { c.ball(BLACK, s * r * 0.42, hy - r * 0.2, r * 0.56, r * 0.12, 0, 0, 8).at(s * r * 0.5, hy + r * 0.3, 0, 0, 0, s * -28).loft(dk, 14, 1, [0, r * 0.24, r * 0.12], [f.ear * 0.5, r * 0.3, r * 0.12], [f.ear, 0.1, 0.1]).at(); }
}

// --- the table ----------------------------------------------------------------------------------------------------------------
export function addGear(shape, H) {
  shape('branch', 'lie', 0, (c, o) => { const p = o.picture; stick(c, p ? 66 : 110, p ? 4.2 : 2.6, mix(PINE, GREY, 0.35), 0, { bend: p ? 0.05 : 0.03 }); c.grip = P(0, 30, 0); });
  shape('log', 'lie', 0, (c, o) => { logInto(c, o.picture ? 40 : 48, 6, PINE, RAW); c.of(BARK).at(3.6, 24, 4.2, 60, 40).lathe(dark(PINE, 0.1), 14, 1.5, -1, 1.2, 2.4).of(PLAIN).lathe(RAW, 14, 1.1, 2.4, 0, 2.5).at(); });
  shape('pole', 'lie', 0, (c, o) => { const p = o.picture; stick(c, p ? 150 : 210, p ? 4.8 : 3, GREY, 0, { bend: 0.005, taper: 0.38, twigs: 3 }); c.grip = P(0, 45, 0); });
  shape('firewood', 'stand', 0, (c) => { // (an armful: six lengths, some split, a turn of cord)
    const at = [[-9.6, 4.6, 0, 1], [0, 4.6, 1, 0], [9.4, 4.6, 2, 1], [-4.8, 12.2, 3, 0], [4.8, 12.2, 4, 1], [0.2, 19.4, 5, 1]];
    for (const [z, y, k, s] of at) { const l = 42 + 4 * hash(k, 2); c.at(-l / 2 + 2 * hash(k) - 1, y, z, 0, 0, -90); logInto(c, l, 4.5, k === 1 ? BIRCH : k === 3 ? PINE : mix(PINE, GREY, 0.3), k % 2 ? RAW : pale(RAW, 0.15), { split: !!s, seed: k }); } c.at();
  });
  shape('stone', 'stand', 0.11, (c) => { const t = hex(0x8b8c90); c.loft((q, a) => (Math.abs(q - 1.7 - 0.5 * Math.sin(a)) < 0.3 ? hex(0xc9c6bc) : q > 2 ? pale(t, 0.16) : t), 24, 1, [0, 3.2, 2.4], [0.7, 5, 3.9, 2.3], [1.7, 5.5, 4.3, 2.3, 0.1], [2.6, 4.7, 3.6, 2.3, 0.2], [3.2, 2.6, 2, 2, 0.3]); });
  const spear = (c, L, r, sharp = 14) => { stick(c, L - sharp, r, mix(PINE, GREY, 0.3), 1, { bend: 0.006, taper: 0.12, twigs: 1 }); const x = Math.sin(7) * (L - sharp) * 0.006, z = Math.sin(4.3) * (L - sharp) * 0.003; c.crease = 20; c.of(WOOD).at(x, L - sharp, z).lathe(PEELED, 14, r * 0.92, -5, r * 0.96, 0, r * 0.62, sharp * 0.5, 0, sharp).at().of(PLAIN); c.crease = 42; };
  shape('spear', 'lie', 0, (c, o) => { const p = o.picture; spear(c, p ? 88 : 126, p ? 3.4 : 1.9, p ? 22 : 18); c.grip = P(0, 50, 0); });
  shape('doughstick', 'lie', 0, (c, o, t) => { // (the dough wound on the pointed end; baked, its high side is darker)
    const p = o.picture, L = p ? 74 : 124, y0 = p ? 32 : 88, n = p ? 32 : 28, r = p ? 3.6 : 2.4, burnt = t.r + t.g + t.b < 0.3, raw = t.r + t.g + t.b > 1.8; stick(c, L, p ? 2.4 : 1.8, mix(PINE, GREY, 0.3), 1, { bend: 0.004, taper: 0.3, twigs: 0 });
    for (let k = 0; k < 6; k++) { const y = y0 + (n * (k + 0.5)) / 6, q = r * (k === 0 || k === 5 ? 0.86 : 1.06); c.at(0, y, 0, 0, 0, 14).lathe(burnt ? (k % 2 ? t : pale(t, 0.12)) : t, 20, q * 0.7, -n / 11, q * 1.2, -n / 20, q * 1.24, n / 24, q * 0.7, n / 11); if (!raw && !burnt) c.ball(dark(t, 0.4), q * 0.4, 0.2, q * 1.1, q * 0.5, n / 24, q * 0.2, 10); c.at(); }
    c.grip = P(0, 50, 0);
  });
  shape('arrow', 'lie', 0, (c, o) => {
    const own = o.id === 'arrow:stick', L = own ? 64 : 74, p = o.picture, f = p ? 2.8 : 1, w = p ? 1.7 : 1, r = own ? 0.55 : 0.46;
    c.of(own ? BARK : WOOD).tube(own ? hex(0x8a745c) : hex(0xd9a96a), r * f, false, [P(0, 0), P(own ? 0.4 : 0, L * 0.5), P(0, L - 5)], { sides: 6 }).of(PLAIN); c.lathe(own ? CORD : RED, 12, r * f * 1.2, 11.5, r * f * 1.2, own ? 13 : 14);
    for (let k = 0; k < 3; k++) c.at(0, 0, 0, 0, k * 120 + 90).slab(own ? (k ? hex(0x9a8f82) : hex(0x7a7064)) : k ? hex(0xf0e9d6) : hex(0xe0642a), 0.14 * f, 0, 0.3, 1.6, 2.1 * w, 2.4, 2.0 * w, 6, 0.3, 11).at(); // (one feather orange, to find it by)
    if (own) c.of(WOOD).lathe(PEELED, 12, r * f, L - 8, r * f, L - 5, 0, L + (p ? 3 : 0)).of(PLAIN); else c.lathe(IRON, 12, r * f * 1.15, L - 7, r * f * 1.1, L - 4, 0, L - 0.5).slab(STEEL, 0.16 * f, 0, 0, L + (p ? 4 : 0.4), -1.5 * w, L - 4, 0, L - 3, 1.5 * w, L - 4);
    c.grip = P(0, L * 0.52, 0);
  });
  shape('cord', 'flat', 0.13, (c) => { const t = hex(0xc8603a); c.of(ROPE); for (let k = 0; k < 5; k++) c.at(0, 8, (k - 2) * 1.2).tube(k % 2 ? dark(t, 0.16) : t, 0.85, true, hoop(0, 0, 0, 3.6 + 0.3 * (k % 3), 7.6 - 0.3 * (k % 2), 14), { sides: 5 }); c.at(); for (let k = 0; k < 4; k++) c.tube(pale(t, 0.2), 0.8, true, ring(0, 6 + k * 1.4, 0, 5, 4, 10), { sides: 5 }); c.tube(t, 0.8, false, way(2, false, P(2, 14.6, 1), P(5.4, 15.4, 1.4), P(7, 11.6, 1.6)), { sides: 5 }); });
  shape('hide', 'lie', 0.36, (c) => { // (rolled fur out, the pale skin in the turns, two ties)
    const t = hex(0x9a6e46), skin = hex(0xe0c8a0), h = 30; c.of(CANVAS).loft((q, a) => (Math.floor(a * 3.2 + Math.sin(q * 5)) % 4 === 0 ? dark(t, 0.16) : t), 24, 2, [0, 6.2, 5.8], [h * 0.3, 6.8, 6.2], [h * 0.7, 6.6, 6.2], [h, 6.1, 5.7]).slab(pale(t, 0.12), 1.2, 6, -4.6, 1, 3.4, 0.4, 5, 8, 3.6, 15, 5.2, 22, 3.6, h - 0.6, -4.6, h - 1).of(PLAIN);
    for (const s of [0, 1]) { const y = s ? h : 0; [[5.2, skin], [4.2, t], [3.4, skin], [2.2, t], [1.4, skin]].forEach(([r, col], k) => { const e = 0.12 * (k + 1); if (s) c.lathe(col, 24, r, y, r, y + e, 0, y + e); else c.lathe(col, 24, 0, y - e, r, y - e, r, y); }); }
    for (const y of [8, 22]) c.tube(H.cord, 0.55, true, ring(0, y, 0.3, 6.9, 7, 14), { sides: 5 }).tube(H.cord, 0.45, false, way(2, false, P(0, y, 7), P(2.6, y + 1.6, 7.8), P(2.8, y - 1, 7.9), P(0, y, 7.4), P(-2.4, y - 3.4, 7.2)), { sides: 4 });
  });
  shape('feather', 'lie', 0.2, (c) => {
    const t = hex(0x8f8478), L = 20; c.cut(t, 0.16, 0, 0, 4, -2, 6, -2.6, 11, -2, 16, 0, L, 1.6, 17, 2, 11, 1.4, 6); for (const [a, b] of [[7, 9], [11.2, 13.2], [15.2, 16.8]]) c.slab(dark(t, 0.38), 0.24, 0, -2.3, a - 0.6, 0, a + 0.7, 1.7, a - 0.1, 1.7, b - 0.1, 0, b + 0.7, -2.3, b - 0.6); c.slab(WHITE, 0.26, 0, -0.9, 18, 0, L - 0.2, 0.8, 18.2, 0, 18.7);
    c.tube(CREAM, (f) => 0.42 - 0.28 * f, false, way(2, false, P(0.7, 0, 0.1), P(0.1, 6, 0.1), P(0, 12, 0.1), P(0, 18.6, 0.1)), { sides: 5 });
  });
  shape('harmonica', 'stand', 0.106, (c) => { c.of(WOOD, 'x').box(hex(0x8a4a2c), 0, 1.5, 0, 10.2, 1.3, 2.9, 0.15).of(PLAIN); for (const [y, s] of [[2.6, 1], [0.45, -1]]) c.box(STEEL, 0, y, -0.1, 10.6, 0.9, 2.7, 0.4).box(pale(STEEL, 0.4), 0, y + s * 0.45, -0.1, 6.4, 0.2, 1.3, 0.05); for (let k = 0; k < 8; k++) c.box(BLACK, -4.2 + k * 1.2, 1.5, 1.42, 0.7, 0.75, 0.16, 0.04); });
  shape('game', 'lie', 0, (c, o, t) => { const m = new Clay(); m.crease = 60; game(m, o, t); const y = m.p.filter((_, i) => i % 3 === 1), a = y.reduce((q, v) => Math.min(q, v), 1e9), b = y.reduce((q, v) => Math.max(q, v), -1e9); for (const k of ['p', 'n', 'c', 'uv', 't', 'k']) c[k] = m[k]; c.long = Math.min(0.62, Math.max(0.2, (b - a) / 100)); });
  shape('trashbag', 'stand', 0.24, (c) => { // (what campers left: a can and a scrap of foil in the mouth of a tied-back bag)
    const t = hex(0x4c5a50); c.loft((q, a) => (Math.floor(a * 2.4 + q) % 3 === 0 ? dark(t, 0.2) : t), 24, 2, [0, 6, 5], [2, 8.6, 7.4], [8, 9, 7.6], [13, 6.8, 5.8], [15.4, 5.2, 4.6], [18, 7.2, 6.2]).lathe(dark(t, 0.55), 20, 5.6, 17.6, 0, 17.7).tube(RED, 0.6, true, ring(0, 15.2, 0, 5.5, 4.9, 12), { sides: 5 });
    c.at(-2.2, 17.6, 0.6, 14, 0, 16).lathe(STEEL, 20, 2.3, -2, 2.7, -1.4, 2.7, -0.6).lathe(RED, 20, 2.7, -0.6, 2.7, 3.8).lathe(STEEL, 20, 2.7, 3.8, 2.3, 4.8, 2.1, 4.6, 0, 4.5); c.crease = 20; c.at(3.4, 18.6, 0.6, 20, 30, 12).loft(hex(0xd7dadb), 14, 1, [-2.4, 1.6, 1.4], [-1, 2.9, 2.6], [1, 2.5, 3], [2.6, 1.2, 1.4]).at(); c.crease = 42;
  });
  shape('hammock', 'lie', 0.4, (c) => { // (rolled up in its stripes, a ring and its rope at each end)
    const S = [0xb8503a, 0xe8d9b4, 0x2f6f7a, 0xe8d9b4].map((h) => hex(h)); c.of(CANVAS).loft((q) => S[Math.floor(q * 1.5) % 4], 24, 2, [4, 2.2, 2], [6, 5, 4.4], [10, 6.4, 5.6], [15, 6.7, 5.9], [20, 6.8, 6], [25, 6.7, 5.9], [30, 6.4, 5.6], [34, 5, 4.4], [36, 2.2, 2]);
    c.of(ROPE); for (const y of [13.4, 26.6]) c.tube(H.cord, 0.65, true, ring(0, y, 0, 7, 6.3, 14), { sides: 5 }); for (const s of [-1, 1]) { const y = 20 + s * 16; c.lathe(H.cord, 14, 2.5, y - 0.9, 2.5, y + 0.9).of(PLAIN).tube(H.steel, 0.5, true, hoop(0, 20 + s * 20, 0, 2.4, 2.4, 10), { sides: 5 }).of(ROPE); } c.of(PLAIN);
  });
  shape('nightline', 'lie', 0.17, (c) => { // (line on a wooden winder, a red and white float, a hook)
    c.of(WOOD).cut(H.wood, 1.2, 0, -4.4, 0, -3, 2.6, -3, 11.4, -4.4, 14, -2.4, 14.2, 0, 12.4, 2.4, 14.2, 4.4, 14, 3, 11.4, 3, 2.6, 4.4, 0, 2.4, -0.2, 0, 1.6, -2.4, -0.2).of(ROPE); for (let k = 0; k < 6; k++) c.box(k % 2 ? hex(0x5f8f7a) : hex(0x7ab09a), 0, 3.9 + k * 1.24, 0, 7.4, 1.25, 2.6 + (k % 2) * 0.3, 0.45); c.of(PLAIN);
    c.tube(hex(0x7ab09a), 0.28, false, way(2, false, P(3.4, 9.4, 1.2), P(6.6, 11.6, 1), P(7.6, 8.4, 0.6))).ball(WHITE, 7.6, 4.8, 0.4, 2.7, 2.7, 2.7, 16).at(7.6, 4.8, 0.4).lathe(RED, 20, 2.78, 0, 2.4, 1.4, 1.3, 2.4, 0, 2.8).lathe(BLACK, 8, 0.35, 2.6, 0.35, 4.4).at();
    c.tube(H.hook, 0.36, false, way(2, false, P(7.6, 2.2, 0.4), P(7.6, -1.6, 0.4), P(6.6, -3.4, 0.4), P(5, -3, 0.4), P(4.7, -1.4, 0.4)), { sides: 5 });
  });
  shape('cards', 'flat', 0.13, (c) => { // (three cards fanned before their box)
    c.at(-1, 0, -1.4, 0, 0, 8).box(hex(0x2f5f8a), 0, 5, 0, 7, 10.4, 1.8, 0.3).box(CREAM, 0, 5, 0.95, 4.6, 7.4, 0.16, 0.05).at(); const card = (x, y, a, z, col) => { c.at(x, y, z, 0, 0, a).box(WHITE, 0, 4.4, 0, 6.2, 8.8, 0.3, 0.1); if (col) { const s = col === RED; if (s) c.slab(col, 0.12, 0.2, 0, 7, -1.7, 4.4, 0, 1.8, 1.7, 4.4); else { c.cut(col, 0.12, 0.2, 0, 7, -1.9, 4, -1, 2.8, 0, 3.4, 1, 2.8, 1.9, 4); c.slab(col, 0.12, 0.2, -0.8, 1.8, 0.8, 1.8, 0, 3.8); } } c.at(); };
    card(1.4, -1.4, 14, 0.2); card(2.4, -1.6, -6, 0.6, BLACK); card(3.6, -1, -26, 1, RED);
  });
  shape('pfd', 'lie', 0.5, (c) => { // (the outfitter's: orange foam in two fronts, a zip, three straps)
    const t = hex(0xe0702c), dk = dark(t, 0.22); c.of(CANVAS).cut(dark(t, 0.4), 3, -3, -17, 1, -18, 16, -13, 26, -14, 40, -8, 45, 0, 41, 8, 45, 14, 40, 13, 26, 18, 16, 17, 1, 0, 0);
    for (const s of [-1, 1]) { c.cut(t, 6, 1, s * 1, 0.6, s * 1, 24, s * 4.4, 32, s * 7, 44, s * 13.4, 42, s * 12, 30, s * 13, 24, s * 17.6, 18, s * 18, 2, s * 10, 0); c.box(dk, s * 9.4, 26.6, 4.1, 7, 1, 0.5, 0.1).box(dk, s * 9.6, 6, 4.2, 11, 8, 1.4, 0.6).box(pale(t, 0.75), s * 9.6, 36, 4.1, 5.6, 2, 0.6, 0.2); }
    c.of(PLAIN).box(BLACK, 0, 12.4, 3.6, 1.5, 24, 1.2, 0.3); for (const y of [13, 20]) { for (const s of [-1, 1]) c.box(H.web, s * 10.2, y, 4.3, 15.4, 2.2, 0.8, 0.2); c.box(BLACK, 0, y, 4.8, 5.4, 3.4, 1.6, 0.5); }
  });
}
