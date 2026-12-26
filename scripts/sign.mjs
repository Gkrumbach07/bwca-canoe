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
// Tracks and blood (sign.js), the smoking rack (smoke.js), what is dressed, the bear's nose, the field notes (fieldbook.js). One browser.
//   node scripts/sign.mjs [--map small|big] --out out-sign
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
  const F = L.F, still = () => P.evaluate(() => { const g = window.__game; g.critters.scanT = 1e9; g.critters.list = []; });
  // the longest open way from the ring, for an animal to stand on
  const way = await P.evaluate(() => { const g = window.__game, p = g.player, w = g.world; let best = null; for (let a = 0; a < 6.28; a += 0.13) { let d = 2; for (; d < 40; d += 1) { const x = p.x + Math.cos(a) * d, z = p.z - Math.sin(a) * d; if (!w.isReady(x, z) || w.shoreAt(x, z) < 1 || g.tiles.treesNear(x, z, 0.8).some((t) => Math.hypot(t.x - x, t.z - z) < (t.r || 1) + 0.4)) break; } if (!best || d > best.d) best = { a, d }; } return best; });
  const put = (kind, d) => P.evaluate(([w, d, kind]) => { const g = window.__game, C = g.critters, p = g.player; C.scanT = 1e9; const a = C.force(kind, 5); a.x = a.hx = p.x + Math.cos(w.a) * d; a.z = a.hz = p.z - Math.sin(w.a) * d; a.d = { ...a.d, see: 0 }; a.hold = 1e9; a.id = `rig:${kind}`; window.__a = a; return { x: a.x, z: a.z }; }, [way, d, kind]);
  const look = (x, z, up = 0) => P.evaluate(([x, z, up]) => { const g = window.__game, p = g.player; g.chase.locked = true; p.heading = g.chase.viewYaw = Math.atan2(-(z - p.z), x - p.x); g.chase.viewPitch = up; }, [x, z, up]);
  // stood by the openest bit of a trail, looking along it, down at it
  const by = (id, tile) => P.evaluate(([id, tile]) => { const g = window.__game, p = g.player, T = g.sign.trails.get(id).m.filter((m) => tile == null || m.tile === tile), D = p.carry.drop, L = Math.min(9, T.length - 1); let j = 0, bad = 1e9;
    for (let i = 0; i + L < T.length; i++) { let n = 0; for (let k = 0; k <= L; k++) { const m = T[i + k]; n += g.tiles.treesNear(m.x, m.z, 3).length + (g.world.shoreAt(m.x, m.z) < 1 ? 2 : 0) + (Math.hypot(m.x - D.x, m.z - D.z) < 3 ? 5 : 0); } if (n < bad) { bad = n; j = i; } }
    const m = T[j], e = T[j + L]; let ok = false; for (let k = 0; k < 24 && !ok; k++) ok = p.standAt({ x: m.x + Math.cos(k) * 0.6, z: m.z + Math.sin(k) * 0.6, heading: 0, drop: { ...D } }); g.chase.locked = true; g.chase.setMode('first'); p.heading = g.chase.viewYaw = Math.atan2(-(e.z - p.z), e.x - p.x); return { ok, bad, e: { x: e.x, z: e.z }, m: [m.x - p.x, m.z - p.z] }; }, [id, tile]).then(async (q) => { log('by', q); await sleep(500); await look(q.e.x, q.e.z, -0.6); }); // (the first frame in the eyes levels the look)
  await run(1, 'in the snow a deer leaves its trail, and it ends where the deer is', async () => {
    await P.evaluate(() => window.__game.day.setClock(2026, 20, 11)); await sleep(1500); await still(); const at = await put('deer', Math.min(way.d - 1, 12)); await sleep(900);
    const r = await P.evaluate(() => { const g = window.__game, a = window.__a, t = g.sign.trails.get(a.id), T = t.m.filter((m) => m.tile === 0), e = T[T.length - 1], gaps = T.slice(1).map((m, i) => Math.hypot(m.x - T[i].x, m.z - T[i].z)); return { n: T.length, end: Math.hypot(e.x - a.x, e.z - a.z), long: Math.hypot(T[0].x - a.x, T[0].z - a.z), gap: Math.max(...gaps), fresh: e.k > T[0].k, drop: t.m.filter((m) => m.tile > 6).length }; });
    await by(await P.evaluate(() => window.__a.id), 0);
    await sleep(2500);
    const s = await P.evaluate(() => window.__game.sign.stats()); await shot('1-snow'); return [r.n > 40 && r.end < 1.2 && r.long > 12 && r.fresh && s.drawn > 20, { at, r, s }];
  });
  await run(2, 'nothing of it shimmers as the view moves slowly', async () => {
    const film = (on) => P.evaluate(async (on) => { const g = window.__game, c = document.createElement('canvas'); c.width = 640; c.height = 400; const q = c.getContext('2d', { willReadFrequently: true }), R = g.renderer.domElement, y0 = g.chase.viewYaw; let last = null; const out = []; g.day.running = false;
      for (let i = 0; i < 12; i++) { g.chase.viewYaw = y0 + i * 0.0008; g.sign.mesh.visible = on; await new Promise((r) => requestAnimationFrame(() => { g.sign.mesh.visible = on; r(); })); await new Promise((r) => requestAnimationFrame(() => { q.drawImage(R, 0, 0, 640, 400); r(); })); const d = q.getImageData(0, 160, 640, 240).data; if (last) { let s = 0, big = 0; for (let k = 0; k < d.length; k += 4) { const e = Math.abs(d[k + 1] - last[k + 1]); s += e; if (e > 24) big++; } out.push([s / (d.length / 4), big]); } last = d; } g.chase.viewYaw = y0; g.day.running = true; const m = (j) => out.reduce((a, b) => a + b[j], 0) / out.length; return { mean: +m(0).toFixed(3), big: +m(1).toFixed(1) }; }, on);
    await sleep(500); const off = await film(false), on = await film(true), off2 = await film(false); const seen = await P.evaluate(async () => { const g = window.__game, c = document.createElement('canvas'); c.width = 640; c.height = 400; const q = c.getContext('2d', { willReadFrequently: true }), R = g.renderer.domElement, raf = () => new Promise((r) => requestAnimationFrame(r)); const grab = async (v) => { for (let i = 0; i < 3; i++) { g.sign.mesh.visible = v; await raf(); } g.sign.mesh.visible = v; q.drawImage(R, 0, 0, 640, 400); return q.getImageData(0, 100, 640, 300).data; }; const a = await grab(false), b = await grab(true), c2 = await grab(false), n = (u, v) => { let k = 0; for (let i = 0; i < u.length; i += 4) if (Math.abs(u[i] - v[i]) > 12) k++; return k; }; return { marks: n(a, b), noise: n(a, c2) }; });
    await P.evaluate(() => { window.__game.sign.dirty = true; }); return [seen.marks > seen.noise + 60 && on.mean < Math.max(off.mean, off2.mean) * 1.25 + 0.15, { seen, off, on, off2 }];
  });
  await run(3, 'a hurt deer bleeds as it goes, and lies at the end of the blood', async () => {
    await P.evaluate((S) => { const g = window.__game, p = g.player; g.chase.setMode('third'); g.day.setClock(2026, 190, 10.5); p.standAt({ x: S.x, z: S.z, heading: 0, drop: { ...p.carry.drop } }); }, L.S); await sleep(1200); await still(); await put('deer', Math.min(way.d - 1, 11)); await sleep(500);
    await P.evaluate(() => { const g = window.__game, a = window.__a, V = g.THREE.Vector3, y = a.y + 0.85, p = g.player, dx = a.x - p.x, dz = a.z - p.z, d = Math.hypot(dx, dz); g.throwing.shoot('arrow', 0.03, new V(a.x - dx / d * 2.5, y, a.z - dz / d * 2.5), new V(dx / d * 46, 0, dz / d * 46)); }); const t0 = Date.now(); let r = null;
    while (Date.now() - t0 < 60000) { await sleep(1000); r = await P.evaluate(() => { const g = window.__game, a = window.__a, d = g.critters.dead.find((q) => q.id === a.id), t = g.sign.trails.get(`blood:${a.id}`), n = t ? t.m.length : 0; return { n, dead: d ? [d.x, d.z] : null, hp: +a.hp.toFixed(1), end: d && t ? Math.hypot(t.m[n - 1].x - d.x, t.m[n - 1].z - d.z) : null, gap: t ? Math.max(0, ...t.m.slice(1).map((m, i) => Math.hypot(m.x - t.m[i].x, m.z - t.m[i].z))) : null, from: t && d ? Math.hypot(t.m[0].x - d.x, t.m[0].z - d.z) : null, arrow: [...g.throwing.bodies.values()].filter((b) => b.arrow && b.mine).map((b) => [b.st, d ? +Math.hypot(b.p.x - d.x, b.p.z - d.z).toFixed(2) : null]) }; }); if (r.dead) break; }
    if (r.dead) { await sleep(400); r.arrow = await P.evaluate(() => { const g = window.__game, d = g.critters.dead.find((q) => q.id === window.__a.id); return [...g.throwing.bodies.values()].filter((b) => b.arrow && b.mine).map((b) => [b.st, +Math.hypot(b.p.x - d.x, b.p.z - d.z).toFixed(2)]); }); await by(await P.evaluate(() => `blood:${window.__a.id}`), null); await sleep(2500); await shot('3-blood'); }
    return [r.dead && r.n > 8 && r.end < 2 && r.gap < 4 && r.arrow.some((q) => q[0] === 'stuck' && q[1] < 1), r];
  });
  await run('3b', 'blood on open ground is seen, and red', async () => {
    await P.evaluate(([S, w]) => { const g = window.__game, p = g.player; p.standAt({ x: S.x, z: S.z, heading: 0, drop: { ...p.carry.drop } }); for (let d = 1.5; d < 8; d += 0.9) g.sign.drip({ id: 'rig:line', kind: 'deer', x: p.x + Math.cos(w.a) * d, z: p.z - Math.sin(w.a) * d }, 1, 0.1); }, [L.S, way]); await sleep(500); await P.evaluate((w) => { const g = window.__game, p = g.player; p.heading = g.chase.viewYaw = w.a; g.chase.viewPitch = -0.5; }, way); await sleep(1500);
    const red = await P.evaluate(async () => { const g = window.__game, c = document.createElement('canvas'); c.width = 1280; c.height = 800; const q = c.getContext('2d', { willReadFrequently: true }), raf = () => new Promise((r) => requestAnimationFrame(r)), grab = async (v) => { for (let i = 0; i < 3; i++) { g.sign.mesh.visible = v; await raf(); } q.drawImage(g.renderer.domElement, 0, 0, 1280, 800); const d = q.getImageData(0, 150, 1280, 650).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 45 && d[i] > d[i + 1] * 1.8 && d[i] > d[i + 2] * 1.8) n++; return n; }; const off = await grab(false), on = await grab(true); return { off, on }; });
    await shot('3-open'); return [red.on > red.off + 150, red];
  });
  await run(4, 'dressed: meat, a hide; a grouse gives feathers', async () => {
    const r = await P.evaluate(async () => { const g = window.__game, C = g.critters, inv = g.inventory, H = (await import('/src/hold.js')).hold, b = H.begin.bind(H), c0 = ['fillet:game', 'hide', 'feather'].map((i) => inv.count(i)); void H; void b; const all = (id) => inv.containers.reduce((n, c) => n + c.grid.reduce((k, e) => k + (e.id === id ? e.qty || 1 : 0), 0), 0); const was = ['fillet:game', 'hide', 'feather'].map(all); const go = (kind) => new Promise((res) => { C.dress(kind, { id: `r:${kind}` }, () => {}, 'KeyE'); setTimeout(res, 50); }); window.__was = was; await go('deer'); return { c0, was }; });
    await P.keyboard.down('KeyE'); await P.evaluate(() => { const g = window.__game; g.critters.dress('deer', { id: 'r:deer' }, () => {}, 'KeyE'); }); await sleep(6500); await P.keyboard.up('KeyE'); await sleep(300); await P.keyboard.down('KeyE'); await P.evaluate(() => { const g = window.__game; g.critters.dress('grouse', { id: 'r:grouse' }, () => {}, 'KeyE'); }); await sleep(4000); await P.keyboard.up('KeyE');
    const n = await P.evaluate(() => { const inv = window.__game.inventory, all = (id) => inv.containers.reduce((n, c) => n + c.grid.reduce((k, e) => k + (e.id === id ? e.qty || 1 : 0), 0), 0); return ['fillet:game', 'hide', 'feather'].map(all).map((q, i) => q - window.__was[i]); }); return [n[0] === 8 && n[1] === 1 && n[2] === 3, { r, n }];
  });
  await run(5, 'three sticks by the fire make a rack; what hangs on it is smoked in an hour of fire, and keeps', async () => {
    await P.evaluate((S) => { const g = window.__game, p = g.player; g.chase.setMode('third'); p.standAt({ x: S.x, z: S.z, heading: 0, drop: { ...p.carry.drop } }); }, L.S); await clear();
    await P.evaluate((F) => { const g = window.__game, inv = g.inventory, c = g.camp.nearestSite(F.x, F.z, 20, true), key = g.camp.registry.key(c), fs = g.camp.fires; const f = fs.look(key, c.layout.fire); f.laid = 0; f.lit = g.camp.now; f.until = g.camp.now + 3; const w = inv.addContainer('woodarms', 'hands', null, { hand: 0, quiet: true }); for (let i = 0; i < 3; i++) inv.put(w, 'wood:branch', { quiet: true }); inv.emit('containers'); g.chase.locked = true; }, F); await sleep(900); await look(F.x, F.z, -0.15); await sleep(400);
    await P.mouse.down(); await sleep(4200); await P.mouse.up(); await sleep(700);
    const made = await P.evaluate(() => window.__game.smoke.stats()); const hung = await P.evaluate(() => { const g = window.__game, c = g.smoke.racks()[0], inv = g.inventory; if (!c) return null; inv.toHandNew('fillet:walleye'); inv.toHandNew('fillet:game', { data: { until: g.camp.now + 0.4 } }); return g.smoke.hang(c); }); await sleep(900); const s0 = await P.evaluate(() => window.__game.smoke.stats()); await shot('5-rack');
    await P.evaluate(() => { const g = window.__game, d = g.day; for (let i = 0; i < 6; i++) { d.setClock(d.year, d.doy, d.hours + 0.2); g.smoke.tick(); } g.cook.spoil(); }); await sleep(900); const s1 = await P.evaluate(() => window.__game.smoke.stats()); await P.evaluate((F) => { const g = window.__game, p = g.player, c = g.smoke.racks()[0]; g.chase.setMode('first'); for (let k = 0; k < 40; k++) { const a = k * 0.7, d = 2.2 + k * 0.03; if (p.standAt({ x: c.at.x + Math.cos(a) * d, z: c.at.z + Math.sin(a) * d, heading: 0, drop: { ...p.carry.drop } }) && Math.hypot(p.x - F.x, p.z - F.z) > 2) break; } return { x: c.at.x, z: c.at.z }; }, F).then(async (q) => { await sleep(500); await look(q.x, q.z, -0.35); }); await sleep(1500); await shot('5-smoked');
    const eat = await P.evaluate(() => { const g = window.__game, c = g.smoke.racks()[0], n = c && g.smoke.takeDown(c); return { n, meat: g.inventory.count('smoked:game'), fish: g.inventory.count('smoked:walleye'), left: c && c.grid.length }; });
    return [made.racks.length === 1 && made.drawn === 1 && hung >= 2 && s1.racks[0].every((e) => /^smoked:/.test(e[0])) && eat.meat >= 1 && eat.fish === 1 && eat.left === 0, { made, hung, s0, s1, eat }];
  });
  await run(6, 'raw meat left out goes off, and brings the bear likelier', async () => {
    const r = await P.evaluate((F) => { const g = window.__game, inv = g.inventory, B = g.bear; for (const c of inv.containers) c.grid = c.grid.filter((e) => e.box || !/^(fillet:game|game:)/.test(e.id)); const p0 = B.chanceAt(F.x, F.z), pl = inv.addContainer('pile', 'ground', { x: F.x + 2, z: F.z, heading: 0, left: true }, { quiet: true }); inv.put(pl, 'fillet:game', { data: { until: g.camp.now + 5 }, quiet: true }); const p1 = B.chanceAt(F.x, F.z); pl.grid[0].data.until = g.camp.now - 1; g.cook.spoil(); return { p0, p1, left: inv.count('fillet:game', { reachable: false }) }; }, F); return [r.p1 > r.p0 * 1.9 && !r.left, r];
  });
  await run(7, 'the field notes: drawn the first time, in the book', async () => {
    await still(); for (const k of ['deer', 'fox', 'grouse', 'hare', 'turtle', 'heron']) { const at = await put(k, 6); await look(at.x, at.z, -0.12); await sleep(1700); await still(); }
    const seen = await P.evaluate(() => window.__game.fieldbook.stats()); await P.evaluate(() => { const g = window.__game, f = g.fieldbook; for (const k of ['moose', 'loon', 'beaver', 'track:fox', 'track:bear', 'eagle', 'duck']) f.note(k, 'Seen from the canoe', g.player.x, g.player.z); g.chase.locked = false; if (g.journal.show) g.journal.show('field'); else g.journal.toggle(); g.journal.setSide('field'); f.page = 0; f.render(); }); await sleep(1200); await shot('7-notes'); await P.evaluate(() => { const f = window.__game.fieldbook; f.page = 1; f.render(); }); await sleep(400); await shot('7-notes-2');
    const ui = await P.evaluate(() => { const e = window.__game.fieldbook.el, r = e.getBoundingClientRect(); const o = { on: e.classList.contains('on'), w: r.width, h: r.height, n: e.querySelectorAll('canvas').length, tab: !document.querySelector('[data-side="field"]').hidden }; window.__game.journal.close(); return o; }); return [seen.seen.filter((s) => /^(deer|fox|grouse|hare|turtle|heron):/.test(s)).length >= 5 && ui.on && ui.w > 500 && ui.n >= 4 && ui.tab, { seen, ui }];
  });
  await run(8, 'a frame costs the same with all of it and without', async () => {
    const r = await P.evaluate(async () => { const g = window.__game, gl = g.renderer.getContext(), px = new Uint8Array(4), O = [g.sign, g.smoke, g.fieldbook, g.bow], K = ['update', 'update', 'update', 'posed'], was = O.map((o, i) => o[K[i]]); const one = () => { const t = performance.now(); g.step(1 / 30, 1); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - t; }; const T = { on: [], off: [] };
      for (let k = 0; k < 8; k++) { const on = k % 2 === 0; O.forEach((o, i) => { o[K[i]] = on ? was[i] : () => {}; }); g.sign.mesh.visible = on; for (let i = 0; i < 25; i++) { const t = one(); if (i > 4) T[on ? 'on' : 'off'].push(t); } } O.forEach((o, i) => { delete o[K[i]]; }); g.sign.mesh.visible = true; const m = (a) => +a.sort((x, y) => x - y)[a.length >> 1].toFixed(2); return { on: m(T.on), off: m(T.off), marks: g.sign.stats().drawn }; });
    return [r.on - r.off < 1, r];
  });
  const w = await P.evaluate(() => { const g = window.__game, out = {}; for (const k of ['throwing', 'critters', 'bow', 'sign', 'smoke', 'fieldbook']) out[k] = !!(g[k] && g[k].warned); const t = performance.now(); for (let i = 0; i < 200; i++) { g.sign.update(0.001, false); g.smoke.update(0.001, false); g.fieldbook.update(0.001, false); } out.ms = +((performance.now() - t) / 200).toFixed(4); return out; });
  await run(99, 'nothing warned, and it costs next to nothing a frame', async () => [Object.entries(w).every(([k, v]) => k === 'ms' ? v < 0.3 : !v) && !errs.some((e) => /pageerror|TypeError|ReferenceError|Shader/i.test(e)), { w, errs: errs.slice(0, 6) }]);
} catch (e) { log('FAILED', e.stack || e); result('the run', false, { error: String(e.message || e).slice(0, 300) }); await shot('failed').catch(() => {}); }
writeFileSync(path.join(OUT, 'sign.json'), JSON.stringify(results, null, 1));
await b.close(); process.exit(results.length && results.every((r) => r.pass) ? 0 : 1);
