// Things to come upon (2026-12-26): the second game's lone places, as quiet scenery on both maps. A rock the frost has split,
// a gulls' rock, a boom crib and a bateau's ribs in the shallows, a cabin's chimney, a boiler in the woods, driftwood, an
// osprey's tree, a raft of bog. Nothing names them, marks them or asks anything of you.
//
// Each tile is cut into squares (DIV a side), and a square has one of them or none: which, and where, comes from the square's
// own dice and the world's data alone, so it is the same for everybody and in every season. A spot has to suit it (how far
// from the water, how deep, how level, nothing growing there) and to be well clear of the campsites, the carries, the
// landings and stores, the roads and cabins, and the story's places. One mesh each in the props' material, built
// when you come within DRAW of it and let go behind you.
import * as THREE from 'three';
import { PropBuilder, propMaterial } from './prop-kit.js';
import { FINDS } from './place-models.js';
import { RockShape } from './collide.js';
import { SMALL, HS } from './scale.js';
import { hash } from './wild.js';
import { mulberry32 } from './rng.js';
import { KIND } from './land.js';
import { roadClearGap } from './road-grade.js';
import { cabinExclusions } from './cabins.js';
import { clearGround } from './props.js';
import { SECRETS } from './story-data/endgames.js';
import { REFLECT_LAYER } from './water.js';

const DIV = SMALL ? 2 : 3, DRAW = 420, SHADOW = 130, EDGE = 14, TRIES = 400;
// p: the share of squares that may have one (what men left is rare); shore: shoreAt from..to (land +); depth: of the water there;
// flat: the steepest; r: clear of trunks this far
const RULES = {
  splitRock: { p: 0.16, shore: [4, 32], flat: 0.26, r: 3 }, chimney: { p: 0.035, shore: [9, 48], flat: 0.18, r: 2.9, bare: true }, boiler: { p: 0.012, shore: [7, 40], flat: 0.16, r: 3.4 },
  driftwood: { p: 0.16, shore: [0.8, 2.6], flat: 0.24, r: 1.3 }, ospreyTree: { p: 0.05, shore: [-2, 1.5], flat: 0.4, r: 2.2 },
  gullRock: { p: 0.14, shore: [-80, -16], depth: [0.6, 3.2] }, boomCrib: { p: 0.02, shore: [-16, -6.5], depth: [0.7, 2.2] }, ribs: { p: 0.025, shore: [-14, -4.5], depth: [0.3, 1.1] },
  bogRaft: { p: 0.2, shore: [-34, -12], depth: [0.4, 4], bog: true },
};
const DRY = new Set([KIND.none, KIND.upland, KIND.rock, KIND.boulder, KIND.sand]);
const BARE = new Set([KIND.rock, KIND.boulder, KIND.sand]);
const BOG = new Set([KIND.openBog, KIND.coniferBog, KIND.shrubSwamp]), _p = { x: 0, z: 0 };

export class Finds {
  constructor({ scene, world, tiles, player, audio }) {
    Object.assign(this, { scene, world, tiles, player, audio }); this.cells = new Map(); this.up = new Map(); this.t = 0; this.scraped = 0; this.keep = null; this.div = DIV; this.more = 1;
    const hold = player.damHold.bind(player); player.damHold = () => { hold(); this.holdCanoe(); }; // (what stands in the water stops the hull where a dam would)
  }

  // --- where ----------------------------------------------------------------------------------------------------------------
  // everything they keep away from, as segments [x0, z0, x1, z1, metres], by squares of 128 m
  clearOf(x, z) {
    if (!this.keep) {
      const w = this.world, K = (this.keep = new Map()), add = (x0, z0, x1, z1, r) => { for (let j = Math.floor((Math.min(z0, z1) - r) / 128); j <= Math.floor((Math.max(z0, z1) + r) / 128); j++) for (let i = Math.floor((Math.min(x0, x1) - r) / 128); i <= Math.floor((Math.max(x0, x1) + r) / 128); i++) { const k = `${i},${j}`, l = K.get(k); if (l) l.push([x0, z0, x1, z1, r]); else K.set(k, [[x0, z0, x1, z1, r]]); } };
      const line = (pts, r) => { for (let i = 1; i < pts.length; i++) add(...pts[i - 1], ...pts[i], r); };
      for (const c of w.campsites) { add(c.x, c.z, c.x, c.z, 55); const A = c.access; if (A && A.way) line(A.way, 25); if (A && A.trail) line(A.trail, 20); }
      for (const p of w.portagesAll()) { line(p.pts, 30); for (const e of [p.pts[0], p.pts[p.pts.length - 1]]) add(...e, ...e, 50); }
      for (const e of w.entryPoints) add(e.x, e.z, e.x, e.z, 140);
      for (const s of cabinExclusions(w) || []) add(s[0], s[1], s[2], s[3], Math.abs(s[4]) + 25);
      for (const s of w.storyClear || []) add(s[0], s[1], s[2], s[3], Math.abs(s[4]) + 40);
      for (const p of (w.storyPlaces && w.storyPlaces.places) || []) { if (Number.isFinite(p.x)) add(p.x, p.z, p.x, p.z, 90); for (const q of p.props || []) if (Number.isFinite(q.x)) add(q.x, q.z, q.x, q.z, 50); }
      for (const s of SECRETS) add(s.at.x, s.at.z, s.at.x, s.at.z, 80 + 500 * HS);
      for (const d of (w.creeks && w.creeks.dams) || []) add(d.x, d.z, d.x, d.z, 25);
    }
    for (const [x0, z0, x1, z1, r] of this.keep.get(`${Math.floor(x / 128)},${Math.floor(z / 128)}`) || []) { const dx = x1 - x0, dz = z1 - z0, t = Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / (dx * dx + dz * dz || 1))); if (Math.hypot(x - x0 - dx * t, z - z0 - dz * t) < r) return false; }
    return roadClearGap(x, z) > 20;
  }
  // no trunk within r of it, no big rock and nothing built (the tile's own lists: they are the same on every machine)
  open(e, x, z, r) {
    const C = e.collide, S = C.cell, n = C.n, lx = x - e.ox, lz = z - e.oz, R = r + 14, at = (v) => Math.max(0, Math.min(n - 1, Math.floor(v / S)));
    for (let j = at(lz - R); j <= at(lz + R); j++) for (let i = at(lx - R); i <= at(lx + R); i++) {
      const c = j * n + i; for (let k = C.trunkStart[c]; k < C.trunkStart[c + 1]; k++) if (Math.hypot(C.trunks[k * 3] - lx, C.trunks[k * 3 + 1] - lz) < r) return false;
      for (let k = C.rockStart[c]; k < C.rockStart[c + 1]; k++) { const o = k * 15; if (C.rocks[o + 3] > 1 && Math.hypot(C.rocks[o] - lx, C.rocks[o + 2] - lz) < r * 0.8 + C.rocks[o + 3]) return false; }
    }
    for (const o of e.obstacles || []) if (Math.hypot(o.x - x, o.z - z) < r + 8) return false;
    return true;
  }
  suits(kind, e, x, z) {
    const w = this.world, K = RULES[kind], s = w.shoreAt(x, z); if (s < K.shore[0] || s > K.shore[1]) return false;
    if (K.depth) { const id = w.lakeIdAt(x, z); if (!id) return false; const d = w.levelOf(id) - w.heightAt(x, z); if (d < K.depth[0] || d > K.depth[1]) return false; }
    if (K.shore[0] > 0 && !DRY.has(w.chAt('ground', x, z))) return false;
    if (K.flat) { const q = 2.5; if (Math.hypot(w.heightAt(x + q, z) - w.heightAt(x - q, z), w.heightAt(x, z + q) - w.heightAt(x, z - q)) / (2 * q) > K.flat) return false; }
    if (K.bog) { const d = w.deeperDir(x, z); let n = 0; for (const a of [-14, 0, 14]) if (BOG.has(w.chAt('ground', x - d.x * (10 - s) - d.z * a, z - d.z * (10 - s) + d.x * a))) n++; if (n < 2) return false; }
    return this.clearOf(x, z) && this.open(e, x, z, K.r || 5);
  }
  // the square's find: undefined while its tile is not in, null for none
  at(ci, cj) {
    const w = this.world, T = this.tiles, tx = Math.floor(ci / DIV), ty = Math.floor(cj / DIV), e = T.tiles.get(T.key(tx, ty)); if (!e || e.state !== 'ready' || !e.collide) return w.tileFlags[ty * w.ntx + tx] && tx >= 0 && tx < w.ntx ? undefined : null;
    const S = w.tileMetres / DIV, order = Object.keys(RULES).map((k, i) => [k, hash(ci, cj, 902, i) / (RULES[k].p * this.more), i]).filter((o) => o[1] < 1).sort((a, b) => a[1] - b[1]);
    for (const [kind, , i] of order) for (let k = 0; k < TRIES; k++) {
      const x0 = w.originX + ci * S, z0 = w.originZ + cj * S, K = RULES[kind], near = K.shore[1] > 10 && k < TRIES * 0.6 ? Math.min(K.shore[1], K.shore[0] + 7) : K.shore[1]; // (near the water first, where it can be seen from it)
      let x = x0 + hash(ci, cj, 910 + i, k) * S, z = z0 + hash(ci, cj, 930 + i, k) * S; const s = w.shoreAt(x, z); if (Math.abs(s) > 70) continue;
      if (s < K.shore[0] || s > near) { const to = w.deeperDir(x, z), m = s - K.shore[0] - hash(ci, cj, 950 + i, k) * (near - K.shore[0]); x += to.x * m; z += to.z * m; } // (slid to the band it belongs in)
      if (x < x0 + EDGE || z < z0 + EDGE || x > x0 + S - EDGE || z > z0 + S - EDGE) continue;
      if (K.bare && k < TRIES * 0.5 && !BARE.has(w.chAt('ground', x, z))) continue; // (thin ground first: the hazel would swallow it)
      if (!this.suits(kind, e, x, z)) continue;
      const d = w.deeperDir(x, z), q = { id: `${ci}:${cj}`, kind, x, z, yaw: Math.atan2(d.x, d.z) + (hash(ci, cj, 903) - 0.5) * 0.5, seed: Math.floor(hash(ci, cj, 904) * 1e9) }, H = T.thicket;
      { // the tile's own brush let go round it, with a way open toward the water; in the shallows, the reeds and lilies
        const r = K.depth ? 4.5 : K.r + 1.4, out = Math.max(0, Math.min(16, w.shoreAt(x, z))), box = [-r, r, -r, r], sight = [-r * 0.5, r * 0.5, 0, out];
        if (kind !== 'bogRaft') clearGround(T, { ep: `find:${q.id}`, x, z, ax: -d.z, az: d.x, bx: d.x, bz: d.z, rects: K.depth ? [] : out > 0 ? [box, sight] : [box], wet: K.depth || out < 2 ? [box] : undefined, r: Math.max(r * 1.5, out + r) });
      }
      if (K.r && H && H.ex) { // the near ring's brush kept off it, and thinned toward the water
        const r = K.r + 1.6, out = Math.max(0, Math.min(16, w.shoreAt(x, z))), x1 = x + d.x * out, z1 = z + d.z * out;
        for (const seg of [[x, z, x, z, -r], [x, z, x1, z1, -r * 0.55]]) { const c = new Set([[seg[0], seg[1]], [seg[2], seg[3]]].flatMap(([a, b]) => [-r, r].flatMap((u) => [-r, r].map((v) => Math.floor((a + u) / 64) * 100003 + Math.floor((b + v) / 64))))); for (const a of c) { const l = H.ex.get(a); if (l) l.push(seg); else H.ex.set(a, [seg]); } }
        H.touched([Math.min(x, x1) - r, Math.min(z, z1) - r, Math.max(x, x1) + r, Math.max(z, z1) + r]);
      }
      return q;
    }
    return null;
  }

  // --- up and down ------------------------------------------------------------------------------------------------------------
  build(q) {
    const T = this.tiles, w = this.world, wet = !!RULES[q.kind].depth, c = Math.cos(q.yaw), s = Math.sin(q.yaw), wx = (x, z) => q.x + x * c + z * s, wz = (x, z) => q.z - x * s + z * c;
    const y = wet ? w.levelAt(q.x, q.z) : T.groundAt(q.x, q.z), b = new PropBuilder(), F = FINDS[q.kind](b, { rng: mulberry32(q.seed), G: (x, z) => T.groundAt(wx(x, z), wz(x, z)) - y, wl: 0 });
    const geo = b.build(), m = new THREE.Mesh(geo, propMaterial()), g = new THREE.Group(); g.name = `find ${q.kind}`; m.receiveShadow = true; if (wet) m.layers.enable(REFLECT_LAYER); g.add(m); g.position.set(q.x, y, q.z); g.rotation.y = q.yaw;
    const by = new Map(), veg = []; for (const t of F.trees || []) { const l = by.get(t.sp); if (l) l.push(t); else by.set(t.sp, [t]); }
    const V = T.vegetation, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
    for (const [sp, l] of by) {
      const vs = V && V.variants[sp]; if (!vs || !vs.length) continue; const full = vs[l[0].v % vs.length].full; if (!full.boundingBox) full.computeBoundingBox(); const I = new THREE.InstancedMesh(full, V.materialFor(sp), l.length);
      I.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(l.length * 3).fill(1), 3); I.customDepthMaterial = V.depthFor(sp); I.receiveShadow = true;
      l.forEach((t, i) => { const k = t.h / full.boundingBox.max.y; I.setMatrixAt(i, M.compose(new THREE.Vector3(t.x, t.y, t.z), Q.setFromAxisAngle(Y, t.yaw), new THREE.Vector3(k, k, k))); }); I.computeBoundingSphere(); g.add(I); veg.push(I);
    }
    g.updateMatrixWorld(true); g.traverse((o) => { o.matrixAutoUpdate = false; }); this.scene.add(g);
    const solids = [];
    if (F.solid) {
      const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(geo.getAttribute('position').array.slice(0, F.solid * 3), 3)); sg.computeBoundingSphere(); const E = m.matrixWorld.elements, rec = [E[12], E[13], E[14], 0, 0, 0, E[0], E[1], E[2], E[4], E[5], E[6], E[8], E[9], E[10]];
      solids.push({ x: q.x, z: q.z, r: sg.boundingSphere.radius + sg.boundingSphere.center.length(), rock: true, shape: new RockShape(sg, rec, 0, 0, 0) });
    }
    for (const o of F.boxes || []) solids.push({ x: wx(o.x, o.z), z: wz(o.x, o.z), ux: Math.cos(q.yaw + o.yaw), uz: -Math.sin(q.yaw + o.yaw), hx: o.hx, hz: o.hz, box: true, top: y + o.top });
    for (const o of F.posts || []) solids.push({ x: wx(o.x, o.z), z: wz(o.x, o.z), r: o.r });
    const dyn = T.dynamic || (T.dynamic = []); for (const o of solids) dyn.push(o);
    const probe = () => [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].map(([a, d]) => T.groundAt(wx(a, d), wz(a, d)));
    this.up.set(q.id, { q, g, geo, veg, solids, wet, afloat: wet || w.shoreAt(q.x, q.z) < 3, y, probe, was: probe(), tris: b.count / 3 });
  }
  drop(id) { const u = this.up.get(id); if (!u) return; this.scene.remove(u.g); u.geo.dispose(); for (const I of u.veg) I.dispose(); const D = this.tiles.dynamic; for (const o of u.solids) { const i = D.indexOf(o); if (i >= 0) D.splice(i, 1); } this.up.delete(id); }

  update(dt, shell) {
    const p = this.player, w = this.world; this.scraped -= dt; if (shell || !p || p.teleporting || (this.t -= dt) > 0) return; this.t = 0.3;
    const S = w.tileMetres / DIV, i0 = Math.floor((p.x - DRAW - w.originX) / S), i1 = Math.floor((p.x + DRAW - w.originX) / S), j0 = Math.floor((p.z - DRAW - w.originZ) / S), j1 = Math.floor((p.z + DRAW - w.originZ) / S);
    let looked = false, best = null, bd = DRAW;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = `${i}:${j}`; let q = this.cells.get(k); if (q === undefined && !looked) { q = this.at(i, j); if (q !== undefined) { this.cells.set(k, q); looked = true; } } // (one square a look: a frame never pays for two)
      if (q && !this.up.has(q.id)) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd && w.isReady(q.x, q.z)) { bd = d; best = q; } }
    }
    for (const [id, u] of this.up) {
      const d = Math.hypot(u.q.x - p.x, u.q.z - p.z); if (d > DRAW + 60) { this.drop(id); continue; }
      const sh = d < SHADOW; if (u.sh !== sh) { u.sh = sh; for (const o of u.g.children) o.castShadow = sh; }
      if (d < 200 && !best) { const now = u.probe(), y = u.wet ? w.levelAt(u.q.x, u.q.z) : 0; if (now.some((v, i) => Math.abs(v - u.was[i]) > 0.05) || (u.wet && Math.abs(y - u.y) > 0.05)) { this.drop(id); best = u.q; } } // (the finer ground came in under it, or the lake moved)
    }
    if (best) this.build(best);
  }

  // --- the canoe ---------------------------------------------------------------------------------------------------------------
  holdCanoe() {
    const p = this.player, w = this.world, f = p.forward;
    for (const u of this.up.values()) {
      if (!u.afloat || Math.hypot(u.q.x - p.x, u.q.z - p.z) > 12) continue;
      for (const o of u.solids) for (const e of [2.2, 1.1, 0, -1.1, -2.2]) {
        const x = p.x + f.x * e, z = p.z + f.z * e; if (!(o.shape ? o.shape.push(x, z, 0.42, u.y - 0.2, u.y + 1.2, _p) : o.box ? offBox(o, x, z, 0.42, _p) : offPost(o, x, z, 0.42, _p))) continue;
        const dx = _p.x - x, dz = _p.z - z, nx = p.x + dx, nz = p.z + dz, into = (f.x * dx + f.z * dz) * Math.sign(p.speed || 1) < 0;
        if (w.shoreAt(nx, nz) < -1.2 && w.shoreAt(nx + f.x * 2.3, nz + f.z * 2.3) < -0.5 && w.shoreAt(nx - f.x * 2.3, nz - f.z * 2.3) < -0.5) { p.x = nx; p.z = nz; }
        if (into) { if (this.scraped <= 0 && Math.abs(p.speed) > 0.3 && this.audio) { this.scraped = 1.5; this.audio.emit('scrape', { x, z }); } p.speed *= Math.abs(e) > 1.5 ? -0.15 : 0.8; }
      }
    }
  }
}
// a circle set clear of a post
function offPost(o, x, z, r, out) {
  const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz), R = o.r + r; if (d >= R) return false;
  out.x = o.x + (d > 1e-3 ? dx / d : 1) * R; out.z = o.z + (d > 1e-3 ? dz / d : 0) * R; return true;
}
// a circle set clear of a box, by its nearer side
function offBox(o, x, z, r, out) {
  const px = x - o.x, pz = z - o.z, a = px * o.ux + pz * o.uz, b = -px * o.uz + pz * o.ux, ea = o.hx + r - Math.abs(a), eb = o.hz + r - Math.abs(b); if (ea <= 0 || eb <= 0) return false;
  const da = ea < eb ? (Math.sign(a) || 1) * ea : 0, db = ea < eb ? 0 : (Math.sign(b) || 1) * eb; out.x = x + o.ux * da - o.uz * db; out.z = z + o.uz * da + o.ux * db; return true;
}
