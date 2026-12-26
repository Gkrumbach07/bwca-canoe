// The fish, the tackle, the strawberries and the stone and timber places looked at close up, and a catch played from the
// cast to the fish in the hand: one browser, the loop stopped and stepped by hand so every run takes the same frames.
//   node scripts/wilds-look.mjs --map small --set fish,lure,plant,place,catch --out out-wilds
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const APP = process.env.APP || 'http://localhost:5323';
const OUT = path.resolve(arg('out', 'out-wilds')), SETS = arg('set', 'fish,lure,plant,place,catch').split(','), MAP = arg('map', 'small');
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
  log('at', await P.evaluate(async () => {
    const g = window.__game, W = g.world; window.__m = await import('/src/lookboard.js'); g.settings.set('quality', 'high'); // (Auto picks by the machine's load: the numbers would not compare)
    const shut = () => { g.outfitter.arrival = null; if (g.outfitter.open) g.outfitter.hide(); }; shut();
    const ep = W.entryPoints.find((e) => e.ep === 30);
    const s = W.campsites.slice().sort((a, b) => Math.hypot(a.x - ep.x, a.z - ep.z) - Math.hypot(b.x - ep.x, b.z - ep.z))[1];
    await g.player.teleport(s.x, s.z); shut();
    let best = null; for (let r = 20; r < 220; r += 4) for (let a = 0; a < 6.28; a += 0.2) { const x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r, v = Math.max(-45, W.shoreAt(x, z)) + r * 0.05; if (!best || v < best.v) best = { x, z, v }; }
    window.__at = { site: s, water: best }; return best;
  }));
  await sleep(6000);
  await P.evaluate(async () => {
    const g = window.__game, M = window.__m, T = g.THREE;
    window.requestAnimationFrame = () => 0; await new Promise((r) => setTimeout(r, 200));
    g.renderer.setPixelRatio(1); g.renderer.setSize(960, 600, false); g.post.resize(960, 600); g.camera.aspect = 1.6; g.camera.updateProjectionMatrix();
    g.day.setClock(2026, 190, 10.5); g.day.running = false; if (g.weather) { g.weather.set('clear'); g.weather._strikeIn = 1e9; } g.wind.override = 1.5; g.wind.speed = 1.5;
    window.__float = () => { const p = g.player, W = window.__at.water; p.input.down.clear(); g.chase.focus = null; if (g.fishing.rodUp) g.fishing.stow(true); M.place(g, { mode: 'paddle', x: W.x, z: W.z, heading: 0.6 }); g.day.setClock(2026, 190, 10.5); g.chase.setMode('third'); g.chase.snap(); g.advance(1 / 60, 60); };
    // things stood in the air over the water in front of the sun: list of [object, right, up, away], seen from `dist`
    window.__show = (list, o = {}) => {
      if (window.__set) g.scene.remove(window.__set);
      const S = window.__set = new T.Group(), p = g.player; S.position.set(p.x + 14, p.altitude + (o.up ?? 2.2), p.z);
      for (const [m, x, y, z] of list) { m.position.x += x; m.position.y += y; m.position.z += z || 0; m.visible = true; m.castShadow = m.receiveShadow = true; S.add(m); }
      g.scene.add(S); S.updateMatrixWorld(true); window.__view = o;
    };
    window.__snap = (keep) => {
      const o = window.__view, S = window.__set;
      if (!keep) { const c = S.position, a = o.yaw ?? 0.25; g.chase.focus = { pos: new T.Vector3(c.x + Math.sin(a) * o.dist, c.y + (o.height ?? 0.3), c.z + Math.cos(a) * o.dist), look: new T.Vector3(c.x, c.y + (o.look ?? 0), c.z) }; g.chase.first = true; g.camera.fov = o.fov || 35; g.camera.updateProjectionMatrix(); }
      g.step(1 / 60, 2); const u = g.renderer.domElement.toDataURL('image/jpeg', 0.9); if (!keep) g.chase.focus = null; return u;
    };
    window.__float();
  });
  const take = async (name, keep) => { const u = await P.evaluate((k) => window.__snap(k), keep || false); writeFileSync(path.join(OUT, `${name}.jpg`), Buffer.from(u.split(',')[1], 'base64')); log('shot', name); };
  await P.evaluate(() => { window.__show([], { dist: 4 }); window.__game.advance(1 / 60, 120); }); await sleep(3000); // (the background bakes)
  const SP = ['walleye', 'smallmouth', 'pike', 'laketrout', 'crappie', 'perch'];
  if (SETS.includes('fish')) {
    log('fish tris', await P.evaluate(async (SP) => {
      const F = window.__game.fishing, out = {};
      window.__show(SP.map((s, i) => { const m = F.fishMeshes[s].clone(); m.rotation.set(0, 0, 0); m.position.set(0, 0, 0); m.scale.setScalar(1); m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox; out[s] = [m.geometry.attributes.position.count / 3, +b.min.x.toFixed(2), +b.max.x.toFixed(2), +b.min.y.toFixed(2), +b.max.y.toFixed(2), +b.max.z.toFixed(2)]; return [m, (i % 2 ? 0.65 : -0.65), 0.55 - Math.floor(i / 2) * 0.55]; }), { dist: 4.2, height: 0.2 });
      return out;
    }, SP));
    await take('fish-1-side');
    await P.evaluate(() => { window.__view = { dist: 3.4, height: 1.8, yaw: 2.6 }; }); await take('fish-2-back');
    log('item fish', await P.evaluate(async (SP) => {
      const I = await import('/src/item-models.js'), out = {}; window.__show(SP.map((s, i) => { const m = I.modelFor(`fish:${s}`, { length: 100 }), z = I.modelGeometry(`fish:${s}`); out[s] = [m.geometry.attributes.position.count / 3, ...z.size.map((v) => +v.toFixed(3)), ...z.grip.toArray().map((v) => +v.toFixed(3))]; m.rotation.x = Math.PI / 2 * -1; return [m, (i % 2 ? 0.65 : -0.65), 0.55 - Math.floor(i / 2) * 0.55]; }), { dist: 4.2, height: 0.2 }); return out;
    }, SP));
    await take('fish-3-item');
    await P.evaluate(() => { for (const m of window.__set.children) m.rotation.x = Math.PI / 2; }); await take('fish-4-item-top');
  }
  if (SETS.includes('lure')) {
    log('cast lures', await P.evaluate(() => {
      const F = window.__game.fishing, out = {}, put = (o, x, y, k) => { const m = o.clone(); m.scale.setScalar(k); m.rotation.set(0, 0, 0); m.position.set(0, 0, 0); return [m, x, y]; };
      F.lureMeshes.forEach((m, i) => { m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox; out[F.lures[i].id] = [m.geometry.attributes.position.count / 3, +(b.max.x - b.min.x).toFixed(3), +(b.max.y - b.min.y).toFixed(3), +(b.max.z - b.min.z).toFixed(3)]; });
      window.__show([...F.lureMeshes.map((m, i) => put(m, -0.75 + (i % 3) * 0.75, i < 3 ? 0.35 : -0.25, 6)), put(F.bobber, 0.75, -0.6, 3)], { dist: 3.6, height: 0.9 }); return out;
    }));
    await take('lure-1-cast');
    log('item lures', await P.evaluate(async () => {
      const I = await import('/src/item-models.js'), IT = await import('/src/items.js'), out = {}, ids = ['lure:jig', 'lure:jigminnow', 'lure:mepps', 'lure:spinnerbait', 'lure:daredevle', 'lure:silverminnow', 'lure:rapala', 'lure:lazyike', 'lure:topwater', 'lure:cedarminnow', 'copperspoon'].filter((i) => IT.itemDef(i));
      window.__show(ids.map((id, i) => { const m = I.modelFor(id), z = I.modelGeometry(id); out[id] = [m.geometry.attributes.position.count / 3, ...z.size.map((v) => +v.toFixed(3))]; m.scale.setScalar(5); m.rotation.x = 0.9; return [m, -1.1 + (i % 4) * 0.8, 0.5 - Math.floor(i / 4) * 0.45]; }), { dist: 3.9, height: 0.4, yaw: 0.1 }); return out;
    }));
    await take('lure-2-item');
  }
  if (SETS.includes('plant')) {
    log('strawberry', await P.evaluate(async () => {
      const G = await import('/src/forage.js'), K = await import('/src/prop-kit.js'), T = window.__game.THREE, u = [0, 1, 2].map((v) => G.built('strawberry', v));
      window.__show(u.map((x, i) => [new T.Mesh(x.geo, K.propMaterial()), -2 + i * 2, 0]), { dist: 4.5, height: 2.2, yaw: 0 }); return u.map((x) => [x.tris, x.plant, ...x.groups]);
    }));
    await take('plant-1');
    await P.evaluate(() => { window.__view = { dist: 1.3, height: 0.7, yaw: 0.3, look: 0.03 }; }); await take('plant-2-near');
  }
  if (SETS.includes('place')) {
    const PL = [['cairn', 'f', 3.0, 1.2], ['crib', 's', 7, 3], ['foundation', 's', 13, 6], ['stoneRing', 's', 6, 3], ['beaverLodge', 's', 10, 3], ['beaverDam', 's', 9, 3], ['creekDam', 's', 14, 5], ['beaverPond', 's', 30, 9], ['cairn', 'g', 6, 2.2], ['rookery', 'g', 34, 14], ['canoe', 'g', 7, 2.6], ['cabin', 'g', 10, 4.5]];
    for (const [k, from, dist, height] of PL) {
      log(k, from, await P.evaluate(async ([k, from, dist, height]) => {
        const T = window.__game.THREE, K = await import('/src/prop-kit.js'), S = await import('/src/story-props.js'), F = await import('/src/family-props.js'), G = await import('/src/endgames.js');
        const rng = S.rngFor(`look-${k}`), r = from === 'g' ? G.propGeo(k, rng) : (from === 'f' ? F.fkit(k) : S.kit(k)).build({ rng, level: 0.6, opts: {} });
        r.geo.computeBoundingBox(); const B = r.geo.boundingBox, f = (v) => +v.toFixed(2);
        window.__show([[new T.Mesh(r.geo, K.propMaterial()), 0, 0]], { dist, height, yaw: 0.5, look: k === 'rookery' ? 13 : Math.min(1, B.max.y / 2), up: 1.2 });
        return { tris: r.geo.attributes.position.count / 3, box: [B.min.x, B.min.y, B.min.z, B.max.x, B.max.y, B.max.z].map(f), dots: r.dots || [r.at.toArray(), r.r], next: f(rng()) };
      }, [k, from, dist, height]));
      await take(`place-${from}-${k}`);
    }
  }
  if (SETS.includes('catch')) {
    await P.evaluate(() => { window.__show([], { dist: 4 }); window.__float(); });
    const res = [];
    for (const [sp, cm] of [['walleye', 48], ['pike', 80]]) {
      let r; for (let go = 0; go < 4 && (!r || r.after !== 'landed'); go++) { if (r) { log('lost, cast again', r.msg); await P.evaluate(() => { window.__game.advance(1 / 60, 240); }); } r = await P.evaluate(async ([sp, cm]) => { // (a fish may throw the hook: that is the game)
        const g = window.__game, F = g.fishing, seen = [], see = () => { if (seen[seen.length - 1] !== F.state) seen.push(F.state); };
        const key = (t, c) => window.dispatchEvent(new KeyboardEvent(t, { code: c, key: c, bubbles: true })), tick = (n = 1) => { for (let i = 0; i < n; i++) { g.advance(1 / 60, 1); see(); } };
        const T = await import('/src/tasks.js').catch(() => null); void T;
        const kept0 = g.inventory ? 0 : 0; void kept0;
        F.raise(); F.lureIndex = F.owned[0]; tick(30);
        key('keydown', 'Space'); tick(45); key('keyup', 'Space'); // the cast
        for (let i = 0; i < 600 && F.state !== 'inwater'; i++) tick();
        const cast = { state: F.state, out: +F.lineOut.toFixed(1), line: F.line.visible, lure: F.lureMeshes[F.lureIndex].visible };
        if (F.state !== 'inwater') return { sp, cast, seen, fail: 'no cast' };
        F.startBite(sp, cm); tick(); // (the fish is chosen here; everything after is played by the keys)
        const w = F.tuning.hookWindow; for (let i = 0; i < 200 && F.state === 'bite' && F.bite.t < (w[0] + w[1]) / 2; i++) tick();
        key('keydown', 'Space'); tick(2); key('keyup', 'Space'); tick();
        const hooked = F.state; let near = false, held = false, t = 0;
        for (; t < 60 * 150 && F.state === 'fight'; t++) {
          const f = F.fish, want = f.run > 0 ? false : f.tension < 0.68 && f.danger < 0.3; if (want !== held) { key(want ? 'keydown' : 'keyup', 'KeyW'); held = want; }
          tick(); if (F.fish && F.fishMeshes[sp].visible) near = true;
        }
        if (held) key('keyup', 'KeyW');
        return { sp, cast, hooked, near, secs: +(t / 60).toFixed(0), after: F.state, seen, msg: F.message && F.message.text };
      }, [sp, cm]); }
      log('catch', r); bad(`${sp}: cast, bite, hook, fight, landed`, r.after === 'landed' && r.near && r.hooked === 'fight', r.seen);
      if (r.after !== 'landed') continue;
      await P.evaluate(() => window.__game.advance(1 / 60, 40)); await take(`catch-${sp}-1-held`, true);
      const k = await P.evaluate(async (sp) => {
        const g = window.__game, F = g.fishing, inv = F.inventory, key = (t, c) => window.dispatchEvent(new KeyboardEvent(t, { code: c, key: c, bubbles: true }));
        const m = F.heldFish, scale = +m.scale.x.toFixed(2), parent = m.parent === g.canoe.paddler, prompt = g.player.prompt && g.player.prompt.text;
        for (let i = 0; i < 4 && F.state === 'landed'; i++) { key('keydown', 'KeyE'); g.advance(1 / 60, 2); key('keyup', 'KeyE'); g.advance(1 / 60, 2); }
        F.stow(true); g.advance(1 / 60, 40);
        const inHand = inv.hands.map((h) => { const c = h && h.container && inv.containers.find((q) => q.id === h.container); return c ? (c.grid || []).map((e) => ({ id: e.id || e.item, len: e.data && (e.data.cm || e.data.length) })) : null; });
        return { scale, parent, prompt, state: F.state, heldGone: !F.heldFish, hands: inHand, found: inv.find(`fish:${sp}`, { reachable: true }).length };
      }, sp);
      log('kept', k); bad(`${sp}: E keeps it, in the hand`, k.parent && k.heldGone && k.state === 'stowed' && JSON.stringify(k.hands).includes(`fish:${sp}`), k.hands);
      await P.evaluate(() => { const g = window.__game; g.chase.setMode('first'); g.chase.snap(); g.advance(1 / 60, 30); }); await take(`catch-${sp}-2-first`, true);
      await P.evaluate(() => { const g = window.__game; g.chase.setMode('third'); g.chase.snap(); g.advance(1 / 60, 10); }); res.push(sp);
    }
    bad('both fish kept', res.length === 2, res);
    // hung on the stringer over the gunwale
    await P.evaluate((SP) => {
      const g = window.__game, F = g.fishing, p = g.player, T = g.THREE; F.stringer = SP.slice(0, 5).map((s, i) => ({ species: s, length: [48, 40, 75, 60, 28][i], weight: 1 })); g.advance(1 / 60, 2); F.placeStringer();
      const f = p.forward, y = p.altitude; g.chase.focus = { pos: new T.Vector3(p.x + f.z * 2.6 - f.x * 0.3, y + 0.7, p.z - f.x * 2.6 - f.z * 0.3), look: new T.Vector3(p.x - f.x * 0.3, y, p.z - f.z * 0.3) }; g.chase.first = true; g.camera.fov = 40; g.camera.updateProjectionMatrix();
    }, SP);
    await take('catch-3-stringer', true); await P.evaluate(() => { window.__game.fishing.stringer = []; window.__game.chase.focus = null; });
    log('frame', await P.evaluate(() => { const g = window.__game, i = g.renderer.info; window.__float(); const ms = []; for (let k = 0; k < 7; k++) { const t = performance.now(); g.step(1 / 60, 60); ms.push((performance.now() - t) / 60); } ms.sort((a, b) => a - b); return { ms: +ms[3].toFixed(2), from: +ms[0].toFixed(2), to: +ms[6].toFixed(2), programs: i.programs.length, geometries: i.memory.geometries, calls: i.render.calls, tris: i.render.triangles }; }));
  }
  bad('no page errors', errs === 0, { errs });
} catch (e) { log('FAILED', e.stack || String(e)); code = 1; await P.screenshot({ path: path.join(OUT, 'failed.jpg'), type: 'jpeg' }).catch(() => {}); }
await b.close(); process.exit(code);
