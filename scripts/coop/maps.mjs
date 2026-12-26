// Co-op: the shared map sheets and waypoints (src/coop-maps.js), two browsers. Run as scripts/coop/share.mjs.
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
  const sheetsOf = (p) => p.evaluate(() => { const s = window.__game.sheets; return { mine: s.mySheets().map((q) => q.id), shown: s.ownedSheets().map((q) => q.id), lent: [...s.lent] }; });
  await sleep(1500);
  // --- maps: a sheet the host owns and the guest does not shows on the guest's map, and is still the host's alone
  await A.evaluate(() => { const g = window.__game; g.profile.ownSheet('F-1'); g.profile.changed && g.profile.changed('sheets'); });
  await sleep(1000);
  const sa = await sheetsOf(A), sb = await sheetsOf(B);
  result('1 the host’s sheet shows on the guest’s map, not owned', sb.shown.includes('F-1') && !sb.mine.includes('F-1'), { sa, sb });
  // --- a mark: M, a click on the map, "Mark for everyone"
  await B.keyboard.press('m'); await sleep(2500);
  const box = await B.evaluate(() => { const r = window.__game.hud.canvas.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await B.mouse.click(box.x + box.w * 0.62, box.y + box.h * 0.4); await sleep(500);
  const btn = await B.evaluate(() => { const b = document.getElementById('pin-mark'); return b && !b.hidden ? b.textContent : null; });
  await B.screenshot({ path: path.join(OUT, 'pin.png') });
  await B.click('#pin-mark'); await sleep(1200);
  const mapB = await B.evaluate(() => window.__game.coopMaps.stats());
  await B.screenshot({ path: path.join(OUT, 'map.png') });
  result('2 the guest marks a place on the map', btn === 'Mark for everyone' && mapB.mine.length === 1 && mapB.drawn.length === 1, { btn, mine: mapB.mine, drawn: mapB.drawn });
  const way = await A.evaluate(() => window.__game.coopMaps.stats());
  result('3 the host sees it in the game, pointing there', way.tags.length === 1 && !way.hidden && /Ada/.test(way.tags[0].words) && /mi/.test(way.tags[0].words), { tags: way.tags, all: way.all });
  await A.screenshot({ path: path.join(OUT, 'way-off.png') });
  // the camera turned to it: the flag over the place; its x where three.js puts the place
  const aim = await A.evaluate(async () => {
    const g = window.__game, w = g.coopMaps.all()[0], c = g.camera, V = c.position.clone(), q = c.quaternion.clone();
    const e = document.querySelector('#coop-ways .way'); const at = () => { const r = e.getBoundingClientRect(); return r.x + r.width / 2; };
    c.lookAt(w.x, V.y, w.z); c.updateMatrixWorld(true); g.coopMaps.update(false); const x1 = at(), cls1 = e.className;
    c.rotateY(0.2); c.updateMatrixWorld(true); g.coopMaps.update(false); const right = at(); // (turned left: it goes right)
    c.rotateY(Math.PI - 0.2); c.updateMatrixWorld(true); g.coopMaps.update(false); const cls2 = e.className;
    c.lookAt(w.x, V.y, w.z); c.rotateY(1.4); c.updateMatrixWorld(true); g.coopMaps.update(false); const cls3 = e.className;
    c.lookAt(w.x, V.y, w.z); c.rotateY(-1.4); c.updateMatrixWorld(true); g.coopMaps.update(false); const cls4 = e.className;
    c.quaternion.copy(q); c.updateMatrixWorld(true);
    return { x1, mid: innerWidth / 2, cls1, right, cls2, cls3, cls4 };
  });
  result('4 the pointer: dead ahead, beside, behind', Math.abs(aim.x1 - aim.mid) < 2 && aim.right > aim.x1 + 20 && aim.cls1 === 'way' && aim.cls2 !== 'way' && aim.cls3 === 'way right' && aim.cls4 === 'way left', aim);
  // --- the host rubs the guest's mark out; the guest leaves: the lent sheet goes
  await A.evaluate(() => { const m = window.__game.coopMaps, w = m.all()[0]; window.__game.hud.view.span = 5000; m.toggle(w.x, w.z); });
  await sleep(1000);
  const gone = [await A.evaluate(() => window.__game.coopMaps.all().length), await B.evaluate(() => window.__game.coopMaps.all().length)];
  result('5 the host rubs the mark out: gone on both', gone[0] === 0 && gone[1] === 0, { gone });
  await B.evaluate(() => window.__game.profile.ownSheet('F-39')); await sleep(1000);
  const had = (await sheetsOf(A)).lent.includes('F-39');
  await B.close(); await sleep(3000);
  const left = await sheetsOf(A);
  result('6 the guest gone: their sheets go with them', had && !left.lent.length && left.mine.includes('F-1'), { had, left });
} catch (e) { log('ERROR', e.stack); process.exitCode = 1; } finally { for (const b of browsers) await b.close().catch(() => {}); }
writeFileSync(path.join(OUT, 'maps.json'), JSON.stringify(results, null, 1));
if (results.some((r) => !r.pass)) process.exitCode = 1;
