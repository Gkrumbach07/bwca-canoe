// Co-op: a friend in an outfitter's store, in winter: seen standing on its floor and its porch, and never in your way at the
// door. Two browsers, pictures from the host's.   node scripts/coop/store.mjs --ep 25 --doy 25 --out dir
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const APP = process.env.APP || 'http://localhost:5293';
const RELAY = process.env.RELAY || 'ws://localhost:8793';
const OUT = path.resolve(arg('out', 'coop-store-out'));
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


const EP = Number(arg('ep', 25)), DOY = Number(arg('doy', 25));
try {
  const start = async (ep) => { const g = window.__game, t = g.title; t.setPick('sandbox'); await t.newSeason(g.world.entryPoints.find((e) => e.ep === ep), { confirm: false }); };
  const A = await openGame('host');
  await A.evaluate(start, EP);
  await until(A, () => window.__game.title.state === 'game' && !window.__game.player.teleporting, null, 120000);
  await until(A, (n) => !!window.__game.props.storeLayout(n), EP, 120000);
  await A.evaluate((d) => { const g = window.__game; g.day.setClock(2026, d, 11); if (g.weather) { g.weather.set('clear'); g.weather._strikeIn = 1e9; } if (g.outfitter.open) g.outfitter.hide(); }, DOY);
  const code = await A.evaluate(() => window.__game.coop.invite({ name: 'Host', shirt: 2 }));
  const B = await openGame('guest', `&join=${code}`);
  await until(B, () => { const c = document.getElementById('coop-card'); return c && !c.hidden && document.getElementById('coop-code'); });
  await B.fill('#coop-name', 'Ada');
  await B.click('#coop-go');
  await until(B, () => window.__game.coop.role === 'guest' && window.__game.title.state === 'game' && !window.__game.player.teleporting, null, 120000);
  await until(A, () => window.__game.coop.remotes.size === 1);
  await until(B, (n) => !!window.__game.props.storeLayout(n), EP, 120000);
  await sleep(6000);
  // set down at (a, b) of the store's frame, facing (da, db)
  const put = (p, a, b, da, db) => p.evaluate(({ EP, a, b, da, db }) => {
    const g = window.__game, L = g.props.storeLayout(EP), A = L.axes.a, B = L.axes.b, w = (u, v) => [L.centre.x + A.x * u + B.x * v, L.centre.z + A.z * u + B.z * v];
    g.outfitter.arrival = null; if (g.outfitter.open) g.outfitter.hide(); const n = g.hud.paper, c = n && g.hud.papers.get(n); if (c) c(); if (n && g.hud.paper === n) g.hud.closePaper(n);
    const [x, z] = w(a, b); let ok = false;
    for (const q of [[5.5, 7], [-5.5, 7], [6, 0], [-6, 0], [0, -8]]) { const [hx, hz] = w(...q); ok = g.player.standAt({ x, z, heading: Math.atan2(-(A.z * da + B.z * db), A.x * da + B.x * db), drop: { x: hx, z: hz, heading: 0 } }); if (ok) break; } // (the hull set down on the yard's land)
    g.chase.setMode('third'); g.chase.snap(); return { ok, floor: +(g.player.altitude - L.floorY).toFixed(3), day: g.day.date, snow: +(g.day.season.snow || 0).toFixed(2) };
  }, { EP, a, b, da, db });
  const shot = async (name, from, look, fov = 62) => {
    await A.evaluate(({ EP, from, look, fov }) => { const g = window.__game, T = g.THREE, L = g.props.storeLayout(EP), A = L.axes.a, B = L.axes.b, w = ([a, y, c]) => new T.Vector3(L.centre.x + A.x * a + B.x * c, L.floorY + y, L.centre.z + A.z * a + B.z * c); g.chase.focus = { pos: w(from), look: w(look) }; g.camera.fov = fov; g.camera.updateProjectionMatrix(); }, { EP, from, look, fov });
    await sleep(1200); await A.screenshot({ path: path.join(OUT, `${name}.jpg`), type: 'jpeg', quality: 85 });
    await A.evaluate(() => { window.__game.chase.focus = null; });
  };
  const friend = () => A.evaluate((EP) => { const g = window.__game, L = g.props.storeLayout(EP), r = [...g.coop.remotes.values()][0], q = r.person, dx = q.x - L.centre.x, dz = q.z - L.centre.z, A = L.axes.a, B = L.axes.b; let foot = null; if (q.group) { const v = new g.THREE.Vector3(); q.group.getWorldPosition(v); foot = +(v.y - L.floorY).toFixed(3); } return { a: +(dx * A.x + dz * A.z).toFixed(2), b: +(dx * B.x + dz * B.z).toFixed(2), y: Number.isFinite(q.y) ? +(q.y - L.floorY).toFixed(3) : null, foot, hidden: !!q.hidden }; }, EP);
  log('host', await put(A, 0.1, 2.3, 0, -1)); log('guest', await put(B, -0.1, 0.4, 0, 1)); await sleep(2500);
  const f1 = await friend(); result('the friend stands on the floor where they are', Math.hypot(f1.a + 0.1, f1.b - 0.4) < 0.4 && Math.abs(f1.y ?? f1.foot ?? 9) < 0.08, f1);
  await shot('s1-room', [-0.25, 1.65, 3.5], [0, 1.1, -2], 66);
  await put(B, -1.6, 4.9, 0.2, 1); await sleep(2500);
  const f2 = await friend(); result('and on the porch', Math.hypot(f2.a + 1.6, f2.b - 4.9) < 0.4 && Math.abs((f2.y ?? f2.foot ?? 9) + 0.04) < 0.08, f2);
  await shot('s2-front', [2.6, 2.2, 12.5], [-0.3, 1.7, 0], 52);
  await shot('s3-side', [-10.5, 2.4, 7], [-1.5, 1.7, -0.5], 52);
  // the friend in the doorway; the host walks in from the porch past them
  await put(B, -0.25, 4.1, 0, 1); await put(A, -0.25, 5.4, 0, -1); await sleep(2000);
  const f3 = await friend(); result('the friend stands in the doorway', Math.hypot(f3.a + 0.25, f3.b - 4.1) < 0.5, f3);
  await shot('s4-door', [2.0, 1.7, 8.5], [-0.3, 1.2, 4], 56);
  const w = await A.evaluate(async (EP) => { const g = window.__game, p = g.player, L = g.props.storeLayout(EP), B = L.axes.b, h = Math.atan2(B.z, -B.x); p.input.down.add('KeyW'); let b = 9; for (let i = 0; i < 80 && b > 2.6; i++) { g.chase.viewYaw = g.chase.forwardYaw = h; await new Promise((r) => setTimeout(r, 100)); b = (p.x - L.centre.x) * B.x + (p.z - L.centre.z) * B.z; } p.input.down.clear(); return { b: +b.toFixed(2) }; }, EP);
  result('the host walks in at the door past the friend', w.b < 2.7, w);
} catch (e) { log('ERROR', e && e.stack || e); results.push({ name: 'run', pass: false, error: String(e) }); }
finally {
  writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(results, null, 2));
  for (const b of browsers) await b.close().catch(() => {});
  log(`${results.filter((r) => r.pass).length}/${results.length} passed`);
}
if (!results.length || results.some((r) => !r.pass)) { process.exitCode = 1; console.log('FAILED:', results.filter((r) => !r.pass).map((r) => r.name).join(' | ') || 'nothing ran'); }
