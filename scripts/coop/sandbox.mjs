// The sandbox: throwing, skipping, sticking, sharpening, hits on a friend, animals, fines, the harmonica (throw.js, critters.js). Two browsers.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const APP = process.env.APP || 'http://localhost:5293';
const RELAY = process.env.RELAY || 'ws://localhost:8793';
const OUT = path.resolve(arg('out', 'sandbox-out'));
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
  page.on('console', (m) => { if (m.type() === 'error' || /coop|throw|critter/i.test(m.text())) log(`[${name}] ${m.type()}`, m.text().slice(0, 300)); });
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
  const T0 = await A.evaluate(() => { const g = window.__game; return { t: !!g.throwing, c: !!g.critters, warned: [!!(g.throwing || {}).warned, !!(g.critters || {}).warned] }; });
  log('modules', T0);
  const clear = (p) => p.evaluate(() => { const g = window.__game, inv = g.inventory; for (const c of [...inv.containers]) if (c.where === 'hands') { if (c.item === 'inhand' || c.item === 'woodarms') inv.containers.splice(inv.containers.indexOf(c), 1); else { c.where = 'canoe'; c.hand = null; } } for (const l of inv.long) if (l.where === 'hands') { l.where = 'canoe'; l.hand = null; } inv.emit('containers'); });
  // 1 with the mouse: the right button held and let go throws the stone in the hand; the friend sees it fly
  await clear(A); await A.evaluate(() => { const g = window.__game; g.inventory.toHandNew('stone'); });
  await A.mouse.move(640, 300); await A.mouse.down({ button: 'right' }); await sleep(900);
  const drawn = await A.evaluate(() => ({ wind: window.__game.throwing.wind, arms: window.__game.canoe.state.arms && window.__game.canoe.state.arms.kind, can: window.__game.throwing.can(false) }));
  await A.screenshot({ path: path.join(OUT, 'windup.png') });
  const seen = B.evaluate(async () => { for (let i = 0; i < 60; i++) { if (window.__game.throwing.stats().bodies.length) return true; await new Promise((r) => setTimeout(r, 50)); } return false; });
  await A.mouse.up({ button: 'right' }); const saw = await seen;
  const left = await A.evaluate(() => window.__game.inventory.count('stone'));
  result('1 right button held draws back, let go throws; the friend sees it', drawn.wind > 0.8 && drawn.arms === 'throw' && left === 0 && saw, { drawn, left, saw });
  // 2 anything held can be thrown, the heavier the shorter, and lies there after
  const far = await A.evaluate(async () => {
    const g = window.__game, inv = g.inventory, T = g.throwing, out = [], wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const throwIt = async (name, o) => { const n = inv.containers.length + inv.long.length, w = T.held(); if (!w) return out.push({ name, none: true }); const a = T.throwHeld(1); if (!a) return out.push({ name, refused: true }); const obj = a.obj, p0 = a.p.clone(); for (let i = 0; i < 200 && T.bodies.has(a.key) && a.st === 'air'; i++) await wait(50); out.push({ name, kg: +a.kg.toFixed(2), d: +Math.hypot(a.p.x - p0.x, a.p.z - p0.z).toFixed(1), st: a.st, where: obj && obj.where, kept: !obj || inv.containers.includes(obj) || inv.long.includes(obj) }); };
    for (const id of ['wood:branch', 'wood:log', 'hatchet']) { const r = inv.toHandNew(id); if (!r.ok) { out.push({ name: id, why: r.why }); continue; } await throwIt(id); }
    for (const id of ['sleepingbag', 'bucket', 'pack3']) { let c = inv.containers.find((q) => q.item === id); if (!c) c = inv.addContainer(id, 'canoe'); if (!c) { const r = inv.toHandNew(id); if (!r.ok) { out.push({ name: id, why: r.why }); continue; } } else { c.where = 'hands'; c.hand = 0; c.at = null; } await throwIt(id); }
    const pad = inv.long[0]; if (pad) { pad.where = 'hands'; pad.hand = 0; pad.at = null; await throwIt(pad.id); }
    return out;
  });
  const ok2 = far.filter((q) => q.st); result('2 anything thrown lands and is kept, the heavier the shorter', ok2.length >= 5 && ok2.every((q) => q.kept && (q.where === 'ground' || q.st !== 'air')) && Math.max(...ok2.filter((q) => q.kg < 2).map((q) => q.d)) > Math.max(...ok2.filter((q) => q.kg > 4).map((q) => q.d)), { far });
  // 3 a flat fast stone skips; a hatchet edge on sticks in a trunk and is pulled out again
  const sk = await A.evaluate(async () => {
    const g = window.__game, T = g.throwing, W = g.world, p = g.player, wait = (ms) => new Promise((r) => setTimeout(r, ms)); let at = null;
    for (let r = 5; r < 160 && !at; r += 5) for (let a = 0; a < 24 && !at; a++) { const x = p.x + Math.cos(a / 3.82) * r, z = p.z + Math.sin(a / 3.82) * r; if (W.isReady(x, z) && W.shoreAt(x, z) < -20) at = { x, z }; }
    if (!at) return { none: true };
    const dir = W.deeperDir(at.x, at.z), y = W.levelAt(at.x, at.z, 3), b = T.launch({ k: 9001, id: 'stone', kg: 0.25, p: { x: at.x, y: y + 0.9, z: at.z }, v: { x: dir.x * 19, y: -1, z: dir.z * 19 }, spin: 9, whole: false }); b.mine = true;
    for (let i = 0; i < 160 && T.bodies.has(b.key); i++) await wait(50);
    const tr = g.tiles.treesNear(p.x, p.z, 25).filter((t) => !t.shape && !t.box && t.r > 0.12 && Math.hypot(t.x - p.x, t.z - p.z) > 3)[0]; let h = null;
    if (tr) { const inv = g.inventory; for (const c of [...inv.containers]) if (c.where === 'hands' && c.item === 'inhand') inv.containers.splice(inv.containers.indexOf(c), 1); inv.toHandNew('hatchet'); const n = Math.hypot(tr.x - p.x, tr.z - p.z), q = T.throwHeld(1), gy = p.groundAt(tr.x, tr.z); q.p.set(tr.x - (tr.x - p.x) / n * 1.2, gy + 1.4, tr.z - (tr.z - p.z) / n * 1.2); q.v.set((tr.x - p.x) / n * 14, 0.4, (tr.z - p.z) / n * 14); q.ang = 0; q.spin = 2; q.near = null; for (let i = 0; i < 60 && q.st === 'air'; i++) await wait(50); const st = q.st; if (st === 'stuck') T.take(q); h = { st, back: inv.count('hatchet'), hand: !!inv.hands[0] }; }
    return { skips: b.skips, h };
  });
  result('3 a stone skips; a hatchet sticks in a trunk and comes out into the hand', sk.skips >= 2 && sk.h && sk.h.st === 'stuck' && sk.h.hand, sk);
  // 4 a branch sharpened with the left button; shore stones to pick up
  await clear(A); await A.evaluate(() => { const g = window.__game, inv = g.inventory; inv.place('knife', 1); inv.toHandNew('wood:branch'); g.throwing.input.down.add('Mouse0'); g.throwing.use(); });
  await sleep(3500);
  const sh = await A.evaluate(() => { const g = window.__game; g.throwing.input.down.delete('Mouse0'); const h = g.throwing.held(); return { held: h && h.id, blade: g.throwing.blade() }; });
  const st = await A.evaluate(async () => { const g = window.__game, T = g.throwing, W = g.world, p = g.player, inv = g.inventory; for (const c of [...inv.containers]) if (c.where === 'hands') inv.containers.splice(inv.containers.indexOf(c), 1); T.fx = NaN; T.scT = 0; let d = null; for (let r = 1; r < 90 && !d; r += 1.5) for (let a = 0; a < 20 && !d; a++) { const x = p.x + Math.cos(a / 3.18) * r, z = p.z + Math.sin(a / 3.18) * r, s = W.shoreAt(x, z); if (s > 0.6 && s < 2 && p.standAt({ x, z, heading: 0, drop: { ...p.carry.drop } })) d = 1; } await new Promise((r) => setTimeout(r, 900)); const n = T.lie.length; if (n) T.pickStone(T.lie[0]); if (T.lie.length > 1) T.pickStone(T.lie[1]); return { shore: d, n, got: inv.count('stone') }; });
  await A.screenshot({ path: path.join(OUT, 'shore.png') });
  result('4 a stick sharpened by hand; stones on the shore go in the hand', sh.held === 'stick:sharp' && st.n > 0 && st.got >= 1, { sh, st });
  // 5 a friend is hit, and knows by whom
  await clear(A); await stand(A, 2.2, 0.4); await stand(B, -1.6, 0.8); await sleep(1500);
  const hit = await A.evaluate(async () => { const g = window.__game, T = g.throwing, r = [...g.coop.remotes.values()][0], o = r.person, p = g.player; g.inventory.toHandNew('wood:branch'); const b = T.throwHeld(1), n = Math.hypot(o.x - p.x, o.z - p.z); if (!b) return { none: true }; b.p.set(p.x + (o.x - p.x) / n * 0.6, p.groundAt(p.x, p.z) + 1.3, p.z + (o.z - p.z) / n * 0.6); b.v.set((o.x - p.x) / n * 13, 1, (o.z - p.z) / n * 13); b.near = null; await new Promise((q) => setTimeout(q, 1500)); return { n, hit: b.hit.size }; });
  const felt = await B.evaluate(() => ({ hits: window.__game.throwing.hits || 0, note: [...document.querySelectorAll('.note, #note, #notes')].map((e) => e.textContent).join('|').slice(0, 160) }));
  result('5 a friend is hit and told who threw it', hit.hit === 1 && felt.hits === 1, { hit, felt });
  // 6 the animals: about by themselves, and every kind drawn
  const an = await A.evaluate(async () => { const g = window.__game, C = g.critters; await new Promise((r) => setTimeout(r, 1500)); const t0 = performance.now(); for (let i = 0; i < 100; i++) { C.update(0.001, false); g.throwing.after(0.001, false); } const ms = +((performance.now() - t0) / 100).toFixed(3); return { ms, ...C.stats(), warned: !!C.warned || !!g.throwing.warned }; });
  const pics = await A.evaluate(async () => {
    const g = window.__game, C = g.critters, p = g.player, v = g.fauna.view, out = [], base = C.step.bind(C); C.step = (a, dt, w) => (a.posed ? true : base(a, dt, w)); C.scanT = 1e9; C.list = [];
    const L = ['squirrel', 'chipmunk', 'jay', 'grouse', 'hare', 'fox', 'turtle', 'duck', 'heron', 'deer'];
    L.forEach((k, i) => { const d = k === 'deer' ? 7 : k === 'fox' || k === 'heron' ? 4.5 : 2.6, s = k === 'deer' ? 1.5 : k === 'heron' ? -2.4 : k === 'fox' ? 0.2 : (i < 3 ? i - 5 : i - 1) * 0.42; const a = { id: `pose${i}`, kind: k, d: { ...C.constructor, ...{} }, x: p.x + v.x * d - v.z * s, z: p.z + v.z * d + v.x * s }; const c = C.add({ id: a.id, kind: k, x: a.x, z: a.z }); if (!c) { out.push(k); return; } c.x = a.x; c.z = a.z; c.d = { ...c.d, swim: false }; c.posed = true; c.heading = Math.atan2(-v.x, -v.z) + 0.3; c.state = 'idle'; });
    await new Promise((r) => setTimeout(r, 1200)); return { n: C.list.length, missing: out };
  });
  await A.evaluate(() => { const g = window.__game; g.chase.viewPitch = -0.28; }); await sleep(600);
  await A.screenshot({ path: path.join(OUT, 'animals.png') });
  await A.evaluate(() => { const C = window.__game.critters; C.list = []; C.scanT = 0; });
  result('6 animals are about, and all ten kinds draw', an.n > 0 && an.ms < 1 && !an.warned && pics.n >= 9, { an, pics });
  // 7 a hare killed in July: it lies there on both screens, it goes in the hand, the outfitter's fine is paid once
  const k = await A.evaluate(async () => {
    const g = window.__game, C = g.critters, T = g.throwing, p = g.player, wait = (ms) => new Promise((r) => setTimeout(r, ms)); for (const c of [...g.inventory.containers]) if (c.where === 'hands') g.inventory.containers.splice(g.inventory.containers.indexOf(c), 1);
    if (g.profile.s.money < 200) g.profile.s.money = 200; const m0 = g.profile.s.money, a = C.force('hare', 5); a.x = p.x + 3; a.z = p.z; a.hx = a.x; await wait(60);
    const b = T.launch({ k: 9100, id: 'wood:log', kg: 3, p: { x: a.x - 0.5, y: p.groundAt(a.x, a.z) + 0.25, z: a.z }, v: { x: 16, y: 0, z: 0 }, spin: 0, whole: false }); b.mine = true; await wait(900);
    const dead = C.dead.length, note = C.stat.kills, m1 = g.profile.s.money; if (!dead) return { dead, note, hp: a.hp }; await wait(600); return { dead, kills: note, m0, m1 };
  });
  const onB = await B.evaluate(() => window.__game.critters.dead.length);
  const fine = await A.evaluate(async () => { const g = window.__game, C = g.critters, d = C.dead[0]; if (!d) return null; const r = g.inventory.toHandNew(`game:${d.kind}`, { data: { kill: d.id, poached: d.kind } }); C.unDead(d); const was = C.outfitter, m0 = g.profile.s.money, f0 = C.stat.fines; C.outfitter = { visit: true }; C.law(); C.law(); C.outfitter = was; return { ok: r.ok, paid: m0 - g.profile.s.money, fines: C.stat.fines - f0, name: g.throwing.held().id }; });
  await sleep(500); const gone = await B.evaluate(() => window.__game.critters.dead.length);
  result('7 a kill out of season: on both screens, in the hand, fined once', k.dead === 1 && onB === 1 && gone === 0 && fine && fine.ok && fine.paid === 40 && fine.fines === 1, { k, onB, gone, fine });
  // 8 dressed with the knife; the harmonica heard by the friend
  await A.evaluate(() => { const g = window.__game; g.throwing.input.down.add('Mouse0'); g.throwing.use(); }); await sleep(3600);
  const meat = await A.evaluate(() => { const g = window.__game; g.throwing.input.down.delete('Mouse0'); return g.inventory.containers.reduce((n, c) => n + c.grid.filter((e) => e.id === 'fillet:game').length, 0); });
  await clear(A); await A.evaluate(() => { const g = window.__game; g.inventory.toHandNew('harmonica'); g.throwing.input.down.add('Mouse0'); }); await sleep(700);
  await A.screenshot({ path: path.join(OUT, 'harp.png') });
  const harp = { note: await A.evaluate(() => window.__game.throwing.note), arms: await A.evaluate(() => (window.__game.canoe.state.arms || {}).kind) }; await A.evaluate(() => window.__game.throwing.input.down.delete('Mouse0')); await sleep(300); harp.after = await A.evaluate(() => window.__game.throwing.note);
  const w = await Promise.all([A, B].map((p) => p.evaluate(() => [!!window.__game.throwing.warned, !!window.__game.critters.warned])));
  result('8 the hare dressed to meat; the harmonica plays while held', meat === 2 && harp.note >= 0 && harp.arms === 'harp' && harp.after === -1 && w.flat().every((q) => !q), { meat, harp, w });
} catch (e) { log('ERROR', e.stack); process.exitCode = 1; } finally { for (const b of browsers) await b.close().catch(() => {}); }
writeFileSync(path.join(OUT, 'sandbox.json'), JSON.stringify(results, null, 1));
if (results.some((r) => !r.pass)) process.exitCode = 1;
