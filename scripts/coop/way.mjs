// Co-op and solo: which save it is, the way to a lost paddle, your things on the map, one-key loading at a portage. Two browsers.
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
  await sleep(500);
  // 1 the pause card says whose save it is, on both screens
  const line = (p) => p.evaluate(async () => { const g = window.__game; g.coopGive.sendKeep && g.coopGive.sendKeep(); g.saver.write(); g.title.open('pause'); await new Promise((r) => setTimeout(r, 400)); const el = document.getElementById('save-line'), b = el.getBoundingClientRect(); return { text: el.textContent, shown: !el.hidden && b.height > 0, bad: el.classList.contains('bad') }; });
  const l1 = await line(A), l2 = await line(B);
  await A.screenshot({ path: path.join(OUT, 'pause-host.png') }); await B.screenshot({ path: path.join(OUT, 'pause-guest.png') });
  await A.evaluate(() => window.__game.title.resume()); await B.evaluate(() => window.__game.title.resume());
  result('1 the save line: the host’s own season, the guest’s things in the host’s save', l1.shown && l2.shown && /^Season \d · Co-op, you are the host\. Saved/.test(l1.text) && /season\. Your things here are kept in .* save, last/.test(l2.text) && !l1.bad && !l2.bad, { l1, l2 });
  // 2 the paddle left 60 m off: Get in is refused, the arrow, the map; picked up, the arrow goes
  const lost = await B.evaluate(async () => {
    const g = window.__game, inv = g.inventory, p = g.player, pad = inv.long.find((l) => l.inUse), W = g.world; let at = null;
    for (let a = 0; a < 40 && !at; a++) { const x = p.x + Math.cos(a / 6) * 60, z = p.z + Math.sin(a / 6) * 60; if (W.shoreAt(x, z) > 4) at = { x, z, heading: 0 }; }
    inv.setDown(pad.uid, at, { force: true });
    const v = g.packs.getInVerb(p.carry.drop, null); if (v.help) v.help();
    await new Promise((r) => setTimeout(r, 1200));
    const s1 = g.myThings.stats(); g.myThings.draw(document.createElement('canvas').getContext('2d'), { toPx: () => [50, 50], inView: () => true, k: 1, mPerPx: 5, sheet: true });
    const map = [...g.myThings.drawn]; return { at, why: v.why, s1, map };
  });
  await B.screenshot({ path: path.join(OUT, 'arrow.png') });
  const found = await B.evaluate(async () => { const g = window.__game, inv = g.inventory, l = inv.long.find((q) => q.inUse); l.where = 'hands'; l.hand = Math.max(0, inv.freeHand()); l.at = null; inv.emit('long'); await new Promise((r) => setTimeout(r, 800)); const s = g.myThings.stats(); l.where = 'canoe'; l.hand = null; inv.emit('long'); return s; });
  result('2 a lost paddle: the arrow to it, its mark on the map; found, the arrow goes', lost.why === 'No paddle with you' && lost.s1.arrow.length === 1 && !lost.s1.hidden && /Your paddle/.test(lost.s1.arrow[0].words) && lost.map.some((t) => /paddle/i.test(t)) && !found.arrow.length, { lost, found });
  // 3 load up: one held key; the canoe up at the end
  const tr = await A.evaluate(async () => {
    const g = window.__game, W = g.world, p = g.player, t = W.portages.map((q, i) => ({ q, i, l: q.launch && q.launch[0], m: q.launch && q.launch[1] })).filter((o) => o.l && o.m && !o.l.road && !o.m.road).sort((a, b) => Math.hypot(a.l.x - p.x, a.l.z - p.z) - Math.hypot(b.l.x - p.x, b.l.z - p.z))[0];
    await g.player.teleport(t.l.x, t.l.z); return { i: t.i, l: t.l, m: t.m };
  });
  await sleep(2500);
  const landed = await A.evaluate(async () => {
    const g = window.__game, p = g.player, inv = g.inventory; if (g.outfitter.open) g.outfitter.hide();
    if (!inv.containers.some((c) => c.item === 'bucket')) inv.addContainer('bucket', 'canoe');
    if (!inv.containers.some((c) => c.item === 'barrel30')) try { inv.addContainer('barrel30', 'canoe'); } catch { /* none */ }
    if (!inv.containers.some((c) => /^pack/.test(c.item))) inv.addContainer('pack3', 'canoe');
    for (const c of inv.containers) if (['back', 'chest', 'hands', 'stash', 'ground'].includes(c.where) && !['pockets', 'crate', 'pile', 'firefuel', 'grate'].includes(c.item)) { c.where = 'canoe'; c.at = null; c.hand = null; }
    inv.emit('load');
    let t = null; for (let i = 0; i < 40 && !t; i++) { t = p.nearestTrail(p.x, p.z, 200); if (!t) await new Promise((r) => setTimeout(r, 200)); }
    if (!t) return { none: true, at: [p.x, p.z], mode: p.mode };
    const E = [t.trail.pts[0], t.trail.pts[t.trail.pts.length - 1]].sort((q, r) => Math.hypot(q[0] - p.x, q[1] - p.z) - Math.hypot(r[0] - p.x, r[1] - p.z))[0], best = { x: E[0], z: E[1] };
    let ok = false; // (the trail's end is on the waterline: the first ground near it that takes you and the canoe)
    for (let r = 0; r < 14 && !ok; r += 0.7) for (let q = 0; q < 12 && !ok; q++) { const x = best.x + Math.cos(q * 0.52) * r, z = best.z + Math.sin(q * 0.52) * r; for (let k = 0; k < 6 && !ok; k++) ok = p.standAt({ x, z, heading: 0, drop: { x: x + 1.2 * Math.cos(k), z: z + 1.2 * Math.sin(k), heading: 0 } }); }
    if (!ok) return { ok, at: [p.x, p.z], best };
    g.packs.cameBy = 'paddle';
    const h = g.packs.hullAction(), v = h && [h.e, h.q].find((a) => a && a.verb === 'Load up for the carry');
    return { ok, verbs: h && [h.e && h.e.verb, h.q && h.q.verb], held: v && v.held, plan: g.packs.loadUpPlan().map((q) => [q.u.id, q.to]) };
  });
  log('landed', JSON.stringify(landed));
  await A.keyboard.down('KeyE');
  const up = await A.evaluate(async () => { const g = window.__game, p = g.player; const j = g.packs.beginLoadUp(p.carry.drop, { key: 'KeyE' }); for (let i = 0; i < 80 && p.mode !== 'carry'; i++) await new Promise((r) => setTimeout(r, 100)); await new Promise((r) => setTimeout(r, 600)); const inv = g.inventory; return { job: !!j, mode: p.mode, things: [...inv.containers.filter((c) => !['pockets', 'crate', 'firefuel', 'grate', 'pile'].includes(c.item) && c.where !== 'in' && c.where !== 'stash').map((c) => [c.item, c.where]), ...inv.long.filter((l) => l.where !== 'stash').map((l) => [l.id, l.where])] }; });
  await A.keyboard.up('KeyE'); await A.screenshot({ path: path.join(OUT, 'carry.png') });
  result('3 one held key loads you up and the canoe goes overhead; paddle and rod stay tied in', landed.held && up.mode === 'carry' && up.things.some((t) => t[1] === 'back') && up.things.filter((t) => t[1] === 'canoe').every((t) => /ash|paddle|rod|stringer|bent|carbon/.test(t[0])) && up.things.length >= landed.plan.length, { landed, up });
  // 4 set down after a carry with things lying by: Load the canoe
  await A.evaluate(() => { const g = window.__game, p = g.player, x = p.x, z = p.z; g.packs.cameBy = 'carry'; for (let k = 0, ok = false; k < 12 && !ok; k++) ok = p.standAt({ x, z, heading: 0, drop: { x: x + 1.2 * Math.cos(k), z: z + 1.2 * Math.sin(k), heading: 0 } }); for (const c of g.inventory.containers) if (['back', 'chest', 'hands'].includes(c.where)) g.inventory.setDown(c.id, { x: x + 0.5, z: z + 1.5 }, { force: true }); g.packs.cameBy = 'carry'; });
  await sleep(300); await A.keyboard.down('KeyE');
  const back = await A.evaluate(async () => { const g = window.__game, p = g.player; g.packs.cameBy = 'carry'; const h = g.packs.hullAction(), v = h && [h.e, h.q].find((a) => a && a.verb === 'Load the canoe'), n = g.packs.lyingBy(p.carry.drop).length; if (!v) return { verbs: h && [h.e && h.e.verb, h.q && h.q.verb], n }; v.run({ key: 'KeyE' }); await new Promise((r) => setTimeout(r, 600 + n * 1300)); return { verb: v.verb, n, still: g.packs.lyingBy(p.carry.drop).length, inCanoe: g.inventory.containers.filter((c) => c.where === 'canoe').length }; });
  await A.keyboard.up('KeyE');
  result('4 at the far end one held key loads the canoe', back.verb === 'Load the canoe' && back.n > 0 && back.still === 0, back);
} catch (e) { log('ERROR', e.stack); process.exitCode = 1; } finally { for (const b of browsers) await b.close().catch(() => {}); }
writeFileSync(path.join(OUT, 'way.json'), JSON.stringify(results, null, 1));
if (results.some((r) => !r.pass)) process.exitCode = 1;
