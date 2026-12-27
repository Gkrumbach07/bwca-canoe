// The haze over far water from a height, moonless nights, blood on shaded ground: pictures and numbers.
//   node scripts/air-look.mjs [--only high,air2,night,blood] [--map small|big] --out out-air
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

const MAP = arg('map', 'small'), ONLY = arg('only', 'high,night,blood').split(',');
const errs = [], b = await launch(), ctx = await b.newContext({ viewport: { width: 1120, height: 630 } }), P = await ctx.newPage();
P.on('pageerror', (e) => { errs.push(e.message); log('pageerror', (e.stack || e.message).slice(0, 600)); });
P.on('console', (m) => { if (m.type() === 'error' && errs.length < 20) { errs.push(m.text().slice(0, 1500)); log('error', m.text().slice(0, 1500)); } });
const until = async (fn, a, timeout = 150000) => { const t = Date.now(); while (!(await P.evaluate(fn, a).catch(() => false))) { if (Date.now() - t > timeout) throw new Error('timed out: ' + fn); await sleep(300); } };
const shot = async (n) => { const u = await P.evaluate(() => { __w.draw(); return __game.renderer.domElement.toDataURL('image/jpeg', 0.92); }); writeFileSync(path.join(OUT, `${n}.jpg`), Buffer.from(u.split(',')[1], 'base64')); log('shot', n); };
const ev = (fn, a) => P.evaluate(fn, a);
let code = 0;
try {
  await P.goto(`${APP}/?map=${MAP}`);
  await until(() => !!(window.__game && window.__game.title && typeof window.__game.step === 'function'));
  await ev(async () => { const g = window.__game, ep = g.world.entryPoints.find((e) => e.ep === 30); g.title.setPick('sandbox'); await g.title.newSeason(ep, { confirm: false }); });
  await until(() => window.__game.title.state === 'game' && !window.__game.player.teleporting); log('in the game');
  await ev(async () => {
    const g = window.__game, W = g.world, p = g.player, ep = W.entryPoints.find((e) => e.ep === 30);
    const during = async (pr) => { let on = true; pr = Promise.resolve(pr).finally(() => { on = false; }); while (on) { g.advance(1 / 30, 1); await new Promise((r) => setTimeout(r, 15)); } return pr; };
    g.outfitter.arrival = null; if (g.outfitter.open) g.outfitter.hide();
    g.settings.set && g.settings.set('quality', 'high');
    g.renderer.setAnimationLoop(null); g.day.running = false; document.querySelectorAll('body > *:not(canvas)').forEach((e) => { if (!e.querySelector('canvas')) e.style.opacity = 0; });
    // open water near the landing, and the longest look from it
    await during(p.teleport(ep.x, ep.z)); await during(new Promise((r) => setTimeout(r, 5000)));
    let open = null; for (let dz = -900; dz <= 900; dz += 20) for (let dx = -900; dx <= 900; dx += 20) { const s = W.shoreAt(p.x + dx, p.z + dz); if (!open || s < open.s) open = { x: p.x + dx, z: p.z + dz, s }; }
    const looks = []; for (let a = 0; a < 48; a++) { const t = (a / 48) * 2 * Math.PI; let r = 10, wet = 0; while (r < 1500 && W.shoreAt(open.x + Math.cos(t) * r, open.z + Math.sin(t) * r) < 0) r += 5; for (let q = 700; q < 3000; q += 25) if (W.shoreAt(open.x + Math.cos(t) * q, open.z + Math.sin(t) * q) < -15) wet++; looks.push({ t, r, wet }); }
    const w = window.__w = { open, looks, during, cam: null,
      async at(o) { if (Math.hypot(p.x - o.x, p.z - o.z) > 3) await during(p.teleport(o.x, o.z)); w.o = o; w.set(o); for (let i = 0; i < (o.n || 60); i++) { p.x = o.x; p.z = o.z; g.advance(1 / 30, 1); if (i % 6 === 0) await new Promise((r) => setTimeout(r, 25)); } },
      set(o) { g.day.setClock(2026, o.doy || 190, o.hours ?? 12); g.weather.set(o.sky || 'clear'); g.wind.override = o.wind ?? 2; p.x = o.x; p.z = o.z; p.speed = 0; p.heading = -o.t; g.chase.snap(); },
      // the eye h metres up, back behind, aimed `down` radians under the level along t
      draw() { const o = w.o, y = p.level || W.levelAt(o.x, o.z), k = o.back ?? 6, dn = o.down || 0; g.camera.position.set(o.x - Math.cos(o.t) * k, y + o.h, o.z - Math.sin(o.t) * k); g.camera.lookAt(g.camera.position.x + Math.cos(o.t) * 100, y + o.h - Math.tan(dn) * 100, g.camera.position.z + Math.sin(o.t) * 100); g.camera.updateMatrixWorld(); g.step(0, 0); },
      grab() { const c = w.c2 || (w.c2 = Object.assign(document.createElement('canvas'), { width: 560, height: 315 })), x = c.getContext('2d', { willReadFrequently: true }); w.draw(); x.drawImage(g.renderer.domElement, 0, 0, 560, 315); return x.getImageData(0, 0, 560, 315).data; },
      // display luminance of water against land by how far off, each picture point set on the lake's level
      air() { const d = w.grab(), T = {}, v = new g.THREE.Vector3(), e = g.camera.position, y = p.level; for (let j = 60; j < 315; j += 2) for (let i = 4; i < 560; i += 4) { v.set((i / 560) * 2 - 1, 1 - (j / 315) * 2, 0.5).unproject(g.camera).sub(e).normalize(); if (v.y > -0.01) continue; const r = (y - e.y) / v.y, x = e.x + v.x * r, z = e.z + v.z * r; if (r > 3500) continue; const s = W.shoreAt(x, z), k = s < -12 ? 'water' : s > 25 ? 'land' : null; if (!k) continue; const b = r < 400 ? '0.2' : r < 700 ? '0.5' : r < 1000 ? '0.8' : r < 1500 ? '1.2' : r < 2000 ? '1.7' : '2.5', q = (T[b] || (T[b] = {}))[k] || (T[b][k] = [0, 0, 0, 0]), o = (j * 560 + i) * 4; q[0]++; for (let c = 0; c < 3; c++) q[c + 1] += d[o + c]; } for (const b in T) for (const k in T[b]) { const q = T[b][k]; T[b][k] = [q[0], ...q.slice(1).map((c) => Math.round(c / q[0]))].join(' '); } return T; },
      // rows of the picture: mean and spread of the green, sky down to the water at the bow
      rows() { const d = w.grab(), out = []; for (let j = 0; j < 315; j += 21) { let s = 0, n = 0, rg = [0, 0, 0]; for (let y = j; y < j + 21; y++) for (let x = 0; x < 560; x += 2) { const o = (y * 560 + x) * 4; for (let c = 0; c < 3; c++) rg[c] += d[o + c]; n++; } out.push(rg.map((c) => Math.round(c / n)).join(',')); } return out.join(' | '); },
    };
  });
  log('open', JSON.stringify(await ev(() => __w.open)));
  if (ONLY.includes('high')) {
    // round the compass from 70 m over the middle of the lake, then the direction with most far water at other hours
    await ev(() => __w.at({ x: __w.open.x, z: __w.open.z, t: 0, h: 70, back: 0, down: 0.12, hours: 13, n: 90 }));
    for (let k = 0; k < 8; k++) { await ev((k) => { __w.o = { ...__w.o, t: (k * Math.PI) / 4 }; }, k); await shot(`high-${k}`); log(`high-${k}`, JSON.stringify(await ev(() => __w.air()))); }
    const K = +arg('dir', '0'); for (const [n, o] of [['nomirror', {}], ['eve', { hours: 19.5 }], ['low', { h: 3, down: 0.02, back: 6 }]]) {
      await ev(([k, o, off]) => { const a = __w.o; __w.o = { ...a, t: (k * Math.PI) / 4, h: 70, down: 0.12, back: 0, hours: 13, ...o }; __w.set(__w.o); __game.water.reflectionsOn = !off; for (let i = 0; i < 40; i++) __game.advance(1 / 30, 1); }, [K, o, n === 'nomirror']); await shot(`high-${n}`); log(n, JSON.stringify(await ev(() => __w.air()))); }
  }
  if (ONLY.includes('night')) for (const [n, o] of [['new', { doy: 195, hours: 0.5 }], ['lamp', { doy: 195, hours: 0.5, lamp: 1 }], ['cloud', { doy: 195, hours: 0.5, sky: 'overcast' }], ['moon', { doy: 180, hours: 0.5 }], ['dusk', { doy: 195, hours: 22 }]]) {
    const m = await ev(async (o) => { const w = __w, g = __game, l = w.looks.filter((q) => q.r > 60 && q.r < 200).sort((a, b) => a.r - b.r)[0] || w.looks[0]; const r = Math.max(0, l.r - 35); await w.at({ x: w.open.x + Math.cos(l.t) * r, z: w.open.z + Math.sin(l.t) * r, t: l.t, h: 2.6, back: 6, down: 0.03, n: 45, ...o }); g.lamp.toggle(!!o.lamp); for (let i = 0; i < 30; i++) g.advance(1 / 30, 1); return { sun: +g.day.elevation.toFixed(1), moon: +g.day.moonDir.y.toFixed(2), up: g.day.moonUp, hemi: +g.hemi.intensity.toFixed(2), moonI: +g.moon.intensity.toFixed(2) }; }, o);
    await shot(`night-${n}`); log(n, JSON.stringify(m), await ev(() => __w.rows()));
  }
  if (ONLY.includes('blood')) {
    await ev(async () => { const w = __w, g = __game, W = g.world, s = W.campsites.slice().sort((a, b) => Math.hypot(a.x - w.open.x, a.z - w.open.z) - Math.hypot(b.x - w.open.x, b.z - w.open.z))[1]; await w.during(g.player.teleport(s.x, s.z)); await w.during(new Promise((r) => setTimeout(r, 2500))); w.site = { x: s.x, z: s.z }; });
    // the open rock at the site, then a spot under the trees
    for (const [n, shade, hours, doy, old] of [['open', 0, 13, 190], ['shade', 1, 13, 190], ['late', 1, 18.5, 190], ['late-old', 1, 18.5, 190, 1], ['night', 1, 0.5, 195], ['snow', 1, 12, 30]]) {
      log(n, JSON.stringify(await ev(([shade, hours, doy, old]) => { const w = __w, g = __game, W = g.world, p = g.player, S = g.sign; let at = null;
        for (let r = shade ? 24 : 6; r < 140 && !at; r += 3) for (let a = 0; a < 6.28; a += 0.3) { const x = w.site.x + Math.cos(a) * r, z = w.site.z + Math.sin(a) * r; let ok = true; for (let q = -1; q < 4 && ok; q++) { const u = S.under(x, z + q); ok = u && (!shade || u.on === 'floor' || u.on === 'snow') && !g.tiles.treesNear(x, z + q, 2.6).some((t) => Math.hypot(t.x - x, t.z - z - q) < 2.2); } if (ok && (!shade || g.tiles.treesNear(x, z + 2, 9).length > 8)) { at = { x, z }; break; } } if (!at) return 'no spot';
        if (shade) at = w.shady || (w.shady = at); g.day.setClock(2026, doy, hours); g.weather.set('clear'); for (let i = 0; i < 50; i++) g.advance(1 / 30, 1);
        S.trails.clear(); const { x, z } = at, a = { id: 'rig', kind: 'deer' }; for (let k = 0; k < 16; k++) { a.x = x + 0.7 * Math.sin(k * 2.1); a.z = z + 0.4 + k * 0.2; S.drip(a, {}, k % 5 ? 0.1 : 0.17); }
        const up = S.update; if (old) { S.update = () => {}; S.mat.uniforms.uFill.value = 0; for (const t of S.trails.values()) for (const m of t.m) m.c = [2.6, 0.14, 0.11]; } S.player = { ...p, x, z }; S.x = NaN; S.draw(); S.player = p;
        const y = g.tiles.groundAt(x, z); w.draw = () => { const v = shade ? [0.9, 1.35, 1.6] : [0, 1.65, -1]; g.camera.position.set(x + v[0], y + v[1], z + v[2]); g.camera.lookAt(x, g.tiles.groundAt(x, z + 1.8), z + 1.8); g.camera.updateMatrixWorld(); S.mesh.visible = true; g.step(0, 0); if (old) S.update = up; }; return { drawn: S.drawn, fill: +S.mat.uniforms.uFill.value.toFixed(4) }; }, [shade, hours, doy, old])));
      await shot(`blood-${n}`); if (old) await ev(() => { delete __game.sign.update; });
    }
  }
} catch (e) { log('FAILED', e.stack || e); code = 1; await P.screenshot({ path: path.join(OUT, 'failed.jpg'), type: 'jpeg' }).catch(() => {}); }
if (errs.length) code = code || 3;
log('errors', errs.length); await b.close(); process.exit(code);
