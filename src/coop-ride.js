// Two in one canoe (the owner, 2026-12-26: "can two people go in one canoe ... first person in is driver the other sits and
// can fish and hunt while they move"). Whoever is in a canoe paddles it; E on it sits a friend in its bow (a third in the
// middle). The rider's own canoe stays where it lies. A rider is on foot to every other rule (player.mode 'walk', with
// player.ride set), so the rod, throwing, the hands and the book work from the seat; only where they are comes from the boat.
//
// The pose carries rd: [the paddler's id, the seat, the rider's turn off the bow]. Every screen draws the rider in the seat
// of the boat as that screen has it, never at the rider's own sent place, so nobody slides along the hull.
//
//   const ride = new CoopRide(coop, pointer)   (main.js, after CoopBoat); coop.ride; player.ride: { id, seat, ... } or null
import * as THREE from 'three';
import { SEATS, sheerY, floorAt } from './hull.js';
import { HULL_REACH } from './inventory.js';
import { note as uiNote } from './inv-ui.js';

const SEAT = { bow: SEATS.bow.x - 0.05, mid: -0.42 };
const REACH = HULL_REACH + 1; // m from the keel line, on foot: as far as a step out of it lands you
const TURN = 0.75;       // rad: how far the body turns on the seat (the head and the rod go on from there)
const BOARD_S = 0.55;    // s: from where you stand into the seat
const LAND_R = 3.6;      // m: ground to step out onto, from the seat
const WADE = 0.95;       // m: the water you can still stand in
const GONE_MS = 15000;   // ms: the paddler's connection lost this long and you are out (a stall of a few seconds only holds the boat still)
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), r3 = (v) => Math.round(v * 1000) / 1000;
const _p = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _o = new THREE.Vector3(1, 1, 1);

export class CoopRide {
  constructor(coop, pointer) {
    this.coop = coop; coop.ride = this; this.n = { in: 0, out: 0, over: 0 };
    const p = coop.g.player; p.ride = null; p.updateRide = (dt) => this.step(dt);
    if (pointer) pointer.register((ray, near) => this.targets(near));
    coop.poseFns.add((m) => { const r = p.ride; if (r && p.mode === 'walk') m.rd = [r.id, r.seat, r3(r.turn)]; });
    const swim = p.updateSwim.bind(p);
    p.updateSwim = (dt) => { swim(dt); this.swimFrame(); };
  }
  // a boat as this screen has it: { x, z, heading, m (its canoe frame), on: someone is paddling it, over } or null
  boatOf(id) {
    const c = this.coop, g = c.g;
    if (id === c.id) {
      const p = g.player, d = p.carry && p.carry.drop, rig = g.canoe.rig;
      if (p.mode === 'paddle') { rig.updateMatrixWorld(); return { x: p.x, z: p.z, heading: p.heading, m: rig.matrixWorld, on: true }; }
      if (p.mode !== 'walk' && p.mode !== 'swim' || !d) return null;
      const l = c.laid(d);
      if (l.length < 8) return null;
      return { x: d.x, z: d.z, heading: d.heading, m: _m.compose(_p.set(d.x, l[3], d.z), _q.set(l[4], l[5], l[6], l[7]), _o), on: false };
    }
    const r = c.remotes.get(id), B = r && r.boat, s = r && r.seen;
    if (!B || !s || B.hidden || s.m === 'carry') return null;
    B.root.updateMatrixWorld();
    return { x: B.x, z: B.z, heading: B.heading, m: B.root.matrixWorld, on: s.m === 'paddle', over: !!(s.m === 'swim' && s.ov) };
  }
  // the seat's place in it: { x, z, heading, top (the seat), floor (under the feet) }
  seatIn(b, seat) {
    const sx = SEAT[seat] || SEAT.bow, c = Math.cos(b.heading), s = -Math.sin(b.heading);
    const top = _p.set(sx, sheerY(sx) - SEATS.drop, 0).applyMatrix4(b.m).y, floor = _p.set(sx, floorAt(sx) + 0.02, 0).applyMatrix4(b.m).y;
    return { x: b.x + c * (sx + 0.07), z: b.z + s * (sx + 0.07), heading: b.heading, top, floor };
  }
  // for coop.js: where a friend who is riding is drawn here, or null
  drawnSeat(rd) {
    if (!Array.isArray(rd)) return null;
    const b = this.boatOf(rd[0]); if (!b || b.over) return null;
    const s = this.seatIn(b, rd[1]); s.heading = wrap(s.heading + (Number.isFinite(rd[2]) ? clamp(rd[2], -TURN, TURN) : 0));
    return s;
  }
  taken(id, seat) { for (const r of this.coop.remotes.values()) { const rd = r.seen && r.seen.rd; if (Array.isArray(rd) && rd[0] === id && rd[1] === seat) return r.id; } return null; }
  riders(id) { return ['bow', 'mid'].filter((s) => this.taken(id, s)).length; }

  // --- getting in -------------------------------------------------------------------------------------------------------
  // the paddled canoes within reach of (x, z)
  near(reach) {
    const g = this.coop.g, p = g.player, out = [];
    if (!this.coop.live) return out;
    for (const r of this.coop.remotes.values()) {
      if (!r.seen || r.seen.m !== 'paddle' || r.stale) continue;
      const b = this.boatOf(r.id); if (!b) continue;
      const d = g.inventory.hullDist(b, p.x, p.z);
      if (d <= reach && this.riders(r.id) < 2) out.push({ r, b, d });
    }
    return out.sort((a, c) => a.d - c.d);
  }
  free() { const p = this.coop.g.player; return !!p && p.mode === 'walk' && !p.ride && !p.seat && !p.teleporting && !!(p.carry && p.carry.drop); }
  offers(id) { return this.free() && this.near(REACH).some((n) => n.r.id === id); }
  targets(near) {
    const out = [], give = window.__game && window.__game.coopGive;
    if (!this.free()) return out;
    for (const { r, b } of this.near(REACH)) {
      const box = { x: b.x, y: _p.setFromMatrixPosition(b.m).y + 0.35, z: b.z, hx: 2.45, hy: 0.6, hz: 0.5, heading: b.heading }, hit = near.box(box);
      if (hit) out.push({ dist: hit.t, miss: hit.miss, target: { kind: 'canoe', ref: `ride:${r.id}`, label: `${r.name || 'your friend'}’s canoe`, e: { verb: 'Get in', run: () => this.board(r.id) }, q: give && give.ready ? { verb: 'Give money', run: () => give.moneyCard(r.id) } : null, box } });
    }
    return out;
  }
  swimFrame() {
    const p = this.coop.g.player;
    if (p.mode !== 'swim' || !p.swim || p.swim.hull || p.ride) return;
    const n = this.near(3)[0]; if (!n) return;
    p.prompt = { key: 'E', text: 'Climb in' };
    if (p.input.pressed('KeyE')) { p.leaveWater(p.level); this.board(n.r.id); }
  }
  board(id) {
    const g = this.coop.g, p = g.player;
    if (p.mode !== 'walk' || p.ride || p.teleporting || !this.boatOf(id)) return false;
    if (g.fishing && g.fishing.rodUp) g.fishing.stow();
    p.seat = null; p.act = null; p.speed = 0; p.yawRate = 0;
    p.ride = { id, seat: this.taken(id, 'bow') ? 'mid' : 'bow', turn: 0, t: 0, from: { x: p.x, z: p.z, y: p.altitude, h: p.heading }, floor: p.altitude, v: 0, lost: 0 };
    this.n.in++;
    return true;
  }

  // --- every frame in the seat (player.update) ----------------------------------------------------------------------------
  step(dt) {
    const c = this.coop, g = c.g, p = g.player, R = p.ride, w = g.world, st = g.canoe.state, r = c.remotes.get(R.id), now = performance.now();
    // the boat first, this frame's: drawn where it is now, with you in it
    if (r && c.live) { r.update(now); r.early = true; }
    const b = r && this.boatOf(R.id);
    if (!r || !c.live || r.stale) { if (!R.lost) R.lost = now; } else R.lost = 0;
    if (!b || b.over || (R.lost && now - R.lost > GONE_MS)) { this.leave(b && b.over ? 'over' : b ? 'gone' : 'boat'); return; }
    // two into one seat at once: the lower id keeps it
    const other = this.taken(R.id, R.seat);
    if (other && String(other) < String(c.id)) R.seat = R.seat === 'bow' ? 'mid' : 'bow';
    const S = this.seatIn(b, R.seat), x0 = p.x, z0 = p.z;
    R.t += dt;
    const k0 = clamp(R.t / BOARD_S, 0, 1), k = k0 * k0 * (3 - 2 * k0), F = R.from;
    // the body turns on the seat with the look while the rod is up or in first person, else it faces the bow
    const look = p.chase && Number.isFinite(p.chase.forwardYaw) ? wrap(p.chase.forwardYaw - S.heading) : 0, up = !!(p.fishing && p.fishing.rodUp) || !!p.bowUp;
    const want = up || (p.chase && p.chase.mode === 'first') ? clamp(look, -TURN, TURN) : 0;
    R.turn += (want - R.turn) * (1 - Math.exp(-dt * 7));
    p.x = F.x + (S.x - F.x) * k; p.z = F.z + (S.z - F.z) * k; R.floor = F.y + (S.floor - F.y) * k;
    p.heading = wrap(k < 1 ? F.h + wrap(S.heading + R.turn - F.h) * k : S.heading + R.turn);
    p.speed = 0; p.yawRate = 0; p.easeBoost(1, dt);
    const d = Math.hypot(p.x - x0, p.z - z0); R.v += ((dt > 0 && d < 4 && k >= 1 ? d / dt : 0) - R.v) * (1 - Math.exp(-dt * 6));
    const ft = p.foot || (p.foot = { y: R.floor, vy: 0, air: false, t: 0, land: 0, near: null, peak: 0 });
    ft.near = []; ft.y = ft.peak = R.floor; ft.air = false; ft.vy = 0; ft.land = 0; ft.sup = undefined;
    st.air = false; st.land = 0; st.stagger = 0; st.hustle = false; st.crouch = 0; st.speed = 0; st.moveFwd = 0; st.moveLat = 0; st.walkSpeed += (0 - st.walkSpeed) * (1 - Math.exp(-dt * 8));
    p._fx = p.x; p._fz = p.z;
    p.placeOnGround();
    if (k < 0.35) p.setMove('idle', dt, {}); else p.setMove('sit', dt, { top: S.top, heading: p.heading });
    const id = w.lakeIdAt(p.x, p.z); p.placeName = id > 0 ? w.lakeName(id) || 'Unnamed water' : p.placeName;
    if (k < 1 || up) return;
    const slow = R.v < 1.2, alone = !b.on, land = slow ? this.landing(b, S) : null;
    if (slow) p.prompt = { key: 'E', text: land ? 'Step out' : alone ? 'Take the paddle' : 'Over the side' };
    if (p.input.pressed('KeyE')) { if (land) this.leave('land', land); else if (alone) this.takeOver(); else this.leave('side'); }
  }
  // the nearest ground (a bank, the shallows, a dock) beside the hull to step onto, or null
  landing(b, S) {
    const p = this.coop.g.player, w = p.world, near = w.tiles ? w.tiles.treesNear(S.x, S.z, 6) : [], fx = Math.cos(b.heading), fz = -Math.sin(b.heading);
    for (let rr = 0.9; rr <= LAND_R; rr += 0.45) for (let i = 0; i < 16; i++) {
      const a = b.heading + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 8), x = S.x + Math.cos(a) * rr, z = S.z - Math.sin(a) * rr;
      const t = (x - b.x) * fx + (z - b.z) * fz, side = Math.abs(-(x - b.x) * fz + (z - b.z) * fx);
      if (Math.abs(t) < 2.7 && side < 0.75) continue; // (the hull itself)
      if (!w.isReady(x, z)) continue;
      const y = p.supportAt(x, z, S.floor + 1.1, near);
      if (y > S.floor + 1.1 || p.depthAt(x, z, y) > WADE) continue;
      const o = p.clearOf(x, z, y, near, {});
      if (o && o.hit && Math.hypot(o.x - x, o.z - z) > 0.3) continue;
      return { x, z, y };
    }
    return null;
  }
  leave(why, land = null) {
    const g = this.coop.g, p = g.player, R = p.ride, b = this.boatOf(R.id);
    if (g.fishing && g.fishing.rodUp) g.fishing.stow();
    const at = land || (why !== 'over' && b ? this.landing(b, this.seatIn(b, R.seat)) : null);
    p.ride = null; p.speed = 0; this.n.out++;
    if (at) { p.x = at.x; p.z = at.z; p.leaveWater(at.y); return; }
    // they have gone and there is no shore by you: back beside your own canoe, never left in the middle of a lake
    if (why === 'gone' || why === 'boat') {
      const d = p.carry && p.carry.drop, was = { x: p.x, z: p.z };
      if (d && Math.hypot(d.x - was.x, d.z - was.z) > 4) { p.teleport(d.x, d.z); uiNote('They’ve gone: you’re back at your canoe.', 5); return; }
    }
    if (why === 'over') this.n.over++;
    const h = b ? b.heading : p.heading; p.x += -Math.sin(h) * 1.1 * (why === 'over' ? -1 : 1); p.z += -Math.cos(h) * 1.1 * (why === 'over' ? -1 : 1);
    p.enterSwim();
  }
  // the paddler has left it afloat away from the shore: the paddle is yours (the two canoes change hands, coop-boat.js)
  takeOver() {
    const id = this.coop.g.player.ride.id;
    this.leave('side');
    if (this.coop.boat) this.coop.boat.take(id, 'Climb into the canoe');
  }
}
