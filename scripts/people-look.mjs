// The people looked at: every keeper and the story's people, a sample of visitors and trippers, front and back; walking,
// sitting, at a counter and in a canoe for tears; one store with its people, a camp; what a frame costs with the people's
// bodies against the paddler's figure in their place (the same page, the same view, turn about).
//   node scripts/people-look.mjs --map small --set line,pose,store,camp,cost --out out-people
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const APP = process.env.APP || 'http://localhost:5313', OUT = path.resolve(arg('out', 'out-people')), SETS = arg('set', 'line,pose,store,camp,cost').split(','), MAP = arg('map', 'small'), EP = Number(arg('ep', '25'));
mkdirSync(OUT, { recursive: true });
function findPw() { if (process.env.PW) return process.env.PW; const base = path.join(homedir(), '.npm/_npx'); for (const d of existsSync(base) ? readdirSync(base) : []) { const p = path.join(base, d, 'node_modules/playwright-core'); if (existsSync(p)) return p; } return 'playwright-core'; }
const { chromium } = createRequire(import.meta.url)(findPw());
const log = (...a) => console.log(new Date().toISOString().slice(11, 23), ...a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-angle=metal', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const P = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
let errs = 0, code = 0;
P.on('pageerror', (e) => { errs++; log('pageerror', (e.stack || e.message).slice(0, 500)); });
P.on('console', (m) => { if (m.type() === 'error' || /people:/.test(m.text())) log('console', m.text().slice(0, 300)); });
const until = async (fn, a, ms = 200000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await P.evaluate(fn, a).catch(() => false)) return; await sleep(300); } throw new Error('timed out: ' + fn); };
const check = (name, pass, more) => { log(pass ? 'PASS' : 'FAIL', name, more); if (!pass) code = 1; };
try {
  await P.goto(`${APP}/?map=${MAP}`, { timeout: 200000, waitUntil: 'domcontentloaded' });
  await until(() => !!(window.__game && window.__game.title && typeof window.__game.step === 'function'));
  await P.evaluate(async () => { const g = window.__game, ep = g.world.entryPoints.find((e) => e.ep === 30); g.title.setPick('sandbox'); await g.title.newSeason(ep, { confirm: false }); });
  await until(() => window.__game.title.state === 'game' && !window.__game.player.teleporting); await sleep(2500);
  await P.evaluate(async () => {
    const g = window.__game, T = g.THREE; window.requestAnimationFrame = () => 0; await new Promise((r) => setTimeout(r, 200));
    g.renderer.setPixelRatio(1); g.renderer.setSize(1200, 700, false); g.post.resize(1200, 700); g.camera.aspect = 12 / 7; g.camera.updateProjectionMatrix();
    g.day.setClock(2026, 190, 10.5); g.day.running = false; if (g.weather) { g.weather.set('clear'); g.weather._strikeIn = 1e9; } g.wind.override = 1.5; g.wind.speed = 1.5;
    const M = window.__M = await import('/src/lookboard.js'), N = await import('/src/npcs.js'), L = await import('/src/people-looks.js'), B = window.__B = await import('/src/people-bodies.js'), O = await import('/src/outfitters.js'), C = await import('/src/story-data/cast.js'), { mulberry32 } = await import('/src/rng.js');
    window.__calm = () => { g.outfitter.arrival = null; if (g.outfitter.open) g.outfitter.hide(); const n = g.hud && g.hud.paper, c = n && g.hud.papers.get(n); if (c) c(); if (n && g.hud.paper === n) g.hud.closePaper(n); };
    window.__calm();
    window.__snap = () => { g.step(1 / 60, 1); return g.renderer.domElement.toDataURL('image/jpeg', 0.9); };
    window.__view = (pos, look, fov) => { g.chase.focus = { pos: new T.Vector3(...pos), look: new T.Vector3(...look) }; g.chase.first = true; g.camera.fov = fov; g.camera.updateProjectionMatrix(); };
    // planks out on the water, and rows of people on them
    const W = g.world, p = g.player; let best = null; for (let r = 30; r < 260; r += 6) for (let a = 0; a < 6.28; a += 0.15) { const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, d = W.shoreAt(x, z); if (!best || Math.abs(d + 22) < best.v) best = { x, z, v: Math.abs(d + 22) }; }
    window.__stage = async () => { M.place(g, { mode: 'paddle', x: best.x, z: best.z, heading: 0 }); g.advance(1 / 60, 30); const y = g.player.altitude + 0.5; const S = window.__S = { x: best.x, y, z: best.z, bodies: [] }; const f = new T.Mesh(new T.BoxGeometry(30, 0.1, 4), g.scene.getObjectByName('x') || new T.MeshStandardMaterial({ color: 0xb59a6a })); f.position.set(S.x, y - 0.05, S.z + 6); f.receiveShadow = true; g.scene.add(f); S.z += 6; };
    const mat = g.canoe.figure.mesh.material;
    window.__looks = {
      keepers: O.OUTFITTER_EPS.map((ep) => { const op = O.outfitterProfile(ep, W), v = g.npcs.keeperOf(ep, { keeper: { x: 0, z: 0, heading: 0 }, floorY: 0 }, op); return { name: v.name, look: v.figs[0].look }; }),
      cast: Object.entries(C.CAST).map(([who, R]) => ({ name: who, look: g.npcs.extraPeople(1, { floorY: 0 }, [{ key: `cast:${who}:1`, name: R.first, look: R.look, spot: { x: 0, z: 0 } }])[0].figs[0].look })),
      visitors: N.ARCHETYPES.map((a, i) => ({ name: a, look: L.folkFor(N.dress(mulberry32(i * 91 + 5), { female: i % 3 === 1, age: a === 'kid' ? 'kid' : a === 'oldtimer' ? 'old' : 'adult', hatChance: 0.6 }), { key: `v${i}`, role: a }) })),
      party: Array.from({ length: 16 }, (_, i) => ({ name: `p${i}`, look: L.folkFor(N.dress(mulberry32(i * 37 + 11), { female: i % 2 === 1, age: i % 7 === 6 ? 'kid' : i % 5 === 4 ? 'old' : 'adult', hatChance: 0.5 }), { key: `party:x#${i}`, role: 'party' }) })),
    };
    // row: people; o.back; o.pose(i) -> spec; o.pfd
    window.__row = async (row, o = {}) => {
      const S = window.__S; for (const b of S.bodies) { b.folk && b.folk.wear(null); b.park(); } while (S.pool == null || S.pool.length < row.length) (S.pool = S.pool || []).push(new N.Body(mat, g.scene, 100 + S.pool.length));
      S.bodies = row.map((q, i) => { const b = S.pool[i]; b.wear(q.look); b.show(); return b; }); const gap = o.gap || 1.05;
      S.fs = row.map((q, i) => ({ key: `${q.name}${o.tag || ''}`, x: S.x + (i - (row.length - 1) / 2) * gap, y: S.y, z: S.z, heading: (o.turn || 0) + (o.back ? Math.PI / 2 : -Math.PI / 2), spec: (o.pose && o.pose[i]) || { pose: 'stand' }, look: q.look, v: 0 }));
      const t = Date.now(); while (Date.now() - t < 20000 && row.some((q) => q.look.folk && window.__B.folkStats().asked)) await new Promise((r) => setTimeout(r, 40));
      for (let k = 0; k < (o.frames || 50); k++) window.__poseRow(1 / 30);
      const w = row.length * gap; window.__view([S.x + (o.sideX || 0), S.y + 1.35, S.z + (o.dist || Math.max(3, w * 0.72))], [S.x, S.y + (o.look ?? 0.92), S.z], o.fov || 42);
    };
    window.__poseRow = (dt) => { const S = window.__S; S.bodies.forEach((b, i) => { const f = S.fs[i]; if (f.v) { f.x += Math.cos(f.heading) * f.v * dt; f.z -= Math.sin(f.heading) * f.v * dt; } b.pose(f, dt, () => S.y - 3); }); };
  });
  const take = async (name) => { const u = await P.evaluate(() => { window.__snap(); return window.__snap(); }); writeFileSync(path.join(OUT, `${name}.jpg`), Buffer.from(u.split(',')[1], 'base64')); log('shot', name); };
  if (SETS.some((s) => ['line', 'near', 'pose'].includes(s))) await P.evaluate(() => window.__stage());
  if (SETS.includes('line')) for (const set of arg('rows', 'keepers,cast,visitors,party').split(',')) {
    const n = await P.evaluate((s) => window.__looks[s].length, set);
    for (let k = 0, j = 0; k < n; k += 7, j++) for (const back of [false, true]) { log(set, j, await P.evaluate(async ([s, k, back]) => { const row = window.__looks[s].slice(k, k + 7); await window.__row(row, { back }); return row.map((q) => q.name).join(', '); }, [set, k, back])); await take(`${set}-${j}-${back ? 'back' : 'front'}`); }
  }
  if (SETS.includes('near')) for (const [n, set, ids] of [['a', 'keepers', [0, 1, 4]], ['b', 'keepers', [8, 9, 12]], ['c', 'cast', [0, 1, 7]], ['d', 'party', [4, 1, 6]]]) for (const back of [false, true]) { await P.evaluate(([s, i, back]) => window.__row(i.map((k) => window.__looks[s][k]), { gap: 0.8, dist: 2.1, look: 1.35, fov: 40, back }), [set, ids, back]); await take(`near-${n}-${back ? 'back' : 'front'}`); }
  if (SETS.includes('pose')) {
    for (const [name, i] of [['a', [1, 0, 5, 3, 2]], ['b', [6, 8, 9, 11, 12]]]) {
      const row = `window.__looks.keepers.filter((_, i) => ${JSON.stringify(i)}.includes(i))`;
      await P.evaluate(async (r) => { await window.__row((0, eval)(r), { tag: 'sit', gap: 1.1, sideX: 2.2, dist: 4.2, look: 0.7, pose: Array(5).fill({ pose: 'sit', seat: 0.46 }) }); }, row); await take(`pose-${name}-sit`);
      await P.evaluate(async (r) => { await window.__row((0, eval)(r), { tag: 'counter', gap: 1.1, dist: 4, pose: [{ pose: 'counter', counter: 0.36, top: 0.95, lean: 0.1 }, { pose: 'stand', hands: 'front' }, { pose: 'stand', wave: 1 }, { pose: 'stoop' }, { pose: 'counter', counter: 0.36, top: 0.95, lean: 0.12 }] }); }, row); await take(`pose-${name}-jobs`);
      await P.evaluate(async (r) => { await window.__row((0, eval)(r), { tag: 'walk', gap: 1.6, dist: 6, turn: Math.PI / 2 - 0.35 }); const S = window.__S; S.fs.forEach((f, i) => { f.v = 1.1 + i * 0.25; f.x -= 1.4; }); for (let k = 0; k < 45; k++) window.__poseRow(1 / 30); }, row); await take(`pose-${name}-walk1`);
      await P.evaluate(() => { for (let k = 0; k < 9; k++) window.__poseRow(1 / 30); }); await take(`pose-${name}-walk2`);
    }
    await P.evaluate(async () => { // two in a canoe with their jackets on, as the actors' layer draws them
      const S = window.__S, g = window.__game, A = g.actors; for (const b of S.bodies) b.park(); S.bodies = []; const K = window.__looks.party; const crew = [A.person({ key: 'lk0', look: K[4].look, name: 'A' }), A.person({ key: 'lk1', look: K[5].look, name: 'B' })], bt = window.__bt = A.boat({ key: 'lkb', hull: 'red', crew, packs: 1 }); if (bt.placeAt) bt.placeAt({ x: S.x, z: S.z - 9, heading: 0.4 }); window.__methods = Object.getOwnPropertyNames(Object.getPrototypeOf(bt)).join(' ');
      for (let k = 0; k < 40; k++) { g.advance(1 / 60, 2); await new Promise((r) => setTimeout(r, 25)); }
      const q = bt.root ? bt.root.position : { x: S.x, y: S.y, z: S.z }; window.__view([q.x + 2.6, S.y + 0.9, q.z + 2.8], [q.x, S.y + 0.1, q.z], 45);
    }); log('boat', await P.evaluate(() => ({ m: window.__methods, at: window.__bt.root && window.__bt.root.position, b: window.__bt.crew.map((c) => !!c.bind) }))); await take('pose-boat');
  }
  if (SETS.includes('store') || SETS.includes('cost')) {
    const r = await P.evaluate(async (n) => {
      const g = window.__game, e = g.world.entryPoints.find((q) => q.ep === n); window.__calm(); for (const b of (window.__S ? window.__S.bodies : [])) b.park();
      const pump = setInterval(() => g.advance(1 / 60, 2), 60); await Promise.race([g.player.teleport(e.x, e.z), new Promise((q) => setTimeout(q, 40000))]); clearInterval(pump); window.__calm();
      for (let i = 0; i < 120 && !g.props.storeLayout(n); i++) { g.advance(1 / 60, 3); await new Promise((q) => setTimeout(q, 150)); }
      for (let i = 0; i < 60; i++) { g.advance(1 / 60, 6); await new Promise((q) => setTimeout(q, 100)); }
      g.chase.focus = null; const L = window.__L = g.props.storeLayout(n), A = L.axes.a, B = L.axes.b, at = (a, c) => [L.centre.x + A.x * a + B.x * c, L.centre.z + A.z * a + B.z * c], [x, z] = at(0.2, 1.2);
      window.__M.place(g, { mode: 'walk', x, z, heading: Math.atan2(B.z, -B.x), drop: { x: L.dockSide.x, z: L.dockSide.z, heading: 0 } }); g.advance(1 / 60, 20);
      const add = (key, name, look, spot) => g.npcs.extraAt(n, { key, name, role: '', look, spot, lines: ['Morning.'], talk: () => null });
      const C = window.__looks.cast.length; void C; add('cast:tauno:1', 'Tauno', { age: 'old' }, 'counterEnd'); add('cast:marlys:1', 'Marlys', { age: 'old', female: true }, 'stove'); add('cast:hap:1', 'Hap', { age: 'old' }, 'chair');
      for (let i = 0; i < 40; i++) { g.advance(1 / 60, 4); await new Promise((q) => setTimeout(q, 60)); } window.__calm();
      window.__from = (e2, l, f) => { const [ex, ez] = at(e2[0], e2[2]), [lx, lz] = at(l[0], l[2]); window.__view([ex, L.floorY + e2[1], ez], [lx, L.floorY + l[1], lz], f); };
      return { who: g.npcs.bodies.filter((q) => q.who).map((q) => `${q.who.person.name}: ${q.folk && q.folk.e ? q.folk.e.state : 'paddler'} ${q.folk && q.folk.isFar ? 'far' : 'near'}`), stats: window.__B.folkStats() };
    }, EP); log('store', r); check('the store has its people in their own bodies', r.who.length > 0 && r.who.every((w) => /ready (near|far)/.test(w)), r.who.length);
    await P.evaluate(() => window.__from([0.2, 1.6, 1.2], [0.5, 1.1, -3.5], 68)); await take('store-1'); await P.evaluate(() => window.__from([0.5, 1.6, -0.8], [0.9, 1.25, -3.9], 60)); await take('store-2');
    await P.evaluate(() => window.__from([-0.2, 1.5, -0.6], [-1.6, 1.0, -2.6], 62)); await take('store-3');
  }
  if (SETS.includes('cost')) {
    const c = await P.evaluate(async () => {
      const g = window.__game, gl = g.renderer.getContext(), px = new Uint8Array(4), B = g.npcs.bodies.filter((b) => b.who && b.folk.e), R = { calls: {}, tris: {}, ms: {} }, info = g.renderer.info; window.__from([0.2, 1.6, 1.2], [0.5, 1.1, -3.5], 68);
      const set = (mode) => { for (const b of B) { const e = b.folk.e; if (mode === 'old') { b.fig.wearMesh(null); b.fig.hat.visible = true; } else { b.fig.hat.visible = false; b.fig.wearMesh(e.near); } } };
      const progs = info.programs.length; info.autoReset = false; const all = { old: [], folk: [] };
      for (let r = 0; r < 8; r++) for (const mode of r % 2 ? ['old', 'folk'] : ['folk', 'old']) { set(mode); for (let k = 0; k < 24; k++) { info.reset(); const t = performance.now(); g.step(1 / 60, 1); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const ms = performance.now() - t; if (k > 5) all[mode].push(ms); R.calls[mode] = info.render.calls; R.tris[mode] = info.render.triangles; } }
      info.autoReset = true; for (const m of ['old', 'folk']) { all[m].sort((x, y) => x - y); R.ms[m] = +all[m][all[m].length >> 1].toFixed(2); } R.people = B.length; R.programs = [progs, info.programs.length]; return R;
    }); log('cost', c); check('no program added by the people, no draw more', c.programs[0] === c.programs[1] && c.calls.folk <= c.calls.old, c);
  }
  if (SETS.includes('camp')) {
    const c = await P.evaluate(async () => {
      const g = window.__game, Q = g.parties; g.day.setClock(2026, 190, 7.4); const out = [];
      for (const { party, k } of Q.legsOn(Q.today)) { const pl = Q.legPlan(party, k); if (!pl || pl.to.kind !== 'site' || pl.arrive < 12 || pl.arrive > 17.5) continue; out.push({ id: pl.id, arrive: pl.arrive, x: pl.to.x, z: pl.to.z, size: party.size, d: Math.hypot(pl.to.x - g.player.x, pl.to.z - g.player.z) }); }
      out.sort((a, b) => (b.size >= 4) - (a.size >= 4) || a.d - b.d); const c = out[0]; if (!c) return null;
      g.chase.focus = null; g.day.setClock(2026, 190, c.arrive + 0.6); const pump = setInterval(() => g.advance(1 / 60, 2), 60); await Promise.race([g.player.teleport(c.x, c.z), new Promise((r) => setTimeout(r, 40000))]); clearInterval(pump); window.__calm(); return c;
    }); log('camp', c);
    if (c) for (const h of [17.9, 19.2]) {
      const n = await P.evaluate(async ([c, h]) => {
        const g = window.__game; g.chase.focus = null; g.day.setClock(2026, 190, h); g.day.running = false; for (let i = 0; i < 60; i++) { g.advance(1 / 30, 4); await new Promise((r) => setTimeout(r, 60)); }
        const D = [...g.partyCamps.drawn.values()].find((d) => d.party.id === c.id.split('#')[0]), fs = D ? D.v.figs.filter(Boolean) : []; if (!fs.length) return 0;
        const mx = fs.reduce((a, f) => a + f.x, 0) / fs.length, mz = fs.reduce((a, f) => a + f.z, 0) / fs.length, my = fs[0].y; let bst = null; for (let k = 0; k < 24; k++) { const a = k * 0.2618, x = mx + Math.cos(a) * 5.5, z = mz + Math.sin(a) * 5.5, y = g.tiles.groundAt(x, z), s = Math.abs(y - my) + fs.reduce((q, f) => q - Math.cos(f.heading - Math.atan2(-(z - f.z), x - f.x)) * 0.4, 0); if (!bst || s < bst.s) bst = { s, x, z, y }; }
        window.__view([bst.x, Math.max(bst.y, my) + 1.6, bst.z], [mx, my + 0.8, mz], 55); return { n: fs.length, bodies: g.npcs.bodies.filter((b) => b.who).map((b) => (b.folk.e ? b.folk.e.state : 'paddler')) };
      }, [c, h]); log('camp at', h, n); await take(`camp-${Math.round(h)}`);
    }
  }
  check('no page errors', errs === 0, { errs });
} catch (e) { log('FAILED', e.stack || String(e)); code = 1; await P.screenshot({ path: path.join(OUT, 'failed.jpg'), type: 'jpeg' }).catch(() => {}); }
await b.close(); process.exit(code);
