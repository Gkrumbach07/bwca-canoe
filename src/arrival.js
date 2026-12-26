// Arriving at a lake (the owner, 2026-12-26: "each lake an arrival", from the Unity game). The first time the canoe floats
// on a named water in a season, its card comes up on paper: its shape on the map, its name, its size and depth, who swims
// in it, the camps and the ways out, and one odd line about it. Back on a water already paddled it is only the name, small.
//   new Arrival(el, { world, onName(kicker, name) }); at(id, kicker) → true when the card has it; hide(); update()
import { drawRegion, lakeBox, burnWords, FT } from './map-render.js';
import { explored } from './explored.js';
import { publicPortages } from './sheets.js';
import { teaWord } from './water.js';
import { eventsAt, BURNS } from './burns.js';
import { pmaAt } from './pma.js';
import { fishSilhouette } from './hud.js';
import { HS } from './scale.js'; // the small map

const FISH = { walleye: 'walleye', pike: 'pike', smallmouth: 'smallmouth', laketrout: 'lake trout', perch: 'perch', crappie: 'crappie' };
const ACRE = 4046.86, HOLD = 7.5, WAIT = 2.5; // s: the card up; the most it waits for its map
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export class Arrival {
  constructor(el, opts) { Object.assign(this, opts); this.el = el; this.shown = new Set(); this.last = ''; this.job = null; this.until = 0; }
  // every polygon of the same name near it (a lake cut by a bridge or an arm is one lake)
  pieces(id) {
    const w = this.world, L = w.lakes[id - 1], ids = new Set([id]);
    for (const q of w.lakes) if (q && q.name === L.name && Math.hypot(q.cx - L.cx, q.cz - L.cz) < 25000 * HS) ids.add(q.id);
    return ids;
  }
  // was any of it paddled before now? (explored inks a lake the frame you float on it: that ink is this arrival's own)
  before(ids) {
    const fresh = new Set(explored.lakeLog.map(([, k]) => k));
    for (const k of ids) if (this.shown.has(k) || (explored.hasLake(k) && !fresh.has(k))) return true;
    return false;
  }
  at(id, kicker, quiet = false) {
    const w = this.world, L = w.lakes[id - 1]; if (!L || !L.name) return;
    if (L.name === this.last) { this.shown.add(id); return; }
    this.last = L.name;
    const ids = this.pieces(id), again = this.before(ids);
    for (const k of ids) this.shown.add(k);
    if (quiet) return;
    if (again) { this.hide(); this.onName('', L.name); return; }
    this.fill(L, ids, kicker);
  }
  odd(L, acres, depth, rec) {
    const out = [{ rec: null, w: 0 }, { rec: null, w: 0 }], b = BURNS.ready && eventsAt(L.cx, L.cz, out) > 0 && out[0].rec && out[0].w > 0.2 ? out[0].rec : null;
    const p = pmaAt(L.cx, L.cz), tea = teaWord(L.cdom), feet = Math.round(depth / FT);
    if (p) return `In the ${p.name}: no trails kept, no camps marked.`;
    if (b) return `${burnWords(b)[0].toUpperCase()}${burnWords(b).slice(1)} went over this shore.`;
    if (rec && rec.rice !== undefined) return 'Wild rice stands in its shallows.';
    if (feet >= 100) return `${feet} feet down at the deepest.`;
    if (L.secchi >= 4.5) return `Clear: a white plate shows ${Math.round(L.secchi / FT)} feet down.`;
    if (L.flow === 'landlocked') return 'No stream in, no stream out.';
    if (L.flow === 'headwater') return 'The water starts here: a stream out, none in.';
    if (acres > 2000) return 'Big water. Mind the wind.';
    if (tea) return { clear: 'Clear water.', 'light tea': 'Water the colour of light tea.', 'tea-brown': 'Tea-brown water.', 'dark bog water': 'Dark bog water.' }[tea] || '';
    return '';
  }
  fill(L, ids, kicker) {
    const w = this.world, f = w.facts, cell = w.realCell || w.cell;
    let cells = 0; for (const k of ids) cells += w.lakes[k - 1].cells;
    const acres = (cells * cell * cell) / ACRE, depth = f ? f.depthOf(L.id) : L.maxDepth || 0, rec = f ? f.factsOf(L.id) : null, river = L.river || L.creek;
    const a = acres >= 100 ? Math.round(acres / 10) * 10 : Math.max(1, Math.round(acres));
    const size = river ? (L.creek && !/river/i.test(L.name) ? 'A creek' : 'A river') : `${a.toLocaleString('en-US')} ${a === 1 ? 'acre' : 'acres'}`;
    const camps = w.campsites.filter((c) => !c.past && ids.has(c.lake)).length;
    const outs = publicPortages(w).filter(({ p }) => p.launch && p.launch.some((l) => ids.has(l.lake)) && !p.launch.every((l) => ids.has(l.lake))).length;
    const fish = f ? f.fishList(L.id).slice(0, 4) : [], odd = this.odd(L, acres, depth, rec);
    const facts = [`${size}${depth ? ` · ${Math.round(depth / FT)} ft deep` : ''}`, [camps ? count(camps, 'campsite', 'campsites') : 'no campsites', outs ? count(outs, 'portage', 'portages') : ''].filter(Boolean).join(' · ')];
    this.el.innerHTML = `<canvas width="336" height="336" aria-hidden="true"></canvas><div class="body"><div class="sc kicker">${esc(kicker)}</div><div class="name">${esc(L.name)}</div>
      <div class="facts">${facts.map((s) => `<div>${esc(s)}</div>`).join('')}</div>
      ${fish.length ? `<div class="fish">${fish.map((s) => `<span><svg viewBox="0 0 110 56" aria-hidden="true">${fishSilhouette(s)}</svg>${FISH[s] || s}</span>`).join('')}</div>` : ''}
      ${odd ? `<div class="odd">${esc(odd)}</div>` : ''}</div>`;
    const R = Math.sqrt((cells * w.cell * w.cell) / Math.PI);
    this.job = { L, ids, R, t0: performance.now(), next: 0 };
    this.el.classList.remove('show'); this.until = 0;
  }
  hide() { this.job = null; this.until = 0; this.el.classList.remove('show'); }
  // per frame: the map is drawn a tile at a time, so no frame waits for it; then the card comes up
  update(held) {
    const now = performance.now(), j = this.job;
    if (this.until && now > this.until) { this.until = 0; this.el.classList.remove('show'); }
    if (!j || now < j.next) return;
    j.next = now + 90;
    const w = this.world, { L, R } = j, r = L.river ? null : lakeBox(w, j.ids, L.cx, L.cz, Math.min(30000 * HS, R * 4 + 600 * HS));
    const b = (r && r.box) || { x0: L.cx - R, z0: L.cz - R, x1: L.cx + R, z1: L.cz + R }, cv = this.el.querySelector('canvas');
    const d = drawRegion(cv, w, { ...b, margin: 0.16 }, { names: false, roads: false, docks: false, boundary: false, pmas: false, build: 1, k: 0.75, ink: explored.world ? explored.lakes : null, inkV: explored.lakeV, // (the lake you are on inked, as on your map)
     
      markers: w.campsites.filter((c) => !c.past && j.ids.has(c.lake)).map((c) => ({ x: (c.fire || c).x, z: (c.fire || c).z, kind: 'dot', color: '#c0392b', r: 3.2 })) });
    const ready = d.ready && (!r || r.ready), late = now - j.t0 > WAIT * 1000;
    if (held) return;
    if ((ready || late) && !this.until) { this.until = now + HOLD * 1000; this.el.classList.add('show'); }
    if (ready || now - j.t0 > 8000) this.job = null;
  }
}
