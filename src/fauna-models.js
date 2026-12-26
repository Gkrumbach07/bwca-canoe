import { Shape, V3, col, smooth } from './fauna-kit.js';
import { mulberry32 } from './rng.js';
import { fishTris } from './catch-models.js';

// The animals as simple strong shapes (docs/look.md: "a smooth sphere grounded by soft occlusion"), a few
// hundred triangles each, built once at startup from lofted rings with the occlusion baked in. Every model
// faces +x with +y up; the parts that move (a head, a wing, a leg, a tail) are separate geometries with their
// pivot at the origin, so the animal is drawn as a handful of instanced parts (fauna-kit.js Parts).
//
// Sizes are life size: a common loon about 0.85 m bill to tail, a beaver a metre with its tail, a bull moose
// 1.9 m at the shoulder, a bald eagle 2 m across the wings, a herring gull 1.4 m, a raven 1.2 m.

const X = V3(1, 0, 0), Y = V3(0, 1, 0), Z = V3(0, 0, 1);
const SIDE = V3(0, 0, -1); // for a loft along +x: the ring's angle pi/2 is up, 0 is -z, pi is +z

// rings along +x from a table of [x, y, half width, half height]; paint(th, p, row) -> [colour, kind, u, v]
export function body(s, rows, n, paint, opts = { capStart: true, capEnd: true }) {
  const rings = rows.map((r, i) => s.ring(V3(r[0], r[1], r[4] || 0), X, SIDE, n, r[2], r[3], (th, p) => paint(th, p, i, r)));
  return s.loft(rings, opts);
}

// A wing reaching out along +z from the shoulder at the origin: rows [z, leading edge x, chord, thickness],
// `top` above and `under` below, `tipTop` and `tipUnder` their colours past `tipFrom`; `fingers` primaries splayed past the
// last row (an eagle's or a raven's), else the wing closes to `tip`.
function wing(rows, { top, under, tipTop = null, tipUnder = null, tipFrom = Infinity, fingers = 0, fingerLen = 0.2, fingerW = 0.03, tip = null, n = 6 }) {
  const s = new Shape();
  const paint = (th, p) => {
    const up = Math.sin(th) >= 0, far = p.z > tipFrom, c = (up ? (far && tipTop) || top : (far && tipUnder) || under).clone();
    return [c];
  };
  const rings = rows.map(([z, lead, chord, thick]) => s.ring(V3(lead - chord / 2, 0, z), Z, X, n, chord / 2, thick, paint));
  const last = rows[rows.length - 1];
  s.loft(rings, { capStart: true, tipEnd: fingers ? null : (tip || V3(last[1] - last[2] * 0.7, 0, last[0] + 0.08)), capEnd: !!fingers });
  for (let f = 0; f < fingers; f++) {
    // splayed across the trailing half of the hand, the front one longest
    const k = fingers === 1 ? 0.5 : f / (fingers - 1), z0 = last[0] - 0.02, x0 = last[1] - last[2] * (0.12 + 0.72 * k);
    const ang = -0.15 - k * 0.55, L = fingerLen * (1.05 - 0.35 * k), dx = Math.sin(ang) * L, dz = Math.cos(ang) * L;
    const pts = [[V3(x0, 0, z0), fingerW, last[3] * 0.8], [V3(x0 + dx * 0.55, 0, z0 + dz * 0.55), fingerW * 0.85, last[3] * 0.6]];
    s.tube(pts, Y, 4, paint, { capStart: true, tipEnd: V3(x0 + dx, 0, z0 + dz) });
  }
  return s;
}

export const done = (s, opts) => s.build(opts);

// The second game's figures (its Wildlife/Figures.cs and MooseFigure.cs) are masses drawn through a few sections:
// a section is { c: [x, y, z], rx (across), ry (up), and its colours: top, side, belly }. `flow` puts sections on a
// smooth line between the ones given; a colour begins at the section that has it.
const sec = (x, y, rx, ry, top, side = top, belly = side, z = 0) => ({ c: [x, y, z], rx, ry, top, side, belly });
const spline = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
function flow(sub, r) {
  const o = [];
  for (let k = 0; k + 1 < r.length; k++) {
    const q = [r[Math.max(0, k - 1)], r[k], r[k + 1], r[Math.min(r.length - 1, k + 2)]], at = (f, t) => spline(f(q[0]), f(q[1]), f(q[2]), f(q[3]), t);
    for (let i = 0; i < sub; i++) { const t = i / sub; o.push({ ...r[k], c: [0, 1, 2].map((a) => at((e) => e.c[a], t)), rx: Math.max(0.0015, at((e) => e.rx, t)), ry: Math.max(0.0015, at((e) => e.ry, t)) }); }
  }
  o.push(r[r.length - 1]);
  return o;
}
// The mass itself: rings square to its path (or, `level`, all to the line from its first to its last), the back's
// colour melting into the side's and that into the belly's. `flip` turns top and belly over (a left ear).
function mass(s, r, n, { sub = 2, side = SIDE, level = false, flip = false, from = [0, 0], capStart = true, capEnd = true } = {}) {
  const l = flow(sub, r), P = l.map((q) => V3(q.c[0] - from[0], q.c[1] - from[1], q.c[2])), line = P[P.length - 1].clone().sub(P[0]);
  return s.loft(l.map((q, i) => s.ring(P[i], level ? line : P[Math.min(i + 1, l.length - 1)].clone().sub(P[Math.max(i - 1, 0)]), side, n, q.rx, q.ry, (th) => {
    const up = Math.sin(th) * (flip ? -1 : 1);
    return [q.side.clone().lerp(up > 0 ? q.top : q.belly, smooth(0.38, 0.72, Math.abs(up)))];
  })), { capStart, capEnd });
}

// ---------------------------------------------------------------------------------------------------------
// The common loon in breeding plumage, the second game's: a smooth low hull, black above and white below with one
// clean edge that runs down the flank and up over the breast, the checks in rows on its back, the neck drawn up out
// of the shoulders in one line, the necklace's short strokes at its sides, the head round with a dagger of a bill and a
// red eye. The waterline is y = 0; the back stands 13 cm above it. The checks and the strokes are the plumage hook's
// (fauna-kit.js) rather than that game's little white squares, which would shimmer on a far bird.

const LOON_BLACK = col(0x1b1e24), LOON_WHITE = col(0xf4f1e8), BILL = col(0x2a2d35), EYE = col(0xc8452e);
// the hull from the tail to the breast: x, the middle's height, half width, half height, and how far down from the
// top the black comes, in degrees (past the waterline amidships, so clear water never shows a white hull)
const LOON = [[-0.45, 0.075, 0.004, 0.004, 92], [-0.41, 0.066, 0.03, 0.017, 96], [-0.34, 0.052, 0.078, 0.043, 106], [-0.24, 0.04, 0.129, 0.077, 116], [-0.12, 0.034, 0.154, 0.094, 121], [0, 0.034, 0.16, 0.1, 121],
  [0.1, 0.037, 0.157, 0.101, 118], [0.19, 0.042, 0.148, 0.101, 110], [0.27, 0.05, 0.128, 0.096, 101], [0.33, 0.06, 0.096, 0.078, 95], [0.37, 0.068, 0.054, 0.046, 91], [0.388, 0.072, 0.004, 0.004, 90]];

export function loonModels() {
  const b = new Shape(), rad = Math.PI / 180;
  // the hull in two skins that meet along the edge of the black; a: degrees from the top round to +z
  const rows = []; for (let k = 0; k + 1 < LOON.length; k++) for (let i = 0; i < 2; i++) { const q = [LOON[Math.max(0, k - 1)], LOON[k], LOON[k + 1], LOON[Math.min(LOON.length - 1, k + 2)]]; rows.push([0, 1, 2, 3, 4].map((a) => spline(q[0][a], q[1][a], q[2][a], q[3][a], i / 2))); } rows.push(LOON[LOON.length - 1]);
  const skin = (n, c, from, to, pat) => {
    const at = rows.map((r) => Array.from({ length: n + 1 }, (_, k) => { const a = from(r[4]) + (to(r[4]) - from(r[4])) * k / n, p = V3(r[0], r[1] + Math.cos(a * rad) * Math.max(0.003, r[3]), Math.sin(a * rad) * Math.max(0.003, r[2])); return b.vert(p, c, ...pat(r[0], a)); }));
    for (let i = 0; i + 1 < at.length; i++) for (let k = 0; k < n; k++) { const [p, q, r, s] = [at[i][k], at[i][k + 1], at[i + 1][k + 1], at[i + 1][k]]; b.tri(p, q, r); b.tri(p, r, s); }
  };
  skin(14, LOON_BLACK, (e) => -e, (e) => e, (x, a) => [3, (0.2 - x) / 0.05, (Math.abs(a) - 3.5) / 19]);
  skin(8, LOON_WHITE, (e) => e, (e) => 360 - e, () => [0]);
  // the head and neck: pivot at the neck's base (body x 0.27, on the waterline)
  const h = new Shape(), k = LOON_BLACK, base = [0.27, 0];
  mass(h, [sec(0.228, 0.02, 0.03, 0.03, k), sec(0.238, 0.04, 0.07, 0.062, k), sec(0.258, 0.078, 0.093, 0.079, k), sec(0.282, 0.118, 0.083, 0.074, k), sec(0.306, 0.158, 0.064, 0.062, k), sec(0.328, 0.198, 0.05, 0.053, k), sec(0.346, 0.236, 0.0435, 0.047, k), sec(0.364, 0.274, 0.041, 0.044, k), sec(0.376, 0.3, 0.03, 0.032, k)], 14, { from: base });
  mass(h, [sec(0.312, 0.292, 0.006, 0.006, k), sec(0.322, 0.293, 0.027, 0.029, k), sec(0.345, 0.297, 0.043, 0.046, k), sec(0.38, 0.3, 0.05, 0.0525, k), sec(0.415, 0.298, 0.0465, 0.049, k), sec(0.447, 0.291, 0.036, 0.039, k), sec(0.474, 0.284, 0.023, 0.027, k)], 14, { from: base });
  mass(h, [sec(0.47, 0.2835, 0.021, 0.0255, BILL), sec(0.49, 0.281, 0.0165, 0.021, BILL), sec(0.54, 0.277, 0.0125, 0.0165, BILL), sec(0.6, 0.271, 0.0085, 0.011, BILL), sec(0.645, 0.266, 0.005, 0.006, BILL), sec(0.668, 0.263, 0.001, 0.001, BILL)], 8, { from: base, sub: 1 });
  // the necklace: a band round each side of the neck, open at the throat and at the nape
  const c0 = V3(0.0465, 0.176, 0), c1 = V3(0.0645, 0.212, 0), up = c1.clone().sub(c0).normalize(), nape = V3(-up.y, up.x, 0);
  for (const sg of [1, -1]) {
    const at = [0, 1].map((v) => Array.from({ length: 9 }, (_, i) => { const a = (24.25 + 15.5 * i) * rad, r = (v ? 0.0495 : 0.0585) + 0.0045; return h.vert((v ? c1 : c0).clone().addScaledVector(Z, sg * Math.sin(a) * r).addScaledVector(nape, Math.cos(a) * r), k, 2, i, v); }));
    for (let i = 0; i < 8; i++) for (const t of [[at[0][i], at[0][i + 1], at[1][i + 1]], [at[0][i], at[1][i + 1], at[1][i]]]) h.tri(t[0], sg > 0 ? t[1] : t[2], sg > 0 ? t[2] : t[1]);
    h.bead(V3(0.157, 0.306, 0.0425 * sg), 0.0105, EYE, 1, 1, 0.55).bead(V3(0.159, 0.306, 0.0455 * sg), 0.0052, col(0x0c0d10), 1, 1, 0.9);
  }
  // wings, out of sight unless it flaps or runs: dark above, white below
  const w = wing([[0.02, 0.1, 0.24, 0.02], [0.3, 0.08, 0.23, 0.016], [0.48, 0.02, 0.15, 0.012], [0.57, -0.04, 0.08, 0.008]], { top: LOON_BLACK, under: LOON_WHITE, tip: V3(-0.1, 0, 0.64) });
  // the chick: a ball of brown down, pale under, its short dark bill (that game's, at this one's size)
  const c = new Shape(), down = col(0x6a5d52), dark = col(0x4a4038), pale = col(0xb9ad9c), z = 0.72, S = (x, y, rx, ry, ...q) => sec((x - 0.03) * z, (y - 0.01) * z, rx * z, ry * z, ...q);
  mass(c, [S(-0.15, 0.035, 0.01, 0.01, dark), S(-0.12, 0.032, 0.045, 0.032, dark, down, pale), S(-0.06, 0.03, 0.076, 0.052, dark, down, pale), S(0.04, 0.035, 0.08, 0.06, dark, down, pale), S(0.1, 0.042, 0.058, 0.05, down, down, pale), S(0.13, 0.045, 0.02, 0.02, pale)], 10);
  mass(c, [S(0.06, 0.04, 0.04, 0.04, down, down, pale), S(0.085, 0.075, 0.034, 0.034, down, down, pale), S(0.1, 0.1, 0.03, 0.03, down, down, pale)], 8);
  mass(c, [S(0.07, 0.112, 0.02, 0.02, dark), S(0.09, 0.118, 0.038, 0.038, dark, down, pale), S(0.13, 0.12, 0.043, 0.041, dark, down, pale), S(0.17, 0.112, 0.032, 0.031, dark, down, pale), S(0.195, 0.106, 0.016, 0.016, down)], 10);
  mass(c, [S(0.185, 0.107, 0.014, 0.013, BILL), S(0.215, 0.103, 0.008, 0.008, BILL), S(0.245, 0.099, 0.002, 0.002, BILL)], 6, { sub: 1 });
  for (const sg of [1, -1]) c.bead(V3(0.09, 0.083, 0.0265 * sg), 0.0045, col(0x100e0d));
  return {
    body: done(b, { reach: 0.1, weld: true }), head: done(h, { reach: 0.06 }), wingR: done(w, { reach: 0.06 }), wingL: done(w.mirrorZ(), { reach: 0.06 }),
    chick: done(c, { reach: 0.05 }),
  };
}

// ---------------------------------------------------------------------------------------------------------
// The beaver swimming, the second game's: the head broad and blunt with pale cheeks and a dark nose, small round
// ears, the wet back a long low hump behind it, and the flat tail (a part of its own, for the slap) trailing at the
// surface. At eight tenths of that game's size, which is given a little more than life.

export const BEAVER_TAIL = [-0.28, -0.03, 0]; // the tail's joint, at the end of the back

export function beaverModels() {
  const s = new Shape(), fur = col(0x5a3b26), wet = col(0x452c1c), pale = col(0x7a563a), nose = col(0x241d1a), k = 0.8, S = (x, y, rx, ry, ...q) => sec(x * k, y * k, rx * k, ry * k, ...q);
  mass(s, [S(-0.4, -0.05, 0.02, 0.02, wet), S(-0.36, -0.05, 0.075, 0.06, wet), S(-0.18, -0.035, 0.168, 0.128, fur, wet, wet), S(0, -0.036, 0.174, 0.13, fur, wet, wet), S(0.14, -0.034, 0.145, 0.11, fur, wet, wet), S(0.25, -0.012, 0.098, 0.084, fur, wet, wet), S(0.32, 0.01, 0.06, 0.05, fur, wet, wet)], 14);
  mass(s, [S(0.2, -0.01, 0.05, 0.05, fur, wet, pale), S(0.27, 0.002, 0.09, 0.08, fur, wet, pale), S(0.37, 0.024, 0.105, 0.086, fur, fur, pale), S(0.45, 0.024, 0.095, 0.075, fur, pale, pale), S(0.52, 0.018, 0.074, 0.057, fur, pale, pale), S(0.56, 0.012, 0.045, 0.036, pale), S(0.572, 0.01, 0.01, 0.01, pale)], 14);
  s.bead(V3(0.574 * k, 0.028 * k, 0), 0.026 * k, nose, 0.7, 0.75, 1.15);
  for (const sg of [1, -1]) {
    mass(s, [sec(0.262, 0.066, 0.014, 0.007, wet, wet, wet, 0.055 * sg), sec(0.262, 0.079, 0.017, 0.007, wet, wet, wet, 0.062 * sg), sec(0.261, 0.088, 0.012, 0.005, wet, wet, wet, 0.067 * sg), sec(0.26, 0.091, 0.003, 0.002, wet, wet, wet, 0.069 * sg)], 8, { side: X }); // small round ears
    s.bead(V3(0.375, 0.05, 0.0655 * sg), 0.0095, col(0x0c0a09), 1, 1, 0.7);
  }
  const t = new Shape(), scale = col(0x2a2522), T = (x, rx, ry) => sec(x - 0.05, 0.008, rx, ry, scale);
  mass(t, [T(0.05, 0.02, 0.014), T(0.01, 0.036, 0.016), T(-0.06, 0.066, 0.014), T(-0.13, 0.08, 0.012), T(-0.21, 0.076, 0.011), T(-0.27, 0.05, 0.009), T(-0.295, 0.012, 0.006)], 10);
  return { body: done(s, { reach: 0.08 }), tail: done(t, { reach: 0.05 }) };
}

// The lodge: a dome of mud and sticks against the bank, about five metres across and a metre and a half out
// of the water, sticks laid every way over it, and the winter feed pile, branches pushed into the mud off its
// lakeward side (+x). The waterline is y = 0, the bed about 0.6 m down.
export function lodgeModel(seed = 5) {
  const rng = mulberry32(seed), s = new Shape();
  const prof = [[-0.7, 2.8], [0.0, 2.6], [0.35, 2.35], [0.7, 1.95], [1.02, 1.42], [1.28, 0.85], [1.45, 0.38]];
  const radiusAt = (y) => { for (let i = 1; i < prof.length; i++) if (y <= prof[i][0]) { const [y0, r0] = prof[i - 1], [y1, r1] = prof[i]; return r0 + (r1 - r0) * (y - y0) / (y1 - y0); } return 0.3; };
  const mud = col(0x6b5e50), stick = col(0x968974), wet = col(0x463d34);
  // a lumpy dome: each ring pushed in and out unevenly, and leaning a little off true
  const N = 16, rings = prof.map(([y, r], k) => {
    const ring = s.ring(V3(0.08 * k, y, -0.05 * k), Y, X, N, r, r, (th, p) => [mud.clone().lerp(stick, rng() * 0.7).lerp(wet, smooth(0.25, -0.1, p.y))]);
    ring.forEach((q) => { const f = 0.88 + rng() * 0.24; q.p.x = 0.08 * k + (q.p.x - 0.08 * k) * f; q.p.z = -0.05 * k + (q.p.z + 0.05 * k) * f; q.p.y += (rng() - 0.5) * 0.12; });
    return ring;
  });
  s.loft(rings, { capStart: true, tipEnd: V3(0.55, 1.55, -0.35) });
  const sticks = [col(0x9c9484), col(0x5a4b3d), col(0xc9bb9e), col(0x7a6853), col(0xb0a58f)];
  const stickAt = (p0, p1, r, c) => s.tube([[p0, r, r], [p1, r * 0.7, r * 0.7]], Y, 3, () => [c], {});
  // sticks laid over the dome every way, each tangent to it at its middle
  for (let k = 0; k < 64; k++) {
    const a = rng() * Math.PI * 2, y = -0.15 + rng() ** 0.75 * 1.45, R = radiusAt(y), rr = 0.03 + rng() * 0.03;
    const kk = (y + 0.7) / 2.15 * 6, c = V3(0.08 * kk, 0, -0.05 * kk);
    const nrm = V3(Math.cos(a), (R - radiusAt(y + 0.1)) * 6, Math.sin(a)).normalize();
    const p = V3(c.x + Math.cos(a) * R, y, c.z + Math.sin(a) * R).addScaledVector(nrm, rr * 0.8);
    const merid = V3(-Math.cos(a) * nrm.y, Math.hypot(nrm.x, nrm.z), -Math.sin(a) * nrm.y).normalize(), par = V3(-Math.sin(a), 0, Math.cos(a));
    const phi = rng() < 0.55 ? (rng() - 0.5) * 0.7 : rng() * Math.PI;
    const along = merid.multiplyScalar(Math.cos(phi)).addScaledVector(par, Math.sin(phi)).multiplyScalar(0.4 + rng() * 0.55);
    stickAt(p.clone().sub(along), p.clone().add(along), rr, sticks[(rng() * sticks.length) | 0]);
  }
  // the feed pile: branches pushed into the mud lakeward, poking up out of the water every way, a few in leaf
  const leaf = col(0x6d7f3a);
  for (let k = 0; k < 26; k++) {
    const a = rng() * Math.PI * 2, d = rng() * 1.4, bx = 4.4 + Math.cos(a) * d, bz = Math.sin(a) * d * 1.3;
    const tilt = 0.5 + rng() * 0.8, az = rng() * Math.PI * 2, L = 1.0 + rng() * 1.2;
    const p0 = V3(bx, -0.6, bz), dir = V3(Math.cos(az) * Math.sin(tilt), Math.cos(tilt), Math.sin(az) * Math.sin(tilt)), p1 = p0.clone().addScaledVector(dir, L);
    stickAt(p0, p1, 0.025 + rng() * 0.02, sticks[(rng() * sticks.length) | 0]);
    if (rng() < 0.5) { const m = p0.clone().lerp(p1, 0.65), f = m.clone().add(V3((rng() - 0.5) * 0.6, 0.25, (rng() - 0.5) * 0.6)); stickAt(m, f, 0.016, sticks[1]); }
    if (rng() < 0.3 && p1.y > 0.15) s.bead(p1, 0.07 + rng() * 0.05, leaf.clone().offsetHSL((rng() - 0.5) * 0.04, -0.1, (rng() - 0.5) * 0.06), 1.4, 0.5, 1.1);
  }
  return done(s, { reach: 0.6, ground: -0.65, floor: 0.4, rays: 16 });
}

// ---------------------------------------------------------------------------------------------------------
// The moose, the second game's: a round rump, a long level back and the hump over the shoulders, grizzled above and
// dark beneath; the neck low and thick out of the shoulders, the long face with the nose that hangs over it, broad ears
// pale inside, the bell; long legs, muscle above and pale bone below; the bull with a beam and a wide tined palm each
// side. Parts: the body, the head and neck (pivot at the top of the neck's root), a fore and a hind leg (pivot at the
// hip, the hoof on the ground), each drawn twice. Feet at y = 0.

export const MOOSE = { neck: [1.0, 1.62], legs: [[0.8, 1.3, 0.21], [0.8, 1.3, -0.21], [-0.84, 1.36, 0.23], [-0.84, 1.36, -0.23]] };

// a flat sheet with a little body to it: a fan from `c` round the rim, both its faces and the edge between them
function sheet(s, c, rim, thick, colour) {
  const n = V3(); rim.forEach((p, k) => n.add(p.clone().sub(c).cross(rim[(k + 1) % rim.length].clone().sub(c)))); n.normalize();
  for (const f of [1, -1]) {
    const o = s.vert(c.clone().addScaledVector(n, f * thick), colour), v = rim.map((p) => s.vert(p.clone().addScaledVector(n, f * thick * 0.55), colour));
    v.forEach((a, k) => { const b = v[(k + 1) % v.length]; if (f > 0) s.tri(o, a, b); else s.tri(o, b, a); });
  }
  const e = [1, -1].map((f) => rim.map((p) => s.vert(p.clone().addScaledVector(n, f * thick * 0.55), colour)));
  rim.forEach((_, k) => { const q = (k + 1) % rim.length; s.tri(e[0][k], e[1][k], e[1][q]); s.tri(e[0][k], e[1][q], e[0][q]); });
}

export function mooseModels() {
  // (the coat darker than that game's own numbers: under this light those came out fox red, there nearly black)
  const top = col(0x735c4b), side = col(0x4a382c), belly = col(0x2c221b), sock = col(0xab9c88), hoof = col(0x241f1c), muzzle = col(0x75675b), earIn = col(0xa08a78), eye = col(0x16120f), nostril = col(0x3a2c25), antler = col(0xdccb9f), beam = col(0xc2ae82);
  const T = [top, side, belly], b = new Shape();
  mass(b, [sec(-1.17, 1.58, 0.03, 0.05, ...T), sec(-1.13, 1.55, 0.15, 0.2, ...T), sec(-1, 1.5, 0.27, 0.33, ...T), sec(-0.74, 1.47, 0.33, 0.39, ...T), sec(-0.36, 1.45, 0.365, 0.41, ...T), sec(0.02, 1.45, 0.385, 0.435, ...T), sec(0.36, 1.48, 0.385, 0.475, ...T),
    sec(0.62, 1.53, 0.35, 0.52, ...T), sec(0.84, 1.56, 0.29, 0.5, ...T), sec(1.02, 1.55, 0.2, 0.37, ...T), sec(1.15, 1.55, 0.1, 0.21, ...T), sec(1.2, 1.55, 0.02, 0.05, ...T)], 18);
  mass(b, [sec(-1.1, 1.68, 0.05, 0.05, top), sec(-1.18, 1.6, 0.045, 0.04, top), sec(-1.2, 1.47, 0.012, 0.012, top)], 7); // a stub of a tail
  const head = (bull) => {
    const h = new Shape(), from = MOOSE.neck, F = [top, side, side], at = (x, y, z) => V3(x - from[0], y - from[1], z);
    mass(h, [sec(0.74, 1.56, 0.21, 0.32, ...T), sec(0.98, 1.61, 0.205, 0.35, ...T), sec(1.22, 1.69, 0.175, 0.305, ...T), sec(1.44, 1.77, 0.145, 0.24, ...T), sec(1.64, 1.83, 0.118, 0.175, ...T)], 16, { from });
    // (the face a seventh shorter than that game's, whose moose is seen from further off, and the nose a little deeper)
    mass(h, [sec(1.5, 1.86, 0.06, 0.07, ...F), sec(1.58, 1.875, 0.112, 0.13, ...F), sec(1.72, 1.86, 0.12, 0.15, ...F), sec(1.9, 1.808, 0.1, 0.142, ...F), sec(2.06, 1.745, 0.086, 0.12, ...F),
      sec(2.18, 1.685, 0.096, 0.136, muzzle), sec(2.29, 1.62, 0.112, 0.16, muzzle), sec(2.38, 1.56, 0.104, 0.146, muzzle), sec(2.45, 1.51, 0.068, 0.1, muzzle), sec(2.475, 1.49, 0.012, 0.018, muzzle)], 16, { from });
    const bell = bull ? 1.4 : 1.52;
    mass(h, [sec(1.7, 1.76, 0.045, 0.085, side), sec(1.73, 1.67, 0.04, 0.07, side), sec(1.76, bell + 0.07, 0.03, 0.052, side), sec(1.765, bell + 0.015, 0.018, 0.03, side), sec(1.765, bell, 0.004, 0.006, side)], 8, { from, side: Z });
    for (const sg of [1, -1]) {
      const E = (x, y, z, rx, ry, c = earIn) => sec(x, y, rx, ry, side, side, c, z * sg);
      mass(h, [E(1.62, 1.95, 0.085, 0.03, 0.024, side), E(1.615, 2, 0.12, 0.066, 0.03), E(1.608, 2.055, 0.158, 0.078, 0.026), E(1.6, 2.115, 0.198, 0.058, 0.018), E(1.595, 2.165, 0.232, 0.006, 0.005, side)], 10, { from, side: X, flip: sg < 0 });
      h.bead(at(1.78, 1.905, 0.112 * sg), 0.024, eye, 1.1, 0.85, 0.6).bead(at(2.385, 1.62, 0.092 * sg), 0.024, nostril, 1.2, 0.8, 0.7);
      if (bull) {
        h.tube([[at(1.72, 1.96, 0.06 * sg), 0.042, 0.042], [at(1.72, 2.02, 0.42 * sg), 0.036, 0.036]], Y, 8, () => [beam], { capStart: true, capEnd: true });
        sheet(h, at(1.68, 2.2, 0.68 * sg), [[0.38, 1.98, 1.8], [0.52, 2, 2.02], [0.6, 2.08, 1.88], [0.84, 2.16, 2.04], [0.82, 2.22, 1.86], [1.06, 2.36, 1.92], [0.96, 2.36, 1.72], [1.1, 2.56, 1.66], [0.92, 2.44, 1.56], [0.92, 2.64, 1.42], [0.74, 2.4, 1.42], [0.62, 2.5, 1.3], [0.5, 2.22, 1.44], [0.4, 2.04, 1.6]].map(([z, y, x]) => at(x, y, z * sg)), 0.02, antler);
      }
    }
    return h;
  };
  // a leg about its hip `o`: the muscle down to the knee, the shank and the pastern, the hoof
  const leg = (o, upper, knee, ankle, foot) => {
    const l = new Shape(), Q = (x, y, rx, ry, c) => sec(x, y, rx, ry, c), mid = (t) => [knee[0] + (ankle[0] - knee[0]) * t, knee[1] + (ankle[1] - knee[1]) * t], opt = { from: o, side: Z, level: true };
    mass(l, upper.map(([x, y, rx, ry]) => Q(x, y, rx, ry, side)), 10, opt);
    mass(l, [[knee, 0.045, 0.052], [mid(0.2), 0.045, 0.052], [mid(0.5), 0.038, 0.045], [mid(0.86), 0.042, 0.05], [ankle, 0.048, 0.056]].map(([p, rx, ry]) => Q(p[0], p[1], rx, ry, sock)), 9, { ...opt, sub: 1 });
    mass(l, [Q(ankle[0], ankle[1], 0.048, 0.056, hoof), Q((ankle[0] + foot) / 2 + 0.012, ankle[1] / 2, 0.056, 0.07, hoof), Q(foot + 0.03, 0, 0.066, 0.092, hoof)], 9, { ...opt, sub: 1 });
    return done(l, { reach: 0.2, ground: -o[1] });
  };
  return {
    body: done(b, { reach: 0.5 }), bull: done(head(true), { reach: 0.3 }), cow: done(head(false), { reach: 0.3 }),
    leg: leg(MOOSE.legs[0], [[0.8, 1.46, 0.1, 0.17], [0.8, 1.28, 0.115, 0.18], [0.815, 1.02, 0.082, 0.118], [0.83, 0.82, 0.062, 0.078], [0.832, 0.7, 0.06, 0.072], [0.832, 0.63, 0.054, 0.064]], [0.832, 0.72], [0.815, 0.12], 0.83),
    hind: leg(MOOSE.legs[2], [[-0.8, 1.54, 0.12, 0.24], [-0.8, 1.32, 0.145, 0.265], [-0.87, 1.06, 0.1, 0.175], [-0.98, 0.88, 0.068, 0.1], [-1.05, 0.76, 0.06, 0.088], [-1.052, 0.66, 0.052, 0.068]], [-1.052, 0.78], [-0.99, 0.12], -0.96),
  };
}

// ---------------------------------------------------------------------------------------------------------
// Birds of the open sky, one builder: a body lofted from tail to bill, a tail fan, two wings (separate, so they
// flap and fold; a folded wing is the same wing turned back along the flank and shortened) and the legs they stand on.
// The eagle, the gull and the raven carry the second game's bodies: the eagle's head a clean white cap (`head`, a mass
// of its own, so its edge is sharp) with a big hooked beak, the tails long fans and the raven's a wedge, the gull's
// wingtips dipped in black. That game's wings are flat planks that vanish edge on and cannot fold: ours stay.

export function bird({ rows, colourAt, head = null, bill, billColour, tail, tailTip = null, tailColour, wingRows, wingOpts, legs = null, s = 1 }) {
  const b = new Shape();
  body(b, rows.map((r) => [r[0] * s, r[1] * s, r[2] * s, r[3] * s]), 12, (th, p) => [colourAt(p.x / s, Math.sin(th))]);
  if (head) body(b, head.rows.map((r) => [r[0] * s, r[1] * s, r[2] * s, r[3] * s]), 12, () => [head.colour]);
  body(b, bill.rows.map((r) => [r[0] * s, r[1] * s, r[2] * s, r[3] * s]), 8, () => [billColour], { capStart: true, tipEnd: bill.tip.clone().multiplyScalar(s) });
  body(b, tail.map((r) => [r[0] * s, r[1] * s, r[2] * s, r[3] * s]), 6, () => [tailColour], { capStart: true, capEnd: true, tipEnd: tailTip && tailTip.clone().multiplyScalar(s) });
  const w = wing(wingRows.map((r) => r.map((v) => v * s)), { ...wingOpts, fingerLen: (wingOpts.fingerLen || 0.2) * s, fingerW: (wingOpts.fingerW || 0.03) * s, tip: wingOpts.tip ? wingOpts.tip.clone().multiplyScalar(s) : null, tipFrom: (wingOpts.tipFrom ?? Infinity) * s });
  const out = { body: done(b, { reach: 0.1 * s }), wingR: done(w, { reach: 0.08 * s }), wingL: done(w.mirrorZ(), { reach: 0.08 * s }) };
  if (legs) out.legs = done(birdLegs(legs), { reach: 0.03, ground: -legs.len, floor: 0.6 });
  return out;
}

// A sitting bird's legs and feet as one part, its origin between the hips: two legs straight down to the feet `len`
// below, which lie flat, three toes forward (a gull's webbed between them) and, but for a gull, one back; an eagle's
// legs feathered down most of the way. fauna-birds.js draws them only while the bird sits, turned against its pitch
// so they stand upright, and sets the bird that much higher, so it stands on them instead of lying on its belly.
function birdLegs({ len, apart, thick, colour, toe, web = false, back = true, feathered = null, featherLen = 0 }) {
  const s = new Shape(), c = col(colour), fc = feathered === null ? null : col(feathered);
  for (const side of [-1, 1]) {
    const z = side * apart, fy = -len + thick * 0.7;
    if (fc) s.tube([[V3(0, 0.02, z), thick * 2.6, thick * 2.6], [V3(0.004, -featherLen * 0.6, z), thick * 2.4, thick * 2.4], [V3(0.008, -featherLen, z), thick * 1.5, thick * 1.5]], X, 7, () => [fc], { capStart: true, capEnd: true });
    s.tube([[V3(0, fc ? -featherLen * 0.85 : 0.01, z), thick, thick], [V3(0.006, fy, z), thick * 0.85, thick * 0.85]], X, 5, () => [c], { capStart: true, capEnd: true });
    for (const a of [-0.5, 0, 0.5]) {
      const dx = Math.cos(a) * toe, dz = Math.sin(a) * toe * side;
      s.tube([[V3(0.004, fy, z), thick * 0.8, thick * 0.55], [V3(dx * 0.85, fy - thick * 0.15, z + dz * 0.85), thick * 0.5, thick * 0.38]], Y, 4, () => [c], { capStart: true, tipEnd: V3(dx, fy - thick * 0.3, z + dz) });
    }
    if (back) s.tube([[V3(0, fy, z), thick * 0.65, thick * 0.5], [V3(-toe * 0.38, fy - thick * 0.15, z), thick * 0.42, thick * 0.32]], Y, 4, () => [c], { capStart: true, tipEnd: V3(-toe * 0.5, fy - thick * 0.3, z) });
    if (web) {
      // the web: a thin fan between the front toes, its own vertices above and below so each side shades as itself
      const y = fy - thick * 0.2, pts = [-0.5, -0.25, 0, 0.25, 0.5].map((a) => V3(Math.cos(a) * toe * 0.9, y, z + Math.sin(a) * toe * 0.9 * side));
      for (const up of [true, false]) {
        const o = s.vert(V3(0.004, y, z), c), ring = pts.map((p) => s.vert(p, c));
        for (let k = 0; k < ring.length - 1; k++) { const a = ring[k], b = ring[k + 1]; if ((side > 0) === up) s.tri(o, b, a); else s.tri(o, a, b); }
      }
    }
  }
  return s;
}

// the length of a bird's legs from its hips to its soles: what puts its feet `perchUp` below its body's origin when
// it sits pitched by `perchPitch` (fauna-birds.js KINDS)
export const legLength = (k) => k.perchUp + k.hip[0] * Math.sin(k.perchPitch) + k.hip[1] * Math.cos(k.perchPitch);

export function eagleModels(legLen = 0.27) {
  const brown = col(0x3b2b20), mid = col(0x4a372a), dark = col(0x2a1f18), white = col(0xf4f1e8);
  return bird({
    legs: { len: legLen, apart: 0.05, thick: 0.011, colour: 0xd9a520, toe: 0.07, feathered: 0x3a291c, featherLen: 0.13 },
    rows: [[-0.33, 0, 0.05, 0.035], [-0.25, 0, 0.09, 0.078], [-0.14, -0.006, 0.122, 0.108], [0, -0.002, 0.138, 0.124], [0.1, 0.004, 0.136, 0.122], [0.19, 0.02, 0.112, 0.106], [0.265, 0.032, 0.084, 0.086]],
    colourAt: (x, up) => (up > 0.55 ? brown : up < -0.55 ? dark : mid),
    head: { rows: [[0.215, 0.026, 0.092, 0.092], [0.25, 0.032, 0.092, 0.092], [0.31, 0.046, 0.081, 0.083], [0.37, 0.052, 0.074, 0.076], [0.42, 0.047, 0.06, 0.063], [0.455, 0.04, 0.036, 0.042]], colour: white },
    bill: { rows: [[0.435, 0.036, 0.034, 0.039], [0.48, 0.03, 0.031, 0.037], [0.52, 0.018, 0.026, 0.033], [0.548, -0.006, 0.016, 0.025]], tip: V3(0.558, -0.045, 0) }, billColour: col(0xe9b233),
    tail: [[-0.27, 0, 0.06, 0.02], [-0.4, -0.002, 0.108, 0.014], [-0.56, -0.004, 0.165, 0.01], [-0.61, -0.005, 0.145, 0.009], [-0.65, -0.006, 0.085, 0.008]], tailColour: white,
    wingRows: [[0.04, 0.12, 0.36, 0.034], [0.3, 0.13, 0.4, 0.03], [0.6, 0.1, 0.38, 0.024], [0.8, 0.05, 0.3, 0.02]],
    wingOpts: { top: col(0x35261a), under: col(0x2a1f17), fingers: 5, fingerLen: 0.24, fingerW: 0.034 },
  });
}

export function gullModels(legLen = 0.12) {
  const white = col(0xf6f4ee), grey = col(0xa9b1ba);
  return bird({
    legs: { len: legLen, apart: 0.028, thick: 0.0055, colour: 0xd8a598, toe: 0.045, web: true, back: false },
    rows: [[-0.22, 0.004, 0.032, 0.026], [-0.15, 0.002, 0.06, 0.054], [-0.07, 0, 0.08, 0.073], [0.05, 0.004, 0.086, 0.08], [0.11, 0.013, 0.077, 0.073], [0.16, 0.026, 0.061, 0.061], [0.205, 0.034, 0.055, 0.056], [0.24, 0.032, 0.041, 0.043], [0.26, 0.028, 0.028, 0.03]],
    colourAt: (x, up) => white.clone().lerp(grey, smooth(0.25, 0.6, up) * smooth(-0.18, -0.1, x) * (1 - smooth(0.1, 0.15, x))),
    bill: { rows: [[0.25, 0.026, 0.02, 0.021], [0.3, 0.019, 0.013, 0.016]], tip: V3(0.345, 0.004, 0) }, billColour: col(0xe9b233),
    tail: [[-0.18, 0.003, 0.034, 0.012], [-0.28, 0.002, 0.07, 0.009], [-0.35, 0.001, 0.095, 0.007], [-0.37, 0.001, 0.06, 0.006]], tailColour: white,
    wingRows: [[0.03, 0.08, 0.2, 0.024], [0.24, 0.08, 0.2, 0.02], [0.48, 0.04, 0.155, 0.015], [0.515, 0.026, 0.141, 0.0142], [0.522, 0.023, 0.138, 0.014], [0.64, -0.03, 0.085, 0.011]],
    wingOpts: { top: grey, under: col(0xe8e8e3), tipTop: col(0x1d1f25), tipUnder: col(0x1d1f25), tipFrom: 0.518, tip: V3(-0.12, 0, 0.76) },
  });
}

export function ravenModels(legLen = 0.11) {
  const black = col(0x17181e), under = col(0x111217);
  return bird({
    legs: { len: legLen, apart: 0.03, thick: 0.0062, colour: 0x17191c, toe: 0.042 },
    rows: [[-0.27, 0, 0.034, 0.028], [-0.18, -0.003, 0.068, 0.06], [-0.07, -0.003, 0.084, 0.076], [0.06, 0.002, 0.092, 0.086], [0.13, 0.012, 0.08, 0.078], [0.19, 0.026, 0.062, 0.063], [0.25, 0.034, 0.056, 0.058], [0.285, 0.031, 0.044, 0.047], [0.305, 0.028, 0.032, 0.036]],
    colourAt: (x, up) => (up < -0.55 ? under : black),
    bill: { rows: [[0.29, 0.027, 0.026, 0.032], [0.34, 0.022, 0.019, 0.027], [0.375, 0.012, 0.012, 0.019]], tip: V3(0.405, -0.004, 0) }, billColour: col(0x0d0e12),
    tail: [[-0.22, 0, 0.034, 0.016], [-0.33, -0.001, 0.07, 0.011], [-0.44, -0.002, 0.098, 0.009]], tailTip: V3(-0.55, -0.003, 0), tailColour: black,
    wingRows: [[0.03, 0.09, 0.25, 0.026], [0.24, 0.09, 0.26, 0.022], [0.42, 0.06, 0.23, 0.018]],
    wingOpts: { top: col(0x1c1e2a), under, fingers: 4, fingerLen: 0.18, fingerW: 0.03 },
  });
}

// ---------------------------------------------------------------------------------------------------------
// The small things: a jumping fish, a dragonfly (a green darner,
// green thorax and blue abdomen, four clear wings drawn pale) and a damselfly (a bluet, its wings shut over its
// back), the insects at 1.7x life so they read at a paddle's length.

// (the fish is the smallmouth the rod brings in, catch-models.js, at its jumping length and without the live one's bends)
export function fishModel() {
  const t = fishTris('smallmouth'), s = new Shape(), k = 0.36 / 1.08, n = t.p.length, N = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { s.vert(t.p[i].clone().multiplyScalar(k), t.c[i]); s.i.push(i); t.n[i].toArray(N, i * 3); }
  const g = done(s, { reach: 0.03, floor: 0.6 }); g.attributes.normal.array.set(N); // (its own normals: smooth over the skin, flat on the fins)
  return g;
}

export function insectModels() {
  const k = 1.7;
  const dragon = new Shape(), thorax = col(0x4f8c3a), abdomen = col(0x2e6db3), wingC = col(0xd7e2e8);
  body(dragon, [[-0.075, 0.0, 0.0022, 0.0022], [-0.05, 0.0, 0.0034, 0.0034], [-0.015, 0.0, 0.004, 0.004]].map((r) => r.map((v) => v * k)), 4, () => [abdomen], { capStart: true, capEnd: true });
  body(dragon, [[-0.017, 0.0, 0.006, 0.006], [0.0, 0.001, 0.0075, 0.0075], [0.012, 0.001, 0.006, 0.006]].map((r) => r.map((v) => v * k)), 6, () => [thorax], { capStart: true, capEnd: true });
  dragon.bead(V3(0.017 * k, 0.002 * k, 0), 0.006 * k, col(0x2b4f3a), 0.8, 0.9, 1.2);
  for (const [x, chord] of [[0.004, 0.011], [-0.007, 0.014]]) {
    const w = wing([[0.004, x + chord / 2, chord, 0.0006], [0.03, x + chord / 2, chord * 0.9, 0.0005], [0.048, x + chord * 0.3, chord * 0.5, 0.0004]].map((r) => r.map((v) => v * k)), { top: wingC, under: wingC, n: 4, tip: V3((x - chord * 0.1) * k, 0.003 * k, 0.054 * k) });
    dragon.merge(w).merge(w.mirrorZ());
  }
  const damsel = new Shape(), blue = col(0x3c8fe6), tipC = col(0x14202e);
  body(damsel, [[-0.05, 0.0, 0.0014, 0.0014], [-0.03, 0.0, 0.0018, 0.0018], [-0.01, 0.0, 0.002, 0.002]].map((r) => r.map((v) => v * k)), 4, (th, p) => [blue.clone().lerp(tipC, smooth(-0.04 * k, -0.046 * k, p.x))], { capStart: true, capEnd: true });
  body(damsel, [[-0.011, 0.0, 0.0032, 0.0032], [0.002, 0.0006, 0.0036, 0.0036]].map((r) => r.map((v) => v * k)), 5, () => [blue], { capStart: true, capEnd: true });
  damsel.bead(V3(0.006 * k, 0.001 * k, 0), 0.004 * k, col(0x16304a), 0.7, 0.8, 1.5);
  damsel.tube([[V3(-0.002 * k, 0.004 * k, 0), 0.0012 * k, 0.004 * k], [V3(-0.022 * k, 0.005 * k, 0), 0.001 * k, 0.0045 * k]], X, 4, () => [wingC], { capStart: true, tipEnd: V3(-0.034 * k, 0.005 * k, 0) });
  return { dragon: done(dragon, { reach: 0.01 }), damsel: done(damsel, { reach: 0.008 }) };
}
