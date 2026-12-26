// The screens looked at, one picture each: title, store, pack, journal, map, a lake's card, a place's name, pause.
//   node scripts/ink-look.mjs --out out-ink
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
  await P.goto(`${APP}/?map=${MAP}`);
  await until(() => window.__game && window.__game.title && typeof window.__game.step === 'function', null, 240000);
  log('loaded', await P.evaluate(() => { const w = window.__game.world; return { cell: w.cell, x: [w.minX, w.maxX], sites: w.campsites.length, baked: w.meta.source.baked }; }));
  await shot('0-title');
  await P.evaluate(async () => { const g = window.__game, ep = g.world.entryPoints.find((e) => e.ep === 30); g.title.setPick('sandbox'); await g.title.newSeason(ep, { confirm: false }); });
  await until(() => window.__game.title.state === 'game' && !window.__game.player.teleporting);
  const jpg = async (n) => { await P.screenshot({ path: path.join(OUT, `${n}.jpg`), quality: 85, type: 'jpeg' }); log('shot', n); };
  await sleep(2500); await jpg('1-arrived'); await calm();
  await P.evaluate(() => { const g = window.__game; g.day.setClock(2026, 190, 10.5); g.day.running = true; }); await sleep(3000); await jpg('2-store');
  log('fonts', await P.evaluate(async () => { await document.fonts.ready; return ['700 20px Jost', '500 20px Caveat'].map((f) => [f, document.fonts.check(f)]); }));
  const key = async (k, n, wait = 1200) => { await P.keyboard.press(k); await sleep(wait); await jpg(n); };
  const J = (f, n, w = 1400) => P.evaluate(f).then(() => sleep(w)).then(() => jpg(n));
  await J(() => window.__game.journal.show('pack'), '3-pack');
  await J(() => window.__game.journal.show('journal'), '4-journal');
  await J(() => window.__game.journal.showMap(), '5-map', 4000);
  await J(() => { window.__game.journal.close(); const o = window.__game.outfitter; o.show(o.nearest(window.__game.player.x, window.__game.player.z).l); }, '5b-counter', 1800);
  await P.evaluate(() => window.__game.outfitter.hide()); await sleep(600);
  await P.evaluate(async () => { const g = window.__game, W = g.world, l = W.lakes.filter((q) => q && q.name === 'Moose Lake').sort((a, b) => b.cells - a.cells)[0] || W.lakes.filter((q) => q && q.name).sort((a, b) => b.cells - a.cells)[3]; let b = null; for (let a = 0; a < 500; a++) { const r = a * 3, x = l.cx + Math.cos(a) * r, z = l.cz + Math.sin(a) * r; if (W.lakeIdAt(x, z) === l.id && W.shoreAt(x, z) < -14) { b = { x, z }; break; } } b = b || { x: l.cx, z: l.cz }; await g.player.teleport(b.x, b.z); }); await calm();
  await until(() => document.querySelector('#arrive.show'), null, 15000).catch(() => log('no card')); await sleep(900); await jpg('6-lake-card');
  await sleep(9000); await jpg('7-paddling');
  await P.evaluate(() => { const g = window.__game, h = document.getElementById('hint'), c = document.getElementById('catch'), pl = document.getElementById('place'); document.getElementById('place-kicker').textContent = 'Day 1 · 10:40 am'; document.getElementById('place-name').textContent = 'Split Rock'; document.getElementById('place-sub').textContent = 'two halves of one boulder, a canoe’s width apart'; pl.classList.add('show'); if (h) { h.innerHTML = '<span class="words">Hold <kbd>Shift</kbd> to paddle harder</span>'; h.classList.add('show'); } }); await sleep(350); await jpg('8-place');
  await P.evaluate(() => { document.getElementById('place').classList.remove('show'); }); await P.keyboard.press('Escape'); await sleep(1200); await jpg('9-pause');
  log('errors', errs.length, JSON.stringify(errs.slice(0, 8)));
  result('screens open without an error', !errs.filter((e) => !/404|deprecat|GPU stall|not supported/i.test(e)).length);
} catch (e) { log('ERROR', e.stack || e.message); code = 1; }
for (const q of browsers) await q.close().catch(() => {});
await b.close(); process.exit(code || (results.some((r) => !r.pass) ? 1 : 0));
