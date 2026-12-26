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
