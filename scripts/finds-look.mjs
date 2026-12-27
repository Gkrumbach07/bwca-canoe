// The lone places (src/finds.js) come upon where they stand: which are near a few lakes and how far they keep from the sites, the
// carries and the landings, each kind looked at from the water or the shore, walked and paddled into, its cost; and the moose's calf.
//   node scripts/finds-look.mjs --map small --set list,look,hold,calf --kinds splitRock,gullRock --out out-finds
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const APP = process.env.APP || 'http://localhost:5323';
const OUT = path.resolve(arg('out', 'out-finds')), SETS = arg('set', 'list,look,hold,calf').split(','), MAP = arg('map', 'small');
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
  await sleep(1500);
  await P.evaluate(async () => {
    const g = window.__game, M = (window.__m = await import('/src/lookboard.js')); g.settings.set('quality', 'high');
    const shut = (window.__shut = () => { g.outfitter.arrival = null; if (g.outfitter.open) g.outfitter.hide(); }); shut();
    window.requestAnimationFrame = () => 0; await new Promise((r) => setTimeout(r, 200));
    g.renderer.setPixelRatio(1); g.renderer.setSize(960, 600, false); g.post.resize(960, 600); g.camera.aspect = 1.6; g.camera.updateProjectionMatrix();
    window.__noon = () => { g.day.setClock(2026, 190, 10.5); g.day.running = false; if (g.weather) { g.weather.set('clear'); g.weather._strikeIn = 1e9; } g.wind.override = 1.5; g.wind.speed = 1.5; }; window.__noon();
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    window.__go = async (x, z, n = 40) => { let done = false; Promise.resolve(g.player.teleport(x, z)).then(() => { done = true; }, () => { done = true; }); for (let i = 0; i < 400 && (!done || g.player.teleporting); i++) { g.step(1 / 60, 1); await wait(25); } shut(); for (let i = 0; i < n; i++) { g.step(1 / 30, 1); await wait(20); } window.__noon(); };
    // every square whose tile is in, asked afresh
    window.__list = () => { const F = g.finds, T = g.tiles, W = g.world, out = [], ms = []; let asked = 0;
      for (const e of T.tiles.values()) { if (e.state !== 'ready' || !e.collide) continue; const tx = Math.round((e.ox - W.originX) / W.tileMetres), ty = Math.round((e.oz - W.originZ) / W.tileMetres), n = F.div; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const t = performance.now(), q = F.at(tx * n + i, ty * n + j); ms.push(performance.now() - t); asked++; if (q) out.push(q); } }
      ms.sort((a, b) => a - b); return { asked, most: +ms[ms.length - 1].toFixed(1), mid: +ms[ms.length >> 1].toFixed(2), out }; };
    window.__clear = (q) => { const W = g.world, seg = (x0, z0, x1, z1) => { const dx = x1 - x0, dz = z1 - z0, t = Math.max(0, Math.min(1, ((q.x - x0) * dx + (q.z - z0) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(q.x - x0 - dx * t, q.z - z0 - dz * t); }, m = (l) => Math.round(Math.min(1e6, ...l));
      return { site: m(W.campsites.map((c) => Math.hypot(c.x - q.x, c.z - q.z))), carry: m(W.portagesAll().map((p) => { let b = 1e9; for (let i = 1; i < p.pts.length; i++) b = Math.min(b, seg(...p.pts[i - 1], ...p.pts[i])); return b; })), entry: m(W.entryPoints.map((e) => Math.hypot(e.x - q.x, e.z - q.z))), story: m((W.storyPlaces ? W.storyPlaces.places : []).filter((p) => Number.isFinite(p.x)).map((p) => Math.hypot(p.x - q.x, p.z - q.z))) }; };
    window.__snap = () => { g.step(1 / 60, 2); return g.renderer.domElement.toDataURL('image/jpeg', 0.9); };
  });
  const take = async (name) => { const u = await P.evaluate(() => window.__snap()); writeFileSync(path.join(OUT, `${name}.jpg`), Buffer.from(u.split(',')[1], 'base64')); log('shot', name); };
  const KINDS = arg('kinds', 'splitRock,gullRock,boomCrib,ribs,chimney,boiler,driftwood,ospreyTree,bogRaft').split(','), got = {}, all = [];
  const at = [30, 25, 38, 16, 54, 1, 24, 64];
  if (SETS.includes('why') || SETS.includes('look')) for (const ep of at) {
    
    const r = await P.evaluate(async (n) => { const e = window.__game.world.entryPoints.find((q) => q.ep === n); if (!e) return null; await window.__go(e.x, e.z, 60); const l = window.__list(); return { ...l, out: l.out.map((q) => ({ ...q, clear: window.__clear(q) })) }; }, ep);
    if (!r) continue;
    const n = {}; for (const q of r.out) { n[q.kind] = (n[q.kind] || 0) + 1; all.push(q); if (!got[q.kind]) got[q.kind] = q; } log('ep', ep, { asked: r.asked, found: r.out.length, most: r.most, mid: r.mid, n });
  }
  const min = (k) => Math.min(...all.map((q) => q.clear[k])); log('nearest', { found: all.length, site: min('site'), carry: min('carry'), entry: min('entry'), story: min('story') });
  bad('clear of sites, carries, landings, story', min('site') >= 55 && min('carry') >= 30 && min('entry') >= 140 && min('story') >= 90);
  await P.evaluate(() => { const F = window.__game.finds; for (const id of [...F.up.keys()]) F.drop(id); F.more = 40; F.cells.clear(); }); // (the rare ones made common, to look at them)
  for (const ep of at.slice(0, 5)) { if (KINDS.every((k) => got[k])) break; for (const q of await P.evaluate(async (n) => { const e = window.__game.world.entryPoints.find((q) => q.ep === n); if (!e) return []; await window.__go(e.x, e.z, 60); return window.__list().out.map((q) => ({ ...q, clear: window.__clear(q) })); }, ep)) if (!got[q.kind]) got[q.kind] = q; }
  for (const k of KINDS) {
    const q = got[k]; if (!q) { log('none of', k); continue; }
    if (SETS.includes('look') || SETS.includes('hold')) {
      log(k, await P.evaluate(async (q) => { const g = window.__game, F = g.finds, W = g.world, d = W.deeperDir(q.x, q.z); await window.__go(q.x + d.x * 26, q.z + d.z * 26, 50); const again = F.at(...q.id.split(':').map(Number)), u = F.up.get(q.id); return { same: JSON.stringify(again) === JSON.stringify({ id: q.id, kind: q.kind, x: q.x, z: q.z, yaw: q.yaw, seed: q.seed }), up: !!u, tris: u && u.tris, draws: u && u.g.children.length, solids: u && u.solids.length, clear: q.clear, x: Math.round(q.x), z: Math.round(q.z) }; }, q));
    }
    if (SETS.includes('look')) for (const [n, dist, h, a] of { ospreyTree: [['a', 17, 6, 0.5], ['b', 8, 11, 1.2]], gullRock: [['a', 14, 2.2, 0.5], ['b', 8, 3, 2.4]], bogRaft: [['a', 15, 2.6, 0.5], ['b', 8, 3, 2.2]], boomCrib: [['a', 7, 1.8, 0.7], ['b', 4.5, 2.4, 2.3]] }[k] || [['a', 8, 1.7, 0.1], ['b', 5.5, 2, -0.6], ['c', 7, 2, 2.6]]) {
      await P.evaluate(([q, dist, h, a]) => { const g = window.__game, T = g.THREE, u = g.finds.up.get(q.id); if (!u) return; const y = u.g.position.y, x = q.x + Math.sin(q.yaw + a) * dist, z = q.z + Math.cos(q.yaw + a) * dist, G = Math.max(g.tiles.groundAt(x, z), y); g.chase.focus = { pos: new T.Vector3(x, G + h, z), look: new T.Vector3(q.x, y + (q.kind === 'ospreyTree' ? (h > 9 ? 11 : 6) : 0.8), q.z) }; g.chase.first = true; g.camera.fov = 50; g.camera.updateProjectionMatrix(); }, [q, dist, h, a]); await take(`${k}-${n}`);
    }
    if (SETS.includes('hold')) log(k, 'hold', await P.evaluate((q) => {
      const g = window.__game, F = g.finds, u = F.up.get(q.id), p = g.player, W = g.world; g.chase.focus = null; if (!u) return null;
      const inside = (x, z) => u.solids.some((o) => o.shape ? o.shape.heightAt(x, z) > u.y + 0.3 : o.box ? o.top > u.y + 0.7 && Math.abs((x - o.x) * o.ux + (z - o.z) * o.uz) < o.hx && Math.abs(-(x - o.x) * o.uz + (z - o.z) * o.ux) < o.hz : Math.hypot(x - o.x, z - o.z) < o.r);
      const key = (t) => window.dispatchEvent(new KeyboardEvent(t, { code: 'KeyW', key: 'w', bubbles: true })), res = [];
      for (const a of [0, 1.1, -1.1]) { const D = u.wet ? 15 : 7, x = q.x + Math.sin(q.yaw + a) * D, z = q.z + Math.cos(q.yaw + a) * D; if (u.wet && W.shoreAt(x, z) > -5) continue; if (!u.wet && W.shoreAt(x, z) < 0.8) continue;
        const h = Math.atan2(z - q.z, q.x - x); window.__m.place(g, { mode: u.wet ? 'paddle' : 'walk', x, z, heading: h }); g.chase.setMode('third'); g.chase.snap(); g.advance(1 / 60, 3); key('keydown'); let went = 0, least = 99; for (let i = 0; i < 420; i++) { if (!u.wet) { p.heading = Math.atan2(p.z - q.z, q.x - p.x); g.chase.userYaw = 0; } g.advance(1 / 60, 1); least = Math.min(least, Math.hypot(p.x - q.x, p.z - q.z)); const pts = u.wet ? [2, 0, -2].map((e) => [p.x + p.forward.x * e, p.z + p.forward.z * e]) : [[p.x, p.z]]; if (pts.some((c) => inside(...c))) went++; } key('keyup'); res.push({ mode: p.mode, went, least: +least.toFixed(1), moved: +Math.hypot(p.x - x, p.z - z).toFixed(1) }); }
      g.chase.setMode('third'); return res;
    }, q));
  }
  if (SETS.includes('why')) log('ground kinds on land near the water', await P.evaluate(async () => { const g = window.__game, F = g.finds, W = g.world, T = g.tiles, e = W.entryPoints.find((q) => q.ep === 30); await window.__go(e.x, e.z, 60); const n = {}, why = { all: 0, keep: 0, open: 0 }; for (const t of T.tiles.values()) { if (t.state !== 'ready' || !t.collide) continue; for (let z = 4; z < W.tileMetres; z += 9) for (let x = 4; x < W.tileMetres; x += 9) { const X = t.ox + x, Z = t.oz + z, s = W.shoreAt(X, Z); if (s < 0.8 || s > 32) continue; const k = W.chAt('ground', X, Z); n[k] = (n[k] || 0) + 1; why.all++; if (!F.clearOf(X, Z)) why.keep++; else if (!F.open(t, X, Z, 3.3)) why.open++; } } return { n, why, tile: W.tileMetres }; }));
  if (SETS.includes('cost')) log('cost', await P.evaluate(() => { const g = window.__game, i = g.renderer.info, F = g.finds, run = () => { const ms = []; for (let k = 0; k < 7; k++) { const t = performance.now(); g.step(1 / 60, 20); ms.push((performance.now() - t) / 20); } ms.sort((a, b) => a - b); return +ms[3].toFixed(2); }; const vis = (v) => { for (const u of F.up.values()) u.g.visible = v; }; const a = run(), up = F.up.size; vis(false); const b = run(); vis(true); const c = run(); return { up, on: a, off: b, onAgain: c, programs: i.programs.length }; }));
  if (SETS.includes('calf')) {
    await P.evaluate(async () => { const g = window.__game, T = g.THREE, W = await import('/src/critters.js'), w = await import('/src/wild-models.js'), a = await import('/src/fauna-models.js'); void W; const mat = g.fauna.moose.body.mesh.material, k = w.calfModels(), m = a.mooseModels(), S = (window.__pair = new T.Group()), e = g.world.entryPoints.find((q) => q.ep === 30); await window.__go(e.x, e.z, 20);
      const put = (G, body, head, fore, hind, neck, legs, s, x, z, turn) => { const o = new T.Group(), add = (geo, p) => { const q = new T.InstancedMesh(geo, mat, 1); q.setMatrixAt(0, new T.Matrix4()); q.position.set(...p); q.castShadow = q.receiveShadow = true; q.frustumCulled = false; o.add(q); return q; }; add(body, [0, 0, 0]); add(head, [neck[0], neck[1], 0]).rotation.z = turn; legs.forEach((l, i) => add(i > 1 ? hind : fore, l)); o.scale.setScalar(s); o.position.set(x, 0, z); G.add(o); };
      put(S, m.body, m.cow, m.leg, m.hind, a.MOOSE.neck, a.MOOSE.legs, 0.94, 0, 0, 0); put(S, k.body, k.head, k.leg, k.hind, k.neckAt, k.legs, 0.56, 0.4, 1.6, 0); const p = g.player; S.position.set(p.x + p.forward.x * 12, p.altitude + 1.2, p.z + p.forward.z * 12); g.scene.add(S); S.updateMatrixWorld(true);
      g.chase.focus = { pos: new T.Vector3(S.position.x + 1, S.position.y + 1.6, S.position.z + 6.5), look: new T.Vector3(S.position.x + 0.2, S.position.y + 0.9, S.position.z) }; g.chase.first = true; g.camera.fov = 45; g.camera.updateProjectionMatrix(); });
    await take('calf-pair'); await P.evaluate(() => { const g = window.__game; g.scene.remove(window.__pair); g.chase.focus = null; });
    const r = await P.evaluate(async () => { const g = window.__game, e = g.world.entryPoints.find((q) => q.ep === 30); await window.__go(e.x, e.z, 20); let s; for (let i = 0; i < 60; i++) { s = g.fauna.force('moose'); if (s && s.calf) break; } g.step(1 / 60, 30); return s; }); log('calf', r); bad('a calf with its cow', !!(r && r.calf));
    for (const [n, a, d] of [['a', 1.3, 6], ['b', -0.6, 5]]) { await P.evaluate(([a, d]) => { const g = window.__game, T = g.THREE, m = g.fauna.moose.list[1], y = g.world.heightAt(m.x, m.z), x = m.x + Math.cos(m.heading + a) * d, z = m.z - Math.sin(m.heading + a) * d; g.chase.focus = { pos: new T.Vector3(x, Math.max(y, g.world.levelAt(x, z), g.tiles.groundAt(x, z)) + 1.5, z), look: new T.Vector3(m.x, y + 0.9, m.z) }; g.chase.first = true; g.camera.fov = 45; g.camera.updateProjectionMatrix(); }, [a, d]); await take(`calf-${n}`); }
  }
  bad('no page errors', errs === 0, { errs });
} catch (e) { log('FAILED', e.stack || String(e)); code = 1; await P.screenshot({ path: path.join(OUT, 'failed.jpg'), type: 'jpeg' }).catch(() => {}); }
await b.close(); process.exit(code);
