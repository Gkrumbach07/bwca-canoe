import { SMALL } from './scale.js'; // the small map
import * as THREE from 'three';
import { makeTerrainMesh, setLandSeason } from './terrain.js';
import { makeVegetationMeshes, updateVegetationLOD, CARD, LOD_SCALE, SPECIES as VEG_SPECIES } from './vegetation.js';
import { makeAquaticMeshes, waterInit } from './aquatic.js'; // (d2 water: waterInit)
import { tilePropsSteps, exclusionsFor, rounded, outfitterGroundMoved, stepOutfitters, outfittersPending, outfittersNear, yardBlocked, onYard } from './props.js'; // (wetlands round 2: rounded, the brooks' lines as their beds draw them)
import { MeshGround } from './prop-kit.js';
import { RockShape, stemOf, trunkProfile, profileAt } from './collide.js';
import { meshHeightAt } from './terrain-build.js';
import { cascadeHooks } from './sunlight.js';
import { memory, note, hiddenNow, listed } from './occlude.js';
import { REFLECT_SHORE_LAYER } from './water.js';
import { Held } from './held.js';
import { burnDate } from './burns.js';
import { setMireExclusions } from './mire-relief.js';
import { DetailStreamer } from './detail.js'; // the LiDAR detail near the player (docs/detail.md)
import { Thicket } from './thicket.js';
import { makeViews, setViews } from './views.js'; // round world: the sites' and portage landings' views to the water // the density round: the wetlands filled in round the camera
import { makeRamps, setRamps } from './ramps.js'; // round ramps
import { setRoadGrade, setGradeFrame } from './road-grade.js'; // stream E3: the roads graded into the ground
import { makeRoadGrade, installTileRoads, dropTileRoads } from './roads.js'; // (round 5: every road, a piece per tile)

// Streams the world around the player: a 5 x 5 neighbourhood of 2.56 km tiles (terrain, water, forest,
// lake vegetation, portages, campsites) built in a pool of workers and installed one per frame, a 3 x 3
// neighbourhood of 20 km far-field tiles (80 m terrain and water, no trees) underneath, and an LRU that
// lets go of the rest.

const NEIGHBOURHOOD = 2;      // tiles each side of the player's tile
const FAR_NEIGHBOURHOOD = 1;  // far tiles each side
const MAX_LOADED = 36;        // fine tiles kept before the least recently wanted are dropped
const DRAW_DISTANCE = 4600;   // metres to a tile centre; past the fog's far distance plus the tile radius
const COARSE_FROM = 1400;    // metres to a tile's centre (the small map)
const FAR_DRAW_DISTANCE = 12000; // far chunks are cheap (2k triangles): keep distant shores around for a clearer sky
// A built tile is installed in stages (installSteps: the ground and the terrain, then the forest and the lake plants,
// then the props a trail, a yard or a campsite at a time, then the rest), as many a frame as fit in INSTALL_BUDGET
// ms and at least one, so a tile coming in spreads its main-thread work over a few frames instead of one long one.
const INSTALL_BUDGET = 3;
const LOD_STEP = 1; // round A-C: metres the camera moves in the tile underfoot before its LOD is looked at again (update)

// ---------- per-instance culling ---------------------------------------------------------------------------------
// A vegetation bin is one instanced mesh over a 640 m (or 320 m) region, so three can only cull it whole: a bin
// that touches the view draws every instance in it, and a bin that touches a shadow cascade draws every instance
// into it, though the near cascade covers a few dozen metres. So the bins that cost (full geometry, or casting
// shadows) and the variant-group meshes beside them are drawn through proxies, one for the view and one per
// cascade, each holding only the instances that can show in its pass. The bin itself leaves layer 0 (so neither
// the view nor the shadow pass draws it) and keeps the mirror's shore layer, so the reflection pass still draws it
// whole with its forced geometry and counts (water.js renderReflection). updateVegetationLOD still decides each
// mesh's visibility, geometry, count and shadow, and the proxies follow them every frame; the sway and the swell
// run in the same materials.
//
// To keep the work small, a mesh is prepared once before it is first culled (a few per frame, under a time budget;
// until then it draws whole, as before): its instances are sorted along a Morton curve of 16 m cells inside each
// variant group (the groups stay where they are: the group meshes share the bin's arrays), and cut into chunks of
// CHUNK neighbours with a sphere round each. A pass then tests chunks, not instances, and a proxy is refilled
// (copied and uploaded) only when its set of chunks changes, which a turning camera does every few frames, not
// every frame. A chunk's sphere encloses its instances' spheres, each its geometry's (the full and the far twin's
// together) grown by the cards' swell at the chunk's distance (CARD.uCardGrow) and by how far the wind can carry
// a crown.
//
// The view proxies are culled in scene.onBeforeRender (main camera only: the mirror's camera has no layer 0); the
// shadow proxies in the cascade hook (sunlight.js), after the fit and before the first cascade draws. They are
// visible only inside the shadow pass, and each draws into its own cascade alone: the shadow pass asks each caster
// whether it meets the cascade's frustum, and a cascade proxy answers yes for its own cascade only.
//
// The pools (2026-11-01, the forest's draws): what the culling keeps is not drawn bin by bin. Each pass's kept
// instances go into one pooled instanced mesh per (geometry, material) across every tile, so a stand of spruce in
// the view costs one draw call per spruce variant, not one per variant per bin per tile; the same for each shadow
// cascade. The far bins (the low twin, casting nothing: 4 to 8 triangles a tree) join the view's pools whole and
// unculled, refilled only when a region's LOD or a tile changes. A pool is refilled from the first member that
// changed (the far bins first, the culled near ones after), and only what changed goes up. Measured at High on
// the forest spot: 846 draw calls became 613 (docs/performance.md, the forest's pools).
//
// What the quality presets set (quality.js):
export const CULL = {
  enabled: true,
  pool: true,        // the pools above (false: each bin and group drawn by its own proxy, as before; for A/B)
  understory: 1,     // the share of the understory and the scree drawn (the density scale); the trees are not thinned (their trunks collide)
  farSmall: 0,       // far cascade: instances whose sphere is under this radius (m) cast no shadow past farSmallFrom metres
  farSmallFrom: 60,
  plants: true,      // the lake plants (aquatic.js) through the pools too
  occlude: true,     // what stands behind the woods in front is not drawn (occlude.js; the shadows and the mirror keep it)
  occludeBudget: 1.5, // milliseconds a frame for asking (occlude); the next depth waits till all have been
  budget: 2,         // milliseconds a frame may spend preparing meshes
  farLow: true,      // the far shadows are cast by the far twins (cascades)
  understoryShadow: true, // round A-C: the understory casts into the cascades (main.js: off at half the undergrowth, Low)
};
const UNDERSTORY = new Set([7, 10, 11, 12, 13, 20, 22, 24]); // shrub, hazel, alder, sapling, fern, talus, a burn's regrowth, the bog's leatherleaf mat (placement.js SPECIES)
const SWAY_MARGIN = 2; // metres the wind can carry a crown past its geometry's bounds
const CHUNK = 64;      // instances per chunk at most
const CELL = 16;       // metres: the sort's cells (a chunk keeps to a block of 2 x 2 of them)
const MANAGE_REACH = 1400; // metres from the camera to a tile's nearest edge before its meshes are looked at

const _frustum = new THREE.Frustum(), _pm = new THREE.Matrix4(), _c = new THREE.Vector3();
const _planes = [new Float32Array(24), new Float32Array(24), new Float32Array(24)]; // the view, cascade 0, cascade 1
function planesOf(frustum, out) {
  for (let i = 0; i < 6; i++) { const p = frustum.planes[i]; out[i * 4] = p.normal.x; out[i * 4 + 1] = p.normal.y; out[i * 4 + 2] = p.normal.z; out[i * 4 + 3] = p.constant; }
  return out;
}
const keepHash = (i) => (Math.imul(i + 1, 2654435761) >>> 0) / 4294967296;
const morton = (x, z) => { // two 10-bit cell indices interleaved
  let k = 0;
  for (let b = 0; b < 10; b++) k |= (((x >> b) & 1) << (2 * b)) | (((z >> b) & 1) << (2 * b + 1));
  return k;
};

// The geometry sphere D may draw with: the full geometry's and the far twin's together (a bin swaps them by distance).
function localSphere(D) {
  const l = D.userData.lod, geos = l ? [l.full, l.low] : [D.geometry];
  let r = -1;
  for (const g of geos) {
    if (!g.boundingSphere) g.computeBoundingSphere();
    const s = g.boundingSphere;
    if (r < 0) { _c.copy(s.center); r = s.radius; continue; }
    const d = _c.distanceTo(s.center);
    if (d + s.radius <= r) continue;
    if (d + r <= s.radius) { _c.copy(s.center); r = s.radius; continue; }
    const nr = (r + d + s.radius) / 2;
    _c.lerp(s.center, (nr - r) / d); r = nr;
  }
  return r;
}

// Sorts instances [a, b) of a bin's arrays along the Morton curve of their cells (matrices and colours together).
function sortRange(A, C, a, b) {
  const n = b - a;
  if (n < 2) return;
  let x0 = Infinity, z0 = Infinity;
  for (let i = a; i < b; i++) { x0 = Math.min(x0, A[i * 16 + 12]); z0 = Math.min(z0, A[i * 16 + 14]); }
  const keys = new Float64Array(n);
  for (let i = 0; i < n; i++) keys[i] = morton(Math.min(1023, Math.floor((A[(a + i) * 16 + 12] - x0) / CELL)), Math.min(1023, Math.floor((A[(a + i) * 16 + 14] - z0) / CELL))) * 1048576 + i;
  keys.sort();
  const M = A.slice(a * 16, b * 16), K = C ? C.slice(a * 3, b * 3) : null;
  for (let j = 0; j < n; j++) {
    const i = keys[j] % 1048576;
    A.set(M.subarray(i * 16, i * 16 + 16), (a + j) * 16);
    if (K) { C[(a + j) * 3] = K[i * 3]; C[(a + j) * 3 + 1] = K[i * 3 + 1]; C[(a + j) * 3 + 2] = K[i * 3 + 2]; }
  }
}

// How far D's geometries (the full one and the far twin) reach under and over their origin, and out from it
function localHeights(D) {
  const l = D.userData.lod, H = [Infinity, -Infinity, 0];
  for (const g of l ? [l.full, l.low] : [D.geometry]) {
    if (!g.boundingBox) g.computeBoundingBox();
    const b = g.boundingBox;
    H[0] = Math.min(H[0], b.min.y); H[1] = Math.max(H[1], b.max.y);
    H[2] = Math.max(H[2], Math.hypot(Math.max(-b.min.x, b.max.x), Math.max(-b.min.z, b.max.z)));
  }
  return H;
}
// The world box round instances [a, b) into X at o, for the test against the depth (occlude.js): each instance no more
// than its sphere, and no taller than its geometry stands (a crown's sphere reaches well over its top); the cards'
// swell and the sway allowed for
function boxOf(X, o, S, A, W, a, b, r, H) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = a; i < b; i++) {
    const j = i * 4, R = S[j + 3], k = R / r, m = i * 16, y = A[m + 13] + W[13], out = H[2] * k;
    const lean = Math.hypot(A[m + 1], A[m + 9]) * H[2]; // (a tilted one: its foot's edge dips and lifts)
    x0 = Math.min(x0, S[j] - R); x1 = Math.max(x1, S[j] + R); z0 = Math.min(z0, S[j + 2] - R); z1 = Math.max(z1, S[j + 2] + R);
    y0 = Math.min(y0, Math.max(S[j + 1] - R, y + Math.min(0, H[0]) * k - lean)); y1 = Math.max(y1, Math.min(S[j + 1] + R, y + Math.max(0, H[1]) * k + lean) + 0.12 * Math.min(out, R));
  }
  const m = SWAY_MARGIN;
  X[o] = x0 - m; X[o + 1] = y0 - m; X[o + 2] = z0 - m; X[o + 3] = x1 + m; X[o + 4] = y1 + m; X[o + 5] = z1 + m;
}
// The same round a whole bin, from the worker's extent of its instances (null: none was sent)
function binBox(D) {
  const b = D.userData.lod.bounds, W = D.matrixWorld.elements;
  if (!b) return null;
  const H = localHeights(D), s = b[6], o = H[2] * s * 1.12 + SWAY_MARGIN;
  return new Float32Array([b[0] + W[12] - o, b[1] + W[13] + Math.min(0, H[0]) * s - o, b[2] + W[14] - o, b[3] + W[12] + o, b[4] + W[13] + Math.max(0, H[1]) * s + o, b[5] + W[14] + o]);
}

// Prepares D: sorts a bin's instances inside each variant group (once per bin; its group meshes share the arrays),
// then the spheres of its instances (x, y, z, r: world space) and of its chunks (x, y, z, R, rMax).
// coarse: a far bin, in chunks of twice the block and four times the count (tens of thousands of small ones to ask about)
function prepare(D, coarse = false) {
  const st = D.userData.cull, l = D.userData.lod, block = (coarse ? 4 : 2) * CELL, most = coarse ? 4 * CHUNK : CHUNK;
  st.coarse = coarse;
  if (l && !l.sorted) {
    const A = D.instanceMatrix.array, C = D.instanceColor ? D.instanceColor.array : null;
    const counts = l.groups ? l.groups.counts : [l.total];
    for (let g = 0, a = 0; g < counts.length; a += counts[g], g++) sortRange(A, C, a, a + counts[g]);
    l.sorted = true;
    D.instanceMatrix.needsUpdate = true;
    if (D.instanceColor) D.instanceColor.needsUpdate = true;
    if (l.groups && l.groups.meshes) for (const k of l.groups.meshes) { k.instanceMatrix.needsUpdate = true; if (k.instanceColor) k.instanceColor.needsUpdate = true; if (k.userData.cull) k.userData.cull.ready = false; }
  }
  const r = localSphere(D), cx = _c.x, cy = _c.y, cz = _c.z;
  const A = D.instanceMatrix.array, n = D.instanceMatrix.count, W = D.matrixWorld.elements, S = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const o = i * 16;
    const lx = A[o] * cx + A[o + 4] * cy + A[o + 8] * cz + A[o + 12];
    const ly = A[o + 1] * cx + A[o + 5] * cy + A[o + 9] * cz + A[o + 13];
    const lz = A[o + 2] * cx + A[o + 6] * cy + A[o + 10] * cz + A[o + 14];
    const sc = Math.sqrt(Math.max(A[o] * A[o] + A[o + 1] * A[o + 1] + A[o + 2] * A[o + 2], A[o + 4] * A[o + 4] + A[o + 5] * A[o + 5] + A[o + 6] * A[o + 6], A[o + 8] * A[o + 8] + A[o + 9] * A[o + 9] + A[o + 10] * A[o + 10]));
    S[i * 4] = W[0] * lx + W[4] * ly + W[8] * lz + W[12];
    S[i * 4 + 1] = W[1] * lx + W[5] * ly + W[9] * lz + W[13];
    S[i * 4 + 2] = W[2] * lx + W[6] * ly + W[10] * lz + W[14];
    S[i * 4 + 3] = r * sc;
  }
  // chunks: runs of neighbours inside one 32 m block of the sort's grid (each group has its own grid, from its
  // own corner), never straddling a group, so a bin drawing its first group only (near the camera) takes whole chunks
  const counts = l && l.groups ? l.groups.counts : [n], starts = [];
  for (let g = 0, a = 0; g < counts.length; a += counts[g], g++) {
    const b = a + counts[g];
    let x0 = Infinity, z0 = Infinity, last = -1, size = 0;
    for (let i = a; i < b; i++) { x0 = Math.min(x0, A[i * 16 + 12]); z0 = Math.min(z0, A[i * 16 + 14]); }
    for (let i = a; i < b; i++) {
      const key = morton(Math.min(1023, Math.floor((A[i * 16 + 12] - x0) / block)), Math.min(1023, Math.floor((A[i * 16 + 14] - z0) / block)));
      if (key !== last || size >= most) { starts.push(i); last = key; size = 0; }
      size++;
    }
  }
  starts.push(n);
  const nc = starts.length - 1, B = new Float32Array(nc * 5), X = new Float32Array(nc * 6), H = localHeights(D);
  for (let c = 0; c < nc; c++) {
    const a = starts[c], b = starts[c + 1];
    let mx = 0, my = 0, mz = 0, rmax = 0;
    for (let i = a; i < b; i++) { mx += S[i * 4]; my += S[i * 4 + 1]; mz += S[i * 4 + 2]; rmax = Math.max(rmax, S[i * 4 + 3]); }
    mx /= b - a; my /= b - a; mz /= b - a;
    let R = 0;
    for (let i = a; i < b; i++) R = Math.max(R, Math.hypot(S[i * 4] - mx, S[i * 4 + 1] - my, S[i * 4 + 2] - mz) + S[i * 4 + 3]);
    boxOf(X, c * 6, S, A, W, a, b, r, H);
    B[c * 5] = mx; B[c * 5 + 1] = my; B[c * 5 + 2] = mz; B[c * 5 + 3] = R; B[c * 5 + 4] = rmax;
  }
  st.boxes = X; st.occ = memory(nc); st.behind = memory(nc); // hidden from the view, and from the mirror
  st.spheres = S; st.chunks = B; st.starts = Int32Array.from(starts); st.ready = true;
}

function ownCascade(frustum) { return frustum === this.userData.frustum; }

// What a pass keeps of D (its view, or one cascade's): a staging copy of the kept instances, D-local, drawn by the
// pool for D's geometry and material. userData.ver counts the refills (the pools copy again only when it moves).
function makeProxy(D, shadow) {
  const cap = D.instanceMatrix.count;
  return {
    M: new Float32Array(cap * 16), C: !shadow && D.instanceColor ? new Float32Array(cap * 3) : null, shadow,
    userData: { proxyOf: D, n: 0, sig: new Int32Array(0), sigN: -1, ver: 0 },
  };
}

// One pooled instanced mesh: a (geometry, material, pass) across all tiles, in the scene itself, its origin at the
// first member's tile (the instances are offset from their own tile to it as they are copied in).
class Pool {
  constructor(scene, geometry, material, pass, depth, anchor, like) {
    const cap = 256;
    const P = this.mesh = new THREE.InstancedMesh(geometry, material, cap);
    P.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(cap * 16), 16).setUsage(THREE.DynamicDrawUsage);
    P.renderOrder = like.renderOrder;
    if (pass !== 's' && like.instanceColor) P.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage);
    P.count = 0; P.visible = false;
    P.frustumCulled = false; // culled per chunk (the far bins: not at all, they are a few triangles a tree)
    P.matrixAutoUpdate = false; P.matrixWorldAutoUpdate = false;
    P.position.set(anchor[0], anchor[1], anchor[2]); P.updateMatrix(); P.matrixWorld.copy(P.matrix);
    P.castShadow = pass === 's'; P.receiveShadow = pass !== 's' && like.receiveShadow;
    if (pass === 'm') P.layers.set(REFLECT_SHORE_LAYER); // the water's mirror sees it, the view does not
    if (pass === 's') { P.customDepthMaterial = depth; P.userData.frustum = null; P.frustumCulled = true; P.intersectsFrustum = ownCascade; }
    P.userData.pool = pass;
    scene.add(P);
    this.pass = pass; this.anchor = anchor;
    this.srcs = []; this.vers = []; this.ks = []; this.n = 0; // what it holds, member by member
    this.next = { srcs: [], vers: [], ks: [], C: [], off: [] }; this.used = 0;
  }
  // a member for this pass: source matrices (and colours), how many from its start, a version that moves when they do,
  // and its tile's world offset
  add(src, C, k, ver, W) {
    const q = this.next, i = this.used++;
    q.srcs[i] = src; q.C[i] = C; q.ks[i] = k; q.vers[i] = ver;
    q.off[i * 3] = W[12] - this.anchor[0]; q.off[i * 3 + 1] = W[13] - this.anchor[1]; q.off[i * 3 + 2] = W[14] - this.anchor[2];
  }
  // copies in from the first member that changed; returns the instances drawn
  commit() {
    const q = this.next, m = this.used, P = this.mesh;
    this.used = 0;
    let first = 0, at = 0;
    while (first < m && first < this.srcs.length && this.srcs[first] === q.srcs[first] && this.vers[first] === q.vers[first] && this.ks[first] === q.ks[first]) at += q.ks[first++];
    if (first === m && m === this.srcs.length) { P.count = this.n; P.visible = this.pass !== 's' ? this.n > 0 : P.visible; return this.n; }
    let total = at;
    for (let i = first; i < m; i++) total += q.ks[i];
    if (total > P.instanceMatrix.count) { this.grow(total); first = 0; at = 0; } // a new buffer: all of it goes in
    const M = P.instanceMatrix.array, CC = P.instanceColor ? P.instanceColor.array : null;
    for (let i = first, o = at; i < m; o += q.ks[i], i++) {
      const k = q.ks[i];
      if (!k) continue;
      M.set(q.srcs[i].subarray(0, k * 16), o * 16);
      const ox = q.off[i * 3], oy = q.off[i * 3 + 1], oz = q.off[i * 3 + 2];
      if (ox || oy || oz) for (let j = o * 16, e = (o + k) * 16; j < e; j += 16) { M[j + 12] += ox; M[j + 13] += oy; M[j + 14] += oz; }
      if (CC && q.C[i]) CC.set(q.C[i].subarray(0, k * 3), o * 3);
    }
    if (total > at) {
      const im = P.instanceMatrix; im.clearUpdateRanges(); im.addUpdateRange(at * 16, (total - at) * 16); im.needsUpdate = true;
      if (CC) { const ic = P.instanceColor; ic.clearUpdateRanges(); ic.addUpdateRange(at * 3, (total - at) * 3); ic.needsUpdate = true; }
    }
    this.srcs.length = m; this.vers.length = m; this.ks.length = m;
    for (let i = first; i < m; i++) { this.srcs[i] = q.srcs[i]; this.vers[i] = q.vers[i]; this.ks[i] = q.ks[i]; }
    for (let i = 0; i < m; i++) { q.srcs[i] = null; q.C[i] = null; }
    this.n = total; P.count = total;
    if (this.pass !== 's') P.visible = total > 0;
    return total;
  }
  // a bigger buffer (whole: the old one's contents are kept), the count to the next power of two
  grow(n) {
    const P = this.mesh;
    let cap = P.instanceMatrix.count;
    while (cap < n) cap *= 2;
    const M = new Float32Array(cap * 16); M.set(P.instanceMatrix.array);
    P.instanceMatrix = new THREE.InstancedBufferAttribute(M, 16).setUsage(THREE.DynamicDrawUsage);
    if (P.instanceColor) { const C = new Float32Array(cap * 3); C.set(P.instanceColor.array); P.instanceColor = new THREE.InstancedBufferAttribute(C, 3).setUsage(THREE.DynamicDrawUsage); }
  }
}

// Fills proxy P with D's instances [0, n) whose spheres meet the planes; returns how many. (ex, ey, ez): the eye
// (the cards swell with distance from it); keep: the share kept by hash (1: all); small, from: instances under
// `small` metres of radius past `from` metres are left out (0: none). Chunks wholly inside go in whole, chunks
// across a plane instance by instance; the proxy is refilled (copied and uploaded) only when what it holds changed.
let _runs = new Int32Array(512);
function fill(D, n, planes, ex, ey, ez, P, keep, small, from, odo = -1, mem = D.userData.cull.occ) {
  const st = D.userData.cull, B = st.chunks, starts = st.starts, S = st.spheres, nc = B.length / 5, occ = odo >= 0 ? listed(mem, odo) : null; // odo: the eye's way, where the chunks mem says are hidden are left out (occlude.js)
  const G = CARD.uCardGrow.value, g = G.x, g0 = G.y, gi = 1 / Math.max(1e-3, G.z - G.y);
  let m = 0; // runs [a, b) of instances, pairs in _runs
  const push = (a, b) => {
    if (m && _runs[m - 1] === a) _runs[m - 1] = b;
    else { if (m + 2 > _runs.length) { const r = new Int32Array(_runs.length * 2); r.set(_runs); _runs = r; } _runs[m++] = a; _runs[m++] = b; }
  };
  for (let i = 0, e = occ ? occ.n : nc; i < e; i++) {
    const c = occ ? occ.list[i] : i;
    if (starts[c] >= n) break;
    const x = B[c * 5], y = B[c * 5 + 1], z = B[c * 5 + 2], R0 = B[c * 5 + 3];
    const dx = x - ex, dy = y - ey, dz = z - ez, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    let t = (d + R0 - g0) * gi; t = t < 0 ? 0 : t > 1 ? 1 : t; // the swell grows with distance: at its farthest instance
    const R = R0 + B[c * 5 + 4] * g * t * t * (3 - 2 * t) + SWAY_MARGIN;
    let out = false, across = false;
    for (let p = 0; p < 24; p += 4) {
      const s = planes[p] * x + planes[p + 1] * y + planes[p + 2] * z + planes[p + 3];
      if (s < -R) { out = true; break; }
      if (s < R) across = true;
    }
    if (out) continue;
    const a = starts[c], b = Math.min(starts[c + 1], n), cut = small > 0 && d + R0 > from;
    if (!across && keep >= 1 && !cut) { push(a, b); continue; }
    for (let i = a; i < b; i++) {
      if (keep < 1 && keepHash(i) >= keep) continue;
      const j = i * 4, ix = S[j], iy = S[j + 1], iz = S[j + 2], r0 = S[j + 3];
      if (cut || across) {
        const ux = ix - ex, uy = iy - ey, uz = iz - ez, di = Math.sqrt(ux * ux + uy * uy + uz * uz);
        if (cut && r0 < small && di > from) continue;
        if (across) {
          let u = (di - g0) * gi; u = u < 0 ? 0 : u > 1 ? 1 : u;
          const r = -(r0 * (1 + g * u * u * (3 - 2 * u)) + SWAY_MARGIN);
          if (planes[0] * ix + planes[1] * iy + planes[2] * iz + planes[3] < r || planes[4] * ix + planes[5] * iy + planes[6] * iz + planes[7] < r
            || planes[8] * ix + planes[9] * iy + planes[10] * iz + planes[11] < r || planes[12] * ix + planes[13] * iy + planes[14] * iz + planes[15] < r
            || planes[16] * ix + planes[17] * iy + planes[18] * iz + planes[19] < r || planes[20] * ix + planes[21] * iy + planes[22] * iz + planes[23] < r) continue;
        }
      }
      push(i, i + 1);
    }
  }
  // unchanged since the last fill: nothing to copy or upload
  const ud = P.userData;
  let same = ud.sigN === m;
  for (let i = 0; same && i < m; i++) if (ud.sig[i] !== _runs[i]) same = false;
  if (same) return ud.n;
  if (ud.sig.length < m) ud.sig = new Int32Array(m * 2);
  ud.sig.set(_runs.subarray(0, m)); ud.sigN = m;
  const A = D.instanceMatrix.array, C = D.instanceColor && P.C ? D.instanceColor.array : null;
  const M = P.M, PC = C ? P.C : null;
  let k = 0;
  for (let r = 0; r < m; r += 2) {
    const a = _runs[r], b = _runs[r + 1];
    M.set(A.subarray(a * 16, b * 16), k * 16);
    if (PC) PC.set(C.subarray(a * 3, b * 3), k * 3);
    k += b - a;
  }
  ud.n = k; ud.ver++;
  return k;
}

// A far bin, drawn whole by the view's pools: placed, shown, the low twin, casting nothing (so never one the culler
// manages: those draw the full geometry or cast)
const isFar = (m) => { const l = m.userData.lod; return m.userData.sp !== undefined && l && l.placed && m.visible && m.count > 0 && m.geometry === l.low && !m.castShadow; };
// A far bin is in the view's pools while its sphere meets the view grown by FAR_SLACK of its distance (a bin that is
// in stays in until it leaves the view grown by twice that), so a turning camera refills a pool every several
// degrees, not every frame, and the trees behind the camera are not drawn.
const FAR_SLACK = 0.12;
function farInView(D, planes, ex, ey, ez) {
  const u = D.userData;
  let s = u.farSphere;
  if (!s) { const b = D.boundingSphere, W = D.matrixWorld.elements; s = u.farSphere = [b.center.x + W[12], b.center.y + W[13], b.center.z + W[14], b.radius]; }
  const d = Math.hypot(s[0] - ex, s[1] - ey, s[2] - ez), R = s[3] + d * FAR_SLACK * (u.farIn ? 2 : 1) + SWAY_MARGIN;
  for (let p = 0; p < 24; p += 4) if (planes[p] * s[0] + planes[p + 1] * s[1] + planes[p + 2] * s[2] + planes[p + 3] < -R) return (u.farIn = false);
  return (u.farIn = true);
}
// whether a bin's box (occlude) lies wholly past one of the planes
function boxOut(q, planes) {
  const X = q && q.box;
  if (!X) return false;
  for (let p = 0; p < 24; p += 4) {
    const a = planes[p], b = planes[p + 1], c = planes[p + 2];
    if (a * X[a > 0 ? 3 : 0] + b * X[b > 0 ? 4 : 1] + c * X[c > 0 ? 5 : 2] + planes[p + 3] < 0) return true;
  }
  return false;
}
const MIRROR_COARSE = 250; // metres (mirrorLand)
const POOL_IDLE = 600; // frames a pool may stand empty before it is let go

const newCull = (D) => ({ on: false, ready: false, seen: 0, view: null, c0: null, c1: null, understory: UNDERSTORY.has(D.userData.sp ?? D.userData.cullSp) });

class InstanceCuller {
  constructor(scene) {
    this.scene = scene;
    this.managed = [];       // the meshes drawn through proxies this frame
    this.far = [];           // the far bins drawn by the view's pools this frame (tiles' e.far, gathered)
    this.pools = new Map();  // key: geometry, material and pass (or one proxy's own, CULL.pool off) -> Pool
    this.stats = { managed: 0, waiting: 0, instances: 0, view: 0, near: 0, far: 0, farBins: 0, pools: 0, draws: 0 }; // meshes through proxies, waiting to be prepared; instances they hold, kept for the view and each cascade; the far bins pooled; pools drawing
    this.grid = null;        // the scene's depth, reduced (occlude.js DepthGrid; main.js sets it)
    this.serial = 0;
    this.farWait = [];
    this.asking = null; this.asked = 0; this.askFar = 0;
    this.ground = [];        // the quarters of the fine terrain, asked about too
    this.mirrored = [];      // the bins the mirror gave to its pools this frame
    this.kept = []; this.version = 0; this.how = -1; // the tiles whose lists are in managed and far; moves when those do
    this.view = new Held(); // what the view's pools were last filled for
    this.frame = 0;
    this._stage = 0;
    const culler = this, prev = scene.onBeforeRender;
    scene.onBeforeRender = function (renderer, s, camera, target) { prev.call(this, renderer, s, camera, target); culler.beforeRender(camera, renderer); };
    cascadeHooks.push((shadow, camera) => this.cascades(shadow, camera));
  }

  // the pool that draws D's instances in a pass ('v', 'c0', 'c1'); P: the proxy staging them (its own pool, CULL.pool off)
  pool(D, pass, P, geometry = D.geometry) {
    if (!CULL.pool && P && P.id === undefined) P.id = ++this._stage;
    const key = CULL.pool ? geometry.id + ':' + D.material.id + ':' + pass : 's' + P.id + ':' + geometry.id + ':' + pass;
    let q = this.pools.get(key);
    if (!q) {
      const W = D.matrixWorld.elements;
      q = new Pool(this.scene, geometry, D.material, pass === 'v' || pass === 'm' ? pass : 's', D.customDepthMaterial, [W[12], W[13], W[14]], D);
      q.key = key; q.kind = pass;
      this.pools.set(key, q);
    }
    q.lastUsed = this.frame;
    return q;
  }

  // commits every pool of a pass ('v', the mirror's 'm', or the cascades' 's'), the untouched ones emptied; returns the draws
  commit(pass, hold = false) {
    let draws = 0;
    for (const q of this.pools.values()) {
      if (q.pass !== pass || (hold && q.kind === 'c1')) continue;
      if (q.commit() > 0) draws++;
    }
    return draws;
  }

  // D drawn through its proxies (on, once prepared) or by itself (off)
  manage(D, on, list, wait) {
    let st = D.userData.cull;
    if (on) {
      if (!st) st = D.userData.cull = newCull(D);
      if (!st.ready || st.coarse) { wait.push(D); if (!st.ready) return; } // (cut coarse as a far bin: cut again, drawn as it is till then)
      if (!st.on) { st.on = true; D.layers.disable(0); }
      st.seen = this.frame;
      list.push(D);
    } else if (st && st.on) {
      st.on = false;
      if (D.userData.farAt !== this.frame) D.layers.enable(0);
      for (const P of [st.view, st.c0, st.c1]) if (P) P.userData.sigN = -1;
    }
  }

  // After the LOD pass: which meshes are drawn through proxies (the costly ones: full geometry, or casting shadows,
  // and the variant groups beside them), preparing the ones that are not yet within the frame's budget; and which
  // far bins the view's pools draw whole (each tile's list worked out again only when its LOD was: e.farDirty).
  // (2026-12-28: each tile keeps its own list, made again only when something in it changed. It walked every bin of every
  // tile each frame, a tenth of the processor's work.)
  update(tiles, world, camPos) {
    this.tiles = tiles;
    const wait = [], half = world.tileMetres / 2, reach = MANAGE_REACH * Math.max(1, LOD_SCALE.value);
    const how = (CULL.enabled ? 1 : 0) + (CULL.pool ? 2 : 0) + (CULL.plants ? 4 : 0);
    this.frame++;
    let changed = this.how !== how;
    for (const e of tiles.values()) {
      if (e.state !== 'ready' || !e.group.visible) continue;
      const dx = Math.max(0, Math.abs(camPos.x - e.ox - half) - half), dz = Math.max(0, Math.abs(camPos.z - e.oz - half) - half);
      const near = dx * dx + dz * dz <= reach * reach;
      let K = e.cullKept;
      if (!K) K = e.cullKept = { list: [], wait: [], near: null, veg: null, seen: 0 };
      let again = this.how !== how || e.farDirty !== false || !e.far || K.near !== near || K.veg !== e.veg.length || K.wait.length > 0 || K.seen !== this.frame - 1;
      if (!again) for (const D of K.list) if (!D.userData.cull.ready) { again = true; break; }
      K.seen = this.frame;
      if (again) {
        changed = true;
        e.far = CULL.pool ? e.veg.filter(isFar) : []; e.farDirty = false;
        const old = K.list, list = K.list = [];
        K.wait.length = 0; K.near = near; K.veg = e.veg.length;
        if (near) for (const m of e.veg) {
          const l = m.userData.lod;
          if (!l || !l.placed) continue;
          if (m.userData.sp === undefined) { if (m.userData.plants) this.manage(m, CULL.enabled && CULL.plants && m.visible, list, K.wait); continue; } // the lake plants: a region's worth a mesh, most of it out of the view
          this.manage(m, CULL.enabled && m.visible && (m.geometry === l.full || m.castShadow), list, K.wait);
          const G = l.groups;
          if (G && G.meshes && m.userData.cull && m.userData.cull.ready) for (const k of G.meshes) { k.userData.cullSp = m.userData.sp; k.userData.cullLow = l.low; this.manage(k, CULL.enabled && k.visible, list, K.wait); }
        }
        // what left the list (out of reach, or no longer costly) draws itself again
        for (const D of old) if (D.userData.cull.on && D.userData.cull.seen !== this.frame) this.manage(D, false);
      }
      for (const D of K.wait) wait.push(D);
    }
    this.how = how;
    for (const e of this.kept) if (e.cullKept.seen !== this.frame) { // (a tile gone, or out of sight)
      changed = true;
      for (const D of e.cullKept.list) if (D.userData.cull.on) this.manage(D, false);
      e.cullKept.list = [];
    }
    if (changed) {
      this.version++;
      const list = [], far = [], kept = [];
      for (const e of tiles.values()) if (e.cullKept && e.cullKept.seen === this.frame) { kept.push(e); for (const D of e.cullKept.list) list.push(D); for (const D of e.far) far.push(D); }
      // the far bins leave layer 0 (the pools draw them; the mirror still draws them on its own layer); the ones that
      // left the list draw themselves again, unless the culler took them
      for (const D of far) { D.userData.farAt = this.frame; D.layers.disable(0); }
      for (const D of this.far) if (D.userData.farAt !== this.frame && !(D.userData.cull && D.userData.cull.on)) D.layers.enable(0);
      this.kept = kept; this.far = far; this.managed = list;
    }
    // prepare the waiting ones, nearest first, within the budget (at least one a frame)
    if (wait.length) {
      const key = (D) => { const p = D.userData.lod; return p ? Math.hypot(p.cx - camPos.x, p.cz - camPos.z) : 0; };
      wait.sort((a, b) => key(a) - key(b));
      const t0 = performance.now();
      for (let i = 0; i < wait.length && (i === 0 || performance.now() - t0 < CULL.budget); i++) prepare(wait[i]);
    }
    // and the far bins that show, for their chunks (occlude): what is left of the budget, nearest first
    if (this.farWait.length && !wait.length) {
      const key = (D) => Math.hypot(D.userData.lod.cx - camPos.x, D.userData.lod.cz - camPos.z), t0 = performance.now();
      this.farWait.sort((a, b) => key(b) - key(a));
      while (this.farWait.length && performance.now() - t0 < CULL.budget) {
        const D = this.farWait.pop(), u = D.userData;
        if (!D.parent || (u.cull && u.cull.ready)) continue;
        if (!u.cull) u.cull = newCull(D);
        prepare(D, true);
      }
    }
    // pools empty for a while (a geometry no longer near, the A/B's own) are let go
    if (this.frame % 120 === 0) for (const [k, q] of this.pools) if (this.frame - q.lastUsed > POOL_IDLE) { this.scene.remove(q.mesh); q.mesh.dispose(); this.pools.delete(k); }
    this.stats.managed = this.managed.length; this.stats.waiting = wait.length; this.stats.farBins = this.far.length; this.stats.pools = this.pools.size;
  }

  // whether a whole bin stands behind the far woods, for the water's mirror (water.js renderReflection)
  behind(D) { const g = this.grid, q = D.userData.occ; return !!(CULL.occlude && g && g.enabled && q && q.box && hiddenNow(q.far, 0, g.odo)); }

  // A bin the mirror would draw, taken into the mirror's pools instead, chunk by chunk (its low twin set already); false:
  // it is not cut into chunks yet, and draws itself
  mirror(D) {
    const g = this.grid, st = D.userData.cull;
    if (!CULL.occlude || !g || !g.enabled || !st || !st.ready) return false;
    this.mirrored.push(D);
    return true;
  }

  // the mirror's own camera is about to draw: what it was given, by its frustum and the chunks' memory
  reflect(camera) {
    _pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const planes = planesOf(_frustum.setFromProjectionMatrix(_pm), _planes[0]), E = camera.matrixWorld.elements;
    let kept = 0;
    for (const D of this.mirrored) {
      if (boxOut(D.userData.occ, planes)) continue;
      const st = D.userData.cull, P = st.mirror || (st.mirror = makeProxy(D, false));
      const k = fill(D, D.count, planes, E[12], E[13], E[14], P, 1, 0, 0, this.grid.odo, st.behind);
      if (k) this.pool(D, 'm', P).add(P.M, P.C, k, P.userData.ver, D.matrixWorld.elements);
      kept += k;
    }
    this.mirrored.length = 0;
    this.commit('m');
    this.stats.mirror = kept;
  }

  // A new depth is in: every bin that could be drawn against it, and the chunks of the ones that show
  occlude() {
    const g = this.grid, t0 = performance.now();
    if (this.serial !== g.serial) {
      this.serial = g.serial;
      this.farWait.length = 0;
      this.asked = 0; this.asking = this.far.concat(this.managed); this.askFar = this.far.length;
      this.ground.length = 0;
      for (const e of this.tiles.values()) if (e.state === 'ready' && e.group.visible && e.land && !e.coarse) for (const m of e.land) {
        const u = m.userData;
        if (!u.box) continue;
        if (!u.occ) { const b = u.box, W = e.group.position; u.occ = { box: new Float32Array([b.min.x + W.x, b.min.y + W.y - 0.5, b.min.z + W.z, b.max.x + W.x, b.max.y + W.y + 0.5, b.max.z + W.z]), m: memory(1) }; }
        note(u.occ.m, 0, g.test(u.occ.box, 0), g);
        this.ground.push(m);
      }
    }
    if (!this.asking) return;
    const look = (D, far) => {
      const u = D.userData;
      let q = u.occ;
      if (!q) { const box = u.lod ? binBox(D) : null; q = u.occ = { box, m: memory(1), far: memory(1) }; }
      if (q.box) {
        const r = g.test(q.box, 0);
        note(q.m, 0, r, g);
        note(q.far, 0, r === 1 ? g.test(q.box, 0, true) : r, g);
        if (r === 1 || (r === -2 && !(far && u.farIn && !(u.cull && u.cull.ready)))) return; // (hidden, or out of the picture: its chunks need no look; one about to come in is cut into them)
      }
      const st = u.cull;
      if (!st || !st.ready) { if (far) this.farWait.push(D); return; }
      for (let c = 0, n = st.occ.streak.length; c < n; c++) {
        if (st.occ.streak[c] === 0 && (c + g.serial) & 3) continue; // (one that shows can wait to be asked again; a hidden one cannot)
        const r = g.ask(st.boxes, c * 6);
        note(st.occ, c, r, g); note(st.behind, c, r === 1 ? g.ask(st.boxes, c * 6, true) : r, g);
      }
      st.occ.until = -1; st.behind.until = -1; // (the lists are made again)
    };
    const Q = this.asking;
    while (this.asked < Q.length) {
      const i = this.asked++, D = Q[i];
      if (D.parent && D.visible && D.count) look(D, i < this.askFar);
      if ((i & 15) === 15 && performance.now() - t0 > CULL.occludeBudget) return; // the rest next frame, by the same depth
    }
    this.asking = null;
  }

  beforeRender(camera, renderer) {
    for (const q of this.pools.values()) if (q.pass === 's') q.mesh.visible = false;
    if (!(camera.layers.mask & 1)) { if (camera.layers.mask & (1 << REFLECT_SHORE_LAYER)) this.reflect(camera); return; } // the water's mirror
    const E = camera.matrixWorld.elements, ex = E[12], ey = E[13], ez = E[14], H = this.view;
    // the far bins in view first (they hold still, so a pool's refill starts after them), then what the view keeps of
    // the near
    const g = this.grid, on = CULL.occlude && g && g.enabled, odo = on ? g.odo : -1;
    if (g) g.poll(renderer, camera, !!this.asking && on);
    // every other frame what the pools hold serves again, and the new depth is asked about instead
    if (H.serves(camera, this.version, on ? 1 : 0)) { H.age++; if (on) this.occlude(); return; }
    if (on && !(H.age > 0 && H.age < Infinity)) this.occlude(); // (filled two frames running, a quick turn: asked about all the same)
    const planes = planesOf(_frustum.setFromProjectionMatrix(_pm.multiplyMatrices(H.take(camera, this.version, on ? 1 : 0), camera.matrixWorldInverse)), _planes[0]);
    for (const m of this.ground) m.userData.behind = on && hiddenNow(m.userData.occ.m, 0, g.odo);
    const gone = (D) => on && D.userData.occ && D.userData.occ.box && hiddenNow(D.userData.occ.m, 0, g.odo);
    let farKept = 0;
    for (const D of this.far) {
      if (!farInView(D, planes, ex, ey, ez) || gone(D)) continue;
      const st = D.userData.cull;
      if (on && boxOut(D.userData.occ, planes)) continue;
      if (on && st && st.ready) { // its chunks one by one, the hidden ones left out
        const P = st.view || (st.view = makeProxy(D, false)), k = fill(D, D.count, planes, ex, ey, ez, P, 1, 0, 0, odo);
        if (k) this.pool(D, 'v', P).add(P.M, P.C, k, P.userData.ver, D.matrixWorld.elements);
        farKept += k; continue;
      }
      this.pool(D, 'v', null).add(D.instanceMatrix.array, D.instanceColor ? D.instanceColor.array : null, D.count, D.instanceMatrix.version, D.matrixWorld.elements);
      farKept += D.count;
    }
    this.stats.farKept = farKept;
    let inst = 0, kept = 0;
    for (const D of this.managed) {
      const st = D.userData.cull, P = st.view || (st.view = makeProxy(D, false));
      const n = D.visible && !gone(D) ? D.count : 0;
      const k = n ? fill(D, n, planes, ex, ey, ez, P, st.understory ? CULL.understory : 1, 0, 0, odo) : 0;
      if (k) this.pool(D, 'v', P).add(P.M, P.C, k, P.userData.ver, D.matrixWorld.elements);
      inst += n; kept += k;
    }
    this.stats.draws = this.commit('v');
    this.stats.instances = inst; this.stats.view = kept;
  }

  // (the far cascade's texels are a quarter to half a metre: a tree there is its far twin, the same everywhere in it, so
  // nothing changes shape as you come nearer; where it hands over to the near one the two are blended)
  cascades(shadow, camera) {
    const f0 = shadow.getFrustum(0), f1 = shadow.getFrustum(1), p0 = planesOf(f0, _planes[1]), p1 = planesOf(f1, _planes[2]);
    const E = camera.matrixWorld.elements, ex = E[12], ey = E[13], ez = E[14];
    const hold = shadow.holdFar; // the far cascade keeps last frame's map (sunlight.js): its pools stay as they are
    let near = 0, far = 0;
    for (const D of this.managed) {
      const st = D.userData.cull;
      if (!D.visible || !D.castShadow || !D.count) continue;
      if (st.understory && !CULL.understoryShadow) continue; // round A-C: no cascade draws it
      if (!st.c0) { st.c0 = makeProxy(D, true); st.c1 = makeProxy(D, true); }
      const P0 = st.c0, P1 = st.c1, keep = st.understory ? CULL.understory : 1;
      const k0 = fill(D, D.count, p0, ex, ey, ez, P0, keep, 0, 0);
      const k1 = hold ? 0 : fill(D, D.count, p1, ex, ey, ez, P1, keep, CULL.farSmall, CULL.farSmallFrom);
      if (k0) this.pool(D, 'c0', P0).add(P0.M, null, k0, P0.userData.ver, D.matrixWorld.elements);
      if (k1) this.pool(D, 'c1', P1, CULL.farLow ? D.userData.cullLow || (D.userData.lod && D.userData.lod.low) || D.geometry : D.geometry).add(P1.M, null, k1, P1.userData.ver, D.matrixWorld.elements);
      near += k0; far += k1;
    }
    this.commit('s', hold);
    for (const q of this.pools.values()) if (q.pass === 's') { q.mesh.userData.frustum = q.kind === 'c0' ? f0 : f1; q.mesh.visible = q.n > 0 && !(hold && q.kind === 'c1'); if (hold) q.lastUsed = this.frame; }
    this.stats.near = near; if (!hold) this.stats.far = far;
  }
}

// round A-C: the fine terrain as one mesh per quarter of the tile (four of the worker's 4 x 4 blocks, one run of the
// index: tile-worker.js partTerrain), each over the same arrays and index with its own draw range and sphere, so the
// view, the mirror and each shadow cascade draw only the quarters they meet. Quarters, not blocks: a block a mesh
// cut the triangles a little more but added ~100 draw calls a frame, which cost a slow CPU more than the triangles
// cost the GPU. TERRAIN_GROUP blocks a mesh (1, 4 or 16). A terrain built without blocks (the far chunks) stays one.
// (Same triangles, same arrays: MeshGround and the props read the index in any order.)
const TERRAIN_GROUP = 4, PART_STRIDE = 8;
// A quarter that stands behind the woods and the hills in front is drawn with nothing in the view: it still casts its
// shadow and is still mirrored, so the mesh stays visible and only the view's own draw is emptied.
function quarterBefore(renderer, scene, camera) {
  const u = this.userData;
  if (!u.behind || !(camera.layers.mask & 1)) return;
  u.whole = this.geometry.drawRange.count; this.geometry.drawRange.count = 0;
}
function quarterAfter() { const u = this.userData; if (u.whole !== undefined) { this.geometry.drawRange.count = u.whole; u.whole = undefined; } }
function terrainParts(res, material) {
  const whole = makeTerrainMesh(res, material), P = res.parts;
  if (!P) return [whole];
  const out = [], src = whole.geometry, n = P.length / PART_STRIDE, box = new THREE.Box3(), b = new THREE.Box3();
  for (let q0 = 0; q0 < n; q0 += TERRAIN_GROUP) {
    let start = Infinity, end = 0;
    box.makeEmpty();
    for (let q = q0; q < Math.min(n, q0 + TERRAIN_GROUP); q++) {
      const o = q * PART_STRIDE, count = P[o + 1];
      if (!count) continue;
      start = Math.min(start, P[o]); end = Math.max(end, P[o] + count);
      box.union(b.set(new THREE.Vector3(P[o + 2], P[o + 3], P[o + 4]), new THREE.Vector3(P[o + 5], P[o + 6], P[o + 7])));
    }
    if (end <= start) continue;
    const geo = new THREE.BufferGeometry();
    for (const k of Object.keys(src.attributes)) geo.setAttribute(k, src.attributes[k]);
    geo.setIndex(src.index);
    geo.setDrawRange(start, end - start);
    geo.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    geo.boundingSphere.radius += 0.5;
    const m = new THREE.Mesh(geo, material);
    m.receiveShadow = whole.receiveShadow; m.castShadow = whole.castShadow; m.matrixAutoUpdate = false;
    m.name = 'terrain';
    m.userData.box = box.clone(); m.onBeforeRender = quarterBefore; m.onAfterRender = quarterAfter; // (occlude)
    m.userData.quarter = q0 / TERRAIN_GROUP; // (a 5 m detail chunk covers exactly this quarter: detail.js cover)
    out.push(m);
  }
  return out;
}

// A tile never moves once installed and nothing in it is animated by its transform, so its world matrices are
// worked out once here and the scene's update walk (every frame, over some 24 000 objects with 25 tiles in) skips
// the whole subtree. What the tile gains later sets its own: a bin's variant-group meshes and the culling proxies
// copy the bin's, and updateVegetationLOD places a bin from the group's matrix.
function freeze(group) {
  THREE.Object3D.prototype.updateMatrixWorld.call(group, true);
  group.matrixWorldAutoUpdate = false;
  group.updateMatrixWorld = frozenWalk;
}
// round A-C: three r186 still recurses into every child of a group whose matrixWorldAutoUpdate is off, so the frozen
// tiles cost the per-render walk ~25 000 calls a frame (the main pass's; the mirror's skips the walk), 14 % of the
// frame's main thread at Lake One. A frozen tile's walk now goes only into its groups (the props, whose meshes keep three's own
// rule: a prop moved by hand calls updateMatrix and is picked up); the terrain, the far water, the vegetation's bins,
// their variant groups and the culling proxies set their own matrixWorld and are never walked.
function frozenWalk(force) {
  const ch = this.children;
  for (let i = 0; i < ch.length; i++) if (ch[i].isGroup) ch[i].updateMatrixWorld(force);
}

const OUTFITTER_BUDGET = 4; // ms a frame building an outfitter again on the ground drawn now (props.js stepOutfitters)

export class TileManager {
  constructor(world, scene, { terrainMaterial, water, vegetation, aquatic, seed = 3 }) {
    this.world = world; this.scene = scene;
    this.terrainMaterial = terrainMaterial; this.water = water; this.vegetation = vegetation; this.aquatic = aquatic;
    this.tiles = new Map();      // key -> fine tile entry
    this.grounds = new Map();    // ty * ntx + tx -> the installed fine tile's drawn ground { mesh: MeshGround, ox, oz }
    this.farTiles = new Map();   // key -> far tile entry
    this.farChunks = new Map();  // fine tile key -> far chunk group
    this.queue = [];             // entries waiting for a worker
    this.pending = [];           // built entries waiting to be installed
    this.tick = 0;
    this.playerTile = [0, 0];
    this.stats = { built: 0, trees: 0, plants: 0 };
    this.culler = new InstanceCuller(scene);
    this.cull = CULL; // (the settings and the console reach the culling through here: a page-side import is a second copy)
    this.detail = new DetailStreamer(this); // the LiDAR detail (inert where the data has none, or with ?detail=10)
    this.detail.onTouched = outfitterGroundMoved; // an outfitter under a chunk in or out is built again on it (props.js)
    this.detail.onPending = outfittersPending;
    const ex = exclusionsFor(world);
    // the density round: the near ring of the wetlands' plants (thicket.js), off the same trails, sites and yards; re-seated
    // where the detail ground comes in under it
    this.thicket = new Thicket(this, scene, ex, { kit: vegetation, aquatic, cull: CULL, yards: yardBlocked });
    onYard((rect) => this.thicket.touched(rect)); // (round world: a store's yard set after the ring grew there clears it)
    this.detail.onTouched = (rect) => { outfitterGroundMoved(rect); this.thicket.touched(rect); };
    const exclusions = new Float32Array(ex.length * 5);
    ex.forEach((s, i) => exclusions.set(s, i * 5));
    setMireExclusions(exclusions); // (the density round: mire-relief.js asked on the main thread knows the trails and sites too)
    const n = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 2));
    // wetlands round 2: the brooks' lines for their cut in the LiDAR detail (brook-cut.js), as segments
    const bs = [];
    if (world.creeks) for (const b of world.creeks.brooks) { const p = rounded(b.pts); for (let i = 1; i < p.length; i++) bs.push(p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]); }
    const brooks = new Float32Array(bs);
    // round world: the campsites' landings, for the shelf each lays toward its own (site.js setCampLandings)
    const cl = [];
    for (const c of world.campsites) if (c.access && c.access.landing) cl.push(c.x, c.z, c.access.landing[0], c.access.landing[1]);
    const campLandings = new Float32Array(cl);
    // round world: the views to the water (views.js), thinned by the workers' forest and the near ring alike (`?views=off`)
    const views = typeof location !== 'undefined' && /[?&]views=off\b/.test(location.search) ? new Float32Array(0) : makeViews(world);
    setViews(views);
    // round ramps: the campsites' ways up graded into the ground (ramps.js), here and in the workers alike (`?ramps=off`)
    const ramps = makeRamps(world);
    setRamps(ramps);
    // stream E3: the roads' grade (road-grade.js), here and in the workers alike (`?roads=off`: no roads)
    // (round 5: the grade comes a tile at a time with each tile's build, its piece of src/roads.bin: roads.js
    // installTileRoads; the main thread answers each point from its own tile's)
    const roadGrade = makeRoadGrade(world);
    setRoadGrade(roadGrade);
    if (world.roads) setGradeFrame(world.originX, world.originZ, world.tileMetres, world.ntx);
    const roadsOn = !!(world.roads && world.roads.bin), roadsBaked = world.meta && world.meta.source ? String(world.meta.source.baked).replace('/small', '') : null;
    // the season round: the creeks' channels through the flowages, as segments (water-build.js flowageBeds)
    const cs = [];
    if (world.creeks) for (const c of world.creeks.chans) for (let k = 3; k + 1 < c.length; k += 2) cs.push(c[k - 2], c[k - 1], c[k], c[k + 1]);
    const chans = new Float32Array(cs);
    const waterMsg = { type: 'water', ...waterInit(world) }; // d2 water: the lakes' colour and beds, a message of its own after init
    this.workers = Array.from({ length: n }, () => {
      const w = new Worker(new URL('./tile-worker.js', import.meta.url), { type: 'module' });
      w.onmessage = (e) => this.onMessage(e.data);
      w.postMessage({ type: 'init', small: SMALL, grid: world.meta.grid, levelById: world.levelById, clarityById: world.clarityById, exclusions, seed,
        bowlById: world.facts ? world.facts.bowlById : null, riceById: world.facts ? world.facts.riceById : null, // d1 lakes: the lakes' bowls and rice (lake-facts.js)
        land: typeof location === 'undefined' || !/[?&]land=off\b/.test(location.search), // d2 land: `?land=off`, the noise's land (land.js setLand)
        lowIds: world.lowIds, brooks, campLandings, views, ramps, roadGrade, roads: roadsOn, roadsBaked, // wetlands round 2: the seasonal creeks, whose water stands lower in late summer (water-build.js lowCreeks)
        waterKinds: world.waterKinds, chans }); // the season round: every water's level by the date, the flowages' channels
      return { w, key: null, entry: null }; // entry: the request this worker's build answers (onMessage)
    });
    for (const x of this.workers) x.w.postMessage(waterMsg); // d2 water (after each one's init)
  }

  key(tx, ty) { return `${tx},${ty}`; }

  setSeason(season) {
    if (this.vegetation.setSeason) this.vegetation.setSeason(season);
    if (this.aquatic && this.aquatic.setSeason) this.aquatic.setSeason(season);
    if (this.thicket) this.thicket.setSeason(season);
    setLandSeason(season); // wetlands round 2: the pools' ice, the meadows' season
  }

  // --- requests ------------------------------------------------------------------
  request(tx, ty) {
    const key = this.key(tx, ty);
    let e = this.tiles.get(key);
    if (e) { e.lastWanted = this.tick; return e; }
    e = { key, tx, ty, level: 'fine', state: 'queued', lastWanted: this.tick, group: null, veg: null, result: null };
    e.ready = new Promise((resolve) => { e.resolve = resolve; });
    this.tiles.set(key, e);
    this.queue.push(e);
    return e;
  }
  requestFar(fx, fy) {
    const key = `far:${fx},${fy}`;
    let e = this.farTiles.get(key);
    if (e) { e.lastWanted = this.tick; return e; }
    e = { key, fx, fy, level: 'far', state: 'queued', lastWanted: this.tick, chunks: [] };
    e.ready = new Promise((resolve) => { e.resolve = resolve; });
    this.farTiles.set(key, e);
    this.queue.push(e);
    return e;
  }

  // Resolves once every fine tile touching the square of half-size r around (x, z) is installed.
  async ensure(x, z, r = 0) {
    const w = this.world;
    const [tx0, ty0] = w.tileOf(x - r, z - r), [tx1, ty1] = w.tileOf(x + r, z + r);
    // asked for outright (a teleport's target): kept in the queue and the installs even while it lies outside the
    // player's neighbourhood, so busy workers cannot let it be forgotten and the wait resolve on nothing. A tile that
    // still is not in when the wait ends (its build failed, or it was let go) is asked for again, a couple of times.
    for (let round = 0; round < 3; round++) {
      const waits = [];
      for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
        const e = this.request(tx, ty);
        if (e.state !== 'ready') { e.ensured = true; waits.push(e.ready); }
      }
      if (!waits.length) return;
      this.dispatch(x, z);
      await Promise.all(waits);
    }
  }

  // Initial load: the 3 x 3 fine tiles and the far field around (x, z), with progress.
  async prime(x, z, onProgress = () => {}) {
    const w = this.world;
    const [ptx, pty] = w.tileOf(x, z);
    const entries = [];
    const [pfx, pfy] = this.farOf(ptx, pty);
    for (let dy = -FAR_NEIGHBOURHOOD; dy <= FAR_NEIGHBOURHOOD; dy++) for (let dx = -FAR_NEIGHBOURHOOD; dx <= FAR_NEIGHBOURHOOD; dx++) {
      const fx = pfx + dx, fy = pfy + dy;
      if (fx >= 0 && fy >= 0 && fx < w.far.ntx && fy < w.far.nty) entries.push(this.requestFar(fx, fy));
    }
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const tx = ptx + dx, ty = pty + dy;
      if (tx >= 0 && ty >= 0 && tx < w.ntx && ty < w.nty) entries.push(this.request(tx, ty));
    }
    let done = 0;
    for (const e of entries) e.ready.then(() => onProgress(++done / entries.length));
    // the frame loop is not running yet, so pump the worker queue and the installs here
    while (done < entries.length) {
      this.dispatch(x, z);
      this.install(40);
      await new Promise((r) => setTimeout(r, 16));
    }
  }

  farOf(tx, ty) { const per = this.world.far.tile / (this.world.tile / this.world.far.factor); return [Math.floor(tx / per), Math.floor(ty / per)]; }

  // --- per frame ----------------------------------------------------------------------------
  // r2 (NPC motion 2): the part of the frame's update that changes the ground under anyone (tiles in and out, the LiDAR
  // detail chunks, an outfitter built again on new ground). main.js runs it at the top of the frame, before the walker,
  // the store's and the camps' people and the parties stand on the ground: run after them (as the whole update was), a
  // chunk swapped in under them was drawn a frame with everyone on the old mesh, a metre in it. update() does it when
  // the frame did not (the quality bench, a test calling update alone), with the camera's view (LOD, culling) after it
  ground(px, pz, camPos = this.camPos) {
    this.tick++; this.groundDone = true;
    const w = this.world;
    const [ptx, pty] = w.tileOf(px, pz);
    this.playerTile = [ptx, pty];
    for (let dy = -NEIGHBOURHOOD; dy <= NEIGHBOURHOOD; dy++) for (let dx = -NEIGHBOURHOOD; dx <= NEIGHBOURHOOD; dx++) {
      const tx = ptx + dx, ty = pty + dy;
      if (tx >= 0 && ty >= 0 && tx < w.ntx && ty < w.nty) this.request(tx, ty);
    }
    const [pfx, pfy] = this.farOf(ptx, pty);
    for (let dy = -FAR_NEIGHBOURHOOD; dy <= FAR_NEIGHBOURHOOD; dy++) for (let dx = -FAR_NEIGHBOURHOOD; dx <= FAR_NEIGHBOURHOOD; dx++) {
      const fx = pfx + dx, fy = pfy + dy;
      if (fx >= 0 && fy >= 0 && fx < w.far.ntx && fy < w.far.nty) this.requestFar(fx, fy);
    }
    if (camPos) this.camPos = camPos;
    this.dispatch(px, pz);
    // frames far apart (a hidden or throttled window, where a frame may come once a second): nobody is watching them
    // be smooth, so the installs take a quarter of the gap (to 100 ms) instead of 3 ms, or a teleport's wait stretches
    // to a minute and more at a step of a tile a frame
    const now = performance.now(), gap = this.lastUpdate ? now - this.lastUpdate : 0;
    this.lastUpdate = now;
    const hidden = typeof document !== 'undefined' && document.hidden;
    this.install(hidden || gap > 500 ? Math.min(100, Math.max(INSTALL_BUDGET, gap / 4, hidden ? 50 : 0)) : INSTALL_BUDGET);
    this.evict();
    this.detail.tick(px, pz); // the detail chunks: in and out by distance, the ground re-seated under the budget
    stepOutfitters(OUTFITTER_BUDGET); // the outfitters whose ground changed, built again on it and swapped in whole
  }
  update(px, pz, camPos) {
    const w = this.world;
    if (!this.groundDone) this.ground(px, pz, camPos);
    this.groundDone = false;
    this.camPos = camPos;
    // draw only what the fog lets through; far chunks stand in wherever a fine tile is missing
    // round A-C: a tile's LOD is worked out again only once the camera has moved a step that could change a decision
    // there: LOD_STEP metres in the tile underfoot, a fiftieth of the distance to a tile farther off (a choice made at
    // 2 km is the same choice 40 m on), or at once when the tile's meshes or the LOD scale changed. It
    // walked all ~16 000 bins of 25 tiles every frame (9 % of the main thread at Lake One).
    CARD.uEye.value.copy(camPos);
    const half = w.tileMetres / 2;
    for (const e of this.tiles.values()) {
      if (e.state !== 'ready') continue;
      const [ox, oz] = w.tileOrigin(e.tx, e.ty);
      const d = Math.hypot(ox + half - px, oz + half - pz);
      e.group.visible = d < DRAW_DISTANCE;
      if (!e.group.visible) continue;
      const L = e.lodAt || (e.lodAt = { x: NaN, z: NaN, s: -1, n: -1 });
      const edge = Math.hypot(Math.max(0, Math.abs(camPos.x - ox - half) - half), Math.max(0, Math.abs(camPos.z - oz - half) - half));
      const moved = Math.hypot(camPos.x - L.x, camPos.z - L.z);
      if (L.n === e.veg.length && L.s === LOD_SCALE.value && moved < Math.max(LOD_STEP, edge * 0.02)) continue;
      updateVegetationLOD(e.veg, camPos); e.farDirty = true;
      L.x = camPos.x; L.z = camPos.z; L.s = LOD_SCALE.value; L.n = e.veg.length;
    }
    this.culler.update(this.tiles, w, camPos);
    this.thicket.update(camPos);
    // round A-C: at a short tree detail distance (Low's 0.5) the far field ends sooner too, past the haze's thick part
    // (8.4 km, not 12): the far chunks are two draw calls each, and Low drew some thirty of them
    const farReach = FAR_DRAW_DISTANCE * (SMALL ? 0.42 : 1) * // (the small map's haze closes at the same 3 km, over nine times the land)
      Math.min(1, 0.4 + 0.6 * LOD_SCALE.value);
    for (const [key, g] of this.farChunks) {
      const fine = this.tiles.get(key);
      const d = Math.hypot(g.userData.cx - px, g.userData.cz - pz);
      if (fine && fine.state === 'ready') {
        // the small map: nine times the tiles in sight, so past COARSE_FROM a tile's woods stand on the far chunk's ground
        // (a tenth on before it changes back, so a canoe on the line does not flick it)
        const coarse = SMALL && !!fine.land && fine.group.visible && d > COARSE_FROM * (fine.coarse ? 0.9 : 1);
        if (fine.land && fine.coarse !== coarse) { fine.coarse = coarse; for (const m of fine.land) m.visible = !coarse; }
        g.visible = coarse; continue;
      }
      g.visible = d < farReach;
    }
  }

  dispatch(px, pz) {
    this.lastPos = [px, pz];
    if (!this.queue.length && !this.detail.active) return;
    const w = this.world;
    const dist = (e) => {
      if (e.level === 'far') return -1; // far tiles are cheap and cover the gaps: first
      if (e.ensured) return 0;          // then what was asked for outright (a teleport's target)
      const [ox, oz] = w.tileOrigin(e.tx, e.ty);
      return Math.hypot(ox + w.tileMetres / 2 - px, oz + w.tileMetres / 2 - pz);
    };
    this.queue.sort((a, b) => dist(a) - dist(b));
    // the detail chunks share the workers: one wanted in its ring now goes before a tile farther than the next one
    // round the player's, one built ahead after the tiles
    const [ptx, pty] = w.tileOf(px, pz);
    const tileRank = (e) => (e.level === 'far' || e.ensured || Math.max(Math.abs(e.tx - ptx), Math.abs(e.ty - pty)) <= 1 ? 0 : 1);
    for (const wk of this.workers) {
      if (wk.key) continue;
      const dj = this.detail.peek();
      if (dj && (!this.queue.length || (dj.rank === 0 && tileRank(this.queue[0]) > 0))) {
        const { m, transfer } = this.detail.message(dj.c, wk);
        const bd = burnDate(); m.date = [bd.year, bd.doy];
        wk.key = m.key; wk.entry = dj.c; wk.detail = true;
        wk.w.postMessage(m, transfer);
        continue;
      }
      if (!this.queue.length) continue;
      wk.detail = false;
      const e = this.queue.shift();
      e.state = 'building';
      wk.key = e.key; wk.entry = e;
      // (the season's date goes with each build: the burns a tile shows are those begun by then, burns.js)
      const bd = burnDate(), date = [bd.year, bd.doy];
      if (e.level === 'far') wk.w.postMessage({ type: 'build', level: 'far', key: e.key, fx: e.fx, fy: e.fy, url: w.farUrl(e.fx, e.fy), date });
      else wk.w.postMessage({ type: 'build', level: 'fine', key: e.key, tx: e.tx, ty: e.ty, url: w.tileUrl(e.tx, e.ty), date });
    }
  }

  onMessage(m) {
    // the build answers the request its worker was given (the entry, not the key: a key let go and asked for again
    // is a new request); a result for a request no longer in the map is dropped, never installed over another
    const wk = this.workers.find((x) => x.key === m.key);
    const e = wk ? wk.entry : null;
    if (wk) { wk.key = null; wk.entry = null; }
    if (m.type === 'chunk' || (m.key && m.key.startsWith('detail:'))) { // a detail chunk (detail.js)
      if (e) this.detail.built(e, m);
      if (this.lastPos) this.dispatch(this.lastPos[0], this.lastPos[1]);
      return;
    }
    const map = e && e.level === 'far' ? this.farTiles : this.tiles;
    const live = !!e && e.state === 'building' && map.get(e.key) === e;
    if (m.type === 'error') {
      console.warn('tile build failed', m.key, m.error);
      if (live) { map.delete(e.key); e.state = 'failed'; }
      if (e) e.resolve(); // (an ensure asks again)
    } else if (live) {
      e.result = m;
      e.state = 'built';
      if (e.level === 'far') this.installFar(e); else this.pending.push(e);
    }
    // the next build goes out now, not at the next frame (which a hidden window may not draw for a second)
    if (this.lastPos) this.dispatch(this.lastPos[0], this.lastPos[1]);
  }

  // budget: ms this frame may spend (prime passes more: no frame is waiting on it)
  install(budget = INSTALL_BUDGET) {
    const t0 = performance.now();
    let steps = 0;
    while (this.pending.length && (steps === 0 || performance.now() - t0 < budget)) {
      // a tile not begun yet: the one asked for outright first, then the nearest (not the first built, which after a
      // jump is often one of the neighbourhood left behind)
      if (!this.pending[0].steps && this.pending.length > 1 && this.lastPos) {
        const [px, pz] = this.lastPos, w = this.world;
        const rank = (e) => { if (e.ensured) return -1; const [ox, oz] = w.tileOrigin(e.tx, e.ty); return Math.hypot(ox + w.tileMetres / 2 - px, oz + w.tileMetres / 2 - pz); };
        let best = 0;
        for (let i = 1; i < this.pending.length; i++) if (rank(this.pending[i]) < rank(this.pending[best])) best = i;
        if (best) this.pending.unshift(...this.pending.splice(best, 1));
      }
      const e = this.pending[0];
      if (e.state !== 'built') { this.pending.shift(); continue; }
      if (!e.steps) e.steps = this.installSteps(e);
      const t = performance.now(), done = e.steps.next().done;
      steps++;
      (e.installMs || (e.installMs = [])).push(+(performance.now() - t).toFixed(2));
      if (done) { this.pending.shift(); e.steps = null; this.stats.lastInstall = e.installMs; }
    }
  }

  installFine(e) { const it = this.installSteps(e); while (!it.next().done); }

  *installSteps(e) {
    const w = this.world, r = e.result;
    installTileRoads(w, e.tx, e.ty, r.roads); // round 5: the tile's roads, before anything reads its ground (road-grade.js)
    w.setTile(e.tx, e.ty, r.data, r.cover, r.low); // (wetlands round 2: r.low)
    const [ox, oz] = w.tileOrigin(e.tx, e.ty);
    // the drawn ground, from the terrain arrays the mesh is made of (shared with its geometry, not copied);
    // registered before the props are built so they stand on it too
    e.ground = new MeshGround(r.terrain, w.cell, w.tile);
    this.grounds.set(e.ty * w.ntx + e.tx, { mesh: e.ground, ox, oz });
    e.shade = r.shade || null; // (the detail chunks' paint: detail.js)
    const group = new THREE.Group();
    group.name = `tile ${e.key}`;
    group.position.set(ox, 0, oz);
    group.matrixAutoUpdate = false;
    group.updateMatrix();
    for (const m of terrainParts(r.terrain, this.terrainMaterial)) group.add(m); // round A-C: in quarters, culled one by one
    if (r.water) group.add(this.water.makeFarMesh(r.water));
    e.land = group.children.slice(); // the ground and the lakes, put away for the far chunk's a way off on the small map (update)
    this.scene.add(group);
    freeze(group);
    const fc = this.farChunks.get(e.key);
    if (fc) fc.visible = false; // the fine terrain is in: the far chunk under it goes
    yield;
    // the forest and the lake plants, put at their LOD at once so no frame draws a whole stand at full detail
    // which mesh draws each of the worker's bins (one per bin with instances, in order), for the collision's geometry
    // keys (bin * 64 + group: tile-worker.js collisionOf); read before makeVegetationMeshes drops the bins that are
    // no trunks from the list
    const binMesh = [];
    let nb = 0;
    for (const b of r.veg) binMesh.push(b.count ? nb++ : -1);
    e.veg = makeVegetationMeshes(r.veg, this.vegetation);
    e.binMesh = binMesh;
    e.vegBins = r.veg; e.ox = ox; e.oz = oz; e.collide = r.collide; e.shapes = new Map();
    e.trunkR = r.collide ? new Float32Array(r.collide.trunks.length / 3).fill(NaN) : null; // the drawn radii, measured on first meeting
    if (this.aquatic) e.veg.push(...makeAquaticMeshes(r.aquatic, this.aquatic));
    for (const m of e.veg) group.add(m);
    if (this.camPos) updateVegetationLOD(e.veg, this.camPos);
    e.farDirty = true;
    yield;
    // the props, a piece at a time
    const steps = tilePropsSteps(w.tileGrid(e.tx, e.ty), w, e.tx, e.ty);
    let st = steps.next();
    while (!st.done) { yield; st = steps.next(); }
    const props = st.value;
    group.add(props);
    e.obstacles = props.userData.obstacles; // docks, shacks, tents and the like, in world coordinates
    freeze(group);
    e.group = group; e.state = 'ready'; e.result = null;
    // a neighbour's chunk already in over this tile's edge (the chunk grid is half a cell off the tiles', and the trails
    // reach over the seam) was re-seated while this tile was not ready, so not under it: seated now (detail.js settle)
    { const m = 8, s = w.tileMetres; this.detail.settle([ox - m, oz - m, ox + s + m, oz + s + m]); }
    // in this frame (evict runs after the installs, before an ensure's waiter can stand on it): the newest wanted
    e.readyTick = this.tick;
    if (e.ensured) { e.lastWanted = this.tick; e.ensured = false; }
    this.stats.built++; this.stats.trees += r.trees; this.stats.plants += r.plants;
    this.water.invalidateAtlas(e.tx * w.tile, e.ty * w.tile, w.tile);
    e.resolve();
  }

  installFar(e) {
    const w = this.world, r = e.result;
    w.setFar(e.fx, e.fy, r.data, r.low); // (wetlands round 2: r.low)
    for (const c of r.chunks) {
      const key = this.key(c.tx, c.ty);
      const [ox, oz] = w.tileOrigin(c.tx, c.ty);
      const g = new THREE.Group();
      g.name = `far ${key}`;
      g.position.set(ox, 0, oz);
      g.matrixAutoUpdate = false;
      g.updateMatrix();
      g.userData.cx = ox + w.tileMetres / 2; g.userData.cz = oz + w.tileMetres / 2;
      const t = makeTerrainMesh(c.terrain, this.terrainMaterial);
      t.castShadow = false;
      g.add(t);
      if (c.water) { const m = this.water.makeFarMesh(c.water); m.receiveShadow = false; g.add(m); }
      const fine = this.tiles.get(key);
      g.visible = !(fine && fine.state === 'ready');
      this.scene.add(g);
      freeze(g);
      const old = this.farChunks.get(key);
      if (old) this.disposeGroup(old);
      this.farChunks.set(key, g);
      e.chunks.push(key);
    }
    e.state = 'ready'; e.result = null;
    this.water.invalidateAtlas();
    e.resolve();
  }

  disposeGroup(g) {
    this.scene.remove(g);
    g.traverse((o) => {
      if (o.isInstancedMesh) o.dispose();
      else if (o.isMesh) o.geometry.dispose();
    });
  }

  // st-l (campaign-design §7.1): fn(tx, ty) after a fine tile is dropped (the story layer drops its props there, kept
  // in a Map by place: the mirror-list leak's lesson) → off. readyAt(x, z): the fine tile under (x, z) is built and in
  onEvict(fn) { (this.evictFns || (this.evictFns = new Set())).add(fn); return () => this.evictFns.delete(fn); }
  readyAt(x, z) { const [tx, ty] = this.world.tileOf(x, z); const e = this.tiles.get(this.key(tx, ty)); return !!(e && e.state === 'ready'); }
  // /st-l
  evict() {
    const w = this.world, [ptx, pty] = this.playerTile;
    const wanted = (e) => Math.max(Math.abs(e.tx - ptx), Math.abs(e.ty - pty)) <= NEIGHBOURHOOD;
    if (this.tiles.size > MAX_LOADED) {
      const victims = [...this.tiles.values()].filter((e) => e.state === 'ready' && !wanted(e) && e.readyTick !== this.tick).sort((a, b) => a.lastWanted - b.lastWanted);
      for (let i = 0; i < victims.length && this.tiles.size > MAX_LOADED; i++) {
        const e = victims[i];
        this.detail.dropTile(e.tx, e.ty);
        this.disposeGroup(e.group);
        w.clearTile(e.tx, e.ty);
        dropTileRoads(w, e.tx, e.ty); // (round 5)
        this.grounds.delete(e.ty * w.ntx + e.tx); e.ground = null;
        this.tiles.delete(e.key);
        if (this.evictFns) for (const fn of this.evictFns) { try { fn(e.tx, e.ty); } catch (err) { console.warn('tiles.onEvict', err); } } // st-l
        const fc = this.farChunks.get(e.key);
        if (fc) fc.visible = true;
        this.water.invalidateAtlas(e.tx * w.tile, e.ty * w.tile, w.tile);
      }
    }
    // queued tiles that fell out of the neighbourhood are forgotten rather than built
    this.queue = this.queue.filter((e) => { if (e.level === 'far' || wanted(e) || e.ensured) return true; this.tiles.delete(e.key); e.state = 'dropped'; e.resolve(); return false; });
    // and so are the built ones not begun installing: installed only to be evicted the same frame, they held the
    // installs (and the new neighbourhood) up after a jump; one begun finishes (its ground is already registered)
    this.pending = this.pending.filter((e) => { if (e.steps || e.state !== 'built' || wanted(e) || e.ensured) return true; this.tiles.delete(e.key); e.state = 'dropped'; e.result = null; e.resolve(); return false; });
    // far tiles: keep the neighbourhood plus a ring
    const [pfx, pfy] = this.farOf(ptx, pty);
    for (const e of [...this.farTiles.values()]) {
      if (e.state !== 'ready' || Math.max(Math.abs(e.fx - pfx), Math.abs(e.fy - pfy)) <= FAR_NEIGHBOURHOOD + 1) continue;
      for (const key of e.chunks) { const g = this.farChunks.get(key); if (g) { this.disposeGroup(g); this.farChunks.delete(key); } }
      w.clearFar(e.fx, e.fy);
      this.farTiles.delete(e.key);
    }
  }

  // The mirror's ground (water.js): past MIRROR_COARSE metres a tile's far chunk stands in for its fine quarters, which
  // are a million triangles into a picture a quarter the size, rippled; put back after (back: what this returned)
  mirrorLand(cam) {
    const back = [], half = this.world.tileMetres / 2;
    for (const [key, e] of this.tiles) {
      if (e.state !== 'ready' || !e.land || e.coarse || !e.group.visible) continue;
      const g = this.farChunks.get(key);
      if (!g || g.visible) continue;
      if (Math.hypot(Math.max(0, Math.abs(cam.x - g.userData.cx) - half), Math.max(0, Math.abs(cam.z - g.userData.cz) - half)) < MIRROR_COARSE) continue;
      g.visible = true; back.push(g, false);
      for (const m of e.land) if (m.visible) { m.visible = false; back.push(m, true); }
    }
    return back;
  }

  // --- the ground ---------------------------------------------------------------------------------------------
  // The game's one ground query: the height of the terrain as it is drawn at world (x, z). Anything that stands
  // on the ground outside the worker's placement reads it (the walker and its feet, the hull set down or beached,
  // the props, the lost items, the camera's clearance). On an installed fine tile it is the mesh's own
  // triangle (prop-kit.js MeshGround: exact, a few hundred nanoseconds); elsewhere the same mesh computed from a
  // grid (terrain-build.js meshHeightAt: the plain split in a cell the waterline cuts, a few centimetres off
  // there), from `grid` when given (a tile's own halo'd grid while it installs), else from the world where it
  // has the cells, else the world's smooth height.
  groundAt(x, z, grid = null) {
    const d = this.detail.heightAt(x, z); // a LiDAR detail chunk drawn here (detail.js)
    if (d === d) return d;
    return this.meshGroundAt(x, z, grid);
  }
  // The same without the LiDAR chunks: the 10 m mesh, what the trees, the rocks and the props are built on (detail.js
  // re-seats them onto a chunk by the dy it adds, kept per instance and per vertex from 0, so they must start here).
  meshGroundAt(x, z, grid = null) {
    const g = this.locate(x, z);
    if (g) { const y = g.mesh.height(x - g.ox, z - g.oz); if (y === y) return y; }
    const w = this.world;
    if (grid) return meshHeightAt(grid, x, z);
    return w.isReady(x, z) ? meshHeightAt(w, x, z) : w.heightAt(x, z);
  }
  // the installed tile whose mesh covers world (x, z): { mesh, ox, oz }, or undefined. The mesh of tile t runs
  // from half a cell into t to half a cell into t + 1 (its quads join cell centres), so the quad lattice, not
  // the tile lattice, picks it.
  locate(x, z) {
    const w = this.world, T = w.tile;
    const qi = Math.floor((x - w.originX) / w.cell - 0.5), qj = Math.floor((z - w.originZ) / w.cell - 0.5);
    const tx = Math.floor(qi / T), ty = Math.floor(qj / T);
    if (tx < 0 || ty < 0 || tx >= w.ntx || ty >= w.nty) return undefined;
    return this.grounds.get(ty * w.ntx + tx);
  }

  // detail.js re-seats a bin's instances by index: their order is fixed here first (the sort prepare would make)
  sortBin(D) {
    const l = D.userData.lod;
    if (!l || l.sorted) return;
    const A = D.instanceMatrix.array, C = D.instanceColor ? D.instanceColor.array : null;
    const counts = l.groups ? l.groups.counts : [l.total];
    for (let g = 0, a = 0; g < counts.length; a += counts[g], g++) sortRange(A, C, a, a + counts[g]);
    l.sorted = true;
    D.instanceMatrix.needsUpdate = true;
    if (D.instanceColor) D.instanceColor.needsUpdate = true;
    if (l.groups && l.groups.meshes) for (const k of l.groups.meshes) { k.instanceMatrix.needsUpdate = true; if (k.instanceColor) k.instanceColor.needsUpdate = true; if (k.userData.cull) k.userData.cull.ready = false; }
    if (D.userData.cull) D.userData.cull.ready = false;
  }
  // ... and has moved some of them (up or down by at most `grow` metres, or hidden): uploaded, bounds widened, the
  // culling's spheres made again
  binMoved(D, grow) {
    const l = D.userData.lod, all = [D, ...(l && l.groups && l.groups.meshes ? l.groups.meshes : [])];
    for (const k of all) {
      k.instanceMatrix.needsUpdate = true;
      if (k.boundingSphere && grow > 0) k.boundingSphere.radius += grow;
      const st = k.userData.cull;
      if (st) { st.ready = false; for (const P of [st.view, st.c0, st.c1]) if (P) P.userData.sigN = -1; }
    }
  }

  // for the HUD: ready tiles with their data (minimap drawing)
  readyTiles() { return [...this.tiles.values()].filter((e) => e.state === 'ready'); }

  // Everything the walker is held off within r metres of (x, z), in world metres:
  //   the trunks as circles { x, z, r }, r the drawn trunk's radius a little over the ground (measured from the geometry
  //     the tree is drawn with: collide.js trunkProfile);
  //   the solids, each with `shape`, its own drawn geometry where it stands (collide.js RockShape: a height, and a hull
  //     per part at any level), and r its reach round (x, z): the rocks (the boulders, the outcrops, the scree) and the
  //     cliff modules of the bluffs { rock: true, cliff?: true }; the down logs { log: true, top, ax, az, bx, bz, rad }
  //     (the stem as a capsule from (ax, az) to (bx, bz) of radius rad, for anyone who wants it simple) and the
  //     stumps { stump: true, top };
  //   the props' footprints, circles or boxes { x, z, ux, uz, hx, hz, box: true } (props.js; one with `top`, the
  //     height of its top, is stood on: a dock's deck).
  // The worker sorted the trunks and the solids into cells (tile-worker.js collisionOf), so a query reads only the
  // cells it touches; a solid's shape is made the first time one comes this near and kept with the tile.
  treesNear(x, z, r) {
    const out = [], w = this.world, M = 40; // M: the furthest a solid reaches from its origin (a cliff module running far back into its hill)
    const [tx0, ty0] = w.tileOf(x - r - M, z - r - M), [tx1, ty1] = w.tileOf(x + r + M, z + r + M);
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
      const e = this.tiles.get(this.key(tx, ty));
      if (!e || e.state !== 'ready' || !e.collide) continue;
      const C = e.collide, n = C.n, S = C.cell, lx = x - e.ox, lz = z - e.oz;
      const scan = (reach, start, each) => {
        const c0 = Math.max(0, Math.floor((lx - reach) / S)), c1 = Math.min(n - 1, Math.floor((lx + reach) / S));
        const r0 = Math.max(0, Math.floor((lz - reach) / S)), r1 = Math.min(n - 1, Math.floor((lz + reach) / S));
        for (let cz = r0; cz <= r1; cz++) for (let cx = c0; cx <= c1; cx++) { const c = cz * n + cx; for (let i = start[c]; i < start[c + 1]; i++) each(i); }
      };
      const T = C.trunks;
      scan(r + 1.5, C.trunkStart, (i) => {
        const o = i * 3, dx = T[o] - lx, dz = T[o + 1] - lz, d2 = dx * dx + dz * dz;
        if (d2 > (r + 1.5) ** 2) return;
        const tr = this.trunkRadius(e, i);
        if (d2 <= (r + tr) ** 2) out.push({ x: T[o] + e.ox, z: T[o + 1] + e.oz, r: tr });
      });
      const R = C.rocks, ST = 15; // tile-worker.js ROCK_STRIDE_C
      scan(r + C.maxR, C.rockStart, (i) => {
        const o = i * ST, dx = R[o] - lx, dz = R[o + 2] - lz, rr = r + R[o + 3];
        if (dx * dx + dz * dz > rr * rr || (e.rockHidden && e.rockHidden[i])) return; // (a cliff module the detail ground replaced: detail.js)
        const s = this.rockShape(e, i, o);
        if (!s || (R[o + 3] > 3 && s.shape.boundsDist(x, z) > r)) return; // a big one: near its bounds, not just its reach
        out.push(s);
      });
      if (e.obstacles) for (const o of e.obstacles) if (Math.hypot(o.x - x, o.z - z) <= r + (o.box ? Math.hypot(o.hx, o.hz) : o.r)) out.push(o);
    }
    // an outfitter's obstacles kept by a tile past those looked into (its store stands far from its entry point: props.js)
    for (const O of outfittersNear(x, z, r)) {
      if (O.tx >= tx0 && O.tx <= tx1 && O.ty >= ty0 && O.ty <= ty1) continue;
      for (const o of O.obs) if (Math.hypot(o.x - x, o.z - z) <= r + (o.box ? Math.hypot(o.hx, o.hz) : o.r)) out.push(o);
    }
    for (const o of this.dynamic || []) if (Math.hypot(o.x - x, o.z - z) <= r + (o.box ? Math.hypot(o.hx, o.hz) : o.r)) out.push(o); // pitched since the tiles were built: camp.js's tents
    if (this.thicket && this.thicket.enabled) this.thicket.trunksNear(x, z, r, out); // the density round: the near ring's canopy
    return out;
  }
  // the geometry the worker's key names (bin * 64 + group): the variant that group of that bin is drawn with
  keyGeometry(e, key) {
    const bi = Math.floor(key / 64), g = key - bi * 64, mi = e.binMesh ? e.binMesh[bi] : -1, m = mi >= 0 && e.veg ? e.veg[mi] : null;
    const L = m && m.userData.lod;
    if (!L) return null;
    return L.groups ? L.groups.geos[g] || L.full : L.full;
  }
  // a tile's trunk i at its drawn radius: the stem's 0.3 m over the ground, at the tree's scale (kept once measured)
  trunkRadius(e, i) {
    let tr = e.trunkR[i];
    if (tr === tr) return tr;
    const T = e.collide.trunks, Mt = e.collide.trunkMeta, o = i * 3, q = i * 4;
    const geo = Mt && this.keyGeometry(e, Mt[q + 3]);
    tr = T[o + 2];
    if (geo) {
      const y = this.groundAt(T[o] + e.ox, T[o + 1] + e.oz) + 0.3, h = (y - Mt[q]) / Math.max(1e-3, Mt[q + 1]);
      const pr = profileAt(trunkProfile(geo), h);
      if (pr === pr) tr = Math.max(0.06, pr * Mt[q + 2]);
    }
    e.trunkR[i] = tr;
    return tr;
  }
  // a tile's solid i (its record at offset o) as the walker meets it: { x, z, r, shape, ...what it is } (kept)
  rockShape(e, i, o) {
    let s = e.shapes.get(i);
    if (s === undefined) {
      const R = e.collide.rocks, sp = R[o + 5], geo = this.keyGeometry(e, R[o + 4]);
      s = null;
      if (geo) {
        // a log's limbs and a stump's roots (thin pieces of a few vertices) are passed; the stem and the root plate hold
        const wood = sp === 14 || sp === 15, shape = new RockShape(geo, R, o, e.ox, e.oz, { minVerts: wood ? 6 : 0, rings: sp === 14 });
        s = { x: R[o] + e.ox, z: R[o + 2] + e.oz, r: R[o + 3], shape };
        if (sp === 14) {
          // the stem's axis in the world: the instance matrix (columns at o + 6, o + 9, o + 12) on its own frame's ends
          const st = stemOf(geo), at = (px) => [R[o] + R[o + 6] * px + R[o + 9] * st.y + R[o + 12] * st.z + e.ox, R[o + 2] + R[o + 8] * px + R[o + 11] * st.y + R[o + 14] * st.z + e.oz];
          const [ax, az] = at(st.x0), [bx, bz] = at(st.x1);
          Object.assign(s, { log: true, top: shape.maxY, ax, az, bx, bz, rad: st.r * Math.hypot(R[o + 12], R[o + 13], R[o + 14]) });
        } else if (sp === 15) Object.assign(s, { stump: true, top: shape.maxY });
        else { s.rock = true; if (sp === 21) s.cliff = true; }
      }
      if (e.shapes.size > 6000) e.shapes.clear(); // made again when met again
      e.shapes.set(i, s);
    }
    return s;
  }
  readyFarTiles() { return [...this.farTiles.values()].filter((e) => e.state === 'ready'); }

  // One instance of every material the tiles draw with, as they draw it (instanced, with colours where the forest
  // has them, the cards' depth material for the shadows): main.js compiles it at startup (renderer.compileAsync) so
  // a species, a cliff or a lake plant first met miles on compiles nothing in the frame it comes into view.
  prewarmGroup() {
    const g = new THREE.Group(), kit = this.vegetation;
    kit.variants.forEach((vs, sp) => {
      if (!vs || !vs.length) return;
      const m = new THREE.InstancedMesh(vs[0].full, VEG_SPECIES[sp].cliff ? kit.cliffMaterial : kit.materialFor(sp), 1);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3).fill(1), 3);
      m.customDepthMaterial = kit.depthFor(sp);
      g.add(m);
    });
    const aq = this.aquatic;
    if (aq) aq.geos.forEach((set, k) => { if (set && set.length && aq.mats[k]) g.add(new THREE.InstancedMesh(set[0], aq.mats[k], 1)); });
    return g;
  }

  // round A-C: one of every shadow caster the tiles make, as the shadow pass draws it (a bin with its colours, a
  // cascade proxy without, the lake plants that cast), unculled, for main.js to draw a shadow pass with behind the
  // title card: three's compile skips the depth programs, so each compiled in the frame its kind first cast a shadow
  // (and again for the other light state: see quality.js prewarmPasses). Placed by the caller; dispose() after.
  shadowPrewarmGroup() {
    const g = new THREE.Group(), kit = this.vegetation, id = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    const add = (geo, mat, depth, colour) => {
      const m = new THREE.InstancedMesh(geo, mat, 1);
      m.instanceMatrix.array.set(id);
      if (colour) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3).fill(1), 3);
      if (depth) m.customDepthMaterial = depth;
      m.castShadow = true; m.frustumCulled = false; m.scale.setScalar(0.01);
      g.add(m);
    };
    kit.variants.forEach((vs, sp) => {
      if (!vs || !vs.length || VEG_SPECIES[sp].shadow === false) return;
      const mat = VEG_SPECIES[sp].cliff ? kit.cliffMaterial : kit.materialFor(sp), depth = kit.depthFor(sp);
      add(vs[0].full, mat, depth, true);  // the bin, drawn whole
      add(vs[0].full, mat, depth, false); // its cascade pool (tiles.js Pool: no colours)
    });
    const aq = this.aquatic;
    if (aq && aq.geos[1] && aq.geos[1].length) add(aq.geos[1][0], aq.mats[1], aq.depth, false);
    g.dispose = () => { for (const m of g.children) if (m.dispose) m.dispose(); };
    return g;
  }
}
