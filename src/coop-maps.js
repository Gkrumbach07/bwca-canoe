// Co-op, shared maps and waypoints (2026-12-25, the owner: "people should be able to share maps and make waypoints that
// are shared and in game it points to where to go"). Nothing here shows unless coop.live.
//
//   maps       the map sheets every friend in the room owns show on everybody's map (sheets.js lent) while you are
//              together: yours stay yours (the map table still sells a lent one), and theirs go when they leave.
//   waypoints  on the map (M), a click drops the pin as ever; its note has "Mark for everyone". Each player keeps up to
//              MAX of them (the oldest goes); anybody may rub one out: a click on it, "Rub out the mark". On every
//              friend's map in its maker's shirt colour, and in the game a small flag on the screen over the place, or an
//              arrow at the edge of the view when it is off it, with the miles. Within NEAR metres it steps aside.
//
//   maps  { t: 'maps', s: [sheet ids owned], w: [{ id, x, z }] }   whole, on a change and to a newcomer
//   mapx  { t: 'mapx', to, id }                                    asks a mark's maker to rub it out
import { sheets } from './sheets.js';
import { lookOf } from './coop.js';
import { fmtKm } from './hud.js';
import { Vector3 } from 'three';

const MAX = 3, NEAR = 30, HIT = 16; // marks each; m: there; px on the map: the same mark
const hex = (c) => `#${(c >>> 0).toString(16).padStart(6, '0')}`;
const clean = (w) => (Array.isArray(w) ? w : []).filter((q) => q && typeof q.id === 'string' && Number.isFinite(q.x) && Number.isFinite(q.z)).slice(0, MAX).map((q) => ({ id: q.id.slice(0, 24), x: q.x, z: q.z }));
const _v = new Vector3();

export class CoopMaps {
  constructor(coop, { camera, hud, world, journal } = {}) {
    Object.assign(this, { coop, camera, hud, world, journal });
    this.mine = []; this.friends = new Map(); // peer id -> { s, w }
    this.sent = ''; this.n = 1; this.tags = new Map();
    coop.on('maps', (m) => { if (m.from == null || m.from === coop.id) return; this.friends.set(m.from, { s: (Array.isArray(m.s) ? m.s : []).map(String), w: clean(m.w) }); this.lend(); });
    coop.on('mapx', (m) => { this.mine = this.mine.filter((w) => w.id !== m.id); });
    coop.onPeers((what, peer) => {
      if (what === 'welcome' || what === 'join') this.sent = '';
      if (what === 'leave' && peer) this.friends.delete(peer.id);
      if (what === 'gone') { this.friends.clear(); this.mine = []; }
      if (what === 'welcome') { const keep = new Set(coop.peers().map((p) => p.id)); for (const id of [...this.friends.keys()]) if (!keep.has(id)) this.friends.delete(id); }
      this.lend();
    });
    coop.tick(() => this.publish());
    (hud.mapMarks || (hud.mapMarks = [])).push((ctx, v) => this.draw(ctx, v));
    const go = hud.el.pinGo;
    if (go) {
      const b = this.button = document.createElement('button'); b.type = 'button'; b.className = 'stamp'; b.id = 'pin-mark'; b.hidden = true;
      go.parentNode.insertBefore(b, go.nextSibling);
      b.addEventListener('click', () => { const p = hud.pin; if (p) this.toggle(p.x, p.z); hud.clearPin(); });
      const propose = hud.propose.bind(hud);
      hud.propose = (x, z, ...a) => { propose(x, z, ...a); b.hidden = !coop.live; b.textContent = this.at(x, z) ? 'Rub out the mark' : 'Mark for everyone'; if (hud.pin) hud.placeConfirm(); };
    }
    this.el = document.createElement('div'); this.el.id = 'coop-ways'; this.el.hidden = true; document.body.appendChild(this.el);
  }
  lend() { sheets.lend([...this.friends.values()].flatMap((f) => f.s)); }
  publish() {
    const m = { s: sheets.profile ? sheets.mySheets().map((s) => s.id) : [], w: this.mine }, sig = JSON.stringify(m);
    if (sig !== this.sent && this.coop.send({ t: 'maps', ...m })) this.sent = sig;
  }
  colour(id) { let look = null; if (id === this.coop.id) look = { s: this.coop.visitor.shirt, k: this.coop.visitor.seed }; else { const r = this.coop.remotes.get(id); look = r && r.lookRaw; } try { return hex(lookOf(look).shirt); } catch { return '#2f6fa8'; } }
  // every mark in the room: { id, x, z, by, name, colour }
  all() {
    if (!this.coop.live) return [];
    const out = this.mine.map((w) => ({ ...w, by: this.coop.id, name: 'You', colour: this.colour(this.coop.id) }));
    for (const [id, f] of this.friends) { const r = this.coop.remotes.get(id); if (r) for (const w of f.w) out.push({ ...w, by: id, name: r.name, colour: this.colour(id) }); }
    return out;
  }
  // the mark under a point of the map, at the map's own scale
  at(x, z) {
    const h = this.hud, box = h.canvas.getBoundingClientRect(), r = HIT * (h.view.span / Math.max(1, box.width));
    let best = null, bd = r;
    for (const w of this.all()) { const d = Math.hypot(w.x - x, w.z - z); if (d <= bd) { bd = d; best = w; } }
    return best;
  }
  toggle(x, z) {
    if (!this.coop.live) return;
    const w = this.at(x, z);
    if (w && w.by !== this.coop.id) this.coop.send({ t: 'mapx', to: w.by, id: w.id });
    else if (w) this.mine = this.mine.filter((q) => q.id !== w.id);
    else this.mine = [...this.mine, { id: `${this.coop.id}-${Date.now().toString(36)}-${this.n++}`, x: Math.round(x), z: Math.round(z) }].slice(-MAX);
    this.publish();
  }
  // --- on the map --------------------------------------------------------------------------------------------------
  draw(ctx, { toPx, inView, k }) {
    this.drawn = [];
    for (const w of this.all()) {
      if (!inView(w.x, w.z)) continue;
      const [a, b] = toPx(w.x, w.z);
      ctx.save(); ctx.translate(a, b); ctx.scale(k, k);
      ctx.strokeStyle = '#3b2a1a'; ctx.lineWidth = 1.8; ctx.lineJoin = 'round'; ctx.fillStyle = w.colour;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -22); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -22); ctx.lineTo(14, -17); ctx.lineTo(0, -12); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, 2.2, 0, 6.2832); ctx.fillStyle = '#3b2a1a'; ctx.fill();
      ctx.restore();
      this.drawn.push(w.id);
    }
  }
  // --- in the game, after the camera has moved ---------------------------------------------------------------------
  update(shell) {
    const p = this.coop.g.player, list = shell || !p || p.teleporting || (this.journal && this.journal.open) || this.hud.mode === 'sheet' ? [] : this.all();
    this.el.hidden = !list.length;
    const W = window.innerWidth, H = window.innerHeight, seen = new Set(), cam = this.camera;
    for (const w of list) {
      const d = Math.hypot(w.x - p.x, w.z - p.z); if (d < NEAR) continue;
      seen.add(w.id);
      let t = this.tags.get(w.id);
      if (!t) {
        const e = document.createElement('div'); e.className = 'way'; e.innerHTML = '<i></i><b></b><span></span>'; this.el.appendChild(e);
        t = { e, arrow: e.firstChild, name: e.children[1], far: e.children[2] }; this.tags.set(w.id, t);
        e.style.setProperty('--c', w.colour); t.name.textContent = w.by === this.coop.id ? 'Your mark' : w.name;
      }
      const words = `${fmtKm(d / 1000)} mi`; if (t.words !== words) t.far.textContent = t.words = words;
      // the place as far off as the camera draws it, level with the eye, so a mark miles away still stands on the horizon
      const cx = cam.position.x, cz = cam.position.z, dc = Math.max(1, Math.hypot(w.x - cx, w.z - cz)), r = Math.min(dc, 500);
      _v.set(cx + (w.x - cx) / dc * r, cam.position.y, cz + (w.z - cz) / dc * r).applyMatrix4(cam.matrixWorldInverse);
      const behind = _v.z > -0.01, sx = _v.x; _v.applyMatrix4(cam.projectionMatrix);
      let x = (_v.x * 0.5 + 0.5) * W, y = (0.5 - _v.y * 0.5) * H;
      const M = 70, off = behind || x < M || x > W - M;
      if (off) { x = sx < 0 ? M : W - M; y = H * 0.45; } else y = Math.max(110, Math.min(H * 0.7, y - 46));
      const cls = off ? (sx < 0 ? 'way left' : 'way right') : 'way'; if (t.cls !== cls) t.e.className = t.cls = cls;
      t.e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
    }
    for (const [id, t] of this.tags) if (!seen.has(id)) { t.e.remove(); this.tags.delete(id); }
  }
  stats() { return { mine: this.mine, all: this.all(), lent: [...sheets.lent], tags: [...this.tags.values()].map((t) => ({ cls: t.cls, words: t.e.textContent })), hidden: this.el.hidden, drawn: this.drawn }; }
}
