// Smoking and keeping (2026-12-26, the hunt stream): a rack of sticks by the fire. Three sticks in the hands within a few
// steps of a fire ring, the left button held, and it stands there. Raw fish and meat hang on it; an hour of a burning
// fire beside it (asleep or awake, on the one clock) and they are smoked: they keep, they weigh half, they need no fire
// again. Raw meat goes off in a day and a bit (cook.js spoil), and a bear smells it (bear.js).
//
// The rack is a container on the ground (`rack`), so what hangs on it is saved, shared and raided as a pile's things are.
import * as THREE from 'three';
import { itemDef, defineItem } from './items.js';
import { modelGeometry, itemMaterial } from './item-models.js';
import { PropBuilder, propMaterial, TILE } from './prop-kit.js';
import { hold } from './hold.js';

export const SMOKE_HOURS = 1, RAW_KEEPS = 30; // game hours beside a burning fire; game hours raw meat keeps
const SPECIES = ['walleye', 'pike', 'smallmouth', 'laketrout', 'perch', 'crappie', 'game'], NEAR = 2.6, W = 0.62, H = 1.12;
defineItem({ id: 'rack', name: 'Smoking rack', short: 'Rack', kind: 'container', w: 1, h: 1, kg: 0, fixed: true, station: true, container: { cols: 5, rows: 4, accepts: ['fish', 'food'] }, icon: 'rack', identity: 'Sticks by the fire' });
for (const sp of SPECIES) { const raw = itemDef(`fillet:${sp}`), { cook, hot, ...eat } = (raw && raw.eat) || { food: 0.3, lift: 0.4 }; defineItem({ id: `smoked:${sp}`, name: `Smoked ${sp === 'game' ? 'meat' : String((raw && raw.name) || sp).toLowerCase().replace(/ fillets$/, '')}`, short: 'Smoked', kind: 'food', w: 1, h: 2, kg: 0.18, species: sp, eat, icon: 'smoked', model: 'fillet', tint: sp === 'game' ? 0x5a2a1c : 0x9a5426, identity: 'Smoked over a slow fire · it keeps' }); }

const V = (x, y, z) => new THREE.Vector3(x, y, z), C = (h) => new THREE.Color(h);
const isStick = (id) => id === 'wood:branch' || id === 'pole' || id === 'stick:sharp';
let geo = null;
function rackGeo() { // x along the rails; two crossed pairs of legs and three rails between them
  if (geo) return geo; const b = new PropBuilder(), bark = [C(0x6b5d50), C(0x7c6c5a), C(0x5d5046)];
  for (const s of [-1, 1]) { b.tube([V(s * W, -0.08, -0.34), V(s * (W - 0.01), H * 0.55, -0.02), V(s * W, H + 0.14, 0.16)], (t) => 0.019 - 0.006 * t, 6, TILE.BARK, bark[0], { cap1: true }); b.tube([V(s * (W + 0.03), -0.08, 0.34), V(s * (W + 0.03), H * 0.55, 0.03), V(s * (W + 0.02), H + 0.12, -0.15)], (t) => 0.018 - 0.006 * t, 6, TILE.BARK, bark[1], { cap1: true }); }
  for (const [y, z, i] of [[H, 0.02, 0], [H * 0.72, -0.135, 1], [H * 0.72, 0.15, 2]]) b.tube([V(-W - 0.14, y, z), V(0, y - 0.012, z + 0.006), V(W + 0.15, y + 0.01, z)], (t) => 0.014 - 0.004 * t, 6, TILE.BARK, bark[i], { cap0: true, cap1: true });
  return (geo = b.build());
}

export class Smoking {
  constructor({ scene, player, inventory, camp, throwing, critters, pointer, coop, share, hud }) {
    Object.assign(this, { scene, player, inventory, camp, throwing, critters, coop, share, hud }); this.views = new Map(); this.made = 0; this.t = 0; throwing.smoking = this;
    pointer.register((ray, near) => this.targets(near));
  }
  racks() { return this.inventory.containers.filter((c) => c.item === 'rack' && c.where === 'ground' && c.at); }
  // the fire ring near (x, z): { key, x, z, y }
  ring(x, z, r = 4) { const c = this.camp.nearestSite(x, z, r + 12, true), F = c && c.layout && c.layout.fire; return F && Math.hypot(F.x - x, F.z - z) < r ? { key: this.camp.registry.key(c), x: F.x, y: F.y, z: F.z } : null; }

  // --- made (throw.js use, with sticks in the hands) -----------------------------------------------------------------------------
  make() {
    const T = this.throwing, inv = this.inventory, p = this.player, L = []; if (p.mode !== 'walk' || p.ride) return false;
    for (const h of inv.hands) { const c = h && h.container && inv.cont(h.container); if (c && !L.some((q) => q.c === c)) for (const e of c.grid) if (isStick(e.id)) for (let i = 0; i < (e.qty || 1); i++) L.push({ c, e }); }
    const F = this.ring(p.x, p.z); if (L.length < 3 || !F || this.racks().some((c) => Math.hypot(c.at.x - F.x, c.at.z - F.z) < 3)) return false;
    // beside the ring, on the side you stand, its rails across the heat
    const a = Math.atan2(p.z - F.z, p.x - F.x), at = { x: F.x + Math.cos(a) * 1.25, z: F.z + Math.sin(a) * 1.25 }; at.y = p.groundAt(at.x, at.z); at.heading = Math.PI / 2 - a;
    hold.begin({ key: 'Mouse0', keys: ['Mouse0'], id: 'rack-make', label: 'Making a rack', phases: [{ name: 'Legs up', doing: 'Setting the legs', seconds: 1.6 }, { name: 'Rails on', doing: 'Laying the rails across', seconds: 1.6 }], at: 0, near: { x: p.x, z: p.z, r: 1.4 },
      onDone: () => { let n = 0; for (const q of L) { if (n >= 3) break; if (inv.take(q.c.id, q.e.uid, 1)) n++; } for (const q of L) if (!q.c.grid.length && /^(inhand|woodarms)$/.test(q.c.item)) { const i = inv.containers.indexOf(q.c); if (i >= 0) inv.containers.splice(i, 1); } if (n < 3) return; const c = inv.addContainer('rack', 'ground', { ...at, left: true }, { quiet: true }); c.smokeAt = this.camp.now; this.made++; inv.emit('containers'); inv.emit('ground'); } });
    return true;
  }

  // --- hung, taken down -----------------------------------------------------------------------------------------------------------
  raw(e) { const d = !e.box && itemDef(e.id); return !!d && d.kind === 'fish' && !/^game:/.test(e.id); }
  hang(c) {
    const inv = this.inventory; let n = 0; const from = inv.reachable().filter((k) => k !== c && k.item !== 'rack' && k.item !== 'crate' && k.item !== 'grate');
    const held = this.throwing.inHands((id, e) => this.raw(e)), L = held ? [{ c: held.c, e: held.e }] : []; for (const k of from) for (const e of k.grid) if (this.raw(e) && !L.some((q) => q.e === e)) L.push({ c: k, e });
    for (const q of L) { const s = inv.firstFit(c, q.e.id); if (s && inv.move(q.c.id, q.e.uid, c.id, s.x, s.y, s.rot)) n++; }
    for (const k of [...inv.containers]) if (k.item === 'inhand' && k.where === 'hands' && !k.grid.length) inv.containers.splice(inv.containers.indexOf(k), 1);
    if (n) { c.smokeAt = this.camp.now; inv.emit('containers'); } else this.hud.note('No room on the rack.', 3); return n;
  }
  takeDown(c) { const inv = this.inventory, L = c.grid.filter((e) => /^smoked:/.test(e.id)); let n = 0; for (const e of L.length ? L : [...c.grid]) { const w = inv.take(c.id, e.uid, 1); if (w && this.throwing.gain(w.id, 1, w.data || null)) n++; else if (w) inv.put(c, w.id, { data: w.data, quiet: true }); } inv.emit('containers'); return n; }
  apart(c) { const inv = this.inventory, i = inv.containers.indexOf(c); if (i < 0 || c.grid.length) return; inv.containers.splice(i, 1); const pl = inv.addContainer('pile', 'ground', { ...c.at, left: true }, { quiet: true }); for (let k = 0; k < 3; k++) inv.put(pl, 'wood:branch', { quiet: true }); inv.emit('containers'); inv.emit('ground'); }
  targets(near) {
    const out = [], p = this.player, inv = this.inventory; if (p.mode !== 'walk' || p.ride) return out;
    const see = (c, own, f) => {
      if (near.flat(c.at.x, c.at.z) > near.reach + 0.5) return; const y = Number.isFinite(c.at.y) ? c.at.y : p.groundAt(c.at.x, c.at.z), h = near.box({ x: c.at.x, y: y + H * 0.62, z: c.at.z, hx: W + 0.1, hy: H * 0.5, hz: 0.24, heading: c.at.heading || 0 }); if (!h) return;
      const done = c.grid.filter((e) => /^smoked:/.test(e.id)), box = { x: c.at.x, y: y + H * 0.6, z: c.at.z, hx: W, hy: H * 0.5, hz: 0.2, heading: c.at.heading || 0 };
      const some = inv.reachable().some((k) => k !== c && k.item !== 'rack' && k.item !== 'grate' && k.item !== 'crate' && k.grid.some((e) => this.raw(e)));
      let e; if (!own) { const top = done[0] || c.grid[0]; e = top ? { verb: 'Take one', run: () => { const r = this.share.requestTake(f, c, top.uid, { qty: 1 }); if (r && r.words) this.hud.note(r.words, 2.5); } } : undefined; }
      else e = this.throwing.inHands((id, q) => this.raw(q)) || (some && !done.length) ? { verb: 'Hang it on', run: () => this.hang(c) } : c.grid.length ? { verb: 'Take it down', run: () => this.takeDown(c) } : { verb: 'Take it apart', run: () => this.apart(c) };
      out.push({ dist: h.t, miss: h.miss, target: { kind: 'rack', ref: `rack:${c.id}`, label: c.grid.length ? (done.length === c.grid.length ? 'the smoked meat' : 'the meat on the rack') : 'the smoking rack', e, box } });
    };
    for (const c of this.racks()) see(c, true); for (const [f, c] of this.theirs()) see(c, false, f); return out;
  }
  *theirs() { const S = this.share; if (S && this.coop && this.coop.live) for (const f of S.friends.values()) for (const c of f.mirror.containers) if (c.item === 'rack' && c.where === 'ground' && c.at) yield [f, c]; }

  // --- the clock ------------------------------------------------------------------------------------------------------------------------
  // the hours since the last look that a fire burned beside each rack, onto what hangs there
  tick() {
    const now = this.camp.now, inv = this.inventory, fires = this.camp.fires;
    for (const c of this.racks()) {
      const was = Number.isFinite(c.smokeAt) && c.smokeAt <= now ? c.smokeAt : now; c.smokeAt = now; const F = this.ring(c.at.x, c.at.z, NEAR), f = F && fires && fires.fires.get(F.key), dh = f && !f.laid ? Math.max(0, Math.min(now, f.until) - Math.max(was, f.lit)) : 0; if (!(dh > 0)) continue;
      let n = 0; for (const e of [...c.grid]) { if (!this.raw(e)) continue; const d = e.data || (e.data = {}); d.smoke = (d.smoke || 0) + dh; if (d.smoke < SMOKE_HOURS) continue; const id = `smoked:${e.id.split(':')[1]}`, { smoke, until, ...keep } = d; if (!itemDef(id)) continue; const w = inv.take(c.id, e.uid, e.qty || 1); if (!w) continue; inv.put(c, id, { data: Object.keys(keep).length ? keep : null, quiet: true }); n++; }
      if (n) { inv.emit('containers'); if (Math.hypot(c.at.x - this.player.x, c.at.z - this.player.z) < 30) this.hud.note(n === 1 ? 'It is smoked through.' : 'The meat is smoked through.', 3); }
    }
  }
  update(dt, shell) {
    const inv = this.inventory, p = this.player; if (!inv.attached || !p || p.teleporting) return;
    if ((this.t -= dt) <= 0) { this.t = 0.5; this.tick(); this.draw();
      if (!shell && !this.told && this.throwing.inHands((id, e) => this.raw(e)) && this.ring(p.x, p.z) && !this.racks().length) { this.told = true; if (this.throwing.pointer.teach) this.throwing.pointer.teach('rack', 'Three sticks in your hands by the fire: hold the left mouse button to make a smoking rack'); } }
  }
  draw() {
    const p = this.player, used = new Set(), all = [...this.racks(), ...[...this.theirs()].map((q) => q[1])];
    for (const c of all) {
      if (Math.hypot(c.at.x - p.x, c.at.z - p.z) > 150) continue; used.add(c.id); const sig = c.grid.map((e) => `${e.id}${e.x},${e.y}`).join('|') + `${c.at.x},${c.at.z},${c.at.heading}`; let v = this.views.get(c.id); if (v && v.sig === sig) continue;
      if (!v) { const g = new THREE.Group(), m = new THREE.Mesh(rackGeo(), propMaterial()); m.castShadow = m.receiveShadow = true; g.add(m); this.scene.add(g); this.views.set(c.id, v = { g, hung: [] }); }
      v.sig = sig; v.g.position.set(c.at.x, p.groundAt(c.at.x, c.at.z), c.at.z); v.g.rotation.y = c.at.heading || 0; for (const m of v.hung) m.removeFromParent(); v.hung = [];
      c.grid.slice(0, 15).forEach((e, i) => { const q = modelGeometry(e.id, e.data); if (!q) return; const m = new THREE.Mesh(q.geo, itemMaterial()), row = i % 3, k = Math.floor(i / 3), n = Math.ceil(Math.min(15, c.grid.length) / 3), [ry, rz] = [[H, 0.02], [H * 0.72, -0.135], [H * 0.72, 0.15]][row]; m.castShadow = m.receiveShadow = true; m.rotation.set(0, Math.PI / 2, -Math.PI / 2, 'YXZ'); m.position.set((k - (n - 1) / 2) * 0.23 + (row - 1) * 0.05, ry - q.size[0] / 2 - 0.005, rz); v.g.add(m); v.hung.push(m); });
    }
    for (const [id, v] of this.views) if (!used.has(id)) { v.g.removeFromParent(); this.views.delete(id); }
  }
  stats() { return { racks: this.racks().map((c) => c.grid.map((e) => [e.id, e.data && e.data.smoke])), drawn: this.views.size, hung: [...this.views.values()].map((v) => v.hung.length) }; }
}
