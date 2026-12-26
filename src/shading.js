import * as THREE from 'three';

// The look's light model (docs/look.md, rule 2), one chunk every lit material composes: terrain, ground
// cover, trees, rocks, props, the canoe. Smooth Lambert from one warm key (the sun, with its cascaded
// shadows, see sunlight.js), cut into a few painted bands, plus the hemisphere fill as the sky probe.
//
// How a material composes it. Start from a MeshLambertMaterial (the chunk replaces three's
// lights_lambert_pars_fragment, so only Lambert materials take it) and call applyLook first in
// onBeforeCompile, then make your own patches; give the material a cache key that names its variant:
//
//   const m = new THREE.MeshLambertMaterial({ vertexColors: true });
//   m.onBeforeCompile = (shader) => {
//     applyLook(shader, { wrap: 0 });            // the light, the fog hook, the noise functions
//     shader.fragmentShader = shader.fragmentShader.replace(...);  // the material's own colour
//   };
//   m.customProgramCacheKey = () => 'look-mything';
//
// or let makeLookMaterial(params, { wrap, name, compile }) do exactly that.
//
// What a material gets:
//   moves     true for what moves through the world (the canoe, people, animals): no brush in the light's edges.
//   wrap      how far the key wraps past the terminator: 0 is Lambert (ground, rock, bark, props);
//             0.667 gives dotNL * 0.6 + 0.4 (foliage, which scatters light through itself); 'varying'
//             reads it per vertex from `attribute float aWrap` (vegetation: leaves wrap, bark does not).
//   lookSky   a fragment-scope float (default 1) the material may lower before the lights run to say how
//             much of the sky this point sees (a canopy overhead, say): it scales the hemisphere fill only.
//   lookHash / lookNoise / lookFbm   world-space value noise in both stages (see glslNoise below): integer
//             lattice hashes, so they are exact at any world coordinate and never seam.
//   the fog hook   lookFog.pars is declared after <fog_pars_fragment> and lookFog.fragment runs where
//             <fog_fragment> was. Both resolve to the one fog every material shares (fog.js, pass 4): two
//             colour ramps by distance, away from the sun and into it, blended by the angle to the sun.
//             The fog's functions are there for a material's own use, inside #ifdef USE_FOG:
//               fogAt(vFogDir)            vec4: the haze's colour (rgb) and how much it covers (a, 0..1)
//               fogApply(colour, vFogDir) the haze laid over a colour (what the hook does to gl_FragColor)
//             so foliage cards can, say, raise their alpha cutoff as fogAt(vFogDir).a grows, and puff into
//             flat shapes exactly where the haze flattens them. Set the strings before materials compile.
//
// Occlusion is not in the chunk: it is baked per vertex into the colour (occlusion.js). There is no
// screen-space pass. Shadows are three's sun shadows, softened and made stable in sunlight.js.

export const lookFog = {
  pars: '',
  fragment: '#include <fog_fragment>',
};

// World-space noise. Value noise on an integer lattice with a quintic fade; each fbm octave is turned and
// shifted so the lattice never lines up. Seeds are uints. Inputs are world metres divided by a scale.
export const glslNoise = /* glsl */ `
float lookHash(ivec2 c, uint seed) {
  uvec2 q = uvec2(c + 1048576) * uvec2(1597334677u, 3812015801u) + uvec2(seed * 747796405u, seed * 2891336453u);
  uint n = (q.x ^ (q.y >> 3u)) * 1597334677u;
  n ^= n >> 15u;
  n *= 2246822519u;
  return float(n >> 8u) * (1.0 / 16777216.0);
}
float lookNoise(vec2 p, uint seed) {
  vec2 i = floor(p), f = p - i;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  ivec2 c = ivec2(i);
  float a = lookHash(c, seed), b = lookHash(c + ivec2(1, 0), seed);
  float d = lookHash(c + ivec2(0, 1), seed), e = lookHash(c + ivec2(1, 1), seed);
  return mix(mix(a, b, u.x), mix(d, e, u.x), u.y);
}
// octaves 1..4, each half the size and half the weight of the last; result in [0, 1], mean 0.5
float lookFbm(vec2 p, uint seed, int octaves) {
  const mat2 turn = mat2(0.8, 0.6, -0.6, 0.8);
  float v = 0.0, amp = 0.5, norm = 0.0;
  for (int i = 0; i < 4; i++) {
    if (i >= octaves) break;
    v += amp * lookNoise(p, seed + uint(i) * 101u);
    norm += amp;
    amp *= 0.5;
    p = turn * p * 2.03 + vec2(17.3, -9.1);
  }
  return v / norm;
}
// how much of a detail scale metres across survives at px metres per pixel (1 near, 0 once it would alias)
float lookFade(float scale, float px) { return 1.0 - smoothstep(0.2 * scale, 0.6 * scale, px); }
`;

// The painted light (docs/plans/new-look-old-game.md; the Unity game's Poster.hlsl): the sun cut into LOOK's few flat bands
// with soft, antialiased edges, warm where it falls, and a cool shade that is still a shade of the surface's own colour.
//   the bands      a band's edge is never narrower than a pixel (fwidth), and where the light turns faster than a band a
//                  pixel (a far slope, a rough mesh) the bands melt back into the smooth ramp: nothing to shimmer.
//   the brush      a slow stroke fixed in the world pushes the edges a little off the true line; gone before it is a few
//                  pixels wide. Not on what moves (moves: true), over which it would swim, nor on leaves (their sprite's
//                  own dabs break the edge: lookEdge).
//   the cast shade the shadow map's soft edge drawn in, on the same stroke.
//   the night      under the moon and the stars every surface goes toward one dim value of itself, so the shore is a shape.
// `?paint=0` compiles the plain Lambert look instead, for a before and after.
export const PAINT = !(typeof location !== 'undefined' && /[?&]paint=(0|off)\b/.test(location.search));
export const LOOK = {
  uPaint: { value: new THREE.Vector4(3, 0.09, 0.5, 0) },    // bands, an edge's half width (of a band), how far shade keeps the surface's hue, night 0..1 (daycycle.js)
  uPaintBrush: { value: new THREE.Vector2(0.3, 1.9) },      // how far the stroke pushes an edge (of a band), its size (m)
};
const glslPaint = /* glsl */ `
uniform vec4 uPaint;
uniform vec2 uPaintBrush;
float lookLum( vec3 c ) { return dot( c, vec3( 0.3, 0.59, 0.11 ) ); }
// x 0..1 cut into the bands
float paintBand( float x ) {
  float v = clamp( x, 0.0, 1.0 ) * uPaint.x, w = fwidth( v );
  float s = clamp( 0.75 * w, uPaint.y, 0.5 ), f = min( floor( v ), uPaint.x - 1.0 );
  float b = ( f + smoothstep( 0.5 - s, 0.5 + s, v - f ) ) / uPaint.x;
  return mix( b, clamp( x, 0.0, 1.0 ), smoothstep( 0.35, 1.0, w ) );
}
// a painter's level strokes in the world, about -0.5..0.5, two sizes
float paintBrush( vec3 toEye ) {
  vec3 p = cameraPosition - ( vec4( toEye, 0.0 ) * viewMatrix ).xyz;
  vec2 q = vec2( p.x * 0.8 + p.z * 0.6, p.y * 1.7 + ( p.z * 0.8 - p.x * 0.6 ) * 0.6 ) / uPaintBrush.y;
  float px = length( toEye ) * 0.0012 / uPaintBrush.y, keep = lookFade( 0.4, px );
  return keep > 0.0 ? keep * ( lookNoise( q * 0.55, 911u ) * 0.68 + lookNoise( q * vec2( 1.9, 2.6 ) + 17.0, 912u ) * 0.32 - 0.5 ) : 0.0;
}
// a surface under the night sky
vec3 paintNight( vec3 c ) {
  float l = lookLum( c );
  return mix( c, mix( vec3( l ), c, 0.45 ) * ( 0.05 + 0.4 * l ) / max( l, 1e-3 ), 0.7 * uPaint.w );
}
`;

// The light: three's Lambert pair with the direct term wrapped and banded, and the indirect (the hemisphere, the sky
// probe) scaled by lookSky. `wrapExpr` is GLSL: a constant or the per-vertex varying. The sun comes in with its cast
// shadow apart (lookCast, see SUN_CHUNK); a lamp or a fire is left smooth: its falloff is its shape.
function lightChunk(wrapExpr, varyingWrap, moves) {
  return /* glsl */ `
varying vec3 vViewPosition;
${varyingWrap ? 'varying float vLookWrap;' : ''}
float lookSky = 1.0;
float lookEdge = 0.0;   // a material's own push on the bands' edges (a leaf's dab), in bands
vec3 lookShade = vec3( 1.0 );   // what a material's colour keeps out of the sun (a lit dab goes out in the shade)
float lookCast = 1.0;   // the sun's cast shadow here, 1 lit
float lookFar = 0.0;    // 1 while the light is the sun or the moon
float lookLit = 0.0;    // how much of it the surface took
struct LambertMaterial {
  vec3 diffuseColor;
  float specularStrength;
};
${PAINT ? glslPaint : ''}
void RE_Direct_Look( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
  float w = ${wrapExpr};
  float k = saturate( ( dot( geometryNormal, directLight.direction ) + w ) / ( 1.0 + w ) );
  ${PAINT ? `if ( lookFar > 0.5 ) {
    float brush = ${varyingWrap || moves ? '0.0' : 'paintBrush( vViewPosition ) * uPaintBrush.x'};
    k = paintBand( k + ( brush + lookEdge ) / uPaint.x );
    lookLit = max( lookLit, k * lookCast * step( 0.02, directLight.color.g ) );
    reflectedLight.directDiffuse += k * lookCast * directLight.color * BRDF_Lambert( paintNight( max( material.diffuseColor, vec3( 0.0 ) ) ) );
    return;
  }` : 'k *= lookCast;'}
  reflectedLight.directDiffuse += k * directLight.color * BRDF_Lambert( material.diffuseColor );
}
void RE_IndirectDiffuse_Look( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
  // (never below nothing: an edge's sample can lie off its triangle, and the colour carried there under zero; divided by, it was a white dot)
  vec3 dif = max( material.diffuseColor, vec3( 0.0 ) );
  reflectedLight.indirectDiffuse += max( irradiance, vec3( 0.0 ) ) * lookSky * BRDF_Lambert( dif );
  ${PAINT ? `// a coloured thing in shade keeps its hue: that much of the sky's light on it counts as white (grey stone stays cool)
  vec3 a = paintNight( dif ) * max( mix( lookShade, vec3( 1.0 ), lookLit ), vec3( 0.0 ) );
  float mx = max( a.r, max( a.g, a.b ) ), col = saturate( ( mx - min( a.r, min( a.g, a.b ) ) ) / max( mx, 1e-4 ) * 1.6 - 0.2 );
  reflectedLight.indirectDiffuse *= a / max( dif, vec3( 1e-4 ) );
  reflectedLight.indirectDiffuse = mix( reflectedLight.indirectDiffuse, a * lookLum( reflectedLight.indirectDiffuse ) / max( lookLum( a ), 1e-4 ), uPaint.z * col * ( 1.0 - lookLit ) * ( 1.0 - uPaint.w ) );` : ''}
}
#define RE_Direct RE_Direct_Look
#define RE_IndirectDiffuse RE_IndirectDiffuse_Look
`;
}
// three's light loops with the sun's shadow kept apart from its colour, so the bands and the shadow's edge are each
// drawn as a painter's, and the moon and the sun told from the lamps
const SUN_CHUNK = (() => {
  if (!PAINT) return null;
  let c = THREE.ShaderChunk.lights_fragment_begin;
  const line = 'directLight.color *= ( directLight.visible && receiveShadow ) ? getSunShadow( sunShadowMap[ i ], sunLightShadow, UNROLLED_LOOP_INDEX ) : 1.0;';
  if (!c.includes(line) || !c.includes('getSunLightInfo( sunLight, directLight );') || !c.includes('getDirectionalLightInfo( directionalLight, directLight );')) { console.warn('shading: the light loop changed, the painted light is plain'); return null; }
  c = c.replace('getSunLightInfo( sunLight, directLight );', 'getSunLightInfo( sunLight, directLight );\n\t\tlookFar = 1.0;')
    .replace(line, `lookCast = ( directLight.visible && receiveShadow ) ? getSunShadow( sunShadowMap[ i ], sunLightShadow, UNROLLED_LOOP_INDEX ) : 1.0;
		{ float full = max( sunLightShadow.shadowIntensity, 1e-3 ), open = 1.0 - ( 1.0 - lookCast ) / full;
		  float we = clamp( fwidth( open ), 0.22, 0.5 );
		  lookCast = 1.0 - full * ( 1.0 - smoothstep( 0.5 - we, 0.5 + we, open ) ); }`)
    .replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );\n\t\tlookFar = 1.0; lookCast = 1.0;');
  return c;
})();

const warned = new Set();
function swap(src, from, to, what) {
  if (!src.includes(from)) { if (!warned.has(what)) { warned.add(what); console.warn(`shading: ${what} not found, the look is not applied there`); } return src; }
  return src.replace(from, to);
}

// Patches a Lambert shader with the look. Call it first in onBeforeCompile.
export function applyLook(shader, { wrap = 0, moves = false } = {}) {
  const varying = wrap === 'varying';
  const wrapExpr = varying ? 'vLookWrap' : Number(wrap).toFixed(4);
  let vs = shader.vertexShader, fs = shader.fragmentShader;
  vs = swap(vs, '#include <common>', '#include <common>\n' + glslNoise, 'vertex <common>');
  fs = swap(fs, '#include <common>', '#include <common>\n' + glslNoise, 'fragment <common>');
  fs = swap(fs, '#include <lights_lambert_pars_fragment>', lightChunk(wrapExpr, varying, moves), 'lights_lambert_pars_fragment');
  if (PAINT) Object.assign(shader.uniforms, LOOK);
  if (SUN_CHUNK) fs = swap(fs, '#include <lights_fragment_begin>', SUN_CHUNK, 'lights_fragment_begin');
  fs = swap(fs, '#include <fog_pars_fragment>', '#include <fog_pars_fragment>\n' + lookFog.pars, 'fog_pars_fragment');
  fs = swap(fs, '#include <fog_fragment>', lookFog.fragment, 'fog_fragment');
  if (varying) {
    vs = swap(vs, '#include <color_pars_vertex>', '#include <color_pars_vertex>\nattribute float aWrap;\nvarying float vLookWrap;', 'color_pars_vertex');
    vs = swap(vs, '#include <color_vertex>', '#include <color_vertex>\n\tvLookWrap = aWrap;', 'color_vertex');
  }
  shader.vertexShader = vs; shader.fragmentShader = fs;
  return shader;
}

// A Lambert material that composes the look. `compile(shader, renderer)` runs after applyLook for the
// material's own patches; `name` keys the program cache (one program per distinct name and wrap).
export function makeLookMaterial(params = {}, { wrap = 0, moves = false, name = 'look', compile = null } = {}) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, ...params });
  m.onBeforeCompile = (shader, renderer) => {
    applyLook(shader, { wrap, moves });
    if (compile) compile(shader, renderer);
  };
  m.customProgramCacheKey = () => `${name}|${wrap}${moves ? '|moves' : ''}`;
  m.userData.look = { wrap, name };
  return m;
}

// The foliage wrap the per-vertex tag carries (rocks.js smoothToon writes aWrap = FOLIAGE_WRAP on leaves).
export const FOLIAGE_WRAP = 0.667;
