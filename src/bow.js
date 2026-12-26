// The bow (2026-12-26, the owner: "being able to buy hunting weapons, bows, make your own like a sharpened stick, makeshift
// bow", and "make it all feel very engrained and not some sub action like fishing is"). It is a thing in the hand: the right
// mouse button held (or R) raises it and draws, let go shoots. No mode: you walk, sit in a friend's bow or drift in your
// own canoe with it up. The dot draws in as the arms steady at full draw and spreads again as they tire; the arrow leaves
// along the arrow you see. In the air it is a body of throw.js like anything thrown, so trunks, water, animals and
// friends take it the same way.
//
// Made: a stick in one hand and cord in the other, the left button held: a stick bow. A sharpened stick and a feather:
// two arrows. Feathers lie about by the water and in the camps, and come off birds (critters.js).
import * as THREE from 'three';
import { itemDef, defineItem } from './items.js';
import { modelGeometry, itemMaterial } from './item-models.js';
import { BOWS, bowParts, bend } from './bow-model.js';
import { hold } from './hold.js';
import { nz, tone } from './audio-voices.js';
import { env } from './audio-kit.js';

defineItem({ id: 'bow:recurve', name: 'Takedown recurve bow', short: 'Recurve', kind: 'tool', w: 1, h: 4, kg: 1.1, price: 65, icon: 'bowrecurve', model: 'bow', identity: 'Maple and glass, 45 pounds' });
defineItem({ id: 'bow:stick', name: 'Stick bow', short: 'Stick bow', kind: 'tool', w: 1, h: 4, kg: 0.6, icon: 'bowstick', model: 'bow', identity: 'A bent stick and a cord' });
defineItem({ id: 'arrow', name: 'Cedar arrow', short: 'Arrow', kind: 'tool', w: 1, h: 3, kg: 0.03, stack: 12, price: 2, icon: 'arrow', model: 'arrow', identity: 'Steel broadhead, turkey feather' });
defineItem({ id: 'arrow:stick', name: 'Stick arrow', short: 'Stick arrow', kind: 'tool', w: 1, h: 3, kg: 0.026, stack: 12, icon: 'arrowstick', model: 'arrow', identity: 'Whittled point, a found feather' });
defineItem({ id: 'cord', name: 'Hank of cord', short: 'Cord', kind: 'gear', w: 1, h: 1, kg: 0.05, stack: 4, price: 3, icon: 'cord', model: 'cord', identity: 'Braided nylon, ten feet' });
defineItem({ id: 'feather', name: 'Feather', short: 'Feather', kind: 'gear', w: 1, h: 1, kg: 0.002, stack: 12, icon: 'feather', model: 'feather', identity: 'A long wing feather' });

defineItem({ id: 'hide', name: 'Hide', short: 'Hide', kind: 'gear', w: 2, h: 2, kg: 0.9, icon: 'hide', model: 'hide', identity: 'Scraped and rolled' });

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ease = (t) => t * t * (3 - 2 * t), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const hash = (a, b, c = 0) => { let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const r2 = (v) => Math.round(v * 100) / 100;
export const isBow = (id) => !!BOWS[id], isArrow = (id) => /^arrow(:|$)/.test(id);
const RAISE = 0.24, AFTER = 0.5, STEADY = 0.7, TIRE = 4.5, CANT = 0.24; // s, s, s to settle at full draw, s before the arms shake, rad

// one bow in somebody's hands, drawn between their two fists: ours and a friend's
export class DrawnBow {
  constructor(scene) { this.scene = scene; this.kinds = {}; this.arrow = null; this.dir = V(1, 0, 0); this.nock = V(); this.grip = V(); this._m = new THREE.Matrix4(); this._x = V(); this._y = V(); this._z = V(); }
  mesh(g) { const m = new THREE.Mesh(g, itemMaterial()); m.castShadow = true; m.receiveShadow = true; m.matrixAutoUpdate = false; m.frustumCulled = false; m.layers.enable(1); this.scene.add(m); return m; }
  // grip, nock: the two fists (world); aim: the way the arrow points when they are too close to say; arrow: an id or null
  draw(id, grip, nock, aim, pull, arrow, side, eye) {
    const B = BOWS[id]; if (!B) { this.hide(); return; }
    let K = this.kinds[id]; if (!K) { const parts = bowParts(id); K = this.kinds[id] = { parts, a: this.mesh(parts.limbs), b: this.mesh(parts.string) }; }
    for (const k in this.kinds) { const o = this.kinds[k], v = k === id; o.a.visible = v; o.b.visible = v; }
    const x = this._x.subVectors(grip, nock); if (x.lengthSq() < 0.0225 || x.dot(aim) < 0) x.copy(aim); else x.normalize().lerp(aim, 1 - clamp(pull * 1.6, 0, 1)); x.normalize();
    this._z.crossVectors(x, UP).normalize(); this._y.crossVectors(this._z, x).applyAxisAngle(x, CANT * side); this._z.crossVectors(x, this._y);
    bend(id, K.parts, B.brace + (B.D - B.brace) * pull, Math.max(1, grip.distanceTo(eye) * 0.5));
    const m = this._m.makeBasis(x, this._y, this._z).setPosition(grip); K.a.matrix.copy(m); K.b.matrix.copy(m); K.a.matrixWorldNeedsUpdate = K.b.matrixWorldNeedsUpdate = true;
    this.dir.copy(x); this.grip.copy(grip); this.nock.copy(grip).addScaledVector(x, -K.parts.at);
    const g = arrow ? modelGeometry(arrow) : null;
    if (g) { if (!this.arrow) this.arrow = this.mesh(g.geo); this.arrow.geometry = g.geo; this.arrow.matrix.makeBasis(x, this._y, this._z).setPosition(this.nock.clone().addScaledVector(x, g.size[0] / 2).addScaledVector(this._z, 0.012 * side).addScaledVector(this._y, 0.012)); this.arrow.matrixWorldNeedsUpdate = true; }
    if (this.arrow) this.arrow.visible = !!g;
    this.on = true;
  }
  hide() { if (!this.on) return; this.on = false; for (const k in this.kinds) { this.kinds[k].a.visible = false; this.kinds[k].b.visible = false; } if (this.arrow) this.arrow.visible = false; }
  dispose() { this.on = true; this.hide(); for (const k in this.kinds) { const K = this.kinds[k]; K.a.removeFromParent(); K.b.removeFromParent(); K.parts.limbs.dispose(); K.parts.string.dispose(); } if (this.arrow) this.arrow.removeFromParent(); this.kinds = {}; this.arrow = null; }
}

export class Archery {
  // T: throw.js's Throwing (its scene, camera, player and the rest are ours too)
  constructor(T) {
    this.T = T; T.bow = this;
    this.w = 0; this.pull = 0; this.full = 0; this.after = 0; this.t = 0; this.side = 1; this.id = null; this.arrow = null; this.far = 28; this.farT = 0; this.shots = 0; this.sway = V();
    this.view = new DrawnBow(T.scene); this.fists = [V(), V()]; this.aimW = V(1, 0, 0);
    this.hands = { L: V(), R: V(), dir: V(1, 0, 0), up: V(0, 1, 0), knobAxis: V(0, 1, 0), yaw: 0, lean: 0, look: 0, bow: 1, chest: 0 };
    this.lost = []; // arrows in an animal: { b, a, off }
    const fg = modelGeometry('feather'); this.field = new THREE.InstancedMesh(fg.geo, itemMaterial(), 24); this.field.count = 0; this.field.frustumCulled = false; this.field.receiveShadow = true; this.field.name = 'feathers'; T.scene.add(this.field);
    this.lie = []; this.taken = new Set(); this.fx = NaN; this.fz = NaN; this.scT = 0;
    T.pointer.register((ray, near) => this.targets(near));
    this.friends = new Map(); // peer id → their DrawnBow (coop-anim.js)
    const c = T.coop; if (c) c.onPeers((what, p) => { const q = what === 'leave' && p && this.friends.get(p.id); if (q) { q.dispose(); this.friends.delete(p.id); } if (what === 'gone') { for (const v of this.friends.values()) v.dispose(); this.friends.clear(); } });
  }
  get up() { return this.w > 0.01; }
  held() { const h = this.T.inHands(isBow); return h ? h.e.id : null; }
  // the arrow to go on the string: one in the hands, else the best within reach
  nockable() {
    const inv = this.T.inventory, L = ['arrow', 'arrow:stick'].flatMap((id) => inv.find(id)); if (!L.length) return null;
    return L.find((q) => q.c.where === 'hands') || L[0];
  }

  // --- the frame, before the pose (throw.js before) -----------------------------------------------------------------------
  before(dt, ok, button) {
    const T = this.T, p = T.player, st = T.canoe.state, id = ok ? this.held() : null, B = BOWS[id || this.id];
    if (id) this.id = id; else if (!B) { this.w = 0; this.pull = 0; p.bowUp = false; return; } // (no bow yet: a first frame's clock can run backwards, which raised one)
    dt = Math.max(0, dt);
    const want = !!id && button && this.after <= 0; this.t += dt;
    if (want && this.w === 0) { const n = this.nockable(); this.arrow = n ? n.e.id : null; this.full = 0; this.pick(); this.creak(); }
    if (want) { this.w = Math.min(1, this.w + dt / RAISE); if (this.w > 0.6) this.pull = Math.min(1, this.pull + dt / B.t); if (this.pull >= 1) this.full += dt; } else {
      if (this.pull > 0.12 && id && this.after <= 0) this.loose(); else if (this.pull > 0) this.pull = Math.max(0, this.pull - 4 * dt);
      if (this.after > 0) this.after -= dt; else this.w = Math.max(0, this.w - dt / RAISE);
    }
    p.bowUp = this.up;
    if (!this.up) { if (st.fishing === this.hands) st.fishing = null; this.full = 0; return; }
    if (T.fishing && T.fishing.rodUp) { this.w = 0; this.pull = 0; p.bowUp = false; return; }
    // the arms: how far off true they are now. Full draw settles them, walking and a rocking boat do not, and they tire
    const s = this.shake = this.pull < 1 ? 0.022 : 0.002 + 0.02 * Math.exp(-this.full / (STEADY / 3)) + 0.012 * clamp((this.full - TIRE) / 4, 0, 1.5) + 0.012 * clamp((p.speed || 0) / 1.4, 0, 1) + (p.mode === 'paddle' ? 0.002 : 0);
    this.sway.set(Math.sin(this.t * 2.1) + 0.5 * Math.sin(this.t * 5.3 + 1), Math.sin(this.t * 1.7 + 2) + 0.5 * Math.sin(this.t * 6.1), 0).multiplyScalar(s / 1.5);
    this.pose(dt); st.fishing = this.hands;
  }
  // where the look is, from the bow's grip: the dot's own ray to what it lies on (the ground, an animal), not a fixed way off
  ray() {
    const T = this.T, c = T.chase, cam = T.camera; return !c.locked && c.cursor && c.cursor.inside ? V(c.cursor.x, c.cursor.y, 0.5).unproject(cam).sub(cam.position).normalize() : cam.getWorldDirection(V());
  }
  pick() {
    const T = this.T, d = this.ray(), o = T.camera.position, C = window.__game && window.__game.critters, w = T.world, near = Math.hypot(o.x - T.player.x, o.z - T.player.z) + 2.5; let far = 45; // (a trunk past him; a fire ring counts as one there, and is low)
    for (let t = 2; t < 45; t += 0.75) { const x = o.x + d.x * t, z = o.z + d.z * t; if (!w.isReady(x, z)) break; if (o.y + d.y * t < Math.max(T.player.groundAt(x, z), w.shoreAt(x, z) < 0 ? w.levelAt(x, z, 3) : -1e9) || (t > near && o.y + d.y * t > T.player.groundAt(x, z) + 0.9 && T.tiles.treesNear(x, z, 0.5).some((q) => !q.shape && !q.box && Math.hypot(q.x - x, q.z - z) < q.r + 0.36))) { far = t; break; } }
    for (const a of (C && C.list) || []) { const t = (a.x - o.x) * d.x + (a.y + a.d.r - o.y) * d.y + (a.z - o.z) * d.z; if (t > 1 && t < far + 2 && Math.hypot(o.x + d.x * t - a.x, o.y + d.y * t - a.y - a.d.r, o.z + d.z * t - a.z) < a.d.r + 0.35) far = t; }
    this.far = Math.max(far, 3.5);
  }
  pose(dt) {
    const T = this.T, p = T.player, rig = T.canoe.rig, bones = T.canoe.figure.bones, B = BOWS[this.id], H = this.hands;
    if ((this.farT -= dt) <= 0) { this.farT = 0.1; this.pick(); }
    rig.updateMatrixWorld(); const head = rig.worldToLocal(bones.head.getWorldPosition(V())), q = rig.getWorldQuaternion(new THREE.Quaternion());
    const at = T.camera.position.clone().addScaledVector(this.ray(), this.far), eye = rig.localToWorld(head.clone().add(V(0, 0.04, 0))), A = at.sub(eye).normalize();
    if (!Number.isFinite(A.x + eye.x)) return;
    // standing, the feet come round to where you look
    let yaw = wrap(Math.atan2(-A.z, A.x) - p.heading); if (p.mode === 'walk' && !p.ride && Math.abs(yaw) > 0.9) p.heading = wrap(p.heading + Math.sign(yaw) * Math.min(Math.abs(yaw) - 0.9, 5 * dt));
    if (this.w < 0.3 && this.pull === 0) this.side = (p.mode === 'paddle' || p.ride) && yaw < -0.5 ? -1 : 1; // (seated, a shot off to the right is drawn left-handed)
    const right = V().crossVectors(A, UP).normalize(), over = V().crossVectors(right, A);
    A.addScaledVector(right, this.sway.x).addScaledVector(over, this.sway.y).normalize(); this.aimW.copy(A);
    const lim = p.mode === 'walk' && !p.ride ? 1.3 : 1.9, side = this.side, k = ease(this.w), L = A.clone().applyQuaternion(q.invert()); yaw = Math.atan2(-L.z, L.x);
    if (Math.abs(yaw) > lim) { const f = Math.hypot(L.x, L.z); yaw = clamp(yaw, -lim, lim); L.x = Math.cos(yaw) * f; L.z = -Math.sin(yaw) * f; }
    // the arrow lies under the eye on the drawing side; the bow hand out along it, the string hand back to the jaw
    const c = head.clone().add(V(0.05, -0.02, 0)).addScaledVector(V(Math.sin(yaw), 0, Math.cos(yaw)), 0.075 * side);
    const G = c.clone().addScaledVector(L, 0.6), S = G.clone().addScaledVector(L, -(B.brace + (B.D - B.brace) * this.pull) - 0.02), low = this.after > 0 ? 0.1 * (1 - this.after / AFTER) : 0;
    if (this.after > 0) S.copy(c).addScaledVector(L, -0.12).add(V(0, 0.02, 0)); // (the string hand stays back as the arrow goes)
    const rest = (sg) => V(head.x + 0.18, head.y - 0.62, sg * 0.26);
    const b = side > 0 ? 'L' : 'R', s = side > 0 ? 'R' : 'L';
    H[b].lerpVectors(rest(-side), G, k); H[b].y -= low; H[s].lerpVectors(rest(side), S, k);
    H.dir.copy(L); H.up.crossVectors(V().crossVectors(L, UP).normalize(), L).applyAxisAngle(L, CANT * side); H.yaw = yaw * k; H.lean = -0.03 * k; H.look = -L.y; H.bow = side; H.chest = (clamp(yaw, -0.9, 0.9) * 0.8 - 0.85 * side) * k;
  }
  // after the pose (main.js, on canoe.update): the bow in the two fists, and what lies in the hands otherwise not drawn twice
  posed() {
    const T = this.T, V0 = T.invView; if (!this.up) { this.view.hide(); return; }
    for (const h of T.inventory.hands) { const o = h && h.container && V0.loose.get(h.container), c = o && T.inventory.cont(h.container); if (o && c && c.grid[0] && (isBow(c.grid[0].id) || isArrow(c.grid[0].id))) o.visible = false; }
    V0.fist(-this.side, this.fists[0]); V0.fist(this.side, this.fists[1]);
    this.view.draw(this.id, this.fists[0], this.fists[1], this.aimW, this.pull, this.after > 0 ? null : this.arrow, this.side, T.camera.position);
  }
  dot() { return this.pull < 1 ? 2.3 - 0.9 * this.pull : 0.7 + 60 * (this.shake - 0.002); }

  // --- let go --------------------------------------------------------------------------------------------------------------
  loose() {
    const T = this.T, inv = T.inventory, B = BOWS[this.id], k = this.pull, n = this.arrow ? this.nockable() : null; this.after = AFTER; this.pull = 0; this.full = 0;
    const from = this.view.on ? this.view.grip.clone() : T.aim(0).from;
    this.twang(from, n ? 1 : 0.5); if (!n) return null; // (nothing on the string)
    const id = n.e.id, e = inv.take(n.c.id, n.e.uid, 1); if (!e) return null;
    if (!n.c.grid.length && n.c.item === 'inhand') { const i = inv.containers.indexOf(n.c); if (i >= 0) inv.containers.splice(i, 1); }
    // at the dot, lifted for the drop over the distance the bow is sighted for: further off, hold over
    const v = B.v * (id === 'arrow' ? 1 : 0.93) * (0.25 + 0.75 * k), at = T.camera.position.clone().addScaledVector(this.ray(), this.far), dir = at.sub(from), d = dir.length(); dir.normalize();
    const right = V().crossVectors(dir, UP).normalize(), over = V().crossVectors(right, dir);
    dir.addScaledVector(right, this.sway.x).addScaledVector(over, this.sway.y + 0.5 * 9.81 * Math.min(d, B.zero) / (v * v)).normalize();
    this.shots++;
    return T.shoot(id, (itemDef(id) || {}).kg, from.addScaledVector(dir, 0.12), dir.multiplyScalar(v), e.data ? { ...e.data } : null);
  }
  // into an animal (critters.js hitAnimal left `hit`): it goes on with it, and drops where it does
  strike(b) { const C = window.__game && window.__game.critters, h = C && C.lastHit; if (!h || h.b !== b || h.old) return false; C.lastHit = null; b.st = 'in'; b.t = 0; const a = h.a, d = b.v.clone().normalize(); b.q = new THREE.Quaternion().setFromUnitVectors(V(1, 0, 0), d); this.lost.push({ b, a, off: V(b.p.x - a.x, clamp(b.p.y - a.y, 0.05, a.d.r * 1.8), b.p.z - a.z).multiplyScalar(0.6), h: a.heading, q0: b.q.clone() }); return true; }
  carried(dt) {
    const T = this.T, C = window.__game && window.__game.critters; if (!this.lost.length || !C) return;
    this.lost = this.lost.filter((l) => {
      const { b, a } = l; if (!T.bodies.has(b.key)) return false;
      if (C.list.includes(a)) { const t = wrap(a.heading - l.h); b.p.copy(l.off).applyAxisAngle(UP, t); b.p.x += a.x; b.p.y += a.y; b.p.z += a.z; b.q.setFromAxisAngle(UP, t).multiply(l.q0); return true; }
      const c = C.dead.find((q) => q.id === a.id), x = c ? c.x : b.p.x, z = c ? c.z : b.p.z; T.lay(b, x + 0.25, z + 0.2); return false;
    });
  }

  // --- made by hand (throw.js use) --------------------------------------------------------------------------------------------
  make() {
    const T = this.T, inv = T.inventory, p = T.player, has = (t) => T.inHands(t);
    const stick = has((id) => id === 'wood:branch' || id === 'pole'), cord = has((id) => id === 'cord' || id === 'hide'), sharp = has((id) => id === 'stick:sharp'), fe = has((id) => id === 'feather');
    const spend = (q) => { const c = inv.cont(q.c.id); if (!c || !inv.take(c.id, q.e.uid, 1)) return false; if (!c.grid.length && (c.item === 'inhand' || c.item === 'woodarms')) { const i = inv.containers.indexOf(c); if (i >= 0) inv.containers.splice(i, 1); } return true; };
    const job = (id, label, phases, need, out, n) => { hold.begin({ key: 'Mouse0', keys: ['Mouse0'], id, label, phases, at: 0, near: { x: p.x, z: p.z, r: 1.2 }, onDone: () => { if (!need.every(spend)) return; T.gain(out, n); inv.emit('containers'); } }); return true; };
    if (stick && cord) return job('bow-make', 'Making a bow', [{ name: 'Tapered', doing: 'Thinning the ends', seconds: T.blade() ? 1.8 : 4 }, { name: 'Strung', doing: 'Bending it and tying the cord', seconds: 1.8 }], [stick, cord], 'bow:stick', 1);
    if (sharp && fe) return job('arrow-make', 'Making arrows', [{ name: 'Split', doing: 'Splitting the stick', seconds: 1.4 }, { name: 'Fletched', doing: 'Tying the feather on', seconds: 1.8 }], [sharp, fe], 'arrow:stick', 2);
    return false;
  }

  // --- feathers lying about --------------------------------------------------------------------------------------------------
  scatter() {
    const T = this.T, p = T.player, w = T.world, S = 7, R = 21; if (Math.hypot(p.x - this.fx, p.z - this.fz) < 3) return;
    this.fx = p.x; this.fz = p.z; const L = [], ci = Math.floor(p.x / S), cj = Math.floor(p.z / S);
    if (p.mode === 'walk') for (let j = cj - 3; j <= cj + 3; j++) for (let i = ci - 3; i <= ci + 3; i++) {
      const h = hash(i, j, 41); if (h > 0.34) continue; const x = (i + hash(i, j, 42)) * S, z = (j + hash(i, j, 43)) * S; if (Math.hypot(x - p.x, z - p.z) > R || !w.isReady(x, z)) continue;
      const s = w.shoreAt(x, z), key = `${i}:${j}`; if (s < 0.4 || s > (h < 0.03 ? 200 : 14) || this.taken.has(key)) continue;
      const y = p.groundAt(x, z); if (T.tiles.treesNear(x, z, 0.5).some((t) => t.shape || t.box || Math.hypot(t.x - x, t.z - z) < t.r + 0.1)) continue; L.push({ x, y, z, yaw: h * 90, key });
    }
    this.lie = L.slice(0, 24); const m = new THREE.Matrix4(), n = V(), q = new THREE.Quaternion(), one = V(1, 1, 1);
    this.lie.forEach((s, i) => { const e = 0.15; n.set(p.groundAt(s.x - e, s.z) - p.groundAt(s.x + e, s.z), 2 * e, p.groundAt(s.x, s.z - e) - p.groundAt(s.x, s.z + e)).normalize(); q.setFromUnitVectors(UP, n).multiply(new THREE.Quaternion().setFromAxisAngle(UP, s.yaw)); this.field.setMatrixAt(i, m.compose(V(s.x, s.y + 0.012, s.z), q, one)); });
    this.field.count = this.lie.length; this.field.instanceMatrix.needsUpdate = true;
  }
  targets(near) {
    const out = []; if (this.T.player.mode !== 'walk') return out;
    for (const s of this.lie) { if (near.flat(s.x, s.z) > near.reach) continue; const h = near.sphere(s.x, s.y + 0.04, s.z, 0.16); if (h) out.push({ dist: h.t, miss: h.miss, target: { kind: 'item', ref: `feather:${s.key}`, label: 'a feather', e: { verb: 'Pick up', run: () => this.pickFeather(s) }, box: { x: s.x, y: s.y + 0.03, z: s.z, hx: 0.12, hy: 0.03, hz: 0.06 } } }); }
    return out;
  }
  pickFeather(s) {
    if (!this.T.gain('feather', 1)) return; this.taken.add(s.key); this.fx = NaN; this.scT = 0;
    if (this.T.pointer.teach) this.T.pointer.teach('fletch', 'A feather in one hand and a sharpened stick in the other: hold the left mouse button to make arrows');
  }
  after_(dt, shell) { this.carried(dt); if ((this.scT -= dt) <= 0) { this.scT = 0.25; if (!shell) this.scatter(); } if (!this.told && !shell && this.T.pointer.teach && this.T.inHands((id) => id === 'cord')) { this.told = true; this.T.pointer.teach('bowmake', 'Cord in one hand and a stick in the other: hold the left mouse button to make a bow'); } }

  // --- a friend's (coop-anim.js): bw [bow, pull %, arrow (0 none, 1, 2), the bow hand] ------------------------------------------
  sent() { return this.up ? [this.id === 'bow:stick' ? 1 : 0, r2(this.pull), this.after > 0 || !this.arrow ? 0 : this.arrow === 'arrow' ? 1 : 2, this.side, r2(this.hands.chest)] : null; }
  friend(id, bw, grip, nock, aim) {
    let v = this.friends.get(id); if (!bw) { if (v) v.hide(); return; }
    if (!v) this.friends.set(id, v = new DrawnBow(this.T.scene)); v.draw(bw[0] === 1 ? 'bow:stick' : 'bow:recurve', grip, nock, aim, clamp(bw[1], 0, 1), [null, 'arrow', 'arrow:stick'][bw[2]] || null, bw[3] < 0 ? -1 : 1, this.T.camera.position); v.n = (v.n || 0) + 1;
  }

  // --- the sounds ----------------------------------------------------------------------------------------------------------
  voice(at, gain, ref) { const a = this.T.audio; return a && a.voice && a.ctx && a.enabled ? a.voice({ x: at.x, y: at.y, z: at.z, gain, ref, wet: 0.05 }) : null; }
  creak() { const p = this.T.player, v = this.voice({ x: p.x, y: p.groundAt(p.x, p.z) + 1.4, z: p.z }, 0.1, 2); if (!v) return; const [q] = nz(v, 'brown', 'bandpass', 420, 6); env(q.gain, v.t, 0.4, 0.5, 0.2, 0.3); v.until(v.t + 1); }
  twang(at, k) { const v = this.voice(at, 0.4 * k, 5); if (!v) return; const t = v.t, [o, g] = tone(v, 'triangle', 165, t, t + 0.3); o.frequency.exponentialRampToValueAtTime(96, t + 0.2); env(g.gain, t, 0.002, 0.5, 0, 0.16); const [q] = nz(v, 'white', 'bandpass', 1500, 0.8); env(q.gain, t, 0.002, 0.35, 0, 0.07); v.until(t + 0.35); }
  stats() { return { up: this.up, w: r2(this.w), pull: r2(this.pull), full: r2(this.full), shake: this.shake, arrow: this.arrow, shots: this.shots, side: this.side, lie: this.lie.length, in: this.lost.length, friends: [...this.friends.entries()].map(([id, v]) => ({ id, on: !!v.on, n: v.n || 0, arrow: !!(v.arrow && v.arrow.visible), grip: v.grip.toArray().map(r2) })) }; }
}
