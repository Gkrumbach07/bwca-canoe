// The people's bodies: the Unity game's BodyMesh and Clay (People/BodyMesh.cs, Clay.cs) on this game's 27-bone paddler
// (figure.js): one garment after another out of clay (round shapes that melt into each other, signed distances), each
// meshed on a grid with true normals and cut along clean lines (a hem, a cuff, an open coat), all of it one skinned mesh
// with vertex colours: a single draw on the figures' own material. Plain arithmetic on typed arrays, no three: it runs in
// people-worker.js. The clay is worked in the original's frame (x to their right, y up, z ahead) in the paddler's bind
// pose, and turned to the paddler's (x ahead, z right) as it is put in.
//
// What the original's shader painted (seams, buttons, braces, plaid) is cut into the mesh: the triangles split along the
// mark's edges and coloured, so it lies in the cloth, crisp, and nothing is a hair off it to flicker. The far mesh has none.

export const BONES = ['root', 'spine', 'chest', 'neck', 'head', 'clavL', 'armL', 'elbowL', 'foreL', 'twistL', 'handL', 'clavR', 'armR', 'elbowR', 'foreR', 'twistR', 'handR',
  'thighL', 'kneeL', 'shinL', 'footL', 'toeL', 'thighR', 'kneeR', 'shinR', 'footR', 'toeR']; // (figure.js's order)
const B = Object.fromEntries(BONES.map((n, i) => [n, i]));
const LIMB = (s) => { const k = s < 0 ? 'L' : 'R'; return { clav: B['clav' + k], arm: B['arm' + k], elbow: B['elbow' + k], fore: B['fore' + k], twist: B['twist' + k], hand: B['hand' + k], thigh: B['thigh' + k], knee: B['knee' + k], shin: B['shin' + k], foot: B['foot' + k], toe: B['toe' + k] }; };
const BL = LIMB(-1), BR = LIMB(1);
// the paddler's measures (figure.js bindPositions)
const SHX = 0.185, SHY = 1.425, UPPER = 0.315, FORE = 0.265, ARM = UPPER + FORE, HIPX = 0.098, HIPY = 0.925, KNEEY = 0.5, ANKLE = 0.085, HEAD = 1.508, WAIST = 1.0;
const AL = Math.hypot(1, 0.24), AX = 0.24 / AL, AY = -1 / AL; // the arm's way in the bind pose: out and down

const { abs, max, min, sqrt, sin, cos, exp, atan2, PI, ceil, round, hypot } = Math;
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x), lerp = (a, b, t) => a + (b - a) * clamp01(t);
const ease = (a, b, x) => { const u = clamp01((x - a) / (b - a)); return u * u * (3 - 2 * u); };
export const shade = (c, k) => (min(255, round(((c >> 16) & 255) * k)) << 16) | (min(255, round(((c >> 8) & 255) * k)) << 8) | min(255, round((c & 255) * k));
const blend = (a, b, k) => (round(lerp((a >> 16) & 255, (b >> 16) & 255, k)) << 16) | (round(lerp((a >> 8) & 255, (b >> 8) & 255, k)) << 8) | round(lerp(a & 255, b & 255, k));
const LIN = new Float32Array(256).map((_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });

// --- the clay --------------------------------------------------------------------------------------------------------
class Clay {
  constructor(grow = 0) { this.q = []; this.grow = grow; }
  rod(ax, ay, az, bx, by, bz, r1, r2, k = 0.03) { const x = bx - ax, y = by - ay, z = bz - az; this.q.push([0, ax, ay, az, x, y, z, r1, r2, k, 1 / max(1e-8, x * x + y * y + z * z)]); return this; }
  ball(x, y, z, rx, ry, rz, k = 0.03) { this.q.push([1, x, y, z, 1 / rx, 1 / ry, 1 / rz, min(rx, ry, rz), 0, k, 0]); return this; }
  block(x, y, z, hx, hy, hz, r, k = 0.01) { this.q.push([2, x, y, z, hx - r, hy - r, hz - r, r, 0, k, 0]); return this; }
  add(c) { this.q.push(...c.q); return this; }
  at(px, py, pz) {
    let d = 1e3; const Q = this.q;
    for (let n = 0; n < Q.length; n++) {
      const q = Q[n], x = px - q[1], y = py - q[2], z = pz - q[3]; let e;
      if (q[0] === 0) { const t = clamp01((x * q[4] + y * q[5] + z * q[6]) * q[10]), u = x - q[4] * t, v = y - q[5] * t, w = z - q[6] * t; e = sqrt(u * u + v * v + w * w) - (q[7] + (q[8] - q[7]) * t); }
      else if (q[0] === 1) { const u = x * q[4], v = y * q[5], w = z * q[6], k0 = sqrt(u * u + v * v + w * w), a = u * q[4], b = v * q[5], c = w * q[6], k1 = sqrt(a * a + b * b + c * c); e = k1 < 1e-5 ? -q[7] : (k0 * (k0 - 1)) / k1; }
      else { const u = abs(x) - q[4], v = abs(y) - q[5], w = abs(z) - q[6], a = u > 0 ? u : 0, b = v > 0 ? v : 0, c = w > 0 ? w : 0, m = max(u, v, w); e = sqrt(a * a + b * b + c * c) + (m < 0 ? m : 0) - q[7]; }
      const k = q[9], g = d - e, h = k - (g < 0 ? -g : g); d = g > 0 ? e : d; if (h > 0) d -= ((h * h) / k) * 0.25;
    }
    return d - this.grow;
  }
  slope(x, y, z, o) { const e = 0.0012; o[0] = (this.at(x + e, y, z) - this.at(x - e, y, z)) / (2 * e); o[1] = (this.at(x, y + e, z) - this.at(x, y - e, z)) / (2 * e); o[2] = (this.at(x, y, z + e) - this.at(x, y, z - e)) / (2 * e); }
  // the lump's skin inside a box [x0, x1, y0, y1, z0, z1], on a grid of cell metres; cut: what is above 0 is cut away
  mesh(b, cell, cut = null) {
    const nx = ceil((b[1] - b[0]) / cell) + 1, ny = ceil((b[3] - b[2]) / cell) + 1, nz = ceil((b[5] - b[4]) / cell) + 1, [ox, , oy, , oz] = b, sy = nx, sz = nx * ny, G = 4;
    const v = new Float32Array(nx * ny * nz), at = new Int32Array(nx * ny * nz).fill(-1), s = new Skin(), g = [0, 0, 0], O = [0, 1, sy, sy + 1, sz, sz + 1, sz + sy, sz + sy + 1];
    for (let k0 = 0; k0 < nz; k0 += G) for (let j0 = 0; j0 < ny; j0 += G) for (let i0 = 0; i0 < nx; i0 += G) {
      const m = this.at(ox + (i0 + 1.5) * cell, oy + (j0 + 1.5) * cell, oz + (k0 + 1.5) * cell), far = abs(m) > cell * G * 2.2, k1 = min(nz, k0 + G), j1 = min(ny, j0 + G), i1 = min(nx, i0 + G);
      for (let k = k0; k < k1; k++) for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) v[(k * ny + j) * nx + i] = far ? m : this.at(ox + i * cell, oy + j * cell, oz + k * cell);
    }
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const c = (k * ny + j) * nx + i; let mask = 0; for (let n = 0; n < 8; n++) if (v[c + O[n]] < 0) mask |= 1 << n;
      if (mask === 0 || mask === 255) continue;
      let x = 0, y = 0, z = 0, hits = 0;
      for (let n = 0; n < 8; n++) for (let ax = 0; ax < 3; ax++) {
        const m = n | (1 << ax); if (m === n) continue; const p = v[c + O[n]], q = v[c + O[m]]; if (p < 0 === q < 0) continue;
        const t = p / (p - q); x += (n & 1) + (ax === 0 ? t : 0); y += ((n >> 1) & 1) + (ax === 1 ? t : 0); z += ((n >> 2) & 1) + (ax === 2 ? t : 0); hits++;
      }
      x = ox + (i + x / hits) * cell; y = oy + (j + y / hits) * cell; z = oz + (k + z / hits) * cell;
      for (let n = 0; n < 2; n++) { this.slope(x, y, z, g); const gg = g[0] * g[0] + g[1] * g[1] + g[2] * g[2]; if (gg < 1e-6) break; let f = this.at(x, y, z) / gg; const l = abs(f) * sqrt(gg); if (l > cell * 0.6) f *= (cell * 0.6) / l; x -= g[0] * f; y -= g[1] * f; z -= g[2] * f; }
      this.slope(x, y, z, g); at[c] = s.vert(x, y, z, g[0], g[1], g[2]);
    }
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const c = (k * ny + j) * nx + i, a = v[c] < 0;
      if (a !== v[c + 1] < 0) s.quad(at[c], at[c - sy], at[c - sy - sz], at[c - sz]);
      if (a !== v[c + sy] < 0) s.quad(at[c], at[c - 1], at[c - 1 - sz], at[c - sz]);
      if (a !== v[c + sz] < 0) s.quad(at[c], at[c - 1], at[c - 1 - sy], at[c - sy]);
    }
    if (cut) s.cut(cut); return s;
  }
}

// A smooth surface being made: places, normals, triangles, and each triangle's paint (-1: the garment's own colour).
class Skin {
  constructor() { this.v = []; this.n = []; this.i = []; this.k = []; }
  vert(x, y, z, a, b, c) { const l = sqrt(a * a + b * b + c * c) || 1; this.v.push(x, y, z); this.n.push(a / l, b / l, c / l); return this.v.length / 3 - 1; }
  tri(a, b, c, k = -1) { if (a === b || b === c || a === c) return; this.i.push(a, b, c); this.k.push(k); }
  quad(a, b, c, d) {
    if (a < 0 || b < 0 || c < 0 || d < 0) return; const v = this.v, D = (p, q) => (v[p * 3] - v[q * 3]) ** 2 + (v[p * 3 + 1] - v[q * 3 + 1]) ** 2 + (v[p * 3 + 2] - v[q * 3 + 2]) ** 2;
    if (D(a, c) <= D(b, d)) { this.tri(a, b, c); this.tri(a, c, d); } else { this.tri(a, b, d); this.tri(b, c, d); }
  }
  mid(a, b, t) { const v = this.v, n = this.n, f = (r, o) => r[a * 3 + o] + (r[b * 3 + o] - r[a * 3 + o]) * t; return this.vert(f(v, 0), f(v, 1), f(v, 2), f(n, 0), f(n, 1), f(n, 2)); }
  // where f crosses 0 between two corners (f need not be straight)
  cross(f, a, b, da, db) {
    const v = this.v, ax = v[a * 3], ay = v[a * 3 + 1], az = v[a * 3 + 2], x = v[b * 3] - ax, y = v[b * 3 + 1] - ay, z = v[b * 3 + 2] - az; let lo = 0, hi = 1; void da;
    for (let k = 0; k < 9; k++) { const m = (lo + hi) / 2; if (f(ax + x * m, ay + y * m, az + z * m) > 0 === db > 0) hi = m; else lo = m; }
    return (lo + hi) / 2;
  }
  cut(f) {
    const n = this.v.length / 3, d = new Float32Array(n), I = this.i, K = this.k, made = new Map(); for (let k = 0; k < n; k++) d[k] = f(this.v[k * 3], this.v[k * 3 + 1], this.v[k * 3 + 2]);
    this.i = []; this.k = [];
    const on = (a, b) => { if (a > b) { const x = a; a = b; b = x; } const key = a * 1048576 + b; let m = made.get(key); if (m === undefined) { m = this.mid(a, b, this.cross(f, a, b, d[a], d[b])); made.set(key, m); } return m; };
    for (let t = 0; t < I.length; t += 3) {
      let a = I[t], b = I[t + 1], c = I[t + 2]; const k = K[t / 3], o = (d[a] > 0) + (d[b] > 0) + (d[c] > 0);
      if (o === 3) continue; if (!o) { this.tri(a, b, c, k); continue; }
      while (d[a] > 0 !== (o === 1)) { const x = a; a = b; b = c; c = x; }
      if (o === 1) { const p = on(a, b), q = on(c, a); this.tri(p, b, c, k); this.tri(p, c, q, k); } else { while (d[a] > 0) { const x = a; a = b; b = c; c = x; } this.tri(a, on(a, b), on(c, a), k); }
    }
  }
  // every triangle split along f = 0, where near(x, y, z) says so (judged on the edge, so both its sides are split alike and
  // no crack opens). bend: f is not straight, look for the crossing
  split(f, near = null, bend = false) {
    const n = this.v.length / 3, d = new Float32Array(n), I = this.i, K = this.k, made = new Map(), v = this.v; for (let k = 0; k < n; k++) d[k] = f(v[k * 3], v[k * 3 + 1], v[k * 3 + 2]);
    let any = false; const on = (a, b) => {
      if (d[a] > 0 === d[b] > 0) return -1; if (a > b) { const x = a; a = b; b = x; } const key = a * 1048576 + b; let m = made.get(key);
      if (m === undefined) {
        const t = bend ? this.cross(f, a, b, d[a], d[b]) : d[a] / (d[a] - d[b]), x = v[a * 3] + (v[b * 3] - v[a * 3]) * t, y = v[a * 3 + 1] + (v[b * 3 + 1] - v[a * 3 + 1]) * t, z = v[a * 3 + 2] + (v[b * 3 + 2] - v[a * 3 + 2]) * t;
        m = near && !near(x, y, z) ? -1 : t < 1e-4 ? a : t > 1 - 1e-4 ? b : this.mid(a, b, t); made.set(key, m);
      }
      return m;
    };
    const i2 = [], k2 = [], put = (a, b, c, k) => { if (a !== b && b !== c && a !== c) { i2.push(a, b, c); k2.push(k); } };
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t], b = I[t + 1], c = I[t + 2], k = K[t / 3], ab = on(a, b), bc = on(b, c), ca = on(c, a), m = (ab >= 0) + (bc >= 0) + (ca >= 0);
      if (!m) { i2.push(a, b, c); k2.push(k); continue; } any = true;
      if (m === 1) { if (ab >= 0) { put(a, ab, c, k); put(ab, b, c, k); } else if (bc >= 0) { put(a, b, bc, k); put(a, bc, c, k); } else { put(a, b, ca, k); put(b, c, ca, k); } continue; }
      if (ab < 0) { put(c, ca, bc, k); put(ca, a, bc, k); put(a, b, bc, k); } else if (bc < 0) { put(a, ab, ca, k); put(ab, b, ca, k); put(b, c, ca, k); } else { put(b, bc, ab, k); put(bc, c, ab, k); put(c, a, ab, k); }
    }
    if (any) { this.i = i2; this.k = k2; }
  }
  // the triangles whose middle fits take a colour (fn: x, y, z, the normal's z, the paint now -> a colour or null)
  paint(fn) { const { i: I, v, n, k: K } = this; for (let t = 0; t < K.length; t++) { const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3, r = fn((v[a] + v[b] + v[c]) / 3, (v[a + 1] + v[b + 1] + v[c + 1]) / 3, (v[a + 2] + v[b + 2] + v[c + 2]) / 3, n[a + 2] + n[b + 2] + n[c + 2], K[t]); if (r != null) K[t] = r; } }
  // a line painted on the front (face 1) or the back (-1), square at its ends; ax ay to bx by as seen from the front
  line(face, ax, ay, bx, by, half, col) {
    let ux = bx - ax, uy = by - ay; const l = hypot(ux, uy) || 1; ux /= l; uy /= l; const A = (x, y) => (x - ax) * ux + (y - ay) * uy, S = (x, y) => (x - ax) * -uy + (y - ay) * ux, w = half + 0.004, side = (z) => (z + 0.01) * face > 0;
    for (const e of [0, l]) this.split((x, y) => A(x, y) - e, (x, y, z) => side(z) && abs(S(x, y)) < w);
    for (const h of [-half, half]) this.split((x, y) => S(x, y) - h, (x, y, z) => { const a = A(x, y); return side(z) && a > -0.004 && a < l + 0.004; });
    this.paint((x, y, z, nz) => { const a = A(x, y); return side(z) && nz * face > 0 && a > 0 && a < l && abs(S(x, y)) < half ? col : null; });
  }
  dot(cx, cy, r, col) {
    const D = [0, PI / 3, (2 * PI) / 3].map((a) => [cos(a), sin(a)]), w = r * 1.4;
    for (const [c, s] of D) for (const g of [-1, 1]) this.split((x, y) => (x - cx) * c + (y - cy) * s - g * r, (x, y, z) => z > 0 && hypot(x - cx, y - cy) < w);
    this.paint((x, y, z, nz) => (z > 0 && nz > 0 && D.every(([c, s]) => abs((x - cx) * c + (y - cy) * s) < r) ? col : null));
  }
  // a thin plate over u, v in 0..1 with both its sides and its rim (a brim, a bill, a collar)
  static plate(at, thick, across, along, closed = false) {
    const s = new Skin(), w = across + 1, sub = (a, b) => [(a[0] - b[0]) * 100, (a[1] - b[1]) * 100, (a[2] - b[2]) * 100], X = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const up = (u, v) => { const e = 0.004, n = X(sub(at(min(1, u + e), v), at(max(0, u - e), v)), sub(at(u, min(1, v + e)), at(u, max(0, v - e)))), l = hypot(...n) || 1, g = n[1] < 0 ? -1 : 1; return n.map((q) => (q * g) / l); };
    for (const g of [1, -1]) {
      const o = s.v.length / 3; for (let j = 0; j <= along; j++) for (let i = 0; i < w; i++) { const p = at(i / across, j / along), n = up(i / across, j / along), t = (thick / 2) * g; s.vert(p[0] + n[0] * t, p[1] + n[1] * t, p[2] + n[2] * t, n[0] * g, n[1] * g, n[2] * g); }
      for (let j = 0; j < along; j++) for (let i = 0; i < across; i++) { const c = o + j * w + i; s.quad(c, c + 1, c + 1 + w, c + w); }
    }
    const V = (i) => s.v.slice(i * 3, i * 3 + 3), mid = at(0.5, 0);
    const rim = (...q) => { const p = q.map(V); let n = X(sub(p[1], p[0]), sub(p[3], p[0])); if (n[0] * (p[0][0] - mid[0]) + n[1] * (p[0][1] - mid[1]) + n[2] * (p[0][2] - mid[2]) < 0) n = n.map((x) => -x); s.quad(...p.map((r) => s.vert(...r, ...n))); };
    const h = (along + 1) * w; for (let i = 0; i < across; i++) { const c = along * w + i; rim(c, c + 1, c + 1 + h, c + h); }
    if (!closed) for (let j = 0; j < along; j++) for (const c of [j * w, j * w + across]) rim(c, c + w, c + w + h, c + h);
    return s;
  }
}

// --- the weights: up to four shares, summing to one ------------------------------------------------------------------
// the trunk's height, as figure.js torsoWeights
function trunkW(x, y, k, out) {
  const t1 = ease(0.96, 1.12, y), t2 = ease(1.1, 1.27, y), t3 = ease(1.47, 1.535, y), t4 = ease(1.565, 1.615, y), sh = ease(1.32, 1.42, y) * (1 - t3) * ease(0.07, 0.15, abs(x)), c = t2 * (1 - t3);
  out.push(B.root, k * (1 - t1), B.spine, k * t1 * (1 - t2), B.chest, k * c * (1 - 0.55 * sh), B.neck, k * t3 * (1 - t4), B.head, k * t4);
  if (sh > 0) out.push(x < 0 ? BL.clav : BR.clav, k * c * 0.55 * sh);
  return out;
}
function armW(b, t, k, out) { const e = ease(0.2, UPPER, t), f = ease(UPPER, 0.42, t), w = ease(0.43, 0.54, t); out.push(b.arm, k * (1 - e), b.elbow, k * e * (1 - f), b.fore, k * f * (1 - w), b.twist, k * f * w); return out; }
const armT = (x, y) => { const s = x < 0 ? -1 : 1; return (x - SHX * s) * AX * s + (y - SHY) * AY; };

// --- a person --------------------------------------------------------------------------------------------------------
class Builder {
  constructor(look, fine) {
    this.l = { broad: 1, deep: 1, belly: 0, hips: 0, arms: 1, head: 1, woman: false, skin: 0xc98f6b, hair: 0x5a4030, shirt: 0x6a7a5a, pants: 0x4a4c50, boot: 0x5a3b28, belt: 0x4a3527, hairs: 'short', beard: null, hats: null, over: null, overCol: 0x6b5236, hat: 0x3a4a5a, hatFront: 0, band: 0x2b2a33, braces: 0, plaid: 0, sleeves: 'long', pfd: 0xb0402a, badge: 0, ...look };
    this.fine = fine; this.cell = fine ? 0.0215 : 0.036; this.P = []; this.N = []; this.C = []; this.SI = []; this.SW = []; this.I = [];
  }
  // a garment in: its colour, how it hangs on the bones, where it stands (a function of its own places)
  put(s, col, weigh, place = null, ao = 1) {
    const { l } = this, map = new Map(), nv = s.v.length / 3, idx = [], q = [0, 0, 0, 0, 0, 0]; void l;
    for (let t = 0; t < s.k.length; t++) {
      const T = [0, 0, 0], c = s.k[t] < 0 ? col : s.k[t];
      for (let j = 0; j < 3; j++) {
        const a = s.i[t * 3 + j], key = a + (s.k[t] < 0 ? 0 : (c + 1) * nv); let m = map.get(key);
        if (m === undefined) {
          let x = s.v[a * 3], y = s.v[a * 3 + 1], z = s.v[a * 3 + 2], u = s.n[a * 3], v = s.n[a * 3 + 1], w = s.n[a * 3 + 2]; const W = weigh(x, y, z);
          if (place) { place(x, y, z, u, v, w, q); [x, y, z, u, v, w] = q; }
          m = this.P.length / 3; map.set(key, m); this.P.push(z, y, x); this.N.push(w, v, u);
          // shaded where another part stands close over it: under an arm, a brim, a coat's hem, between the legs
          let k = 1; if (ao && this.whole) k = 1 - 0.42 * ao * (1 - clamp01((this.whole.at(x + u * 0.055, y + v * 0.055, z + w * 0.055) + 0.004) / 0.05));
          this.C.push(LIN[(c >> 16) & 255] * k, LIN[(c >> 8) & 255] * k, LIN[c & 255] * k); this.share(W);
        }
        T[j] = m;
      }
      idx.push(T[0], T[1], T[2]);
    }
    // each triangle turned to face the way its normals do
    const { P, N } = this;
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3, x1 = P[b] - P[a], y1 = P[b + 1] - P[a + 1], z1 = P[b + 2] - P[a + 2], x2 = P[c] - P[a], y2 = P[c + 1] - P[a + 1], z2 = P[c + 2] - P[a + 2];
      const d = (y1 * z2 - z1 * y2) * (N[a] + N[b] + N[c]) + (z1 * x2 - x1 * z2) * (N[a + 1] + N[b + 1] + N[c + 1]) + (x1 * y2 - y1 * x2) * (N[a + 2] + N[b + 2] + N[c + 2]);
      if (d >= 0) this.I.push(idx[t], idx[t + 1], idx[t + 2]); else this.I.push(idx[t], idx[t + 2], idx[t + 1]);
    }
  }
  share(W) {
    const a = []; for (let k = 0; k < W.length; k += 2) if (W[k + 1] > 0.004) a.push([W[k], W[k + 1]]);
    if (a.length > 4) a.sort((p, q) => q[1] - p[1]).length = 4; const sum = a.reduce((s, p) => s + p[1], 0) || 1; let left = 255;
    for (let k = 0; k < 4; k++) { const w = k < a.length ? (k === a.length - 1 ? left : min(left, round((a[k][1] / sum) * 255))) : 0; left -= w; this.SI.push(k < a.length ? a[k][0] : 0); this.SW.push(w); }
  }
  seam(x, y, z) { return this.trunk.at(x, y, z) - this.arms.at(x, y, z); } // above 0 on the sleeve
  build() {
    const l = this.l, { cell, fine } = this, w = l.broad, d = l.deep, b = l.belly, F = (a, c) => (fine ? a : c);
    // the trunk and the arms
    const torso = this.torso = new Clay().ball(0, 1.305, -0.004, 0.152 * w, 0.18, 0.108 * d).ball(0, 1.11, 0.004 + 0.034 * b, (l.woman ? 0.116 : 0.134) * w + 0.034 * b, 0.17, 0.09 * d + 0.048 * b, 0.09)
      .ball(0, 0.975, 0.002 + 0.018 * b, 0.138 * w + 0.018 * b + 0.014 * l.hips, 0.12, 0.096 * d + 0.034 * b, 0.07).rod(-0.115, 1.418, -0.006, 0.115, 1.418, -0.006, 0.049, 0.049, 0.05);
    for (const s of [-1, 1]) { torso.rod(0.125 * s, 1.428, -0.01, 0.02 * s, 1.486, -0.014, 0.04, 0.047, 0.045); if (l.woman) torso.ball(0.062 * s, 1.318, 0.066, 0.06, 0.058, 0.05, 0.05); }
    const arms = this.arms = new Clay(), a = l.arms, on = (s, t) => [SHX * s + AX * s * t, SHY + AY * t, 0];
    for (const s of [-1, 1]) arms.rod(SHX * s - 0.034 * s, SHY - 0.004, 0, ...on(s, 0.06), 0.044 + 0.002 * a, 0.0515 * a, 0).rod(...on(s, 0.06), ...on(s, UPPER), 0.0515 * a, 0.0455 * a, 0.03).rod(...on(s, UPPER), ...on(s, ARM), 0.0455 * a, 0.0335 * a, 0.03);
    this.trunk = new Clay().add(torso).ball(0, 0.88, 0, 0.15 * w + 0.016 * l.hips, 0.2, 0.12, 0.05);
    const g = 0.5 + 0.5 * w, legs = new Clay().ball(0, 0.945, 0.002 + 0.012 * b, 0.14 * w + 0.018 * l.hips + 0.012 * b, 0.11, 0.1 * d + 0.026 * b);
    for (const s of [-1, 1]) legs.ball(0.062 * s, 0.892, -0.034, 0.08 + 0.01 * l.hips, 0.085, 0.078 + 0.008 * l.hips, 0.05).rod(HIPX * s, HIPY - 0.02, 0, 0.1 * s, KNEEY, 0.012, (0.078 + 0.008 * l.hips) * g, 0.058 * g, 0.04).rod(0.1 * s, KNEEY, 0.012, 0.1 * s, 0.1, -0.004, 0.058 * g, 0.056, 0.02);
    // everything together, for the shading where parts stand close
    this.whole = new Clay().add(torso).add(arms).add(legs).ball(0, HEAD + 0.163 * l.head, 0, 0.08 * l.head, 0.093 * l.head, 0.097 * l.head, 0.01);
    if (l.hats === 'felt' || l.hats === 'ranger') this.whole.ball(0, HEAD + 0.182 * l.head, 0, 0.16, 0.012, 0.175, 0);
    if (l.hats === 'seed' || l.hats === 'ball') this.whole.ball(0, HEAD + 0.176 * l.head, 0.12, 0.07, 0.01, 0.07, 0);

    const seam = (x, y, z) => this.seam(x, y, z), melt = (t) => { const c = new Clay(t); c.add(torso).add(arms); return c; }, grown = (c, t) => new Clay(t).add(c), full = [-0.62, 0.62, 0.8, 1.6, -0.24, 0.24];
    const TW = (x, y, z) => { const k = ease(-0.055, 0.055, seam(x, y, z)) * ease(-0.035, 0.15, armT(x, y)), o = trunkW(x, y, 1 - k, []); return k > 0 ? armW(x < 0 ? BL : BR, armT(x, y), k, o) : o; };
    const legShare = (x, y, t) => ease(-0.045, 0.13, t), LW = (x, y) => {
      const r = ease(-0.022, 0.022, x), t = HIPY - y, k = legShare(x, y, t), m = x < 0 ? BL : BR, e1 = ease(0.29, 0.425, t), e2 = ease(0.425, 0.53, t);
      return [B.root, 1 - k, BR.thigh, k * r * (1 - e1), BL.thigh, k * (1 - r) * (1 - e1), m.knee, k * e1 * (1 - e2), m.shin, k * e2];
    };
    // a coat's tails and an apron: over the hips they go with the thighs, the front all the way, the back a little
    const SW = (x, y, z) => { if (y > 1.02 || seam(x, y, z) > 0) return TW(x, y, z); const k = ease(1.0, 0.8, y) * lerp(0.15, 0.96, ease(-0.085, -0.005, z)), h = l.over === 'apron' ? 0.16 : 0.075, r = ease(-h, h, x); return [...trunkW(x, y, 1 - k, []), BR.thigh, k * r, BL.thigh, k * (1 - r)]; };
    const NECK = (x, y, z) => { const tee = l.sleeves === 'short', u = x / (tee ? 0.074 : 0.06), v = (z - (tee ? 0.002 : -0.004)) / (tee ? 0.072 : 0.064); return y < 1.4 ? -0.05 : (1 - sqrt(u * u + v * v)) * 0.07; };
    const coat = l.over === 'coat' || l.over === 'jacket' || l.over === 'cardigan';
    let sleeve = l.sleeves === 'short' ? 0.19 : l.sleeves === 'rolled' ? 0.38 : 0.562; if (coat) sleeve = 0.12; // (the shirt's arms are inside the coat's)
    // the shirt
    const shirt = melt(0).mesh(full, cell, (x, y, z) => (seam(x, y, z) > 0 ? armT(x, y) - sleeve : max(WAIST - 0.01 - y, NECK(x, y, z), coat ? max(abs(x) - 0.125, -0.01 - z) : -1)));
    if (l.plaid) this.plaid(shirt);
    this.shirtMarks(shirt);
    this.put(shirt, l.shirt, TW);
    if (!coat && l.sleeves !== 'short') { const from = l.sleeves === 'rolled' ? sleeve - 0.052 : sleeve - 0.045, m = (from + sleeve) / 2, h = (sleeve - from) / 2; this.put(grown(arms, 0.0055).mesh(full, cell, (x, y) => abs(armT(x, y) - m) - h), l.plaid || shade(l.shirt, 0.86), TW); }
    if (!coat && l.sleeves === 'short') this.put(grown(arms, 0.0045).mesh(full, cell, (x, y) => abs(armT(x, y) - sleeve + 0.008) - 0.008), shade(l.shirt, 0.84), TW);
    // the throat inside the neckline, and a T-shirt's rib round it
    const nb = [-0.16, 0.16, 1.36, 1.58, -0.15, 0.15];
    this.put(grown(torso, -0.0065).mesh(nb, F(0.013, 0.024), (x, y, z) => max(-0.016 - NECK(x, y, z), 1.41 - y)), l.skin, TW);
    if (l.sleeves === 'short') this.put(grown(torso, 0.0028).mesh(nb, F(0.011, 0.022), (x, y, z) => max(abs(NECK(x, y, z) + 0.0045) - 0.0065, 1.41 - y)), shade(l.shirt, 0.84), TW);
    // trousers and a belt
    const tr = legs.mesh([-0.27, 0.27, 0.03, 1.08, -0.2, 0.2], cell, (x, y, z) => max(y - WAIST, 0.082 + 0.12 * max(0, z) - y));
    if (fine) { const s2 = shade(l.pants, 0.82); for (const s of [-1, 1]) { tr.line(1, 0.148 * s, 0.985, 0.112 * s, 0.885, 0.0028, s2); tr.line(-1, 0.045 * s, 0.9, 0.115 * s, 0.9, 0.0028, s2); } tr.line(1, 0, 0.99, 0, 0.88, 0.0028, s2); }
    this.put(tr, l.pants, LW);
    const girth = new Clay(0.0065).add(torso).add(legs), BW = (x, y) => trunkW(0, y, 1, []);
    this.put(girth.mesh([-0.27, 0.27, 0.93, 1.07, -0.22, 0.24], cell, (x, y) => abs(y - WAIST) - 0.0165), l.braces ? shade(l.pants, 0.8) : l.belt, BW);
    if (!l.braces && l.over !== 'apron') { let z = 0.3; for (let k = 0; k < 40; k++) { const e = girth.at(0, WAIST, z); if (e < 0.0003) break; z -= e; } this.put(new Clay().block(0, WAIST, z + 0.002, 0.022, 0.0175, 0.0045, 0.003).mesh([-0.035, 0.035, 0.97, 1.03, z - 0.02, z + 0.02], F(0.005, 0.009)), 0xc2a468, () => trunkW(0, WAIST, 1, []), null, 0); }
    if (l.sleeves !== 'short') this.collar(coat ? shade(l.shirt, 0.94) : l.plaid ? blend(l.shirt, l.plaid, 0.4) : shade(l.shirt, 0.92), 0.0585, 0, coat ? 0.72 : 1);
    for (const s of [-1, 1]) this.hand(s, coat || l.sleeves === 'long' ? ARM - 0.04 : sleeve - 0.03);
    // what goes over it, open down the front by gap to each side
    let vest = null; const outer = (thick, hem, arm, gap, cuff, col, mark = null) => {
      const c = melt(thick); if (hem < 0.99) { c.ball(0, 0.9, 0.004 * b, 0.16 * w + 0.016 * l.hips + 0.012 * b, 0.24, 0.119 * d + 0.026 * b, 0.06); for (const s of [-1, 1]) c.ball(0.055 * s, 0.885, -0.034, 0.092 + 0.01 * l.hips, 0.14, 0.086 + 0.008 * l.hips, 0.05); }
      const box = [-0.62, 0.62, hem - 0.05, 1.6, -0.26, 0.26], cl = (x, y, z) => {
        const front = min(gap(y) - abs(x), z - 0.02), neck = min(0.062 - hypot(x, z + 0.012), y - 1.44), q = seam(x, y, z), at = arm < 0.1 ? q + (thick > 0.02 ? 0.014 : -0.004) : q > 0 ? armT(x, y) - arm : -1; return max(front, at, q > 0 ? -1 : hem - y, neck);
      };
      const s = c.mesh(box, cell, cl); if (mark && fine) mark(s); const i0 = this.I.length; this.put(s, col, SW); if (l.over === 'vest' && col === l.overCol && !vest) { vest = this.I.splice(i0); }
      if (cuff > 0) this.put(grown(arms, thick + 0.003).mesh(box, cell, (x, y) => abs(armT(x, y) - arm + cuff) - cuff), shade(col, 0.84), TW);
    };
    const over = l.overCol, edge = shade(over, 0.8), E = (s, ...q) => s.line(1, ...q, 0.003, edge);
    if (l.over === 'coat') {
      outer(0.012, 0.8, 0.566, (y) => 0.03 + 0.03 * ease(1.25, 1.46, y) + 0.016 * ease(1.0, 0.8, y), 0.018, over, (s) => {
        for (const g2 of [-1, 1]) { const x = 0.112 * g2, y = 0.985; E(s, x - 0.05, y, x + 0.05, y); E(s, x - 0.05, y, x - 0.05, y - 0.125); E(s, x + 0.05, y, x + 0.05, y - 0.125); E(s, x - 0.05, y - 0.125, x + 0.05, y - 0.125); }
        E(s, 0.062, 1.335, 0.142, 1.335); E(s, 0.062, 1.335, 0.062, 1.235); E(s, 0.142, 1.335, 0.142, 1.235); E(s, 0.062, 1.235, 0.142, 1.235); for (let k = 0; k < 4; k++) s.dot(-0.05 - 0.004 * k, 1.36 - k * 0.125, 0.0078, shade(over, 0.45));
        if (l.pin) { s.dot(-0.098, 1.388, 0.008, 0xc8452e); s.dot(-0.098, 1.388, 0.0034, 0xe9dfc6); }
      });
    } else if (l.over === 'jacket') outer(0.013, 0.925, 0.566, (y) => 0.002 + 0.04 * ease(1.3, 1.46, y), 0.014, over, (s) => { for (const g2 of [-1, 1]) E(s, 0.112 * g2 - 0.05, 1.09, 0.112 * g2 + 0.05, 1.09); });
    else if (l.over === 'cardigan') outer(0.009, 0.885, 0.559, (y) => 0.012 + 0.06 * ease(1.27, 1.47, y), 0.013, over, (s) => { for (let k = 0; k < 5; k++) s.dot(-0.03 - 0.001 * k, 1.27 - k * 0.075, 0.0072, 0xe6dcc6); });
    else if (l.over === 'vest') outer(0.013, 0.955, 0.02, (y) => 0.01 + 0.062 * ease(1.22, 1.46, y), 0, over, (s) => { for (const g2 of [-1, 1]) { E(s, 0.055 * g2, 1.12, 0.125 * g2, 1.12); E(s, 0.065 * g2, 1.31, 0.125 * g2, 1.31); } });
    else if (l.over === 'apron') {
      const c = melt(0.01).ball(0, 0.86, 0, 0.148 * max(1, w), 0.42, 0.112 + 0.03 * b, 0.1);
      const s = c.mesh([-0.26, 0.26, 0.6, 1.42, -0.24, 0.26], cell, (x, y, z) => max(0.03 - z, 0.665 - y, y - 1.352, abs(x) - lerp(0.15, 0.088, ease(1.02, 1.16, y))));
      if (fine) { E(s, 0, 0.93, 0, 0.8); E(s, -0.105, 0.93, 0.105, 0.93); E(s, -0.105, 0.93, -0.105, 0.8); E(s, 0.105, 0.93, 0.105, 0.8); E(s, -0.105, 0.8, 0.105, 0.8); }
      this.put(s, over, SW); const tie = new Clay(0.0135).add(torso).add(legs);
      this.put(tie.mesh([-0.27, 0.27, 0.97, 1.1, -0.24, 0.24], cell, (x, y, z) => max(abs(y - 1.032) - 0.01, z - 0.055)), shade(over, 0.86), TW);
    }
    if (l.over === 'coat' || l.over === 'jacket') this.collar(shade(over, l.over === 'coat' ? 0.72 : 0.88), 0.0665, 0.006, 1.62);
    this.head(); this.hats(); this.feet();
    // (a vest first in the index: with the life jacket on it is left off, by the range's start)
    if (vest) this.I = vest.concat(this.I); const vestAt = vest ? vest.length : 0;
    // the life jacket, last: figure.js draws the index's range before it where it is off
    const pfdAt = this.I.length, t = l.over && l.over !== 'apron' && l.over !== 'vest' ? 0.036 : 0.028; let zip = null;
    if (fine) zip = (s) => { const dk = shade(l.pfd, 0.68); s.split((x, y) => y - 1.375); s.paint((x, y) => (y > 1.375 ? dk : null)); s.line(1, -0.15, 1.13, 0.15, 1.13, 0.008, dk); s.line(1, -0.15, 1.25, 0.15, 1.25, 0.008, dk); };
    outer(t, 1.035, 0.02, (y) => 0.001 + 0.05 * ease(1.36, 1.46, y), 0, l.pfd, zip);
    return { pos: new Float32Array(this.P), nor: new Float32Array(this.N), col: new Float32Array(this.C), si: new Uint8Array(this.SI), sw: new Uint8Array(this.SW), idx: this.P.length / 3 > 65535 ? new Uint32Array(this.I) : new Uint16Array(this.I), pfdAt, vestAt };
  }
  // checks woven in: bands round the body and the sleeves, and up and down them, cut on planes through each one's axis
  plaid(s) {
    const l = this.l, band = 0.046, half = band / 2, seam = (x, y, z) => this.seam(x, y, z), dk = l.plaid, both = shade(l.plaid, 0.72), one = blend(l.shirt, l.plaid, 0.68);
    s.split(seam, null, true);
    const NT = 18, NA = 7, body = (x, y, z) => seam(x, y, z) <= 0.0005, sl = (x, y, z) => seam(x, y, z) >= -0.0005; void dk;
    for (let y = 0.989; y < 1.55; y += half) s.split((X, Y) => Y - y, body);
    for (let k = 0; k < NT; k++) { const a = ((k + 0.5) * PI) / NT, c = cos(a), q = sin(a); s.split((x, y, z) => x * c - z * q, body); }
    for (let t = -0.06; t < 0.4; t += half) s.split((x, y) => armT(x, y) - t, sl);
    for (const g of [-1, 1]) for (let k = 0; k < NA; k++) { const a = ((k + 0.5) * PI) / NA, c = cos(a), q = sin(a); s.split((x, y, z) => ((x - SHX * g) * -AY + (y - SHY) * AX * g) * c - z * q, (x, y, z) => x * g > 0 && sl(x, y, z)); }
    s.paint((x, y, z) => {
      const on = seam(x, y, z) > 0, g = x < 0 ? -1 : 1, v = on ? armT(x, y) + 0.06 : y - 0.989, u = on ? atan2((x - SHX * g) * -AY + (y - SHY) * AX * g, z) : atan2(x, z), n = on ? NA : NT;
      const p = ((Math.floor(v / half) % 2) + 2) % 2, r = ((Math.floor((u * n) / PI - 0.5) % 2) + 2) % 2; return p && r ? both : p || r ? one : null;
    });
  }
  shirtMarks(s) { // (the far mesh keeps the broad ones: the braces, the apron's straps)
    const l = this.l, { fine } = this, st = shade(l.shirt, 0.84), ap = shade(l.overCol, 0.86);
    if (fine && l.sleeves !== 'short' && l.over !== 'apron') {
      if (!l.plaid) s.line(1, 0.012, 1.0, 0.012, 1.47, 0.0028, st); for (let k = 0; k < 6; k++) s.dot(0, 1.045 + k * 0.075, 0.0056, shade(l.shirt, 0.45));
      if (!l.over && !l.plaid) for (const g of [-1, 1]) { const x = 0.088 * g; s.line(1, x - 0.036, 1.352, x + 0.036, 1.352, 0.0028, st); s.line(1, x - 0.036, 1.262, x + 0.036, 1.262, 0.0028, st); s.line(1, x - 0.036, 1.262, x - 0.036, 1.352, 0.0028, st); s.line(1, x + 0.036, 1.262, x + 0.036, 1.352, 0.0028, st); }
    }
    if (fine && l.badge && !l.over) { s.dot(0.088, 1.372, 0.0125, 0xd9b24a); s.line(1, -0.118, 1.385, -0.066, 1.385, 0.0052, 0x5a3b28); }
    if (l.braces) { for (const g of [-1, 1]) { s.line(1, 0.098 * g, 0.95, 0.074 * g, 1.52, 0.0145, l.braces); s.line(-1, 0.074 * g, 1.52, 0, 1.24, 0.0145, l.braces); if (fine) s.dot(0.0945 * g, 1.035, 0.0085, 0xc9a25a); } s.line(-1, 0, 1.24, 0, 0.95, 0.0145, l.braces); }
    if (l.over === 'apron') for (const g of [-1, 1]) { s.line(1, 0.078 * g, 1.34, 0.06 * g, 1.52, 0.0085, ap); if (l.sleeves === 'short') s.line(-1, 0.06 * g, 1.52, 0.02 * g, 1.475, 0.0085, ap); }
  }
  // a collar turned down round the neck, its two points at the front
  collar(col, r, lift, size) {
    const open = ((this.l.over === 'coat' && r > 0.06 ? 33 : 17) * PI) / 180, y = 1.506 + lift, { fine } = this;
    this.put(Skin.plate((u, v) => {
      const a = open + (PI * 2 - open * 2) * u, fr = clamp01(cos(a) * 0.5 + 0.5) ** 1.5, top = y + 0.022 * (1 - fr) - 0.027 * fr, fall = (0.026 + 0.024 * fr ** 5) * size, rad = r + 0.026 * size * sin(v * 1.5) * (1 - 0.25 * fr);
      return [sin(a) * (rad + 0.004), top - fall * v * v - 0.004 * v, cos(a) * (rad - 0.002) - 0.01 + 0.012 * fr];
    }, 0.0055, fine ? 36 : 18, fine ? 4 : 2), col, (x, py) => { const k = ease(1.5, 1.56, py) * 0.5; return [B.chest, 1 - k, B.neck, k]; }, null, 0);
  }
  // an arm's skin from `from` metres below the shoulder, and the hand (its own axes: x the thumb's side, y the fingers, z
  // the palm's face), the fingers curled round what the paddler's fist holds (figure.js FIST, PALM)
  hand(side, from) {
    const { fine, l } = this, a = l.arms, g = lerp(1, a, 0.6), b = side < 0 ? BL : BR, sx = SHX * side, c = new Clay();
    c.rod(0, -ARM, 0, 0, -FORE, 0, 0.044 * a, 0.04 * a).rod(0, -FORE, 0, 0, -FORE + 0.09, 0, 0.04 * a, 0.0385 * a, 0.02).rod(0, -FORE + 0.09, 0, 0, 0, 0, 0.0385 * a, 0.0245 * g, 0.02).block(0, 0.046, -0.004, 0.0385 * g, 0.041, 0.0135 * g, 0.012, 0.03);
    for (let f = 0; f < 4; f++) { const x = (0.0285 - f * 0.0192) * g, t = f === 1 ? 1.06 : f === 3 ? 0.84 : 1, r = 0.0102 * g; c.rod(x, 0.08, -0.005, x, 0.08 + 0.026 * t, 0.009, r, r * 0.95, 0.004).rod(x, 0.08 + 0.026 * t, 0.009, x * 0.97, 0.08 + 0.018 * t, 0.008 + 0.027 * t, r * 0.95, r * 0.88, 0.004).rod(x * 0.97, 0.08 + 0.018 * t, 0.008 + 0.027 * t, x * 0.95, 0.08 - 0.012 * t, 0.007 + 0.03 * t, r * 0.88, r * 0.76, 0.003); }
    c.rod(0.026, 0.016, 0.004, 0.047, 0.048, 0.016, 0.0165 * g, 0.0122 * g, 0.014).rod(0.047, 0.048, 0.016, 0.034, 0.078, 0.036, 0.0118 * g, 0.0092 * g, 0.004);
    const W = (x, y) => { const k = ease(-0.04, 0.012, y); if (k <= 0) return armW(b, y + ARM, 1, []); return [...armW(b, y + ARM, 1 - k, []), b.hand, k]; };
    // the hand's axes in the bind pose: x ahead, y down the arm, z toward the body
    const ux = AX * side, uy = AY, zx = AY * side, zy = -AX, wx = sx + ux * ARM, wy = SHY + uy * ARM;
    const place = (x, y, z, u, v, w, o) => { o[0] = wx + ux * y + zx * z; o[1] = wy + uy * y + zy * z; o[2] = x; o[3] = ux * v + zx * w; o[4] = uy * v + zy * w; o[5] = u; };
    const y0 = from - ARM, meet = -0.03;
    this.put(c.mesh([-0.063, 0.087, -0.043, 0.13, -0.05, 0.08], fine ? 0.008 : 0.0145, (x, y) => meet - 0.004 - y), l.skin, W, place, 0);
    if (y0 < meet) this.put(c.mesh([-0.065, 0.065, y0 - 0.02, meet + 0.02, -0.065, 0.065], fine ? 0.0125 : 0.022, (x, y) => max(y0 - y, y - meet)), l.skin, W, place, 0);
  }
  // the head: no eyes, no mouth; a nose and ears say which way it looks
  skull(grow = 0) { return new Clay(grow).ball(0, 0.163, -0.002, 0.0815, 0.093, 0.0975).ball(0, 0.096, 0.022, 0.064, 0.07, 0.069, 0.05).rod(-0.012, 0.05, 0.06, 0.012, 0.05, 0.06, 0.024, 0.024, 0.045); }
  head() {
    const { l, fine } = this, hs = l.head, place = (x, y, z, u, v, w, o) => { o[0] = x * hs; o[1] = HEAD + y * hs; o[2] = z * hs; o[3] = u; o[4] = v; o[5] = w; }, HW = () => [B.head, 1], F = (a, b) => (fine ? a : b), hc = F(0.0108, 0.019); this.onHead = place;
    const h = this.skull().rod(0, 0.136, 0.088, 0, 0.104, 0.1035, 0.0085, 0.013, 0.02); for (const s of [-1, 1]) h.ball(0.0825 * s, 0.126, -0.006, 0.0105, 0.027, 0.0175, 0.008);
    h.rod(0, -0.075, -0.014, 0, 0.08, -0.004, l.woman ? 0.046 : 0.0535, l.woman ? 0.044 : 0.052, 0.028);
    this.put(h.mesh([-0.11, 0.11, -0.085, 0.295, -0.135, 0.135], hc), l.skin, (x, y) => trunkW(0, HEAD + y * hs, 1, []), place);
    const hatted = !!l.hats, big = l.hairs !== 'short' && l.hairs !== 'fringe';
    if (l.hairs && l.hairs !== 'none') {
      const c = this.skull(hatted ? 0.0085 : big ? 0.014 : 0.009); if (l.woman && !hatted) c.ball(0, 0.18, -0.02, 0.082, 0.092, 0.092, 0.03);
      const low = l.hairs === 'bob' ? 0.045 : l.hairs === 'short' ? 0.085 : 0.078;
      // the hair's edge: across the brow, down in front of the ear, round the nape
      const edge = (x, y, z) => {
        const brow = (l.woman ? 0.221 : 0.213) - 7.5 * x * x + (l.woman ? 0.1 : 0.04) * x; let d = lerp(low - 0.03, brow, ease(-0.012, 0.052, z)) - y; if (l.hairs === 'fringe') d = max(d, y - (0.178 + 0.012 * ease(0.02, -0.08, z))); return d * 0.8;
      }, s = c.mesh([-0.13, 0.13, 0, 0.3, -0.165, 0.145], hc, edge);
      // (it lies down to the skin at its edge: cut off square, its sides stood out from the head like wings)
      for (let k = 0; k < s.v.length; k += 3) { const t = 1 - ease(0, 0.024, -edge(s.v[k], s.v[k + 1], s.v[k + 2])); if (t > 0) for (let j = 0; j < 3; j++) s.v[k + j] -= s.n[k + j] * (c.grow + 0.003) * t; }
      this.put(s, l.hair, HW, place);
      const m = new Clay(), fc = F(0.0085, 0.015);
      if (l.hairs === 'bun') m.ball(0, 0.222, -0.105, 0.04, 0.038, 0.036);
      if (l.hairs === 'tail') m.ball(0, hatted ? 0.15 : 0.205, -0.112, 0.021, 0.022, 0.024).rod(0, hatted ? 0.15 : 0.205, -0.122, 0, hatted ? 0.1 : 0.135, -0.146, 0.021, 0.03, 0.02).rod(0, hatted ? 0.1 : 0.135, -0.146, 0, 0.02, -0.13, 0.03, 0.01, 0.02);
      if (l.hairs === 'braid') { let y = 0.088, z = -0.094; for (let k = 0; k < 6; k++) { const s = k % 2 ? -1 : 1; y -= 0.032; z += k < 3 ? -0.012 : 0.002; m.ball(0.01 * s, y, z, 0.0215 - 0.0015 * k, 0.0235, 0.0195 - 0.001 * k, 0.006); } }
      if (m.q.length) this.put(m.mesh([-0.06, 0.06, -0.18, 0.28, -0.2, -0.05], fc), l.hair, HW, place, 0);
      if (l.hairs === 'tail') this.put(new Clay().ball(0, hatted ? 0.15 : 0.205, -0.1215, 0.0235, 0.0245, 0.0085).mesh([-0.035, 0.035, 0.11, 0.24, -0.145, -0.095], F(0.006, 0.011)), 0xc8452e, HW, place, 0);
    }
    if (l.beard === 'full') this.put(new Clay().ball(0, 0.096, 0.021, 0.0735, 0.079, 0.0775).rod(-0.018, 0.044, 0.062, 0.018, 0.044, 0.062, 0.033, 0.033, 0.04).ball(0, 0.016, 0.062, 0.04, 0.042, 0.03, 0.03)
      .mesh([-0.095, 0.095, -0.06, 0.18, -0.08, 0.14], hc, (x, y, z) => { const a = (atan2(abs(x), z - 0.004) * 180) / PI; return max(y - (0.0835 - 0.01 * ease(4, 24, a) + 0.088 * ease(26, 82, a)), -0.036 - z); }), l.beardCol || l.hair, HW, place);
    if (l.beard) { const m = new Clay(); for (const s of [-1, 1]) m.rod(0.006 * s, 0.0895, 0.093, 0.034 * s, 0.078, 0.079, 0.0118, 0.0066, 0.008); this.put(m.mesh([-0.06, 0.06, 0.054, 0.114, 0.05, 0.12], F(0.0055, 0.01)), l.beard === 'full' ? shade(l.beardCol || l.hair, 0.9) : l.beardCol || l.hair, HW, place, 0); }
  }
  hats() {
    const { l, fine } = this; if (!l.hats) return;
    const tilt = ((l.hats === 'ranger' ? 1 : -5) * PI) / 180, ct = cos(tilt), st = sin(tilt), on = this.onHead, HW = () => [B.head, 1], hc = fine ? 0.0108 : 0.019, rx = 0.0935, rz = 0.111;
    const place = (x, y, z, u, v, w, o) => on(x, 0.176 + y * ct - z * st, -0.002 + y * st + z * ct, u, v * ct - w * st, v * st + w * ct, o);
    if (l.hats === 'seed' || l.hats === 'ball') {
      const c = new Clay().ball(0, 0.006, 0, rx, 0.096, rz), box = [-0.115, 0.115, -0.03, 0.13, -0.13, 0.13], fp = (x, y, z) => 0.036 - z + 0.1 * abs(x); if (l.hats === 'seed') c.rod(-0.028, 0.064, 0.052, 0.028, 0.064, 0.052, 0.042, 0.042, 0.04);
      const s = c.mesh(box, hc, (x, y) => -y); if (l.hatFront) { s.split(fp, null, true); s.paint((x, y, z) => (fp(x, y, z) < 0 ? l.hatFront : null)); if (fine) s.dot(0, 0.052, 0.0155, l.band); }
      this.put(s, l.hat, HW, place); this.put(new Clay().ball(0, 0.1025, -0.002, 0.0088, 0.0055, 0.0088).mesh([-0.02, 0.02, 0.082, 0.122, -0.02, 0.02], fine ? 0.005 : 0.01), shade(l.hat, 0.8), HW, place, 0);
      this.put(Skin.plate((u, v) => { const a = ((-64 + 128 * u) * PI) / 180, q = sin(a), k = cos(a), o = 0.078 * clamp01(cos(a * 1.38)) ** 0.55 * v; return [q * (rx - 0.001) * (1 + 0.02 * v), 0.001 - 0.028 * q * q * v - 0.012 * v * v, k * (rz - 0.002) + o]; }, 0.0042, fine ? 22 : 12, fine ? 5 : 3), l.hatFront ? l.hat : shade(l.hat, 0.66), HW, place, 0); return;
    }
    // a brim all round and a crown with a band
    const flat = l.hats === 'ranger', brim = flat ? 0.083 : 0.064;
    this.put(Skin.plate((u, v) => { const a = u * PI * 2, q = sin(a), k = cos(a), e = brim * v, curl = flat ? 0.0015 - 0.002 * v : 0.034 * q * q * v * v - 0.015 * max(0, k) * v * v; return [q * (rx - 0.004 + e), 0.004 + curl, k * (rz - 0.004 + e)]; }, 0.0045, fine ? 36 : 20, fine ? 5 : 3, true), l.hat, HW, place, 0);
    const top = new Clay().ball(0, 0.01, 0, rx, flat ? 0.128 : 0.118, rz).ball(0, 0.045, 0, rx * 0.95, 0.055, rz * 0.95, 0.03), box = [-0.115, 0.115, -0.035, 0.165, -0.13, 0.13], s = top.mesh(box, hc, (x, y) => -y);
    // pinched: the felt's crease along the top, the ranger's four dents
    for (let k = 0; k < s.v.length; k += 3) {
      let x = s.v[k], y = s.v[k + 1], z = s.v[k + 2]; const up = ease(0.045, 0.115, y);
      if (flat) { const four = abs(cos(atan2(x, z) * 2)) ** 3, r = hypot(x, z), q = 1 - (0.022 * up * (1 - four) * clamp01(r / 0.05)) / max(0.03, r); x *= q; z *= q; y -= 0.01 * up * (1 - four); } else { y -= 0.024 * up * exp((-x * x) / 0.00055) * ease(-0.12, -0.02, z); x *= 1 - 0.2 * up * ease(0.01, 0.09, z); }
      s.v[k] = x; s.v[k + 1] = y; s.v[k + 2] = z;
    }
    // (its normals again from the triangles, each kept to the side the old one faced)
    const n = new Float64Array(s.v.length); for (let t = 0; t < s.i.length; t += 3) { const [a, b, c] = [s.i[t] * 3, s.i[t + 1] * 3, s.i[t + 2] * 3], v = s.v, p = [v[b] - v[a], v[b + 1] - v[a + 1], v[b + 2] - v[a + 2]], q = [v[c] - v[a], v[c + 1] - v[a + 1], v[c + 2] - v[a + 2]]; let f = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]]; if (f[0] * s.n[a] + f[1] * s.n[a + 1] + f[2] * s.n[a + 2] < 0) f = f.map((x) => -x); for (const i of [a, b, c]) for (let j = 0; j < 3; j++) n[i + j] += f[j]; }
    for (let k = 0; k < n.length; k += 3) { const m = hypot(n[k], n[k + 1], n[k + 2]); if (m > 1e-10) for (let j = 0; j < 3; j++) s.n[k + j] = n[k + j] / m; }
    this.put(s, l.hat, HW, place); const ring = new Clay(0.003).add(top); this.put(ring.mesh(box, hc, (x, y) => abs(y - 0.018) - 0.0125), l.band, HW, place, 0);
  }
  feet() {
    const { l, fine } = this, g = l.woman ? 0.94 : 1.03, fc = fine ? 0.0125 : 0.022, box = [-0.075, 0.075, -0.115, 0.16, -0.11, 0.21], D = 0.075;
    for (const side of [-1, 1]) {
      const b = side < 0 ? BL : BR, sd = 0.004 * side, boot = (t) => new Clay(t).rod(0, 0.1, -0.006, 0, 0, -0.008, 0.04 * g, 0.0425 * g).rod(0, -0.03, -0.04, sd, -0.036, 0.03, 0.037 * g, 0.0405 * g, 0.03).rod(sd, -0.022, 0.02, sd * 1.5, -0.046, 0.115, 0.038 * g, 0.0345 * g, 0.03).ball(sd * 1.5, -0.046, 0.13, 0.0445 * g, 0.03, 0.058 * g, 0.03);
      const W = (x, y, z) => { const k = ease(0.06, 0, y), t = ease(0.085, 0.15, z); return [b.foot, k * (1 - t), b.toe, k * t, b.shin, 1 - k]; }, place = (x, y, z, u, v, w, o) => { o[0] = 0.1 * side + x; o[1] = D + y; o[2] = -0.005 + z; o[3] = u; o[4] = v; o[5] = w; };
      this.put(boot(0).mesh(box, fc, (x, y) => -0.0585 - y), l.boot, W, place); const s = boot(0.0045).mesh(box, fc, (x, y) => max(y + 0.0565, -D - 0.004 - y)); for (let k = 1; k < s.v.length; k += 3) s.v[k] = max(s.v[k], -D);
      this.put(s, 0x33302b, W, place, 0);
    }
  }
}
export const buildPerson = (look, fine = true) => new Builder(look, fine).build();
