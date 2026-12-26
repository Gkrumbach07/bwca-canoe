// The water, the rock and the shore looked at from fixed places, hours and winds, with a flicker and a frame-time measure.
//   node scripts/water-look.mjs [--only open,rock,...] [--map small|big] --out out-water
// Views: open rock near shoal bay (July, 10:30, calm), wind, noon, eve, night, rapid, winter; tests: flick, time, stand.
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

const MAP = arg('map', 'small'), ONLY = arg('only', 'open,rock,near,shoal,bay,wind,noon,eve,night,rapid,winter,flick,time,stand').split(',');
const errs = [], report = {};
const b = await launch(), ctx = await b.newContext({ viewport: { width: 1280, height: 720 } }), P = await ctx.newPage();
P.on('pageerror', (e) => { errs.push(e.message); log('pageerror', (e.stack || e.message).slice(0, 600)); });
P.on('console', (m) => { if (m.type() === 'error' && errs.length < 40) { errs.push(m.text().slice(0, 1500)); log('error', m.text().slice(0, 1500)); } });
const until = async (fn, a, timeout = 150000) => { const t = Date.now(); while (!(await P.evaluate(fn, a).catch(() => false))) { if (Date.now() - t > timeout) throw new Error('timed out: ' + fn); await sleep(300); } };
P.on('console', (m) => { if (m.text().startsWith('rig:')) log(m.text()); });
let code = 0;
try {
  await P.goto(`${APP}/${arg('page', '')}?map=${MAP}`);
  await until(() => !!(window.__game && window.__game.title && typeof window.__game.step === 'function'));
  log('loaded');
  await P.evaluate(async () => { const g = window.__game, ep = g.world.entryPoints.find((e) => e.ep === 30); g.title.setPick('sandbox'); await g.title.newSeason(ep, { confirm: false }); });
  await until(() => window.__game.title.state === 'game' && !window.__game.player.teleporting);
  log('in the game');
  // the loop held: from here every frame is one the rig asks for. __w: place the canoe, the clock, the wind and the eye
  await P.evaluate(async () => {
    const g = window.__game, W = g.world, p = g.player;
    // tiles come in by the frame: while the rig waits for one, it turns the simulation itself
    const during = async (pr) => { let on = true; pr = Promise.resolve(pr).finally(() => { on = false; }); while (on) { g.advance(1 / 30, 1); await new Promise((r) => setTimeout(r, 15)); } return pr; };
    g.outfitter.arrival = null; if (g.outfitter.open) g.outfitter.hide();
    g.settings.set && g.settings.set('quality', 'high');
    g.renderer.setAnimationLoop(null); g.day.running = false; document.querySelectorAll('body > *:not(canvas)').forEach((e) => { if (!e.querySelector('canvas')) e.style.opacity = 0; });
    const ep = W.entryPoints.find((e) => e.ep === 30), rockAt = (x, z) => { const c = (W.coverCell(W.cellI(x), W.cellJ(z)) >> 16) & 255; return c >= 5 && c <= 7 ? 1 : 0; };
    await during(p.teleport(ep.x, ep.z)); console.log('rig: at the lake'); await during(new Promise((r) => setTimeout(r, 6000)));
    // the shore cells within 600 m, each with the bare rock behind it and the open water before it
    const spots = [], c = W.cell, R = 600;
    for (let dz = -R; dz <= R; dz += c) for (let dx = -R; dx <= R; dx += c) {
      const x = p.x + dx, z = p.z + dz, sd = W.shoreAt(x, z);
      if (!(sd < -14 && sd > -18)) continue;
      const d = W.deeperDir(x, z); let rock = 0, land = 0;
      for (let a = -3; a <= 3; a++) for (let q = 1; q <= 6; q++) { const X = x - d.x * (14 + q * 4) - d.z * a * 6, Z = z - d.z * (14 + q * 4) + d.x * a * 6; if (W.shoreAt(X, Z) > 0) { land++; rock += rockAt(X, Z); } }
      spots.push({ x, z, dx: d.x, dz: d.z, rock, land });
    }
    spots.sort((a, b) => b.rock - a.rock); console.log('rig: shores ' + spots.length);
    let open = null; for (let dz = -R; dz <= R; dz += 2 * c) for (let dx = -R; dx <= R; dx += 2 * c) { const s = W.shoreAt(p.x + dx, p.z + dz); if (!open || s < open.s) open = { x: p.x + dx, z: p.z + dz, s }; }
    // the longest look over open water from there
    let far = null; for (let a = 0; a < 48; a++) { const t = (a / 48) * 2 * Math.PI; let r = 10; while (r < 1500 && W.shoreAt(open.x + Math.cos(t) * r, open.z + Math.sin(t) * r) < 0) r += 5; if (!far || r > far.r) far = { t, r }; }
    const hold = { hours: 10.5, doy: 190, wind: 1.5 };
    const w = (window.__w = { spots, open, far, hold, during,
      async at(o) { // o: { x, z, to: [x, z], h: eye height, back, doy, hours, wind, look: metres ahead the eye aims at }
        if (Math.hypot(p.x - o.x, p.z - o.z) > 3) { await during(p.teleport(o.x, o.z)); }
        g.day.setClock(2026, o.doy || 190, o.hours ?? 10.5); g.weather.set(o.sky || 'clear'); g.wind.override = o.wind ?? 1.2;
        p.x = o.x; p.z = o.z; p.speed = 0; p.heading = Math.atan2(-(o.to[1] - o.z), o.to[0] - o.x); g.chase.snap();
        for (let i = 0; i < 90; i++) { p.x = o.x; p.z = o.z; g.advance(1 / 30, 1); if (i % 6 === 0) await new Promise((r) => setTimeout(r, 25)); }
        w.o = o; w.eye(0); g.step(0, 0);
      },
      eye(fwd) { const o = w.o, l = Math.hypot(o.to[0] - o.x, o.to[1] - o.z), ux = (o.to[0] - o.x) / l, uz = (o.to[1] - o.z) / l, y = p.level || W.levelAt(o.x, o.z), k = o.back ?? 6;
        g.camera.position.set(o.x - ux * (k - fwd), y + (o.h ?? 2.6), o.z - uz * (k - fwd)); g.camera.lookAt(o.x + ux * (o.look ?? 40), y + (o.lookY ?? 0.5), o.z + uz * (o.look ?? 40)); g.camera.updateMatrixWorld(); },
      grab() { const cv = g.renderer.domElement, c2 = w.c2 || (w.c2 = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 })); const x = c2.getContext('2d', { willReadFrequently: true }); x.drawImage(cv, 0, 0, 1280, 720); return x.getImageData(0, 0, 1280, 720).data; },
      // n frames 1/60 s apart, the eye still or creeping: per band of rows, the mean step between frames (levels) and
      // the shimmer: the share of pixels that go up and back down (or down and up) by 6 levels or more over three frames
      flicker(n, creep) { const f = []; for (let i = 0; i < n; i++) { g.advance(1 / 60, 1); p.x = w.o.x; p.z = w.o.z; w.eye(creep * i); g.step(0, 0); f.push(Uint8Array.from(w.grab())); if (f.length > 3) f.shift(); if (f.length === 3) w.acc(f); } const r = w.sum.map((s) => ({ step: +(s.step / s.n).toFixed(3), shimmer: +((100 * s.sh) / s.n).toFixed(3) })); w.sum = null; return r; },
      acc([a, b, c]) { const B = 12, S = w.sum || (w.sum = Array.from({ length: B }, () => ({ step: 0, sh: 0, n: 0 }))); for (let y = 0; y < 720; y++) { const s = S[(y / 60) | 0]; for (let x = 0; x < 1280; x++) { const k = (y * 1280 + x) * 4 + 1, d1 = b[k] - a[k], d2 = c[k] - b[k]; s.step += Math.abs(d1); if (d1 * d2 < 0 && Math.min(Math.abs(d1), Math.abs(d2)) >= 6) s.sh++; s.n++; } } },
      time(n) { const gl = g.renderer.getContext(), px = new Uint8Array(4), t = []; for (let i = 0; i < n; i++) { g.advance(1 / 60, 1); w.eye(0); const a = performance.now(); g.step(0, 0); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); t.push(performance.now() - a); } t.sort((x, y) => x - y); g.renderer.info.autoReset = false; g.renderer.info.reset(); g.step(0, 0); const i = g.renderer.info.render, r = { p10: +t[(n * 0.1) | 0].toFixed(2), med: +t[n >> 1].toFixed(2), p90: +t[(n * 0.9) | 0].toFixed(2), calls: i.calls, tris: i.triangles }; g.renderer.info.autoReset = true; return r; },
    });
  });
  log('spots', JSON.stringify(await P.evaluate(() => ({ n: __w.spots.length, best: __w.spots.slice(0, 3), open: __w.open, far: __w.far, gl: (() => { const gl = __game.renderer.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'); return e && gl.getParameter(e.UNMASKED_RENDERER_WEBGL); })() }))));
  const shot = async (n) => { const u = await P.evaluate(() => { __w.eye(0); __game.step(0, 0); return __game.renderer.domElement.toDataURL('image/jpeg', 0.9); }); writeFileSync(path.join(OUT, `${n}.jpg`), Buffer.from(u.split(',')[1], 'base64')); log('shot', n); };
  const go = (kind, o = {}) => P.evaluate(async ([kind, o]) => {
    const w = __w, W = __game.world; let a;
    if (kind === 'open') a = { x: w.open.x, z: w.open.z, to: [w.open.x + Math.cos(w.far.t) * 100, w.open.z + Math.sin(w.far.t) * 100] };
    else if (kind === 'rapid') { const { whiteWater } = await import('/src/rapids.js'); const p = w.open, l = whiteWater().slice().sort((q, r) => Math.hypot(q.x - p.x, q.z - p.z) - Math.hypot(r.x - p.x, r.z - p.z)); const r = l.find((q) => !q.flat && (q.drop || 1) > 0.5) || l[0]; await w.during(__game.player.teleport(r.x, r.z)); const q = __game.player; a = { x: q.x, z: q.z, to: [r.x, r.z], h: 3.5 }; }
    else { const s = w.spots[kind === 'bay' ? w.spots.length - 1 : 0]; a = { x: s.x, z: s.z, to: [s.x - s.dx * 20, s.z - s.dz * 20] }; if (kind === 'near') { a.x -= s.dx * 6; a.z -= s.dz * 6; } }
    await w.at({ ...a, ...o }); return a;
  }, [kind, o]);
  const V = { open: ['open'], rock: ['rock', { back: 14 }], near: ['near', { h: 2, back: 3, look: 9, lookY: 0.3 }], shoal: ['near', { h: 5, back: 7, look: 3, lookY: -0.5 }], bay: ['bay', { back: 14 }], wind: ['open', { wind: 9 }], noon: ['rock', { back: 14, hours: 13 }], eve: ['rock', { back: 14, hours: 20.3 }], night: ['rock', { back: 14, hours: 23.5 }], rapid: ['rapid'], winter: ['rock', { back: 14, doy: 20, hours: 12 }] };
  for (const n of ONLY) if (V[n]) { log(n, JSON.stringify(await go(...V[n]))); await shot(n); }
  if (ONLY.includes('wind')) { await go('rock', { wind: 9, back: 14 }); await shot('wind-rock'); }
  if (ONLY.includes('flick')) for (const [n, wind] of [['calm', 1.2], ['breeze', 4], ['windy', 9]]) { await go('open', { wind }); report[`still ${n}`] = await P.evaluate(() => __w.flicker(24, 0)); report[`creep ${n}`] = await P.evaluate(() => __w.flicker(24, 0.02)); }
  if (ONLY.includes('flick')) { await go('rock', { back: 14 }); report['still rock'] = await P.evaluate(() => __w.flicker(24, 0)); report['creep rock'] = await P.evaluate(() => __w.flicker(24, 0.02)); }
  if (ONLY.includes('time')) for (const n of ['open', 'rock', 'shoal']) { await go(...V[n]); report[`time ${n}`] = await P.evaluate(() => __w.time(80)); }
  // the rocks by the best shores: the solid the walker meets against the rock as drawn, every part of it convex, and he
  // set down on one stands on it
  if (ONLY.includes('stand')) {
    await go('rock'); report.stand = await P.evaluate(async () => {
      const g = __game, THREE = g.THREE || await import('/node_modules/.vite/deps/three.js'), T = g.world.tiles, { partsOf } = await import('/src/collide.js');
      const out = { rocks: 0, points: 0, off: 0, worst: 0, bulge: 0 }, seen = new Set(), ray = new THREE.Raycaster(), meshes = [];
      g.scene.traverse((m) => { if (m.isMesh && m.visible && m.material && m.material.userData.u && m.material.userData.u.uRockFill) meshes.push(m); });
      for (const q of [__w.spots[0]]) for (const t of T.treesNear(q.x - q.dx * 14, q.z - q.dz * 14, 25)) {
        if (!t.shape || t.log || t.stump || seen.has(t.shape)) continue; seen.add(t.shape); out.rocks++;
        for (let k = 0; k < 6; k++) { const a = k * 1.05, x = t.x + Math.cos(a) * 0.3 * k * 0.5, z = t.z + Math.sin(a) * 0.3 * k * 0.5, h = t.shape.heightAt(x, z); if (h === -Infinity) continue;
          ray.set(new THREE.Vector3(x, h + 0.6, z), new THREE.Vector3(0, -1, 0)); const hits = ray.intersectObjects(meshes, false); if (!hits.length) continue; out.points++; const d = Math.min(...hits.map((q) => Math.abs(q.point.y - h))); if (d > 0.05) { out.off++; const e = [...T.tiles.values()].find((e) => e.shapes && [...e.shapes.values()].includes(t)), i = e && [...e.shapes].find(([, v]) => v === t)[0], R = e && e.collide.rocks, L = e && T.keyGeometry(e, R[i * 15 + 4]), kind = (e ? 'sp' + R[i * 15 + 5] : '?') + (L && meshes.some((m) => m.geometry === L) ? ' drawn' : ' not drawn as it is near'); (out.kinds = out.kinds || {})[kind] = (out.kinds[kind] || 0) + 1; } else out.worst = Math.max(out.worst, +d.toFixed(4)); }
      }
      out.meshes = meshes.length;
      const { rockGeometry } = await import('/src/rocks.js');
      for (const f of ['slab', 'block', 'boulder']) for (let s = 1; s < 25; s++) { const geo = rockGeometry(f, s), P = geo.getAttribute('position'), v = (i) => new THREE.Vector3().fromBufferAttribute(P, i);
        for (const part of partsOf(geo)) for (let i = 0; i < part.tris.length; i += 3) { const a = v(part.tris[i]), n = v(part.tris[i + 1]).sub(a).cross(v(part.tris[i + 2]).sub(a)); if (n.length() < 1e-7) continue; n.normalize(); for (const j of part.verts) out.bulge = Math.max(out.bulge, +n.dot(v(j).sub(a)).toFixed(4)); } }
      return out; });
  }
} catch (e) { log('FAILED', e.stack || e); code = 1; await P.screenshot({ path: path.join(OUT, 'failed.jpg'), type: 'jpeg' }).catch(() => {}); }
if (errs.length) code = code || 3;
for (const [k, v] of Object.entries(report)) log(k, Array.isArray(v) ? 'step ' + v.map((q) => q.step).join(' ') + ' | shimmer% ' + v.map((q) => q.shimmer).join(' ') : JSON.stringify(v));
log('errors', errs.length); writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ report, errs }, null, 1));
await b.close(); process.exit(code);
