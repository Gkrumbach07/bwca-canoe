// Little things to do at camp to pass the time (the owner, 2026-12-26: "when you are at camp u can do fun little things to
// pass the time"). Each is done with the hand on the thing itself, never a mode: what is in the hand is used with the left
// mouse, what stands there is pointed at.
//
//   off a rock       run and jump over deep water and you go in head first; the splash is by the height; climb out with Space
//   hammock          in the hand between two trees: hung there; E to lie in it, held Q to take it down
//   night line       in the hand at the water's edge: staked and set; what it has by the morning is by the hours of dark
//   bannock          a pointed stick by a lit fire winds the dough on; the left mouse held turns it over the coals: pale, golden, burnt
//   tea and jam      spruce tips in early summer and chaga off a birch, seen on the trunks; berries in the pot (recipes.js)
//   cards            the deck in the hand: laid out on a paper card, cribbage to 61, with whoever sits in or against the other hand
//   the stars        look up at a clear night and hold still: the figure you look at is drawn in and named
//   calls            empty hands, the left mouse held: a loon's wail, or an owl's hoot when you look up into the trees; they answer
//   northern lights  some clear nights
//
// Hammocks and lines are kept in the trip's document (trip.state.pastimes) and shown to friends; whose it is keeps it.
import * as THREE from 'three';
import { defineItem, itemDef } from './items.js';
import { hold } from './hold.js';
import { Shape, V3, col, Parts, frameMatrix, headingOf, smooth } from './fauna-kit.js';
import { BRIGHT_STARS } from './stars.js';
import { hash, pack } from './wild.js';
import * as CRIB from './cribbage.js';

// --- the things ------------------------------------------------------------------------------------------------------------
const art = (f) => (c, s) => { c.save(); c.scale(s / 100, s / 100); c.lineJoin = c.lineCap = 'round'; c.lineWidth = 3; c.strokeStyle = '#2f2820'; f(c); c.restore(); };
const jar = (fill) => art((c) => { c.fillStyle = fill; c.beginPath(); c.roundRect(26, 34, 48, 52, 8); c.fill(); c.stroke(); c.fillStyle = '#d8cdb4'; c.fillRect(24, 22, 52, 14); c.strokeRect(24, 22, 52, 14); });
const cup = (fill) => art((c) => { c.fillStyle = '#5b7f95'; c.beginPath(); c.roundRect(24, 38, 44, 44, 6); c.fill(); c.stroke(); c.beginPath(); c.arc(70, 58, 11, -1.4, 1.4); c.stroke(); c.fillStyle = fill; c.beginPath(); c.ellipse(46, 39, 22, 6, 0, 0, 7); c.fill(); c.stroke(); });
const stick = (fill) => art((c) => { c.lineWidth = 6; c.strokeStyle = '#6b5d50'; c.beginPath(); c.moveTo(14, 88); c.lineTo(84, 18); c.stroke(); c.lineWidth = 3; c.strokeStyle = '#2f2820'; c.fillStyle = fill; c.beginPath(); c.ellipse(68, 34, 21, 11, -0.785, 0, 7); c.fill(); c.stroke(); });
defineItem({ id: 'hammock', name: 'Hammock', short: 'Hammock', kind: 'gear', w: 2, h: 1, kg: 0.7, price: 28, model: 'tarpsack', tint: 0xb8503a, identity: 'Striped cotton, two ropes', draw: art((c) => { c.fillStyle = '#b8503a'; c.beginPath(); c.moveTo(12, 30); c.quadraticCurveTo(50, 104, 88, 30); c.quadraticCurveTo(50, 62, 12, 30); c.fill(); c.stroke(); c.beginPath(); c.moveTo(12, 30); c.lineTo(4, 14); c.moveTo(88, 30); c.lineTo(96, 14); c.stroke(); }) });
defineItem({ id: 'nightline', name: 'Night line', short: 'Night line', kind: 'gear', w: 1, h: 1, kg: 0.2, price: 5, model: 'dillybobs', identity: 'Forty feet of cord, a hook and a float', draw: art((c) => { c.fillStyle = '#c9b48a'; c.beginPath(); c.roundRect(22, 20, 34, 60, 6); c.fill(); c.stroke(); for (let y = 32; y < 72; y += 8) { c.beginPath(); c.moveTo(22, y); c.lineTo(56, y + 3); c.stroke(); } c.fillStyle = '#c23b2e'; c.beginPath(); c.arc(74, 62, 12, 0, 7); c.fill(); c.stroke(); }) });
defineItem({ id: 'cards', name: 'Deck of cards', short: 'Cards', kind: 'gear', w: 1, h: 1, kg: 0.1, price: 4, model: 'card', identity: 'A worn deck and a pegging board', draw: art((c) => { for (const [x, r, f] of [[34, -0.25, '#efe6d2'], [56, 0.2, '#fbf6e8']]) { c.save(); c.translate(x, 52); c.rotate(r); c.fillStyle = f; c.beginPath(); c.roundRect(-19, -28, 38, 56, 5); c.fill(); c.stroke(); c.restore(); } c.fillStyle = '#b3322a'; c.font = '700 34px serif'; c.textAlign = 'center'; c.fillText('♥', 58, 64); }) });
defineItem({ id: 'stick:dough', name: 'Bannock dough on a stick', short: 'Dough', kind: 'tool', w: 1, h: 3, kg: 0.9, model: 'doughstick', tint: 0xeadfc4, identity: 'Pale and sticky', draw: stick('#eadfc4') });
const bread = { food: 0.45, lift: 0.4, hot: true };
defineItem({ id: 'stick:bannock', name: 'Bannock on a stick', short: 'Bannock', kind: 'food', w: 1, h: 3, kg: 0.7, cooked: 'meal:bannock', keep: 24, eat: bread, model: 'doughstick', tint: 0xc98a3e, identity: 'Golden, and hot from the coals', draw: stick('#c98a3e') });
defineItem({ id: 'stick:burnt', name: 'Burnt bannock', short: 'Burnt', kind: 'food', w: 1, h: 3, kg: 0.6, cooked: 'meal:bannock', keep: 24, eat: { food: 0.2, lift: 0.02 }, model: 'doughstick', tint: 0x2c2019, identity: 'Black outside, raw in the middle', draw: stick('#2c2019') });
defineItem({ id: 'tips', name: 'Spruce tips', short: 'Tips', kind: 'forage', w: 1, h: 1, kg: 0.05, stack: 4, price: 0, eat: { food: 0.02, lift: 0.02, cook: true }, model: 'bag', tint: 0x8fbf4a, identity: 'New growth, soft and sour', draw: art((c) => { c.strokeStyle = '#6f9f36'; c.lineWidth = 4; for (let i = 0; i < 9; i++) { const y = 82 - i * 7; c.beginPath(); c.moveTo(50, y); c.lineTo(50 - 26 + i * 2, y - 14); c.moveTo(50, y); c.lineTo(50 + 26 - i * 2, y - 14); c.stroke(); } c.beginPath(); c.moveTo(50, 90); c.lineTo(50, 14); c.stroke(); }) });
defineItem({ id: 'chaga', name: 'Chaga', short: 'Chaga', kind: 'forage', w: 1, h: 1, kg: 0.15, stack: 4, price: 0, eat: { food: 0, lift: 0, cook: true }, model: 'stone', identity: 'Black crust, rust-orange inside', draw: art((c) => { c.fillStyle = '#2a211c'; c.beginPath(); c.moveTo(18, 66); c.lineTo(26, 34); c.lineTo(50, 20); c.lineTo(78, 36); c.lineTo(84, 66); c.lineTo(52, 82); c.closePath(); c.fill(); c.stroke(); c.fillStyle = '#b5662a'; c.beginPath(); c.moveTo(36, 62); c.lineTo(54, 44); c.lineTo(72, 60); c.lineTo(52, 72); c.fill(); }) });
defineItem({ id: 'hot:sprucetea', name: 'Spruce-tip tea', short: 'Tea', kind: 'food', w: 1, h: 1, kg: 0.3, cooked: 'tips', keep: 6, eat: { food: 0.02, lift: 0.28, hot: true, warm: 0.2 }, model: 'cup', tint: 0xb9b04a, identity: 'Tastes like the woods smell', draw: cup('#b9b04a') });
defineItem({ id: 'hot:chagatea', name: 'Chaga tea', short: 'Tea', kind: 'food', w: 1, h: 1, kg: 0.3, cooked: 'chaga', keep: 6, eat: { food: 0.02, lift: 0.34, hot: true, warm: 0.25 }, model: 'cup', tint: 0x4a2414, identity: 'Dark as coffee, and kinder', draw: cup('#4a2414') });
defineItem({ id: 'jam', name: 'Camp jam', short: 'Jam', kind: 'food', w: 1, h: 1, kg: 0.35, cooked: 'berries', keep: 24 * 20, servings: 4, serving: 'a spoonful', eat: { food: 0.09, lift: 0.12 }, model: 'cup', tint: 0x5c1f45, identity: 'Boiled down in the pot', draw: jar('#5c1f45') });

// --- the figures in the sky: the stars of stars.js, joined up -----------------------------------------------------------------
const FIGURES = {
  'the Big Dipper': 'Dubhe Merak Phecda Megrez Dubhe|Megrez Alioth Mizar Alkaid', 'the Little Dipper': 'Polaris Yildun Epsilon_UMi Zeta_UMi Kochab Pherkad Eta_UMi Zeta_UMi', Cassiopeia: 'Caph Schedar Gamma_Cas Ruchbah Segin',
  'Cygnus, the Swan': 'Deneb Sadr Albireo|Gienah_Cyg Sadr Delta_Cyg', 'Aquila, the Eagle': 'Tarazed Altair Alshain', 'Boötes, the Herdsman': 'Muphrid Arcturus Izar', 'Leo, the Lion': 'Algieba Regulus Denebola Zosma Algieba', 'Scorpius': 'Dschubba Antares Shaula',
  'the Great Square of Pegasus': 'Markab Scheat Alpheratz Algenib Markab Enif', Andromeda: 'Alpheratz Mirach Almach', 'the Pleiades': 'Atlas Alcyone Merope Electra Taygeta Maia Alcyone', 'Taurus, the Bull': 'Alcyone Aldebaran Elnath', 'Auriga, the Charioteer': 'Capella Menkalinan Elnath Hassaleh Capella',
  'Orion, the Hunter': 'Betelgeuse Bellatrix Mintaka Alnilam Alnitak Betelgeuse|Mintaka Rigel Saiph Alnitak', 'Gemini, the Twins': 'Castor Pollux Alhena', 'Canis Major, the Great Dog': 'Mirzam Sirius Wezen Adhara|Wezen Aludra', 'the Summer Triangle': 'Vega Deneb Altair Vega', 'Draco, the Dragon': 'Thuban Aldhibah Rastaban Eltanin', 'Corvus, the Crow': 'Gienah_Crv Zubeneschamali', 'Lyra, the Lyre': 'Vega Sulafat',
};
const FISH = [['walleye', 38, 58], ['pike', 50, 82], ['perch', 18, 28], ['burbot', 40, 62]];
const { sin, cos, min, max, hypot, floor, abs } = Math, r2 = (v) => Math.round(v * 100) / 100, V = (x, y, z) => new THREE.Vector3(x, y, z);
const CSS = `
#deck { position: fixed; z-index: 6; left: 50%; bottom: 34px; translate: -50% 0; width: min(660px, 94vw); box-sizing: border-box; padding: 14px 20px 16px; background: var(--paper); border: 2px solid var(--edge); border-radius: 3px; box-shadow: 0 18px 50px rgba(0,0,0,.42); color: var(--ink); font: 15px/1.35 var(--sans); }
#deck .top { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; } #deck .pts { font-weight: 700; } #deck .say { min-height: 1.4em; font-style: italic; }
#deck .peg { position: relative; height: 16px; margin: 6px 0 8px; border-radius: 8px; background: #a9794a; box-shadow: inset 0 0 0 1.5px rgba(47,40,32,.6); } #deck .peg i { position: absolute; width: 7px; height: 7px; margin-left: -3px; border-radius: 50%; background: #e9e2cf; box-shadow: 0 0 0 1.5px #2f2820; transition: left .4s; } #deck .peg i.a { top: 1.5px; background: #c23b2e; } #deck .peg i.b { bottom: 1.5px; background: #2f5f8a; }
#deck .row { display: flex; gap: 7px; align-items: flex-end; min-height: 70px; margin-top: 6px; } #deck .row .gap { flex: 1; }
#deck .c { appearance: none; width: 48px; height: 68px; padding: 4px 0 0 6px; text-align: left; background: #fdf9ee; border: 1.5px solid #6b5a42; border-radius: 6px; color: #26221c; font: 700 19px/1 Georgia, serif; box-shadow: 0 2px 4px rgba(40,24,8,.25); transition: translate .12s; } #deck .c.red { color: #b3322a; } #deck .c.back { background: repeating-linear-gradient(45deg, #8a3a30 0 5px, #a04a3c 5px 10px); } #deck .c.small { width: 40px; height: 56px; font-size: 16px; margin-left: -14px; } #deck .c.small:first-child { margin-left: 0; }
#deck button.c:not(:disabled) { cursor: pointer; } #deck button.c:not(:disabled):hover { translate: 0 -5px; } #deck .c.on { translate: 0 -12px; } #deck .c:disabled { opacity: .55; }
#deck .go { appearance: none; padding: 7px 14px; border: 1.5px solid var(--ink); border-radius: 3px; background: var(--ink); color: var(--paper); font: 700 13px/1.2 var(--sans); cursor: pointer; } #deck .go:disabled { opacity: .35; } #deck .go.quiet { background: none; color: var(--ink); }
#starname { position: fixed; z-index: 3; translate: -50% 0; pointer-events: none; color: #dfe6f2; font: italic 17px/1.2 var(--sans); letter-spacing: .03em; text-shadow: 0 1px 3px rgba(0,0,0,.8); opacity: 0; transition: opacity .9s; } #starname.on { opacity: .9; }
body.shell-open #deck, body.shell-open #starname { display: none; }`;

const AUR_F = `varying vec2 vUv; uniform float uT, uA;
float n1(float x) { return sin(x) * 0.5 + sin(x * 2.3 + 1.7) * 0.3 + sin(x * 4.1 + 0.6) * 0.2; }
void main() { float x = vUv.x * 9.0, y = vUv.y, f = 0.16 + 0.07 * n1(x * 0.9 + uT * 0.05) + 0.03 * n1(x * 3.0 - uT * 0.08), b = 0.5 + 0.5 * n1(x * 1.3 - uT * 0.06), r = 0.72 + 0.28 * n1(x * 7.0 + uT * 0.12 + 2.0 * n1(x + uT * 0.03));
  float low = smoothstep(f - 0.03, f + 0.05, y), up = exp(-max(0.0, y - f) * (3.6 + 2.2 * n1(x * 0.7 + 3.0))), a = low * up * b * r * uA * smoothstep(0.0, 0.16, vUv.x) * (1.0 - smoothstep(0.84, 1.0, vUv.x)) * (1.0 - smoothstep(0.8, 1.0, y));
  gl_FragColor = vec4(mix(vec3(0.10, 0.62, 0.30), vec3(0.36, 0.16, 0.5), smoothstep(0.1, 0.65, y - f)) * a * 0.55, 1.0); }`;

export class Pastimes {
  constructor(d) {
    Object.assign(this, d); // scene world tiles player inventory input canoe audio hud day pointer coop camera chase stars fauna ripples loons critters throwing chores trip
    this.theirs = new Map(); this.meshes = new Map(); this.friends = new Map(); this.lookT = 0; this.scanT = 0; this.spots = []; this.answers = []; this.call = 0; this.harpT = 0; this.dive = 0; this.name = ''; this.lineA = 0; this.t = 0;
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st); this.label = document.createElement('div'); this.label.id = 'starname'; document.body.appendChild(this.label);
    const was = this.throwing.onUse; this.throwing.onUse = () => { if (!this.use() && was) was(); };
    this.pointer.register((ray, near) => this.targets(near));
    const M = this.fauna.materials.solid, s = new Shape(), t = new Shape(), bk = [col(0x231b17), col(0xa85a28)];
    { const rows = [[-0.085, 0.02], [-0.06, 0.045], [-0.025, 0.066], [0.015, 0.06], [0.05, 0.05], [0.08, 0.022]]; s.tube(rows.map(([y, r], i) => [V3(0.012 + 0.006 * (i % 2), y, 0.008 * ((i * 2) % 3 - 1)), r, r * 0.9]), V3(0, 0, 1), 11, (th, q) => [q.x > 0.045 && q.y < -0.01 && q.z > 0 ? bk[1] : bk[0]], { capStart: true, capEnd: true }); }
    for (let i = 0; i < 9; i++) { const a = (i - 4) * 0.26, l = 0.3 - 0.02 * abs(i - 4), e = V3(cos(a) * l, 0.03 + 0.012 * (i % 3), sin(a) * l); t.tube([[V3(0, 0, 0), 0.006, 0.006], [e.clone().multiplyScalar(0.7), 0.006, 0.006], [e, 0.03, 0.02], [e.clone().multiplyScalar(1.22), 0.012, 0.01]], V3(0, 1, 0), 6, (th, q, k) => [col(k > 0.5 ? 0xa9d45a : 0x5d4a34)], { tipEnd: e.clone().multiplyScalar(1.3) }); }
    this.parts = { chaga: new Parts(this.scene, s.build({ reach: 0.1 }), M, 24, { shadow: true, name: 'chaga' }), tips: new Parts(this.scene, t.build({ reach: 0.1 }), M, 40, { shadow: true, name: 'spruce tips' }) };
    this.sky();
    const c = this.coop; if (c) {
      c.on('past', (m) => { if (!Array.isArray(m.l)) return; this.theirs.set(m.from, m.l.filter((q) => q && ['ax', 'az', 'bx', 'bz'].every((k) => Number.isFinite(q[k]))).slice(0, 12).map((q) => ({ ...q, id: `${m.from}:${q.id}`, by: m.from }))); });
      c.on('call', (m) => { if (Array.isArray(m.p) && m.p.every(Number.isFinite)) this.sound(m.k, { x: m.p[0], y: m.p[1], z: m.p[2] }, m.s); });
      c.on('deck', (m) => this.heard(m));
      if (c.onPeers) c.onPeers((what, p) => { if (what === 'leave' && p) { this.theirs.delete(p.id); this.friends.delete(p.id); if (this.game && (this.game.with === p.id || this.game.host === p.id)) this.left(); } else this.told = null; });
    }
  }
  get mine() { const T = this.trip && this.trip.state; if (!T) return (this.spare = this.spare || { l: [], taken: {} }); return T.pastimes && Array.isArray(T.pastimes.l) ? T.pastimes : (T.pastimes = { l: [], taken: {} }); }
  get now() { return this.chores ? this.chores.now : this.day.doy * 24 + this.day.hours; }
  get date() { return this.day.year * 400 + this.day.doy; }
  all() { return [...this.mine.l, ...[...this.theirs.values()].flat()]; }
  bare() { return this.inventory && this.inventory.attached && !this.inventory.hands.some(Boolean); }
  say(w, s = 3) { this.hud.note(w, s); }
  spend(st) { const inv = this.inventory, e = inv.take(st.c.id, st.e.uid, 1); if (e && !st.c.grid.length && st.c.item === 'inhand') { const i = inv.containers.indexOf(st.c); if (i >= 0) inv.containers.splice(i, 1); } inv.emit('containers'); return e; }
  give(id, data = null) { const inv = this.inventory, p = this.player; if (inv.toHandNew(id, { data }).ok) return; const r = inv.place(id, 1, { data, quiet: true }); if (r && r.ok) return; inv.put(inv.addContainer('pile', 'ground', { ...(inv.downSpot() || { x: p.x, z: p.z }), y: p.groundAt(p.x, p.z), heading: p.heading, left: true }, { quiet: true }), id, { data }); inv.emit('containers'); }
  work(id, label, doing, seconds, done, key = 'Mouse0', o = {}) { const p = this.player; hold.begin({ key, keys: [key, 'Mouse0'], id, label, phases: [{ name: label, doing, seconds }], at: 0, near: { x: p.x, z: p.z, r: 1.5 }, ...o, onDone: done }); return true; }
  fire() { const k = this.inventory.fireNear(4), F = k && k.chores.fires; return k && F && F.isLit(k.key) && k.site.layout ? { ...k.site.layout.fire, key: k.key } : null; }

  // --- the left mouse on what is in the hand (throw.js use) -----------------------------------------------------------------
  use() {
    const T = this.throwing, h = (id) => T.inHands((q) => q === id); let st;
    if ((st = h('hammock'))) return this.hang(st);
    if ((st = h('nightline'))) return this.setLine(st);
    if ((st = h('cards'))) { this.lay(); return true; }
    if ((st = h('stick:sharp'))) { const f = this.fire(), mix = f && this.inventory.reachable().map((c) => ({ c, e: c.grid && c.grid.find((e) => e.id === 'meal:bannock') })).find((q) => q.e); if (!mix) return false; return this.work('dough', 'Dough on the stick', 'Winding the dough on', 2, () => { this.inventory.take(mix.c.id, mix.e.uid, 1); this.spend(st); this.give('stick:dough', { bake: 0 }); }); }
    return !!h('stick:dough');
  }
  // two trees a hammock apart with you between them, or near enough to it
  pair(p = this.player) {
    const l = this.tiles.treesNear(p.x, p.z, 4.6).filter((t) => !t.shape && !t.box && !t.log && !t.stump && t.r > 0.06 && t.r < 0.7); let best = null, bs = 1e9;
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { const a = l[i], b = l[j], d = hypot(a.x - b.x, a.z - b.z); if (d < 2.7 || d > 5.8) continue; const m = hypot((a.x + b.x) / 2 - p.x, (a.z + b.z) / 2 - p.z) + abs(d - 3.8) * 0.4; if (m >= bs || m > 2.8) continue; const cx = (a.x + b.x) / 2, cz = (a.z + b.z) / 2; if (l.some((t) => t !== a && t !== b && hypot(t.x - cx, t.z - cz) < 0.8 + t.r)) continue; bs = m; best = [a, b]; }
    return best;
  }
  hang(st) {
    const q = this.pair(); if (!q) { this.say('It wants two trees a few steps apart.'); return true; }
    return this.work('hammock', 'Hammock hung', 'Tying the ropes', 3, () => { this.spend(st); const [a, b] = q; this.put({ k: 'hammock', ax: a.x, az: a.z, ar: a.r, bx: b.x, bz: b.z, br: b.r }); });
  }
  setLine(st) {
    const p = this.player, w = this.world; let g = null; try { g = w.deeperDir(p.x, p.z); } catch { g = null; } const s = w.shoreAt(p.x, p.z); if (!g || s > 3.5) { this.say('It wants the water’s edge.'); return true; }
    let k = 5; while (k < 16 && w.shoreAt(p.x + g.x * k, p.z + g.z * k) > -5) k += 0.5; const n = max(0, s - 0.4);
    return this.work('nightline', 'Night line set', 'Baiting the hook', 2.6, () => { this.spend(st); this.put({ k: 'line', ax: p.x + g.x * n, az: p.z + g.z * n, bx: p.x + g.x * k, bz: p.z + g.z * k, at: this.now, seed: floor(Math.random() * 1e6) }); this.fauna.splash(p.x + g.x * k, p.z + g.z * k, 0.25, 4); });
  }
  put(q) { this.mine.l.push({ id: `${floor(q.ax * 10)}:${floor(q.az * 10)}`, ...q }); this.told = null; }
  // what a line has: a better chance for every hour of dark it has been down, one fish at most
  onLine(q) { let dark = 0; const n = min(48, floor(this.now - q.at)), h0 = this.day.hours; for (let i = 1; i <= n; i++) { const h = (h0 - i + 48) % 24; if (h >= 20.5 || h < 5.5) dark++; } if (hash(q.seed, 1) > min(0.85, dark * 0.12)) return null; const F = this.fishing && this.fishing.species, l = FISH.filter(([id]) => !F || F[id]), [id, a, b] = l[floor(hash(q.seed, 2) * l.length)], cm = Math.round(a + (b - a) * hash(q.seed, 3)); return { id: `fish:${id}`, data: { species: id, length: cm, weight: r2(0.0000105 * cm ** 3) } }; }
  lift(q) { const f = q.k === 'line' ? this.onLine(q) : null, l = this.mine.l, i = l.indexOf(q); if (i < 0) return; l.splice(i, 1); this.told = null; if (f) { this.give(f.id, f.data); const n = (itemDef(f.id) || {}).name || 'fish'; this.fauna.splash(q.ax, q.az, 0.4, 6); this.say(`A ${n.toLowerCase()}, ${f.data.length} cm.`); } else if (q.k === 'line') this.say('Nothing on it.'); this.give(q.k === 'line' ? 'nightline' : 'hammock'); }

  // --- what can be pointed at -------------------------------------------------------------------------------------------------
  targets(near) {
    const out = [], p = this.player; if (p.mode !== 'walk') return out;
    const add = (x, y, z, r, reach, t) => { if (near.flat(x, z) > reach) return; const h = near.sphere(x, y, z, r); if (h) out.push({ dist: h.t, miss: h.miss, target: { box: { x, y, z, hx: r, hy: r, hz: r }, ...t } }); };
    for (const q of this.all()) {
      const own = !q.by;
      if (q.k === 'hammock') { const g = this.geo(q); add(g.x, g.y, g.z, 0.7, 2.6, { kind: 'seat', ref: `ham:${q.id}`, label: 'the hammock', e: { verb: 'Lie in it', run: () => this.lie(q) }, ...(own ? { q: { verb: 'Take it down', held: true, run: (o) => this.work('unhang', 'Hammock down', 'Untying the ropes', 1.6, () => this.lift(q), (o && o.key) || 'KeyQ') } } : {}) }); }
      else if (own) add(q.ax, this.tiles.groundAt(q.ax, q.az) + 0.3, q.az, 0.35, 2.8, { kind: 'item', ref: `line:${q.id}`, label: 'the night line', e: { verb: 'Pull it in', held: true, run: (o) => this.work('pull', 'Line in', 'Pulling in the line', 2.4, () => this.lift(q), (o && o.key) || 'KeyE') } });
    }
    for (const q of this.spots) add(q.x, q.y, q.z, 0.28, 2.4, q.k === 'tips' ? { kind: 'item', ref: `tips:${q.key}`, label: 'spruce tips', e: { verb: 'Pick', run: () => this.pick(q) } } : { kind: 'item', ref: `chaga:${q.key}`, label: 'chaga', e: this.throwing.blade() ? { verb: 'Cut it off', held: true, run: (o) => this.work('chaga', 'Chaga', 'Cutting it off the birch', 2.4, () => this.pick(q), (o && o.key) || 'KeyE') } : { verb: 'Cut it off', why: 'No blade with you', next: 'A knife, a hatchet or a saw does it', run: () => {} } });
    for (const [id, f] of this.friends) if (!this.game && f.open) add(f.x, f.y + 0.1, f.z, 0.35, 3.4, { kind: 'item', ref: `deck:${id}`, label: `${f.name}’s cards`, e: { verb: 'Sit in', run: () => this.sitIn(id) } });
    return out;
  }
  pick(q) { this.mine.taken[q.key] = this.date; this.spots = this.spots.filter((s) => s !== q); this.scanT = 0; this.fauna.emit('step', q.x, q.y, q.z, 0.4); this.give(q.k); }
  // the trunks near you that carry something: a third of the spruces in early summer, a birch in five all year
  scan() {
    const p = this.player, w = this.world, T = this.tiles, R = 16, out = [], doy = this.day.doy, soft = doy > 134 && doy < 188, taken = this.mine.taken; const [tx, ty] = w.tileOf(p.x, p.z), e = T.tiles.get(T.key(tx, ty)); if (!e || e.state !== 'ready' || !e.veg) { this.spots = out; return; }
    for (const m of e.veg) {
      const sp = m.userData.sp, l = m.userData.lod; if ((sp !== 1 && sp !== 3) || (sp === 1 && !soft) || !l || abs(p.x - l.cx) > (l.half || 320) + R || abs(p.z - l.cz) > (l.half || 320) + R) continue; const M = m.instanceMatrix.array, n = l.total || m.count;
      for (let i = 0; i < n && out.length < 24; i++) {
        const x = M[i * 16 + 12] + e.ox, z = M[i * 16 + 14] + e.oz; if (hypot(x - p.x, z - p.z) > R) continue; const a = floor(x * 10), b = floor(z * 10), k = sp === 1 ? 'tips' : 'chaga', key = `${a}:${b}`; if (hash(a, b, 7) > (k === 'tips' ? 0.33 : 0.2) || this.date - (taken[key] || -999) < (k === 'tips' ? 6 : 200)) continue;
        const t = T.treesNear(x, z, 0.4).find((q) => !q.shape && !q.box && !q.log); if (!t || t.r < 0.05) continue; const s = hash(a, b, 8) * 6.283, r = t.r + (k === 'tips' ? 0.02 : 0); out.push({ k, key, s, x: t.x + cos(s) * r, z: t.z - sin(s) * r, y: T.groundAt(t.x, t.z) + (k === 'tips' ? 1.15 : 1.3) + 0.35 * hash(a, b, 9) });
      }
    }
    this.spots = out;
  }

  // --- the hammock -------------------------------------------------------------------------------------------------------------
  geo(q) { const T = this.tiles, x = (q.ax + q.bx) / 2, z = (q.az + q.bz) / 2, L = hypot(q.bx - q.ax, q.bz - q.az), g = max(T.groundAt(x, z), (T.groundAt(q.ax, q.az) + T.groundAt(q.bx, q.bz)) / 2); return { x, z, L, y: g + 0.52, g, top: g + 1.35, h: headingOf(q.bx - q.ax, q.bz - q.az) }; }
  lie(q) { const g = this.geo(q), p = this.player, sd = (p.x - g.x) * sin(g.h) + (p.z - g.z) * cos(g.h) > 0 ? 1 : -1; p.sitAt({ kind: 'hammock', id: q.id, heading: g.h, seat: { x: g.x - cos(g.h) * 0.25, y: g.y + 0.06, z: g.z + sin(g.h) * 0.25 }, stand: { x: g.x + sin(g.h) * 0.75 * sd, z: g.z + cos(g.h) * 0.75 * sd } }); }
  make(q) {
    const s = new Shape(), g = new THREE.Group();
    if (q.k === 'hammock') {
      const G = this.geo(q), L = G.L - (q.ar || 0.1) - (q.br || 0.1), n = 18, m = 10, B = min(2.5, L - 0.5) / 2, C = [0xb8503a, 0xe8d9b4, 0x2f5f6a, 0xe8d9b4], dip = G.top - G.y, idx = [], yOf = (x) => G.y + dip * (abs(x) / (L / 2)) ** 1.7 - G.g;
      for (let i = 0; i <= n; i++) { const x = -B + 2 * B * i / n, w = 0.09 + 0.36 * Math.sqrt(max(0, 1 - (x / B) ** 4)), row = []; for (let j = 0; j <= m; j++) { const u = (j / m) * 2 - 1; row.push(s.vert(V3(x, yOf(x) + 0.26 * u * u * (w / 0.45), u * w), col(C[floor((j / (m + 1)) * 8) % 4]))); } idx.push(row); }
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const [a, b, c, d] = [idx[i][j], idx[i + 1][j], idx[i + 1][j + 1], idx[i][j + 1]]; s.tri(a, c, b); s.tri(a, d, c); }
      const under = new Shape(); under.p = s.p.map((v, i) => (i % 3 === 1 ? v - 0.012 : v)); under.c = s.c.slice(); under.q = s.q.slice(); const k = s.count; for (let i = 0; i < s.i.length; i += 3) under.i.push(s.i[i], s.i[i + 2], s.i[i + 1]); s.p.push(...under.p); s.c.push(...under.c); s.q.push(...under.q); s.i.push(...under.i.map((v) => v + k));
      for (const e of [-1, 1]) s.tube([[V3(e * B, yOf(B), 0), 0.05, 0.02], [V3(e * (B + (L / 2 - B) * 0.4), yOf(B + (L / 2 - B) * 0.4), 0), 0.014, 0.014], [V3(e * L / 2, dip + G.y - G.g, 0), 0.012, 0.012]], V3(0, 0, 1), 6, () => [col(0xcdbb8c)], { capEnd: true });
      for (const [e, r] of [[-1, q.ar || 0.1], [1, q.br || 0.1]]) { const c = V3(e * (L / 2 + r) + ((q.br || 0.1) - (q.ar || 0.1)) * 0, dip + G.y - G.g, 0), ring = []; for (let i = 0; i <= 12; i++) { const a = (i / 12) * 6.283; ring.push([c.clone().add(V3(cos(a) * (r + 0.012), 0, sin(a) * (r + 0.012))), 0.014, 0.014]); } s.tube(ring, V3(0, 1, 0), 5, () => [col(0xcdbb8c)], {}); }
      const mid = ((q.ar || 0.1) - (q.br || 0.1)) / 2; g.position.set(G.x + cos(G.h) * mid, G.g, G.z - sin(G.h) * mid); g.rotation.y = G.h;
    } else {
      const y0 = this.tiles.groundAt(q.ax, q.az), lv = this.world.levelAt(q.bx, q.bz, 3), dx = q.bx - q.ax, dz = q.bz - q.az, line = []; s.tube([[V3(0, -0.1, 0), 0.018, 0.018], [V3(0.02, 0.5, 0), 0.015, 0.015]], V3(1, 0, 0), 7, () => [col(0x8a7256)], { capEnd: true });
      for (let i = 0; i <= 14; i++) { const k = i / 14; line.push([V3(dx * k, 0.42 + (lv + 0.02 - y0 - 0.42) * k - 0.35 * sin(Math.PI * k) * (1 - k), dz * k), 0.0035, 0.0035]); } s.tube(line, V3(0, 1, 0), 4, () => [col(0xd8cba6)], {});
      const f = new Shape(); f.tube([[V3(0, -0.05, 0), 0.02, 0.02], [V3(0, -0.02, 0), 0.055, 0.055], [V3(0, 0.02, 0), 0.055, 0.055], [V3(0, 0.055, 0), 0.02, 0.02]], V3(1, 0, 0), 10, (th, p) => [col(p.y > 0.0 ? 0xc23b2e : 0xf2ece0)], { capStart: true, capEnd: true }); const b = new THREE.Mesh(f.build({ reach: 0.05 }), this.fauna.materials.solid); b.position.set(dx, lv - y0, dz); b.name = 'float'; g.add(b); g.position.set(q.ax, y0, q.az);
    }
    const mesh = new THREE.Mesh(s.build({ reach: 0.2 }), this.fauna.materials.solid); mesh.castShadow = mesh.receiveShadow = true; g.add(mesh); g.name = `pastime ${q.k}`; this.scene.add(g); return g;
  }

  // the least speed (m/s) at which a leap from here goes over what is in front and into water a dive deep; 0 where none does
  clearLeap(p, ft) {
    const w = this.world, lv = w.levelAt(p.x, p.z, 3), c = cos(p.heading), s = -sin(p.heading); if (ft.y - lv < 0.25 || w.shoreAt(p.x + c * 3, p.z + s * 3) > 0) return 0;
    const near = this.tiles.treesNear(p.x + c * 2, p.z + s * 2, 5), top = (x, z) => p.supportAt(x, z, lv + 9, near);
    for (const v of [p.speed * (p.boost || 1), 2.4, 3, 3.6, 4.2]) { let y = ft.y, vy = ft.vy, d = 0, ok = true; while (ok && y > lv - 0.2 && d < 9) { vy -= 9.81 * 0.04; y += vy * 0.04; d += v * 0.04; if (d > 0.35 && top(p.x + c * d, p.z + s * d) > y - 0.05) ok = false; } if (ok && y <= lv - 0.2 && max(top(p.x + c * d, p.z + s * d), top(p.x + c * (d + 1), p.z + s * (d + 1))) < lv - 0.9) return max(v, 0.1); }
    return 0;
  }

  // --- the frame: before the pose, after it, and once the camera stands ------------------------------------------------------------
  before(dt, shell) {
    const p = this.player, inp = this.input, st = this.canoe.state; this.t += dt; if (this.game) { inp.paused = true; if (shell || p.mode !== 'walk') this.away(); }
    // off a rock, head first: moving, and only where a leap carries clear of the rock into deep water; the legs give it that much
    const ft = p.foot, w = this.world, over = p.mode === 'walk' && ft && ft.air && !p.act;
    if (!over) this.up = false; else if (!this.up) { this.up = true; this.leap = p.speed > 0.15 ? this.clearLeap(p, ft) : 0; }
    if (over && this.leap) { p.speed = max(p.speed, this.leap / (p.boost || 1)); if (ft.vy < 2.2) this.dive = min(1, this.dive + dt * 2.6); this.high = ft.peak - w.levelAt(p.x, p.z, 3); this.airT = this.t; }
    else if (this.high && p.mode === 'walk' && this.t - this.airT < 0.8 && ft && ft.y < w.levelAt(p.x, p.z, 3)) { /* under, a moment before the swim begins: still the dive */ }
    else if (p.mode === 'swim' && this.dive > 0) { // in: the splash, and the glide
      if (this.high) { const k = min(2.2, 0.6 + this.high * 0.5); this.fauna.splash(p.x, p.z, 0.8 * k, 16); this.fauna.ring(p.x, p.z, 0.4, 3 * k, 3); this.fauna.emit('splash', p.x, p.level, p.z, 0.8 * k); this.dives = (this.dives || 0) + 1; this.glide = 1.1; this.high = 0; }
      this.dive = max(0, this.dive - dt * 1.4);
    } else { this.dive = max(0, this.dive - dt * 5); this.high = 0; }
    if (this.glide > 0) { this.glide -= dt; if (p.mode === 'swim') p.speed = max(p.speed, 2.6 * this.glide); else this.glide = 0; }
    const T = this.throwing, can = T.can(shell);
    // over the coals
    const d = can && T.inHands((id) => id === 'stick:dough'), f = d && this.fire(); this.baking = false;
    if (f && inp.down.has('Mouse0') && hypot(f.x - p.x, f.z - p.z) < 3) { const D = d.e.data || (d.e.data = {}); D.bake = (D.bake || 0) + dt / 16; this.baking = true; if (D.bake >= 1.6) { this.bakeDone(d, 'stick:burnt'); this.say('Black. It was golden a moment ago.'); } } else if (d && (d.e.data || {}).bake > 0.75) this.bakeDone(d, d.e.data.bake < 1.3 ? 'stick:bannock' : 'stick:burnt');
    if (this.baking) st.arms = { kind: 'throw', t: 0.32 + 0.03 * sin(this.t * 1.3), hand: 0, w: 1 };
    // cupped hands
    const look = this.pitch(), free = can && !this.game && this.bare() && p.mode !== 'swim' && this.chase.locked && !(this.pointer.target && this.pointer.target.e);
    if (free && inp.down.has('Mouse0')) { this.call += dt; if (this.call > 0.22) st.arms = { kind: 'harp', t: performance.now() / 1000, hand: 0, w: 1 }; if (this.call > 0.3 && !this.called) { this.called = true; this.callOut(look > 0.22 ? 'owl' : 'loon'); } if (this.call > 2.6 && this.called === true && this.fauna.light.night > 0.5) { this.called = 2; this.callOut('wolf'); } } else { this.call = 0; this.called = false; }
    if (st.arms && st.arms.kind === 'harp' && !free) this.harpT += dt; else if (this.harpT > 0) { if (this.harpT > 2.5 && this.fauna.light.day < 0.75) this.expect(hash(floor(this.t), 3) < 0.5 ? 'owl' : 'loon'); this.harpT = 0; }
  }
  bakeDone(d, id) { this.spend(d); this.give(id); }
  pitch() { const e = this.camera.matrixWorld.elements; return Math.asin(max(-1, min(1, -e[9]))); }
  // lying back, or going in: the whole figure turned about its hips after the pose
  posed() {
    const p = this.player, S = p.seat, rig = this.canoe.rig, lie = S && S.kind === 'hammock' && S.phase !== 'walk' ? S.k * 0.92 : 0; let a = 0, hy = 0.9; if (lie > 0) { a = lie; hy = S.y - rig.position.y + 0.1; this.sway = 0.05 * sin(this.t * 1.5); } else if (this.dive > 0.01) { a = -(p.mode === 'swim' ? 0.7 : 2.15) * smooth(0, 1, this.dive); hy = p.mode === 'swim' ? 0.1 : 0.95; } else { if (this.tilted) { rig.rotation.set(0, rig.rotation.y, 0); this.tilted = false; } return; }
    this.tilted = true; const h = rig.rotation.y; rig.rotation.set(lie > 0 ? this.sway * S.k : 0, h, a); rig.position.y += hy * (1 - cos(a)) - (lie > 0 || p.mode !== 'swim' ? 0 : 0.75 * smooth(0, 0.8, this.dive)); rig.position.x += cos(h) * hy * sin(a); rig.position.z -= sin(h) * hy * sin(a); rig.updateMatrixWorld(true);
  }
  update(dt, shell) {
    const p = this.player; if ((this.scanT -= dt) <= 0) { this.scanT = 1.5; this.scan(); }
    const P = this.parts; for (const k in P) P[k].begin(); for (const q of this.spots) P[q.k].push(frameMatrix(_M, q.x, q.y, q.z, q.s, 0, 0)); for (const k in P) P[k].end();
    const live = new Set(); for (const q of this.all()) { if (hypot(q.ax - p.x, q.az - p.z) > (q.k === 'line' ? 45 : 90) || !this.world.isReady(q.ax, q.az)) continue; live.add(q.id); let m = this.meshes.get(q.id); if (!m) this.meshes.set(q.id, (m = this.make(q))); const f = m.getObjectByName('float'); if (f) { const on = !q.by && this.onLine(q); f.position.y = this.world.levelAt(q.bx, q.bz, 3) - m.position.y + 0.01 * sin(this.t * 1.7) - (on ? 0.05 * max(0, sin(this.t * 2.3)) * (sin(this.t * 0.7) > 0.2 ? 1 : 0) : 0); } }
    for (const [id, m] of this.meshes) if (!live.has(id)) { this.scene.remove(m); m.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); this.meshes.delete(id); }
    this.heavens(dt, shell); const t = this.t; this.answers = this.answers.filter((a) => { if (t < a.t) return true; a.f(); return false; });
    if (this.game && this.game.G) this.other(dt);
    const c = this.coop; if (c && c.live) { const now = JSON.stringify(this.mine.l.map((q) => [q.id])) + (c.remotes ? c.remotes.size : 0); if (now !== this.told) { this.told = now; c.send({ t: 'past', l: this.mine.l.slice(0, 12).map((q) => ({ id: q.id, k: q.k, ax: r2(q.ax), az: r2(q.az), ar: r2(q.ar || 0), bx: r2(q.bx), bz: r2(q.bz), br: r2(q.br || 0) })) }); } }
  }

  // a friend who sits where a hammock hangs lies back in it on this screen too (after actors.js has posed them)
  friendsLie() {
    this.lying = 0; const R = this.coop && this.coop.remotes; if (!R || !R.size) return; const hams = this.all().filter((q) => q.k === 'hammock'); if (!hams.length) return;
    for (const r of R.values()) { const who = r.person, g = who && who.bind && who.bind.kind === 'foot' && who.bind.root, a = r.anim; if (!g || !a || !Number.isFinite(a.sit)) continue; const q = hams.find((h) => hypot((h.ax + h.bx) / 2 - g.position.x, (h.az + h.bz) / 2 - g.position.z) < 0.9); if (!q) continue; if (g.rotation.z) { this.lying++; continue; } const k = 0.92, hy = a.sit - g.position.y + 0.1, h = g.rotation.y; g.rotation.set(0.05 * sin(this.t * 1.5), h, k); g.position.y += hy * (1 - cos(k)); g.position.x += cos(h) * hy * sin(k); g.position.z -= sin(h) * hy * sin(k); g.updateMatrixWorld(true); this.lying++; }
  }

  // --- calls, and who answers ------------------------------------------------------------------------------------------------------
  callOut(k) { const p = this.player, at = { x: p.x, y: p.groundAt(p.x, p.z) + 1.6, z: p.z }; this.sound(k, at, 0.5); if (this.coop && this.coop.live) this.coop.send({ t: 'call', k, s: 0.5, p: [r2(at.x), r2(at.y), r2(at.z)] }); this.expect(k); this.calls = (this.calls || 0) + 1; }
  sound(k, at, s = 1) { const A = this.audio; if (!A || !A.ctx) return; if (k === 'loon') A.loon('wail', at, s); else if (k === 'owl' || k === 'wolf') A.emit(k, { ...at, size: s }); }
  expect(k) {
    const L = this.fauna.light, dark = max(L.night, L.dusk * 0.8, L.dawn * 0.8), p = this.player, C = this.critters, r = Math.random(), tell = (at) => { this.sound(k, at, 1); this.heardBack = (this.heardBack || 0) + 1; if (this.coop && this.coop.live) this.coop.send({ t: 'call', k, s: 1, p: [r2(at.x), r2(at.y), r2(at.z)] }); };
    if (k === 'wolf') { if (r < 0.5) this.answers.push({ t: this.t + 3 + 3 * r, f: () => { C.sky.howl = pack(C, r * 12, 1100); } }); return; }
    if (k === 'owl') { if (r > 0.25 + 0.7 * dark) return; const o = C.list.filter((q) => q.kind === 'owl').sort((a, b) => hypot(a.x - p.x, a.z - p.z) - hypot(b.x - p.x, b.z - p.z))[0], a = r * 40; this.answers.push({ t: this.t + 3 + 3 * r, f: () => tell(o && C.list.includes(o) ? { x: o.x, y: o.y, z: o.z } : { x: p.x + cos(a) * 130, y: p.groundAt(p.x, p.z) + 12, z: p.z + sin(a) * 130 }) }); return; }
    if (r > 0.45 + 0.5 * dark || this.fauna.frozen || this.day.doy < 105 || this.day.doy > 300) return; const w = this.world; let at = null; for (let i = 0; i < 24 && !at; i++) { const a = r * 30 + i * 1.1, d = 120 + i * 14, x = p.x + cos(a) * d, z = p.z + sin(a) * d; if (w.isReady(x, z) && w.shoreAt(x, z) < -15) at = { x, z, y: w.levelAt(x, z, 3) + 0.3 }; }
    if (at) this.answers.push({ t: this.t + 2.5 + 3 * r, f: () => tell(at) });
  }

  // --- the sky ------------------------------------------------------------------------------------------------------------------------
  sky() {
    const at = new Map(BRIGHT_STARS.map(([n, ra, dec]) => { const a = (ra / 12) * Math.PI, d = (dec * Math.PI) / 180; return [n, V(cos(d) * cos(a), cos(d) * sin(a), sin(d))]; }));
    this.figures = Object.entries(FIGURES).map(([name, s]) => { const seg = [], mid = V(0, 0, 0), seen = new Set(); for (const run of s.split('|')) { const l = run.split(' ').map((n) => n.replace(/_/g, ' ')).filter((n) => at.has(n)); for (let i = 0; i < l.length; i++) { if (!seen.has(l[i])) { seen.add(l[i]); mid.add(at.get(l[i])); } if (i) seg.push(at.get(l[i - 1]), at.get(l[i])); } } mid.normalize(); return { name, seg, mid, wide: max(...seg.map((v) => v.angleTo(mid))) }; }).filter((f) => f.seg.length);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 40), 3)); this.lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x9db4d8, transparent: true, opacity: 0, depthWrite: false, fog: false })); this.lines.frustumCulled = false; this.lines.renderOrder = -8; this.lines.visible = false; this.lines.name = 'constellation'; if (this.stars) this.stars.add(this.lines);
  }
  lights() { const d = this.day.doy, q = min(abs(d - 266), abs(d - 80)), k = 0.13 + 0.15 * max(0, 1 - q / 60); return /* oftenest round the equinoxes */ hash(this.day.year, d + (this.day.hours < 12 ? 0 : 1), 41) < k; }
  heavens(dt, shell) {
    const S = this.stars, clear = S ? S.material.uniforms.uOpacity.value : 0, cam = this.camera, e = cam.matrixWorld.elements, f = _f.set(-e[8], -e[9], -e[10]), turn = this.fwd ? f.distanceTo(this.fwd) / max(dt, 1e-3) : 9; (this.fwd = this.fwd || V(0, 0, 0)).copy(f);
    this.lookT = !shell && !this.game && clear > 0.35 && f.y > 0.24 && turn < 0.03 ? this.lookT + dt : 0; let best = null;
    if (this.lookT > 1.1) { let bs = 0.36; for (const q of this.figures) { _g.copy(q.mid).applyQuaternion(S.quaternion); if (_g.y < 0.08) continue; const a = _g.angleTo(f), s = a / (1 + q.wide); if (a < max(0.16, q.wide) + 0.1 && s < bs) { bs = s; best = q; } } }
    if (best && best !== this.fig && this.lineA < 0.02) { this.fig = best; const A = this.lines.geometry.attributes.position; best.seg.forEach((v, i) => { const o = best.seg[i ^ 1]; _g.copy(v).lerp(o, min(0.18, 0.012 / v.distanceTo(o))).multiplyScalar(6300); A.setXYZ(i, _g.x, _g.y, _g.z); }); A.needsUpdate = true; this.lines.geometry.setDrawRange(0, best.seg.length); }
    const on = best && best === this.fig; this.lineA += ((on ? 1 : 0) - this.lineA) * min(1, dt * (on ? 1.3 : 3)); if (!on && this.lineA < 0.015) this.lineA = 0; if (this.lines) { this.lines.visible = this.lineA > 0; this.lines.material.opacity = 0.5 * this.lineA * clear; }
    if (on) { _g.copy(best.mid).applyQuaternion(S.quaternion).multiplyScalar(5000).add(cam.position).project(cam); this.label.style.left = `${((_g.x + 1) / 2 * innerWidth).toFixed(0)}px`; this.label.style.top = `${((1 - _g.y) / 2 * innerHeight + 14).toFixed(0)}px`; if (this.name !== best.name) { this.name = best.name; this.label.textContent = best.name[0].toUpperCase() + best.name.slice(1); } } this.label.classList.toggle('on', !!on);
    const want = !shell && this.lights() ? smooth(0.55, 0.95, this.fauna.light.night) * clear : 0; this.aur = (this.aur || 0) + (want - (this.aur || 0)) * min(1, dt * 0.4); if (this.aur < 0.004 && !this.curtain) return;
    if (!this.curtain) { const g = new THREE.CylinderGeometry(5600, 5600, 3900, 72, 1, true, Math.PI - 1.25, 2.5); g.translate(0, 2100, 0); this.curtain = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: AUR_F, uniforms: { uT: { value: 0 }, uA: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false })); this.curtain.frustumCulled = false; this.curtain.renderOrder = -8; this.curtain.name = 'northern lights'; this.scene.add(this.curtain); }
    this.curtain.visible = this.aur > 0.004; this.curtain.position.set(cam.position.x, 0, cam.position.z); const u = this.curtain.material.uniforms; u.uT.value = (Date.now() / 1000) % 9000; u.uA.value = this.aur * (0.75 + 0.25 * sin(this.t * 0.11));
  }

  // --- cards ----------------------------------------------------------------------------------------------------------------------------
  lay() { if (this.game) return; const me = 'You', G = CRIB.deal(CRIB.newGame([me, 'The other hand'])); this.game = { G, me: 0, with: null, picked: [], wait: 1 }; this.open(); const p = this.player; this.tell({ k: 'lay', x: r2(p.x + cos(p.heading) * 0.7), y: r2(p.groundAt(p.x, p.z)), z: r2(p.z - sin(p.heading) * 0.7) }); }
  tell(m, to) { const c = this.coop; if (c && c.live) c.send({ t: 'deck', ...m, ...(to ? { to } : {}) }); }
  who(id) { const r = this.coop && this.coop.remotes.get(id); return (r && r.name) || 'A friend'; }
  sitIn(id) { this.game = { host: id, picked: [], v: null }; this.open(); this.tell({ k: 'join' }, id); }
  heard(m) {
    const c = this.coop, g = this.game; if (m.to && m.to !== c.id) return;
    if (m.k === 'lay' && [m.x, m.y, m.z].every(Number.isFinite)) this.friends.set(m.from, { open: true, name: this.who(m.from), x: m.x, y: m.y, z: m.z });
    else if (m.k === 'up') { this.friends.delete(m.from); if (g && (g.host === m.from || g.with === m.from)) this.left(); }
    else if (m.k === 'full') { const f = this.friends.get(m.from); if (f) f.open = false; } else if (m.k === 'join' && g && g.G && !g.with) { g.with = m.from; g.G = CRIB.deal(CRIB.newGame(['You', this.who(m.from)])); g.picked = []; this.say(`${this.who(m.from)} sat in.`); this.tell({ k: 'full' }); this.share(); } else if (m.k === 'act' && g && g.G && g.with === m.from) { if (CRIB.act(g.G, 1, m.a)) this.share(); } else if (m.k === 'view' && g && g.host === m.from && m.v && Array.isArray(m.v.hand)) { const n = g.v && g.v.n; g.v = m.v; if (n !== m.v.n) g.picked = []; this.draw(); }
  }
  left() { const g = this.game; if (g && g.G) { g.with = null; g.G = CRIB.deal(CRIB.newGame(['You', 'The other hand'])); g.picked = []; this.draw(); } else this.away(); }
  share() { const g = this.game; if (g.with) { const v = CRIB.view(g.G, 1), me = (this.coop && this.coop.name) || 'Your friend'; v.names = [me, 'You']; v.say = v.say.replace(g.G.names[1], '\u0001').replace('You:', `${me}:`).replace('\u0001', 'You'); this.tell({ k: 'view', v }, g.with); } this.draw(); }
  do(a) { const g = this.game; g.picked = []; if (g.G) { if (CRIB.act(g.G, 0, a)) { g.wait = 0.9; this.share(); } } else this.tell({ k: 'act', a }, g.host); }
  other(dt) { const g = this.game; if (g.with || (g.wait -= dt) > 0) return; g.wait = 0.9; const a = CRIB.think(g.G, 1); if (a && CRIB.act(g.G, 1, a)) this.draw(); }
  open() { if (!this.box) { this.box = document.createElement('div'); this.box.id = 'deck'; document.body.appendChild(this.box); this.box.addEventListener('click', (ev) => { const b = ev.target.closest('[data-do]'); if (b && !b.disabled) this.click(b.dataset.do, +b.dataset.c); }); window.addEventListener('keydown', (ev) => { if (this.game && ev.code === 'Escape') { ev.preventDefault(); ev.stopImmediatePropagation(); this.away(); } }, true); } this.box.hidden = false; this.input.paused = true; this.draw(); }
  away() { if (!this.game) return; this.tell({ k: 'up' }); this.game = null; if (this.box) this.box.hidden = true; this.input.paused = false; }
  click(what, c) { const g = this.game, v = g && (g.G ? CRIB.view(g.G, 0) : g.v); if (what === 'away') { this.away(); return; } if (!v) return; if (what === 'on') this.do({ do: 'on' }); else if (what === 'give' && g.picked.length === 2) this.do({ do: 'crib', cards: g.picked.slice() }); else if (what === 'card') { if (v.phase === 'crib') { g.picked = g.picked.includes(c) ? g.picked.filter((q) => q !== c) : [...g.picked, c].slice(-2); this.draw(); } else if (v.phase === 'play' && v.turn === v.me) this.do({ do: 'play', card: c }); } }
  draw() {
    const g = this.game; if (!g || !this.box) return; const v = g.G ? CRIB.view(g.G, 0) : g.v, esc = (s) => String(s).replace(/[<&>"]/g, (q) => `&#${q.charCodeAt(0)};`); if (!v) { this.box.innerHTML = '<p>Sitting down…</p>'; return; }
    const o = 1 - v.me, card = (c, o2 = '') => `<${/data-do/.test(o2) ? 'button' : 'span'} class="c ${CRIB.suit(c) === 1 || CRIB.suit(c) === 2 ? 'red' : ''} ${/small/.test(o2) ? 'small' : ''} ${g.picked.includes(c) ? 'on' : ''}" ${o2.replace('small', '')}>${CRIB.name(c)}</${/data-do/.test(o2) ? 'button' : 'span'}>`, my = v.turn === v.me, pct = (n) => `${(2 + 96 * n / 61).toFixed(1)}%`, crib = v.phase === 'crib';
    const say = v.won !== undefined && v.phase === 'over' ? (v.won === v.me ? 'You pegged out.' : `${v.names[o]} pegged out.`) : crib ? (v.kept ? 'Waiting on the other two…' : `Two for ${v.dealer === v.me ? 'your' : 'their'} crib`) : v.phase === 'play' ? `${v.say}${my ? ' · your card' : ''}` : '';
    const mid = v.show ? `<div><div class="row" style="min-height:0;align-items:center">${card(v.starter, 'small')}<span style="margin-left:10px">turned up</span></div>${v.show.map((s) => `<div class="row" style="min-height:58px">${s.cards.map((c) => card(c, 'small')).join('')}<span style="margin-left:10px"><b>${esc(v.names[s.who])}${s.crib ? ', the crib' : ''}: ${s.n}</b><br>${s.parts.map(([w, n]) => `${w} ${n}`).join(', ') || 'nothing in it'}</span></div>`).join('')}</div>` : crib ? '' : `<div class="row">${card(v.starter)}<span style="width:16px"></span>${v.run.map((c) => card(c, 'small')).join('')}<span class="gap"></span><b style="font-size:26px">${v.count}</b></div>`;
    this.box.innerHTML = `<div class="top"><span class="pts" style="color:#c23b2e">${esc(v.names[v.me])} ${v.scores[v.me]}</span><span class="say">${esc(say)}</span><span class="pts" style="color:#2f5f8a">${esc(v.names[o])} ${v.scores[o]}</span></div><div class="peg"><i class="a" style="left:${pct(v.scores[v.me])}"></i><i class="b" style="left:${pct(v.scores[o])}"></i></div>${mid}<div class="row">${v.show ? '' : v.hand.map((c) => card(c, `data-do="card" data-c="${c}" ${(crib && v.kept) || (!crib && (!my || v.count + CRIB.worth(c) > 31)) ? 'disabled' : ''}`)).join('')}<span class="gap"></span>${crib && !v.kept ? `<button class="go" data-do="give" ${g.picked.length === 2 ? '' : 'disabled'}>To the crib</button>` : ''}${v.show || v.phase === 'over' ? `<button class="go" data-do="on" ${v.ready[v.me] ? 'disabled' : ''}>${v.phase === 'over' ? 'Again' : 'Deal'}</button>` : ''}<button class="go quiet" data-do="away">Put them away</button></div>`;
  }
  stats() { return { mine: this.mine.l.map((q) => q.k), theirs: [...this.theirs.values()].flat().map((q) => q.k), spots: this.spots.map((q) => q.k), dives: this.dives || 0, calls: this.calls || 0, answered: this.heardBack || 0, name: this.name, lineA: r2(this.lineA), aurora: r2(this.aur || 0), meshes: this.meshes.size, cards: this.game ? (this.game.G ? this.game.G.phase : this.game.v && this.game.v.phase) : null }; }
}
const _M = new THREE.Matrix4(), _f = V(0, 0, 0), _g = V(0, 0, 0);
