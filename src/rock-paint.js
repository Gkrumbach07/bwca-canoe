import * as THREE from 'three';

// The Shield's granite as the travel posters ink it (the owner's Unity game, Shore/RockPaint.hlsl, cut down to what a browser
// has time for), one paint for everything that is bedrock: the loose rocks and outcrops (rocks.js), the cliffs (cliffs.js) and
// the ground where it is bare rock (terrain.js). Fixed in the world, so a crack runs on from a slab into the ground beside it:
//   plates   the stone is parted into cells a few metres across by flat planes half way between their seeds; each cell has a
//            tone of its own (the stone's, a cream, a blue grey), changing at one clean edge
//   cracks   about half of those planes are open: one dark line, a few centimetres wide, that runs out toward a shut one. A
//            plane lying nearly along the surface draws nothing (it would trace every facet)
//   lichen   sage crust in patches and small orange dabs, on what looks up
//   the water's marks   a thin cream line at the water and a dark wet band over it (uRockWater: the lake's level by the canoe)
// Each mark's edge is a pixel wide and each is gone before it is too small to see, so nothing of it crawls.
export const rockUniforms = {
  uRockWater: { value: -1e4 },                                  // the still water's height round the canoe (water.js sets it)
  uRockCrack: { value: new THREE.Color(0x3a3f47) },
  uRockLichen: { value: [new THREE.Color(0x99a07a), new THREE.Color(0xd28742)] },
  uRockCream: { value: new THREE.Color(0xf0e2c8) },
};

// Needs the look's noise (shading.js glslNoise). p: the world position; n: its unit world normal; px: metres a pixel covers.
export const glslRock = /* glsl */ `
uniform float uRockWater;
uniform vec3 uRockCrack, uRockLichen[2], uRockCream;
vec3 rockHash3(ivec3 c) {
  uvec3 v = uvec3(c + 1048576) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3(v >> 8u) * (1.0 / 16777216.0);
}
vec3 rockKind(vec3 h) { return h.z < 0.42 ? vec3(1.0) : h.z < 0.74 ? vec3(1.1, 1.07, 1.02) : vec3(0.84, 0.88, 0.95); }
// albedo in, albedo out. marks: how much of the water's marks it takes (0 for ground, whose waterline the water draws)
vec3 rockPaint(vec3 albedo, vec3 p, vec3 n, float px, float marks) {
  const vec3 CELL = vec3(2.9, 4.4, 2.0);   // along the ice's way, up, across it
  float near = 1.0 - smoothstep(0.16, 0.4, px);
  if (near > 0.0) {
    vec2 a2 = vec2(dot(p.xz, vec2(0.5736, 0.8192)), dot(p.xz, vec2(0.8192, -0.5736)));
    vec3 nl = vec3(dot(n.xz, vec2(0.5736, 0.8192)), n.y, dot(n.xz, vec2(0.8192, -0.5736)));
    vec3 q = vec3(a2.x + 0.45 * sin(a2.y * 0.55 + p.y * 0.7), p.y, a2.y + 0.35 * sin(a2.x * 0.42 + p.y * 0.5 + 1.3)) / CELL;
    vec3 b = floor(q), f = q - b, ra = vec3(0.0), ha = vec3(0.0), rs[18], hs[18];
    float sy = f.y < 0.5 ? -1.0 : 1.0, best = 1e5;
    int ia = 0;
    for (int k = 0; k < 18; k++) {   // of the three layers of cells, the two this point stands between
      vec3 c = vec3(float(k % 3) - 1.0, float((k / 3) % 2) * sy, float(k / 6) - 1.0), h = rockHash3(ivec3(b + c)), r = c + 0.22 + 0.56 * h - f;
      rs[k] = r; hs[k] = h;
      float d = dot(r, r);
      if (d < best) { best = d; ra = r; ha = h; ia = k; }
    }
    float eb = 1e3, edge = 1e3, wide = 0.03, show = 0.0, shut = 0.0;
    vec3 hb = ha;
    for (int j = 0; j < 18; j++) {
      if (j == ia) continue;
      vec3 d = rs[j] - ra, g = d / CELL;
      float L = max(length(g), 1e-4), e = max(dot(0.5 * (ra + rs[j]), d) / L, 0.0), pair = fract(ha.x + hs[j].x);
      g /= L;
      if (e < eb) { eb = e; hb = hs[j]; }
      if (pair < 0.5 + 0.25 * abs(g.y)) shut = max(shut, 1.0 - min(e / 0.5, 1.0));
      else {
        float sn = length(g - nl * dot(g, nl));   // the plane's lean to the surface: 1 square to it, 0 along it
        float es = e / max(sn, 0.1);
        if (es < edge) { edge = es; wide = mix(0.018, 0.05, fract(pair * 7.3)); show = smoothstep(0.4, 0.65, sn); }
      }
    }
    vec3 kind = mix(0.5 * (rockKind(ha) + rockKind(hb)), rockKind(ha), clamp(eb / max(px, 0.004), 0.0, 1.0));
    albedo *= mix(vec3(1.0), kind, near);
    // lichen: sage crust with a cut edge, orange dabs a hand across, both on what looks up
    float up = smoothstep(0.35, 0.7, n.y);
    float s1 = lookFbm(p.xz / 0.9 + p.y * 0.7, 301u, 2), s0 = lookNoise(p.xz / 5.0, 303u), w1 = max(0.02, px * 0.6);
    float sage = smoothstep(0.68 - 0.14 * s0 - w1, 0.68 - 0.14 * s0 + w1, s1) * up * lookFade(0.9, px);
    albedo = mix(albedo, uRockLichen[0], 0.42 * sage);
    float s2 = lookNoise(p.xz / 0.22 + p.y * 2.0, 305u), w2 = max(0.03, px * 2.5);
    float dab = smoothstep(0.84 - w2, 0.84 + w2, s2 * (0.55 + 0.75 * lookNoise(p.xz / 1.7 + 9.0, 307u))) * smoothstep(0.1, 0.5, n.y) * lookFade(0.3, px);
    albedo = mix(albedo, uRockLichen[1], 0.65 * dab);
    float w = 0.5 * wide * (1.0 - 0.7 * shut), line = clamp((w - edge) / max(px, 0.004) + 0.5, 0.0, 1.0) * show * (1.0 - smoothstep(1.2, 3.0, px / max(wide, 1e-3)));
    if (marks <= 0.0) line *= 1.0 - smoothstep(0.7, 0.9, n.y); // (on level ground a lone crack is a pen line on the sand: only where the ground is a face)
    albedo = mix(albedo, uRockCrack, 0.85 * line);
  }
  if (marks > 0.0) {
    float h = p.y - uRockWater, top = 0.12 + 0.12 * lookNoise(p.xz / 0.7, 309u), e = max(0.01, 0.5 * fwidth(p.y));
    float wet = smoothstep(-0.02, 0.0, h) * (1.0 - smoothstep(top - e, top + e, h)) * marks;
    albedo *= mix(vec3(1.0), vec3(0.58, 0.6, 0.64), wet);
    float cream = (1.0 - smoothstep(0.03, 0.03 + 2.0 * e, h)) * smoothstep(-0.05 - e, -0.03, h) * (1.0 - smoothstep(0.05, 0.14, e)) * marks;
    albedo = mix(albedo, uRockCream, 0.75 * cream);
  }
  return albedo;
}
`;

// The paint in a look material whose mesh stands anywhere (instanced or not): the world position and normal as varyings,
// then the paint over its vertex colour. For onBeforeCompile, after applyLook.
export function applyRockPaint(shader, marks = '1.0') {
  Object.assign(shader.uniforms, rockUniforms);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vRockW;\nvarying vec3 vRockN;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>
  { vec4 rw = vec4( transformed, 1.0 ); vec3 rn = objectNormal;
  #ifdef USE_INSTANCING
    mat3 rim = mat3( instanceMatrix );
    rw = instanceMatrix * rw; rn = rim * ( rn / vec3( dot( rim[ 0 ], rim[ 0 ] ), dot( rim[ 1 ], rim[ 1 ] ), dot( rim[ 2 ], rim[ 2 ] ) ) );
  #endif
    vRockW = ( modelMatrix * rw ).xyz; vRockN = normalize( mat3( modelMatrix ) * rn ); }`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <color_pars_fragment>', '#include <color_pars_fragment>\nvarying vec3 vRockW;\nvarying vec3 vRockN;\n' + glslRock)
    .replace('#include <color_fragment>', `#include <color_fragment>\n  diffuseColor.rgb = rockPaint( diffuseColor.rgb, vRockW, normalize( vRockN ), length( fwidth( vRockW ) ), ${marks} );`);
}
