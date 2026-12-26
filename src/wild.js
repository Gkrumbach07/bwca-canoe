// What each of the newer animals does with its time (2026-12-26): critters.js says who is where and draws them, shares them
// with the other players and lets them be hit; here is the mind of each kind that does more than idle, walk and flee.
//
//   MINDS[kind] = { place(a, C) → false when there is nowhere for it here, step(a, dt, C, d, see) → true (alive) | false (gone)
//                   | undefined (critters.js's own walk) }
//
// Everybody's screen must show the same animal. Three things do it: what an animal chooses comes from its own dice and the
// wall clock's slot (slot()), the ones in the air are a plain function of the clock (AIR), and critters.js sends round where
// the walkers and swimmers really are.
import * as THREE from 'three';
import { headingOf, turnToward, crownTop, smooth } from './fauna-kit.js';

export const hash = (a, b, c = 0, d = 0) => { let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c, 1274126177) ^ Math.imul(d, 2246822519); h = Math.imul(h ^ (h >>> 13), 1103515245); h ^= h >>> 15; h = Math.imul(h, 2654435761); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export const idOf = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h | 0; };
export const clock = () => Date.now() / 1000; // the same on every screen
const TAU = Math.PI * 2, { sin, cos, min, max, hypot, floor, abs } = Math;
const rnd = (a, s, k) => hash(a.n, s, k);
// a new slot of `dur` seconds has begun: its number, else null
function slot(a, dur) { const s = floor(clock() / dur + hash(a.n, 77)); if (s === a.slot) return null; a.slot = s; return s; }
const deeper = (C, x, z) => { try { return C.world.deeperDir(x, z); } catch { return null; } };

// along the shore, `off` m from the waterline (+ on land), the way a.way, back home when it has gone far
function coast(a, dt, v, off, C, turn = 2.2) {
  const w = C.world, g = deeper(C, a.x, a.z); if (!g) return;
  let tx = -g.z, tz = g.x; if (hypot(a.x - a.hx, a.z - a.hz) > 40) a.way = tx * (a.hx - a.x) + tz * (a.hz - a.z) > 0 ? 1 : -1;
  const e = max(-1, min(1, (w.shoreAt(a.x, a.z) - off) * (off > 0 ? 0.9 : 0.25))); tx = tx * a.way + g.x * e; tz = tz * a.way + g.z * e;
  go(a, dt, v, tx, tz, turn);
}
function go(a, dt, v, tx, tz, turn = 2.2) {
  a.heading = turnToward(a.heading, headingOf(tx, tz), turn * dt); a.x += cos(a.heading) * v * dt; a.z -= sin(a.heading) * v * dt; a.speed = v; a.phase += dt * v / max(0.12, a.d.r * 3.2);
}
const lv = (C, a) => C.world.levelAt(a.x, a.z, 3);
const wake = (a, dt, C, k = 1) => { if ((a.wk = (a.wk || 0) - dt * a.speed) <= 0) { a.wk = 0.7; C.fauna.ring(a.x, a.z, 0.12 * k, 0.75 * k, 2.2); } };
const plunge = (a, C, k) => { C.fauna.splash(a.x, a.z, 0.5 * k, 7); C.fauna.ring(a.x, a.z, 0.2 * k, 1.6 * k, 2.4); C.fauna.emit('splash', a.x, lv(C, a), a.z, 0.25 * k); };
const ease = (a, k, to, dt, r) => { a[k] = (a[k] || 0) + (to - (a[k] || 0)) * min(1, r * dt); };

// --- trees and brush to sit in --------------------------------------------------------------------------------------------
function trunk(C, x, z, r, rMin, not = null) { let best = null, bd = 1e9; for (const t of C.tiles.treesNear(x, z, r)) { if (t.shape || t.box || t.log || t.stump || t.r < rMin || t.r > 0.6 || t === not || (not && hypot(t.x - not.x, t.z - not.z) < 0.5)) continue; const d = hypot(t.x - x, t.z - z); if (d < bd) { bd = d; best = t; } } return best; }
// the tops of the bushes within r of a spot (vegetation.js species 7), at most eight
function brush(C, x, z, r) {
  const w = C.world, [tx, ty] = w.tileOf(x, z), e = C.tiles.tiles.get(C.tiles.key(tx, ty)), out = []; if (!e || e.state !== 'ready' || !e.veg) return out;
  for (const m of e.veg) {
    const l = m.userData.lod; if (m.userData.sp !== 7 || !l || abs(x - l.cx) > (l.half || 320) + r || abs(z - l.cz) > (l.half || 320) + r) continue;
    const M = m.instanceMatrix.array, n = l.total || m.count; for (let i = 0; i < n && out.length < 8; i++) { const px = M[i * 16 + 12] + e.ox, pz = M[i * 16 + 14] + e.oz; if (hypot(px - x, pz - z) < r) out.push({ mesh: m, i, x: px, z: pz }); }
  }
  return out;
}
// a perch as a place for the feet: on a bush's top, or against a trunk
function spotOf(C, p) {
  if (p.mesh) { let t = null; try { t = crownTop(p); } catch { t = null; } const g = C.tiles.groundAt(p.x, p.z); if (t && t.y > g + 0.15 && t.y < g + 4) return { x: t.x, y: t.y + 0.03, z: t.z, h: p.i * 2.4, pitch: 0.35 }; return { x: p.x, y: g + 0.01, z: p.z, h: p.i, pitch: 0.2 }; }
  const r = p.r + 0.02; return { x: p.x + cos(p.side) * r, y: C.tiles.groundAt(p.x, p.z) + p.up, z: p.z - sin(p.side) * r, h: p.side + Math.PI, pitch: 1.35, trunk: true };
}
const sit = (a, q) => { a.x = q.x; a.abs = q.y; a.z = q.z; a.heading = q.h; a.pitch = q.pitch; a.fold = 1; a.speed = 0; };
// from where it is to another perch, on the wing
function flyTo(a, q, v, flap) { a.state = 'flit'; a.t = 0; a.f0 = { x: a.x, y: a.abs, z: a.z }; a.f1 = q; a.fT = max(0.35, hypot(q.x - a.x, q.z - a.z) / v); a.flap = flap; a.fold = 0; }
function flit(a, dt) {
  const k = min(1, a.t / a.fT), e = k * k * (3 - 2 * k), A = a.f0, B = a.f1, dx = B.x - A.x, dz = B.z - A.z; a.x = A.x + dx * e; a.z = A.z + dz * e; a.abs = A.y + (B.y - A.y) * e + sin(Math.PI * k) * min(1.2, 0.12 * hypot(dx, dz));
  if (abs(dx) + abs(dz) > 0.05) a.heading = turnToward(a.heading, headingOf(dx, dz), 9 * dt); a.pitch = 0.15; a.phase += dt * a.flap; a.speed = 3; if (k < 1) return false; sit(a, B); a.state = 'perch'; a.t = 0; return true;
}
// a small bird that lives in the brush: from perch to perch all day, off to the far side when you come
const songster = (voice, rate) => ({
  place(a, C) {
    const h = C.shareBrush(a.x, a.z, () => brush(C, a.x, a.z, 11)); a.at = h.slice();
    if (a.at.length < 3) for (const t of C.tiles.treesNear(a.x, a.z, 9)) if (!t.shape && !t.box && !t.log && t.r < 0.45 && a.at.length < 7) a.at.push({ x: t.x, z: t.z, r: t.r, side: hash(a.n, floor(t.x * 10)) * TAU, up: 1.1 + 1.6 * hash(a.n, floor(t.z * 10)) });
    if (a.at.length < 2) return false; a.state = 'perch'; sit(a, spotOf(C, a.at[floor(rnd(a, 1, 1) * a.at.length)])); return true;
  },
  step(a, dt, C, d, see) {
    if (a.state === 'flit') { flit(a, dt); return true; }
    const s = slot(a, 2.7), far = () => a.at.reduce((b, q) => (hypot(q.x - C.threat.x, q.z - C.threat.z) > hypot(b.x - C.threat.x, b.z - C.threat.z) ? q : b));
    if (d < see) { const q = far(); if (hypot(q.x - C.threat.x, q.z - C.threat.z) < see) { C.scared(a); return false; } C.scared(a); flyTo(a, spotOf(C, q), 5, 11); return true; }
    if (s !== null) { const r = rnd(a, s, 1); if (r < 0.55) { const q = spotOf(C, a.at[floor(rnd(a, s, 2) * a.at.length)]); if (hypot(q.x - a.x, q.z - a.z) > 0.3) flyTo(a, q, 4, 11); } else if (r < 0.8 && a.pitch < 1) a.turnTo = a.heading + (rnd(a, s, 3) - 0.5) * 3; if (rnd(a, s, 4) < rate) C.fauna.emit(voice, a.x, a.abs, a.z); }
    if (a.turnTo !== undefined && a.pitch < 1) a.heading = turnToward(a.heading, a.turnTo, 9 * dt); return true;
  },
});

// --- the ones on the water --------------------------------------------------------------------------------------------------
function follow(a, dt, C) { // a duckling in its mother's wake, in single file
  const m = C.list.find((q) => q.id === a.lead); if (!m || !m.trail || m.trail.length < 2) return false;
  const T = m.trail; let q = T[max(0, T.length - 1 - 2 * a.i)]; const mx = q.x - m.x, mz = q.z - m.z, far = hypot(mx, mz), len = 0.7 + a.i * 0.6; if (far > len) q = { x: m.x + mx / far * len, z: m.z + mz / far * len }; // (never strung out, so a friend's brood lies where yours does)
  const dx = q.x - a.x, dz = q.z - a.z, d = hypot(dx, dz); a.state = m.state === 'patter' ? 'patter' : 'swim'; if (d > 20) { a.x = q.x; a.z = q.z; }
  a.speed = 0; if (d > 0.2) go(a, dt, min(d * 1.8, a.state === 'patter' || d > 4 ? 5 : 1.4), dx, dz, 6); a.sink = 0.006 * sin(clock() * 5 + a.i * 2); return true;
}

export const MINDS = {
  // the river otter: along the shore low in the water, up on end to look at you, under for a fish and up on the rocks to eat
  // it, and down the bank on its belly for the fun of it. It never leaves for good; it goes under and comes up farther on.
  otter: {
    place(a, C) { a.way = rnd(a, 1, 9) < 0.5 ? 1 : -1; a.state = 'swim'; a.sink = 0; const g = deeper(C, a.x, a.z); if (!g) return false; for (let i = 0; i < 30 && C.world.shoreAt(a.x, a.z) > -3; i++) { a.x += g.x; a.z += g.z; } a.hx = a.x; a.hz = a.z; return C.world.shoreAt(a.x, a.z) < -1; },
    step(a, dt, C, d, see) {
      const w = C.world, p = C.threat, s = slot(a, 8), sh = w.shoreAt(a.x, a.z), wet = sh < 0 && lv(C, a) > C.tiles.groundAt(a.x, a.z) + 0.1;
      if (d < see * (a.state === 'swim' || a.state === 'look' ? 0.55 : 1) && a.state !== 'under' && a.state !== 'slide' && a.state !== 'off') { if (wet) { a.state = 'under'; a.t = 0; a.hold = 5; plunge(a, C, 0.7); a.away = headingOf(a.x - p.x, a.z - p.z); C.scared(a); } else { a.state = 'off'; a.t = 0; C.scared(a); } }
      if (s !== null && (a.state === 'swim' || a.state === 'look')) { // what next
        const r = rnd(a, s, 1); if (rnd(a, s >> 2, 2) < 0.3) a.way = -a.way;
        if (d < see * 2.4 && r < 0.6) { a.state = 'look'; a.t = 0; } else if (r < 0.42) a.state = 'swim'; else if (r < 0.52) { a.state = 'look'; a.t = 0; } else if (r < 0.76) { a.state = 'under'; a.t = 0; a.hold = 3.5; a.fish = rnd(a, s, 3) < 0.6; a.away = undefined; plunge(a, C, 0.35); } else { a.state = 'ashore'; a.t = 0; a.want = rnd(a, s, 4) < 0.55 ? 'slide' : 'eat'; }
      }
      a.hide = false;
      switch (a.state) {
        case 'swim': coast(a, dt, 1.15, -4, C); ease(a, 'pitch', 0.05 * sin(clock() * 2.2 + a.n), dt, 4); ease(a, 'sink', -0.02 + 0.03 * sin(clock() * 2.2 + a.n), dt, 4); wake(a, dt, C); break;
        case 'look': a.speed = 0; a.heading = turnToward(a.heading, headingOf(p.x - a.x, p.z - a.z), 2.4 * dt); ease(a, 'pitch', 1.2, dt, 5); ease(a, 'sink', 0.08 + 0.02 * sin(clock() * 3), dt, 5); if (a.t > 4) a.state = 'swim'; break;
        case 'under': a.sink = -0.5; a.hide = true; if (a.away !== undefined) { a.heading = a.away; const nx = a.x + cos(a.away) * 2.4 * dt, nz = a.z - sin(a.away) * 2.4 * dt; if (w.shoreAt(nx, nz) < -2) { a.x = nx; a.z = nz; } else a.away += 2 * dt; } else coast(a, dt, 0.8, -5, C); if ((a.bub = (a.bub || 0) - dt) <= 0) { a.bub = 0.5; C.fauna.ring(a.x, a.z, 0.04, 0.3, 1.4); }
          if (a.t > a.hold) { a.t = 0; a.sink = 0; a.pitch = 0.3; C.fauna.ring(a.x, a.z, 0.15, 1.2, 2.2); a.hx = a.x; a.hz = a.z; if (a.away !== undefined) a.state = 'look'; else if (a.fish) { a.state = 'ashore'; a.want = 'eat'; } else a.state = 'swim'; a.away = undefined; } break;
        case 'ashore': case 'off': { const g = deeper(C, a.x, a.z); if (!g) return false; const k = a.state === 'off' ? 1 : -1, goal = a.want === 'slide' ? 2.8 : 0.5; go(a, dt, wet ? 1.3 : a.state === 'off' ? 2.6 : 1.1, g.x * k, g.z * k, 5); ease(a, 'sink', 0, dt, 5); ease(a, 'pitch', 0, dt, 5); if (wet) wake(a, dt, C);
          if (k > 0 && wet && sh < -0.8) { plunge(a, C, 0.8); a.state = 'under'; a.t = 0; a.hold = 4; a.fish = false; a.away = undefined; } else if (k < 0 && sh > goal) { a.state = a.want === 'slide' ? 'slide' : 'eat'; a.t = 0; a.slid = 0; a.fish = a.want === 'eat'; } else if (a.t > 14) a.state = wet ? 'swim' : 'off'; break; }
        case 'slide': { const g = deeper(C, a.x, a.z); if (!g) return false; if (a.t < 0.7) { a.speed = 0; a.heading = turnToward(a.heading, headingOf(g.x, g.z), 6 * dt); break; } a.slid = min(4.2, (a.slid || 0) + 4 * dt); go(a, dt, a.slid, g.x, g.z, 6); a.still = !wet; ease(a, 'sink', wet ? 0 : -0.07, dt, 8); ease(a, 'pitch', -0.16, dt, 6); if (sh < -1.1) { a.still = false; plunge(a, C, 1); a.state = 'under'; a.t = 0; a.hold = 1.6; a.fish = false; a.away = undefined; if (rnd(a, a.slot, 6) < 0.6) { a.fish = true; } } break; } // (often straight back up for more)
        case 'eat': a.speed = 0; a.still = true; ease(a, 'sink', -0.02, dt, 4); ease(a, 'pitch', 0.12, dt, 4); a.head = -0.25 + 0.16 * sin(clock() * 7) * (sin(clock() * 0.9) > -0.3 ? 1 : 0); if (a.t > 22) { a.still = false; a.fish = false; a.state = 'off'; a.t = 0; } break;
        default: a.state = 'swim';
      }
      if (a.state !== 'eat') { a.head = 0; if (a.state !== 'slide') a.still = false; }
      return true;
    },
  },
  // the mink: a dark streak that bounds along the stones, stops, looks, goes on
  mink: {
    place(a) { a.way = rnd(a, 1, 9) < 0.5 ? 1 : -1; a.state = 'run'; return true; },
    step(a, dt, C, d, see) {
      const s = slot(a, 3.2); if (d < see && a.state !== 'bolt') { a.state = 'bolt'; a.t = 0; const g = deeper(C, a.x, a.z); if (g) a.way = -g.z * (a.x - C.threat.x) + g.x * (a.z - C.threat.z) > 0 ? 1 : -1; C.scared(a); }
      if (s !== null && a.state !== 'bolt') a.state = rnd(a, s, 1) < 0.62 ? 'run' : 'sniff';
      if (a.state === 'sniff') { a.speed = 0; a.head = 0.35 + 0.3 * sin(clock() * 2.1 + a.n); return true; }
      a.head = 0; coast(a, dt, a.state === 'bolt' ? 5 : 1.7, 0.7, C, 5); return !(a.state === 'bolt' && a.t > 5);
    },
  },
  frog: {
    place(a, C) { const g = deeper(C, a.x, a.z); if (!g) return false; for (let i = 0; i < 12 && C.world.shoreAt(a.x, a.z) > 0.35; i++) { a.x += g.x * 0.4; a.z += g.z * 0.4; } a.heading = headingOf(g.x, g.z) + (rnd(a, 3, 3) - 0.5) * 2; return C.world.shoreAt(a.x, a.z) > -0.5; },
    step(a, dt, C, d, see) {
      const s = slot(a, 6); if (s !== null && a.state === 'idle' && C.fauna.light.night + C.fauna.light.dusk > 0.4 && rnd(a, s, 1) < 0.4) C.fauna.emit('frog', a.x, a.y, a.z);
      if (a.state === 'idle' && d < see) { a.state = 'leap'; a.t = 0; C.scared(a); }
      if (a.state !== 'leap') return true;
      const g = deeper(C, a.x, a.z); if (!g) return false; const k = a.t % 0.45; if (k < 0.34) { a.x += g.x * 1.7 * dt; a.z += g.z * 1.7 * dt; a.heading = turnToward(a.heading, headingOf(g.x, g.z), 12 * dt); } a.up = 0.16 * max(0, sin(k / 0.34 * Math.PI)); a.pitch = k < 0.34 ? 0.6 - 3 * k : 0;
      if (lv(C, a) - C.tiles.groundAt(a.x, a.z) > 0.08 && k > 0.3 || a.t > 5) { C.fauna.ring(a.x, a.z, 0.06, 0.6, 2); C.fauna.emit('splash', a.x, lv(C, a), a.z, 0.06); return false; } return true;
    },
  },
  // a merganser hen: along the shore with her young behind her, face under to look for fish; frightened, they all run on the water
  merganser: {
    place(a, C) { a.way = rnd(a, 1, 9) < 0.5 ? 1 : -1; a.state = 'swim'; a.trail = []; const g = deeper(C, a.x, a.z); if (g) for (let i = 0; i < 20 && C.world.shoreAt(a.x, a.z) > -5; i++) { a.x += g.x; a.z += g.z; } a.hx = a.x; a.hz = a.z; return C.world.shoreAt(a.x, a.z) < -3; },
    step(a, dt, C, d, see) {
      const s = slot(a, 6), kids = C.list.some((q) => q.lead === a.id);
      if (d < see && a.state !== 'patter') { if (!kids) { C.flee(a, C.threat.x, C.threat.z, 'fly'); return undefined; } a.state = 'patter'; a.t = 0; a.away = headingOf(a.x - C.threat.x, a.z - C.threat.z); C.scared(a); }
      if (a.state === 'fly') return undefined;
      if (s !== null && a.state !== 'patter') { const r = rnd(a, s, 1); a.state = r < 0.55 ? 'swim' : r < 0.8 ? 'dabble' : 'rest'; if (kids && rnd(a, s, 5) < 0.4) C.fauna.emit('peep', a.x, a.y, a.z); }
      if (a.state === 'patter') { const nx = a.x + cos(a.away) * 6, nz = a.z - sin(a.away) * 6; if (C.world.shoreAt(nx, nz) > -4) a.away += 2.6 * a.way * dt; go(a, dt, 4.4, cos(a.away), -sin(a.away), 5); a.fold = 0; a.phase += dt * 6; a.sink = 0.05; a.pitch = 0.3; if ((a.wk = (a.wk || 0) - dt) <= 0) { a.wk = 0.16; C.fauna.splash(a.x, a.z, 0.28, 3); } if (a.t > 4.5) { a.state = 'rest'; a.fold = 1; a.hx = a.x; a.hz = a.z; } } else {
        a.fold = 1; ease(a, 'pitch', a.state === 'dabble' ? -0.35 + 0.1 * sin(clock() * 3) : 0, dt, 4); ease(a, 'sink', a.state === 'dabble' ? -0.02 : 0.004 * sin(clock() * 2), dt, 4); a.speed = 0; if (a.state !== 'rest') { coast(a, dt, a.state === 'swim' ? 0.6 : 0.25, -7, C, 1.2); wake(a, dt, C); }
      }
      const T = a.trail, l = T[T.length - 1]; if (!l || hypot(l.x - a.x, l.z - a.z) > 0.22) { T.push({ x: a.x, z: a.z }); if (T.length > 40) T.shift(); } return true;
    },
  },
  mergling: { place: () => true, step(a, dt, C) { return follow(a, dt, C) || C.stay(a, dt); } },

  // --- the ones in the trees ------------------------------------------------------------------------------------------------
  woodpecker: {
    place(a, C) { const t = trunk(C, a.x, a.z, 16, 0.13); if (!t) return false; a.tree = t; a.side = rnd(a, 1, 1) * TAU; a.lift = 3 + 3.5 * rnd(a, 1, 2); a.state = 'cling'; this.hang(a, C); return true; },
    hang(a, C) { const r = a.tree.r + 0.045; sit(a, { x: a.tree.x + cos(a.side) * r, y: C.tiles.groundAt(a.tree.x, a.tree.z) + a.lift, z: a.tree.z - sin(a.side) * r, h: a.side + Math.PI, pitch: 1.42 }); },
    step(a, dt, C, d, see) {
      if (a.state === 'flit') { if (flit(a, dt)) { a.state = 'cling'; a.tree = a.next; a.side = a.f1.side; a.lift = a.f1.lift; } return true; }
      if (d < see) { const p = C.threat, g = hypot(a.x - p.x, a.z - p.z) || 1, t = trunk(C, a.x + (a.x - p.x) / g * 24, a.z + (a.z - p.z) / g * 24, 12, 0.13, a.tree); if (!t) return false; const side = rnd(a, floor(t.x), 4) * TAU, lift = 3 + 3 * rnd(a, floor(t.z), 5), r = t.r + 0.045; a.next = t; C.scared(a); flyTo(a, { x: t.x + cos(side) * r, y: C.tiles.groundAt(t.x, t.z) + lift, z: t.z - sin(side) * r, h: side + Math.PI, pitch: 1.42, side, lift }, 8, 4.5); return true; }
      const s = slot(a, 7), T = clock(); if (s !== null) { const r = rnd(a, s, 1); a.job = r < 0.4 ? 'drum' : r < 0.75 ? 'peck' : 'climb'; a.t = 0; if (a.job === 'drum') C.fauna.emit('drum', a.x, a.abs, a.z); a.up1 = a.lift > 8 ? -1 : a.lift < 2.5 ? 1 : rnd(a, s, 2) < 0.6 ? 1 : -1; }
      if (a.job === 'climb' && a.t < 2.4) { const k = max(0, sin(a.t * 7)); a.lift += 0.5 * k * a.up1 * dt; a.side += 0.4 * k * dt; } this.hang(a, C);
      if (a.job === 'drum' && a.t < 1.1) a.pitch = 1.42 - 0.1 * abs(sin(a.t * 52)); else if (a.job === 'peck') a.pitch = 1.42 + (sin(T * 1.7) > 0 ? -0.22 * max(0, sin(T * 13)) : 0.1); return true;
    },
  },
  chickadee: songster('chickadee', 0.13),
  warbler: songster('warbler', 0.1),
  // the barred owl: upright on a stub against the trunk, its head turning to watch you go by; off without a sound
  owl: {
    place(a, C) { const t = trunk(C, a.x, a.z, 18, 0.15); if (!t) return false; a.tree = t; a.state = 'perch'; sit(a, this.seat(a, C, t, 1)); return true; },
    seat(a, C, t, s) { const side = rnd(a, s, 1) * TAU, r = t.r + 0.2; return { x: t.x + cos(side) * r, y: C.tiles.groundAt(t.x, t.z) + 3.6 + 2.2 * rnd(a, s, 2), z: t.z - sin(side) * r, h: side, pitch: 0 }; },
    step(a, dt, C, d, see) {
      const p = C.threat; if (a.state === 'flit') { if (!flit(a, dt)) a.pitch = -1.15 * min(1, a.t * 4, max(0, (a.fT - a.t) * 3)); return true; }
      if (d < see) { const g = hypot(a.x - p.x, a.z - p.z) || 1, t = trunk(C, a.x + (a.x - p.x) / g * 26, a.z + (a.z - p.z) / g * 26, 14, 0.15, a.tree); if (!t) return false; a.tree = t; C.scared(a); flyTo(a, this.seat(a, C, t, floor(t.x)), 7, 1.7); return true; }
      const s = slot(a, 9); if (s !== null) { a.gaze = (rnd(a, s, 1) - 0.5) * 3.4; if (rnd(a, s, 2) < 0.12 && C.fauna.light.day < 0.5) C.fauna.emit('owl', a.x, a.abs, a.z); }
      let to = a.gaze || 0; if (d < 45) { to = headingOf(p.x - a.x, p.z - a.z) - a.heading; to = Math.atan2(sin(to), cos(to)); to = max(-2.6, min(2.6, to)); } ease(a, 'headYaw', to, dt, 4); return true;
    },
  },
};

// --- in the air, by the clock alone: pos(a, t, C) puts it where it is at t -----------------------------------------------------
// Where they are kept: a cell of the map `cell` m wide has a flock with chance p, over water shoreAt lo..hi
export const AIR = {
  osprey: { cell: 300, p: 0.7, lo: -500, hi: -20, n: () => 1, near: 330, doy: [105, 265], when: (L) => 1 - L.night },
  swallow: { cell: 105, p: 0.5, lo: -45, hi: -13, n: (k) => 3 + floor(k * 4), near: 125, doy: [128, 226], when: (L) => (L.night > 0.4 ? 0 : 1) },
  bat: { cell: 95, p: 0.6, lo: -26, hi: -3, n: (k) => 2 + floor(k * 4), near: 70, doy: [120, 275], when: (L) => max(L.night, L.dusk > 0.7 && L.elev < 2 ? 1 : 0, L.dawn > 0.7 && L.elev < 0 ? 1 : 0) },
};
const wing = (a, w, r) => (t, k) => sin(t * w * (0.8 + 0.4 * hash(a.n, k)) + hash(a.n, k + 20) * TAU) * r * (0.7 + 0.5 * hash(a.n, k + 40));
function flutter(a, t, C, R, w, y0, y1) { const q = wing(a, w, R), s = wing(a, w * 2.3, R * 0.33); return { x: a.hx + q(t, 1) + s(t, 2), z: a.hz + q(t, 3) + s(t, 4), y: a.lvl + y0 + (y1 - y0) * (0.5 + 0.5 * sin(t * w * 1.7 + a.n)) }; }
const DIVE = 38; // s: each stretch of this long may hold one dive
export function ospreyAt(a, t) {
  const R = a.R, w = 7 / R, turn = (u) => ({ x: a.hx + cos(u * w + a.n) * R, z: a.hz + sin(u * w + a.n) * R * 0.8, y: a.lvl + 19 + 3 * sin(u * 0.23 + a.n) });
  const s = floor(t / DIVE), k = t - s * DIVE, dive = hash(a.n, s, 5) < 0.55, q = turn(t); q.fold = 0; q.pitch = 0.04; q.roll = -0.28; q.flap = sin(t * 0.7 + a.n) > 0.45 ? 1 : 0;
  if (!dive || k < 6) return q;
  const u = k - 6, h = turn(s * DIVE + 6); q.roll = 0; // it stops in the air, beating; folds and falls; under; up with it, heavily
  if (u < 3) return { ...h, y: h.y + 0.25 * sin(u * 5), pitch: 0.55, roll: 0, fold: 0, flap: 2.2, legs: 1, hold: true };
  if (u < 4.3) { const e = (u - 3) / 1.3; return { ...h, y: h.y + (a.lvl - h.y) * e * e, pitch: -1.35 * min(1, e * 4), roll: 0, fold: 0, tuck: 1, flap: 0, legs: e > 0.6 ? 1 : 0, hold: true }; }
  if (u < 5.2) return { ...h, y: a.lvl - 0.05, pitch: 0.2, roll: 0, fold: 0, flap: 1, wet: true, hold: true };
  const e = min(1, (u - 5.2) / 9), g = turn(t), m = e * e * (3 - 2 * e), got = hash(a.n, s, 6) < 0.6; return { x: h.x + (g.x - h.x) * m, z: h.z + (g.z - h.z) * m, y: a.lvl + (g.y - a.lvl) * m + 0.1, pitch: 0.3 * (1 - e), roll: -0.28 * e, fold: 0, flap: 1.5 * (1 - e) + q.flap * e, legs: got ? 1 : 0, fish: got };
}
const airMind = (at) => ({
  place(a, C) { a.lvl = C.world.levelAt(a.x, a.z, 3); a.R = 26 + 26 * rnd(a, 1, 1); a.state = 'air'; a.fold = 0; this.step(a, 0.016, C, 99, 0); return true; },
  step(a, dt, C) {
    const t = clock(), q = at(a, t, C), b = at(a, t + 0.08, C), dx = b.x - q.x, dz = b.z - q.z; a.x = q.x; a.z = q.z; a.abs = q.y; a.fold = q.fold || 0; a.legs = q.legs; a.fish = !!q.fish; a.tuck = q.tuck || 0;
    if (!q.hold && abs(dx) + abs(dz) > 1e-4) { const h = headingOf(dx, dz); a.turning = a.headed === undefined ? 0 : (a.turning || 0) + (Math.atan2(sin(h - a.headed), cos(h - a.headed)) / max(0.004, dt) - (a.turning || 0)) * min(1, 5 * dt); a.headed = a.heading = h; }
    a.pitch = q.pitch ?? max(-0.7, min(0.7, Math.atan2(b.y - q.y, hypot(dx, dz)))); a.roll = q.roll ?? max(-1, min(1, -(a.turning || 0) * 0.3)); a.phase += dt * (q.flap === undefined ? a.d.beat * (0.7 + 0.5 * hash(floor(t * 1.4), a.n)) : 2.1 * q.flap); a.glide = q.flap === 0; a.speed = 6;
    if (q.wet && !a.wet) { plunge(a, C, 1.7); if (rnd(a, floor(t / DIVE), 7) < 0.5) C.fauna.emit('osprey', a.x, a.abs + 1, a.z); } a.wet = !!q.wet; return true;
  },
});
MINDS.osprey = airMind(ospreyAt);
MINDS.swallow = airMind((a, t, C) => flutter(a, t, C, 13, 0.55, 0.7, 5.5));
MINDS.bat = airMind((a, t, C) => flutter(a, t, C, 6, 1.05, 1.4, 5));

// the flocks of the cells round (px, pz) that are up now: [{ id, kind, x, z }]
export function inTheAir(C, px, pz, doy) {
  const out = [], w = C.world, L = C.fauna.light, ice = C.fauna.frozen;
  for (const [kind, K] of Object.entries(AIR)) {
    if (ice || doy < K.doy[0] || doy > K.doy[1] || !(K.when(L) > 0.3)) continue;
    const n = Math.ceil(K.near / K.cell), ci = floor(px / K.cell), cj = floor(pz / K.cell);
    for (let j = cj - n; j <= cj + n; j++) for (let i = ci - n; i <= ci + n; i++) {
      const key = `${kind}:${i}:${j}`; let q = C.air.get(key);
      if (q === undefined) { q = null; const day = floor(doy / 3), sd = idOf(kind); if (hash(i, j, sd, day) < K.p) for (let k = 0; k < 9 && !q; k++) { const x = (i + hash(i, j, sd + k, 1)) * K.cell, z = (j + hash(i, j, sd + k, 2)) * K.cell; if (!w.isReady(x, z)) { q = undefined; break; } const s = w.shoreAt(x, z); if (s > K.lo && s < K.hi) q = { x, z, n: K.n(hash(i, j, sd, 3)) }; } if (q !== undefined) C.air.set(key, q); }
      if (q && hypot(q.x - px, q.z - pz) < K.near) for (let k = 0; k < q.n; k++) out.push({ id: `${key}:${k}`, kind, x: q.x, z: q.z });
    }
  }
  return out;
}

// --- fireflies, June and July after dark, over the grass and along the shore ------------------------------------------------
// Each has its place in the world and its own slow beat: up out of the dark over half a second and down again, never a blink,
// and a far one is a dimmer spot, not a smaller one, so nothing crawls.
export class Fireflies {
  constructor(scene) {
    const N = (this.N = 280), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); g.setAttribute('aS', new THREE.BufferAttribute(new Float32Array(N * 2), 2));
    this.u = { uT: { value: 0 }, uA: { value: 0 }, uH: { value: 800 } };
    const m = new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      vertexShader: `attribute vec2 aS; uniform float uT, uH; varying float vA;
void main() { float per = 3.6 + 3.0 * aS.x, k = fract(uT / per + aS.y) * per; vec3 p = position + vec3(sin(uT * 0.31 + aS.y * 40.0) * 0.7, sin(uT * 0.47 + aS.x * 31.0) * 0.25 + 0.35 * smoothstep(0.0, 1.5, k), cos(uT * 0.27 + aS.x * 23.0) * 0.7);
  vec4 q = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * q; float d = max(0.6, -q.z), s = uH * 0.13 / d; gl_PointSize = clamp(s, 4.0, 16.0); vA = smoothstep(0.0, 0.5, k) * (1.0 - smoothstep(1.0, 2.1, k)) * min(1.0, s * s / 16.0 + 0.2) * (1.0 - smoothstep(38.0, 55.0, d)); }`,
      fragmentShader: `uniform float uA; varying float vA; void main() { float r = length(gl_PointCoord - 0.5) * 2.0, c = exp(-r * r * 5.0) - 0.0067; if (c <= 0.0 || vA < 0.002) discard; gl_FragColor = vec4(mix(vec3(0.55, 0.9, 0.12), vec3(1.0, 1.0, 0.55), c * c) * c * vA * uA * 3.0, 1.0); }` });
    this.pts = new THREE.Points(g, m); this.pts.frustumCulled = false; this.pts.visible = false; this.pts.name = 'fireflies'; this.pts.renderOrder = 14; scene.add(this.pts); this.x = NaN; this.count = 0;
  }
  update(C, dt, px, pz) {
    const L = C.fauna.light, doy = C.day.doy, warm = smooth(152, 163, doy) * (1 - smooth(200, 212, doy)), on = warm * max(0, L.night - 0.35 * L.dawn); this.u.uA.value += (on - this.u.uA.value) * min(1, dt); const a = this.u.uA.value;
    if (a < 0.01) { this.pts.visible = false; return; } this.pts.visible = true; this.u.uT.value = clock() % 7200; this.u.uH.value = typeof innerHeight === 'number' ? innerHeight : 800;
    if (hypot(px - this.x, pz - this.z) < 6) return; this.x = px; this.z = pz;
    const S = 4, R = 52, n = floor(R / S), ci = floor(px / S), cj = floor(pz / S), P = this.pts.geometry.attributes.position, A = this.pts.geometry.attributes.aS, w = C.world; let k = 0;
    const cells = []; for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) if (i * i + j * j <= n * n) cells.push([i * i + j * j, ci + i, cj + j]); cells.sort((p, q) => p[0] - q[0]);
    for (const [, i, j] of cells) { if (k >= this.N) break; if (hash(i, j, 31) > 0.85) continue; const x = (i + hash(i, j, 32)) * S, z = (j + hash(i, j, 33)) * S; if (!w.isReady(x, z)) continue; const s = w.shoreAt(x, z); if (s < -3 || s > 45 || hash(i, j, 34) > 1.15 - s / 45) continue; const g = s < 0 ? w.levelAt(x, z, 3) : C.tiles.groundAt(x, z); P.setXYZ(k, x, g + 0.4 + 1.7 * hash(i, j, 35), z); A.setXY(k, hash(i, j, 36), hash(i, j, 37)); k++; }
    this.count = k; this.pts.geometry.setDrawRange(0, k); P.needsUpdate = A.needsUpdate = true;
  }
}
// wolves, somewhere over the ridges: some nights, one begins and the others come in
export function wolves(C, S) {
  const t = clock(), s = floor(t / 45); if (s !== S.wolf) { S.wolf = s; const night = C.fauna.light.night; if (night > 0.5 && hash(s, C.day.doy, 91) < 0.045) S.howl = pack(C, hash(s, 1, 92) * TAU, 700 + 1500 * hash(s, 2, 92)); }
  if (S.howl) { S.howl = S.howl.filter((q) => { if (t < q.t) return true; C.fauna.emit('wolf', q.x, q.y, q.z); return false; }); if (!S.howl.length) S.howl = null; }
}
export function pack(C, ang, dist) { const p = C.player, t = clock(), n = 3 + floor(hash(floor(t), 5) * 3), y = C.fauna.levelRef + 20, out = []; for (let i = 0; i < n; i++) out.push({ t: t + (i ? 1.6 + i * 1.3 + hash(floor(t), i) : 0), x: p.x + cos(ang) * dist + i * 14, y, z: p.z + sin(ang) * dist - i * 9 }); return out; }
