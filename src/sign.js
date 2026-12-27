// Tracks and sign (2026-12-26, the hunt stream): what an animal leaves where it walked. Prints in the snow, the mud and
// the sand; on the forest floor a scuff in the leaves now and then; droppings; a blood trail from one that is hurt. A
// trail leads to the animal: it is laid when the animal comes near enough to be drawn (the way it came, older and
// fainter the further back) and grows as it moves. Nothing tells you to follow it.
//
// A mark is a small patch lying on the ground it was made on, its place kept for good; it only darkens what is under it
// (the picture multiplied), so it is right on any ground, in any light; blood alone adds a little red of its own, as much as
// the sky's light would show, or in the shade it is only a darker dark. It fades out by its size on the screen, before it
// could shimmer, so there is nothing to see past twenty metres or so.
import * as THREE from 'three';
import { KIND, mireAt } from './land.js';
import { SNOW } from './snow.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const seedOf = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const rng = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const MAX = 900, R = 27, TRAILS = 48, T = 4; // marks drawn, m round the player, trails kept, tiles a side in the picture
// tile of the picture, half size (m), a step's length, how far off the line each foot is, back trail (m), droppings
const FEET = {
  deer: { tile: 0, s: 0.05, step: 0.52, off: 0.07, back: 95, drop: 'pellets' }, moose: { tile: 0, s: 0.085, step: 0.85, off: 0.13, back: 130, drop: 'pellets' },
  hare: { tile: 1, s: 0.16, step: 0.95, off: 0, back: 40, drop: 'pellets' }, squirrel: { tile: 1, s: 0.07, step: 0.5, off: 0, back: 18 }, chipmunk: { tile: 1, s: 0.05, step: 0.32, off: 0, back: 9 },
  fox: { tile: 2, s: 0.036, step: 0.36, off: 0.025, back: 90, drop: 'scat' }, bear: { tile: 6, s: 0.12, step: 0.6, off: 0.14, back: 60, drop: 'scat' },
  grouse: { tile: 3, s: 0.034, step: 0.15, off: 0.02, back: 15 }, heron: { tile: 3, s: 0.08, step: 0.32, off: 0.03, back: 12 },
};
export const NAMES = { deer: 'deer', moose: 'moose', hare: 'snowshoe hare', squirrel: 'red squirrel', chipmunk: 'chipmunk', fox: 'red fox', bear: 'black bear', grouse: 'grouse', heron: 'heron' };

function picture() {
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S * T; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, S * T, S * T);
  const tile = (n, fn) => { g.save(); g.translate((n % T) * S + S / 2, Math.floor(n / T) * S + S / 2); g.fillStyle = 'rgba(0,0,0,0.62)'; fn(); g.restore(); }; // (up in the picture is the way it goes)
  const oval = (x, y, a, b, r = 0) => { g.beginPath(); g.ellipse(x, y, a, b, r, 0, 7); g.fill(); };
  g.filter = 'blur(1.4px)';
  tile(0, () => { for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * 5, -48); g.bezierCurveTo(s * 30, -26, s * 32, 22, s * 17, 40); g.bezierCurveTo(s * 7, 44, s * 4, 30, s * 4, 4); g.closePath(); g.fill(); } }); // two toes
  tile(1, () => { oval(-22, -28, 9, 23, -0.12); oval(22, -28, 9, 23, 0.12); oval(-6, 22, 7, 10); oval(6, 41, 7, 10); }); // a hop: the hind feet land ahead
  tile(2, () => { oval(0, 20, 17, 13); oval(-20, -4, 8, 12, -0.3); oval(20, -4, 8, 12, 0.3); oval(-9, -26, 8, 12, -0.1); oval(9, -26, 8, 12, 0.1); }); // a pad and four toes
  tile(3, () => { g.lineCap = 'round'; g.lineWidth = 7; g.strokeStyle = g.fillStyle; g.beginPath(); for (const [x, y] of [[-34, -26], [0, -46], [34, -26], [0, 34]]) { g.moveTo(0, 8); g.lineTo(x, y); } g.stroke(); }); // a bird's
  tile(4, () => { g.fillStyle = 'rgba(0,0,0,0.92)'; oval(2, 4, 22, 19, 0.4); oval(-28, -20, 7, 6); oval(26, -28, 5, 7); oval(-20, 34, 6, 5); oval(36, 20, 4, 4); }); // drops (the colour is the mark's own)
  tile(5, () => { g.fillStyle = 'rgba(0,0,0,0.3)'; oval(-8, 6, 34, 20, 0.5); g.fillStyle = 'rgba(0,0,0,0.34)'; oval(12, -10, 22, 10, -0.6); oval(-20, 20, 12, 7, 0.2); }); // leaves turned over
  tile(6, () => { oval(0, 14, 40, 19); oval(4, 38, 17, 12); for (let i = -2; i <= 2; i++) { oval(i * 17, -18 + Math.abs(i) * 5, 7.5, 10, i * 0.12); oval(i * 19, -44 + Math.abs(i) * 7, 2.6, 5, i * 0.15); } }); // a bear's
  tile(7, () => { const r = rng(5); g.fillStyle = 'rgba(0,0,0,0.88)'; for (let i = 0; i < 17; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 36; oval(Math.cos(a) * d, Math.sin(a) * d * 0.8, 6.5, 5, r() * 3); } }); // pellets
  tile(8, () => { g.fillStyle = 'rgba(0,0,0,0.85)'; oval(-14, 8, 26, 9, 0.5); oval(16, -12, 22, 8, 0.9); oval(22, 20, 8, 6); }); // scat
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
}

export class Sign {
  constructor({ scene, player, world, tiles, critters, throwing, fauna, day, coop, pointer }) {
    Object.assign(this, { scene, player, world, tiles, critters, throwing, fauna, day, coop });
    this.trails = new Map(); this.wounds = new Map(); this.t = 0; this.x = NaN; this.z = NaN; this.dirty = true; this.drawn = 0; this.n = 0; throwing.sign = this;
    const g = this.geo = new THREE.BufferGeometry(), idx = [];
    this.pos = new Float32Array(MAX * 12); this.uv = new Float32Array(MAX * 8); this.col = new Float32Array(MAX * 16); for (let i = 0; i < MAX; i++) idx.push(i * 4, i * 4 + 2, i * 4 + 1, i * 4, i * 4 + 3, i * 4 + 2);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2)); g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 4)); g.setIndex(idx); g.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: picture() }, uFill: { value: 0 } }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, toneMapped: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: 'attribute vec4 aCol; varying vec4 vCol; varying vec2 vUv; varying float vD;\n#include <common>\n#include <logdepthbuf_pars_vertex>\nvoid main() { vCol = aCol; vUv = uv; vec4 mv = modelViewMatrix * vec4( position, 1.0 ); vD = - mv.z; gl_Position = projectionMatrix * mv;\n#include <logdepthbuf_vertex>\n}',
      fragmentShader: `uniform sampler2D map; uniform float uFill; varying vec4 vCol; varying vec2 vUv; varying float vD;\n#include <common>\n#include <logdepthbuf_pars_fragment>\nvoid main() {\n#include <logdepthbuf_fragment>
  float px = ${T.toFixed(1)} * max( length( dFdx( vUv ) ), length( dFdy( vUv ) ) ); // marks a pixel covers: mipmapped down, and gone before it is two pixels
  float k = ( 1.0 - texture2D( map, vUv ).r ) * vCol.a * ( 1.0 - smoothstep( 0.2, 0.55, px ) ) * ( 1.0 - smoothstep( 16.0, 24.0, vD ) );
  gl_FragColor = vec4( mix( vec3( 1.0 ), vCol.rgb, k ), k * uFill * step( 1.0, vCol.r ) ); } // (alpha: blood's own red over what it lies on, by the sky's light; a print adds none)`,
    });
    const m = this.mesh = new THREE.Mesh(g, this.mat); m.frustumCulled = false; m.name = 'sign'; m.renderOrder = 1; m.visible = false; scene.add(m);
    pointer.register((ray, near) => this.targets(near));
    if (coop) { coop.on('sgn', (q) => this.told(q)); }
  }

  // --- the ground: how well it takes a print, and the colour it leaves (multiplied) ---------------------------------------------
  under(x, z) {
    const w = this.world, s = w.shoreAt(x, z); if (s < 0.05) return null;
    const S = SNOW.uSnow.value; if (Math.max(S.x, S.w * 0.8) > 0.35) return { on: 'snow', k: 0.95, c: [0.42, 0.5, 0.64] };
    const kind = w.chCell ? w.chCell('ground', w.cellI(x), w.cellJ(z)) : 0; if (kind === KIND.rock || kind === KIND.boulder) return null;
    if (kind === KIND.sand || (s < 1.8 && w.slopeAt !== undefined)) return { on: 'sand', k: 0.75, c: [0.45, 0.4, 0.34] };
    const read = this.read || (this.read = (n, a, b) => w.chAt(n, a, b)); if (s < 3 || (w.chAt && mireAt(read, x, z, this.day.season) > 0.25)) return { on: 'mud', k: 0.85, c: [0.36, 0.32, 0.28] };
    return { on: 'floor', k: 0.6, c: [0.5, 0.45, 0.4] };
  }
  mark(tr, x, z, yaw, tile, s, k, c) { const m = { x, z, yaw, tile, s, k, c, v: null }; tr.m.push(m); if (tr.m.length > 420) tr.m.shift(); this.n++; return m; }
  // the four corners on the ground, worked out once the ground there is in
  lay(m) {
    const c = Math.cos(m.yaw) * m.s, s = -Math.sin(m.yaw) * m.s, v = m.v = new Float32Array(12); let i = 0; // (ahead: c, s; to its right: -s, c)
    for (const [f, r] of [[1, -1], [1, 1], [-1, 1], [-1, -1]]) { const x = m.x + c * f - s * r, z = m.z + s * f + c * r; v[i++] = x; v[i++] = this.tiles.groundAt(x, z) + 0.008; v[i++] = z; }
  }
  // one step of a trail: a print, or on the leaves a scuff now and then
  foot(tr, F, x, z, yaw, k) {
    const n = tr.step = (tr.step || 0) + 1, side = n % 2 ? 1 : -1, g = this.under(x, z); if (!g) return; const c = Math.cos(yaw), s = -Math.sin(yaw), px = x - s * F.off * side, pz = z + c * F.off * side, j = wrap(yaw + (tr.r() - 0.5) * 0.2);
    if (g.on === 'floor') { if (n % (F.step < 0.3 ? 7 : 3) === 0) this.mark(tr, px, pz, j, 5, Math.max(F.s * 1.5, 0.07), g.k * k, g.c); } else this.mark(tr, px, pz, j, F.tile, F.s * (g.on === 'snow' ? 1.5 : 1), g.k * k, g.c); // (snow gives round the foot)
    if (F.drop && tr.r() < F.step / 38) this.mark(tr, x - c * 0.1, z - s * 0.1, tr.r() * 6, F.drop === 'pellets' ? 7 : 8, Math.min(0.13, F.s * 2.2 + 0.02), 0.9, [0.2, 0.15, 0.1]);
  }
  // the way an animal came: back from where it stands, wandering, the same every time it is met
  begin(id, kind, x, z) {
    const F = FEET[kind]; if (!F) return null; const r = rng(seedOf(id)), tr = { id, kind, m: [], r, x, z, yaw: 0, own: true };
    const pts = [[x, z]]; let a = r() * 6.28, d = 0, px = x, pz = z;
    while (d < F.back) { a += (r() - 0.5) * 0.5; let ok = false; for (let i = 0; i < 8 && !ok; i++) { const b = a + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.5, nx = px + Math.cos(b) * 2, nz = pz - Math.sin(b) * 2; if (this.world.isReady(nx, nz) && this.world.shoreAt(nx, nz) > 0.6) { px = nx; pz = nz; a = b; ok = true; } } if (!ok) break; pts.push([px, pz]); d += 2; }
    let carry = 0; for (let i = pts.length - 1; i > 0; i--) { const [x0, z0] = pts[i], [x1, z1] = pts[i - 1], yaw = Math.atan2(-(z1 - z0), x1 - x0), L = Math.hypot(x1 - x0, z1 - z0); let t = carry; for (; t < L; t += F.step) this.foot(tr, F, x0 + ((x1 - x0) * t) / L, z0 + ((z1 - z0) * t) / L, yaw, 1 - 0.55 * ((i - t / L) / pts.length)); carry = t - L; }
    this.trails.set(id, tr); this.dirty = true; return tr;
  }
  follow(id, kind, x, z, flying) {
    const tr = this.trails.get(id) || this.begin(id, kind, x, z), F = FEET[kind]; if (!tr) return; tr.seen = this.t; const dx = x - tr.x, dz = z - tr.z, d = Math.hypot(dx, dz), st = d > 0 && F.step * (tr.run ? 1.8 : 1);
    if (flying || d > 6) { tr.x = x; tr.z = z; return; } if (d < st || !st) return;
    const yaw = Math.atan2(-dz, dx); for (let t = st; t <= d; t += st) { tr.x += (dx / d) * st; tr.z += (dz / d) * st; this.foot(tr, F, tr.x, tr.z, yaw, 1); } this.dirty = true;
  }

  // --- hurt: it bleeds, and leaves it on the ground ---------------------------------------------------------------------------------
  // (throw.js hit: something with a point went in)
  wound(b) {
    const h = this.critters.lastHit; if (!h || h.b !== b || !b.point || h.a.hp <= 0 || !this.critters.list.includes(h.a)) return;
    const w = this.wounds.get(h.a) || { rate: 0, left: 0, x: h.a.x, z: h.a.z, t: 0, run: 0, tr: null }; w.left += h.E * 0.9; w.rate = w.left / 25; h.a.wound = true; this.wounds.set(h.a, w); this.drip(h.a, w, 0.16); this.drip(h.a, w, 0.12);
  }
  // on snow it is a stain; anywhere else the red over 1 also says to add the sky's share (the shader, uFill)
  red(x, z) { const g = this.under(x, z); return g && g.on === 'snow' ? [0.62, 0.05, 0.045] : [1.15, 0.1, 0.08]; }
  drip(a, w, s) { const id = `blood:${a.id}`; let tr = this.trails.get(id); if (!tr) this.trails.set(id, tr = { id, kind: a.kind, m: [], r: rng(seedOf(id)), own: true, blood: true }); tr.seen = this.t; if (this.world.shoreAt(a.x, a.z) < 0.1) return; const m = this.mark(tr, a.x + (tr.r() - 0.5) * 0.25, a.z + (tr.r() - 0.5) * 0.25, tr.r() * 6.28, 4, s * (0.7 + 0.6 * tr.r()), 0.95, this.red(a.x, a.z)); this.dirty = true; if (this.coop && this.coop.live) (this.out || (this.out = [])).push([a.id, a.kind, +m.x.toFixed(2), +m.z.toFixed(2), +m.yaw.toFixed(1), +m.s.toFixed(3)]); }
  bleed(dt) {
    for (const [a, w] of this.wounds) {
      if (!this.critters.list.includes(a)) { this.wounds.delete(a); continue; }
      const q = Math.min(w.left, w.rate * dt); w.left -= q; a.hp -= q; w.run += Math.hypot(a.x - w.x, a.z - w.z); w.x = a.x; w.z = a.z; w.t += dt;
      if (w.run > 0.9 || w.t > 1.6) { this.drip(a, w, w.run > 0.9 ? 0.1 : 0.13); w.run = 0; w.t = 0; }
      if (a.hp <= 0) { this.wounds.delete(a); for (let i = 0; i < 4; i++) this.drip(a, w, 0.19); const C = this.critters; C.kill(a, () => { C.gone.add(a.id); C.list = C.list.filter((k) => k !== a); }); } else if (w.left <= 0) { a.wound = false; this.wounds.delete(a); }
    }
    if (this.out && this.out.length && (this.outT = (this.outT || 0) - dt) <= 0) { this.outT = 1; this.coop.send({ t: 'sgn', m: this.out.splice(0, 40) }); }
  }
  // a friend's animal bleeds: the same marks here
  told(q) { if (!Array.isArray(q.m)) return; for (const e of q.m.slice(0, 40)) { if (!Array.isArray(e) || !FEET[e[1]] || !e.slice(2, 6).every(Number.isFinite)) continue; const id = `blood:${e[0]}`; let tr = this.trails.get(id); if (!tr) this.trails.set(id, tr = { id, kind: e[1], m: [], r: rng(1), blood: true }); tr.seen = this.t; this.mark(tr, e[2], e[3], e[4], 4, clamp(e[5], 0.02, 0.26), 0.95, this.red(e[2], e[3])); } this.dirty = true; }

  // --- the dot on one: what made it ---------------------------------------------------------------------------------------------------
  targets(near) {
    const out = [], p = this.player; if (p.mode !== 'walk' || p.ride) return out;
    for (const tr of this.trails.values()) { let best = null; for (const m of tr.m) { if (!m.v || near.flat(m.x, m.z) > near.reach) continue; const h = near.sphere(m.x, m.v[1], m.z, Math.max(0.12, m.s)); if (h && (!best || h.miss < best.h.miss)) best = { m, h }; }
      if (best) { const m = best.m, label = m.tile === 4 ? 'blood' : m.tile === 5 ? 'turned leaves' : m.tile > 6 ? `${NAMES[tr.kind]} droppings` : `${NAMES[tr.kind]} tracks`; out.push({ dist: best.h.t + 0.3, miss: best.h.miss + 0.02, target: { kind: 'look', ref: `sign:${tr.id}`, label, sign: tr.kind, box: { x: m.x, y: m.v[1], z: m.z, hx: m.s, hy: 0.01, hz: m.s } } }); } }
    return out;
  }

  // --- the frame -----------------------------------------------------------------------------------------------------------------------
  update(dt, shell) {
    const p = this.player; if (shell || !p || p.teleporting) return; this.t += dt; this.bleed(dt);
    if ((this.tick = (this.tick || 0) - dt) <= 0) {
      this.tick = 0.1; for (const a of this.critters.list) if (FEET[a.kind] && !a.d.swim) { const f = a.state === 'fly' || a.state === 'climb', tr = this.trails.get(a.id); if (tr) tr.run = a.state === 'flee'; if (tr || !f) this.follow(a.id, a.kind, a.x, a.z, f); }
      const M = this.fauna && this.fauna.moose; for (const [i, m] of ((M && M.list) || []).entries()) if (m.alive && Math.hypot(m.x - p.x, m.z - p.z) < 200) { if (!m.signId) m.signId = `moose:${i}:${Math.round(m.x)}:${Math.round(m.z)}`; this.follow(m.signId, 'moose', m.x, m.z, false); }
      if (this.trails.size > TRAILS) { const far = [...this.trails.values()].filter((t) => t.seen < this.t - 60 && !t.m.some((m) => Math.hypot(m.x - p.x, m.z - p.z) < 60)).sort((a, b) => a.seen - b.seen)[0]; if (far) this.trails.delete(far.id); }
    }
    const H = this.day.t.hemi; this.mat.uniforms.uFill.value = 0.075 * H.intensity * (0.3 * H.color.r + 0.59 * H.color.g + 0.11 * H.color.b);
    if (this.dirty ? (this.redraw = (this.redraw || 0) - dt) <= 0 : !(Math.hypot(p.x - this.x, p.z - this.z) < 2.5)) this.draw();
  }
  draw() {
    const p = this.player; this.redraw = 0.12; this.dirty = false; this.x = p.x; this.z = p.z; let n = 0; const L = [];
    for (const tr of this.trails.values()) for (const m of tr.m) { const d = (m.x - p.x) ** 2 + (m.z - p.z) ** 2; if (d < R * R) L.push([d, m]); }
    if (L.length > MAX) { L.sort((a, b) => a[0] - b[0]); L.length = MAX; }
    for (const [, m] of L) {
      if (!m.v) { if (!this.world.isReady(m.x, m.z)) { this.dirty = true; continue; } this.lay(m); }
      this.pos.set(m.v, n * 12); const u = (m.tile % T) / T, v = Math.floor(m.tile / T) / T, e = 0.004, w = 1 / T; this.uv.set([u + e, v + e, u + w - e, v + e, u + w - e, v + w - e, u + e, v + w - e], n * 8); for (let i = 0; i < 4; i++) { const o = n * 16 + i * 4; this.col[o] = m.c[0]; this.col[o + 1] = m.c[1]; this.col[o + 2] = m.c[2]; this.col[o + 3] = m.k; } n++;
    }
    for (const a of ['position', 'uv', 'aCol']) this.geo.attributes[a].needsUpdate = true; this.geo.setDrawRange(0, n * 6); this.mesh.visible = n > 0; this.drawn = n;
  }
  stats() { return { trails: this.trails.size, marks: this.n, drawn: this.drawn, wounds: this.wounds.size }; }
}
// a pencil sketch of its trail, for the field notes (fieldbook.js): a few prints across the page, going to the right
let art = null;
export function trackArt(g, kind, ink) {
  const F = FEET[kind]; if (!F) return; if (!art) art = picture().image; const S = 128, u = (F.tile % T) * S, v = Math.floor(F.tile / T) * S, c = document.createElement('canvas'); c.width = c.height = S; const q = c.getContext('2d');
  q.drawImage(art, u, v, S, S, 0, 0, S, S); const d = q.getImageData(0, 0, S, S), k = [1, 3, 5].map((i) => parseInt(ink.slice(i, i + 2), 16)); for (let i = 0; i < d.data.length; i += 4) { const a = 255 - d.data[i]; d.data[i] = k[0]; d.data[i + 1] = k[1]; d.data[i + 2] = k[2]; d.data[i + 3] = Math.min(255, a * 1.35); } q.putImageData(d, 0, 0);
  const n = F.off ? 5 : 3, size = F.off ? 74 : 120; for (let i = 0; i < n; i++) { g.save(); g.translate(-190 + (380 * i) / (n - 1), (F.off ? (i % 2 ? 30 : -30) : 0) + (i - (n - 1) / 2) * -8); g.rotate(Math.PI / 2 - 0.05); g.drawImage(c, -size / 2, -size / 2, size, size); g.restore(); }
}
