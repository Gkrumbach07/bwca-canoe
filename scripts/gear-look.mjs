// The items looked at close up, each use of them: a sheet of every model, piles on the ground, in the hand (seen from
// beside and through your own eyes), on the grate, on the stringer, the containers, the fish's portraits; and the numbers: triangles,
// the time a model takes to make, draws and frame time, and a film with the camera still, then sliding (flicker).
//   node scripts/gear-look.mjs --map small --set sheet,pile,hand,fire,film --out out-gear
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const APP = process.env.APP || 'http://localhost:5321';
const OUT = path.resolve(arg('out', 'out-gear')), SETS = arg('set', 'sheet,pile,hand,fire,film').split(','), MAP = arg('map', 'small');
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
const save = (name, u) => { writeFileSync(path.join(OUT, `${name}.jpg`), Buffer.from(u.split(',')[1], 'base64')); };
try {
  await P.goto(`${APP}/?map=${MAP}`, { timeout: 200000, waitUntil: 'domcontentloaded' });
  await until(() => !!(window.__game && window.__game.title && typeof window.__game.step === 'function'));
  await P.evaluate(async () => { const g = window.__game, ep = g.world.entryPoints.find((e) => e.ep === 30); g.title.setPick('sandbox'); await g.title.newSeason(ep, { confirm: false }); });
  await until(() => window.__game.title.state === 'game' && !window.__game.player.teleporting);
  await sleep(2000);
  await P.evaluate(async () => {
    const g = window.__game, W = g.world; g.settings.set('quality', 'high'); g.outfitter.arrival = null; if (g.outfitter.open) g.outfitter.hide(); // (Auto would pick a quality by the machine's load)
    window.__m = await import('/src/lookboard.js'); window.__items = await import('/src/items.js');
    const ep = W.entryPoints.find((e) => e.ep === 30), s = W.campsites.slice().sort((a, b) => Math.hypot(a.x - ep.x, a.z - ep.z) - Math.hypot(b.x - ep.x, b.z - ep.z))[1];
    await g.player.teleport(s.x, s.z); g.outfitter.arrival = null; if (g.outfitter.open) g.outfitter.hide(); window.__site = s;
  });
  await sleep(6000);
  const n = await P.evaluate(async () => {
    const g = window.__game, T = g.THREE, inv = g.inventory, p = g.player;
    window.requestAnimationFrame = () => 0; await new Promise((r) => setTimeout(r, 200));
    g.renderer.setPixelRatio(1); g.renderer.setSize(1200, 750, false); g.post.resize(1200, 750); g.camera.aspect = 1.6; g.camera.updateProjectionMatrix();
    g.day.setClock(2026, 190, 10.5); g.day.running = false; if (g.weather) { g.weather.set('clear'); g.weather._strikeIn = 1e9; } g.wind.override = 0.5; g.wind.speed = 0.5;
    const c = g.camp.nearestSite(window.__site.x, window.__site.z, 80, true), F = window.__fire = c.layout.fire;
    // the flattest open place by the ring
    let best = null; for (let r = 2.5; r < 9; r += 0.5) for (let a = 0; a < 6.28; a += 0.3) { const x = F.x + Math.cos(a) * r, z = F.z + Math.sin(a) * r, h = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([i, j]) => p.groundAt(x + i, z + j)), v = Math.max(...h) - Math.min(...h) + r * 0.01; if (!best || v < best.v) best = { x, z, v }; }
    window.__spot = best;
    window.__snap = (v) => {
      const at = v.at || best, y = v.y0 ?? p.groundAt(at.x, at.z);
      g.chase.focus = { pos: new T.Vector3(at.x + Math.cos(v.yaw) * v.dist, y + v.height, at.z - Math.sin(v.yaw) * v.dist), look: new T.Vector3(at.x, y + (v.look ?? 0.1), at.z) }; g.chase.first = true;
      g.camera.fov = v.fov || 40; g.camera.updateProjectionMatrix(); g.step(1 / 60, 1);
    };
    window.__url = () => g.renderer.domElement.toDataURL('image/jpeg', 0.9);
    window.__clearHands = () => { for (const k of [...inv.containers]) if (k.where === 'hands') { if (/inhand|woodarms|stringer/.test(k.item)) inv.containers.splice(inv.containers.indexOf(k), 1); else { k.where = 'canoe'; k.hand = null; } } for (const l of inv.long) if (l.where === 'hands') { l.where = 'canoe'; l.hand = null; } };
    // every model once: the first item that has it
    const I = g.itemModels, seen = new Map(), ids = inv.ids ? Object.keys(window.__items.ITEMS) : []; let tris = 0, ms = 0; const list = [];
    for (const id of ids) { const t = performance.now(), m = I.modelGeometry(id, null, { open: false }), d = performance.now() - t; if (!m || seen.has(m.geo)) continue; seen.set(m.geo, id); const n = m.geo.attributes.position.count / 3; tris += n; ms += d; list.push([id, m.key, n, +d.toFixed(1), m.size.map((s) => +(s * m.scale).toFixed(3)), m.geo]); }
    window.__list = list; const s = list.slice().sort((a, b) => b[2] - a[2]);
    let nan = 0; for (const q of list) for (const k of ['position', 'normal', 'color', 'aPropUv']) for (const v of q[5].attributes[k].array) if (!Number.isFinite(v)) { nan++; break; }
    return { models: list.length, tris, ms: +ms.toFixed(0), nan, big: s.slice(0, 14).map((q) => q.slice(0, 4).join(' ')), slow: list.slice().sort((a, b) => b[3] - a[3]).slice(0, 6).map((q) => q.slice(0, 4).join(' ')), sizes: list.map((q) => `${q[0]}[${q[1]}]${q[4].map((v) => Math.round(v * 100)).join('x')}`).join(' ') };
  });
  log('numbers', n); bad('every model has numbers', n.nan === 0 && n.models > 60, { nan: n.nan, models: n.models });
  await P.evaluate(() => { window.__m.place(window.__game, { mode: 'walk', x: window.__spot.x + 3, z: window.__spot.z, heading: 0, canoe: [3.2, 0] }); window.__game.advance(1 / 60, 40); }); await sleep(2500);
  if (SETS.includes('sheet')) {
    const pages = await P.evaluate(() => { // a floor over the trees, the models on it in rows, each as large as its place
      const g = window.__game, T = g.THREE, S = window.__spot, y = window.__sheetY = g.player.groundAt(S.x, S.z) + 40;
      const floor = new T.Mesh(new T.BoxGeometry(14, 0.1, 14), new T.MeshStandardMaterial({ color: 0x9a8f78, roughness: 1 })); floor.position.set(S.x, y - 0.05, S.z); floor.receiveShadow = true; g.scene.add(floor); window.__floor = floor;
      return Math.ceil(window.__list.length / 20);
    });
    for (let i = 0; i < pages; i++) {
      const r = await P.evaluate(async (i) => {
        const g = window.__game, T = g.THREE, I = g.itemModels, S = window.__spot, y = window.__sheetY; (window.__on || []).forEach((m) => m.removeFromParent()); window.__on = [];
        const page = window.__list.slice(i * 20, i * 20 + 20);
        page.forEach(([id], k) => { const m = I.modelFor(id, null, { open: true }), q = I.modelGeometry(id, null, { open: true }); if (!m) return; const L = Math.max(...q.size); m.scale.setScalar(0.4 / L); m.position.set(S.x + ((k % 5) - 2) * 0.52, y, S.z + (Math.floor(k / 5) - 1.5) * 0.5); m.rotation.y = 0.35; g.scene.add(m); window.__on.push(m); });
        window.__snap({ yaw: -Math.PI / 2, dist: 1.75, height: 2.35, look: 0, y0: y, fov: 42 }); await new Promise((r) => setTimeout(r, 700)); window.__snap({ yaw: -Math.PI / 2, dist: 1.75, height: 2.35, look: 0, y0: y, fov: 42 });
        return { u: window.__url(), ids: page.map((q) => q[0]).join(' ') };
      }, i);
      save(`sheet-${i}`, r.u); log(`sheet ${i}`, r.ids);
    }
    save('sheet-c', await P.evaluate(() => { // the containers
      const g = window.__game, T = g.THREE, S = window.__spot, y = window.__sheetY, v = g.invView; window.__on.forEach((m) => m.removeFromParent()); window.__on = [];
      ['barrel60', 'barrel30', 'bucket', 'tacklebox', 'mapcase', 'packdry', 'gear', 'food', ...['pot', 'potsmall', 'potbig', 'junespot', 'tradekettle'].map((k) => v.meshKey(k)).filter(Boolean)].forEach((k, i) => { const o = new T.Mesh(v.geo(k), v.mat); o.geometry.computeBoundingBox(); const bb = o.geometry.boundingBox; o.castShadow = o.receiveShadow = true; o.position.set(S.x + ((i % 6) - 2.5) * 0.62, y - bb.min.y, S.z + (Math.floor(i / 6) - 0.6) * 0.75); o.rotation.y = -0.9; g.scene.add(o); window.__on.push(o); });
      window.__snap({ yaw: -Math.PI / 2, dist: 2.6, height: 1.7, look: 0.15, y0: y, fov: 45 }); window.__snap({ yaw: -Math.PI / 2, dist: 2.6, height: 1.7, look: 0.15, y0: y, fov: 45 }); const u = window.__url();
      window.__on.forEach((m) => m.removeFromParent()); window.__floor.removeFromParent(); return u;
    }));
    save('portraits', await P.evaluate(async () => {
      const F = await import('/src/fish-portrait.js'), c = document.createElement('canvas'); c.width = 900; c.height = 420; const x = c.getContext('2d'); x.fillStyle = '#e8dcc0'; x.fillRect(0, 0, 900, 420); let i = 0;
      for (const sp of ['walleye', 'pike', 'smallmouth', 'laketrout', 'crappie', 'perch']) { const im = new Image(); im.src = F.fishPicture(sp); await im.decode(); x.drawImage(im, (i % 3) * 300, Math.floor(i / 3) * 210, 290, (290 * im.height) / im.width); i++; } return c.toDataURL('image/jpeg', 0.9);
    }));
  }
  if (SETS.includes('pile')) {
    const r = await P.evaluate(() => {
      const g = window.__game, inv = g.inventory, S = window.__spot, out = [];
      const piles = [['meal:breakfast', 'meal:supper', 'meal:chili', 'snack:trailmix', 'snack:chocolate', 'snack:sausage', 'snack:tortilla', 'coffee'], ['sleepingbag', 'aframe', 'pad', 'clothes'], ['saw', 'axe', 'knife', 'stove', 'fuel', 'bottle', 'headlamp', 'camera', 'tablets'], ['tarp', 'rainjacket', 'toque', 'net', 'lure:jig', 'lure:daredevle', 'leeches', 'guidemap'], ['chair'], ['fish:walleye', 'fish:perch', 'fillet:walleye', 'blueberries', 'chanterelles'], ['pfd', 'stick:sharp', 'bow:recurve', 'arrow', 'cord', 'hide', 'feather', 'stone'], ['hammock', 'nightline', 'cards', 'harmonica', 'litter', 'stick:bannock'], ['game:hare', 'game:duck', 'game:squirrel', 'game:turtle', 'wood:branch']];
      window.__piles = piles.map((ids, i) => { const x = S.x + ((i % 3) - 1) * 1.15, z = S.z + (Math.floor(i / 3) - 1) * 1.1, c = inv.addContainer('pile', 'ground', { x, z, y: g.player.groundAt(x, z), heading: -Math.PI / 2 }, { quiet: true }); for (const id of ids) if (!inv.put(c.id, id, { qty: 1, quiet: true })) out.push(id); return c.id; });
      inv.emit('containers'); g.advance(1 / 60, 10); return out;
    });
    log('would not go in a pile', r);
    const shot = async (name, v) => { const u = await P.evaluate(async (v) => { window.__snap(v); await new Promise((r) => setTimeout(r, 500)); window.__snap(v); const c = window.__game.renderer.info.render; return { u: window.__url(), calls: c.calls, tris: c.triangles }; }, v); save(name, u.u); log(name, { calls: u.calls, tris: u.tris }); };
    await shot('pile-1', { yaw: -1.2, dist: 2.9, height: 1.9, fov: 42 }); await shot('pile-2', { yaw: -2.2, dist: 2.0, height: 1.2, fov: 42 });
    await shot('pile-3', { yaw: -1.57, dist: 1.5, height: 1.0, fov: 42 }); await shot('pile-4', { yaw: 1.3, dist: 6, height: 1.6, fov: 42 });
  }
  if (SETS.includes('film')) { // the camera still, then sliding a hair a frame: how much the picture changes between frames, and the worst pixels
    const f = await P.evaluate(async () => {
      const g = window.__game, cv = document.createElement('canvas'); cv.width = 1200; cv.height = 750; const x = cv.getContext('2d', { willReadFrequently: true }), out = {};
      const grab = () => { x.drawImage(g.renderer.domElement, 0, 0); return x.getImageData(300, 190, 600, 400).data; };
      for (const [name, d, dist] of [['still', 0, 2.6], ['slide', 0.0006, 2.6], ['far', 0.0006, 7]]) {
        let prev = null, prev2 = null, sum = 0, big = 0, n = 0, osc = 0; const hot = new Uint16Array(600 * 400);
        for (let i = 0; i < 24; i++) { window.__snap({ yaw: -1.3 + i * d, dist, height: dist * 0.6, fov: 42 }); const a = grab(); if (prev) { let s = 0, k = 0, o = 0; for (let j = 0; j < a.length; j += 4) { const v = Math.abs(a[j + 1] - prev[j + 1]); s += v; if (v > 40) k++; if (prev2) { const u = a[j + 1] - prev[j + 1], w = prev[j + 1] - prev2[j + 1]; if (u * w < 0 && Math.min(Math.abs(u), Math.abs(w)) > 24) { o++; hot[j / 4]++; } } } sum += s / (a.length / 4); big += k; osc += o; n++; } prev2 = prev; prev = a; }
        out[name] = { mean: +(sum / n).toFixed(3), jumps: Math.round(big / n), backAndForth: Math.round(osc / n) };
        if (name === 'slide') { const im = x.getImageData(300, 190, 600, 400); for (let j = 0; j < hot.length; j++) { const v = hot[j]; for (let c = 0; c < 3; c++) im.data[j * 4 + c] = v ? (c ? 0 : 255) : im.data[j * 4 + c] * 0.5; } const q = document.createElement('canvas'); q.width = 600; q.height = 400; q.getContext('2d').putImageData(im, 0, 0); out.hot = q.toDataURL('image/jpeg', 0.92); }
      }
      const gl = g.renderer.getContext(), px = new Uint8Array(4), t = []; for (let i = 0; i < 90; i++) { const a = performance.now(); g.step(1 / 60, 1); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); t.push(performance.now() - a); } t.sort((a, b) => a - b);
      return { ...out, frame: { median: +t[45].toFixed(2), p90: +t[81].toFixed(2) }, programs: g.renderer.info.programs.length };
    });
    save('film-hot', f.hot); delete f.hot; log('film', f); bad('a still camera is still', f.still.jumps < 60, f.still);
  }
  if (SETS.includes('hand')) {
    const pairs = [['hatchet', 'saw'], ['knife', 'net'], ['fish:walleye', 'fish:pike'], ['axehead', 'headlamp2'], ['hot:supper', 'strawberries'], ['aframe', 'sleepingbag'], ['snack:trailmix', 'coffee'], ['lure:jig', 'tablets'], ['pot', 'potsmall'], ['tacklebox', 'bucket?leechbucket'],
      ['rod', 'ash'], ['rodpro', 'bentshaft'], ['pilotcase', 'pfd'], ['bow:recurve', 'arrow'], ['stick:sharp', 'game:hare'], ['wood:log', 'wood:branch'], ['stick:dough', 'stone'], ['lure:mepps', 'lure:rapala'], ['game:duck', 'litter'], ['hammock', 'cards'], ['cord', 'harmonica']].slice(+arg('from', 0));
    for (const [i, pr] of pairs.entries()) {
      const r = await P.evaluate(async (pr) => {
        const g = window.__game, p = g.player, inv = g.inventory, got = []; window.__clearHands(); window.__m.place(g, { mode: 'walk', x: window.__spot.x + 3, z: window.__spot.z, heading: 0.4, canoe: [3.2, 0] });
        pr.forEach((q, h) => { const id = q.split('?')[0], d = window.__items.itemDef(id); if (!d) return got.push(`${q}: no item`); if (d.kind === 'long') { inv.addLong(id, 'hands', null, { hand: h }); got.push(id); } else if (d.container || d.kind === 'container') { const c = inv.addContainer(id, 'hands', null, { quiet: true, hand: h }); got.push(c ? id : `${id}: no`); } else { const k = inv.toHandNew(id, { hand: h, data: d.kind === 'fish' ? { length: 48 } : null }); got.push(k.ok ? id : `${id}: ${k.why}`); } });
        g.chase.setMode('third'); g.chase.snap(); g.advance(1 / 60, 30);
        const at = { x: p.x, z: p.z }; window.__snap({ at, yaw: p.heading + 0.5, dist: 2.1, height: 1.25, look: 0.75, fov: 42, y0: p.altitude }); await new Promise((r) => setTimeout(r, 300)); window.__snap({ at, yaw: p.heading + 0.5, dist: 2.1, height: 1.25, look: 0.75, fov: 42, y0: p.altitude }); const a = window.__url();
        g.chase.focus = null; g.chase.setMode('first'); g.chase.snap(); g.advance(1 / 60, 20); g.chase.viewPitch = -0.95; g.advance(1 / 60, 12); g.step(1 / 60, 1); const e = window.__url(); g.chase.setMode('third'); return { a, e, got };
      }, pr);
      save(`hand-${i}-out`, r.a); save(`hand-${i}-eyes`, r.e); log(`hand ${i}`, r.got);
    }
  }
  if (SETS.includes('fire')) {
    const r = await P.evaluate(async () => {
      const g = window.__game, inv = g.inventory, F = window.__fire, p = g.player, out = []; window.__clearHands(); window.__m.place(g, { mode: 'walk', x: F.x + 2, z: F.z, heading: Math.PI, canoe: [3.2, 0] }); g.advance(1 / 60, 90);
      let gr = inv.containers.find((c) => c.item === 'grate' && c.at && Math.hypot(c.at.x - F.x, c.at.z - F.z) < 1); out.push(gr ? 'a grate' : 'no grate');
      if (gr) { for (const id of ['pot', 'potsmall']) { const k = inv.nestNew(gr, id); out.push(k ? id : `${id}: no`); } for (const id of ['hot:pancakes', 'fillet:walleye']) out.push(inv.put(gr.id, id, { quiet: true }) ? id : `${id}: no`); }
      const s = inv.addContainer('stringer', 'hands', null, { quiet: true, hand: 0 }); for (const [id, l] of [['fish:walleye', 46], ['fish:smallmouth', 36], ['fish:perch', 24]]) inv.put(s.id, id, { data: { length: l }, quiet: true });
      inv.emit('containers'); g.advance(1 / 60, 30);
      const a = { at: { x: F.x, z: F.z }, y0: F.y, yaw: 0.6, dist: 1.5, height: 1.0, look: 0.35, fov: 42 }; window.__snap(a); await new Promise((r) => setTimeout(r, 400)); window.__snap(a); const u = window.__url();
      const q = { at: { x: p.x, z: p.z }, y0: p.altitude, yaw: p.heading - 0.6, dist: 1.9, height: 1.1, look: 0.7, fov: 42 }; window.__snap(q); window.__snap(q); return { u, v: window.__url(), out };
    });
    save('fire', r.u); save('stringer', r.v); log('fire', r.out);
  }
  if (SETS.includes('camp')) { // the tarp on two poles, a woodpile and loose wood under it
    const r = await P.evaluate(async () => {
      const g = window.__game, inv = g.inventory, ch = g.chores, S = window.__spot, t = ch.tarp, G = (x, z) => g.player.groundAt(x, z); window.__clearHands(); for (const id of window.__piles || []) { const i = inv.containers.findIndex((c) => c.id === id); if (i >= 0) inv.containers.splice(i, 1); }
      const rig = t.makeRig('poles', { x: S.x - 2.3, z: S.z, t: 'poles' }, { x: S.x + 2.3, z: S.z, t: 'poles' }, 2.3, 1.5, 2); Object.assign(rig, { id: 'look', placed: true, stage: 3 }); t.rigs.push(rig);
      const c = inv.addContainer('pile', 'ground', { x: S.x + 0.7, z: S.z + 0.2, y: G(S.x + 0.7, S.z + 0.2), heading: 0.4 }, { quiet: true }); if (c) for (let i = 0; i < 12; i++) inv.put(c.id, 'wood:log', { qty: 1, quiet: true }); inv.emit('containers');
      ch.pieceGeos.forEach((q, i) => { const m = new g.THREE.Mesh(q, ch.mat), x = S.x - 1.4 + (i % 3) * 0.5, z = S.z - 0.9 + Math.floor(i / 3) * 0.55; m.position.set(x, G(x, z), z); m.rotation.y = 0.2 * i; m.castShadow = m.receiveShadow = true; g.scene.add(m); });
      g.advance(1 / 60, 40); const out = [];
      for (const v of [{ yaw: -0.9, dist: 5.6, height: 1.9, look: 0.9, fov: 42 }, { yaw: 1.9, dist: 5.6, height: 3, look: 0.9, fov: 42 }, { yaw: -1.3, dist: 2.6, height: 1.3, look: 0.1, fov: 42 }]) { window.__snap(v); await new Promise((q) => setTimeout(q, 400)); window.__snap(v); out.push(window.__url()); } return { out, pile: !!c };
    });
    r.out.forEach((u, i) => save(`camp-${i}`, u)); log('camp', r.pile);
  }
  bad('no page errors', errs === 0, { errs });
} catch (e) { log('FAILED', e.stack || String(e)); code = 1; await P.screenshot({ path: path.join(OUT, 'failed.jpg'), type: 'jpeg' }).catch(() => {}); }
await b.close(); process.exit(code);
