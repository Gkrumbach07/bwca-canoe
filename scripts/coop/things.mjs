// Co-op: a friend's things on the ground (seen, on the ground, picked up, the paddles too), and after a rejoin. Two browsers.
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
  const stand = (p, dx, dz) => p.evaluate(({ L, dx, dz }) => { const g = window.__game, F = L.fire; if (g.outfitter.open) g.outfitter.hide(); return g.player.standAt({ x: F.x + dx, z: F.z + dz, heading: Math.PI / 2, drop: { x: F.x - 3, z: F.z - 4, heading: 0 } }) || g.player.standAt({ x: F.x + dx, z: F.z + dz, heading: Math.PI / 2, drop: { x: F.x - 1, z: F.z + 3, heading: 0 } }); }, { L, dx, dz });
  await stand(B, -1.6, 0.8); await sleep(2000);
  // what each screen has of the guest's things on the ground: the height over the drawn ground, and whether it is drawn
  const own = (p) => p.evaluate(() => { const g = window.__game, inv = g.inventory; return [...inv.containers, ...inv.long].filter((o) => o.where === 'ground' && o.at && !['firefuel', 'grate'].includes(o.item)).map((o) => ({ id: o.uid || o.id, item: o.item || o.id, off: +(o.at.y - g.player.groundAt(o.at.x, o.at.z)).toFixed(2) })).sort((a, b) => (a.id < b.id ? -1 : 1)); });
  const seen = (p) => p.evaluate(() => { const g = window.__game, f = [...g.coopShare.friends.values()][0]; if (!f) return null; return [...f.mirror.containers, ...f.mirror.long].filter((o) => o.where === 'ground' && o.at && !['firefuel', 'grate'].includes(o.item)).map((o) => { const id = o.uid || o.id, m = f.view.objs.get(id), pile = o.item === 'pile'; return { id: id.replace(/^p[^:]*:/, ''), item: o.item || o.id, off: +(o.at.y - g.player.groundAt(o.at.x, o.at.z)).toFixed(2), drawn: pile ? f.view.loose.has(id) || f.view.objs.has(id) : !!(m && m.visible && m.parent) }; }).sort((a, b) => (a.id < b.id ? -1 : 1)); });
  const put = await B.evaluate((L) => {
    const g = window.__game, inv = g.inventory, F = L.fire, out = [];
    const at = (dx, dz) => ({ x: F.x + dx, z: F.z + dz, heading: 0.3 });
    const pk = inv.containers.find((k) => /^pack/.test(k.item) && k.where !== 'in'); out.push(inv.setDown(pk.id, at(-0.4, 2.2), { force: true }).ok);
    const pad = inv.long.find((l) => l.inUse) || inv.long.find((l) => /ash/.test(l.id)); out.push(inv.setDown(pad.uid, at(1.4, 1.6), { force: true }).ok);
    const rod = inv.long.find((l) => l !== pad); if (rod) out.push(inv.setDown(rod.uid, at(1.4, 2.6), { force: true }).ok);
    window.__items = { pack: pk.id, pad: pad.uid, rod: rod && rod.uid }; return { out, items: window.__items, long: inv.long.map((l) => [l.uid, l.id, l.where, l.inUse]) };
  }, L);
  log('set down', JSON.stringify(put));
  await sleep(1500);
  const o1 = await own(B), s1 = await seen(A);
  result('1 all the guest set down is on the host’s screen, drawn, on the ground', s1.length === o1.length && s1.every((q) => q.drawn && Math.abs(q.off) < 0.08), { o1, s1 });
  // the host looks at the paddle and presses its verb
  const pick = await A.evaluate(async (uid) => {
    const g = window.__game, p = g.player, f = [...g.coopShare.friends.values()][0], l = f.mirror.long.find((q) => q.uid.endsWith(uid)); if (!l) return { none: true };
    const inv = g.inventory; for (const c of inv.containers) if (c.where === 'hands') inv.setDown(c.id, null, { force: true });
    p.x = l.at.x + 0.6; p.z = l.at.z + 0.5; const n0 = inv.long.length;
    const near = { reach: 3, flat: (x, z) => Math.hypot(x - p.x, z - p.z), sphere: () => null, segment: () => null, box: () => ({ t: 1, miss: 0 }) };
    const t = g.coopShare.pointTargets(null, near).find((q) => q.target.kind === 'long' && q.target.ref === l.uid); if (!t) return { noTarget: true };
    const tab = g.coopShare.tabs().filter((q) => /^long:/.test(q.key)).map((q) => [q.sub, q.bin.items.length]);
    const ok = t.target.e.run(); await new Promise((r) => setTimeout(r, 1500));
    return { label: t.target.label, why: t.target.e.why, ok, tab, hand: inv.long.filter((q) => q.where === 'hands').map((q) => q.id), gained: inv.long.length - n0 };
  }, put.items.pad);
  const left = await B.evaluate(() => window.__game.inventory.long.map((l) => [l.id, l.where]));
  result('2 the host picks up the guest’s paddle: in hand, gone from the guest', pick.ok && pick.gained === 1 && pick.hand.length === 1 && left.length === put.long.length - 1, { pick, left });
  // a wrong height (another screen's ground) settles
  await B.evaluate(() => { const i = window.__game.inventory; i.cont(window.__items.pack).at.y += 1.3; i.emit('ground'); }); await sleep(1600);
  const o3 = await own(B), s3 = await seen(A);
  result('3 a thing in the air comes to the ground on both screens', [...o3, ...s3].every((q) => Math.abs(q.off) < 0.08), { o3, s3 });
  // the guest reloads and rejoins
  await B.evaluate(() => window.__game.coopGive.sendKeep()); await sleep(800);
  await B.goto(`${APP}/?relay=${encodeURIComponent(RELAY)}`, { timeout: 240000, waitUntil: 'domcontentloaded' });
  await until(B, () => window.__game && window.__game.coop && window.__game.title && typeof window.__game.step === 'function', null, 60000); await sleep(1500);
  await B.click('#btn-rejoin'); await until(B, () => document.getElementById('coop-go')); await B.click('#coop-go');
  await until(B, () => window.__game.coop.role === 'guest' && window.__game.title.state === 'game' && window.__game.coopGive.mine, null, 60000);
  await sleep(6000);
  const o4 = await own(B), s4 = await seen(A), h4 = await seen(B), ho = await own(A);
  await B.screenshot({ path: path.join(OUT, 'rejoined.png') }); await A.screenshot({ path: path.join(OUT, 'rejoined-host.png') });
  result('4 after the rejoin: the same things on both screens, on the ground', o4.length === o3.length && s4.length === o4.length && s4.every((q) => q.drawn) && [...o4, ...s4, ...h4].every((q) => Math.abs(q.off) < 0.08) && h4.length === ho.length, { o4, s4, h4, ho });
} catch (e) { log('ERROR', e.stack); process.exitCode = 1; } finally { for (const b of browsers) await b.close().catch(() => {}); }
writeFileSync(path.join(OUT, 'things.json'), JSON.stringify(results, null, 1));
if (results.some((r) => !r.pass)) process.exitCode = 1;
