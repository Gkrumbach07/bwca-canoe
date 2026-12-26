// A small modelling kit, the Unity game's Clay brought over (its pack items are all made with it): you work in
// CENTIMETRES, facing the thing: x to your right, y up, z toward you. Round things turned on a wheel, lofts through
// rings, boxes with their edges off, outlines cut from a board, bars and straps along a way, and paint laid on the last
// loft. Coarser than the original (a thing here is a few hundred triangles: piles are merged as they change), smooth
// shaded inside a part and sharp past its crease, on the props' one atlas material (prop-kit.js), so it is no new
// program and no new draw.
//
// Paint and labels are laid on the facets as they are drawn (not on the ideal curve), a millimetre off them: nothing
// pokes through and nothing z-fights.
import * as THREE from 'three';
import { TILE, TILE_SIZE } from './prop-kit.js';

const PI = Math.PI, TAU = PI * 2, SRGB = THREE.SRGBColorSpace;
export const hex = (h) => new THREE.Color(h);
// (mixed as the eye sees them, in sRGB, as the original's were)
export function mix(a, b, k) { const p = a.getRGB({}, SRGB), q = b.getRGB({}, SRGB); return new THREE.Color().setRGB(p.r + (q.r - p.r) * k, p.g + (q.g - p.g) * k, p.b + (q.b - p.b) * k, SRGB); }
const NIGHT = hex(0x262836), DAY = hex(0xf6ecd2);
export const dark = (c, k = 0.25) => mix(c, NIGHT, k);
export const pale = (c, k = 0.3) => mix(c, DAY, k);
// 0..1, the same every time
export const hash = (a, b = 0, c = 0) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7 + 3.1) * 43758.5453; return s - Math.floor(s); };

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const off = (p, n, d) => [p[0] + n[0] * d, p[1] + n[1] * d, p[2] + n[2] * d];
const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
const round = (n) => (n >= 36 ? 16 : n >= 24 ? 12 : n >= 14 ? 8 : 6); // the sides asked for, as many as a small thing needs

export const P = (x, y, z = 0) => [x, y, z];
// a smooth way through points
export function way(per, closed, ...p) {
  per = Math.min(per, 3);
  const n = p.length, A = (k) => (closed ? p[((k % n) + n) % n] : p[Math.max(0, Math.min(n - 1, k))]), r = [];
  for (let k = 0; k < (closed ? n : n - 1); k++) for (let j = 0; j < per; j++) { const t = j / per, a = A(k - 1), q = A(k), s = A(k + 1), u = A(k + 2); r.push([0, 1, 2].map((i) => cr(a[i], q[i], s[i], u[i], t))); }
  if (!closed) r.push(p[n - 1]);
  return r;
}
export const hoop = (x, y, z, rx, ry, n = 12) => Array.from({ length: n }, (_, k) => [x + Math.cos((k / n) * TAU) * rx, y + Math.sin((k / n) * TAU) * ry, z]);
export const ring = (x, y, z, rx, rz, n = 14) => Array.from({ length: n }, (_, k) => [x + Math.cos((k / n) * TAU) * rx, y, z + Math.sin((k / n) * TAU) * rz]);
export const coil = (x, y0, y1, z, rx, rz, turns, per = 12) => { const n = Math.round(turns * per); return Array.from({ length: n + 1 }, (_, k) => { const f = k / n, a = f * turns * TAU; return [x + Math.cos(a) * rx, y0 + (y1 - y0) * f, z + Math.sin(a) * rz]; }); };

// a ring of a loft: [y, half width, half depth, squareness (2 an ellipse, 8 a box), x, z]
const ringOf = (r) => [r[0], r[1], r[2] ?? r[1], r[3] ?? 2, r[4] ?? 0, r[5] ?? 0];
function between(r, t) {
  const k = Math.max(0, Math.min(r.length - 2, Math.floor(t))), f = t - k, p = r[Math.max(0, k - 1)], q = r[k], s = r[k + 1], u = r[Math.min(r.length - 1, k + 2)];
  if (f === 0) return q;
  const o = q.map((_, i) => cr(p[i], q[i], s[i], u[i], f));
  o[1] = Math.max(0.001, o[1]); o[2] = Math.max(0.001, o[2]); o[3] = Math.max(1, o[3]);
  return o;
}
const onRing = (r, a) => { const c = Math.cos(a), s = Math.sin(a), e = 2 / r[3]; return [r[4] + r[1] * Math.sign(c) * Math.abs(c) ** e, r[0], r[5] + r[2] * Math.sign(s) * Math.abs(s) ** e]; };

export class Clay {
  constructor() {
    this.p = []; this.n = []; this.c = []; this.uv = []; this.t = []; this.k = []; this.part = 0; this.same = false; // (k: which part a corner is of; paint is of the part it lies on. For the pictures' ink, scripts/bake-icons.mjs)
    this.f = []; this.m = new THREE.Matrix4(); this.cell = TILE.PLAIN; this.grain = 'y'; this.crease = 42; this.skin = null; this.sides = 16;
    this.grip = null; // where a hand takes it, if the shape says so
  }
  // the next parts stand here, turned (degrees; z, then x, then y) and scaled; of this cell of the atlas, its grain along an axis
  at(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) { const d = PI / 180; this.m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx * d, ry * d, rz * d, 'YXZ')), new THREE.Vector3(s, s, s)); return this; }
  of(cell, grain = 'y') { this.cell = cell; this.grain = grain; return this; }

  // a face of the part being made: its corners in order, a colour, its uvs and normals if it knows them
  tri(a, b, c, col, uv = null, n = null) { this.f.push([a, b, c, col, uv, n]); }
  quad(a, b, c, d, col, uv = null, n = null) {
    this.tri(a, b, c, col, uv && [uv[0], uv[1], uv[2]], n && [n[0], n[1], n[2]]); this.tri(a, c, d, col, uv && [uv[0], uv[2], uv[3]], n && [n[0], n[2], n[3]]);
  }
  fan(w, col, down) { for (let k = 1; k < w.length - 1; k++) if (down) this.tri(w[0], w[k + 1], w[k], col); else this.tri(w[0], w[k], w[k + 1], col); }
  // the part done: its faces turned outward (or to face `facing`), smoothed, and set down where at() says
  close({ facing = null, crease = this.crease } = {}) {
    const F = this.f; this.f = []; if (!F.length) return this; if (!this.same) this.part++;
    const N = F.map(([a, b, c]) => cross(sub(b, a), sub(c, a))); // (its length: twice the area, so big faces lead)
    let turn = 0; const mid = F[0][0];
    F.forEach(([a], i) => { turn += facing ? dot(N[i], facing) : dot(N[i], sub(a, mid)); });
    if (turn < 0) F.forEach((f, i) => { [f[1], f[2]] = [f[2], f[1]]; if (f[4]) f[4] = [f[4][0], f[4][2], f[4][1]]; if (f[5]) f[5] = [f[5][0], f[5][2], f[5][1]]; N[i] = N[i].map((x) => -x); });
    const U = N.map(norm), key = (p) => `${Math.round(p[0] * 500)},${Math.round(p[1] * 500)},${Math.round(p[2] * 500)}`, at = new Map(), lim = Math.cos((crease * PI) / 180);
    F.forEach((f, i) => { if (!f[5]) for (let k = 0; k < 3; k++) { const q = key(f[k]), l = at.get(q); if (l) l.push(i); else at.set(q, [i]); } });
    const v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(this.m), [su, sv] = TILE_SIZE[this.cell], g = this.grain === 'x' ? 0 : this.grain === 'z' ? 2 : 1;
    F.forEach((f, i) => {
      if (Math.hypot(...N[i]) < 1e-7) return;
      const u = U[i], w = Math.abs(u[g]) > 0.8 ? [(g + 1) % 3, (g + 2) % 3] : [g, Math.abs(u[(g + 1) % 3]) > Math.abs(u[(g + 2) % 3]) ? (g + 2) % 3 : (g + 1) % 3];
      for (let k = 0; k < 3; k++) {
        const p = f[k]; let n = f[5] && f[5][k];
        if (!n) { n = [0, 0, 0]; for (const j of at.get(key(p))) if (dot(U[j], u) >= lim) n = off(n, N[j], 1); }
        v.set(p[0], p[1], p[2]).applyMatrix4(this.m); this.p.push(v.x, v.y, v.z);
        v.set(n[0], n[1], n[2]).applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z);
        const col = f[3]; this.c.push(col.r, col.g, col.b); this.t.push(this.cell); this.k.push(this.part);
        if (f[4]) this.uv.push(f[4][k][0] / 100 / su, f[4][k][1] / 100 / sv); else this.uv.push(p[w[0]] / 100 / su, p[w[1]] / 100 / sv);
      }
    });
    return this;
  }

  // --- round things: radius and height in pairs from the bottom up; an end not at the middle is closed flat
  lathe(col, sides, ...ry) {
    const S = round(sides), n = ry.length / 2, row = (k) => Array.from({ length: S }, (_, j) => [Math.cos((j / S) * TAU) * ry[k * 2], ry[k * 2 + 1], Math.sin((j / S) * TAU) * ry[k * 2]]);
    const R = Array.from({ length: n }, (_, k) => row(k)); this.sides = S;
    for (let k = 0; k < n - 1; k++) for (let j = 0; j < S; j++) {
      const i = (j + 1) % S, lo = ry[k * 2] > 1e-4, hi = ry[k * 2 + 2] > 1e-4;
      if (lo && hi) this.quad(R[k][j], R[k][i], R[k + 1][i], R[k + 1][j], col); else if (hi) this.tri(R[k][j], R[k + 1][i], R[k + 1][j], col); else if (lo) this.tri(R[k][j], R[k][i], R[k + 1][j], col);
    }
    if (ry[0] > 1e-3) this.fan(R[0], col, true);
    if (ry[n * 2 - 2] > 1e-3) this.fan(R[n - 1], col, false);
    return this.close();
  }
  ball(col, x, y, z, rx, ry = rx, rz = rx, sides = 20) {
    const S = sides > 12 ? 10 : 6, h = sides > 12 ? 5 : 3, A = (k, j) => { const u = (PI * k) / h, a = ((j % S) / S) * TAU, s = k === 0 || k === h ? 0 : Math.sin(u); return [x + Math.cos(a) * s * rx, y - Math.cos(u) * ry, z + Math.sin(a) * s * rz]; };
    for (let k = 0; k < h; k++) for (let j = 0; j < S; j++) if (k === 0) this.tri(A(0, 0), A(1, j + 1), A(1, j), col); else if (k === h - 1) this.tri(A(k, j), A(k, j + 1), A(h, 0), col); else this.quad(A(k, j), A(k, j + 1), A(k + 1, j + 1), A(k + 1, j), col);
    return this.close({ crease: 80 });
  }

  // --- a skin over rings, in smooth curves between them (per 1: straight). col: a colour, or (t, angle) → one (t 0 at the
  // first ring, 1 at the second; angle 0 to the right, pi/2 toward you)
  loft(col, around, per, ...r) {
    const S = round(around), pr = Math.min(per, 2), m = (r.length - 1) * pr, fn = typeof col === 'function' ? col : () => col; r = r.map(ringOf);
    const rows = Array.from({ length: m + 1 }, (_, k) => { const q = between(r, k / pr); return Array.from({ length: S }, (_, j) => onRing(q, (j / S) * TAU)); });
    for (let k = 0; k < m; k++) for (let j = 0; j < S; j++) { const i = (j + 1) % S; this.quad(rows[k][j], rows[k][i], rows[k + 1][i], rows[k + 1][j], fn((k + 0.5) / pr, ((j + 0.5) / S) * TAU)); }
    const small = (q) => q[1] < 0.02 && q[2] < 0.02;
    if (!small(r[0])) this.fan(rows[0], fn(0, PI / 2), true);
    if (!small(r[r.length - 1])) this.fan(rows[m], fn(r.length - 1.001, PI / 2), false);
    this.skin = { r, rows, S, pr, m, at: this.m.clone() };
    return this.close();
  }
  // a place on the last loft as it is drawn (its facets), and the way out of it
  on(t, a, d) {
    const { r, rows, S, pr, m } = this.skin, kf = Math.max(0, Math.min(m - 1e-4, t * pr)), jf = ((((a / TAU) * S) % S) + S) % S, k = Math.floor(kf), j = Math.floor(jf) % S, u = jf - Math.floor(jf), v = kf - k;
    const A = rows[k][j], B = rows[k][(j + 1) % S], C = rows[k + 1][(j + 1) % S], D = rows[k + 1][j];
    const p = u >= v ? [0, 1, 2].map((i) => A[i] + (B[i] - A[i]) * u + (C[i] - B[i]) * v) : [0, 1, 2].map((i) => A[i] + (D[i] - A[i]) * v + (C[i] - D[i]) * u);
    const T = r.length - 1.001, tt = Math.max(0, Math.min(T, t)), q = between(r, tt);
    let n = norm(cross(sub(onRing(between(r, Math.min(T, tt + 0.03)), a), onRing(between(r, Math.max(0, tt - 0.03)), a)), sub(onRing(q, a + 0.04), onRing(q, a - 0.04))));
    if (dot(n, sub(p, [q[4], q[0], q[5]])) < 0) n = n.map((x) => -x);
    return { p: off(p, n, d), n };
  }
  paint(fn) { const keep = this.m, cell = this.cell; this.m = this.skin.at; this.cell = TILE.PLAIN; this.same = true; fn(); this.same = false; this.m = keep; this.cell = cell; return this; }
  // paint on the last loft: a spot at t and angle, so far along and round
  dab(col, t, a, rt, ra, d = 0.1, sides = 7) {
    return this.paint(() => {
      const O = this.on(t, a, d * 1.3), w = Array.from({ length: sides }, (_, j) => this.on(t + Math.sin((j / sides) * TAU) * rt, a + Math.cos((j / sides) * TAU) * ra, d));
      for (let j = 0; j < sides; j++) { const q = w[j], s = w[(j + 1) % sides]; this.tri(O.p, q.p, s.p, col, null, [O.n, q.n, s.n]); }
      this.close({ facing: O.n });
    });
  }
  // everything between two heights and two angles (a band, a stripe, a label); tip > 0 narrows it to a point at its far
  // angle. Cut at the facets' own edges, so it lies flat on them
  patch(col, t0, t1, a0, a1, d = 0.1, tip = 0) {
    return this.paint(() => {
      const { S, pr } = this.skin, cut = (x0, x1, step) => { const lo = Math.min(x0, x1), hi = Math.max(x0, x1), l = [lo]; for (let k = Math.ceil(lo / step + 1e-3); k * step < hi - step * 0.02; k++) l.push(k * step); l.push(hi); return x0 > x1 ? l.reverse() : l; };
      const as = cut(a0, a1, TAU / S), ts = cut(t0, t1, 1 / pr), tm = (t0 + t1) / 2, A = (a, t) => this.on(tm + (t - tm) * (1 - tip * Math.abs((a - a0) / (a1 - a0))), a, d);
      const g = as.map((a) => ts.map((t) => A(a, t)));
      for (let i = 0; i < as.length - 1; i++) for (let j = 0; j < ts.length - 1; j++) { const q = [g[i][j], g[i + 1][j], g[i + 1][j + 1], g[i][j + 1]]; this.quad(...q.map((x) => x.p), col, null, q.map((x) => x.n)); }
      this.close({ facing: this.on(tm, (a0 + a1) / 2, 0).n });
    });
  }
  // a label on the last wheel-turned wall, of radius r: its middle turned by `mid`, at height y; half as wide as hw, as high as hh
  label(col, mid, y, r, hw, hh, d = 0.1) { const a = Math.asin(Math.min(1, hw / r)); return this.band(col, PI / 2 - mid - a, PI / 2 - mid + a, r + d, y - hh, y + hh); }
  band(col, a0, a1, r, y0, y1) {
    const st = TAU / this.sides, l = [a0]; for (let k = Math.ceil(a0 / st + 1e-3); k * st < a1 - 0.01; k++) l.push(k * st); l.push(a1);
    const q = l.map((a) => { const j = Math.floor(a / st), f = a / st - j, x = Math.cos(j * st) * (1 - f) + Math.cos((j + 1) * st) * f, z = Math.sin(j * st) * (1 - f) + Math.sin((j + 1) * st) * f; return [x * r, z * r, [Math.cos(a), 0, Math.sin(a)]]; });
    for (let k = 0; k < q.length - 1; k++) { const [a, b] = [q[k], q[k + 1]]; this.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], col, null, [a[2], b[2], b[2], a[2]]); }
    this.same = true; this.close({ facing: [Math.cos((a0 + a1) / 2), 0, Math.sin((a0 + a1) / 2)] }); this.same = false; return this;
  }

  // --- boxes and boards: a box about its middle, its edges taken off by r; an outline (x, y pairs) cut th thick about z
  box(col, x, y, z, w, h, d, r = 0) {
    r = Math.min(r, Math.min(w, h, d) * 0.45); const row = (i, yy) => { const a = w / 2 - i, b = d / 2 - i, e = r - i > 0.01 ? r * 0.6 : r * 0.3; return [[a, -b + e], [a, b - e], [a - e, b], [-a + e, b], [-a, b - e], [-a, -b + e], [-a + e, -b], [a - e, -b]].map(([p, q]) => [x + p, yy, z + q]); };
    let R;
    if (r < 0.28) { const c = (yy) => [[1, -1], [1, 1], [-1, 1], [-1, -1]].map(([i, j]) => [x + (i * w) / 2, yy, z + (j * d) / 2]); R = [c(y - h / 2), c(y + h / 2)]; }
    else R = [row(r * 0.6, y - h / 2), row(0, y - h / 2 + r * 0.6), row(0, y + h / 2 - r * 0.6), row(r * 0.6, y + h / 2)];
    const n = R[0].length; for (let k = 0; k < R.length - 1; k++) for (let j = 0; j < n; j++) this.quad(R[k][j], R[k][(j + 1) % n], R[k + 1][(j + 1) % n], R[k + 1][j], col);
    this.fan(R[0], col, true); this.fan(R[R.length - 1], col, false);
    return this.close({ crease: 52 });
  }
  slab(col, th, z, ...xy) {
    const p = []; for (let k = 0; k < xy.length; k += 2) p.push(new THREE.Vector2(xy[k], xy[k + 1])); if (THREE.ShapeUtils.isClockWise(p)) p.reverse();
    const F = p.map((q) => [q.x, q.y, z + th / 2]), B = p.map((q) => [q.x, q.y, z - th / 2]), n = p.length;
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(p, [])) { this.tri(F[i], F[j], F[k], col); this.tri(B[i], B[k], B[j], col); }
    for (let k = 0; k < n; k++) { const i = (k + 1) % n; this.quad(B[k], B[i], F[i], F[k], col); }
    return this.close();
  }
  // the same, the outline a smooth curve through the points
  cut(col, th, z, ...xy) { const p = []; for (let k = 0; k < xy.length; k += 2) p.push([xy[k], xy[k + 1], 0]); return this.slab(col, th, z, ...way(2, true, ...p).flatMap((q) => [q[0], q[1]])); }

  // --- lines: a round bar along a way, its radius r or r(0..1); flat: a strap, half as wide as r along `wide`
  tube(col, r, closed, p, { flat = false, wide = null, sides = 0 } = {}) {
    const R = typeof r === 'function' ? r : () => r, n = p.length, r0 = R(0.5), S = flat ? 4 : sides || (r0 < 0.25 ? 3 : r0 < 0.6 ? 4 : r0 < 1.2 ? 5 : 7), rows = [], len = [0]; let nor = null;
    for (let k = 0; k < n; k++) {
      const tan = norm(closed ? sub(p[(k + 1) % n], p[(k + n - 1) % n]) : sub(p[Math.min(n - 1, k + 1)], p[Math.max(0, k - 1)]));
      if (wide) nor = wide; else if (!nor) nor = Math.abs(tan[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      nor = norm(off(nor, tan, -dot(nor, tan))); const bi = cross(tan, nor), q = R(k / Math.max(1, n - 1));
      rows.push(flat ? [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => off(off(p[k], nor, i * q), bi, j * q * 0.2)) : Array.from({ length: S }, (_, j) => { const a = ((j + 0.5) / S) * TAU; return off(off(p[k], nor, Math.cos(a) * q), bi, Math.sin(a) * q); }));
      len.push(len[k] + Math.hypot(...sub(p[(k + 1) % n], p[k])));
    }
    const g = (TAU * r0) / S;
    for (let k = 0; k < (closed ? n : n - 1); k++) for (let j = 0; j < S; j++) { const k1 = (k + 1) % n, i = (j + 1) % S; this.quad(rows[k][j], rows[k][i], rows[k1][i], rows[k1][j], col, [[len[k], j * g], [len[k], (j + 1) * g], [len[k + 1], (j + 1) * g], [len[k + 1], j * g]]); }
    if (!closed && r0 >= 0.25) { this.fan(rows[0], col, true); this.fan(rows[n - 1], col, false); }
    return this.close({ crease: flat ? 60 : 88 });
  }
  strap(col, half, wide, p) { return this.tube(col, half, false, p, { flat: true, wide }); }

  // --- done: a geometry on the props' atlas (metres), turned by `frame` (below), its longest side `long` metres, or
  // drawn at `scale`; its foot at y = 0 and centred. { geo, grip }
  geometry({ frame = 'stand', long = 0, scale = 1, sx = 1, sy = 1, centre = true, parts = false } = {}) {
    const F = FRAMES[frame], m = new THREE.Matrix4().set(...F[0], 0, ...F[1], 0, ...F[2], 0, 0, 0, 0, 1), g = new THREE.BufferGeometry(), f = (a, n) => new THREE.Float32BufferAttribute(a, n);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('color', f(this.c, 3));
    g.setAttribute('aPropUv', f(this.uv, 2)); g.setAttribute('aPropTile', f(this.t, 1)); g.setAttribute('aOcc', f(new Float32Array(this.t.length).fill(1), 1));
    if (parts) g.setAttribute('aPart', f(this.k, 1));
    if (sx !== 1 || sy !== 1) m.multiply(new THREE.Matrix4().makeScale(sx, sy, sx));
    g.applyMatrix4(m); g.computeBoundingBox();
    const bb = g.boundingBox, s = bb.getSize(new THREE.Vector3()), k = long ? long / Math.max(s.x, s.y, s.z) : 0.01 * scale;
    const T = new THREE.Matrix4().makeScale(k, k, k); if (centre) T.multiply(new THREE.Matrix4().makeTranslation(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2));
    g.applyMatrix4(T); // (uniform: the normals stay unit)
    return { geo: g, grip: this.grip ? new THREE.Vector3(...this.grip).applyMatrix4(m).applyMatrix4(T) : null };
  }
}
// how a thing made upright is set down: standing; on its back with its top toward +x; on its back with its foot toward -z
// (its width along x); on its back upside down (a handle on top goes to -x); standing with its front toward +x; a fish on
// its side, its back toward +z
const FRAMES = {
  stand: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], lie: [[0, 1, 0], [0, 0, 1], [1, 0, 0]], flat: [[1, 0, 0], [0, 0, 1], [0, -1, 0]],
  down: [[0, -1, 0], [0, 0, 1], [-1, 0, 0]], front: [[0, 0, 1], [0, 1, 0], [-1, 0, 0]], fish: [[0, 1, 0], [0, 0, -1], [-1, 0, 0]],
};
