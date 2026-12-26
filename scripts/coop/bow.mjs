// The bow for two (src/bow.js): drawn and shot from the bow seat of a friend's canoe under way, seen on the other screen;
// on foot; a friend pulls the arrow out; a friend hit. Two browsers and a relay. Exits non-zero when a check fails.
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
  // 2 the host paddles: every frame, on both screens, the rider is in the seat
  const watch = (pg, who) => pg.evaluate((who) => { const g = window.__game, c = g.coop, r = [...c.remotes.values()][0], out = window.__w = { n: 0, max: 0, y: [], from: null, far: 0 };
    const f = () => { if (window.__w !== out) return; const p = g.player, me = who === 'rider'; const boat = me ? { x: r.boat.x, z: r.boat.z, h: r.boat.heading } : { x: p.x, z: p.z, h: p.heading }, q = me ? { x: g.canoe.rig.position.x, z: g.canoe.rig.position.z } : { x: r.person.x, z: r.person.z };
      const dx = q.x - boat.x, dz = q.z - boat.z, fx = Math.cos(boat.h), fz = -Math.sin(boat.h), al = dx * fx + dz * fz, si = -dx * fz + dz * fx; if (!out.from) out.from = [boat.x, boat.z]; out.n++; out.max = Math.max(out.max, Math.hypot(al - 1.6, si)); out.far = Math.hypot(boat.x - out.from[0], boat.z - out.from[1]); requestAnimationFrame(f); }; requestAnimationFrame(f); }, who);
  await A.evaluate(() => { const p = window.__game.player, w = window.__game.world; let b = null; for (let a = 0; a < 6.28; a += 0.1) { let d = 5; while (d < 300 && w.shoreAt(p.x + Math.cos(a) * d, p.z - Math.sin(a) * d) < -4) d += 5; if (!b || d > b.d) b = { a, d }; } p.heading = b.a; });
  await sleep(500); await watch(A, 'driver'); await watch(B, 'rider');
  await A.keyboard.down('KeyW'); await sleep(5000);
  await B.screenshot({ path: path.join(OUT, 'ride-guest.png') }); await A.screenshot({ path: path.join(OUT, 'ride-host.png') });
  const w1 = await A.evaluate(() => window.__w), w2 = await B.evaluate(() => window.__w);
  result('2 under way the rider never slides out of the seat, on either screen', w1.n > 25 && w2.n > 25 && w1.far > 10 && w1.max < 0.12 && w2.max < 0.12, { host: w1, guest: w2 });
  // --- the bow (src/bow.js) ---
  const armed = (pg, arrow = 'arrow', n = 6) => pg.evaluate(([arrow, n]) => { const g = window.__game, inv = g.inventory; for (const l of inv.long) if (l.where === 'hands') { l.where = 'canoe'; l.hand = null; } for (const c of [...inv.containers]) if (c.where === 'hands' && (c.item === 'inhand' || c.item === 'woodarms')) inv.containers.splice(inv.containers.indexOf(c), 1); else if (c.where === 'hands') { c.where = 'canoe'; c.hand = null; } const a = inv.toHandNew('bow:recurve', { hand: 1 }), b = inv.toHandNew(arrow, { qty: n, hand: 0 }); return { a: a.ok, b: b.ok, hands: inv.hands.map((h) => h && h.container && inv.cont(h.container).grid.map((e) => [e.id, e.qty])) }; }, [arrow, n]);
  const last = (pg) => pg.evaluate(() => { const T = window.__game.throwing, f = T.launch.bind(T); window.__last = null; T.launch = (o) => { const b = f(o); window.__last = { b, from: b.p.toArray(), v: b.v.toArray() }; T.launch = f; return b; }; });
  const flown = (pg) => pg.evaluate(() => { const l = window.__last; return l && { st: l.b.st, id: l.b.id, mine: !!l.b.mine, key: l.b.key, from: l.from.map((q) => +q.toFixed(2)), p: l.b.p.toArray().map((q) => +q.toFixed(2)), v: +Math.hypot(...l.v).toFixed(1) }; });
  const settled = async (pg) => { const t = Date.now(); while (Date.now() - t < 9000 && !(await pg.evaluate(() => window.__last && window.__last.b.st !== 'air'))) await sleep(60); return flown(pg); };
  const seenBow = (pg) => pg.evaluate(() => { const s = window.__game.bow.stats().friends[0], r = [...window.__game.coop.remotes.values()][0], P = r.person; return { ...(s || {}), bw: P.anim && P.anim.bw, at: [+P.x.toFixed(2), +P.z.toFixed(2)] }; });
  const w0 = await B.evaluate(() => window.__game.player.ride && window.__game.player.ride.v);
  // 3 from the bow seat, the host paddling
  const hands = await armed(B); await sleep(900); await last(A); await last(B);
  await B.mouse.move(700, 330); await B.mouse.down({ button: 'right' }); await sleep(1900);
  const drawn = await B.evaluate(() => { const g = window.__game, s = g.bow.stats(), r = [...g.coop.remotes.values()][0]; return { ...s, grip: g.bow.view.grip.toArray().map((q) => +q.toFixed(2)), boat: [+r.boat.x.toFixed(2), +r.boat.z.toFixed(2)], v: g.player.ride && +g.player.ride.v.toFixed(2) }; }), saw = await seenBow(A);
  await B.screenshot({ path: path.join(OUT, 'bow-guest-seat.png') }); await A.screenshot({ path: path.join(OUT, 'bow-host-sees.png') });
  await B.mouse.up({ button: 'right' }); let fb = await settled(B); await sleep(500); let fa = await settled(A); // (afloat, each screen drifts it in by itself till it lies)
  for (let i = 0; i < 24 && !(fa && fb && fa.st === fb.st && Math.hypot(fa.p[0] - fb.p[0], fa.p[2] - fb.p[2]) < 1.5); i++) { await sleep(500); fb = await flown(B); fa = await flown(A); }
  result('3 from a friend\'s bow under way: it draws, the friend sees the draw', !!w0 && hands.a && hands.b && drawn.pull === 1 && drawn.v > 0.3 && Math.hypot(drawn.grip[0] - drawn.boat[0], drawn.grip[2] - drawn.boat[1]) < 3.2 && saw.on && saw.arrow && saw.bw && saw.bw[1] > 0.9, { hands, drawn, saw });
  result('4 the arrow leaves from the seat; the friend\'s copy starts and lands where it does', fb && fa && fb.id === 'arrow' && fb.v > 42 && fb.st !== 'air' && !fa.mine && Math.hypot(fa.p[0] - fb.p[0], fa.p[2] - fb.p[2]) < 1.5, { guest: fb, host: fa });
  await A.keyboard.up('KeyW'); await sleep(1500);
  const rested = await seenBow(A); result('5 let down, the friend sees it down; still in the seat', !rested.on && !rested.bw && await B.evaluate(() => !!window.__game.player.ride), rested);
  // 6 ashore: the friend pulls one of ours out of the ground: theirs, not ours
  const ashore = (pg, dx) => pg.evaluate(async ({ F, dx }) => { const g = window.__game, p = g.player; if (p.ride && g.coop.ride && g.coop.ride.leave) g.coop.ride.leave(); for (let k = 0; k < 24; k++) if (p.standAt({ x: F.x + 1.6 + dx, z: F.z + 0.8, heading: 0, drop: { x: F.x + Math.cos(k) * 5, z: F.z + Math.sin(k) * 5, heading: 0 } })) return { m: p.mode, ride: !!p.ride }; return null; }, { F, dx });
  const rideKeys = await B.evaluate(() => Object.getOwnPropertyNames(Object.getPrototypeOf(window.__game.coop.ride || window.__game.ride || {}))); log('ride api', rideKeys.join(' '));
  await B.keyboard.press('KeyE', { delay: 80 }); await sleep(1800); const l1 = await ashore(B, 0), l2 = await ashore(A, 3); await sleep(2500); log('ashore', l1, l2);
  await armed(B); await sleep(500); await last(A); await last(B); await A.evaluate(() => { const g = window.__game, r = [...g.coop.remotes.values()][0].person, p = g.player; g.chase.locked = true; p.heading = g.chase.viewYaw = Math.atan2(-(r.z - p.z), r.x - p.x) + 0.35; g.chase.viewPitch = -0.05; }); await B.evaluate(() => { const g = window.__game, r = [...g.coop.remotes.values()][0].person, p = g.player; g.chase.locked = true; p.heading = g.chase.viewYaw = Math.atan2(-(r.z - p.z), r.x - p.x) + 1.4; g.chase.viewPitch = -0.12; }); await B.mouse.down({ button: 'right' }); await sleep(1800); await A.screenshot({ path: path.join(OUT, 'bow-host-sees-foot.png') }); await B.mouse.up({ button: 'right' });
  const gb = await settled(B); await sleep(500); const ga = await settled(A);
  const n0 = await Promise.all([A, B].map((pg) => pg.evaluate(() => window.__game.inventory.count('arrow'))));
  await A.evaluate(() => { const T = window.__game.throwing; T.take(window.__last.b); }); await sleep(1500);
  const n1 = await Promise.all([A, B].map((pg) => pg.evaluate(() => [window.__game.inventory.count('arrow'), window.__game.throwing.bodies.has(window.__last.b.key)])));
  result('6 on foot; a friend pulls it out and has it, once', gb && ga && gb.st === 'stuck' && ga.st === 'stuck' && Math.hypot(ga.p[0] - gb.p[0], ga.p[2] - gb.p[2]) < 0.6 && n1[0][0] === n0[0] + 1 && !n1[0][1] && !n1[1][1], { gb, ga, n0, n1 });
  // 7 it hits a friend as a thrown thing does
  const hit = await B.evaluate(async () => { const g = window.__game, T = g.throwing, r = [...g.coop.remotes.values()][0], p = g.player, V = g.THREE.Vector3; const y = p.groundAt(r.person.x, r.person.z) + 1.1, dx = r.person.x - p.x, dz = r.person.z - p.z, d = Math.hypot(dx, dz) || 1; let sent = null; const s = g.coop.send.bind(g.coop); g.coop.send = (m) => { if (m.t === 'hit') sent = m; return s(m); }; T.shoot('arrow', 0.03, new V(r.person.x - dx / d * 2.5, y, r.person.z - dz / d * 2.5), new V(dx / d * 40, 0, dz / d * 40)); await new Promise((q) => setTimeout(q, 800)); g.coop.send = s; return sent; });
  result('7 it hits a friend', !!hit, { hit });
  // blood a friend's arrow drew, and the rack a friend made, are there for both
  const put = await B.evaluate(() => { const g = window.__game, p = g.player, inv = g.inventory; for (let i = 0; i < 6; i++) g.sign.drip({ id: 'rig:deer', kind: 'deer', x: p.x + 1 + i, z: p.z }, 1, 0.06); const c = inv.addContainer('rack', 'ground', { x: p.x + 2, z: p.z + 1, heading: 0, left: true }, { quiet: true }); inv.put(c, 'fillet:game', { quiet: true }); inv.emit('containers'); inv.emit('ground'); return { n: g.sign.trails.get('blood:rig:deer').m.length, rack: c.id }; });
  await sleep(5000);
  const got = await A.evaluate(() => { const g = window.__game, t = g.sign.trails.get('blood:rig:deer'); return { n: t ? t.m.length : 0, smoke: g.smoke.stats() }; });
  result('9 a friend sees the blood, and the rack with the meat on it', put.n > 0 && got.n === put.n && got.smoke.drawn === 1 && got.smoke.hung[0] === 1, { put, got });
  const warn = await Promise.all([A, B].map((pg) => pg.evaluate(() => { const g = window.__game; return { bow: !!g.bow.warned, thr: !!g.throwing.warned }; })));
  result('8 nothing warned', warn.every((w) => !w.bow && !w.thr), { warn });
} catch (e) { log('ERROR', e.stack); process.exitCode = 1; } finally { for (const b of browsers) await b.close().catch(() => {}); }
writeFileSync(path.join(OUT, 'ride.json'), JSON.stringify(results, null, 1));
if (results.length < 7 || results.some((r) => !r.pass)) process.exitCode = 1;
process.exit(process.exitCode || 0);
