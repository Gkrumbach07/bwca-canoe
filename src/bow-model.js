// The bow's shape (2026-12-26, the hunt stream): built straight, then bent by the draw, so the limbs of a drawn bow really
// close and its string runs from tip to fingers to tip. Frame: y along the limbs, +x toward the target, the grip at 0.
//
//   BOWS[id]                    L (half length, m), brace (grip to string at rest), D (at full draw), v (m/s it sends an
//                               arrow at full draw), t (s to draw it)
//   bowParts(id)             →  { limbs, string } straight geometries of one's own (bent in place by bend)
//   bend(id, parts, dist)       the string `dist` m behind the grip (brace at rest .. D)
//   restBow(id)              →  one geometry, strung and at rest, lying as an item lies (item-models.js)
import * as THREE from 'three';
import { PropBuilder, TILE } from './prop-kit.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), C = (h) => new THREE.Color(h);
const sm = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
export const BOWS = {
  'bow:recurve': { L: 0.76, brace: 0.19, D: 0.67, v: 46, t: 0.95, flip: 0.75, zero: 16 },
  'bow:stick': { L: 0.68, brace: 0.15, D: 0.54, v: 26, t: 0.75, flip: 0, zero: 9 },
};
const N = 24;
// the limb's line for a curl k: N + 1 points [x, y, angle] from the grip to the tip
function curve(B, k) {
  const out = [[0, 0, 0]], h = B.L / N; let x = 0, y = 0;
  for (let i = 1; i <= N; i++) { const u = (i - 0.5) / N, th = k * Math.max(0, (u - 0.12) / 0.88) - B.flip * sm(0.7, 1, u); x -= Math.sin(th) * h; y += Math.cos(th) * h; out.push([x, y, th]); }
  return out;
}
const tables = {};
// the curl for each draw: the string keeps its length, so the tips come in as it goes back (worked out once, 33 steps)
function table(id) {
  if (tables[id]) return tables[id];
  const B = BOWS[id], solve = (f) => { let a = 0, b = 3.2; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (f(m) > 0) a = m; else b = m; } return (a + b) / 2; };
  const k0 = solve((k) => B.brace + curve(B, k)[N][0]), S = curve(B, k0)[N][1], T = [];
  for (let i = 0; i <= 32; i++) { const d = B.brace + (B.D - B.brace) * (i / 32); T.push(curve(B, i ? solve((k) => { const e = curve(B, k)[N]; return Math.hypot(d + e[0], e[1]) - S; }) : k0)); }
  return (tables[id] = T);
}
export function bowParts(id, fat = 1) { // (fat: its icon's, or it would be a hair)
  const B = BOWS[id], b = new PropBuilder(), s = new PropBuilder(), stick = id === 'bow:stick', n = 33;
  const pts = Array.from({ length: n }, (_, i) => V(0, -B.L + (2 * B.L * i) / (n - 1), 0));
  const maple = C(0xb06f38), dark = C(0x4a2a1a), pale = C(0xd8c092), grip = C(0x2b2320), bark = C(0x6b5d50), wrap = C(0xc9b98a);
  if (stick) b.tube(pts, (t) => 0.0135 - 0.007 * Math.abs(2 * t - 1), 6, TILE.BARK, (p) => { const u = Math.abs(p.y) / B.L; return u > 0.93 || (u > 0.1 && u < 0.16) ? wrap : u < 0.1 ? grip : bark; }, { cap0: true, cap1: true });
  else {
    b.tube(pts, (t) => { const u = Math.abs(2 * t - 1); return u < 0.1 ? 0.0165 : u < 0.22 ? 0.022 : u < 0.28 ? 0.019 : 0.0175 - 0.008 * u; }, 8, TILE.WOOD, (p) => { const u = Math.abs(p.y) / B.L; return u < 0.13 ? grip : u < 0.26 ? dark : u < 0.32 ? pale : u > 0.94 ? pale : maple; }, { cap0: true, cap1: true });
  }
  const limbs = b.build();
  if (!stick) { const P = limbs.getAttribute('position'); for (let i = 0; i < P.count; i++) { const u = Math.abs(P.getY(i)) / B.L; P.setX(i, P.getX(i) * (u < 0.24 ? 1.15 : 0.5)); } }
  if (fat !== 1) { const P = limbs.getAttribute('position'); for (let i = 0; i < P.count; i++) P.setXYZ(i, P.getX(i) * fat, P.getY(i), P.getZ(i) * fat); }
  s.tube([V(0, -1, 0), V(0, 0, 0), V(0, 1, 0)], 0.0021, 4, TILE.PLAIN, C(0xe6dfcc));
  const string = s.build();
  for (const g of [limbs, string]) { g.userData.p0 = g.getAttribute('position').array.slice(); g.userData.n0 = g.getAttribute('normal').array.slice(); g.boundingSphere = new THREE.Sphere(V(), 1.1); }
  return { limbs, string, at: -1 };
}
export function bend(id, parts, dist, fat = 1) { // fat: the string that much thicker (never under a pixel, or it would break into dots)
  const B = BOWS[id], T = table(id), d = Math.min(B.D, Math.max(B.brace, dist)); if (Math.abs(d - parts.at) < 5e-4 && Math.abs(fat - (parts.fat || 0)) < 0.05 * fat) return;
  parts.at = d; parts.fat = fat;
  const f = ((d - B.brace) / (B.D - B.brace)) * 32, i0 = Math.min(31, Math.floor(f)), w = f - i0, K0 = T[i0], K1 = T[i0 + 1];
  const at = (u, j) => { const q = Math.min(N - 1e-6, u * N), m = Math.floor(q), r = q - m, mix = (K) => K[m][j] + (K[m + 1][j] - K[m][j]) * r; return mix(K0) * (1 - w) + mix(K1) * w; };
  let P = parts.limbs.getAttribute('position'), Q = parts.limbs.getAttribute('normal'), p0 = parts.limbs.userData.p0, n0 = parts.limbs.userData.n0;
  for (let i = 0; i < P.count; i++) {
    const x = p0[i * 3], y = p0[i * 3 + 1], sg = y < 0 ? -1 : 1, u = Math.min(1, Math.abs(y) / B.L), cx = at(u, 0), cy = at(u, 1), th = at(u, 2), c = Math.cos(th), s = Math.sin(th);
    P.setXYZ(i, cx + x * c, sg * (cy + x * s), p0[i * 3 + 2]);
    const nx = n0[i * 3], ny = n0[i * 3 + 1] * sg; Q.setXYZ(i, nx * c - ny * s, sg * (nx * s + ny * c), n0[i * 3 + 2]);
  }
  P.needsUpdate = Q.needsUpdate = true;
  const tx = at(1, 0), ty = at(1, 1); P = parts.string.getAttribute('position'); p0 = parts.string.userData.p0;
  for (let i = 0; i < P.count; i++) { const y = p0[i * 3 + 1], u = Math.abs(y); P.setXYZ(i, -d + (tx + d) * u + p0[i * 3] * fat, Math.sign(y) * ty * u, p0[i * 3 + 2] * fat); }
  P.needsUpdate = true;
}
export function restBow(id, fat = 1) {
  const parts = bowParts(id, fat), b = new PropBuilder(); bend(id, parts, BOWS[id].brace, fat);
  // limbs along x, the flat of it on the ground: (x, y, z) → (y, z, x)
  const M = new THREE.Matrix4().set(0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1);
  for (const g of [parts.limbs, parts.string]) { g.applyMatrix4(M); b.addBuilt(g); g.dispose(); }
  return b.build();
}
