// The field notes (2026-12-26, the hunt stream): a side of the book with a pencil drawing of every animal, bird and track
// you have come to look at, made the first time, with a line of what it did and where. Nothing counts them, nothing says
// one is missing, and nothing pops up when one goes in: it is there when you open the book.
import * as THREE from 'three';
import { save } from './save.js';
import { KINDS, whole } from './critters.js';
import { NAMES, trackArt } from './sign.js';

const NS = 'fieldbook', EACH = 8, MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const FAR = { deer: 55, moose: 130, fox: 40, heron: 60, loon: 90, beaver: 60, eagle: 90, raven: 60, gull: 60, duck: 45, bear: 60, hare: 24, grouse: 20, jay: 16, turtle: 18, squirrel: 15, chipmunk: 11 }; // m it can be made out from
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), cap = (s) => s[0].toUpperCase() + s.slice(1);
const DOES = { flee: 'Running off', fly: 'Flew up and away', climb: 'Went up a tree', alert: 'Stood and watched me', walk: 'Walking, in no hurry', plop: 'Slid into the water', idle: 'Standing still' };
const ITS = { deer: { idle: 'Feeding, head down' }, heron: { idle: 'Standing in the shallows, fishing' }, turtle: { idle: 'Sunning on the shore' }, duck: { idle: 'On the water', walk: 'Paddling about' }, loon: { idle: 'Out on the lake, low in the water' }, beaver: { idle: 'Swimming, only its head out' }, moose: { idle: 'Standing at the edge of the water' }, eagle: { idle: 'Overhead' }, gull: { idle: 'Overhead' }, raven: { idle: 'Overhead, talking' }, squirrel: { idle: 'Sitting up, tail over its back' }, jay: { idle: 'Came close to see what I had' }, bear: { idle: 'Nosing about, bigger than I thought' } };
const dateOf = (y, doy) => { const d = new Date(Date.UTC(y, 0, doy)); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };
const partOf = (h) => (h < 5 ? 'in the night' : h < 8.5 ? 'early' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 21 ? 'evening' : 'at dusk');

// A pencil drawing from the animal's own shape: seen from the side, its outline, its darker parts hatched
const drawn = new Map();
function drawing(key) {
  if (drawn.has(key)) return drawn.get(key);
  const c = document.createElement('canvas'); c.width = 480; c.height = 300; const g = c.getContext('2d'), track = key.startsWith('track:'), kind = track ? key.slice(6) : key, ink = '#4a4038';
  let s = 7; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  if (track) { g.translate(240, 150); trackArt(g, kind, ink); drawn.set(key, c); return c; }
  const geo = whole(kind), P = geo.getAttribute('position'), C = geo.getAttribute('color'), I = geo.index ? geo.index.array : null, n = I ? I.length : P.count, at = (i) => (I ? I[i] : i); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < P.count; i++) { x0 = Math.min(x0, P.getX(i)); x1 = Math.max(x1, P.getX(i)); y0 = Math.min(y0, P.getZ(i)); y1 = Math.max(y1, P.getZ(i)); }
  const k = Math.min(410 / (x1 - x0), 225 / (y1 - y0)), X = (i) => 240 + (P.getX(i) - (x0 + x1) / 2) * k, Y = (i) => 150 - (P.getZ(i) - (y0 + y1) / 2) * k; // (it lies on its side: from above is from the side)
  const tris = []; for (let i = 0; i < n; i += 3) { const a = at(i), b = at(i + 1), d = at(i + 2); tris.push([X(a), Y(a), X(b), Y(b), X(d), Y(d), (P.getY(a) + P.getY(b) + P.getY(d)) / 3, C ? (C.getX(a) + C.getY(a) + C.getZ(a)) / 3 : 0.3]); } tris.sort((a, b) => a[6] - b[6]);
  const path = (t) => { g.beginPath(); g.moveTo(t[0], t[1]); g.lineTo(t[2], t[3]); g.lineTo(t[4], t[5]); g.closePath(); };
  // the outline: the whole shape a little fat in pencil, then the paper laid back inside it
  g.lineJoin = 'round'; for (const [dx, w] of [[0, 5], [1.3, 4]]) { g.save(); g.translate(dx, -dx); g.globalAlpha = dx ? 0.45 : 1; g.strokeStyle = g.fillStyle = ink; g.lineWidth = w; for (const t of tris) { path(t); g.stroke(); g.fill(); } g.restore(); }
  g.fillStyle = g.strokeStyle = '#efe5cf'; g.lineWidth = 0.8; for (const t of tris) { path(t); g.fill(); g.stroke(); }
  // the tone, hatched: a layer of slanted strokes kept where the coat is dark, another where it is darker
  const tone = document.createElement('canvas'); tone.width = 480; tone.height = 300; const q = tone.getContext('2d');
  for (const [lim, step, slope, al] of [[0.42, 7, 0.55, 0.42], [0.16, 6, -0.7, 0.4], [0.06, 4, 0.2, 0.5]]) {
    q.globalCompositeOperation = 'source-over'; q.clearRect(0, 0, 480, 300); q.fillStyle = '#000'; for (const t of tris) { q.globalCompositeOperation = t[7] < lim ? 'source-over' : 'destination-out'; q.beginPath(); q.moveTo(t[0], t[1]); q.lineTo(t[2], t[3]); q.lineTo(t[4], t[5]); q.closePath(); q.fill(); }
    q.globalCompositeOperation = 'source-in'; const L = document.createElement('canvas'); L.width = 480; L.height = 300; const l = L.getContext('2d'); l.strokeStyle = ink; for (let x = -320; x < 800; x += step) { l.lineWidth = 0.9 + r() * 0.8; l.beginPath(); l.moveTo(x + r() * 3, 0); l.lineTo(x + 300 * slope + r() * 3, 300); l.stroke(); } q.drawImage(L, 0, 0); g.globalAlpha = al; g.drawImage(tone, 0, 0); g.globalAlpha = 1;
  }
  g.strokeStyle = ink; g.globalAlpha = 0.35; g.lineWidth = 1.4; for (let i = 0; i < 7; i++) { const x = 90 + r() * 300, y = Math.min(288, 150 + ((y1 - y0) / 2) * k + 2 + r() * 8); g.beginPath(); g.moveTo(x, y); g.lineTo(x + 20 + r() * 40, y + (r() - 0.5) * 3); g.stroke(); } g.globalAlpha = 1; // the ground under it
  geo.dispose(); drawn.set(key, c); return c;
}

export class FieldBook {
  constructor({ camera, player, world, day, critters, sign, journal, pointer }) {
    Object.assign(this, { camera, player, world, day, critters, sign, journal, pointer }); this.t = 0; this.look = new Map(); this.page = 0; this.at = 0; this.load();
    if (journal && typeof journal.addSide === 'function') { const el = (this.el = document.createElement('div')); el.classList.add('fieldbook', 'pp-spread'); el.addEventListener('click', (e) => { const b = e.target.closest('[data-turn]'); if (b) { this.page += +b.dataset.turn; this.render(); } }); this.side = journal.addSide('field', { el, label: 'Field', visible: () => this.seen().length > 0, show: () => { this.page = Math.floor((this.seen().length - 1) / EACH); this.render(); }, hide: () => {}, update: () => {} }); }
  }
  load() { const d = save.read(NS, {}); this.d = d && typeof d === 'object' && d.seen ? d : { seen: {} }; }
  seen() { return Object.entries(this.d.seen).sort((a, b) => a[1].i - b[1].i); }
  where(x, z) { const w = this.world, p = this.player, n = (w.lakeName && w.lakeName(p.lakeId)) || String(p.placeName || '').replace(/^Campsite · /, '').replace(/ #\d+$/, ''); return n ? (w.shoreAt(x, z) < 0 ? `on ${n}` : `by ${n}`) : 'in the woods'; }
  note(key, what, x, z) { if (this.d.seen[key]) return false; const D = this.day; this.d.seen[key] = { i: Object.keys(this.d.seen).length, what, where: this.where(x, z), y: D.year, doy: D.doy, h: +D.hours.toFixed(1) }; save.write(NS, this.d); if (this.journal && this.journal.sideTabs) this.journal.sideTabs(); return true; }

  // something looked at for a moment: near enough to make out, toward the middle of the view, nothing solid between
  watch(key, x, y, z, far, dt, what) {
    if (this.d.seen[key]) return; const c = this.camera.position, d = this.dir, dx = x - c.x, dy = y - c.y, dz = z - c.z, r = Math.hypot(dx, dy, dz), p = this.player; let ok = Math.hypot(x - p.x, z - p.z) < far && (dx * d.x + dy * d.y + dz * d.z) / r > 0.9;
    if (ok) for (let k = 2; k < 8 && ok; k++) { const q = k / 8, h = c.y + dy * q; if (this.world.tiles.groundAt(c.x + dx * q, c.z + dz * q) > h + 0.1) ok = false; }
    const v = Math.max(0, (this.look.get(key) || 0) + (ok ? dt : -dt)); this.look.set(key, v); if (v > 0.7) { this.look.delete(key); this.note(key, what, x, z); }
  }
  update(dt, shell) {
    if (shell || (this.t -= dt) > 0) return; const d = 0.2 - this.t; this.t = 0.2; const p = this.player; if (!p || p.teleporting) return; this.dir = this.camera.getWorldDirection(this.dir || new THREE.Vector3());
    const say = (k, st) => (ITS[k] && ITS[k][st]) || DOES[st] || (ITS[k] && ITS[k].idle) || DOES.idle;
    for (const a of this.critters.list) this.watch(a.kind, a.x, a.y + a.d.r, a.z, FAR[a.kind] || 20, d, say(a.kind, a.state));
    for (const a of this.critters.old()) this.watch(a.kind, a.x, a.y, a.z, FAR[a.kind] || 40, d, say(a.kind, 'idle'));
    if (this.sign) for (const tr of this.sign.trails.values()) { if (tr.blood || this.d.seen[`track:${tr.kind}`]) continue; const m = tr.m.find((q) => q.v && q.tile < 4 || (q.v && q.tile === 6) ? Math.hypot(q.x - p.x, q.z - p.z) < 3.5 : false); if (m) this.watch(`track:${tr.kind}`, m.x, m.v[1], m.z, 4, d, `Tracks in the ${m.c[2] > 0.6 ? 'snow' : m.c[0] > 0.4 ? 'sand' : 'mud'}`); }
  }
  render() {
    const L = this.seen(), pages = Math.max(1, Math.ceil(L.length / EACH)), n = (this.page = Math.min(pages - 1, Math.max(0, this.page))), some = L.slice(n * EACH, n * EACH + EACH), half = (a) => a.map(([k, e]) => `<figure class="fb-one" data-key="${esc(k)}"><div class="fb-art"></div><figcaption><span class="pp-hand pen">${esc(cap(k.startsWith('track:') ? `${NAMES[k.slice(6)]} tracks` : (KINDS[k] || { name: NAMES[k] || k }).name))}</span><span class="pp-hand small">${esc(e.what)}, ${esc(e.where)}. ${esc(dateOf(e.y, e.doy))}, ${esc(partOf(e.h))}.</span></figcaption></figure>`).join('');
    this.el.innerHTML = `<div class="pp-page left ruled"><div class="fb-grid">${half(some.slice(0, 4))}</div>${n > 0 ? '<button type="button" class="fb-turn" data-turn="-1">‹ earlier</button>' : ''}</div><div class="pp-page right ruled"><div class="fb-grid">${half(some.slice(4))}</div>${n < pages - 1 ? '<button type="button" class="fb-turn r" data-turn="1">later ›</button>' : ''}</div>`;
    for (const f of this.el.querySelectorAll('.fb-one')) { try { const c = drawing(f.dataset.key), o = document.createElement('canvas'); o.width = c.width; o.height = c.height; o.getContext('2d').drawImage(c, 0, 0); f.firstChild.appendChild(o); } catch (e) { console.warn('fieldbook', f.dataset.key, e); } }
  }
  stats() { return { seen: this.seen().map(([k, e]) => `${k}: ${e.what}, ${e.where}`), warned: !!this.warned }; }
}
const css = document.createElement('style');
css.textContent = `.fieldbook .fb-grid{display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;gap:10px 22px;flex:1 1 auto;min-height:0}
.fieldbook .fb-one{margin:0;display:flex;flex-direction:column;min-width:0;min-height:0}.fieldbook .fb-art{flex:1 1 auto;min-height:0;display:grid;place-items:center}.fieldbook .fb-art canvas{max-width:100%;max-height:100%;object-fit:contain;mix-blend-mode:multiply}
.fieldbook figcaption{display:flex;flex-direction:column}.fieldbook figcaption .small{line-height:1.12;font-size:17px}.fieldbook .fb-turn{align-self:flex-start;border:0;background:none;padding:2px 4px;font:600 19px/1 var(--pencil-font);color:var(--pencil);cursor:pointer}.fieldbook .fb-turn.r{align-self:flex-end}`;
document.head.appendChild(css);
