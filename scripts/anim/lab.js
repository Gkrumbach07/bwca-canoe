// The animation lab: the player's canoe rig (src/canoe.js) and the people the game drives (src/actors.js) on a flat
// ground with a half-metre grid, no world and no game: each motion scripted as player.js writes the state, measured
// every frame and shown as a contact sheet. scripts/anim/run.mjs drives it headless.
//   lab.run(name) -> { m (the numbers), sheet (a PNG data URL) }
import * as THREE from 'three';
import { buildCanoeRig } from '/src/canoe.js';
import { Actors } from '/src/actors.js';
import * as poses from '/src/poses.js';

const W = 200, H = 230, COLS = 12;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H); renderer.shadowMap.enabled = true; document.body.append(renderer.domElement);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const seedOf = () => { let s = 0x9e3779b9; return () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

function stage(water) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0xb9c6cf);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x99958a, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(3, 8, 5); scene.add(sun);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshLambertMaterial({ color: water ? 0x4b7183 : 0x9aa37c, transparent: water, opacity: water ? 0.72 : 1 }));
  floor.rotation.x = -Math.PI / 2; scene.add(floor);
  const grid = new THREE.GridHelper(200, 400, 0x333333, 0x6a705a); grid.position.y = 0.004; if (!water) scene.add(grid);
  return scene;
}

// ---- the player's rig, driven as player.js updateFoot / updatePaddle write it
function playerRig(scene) {
  const c = buildCanoeRig({}); scene.add(c.rig);
  c.ground = () => 0; c.terrain = () => 0; c.moveOf = () => null; c.viewer = { position: V(0, 100, 0) };
  const st = c.state, P = { x: 0, z: 0, heading: 0, foot: { y: 0, vy: 0, air: false, t: 0, land: 0 }, want: 0, v: 0, hd: 0, count: 0, svx: 0 };
  const CAP = poses.bodyYaw ? 8 : 5; // (player.js's: 5 until the animation pass)
  const foot = (dt, { mode = 'walk', v = 0, dir = 0, heading = 0, hustle = false, jump = false, rate = 6, held = null }) => {
    const ft = P.foot;
    if (jump && !ft.air) { ft.air = true; ft.vy = Math.sqrt(2 * 9.81 * 0.42); ft.t = 0; ft.hop = true; }
    P.v += (v - P.v) * (1 - Math.exp(-dt * (ft.air ? 1.5 : rate)));
    P.heading = heading;
    const a = heading + dir, ox = P.x, oz = P.z;
    P.x += Math.cos(a) * P.v * dt; P.z -= Math.sin(a) * P.v * dt;
    if (ft.air) { ft.vy -= 9.81 * dt; ft.y += ft.vy * dt; ft.t += dt; if (ft.vy <= 0 && ft.y <= 0) { ft.land = Math.min(1, 0.4 + 0.2 * -ft.vy); ft.y = 0; ft.vy = 0; ft.air = false; } }
    ft.land = Math.max(0, ft.land - dt * 3);
    st.air = ft.air; st.airT = ft.t; st.vy = ft.vy; st.land = ft.land;
    const raw = Math.min(CAP, Math.hypot(P.x - ox, P.z - oz) / dt), striding = raw > 0.12, on = v > 0;
    st.speed += (raw - st.speed) * (1 - Math.exp(-dt * 12));
    st.walkSpeed += ((striding ? 1 : 0) - st.walkSpeed) * (1 - Math.exp(-dt * 8));
    st.hustle = hustle; st.held = held;
    const kd = 1 - Math.exp(-dt * 10);
    if (poses.bodyYaw) poses.bodyYaw(st, P, heading, striding, dt);
    const rel = a - (P.yaw ?? heading);
    st.moveFwd += ((on ? Math.cos(rel) : 0) - st.moveFwd) * kd; st.moveLat += ((on ? -Math.sin(rel) : 0) - st.moveLat) * kd;
    c.rig.position.set(P.x, ft.y + 0.1, P.z); c.rig.rotation.set(0, P.yaw ?? P.heading, 0); st.mode = mode;
    c.update(dt); c.hull.visible = st.mode !== 'walk'; // (dropped, in the game: not under his feet)
  };
  const paddle = (dt, { fwd = 0, turn = 0, hustle = false }) => {
    const on = fwd !== 0 || turn !== 0, rate = hustle ? 1.35 : 0.95, biased = Math.abs(turn) > 0.15;
    st.drive = fwd; st.hustle = hustle;
    if (on || st.stroke > 0.02) {
      const prev = st.stroke; st.stroke = (st.stroke + dt * rate * (fwd < 0 ? 0.8 : 1)) % 1;
      if (prev < 0.5 && st.stroke >= 0.5 && !biased && (P.count + 1) % 7 === 0) st.side *= -1;
      if (st.stroke < prev) { P.count++; if (!on) st.stroke = 0; }
    }
    if (biased) st.side = turn > 0 ? 1 : -1;
    st.turn = turn; st.power += ((on ? 1 : 0) - st.power) * (1 - Math.exp(-dt * 6));
    P.v += ((fwd > 0 ? (hustle ? 7.5 : 6) : fwd < 0 ? -2 : 0) - P.v) * (1 - Math.exp(-dt * 1.2));
    P.heading += turn * 0.5 * dt; P.x += Math.cos(P.heading) * P.v * dt; P.z -= Math.sin(P.heading) * P.v * dt;
    c.rig.position.set(P.x, 0.15, P.z); c.rig.rotation.set(0, P.heading, 0); st.mode = 'paddle'; st.speed = Math.abs(P.v);
    c.update(dt);
  };
  return { c, st, P, foot, paddle, figs: [{ bones: c.figure.bones, poser: c.figure.poser }], at: () => c.rig.position, blade: () => c.paddle.localToWorld(V(...(window.__bladeLocal || [0, 0, 0]))) };
}
function actorLayer(scene) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const world = { levelAt: () => 0, tiles: { groundAt: () => 0, treesNear: () => [] }, shoreAt: () => -50 };
  const A = new Actors({ scene, world, ground: () => 0, material: buildCanoeRig({}).figure.mesh.material || mat });
  return A;
}

// ---- the motions: { T seconds, shots [from, to], cam, water, make(scene) -> { step(t, dt), figs, at } }
const pl = (fn, o = {}) => ({ T: 3, shots: [1.6, 2.4], ...o, make: (s) => { const r = playerRig(s); return { ...r, step: (t, dt) => fn(r, t, dt) }; } });
const M = {
  'walk 1.35': pl((r, t, dt) => r.foot(dt, { v: 1.35 }), { shots: [1.5, 2.6] }),
  'camp walk 3': pl((r, t, dt) => r.foot(dt, { v: 3 })),
  'land walk 3.5': pl((r, t, dt) => r.foot(dt, { v: 3.5 })),
  'trail walk 4': pl((r, t, dt) => r.foot(dt, { v: 4 })),
  'jog 6': pl((r, t, dt) => r.foot(dt, { v: 6, hustle: true })),
  'back 3.5': pl((r, t, dt) => r.foot(dt, { v: 3.5, dir: Math.PI })),
  'strafe 3.5': pl((r, t, dt) => r.foot(dt, { v: 3.5, dir: -Math.PI / 2 }), { cam: 'front' }),
  'diagonal 3.5': pl((r, t, dt) => r.foot(dt, { v: 3.5, dir: -Math.PI / 4 }), { cam: 'q' }),
  'start stop': pl((r, t, dt) => r.foot(dt, { v: t > 0.5 && t < 1.7 ? 3.5 : 0 }), { shots: [0.45, 2.5] }),
  'reverse W to S': pl((r, t, dt) => r.foot(dt, { v: 3.5, dir: t < 1.2 ? 0 : Math.PI }), { shots: [1.1, 2.1] }),
  'look 120 deg standing': pl((r, t, dt) => r.foot(dt, { heading: 2.1 * Math.min(1, Math.max(0, (t - 0.8) / 0.12)) }), { shots: [0.75, 1.9], cam: 'q' }),
  'look 90 deg walking': pl((r, t, dt) => r.foot(dt, { v: 3.5, heading: 1.57 * Math.min(1, Math.max(0, (t - 1.2) / 0.1)) }), { shots: [1.15, 2.0], cam: 'q' }),
  'hop standing': pl((r, t, dt) => r.foot(dt, { jump: Math.abs(t - 0.8) < dt * 0.6 }), { shots: [0.75, 1.75], T: 2.4 }),
  'hop walking 3.5': pl((r, t, dt) => r.foot(dt, { v: 3.5, jump: Math.abs(t - 1.5) < dt * 0.6 }), { shots: [1.45, 2.45] }),
  'hop jogging 6': pl((r, t, dt) => r.foot(dt, { v: 6, hustle: true, jump: Math.abs(t - 1.5) < dt * 0.6 }), { shots: [1.45, 2.45] }),
  'carry 4': pl((r, t, dt) => r.foot(dt, { mode: 'carry', v: 4 }), { wide: true }),
  'carry jog 5': pl((r, t, dt) => r.foot(dt, { mode: 'carry', v: 5, hustle: true }), { wide: true }),
  'paddle': pl((r, t, dt) => r.paddle(dt, { fwd: 1 }), { T: 9, shots: [3.2, 4.3], water: true, cam: 'boat' }),
  'paddle switch': pl((r, t, dt) => r.paddle(dt, { fwd: 1 }), { T: 9, shots: [6.6, 7.9], water: true, cam: 'boat' }),
  'paddle hustle': pl((r, t, dt) => r.paddle(dt, { fwd: 1, hustle: true }), { T: 4, shots: [2.2, 3.0], water: true, cam: 'boat' }),
  'paddle back': pl((r, t, dt) => r.paddle(dt, { fwd: -1 }), { T: 4, shots: [1.6, 3.0], water: true, cam: 'boat' }),
  'sweep': pl((r, t, dt) => r.paddle(dt, { turn: t < 2.5 ? 1 : -1 }), { T: 5, shots: [2.4, 3.9], water: true, cam: 'boat' }),
  'paddle start stop': pl((r, t, dt) => r.paddle(dt, { fwd: t > 0.6 && t < 2.6 ? 1 : 0 }), { T: 5, shots: [0.5, 3.6], water: true, cam: 'boat' }),
  'actor corner': { T: 6, shots: [2.2, 4.0], cam: 'q', make: (s) => { const A = actorLayer(s), p = A.person({ key: 'a', life: true }); p.walkAlong([[0, 0], [4, 0], [4, -5]], 1.35); return act(A, [p], (t, dt) => {}); } },
  'actor sent round': { T: 4, shots: [0.9, 2.6], cam: 'q', make: (s) => { const A = actorLayer(s), p = A.person({ key: 'a', life: true }); return act(A, [p], (t) => p.drive({ x: 0, z: 0, heading: t < 1 ? 0 : 2.8, v: 0, mode: 'stand' })); } },
  'actor carry 1.5': { T: 5, shots: [2, 3.4], wide: true, make: (s) => { const A = actorLayer(s), p = A.person({ key: 'a', life: true }); p.carryAlong([[0, 0], [30, 0]], 1.5); return act(A, [p], () => {}); } },
  'friend jog 6': { T: 3, shots: [1.6, 2.4], make: (s) => { const A = actorLayer(s), p = A.person({ key: 'a' }); let x = 0; return act(A, [p], (t, dt) => { x += 6 * dt; p.drive({ x, z: 0, heading: 0, v: 6, mode: 'walk' }); }); } },
  'two paddlers': { T: 9, shots: [3, 4.6], water: true, cam: 'crew', make: (s) => { const A = actorLayer(s), a = A.person({ key: 'a' }), b = A.person({ key: 'b' }), B = A.boat({ key: 'b', crew: [a, b] }); B.paddleAlong([[0, 0], [90, 0]], 1.6); return { ...act(A, [a, b], () => {}), at: () => B.root.position, boat: B }; } },
  'two paddlers switch': { T: 26, shots: [0, 1], auto: 'side', water: true, cam: 'crew', make: (s) => { const A = actorLayer(s), a = A.person({ key: 'a' }), b = A.person({ key: 'b' }), B = A.boat({ key: 'b', crew: [a, b] }); B.paddleAlong([[0, 0], [90, 0]], 1.6); return { ...act(A, [a, b], () => {}), at: () => B.root.position, boat: B }; } },
};
function act(A, ps, fn) {
  return { figs: null, step: (t, dt) => { fn(t, dt); A.update(dt, ps[0].boat ? ps[0].boat.x : ps[0].x, ps[0].boat ? ps[0].boat.z + 12 : ps[0].z + 12); }, get people() { return ps; }, at: () => V(ps[0].x, 0, ps[0].z), layer: A };
}

const cam = new THREE.PerspectiveCamera(30, W / H, 0.05, 300);
function aim(kind, at, wide) {
  const d = { side: [0, 1.15, 5.2], front: [5.2, 1.2, 0.4], q: [3.6, 1.9, 3.9], boat: [4.2, 1.5, 4.6], crew: [5.4, 2.6, 7.2] }[kind || 'side'], k = wide ? 1.55 : 1, up = kind === 'boat' || kind === 'crew' ? 0.45 : 0.92;
  cam.position.set(at.x + d[0] * k, d[1] * k, at.z + d[2] * k); cam.lookAt(at.x, up, at.z); cam.updateMatrixWorld();
}
const NAMES = ['spine', 'chest', 'head', 'armL', 'armR', 'foreL', 'foreR', 'thighL', 'thighR', 'shinL', 'shinR'];

async function run(name, { fps = 60, sheet = true } = {}) {
  Math.random = seedOf();
  const S = M[name], scene = stage(S.water), R = S.make(scene), dt = 1 / fps, n = Math.round(S.T * fps);
  const canvas = document.createElement('canvas'); canvas.width = W * COLS; canvas.height = H; const g = canvas.getContext('2d');
  const m = { slide: 0, slideMax: 0, contact: 0, step: 0, gap: 0, gapMax: 0, stance: 0, hipMin: 9, hipMax: -9, jerk: 0, jerkAt: 0, jerkBone: '', yawStep: 0, yawAcc: 0, gripMax: 0, bladeMin: 9, wetFrac: 0, legShort: 0 };
  const figs = () => R.figs || R.people.filter((p) => p.bind).map((p) => ({ bones: p.bind.body.fig.bones, poser: p.bind.body.fig.poser, p }));
  let prev = null, shot = 0, from = S.shots[0], to = S.shots[1], lastYaw = null, lastD = 0, side0 = null, warm = Math.min(0.6, from * 0.5), wet = 0, wn = 0; const A = V(), Q = new THREE.Quaternion(), track = [];
  for (let i = 0; i < n; i++) {
    const t = i * dt;
    R.step(t, dt); scene.updateMatrixWorld(true);
    if (S.auto === 'side' && R.boat) { const sd = R.boat.stroke.side; if (side0 !== null && sd !== side0 && shot === 0) { from = t; to = t + 1.4; } if (side0 !== null && sd === side0 && shot === 0 && !(from > 1)) from = 1e9; side0 = sd; }
    const fs = figs(); if (!fs.length) continue;
    const f = fs[0], cur = { q: {}, feet: {}, y: 0 };
    for (const b of NAMES) cur.q[b] = f.bones[b].getWorldQuaternion(new THREE.Quaternion());
    const root = f.bones.root.getWorldPosition(V()); cur.y = root.y;
    let low = 9;
    for (const k of ['L', 'R']) {
      // the sole's lower end (heel or ball) as drawn: what touches the ground
      const p = f.bones['foot' + k].getWorldPosition(V()), q = f.bones['foot' + k].getWorldQuaternion(Q), h = V(-poses.HEEL, -poses.AH, 0).applyQuaternion(q).add(p), b = V(poses.BALL, -poses.AH, 0).applyQuaternion(q).add(p);
      cur.feet[k] = { y: p.y, h, b, min: Math.min(h.y, b.y) }; low = Math.min(low, p.y);
    }
    const loco = R.c ? R.c.loco : f.p && f.p.bind.gait && f.p.bind.gait.loco;
    if (t > warm) {
      m.hipMin = Math.min(m.hipMin, root.y); m.hipMax = Math.max(m.hipMax, root.y);
      if (prev) {
        if (!S.water && !(R.st && R.st.air)) for (const k of ['L', 'R']) {
          const a = cur.feet[k], o = prev.feet[k];
          if (loco && !loco.feet[k].swing) { m.gapMax = Math.max(m.gapMax, a.min); if (a.min > 0.03) m.gap += dt; m.stance += dt; }
          for (const e of ['h', 'b']) if (a[e].y < 0.012 && o[e].y < 0.012) { const d = Math.hypot(a[e].x - o[e].x, a[e].z - o[e].z); m.slide += d; m.contact += dt; m.slideMax = Math.max(m.slideMax, d / dt); }
        }
        const hq = R.c ? R.c.rig.rotation.y : R.boat ? R.boat.heading : f.p.heading;
        if (lastYaw !== null) { const e = Math.atan2(Math.sin(hq - lastYaw), Math.cos(hq - lastYaw)); m.yawStep = Math.max(m.yawStep, Math.abs(e) * 57.3); m.yawAcc = Math.max(m.yawAcc, Math.abs(e - lastD) * 57.3); lastD = e; }
        lastYaw = hq;
        // the jerk: how much a bone's turn in a frame differs from the frame before's (a cut shows, a fast swing does not)
        cur.d = {}; for (const b of NAMES) { const a = cur.q[b].angleTo(prev.q[b]) * 57.3; cur.d[b] = a; if (prev.d) { const j = Math.abs(a - prev.d[b]); if (j > m.jerk) { m.jerk = j; m.jerkAt = +t.toFixed(2); m.jerkBone = b; } } }
      }
      const P = f.poser; if (P && P.short) m.gripMax = Math.max(m.gripMax, P.short.L, P.short.R);
      if (S.water && R.c) { const b = R.st.blade.clone().applyMatrix4(R.c.rig.matrixWorld); m.bladeMin = Math.min(m.bladeMin, b.y); wn++; if (b.y < 0) wet++; }
      track.push([+t.toFixed(3), +root.y.toFixed(3), +cur.feet.L.min.toFixed(3), +cur.feet.R.min.toFixed(3)]);
    }
    prev = cur;
    const due = from + ((to - from) * shot) / (COLS - 1);
    if (sheet && shot < COLS && t + 1e-6 >= due) { aim(S.cam, R.at(), S.wide); renderer.render(scene, cam); g.drawImage(renderer.domElement, shot * W, 0, W, H); g.fillStyle = '#000'; g.font = '13px sans-serif'; g.fillText(`${t.toFixed(2)}`, shot * W + 4, H - 6); shot++; }
  }
  if (g) { g.font = 'bold 15px sans-serif'; g.fillStyle = '#000'; g.fillText(name, 5, 16); }
  m.slideRate = m.contact ? m.slide / m.contact : 0; m.gap = m.stance ? m.gap / m.stance : 0; m.wetFrac = wn ? wet / wn : 0;
  for (const k in m) if (typeof m[k] === 'number') m[k] = +m[k].toFixed(3);
  delete m.slide; delete m.step; delete m.stance; delete m.contact; delete m.legShort;
  return { m, track, sheet: canvas.toDataURL('image/png') };
}
window.lab = { run, names: Object.keys(M) };
