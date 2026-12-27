// The ground and the low bushes looked at from fixed cameras on foot, and every understory plant with its far twin on a board;
// their triangles counted, near and far; flicker measured (the camera still, and creeping a centimetre a frame). From trees-look.mjs.
//   node scripts/ground-look.mjs --map small|big [--q "paint=0"] [--views a,b] [--sets jul,oct,jan] [--board 0] [--measure 1] [--lod 0.5] --out dir
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const APP = process.env.APP || 'http://localhost:5293', OUT = path.resolve(arg('out', 'ground-out')), MAP = arg('map', 'small');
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
// where the camera stands: `at` names a place found in the page, `side` and `along` metres from it, `h` over the ground, `down` how
// far below the level it looks 6 m ahead
const VIEWS = {
  floor: { at: 'woods', heading: 0.6, h: 1.7, down: 1.9 },
  woods: { at: 'woods', heading: 2.4, h: 1.7, down: 0.2 },
  camp: { at: 'camp', h: 1.7, down: 0.9 },
  carry: { at: 'carry', h: 1.7, down: 0.9 },
  duff: { at: 'carry', turn: 2.0, h: 1.7, down: 1.3 },
  shore: { at: 'landing', h: 1.7, down: 0.5 },
  bank: { x: -19461.4, z: 18062.6, heading: -1.071, h: 1.5, down: 0.4, water: true },
  bay: { x: -20978.7, z: 17952, heading: 1.772, h: 1.5, down: 0.2, water: true },
  yard: { x: -19500, z: 16860, heading: Math.PI, h: 1.7, down: 0.5, water: true },
  bed: { at: 'landing', h: 1.8, down: 2.2, off: -4, water: true },
};
const SETS = {
  jul: { doy: 190, hours: 10.5, weather: 'fair' }, eve: { doy: 190, hours: 20, weather: 'fair' }, night: { doy: 190, hours: 23.5, weather: 'clear' },
  oct: { doy: 272, hours: 14.5, weather: 'fair' }, jan: { doy: 20, hours: 11.5, weather: 'fair' }, grey: { doy: 190, hours: 11, weather: 'overcast' },
};
const views = arg('views', 'floor,woods,camp,carry,shore,bank').split(','), sets = arg('sets', 'jul').split(','), measure = arg('measure', '0') === '1';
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
    R.find = (v, k) => {
      const W = g.world, ep = W.entryPoints.find((e) => e.ep === 30), near = (a) => a.slice().sort((p, q) => Math.hypot(p.x - ep.x, p.z - ep.z) - Math.hypot(q.x - ep.x, q.z - ep.z));
      // the way the water lies from a place (shoreAt grows inland)
      const out = (x, z) => { let b = null; for (let a = 0; a < 32; a++) { const h = a / 32 * Math.PI * 2, s = W.shoreAt(x + Math.cos(h) * 6, z - Math.sin(h) * 6); if (!b || s < b.s) b = { s, h }; } return b.h; };
      if (v.at === 'woods') return { x: -19015 * k, z: 16129 * k, heading: v.heading };
      if (v.at === 'camp') { const s = near(W.campsites)[1]; return { x: s.x, z: s.z, heading: out(s.x, s.z) + 2.2 }; }
      const q = near(W.portages.filter((p) => p.launch && p.launch.length > 1 && !p.launch.some((l) => l.road)).map((p) => ({ p, x: p.launch[0].x, z: p.launch[0].z })))[0].p, L = q.launch;
      if (v.at === 'landing') { const h = out(L[0].x, L[0].z) + (v.off ? 0 : 0.9), d = v.off || 0; return { x: L[0].x - Math.cos(h) * d, z: L[0].z + Math.sin(h) * d, heading: h }; }
      const pts = q.pts || q.path || q.line || null, i = pts ? Math.floor(pts.length * 0.4) : 0, xy = (p) => (Array.isArray(p) ? { x: p[0], z: p[1] } : p);
      const a = pts ? xy(pts[i]) : { x: L[0].x * 0.6 + L[1].x * 0.4, z: L[0].z * 0.6 + L[1].z * 0.4 }, b = pts ? xy(pts[Math.min(pts.length - 1, i + 1)]) : L[1];
      return { x: a.x, z: a.z, heading: Math.atan2(-(b.z - a.z), b.x - a.x) };
    };
    R.go = async (v, k) => {
      const at = v.at ? ((q) => ({ ...q, heading: q.heading + (v.turn || 0) }))(R.find(v, k)) : { x: v.x * k, z: v.z * k, heading: v.heading };
      const s = { ...at, mode: 'walk', canoe: [0, -14] }, f = { x: Math.cos(s.heading), z: -Math.sin(s.heading) };
      LB.place(g, s);
      const set = () => { const y = Math.max(v.water ? -1e9 : g.tiles.groundAt(s.x, s.z), g.world.levelAt(s.x, s.z)) + v.h; R.pose = { x: s.x, y, z: s.z, lx: s.x + f.x * 6, ly: y - v.down, lz: s.z + f.z * 6, rx: -f.z, rz: f.x }; };
      set(); await LB.streamIn(g, s, (n) => g.advance(1 / 60, n)); LB.place(g, s); set();
      return { x: Math.round(s.x), z: Math.round(s.z), y: +g.tiles.groundAt(s.x, s.z).toFixed(2), shore: +g.world.shoreAt(s.x, s.z).toFixed(1) };
    };
    // every low plant's triangles, near and far, and a board of them: the near plant, and its far twin beside it
    const K = g.tiles.vegetation || g.tiles.kit || (g.tiles.o && g.tiles.o.vegetation);
    R.LOW = [['shrub', 7], ['hazel', 10], ['alder', 11], ['sapling', 12], ['fern', 13], ['regrowth', 22], ['leatherleaf', 24]];
    R.tris = () => Object.fromEntries(R.LOW.map(([n, sp]) => [n, ['full', 'low'].map((q) => Math.round(K.variants[sp].reduce((s, V) => s + V[q].index.count / 3, 0) / K.variants[sp].length))]));
    R.board = (on, lod) => {
      if (R.grp) { g.scene.remove(R.grp); R.grp = null; } if (!on) return;
      const G = R.grp = new T.Group(), p = R.pose, f = { x: (p.lx - p.x) / 6, z: (p.lz - p.z) / 6 }, y = p.y - 1.5;
      const slab = new T.Mesh(new T.BoxGeometry(60, 0.2, 60), new T.MeshLambertMaterial({ color: 0x6c6a48 })); slab.position.set(p.x, y - 0.12, p.z); slab.receiveShadow = true; G.add(slab);
      R.LOW.forEach(([n, sp], i) => { for (let r = 0; r < 2; r++) {
        const V = K.variants[sp][r], geo = lod ? V.low : V.full, m = new T.InstancedMesh(geo, K.materialFor(sp), 1), d = 8 + r * 4, sx = (i - 3) * (1.45 + r * 0.75), M = new T.Matrix4();
        M.setPosition(p.x + f.x * d + p.rx * sx, y, p.z + f.z * d + p.rz * sx); m.setMatrixAt(0, M); m.setColorAt(0, new T.Color(1, 1, 1)); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; G.add(m);
      } });
      g.scene.add(G);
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
    log(v, JSON.stringify(await P.evaluate(([w, k]) => window.__rig.go(w, k), [VIEWS[v], MAP === 'small' ? 1 / 3 : 1])));
    for (const s of sets) {
      await P.evaluate((o) => window.__rig.set(o), SETS[s]);
      const url = await P.evaluate(() => { window.__game.step(1 / 60, 1); return window.__game.renderer.domElement.toDataURL('image/jpeg', 0.92); });
      writeFileSync(path.join(OUT, `${v}-${s}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
      const r = { view: v, set: s };
      if (measure) Object.assign(r, await P.evaluate(() => ({ still: window.__rig.flicker(0), creep: window.__rig.flicker(0.01), cost: window.__rig.cost() })));
      out.push(r); log('shot', JSON.stringify(r));
    }
  }
  const tris = await P.evaluate(() => window.__rig.tris()); log('triangles near, far', JSON.stringify(tris)); out.push({ tris });
  if (arg('board', '1') === '1') {
    await P.evaluate(([w, k]) => window.__rig.go(w, k), [{ x: -19665, z: 18089, heading: 3.84, h: 3.4, down: 1.4, water: true }, MAP === 'small' ? 1 / 3 : 1]);
    for (const s of sets) for (const lod of [0, 1]) {
      await P.evaluate(([o, l]) => { window.__rig.set(o); window.__rig.board(true, l); }, [SETS[s], lod]);
      const url = await P.evaluate(() => { window.__game.step(1 / 60, 1); return window.__game.renderer.domElement.toDataURL('image/jpeg', 0.92); });
      writeFileSync(path.join(OUT, `board-${s}-${lod ? 'far' : 'near'}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
    }
  }
} catch (e) { log('FAILED', e.stack || e); code = 1; }
if (errs.length) { log('errors', errs.length); code = 1; }
writeFileSync(path.join(OUT, 'result.json'), JSON.stringify({ out, errs }, null, 1));
await b.close(); process.exit(code);
