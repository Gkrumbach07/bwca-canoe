// Throwing (2026-12-26, the owner: "you should also just be able to throw anythign you are holding. heavier the harder tp
// throw ... make the items physics based. anything can do damnage ... pickup rocks and such so u can skip them. make it all
// feel very engrained and not some sub action like fishing is ... make this a sandbox not a limited restricted game").
//
//   right mouse (or R)   held, the arm goes back; let go, it is thrown where the dot points. A tap is a toss.
//   left mouse           uses what is in the hand: the harmonica plays (look up and down for the notes); a stick is
//                        sharpened with a blade you have; game is dressed.
//
// A thing in the air is a body here (gravity, drag, trunks, rocks, logs, the ground, the water). Its item stays in the
// inventory all along, where: 'air', so nothing is lost by a reload; at rest it is a thing on the ground like any other.
// Stones are only here (this.stones). In co-op the thrower's game decides; the others fly the same throw to look at.
import * as THREE from 'three';
import { itemDef, defineItem } from './items.js';
import { modelGeometry, itemMaterial } from './item-models.js';
import { hold } from './hold.js';
import { nz, tone } from './audio-voices.js';
import { env } from './audio-kit.js';

defineItem({ id: 'stone', name: 'Stone', short: 'Stone', kind: 'gear', w: 1, h: 1, kg: 0.25, stack: 6, icon: 'stone', model: 'stone', identity: 'Flat, off the shore' });
defineItem({ id: 'stick:sharp', name: 'Sharpened stick', short: 'Spear', kind: 'tool', w: 1, h: 3, kg: 0.6, icon: 'pole', model: 'spear', identity: 'Whittled to a point' });
defineItem({ id: 'harmonica', name: 'Harmonica', short: 'Harmonica', kind: 'tool', w: 1, h: 1, kg: 0.1, price: 9, icon: 'harmonica', model: 'harmonica', identity: 'Ten holes, key of C' });

const G = 9.81, STEP = 1 / 120, WIND = 0.75;         // s to a full draw of the arm
const SHARP = /^(knife|hatchet|axe|axehead|stick:sharp|arrow|arrow:stick)$/, SPEAR = /^(stick:sharp|arrow|arrow:stick|bow:.*)$/, ARROW = /^arrow(:stick)?$/;
const SOFT = /(bag|pad|blanket|tarp|jacket|toque|cap|clothes|sheet|map|headnet|pillow|glove|sock)/;
const SINKS = /^(pot|stove|fuel|camera|headlamp|bottle|secchi|stone|harmonica|lure:|saw|knife|hatchet|axe)/;
const SCALE = [262, 311, 349, 370, 392, 466, 523, 622, 698, 740, 784, 932]; // a blues, two octaves
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _n = V(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = V(), _o = { x: 0, z: 0 };
const hash = (a, b, c = 0) => { let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000;
const nm = (id) => { const n = (itemDef(id) || {}).name || 'thing'; return n[0].toLowerCase() + n.slice(1); };
const a = (w) => (/s$/.test(w) && !/ss$/.test(w) ? w : `${/^[aeiou]/.test(w) ? 'an' : 'a'} ${w}`);

// how fast an arm sends kg at a full draw (m/s): a stone 22, a log 12, an armful 6, a full pack 2
export const throwSpeed = (kg) => 25 / (1 + kg / 1.9);
export const damageOf = (id, kg, v, point) => 0.5 * kg * v * v * (point ? 3.5 : SOFT.test(id) ? 0.08 : 1);

export class Throwing {
  constructor(d) {
    Object.assign(this, d); // scene camera world tiles player inventory canoe input audio ripples hud pointer renderer invView chase photo fishing coop
    this.bodies = new Map(); this.stones = []; this.taken = new Set(); this.n = 1; this.wind = 0; this.down = false; this.follow = 0; this.note = -1; this.harps = new Map(); this.shake = 0;
    this.hitters = []; // fn(body, x0, y0, z0, x1, y1, z1, energy) → true when it hit something of theirs (critters.js, people)
    this.landers = []; // fn(x, z, kg) a thing came down (the animals hear it)
    const cv = this.renderer && this.renderer.domElement;
    if (cv) cv.addEventListener('contextmenu', (e) => e.preventDefault());
    if (cv) cv.addEventListener('mousedown', (e) => { if (e.button === 2 && !this.pointer.armed()) this.down = true; });
    window.addEventListener('mouseup', (e) => { if (e.button === 2) this.down = false; });
    window.addEventListener('blur', () => { this.down = false; this.wind = 0; });
    const sg = modelGeometry('stone');
    this.field = new THREE.InstancedMesh(sg.geo, itemMaterial(), 90); this.field.count = 0; this.field.castShadow = false; this.field.receiveShadow = true; this.field.frustumCulled = false; this.field.name = 'shore stones'; this.scene.add(this.field);
    this.lie = []; this.fx = NaN; this.fz = NaN;
    const tg = (ray, near) => this.targets(near);
    this.pointer.register(tg); this.pointer.registerWater(tg);
    const c = this.coop;
    if (c) {
      c.on('thr', (m) => this.gotThrow(m)); c.on('thrx', (m) => { const b = this.bodies.get(`${m.from}:${m.k}`); if (m.g === c.id && b) this.gain(b.id, 1, b.data); if (b) this.remove(b); });
      c.on('thrs', (m) => { const b = this.bodies.get(`${m.from}:${m.k}`); if (!b || !b.arrow || !Array.isArray(m.p) || !m.p.every(Number.isFinite)) return; b.p.fromArray(m.p); b.v.set(0, 0, 0); b.t = 0; b.flat = !!m.f; if (m.w) { b.st = 'float'; b.ang = 0; } else { b.st = 'stuck'; if (Array.isArray(m.q) && m.q.length === 4 && m.q.every(Number.isFinite)) b.q = new THREE.Quaternion().fromArray(m.q).normalize(); } this.place(b); });
      c.on('thrg', (m) => { const b = this.bodies.get(`me:${m.k}`), inv = this.inventory, i = b && b.obj ? inv.containers.indexOf(b.obj) : -1; if (i < 0 || m.to !== c.id || (b.st !== 'stuck' && b.st !== 'float')) return; inv.containers.splice(i, 1); inv.emit('containers'); c.send({ t: 'thrx', k: b.k, g: m.from }); this.remove(b); }); // (a friend pulls ours out: theirs now)
      c.on('hit', (m) => { if (m.to === c.id) this.gotHit(m); }); c.on('harp', (m) => this.gotHarp(m));
      c.onPeers((what, p) => { if (what === 'leave' && p) { this.harpStop(p.id); for (const b of [...this.bodies.values()]) if (b.from === p.id) this.remove(b); } });
    }
    this.heal();
  }
  // what a closed page left in the air is on the ground where it last was
  heal() {
    const inv = this.inventory; let n = 0;
    for (const o of [...inv.containers, ...inv.long]) if (o.where === 'air' && ![...this.bodies.values()].some((b) => b.obj === o)) { o.where = o.at ? 'ground' : 'stash'; n++; }
    if (n) inv.emit('ground');
  }

  // --- the hand ----------------------------------------------------------------------------------------------------
  // the thing thrown next: the right hand's, else the left's: { hand, id, kg, obj, e?, holder? } or null
  held() {
    const inv = this.inventory; if (!inv || !inv.attached) return null;
    for (const hand of [0, 1]) {
      const h = inv.hands[hand]; if (!h) continue;
      if (h.long) { const l = inv.long.find((q) => q.uid === h.long); if (l) return { hand, id: l.id, kg: (itemDef(l.id) || {}).kg || 1, obj: l, long: true }; continue; }
      const c = inv.cont(h.container); if (!c) continue;
      if (c.item === 'inhand' || c.item === 'woodarms') { const e = c.grid[c.grid.length - 1]; if (e) return { hand, id: e.id, kg: inv.entryKg({ ...e, qty: 1 }), e, holder: c }; continue; }
      return { hand, id: c.item, kg: inv.kgOf(c), obj: c };
    }
    return null;
  }
  can(shell) {
    const p = this.player, h = this.hud, f = this.fishing;
    return !(shell || !p || p.teleporting || (p.mode !== 'walk' && p.mode !== 'paddle') || (h && (h.paper || h.big)) || (this.photo && this.photo.raised) || (f && (f.rodUp || f.landed)) || this.input.paused || hold.active || this.pointer.armed() || (this.pointer.dialogue && this.pointer.dialogue.talking));
  }
  // where a throw leaves from, and its way: the hand, toward what the dot is on
  aim(hand) {
    const p = this.player, cam = this.camera, c = this.chase, dir = !c.locked && c.cursor && c.cursor.inside ? V(c.cursor.x, c.cursor.y, 0.5).unproject(cam).sub(cam.position).normalize() : cam.getWorldDirection(V()), from = V(p.x + Math.cos(p.heading) * 0.35, 0, p.z - Math.sin(p.heading) * 0.35);
    from.y = (p.mode === 'paddle' ? this.world.levelAt(p.x, p.z, 3) + 0.95 : (Number.isFinite(p.altitude) ? p.altitude : p.groundAt(p.x, p.z)) + (p.ride ? 1.05 : 1.6));
    const s = hand === 1 ? -1 : 1; from.x += -dir.z * 0.25 * s; from.z += dir.x * 0.25 * s;
    const t = V().copy(cam.position).addScaledVector(dir, 28);
    return { from, dir: t.sub(from).normalize() };
  }
  throwHeld(k = 1) {
    const h = this.held(), inv = this.inventory; if (!h) return null;
    const def = itemDef(h.id) || {};
    if (def.bound) { this.hud.note('Not throwing those.', 3); return null; }
    const { from, dir } = this.aim(h.hand), v = throwSpeed(h.kg) * (0.3 + 0.7 * k);
    const vel = dir.multiplyScalar(v); vel.y += 0.06 * v;
    let obj = h.obj || null, data = null;
    if (h.e) {
      data = h.e.data ? { ...h.e.data } : null;
      const e = inv.take(h.holder.id, h.e.uid, 1); if (!e) return null;
      if (!h.holder.grid.length) { const i = inv.containers.indexOf(h.holder); if (i >= 0) inv.containers.splice(i, 1); }
      if (h.id !== 'stone') { obj = inv.addContainer('pile', 'air', null, { quiet: true }); inv.put(obj, h.id, { data, quiet: true }); }
    }
    if (obj) { obj.where = 'air'; obj.hand = null; obj.at = { x: this.player.x, z: this.player.z, y: this.player.groundAt(this.player.x, this.player.z), heading: 0, left: true }; }
    const b = this.launch({ k: this.n++, id: h.id, data, kg: h.kg, p: from, v: vel, spin: SPEAR.test(h.id) || (h.long && !/rod/.test(h.id)) ? 0 : 6 + 6 * Math.random(), whole: !h.e });
    b.obj = obj; b.mine = true; b.box = !!(h.obj && !h.long);
    inv.emit('containers'); this.follow = 0.35; this.followHand = h.hand;
    this.swish(from, h.kg);
    if (this.coop && this.coop.live) this.coop.send({ t: 'thr', k: b.k, id: h.id, d: data, g: r2(h.kg), p: [r2(from.x), r2(from.y), r2(from.z)], v: [r2(vel.x), r2(vel.y), r2(vel.z)], s: r2(b.spin), w: b.whole ? 1 : 0 });
    return b;
  }
  // one loose thing sent off by something other than the arm (bow.js): it is ours, in the air, until it lies somewhere
  shoot(id, kg, from, vel, data = null) {
    const inv = this.inventory, p = this.player, obj = inv.addContainer('pile', 'air', null, { quiet: true }); inv.put(obj, id, { data, quiet: true });
    obj.at = { x: p.x, z: p.z, y: p.groundAt(p.x, p.z), heading: 0, left: true };
    const b = this.launch({ k: this.n++, id, data, kg, p: from, v: vel, spin: 0, whole: false }); b.obj = obj; b.mine = true; inv.emit('containers');
    if (this.coop && this.coop.live) this.coop.send({ t: 'thr', k: b.k, id, d: data, g: kg, p: [r2(from.x), r2(from.y), r2(from.z)], v: [r2(vel.x), r2(vel.y), r2(vel.z)], s: 0, w: 0 });
    return b;
  }
  // n of a thing to have: onto the same in a hand, into the free hand, else where there is room, else at your feet
  gain(id, n = 1, data = null) {
    const inv = this.inventory, p = this.player, max = (itemDef(id) || {}).stack || 1;
    const c = inv.containers.find((k) => k.where === 'hands' && k.item === 'inhand' && k.grid[0] && k.grid[0].id === id && k.grid[0].qty + n <= max);
    if (c && !data) { c.grid[0].qty += n; inv.emit('items'); return true; }
    if (inv.toHandNew(id, { qty: n, data }).ok || inv.place(id, n, { data }).ok) return true;
    if (p.mode !== 'walk' || p.ride) { this.hud.note(inv.handsFullWords, 3); return false; }
    const pl = inv.addContainer('pile', 'ground', { ...(inv.downSpot() || { x: p.x, z: p.z }), y: p.groundAt(p.x, p.z), heading: p.heading, left: true }, { quiet: true }); inv.put(pl, id, { qty: n, data }); inv.emit('ground'); return true;
  }
  // an arrow at rest lies where it is, to be picked up (it does not go into a heap)
  lay(b, x = b.p.x, z = b.p.z) {
    const g = this.player.groundAt(x, z), w = this.world; b.near = null;
    if (w.shoreAt(x, z) < 0 && w.levelAt(x, z, 3) > g + 0.03) { b.p.set(x, w.levelAt(x, z, 3), z); b.v.set(0, 0, 0); b.st = 'float'; b.t = 0; b.ang = 0; if (b.mine) this.settled(b); return; }
    const c = Math.cos(b.yaw) * 0.3, s = -Math.sin(b.yaw) * 0.3; _n.set(2 * c, this.player.groundAt(x + c, z + s) - this.player.groundAt(x - c, z - s), 2 * s).normalize();
    b.st = 'stuck'; b.t = 0; b.flat = true; b.p.set(x, g + 0.02, z); b.q = new THREE.Quaternion().setFromUnitVectors(V(1, 0, 0), _n); this.settled(b); this.place(b);
  }
  launch({ k, id, data, kg, p, v, spin, whole, from = null }) {
    const mesh = this.meshFor(id, data, whole), key = from == null ? `me:${k}` : `${from}:${k}`;
    const b = { key, k, from, id, data, kg, whole, mesh, p: V(p.x, p.y, p.z), v: V(v.x, v.y, v.z), spin, ang: 0, st: 'air', t: 0, r: Math.min(0.22, 0.05 + 0.05 * Math.cbrt(kg)), skips: 0, near: null, nx: NaN, nz: NaN, acc: 0, point: SHARP.test(id), arrow: ARROW.test(id), yaw: Math.atan2(-v.z, v.x), hit: new Set() };
    this.scene.add(mesh); this.bodies.set(key, b); this.place(b);
    return b;
  }
  meshFor(id, data, whole) {
    let m;
    if (whole) { const mk = this.invView.meshKey(id); m = mk && mk !== 'pile' ? new THREE.Mesh(this.invView.geo(mk), this.invView.mat) : null; }
    if (!m) { const g = modelGeometry(id, data) || modelGeometry('stone'); m = new THREE.Mesh(g.geo, itemMaterial()); m.scale.setScalar(g.scale); }
    m.castShadow = true; m.receiveShadow = true; m.name = `thrown:${id}`; m.layers.enable(1);
    return m;
  }
  place(b) {
    const m = b.mesh; m.position.copy(b.p);
    if (b.st === 'stuck' || b.st === 'in') { m.quaternion.copy(b.q); return; }
    const pitch = b.spin === 0 && b.st === 'air' ? Math.atan2(b.v.y, Math.hypot(b.v.x, b.v.z)) : b.id === 'stone' && b.st === 'air' ? 0.12 : -b.ang;
    m.rotation.set(0, b.yaw + (b.id === 'stone' ? b.ang : 0), b.st === 'air' ? pitch : 0, 'YZX');
  }
  remove(b) { b.mesh.removeFromParent(); this.bodies.delete(b.key); }

  // --- the flight ----------------------------------------------------------------------------------------------------
  step(b, dt) {
    const w = this.world, p = b.p, v = b.v, x0 = p.x, y0 = p.y, z0 = p.z, sp = v.length();
    v.y -= G * dt; v.multiplyScalar(Math.max(0, 1 - (SOFT.test(b.id) ? 0.05 : 0.006) * sp * dt));
    p.addScaledVector(v, dt); b.ang += b.spin * dt; b.t += dt;
    if (!w.isReady(p.x, p.z)) { this.rest(b); return; }
    // whoever is in the way (only the thrower's game says so)
    if (b.mine && sp > 1.5) { const E = damageOf(b.id, b.kg, sp, b.point); for (const fn of this.hitters) if (fn(b, x0, y0, z0, p.x, p.y, p.z, E)) { this.thud(p, b.arrow ? 1 : b.kg, 'body'); if (this.sign) this.sign.wound(b); if (b.arrow && this.bow && this.bow.strike(b)) return; v.multiplyScalar(-0.15); v.y = 0.8; b.point = false; break; } }
    if (!b.near || Math.hypot(p.x - b.nx, p.z - b.nz) > 2.5) { b.near = this.tiles.treesNear(p.x, p.z, 4.5); b.nx = p.x; b.nz = p.z; }
    for (const t of b.near) {
      let nx = 0, nz = 0, over = 0;
      if (t.shape) {
        const h = t.shape.heightAt(p.x, p.z); if (!(p.y - b.r < h)) continue;
        const was = t.shape.heightAt(x0, z0);
        if (was > -Infinity && y0 - b.r >= was - 0.06) { p.y = h + b.r; this.bounce(b, 0, 1, 0, t.log || t.stump ? 'wood' : 'rock'); if (b.st !== 'air') return; continue; }
        const n = Math.hypot(v.x, v.z) || 1; nx = -v.x / n; nz = -v.z / n; over = 0.01; p.x = x0; p.z = z0;
      } else if (t.box) {
        const dx = p.x - t.x, dz = p.z - t.z, u = dx * t.ux + dz * t.uz, s = -dx * t.uz + dz * t.ux, top = t.top ?? this.player.groundAt(t.x, t.z) + (t.wall || t.store || t.tent ? 3 : 0.5); // (a bench, a table: low)
        if (Math.abs(u) > t.hx + b.r || Math.abs(s) > t.hz + b.r || p.y - b.r > top) continue;
        if (y0 - b.r >= top - 0.06) { p.y = top + b.r; this.bounce(b, 0, 1, 0, 'wood'); if (b.st !== 'air') return; continue; }
        const du = t.hx + b.r - Math.abs(u), ds = t.hz + b.r - Math.abs(s);
        if (du < ds) { const g = Math.sign(u) || 1; nx = t.ux * g; nz = t.uz * g; over = du; } else { const g = Math.sign(s) || 1; nx = -t.uz * g; nz = t.ux * g; over = ds; }
      } else {
        // (the segment against the trunk: a fast thing moves 0.2 m a step, a sapling is thinner)
        const lx = p.x - x0, lz = p.z - z0, L2 = lx * lx + lz * lz || 1, u = Math.max(0, Math.min(1, ((t.x - x0) * lx + (t.z - z0) * lz) / L2)), cx = x0 + lx * u - t.x, cz = z0 + lz * u - t.z, d = Math.hypot(cx, cz), R = t.r + b.r;
        if (d >= R || p.y > (t.top ?? (t.r > 0.45 ? this.player.groundAt(t.x, t.z) + 0.45 : Infinity))) continue; // (a wide round thing with no height is a fire ring)
        nx = d > 1e-4 ? cx / d : 1; nz = d > 1e-4 ? cz / d : 0; over = 0; p.x = t.x + nx * R; p.z = t.z + nz * R;
      }
      if (nx || nz) { p.x += nx * over; p.z += nz * over; if (v.x * nx + v.z * nz < 0) { this.bounce(b, nx, 0, nz, t.shape && !t.log && !t.stump ? 'rock' : 'wood', t); if (b.st !== 'air') return; } }
    }
    const g = this.player.groundAt(p.x, p.z), wet = w.shoreAt(p.x, p.z) < 0 && w.levelAt(p.x, p.z, 3) > g + 0.03;
    if (wet) { const lv = w.levelAt(p.x, p.z, 3); if (p.y < lv) this.water(b, lv, g); return; }
    if (p.y - b.r < g) {
      p.y = g + b.r; const e = 0.4;
      _n.set(this.player.groundAt(p.x - e, p.z) - this.player.groundAt(p.x + e, p.z), 2 * e, this.player.groundAt(p.x, p.z - e) - this.player.groundAt(p.x, p.z + e)).normalize();
      this.bounce(b, _n.x, _n.y, _n.z, 'ground');
    }
    if (b.t > 14) this.rest(b);
  }
  bounce(b, nx, ny, nz, what, thing = null) {
    const v = b.v, vn = v.x * nx + v.y * ny + v.z * nz, sp = v.length(); if (vn >= 0) return;
    // a blade or a point goes in: a spear always, a blade when it comes round edge first
    if (b.point && sp > 6 && -vn > sp * (b.arrow ? 0.1 : 0.45) && what !== 'rock') {
      const turn = ((b.ang / (2 * Math.PI)) % 1 + 1) % 1, edge = b.spin === 0 || turn < 0.3 || turn > 0.7;
      if (edge) {
        b.st = 'stuck'; b.t = 0; const d = V().copy(v).normalize();
        b.q = new THREE.Quaternion().setFromUnitVectors(V(1, 0, 0), d); b.p.addScaledVector(d, -(b.arrow ? 0.27 : b.spin === 0 ? 0.62 : 0.08));
        this.thud(b.p, b.arrow ? 0.6 : 1.5, 'stick'); this.settled(b, what); if (b.arrow) for (const fn of this.landers) fn(b.p.x, b.p.z, b.kg); return;
      }
    }
    if (sp > 1.2) this.thud(b.p, b.kg * Math.min(1.5, sp / 8), what === 'ground' ? 'ground' : what);
    const e = what === 'rock' ? 0.42 : what === 'wood' ? 0.32 : SOFT.test(b.id) ? 0.08 : 0.22, f = ny > 0.5 ? 0.55 : 0.8;
    v.x = (v.x - vn * nx) * f - vn * e * nx; v.y = (v.y - vn * ny) * f - vn * e * ny; v.z = (v.z - vn * nz) * f - vn * e * nz;
    b.spin *= 0.6; b.yaw += (Math.random() - 0.5) * 0.6;
    if (!b.heard) { b.heard = true; for (const fn of this.landers) fn(b.p.x, b.p.z, b.kg); }
    if (ny > 0.5 && v.length() < 0.9) this.rest(b);
  }
  water(b, lv, g) {
    const v = b.v, p = b.p, h = Math.hypot(v.x, v.z), steep = -v.y / Math.max(0.1, h), size = Math.min(1.6, 0.25 + 0.35 * Math.cbrt(b.kg));
    if (b.id === 'stone' && h > 5 && steep < 0.42) { // skipped
      p.y = lv + 0.02; v.y = Math.max(0.9, -v.y * 0.62); v.x *= 0.84; v.z *= 0.84; b.skips++;
      this.ring(p, lv, 0.12, 0.9); this.plop(p, 0.35); return;
    }
    this.ring(p, lv, 0.25 * size, 1.8 * size); this.spray(p, lv, size); this.plop(p, size);
    for (const fn of this.landers) fn(p.x, p.z, b.kg);
    if (b.mine && b.skips > 1) this.hud.note(`${b.skips} skips.`, 3);
    const kind = (itemDef(b.id) || {}).kind, sinks = SINKS.test(b.id) || kind === 'lure' || (kind === 'tool' && !SPEAR.test(b.id)) || /rod/.test((itemDef(b.id) || {}).long || '');
    if (!sinks) { b.st = 'float'; b.t = 0; p.y = lv; v.multiplyScalar(0.15); v.y = 0; b.ang = 0; if (b.mine) this.settled(b, 'water'); return; }
    if (b.id !== 'stone' && lv - g < 1.4) { p.y = g; this.rest(b); return; } // waded for
    if (b.mine && b.obj) {
      const inv = this.inventory, i = inv.containers.indexOf(b.obj), l = inv.long.indexOf(b.obj);
      if (i >= 0) inv.containers.splice(i, 1); if (l >= 0) inv.long.splice(l, 1);
      inv.emit('ground'); this.hud.note(`The ${nm(b.id)} is on the bottom of the lake.`, 4);
    }
    this.end(b);
  }
  // a floating thing: it bobs, and the wind takes it to the shore
  drift(b, dt) {
    const w = this.world, p = b.p; b.t += dt; b.v.multiplyScalar(Math.max(0, 1 - 1.2 * dt)); p.addScaledVector(b.v, dt);
    if (!w.isReady(p.x, p.z)) return;
    if (w.shoreAt(p.x, p.z) > 0.1) { this.rest(b); return; }
    let d = null; try { d = w.deeperDir(p.x, p.z); } catch { d = null; }
    if (d) { p.x -= d.x * 0.9 * dt; p.z -= d.z * 0.9 * dt; }
    p.y = w.levelAt(p.x, p.z, 3) + 0.03 * Math.sin(b.t * 1.7);
    if (b.obj && (b.sync = (b.sync || 0) + dt) > 1) { b.sync = 0; b.obj.at.x = p.x; b.obj.at.z = p.z; b.obj.at.y = p.y; }
  }
  settled(b) {
    if (b.obj) Object.assign(b.obj.at, { x: b.p.x, z: b.p.z, y: this.player.groundAt(b.p.x, b.p.z), heading: b.yaw });
    if (b.arrow && b.mine && this.coop && this.coop.live) this.coop.send({ t: 'thrs', k: b.k, p: b.p.toArray().map(r2), q: b.q ? b.q.toArray().map((v) => Math.round(v * 1e3) / 1e3) : null, f: b.flat ? 1 : 0, w: b.st === 'float' ? 1 : 0 }); // (an arrow lies for a friend where it lies for us)
  }
  end(b) { if (b.mine && this.coop && this.coop.live) this.coop.send({ t: 'thrx', k: b.k }); this.remove(b); }
  rest(b) {
    if (b.id === 'stone') { this.stones.push({ x: b.p.x, y: this.player.groundAt(b.p.x, b.p.z), z: b.p.z, yaw: b.ang, key: `t${this.n++}` }); if (this.stones.length > 40) this.stones.shift(); this.fx = NaN; this.remove(b); return; }
    if (b.arrow) { this.lay(b); return; }
    if (!b.mine) { b.st = 'done'; b.t = 0; return; } // (theirs: gone as soon as the real one is there)
    if (b.obj && b.obj.where === 'air') { this.settled(b); b.obj.where = 'ground'; this.inventory.emit('ground'); }
    this.end(b);
  }
  // back in the hand (or the canoe), out of a trunk or off the water
  take(b) {
    const inv = this.inventory, o = b.obj, hand = inv.freeHand(), afloat = this.player.mode === 'paddle';
    if (!b.mine) { if (this.coop && this.coop.live) this.coop.send({ t: 'thrg', to: b.from, k: b.k }); return; } // (a friend's: asked for, it comes with their answer)
    if (!o) return;
    if (b.arrow) { if (!this.gain(b.id, 1, b.data)) return; inv.containers.splice(inv.containers.indexOf(o), 1); inv.emit('containers'); this.end(b); return; }
    if (o.item === 'pile') {
      const e = o.grid[0], r = e && inv.toHandNew(e.id, { data: e.data || null });
      if (!r || !r.ok) { this.hud.note((r && r.why) || inv.handsFullWords, 3); return; }
      inv.containers.splice(inv.containers.indexOf(o), 1);
    } else if (afloat) { o.where = 'canoe'; o.at = null; } else if (hand >= 0) { o.where = 'hands'; o.hand = hand; o.at = null; } else { this.hud.note(inv.handsFullWords, 3); return; }
    inv.emit('containers'); this.end(b);
  }

  // --- the stones of the shore -----------------------------------------------------------------------------------------
  scatter() {
    const p = this.player, w = this.world, S = 1.7, R = 13;
    if (Math.hypot(p.x - this.fx, p.z - this.fz) < 3) return;
    this.fx = p.x; this.fz = p.z; this.lie = [];
    const ci = Math.floor(p.x / S), cj = Math.floor(p.z / S), n = Math.ceil(R / S);
    if (p.mode === 'walk') for (let j = cj - n; j <= cj + n; j++) for (let i = ci - n; i <= ci + n; i++) {
      const h = hash(i, j, 7); if (h > 0.4) continue;
      const x = (i + hash(i, j, 1)) * S, z = (j + hash(i, j, 2)) * S; if (!w.isReady(x, z) || this.lie.length >= 50) continue;
      const s = w.shoreAt(x, z); if (s < -0.3 || s > (h < 0.03 ? 60 : 3.2)) continue;
      const key = `${i}:${j}`; if (this.taken.has(key)) continue;
      this.lie.push({ x, y: this.player.groundAt(x, z), z, yaw: h * 60, key });
    }
    for (const s of this.stones) if (Math.hypot(s.x - p.x, s.z - p.z) < 40) this.lie.push(s);
    this.lie = this.lie.slice(-90);
    this.lie.forEach((s, i) => { _q.setFromAxisAngle(_n.set(0, 1, 0), s.yaw); const k = 0.85 + 0.4 * ((s.yaw * 7.3) % 1); this.field.setMatrixAt(i, _m.compose(V(s.x, s.y - 0.006, s.z), _q, _s.set(k, k, k))); });
    this.field.count = this.lie.length; this.field.instanceMatrix.needsUpdate = true;
  }
  pickStone(s) {
    const inv = this.inventory, max = itemDef('stone').stack, c = inv.containers.find((k) => k.where === 'hands' && k.item === 'inhand' && k.grid[0] && k.grid[0].id === 'stone' && k.grid[0].qty < max);
    if (c) { c.grid[0].qty++; inv.emit('items'); } else { const r = inv.toHandNew('stone'); if (!r.ok) { this.hud.note(r.why || inv.handsFullWords, 3); return false; } }
    const i = this.stones.indexOf(s); if (i >= 0) this.stones.splice(i, 1); else this.taken.add(s.key);
    this.fx = NaN; this.teach();
    return true;
  }
  teach() { if (this.pointer.teach) this.pointer.teach('throw', 'Hold the right mouse button to draw back, let go to throw what is in your hand'); }
  targets(near) {
    const out = [], ok = this.player.mode === 'walk';
    if (ok) for (const s of this.lie) { if (near.flat(s.x, s.z) > near.reach) continue; const h = near.sphere(s.x, s.y + 0.03, s.z, 0.14); if (h) out.push({ dist: h.t, miss: h.miss, target: { kind: 'item', ref: `stone:${s.key}`, label: 'a stone', e: { verb: 'Pick up', run: () => this.pickStone(s) }, box: { x: s.x, y: s.y + 0.03, z: s.z, hx: 0.08, hy: 0.04, hz: 0.08 } } }); }
    for (const b of this.bodies.values()) {
      if ((!b.mine && !b.arrow) || (b.st !== 'stuck' && b.st !== 'float')) continue;
      if (near.flat(b.p.x, b.p.z) > (ok ? near.reach + 0.5 : 4)) continue;
      const h = near.sphere(b.p.x, b.p.y, b.p.z, ok ? 0.4 : 0.8);
      if (h) out.push({ dist: h.t, miss: h.miss, target: { kind: 'item', ref: b.key, label: `the ${nm(b.id)}`, e: { verb: b.st === 'stuck' && !b.flat ? 'Pull it out' : 'Pick up', run: () => this.take(b) }, mesh: b.mesh } });
    }
    return out;
  }

  // --- the left mouse: what is in the hand is used ----------------------------------------------------------------------
  blade() { const inv = this.inventory; return ['knife', 'hatchet', 'axe', 'saw'].find((id) => inv.count(id) > 0) || null; }
  inHands(test) { for (const h of this.inventory.hands) { const c = h && h.container && this.inventory.cont(h.container); if (c && (c.item === 'inhand' || c.item === 'woodarms')) { const e = c.grid.find((q) => test(q.id, q)); if (e) return { c, e }; } } return null; }
  use() {
    const inv = this.inventory, p = this.player;
    if (p.mode !== 'walk' || (this.bow && (this.bow.up || this.bow.make())) || (this.smoking && this.smoking.make())) return; // (what two hands can make of what is in them: bow.js, smoke.js)
    const st = this.inHands((id) => id === 'wood:branch' || id === 'pole');
    if (st && this.blade()) {
      hold.begin({ key: 'Mouse0', keys: ['Mouse0'], id: 'sharpen', label: 'Sharpening the stick', phases: [{ name: 'A point on it', doing: 'Whittling a point', seconds: 2.4 }], at: 0, near: { x: p.x, z: p.z, r: 1.2 },
        onDone: () => {
          const c = st.c, e = inv.take(c.id, st.e.uid, 1); if (!e) return;
          if (!c.grid.length) { const i = inv.containers.indexOf(c); if (i >= 0) inv.containers.splice(i, 1); }
          if (!inv.toHandNew('stick:sharp').ok) { const pl = inv.addContainer('pile', 'ground', { ...(inv.downSpot() || { x: p.x, z: p.z }), y: p.groundAt(p.x, p.z), heading: p.heading, left: true }, { quiet: true }); inv.put(pl, 'stick:sharp', {}); }
          inv.emit('containers'); this.teach();
        } });
      return;
    }
    if (this.onUse) this.onUse();
  }

  // --- the harmonica ---------------------------------------------------------------------------------------------------
  harpOn(who, n, at) {
    const au = this.audio; this.harpStop(who); if (!au || !au.ctx || !au.enabled || !(n >= 0)) return;
    const v = au.voice({ ...at, gain: 0.16, ref: 9, wet: 0.35, echo: 0.15, pri: 2 }); if (!v) return;
    const t = v.t, bp = v.filter('bandpass', 1500, 0.6), A = v.gain(0), f = SCALE[Math.min(SCALE.length - 1, n)];
    for (const [k, ty, l] of [[1, 'sawtooth', 0.5], [1.004, 'square', 0.28], [1.5, 'sawtooth', 0.16]]) { const o = v.osc(ty, f * k, t, t + 12), g = v.gain(l); o.connect(g); g.connect(bp); }
    const tr = v.osc('sine', 5.4, t, t + 12), tg = v.gain(0.12); tr.connect(tg); tg.connect(A.gain);
    bp.connect(A); A.connect(v.input); A.gain.setTargetAtTime(0.7, t, 0.03); v.until(t + 12);
    this.harps.set(who, { v, A, n, t: 0 });
  }
  harpStop(who) { const h = this.harps.get(who); if (!h) return; this.harps.delete(who); const t = h.v.ctx.currentTime; h.A.gain.cancelScheduledValues(t); h.A.gain.setTargetAtTime(0, t, 0.05); h.v.end = t + 0.4; }
  harp(playing) {
    let n = -1; const p = this.player;
    if (playing) { const y = this.camera.getWorldDirection(_n).y; n = Math.max(0, Math.min(SCALE.length - 1, Math.round((y + 0.55) / 0.95 * (SCALE.length - 1)))); }
    if (n === this.note) return;
    this.note = n; const at = { x: p.x, y: p.groundAt(p.x, p.z) + 1.5, z: p.z };
    if (n < 0) this.harpStop('me'); else this.harpOn('me', n, at);
    if (this.coop && this.coop.live) this.coop.send({ t: 'harp', n, p: [r2(at.x), r2(at.y), r2(at.z)] });
  }
  gotHarp(m) { if (m.n >= 0 && Array.isArray(m.p) && m.p.every(Number.isFinite)) this.harpOn(m.from, Math.floor(m.n), { x: m.p[0], y: m.p[1], z: m.p[2] }); else this.harpStop(m.from); }

  // --- the others --------------------------------------------------------------------------------------------------------
  gotThrow(m) {
    const fin3 = (q) => Array.isArray(q) && q.length === 3 && q.every(Number.isFinite);
    if (m.from == null || !fin3(m.p) || !fin3(m.v) || !(m.g > 0) || this.bodies.size > 40 || Math.hypot(...m.v) > 60) return;
    const at = { x: m.p[0], y: m.p[1], z: m.p[2] };
    if (Math.hypot(at.x - this.player.x, at.z - this.player.z) > 250) return;
    try { this.launch({ k: m.k, id: String(m.id), data: m.d || null, kg: m.g, p: at, v: { x: m.v[0], y: m.v[1], z: m.v[2] }, spin: +m.s || 0, whole: !!m.w, from: m.from }); if (ARROW.test(m.id) && this.bow) this.bow.twang(at, 1); else this.swish(at, m.g); } catch (e) { console.warn('throw', e); }
  }
  // a friend stands in the way: theirs to feel
  hitFriend(b, x0, y0, z0, x1, y1, z1, E) {
    if (!this.coop || !this.coop.live) return false;
    for (const r of this.coop.remotes.values()) {
      const o = r.boat && r.boat.ext ? r.boat : r.person; if (!o || !Number.isFinite(o.x) || b.hit.has(r.id)) continue;
      const g = Number.isFinite(o.y) ? o.y : this.player.groundAt(o.x, o.z);
      if (segDist(o.x, o.z, x0, z0, x1, z1) > 0.36 + b.r || y1 > g + 1.9 || y1 < g - 0.3) continue;
      b.hit.add(r.id); const n = Math.hypot(b.v.x, b.v.z) || 1;
      this.coop.send({ t: 'hit', to: r.id, id: b.id, e: Math.round(E), d: [r3(b.v.x / n), r3(b.v.z / n)] });
      return true;
    }
    return false;
  }
  gotHit(m) {
    const p = this.player, r = this.coop.remotes.get(m.from), E = Math.max(0, Math.min(400, +m.e || 0)), k = Math.min(1, E / 60);
    this.shake = 0.15 + 0.5 * k; this.shakeK = 0.03 + 0.1 * k; p.speed = 0;
    if (this.canoe.state && k > 0.3) this.canoe.state.land = 1;
    if (this.energy && k > 0.15) this.energy.spend(0.06 * k);
    this.thud({ x: p.x, y: p.groundAt(p.x, p.z) + 1.2, z: p.z }, 1 + k, 'body');
    this.hud.note(`${(r && r.name) || 'Somebody'} hit you with ${a(nm(m.id))}.`, 3); this.hits = (this.hits || 0) + 1;
  }

  // --- the sounds and the water --------------------------------------------------------------------------------------------
  swish(at, kg) { const v = this.audio && this.audio.voice && this.audio.ctx && this.audio.voice({ x: at.x, y: at.y, z: at.z, gain: 0.25, ref: 4, wet: 0.05 }); if (!v) return; const [g] = nz(v, 'white', 'bandpass', 900 / (1 + 0.2 * kg), 0.9); env(g.gain, v.t, 0.05, 0.4, 0.02, 0.14); v.until(v.t + 0.3); }
  thud(at, kg, what) {
    const v = this.audio && this.audio.voice && this.audio.ctx && this.audio.voice({ x: at.x, y: at.y, z: at.z, gain: Math.min(1, 0.35 + 0.2 * kg), ref: 8, wet: 0.12 }); if (!v) return;
    const t = v.t, f = { rock: 900, wood: 240, stick: 320, body: 130, ground: 110 }[what] || 150;
    const [o, g] = tone(v, 'sine', f, t, t + 0.25); o.frequency.exponentialRampToValueAtTime(f * 0.6, t + 0.1); env(g.gain, t, 0.002, 0.6, 0, what === 'rock' ? 0.05 : 0.13);
    const [q] = nz(v, 'brown', 'lowpass', what === 'rock' ? 3000 : 700, 0.7); env(q.gain, t, 0.003, 0.7, 0, 0.09); v.until(t + 0.35);
  }
  plop(p, size) { if (this.audio && this.audio.emit) this.audio.emit('splash', { x: p.x, y: p.y, z: p.z, size: 0.3 * size }); }
  ring(p, y, s0, s1) { if (this.ripples) this.ripples.spawn(3, p.x, y + 0.02, p.z, s0, s1, 2.2); }
  spray(p, y, size) { if (this.ripples) for (let i = 0; i < 6 + 6 * size; i++) { const q = Math.random() * 6.28, s = 0.4 + Math.random() * size; this.ripples.spawn(1, p.x, y + 0.05, p.z, 0.04 + 0.05 * size, 0.04, 0.6, Math.cos(q) * s, (1 + 1.6 * Math.random()) * size, Math.sin(q) * s); } }

  // --- the frame: before the pose (the arm), and after the camera ------------------------------------------------------------
  before(dt, shell) {
    const inp = this.input, ok = this.can(shell), B = this.bow, button = this.down || inp.held('KeyR'), bow = !!B && (B.up || (ok && !!B.held())), h = ok && !bow ? this.held() : null, st = this.canoe.state;
    if (B) B.before(dt, ok, button);
    const drawing = !!h && button;
    if (drawing) this.wind = Math.min(1, this.wind + dt / WIND);
    else if (this.wind > 0) { const k = this.wind; this.wind = 0; if (h) this.throwHeld(k); }
    if (this.follow > 0) this.follow -= dt;
    const harp = ok && this.player.mode !== 'swim' && !!this.inHands((id) => id === 'harmonica'), playing = harp && inp.down.has('Mouse0');
    this.harp(playing);
    if (ok && !harp && inp.once.has('Mouse0') && this.chase.locked) this.use();
    if (st) {
      const hand = h ? h.hand : this.followHand || 0;
      st.arms = this.wind > 0 ? { kind: 'throw', t: this.wind, hand, w: 1 } : this.follow > 0 ? { kind: 'throw', t: 1 + (1 - this.follow / 0.35), hand: this.followHand || 0, w: Math.min(1, this.follow / 0.12) } : playing ? { kind: 'harp', t: performance.now() / 1000, w: 1 } : null;
    }
    const i = document.querySelector('#crosshair i'); if (i) { const s = this.wind > 0 ? `scale(${(1 + 1.3 * this.wind).toFixed(2)})` : B && B.pull > 0 ? `scale(${B.dot().toFixed(2)})` : ''; if (this.dotS !== s) i.style.transform = this.dotS = s; }
  }
  after(dt, shell) {
    const d = Math.min(dt, 0.1);
    for (const b of [...this.bodies.values()]) {
      if (b.st === 'air') { b.acc = Math.min(0.1, b.acc + d); while (b.acc >= STEP && b.st === 'air' && this.bodies.has(b.key)) { b.acc -= STEP; this.step(b, STEP); } } else if (b.st === 'float') this.drift(b, d);
      else if (b.st === 'done' && (b.t += d) > 1.2) { this.remove(b); continue; } else if (b.st === 'stuck' && !b.mine && (b.t += d) > 600) { this.remove(b); continue; }
      if (this.bodies.has(b.key)) this.place(b);
    }
    if (this.bow) this.bow.after_(d, shell);
    if ((this.scT = (this.scT || 0) - d) <= 0) { this.scT = 0.25; if (!shell) this.scatter(); }
    if (this.shake > 0) { this.shake -= d; const k = this.shakeK * Math.min(1, this.shake * 4); this.camera.position.x += (Math.random() - 0.5) * k; this.camera.position.y += (Math.random() - 0.5) * k; this.camera.updateMatrixWorld(); }
  }
  stats() { return { bodies: [...this.bodies.values()].map((b) => ({ id: b.id, st: b.st, mine: !!b.mine, skips: b.skips, p: [r2(b.p.x), r2(b.p.y), r2(b.p.z)] })), lying: this.lie.length, thrown: this.stones.length, hits: this.hits || 0, harps: this.harps.size }; }
}
export function segDist(px, pz, x0, z0, x1, z1) { const lx = x1 - x0, lz = z1 - z0, L = lx * lx + lz * lz || 1, u = Math.max(0, Math.min(1, ((px - x0) * lx + (pz - z0) * lz) / L)); _o.x = x0 + lx * u; _o.z = z0 + lz * u; return Math.hypot(px - _o.x, pz - _o.z); }
