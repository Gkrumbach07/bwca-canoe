import { glslRock, rockUniforms } from './rock-paint.js';
import * as THREE from 'three';
import { applyLook } from './shading.js';
import { applyWet } from './weather.js';
import { applySnow, setSnowSeason } from './snow.js';
import { SPLAT, SPLAT_SUNNY, FLOOR_INKS, BED_PALETTE, BED_STEPS, BED_DEPTH_SCALE, BED_MATS, SPHAGNUM, SWAMP_FLOOR } from './terrain-build.js';
import { mireIce } from './land.js';
import { smoothstep } from './rng.js';

// The ground as a painted splat (docs/look.md, pass 1). Every vertex carries the weights of twelve ground
// materials (the bluff pass added the cliff and the scree, the shoreline pass a beach's sand and the wet margin at the
// waterline), the canopy shade over it and, under water, the depth of the bed (terrain-build.js splatAt);
// the fragment shader blends the materials through a warped world-space noise, so a transition is a soft
// irregular band a few metres wide and never a polygon edge, then mottles the result at three scales and
// darkens it under the canopy. The light is the shared smooth Lambert (shading.js).
//
// The palette lives in uniforms shared with the ground cover (groundcover.js uses the same glslGround on
// the class map under each tuft), so a tuft's root matches the ground it stands on. setGroundTint lets the
// day cycle or the season tint the whole floor at once.

const v3 = (c) => new THREE.Vector3(c[0], c[1], c[2]);
export const groundUniforms = {
  uGroundLit: { value: SPLAT.map((m) => v3(m.lit)) },
  uGroundShade: { value: SPLAT.map((m) => v3(m.shade)) },
  uGroundShadeK: { value: SPLAT.map((m) => m.shadeK) },
  uGroundSunny: { value: v3(SPLAT_SUNNY) },
  uBedPalette: { value: BED_PALETTE.map(v3) },
  uBedSteps: { value: new THREE.Vector4(...BED_STEPS) },
  // the lake bed's materials (terrain-build.js BED_MATS: sand, cobble, silt, bedrock, weed, the deep ooze), and the
  // water's clock and sun for the caustics (water.js writes both each frame); uBedLook: x the caustics' strength,
  // y the stones' contrast, z the ripples' and the joints' contrast
  uBedMats: { value: BED_MATS.map(v3) },
  uBedTime: { value: 0 },
  uBedSun: { value: new THREE.Vector3(0, 1, 0) },
  uBedLook: { value: new THREE.Vector3(0.4, 0.4, 1) },
  uGroundTint: { value: new THREE.Vector3(1, 1, 1) },
  // a fresh burn's ground (burns.js, terrain-build.js splatAt: the floor's w on land): the char and the pale ash in it
  uGroundChar: { value: [new THREE.Vector3(0.022, 0.02, 0.018), new THREE.Vector3(0.2, 0.195, 0.185)] },
  // x: the blend noise's reach (in weight units), y: how soft a band is (weight units; smaller is crisper),
  // z: the blend noise's size (m), w: how far the slow field pushes it about (m)
  uSplat: { value: new THREE.Vector4(0.7, 0.75, 2.2, 2.5) },
  uMottle: { value: new THREE.Vector3(0.14, 0.09, 0.07) },   // contrast of the 20 m, 3 m and 0.3 m mottle
  // the crisp break inside a band (pivot pass 2): x how far a 0.45–0.7 m noise pushes the blended weights
  // about, y how soft the edge it cuts is (weight units; widened to stay a pixel or two wide), z strength
  uSplatEdge: { value: new THREE.Vector3(1.1, 0.16, 0.85) },
  uRelief: { value: 0.22 },  // how far the fine relief tilts the shading normal
  // d2 land: the bog's sphagnum (terrain-build.js SPHAGNUM): its ochre, its rust patches, its shade
  uSphag: { value: [v3(SPHAGNUM.lit), v3(SPHAGNUM.rust), v3(SPHAGNUM.shade), v3(SPHAGNUM.ochre), v3(SPHAGNUM.bronze), v3(SPHAGNUM.wet)] },
  // the wetlands' standing water (groundMire): the tea-dark water of a bog pool or a marsh's open water, and the wet
  // peat round it (a multiplier on the ground's colour)
  uMirePool: { value: new THREE.Vector3(0.03, 0.024, 0.014) },
  uMirePeat: { value: new THREE.Vector3(0.74, 0.74, 0.66) },
  // wetlands round 2: the pools' ice (land.js mireIce: x frozen, y the slush of the melt, z the snow on it), and the
  // meadow's season (setLandSeason): [0] the multiplier on the meadow for the terrain, [1] for everything else that
  // draws the ground (the grass tufts, which take the season's tint of their own, groundcover.js uGrassTint, so theirs
  // is this over that)
  uMireIce: { value: new THREE.Vector3(0, 0, 0) },
  // the density round: the mire's floor (mire-relief.js, aRelief). The swamps' floor under the alder and the ash: dark
  // moss, last year's leaves and fern
  uSwampFloor: { value: [v3(SWAMP_FLOOR.moss), v3(SWAMP_FLOOR.litter), v3(SWAMP_FLOOR.fern)] },
  uMeadowSeason: { value: [new THREE.Vector3(1, 1, 1), new THREE.Vector3(1, 1, 1)] },
  // the season round: the thaw's ground (setLandSeason), 0 the summer .. 1 the snow's months: the moss, the bog's
  // sphagnum and the swamp's fern dulled to last year's straw and brown and the wet dark duff, the green back in late May
  uThaw: { value: 0 },
  // the painted floor (groundFloor; terrain-build.js FLOOR_INKS): the woods', the burn's and the meadow's low leaves, deep,
  // middle and light, and the two tones of what has fallen between them
  uFloorInk: { value: FLOOR_INKS.flat().map(v3) },
};
// The water standing on wet ground mirrors the sky, wet weather or not (weather.js wetSheen is only the rain's film):
// a GLSL statement for a look material's main at opaque_fragment, `gloss` an expression in scope (0..1). Schlick on
// water's 2 %, in the sky fill's colour (the hemisphere light), dimmed under a canopy (lookSky).
export const mireSheen = (gloss) => `
	#if NUM_HEMI_LIGHTS > 0
	{ float mk = ${gloss}; if ( mk > 0.0 ) {
		vec3 mv = normalize( vViewPosition ), mup = hemisphereLights[ 0 ].direction;
		float mf = 0.02 + 0.98 * pow( 1.0 - saturate( dot( normal, mv ) ), 5.0 );
		float msky = smoothstep( -0.1, 0.4, dot( reflect( -mv, normal ), mup ) );
		outgoingLight = mix( outgoingLight, mix( hemisphereLights[ 0 ].groundColor, hemisphereLights[ 0 ].skyColor, msky ) * 0.55 * lookSky, mf * mk );
	} }
	#endif
	#include <opaque_fragment>`;
export function setGroundTint(r, g, b) { groundUniforms.uGroundTint.value.set(r, g, b); }

// The land's season (wetlands round 2), each frame from the day cycle's (tiles.js setSeason): the pools' ice, and the
// sedge and the grass of the meadows (the marsh's EM1 sedge and cattail, the wet meadow's bluejoint, a dry opening's
// grass): green through the summer, tawny from late September, a weathered brown standing through the winter and the
// thaw, the new green coming up through it from mid-May. Multipliers on the meadow's colour (#a6a857), linear.
const MEADOW_SEASON = { summer: [0.95, 1.02, 0.86], tawny: [1.22, 0.84, 0.98], brown: [0.78, 0.56, 0.86] };
export function setLandSeason(season) {
  setSnowSeason(season); // the snow on everything (snow.js), by the same date
  const ice = mireIce(season), u = groundUniforms;
  u.uMireIce.value.set(ice.ice, ice.slush, ice.snow);
  const d = season.doy, M = MEADOW_SEASON, out = [0, 0, 0];
  if (d < 200) { const g = smoothstep(132, 168, d); for (let c = 0; c < 3; c++) out[c] = M.brown[c] + (M.summer[c] - M.brown[c]) * g; }
  else {
    const t = smoothstep(256, 282, d), b = smoothstep(292, 322, d);
    for (let c = 0; c < 3; c++) out[c] = (M.summer[c] + (M.tawny[c] - M.summer[c]) * t) * (1 - b) + M.brown[c] * b;
  }
  // (the thaw: brown from the first lasting snow, mid-November, to the middle of May, green again by its end)
  u.uThaw.value = d < 200 ? 1 - smoothstep(130, 152, d) : smoothstep(300, 325, d);
  const gt = season.grassTint || [1, 1, 1];
  u.uMeadowSeason.value[0].set(out[0], out[1], out[2]);
  u.uMeadowSeason.value[1].set(out[0] / gt[0], out[1] / gt[1], out[2] / gt[2]);
}

// groundRelief(world xz, metres per pixel) -> a small world-space tilt (x, z) for the shading normal: the
// slope of a soft noise a few metres across, so the light ripples over the ground as it does over real
// hummocks, and fades before it could shimmer. Added to the smooth normals (terrain-build.js).
// groundColor(world xz, weights A, weights B, weights C, floor, metres per pixel) -> linear albedo; the
// five-argument form (no C weights) is what the props' trail decal calls.
// floor = (canopy shade, sunny stand, bed, bed depth / BED_DEPTH_SCALE). Needs the look's noise (applyLook).
const NM = SPLAT.length;
export const glslGround = /* glsl */ `
uniform vec3 uGroundLit[${NM}];
uniform vec3 uGroundShade[${NM}];
uniform float uGroundShadeK[${NM}];
uniform vec3 uGroundSunny;
uniform vec3 uBedPalette[5];
uniform vec4 uBedSteps;
uniform vec3 uBedMats[6];
uniform float uBedTime;
uniform vec3 uBedSun, uBedLook;
uniform vec3 uGroundTint;
uniform vec3 uGroundChar[2];
uniform vec4 uSplat;
uniform vec3 uMottle;
uniform vec3 uSplatEdge;
uniform vec3 uSphag[6];
// d2 land: what the terrain's own vertices say of the survey (terrain-build.js aLand) before it calls groundColor: the
// bedrock's tint of the rock (1 = the granite as drawn) and the bog's sphagnum over the moss. The ground cover and the trail
// decal leave them as they are, and so draw as before.
vec3 groundRockTint = vec3(1.0);
float groundSphagnum = 0.0;
// the wetlands (terrain-build.js landW): how much water stands on the ground here (0 dry .. 1 a marsh), and what
// groundColor made of it: the share of this pixel that is a pool (flat and mirroring; terrain.js mireSheen)
uniform vec3 uMirePool, uMirePeat, uMireIce;
uniform vec3 uMeadowSeason[2];
uniform float uThaw;
// the thaw's dull (uThaw): a green's light kept, its colour gone to last year's straw and brown, a little darker and wetter
vec3 groundThaw(vec3 c, float k) {
  float l = dot(c, vec3(0.3, 0.55, 0.15));
  return mix(c, l * vec3(1.18, 0.96, 0.66) * 0.86, k);
}
float groundMire = 0.0, groundPool = 0.0;
// the density round (mire-relief.js mireAttr, the terrain's aRelief): the hummocks' shape here (-1 a hollow .. 1 a top),
// how much this is a mire floor whose pools lie in its hollows (0: the old painted pools), the water there (the pool
// itself on the 2 m ground, the pools' share on a coarser one) and the swamp's floor
uniform vec3 uSwampFloor[3];
float groundHummock = 0.0, groundMireK = 0.0, groundPoolT = 0.0, groundSwamp = 0.0;
// (wetlands round 2: 1 where the terrain itself calls groundColor, which takes the meadow's season in full; how glossy a
// pool is, 1 open water .. matt ice)
float groundSeasonK = 0.0, groundPoolGloss = 1.0;
float poolN = 0.0, poolT = 0.0, poolK = 0.0; // (groundColor's, from the land's branch to its end)
// what groundColor leaves for the wet look (weather.js applyWet): how porous the ground that shows is (the duff, the
// moss, the meadow, the burn and the shore's soil soak the rain up, 1; the rock, the cliff and the scree half as
// much; the lake bed is under water already, 0), how much of it is rock, and the canopy's shade over it
float groundPorosity = 1.0, groundRock = 0.0, groundCanopy = 0.0;
// each material's noise is a turn of the two shared fields (golden-angle steps), so any two neighbours
// meet along a noisy line
const vec4 SPLAT_CA = vec4(1.0000, -0.7374, 0.0874, 0.6084), SPLAT_SA = vec4(0.0000, 0.6755, -0.9962, 0.7936);
const vec4 SPLAT_CB = vec4(-0.9847, 0.8437, -0.2596, -0.4609), SPLAT_SB = vec4(-0.1742, -0.5367, 0.9657, -0.8874);
const vec4 SPLAT_CC = vec4(0.9397, -0.9239, 0.4226, 0.3007), SPLAT_SC = vec4(0.3420, 0.3827, -0.9063, 0.9537);
vec3 groundShaded(int i, vec3 lit, float s) { return mix(lit, uGroundShade[i], s * uGroundShadeK[i]); }
// The cliff's face where the ground shows it (the cliff meshes stand over most of it): dark green-grey, broken
// by water streaks (dark runs a metre or so across, longer than wide on a steep face), pale lichen in patches and
// now and then a rust stain. A multiplier on the lit colour.
vec3 cliffTone(vec2 p, float px) {
  float f = lookFade(1.2, px);
  float streak = lookFbm(mat2(0.94, 0.34, -0.34, 0.94) * p / vec2(0.8, 2.6), 41u, 2);
  vec3 t = vec3(1.0 - 0.28 * smoothstep(0.42, 0.22, streak) * f);
  float lich = smoothstep(0.6, 0.7, lookFbm(p / 2.2 + vec2(3.3, 1.7), 42u, 2)) * lookFade(2.2, px);
  t = mix(t, vec3(1.38, 1.42, 1.18), 0.75 * lich);
  float rust = smoothstep(0.76, 0.84, lookFbm(p / 5.0 + vec2(-7.1, 2.9), 43u, 2));
  return mix(t, vec3(1.5, 0.95, 0.62), 0.6 * rust);
}
// The scree: small blocks a few tens of centimetres across, a little lighter or darker each, with dark gaps
// between, from two hashed lattices turned against each other (crazy paving, no grid); low contrast, fading
// to the plain colour before it could shimmer.
vec3 screeTone(vec2 p, float px) {
  float f = lookFade(0.5, px);
  if (f <= 0.0) return vec3(1.0);
  vec2 q1 = p / 0.42, q2 = mat2(0.5, 0.866, -0.866, 0.5) * p / 0.55 + vec2(0.31, 0.77);
  vec2 f1 = fract(q1), f2 = fract(q2);
  float v = 0.5 * (lookHash(ivec2(floor(q1)), 44u) + lookHash(ivec2(floor(q2)), 45u));
  float e1 = min(min(f1.x, 1.0 - f1.x), min(f1.y, 1.0 - f1.y)), e2 = min(min(f2.x, 1.0 - f2.x), min(f2.y, 1.0 - f2.y));
  float gap = 1.0 - smoothstep(0.0, 0.09, min(e1, e2));
  return vec3(mix(1.0, (0.86 + 0.28 * v) * (1.0 - 0.22 * gap), f));
}
// ---- the lake bed (terrain-build.js bedPre, BED_MATS) ----
// Cobble: rounded stones on a jittered lattice, each its own size, squash and turn, its own grey, brown, rust or olive,
// domed (lighter at its crown, dark at its foot), over a matrix of gravel made the same way a third the size and dark
// between the pebbles. Fades to its mean before it could shimmer. A multiplier on the cobble's colour.
vec3 stoneTint(float h) {
  return h < 0.42 ? mix(vec3(0.86, 0.87, 0.9), vec3(1.1, 1.08, 1.05), h / 0.42)
    : h < 0.74 ? mix(vec3(1.08, 0.96, 0.82), vec3(0.84, 0.74, 0.6), (h - 0.42) / 0.32)
    : h < 0.87 ? vec3(1.14, 0.86, 0.62) : vec3(0.84, 0.88, 0.66);
}
// the stone nearest p on a lattice of cells size metres across: its cover (0..1), its colour's hash and its dome shading
float bedStone(vec2 p, float size, uint seed, out float hue, out float shade) {
  vec2 q = p / size, i = floor(q), r0 = q - i;
  float best = 9.0; hue = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 c = ivec2(i) + ivec2(x, y);
    vec2 o = vec2(float(x), float(y)) + vec2(lookHash(c, seed), lookHash(c, seed + 1u)) * 0.7 + 0.15 - r0;
    float a = lookHash(c, seed + 2u) * 6.2831853, ca = cos(a), sa = sin(a);
    float r = 0.36 + 0.2 * lookHash(c, seed + 4u);
    vec2 e = vec2(ca * o.x + sa * o.y, (-sa * o.x + ca * o.y) * 1.4) / r;
    float dn = length(e);
    if (dn < best) { best = dn; hue = lookHash(c, seed + 3u); }
  }
  shade = mix(0.62, 1.12, sqrt(max(0.0, 1.0 - min(best, 1.0) * min(best, 1.0))));
  return 1.0 - smoothstep(0.86, 1.0, best);
}
vec3 bedCobble(vec2 p, float px) {
  float F = lookFade(0.32, px);
  if (F <= 0.0) return vec3(0.9);
  // (the poster look: one size of stone in two flat tones with a quiet edge; the gravel between is one tone)
  float h1, s1;
  vec3 grav = vec3(0.66);
  float m = bedStone(p, 0.3, 37u, h1, s1);
  vec3 c = mix(grav, stoneTint(h1) * mix(0.84, 1.08, smoothstep(0.86, 0.94, s1)), m);
  return mix(vec3(0.9), mix(vec3(0.9), c, uBedLook.y), F);
}
// The sand's ripples: low crests ten centimetres apart along a wandering direction, a little lighter on one flank
float bedRipples(vec2 p, float px) {
  float f = lookFade(0.12, px);
  if (f <= 0.0) return 1.0;
  float w = lookFbm(p / 3.0, 31u, 2);
  vec2 dir = vec2(cos(w * 3.0), sin(w * 3.0));
  float ph = dot(p, dir) * 52.0 + 6.0 * lookNoise(p * 0.8, 32u);
  return 1.0 + 0.07 * uBedLook.z * (smoothstep(-0.25, 0.25, sin(ph)) * 2.0 - 1.0) * f; // (two flat tones, as the rest of the poster)
}
// The bedrock's joints and the dark stains in its hollows
float bedJoints(vec2 p, float px) {
  float f = lookFade(0.6, px);
  float j = abs(lookFbm(p / 1.6, 33u, 2) - 0.5);
  return 1.0 - 0.35 * uBedLook.z * (1.0 - smoothstep(0.012, 0.035, j)) * f - 0.12 * smoothstep(0.55, 0.75, lookFbm(p / 4.0, 34u, 2));
}
// The caustics: the bright net the ripples focus on a shallow bed in the sun, drifting; nothing at depth, in a stained
// lake, at a low sun or too far off to resolve
float bedCaustic(vec2 p, float depth, float secchi, float px) {
  float f = lookFade(0.5, px) * (1.0 - smoothstep(0.6, 3.5, depth)) * smoothstep(1.5, 4.0, secchi) * smoothstep(0.15, 0.5, uBedSun.y);
  if (f <= 0.0) return 0.0;
  float t = uBedTime;
  float a = lookFbm(p / 0.85 + vec2(t * 0.21, t * 0.13), 35u, 2), b = lookFbm(p / 0.65 - vec2(t * 0.16, -t * 0.19), 36u, 2);
  float c = 1.0 - abs(a - b) * 5.0;
  return pow(clamp(c, 0.0, 1.0), 5.0) * f;
}
// ---- the painted floor (the Unity game's PortageGroundCover) ----
// What makes a floor read as a floor is the size of its smallest shape: leaves and needles a few centimetres long, whole
// and flat, in drifts with bare duff between. All of it is computed on the ground itself: no cards, no texture. A cell
// holds one pointed leaf, turned and moved by the cell's hash, and the four cells round a pixel can reach it; a leaf
// shrinks to nothing as the density falls past its own hash, so a drift ends in a scatter of whole leaves. Every shape is
// cut to its own pixel and gone before it is under one; past that the same drifts stand as clusters half a metre across,
// and past those as their mean, so nothing shimmers.
// groundQ, groundA: the point as metres from a 64 m corner and which corner (the terrain gives its tile's own, exact where
// a world coordinate in 32 bits is a leaf's width off). groundLeafK 0: no single leaves (a tuft asks for its root's tone).
uniform vec3 uFloorInk[15];
vec2 groundQ = vec2(0.0);
ivec2 groundA = ivec2(0);
float groundExact = 0.0, groundLeafK = 1.0;
uvec2 floorPcg(uvec2 v) {
  v = v * 1664525u + 1013904223u; v.x += v.y * 1664525u; v.y += v.x * 1664525u;
  v ^= v >> 16u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; return v ^ (v >> 16u);
}
// n cells to 64 m, a leaf slim times as wide as long, whorl > 0: that many leaves round each cell's middle (bunchberry,
// starflower) -> x the cover, y the leaf's own number, z which side of its midrib
vec3 floorLeaves(vec2 q, ivec2 a64, float n, uint seed, float dens, float slim, float whorl, float px) {
  float size = 64.0 / n, vis = clamp(size * slim * (whorl > 0.0 ? 0.5 : 0.8) / px * 0.85 - 0.7, 0.0, 1.0);
  vec3 r = vec3(0.0);
  if (vis <= 0.0 || dens <= 0.0) return r;
  vec2 g = q / size, b0 = floor(g - 0.5);
  ivec2 ac = a64 * int(n) + 1048576;
  for (int k = 0; k < 4; k++) {
    vec2 cc = b0 + vec2(float(k & 1), float(k >> 1));
    uvec2 h = floorPcg(uvec2(ivec2(cc) + ac) + seed * uvec2(7919u, 104729u));
    float grown = clamp((dens - float((h.x >> 20u) & 1023u) / 1023.0) * 5.0, 0.0, 1.0);
    if (grown <= 0.0) continue;
    vec4 e = vec4(float(h.x & 1023u), float((h.x >> 10u) & 1023u), float(h.y & 1023u), float((h.y >> 10u) & 1023u)) / 1023.0;
    vec2 d = g - cc - 0.5 - (e.xy - 0.5) * 0.7;
    float turn = e.z * 6.2831853, id = fract(e.w * 7.7 + e.x), len = mix(0.4, 0.62, e.w) * (0.35 + 0.65 * grown), t;
    if (whorl > 0.0) {
      float st = 6.2831853 / whorl, ph = atan(d.y, d.x) + e.z * st, pk = floor(ph / st + 0.5);
      turn = pk * st - e.z * st; id = fract(e.w * 5.3 + pk * 0.381 + 2.0); len *= 0.9 * (0.82 + 0.3 * id);
    }
    float ca = cos(turn), sa = sin(turn), u = d.x * ca + d.y * sa, v = d.y * ca - d.x * sa;
    t = whorl > 0.0 ? u / len * 2.0 - 1.0 : u / len;
    float wide = len * slim * (whorl > 0.0 ? 0.6 : 1.0) * (1.0 - t * t) * (1.0 - 0.35 * t); // pointed at the tip, rounder at the stalk
    float cov = clamp((abs(t) < 1.0 ? wide - abs(v) : -1.0) * size / px + 0.5, 0.0, 1.0);
    r = mix(r, vec3(1.0, id, v > 0.0 ? 1.0 : 0.0), cov);
  }
  r.x *= vis;
  return r;
}
// c the floor's own colour; w its shares (the woods', the burn's, the meadow's); green how thick the low plants grow; s the shade
vec3 groundFloor(vec2 p, vec3 c, vec3 w, float green, float s, float tone, float px) {
  float sum = max(w.x + w.y + w.z, 1e-4);
  vec3 ink[5], k = w / sum, sh = mix(vec3(1.0), vec3(0.56, 0.68, 0.7), s);
  for (int i = 0; i < 5; i++) ink[i] = (uFloorInk[i] * k.x + uFloorInk[i + 5] * k.y + uFloorInk[i + 10] * k.z) * sh;
  if (uThaw > 0.004) for (int i = 0; i < 3; i++) ink[i] = groundThaw(ink[i], 0.85 * uThaw);
  ink[0] *= mix(vec3(1.0), uMeadowSeason[0], k.z * groundSeasonK); ink[1] *= mix(vec3(1.0), uMeadowSeason[0], k.z * groundSeasonK); ink[2] *= mix(vec3(1.0), uMeadowSeason[0], k.z * groundSeasonK);
  // two close tones of the bare floor, the duff and a mossier one, a clean edge between
  float te = max(0.02, px * 0.12), tk = mix(0.5, smoothstep(-te, te, tone), lookFade(3.0, px));
  c *= mix(vec3(0.84, 0.95, 0.82), vec3(1.05, 1.02, 1.0), tk);
  float gf = lookFade(4.5, px), herb = clamp((gf > 0.0 ? (lookFbm(p / 3.4 + vec2(3.7, -5.2), 71u, 2) - 0.5) * 5.5 * gf : 0.0) + 0.38, 0.0, 1.0) * green;
  vec2 q = groundQ; ivec2 a = groundA;
  if (groundExact < 0.5) { vec2 o = floor(p / 64.0); a = ivec2(o); q = p - 64.0 * o; }
  float slim = 0.42 * k.x + 0.42 * k.y + 0.13 * k.z, near = groundLeafK * (1.0 - smoothstep(0.03, 0.05, px));
  if (near > 0.0) {
    vec3 l = floorLeaves(q, a, 832.0, 11u, 0.75 * (1.0 - 0.5 * herb), slim * 0.6, 0.0, px);
    c = mix(c, l.y < 0.55 ? ink[3] : ink[4], l.x);
  }
  // the drifts past where a leaf can be told: clusters in three tones, then their mean
  float cl = lookFade(0.45, px), m = cl > 0.0 ? lookFbm(mat2(0.8, 0.6, -0.6, 0.8) * p / 0.42, 73u, 2) : 0.5, me = max(0.03, px * 1.4);
  vec3 mean = ink[0] * 0.3 + ink[1] * 0.45 + ink[2] * 0.25;
  vec3 far3 = mix(mix(ink[0], ink[1], smoothstep(-me, me, m - 0.42)), mix(ink[1], ink[2], 0.6), smoothstep(-me, me, m - 0.6));
  far3 = mix(mean, far3, 0.5 * cl); // (quiet: strong metre-wide tones read as camouflage, not as a floor)
  float he = max(0.24, px * 0.6), dk = mix(smoothstep(0.0, 0.9, herb), smoothstep(-he, he, herb - 0.42), gf);
  c = mix(c, far3, dk * mix(0.85, max(smoothstep(0.008, 0.026, px) * 0.85, 0.22), groundLeafK));
  if (near > 0.0 && herb > 0.0) {
    vec3 l = floorLeaves(q + 17.3, a, 288.0, 23u, herb * 1.05, slim, slim > 0.25 ? 5.0 : 0.0, px);
    c = mix(c, (l.y < 0.34 ? ink[0] : l.y < 0.76 ? ink[1] : ink[2]) * mix(1.0, 0.86, l.z), l.x);
    l = floorLeaves(q + 5.9, a, 480.0, 37u, herb * 1.05 - 0.1, slim, 0.0, px);
    c = mix(c, (l.y < 0.34 ? ink[0] : l.y < 0.76 ? ink[1] : ink[2]) * mix(1.0, 0.86, l.z), l.x);
  }
  return c;
}
uniform float uRelief;
vec2 groundRelief(vec2 p, float px) {
  const float e = 0.35;
  vec2 q = p / 3.2;
  float h = lookFbm(q, 21u, 2), hx = lookFbm(q + vec2(e, 0.0), 21u, 2), hz = lookFbm(q + vec2(0.0, e), 21u, 2);
  return -vec2(hx - h, hz - h) / e * uRelief * lookFade(3.2, px);
}
vec3 groundColor(vec2 p, vec4 wA, vec4 wB, vec4 wC, vec4 fl, float px) {
  // the blend field: two noises a few metres across, their coordinates pushed about by a slower field so
  // no band runs straight along a triangle edge
  vec2 warp = vec2(lookFbm(p / 23.0, 11u, 2), lookFbm(p / 23.0 + vec2(41.3, 17.9), 12u, 2)) - 0.5;
  vec2 q = (p + warp * uSplat.w) / uSplat.z;
  float fb = lookFade(uSplat.z, px);
  bool bn = fb > 0.0 || fl.z > 0.5; // (on land every use of the two is by fb: far ground skips them)
  float n1 = bn ? lookFbm(q, 13u, 3) - 0.5 : 0.0, n2 = bn ? lookFbm(q + vec2(7.31, -3.17), 14u, 3) - 0.5 : 0.0;
  // mottle at three scales, all low contrast; the fine two fade out before they could shimmer
  float m20 = lookFbm(p / 20.0 + vec2(5.1, 2.7), 16u, 2) - 0.5;
  float f3 = lookFade(3.0, px), f03 = lookFade(0.3, px);
  float m3 = f3 > 0.0 ? lookFbm(p / 3.0 + vec2(9.4, 1.3), 17u, 2) - 0.5 : 0.0;
  float m03 = f03 <= 0.0 ? 0.0 : lookFbm(mat2(0.866, 0.5, -0.5, 0.866) * p / 0.3 + vec2(3.7, 8.2), 18u, 2) - 0.5; // turned: no lattice
  float mottle = 1.0 + uMottle.x * m20 + uMottle.y * m3 * f3 + uMottle.z * m03 * f03;
  float floorW = 0.0;
  vec3 c;
  if (fl.z > 0.5) {
    // the lake bed: sand, cobble, silt and bedrock blended through the same noise as the land's materials, each with
    // its own pattern, a weed bed over them in ragged tufts, the deep holes going to the dark organic ooze, and the
    // caustics on a shallow bed in the sun. Its colour is the dry bed's: the water column tints and veils it (water.js).
    float d = fl.w * ${BED_DEPTH_SCALE.toFixed(1)};
    vec4 bw = wA;
    if (dot(bw, vec4(1.0)) < 0.01) bw = vec4(1.0, 0.0, 0.0, 0.0);
    vec4 hb = bw + uSplat.x * fb * (n1 * SPLAT_CA + n2 * SPLAT_SA) * smoothstep(0.0, 0.15, bw);
    float tb = max(max(hb.x, hb.y), max(hb.z, hb.w));
    vec4 kb = max(hb - tb + mix(1.0, 0.25, fb), 0.0);
    kb *= kb; kb /= dot(kb, vec4(1.0));
    vec3 sandC = uBedMats[0] * bedRipples(p, px);
    vec3 cobC = uBedMats[1] * (kb.y > 0.01 ? bedCobble(p, px) : vec3(0.9));
    vec3 siltC = uBedMats[2] * (1.0 + 0.12 * (lookFbm(p / 1.4, 38u, 2) - 0.5) * lookFade(1.4, px));
    vec3 rockC = uBedMats[3] * bedJoints(p, px);
    c = kb.x * sandC + kb.y * cobC + kb.z * siltC + kb.w * rockC;
    { float be = max(0.02, px * 0.12); c *= mix(1.0, mix(0.88, 1.07, smoothstep(-be, be, m3 + 0.25 * n1)), f3 * (1.0 - kb.w)); } // the bed's two tones in big shapes
    // the weed bed: ragged dark tufts half a metre or so across, thicker where the weights carry more
    float tuft = lookFbm(p / 0.55 + vec2(1.7, 4.1), 39u, 2) * 0.7 + lookFbm(p / 0.18, 40u, 2) * 0.3 * lookFade(0.18, px);
    float wd = smoothstep(0.62 - 0.45 * wB.x, 0.78 - 0.45 * wB.x, tuft + 0.35 * n2 * fb) * step(0.02, wB.x);
    c = mix(c, uBedMats[4] * (0.8 + 0.4 * tuft), wd * 0.9);
    c = mix(c, uBedMats[5], smoothstep(5.0, 13.0, d + 1.2 * n1) * 0.8);
    groundPorosity = 0.0; groundRock = 0.0;
    if (fl.y > 0.004) {
      // (the season round: the bed the date's low water bares, terrain-build.js splatAt: fl.y its height over the water.
      // The stones and the ledge dry paler; the silt is mud, wet and dark at the water, drying grey-brown up the flat,
      // and the sedge and the grass come in over it in patches, more of them the longer it has been dry: a late-summer
      // beaver meadow. The sedge takes the meadow's season.)
      float hgt = smoothstep(0.02, 0.45, fl.y);
      vec3 dry = c * mix(1.1, 1.45, hgt);
      float mn = lookFbm(p / 0.9 + vec2(-3.3, 2.2), 47u, 2);
      vec3 mud = uBedMats[2] * mix(vec3(0.9), vec3(1.95, 1.8, 1.6), hgt * (0.75 + 0.5 * mn)) * (1.0 + 0.18 * (mn - 0.5) * lookFade(0.9, px));
      // the sedge in clumps a metre or so across, gathered into drifts over the flat, olive and straw mixed
      float sn = lookFbm(p / 4.0 + vec2(4.1, -2.3), 45u, 2) * 0.6 + lookFbm(p / 0.8, 46u, 2) * 0.4 * lookFade(0.8, px) + 0.12 * n1 * fb;
      float sedge = smoothstep(0.6 - 0.22 * hgt, 0.66 - 0.22 * hgt, sn) * smoothstep(0.05, 0.25, fl.y);
      float sv = lookFbm(p / 0.35 + vec2(1.1, 7.7), 48u, 2);
      vec3 sedgeC = uGroundLit[2] * uMeadowSeason[0] * mix(vec3(0.62, 0.66, 0.5), vec3(1.15, 1.0, 0.72), sv) * (0.75 + 0.35 * sn);
      mud = mix(mud, mix(sedgeC, mud, 0.25 * (1.0 - lookFade(0.35, px))), sedge);
      c = mix(dry, mud, kb.z + wd * 0.9);
      groundPorosity = 1.0;
    } else c *= 1.0 + uBedLook.x * bedCaustic(p, d, fl.x * 10.0, px);
  } else {
    // each material's weight lifted or lowered by its noise; those within a band's softness of the top
    // share the pixel. Far away the noise fades and the band widens to the plain weighted blend.
    float amp = uSplat.x * fb;
    vec4 hA = wA + amp * (n1 * SPLAT_CA + n2 * SPLAT_SA) * smoothstep(0.0, 0.15, wA);
    vec4 hB = wB + amp * (n1 * SPLAT_CB + n2 * SPLAT_SB) * smoothstep(0.0, 0.15, wB);
    vec4 hC = wC + amp * (n1 * SPLAT_CC + n2 * SPLAT_SC) * smoothstep(0.0, 0.15, wC);
    vec4 onC = step(0.002, wC); // the cliff, the scree, the sand and the margin only where the vertices carry them
    float top = max(max(max(max(hA.x, hA.y), max(hA.z, hA.w)), max(max(hB.x, hB.y), max(hB.z, hB.w))), max(max(hC.x, hC.y), max(hC.z, hC.w)));
    float soft = mix(1.0, uSplat.y, fb);
    vec4 bA = max(hA - top + soft, 0.0), bB = max(hB - top + soft, 0.0), bC = max(hC - top + soft, 0.0) * onC;
    bA *= bA; bB *= bB; bC *= bC;
    float sum = dot(bA, vec4(1.0)) + dot(bB, vec4(1.0)) + dot(bC, vec4(1.0));
    bA /= sum; bB /= sum; bC /= sum;
    // Up close the soft band is cut again on a fine noise (0.45 and 0.7 m), so two materials meet along a
    // sharp ragged edge, the way a painted transition does, while how much of each shows still follows the
    // 2–6 m band. Only the materials already in the blend take part; the edge widens with the pixel so it
    // never aliases, and the whole thing fades back to the soft blend before the noise could shimmer.
    float ef = lookFade(0.45, px) * uSplatEdge.z;
    if (ef > 0.0) {
      float f1 = lookFbm(p / 0.7 + vec2(3.1, 7.7), 19u, 2) - 0.5, f2 = lookFbm(mat2(0.6, 0.8, -0.8, 0.6) * p / 0.45 + vec2(-5.3, 1.9), 20u, 2) - 0.5;
      vec4 cA = bA + uSplatEdge.x * (f1 * SPLAT_CA + f2 * SPLAT_SA) * step(0.02, bA);
      vec4 cB = bB + uSplatEdge.x * (f1 * SPLAT_CB + f2 * SPLAT_SB) * step(0.02, bB);
      vec4 cC = bC + uSplatEdge.x * (f1 * SPLAT_CC + f2 * SPLAT_SC) * step(0.02, bC);
      float t2 = max(max(max(max(cA.x, cA.y), max(cA.z, cA.w)), max(max(cB.x, cB.y), max(cB.z, cB.w))), max(max(cC.x, cC.y), max(cC.z, cC.w)));
      float e = max(uSplatEdge.y, 0.75 * px);
      vec4 eA = max(cA - t2 + e, 0.0) * step(0.02, bA), eB = max(cB - t2 + e, 0.0) * step(0.02, bB), eC = max(cC - t2 + e, 0.0) * step(0.02, bC);
      eA *= eA; eB *= eB; eC *= eC;
      float es = max(1e-6, dot(eA, vec4(1.0)) + dot(eB, vec4(1.0)) + dot(eC, vec4(1.0)));
      bA = mix(bA, eA / es, ef); bB = mix(bB, eB / es, ef); bC = mix(bC, eC / es, ef);
    }
    // the canopy's shade and the sunny stands: soft-edged patches out of the noise rather than ramps, so no
    // gradient follows the triangles the values were interpolated over
    float s = smoothstep(0.32, 0.68, fl.x + 0.4 * n2 * fb);
    float sunny = smoothstep(0.3, 0.7, fl.y + 0.35 * n1 * fb);
    groundRock = bB.x + bB.y + bB.z + bC.x + bC.y;
    groundPorosity = 1.0 - 0.5 * groundRock;
    groundCanopy = s;
    // (d2 land: the moss goes to the bog's sphagnum, ochre with rust patches a few metres across, where the survey says bog)
    vec3 mossC = groundShaded(1, uGroundLit[1], s);
    mossC *= mix(vec3(1.0), vec3(0.78, 0.82, 0.7), groundMireK); // (the density round: a wetland's moss is darker and wetter than the woods' cushions)
    if (groundSphagnum > 0.004) {
      // (the density round: the hummocks' tops in patches of ochre, rust and bronze, olive between, the hollows a wet
      // green; where the ground can't draw the hummocks, far off, the patches from the noise alone)
      float pn = lookFbm(p / 3.2 + vec2(2.3, -6.1), 61u, 2) + 0.1 * n1 * fb, pr = lookFbm(p / 2.1 + vec2(-4.4, 1.6), 67u, 2);
      float top = smoothstep(0.0, 0.45, groundHummock + 0.5 * (pn - 0.5));
      vec3 topC = mix(uSphag[3], uSphag[1], 0.85 * smoothstep(0.52, 0.66, pr));
      topC = mix(topC, uSphag[4], smoothstep(0.58, 0.7, pn) * (1.0 - smoothstep(0.5, 0.62, pr)));
      vec3 sph = mix(uSphag[0], topC, 0.85 * top);
      sph = mix(sph, uSphag[5], smoothstep(0.05, 0.55, -groundHummock));
      sph = mix(sph, uSphag[2], s * 0.8);
      mossC = mix(mossC, sph, groundSphagnum);
    }
    // (the density round: a swamp's floor, dark moss with last year's leaves in drifts and the fern's green through it)
    if (groundSwamp > 0.004) {
      float lit = 0.55 * smoothstep(0.58, 0.72, lookFbm(p / 1.8 + vec2(-3.1, 4.4), 65u, 2) + 0.12 * n2 * fb);
      float fern = smoothstep(0.55, 0.7, lookFbm(p / 1.7 + vec2(6.2, 1.3), 66u, 2));
      vec3 sw = mix(mix(uSwampFloor[0], uSwampFloor[1], lit), uSwampFloor[2], fern * (1.0 - lit));
      mossC = mix(mossC, mix(sw, uGroundShade[1], s * 0.6), groundSwamp);
    }
    // the wetlands (the owner, 2026-10-31: "make it look more like a bog"): the ground darker with the water in it, and
    // water standing among the hummocks and the sedge in pools a metre to a few across, more of it the wetter the
    // ground, a dark wet rim round each; none on the rock
    if (groundMire > 0.004 || groundMireK > 0.004) {
      poolK = smoothstep(0.2, 0.7, groundMire) * (1.0 - groundRock);
      poolN = lookFbm(p / 3.4 + vec2(-4.7, 8.3), 62u, 3) + 0.24 * (lookFbm(p / 0.8 + vec2(1.9, -2.2), 63u, 2) - 0.5) * lookFade(0.8, px);
      poolT = 0.77 - 0.2 * groundMire;
    }
    if (uThaw > 0.004) mossC = groundThaw(mossC, 0.85 * uThaw);
    c = bA.x * groundShaded(0, mix(uGroundLit[0], uGroundSunny, sunny), s)
      + bA.y * mossC + bA.z * groundShaded(2, uGroundLit[2], s) * mix(uMeadowSeason[1], uMeadowSeason[0], groundSeasonK) + bA.w * groundShaded(3, uGroundLit[3], s)
      + (bB.x * groundShaded(4, uGroundLit[4], s) + bB.y * groundShaded(5, uGroundLit[5], s) + bB.z * groundShaded(6, uGroundLit[6], s)) * groundRockTint + bB.w * groundShaded(7, uGroundLit[7], s);
    if (bC.x + bC.y > 0.0) c += (bC.x * groundShaded(8, uGroundLit[8] * cliffTone(p, px), s) + bC.y * groundShaded(9, uGroundLit[9] * screeTone(p, px), s)) * groundRockTint;
    if (bC.z + bC.w > 0.0) c += bC.z * groundShaded(10, uGroundLit[10], s) + bC.w * groundShaded(11, uGroundLit[11], s);
    // the floor's leaves (groundFloor): on the woods', the burn's and the meadow's shares; the rock, the bog and the swamp keep theirs
    floorW = (bA.x + bA.y + bA.z + bA.w) * (1.0 - max(groundMireK, max(groundSwamp, groundSphagnum)));
    if (floorW > 0.004) {
      vec3 fw = vec3(bA.x + bA.y, bA.w, bA.z);
      vec3 fc = groundFloor(p, c, fw, clamp(1.15 * bA.y + 0.8 * bA.x * (1.0 - 0.4 * sunny) + 0.85 * bA.w + 0.9 * bA.z, 0.0, 1.0), s, m3 + 0.2 * n2, px);
      c = mix(c, fc, smoothstep(0.35, 0.65, floorW));
    }
    // the bank at the water (PortageTerrain's soft bank): mud with gravel washed out of it in curved patches, and dark wet ones
    float bank = bB.w + bC.w;
    if (bank > 0.004) {
      float be = max(0.015, px * 0.35), bf = lookFade(1.2, px), b1 = 0.0, b2 = 0.0;
      if (bf > 0.0) { b1 = lookFbm(p / 1.5 + vec2(5.7, 1.9), 75u, 2); b2 = lookFbm(p / 1.1 + vec2(-2.3, 8.3), 76u, 2); }
      c *= mix(vec3(1.0), vec3(1.42, 1.48, 1.55), 0.8 * bank * mix(0.25, smoothstep(-be, be, b1 - 0.6), bf));
      c *= mix(1.0, 0.64, bank * mix(0.2, smoothstep(-be, be, b2 - 0.63), bf));
    }
    // a fresh burn (the real perimeters, burns.js; the floor's w on land): black char with pale ash in it over whatever
    // the ground was, broken into patches as it thins out over the first years; bare rock only sooted
    if (fl.w > 0.004) {
      float ch = smoothstep(0.12, 0.55, fl.w + 0.45 * (lookFbm(p / 7.0 + vec2(2.3, 5.9), 43u, 2) - 0.5) + 0.2 * n1 * fb);
      float ash = smoothstep(0.56, 0.8, lookFbm(p / 2.2 + vec2(8.1, 1.7), 44u, 2)) * (0.35 + 0.65 * lookFade(2.2, px));
      vec3 charC = mix(uGroundChar[0], uGroundChar[1], ash) * (1.0 + 1.6 * groundRock);
      c = mix(c, charC, ch * (1.0 - 0.5 * groundRock));
    }
  }
  c *= mix(mottle, 1.0 + uMottle.x * m20, floorW); // (the painted floor has its own small shapes)
  c *= vec3(1.0 + 0.06 * m20, 1.0, 1.0 - 0.06 * m20); // the slow mottle drifts a touch warm and cool too
  if (fl.z <= 0.5 && (groundMire > 0.004 || groundMireK > 0.004)) {
    c *= mix(vec3(1.0), uMirePeat, groundMire * (1.0 - groundRock));
    float edge = max(0.02, px * 0.06);
    groundPool = smoothstep(poolT, poolT + edge, poolN) * poolK;
    float rim = smoothstep(poolT - 0.07, poolT, poolN) * poolK;
    // (the density round: on a mire floor the water lies in the hollows the relief made, as much as the regime leaves
    // standing on the date: a saturated bog only its deepest, a marsh in May all its low ground; a ragged edge)
    if (groundMireK > 0.004) {
      float rn = smoothstep(0.25, 0.75, poolN), t = 1.0 - groundPoolT;
      float np = smoothstep(t, t + max(0.06, px * 0.1), rn) * (1.0 - groundRock);
      groundPool = mix(groundPool, np, groundMireK);
      rim = mix(rim, smoothstep(t - 0.18, t, rn) * step(0.01, groundPoolT), groundMireK);
      // (the hollows in the hummocks' shade, the tops catching the light: the relief read at eye level)
      c *= mix(vec3(1.0), vec3(1.1, 1.08, 1.03), max(groundHummock, 0.0) * groundMireK) * (1.0 - 0.32 * smoothstep(0.0, 0.8, -groundHummock) * groundMireK);
    }
    c *= 1.0 - 0.3 * rim * (1.0 - groundPool);
    // (wetlands round 2: frozen from freeze-up to ice-out, the lake's dates: pale matt ice with snow drifted on it in the
    // winter, and as it goes out the slush, dark and wet, the melt opening first round the edges)
    vec3 poolC = uMirePool;
    if (uMireIce.x > 0.004 && groundPool > 0.0) {
      float drift = smoothstep(0.62, 0.74, lookFbm(p / 1.1 + vec2(5.1, -3.3), 64u, 2) - 0.6 * max(poolN - poolT - 0.05, 0.0));
      vec3 iceC = mix(vec3(0.3, 0.33, 0.36), vec3(0.72, 0.74, 0.78), uMireIce.z * drift);
      float melt = min(1.0, 1.6 * uMireIce.y) * (1.0 - smoothstep(poolT + 0.02, poolT + 0.16, poolN));
      iceC = mix(iceC, vec3(0.075, 0.08, 0.078), 0.9 * sqrt(uMireIce.y));
      poolC = mix(poolC, iceC, uMireIce.x * (1.0 - melt));
      groundPoolGloss = 1.0 - uMireIce.x * (1.0 - melt) * (0.9 - 0.6 * uMireIce.y);
    }
    c = mix(c, poolC / max(uGroundTint, vec3(0.05)), groundPool);
    groundPorosity = mix(groundPorosity, 0.0, groundPool);
  }
  return c * uGroundTint;
}
vec3 groundColor(vec2 p, vec4 wA, vec4 wB, vec4 fl, float px) { return groundColor(p, wA, wB, vec4(0.0), fl, px); }
`;

export function makeTerrainMaterial() {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const vary = 'varying vec4 vSplatA;\nvarying vec4 vSplatB;\nvarying vec4 vSplatC;\nvarying vec4 vFloor;\nvarying vec4 vLand;\nvarying vec4 vRelief;\nvarying vec3 vLookWorld;\nvarying vec2 vFloorQ;\nflat varying ivec2 vFloorA;';
  m.onBeforeCompile = (shader) => {
    applyLook(shader, { wrap: 0 });
    Object.assign(shader.uniforms, groundUniforms, rockUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <color_pars_vertex>', '#include <color_pars_vertex>\nattribute vec4 aSplatA;\nattribute vec4 aSplatB;\nattribute vec4 aSplatC;\nattribute vec4 aFloor;\nattribute vec4 aLand;\nattribute vec4 aRelief;\n' + vary)
      .replace('#include <project_vertex>', '#include <project_vertex>\n\tvSplatA = aSplatA; vSplatB = aSplatB; vSplatC = aSplatC; vFloor = aFloor; vLand = aLand; vRelief = aRelief;\n\t{ vec2 t64 = floor( modelMatrix[ 3 ].xz / 64.0 ); vFloorA = ivec2( t64 ); vFloorQ = transformed.xz + ( modelMatrix[ 3 ].xz - 64.0 * t64 ); }\n\tvLookWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <color_pars_fragment>', '#include <color_pars_fragment>\n' + vary + '\n' + glslGround + glslRock)
      .replace('#include <color_fragment>', '\tfloat lookPx = length( fwidth( vLookWorld.xz ) ), lookPx3 = length( fwidth( vLookWorld ) );\n\tgroundRockTint = vec3( 1.0 ) + vLand.xyz; groundSeasonK = 1.0; groundSphagnum = max( vLand.w, 0.0 ); groundMire = max( -vLand.w, 0.0 ) + 0.85 * smoothstep( 0.55, 0.95, vLand.w );\n\tgroundHummock = vRelief.x; groundMireK = smoothstep( 0.02, 0.18, vRelief.y ); groundPoolT = clamp( ( vRelief.y - 0.2 ) / 0.8, 0.0, 1.0 ); groundSwamp = vRelief.z;\n\tgroundQ = vFloorQ; groundA = vFloorA; groundExact = 1.0;\n\tdiffuseColor.rgb *= groundColor( vLookWorld.xz, vSplatA, vSplatB, vSplatC, vFloor, lookPx );\n\tif ( groundRock > 0.3 ) diffuseColor.rgb = mix( diffuseColor.rgb, rockPaint( diffuseColor.rgb, vLookWorld, normalize( ( vec4( vNormal, 0.0 ) * viewMatrix ).xyz ), lookPx3, 0.0 ), smoothstep( 0.3, 0.6, groundRock ) * ( 1.0 - groundPool ) );')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n\t{ vec2 r = groundRelief( vLookWorld.xz, lookPx ) * ( 1.0 - vFloor.z ) * ( 1.0 + 1.5 * groundMireK ); normal = normalize( normal + mat3( viewMatrix ) * vec3( r.x, 0.0, r.y ) * ( 1.0 - groundPool ) ); normal = normalize( mix( normal, mat3( viewMatrix ) * vec3( 0.0, 1.0, 0.0 ), groundPool ) ); }')
      .replace('#include <opaque_fragment>', mireSheen('groundPool * 0.9 * groundPoolGloss'));
    // rain: the soil darkens most, the rock half as much and shines a little more; less sheen under the canopy
    applyWet(shader, { porosity: 'groundPorosity', gloss: '( 0.3 + 0.4 * groundRock ) * ( 1.0 - 0.7 * groundCanopy ) * ( 1.0 - vFloor.z )' });
    // the snow (snow.js): on the land, and on the pools and the lake bed once the ice is in (under the ice the bed is
    // hidden; a drawn-down flowage's bared mud, which is bed, snows with the winter), never through open water; the
    // canopy's shade is its shelter
    applySnow(shader, { shelter: 'groundCanopy', amount: 'mix( 1.0, uMireIce.x, step( 0.5, vFloor.z ) * ( 1.0 - step( 0.004, vFloor.y ) ) ) * ( 1.0 - groundPool * ( 1.0 - uMireIce.x ) )' });
  };
  m.customProgramCacheKey = () => 'look-terrain';
  return m;
}

// Wraps the typed arrays a build worker produced (see terrain-build.js) into a mesh in tile-local coordinates.
export function makeTerrainMesh(res, material) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(res.pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(res.nrm, 3, true));
  geo.setAttribute('aSplatA', new THREE.BufferAttribute(res.splatA, 4, true));
  geo.setAttribute('aSplatB', new THREE.BufferAttribute(res.splatB, 4, true));
  geo.setAttribute('aSplatC', new THREE.BufferAttribute(res.splatC || new Uint8Array(res.splatB.length), 4, true));
  geo.setAttribute('aFloor', new THREE.BufferAttribute(res.floor, 4, true));
  // d2 land: the survey's tint and sphagnum per vertex (signed, 0 = none: a v3 tile and the far terrain carry zeros)
  geo.setAttribute('aLand', new THREE.BufferAttribute(res.land || new Int8Array((res.pos.length / 3) * 4), 4, true));
  // the mire's floor (mire-relief.js mireAttr): the hummocks' shape, the pools, the swamp's floor (0 = the old ground)
  geo.setAttribute('aRelief', new THREE.BufferAttribute(res.relief || new Int8Array((res.pos.length / 3) * 4), 4, true));
  geo.setIndex(new THREE.BufferAttribute(res.idx, 1));
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  mesh.matrixAutoUpdate = false;
  return mesh;
}
