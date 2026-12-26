// Co-op: what an open inventory costs with a friend about (redraws a second, on both screens). Run as scripts/coop/share.mjs.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const APP = process.env.APP || 'http://localhost:5293';
const RELAY = process.env.RELAY || 'ws://localhost:8793';
const OUT = path.resolve(arg('out', 'coop-share-out'));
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

async function openGame(name, query = '') {
  const browser = await launch(); browsers.push(browser);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => log(`[${name}] pageerror`, e.message));
  page.on('console', (m) => { if (m.type() === 'error' || /coop/i.test(m.text())) log(`[${name}] ${m.type()}`, m.text().slice(0, 300)); });
  await page.goto(`${APP}/?relay=${encodeURIComponent(RELAY)}${query}`);
  await page.waitForFunction(() => window.__game && window.__game.coop && window.__game.title && typeof window.__game.step === 'function', null, { timeout: 240000, polling: 500 });
  log(`[${name}] game loaded`);
  return page;
}
const until = (page, fn, a, timeout = 60000) => page.waitForFunction(fn, a, { timeout, polling: 200 });
// from an action on one page to a condition on another: ms (node's wall clock, polled every 30 ms), or null
async function timed(act, page, cond, a, timeout = 15000) {
  const t0 = Date.now();
  await act();
  while (Date.now() - t0 < timeout) {
    if (await page.evaluate(cond, a)) return Date.now() - t0;
    await sleep(30);
  }
  return null;
}

try {
  // --- the host: Sandbox, Lake One, on foot at the campsite nearest the basin, the trip open ----------------------------
  const A = await openGame('host');
  await A.evaluate(async () => {
    const g = window.__game, t = g.title;
    const ep = g.world.entryPoints.find((e) => e.name === 'Lake One') || g.world.entryPoints[0];
    t.setPick('sandbox');
    await t.newSeason(ep, { confirm: false });
  });
  await until(A, () => window.__game.title.state === 'game' && !window.__game.player.teleporting);
  await sleep(1500);
  const site = await A.evaluate(async () => {
    const g = window.__game;
    g.outfitter.arrival = null; if (g.outfitter.open) g.outfitter.hide();
    const sites = g.world.campsites.slice().sort((a, b) => Math.hypot(a.x + 20900, a.z - 19400) - Math.hypot(b.x + 20900, b.z - 19400));
    const s = sites[0];
    await g.player.teleport(s.x, s.z);
    g.outfitter.arrival = null; if (g.outfitter.open) g.outfitter.hide();
    g.day.setClock(2026, 190, 17.5); g.day.running = true; // a July evening, dry
    return { x: s.x, z: s.z, name: s.name || null };
  });
  log('[host] site', site);
  await until(A, (s) => { const c = window.__game.camp.nearestSite(s.x, s.z, 80, true); return !!(c && c.layout); }, site, 60000);
  const L = await A.evaluate((s) => {
    const g = window.__game, c = g.camp.nearestSite(s.x, s.z, 80, true), F = c.layout.fire, P = c.layout.pad;
    const p = g.player, a = Math.atan2(P.x - F.x, P.z - F.z);
    // on foot by the ring, the canoe on the ground 6 m off toward the water (where the player came from)
    const ok = p.standAt({ x: F.x + 2.2, z: F.z + 0.4, heading: 0, drop: { x: F.x + Math.sin(a + Math.PI) * 6, z: F.z + Math.cos(a + Math.PI) * 6, heading: 0 } })
      || p.standAt({ x: F.x + 2.2, z: F.z + 0.4, heading: 0, drop: { x: F.x + 3, z: F.z + 3, heading: 0 } });
    g.chase.snap && g.chase.snap();
    return { ok, key: g.camp.registry.key(c), fire: { x: F.x, z: F.z, y: F.y }, pad: { ...P } };
  }, site);
  log('[host] at the ring', L);
  const code = await A.evaluate(() => window.__game.coop.invite({ name: 'Gage', shirt: 2 }));
  log('[host] trip open, code', code);

  // --- the guest: the link, a name, Join ------------------------------------------------------------------------------
  const B = await openGame('guest', `&join=${code}`);
  await until(B, () => { const c = document.getElementById('coop-card'); return c && !c.hidden && document.getElementById('coop-code'); });
  await B.fill('#coop-name', 'Ada');
  await B.click('.coop-card .swatch[data-shirt="4"]');
  await B.click('#coop-go');
  await until(B, () => window.__game.coop.role === 'guest' && window.__game.title.state === 'game' && !window.__game.player.teleporting, null, 120000);
  await until(A, () => window.__game.coop.remotes.size === 1);
  await until(B, () => window.__game.coop.remotes.size === 1);
  const ids = { host: await A.evaluate(() => window.__game.coop.id), guest: await B.evaluate(() => window.__game.coop.id) };
  log('joined', ids);
  await until(B, (s) => { const c = window.__game.camp.nearestSite(s.x, s.z, 80, true); return !!(c && c.layout); }, site, 60000);
  const gOk = await B.evaluate((L) => {
    const g = window.__game, p = g.player, F = L.fire;
    if (g.outfitter.open) g.outfitter.hide();
    const ok = p.standAt({ x: F.x - 1.6, z: F.z + 0.8, heading: Math.PI / 2, drop: { x: F.x - 3, z: F.z - 4, heading: 0 } }) || p.standAt({ x: F.x - 1.6, z: F.z + 0.8, heading: Math.PI / 2, drop: { x: F.x - 1, z: F.z + 3, heading: 0 } });
    g.chase.snap && g.chase.snap();
    return { ok, mode: p.mode, x: p.x, z: p.z };
  }, L);
  log('[guest] at the ring', gOk);
  await sleep(2500);
  const pubs = await Promise.all([A.evaluate(() => window.__game.coopShare.stats()), B.evaluate(() => window.__game.coopShare.stats())]);
  log('pubs', JSON.stringify(pubs.map((s) => ({ out: s.pubOut, in: s.pubIn, friends: s.friends }))));

  // --- the measure: the book open on the pack on both screens, a pack each set down, then what each second costs
  const instrument = (p) => p.evaluate(async () => {
    const g = window.__game, L = (window.__lag = { builds: 0, renderMs: 0, long: 0, longMs: 0, maxGap: 0, diffs: {}, moves: [] });
    const s = g.coopShare, send = g.coop.send.bind(g.coop); let last = null;
    g.coop.send = (m) => { if (m.t === 'pub') { if (last) for (const k of Object.keys(m)) if (JSON.stringify(m[k]) !== JSON.stringify(last[k])) { L.diffs[k] = (L.diffs[k] || 0) + 1; if (k === 'c') L.last = m.c.filter((q, i) => JSON.stringify(q) !== JSON.stringify(last.c[i])).slice(0, 2).map((q) => `${q.item}:${JSON.stringify(q.grid.map((e) => e.data)).slice(0, 160)}`); } last = JSON.parse(JSON.stringify(m)); } return send(m); };
    new MutationObserver((ms) => { if (ms.some((m) => [...m.addedNodes].some((n) => n.classList && n.classList.contains('mn-body')))) L.builds++; }).observe(document.body, { childList: true, subtree: true });
    void s;
  });
  const snap = (p) => p.evaluate(() => { const L = window.__lag, n = window.__game.coopShare.n; return { builds: L.builds, pubOut: n.pubOut, pubIn: n.pubIn, diffs: { ...L.diffs }, last: L.last }; });
  const during = async (name, act, ms = 5000) => {
    const a = [await snap(A), await snap(B)]; await act(); await sleep(ms);
    const b = [await snap(A), await snap(B)];
    log(name, JSON.stringify(['host', 'guest'].map((w, i) => ({ w, builds: b[i].builds - a[i].builds, pubOut: b[i].pubOut - a[i].pubOut, pubIn: b[i].pubIn - a[i].pubIn, diffs: b[i].diffs, last: b[i].last }))));
    return b.map((q, i) => q.builds - a[i].builds);
  };
  await instrument(A); await instrument(B);
  for (const [p, k] of [[A, 0.5], [B, -0.5]]) await p.evaluate(({ L, k }) => { const g = window.__game, inv = g.inventory, c = inv.containers.find((q) => /^pack/.test(q.item) && q.where !== 'in'); inv.setDown(c.id, { x: L.fire.x + k, z: L.fire.z + 1.8, heading: 0.3 }, { force: true }); window.__pack = c.id; g.player.x = L.fire.x + k; g.player.z = L.fire.z + 0.9; }, { L, k });
  await sleep(1000);
  for (const p of [A, B]) await p.keyboard.press('i');
  await sleep(2500);
  await A.screenshot({ path: path.join(OUT, 'book.png') });
  const quiet = await during('quiet, both books open', async () => {});
  // a wet stick drying, a fire burning, a pot on: what a camp has in the evening
  const lit = await A.evaluate((L) => {
    const g = window.__game, inv = g.inventory, ch = g.chores || g.camp.chores, site = g.camp.registry.site(L.key), w = inv.cont(window.__pack);
    const b = ch.fuelBin(L.key, site); ch.grate(L.key, site);
    for (let i = 0; i < 6; i++) inv.put(b, 'wood:branch', { quiet: true });
    b.at.armed = true; inv.emit('items');
    const r = inv.setDown ? inv.put(w, 'wood:branch', { qty: 1, data: { wet: 5 } }) : null;
    return { wet: !!r, armed: true };
  }, L);
  log('a fire and a wet branch', JSON.stringify(lit));
  await sleep(3000);
  const drying = await during('a wet stick drying in the host’s pack on the ground', async () => {});
  // the guest moves a thing about its own pack while the host looks
  const mv = await B.evaluate(async () => {
    const inv = window.__game.inventory, c = inv.cont(window.__pack), out = []; const e = c.grid.find((q) => !q.box && !q.fixed); if (!e) return null;
    for (let i = 0; i < 12; i++) { const t = performance.now(); outer: for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if ((x !== e.x || y !== e.y) && inv.move(c.id, e.uid, c.id, x, y, e.rot)) break outer; await new Promise((r) => setTimeout(r, 0)); out.push(performance.now() - t); await new Promise((r) => setTimeout(r, 300)); }
    return out.map((v) => Math.round(v * 10) / 10);
  });
  log('guest moves, ms each to redrawn', JSON.stringify(mv));
  const cost = await A.evaluate(() => { const t = performance.now(); for (let i = 0; i < 20; i++) window.__game.inventory.emit('items'); return new Promise((r) => setTimeout(() => { const a = performance.now(); const el = document.querySelector('.mn-body'); r({ grids: document.querySelectorAll('.ct').length, cells: document.querySelectorAll('.mn-body *').length, emits: a - t, open: !!el }); }, 100)); });
  log('cost', JSON.stringify(cost));
  // a drag held by the mouse on the host while the friend's things change: does the press survive a redraw
  result('quiet: no redraws', quiet.every((n) => n <= 2), { quiet });
  result('drying: a friend’s book is not rebuilt', drying[1] <= 3 && drying[0] <= 3, { drying });
} catch (e) { log('ERROR', e.stack); process.exitCode = 1; } finally { for (const b of browsers) await b.close().catch(() => {}); }
writeFileSync(path.join(OUT, 'lag.json'), JSON.stringify(results, null, 1));
if (results.some((r) => !r.pass)) process.exitCode = 1;
