// What the stone and timber places are made of, after the Unity game's (bwca-next Places/Craft.cs, SetPieces.cs): whole
// rounded stones closed underneath, round weathered logs with paler cut ends, mounds of mud under a tangle of peeled
// sticks. All into a PropBuilder in the props' one material: no new program, no draw call of their own.
import * as THREE from 'three';
import { TILE } from './prop-kit.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;
// a skin of rings [[Vector3 …] …] with shared normals, open or closed at the ends by a point; col(p) by place
function skin(b, rings, a, z, col, tile = TILE.PLAIN) {
  const S = rings[0].length, P = rings.flat(), idx = [], add = (i, j, k) => idx.push(i, j, k);
  for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < S; k++) { const p = i * S + k, q = i * S + ((k + 1) % S); add(p, p + S, q); add(q, p + S, q + S); }
  if (a) { const o = P.push(a) - 1; for (let k = 0; k < S; k++) add(o, k, (k + 1) % S); }
  if (z) { const o = P.push(z) - 1, r = (rings.length - 1) * S; for (let k = 0; k < S; k++) add(o, r + ((k + 1) % S), r + k); }
  const N = P.map(() => V(0, 0, 0)), u = V(0, 0, 0), w = V(0, 0, 0);
  for (let i = 0; i < idx.length; i += 3) { const [A, B, C] = [P[idx[i]], P[idx[i + 1]], P[idx[i + 2]]]; u.copy(B).sub(A).cross(w.copy(C).sub(A)); for (let k = 0; k < 3; k++) N[idx[i + k]].add(u); }
  for (const n of N) n.normalize();
  for (const i of idx) b.vert(P[i], N[i], P[i].x, P[i].z, tile, col(P[i]));
}
// a whole stone lying on its flat: its middle, its size (whole width, height, depth), its turn; no two the same outline
export function cobble(b, c, w, h, d, rng, tint, { yaw = rng() * TAU, tilt = 0.12 } = {}) {
  const S = 9, lat = [-1.05, -0.5, 0, 0.55, 1.05], a1 = rng() * TAU, a2 = rng() * TAU, a3 = rng() * TAU;
  const m = new THREE.Matrix4().compose(c, new THREE.Quaternion().setFromEuler(new THREE.Euler((rng() - 0.5) * tilt, yaw, (rng() - 0.5) * tilt)), V(w / 2, h / 2, d / 2)), at = (x, y, z) => V(x, y, z).applyMatrix4(m);
  const rings = lat.map((e) => Array.from({ length: S }, (_, k) => { const a = (k / S) * TAU, r = Math.pow(Math.cos(e), 0.62) * (0.95 + 0.07 * Math.cos(2 * a + a1) + 0.05 * Math.cos(3 * a + a2) + 0.03 * Math.cos(5 * a + a3 + e)); return at(Math.cos(a) * r, Math.sign(e) * Math.pow(Math.abs(Math.sin(e)), 0.85) * (1 + 0.05 * Math.cos(a + a2)), Math.sin(a) * r); }));
  const col = new THREE.Color(), y0 = c.y - h / 2; skin(b, rings, at(0, -0.97, 0), at(0, 0.98, 0), (p) => col.copy(tint).multiplyScalar(0.72 + 0.32 * Math.min(1, Math.max(0, (p.y - y0) / h)))); // (darker underneath)
  return b;
}
// the shore's granite in a few tones of one colour
const TONE = [[1, 1, 1], [1.1, 1.08, 1.05], [0.9, 0.9, 0.93], [1.05, 0.99, 0.94], [0.97, 1.0, 1.0]];
export function granite(tint, k) { const t = TONE[((k % 5) + 5) % 5]; return new THREE.Color(tint.r * t[0], tint.g * t[1], tint.b * t[2]); }
// a round weathered log from a to z, a slow bend in it, its cut ends paler
export function timber(b, a, z, r0, r1, rng, tint, { bend = 0.02, sides = 9, end = null } = {}) {
  const ax = z.clone().sub(a).normalize(), u = (Math.abs(ax.y) < 0.95 ? V(0, 1, 0) : V(1, 0, 0)).cross(ax).normalize(), v = ax.clone().cross(u), t = rng() * TAU, bow = u.multiplyScalar(Math.cos(t)).addScaledVector(v, Math.sin(t)).multiplyScalar(bend);
  const pts = [0, 0.33, 0.67, 1].map((f) => a.clone().lerp(z, f).addScaledVector(bow, 4 * f * (1 - f))), pale = end || tint.clone().multiplyScalar(1.35);
  b.tube(pts, (f) => r0 + (r1 - r0) * f, sides, TILE.WOOD, tint);
  for (const [p, q, r] of [[a, pts[1], r0], [z, pts[2], r1]]) { const d = p.clone().sub(q).normalize(); b.cyl(p.clone().addScaledVector(d, -0.004), p.clone().addScaledVector(d, 0.004), r, r * 0.96, sides, TILE.WOOD, pale, { cap1: true, capTile: TILE.END, capCol: pale }); }
  return b;
}
// a heap of mud: surface(u 0..1 from the rim to the top, a round it) → Vector3, lumped
export function mound(b, at, N, R, tint, wet, wetY) {
  const rings = []; for (let i = 0; i < R; i++) rings.push(Array.from({ length: N }, (_, k) => at(i / R, (k / N) * TAU)));
  const c = new THREE.Color(); skin(b, rings, null, at(1, 0), (p) => c.copy(tint).lerp(wet, Math.min(1, Math.max(0, (wetY + 0.2 - p.y) / 0.2)))); return b;
}
// sticks on it, their middles lying on the skin: most lean up the slope, some lie across, a few jut
export function sticks(b, at, n, rng, tones, { len = [0.5, 1.2], r = [0.02, 0.045], top = 0.9, foot = -Infinity } = {}) {
  for (let i = 0; i < n; i++) {
    const u = 0.05 + rng() * (top - 0.05), a = rng() * TAU, p = at(u, a), up = at(Math.min(1, u + 0.08), a).sub(p).normalize(), side = at(u, a + 0.12).sub(p).normalize(), phi = rng() < 0.6 ? (rng() - 0.5) * 0.9 : rng() * Math.PI;
    const d = up.clone().multiplyScalar(Math.cos(phi)).addScaledVector(side, Math.sin(phi)).normalize(), out = up.clone().cross(side).normalize(); if (out.y < 0) out.negate();
    let L = (len[0] + rng() * (len[1] - len[0])) / 2; const rr = r[0] + rng() * (r[1] - r[0]), c = tones[Math.floor(rng() * tones.length)], j = rng() < 0.15 ? 0.35 : 0.04; p.addScaledVector(out, rr * 0.7); L = Math.min(L, Math.max(0.15, (p.y - foot) / Math.max(0.01, Math.abs(d.y)))); // (one low on a steep face is stuck in the bottom, not hung under it)
    b.tube([p.clone().addScaledVector(d, -L), p.clone().addScaledVector(out, 0.01 + rng() * 0.03), p.clone().addScaledVector(d, L).addScaledVector(out, L * j)], (f) => rr * (1 - 0.35 * f), 4, TILE.WOOD, c, { cap0: true, cap1: true });
  }
  return b;
}
export const BEAVER = { mud: new THREE.Color(0x65594a), wet: new THREE.Color(0x433a30), sticks: [0x9c9484, 0x5a4b3d, 0xc9bb9e, 0x7a6853, 0xb0a58f].map((h) => new THREE.Color(h)) };
// a dam along x, w long, its crest h over y0, deep across z: the mud under and the sticks over it
export function dam(b, w, h, deep, y0, z0, rng, n) {
  const s = [rng() * TAU, rng() * TAU], at = (u, a) => { const k = Math.cos(u * Math.PI / 2) ** 0.7, x = Math.cos(a), z = Math.sin(a); return V(Math.sign(x) * Math.abs(x) ** 0.5 * w / 2 * (1 - 0.12 * u * u) * (u >= 1 ? 0 : 1), y0 + h * Math.sin(u * Math.PI / 2) * (0.93 + 0.07 * Math.sin(x * 9 + s[0])), z0 + z * deep / 2 * k * (1 + 0.1 * Math.sin(x * 7 + s[1]))); };
  // (a long heap: rings that close on the crest line, not on a point)
  const N = 26, R = 5, rings = []; for (let i = 0; i <= R; i++) rings.push(Array.from({ length: N }, (_, k) => at(Math.min(0.999, i / R), (k / N) * TAU)));
  const c = new THREE.Color(); skin(b, rings, null, null, (p) => c.copy(BEAVER.wet).lerp(BEAVER.mud, Math.min(1, Math.max(0, (p.y - y0) / (h * 0.7)))));
  // (the sticks laid evenly along it, down both faces and over the crest, none hanging under its foot)
  const even = (u, a) => { const q = ((a / TAU) % 1 + 1) % 1, side = q < 0.5 ? 1 : -1, x = (q * 4) % 2 - 1; return at(Math.min(0.99, u), side * Math.acos(Math.sign(x) * x * x)); };
  return sticks(b, even, n, rng, BEAVER.sticks, { len: [0.6, 1.7], r: [0.022, 0.05], top: 0.97, foot: y0 - 0.1 });
}
// a big nest of sticks: a deep cup, wider at the rim, a tangle of ends out of it (an eagle's, or a heron's: r its half width)
export function nest(b, c, r, h, rng, tint) {
  const at = (u, a) => V(c.x + Math.cos(a) * r * (0.62 + 0.38 * u), c.y + h * u, c.z + Math.sin(a) * r * (0.62 + 0.38 * u)), N = 11, rings = [0, 0.4, 0.8, 1].map((u) => Array.from({ length: N }, (_, k) => at(u, (k / N) * TAU + u * 0.4)));
  const dark = tint.clone().multiplyScalar(0.7); skin(b, rings, V(c.x, c.y - h * 0.15, c.z), V(c.x, c.y + h * 0.7, c.z), (p) => (p.y > c.y + h * 0.5 ? tint : dark));
  for (let k = 0; k < 22; k++) { const a = rng() * TAU, u = 0.15 + rng() * 0.85, p = at(u, a), t = V(-Math.sin(a), (rng() - 0.4) * 0.5, Math.cos(a)).multiplyScalar(rng() < 0.5 ? 1 : -1).addScaledVector(V(Math.cos(a), 0, Math.sin(a)), rng() * 0.5).normalize(), L = r * (0.5 + rng() * 0.45); b.tube([p.clone().addScaledVector(t, -L), p, p.clone().addScaledVector(t, L)], 0.02 + rng() * 0.015, 4, TILE.WOOD, tint.clone().multiplyScalar(0.8 + rng() * 0.6)); }
  return b;
}
// a hull belly up along z (half long L, half wide W, y0 its rails, H deep): a smooth skin, its ends swept, seen from inside
// too; col(i, j) by station and strake
export function hullUp(b, L, W, y0, H, col) {
  const n = 20, m = 10, P = [], N = [];
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
    const t = (i / n) * 2 - 1, e = Math.abs(t), w = W * (1 - e ** 2.6) + 0.012, h = H * (1 - 0.2 * e ** 6), a = ((j / m) * 2 - 1) * Math.PI / 2, s = Math.sin(a);
    P.push(V(Math.sign(s) * Math.abs(s) ** 0.75 * w, y0 + 0.11 * t * t + Math.max(0, Math.cos(a)) ** 0.55 * h, t * L)); N.push(V(0, 0, 0));
  }
  const tri = []; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const p = i * (m + 1) + j, q = p + m + 1, c = col(i, j); tri.push([p, q, q + 1, c], [p, q + 1, p + 1, c]); }
  const u = V(0, 0, 0), w = V(0, 0, 0); for (const [i, j, k] of tri) { u.copy(P[j]).sub(P[i]).cross(w.copy(P[k]).sub(P[i])); if (u.dot(w.copy(P[i]).add(P[j]).add(P[k]).multiplyScalar(1 / 3).setY(0).setZ(0).setY(P[i].y - y0 + 0.01)) < 0) u.negate(); for (const x of [i, j, k]) N[x].add(u); }
  for (const x of N) x.normalize();
  for (const [i, j, k, c] of tri) {
    const f = u.copy(P[j]).sub(P[i]).cross(w.copy(P[k]).sub(P[i])).dot(N[i].clone().add(N[j]).add(N[k])) > 0, o = f ? [i, j, k] : [i, k, j], dark = c.clone().multiplyScalar(0.55);
    for (const x of o) b.vert(P[x], N[x], P[x].x, P[x].z, TILE.PLAIN, c); for (const x of [o[0], o[2], o[1]]) b.vert(P[x], N[x].clone().negate(), P[x].x, P[x].z, TILE.PLAIN, dark);
  }
  return b;
}
// a heron standing at p, facing yaw a: a slate body, a pale crooked neck, a long bill
export function heron(b, p, a, tint) {
  const f = V(Math.sin(a), 0, Math.cos(a)), s = V(f.z, 0, -f.x), at = (z, y, x = 0) => p.clone().addScaledVector(f, z).addScaledVector(s, x).add(V(0, y, 0)), pale = new THREE.Color(0xb9bec0), dark = new THREE.Color(0x2b3038);
  b.tube([at(-0.42, 0.3), at(-0.28, 0.38), at(-0.05, 0.5), at(0.12, 0.6), at(0.2, 0.68)], (t) => 0.02 + 0.13 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.04)) ** 0.9, 8, TILE.PLAIN, tint, { cap0: true, cap1: true });
  b.tube([at(0.16, 0.6), at(0.27, 0.72), at(0.2, 0.86), at(0.16, 0.98), at(0.22, 1.08), at(0.29, 1.1)], (t) => 0.055 - 0.02 * t, 7, TILE.PLAIN, pale, { cap1: true });
  b.tube([at(0.17, 1.11), at(0.26, 1.12), at(0.33, 1.1)], (t) => 0.018 + 0.03 * Math.sin(Math.PI * t), 6, TILE.PLAIN, dark, { cap0: true, cap1: true });
  b.tube([at(0.31, 1.1), at(0.4, 1.09), at(0.52, 1.07)], (t) => 0.02 * (1 - 0.9 * t), 5, TILE.PLAIN, new THREE.Color(0xc79a3c), { cap1: true });
  for (const x of [-0.05, 0.05]) b.cyl(at(0, 0, x), at(-0.01, 0.42, x), 0.012, 0.014, 4, TILE.PLAIN, new THREE.Color(0x6b6248));
  return b;
}

// --- things to come upon (finds.js): the Unity game's set pieces with no counterpart here. Each draws into b in its own
// frame, +z toward the water, and is told of the ground there: c = { rng, G(x, z) the ground, wl the water's level }.
// Returns what holds you: solid (how many vertices, from the first, are held off by their own shape), boxes
// [{ x, z, yaw, hx, hz, top }], posts [{ x, z, r }]; and trees [{ sp, v, x, y, z, h, yaw }] out of the woods' own kit.
const hex = (h, k = 1) => new THREE.Color(h).multiplyScalar(k);
const ROSE = hex(0x8f8781), RTOP = hex(0xa39a92), LICHEN = hex(0x9a9c84), OLDLOG = hex(0x7b6f60), BONE = hex(0xc0b9a8), RUST = hex(0x5d4a40), DRUST = hex(0x3e342f), MOSSY = hex(0x66703f);
const blot = (x, y, z) => Math.sin(x * 1.7 + 2 * Math.sin(z * 0.9)) * Math.sin(z * 1.3 + 1.7 * Math.sin(y * 1.1 + x * 0.6)) * 0.5 + 0.5;
const stoneInk = (p, u) => ROSE.clone().lerp(RTOP, u).lerp(LICHEN, 0.45 * Math.max(0, blot(p.x, p.y, p.z) - 0.55) / 0.45).multiplyScalar(0.7 + 0.3 * Math.min(1, u * 3));
// a stone too big to be a cobble, standing on its foot at c: square-shouldered, whole, or the half of one the frost has opened
// (cut 1 or -1: which side of the crack; gap: half the crack at the top). ink(p, u): its colour, u 0 the foot .. 1 the top
const PROFILE = [[0, 0.95], [0.14, 1.02], [0.32, 1.03], [0.52, 0.98], [0.7, 0.88], [0.85, 0.7], [0.95, 0.42]];
export function bigStone(b, c, w, h, d, rng, ink = stoneInk, { yaw = 0, cut = 0, gap = 0.3, S = 22 } = {}) {
  const f = [rng(), rng(), rng(), rng()].map((v) => v * TAU), cy = Math.cos(yaw), sy = Math.sin(yaw), P = [], on = [];
  const add = (x, y, z) => { const open = gap * (0.45 + 0.55 * y), k = cut && x * cut < open; if (k) x = open * cut; on.push(k); P.push(V(c.x + x * cy + z * sy, c.y + y * h, c.z - x * sy + z * cy)); };
  for (const [y, r] of PROFILE) for (let k = 0; k < S; k++) {
    const a = (k / S) * TAU, C = Math.cos(a), s = Math.sin(a), sq = (Math.abs(C) ** 3 + Math.abs(s) ** 3) ** (-1 / 3), q = r * sq * (0.95 + 0.06 * Math.cos(2 * a + f[0] + y) + 0.05 * Math.cos(3 * a + f[1] - 2 * y) + 0.025 * Math.cos(7 * a + f[2]));
    add((C * q * w) / 2, y + (y > 0.3 ? 0.04 * Math.cos(a + f[3]) + 0.02 * Math.cos(3 * a + f[1]) : 0), (s * q * d) / 2);
  }
  add(0, 1, 0);
  const tri = [], R = PROFILE.length, N = P.map(() => V(0, 0, 0)), u = V(0, 0, 0), v = V(0, 0, 0);
  for (let i = 0; i + 1 < R; i++) for (let k = 0; k < S; k++) { const p = i * S + k, q = i * S + ((k + 1) % S); tri.push([p, p + S, q], [q, p + S, q + S]); }
  for (let k = 0; k < S; k++) tri.push([(R - 1) * S + k, R * S, (R - 1) * S + ((k + 1) % S)]);
  for (const t of tri) { const [A, B, C] = t.map((i) => P[i]); t.n = u.copy(B).sub(A).cross(v.copy(C).sub(A)).clone(); t.flat = t.every((i) => on[i]); if (!t.flat) for (const i of t) N[i].add(t.n); t.n.normalize(); }
  for (const n of N) n.normalize();
  for (const t of tri) for (const i of t) { const p = P[i], e = Math.max(0, Math.min(1, (p.y - c.y) / h)); b.vert(p, t.flat ? t.n : N[i], p.x, p.z, TILE.ROCK, t.flat ? ink(p, e * 0.6).multiplyScalar(0.8) : ink(p, e)); }
  return b;
}
const low = (c, pts) => Math.min(...pts.map(([x, z]) => c.G(x, z)));

function splitRock(b, c) {
  const { rng, G } = c, w = 5.4 + rng() * 1.8, h = 3.5 + rng() * 1.1, d = 4.2 + rng() * 1.2, g = low(c, [[0, 0], [w / 2, 0], [-w / 2, 0], [0, d / 2], [0, -d / 2]]) - 0.35;
  bigStone(b, V(0.12, g, 0), w, h, d, rng, stoneInk, { cut: 1, gap: 0.4 }); bigStone(b, V(-0.12, g - 0.22, 0.12), w * 0.94, h, d * 1.04, rng, stoneInk, { cut: -1, gap: 0.4 });
  for (const [x, z, s] of [[w * 0.62, d * 0.25, 1.5], [-w * 0.6, -d * 0.35, 1.15], [0.5, d * 0.72, 0.9]]) bigStone(b, V(x, G(x, z) - 0.2, z), s * 1.3, s * 0.75, s, rng, stoneInk, { yaw: rng() * TAU, S: 12 });
  return { solid: b.count, trees: [{ sp: 4, v: 0, x: 0, y: G(0, -d * 0.2) - 0.1, z: -d * 0.2, h: h + 2.6, yaw: rng() * TAU }] };
}
function gullRock(b, c) {
  const { rng, G, wl } = c, white = hex(0xd9d6cc), ink = (p, u) => { const k = (p.y - wl) / 1.2; return stoneInk(p, u).lerp(white, Math.max(0, Math.min(0.85, (k - 0.2) * 1.5 + 0.7 * (blot(p.x * 1.9, p.y, p.z * 2.3) - 0.5)))).multiplyScalar(k < 0.08 ? 0.62 : 1); };
  for (const [x, z, w, up, d, yaw] of [[0, 0, 8.4, 1.35, 3.8, 0.1], [4.4, 1.0, 3.4, 0.8, 2.4, 0.6], [-4.6, -0.8, 2.6, 0.45, 2, -0.3]]) { const y = Math.min(G(x, z), wl - 0.3) - 0.3; bigStone(b, V(x, y, z), w, wl + up - y, d, rng, ink, { yaw }); }
  return { solid: b.count };
}
// a boom's anchor from the log drives: round logs let into one another, filled with stone, an iron ring and its chain
function boomCrib(b, c) {
  const { rng, G, wl } = c, H = 1.4, lr = 0.17, y0 = low(c, [[0, 0], [H, H], [-H, -H], [H, -H], [-H, H]]) - 0.1, top = wl + 0.95, n = Math.ceil((top - y0) / (lr * 1.75));
  for (let k = 0; k < n; k++) for (const s of [-1, 1]) {
    if (k === n - 1 && s > 0) continue; // (a log of the last course gone)
    const y = top - (n - 1 - k) * lr * 1.75, e0 = H + 0.2 + rng() * 0.25, e1 = H + 0.2 + rng() * 0.25, t = OLDLOG.clone().multiplyScalar((0.85 + rng() * 0.25) * (y < wl + 0.1 ? 0.65 : 1));
    if (k % 2) timber(b, V(-e0, y, s * H), V(e1, y, s * H), lr * 1.05, lr, rng, t); else timber(b, V(s * H, y, -e0), V(s * H, y, e1), lr * 1.05, lr, rng, t);
  }
  for (let k = 0; k < 11; k++) { const a = k * 2.4, r = k < 7 ? 0.78 : 0.35, w = 0.75 + rng() * 0.35; cobble(b, V(Math.cos(a) * r, top - 0.42 + (k < 7 ? 0 : 0.24) + rng() * 0.1, Math.sin(a) * r), w, w * 0.62, w * 0.8, rng, granite(ROSE, k)); }
  const q = H + 0.04; timber(b, V(q, y0, q), V(q - 0.03, top + 0.75, q), 0.18, 0.15, rng, hex(0x665a4c));
  const eye = V(q + 0.2, top + 0.4, q + 0.2); b.cyl(V(q, top + 0.62, q), eye.clone().add(V(0, 0.18, 0)), 0.035, 0.035, 6, TILE.PLAIN, DRUST);
  b.tube(Array.from({ length: 15 }, (_, i) => { const a = (i / 14) * TAU; return eye.clone().add(V(Math.cos(a) * 0.12, Math.sin(a) * 0.17, -Math.cos(a) * 0.12)); }), 0.03, 6, TILE.PLAIN, RUST);
  for (let i = 0; i < 9; i++) { // long links, each a quarter turn from the last, down to the water
    const m = eye.clone().add(V(0.02 * i, -0.24 - i * 0.17, 0.02 * i)); if (m.y < wl - 0.25) break;
    const s = i % 2 ? V(0.05, 0, 0.05) : V(0.05, 0, -0.05); b.tube(Array.from({ length: 9 }, (_, j) => { const a = (j / 8) * TAU; return m.clone().addScaledVector(s, Math.cos(a)).add(V(0, Math.sin(a) * 0.11, 0)); }), 0.018, 5, TILE.PLAIN, i % 3 ? RUST : DRUST);
  }
  return { boxes: [{ x: 0, z: 0, yaw: 0, hx: H + 0.2, hz: H + 0.2, top }] };
}
// a bateau in the shallows: the keel, the posts, the frames and what is left of her planks, daylight between
function ribs(b, c) {
  const { rng, G, wl } = c, y0 = G(0, 0) + 0.05, wet = hex(0x6a6052), dry = hex(0x9d9686), top = wl + 1.05 - y0;
  const beam = (x) => 1.45 * (1 - 0.62 * (x / 4.6) ** 2), at = (x, s, u) => V(x, y0 + top * u, s * beam(x) * (u < 0.12 ? 0.5 + 2.8 * u : 0.8 + 0.36 * u)), tone = (y) => (y < wl + 0.08 ? wet : dry);
  timber(b, V(-4.5, y0, 0), V(4.4, y0 + 0.04, 0), 0.13, 0.13, rng, wet);
  for (const s of [-1, 1]) { const m = V(s * 4.75, y0 + top * 0.45, 0); timber(b, V(s * 4.2, y0, 0), m, 0.12, 0.11, rng, wet, { sides: 7 }); timber(b, m, V(s * 5.2, y0 + top * (s > 0 ? 1.45 : 1.1), 0.06), 0.11, 0.075, rng, dry, { sides: 7 }); }
  for (let i = 0; i < 10; i++) for (const s of [-1, 1]) {
    const x = -3.9 + i * 0.86, u = (0.72 + rng() * 0.32) * (s > 0 && i < 6 ? 0.4 + rng() * 0.55 : 1), P = [0, 0.12, u * 0.55, u].map((v, k) => (k ? at(x + 0.05 * k * (rng() - 0.5), s, v) : V(x, y0, 0)));
    for (let k = 1; k < 4; k++) b.cyl(P[k - 1], P[k], 0.068 - 0.006 * k, 0.062 - 0.006 * k, 7, TILE.WOOD, tone(P[k].y), { cap1: k === 3, capTile: TILE.END, capCol: dry });
  }
  for (const s of [-1, 1]) for (let r = 0; r < 5; r++) { // the strakes, each broken off at its own length
    const u = 0.16 + r * 0.17, x0 = s < 0 ? -1.4 + r * 0.75 + rng() * 0.8 : 1.7 + r * 0.3 + rng() * 0.5, x1 = 3.9 - rng() * 0.8 - (r > 3 ? rng() : 0); if ((r === 3 && s < 0) || x1 - x0 < 0.7) continue;
    const n = Math.max(2, Math.ceil((x1 - x0) / 0.6)), k = tone(y0 + top * u).clone().multiplyScalar(0.86 + rng() * 0.2);
    for (let i = 0; i < n; i++) { const a = x0 + ((x1 - x0) * i) / n, z = x0 + ((x1 - x0) * (i + 1)) / n, o = V(0, 0, s * 0.075), lo = at(a, s, u).add(o), hi = at(z, s, u).add(o), X1 = hi.clone().sub(lo), up = at((a + z) / 2, s, u + 0.13).sub(at((a + z) / 2, s, u)), L = X1.length(); X1.normalize(); const Y1 = up.clone().addScaledVector(X1, -up.dot(X1)).normalize(); b.box(lo.clone().lerp(hi, 0.5).addScaledVector(Y1, 0.11), X1, Y1, X1.clone().cross(Y1), L / 2 + 0.004, 0.11, 0.02, TILE.WOOD, k); }
  }
  return { boxes: [{ x: 0, z: 0, yaw: 0, hx: 3.3, hz: 1.35, top: y0 + top * 0.8 }, { x: 0, z: 0, yaw: 0, hx: 4.9, hz: 0.6, top: y0 + top }] };
}
// what is left of a cabin: the fieldstone chimney standing, the sill logs going back to moss
function chimney(b, c) {
  const { rng, G } = c, g = low(c, [[-1, -0.7], [1, -0.7], [-1, 0.7], [1, 0.7], [0, 0]]) - 0.15, clay = hex(0x776d60), soot = hex(0x2f2925), inks = [ROSE, RTOP, hex(0x9a8f88), hex(0xa5978d), hex(0x817770)], X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);
  const core = (x0, x1, y0, y1, z0, z1, k) => b.box(V((x0 + x1) / 2, g + (y0 + y1) / 2, (z0 + z1) / 2), X, Y, Z, (x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2, TILE.PLAIN, k);
  const stage = (y0, y1, wx, wz, row, hole) => {
    const hx = wx / 2 - 0.08, hz = wz / 2 - 0.08;
    if (hole) { core(-hx, -0.42, y0, y1, -hz, hz, clay); core(0.42, hx, y0, y1, -hz, hz, clay); core(-0.42, 0.42, y0, y1, -hz, -0.1, soot); core(-0.42, 0.42, 0.95, y1, -0.1, hz, soot); } else core(-hx, hx, y0, y1, -hz, hz, clay);
    for (const [ax, az, half, dep] of [[0, 1, wx, hz], [0, -1, wx, hz], [1, 0, wz, hx], [-1, 0, wz, hx]]) for (let y = y0; y < y1 - 0.04;) {
      let h = Math.min(row * (0.75 + rng() * 0.5), y1 - y); if (y1 - y - h < 0.12) h = y1 - y;
      for (let u = -half / 2; u < half / 2 - 0.04;) {
        let w = Math.min(h * (1.15 + rng() * 1.1), half / 2 - u); if (half / 2 - u - w < 0.18) w = half / 2 - u; const m = u + w / 2; u += w;
        if (hole && az > 0 && Math.abs(m) < 0.4 + w * 0.4 && y < 0.85) continue;
        cobble(b, V(ax * dep + az * m, g + y + h / 2, az * dep + ax * m), w * 1.06, h * 1.08, 0.34, rng, inks[Math.floor(rng() * 5)].clone().multiplyScalar(0.92 + rng() * 0.14), { yaw: Math.atan2(ax, az), tilt: 0.08 });
      }
      y += h;
    }
  };
  stage(0, 1.45, 2.0, 1.35, 0.42, true); stage(1.45, 1.95, 1.5, 1.1, 0.4, false); stage(1.95, 4.1 + rng() * 0.6, 0.98, 0.94, 0.38, false);
  cobble(b, V(0, g + 1.02, 0.62), 1.5, 0.32, 0.46, rng, RTOP, { yaw: 0.02, tilt: 0.02 }); cobble(b, V(0, g + 0.2, 0.98), 1.6, 0.2, 0.8, rng, ROSE, { yaw: 0.03, tilt: 0.02 }); // the long stone over the fire, the hearth
  for (let k = 0; k < 6; k++) { const x = (rng() - 0.5) * 3.6, z = (k % 2 ? -1 : 1) * (0.95 + rng() * 0.8), w = 0.28 + rng() * 0.28; cobble(b, V(x, G(x, z) + w * 0.12, z), w, w * 0.6, w * 0.8, rng, inks[k % 5], { tilt: 0.6 }); }
  const lay = (x0, z0, x1, z1, r, k, up = 0) => { const y0 = G(x0, z0) + r * 0.6 + up, y1 = G(x1, z1) + r * 0.6 + up, m = Math.max(0, G((x0 + x1) / 2, (z0 + z1) / 2) + r * 0.5 + up - (y0 + y1) / 2); timber(b, V(x0, y0 + m, z0), V(x1, y1 + m, z1), r, r * 0.9, rng, k, { bend: 0.04, end: k.clone().multiplyScalar(1.15) }); };
  lay(-2.4, 4.2, 2.7, 4.2, 0.17, MOSSY); lay(-2.4, 4.4, -2.4, 0.5, 0.17, OLDLOG); lay(2.4, 4.4, 2.4, 1.8, 0.16, MOSSY); lay(-2.4, 4.15, -0.2, 4.15, 0.15, OLDLOG, 0.3);
  timber(b, V(-1.6, G(-1.6, 3.6) + 0.08, 3.6), V(1.25, g + 1.5, 0.85), 0.09, 0.07, rng, OLDLOG, { bend: 0.05 }); // the ridge pole, come down against the hearth
  const s = V(1.5, G(1.5, 2.3) + 0.2, 2.3), sx = V(Math.cos(0.4), 0.18, Math.sin(0.4)).normalize(), sz = sx.clone().cross(Y).normalize(); b.box(s, sx, sz.clone().cross(sx), sz, 0.27, 0.2, 0.2, TILE.PLAIN, RUST); b.cyl(s, V(1.95, G(1.95, 3) + 0.08, 3), 0.07, 0.07, 8, TILE.PLAIN, DRUST, { cap1: true, capTile: TILE.PLAIN }); // its stove
  return { boxes: [{ x: 0, z: 0, yaw: 0, hx: 1.02, hz: 0.7, top: g + 4.6 }, ...[[0.15, 4.2, 2.55, 0.17], [-2.4, 2.45, 0.17, 1.95], [2.4, 3.1, 0.17, 1.3]].map(([x, z, hx, hz]) => ({ x, z, yaw: 0, hx, hz, top: G(x, z) + 0.3 }))] };
}
// a steam boiler the loggers walked away from: a quarter of its shell in the duff, its stack still up, a flywheel by it
function boiler(b, c) {
  const { rng, G } = c, R = 0.86, sl = Math.max(-0.16, Math.min(0.16, (G(2.4, 0) - G(-2.4, 0)) / 4.8)), ax = V(1, sl, 0).normalize(), up = V(-ax.y, ax.x, 0), Z = V(0, 0, 1), y = Math.min(...[-2.4, -1.2, 0, 1.2, 2.4].map((x) => G(x, 0) - sl * x)) + R * 0.72;
  const p = (x, u = 0, z = 0) => V(0, y, 0).addScaledVector(ax, x).addScaledVector(up, u).addScaledVector(Z, z), seam = [-2.3, -1.15, 0, 1.15, 2.3], round = (a, z, r0, r1, col, n = 20, o = {}) => b.cyl(a, z, r0, r1, n, TILE.PLAIN, col, { capTile: TILE.PLAIN, ...o });
  for (let i = 0; i < 4; i++) round(p(seam[i]), p(seam[i + 1]), R + (i % 2 ? 0 : 0.018), R + (i % 2 ? 0 : 0.018), RUST.clone().multiplyScalar(0.85 + rng() * 0.25), 20, { cap0: i === 0, cap1: i === 3 });
  for (const x of seam) { round(p(x - 0.07), p(x + 0.07), R + 0.04, R + 0.04, DRUST, 20, { cap0: true, cap1: true }); for (let k = 0; k < 14; k++) { const a = (k / 14) * TAU; b.box(p(x, Math.cos(a) * (R + 0.045), Math.sin(a) * (R + 0.045)), ax, up, Z, 0.022, 0.022, 0.022, TILE.PLAIN, RUST); } }
  round(p(2.3), p(2.5), R * 0.8, R * 0.45, RUST, 20, { cap1: true }); round(p(2.48), p(2.58), 0.34, 0.32, DRUST, 14, { cap1: true });
  round(p(0.5, R * 0.8), p(0.5, R + 0.5), 0.34, 0.32, RUST, 14); round(p(0.5, R + 0.5), p(0.5, R + 0.66), 0.32, 0.14, RUST, 14, { cap1: true }); round(p(1.75, R * 0.8), p(2.2, R + 2.9, 0.35), 0.24, 0.22, DRUST, 14, { cap1: true, capCol: hex(0x1d1613) }); // the dome, the stack
  b.box(p(-2.72, -0.05), ax, up, Z, 0.44, 0.88, 0.82, TILE.PLAIN, RUST.clone().multiplyScalar(0.9)); b.box(p(-3.17, -0.1), ax, up, Z, 0.012, 0.3, 0.38, TILE.PLAIN, hex(0x211915)); b.box(p(-3.42, -0.1, 0.42), ax, up, Z, 0.27, 0.3, 0.02, TILE.PLAIN, RUST); // the firebox, its door hanging open
  for (let k = 0; k < 6; k++) { const x = -2.3 + Math.floor(k / 2) * 1.9, z = (k % 2 ? 1 : -1) * (0.85 + rng() * 0.15), w = 0.4 + rng() * 0.35; cobble(b, V(x, G(x, z) + w * 0.14, z), w, w * 0.6, w * 0.8, rng, granite(ROSE, k)); }
  const n = V(0.1, 0.3, 1).normalize(), u = V(1, 0, 0).addScaledVector(n, -n.x).normalize(), v = n.clone().cross(u), m = V(-0.7, G(-0.7, 1.45) + 0.72, 1.4), at = (a, r) => m.clone().addScaledVector(u, Math.cos(a) * r).addScaledVector(v, Math.sin(a) * r);
  b.tube(Array.from({ length: 25 }, (_, i) => at((i / 24) * TAU, 0.82)), 0.06, 7, TILE.PLAIN, DRUST); b.cyl(m.clone().addScaledVector(n, -0.12), m.clone().addScaledVector(n, 0.12), 0.11, 0.11, 10, TILE.PLAIN, DRUST, { cap0: true, cap1: true, capTile: TILE.PLAIN }); for (let k = 0; k < 3; k++) b.cyl(at(k * 1.047, 0.8), at(k * 1.047 + Math.PI, 0.8), 0.032, 0.032, 6, TILE.PLAIN, RUST);
  return { boxes: [{ x: -0.35, z: 0, yaw: 0, hx: 2.85, hz: 0.85, top: y + R }, { x: -0.7, z: 1.4, yaw: 0, hx: 0.85, hz: 0.14, top: m.y + 0.8 }] };
}
// logs the lake has carried off and bleached and laid along the shore, one with its roots still on it
function driftwood(b, c) {
  const { rng, G } = c, lay = (x0, z0, x1, z1, r0, r1, k, bend) => { const y0 = G(x0, z0) + r0 * 0.7, y1 = G(x1, z1) + r1 * 0.7, m = Math.max(0, G((x0 + x1) / 2, (z0 + z1) / 2) + r0 * 0.6 - (y0 + y1) / 2); timber(b, V(x0, y0 + m, z0), V(x1, y1 + m, z1), r0, r1, rng, BONE.clone().multiplyScalar(k), { bend }); return V(x0, y0 + m, z0); };
  const root = lay(-3, -0.3, 3.1, 0.35, 0.24, 0.13, 0.95, 0.14); lay(-1.2, 0.75, 3.8, -0.5, 0.15, 0.08, 0.85, 0.12); lay(-2.2, -0.95, 1.2, -0.7, 0.12, 0.07, 1, 0.1); const solid = b.count;
  for (let k = 0; k < 7; k++) { const a = k * 0.9 + rng() * 0.4, L = 0.55 + rng() * 0.45, e = V(-0.35 - rng() * 0.3, Math.max(-0.1, Math.cos(a)) * L, Math.sin(a) * L); b.tube([root, root.clone().addScaledVector(e, 0.5).add(V(-0.08, 0.04, 0)), root.clone().add(e)], (t) => 0.1 * (1 - 0.8 * t), 6, TILE.WOOD, BONE.clone().multiplyScalar(0.8 + rng() * 0.2), { cap1: true }); }
  return { solid };
}
// a dead pine at the water's edge with an osprey's nest in its broken top
function ospreyTree(b, c) {
  const { rng, G } = c, h = 9.5 + rng() * 3, y = G(0, 0) - 0.4, lean = 0.35, k = hex(0x8f8a82), at = (t) => V(lean * t * t, y + (h + 0.4) * t, lean * 0.5 * t);
  b.tube([0, 0.05, 0.35, 0.7, 1].map(at), (t) => 0.27 * (1 - 0.55 * t) + 0.13 * Math.max(0, 1 - t * 12), 10, TILE.BARK, k, { cap1: true });
  for (let i = 0; i < 9; i++) { const t = 0.38 + i * 0.058, a = i * 2.4 + rng(), L = 0.5 + rng() * 1.1, p = at(t); b.tube([p, p.clone().add(V(Math.cos(a) * L * 0.6, 0.02, Math.sin(a) * L * 0.6)), p.clone().add(V(Math.cos(a) * L, 0.16 * L, Math.sin(a) * L))], (s) => 0.05 * (1 - 0.75 * s), 5, TILE.WOOD, k, { cap1: true }); }
  const top = at(1); for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.4; b.cyl(at(0.94), top.clone().add(V(Math.cos(a) * 0.6, 0.12, Math.sin(a) * 0.6)), 0.06, 0.04, 6, TILE.WOOD, k); }
  nest(b, top.clone().add(V(0, 0.02, 0)), 0.78, 0.62, rng, hex(0x5e5040));
  return { posts: [{ x: 0, z: 0, r: 0.3 }] };
}
// a piece of bog that let go of the shore: a low quaking mat, starved tamarack and spruce on it
function bogRaft(b, c) {
  const { rng, wl } = c, A = 5.2 + rng() * 1.6, B = A * 0.74, f = [rng() * TAU, rng() * TAU], N = 34, M = 8, rim = (a) => 0.92 + 0.07 * Math.cos(2 * a + f[0]) + 0.05 * Math.cos(5 * a + f[1]) + 0.025 * Math.cos(9 * a);
  const top = (x, z) => wl + 0.13 + 0.2 * blot(x * 1.3 + f[0], 0, z * 1.4) ** 2, rust = hex(0x7a4a34), olive = hex(0x65683a), sage = hex(0x7f8452), peat = hex(0x33281f), rings = [];
  rings.push(...[[0.93, -0.5], [0.99, -0.04]].map(([r, y]) => Array.from({ length: N }, (_, k) => { const a = (k / N) * TAU, q = rim(a) * r; return V(Math.cos(a) * A * q, wl + y, Math.sin(a) * B * q); })));
  for (let m = M; m >= 1; m--) rings.push(Array.from({ length: N }, (_, k) => { const a = (k / N) * TAU, q = rim(a) * (m / M) * 0.97, x = Math.cos(a) * A * q, z = Math.sin(a) * B * q; return V(x, m === M ? wl + 0.09 : top(x, z), z); }));
  skin(b, rings, null, V(0, top(0, 0), 0), (p) => (p.y < wl + 0.05 ? peat.clone() : olive.clone().lerp(sage, blot(p.x * 2.1, 1, p.z * 2.4)).lerp(rust, 0.75 * Math.max(0, blot(p.x * 1.1 + 4, 2, p.z * 1.5) - 0.5) * 2)));
  const trees = [], put = (sp, v, n, h0, h1, r) => { for (let i = 0; i < n; i++) { const a = rng() * TAU, q = Math.sqrt(rng()) * r, x = Math.cos(a) * A * q, z = Math.sin(a) * B * q; trees.push({ sp, v, x, y: top(x, z) - 0.08, z, h: h0 + rng() * (h1 - h0), yaw: rng() * TAU }); } };
  put(17, 0, 3, 2.2, 4, 0.6); put(25, 0, 4, 1.8, 3.6, 0.65); put(24, 0, 16, 0.35, 0.6, 0.85);
  return { solid: b.count, trees };
}
export const FINDS = { splitRock, gullRock, boomCrib, ribs, chimney, boiler, driftwood, ospreyTree, bogRaft };
