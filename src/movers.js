// How the things that travel with you moved since the last frame, pixel by pixel, for the temporal picture (temporal.js,
// 2026-12-28). It took everything in a box round the canoe to move as the canoe does, so the paddle, which swings, was
// looked up where it had not been and its shaft frayed. Here the canoe, the paddler, the paddle and the load are drawn
// once more, small and plain: each pixel says how far across the picture its own piece of them came.
import * as THREE from 'three';

const vertexShader = /* glsl */ `
  #include <common>
  #include <skinning_pars_vertex>
  uniform mat4 uNow, uWas;            // from the mesh's space to the picture, unshifted: this frame and the last
  varying vec4 vNow, vWas;
  varying float vZ;
  #ifdef USE_SKINNING
    uniform highp sampler2D uBonesWas;
    mat4 boneWas(const in float i) {
      int size = textureSize(uBonesWas, 0).x, j = int(i) * 4, x = j % size, y = j / size;
      return mat4(texelFetch(uBonesWas, ivec2(x, y), 0), texelFetch(uBonesWas, ivec2(x + 1, y), 0), texelFetch(uBonesWas, ivec2(x + 2, y), 0), texelFetch(uBonesWas, ivec2(x + 3, y), 0));
    }
  #endif
  void main() {
    vec4 now = vec4(position, 1.0), was = now;
    #ifdef USE_SKINNING
      vec4 b = bindMatrix * now;
      now = bindMatrixInverse * (getBoneMatrix(skinIndex.x) * b * skinWeight.x + getBoneMatrix(skinIndex.y) * b * skinWeight.y + getBoneMatrix(skinIndex.z) * b * skinWeight.z + getBoneMatrix(skinIndex.w) * b * skinWeight.w);
      was = bindMatrixInverse * (boneWas(skinIndex.x) * b * skinWeight.x + boneWas(skinIndex.y) * b * skinWeight.y + boneWas(skinIndex.z) * b * skinWeight.z + boneWas(skinIndex.w) * b * skinWeight.w);
    #endif
    vNow = uNow * now; vWas = uWas * was;
    vec4 v = modelViewMatrix * vec4(now.xyz, 1.0);
    vZ = -v.z;
    gl_Position = projectionMatrix * v;
  }`;
const fragmentShader = /* glsl */ `
  uniform highp sampler2D tDepth;
  uniform vec2 uNearFar;
  varying vec4 vNow, vWas;
  varying float vZ;
  void main() {
    // what stands in front of it in the scene is not it
    float d = texelFetch(tDepth, ivec2(gl_FragCoord.xy), 0).x;
    if (vZ > uNearFar.x * uNearFar.y / (uNearFar.y - d * (uNearFar.y - uNearFar.x)) + 0.03) discard;
    gl_FragColor = vec4((vNow.xy / vNow.w - vWas.xy / vWas.w) * 0.5, 1.0, 1.0);
  }`;

const _clear = new THREE.Color(), _m = new THREE.Matrix4();
const finite = (m) => Number.isFinite(m.elements[0] + m.elements[12] + m.elements[15]);
export class Movers {
  constructor() {
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false;
    this.shared = { tDepth: { value: null }, uNearFar: { value: new THREE.Vector2() } };
    this.kept = new Map(); // mesh -> { twin, was (its place in the world), bones, at (the frame it was last drawn) }
    this.frame = 0;
  }
  twin(m) {
    const u = { ...this.shared, uNow: { value: new THREE.Matrix4() }, uWas: { value: new THREE.Matrix4() }, uBonesWas: { value: null } };
    const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader, fragmentShader, side: THREE.DoubleSide, toneMapped: false, blending: THREE.NoBlending });
    const t = m.isSkinnedMesh ? new THREE.SkinnedMesh(m.geometry, mat) : new THREE.Mesh(m.geometry, mat);
    if (m.isSkinnedMesh) { t.skeleton = m.skeleton; t.bindMode = m.bindMode; t.bindMatrix = m.bindMatrix; t.bindMatrixInverse = m.bindMatrixInverse; }
    t.matrixAutoUpdate = false; t.matrixWorldAutoUpdate = false; t.frustumCulled = false; t.visible = false;
    this.scene.add(t);
    return { twin: t, was: new THREE.Matrix4(), bones: null, at: -1 };
  }
  // rig: what moves with you; now, was: the picture's matrix from the world's axes at eye and eyeWas, unshifted.
  // The camera is still shifted as the scene was drawn. cut: the last frame is no guide
  render(renderer, camera, rig, depth, now, eye, was, eyeWas, cut) {
    const w = depth.image.width, h = depth.image.height, T = this.target;
    if (T.width !== w || T.height !== h) T.setSize(w, h);
    this.frame++;
    this.shared.tDepth.value = depth; this.shared.uNearFar.value.set(camera.near, camera.far);
    const used = [];
    if (rig) rig.traverseVisible((m) => {
      if (!m.isMesh || m.isInstancedMesh || !m.castShadow || !finite(m.matrixWorld)) return;
      let k = this.kept.get(m);
      if (!k) this.kept.set(m, k = this.twin(m));
      const t = k.twin, u = t.material.uniforms, fresh = cut || k.at !== this.frame - 1;
      t.visible = true; t.geometry = m.geometry; t.matrixWorld.copy(m.matrixWorld);
      const place = (out, pv, M, e) => { _m.copy(M); _m.elements[12] -= e.x; _m.elements[13] -= e.y; _m.elements[14] -= e.z; out.multiplyMatrices(pv, _m); };
      place(u.uNow.value, now, m.matrixWorld, eye);
      place(u.uWas.value, was, fresh ? m.matrixWorld : k.was, eyeWas);
      if (m.isSkinnedMesh) {
        const S = m.skeleton;
        if (!S.boneTexture) S.computeBoneTexture();
        if (!k.bones || k.bones.image.data.length !== S.boneMatrices.length) {
          const s = S.boneTexture.image.width;
          k.bones = new THREE.DataTexture(new Float32Array(S.boneMatrices.length), s, s, THREE.RGBAFormat, THREE.FloatType);
        }
        if (fresh) k.bones.image.data.set(S.boneMatrices);
        k.bones.needsUpdate = true;
        u.uBonesWas.value = k.bones;
      }
      used.push(m, k);
    });
    const alpha = renderer.getClearAlpha(), shadows = renderer.shadowMap.autoUpdate;
    renderer.getClearColor(_clear); renderer.setClearColor(0x000000, 0); renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(T); renderer.clear();
    if (used.length) renderer.render(this.scene, camera);
    renderer.setClearColor(_clear, alpha); renderer.shadowMap.autoUpdate = shadows;
    for (let i = 0; i < used.length; i += 2) {
      const m = used[i], k = used[i + 1];
      k.was.copy(m.matrixWorld); k.at = this.frame; k.twin.visible = false;
      if (k.bones) k.bones.image.data.set(m.skeleton.boneMatrices);
    }
    if (this.frame % 600 === 0) for (const [m, k] of this.kept) if (this.frame - k.at > 600) { this.scene.remove(k.twin); k.twin.material.dispose(); if (k.bones) k.bones.dispose(); this.kept.delete(m); }
    return T.texture;
  }
  dispose() { this.target.dispose(); for (const k of this.kept.values()) { k.twin.material.dispose(); if (k.bones) k.bones.dispose(); } this.kept.clear(); }
}
