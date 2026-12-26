// The canoe, the people, the packs and the camp looked at close up, and how they move measured: one browser, the loop
// stopped and stepped by hand so every run takes the same frames.
//   node scripts/models-look.mjs --map small --set hull,fig,move,camp --out out-models
// Pictures: <set>-<name>.jpg. Numbers (move): the hands off the paddle, a planted foot's slide, the sharpest turn of a bone.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const APP = process.env.APP || 'http://localhost:5313';
const OUT = path.resolve(arg('out', 'out-models')), SETS = arg('set', 'hull').split(','), MAP = arg('map', 'small');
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
P.on('console', (m) => { if (m.type() === 'error') log('console', m.text().slice(0, 240)); });
const until = async (fn, a, ms = 200000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await P.evaluate(fn, a).catch(() => false)) return; await sleep(400); } throw new Error('timed out: ' + fn); };
const bad = (name, pass, more) => { log(pass ? 'PASS' : 'FAIL', name, more); if (!pass) code = 1; };
try {
  await P.goto(`${APP}/?map=${MAP}`, { timeout: 200000, waitUntil: 'domcontentloaded' });
  await until(() => !!(window.__game && window.__game.title && typeof window.__game.step === 'function'));
  await P.evaluate(async () => { const g = window.__game, ep = g.world.entryPoints.find((e) => e.ep === 30); g.title.setPick('sandbox'); await g.title.newSeason(ep, { confirm: false }); });
  await until(() => window.__game.title.state === 'game' && !window.__game.player.teleporting);
  await sleep(2500);
  const at = await P.evaluate(async () => {
    const g = window.__game, W = g.world; g.outfitter.arrival = null; if (g.outfitter.open) g.outfitter.hide();
    const M = window.__m = await import('/src/lookboard.js');
    const ep = W.entryPoints.find((e) => e.ep === 30);
    const s = W.campsites.slice().sort((a, b) => Math.hypot(a.x - ep.x, a.z - ep.z) - Math.hypot(b.x - ep.x, b.z - ep.z))[1];
    await g.player.teleport(s.x, s.z); g.outfitter.arrival = null; if (g.outfitter.open) g.outfitter.hide();
    let best = null; for (let r = 12; r < 120; r += 3) for (let a = 0; a < 6.28; a += 0.2) { const x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r, d = W.shoreAt(x, z); if (!best || d + r * 0.1 < best.v) best = { x, z, v: d + r * 0.1, d }; }
    window.__at = { site: s, water: best };
    return { site: s.name, best };
  });
  log('at', at); await sleep(6000);
  await P.evaluate(async () => {
    const g = window.__game, M = window.__m, T = g.THREE;
    window.requestAnimationFrame = () => 0; await new Promise((r) => setTimeout(r, 200));
    g.renderer.setPixelRatio(1); g.renderer.setSize(960, 600, false); g.post.resize(960, 600); g.camera.aspect = 1.6; g.camera.updateProjectionMatrix();
    g.day.setClock(2026, 190, 10.5); g.day.running = false; if (g.weather) { g.weather.set('clear'); g.weather._strikeIn = 1e9; } g.wind.override = 1.5; g.wind.speed = 1.5;
    const c = g.camp.nearestSite(window.__at.site.x, window.__at.site.z, 80, true), F = window.__fire = c && c.layout ? c.layout.fire : null;
    // where: 'water' | 'camp'; o: { canoe, hold, frames, view, first, pre }
    window.__pose = async (o) => {
      const p = g.player; p.input.down.clear(); g.chase.focus = null; p.seat = null; if (g.fishing.rodUp) g.fishing.stow(true);
      if (p.setMove) p.setMove('idle', 1, {});
      const W = window.__at.water;
      if (o.where === 'water') M.place(g, { mode: 'paddle', x: W.x, z: W.z, heading: o.heading ?? 0.6 });
      else M.place(g, { mode: 'walk', x: F.x + 2.4, z: F.z + 0.6, heading: o.heading ?? 0, canoe: o.canoe || [3.2, 0] });
      g.day.setClock(2026, 190, o.hour || 10.5);
      g.chase.setMode(o.first ? 'first' : 'third'); g.chase.snap();
      g.advance(1 / 60, o.settle || 40);
      if (o.pitch != null) g.chase.viewPitch = o.pitch;
      if (o.hold) { p.input.down.add(o.hold); if (o.run) p.input.down.add('ShiftLeft'); g.advance(1 / 60, o.frames || 60); }
      if (o.pre) await (0, eval)(`(${o.pre})`)(g);
    };
    window.__snap = (v) => {
      const p = g.player;
      if (v) {
        const a = p.heading + v.yaw, ah = v.ahead || 0, lat = v.lat || 0, f = p.forward, bx = p.x + f.x * ah - f.z * lat, bz = p.z + f.z * ah + f.x * lat, y0 = v.on === 'hull' ? p.altitude : p.altitude;
        g.chase.focus = { pos: new T.Vector3(bx + Math.cos(a) * v.dist, y0 + v.height, bz - Math.sin(a) * v.dist), look: new T.Vector3(bx, y0 + (v.look ?? 0.4), bz) }; g.chase.first = true;
        g.camera.fov = v.fov || 45; g.camera.updateProjectionMatrix();
      }
      g.step(1 / 60, 1); const u = g.renderer.domElement.toDataURL('image/jpeg', 0.88); g.chase.focus = null; return u;
    };
  });
  const take = async (name, pose, view) => {
    if (pose) await P.evaluate((o) => window.__pose(o), pose);
    const u = await P.evaluate((v) => window.__snap(v), view || null);
    writeFileSync(path.join(OUT, `${name}.jpg`), Buffer.from(u.split(',')[1], 'base64')); log('shot', name);
  };
  await take('00-warm', { where: 'water', settle: 200 }); await sleep(3000); // (the background bakes)
  if (SETS.includes('hull')) {
    await take('hull-1-chase', { where: 'water', hold: 'KeyW', frames: 70 });
    await take('hull-2-side', { where: 'water' }, { yaw: 1.57, dist: 6, height: 0.9, look: 0.3, fov: 50 });
    await take('hull-3-quarter', null, { yaw: 0.7, dist: 4.6, height: 1.7, look: 0.1, fov: 55 });
    await take('hull-4-top', null, { yaw: 3.0, dist: 1.2, height: 5.2, look: 0, fov: 55 });
    await take('hull-5-first', { where: 'water', first: true, pitch: -0.45, hold: 'KeyW', frames: 40 });
    await take('hull-6-ashore', { where: 'camp', canoe: [2.6, 0] }, { yaw: 2.4, dist: 4.4, height: 1.9, lat: 2.0, look: 0.1, fov: 55 });
    await take('hull-7-carry', { where: 'camp', canoe: 'carry' }, { yaw: 1.2, dist: 5, height: 1.4, look: 1.2, fov: 55 });
    await take('hull-8-over', { where: 'water', pre: '(g) => { g.player.capsize(); g.advance(1/60, 60); }' }, { yaw: 1.2, dist: 5.4, height: 1.8, look: 0, fov: 50 });
  }
  if (SETS.includes('first')) { // through a whole stroke cycle in first person: nothing of the body may stand in the view
    await P.evaluate((o) => window.__pose(o), { where: 'water', first: true, pitch: -0.45, hold: 'KeyW', frames: 10 });
    for (let i = 0; i < 9; i++) {
      log('eye', await P.evaluate(() => { const g = window.__game, T = g.THREE, c = g.canoe, f = c.figure, w = (n) => f.bones[n].getWorldPosition(new T.Vector3()); g.advance(1 / 60, 23); const h = w('head'), n = w('neck'), cam = g.camera.position; const r = (v) => +v.toFixed(3); return { neckScale: f.bones.neck.scale.x, camHead: r(cam.distanceTo(h)), camNeck: r(cam.distanceTo(n)), up: r(cam.y - h.y), mode: c.state.mode, focus: !!g.chase.focus }; }));
      await take(`first-${i}`, null);
    }
  }
  if (SETS.includes('fig')) {
    await take('fig-1-front', { where: 'camp', settle: 90 }, { yaw: 0.35, dist: 2.6, height: 1.5, look: 0.95, fov: 45 });
    await take('fig-2-back', null, { yaw: 2.8, dist: 2.6, height: 1.6, look: 0.95, fov: 45 });
    await take('fig-3-face', null, { yaw: 0.5, dist: 1.1, height: 1.62, look: 1.55, fov: 38 });
    await take('fig-4-hands', { where: 'water' }, { yaw: 0.5, dist: 1.9, height: 1.2, ahead: -1.5, look: 0.5, fov: 45 });
    await take('fig-5-behind', { where: 'water', hold: 'KeyW', frames: 64 }, { yaw: 3.14, dist: 3.6, height: 1.5, ahead: -1.6, look: 0.6, fov: 45 });
  }
  if (SETS.includes('move')) {
    const view = { yaw: 1.2, dist: 3.4, height: 1.2, ahead: -1.0, look: 0.45, fov: 48 };
    await take('move-p0', { where: 'water', hold: 'KeyW', frames: 90 }, view);
    for (let i = 1; i < 8; i++) { await P.evaluate(() => window.__game.advance(1 / 60, 9)); await take(`move-p${i}`, null, view); }
    const foot = { yaw: 1.45, dist: 3.6, height: 1.1, look: 0.95, fov: 45 };
    for (const [n, o] of [['w', {}], ['r', { run: true }], ['c', { canoe: 'carry' }]]) {
      await take(`move-${n}0`, { where: 'camp', hold: 'KeyW', frames: 50, heading: 1.2, ...o }, foot);
      for (let i = 1; i < 4; i++) { await P.evaluate(() => window.__game.advance(1 / 60, 7)); await take(`move-${n}${i}`, null, foot); }
    }
    // the numbers: a minute of paddling with turns, side changes, a stop; then walking, running, carrying
    const num = await P.evaluate(async () => {
      const g = window.__game, T = g.THREE, fig = g.canoe.figure, bones = fig.bones, names = Object.keys(bones), D = g.canoe, out = {};
      const { FIST, PALM } = await import('/src/figure.js');
      const v = new T.Vector3(), o = new T.Vector3(), d = new T.Vector3(), q0 = {}, q = new T.Quaternion();
      const run = (label, n, key, each) => {
        const r = out[label] = { hand: 0, short: 0, turn: 0, bone: '', slide: 0, frames: 0 }; let prev = null, feet = {};
        for (let i = 0; i < n; i++) {
          if (key) key(i); g.advance(1 / 60, 1); D.rig.updateMatrixWorld(true); r.frames++;
          for (const k of names) { bones[k].getWorldQuaternion(q); if (prev) { const a = q.angleTo(q0[k]) * 57.3; if (a > 25) (r.ev || (r.ev = [])).push(`${k}@${i}:${a | 0}`); if (a > r.turn) { r.turn = a; r.bone = `${k}@${i}`; } } (q0[k] || (q0[k] = new T.Quaternion())).copy(q); } prev = true;
          if (each === 'paddle') for (const s of ['L', 'R']) {
            // the fist's middle against the shaft's line, from the wrist along the hand
            r.short = Math.max(r.short, fig.poser.short[s]);
            bones['hand' + s].getWorldPosition(v); D.paddle.getWorldPosition(o); d.set(0, -1, 0).applyQuaternion(D.paddle.getWorldQuaternion(new T.Quaternion()));
            const t = v.clone().sub(o).dot(d), off = v.sub(o).addScaledVector(d, -t).length(); const h = off - Math.hypot(FIST, PALM); if (h > 0.03) (r.off || (r.off = [])).push(`${s}@${i}:${h.toFixed(2)}`); r.hand = Math.max(r.hand, h);
          } else for (const s of ['L', 'R']) {
            const f = D.loco.feet[s]; if (D.loco.air) { feet[s] = null; continue; } bones['foot' + s].getWorldPosition(v);
            if (!f.swing && feet[s]) { const slid = Math.hypot(v.x - feet[s].x, v.z - feet[s].z); if (slid > 0.02) (r.sl || (r.sl = [])).push(`${s}@${i}:${slid.toFixed(2)}${D.loco.air ? 'air' : ''}`); if (slid > r.slide) { r.slide = slid; r.at = i; } }
            feet[s] = f.swing ? null : v.clone();
          }
        }
        for (const k of ['hand', 'short', 'turn', 'slide']) r[k] = +r[k].toFixed(3);
      };
      const down = g.player.input.down, only = (...k) => { down.clear(); for (const x of k) down.add(x); };
      await window.__pose({ where: 'water' });
      run('paddle', 900, (i) => only(...(i < 300 ? ['KeyW'] : i < 420 ? ['KeyW', 'KeyA'] : i < 540 ? ['KeyW', 'KeyD'] : i < 640 ? ['KeyA'] : i < 760 ? ['KeyS'] : [])), 'paddle');
      await window.__pose({ where: 'camp', heading: 1.2 }); run('walk', 140, () => only('KeyW')); run('walk, over the rocks', 60, () => only('KeyW'));
      await window.__pose({ where: 'camp', heading: 1.2 }); run('jog', 64, () => only('KeyW', 'ShiftLeft')); run('jog, over the rocks', 76, () => only('KeyW', 'ShiftLeft'));
      await window.__pose({ where: 'camp', heading: 1.2, canoe: 'carry' }); run('carry', 200, () => only('KeyW'));
      down.clear(); return out;
    });
    for (const [k, r] of Object.entries(num)) { for (const e of ['ev', 'off', 'sl']) if (r[e]) { log(k, e, r[e].length, r[e].slice(0, 40).join(' ')); delete r[e]; } } for (const [k, r] of Object.entries(num)) { if (/rocks/.test(k)) log(k, r); else bad(`moves ${k}`, r.hand < 0.055 && r.short < 0.05 && r.turn < 45 && r.slide < 0.03, r); } // (the hands pass 4 cm off the shaft as they change over)
  }
  if (SETS.includes('sit')) {
    await take('sit-1-side', { where: 'camp', pre: '(g) => { const p = g.player; for (let i = 0; i < 60; i++) { g.advance(1/60, 1); } p.sitAt && p.sitAt({ x: p.x, z: p.z, top: p.altitude + 0.42, heading: p.heading }); g.advance(1/60, 50); }' }, { yaw: 1.3, dist: 2.6, height: 1.1, look: 0.6, fov: 45 });
  }
  if (SETS.includes('camp') && await P.evaluate(() => !!window.__fire)) {
    const L = await P.evaluate(async () => {
      const g = window.__game, c = g.camp, p = g.player, out = {};
      await window.__pose({ where: 'camp', settle: 60 });
      out.fire = window.__fire; out.keys = Object.keys(c).filter((k) => /tent|tarp|camp|chair/i.test(k)); return out;
    });
    log('camp', L);
    await P.evaluate(async () => { // a tent, a dome, the packs and the loose gear stood by the ring as they are built
      const g = window.__game, T = g.THREE, p = g.player, R = await import('/src/props.js'), H = await import('/src/hull.js'), I = await import('/src/item-models.js'), F = window.__fire;
      const put = (o, dx, dz, yaw = 0, up = 0) => { const x = F.x + dx, z = F.z + dz; o.position.set(x, g.tiles.groundAt ? g.tiles.groundAt(x, z) + up : p.altitude + up, z); o.rotation.y = yaw; o.castShadow = o.receiveShadow = true; g.scene.add(o); return o; };
      { const T2 = await import('/src/tent.js'), t = new T2.TentStages(g.scene, 'aframe', 0xe0a233), gr = (x, z) => g.tiles.groundAt(x, z); t.place(R.tentPose(gr, F.x - 4.6, F.z + 1.4, 0.93, 0.36, R.AFRAME_SIZE).matrix); t.set(4); } put(R.buildTentMesh(0x5c7a55), -4.4, -2.6, 1.6);
      const solid = g.canoe.hull && g.canoe.hull.material ? g.canoe.hull.material : g.canoe.figure.mesh.material;
      ['gear', 'food'].forEach((k, i) => { const m = put(new T.Mesh(H.buildPackGeometry(k), solid), -1.6 - i * 0.7, 2.2, 0.8, 0.02); m.rotation.set(0, 0.8, 0); });
['chair', 'aframe', 'tarp', 'sleepbag', 'pot'].forEach((id, i) => { const m = I.modelFor(id, null, { open: true }); if (m) put(m, -3.2 + i * 0.6, 3.3, 0.5, 0.01); });
['barrel60', 'barrel30', 'bucket'].forEach((k, i) => { const geo = g.invView.geo(k); geo.computeBoundingBox(); put(new T.Mesh(geo, g.invView.mat), -0.7 + i * 0.55, 2.2, 0.4, -geo.boundingBox.min.y); });
      await window.__pose({ where: 'camp', settle: 60 }); await new Promise((r) => setTimeout(r, 2500));
    });
    await take('camp-1-site', null, { yaw: -0.5, dist: 7, height: 2.6, ahead: -4, look: 0.3, fov: 55 });
    await take('camp-3-tent', null, { yaw: 0.4, dist: 4.2, height: 1.7, ahead: -6.4, lat: 1.6, look: 0.4, fov: 50 });
    await take('camp-4-packs', null, { yaw: -1.2, dist: 2.6, height: 1.2, ahead: -4.2, lat: 1.9, look: 0.2, fov: 50 });
    await take('camp-2-ring', null, { yaw: 0.6, dist: 2.2, height: 1.4, ahead: -2.4, lat: 0.6, look: 0.1, fov: 50 });
  }
  if (SETS.includes('folk')) { // a friend's canoe and people ashore, as actors.js draws anybody
    log('folk', await P.evaluate(async () => {
      await window.__pose({ where: 'water' }); const g = window.__game, p = g.player, A = g.actors, C = await import('/src/coop.js'), F = p.forward, out = [];
      for (let i = 0; i < 2; i++) {
        const who = A.person({ key: `look${i}`, look: C.lookOf({ s: i ? 1 : 0, k: 5 + i * 3 }), name: 'Pat' }), b = A.boat({ key: `lookb${i}`, hull: ['red', 'green'][i], crew: [who], packs: 1 }); window.__folk = (window.__folk || []).concat([b]);
        out.push(Object.getOwnPropertyNames(Object.getPrototypeOf(b)).join(' '));
      }
      return out;
    }));
  }
  bad('no page errors', errs === 0, { errs });
} catch (e) { log('FAILED', e.stack || String(e)); code = 1; await P.screenshot({ path: path.join(OUT, 'failed.jpg'), type: 'jpeg' }).catch(() => {}); }
await b.close(); process.exit(code);
