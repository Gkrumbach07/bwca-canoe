// The outfitters' stores looked at, outside and in, by day and at dusk, and walked: from the foot of the steps, in at
// the door, up the aisle to the counter, and E opens it. One browser, the loop stopped and stepped by hand.
//   node scripts/lodge-look.mjs --map small --eps 25,51,38 --set out,in,dusk,walk,truck,still --out out-lodge
// layout.json: every number of each store's layout and every obstacle round it; --same <file> fails when one has moved
// from that run's.
import { readFileSync as readRoads } from 'node:fs';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const APP = process.env.APP || 'http://localhost:5322';
const OUT = path.resolve(arg('out', 'out-lodge')), SETS = arg('set', 'out,in,dusk,walk,truck,still').split(','), MAP = arg('map', 'small');
const EPS = arg('eps', '25,51,38').split(',').map(Number), SAME = arg('same', null), DOY = Number(arg('doy', 190)); // (doy 25: deep winter)
const ROADS = new Set(JSON.parse(readRoads(new URL('../src/roads.json', import.meta.url))).routes.filter((r) => r.at === 'store').map((r) => String(r.key)));
mkdirSync(OUT, { recursive: true });
function findPw() {
  if (process.env.PW) return process.env.PW;
  const base = path.join(homedir(), '.npm/_npx');
  for (const d of existsSync(base) ? readdirSync(base) : []) { const p = path.join(base, d, 'node_modules/playwright-core'); if (existsSync(p)) return p; }
  return 'playwright-core';
}
const { chromium } = createRequire(import.meta.url)(findPw());
const log = (...a) => console.log(new Date().toISOString().slice(11, 23), ...a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-angle=metal', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const P = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
let errs = 0, code = 0;
P.on('pageerror', (e) => { errs++; log('pageerror', (e.stack || e.message).slice(0, 500)); });
P.on('console', (m) => { if (m.type() === 'error' || m.text().startsWith('held at')) log('console', m.text().slice(0, 700)); });
const until = async (fn, a, ms = 120000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await P.evaluate(fn, a).catch(() => false)) return; await sleep(400); } throw new Error('timed out: ' + fn); };
const check = (name, pass, more) => { log(pass ? 'PASS' : 'FAIL', name, more); if (!pass) code = 1; };
const layouts = {};
try {
  await P.goto(`${APP}/?map=${MAP}`, { timeout: 200000, waitUntil: 'domcontentloaded' });
  await until(() => !!(window.__game && window.__game.title && typeof window.__game.step === 'function'), null, 200000);
  await P.evaluate(async () => { const g = window.__game, ep = g.world.entryPoints.find((e) => e.ep === 30); g.title.setPick('sandbox'); await g.title.newSeason(ep, { confirm: false }); });
  await until(() => window.__game.title.state === 'game' && !window.__game.player.teleporting);
  await sleep(2000);
  await P.evaluate(async (doy) => {
    const g = window.__game, T = g.THREE;
    g.settings.applyPreset('ultra'); g.settings.runAuto = g.settings.scheduleAuto = () => {}; // (the same drawing in every run: Auto picked by the machine's load, and two runs could not be compared)
    window.__raf = window.requestAnimationFrame; window.requestAnimationFrame = () => 0; await new Promise((r) => setTimeout(r, 200));
    g.renderer.setPixelRatio(1); g.renderer.setSize(960, 600, false); g.post.resize(960, 600); g.camera.aspect = 1.6; g.camera.updateProjectionMatrix();
    if (g.weather) { g.weather.set('clear'); g.weather._strikeIn = 1e9; } g.wind.override = 1.5; g.wind.speed = 1.5;
    window.__M = await import('/src/lookboard.js');
    window.__doy = doy; window.__calm = () => { g.outfitter.arrival = null; if (g.outfitter.open) g.outfitter.hide(); const n = g.hud && g.hud.paper, c = n && g.hud.papers.get(n); if (c) c(); if (n && g.hud.paper === n) g.hud.closePaper(n); };
    window.__clock = (h) => { g.day.setClock(2026, window.__doy, h); g.day.running = false; };
    // the walker set down at (a, b) in the store's frame, facing (da, db)
    window.__stand = (a, c, da, dc, n = 30) => {
      const L = window.__L, A = L.axes.a, B = L.axes.b, x = L.centre.x + A.x * a + B.x * c, z = L.centre.z + A.z * a + B.z * c, dx = A.x * da + B.x * dc, dz = A.z * da + B.z * dc;
      g.player.input.down.clear(); g.chase.focus = null;
      window.__M.place(g, { mode: 'walk', x, z, heading: Math.atan2(-dz, dx), drop: { x: L.dockSide.x, z: L.dockSide.z, heading: 0 } }); g.chase.setMode('third'); g.chase.snap(); g.advance(1 / 60, n);
    };
    // a picture from (a, y, b) to (a, y, b) of the store's frame (y over its floor)
    window.__from = (e, l, fov) => {
      const L = window.__L, A = L.axes.a, B = L.axes.b, w = ([a, y, c]) => new T.Vector3(L.centre.x + A.x * a + B.x * c, L.floorY + y, L.centre.z + A.z * a + B.z * c);
      g.chase.focus = { pos: w(e), look: w(l) }; g.chase.first = true; g.camera.fov = fov || 60; g.camera.updateProjectionMatrix();
    };
    window.__snap = () => { g.step(1 / 60, 1); return g.renderer.domElement.toDataURL('image/jpeg', 0.88); };
  }, DOY);
  const take = async (name, from, look, fov) => {
    if (from) await P.evaluate(([e, l, f]) => window.__from(e, l, f), [from, look, fov]);
    const u = await P.evaluate(() => { window.__snap(); return window.__snap(); });
    writeFileSync(path.join(OUT, `${name}.jpg`), Buffer.from(u.split(',')[1], 'base64'));
  };
  const clock = async (h) => { await P.evaluate((q) => { window.__clock(q); window.__game.advance(1 / 60, 20); }, h); await sleep(2300); }; // (the glass goes by a timer every 2 s)
  for (const ep of EPS) {
    await P.evaluate(async (n) => {
      const g = window.__game, e = g.world.entryPoints.find((q) => q.ep === n); window.__calm(); const pump = setInterval(() => g.advance(1 / 60, 2), 60); await Promise.race([g.player.teleport(e.x, e.z), new Promise((r) => setTimeout(r, 40000))]); clearInterval(pump); window.__calm();
      for (let i = 0; i < 120 && !g.props.storeLayout(n); i++) { g.advance(1 / 60, 3); await new Promise((r) => setTimeout(r, 200)); }
    }, ep);
    await P.evaluate(async (n) => { // the ground under it as fine as it will get, the store built again over it
      const g = window.__game; for (let i = 0; i < 25; i++) { g.advance(1 / 60, 6); await new Promise((r) => setTimeout(r, 120)); } window.__L = g.props.storeLayout(n); window.__clock(10.5); window.__stand(0, 9, 0, -1, 60); window.__calm(); await new Promise((r) => setTimeout(r, 1500)); window.__L = g.props.storeLayout(n);
      // (the ground under it comes in finer by steps and the store is built again on each: until neither has more to do)
      let still = 0; for (let i = 0; i < 220 && still < 25; i++) { g.advance(1 / 60, 4); await new Promise((r) => setTimeout(r, 80)); const D = g.tiles.detail, q = g.props.storeLayout(n), busy = D && !D.settled(q.centre.x, q.centre.z, g.player.x, g.player.z); still = busy || q !== window.__L ? 0 : still + 1; window.__L = q; }
      window.__settled = still >= 25;
    }, ep);
    const L = await P.evaluate((n) => {
      const g = window.__game, L = window.__L, num = (v) => (typeof v === 'number' ? +v.toFixed(3) : Array.isArray(v) ? v.map(num) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, q]) => typeof q !== 'function').map(([k, q]) => [k, num(q)])) : v);
      const { mesh, glass, glow, boardCanvas, boardTex, site, ...rest } = L, obs = [], seen = new Set();
      for (const e of g.tiles.tiles.values()) for (const o of e.obstacles || []) if (!seen.has(o) && Math.hypot(o.x - L.centre.x, o.z - L.centre.z) < 16) { seen.add(o); if (!o.tree) obs.push(num(o)); }
      const r = g.renderer.info.render; g.step(1 / 60, 1);
      return { settled: window.__settled, layout: num(rest), obs: obs.map((o) => JSON.stringify(o)).sort(), tris: mesh.geometry.attributes.position.count / 3, meshes: mesh.parent.children.length, look: L.look, draws: r.calls, all: r.triangles };
    }, ep);
    layouts[ep] = { layout: L.layout, obs: L.obs };
    log('store', ep, L.layout.name, L.look, { settled: L.settled, tris: L.tris, meshes: L.meshes, obstacles: L.obs.length, stairs: L.layout.stairs });
    if (SAME) {
      const was = JSON.parse(readFileSync(path.resolve(SAME), 'utf8'))[ep], a = JSON.stringify(was && was.layout), c = JSON.stringify(L.layout), gone = was ? was.obs.filter((o) => !L.obs.includes(o)) : ['no store'], come = was ? L.obs.filter((o) => !was.obs.includes(o)) : [];
      check(`${ep}: the layout and every obstacle where they were`, a === c && !gone.length && !come.length, { layout: a === c, gone: gone.slice(0, 3), come: come.slice(0, 3) });
    }
    if (SETS.includes('out')) {
      await take(`${ep}-o1-front`, [2.6, 2.2, 13.5], [-0.3, 1.9, 0], 52);
      await take(`${ep}-o2-stoveside`, [-10.5, 2.4, 7], [-1.5, 1.7, -0.5], 52);
      await take(`${ep}-o3-woodside`, [10, 2.2, 6.5], [1.5, 1.5, -0.5], 52);
      await take(`${ep}-o4-porch`, [2.7, 1.5, 5.5], [-1.4, 1.35, 4.1], 66);
      await take(`${ep}-o5-behind`, [-7, 2.6, -10.5], [0, 1.7, 0], 52);
      await take(`${ep}-o6-far`, [6, 3, 34], [0, 2.4, 0], 40);
    }
    const inside = async (k) => {
      await take(`${ep}-${k}1-room`, [-0.25, 1.65, 3.5], [0.1, 1.25, -3], 70);
      await take(`${ep}-${k}2-counter`, [0.4, 1.6, -0.9], [0.9, 1.25, -3.9], 66);
      await take(`${ep}-${k}3-stove`, [0.0, 1.55, -1.5], [-2.6, 0.95, -3.1], 66);
      await take(`${ep}-${k}4-food`, [-2.55, 1.5, 1.6], [-1.2, 0.85, 0.0], 66);
      await take(`${ep}-${k}5-gear`, [0.75, 1.75, 2.0], [2.7, 1.0, -0.4], 66);
      await take(`${ep}-${k}6-back`, [0.3, 1.6, -2.0], [-0.3, 1.45, 4], 74);
    };
    if (SETS.includes('in')) { await P.evaluate(() => window.__stand(0.1, 2.3, 0, -1)); await clock(10.5); await inside('i'); }
    if (SETS.includes('still')) { // a slow look along the front and through the room: what jumps between frames 4 mm apart
      for (const [n, e, l, d] of [['out', [2.6, 2.2, 13.5], [-0.3, 1.9, 0], [0.004, 0, 0]], ['in', [-0.25, 1.65, 3.4], [0.1, 1.25, -3], [0, 0, -0.004]]]) {
        const r = await P.evaluate(([e0, l0, d0]) => {
          const g = window.__game, W = 480, H = 300, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true }), F = [];
          for (let i = 0; i < 12; i++) { window.__from(e0.map((v, k) => v + d0[k] * i), l0.map((v, k) => v + d0[k] * i), 55); g.step(1 / 600, 1); if (i < 2) continue; x.drawImage(g.renderer.domElement, 0, 0, W, H); const q = x.getImageData(0, 0, W, H).data, s = new Float32Array(W * H); for (let k = 0; k < W * H; k++) s[k] = 0.3 * q[k * 4] + 0.59 * q[k * 4 + 1] + 0.11 * q[k * 4 + 2]; F.push(s); }
          // a pixel that goes one way and back is a flicker; one that goes on is only the view moving
          let back = 0, jump = 0, sum = 0; for (let i = 1; i < F.length - 1; i++) for (let k = 0; k < W * H; k++) { const a = F[i][k] - F[i - 1][k], q = F[i + 1][k] - F[i][k]; sum += Math.abs(a); if (a * q < 0) { const m = Math.min(Math.abs(a), Math.abs(q)); if (m > 6) back++; if (m > 20) jump++; } }
          const n = (F.length - 2) * W * H; return { mean: +(sum / n).toFixed(3), backPpm: Math.round(back / n * 1e6), jumpPpm: Math.round(jump / n * 1e6), draws: g.renderer.info.render.calls };
        }, [e, l, d]);
        log('still', ep, n, r);
      }
      log('frame', ep, await P.evaluate(async () => { const g = window.__game, gl = g.renderer.getContext(), px = new Uint8Array(4), t = []; window.__from([2.6, 2.2, 13.5], [-0.3, 1.9, 0], 55); for (let i = 0; i < 60; i++) { const a = performance.now(); g.step(1 / 60, 1); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); t.push(performance.now() - a); } t.sort((p, q) => p - q); return { med: +t[30].toFixed(2), p90: +t[54].toFixed(2) }; }));
    }
    if (SETS.includes('creep')) { // from the door and from the yard, at the size it is played, the eye creeping 3 mm a frame: what flickers
      await P.evaluate(() => { const g = window.__game; g.renderer.setSize(1280, 800, false); g.post.resize(1280, 800); g.camera.aspect = 1.6; g.camera.updateProjectionMatrix(); });
      const people = (n) => P.evaluate((q) => { for (const b of window.__game.npcs.bodies) b.group.traverse((o) => o.layers.set(q)); }, n);
      await people(31); // (they move of themselves)
      for (const [when, h, aa] of [['day', 10.5, '4'], ['dusk', 20.9, '4'], ['fxaa', 10.5, 'fxaa']]) { // (fxaa: as Low and Medium draw it)
        await P.evaluate((q) => window.__game.settings.set('antialias', q), aa);
        await P.evaluate(() => window.__stand(-2.2, 2.6, 0, -1)); await clock(h);
        for (const [n, c] of [['8m', 4.3], ['12m', 8.2]]) for (const [way, d] of [['side', [0.003, 0, 0]], ['in', [0, 0, -0.012]]]) {
          const r = await P.evaluate(([c0, d0]) => {
            const g = window.__game, W = 1280, H = 800, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d', { willReadFrequently: true }), F = [];
            // the part of the picture the room fills, seen in at the door
            const x0 = c0 > 5 ? 560 : 330, x1 = c0 > 5 ? 720 : 950, y0 = c0 > 5 ? 330 : 90, y1 = c0 > 5 ? 520 : 700;
            for (let i = 0; i < 16; i++) { window.__from([-0.25, 1.65, c0].map((v, k) => v + d0[k] * i), [-0.25, 1.45, -3.86].map((v, k) => v + d0[k] * i), 60); g.step(1 / 600, 1); if (i < 2) continue; x.drawImage(g.renderer.domElement, 0, 0); const q = x.getImageData(x0, y0, x1 - x0, y1 - y0).data, s = new Float32Array(q.length / 4); for (let k = 0; k < s.length; k++) s[k] = 0.3 * q[k * 4] + 0.59 * q[k * 4 + 1] + 0.11 * q[k * 4 + 2]; F.push(s); }
            const heat = new Uint8Array(F[0].length); let back = 0, jump = 0, m = F[0].length; for (let i = 1; i < F.length - 1; i++) for (let k = 0; k < m; k++) { const a = F[i][k] - F[i - 1][k], q = F[i + 1][k] - F[i][k]; if (a * q < 0) { const e = Math.min(Math.abs(a), Math.abs(q)); if (e > 6) { back++; heat[k] += 20; } if (e > 20) jump++; } }
            { const w = x1 - x0, h = y1 - y0, im = x.getImageData(x0, y0, w, h); for (let k = 0; k < m; k++) { const l = F[F.length - 1][k] * 0.5; im.data[k * 4] = Math.min(255, l + heat[k] * 5); im.data[k * 4 + 1] = im.data[k * 4 + 2] = heat[k] ? 0 : l; } cv.width = w; cv.height = h; x.putImageData(im, 0, 0); }
            return { heat: cv.toDataURL('image/png'), backPpm: Math.round(back / m / (F.length - 2) * 1e6), jumpPpm: Math.round(jump / m / (F.length - 2) * 1e6) };
          }, [c, d]);
          if (way === 'side') { // the same frames drawn three times as fine and averaged are the truth: how much a pixel's error against it changes from frame to frame is the shimmer, the view's own movement left out
            r.off = await P.evaluate(([c0, d0]) => {
              const g = window.__game, cv = document.createElement('canvas'), x = cv.getContext('2d', { willReadFrequently: true }), x0 = c0 > 5 ? 560 : 330, w = c0 > 5 ? 160 : 620, y0 = c0 > 5 ? 330 : 90, h = c0 > 5 ? 190 : 610;
              const film = (S) => { const W = 1280 * S, H = 800 * S, F = []; cv.width = w * S; cv.height = h * S; g.renderer.setSize(W, H, false); g.post.resize(W, H); for (let i = 0; i < 7; i++) { window.__from([-0.25, 1.65, c0].map((v, k) => v + d0[k] * i), [-0.25, 1.45, -3.86].map((v, k) => v + d0[k] * i), 60); g.step(1 / 6000, 1); if (!i) g.step(1 / 6000, 1); x.drawImage(g.renderer.domElement, x0 * S, y0 * S, w * S, h * S, 0, 0, w * S, h * S); const q = x.getImageData(0, 0, w * S, h * S).data, s = new Float32Array(w * h); for (let a = 0; a < h * S; a++) for (let b = 0; b < w * S; b++) { const k = (a * w * S + b) * 4; s[Math.floor(a / S) * w + Math.floor(b / S)] += (0.3 * q[k] + 0.59 * q[k + 1] + 0.11 * q[k + 2]) / (S * S); } F.push(s); } return F; };
              const A = film(1), T = film(3); g.renderer.setSize(1280, 800, false); g.post.resize(1280, 800);
              let n = 0, sum = 0, big = 0; const heat = new Float32Array(w * h); for (let i = 1; i < A.length; i++) for (let k = 0; k < w * h; k++) { const e = Math.abs((A[i][k] - T[i][k]) - (A[i - 1][k] - T[i - 1][k])); n++; sum += e; if (e > 8) { big++; heat[k] += e; } }
              cv.width = w; cv.height = h; const im = x.createImageData(w, h); for (let k = 0; k < w * h; k++) { const l = T[6][k] * 0.5; im.data[k * 4] = Math.min(255, l + heat[k] * 4); im.data[k * 4 + 1] = im.data[k * 4 + 2] = heat[k] ? 0 : l; im.data[k * 4 + 3] = 255; } x.putImageData(im, 0, 0);
              return { shimmer: +(sum / n).toFixed(3), over8Ppm: Math.round(big / n * 1e6), pic: cv.toDataURL('image/png') };
            }, [c, d]);
            writeFileSync(path.join(OUT, `${ep}-e-${when}-${n}.png`), Buffer.from(r.off.pic.split(',')[1], 'base64')); delete r.off.pic;
          }
          writeFileSync(path.join(OUT, `${ep}-h-${when}-${n}-${way}.png`), Buffer.from(r.heat.split(',')[1], 'base64')); delete r.heat; // where it flickers, in red
          log('creep', ep, when, n, way, r);
          if (way === 'side') await take(`${ep}-c-${when}-${n}`);
        }
      }
      await people(0); await P.evaluate(() => window.__game.settings.set('antialias', '4'));
      await P.evaluate(() => { const g = window.__game; g.renderer.setSize(960, 600, false); g.post.resize(960, 600); });
    }
    if (SETS.includes('dusk')) {
      await P.evaluate(() => window.__stand(0, 9, 0, -1)); await clock(20.9);
      await take(`${ep}-d1-front`, [2.6, 2.2, 13.5], [-0.3, 1.9, 0], 52);
      await take(`${ep}-d2-far`, [6, 3, 34], [0, 2.4, 0], 40);
      await P.evaluate(() => window.__stand(0.1, 2.3, 0, -1)); await sleep(300);
      await take(`${ep}-d3-room`, [-0.25, 1.65, 3.5], [0.1, 1.25, -3], 70);
      await take(`${ep}-d4-counter`, [0.4, 1.6, -0.9], [0.9, 1.25, -3.9], 66);
      await P.evaluate(() => window.__stand(0, 9, 0, -1)); await clock(22.6);
      await take(`${ep}-n1-front`, [2.6, 2.2, 13.5], [-0.3, 1.9, 0], 52);
    }
    if (SETS.includes('parked')) { // where the truck stands of itself, against everything of the store's (its obstacles as boxes, the truck's outline as one)
      const r = await P.evaluate((n) => {
        const g = window.__game, T = g.truck, L = window.__L; T.hide(); T.gone = null; for (let i = 0; i < 90; i++) T.update(1 / 60);
        const old = T.spot(String(n)), auto = T.parkedAt; if (auto !== String(n)) T.park(n);
        if (!T.job) return { none: true };
        const e = T.mesh.matrix.elements, rx = [e[0], e[2]], fw = [e[8], e[10]], ox = e[12], oz = e[14], c = [[1, 2.63], [-1, 2.63], [-1, -2.72], [1, -2.72]].map(([u, v]) => [ox + rx[0] * u + fw[0] * v, oz + rx[1] * u + fw[1] * v]);
        const sat = (A, B) => { for (const P of [A, B]) for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], u = [q[1] - p[1], p[0] - q[0]], f = (k) => k[0] * u[0] + k[1] * u[1], a = A.map(f), b = B.map(f); if (Math.max(...a) <= Math.min(...b) || Math.min(...a) >= Math.max(...b)) return false; } return true; };
        const hit = [], seen = new Set();
        for (const t of g.tiles.tiles.values()) for (const o of t.obstacles || []) {
          if (seen.has(o) || Math.hypot(o.x - ox, o.z - oz) > 14) continue; seen.add(o);
          const hx = o.box ? o.hx : o.r || 0.1, hz = o.box ? o.hz : o.r || 0.1, ux = o.box ? o.ux : 1, uz = o.box ? o.uz : 0;
          const q = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => [o.x + ux * hx * a - uz * hz * b, o.z + uz * hx * a + ux * hz * b]);
          if (sat(c, q)) hit.push(['store', 'stair', 'wall', 'tree'].find((k) => o[k]) || (o.box ? 'box' : 'round'));
        }
        // and where its road begins, where it stood before
        const was = (() => { const S = old || T.spot(String(n)), k = S.path.pts, u = [k[1][0] - k[0][0], k[1][1] - k[0][1]], l = Math.hypot(...u) || 1; const x = k[0][0] + u[0] / l - L.centre.x, z = k[0][1] + u[1] / l - L.centre.z, A = L.axes.a, B = L.axes.b; return [+(x * A.x + z * A.z).toFixed(1), +(x * B.x + z * B.z).toFixed(1)]; })();
        const wet = c.filter(([x, z]) => g.world.shoreAt(x, z) < 0.3).length, dx = ox - L.centre.x, dz = oz - L.centre.z, A = L.axes.a, B = L.axes.b;
        let trunks = 0; for (const t of g.tiles.tiles.values()) if (t.collide && t.ox !== undefined) for (let i = 0, K = t.collide.trunks; i < K.length; i += 3) if (sat(c, [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => [K[i] + t.ox + a * 0.12, K[i + 1] + t.oz + b * 0.12]))) trunks++;
        const yard = g.truck.job.path; return { auto, was, at: [+(dx * A.x + dz * A.z).toFixed(1), +(dx * B.x + dz * B.z).toFixed(1)], hit, wet, trunks, s: +T.job.s.toFixed(1), len: Math.round(yard.len), gap: +(+T.gap).toFixed(2) };
      }, ep);
      if (r.none && !ROADS.has(String(ep))) log(`parked ${ep}: no road to it, so no truck`);
      else check(`${ep}: the truck stands clear of the store`, !r.none && !r.hit.length && !r.wet, r);
      if (!r.none) { const [a, c] = r.at, l = Math.hypot(a, c) || 1, d = Math.max(l + 9, 16); await take(`${ep}-t-parked`, [a + 7 * (c / l) + a / l * 6, 5.5, c - 7 * (a / l) + c / l * 6], [a * 0.7, 0.8, c * 0.7], 66); }
    }
    if (SETS.includes('door')) { // the store's people through a day, the clock sixty times as fast as they walk, he in the yard: who stands in the doorway, and how long
      const r = await P.evaluate(() => {
        const g = window.__game, N = g.npcs, L = window.__L, A = L.axes.a, B = L.axes.b, still = new Map(), worst = new Map(); window.__stand(5.5, 9, 0, -1);
        const ab = (f) => { const dx = f.x - L.centre.x, dz = f.z - L.centre.z; return [dx * A.x + dz * A.z, dx * B.x + dz * B.z]; };
        let seen = 0, steps = 0;
        window.__clock(7); N.update(0.05);
        for (let h = 7; h < 20; h += 0.5) {
          for (let i = 0; i < 600; i++) { // half an hour of the clock in 30 s of theirs
            g.day.hours = h + i / 1200; N.update(0.05); steps++;
            for (const v of N.rosters.get(L.ep) || []) if (!v.keeper) v.figs.forEach((f, k) => {
              const [a, b] = ab(f), id = `${v.key}#${k}`, was = still.get(id), moved = !was || Math.hypot(was.a - a, was.b - b) > 0.05;
              if (Math.abs(a + 0.25) < 0.8 && b > 2.6 && b < 5.6) { seen++; const t = moved ? 0 : was.t + 0.05; still.set(id, { a: moved ? a : was.a, b: moved ? b : was.b, t }); const w = worst.get(id); if (t > 0.5 && (!w || t > w.t)) worst.set(id, { t: +t.toFixed(1), h, at: [+a.toFixed(2), +b.toFixed(2)], act: f.act, slot: f.at, path: f.path ? f.path.length : 0, wait: +(f.waitT || 0).toFixed(1), held: !!f.held, extra: !!v.extra, sit: f.spec.pose }); }
              else still.delete(id);
            });
          }
        }
        return { seen, steps, worst: [...worst].sort((p, q) => q[1].t - p[1].t).slice(0, 6) };
      });
      const w = r.worst.length ? r.worst[0][1].t : 0; log('door', ep, r); check(`${ep}: nobody stands in the doorway`, w < 7, { longest: w });
    }
    if (SETS.includes('walk')) {
      await clock(10.5);
      let w = null; // (a visitor in the doorway holds him off it, as in play: he tries again when they have gone in)
      for (let k = 1; k < 5 && !(w && w.ok); k++) w = await P.evaluate((tries) => {
        const g = window.__game, p = g.player, L = window.__L, A = L.axes.a, B = L.axes.b, inS = () => { const dx = p.x - L.centre.x, dz = p.z - L.centre.z; return [dx * A.x + dz * A.z, dx * B.x + dz * B.z]; };
        const s = L.stairs, way = [[-0.25, 5.2], [-0.25, 3.2], [-0.15, 1.9], [-0.15, -1.3], [0.6, -1.75]], out = { tries, at: [], ok: true };
        g.advance(1 / 60, 120 * tries);
        const N = g.npcs; if (tries === 4) { out.peopleOff = true; N.holdOff = () => {}; } // the building alone
        window.__calm(); window.__stand(s.a, s.foot + 1.2, 0, -1, 10); window.__calm(); g.advance(1 / 60, 2); g.camera.fov = 60; g.camera.updateProjectionMatrix();
        for (const [a, c] of way) {
          let n = 0, d = 9;
          for (; n < 400; n++) { const [pa, pc] = inS(); d = Math.hypot(a - pa, c - pc); if (d < 0.3) break; const da = a - pa, dc = c - pc, dx = A.x * da + B.x * dc, dz = A.z * da + B.z * dc; g.chase.viewYaw = g.chase.forwardYaw = Math.atan2(-dz, dx); p.input.down.clear(); p.input.down.add('KeyW'); g.advance(1 / 60, 1); }
          out.at.push({ to: [a, c], frames: n, off: +d.toFixed(2) }); if (d >= 0.3) { out.ok = false; console.info(`held at ${inS().map((v) => v.toFixed(2))}, people near: ` + JSON.stringify(N.bodies.filter((b) => b.who).map((b) => { const q = b.group.getWorldPosition(new g.THREE.Vector3()), dx = q.x - L.centre.x, dz = q.z - L.centre.z; const f = b.who.person.figs[b.who.fig]; return [+(dx * A.x + dz * A.z).toFixed(2), +(dx * B.x + dz * B.z).toFixed(2), b.who.person.key, { act: f.act, at: f.at, path: f.path && f.path.length, wait: f.waitT, held: f.held, extra: b.who.person.extra, goal: !!f.goal, pose: f.spec.pose }]; }).filter(([a, c]) => Math.hypot(a - inS()[0], c - inS()[1]) < 1.5))); break; }
        }
        p.input.down.clear(); { const o = g.outfitter; out.paused = p.input.paused ? { open: o.open, shelf: !!o.shelfOpen, evac: !!o.evac, veil: !!(o.veil && o.veil.active), bunk: !!o.bunking, docking: !!o.docking, paper: g.hud.paper } : false; } out.mode = p.mode; out.inside = L.inside(p.x, p.z); out.floor = +(p.altitude - L.floorY).toFixed(3); out.pos = inS().map((v) => +v.toFixed(2));
        g.chase.focus = null; g.chase.setMode('first'); { const dx = A.x * 0.4 - B.x, dz = A.z * 0.4 - B.z; p.heading = Math.atan2(-dz, dx); } g.chase.snap(); g.advance(1 / 60, 2); g.chase.viewYaw = p.heading; g.chase.viewPitch = -0.45; g.advance(1 / 60, 20); window.__calm(); return out;
      }, k);
      await take(`${ep}-w1-at-counter`);
      await P.evaluate(() => { const g = window.__game; g.npcs.claimsE = false; }); await P.keyboard.press('e'); await P.evaluate(() => window.__game.step(1 / 60, 3));
      const open = await P.evaluate(() => ({ talk: !!(window.__game.dialogue && window.__game.dialogue.talking), paper: window.__game.hud.paper || null, hot: window.__game.outfitter.hot && window.__game.outfitter.hot.key, open: !!window.__game.outfitter.open, tab: window.__game.outfitter.tab }));
      check(`${ep}: walked in at the door to the counter, and E opens it`, w.ok && w.inside && open.open, { ...open, ...w });
      await P.evaluate(() => { delete window.__game.npcs.holdOff; }); await sleep(400); await P.screenshot({ path: path.join(OUT, `${ep}-w2-open.jpg`), type: 'jpeg', quality: 80 });
      await P.evaluate(() => { const g = window.__game; window.__calm(); g.player.input.once.clear(); g.player.input.down.clear(); g.player.input.paused = false; g.step(1 / 60, 3); window.__calm(); });
    }
  }
  if (SETS.includes('truck')) { // the truck set down on level ground before the last store, looked at from both ends
    await clock(10.5);
    const t = await P.evaluate(() => { const g = window.__game, T = g.outfitter.truck || g.truck, m = T.ensure(), L = window.__L, A = L.axes.a, B = L.axes.b, a = 6.5, c = 9; window.__stand(0, 12, 0, 1); const x = L.centre.x + A.x * a + B.x * c, z = L.centre.z + A.z * a + B.z * c, c2 = m.clone(); let y = -1e9; for (const [q, r] of [[0, 0], [1, 1.7], [-1, 1.7], [1, -1.7], [-1, -1.7]]) y = Math.max(y, g.tiles.groundAt(x + q, z + r)); c2.matrixAutoUpdate = true; c2.position.set(x, y, z); c2.rotation.y = Math.atan2(B.x, B.z) + 0.5; c2.visible = true; g.scene.add(c2); return { tris: m.geometry.attributes.position.count / 3, y: y - L.floorY }; });
    log('truck', t);
    await take('t1-truck-front', [4.2, t.y + 1.5, 14.6], [6.5, t.y + 0.95, 9], 48);
    await take('t2-truck-side', [2.0, t.y + 1.6, 12.2], [6.5, t.y + 0.95, 9], 48);
    await take('t3-truck-back', [6.2, t.y + 2.6, 3.2], [6.5, t.y + 0.9, 9], 48);
  }
  check('no page errors', errs === 0, { errs });
} catch (e) { log('FAILED', e.stack || String(e)); code = 1; await P.screenshot({ path: path.join(OUT, 'failed.jpg'), type: 'jpeg' }).catch(() => {}); }
writeFileSync(path.join(OUT, 'layout.json'), JSON.stringify(layouts));
await b.close(); process.exit(code);
