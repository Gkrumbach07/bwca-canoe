#!/usr/bin/env node
// The story's places, Walt's starred sites, the hidden carry and the starter routes on the small map: `node scripts/small-story.mjs
// --map small`, after camp-access.mjs. The small map is the big one a third across, cell for cell, so what story-places.mjs found (a
// lake, a carry, the shore a landing is staged on) stands where it did; what is built there keeps its real size, so each place's
// props are staged again round its anchor (a prop or a lane far off drawn in, near) and checked against the water.
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { onMap, outOf, small } from './on-map.mjs';
if (!small) throw new Error('--map small');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), dataDir = path.join(root, 'public/data/');
const vite = await createServer({ root, configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
const S = await vite.ssrLoadModule('/src/scale.js'); S.setScale(true);
const { TileGrid } = await vite.ssrLoadModule('/src/grid.js');
const W = await vite.ssrLoadModule('/src/walt-sites.js');
const j = (f) => JSON.parse(fs.readFileSync(path.join(root, 'src', f), 'utf8'));
const index = JSON.parse(fs.readFileSync(dataDir + 'index.json', 'utf8')), w = await onMap(vite, index, root), HS = S.HS, r1 = (v) => Math.round(v * 10) / 10, k2 = (a) => [r1(a[0] * HS), r1(a[1] * HS)];
w.setCampAccess(j('small/camp-access.json'));
const FOR = index.source.baked, tiles = new Map();
const tileAt = (i, jj) => { const tx = Math.floor(i / w.tile), ty = Math.floor(jj / w.tile), k = `${tx}_${ty}`; if (!tiles.has(k)) { let t = null; try { const raw = zlib.gunzipSync(fs.readFileSync(`${dataDir}tiles/${k}.bin`)); t = new TileGrid(w.gridDesc, tx, ty, raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength), w.levelById); } catch { /* none */ } tiles.set(k, t); } return tiles.get(k); };
const cellAt = (x, z) => { const i = Math.floor((x - w.originX) / w.cell), q = Math.floor((z - w.originZ) / w.cell), t = tileAt(i, q); return t ? { h: t.hCell(i, q), sd: t.sdCell(i, q), lake: t.lakeCell(i, q) } : null; };
const sdAt = (x, z) => { const fx = (x - w.originX) / w.cell - 0.5, fz = (z - w.originZ) / w.cell - 0.5, i = Math.floor(fx), q = Math.floor(fz), u = fx - i, v = fz - q, at = (a, b) => { const t = tileAt(a, b); return t ? t.sdCell(a, b) : 300; }; return (at(i, q) * (1 - u) + at(i + 1, q) * u) * (1 - v) + (at(i, q + 1) * (1 - u) + at(i + 1, q + 1) * u) * v; };
const near = (v) => (Math.abs(v) <= 40 ? v : Math.sign(v) * (40 + (Math.abs(v) - 40) * HS)); // far props drawn in
function stage(pl, s) {
  const R = { props: {}, lanes: [] }, bad = [], P = (a, b) => [r1(s.x + s.u[0] * a + s.n[0] * b), r1(s.z + s.u[1] * a + s.n[1] * b)], facing = +Math.atan2(-s.n[0], -s.n[1]).toFixed(4);
  for (const pr of pl.props || []) if (pr.at) { const [x, z] = P(near(pr.at[0]), near(pr.at[1])); R.props[pr.id] = { x, z, heading: facing }; }
  for (const ln of pl.lanes || []) {
    const f = R.props[ln.from]; if (!f) { bad.push(`lane from ${ln.from}`); continue; }
    const len = near(ln.len), dx = ln.toward[0] * HS - f.x, dz = ln.toward[1] * HS - f.z, d = Math.hypot(dx, dz) || 1;
    for (let t = 0; t <= len; t += 4) if (!(sdAt(f.x + (dx / d) * t, f.z + (dz / d) * t) > 1)) { bad.push(`lane wet at ${t}`); break; }
    R.lanes.push({ a: [f.x, f.z], b: [r1(f.x + (dx / d) * len), r1(f.z + (dz / d) * len)], r: ln.r, dir: [+(dx / d).toFixed(4), +(dz / d).toFixed(4)] });
  }
  for (const pr of pl.props || []) { if (pr.at || pr.lane == null) continue; const L = R.lanes[pr.lane]; if (!L) continue; const side = pr.side || 0, al = near(pr.along); R.props[pr.id] = { x: r1(L.a[0] + L.dir[0] * al - L.dir[1] * side), z: r1(L.a[1] + L.dir[1] * al + L.dir[0] * side), heading: +Math.atan2(-L.dir[0], -L.dir[1]).toFixed(4) }; }
  for (const pr of pl.props || []) { const q = R.props[pr.id]; if (!q) continue; q.sd = +sdAt(q.x, q.z).toFixed(1); const c = cellAt(q.x, q.z); q.y = c ? +c.h.toFixed(1) : null; const ok = pr.wet === 'any' ? true : pr.wet === true ? q.sd < -0.3 : pr.wet === 'edge' ? q.sd > -2.5 && q.sd < 2.5 : q.sd > 1; if (!ok) bad.push(`${pr.id} ${q.sd}`); }
  return { R, bad };
}
// the shores near an anchor on its own lake, inland by the water's own fall
function shores(x, z, lake, reach) {
  const out = [];
  for (let dz = -reach; dz <= reach; dz += w.cell) for (let dx = -reach; dx <= reach; dx += w.cell) {
    const px = x + dx, pz = z + dz, c = cellAt(px, pz); if (!c || c.sd >= 0 || c.sd < -w.cell * 1.2 || (lake && c.lake !== lake)) continue;
    const e = w.cell, gx = sdAt(px + e, pz) - sdAt(px - e, pz), gz = sdAt(px, pz + e) - sdAt(px, pz - e), d = Math.hypot(gx, gz); if (d < 0.5) continue;
    const n = [gx / d, gz / d], s = -sdAt(px, pz); out.push({ x: px + n[0] * s, z: pz + n[1] * s, n, u: [-n[1], n[0]], off: Math.hypot(dx, dz) });
  }
  return out.sort((a, b) => a.off - b.off);
}
const PJ = j('story-places.json'), B = PJ.resolved, OUT = { for: FOR, v: 'small', places: {}, portages: {}, carries: {} }, bad = [], land = (site) => { const c = index.campsites[site]; return c && c.access && c.access.landing ? c : null; };
for (const pl of PJ.places) {
  const b = B.places[pl.id]; if (!b) continue;
  if (pl.trailhead) { OUT.places[pl.id] = b; continue; }
  if (pl.site) { const c = index.campsites[b.site], a = land(b.site); OUT.places[pl.id] = { ...b, x: r1(c.x), z: r1(c.z), landing: a ? a.access.landing.map(r1) : b.landing && k2(b.landing) }; continue; }
  let s = { x: b.x * HS, z: b.z * HS, n: b.n, u: b.u, off: 0 };
  if (pl.portage) { const q = index.portages[b.portage], T = b.end === 0 ? q.pts[0] : q.pts[q.pts.length - 1]; s = { ...s, x: T[0], z: T[1] }; }
  let q = stage(pl, s);
  if (q.bad.length) for (const c of shores(s.x, s.z, pl.shore ? b.lakeId : 0, 60).slice(0, 500)) { const t = stage(pl, c); if (t.bad.length < q.bad.length) { q = t; s = c; if (!t.bad.length) break; } }
  const at = pl.portage ? { x: s.x + s.n[0] * 3, z: s.z + s.n[1] * 3 } : s;
  if (q.bad.length) bad.push(`${pl.id}: ${q.bad.join('; ')}`);
  OUT.places[pl.id] = { ...b, x: r1(at.x), z: r1(at.z), n: s.n.map((v) => +v.toFixed(4)), u: s.u.map((v) => +v.toFixed(4)), ...q.R };
}
for (const [k, p] of Object.entries(B.portages)) OUT.portages[k] = { ...p, ends: p.ends.map(([x, z, l]) => [...k2([x, z]), l]) };
for (const [k, c] of Object.entries(B.carries || {})) OUT.carries[k] = { ...c, lengthM: Math.round(c.lengthM * HS), pts: c.pts.filter((p, i) => i % 2 === 0 || i === c.pts.length - 1).map(k2), launch: c.launch.map((l) => ({ ...l, x: r1(l.x * HS), z: r1(l.z * HS) })) };
const SITES = { for: FOR, v: 'small', sites: {} };
for (const [id, q] of Object.entries(W.RESOLVED.sites)) {
  const c = q.site != null ? land(q.site) : null, o = { ...q, x: r1(q.x * HS), z: r1(q.z * HS), landing: k2(q.landing) };
  if (c) { o.x = r1(c.x); o.z = r1(c.z); o.landing = c.access.landing.map(r1); const way = c.access.way, a = way[way.length - 1], b = way[way.length - 2], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; o.up = [+((b[0] - a[0]) / d).toFixed(4), +((b[1] - a[1]) / d).toFixed(4)]; }
  let k = 1.6, x, z, v = 0; for (; k <= 30; k += 0.5) { x = o.landing[0] + o.up[0] * k; z = o.landing[1] + o.up[1] * k; v = sdAt(x, z); if (v >= 1.2) break; }
  if (v >= 1.2) o.stump = [r1(x), r1(z)]; else { bad.push(`${id}: no dry stump`); delete o.stump; }
  SITES.sites[id] = o;
}
const RT = j('starter-routes.json'), scaleWay = (o) => { for (const k in o) { const v = o[k]; if (Array.isArray(v) && v.length && Array.isArray(v[0]) && v[0].length === 2 && typeof v[0][0] === 'number') o[k] = v.map(k2); else if (v && typeof v === 'object') scaleWay(v); } return o; };
fs.writeFileSync(outOf(root, 'starter-routes.json'), JSON.stringify({ ...scaleWay(RT), for: FOR }) + '\n');
fs.writeFileSync(outOf(root, 'story-places.json'), JSON.stringify({ resolved: OUT, sites: SITES }) + '\n');
console.log(`places ${Object.keys(OUT.places).length} of ${PJ.places.length}, sites ${Object.keys(SITES.sites).length}, not as staged ${bad.length}`); for (const b of bad) console.log('  ', b);
await vite.close();
