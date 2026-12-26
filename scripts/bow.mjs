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

const MAP = arg('map', 'small'), ONLY = arg('only', '');
// The bow in one browser: bought, drawn, let go; trunks, ground, water; an animal; made by hand; from the stern (bow.js).
//   node scripts/bow.mjs [--map small|big] --out out-bow
const errs = [];
const b = await launch(), ctx = await b.newContext({ viewport: { width: 1280, height: 800 } }), P = await ctx.newPage();
P.on('pageerror', (e) => { errs.push(e.message); log('pageerror', (e.stack || e.message).slice(0, 600)); });
P.on('console', (m) => { if (!/KHR_parallel_shader_compile|GPU stall/.test(m.text()) && (m.type() === 'error' || /bow|throw|critter|sign|smoke|notebook|Shader|THREE/i.test(m.text()))) { errs.push(m.text().slice(0, 200)); log(m.type(), m.text().slice(0, 300)); } });
const until = async (fn, a, ms = 120000) => { const t = Date.now(); while (Date.now() - t < ms) { try { const v = await P.evaluate(fn, a); if (v) return v; } catch { /* a reload */ } await sleep(250); } throw new Error('timed out: ' + String(fn).slice(0, 120)); };
const shot = async (n) => { await P.screenshot({ path: path.join(OUT, `${n}.jpg`), quality: 84, type: 'jpeg' }); log('shot', n); };
const clear = () => P.evaluate(() => { const g = window.__game, inv = g.inventory; for (const c of [...inv.containers]) if (c.where === 'hands') { if (c.item === 'inhand' || c.item === 'woodarms') inv.containers.splice(inv.containers.indexOf(c), 1); else { c.where = 'canoe'; c.hand = null; } } for (const l of inv.long) if (l.where === 'hands') { l.where = 'canoe'; l.hand = null; } inv.emit('containers'); });
// the look turned so the dot is on (x, y, z), then the mouse put exactly there
const aimAt = async (t) => {
  if (await P.evaluate(() => window.__game.player.mode === 'walk')) { // on foot the dot is the middle of the screen: the look turned until the middle is on it
    await P.evaluate((t) => { const g = window.__game, c = g.chase, p = g.player; c.locked = true; p.heading = c.viewYaw = Math.atan2(-(t.z - p.z), t.x - p.x); c.viewPitch = 0; }, t); await sleep(700); let e = null;
    for (let i = 0; i < 14; i++) { e = await P.evaluate((t) => { const g = window.__game, c = g.chase, d = g.camera.getWorldDirection(new g.THREE.Vector3()), q = new g.THREE.Vector3(t.x, t.y, t.z).sub(g.camera.position).normalize(), w = (a) => Math.atan2(Math.sin(a), Math.cos(a)); const ey = w(Math.atan2(-q.z, q.x) - Math.atan2(-d.z, d.x)), ep = Math.asin(q.y) - Math.asin(d.y); c.viewYaw = w(c.viewYaw + ey * 0.8); c.viewPitch = Math.max(-1.2, Math.min(0.9, c.viewPitch + ep * 0.8)); return [+ey.toFixed(3), +ep.toFixed(3)]; }, t); await sleep(220); if (Math.abs(e[0]) + Math.abs(e[1]) < 0.004) break; }
    return e;
  }
  for (let i = 0; i < 3; i++) { await P.evaluate((t) => { const g = window.__game, c = g.chase, p = g.player, cam = g.camera.position; c.locked = false; c.userYaw = Math.atan2(Math.sin(Math.atan2(-(t.z - cam.z), t.x - cam.x) - p.heading), Math.cos(Math.atan2(-(t.z - cam.z), t.x - cam.x) - p.heading)); c.lastInput = performance.now() + 1e6; }, t); await sleep(500); }
  const s = await P.evaluate((t) => { const g = window.__game, v = new g.THREE.Vector3(t.x, t.y, t.z).project(g.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }, t);
  await P.mouse.move(Math.max(5, Math.min(1275, s[0])), Math.max(5, Math.min(795, s[1]))); await sleep(120); return s;
};
const shoot = async (ms = 1900, pic = null, aim = null) => {
  await P.mouse.down({ button: 'right' }); await sleep(aim ? 1100 : ms); if (aim) log("aim", await aimAt(aim)); if (pic) await shot(pic);
  const at = await P.evaluate(() => { const B = window.__game.bow; return { ...B.stats(), dir: B.view.dir.toArray().map((q) => +q.toFixed(3)), grip: B.view.grip.toArray().map((q) => +q.toFixed(2)) }; });
  await P.evaluate(() => { const T = window.__game.throwing, f = T.launch.bind(T); T.launch = (o) => { const b = f(o); window.__last = { b, from: b.p.toArray(), v: b.v.length() }; T.launch = f; return b; }; });
  await P.mouse.up({ button: 'right' });
  const t0 = Date.now(); while (Date.now() - t0 < 9000 && !(await P.evaluate(() => window.__last && window.__last.b.st !== 'air'))) await sleep(60);
  const r = await P.evaluate(() => { const l = window.__last; window.__last = null; if (!l) return null; return { st: l.b.st, flat: !!l.b.flat, p: l.b.p.toArray().map((q) => +q.toFixed(2)), from: l.from.map((q) => +q.toFixed(2)), v: +l.v.toFixed(1), key: l.b.key }; });
  return { at, r };
};
const d2 = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const run = async (n, name, fn) => { if (ONLY && !ONLY.split(',').includes(String(n))) return; try { const [ok, more] = await fn(); result(`${n} ${name}`, !!ok, more); } catch (e) { result(`${n} ${name}`, false, { error: String(e.message || e).slice(0, 300) }); await shot(`failed-${n}`).catch(() => {}); } };
try {
  await P.goto(`${APP}/?map=${MAP}`);
  await until(() => window.__game && window.__game.title && typeof window.__game.step === 'function', null, 200000);
  await P.evaluate(async () => { const g = window.__game, ep = g.world.entryPoints.find((e) => e.ep === 30); g.title.setPick('sandbox'); await g.title.newSeason(ep, { confirm: false }); });
  await until(() => window.__game.title.state === 'game' && !window.__game.player.teleporting); await sleep(2500);
  const buy = await P.evaluate(() => { const g = window.__game, s = g.shop, ep = 30; g.profile.s.money = 500; const ids = ['bow:recurve', 'arrow', 'cord'], L = s.shelfStock('gear', ep).filter((q) => ids.includes(q.id)).map((q) => [q.id, q.price]); const r = ids.map((id) => { const q = s.buy(id, ep); return q && (q.ok || q.words); }); return { L, r, bow: g.inventory.count('bow:recurve'), arrows: g.inventory.count('arrow'), cord: g.inventory.count('cord'), money: g.profile.s.money }; });
  await run(1, 'the store sells a bow, six arrows and cord', async () => [buy.L.length === 3 && buy.bow === 1 && buy.arrows === 6 && buy.cord === 1, buy]);
  const site = await P.evaluate(async () => { const g = window.__game, ep = g.world.entryPoints.find((e) => e.ep === 30), s = g.world.campsites.slice().sort((a, b) => Math.hypot(a.x - ep.x, a.z - ep.z) - Math.hypot(b.x - ep.x, b.z - ep.z))[1]; g.outfitter.arrival = null; if (g.outfitter.open) g.outfitter.hide(); await g.player.teleport(s.x, s.z); g.day.setClock(2026, 190, 10.5); g.day.running = true; return { x: s.x, z: s.z }; });
  await until(() => !window.__game.player.teleporting); await P.evaluate(() => { const g = window.__game; g.outfitter.arrival = null; if (g.outfitter.open) g.outfitter.hide(); }); await sleep(3000);
  const L = await until((s) => { const g = window.__game, c = g.camp.nearestSite(s.x, s.z, 80, true); if (!c || !c.layout) return null; const F = c.layout.fire, p = g.player; let ok = false; for (let k = 0; k < 48 && !ok; k++) ok = p.standAt({ x: F.x + 2.2 * Math.cos(k / 4), z: F.z + 2.2 * Math.sin(k / 4), heading: 0, drop: { x: F.x + Math.cos(k) * (4 + k / 8), z: F.z + Math.sin(k) * (4 + k / 8), heading: 0 } }); if (g.chase.snap) g.chase.snap(); return ok ? { F: { x: F.x, y: F.y, z: F.z }, S: { x: p.x, z: p.z } } : null; }, site); log('at the ring', L);
  await sleep(1500); await P.evaluate(() => { const g = window.__game; g.critters.scanT = 1e9; g.critters.list = []; });
  const arm = async (bow = 'bow:recurve', arrow = 'arrow', n = 12) => { await clear(); await P.evaluate(([bow, arrow, n]) => { const g = window.__game, inv = g.inventory; for (const id of ['arrow', 'arrow:stick']) for (const c of inv.containers) c.grid = c.grid.filter((e) => e.id !== id); inv.toHandNew(bow, { hand: 1 }); inv.toHandNew(arrow, { qty: n, hand: 0 }); }, [bow, arrow, n]); };
  // the clearest way from where he stands: a yaw and how far it is open
  const open = () => P.evaluate(() => { const g = window.__game, p = g.player, w = g.world, y0 = p.groundAt(p.x, p.z) + 1.5; let best = null; for (let a = 0; a < 6.28; a += 0.13) { let d = 2; for (; d < 45; d += 1) { const x = p.x + Math.cos(a) * d, z = p.z - Math.sin(a) * d; if (!w.isReady(x, z) || w.shoreAt(x, z) < 0.6 || p.groundAt(x, z) > y0 - 0.5 || g.tiles.treesNear(x, z, 1.4).some((t) => !(t.shape && t.log) && Math.hypot(t.x - x, t.z - z) < (t.r || 1) + 0.9)) break; } if (!best || d > best.d) best = { a, d }; } return best; });
  const way = await open(); log('open way', way);
  const spot = (d) => P.evaluate(([w, d]) => { const p = window.__game.player, x = p.x + Math.cos(w.a) * d, z = p.z - Math.sin(w.a) * d; return { x, z, y: p.groundAt(x, z) }; }, [way, d]);
  await run(2, 'held it draws, arms and string; let go it flies; the dot is where it lands', async () => {
    await arm(); const t = await spot(Math.min(way.d - 1, 9)); await aimAt(t); await shot('2-in-hand');
    const s = await shoot(1900, '2-drawn', t), n = await P.evaluate(() => window.__game.inventory.count('arrow'));
    const g = s.r && Math.hypot(s.r.p[0] - t.x, s.r.p[2] - t.z);
    await P.evaluate(() => window.__game.chase.setMode('first')); await sleep(600); await P.mouse.down({ button: 'right' }); await sleep(1900); await shot('2-first'); await P.mouse.up({ button: 'right' }); await sleep(900); await P.evaluate(() => window.__game.chase.setMode('third')); await sleep(400);
    return [s.at.pull === 1 && s.at.friends && s.r && s.r.st === 'stuck' && s.r.v > 42 && n === 11 && g < 0.7, { ...s, off: g, n }];
  });
  await run(3, 'the steady moment: loose at first, still at full draw, shaking when held too long', async () => {
    await arm(); await P.mouse.move(640, 380); const q = []; await P.mouse.down({ button: 'right' }); for (const ms of [500, 1400, 8000]) { await sleep(ms); q.push(await P.evaluate(() => window.__game.bow.shake)); } await P.mouse.up({ button: 'right' }); await sleep(800); return [q[0] > 0.015 && q[1] < 0.006 && q[2] > q[1] * 2, { q }];
  });
  await run(4, 'a trunk takes it; it is pulled out with E, into the hand', async () => {
    await arm(); const t = await P.evaluate(() => { const g = window.__game, p = g.player; const y0 = p.groundAt(p.x, p.z); const L = g.tiles.treesNear(p.x, p.z, 16).filter((t) => !t.shape && !t.box && t.r > 0.1 && t.r < 0.5).map((t) => ({ x: t.x, z: t.z, r: t.r, d: Math.hypot(t.x - p.x, t.z - p.z), y: p.groundAt(t.x, t.z) + 1.3 })).filter((t) => t.d > 4 && Math.abs(t.y - y0 - 1.3) < 1.2).sort((a, b) => a.d - b.d); return L.find((t) => !g.tiles.treesNear((t.x + p.x) / 2, (t.z + p.z) / 2, t.d / 2).some((q) => { if (Math.hypot(q.x - t.x, q.z - t.z) < 0.2) return false; const u = ((q.x - p.x) * (t.x - p.x) + (q.z - p.z) * (t.z - p.z)) / (t.d * t.d); return u > 0 && u < 1 && Math.hypot(p.x + (t.x - p.x) * u - q.x, p.z + (t.z - p.z) * u - q.z) < (q.r || 1) + 0.4; })) || L[0]; });
    if (!t) return [false, { none: true }]; await aimAt(t); const s = await shoot(1900, '4-aim', t); await shot('4-trunk'); const d = s.r ? Math.hypot(s.r.p[0] - t.x, s.r.p[2] - t.z) : 99;
    const back = await P.evaluate(async (key) => { const g = window.__game, T = g.throwing, b = T.bodies.get(key), p = g.player; if (!b) return null; const n0 = g.inventory.count('arrow'); p.x = b.p.x - b.v.x * 0; const v = new g.THREE.Vector3(1, 0, 0).applyQuaternion(b.q); p.standAt({ x: b.p.x - v.x * 0.9, z: b.p.z - v.z * 0.9, heading: 0, drop: { ...p.carry.drop } }); T.take(b); return { n0, n1: g.inventory.count('arrow'), left: T.bodies.has(key), hand: g.inventory.hands.map((h) => h && h.container && g.inventory.cont(h.container).grid.map((e) => [e.id, e.qty])) }; }, s.r && s.r.key);
    await P.evaluate((F) => { const p = window.__game.player; p.standAt({ x: F.x, z: F.z, heading: 0, drop: { ...p.carry.drop } }); }, L.S);
    return [s.r && s.r.st === 'stuck' && !s.r.flat && d < t.r + 0.6 && back && back.n1 === back.n0 + 1 && !back.left, { t, s: s.r, d, back }];
  });
  await run(5, 'it drops with distance: held level it falls short, by the sum', async () => {
    const r = await P.evaluate(async () => { const g = window.__game, T = g.throwing, V = g.THREE.Vector3, out = []; const p = g.player, W = g.world; let at = null; for (let r = 20; r < 400 && !at; r += 8) for (let a = 0; a < 24 && !at; a++) { const x = p.x + Math.cos(a / 3.82) * r, z = p.z + Math.sin(a / 3.82) * r; if (W.isReady(x, z) && W.shoreAt(x, z) < -30) at = { x, z }; } if (!at) return null; const d = W.deeperDir(at.x, at.z), y = W.levelAt(at.x, at.z, 3); for (const v of [46, 26]) { const b = T.shoot('arrow', 0.03, new V(at.x, y + 1.5, at.z), new V(d.x * v, 0, d.z * v)); let k = 0; while (b.st === 'air' && k++ < 200) await new Promise((q) => setTimeout(q, 30)); out.push({ v, st: b.st, far: +Math.hypot(b.p.x - at.x, b.p.z - at.z).toFixed(1) }); } return out; });
    return [r && r[0].st === 'float' && r[0].far > 20 && r[0].far < 27 && r[1].far > 11 && r[1].far < 16, { r }];
  });
  await run(6, 'a hare falls to one, a deer goes on with it in its side', async () => {
    await arm(); const put = (kind, d) => P.evaluate(([w, d, kind]) => { const g = window.__game, C = g.critters, p = g.player; C.list = []; C.scanT = 1e9; const a = C.force(kind, 5); a.x = p.x + Math.cos(w.a) * d; a.z = p.z - Math.sin(w.a) * d; a.hx = a.x; a.hz = a.z; a.heading = w.a + 1.57; a.d = { ...a.d, see: 0 }; a.hold = 1e9; window.__a = a; return { x: a.x, z: a.z, y: p.groundAt(a.x, a.z) + (kind === 'deer' ? 0.85 : 0.14) }; }, [way, d, kind]);
    const dist = Math.min(way.d - 1, 11), h = await put('hare', dist); await sleep(300); await aimAt(h); await shot('6-hare'); const s1 = await shoot(1900, null, h); const dead = await P.evaluate(() => window.__game.critters.dead.map((q) => q.kind));
    const de = await put('deer', dist); await sleep(300); await aimAt(de); const s2 = await shoot(1900, '6-deer', de); await sleep(150); await shot('6-deer-hit'); const w = await P.evaluate(() => { const a = window.__a, B = window.__game.bow; return { hp: a.hp, state: a.state, in: B.lost.length }; });
    return [dead.includes('hare') && w.hp < 190 && w.hp > 0 && w.in === 1 && w.state === 'flee', { hare: s1.r, dead, deer: s2.r, w }];
  });
  await run(7, 'made by hand: a stick and cord, a sharp stick and a feather', async () => {
    await clear(); const lie = await P.evaluate(async () => { const g = window.__game, p = g.player, B = g.bow, W = g.world; B.fx = NaN; B.scT = 0; for (let r = 1; r < 60 && !B.lie.length; r += 2) for (let a = 0; a < 12 && !B.lie.length; a++) { const x = p.x + Math.cos(a / 1.9) * r, z = p.z + Math.sin(a / 1.9) * r, s = W.shoreAt(x, z); if (s > 2 && s < 8) { p.standAt({ x, z, heading: 0, drop: { ...p.carry.drop } }); B.fx = NaN; B.scatter(); } } return B.lie.length; });
    const f = await P.evaluate(() => { const g = window.__game, B = g.bow; if (B.lie[0]) B.pickFeather(B.lie[0]); return g.inventory.count('feather'); }); await clear();
    const make = async (ids) => { await clear(); await P.evaluate((ids) => { const inv = window.__game.inventory; inv.place('knife', 1); for (const id of ids) inv.toHandNew(id); window.__game.chase.locked = true; }, ids); await sleep(900); await P.mouse.move(640, 400); await P.mouse.down(); await sleep(700); await shot(`7-${ids[1]}`); await sleep(5600); await P.mouse.up(); await P.evaluate(() => { window.__game.chase.locked = false; }); await sleep(300); return P.evaluate(() => { const inv = window.__game.inventory; return inv.hands.map((h) => h && h.container && inv.cont(h.container).grid.map((e) => [e.id, e.qty])); }); };
    const bow = await make(['wood:branch', 'cord']), ar = await make(['stick:sharp', 'feather']);
    return [lie > 0 && f >= 1 && JSON.stringify(bow).includes('bow:stick') && JSON.stringify(ar).includes('["arrow:stick",2]'), { lie, f, bow, ar }];
  });
  await run(8, 'the stick bow: weaker, shorter, and draws as it is', async () => {
    await P.evaluate((F) => { const p = window.__game.player; p.standAt({ x: F.x, z: F.z, heading: 0, drop: { ...p.carry.drop } }); }, L.S); await arm('bow:stick', 'arrow:stick', 4); const t = await spot(Math.min(way.d - 1, 8)); await aimAt(t); const s = await shoot(1600, '8-stick', t); const off = s.r && Math.hypot(s.r.p[0] - t.x, s.r.p[2] - t.z); return [s.r && s.r.v < 26 && s.r.v > 20 && off < 1.2, { s: s.r, off }];
  });
  await run(9, 'from the stern of your own canoe, the paddle resting', async () => {
    const at = await P.evaluate(async () => { const g = window.__game, W = g.world, p = g.player; let b = null; for (let r = 20; r < 500 && !b; r += 6) for (let a = 0; a < 6.28 && !b; a += 0.2) { const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; if (W.isReady(x, z) && W.shoreAt(x, z) < -18) b = { x, z }; } if (!b) return null; await p.teleport(b.x, b.z); return b; });
    await until(() => !window.__game.player.teleporting); await sleep(2500); await P.evaluate(() => { const g = window.__game; g.outfitter.arrival = null; if (g.outfitter.open) g.outfitter.hide(); }); await arm(); const m = await P.evaluate(() => window.__game.player.mode);
    const t = await P.evaluate(() => { const p = window.__game.player, w = window.__game.world, a = p.heading + 0.5; const x = p.x + Math.cos(a) * 14, z = p.z - Math.sin(a) * 14; return { x, z, y: w.levelAt(x, z, 3) }; });
    await aimAt(t); await P.keyboard.down('w'); const s = await shoot(1900, '9-stern'); await P.keyboard.up('w'); const off = s.r && Math.hypot(s.r.p[0] - t.x, s.r.p[2] - t.z); const t2 = await P.evaluate(() => { const p = window.__game.player, w = window.__game.world, a = p.heading - 1.3; const x = p.x + Math.cos(a) * 12, z = p.z - Math.sin(a) * 12; return { x, z, y: w.levelAt(x, z, 3) }; }); await aimAt(t2); const s2 = await shoot(1900, '9-stern-right');
    const got = await P.evaluate((key) => { const g = window.__game, T = g.throwing, b = T.bodies.get(key); if (!b) return null; const n = g.inventory.count('arrow'); T.take(b); return g.inventory.count('arrow') - n; }, s2.r && s2.r.key);
    return [m === 'paddle' && s.r && s.r.st === 'float' && off < 2.5 && s2.r && s2.r.st === 'float' && s2.at.side === -1 && got === 1, { at, m, s: s.r, off, right: s2.r, side: s2.at.side, got }];
  });
  /*MORE*/
  const w = await P.evaluate(() => { const g = window.__game, out = {}; for (const k of ['throwing', 'critters', 'bow', 'sign', 'smoke', 'notebook']) out[k] = !!(g[k] && g[k].warned); const t = performance.now(); for (let i = 0; i < 200; i++) { g.bow.after_(0.001, false); g.bow.posed(); } out.ms = +((performance.now() - t) / 200).toFixed(4); return out; });
  await run(99, 'nothing warned, and it costs next to nothing a frame', async () => [Object.entries(w).every(([k, v]) => k === 'ms' ? v < 0.3 : !v) && !errs.some((e) => /pageerror|TypeError|ReferenceError|Shader/i.test(e)), { w, errs: errs.slice(0, 6) }]);
} catch (e) { log('FAILED', e.stack || e); result('the run', false, { error: String(e.message || e).slice(0, 300) }); await shot('failed').catch(() => {}); }
writeFileSync(path.join(OUT, 'bow.json'), JSON.stringify(results, null, 1));
await b.close(); process.exit(results.length && results.every((r) => r.pass) ? 0 : 1);
