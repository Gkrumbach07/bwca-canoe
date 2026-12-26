// Two browsers: the same animals in the same places (critters.js, wild.js), a fright and a kill seen by both, a friend's hammock,
// a call heard, and a hand of cribbage together (pastimes.js).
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

  const F = L.fire; await B.evaluate(({ F }) => { const g = window.__game; if (g.outfitter.open) g.outfitter.hide(); const p = g.player; for (let k = 0; k < 24; k++) if (p.standAt({ x: F.x + 1.6, z: F.z + 0.8, heading: 0, drop: { x: F.x + Math.cos(k) * 5, z: F.z + Math.sin(k) * 5, heading: 0 } })) break; }, { F });
  for (const pg of [A, B]) await pg.evaluate(() => { const g = window.__game; g.outfitter.arrival = null; g.critters.scanT = 0; g.critters.warm = false; });
  await sleep(9000);
  const near = (pg) => pg.evaluate(() => { const g = window.__game, p = g.player; return { t: Date.now(), l: g.critters.list.filter((a) => Math.hypot(a.x - p.x, a.z - p.z) < a.d.near * 0.6 || (!a.d.near && Math.hypot(a.x - p.x, a.z - p.z) < 50)).map((a) => [a.id, a.kind, +a.x.toFixed(2), +a.z.toFixed(2), a.state]), n: g.critters.list.length }; });
  // 1 the same animals, in the same places
  const [a1, b1] = await Promise.all([near(A), near(B)]), bAll = await B.evaluate(() => window.__game.critters.list.map((a) => a.id)), off = []; let both = 0; for (const [id, kind, x, z] of a1.l) { const q = b1.l.find((r) => r[0] === id); if (q) { both++; off.push([kind, +Math.hypot(q[2] - x, q[3] - z).toFixed(1)]); } }
  const share = a1.l.filter((q) => bAll.includes(q[0])).length / Math.max(1, a1.l.length), d = off.map((q) => q[1]).sort((x, y) => x - y); log('both', JSON.stringify(off));
  result('1 the same animals on both screens, where they are', both >= 4 && share > 0.7 && d[Math.floor(d.length * 0.8)] < 3, { host: a1.n, guest: b1.n, both, share: +share.toFixed(2), p80: d[Math.floor(d.length * 0.8)] });
  // 2 a fright on one screen is a fright on the other; a kill too
  const fr = await A.evaluate((ids) => { const g = window.__game, C = g.critters, a = C.list.find((q) => ids.includes(q.id) && /^(deer|hare|fox|heron|grouse|squirrel|duck|chipmunk|turtle|otter)$/.test(q.kind) && /^(idle|walk|swim|rest|look)$/.test(q.state)); if (!a) return null; C.flee(a, a.x + 1, a.z); return { id: a.id, kind: a.kind }; }, bAll); await sleep(700);
  const fs = fr && await B.evaluate((id) => { const a = window.__game.critters.list.find((q) => q.id === id); return a ? a.state : 'gone'; }, fr.id); result('2 a fright is seen by the friend', !!fr && /^(flee|climb|fly|plop|under|off|gone)$/.test(fs), { fr, fs });
  const kl = await B.evaluate((ids) => { const g = window.__game, C = g.critters, T = g.throwing, a = C.list.find((q) => ids.includes(q.id) && !q.d.air && !q.d.tall && !q.hide && q.state !== 'under'); if (!a) return null; a.hp = 0.5; const b = T.launch({ k: 9300, id: 'stone', kg: 0.25, p: { x: a.x - 0.02, y: a.y + a.d.r * 0.6, z: a.z }, v: { x: 6, y: 0, z: 0 }, spin: 0, whole: false }); b.mine = true; T.step(b, 1 / 120); return { id: a.id, kind: a.kind, dead: C.dead.length }; }, a1.l.map((q) => q[0])); await sleep(900);
  const ks = kl && await A.evaluate((id) => { const C = window.__game.critters; return { alive: C.list.some((q) => q.id === id), dead: C.dead.map((q) => q.kind) }; }, kl.id); result('2b a kill lies on both', !!kl && ks && !ks.alive && ks.dead.includes(kl.kind), { kl, ks });
  // 3 a hammock hung by one hangs on the other's screen, and they can lie in it
  await A.evaluate(({ F }) => { const q = window.__game.pastimes; q.put({ k: 'hammock', ax: F.x + 3, az: F.z - 2, ar: 0.12, bx: F.x + 3, bz: F.z + 1.8, br: 0.12 }); }, { F }); await sleep(1200);
  const hs = await B.evaluate(async () => { const g = window.__game, q = g.pastimes, m = q.all().find((x) => x.by); if (!m) return null; const G = q.geo(m); g.player.standAt({ x: G.x - 1.2, z: G.z, heading: 0, drop: { x: g.player.x, z: g.player.z, heading: 0 } }); q.lie(m); await new Promise((r) => setTimeout(r, 2600)); return { theirs: q.stats().theirs, meshes: q.meshes.size, seat: g.player.seat && g.player.seat.phase }; }); await sleep(500);
  const sees = await A.evaluate(() => { const r = [...window.__game.coop.remotes.values()][0]; return { sit: r && r.anim ? r.anim.sit : null, tilt: window.__game.pastimes.lying || 0 }; }); await A.screenshot({ path: path.join(OUT, 'hammock-host.png') }); result('3 a friend lies in your hammock', !!hs && hs.theirs[0] === 'hammock' && hs.meshes === 1 && hs.seat === 'seated' && sees.tilt === 1, { hs, sees });
  await B.evaluate(() => window.__game.player.stand()); await sleep(600);
  // 4 a call carries
  await B.evaluate(() => { const q = window.__game.pastimes, was = q.sound.bind(q); window.__heard = []; q.sound = (k, at, s) => { window.__heard.push(k); was(k, at, s); }; }); await A.evaluate(() => window.__game.pastimes.callOut('loon')); await sleep(700); const hd = await B.evaluate(() => window.__heard); result('4 a call is heard by the friend', hd[0] === 'loon', { hd });
  // 5 cards together: one lays them out, the other sits in, a whole game by clicks on both screens
  await A.evaluate(() => window.__game.pastimes.lay()); await sleep(600); const seen = await B.evaluate((id) => { const q = window.__game.pastimes, f = q.friends.get(id); if (f) q.sitIn(id); return f; }, ids.host); await sleep(700);
  const turn = (pg) => pg.evaluate(() => { const q = window.__game.pastimes, X = document.querySelector('#deck'); if (!q.game || !X || X.hidden) return 'shut'; const go = X.querySelector('.go[data-do="on"]:not(:disabled)'), give = X.querySelector('[data-do="give"]:not(:disabled)'), c = [...X.querySelectorAll('.c[data-do]:not(:disabled)')].filter((e) => !e.classList.contains('on')), over = q.game.G ? q.game.G.phase === 'over' : q.game.v && q.game.v.phase === 'over'; if (over) return 'over'; const e = go || give || c[0]; if (e) e.click(); return e ? 'did' : 'waits'; });
  await A.screenshot({ path: path.join(OUT, 'cards-host.png') }); await B.screenshot({ path: path.join(OUT, 'cards-guest.png') }); let ra = '', rb = ''; const t0 = Date.now(); while (Date.now() - t0 < 60000) { ra = await turn(A); rb = await turn(B); if ((ra === 'over' && rb === 'over') || ra === 'shut' || rb === 'shut') break; await sleep(40); }
  await A.screenshot({ path: path.join(OUT, 'cards-over.png') }); const sc = await Promise.all([A, B].map((pg) => pg.evaluate(() => { const g = window.__game.pastimes.game; return g && (g.G ? g.G.scores : g.v && g.v.scores); }))); result('5 a whole game of cribbage with a friend', !!seen && ra === 'over' && rb === 'over' && JSON.stringify(sc[0]) === JSON.stringify(sc[1]) && Math.max(...sc[0]) === 61, { seen: !!seen, ra, rb, sc, ms: Date.now() - t0 });
  await B.evaluate(() => window.__game.pastimes.away()); await sleep(600); const back = await A.evaluate(() => { const g = window.__game.pastimes.game; return g && { with: g.with, phase: g.G.phase }; }); await A.evaluate(() => window.__game.pastimes.away()); result('5b the friend gets up; you play on alone', !!back && back.with === null, { back });
  const w = await Promise.all([A, B].map((pg) => pg.evaluate(() => { const g = window.__game; return [g.critters.warned, g.throwing.warned, g.pastimes.w1, g.pastimes.w2, g.pastimes.w3, g.pastimes.w4].filter(Boolean).length; }))); result('6 nothing fell over on either', w[0] + w[1] === 0, { w });
} catch (e) { log('ERROR', e.stack); process.exitCode = 1; } finally { for (const b of browsers) await b.close().catch(() => {}); }
writeFileSync(path.join(OUT, 'life.json'), JSON.stringify(results, null, 1));
if (results.length < 9 || results.some((r) => !r.pass)) process.exitCode = 1;
process.exit(process.exitCode || 0);
