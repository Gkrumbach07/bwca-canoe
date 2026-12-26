// The forest, the light and the sky looked at from fixed cameras, the same pictures every time; and measured: flicker (the
// camera still, and creeping a centimetre a frame) and the frame's cost.
//   node scripts/trees-look.mjs --map small|big [--q "paint=0"] [--views a,b] [--sets jul,eve,night,oct,jan] [--measure 1] [--lod 0.5] --out dir
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const APP = process.env.APP || 'http://localhost:5293', OUT = path.resolve(arg('out', 'trees-out')), MAP = arg('map', 'small');
mkdirSync(OUT, { recursive: true });
function findPw() {
  if (process.env.PW) return process.env.PW;
  const base = path.join(homedir(), '.npm/_npx');
  for (const d of existsSync(base) ? readdirSync(base) : []) { const p = path.join(base, d, 'node_modules/playwright-core'); if (existsSync(p)) return p; }
  return 'playwright-core';
}
const { chromium } = createRequire(import.meta.url)(findPw());
const log = (...a) => console.log(new Date().toISOString().slice(11, 23), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// big-map metres; the camera looks along `heading` from `back` m behind the canoe, `h` m over the water
const VIEWS = {
  lodge: { x: -19500, z: 16860, heading: Math.PI, back: 6.5, h: 2.4 },
  lake: { x: -19665, z: 18089, heading: 3.84, back: 6.5, h: 2.4 },
  bluff: { x: -19461.4, z: 18062.6, heading: -1.071, back: 6.5, h: 2.4 },
  bay: { x: -20978.7, z: 17952, heading: 1.772, back: 6.5, h: 2.4 },
  portage: { x: -20195, z: 17605, heading: 2.946, back: 6.5, h: 2.4 },
  woods: { x: -19015, z: 16129, heading: 0.6, back: 0, h: 1.7, land: true },
};
const SETS = {
  jul: { doy: 190, hours: 10.5, weather: 'fair' }, eve: { doy: 190, hours: 20, weather: 'fair' }, night: { doy: 190, hours: 23.5, weather: 'clear' },
  oct: { doy: 272, hours: 14.5, weather: 'fair' }, jan: { doy: 20, hours: 11.5, weather: 'fair' }, grey: { doy: 190, hours: 11, weather: 'overcast' },
};
const views = arg('views', 'lodge,lake,bluff,bay').split(','), sets = arg('sets', 'jul').split(','), measure = arg('measure', '0') === '1';
const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-angle=metal', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const P = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
const errs = [];
P.on('pageerror', (e) => { errs.push(e.message); log('pageerror', (e.stack || e.message).slice(0, 500)); });
P.on('console', (m) => { const t = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall|KHR_parallel/.test(t)) { errs.push(t.slice(0, 300)); if (errs.length < 25) log(m.type(), t.slice(0, 900)); } });
let code = 0;
const out = [];
try {
  await P.goto(`${APP}/?map=${MAP}&story=0&${arg('q', '')}`);
  for (let i = 0; ; i++) { if (await P.evaluate(() => !!(window.__game && window.__game.title && window.__game.step)).catch(() => false)) break; if (i > 400) throw new Error('never loaded'); await sleep(400); }
  log('loaded', await P.evaluate(() => { const gl = window.__game.renderer.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''; }));
  await P.evaluate(async () => { const g = window.__game, ep = g.world.entryPoints.find((e) => e.ep === 30); g.title.setPick('sandbox'); await g.title.newSeason(ep, { confirm: false }); });
  for (let i = 0; i < 200; i++) { if (await P.evaluate(() => window.__game.title.state === 'game' && !window.__game.player.teleporting).catch(() => false)) break; await sleep(400); }
  await sleep(1500);
  await P.evaluate(async () => {
    const g = window.__game; g.outfitter.arrival = null; if (g.outfitter.open) g.outfitter.hide();
    if (g.saver) g.saver.enabled = false;
    g.settings.set('quality', 'high'); // Auto picks by the load on the machine: pictures and times would not compare
    const T = g.THREE, cam = g.camera;
    g.renderer.setAnimationLoop(null);
    for (const el of document.body.children) if (!(el.tagName === 'CANVAS' || el.querySelector('canvas') === g.renderer.domElement)) el.style.visibility = 'hidden';
    const R = window.__rig = { pose: null, shift: 0 };
    g.chase.update = () => { if (!R.pose) return; const p = R.pose; cam.position.set(p.x + p.rx * R.shift, p.y, p.z + p.rz * R.shift); cam.up.set(0, 1, 0); cam.lookAt(p.lx + p.rx * R.shift, p.ly, p.lz + p.rz * R.shift); if (cam.fov !== 50) { cam.fov = 50; cam.updateProjectionMatrix(); } cam.updateMatrixWorld(true); };
    const LB = await import('/src/lookboard.js');
    R.go = async (v, k) => {
      const s = { x: v.x * k, z: v.z * k, heading: v.heading, mode: v.land ? 'walk' : 'paddle', canoe: [0, -14] };
      const f = { x: Math.cos(s.heading), z: -Math.sin(s.heading) };
      LB.place(g, s);
      const under = (x, z) => Math.max(v.land ? g.tiles.groundAt(x, z) : -1e9, g.world.levelAt(x, z));
      const set = () => { const x = s.x - f.x * v.back, z = s.z - f.z * v.back, y = under(x, z) + v.h; R.pose = { x, y, z, lx: x + f.x * 60, ly: y + 2.5, lz: z + f.z * 60, rx: -f.z, rz: f.x }; };
      set(); await LB.streamIn(g, s, (n) => g.advance(1 / 60, n)); LB.place(g, s); set();
    };
    R.set = (o) => {
      g.day.running = false; g.day.setClock(2026, o.doy, o.hours); g.weather.set(o.weather); g.weather._strikeIn = 1e9; g.wind.override = o.wind ?? 0; g.wind.speed = o.wind ?? 0; R.shift = 0;
      g.advance(1 / 60, 50); g.step(1 / 60, 1);
    };
    // the picture as luma, the part over the water
    const cv = document.createElement('canvas'), W = 1280, H = 380; cv.width = W; cv.height = H; const cx = cv.getContext('2d', { willReadFrequently: true });
    const luma = () => { cx.drawImage(g.renderer.domElement, 0, 0, W, H, 0, 0, W, H); const d = cx.getImageData(0, 0, W, H).data, o = new Float32Array(W * H); for (let i = 0; i < o.length; i++) o[i] = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11; return o; };
    R.flicker = (step) => { // the change that is not a drift: each frame against the mean of its neighbours
      const F = []; for (let i = 0; i < 9; i++) { R.shift = i * step; g.step(1 / 60, 1); F.push(luma()); }
      let sum = 0, hot = 0, n = 0; for (let k = 1; k < F.length - 1; k++) for (let i = 0; i < F[k].length; i++) { const e = Math.abs(F[k][i] - 0.5 * (F[k - 1][i] + F[k + 1][i])); sum += e; if (e > 10) hot++; n++; }
      // how much detail there is to move: the same measure across the picture instead of across time
      let det = 0, m = 0; const f = F[0]; for (let y = 0; y < H; y++) for (let x = 1; x < W - 1; x++) { det += Math.abs(f[y * W + x] - 0.5 * (f[y * W + x - 1] + f[y * W + x + 1])); m++; }
      R.shift = 0; return { mean: +(sum / n).toFixed(3), hot: +(100 * hot / n).toFixed(3), detail: +(det / m).toFixed(3) };
    };
    R.cost = () => { const r = g.renderer, gl = r.getContext(), px = new Uint8Array(4), t = []; r.info.autoReset = false; let info = null;
      for (let i = 0; i < 60; i++) { r.info.reset(); const a = performance.now(); g.step(1 / 60, 1); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); t.push(performance.now() - a); info = { draws: r.info.render.calls, tris: r.info.render.triangles }; }
      r.info.autoReset = true; t.sort((x, y) => x - y); return { best: +((t[2] + t[3] + t[4]) / 3).toFixed(1), med: +t[30].toFixed(1), ...info, programs: r.info.programs.length }; };
  });
  if (arg('lod')) await P.evaluate((k) => window.__game.settings.set('lod', k), +arg('lod')); // the far twins brought near, to hold against the trees they stand for
  for (const v of views) {
    await P.evaluate(([w, k]) => window.__rig.go(w, k), [VIEWS[v], MAP === 'small' ? 1 / 3 : 1]);
    for (const s of sets) {
      await P.evaluate((o) => window.__rig.set(o), SETS[s]);
      const url = await P.evaluate(() => { window.__game.step(1 / 60, 1); return window.__game.renderer.domElement.toDataURL('image/jpeg', 0.92); });
      writeFileSync(path.join(OUT, `${v}-${s}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
      const r = { view: v, set: s };
      if (measure) Object.assign(r, await P.evaluate(() => ({ still: window.__rig.flicker(0), creep: window.__rig.flicker(0.01), cost: window.__rig.cost() })));
      out.push(r); log('shot', JSON.stringify(r));
    }
  }
} catch (e) { log('FAILED', e.stack || e); code = 1; }
if (errs.length) { log('errors', errs.length); code = 1; }
writeFileSync(path.join(OUT, 'result.json'), JSON.stringify({ out, errs }, null, 1));
await b.close(); process.exit(code);
