// The small map looked at: one browser, a season at Lake One, the store, a camp, the open water, a portage; frame times.
//   node scripts/small-look.mjs --map small|big --out out-small
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const APP = process.env.APP || 'http://localhost:5293';
const RELAY = process.env.RELAY || 'ws://localhost:8793';
const OUT = path.resolve(arg('out', 'small-out'));
mkdirSync(OUT, { recursive: true });

function findPw() {
  if (process.env.PW) return process.env.PW;
  const base = path.join(homedir(), '.npm/_npx');
  for (const d of existsSync(base) ? readdirSync(base) : []) { const p = path.join(base, d, 'node_modules/playwright-core'); if (existsSync(p)) return p; }
  return 'playwright-core';
}
function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const base = path.join(homedir(), 'Library/Caches/ms-playwright');
  const shells = existsSync(base) ? readdirSync(base).filter((d) => d.startsWith('chromium_headless_shell-')).sort().reverse() : [];
  for (const s of shells) for (const d of readdirSync(path.join(base, s))) { const p = path.join(base, s, d, 'chrome-headless-shell'); if (existsSync(p)) return p; }
  return undefined;
}
const { chromium } = createRequire(import.meta.url)(findPw());
const launch = () => chromium.launch({ executablePath: findChrome(), args: ['--use-angle=metal', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const browsers = [];
const log = (...a) => console.log(new Date().toISOString().slice(11, 23), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const result = (name, pass, more = {}) => { results.push({ name, pass, ...more }); log(pass ? 'PASS' : 'FAIL', name, JSON.stringify(more)); };

const MAP = arg('map', 'small');
const errs = [];
const b = await launch(), ctx = await b.newContext({ viewport: { width: 1280, height: 800 } }), P = await ctx.newPage();
P.on('pageerror', (e) => { errs.push(e.message); log('pageerror', (e.stack || e.message).slice(0, 600)); });
P.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') { if (errs.length < 40) { errs.push(m.text().slice(0, 200)); log(m.type(), m.text().slice(0, 260)); } } });
const until = (fn, a, timeout = 120000) => P.waitForFunction(fn, a, { timeout, polling: 300 });
const shot = async (n) => { await sleep(1800); await P.screenshot({ path: path.join(OUT, `${n}.jpg`), quality: 82, type: 'jpeg' }); log('shot', n); };
const frames = () => P.evaluate(() => new Promise((r) => { const t = []; let p = performance.now(), n = 0; const f = (q) => { t.push(q - p); p = q; if (++n < 90) requestAnimationFrame(f); else { t.sort((x, y) => x - y); r({ med: +t[45].toFixed(1), p95: +t[85].toFixed(1), draws: window.__game.renderer ? window.__game.renderer.info.render.calls : null, tris: window.__game.renderer ? window.__game.renderer.info.render.triangles : null }); } }; requestAnimationFrame(f); }));
const calm = () => P.evaluate(() => { const g = window.__game; g.outfitter.arrival = null; if (g.outfitter.open) g.outfitter.hide(); });
let code = 0;
try {
  await P.goto(`${APP}/?map=${MAP}&story=0`);
  await until(() => window.__game && window.__game.title && typeof window.__game.step === 'function', null, 240000);
  log('loaded', await P.evaluate(() => { const w = window.__game.world; return { cell: w.cell, x: [w.minX, w.maxX], sites: w.campsites.length, baked: w.meta.source.baked }; }));
  await shot('0-title');
  await P.evaluate(async () => { const g = window.__game, ep = g.world.entryPoints.find((e) => e.ep === 30); g.title.setPick('sandbox'); await g.title.newSeason(ep, { confirm: false }); });
  await until(() => window.__game.title.state === 'game' && !window.__game.player.teleporting);
  await sleep(4000); await shot('1-start'); await calm();
  await P.evaluate(() => { const g = window.__game; g.day.setClock(2026, 190, 10.5); g.day.running = true; }); await shot('2-store');
  log('store', await P.evaluate(() => { const p = window.__game.player; return { x: p.x, z: p.z, mode: p.mode, y: window.__game.tiles.groundAt(p.x, p.z), shore: window.__game.world.shoreAt(p.x, p.z) }; }), await frames());
  const site = await P.evaluate(async () => { const g = window.__game, ep = g.world.entryPoints.find((e) => e.ep === 30), s = g.world.campsites.slice().sort((a, b) => Math.hypot(a.x - ep.x, a.z - ep.z) - Math.hypot(b.x - ep.x, b.z - ep.z))[1]; await g.player.teleport(s.x, s.z); return { x: s.x, z: s.z, name: s.name }; });
  await calm(); await sleep(4000); await shot('3-camp-water');
  const L = await P.evaluate((s) => { const g = window.__game, c = g.camp.nearestSite(s.x, s.z, 80, true); if (!c || !c.layout) return null; const F = c.layout.fire, p = g.player; const ok = p.standAt({ x: F.x + 2.2, z: F.z + 0.4, heading: 0, drop: { x: p.x, z: p.z, heading: 0 } }); g.chase.snap && g.chase.snap(); return { ok, F, shore: g.world.shoreAt(F.x, F.z) }; }, site);
  log('camp', site, L); await shot('4-camp'); log('frames', await frames());
  await P.evaluate(async () => { const g = window.__game, W = g.world, ep = W.entryPoints.find((e) => e.ep === 30), l = W.lakes[ep.lake - 1]; let best = null; for (let a = 0; a < 400; a++) { const r = (100 + a * 6) * (W.cell / 10), x = ep.x + Math.cos(a * 0.7) * r, z = ep.z + Math.sin(a * 0.7) * r; if (W.lakeIdAt(x, z) !== ep.lake) continue; const s = W.shoreAt(x, z); if (!best || s < best.s) best = { x, z, s }; } await g.player.teleport(best.x, best.z); });
  await calm(); await sleep(4000); await shot('5-lake'); log('lake', await frames());
  await P.keyboard.down('w'); await sleep(6000); await shot('6-paddling');
  log('speed', await P.evaluate(() => new Promise((r) => { const p = window.__game.player, x = p.x, z = p.z, t = performance.now(); setTimeout(() => r({ mps: +(Math.hypot(p.x - x, p.z - z) / ((performance.now() - t) / 1000)).toFixed(2), mode: p.mode }), 4000); }))); await P.keyboard.up('w');
  await P.keyboard.press('m'); await shot('7-map'); await P.keyboard.press('Escape'); await sleep(500);
  log('tiles', await P.evaluate(() => { const t = window.__game.tiles; return { fine: t.tiles.size, ready: [...t.tiles.values()].filter((e) => e.state === 'ready').length, heap: Math.round(performance.memory.usedJSHeapSize / 1e6) }; }));
  const pt = await P.evaluate(async () => { const g = window.__game, W = g.world, p = g.player, q = W.portages.filter((q) => q.launch && q.launch.length > 1 && !q.launch.some((l) => l.road)).sort((a, b) => Math.hypot(a.launch[0].x - p.x, a.launch[0].z - p.z) - Math.hypot(b.launch[0].x - p.x, b.launch[0].z - p.z))[0]; await p.teleport(q.launch[0].x, q.launch[0].z); return { name: q.name, len: q.lengthM, rods: q.rods }; });
  await calm(); await sleep(3000); log('portage', pt); await shot('8-portage');
} catch (e) { log('FAILED', e.stack || e); code = 1; await P.screenshot({ path: path.join(OUT, 'failed.jpg'), type: 'jpeg' }).catch(() => {}); }
log('errors', errs.length); writeFileSync(path.join(OUT, 'errors.json'), JSON.stringify(errs, null, 1));
await b.close(); process.exit(code);
