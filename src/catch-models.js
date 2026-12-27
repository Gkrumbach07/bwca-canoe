// The six fish and the tackle as shapes, one set for the line, the hand, the stringer, the pack and the journal: outlines,
// markings and colours follow the Unity game's (bwca-next FishMeshes.cs, ShapesGear.cs, FishingView.cs). Plain triangles
// with a normal and a colour each corner: a body is one smooth skin with its bars and spots cut in crisp colour, no texture
// and no noise, so nothing on it can crawl. A fin has both its faces.
//   fishTris(species, lying) → Tris   a metre long, head +x, back +y (lying: on its side, back +z, the up side +y, y >= 0)
//   lureTris(kind, tint) → Tris       in cm, lying along x, the eye the line ties to at +x, seen from +y
//   bobberTris() → Tris               metres, afloat at y = 0
// A Tris goes into a PropBuilder with .into(b, tile, k), or to a geometry of its own with .geometry(k, x0).
import * as THREE from 'three';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const COLS = new Map(), C = (hex) => { let c = COLS.get(hex); if (!c) COLS.set(hex, (c = new THREE.Color(hex))); return c; };
const lerp = (a, b, t) => a + (b - a) * t, clamp01 = (t) => Math.min(1, Math.max(0, t));

export class Tris {
  constructor() { this.p = []; this.n = []; this.c = []; }
  get count() { return this.p.length; }
  tri(a, b, c, col, colB = col, colC = col) {
    const n = b.clone().sub(a).cross(c.clone().sub(a)); if (n.lengthSq() < 1e-20) return this;
    n.normalize(); this.p.push(a, b, c); this.n.push(n, n, n); this.c.push(col, colB, colC); return this;
  }
  // a triangle that faces away from `ref`
  out(a, b, c, col, ref) {
    const n = b.clone().sub(a).cross(c.clone().sub(a)), m = a.clone().add(b).add(c).multiplyScalar(1 / 3).sub(ref);
    return n.dot(m) < 0 ? this.tri(a, c, b, col) : this.tri(a, b, c, col);
  }
  both(a, b, c, ca, cb = ca, cc = ca) { return this.tri(a, b, c, ca, cb, cc).tri(a, c, b, ca, cc, cb); }
  // the corners laid since `from` that meet in a place share one normal: a smooth skin
  smooth(from) {
    const at = new Map(), key = (p) => `${Math.round(p.x * 1e5)},${Math.round(p.y * 1e5)},${Math.round(p.z * 1e5)}`;
    for (let i = from; i < this.p.length; i += 3) {
      const w = this.p[i + 1].clone().sub(this.p[i]).cross(this.p[i + 2].clone().sub(this.p[i])); // (weighed by its area)
      for (let k = 0; k < 3; k++) { const q = key(this.p[i + k]), s = at.get(q); if (s) s.add(w); else at.set(q, w.clone()); }
    }
    for (const s of at.values()) s.normalize();
    for (let i = from; i < this.p.length; i++) this.n[i] = at.get(key(this.p[i]));
    return this;
  }
  // rings of points, joined and closed at both ends; col(i, k) the colour of the face from ring i, side k
  skin(rings, col) {
    const from = this.count, mid = rings.map((r) => r.reduce((s, p) => s.add(p), V(0, 0, 0)).multiplyScalar(1 / r.length)), S = rings[0].length;
    for (let i = 0; i + 1 < rings.length; i++) { const ref = mid[i].clone().add(mid[i + 1]).multiplyScalar(0.5); for (let k = 0; k < S; k++) { const q = (k + 1) % S, c = col(i, k); this.out(rings[i][k], rings[i][q], rings[i + 1][q], c, ref); this.out(rings[i][k], rings[i + 1][q], rings[i + 1][k], c, ref); } }
    for (const [i, j] of [[0, 1], [rings.length - 1, rings.length - 2]]) for (let k = 0; k < S; k++) this.out(mid[i], rings[i][k], rings[i][(k + 1) % S], col(Math.min(i, rings.length - 2), k), mid[j]);
    return this.smooth(from);
  }
  tube(pts, r, col, sides = 5) {
    const rr = typeof r === 'function' ? r : () => r, u = V(0, 0, 0), d = V(0, 0, 0), rings = [];
    d.copy(pts[1]).sub(pts[0]).normalize(); u.set(0, 1, 0); if (Math.abs(d.y) > 0.9) u.set(1, 0, 0);
    pts.forEach((p, i) => {
      d.copy(pts[Math.min(pts.length - 1, i + 1)]).sub(pts[Math.max(0, i - 1)]).normalize(); u.addScaledVector(d, -u.dot(d)).normalize(); const w = d.clone().cross(u);
      rings.push(Array.from({ length: sides }, (_, k) => { const a = (k / sides) * Math.PI * 2; return p.clone().addScaledVector(u, Math.cos(a) * rr(i / (pts.length - 1))).addScaledVector(w, Math.sin(a) * rr(i / (pts.length - 1))); }));
    });
    return this.skin(rings, () => col);
  }
  // a ball, its colour by height (h from -1 to 1 along +y)
  ball(o, rx, ry, rz, col, S = 10, R = 6) {
    const f = typeof col === 'function' ? col : () => col, rings = [];
    for (let i = 0; i <= R; i++) { const e = (i / R - 0.5) * Math.PI * 0.998, w = Math.cos(e); rings.push(Array.from({ length: S }, (_, k) => { const a = (k / S) * Math.PI * 2; return V(o.x + Math.cos(a) * w * rx, o.y + Math.sin(e) * ry, o.z + Math.sin(a) * w * rz); })); }
    return this.skin(rings, (i) => f(Math.sin(((i + 0.5) / R - 0.5) * Math.PI)));
  }
  // a flat outline of [x, z] points (star-shaped from its middle), t thick, at height y
  plate(o, pts, t, col) {
    const m = pts.reduce((s, p) => [s[0] + p[0] / pts.length, s[1] + p[1] / pts.length], [0, 0]), P = (q, y) => V(o.x + q[0], o.y + y, o.z + q[1]), c = P(m, 0);
    pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; for (const s of [1, -1]) this.out(P(m, s * t), P(p, s * t), P(q, s * t), col, c); this.out(P(p, t), P(q, t), P(q, -t), col, c); this.out(P(p, t), P(q, -t), P(p, -t), col, c); });
    return this;
  }
  into(b, tile, k = 1) { for (let i = 0; i < this.p.length; i++) b.vert(this.p[i].clone().multiplyScalar(k), this.n[i], 0.5, 0.5, tile, this.c[i]); return b; }
  spanX() { let a = Infinity, z = -Infinity; for (const p of this.p) { a = Math.min(a, p.x); z = Math.max(z, p.x); } return [a, z]; }
  geometry(k = 1, x0 = 0) {
    const g = new THREE.BufferGeometry(), f = (l, at) => new THREE.Float32BufferAttribute(l.flatMap(at), 3);
    g.setAttribute('position', f(this.p, (p) => [(p.x - x0) * k, p.y * k, p.z * k])); g.setAttribute('normal', f(this.n, (n) => [n.x, n.y, n.z])); g.setAttribute('color', f(this.c, (c) => [c.r, c.g, c.b]));
    g.computeBoundingSphere(); return g;
  }
}

// --- the fish -----------------------------------------------------------------------------------------------------------
// prof: [how far along the body, the back's height, the belly's depth, the half width]; body: the skin's share of the
// length, the rest is tail. Drawn in the Unity game's unit (snout 0.5, tail tip -0.5) and set to this game's length.
const LONG = 1.08, BACK = -0.04;
class Maker {
  constructor(prof, body = 0.84) { this.prof = prof; this.body = body; this.t = new Tris(); this.wide = Math.max(...prof.map((p) => p[3])); }
  at(u) {
    const P = this.prof; u = clamp01(u);
    for (let k = 0; k + 1 < P.length; k++) if (u <= P[k + 1][0]) { const t = (u - P[k][0]) / (P[k + 1][0] - P[k][0]); return [1, 2, 3].map((i) => lerp(P[k][i], P[k + 1][i], t)); }
    return P[P.length - 1].slice(1);
  }
  x(u) { return 0.5 - u * this.body; }
  // the eight corners of the section at u, round from the top
  pt(u, k) {
    const [top, bot, w] = this.at(u), x = this.x(u), s = k > 4 ? -1 : 1, q = k > 4 ? 8 - k : k;
    return [V(x, top, 0), V(x, top * 0.52, s * w * 0.74), V(x, (top - bot) * 0.1, s * w), V(x, -bot * 0.58, s * w * 0.72), V(x, -bot, 0)][q];
  }
  // pal(span, zone): zone 0 the back, 1 and 2 the flank, 3 the belly
  skin(rings, pal) {
    const T = this.t, from = T.count, zone = (k) => (k < 4 ? k : 7 - k), nose = V(0.504, (this.prof[0][1] - this.prof[0][2]) * 0.5, 0);
    for (let k = 0; k < 8; k++) T.out(nose, this.pt(0, k), this.pt(0, (k + 1) % 8), pal(0, zone(k)), V(0.45, 0, 0));
    for (let i = 0; i + 1 < rings; i++) for (let k = 0; k < 8; k++) {
      const u0 = i / (rings - 1), u1 = (i + 1) / (rings - 1), q = (k + 1) % 8, c = pal(i, zone(k)), ref = V((this.x(u0) + this.x(u1)) / 2, 0, 0);
      T.out(this.pt(u0, k), this.pt(u0, q), this.pt(u1, q), c, ref); T.out(this.pt(u0, k), this.pt(u1, q), this.pt(u1, k), c, ref);
    }
    T.smooth(from); return this;
  }
  // a point on the flank: v 0 at the shoulder, 0.5 at the widest, 1 low on the side
  flank(u, v, s) { const p = v < 0.5 ? this.pt(u, 1).lerp(this.pt(u, 2), v * 2) : this.pt(u, 2).lerp(this.pt(u, 3), (v - 0.5) * 2); p.z *= s; return p; }
  spot(u, v, len, h, col, sides = [1, -1]) {
    for (const s of sides) {
      const p = this.flank(u, v, s), al = this.flank(u + 0.02, v, s).sub(this.flank(u - 0.02, v, s)).normalize(), dn = this.flank(u, Math.min(1, v + 0.1), s).sub(this.flank(u, Math.max(0, v - 0.1), s)).normalize(), n = al.clone().cross(dn).normalize();
      if (n.z * s < 0) n.negate(); p.addScaledVector(n, 0.005); const P = (a, b) => p.clone().addScaledVector(al, a * len / 2).addScaledVector(dn, b * h / 2), ref = p.clone().addScaledVector(n, -1);
      this.t.out(P(-1, 0), P(0, -1), P(1, 0), col, ref); this.t.out(P(-1, 0), P(1, 0), P(0, 1), col, ref);
    }
    return this;
  }
  // a fin along the back or under the belly: us where, hs how tall there; a spiny one is a row of points
  fin(us, hs, top, spiny, lean, col, last = col) {
    const s = top ? 1 : -1, root = (u) => (top ? this.at(u)[0] : -this.at(u)[1]) - s * 0.006;
    for (let k = 0; k + 1 < us.length; k++) {
      const y0 = root(us[k]), y1 = root(us[k + 1]), x0 = this.x(us[k]), x1 = this.x(us[k + 1]), c = C(k === us.length - 2 ? last : col), a = V(x0, y0, 0), b = V(x1, y1, 0), ta = V(x0 - lean, y0 + s * hs[k], 0), tb = V(x1 - lean, y1 + s * hs[k + 1], 0);
      if (spiny) this.t.both(a, ta, b, c); else { this.t.both(a, ta, tb, c); this.t.both(a, tb, b, c); }
    }
    return this;
  }
  // the paired fins, low on the body or at its middle; on a fish lying on its side they are folded to it
  pair(u, len, low, col, edge, fold) {
    for (const s of [1, -1]) {
      const a = low ? this.flank(u, 1, s) : this.flank(u, 0.72, s), b = low ? this.flank(u + 0.045, 1, s) : this.flank(u + 0.035, 0.85, s);
      const tip = a.clone().add(V(-len * (low ? 0.55 : 0.85), -len * (low ? 0.75 : 0.3), s * len * (low ? 0.35 : 0.6))); if (fold) tip.z = s * Math.min(Math.abs(tip.z), this.wide * 1.04);
      this.t.both(a, tip, b, C(edge), C(col), C(col));
    }
    return this;
  }
  tail(h, fork, col, root, low) {
    const [top, bot] = this.at(1), x = this.x(1) + 0.01, a = V(x, top * 0.9, 0), b = V(x, -bot * 0.9, 0), n = V(-0.5 + fork, 0, 0), c = C(col), r = C(root);
    this.t.both(a, V(-0.5, h, 0), n, r, c, c); this.t.both(a, n, b, r, c, r); this.t.both(b, n, V(-0.5, -h, 0), r, c, C(low)); return this;
  }
  eye(u, r, v, iris) {
    for (const s of [1, -1]) {
      const n = V(0.25, 0.35, s * 0.9).normalize(), p = this.flank(u, v, s).addScaledVector(n, 0.006), ax = n.clone().cross(V(0, 1, 0)).normalize(), ay = ax.clone().cross(n).normalize(), ref = p.clone().addScaledVector(n, -1);
      const ring = (o, m, rr, c) => { for (let k = 0; k < m; k++) { const P = (q) => o.clone().addScaledVector(ax, Math.cos((q / m) * Math.PI * 2) * rr).addScaledVector(ay, Math.sin((q / m) * Math.PI * 2) * rr); this.t.out(o, P(k), P(k + 1), c, ref); } };
      ring(p, 10, r, C(iris)); ring(p.clone().addScaledVector(n, 0.004), 8, r * 0.52, C(0x17171a));
    }
    return this;
  }
  gill(u, col) { // the gill cover's edge, a dark sliver down each side of the head
    for (const s of [1, -1]) {
      const [a, b, d, m] = [[u, 0.12], [u + 0.035, 0.55], [u - 0.005, 0.95], [u + 0.012, 0.55]].map(([x, v]) => this.flank(x, v, s).add(V(0, 0, s * 0.005))), ref = V(a.x, a.y, 0);
      this.t.out(a, b, m, C(col), ref); this.t.out(m, b, d, C(col), ref);
    }
    return this;
  }
}
const FISH = {
  walleye(f) { // a brassy torpedo, dark saddles, a black blotch behind the spines, a white tip under the tail, a big pale eye
    const m = new Maker([[0, .012, .014, .012], [.06, .034, .032, .03], [.14, .058, .054, .046], [.24, .078, .076, .058], [.36, .09, .09, .062], [.5, .086, .088, .058], [.64, .068, .07, .046], [.78, .046, .048, .032], [.9, .03, .03, .018], [1, .026, .026, .009]]);
    const pal = [0x4a4628, 0x8a7a36, 0xc4ad5c, 0xf0ead4], bar = [0x2c2b1b, 0x5e5429, 0xc4ad5c, 0xf0ead4];
    return m.skin(14, (i, z) => C((i >= 4 && i % 2 === 0 ? bar : pal)[z])).gill(.215, 0x3a3620).eye(.085, .023, .18, 0xe9e7da)
      .fin([.3, .335, .37, .405, .44, .475, .51, .53], [.05, .085, .09, .088, .08, .066, .045, 0], true, true, .018, 0x7a7038, 0x1f1e16).fin([.58, .63, .69, .74], [.068, .066, .05, .01], true, false, .02, 0x6f6634)
      .fin([.63, .67, .72, .745], [.052, .05, .03, 0], false, false, .02, 0xd4c084).pair(.25, .08, false, 0xc2ab62, 0xa8924e, f).pair(.37, .075, true, 0xddca90, 0xc2ab62, f).tail(.098, .05, 0x625a32, 0x7d7038, 0xf5f1e4);
  },
  smallmouth(f) { // deep and bronze, upright bars, a red eye, low spines joined to a tall soft fin
    const m = new Maker([[0, .016, .02, .015], [.06, .05, .046, .036], [.14, .088, .08, .052], [.24, .122, .112, .064], [.38, .146, .146, .07], [.52, .14, .14, .064], [.66, .108, .108, .05], [.8, .068, .066, .032], [.91, .046, .046, .018], [1, .044, .044, .01]]);
    const pal = [0x3b3720, 0x7b5c2a, 0x94733a, 0xd8cca8], bar = [0x2f2c1b, 0x5b4522, 0x7a5d2e, 0xd8cca8], ink = C(0x2f2a17);
    return m.skin(18, (i, z) => C((i >= 5 && i <= 15 && i % 2 ? bar : pal)[z])).gill(.24, 0x2c2716).eye(.092, .019, .16, 0xc23a26).spot(.15, .42, .075, .013, ink).spot(.165, .74, .065, .012, ink)
      .fin([.31, .345, .38, .415, .45, .485, .52, .55], [.028, .05, .054, .052, .048, .042, .034, .03], true, true, .014, 0x54451f).fin([.55, .6, .67, .73, .77], [.04, .104, .108, .076, .01], true, false, .028, 0x4a3d1d)
      .fin([.62, .66, .72, .77], [.02, .072, .06, .005], false, false, .028, 0x64512a).pair(.27, .09, false, 0x8a6c36, 0x64512a, f).pair(.37, .08, true, 0x94733a, 0x64512a, f).tail(.13, .03, 0x44391c, 0x64512a, 0x44391c);
  },
  pike(f) { // a long green log with a duck's bill, pale beans in rows, one fin far back by the rusty tail
    const m = new Maker([[0, .006, .012, .026], [.05, .014, .02, .034], [.12, .024, .03, .04], [.2, .038, .042, .046], [.28, .054, .056, .052], [.42, .062, .066, .056], [.58, .062, .066, .054], [.72, .056, .06, .046], [.84, .04, .042, .03], [.93, .028, .028, .016], [1, .026, .026, .008]], 0.86);
    const pal = [0x34502d, 0x55733a, 0x7f9150, 0xece7c8], bean = C(0xdad99e); m.skin(14, (i, z) => C(pal[z])).gill(.245, 0x2a3d24).eye(.145, .014, .12, 0xdcc452);
    for (let k = 0; k < 8; k++) m.spot(.3 + k * .082, .22, .036, .015, bean).spot(.335 + k * .082, .6, .034, .014, bean);
    for (let k = 0; k < 5; k++) m.spot(.32 + k * .12, .9, .026, .011, bean);
    return m.fin([.7, .735, .78, .825, .865], [.03, .074, .078, .06, .008], true, false, .03, 0xa9582f, 0x5c3a22).fin([.72, .75, .79, .83, .865], [.02, .06, .062, .045, .006], false, false, .03, 0xb5633a, 0x5c3a22)
      .pair(.26, .065, false, 0xb8683a, 0x8f9150, f).pair(.5, .06, true, 0xb8683a, 0x8f9150, f).tail(.092, .045, 0xa9582f, 0x4a3a24, 0xa9582f);
  },
  laketrout(f) { // grey-green with pale spots, a deep fork, a little fat fin, white-edged orange fins below
    const m = new Maker([[0, .012, .014, .012], [.06, .034, .034, .03], [.14, .06, .058, .046], [.25, .082, .084, .058], [.4, .094, .1, .062], [.55, .086, .092, .056], [.7, .064, .066, .042], [.83, .04, .04, .026], [.93, .028, .028, .014], [1, .028, .028, .008]]);
    const pal = [0x38463f, 0x566a61, 0x7f8c80, 0xe8e4d4], dot = C(0xdedbc0); m.skin(13, (i, z) => C(pal[z])).gill(.21, 0x2c3833).eye(.08, .015, .2, 0xd4cfb4);
    for (let k = 0; k < 8; k++) m.spot(.25 + k * .088 + (k % 2) * .012, .05 + (k % 3) * .05, .02, .016, dot).spot(.29 + k * .084, .42 + (k % 2) * .1, .022, .017, dot);
    for (let k = 0; k < 6; k++) m.spot(.27 + k * .11, .8 - (k % 2) * .08, .018, .014, dot);
    return m.fin([.4, .43, .49, .545, .575], [.03, .078, .074, .05, .006], true, false, .026, 0x4f6158).fin([.765, .79, .81], [0, .026, 0], true, true, .02, 0x4f6158).fin([.655, .672], [.05, .058], false, false, .026, 0xf5f1e4)
      .fin([.672, .73, .775], [.058, .04, .004], false, false, .026, 0xb8703c).pair(.24, .08, false, 0xb8703c, 0xf5f1e4, f).pair(.5, .065, true, 0xc07840, 0xf5f1e4, f).tail(.122, .09, 0x46564f, 0x566a61, 0x46564f);
  },
  crappie(f) { // a silver plate, deep and thin, broken black marks that make no bars, wide dark fins above and below
    const m = new Maker([[0, .014, .018, .013], [.06, .044, .05, .03], [.13, .074, .092, .042], [.22, .126, .136, .05], [.34, .18, .168, .053], [.47, .188, .172, .05], [.6, .158, .146, .042], [.73, .106, .102, .031], [.85, .066, .064, .019], [.93, .05, .05, .012], [1, .048, .048, .009]], 0.82);
    const pal = [0x3f4d48, 0x8f9c94, 0xc3cbc0, 0xeeebdc], fr = (x) => x % 1; m.skin(16, (i, z) => C(pal[z])).gill(.235, 0x3a4642).eye(.092, .023, .16, 0xd8cfa8);
    for (let k = 0; k < 26; k++) m.spot(.27 + .64 * fr(k * .618), .04 + .78 * Math.pow(fr(k * .414 + .1), 1.3), .026 + .014 * fr(k * .37), .02 + .01 * fr(k * .73), C(k % 3 ? 0x35403e : 0x64736d));
    return m.fin([.36, .4, .44, .48, .53, .6, .68, .74], [.02, .05, .075, .1, .128, .135, .09, .01], true, false, .03, 0x55635d).fin([.4, .44, .49, .54, .61, .69, .75], [.02, .055, .09, .125, .13, .085, .008], false, false, .03, 0x5f6e67)
      .pair(.27, .1, false, 0xaab5ac, 0x7d8b84, f).pair(.31, .09, true, 0x7d8b84, 0x55635d, f).tail(.128, .034, 0x55635d, 0x7d8b84, 0x55635d);
  },
  perch(f) { // humped and gold, dark bars, orange fins below
    const m = new Maker([[0, .014, .016, .013], [.06, .04, .04, .032], [.14, .075, .07, .046], [.24, .12, .1, .056], [.34, .142, .122, .06], [.48, .128, .124, .056], [.62, .098, .1, .044], [.76, .064, .066, .03], [.89, .04, .04, .017], [1, .036, .036, .009]]);
    const pal = [0x4b572b, 0xc9a836, 0xdcc060, 0xf2ebd2], bar = [0x303b20, 0x3f4a24, 0x8f8a3a, 0xf2ebd2];
    return m.skin(18, (i, z) => C((i >= 4 && i <= 15 && i % 2 ? bar : pal)[z])).gill(.225, 0x3a4424).eye(.09, .021, .2, 0xdcaa32)
      .fin([.26, .295, .33, .365, .4, .435, .47, .505, .53], [.04, .09, .104, .104, .098, .086, .07, .05, 0], true, true, .016, 0x66712f, 0x20241a).fin([.56, .6, .66, .715], [.07, .076, .055, .008], true, false, .022, 0x8d8c3a)
      .fin([.62, .655, .7, .74], [.03, .06, .045, .004], false, false, .022, 0xe0732a).pair(.26, .075, false, 0xd9c070, 0xc9a836, f).pair(.36, .08, true, 0xe0732a, 0xe88a3a, f).tail(.098, .036, 0x8a8436, 0xa39a3e, 0x8a8436);
  },
};
export function fishTris(species, lying = false) {
  const m = (FISH[species] || FISH.walleye)(lying), T = m.t, seen = new Set(), y0 = m.wide * LONG * 1.05;
  for (const p of T.p) if (!seen.has(p)) { seen.add(p); p.multiplyScalar(LONG); p.x += BACK; if (lying) p.set(p.x, y0 - p.z, p.y); }
  if (lying) for (const n of new Set(T.n)) n.set(n.x, -n.z, n.y);
  return T;
}

// --- the tackle ---------------------------------------------------------------------------------------------------------
// The Unity game's shapes stand eye up, x across and z toward you; q(x, y, z) lays one down: y along +x, z up, x along +z
const q = (x, y, z = 0) => V(y, z, x);
const STEEL = 0x767b84, WIRE = 0x9a9fa6, BRASS = 0xc29a48, RED = 0xc0332a, CREAM = 0xf2e8d5, WHITE = 0xf4f1ea, BLACK = 0x1c1c1f;
const bend = (pts, n = 4) => new THREE.CatmullRomCurve3(pts).getPoints((pts.length - 1) * n);
// a body from rings [along, half across, half deep, shift across]; col(along, a) with a from the belly side (0) over the up side
function loft(T, rings, col, S = 10, sub = 3) {
  const R = [], N = rings.length;
  for (let i = 0; i < N - 1; i++) for (let j = 0; j < sub + (i === N - 2 ? 1 : 0); j++) {
    const t = j / sub, e = [rings[Math.max(0, i - 1)], rings[i], rings[i + 1], rings[Math.min(N - 1, i + 2)]];
    R.push([0, 1, 2, 3].map((k) => { const [a, b, c, d] = e.map((r) => r[k] || 0), v = 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t); return k === 0 ? lerp(b, c, t) : k < 3 ? Math.max(0.12, v) : v; }));
  }
  const P = R.map(([y, rx, rz, dx]) => Array.from({ length: S }, (_, k) => { const a = (k / S) * Math.PI * 2; return q(dx + Math.cos(a) * rx, y, Math.sin(a) * rz); }));
  T.skin(P, (i, k) => col((R[i][0] + R[i + 1][0]) / 2, ((k + 0.5) / S) * Math.PI * 2));
  return (y) => { let i = 0; while (i < R.length - 2 && R[i + 1][0] < y) i++; const t = clamp01((y - R[i][0]) / (R[i + 1][0] - R[i][0] || 1)); return [1, 2, 3].map((k) => lerp(R[i][k], R[i + 1][k], t)); }; // the section there
}
// a painted dab lying on a loft, both sides of it: x across (share of the half width), y along
function dab(T, sect, x, y, rx, ry, col, lift = 0.08, m = 8) {
  const [w, d, dx] = sect(y), z = d * Math.sqrt(Math.max(0.05, 1 - x * x)) + lift, o = V(0, 0, 0);
  for (const s of [1, -1]) for (let k = 0; k < m; k++) { const P = (i) => q(dx + x * w + Math.cos((i / m) * 6.2832) * rx, y + Math.sin((i / m) * 6.2832) * ry, s * z); T.out(q(dx + x * w, y, s * z), P(k), P(k + 1), C(col), o.copy(q(dx + x * w, y, 0))); }
}
const loop = (T, x, y, r = 0.55) => T.tube(Array.from({ length: 9 }, (_, k) => q(x + Math.cos((k / 8) * 6.2832) * r, y + Math.sin((k / 8) * 6.2832) * r)), 0.16, C(WIRE), 4);
// a hook hung from (x, y), or a treble of them; turn leans it across
function hook(T, x, y, s, treble, turn = 0) {
  const c = Math.cos(turn), n = Math.sin(turn);
  for (let k = 0; k < (treble ? 3 : 1); k++) {
    const a = treble ? (k / 3) * 6.2832 + 0.3 : 0, ca = Math.cos(a), sa = Math.sin(a), P = (o, d) => q(x + (o * ca * c + d * n) * s, y + (o * ca * n - d * c) * s, o * sa * s);
    T.tube(bend([P(0, 0), P(0, 2.4), P(0.7, 3.5), P(1.7, 3.1), P(1.9, 1.9)], 3), 0.15 * s, C(STEEL), 4); T.tube([P(1.9, 1.9), P(1.45, 2.3)], (t) => 0.13 * s * (1 - 0.8 * t), C(STEEL), 3);
  }
}
const LURES = {
  jig(T, k, tint) {
    const minnow = k === 'jigminnow', t = tint || C(minnow ? 0xd96a2a : 0xd8b84a);
    T.tube(bend([q(0, 5.6), q(0.2, 1), q(0.4, -3.4), q(1.6, -5), q(3.4, -4.4), q(3.9, -2.2)], 3), 0.22, C(STEEL), 4);
    if (minnow) { const s = loft(T, [[-7.4, .4, .3], [-3, 1.5, .9], [1.4, 1.8, 1.1], [4.4, 1.1, .9]], (y, a) => C(Math.cos(a) < -0.1 ? 0x5f7078 : 0xdfe4dc)); T.plate(q(0, 0), [[-6.8, 0], [-10, -1.9], [-9, 0], [-10, 1.9]], 0.15, C(0x8fa0a4)); dab(T, s, -0.2, 2.9, .32, .32, BLACK); }
    else { loft(T, [[-4.4, 1.1, .9], [-1, 1.4, 1.2], [3.6, 1.5, 1.3]], (y) => (Math.floor((y + 9) / 0.9) % 2 ? t : t.clone().multiplyScalar(0.78)), 9, 5); T.tube(bend([q(0, -4), q(-.6, -6.6), q(-3, -7.8), q(-4.2, -5.6), q(-3, -4.2)], 3), (f) => 0.95 * (1 - 0.6 * f), t, 6); }
    T.ball(q(0, 5.4), 2.2, 2.2, 2.2, minnow ? t : C(0xc0392b)); for (const s of [1, -1]) { T.ball(q(-.4, 5.9, 1.75 * s), .75, .45, .75, C(WHITE), 8, 4); T.ball(q(-.4, 5.9, 2.1 * s), .4, .3, .4, C(BLACK), 7, 4); } loop(T, -1.6, 7.6);
  },
  spinner(T, k, tint) { // (the Mepps: one broad gold blade swung out from its wire, a red bead, a dressed tail; nothing else in the box is so round)
    const t = tint || C(BRASS), pale = t.clone().lerp(C(0xffffff), 0.45), dk = t.clone().multiplyScalar(0.45);
    T.tube([q(-1.4, 8.4), q(-1.4, -5)], 0.24, C(WIRE), 4); loop(T, -1.4, 9.1, .75);
    const B = Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * 6.2832; return [Math.cos(a) * 5.2, Math.sin(a) * (3.3 - 0.7 * Math.cos(a))]; }), turn = (l, m) => l.map(([y, x]) => [y * m * 0.93 - x * m * 0.36, x * m * 0.93 + y * m * 0.36]);
    T.plate(q(1.6, 3, 1.3), turn(B, 1), 0.18, t); T.plate(q(1.3, 3.2, 1.32), turn(B, 0.58), 0.28, pale); for (const [x, y] of [[3.6, 5.2], [3.9, 2.6], [2.8, 0.2]]) T.plate(q(x, y, 1.34), Array.from({ length: 6 }, (_, i) => [Math.cos(i * 1.0472) * .55, Math.sin(i * 1.0472) * .55]), 0.3, dk);
    loft(T, [[-1.6, .6, .6], [-.8, 1.35, 1.35], [.4, 1.35, 1.35], [1.2, .6, .6]].map(([y, a, c]) => [y - 1, a, c, -1.4]), () => C(RED), 10, 2); loft(T, [[-5.2, .8, .8, -1.4], [-4.4, 1.2, 1.2, -1.4], [-3.4, 1.2, 1.2, -1.4], [-2.7, .7, .7, -1.4]], () => t, 10, 2); hook(T, -1.4, -5, 1.1, true);
    for (let i = 0; i < 7; i++) { const f = i / 6 - 0.5; T.tube([q(-1.4, -5, 0), q(-1.4 + f * 2.6, -7.4, .6 * (i % 2 ? 1 : -1)), q(-1.4 + f * 4.2, -10.4 + Math.abs(f) * 2, .5 * (i % 2 ? 1 : -1))], (r) => 0.55 - 0.3 * r, i % 2 ? C(0x7a4a2c) : C(CREAM), 4); }
  },
  spinnerbait(T, k, tint) {
    const t = tint || C(0xb8d03a), dark = t.clone().multiplyScalar(0.7);
    T.tube(bend([q(-1, -2), q(-3.6, 3.4), q(-4.2, 5.2), q(-2.4, 5.4), q(4, 5.8)], 3), 0.24, C(WIRE), 4); T.plate(q(5.2, 3, 0.4), [[3.6, 0], [1.4, 1.5], [-1.8, 1.4], [-4.8, .3], [-1.8, -1.4], [1.4, -1.5]], 0.17, C(BRASS)); hook(T, .2, -3, 1.1, false);
    for (let i = 0; i < 9; i++) { const f = i / 8 - 0.5; T.tube(bend([q(-.8, -2, .4), q(.6 + f * 4, -4.6, .9), q(1.2 + f * 8.4, -9.4 + Math.abs(f) * 2, .5 + (i % 2) * .5)], 2), (r) => 0.5 - 0.2 * r, i % 3 === 0 ? C(WHITE) : i % 3 === 1 ? t : dark, 4); }
    T.ball(q(-1.1, -1.4, .3), 1.5, 1.6, 1.7, t); T.ball(q(-.8, -1, 1.8), .45, .35, .45, C(BLACK), 7, 4);
  },
  spoon(T, k, tint) {
    const weed = k === 'silverminnow', old = k === 'copperspoon', t = tint || C(weed ? 0xc7cbcf : old ? 0xb87333 : RED);
    hook(T, 0, -5.4, 1.05, !weed); const s = loft(T, [[-6.4, .7, .25], [-4.6, 2.3, .6], [-1, 3, .75], [3.4, 2.1, .6], [6.6, 1, .35], [7.6, .4, .25]], (y, a) => (k === 'spoon' && Math.abs(Math.cos(a)) < 0.35 ? C(CREAM) : t), 12);
    if (weed) T.tube(bend([q(.2, 5.6, .8), q(1.7, 1, 1.6), q(2.4, -6, 1.4), q(2.5, -8.4, .6)], 3), 0.18, C(0x8d939b), 4);
    else if (old) for (let i = 0; i < 14; i++) dab(T, s, 0.9 * (((i * 0.37) % 1) - 0.5) * 1.4, -4.4 + 9 * ((i * 0.618) % 1), .3, .3, i % 2 ? 0x7e4c22 : 0xdb9a62, 0.06, 6);
    loop(T, 0, 8.2, .6);
  },
  plug(T, k, tint) {
    const top = k === 'topwater', ban = k === 'lazyike', joint = k === 'crankbait', ced = k === 'cedarminnow';
    const back = C(joint ? 0x1f4f8a : ced ? 0x4f6a3a : ban ? 0x3b3c46 : RED), side = joint ? C(0xd6e0e4) : ced ? C(0xd9c88a) : top ? C(CREAM) : tint || C(0xd9b23a), belly = ban ? side : C(top ? CREAM : joint ? 0xe8763a : WHITE); // (the Rapala: a long blue and silver minnow in two halves, orange under)
    const col = (y, a) => (top ? (y > 4.6 ? back : belly) : Math.cos(a) < -0.35 ? back : Math.cos(a) > 0.6 ? belly : side);
    hook(T, ban ? 2 : 1.6, 2.2, .72, true, 0.7); hook(T, 0, ban ? -6.6 : -7.3, .82, true); let s;
    if (ban) s = loft(T, [[-7.4, .6, .6, 1.4], [-4, 1.7, 1.5, .1], [0, 2.1, 1.9, -.6], [4, 1.9, 1.8, 0], [7.2, 1.5, 1.4, 1.4], [8, .6, .6, 1.8]], col);
    else if (joint) { loft(T, [[-7.8, .5, .4], [-4.4, 1.7, 1.2], [-1.6, 2, 1.4]], col); T.plate(q(0, -7.6), [[.6, 0], [-2.6, -1.9], [-1.7, 0], [-2.6, 1.9]], .16, back); T.tube([q(0, -1.9), q(0, .5)], .34, C(0xb9bdc1), 5); s = loft(T, [[.2, 2, 1.4], [3.4, 2.4, 1.8], [6.6, 1.8, 1.4], [8.4, .5, .5]], col); }
    else s = loft(T, [[-7.6, .5, .4], [-4.6, 1.4, 1.1], [.4, 2, 1.6], [5, 1.9, 1.6], [8, top ? 1.3 : .7, top ? 1.2 : .6], [8.6, top ? .9 : .2, top ? .8 : .2]], col);
    if (ced) for (let i = 0; i < 4; i++) dab(T, s, -0.2, -3.6 + i * 2.1, .85, .3, 0x4f6a3a, 0.05); if (ban) for (let i = 0; i < 4; i++) dab(T, s, 0.1, -4.4 + i * 2.6, .45, .32, RED, 0.06);
    const ey = joint ? 5.7 : 6.2; dab(T, s, -0.15, ey, .62, .62, WHITE, 0.07, 10); dab(T, s, -0.15, ey, .33, .33, BLACK, 0.12);
    if (joint) T.plate(q(1.5, 8.6), [[-1, -.9], [-1, .9], [1, 2.3], [2.6, 2.4], [2.8, 1], [1.4, -.4]], .15, C(0xcfe0e2)); loop(T, ban ? 1.8 : 0, ban ? 8.6 : 9.2);
  },
  leech(T, k, tint) { // a live ribbon, dark, waving, on a small hook
    const n = 9, W = [.5, .95, 1.15, 1.2, 1.15, 1, .85, .6, .25], P = (i, s) => q(s * W[i] + 0.9 * Math.sin(i * 0.95), 3.6 - i * 0.95, 0.35 * Math.sin(i * 1.3) + (s ? 0 : 0.28)), t = tint || C(0x57443c);
    for (let i = 0; i + 1 < n; i++) for (const s of [1, -1]) { T.both(P(i, 0), P(i, s), P(i + 1, s), i % 2 ? t : C(0x4b3a33)); T.both(P(i, 0), P(i + 1, s), P(i + 1, 0), i % 2 ? t : C(0x4b3a33)); } // (low facets, both faces)
    hook(T, 0.4, 3.9, 0.55, false);
  },
};
const SHAPE = { jig: 'jig', jigminnow: 'jig', spinner: 'spinner', spinnerbait: 'spinnerbait', spoon: 'spoon', silverminnow: 'spoon', copperspoon: 'spoon', crankbait: 'plug', lazyike: 'plug', topwater: 'plug', cedarminnow: 'plug', leech: 'leech' };
export function lureTris(kind, tint = null) { const T = new Tris(), s = SHAPE[kind] || 'jig'; LURES[s](T, SHAPE[kind] ? kind : 'jig', tint); return T; }
// a round float, red over cream, a dark stick through it
export function bobberTris() {
  const T = new Tris(); T.ball(V(0, 0.005, 0), 0.066, 0.066, 0.066, (h) => C(h > 0 ? 0xc8452e : 0xf2e8d5), 14, 8);
  T.tube([V(0, 0.06, 0), V(0, 0.19, 0)], (t) => 0.011 - 0.003 * t, C(0x34343a), 6); T.tube([V(0, -0.055, 0), V(0, -0.08, 0)], 0.009, C(0x34343a), 6); return T;
}
