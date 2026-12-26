// The animals (wild.js, critters.js) and the pastimes at camp (pastimes.js), one browser: each found, watched, frightened, photographed; the frame time.
//   node scripts/life.mjs --part animals|cost|camp [--only otter,owl] [--map small|big] --out out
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

const MAP = arg('map', 'small'), ONLY = arg('only', ''), PART = arg('part', 'animals');
const errs = [];
const b = await launch(), ctx = await b.newContext({ viewport: { width: 960, height: 600 } }), P = await ctx.newPage();
P.on('pageerror', (e) => { errs.push(e.message); log('pageerror', (e.stack || e.message).slice(0, 600)); });
P.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && errs.length < 40) { if (!/GPU stall|WebGL|Failed to load resource/.test(m.text())) errs.push(m.text().slice(0, 200)); log(m.type(), m.text().slice(0, 300)); } });
const until = async (fn, a, timeout = 120000) => { const t = Date.now(); while (Date.now() - t < timeout) { try { if (await P.evaluate(fn, a)) return true; } catch { /* the page is loading */ } await sleep(300); } throw new Error('timed out: ' + String(fn).slice(0, 120)); };
const shot = async (n) => { await P.screenshot({ path: path.join(OUT, `${n}.jpg`), quality: 84, type: 'jpeg' }); };
const frames = (n = 120) => P.evaluate((n) => new Promise((r) => { const t = []; let p = performance.now(), k = 0; const f = (q) => { t.push(q - p); p = q; if (++k < n) requestAnimationFrame(f); else { t.sort((x, y) => x - y); const i = window.__game.renderer.info.render; r({ med: +t[n >> 1].toFixed(2), p95: +t[Math.floor(n * 0.95)].toFixed(1), draws: i.calls, tris: i.triangles }); } }; requestAnimationFrame(f); }), n);
const calm = () => P.evaluate(() => { const g = window.__game; g.outfitter.arrival = null; if (g.outfitter.open) g.outfitter.hide(); });
async function start() {
  await P.goto(`${APP}/?map=${MAP}`);
  await until(() => window.__game && window.__game.title && typeof window.__game.step === 'function', null, 200000);
  await P.evaluate(async () => { const g = window.__game, ep = g.world.entryPoints.find((e) => e.ep === 30); g.title.setPick('sandbox'); await g.title.newSeason(ep, { confirm: false }); });
  await until(() => window.__game.title.state === 'game' && !window.__game.player.teleporting);
  await sleep(1500); await calm(); await P.evaluate(() => { const g = window.__game; g.day.setClock(2026, 190, 10.5); g.day.running = true; });
  // a camera of the test's own: window.__cam = { x, y, z, tx, ty, tz, fov } from here on
  await P.evaluate(() => { const g = window.__game, C = g.critters, was = C.update.bind(C); C.update = (dt, shell) => { was(dt, shell); const q = typeof window.__cam === 'function' ? window.__cam() : window.__cam, c = g.camera; if (q) { c.position.set(q.x, q.y, q.z); c.fov = q.fov || 40; c.updateProjectionMatrix(); c.lookAt(q.tx, q.ty, q.tz); c.updateMatrixWorld(true); } }; const s = document.createElement('style'); s.textContent = '.clean > *:not(canvas):not(#app):not(:has(canvas)) { visibility: hidden !important }'; document.head.appendChild(s); });
}
const afloat = () => P.evaluate(async () => { const g = window.__game, W = g.world, ep = W.entryPoints.find((e) => e.ep === 30), l = W.lakes[ep.lake - 1]; let best = null; for (let a = 0; a < 900; a++) { const r = 60 + a * 1.2, x = ep.x + Math.cos(a * 0.7) * r, z = ep.z + Math.sin(a * 0.7) * r; if (W.lakeIdAt(x, z) !== ep.lake) continue; const s = W.shoreAt(x, z); if (s < -24 && s > -40 && (!best || r < best.r)) best = { x, z, s, r }; } await g.player.teleport(best.x, best.z); return best; });

async function animals() {
  await afloat(); await calm(); await until(() => !window.__game.player.teleporting); await sleep(2500);
  log('gl', await P.evaluate(() => { const gl = window.__game.renderer.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : null; }));
  // 2 each kind: put down where it lives, seen by the camera, doing something, frightened
  const kinds = (ONLY || 'otter,mink,marten,frog,merganser,woodpecker,chickadee,warbler,owl,wolf,deer,fox,hare,squirrel,chipmunk,turtle,heron,osprey,swallow,bat').split(',');
  await P.evaluate(() => { const C = window.__game.critters; C.scan = () => {}; C.list = []; document.body.classList.add('clean'); });
  for (const kind of kinds) {
    const night = /owl|bat/.test(kind); await P.evaluate((n) => { window.__game.day.setClock(2026, 190, n ? 21.1 : 10.5); }, night);
    const r = await P.evaluate(async (kind) => {
      const g = window.__game, C = g.critters, W = g.world, p = g.player, wait = (ms) => new Promise((r) => setTimeout(r, ms)), D = (await import('/src/critters.js')).KINDS[kind]; C.list = []; let a = null;
      for (let k = 0; k < 1500 && !a; k++) { const r = 24 + k * 0.05, x = p.x + Math.cos(k * 0.37) * r, z = p.z + Math.sin(k * 0.37) * r; if (!W.isReady(x, z)) continue; const s = W.shoreAt(x, z), at = D.at || (kind === 'bat' ? 'sky' : 'water'); if (at === 'wood' || at === 'camp' ? s < 6 || s > 40 : at === 'shore' || at === 'log' ? s < 0 || s > 2 : at === 'sky' ? s > -4 : s > -14 || s < -40) continue; const id = `t:${kind}:${k}`; a = C.add({ id, kind, x, z }); if (a && kind === 'merganser') for (let i = 1; i < 6; i++) C.add({ id: `${id}:y${i}`, kind: 'mergling', x: a.x - i * 0.4, z: a.z, lead: id, i }); if (a && kind === 'swallow') for (let i = 1; i < 5; i++) C.add({ id: `${id}:${i}`, kind, x, z }); }
      if (!a) return { none: true };
      window.__a = a; let last = null; const S = { deer: 1.1, wolf: 0.9, heron: 1, fox: 0.6, merganser: 0.8, osprey: 0.8 }[kind] || a.d.r * 2, up = { deer: 0.75, wolf: 0.5, heron: 0.55, fox: 0.3, owl: 0.2 }[kind] || a.d.r * 0.5;
      const air = !!D.air, q0 = a.heading; let yaw = null; window.__cam = () => { const y = a.y || 0, d = S * 4.2; if (yaw === null) { yaw = -(a.side !== undefined ? a.side : a.heading) + (a.side !== undefined ? 0.75 : 1.1); } const cx = a.x + Math.cos(yaw) * d, cz = a.z + Math.sin(yaw) * d; let gy = -1e9; try { gy = Math.max(g.tiles.groundAt(cx, cz), W.shoreAt(cx, cz) < 0 ? W.levelAt(cx, cz, 3) : -1e9) + 0.12; } catch { gy = -1e9; } return { x: cx, y: Math.max(gy, y + up + d * (air ? -0.1 : 0.28)), z: cz, tx: a.x, ty: y + up * 0.8, tz: a.z, fov: 34 }; };
      const st = new Set(), x0 = a.x, z0 = a.z, h0 = a.heading, ph = a.phase; let moved = 0; for (let i = 0; i < 26; i++) { await wait(100); st.add(a.job || a.state); moved = Math.max(moved, Math.hypot(a.x - x0, a.z - z0)); }
      const hid = a.hide; a.hide = false; const sub = g.fauna.subjects().find((q) => q.kind === kind); a.hide = hid; return { states: [...st], moved: +moved.toFixed(2), y: +(a.y || 0).toFixed(2), label: sub && sub.label, warned: !!C.warned };
    }, kind);
    if (r.none) { result(`2 ${kind}`, false, r); continue; }
    await P.evaluate(() => { const a = window.__a; a.hide = false; }); await shot(`k-${kind}`);
    if (kind === 'otter') for (const [i, st] of ['look', 'eat', 'slide'].entries()) { await P.evaluate((st) => { const a = window.__a; if (st !== 'look') { const g = window.__game, W = g.world; for (let i = 0; i < 40 && W.shoreAt(a.x, a.z) < (st === 'eat' ? 0.6 : 2.6); i++) { const d = W.deeperDir(a.x, a.z); a.x -= d.x * 0.3; a.z -= d.z * 0.3; } } a.state = st; a.t = st === 'slide' ? 0.6 : 0; a.fish = st === 'eat'; a.slot = Math.floor(Date.now() / 8000 + 0); }, st); await sleep(st === 'slide' ? 420 : 900); await shot(`k-otter-${i}-${st}`); }
    if (kind === 'osprey') { await P.evaluate(async () => { const a = window.__a, W = await import('/src/wild.js'); window.__dive = null; const t = Date.now() / 1000; for (let i = 0; i < 8 && !window.__dive; i++) { const q = W.ospreyAt(a, (Math.floor(t / 38) + i) * 38 + 10.7); if (q.wet || q.tuck || q.pitch < -1) window.__dive = (Math.floor(t / 38) + i) * 38; } const real = Date.now.bind(Date), off = window.__dive * 1000 + 6500 - real(); window.__off = off; Date.now = () => real() + off; }); await sleep(1500); await shot('k-osprey-1-hover'); await sleep(1700); await shot('k-osprey-2-dive'); await sleep(2600); await shot('k-osprey-3-fish'); }
    const f = await P.evaluate(async (kind) => { const g = window.__game, C = g.critters, a = window.__a, wait = (ms) => new Promise((r) => setTimeout(r, ms)); a.t = 1; if (!C.list.includes(a)) return { gone: true }; const s0 = a.state, x = a.x, z = a.z, y = a.y; C.flee(a, a.x + 1, a.z + 0.3); const st = new Set(); for (let i = 0; i < 14; i++) { await wait(100); st.add(a.state); } return { from: s0, states: [...st], went: +Math.hypot(a.x - x, a.z - z, a.y - y).toFixed(2), alive: C.list.includes(a) }; }, kind);
    result(`2 ${kind}: there, named, and it goes when frightened`, !!r.label && !r.warned && (f.gone || f.went > 0.25 || !f.alive), { r, f });
  }
}
async function cost() {
  await afloat(); await calm(); await until(() => !window.__game.player.teleporting); await sleep(2500);
  // 1 a paddle: what is about at each stop, by day and at dusk
  const stops = [];
  for (const h of [9.5, 20.6]) { await P.evaluate((h) => { window.__game.day.setClock(2026, 190, h); }, h); await sleep(700);
    stops.push(...await P.evaluate(async (h) => {
      const g = window.__game, C = g.critters, W = g.world, p = g.player, out = [], wait = (ms) => new Promise((r) => setTimeout(r, ms)); let x = p.x, z = p.z, way = 1;
      for (let i = 0; i < 5; i++) { for (let k = 0; k < 60; k++) { const d = W.deeperDir(x, z), e = Math.max(-1, Math.min(1, (W.shoreAt(x, z) + 30) * 0.1)); x += (-d.z * way + d.x * e) * 1.4; z += (d.x * way + d.z * e) * 1.4; } if (!W.isReady(x, z)) break; await p.teleport(x, z); g.outfitter.arrival = null; if (g.outfitter.open) g.outfitter.hide(); await wait(1500); x = p.x; z = p.z; const s = C.stats(); let seen = 0; for (const a of C.list) if (!a.hide && Math.hypot(a.x - p.x, a.z - p.z) < Math.max(25, a.d.r * 330)) seen++; out.push({ h, n: s.n, seen, kinds: s.kinds }); }
      return out;
    }, h)); }
  for (const s of stops) log('stop', JSON.stringify(s));
  result('1 something in sight at every stop of a paddle', stops.length >= 8 && stops.filter((s) => s.seen >= 1).length >= stops.length - 1 && stops.every((s) => s.n <= 48), { seen: stops.map((s) => s.seen) });
  // 3 hit: one off the water, one out of the air, a small bird off its bush
  const hits = await P.evaluate(async () => {
    const g = window.__game, C = g.critters, T = g.throwing, W = g.world, p = g.player, wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = []; window.__cam = null;
    for (const kind of ['otter', 'swallow', 'chickadee', 'woodpecker', 'owl']) { C.list = []; C.dead = []; let a = null; for (let k = 0; k < 1500 && !a; k++) { const r = 24 + k * 0.05, x = p.x + Math.cos(k * 0.61) * r, z = p.z + Math.sin(k * 0.61) * r, s = W.isReady(x, z) ? W.shoreAt(x, z) : 0; if (/otter/.test(kind) ? s < 0 || s > 2 : kind === 'swallow' ? s > -14 : s < 6) continue; a = C.add({ id: `h:${kind}:${k}`, kind, x, z }); } if (!a) { out.push([kind, 'none']); continue; } await wait(120); a.state === 'under' && (a.state = 'look'); a.hide = false; a.hp = 0.5; const b = T.launch({ k: 9200 + out.length, id: 'stone', kg: 0.25, p: { x: a.x - 0.02, y: a.y + a.d.r * 0.6, z: a.z }, v: { x: 6, y: 0, z: 0 }, spin: 0, whole: false }); b.mine = true; T.step(b, 1 / 120); for (let i = 0; i < 6; i++) await wait(60); out.push([kind, C.dead.map((q) => q.kind).join()]); }
    return out;
  });
  result('3 each of them can be hit, and lies there', hits.every(([k, d]) => k === d), { hits });
  await P.evaluate(() => { const C = window.__game.critters; delete C.scan; C.list = []; C.scanT = 0; window.__cam = null; });
  await afloat(); await calm(); await P.evaluate(() => { window.__game.day.setClock(2026, 190, 9.5); }); await sleep(3500);
  const T = {}; for (const on of [1, 0, 1, 0]) { await P.evaluate((on) => { const C = window.__game.critters; if (!on) { C.keep = C.scan; C.scan = () => {}; C.list = []; } else if (C.keep) { delete C.scan; C.warm = false; C.scanT = 0; } }, on); await sleep(900); (T[on] = T[on] || []).push({ ...await frames(30), med: await P.evaluate(() => { const g = window.__game, gl = g.renderer.getContext(), px = new Uint8Array(4), t = []; for (let i = 0; i < 90; i++) { const a = performance.now(); g.step(1 / 60); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); t.push(performance.now() - a); } t.sort((x, y) => x - y); return +t[45].toFixed(2); }), n: await P.evaluate(() => window.__game.critters.list.length) }); }
  await P.evaluate(() => { const C = window.__game.critters; delete C.scan; C.warm = false; C.scanT = 0; }); await sleep(1200);
  const ms = await P.evaluate(() => { const C = window.__game.critters; const t0 = performance.now(); for (let i = 0; i < 200; i++) C.update(0.001, false); return +((performance.now() - t0) / 200).toFixed(3); });
  log('frames with', JSON.stringify(T[1]), 'without', JSON.stringify(T[0]), 'n', JSON.stringify(await P.evaluate(() => window.__game.critters.stats().kinds)));
  const dt = Math.min(...T[1].map((q) => q.med)) - Math.min(...T[0].map((q) => q.med)); result('5 the animals cost under a millisecond of script, about one a frame', ms < 1 && dt < 1.6 && T[1].every((q) => q.n > 8), { script: ms, more: +dt.toFixed(2) });
}

async function flies() {
  await afloat(); await calm(); await until(() => !window.__game.player.teleporting); await sleep(2500);
  // 4 June and July nights: fireflies; then what it all costs
  await P.evaluate(() => { const C = window.__game.critters; delete C.scan; C.list = []; C.scanT = 0; window.__cam = null; });
  const site = await P.evaluate(async () => { const g = window.__game, p = g.player, s = g.world.campsites.slice().sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]; g.day.setClock(2026, 180, 22.6); await p.teleport(s.x, s.z); return { x: s.x, z: s.z }; }); await calm(); await sleep(2500);
  await P.evaluate((s) => { const g = window.__game, y = g.tiles.groundAt(s.x, s.z), d = g.world.deeperDir(s.x, s.z); window.__cam = { x: s.x + d.x * 4, y: y + 1.9, z: s.z + d.z * 4, tx: s.x - d.x * 20, ty: y + 1.2, tz: s.z - d.z * 20, fov: 65 }; }, site); await sleep(3500);
  const glow = await P.evaluate(async () => { const g = window.__game, c = document.createElement('canvas'), F = g.critters.flies.pts, out = []; c.width = 960; c.height = 600; const x = c.getContext('2d', { willReadFrequently: true }), grab = () => { g.step(1e-5); x.drawImage(g.renderer.domElement, 0, 0, 960, 600); return x.getImageData(0, 0, 960, 600).data; }; const a = grab(); const m = F.material; F.material = m.clone(); F.material.uniforms.uA.value = 0; const b = grab(); F.material = m; let n = 0; for (let i = 0; i < a.length; i += 4) if (a[i + 1] - b[i + 1] > 25) n++; return n; }); await shot('night');
  log('dbg', JSON.stringify(await P.evaluate(async () => { const g = window.__game, F = g.critters.flies, p = F.pts, T = g.THREE, A = p.geometry.attributes.position, v = new T.Vector3(), nd = []; for (let i = 0; i < 40; i++) { v.fromBufferAttribute(A, i).project(g.camera); if (Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && v.z < 1) nd.push([+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(4)]); } const pr = g.renderer.properties.get(p.material), gl = g.renderer.getContext(), P0 = pr.currentProgram; return { nd, inScene: !!p.parent, vis: p.visible, range: p.geometry.drawRange, prog: !!P0, link: P0 && gl.getProgramParameter(P0.program, gl.LINK_STATUS), info: P0 && gl.getProgramInfoLog(P0.program), uni: { t: F.u.uT.value, a: F.u.uA.value, h: F.u.uH.value }, same: p.material.uniforms.uA === F.u.uA, layers: p.layers.mask, cam: g.camera.layers.mask, err: gl.getError() }; })));
  const fl = await P.evaluate(() => { const F = window.__game.critters.flies; return { n: F.count, a: +F.u.uA.value.toFixed(2), kinds: window.__game.critters.stats().kinds }; }); result('4 fireflies on a June night, and they light the picture', fl.n > 20 && fl.a > 0.4 && glow > 20, { ...fl, glow }); await P.evaluate(() => { window.__cam = null; });
}
async function camp() { result('camp', false, { todo: true }); }

let code = 0;
try { await start(); await ({ animals, cost, flies, camp }[PART])(); } catch (e) { log('FAILED', e.stack || e); code = 1; await P.screenshot({ path: path.join(OUT, 'failed.jpg'), type: 'jpeg' }).catch(() => {}); }
result('no errors in the console', errs.length === 0, { errs: errs.slice(0, 4) });
writeFileSync(path.join(OUT, 'life.json'), JSON.stringify(results, null, 1));
await b.close(); process.exit(code || (results.some((r) => !r.pass) ? 1 : 0));
