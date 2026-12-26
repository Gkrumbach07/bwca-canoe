// The streamed world: index.json plus whatever tiles are loaded right now. Spatial queries resolve through
// the loaded fine tiles, fall back to the 80 m far field, and finally to a flat default, so nothing ever
// has to wait for a tile to answer a question.
import { SMALL, HS, VS, QH, QS, scaleDeep, stampFor } from './scale.js'; // the small map
import { GridQueries, TileGrid, tileChannels } from './grid.js';
import { LakeFacts } from './lake-facts.js'; // d1 lakes
import { useV4 as rapidsV4 } from './rapids.js'; // d2 bake: a v4 release's own drops (its levels hold them)
import { Creeks } from './creeks.js'; // the wetlands round: brooks and beaver dams (index.creeks)
import { waterKinds, isFlowage } from './water-build.js'; // the season round: every water's level through the year
import { loadEdge, isPast, EDGE } from './edge.js'; // the edge round: where the Boundary Waters end (the sites past the band marked c.past)
import { readRoads } from './roads.js'; // the roads in 3D (stream E3): the last stretch of the real roads into each lot
import { STORY_ON } from './story-flag.js'; // st-l: the story layer's clearings and carries (story-world.js), only under the flag

// Where the baked data lives: VITE_DATA_URL (a bucket behind a CDN, see docs/HOSTING.md), else `data/`
// under the app's own base path (public/data in development). Always ends in a slash.
export const DATA_URL = (() => {
  const u = import.meta.env.VITE_DATA_URL || import.meta.env.BASE_URL + 'data/';
  return u.endsWith('/') ? u : u + '/';
})();

// ---- lake clarity -------------------------------------------------------------------------------------------------
// How clear a lake is, as a Secchi depth in metres: how far down a white disc stays in sight, and so how far down the
// bed reads from a canoe (water.js, terrain.js). The DNR has sounded 301 of the 21,191 polygons (`secchiMeasured`);
// those stay exactly as measured. The bake gave every other one the inverse-distance mean of the sounded lakes within
// 15 km (rivers 0.8 of it), which keeps the region (the clear Shield lakes up the Gunflint, the browner west) but
// makes every lake in a district alike, near 2.7 m. A lake's own clarity in the Boundary Waters comes mostly from how
// much bog drains into it: deep basins in bare rock run clear (5-9 m), shallow lakes and ponds ringed by muskeg run
// tea-brown (1-2 m). From what the index knows of each lake, the estimate is that regional figure times:
//   depth   where the DNR's bathymetry gives a maximum depth: 0.514 x maxDepth^0.245, held to 0.7-1.5 (the fit of the
//           73 sounded lakes with a map: their Secchi over their region's, r = 0.51); 5 m -> 0.76, 15 m -> 1, 30 m -> 1.2
//   size    ponds below the size the DNR samples are mostly bog and beaver ponds: 0.55 at a fifth of a hectare up to 1
//           from 10 ha (lakes only: a river's polygons are short by how it is cut, not by what it is); the big lakes
//           over 400 ha up to 1.1 (the 14 sounded ones over 1000 ha read 1.07 of their region)
//   flow    creeks 0.85 (on top of the bake's 0.8 for running water: they drain the bogs)
//   name    a weak hint, since the names are old and not always right (Mud Lake #322 sounds 5 m, Clear Lake #215 2 m):
//           Mud, Bog, Muskeg, Marsh, Swamp, Rice, Manomin, Beaver, Muck, Tamarack 0.75; Clear, Crystal, Clearwater 1.2
//   known   a short list of clear lakes the DNR has not sounded, from paddlers' knowledge, set outright (CLEAR_LAKES)
// held to 0.8-8.5 m. What the index cannot give cheaply (the share of wetland along the shore or in the watershed, the
// relief round the basin) would sharpen it; it belongs in the bake, which sees the whole grid at once.
export const CLEAR_LAKES = [ // [name, centroid x, z (matched within 4 km), Secchi m]
  ['Indiana Lake', -28277, 8513, 6.0],
  ['Kekekabic Lake', 2124, 2722, 6.5],
  ['Ogishkemuncie Lake', 11040, -382, 6.0],
  ['Mountain Lake', 73819, -1934, 7.5],
  ['Rose Lake', 58384, -1448, 5.5],
  ['Duncan Lake', 56137, 1313, 5.0],
];
const STAINED_NAME = /\b(Mud|Bog|Muskeg|Marsh|Swamp|Rice|Manomin|Beaver|Muck|Tamarack)\b/i, CLEAR_NAME = /\b(Clear|Crystal|Clearwater)\b/i;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function estimateSecchi(l, cellArea = 100) {
  if (l.secchiMeasured) return l.secchi;
  const name = l.name || '';
  for (const [n, x, z, s] of CLEAR_LAKES) if (name === n && Math.hypot(l.cx - x * HS, l.cz - z * HS) < 4000 * HS) return s;
  let s = l.secchiBaked ?? l.secchi ?? 2.6;
  const lg = Math.log10(Math.max(0.01, (l.cells * cellArea) / 1e4)); // hectares
  if (l.maxDepth) s *= Math.min(1.5, Math.max(0.7, 0.514 * l.maxDepth ** 0.245));
  if (!l.river) s *= 0.55 + 0.45 * smooth(-0.7, 1.0, lg);
  s *= 1 + 0.1 * smooth(2.6, 3.4, lg);
  if (l.creek) s *= 0.85;
  if (STAINED_NAME.test(name)) s *= 0.75; else if (CLEAR_NAME.test(name)) s *= 1.2;
  return Math.min(8.5, Math.max(0.8, s));
}

// ---- fb E (2026-10-24): the landings and the portages of the data-v3 release ---------------------------------------
// The release's entry point landings came from a hand list of rough coordinates (two decimals, some just wrong: EP 80
// Larch Creek was put 99 km west on the Echo Trail, EP 68 Pine Lake on Pine Lake 7 km from its McFarland Lake landing,
// EP 29 on the Kawishiwi River 5 km from Ojibway Lake), matched to the named lake's cell nearest that rough point, so a
// big lake's landing went wherever the guess fell (Sawbill, Brule, Homer, Seagull 0.7–2.4 km off); only the 18 the
// OSM extract names as trailheads were right. And its bake dropped 76 of the extract's 1,045 portage trails: those over
// 2.5 km, those with an end over 70 m from water (most of them pieces of a trail that forks, which OSM leaves
// unjoined), those running off the grid. The bake now does both right (scripts/world-links.mjs, with the real put-ins
// in scripts/entrypoints.json); for the release already published, src/world-fixes.json (scripts/world-fixes.mjs, made
// from that release's own tiles) carries the 55 landings at their put-ins and the 52 dropped trails connected. It is
// applied only to the release it was made from.
const FIXES_FOR = '2026-10-22T02:16:45.493Z';
const resampleLine = (pts, step) => {
  const out = [[pts[0][0], pts[0][1]]];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const [x0, z0] = pts[i - 1], [x1, z1] = pts[i], L = Math.hypot(x1 - x0, z1 - z0);
    let d = step - carry;
    while (d <= L) { out.push([x0 + ((x1 - x0) * d) / L, z0 + ((z1 - z0) * d) / L]); d += step; }
    carry = L - (d - step);
  }
  out.push([pts[pts.length - 1][0], pts[pts.length - 1][1]]);
  return out;
};

// Round 2 markers: where a campsite is marked on a map: its fire ring (c.fire, setCampFires), else its spot
export function campSpot(c) { return c && c.fire ? c.fire : c; }

export class World extends GridQueries {
  static async load(onProgress = () => {}, base = DATA_URL) {
    onProgress(0.05, 'Reading map data…');
    const res = await fetch(base + 'index.json').catch((e) => { throw new Error(`cannot reach ${base}index.json (${e.message})`); });
    if (!res.ok) throw new Error(base.startsWith('/') || base.startsWith(location.origin)
      ? 'no map data in public/data: run `npm run bake:all` (whole BWCA) or `npm run bake` (Lake One test area)'
      : `${res.status} fetching ${base}index.json: check VITE_DATA_URL and the bucket's CORS policy (docs/HOSTING.md)`);
    const index = await res.json();
    // d2 bake: format 3 (the data-v3 release) or 4 (its channels after the four: grid.js tileChannels)
    if (!(index.version === 3 || index.version === 4)) throw new Error(index.version > 4 ? 'map data is from a newer bake than this game reads' : 'map data is from an older bake: run `npm run bake:all`');
    // fb E: the correction table, for the release it was made from (its own chunk, fetched only then)
    // d1 lakes: and the agencies' lake facts (lake-facts.js), for the release they were joined to (their own chunk too)
    // round world: the campsites' landings, ways up and latrine trails (scripts/camp-access.mjs), for the release they
    // were worked out on (their own chunk too)
    // (round 2, entry points true to life: the v9 release's entry points as they start in real life, ep-fixes.json, for
    // the release it was made from, applied in the constructor before any tile or worker starts)
    // (the edge round: src/edge.bin, the zones, so the campsites past the band can be marked before anything reads them)
    // (stream E3: the last stretch of the real roads into each lot and yard, scripts/roads.mjs, for the release they were
    // graded on: roads.js readRoads)
    const [fixes, facts, access, fires, epFixes, , roads] = await Promise.all([
      index.source && index.source.baked === FIXES_FOR ? import('./world-fixes.json').then((m) => m.default, () => null) : null,
      (index.version >= 4 ? import('./lake-facts-v4.json') : import('./lake-facts.json')).then((m) => m.default, () => null), // (d2 bake: each release its own, by its lake ids)
      (SMALL ? import('./small/camp-access.json') : import('./camp-access.json')).then((m) => m.default, () => null),
      (SMALL ? import('./small/camp-fires.json') : import('./camp-fires.json')).then((m) => m.default, () => null), // round 2 markers: each site's ring, for the maps
      import('./ep-fixes.json').then((m) => m.default, () => null),
      loadEdge(),
      import('./roads.json').then((m) => m.default, () => null),
    ]);
    if (index.version >= 4) rapidsV4(); // d2 bake
    const baked0 = index.source && index.source.baked;
    const epOff = typeof location !== 'undefined' && /[?&]eps=off\b/.test(location.search); // (`?eps=off`: as before, for a before and after)
    const w = new World(index, base, fixes, epOff ? null : epFixes);
    w.keyPlaces(); w.shrink(); // the small map: from here on everything is on the map played
    if (access && access.for === (index.source && index.source.baked) && !(typeof location !== 'undefined' && /[?&]access=off\b/.test(location.search))) w.setCampAccess(access); // (`?access=off`: as before, for a before and after)
    if (fires && fires.for === (index.source && index.source.baked) && w.campAccess) w.setCampFires(fires);
    w.roads = readRoads(roads, baked0); // stream E3 (`?roads=off`: none)
    // d1 lakes (`?facts=off` leaves them out, for a before and after)
    const off = typeof location !== 'undefined' && /[?&]facts=off\b/.test(location.search);
    if (facts && !off && facts.for === baked0) w.facts = new LakeFacts(facts, w);
    // the wetlands round: the brooks (land now, a stony bed) and the beaver dams, from a release that has them
    if (index.creeks) { onProgress(0.08, 'Reading the creeks…'); w.creeks = await Creeks.load(w, base); }
    w.markPast();
    // st-l (campaign-design §7.1, §7.2): the story places' clearings and the story's carries, here, before the TileManager
    // is made, so they are in the exclusions the workers get once. Only under STORY_ON (story-world.js is not even
    // fetched with the flag off, and the world is main's exactly)
    if (STORY_ON) { try { const { applyStoryWorld } = await import('./story-world.js'); await applyStoryWorld(w); } catch (e) { console.warn('story layer: the world', e); } }
    // /st-l
    return w;
  }

  constructor(index, base, fixes = null, epFixes = null) {
    super();
    this.meta = index; this.base = base;
    const g = index.grid;
    this.cell = g.cell; this.originX = g.originX; this.originZ = g.originZ;
    this.width = g.width; this.height = g.height;
    this.tile = g.tile; this.halo = g.halo; this.side = g.tile + 2 * g.halo;
    this.ntx = g.ntx; this.nty = g.nty;
    this.tileMetres = g.tile * g.cell;
    this.far = g.far; this.farSide = g.far.tile + 2 * g.far.halo;
    this.sizeX = g.width * g.cell; this.sizeZ = g.height * g.cell;
    this.minX = g.originX; this.maxX = g.originX + this.sizeX;
    this.minZ = g.originZ; this.maxZ = g.originZ + this.sizeZ;
    this.slots = new Array(g.ntx * g.nty).fill(null);
    this.farSlots = new Array(g.far.ntx * g.far.nty).fill(null);
    this.lakes = index.lakes;
    this.basins = index.basins;
    this.portages = index.portages;
    this.campsites = index.campsites;
    this.entryPoints = index.entryPoints || [];
    this.tileFlags = index.tiles;
    this.levelById = new Float32Array(index.lakes.length + 1);
    this.clarityById = new Float32Array(index.lakes.length + 1).fill(2.6); // Secchi depth, metres
    // d2 water: each lake's own colour, from a v4 release (the UMN LakeBrowser's summer Secchi depth and late-summer
    // CDOM, a440 m^-1, joined by the lake's OSM id): the CDOM by id, 0 where the release gives none (v3), and the water
    // then draws by the Secchi depth alone as it always has (water.js waterStain, waterBody). A lake with its own colour
    // keeps its Secchi depth as measured from space; estimateSecchi stays the guess for the rest.
    this.cdomById = new Float32Array(index.lakes.length + 1);
    // the DNR's soundings as they are, every other lake's clarity estimated (estimateSecchi below); the record's own
    // `secchi` takes the estimate too, so the HUD, the journal and the fishing read what the water shows (the bake's
    // regional figure stays as `secchiBaked`)
    for (const l of index.lakes) {
      if (!l) continue;
      this.levelById[l.id] = l.level;
      const own = l.cdom > 0 && l.secchi > 0; // d2 water
      if (own) this.cdomById[l.id] = l.cdom;
      if (!l.secchiMeasured && !own) { l.secchiBaked = l.secchi; l.secchi = +estimateSecchi(l, g.cell * g.cell).toFixed(2); }
      if (l.secchi) this.clarityById[l.id] = l.secchi;
    }
    // wetlands round 2: the seasonal creeks, whose water stands lower from late July (water-build.js lowCreeks)
    // the season round: every water's kind for its level through the year (water-build.js waterKinds); the flowages' beds
    // are mud like the seasonal creeks' (lowIds: terrain-build.js setLowCreeks)
    this.waterKinds = waterKinds(index.lakes);
    this.lowIds = Int32Array.from(index.lakes.filter((l) => l && ((l.creek && l.seasonal) || isFlowage(this.waterKinds[l.id]))).map((l) => l.id));
    this.fixed = fixes ? this.applyFixes(fixes) : null;
    this.epFixed = epFixes ? this.applyEpFixes(epFixes) : null; // round 2: the entry points as they start in real life
    this.roads = null; // stream E3: roads.js readRoads's once load() has read roads.json (null on another release)
    this.facts = null; // d1 lakes: a LakeFacts once load() has joined lake-facts.json (null on another release)
    this.creeks = null; // the wetlands round: a creeks.js Creeks once load() has read creeks.json (null on an older release)
    for (const p of this.portages) {
      if (p.tread && !p.trailPts) p.trailPts = resampleLine(p.tread, 1.6); // a newer bake's connected trails (fb E)
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const [x, z] of p.pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
      p.bbox = [x0, z0, x1, z1];
    }
    // d2 bake: the v4 channels' names, in tile order (null on v3: every channel reads 0)
    this.fields = index.version >= 4 ? index.fields || null : null;
    this.gridDesc = { cell: g.cell, originX: g.originX, originZ: g.originZ, tile: g.tile, halo: g.halo, fields: this.fields || undefined };
  }

  // Each campsite's and trail's place in the release, whatever map is played: the names, the fires and a season's claims
  // find it by that (c.rx, c.rz; p.ends).
  keyPlaces() {
    for (const c of this.campsites) { c.rx = Math.round(c.x); c.rz = Math.round(c.z); if (SMALL) { c.key = `${c.rx}:${c.rz}`; c.kx = c.rx; c.kz = c.rz; } }
    for (const p of this.portages) if (p.pts && p.pts.length > 1) { const a = p.pts[0], b = p.pts[p.pts.length - 1]; p.ends = [Math.round(a[0]), Math.round(a[1]), Math.round(b[0]), Math.round(b[1])]; }
  }
  // The small map (scale.js): the release's positions, sizes and levels taken to a third across and 0.6 high, once, after
  // the tables that fix it (they are in its own metres) and before anything else reads it. A lake keeps its own acres
  // and depth (realCell), a portage its posted rods.
  shrink() {
    this.realCell = this.cell;
    if (!SMALL || this.small) return;
    this.small = true;
    const m = this.meta, g = m.grid;
    m.grid = { ...g, cell: g.cell * HS, originX: g.originX * HS, originZ: g.originZ * HS };
    if (m.source) m.source = { ...m.source, baked: stampFor(m.source.baked) };
    if (m.proj) m.proj = { ...m.proj, mPerDegLat: m.proj.mPerDegLat * HS, mPerDegLon: m.proj.mPerDegLon * HS };
    if (m.start) scaleDeep(m.start);
    if (m.heightRange) m.heightRange = m.heightRange.map((v) => v * VS);
    for (const k of ['cell', 'originX', 'originZ', 'tileMetres', 'sizeX', 'sizeZ', 'minX', 'maxX', 'minZ', 'maxZ']) this[k] *= HS;
    Object.assign(this.gridDesc, { cell: this.cell, originX: this.originX, originZ: this.originZ });
    for (const l of this.lakes) if (l) { l.level *= VS; l.cx *= HS; l.cz *= HS; }
    for (const b of this.basins || []) if (b) b.level *= VS;
    for (let i = 0; i < this.levelById.length; i++) this.levelById[i] *= VS;
    for (const c of this.campsites) { c.x *= HS; c.z *= HS; if (Number.isFinite(c.shore)) c.shore *= HS; }
    for (const e of this.entryPoints) { scaleDeep(e); if (e.open && e.open.lengthM) e.open.lengthM *= HS; }
    for (const p of this.portages) {
      const had = p.trailPts && p.tread ? p.tread : null;
      delete p.trailPts; delete p.bbox;
      scaleDeep(p, ['ends', 'was']);
      p.lengthM *= HS;
      if (had) p.trailPts = resampleLine(p.tread, 1.6);
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const [x, z] of p.pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
      p.bbox = [x0, z0, x1, z1];
    }
  }

  // st-l (campaign-design §7.2): the portages anyone may know of. A story carry (story-world.js addStoryPortage,
  // `hidden: true`) is appended after the release's and the fixes' own, so it is always at the tail: the public list is
  // the head of the array, and an index into it is an index into world.portages (the saved and survey indices hold).
  // With no story carry (the flag off, or none yet) it is world.portages itself. portagesAll() is the whole list, for
  // the few that must see the hidden carry too (the trail's tread and clearing: props.js; story-lint allowlists it).
  portagesPublic() {
    const n = this.hiddenFrom;
    if (n == null) return this.portages;
    if (!this._public || this._public.length !== n) this._public = this.portages.slice(0, n);
    return this._public;
  }
  portagesAll() { return this.portages; }
  addStoryPortage(p) {
    if (!p || !Array.isArray(p.pts) || p.pts.length < 2) return -1;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of p.pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    const q = { name: null, lengthM: 0, rods: null, launch: [], ...p, hidden: !!p.hidden, fix: 'story', bbox: [x0, z0, x1, z1] };
    if (!q.lengthM) for (let i = 1; i < q.pts.length; i++) q.lengthM += Math.hypot(q.pts[i][0] - q.pts[i - 1][0], q.pts[i][1] - q.pts[i - 1][1]);
    if (q.hidden) { if (this.hiddenFrom == null) this.hiddenFrom = this.portages.length; }
    else if (this.hiddenFrom != null) throw new Error('world.addStoryPortage: a public carry after a hidden one (the hidden are the tail)');
    this.portages.push(q);
    this._public = null;
    return this.portages.length - 1;
  }
  // /st-l

  // The edge round (2026-11-08, the owner: "campsites past the band dropped from maps and parties"): a site past the
  // band round the wilderness (edge.js zone 0: Vermilion, Burntside, Sand Point, Superior...) is marked c.past. It stays
  // in the list (the saves, the explored bits and the release's tables go by its place in it) and stays built where it
  // stands, but no map draws it, no party camps on it, no notice or visitor sends you to it. `?edge=off` marks none.
  markPast() {
    let n = 0;
    const off = typeof location !== 'undefined' && /[?&]edge=off\b/.test(location.search);
    for (const c of this.campsites) { const p = !off && EDGE.ready && isPast(c.x, c.z); if (p) { c.past = true; n++; } else if (c.past) delete c.past; }
    this.pastSites = n;
    return n;
  }
  // Round world (2026-11-02): each campsite's way from the water and its latrine (scripts/camp-access.mjs), as
  // c.access = { way: [[x, z], ...] from the fire ring to the waterline, landing: [x, z] (the waterline's point), ramp (round
  // ramps, scripts/camp-ramps.mjs: the way graded into the ground, ramps.js), latrine:
  // { x, z, a } (a: the trail's bearing at the box), trail: [[x, z], ...] from the ring to the box, bbox: [x0, z0, x1, z1]
  // round both } or none. props.js clears both and draws them faint, site.js lays the shelf toward the landing, player.js
  // walks them graded and noses the canoe in to the landing.
  setCampAccess(table) {
    let n = 0;
    for (const c of this.campsites) {
      const key = c.key || `${Math.round(c.x)}:${Math.round(c.z)}`, e = table.sites[key];
      if (!e) continue;
      const rx = Math.round(c.x), rz = Math.round(c.z), pts = (a) => { const o = []; for (let i = 0; i + 1 < a.length; i += 2) o.push([rx + a[i] / 10, rz + a[i + 1] / 10]); return o; }; // (flat decimetres from the site)
      const way = e.l && e.l.length >= 4 ? pts(e.l) : null, trail = e.t && e.t.length >= 4 ? pts(e.t) : null;
      const A = { way, landing: way ? way[way.length - 1] : null, trail, latrine: null };
      // round ramps (scripts/camp-ramps.mjs, ramps.js): the way graded into the ground, [[x, z, h, w], ...] from the water
      // up (r: flat [dx, dz] decimetres, h centimetres over rb metres, w decimetres of shoulder); sw: laid as a switchback
      if (e.r && e.r.length >= 8) { A.ramp = []; for (let i = 0; i + 3 < e.r.length; i += 4) A.ramp.push([rx + e.r[i] / 10, rz + e.r[i + 1] / 10, e.rb + e.r[i + 2] / 100, e.r[i + 3] / 10]); A.switchback = !!e.sw; }
      // round ramps 2: rock steps up a short pitch of the way (k: flat [dx, dz] decimetres, the way's bearing there x 100)
      if (e.k && e.k.length >= 3) { A.steps = []; for (let i = 0; i + 2 < e.k.length; i += 3) A.steps.push([rx + e.k[i] / 10, rz + e.k[i + 1] / 10, e.k[i + 2] / 100]); }
      if (A.trail) { const [x, z] = A.trail[A.trail.length - 1], [px, pz] = A.trail[A.trail.length - 2]; A.latrine = { x, z, a: Math.atan2(z - pz, x - px) }; }
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (const [x, z] of [...(A.way || []), ...(A.trail || [])]) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
      A.bbox = [x0, z0, x1, z1];
      c.access = A; n++;
      // round flat (scripts/camp-access.mjs FLAT): the site on the flat its point sits below. It keeps its key (`key`, and
      // kx, kz for the seeds its look is drawn from), so saves, claims and the camp's look find it as before; `at0` where
      // the data put it
      if (e.m && e.m.length === 2) {
        c.key = key; [c.kx, c.kz] = key.split(':').map(Number); c.at0 = { x: c.x, z: c.z, shore: c.shore };
        c.x = rx + e.m[0] / 10; c.z = rz + e.m[1] / 10; if (Number.isFinite(e.ms)) c.shore = e.ms;
        this.campMoved = (this.campMoved || 0) + 1;
      }
    }
    this.campAccess = n;
    // round ramps: the outfitters' ways up from the dock to the door graded the same (ep.ramp, as a site's access.ramp)
    for (const ep of this.entryPoints || []) {
      const o = table.outfitters && table.outfitters[ep.ep];
      if (!o) continue;
      if (o.r && o.r.length >= 8) { ep.ramp = []; for (let i = 0; i + 3 < o.r.length; i += 4) ep.ramp.push([o.x + o.r[i] / 10, o.z + o.r[i + 1] / 10, o.rb + o.r[i + 2] / 100, o.r[i + 3] / 10]); }
      if (o.k && o.k.length >= 3) { ep.steps = []; for (let i = 0; i + 2 < o.k.length; i += 3) ep.steps.push([o.x + o.k[i] / 10, o.z + o.k[i + 1] / 10, o.k[i + 2] / 100]); } // (round ramps 2: rock steps up the bank)
    }
    return n;
  }

  // fb E: the landings moved to their put-ins (each record's lake checked by name against this index, the bake's spot
  // kept as `baked`), and the connected portages appended after the release's own, so the indices saved survey tasks
  // hold stay good. A connected trail that walks on along others draws only its own piece (`tread`): props.js draws a
  // portage's `trailPts` when it has them, so the stretch it shares is drawn once, by the trail it belongs to.
  // Round 2 markers (the owner, 2026-11-05: "the campsites also kind of get moved around a little bit, so those need to
  // have their locations updated"): each site's fire ring where props.js builds it (scripts/r2-outfitter-places.mjs ->
  // camp-fires.json: [dx, dz] decimetres from the site's spot after round flat's move), as c.fire { x, z }: where every
  // map marks the site (campSpot). Only with the round-flat moves in (the table is from the moved spots).
  setCampFires(table) {
    let n = 0;
    for (const c of this.campsites) {
      const k = c.key || `${Math.round(c.x)}:${Math.round(c.z)}`, o = table.fires[k];
      c.fire = o ? { x: c.x + o[0] / 10, z: c.z + o[1] / 10 } : { x: c.x, z: c.z };
      if (o) n++;
    }
    this.campFires = n;
    return n;
  }
  applyFixes(f) {
    if (!f || f.for !== (this.meta.source && this.meta.source.baked)) return null;
    const named = (id) => { const l = id > 0 ? this.lakes[id - 1] : null; return l ? l.displayName || l.name || null : null; };
    let landings = 0, portages = 0;
    for (const r of f.entryPoints || []) {
      const e = this.entryPoints.find((x) => x.ep === r.ep);
      if (!e || named(r.lake) !== (r.lakeName ?? null)) continue;
      e.baked = { x: e.x, z: e.z, lake: e.lake };
      e.x = r.x; e.z = r.z; e.lake = r.lake;
      landings++;
    }
    for (const p of f.portages || []) {
      if (!p.pts || p.pts.length < 2 || !p.launch || p.launch.some((l) => !this.lakes[l.lake - 1])) continue;
      const q = { name: p.name, lengthM: p.lengthM, rods: p.rods, pts: p.pts, launch: p.launch, connected: p.fix };
      if (p.tread && p.tread.length > 1) q.trailPts = resampleLine(p.tread, 1.6);
      this.portages.push(q);
      portages++;
    }
    // d1 names: the official USFS campsites OpenStreetMap lacks (Lake Four #11, Basswood – Back Bay #95…), appended
    // after the release's own so saved site indices hold (src/site-lakes.json counts them too)
    let campsites = 0;
    for (const c of f.campsites || []) {
      if (!Number.isFinite(c.x) || !Number.isFinite(c.z)) continue;
      this.campsites.push({ x: c.x, z: c.z, name: c.name || null, onWater: !!c.onWater, shore: c.shore ?? 10, usfs: c.usfs ?? null, added: true });
      campsites++;
    }
    return { landings, portages, baked: this.portages.length - portages, campsites };
  }

  // Round 2 (entry points true to life, the owner 2026-11-05): each entry point as it starts in real life (ep-start.js says
  // what the fields mean): its real name, its put-in moved where the release had it wrong, a portage-first start's lot
  // and opening portage, a shared landing, an outfitter's entry point's own start apart from its store (head: the store
  // stays where it was built). The portages it fixes are replaced in place (their slots, so a season's saved indices
  // hold: the four lines the release made of roads now hold the four carries it lacked); a renamed one keeps its line.
  // The release's own spot is kept as `baked`. Applied only to the release the table was made from.
  applyEpFixes(f) {
    if (!f || f.for !== (this.meta.source && this.meta.source.baked)) return null;
    let eps = 0, portages = 0, lakes = 0;
    for (const L of f.lakes || []) { const l = this.lakes[L.id - 1]; if (l) { l.displayName = L.displayName; lakes++; } }
    for (const q of f.portages || []) {
      const p = this.portages[q.i]; if (!p) continue;
      if (q.renameOnly) { if (q.name) { p.name = q.name; p.epName = true; } if (q.posted) p.posted = q.posted; portages++; continue; } // (epName: names.js's USFS table leaves the name alone)
      if (!q.pts || q.pts.length < 2 || !q.launch || q.launch.length < 2) continue;
      this.portages[q.i] = { name: q.name, lengthM: q.lengthM, rods: q.rods, posted: q.posted || null, pts: q.pts, launch: q.launch, ep: q.ep, was: { name: p.name, rods: p.rods } };
      portages++;
    }
    for (const r of f.entryPoints || []) {
      const e = this.entryPoints.find((x) => x.ep === r.ep); if (!e) continue;
      e.baked = { x: e.x, z: e.z, lake: e.lake, name: e.name };
      if (r.name) e.name = r.name;
      e.start = r.start || null;
      if (Number.isFinite(r.x) && Number.isFinite(r.z) && this.lakes[r.lake - 1]) { e.x = r.x; e.z = r.z; e.lake = r.lake; }
      for (const k of ['lot', 'open', 'shares', 'head', 'drop', 'clipped', 'storeMoved', 'storeWas']) if (r[k] != null) e[k] = r[k]; // (round 4 storeMoved: a store moved to its road end, its old spot: outfitters.js fromMovedStore)
      eps++;
    }
    return { eps, portages, lakes };
  }

  // --- tiles ----------------------------------------------------------------
  tileUrl(tx, ty) { return `${this.base}tiles/${tx}_${ty}.bin`; }
  farUrl(fx, fy) { return `${this.base}far/${fx}_${fy}.bin`; }
  tileOrigin(tx, ty) { return [this.originX + tx * this.tileMetres, this.originZ + ty * this.tileMetres]; }
  tileOf(x, z) {
    const tx = Math.min(this.ntx - 1, Math.max(0, Math.floor((x - this.originX) / this.tileMetres)));
    const ty = Math.min(this.nty - 1, Math.max(0, Math.floor((z - this.originZ) / this.tileMetres)));
    return [tx, ty];
  }
  tileHasWater(tx, ty) { const t = this.tileFlags[ty * this.ntx + tx]; return !!(t && t[0]); }
  hasTile(tx, ty) { return !!this.slots[ty * this.ntx + tx]; }
  isReady(x, z) { const [tx, ty] = this.tileOf(x, z); return this.hasTile(tx, ty); }
  setTile(tx, ty, buf, cover = null, low = null) { // (wetlands round 2: low, a seasonal creek's drop per cell in cm)
    const n = this.side * this.side;
    this.slots[ty * this.ntx + tx] = { buf, h: new Int16Array(buf, 0, n), lake: new Uint16Array(buf, n * 2, n), sd: new Int16Array(buf, n * 4, n), lvl: new Int16Array(buf, n * 6, n), cover, low,
      ch: this.fields ? tileChannels(buf, n, this.fields) : null }; // d2 bake: { ground, forest, ..., secchi, cdom } or null
  }
  clearTile(tx, ty) { this.slots[ty * this.ntx + tx] = null; }
  tileGrid(tx, ty) { const s = this.slots[ty * this.ntx + tx]; return s ? new TileGrid(this.gridDesc, tx, ty, s.buf, this.levelById) : null; }
  setFar(fx, fy, buf, low = null) {
    const n = this.farSide * this.farSide;
    this.farSlots[fy * this.far.ntx + fx] = { buf, h: new Int16Array(buf, 0, n), lake: new Uint16Array(buf, n * 2, n), sd: new Int16Array(buf, n * 4, n), lvl: new Int16Array(buf, n * 6, n), low };
  }
  clearFar(fx, fy) { this.farSlots[fy * this.far.ntx + fx] = null; }
  hasFar(fx, fy) { return !!this.farSlots[fy * this.far.ntx + fx]; }

  // --- raw cell access: fine tile, else far field, else a flat default ---------------------------
  _fine(i, j) {
    const T = this.tile;
    const t = this.slots[((j / T) | 0) * this.ntx + ((i / T) | 0)];
    if (!t) return -1;
    return ((j % T) + this.halo) * this.side + (i % T) + this.halo;
  }
  _farIndex(i, j) {
    const f = this.far, fi = (i / f.factor) | 0, fj = (j / f.factor) | 0;
    const s = this.farSlots[((fj / f.tile) | 0) * f.ntx + ((fi / f.tile) | 0)];
    if (!s) return null;
    return { s, m: ((fj % f.tile) + f.halo) * this.farSide + (fi % f.tile) + f.halo };
  }
  hCell(i, j) {
    if (i < 0) i = 0; else if (i >= this.width) i = this.width - 1;
    if (j < 0) j = 0; else if (j >= this.height) j = this.height - 1;
    const T = this.tile, t = this.slots[((j / T) | 0) * this.ntx + ((i / T) | 0)];
    if (t) return t.h[((j % T) + this.halo) * this.side + (i % T) + this.halo] * QH;
    const f = this._farIndex(i, j);
    return f ? f.s.h[f.m] * QH : 0;
  }
  sdCell(i, j) {
    if (i < 0) i = 0; else if (i >= this.width) i = this.width - 1;
    if (j < 0) j = 0; else if (j >= this.height) j = this.height - 1;
    const T = this.tile, t = this.slots[((j / T) | 0) * this.ntx + ((i / T) | 0)];
    if (t) return t.sd[((j % T) + this.halo) * this.side + (i % T) + this.halo] * QS;
    const f = this._farIndex(i, j);
    return f ? f.s.sd[f.m] * QS : 3000;
  }
  lakeCell(i, j) {
    if (i < 0) i = 0; else if (i >= this.width) i = this.width - 1;
    if (j < 0) j = 0; else if (j >= this.height) j = this.height - 1;
    const T = this.tile, t = this.slots[((j / T) | 0) * this.ntx + ((i / T) | 0)];
    if (t) return t.lake[((j % T) + this.halo) * this.side + (i % T) + this.halo];
    const f = this._farIndex(i, j);
    return f ? f.s.lake[f.m] : 0;
  }
  // water level of a water cell (per cell: rivers and creeks descend along their course); a seasonal creek's lower in
  // late summer (the tile's low plane, water-build.js lowCreeks)
  levelCell(i, j) {
    if (i < 0) i = 0; else if (i >= this.width) i = this.width - 1;
    if (j < 0) j = 0; else if (j >= this.height) j = this.height - 1;
    const T = this.tile, t = this.slots[((j / T) | 0) * this.ntx + ((i / T) | 0)];
    if (t) { const m = ((j % T) + this.halo) * this.side + (i % T) + this.halo; return t.low ? t.lvl[m] * QH - t.low[m] * 0.01 : t.lvl[m] * QH; }
    const f = this._farIndex(i, j);
    return f ? f.s.lvl[f.m] * QH - (f.s.low ? f.s.low[f.m] * 0.01 : 0) : 0;
  }
  // ground cover of a cell (cover | gold << 8 | ground class << 16 | moss and canopy shade nibbles << 24, see
  // placement.js coverField and tile-worker.js packFloor; the grass's per-cell splat bytes follow these four);
  // 0 until the fine tile is in
  coverCell(i, j) {
    if (i < 0 || j < 0 || i >= this.width || j >= this.height) return 0;
    const T = this.tile, t = this.slots[((j / T) | 0) * this.ntx + ((i / T) | 0)];
    if (!t || !t.cover) return 0;
    const k = (((j % T) + this.halo) * this.side + (i % T) + this.halo) * 4;
    return (t.cover[k] | (t.cover[k + 1] << 8) | (t.cover[k + 2] << 16) | (t.cover[k + 3] << 24)) >>> 0;
  }
  // d2 bake: a v4 channel's byte at a cell of a loaded fine tile (0 on v3 data, or where no fine tile is in)
  chCell(name, i, j) {
    if (i < 0 || j < 0 || i >= this.width || j >= this.height) return 0;
    const T = this.tile, t = this.slots[((j / T) | 0) * this.ntx + ((i / T) | 0)], a = t && t.ch && t.ch[name];
    return a ? a[((j % T) + this.halo) * this.side + (i % T) + this.halo] : 0;
  }
  chAt(name, x, z) { return this.chCell(name, this.cellI(x), this.cellJ(z)); }
  levelOf(id) { return this.levelById[id]; }
  clarityOf(id) { return this.clarityById[id] || 2.6; }
  cdomOf(id) { return this.cdomById[id] || 0; } // d2 water: 0 where the release gives the lake no colour
  // water clarity (Secchi depth) at a point: that of the water cell there, or the nearest within r cells
  clarityAt(x, z, r = 3) {
    const ci = this.cellI(x), cj = this.cellJ(z);
    let bestD = Infinity, best = 0;
    for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) { const id = this.lakeCell(ci + di, cj + dj); if (!id) continue; const d = di * di + dj * dj; if (d < bestD) { bestD = d; best = id; } }
    return this.clarityOf(best);
  }

  inBounds(x, z, margin = 0) {
    return x > this.minX + margin && x < this.maxX - margin && z > this.minZ + margin && z < this.maxZ - margin;
  }

  lakeName(id) {
    const l = id > 0 ? this.lakes[id - 1] : null;
    if (!l) return null;
    return l.displayName || l.name || null;
  }

  toLatLon(x, z) {
    const p = this.meta.proj;
    return { lat: p.lat0 - z / p.mPerDegLat, lon: p.lon0 + x / p.mPerDegLon };
  }
  fromLatLon(lat, lon) {
    const p = this.meta.proj;
    return { x: (lon - p.lon0) * p.mPerDegLon, z: -(lat - p.lat0) * p.mPerDegLat };
  }
}
