import { SMALL, sx } from './scale.js'; // the small map
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, hash2 } from './rng.js';
import { surfaceAt, meshHeightAt } from './terrain-build.js';
import { withoutRamps } from './ramps.js'; // round ramps
import { rockGeometry, makeRockMaterial, makeToonMaterial } from './rocks.js';
import { outfitterName, isOutfitter, trailheadName, outfitterProfile, notePlace, placeOf } from './outfitters.js'; // (the game-loop round: the fourteen outfitters, the rest trailheads)
import { setTrailhead, LOT_R } from './trailhead.js';
import { headRecs, anchorOf } from './ep-start.js'; // round 2: the entry points as they start in real life (a lot, a carry first)
import { bedding, seatRock, ROCK_FOOT, ROCK_KIND, TRAIL } from './placement.js';
import { RockShape } from './collide.js';
import { gridReader, trailMireAt, BOARDWALK } from './land.js'; // the wetlands underfoot: a trail's mud and puncheon
import LANDINGS_DATA from './landings.json';
import { TILE, PropBuilder, propMaterial, trailMaterial, occlude, obb, bakeSelf, MeshGround, buildHull, hullProfile, chunkStone, HULL_LENGTH, boulder } from './prop-kit.js';
import { SIGN_HEAD_UV, SIGN_GLYPH_ASPECT, signGlyphUv } from './prop-kit.js'; // d1 names: the trail sign's words
import { tileCreeks, BROOK } from './creeks.js'; // the wetlands round: brooks, beaver dams and lodges
import { roadExclusions, DECK, tileChains, chainsNear } from './roads.js'; // stream E3: the roads in 3D (round 5: every road, by tile)
import { nearRoad } from './road-grade.js'; // round 4: a portage's sign kept off the roads (the truck's way)
import { fieldstone, chimney, loftWindow, railing, slats, lanterns, glowGeometry, whenLettered, drawName, drawInner, innerRows, drawCountry, INNER, LOFT, CHIM, BRASS, STONE as FIELD } from './lodge.js'; // the look of the stores
import { cabinExclusions, tileCabins } from './cabins.js'; // round 4 C: a few cabins at the edge
// round 4: whether (x, z) stands on a road (its half width and pad m, the water's pieces too: the graded table has only
// the land's)
// (roadGap: how far (x, z) stands off the nearest road's edge, by each segment of its line, not only its points: they
// stand 6 m apart; Infinity past 12 m)
const roadGap = (world, x, z) => {
  const R = world && world.roads; let gap = Infinity; if (!R) return gap;
  for (const r of chainsNear(world, x, z)) {
    const b = r.bbox, m = r.hw + 12; if (x < b[0] - m || x > b[2] + m || z < b[1] - m || z > b[3] + m) continue;
    for (let i = 0; i + 1 < r.n; i++) {
      const ax = r.p[i * 4], az = r.p[i * 4 + 1], ex = r.p[i * 4 + 4] - ax, ez = r.p[i * 4 + 5] - az, L2 = ex * ex + ez * ez, t = L2 ? Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / L2)) : 0;
      gap = Math.min(gap, Math.hypot(x - ax - ex * t, z - az - ez * t) - r.hw);
    }
  }
  return gap;
};
const onRoad = (world, x, z, pad = 0.6) => nearRoad(x, z, pad) || roadGap(world, x, z) < pad;

// The built things: portage trails and their signs, campsites, and at every entry point an outfitter's dock,
// shack and canoe rack, plus the lost-and-found items of the task board. Simple shapes put together the way
// they would be built (planks with gaps on stringers and caps on piles, a shack with a roof over its walls
// and frames round its openings, a split log on two rounds), worn (boards out of line, paint back to grey
// wood, a dark band on the piles at the waterline), on one material from prop-kit.js and grounded by
// occlusion baked into them. Everything stands on the 10 m terrain mesh (tiles.js meshGroundAt), re-seated onto a
// LiDAR chunk by detail.js; the outfitters on the ground as drawn (tiles.js groundAt).

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const C = (hex) => new THREE.Color(hex);
const tone = (hex, rng, dl = 0.05, dh = 0.012) => new THREE.Color(hex).offsetHSL((rng() - 0.5) * dh, 0, (rng() - 0.5) * dl);
const sm = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// Resample a polyline at roughly `step` metre spacing.
export function resample(pts, step) {
  const out = [[pts[0][0], pts[0][1]]];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const [x0, z0] = pts[i - 1], [x1, z1] = pts[i];
    const L = Math.hypot(x1 - x0, z1 - z0);
    let d = step - carry;
    while (d <= L) { out.push([x0 + ((x1 - x0) * d) / L, z0 + ((z1 - z0) * d) / L]); d += step; }
    carry = L - (d - step);
  }
  out.push([pts[pts.length - 1][0], pts[pts.length - 1][1]]);
  return out;
}

// Round world (2026-11-02): a campsite's way up from its landing and its latrine trail (scripts/camp-access.mjs, world.js
// c.access). clear, trail: metres either side of the way's and the trail's lines kept clear (the trees stand their own pad
// further off: placement.js); landing, box: round the landing and round the latrine box. The way is a clearing, worn only
// faintly (hw its decal's half width, wear how far its middle is worn to soil, 0..1; the portages' are 0.95 and 0.55 to 1);
// the latrine's a fainter, narrower trail.
export const CAMP_WAY = { clear: 2.2, landing: 3.5, trail: 1.0, box: 2.0, way: { hw: 0.7, wear: 0.3 }, path: { hw: 0.42, wear: 0.24 } };

// Vegetation exclusion segments: [x1,z1,x2,z2,radius]. A negative radius is a lawn (placement.js): the
// trees and brush stay off it but the grass grows through.
export function exclusionsFor(world) {
  const segs = [];
  // (fb3 D: the trails keep the forest off only the tread plus a hand's width, TRAIL.clear in placement.js, along the
  // line the decal is drawn on, its corners rounded as buildTrail rounds them)
  for (const p of world.portagesAll()) { const pts = rounded(p.pts); // (st-l: the story carry cleared too)
    for (let i = 1; i < pts.length; i++) segs.push([pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], TRAIL.clear]); }
  for (const c of world.campsites) segs.push([c.x, c.z, c.x, c.z, 9]);
  // round world: each site's way up from its landing and its latrine trail (world.js c.access), as lawns (the trees, brush
  // and rocks kept off, the grass let through; a lawn's line plants no tunnel either: placement.js). After the sites' own
  // points, which site.js reads by their positive radius.
  for (const c of world.campsites) {
    const A = c.access;
    if (!A) continue;
    if (A.way) {
      const pts = rounded(A.way);
      for (let i = 1; i < pts.length; i++) segs.push([pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], -CAMP_WAY.clear]);
      segs.push([A.landing[0], A.landing[1], A.landing[0], A.landing[1], -CAMP_WAY.landing]);
    }
    if (A.trail) {
      const pts = rounded(A.trail);
      for (let i = 1; i < pts.length; i++) segs.push([pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], -CAMP_WAY.trail]);
      segs.push([A.latrine.x, A.latrine.z, A.latrine.x, A.latrine.z, -CAMP_WAY.box]);
    }
  }
  for (const ep of world.entryPoints) segs.push([ep.x, ep.z, ep.x, ep.z, isOutfitter(ep.ep) ? -36 : -14]); // the mown yard around an outfitter's dock (a trailhead's landing: a smaller one; its lot is a yard, buildTrailhead)
  // (the edge round: Grey Jay's stands on wet ground: no tuft under its floor, the fen's grass came up through the boards.
  // A segment, 8 m: no point, which site.js reads as a campsite, and no trail's tunnel, placement.js trailSide)
  { const P = placeOf(12, world); if (P && P.store) segs.push([P.store.x, P.store.z, P.door ? P.door.x : P.store.x + 2, P.door ? P.door.z : P.store.z, 8]); }
  // the brooks' stony beds (creeks.js): the trees and brush kept off the line the bed is drawn on
  if (world.creeks) for (const b of world.creeks.brooks) { const pts = rounded(b.pts); for (let i = 1; i < pts.length; i++) if (pts[i - 1][0] !== pts[i][0] || pts[i - 1][1] !== pts[i][1]) segs.push([pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], BROOK.clear]); } // (never a point: site.js reads those as campsites)
  // stream E3: each road's cut through the forest (roads.js ROAD_CLEAR past its half width), a lawn: the grass through
  for (const s of roadExclusions(world)) segs.push(s);
  for (const s of cabinExclusions(world)) segs.push(s); // round 4 C: the cabins at the edge and their docks, lawns
  // st-l: the story places' clearings (story-world.js, only under STORY_ON: world.storyClear is undefined with the flag
  // off), lawns and segments, never a positive-radius point (site.js reads those as campsites)
  if (world.storyClear) for (const s of world.storyClear) segs.push(s);
  return segs;
}

let rockMaterial = null, ledgeGeos = null;
function shared() {
  if (!rockMaterial) {
    rockMaterial = makeRockMaterial();
    // the campsite ledges (rocks.js families): layered flats, and slanted rocks for the odd site
    ledgeGeos = [rockGeometry('slab', 11), rockGeometry('block', 12)];
  }
}

// The height of the drawn ground at world (x, z) (tasks.js sets the lost items on it): the game's ground query,
// tiles.js TileManager.groundAt; without the tiles, the smooth field.
export function groundAt(world, x, z) {
  return world.tiles && world.tiles.groundAt ? world.tiles.groundAt(x, z) : surfaceAt(world, x, z);
}

// One mesh of the props' material from the baked pieces.
function propMesh(geos) {
  const parts = geos.filter((g) => g && g.getAttribute('position').count);
  if (!parts.length) return null;
  const m = new THREE.Mesh(parts.length > 1 ? mergeGeometries(parts) : parts[0], propMaterial());
  m.castShadow = true; m.receiveShadow = true; m.matrixAutoUpdate = false; m.name = 'props built';
  return m;
}

// Portage trails, trail signs, campsites and outfitters that fall inside tile (tx, ty), built in tile-local
// coordinates from the tile's own halo'd grid (tg) so they never wait for a neighbour.
export function buildTileProps(tg, world, tx, ty) {
  const it = tilePropsSteps(tg, world, tx, ty);
  let r = it.next();
  while (!r.done) r = it.next();
  return r.value;
}
// The same a piece at a time: a generator that yields after each trail, outfitter and campsite (an outfitter's yard
// with its occlusion bakes is the most of 20 ms) and returns the group, so tiles.js can spread a tile's props over a
// few frames under a time budget.
export function* tilePropsSteps(tg, world, tx, ty) {
  shared();
  const [ox, oz] = world.tileOrigin(tx, ty), size = world.tileMetres;
  const inside = (x, z) => x >= ox && x < ox + size && z >= oz && z < oz + size;
  const group = new THREE.Group();
  group.name = 'props';
  // what the walker cannot pass, in world coordinates (tiles.js hands them to player.js with the trunks):
  // circles { x, z, r } and boxes { x, z, ux, uz, hx, hz, box: true } with half extents hx along (ux, uz)
  const obstacles = [];
  group.userData.obstacles = obstacles;
  // The ground: tiles.js registers this tile's terrain mesh (entry.ground) before it builds the props, so the ground
  // query reads it, the neighbour's mesh where a piece reaches over the seam (the first half cell of a tile is its
  // neighbour's last quad), and this tile's grid (meshHeightAt) where that is not in yet. The 10 m mesh, not a LiDAR
  // chunk (tiles.js meshGroundAt): detail.js re-seats every vertex onto a chunk by the dy it adds from 0, so a piece
  // built on a neighbour's chunk already in (that seam again, the trails 4 m over it) was lifted twice when the
  // next chunk round it came in, its decal floating on a slope. The outfitter alone stands on the ground as drawn
  // (Hdrawn: built again whole when it moves, outfitterGroundMoved).
  const tiles = world.tiles && world.tiles.groundAt ? world.tiles : null;
  const entry = tiles && tiles.tiles.get(`${tx},${ty}`);
  let mg = entry && entry.ground ? entry.ground : null, mgTried = !!mg;
  const mesh = () => {
    if (!mgTried) { mgTried = true; const t = entry && entry.result && entry.result.terrain; if (t && t.pos && t.idx) mg = new MeshGround(t, tg.cell, tg.tileSize); }
    return mg;
  };
  const H = tiles ? (x, z) => tiles.meshGroundAt(x, z, tg) : (x, z) => {
    const m = mesh(); if (m) { const y = m.height(x - ox, z - oz); if (y === y) return y; }
    return meshHeightAt(tg, x, z);
  };
  const Hdrawn = tiles ? (x, z) => tiles.groundAt(x, z, tg) : H;
  // the terrain triangle under world (x, z), on whichever installed tile draws it: { mesh, hit } or null
  const locate = (x, z) => {
    const g = tiles ? tiles.locate(x, z) : mesh() && { mesh: mg, ox, oz };
    const hit = g && g.mesh.locate(x - g.ox, z - g.oz);
    return hit ? { mesh: g.mesh, hit } : null;
  };
  if (entry) clearYards(entry, yards, size); // the yards of stores built before this tile came in
  const Hsite = (x, z) => withoutRamps(() => (world.isReady && world.isReady(x, z) ? meshHeightAt(world, x, z) : meshHeightAt(tg, x, z))); // (landingPlan; round ramps: on the ground as it stood)
  const ctx = { tg, world, ox, oz, H, Hsite, locate, obstacles, inside, entry };
  const pieces = [];
  const rng = mulberry32(42 + tx * 1000 + ty);

  const decal = new TrailDecal();
  for (const p of world.portagesAll()) { // (st-l: a story carry is walked like any other: its tread too)
    const [bx0, bz0, bx1, bz1] = p.bbox;
    if (bx1 < ox - 4 || bx0 > ox + size + 4 || bz1 < oz - 4 || bz0 > oz + size + 4) continue;
    buildTrail(ctx, p, decal, pieces);
    yield;
  }
  // round world: the campsites' ways up and latrine trails, faint (CAMP_WAY), each drawn by the tiles its rows fall in
  for (const c of world.campsites) {
    const A = c.access;
    if (!A || A.bbox[2] < ox - 4 || A.bbox[0] > ox + size + 4 || A.bbox[3] < oz - 4 || A.bbox[1] > oz + size + 4) continue;
    if (A.way) campPath(ctx, A.way, decal, CAMP_WAY.way, (c.kx ?? Math.round(c.x)) * 7 + (c.kz ?? Math.round(c.z)));
    if (A.trail) campPath(ctx, A.trail, decal, CAMP_WAY.path, (c.kx ?? Math.round(c.x)) * 13 + (c.kz ?? Math.round(c.z)));
  }
  // the game-loop round: the trailheads' lots and their paths down to the water, in the same decal (trailheadDecal)
  // (round 2: each at its lot where it has one, an outfitter's entry point's own start too: ep-start.js headRecs)
  const heads = headRecs(world, isOutfitter), lots = [];
  for (const ep of heads) { const a = anchorOf(ep); if (inside(a.x, a.z)) { lots.push(trailheadDecal({ ...ctx, H: Hdrawn }, ep, decal)); yield; } }

  for (const ep of world.entryPoints) if (isOutfitter(ep.ep) && inside(ep.x, ep.z)) {
    yield;
    yield* buildOutfitter({ ...ctx, H: Hdrawn }, ep, group);
    yield;
  }
  for (const ep of heads) { const a = anchorOf(ep); if (inside(a.x, a.z)) { yield; buildTrailhead({ ...ctx, H: Hdrawn }, ep, pieces, group); yield; } } // (merged into this tile's props: no draw call of its own)
  // stream E3: the roads, in the same decal (after the stores, so a road stops at the yard it comes to)
  if (world.roads) { yield* roadRows(ctx, decal, lots, tileChains(world, tx, ty)); roadBridges(ctx, pieces); yield; }
  yield* decal.liftSteps(ctx);
  const trail = decal.mesh();
  if (trail) group.add(trail);

  const ledges = [[], []]; // the ledge rocks' matrices, flats and slanted
  for (const c of world.campsites) if (inside(c.x, c.z)) { buildCampsite(ctx, c, pieces, ledges); yield; }

  yield* tileCreeks(ctx, group, pieces, rounded); // the brooks' beds, the beaver dams and lodges (creeks.js)
  yield* tileCabins(ctx, pieces); // round 4 C: the cabins past the edge, in this same mesh (cabins.js)

  const built = propMesh(pieces);
  if (built) group.add(built);
  ledges.forEach((ms, k) => {
    if (!ms.length) return;
    const rocks = new THREE.InstancedMesh(ledgeGeos[k], rockMaterial, ms.length);
    ms.forEach((m, i) => rocks.setMatrixAt(i, m));
    rocks.instanceMatrix.needsUpdate = true;
    rocks.castShadow = true; rocks.receiveShadow = true;
    rocks.computeBoundingSphere();
    rocks.matrixAutoUpdate = false;
    group.add(rocks);
  });
  // (The fallen trunks and stumps the worker placed with the trees hold the walker off by their own drawn geometry,
  // as the rocks do: tile-worker.js collisionOf, tiles.js treesNear.)
  flushStoreNews(); // the stores built here are told of once the tile is in, with its obstacles
  return group;
}

// The ground as a function of tile-local (x, z), for the occlusion bake.
const localGround = (ctx) => (x, z) => ctx.H(x + ctx.ox, z + ctx.oz);

// A frame at world (x, z) facing d (unit xz): local (a, y, b) is a to the right of someone looking along -d
// back at it, y the absolute height, b along d. X, Y, Z are its axes as world vectors (right-handed).
function frame(ctx, x, z, d) {
  const X = V(d.z, 0, -d.x), Y = V(0, 1, 0), Z = V(d.x, 0, d.z), { ox, oz } = ctx;
  return {
    X, Y, Z,
    W: (a, b) => [x + X.x * a + Z.x * b, z + X.z * a + Z.z * b],
    P: (a, y, b) => V(x - ox + X.x * a + Z.x * b, y, z - oz + X.z * a + Z.z * b),
    D: (a, y, b) => V(X.x * a + Z.x * b, y, X.z * a + Z.z * b).normalize(),
    G: (a, b) => { const [wx, wz] = [x + X.x * a + Z.x * b, z + X.z * a + Z.z * b]; return ctx.H(wx, wz); },
    // the ground a site is chosen on (ctx.Hsite, the 10 m mesh: landingPlan), else the drawn one
    S: (a, b) => { const [wx, wz] = [x + X.x * a + Z.x * b, z + X.z * a + Z.z * b]; return (ctx.Hsite || ctx.H)(wx, wz); },
  };
}
// a stone (prop-kit.js chunkStone, about two units across) at tile-local p, scaled (s, s * up, s * deep) and
// turned yaw, granite grey unless tinted
function stone(b, p, s, yaw, rng, { up = 1.6, deep = 1.15, tilt = 0, tint = null, round = false } = {}) {
  const m = new THREE.Matrix4().makeRotationY(yaw).multiply(new THREE.Matrix4().makeRotationZ(tilt)).scale(V(s, s * up * 0.62, s * deep * 0.9)).setPosition(p);
  (round ? boulder : chunkStone)(b, m, rng, tint || tone(0x8e8780, rng, 0.08, 0.02));
}

// --- portage trails ---------------------------------------------------------------------------------------------
// The path as a decal over the drawn ground: rows across it every 1.6 m, five vertices a row from margin to
// margin, each carrying the terrain's splat weights, floor and normal at that point (so the shader paints the
// ground under it exactly and wears the middle down to soil), and where it is across the path, how far it
// has faded (at the ends and at the water), how worn its middle is, and how boggy the ground is (land.js MIRE: the
// shader churns the tread to black mud with water standing in it). Indexed, one mesh a tile.
const ACROSS = [-1, -0.55, 0, 0.55, 1];
const LIFT_STEP = 4000;
// (round 5: a road's row three vertices across, its edges and its middle: graded flat across its core, it needs no more
// to lie on the ground, and every road in the box is tens of thousands of rows a tile in a town)
export const ROAD_ACROSS = [-1, 0, 1];
class TrailDecal {
  constructor() { this.p = []; this.n = []; this.sa = []; this.sb = []; this.fl = []; this.tr = []; this.ix = []; this.rows = 0; this.at = []; this.k = []; }
  // a row: centre (world x, z), unit normal (nx, nz), half width, fade, wear; returns its row index (across: the row's
  // vertices across, as fractions of its half width; two rows are joined only when they have as many)
  row(ctx, x, z, nx, nz, hw, fade, wear, mire = 0, across = ACROSS) {
    const f4 = [0, 0, 0, 0], n3 = [0, 1, 0], p3 = [0, 0, 0];
    this.at.push(this.p.length / 3); this.k.push(across.length);
    for (const t of across) {
      const px = x + nx * t * hw, pz = z + nz * t * hw, lx = px - ctx.ox, lz = pz - ctx.oz;
      const at = ctx.locate(px, pz); // this tile's mesh, or the neighbour's over the seam
      let y;
      if (at) {
        const m = at.mesh;
        y = m.interp(m.t.pos, 3, p3)[1];
        m.interp(m.t.nrm, 3, n3, 1 / 127); this.n.push(n3[0], n3[1], n3[2]);
        m.interp(m.t.splatA, 4, f4, 1 / 255); this.sa.push(...f4);
        m.interp(m.t.splatB, 4, f4, 1 / 255); this.sb.push(...f4);
        m.interp(m.t.floor, 4, f4, 1 / 255); this.fl.push(...f4);
        y += 0.02;
      } else {
        y = ctx.H(px, pz) + 0.03;
        this.n.push(0, 1, 0); this.sa.push(1, 0, 0, 0); this.sb.push(0, 0, 0, 0); this.fl.push(0, 0, 0, 0);
      }
      this.p.push(lx, y, lz);
      this.tr.push(t, mire, fade, wear);
    }
    return this.rows++;
  }
  join(r0, r1) {
    const k = this.k[r0], A = this.at[r0], B = this.at[r1];
    if (this.k[r1] !== k) return;
    for (let i = 0; i < k - 1; i++) { const a = A + i, b = A + i + 1, c = B + i + 1, d = B + i; this.ix.push(a, b, d, b, c, d); }
  }
  // A straight span of the decal cuts under the ground where a terrain crease runs across it (the shore band's
  // bumps fold the mesh every 5 m): every triangle is tested at its edge midpoints and centre, and its corners
  // raised by however far the ground pokes through, twice over.
  lift(ctx) { const it = this.liftSteps(ctx); while (!it.next().done); }
  // (round 5: a step at a time, LIFT_STEP triangles a step: a tile of town streets is tens of thousands)
  *liftSteps(ctx) {
    const P = this.p, I = this.ix, ox = ctx.ox, oz = ctx.oz;
    if (!I.length) return;
    const y = (i) => P[i * 3 + 1];
    for (let pass = 0; pass < 2; pass++) {
      const up = new Float32Array(P.length / 3);
      for (let t = 0; t < I.length; t += 3) {
        if (t && t % (LIFT_STEP * 3) === 0) yield;
        const a = I[t], b = I[t + 1], c = I[t + 2];
        let need = 0;
        for (const [wa, wb, wc] of [[0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5], [1 / 3, 1 / 3, 1 / 3]]) {
          const x = P[a * 3] * wa + P[b * 3] * wb + P[c * 3] * wc, z = P[a * 3 + 2] * wa + P[b * 3 + 2] * wb + P[c * 3 + 2] * wc;
          const g = ctx.H(x + ox, z + oz);
          if (Number.isFinite(g)) need = Math.max(need, g + 0.015 - (y(a) * wa + y(b) * wb + y(c) * wc));
        }
        if (need > 0) for (const v of [a, b, c]) up[v] = Math.max(up[v], need);
      }
      for (let v = 0; v < up.length; v++) P[v * 3 + 1] += up[v];
    }
  }
  mesh() {
    if (!this.ix.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('aSplatA', new THREE.Float32BufferAttribute(this.sa, 4));
    g.setAttribute('aSplatB', new THREE.Float32BufferAttribute(this.sb, 4));
    g.setAttribute('aFloor', new THREE.Float32BufferAttribute(this.fl, 4));
    g.setAttribute('aTrail', new THREE.Float32BufferAttribute(this.tr, 4));
    g.setIndex(this.ix);
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, trailMaterial());
    m.receiveShadow = true; m.castShadow = false; m.matrixAutoUpdate = false; m.name = 'trail';
    m.renderOrder = -1; // under the other see-through things (the water)
    return m;
  }
}
// The polyline with its corners rounded off (a fillet up to 2 m along each leg), so the path bends instead
// of kinking and its rows never fold over on the inside of a turn (the vegetation's exclusion follows the same line).
export function rounded(pts) {
  if (pts.length < 3) return pts;
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], [cx, cz] = pts[i + 1];
    const l1 = Math.hypot(bx - ax, bz - az), l2 = Math.hypot(cx - bx, cz - bz), r = Math.min(2, l1 / 3, l2 / 3);
    const p0 = [bx + ((ax - bx) / l1) * r, bz + ((az - bz) / l1) * r], p2 = [bx + ((cx - bx) / l2) * r, bz + ((cz - bz) / l2) * r];
    for (let k = 0; k <= 4; k++) { const t = k / 4, u = 1 - t; out.push([u * u * p0[0] + 2 * u * t * bx + t * t * p2[0], u * u * p0[1] + 2 * u * t * bz + t * t * p2[1]]); }
  }
  out.push(pts[pts.length - 1]);
  return out;
}
const n1 = (x, seed) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash2(i, seed, 7) * (1 - u) + hash2(i + 1, seed, 7) * u; };
// A campsite's faint way (round world): the decal's rows along pts (from the fire ring out), half width o.hw meandering a
// little, worn o.wear, fading in over the site's first few metres and out at the far end (the water, or the latrine box).
// A row belongs to the tile holding its segment's first point, as the portages' do.
function campPath(ctx, raw, decal, o, seed) {
  const { tg, inside } = ctx;
  const pts = resample(rounded(raw), 1.6), m = pts.length, cum = [0];
  for (let i = 1; i < m; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = cum[m - 1], want = new Uint8Array(m), rowOf = new Int32Array(m).fill(-1);
  for (let i = 0; i < m - 1; i++) if (inside(pts[i][0], pts[i][1])) { want[i] = 1; want[i + 1] = 1; }
  for (let i = 0; i < m; i++) {
    if (!want[i]) continue;
    const [x, z] = pts[i], [xa, za] = pts[Math.max(0, i - 1)], [xb, zb] = pts[Math.min(m - 1, i + 1)];
    let dx = xb - xa, dz = zb - za; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
    const nx = -dz, nz = dx, s = cum[i];
    const meander = (n1(s / 6, seed) - 0.5) * 0.3, hw = o.hw * (1 + 0.3 * (n1(s / 5 + 40, seed) - 0.5));
    const fade = Math.min(sm(2, 7, s), sm(0, 2.5, total - s)) * sm(-0.2, 1.2, tg.shoreAt(x, z));
    const wear = o.wear * (0.8 + 0.4 * n1(s / 9 + 90, seed));
    rowOf[i] = decal.row(ctx, x + nx * meander, z + nz * meander, nx, nz, hw, fade, wear, 0);
    if (i > 0 && rowOf[i - 1] >= 0 && want[i - 1] && inside(pts[i - 1][0], pts[i - 1][1])) decal.join(rowOf[i - 1], rowOf[i]);
  }
}
// Stream E3: a road as rows of the trail decal (roads.js world.roads), one every ROAD_ROW m, as wide as the road and its
// shoulder; the shader (prop-kit.js trailMaterial) reads the kind from the row's mire channel, negative (-1 gravel,
// -2 blacktop, -3 a two-track) and the centre line from its wear. Faded where it meets the water (a ford: the bed stays
// the bed), in at a lot's own gravel and out at a cut end into the trees; never across a store's yard or a lot (the
// tile's own: lots). A row belongs to the tile holding its segment's first point, as the portages' do.
export const ROAD_ROW = 3.5; // (round 5: 3.5 m, not 2.5: every road in the box)
function roadSamples(r) {
  const p = r.p, out = [];
  let s = r.s0 || 0; // (round 5: a tile's piece of a road begins s0 m along it)
  for (let i = 0; i + 1 < r.n; i++) {
    const x0 = p[i * 4], z0 = p[i * 4 + 1], x1 = p[i * 4 + 4], z1 = p[i * 4 + 5], L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / ROAD_ROW));
    const wet = p[i * 4 + 3] < 0 || p[i * 4 + 7] < 0;
    for (let k = 0; k < n; k++) out.push({ x: x0 + ((x1 - x0) * k) / n, z: z0 + ((z1 - z0) * k) / n, s: s + (L * k) / n, wet });
    s += L;
  }
  out.push({ x: p[(r.n - 1) * 4], z: p[(r.n - 1) * 4 + 1], s, wet: p[(r.n - 1) * 4 + 3] < 0 });
  return out;
}
function* roadRows(ctx, decal, lots, chains) {
  const { ox, oz, inside, tg } = ctx, size = ctx.world.tileMetres;
  let rows = 0;
  for (const r of chains) {
    const b = r.bbox;
    if (b[2] < ox - 8 || b[0] > ox + size + 8 || b[3] < oz - 8 || b[1] > oz + size + 8) continue;
    if (rows > 600) { rows = 0; yield; } // (round 5: a tile of town streets is thousands of rows: a few hundred a step)
    const pts = r.rows || (r.rows = roadSamples(r)), m = pts.length, total = r.total != null ? r.total : pts[m - 1].s;
    rows += m;
    const want = new Uint8Array(m), rowOf = new Int32Array(m).fill(-1);
    for (let i = 0; i < m - 1; i++) if (inside(pts[i].x, pts[i].z)) { want[i] = 1; want[i + 1] = 1; }
    for (let i = 0; i < m; i++) {
      if (!want[i]) continue;
      const P = pts[i];
      if (yardBlocked(P.x, P.z, 0.5) || lots.some((L) => L && Math.hypot(P.x - L.x, P.z - L.z) < LOT_R - 1)) continue;
      const A = pts[Math.max(0, i - 1)], B = pts[Math.min(m - 1, i + 1)];
      let dx = B.x - A.x, dz = B.z - A.z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      const sd = tg.shoreAt(P.x, P.z);
      const fade = Math.min(r.fadeA ? sm(0, r.fadeA, P.s) : 1, r.fadeB ? sm(0, r.fadeB, total - P.s) : 1) * sm(-0.3, 1.2, sd) * (P.wet ? 0 : 1);
      rowOf[i] = decal.row(ctx, P.x, P.z, -dz, dx, r.hw * 1.12, fade, r.line ? 1 : 0.85 + 0.1 * hash2(Math.round(P.x), Math.round(P.z), 9), -r.k, ROAD_ACROSS);
      if (i > 0 && rowOf[i - 1] >= 0 && want[i - 1] && inside(pts[i - 1].x, pts[i - 1].z)) decal.join(rowOf[i - 1], rowOf[i]);
    }
  }
}
// Stream E3: a bridge where a road crosses water (roads.js bridges): a timber deck from bank to bank, a little onto
// each, with a guard timber along each side on blocks; into the tile's merged props (no draw call). The bank it starts
// on decides the tile.
function roadBridges(ctx, pieces) {
  const { world, inside, ox, oz } = ctx;
  const b = new PropBuilder(), rng = mulberry32(5519 + Math.round(ox) * 3 + Math.round(oz));
  for (const B of world.roads.bridges) {
    if (!inside(B.ax, B.az)) continue;
    const dx = B.bx - B.ax, dz = B.bz - B.az, dh = B.bh - B.ah, L = Math.hypot(dx, dz);
    if (!(L > 0.5)) continue;
    const Z = V(dx, dh, dz).normalize(), X = V(dz / L, 0, -dx / L), Y = Z.clone().cross(X).normalize().negate();
    if (Y.y < 0) Y.negate();
    const half = Math.hypot(L, dh) / 2 + 2, top = (B.ah + B.bh) / 2 + DECK;
    const o = V((B.ax + B.bx) / 2 - ox, top - 0.16, (B.az + B.bz) / 2 - oz), w = B.hw + 0.25;
    const deck = tone(0x6f665a, rng, 0.06), guard = tone(0x5d5246, rng, 0.06);
    b.box(o, X, Y, Z, w, 0.16, half, TILE.WOOD, deck, { grain: 'x' });
    b.box(o.clone().addScaledVector(Y, -0.42), X, Y, Z, w - 0.5, 0.26, half - 1.2, TILE.WOOD, tone(0x4a4038, rng, 0.05), { grain: 'z' }); // the stringers under it
    for (const sd of [-1, 1]) {
      const g0 = o.clone().addScaledVector(X, sd * (w - 0.12));
      for (let k = -1; k <= 1; k += 0.5) b.box(g0.clone().addScaledVector(Z, k * (half - 0.6)).addScaledVector(Y, 0.24), X, Y, Z, 0.12, 0.1, 0.14, TILE.WOOD, guard, { grain: 'y' });
      b.box(g0.clone().addScaledVector(Y, 0.42), X, Y, Z, 0.13, 0.1, half - 0.3, TILE.WOOD, guard, { grain: 'z' });
    }
  }
  if (b.count) pieces.push(b.build());
}
function buildTrail(ctx, p, decal, pieces) {
  const { tg, inside, ox, oz } = ctx;
  const pts = p.trailPts || (p.trailPts = resample(rounded(p.pts), 1.6));
  const m = pts.length, cum = [0];
  for (let i = 1; i < m; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = cum[m - 1], seed = Math.floor(hash2(Math.round(p.pts[0][0]), Math.round(p.pts[0][1]), 3) * 100000);
  const prng = mulberry32(seed + 17);
  // which rows this tile draws: a segment belongs to the tile holding its first point
  const want = new Uint8Array(m);
  for (let i = 0; i < m - 1; i++) if (inside(pts[i][0], pts[i][1])) { want[i] = 1; want[i + 1] = 1; }
  const rowOf = new Int32Array(m).fill(-1);
  const bits = new PropBuilder();
  const read = gridReader(tg);
  for (let i = 0; i < m; i++) {
    if (!want[i]) continue;
    const [x, z] = pts[i], [xa, za] = pts[Math.max(0, i - 1)], [xb, zb] = pts[Math.min(m - 1, i + 1)];
    let dx = xb - xa, dz = zb - za; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
    const nx = -dz, nz = dx, s = cum[i];
    const meander = (n1(s / 7, seed) - 0.5) * 0.4, hw = 0.95 + 0.35 * (n1(s / 5 + 40, seed) - 0.5);
    const cx = x + nx * meander, cz = z + nz * meander, sd = tg.shoreAt(x, z);
    const fade = Math.min(sm(0, 3, s), sm(0, 3, total - s)) * sm(-0.2, 1.2, sd);
    const wear = 0.55 + 0.45 * Math.min(sm(0, 6, s), sm(0, 6, total - s)) * (0.8 + 0.2 * n1(s / 11 + 90, seed));
    const mire = trailMireAt(read, pts, i);
    rowOf[i] = decal.row(ctx, cx, cz, nx, nz, hw, fade, wear, mire);
    if (i > 0 && rowOf[i - 1] >= 0 && want[i - 1] && inside(pts[i - 1][0], pts[i - 1][1])) decal.join(rowOf[i - 1], rowOf[i]);
    // across the softest ground the trail is laid with puncheon: split logs across two stringers (player.js walks it)
    if (mire >= BOARDWALK && inside(x, z) && sd > 0.5 && i < m - 1) { puncheon(ctx, bits, x, z, dx, dz, nx, nz, seed + i * 7919); continue; }
    // roots and stones across the tread, sparse, never at the landings (nor in the muck of a wet stretch)
    if (!inside(x, z) || s < 3 || total - s < 3 || sd < 2 || mire > 0.45) continue;
    const r = prng();
    if (r < 0.045) {
      // a root crossing the path at a slant, half in the ground
      const ang = (prng() < 0.5 ? 1 : -1) * (0.5 + prng() * 0.6), ca = Math.cos(ang), sa = Math.sin(ang);
      const ux = dx * sa + nx * ca, uz = dz * sa + nz * ca, len = 1.3 + prng() * 0.9, rr = 0.025 + prng() * 0.02;
      const line = [];
      for (let k = 0; k <= 4; k++) {
        const t = k / 4 - 0.5, wob = (prng() - 0.5) * 0.08, px = cx + ux * t * len + dx * wob, pz = cz + uz * t * len + dz * wob;
        line.push(V(px - ox, ctx.H(px, pz) + rr * (0.25 + 0.2 * Math.sin(k * 1.7)) - 0.004, pz - oz));
      }
      bits.tube(line, (t) => rr * (1.15 - 0.4 * Math.abs(t - 0.5)), 5, TILE.BARK, tone(0x5b4a3b, prng, 0.08));
    } else if (r < 0.11) {
      const off = (prng() - 0.5) * 1.2, px = cx + nx * off, pz = cz + nz * off, s0 = 0.04 + prng() * 0.05;
      stone(bits, V(px - ox, ctx.H(px, pz) - s0 * 0.35, pz - oz), s0, prng() * 6.28, prng, { up: 1.3 });
    }
  }
  if (bits.count) { const g = bits.build(); occlude(g, [], { ground: localGround(ctx), rays: 6, reach: 0.3, floor: 0.5, bury: 0.05 }); pieces.push(g); }
  // a sign at each landing: a short post with a routed board, beside the path, facing the water
  for (const end of [0, 1]) {
    const e = end ? p.pts[p.pts.length - 1] : p.pts[0];
    if (!inside(e[0], e[1])) continue;
    pieces.push(portageSign(ctx, pts, end, seed + end, p));
  }
}
// Puncheon over a bog: a row's 1.6 m of split logs laid across the way on two squared stringers, grey and weathered,
// greener and darker where they lie wettest, one now and then sunk at an end or gone. Their tops stand PUNCHEON_TOP
// over the ground (player.js stands the walker on them).
export const PUNCHEON_TOP = 0.08;
function puncheon(ctx, b, x, z, dx, dz, nx, nz, seed) {
  const rng = mulberry32(seed), { ox, oz } = ctx, Y = V(0, 1, 0);
  const along = V(dx, 0, dz), across = V(nx, 0, nz);
  const g0 = ctx.H(x, z), top = (px, pz) => Math.max(g0, ctx.H(px, pz)) + PUNCHEON_TOP;
  // the stringers, a little sunk
  for (const sg of [-1, 1]) {
    const sx = x + nx * sg * 0.42 + dx * 0.8, sz = z + nz * sg * 0.42 + dz * 0.8;
    b.box(V(sx - ox, top(sx, sz) - 0.1, sz - oz), along, Y, across, 0.84, 0.05, 0.06, TILE.WOOD, tone(0x5f584c, rng, 0.08), { grain: 'x' });
  }
  for (let k = 0; k < 4; k++) {
    if (rng() < 0.05) continue; // one gone
    const t = 0.2 + k * 0.4 + (rng() - 0.5) * 0.06, px = x + dx * t, pz = z + dz * t;
    const yaw = (rng() - 0.5) * 0.12, cy = Math.cos(yaw), sy = Math.sin(yaw);
    const X = V(nx * cy + dx * sy, 0, nz * cy + dz * sy), Z = V(nx * sy - dx * cy, 0, nz * sy - dz * cy); // (X, Y, Z right-handed)
    const half = 0.55 + rng() * 0.12, sunk = rng() < 0.12 ? 0.03 + rng() * 0.04 : 0;
    const wet = rng(), col = tone(wet < 0.3 ? 0x5e6650 : wet < 0.7 ? 0x7d766a : 0x8d8678, rng, 0.08);
    const y = Math.max(top(px + nx * half, pz + nz * half), top(px - nx * half, pz - nz * half)) - 0.035 - sunk;
    b.box(V(px - ox, y, pz - oz), X, Y, Z, half, 0.035, 0.1 + rng() * 0.03, TILE.WOOD, col, { grain: 'x' });
  }
}
// d1 names: the words on the plate under a landing's board: the water the trail goes to and its length, "CONFUSION L." over
// "45 RODS" (the Forest Service's rods where names.js has them: p.rods). Few words, the way an old routed sign has them.
export function signWords(world, p, end) {
  const far = p && p.launch && p.launch[end ? 0 : 1], nm = far && far.road ? 'TO THE ROAD' : far && world && world.lakeName ? world.lakeName(far.lake) : null; // (round 2: a portage-first start's road end)
  const short = (n) => String(n).toUpperCase().replace(/[–—]/g, '-').replace(/\s+LAKE$/, ' L.').replace(/\s+RIVER$/, ' R.').replace(/\s+CREEK$/, ' CR.').replace(/[^A-Z0-9.' -]/g, '').replace(/\s+/g, ' ').trim();
  const lines = [];
  if (nm) lines.push(short(nm));
  const rods = p && (p.posted || p.rods); // (round 2: the Forest Service's posted rods where the entry point table has them)
  if (rods > 0) lines.push(`${rods} ${rods === 1 ? 'ROD' : 'RODS'}`);
  return lines;
}
function portageSign(ctx, pts, end, seed, p = null) {
  const m = pts.length, idx = (k) => (end ? m - 1 - k : k), rng = mulberry32(seed);
  // up the path from the landing until the ground is dry and firm, at most ten rows
  let k = 0;
  while (k < Math.min(10, m - 2) && ctx.tg.shoreAt(pts[idx(k)][0], pts[idx(k)][1]) < 2.2) k++;
  const [x, z] = pts[idx(k)], [xn, zn] = pts[idx(k + 1)];
  let fx = x - xn, fz = z - zn; const L = Math.hypot(fx, fz) || 1; fx /= L; fz /= L; // facing out along the path, to the water
  // (round 4: never on a road, where a trail starts at a road's end or a lot: the other side, else further off the path)
  let side = rng() < 0.5 ? 1 : -1, off = 1.15, gapBest = -Infinity, pick = null;
  for (const [sd, o] of [[side, 1.15], [-side, 1.15], [side, 2.6], [-side, 2.6], [side, 4], [-side, 4], [side, 6], [-side, 6], [side, 8], [-side, 8], [side, 10], [-side, 10], [side, 12], [-side, 12]]) { // (round 5: out to 12 m: the Moose Lake Boat Access's trail runs down its road, both sides of it road within 8 m)
    if (!onRoad(ctx.world, x + fz * sd * o, z - fx * sd * o, 0.4)) { pick = [sd, o]; break; }
    const gp = roadGap(ctx.world, x + fz * sd * o, z - fx * sd * o); if (gp > gapBest) { gapBest = gp; pick = [sd, o]; } // (none clear: the one furthest off)
  }
  if (pick) { side = pick[0]; off = pick[1]; }
  const px = x + fz * side * off, pz = z - fx * side * off;
  const F = frame(ctx, px, pz, { x: fx, z: fz }), g = F.G(0, 0), b = new PropBuilder();
  ctx.obstacles.push({ x: px, z: pz, r: 0.15, low: true }); // (low: a canoe carried overhead rides over the post, player.js)
  const post = tone(0x7f6851, rng, 0.06), top = g + 1.12, ref = F.P(0, g + 0.5, 0);
  b.box(F.P(0, (g - 0.35 + top) / 2, 0), F.X, F.Y, F.Z, 0.045, (top - g + 0.35) / 2, 0.045, TILE.WOOD, post, { grain: 'y', skip: ['+y'] });
  b.face([F.P(-0.045, top, -0.045), F.P(0.045, top, -0.045), F.P(0, top + 0.05, 0)], TILE.WOOD, post, { ref });
  b.face([F.P(0.045, top, -0.045), F.P(0.045, top, 0.045), F.P(0, top + 0.05, 0)], TILE.WOOD, post, { ref });
  b.face([F.P(0.045, top, 0.045), F.P(-0.045, top, 0.045), F.P(0, top + 0.05, 0)], TILE.WOOD, post, { ref });
  b.face([F.P(-0.045, top, 0.045), F.P(-0.045, top, -0.045), F.P(0, top + 0.05, 0)], TILE.WOOD, post, { ref });
  // the board on the post's face, a little proud of it, its face routed
  const by = top - 0.16, bb = 0.045 + 0.017, board = tone(0x75573d, rng, 0.04);
  b.box(F.P(0, by, bb), F.X, F.Y, F.Z, 0.29, 0.105, 0.017, TILE.WOOD, board, { grain: 'x', skip: ['+z'] });
  b.face([F.P(-0.29, by + 0.105, bb + 0.017), F.P(0.29, by + 0.105, bb + 0.017), F.P(0.29, by - 0.105, bb + 0.017), F.P(-0.29, by - 0.105, bb + 0.017)], TILE.SIGN, C(0xffffff),
    { ref: F.P(0, by, 0), uvs: SIGN_HEAD_UV });
  // d1 names: the plate under the board, its face bare board (the cell's blank letter) and a quad per routed letter
  const lines = signWords(ctx.world, p, end);
  if (lines.length) {
    const LH = 0.058, GAP = 0.012, longest = Math.max(...lines.map((l) => l.length));
    const gw = Math.max(0.02, Math.min(LH * SIGN_GLYPH_ASPECT, 0.5 / longest)), gh = Math.min(LH, gw / SIGN_GLYPH_ASPECT * 1.12);
    const hw = Math.max(0.12, (longest * gw) / 2 + 0.025), hh = (lines.length * gh + (lines.length - 1) * GAP) / 2 + 0.02;
    const py = by - 0.105 - 0.018 - hh, pz = 0.045 + 0.012, face = pz + 0.012;
    b.box(F.P(0, py, pz), F.X, F.Y, F.Z, hw, hh, 0.012, TILE.WOOD, board, { grain: 'x', skip: ['+z'] });
    const blank = signGlyphUv(' '), q = (u0, v0, u1, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
    b.face([F.P(-hw, py + hh, face), F.P(hw, py + hh, face), F.P(hw, py - hh, face), F.P(-hw, py - hh, face)], TILE.SIGN, C(0xffffff), { ref: F.P(0, py, 0), uvs: q(...blank) });
    // (the narrow letters take less room: the middle of their cell, so "NORTH L." reads as one word and a stop)
    const fw = (ch) => (ch === '.' || ch === "'" ? 0.42 : ch === ' ' ? 0.55 : ch === 'I' || ch === '1' ? 0.62 : 1);
    lines.forEach((line, li) => {
      const top = py + hh - 0.02 - li * (gh + GAP), z = face + 0.0015;
      let a = -[...line].reduce((t, ch) => t + fw(ch) * gw, 0) / 2;
      for (const ch of line) {
        const f = fw(ch), wd = f * gw;
        if (ch !== ' ') {
          const [u0, v0, u1, v1] = signGlyphUv(ch), du = ((u1 - u0) * (1 - f)) / 2;
          b.face([F.P(a, top, z), F.P(a + wd, top, z), F.P(a + wd, top - gh, z), F.P(a, top - gh, z)], TILE.SIGN, C(0xffffff), { ref: F.P(0, py, 0), uvs: q(u0 + du, v0, u1 - du, v1) });
        }
        a += wd;
      }
    });
  }
  const geo = b.build();
  occlude(geo, [obb(F.P(0, (g + top) / 2, 0), F.X, F.Y, F.Z, 0.045, (top - g) / 2, 0.045)], { ground: localGround(ctx), rays: 8, reach: 0.6 });
  return geo;
}

// --- outfitters ------------------------------------------------------------------------------------------------
const signCache = new Map();
function signMaterial(name) {
  let m = signCache.get(name);
  if (m) return m;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 224;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 16;
  whenLettered(() => { drawName(c, name); tex.needsUpdate = true; });
  m = makeToonMaterial({ vertexColors: false, map: tex, side: THREE.DoubleSide });
  signCache.set(name, m);
  return m;
}

// the store's painted signs inside: cream letters on green boards, all on one sheet and in one mesh (signsGeometry)
function innerSignMaterial(world) {
  let m = signCache.get('inner');
  if (m) return m;
  const c = document.createElement('canvas'); c.width = INNER.w; c.height = INNER.h;
  const rows = innerRows(SIGNS), tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 16;
  whenLettered(() => { drawInner(c, rows); drawCountry(c.getContext('2d'), 0, INNER.map[0], INNER.w, INNER.map[1], world); tex.needsUpdate = true; });
  m = makeToonMaterial({ vertexColors: false, map: tex, side: THREE.DoubleSide });
  m.userData.rows = rows;
  signCache.set('inner', m);
  return m;
}
// flat arrays in the store's frame -> a mesh's geometry in the tile's (origin O, axes X and Z)
function setInFrame({ position: P, normal: N, uv }, O, X, Z) {
  const p = new Float32Array(P.length), n = new Float32Array(P.length);
  for (let i = 0; i < P.length; i += 3) {
    p[i] = O.x + X.x * P[i] + Z.x * P[i + 2]; p[i + 1] = O.y + P[i + 1]; p[i + 2] = O.z + X.z * P[i] + Z.z * P[i + 2];
    n[i] = X.x * N[i] + Z.x * N[i + 2]; n[i + 1] = N[i + 1]; n[i + 2] = X.z * N[i] + Z.z * N[i + 2];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(uv), 2));
  g.computeBoundingSphere();
  return g;
}
// a flat picture facing N: its corners left top, right top, right foot, left foot, and [u0, u1, v0, v1]
function picture(out, [a, b, c, d], [u0, u1, v0, v1]) {
  const N = c.clone().sub(d).cross(a.clone().sub(d)).normalize();
  for (const [q, u, v] of [[d, u0, v0], [c, u1, v0], [b, u1, v1], [d, u0, v0], [b, u1, v1], [a, u0, v1]]) { out.position.push(q.x, q.y, q.z); out.normal.push(N.x, N.y, N.z); out.uv.push(u, v); }
}
const flat = () => ({ position: [], normal: [], uv: [] });
function signsGeometry(O, X, Z, world) {
  const rows = innerSignMaterial(world).userData.rows, out = flat(), M = COUNTRY, mz = -ST.iD + 0.02;
  for (const S of SIGNS) {
    const [na, nb] = S.n, at = V(S.a + na * 0.002, S.y, S.b + nb * 0.002), r = V(nb, 0, -na).multiplyScalar(S.w / 2), h = S.h / 2; // r: the reader's right
    const P = (s, y) => at.clone().addScaledVector(r, s).setY(S.y + y * h);
    picture(out, [P(-1, 1), P(1, 1), P(1, -1), P(-1, -1)], rows.get(S.text).uv);
  }
  picture(out, [V(M.a0, M.y1, mz), V(M.a1, M.y1, mz), V(M.a1, M.y0, mz), V(M.a0, M.y0, mz)], [0, 1, 1 - (INNER.map[0] + INNER.map[1]) / INNER.h, 1 - INNER.map[0] / INNER.h]);
  return setInFrame(out, O, X, Z);
}
// what burns after dark (lodge.js glowGeometry): its own light, in the signs' program
let glowMat = null;
function glowMaterial() {
  if (glowMat) return glowMat;
  const c = document.createElement('canvas'); c.width = c.height = 4; const x = c.getContext('2d'); x.fillStyle = '#ffffff'; x.fillRect(0, 0, 4, 4);
  glowMat = makeToonMaterial({ vertexColors: false, map: new THREE.CanvasTexture(c), side: THREE.DoubleSide });
  glowMat.color.set(0x000000); glowMat.emissive.set(0xffa03c); glowMat.emissiveIntensity = 0.7;
  return glowMat;
}

// --- the outfitters' landings --------------------------------------------------------------------------------------
// The heights a landing is built to, over the water's own level where it stands (never fixed heights or offsets: a new
// bake moves the levels). The dock's deck stands DOCK.deck over the highest water under it and runs DOCK.len out, or on
// over the shallows to DOCK.maxLen until its end stands in DOCK.wade of water (no further than the middle of a creek,
// and no shorter than DOCK.minLen); the store's floor stands at least
// STORE_CLEAR over the highest water near it, and no part of its footprint on ground within STORE_DRY of that water.
const DOCK = { deck: 0.55, minLen: 5, len: 10.5, maxLen: 18, wade: 0.5, rise: 0.17, run: 0.32, treads: 6 };
const STORE_CLEAR = 0.9, STORE_DRY = 0.2;
// Per entry point corrections (src/landings.json, by entry point number): `from` [x, z], where the walk to the shore
// starts instead of the put-in (when the nearest shore to it is the wrong one); `dockLen`, the dock's length; `store`
// [ao, b0], the store's site in the landing's frame (across, back: storeSite's), where the search's own will not do. Each
// row says why.
const LANDINGS = Object.fromEntries(Object.entries(LANDINGS_DATA.landings || {}).map(([k, v]) => [Number(k), SMALL ? { ...v, from: v.from && v.from.map(sx), store: null } : v])); // (the small map's yards lie differently: the search's own site there)

// A dock out from the landing and, up the yard from it, the outfitter's store (buildStore) with its door to the
// lake and the outfitter's name over it, a canoe rack beside it. The frame: from the landing up onto dry ground and
// back to the edge, d out to the water.
// The whole outfitter (its dock, store, rack and their obstacles) is one rigid group of its own, `outfitter <ep>`
// (userData.rigid: detail.js's re-seat leaves it alone, so no vertex of a wall or a deck is moved on its own), built
// from one plan on the ground as it is drawn when it is built. When that ground changes under it (a LiDAR chunk in or
// out: outfitterGroundMoved), the whole of it is planned and built again on the new ground and swapped in, its
// obstacles with it (stepOutfitters), so what is drawn and what the walker meets always come from the same plan.
const outfitters = new Map(); // ep -> { ep, rec, ctx, sub, obs, rect, sig, stale, entry }
function* buildOutfitter(ctx, ep, parent) {
  const o = yield* outfitterSteps(ctx, ep);
  parent.add(o.sub);
  for (const ob of o.obs) ctx.obstacles.push(ob);
  const old = outfitters.get(ep.ep);
  if (old && old.sub !== o.sub && old.sub.parent) { old.sub.parent.remove(old.sub); disposeSub(old.sub); }
  outfitters.set(ep.ep, { ep: ep.ep, rec: ep, ctx, sub: o.sub, obs: o.obs, rect: o.rect, sig: o.sig, stale: false, entry: ctx.entry });
}
function* outfitterSteps(ctx, ep) {
  const sub = new THREE.Group();
  sub.name = `outfitter ${ep.ep}`; sub.userData.rigid = true;
  const obs = [], c = { ...ctx, obstacles: obs }, rng = mulberry32(7001 + ep.ep * 31), pieces = [];
  const plan = landingPlan(c, ep, siteKept.get(ep.ep) || null);
  if (!siteKept.has(ep.ep)) siteKept.set(ep.ep, { ao: plan.site.ao, b0: plan.site.b0, fallback: plan.site.fallback, turn: plan.site.turn });
  const dock = buildDock(c, plan.F, plan.dock, rng);
  pieces.push(dock.geo);
  yield;
  yield* buildStore(c, plan.F, rng, ep, sub, pieces, dock, plan.site);
  // the game-loop round: the kind of place it is, on a board at the foot of the dock, read from the water
  { const kg = kindSign(c, plan, dock, ep, rng); if (kg) pieces.push(kg); }
  // round ramps 2: rock steps up the bank from the dock where the way to the door stays steep (world.js ep.steps): flat
  // slabs across the way on the drawn ground, to look at (the yard is walked graded)
  if (ep.steps) {
    const sb = new PropBuilder(), srng = mulberry32(9101 + ep.ep * 7);
    for (const [x, z, a] of ep.steps) { const s = 0.5 + srng() * 0.15; stone(sb, V(x - c.ox, c.H(x, z) - 0.04, z - c.oz), s, -a + (srng() - 0.5) * 0.25, srng, { up: 0.42, deep: 1.5 }); }
    pieces.push(sb.build());
  }
  const m = propMesh(pieces);
  if (m) { m.name = `outfitter ${ep.ep} dock and rack`; sub.add(m); }
  // what it covers (for the ground's changes) and the ground it was built on (to tell a change that matters)
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const o of obs) { const r = o.box ? Math.hypot(o.hx, o.hz) : o.r; x0 = Math.min(x0, o.x - r); z0 = Math.min(z0, o.z - r); x1 = Math.max(x1, o.x + r); z1 = Math.max(z1, o.z + r); }
  const rect = [x0 - 6, z0 - 6, x1 + 6, z1 + 6];
  return { sub, obs, rect, sig: groundSig(ctx, rect), plan };
}
// The same at once, for scripts/landing-check.mjs (which builds every outfitter in node and holds its obstacles to its
// meshes): { sub, obs, rect, plan, layout }.
export function buildOutfitterNow(ctx, ep) {
  const it = outfitterSteps(ctx, ep);
  let r = it.next();
  while (!r.done) r = it.next();
  return { ...r.value, layout: stores.get(ep.ep) || null };
}
// the drawn ground over an outfitter's rect, on a 2 m lattice: what it was built on
function groundSig(ctx, [x0, z0, x1, z1]) {
  const out = [];
  for (let z = z0; z <= z1; z += 2) for (let x = x0; x <= x1; x += 2) out.push(ctx.H(x, z));
  return Float32Array.from(out);
}
// The outfitters built whose rect reaches within r of world (x, z), for the obstacle queries (tiles.js treesNear, camera.js):
// a store can stand 150 m and more from its entry point, so in the next tile, past the reach those queries look into
// the tiles round them for. Each { ep, tx, ty, obs }.
export function outfittersNear(x, z, r) {
  const out = [];
  for (const o of outfitters.values()) {
    if (x + r < o.rect[0] || x - r > o.rect[2] || z + r < o.rect[1] || z - r > o.rect[3] || !alive(o)) continue;
    out.push({ ep: o.ep, tx: o.entry.tx, ty: o.entry.ty, obs: o.obs });
  }
  return out;
}
// an outfitter's tile still in (an evicted tile's entry leaves the manager's map)
function alive(o) {
  const e = o.entry, T = o.ctx.world.tiles;
  return !!(e && e.state === 'ready' && (!T || !T.tiles || T.tiles.get(T.key(e.tx, e.ty)) === e));
}
function disposeSub(sub) { sub.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); }
// The ground changed in world rect [x0, z0, x1, z1] (detail.js, a chunk in or out): the outfitters there are built
// again on it (stepOutfitters), those whose drawn ground moved by more than 3 cm.
export function outfitterGroundMoved(rect) {
  for (const o of outfitters.values()) if (!(rect[2] < o.rect[0] || rect[0] > o.rect[2] || rect[3] < o.rect[1] || rect[1] > o.rect[3])) o.stale = true;
}
let outfitterJob = null;
export function outfittersPending() { let n = outfitterJob ? 1 : 0; for (const o of outfitters.values()) if (o.stale) n++; return n; }
// Rebuild the stale outfitters a step at a time, under budget ms a frame (tiles.js update). The new build is swapped in
// whole, in one frame: the old group and its obstacles out of the tile's lists, the new ones in.
export function stepOutfitters(budget = 3) {
  const t0 = performance.now();
  while (performance.now() - t0 < budget) {
    if (!outfitterJob) {
      let next = null;
      for (const o of outfitters.values()) {
        if (!o.stale) continue;
        if (!alive(o)) { outfitters.delete(o.ep); continue; } // its tile went
        next = o; break;
      }
      if (!next) return;
      next.stale = false;
      const sig = groundSig(next.ctx, next.rect);
      let moved = 0;
      for (let i = 0; i < sig.length; i++) moved = Math.max(moved, Math.abs(sig[i] - next.sig[i]));
      if (!(moved > 0.03)) continue;
      outfitterJob = { o: next, it: outfitterSteps(next.ctx, next.rec) };
    }
    const { o, it } = outfitterJob, r = it.next();
    if (!r.done) continue;
    outfitterJob = null;
    if (outfitters.get(o.ep) !== o || !o.sub.parent || !alive(o)) { disposeSub(r.value.sub); continue; }
    const parent = o.sub.parent, list = o.ctx.obstacles, gone = new Set(o.obs);
    for (let i = list.length - 1; i >= 0; i--) if (gone.has(list[i])) list.splice(i, 1);
    for (const ob of r.value.obs) list.push(ob);
    parent.remove(o.sub); parent.add(r.value.sub);
    r.value.sub.updateMatrixWorld(true);
    disposeSub(o.sub);
    Object.assign(o, { sub: r.value.sub, obs: r.value.obs, rect: r.value.rect, sig: r.value.sig });
    if (o.entry) o.entry.obsBox = null;
    flushStoreNews();
  }
}

// Where entry point ep's landing goes, from the data alone (no geometry): the anchor on the shore (x, z) and d out to
// the water, the frame F, the water's level there, the dock's plan (dockPlan) and the store's site (storeSite).
// ctx: { tg, H, world } (H the drawn ground); scripts/landing-check.mjs reads the same plan.
// Everything is read off the release's own ground, shore distance and water level, so it holds when a new bake moves the
// lakes' levels or their shores (data-v4's LiDAR: levels up 0.2 m on the median, 0.8 m at p95). The walk to the shore
// steps by the shore distance itself (most of the way at once from a put-in far out: Clearwater's is 180 m out), and an
// entry point whose nearest shore is the wrong one starts from its row in LANDINGS instead.
export function landingPlan(ctx, ep, keep = null) {
  const tg = ctx.tg, fix = (!ep.noFix && LANDINGS[ep.ep]) || null; // (round 2: an outfitter's entry point's own start is not its store's row)
  let x = fix && fix.from ? fix.from[0] : ep.x, z = fix && fix.from ? fix.from[1] : ep.z, d = tg.deeperDir(x, z);
  const stepTo = (sd) => Math.min(25, Math.max(0.5, Math.abs(sd - 1.1) * 0.6));
  for (let i = 0; i < 400; i++) {
    const sd = tg.shoreAt(x, z);
    if (sd >= 1.0) break;
    const s = stepTo(sd); x -= d.x * s; z -= d.z * s; d = tg.deeperDir(x, z);
  }
  for (let i = 0; i < 400; i++) {
    const sd = tg.shoreAt(x, z);
    if (sd <= 1.2) break;
    const s = stepTo(sd); x += d.x * s; z += d.z * s; d = tg.deeperDir(x, z);
  }
  d = tg.deeperDir(x, z);
  const F = frame(ctx, x, z, d), level = tg.levelAt(x, z);
  const dock = dockPlan(ctx, F, level, fix);
  const porch = !!lookOf(ep, ctx.world).porch, pd = porch ? 1.8 : 1.2;
  const site = fitSite(ctx, F, keep || (fix && fix.store ? { ao: fix.store[0], b0: fix.store[1], fixed: true } : storeSite(ctx, F, ep, dock, pd)), dock, pd);
  return { x, z, d, F, level, dock, porch, pd, site };
}
// cabins-2: where an outfitter stands is chosen once, on the 10 m ground (ctx.Hsite: the same whether or not a LiDAR
// chunk is in, so a store never jumps sideways when one comes), and kept for the session (siteKept); what stands on the
// ground (the floor's height, the steps, the foundation, the dock's sill and steps) is fitted to the ground drawn now.
const siteKept = new Map();
// the floor of a kept site on the ground drawn now: over the highest ground under it (a 1 m lattice), clear of the water
function fitSite(ctx, F, keep, dock, pd) {
  const { ao, b0 } = keep;
  let gmax = -Infinity, gmin = Infinity;
  for (let a = -ST.hW; a <= ST.hW + 1e-6; a += 1) for (let c = -ST.hD; c <= ST.hD + 1e-6; c += 1) { const y = F.G(ao + a, b0 + c); gmax = Math.max(gmax, y); gmin = Math.min(gmin, y); }
  const [cx, cz] = F.W(ao, b0 + pd / 2), wl = waterNear(ctx.tg, cx, cz, 4);
  const floorY = Math.max(gmax + 0.3, gmin + 0.45, wl + STORE_CLEAR);
  return { ...keep, floorY, rise: +(floorY - gmin).toFixed(2) };
}

// The highest level of the water whose drawn surface reaches within r cells of world (x, z) (a lake cell's quads reach a
// cell past it, water-build.js), or -Infinity with none: what a building near it has to stand clear of.
function waterNear(tg, x, z, r = 3) {
  const ci = tg.cellI(x), cj = tg.cellJ(z);
  let best = -Infinity;
  for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) if (tg.lakeCell(ci + di, cj + dj)) best = Math.max(best, tg.levelCell(ci + di, cj + dj));
  return best;
}

// The dock: weathered cedar planks of uneven width and tone across three stringers, a few out of line;
// the stringers on cap beams bolted to pairs of round piles with a dark band at the waterline, braced along
// the sides; two posts at the end, cleats and a coil of line; the land end on a sill in the bank.
// The dock's plan in the landing's frame F (b out from the anchor): its deck's height (DOCK.deck over the highest water
// under it: a river's falls along it), its length (DOCK.len, longer over shallows until its end stands in DOCK.wade of
// water, never past the middle of a narrow water) and its land end (the sill).
function dockPlan(ctx, F, level0, fix = null) {
  const tg = ctx.tg, hw = 0.9, pT = 0.045, strH = 0.18, capH = 0.12;
  const sd = (b) => { const [x, z] = F.W(0, b); return tg.shoreAt(x, z); };
  const lv = (b) => { const [x, z] = F.W(0, b); return tg.levelAt(x, z, 2); };
  // a narrow water (a creek, a channel): no further than its middle, where the shore distance stops falling
  let mid = DOCK.minLen;
  for (let l = DOCK.minLen; l <= DOCK.len && sd(l + 0.5) < sd(l) - 0.02; l += 0.5) mid = l + 0.5;
  let len = Math.min(DOCK.len, mid);
  if (fix && fix.dockLen) len = fix.dockLen;
  else if (len >= DOCK.len) for (let l = DOCK.len; l <= DOCK.maxLen; l += 0.5) {
    len = l;
    if (lv(l) - Math.max(F.S(-hw, l), F.S(hw, l), F.S(0, l)) >= DOCK.wade && sd(l) < -0.5) break;
    if (sd(l + 0.5) > sd(l) - 0.05) break; // the bottom flattens out, or the middle of the water: no further
  }
  let level = level0;
  for (let b = 0; b <= len; b += 1) if (sd(b) < 0.5) level = Math.max(level, lv(b));
  const deckY = level + DOCK.deck;
  const strBot = deckY - pT - strH;
  // the sill goes where the bank comes up under the stringers; the deck runs a little past it
  let sill = -6;
  for (let s = 0.8; s >= -6; s -= 0.1) if (Math.max(F.G(-hw, s), F.G(0, s), F.G(hw, s)) >= strBot - 0.17) { sill = s; break; }
  let back = sill - 0.3;
  if (Math.max(F.G(-hw, back), F.G(hw, back)) > deckY - 0.08) back = sill - 0.08;
  // steps up onto the deck from the bank behind it: the deck stands up to 0.4 m over the ground at its land end (the sill
  // sits under the stringers), more than the walker's step (player.js STEP_UP 0.35), so a tread or a few, DOCK.rise
  // apart, down to where the ground is within a riser of the last
  const treads = [], gB = (b) => Math.min(F.G(-0.55, b), F.G(0, b), F.G(0.55, b));
  for (let k = 1, top = deckY; k <= DOCK.treads; k++) {
    const b1 = back - (k - 1) * DOCK.run, b0 = b1 - DOCK.run;
    if (top - gB(b0 - 0.15) <= DOCK.rise + 0.02) break;
    top = Math.max(gB(b0 - 0.15) + 0.04, top - DOCK.rise);
    treads.push({ b0, b1, y: top });
  }
  return { hw, len, deckY, level, pT, strH, capH, sill, back, treads };
}
function buildDock(ctx, F, P, rng) {
  const b = new PropBuilder(), occ = [];
  const { hw, len, deckY, level, pT, strH, capH, sill, back } = P;
  const strTop = deckY - pT, strBot = strTop - strH, capTop = strBot, capBot = capTop - capH;
  // the deck to the walker: a box with a top, stepped onto from the bank and held off from the water
  ctx.obstacles.push({ x: F.W(0, (back + len) / 2)[0], z: F.W(0, (back + len) / 2)[1], ux: F.Z.x, uz: F.Z.z, hx: (len - back) / 2, hz: hw, box: true, top: deckY });
  // planks
  const dryA = C(0x9d978b), dryB = C(0x8c7f6c);
  for (let s = back; s < len - 0.04;) {
    const w = 0.13 + rng() * 0.08, s1 = Math.min(len, s + w), mid = (s + s1) / 2;
    const off = rng() < 0.14 ? (rng() - 0.5) * 0.09 : (rng() - 0.5) * 0.016, yaw = rng() < 0.16 ? (rng() - 0.5) * 0.06 : (rng() - 0.5) * 0.01;
    const sag = rng() < 0.08 ? -0.008 - rng() * 0.008 : (rng() - 0.5) * 0.005, half = hw + (rng() - 0.5) * 0.04;
    const Xr = F.X.clone().multiplyScalar(Math.cos(yaw)).addScaledVector(F.Z, Math.sin(yaw)), Zr = F.Z.clone().multiplyScalar(Math.cos(yaw)).addScaledVector(F.X, -Math.sin(yaw));
    const col = dryA.clone().lerp(dryB, rng()).offsetHSL(0, (rng() - 0.5) * 0.04, (rng() - 0.5) * 0.07);
    b.box(F.P(off, deckY - pT / 2 + sag, mid), Xr, F.Y, Zr, half, pT / 2, (s1 - s) / 2, TILE.WOOD, col, { grain: 'x', skip: ['-y'], shift: [rng() * 4, rng() * 4] });
    s = s1 + 0.01 + rng() * 0.012;
  }
  occ.push(obb(F.P(0, deckY - pT / 2, (back + len) / 2), F.X, F.Y, F.Z, hw, pT / 2, (len - back) / 2));
  // stringers
  for (const a of [-hw + 0.1, 0, hw - 0.1]) b.box(F.P(a, strBot + strH / 2, (back + len) / 2), F.X, F.Y, F.Z, 0.025, strH / 2, (len - back) / 2, TILE.WOOD, tone(0x6f675b, rng), { grain: 'z', endTile: TILE.END });
  occ.push(obb(F.P(0, strBot + strH / 2, (back + len) / 2), F.X, F.Y, F.Z, hw - 0.12, strH / 2, (len - back) / 2));
  // bents: a cap beam on two piles every 2.3 m back from the end, while there is water under them
  const dry = C(0x857b6b), wet = C(0x4b4239), algae = C(0x3a4033);
  const colY = (y) => dry.clone().lerp(wet, sm(level + 0.28, level + 0.06, y)).lerp(algae, sm(level - 0.04, level - 0.32, y));
  const bents = [];
  for (let s = len - 0.25; s > sill + 0.8; s -= 2.3) bents.push(s);
  const pa = hw + 0.13;
  bents.forEach((s, k) => {
    b.box(F.P(0, capBot + capH / 2, s), F.X, F.Y, F.Z, pa + 0.1, capH / 2, 0.05, TILE.WOOD, tone(0x6a6255, rng), { grain: 'x', endTile: TILE.END });
    occ.push(obb(F.P(0, capBot + capH / 2, s), F.X, F.Y, F.Z, pa + 0.1, capH / 2, 0.05));
    for (const side of [-1, 1]) {
      const a = side * pa, bed = F.G(a, s) - 0.5, top = k === 0 ? deckY + 0.5 : deckY + 0.06;
      const la = (rng() - 0.5) * 0.07, lb = (rng() - 0.5) * 0.07;
      const ys = [bed, level - 0.36, level - 0.05, level + 0.06, level + 0.24, top].filter((y, i, arr) => i === 0 || i === arr.length - 1 || (y > bed + 0.02 && y < top - 0.02));
      const ts = ys.map((y) => (y - bed) / (top - bed));
      b.cyl(F.P(a - la, bed, s - lb), F.P(a + la * 0.3, top, s + lb * 0.3), 0.105, 0.095, 8, TILE.WOOD, (t) => colY(bed + t * (top - bed)), { ts, cap1: true, capCol: C(0xb3a693), phase: rng() * 6.28 });
    }
  });
  // braces along each side, outside the piles: from a cap down to the next bent at the water, alternating
  for (const side of [-1, 1]) for (let k = 0; k < bents.length - 1; k++) {
    const s0 = bents[k], s1 = bents[k + 1], hi = capBot + 0.02, lo = level - 0.25;
    const [ya, yb] = k % 2 ? [hi, lo] : [lo, hi];
    const p0 = F.P(side * (pa + 0.12), ya, s0), p1 = F.P(side * (pa + 0.12), yb, s1), along = p1.clone().sub(p0), L = along.length();
    along.normalize();
    const up = F.X.clone().cross(along).normalize();
    b.box(p0.clone().add(p1).multiplyScalar(0.5), along, up, F.X, L / 2 + 0.05, 0.05, 0.013, TILE.WOOD, tone(0x766d60, rng), { grain: 'x' });
  }
  // the sill in the bank, stones under its ends where the ground falls away
  const sillTop = strBot, sillBot = strBot - 0.2;
  b.box(F.P(0, (sillTop + sillBot) / 2, sill), F.X, F.Y, F.Z, hw + 0.16, 0.1, 0.1, TILE.WOOD, C(0x5f574b), { grain: 'x', endTile: TILE.END });
  occ.push(obb(F.P(0, (sillTop + sillBot) / 2, sill), F.X, F.Y, F.Z, hw + 0.16, 0.1, 0.1));
  for (const a of [-hw, hw]) {
    const g = F.G(a, sill);
    if (g < sillBot - 0.03) stone(b, F.P(a, g - 0.06, sill), Math.min(0.28, (sillBot - g + 0.08) / 1.1 + 0.08), rng() * 6.28, rng, { up: 2.2 });
  }
  // the steps up from the bank (dockPlan treads): a plank tread on two blocks, a riser board under its front
  for (const t of P.treads) {
    const mid = (t.b0 + t.b1) / 2, half = 0.62, g = Math.min(F.G(-half, mid), F.G(half, mid)) - 0.08;
    b.box(F.P(0, t.y - 0.025, mid), F.X, F.Y, F.Z, half, 0.025, (t.b1 - t.b0) / 2 + 0.01, TILE.WOOD, dryA.clone().lerp(dryB, rng()), { grain: 'x' });
    if (t.y - 0.05 > g) {
      for (const a of [-half + 0.08, half - 0.08]) b.box(F.P(a, (g + t.y - 0.05) / 2, mid), F.X, F.Y, F.Z, 0.06, (t.y - 0.05 - g) / 2, (t.b1 - t.b0) / 2 - 0.02, TILE.WOOD, C(0x6a6255), { grain: 'y' });
      b.box(F.P(0, (g + t.y - 0.05) / 2, t.b1 - 0.02), F.X, F.Y, F.Z, half - 0.02, (t.y - 0.05 - g) / 2, 0.015, TILE.WOOD, C(0x5f574b), { grain: 'x' });
    }
    const [x, z] = F.W(0, mid);
    ctx.obstacles.push({ x, z, ux: F.Z.x, uz: F.Z.z, hx: (t.b1 - t.b0) / 2, hz: half, box: true, top: t.y, stair: true });
  }
  // cleats at the end, and a coil of line by one of them
  const iron = C(0x37342f);
  for (const side of [-1, 1]) {
    const a = side * (hw - 0.14), s = len - 0.75;
    b.box(F.P(a, deckY + 0.015, s), F.X, F.Y, F.Z, 0.025, 0.015, 0.06, TILE.METAL, iron);
    b.box(F.P(a, deckY + 0.04, s), F.X, F.Y, F.Z, 0.022, 0.012, 0.13, TILE.METAL, iron);
  }
  const rope = C(0xb5a17a), cA = -hw + 0.42, cB = len - 1.25, coil = [];
  for (let k = 0; k <= 44; k++) { const t = (k / 16) * Math.PI * 2, r = 0.15 + 0.012 * Math.sin(t * 0.5), lift = 0.011 + Math.floor(k / 16) * 0.016; coil.push(F.P(cA + Math.cos(t) * r, deckY + lift, cB + Math.sin(t) * r * 0.9)); }
  coil.push(F.P(-(hw - 0.14) + 0.02, deckY + 0.04, len - 0.82));
  b.tube(coil, 0.011, 5, TILE.ROPE, rope);
  const geo = b.build();
  occlude(geo, occ, { ground: localGround(ctx), rays: 12, reach: 0.9, floor: 0.32 });
  return { geo, back, sill, hw, len, deckY, foot: P.treads.length ? P.treads[P.treads.length - 1].b0 : back };
}

// --- the outfitter's store ------------------------------------------------------------------------------------
// An 8 x 6 m board-and-batten store, gable end to the lake: a porch (or a stoop) up from the dock to an open door, a
// plank floor, knotty pine walls and an open roof inside with a canoe up on the tie beams, the counter across the back
// with room for the keeper behind it, three shelf units (food; tackle, with a rack of rods; gear against the wall), a
// pegboard of lures on the left wall, the cork board inside the door on the right, a box stove in the back corner, a
// window in each side wall and one in the front, a map table under the right-hand window with a Fisher sheet spread
// on it (feedback 2026-10-24: the maps have a table of their own), and a lamp over the middle aisle.
//
// The store's own frame: a across (+a to the right of someone looking at the front from the lake), y up from the
// floor's top, b along it (+b to the lake: the front wall, with the door, faces +b). Everything that is the same in
// every store (the walls inside and out, the floor, the roof inside, the fittings and the goods, the glass) is built
// once in this frame (the store kit), its occlusion baked once with a daylight term for what is inside (a point far
// from the door and the windows sees little of the sky), and each store is a copy of it turned into its landing's
// frame and recoloured to its outfitter's look (stain, battens, trim, door). What depends on the ground or on the
// look's shape (the roof's cover, the porch or the stoop and its steps, the foundation, the woodpile) is built per
// store, in the same frame. Light: the sun comes in through the windows and the door by the shadow map (the glass
// casts none), and the lamp is the campfires' one PointLight lent to the store nearest the eye (fire.js steady).
const ST = { hW: 3.0, hD: 4.0, wall: 0.14, eave: 2.62, tp: 2 / 3, eo: 0.42, ro: 0.36, th: 0.07, sill: -0.26, base: -0.42 };
ST.iW = ST.hW - ST.wall; ST.iD = ST.hD - ST.wall; ST.aE = ST.hW + ST.eo; ST.bE = ST.hD + ST.ro;
const sheath = (a) => ST.eave + 0.025 + (ST.hW - Math.abs(a)) * ST.tp; // the roof boards' top over a (the cover lies on them)
const ceil = (a) => sheath(a) - 0.025;                                 // their underside: the ceiling inside, the soffit out
ST.ridge = sheath(0);
const DOOR = { a0: -0.85, a1: 0.35, y1: 2.05 }; DOOR.a = (DOOR.a0 + DOOR.a1) / 2;
// where things stand inside, in the store's frame (the build, the collision and the layout read them)
const IN = {
  counter: { a0: -0.6, a1: ST.iW, b0: -2.95, b1: -2.35, h: 0.95 },
  back: { a0: -0.6, a1: ST.iW, b0: -ST.iD, b1: -ST.iD + 0.3 },
  food: { a: -1.2, b0: -1.0, b1: 1.4, d: 0.7, h: 1.45 },
  tackle: { a: 0.85, b0: -1.0, b1: 1.4, d: 0.7, h: 1.45, rack: 0.22 },
  gear: { a0: 2.36, a1: ST.iW, b0: -1.6, b1: 0.4, h: 1.92 },
  pegs: { b0: 1.3, b1: 3.4, y0: 0.75, y1: 2.08 },
  board: { b0: 2.4, b1: 3.5, y0: 1.0, y1: 1.85 },
  maps: { a0: ST.iW - 0.64, a1: ST.iW - 0.02, b0: 0.66, b1: 1.94, h: 0.82 },
  stove: { a0: -2.55, a1: -1.8, b0: -3.0, b1: -2.5, y0: 0.24, y1: 0.7, pipe: [-2.3, -2.75] },
  wood: { a0: -1.72, a1: -1.28, b0: -ST.iD + 0.02, b1: -3.44 },
  chair: { a: -1.12, b: -2.72 },
  lamp: { a: -0.2, y: 2.1, b: -1.0 },
  canoe: { a: -1.25 },
  ties: [-2.0, 2.0], tieY: [2.42, 2.58],
};
// the painted signs inside, in the store's frame: the text, its centre (a, y, b), its size, the way it faces (na, nb)
const SIGNS = [
  { text: 'GROCERIES', a: IN.food.a - 0.014, y: IN.food.h + 0.14, b: (IN.food.b0 + IN.food.b1) / 2, w: 1.1, h: 0.2, n: [-1, 0] },
  { text: 'GROCERIES', a: IN.food.a + 0.014, y: IN.food.h + 0.14, b: (IN.food.b0 + IN.food.b1) / 2, w: 1.1, h: 0.2, n: [1, 0] },
  { text: 'TACKLE & BAIT', a: IN.tackle.a - 0.014, y: IN.tackle.h + 0.14, b: (IN.tackle.b0 + IN.tackle.b1) / 2, w: 1.1, h: 0.2, n: [-1, 0] },
  { text: 'TACKLE & BAIT', a: IN.tackle.a + 0.014, y: IN.tackle.h + 0.14, b: (IN.tackle.b0 + IN.tackle.b1) / 2, w: 1.1, h: 0.2, n: [1, 0] },
  { text: 'CAMP GEAR', a: IN.gear.a0 - 0.016, y: 1.86, b: (IN.gear.b0 + IN.gear.b1) / 2, w: 1.0, h: 0.17, n: [-1, 0] },
  { text: 'LURES', a: -ST.iW + 0.026, y: IN.pegs.y1 + 0.17, b: (IN.pegs.b0 + IN.pegs.b1) / 2, w: 0.8, h: 0.17, n: [1, 0] },
  { text: 'NOTICES', a: ST.iW - 0.026, y: IN.board.y1 + 0.16, b: (IN.board.b0 + IN.board.b1) / 2, w: 0.7, h: 0.15, n: [-1, 0] },
  { text: 'PERMITS · MAPS', a: 1.1, y: 2.44, b: -ST.iD + 0.026, w: 1.4, h: 0.22, n: [0, 1] },
];
// the walls going round, each from its outside-left corner (u along it, n out from its outside face): front, right,
// back, left; and their openings (u along the wall, y up from the floor)
const WALLS = [
  { o: [-ST.hW, ST.hD], U: [1, 0], N: [0, 1], len: 2 * ST.hW, gable: true },
  { o: [ST.hW, ST.hD], U: [0, -1], N: [1, 0], len: 2 * ST.hD },
  { o: [ST.hW, -ST.hD], U: [-1, 0], N: [0, -1], len: 2 * ST.hW, gable: true },
  { o: [-ST.hW, -ST.hD], U: [0, 1], N: [-1, 0], len: 2 * ST.hD },
];
const OPENINGS = [
  { w: 0, u0: DOOR.a0 + ST.hW, u1: DOOR.a1 + ST.hW, y0: 0, y1: DOOR.y1, door: true },
  { w: 0, u0: 4.0, u1: 5.2, y0: 0.8, y1: 2.05 },
  { w: 1, u0: 2.2, u1: 3.2, y0: 0.95, y1: 1.9 },
  { w: 3, u0: 3.4, u1: 4.4, y0: 0.95, y1: 1.9 },
];
WALLS.forEach((w, i) => { w.Uv = V(w.U[0], 0, w.U[1]); w.Nv = V(w.N[0], 0, w.N[1]); w.open = OPENINGS.filter((o) => o.w === i).sort((p, q) => p.u0 - q.u0); });
const wp = (w, u, y, n = 0) => V(w.o[0] + w.U[0] * u + w.N[0] * n, y, w.o[1] + w.U[1] * u + w.N[1] * n);
const wtop = (w, u, inner) => (w.gable ? ceil(u - ST.hW) : inner ? ceil(ST.iW) : ST.eave);
// a convex piece of a wall's face (n out from its outside face) from y0 up to top(u) over [u0, u1], the gable's peak put in
function wallCol(w, u0, u1, y0, top, n) {
  const pts = [wp(w, u0, y0, n), wp(w, u1, y0, n), wp(w, u1, top(u1), n)];
  if (w.gable && u0 < ST.hW - 1e-4 && u1 > ST.hW + 1e-4) pts.push(wp(w, ST.hW, top(ST.hW), n));
  pts.push(wp(w, u0, top(u0), n));
  return pts;
}
const AX = V(1, 0, 0), AY = V(0, 1, 0), AZ = V(0, 0, 1);
// a box between (a0, y0, c0) and (a1, y1, c1) in the store's frame, and the same as an occluder
const sbox = (b, a0, a1, y0, y1, c0, c1, tile, col, opts) => b.box(V((a0 + a1) / 2, (y0 + y1) / 2, (c0 + c1) / 2), AX, AY, AZ, Math.abs(a1 - a0) / 2, Math.abs(y1 - y0) / 2, Math.abs(c1 - c0) / 2, tile, col, opts);
const sobb = (a0, a1, y0, y1, c0, c1) => obb(V((a0 + a1) / 2, (y0 + y1) / 2, (c0 + c1) / 2), AX, AY, AZ, Math.abs(a1 - a0) / 2, Math.abs(y1 - y0) / 2, Math.abs(c1 - c0) / 2);
// a piece built in its own frame (x along it, y up, z across) and set down at (a, y, b) turned yaw about the vertical
const turned = (a, y, b, yaw = 0) => new THREE.Matrix4().makeRotationY(yaw).setPosition(a, y, b);
function placed(b, m, build) { const t = new RoleBuilder(); t.role = b.role; build(t); if (!t.count) return; const g = t.build(); g.applyMatrix4(m); b.addBuilt(g); }

// What of a vertex's colour comes from the outfitter's look: the stain on the siding, the battens (a shade darker), the
// painted trim, the door. The kit is coloured with DEF_LOOK; a store's copy is scaled by its look over that.
const ROLE = { FIX: 0, STAIN: 1, BATTEN: 2, TRIM: 3, DOOR: 4 };
class RoleBuilder extends PropBuilder {
  constructor() { super(); this.r = []; this.role = ROLE.FIX; }
  vert(p, n, u, v, tile, col) { super.vert(p, n, u, v, tile, col); this.r.push(this.role); }
  addBuilt(g) { super.addBuilt(g); for (let i = g.getAttribute('position').count; i > 0; i--) this.r.push(this.role); return this; }
}
export const DEF_LOOK = { stain: 0x7b4a33, roof: 0x55564c, trim: 0xd8ceb2, door: 0x435d49, porch: true, roofKind: 'shingle' };
// stream C's palette (outfitters.js), for a look seeded by the entry point while its module is not in the build
const LOOK_STUB = {
  stain: [0x6e3a2e, 0x8a3b2c, 0x8a857a, 0x3f5642, 0x8e5a3a, 0x5e4630, 0xa8823e, 0x4e6170, 0xd9d3c3],
  roof: [[0x55564c, 'shingle'], [0x3e5a46, 'steel'], [0x7e3528, 'steel'], [0x2f2f2d, 'shingle'], [0x7a6650, 'shake']],
  trim: [0xd8ceb2, 0xe6e2d6, 0x4a3a2c, 0x3a5040],
  door: [0x435d49, 0x7a3a2c, 0x3d5568, 0x8a6a48],
};
// the outfitters' characters (stream C, src/outfitters.js) when the build has them: an empty glob until then
const OUTFITTERS = import.meta.glob('./outfitters.js', { eager: true })['./outfitters.js'] || null;
function lookOf(ep, world) {
  if (OUTFITTERS && OUTFITTERS.outfitterProfile) {
    try {
      const p = OUTFITTERS.outfitterProfile(ep.ep, world), l = p && p.look;
      if (l) return { ...DEF_LOOK, ...l, porch: l.porch !== undefined ? !!l.porch : DEF_LOOK.porch, roofKind: l.roofKind || 'shingle' };
    } catch (e) { console.warn('the outfitter’s look', e); }
  }
  if (ep.ep === 30) return { ...DEF_LOOK };
  const r = mulberry32(977 + ep.ep * 131), pick = (a) => a[Math.floor(r() * a.length)];
  const [roof, roofKind] = pick(LOOK_STUB.roof);
  return { stain: pick(LOOK_STUB.stain), roof, roofKind, trim: pick(LOOK_STUB.trim), door: pick(LOOK_STUB.door), porch: r() < 0.6 };
}
const roleColours = (look) => {
  const s = C(look.stain);
  return [null, s, s.clone().offsetHSL(0, 0, -0.03), C(look.trim), C(look.door)];
};

// --- daylight inside: how much of the outdoors a point inside sees through the door and the windows (the view factor
// of each opening, by its centre and area, softened close to it), turned into a factor on the baked occlusion
export const STORE_LIGHT = { dim: 0.46, gain: 4.5 };
const DAY = OPENINGS.map((o) => { const w = WALLS[o.w]; return { c: wp(w, (o.u0 + o.u1) / 2, (o.y0 + o.y1) / 2, -ST.wall), n: w.Nv.clone().negate(), A: (o.u1 - o.u0) * (o.y1 - o.y0) }; });
function daylit(geo) {
  const P = geo.getAttribute('position').array, N = geo.getAttribute('normal').array, O = geo.getAttribute('aOcc'), { dim, gain } = STORE_LIGHT;
  for (let v = 0; v < O.count; v++) {
    const px = P[v * 3], py = P[v * 3 + 1], pz = P[v * 3 + 2], nx = N[v * 3], ny = N[v * 3 + 1], nz = N[v * 3 + 2];
    let vf = 0;
    for (const o of DAY) {
      const dx = o.c.x - px, dy = o.c.y - py, dz = o.c.z - pz, r2 = dx * dx + dy * dy + dz * dz, r = Math.sqrt(r2) || 1e-3;
      const cv = (dx * nx + dy * ny + dz * nz) / r, co = -(dx * o.n.x + dy * o.n.y + dz * o.n.z) / r;
      if (cv > 0 && co > 0) vf += (o.A * cv * co) / (Math.PI * r2 + o.A);
    }
    O.setX(v, O.getX(v) * (dim + (1 - dim) * (1 - Math.exp(-vf * gain))));
  }
  O.needsUpdate = true;
}

// --- the kit: the parts' baked geometry gathered into flat arrays, with each vertex's look role
class KitAcc {
  constructor() { this.a = { position: [], normal: [], color: [], aPropUv: [], aPropTile: [], aOcc: [] }; this.r = []; }
  add(g, roles) {
    for (const k in this.a) { const src = g.getAttribute(k).array, dst = this.a[k]; for (let i = 0; i < src.length; i++) dst.push(src[i]); }
    for (const r of roles) this.r.push(r);
  }
  done() { const out = { n: this.r.length, r: Uint8Array.from(this.r) }; for (const k in this.a) out[k] = Float32Array.from(this.a[k]); return out; }
}
function bakePart(K, b, boxes, { interior = true, rays = 8, reach = 0.6, floor = 0.35, ground = null } = {}) {
  if (!b.count) return;
  const g = b.build();
  occlude(g, boxes, { rays, reach, floor, ground });
  if (interior) daylit(g);
  K.add(g, b.r);
}
// the shell as a few solid blocks, for the bakes: the walls between their openings, the floor, the roof's two slopes
let shellOcc = null;
function shellBoxes() {
  if (shellOcc) return shellOcc;
  const out = [];
  const slab = (w, u0, u1, y0, y1) => { if (u1 - u0 > 0.02 && y1 - y0 > 0.02) out.push(obb(wp(w, (u0 + u1) / 2, (y0 + y1) / 2, -ST.wall / 2), w.Uv, AY, w.Nv, (u1 - u0) / 2, (y1 - y0) / 2, ST.wall / 2)); };
  for (const w of WALLS) {
    let u = 0;
    for (const op of w.open) { slab(w, u, op.u0, ST.sill, ST.eave); slab(w, op.u0, op.u1, ST.sill, op.y0); slab(w, op.u0, op.u1, op.y1, ST.eave); u = op.u1; }
    slab(w, u, w.len, ST.sill, ST.eave);
    if (w.gable) slab(w, ST.hW - 1.6, ST.hW + 1.6, ST.eave, ST.eave + 1.05);
  }
  out.push(sobb(-ST.hW, ST.hW, ST.base, 0, -ST.hD, ST.hD));
  for (const s of [-1, 1]) {
    const p0 = V(0, ST.ridge, 0), p1 = V(s * ST.aE, sheath(ST.aE), 0), along = p1.clone().sub(p0), L = along.length(); along.normalize();
    const up = V(-along.y * s, Math.abs(along.x), 0).normalize();
    out.push(obb(p0.clone().add(p1).multiplyScalar(0.5).addScaledVector(up, 0.01), along, up, AZ, L / 2, 0.05, ST.bE));
  }
  return (shellOcc = out);
}

const PINE = 0xdcb486, PINE_DARK = 0x8d6440, FLOOR = 0xa98662, CEILING = 0xdcb888, SHELF = 0xc08e55, IRON = 0x35363a, BEAM = 0x6f4d32;
const LABELS = [0x9a3b2e, 0x3e5f45, 0xd8c79a, 0x4c6178, 0xc28a3a, 0x7a4f3a, 0xb9b3a0, 0x2f3a33, 0xa85a3a, 0xc9b38a];
const TIN = C(0xb9b6ae);

// The outside of the walls: the siding (painted boards) cut round the openings, battens every 34 cm, corner boards,
// the casings, sills and drip caps of the openings, the reveals through the wall, the sashes and their glass, the sill
// under the walls; the soffits, the fascia and the barge boards; the backing board for the name over the door, the
// window up in the gable and the lanterns (lodge.js; the chimney stands on the ground: buildStore). The glass goes to its own builder (it casts no shadow, so the sun comes in).
function shellOutside(b, glass, rng) {
  const D = DEF_LOOK, stain = C(D.stain), batten = stain.clone().offsetHSL(0, 0, -0.03), trim = C(D.trim);
  WALLS.forEach((w, wi) => {
    const topO = (u) => wtop(w, u, false), inside = (u) => wp(w, u, 1.2, -1), org = wp(w, 0, ST.sill);
    b.role = ROLE.STAIN;
    const rect = (u0, u1, y0, top) => { if (u1 - u0 > 1e-3) b.face(wallCol(w, u0, u1, y0, top, 0), TILE.PAINT, stain, { ref: inside((u0 + u1) / 2), U: AY, o: org }); };
    let u = 0;
    for (const op of w.open) { rect(u, op.u0, ST.sill, topO); if (op.y0 > ST.sill + 1e-3) rect(op.u0, op.u1, ST.sill, () => op.y0); rect(op.u0, op.u1, op.y1, topO); u = op.u1; }
    rect(u, w.len, ST.sill, topO);
    b.role = ROLE.TRIM;
    const S = (uu, y, n, hu, hy, hn, tile, col, grain = 'y') => b.box(wp(w, uu, y, n), w.Uv, AY, w.Nv, hu, hy, hn, tile, col, { grain });
    for (const op of w.open) {
      const dp = ST.wall, um = (op.u0 + op.u1) / 2, ym = (op.y0 + op.y1) / 2;
      // the reveals through the wall
      b.face([wp(w, op.u0, op.y0), wp(w, op.u0, op.y1), wp(w, op.u0, op.y1, -dp), wp(w, op.u0, op.y0, -dp)], TILE.PAINT, trim, { ref: wp(w, op.u0 - 0.1, ym, -dp / 2) });
      b.face([wp(w, op.u1, op.y0), wp(w, op.u1, op.y1), wp(w, op.u1, op.y1, -dp), wp(w, op.u1, op.y0, -dp)], TILE.PAINT, trim, { ref: wp(w, op.u1 + 0.1, ym, -dp / 2) });
      b.face([wp(w, op.u0, op.y1), wp(w, op.u1, op.y1), wp(w, op.u1, op.y1, -dp), wp(w, op.u0, op.y1, -dp)], TILE.PAINT, trim, { ref: wp(w, um, op.y1 + 0.1, -dp / 2) });
      if (!op.door) {
        b.face([wp(w, op.u0, op.y0), wp(w, op.u1, op.y0), wp(w, op.u1, op.y0, -dp), wp(w, op.u0, op.y0, -dp)], TILE.PAINT, trim, { ref: wp(w, um, op.y0 - 0.1, -dp / 2) });
        // the sash in the middle of the wall: a frame round the glass and a cross of muntins (four panes)
        const gn = -0.07, hu = (op.u1 - op.u0) / 2, hy = (op.y1 - op.y0) / 2;
        S(op.u0 + 0.025, ym, gn, 0.025, hy, 0.022, TILE.PAINT, trim); S(op.u1 - 0.025, ym, gn, 0.025, hy, 0.022, TILE.PAINT, trim);
        S(um, op.y1 - 0.025, gn, hu, 0.025, 0.022, TILE.PAINT, trim, 'x'); S(um, op.y0 + 0.03, gn, hu, 0.03, 0.022, TILE.PAINT, trim, 'x');
        S(um, ym, gn, 0.012, hy - 0.04, 0.016, TILE.PAINT, trim); S(um, ym, gn, hu - 0.04, 0.012, 0.016, TILE.PAINT, trim, 'x');
        glass.face([wp(w, op.u0, op.y1, gn), wp(w, op.u1, op.y1, gn), wp(w, op.u1, op.y0, gn), wp(w, op.u0, op.y0, gn)], TILE.GLASS, C(0xffffff), { ref: wp(w, um, ym, -1), uvs: [[0.02, 0.02], [0.98, 0.02], [0.98, 0.98], [0.02, 0.98]] });
        S(um, op.y0 - 0.03, 0.035, hu + 0.16, 0.03, 0.055, TILE.PAINT, trim, 'x'); // sill
        S(um, op.y0 - 0.1, 0.012, hu, 0.05, 0.012, TILE.PAINT, trim, 'x');       // apron
      } else {
        b.role = ROLE.FIX;
        S(um, 0.007, -dp / 2, (op.u1 - op.u0) / 2, 0.007, dp / 2 + 0.04, TILE.WOOD, C(0x7d6a52), 'x'); // the threshold
        b.role = ROLE.TRIM;
      }
      // the casing round it, a head with a drip cap over it
      const yb = op.door ? op.y0 : op.y0 - 0.05;
      S(op.u0 - 0.06, (yb + op.y1) / 2, 0.02, 0.06, (op.y1 - yb) / 2, 0.02, TILE.PAINT, trim);
      S(op.u1 + 0.06, (yb + op.y1) / 2, 0.02, 0.06, (op.y1 - yb) / 2, 0.02, TILE.PAINT, trim);
      S(um, op.y1 + 0.065, 0.028, (op.u1 - op.u0) / 2 + 0.16, 0.065, 0.028, TILE.PAINT, trim, 'x');
    }
    // battens every 34 cm, cut round the casings and the name board, up to the eave or under the rake
    b.role = ROLE.BATTEN;
    const blocks = w.open.map((op) => ({ u0: op.u0 - 0.12, u1: op.u1 + 0.12, y0: op.door ? -9 : op.y0 - 0.16, y1: op.y1 + 0.15 }));
    if (wi === 0) blocks.push({ u0: ST.hW - 1.3, u1: ST.hW + 1.3, y0: 2.8, y1: 3.44 }, { u0: ST.hW - LOFT.hw - 0.16, u1: ST.hW + LOFT.hw + 0.16, y0: LOFT.y0 - 0.09, y1: LOFT.y1 + 0.11 });
    for (let ub = 0.19; ub < w.len - 0.16; ub += 0.34) {
      const top = w.gable ? wtop(w, ub, false) - 0.1 : ST.eave - 0.005;
      let segs = [[ST.sill + 0.01, top]];
      for (const k of blocks) {
        if (ub + 0.03 < k.u0 || ub - 0.03 > k.u1) continue;
        segs = segs.flatMap(([y0, y1]) => [[y0, Math.min(y1, k.y0)], [Math.max(y0, k.y1), y1]]).filter(([y0, y1]) => y1 - y0 > 0.05);
      }
      for (const [y0, y1] of segs) b.box(wp(w, ub, (y0 + y1) / 2, 0.011), w.Uv, AY, w.Nv, 0.028, (y1 - y0) / 2, 0.011, TILE.PAINT, batten, { grain: 'y', shift: [rng() * 3, rng() * 3] });
    }
    // corner boards (the start one wraps over the end of the wall before), the sill beam under the siding
    b.role = ROLE.TRIM;
    b.box(wp(w, 0.0425, (ST.sill + ST.eave) / 2, 0.0125), w.Uv, AY, w.Nv, 0.0675, (ST.eave - ST.sill) / 2, 0.0125, TILE.PAINT, trim, { grain: 'y' });
    b.box(wp(w, w.len - 0.055, (ST.sill + ST.eave) / 2, 0.0125), w.Uv, AY, w.Nv, 0.055, (ST.eave - ST.sill) / 2, 0.0125, TILE.PAINT, trim, { grain: 'y' });
    b.role = ROLE.FIX;
    b.box(wp(w, w.len / 2, (ST.base + ST.sill) / 2, -0.06), w.Uv, AY, w.Nv, w.len / 2 - 0.08, (ST.sill - ST.base) / 2, 0.05, TILE.WOOD, C(0x5d554a), { grain: 'x', endTile: TILE.END });
  });
  // under the floor, closing it from below
  b.face([V(-ST.hW + 0.02, ST.base, ST.hD - 0.02), V(ST.hW - 0.02, ST.base, ST.hD - 0.02), V(ST.hW - 0.02, ST.base, -ST.hD + 0.02), V(-ST.hW + 0.02, ST.base, -ST.hD + 0.02)], TILE.PLAIN, C(0x2c2925), { ref: V(0, 0, 0) });
  // the soffits: under the eaves' overhang, and under the gables' overhang
  const soffit = C(0x6b6052), up = (a, bb) => V(a, ceil(a) + 1, bb);
  for (const s of [-1, 1]) {
    b.face([V(s * ST.hW, ceil(ST.hW), -ST.bE), V(s * ST.aE, ceil(ST.aE), -ST.bE), V(s * ST.aE, ceil(ST.aE), ST.bE), V(s * ST.hW, ceil(ST.hW), ST.bE)], TILE.WOOD, soffit, { ref: up(s * 3.2, 0), U: AZ });
    for (const e of [-1, 1]) b.face([V(0, ceil(0), e * ST.hD), V(s * ST.hW, ceil(ST.hW), e * ST.hD), V(s * ST.hW, ceil(ST.hW), e * ST.bE), V(0, ceil(0), e * ST.bE)], TILE.WOOD, soffit, { ref: up(s, e * ST.hD), U: AZ });
  }
  // the fascia along each eave and the barge boards under the rakes, the cover's top line along their tops
  b.role = ROLE.TRIM;
  const top = (a) => sheath(a) + ST.th;
  for (const s of [-1, 1]) {
    b.box(V(s * (ST.aE + 0.016), top(ST.aE) - 0.095, 0), AX, AY, AZ, 0.016, 0.095, ST.bE + 0.03, TILE.PAINT, trim, { grain: 'z' });
    const along = V(s * ST.aE, top(ST.aE) - top(0), 0), Lr = along.length(); along.normalize();
    const upv = AZ.clone().cross(along).normalize(); if (upv.y < 0) upv.negate();
    for (const e of [-1, 1]) b.box(V(s * ST.aE / 2, (top(0) + top(ST.aE)) / 2, e * (ST.bE + 0.016)).addScaledVector(upv, -0.11), along, upv, AZ, Lr / 2 + 0.02, 0.11, 0.02, TILE.PAINT, trim, { grain: 'x' });
  }
  // the backing board for the name, over the door
  b.box(V(0, 3.12, ST.hD + 0.022), AX, AY, AZ, 1.25, 0.28, 0.022, TILE.PAINT, trim, { grain: 'x' });
  loftWindow(b, ST.hD, ROLE.TRIM, ROLE.FIX, trim);
  lanterns(b, ST.hD);
}

// The inside of the shell: knotty pine boards up the walls to the ceiling (cut round the openings, their edges on the
// casings), the casings and the window stools, the baseboards, the plank floor, the ceiling of boards between the
// rafters, the ridge beam, the wall plates and the tie beams.
// A board's joint is painted into the board: over its first JOINT metres its colour comes up from the joint's shade. (A
// strip or a gap of its own was thinner than a pixel from the door, and broke into dark dashes that crept as you moved.)
const JOINT = 0.035, JOINT_DARK = 0.58;
function boardFace(b, pts, tile, col, opts, isEdge) { // isEdge(p): whether a corner is on the joint
  const i0 = b.p.length; b.face(pts, tile, col, opts);
  const q = V(0, 0, 0);
  for (let i = i0; i < b.p.length; i += 3) if (isEdge(q.set(b.p[i], b.p[i + 1], b.p[i + 2]))) for (let k = 0; k < 3; k++) b.c[i + k] *= JOINT_DARK;
}
function shellInside(b, rng) {
  const pine = (r) => tone(PINE, r, 0.08, 0.012);
  WALLS.forEach((w) => {
    const n = -ST.wall, topI = (u) => wtop(w, u, true), u0w = ST.wall, u1w = w.len - ST.wall;
    const blocks = w.open.map((op) => ({ u0: op.u0 - 0.075, u1: op.u1 + 0.075, y0: op.door ? -9 : op.y0 - 0.11, y1: op.y1 + 0.09 }));
    // the boards' edges: random widths, with an edge at every block's side and at the gable's peak
    const cuts = new Set([u0w, u1w]);
    for (const k of blocks) { cuts.add(k.u0); cuts.add(k.u1); }
    if (w.gable) cuts.add(ST.hW);
    const fixed = [...cuts].filter((u) => u >= u0w && u <= u1w).sort((p, q) => p - q), edges = [];
    for (let i = 0; i < fixed.length - 1; i++) {
      const a = fixed[i], c = fixed[i + 1], k = Math.max(1, Math.round((c - a) / 0.15));
      for (let j = 0; j < k; j++) edges.push(a + ((c - a) * j) / k);
    }
    edges.push(u1w);
    for (let i = 0; i < edges.length - 1; i++) {
      const c0 = edges[i], c1 = edges[i + 1], um = (c0 + c1) / 2, col = pine(rng), sh = [rng() * 3, rng() * 3];
      let segs = [[0, Infinity]];
      for (const k of blocks) { if (um < k.u0 || um > k.u1) continue; segs = segs.flatMap(([y0, y1]) => [[y0, Math.min(y1, k.y0)], [Math.max(y0, k.y1), y1]]).filter(([y0, y1]) => y1 - y0 > 0.02); }
      for (const [y0, y1] of segs) {
        const reach = y1 === Infinity, yTop = reach ? Math.min(topI(c0), topI(c1)) : y1, steps = Math.max(1, Math.ceil((yTop - y0) / 0.9));
        for (let s = 0; s < steps; s++) {
          const ya = y0 + ((yTop - y0) * s) / steps, yb = y0 + ((yTop - y0) * (s + 1)) / steps, last = s === steps - 1;
          const cj = Math.min(c0 + JOINT, um), opts = { ref: wp(w, um, ya, 0), U: AY, o: wp(w, c0, 0, n), shift: sh }, e0 = wp(w, c0, 0, n);
          for (const [p, q] of [[c0, cj], [cj, c1]]) {
            const pts = last && reach ? wallCol(w, p, q, ya, topI, n) : [wp(w, p, ya, n), wp(w, q, ya, n), wp(w, q, yb, n), wp(w, p, yb, n)];
            boardFace(b, pts, TILE.SPLIT, col, opts, (v) => Math.hypot(v.x - e0.x, v.z - e0.z) < 1e-4);
          }
        }
      }
    }
    // the casings round the openings and the windows' stools and aprons
    const cas = C(PINE_DARK), S = (uu, y, nn, hu, hy, hn, col = cas, grain = 'y') => b.box(wp(w, uu, y, nn), w.Uv, AY, w.Nv, hu, hy, hn, TILE.WOOD, col, { grain });
    for (const op of w.open) {
      const um = (op.u0 + op.u1) / 2, yb = op.door ? 0 : op.y0 - 0.06, cn = n - 0.011;
      S(op.u0 - 0.0375, (yb + op.y1 + 0.09) / 2, cn, 0.0375, (op.y1 + 0.09 - yb) / 2, 0.011);
      S(op.u1 + 0.0375, (yb + op.y1 + 0.09) / 2, cn, 0.0375, (op.y1 + 0.09 - yb) / 2, 0.011);
      S(um, op.y1 + 0.045, cn - 0.002, (op.u1 - op.u0) / 2 + 0.075, 0.045, 0.013, cas, 'x');
      if (!op.door) {
        S(um, op.y0 - 0.012, n - 0.03, (op.u1 - op.u0) / 2 + 0.09, 0.012, 0.035, tone(PINE_DARK, rng, 0.03), 'x');
        S(um, op.y0 - 0.075, cn, (op.u1 - op.u0) / 2 + 0.05, 0.05, 0.011, cas, 'x');
      }
    }
    // the baseboard, round the door
    const runs = w.open.some((op) => op.door) ? [[u0w, w.open[0].u0 - 0.075], [w.open[0].u1 + 0.075, u1w]] : [[u0w, u1w]];
    for (const [s0, s1] of runs) if (s1 - s0 > 0.05) S((s0 + s1) / 2, 0.06, n - 0.009, (s1 - s0) / 2, 0.06, 0.009, C(0x6e4c30), 'x');
  });
  // the floor: planks along the store, their ends staggered, every piece of them a quad or so a metre long, on a dark
  // subfloor (what shows in the gaps)
  b.face([V(-ST.iW, -0.012, -ST.iD), V(ST.iW, -0.012, -ST.iD), V(ST.iW, -0.012, ST.iD), V(-ST.iW, -0.012, ST.iD)], TILE.PLAIN, C(0x7c5f43), { ref: V(0, -1, 0) }); // (the gaps a shade under the boards: black, they broke into dashes down the room)
  for (let a = -ST.iW; a < ST.iW - 0.02;) {
    const w = Math.min(ST.iW - a, 0.15 + rng() * 0.05), a0 = a, a1 = a + w;
    let c = -ST.iD - rng() * 1.6;
    while (c < ST.iD) {
      const c0 = Math.max(-ST.iD, c), c1 = Math.min(ST.iD, c + 1.4 + rng() * 1.6), col = tone(FLOOR, rng, 0.1, 0.015), sh = [rng() * 4, rng() * 4];
      const k = Math.max(1, Math.ceil((c1 - c0) / 0.75));
      for (let j = 0; j < k; j++) {
        const s0 = c0 + ((c1 - c0) * j) / k, s1 = c0 + ((c1 - c0) * (j + 1)) / k;
        for (const [p, q] of [[a0, a0 + JOINT], [a0 + JOINT, a1]]) if (q > p + 1e-3) boardFace(b, [V(p, 0, s0), V(q, 0, s0), V(q, 0, s1), V(p, 0, s1)], TILE.WOOD, col, { ref: V(a, -1, s0), U: AZ, o: V(a0, 0, c0), shift: sh }, (v) => Math.abs(v.x - a0) < 1e-4);
      }
      c = c1;
    }
    a += w;
  }
  // the ceiling: boards along the store on the rafters, both slopes, in strips up the slope
  for (const s of [-1, 1]) {
    const strips = 4, col = tone(CEILING, rng, 0.04);
    for (let i = 0; i < strips; i++) {
      const aa = s * ST.iW * (1 - i / strips), ab = s * ST.iW * (1 - (i + 1) / strips);
      for (let c = -ST.iD; c < ST.iD - 1e-3; c += ST.iD / 4) {
        const c1 = Math.min(ST.iD, c + ST.iD / 4);
        b.face([V(aa, ceil(aa), c), V(ab, ceil(ab), c), V(ab, ceil(ab), c1), V(aa, ceil(aa), c1)], TILE.WOOD, col, { ref: V((aa + ab) / 2, ceil((aa + ab) / 2) + 1, c), U: AZ, o: V(0, 0, -ST.iD) });
      }
    }
    // the rafters under them, from the wall plate to the ridge beam
    const A0 = ST.iW - 0.02, A1 = 0.06, p0 = V(s * A0, ceil(A0), 0), p1 = V(s * A1, ceil(A1), 0), along = p1.clone().sub(p0), L = along.length(); along.normalize();
    const upv = AZ.clone().cross(along).normalize(); if (upv.y < 0) upv.negate();
    for (let c = -ST.iD + 0.32; c < ST.iD - 0.2; c += 0.61) {
      b.box(V((p0.x + p1.x) / 2, (p0.y + p1.y) / 2, c).addScaledVector(upv, -0.07), along, upv, AZ, L / 2, 0.07, 0.024, TILE.WOOD, tone(BEAM, rng, 0.04), { grain: 'x', endTile: TILE.END });
    }
    // the wall plate the rafters stand on
    sbox(b, s * (ST.iW - 0.09), s * ST.iW, ceil(ST.iW) - 0.16, ceil(ST.iW - 0.09), -ST.iD, ST.iD, TILE.WOOD, C(BEAM), { grain: 'z' });
  }
  sbox(b, -0.05, 0.05, ST.ridge - 0.025 - 0.22, ST.ridge - 0.02, -ST.iD, ST.iD, TILE.WOOD, C(BEAM), { grain: 'z' });
  for (const t of IN.ties) sbox(b, -ST.iW, ST.iW, IN.tieY[0], IN.tieY[1], t - 0.05, t + 0.05, TILE.WOOD, tone(BEAM, rng, 0.04), { grain: 'x', endTile: TILE.END });
  // a king post on each tie up to the ridge, a strut from its foot out to the rafters either side (over the canoe)
  for (const t of IN.ties) {
    sbox(b, -0.06, 0.06, IN.tieY[1], ST.ridge - 0.24, t - 0.05, t + 0.05, TILE.WOOD, tone(BEAM, rng, 0.04), { grain: 'y' });
    for (const s of [-1, 1]) {
      const p0 = V(s * 0.05, 3.08, t), p1 = V(s * 1.15, ceil(1.15) - 0.1, t), along = p1.clone().sub(p0), L = along.length(); along.normalize();
      const up = AZ.clone().cross(along).normalize(); if (up.y < 0) up.negate();
      b.box(p0.clone().add(p1).multiplyScalar(0.5), along, up, AZ, L / 2, 0.045, 0.04, TILE.WOOD, tone(BEAM, rng, 0.04), { grain: 'x' });
    }
  }
}

// --- the goods ------------------------------------------------------------------------------------------------
// a row of tins standing on a shelf: n of radius r and height h from c along b, at a (the front of the row)
// (from the door a tin is a few pixels and what lies between two of them less than one: side by side with nothing between,
// the lids half the label's colour, so a row holds still as you walk; at a finger apart and bright they crawled)
function tins(b, a, y, c, n, r, h, col, { step = 2.02, sides = 6, lid = TIN } = {}) {
  lid = col.clone().lerp(lid, 0.5);
  for (let i = 0; i < n; i++) { const cc = c + r + i * r * step; b.cyl(V(a, y, cc), V(a, y + h, cc), r, r, sides, TILE.PLAIN, col, { cap1: true, capTile: TILE.PLAIN, capCol: lid }); }
  return c + n * r * step;
}
// a carton standing at (a, y, c): w along b, d along a, h tall, turned a little
const carton = (b, a, y, c, w, d, h, col, yaw = 0) => placed(b, turned(a, y, c, yaw), (t) => t.box(V(0, h / 2, 0), AX, AY, AZ, d / 2, h / 2, w / 2, TILE.PLAIN, col, { grain: 'y', skip: ['-y'] }));
// a carton's own shade in its row
const inRow = (col, i) => col.clone().offsetHSL(0, 0, [0.03, -0.04, 0.01, -0.02][i % 4]);
// a sack of flour or rice: a soft block, its neck gathered and tied
function sack(b, a, y, c, w, d, h, col, rng) {
  placed(b, turned(a, y, c, (rng() - 0.5) * 0.3), (t) => {
    t.tube([V(0, 0, 0), V(0, h * 0.15, 0), V(0, h * 0.7, 0), V(0, h * 0.92, 0)], (q) => [0.5, 0.56, 0.5, 0.32][Math.min(3, Math.round(q * 3))] * Math.min(w, d), 7, TILE.CANVAS, col, { cap0: true, cap1: true });
    t.cyl(V(0, h * 0.9, 0), V(0, h * 1.02, 0), 0.03, 0.018, 5, TILE.CANVAS, col, { cap1: true, capTile: TILE.CANVAS });
    t.cyl(V(0, h * 0.89, 0), V(0, h * 0.92, 0), 0.034, 0.034, 6, TILE.ROPE, C(0xa08a62), {});
  });
}
// a tackle box: the tray in the base, the lid, a seam, a handle and its catch
function tackleBox(b, a, y, c, w, d, h, col) {
  sbox(b, a - d / 2, a + d / 2, y, y + h * 0.62, c - w / 2, c + w / 2, TILE.FIBRE, col, { grain: 'z', skip: ['-y'] });
  sbox(b, a - d / 2 + 0.004, a + d / 2 - 0.004, y + h * 0.62, y + h, c - w / 2 + 0.004, c + w / 2 - 0.004, TILE.FIBRE, col.clone().offsetHSL(0, 0, 0.03), { grain: 'z' });
  sbox(b, a - 0.012, a + 0.012, y + h, y + h + 0.025, c - w * 0.22, c + w * 0.22, TILE.FIBRE, C(0x2e2e2c), { grain: 'z' });
  sbox(b, a - d / 2 - 0.006, a - d / 2, y + h * 0.5, y + h * 0.72, c - 0.02, c + 0.02, TILE.METAL, C(0x8d8a84));
}
// What a shelf holds: groups of goods along it from c0 to c1, the front of them at a = ao (s: the way out of the
// shelf, +1 or -1 along a), on y0 with `room` up to the shelf above. kind: 'food' | 'tackle' | 'back'.
function shelfGoods(b, kind, level, s, y0, room, ao, depth, c0, c1, rng) {
  const A = (t) => ao - s * t; // t metres in from the shelf's front edge
  let c = c0 + 0.02 + rng() * 0.04;
  const label = () => C(LABELS[Math.floor(rng() * LABELS.length)]).offsetHSL(0, -0.05, (rng() - 0.5) * 0.06);
  const room0 = room - 0.02;
  while (c < c1 - 0.12) {
    const left = c1 - c, r = rng();
    let kindHere;
    if (kind === 'food') kindHere = level === 0 ? (r < 0.6 ? 'sack' : 'case') : level === 3 ? (r < 0.5 ? 'cartons' : 'tins-tall') : r < 0.5 ? 'tins' : r < 0.75 ? 'cartons' : 'jars';
    else if (kind === 'tackle') kindHere = level === 0 ? (r < 0.55 ? 'bucket' : 'case') : level === 1 ? 'tackle' : level === 2 ? (r < 0.6 ? 'spools' : 'smallbox') : (r < 0.5 ? 'smallbox' : 'cartons');
    else kindHere = r < 0.35 ? 'tins' : r < 0.7 ? 'cartons' : r < 0.85 ? 'jars' : 'smallbox';
    if (kindHere === 'sack') {
      const w = Math.min(left, 0.3 + rng() * 0.08), d = Math.min(depth - 0.04, 0.26), h = Math.min(room0, 0.26 + rng() * 0.06);
      sack(b, A(d / 2 + 0.02), y0, c + w / 2, w, d, h, tone([0xe0d8c0, 0xd6c9a4, 0xc9b98e, 0xe8e2d2][Math.floor(rng() * 4)], rng, 0.04), rng);
      c += w + 0.03;
    } else if (kindHere === 'case') {
      const w = Math.min(left, 0.3 + rng() * 0.1), d = Math.min(depth - 0.03, 0.24 + rng() * 0.06), h = Math.min(room0, 0.2 + rng() * 0.08);
      carton(b, A(d / 2 + 0.015), y0, c + w / 2, w, d, h, tone(0x9c7a52, rng, 0.06), (rng() - 0.5) * 0.08);
      if (room0 > h + 0.12 && rng() < 0.5) carton(b, A(d / 2 + 0.03), y0 + h, c + w / 2, w * 0.9, d * 0.9, Math.min(room0 - h, 0.14), tone(0x9c7a52, rng, 0.08), (rng() - 0.5) * 0.15);
      c += w + 0.03;
    } else if (kindHere === 'tins' || kindHere === 'tins-tall' || kindHere === 'jars') {
      const jar = kindHere === 'jars', rr = jar ? 0.04 : 0.033 + rng() * 0.01, h = Math.min(room0 - 0.01, jar ? 0.11 : kindHere === 'tins-tall' ? 0.15 : 0.1 + rng() * 0.03);
      const n = Math.max(1, Math.min(Math.floor((left - 0.02) / (rr * 2.15)), 3 + Math.floor(rng() * 5))), col = jar ? tone([0x8a4a2a, 0x6e3a2a, 0xa8823e][Math.floor(rng() * 3)], rng, 0.05) : label();
      const lid = jar ? C([0xc9a44e, 0x9a3b2e, 0xd8d0b8][Math.floor(rng() * 3)]) : TIN;
      tins(b, A(rr + 0.012), y0, c, n, rr, h, col, { lid });
      if (depth > 4 * rr + 0.05) tins(b, A(3 * rr + 0.03), y0, c + rr * 0.5, Math.max(1, n - 1), rr, h, col, { lid });
      if (!jar && room0 > 2 * h + 0.03 && rng() < 0.35) tins(b, A(rr + 0.012), y0 + h, c + rr, Math.max(1, n - 2), rr, h, col, { lid });
      c += n * rr * 2.15 + 0.03;
    } else if (kindHere === 'cartons' || kindHere === 'smallbox') {
      const small = kindHere === 'smallbox', col = label(), w = small ? 0.06 + rng() * 0.03 : 0.12 + rng() * 0.07, d = small ? 0.05 + rng() * 0.03 : 0.06 + rng() * 0.03;
      const h = Math.min(room0 - 0.01, small ? 0.08 + rng() * 0.05 : 0.17 + rng() * 0.1), n = Math.max(1, Math.min(Math.floor(left / (w + 0.012)), 2 + Math.floor(rng() * 4)));
      for (let i = 0; i < n; i++) {
        carton(b, A(d / 2 + 0.012), y0, c + w / 2 + i * w, w, d, h, inRow(col, i), (rng(), 0)); // (as the tins: in a row, none turned, told apart by a shade)
        if (depth > 2 * d + 0.06 && rng() < 0.6) carton(b, A(1.5 * d + 0.03), y0, c + w / 2 + i * w, w, d, h, inRow(col, i), (rng(), 0));
      }
      c += n * (w + 0.012) + 0.03;
    } else if (kindHere === 'tackle') {
      const w = Math.min(left, 0.34 + rng() * 0.06), d = Math.min(depth - 0.03, 0.19), h = Math.min(room0 - 0.04, 0.14 + rng() * 0.04);
      tackleBox(b, A(d / 2 + 0.015), y0, c + w / 2, w, d, h, tone([0x4b6b4a, 0x7c7d74, 0x6b4a32, 0xb8642e, 0x3f5a6a][Math.floor(rng() * 5)], rng, 0.04));
      c += w + 0.035;
    } else if (kindHere === 'bucket') {
      const rr = 0.11 + rng() * 0.02, h = Math.min(room0 - 0.03, 0.24), col = tone([0xc9c2a8, 0x6a8a5a, 0xb85a32][Math.floor(rng() * 3)], rng, 0.04), cc = c + rr;
      b.cyl(V(A(rr + 0.02), y0, cc), V(A(rr + 0.02), y0 + h, cc), rr * 0.92, rr, 9, TILE.FIBRE, col, { cap1: true, capTile: TILE.FIBRE, capCol: col.clone().offsetHSL(0, 0, -0.05) });
      const bail = []; for (let k = 0; k <= 8; k++) { const t = (k / 8) * Math.PI; bail.push(V(A(rr + 0.02), y0 + h + Math.sin(t) * 0.05, cc + Math.cos(t) * rr)); }
      b.tube(bail, 0.004, 3, TILE.METAL, C(0x8d8a84));
      c += 2 * rr + 0.04;
    } else if (kindHere === 'spools') {
      const n = Math.max(1, Math.min(Math.floor(left / 0.11), 4 + Math.floor(rng() * 5))), col = C([0x6f8a5a, 0xd8d4c8, 0x4c6178, 0xb8a04a][Math.floor(rng() * 4)]);
      for (let i = 0; i < n; i++) {
        const cc = c + 0.05 + i * 0.11;
        b.cyl(V(A(0.06), y0, cc), V(A(0.06), y0 + 0.05, cc), 0.05, 0.05, 8, TILE.PLAIN, C(0x2f2f2d), { cap1: true, capTile: TILE.PLAIN, capCol: col });
      }
      c += n * 0.11 + 0.03;
    }
    c += rng() * 0.03;
  }
}
// A double-sided shelf unit (a gondola) standing along the store at a: a kick base, the ends, a back down its middle,
// four shelves a side with a pale price strip on their edges, a top; the goods on every shelf. Its boards go in `occ`.
function gondola(b, g, kind, rng, occ) {
  const { a, b0, b1, d, h } = g, hd = d / 2, wood = () => tone(SHELF, rng, 0.04), lip = C(0xc2a47a); // (nearer the boards': a pale line there ran in steps along the whole shelf)
  sbox(b, a - hd + 0.04, a + hd - 0.04, 0, 0.1, b0 + 0.02, b1 - 0.02, TILE.WOOD, C(0x4a3b2e), { grain: 'z' });
  for (const e of [b0, b1 - 0.025]) sbox(b, a - hd, a + hd, 0, h, e, e + 0.025, TILE.WOOD, wood(), { grain: 'y', endTile: TILE.END });
  sbox(b, a - 0.012, a + 0.012, 0.1, h - 0.025, b0 + 0.025, b1 - 0.025, TILE.WOOD, tone(0x9b7450, rng, 0.04), { grain: 'z' });
  sbox(b, a - hd, a + hd, h - 0.025, h, b0, b1, TILE.WOOD, wood(), { grain: 'z' });
  occ.push(sobb(a - hd + 0.04, a + hd - 0.04, 0, 0.1, b0, b1), sobb(a - 0.012, a + 0.012, 0.1, h, b0, b1), sobb(a - hd, a + hd, 0, h, b0, b0 + 0.025), sobb(a - hd, a + hd, 0, h, b1 - 0.025, b1), sobb(a - hd, a + hd, h - 0.025, h, b0, b1));
  const levels = [0.1, 0.46, 0.82, 1.18];
  for (const s of [-1, 1]) {
    const ai = a + s * 0.012, ao = a + s * hd;
    levels.forEach((y, i) => {
      const yTop = y + 0.022, next = i < levels.length - 1 ? levels[i + 1] : h - 0.025;
      sbox(b, ai, ao, y, yTop, b0 + 0.025, b1 - 0.025, TILE.WOOD, wood(), { grain: 'z' });
      occ.push(sobb(ai, ao, y, yTop, b0, b1));
      sbox(b, ao, ao + s * 0.008, y + 0.002, y + 0.045, b0 + 0.025, b1 - 0.025, TILE.PLAIN, lip, { grain: 'z' });
      shelfGoods(b, kind, i, s, yTop, next - yTop, ao - s * 0.005, hd - 0.02, b0 + 0.03, b1 - 0.03, rng);
    });
  }
}
// the rack of rods at the front end of the tackle unit: a base with the butts in it, a rail, eight rods with their reels
function rodRack(b, g, rng, occ) {
  const c0 = g.b1, c1 = g.b1 + g.rack, wood = C(0x8a6440);
  sbox(b, g.a - 0.3, g.a + 0.3, 0, 0.12, c0, c1, TILE.WOOD, wood, { grain: 'x' });
  sbox(b, g.a - 0.3, g.a + 0.3, 1.0, 1.03, c1 - 0.06, c1 - 0.02, TILE.WOOD, wood, { grain: 'x' });
  for (const e of [-0.3, 0.27]) sbox(b, g.a + e, g.a + e + 0.03, 0.12, 1.03, c1 - 0.06, c1 - 0.02, TILE.WOOD, wood, { grain: 'y' });
  occ.push(sobb(g.a - 0.3, g.a + 0.3, 0, 0.12, c0, c1));
  for (let k = 0; k < 8; k++) {
    const a = g.a - 0.25 + k * 0.071, c = c0 + 0.09 + (rng() - 0.5) * 0.03, lean = (rng() - 0.5) * 0.05, top = 1.95 + rng() * 0.15;
    const p0 = V(a, 0.12, c), p1 = V(a + lean, top, c + 0.04 + rng() * 0.03), blank = C([0x2e2e30, 0x5a3a2a, 0x3d4a5a, 0x6a6a5a][k % 4]);
    b.cyl(p0, p1, 0.007, 0.0028, 4, TILE.PLAIN, blank.lerp(C(0x9a7048), 0.45), {}); // (darker, a rod came and went in dashes against the pine; thicker, its shadow crawls over the shelf end in a low sun)
    const g0 = p0.clone().lerp(p1, 0.02), g1 = p0.clone().lerp(p1, 0.17);
    b.cyl(g0, g1, 0.013, 0.012, 5, TILE.CANVAS, C(0xb39467), { cap0: true, capTile: TILE.CANVAS });
    const r0 = p0.clone().lerp(p1, 0.2);
    sbox(b, r0.x - 0.022, r0.x + 0.022, r0.y - 0.03, r0.y + 0.03, r0.z - 0.06, r0.z - 0.012, TILE.METAL, C(0x6d6a64));
  }
}
// a Duluth pack standing against the wall: the canvas body, the flap over its top, two leather straps with buckles
function duluth(b, a, y, c, col, rng, face = -1) {
  const w = 0.27, d = 0.12, h = 0.54, leather = C(0x5a3a24);
  placed(b, turned(a, y, c, face > 0 ? Math.PI : 0), (t) => {
    t.box(V(0, h / 2, 0), AX, AY, AZ, d, h / 2, w, TILE.CANVAS, col, { grain: 'y' });
    t.box(V(-d - 0.012, h - 0.12, 0), AX, AY, AZ, 0.014, 0.13, w - 0.01, TILE.CANVAS, col.clone().offsetHSL(0, 0, -0.03), { grain: 'z' });
    t.box(V(0, h + 0.012, 0), AX, AY, AZ, d + 0.02, 0.014, w + 0.005, TILE.CANVAS, col.clone().offsetHSL(0, 0, -0.03), { grain: 'z' });
    for (const z of [-0.12, 0.12]) {
      t.box(V(-d - 0.028, h - 0.2, z), AX, AY, AZ, 0.004, 0.17, 0.018, TILE.PLAIN, leather, { grain: 'y' });
      t.box(V(-d - 0.033, h - 0.33, z), AX, AY, AZ, 0.004, 0.02, 0.022, TILE.METAL, C(0x8a7a5a));
    }
  });
  void rng;
}
// a stuff sack lying along the shelf (a tent, a sleeping pad rolled): a cylinder with a cinched end
function rollBag(b, a, y, c, r, len, col) {
  b.cyl(V(a, y + r, c - len / 2), V(a, y + r, c + len / 2), r, r, 8, TILE.CANVAS, col, { cap0: true, cap1: true, capTile: TILE.CANVAS, capCol: col.clone().offsetHSL(0, 0, -0.04), phase: 0.4 });
  b.cyl(V(a, y + r, c + len / 2), V(a, y + r, c + len / 2 + 0.05), r * 0.5, 0.012, 6, TILE.CANVAS, col, {});
}
// the gear against the right wall: uprights, four shelves; packs and the food barrel low, tents and pads, the cook kits,
// the life jackets on top, two paddles on pegs above
function gearWall(b, rng, occ) {
  const g = IN.gear, wood = () => tone(SHELF, rng, 0.04), levels = [0.08, 0.72, 1.32, g.h - 0.025];
  for (const c of [g.b0, (g.b0 + g.b1) / 2, g.b1 - 0.03]) sbox(b, g.a0, g.a1, 0, g.h, c, c + 0.03, TILE.WOOD, wood(), { grain: 'y', endTile: TILE.END });
  for (const y of levels) { sbox(b, g.a0, g.a1, y, y + 0.025, g.b0, g.b1, TILE.WOOD, wood(), { grain: 'z' }); occ.push(sobb(g.a0, g.a1, y, y + 0.025, g.b0, g.b1)); }
  occ.push(sobb(g.a0, g.a1, 0, g.h, g.b0, g.b0 + 0.03), sobb(g.a0, g.a1, 0, g.h, g.b1 - 0.03, g.b1));
  const fa = g.a0 + 0.03; // the front of the shelves
  // the packs and the barrel
  duluth(b, g.a1 - 0.14, levels[0] + 0.025, g.b0 + 0.36, tone(0xb39a6a, rng, 0.04), rng);
  duluth(b, g.a1 - 0.14, levels[0] + 0.025, g.b0 + 0.95, tone(0x6b7350, rng, 0.04), rng);
  const bc = g.b1 - 0.3, ba = (g.a0 + g.a1) / 2 + 0.02, by = levels[0] + 0.025, blue = C(0x3d6a8a);
  b.cyl(V(ba, by, bc), V(ba, by + 0.56, bc), 0.19, 0.2, 12, TILE.FIBRE, blue, { cap1: true, capTile: TILE.FIBRE, capCol: blue.clone().offsetHSL(0, 0, -0.05) });
  b.cyl(V(ba, by + 0.5, bc), V(ba, by + 0.56, bc), 0.205, 0.205, 12, TILE.FIBRE, C(0x2c4e66), {});
  // tents and pads
  const y1 = levels[1] + 0.025;
  rollBag(b, g.a1 - 0.12, y1, g.b0 + 0.35, 0.095, 0.48, tone(0x5c7a55, rng, 0.04));
  rollBag(b, fa + 0.1, y1, g.b0 + 0.4, 0.085, 0.42, tone(0xd0902c, rng, 0.04));
  rollBag(b, g.a1 - 0.1, y1, g.b0 + 1.15, 0.075, 0.55, tone(0x56708a, rng, 0.04));
  rollBag(b, fa + 0.09, y1, g.b0 + 1.2, 0.075, 0.55, tone(0xb8a04a, rng, 0.04));
  rollBag(b, fa + 0.1, y1, g.b0 + 1.72, 0.09, 0.4, tone(0x8d4f45, rng, 0.04));
  // cook kits: nested pots with lids, fuel bottles, a coil of rope
  const y2 = levels[2] + 0.025, pot = C(0x8e8c86);
  for (const [c, r, h] of [[g.b0 + 0.2, 0.11, 0.12], [g.b0 + 0.48, 0.095, 0.1], [g.b0 + 0.74, 0.12, 0.13]]) {
    b.cyl(V(fa + r + 0.03, y2, c), V(fa + r + 0.03, y2 + h, c), r, r, 10, TILE.PLAIN, tone(0x8e8c86, rng, 0.05), { cap1: true, capTile: TILE.PLAIN, capCol: pot.clone().offsetHSL(0, 0, 0.05) });
    b.cyl(V(fa + r + 0.03, y2 + h, c), V(fa + r + 0.03, y2 + h + 0.02, c), 0.015, 0.015, 5, TILE.PLAIN, C(0x2c2a28), { cap1: true });
  }
  tins(b, fa + 0.05, y2, g.b0 + 1.0, 4, 0.035, 0.2, C(0xa8402e), { lid: C(0x9a9890) });
  const coil = []; for (let k = 0; k <= 40; k++) { const t = (k / 14) * Math.PI * 2, r = 0.12; coil.push(V(fa + 0.17 + Math.cos(t) * r, y2 + 0.012 + Math.floor(k / 14) * 0.02, g.b1 - 0.25 + Math.sin(t) * r)); }
  b.tube(coil, 0.011, 5, TILE.ROPE, C(0xc9b48a));
  // life jackets folded on top, in two stacks
  const y3 = levels[3] + 0.025;
  for (const [c, n] of [[g.b0 + 0.45, 4], [g.b0 + 1.45, 3]]) for (let k = 0; k < n; k++) {
    const col = tone([0xc4602e, 0xa8402e, 0xc9a23a, 0x3d5a6a][(k + n) % 4], rng, 0.04), yy = y3 + k * 0.065;
    placed(b, turned((g.a0 + g.a1) / 2 + 0.02, yy, c, (rng() - 0.5) * 0.15), (t) => t.box(V(0, 0.03, 0), AX, AY, AZ, 0.2, 0.03, 0.23, TILE.CANVAS, col, { grain: 'z' }));
  }
  // two paddles on pegs above, blades toward the back
  for (const [y, wood] of [[2.24, C(0xb0895a)], [2.46, C(0x9a7a50)]]) {
    const pb = new PropBuilder(); paddle(pb, mulberry32(Math.round(y * 100)), wood); const pg = pb.build();
    pg.applyMatrix4(new THREE.Matrix4().makeBasis(V(0, 0, -1), V(-1, 0, 0), V(0, 1, 0)).setPosition(ST.iW - 0.035, y, (g.b0 + g.b1) / 2));
    b.addBuilt(pg);
    for (const c of [-0.45, 0.35]) b.cyl(V(ST.iW, y - 0.03, (g.b0 + g.b1) / 2 + c), V(ST.iW - 0.07, y - 0.025, (g.b0 + g.b1) / 2 + c), 0.008, 0.008, 5, TILE.WOOD, C(0x6e4c30), { cap1: true });
  }
}
// the pegboard of lures on the left wall: the board in a pine frame, rows of hooks, a card on most with its lure
function lureWall(b, rng, occ) {
  const P = IN.pegs, x0 = -ST.iW, frame = C(PINE_DARK);
  sbox(b, x0, x0 + 0.012, P.y0, P.y1, P.b0, P.b1, TILE.PLAIN, C(0xb48e60), { grain: 'z' });
  for (const [c0, c1, y0, y1] of [[P.b0 - 0.04, P.b0, P.y0 - 0.04, P.y1 + 0.04], [P.b1, P.b1 + 0.04, P.y0 - 0.04, P.y1 + 0.04], [P.b0, P.b1, P.y1, P.y1 + 0.04], [P.b0, P.b1, P.y0 - 0.04, P.y0]]) sbox(b, x0, x0 + 0.025, y0, y1, c0, c1, TILE.WOOD, frame, { grain: c1 - c0 > 0.1 ? 'z' : 'y' });
  occ.push(sobb(x0, x0 + 0.012, P.y0, P.y1, P.b0, P.b1));
  const cards = [0xe8e2d0, 0xd9cfa8, 0xc9d3c8, 0xe0c890, 0xd8d8d0], lures = [[0xc23a2a, 0xe8e2d0], [0xc8c8c0, 0xc8c8c0], [0xc9a24a, 0xc9a24a], [0xb7c43a, 0x3a3a30], [0xd0702e, 0xd0702e], [0x2a2a2a, 0xc9a24a], [0xd8d2c0, 0x3d6a5a], [0x6a8a3a, 0xd0c040]];
  for (let y = P.y1 - 0.1; y > P.y0 + 0.2; y -= 0.235) for (let c = P.b0 + 0.13; c < P.b1 - 0.06; c += 0.235) {
    b.cyl(V(x0 + 0.012, y, c), V(x0 + 0.085, y + 0.012, c), 0.003, 0.003, 4, TILE.PLAIN, C(0x8a8780), {});
    if (rng() < 0.12) continue; // a bare hook, sold out
    const card = C(cards[Math.floor(rng() * cards.length)]), [l0, l1] = lures[Math.floor(rng() * lures.length)], cc = c + (rng() - 0.5) * 0.01, x1 = x0 + 0.055;
    for (let k = 0; k < (rng() < 0.5 ? 2 : 1); k++) {
      const xk = x1 + k * 0.012;
      sbox(b, xk, xk + 0.003, y - 0.145, y + 0.005, cc - 0.035, cc + 0.035, TILE.PLAIN, card, { grain: 'y' });
      sbox(b, xk + 0.003, xk + 0.012, y - 0.115, y - 0.07, cc - 0.012, cc + 0.012, TILE.PLAIN, C(l0), { grain: 'y' });
      sbox(b, xk + 0.003, xk + 0.011, y - 0.07, y - 0.035, cc - 0.01, cc + 0.01, TILE.PLAIN, C(l1), { grain: 'y' });
    }
  }
}
// The map table under the right-hand window: a pine table on square legs, its top's end grain, a stack of folded sheets
// at the door end and a pencil; the sheet spread on it is a texture of its own (mapSheetMaterial), laid on per store.
function mapTable(b, rng, occ) {
  const M = IN.maps, top = M.h, leg = C(0x6e4c30);
  sbox(b, M.a0, M.a1, top - 0.04, top, M.b0, M.b1, TILE.WOOD, tone(0x9a7650, rng, 0.04), { grain: 'z', endTile: TILE.END });
  for (const [a, c] of [[M.a0 + 0.06, M.b0 + 0.06], [M.a1 - 0.06, M.b0 + 0.06], [M.a0 + 0.06, M.b1 - 0.06], [M.a1 - 0.06, M.b1 - 0.06]]) sbox(b, a - 0.03, a + 0.03, 0, top - 0.04, c - 0.03, c + 0.03, TILE.WOOD, leg, { grain: 'y' });
  sbox(b, M.a0 + 0.06, M.a1 - 0.06, top - 0.13, top - 0.04, M.b0 + 0.04, M.b0 + 0.065, TILE.WOOD, leg, { grain: 'x' });
  sbox(b, M.a0 + 0.06, M.a1 - 0.06, top - 0.13, top - 0.04, M.b1 - 0.065, M.b1 - 0.04, TILE.WOOD, leg, { grain: 'x' });
  sbox(b, M.a0 + 0.04, M.a0 + 0.065, top - 0.13, top - 0.04, M.b0 + 0.06, M.b1 - 0.06, TILE.WOOD, leg, { grain: 'z' });
  sbox(b, M.a0 + 0.08, M.a1 - 0.08, 0.16, 0.18, M.b0 + 0.08, M.b1 - 0.08, TILE.WOOD, tone(0x7a5a3a, rng, 0.04), { grain: 'z' });
  // the folded sheets, each a little askew, and a bundle on the low shelf
  const cols = [0xe4dcc0, 0xd9d0b2, 0xe8e0c8, 0xdcd4ba, 0xe2d8bc];
  for (let k = 0; k < 5; k++) {
    const o = (rng() - 0.5) * 0.03, y = top + k * 0.009;
    sbox(b, M.a0 + 0.06 + o, M.a0 + 0.3 + o, y, y + 0.008, M.b1 - 0.3 - o, M.b1 - 0.07 - o, TILE.PLAIN, C(cols[k]), { grain: 'x' });
    sbox(b, M.a0 + 0.06 + o, M.a0 + 0.3 + o, y + 0.008, y + 0.0085, M.b1 - 0.3 - o, M.b1 - 0.26 - o, TILE.PLAIN, C(0x2d4f66), { grain: 'x' });
  }
  for (let k = 0; k < 3; k++) sbox(b, M.a0 + 0.14, M.a1 - 0.14, 0.18 + k * 0.012, 0.19 + k * 0.012, M.b0 + 0.2, M.b0 + 0.62, TILE.PLAIN, C(cols[k + 1]), { grain: 'x' });
  [0x8c3b2e, 0xd8c79c, 0x3f5c58].forEach((col, k) => {
    const y = 0.18 + k * 0.075, a1 = M.a1 - 0.12, c1 = M.b1 - 0.14, a0 = M.a0 + 0.12 + k * 0.012, c0 = M.b1 - 0.6;
    sbox(b, a0, a1, y, y + 0.07, c0, c1, TILE.CANVAS, tone(col, rng, 0.03), { grain: 'z' });
    for (const u of [0.18, 0.74]) sbox(b, a0 - 0.004, a1, y - 0.001, y + 0.074, c0 + u * (c1 - c0), c0 + (u + 0.09) * (c1 - c0), TILE.CANVAS, C(k === 1 ? 0x8c3b2e : 0xe2d6b4), { grain: 'z', skip: ['-y'] });
  });
  b.cyl(V(M.a1 - 0.12, top + 0.004, M.b0 + 0.12), V(M.a1 - 0.12, top + 0.004, M.b0 + 0.3), 0.004, 0.004, 6, TILE.PLAIN, C(0xd9a032), { cap0: true, cap1: true, capTile: TILE.PLAIN });
  occ.push(sobb(M.a0, M.a1, top - 0.04, top, M.b0, M.b1), sobb(M.a0 + 0.08, M.a1 - 0.08, 0.16, 0.18, M.b0 + 0.08, M.b1 - 0.08));
}
// the sheet spread on the map table: a Fisher-style sheet drawn once (lakes, shore lines, a few contours, the red
// portage rods and campsites, the neatline and its number), one material for every store (the cork board's program)
function mapSheetMaterial() {
  let m = signCache.get('maptable');
  if (m) return m;
  const W = 512, H = 820, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'), r = mulberry32(2424);
  x.fillStyle = '#ece4ca'; x.fillRect(0, 0, W, H);
  x.strokeStyle = 'rgba(150, 120, 80, .35)'; x.lineWidth = 1.2;
  for (let k = 0; k < 14; k++) { x.beginPath(); let px = 0, py = r() * H; x.moveTo(px, py); while (px < W) { px += 30 + r() * 30; py += (r() - 0.5) * 60; x.lineTo(px, py); } x.stroke(); }
  const lake = (cx, cy, rx, ry, n) => {
    x.beginPath();
    for (let i = 0; i <= n; i++) { const t = (i / n) * Math.PI * 2, w = 0.75 + r() * 0.45; const px = cx + Math.cos(t) * rx * w, py = cy + Math.sin(t) * ry * w; if (i === 0) x.moveTo(px, py); else x.lineTo(px, py); }
    x.closePath(); x.fillStyle = '#9cc2d6'; x.fill(); x.strokeStyle = '#2d4f66'; x.lineWidth = 2; x.stroke();
  };
  const lakes = [[150, 170, 110, 60, 22], [330, 290, 140, 70, 26], [140, 470, 90, 120, 24], [380, 560, 80, 50, 18], [250, 700, 160, 55, 24], [430, 120, 50, 40, 14], [70, 320, 40, 30, 12]];
  for (const l of lakes) lake(...l);
  x.setLineDash([7, 6]); x.strokeStyle = '#b4321f'; x.lineWidth = 3;
  for (const [a, b2, c2, d] of [[220, 210, 270, 250], [190, 380, 170, 410], [300, 360, 360, 520], [210, 560, 230, 660]]) { x.beginPath(); x.moveTo(a, b2); x.lineTo(c2, d); x.stroke(); }
  x.setLineDash([]); x.fillStyle = '#b4321f';
  for (const [a, b2] of [[120, 150], [290, 300], [160, 500], [390, 560], [260, 700], [420, 130]]) { x.beginPath(); x.arc(a, b2, 5, 0, 7); x.fill(); }
  x.strokeStyle = 'rgba(60, 40, 20, .25)'; x.lineWidth = 1;
  for (let gx = 0; gx <= W; gx += 128) { x.beginPath(); x.moveTo(gx, 0); x.lineTo(gx, H); x.stroke(); }
  for (let gy = 0; gy <= H; gy += 128) { x.beginPath(); x.moveTo(0, gy); x.lineTo(W, gy); x.stroke(); }
  x.strokeStyle = '#2a2016'; x.lineWidth = 6; x.strokeRect(14, 14, W - 28, H - 28);
  x.fillStyle = '#2a2016'; x.font = '600 34px Georgia, serif'; x.fillText('F-24', 32, H - 36);
  x.font = 'italic 22px Georgia, serif'; x.fillText('Lake One · Snowbank · Moose', 140, H - 38);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 16;
  m = makeToonMaterial({ vertexColors: false, map: tex, side: THREE.DoubleSide });
  signCache.set('maptable', m);
  return m;
}
// the cork board's frame inside the door, on the right wall (the cork, the notices on it, is a texture of its own)
function boardFrame(b) {
  const B = IN.board, x1 = ST.iW, f = C(PINE_DARK);
  for (const [c0, c1, y0, y1] of [[B.b0 - 0.05, B.b0, B.y0 - 0.05, B.y1 + 0.05], [B.b1, B.b1 + 0.05, B.y0 - 0.05, B.y1 + 0.05], [B.b0, B.b1, B.y1, B.y1 + 0.05], [B.b0, B.b1, B.y0 - 0.05, B.y0]]) sbox(b, x1 - 0.03, x1, y0, y1, c0, c1, TILE.WOOD, f, { grain: c1 - c0 > 0.1 ? 'z' : 'y' });
  sbox(b, x1 - 0.012, x1, B.y0, B.y1, B.b0, B.b1, TILE.PLAIN, C(0x8a6440), { grain: 'z' }); // behind the cork
  sbox(b, x1 - 0.07, x1, B.y0 - 0.07, B.y0 - 0.05, B.b0, B.b1, TILE.WOOD, f, { grain: 'z' }); // a ledge for the pencil
  b.cyl(V(x1 - 0.045, B.y0 - 0.044, B.b0 + 0.2), V(x1 - 0.045, B.y0 - 0.044, B.b0 + 0.36), 0.004, 0.004, 5, TILE.PLAIN, C(0xc9a23a), { cap0: true, cap1: true });
}
// the counter across the back: a beadboard front on a kick, an end, a worn top, a shelf on the keeper's side; on it the
// till, a bell, a jar of jerky, the permits, a rack of map sheets; the shelves on the back wall behind
function counter(b, rng, occ) {
  const K = IN.counter, top = K.h, stain = 0x7c4a30;
  for (let a = K.a0 + 0.03; a < K.a1 - 0.01; a += 0.09) {
    const a1 = Math.min(K.a1, a + 0.09);
    const col = tone(stain, rng, 0.06, 0.01), opts = { ref: V(a, 0.5, K.b0), U: AY, o: V(a, 0, K.b1), shift: [rng() * 3, rng() * 3] };
    for (const [p, q] of [[a, Math.min(a1, a + 0.03)], [a + 0.03, a1]]) if (q > p + 1e-3) boardFace(b, [V(p, 0.1, K.b1), V(q, 0.1, K.b1), V(q, top - 0.045, K.b1), V(p, top - 0.045, K.b1)], TILE.WOOD, col, opts, (v) => Math.abs(v.x - a) < 1e-4);
  }
  sbox(b, K.a0 + 0.03, K.a1, 0, 0.1, K.b1 - 0.05, K.b1 - 0.04, TILE.WOOD, C(0x3a2a20), { grain: 'x' });
  sbox(b, K.a0, K.a0 + 0.03, 0, top - 0.045, K.b0, K.b1, TILE.WOOD, tone(stain, rng, 0.04), { grain: 'y' });
  sbox(b, K.a0 - 0.04, K.a1, top - 0.045, top, K.b0 - 0.02, K.b1 + 0.05, TILE.WOOD, C(0xc69a5e), { grain: 'x', endTile: TILE.END });
  sbox(b, K.a0 + 0.03, K.a1, 0.36, 0.38, K.b0, K.b1 - 0.02, TILE.WOOD, tone(stain, rng, 0.04), { grain: 'x' });
  occ.push(sobb(K.a0, K.a1, 0, top, K.b1 - 0.05, K.b1), sobb(K.a0 - 0.04, K.a1, top - 0.045, top, K.b0, K.b1 + 0.05), sobb(K.a0 + 0.03, K.a1, 0.36, 0.38, K.b0, K.b1));
  for (let a = K.a0 + 0.2; a < K.a1 - 0.25; a += 0.32 + rng() * 0.25) carton(b, a, 0.38, K.b0 + 0.18, 0.24 + rng() * 0.08, 0.2 + rng() * 0.08, 0.1 + rng() * 0.2, tone(0x9c7a52, rng, 0.06), (rng() - 0.5) * 0.12);
  // the till: a body, the sloped keys, the drawer, a little sign on top
  const ta = 2.05, tc = (K.b0 + K.b1) / 2;
  sbox(b, ta - 0.19, ta + 0.19, top, top + 0.16, tc - 0.18, tc + 0.12, TILE.PLAIN, C(0x4a5a50));
  sbox(b, ta - 0.195, ta + 0.195, top + 0.045, top + 0.06, tc - 0.185, tc + 0.125, TILE.PLAIN, C(BRASS));
  placed(b, new THREE.Matrix4().makeRotationX(-0.5).setPosition(ta, top + 0.15, tc + 0.12), (t) => t.box(V(0, 0, 0.07), AX, AY, AZ, 0.18, 0.03, 0.08, TILE.METAL, C(0x6e6a62)));
  sbox(b, ta - 0.17, ta + 0.17, top + 0.16, top + 0.27, tc - 0.16, tc - 0.08, TILE.PLAIN, C(0x4a5a50));
  sbox(b, ta - 0.1, ta + 0.1, top + 0.18, top + 0.25, tc - 0.08, tc - 0.075, TILE.PLAIN, C(0xd8cfa8));
  // the bell, a jar of jerky, the permits, the map sheets in a rack
  b.cyl(V(0.35, top, tc + 0.12), V(0.35, top + 0.012, tc + 0.12), 0.045, 0.045, 8, TILE.WOOD, C(0x3a2a20), { cap1: true });
  b.cyl(V(0.35, top + 0.012, tc + 0.12), V(0.35, top + 0.055, tc + 0.12), 0.04, 0.012, 8, TILE.PLAIN, C(0xc9a44e), { cap1: true, capTile: TILE.PLAIN });
  b.cyl(V(0.9, top, tc), V(0.9, top + 0.22, tc), 0.075, 0.075, 10, TILE.PLAIN, C(0x7a4a2a), { cap1: true, capTile: TILE.PLAIN, capCol: C(0x6a6a62) });
  sbox(b, 1.25, 1.47, top, top + 0.025, tc - 0.05, tc + 0.11, TILE.PLAIN, C(0xe6e0cc), { grain: 'x' });
  sbox(b, 1.29, 1.31, top + 0.025, top + 0.03, tc - 0.02, tc + 0.12, TILE.PLAIN, C(0x2a3a5a), { grain: 'z' });
  sbox(b, -0.48, -0.12, top, top + 0.03, tc - 0.1, tc + 0.1, TILE.WOOD, C(0x5a3a24), { grain: 'x' });
  for (let k = 0; k < 4; k++) placed(b, new THREE.Matrix4().makeRotationX(-0.25).setPosition(-0.42 + k * 0.085, top + 0.03, tc), (t) => t.box(V(0, 0.11, 0), AX, AY, AZ, 0.0415, 0.11, 0.006, TILE.PLAIN, C([0xd8d4b8, 0xb9c9b0, 0xd9c79a, 0xc9d3c8][k]), { grain: 'y' }));
  // the coffee urn and its mugs at the far end, a pie under way by the bell
  const ua = 2.6, steel = C(0xb9bbb6), pot = C(0x35363a);
  b.cyl(V(ua, top, tc), V(ua, top + 0.05, tc), 0.1, 0.1, 12, TILE.PLAIN, pot, { cap1: true, capTile: TILE.PLAIN });
  b.cyl(V(ua, top + 0.05, tc), V(ua, top + 0.34, tc), 0.092, 0.092, 14, TILE.PLAIN, steel, {});
  b.cyl(V(ua, top + 0.34, tc), V(ua, top + 0.39, tc), 0.096, 0.05, 14, TILE.PLAIN, steel.clone().offsetHSL(0, 0, 0.04), { cap1: true, capTile: TILE.PLAIN });
  b.cyl(V(ua, top + 0.39, tc), V(ua, top + 0.415, tc), 0.018, 0.018, 6, TILE.PLAIN, pot, { cap1: true, capTile: TILE.PLAIN });
  b.cyl(V(ua, top + 0.1, tc + 0.09), V(ua, top + 0.1, tc + 0.14), 0.012, 0.012, 6, TILE.PLAIN, pot, { cap1: true, capTile: TILE.PLAIN });
  [[2.42, 0.17, 0x3f5c58], [2.52, 0.24, 0xe2d6b4], [2.66, 0.22, 0xb0402e]].forEach(([a, dc, col]) => {
    b.cyl(V(a, top, tc + dc), V(a, top + 0.085, tc + dc), 0.036, 0.04, 9, TILE.PLAIN, C(col), { cap1: true, capTile: TILE.PLAIN, capCol: C(0x3a2418) });
    sbox(b, a + 0.036, a + 0.062, top + 0.02, top + 0.065, tc + dc - 0.006, tc + dc + 0.006, TILE.PLAIN, C(col));
  });
  b.cyl(V(0.62, top, tc + 0.02), V(0.62, top + 0.035, tc + 0.02), 0.1, 0.13, 14, TILE.PLAIN, steel, {});
  b.cyl(V(0.62, top + 0.034, tc + 0.02), V(0.62, top + 0.055, tc + 0.02), 0.13, 0.09, 14, TILE.PLAIN, C(0xc98f4e), { cap1: true, capTile: TILE.PLAIN, capCol: C(0xd6a05c) });
  // the shelves on the back wall behind the keeper, on brackets
  const B = IN.back;
  for (const y of [1.05, 1.45, 1.85]) {
    sbox(b, B.a0, B.a1, y, y + 0.022, B.b0, B.b1, TILE.WOOD, tone(SHELF, rng, 0.04), { grain: 'x' });
    occ.push(sobb(B.a0, B.a1, y, y + 0.022, B.b0, B.b1));
    for (const a of [B.a0 + 0.15, (B.a0 + B.a1) / 2, B.a1 - 0.15]) sbox(b, a - 0.012, a + 0.012, y - 0.16, y, B.b0, B.b0 + 0.2, TILE.WOOD, C(0x6e4c30), { grain: 'y' });
    backGoods(b, y + 0.022, 0.36, rng);
  }
}
// what is on the back wall's shelves: along a, the front at b = IN.back.b1
function backGoods(b, y0, room, rng) {
  const B = IN.back;
  let a = B.a0 + 0.04 + rng() * 0.05;
  while (a < B.a1 - 0.12) {
    const r = rng(), col = C(LABELS[Math.floor(rng() * LABELS.length)]);
    if (r < 0.35) { const n = 3 + Math.floor(rng() * 4), rr = 0.035; for (let i = 0; i < n; i++) b.cyl(V(a + rr + i * 0.0705, y0, B.b1 - 0.06), V(a + rr + i * 0.0705, y0 + 0.11, B.b1 - 0.06), rr, rr, 6, TILE.PLAIN, col, { cap1: true, capTile: TILE.PLAIN, capCol: col.clone().lerp(TIN, 0.5) }); a += n * 0.075 + 0.04; }
    else if (r < 0.7) { const n = 2 + Math.floor(rng() * 3), w = 0.11 + rng() * 0.06, h = Math.min(room - 0.04, 0.16 + rng() * 0.12); for (let i = 0; i < n; i++) carton(b, a + w / 2 + i * w, y0, B.b1 - 0.06, 0.07, w, h, inRow(col, i), (rng(), 0)); a += n * (w + 0.012) + 0.04; }
    else if (r < 0.85) { for (let i = 0; i < 5; i++) sbox(b, a, a + 0.24, y0 + i * 0.012, y0 + i * 0.012 + 0.01, B.b1 - 0.22, B.b1 - 0.02, TILE.PLAIN, C([0xd8d4b8, 0xb9c9b0, 0xd9c79a][i % 3]), { grain: 'x' }); a += 0.3; }
    else { sbox(b, a, a + 0.3, y0, y0 + 0.17, B.b1 - 0.2, B.b1 - 0.04, TILE.WOOD, C(0x5a3a24), { grain: 'x' }); b.cyl(V(a + 0.08, y0 + 0.09, B.b1 - 0.04), V(a + 0.08, y0 + 0.09, B.b1 - 0.032), 0.035, 0.035, 8, TILE.PLAIN, C(0xd8cfa8), { cap1: true, capTile: TILE.PLAIN }); a += 0.36; }
  }
}
// the stove in the back corner: a slate hearth, a box stove on legs with its door to the room and a kettle on it, the
// pipe up through the roof, a sheet of iron on the wall behind, a box of split wood, a chair pulled up to it
function stoveCorner(b, rng, occ) {
  const s = IN.stove, iron = C(0x3d3934), IRONT = TILE.PLAIN;
  sbox(b, -ST.iW, -1.45, 0, 0.03, -ST.iD, -2.05, TILE.STONE, C(0x8b857c), { grain: 'x' });
  sbox(b, s.a0, s.a1, s.y0, s.y1, s.b0, s.b1, IRONT, iron, { grain: 'x' });
  sbox(b, s.a0 - 0.02, s.a1 + 0.02, s.y1, s.y1 + 0.02, s.b0 - 0.02, s.b1 + 0.02, IRONT, iron.clone().offsetHSL(0, 0, -0.03), { grain: 'x' });
  for (const [a, c] of [[s.a0 + 0.04, s.b0 + 0.04], [s.a1 - 0.04, s.b0 + 0.04], [s.a0 + 0.04, s.b1 - 0.04], [s.a1 - 0.04, s.b1 - 0.04]]) sbox(b, a - 0.02, a + 0.02, 0.03, s.y0, c - 0.02, c + 0.02, IRONT, iron, { grain: 'y' });
  const mid = (s.b0 + s.b1) / 2;
  sbox(b, s.a1, s.a1 + 0.012, s.y0 + 0.07, s.y1 - 0.08, mid - 0.17, mid + 0.17, IRONT, C(0x2b2825), { grain: 'z' });
  sbox(b, s.a1 + 0.012, s.a1 + 0.04, s.y0 + 0.2, s.y0 + 0.23, mid + 0.08, mid + 0.14, TILE.METAL, C(0x6a6660));
  occ.push(sobb(s.a0, s.a1, s.y0, s.y1, s.b0, s.b1));
  const [pa, pb] = s.pipe;
  b.cyl(V(pa, s.y1 + 0.02, pb), V(pa, ceil(pa) + 0.01, pb), 0.075, 0.075, 10, IRONT, iron, {});
  b.cyl(V(pa, ceil(pa) - 0.02, pb), V(pa, ceil(pa), pb), 0.13, 0.13, 10, IRONT, C(0x4a4640), { cap0: true, capTile: TILE.METAL });
  // the kettle
  const ka = s.a1 - 0.18, kc = s.b1 - 0.14, ky = s.y1 + 0.02;
  b.cyl(V(ka, ky, kc), V(ka, ky + 0.11, kc), 0.1, 0.085, 10, TILE.PLAIN, C(0x3d5a6a), { cap1: true, capTile: TILE.PLAIN });
  b.tube([V(ka + 0.07, ky + 0.04, kc), V(ka + 0.13, ky + 0.09, kc), V(ka + 0.16, ky + 0.12, kc)], 0.014, 5, TILE.PLAIN, C(0x3d5a6a));
  const hd = []; for (let k = 0; k <= 8; k++) { const t = (k / 8) * Math.PI; hd.push(V(ka + Math.cos(t) * 0.07, ky + 0.11 + Math.sin(t) * 0.08, kc)); }
  b.tube(hd, 0.006, 4, TILE.PLAIN, C(0x2a2826));
  // the chimney's stone on the wall behind it, from the hearth to the plate, and a pine shelf across it
  fieldstone(b, V(-ST.iW + 0.02, 0, -2.1), AZ.clone().negate(), AY, AX, 1.5, 2.52, rng);
  sbox(b, -ST.iW, -ST.iW + 0.02, 0, 2.52, -2.1, -2.08, TILE.STONE, C(FIELD)); sbox(b, -ST.iW, -ST.iW + 0.02, 0, 2.52, -3.62, -3.6, TILE.STONE, C(FIELD));
  sbox(b, -ST.iW, -ST.iW + 0.19, 1.5, 1.56, -3.55, -2.15, TILE.WOOD, C(BEAM), { grain: 'z', endTile: TILE.END });
  b.cyl(V(-ST.iW + 0.1, 1.56, -3.35), V(-ST.iW + 0.1, 1.72, -3.35), 0.05, 0.04, 9, TILE.PLAIN, C(0x3f5c58), { cap1: true, capTile: TILE.PLAIN });
  b.cyl(V(-ST.iW + 0.1, 1.56, -3.2), V(-ST.iW + 0.1, 1.66, -3.2), 0.04, 0.04, 9, TILE.PLAIN, C(0xb0402e), { cap1: true, capTile: TILE.PLAIN, capCol: TIN });
  // the wood box with split wood in it
  const w = IN.wood, bw = C(0x7a5a3a);
  sbox(b, w.a0, w.a1, 0, 0.42, w.b0, w.b0 + 0.02, TILE.WOOD, bw, { grain: 'x' });
  sbox(b, w.a0, w.a1, 0, 0.42, w.b1 - 0.02, w.b1, TILE.WOOD, bw, { grain: 'x' });
  for (const a of [w.a0, w.a1 - 0.02]) sbox(b, a, a + 0.02, 0, 0.42, w.b0, w.b1, TILE.WOOD, bw, { grain: 'z' });
  sbox(b, w.a0, w.a1, 0, 0.03, w.b0, w.b1, TILE.WOOD, bw, { grain: 'x' });
  occ.push(sobb(w.a0, w.a1, 0, 0.42, w.b0, w.b1));
  for (let k = 0; k < 7; k++) {
    const a = w.a0 + 0.07 + (k % 3) * 0.12 + (rng() - 0.5) * 0.02, y = 0.08 + Math.floor(k / 3) * 0.1, r = 0.045 + rng() * 0.01;
    b.cyl(V(a, y + r * 0.6, w.b0 + 0.04), V(a + (rng() - 0.5) * 0.04, y + r * 0.6, w.b1 - 0.04), r, r * 0.95, 6, TILE.BARK, tone(0x6a5440, rng, 0.08), { arc: [Math.PI * 0.1, Math.PI * 1.9], cap0: true, cap1: true, capCol: C(0xc9b28e) });
  }
  // a chair by it, turned to the fire
  placed(b, turned(IN.chair.a, 0, IN.chair.b, 0.35), (t) => chair(t, rng));
}
// a plain kitchen chair in its own frame, facing -x (the seat's front at -x), the floor at y = 0
function chair(t, rng) {
  const wood = tone(0x8a5c38, rng, 0.04), r = 0.2;
  t.box(V(0, 0.45, 0), AX, AY, AZ, r, 0.02, r, TILE.WOOD, wood, { grain: 'x' });
  for (const [x, z] of [[-r + 0.03, -r + 0.03], [-r + 0.03, r - 0.03], [r - 0.03, -r + 0.03], [r - 0.03, r - 0.03]]) t.box(V(x, 0.215, z), AX, AY, AZ, 0.016, 0.215, 0.016, TILE.WOOD, wood, { grain: 'y' });
  for (const z of [-r + 0.03, r - 0.03]) t.box(V(r - 0.03, 0.7, z), AX, AY, AZ, 0.016, 0.23, 0.016, TILE.WOOD, wood, { grain: 'y' });
  for (const y of [0.62, 0.78, 0.9]) t.box(V(r - 0.03, y, 0), AX, AY, AZ, 0.012, 0.03, r - 0.02, TILE.WOOD, wood, { grain: 'z' });
  t.box(V(0, 0.16, 0), AX, AY, AZ, r - 0.04, 0.01, 0.012, TILE.WOOD, wood, { grain: 'x' });
}
// up in the roof: a canoe upside down on the tie beams; the lamp on its cord from the ridge beam, an enamel shade over
// a bulb (the light sits just under it, so the shade's inside and the bulb glow)
function overhead(b, rng, occ) {
  const u = Math.abs(IN.ties[0]) / (HULL_LENGTH / 2), gw = hullProfile(u).g + 0.02;
  const g = hullGeo(C(0xb7834a), C(0x8a6440), C(0xc9b48a));
  g.applyMatrix4(new THREE.Matrix4().makeRotationY(-Math.PI / 2).multiply(new THREE.Matrix4().makeRotationX(Math.PI)).setPosition(IN.canoe.a, IN.tieY[1] + gw, 0));
  b.addBuilt(g);
  occ.push(obb(V(IN.canoe.a, IN.tieY[1] + 0.3, 0), AX, AY, AZ, 0.45, 0.3, 2.3));
  const L = IN.lamp, sTop = L.y + 0.2, sBot = L.y + 0.06, green = C(0x3f5a46), white = C(0xece6d6);
  countryFrame(b); pike(b);
  b.cyl(V(L.a, ST.ridge - 0.25, L.b), V(L.a, sTop + 0.04, L.b), 0.0075, 0.0075, 4, TILE.PLAIN, C(0x5a4636), {});
  b.cyl(V(L.a, sTop, L.b), V(L.a, sTop + 0.05, L.b), 0.03, 0.025, 8, TILE.PLAIN, green, { cap1: true, capTile: TILE.PLAIN });
  const sides = 14, ring = (y, r) => Array.from({ length: sides + 1 }, (_, i) => { const t = (i / sides) * Math.PI * 2; return V(L.a + Math.cos(t) * r, y, L.b + Math.sin(t) * r); });
  const top = ring(sTop, 0.05), bot = ring(sBot, 0.21), lip = ring(sBot - 0.03, 0.216); // (a rim two fingers deep: at one it came and went across the room)
  for (let i = 0; i < sides; i++) {
    const out = V(L.a, sTop - 1, L.b);
    b.face([top[i], top[i + 1], bot[i + 1], bot[i]], TILE.PLAIN, green, { ref: V(L.a, sTop - 0.4, L.b) });
    b.face([top[i], top[i + 1], bot[i + 1], bot[i]], TILE.PLAIN, white, { ref: V(L.a + Math.cos((i + 0.5) / sides * 6.283) * 0.5, sTop + 0.2, L.b + Math.sin((i + 0.5) / sides * 6.283) * 0.5) });
    b.face([bot[i], bot[i + 1], lip[i + 1], lip[i]], TILE.PLAIN, green, { ref: out });
  }
  b.cyl(V(L.a, sTop - 0.02, L.b), V(L.a, L.y + 0.04, L.b), 0.016, 0.016, 6, TILE.PLAIN, C(0x8a8780), {});
  b.cyl(V(L.a, L.y + 0.075, L.b), V(L.a, L.y + 0.025, L.b), 0.03, 0.034, 8, TILE.PLAIN, C(0xfff2d0), { cap1: true, capTile: TILE.PLAIN, capCol: C(0xfff6e0) });
  void rng;
}
// the frame of the big map of the country, up on the back wall over the permits (the map itself: signsGeometry)
const COUNTRY = { a0: 0.2, a1: 1.52, y0: 2.66, y1: 3.42 }; // (beside the king posts, as you see it from the door)
function countryFrame(b) {
  const M = COUNTRY, c = -ST.iD, w = C(BEAM), t = 0.06;
  for (const [a0, a1, y0, y1] of [[M.a0 - t, M.a0, M.y0 - t, M.y1 + t], [M.a1, M.a1 + t, M.y0 - t, M.y1 + t], [M.a0, M.a1, M.y1, M.y1 + t], [M.a0, M.a1, M.y0 - t, M.y0]]) sbox(b, a0, a1, y0, y1, c, c + 0.04, TILE.WOOD, w, { grain: a1 - a0 > 0.1 ? 'x' : 'y' });
  sbox(b, M.a0, M.a1, M.y0, M.y1, c, c + 0.012, TILE.PLAIN, C(0xd8cda4));
}
// a northern pike on its board, on the back wall by the stove
function pike(b) {
  const a = -1.42, y = 2.2, c = -ST.iD;
  sbox(b, a - 0.52, a + 0.52, y - 0.14, y + 0.14, c, c + 0.025, TILE.WOOD, C(BEAM), { grain: 'x' });
  const t = new PropBuilder(), green = C(0x6a7a4c), pale = C(0xcfc79a);
  const at = (u) => V(-0.44 + 0.84 * u, 0.02 * Math.sin(u * 3), 0), R0 = (u) => (u < 0.22 ? 0.022 + u * 0.2 : u < 0.7 ? 0.066 : 0.066 - (u - 0.7) * 0.15);
  t.tube(Array.from({ length: 11 }, (_, i) => at(i / 10)), R0, 10, TILE.PLAIN, green, { cap0: true, cap1: true });
  const fin = (pts) => { for (const s of [-1, 1]) t.face(pts.map(([u, v]) => V(u, v, s * 0.004)), TILE.PLAIN, C(0x8a5a34), { ref: V(0, 0, -s) }); };
  fin([[0.38, 0], [0.5, 0.1], [0.46, 0], [0.5, -0.1]]); fin([[0.2, 0.05], [0.26, 0.13], [0.33, 0.1], [0.32, 0.03]]); fin([[0.2, -0.04], [0.26, -0.12], [0.33, -0.09], [0.32, -0.03]]); fin([[-0.02, -0.05], [0.04, -0.11], [0.08, -0.05]]);
  t.box(V(-0.02, -0.045, 0.045), AX, AY, AZ, 0.32, 0.014, 0.012, TILE.PLAIN, pale);
  t.cyl(V(-0.33, 0.022, 0.028), V(-0.33, 0.022, 0.046), 0.009, 0.009, 6, TILE.PLAIN, C(0x1c1a16), { cap1: true, capTile: TILE.PLAIN });
  b.addBuilt(t.build().applyMatrix4(new THREE.Matrix4().makeScale(1, 1, 0.62).setPosition(a, y, c + 0.055)));
}
// the boards the painted signs are on (the letters are a texture of their own, per store): the shelf units' headers
// stand on two posts on their tops; the others are on the walls and the gear's top shelf
function signBoards(b) {
  const wood = C(BEAM);
  for (const g of [IN.food, IN.tackle]) {
    const c = (g.b0 + g.b1) / 2;
    sbox(b, g.a - 0.012, g.a + 0.012, g.h + 0.02, g.h + 0.26, c - 0.58, c + 0.58, TILE.WOOD, wood, { grain: 'z' });
    for (const e of [-0.45, 0.45]) sbox(b, g.a - 0.015, g.a + 0.015, g.h, g.h + 0.05, c + e - 0.015, c + e + 0.015, TILE.WOOD, wood, { grain: 'y' });
  }
  for (const S of SIGNS) {
    if (S.text === 'GROCERIES' || S.text === 'TACKLE & BAIT') continue;
    const [na, nb] = S.n, hw = S.w / 2 + 0.03, hh = S.h / 2 + 0.03, d = 0.012, ca = S.a - na * d, cb = S.b - nb * d;
    sbox(b, ca - (na ? d : hw), ca + (na ? d : hw), S.y - hh, S.y + hh, cb - (nb ? d : hw), cb + (nb ? d : hw), TILE.WOOD, wood, { grain: na ? 'z' : 'x' });
  }
}
// the door, open into the store against the front wall; the rag rug inside it; paddles leaning on a rail by the door
function doorway(b, rng) {
  const D = DOOR, w = D.a1 - D.a0 - 0.03, h = D.y1 - 0.01, th = 0.045, ang = 1.62, hx = D.a0 + 0.02, hz = ST.iD - 0.03;
  const dir = V(Math.cos(ang), 0, -Math.sin(ang)), nrm = V(dir.z, 0, -dir.x);
  b.role = ROLE.DOOR;
  const P = (s, y, n) => V(hx + dir.x * s + nrm.x * n, y, hz + dir.z * s + nrm.z * n), dc = C(DEF_LOOK.door);
  b.box(P(w / 2, h / 2 + 0.005, 0), dir, AY, nrm, w / 2, h / 2, th / 2, TILE.PAINT, dc, { grain: 'y' });
  for (const n of [-1, 1]) {
    for (const [s, hs] of [[0.06, 0.05], [w - 0.06, 0.05]]) b.box(P(s, h / 2, n * (th / 2 + 0.006)), dir, AY, nrm, hs, h / 2 - 0.01, 0.006, TILE.PAINT, dc, { grain: 'y' });
    for (const y of [0.09, 0.98, h - 0.08]) b.box(P(w / 2, y, n * (th / 2 + 0.006)), dir, AY, nrm, w / 2 - 0.11, 0.06, 0.006, TILE.PAINT, dc, { grain: 'x' });
    b.box(P(w - 0.12, 1.0, n * (th / 2 + 0.03)), dir, AY, nrm, 0.02, 0.02, 0.025, TILE.METAL, C(0x8a7a5a));
  }
  b.role = ROLE.FIX;
  { // the braided rug inside it: an oval of rings, each beside the next (none over another, so nothing fights)
    const rc = ST.iD - 0.635, ha = 0.62, hc = 0.515, rings = [[1, 0x8c3b2e], [0.8, 0xd8c79c], [0.62, 0x3f5c58], [0.4, 0x8c3b2e], [0, 0]], n = 24;
    const P = (k, q) => V(DOOR.a + Math.cos((k / n) * 6.28319) * ha * q, 0.012, rc + Math.sin((k / n) * 6.28319) * hc * q);
    for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < n; k++) {
      const [q0, col] = rings[i], q1 = rings[i + 1][0], pts = q1 ? [P(k, q0), P(k + 1, q0), P(k + 1, q1), P(k, q1)] : [P(k, q0), P(k + 1, q0), V(DOOR.a, 0.012, rc)];
      b.face(pts, TILE.ROPE, C(col), { ref: V(DOOR.a, -1, rc), U: V(-Math.sin(((k + 0.5) / n) * 6.28319), 0, Math.cos(((k + 0.5) / n) * 6.28319)) });
      if (!i) b.face([P(k, 1), P(k + 1, 1), P(k + 1, 1).setY(0), P(k, 1).setY(0)], TILE.ROPE, C(0x6e2e24), { ref: V(DOOR.a, 0, rc) });
    }
  }
  // the paddle rail inside the front wall, left of the door (as you face out), and four paddles leaning on it
  const rz = ST.iD - 0.045;
  sbox(b, -2.62, -1.12, 1.38, 1.44, rz - 0.03, rz + 0.03, TILE.WOOD, C(PINE_DARK), { grain: 'x' });
  [[-2.45, 0xb0895a], [-2.08, 0x9a7a50], [-1.72, 0xc29a62], [-1.36, 0x8a6a48]].forEach(([a, col], k) => {
    const pb = new PropBuilder(); paddle(pb, mulberry32(30 + k), C(col)); const pg = pb.build(), lean = 0.2;
    const Xp = V(0, -Math.cos(lean), -Math.sin(lean)), Yp = V(0, -Math.sin(lean), Math.cos(lean)), Zp = Xp.clone().cross(Yp);
    const tip = V(a, 0.004, rz - 0.06 - 1.4 * Math.sin(lean));
    pg.applyMatrix4(new THREE.Matrix4().makeBasis(Xp, Yp, Zp).setPosition(tip.clone().addScaledVector(Xp, -0.72)));
    b.addBuilt(pg);
  });
  void rng;
}

// The kit, built (and baked) a part at a time: a step generator, so the first store's tile spreads it over frames.
let storeKit = null;
export const storeStats = { kit: [], stores: {} }; // ms each part of the kit took, and each store's own steps
function* buildStoreKit() {
  propMaterial(); // the props' atlas, generated on first use (once a session, most of 0.1 s): a step of its own
  yield;
  const K = new KitAcc(), rng = mulberry32(9001), glass = new PropBuilder(), shell = shellBoxes();
  const part = (fn, opts, boxes = []) => {
    const t0 = performance.now(), b = new RoleBuilder(), occ = []; fn(b, occ); const t1 = performance.now(); bakePart(K, b, [...shell, ...boxes, ...occ], opts);
    storeStats.kit.push({ verts: b.count, build: +(t1 - t0).toFixed(1), bake: +(performance.now() - t1).toFixed(1) });
  };
  part((b) => shellOutside(b, glass, rng), { interior: false, rays: 10, reach: 1.0, floor: 0.35, ground: -0.75 });
  yield;
  part((b) => shellInside(b, rng), { rays: 8, reach: 0.8, floor: 0.4 });
  yield;
  part((b) => doorway(b, rng), { rays: 8, reach: 0.5, floor: 0.45 });
  yield;
  part((b, occ) => counter(b, rng, occ), { rays: 6, reach: 0.4, floor: 0.4 });
  yield;
  part((b, occ) => gondola(b, IN.food, 'food', rng, occ), { rays: 6, reach: 0.35, floor: 0.4 });
  yield;
  part((b, occ) => { gondola(b, IN.tackle, 'tackle', rng, occ); rodRack(b, IN.tackle, rng, occ); }, { rays: 6, reach: 0.35, floor: 0.4 });
  yield;
  part((b, occ) => gearWall(b, rng, occ), { rays: 6, reach: 0.4, floor: 0.4 });
  yield;
  part((b, occ) => mapTable(b, rng, occ), { rays: 6, reach: 0.35, floor: 0.4 });
  yield;
  part((b, occ) => { lureWall(b, rng, occ); boardFrame(b); }, { rays: 6, reach: 0.3, floor: 0.45 });
  yield;
  part((b, occ) => stoveCorner(b, rng, occ), { rays: 6, reach: 0.45, floor: 0.4 });
  yield;
  part((b, occ) => { overhead(b, rng, occ); signBoards(b); }, { rays: 6, reach: 0.6, floor: 0.45 });
  const kit = K.done();
  const gl = glass.build();
  kit.glass = { position: gl.getAttribute('position').array, normal: gl.getAttribute('normal').array, color: gl.getAttribute('color').array, aPropUv: gl.getAttribute('aPropUv').array, aPropTile: gl.getAttribute('aPropTile').array, aOcc: gl.getAttribute('aOcc').array };
  storeKit = kit;
}

// --- a store at its landing ---------------------------------------------------------------------------------------
// The layouts of the stores built, by entry point (storeLayout), and who wants to hear when one is built or dropped.
const stores = new Map();
const storeHeard = [];
const storeNews = []; // built in this tile's steps: told once the tile is in (its obstacles with it)
// The layout of entry point ep's store (its number, or its world.entryPoints record) once its tile has built it, else
// null: { ep, name, look, floorY, inside(x, z), door: { x, z, y, heading }, counter, board, wall, shelves: [{ kind,
// x, z }], mapTable, keeper: { x, z, heading }, lamp: { x, y, z }, dockSide: { x, z }, dockLand: { x, z }, centre,
// seats: [{ kind: 'bench', id, x, z, y, heading, ax, az }] (wc C: the porch bench, as a campsite's c.layout.seats) }.
// World metres; a heading is player.heading's (forward = (cos h, -sin h)). door is the spot on the stoop or porch just
// outside the threshold, heading in; counter, board, wall, mapTable and each shelf is the floor spot in front of it (heading
// toward it, `at` the thing itself, y absolute); keeper stands behind the counter facing the room.
export function storeLayout(ep) { const n = ep && typeof ep === 'object' ? ep.ep : Number(ep); return stores.get(n) || null; }
export function storeLayouts() { return [...stores.values()]; }
// fn(layout, ep) when a store is built (and at once for those already built), fn(null, ep) when its tile lets it go
export function onStore(fn) {
  storeHeard.push(fn);
  for (const L of stores.values()) fn(L, L.ep);
  return () => { const i = storeHeard.indexOf(fn); if (i >= 0) storeHeard.splice(i, 1); };
}
function tellStore(L, ep) { for (const fn of storeHeard) { try { fn(L, ep); } catch (e) { console.warn('onStore', e); } } }
function flushStoreNews() {
  if (!storeNews.length) return;
  const news = storeNews.splice(0);
  queueMicrotask(() => { for (const L of news) if (stores.get(L.ep) === L) tellStore(L, L.ep); });
}

// The cork board inside the door: a canvas of cork with the outfitter's notices pinned on it (setStoreNotices, from the
// board's live notices: tasks.js board(ep)), or a few scribbled papers until then.
const BOARD_PX = [1024, 768];
function drawBoard(cv, notices = null, extra = []) { // (e: extra, the story's flyers: [] with the flag off)
  const x = cv.getContext('2d'), [W, H] = BOARD_PX, r = mulberry32(5 + (notices ? notices.length : 0));
  x.fillStyle = '#a47a4e'; x.fillRect(0, 0, W, H);
  for (let i = 0; i < 2600; i++) { const v = r(); x.fillStyle = v < 0.5 ? `rgba(70,45,25,${0.12 + r() * 0.15})` : `rgba(215,175,125,${0.1 + r() * 0.12})`; x.fillRect(r() * W, r() * H, 2 + r() * 3, 2 + r() * 3); }
  const slots = [[40, 36], [532, 52], [56, 404], [540, 392]], list = notices || [null, { scribble: 1 }, { scribble: 2 }, null];
  list.slice(0, 4).forEach((t, i) => {
    const [px, py] = slots[i], w = 430, h = 330, rot = (r() - 0.5) * 0.06, pin = ['#b83a2a', '#3a5a8a', '#d8b03a', '#3f6a45'][i];
    x.save(); x.translate(px + w / 2, py + h / 2); x.rotate(rot);
    if (!t) { // a bare pin, a torn corner left on it
      x.fillStyle = '#e8e0c8'; x.beginPath(); x.moveTo(-14, -h / 2 + 4); x.lineTo(26, -h / 2 + 2); x.lineTo(8, -h / 2 + 40); x.closePath(); x.fill();
    } else {
      x.fillStyle = 'rgba(40,25,10,0.28)'; x.fillRect(-w / 2 + 8, -h / 2 + 10, w, h);
      x.fillStyle = t.taken ? '#e4dcc4' : '#efe8d4'; x.fillRect(-w / 2, -h / 2, w, h);
      x.fillStyle = '#2b2218'; x.textAlign = 'left'; x.textBaseline = 'top';
      if (t.scribble) {
        x.strokeStyle = 'rgba(40,32,24,0.75)'; x.lineWidth = 3;
        for (let k = 0; k < 6; k++) { const y = -h / 2 + 50 + k * 42, len = (k === 0 ? 0.55 : 0.75 + r() * 0.2) * (w - 70); x.beginPath(); x.moveTo(-w / 2 + 34, y); for (let s = 0; s < len; s += 18) x.lineTo(-w / 2 + 34 + s, y + Math.sin(s * 0.3 + k) * 3); x.stroke(); }
      } else {
        let size = 40; x.font = `700 ${size}px Georgia, "Times New Roman", serif`;
        while (x.measureText(t.title || '').width > w - 50 && size > 22) { size -= 2; x.font = `700 ${size}px Georgia, "Times New Roman", serif`; }
        x.fillText(t.title || '', -w / 2 + 24, -h / 2 + 26);
        x.font = 'italic 25px Georgia, "Times New Roman", serif';
        const words = String(t.text || '').split(/\s+/); let line = '', y = -h / 2 + 34 + size, n = 0;
        for (const wd of words) {
          const tryL = line ? `${line} ${wd}` : wd;
          if (x.measureText(tryL).width > w - 48) { x.fillText(line, -w / 2 + 24, y); y += 31; line = wd; if (++n >= 6) { line = ''; break; } } else line = tryL;
        }
        if (line && n < 6) x.fillText(line, -w / 2 + 24, y);
        if (t.sign) { x.font = '22px Georgia, "Times New Roman", serif'; x.textAlign = 'right'; x.fillText(`— ${t.sign}`, w / 2 - 22, h / 2 - 44); }
        if (t.taken) { x.save(); x.rotate(-0.2); x.strokeStyle = 'rgba(150,40,30,0.8)'; x.lineWidth = 5; x.strokeRect(-70, -26, 140, 52); x.fillStyle = 'rgba(150,40,30,0.85)'; x.font = '700 30px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('TAKEN', 0, 1); x.restore(); }
      }
    }
    x.fillStyle = pin; x.beginPath(); x.arc(0, -h / 2 + 18, 11, 0, Math.PI * 2); x.fill();
    x.fillStyle = 'rgba(255,255,255,0.45)'; x.beginPath(); x.arc(-3, -h / 2 + 15, 4, 0, Math.PI * 2); x.fill();
    x.restore();
  });
  // e: a story flyer (episodes.js, Round 2 stream E) pinned over the middle of the cork, smaller than a notice, beside
  // the four pins (never one of them); none with the flag off
  extra.slice(0, 2).forEach((t, i) => {
    const w = 300, h = 230, px = 362 + i * 40, py = 250 + i * 30;
    x.save(); x.translate(px + w / 2, py + h / 2); x.rotate(-0.04 + i * 0.07);
    x.fillStyle = 'rgba(40,25,10,0.28)'; x.fillRect(-w / 2 + 6, -h / 2 + 8, w, h);
    x.fillStyle = t.taken ? '#e6e1cf' : '#f4efe0'; x.fillRect(-w / 2, -h / 2, w, h);
    x.fillStyle = '#2b2218'; x.textAlign = 'left'; x.textBaseline = 'top';
    x.font = '700 24px Georgia, "Times New Roman", serif';
    const words = `${t.title || ''} ${t.text || ''}`.split(/\s+/); let line = '', y = -h / 2 + 22, n = 0;
    for (const wd of words) { const tryL = line ? `${line} ${wd}` : wd; if (x.measureText(tryL).width > w - 36) { x.fillText(line, -w / 2 + 18, y); y += 28; line = wd; if (++n >= 6) { line = ''; break; } x.font = 'italic 21px Georgia, "Times New Roman", serif'; } else line = tryL; }
    if (line && n < 6) x.fillText(line, -w / 2 + 18, y);
    if (t.sign) { x.font = '18px Georgia, "Times New Roman", serif'; x.textAlign = 'right'; x.fillText(`— ${String(t.sign).split(' (')[0]}`, w / 2 - 16, h / 2 - 34); }
    x.fillStyle = '#7a3a8a'; x.beginPath(); x.arc(0, -h / 2 + 14, 10, 0, Math.PI * 2); x.fill();
    x.restore();
  });
  // /e
}
// e: the story's flyers on a store's cork (feed-episodes.js sets the source; null with the flag off)
let storeFlyers = null;
export function setStoreFlyers(fn) { storeFlyers = typeof fn === 'function' ? fn : null; }
// /e
// Pin up entry point ep's notices on its store's board (tasks.js board(ep): a notice, or null for a bare pin). A notice
// reads { title, text, sign } and `taken` when it is out with you.
export function setStoreNotices(ep, notices) {
  const L = storeLayout(ep);
  if (!L || !L.boardCanvas) return false;
  const list = (notices || []).map((t) => (t ? { title: t.title, text: t.text, sign: t.sign, taken: !!t.status && t.status !== 'offered' } : null));
  const extra = storeFlyers ? (() => { try { return (storeFlyers(ep) || []).map((f) => ({ ...f.paper, taken: !!f.taken })); } catch { return []; } })() : []; // e:
  drawBoard(L.boardCanvas, list, extra);
  L.boardTex.needsUpdate = true;
  return true;
}

// copy arrays of the store's frame (a, y, b) into the tile's (origin O, axes X and Z), colours scaled per look role
function placeArrays(src, O, X, Z, ratio = null, roles = null) {
  const n = src.position.length / 3, p = new Float32Array(n * 3), nr = new Float32Array(n * 3), c = new Float32Array(src.color);
  const P = src.position, N = src.normal;
  for (let i = 0; i < n; i++) {
    const a = P[i * 3], y = P[i * 3 + 1], b = P[i * 3 + 2], na = N[i * 3], ny = N[i * 3 + 1], nb = N[i * 3 + 2];
    p[i * 3] = O.x + X.x * a + Z.x * b; p[i * 3 + 1] = O.y + y; p[i * 3 + 2] = O.z + X.z * a + Z.z * b;
    nr[i * 3] = X.x * na + Z.x * nb; nr[i * 3 + 1] = ny; nr[i * 3 + 2] = X.z * na + Z.z * nb;
    if (ratio && roles[i]) { const k = ratio[roles[i]]; c[i * 3] *= k[0]; c[i * 3 + 1] *= k[1]; c[i * 3 + 2] *= k[2]; }
  }
  return { position: p, normal: nr, color: c, aPropUv: src.aPropUv, aPropTile: src.aPropTile, aOcc: src.aOcc };
}
function joinArrays(list) {
  const g = new THREE.BufferGeometry();
  for (const [k, size] of [['position', 3], ['normal', 3], ['color', 3], ['aPropUv', 2], ['aPropTile', 1], ['aOcc', 1]]) {
    const total = list.reduce((s, a) => s + a[k].length, 0), out = new Float32Array(total);
    let o = 0; for (const a of list) { out.set(a[k], o); o += a[k].length; }
    g.setAttribute(k, new THREE.BufferAttribute(out, size));
  }
  g.computeBoundingSphere();
  return g;
}
const arraysOf = (g) => ({ position: g.getAttribute('position').array, normal: g.getAttribute('normal').array, color: g.getAttribute('color').array, aPropUv: g.getAttribute('aPropUv').array, aPropTile: g.getAttribute('aPropTile').array, aOcc: g.getAttribute('aOcc').array });

// The roof's cover over the sheathing, by the look's kind: shingles (the atlas's courses), standing-seam steel (a rib
// every 40 cm), or cedar shakes (the courses bigger and rougher); a ridge cap over the top.
function roofCover(b, kind, col, rng) {
  const th = ST.th, f0 = ST.bE, f1 = -ST.bE, y = (a) => sheath(a) + th;
  for (const s of [-1, 1]) {
    const e = s * ST.aE, U = s > 0 ? AZ : AZ.clone().negate();
    const pts = [V(0, y(0), f0), V(0, y(0), f1), V(e, y(e), f1), V(e, y(e), f0)];
    if (kind === 'steel') {
      b.face(pts, TILE.PLAIN, col, { ref: V(0, ST.eave, 0), U });
      const along = V(e, y(e) - y(0), 0), L = along.length(); along.normalize();
      const up = AZ.clone().cross(along).normalize(); if (up.y < 0) up.negate();
      for (let c = f1 + 0.2; c < f0 - 0.1; c += 0.4) b.box(V(e / 2, (y(0) + y(e)) / 2, c).addScaledVector(up, 0.012), along, up, AZ, L / 2, 0.012, 0.008, TILE.PLAIN, col.clone().offsetHSL(0, 0, 0.03), { grain: 'x' });
    } else b.face(pts, TILE.ROOF, col, { ref: V(0, ST.eave, 0), U, o: V(e, y(e), s > 0 ? f0 : f1), shift: [rng(), 0], scale: kind === 'shake' ? 1.45 : 1 });
    // the eave's edge and the gable ends of the cover
    b.face([V(e, y(e), f1), V(e, y(e), f0), V(e, y(e) - th, f0), V(e, y(e) - th, f1)], TILE.WOOD, col.clone().offsetHSL(0, 0, -0.06), { ref: V(0, y(e), 0) });
    for (const f of [f0, f1]) b.face([V(0, y(0), f), V(e, y(e), f), V(e, y(e) - th, f), V(0, y(0) - th, f)], TILE.WOOD, col.clone().offsetHSL(0, 0, -0.06), { ref: V(e / 2, y(e / 2), 0) });
    const along = V(e, y(e) - y(0), 0); along.normalize();
    const up = AZ.clone().cross(along).normalize(); if (up.y < 0) up.negate();
    b.box(V(s * 0.07, y(0) + 0.014 - 0.07 * ST.tp, 0), along, up, AZ, 0.085, 0.014, ST.bE + 0.03, kind === 'steel' ? TILE.PLAIN : TILE.ROOF, col.clone().offsetHSL(0, 0, -0.05), { grain: 'z' });
  }
}

// fb2 C: risers of at most 15 cm (agreed with stream E, player.js: the walker's circle reaches into the tread two up,
// 0.30 m over his feet, inside his 0.35 m step with room for the feet's easing), treads 28 cm deep
const STEP_RISE = 0.15, STEP_RUN = 0.28;
// the store's site (storeSite, cabins-2): no nearer a portage trail than `trail` m; the door turned from the way down to
// the dock by no more than `turn` degrees, and each degree past 25 costing `turnCost` (as much as a metre of foundation
// for 50 degrees); the foot of its steps `gap` m short of the dock's (the site is chosen on the 10 m ground, and the 2 m
// ground under the flight can lengthen it by a few treads)
const SITE = { trail: 3, turn: 75, turnCost: 0.02, gap: 3.2 };
const STAIR_LOW = 0.75;   // a deck no higher than this over the ground at its front has no rails, and steps across its front
const RAIL_H = 0.92;      // a rail's (and a flight's side wall's) height over what it stands on, for the walker and the camera
// The porch across the front (look.porch) or a stoop at the door, at the floor's height less 4 cm, and its steps down to
// the ground: as many even risers (at most STEP_RISE) as it takes to meet the lowest ground across the flight's width at
// its foot. A low deck (STAIR_LOW) and a porch have their steps across the whole of the front; a high stoop has a flight 2.3 m wide
// centred on the door, rails round the deck, and the flight's sides walled (a handrail) wherever a tread stands more
// than a step over the ground beside it, so the walker can neither step off its side nor be offered a climb onto it:
// he walks round to its foot (fb2 C, the owner: "going upstairs I kind of have to press space to climb"). g(a, b): the
// ground in the store's frame. Returns { deck: [a0, a1, b0, b1], treads: [{ a0, a1, b0, b1, y }], walls: [{ a0, a1,
// b0, b1, top }], posts: [[a, b]], rails, bench, foot } for the walker.
// The game-loop play: walking straight up from the dock ran into the porch beside a 1.5 m flight centred on the door, and
// a dock off to one side of the store brings a walker up to the porch's front at a slant. A porch's steps run across its
// whole front, high or low, and a stoop is as wide as its 2.3 m flight (the door in its middle).
const STOOP_HW = 1.15; // a stoop's flight, half its width
function porchAndSteps(b, porch, g, look, rng, occ) {
  const fw = porch ? ST.hW + 0.1 : STOOP_HW, sa = porch ? 0 : DOOR.a;
  const ys = -0.04, d = porch ? 1.8 : 1.2, a0 = sa - fw - (porch ? 0 : 0.1), a1 = sa + fw + (porch ? 0 : 0.1), s0 = ST.hD, s1 = ST.hD + d;
  const out = { deck: [a0, a1, s0, s1], treads: [], walls: [], posts: [] }, deck = C(0xa99a80), frameC = C(0x6a6255), trim = C(look.trim), post = trim.clone().lerp(C(0xcabfa3), 0.35);
  // the deck: planks across, on a rim joist; posts down to the ground under its front edge
  for (let s = s0 + 0.005; s < s1 - 0.02;) {
    const w = 0.13 + rng() * 0.03, e = Math.min(s1, s + w), col = tone(0xa99a80, rng, 0.07);
    const k = Math.max(1, Math.ceil((a1 - a0) / 1.6));
    for (let j = 0; j < k; j++) { const p0 = a0 + ((a1 - a0) * j) / k, p1 = a0 + ((a1 - a0) * (j + 1)) / k; sbox(b, p0, p1, ys - 0.035, ys, s, e, TILE.WOOD, col, { grain: 'x', skip: ['-y', ...(j > 0 ? ['-x'] : []), ...(j < k - 1 ? ['+x'] : [])], shift: [rng() * 3, rng() * 3] }); }
    s = e + 0.008;
  }
  sbox(b, a0 + 0.01, a1 - 0.01, ys - 0.034, ys - 0.012, s0, s1 - 0.01, TILE.PLAIN, C(0x857862), { skip: ['-y'] }); // the gaps' own shade, near the planks': the dark under them came through as dashes
  sbox(b, a0, a1, ys - 0.2, ys - 0.035, s1 - 0.04, s1, TILE.WOOD, frameC, { grain: 'x' });
  for (const a of [a0, a1 - 0.04]) sbox(b, a, a + 0.04, ys - 0.2, ys - 0.035, s0, s1, TILE.WOOD, frameC, { grain: 'z' });
  occ.push(sobb(a0, a1, ys - 0.2, ys, s0, s1));
  const postsA = porch ? [-ST.hW - 0.02, -2.1, 2.1, ST.hW + 0.02] : [a0 + 0.08, a1 - 0.08]; // (a porch's middle two clear of the door's line)
  let gmin = Infinity;
  for (const a of postsA) {
    const pb = s1 - 0.1, gy = g(a, pb) - 0.3; gmin = Math.min(gmin, gy + 0.3);
    sbox(b, a - 0.045, a + 0.045, gy, ys - 0.2, pb - 0.045, pb + 0.045, TILE.WOOD, frameC, { grain: 'y' });
  }
  // the dark under the deck
  // slats down to the ground round it, the dark behind them; a very high one stands open on its posts, braced
  // (the front is behind the steps: boards, the slats there broke up between the treads)
  if (ys - gmin < 1.7) {
    const mid = V((a0 + a1) / 2, 0, (s0 + s1) / 2 - 0.3);
    slats(b, [[a0 + 0.04, s0], [a0 + 0.04, s1 - 0.05]], ys - 0.19, g, post, mid); slats(b, [[a1 - 0.04, s1 - 0.05], [a1 - 0.04, s0]], ys - 0.19, g, post, mid);
    skirt(b, [[a0 + 0.06, s1 - 0.06], [a1 - 0.06, s1 - 0.06]], ys - 0.19, g, rng, mid);
  }
  else for (let k = 0; k < postsA.length - 1; k++) {
    const pa = postsA[k], qa = postsA[k + 1], pb = s1 - 0.1, top = ys - 0.22, bot = Math.max(g(pa, pb), g(qa, pb)) + 0.25;
    if (top - bot < 0.4) continue;
    const p0 = V(pa, top, pb + 0.06), p1 = V(qa, bot, pb + 0.06), along = p1.clone().sub(p0), L = along.length(); along.normalize();
    const up = AZ.clone().cross(along).normalize(); if (up.y < 0) up.negate();
    b.box(p0.clone().add(p1).multiplyScalar(0.5), along, up, AZ, L / 2, 0.045, 0.02, TILE.WOOD, frameC, { grain: 'x' });
  }
  if (porch) {
    // posts up to a header, the roof sloping from the wall to it, a ceiling under, the cover by the look
    const yw = 2.6, yf = 2.3, sF = s1 + 0.2, roofY = (s) => yw + ((yf - yw) * (s - s0)) / (sF - s0), hb = s1 - 0.1, hTop = roofY(hb) - ST.th - 0.02;
    for (const a of postsA) {
      sbox(b, a - 0.055, a + 0.055, ys, hTop - 0.14, hb - 0.055, hb + 0.055, TILE.PAINT, post, { grain: 'y' }); out.posts.push([a, hb]);
      sbox(b, a - 0.075, a + 0.075, ys, ys + 0.13, hb - 0.075, hb + 0.075, TILE.PAINT, post, { grain: 'x' }); sbox(b, a - 0.075, a + 0.075, hTop - 0.2, hTop - 0.14, hb - 0.075, hb + 0.075, TILE.PAINT, post, { grain: 'x' });
      for (const s of [-1, 1]) { // knee braces up to the header
        if (a + s * 0.42 < a0 - 0.05 || a + s * 0.42 > a1 + 0.05) continue;
        const p0 = V(a + s * 0.03, hTop - 0.56, hb), p1 = V(a + s * 0.4, hTop - 0.15, hb), along = p1.clone().sub(p0), L = along.length(); along.normalize();
        const up = AZ.clone().cross(along).normalize(); if (up.y < 0) up.negate();
        b.box(p0.clone().add(p1).multiplyScalar(0.5), along, up, AZ, L / 2, 0.035, 0.03, TILE.PAINT, post, { grain: 'x' });
      }
    }
    sbox(b, a0 - 0.05, a1 + 0.05, hTop - 0.14, hTop, hb - 0.06, hb + 0.06, TILE.PAINT, C(look.trim), { grain: 'x' });
    sbox(b, a0 - 0.05, a1 + 0.05, roofY(sF) - 0.14, roofY(sF), sF, sF + 0.025, TILE.PAINT, C(look.trim), { grain: 'x' });
    const slope = V(0, yf - yw, sF - s0).normalize(), upv = V(0, slope.z, -slope.y);
    const L = Math.hypot(sF - s0, yf - yw), mid = V(0, (yw + yf) / 2, (s0 + sF) / 2);
    for (let a = a0 + 0.1; a < a1; a += 0.8) b.box(V(a, mid.y - ST.th - 0.06, mid.z), AX, upv, slope, 0.022, 0.06, L / 2, TILE.WOOD, C(0x9a8a72), { grain: 'z' });
    b.face([V(a0 - 0.05, yw - ST.th, s0), V(a1 + 0.05, yw - ST.th, s0), V(a1 + 0.05, yf - ST.th, sF), V(a0 - 0.05, yf - ST.th, sF)], TILE.WOOD, C(0xb09a7a), { ref: V(0, 9, s0 + 1), U: AX });
    const col = C(look.roof), roofPts = [V(a0 - 0.05, yw, s0), V(a1 + 0.05, yw, s0), V(a1 + 0.05, yf, sF), V(a0 - 0.05, yf, sF)];
    if (look.roofKind === 'steel') {
      b.face(roofPts, TILE.PLAIN, col, { ref: V(0, 0, s0 + 1), U: slope });
      for (let a = a0 + 0.15; a < a1; a += 0.4) b.box(V(a, mid.y + 0.012, mid.z), AX, upv, slope, 0.008, 0.012, L / 2, TILE.PLAIN, col.clone().offsetHSL(0, 0, 0.03), { grain: 'z' });
    } else b.face(roofPts, TILE.ROOF, col, { ref: V(0, 0, s0 + 1), U: AX, scale: look.roofKind === 'shake' ? 1.45 : 1 });
    b.face([V(a0 - 0.05, yf, sF), V(a1 + 0.05, yf, sF), V(a1 + 0.05, yf - ST.th, sF), V(a0 - 0.05, yf - ST.th, sF)], TILE.WOOD, col.clone().offsetHSL(0, 0, -0.06), { ref: V(0, yf, s0) });
    for (const a of [a0 - 0.05, a1 + 0.05]) b.face([V(a, yw, s0), V(a, yf, sF), V(a, yf - ST.th - 0.12, sF), V(a, yw - ST.th - 0.12, s0)], TILE.PAINT, trim, { ref: V(0, yw, s0 + 0.5) });
    occ.push(obb(mid.clone().addScaledVector(upv, -ST.th / 2), AX, upv, slope, (a1 - a0) / 2 + 0.05, ST.th / 2, L / 2)); // (its own thickness: twice that held the roof's top inside it, dark, and no snow lay there)
    // a bench under the front window
    const bw = C(0x6f8a78), bd = C(0x57705f);
    for (let k = 0; k < 4; k++) sbox(b, 1.0, 2.45, 0.425, 0.46, s0 + 0.225 + k * 0.09, s0 + 0.305 + k * 0.09, TILE.PAINT, bw, { grain: 'x' });
    for (const y of [0.56, 0.69]) sbox(b, 1.0, 2.45, y, y + 0.1, s0 + 0.19, s0 + 0.215, TILE.PAINT, bw, { grain: 'x' });
    for (const a of [1.08, 1.72, 2.37]) sbox(b, a - 0.025, a + 0.025, ys, 0.79, s0 + 0.16, s0 + 0.19, TILE.PAINT, bd, { grain: 'y' });
    for (const a of [1.08, 2.37]) sbox(b, a - 0.03, a + 0.03, ys, 0.425, s0 + 0.25, s0 + 0.55, TILE.PAINT, bd, { grain: 'y' });
    out.bench = [1.0, 2.45, s0 + 0.2, s0 + 0.6];
  }
  // the steps: risers of at most STEP_RISE, so the tread two up is still within the walker's step (player.js: 0.35 m)
  // and does not hold him off the one between; across the whole front of a low deck, else a flight centred on the door
  const run = STEP_RUN;
  const high = ys - Math.min(g(a0 + 0.1, s1 - 0.1), g(DOOR.a, s1 - 0.1), g(a1 - 0.1, s1 - 0.1)), low = high <= STAIR_LOW;
  const ca = low ? (a0 + a1) / 2 : sa, sw = low ? (a1 - a0) / 2 : fw;
  const gLow = (c) => Math.min(g(ca - sw + 0.12, c), g(ca, c), g(ca + sw - 0.12, c)); // the lowest ground across the flight
  let rises = 1, rh = ys - gLow(s1 + 0.25);
  for (let n = 1; n <= 32; n++) { rises = n; rh = (ys - gLow(s1 + (n - 1) * run + 0.25)) / n; if (rh <= STEP_RISE) break; }
  const treads = rh * rises > 0.25 ? rises - 1 : 0, gFront = ys - rh * rises;
  for (let k = 1; k <= treads; k++) {
    const ty = ys - k * rh, ts = s1 + (k - 0.5) * run;
    sbox(b, ca - sw, ca + sw, ty - 0.035, ty, ts - run / 2 - 0.01, ts + run / 2 + 0.01, TILE.WOOD, tone(0xa99a80, rng, 0.07), { grain: 'x', shift: [rng() * 3, rng() * 3] });
    sbox(b, ca - sw + 0.02, ca + sw - 0.02, ty - rh, ty - 0.035, ts - run / 2 + 0.005, ts - run / 2 + 0.03, TILE.WOOD, frameC, { grain: 'x' });
    out.treads.push({ a0: ca - sw, a1: ca + sw, b0: ts - run / 2, b1: ts + run / 2, y: ty });
  }
  // A side of the flight where any tread stands more than a step over the ground beside it is walled (the handrail)
  // from the deck to the foot, a piece a tread (its top a rail's height over that tread, for the camera), so he neither
  // steps off it nor is held at its edge with a climb on offer. The wall ends at the foot in the round newel post (a
  // circle, not a box's square end: coming up along the flight's edge he slides round it onto the flight rather than
  // being held by the wall's corner).
  const walled = [-1, 1].map((side) => out.treads.some((t) => { const c = (t.b0 + t.b1) / 2; return t.y - Math.min(g(ca + side * (sw + 0.25), c), g(ca + side * (sw + 0.6), c)) > 0.3; }));
  const NEWEL = 0.12;
  for (const [i, side] of [[0, -1], [1, 1]]) {
    if (!walled[i]) continue;
    const e = ca + side * sw, a0 = Math.min(e, e + side * 0.08), a1 = Math.max(e, e + side * 0.08), bEnd = s1 + treads * run - NEWEL;
    for (const t of out.treads) if (t.b0 < bEnd) out.walls.push({ a0, a1, b0: t.b0 - 0.01, b1: Math.min(t.b1 + 0.01, bEnd), top: t.y + RAIL_H });
    const last = out.treads[out.treads.length - 1];
    out.walls.push({ a: ca + side * (sw + 0.04), b: bEnd, r: NEWEL, top: last.y + RAIL_H });
    // and drawn: a post at the deck and the newel at the foot, a handrail and a mid rail between them over the walls
    // (cabins-2: the walls stood there with nothing drawn, a walker held off the flight's edge by air)
    const pa = ca + side * (sw + 0.04), rail = post;
    const yTop = ys + RAIL_H, yFoot = last.y + RAIL_H, gN = g(pa, bEnd) - 0.1, b0r = s1 + 0.04;
    sbox(b, pa - 0.04, pa + 0.04, ys - 0.2, yTop, b0r - 0.04, b0r + 0.04, TILE.PAINT, rail, { grain: 'y' });
    sbox(b, pa - 0.06, pa + 0.06, gN, yFoot + 0.04, bEnd - 0.06, bEnd + 0.06, TILE.PAINT, rail, { grain: 'y' });
    railing(b, [pa, b0r], [pa, bEnd], ys, last.y, rail, { h: RAIL_H });
  }
  if (treads) for (const side of [-1, 1]) {
    const p0 = V(ca + side * (sw - 0.03), ys - 0.06, s1), p1 = V(ca + side * (sw - 0.03), gFront - 0.05, s1 + treads * run + 0.05), along = p1.clone().sub(p0), L = along.length(); along.normalize();
    const up = AX.clone().cross(along).normalize(); if (up.y < 0) up.negate();
    b.box(p0.clone().add(p1).multiplyScalar(0.5).addScaledVector(up, -0.06), along, up, AX, L / 2, 0.1, 0.02, TILE.WOOD, frameC, { grain: 'x' });
  }
  out.foot = s1 + treads * run;
  out.low = low; out.width = 2 * sw; out.ca = ca;
  // a railing round a deck that stands high (the gap left for the steps), and handrails down a long flight
  out.rails = [];
  if (!low) {
    const rail = post, ry = ys + 0.92;
    const runs = [[[a0 + 0.04, s0 + 0.05], [a0 + 0.04, s1 - 0.04]], [[a0 + 0.04, s1 - 0.04], [ca - sw - 0.04, s1 - 0.04]], [[ca + sw + 0.04, s1 - 0.04], [a1 - 0.04, s1 - 0.04]], [[a1 - 0.04, s1 - 0.04], [a1 - 0.04, s0 + 0.05]]];
    for (const [[pa, pc], [qa, qc]] of runs) {
      const L = Math.hypot(qa - pa, qc - pc); if (L < 0.2) continue;
      railing(b, [pa, pc], [qa, qc], ys, ys, rail, { h: RAIL_H });
      const n = Math.max(1, Math.round(L / 1.4));
      for (let k = 0; k <= n; k++) { const t = k / n, x = pa + (qa - pa) * t, z = pc + (qc - pc) * t; sbox(b, x - 0.04, x + 0.04, ys, ry + 0.03, z - 0.04, z + 0.04, TILE.PAINT, rail, { grain: 'y' }); }
      out.rails.push([Math.min(pa, qa) - 0.04, Math.max(pa, qa) + 0.04, Math.min(pc, qc) - 0.04, Math.max(pc, qc) + 0.04, ys + RAIL_H]);
    }
  }
  for (const [i, side] of [[0, -1], [1, 1]]) {
    if (!(walled[i] || (!low && treads >= 4))) continue;
    const a = ca + side * (sw + 0.03), p0 = V(a, ys + 0.9, s1), p1 = V(a, gFront + 0.9, s1 + treads * run), along = p1.clone().sub(p0), L = along.length(); along.normalize();
    const up = AX.clone().cross(along).normalize(); if (up.y < 0) up.negate();
    b.box(p0.clone().add(p1).multiplyScalar(0.5), along, up, AX, L / 2 + 0.03, 0.025, 0.025, TILE.PAINT, post, { grain: 'x' });
    for (const t of [0, 0.5, 1]) { const q = p0.clone().lerp(p1, t), gy = t === 1 ? gFront - 0.05 : ys - (t * treads + 0.5) * rh; sbox(b, a - 0.03, a + 0.03, gy, q.y, q.z - 0.03, q.z + 0.03, TILE.PAINT, post, { grain: 'y' }); }
    if (walled[i]) { // the newel post at the foot (the walker's round end of the wall)
      const na = ca + side * (sw + 0.04), nb = s1 + treads * run - NEWEL;
      b.cyl(V(na, g(na, nb) - 0.1, nb), V(na, gFront + rh + 0.98, nb), 0.07, 0.07, 8, TILE.PAINT, post, { cap1: true, capTile: TILE.PAINT });
    }
  }
  return out;
}

// A skirt of boards round the gap under a floor: down from y0 to a little into the ground along the polyline pts (in the
// store's frame), facing away from `inside`, in pieces a metre or so long that follow the ground.
function skirt(b, pts, y0, g, rng, inside) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [a0, c0] = pts[i], [a1, c1] = pts[i + 1], L = Math.hypot(a1 - a0, c1 - c0), k = Math.max(1, Math.ceil(L / 1.0)), col = tone(0x6f665a, rng, 0.05);
    for (let j = 0; j < k; j++) {
      const t0 = j / k, t1 = (j + 1) / k, pa = a0 + (a1 - a0) * t0, pc = c0 + (c1 - c0) * t0, qa = a0 + (a1 - a0) * t1, qc = c0 + (c1 - c0) * t1;
      const gp = g(pa, pc) - 0.08, gq = g(qa, qc) - 0.08;
      if (gp >= y0 && gq >= y0) continue;
      b.face([V(pa, Math.min(gp, y0), pc), V(qa, Math.min(gq, y0), qc), V(qa, y0, qc), V(pa, y0, pc)], TILE.WOOD, col, { ref: inside, U: AY, scale: 1.6, shift: [rng() * 3, rng() * 3] });
    }
  }
}
// what the store stands on: a fieldstone wall round the crawl space under the sill, down into the ground (the front of it
// under a porch, behind the slats, only a skirt of boards), and a stone at each corner where it meets the ground
function foundation(b, g, rng, porch) {
  const hw = ST.hW - 0.05, hd = ST.hD - 0.05, y1 = ST.base + 0.02;
  if (porch) skirt(b, [[-hw, hd], [hw, hd]], y1, g, rng, V(0, 0, 0));
  for (const [a, c, U, N, w] of [[-hw, hd, V(1, 0, 0), V(0, 0, 1), 2 * hw], [hw, hd, V(0, 0, -1), V(1, 0, 0), 2 * hd], [hw, -hd, V(-1, 0, 0), V(0, 0, -1), 2 * hw], [-hw, -hd, V(0, 0, 1), V(-1, 0, 0), 2 * hd]]) {
    if (porch && N.z > 0) continue;
    const low = (u) => g(a + U.x * u, c + U.z * u) - 0.06;
    let y0 = y1; for (let u = 0; u <= w; u += 0.5) y0 = Math.min(y0, low(u));
    if (y1 - y0 > 0.08) fieldstone(b, V(a, y0, c), U, AY, N, w, y1 - y0, rng, { low: (u) => low(u) - y0 });
  }
  for (const [a, c] of [[-ST.hW, -ST.hD], [ST.hW, -ST.hD], [-ST.hW, ST.hD], [ST.hW, ST.hD]]) {
    const gy = g(a, c);
    if (gy < ST.base - 0.05) chunkStone(b, new THREE.Matrix4().makeRotationY(rng() * 6.28).scale(V(0.26, 0.22, 0.26)).setPosition(a, gy - 0.06, c), rng, tone(0x8e8780, rng, 0.08, 0.02));
  }
}

// a woodpile along the right wall, under the eave: split rounds stacked across two skids
function woodpile(b, g, rng, occ) {
  const a0 = ST.hW + 0.14, a1 = ST.hW + 0.64, c0 = -3.3, c1 = -0.5;
  let base = -Infinity;
  for (let c = c0; c <= c1; c += 0.4) for (const a of [a0, a1]) base = Math.max(base, g(a, c));
  base += 0.1;
  for (const a of [a0 + 0.1, a1 - 0.1]) {
    sbox(b, a - 0.05, a + 0.05, base - 0.1, base, c0, c1, TILE.BARK, tone(0x5b4a3b, rng, 0.06), { grain: 'z' });
    for (const c of [c0 + 0.2, (c0 + c1) / 2, c1 - 0.2]) { const gy = g(a, c); if (base - 0.1 > gy) sbox(b, a - 0.06, a + 0.06, gy - 0.1, base - 0.1, c - 0.06, c + 0.06, TILE.WOOD, C(0x6e665a), { grain: 'y' }); }
  }
  const rows = 4;
  for (let j = 0; j < rows; j++) {
    let c = c0 + 0.08 + (j % 2) * 0.05;
    while (c < c1 - 0.08) {
      const r = 0.055 + rng() * 0.02, y = base + 0.06 + j * 0.125 + r * 0.6;
      if (j === rows - 1 && rng() < 0.3) { c += 2 * r + 0.01; continue; }
      b.cyl(V(a0 - 0.02 + rng() * 0.03, y, c + r), V(a1 + rng() * 0.03, y + (rng() - 0.5) * 0.02, c + r + (rng() - 0.5) * 0.03), r, r * 0.95, 6, TILE.BARK, tone(0x5f4c3a, rng, 0.1), { arc: rng() < 0.5 ? [Math.PI * 0.15, Math.PI * 1.85] : null, cap0: true, cap1: true, capCol: tone(0xc9b28e, rng, 0.08), phase: rng() * 6 });
      c += 2 * r + 0.012;
    }
  }
  occ.push(sobb(a0, a1, base, base + rows * 0.125, c0, c1));
  return [a0 - 0.05, a1 + 0.05, c0, c1];
}

// --- a store's yard: no tree, shrub, log or rock stands in it ---------------------------------------------------
// The mown yard round a landing (exclusionsFor) is centred on the entry point's own spot, which for some lies far out
// on the lake (Moose Lake's is 125 m out), so a store could stand in the woods with a pine through its porch. Each store
// keeps a yard (its footprint with room round it, the porch and the steps, a path down to the dock), and every tile's
// props step lets go of the vegetation standing in a yard: its instances are zeroed (drawn as nothing; tiles.js
// prepares their culling again) and its trunks and rocks moved out of the walker's way.
const yards = [];
function inYard(Y, x, z, pad = 0) {
  const dx = x - Y.x, dz = z - Y.z, a = dx * Y.ax + dz * Y.az, b = dx * Y.bx + dz * Y.bz;
  for (const [a0, a1, b0, b1] of Y.rects) if (a >= a0 - pad && a <= a1 + pad && b >= b0 - pad && b <= b1 + pad) return true;
  return false;
}
// Round world (2026-11-02, the owner: "Outfitter is not accessible ... there are trees growing up through it"): the near
// ring (thicket.js) planted its poles and canopy trunks in the yards too, knowing only the mown lawn round the entry
// point. Whether (x, z) lies in any store's yard grown by pad metres, and the ring told of each yard as it is set
// (onYard: fn([x0, z0, x1, z1])) so the chunks there are planted again without it.
export function yardBlocked(x, z, pad = 0) {
  for (const Y of yards) {
    const dx = x - Y.x, dz = z - Y.z, r = Y.r + pad;
    if (dx > r || dx < -r || dz > r || dz < -r) continue;
    if (inYard(Y, x, z, pad)) return true;
  }
  return false;
}
const yardFns = [];
export function onYard(fn) { yardFns.push(fn); }
// a store's yard as built ({ ep, x, z, ax, az, bx, bz, rects, r }: b toward its dock), or null (stream E3: the truck)
// a clearing round something else that stands in the woods or the shallows (finds.js): a yard of its own, kept for the
// session, let go of in the tiles that are in and in every one that comes later
export function clearGround(T, Y) {
  if (yards.some((q) => q.ep === Y.ep)) return;
  yards.push(Y);
  for (const fn of yardFns) fn([Y.x - Y.r - 2, Y.z - Y.r - 2, Y.x + Y.r + 2, Y.z + Y.r + 2]); // (the near ring planted again without it, as at a store)
  for (const e of T.tiles.values()) if (e.state === 'ready') clearYards(e, [Y], T.world.tileMetres);
}
export function yardOf(ep) { return yards.find((Y) => Y.ep === Number(ep)) || null; }
function clearYards(e, list, size) {
  if (!e || !e.veg || e.ox === undefined) return 0;
  const near = list.filter((Y) => Y.x + Y.r > e.ox && Y.x - Y.r < e.ox + size && Y.z + Y.r > e.oz && Y.z - Y.r < e.oz + size);
  if (!near.length) return 0;
  const hit = (x, z) => near.some((Y) => inYard(Y, x, z));
  const wetHit = (x, z) => near.some((Y) => Y.wet && inYard({ ...Y, rects: Y.wet }, x, z));
  const anyWet = near.some((Y) => Y.wet);
  let n = 0;
  for (const vm of e.veg) {
    const lake = vm.userData.sp === undefined; // the lake plants: kept, but off a trailhead's landing (its yard's wet rects)
    if (lake && !anyWet) continue;
    const test = lake ? wetHit : hit;
    const A = vm.instanceMatrix.array, N = vm.instanceMatrix.count;
    let any = false;
    for (let i = 0; i < N; i++) {
      const o = i * 16;
      if (A[o] === 0 && A[o + 5] === 0 && A[o + 10] === 0) continue;
      if (test(A[o + 12] + e.ox, A[o + 14] + e.oz)) { A.fill(0, o, o + 16); any = true; n++; }
    }
    if (!any) continue;
    const l = vm.userData.lod;
    for (const m of [vm, ...(l && l.groups && l.groups.meshes ? l.groups.meshes : [])]) {
      m.instanceMatrix.needsUpdate = true;
      const st = m.userData.cull;
      if (st) { st.ready = false; for (const P of [st.view, st.c0, st.c1]) if (P) P.userData.sigN = -1; }
    }
  }
  const C = e.collide;
  if (C) {
    const T = C.trunks, R = C.rocks;
    for (let o = 0; o < T.length; o += 3) if (hit(T[o] + e.ox, T[o + 1] + e.oz)) { T[o] = -1e7; T[o + 1] = -1e7; }
    for (let o = 0; o < R.length; o += 15) if (hit(R[o] + e.ox, R[o + 2] + e.oz)) { R[o] = -1e7; R[o + 2] = -1e7; if (e.shapes) e.shapes.delete(o / 15); }
  }
  return n;
}

// Where a store stands in its landing's frame F: { ao, b0, floorY, rise } (see buildStore).
function storeSite(ctx, F, ep, dock, pd) {
  const lawn = 31, steps = (floorY, ao, b0) => {
    // where the flight down from the door ends, as porchAndSteps builds it (risers of STEP_RISE to the lowest ground across
    // it), and a tread more (cabins-2: the old estimate's taller risers let the real flight run on onto the dock)
    const ys = floorY - 0.04, front = b0 + ST.hD + pd, gLow = (c) => Math.min(F.S(ao + DOOR.a - 0.63, c), F.S(ao + DOOR.a, c), F.S(ao + DOOR.a + 0.63, c));
    let n = 1;
    for (; n < 32; n++) if ((ys - gLow(front + (n - 1) * STEP_RUN + 0.25)) / n <= STEP_RISE) break;
    return front + n * STEP_RUN;
  };
  // (cabins-2) the portage trails near the landing, as points a metre apart: no store, porch, steps or rack within
  // SITE.trail of one (none stands in a portage's way); and the dock's foot, where the way from the door goes
  const trail = [], [lx, lz] = F.W(0, 0);
  for (const p of ctx.world.portagesPublic()) { // (st-l: never toward a story carry)
    const pts = p.pts || [];
    for (let k = 0; k + 1 < pts.length; k++) {
      const [x0, z0] = pts[k], [x1, z1] = pts[k + 1];
      if (Math.min(Math.hypot(x0 - lx, z0 - lz), Math.hypot(x1 - lx, z1 - lz)) > 90 + Math.hypot(x1 - x0, z1 - z0)) continue;
      const m = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0)));
      for (let j = 0; j <= m; j++) trail.push([x0 + ((x1 - x0) * j) / m, z0 + ((z1 - z0) * j) / m]);
    }
  }
  const dockFoot = dock.back - DOCK.treads * DOCK.run; // (as far as the dock's steps can reach on any ground drawn)
  let best = null;
  for (let b0 = -10.5; b0 >= -32; b0 -= 1) for (const ao of [0, -2.5, 2.5, -5, 5, -7.5, 7.5, -10, 10, -12.5, 12.5]) {
    let gmax = -Infinity, gmin = Infinity, bad = false, wild = 0;
    for (let a = -ST.hW - 0.2; a <= ST.hW + 0.25 && !bad; a += 1.6) for (let c = -ST.hD; c <= ST.hD + pd + 0.01; c += 1.45) {
      const [wx, wz] = F.W(ao + a, b0 + c);
      if (ctx.tg.shoreAt(wx, wz) < 1.5) { bad = true; break; }
      if (Math.hypot(wx - ep.x, wz - ep.z) > lawn) wild = 0.3; // out of the mown yard: the woods are cleared for it
      if (c <= ST.hD) { const y = F.S(ao + a, b0 + c); gmax = Math.max(gmax, y); gmin = Math.min(gmin, y); }
    }
    if (bad) continue;
    // the rack beside it (buildStore: on the side away from the dock) on dry ground too
    const ra = ao + (ao > 1 ? ST.hW + 2.3 : -(ST.hW + 2.3)), rb = b0 + 1.2;
    let rmin = Infinity;
    for (const a of [-0.7, 0.7]) for (const c of [-2.6, 0, 2.6]) { const [wx, wz] = F.W(ra + a, rb + c); if (ctx.tg.shoreAt(wx, wz) < 1.0) bad = true; rmin = Math.min(rmin, F.S(ra + a, rb + c)); }
    if (bad) continue;
    const [cx, cz] = F.W(ao, b0 + pd / 2), wl = waterNear(ctx.tg, cx, cz, 4);
    if (Math.min(gmin, rmin) < wl + STORE_DRY) continue; // ground at the water's level: under it, or awash
    const floorY = Math.max(gmax + 0.3, gmin + 0.45, wl + STORE_CLEAR), foot = steps(floorY, ao, b0);
    const [fx, fz] = F.W(ao + DOOR.a, foot + 0.3);
    if (ctx.tg.shoreAt(fx, fz) < 0.5) continue; // the steps' foot in the water
    if (foot > dockFoot - SITE.gap && Math.abs(ao + DOOR.a) < dock.hw + 1.6) continue; // onto the dock or its steps (SITE.gap: room for the flight the LiDAR ground may make longer)
    // clear of the trails: the store with its porch and steps, and the rack, SITE.trail and more from every point
    if (trail.length) {
      const [sx, sz] = F.W(ao, b0), [rx, rz] = F.W(ra, rb), X = F.X, Z = F.Z;
      const off = (px, pz, x, z, ha, hb0, hb1) => { const dx = px - x, dz = pz - z, a = Math.abs(dx * X.x + dz * X.z) - ha, b = dx * Z.x + dz * Z.z; return Math.hypot(Math.max(0, a), Math.max(0, hb0 - b, b - hb1)); };
      if (trail.some(([px, pz]) => off(px, pz, sx, sz, ST.hW + 0.3, -ST.hD, foot - b0 + 0.3) < SITE.trail || off(px, pz, rx, rz, 0.75, -2.6, 2.6) < SITE.trail)) continue;
    }
    // the door toward the dock: the way from the foot of the steps to the foot of the dock's, against the store's front
    const turn = (Math.atan2(Math.abs(ao + DOOR.a), dockFoot - foot) * 180) / Math.PI;
    if (turn > SITE.turn) continue;
    const score = floorY - gmin + wild + 0.06 * Math.abs(b0 + 12) + 0.05 * Math.abs(ao) + SITE.turnCost * Math.max(0, turn - 25);
    if (!best || score < best.score) best = { score, ao, b0, floorY, rise: +(floorY - gmin).toFixed(2), turn: +turn.toFixed(0) };
  }
  if (best) return best;
  // nowhere fits: straight back from the dock, far enough for its steps
  let b0 = Math.min(-11, dockFoot - 2.4 - pd - ST.hD), floorY = 0;
  for (let it = 0; it < 6; it++) {
    let gmax = -Infinity, gmin = Infinity;
    for (let a = -ST.hW; a <= ST.hW + 1e-6; a += 1) for (let c = -ST.hD; c <= ST.hD + 1e-6; c += 1) { const y = F.S(a, b0 + c); gmax = Math.max(gmax, y); gmin = Math.min(gmin, y); }
    const [cx, cz] = F.W(0, b0);
    floorY = Math.max(gmax + 0.3, gmin + 0.45, waterNear(ctx.tg, cx, cz, 4) + STORE_CLEAR);
    const foot = steps(floorY, 0, b0);
    if (foot <= dockFoot - SITE.gap) return { ao: 0, b0, floorY, rise: +(floorY - gmin).toFixed(2), fallback: true };
    b0 -= foot - (dockFoot - SITE.gap) + 0.05;
  }
  return { ao: 0, b0, floorY, fallback: true };
}

// The store at its landing: where it stands (back from the dock's land end by the porch or stoop, its steps and a path's
// width; the floor a little over the highest ground under it), the kit turned into place and recoloured, the parts
// built here, the sign over the door and the cork board, the walker's obstacles and the layout.
function* buildStore(ctx, F, rng, ep, group, pieces, dock, site) {
  if (!storeKit) yield* buildStoreKit();
  const t0 = performance.now(), took = storeStats.stores[ep.ep] = [];
  const look = lookOf(ep, ctx.world), porch = !!look.porch, name = outfitterName(ep), K = storeKit;
  // Where it stands: of the spots back from the dock and to either side of it, the one whose floor stands least over the
  // ground under it, that is dry, inside the outfitter's mown yard (exclusionsFor: 36 m round the landing, so no tree
  // stands in it), and whose steps come down behind the dock's land end or beside it. ao: across, b0: back (its centre).
  // (landingPlan chose the site: storeSite)
  const { ao, b0, floorY } = site;
  const G = (a, bb) => F.G(ao + a, bb);
  const gC = (a, c) => G(a, b0 + c) - floorY; // the ground in the store's frame
  const O = F.P(ao, floorY, b0), X = F.X, Z = F.Z, ratio = (() => {
    const d = roleColours(DEF_LOOK), l = roleColours(look);
    return [null, 1, 2, 3, 4].map((k) => (k ? [l[k].r / Math.max(1e-4, d[k].r), l[k].g / Math.max(1e-4, d[k].g), l[k].b / Math.max(1e-4, d[k].b)] : null));
  })();
  // the parts built here, in the store's frame
  const b = new RoleBuilder(), occ = [...shellBoxes()];
  roofCover(b, look.roofKind, C(look.roof), rng);
  const pr = porchAndSteps(b, porch, gC, look, rng, occ);
  foundation(b, gC, rng, look.porch);
  chimney(b, ST, (a) => sheath(a) + ST.th, gC, rng);
  const pile = woodpile(b, gC, rng, occ);
  const here = b.build();
  occlude(here, occ, { ground: (a, c) => gC(a, c), rays: 8, reach: 0.9, floor: 0.35 });
  if (porch) { // under the porch roof (the bake's rays are too short to meet it): the snow blows in over the front boards only
    const P = here.getAttribute('position').array, N = here.getAttribute('normal').array, A = here.getAttribute('aOcc'), [a0, a1, s0, s1] = pr.deck;
    for (let v = 0; v < A.count; v++) {
      const x = P[v * 3], y = P[v * 3 + 1], c = P[v * 3 + 2];
      if (N[v * 3 + 1] > 0.7 && y > -0.1 && y < 1 && x > a0 - 0.01 && x < a1 + 0.01 && c > s0 && c < s1 + 0.01) A.setX(v, Math.min(A.getX(v), 0.68 + 0.18 * ((c - s0) / (s1 - s0)) ** 3));
    }
  }
  const hereRoles = b.r;
  took.push(+(performance.now() - t0).toFixed(1));
  yield;
  const t1 = performance.now();
  const geo = joinArrays([placeArrays(K, O, X, Z, ratio, K.r), placeArrays(arraysOf(here), O, X, Z, ratio, hereRoles)]);
  const mesh = new THREE.Mesh(geo, propMaterial());
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.name = `store ${ep.ep}`;
  group.add(mesh);
  const glass = new THREE.Mesh(joinArrays([placeArrays(K.glass, O, X, Z)]), propMaterial());
  glass.castShadow = false; glass.receiveShadow = true; glass.matrixAutoUpdate = false; glass.name = `store ${ep.ep} glass`;
  group.add(glass);
  // the name over the door, and the cork board inside it
  const at = (a, y, c) => F.P(ao + a, floorY + y, b0 + c), yawOf = (v) => Math.atan2(v.x, v.z);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.5), signMaterial(name));
  sign.position.copy(at(0, 3.12, ST.hD + 0.056)); sign.rotation.y = yawOf(Z);
  sign.receiveShadow = true; sign.matrixAutoUpdate = false; sign.updateMatrix();
  group.add(sign);
  const B = IN.board, cv = document.createElement('canvas'); cv.width = BOARD_PX[0]; cv.height = BOARD_PX[1];
  drawBoard(cv);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 16;
  const cork = new THREE.Mesh(new THREE.PlaneGeometry(B.b1 - B.b0, B.y1 - B.y0), makeToonMaterial({ vertexColors: false, map: tex, side: THREE.DoubleSide }));
  cork.position.copy(at(ST.iW - 0.02, (B.y0 + B.y1) / 2, (B.b0 + B.b1) / 2)); cork.rotation.y = yawOf(X.clone().negate());
  cork.receiveShadow = true; cork.matrixAutoUpdate = false; cork.updateMatrix(); cork.name = `store ${ep.ep} board`;
  group.add(cork);
  // the sheet spread on the map table, flat on its top, the long way along the store
  {
    const M = IN.maps, q = new THREE.Quaternion().setFromAxisAngle(AY, yawOf(Z)).multiply(new THREE.Quaternion().setFromAxisAngle(AX, -Math.PI / 2));
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.74), mapSheetMaterial());
    sheet.position.copy(at((M.a0 + M.a1) / 2 + 0.02, M.h + 0.003, (M.b0 + M.b1) / 2 - 0.16)); sheet.quaternion.copy(q);
    sheet.receiveShadow = true; sheet.matrixAutoUpdate = false; sheet.updateMatrix(); sheet.name = `store ${ep.ep} map`;
    group.add(sheet);
  }
  // the painted signs inside and the map of the country, one mesh; what burns after dark, shown while the glass is not
  const signs = new THREE.Mesh(signsGeometry(O, X, Z, ctx.world), innerSignMaterial(ctx.world)), glow = new THREE.Mesh(setInFrame(glowGeometry(ST.hD, IN.lamp), O, X, Z), glowMaterial());
  signs.name = `store ${ep.ep} signs`; glow.name = `store ${ep.ep} glow`; signs.receiveShadow = true; glow.visible = false;
  for (const m of [signs, glow]) { m.matrixAutoUpdate = false; group.add(m); }
  // the walker: the walls (a gap at the door), the floor and the porch or stoop and each step to stand on, what stands
  // inside, the porch posts, the woodpile, the rack
  // (fb2 C, with stream E's player.js: the floor and the deck are `store`, each tread `stair` and the flight's side walls
  // and the rails `wall`, with a top at their real height for the camera: none of them is vaulted or climbed)
  const box = (a0, a1, c0, c1, top, tag = null) => {
    const [x, z] = F.W(ao + (a0 + a1) / 2, b0 + (c0 + c1) / 2), o = { x, z, ux: X.x, uz: X.z, hx: Math.abs(a1 - a0) / 2, hz: Math.abs(c1 - c0) / 2, box: true };
    if (top !== undefined) o.top = floorY + top;
    if (tag) o[tag] = true;
    ctx.obstacles.push(o);
  };
  const I = IN;
  box(-ST.hW, DOOR.a0, ST.iD, ST.hD); box(DOOR.a1, ST.hW, ST.iD, ST.hD);
  box(ST.iW, ST.hW, -ST.hD, ST.hD); box(-ST.hW, -ST.iW, -ST.hD, ST.hD); box(-ST.hW, ST.hW, -ST.hD, -ST.iD);
  box(-ST.hW, ST.hW, -ST.hD, ST.hD, 0, 'store');
  box(pr.deck[0], pr.deck[1], pr.deck[2], pr.deck[3], -0.04, 'store');
  for (const t of pr.treads) box(t.a0, t.a1, t.b0, t.b1, t.y, 'stair');
  for (const w of pr.walls) {
    if (!w.r) { box(w.a0, w.a1, w.b0, w.b1, w.top, 'wall'); continue; }
    const [x, z] = F.W(ao + w.a, b0 + w.b); // the newel post at a wall's foot: round
    ctx.obstacles.push({ x, z, r: w.r, top: floorY + w.top, wall: true });
  }
  for (const g of [I.food, I.tackle]) box(g.a - g.d / 2, g.a + g.d / 2, g.b0, g.b1 + (g.rack || 0));
  box(I.gear.a0, I.gear.a1, I.gear.b0, I.gear.b1);
  box(I.maps.a0, I.maps.a1, I.maps.b0, I.maps.b1);
  box(I.counter.a0 - 0.04, I.counter.a1, I.counter.b0, I.counter.b1 + 0.05);
  box(I.stove.a0, I.stove.a1, I.stove.b0, I.stove.b1);
  box(I.wood.a0, I.wood.a1, I.wood.b0, I.wood.b1);
  box(DOOR.a0 - 0.08, DOOR.a0 + 0.02, ST.iD - 1.12, ST.iD); // the open door
  { const [x, z] = F.W(ao + I.chair.a, b0 + I.chair.b); ctx.obstacles.push({ x, z, r: 0.26 }); }
  for (const [a, c] of pr.posts) { const [x, z] = F.W(ao + a, b0 + c); ctx.obstacles.push({ x, z, r: 0.08 }); }
  if (pr.bench) box(...pr.bench);
  for (const r of pr.rails) box(r[0], r[1], r[2], r[3], r[4], 'wall');
  box(...pile);
  pieces.push(...buildRack(ctx, F, rng, ao + (ao > 1 ? ST.hW + 2.3 : -(ST.hW + 2.3)), b0 + 1.2));
  // the yard: the store and its porch, steps, rack and woodpile with room round them, and a path down to the dock
  {
    const foot = pr.foot, dockC = dock.back - b0, pa0 = Math.min(DOOR.a, -ao) - 1.8, pa1 = Math.max(DOOR.a, -ao) + 1.8;
    const rects = [[-ST.hW - 4.2, ST.hW + 4.2, -ST.hD - 4, foot + 1.5], [pa0, pa1, foot, Math.max(foot, dockC + 1)]];
    const r = Math.max(...rects.flatMap(([a0, a1, c0, c1]) => [Math.hypot(a0, c0), Math.hypot(a1, c0), Math.hypot(a0, c1), Math.hypot(a1, c1)]));
    const [yx, yz] = F.W(ao, b0), Y = { ep: ep.ep, x: yx, z: yz, ax: X.x, az: X.z, bx: Z.x, bz: Z.z, rects, r };
    const i = yards.findIndex((q) => q.ep === ep.ep);
    if (i >= 0) yards[i] = Y; else yards.push(Y);
    for (const fn of yardFns) fn([yx - r - 2, yz - r - 2, yx + r + 2, yz + r + 2]);
    const T = ctx.world.tiles, size = ctx.world.tileMetres;
    let cleared = clearYards(ctx.entry, [Y], size);
    if (T && T.tiles) for (const e of T.tiles.values()) if (e !== ctx.entry && e.state === 'ready') cleared += clearYards(e, [Y], size);
    site.cleared = cleared;
  }
  // the layout
  const cx = F.W(ao, b0)[0], cz = F.W(ao, b0)[1];
  const W2 = (a, c) => { const [x, z] = F.W(ao + a, b0 + c); return { x, z }; };
  const at3 = (a, y, c) => { const [x, z] = F.W(ao + a, b0 + c); return { x, y: floorY + y, z }; };
  const heading = (da, dc) => { const dx = X.x * da + Z.x * dc, dz = X.z * da + Z.z * dc; return Math.atan2(-dz, dx); };
  const hot = (key, a0, a1, y0, y1, c0, c1) => { const [x, z] = F.W(ao + (a0 + a1) / 2, b0 + (c0 + c1) / 2); return { key, x, z, y: floorY + (y0 + y1) / 2, hx: (a1 - a0) / 2, hy: (y1 - y0) / 2, hz: (c1 - c0) / 2, heading: heading(1, 0) }; };
  const L = {
    ep: ep.ep, name, look, floorY, site, centre: { x: cx, z: cz }, front: heading(0, 1), axes: { a: { x: X.x, z: X.z }, b: { x: Z.x, z: Z.z } }, size: { hW: ST.hW, hD: ST.hD, iW: ST.iW, iD: ST.iD },
    inside: (x, z) => { const dx = x - cx, dz = z - cz, a = dx * X.x + dz * X.z, c = dx * Z.x + dz * Z.z; return Math.abs(a) < ST.iW && Math.abs(c) < ST.iD; },
    door: { ...W2(DOOR.a, ST.hD + 0.45), y: floorY - 0.04, heading: heading(0, -1) },
    counter: { ...W2(0.6, I.counter.b1 + 0.6), heading: heading(0, -1), at: at3(1.1, I.counter.h, (I.counter.b0 + I.counter.b1) / 2) },
    keeper: { ...W2(1.0, (I.counter.b0 + I.back.b1) / 2), heading: heading(0, 1) },
    board: { ...W2(ST.iW - 0.62, (B.b0 + B.b1) / 2), heading: heading(1, 0), at: at3(ST.iW - 0.02, (B.y0 + B.y1) / 2, (B.b0 + B.b1) / 2) },
    wall: { ...W2(-ST.iW + 0.62, (I.pegs.b0 + I.pegs.b1) / 2), heading: heading(-1, 0), at: at3(-ST.iW + 0.05, (I.pegs.y0 + I.pegs.y1) / 2, (I.pegs.b0 + I.pegs.b1) / 2) },
    shelves: [
      { kind: 'food', ...W2(I.food.a - I.food.d / 2 - 0.6, 0.2), heading: heading(1, 0), at: at3(I.food.a - I.food.d / 2, 0.8, 0.2) },
      { kind: 'tackle', ...W2(I.tackle.a - I.tackle.d / 2 - 0.6, 0.4), heading: heading(1, 0), at: at3(I.tackle.a - I.tackle.d / 2, 0.8, 0.4) },
      { kind: 'gear', ...W2(I.gear.a0 - 0.6, (I.gear.b0 + I.gear.b1) / 2), heading: heading(1, 0), at: at3(I.gear.a0, 1.0, (I.gear.b0 + I.gear.b1) / 2) },
    ],
    mapTable: { ...W2(I.maps.a0 - 0.6, (I.maps.b0 + I.maps.b1) / 2), heading: heading(1, 0), at: at3((I.maps.a0 + I.maps.a1) / 2, I.maps.h, (I.maps.b0 + I.maps.b1) / 2) },
    lamp: at3(I.lamp.a, I.lamp.y, I.lamp.b),
    dockSide: (() => { const [x, z] = F.W(dock.hw + 1.3, dock.len * 0.65); return { x, z }; })(),
    dockLand: (() => { const [x, z] = F.W(0, dock.back + 0.5); return { x, z }; })(),
    dockFoot: (() => { const [x, z] = F.W(0, dock.foot - 0.6); return { x, z }; })(), // on the bank at the foot of the dock's steps
    // fb2 C: tying up at the dock (outfitter.js): where you step out onto its deck beside a canoe tied at dockSide, and
    // the way the dock runs out to the water (a heading, as player.heading's)
    dockDeck: (() => { const [x, z] = F.W(dock.hw - 0.45, dock.len * 0.65); return { x, z, y: dock.deckY }; })(),
    dockHeading: Math.atan2(-F.Z.z, F.Z.x),
    // co-op (the owner, 2026-11-01: two friends tied up in one spot, one canoe drawn in the other): the dock's berths,
    // the first the old dockSide/dockDeck, then the other side, then both sides further out (outfitter.js berthFor)
    dockBerths: [[1, 0.65], [-1, 0.65], [1, 0.9], [-1, 0.9]].map(([s, u]) => {
      const [x, z] = F.W(s * (dock.hw + 1.3), dock.len * u), [dx, dz] = F.W(s * (dock.hw - 0.45), dock.len * u);
      return { side: { x, z }, deck: { x: dx, z: dz, y: dock.deckY } };
    }),
    stepsFoot: W2(pr.ca, pr.foot + 0.6),
    // wc C: the porch bench under the front window (porchAndSteps out.bench: a0, a1, c0, c1 in the store's frame, its seat
    // 0.46 over the floor), two spots facing out to the yard, in c.layout.seats's shape (player.js sitAt)
    seats: pr.bench ? [0.3, 0.7].map((u, i) => ({ kind: 'bench', id: `porch:${i}`, ...W2(pr.bench[0] + (pr.bench[1] - pr.bench[0]) * u, (pr.bench[2] + pr.bench[3]) / 2), y: floorY + 0.46, heading: heading(0, 1), ax: X.x, az: X.z })) : [],
    stairs: { low: pr.low, a: +pr.ca.toFixed(3), foot: +pr.foot.toFixed(3), width: +pr.width.toFixed(2), treads: pr.treads.length, rise: pr.treads.length ? +(pr.treads[0].y - (pr.treads[1] ? pr.treads[1].y : pr.treads[0].y - 0.15)).toFixed(3) : 0, walled: pr.walls.filter((w) => w.r).length }, // fb2 C
    // fb2 C: what E opens in the store, as boxes for the pointer (pointer.js: centre x, y, z, half sizes hx along the
    // store's a, hy up, hz along its b, turned `heading`): the whole of each shelf unit, so it opens from either side
    hot: [
      hot('food', I.food.a - I.food.d / 2, I.food.a + I.food.d / 2, 0, I.food.h + 0.12, I.food.b0, I.food.b1),
      hot('tackle', I.tackle.a - I.tackle.d / 2, I.tackle.a + I.tackle.d / 2, 0, I.tackle.h + 0.12, I.tackle.b0, I.tackle.b1 + I.tackle.rack),
      hot('gear', I.gear.a0, I.gear.a1, 0, I.gear.h, I.gear.b0, I.gear.b1),
      hot('wall', -ST.iW, -ST.iW + 0.14, I.pegs.y0 - 0.05, I.pegs.y1 + 0.05, I.pegs.b0, I.pegs.b1),
      hot('board', ST.iW - 0.1, ST.iW, B.y0 - 0.05, B.y1 + 0.05, B.b0, B.b1),
      hot('maps', I.maps.a0, I.maps.a1, 0, I.maps.h + 0.06, I.maps.b0, I.maps.b1),
      hot('counter', I.counter.a0, I.counter.a1, 0, I.counter.h + 0.06, I.counter.b0, I.counter.b1),
    ],
    boardCanvas: cv, boardTex: tex, mesh, glass, glow,
  };
  stores.set(ep.ep, L);
  notePlace(L); // round 2 markers: where the store stands, for a release outfitter-places.json was not made for
  storeNews.push(L);
  took.push(+(performance.now() - t1).toFixed(1));
  geo.addEventListener('dispose', () => { if (stores.get(ep.ep) === L) { stores.delete(ep.ep); tellStore(null, ep.ep); } tex.dispose(); });
}

// The canoe rack: two timber trestles, posts set in the ground, two cross bars each on knee braces, tied
// along the bottom; a canoe upside down on each pair of bars, along the rack, bows to the lake.
const HULL_COLOURS = [0xc5a46e, 0x5b7a5a, 0x9c4b3b, 0xa9aca8, 0x4d6a82];
let hullOcc = null;
function hullGeo(shell, wood, cane) {
  const b = new PropBuilder();
  buildHull(b, shell, shell.clone().offsetHSL(0, -0.05, 0.06), wood, cane);
  const g = b.build();
  if (!hullOcc) { const w = new PropBuilder(); const W = C(0xffffff); buildHull(w, W, W, W, W); const wg = w.build(); bakeSelf(wg, { rays: 10, reach: 0.6, floor: 0.35 }); hullOcc = wg.getAttribute('aOcc').array.slice(); }
  g.getAttribute('aOcc').array.set(hullOcc);
  return g;
}
function buildRack(ctx, F, rng, ra, rb) {
  const b = new PropBuilder(), occ = [], out = [];
  const tb = [rb - 1.25, rb + 1.25], pa = [ra - 0.62, ra + 0.62];
  let base = -Infinity;
  for (const s of tb) for (const a of pa) base = Math.max(base, F.G(a, s));
  const timber = tone(0xa8987c, rng, 0.05), lo = base + 0.66, hi = base + 1.36, top = base + 1.6;
  ctx.obstacles.push({ x: F.W(ra, rb)[0], z: F.W(ra, rb)[1], ux: F.Z.x, uz: F.Z.z, hx: 2.6, hz: 0.75, box: true });
  for (const s of tb) {
    for (const a of pa) {
      const g = F.G(a, s) - 0.4;
      b.box(F.P(a, (g + top) / 2, s), F.X, F.Y, F.Z, 0.05, (top - g) / 2, 0.05, TILE.WOOD, tone(0xa8987c, rng, 0.06), { grain: 'y', endTile: TILE.END });
    }
    for (const y of [lo, hi]) {
      b.box(F.P(ra, y, s + 0.075), F.X, F.Y, F.Z, 0.74, 0.065, 0.025, TILE.WOOD, timber, { grain: 'x', endTile: TILE.END });
      for (const side of [-1, 1]) { // knee braces under the bar from each post
        const p0 = F.P(ra + side * 0.57, y - 0.36, s + 0.075), p1 = F.P(ra + side * 0.27, y - 0.06, s + 0.075), along = p1.clone().sub(p0), L = along.length(); along.normalize();
        const up = F.Z.clone().cross(along).normalize();
        b.box(p0.clone().add(p1).multiplyScalar(0.5), along, up, F.Z, L / 2, 0.035, 0.02, TILE.WOOD, timber, { grain: 'x' });
      }
      occ.push(obb(F.P(ra, y, s + 0.075), F.X, F.Y, F.Z, 0.74, 0.065, 0.025));
    }
  }
  for (const side of [-1, 1]) b.box(F.P(ra + side * 0.695, base + 0.36, rb), F.X, F.Y, F.Z, 0.02, 0.06, 1.38, TILE.WOOD, timber, { grain: 'z' });
  // the hulls: upside down, gunwales on the bars
  const pick = Math.floor(rng() * HULL_COLOURS.length), cols = [HULL_COLOURS[pick], HULL_COLOURS[(pick + 1 + Math.floor(rng() * (HULL_COLOURS.length - 1))) % HULL_COLOURS.length]];
  const yaw = Math.atan2(-F.Z.z, F.Z.x), u = 1.25 / 2.5, gw = hullProfile(u).g + 0.025;
  const hulls = [];
  [lo, hi].forEach((y, k) => {
    const g = hullGeo(tone(cols[k], rng, 0.04), tone(0x5e4530, rng, 0.05), C(0xb39b74));
    const m = new THREE.Matrix4().makeRotationY(yaw).multiply(new THREE.Matrix4().makeRotationX(Math.PI)).setPosition(F.P(ra, y + 0.065 + gw, rb + (rng() - 0.5) * 0.2));
    g.applyMatrix4(m);
    hulls.push(g);
    occ.push(obb(F.P(ra, y + 0.065 + 0.33, rb), F.Z, F.Y, F.X, 2.35, 0.3, 0.4));
  });
  const geo = b.build();
  occlude(geo, occ, { ground: localGround(ctx), rays: 10, reach: 0.8, floor: 0.32 });
  out.push(geo);
  for (const [k, g] of hulls.entries()) { occlude(g, occ.filter((o, i) => i !== occ.length - 2 + k), { ground: localGround(ctx), rays: 8, reach: 0.9, floor: 0.4 }); out.push(g); }
  return out;
}

// The game-loop round (each outfitter its own): a painted board on two posts beside the foot of the dock, facing the
// water, saying what kind of place it is (a lodge's café and cabins, a river post's shuttles, a trout camp, live bait),
// in the routed letters of the trail signs: part of the outfitter's own merged mesh, no draw call of its own.
const KIND_SIGN = {
  lodge: [['LODGE', 'CAFE - CABINS'], 0x3f5443],
  'river post': [['RIVER POST', 'CANOES - SHUTTLES'], 0x6f6a60],
  'trout camp': [['TROUT CAMP', 'CABINS - GUIDES'], 0x4f6272],
  'bait shop': [['LIVE BAIT', 'LEECHES - CRAWLERS'], 0x8a3e2c],
};
function kindSign(ctx, plan, dock, ep, rng) {
  const prof = outfitterProfile(ep.ep, ctx.world), K = prof && KIND_SIGN[prof.kind];
  if (!K) return null;
  const F = plan.F, a = -(dock.hw + 1.9), bb = (Number.isFinite(dock.foot) ? dock.foot : dock.back) - 1.4;
  const [x, z] = F.W(a, bb);
  if (ctx.tg.shoreAt(x, z) < 0.6) return null; // (no room on dry ground beside the dock)
  const S = frame(ctx, x, z, plan.d), g = Math.min(S.G(-0.55, 0), S.G(0.55, 0)), top = g + 1.55, b = new PropBuilder();
  for (const u of [-0.5, 0.5]) {
    const gp = S.G(u, 0);
    b.box(S.P(u, (gp - 0.35 + top) / 2, 0), S.X, S.Y, S.Z, 0.045, (top - gp + 0.35) / 2, 0.045, TILE.WOOD, tone(0x7f6851, rng, 0.05), { grain: 'y', endTile: TILE.END });
    ctx.obstacles.push({ x: S.W(u, 0)[0], z: S.W(u, 0)[1], r: 0.12, low: true });
  }
  const by = top - 0.28, hw = 0.68, hh = 0.25, face = 0.07, col = tone(K[1], rng, 0.03);
  b.box(S.P(0, by, face), S.X, S.Y, S.Z, hw, hh, 0.022, TILE.PAINT, col, { grain: 'x', skip: ['+z'] });
  b.face([S.P(-hw, by + hh, face + 0.022), S.P(hw, by + hh, face + 0.022), S.P(hw, by - hh, face + 0.022), S.P(-hw, by - hh, face + 0.022)], TILE.PAINT, col, { ref: S.P(0, by, 0) });
  routedLines(b, S, K[0], by + hh - 0.06, face + 0.024, 1.2, 0.13, S.P(0, by, 0));
  const geo = b.build();
  occlude(geo, [obb(S.P(0, by, face), S.X, S.Y, S.Z, hw, hh, 0.03)], { ground: localGround(ctx), rays: 8, reach: 0.6, floor: 0.35 });
  return geo;
}

// --- the trailheads (game-loop round, stream B) ------------------------------------------------------------------
// An entry point with no outfitter: a gravel lot where the store's yard would have been (landingPlan's site, the spot
// round ramps grades a way up to from the water), a worn path down to the landing, the Forest Service's brown sign at
// the lot's lake side ("WELCOME TO THE BOUNDARY WATERS CANOE AREA WILDERNESS", the entry point's place and number) and
// the permit box on its post beside it, a few logs round the lot. All of it goes into the tile's own meshes (the decal
// and the props' merged mesh), so a trailhead costs no draw call. Its layout goes to trailhead.js.
const headPlans = new Map(); // ep → the plan, kept for the session (as siteKept: the site is chosen once)
export function trailheadPlan(ctx, ep) { // (exported, round 4: scripts/r2-outfitter-places.mjs writes each lot for scripts/roads.mjs)
  const key = ep.key || ep.ep;
  let P = headPlans.get(key);
  if (P) return P;
  if (ep.lot) { P = lotPlan(ctx, ep); headPlans.set(key, P); return P; }
  const plan = landingPlan(ctx, ep, siteKept.get(key) || null);
  if (!siteKept.has(key)) siteKept.set(key, { ao: plan.site.ao, b0: plan.site.b0, fallback: plan.site.fallback, turn: plan.site.turn });
  const F = plan.F, d = plan.d, X = { x: d.z, z: -d.x };
  let [lx, lz] = F.W(plan.site.ao, plan.site.b0 - 2);
  // the whole lot on dry ground: back from the water until its edge is (Little Gabbro's and Clearwater's sites sit close)
  // (up the shore's own slope, away from the nearest water, while that gains and the path stays short)
  for (let i = 0; i < 30 && ctx.tg.shoreAt(lx, lz) < LOT_R + 2; i++) {
    const dd = ctx.tg.deeperDir(lx, lz), nx = lx - dd.x, nz = lz - dd.z;
    if (ctx.tg.shoreAt(nx, nz) <= ctx.tg.shoreAt(lx, lz) || Math.hypot(nx - plan.x, nz - plan.z) > 40) break;
    lx = nx; lz = nz;
  }
  // the water a canoe is set down in: out from the landing until it floats
  let wx = plan.x, wz = plan.z;
  for (let i = 0; i < 80 && ctx.tg.shoreAt(wx, wz) > -1.4; i++) { wx += d.x * 0.5; wz += d.z * 0.5; }
  // the sign on the lot's lake side (a little off the path's line), the box beside it
  const toLand = Math.hypot(plan.x - lx, plan.z - lz) || 1, ux = (plan.x - lx) / toLand, uz = (plan.z - lz) / toLand;
  const [sx, sz, bx, bz] = signSpots(ctx.world, lx, lz, ux, uz, X);
  P = { plan, F, d, X, u: { x: ux, z: uz }, lot: { x: lx, z: lz }, water: { x: wx, z: wz }, sign: { x: sx, z: sz }, box: { x: bx, z: bz } };
  headPlans.set(key, P);
  return P;
}
// Round 2 (entry points true to life): a portage-first start, a lot at the road's end (or where an outfitter's boat
// leaves you) and the opening portage from its edge. u from the lot to where the trail is joined (ep.open.join; at the
// trail's own end, along the trail toward the lake); the sign by the trail's mouth, the box beside it; the canoe comes
// off the roof onto the lot's ground beside the way out (water: where it is set down, dry). The landing is the trail's
// lake end, where the carry puts in.
// the sign at the lot's edge toward the trail, a little to one side, the permit box beside it; round 4: neither on a road
// (a landing's road runs down past the lot to the water: the truck's way out), the other side, else further round the lot
function signSpots(world, lx, lz, ux, uz, X) {
  const at = (side, back) => { const ax = ux * (LOT_R + 0.9) + X.x * 2.6 * side, az = uz * (LOT_R + 0.9) + X.z * 2.6 * side, c = Math.cos(back * side), sn = Math.sin(back * side);
    const sx = lx + ax * c - az * sn, sz = lz + ax * sn + az * c, bx = sx + X.x * 1.5 * side, bz = sz + X.z * 1.5 * side; return [sx, sz, bx, bz]; };
  for (const [side, back] of [0, 0.6, 1.2, 1.8, 2.4, 3.0].flatMap((b) => [[1, b], [-1, b]])) { // (round the lot from the trail's side to the far one)
    const q = at(side, back);
    if (!world || !world.roads || (!onRoad(world, q[0], q[1], 1.4) && !onRoad(world, q[2], q[3], 1.4))) return q;
  }
  return at(1, 0);
}
function lotPlan(ctx, ep) {
  const w = ctx.world, o = ep.open, p = o ? w.portages[o.i] : null, lot = { x: ep.lot.x, z: ep.lot.z };
  const pts = p ? (o.end === 1 ? p.pts : p.pts.slice().reverse()) : null;
  const join = o && o.join ? o.join : pts ? { x: pts[0][0], z: pts[0][1] } : { x: ep.x, z: ep.z };
  let ux = join.x - lot.x, uz = join.z - lot.z, L = Math.hypot(ux, uz);
  if (L < LOT_R + 1 && pts) { // (the lot at the trail's end: the way out along the trail, a few points in)
    const q = pts[Math.min(pts.length - 1, 3)]; ux = q[0] - lot.x; uz = q[1] - lot.z; L = Math.hypot(ux, uz);
  }
  if (!(L > 0.1)) { ux = 1; uz = 0; L = 1; }
  ux /= L; uz /= L;
  const X = { x: uz, z: -ux }, d = { x: ux, z: uz };
  const end = pts ? pts[pts.length - 1] : [ep.x, ep.z];
  const plan = { x: end[0], z: end[1], d, lot: true };
  const [sx, sz, bx, bz] = signSpots(w, lot.x, lot.z, ux, uz, X);
  // the canoe off the roof: across the lot from the sign, along the way out
  const water = { x: lot.x - X.x * 3.2 + ux * 1.5, z: lot.z - X.z * 3.2 + uz * 1.5, dry: true };
  return { plan, F: null, d, X, u: { x: ux, z: uz }, lot, water, sign: { x: sx, z: sz }, box: { x: bx, z: bz }, join, lotMode: true };
}
// the lot and its path, as rows of the trail decal (worn to gravel and soil)
function trailheadDecal(ctx, ep, decal) {
  const P = trailheadPlan(ctx, ep), { lot, u } = P, nx = -u.z, nz = u.x;
  // across the lot from its back to its lake side, each row as wide as the circle there
  let prev = -1;
  for (let k = 0; k <= 10; k++) {
    const s = -LOT_R + (2 * LOT_R * k) / 10, hw = Math.max(1.2, Math.sqrt(Math.max(0, LOT_R * LOT_R - s * s)));
    const r = decal.row(ctx, lot.x + u.x * s, lot.z + u.z * s, nx, nz, hw, 1, 0.82 + 0.1 * hash2(ep.ep, k, 3), 0);
    if (prev >= 0) decal.join(prev, r);
    prev = r;
  }
  // the path down to the landing, from the lot's edge (round 2: a portage-first lot's, to where the trail is joined)
  const a = [lot.x + u.x * (LOT_R - 0.5), lot.z + u.z * (LOT_R - 0.5)], b = P.lotMode ? [P.join.x, P.join.z] : [P.plan.x, P.plan.z];
  const m = [(a[0] + b[0]) / 2 + P.X.x * 0.8, (a[1] + b[1]) / 2 + P.X.z * 0.8];
  if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 2) campPath(ctx, [a, m, b], decal, { hw: 0.75, wear: 0.42 }, ep.ep * 31 + 7);
  return lot;
}
// a board's routed letters (the portage sign's way: a quad per letter from the glyph atlas), centred at (0, top) on the
// board's face in frame F, each line at most maxW wide
function routedLines(b, F, lines, top, face, maxW, LH, ref) {
  const GAP = LH * 0.35, longest = Math.max(...lines.map((l) => l.length));
  const fw = (ch) => (ch === '.' || ch === "'" ? 0.42 : ch === ' ' ? 0.55 : ch === 'I' || ch === '1' ? 0.62 : 1);
  const q = (u0, v0, u1, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  lines.forEach((line, li) => {
    const gw = Math.min(LH * SIGN_GLYPH_ASPECT, maxW / Math.max(longest, 1)), gh = Math.min(LH, (gw / SIGN_GLYPH_ASPECT) * 1.12);
    const y = top - li * (gh + GAP), wTot = [...line].reduce((t, ch) => t + fw(ch) * gw, 0);
    let a = -wTot / 2;
    for (const ch of line) {
      const f = fw(ch), wd = f * gw;
      if (ch !== ' ') {
        const [u0, v0, u1, v1] = signGlyphUv(ch), du = ((u1 - u0) * (1 - f)) / 2;
        b.face([F.P(a, y, face), F.P(a + wd, y, face), F.P(a + wd, y - gh, face), F.P(a, y - gh, face)], TILE.SIGN, C(0xffffff), { ref, uvs: q(u0 + du, v0, u1 - du, v1) });
      }
      a += wd;
    }
  });
}
const BROWN = 0x5a4330, BROWN_POST = 0x6b5440;
// a trailhead's way down to the water, kept clear (buildTrailhead's yard): the path's half width, and the landing's apron (m
// either side of the landing-to-water line, and how far up the path it starts)
export const TH_WAY = { path: 3.2, apron: 4.5, up: 5 };
function buildTrailhead(ctx, ep, pieces) {
  const P = trailheadPlan(ctx, ep), rng = mulberry32(8803 + ep.ep * 17);
  const b = new PropBuilder(), occ = [];
  // the sign: two posts and a wide board facing the lot (its frame's +Z toward the lot)
  const S = frame(ctx, P.sign.x, P.sign.z, { x: -P.u.x, z: -P.u.z }), g = Math.min(S.G(-0.95, 0), S.G(0.95, 0)), top = g + 2.05;
  for (const a of [-0.85, 0.85]) {
    const gp = S.G(a, 0);
    b.box(S.P(a, (gp - 0.4 + top) / 2, 0), S.X, S.Y, S.Z, 0.06, (top - gp + 0.4) / 2, 0.06, TILE.WOOD, tone(BROWN_POST, rng, 0.05), { grain: 'y', endTile: TILE.END });
    ctx.obstacles.push({ x: S.W(a, 0)[0], z: S.W(a, 0)[1], r: 0.16, low: true });
  }
  const by = top - 0.52, hw = 1.05, hh = 0.46, bb = 0.08, board = tone(BROWN, rng, 0.03);
  b.box(S.P(0, by, bb), S.X, S.Y, S.Z, hw, hh, 0.025, TILE.WOOD, board, { grain: 'x', skip: ['+z'] });
  b.face([S.P(-hw, by + hh, bb + 0.025), S.P(hw, by + hh, bb + 0.025), S.P(hw, by - hh, bb + 0.025), S.P(-hw, by - hh, bb + 0.025)], TILE.WOOD, board, { ref: S.P(0, by, 0) });
  b.box(S.P(0, by + hh + 0.05, bb - 0.02), S.X, S.Y, S.Z, hw + 0.08, 0.04, 0.09, TILE.WOOD, tone(BROWN_POST, rng, 0.04), { grain: 'x' }); // the little roof
  const place = String(ep.name || '').toUpperCase().replace(/[–—]/g, '-').replace(/\s+LAKES?$/, ' L.').replace(/\s+RIVER$/, ' R.').replace(/[^A-Z0-9.' -]/g, '').replace(/\s+/g, ' ').trim();
  routedLines(b, S, ['WELCOME TO THE', 'BOUNDARY WATERS', 'CANOE AREA WILDERNESS'], by + hh - 0.07, bb + 0.027, 1.8, 0.115, S.P(0, by, 0));
  // the plate under it: the place and the entry point's number
  const py = by - hh - 0.2, phw = 0.7, phh = 0.16;
  b.box(S.P(0, py, bb), S.X, S.Y, S.Z, phw, phh, 0.02, TILE.WOOD, board, { grain: 'x', skip: ['+z'] });
  b.face([S.P(-phw, py + phh, bb + 0.02), S.P(phw, py + phh, bb + 0.02), S.P(phw, py - phh, bb + 0.02), S.P(-phw, py - phh, bb + 0.02)], TILE.SIGN, C(0xffffff), { ref: S.P(0, py, 0), uvs: (() => { const [u0, v0, u1, v1] = signGlyphUv(' '); return [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]; })() });
  routedLines(b, S, [place || 'ENTRY', `ENTRY POINT ${ep.ep}`], py + phh - 0.035, bb + 0.022, 1.3, 0.11, S.P(0, py, 0));
  occ.push(obb(S.P(0, by, bb), S.X, S.Y, S.Z, hw, hh, 0.03));
  // the permit box: a brown steel box on a post, a slanted lid
  const B = frame(ctx, P.box.x, P.box.z, { x: -P.u.x, z: -P.u.z }), gb = B.G(0, 0), btop = gb + 1.15;
  b.box(B.P(0, (gb - 0.3 + btop) / 2, 0), B.X, B.Y, B.Z, 0.05, (btop - gb + 0.3) / 2, 0.05, TILE.WOOD, tone(BROWN_POST, rng, 0.05), { grain: 'y', endTile: TILE.END });
  b.box(B.P(0, btop + 0.2, 0.02), B.X, B.Y, B.Z, 0.2, 0.2, 0.13, TILE.METAL, tone(0x4f3d2c, rng, 0.03));
  b.face([B.P(-0.22, btop + 0.42, -0.15), B.P(0.22, btop + 0.42, -0.15), B.P(0.22, btop + 0.38, 0.19), B.P(-0.22, btop + 0.38, 0.19)], TILE.METAL, tone(0x3f3125, rng, 0.03), { ref: B.P(0, btop + 0.2, 0) });
  ctx.obstacles.push({ x: P.box.x, z: P.box.z, r: 0.2, low: true });
  occ.push(obb(B.P(0, btop + 0.2, 0.02), B.X, B.Y, B.Z, 0.2, 0.2, 0.13));
  // logs round the lot's edge, the wheel stops (not on the path's side)
  const L = frame(ctx, P.lot.x, P.lot.z, P.u);
  for (const ang of [1.2, 1.9, 2.6, 3.3, 4.0, 4.7, 5.4]) {
    if (rng() < 0.25) continue;
    const a = Math.sin(ang) * (LOT_R - 0.4), c = Math.cos(ang) * (LOT_R - 0.4), gy = L.G(a, c);
    const along = L.D(Math.cos(ang), 0, -Math.sin(ang)), up = new THREE.Vector3(0, 1, 0), across = along.clone().cross(up).normalize();
    b.box(L.P(a, gy + 0.09, c), along, up, across, 0.9 + rng() * 0.3, 0.1, 0.11, TILE.BARK, tone(0x6d5a44, rng, 0.06), { grain: 'x', endTile: TILE.END });
  }
  const geo = b.build();
  occlude(geo, occ, { ground: localGround(ctx), rays: 8, reach: 0.7, floor: 0.35 });
  pieces.push(geo);
  // a stone or two by the landing (not a lot's: its landing is the far end of the carry)
  const sb = new PropBuilder();
  for (let k = 0; k < (P.lotMode ? 0 : 3); k++) {
    const t = 0.5 + k * 0.7, sx = P.plan.x - P.d.x * (1.2 + t) + P.X.x * (k - 1) * 1.9, sz = P.plan.z - P.d.z * (1.2 + t) + P.X.z * (k - 1) * 1.9;
    if (ctx.tg.shoreAt(sx, sz) < 0.4) continue;
    stone(sb, V(sx - ctx.ox, ctx.H(sx, sz) - 0.12, sz - ctx.oz), 0.32 + rng() * 0.2, rng() * 6.28, rng, { up: 0.6, deep: 1.2 });
  }
  if (sb.count) pieces.push(sb.build());
  // the lot and the path to the water are a yard: the trees, brush and rocks there let go (as a store's, clearYards).
  // (The game-loop playthrough: Snowbank's and Lake One's landings were walled in by brush, the path a 4 m slot that
  // ended a metre past the landing, the shore's shrubs and the reeds standing between it and the water where the canoe
  // comes in, and the camera behind you in the bushes. TH_WAY: the path's half width; the landing's apron runs from a
  // few metres up the path out to where the canoe floats, wide enough to come in a little off the line, and keeps the
  // lake plants off it too: a landing's shallows are trodden bare.)
  {
    const fr = (x, z) => { const dx = x - P.lot.x, dz = z - P.lot.z; return [dx * P.X.x + dz * P.X.z, dx * P.u.x + dz * P.u.z]; };
    let rects, wet;
    if (P.lotMode) { // (round 2: a portage-first lot: the lot, the sign and its way to the trail; the trail clears its own)
      const jb = Math.max(LOT_R, fr(P.join.x, P.join.z)[1]);
      rects = [[-LOT_R - 1.5, LOT_R + 1.5, -LOT_R - 1.5, LOT_R + 1.5], [-TH_WAY.path, TH_WAY.path, 0, jb + 1], [-0.3, 4.6, LOT_R, LOT_R + 2.2]];
      wet = [];
    } else {
      const [la, lb] = fr(P.plan.x, P.plan.z), [wa, wb] = fr(P.water.x, P.water.z);
      const far = Math.max(lb, wb) + 1.5, a0 = Math.min(la, wa) - TH_WAY.apron, a1 = Math.max(la, wa) + TH_WAY.apron;
      rects = [[-LOT_R - 1.5, LOT_R + 1.5, -LOT_R - 1.5, LOT_R + 1.5], [-TH_WAY.path, TH_WAY.path, 0, lb + 1], [-0.3, 4.6, LOT_R, LOT_R + 2.2], [a0, a1, lb - TH_WAY.up, far]];
      wet = [[a0, a1, lb - 1, far]];
    }
    const r = Math.max(...rects.flatMap(([q0, q1, c0, c1]) => [Math.hypot(q0, c0), Math.hypot(q1, c0), Math.hypot(q0, c1), Math.hypot(q1, c1)])) + 1;
    const Y = { ep: ep.key || ep.ep, x: P.lot.x, z: P.lot.z, ax: P.X.x, az: P.X.z, bx: P.u.x, bz: P.u.z, rects, wet, r };
    const i = yards.findIndex((q) => q.ep === Y.ep);
    if (i >= 0) yards[i] = Y; else yards.push(Y);
    for (const fn of yardFns) fn([Y.x - r - 2, Y.z - r - 2, Y.x + r + 2, Y.z + r + 2]);
    const T = ctx.world.tiles, size = ctx.world.tileMetres;
    clearYards(ctx.entry, [Y], size);
    if (T && T.tiles) for (const e of T.tiles.values()) if (e !== ctx.entry && e.state === 'ready') clearYards(e, [Y], size);
  }
  // the layout (trailhead.js): world metres; headings as player.heading's (forward = (cos h, -sin h))
  const hd = (x, z) => Math.atan2(-z, x);
  const lotY = ctx.H(P.lot.x, P.lot.z);
  const door = { x: P.lot.x + P.u.x * (LOT_R - 2), z: P.lot.z + P.u.z * (LOT_R - 2) };
  const layout = {
    ep: ep.ep, name: trailheadName(ep), place: ep.name,
    landing: { x: P.plan.x, z: P.plan.z }, d: { x: P.d.x, z: P.d.z },
    // (round 2: a portage-first lot's canoe is set down dry in the lot, along the way out; start and the opening carry)
    water: P.lotMode ? { x: P.water.x, z: P.water.z, heading: hd(P.u.x, P.u.z), dry: true } : { x: P.water.x, z: P.water.z, heading: hd(P.X.x, P.X.z) },
    start: ep.start || null, drop: ep.drop || null, open: ep.open || null, head: !!ep.key,
    lot: { x: P.lot.x, z: P.lot.z, r: LOT_R, y: lotY },
    sign: { x: P.sign.x, z: P.sign.z, y: by, hx: hw, hy: hh + 0.3, hz: 0.2, heading: hd(S.X.x, S.X.z), faces: hd(-P.u.x, -P.u.z) },
    box: { x: P.box.x, z: P.box.z, y: btop + 0.2 },
    door: { ...door, y: ctx.H(door.x, door.z), heading: hd(P.u.x, P.u.z) },
  };
  setTrailhead(layout); // (kept when its tile goes: the layout is only where things are; built again with the tile)
  return layout;
}

// --- campsites -------------------------------------------------------------------------------------------------
// A BWCA site: the steel fire grate on its legs in a ring of rocks, higher at the back, ash and charred ends
// in it; a split-log bench on two rounds; the latrine box back in the woods; the granite ledge down to the water.
// No tent: you pitch your own (camp.js), on the flattest clear spot by the ring, which the site keeps as
// c.layout = { fire: { x, z, y, a }, pad: { x, z, fdx, fdz }, bench: { x, z, ax, az }, seats: [{ kind, id, x, z, y,
// heading, ax, az }], latrine?: { x, z } } in world metres (fire.a: the grate's bearing; pad.fd: the way the door faces,
// to the fire; bench.a: along the log; seats: where you sit, wc C). Recorded when the site's tile builds its props (the
// same every time: the search reads the drawn ground).
// tuning: a tent pad steeper than PAD_STEEP m of rise across its 2.4 m square (about 10°) is looked for again PAD_RINGS m
// out from the ring, all the way round
const PAD_STEEP = 0.6, PAD_RINGS = [6, 8, 10], CAMP_FIRE_DRY = 2;
// the way's bearing out of the ring (unit xz): toward its point 8 m out (or its end)
function wayHeading(way, fx, fz) {
  let p = way[way.length - 1];
  for (const q of way) if (Math.hypot(q[0] - fx, q[1] - fz) >= 8) { p = q; break; }
  const dx = p[0] - fx, dz = p[1] - fz, L = Math.hypot(dx, dz);
  return L > 1 ? { x: dx / L, z: dz / L } : null;
}
// Where a campsite's fire ring is built: back from its point when that is near the water and, for a site the data puts
// out on the lake (65 of them), on up the bank to CAMP_FIRE_DRY metres from the shore (scripts/camp-access.mjs fireOf
// does the same). tg: the site's tile (its shore distance and the way to deeper water). Round 2 markers: also what
// scripts/r2-camp-fires.mjs writes to src/camp-fires.json, for the maps (world.js campSpot) without the tile.
export function campFireAt(tg, c) {
  const dir = tg.deeperDir(c.x, c.z);
  let fx = c.x - dir.x * (c.shore < 4 ? 6 : 0), fz = c.z - dir.z * (c.shore < 4 ? 6 : 0);
  for (let i = 0; i < 60 && tg.shoreAt(fx, fz) < CAMP_FIRE_DRY; i++) { const d = tg.deeperDir(fx, fz); fx -= d.x; fz -= d.z; }
  return { x: fx, z: fz };
}
function buildCampsite(ctx, c, pieces, ledges) {
  const { tg, ox, oz, H } = ctx;
  const crng = mulberry32(7 + (c.kx ?? Math.round(c.x)) * 31 + (c.kz ?? Math.round(c.z)) * 17);
  const a = hash2(c.kx ?? Math.round(c.x), c.kz ?? Math.round(c.z), 5) * 6.28; // (round flat: from the key, as camp-ramps.mjs reads it)
  const dir = tg.deeperDir(c.x, c.z);
  const { x: fx, z: fz } = campFireAt(tg, c);
  c.grate = { x: fx, z: fz }; // round 2 markers: the ring as built (scripts/r2-markers-test.mjs holds c.fire, the maps' spot, to it)
  const fy = H(fx, fz);
  // round world: the ledge lies down the way to the landing (world.js c.access), where that leaves the ring
  const A = c.access, toLand = A && A.way ? wayHeading(A.way, fx, fz) : null;
  const L = (x, y, z) => V(x - ox, y, z - oz);
  ctx.obstacles.push({ x: fx, z: fz, r: 1.0 });
  const b = new PropBuilder(), occ = [];
  // the ring: rocks round the grate, bigger and doubled at the back (away from the water)
  const n = 11 + Math.floor(crng() * 3), backX = -dir.x, backZ = -dir.z;
  for (let i = 0; i < n; i++) { // smooth uneven boulders shoulder to shoulder, long along the ring
    const t = (i / n) * 6.28 + (crng() - 0.5) * 0.12, ux = Math.cos(t), uz = Math.sin(t), r = 0.82 + (crng() - 0.5) * 0.07;
    const back = ux * backX + uz * backZ, s = (0.185 + crng() * 0.05) * (back > 0.3 ? 1.18 : 1);
    const x = fx + ux * r, z = fz + uz * r;
    stone(b, L(x, H(x, z) - s * 0.3, z), s, Math.atan2(-uz, ux) + Math.PI / 2 + (crng() - 0.5) * 0.5, crng, { up: 1.75 + (back > 0.45 ? 0.5 : 0), deep: 1.25, round: true, tint: tone(0x8d8a86, crng, 0.07, 0.01) });
  }
  // ash and charcoal in the ring, a low mound
  const rings = [0, 0.3, 0.66], segs = 10, ash = C(0xffffff), pt = (rr, k) => { const t = (k / segs) * 6.28, x = fx + Math.cos(t) * rr, z = fz + Math.sin(t) * rr; return L(x, H(x, z) + 0.012 + 0.035 * (1 - (rr / 0.66) ** 2), z); };
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < segs; k++) {
    const q = [pt(rings[i], k), pt(rings[i], k + 1), pt(rings[i + 1], k + 1), pt(rings[i + 1], k)];
    const uv = q.map((p) => [(p.x + ox) / 0.9, (p.z + oz) / 0.9]);
    if (i === 0) b.face([q[0], q[2], q[3]], TILE.ASH, ash, { ref: L(fx, fy - 1, fz), uvs: [uv[0], uv[2], uv[3]] });
    else b.face(q, TILE.ASH, ash, { ref: L(fx, fy - 1, fz), uvs: uv });
  }
  for (let k = 0; k < 2; k++) { // charred ends of wood
    const t = crng() * 6.28, l = 0.45 + crng() * 0.25, r = 0.05 + crng() * 0.025, cx = fx + (crng() - 0.5) * 0.3, cz = fz + (crng() - 0.5) * 0.3;
    const p0 = L(cx - Math.cos(t) * l / 2, H(cx, cz) + r * 0.7 + k * 0.03, cz - Math.sin(t) * l / 2), p1 = L(cx + Math.cos(t) * l / 2, H(cx, cz) + r * 0.7 + k * 0.03, cz + Math.sin(t) * l / 2);
    b.cyl(p0, p1, r, r * 0.9, 6, TILE.BARK, C(0x2b2724), { cap0: true, cap1: true, capCol: C(0x7d766c), phase: crng() });
  }
  // the grate: a frame of flat bar, round bars across it, angle-iron legs into the ground, a back rail
  const gy = fy + 0.3, ga = Math.atan2(backZ, backX), gX = V(-Math.sin(ga), 0, Math.cos(ga)), gZ = V(Math.cos(ga), 0, Math.sin(ga)), Y = V(0, 1, 0), iron = C(0xffffff), rust = C(0xe0a58c); // (the Unity game's: stout bars, rusted legs; the bars' tops where they were)
  const GP = (u, y, w) => L(fx + gX.x * u + gZ.x * w, y, fz + gX.z * u + gZ.z * w);
  for (const w of [-0.26, 0.26]) b.box(GP(0, gy, w), gX, Y, gZ, 0.43, 0.018, 0.02, TILE.METAL, iron, { grain: 'x' });
  for (const u of [-0.41, 0.41]) b.box(GP(u, gy, 0), gX, Y, gZ, 0.02, 0.018, 0.26, TILE.METAL, iron, { grain: 'z' });
  for (let k = 0; k < 7; k++) { const u = -0.333 + k * 0.111; b.cyl(GP(u, gy + 0.007, -0.25), GP(u, gy + 0.007, 0.25), 0.013, 0.013, 5, TILE.METAL, iron, {}); }
  for (const [u, w] of [[-0.4, -0.25], [0.4, -0.25], [-0.4, 0.25], [0.4, 0.25]]) { const x = fx + gX.x * u + gZ.x * w, z = fz + gX.z * u + gZ.z * w, g = H(x, z) - 0.22; b.box(L(x, (g + gy) / 2, z), gX, Y, gZ, 0.022, (gy - g) / 2, 0.022, TILE.METAL, rust, { grain: 'y' }); }
  b.cyl(GP(-0.41, gy + 0.16, 0.26), GP(0.41, gy + 0.16, 0.26), 0.013, 0.013, 5, TILE.METAL, iron, {});
  for (const u of [-0.41, 0.41]) b.box(GP(u, gy + 0.08, 0.26), gX, Y, gZ, 0.01, 0.08, 0.01, TILE.METAL, iron, { grain: 'y' });
  // the bench: a split log, flat face up, on two rounds standing in the ground
  const bx = fx + Math.cos(a) * 2.6, bz = fz + Math.sin(a) * 2.6, ax = -Math.sin(a), az = Math.cos(a);
  const rounds = [-0.72, 0.72].map((t) => { const x = bx + ax * t, z = bz + az * t; return { x, z, g: H(x, z) }; });
  const rTop = Math.max(rounds[0].g, rounds[1].g) + 0.26, bark = tone(0x6a5646, crng, 0.06);
  // (seeTop: the camera's line passes over it, camera.js; to the walker it has no top, a thing to go round, not onto.
  // The fb3 join: standing up off it the chase was pulled in to 0.45 m by a 4 m "wall" and eased back out)
  ctx.obstacles.push({ x: bx, z: bz, ux: ax, uz: az, hx: 1.1, hz: 0.25, box: true, seeTop: rTop + 0.18 });
  for (const r of rounds) b.cyl(L(r.x, r.g - 0.25, r.z), L(r.x, rTop, r.z), 0.19, 0.18, 14, TILE.BARK, bark, { cap1: true, capCol: C(0xcaa878), jitter: 0.1, rng: crng });
  const lr = 0.17, ly = rTop + lr;
  b.cyl(L(bx - ax * 1.05, ly, bz - az * 1.05), L(bx + ax * 1.05, ly + 0.01, bz + az * 1.05), lr, lr * 0.93, 12, TILE.BARK, bark, { arc: [Math.PI, Math.PI * 2], flatTile: TILE.SPLIT, flatCol: tone(0xb39e80, crng, 0.06), cap0: true, cap1: true, capCol: C(0xc9c2b4), up: Y });
  occ.push(obb(L(bx, ly - lr / 2, bz), V(ax, 0, az), Y, V(az, 0, -ax), 1.05, lr / 2, lr));
  const geo = b.build();
  occlude(geo, occ, { ground: localGround(ctx), rays: 8, reach: 0.6, floor: 0.4, bury: 0.15 });
  pieces.push(geo);
  // a granite ledge between the fire ring and the water
  if (c.shore < 30) campLedge(tg, c, fx, fz, toLand || dir, ox, oz, ledges, ctx.obstacles, H);
  if (A && A.steps) campSteps(tg, c, A.steps, ox, oz, ledges, ctx.obstacles, H);
  // the tent pad: the flattest clear spot nearby (off the ledge rocks, on dry ground, off the way up), door to the fire
  const rocks = [...ledges[0], ...ledges[1]].map((m) => ({ x: m.elements[12] + ox, z: m.elements[14] + oz, r: Math.hypot(m.elements[0], m.elements[1], m.elements[2]) }));
  // (round ramps: a switchback's flat turn is flat ground too; the pad keeps 2.6 m off the way's line)
  const way = A && A.way, offWay = (x, z) => { if (!way) return true; for (let i = 1; i < way.length; i++) { const [x0, z0] = way[i - 1], ex = way[i][0] - x0, ez = way[i][1] - z0, l2 = ex * ex + ez * ez || 1, t = Math.max(0, Math.min(1, ((x - x0) * ex + (z - z0) * ez) / l2)); if (Math.hypot(x - x0 - ex * t, z - z0 - ez * t) < 2.6) return false; } return true; };
  let best = null;
  for (let k = 0; k < 10; k++) {
    const ta = a + 2.2 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.55, cx = fx + Math.cos(ta) * 6, cz = fz + Math.sin(ta) * 6;
    if (tg.shoreAt(cx, cz) < 2.5 || !offWay(cx, cz)) continue;
    if (rocks.some((q) => Math.hypot(q.x - cx, q.z - cz) < q.r + 1.7)) continue;
    let lo = Infinity, hi = -Infinity;
    for (const [u, v] of [[-1.2, -1.2], [1.2, -1.2], [1.2, 1.2], [-1.2, 1.2], [0, 0]]) { const h = H(cx + u, cz + v); lo = Math.min(lo, h); hi = Math.max(hi, h); }
    const score = hi - lo + k * 0.02;
    if (!best || score < best.score) best = { score, x: cx, z: cz };
  }
  // tuning (the content join's leftover: the Sea Gull site's pad lay on a 19° slope): where the best of those is still
  // steep (PAD_STEEP m of rise across the pad), a wider look, PAD_RINGS m out from the ring all the way round
  if (!best || best.score > PAD_STEEP) {
    for (const r of PAD_RINGS) for (let k = 0; k < 24; k++) {
      const ta = a + (k / 24) * Math.PI * 2, cx = fx + Math.cos(ta) * r, cz = fz + Math.sin(ta) * r;
      if (tg.shoreAt(cx, cz) < 2.5 || !offWay(cx, cz)) continue;
      if (rocks.some((q) => Math.hypot(q.x - cx, q.z - cz) < q.r + 1.7)) continue;
      let lo = Infinity, hi = -Infinity;
      for (const [u, v] of [[-1.2, -1.2], [1.2, -1.2], [1.2, 1.2], [-1.2, 1.2], [0, 0]]) { const h = H(cx + u, cz + v); lo = Math.min(lo, h); hi = Math.max(hi, h); }
      const score = hi - lo + Math.abs(r - 6) * 0.03;
      if (!best || score < best.score) best = { score, x: cx, z: cz };
    }
  }
  const tx = best ? best.x : fx + Math.cos(a + 2.2) * 6, tz = best ? best.z : fz + Math.sin(a + 2.2) * 6;
  let fdx = fx - tx, fdz = fz - tz; const fl = Math.hypot(fdx, fdz) || 1; fdx /= fl; fdz /= fl;
  c.layout = { fire: { x: fx, z: fz, y: fy, a: ga }, pad: { x: tx, z: tz, fdx, fdz }, bench: { x: bx, z: bz, ax, az } };
  // wc C: the seats (player.js sitAt; stream A's E Sit): two spots on the split log's flat face (y its top, world), facing the
  // fire (heading as player.heading's), ax, az along the log; the latrine stays c.layout.latrine
  { const fh = Math.atan2(-(fz - bz), fx - bx), top = ly + lr; c.layout.seats = [-0.45, 0.45].map((t, i) => ({ kind: 'bench', id: `bench:${i}`, x: bx + ax * t, z: bz + az * t, y: top, heading: fh, ax, az })); }
  // the latrine back in the trees, away from the water: round world (the owner: "the latrine is usually farther than what
  // it is right now"), at the end of its faint trail (world.js c.access, scripts/camp-access.mjs: 45 to 75 m of walk
  // back from the ring, on flat ground) where the site has one; else 15 m back, as it was. `a`: the bearing it is set at
  // (cook.js latrineSpot)
  const la = Math.atan2(backZ, backX) + (crng() - 0.5) * 1.2;
  if (A && A.latrine) { const B = A.latrine; pieces.push(latrine(ctx, B.x, B.z, B.a, crng)); c.layout.latrine = { x: B.x, z: B.z, a: B.a }; }
  else { const lx = fx + Math.cos(la) * 15, lz = fz + Math.sin(la) * 15; if (tg.shoreAt(lx, lz) > 3) { pieces.push(latrine(ctx, lx, lz, la, crng)); c.layout.latrine = { x: lx, z: lz, a: la }; } } // hubs 3A: E at the box (camp.js)
}

// The granite ledge of a campsite, between the fire ring (fx, fz) and the water (dir points out to it): two or
// three stacks of layered flats lying along the slope, one big and the others smaller, or now and then a group
// of slanted rocks at one tilt (one big shard, the rest smaller) standing off to one side so the way from the
// landing to the fire stays open (those hold the walker off, the low flats are walked over). Every rock is
// seated on the drawn ground (H, the game's ground query) as placement.js seats the rocks of the woods on the
// mesh. Matrices go to ledges[0] (flats) and ledges[1] (slanted), tile-local.
function campLedge(tg, c, fx, fz, dir, ox, oz, ledges, obstacles, H = null) {
  const r = mulberry32((hash2(c.kx ?? Math.round(c.x), c.kz ?? Math.round(c.z), 13) * 4294967296) >>> 0);
  const ground = H || ((x, z) => meshHeightAt(tg, x, z));
  const place = (kind, x, z, az, tilt, spin, s, sq, tall) => {
    const y = seatRock(ground, ROCK_FOOT[kind], x, z, s, sq, tall, spin, az, tilt, tg.slopeAt(x, z));
    return new THREE.Matrix4().makeRotationY(az).multiply(new THREE.Matrix4().makeRotationZ(tilt)).multiply(new THREE.Matrix4().makeRotationY(spin))
      .scale(new THREE.Vector3(s * sq, s * tall, s * (2 - sq))).setPosition(x - ox, y, z - oz);
  };
  const kx = -dir.z, kz = dir.x; // along the shore
  if (r() < 0.25) {
    const az = r() * Math.PI * 2, tilt = 0.32 + r() * 0.3, side = r() < 0.5 ? -1 : 1, n = 2 + Math.floor(r() * 4);
    let o = 3 + r() * 1.5;
    for (let i = 0; i < n; i++) {
      const s = i === 0 ? 1.5 + r() * 0.8 : 0.45 + r() * 0.6, t = 3.5 + r() * 2;
      const x = fx + dir.x * t + kx * side * o, z = fz + dir.z * t + kz * side * o;
      o += s * (1.0 + r() * 0.5);
      if (tg.shoreAt(x, z) < -1.5) continue;
      ledges[1].push(ledgeRock(obstacles, 1, place(ROCK_KIND.block, x, z, az, tilt, (r() - 0.5) * 0.5, s, 0.85 + r() * 0.3, 0.85 + r() * 0.3), ox, oz, 1.7 * s));
    }
    return;
  }
  const n = 2 + Math.floor(r() * 2);
  for (let i = 0; i < n; i++) {
    const t = 2.5 + i * 2.8 + r() * 1.5, side = (r() - 0.5) * 7, s = i === 0 ? 1.4 + r() * 0.8 : 0.7 + r() * 0.7;
    const x = fx + dir.x * t + kx * side, z = fz + dir.z * t + kz * side;
    if (tg.shoreAt(x, z) < -1.5) continue;
    const bed = bedding(tg, x, z), tilt = Math.min(0.4, bed.angle * 0.85);
    ledges[0].push(ledgeRock(obstacles, 0, place(ROCK_KIND.slab, x, z, bed.angle < 0.04 ? r() * Math.PI * 2 : bed.az, tilt, r() * Math.PI * 2, s, 0.85 + r() * 0.3, 0.8 + r() * 0.3), ox, oz, 1.3 * s));
  }
}

// Round ramps 2: rock steps up a short steep pitch of a campsite's way (world.js c.access.steps, scripts/camp-ramps.mjs:
// [x, z, bearing] a tread every quarter metre of rise): a flat granite slab laid across the way at each, seated on the drawn
// ground as the ledge's flats are, a little skewed and of uneven size, stepped onto like them (ledges[0]).
function campSteps(tg, c, steps, ox, oz, ledges, obstacles, H = null) {
  const r = mulberry32((hash2(c.kx ?? Math.round(c.x), c.kz ?? Math.round(c.z), 29) * 4294967296) >>> 0);
  const ground = H || ((x, z) => meshHeightAt(tg, x, z));
  for (const [x, z, a] of steps) {
    if (tg.shoreAt(x, z) < 0.3) continue;
    const s = 0.55 + r() * 0.2, sq = 1.25 + r() * 0.2, tall = 0.55 + r() * 0.2, spin = (r() - 0.5) * 0.3, az = -a + Math.PI / 2;
    const y = seatRock(ground, ROCK_FOOT[ROCK_KIND.slab], x, z, s, sq, tall, spin, az, 0, tg.slopeAt(x, z));
    const m = new THREE.Matrix4().makeRotationY(az + spin).scale(new THREE.Vector3(s * sq, s * tall, s * (2 - sq))).setPosition(x - ox, y, z - oz);
    ledges[0].push(ledgeRock(obstacles, 0, m, ox, oz, 1.3 * s));
  }
}

// A ledge rock (matrix m, tile-local) to the walker: its own geometry where it stands, as the rocks of the woods are
// (collide.js RockShape; the low flats are stepped onto, the big shards stop him at their edge). Returns m.
function ledgeRock(obstacles, k, m, ox, oz, reach) {
  const e = m.elements, rec = [e[12], e[13], e[14], reach, 0, 0, e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10]];
  obstacles.push({ x: e[12] + ox, z: e[14] + oz, r: reach, rock: true, shape: new RockShape(ledgeGeos[k], rec, 0, ox, oz) });
  return m;
}

// The dome tent, a two-person one, built in its own frame (x along it, z across, the door at +z, y up from the
// ground): a rounded-rectangle dome for the fly, the vestibule bulging out over the door, the inner tent showing
// under the fly's hem, guy lines out to stakes; its occlusion baked once. Pitched by camp.js (buildTentMesh,
// tentPose) on the slope of the drawn ground where it stands. The flies come in muted colours.
export const TENT_COLOURS = [0xe0a233, 0x5c7a55, 0x56708a, 0xa8925f, 0x8d4f45];
const TA = 1.15, TB = 0.82, TH = 1.12;
export const TENT_SIZE = { a: TA, b: TB, h: TH }; // half length, half width, height (m)
let tentOcc = null;
function tentBuild(fly, inner, line, peg) {
  const b = new PropBuilder(), S = 16, K = 5;
  const foot = (t) => { const c = Math.cos(t), s = Math.sin(t); return [TA * Math.sign(c) * Math.abs(c) ** 0.62, TB * Math.sign(s) * Math.abs(s) ** 0.62]; };
  const hY = (r) => TH * Math.max(0, 1 - r ** 2.6) ** 0.55;
  const rHem = 0.997; // where the fly comes down to a hand's width off the ground
  const door = (t) => { const dt = ((((t - Math.PI / 2) % 6.2832) + 9.4248) % 6.2832) - 3.1416; return Math.exp(-((dt / 0.55) ** 2)); };
  // the panels sag a little between the poles (which run corner to corner, at t = pi/4 + k pi/2)
  const sag = (t, r) => 1 - 0.045 * Math.sin(2 * (t - Math.PI / 4)) ** 2 * sm(0.15, 0.6, r) * (1 - sm(0.85, 1, r));
  const flyPt = (t, r) => { const [fx, fz] = foot(t), k = (1.05 + 0.55 * door(t) * sm(0.45, 1.0, r / rHem)) * sag(t, r); return V(fx * r * k, (hY(r) + 0.035) * (0.97 + 0.03 * sag(t, r)) - 0.12 * door(t) * sm(0.7, 1.0, r / rHem), fz * r * k); };
  const grid = [];
  for (let i = 0; i <= K; i++) { const r = (i / K) ** 0.85 * rHem, row = []; for (let k = 0; k <= S; k++) row.push(flyPt((k / S) * 6.2832 + Math.PI / 4, r)); grid.push(row); }
  const seam = (k) => (k % 4 === 0 ? 0.84 : 1); // the poles' sleeves, corner to corner
  const nrm = (i, k) => {
    const a = grid[Math.min(K, i + 1)][k].clone().sub(grid[Math.max(0, i - 1)][k]), c = grid[i][(k + 1) % S].clone().sub(grid[i][(k - 1 + S) % S]);
    const n = c.cross(a).normalize(); const p = grid[i][k]; if (n.dot(V(p.x, p.y - 0.35, p.z)) < 0) n.negate(); if (i === 0) n.set(0, 1, 0); return n;
  };
  const N = grid.map((row, i) => row.map((_, k) => nrm(i, k % S)));
  for (let i = 0; i < K; i++) for (let k = 0; k < S; k++) {
    const q = [[i, k], [i, k + 1], [i + 1, k + 1], [i + 1, k]];
    // the door panel on the vestibule a shade darker, zipped down its middle
    const col = (ii, kk) => { const t = (kk / S) * 6.2832 + Math.PI / 4, dz = door(t) * sm(0.35, 0.6, ii / K); return fly.clone().multiplyScalar(seam(kk) * (1 - 0.05 * (ii / K)) * (1 - 0.14 * dz)); };
    const tri = (ids) => {
      const P = ids.map(([ii, kk]) => grid[ii][kk]), e = P[1].clone().sub(P[0]).cross(P[2].clone().sub(P[0])), nn = N[ids[0][0]][ids[0][1]];
      const order = e.dot(nn.clone().add(N[ids[2][0]][ids[2][1]])) >= 0 ? [0, 1, 2] : [0, 2, 1];
      for (const o of order) { const [ii, kk] = ids[o], p = grid[ii][kk]; b.vert(p, N[ii][kk], (kk / S) * 7, ii / K * 1.3, TILE.CANVAS, col(ii, kk)); }
    };
    tri([q[0], q[1], q[2]]); tri([q[0], q[2], q[3]]);
  }
  // the pole sleeves over the fly, hem to hem across the top, and the door's zip
  const sleeve = fly.clone().multiplyScalar(0.62);
  for (const t0 of [Math.PI / 4, Math.PI * 3 / 4]) {
    const line = [];
    for (let i = K; i >= 0; i--) line.push(flyPt(t0 + Math.PI, (i / K) ** 0.85 * rHem));
    for (let i = 1; i <= K; i++) line.push(flyPt(t0, (i / K) ** 0.85 * rHem));
    b.tube(line.map((p) => p.clone().add(V(p.x * 0.012, 0.012, p.z * 0.012))), 0.011, 4, TILE.CANVAS, sleeve);
  }
  const zip = []; for (let i = 2; i <= K; i++) { const p = flyPt(Math.PI / 2, (i / K) ** 0.85 * rHem); zip.push(p.add(V(0, 0.003, 0.006))); }
  b.tube(zip, 0.005, 3, TILE.PLAIN, fly.clone().multiplyScalar(0.5));
  // the inner tent's walls under the hem
  for (let k = 0; k < S; k++) {
    const t0 = (k / S) * 6.2832, t1 = ((k + 1) / S) * 6.2832, f0 = foot(t0), f1 = foot(t1), s = 0.97;
    const p = [V(f0[0] * s, 0.0, f0[1] * s), V(f1[0] * s, 0.0, f1[1] * s), V(f1[0] * s * 0.95, 0.22, f1[1] * s * 0.95), V(f0[0] * s * 0.95, 0.22, f0[1] * s * 0.95)];
    b.face(p, TILE.CANVAS, inner, { ref: V(0, 0.3, 0) });
  }
  // guy lines from the fly to stakes, and the stakes at the hem's corners
  for (const t of [0, Math.PI, Math.PI * 1.25, Math.PI * 1.75, Math.PI * 0.5]) {
    const r = t === Math.PI * 0.5 ? rHem : 0.72 * rHem, a = flyPt(t, r), [fx, fz] = foot(t), out = Math.hypot(fx, fz);
    const sx = (fx / out) * (out * 1.05 + (t === Math.PI * 0.5 ? 0.62 : 0.75)), sz = (fz / out) * (out * 1.05 + (t === Math.PI * 0.5 ? 0.62 : 0.75));
    b.tube([a, V(sx, 0.05, sz)], 0.0045, 3, TILE.PLAIN, line);
    b.box(V(sx, 0.0, sz), V(1, 0, 0), V(0, 1, 0), V(0, 0, 1), 0.006, 0.07, 0.006, TILE.METAL, peg, { grain: 'y' });
  }
  return b;
}
// A tent with a fly of `colour` (a hex or a THREE.Color), in its own frame (the door at +z, the ground at y = 0):
// one mesh of the props' material, its occlusion baked against itself and the ground under it. camp.js keeps a
// few and stands them where they are pitched (tentPose).
export function buildTentMesh(colour = TENT_COLOURS[0]) {
  shared();
  const fly = new THREE.Color(colour), inner = C(0xcfc7ad);
  const g = tentBuild(fly, inner, C(0xc8c2b0), C(0x8f8c86)).build();
  if (!tentOcc) { const W = C(0xffffff), w = tentBuild(W, W, W, W).build(); bakeSelf(w, { rays: 10, reach: 0.9, ground: 0, floor: 0.35 }); tentOcc = w.getAttribute('aOcc').array.slice(); }
  g.getAttribute('aOcc').array.set(tentOcc);
  occlude(g, [], { ground: 0, rays: 6, reach: 0.4, floor: 0.6, bury: 0.08 });
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, propMaterial());
  m.castShadow = true; m.receiveShadow = true; m.name = 'tent';
  return m;
}
// The A-frame tent (the starting kit's: "Two poles and a fly. It sags when it rains."), in the dome's frame turned end
// on: x across, z along the ridge with the door at the +z end, y up from the ground. An A of two poles at each end and
// a ridge pole between them hold the canvas (tent.js draws those stages); the rain fly goes over the ridge and down to
// a hand's width off the ground on either side, sagging a little between the poles, beaked out at the back and out over
// the door into a vestibule staked to the ground, its right flap rolled back and tied so the tent's door shows; guy lines
// from the ridge's ends and the eaves out to stakes. One mesh of the props' material, its occlusion baked once.
const AW = 0.8, AL = 1.1, AH = 1.05, AV = 0.62, AB = 0.24; // half width, half length (the ridge), ridge height, how far the vestibule and the back beak reach out
export const AFRAME_SIZE = { a: AW, b: AL, h: AH, vest: AV, back: AB, ahead: AL + AV + 0.72 };
const AEX = AW * 1.12, AEY = 0.13, AL1 = AL * 1.03; // the fly's eaves (out and up) and its ends along the ridge
export const aframeRidge = (z) => AH + 0.035 - 0.045 * (1 - (z / AL1) ** 2); // the ridge sags a little between the A's
let aframeOcc = null;
function aframeBuild(fly, line, peg) {
  const b = new PropBuilder(), K = 4, S = 8;
  // a point on side s's panel: u from the ridge (0) down to the eave (1), v along it from the back (-1) to the front (1);
  // the cloth sags between the poles, most in the middle of the panel
  const P = (s, u, v) => { const z = v * AL1, sag = 0.045 * Math.sin(Math.PI * u) * (1 - v * v); return V(s * (AEX * u - sag * 0.35), aframeRidge(z) * (1 - u) + AEY * u - sag, z); };
  const shadeOf = (u, v) => (u < 0.06 ? 0.8 : u > 0.94 ? 0.86 : 1) * (1 - 0.06 * u) * (Math.abs(v) > 0.97 ? 0.9 : 1); // the ridge's seam tape and the hem's binding darker
  for (const s of [-1, 1]) {
    const grid = [], N = [];
    for (let i = 0; i <= K; i++) {
      const row = [], nr = [];
      for (let k = 0; k <= S; k++) {
        const u = i / K, v = -1 + (2 * k) / S, e = 0.02, p = P(s, u, v);
        const du = P(s, Math.min(1, u + e), v).sub(P(s, Math.max(0, u - e), v)), dv = P(s, u, Math.min(1, v + e)).sub(P(s, u, Math.max(-1, v - e)));
        const n = dv.cross(du).normalize(); if (n.x * s + n.y * 0.2 < 0) n.negate();
        row.push(p); nr.push(n);
      }
      grid.push(row); N.push(nr);
    }
    for (let i = 0; i < K; i++) for (let k = 0; k < S; k++) {
      const q = [[i, k], [i, k + 1], [i + 1, k + 1], [i + 1, k]];
      const tri = (ids) => {
        const A = grid[ids[0][0]][ids[0][1]], B = grid[ids[1][0]][ids[1][1]], Cc = grid[ids[2][0]][ids[2][1]];
        const e = B.clone().sub(A).cross(Cc.clone().sub(A)), order = e.dot(N[ids[0][0]][ids[0][1]]) >= 0 ? [0, 1, 2] : [0, 2, 1];
        for (const o of order) { const [ii, kk] = ids[o], u = ii / K, v = -1 + (2 * kk) / S; b.vert(grid[ii][kk], N[ii][kk], (v * AL1) / 1.2, (u * 1.3) / 1.2, TILE.CANVAS, fly.clone().multiplyScalar(shadeOf(u, v))); }
      };
      tri([q[0], q[1], q[2]]); tri([q[0], q[2], q[3]]);
    }
  }
  // the ends: a short beak at the back, closed; the vestibule out over the door, its left flap zipped down to the stake
  // and its right one rolled back to the eave and tied (both sides of the cloth drawn, for the look in through the door)
  const Rb = V(0, aframeRidge(-AL1), -AL1), Bk = V(0, 0.08, -AL1 - AB), Rf = V(0, aframeRidge(AL1), AL1), F = V(0, 0.06, AL1 + AV);
  const E = (s, z) => V(s * AEX, AEY, z), end = fly.clone().multiplyScalar(0.9), under = fly.clone().multiplyScalar(0.55);
  for (const s of [-1, 1]) b.face([Rb, E(s, -AL1), Bk], TILE.CANVAS, end, { ref: V(0, 0.35, 0) });
  b.face([Rf, E(-1, AL1), F], TILE.CANVAS, fly.clone().multiplyScalar(0.84), { ref: V(0, 0.35, 0) });
  b.face([Rf, E(-1, AL1), F], TILE.CANVAS, under, { ref: V(-1, 0.6, AL1 + AV * 0.6) });
  b.tube([Rf.clone().add(V(0.004, 0.004, 0.004)), F.clone().add(V(0.004, 0.012, 0.006))], 0.006, 3, TILE.PLAIN, fly.clone().multiplyScalar(0.45)); // the zip
  const roll = [];
  for (let i = 0; i <= 6; i++) { const t = i / 6, p = Rf.clone().lerp(E(1, AL1), 0.12 + 0.86 * t); roll.push(p.add(V(0.02, 0.025, 0.035))); }
  b.tube(roll, (t) => 0.026 + 0.018 * Math.sin(Math.PI * t), 6, TILE.CANVAS, fly.clone().multiplyScalar(0.8), { cap0: true, cap1: true });
  for (const t of [0.38, 0.72]) { const p = roll[Math.round(t * 6)]; b.tube([p.clone().add(V(-0.02, 0.05, -0.02)), p.clone().add(V(0.04, -0.05, 0.03))], 0.008, 4, TILE.PLAIN, line); } // its ties
  // guy lines: the ridge's ends out along it, the eaves' middles out to the side; a stake at each and at the hem's corners
  const stake = (p) => b.box(p, V(1, 0, 0), V(0, 1, 0), V(0, 0, 1), 0.006, 0.07, 0.006, TILE.METAL, peg, { grain: 'y' });
  const guys = [[Rb.clone().add(V(0, 0.02, -0.01)), V(0, 0.02, -AL1 - AB - 0.62)], [Rf.clone().add(V(0, 0.02, 0.01)), V(0, 0.02, AL1 + AV + 0.38)]];
  for (const s of [-1, 1]) guys.push([P(s, 0.72, 0).add(V(s * 0.01, 0.01, 0)), V(s * (AEX + 0.62), 0.02, 0)]);
  for (const [a, g] of guys) { b.tube([a, g], 0.0045, 3, TILE.PLAIN, line); stake(g); }
  for (const s of [-1, 1]) for (const z of [-AL1, AL1]) stake(V(s * (AEX + 0.05), 0.0, z));
  stake(F.clone().setY(0)); stake(Bk.clone().setY(0));
  return b;
}
export function buildAFrameMesh(colour = TENT_COLOURS[0]) {
  shared();
  const g = aframeBuild(new THREE.Color(colour), C(0x3b3630), C(0x9a7a52)).build();
  if (!aframeOcc) { const W = C(0xffffff), w = aframeBuild(W, W, W).build(); bakeSelf(w, { rays: 10, reach: 0.9, ground: 0, floor: 0.35 }); aframeOcc = w.getAttribute('aOcc').array.slice(); }
  g.getAttribute('aOcc').array.set(aframeOcc);
  occlude(g, [], { ground: 0, rays: 6, reach: 0.4, floor: 0.6, bury: 0.08 });
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, propMaterial());
  m.castShadow = true; m.receiveShadow = true; m.name = 'tent-aframe';
  return m;
}
// Where a tent pitched at world (x, z) with its door facing (fdx, fdz) stands: on the slope of the ground under its
// footprint (ground(x, z): the drawn ground, tiles.js groundAt), its hem a little into it. Returns the world matrix
// and what it is to the walker, a box { x, z, ux, uz, hx, hz, box: true } (tiles.js treesNear, player.js). size: the
// tent's (TENT_SIZE, the dome's, or AFRAME_SIZE: its vestibule and back beak lengthen the box toward the door).
export function tentPose(ground, x, z, fdx, fdz, size = TENT_SIZE) {
  const A = size.a, B = size.b, Zf = V(fdx, 0, fdz), Xf = V(-fdz, 0, fdx);
  const at = (u, w) => { const px = x + Xf.x * u + Zf.x * w, pz = z + Xf.z * u + Zf.z * w; return V(px, ground(px, pz), pz); };
  const c00 = at(-A, -B), c11 = at(A, B), c01 = at(-A, B), c10 = at(A, -B);
  const up = c11.clone().sub(c00).cross(c01.clone().sub(c10)).normalize(); if (up.y < 0) up.negate();
  const Zt = Zf.clone().addScaledVector(up, -Zf.dot(up)).normalize(), Xt = up.clone().cross(Zt).normalize();
  const y = (c00.y + c11.y + c01.y + c10.y) / 4 - 0.03;
  const matrix = new THREE.Matrix4().makeBasis(Xt, up, Zt).setPosition(x, y, z);
  const fwd = size.vest ? (size.vest - (size.back || 0)) / 2 : 0.15, hz = size.vest ? B + (size.vest + (size.back || 0)) / 2 - 0.1 : B + 0.3;
  return { matrix, y, obstacle: { x: x + Zf.x * fwd, z: z + Zf.z * fwd, ux: Xf.x, uz: Xf.z, hx: A + 0.1, hz, box: true, tent: true } };
}
// The latrine: a fibreglass box with its lid down, set into the ground.
function latrine(ctx, x, z, ang, rng) {
  const b = new PropBuilder(), g = ctx.H(x, z), Y = V(0, 1, 0), X = V(Math.cos(ang + 0.4), 0, Math.sin(ang + 0.4)), Z = X.clone().cross(Y).negate();
  const L = (y) => V(x - ctx.ox, y, z - ctx.oz), body = tone(0x4d5b49, rng, 0.04);
  b.box(L(g + 0.14), X, Y, Z, 0.3, 0.3, 0.3, TILE.FIBRE, body, { grain: 'x' });
  b.box(L(g + 0.455), X, Y, Z, 0.27, 0.015, 0.27, TILE.FIBRE, body.clone().offsetHSL(0, 0, 0.04), { grain: 'x' });
  b.box(L(g + 0.445).addScaledVector(Z, -0.25), X, Y, Z, 0.08, 0.02, 0.02, TILE.METAL, C(0x6a6660), { grain: 'x' });
  ctx.obstacles.push({ x, z, r: 0.45 });
  const geo = b.build();
  occlude(geo, [obb(L(g + 0.14), X, Y, Z, 0.3, 0.3, 0.3)], { ground: localGround(ctx), rays: 8, reach: 0.5 });
  return geo;
}

// --- lost-and-found items for the task board: small, sitting on y = 0 in their own frame --------------------------
// A canoe paddle lying flat, x from its grip (-0.75) to its tip (+0.72): a round shaft, a T-grip, a blade with
// a ridge down its middle and a dark tip guard.
function paddle(b, rng, wood) {
  const Y = V(0, 1, 0), X = V(1, 0, 0), Z = V(0, 0, 1), r = 0.016;
  b.cyl(V(-0.72, r + 0.002, 0), V(0.16, r + 0.002, 0), r, r * 1.05, 7, TILE.WOOD, wood, { cap0: true, capCol: wood });
  b.box(V(-0.745, r + 0.004, 0), X, Y, Z, 0.028, 0.017, 0.055, TILE.WOOD, wood.clone().offsetHSL(0, 0, -0.04), { grain: 'z' });
  const half = (x) => (x < 0.1 ? 0.02 : x < 0.36 ? 0.02 + 0.086 * Math.sin(((x - 0.1) / 0.26) * Math.PI / 2) : x < 0.62 ? 0.106 : 0.106 * Math.sqrt(Math.max(0, 1 - ((x - 0.62) / 0.1) ** 2)));
  const xs = [0.1, 0.16, 0.24, 0.32, 0.4, 0.5, 0.6, 0.65, 0.69, 0.715];
  const tipC = C(0x3b3430);
  for (let i = 0; i < xs.length - 1; i++) {
    const x0 = xs[i], x1 = xs[i + 1], w0 = Math.max(0.004, half(x0)), w1 = Math.max(0.004, half(x1)), col = x0 > 0.66 ? tipC : wood;
    const ridge0 = 0.014, ridge1 = 0.014, edge = 0.005;
    for (const s of [-1, 1]) {
      b.face([V(x0, ridge0, 0), V(x1, ridge1, 0), V(x1, edge, s * w1), V(x0, edge, s * w0)], TILE.WOOD, col, { ref: V((x0 + x1) / 2, -1, 0), U: X });
      b.face([V(x0, 0.001, 0), V(x1, 0.001, 0), V(x1, 0.001, s * w1), V(x0, 0.001, s * w0)], TILE.WOOD, col, { ref: V((x0 + x1) / 2, 1, 0), U: X });
      b.face([V(x0, edge, s * w0), V(x1, edge, s * w1), V(x1, 0.001, s * w1), V(x0, 0.001, s * w0)], TILE.WOOD, col, { ref: V((x0 + x1) / 2, 0.005, 0), U: X });
    }
  }
  return b;
}
export function buildItemProp(kind, seed = 1) {
  shared();
  const rng = mulberry32(100 + seed), b = new PropBuilder();
  const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);
  if (kind === 'paddle') {
    paddle(b, rng, tone(0xae8656, rng, 0.05));
  } else if (kind === 'locket') {
    // a gold locket, domed, with its bail, and a loop of fine chain on the rock
    const gold = C(0xc79f4c), sides = 16, ring = (y, s) => Array.from({ length: sides }, (_, i) => { const t = (i / sides) * 6.2832; return V(Math.cos(t) * 0.032 * s, y, Math.sin(t) * 0.041 * s); });
    const r0 = ring(0.001, 1), r1 = ring(0.008, 1), r2 = ring(0.011, 0.8), top = V(0, 0.013, 0);
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      b.face([r0[i], r0[j], r1[j], r1[i]], TILE.PLAIN, gold, { ref: V(0, 0.005, 0) });
      b.face([r1[i], r1[j], r2[j], r2[i]], TILE.PLAIN, gold, { ref: V(0, -0.02, 0) });
      b.face([r2[i], r2[j], top], TILE.PLAIN, gold, { ref: V(0, -0.02, 0) });
    }
    const bail = []; for (let k = 0; k <= 10; k++) { const t = (k / 10) * 6.2832; bail.push(V(Math.cos(t) * 0.005, 0.003, 0.047 + Math.sin(t) * 0.005)); }
    b.tube(bail, 0.0015, 3, TILE.PLAIN, gold);
    const chain = [];
    for (let k = 0; k <= 46; k++) { const t = k / 46, a = t * 6.2832 * 1.15 + 0.2; chain.push(V(Math.sin(a) * (0.1 + 0.02 * Math.sin(t * 9)) + 0.02, 0.0022, 0.052 + (1 - Math.cos(a)) * 0.07 + 0.01 * Math.sin(t * 13))); }
    b.tube(chain, 0.0019, 3, TILE.PLAIN, gold.clone().offsetHSL(0, -0.05, -0.05));
  } else {
    // a roll-top dry bag: a soft body, the top rolled down and buckled across, straps down its sides
    const bag = tone(0x41698f, rng, 0.04), dark = C(0x2c3034), strap = C(0x2a2a2a);
    const ys = [0, 0.02, 0.12, 0.26, 0.35, 0.39], rs = [0.135, 0.15, 0.158, 0.154, 0.12, 0.05];
    const rAt = (t) => { const y = t * 0.39; let i = 1; while (i < ys.length - 1 && ys[i] < y) i++; const f = (y - ys[i - 1]) / (ys[i] - ys[i - 1]); return rs[i - 1] + (rs[i] - rs[i - 1]) * f; };
    b.tube(ys.map((y) => V(0, y, 0)), rAt, 10, TILE.CANVAS, bag, { cap0: true, cap1: true });
    b.cyl(V(-0.17, 0.41, 0), V(0.17, 0.41, 0), 0.034, 0.034, 8, TILE.CANVAS, dark, { cap0: true, cap1: true, capTile: TILE.CANVAS });
    for (const s of [-1, 1]) {
      b.box(V(s * 0.168, 0.33, 0), X, Y, Z, 0.006, 0.07, 0.012, TILE.PLAIN, strap, { grain: 'y' });
      b.box(V(s * 0.172, 0.27, 0), X, Y, Z, 0.008, 0.02, 0.018, TILE.PLAIN, C(0x1d1d1f), { grain: 'y' });
    }
  }
  const geo = b.build();
  bakeSelf(geo, { rays: 10, reach: kind === 'drybag' ? 0.25 : 0.08, ground: 0, floor: 0.45 });
  const m = new THREE.Mesh(geo, propMaterial());
  m.castShadow = true; m.receiveShadow = true; m.name = `item ${kind}`;
  return m;
}
