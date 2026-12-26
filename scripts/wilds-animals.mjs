// The animals looked at: each still (beside the Unity game's own figure, where that one was not taken over) and alive on the
// lake, then what a frame costs with them out. One browser, the loop stopped and stepped by hand.
//   node scripts/wilds-animals.mjs --map small --set still,live,cost --out out-animals
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const APP = process.env.APP || 'http://localhost:5323';
const OUT = path.resolve(arg('out', 'out-animals')), SETS = arg('set', 'still,live,cost').split(','), MAP = arg('map', 'small');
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
  await P.evaluate(() => { window.__show([], { dist: 4 }); window.__game.advance(1 / 60, 120); }); await sleep(3000);
  await P.evaluate(async () => {
    const g = window.__game, T = g.THREE, F = await import('/src/fauna-models.js'), K = await import('/src/fauna-kit.js'), C = await import('/src/critters.js'), mat = g.fauna.materials.solid;
    // the Unity game's figures (Wildlife/Figures.cs), the four not taken over: lofts of a few sides and flat sheets
    const V = (x, y, z) => new T.Vector3(x, y, z), hex = (h) => new T.Color(h);
    const R = (z, y, rx, ry, top, side = top, bot = top) => ({ c: V(0, y, z), rx, ry, top, side, bot });
    class Fig {
      constructor() { this.p = []; this.c = []; this.sheet = []; }
      tri(a, b, c, col, s = 0) { this.p.push(a, b, c); this.c.push(col, col, col); this.sheet.push(s); return this; }
      quad(a, b, c, d, col) { return this.tri(a, b, c, col).tri(a, c, d, col); }
      loft(n, roll, c0, c1, r, bent) {
        const m = r.length, ax = r[m - 1].c.clone().sub(r[0].c).normalize(), P = r.map((q, i) => { const t = bent ? r[Math.min(i + 1, m - 1)].c.clone().sub(r[Math.max(i - 1, 0)].c).normalize() : ax, hint = Math.abs(t.y) > 0.9 ? V(0, 0, 1) : V(0, 1, 0), right = hint.clone().cross(t).normalize(), up = t.clone().cross(right); return Array.from({ length: n }, (_, k) => { const a = (roll + 360 * k / n) * Math.PI / 180; return q.c.clone().addScaledVector(right, Math.cos(a) * q.rx).addScaledVector(up, Math.sin(a) * q.ry); }); });
        for (let i = 0; i + 1 < m; i++) for (let k = 0; k < n; k++) { const s = Math.sin((roll + 360 * (k + 0.5) / n) * Math.PI / 180), k1 = (k + 1) % n; this.quad(P[i][k], P[i][k1], P[i + 1][k1], P[i + 1][k], hex(s > 0.55 ? r[i].top : s < -0.55 ? r[i].bot : r[i].side)); }
        for (let k = 0; k < n; k++) { const k1 = (k + 1) % n; if (c0) this.tri(r[0].c, P[0][k1], P[0][k], hex(r[0].side)); if (c1) this.tri(r[m - 1].c, P[m - 1][k], P[m - 1][k1], hex(r[m - 1].side)); }
        return this;
      }
      tube(a, b, ra, rb, n, col) { const q = (c, r) => ({ c, rx: r, ry: r, top: col, side: col, bot: col }); return this.loft(n, n === 4 ? 45 : 0, true, true, [q(a, ra), q(b, rb)]); }
      fan(col, c, ...rim) { rim.forEach((p, k) => this.tri(c, p, rim[(k + 1) % rim.length], hex(col), 1)); return this; }
      poly(col, ...p) { for (let k = 1; k + 1 < p.length; k++) this.tri(p[0], p[k], p[k + 1], hex(col), 1); return this; }
      mesh() { // x across, z ahead there; x ahead, z across here (a mirror: the winding turns)
        const pos = [], nor = [], cc = [], fn = [], at = new Map(), key = (p) => `${p.x.toFixed(4)},${p.y.toFixed(4)},${p.z.toFixed(4)}`, W = (p) => V(p.z, p.y, p.x), n = this.p.length / 3;
        for (let t = 0; t < n; t++) { const [a, b, c] = [0, 1, 2].map((k) => W(this.p[t * 3 + k])); let q = c.clone().sub(a).cross(b.clone().sub(a)); fn.push(q); if (!this.sheet[t]) for (const p of [a, b, c]) { const k = key(p); at.set(k, [...(at.get(k) || []), t]); } }
        // (a loft's faces may turn either way round after the mirror: turn them all out from their own loft's middle by the first one)
        for (let t = 0; t < n; t++) for (const s of this.sheet[t] ? [1, -1] : [1]) for (const k of s > 0 ? [0, 2, 1] : [0, 1, 2]) {
          const p = W(this.p[t * 3 + k]), N = fn[t].clone().normalize().multiplyScalar(s);
          if (!this.sheet[t]) { const sum = V(0, 0, 0); for (const o of at.get(key(p))) if (fn[o].clone().normalize().dot(N) > 0.574) sum.add(fn[o]); N.copy(sum.normalize()); }
          pos.push(p.x, p.y + (this.sheet[t] ? s * 0.0006 : 0), p.z); nor.push(N.x, N.y, N.z); const c = this.c[t * 3]; cc.push(c.r, c.g, c.b);
        }
        const G = new T.BufferGeometry(); for (const [k, l, m] of [['position', pos, 3], ['normal', nor, 3], ['color', cc, 3]]) G.setAttribute(k, new T.Float32BufferAttribute(l, m));
        const pat = new Float32Array(pos.length / 3 * 4); for (let i = 3; i < pat.length; i += 4) pat[i] = 1; G.setAttribute('aPat', new T.BufferAttribute(pat, 4)); return new T.Mesh(G, mat);
      }
    }
    const UN = {
      eagle() {
        const f = new Fig(), br = 0x3b2b20, dk = 0x2a1f18, mid = 0x4a372a, wh = 0xf4f1e8, ye = 0xe9b233;
        f.loft(6, 0, true, false, [R(-0.34, 0, 0.06, 0.05, br), R(-0.14, -0.01, 0.125, 0.11, br, mid, dk), R(0.08, 0, 0.14, 0.125, br, mid, dk), R(0.26, 0.03, 0.09, 0.09, br)]).loft(6, 0, false, false, [R(0.22, 0.03, 0.085, 0.085, wh), R(0.36, 0.05, 0.075, 0.075, wh), R(0.45, 0.04, 0.05, 0.055, wh)]).loft(4, 45, false, true, [R(0.44, 0.035, 0.035, 0.04, ye), R(0.54, 0.015, 0.026, 0.034, ye), R(0.565, -0.045, 0.006, 0.01, ye)], true);
        f.fan(wh, V(0, 0, -0.44), V(-0.06, 0, -0.28), V(0.06, 0, -0.28), V(0.17, 0, -0.58), V(0.09, 0, -0.66), V(-0.09, 0, -0.66), V(-0.17, 0, -0.58));
        for (const s of [-1, 1]) {
          const W = (x, z, y = 0.05) => V(s * x, y, z); f.poly(br, W(0.12, 0.2), W(0.58, 0.24), W(0.58, -0.18), W(0.12, -0.16)).poly(dk, W(0.12, -0.02, 0.051), W(0.58, 0, 0.051), W(0.58, -0.18, 0.051), W(0.12, -0.16, 0.051));
          f.fan(dk, W(0.8, 0.03), W(0.58, 0.24), W(0.92, 0.22), W(1.13, 0.17), W(1.02, 0.1), W(1.17, 0.06), W(1.03, 0), W(1.15, -0.06), W(1, -0.1), W(1.08, -0.17), W(0.9, -0.2), W(0.58, -0.18));
          f.tube(V(s * 0.06, -0.09, -0.1), V(s * 0.06, -0.22, -0.06), 0.03, 0.02, 4, mid).tube(V(s * 0.06, -0.24, -0.08), V(s * 0.06, -0.24, 0.05), 0.03, 0.03, 4, ye);
        }
        return f.mesh();
      },
      flier(kind) {
        const f = new Fig(), g = kind === 'gull', bo = g ? 0xf6f4ee : 0x17181e, be = g ? bo : 0x111217, wi = g ? 0xa9b1ba : 0x1c1e2a, tip = g ? 0x1d1f25 : 0x111217, bk = g ? 0xe9b233 : 0x0d0e12, sp = g ? 0.64 : 0.62, ch = g ? 0.15 : 0.2, L = g ? 0.48 : 0.56, h = 0.06; void tip;
        f.loft(6, 0, true, false, [R(-L * 0.5, 0, 0.03, 0.025, bo), R(-L * 0.2, -0.005, 0.075, 0.068, bo, bo, be), R(L * 0.12, 0, 0.085, 0.078, bo, bo, be), R(L * 0.34, 0.02, h, h, bo)]).loft(6, 0, false, false, [R(L * 0.34, 0.02, h, h, bo), R(L * 0.46, 0.03, h * 0.9, h * 0.9, bo), R(L * 0.54, 0.025, h * 0.55, h * 0.6, bo)]).loft(4, 45, false, true, [R(L * 0.53, 0.022, 0.022, g ? 0.022 : 0.03, bk), R(L * 0.72, 0.005, 0.006, 0.008, bk)]);
        if (g) f.fan(bo, V(0, 0, -L * 0.6), V(-0.035, 0, -L * 0.42), V(0.035, 0, -L * 0.42), V(0.1, 0, -L * 0.74), V(0, 0, -L * 0.78), V(-0.1, 0, -L * 0.74)); else f.fan(bo, V(0, 0, -L * 0.62), V(-0.035, 0, -L * 0.42), V(0.035, 0, -L * 0.42), V(0.1, 0, -L * 0.78), V(0, 0, -L * 0.98), V(-0.1, 0, -L * 0.78));
        for (const s of [-1, 1]) {
          const W = (x, z) => V(s * x, 0.03, z * ch), a = sp * 0.55;
          if (g) { f.tube(V(s * 0.03, -0.06, -0.03), V(s * 0.03, -0.19, 0), 0.012, 0.01, 4, bk); f.poly(wi, W(0.07, 0.55), W(a, 0.75), W(sp * 0.82, 0.45), W(sp * 0.82, -0.1), W(a, -0.4), W(0.07, -0.45)).poly(tip, W(sp * 0.82, 0.45), W(sp, 0.05), W(sp * 0.82, -0.1)); }
          else f.fan(wi, W(sp * 0.5, 0), W(0.07, 0.55), W(a, 0.7), W(sp * 0.86, 0.55), W(sp, 0.32), W(sp * 0.9, 0.12), W(sp * 1.02, -0.05), W(sp * 0.88, -0.22), W(sp * 0.94, -0.42), W(a, -0.55), W(0.07, -0.45));
        }
        return f.mesh();
      },
      heron() {
        const f = new Fig(), bl = 0x6f8499, sl = 0x53677c, pa = 0xb6b2aa, wh = 0xf1eee6, k = 0x23252b, bi = 0xe0a030, le = 0x5a5546;
        f.loft(6, 0, true, true, [R(-0.36, 0.6, 0.03, 0.03, sl), R(-0.18, 0.67, 0.1, 0.09, bl, sl, pa), R(0.04, 0.76, 0.125, 0.12, bl, sl, pa), R(0.2, 0.84, 0.08, 0.085, bl, bl, pa)]).poly(sl, V(-0.08, 0.7, -0.2), V(0.08, 0.7, -0.2), V(0.05, 0.56, -0.46), V(-0.05, 0.56, -0.46));
        f.loft(4, 45, false, false, [R(0.18, 0.82, 0.06, 0.065, pa), R(0.33, 0.98, 0.036, 0.04, pa), R(0.36, 1.12, 0.03, 0.032, pa)], true).loft(4, 45, false, false, [R(0.36, 1.12, 0.03, 0.032, pa), R(0.3, 1.26, 0.028, 0.03, pa), R(0.26, 1.36, 0.03, 0.032, wh)], true);
        f.loft(4, 45, true, false, [R(0.22, 1.375, 0.03, 0.03, k, wh, wh), R(0.3, 1.385, 0.036, 0.036, k, wh, wh), R(0.37, 1.375, 0.026, 0.026, bi), R(0.58, 1.36, 0.004, 0.004, bi)]).poly(k, V(0, 1.41, 0.26), V(0, 1.4, 0.2), V(0, 1.33, 0.04));
        for (const s of [-1, 1]) f.tube(V(s * 0.05, 0.66, -0.04), V(s * 0.05, 0.34, -0.02), 0.02, 0.013, 4, le).tube(V(s * 0.05, 0.34, -0.02), V(s * 0.05, 0, -0.04), 0.013, 0.011, 4, le).poly(le, V(s * 0.05, 0.005, -0.08), V(s * 0.11, 0.005, 0.07), V(s * -0.01, 0.005, 0.07));
        return f.mesh();
      },
    };
    // ours, put together as the game puts them
    const I = new T.Matrix4(), part = (S, geo, o = [0, 0, 0], r = [0, 0, 0], ord = 'XYZ', sc = [1, 1, 1]) => { const m = new T.Mesh(geo, mat); m.matrixAutoUpdate = false; K.partMatrix(m.matrix, I, ...o, ...r, ord, ...sc); m.castShadow = m.receiveShadow = true; S.add(m); return m; };
    const L = F.loonModels(), B = F.beaverModels(), M = F.mooseModels(), E = F.eagleModels(), G = F.gullModels(), V9 = F.ravenModels(), NECK = [0.27, 0, 0];
    const O = window.__ours = {
      loon(o = {}) { const S = new T.Group(); part(S, L.body); part(S, L.head, NECK, [0, o.yaw || 0, o.peer ? -1.05 : 0], 'YZX'); if (o.flap !== undefined) { part(S, L.wingR, [0.02, 0.03, 0.12], [-o.flap, 0.2, 0]); part(S, L.wingL, [0.02, 0.03, -0.12], [o.flap, -0.2, 0]); } return S; },
      chick() { const S = new T.Group(); part(S, L.chick); return S; },
      beaver(t = 0) { const S = new T.Group(); part(S, B.body); part(S, B.tail, F.BEAVER_TAIL || [-0.33, -0.1, 0], [0, 0, t]); return S; },
      moose(bull, o = {}) { const S = new T.Group(); part(S, M.body); part(S, bull ? M.bull : M.cow, [F.MOOSE.neck[0], F.MOOSE.neck[1], 0], [0, o.yaw || 0, o.head ?? -0.12], 'YZX'); F.MOOSE.legs.forEach((l, k) => part(S, (k > 1 && M.hind) || M.leg, l, [0, 0, Math.sin(([0.25, 0.75, 0, 0.5][k] + 0.1) * Math.PI * 2) * (o.walk ? 0.32 : 0)])); return S; },
      bird(m, z, f = -0.15) { const S = new T.Group(); part(S, m.body); part(S, m.wingR, z, [f, 0, 0]); part(S, m.wingL, [z[0], z[1], -z[2]], [-f, 0, 0]); return S; },
      eagle() { return O.bird(E, [0.03, 0.04, 0.1]); }, gull() { return O.bird(G, [0.02, 0.035, 0.07]); }, raven() { return O.bird(V9, [0.02, 0.035, 0.08]); },
      heron() { const S = new T.Group(), P = g.critters.pool('heron'), h = P.m.hip; for (const k of ['body', 'head', 'legs']) if (P.m[k]) part(S, P.m[k], [0, h, 0]); return S; },
      fish() { const S = new T.Group(); part(S, F.fishModel()); return S; },
      dead(k) { const S = new T.Group(); part(S, C.whole(k)); return S; },
      bear() { if (!g.bear.body) g.bear.build(); const S = g.bear.group.clone(true); S.visible = true; S.position.set(0, 0, 0); S.rotation.set(0, 0, 0); return S; },
    };
    window.__unity = { eagle: UN.eagle, gull: () => UN.flier('gull'), raven: () => UN.flier('raven'), heron: UN.heron };
    window.__tris = () => { let n = 0; window.__set.traverse((o) => { if (o.isMesh) n += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; }); return n; };
    // put a camera by a living thing: at `dist` from (x, y, z), `yaw` round it from its heading
    window.__near = (x, y, z, h, o) => { const a = h + (o.yaw ?? 1.2); g.chase.focus = { pos: new T.Vector3(x + Math.cos(a) * o.dist, y + (o.height ?? 0.4), z - Math.sin(a) * o.dist), look: new T.Vector3(x, y + (o.look ?? 0), z) }; g.chase.first = true; g.camera.fov = o.fov || 35; g.camera.updateProjectionMatrix(); };
  });
  if (SETS.includes('still')) {
    const STILL = [
      ['loon-1-side', "[[O.loon(),0,0]]", { dist: 1.9, height: 0.35, yaw: 0.25, look: 0.12 }], ['loon-2-back', "[[O.loon({yaw:.5}),0,0]]", { dist: 1.9, height: 1.0, yaw: 2.4, look: 0.1 }], ['loon-3-front', "[[O.loon({yaw:-.4}),0,0]]", { dist: 1.7, height: 0.3, yaw: 1.2, look: 0.12 }],
      ['loon-4-flap-peer', "[[O.loon({flap:.7}),-.5,.1],[O.loon({peer:1}),.6,-.2]]", { dist: 3, height: 0.5, yaw: 0.5 }], ['chick', "[[O.chick(),0,0]]", { dist: 0.55, height: 0.12, yaw: 0.4, look: 0.03 }],
      ['beaver-1', "[[O.beaver(),0,0]]", { dist: 1.9, height: 0.5, yaw: 0.35, look: -0.05 }], ['beaver-2-slap', "[[O.beaver(1.6),0,0]]", { dist: 1.9, height: 0.4, yaw: -0.5, look: 0 }], ['beaver-3-front', "[[O.beaver(),0,0]]", { dist: 1.3, height: 0.35, yaw: 1.2, look: -0.03 }],
      ['moose-1-bull', "[[O.moose(1),0,-1.6]]", { dist: 6.2, height: 0.6, yaw: 0.3, look: -0.2 }], ['moose-2-cow', "[[O.moose(0,{walk:1}),0,-1.6]]", { dist: 6.2, height: 0.6, yaw: 0.3, look: -0.2 }], ['moose-3-front', "[[O.moose(1,{yaw:.4}),0,-1.6]]", { dist: 5.6, height: 0.8, yaw: 1.15, look: 0 }], ['moose-4-feed', "[[O.moose(1,{head:-1.05}),0,-1.6]]", { dist: 6.2, height: 0.6, yaw: 0.6, look: -0.4 }], ['moose-5-face', "[[O.moose(0),-1.7,-1.6]]", { dist: 2.6, height: 0.3, yaw: 0.7, look: 0.1 }], ['moose-6-back', "[[O.moose(1),0,-1.6]]", { dist: 6.2, height: 1.4, yaw: 3.9, look: -0.1 }],
      ['fish', "[[O.fish(),0,0]]", { dist: 0.75, height: 0.12, yaw: 0.3 }], ['bear', "[[O.bear(),0,-.6]]", { dist: 3.4, height: 0.5, yaw: 0.45, look: -0.1 }],
      ...['eagle', 'gull', 'raven'].flatMap((k) => { const s = k === 'eagle' ? 1 : 0.62; return [[`${k}-1-above`, `[[O.${k}(),0,${0.42 * s}],[U.${k}(),0,${-0.42 * s}]]`, { dist: 3.8 * s, height: 1.7 * s, yaw: 0.6 }], [`${k}-2-below`, `[[O.${k}(),${-0.1 * s},${0.5 * s}],[U.${k}(),${0.1 * s},${-0.45 * s}]]`, { dist: 3.8 * s, height: -1.5 * s, yaw: 0.9, up: 4 }]]; }),
      ['heron-1', "[[O.heron(),-.45,-.6],[U.heron(),.35,-.6]]", { dist: 2.9, height: 0.3, yaw: 0.35, look: 0.05 }],
      ['dead', "[[O.dead('loon'),-.9,.3],[O.dead('beaver'),.5,.3],[O.dead('eagle'),-.9,-.5],[O.dead('raven'),0,-.5],[O.dead('gull'),.7,-.5]]", { dist: 3.6, height: 1.6, yaw: 0 }], ['dead-moose', "[[O.dead('moose'),0,0]]", { dist: 6.2, height: 3, yaw: 0.3 }],
    ];
    for (const [name, list, o] of STILL) { log(name, await P.evaluate(([list, o]) => { const O = window.__ours, U = window.__unity; window.__show(new Function('O', 'U', `return ${list}`)(O, U), o); return window.__tris(); }, [list, o])); await take(`still-${name}`); }
  }
  if (SETS.includes('live')) {
    await P.evaluate(() => { window.__show([], { dist: 4 }); window.__float(); });
    const live = async (name, setup, arg, o, want) => { const r = await P.evaluate(async ([setup, arg, o]) => { const g = window.__game, fn = new Function('g', 'arg', `return (async () => { ${setup} })()`), a = await fn(g, arg); if (!a || a.fail) return a || { fail: 'nothing' }; window.__near(a.x, a.y, a.z, a.h, o); return { x: +a.x.toFixed(1), y: +a.y.toFixed(2), z: +a.z.toFixed(1), state: a.state, more: a.more }; }, [setup, arg, o]); log(name, r); if (want) bad(name, !r.fail && (want === true || want.test(r.state)), r); if (!r.fail) await take(`live-${name}`, true); };
    const LOON = "const L=g.loons, l=L.loons[0], at=()=>({x:l.x,y:L.levelOf(l),z:l.z,h:l.heading,state:l.state});";
    await live('loon-1-pair', LOON + "for(const q of L.loons) if(q.chick===0) q.chick=-1; l.chick=0; L.chicks[0].parent=0; L.force('chick'); g.advance(1/60,90); return at();", 0, { dist: 3.2, height: 0.7, yaw: 1.3, look: 0.1 }, /swim/);
    await live('loon-2-flap', LOON + "l.state='flap'; l.t=0; g.advance(1/60,60); return at();", 0, { dist: 3.4, height: 0.6, yaw: 1.0, look: 0.2 }, /flap/);
    await live('loon-3-run', LOON + "g.advance(1/60,240); L.startRun(l,true); g.advance(1/60,110); return at();", 0, { dist: 3.6, height: 0.7, yaw: 1.2, look: 0.1 }, /run/);
    await live('loon-4-dive', LOON + "l.state='swim'; l.t=0; g.advance(1/60,10); L.startDive(l,NaN,NaN,false); g.advance(1/60,22); return at();", 0, { dist: 3, height: 0.6, yaw: 1.3, look: 0 }, /dive/);
    const BEAV = "const Q=g.fauna.beavers, b=Q.list.find((q)=>q.lodge&&q.state!=='home')||Q.list[0], at=()=>({x:b.x,y:b.lodge?b.lodge.level:g.fauna.levelRef,z:b.z,h:b.heading,state:b.state});";
    await live('beaver-1-swim', "const r=g.fauna.force('beaver'); g.advance(1/60,60);" + BEAV + "return typeof r==='string'&&/no /.test(r)?{fail:r}:at();", 0, { dist: 2.4, height: 0.7, yaw: 1.2 });
    await live('beaver-2-slap', BEAV + "if(!b.lodge) return {fail:'no lodge'}; b.state='slap'; b.t=0; g.advance(1/60,16); return at();", 0, { dist: 2.6, height: 0.6, yaw: 2.0 });
    const MOO = "const Q=g.fauna.moose, m=Q.list[0], at=()=>({x:m.x,y:g.world.heightAt(m.x,m.z),z:m.z,h:m.heading,state:m.state,more:{bull:m.bull,head:+m.head.toFixed(2),n:Q.list.filter((q)=>q.alive).length}});";
    await live('moose-1-feed', MOO + "window.__float(); let r; for(let k=0;k<12;k++){ r=g.fauna.force('moose'); if(typeof r==='object'&&r.bull) break; } if(typeof r==='string') return {fail:r}; m.hold=99; g.advance(1/60,120); return at();", 0, { dist: 7.5, height: 1.8, yaw: 1.2, look: 1.1 }, /feed/);
    await live('moose-2-chew', MOO + "if(!m.alive) return {fail:'none'}; m.state='chew'; m.t=0; m.hold=99; g.advance(1/60,150); return at();", 0, { dist: 7.5, height: 1.8, yaw: 0.8, look: 1.2 }, /chew/);
    await live('moose-3-walk', MOO + "if(!m.alive) return {fail:'none'}; m.state='leave'; m.t=0; g.advance(1/60,300); return at();", 0, { dist: 8, height: 2, yaw: 1.4, look: 1.1 }, /leave/);
    await live('moose-4-cow', MOO + "m.alive=false; window.__float(); let r; for(let k=0;k<20;k++){ r=g.fauna.force('moose'); if(typeof r==='object'&&!r.bull) break; } if(typeof r==='string') return {fail:r}; m.hold=99; m.state='chew'; m.t=0; g.advance(1/60,120); return at();", 0, { dist: 8, height: 1.9, yaw: 1.3, look: 1 }, /chew/);
    const BIRD = (l) => `const b=g.fauna.birds.${l}, at=()=>({x:b.x,y:b.y,z:b.z,h:b.heading,state:b.state});`;
    await live('eagle-1-soar', BIRD('eagles[0]') + "g.fauna.force('eagle-soar'); g.advance(1/60,120); return at();", 0, { dist: 5, height: 1.4, yaw: 1.0 }, /soar/);
    await live('eagle-2-perch', BIRD('eagles[0]') + "const r=g.fauna.force('eagle-perch'); g.advance(1/60,5); return typeof r==='string'?{fail:r}:at();", 0, { dist: 3, height: 0.3, yaw: 0.7 });
    await live('gull-1', BIRD('gulls[0]') + "const r=g.fauna.force('gulls'); g.advance(1/60,5); return typeof r==='string'?{fail:r}:at();", 0, { dist: 2.2, height: 0.3, yaw: 0.9 });
    await live('raven-1', BIRD('raven') + "g.fauna.force('raven'); g.advance(1/60,60); return at();", 0, { dist: 3, height: 0.5, yaw: 1.0 }, true);
    await live('fish-jump', "const F=g.fauna.fish; window.__float(); const r=g.fauna.force('fish-jump'); if(typeof r==='string') return {fail:r}; const j=F.jumps.find((q)=>q.t>=0); g.advance(1/60,Math.round(j.dur*18)); const u=j.t/j.dur; return {x:j.x+j.dx*j.len*u,y:j.y+4*j.h*u*(1-u)-.1,z:j.z+j.dz*j.len*u,h:Math.atan2(-j.dz,j.dx),state:'jump'};", 0, { dist: 2.2, height: 0.3, yaw: 1.4 }, /jump/);
  }
  if (SETS.includes('cost')) log('cost', await P.evaluate(() => {
    const g = window.__game, i = g.renderer.info; window.__show([], { dist: 4 }); window.__float(); const run = () => { const ms = []; for (let k = 0; k < 7; k++) { const t = performance.now(); g.step(1 / 60, 60); ms.push((performance.now() - t) / 60); } ms.sort((a, b) => a - b); return { ms: +ms[3].toFixed(2), from: +ms[0].toFixed(2), to: +ms[6].toFixed(2), calls: i.render.calls, tris: i.render.triangles }; };
    const still = run(); g.loons.force('chick'); g.fauna.force('moose'); g.fauna.force('beaver'); g.fauna.force('gulls'); g.fauna.force('eagle-soar'); g.step(1 / 60, 30); const out = run(), s = g.fauna.stats;
    return { still, out, animals: { calls: s.calls, tris: s.tris, moose: s.moose, beaver: s.beaver, birds: s.birds }, programs: i.programs.length };
  }));
  bad('no page errors', errs === 0, { errs });
} catch (e) { log('FAILED', e.stack || String(e)); code = 1; await P.screenshot({ path: path.join(OUT, 'failed.jpg'), type: 'jpeg' }).catch(() => {}); }
await b.close(); process.exit(code);
