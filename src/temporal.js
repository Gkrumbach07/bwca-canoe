// Temporal upscaling (2026-12-28; the setting "Temporal" under Anti-aliasing): the scene is drawn at the render scale,
// shifted by a different fraction of a pixel each frame, and this pass gathers the frames into a picture at the screen's
// own size: each frame adds what it saw, where it saw it, to the picture so far, which is first moved to where things
// are now. It smooths edges as multisampling does, and the inside of the leaves too, for less than either costs.
//
// What can go wrong is a trail: a thing that moved, looked up where it was not. So
//   - the picture so far is looked up through the depth: the land and the water by the camera's motion, what is inside
//     the box round the player (the canoe, the paddler, the load) by that box's own;
//   - and it is held to the range of colours this frame has round the pixel, so what is no longer there goes at once
//     (the water, the leaves in the wind and the animals, whose motion is not known, rest on this alone).
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { VIEW } from './coverage.js';

const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const BOX = { paddle: [new THREE.Vector3(-2.9, 0.02, -0.95), new THREE.Vector3(2.9, 1.7, 0.95)], walk: [new THREE.Vector3(-0.9, 0.06, -0.6), new THREE.Vector3(0.9, 2.2, 0.6)] };

export class TemporalPass extends Pass {
  constructor(camera) {
    super();
    this.needsSwap = false;
    this.enabled = false;
    this.camera = camera;
    this.box = BOX;
    this.follow = null;           // () => { matrix, kind }: the frame that moves with the player (main.js)
    const target = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.now = target(); this.then = target();
    this.index = 0; this.fresh = true;
    this.jitter = new THREE.Vector2();
    this.uniforms = {
      tNow: { value: null }, tDepth: { value: null }, tThen: { value: null },
      uLow: { value: new THREE.Vector2() }, uFull: { value: new THREE.Vector2() }, uJitter: { value: this.jitter },
      uInv: { value: new THREE.Matrix4() }, uPrev: { value: new THREE.Matrix4() }, uPrevBox: { value: new THREE.Matrix4() },
      uToBox: { value: new THREE.Matrix4() }, uBoxA: { value: new THREE.Vector3() }, uBoxB: { value: new THREE.Vector3() },
      uKeep: { value: 0 }, uYield: { value: 0.35 },
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D tNow, tThen;
        uniform highp sampler2D tDepth;
        uniform vec2 uLow, uFull, uJitter;
        uniform mat4 uInv, uPrev, uPrevBox, uToBox;
        uniform vec3 uBoxA, uBoxB;
        uniform float uKeep, uYield;
        varying vec2 vUv;
        // bright things are weighed down while frames are mixed, or one glint would outweigh ten frames of shade
        vec3 squash(vec3 c) { return c / (1.0 + max(c.r, max(c.g, c.b))); }
        vec3 stretch(vec3 c) { return c / max(1e-4, 1.0 - max(c.r, max(c.g, c.b))); }
        vec3 toY(vec3 c) { return vec3(dot(c, vec3(0.25, 0.5, 0.25)), dot(c, vec3(0.5, 0.0, -0.5)), dot(c, vec3(-0.25, 0.5, -0.25))); }
        vec3 fromY(vec3 c) { float t = c.x - c.z; return vec3(t + c.y, c.x + c.z, t - c.y); }
        // the picture so far, by a bicubic (Catmull-Rom, its corners left out): a bilinear one blurs a little each frame
        vec4 before(vec2 uv) {
          vec2 p = uv * uFull, c = floor(p - 0.5) + 0.5, f = p - c;
          vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
          vec2 w12 = w1 + w2, a = (c - 1.0) / uFull, b = (c + w2 / w12) / uFull, d = (c + 2.0) / uFull;
          vec4 s = texture2D(tThen, b) * w12.x * w12.y;
          s += texture2D(tThen, vec2(a.x, b.y)) * w0.x * w12.y + texture2D(tThen, vec2(d.x, b.y)) * w3.x * w12.y;
          s += texture2D(tThen, vec2(b.x, a.y)) * w12.x * w0.y + texture2D(tThen, vec2(b.x, d.y)) * w12.x * w3.y;
          return max(s / (w12.x * w12.y + (w0.x + w3.x) * w12.y + w12.x * (w0.y + w3.y)), 0.0);
        }
        void main() {
          vec2 q = vUv * uLow + uJitter;       // this pixel's place among the frame's samples
          ivec2 at = ivec2(floor(q)), top = ivec2(uLow) - 1;
          vec3 sum = vec3(0.0), m1 = vec3(0.0), m2 = vec3(0.0), lo = vec3(1e4), hi = vec3(-1e4);
          float wsum = 0.0, best = 0.0, zNear = 1.0;
          for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
            ivec2 s = clamp(at + ivec2(i, j), ivec2(0), top);
            vec3 c = toY(squash(max(texelFetch(tNow, s, 0).rgb, 0.0)));
            vec2 d = vec2(at + ivec2(i, j)) + 0.5 - q;
            float w = exp(-2.3 * dot(d, d));
            sum += c * w; wsum += w; best = max(best, w);
            m1 += c; m2 += c * c; lo = min(lo, c); hi = max(hi, c);
            zNear = min(zNear, texelFetch(tDepth, s, 0).x);  // the nearest thing round it: an edge moves with what is in front
          }
          vec3 cur = sum / wsum;
          vec4 h = uInv * vec4(vUv * 2.0 - 1.0, zNear * 2.0 - 1.0, 1.0);
          vec3 w = h.xyz / h.w;                // from the eye, along the world's axes
          vec3 b = (uToBox * vec4(w, 1.0)).xyz;
          bool mine = all(greaterThan(b, uBoxA)) && all(lessThan(b, uBoxB));
          vec4 o = (mine ? uPrevBox : uPrev) * vec4(w, 1.0);
          vec2 was = o.xy / o.w * 0.5 + 0.5;
          float age = 0.0;
          vec3 c = cur;
          if (uKeep > 0.0 && o.w > 0.0 && all(greaterThan(was, vec2(0.0))) && all(lessThan(was, vec2(1.0)))) {
            vec4 t = before(was);
            vec3 then = toY(squash(t.rgb));
            m1 /= 9.0; vec3 dev = sqrt(max(m2 / 9.0 - m1 * m1, 0.0));
            vec3 mn = max(lo, m1 - 1.25 * dev), mx = min(hi, m1 + 1.25 * dev);
            mn = min(mn, cur); mx = max(mx, cur);
            // pulled in toward the middle of the range, along the line to it
            vec3 mid = 0.5 * (mn + mx), ext = 0.5 * (mx - mn) + 1e-4, off = then - mid, u = abs(off / ext);
            float far = max(u.x, max(u.y, u.z));
            if (far > 1.0) then = mid + off / far;
            age = min(t.a, 24.0);
            // a new pixel takes what it is given; an old one a little, and most from a sample that fell close to it
            float a = max(1.0 / (age + 1.0), 0.06) * mix(0.35, 1.0, best);
            // what had to be pulled in was something else (a paddle's stroke, a bird): the more so, the sooner it goes
            float gone = smoothstep(1.0, 3.0, far) * uYield;
            a = max(a, gone); age *= 1.0 - gone;
            if (age < 1.0) a = 1.0;
            float wa = a, wt = 1.0 - a;
            c = (cur * wa + then * wt) / (wa + wt);
          }
          gl_FragColor = vec4(stretch(max(fromY(c), 0.0)), age + 1.0);
        }`,
    });
    this.quad = new FullScreenQuad(this.material);
    this._full = new THREE.Vector2();
    this._was = { pv: new THREE.Matrix4(), eye: new THREE.Vector3(), box: new THREE.Matrix4(), kind: null, look: new THREE.Vector3() };
    this._m = new THREE.Matrix4(); this._n = new THREE.Matrix4(); this._e = new THREE.Vector3(); this._l = new THREE.Vector3();
  }

  get output() { return this.now.texture; }

  // before the scene is drawn at w x h: the frame's shift, put into the camera (and taken out by after())
  before(w, h) {
    const cam = this.camera, P = cam.projectionMatrix.elements;
    const s = this._full.y ? this._full.y / h : 1.5, n = Math.max(8, Math.round(8 * s * s));
    this.index = (this.index + 1) % n;
    this.jitter.set(halton(this.index + 1, 2) - 0.5, halton(this.index + 1, 3) - 0.5);
    this._p8 = P[8]; this._p9 = P[9];
    P[8] -= (2 * this.jitter.x) / w; P[9] -= (2 * this.jitter.y) / h;
    VIEW.camera = cam; VIEW.bias = -Math.log2(Math.max(1, s)); // the cards' textures read as finely as the full picture would
  }
  after() { const P = this.camera.projectionMatrix.elements; P[8] = this._p8; P[9] = this._p9; VIEW.bias = 0; }

  render(renderer, writeBuffer, readBuffer) {
    const cam = this.camera, u = this.uniforms, W = this._was;
    renderer.getDrawingBufferSize(this._full);
    const w = this._full.x, h = this._full.y;
    if (this.now.width !== w || this.now.height !== h) { this.now.setSize(w, h); this.then.setSize(w, h); this.fresh = true; }
    const t = this.then; this.then = this.now; this.now = t;
    // everything from the eye of this frame, so nothing is a large number less another
    const eye = this._e.setFromMatrixPosition(cam.matrixWorld), look = this._l.setFromMatrixColumn(cam.matrixWorld, 2);
    if (eye.distanceTo(W.eye) > 4 || look.dot(W.look) < 0.8) this.fresh = true; // a cut: nothing to go on from
    const M = this._m, N = this._n;
    const P8 = cam.projectionMatrix.elements[8], P9 = cam.projectionMatrix.elements[9];
    this.after(); // (the picture is gathered on the unshifted grid)
    N.copy(cam.matrixWorldInverse).setPosition(0, 0, 0);            // the turn alone
    M.multiplyMatrices(cam.projectionMatrix, N);
    u.uInv.value.copy(M).invert();
    const dx = eye.x - W.eye.x, dy = eye.y - W.eye.y, dz = eye.z - W.eye.z;
    u.uPrev.value.copy(W.pv).multiply(N.makeTranslation(dx, dy, dz));
    const f = this.follow ? this.follow() : null;
    if (f) {
      // the box's frame, its place from the eye; its own motion: into the frame now, out of it as it was
      const B = N.copy(f.matrix); B.elements[12] -= eye.x; B.elements[13] -= eye.y; B.elements[14] -= eye.z;
      u.uToBox.value.copy(B).invert();
      u.uBoxA.value.copy(this.box[f.kind][0]); u.uBoxB.value.copy(this.box[f.kind][1]);
      if (W.kind === f.kind) u.uPrevBox.value.copy(W.pv).multiply(W.box).multiply(u.uToBox.value); else u.uPrevBox.value.copy(u.uPrev.value);
      W.box.copy(B); W.kind = f.kind;
    } else { u.uBoxA.value.set(1, 1, 1); u.uBoxB.value.set(0, 0, 0); W.kind = null; }
    W.pv.copy(M); W.eye.copy(eye); W.look.copy(look);
    cam.projectionMatrix.elements[8] = P8; cam.projectionMatrix.elements[9] = P9;
    u.tNow.value = readBuffer.texture; u.tDepth.value = readBuffer.depthTexture; u.tThen.value = this.then.texture;
    u.uLow.value.set(readBuffer.width, readBuffer.height); u.uFull.value.copy(this._full);
    u.uKeep.value = this.fresh ? 0 : 1;
    this.fresh = false;
    renderer.setRenderTarget(this.now);
    this.quad.render(renderer);
  }

  dispose() { this.now.dispose(); this.then.dispose(); this.material.dispose(); this.quad.dispose(); }
}
