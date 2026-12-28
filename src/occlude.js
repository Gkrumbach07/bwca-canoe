// What stands behind the woods in front (2026-12-28, the owner: "are we rendering a lot of unnecessary things"). On the
// small map Ultra drew some 600 000 trees a frame and 99 % of them stood behind nearer trees or a hill; without them the
// picture is the same. The scene's own depth says which: after the scene pass it is reduced to one texel per block
// of pixels, the farthest thing seen in each block, and read back a frame or two later (a fence, never a wait). The
// culler (tiles.js) asks of each stand's box whether all of it lay behind every block it covers.
//
// It must never drop a tree that shows, so every doubt draws the tree:
//  - the box is tested in the camera the depth was drawn with, a block wider all round within WIDE_TO metres;
//  - outside that camera's view nothing is known: what was hidden stays so only until the eye has moved KEEP_FOR metres
//    (turning about hides and shows nothing; moving does);
//  - a stand must be hidden in STREAK depths running before it goes, and comes back at the first one that shows it.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const ACROSS = 430;          // about how many blocks the picture is wide (8 pixels each at 3440; fewer at a lower scale)
const WIDE_TO = 250;         // metres
const MIRROR_NEAR = 40;      // metres: what stands nearer than this hides nothing from the water's mirror, which sees under and past it
export const STREAK = 3;
export const KEEP_FOR = 6;   // metres

export class DepthGrid extends Pass {
  constructor(camera) {
    super();
    this.needsSwap = false;
    this.camera = camera;
    this.target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.material = new THREE.ShaderMaterial({
      uniforms: { tDepth: { value: null }, uNearFar: { value: new THREE.Vector2() }, uBlock: { value: 8 } },
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      // the farthest depth in the block, as metres along the view over the far plane, in 24 bits rounded up
      fragmentShader: /* glsl */ `
        uniform highp sampler2D tDepth;
        uniform vec2 uNearFar;
        uniform int uBlock;
        void main() {
          ivec2 size = textureSize(tDepth, 0), at = ivec2(gl_FragCoord.xy) * uBlock;
          float d = 0.0;
          for (int j = 0; j < uBlock; j++) for (int i = 0; i < uBlock; i++) d = max(d, texelFetch(tDepth, min(at + ivec2(i, j), size - 1), 0).x);
          float z = uNearFar.x / (uNearFar.y - d * (uNearFar.y - uNearFar.x));
          float v = min(ceil(z * 16777215.0) + 1.0, 16777215.0);
          float hi = floor(v / 65536.0), mid = floor((v - hi * 65536.0) / 256.0);
          gl_FragColor = vec4(hi, mid, v - hi * 65536.0 - mid * 256.0, 255.0) / 255.0;
        }`,
      depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
    });
    this.quad = new FullScreenQuad(this.material);
    this.pending = null;           // the readback under way
    this.levels = [];              // the grid and its halvings, each texel the farthest (z) and the nearest (n) of the four under it
    this.view = new Float64Array(16); this.px = 1; this.py = 1; this.ox = 0; this.oy = 0; // the camera of the grid in levels
    this.serial = 0;               // moves with each grid that comes in
    this.odo = 0; this.eye = null; // metres the eye has moved in all
    this.odoAt = 0;                // the same when the grid in levels was drawn
  }

  setSize(w, h) {
    const b = this.block = Math.max(2, Math.round(w / ACROSS));
    this.material.uniforms.uBlock.value = b;
    this.target.setSize(Math.max(1, Math.ceil(w / b)), Math.max(1, Math.ceil(h / b)));
    if (this.pending) this.pending.stale = true;
  }

  // once a frame, before the culling: the eye's way, and the readback when it is in
  // (hold: the last one is still being asked about)
  poll(renderer, camera, hold = false) {
    const E = camera.matrixWorld.elements;
    if (this.eye) this.odo += Math.hypot(E[12] - this.eye[0], E[13] - this.eye[1], E[14] - this.eye[2]);
    this.eye = [E[12], E[13], E[14]];
    const p = this.pending;
    if (!p || hold) return;
    const gl = renderer.getContext(), s = gl.clientWaitSync(p.sync, 0, 0);
    if (s === gl.TIMEOUT_EXPIRED) return;
    gl.deleteSync(p.sync);
    this.pending = null;
    if (s === gl.WAIT_FAILED || p.stale) return;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.buffer);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, this.bytes);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    this.build(p);
  }

  render(renderer, writeBuffer, readBuffer) {
    if (!this.enabled || this.pending || !readBuffer.depthTexture) return;
    const cam = this.camera, t = this.target, gl = renderer.getContext(), P = cam.projectionMatrix.elements;
    this.material.uniforms.tDepth.value = readBuffer.depthTexture;
    this.material.uniforms.uNearFar.value.set(cam.near, cam.far);
    renderer.setRenderTarget(t);
    this.quad.render(renderer);
    const n = t.width * t.height * 4;
    if (!this.buffer) this.buffer = gl.createBuffer();
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.buffer);
    if (!this.bytes || this.bytes.length !== n) this.bytes = new Uint8Array(n);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, n, gl.STREAM_READ); // (new storage each time: the browser keeps a copy of a fenced one)
    gl.readPixels(0, 0, t.width, t.height, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    // the grid's texels reach past the picture's edge when its size is no multiple of the block
    this.pending = {
      sync: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), w: t.width, h: t.height, odo: this.odo, far: cam.far, view: cam.matrixWorldInverse.elements.slice(),
      px: P[0], py: P[5], ox: P[8], oy: P[9], gx: readBuffer.width / this.block, gy: readBuffer.height / this.block,
    };
    gl.flush();
  }

  build(p) {
    const B = this.bytes, k = p.far / 16777215;
    let L = this.levels[0];
    if (!L || L.w !== p.w || L.h !== p.h) {
      this.levels = [];
      for (let w = p.w, h = p.h; ; w = (w + 1) >> 1, h = (h + 1) >> 1) { this.levels.push({ w, h, z: new Float32Array(w * h), n: new Float32Array(w * h) }); if (w === 1 && h === 1) break; }
      L = this.levels[0];
    }
    for (let i = 0, n = p.w * p.h, j = 0; i < n; i++, j += 4) L.n[i] = L.z[i] = (B[j] * 65536 + B[j + 1] * 256 + B[j + 2]) * k;
    for (let l = 1; l < this.levels.length; l++) {
      const S = this.levels[l - 1], D = this.levels[l];
      for (let y = 0, o = 0; y < D.h; y++) {
        const a = 2 * y * S.w, b = Math.min(2 * y + 1, S.h - 1) * S.w;
        for (let x = 0; x < D.w; x++, o++) {
          const i = 2 * x, j = Math.min(i + 1, S.w - 1);
          D.z[o] = Math.max(S.z[a + i], S.z[a + j], S.z[b + i], S.z[b + j]);
          D.n[o] = Math.min(S.n[a + i], S.n[a + j], S.n[b + i], S.n[b + j]);
        }
      }
    }
    this.view.set(p.view); this.px = p.px; this.py = p.py; this.ox = p.ox; this.oy = p.oy; this.gx = p.gx; this.gy = p.gy; this.odoAt = p.odo;
    this.serial++;
  }

  // the world box B[o..o+5] (least x, y, z, greatest x, y, z) against the grid: 1 hidden, 0 it may show, -1 partly out of the
  // picture and the rest hidden, -2 all out of it
  test(B, o, far = false) {
    const V = this.view, x0 = B[o], y0 = B[o + 1], z0 = B[o + 2], x1 = B[o + 3], y1 = B[o + 4], z1 = B[o + 5];
    let near = Infinity, u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity, behind = 0;
    for (let c = 0; c < 8; c++) {
      const x = c & 1 ? x1 : x0, y = c & 2 ? y1 : y0, z = c & 4 ? z1 : z0;
      const d = -(V[2] * x + V[6] * y + V[10] * z + V[14]);
      if (d < 1) { behind++; continue; }
      if (d < near) near = d;
      const u = (V[0] * x + V[4] * y + V[8] * z + V[12]) * this.px / d - this.ox, v = (V[1] * x + V[5] * y + V[9] * z + V[13]) * this.py / d - this.oy;
      if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
    }
    if (behind) return behind === 8 ? -2 : 0;
    return this.rect(u0, u1, v0, v1, near, far);
  }

  // The same for a small box, quicker and a little wider: the box squared to the view, so one point is turned, not eight
  // (some 15 000 chunks are asked about at each new depth)
  quick(B, o, far = false) {
    const V = this.view, hx = (B[o + 3] - B[o]) * 0.5, hy = (B[o + 4] - B[o + 1]) * 0.5, hz = (B[o + 5] - B[o + 2]) * 0.5;
    const x = B[o] + hx, y = B[o + 1] + hy, z = B[o + 2] + hz;
    const d = -(V[2] * x + V[6] * y + V[10] * z + V[14]), e = Math.abs(V[2]) * hx + Math.abs(V[6]) * hy + Math.abs(V[10]) * hz;
    if (d + e < 1) return -2;
    const near = d - e;
    if (near < 1) return 0;
    const back = d + e, px = this.px, py = this.py;
    const X = V[0] * x + V[4] * y + V[8] * z + V[12], ex = Math.abs(V[0]) * hx + Math.abs(V[4]) * hy + Math.abs(V[8]) * hz;
    const a = (X - ex) * px, b = (X + ex) * px, u0 = a / (a < 0 ? near : back) - this.ox, u1 = b / (b > 0 ? near : back) - this.ox;
    if (u0 > 1.02 || u1 < -1.02) return -2;
    const Y = V[1] * x + V[5] * y + V[9] * z + V[13], ey = Math.abs(V[1]) * hx + Math.abs(V[5]) * hy + Math.abs(V[9]) * hz;
    const f = (Y - ey) * py, g = (Y + ey) * py;
    return this.rect(u0, u1, f / (f < 0 ? near : back) - this.oy, g / (g > 0 ? near : back) - this.oy, near, far);
  }

  // the quick one, and the exact one where that cannot say it is hidden
  ask(B, o, far = false) { const r = this.quick(B, o, far); return r === 0 ? this.test(B, o, far) : r; }

  // the box's place in the picture against the grid (far: only by what stands MIRROR_NEAR off or more)
  rect(u0, u1, v0, v1, near, far = false) {
    const G = this.levels[0];
    const m = near < WIDE_TO ? 1 : 0; // (near by, a step sideways uncovers a block before the next depth is in)
    let i0 = Math.floor((u0 * 0.5 + 0.5) * this.gx) - m, i1 = Math.floor((u1 * 0.5 + 0.5) * this.gx) + m;
    let j0 = Math.floor((v0 * 0.5 + 0.5) * this.gy) - m, j1 = Math.floor((v1 * 0.5 + 0.5) * this.gy) + m;
    if (i1 < 0 || j1 < 0 || i0 >= G.w || j0 >= G.h) return -2;
    const part = i0 < -1 || j0 < -1 || i1 > G.w || j1 > G.h;
    i0 = Math.max(0, i0); j0 = Math.max(0, j0); i1 = Math.min(G.w - 1, i1); j1 = Math.min(G.h - 1, j1);
    let l = 0;
    while (((i1 >> l) - (i0 >> l) > 7 || (j1 >> l) - (j0 >> l) > 7) && l < this.levels.length - 1) l++;
    const L = this.levels[l];
    if (far) for (let j = j0 >> l; j <= j1 >> l; j++) for (let i = i0 >> l; i <= i1 >> l; i++) if (L.n[j * L.w + i] < MIRROR_NEAR) return 0;
    if (this.shows(l, i0, i1, j0, j1, near)) return 0;
    return part ? -1 : 1;
  }

  // whether anything in the blocks i0..i1, j0..j1 lies as far as `near`: looked up at level l, and where that says so, finer
  shows(l, i0, i1, j0, j1, near) {
    const L = this.levels[l];
    for (let j = j0 >> l; j <= j1 >> l; j++) for (let i = i0 >> l; i <= i1 >> l; i++) {
      if (L.z[j * L.w + i] < near) continue;
      if (l === 0) return true;
      const s = l - 1;
      if (this.shows(s, Math.max(i0, (2 * i) << s), Math.min(i1, ((2 * i + 2) << s) - 1), Math.max(j0, (2 * j) << s), Math.min(j1, ((2 * j + 2) << s) - 1), near)) return true;
    }
    return false;
  }

  dispose() { this.target.dispose(); this.material.dispose(); this.quad.dispose(); }
}

// What is remembered of n boxes: how many grids running each was hidden in, and the eye's way when last seen so
// (list, n: the ones not hidden, kept so nobody walks the rest each frame; good until the eye's way reaches `until`)
export const memory = (n) => ({ streak: new Uint8Array(n), odo: new Float64Array(n), list: null, n: 0, until: -1 });
export function listed(M, odo) {
  if (M.list && odo < M.until) return M;
  const all = M.streak.length;
  if (!M.list) M.list = new Int32Array(all);
  M.n = 0; M.until = Infinity;
  for (let i = 0; i < all; i++) {
    if (M.streak[i] >= STREAK && odo - M.odo[i] < KEEP_FOR) { const u = M.odo[i] + KEEP_FOR; if (u < M.until) M.until = u; }
    else M.list[M.n++] = i;
  }
  return M;
}
export function note(M, i, r, grid) {
  if (r === 0) M.streak[i] = 0;
  else if (r === 1) { if (M.streak[i] < STREAK) M.streak[i]++; M.odo[i] = grid.odoAt; }
}
export const hiddenNow = (M, i, odo) => M.streak[i] >= STREAK && odo - M.odo[i] < KEEP_FOR;
