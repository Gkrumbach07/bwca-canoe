#!/usr/bin/env node
// Every outfitter on the edge of the Boundary Waters and every job it gives a legitimate one (the owner, 2026-12-28:
// "the first night task it gives you puts you into Burntside which says, oh, you're not in the boundary waters. Not
// ideal ... on the edge ... making sure like the first task is all legit"). Plain node on the game's own modules (no
// Vite, no browser, light enough for any machine that has the map data):
//
//   node scripts/outfitters-check.mjs [--map small|big] [--ep 6,12] [--seeds 24] [--table] [--json out.json]
//
// Both maps by default. For each of the fourteen outfitters:
//   edge      from its own dock, by water and the portages, the first wild water (edge.js zone 1) lies within EDGE.km of
//             paddling and EDGE.carries carries, EDGE.rods rods in all; its dock is on its entry record's own water
//             (the board counts its portages from there)
//   starter   it has a first night (starter.js route); the site is in the wilderness, not the band; the way there starts
//             at the dock, is as long as it says, is within FIRST; the notice is written (tasks.js makeKind, which refuses a place past the
//             edge); and no part of its way there puts the notice up (edge.js EdgeWatch, walked along it)
//   boards    over --seeds seasons and DAYS (May to October): each notice pinned is in place by tasks.js pastNotice, its
//             own exact spots are checked here again off the table (a campsite wild, a portage touching the wild), and
//             the way to it and back fits in the days it gives you at DAY_KM a day
// Exit 1 on any failure.
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const has = (k) => process.argv.includes(`--${k}`);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), DATA = path.join(ROOT, 'public/data/');
if (!fs.existsSync(`${DATA}index.json`)) { console.error('no map data in public/data'); process.exit(2); }
if (!arg('map', null)) { // each map in a process of its own (scale.js is set once)
  let bad = 0;
  for (const m of ['small', 'big']) { const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), ...process.argv.slice(2), '--map', m], { stdio: 'inherit' }); if (r.status) bad = 1; }
  process.exit(bad);
}
const SMALL = arg('map') === 'small', SEEDS = Number(arg('seeds', 24)), only = arg('ep', null) ? new Set(arg('ep').split(',').map(Number)) : null;

export const EDGE_MAX = { km: 4.5, carries: 1, rods: 150 };
export const FIRST = { km: 7, carries: 2, rods: 150 };
const DAY_KM = 20;                                        // a day's paddling (tasks.js KM_PAY: 20-25)
const DAYS = [135, 150, 172, 195, 220, 245, 262, 280, 295]; // mid-May to late October

// --- the game's modules in node: JSON and CSS imports, import.meta.env, files by fetch -----------------------------------
registerHooks({
  resolve(spec, ctx, next) {
    if (/\.(css|svg|webp)(\?.*)?$/.test(spec)) return { url: 'data:text/javascript,export default ""', shortCircuit: true };
    return next(spec, ctx);
  },
  load(url, ctx, next) {
    if (url.startsWith('file:') && url.endsWith('.json')) return { format: 'module', source: `export default ${fs.readFileSync(fileURLToPath(url), 'utf8')}`, shortCircuit: true };
    if (url.startsWith('file:') && url.includes('/src/') && url.endsWith('.js')) return { format: 'module', source: fs.readFileSync(fileURLToPath(url), 'utf8').replaceAll('import.meta.env', '({ BASE_URL: "/", PROD: false, DEV: false })').replaceAll('import.meta.glob(', '(() => ({}))('), shortCircuit: true };
    return next(url, ctx);
  },
});
globalThis.fetch = async (u) => { const s = String(u), f = s.startsWith('file:') ? fileURLToPath(s) : s; try { return new Response(fs.readFileSync(f)); } catch { return new Response(null, { status: 404 }); } };
globalThis.window = { __game: {}, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) };
// (a page that draws nothing: what the modules touch as they load)
const any = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? function* () {} : k === 'then' ? undefined : any), apply: () => any, construct: () => any, set: () => true });
globalThis.document = { addEventListener() {}, visibilityState: 'visible', getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: () => any, createElementNS: () => any, head: any, body: any, documentElement: any };
globalThis.location = { search: '', origin: 'http://localhost', href: 'http://localhost/' };
const mem = new Map(); globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k), key: (i) => [...mem.keys()][i] ?? null, get length() { return mem.size; } };
globalThis.BroadcastChannel = undefined;
globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const src = (f) => (has('trace') && console.error('import', f), import(pathToFileURL(path.join(ROOT, 'src', f)).href));
const quiet = console.warn; console.warn = (...a) => { if (!/localStorage|document/.test(String(a[0]) + String(a[1]))) quiet(...a); };

(await src('scale.js')).setScale(SMALL);
const { KM, HS } = await src('scale.js');
const { World } = await src('world.js');
const E = await src('edge.js');
const OF = await src('outfitters.js');
const TK = await src('tasks.js');
for (const f of ['task-kinds.js', 'photo.js', 'chores.js', 'npcs.js']) await src(f);
const T2 = await src('task-kinds-2.js');
const { starter } = await src('starter.js');
const world = await World.load(() => {}, DATA);
E.EDGE.ready || (console.error('edge.bin did not load'), process.exit(2));
if (!OF.placesFor(world)) { console.error('outfitter-places.json is not for this release'); process.exit(2); }

// the far field, as the game holds it all along (the clue writer finds a site's lake in it)
const F = world.far, gunzip = async (u) => { const r = await fetch(u); return r.ok ? new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : null; };
for (let fy = 0; fy < F.nty; fy++) for (let fx = 0; fx < F.ntx; fx++) { const b = await gunzip(world.farUrl(fx, fy)); if (b) world.setFar(fx, fy, b); }

// --- the ways by water ---------------------------------------------------------------------------------------------------
// The water in cells of two of the release's (20 m of the real country), any water in one making it water; every portage an
// edge between its two ends. A bucket queue (Dial) over whole tenths of a cell. effort: the paddling, a carry 1.8 km and
// three times its length (scripts/r2-starter-routes.mjs). far(x, z) → { km, carries, rods } to the water nearest a spot.
const C2 = 2, step = world.cell * C2, W2 = Math.ceil(world.width / C2), H2 = Math.ceil(world.height / C2), kmCell = (step / KM);
const wet = new Uint8Array(W2 * H2);
{
  const T = world.tile, hl = world.halo, side = world.side, n = side * side;
  for (let ty = 0; ty < world.nty; ty++) for (let tx = 0; tx < world.ntx; tx++) {
    if (!world.tileHasWater(tx, ty)) continue;
    const b = await gunzip(world.tileUrl(tx, ty)); if (!b) continue;
    const lake = new Uint16Array(b, n * 2, n);
    for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) if (lake[(j + hl) * side + i + hl]) wet[(((ty * T + j) / C2) | 0) * W2 + (((tx * T + i) / C2) | 0)] = 1;
  }
}
const ci = (x) => Math.floor((x - world.originX) / step), cj = (z) => Math.floor((z - world.originZ) / step);
const cx = (k) => world.originX + ((k % W2) + 0.5) * step, cz = (k) => world.originZ + (((k / W2) | 0) + 0.5) * step;
function snap(x, z, r = 8, ok = null) {
  let best = -1, bd = Infinity; const a = ci(x), b = cj(z);
  for (let j = Math.max(0, b - r); j <= Math.min(H2 - 1, b + r); j++) for (let i = Math.max(0, a - r); i <= Math.min(W2 - 1, a + r); i++) {
    const k = j * W2 + i, d = (i - a) ** 2 + (j - b) ** 2; if (d < bd && wet[k] && (!ok || ok(k))) { bd = d; best = k; }
  }
  return best;
}
const EDGES = new Map();
world.portagesPublic().forEach((p, i) => {
  // (a road end is not water: its trail is walked from the lot)
  if (!p.launch || p.launch.some((l) => l.road)) return;
  const a = snap(p.launch[0].x, p.launch[0].z), b = snap(p.launch[1].x, p.launch[1].z); if (a < 0 || b < 0 || a === b) return;
  const km = p.lengthM / KM, e = { i, rods: p.rods || Math.round((km * 1000) / 5.03), cost: Math.round(((1.8 + 3 * km) / kmCell) * 10) };
  for (const [u, v] of [[a, b], [b, a]]) { if (!EDGES.has(u)) EDGES.set(u, []); EDGES.get(u).push({ ...e, v }); }
});
const LIMIT = Math.round((90 / kmCell) * 10);
function ways(x, z) {
  const s = snap(x, z), dist = new Int32Array(W2 * H2).fill(0x7fffffff), prev = new Int32Array(W2 * H2).fill(-1), carry = new Map(), Q = [];
  if (s < 0) return null;
  const put = (k, d, from, e = null) => { if (d >= dist[k] || d > LIMIT) return; dist[k] = d; prev[k] = from; if (e) carry.set(k, e); else carry.delete(k); (Q[d] || (Q[d] = [])).push(k); };
  put(s, 0, -1);
  let wild = -1;
  for (let d = 0; d < Q.length; d++) { const L = Q[d]; if (!L) continue; for (let q = 0; q < L.length; q++) {
    const k = L[q]; if (dist[k] !== d) continue;
    if (wild < 0 && E.zoneAt(cx(k), cz(k)) === E.ZONE.WILD) wild = k;
    const i = k % W2, j = (k / W2) | 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { if ((!a && !b) || i + a < 0 || j + b < 0 || i + a >= W2 || j + b >= H2) continue; const m = k + b * W2 + a; if (wet[m]) put(m, d + (a && b ? 14 : 10), k); }
    for (const e of EDGES.get(k) || []) put(e.v, d + e.cost, k, e);
  } Q[d] = null; }
  const to = (k) => { if (k < 0 || dist[k] === 0x7fffffff) return null; let km = 0, carries = 0, rods = 0; const pts = []; for (let q = k; q >= 0; q = prev[q]) { pts.push([cx(q), cz(q)]); if (prev[q] < 0) break; const e = carry.get(q); if (e) { carries++; rods += e.rods; } else km += Math.hypot(cx(q) - cx(prev[q]), cz(q) - cz(prev[q])) / KM; } return { km: +km.toFixed(2), carries, rods, pts: pts.reverse() }; };
  return { wild: to(wild), far: (qx, qz, r = 12) => to(snap(qx, qz, r, (k) => dist[k] < 0x7fffffff)) };
}

// --- the outfitters, their boards --------------------------------------------------------------------------------------------
const at = (e) => { const pl = OF.placeOf(e.ep, world); return { ep: e.ep, name: OF.outfitterName(e), place: e.name, x: pl.dock.x, z: pl.dock.z, epX: e.x, epZ: e.z, store: pl.store, door: pl.door, lake: e.lake, outfitter: true, host: e.ep }; };
const landings = world.entryPoints.filter((e) => OF.isOutfitter(e.ep)).map(at);
const day = { year: 2026, doy: 172, hours: 9 };
const player = { x: 0, z: 0, mode: 'paddle' };
function tasksFor(seed) {
  const T = new TK.Tasks(world, { add() {}, remove() {} }, player);
  T.seed = seed; T.attach({ day, outfitter: { landings } }); T.leanOf = (ep) => OF.boardLean(ep, world); T.reachOf = (ep) => OF.reachOf(ep, world);
  return T;
}
const zoneWord = (z) => ['OUT', 'wild', 'edge', 'OUT'][z];
const zoneOf = (q) => E.zoneAt(q.x, q.z);
const wildCarry = (p) => p.pts.some((q) => E.zoneAt(q[0], q[1]) === E.ZONE.WILD);
// a notice's own places, read again here off its fields: [why it is wrong] (none: it stands)
function wrong(t) {
  const out = [];
  if (typeof t.site === 'number') { const s = world.campsites[t.site]; if (!s || zoneOf(s) !== E.ZONE.WILD) out.push(`campsite ${zoneWord(s ? zoneOf(s) : 0)}`); }
  if (Number.isInteger(t.portage)) { const p = world.portages[t.portage]; if (!p || !wildCarry(p)) out.push(`portage ${p && p.name} is all outside`); }
  for (const [k, q] of [['spot', t.spot], ['at', t.at], ['target', t.target], ['station', t.station], ...(t.dams || []).map((d) => ['dam', d]), ...(t.pts || []).map((d) => ['pt', d])]) {
    if (!q || !Number.isFinite(q.x)) continue;
    const z = zoneOf(q); if (z === E.ZONE.WILD || (Number.isInteger(t.portage) && z === E.ZONE.DOOR)) continue;
    out.push(`${k} ${zoneWord(z)}`);
  }
  return out;
}
const lakeSpot = (id) => { const l = world.lakes[(id || 0) - 1]; return l ? { x: l.cx, z: l.cz } : null; };
const placeWord = (t) => [typeof t.site === 'number' ? world.campsites[t.site] : null, t.spot, t.at, t.target, t.station, (t.dams || [])[0], t.kind === 'fetch' ? landings.find((l) => l.ep === t.to) || world.entryPoints.find((e) => e.ep === t.to) : null, lakeSpot(t.lakeId || t.lakeHint || (t.target && t.target.lake))].find((q) => q && Number.isFinite(q.x)) || null;

const bad = [], rows = [], notes = [], row0 = (a, b) => notes.push(`${a}: ${b}`);
const fail = (ep, what) => { bad.push(`${ep} ${OF.outfitterName(ep)}: ${what}`); };
starter.t = { world, tasks: tasksFor(1) }; starter.state = { offered: {}, answered: {}, taken: {} };
T2.attachTaskKinds2({ tasks: starter.t.tasks, starter });
for (const L of landings) {
  if (only && !only.has(L.ep)) continue;
  const row = { ep: L.ep, name: L.name, lake: world.lakeName(L.lake), dock: zoneWord(zoneOf(L)) }, R = ways(L.x, L.z), T0 = starter.t.tasks;
  rows.push(row);
  if (!R) { fail(L.ep, 'no water at the dock'); continue; }
  // edge
  row.wild = R.wild && { km: R.wild.km, carries: R.wild.carries, rods: R.wild.rods };
  if (!R.wild) fail(L.ep, 'no way by water into the wilderness');
  else if (R.wild.km > EDGE_MAX.km || R.wild.carries > EDGE_MAX.carries || R.wild.rods > EDGE_MAX.rods) fail(L.ep, `the wilderness is ${R.wild.km} km and ${R.wild.carries} carries (${R.wild.rods} rods) off`);
  const own = T0.basinOf(L.lake), docks = new Set(); for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const b = await T0.peek(L.x, L.z); const id = b ? b.lakeCell(b.cellI(L.x) + i, b.cellJ(L.z) + j) : 0; if (id) docks.add(T0.basinOf(id)); }
  if (!docks.has(own)) fail(L.ep, `its dock is not on its own water (${row.lake})`);
  // starter
  const r = starter.route(L.ep);
  if (!r) fail(L.ep, 'no first night');
  else {
    const s = r.siteRec, A = s.access && s.access.landing, w = R.far(A ? A[0] : s.x, A ? A[1] : s.z), rods = r.portages.reduce((a, p) => a + p.rods, 0), z = zoneOf(s);
    row.first = { lake: r.lake, km: r.km, carries: r.portages.length, rods, site: zoneWord(z), out: r.way.filter((q) => E.zoneAt(q[0], q[1]) === E.ZONE.OUT).length };
    if (z !== E.ZONE.WILD) fail(L.ep, `the first night's site on ${r.lake} is ${zoneWord(z)}`);
    if (r.km > FIRST.km || r.portages.length > FIRST.carries || rods > FIRST.rods) fail(L.ep, `the first night is ${r.km} km, ${r.portages.length} carries, ${rods} rods`);
    if (Math.hypot(r.way[0][0] - L.x, r.way[0][1] - L.z) > 160 * Math.max(HS, 0.5)) fail(L.ep, `the first night's way starts ${Math.round(Math.hypot(r.way[0][0] - L.x, r.way[0][1] - L.z))} m from the dock`);
    if (!w) fail(L.ep, 'no way by water to the first night'); else if (w.km + w.carries * 2 > r.km + r.portages.length * 2 + 2.5) fail(L.ep, `the way to the first night is ${w.km} km and ${w.carries} carries, not ${r.km} and ${r.portages.length}`);
    const t = await T0.makeKind('starter', L.ep, 'local');
    if (!t) fail(L.ep, 'the first night’s job is refused (tasks.js pastNotice)');
    // the way paddled, the job taken: the notice stays down
    if (t) {
      T0.take(t.id); starter.state.offered[L.ep] = 0; starter.state.taken[L.ep] = t.id;
      const watch = new E.EdgeWatch({ errand: (x, y) => (T0.onErrand ? T0.onErrand(x, y) : false) || (starter.onWay ? starter.onWay(x, y) : false) });
      let up = 0; for (const [x, y] of [...r.way, ...[...r.way].reverse()]) { for (let k = 0; k < 6; k++) watch.update(0.5, { x, z: y }); if (watch.state !== 'in') up++; }
      row.first.scold = up; if (up) fail(L.ep, `“You have left the Boundary Waters” is up on the first night's way (${up} of ${r.way.length * 2} points)`);
      T0.ads.delete(t.id); delete starter.state.offered[L.ep]; delete starter.state.taken[L.ep];
    }
  }
  // boards
  const B = { pins: 0, bare: 0, outside: 0, far: 0, kinds: {} }, why = new Map(), memo = new Map();
  for (let s = 0; s < SEEDS; s++) { const T = tasksFor(1 + s * 2741); for (const doy of DAYS) {
    day.doy = doy; T.board(L.ep); await T.filling.get(L.ep);
    for (const t of T.board(L.ep)) {
      B.pins++; if (!t) { B.bare++; continue; }
      B.kinds[t.kind] = (B.kinds[t.kind] || 0) + 1;
      const w = wrong(t); if (w.length) { B.outside++; const k = `${t.kind}: ${w[0]}`; why.set(k, (why.get(k) || 0) + 1); }
      const q = placeWord(t); if (q) {
        const key = `${Math.round(q.x)}:${Math.round(q.z)}`; if (!memo.has(key)) memo.set(key, R.far(q.x, q.z, 40) || (Number.isInteger(t.portage) && world.portages[t.portage].launch.map((l) => R.far(l.x, l.z)).find(Boolean)) || null); const g = memo.get(key);
        const days = g ? (2 * (g.km + g.carries * 1.5 + (g.rods * 5.03 * 3) / 1000)) / DAY_KM : Infinity;
        if (!(days <= T.daysFor(t))) { B.far++; const k = `${t.kind} (${t.band}): ${g ? `${g.km} km, ${g.carries} carries out for ${T.daysFor(t)} days` : `no way there by water${has('table') ? ` ${t.title}, lake ${world.lakeName(t.lakeId || (t.target && t.target.lake))}#${t.lakeId || (t.target && t.target.lake)}, ${t.hops} hops, ${(Math.hypot(q.x - L.x, q.z - L.z) / KM).toFixed(1)} km, ${Math.round(q.x / HS)},${Math.round(q.z / HS)}` : ''}`}`; why.set(k, (why.get(k) || 0) + 1); }
      }
    }
    // (every notice down before the next day looked at: a board of new ones)
    T.boards = {}; T.ads.clear();
  } }
  row.board = B;
  if (B.outside) fail(L.ep, `${B.outside} of ${B.pins - B.bare} notices sent outside the wilderness`);
  if (B.far) fail(L.ep, `${B.far} notices further than their days allow`);
  if (SEEDS >= 8 && B.bare > B.pins * 0.1) fail(L.ep, `${B.bare} of ${B.pins} pins bare`);
  row.why = [...why].sort((a, b) => b[1] - a[1]).slice(0, 8);
}
// the story: each place it sends you to (story-places.json, x:z) is not past the edge, and each
// outfitter's beats (beats-by-outfitter.js) lie within 25 km of its landing
{
  const SP = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', SMALL ? 'small/story-places.json' : 'story-places.json'), 'utf8')), at = {};
  for (const [k, v] of [...Object.entries((SP.sites && SP.sites.sites) || {}), ...Object.entries((SP.resolved && SP.resolved.places) || {})]) if (v && Number.isFinite(v.x)) at[k] = v;
  const out = Object.keys(at).filter((k) => zoneOf(at[k]) === E.ZONE.OUT); row0('story places', `${Object.keys(at).length} looked at, ${out.length} past the edge${out.length ? `: ${out.join(', ')}` : ''}`);
  const B = await src('beats-by-outfitter.js');
  for (const b of B.BEATS) { const L = landings.find((l) => l.ep === b.ep), q = b.place && at[b.place]; if (L && q && Math.hypot(q.x - L.x, q.z - L.z) > 25000 * HS) fail(b.ep, `its story beat ${b.id} is ${(Math.hypot(q.x - L.x, q.z - L.z) / KM).toFixed(1)} km off`); }
}
const way = (w) => (w ? `${w.km} km${w.carries ? ` + ${w.carries} carr${w.carries > 1 ? 'ies' : 'y'} (${w.rods} r)` : ''}` : 'none');
console.log(`\n${SMALL ? 'the small map' : 'the big map'}: ${SEEDS} seasons x ${DAYS.length} days`);
for (const r of rows) {
  console.log(`${String(r.ep).padStart(3)} ${r.name.padEnd(28)} ${String(r.lake).padEnd(18)} dock ${r.dock.padEnd(4)} | to the wild ${way(r.wild).padEnd(26)} | first night ${r.first ? `${r.first.lake}, ${way(r.first)}, ${r.first.site}${r.first.out ? `, ${r.first.out} way points past the edge` : ''}${r.first.scold ? `, scolded ${r.first.scold}` : ''}` : 'none'} | board ${r.board ? `${r.board.pins} pins, ${r.board.bare} bare, ${r.board.outside} outside, ${r.board.far} too far` : ''}`);
  if (has('table') && r.why) for (const [k, n] of r.why) console.log(`       ${n} x ${k}`);
}
if (arg('json', null)) fs.writeFileSync(arg('json').replace(/(\.json)?$/, `-${SMALL ? 'small' : 'big'}.json`), JSON.stringify(rows, null, 1));
for (const n of notes) console.log(n);
for (const b of bad) console.log('FAIL', b);
console.log(bad.length ? `${bad.length} failures` : 'all pass');
process.exit(bad.length ? 1 : 0);
