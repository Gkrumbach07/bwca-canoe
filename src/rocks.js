import * as THREE from 'three';
import { mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from './rng.js';
import { makeLookMaterial, FOLIAGE_WRAP } from './shading.js';
import { bakeOcclusion } from './occlusion.js';
import { applyWet } from './weather.js';
import { applySnow } from './snow.js';
import { applyRockPaint } from './rock-paint.js';

// The solid register: smooth, rounded volumes under the look's smooth Lambert (shading.js), with occlusion
// baked into the vertex colour (occlusion.js), the way Firewatch paints rock, bark and canopy: the colour
// arrives through the light. No ramp, no rim.

// The material for bark, props, the canoe and the walker: plain Lambert. (The name is the old one, kept so
// the canoe, the props and the fishing kit need no change; nothing in it is toon any more.)
export function makeToonMaterial(opts = {}) { return makeLookMaterial(opts, { wrap: 0, name: 'look-solid' }); }

// The rock: plain Lambert on a nearly flat warm grey, so the colour comes from the light. Only the sky fill is
// turned for it: the hemisphere's blue sky over its dark ground drew every face turned from the sun a cold
// navy on the pink-grey granite. The fill keeps its coolness but loses most of its saturation and is raised by
// a third, so the shade side reads a cool grey with the form still in it (a uniform: tune it live).
export const ROCK_FILL = { saturation: 0.8, lift: 1.3 };
export function makeRockMaterial() {
  const u = { uRockFill: { value: new THREE.Vector2(ROCK_FILL.saturation, ROCK_FILL.lift) } };
  const m = makeLookMaterial({}, {
    wrap: 0, name: 'look-rock',
    compile: (shader) => {
      Object.assign(shader.uniforms, u);
      shader.fragmentShader = shader.fragmentShader
        .replace('void RE_IndirectDiffuse_Look(', 'uniform vec2 uRockFill;\nvoid RE_IndirectDiffuse_Look(')
        .replace('reflectedLight.indirectDiffuse += irradiance * lookSky',
          'vec3 rockIrr = mix( vec3( dot( irradiance, vec3( 0.2126, 0.7152, 0.0722 ) ) ), irradiance, uRockFill.x ) * uRockFill.y;\n  reflectedLight.indirectDiffuse += rockIrr * lookSky');
      applyRockPaint(shader); // the plates, the cracks, the lichen and the water's marks (rock-paint.js)
      applyWet(shader, { porosity: '0.5', gloss: '0.7' }); // rain: granite darkens a little and shines
      applySnow(shader, { foot: true }); // snow on the tops, the foot buried in the pack (snow.js)
    },
  });
  m.userData.u = u;
  return m;
}
// Vegetation: the wrap is read per vertex (aWrap, written by smoothToon): leaves wrap the light past the
// terminator (dotNL * 0.6 + 0.4), bark does not.
export function makeFoliageMaterial(opts = {}, compile = null, name = 'look-foliage') {
  return makeLookMaterial(opts, { wrap: 'varying', name, compile });
}

// Which vertices are foliage: greens and yellows with some saturation (bark, snow-white birch and grey are
// not), the same test vegetation.js uses for the leaves the seasons turn.
const _c = new THREE.Color(), _hsl = { h: 0, s: 0, l: 0 };
function tagWrap(geo) {
  const col = geo.getAttribute('color'), w = new Float32Array(col.count);
  for (let i = 0; i < col.count; i++) {
    _c.setRGB(col.getX(i), col.getY(i), col.getZ(i)).getHSL(_hsl);
    w[i] = _hsl.s > 0.2 && _hsl.h > 0.1 && _hsl.h < 0.47 ? FOLIAGE_WRAP : 0;
  }
  geo.setAttribute('aWrap', new THREE.BufferAttribute(w, 1));
  return geo;
}

// Where a welded part stands on the ground: anything taller than 0.8 m whose base reaches within 0.6 m of
// its origin is a plant (trees are sunk ~0.3 m into the ground by placement), so its occlusion bake gets a
// ground plane there; small parts (the walker's pieces, the fishing kit) float free.
function groundOf(geo) {
  geo.computeBoundingBox();
  const b = geo.boundingBox;
  return b.min.y < 0.6 && b.max.y > 0.8 ? 0.3 : null;
}

// GeoBuilder output is flat: three unshared vertices per face. Weld the faces that share a position and a
// colour and recompute the normals, so each coloured part (a canopy cone, a trunk, a hull) shades as one
// smooth volume while the colour boundaries stay crisp; tag the foliage for the wrapped light and bake the
// occlusion into the colour.
export function smoothToon(geo) {
  geo.deleteAttribute('normal');
  const g = mergeVertices(geo, 1e-4);
  g.computeVertexNormals();
  tagWrap(g);
  bakeOcclusion(g, { ground: groundOf(g) });
  g.computeBoundingSphere();
  return g;
}

// Like smoothToon, but edges sharper than `angle` stay creased: for a hull or a box, where the keel and
// the stem must not blur into the sides. Occlusion baked in, no ground (a hull floats).
export function creasedToon(geo, angle = Math.PI / 3) {
  geo.deleteAttribute('normal');
  const g = toCreasedNormals(mergeVertices(geo, 1e-4), angle);
  bakeOcclusion(g, { rays: 20 });
  g.computeBoundingSphere();
  return g;
}

// ---------- the Shield rock: Campo Santo's shape sheet ----------------------------------------------------
//
// Every rock is one or more convex stones. The near ones are worn (worn(): a few planes met on rounded edges); the cliffs,
// the scree and the far twins are blocks cut from planes with chamfered edges (addBlock). The families (docs/look.md, pass 3)
// slanted, flats and erratic keep their names in placement. Every family stands on its base, the plane y = 0, inside FOOT, and
// placement seats it so that whole base is under the terrain mesh. Colour: one warm granite ink a stone and the occlusion baked
// in against a ground plane where it meets the ground; its cracks, plates and lichen are the shader's (rock-paint.js).

const V3 = THREE.Vector3;
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const plane = (x, y, z, h) => { const n = new V3(x, y, z).normalize(); return { n, h }; };

// 3D value noise for the colour (lichen, tone), in [0, 1]
function hash3(x, y, z, s) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683) + Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function noise3(x, y, z, s) {
  const x0 = Math.floor(x), y0 = Math.floor(y), z0 = Math.floor(z);
  const f = (t) => t * t * (3 - 2 * t), fx = f(x - x0), fy = f(y - y0), fz = f(z - z0);
  const L = (a, b, t) => a + (b - a) * t;
  const c = (i, j, k) => hash3(x0 + i, y0 + j, z0 + k, s);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), fx), L(c(0, 1, 0), c(1, 1, 0), fx), fy), L(L(c(0, 0, 1), c(1, 0, 1), fx), L(c(0, 1, 1), c(1, 1, 1), fx), fy), fz);
}

// The convex block bounded by planes { n (unit), h }: n·p <= h. Returns its corners and, for every plane that
// makes a face, the face's corners counter-clockwise seen from outside (and the plane, with whatever tags the
// caller put on it), or null if the planes bound nothing.
function polytope(planes) {
  const verts = [], on = [];
  const t1 = new V3(), t2 = new V3(), t3 = new V3();
  const np = planes.length;
  for (let i = 0; i < np; i++) for (let j = i + 1; j < np; j++) for (let k = j + 1; k < np; k++) {
    const a = planes[i], b = planes[j], d = planes[k];
    t1.crossVectors(b.n, d.n);
    const det = a.n.dot(t1);
    if (Math.abs(det) < 1e-7) continue;
    t2.crossVectors(d.n, a.n); t3.crossVectors(a.n, b.n);
    const p = new V3().copy(t1).multiplyScalar(a.h).addScaledVector(t2, b.h).addScaledVector(t3, d.h).divideScalar(det);
    let inside = true;
    for (let m = 0; m < np && inside; m++) if (planes[m].n.dot(p) > planes[m].h + 1e-6) inside = false;
    if (!inside) continue;
    let q = verts.findIndex((v) => v.distanceToSquared(p) < 1e-9);
    if (q < 0) { q = verts.length; verts.push(p); on.push(new Set()); }
    on[q].add(i); on[q].add(j); on[q].add(k);
  }
  const faces = [], c = new V3(), u = new V3(), w = new V3(), d = new V3();
  for (let i = 0; i < np; i++) {
    const ids = [];
    for (let q = 0; q < verts.length; q++) if (on[q].has(i)) ids.push(q);
    if (ids.length < 3) continue;
    const n = planes[i].n;
    c.set(0, 0, 0); for (const q of ids) c.add(verts[q]); c.divideScalar(ids.length);
    u.set(Math.abs(n.x) < 0.9 ? 1 : 0, Math.abs(n.x) < 0.9 ? 0 : 1, 0).cross(n).normalize(); w.crossVectors(n, u);
    const ang = new Map(ids.map((q) => { d.subVectors(verts[q], c); return [q, Math.atan2(d.dot(w), d.dot(u))]; }));
    ids.sort((a, b) => ang.get(a) - ang.get(b));
    let area = 0;
    for (let k = 1; k + 1 < ids.length; k++) area += t1.subVectors(verts[ids[k]], verts[ids[0]]).cross(t2.subVectors(verts[ids[k + 1]], verts[ids[0]])).dot(n) / 2;
    if (area < 1e-5) continue; // the plane only touches an edge or a corner
    faces.push({ n: n.clone(), ids, area, centroid: c.clone(), plane: planes[i] });
  }
  if (faces.length < 4) return null;
  return { verts, faces };
}

// Accumulates the rock's vertices and triangles. Per vertex: position, normal, role (0 a face, 1 the rim of a
// face, 2 a bevel or a corner), how sharp the edge it belongs to is (radians between the faces).
class RockBuilder {
  constructor() { this.p = []; this.n = []; this.role = []; this.sharp = []; this.idx = []; }
  get count() { return this.p.length; }
  vert(p, n, role, sharp = 0) { this.p.push(p.clone()); this.n.push(n.clone()); this.role.push(role); this.sharp.push(sharp); return this.p.length - 1; }
  // a triangle wound to face `ref`
  tri(a, b, c, ref) {
    const pa = this.p[a], e1 = new V3().subVectors(this.p[b], pa), e2 = new V3().subVectors(this.p[c], pa);
    if (e1.cross(e2).dot(ref) < 0) this.idx.push(a, c, b); else this.idx.push(a, b, c);
  }
  // a polygon (its corners in order round it, not necessarily flat) fanned, wound as a whole to face `ref`:
  // its slivers keep the winding of the polygon rather than each guessing its own
  poly(ids, ref) {
    const n = new V3();
    for (let i = 0; i < ids.length; i++) {
      const a = this.p[ids[i]], b = this.p[ids[(i + 1) % ids.length]];
      n.x += (a.y - b.y) * (a.z + b.z); n.y += (a.z - b.z) * (a.x + b.x); n.z += (a.x - b.x) * (a.y + b.y);
    }
    const o = n.dot(ref) < 0 ? [...ids].reverse() : ids;
    for (let i = 1; i + 1 < o.length; i++) this.idx.push(o[0], o[i], o[i + 1]);
  }
  transform(from, m) {
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    for (let i = from; i < this.p.length; i++) { this.p[i].applyMatrix4(m); this.n[i].applyMatrix3(nm).normalize(); }
  }
}

// Adds one chamfered convex block. Every edge of the block bounded by `planes` gets a chamfer of its own width:
// o.bevel times o.edgeW(nf, ng, pa, pb, rng, planeF, planeG), from its two faces (normals, planes) and its ends (0 leaves the edge a crisp
// crease with no chamfer, so one rock has sharp ridges, broad rounded edges where it is exposed and none at its
// foot). The chamfer is a plane of the block itself, cutting the edge back by that width along both faces, so
// the corners where chamfers and faces meet come out of the plane intersection and the surface is closed
// whatever the widths. Its vertices carry the normals of the faces on either side, so a chamfer shades as a
// rounded edge. o.seg: edges longer than this are split so the colour has vertices to vary on; o.dimples: how
// many divots to press into its biggest faces; o.soft(face) true for a face whose normals follow
// o.softNormal(p) instead of its own (a boulder's small facets shade as one round mass, and the edges between two
// of them need no chamfer at all); rng for those. Returns false (and adds nothing) if the planes make no block.
function addBlock(B, planes, o, rng) {
  const plain = polytope(planes);
  if (!plain) return false;
  const isSoft = (p) => !p.chamfer && !!(o.soft && o.soft({ plane: p }));
  // the plain block's edges and their chamfer planes: the bisector of the two faces, through the lines `w` in
  // from the edge along each face
  const edges = new Map(), chamfers = [];
  const key = (a, b) => (a < b ? `${a},${b}` : `${b},${a}`);
  plain.faces.forEach((f, fi) => f.ids.forEach((a, k) => {
    const b = f.ids[(k + 1) % f.ids.length], kk = key(a, b), e = edges.get(kk);
    if (!e) edges.set(kk, { a, b, f: fi, g: -1 }); else e.g = fi;
  }));
  for (const e of edges.values()) {
    if (e.g < 0) return false; // not closed: a degenerate block
    const F = plain.faces[e.f], G = plain.faces[e.g], pa = plain.verts[e.a], pb = plain.verts[e.b];
    if (isSoft(F.plane) && isSoft(G.plane)) continue;
    const w = Math.min(pa.distanceTo(pb) * 0.3, o.bevel * (o.edgeW ? o.edgeW(F.n, G.n, pa, pb, rng, F.plane, G.plane) : 1));
    if (w < 0.004) continue;
    const d = new V3().subVectors(pb, pa).normalize(), m = new V3().crossVectors(d, F.n);
    if (m.dot(new V3().subVectors(F.centroid, pa)) < 0) m.negate(); // into face F
    const n = new V3().addVectors(F.n, G.n).normalize();
    chamfers.push({ n, h: n.dot(pa.clone().addScaledVector(m, w)), chamfer: { f: F.plane, g: G.plane, sharp: Math.acos(Math.min(1, F.n.dot(G.n))) } });
  }
  const poly = polytope([...planes, ...chamfers]);
  if (!poly) return false;
  const { verts, faces } = poly;
  const onPlane = (p, pl) => Math.abs(pl.n.dot(p) - pl.h) < 1e-5;
  const softAt = (pl, n, p) => (isSoft(pl) ? n.clone().lerp(o.softNormal(p), 0.85).normalize() : n);
  // which face lies across each edge of each face
  const across = new Map();
  faces.forEach((f, fi) => f.ids.forEach((a, k) => { const b = f.ids[(k + 1) % f.ids.length]; across.set(`${a}>${b}`, fi); }));
  const other = (a, b) => faces[across.get(`${b}>${a}`)];
  // how sharp an edge between two faces is, for the drybrush: a chamfer's is its edge's; a crease's its own,
  // unless both faces are soft (no edge at all)
  const sharpOf = (F, G) => {
    if (!G) return 0;
    if (F.plane.chamfer) return F.plane.chamfer.sharp;
    if (G.plane.chamfer) return G.plane.chamfer.sharp;
    if (isSoft(F.plane) && isSoft(G.plane)) return 0;
    return Math.acos(Math.min(1, Math.max(-1, F.n.dot(G.n))));
  };
  const segs = (len) => (len > o.seg * 1.5 ? 2 : 1);
  // a face's outline with its long edges split (every face splits a shared edge alike, so they meet exactly)
  const outline = (f) => {
    const out = [];
    f.ids.forEach((a, k) => {
      const b = f.ids[(k + 1) % f.ids.length], s = segs(verts[a].distanceTo(verts[b])), G = other(a, b);
      for (let t = 0; t < s; t++) out.push({ p: verts[a].clone().lerp(verts[b], t / s), corner: t === 0, sharp: sharpOf(f, G), a });
    });
    // a corner takes the sharper of its two edges
    for (let i = 0; i < out.length; i++) if (out[i].corner) out[i].sharp = Math.max(out[i].sharp, out[(i + out.length - 1) % out.length].sharp);
    return out;
  };
  const from = B.count;
  const dimpled = new Set();
  if (o.dimples) {
    const order = faces.map((f, i) => i).filter((i) => !faces[i].plane.chamfer && !isSoft(faces[i].plane) && faces[i].n.y > -0.3 && faces[i].area > 0.25).sort((a, b) => faces[b].area - faces[a].area);
    for (let i = 0; i < Math.min(o.dimples, order.length); i++) dimpled.add(order[Math.floor(rng() * Math.min(order.length, 4))]);
  }
  faces.forEach((f, fi) => {
    const rim = outline(f), ch = f.plane.chamfer;
    if (ch) {
      // a chamfer: its points on either face take that face's normal, its corner points its own
      const ids = rim.map(({ p }) => {
        const n = onPlane(p, ch.f) ? softAt(ch.f, ch.f.n, p) : onPlane(p, ch.g) ? softAt(ch.g, ch.g.n, p) : f.n;
        return B.vert(p, n, 2, ch.sharp);
      });
      B.poly(ids, f.n);
      return;
    }
    // a face: the rim, an inner ring on the faces that look up (room for a lichen blotch, and the drybrush
    // fades out between the two), a centre
    const pts = rim.map((r) => r.p);
    const big = f.area > 0.45, up = f.n.y > 0.3 && f.area > 0.6, soft = isSoft(f.plane);
    const centre = pts.reduce((a, p) => a.add(p), new V3()).divideScalar(pts.length);
    if (dimpled.has(fi)) centre.lerp(pts[Math.floor(rng() * pts.length)], 0.3);
    const rings = [0];
    if ((up && !soft) || dimpled.has(fi)) rings.push(0.5);
    const ringT = new Map();
    const ringIdx = rings.map((t) => pts.map((p, j) => { const q = p.clone().lerp(centre, t), v = B.vert(q, softAt(f.plane, f.n, q), t === 0 ? 1 : 0, t === 0 ? rim[j].sharp : 0); ringT.set(v, t); return v; }));
    const t0 = B.idx.length;
    for (let r = 0; r + 1 < rings.length; r++) for (let j = 0; j < pts.length; j++) {
      const j1 = (j + 1) % pts.length, A = ringIdx[r], C = ringIdx[r + 1];
      B.tri(A[j], A[j1], C[j1], f.n); B.tri(A[j], C[j1], C[j], f.n);
    }
    const last = ringIdx[ringIdx.length - 1];
    if (big || pts.length > 5 || dimpled.has(fi)) {
      const ci = B.vert(centre, softAt(f.plane, f.n, centre), 0);
      for (let j = 0; j < pts.length; j++) B.tri(last[j], last[(j + 1) % pts.length], ci, f.n);
    } else B.poly(last, f.n);
    if (dimpled.has(fi)) {
      // a divot: the inside of the face pressed in, deepest at the centre, its normals from the new shape
      const depth = (0.04 + rng() * 0.05) * Math.sqrt(f.area), inner = new Set();
      for (let i = t0; i < B.idx.length; i++) if (B.role[B.idx[i]] === 0) inner.add(B.idx[i]);
      for (const v of inner) { const t = ringT.has(v) ? ringT.get(v) : 1; B.p[v].addScaledVector(f.n, -depth * t * t * (3 - 2 * t)); }
      const acc = new Map([...inner].map((v) => [v, new V3()])), e1 = new V3(), e2 = new V3();
      for (let i = t0; i < B.idx.length; i += 3) {
        const a = B.idx[i], b = B.idx[i + 1], c = B.idx[i + 2];
        const nrm = e1.subVectors(B.p[b], B.p[a]).cross(e2.subVectors(B.p[c], B.p[a]));
        for (const v of [a, b, c]) if (acc.has(v)) acc.get(v).add(nrm);
      }
      for (const [v, s] of acc) if (s.lengthSq() > 0) B.n[v].copy(s.normalize());
    }
  });
  if (o.matrix) B.transform(from, o.matrix);
  return true;
}

// The support of a set of points along n (how far they reach that way).
const support = (pts, n) => pts.reduce((m, p) => Math.max(m, n.dot(p)), -Infinity);
// Cut a corner or an edge off a block: a plane along n, `depth` in from the furthest corner that way.
function cut(planes, n, depth) {
  const poly = polytope(planes);
  if (!poly) return planes;
  return [...planes, { n: n.clone().normalize(), h: support(poly.verts, n.clone().normalize()) - depth }];
}

// The granite's colours (linear, via THREE.Color): a pink-grey and a cooler grey for the faces, the pale warm
// grey the drybrush lifts the edges to, a pale sage lichen and a dark one.
const GRANITE = [0xc4ab9b, 0xbda89b, 0xc8b09c, 0xb8a79c].map((h) => new THREE.Color(h));

// Paint and bake: the colour per vertex, then the occlusion against a ground plane.
// `bakeTilt`: turn the rock this far about z for the bake (a slanted rock stands tilted, its tail in the ground).
function finish(B, rng, { ground = 0, reach = 0.9, bakeTilt = 0 } = {}) {
  const base = GRANITE[Math.floor(rng() * GRANITE.length)].clone().multiplyScalar(0.94 + rng() * 0.1);
  const s = Math.floor(rng() * 100000), col = new Float32Array(B.count * 3), c = new THREE.Color();
  // one ink for the whole stone: the light's bands give it its planes, rock-paint.js its cracks and its lichen (a colour
  // a vertex, run together over triangles a metre wide, lay on a big boulder in blurred ovals)
  for (let i = 0; i < B.count; i++) {
    c.copy(base).multiplyScalar(1 + (noise3(B.p[i].x * 0.6, B.p[i].y * 0.6, B.p[i].z * 0.6, s) - 0.5) * 0.06);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(B.p.flatMap((p) => [p.x, p.y, p.z]), 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(B.n.flatMap((n) => [n.x, n.y, n.z]), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(B.idx);
  if (bakeTilt) geo.rotateZ(bakeTilt);
  geo.computeBoundingBox();
  bakeOcclusion(geo, { ground, reach, rays: 24, floor: 0.45 });
  // the bake sees nothing over a vertex below its ground plane: those darken toward the floor instead, so a
  // face running into the ground darkens where it meets it
  const pos = geo.getAttribute('position'), cc = geo.getAttribute('color');
  for (let i = 0; i < pos.count; i++) {
    const k = 1 - 0.55 * smooth(0, 0.3, ground - pos.getY(i));
    cc.setXYZ(i, cc.getX(i) * k, cc.getY(i) * k, cc.getZ(i) * k);
  }
  if (bakeTilt) geo.rotateZ(-bakeTilt);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

// A plane with normal along (x, y, z) through the point (px, py, pz)
const through = (x, y, z, px, py, pz) => { const n = new V3(x, y, z).normalize(); return { n, h: n.x * px + n.y * py + n.z * pz }; };
// Every family stands on its base, the plane y = 0, inside FOOT (unit scale): placement.js seats a rock by
// that outline (its ROCK_FOOT holds the same numbers), so a rock that reached past it could show its foot.
export const FOOT = { block: { x0: -1.6, x1: 1.05, z: 0.85 }, slab: { x: 1.18, z: 0.98 }, boulder: { x: 1.0, z: 0.92 } };
const inFoot = (B, from, f) => {
  for (let i = from; i < B.count; i++) {
    const p = B.p[i];
    if (p.y > 0.02) continue;
    if (f.x0 !== undefined ? p.x < f.x0 || p.x > f.x1 || Math.abs(p.z) > f.z : (p.x / f.x) ** 2 + (p.z / f.z) ** 2 > 1) return false;
  }
  return true;
};
// How wide a chamfer an edge gets (a factor on the block's bevel), from its two faces and its ends: none along
// the foot (it is in the ground) nor on the shallow ridges between two planes of one slightly convex face (they
// read by the turn of the light alone); otherwise now and then none (a crisp crease), mostly a narrow one (a
// sharp ridge that still catches the drybrush), and a wide, weathered one on some of the edges that stand up
// into the weather (high on the rock, between faces that look up).
function edgeWidth(nf, ng, pa, pb, rng, { foot = 0.02, plain = 0.22, wideP = 0.12, wideK = 0.4, wide = 1.2 } = {}) {
  if (pa.y < foot && pb.y < foot) return 0;
  if (nf.dot(ng) > Math.cos(0.3)) return 0;
  const exposed = smooth(-0.3, 0.8, (nf.y + ng.y) / 2) * smooth(0.1, 0.6, (pa.y + pb.y) / 2);
  const r = rng(), w = rng();
  if (r < plain) return 0;
  if (r < plain + wideP + wideK * exposed) return wide * (1 + w * 0.75);
  return 0.3 + w * 0.35;
}

// Planes tangent to an ellipsoid (radii rx, ry, rz about centre cy on the y axis) in n directions spread over
// the sphere (a turned Fibonacci set, jittered), each pushed in a little at random: a rounded block of big
// facets. `minY`: directions further down than this are left out (the base is cut flat instead).
function roundPlanes(rng, n, rx, ry, rz, cy, minY = -1, jitter = 0.08) {
  const out = [], turn = rng() * Math.PI * 2, golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = turn + i * golden + (rng() - 0.5) * 0.5;
    const d = new V3(r * Math.cos(a), y + (rng() - 0.5) * 0.2, r * Math.sin(a)).normalize();
    if (d.y < minY) continue;
    const h = Math.sqrt((rx * d.x) ** 2 + (ry * d.y) ** 2 + (rz * d.z) ** 2) * (1 - rng() * jitter) + d.y * cy;
    out.push({ n: d, h });
  }
  return out;
}

// (a) The worn granite (the poster look, 2026-12-26: "big rounded Shield whalebacks and slabs with a few large planes"):
// a stone the frost broke and the ice wore. It is a handful of planes (a tilted top, five to seven sides leaning in, a
// chamfer or two) met on rounded edges: the surface where the planes' shares, in a high power, sum to one. The higher the
// power the crisper the edges. That surface is convex whatever the planes, so the walker's solid (collide.js) stands as it
// is drawn; its normals are its own, so each side takes one flat tone of the light and turns into the next in a clean band.
// planes: [x, y, z] normals over their distances from the origin, which lies in the base (y = 0). rings, segs: the mesh.
const _w = new V3(), _w2 = new V3();
function worn(planes, pw, rings, segs) {
  const P = [], N = [], idx = [];
  for (let r = 0; r <= rings; r++) {
    const e = (r / rings) ** 0.9 * Math.PI * 0.5, top = r === rings;
    for (let q = 0; q < (top ? 1 : segs); q++) {
      const a = (q / segs) * Math.PI * 2, d = new V3(Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)), n = new V3();
      let mx = 1e-4, sum = 0;
      for (const l of planes) mx = Math.max(mx, d.dot(l));
      for (const l of planes) { const v = d.dot(l) / mx; if (v <= 0) continue; const w = v ** (pw - 1); sum += w * v; n.addScaledVector(l, w); }
      P.push(d.divideScalar(mx * sum ** (1 / pw))); N.push(n.normalize());
    }
  }
  const top = rings * segs;
  for (let r = 0; r < rings; r++) for (let q = 0; q < segs; q++) {
    const q1 = (q + 1) % segs, a = r * segs + q, b = r * segs + q1;
    if (r === rings - 1) { idx.push(a, top, b); continue; }
    // cut along the diagonal that bows out, so no quad is dented and the stone stays convex
    const c = a + segs, d = b + segs, out = _w.subVectors(P[c], P[a]).cross(_w2.subVectors(P[b], P[a])).dot(_w2.subVectors(P[d], P[a]));
    if (out <= 0) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b);
  }
  // the base, flat in the ground
  for (let q = 1; q + 1 < segs; q++) idx.push(0, q, q + 1);
  return { P, N, idx };
}
// The planes of one stone: half sizes X and Z, height T; lean: how far its sides lean in; tilt: how far its top falls
function stonePlanes(rng, X, Z, T, { lean = [0.05, 0.4], tilt = 0.12, sides = 5 + Math.floor(rng() * 3), chamfers = 1 + Math.floor(rng() * 2) } = {}) {
  const out = [], turn = rng() * 6.283, at = (a, y, h) => out.push(new V3(Math.cos(a), y, Math.sin(a)).divideScalar(h));
  const ta = rng() * 6.283, tl = tilt * (0.35 + 0.65 * rng());
  out.push(new V3(Math.cos(ta) * tl, 1, Math.sin(ta) * tl).divideScalar(T));
  for (let i = 0; i < sides; i++) { const a = turn + ((i + (rng() - 0.5) * 0.6) * 6.283) / sides; at(a, (lean[0] + rng() * (lean[1] - lean[0])) * (X / T), Math.hypot(X * Math.cos(a), Z * Math.sin(a)) * (0.84 + rng() * 0.16)); }
  for (let i = 0; i < chamfers; i++) { const a = rng() * 6.283, h = Math.hypot(X * Math.cos(a), Z * Math.sin(a)); at(a, (0.75 + rng() * 0.5) * (h / T), h * (1.25 + rng() * 0.2)); }
  return out;
}
// Stones put together into one rock: each { planes, pw, rings, segs, m }, drawn in to stand inside `foot` (FOOT)
function wornRock(rng, stones, foot, o = {}) {
  const B = new RockBuilder();
  for (const st of stones) {
    const g = worn(st.planes, st.pw, st.rings, st.segs), from = B.count;
    g.P.forEach((p, i) => B.vert(p, g.N[i], 0));
    for (const i of g.idx) B.idx.push(from + i);
    if (st.m) B.transform(from, st.m);
  }
  // how far it reaches past the foot's outline, and drawn in by that
  let k = 1;
  for (const p of B.p) k = Math.max(k, foot.x0 !== undefined ? Math.max(p.x / foot.x1, p.x / foot.x0, Math.abs(p.z) / foot.z) : Math.hypot(p.x / foot.x, p.z / foot.z));
  if (k > 1) for (const p of B.p) { p.x /= k * 1.001; p.z /= k * 1.001; }
  return finish(B, rng, o);
}
const SHARD_TILT = 0.48; // the tilt the slanted rock's occlusion is baked at, the middle of placement's
// The slanted rock: a long back rising to its head (+x), which placement's tilt lifts, its tail deep in the ground
function slantedRock(rng) {
  const T = 0.42 + rng() * 0.16, planes = stonePlanes(rng, 1.25, 0.68, T, { lean: [0.1, 0.34], tilt: 0.1, sides: 6 });
  return wornRock(rng, [{ planes, pw: 9 + rng() * 6, rings: 6, segs: 18, m: new THREE.Matrix4().makeTranslation(-0.25, 0, 0) }], FOOT.block, { ground: 0.95 * Math.sin(SHARD_TILT) - 0.03, reach: 0.8, bakeTilt: SHARD_TILT });
}
// The whaleback: a long low back the ice rode over, a second and a third sheet of the granite lying on it as often as not,
// set back toward one end, so a broad ledge shows below it
function whaleback(rng) {
  const T = 0.3 + rng() * 0.16, X = 1.1, Z = 0.8 + rng() * 0.12, stones = [{ planes: stonePlanes(rng, X, Z, T, { lean: [0.22, 0.6], tilt: 0.1 }), pw: 8 + rng() * 6, rings: 6, segs: 20 }];
  const n = rng() < 0.4 ? 0 : rng() < 0.7 ? 1 : 2, a0 = rng() * 6.283;
  for (let i = 0; i < n; i++) {
    const s = 0.66 - i * 0.18 + rng() * 0.08, a = a0 + i * (1.6 + rng()), d = 0.26 + 0.1 * i;
    // (its base stands on the ground inside the first, so nothing hangs and the walker meets one solid)
    stones.push({ planes: stonePlanes(rng, X * s, Z * s, T * (1.3 + 0.22 * i + rng() * 0.12), { lean: [0.05, 0.2], tilt: 0.09 }), pw: 8 + rng() * 5, rings: 4, segs: 14, m: new THREE.Matrix4().makeTranslation(Math.cos(a) * d, 0, Math.sin(a) * d * 0.7).multiply(new THREE.Matrix4().makeRotationY(rng() - 0.5)) });
  }
  return wornRock(rng, stones, FOOT.slab, { ground: 0, reach: 0.6 });
}
// The glacial boulder: a rounded block, now and then opened in two by the frost
function erratic(rng) {
  const T = 0.62 + rng() * 0.24, planes = stonePlanes(rng, 0.92, 0.8, T, { lean: [0.02, 0.36], tilt: 0.24, chamfers: 2 + Math.floor(rng() * 2) }), pw = 8 + rng() * 7;
  if (rng() < 0.75) return wornRock(rng, [{ planes, pw, rings: 6, segs: 16 }], FOOT.boulder, { reach: 0.9 });
  const a = rng() * 6.283, half = (sg) => ({ planes: [...planes, new V3(Math.cos(a) * sg, 0.04, Math.sin(a) * sg).divideScalar(0.5)], pw: pw + 3, rings: 5, segs: 14, m: new THREE.Matrix4().makeTranslation(-Math.cos(a) * sg * 0.53, 0, -Math.sin(a) * sg * 0.53).multiply(new THREE.Matrix4().makeScale(0.94, sg > 0 ? 1 : 0.92, 0.94)) });
  return wornRock(rng, [half(1), half(-1)], FOOT.boulder, { reach: 0.9 });
}

function fallbackRock(rng) {
  const B = new RockBuilder();
  addBlock(B, [plane(1, 0.1, 0.05, 0.9), plane(-1, 0.2, 0, 1), plane(0.1, 0.3, 1, 0.55), plane(-0.1, 0.25, -1, 0.55), plane(-0.1, 1, 0, 0.6), plane(0, -1, 0, 0)], { bevel: 0.05, seg: 1.0, edgeW: edgeWidth }, rng);
  return finish(B, rng);
}

// (d) A block of scree: a fresh angular block broken off a cliff, cheap because there are many (a few dozen
// triangles): a box of six jittered planes, no two parallel, one or two corners knocked off, crisp edges with a
// narrow chamfer on a few (the drybrush), its base on y = 0 inside placement.js TALUS_FOOT (an ellipse 1 by 0.85),
// about 0.8 tall. Coloured from the cliff it fell from: the dark green-grey, its edges lighter.
const SCREE = [0x9a8f87, 0x90887f, 0xa09389, 0x89837d].map((h) => new THREE.Color(h));
const SCREE_EDGE = new THREE.Color(0xc9b8a8);
export function screeBlock(rng) {
  for (let attempt = 0; attempt < 12; attempt++) {
    const X = 0.62 + rng() * 0.18, Z = 0.5 + rng() * 0.16, Y = 0.55 + rng() * 0.3, j = () => (rng() - 0.5) * 0.35;
    let planes = [
      plane(0, -1, 0, 0),
      through(1, j() + 0.1, j(), X, 0, 0), through(-1, j() + 0.1, j(), -X, 0, 0),
      through(j(), j() + 0.1, 1, 0, 0, Z), through(j(), j() + 0.1, -1, 0, 0, -Z),
      through(j() * 0.6, 1, j() * 0.6, 0, Y, 0),
    ];
    for (let c = 1 + Math.floor(rng() * 2); c > 0; c--) planes = cut(planes, new V3((rng() - 0.5) * 2, 0.4 + rng(), (rng() - 0.5) * 2), 0.1 + rng() * 0.18);
    const B = new RockBuilder();
    if (!addBlock(B, planes, { bevel: 0.03, seg: 9, edgeW: (n1, n2, pa, pb, r) => (pa.y < 0.02 && pb.y < 0.02 ? 0 : r() < 0.55 ? 0 : 0.5 + r() * 0.5) }, rng)) continue;
    if (!inFoot(B, 0, { x: 1.0, z: 0.85 })) continue;
    const base = SCREE[Math.floor(rng() * SCREE.length)].clone().multiplyScalar(0.92 + rng() * 0.14), col = new Float32Array(B.count * 3), c = new THREE.Color();
    for (let i = 0; i < B.count; i++) {
      c.copy(base);
      if (B.role[i] === 2) c.lerp(SCREE_EDGE, smooth(0.25, 1.3, B.sharp[i]) * 0.55);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(B.p.flatMap((p) => [p.x, p.y, p.z]), 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(B.n.flatMap((n) => [n.x, n.y, n.z]), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(B.idx);
    geo.computeBoundingBox();
    bakeOcclusion(geo, { ground: 0, reach: 0.6, rays: 12, floor: 0.5 });
    geo.computeBoundingSphere();
    return geo;
  }
  return fallbackRock(rng);
}

// round A-C: the far twin of the boulders and the scree (vegetation.js LOW, past their LOD distance): one plain
// convex block of seven to nine faces round the same footprint, no chamfers, no splits, painted as the near ones
// are (the granite, its lichen and its foot, by finish(); or the scree's grey): 10 to 20 triangles where the far
// twin was a slanted rock of 128 (229 000 boulders in a 5 x 5 tiles' reach, 1.7 M triangles in Lake One's view).
export function farRock(rng, { scree = false } = {}) {
  for (let attempt = 0; attempt < 10; attempt++) {
    const X = scree ? 0.7 : 0.92 + rng() * 0.12, Z = scree ? 0.58 : 0.78 + rng() * 0.12, top = scree ? 0.62 + rng() * 0.2 : 0.55 + rng() * 0.3;
    const planes = roundPlanes(rng, 7 + Math.floor(rng() * 3), X, top, Z, 0, -0.1, 0.12);
    planes.push(plane(0, -1, 0, 0));
    const poly = polytope(planes);
    if (!poly) continue;
    const B = new RockBuilder();
    for (const f of poly.faces) B.poly(f.ids.map((q) => B.vert(poly.verts[q], f.n, 0)), f.n);
    if (!scree) return finish(B, rng, { ground: 0, reach: 0.9 });
    const base = SCREE[Math.floor(rng() * SCREE.length)].clone().multiplyScalar(0.92 + rng() * 0.14), col = new Float32Array(B.count * 3);
    for (let i = 0; i < B.count; i++) { const k = 0.9 + 0.12 * Math.max(0, B.n[i].y); col[i * 3] = base.r * k; col[i * 3 + 1] = base.g * k; col[i * 3 + 2] = base.b * k; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(B.p.flatMap((p) => [p.x, p.y, p.z]), 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(B.n.flatMap((n) => [n.x, n.y, n.z]), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(B.idx);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  }
  return fallbackRock(rng);
}

// The families by the names vegetation.js asks for: 'slab' the whaleback, 'block' the slanted rock, 'boulder' the erratic. All are about two units across and
// stand on their base at y = 0 inside FOOT (the slanted rock's tail goes deep below the ground once tilted);
// tiles.js holds the walker off a rock with a circle of 0.8 x its scale, props.js off an outcrop with 0.95 x.
export const ROCK_FAMILIES = { slab: whaleback, block: slantedRock, boulder: erratic };
export function angularRock(rng, kind = 'block') {
  return (ROCK_FAMILIES[kind] || slantedRock)(rng);
}
// A rock of a family from a seed (props.js: the campsite ledges).
export function rockGeometry(kind, seed) { return angularRock(mulberry32(seed), kind); }
// The block kit, for the cliffs (cliffs.js): planes, convex chamfered blocks, cuts and the colour noise.
export const ROCK_KIT = { RockBuilder, addBlock, polytope, cut, plane, through, noise3, smooth, edgeWidth };
