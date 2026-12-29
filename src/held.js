// What a pass drew or kept last frame, used again for one more (2026-12-28): the view's trees (tiles.js) and the water's
// mirror (water.js), by turns, so no frame does both.
import * as THREE from 'three';
export const HOLD = { on: true, move: 0.6, give: 0.05 }; // metres the eye may move; radians a turn may be allowed for
const _wide = new THREE.Matrix4();
// The camera the thing was made for. It still serves the next frame when the view has turned no more than was allowed for
// (twice the last frame's turn, so nothing while the view is still) and has moved less than HOLD.move.
export class Held {
  constructor() { this.age = Infinity; this.version = -1; this.key = -1; this.give = 0; this.m = new Float64Array(16); this.p0 = 0; this.p5 = 0; }
  turned(E) { // (the angle between two turns, from the trace)
    const m = this.m, t = m[0] * E[0] + m[1] * E[1] + m[2] * E[2] + m[4] * E[4] + m[5] * E[5] + m[6] * E[6] + m[8] * E[8] + m[9] * E[9] + m[10] * E[10];
    return Math.acos(Math.max(-1, Math.min(1, (t - 1) / 2)));
  }
  serves(camera, version, key) {
    const E = camera.matrixWorld.elements, P = camera.projectionMatrix.elements, m = this.m;
    if (!HOLD.on || this.age > 0 || this.version !== version || this.key !== key || Math.abs(P[0] - this.p0) > 1e-4 || Math.abs(P[5] - this.p5) > 1e-4) return false;
    return Math.hypot(E[12] - m[12], E[13] - m[13], E[14] - m[14]) < HOLD.move && this.turned(E) <= this.give + 2e-4;
  }
  // made anew for this camera: the projection to make it with, as wide as the next frame may need
  take(camera, version, key) {
    const E = camera.matrixWorld.elements, P = camera.projectionMatrix.elements;
    const turn = this.turned(E) / (Math.min(this.age, 4) + 1);
    this.give = HOLD.on && turn < HOLD.give ? Math.min(HOLD.give, 2 * turn) : 0;
    this.m.set(E); this.p0 = P[0]; this.p5 = P[5]; this.version = version; this.key = key; this.age = 0;
    _wide.copy(camera.projectionMatrix);
    if (this.give > 0) { const W = _wide.elements; W[0] = 1 / Math.tan(Math.min(1.5, Math.atan(1 / P[0]) + this.give)); W[5] = 1 / Math.tan(Math.min(1.5, Math.atan(1 / P[5]) + this.give)); }
    return _wide;
  }
}
