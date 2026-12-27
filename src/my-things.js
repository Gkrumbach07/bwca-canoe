// Your things out in the world (2026-12-26, the owner: "it would be nice to see your items you dropped on the map. not
// things like wood but your items", and "if you try to go in your canoe and your paddle is missing. have a little arrow
// on screen point twords where it is").
//
//   the map     a small pack in ink wherever you left something (what lies together is one mark), its names beside it
//               close in. Not wood, not the ring's or the grate's, not what lies at your feet.
//   the paddle  Get in with no paddle: an arrow to the nearest one until it is in a hand or the canoe (packs.paddleSpot).
import { HS } from './scale.js';
import { itemDef } from './items.js';
import { fmtDist } from './units.js';
import { Ways } from './ways.js';

const TOGETHER = 15, FEET = 20, NEAR = 2.5; // m: one mark; not marked; the arrow steps aside
const NOT = new Set(['firefuel', 'grate', 'woodarms', 'crate', 'pockets']);
const wood = (id) => /^wood:|^firewood/.test(id) || (itemDef(id) || {}).kind === 'firewood';
const nameOf = (id) => (itemDef(id) || {}).name || 'a thing';

// what of yours lies out there: [{ x, z, names }]
export function leftOut(inv, p) {
  const out = [], add = (at, names) => {
    if (!at || !Number.isFinite(at.x) || !Number.isFinite(at.z) || !names.length || Math.hypot(at.x - p.x, at.z - p.z) < FEET) return;
    const g = out.find((q) => Math.hypot(q.x - at.x, q.z - at.z) < TOGETHER);
    if (g) g.names.push(...names); else out.push({ x: at.x, z: at.z, names: [...names] });
  };
  for (const c of inv.containers) {
    if ((c.where !== 'ground' && c.where !== 'hung') || NOT.has(c.item)) continue;
    const d = itemDef(c.item); if (d && d.fixed && c.item !== 'pile') continue;
    if (c.item === 'pile') add(c.at, c.grid.filter((e) => !wood(e.id)).map((e) => nameOf(e.id)));
    else add(c.at, [nameOf(c.item)]);
  }
  for (const l of inv.long) if (l.where === 'ground') add(l.at, [nameOf(l.id)]);
  return out;
}
export const thingWords = (names) => (names.length === 1 ? names[0] : names.length === 2 ? names.join(' and ') : `${names[0]} and ${names.length - 1} more`);

export class MyThings {
  constructor({ camera, hud, player, inventory, packs, journal }) {
    Object.assign(this, { hud, player, inv: inventory, packs, journal });
    this.ways = new Ways(camera, 'my-ways'); this.seek = false; this.drawn = [];
    packs.onNoPaddle = () => { this.seek = true; };
    (hud.mapMarks || (hud.mapMarks = [])).push((ctx, v) => this.draw(ctx, v));
  }
  draw(ctx, { toPx, inView, k, mPerPx, sheet }) {
    this.drawn = [];
    if (!this.inv.attached) return;
    for (const g of leftOut(this.inv, this.player)) {
      if (!inView(g.x, g.z)) continue;
      const [a, b] = toPx(g.x, g.z);
      ctx.save(); ctx.translate(a, b); ctx.scale(k, k);
      ctx.fillStyle = '#d9a441'; ctx.strokeStyle = '#3b2a1a'; ctx.lineWidth = 1.5; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(-5.5, 6); ctx.lineTo(-6, -2); ctx.quadraticCurveTo(-5.5, -7, 0, -7); ctx.quadraticCurveTo(5.5, -7, 6, -2); ctx.lineTo(5.5, 6); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-6, -1); ctx.lineTo(6, -1); ctx.moveTo(0, -1); ctx.lineTo(0, 2.5); ctx.stroke();
      if (sheet && mPerPx / HS < 40) {
        const t = thingWords(g.names);
        ctx.font = '600 14px Georgia, serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(243, 236, 221, .9)'; ctx.strokeText(t, 11, 0); ctx.fillStyle = '#3b2a1a'; ctx.fillText(t, 11, 0);
      }
      ctx.restore();
      this.drawn.push(thingWords(g.names));
    }
  }
  update(shell) {
    let list = [];
    const p = this.player;
    if (this.seek) {
      const s = this.packs.paddleSpot();
      if (!s) this.seek = false;
      else if (!(shell || p.teleporting || (this.journal && this.journal.open) || this.hud.mode === 'sheet')) {
        const d = Math.hypot(s.x - p.x, s.z - p.z);
        if (d > NEAR) list = [{ id: 'paddle', x: s.x, z: s.z, name: s.name, words: fmtDist(d), colour: '#d9a441' }];
      }
    }
    this.ways.draw(list);
  }
  stats() { return { seek: this.seek, drawn: this.drawn, arrow: [...this.ways.tags.values()].map((t) => ({ cls: t.cls, words: t.e.textContent })), hidden: this.ways.el.hidden }; }
}
