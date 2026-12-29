// The animation pass in the game itself (the lab, run.mjs, has the figures alone): Moose Lake (ep 25), 11 July 2026.
//   APP=http://localhost:5222 node scripts/anim/game.mjs --out docs/build/anim
// Measured, a frame at a time at 60 a second: the player from outside, walking, turned 120 degrees by the look, hopping on
// the move (the largest turn of the drawn body in a frame, bones' largest jerk); the eye from inside over the same; a
// pair in the store talking (how far each faces off the other); the critters' and the store people's largest turn in a
// frame. Prints one JSON line a scene; a strip of frames each (game-*.jpg).
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { launch, openGame, seasonAt, step, log } from '../gl-e-lib.mjs';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('out', 'docs/build/anim')); mkdirSync(OUT, { recursive: true });
const browser = await launch(), page = await openGame(browser, { quiet: true, width: 960, height: 600 });
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
const out = {}, put = (k, v) => { out[k] = v; log(k, JSON.stringify(v)); };
await seasonAt(page, { ep: 25, year: 2026, doy: 192, hours: 13 });
await step(page, 60);
await page.evaluate(() => {
  const g = window.__game, T = g.THREE, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), D = 180 / Math.PI;
  const NAMES = ['pelvis', 'chest', 'head', 'armL', 'armR', 'foreL', 'foreR', 'thighL', 'thighR', 'shinL', 'shinR'];
  const strip = document.createElement('canvas'); window.__A = { wrap, D };
  // run n frames, on(i) before each; the strip takes a frame every `every`, the middle of the view
  window.__A.film = (n, on, every, W = 240, H = 300) => {
    const c = strip.getContext('2d'), k = Math.floor(n / every); strip.width = W * k; strip.height = H;
    const b = g.canoe.figure.bones, q = new T.Quaternion(), pq = {}, ps = {}; let yaw = null, dy = 0, yawMax = 0, accMax = 0, jerk = 0, jb = '', eye = null, ev = null, eyeMax = 0, eyeJerk = 0;
    for (let i = 0; i < n; i++) {
      on(i); g.step(1 / 60, 1);
      const y = g.canoe.rig.rotation.y; if (yaw !== null) { const d = wrap(y - yaw) * D; yawMax = Math.max(yawMax, Math.abs(d)); accMax = Math.max(accMax, Math.abs(d - dy)); dy = d; } yaw = y;
      for (const m of NAMES) { if (!b[m]) continue; b[m].getWorldQuaternion(q); if (pq[m]) { const w = q.clone().multiply(pq[m].clone().invert()); if (w.w < 0) w.set(-w.x, -w.y, -w.z, -w.w); const v = new T.Vector3(w.x, w.y, w.z).multiplyScalar(2 * D); if (ps[m]) { const j = v.distanceTo(ps[m]); if (j > jerk) { jerk = j; jb = `${m}@${i}`; } } ps[m] = v; } pq[m] = q.clone(); }
      const e = g.camera.position.clone(); if (eye) { const v = e.clone().sub(eye); eyeMax = Math.max(eyeMax, v.length()); if (ev) eyeJerk = Math.max(eyeJerk, v.distanceTo(ev)); ev = v; } eye = e;
      if (i % every === every - 1) { const cv = g.renderer.domElement, s = cv.height / H * 0.8, w = W * s, h = H * s; c.drawImage(cv, (cv.width - w) / 2, (cv.height - h) * 0.55, w, h, W * Math.floor(i / every), 0, W, H); }
    }
    const r = (x) => +x.toFixed(3);
    return { m: { yawStep: r(yawMax), yawAcc: r(accMax), jerk: r(jerk), at: jb, eyeStep: r(eyeMax), eyeJerk: r(eyeJerk) }, img: strip.toDataURL('image/jpeg', 0.85) };
  };
  window.__A.keys = new Set();
  const I = g.player.input, H0 = I.held.bind(I), P0 = I.pressed.bind(I); I.held = (...c) => c.some((x) => window.__A.keys.has(x)) || H0(...c);
  I.pressed = (...c) => { if (window.__A.tap && c.includes(window.__A.tap)) { window.__A.tap = null; return true; } return P0(...c); };
});
const save = (k, r) => { writeFileSync(path.join(OUT, `game-${k}.jpg`), Buffer.from(r.img.split(',')[1], 'base64')); put(k, r.m); };
try {
  // open ground to walk on: the store's yard, away from its door
  const spot = await page.evaluate(() => {
    const g = window.__game, p = g.player, T = g.tiles; let best = null;
    for (let a = 0; a < 6.28; a += 0.2) for (const r of [14, 20, 28, 36]) {
      const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; if (g.world.shoreAt(x, z) < 6) continue;
      for (let h = 0; h < 6.28; h += 0.4) { let s = 0; for (let d = 0; d < 13; d += 1) { const X = x + Math.cos(h) * d, Z = z - Math.sin(h) * d; s += T.treesNear(X, Z, 1.6).length * 3 + Math.abs(T.groundAt(X + 0.5, Z) - T.groundAt(X - 0.5, Z)) + (g.world.shoreAt(X, Z) < 3 ? 9 : 0); } if (!best || s < best.s) best = { s, x, z, h }; }
    } return best;
  });
  put('spot', spot);
  const stand = (mode) => page.evaluate(({ s, mode }) => { const g = window.__game, p = g.player, ch = g.chase, K = window.__A.keys; K.clear(); if (g.outfitter.open) g.outfitter.hide(); p.x = s.x; p.z = s.z; p.heading = s.h; p.foot = null; p.speed = 0; ch.setMode(mode); ch.viewYaw = ch.forwardYaw = s.h; ch.snap(); g.step(1 / 60, 90); }, { s: spot, mode });
  for (const mode of ['third', 'first']) {
    await stand(mode);
    save(`walk-${mode}`, await page.evaluate(() => { const K = window.__A.keys; return window.__A.film(120, (i) => { if (i === 10) K.add('KeyW'); if (i === 100) K.clear(); }, 10); }));
    await stand(mode);
    save(`look-${mode}`, await page.evaluate(() => { const ch = window.__game.chase; Object.defineProperty(ch, 'footLook', { value: true, configurable: true, writable: true }); const y0 = ch.viewYaw; const r = window.__A.film(80, (i) => { const k = Math.min(1, Math.max(0, (i - 10) / 14)); ch.viewYaw = ch.forwardYaw = y0 + 2.09 * k * k * (3 - 2 * k); }, 7); delete ch.footLook; return r; }));
    await stand(mode);
    save(`hop-${mode}`, await page.evaluate(() => { const K = window.__A.keys; return window.__A.film(120, (i) => { if (i === 2) { K.add('KeyW'); K.add('ShiftLeft'); } if (i === 50) window.__A.tap = 'Space'; }, 10); }));
    await page.evaluate(() => window.__A.keys.clear());
  }
  // the store's people and the animals over half a minute, you standing in the yard
  await stand('third');
  const crowd = await page.evaluate(() => {
    const g = window.__game, { wrap, D } = window.__A, C = g.critters, last = new Map(), o = { people: 0, who: '', critters: 0, kind: '', seen: 0, bodies: 0 };
    for (let i = 0; i < 1500; i++) {
      if (C && i % 240 === 120) for (const a of C.list) if (Math.hypot(a.x - g.player.x, a.z - g.player.z) < 90) C.flee(a, a.x + Math.cos(a.heading), a.z - Math.sin(a.heading), false);
      g.step(1 / 60, 1);
      const see = (k, y, f, w) => { const l = last.get(k); if (l && l.i === i - 1) { const d = Math.abs(wrap(y - l.y)) * D; if (d > o[f]) { o[f] = d; o[f === 'people' ? 'who' : 'kind'] = w; } } last.set(k, { y, i }); };
      for (const b of g.npcs.bodies) if (b.who && !b.lent && b.rig && b.group.visible) { o.bodies = Math.max(o.bodies, g.npcs.bodies.filter((q) => q.who).length); see(`${b.pid && b.pid.key || b.pid}`, b.rig.rotation.y, 'people', b.who.person.name); }
      if (C) for (const a of C.list) { o.seen = Math.max(o.seen, C.list.length); const near = !a.hide && !a.d.air && a.state !== 'climb' && Math.hypot(a.x - g.player.x, a.z - g.player.z) < 60; if (near && (a.dh !== undefined || !('dh' in a))) see(a.id, a.dh ?? a.heading, 'critters', `${a.kind} ${a.state}`); }
    } return o;
  });
  put('crowd', crowd);
  // two in the store set talking: how far each looks and stands off the other, before and 3 s in
  put('pair', await page.evaluate(() => {
    const g = window.__game, N = g.npcs, { wrap, D } = window.__A, b2 = N.bodies.filter((b) => b.who && !b.lent && !b.who.person.keeper && b.rig && b.group.visible);
    let best = null; for (const a of b2) for (const b of b2) { if (a === b) continue; const A = a.who.person.figs[a.who.fig], B = b.who.person.figs[b.who.fig]; if (A.path || B.path || A.spec.pose === 'sit') continue; const d = Math.hypot(A.x - B.x, A.z - B.z), off = Math.abs(wrap(Math.atan2(-(B.z - A.z), B.x - A.x) - a.rig.rotation.y)); if (d < 5 && off > 0.8 && (!best || d < best.d)) best = { a, b, A, B, d }; }
    if (!best) return null; const { a, b, A, B, d } = best, V = new g.THREE.Vector3(), off = (r, P, Q) => { r.fig.bones.head.getWorldDirection(V); const f = new g.THREE.Vector3(1, 0, 0).applyQuaternion(r.fig.bones.head.getWorldQuaternion(new g.THREE.Quaternion())); return +(Math.abs(wrap(Math.atan2(-(Q.z - P.z), Q.x - P.x) - Math.atan2(-f.z, f.x))) * D).toFixed(0); };
    const before = [off(a, A, B), off(b, B, A)]; const until = N.clock + 10; A.chat = { to: B, until }; B.chat = { to: A, until }; g.step(1 / 60, 180); return { d: +d.toFixed(2), before, after: [off(a, A, B), off(b, B, A)] };
  }));
} finally { put('errors', errs); writeFileSync(path.join(OUT, 'game.json'), JSON.stringify(out, null, 1)); await browser.close(); }
