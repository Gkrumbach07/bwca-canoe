// Two in one canoe (src/coop-ride.js): the first in paddles, the second sits in the bow, fishes and throws under way. Two browsers.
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

  // the host afloat off the shore, the guest on foot at the site with their own canoe, then in the water beside the host
  await A.evaluate(async (s) => { const g = window.__game; await g.player.teleport(s.x, s.z); if (g.outfitter.open) g.outfitter.hide(); }, site);
  await sleep(1500);
  const F = L.fire;
  // the host out where nobody can stand, with open water ahead
  const deep = await A.evaluate((s) => { const p = window.__game.player, w = window.__game.world; let b = null; for (let r = 10; r < 220 && !b; r += 4) for (let a = 0; a < 6.28 && !b; a += 0.15) { const x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r; if (w.shoreAt(x, z) < -14 && w.levelAt(x, z) - w.heightAt(x, z) > 2.2) b = { x, z, r }; } if (b) { p.x = b.x; p.z = b.z; p.speed = 0; } return b; }, site);
  log('deep', deep); await sleep(1200);
  const own = await B.evaluate(({ F }) => { const g = window.__game; if (g.outfitter.open) g.outfitter.hide(); const p = g.player; for (let k = 0; k < 24; k++) if (p.standAt({ x: F.x + 1.6, z: F.z + 0.8, heading: 0, drop: { x: F.x + Math.cos(k) * 5, z: F.z + Math.sin(k) * 5, heading: 0 } })) return p.carry.drop; return null; }, { F });
  await sleep(1500);
  const swimBy = async () => { const q = await A.evaluate(() => { const p = window.__game.player; return { x: p.x, z: p.z, h: p.heading }; }); await B.evaluate((q) => { const p = window.__game.player; if (p.mode === 'swim') { p.x = q.x + Math.sin(q.h) * 1.5; p.z = q.z + Math.cos(q.h) * 1.5; return; } p.x = q.x + Math.sin(q.h) * 1.5; p.z = q.z + Math.cos(q.h) * 1.5; p.enterSwim(); }, q); const t0 = Date.now(); while (Date.now() - t0 < 5000 && !(await B.evaluate(() => { const q = window.__game.player.prompt; return !!q && q.text === 'Climb in'; }))) await sleep(50); log('Climb in after', Date.now() - t0, 'ms', await B.evaluate(() => { const g = window.__game, p = g.player, r = [...g.coop.remotes.values()][0], b = g.coopRide.boatOf(r.id); return { d: b && +g.inventory.hullDist(b, p.x, p.z).toFixed(2), m: r.seen.m, stale: r.stale }; })); };
  await swimBy();
  const pr = await B.evaluate(() => { const p = window.__game.player; return { m: p.mode, text: p.prompt && p.prompt.text }; });
  await B.keyboard.press('KeyE', { delay: 80 }); await sleep(1500);
  const st = (pg) => pg.evaluate(() => { const g = window.__game, p = g.player, c = g.coop, r = [...c.remotes.values()][0]; return { mode: p.mode, ride: p.ride && { seat: p.ride.seat, v: +p.ride.v.toFixed(2) }, prompt: p.prompt && p.prompt.text, seen: r.seen && r.seen.rd, sit: r.person.anim && r.person.anim.sit, x: p.x, z: p.z, own: p.carry && p.carry.drop && [p.carry.drop.x, p.carry.drop.z] }; });
  const s1 = await st(B), h1 = await st(A);
  result('1 climbs in from the water; the host sees them seated; their own canoe stays put', pr.text === 'Climb in' && !!s1.ride && Array.isArray(h1.seen) && h1.seen[0] === ids.host && Number.isFinite(h1.sit) && s1.own && Math.hypot(s1.own[0] - own.x, s1.own[1] - own.z) < 0.1, { pr, s1, h1 });
  for (const pg of [A, B]) await pg.evaluate(() => { const L = window.__lag = { gap: 0, late: 0, at: [] }; let t = performance.now(); const f = () => { const n = performance.now(), d = n - t; t = n; L.gap = Math.max(L.gap, d); const r = [...window.__game.coop.remotes.values()][0]; if (r && r.buf.length) { const l = n - r.offset - r.buf[r.buf.length - 1].ts; if (l > 700 && L.at.length < 12) L.at.push(Math.round(l)); L.late = Math.max(L.late, l); } if (d > 300 && L.at.length < 12) L.at.push(`f${Math.round(d)}`); requestAnimationFrame(f); }; requestAnimationFrame(f); });
  // a bare socket in a room of its own on the same relay: when it stalls too, the machine or the relay did, not the game
  const probe = { late: 0, at: [], state: 'none' };
  try { const ws = new WebSocket(`${RELAY}/room/PRQBEX?role=host&key=probekey1&name=probe&look=%7B%7D`); let last = Date.now(); ws.onopen = () => { probe.state = 'open'; last = Date.now(); setInterval(() => { const d = Date.now() - last; probe.late = Math.max(probe.late, d); if (d > 700 && probe.at.length < 6) probe.at.push(d); try { ws.send(JSON.stringify({ t: 'ping', c: 1 })); } catch { /* closed */ } }, 100).unref(); }; ws.onmessage = () => { last = Date.now(); }; ws.onclose = (e) => { probe.state = `closed ${e.code} ${e.reason}`; }; } catch (e) { probe.state = e.message; }
  const lag = async (w) => { log('probe', w, JSON.stringify(probe), 'sockets', JSON.stringify(await Promise.all([A, B].map((pg) => pg.evaluate(() => { const r = window.__game.coop.relay; return { st: r.state, tries: r.tries, rtt: Math.round(r.rtt), buf: r.ws && r.ws.bufferedAmount }; }))))); probe.late = 0; probe.at.length = 0; return lag0(w); };
  const lag0 = async (w) => log('lag', w, JSON.stringify(await Promise.all([A, B].map((pg) => pg.evaluate(() => { const L = { ...window.__lag, at: [...window.__lag.at] }; window.__lag.gap = 0; window.__lag.late = 0; window.__lag.at.length = 0; return L; })))));
  // 2 the host paddles: every frame, on both screens, the rider is in the seat
  const watch = (pg, who) => pg.evaluate((who) => { const g = window.__game, c = g.coop, r = [...c.remotes.values()][0], out = window.__w = { n: 0, max: 0, y: [], from: null, far: 0 };
    const f = () => { if (window.__w !== out) return; const p = g.player, me = who === 'rider'; const boat = me ? { x: r.boat.x, z: r.boat.z, h: r.boat.heading } : { x: p.x, z: p.z, h: p.heading }, q = me ? { x: g.canoe.rig.position.x, z: g.canoe.rig.position.z } : { x: r.person.x, z: r.person.z };
      const dx = q.x - boat.x, dz = q.z - boat.z, fx = Math.cos(boat.h), fz = -Math.sin(boat.h), al = dx * fx + dz * fz, si = -dx * fz + dz * fx; if (!out.from) out.from = [boat.x, boat.z]; out.n++; out.max = Math.max(out.max, Math.hypot(al - 1.6, si)); out.far = Math.hypot(boat.x - out.from[0], boat.z - out.from[1]); requestAnimationFrame(f); }; requestAnimationFrame(f); }, who);
  await A.evaluate(() => { const p = window.__game.player, w = window.__game.world; let b = null; for (let a = 0; a < 6.28; a += 0.1) { let d = 5; while (d < 300 && w.shoreAt(p.x + Math.cos(a) * d, p.z - Math.sin(a) * d) < -4) d += 5; if (!b || d > b.d) b = { a, d }; } p.heading = b.a; });
  await sleep(500); await watch(A, 'driver'); await watch(B, 'rider');
  await A.keyboard.down('KeyW'); await sleep(5000);
  await B.screenshot({ path: path.join(OUT, 'ride-guest.png') }); await A.screenshot({ path: path.join(OUT, 'ride-host.png') });
  const w1 = await A.evaluate(() => window.__w), w2 = await B.evaluate(() => window.__w);
  result('2 under way the rider never slides out of the seat, on either screen', w1.n > 60 && w2.n > 60 && w1.far > 10 && w1.max < 0.12 && w2.max < 0.12, { host: w1, guest: w2 });
  // 3 the rod from the seat, under way
  await B.evaluate(() => { const g = window.__game, inv = g.inventory; for (const l of inv.long) if (l.where === 'hands') { l.where = 'canoe'; l.hand = null; } let l = inv.long.find((q) => /rod/.test(q.id)); if (!l) l = inv.addLong('rod', 'hands', null, { quiet: true }) || inv.long.find((q) => /rod/.test(q.id)); if (l) { l.where = 'hands'; l.hand = 0; l.at = null; } const tb = inv.addContainer('tacklebox', 'back', null, { quiet: true }) || inv.containers.find((c) => c.item === 'pockets'); if (!tb.grid.some((e) => e.id === 'lure:mepps')) inv.put(tb, 'lure:mepps', { quiet: true }); inv.emit('long'); });
  await sleep(1200); await A.evaluate((d) => { const p = window.__game.player; p.x = d.x; p.z = d.z; }, deep); await sleep(600);
  await B.keyboard.press('KeyF', { delay: 80 }); await sleep(700); await B.keyboard.press('Digit1', { delay: 60 }); await sleep(300);
  await B.evaluate(() => { const g = window.__game; g.chase.viewYaw = g.player.heading + 1.9; }); await sleep(500); // (out over the side, behind the bow)
  await B.mouse.move(700, 380); await B.keyboard.down('Space'); await sleep(700); await B.keyboard.up('Space'); const trace = []; for (let i = 0; i < 12; i++) { await sleep(200); trace.push(await B.evaluate(() => { const f = window.__game.fishing; return `${f.state} ${f.lineOut.toFixed(0)}`; })); }
  const fi = await B.evaluate(() => { const g = window.__game, f = g.fishing; return { up: f.rodUp, state: f.state, line: +f.lineOut.toFixed(1), ride: !!g.player.ride, v: g.player.ride && +g.player.ride.v.toFixed(2) }; });
  const fh = await A.evaluate(() => { const r = [...window.__game.coop.remotes.values()][0]; return { fz: !!(r.person.anim && r.person.anim.fz) }; });
  await B.screenshot({ path: path.join(OUT, 'fish-guest.png') }); await A.screenshot({ path: path.join(OUT, 'fish-host.png') });
  result('3 the rod up and a line out while the canoe moves; the host sees the rod', fi.up && fi.ride && /inwater|bite|fight/.test(fi.state) && fi.v > 0.5 && fh.fz, { fi, fh, trace });
  await B.evaluate(() => { const f = window.__game.fishing; if (f.rodUp) f.stow(); });
  // 4 a throw from the seat
  const th = await B.evaluate(async () => { const g = window.__game, T = g.throwing, inv = g.inventory; for (const l of inv.long) if (l.where === 'hands') { l.where = 'canoe'; l.hand = null; } const k = inv.addContainer('pile', 'hands', null, { quiet: true }); k.hand = 0; inv.put(k, 'stone', { quiet: true }); await new Promise((r) => setTimeout(r, 200)); const can = T.can(false), b = T.throwHeld(1); return { can, flew: !!b, ride: !!g.player.ride }; });
  result('4 throws from the seat', th.can && th.flew && th.ride, th);
  await A.keyboard.up('KeyW'); await A.evaluate((d) => { const p = window.__game.player; p.x = d.x; p.z = d.z; p.speed = 0; }, deep); await sleep(2500);
  // 5 over the side in deep water, back in
  const p5 = await st(B); await B.keyboard.press('KeyE', { delay: 80 }); await sleep(600); const s5 = await st(B);
  await swimBy(); await B.keyboard.press('KeyE', { delay: 80 }); await sleep(1200); const s5b = await st(B);
  result('5 E in the open: over the side and swimming; E again: back in', p5.prompt === 'Over the side' && s5.mode === 'swim' && !s5.ride && !!s5b.ride, { p5, s5, s5b });
  await lag('over the side and back');
  // 6 beside the shore: Step out, on your feet; the canoe offers Get in
  await A.evaluate(async (s) => { const g = window.__game; const p = g.player, w = g.world; let b = null; for (let r = 5; r < 90; r += 1) for (let a = 0; a < 6.28; a += 0.12) { const x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r, d = w.shoreAt(x, z); if (d < -1.4 && d > -2.0 && (!b || r < b.r)) b = { x, z, r }; } p.x = b.x; p.z = b.z; p.speed = 0; }, site);
  await sleep(2500); const p6 = await st(B); await B.keyboard.press('KeyE', { delay: 80 }); await sleep(1200); const s6 = await st(B);
  const offer = await B.evaluate(() => window.__game.coopRide.targets({ box: () => ({ t: 1, miss: 0 }) }).map((t) => t.target.e.verb));
  await B.screenshot({ path: path.join(OUT, 'out-guest.png') });
  result('6 by the shore: Step out, standing; the canoe offers Get in', p6.prompt === 'Step out' && s6.mode === 'walk' && !s6.ride && offer[0] === 'Get in', { p6, s6, offer });
  await lag('stepping out');
  // 7 in again from the bank, the host capsizes: both in the water
  await B.evaluate((id) => window.__game.coopRide.board(id), ids.host); await sleep(1500); const r7 = await st(B);
  await A.evaluate((d) => { const p = window.__game.player; p.x = d.x; p.z = d.z; }, deep); await sleep(1500);
  await A.evaluate(() => { const p = window.__game.player; p.capsize(); }); const c0 = Date.now(); while (Date.now() - c0 < 14000 && (await B.evaluate(() => window.__game.player.mode)) !== 'swim') await sleep(50); const took = Date.now() - c0; await lag('the capsize'); await sleep(300); const s7 = await st(B), h7 = await st(A);
  await B.screenshot({ path: path.join(OUT, 'over-guest.png') });
  result('7 it goes over: both swimming', !!r7.ride && h7.mode === 'swim' && s7.mode === 'swim' && !s7.ride , { took, s7, h7 });
} catch (e) { log('ERROR', e.stack); process.exitCode = 1; } finally { for (const b of browsers) await b.close().catch(() => {}); }
writeFileSync(path.join(OUT, 'ride.json'), JSON.stringify(results, null, 1));
if (results.length < 7 || results.some((r) => !r.pass)) process.exitCode = 1;
process.exit(process.exitCode || 0);
