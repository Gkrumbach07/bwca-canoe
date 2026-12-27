// The map drawn as vectors (the owner, 2026-10-31: "Increase the resolution. It seems like when I zoom in, it just feels
// super fuzzy ... It needs to feel more like the actual maps that you'd get from the outfitters, not some pixelated
// version"). The water, the shorelines, the land's contours and the soundings are traced once per tile from the tile's
// own fields (marching squares, kept as Path2D in metres) and stroked at whatever zoom the map is at, so a shoreline is a
// line at every scale instead of a 10 m raster blown up. Only the land's soft relief tint stays a (small) image.
//
//   the water      the signed shore distance (sd, 0 on the shore) traced at its zero: closed rings, filled even-odd (an
//                  island is a hole), the same rings stroked as the shoreline
//   your lakes     the water of the lakes you have paddled (explored.js) traced the same way, inked darker
//   contours       the ground every 10 m (index every 50 m), on a 20 m grid, the lakes held at their surface
//   soundings      the DNR-mapped lakes' depth contours, in feet as the outfitters' maps letter them
//   burns          burns.js's perimeters (the fires and the 1999 blowdown) by the season's date, hatched
//   the boundary   the Boundary Waters Canoe Area Wilderness boundary (scripts/boundary.mjs -> boundary.bin)
//   primitive areas the twelve PMAs (pma.js), a fine dashed outline in a muted slate and the name in small italics, as
//                  the Fisher and McKenzie sheets mark them: over the ground, under the lake names (paintPmas, paintPmaNames)
//
// Shared by the HUD's map (hud.js), the book's map tab, the lake page's portrait (map-book.js) and anyone else who wants
// a piece of the map on a canvas: drawRegion(canvas, world, view, opts) (below) draws a region with markers.
import { HS, QH, sx } from './scale.js'; // the small map
import { BURNS, burnDate } from './burns.js';
import { OUTFITTER_EPS, placeOf } from './outfitters.js'; // round 2 markers: an outfitter at its store, an entry point at its put-in
import { markOf } from './ep-start.js'; // round 2, entry points true to life: an entry point marked at its start
import { paintEdge, paintRoads, setBound } from './edge.js'; // the edge round: past the band a little faded, the roads and the towns
import { PMAS, inPoly } from './pma.js'; // r2: the primitive areas' outlines on every map

export const FT = 0.3048;
export const INK = {
  paper: '#ece4cf', water: 'rgb(186, 210, 219)', shore: 'rgba(54, 92, 116, 0.95)', inked: 'rgb(132, 172, 199)', inkShore: 'rgba(30, 62, 94, 1)',
  contour: 'rgba(146, 116, 70, 0.42)', index: 'rgba(128, 98, 56, 0.72)', sound: 'rgba(62, 104, 136, 0.62)', soundIndex: 'rgba(46, 86, 118, 0.85)',
  burn: 'rgba(150, 70, 34, 0.75)', blow: 'rgba(92, 104, 62, 0.75)', rx: 'rgba(150, 90, 50, 0.38)', bound: 'rgba(46, 92, 52, 0.9)', boundBand: 'rgba(70, 120, 60, 0.13)',
  lakeName: '#2d4f66', red: '#b4321f', ink: '#2a2016',
  pma: 'rgba(82, 76, 98, 0.82)', pmaName: 'rgba(70, 64, 86, 0.92)', pmaWash: 'rgba(82, 76, 98, 0.09)',
};
export const SERIF = 'Alegreya, Georgia, "Times New Roman", serif';
export const PENCIL = 'Caveat, "Bradley Hand", "Segoe Print", cursive';
const TINT_LOW = [234, 226, 202], TINT_HIGH = [206, 204, 168];
// the soundings, in feet (the outfitters' maps letter depths in feet): every 5 to 30, every 10 to 100, every 20 beyond
export const DEPTH_FT = (() => { const a = []; for (let f = 5; f <= 30; f += 5) a.push(f); for (let f = 40; f <= 100; f += 10) a.push(f); for (let f = 120; f <= 400; f += 20) a.push(f); return a; })();

// --- the zoom's levels of detail -----------------------------------------------------------------------------------------
// (the owner, 2026-10-31: "I also don't like the way the map gets super messy as I zoom all the way out ... especially the
// burn areas and BWCA boundaries, they kind of turn into these craggly blobs. It should have different zoom levels that
// make things a little bit more legible on full zoom out.") A paper map series generalises its overview sheets, and so
// does this one, by dp, the real metres a design pixel (mPerPx * k, k = W / 1040; it was divided until 2026-12-26, so a sharp screen kept everything on far too long: the sheet taken as 1040 across, so a retina screen
// generalises just as a plain one does; the book's sheet at full zoom out is about 230):
//   under LOD_NEAR   the sheet as it always was (everything up close is untouched)
//   level 1          (32..64) the fires' and the boundary's rings simplified (Douglas-Peucker, TOL_DP design pixels) and
//                    those too small to read dropped, the hatching fading, the lines a little thinner, the ponds' rims
//                    (under TINY_LAKE) fading out; the 1999 blowdown (six thousand specks, the worst of the "craggly
//                    blobs") already drawn as an area, as below
//   level 2 and up   (64.., 128..) each kind of burn drawn as one generalised area: its patches rasterised at the level's
//                    cell, blurred and cut at a density, so the blowdown's specks read as one tinted country with a
//                    clean edge, no hatching and no dashes; the boundary simplified harder, its band narrower; the small
//                    lakes' rims (under SMALL_LAKE) fading out, their water left as a pale fleck
// Each level's shapes are made once and kept (simplifying every frame would be the hitch the vector sheet was to end).
export const LOD_NEAR = 32, LOD_LEVELS = 3;
const TOL_DP = 1.6, RING_MIN_DP = 5; // the simplification's tolerance, and the smallest ring kept (its side), in design px
export const TINY_LAKE = 60000 * HS * HS, SMALL_LAKE = 300000 * HS * HS; // m²: a pond (about 250 m across), a small lake (about 550 m)
const ramp = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// { dp, level, cell (the level's metres a design px at its near end), tol (m), gen (0 up close .. 1 at the overview) }
export function lodOf(mPerPx, k = 1) {
  const dp = (mPerPx / HS) * (k || 1), level = dp < LOD_NEAR ? 0 : Math.min(LOD_LEVELS, 1 + Math.floor(Math.log2(dp / LOD_NEAR)));
  const cell = level ? LOD_NEAR * HS * 2 ** (level - 1) : 0; // (in the map's own metres; dp and every gate on the zoom in real ones, so the small map lets go of things at the same miles across as the big one)
  return { dp, level, cell, tol: cell * TOL_DP, gen: ramp(dp, LOD_NEAR, LOD_NEAR * 4) };
}
// how much of a lake's rim is left at this zoom, by its size class (far tiles' shoreSmall / shoreTiny)
export const rimLeft = (dp, small) => (small ? 1 - ramp(dp, LOD_NEAR * 2, LOD_NEAR * 4) : 1 - ramp(dp, LOD_NEAR, LOD_NEAR * 2));
const segD2 = (px, pz, ax, az, bx, bz) => {
  const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz;
  const t = L ? Math.min(1, Math.max(0, ((px - ax) * dx + (pz - az) * dz) / L)) : 0, ex = ax + dx * t - px, ez = az + dz * t - pz;
  return ex * ex + ez * ez;
};
// a closed ring (flat [x, z, ...]) simplified to within tol metres (Douglas-Peucker, split at the point furthest from the
// first so the ring's two halves go separately)
export function simplifyRing(pts, tol) {
  const n = pts.length >> 1;
  if (n < 5) return pts;
  let far = 0, fd = -1;
  for (let i = 1; i < n; i++) { const d = (pts[2 * i] - pts[0]) ** 2 + (pts[2 * i + 1] - pts[1]) ** 2; if (d > fd) { fd = d; far = i; } }
  const keep = new Uint8Array(n), t2 = tol * tol, st = [0, far, far, n];
  keep[0] = 1; keep[far] = 1;
  while (st.length) {
    const b = st.pop(), a = st.pop();
    if (b - a < 2) continue;
    const bi = b % n, ax = pts[2 * a], az = pts[2 * a + 1], bx = pts[2 * bi], bz = pts[2 * bi + 1];
    let m = -1, md = t2;
    for (let i = a + 1; i < b; i++) { const d = segD2(pts[2 * i], pts[2 * i + 1], ax, az, bx, bz); if (d > md) { md = d; m = i; } }
    if (m > 0) { keep[m] = 1; st.push(a, m, m, b); }
  }
  const out = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[2 * i], pts[2 * i + 1]);
  return out;
}
export function ringArea(pts) {
  let s = 0;
  for (let n = pts.length >> 1, i = 0, j = n - 1; i < n; j = i++) s += (pts[2 * j] + pts[2 * i]) * (pts[2 * i + 1] - pts[2 * j + 1]);
  return Math.abs(s) / 2;
}
// rings simplified for a level into one Path2D (null when none is big enough to keep)
function genPath(rings, lod) {
  const minA = (RING_MIN_DP * lod.cell) ** 2;
  let p = null;
  for (const pts of rings) {
    if (ringArea(pts) < minA) continue;
    const q = simplifyRing(pts, lod.tol);
    if (q.length < 6) continue;
    p = p || new Path2D();
    for (let i = 0; i < q.length; i += 2) { if (i) p.lineTo(q[i], q[i + 1]); else p.moveTo(q[i], q[i + 1]); }
    p.closePath();
  }
  return p;
}

// --- marching squares, chained into rings ------------------------------------------------------------------------------
// F: ni x nj samples, sample (i, j) at (ox + i * step, oz + j * step). Outside the grid counts as above the level (pad
// true) or below it. Every iso-line closes (along the padding when it leaves the grid), so the rings fill even-odd; the
// caller clips to its own rectangle, which keeps the padding's lines out of sight.
let scratch = { n: 0, link: null, seen: null };
const SEGS = [[], [3, 0], [0, 1], [3, 1], [1, 2], [3, 0, 1, 2], [0, 2], [3, 2], [3, 2], [0, 2], [0, 1, 2, 3], [1, 2], [3, 1], [0, 1], [3, 0], []];
// the samples with a border of one all round (set per level by isoRings): make once per field, trace many levels
export function padGrid(F, ni, nj) {
  const W = ni + 2, H = nj + 2, P = new Float32Array(W * H);
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) { const x = F[j * ni + i]; P[(j + 1) * W + i + 1] = x; if (x < lo) lo = x; if (x > hi) hi = x; }
  return { P, W, H, lo, hi };
}
// path gets the closed rings (to fill), line (when given) the same lines without the stretches along the padding (to
// stroke: a thick pen on the padding's line showed past the tile's edge). bins ([{ max, path }], smallest first): a whole
// ring (one off the padding) under max m² goes to that bin's path instead of line, so the overview can let it fade (lodOf)
export function isoRings(G, level, pad, ox, oz, step, path = new Path2D(), stats = null, smooth = 0, line = null, bins = null) {
  const { P, W, H } = G, NE = W * H * 2;
  if (scratch.n < NE) scratch = { n: NE, link: new Int32Array(NE * 2), seen: new Uint8Array(NE) };
  const link = scratch.link, seen = scratch.seen;
  link.fill(-1, 0, NE * 2); seen.fill(0, 0, NE);
  const pv = pad ? level + 1 : level - 1;
  for (let i = 0; i < W; i++) { P[i] = pv; P[(H - 1) * W + i] = pv; }
  for (let j = 0; j < H; j++) { P[j * W] = pv; P[j * W + W - 1] = pv; }
  let any = false;
  // cell (i, j) of the padded grid: corners p, p+1, p+W+1, p+W; edge ids: (p << 1) top / left of point p
  for (let j = 0; j < H - 1; j++) {
    let p = j * W, a = P[p] >= level, d = P[p + W] >= level;
    for (let i = 0; i < W - 1; i++, p++) {
      const b = P[p + 1] >= level, c = P[p + W + 1] >= level;
      let m = (a ? 1 : 0) | (b ? 2 : 0) | (c ? 4 : 0) | (d ? 8 : 0);
      a = b; d = c;
      if (m === 0 || m === 15) continue;
      if (m === 5 || m === 10) { const mid = (P[p] + P[p + 1] + P[p + W + 1] + P[p + W]) / 4; if ((mid >= level) !== (m === 5)) m = m === 5 ? 10 : 5; }
      const s = SEGS[m];
      for (let q = 0; q < s.length; q += 2) {
        const ea = s[q] === 0 ? p << 1 : s[q] === 1 ? ((p + 1) << 1) | 1 : s[q] === 2 ? (p + W) << 1 : (p << 1) | 1;
        const eb = s[q + 1] === 0 ? p << 1 : s[q + 1] === 1 ? ((p + 1) << 1) | 1 : s[q + 1] === 2 ? (p + W) << 1 : (p << 1) | 1;
        if (link[ea * 2] < 0) link[ea * 2] = eb; else link[ea * 2 + 1] = eb;
        if (link[eb * 2] < 0) link[eb * 2] = ea; else link[eb * 2 + 1] = ea;
      }
      any = true;
    }
  }
  if (!any) return { path, n: 0, rings: 0, spot: null, longest: 0 };
  // an edge's point: along its two samples where the field crosses the level (padded index i, j is sample i - 1, j - 1)
  const X = [], Z = [], E = [];
  const put = (e) => {
    const d = e & 1, p = e >> 1, i = p % W, j = (p - i) / W, a = P[p], b = d ? P[p + W] : P[p + 1];
    E.push(i === 0 || j === 0 || (d ? j + 1 === H - 1 || i === W - 1 : i + 1 === W - 1 || j === H - 1) ? 1 : 0);
    const t = Math.min(1, Math.max(0, (level - a) / (b - a || 1e-6)));
    X.push(ox + (i - 1 + (d ? 0 : t)) * step); Z.push(oz + (j - 1 + (d ? t : 0)) * step);
  };
  let n = 0, rings = 0, best = 0, spot = null;
  for (let e0 = 0; e0 < NE; e0++) {
    if (seen[e0] || link[e0 * 2] < 0) continue;
    let prev = -1, cur = e0;
    X.length = 0; Z.length = 0; E.length = 0;
    for (let guard = 0; guard < NE; guard++) {
      seen[cur] = 1; put(cur);
      const l0 = link[cur * 2], nx = l0 !== prev ? l0 : link[cur * 2 + 1];
      prev = cur; cur = nx;
      if (cur < 0 || cur === e0 || seen[cur]) break;
    }
    let xs = X, zs = Z, es = E;
    for (let s2 = 0; s2 < smooth && xs.length > 3; s2++) { // Chaikin, closed
      const nx = [], nz = [], ne = [], L = xs.length;
      for (let q = 0; q < L; q++) { const r = (q + 1) % L, f = es[q] | es[r]; nx.push(0.75 * xs[q] + 0.25 * xs[r], 0.25 * xs[q] + 0.75 * xs[r]); nz.push(0.75 * zs[q] + 0.25 * zs[r], 0.25 * zs[q] + 0.75 * zs[r]); ne.push(f, f); }
      xs = nx; zs = nz; es = ne;
    }
    const L = xs.length;
    path.moveTo(xs[0], zs[0]);
    for (let q = 1; q < L; q++) path.lineTo(xs[q], zs[q]);
    path.closePath();
    if (line) {
      // from a point off the padding round the ring, a run of lines broken wherever it touches the padding
      let s0 = -1;
      for (let q = 0; q < L; q++) if (!es[q]) { s0 = q; break; }
      if (s0 >= 0) {
        const whole = !es.includes(1);
        let to = line;
        if (whole && bins) {
          let A = 0;
          for (let q = 0, r = L - 1; q < L; r = q++) A += (xs[r] + xs[q]) * (zs[q] - zs[r]);
          A = Math.abs(A) / 2;
          for (const bn of bins) if (A < bn.max) { to = bn.path; break; }
        }
        let open = false;
        for (let c = 0; c <= L; c++) {
          const q = (s0 + c) % L;
          if (es[q]) { open = false; continue; }
          if (!open) { to.moveTo(xs[q], zs[q]); open = true; } else to.lineTo(xs[q], zs[q]);
        }
        if (whole) to.closePath();
      }
    }
    n += L; rings++;
    if (L > best) { best = L; spot = [xs[L >> 1], zs[L >> 1]]; }
  }
  if (stats) { stats.n += n; stats.rings += rings; }
  return { path, n, rings, spot, longest: best };
}

// --- a tile's vectors ------------------------------------------------------------------------------------------------
// slot: { h, lake, sd, lvl } (decimetres, the world's tile layout); fine: the 10 m tiles (contours, soundings), else the
// far field's 80 m tiles (water and its ink only). ink: the lakes you have paddled (a has(id) set) or null.
export function buildTile(world, slot, { fine = true, ink = null, ox = 0, oz = 0 } = {}) {
  const T = fine ? world.tile : world.far.tile, halo = fine ? world.halo : world.far.halo, side = T + 2 * halo;
  const cell = fine ? world.cell : world.cell * world.far.factor, lakes = world.lakes;
  const t0 = performance.now(), stats = { n: 0, rings: 0 };
  const ni = T + 2, F = new Float32Array(ni * ni), at = (i, j) => (halo - 1 + j) * side + halo - 1 + i;
  const ids = new Set();
  let wet = false;
  for (let j = 0; j < ni; j++) for (let i = 0; i < ni; i++) { const k = at(i, j), s = slot.sd[k]; F[j * ni + i] = s; if (s < 0) { wet = true; const id = slot.lake[k]; if (id) ids.add(id); } }
  const o = -0.5 * cell; // sample (i, j) is the middle of cell (i - 1, j - 1) of the tile
  const out = { fine, ids, water: null, shore: null, shoreSmall: null, shoreTiny: null, ink: null, inkLine: null, inkV: -1, contours: null, index: null, sound: [], labels: [], tint: null, ms: 0, n: 0 };
  if (wet) {
    out.shore = new Path2D();
    // the far field's ponds and small lakes have rims of their own, which the overview lets fade (paintTile: rimLeft)
    const bins = fine ? null : [{ max: TINY_LAKE, path: (out.shoreTiny = new Path2D()) }, { max: SMALL_LAKE, path: (out.shoreSmall = new Path2D()) }];
    out.water = isoRings(padGrid(F, ni, ni), 0, true, o, o, cell, new Path2D(), stats, 0, out.shore, bins).path;
  }
  if (ink) traceInk(out, slot, F, ni, at, o, cell, ink);
  // the relief tint: a small soft image (it has no edges to blur)
  const tp = fine ? 64 : 128, per = T / tp, c = document.createElement('canvas'); c.width = c.height = tp;
  const g = c.getContext('2d'), img = g.createImageData(tp, tp), [hmin, hmax] = world.meta.heightRange;
  for (let y = 0; y < tp; y++) for (let x = 0; x < tp; x++) {
    let sum = 0, cnt = 0;
    for (let dy = 0; dy < per; dy += Math.max(1, per >> 1)) for (let dx = 0; dx < per; dx += Math.max(1, per >> 1)) {
      const k = (halo + Math.floor(y * per + dy)) * side + halo + Math.floor(x * per + dx);
      sum += slot.sd[k] < 0 ? hmin : slot.h[k] * QH; cnt++;
    }
    const t = Math.min(1, Math.max(0, (sum / cnt - hmin) / (hmax - hmin + 0.01))) ** 0.8, q = (y * tp + x) * 4;
    for (let ch = 0; ch < 3; ch++) img.data[q + ch] = TINT_LOW[ch] + (TINT_HIGH[ch] - TINT_LOW[ch]) * t;
    img.data[q + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  out.tint = c;
  if (fine) {
    // the ground's contours: a 20 m grid two cells past the tile, the water held at its surface
    const step = 2, nc = Math.floor((T + 4) / step) + 1, H = new Float32Array(nc * nc);
    let lo = Infinity, hi = -Infinity;
    for (let j = 0; j < nc; j++) for (let i = 0; i < nc; i++) {
      const k = (halo - 2 + j * step) * side + halo - 2 + i * step, h = slot.sd[k] < 0 && slot.lvl ? slot.lvl[k] * QH : slot.h[k] * QH;
      H[j * nc + i] = h; if (h < lo) lo = h; if (h > hi) hi = h;
    }
    const oc = (-2 + 0.5) * cell, minor = new Path2D(), major = new Path2D(), HG = padGrid(H, nc, nc);
    for (let lvl = Math.ceil(lo / 10) * 10; lvl <= hi; lvl += 10) isoRings(HG, lvl, false, oc, oc, cell * step, new Path2D(), stats, 0, lvl % 50 === 0 ? major : minor);
    out.contours = minor; out.index = major;
    // the soundings, on the DNR-mapped lakes only (a lake with a synthetic bed has none)
    let anyMapped = false;
    for (const id of ids) { const l = lakes[id - 1]; if (l && l.maxDepth) { anyMapped = true; break; } }
    if (slot.lvl && wet && anyMapped) {
      const D = new Float32Array(ni * ni), mapped = new Map();
      let maxD = 0;
      for (let j = 0; j < ni; j++) for (let i = 0; i < ni; i++) {
        const k = at(i, j), id = slot.lake[k];
        if (!id) continue;
        let m = mapped.get(id); if (m === undefined) { const l = lakes[id - 1]; m = !!(l && l.maxDepth); mapped.set(id, m); }
        if (!m) continue;
        const d = (slot.lvl[k] - slot.h[k]) * 0.1;
        if (d > 0) { D[j * ni + i] = d; if (d > maxD) maxD = d; }
      }
      const DG = maxD > 0 ? padGrid(D, ni, ni) : null;
      for (const ft of DEPTH_FT) {
        const lvl = ft * FT;
        if (lvl > maxD) break;
        const ln = new Path2D(), r = isoRings(DG, lvl, false, o, o, cell, new Path2D(), stats, 2, ln);
        if (!r.n) continue;
        const index = ft % 50 === 0 || ft === 20;
        out.sound.push({ ft, path: ln, index });
        if (r.longest >= 30 && r.spot) out.labels.push([ft, ox + r.spot[0], oz + r.spot[1]]);
      }
    }
  }
  out.n = stats.n; out.ms = performance.now() - t0;
  return out;
}
// the water of your paddled lakes in this tile, traced as the water is: their cells keep their shore distance, the rest
// count as land. (The ink is remade when a lake in the tile is newly paddled: the caller compares out.inkV.)
export function traceInk(out, slot, F, ni, at, o, cell, ink) {
  let any = false;
  for (const id of out.ids) if (ink.has(id)) { any = true; break; }
  out.ink = null; out.inkLine = null;
  if (!any) return out;
  const G = new Float32Array(ni * ni);
  for (let j = 0; j < ni; j++) for (let i = 0; i < ni; i++) { const k = at(i, j), s = F[j * ni + i], id = slot.lake[k]; G[j * ni + i] = s < 0 && id && ink.has(id) ? s : Math.max(5, Math.abs(s)); }
  out.inkLine = new Path2D();
  out.ink = isoRings(padGrid(G, ni, ni), 0, true, o, o, cell, new Path2D(), null, 0, out.inkLine).path;
  return out;
}
// remake a tile's ink from its slot (when the lakes paddled have changed)
export function reinkTile(world, slot, out, ink, fine = true) {
  const T = fine ? world.tile : world.far.tile, halo = fine ? world.halo : world.far.halo, side = T + 2 * halo;
  const cell = fine ? world.cell : world.cell * world.far.factor, ni = T + 2, F = new Float32Array(ni * ni), at = (i, j) => (halo - 1 + j) * side + halo - 1 + i;
  for (let j = 0; j < ni; j++) for (let i = 0; i < ni; i++) F[j * ni + i] = slot.sd[at(i, j)];
  return traceInk(out, slot, F, ni, at, -0.5 * cell, cell, ink);
}

// --- painting a tile ---------------------------------------------------------------------------------------------------
// view: { x0, z0, mPerPx } (the canvas's top-left in world metres, and metres a canvas pixel); k: the line scale (canvas
// pixels for a design pixel). The tile at world (ox, oz), size metres across.
export function paintTile(ctx, v, ox, oz, size, geo, { k = 1, depths = true, contours = true, layer = 'fill', all = false, fineMax = FINE_BELOW } = {}) {
  const s = 1 / v.mPerPx, a = (ox - v.x0) * s, b = (oz - v.z0) * s, px = v.mPerPx;
  ctx.save();
  ctx.beginPath();
  // the fills a pixel past the tile's edge (no seam where two meet), the lines cut at it (the traces close round the
  // tile's border, out of sight past the edge)
  if (layer === 'fill') ctx.rect(a - 1, b - 1, size * s + 2, size * s + 2); else ctx.rect(a, b, size * s, size * s);
  ctx.clip();
  if (layer === 'fill' && geo.tint) { ctx.imageSmoothingEnabled = true; ctx.drawImage(geo.tint, a, b, size * s, size * s); }
  ctx.setTransform(ctx.getTransform().multiply(new DOMMatrix([s, 0, 0, s, a, b])));
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (layer === 'fill') {
    if (geo.water) { ctx.fillStyle = INK.water; ctx.fill(geo.water, 'evenodd'); }
    if (geo.ink) { ctx.fillStyle = INK.inked; ctx.fill(geo.ink, 'evenodd'); }
  } else {
    if (contours && geo.contours) { // (faded in as you come closer, gone just before the far tiles take over: nothing pops)
      const m = v.mPerPx / HS, minor = 1 - ramp(m, fineMax * 0.38, fineMax * 0.56), index = 1 - ramp(m, fineMax * 0.7, fineMax * 0.96);
      if (minor > 0.02) { ctx.globalAlpha = minor; ctx.strokeStyle = INK.contour; ctx.lineWidth = 0.9 * k * px; ctx.stroke(geo.contours); }
      if (index > 0.02) { ctx.globalAlpha = index; ctx.strokeStyle = INK.index; ctx.lineWidth = 1.3 * k * px; ctx.stroke(geo.index); }
      ctx.globalAlpha = 1;
    }
    if (depths && geo.sound.length && (all || v.mPerPx / HS < 9)) {
      for (const q of geo.sound) {
        if (!q.index && v.mPerPx / HS > 5 && !(all && (q.ft % 20 === 0 || q.ft === 10))) continue;
        ctx.strokeStyle = q.index ? INK.soundIndex : INK.sound; ctx.lineWidth = (q.index ? 1.25 : 0.8) * k * px; ctx.stroke(q.path);
      }
    }
    if (geo.shore) {
      // (the overview: the rims a touch finer, and the ponds' and small lakes' let go, their water a pale fleck: lodOf)
      const dp = (v.mPerPx / HS) * k, gen = ramp(dp, LOD_NEAR, LOD_NEAR * 4), lw = (v.mPerPx / HS < 6 ? 1.35 : 1.05) * k * px * (1 - 0.25 * gen), ink = 1 - 0.3 * gen;
      ctx.strokeStyle = INK.shore; ctx.lineWidth = lw; ctx.globalAlpha = ink; ctx.stroke(geo.shore);
      for (const [p, small] of [[geo.shoreSmall, true], [geo.shoreTiny, false]]) {
        const a = p ? rimLeft(dp, small) * ink : 0;
        if (a > 0.02) { ctx.globalAlpha = a; ctx.stroke(p); }
      }
      ctx.globalAlpha = 1;
    }
    if (geo.inkLine) { ctx.strokeStyle = INK.inkShore; ctx.lineWidth = 1.5 * k * px; ctx.stroke(geo.inkLine); }
  }
  ctx.restore();
}

// --- burns and the boundary --------------------------------------------------------------------------------------------
const burnPaths = new Map(); // record id -> Path2D (world metres)
function burnPath(r) {
  let p = burnPaths.get(r.id);
  if (!p) {
    p = new Path2D();
    for (const pts of r.rings) { for (let i = 0; i < pts.length; i += 2) { if (i) p.lineTo(pts[i], pts[i + 1]); else p.moveTo(pts[i], pts[i + 1]); } p.closePath(); }
    burnPaths.set(r.id, p);
  }
  return p;
}
const hatches = new Map();
function hatch(ctx, color, gap) {
  const key = `${color}${gap}`;
  let c = hatches.get(key);
  if (!c) {
    c = document.createElement('canvas'); c.width = c.height = gap;
    const g = c.getContext('2d'); g.strokeStyle = color; g.lineWidth = Math.max(1, gap / 9);
    g.beginPath(); g.moveTo(-1, gap + 1); g.lineTo(gap + 1, -1); g.moveTo(-1, 1); g.lineTo(1, -1); g.moveTo(gap - 1, gap + 1); g.lineTo(gap + 1, gap - 1); g.stroke();
    hatches.set(key, c);
  }
  return ctx.createPattern(c, 'repeat');
}
// the burns the season's date has come to, newest drawn last; minAcres keeps the small prescribed burns off a far view
export function burnsInView(v, W, H) {
  if (!BURNS.ready || !BURNS.records.length) return [];
  const x1 = v.x0 + W * v.mPerPx, z1 = v.z0 + H * v.mPerPx;
  return burnsNow(v.mPerPx).filter((r) => !(r.box[2] < v.x0 || r.box[0] > x1 || r.box[3] < v.z0 || r.box[1] > z1));
}
// every burn the season's date has come to that a view this far out shows, in view or not
function burnsNow(mPerPx) {
  if (!BURNS.ready || !BURNS.records.length) return [];
  const { year, doy } = burnDate(), now = year + (doy - 1) / 365.25;
  const minAcres = mPerPx / HS > 40 ? 800 : mPerPx / HS > 15 ? 40 : 0, rx = mPerPx / HS < 10; // (far out, the big fires and the blowdown only; the prescribed burns up close)
  return BURNS.records.filter((r) => r.t <= now && (r.acres >= minAcres || r.kind === 3) && (rx || r.kind !== 2));
}
export function paintBurns(ctx, v, recs, k = 1) {
  if (!recs.length) return;
  const s = 1 / v.mPerPx, lod = lodOf(v.mPerPx, k);
  ctx.save();
  ctx.setTransform(ctx.getTransform().multiply(new DOMMatrix([s, 0, 0, s, -v.x0 * s, -v.z0 * s])));
  const px = v.mPerPx;
  // level 2 and up: each kind one generalised area, a flat tint and a clean edge (burnArea), the blowdown under the fires;
  // at level 1 the blowdown alone (from level 2's image: its cell is fine enough there). Made from every burn of the
  // date, not just those in view, so panning does not remake it; laid on multiplied, so the lakes under a burn stay blue
  // rather than going grey under its tint.
  const areaKinds = lod.level >= 2 ? [3, 1] : lod.level === 1 ? [3] : [];
  if (areaKinds.length) {
    const all = burnsNow(v.mPerPx), al = lod.level >= 2 ? lod : { level: 2, cell: LOD_NEAR * HS * 2 };
    ctx.imageSmoothingEnabled = true; ctx.globalCompositeOperation = 'multiply';
    for (const kind of areaKinds) {
      const a = burnArea(all.filter((r) => r.kind === kind), kind, al);
      if (a) ctx.drawImage(a.canvas, a.x0, a.z0, a.x1 - a.x0, a.z1 - a.z0);
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  // up close as they always were; at level 1 simplified, the specks dropped, the hatching fading and the pen finer
  const fade = 1 - lod.gen, thin = 1 - 0.3 * lod.gen;
  for (const r of recs) {
    if (areaKinds.includes(r.kind)) continue;
    const p = lod.level ? genBurnPath(r, lod) : burnPath(r), col = r.kind === 3 ? INK.blow : r.kind === 2 ? INK.rx : INK.burn;
    if (!p) continue;
    if (r.kind !== 2) { // (a prescribed burn is its dotted edge alone: hatched, the small ones were all you saw)
      const pat = hatch(ctx, col.replace(/[\d.]+\)$/, `${(0.28 * fade).toFixed(3)})`), Math.round(9 * k));
      pat.setTransform(new DOMMatrix([px, 0, 0, px, 0, 0]));
      ctx.fillStyle = pat; ctx.fill(p, 'evenodd');
    }
    ctx.setLineDash(r.kind === 2 ? [2 * k * px, 3 * k * px] : [7 * k * px, 3 * k * px]);
    ctx.strokeStyle = col; ctx.lineWidth = (r.kind === 2 ? 0.9 : 1.2) * k * px * thin; ctx.stroke(p);
  }
  ctx.restore();
}
const genBurns = new Map(); // `${record id}:${level}` -> Path2D | null
function genBurnPath(r, lod) {
  const key = `${r.id}:${lod.level}`;
  if (!genBurns.has(key)) genBurns.set(key, genPath(r.rings, lod));
  return genBurns.get(key);
}
// A kind of burn generalised for an overview level, as an overview sheet draws a burned country: every patch filled at
// the level's cell, the fill blurred (a box blur, twice) and cut at a density, so patches closer than a few cells join,
// a speck alone goes, and the edge is one smooth line (the cut's iso-line, drawn a cell or so wide from the field's
// slope, so it is soft-edged without a second pass). An image in world metres, made once per level and set of burns
// (the season's date adds the year's fires) and laid down scaled at every redraw.
const AREA_BLUR = 3, AREA_CUT = 0.3, AREA_MIN = 150; // cells; the density the area is cut at; the smallest area kept (cells)
const AREA_INK = { 1: { fill: [196, 120, 80, 0.17], line: [150, 70, 34, 0.8] }, 3: { fill: [128, 142, 88, 0.17], line: [92, 104, 62, 0.75] } };
const areas = new Map(); // `${kind}:${level}` -> { sig, canvas, x0, z0, x1, z1 }
function burnArea(recs, kind, lod) {
  if (!recs.length) return null;
  const sig = `${recs.length}:${recs[recs.length - 1].id}`, key = `${kind}:${lod.level}`;
  let a = areas.get(key);
  if (a && a.sig === sig) return a;
  const cell = lod.cell, padM = cell * (AREA_BLUR * 2 + 3);
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const r of recs) { x0 = Math.min(x0, r.box[0]); z0 = Math.min(z0, r.box[1]); x1 = Math.max(x1, r.box[2]); z1 = Math.max(z1, r.box[3]); }
  x0 -= padM; z0 -= padM; x1 += padM; z1 += padM;
  const W = Math.ceil((x1 - x0) / cell), H = Math.ceil((z1 - z0) / cell);
  x1 = x0 + W * cell; z1 = z0 + H * cell;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.setTransform(1 / cell, 0, 0, 1 / cell, -x0 / cell, -z0 / cell); g.fillStyle = '#000';
  for (const r of recs) g.fill(burnPath(r), 'evenodd');
  g.setTransform(1, 0, 0, 1, 0, 0);
  const img = g.getImageData(0, 0, W, H), d = img.data, N = W * H;
  let f = new Float32Array(N), t = new Float32Array(N);
  for (let i = 0; i < N; i++) f[i] = d[i * 4 + 3] / 255;
  const R = AREA_BLUR, bn = 2 * R + 1;
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < H; y++) { // across
      const o = y * W; let acc = 0;
      for (let x = -R; x <= R; x++) acc += x >= 0 && x < W ? f[o + x] : 0;
      for (let x = 0; x < W; x++) { t[o + x] = acc / bn; const xa = x - R, xb = x + R + 1; acc += (xb < W ? f[o + xb] : 0) - (xa >= 0 ? f[o + xa] : 0); }
    }
    for (let x = 0; x < W; x++) { // down
      let acc = 0;
      for (let y = -R; y <= R; y++) acc += y >= 0 && y < H ? t[y * W + x] : 0;
      for (let y = 0; y < H; y++) { f[y * W + x] = acc / bn; const ya = y - R, yb = y + R + 1; acc += (yb < H ? t[yb * W + x] : 0) - (ya >= 0 ? t[ya * W + x] : 0); }
    }
  }
  // the areas too small to keep (a speck or two the blur did not join) go, and the soft ground round them, so no ghost of
  // their edge is left (marked gone rather than zeroed: a hole cut in the field would be a slope, and draw an edge of its
  // own): each patch over the cut is one area, kept if it has AREA_MIN cells
  const seen = new Uint8Array(N), gone = new Uint8Array(N), comp = new Int32Array(N), lo = AREA_CUT * 0.25;
  for (let i0 = 0; i0 < N; i0++) {
    if (seen[i0] || f[i0] < AREA_CUT) continue;
    let n = 0, h = 0; // comp[0..n) the area's cells, comp[h..n) still to look round (breadth first)
    comp[n++] = i0; seen[i0] = 1;
    while (h < n) {
      const i = comp[h++], x = i % W;
      if (x > 0 && !seen[i - 1] && f[i - 1] >= AREA_CUT) { seen[i - 1] = 1; comp[n++] = i - 1; }
      if (x < W - 1 && !seen[i + 1] && f[i + 1] >= AREA_CUT) { seen[i + 1] = 1; comp[n++] = i + 1; }
      if (i >= W && !seen[i - W] && f[i - W] >= AREA_CUT) { seen[i - W] = 1; comp[n++] = i - W; }
      if (i + W < N && !seen[i + W] && f[i + W] >= AREA_CUT) { seen[i + W] = 1; comp[n++] = i + W; }
    }
    if (n >= AREA_MIN) continue;
    for (let c = 0; c < n; c++) {
      const i = comp[c], x = i % W, y = (i - x) / W;
      for (let yy = Math.max(0, y - 3); yy <= Math.min(H - 1, y + 3); yy++) for (let xx = Math.max(0, x - 3); xx <= Math.min(W - 1, x + 3); xx++) { const j = yy * W + xx; if (f[j] < AREA_CUT) gone[j] = 1; }
      gone[i] = 1;
    }
  }
  const { fill, line } = AREA_INK[kind] || AREA_INK[1];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, q = i * 4, val = f[i];
    if (val < lo || gone[i]) { d[q + 3] = 0; continue; }
    const gx = (x + 1 < W ? f[i + 1] : val) - (x > 0 ? f[i - 1] : val), gy = (y + 1 < H ? f[i + W] : val) - (y > 0 ? f[i - W] : val);
    const slope = Math.max(1e-4, Math.sqrt(gx * gx + gy * gy) / 2), e = (val - AREA_CUT) / slope; // cells from the cut, signed
    const fa = Math.min(1, Math.max(0, 0.5 + e)) * fill[3], la = Math.min(1, Math.max(0, 1.6 - Math.abs(e))) * line[3];
    const al = la + fa * (1 - la);
    if (al < 0.004) { d[q + 3] = 0; continue; }
    const wl = la / al, wf = (fa * (1 - la)) / al;
    d[q] = line[0] * wl + fill[0] * wf; d[q + 1] = line[1] * wl + fill[1] * wf; d[q + 2] = line[2] * wl + fill[2] * wf;
    d[q + 3] = al * 255;
  }
  g.putImageData(img, 0, 0);
  f = t = null;
  a = { sig, canvas: cv, x0, z0, x1, z1 };
  areas.set(key, a);
  return a;
}
// a burn's words for the map and the search: "Pagami Creek fire, 2011"
export function burnWords(r) {
  if (!r) return '';
  if (r.kind === 3) return `The ${r.year} blowdown`;
  const what = r.kind === 2 ? 'prescribed burn' : 'fire';
  return r.name ? `${r.name.replace(/\s+fire$/i, '')} ${what}, ${r.year}` : `A ${what}, ${r.year}`;
}

export const BOUNDARY = { ready: false, rings: [], path: null, box: null };
let bLoading = null;
export function loadBoundary(url = new URL('./boundary.bin', import.meta.url)) {
  if (!bLoading) bLoading = (async () => {
    const res = await fetch(url); if (!res.ok) throw new Error(`${res.status} fetching ${url}`);
    const gz = await res.arrayBuffer(), magic = new DataView(gz).getUint32(0, true) === 0x31444e42;
    const buf = magic ? gz : await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const dv = new DataView(buf), n = dv.getUint16(6, true);
    let o = 8;
    const varint = () => { let v = 0, m = 1, b; do { b = dv.getUint8(o++); v += (b & 127) * m; m *= 128; } while (b & 128); return v; };
    const zig = () => { const v = varint(); return v % 2 ? -(v + 1) / 2 : v / 2; };
    const path = new Path2D(), box = [Infinity, Infinity, -Infinity, -Infinity];
    for (let r = 0; r < n; r++) {
      const hole = dv.getUint8(o++) === 1, np = varint(), pts = new Float64Array(np * 2);
      let x = 0, z = 0;
      for (let p = 0; p < np; p++) {
        x += zig(); z += zig(); const X = sx(x), Z = sx(z); pts[p * 2] = X; pts[p * 2 + 1] = Z;
        if (p) path.lineTo(X, Z); else path.moveTo(X, Z);
        if (X < box[0]) box[0] = X; if (Z < box[1]) box[1] = Z; if (X > box[2]) box[2] = X; if (Z > box[3]) box[3] = Z;
      }
      path.closePath();
      BOUNDARY.rings.push({ hole, pts });
    }
    BOUNDARY.path = path; BOUNDARY.box = box; BOUNDARY.ready = true; setBound(path); // (r5: the edge's map wash is outside it)
    return BOUNDARY;
  })().catch((e) => { console.warn('map: the wilderness boundary did not load', e); BOUNDARY.ready = true; return BOUNDARY; });
  return bLoading;
}
// inside the wilderness (even-odd over its rings)
export function inWilderness(x, z) {
  let inside = false;
  for (const r of BOUNDARY.rings) {
    const p = r.pts, n = p.length / 2;
    for (let a = 0, b = n - 1; a < n; b = a++) {
      const za = p[b * 2 + 1], zb = p[a * 2 + 1];
      if ((za > z) !== (zb > z) && x < p[b * 2] + ((z - za) / (zb - za)) * (p[a * 2] - p[b * 2])) inside = !inside;
    }
  }
  return inside;
}
// the boundary: a pale band inside the line and the line itself, long dash and dot, as the agencies' maps draw it; on an
// overview level its rings simplified and the inholdings too small to read dropped (lodOf), the band narrower, the pen finer
const genBounds = new Map(); // level -> Path2D
export function paintBoundary(ctx, v, k = 1) {
  if (!BOUNDARY.path) return;
  const s = 1 / v.mPerPx, px = v.mPerPx, lod = lodOf(v.mPerPx, k);
  let path = BOUNDARY.path;
  if (lod.level) {
    if (!genBounds.has(lod.level)) genBounds.set(lod.level, genPath(BOUNDARY.rings.map((r) => r.pts), lod) || BOUNDARY.path);
    path = genBounds.get(lod.level);
  }
  ctx.save();
  ctx.setTransform(ctx.getTransform().multiply(new DOMMatrix([s, 0, 0, s, -v.x0 * s, -v.z0 * s])));
  ctx.save(); ctx.clip(path, 'evenodd');
  ctx.strokeStyle = INK.boundBand; ctx.lineWidth = (9 - 4 * lod.gen) * k * px; ctx.lineJoin = 'round'; ctx.stroke(path);
  ctx.restore();
  ctx.setLineDash([11 * k * px, 3 * k * px, 2 * k * px, 3 * k * px]);
  ctx.strokeStyle = INK.bound; ctx.lineWidth = 1.5 * k * px * (1 - 0.2 * lod.gen); ctx.lineJoin = 'round'; ctx.stroke(path);
  ctx.restore();
}

// --- the primitive management areas (r2, the owner 2026-11-05: "Make sure we add that map outline") ---------------------
// Public, as the wilderness's own edge is: drawn wherever the base map is drawn (the HUD's sheet cuts them to the sheets
// you own in the wild, as it cuts the boundary). A fine dashed slate line; the one a permit is for (focus) a shade firmer
// with a pale wash inside. The names in small italics at a spot well inside, off the lake that names the area, and only
// once the area is wide enough on the sheet to carry its name; never over a lake name already lettered.
const pmaGen = new Map(); // `${id}:${level}` -> Path2D (the overview's rings simplified, as the boundary's)
const pmaFull = new Map(); // id -> Path2D
function pmaPath(p, lod) {
  if (!pmaFull.has(p.id)) { const q = new Path2D(); p.poly.forEach(([x, z], i) => (i ? q.lineTo(x, z) : q.moveTo(x, z))); q.closePath(); pmaFull.set(p.id, q); }
  if (!lod || !lod.level) return pmaFull.get(p.id);
  const key = `${p.id}:${lod.level}`;
  if (!pmaGen.has(key)) {
    const flat = []; for (const [x, z] of p.poly) flat.push(x, z);
    const q = simplifyRing(flat, lod.tol * 0.5), path = new Path2D();
    for (let i = 0; i < q.length; i += 2) { if (i) path.lineTo(q[i], q[i + 1]); else path.moveTo(q[i], q[i + 1]); }
    path.closePath(); pmaGen.set(key, q.length >= 6 ? path : pmaFull.get(p.id));
  }
  return pmaGen.get(key);
}
const boxIn = (b, v, W, H) => !(b[2] < v.x0 || b[0] > v.x0 + W * v.mPerPx || b[3] < v.z0 || b[1] > v.z0 + H * v.mPerPx);
// the outlines, on a view { x0, z0, mPerPx } (W x H canvas px); focus: the id of the one to pick out
// wash: every area washed and drawn in a solid line (the start map: at the whole wilderness's scale a dash alone was lost in the lakes' speckle)
export function paintPmas(ctx, v, W, H, { k = 1, focus = null, wash = false } = {}) {
  const s = 1 / v.mPerPx, px = v.mPerPx, lod = lodOf(v.mPerPx, k);
  ctx.save();
  ctx.setTransform(ctx.getTransform().multiply(new DOMMatrix([s, 0, 0, s, -v.x0 * s, -v.z0 * s])));
  ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
  for (const p of PMAS) {
    if (!boxIn(p.box, v, W, H)) continue;
    const path = pmaPath(p, lod), on = p.id === focus;
    if (on || wash) { ctx.fillStyle = INK.pmaWash; ctx.fill(path); }
    const kk = Math.max(k, 0.8); // (the corner sheet's small k: a line still a pixel wide, its dashes still dashes)
    ctx.setLineDash(wash ? [] : [5 * kk * px, 2.6 * kk * px]);
    ctx.strokeStyle = INK.pma; ctx.lineWidth = (on ? 1.9 : 1.15) * kk * px; ctx.stroke(path);
  }
  ctx.restore();
}
// a few spots well inside each area for its name, best first: far from its edge, off the lakes the sheet letters
const pmaSpots = new Map();
function spotsOf(p, lakes) {
  if (pmaSpots.has(p.id)) return pmaSpots.get(p.id);
  const [x0, z0, x1, z1] = p.box, step = Math.max(150, Math.min(x1 - x0, z1 - z0) / 14), out = [];
  const named = (lakes || []).filter((l) => l && l.name && l.cells >= 600 && l.cx > x0 - 2000 && l.cx < x1 + 2000 && l.cz > z0 - 2000 && l.cz < z1 + 2000);
  const edge = (x, z) => { let m = Infinity; for (let i = 0, j = p.poly.length - 1; i < p.poly.length; j = i++) { const [ax, az] = p.poly[j], [bx, bz] = p.poly[i]; m = Math.min(m, Math.sqrt(segD2(x, z, ax, az, bx, bz))); } return m; };
  for (let z = z0 + step / 2; z < z1; z += step) for (let x = x0 + step / 2; x < x1; x += step) {
    if (!inPoly(p.poly, x, z)) continue;
    let lk = Infinity; for (const l of named) lk = Math.min(lk, Math.hypot(l.cx - x, (l.cz - z) * 2.5)); // (a name is wide, not tall)
    out.push({ x, z, score: Math.min(edge(x, z), 2500) + Math.min(lk, 1800) });
  }
  out.sort((a, b) => b.score - a.score);
  const keep = [];
  for (const q of out) { if (keep.length >= 6) break; if (keep.every((r) => Math.hypot(r.x - q.x, r.z - q.z) > step * 3)) keep.push(q); }
  if (!keep.length) keep.push({ x: p.centre[0], z: p.centre[1] });
  pmaSpots.set(p.id, keep);
  return keep;
}
// the names: lettered = boxes already taken on the canvas (the lake names); onMine(x, z) → bool (what may be shown)
export function paintPmaNames(ctx, world, v, W, H, { k = 1, lettered = [], onMine = null, focus = null, paper = INK.paper } = {}) {
  if ((v.mPerPx / HS) * k > 90) return lettered; // (the whole country: twelve names crowding the overview)
  const size = (v.mPerPx / HS < 16 ? 12.5 : 11) * k;
  if (size < 7) return lettered; // (too small to read: the corner sheet)
  const toPx = (x, z) => [(x - v.x0) / v.mPerPx, (z - v.z0) / v.mPerPx];
  ctx.save();
  ctx.font = `italic 500 ${size}px ${SERIF}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.lineWidth = 3 * k; ctx.strokeStyle = paper;
  for (const p of PMAS) {
    if (!boxIn(p.box, v, W, H)) continue;
    const txt = p.name, tw = ctx.measureText(txt).width, wide = (p.box[2] - p.box[0]) / v.mPerPx;
    if (wide < tw * 0.85 && p.id !== focus) continue; // (too small on the sheet to carry its name)
    for (const q of spotsOf(p, world && world.lakes)) {
      const [a, b] = toPx(q.x, q.z);
      if (a - tw / 2 < 2 || b < size || a + tw / 2 > W - 2 || b > H - size) continue;
      if (onMine && !onMine(q.x, q.z)) continue;
      const box = { x0: a - tw / 2 - 2 * k, x1: a + tw / 2 + 2 * k, y0: b - size * 0.65, y1: b + size * 0.65 };
      if (lettered.some((r) => box.x0 < r.x1 && r.x0 < box.x1 && box.y0 < r.y1 && r.y0 < box.y1)) continue;
      lettered.push(box);
      ctx.fillStyle = INK.pmaName; ctx.strokeText(txt, a, b); ctx.fillText(txt, a, b);
      break;
    }
  }
  ctx.restore();
  return lettered;
}
// the outlines on a sketch with its own projection (the counter's side map, the start map): X(x), Y(z) → canvas px
export function sketchPmas(ctx, X, Y, { stroke = INK.pma, width = 1, dash = [4, 2.5], focus = null, wash = INK.pmaWash, focusStroke = null, fill = null } = {}) {
  ctx.save();
  ctx.lineJoin = 'round';
  for (const p of PMAS) {
    const on = p.id === focus;
    ctx.beginPath(); p.poly.forEach(([x, z], i) => (i ? ctx.lineTo(X(x), Y(z)) : ctx.moveTo(X(x), Y(z)))); ctx.closePath();
    if (on && wash) { ctx.fillStyle = wash; ctx.fill(); } else if (fill) { ctx.fillStyle = fill; ctx.fill(); } // (r2 replay: every one washed, where a dash alone is lost)
    ctx.setLineDash(dash); ctx.strokeStyle = on && focusStroke ? focusStroke : stroke; ctx.lineWidth = on ? width * 1.8 : width; ctx.stroke();
  }
  ctx.restore();
}

// --- tiles fetched for the map alone (shared by every map that draws) --------------------------------------------------
const FETCHES = 8;
const FINE_BELOW = 12; // real m a canvas pixel: the 10 m tiles under this, the far field's 80 m ones over it
export const tileCache = { fine: new Map(), far: new Map(), fetching: 0, tick: 0, MAX_FINE: 150, MAX_FAR: 60 };
// the zoom (real m a pixel) the fine tiles come in at on a W x H canvas: FINE_BELOW, sooner on a big one, so that a view never
// asks for more of them than are kept (the owner, 2026-12-26: "on some zooms it flips from contour and not back and forth")
const FINE_IN_VIEW = 84;
export const fineBelow = (world, W, H) => Math.min(FINE_BELOW, ((world.tileMetres / HS) * Math.sqrt(FINE_IN_VIEW)) / Math.sqrt(W * H));
function decode(world, buf, far) {
  const s = far ? world.farSide : world.side, n = s * s;
  return { h: new Int16Array(buf, 0, n), lake: new Uint16Array(buf, n * 2, n), sd: new Int16Array(buf, n * 4, n), lvl: new Int16Array(buf, n * 6, n) };
}
// a tile's vectors: built from the streamed slot when the world has it, else fetched for the map. Returns the geometry,
// or null while it is coming (budget: { build } how many may be built in this call; a build spends one).
export function tileGeo(world, tx, ty, far, budget, ink = null, inkV = 0) {
  const cache = far ? tileCache.far : tileCache.fine, key = `${tx},${ty}`;
  let t = cache.get(key);
  const live = far ? world.farSlots[ty * world.far.ntx + tx] : world.slots[ty * world.ntx + tx];
  if (t) t.used = tileCache.tick;
  if (t && t.geo) {
    if (ink && t.geo.inkV !== inkV && budget.build > 0) {
      const slot = live || t.slot;
      if (slot) { budget.build--; reinkTile(world, slot, t.geo, ink, !far); t.geo.inkV = inkV; }
    }
    return t.geo;
  }
  if (!t) { t = { used: tileCache.tick, geo: null, slot: null, wait: false }; cache.set(key, t); }
  const slot = live || t.slot;
  if (slot) {
    if (budget.build <= 0 || (budget.until && performance.now() > budget.until)) return null; // (until: a drawing's share of time for it)
    budget.build--;
    const [ox, oz] = far ? [world.originX + tx * world.far.tile * world.cell * world.far.factor, world.originZ + ty * world.far.tile * world.cell * world.far.factor] : world.tileOrigin(tx, ty);
    t.geo = buildTile(world, slot, { fine: !far, ink, ox, oz }); t.geo.inkV = inkV;
    t.slot = live ? null : { sd: slot.sd.slice(), lake: slot.lake.slice() }; // a fetched tile keeps what its ink and the lake lookups read
    prune(cache, far ? tileCache.MAX_FAR : tileCache.MAX_FINE);
    return t.geo;
  }
  if (!t.wait && tileCache.fetching < FETCHES) {
    t.wait = true; tileCache.fetching++;
    fetch(far ? world.farUrl(tx, ty) : world.tileUrl(tx, ty))
      .then((r) => { if (!r.ok) throw new Error(r.status); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); })
      .then((buf) => { t.slot = decode(world, buf, far); })
      .catch(() => { t.missing = true; })
      .finally(() => { t.wait = false; tileCache.fetching--; });
  }
  return null;
}
function prune(cache, max) {
  if (cache.size <= max) return;
  const old = [...cache.entries()].filter(([, t]) => (t.geo || t.slot) && t.used !== tileCache.tick).sort((a, b) => a[1].used - b[1].used);
  for (let i = 0; i < old.length && cache.size > max; i++) cache.delete(old[i][0]);
}
export const farMetres = (world) => world.far.tile * world.cell * world.far.factor;
// the lake id at (x, z) from whatever the map or the world has in: the streamed tiles, else the ones fetched for the
// map (fine first, then the far field's 80 m); 0 for land or where nothing is in yet
export function lakeAt(world, x, z) {
  if (!world.inBounds(x, z)) return 0;
  const TM = world.tileMetres, tx = Math.floor((x - world.originX) / TM), ty = Math.floor((z - world.originZ) / TM);
  const fine = world.slots[ty * world.ntx + tx] || (tileCache.fine.get(`${tx},${ty}`) || {}).slot;
  if (fine) { const i = Math.floor((x - world.originX - tx * TM) / world.cell), j = Math.floor((z - world.originZ - ty * TM) / world.cell); return fine.lake[(j + world.halo) * world.side + i + world.halo]; }
  const FM = farMetres(world), fx = Math.floor((x - world.originX) / FM), fy = Math.floor((z - world.originZ) / FM), fc = world.cell * world.far.factor;
  const far = world.farSlots[fy * world.far.ntx + fx] || (tileCache.far.get(`${fx},${fy}`) || {}).slot;
  if (far) { const i = Math.floor((x - world.originX - fx * FM) / fc), j = Math.floor((z - world.originZ - fy * FM) / fc); return far.lake[(j + world.far.halo) * world.farSide + i + world.far.halo]; }
  return 0;
}
// the box round a lake's water (ids: a has(id) set: a lake the bake cut in pieces is one lake), from the far field's 80 m
// cells within reach of (cx, cz); { box, ready } (ready false while a far tile under it is still being fetched)
export function lakeBox(world, ids, cx, cz, reach) {
  const FM = farMetres(world), fc = world.cell * world.far.factor, T = world.far.tile, halo = world.far.halo, side = world.farSide;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, ready = true;
  const fx0 = Math.max(0, Math.floor((cx - reach - world.originX) / FM)), fx1 = Math.min(world.far.ntx - 1, Math.floor((cx + reach - world.originX) / FM));
  const fy0 = Math.max(0, Math.floor((cz - reach - world.originZ) / FM)), fy1 = Math.min(world.far.nty - 1, Math.floor((cz + reach - world.originZ) / FM));
  for (let fy = fy0; fy <= fy1; fy++) for (let fx = fx0; fx <= fx1; fx++) {
    let s = world.farSlots[fy * world.far.ntx + fx];
    if (!s) { const t = tileCache.far.get(`${fx},${fy}`); s = t && t.slot; }
    if (!s) { ready = false; tileGeo(world, fx, fy, true, { build: 0 }); continue; }
    const ox = world.originX + fx * FM, oz = world.originZ + fy * FM;
    for (let j = 0; j < T; j++) {
      const z = oz + (j + 0.5) * fc; if (Math.abs(z - cz) > reach) continue;
      const row = (j + halo) * side + halo;
      for (let i = 0; i < T; i++) {
        const id = s.lake[row + i]; if (!id || !ids.has(id)) continue;
        const x = ox + (i + 0.5) * fc; if (Math.abs(x - cx) > reach) continue;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
      }
    }
  }
  return { box: x1 >= x0 ? { x0: x0 - fc, z0: z0 - fc, x1: x1 + fc, z1: z1 + fc } : null, ready };
}

// --- a region of the map on a canvas, for anyone ------------------------------------------------------------------------
// drawRegion(canvas, world, view, opts) → { ready, toPx(x, z), worldAt(px, py), mPerPx }
//   view: { cx, cz, span } (span: metres across the canvas) or { x0, z0, x1, z1 } (fitted, with a margin)
//   opts: { markers: [{ x, z, kind: 'dock' | 'store' | 'ep' | 'dot' | 'you' | 'ring' | 'flag' | 'star', label, color, r, ep }],
//           route: [[x, z], …] (a pencil line), names: true (lake names), docks: true (the entry points, numbered, and
//           the outfitters' stores where they stand: paintEntries),
//           roads: true and edge: true (the edge round: the roads and towns; past the band washed, the edge pencilled),
//           boundary: true, pmas: true (the primitive areas; pmaFocus: one picked out; pmaWash: all washed, solid lines), burns: false, detail: (x0, z0, x1, z1) => bool (what may be shown; default everything),
//           k (line scale), fine: true (the 10 m tiles at any zoom), soundAll: true (every sounding at any zoom) }
// Water and names come from the far field (80 m) when the view is wide, from the fine tiles when it is close; tiles not
// in yet are fetched, and ready is false until they are: call it again (on a timer or the next frame) until it is true.
export function drawRegion(canvas, world, view, opts = {}) {
  const ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
  let cx, cz, span;
  if (view.span) ({ cx, cz, span } = view);
  else { const m = view.margin ?? 0.12; cx = (view.x0 + view.x1) / 2; cz = (view.z0 + view.z1) / 2; span = Math.max((view.x1 - view.x0) * (1 + m), ((view.z1 - view.z0) * (1 + m) * W) / H, sx(1500)); }
  const mPerPx = span / W, v = { x0: cx - span / 2, z0: cz - (H * mPerPx) / 2, mPerPx };
  const k = opts.k || W / 1040, toPx = (x, z) => [(x - v.x0) / mPerPx, (z - v.z0) / mPerPx];
  const detail = opts.detail || null;
  ctx.save();
  ctx.fillStyle = INK.paper; ctx.fillRect(0, 0, W, H);
  if (opts.boundary !== false && !BOUNDARY.ready) loadBoundary(); // (r5: the wash outside the line needs it: not ready until it is in)
  const ground = paintGround(ctx, world, v, W, H, { k, budget: { build: opts.build ?? 3 }, depths: opts.soundAll || mPerPx / HS < 6, ink: opts.ink || null, inkV: opts.inkV || 0, detail, far: opts.fine ? false : null, all: !!opts.soundAll });
  const ready = ground && (opts.boundary === false || BOUNDARY.ready);
  if (opts.roads !== false) paintRoads(ctx, v, W, H, { k, towns: false }); // (the edge round)
  if (opts.boundary !== false && opts.edge !== false) paintEdge(ctx, v, k, { box: [world.minX, world.minZ, world.maxX, world.maxZ], bound: BOUNDARY.path }); // (r5: outside the real boundary washed, no bubble)
  if (opts.burns) paintBurns(ctx, v, burnsInView(v, W, H), k);
  if (opts.boundary !== false) { if (BOUNDARY.ready) paintBoundary(ctx, v, k); else loadBoundary(); }
  if (opts.pmas !== false) paintPmas(ctx, v, W, H, { k, focus: opts.pmaFocus || null, wash: !!opts.pmaWash });
  const lettered = opts.names !== false ? paintLakeNames(ctx, world, v, W, H, { k, detail, lettered: opts.docks !== false ? entryBoxes(ctx, world, toPx, k, mPerPx / HS < 60) : [] }) : [];
  if (opts.pmas !== false) paintPmaNames(ctx, world, v, W, H, { k, lettered, focus: opts.pmaFocus || null, onMine: detail ? (x, z) => detail(x, z, x, z) : null });
  if (opts.roads !== false && opts.names !== false) paintRoads(ctx, v, W, H, { k, lettered, lines: false }); // (the edge round: the towns, off the lake names)
  if (opts.docks !== false) paintEntries(ctx, world, toPx, W, H, k, { names: mPerPx / HS < 60 });
  if (opts.route && opts.route.length > 1) {
    ctx.beginPath(); opts.route.forEach(([x, z], i) => { const [a, b] = toPx(x, z); if (i) ctx.lineTo(a, b); else ctx.moveTo(a, b); });
    ctx.strokeStyle = 'rgba(54, 46, 38, 0.86)'; ctx.lineWidth = 2 * k; ctx.lineCap = ctx.lineJoin = 'round'; ctx.setLineDash([6 * k, 4 * k]); ctx.stroke(); ctx.setLineDash([]);
  }
  for (const m of opts.markers || []) paintMarker(ctx, m, toPx(m.x, m.z), k);
  ctx.restore();
  return { ready, toPx, worldAt: (px, py) => [v.x0 + px * mPerPx, v.z0 + py * mPerPx], mPerPx, view: v };
}
// the ground under a view: the tints, the water, the ink, the contours and soundings, from the fine tiles up close and
// the far ones further out. Returns whether every tile in view was in.
export function paintGround(ctx, world, v, W, H, { k = 1, budget = { build: 2 }, depths = true, contours = true, ink = null, inkV = 0, detail = null, labels = null, far = null, all = false } = {}) {
  const x1 = v.x0 + W * v.mPerPx, z1 = v.z0 + H * v.mPerPx;
  tileCache.tick++; // (each drawing its own, whoever asks: what is in view now is never what is let go)
  const fineMax = far === false ? FINE_BELOW : fineBelow(world, W, H), useFine = far === null ? v.mPerPx / HS < fineMax : !far;
  let ready = true;
  const visible = (ox, oz, size) => !detail || detail(ox, oz, ox + size, oz + size);
  const jobs = []; // [ox, oz, size, geo, fine, clip?]
  if (!useFine) {
    const FM = farMetres(world);
    const fx0 = Math.max(0, Math.floor((v.x0 - world.originX) / FM)), fy0 = Math.max(0, Math.floor((v.z0 - world.originZ) / FM));
    const fx1 = Math.min(world.far.ntx - 1, Math.floor((x1 - world.originX) / FM)), fy1 = Math.min(world.far.nty - 1, Math.floor((z1 - world.originZ) / FM));
    for (let fy = fy0; fy <= fy1; fy++) for (let fx = fx0; fx <= fx1; fx++) {
      const ox = world.originX + fx * FM, oz = world.originZ + fy * FM;
      if (!visible(ox, oz, FM)) continue;
      const g = tileGeo(world, fx, fy, true, budget, ink, inkV);
      if (!g) { ready = false; continue; }
      jobs.push([ox, oz, FM, g, false]);
    }
    paintJobs(ctx, v, jobs, k, depths, contours, all, fineMax);
    return ready;
  }
  const TM = world.tileMetres;
  const tx0 = Math.max(0, Math.floor((v.x0 - world.originX) / TM)), ty0 = Math.max(0, Math.floor((v.z0 - world.originZ) / TM));
  const tx1 = Math.min(world.ntx - 1, Math.floor((x1 - world.originX) / TM)), ty1 = Math.min(world.nty - 1, Math.floor((z1 - world.originZ) / TM));
  const cxT = (v.x0 + x1) / 2, czT = (v.z0 + z1) / 2, order = [];
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) { const [ox, oz] = world.tileOrigin(tx, ty); order.push([tx, ty, ox, oz, Math.hypot(ox + TM / 2 - cxT, oz + TM / 2 - czT)]); }
  order.sort((p, q) => p[4] - q[4]);
  const FM = farMetres(world);
  for (const [tx, ty, ox, oz] of order) {
    if (!visible(ox, oz, TM)) continue;
    const g = tileGeo(world, tx, ty, false, budget, ink, inkV);
    if (!g) {
      ready = false;
      // the far tile under it meanwhile
      const fx = Math.floor((ox - world.originX) / FM), fy = Math.floor((oz - world.originZ) / FM), fg = tileGeo(world, fx, fy, true, budget, ink, inkV);
      if (fg) jobs.push([world.originX + fx * FM, world.originZ + fy * FM, FM, fg, false, [ox, oz, TM]]);
      continue;
    }
    jobs.push([ox, oz, TM, g, true]);
    if (labels && g.labels.length) labels.push(...g.labels);
  }
  paintJobs(ctx, v, jobs, k, depths, contours, all, fineMax);
  return ready;
}
function paintJobs(ctx, v, jobs, k, depths, contours, all = false, fineMax = FINE_BELOW) {
  for (const layer of ['fill', 'line']) {
    for (const [ox, oz, size, g, fine, cut] of jobs) {
      if (cut) { ctx.save(); ctx.beginPath(); ctx.rect((cut[0] - v.x0) / v.mPerPx - (layer === 'fill' ? 1 : 0), (cut[1] - v.z0) / v.mPerPx - (layer === 'fill' ? 1 : 0), cut[2] / v.mPerPx + (layer === 'fill' ? 2 : 0), cut[2] / v.mPerPx + (layer === 'fill' ? 2 : 0)); ctx.clip(); }
      paintTile(ctx, v, ox, oz, size, g, { k, depths: fine && depths, contours: fine && contours, layer, all, fineMax });
      if (cut) ctx.restore();
    }
  }
}
// lake names, letter-spaced italic capitals, for lakes wide enough on screen to carry one. Returns the boxes lettered.
const spaced = (s) => String(s).split('').join(String.fromCharCode(8202));
// The biggest lake first, each name kept clear of the ones already down, and one lake named once (the bake cuts a big one in
// pieces, each with its name); a lake too small on the sheet for a name goes without until you come closer. onMine(x, z):
// what may be shown; halo(l): the water colour behind the letters; dy: how far under the middle, in design px.
const bySize = new WeakMap(); // world.lakes -> the named ones, biggest first
export function paintLakeNames(ctx, world, v, W, H, { k = 1, detail = null, lettered = [], halo = null, dy = 0 } = {}) {
  const m = v.mPerPx / HS, dp = m * k, close = m < 16 && dp < 16, size = (close ? 17 : dp > 60 ? 12.5 : 14) * k;
  // how wide a lake must be to be named, and the room round a name, both growing as you go out (design px)
  const out = ramp(dp, 10, 60), wide = 14 + 9 * out, gap = (5 + 13 * out) * k, far = 420 * k;
  const minCells = Math.max(close ? 600 : 1500, ((wide * dp) / 10) ** 2);
  let list = bySize.get(world.lakes);
  if (!list) bySize.set(world.lakes, (list = world.lakes.filter((l) => l && l.name).sort((p, q) => q.cells - p.cells)));
  const said = new Map();
  ctx.save();
  ctx.font = `italic 600 ${size}px ${SERIF}`; ctx.fillStyle = INK.lakeName; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round'; ctx.lineWidth = 3 * k;
  for (const l of list) {
    if (l.cells < minCells) break;
    const a = (l.cx - v.x0) / v.mPerPx, b = (l.cz - v.z0) / v.mPerPx + dy * k;
    if (a < -200 * k || b < -20 * k || a > W + 200 * k || b > H + 20 * k) continue;
    if (detail && !detail(l.cx, l.cz, l.cx, l.cz)) continue;
    const at = said.get(l.name);
    if (at && at.some((q) => Math.hypot(q[0] - a, q[1] - b) < far)) continue;
    const txt = spaced(l.name.toUpperCase()), tw = ctx.measureText(txt).width, box = { x0: a - tw / 2, x1: a + tw / 2, y0: b - size * 0.6, y1: b + size * 0.6 };
    if (lettered.some((q) => box.x0 - gap < q.x1 && q.x0 < box.x1 + gap && box.y0 - gap * 0.5 < q.y1 && q.y0 < box.y1 + gap * 0.5)) continue;
    lettered.push(box);
    if (at) at.push([a, b]); else said.set(l.name, [[a, b]]);
    ctx.strokeStyle = halo ? halo(l) : 'rgba(186, 210, 219, 0.85)';
    ctx.strokeText(txt, a, b); ctx.fillText(txt, a, b);
  }
  ctx.restore();
  return lettered;
}
// the boxes the entry points and the stores (with their names) will take, for the lettering to keep off: they go down last
export function entryBoxes(ctx, world, toPx, k = 1, names = true) {
  const out = [];
  for (const ep of world.entryPoints || []) { const m = markOf(ep), [a, b] = toPx(m.x, m.z); out.push({ x0: a - 9 * k, x1: a + 9 * k, y0: b - 20 * k, y1: b + 2 * k }); }
  ctx.save(); ctx.font = `600 ${11 * k}px ${SERIF}`;
  for (const n of OUTFITTER_EPS) {
    const pl = placeOf(n, world); if (!pl || !pl.store) continue;
    const [a, b] = toPx(pl.store.x, pl.store.z);
    out.push({ x0: a - 8 * k, x1: a + (names ? 10 * k + ctx.measureText(pl.name).width : 8 * k), y0: b - 10 * k, y1: b + 7 * k });
  }
  ctx.restore();
  return out;
}
// The wetlands round (creeks.js): the brooks as thin blue lines, as the outfitters' maps draw a stream too small to paddle
// (a running one solid, an intermittent one dashed), from about 30 m a pixel in; the beaver dams, close in (under 8 m a
// pixel), a short dark bar across the creek with a tick of sticks (an old one in pencil grey). onMine(ax, az, bx, bz)
// clips to the sheets you own; hits (when given) gets { kind: 'dam', d, x, z } for the hover.
export function paintCreeks(ctx, world, v, W, H, { k = 1, onMine = null, hits = null } = {}) {
  const C = world.creeks;
  if (!C || v.mPerPx / HS > 30) return;
  const x1 = v.x0 + W * v.mPerPx, z1 = v.z0 + H * v.mPerPx, toPx = (x, z) => [(x - v.x0) / v.mPerPx, (z - v.z0) / v.mPerPx];
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const close = v.mPerPx / HS < 10;
  for (const per of [true, false]) {
    ctx.beginPath();
    for (const b of C.brooksIn(v.x0, v.z0, x1, z1)) {
      if (b.perennial !== per || (onMine && !onMine(b.bbox[0], b.bbox[1], b.bbox[2], b.bbox[3]))) continue;
      b.pts.forEach(([x, z], i) => { const [a, c] = toPx(x, z); if (i) ctx.lineTo(a, c); else ctx.moveTo(a, c); });
    }
    ctx.strokeStyle = per ? 'rgba(52, 104, 140, 0.8)' : 'rgba(52, 104, 140, 0.6)';
    ctx.lineWidth = (close ? 1.5 : 1) * k * (per ? 1 : 0.9);
    ctx.setLineDash(per ? [] : [5 * k, 2.5 * k, 1 * k, 2.5 * k]);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  if (v.mPerPx / HS < 8) {
    for (const d of C.damsIn(v.x0, v.z0, x1, z1)) {
      if (onMine && !onMine(d.x, d.z, d.x, d.z)) continue;
      const half = Math.max(d.len / 2, 4 * v.mPerPx), [a0, b0] = toPx(d.x - d.ax * half, d.z - d.az * half), [a1, b1] = toPx(d.x + d.ax * half, d.z + d.az * half);
      ctx.strokeStyle = d.old ? 'rgba(110, 100, 84, 0.75)' : 'rgba(74, 52, 30, 0.95)'; ctx.lineWidth = (d.old ? 2 : 3) * k;
      if (d.old) ctx.setLineDash([2.5 * k, 2 * k]);
      ctx.beginPath(); ctx.moveTo(a0, b0); ctx.lineTo(a1, b1); ctx.stroke(); ctx.setLineDash([]);
      if (!d.old) { // the sticks: three short strokes across the bar
        const ux = (a1 - a0), uy = (b1 - b0), L = Math.hypot(ux, uy) || 1, nx = -uy / L * 3 * k, ny = ux / L * 3 * k;
        ctx.lineWidth = 1.2 * k; ctx.beginPath();
        for (const t of [0.3, 0.5, 0.7]) { const ma = a0 + ux * t, mb = b0 + uy * t; ctx.moveTo(ma - nx, mb - ny); ctx.lineTo(ma + nx, mb + ny); }
        ctx.stroke();
      }
      if (d.lodge && !d.old) { const [la, lb] = toPx(d.lodge[0], d.lodge[1]); ctx.fillStyle = 'rgba(74, 52, 30, 0.9)'; ctx.beginPath(); ctx.arc(la, lb, Math.max(2.2 * k, 3 / v.mPerPx), Math.PI, 0); ctx.closePath(); ctx.fill(); }
      if (hits) hits.push({ kind: 'dam', d, x: d.x, z: d.z, px: 8 });
    }
  }
  ctx.restore();
}
// an outfitter's dock: a pier with a shack at its root
export function paintDock(ctx, a, b, k = 1) {
  ctx.save(); ctx.translate(a, b); ctx.scale(k, k);
  ctx.fillStyle = '#5e4630'; ctx.fillRect(-1.6, -9, 3.2, 12);
  for (const y of [-7, -3, 1]) ctx.fillRect(-3.2, y, 6.4, 1.4);
  ctx.fillStyle = INK.red; ctx.fillRect(-4.5, 3, 9, 5);
  ctx.beginPath(); ctx.moveTo(-5.5, 3); ctx.lineTo(0, -1.5); ctx.lineTo(5.5, 3); ctx.closePath(); ctx.fill();
  ctx.restore();
}
// The game-loop round: a trailhead (no outfitter) is a small brown Forest Service sign on its post, an outfitter its dock
export function paintTrailhead(ctx, a, b, k = 1) {
  ctx.save(); ctx.translate(a, b); ctx.scale(k, k);
  ctx.fillStyle = '#5e4630'; ctx.fillRect(-0.8, -2, 1.6, 9);
  ctx.fillStyle = '#6b4f33'; ctx.fillRect(-4.5, -7.5, 9, 6);
  ctx.strokeStyle = '#e8dcbc'; ctx.lineWidth = 0.9; ctx.strokeRect(-3.6, -6.6, 7.2, 4.2);
  ctx.restore();
}
// Round 2 markers (the owner, 2026-11-05: "when you have an outfitter mapped, it doesn't need to be joined with the entry
// point that it's on. Those can be two separate points on the map. Not calling it outfitter 6"). An entry point is its
// number in a small box on a short staff, its foot on the put-in, as the Fisher and McKenzie maps flag them; an outfitter
// is a little store where the store stands (outfitters.js placeOf), labelled with its sign's name.
export function paintEntry(ctx, a, b, k = 1, ep = null) {
  const s = String(ep ?? '');
  ctx.save(); ctx.translate(a, b); ctx.scale(k, k);
  ctx.font = `700 ${s.length > 1 ? 9 : 10}px ${SERIF}`;
  const w = Math.max(13, ctx.measureText(s).width + 6), h = 12, top = -h - 7;
  ctx.strokeStyle = INK.ink; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, top + h); ctx.stroke();
  ctx.fillStyle = '#2f5a3a'; ctx.fillRect(-w / 2, top, w, h);
  ctx.strokeStyle = '#f4e9d6'; ctx.lineWidth = 0.8; ctx.strokeRect(-w / 2 + 1, top + 1, w - 2, h - 2);
  ctx.fillStyle = '#f4e9d6'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(s, 0, top + h / 2 + 0.5);
  ctx.beginPath(); ctx.arc(0, 0, 1.6, 0, 6.2832); ctx.fillStyle = INK.ink; ctx.fill();
  ctx.restore();
}
// an outfitter's store: a little gabled building, red roof, ink walls, a pale door
export function paintStore(ctx, a, b, k = 1) {
  ctx.save(); ctx.translate(a, b); ctx.scale(k, k);
  ctx.fillStyle = '#f4e9d6'; ctx.beginPath(); ctx.moveTo(-8, -1); ctx.lineTo(0, -9.5); ctx.lineTo(8, -1); ctx.lineTo(6.5, 6.5); ctx.lineTo(-6.5, 6.5); ctx.closePath(); ctx.fill(); // (a pale halo)
  ctx.fillStyle = '#3d2c1c'; ctx.fillRect(-5.5, -2, 11, 7.5);
  ctx.fillStyle = INK.red; ctx.beginPath(); ctx.moveTo(-7, -1.5); ctx.lineTo(0, -8); ctx.lineTo(7, -1.5); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f4e9d6'; ctx.fillRect(-1.3, 1.2, 2.6, 4.3);
  ctx.restore();
}
// a store's name beside it, in the map's serif on a paper halo
export function paintStoreName(ctx, name, a, b, k = 1) {
  ctx.save();
  ctx.font = `600 ${11 * k}px ${SERIF}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.lineWidth = 3 * k; ctx.strokeStyle = 'rgba(236, 228, 207, 0.92)'; ctx.strokeText(name, a + 10 * k, b);
  ctx.fillStyle = INK.ink; ctx.fillText(name, a + 10 * k, b);
  ctx.restore();
}
// every entry point at its put-in and every outfitter at its store, in view (toPx world → canvas px); hits (when given)
// gets { kind: 'ep', ep, x, z } and { kind: 'store', ep, x, z } for the hover. names: the stores' names beside them.
export function paintEntries(ctx, world, toPx, W, H, k = 1, { names = true, hits = null, inView = null } = {}) {
  const seen = (x, z) => { const [a, b] = toPx(x, z); return (!inView || inView(x, z, x, z)) && a > -40 && b > -40 && a < W + 40 && b < H + 40 ? [a, b] : null; };
  for (const ep of world.entryPoints || []) {
    const m = markOf(ep), p = seen(m.x, m.z); if (!p) continue; // (round 2, entry points true to life: at its start, a portage-first one's lot)
    paintEntry(ctx, p[0], p[1], k, ep.ep);
    if (hits) hits.push({ kind: 'ep', ep: ep.ep, x: m.x, z: m.z, px: 10 });
  }
  for (const n of OUTFITTER_EPS) {
    const pl = placeOf(n, world); if (!pl || !pl.store) continue;
    const p = seen(pl.store.x, pl.store.z); if (!p) continue;
    paintStore(ctx, p[0], p[1], k);
    if (names) paintStoreName(ctx, pl.name, p[0], p[1], k);
    if (hits) hits.push({ kind: 'store', ep: n, x: pl.store.x, z: pl.store.z, px: 10 });
  }
}
// a marker for drawRegion's callers
export function paintMarker(ctx, m, [a, b], k = 1) {
  const col = m.color || INK.red, r = (m.r || 5) * k;
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  if (m.kind === 'dock') paintDock(ctx, a, b, k);
  else if (m.kind === 'store') paintStore(ctx, a, b, k);
  else if (m.kind === 'ep') paintEntry(ctx, a, b, k, m.ep);
  else if (m.kind === 'you') { ctx.translate(a, b); ctx.scale(k, k); ctx.fillStyle = '#e8562f'; ctx.strokeStyle = '#3b2a1a'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(0, 0, 5, 0, 6.2832); ctx.fill(); ctx.stroke(); }
  else if (m.kind === 'ring') { ctx.beginPath(); ctx.arc(a, b, r * 2, 0, 6.2832); ctx.strokeStyle = col; ctx.lineWidth = 2 * k; ctx.stroke(); }
  else if (m.kind === 'flag') {
    ctx.strokeStyle = INK.ink; ctx.lineWidth = 1.6 * k; ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(a, b - 18 * k); ctx.stroke();
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(a, b - 18 * k); ctx.lineTo(a + 11 * k, b - 14 * k); ctx.lineTo(a, b - 10 * k); ctx.closePath(); ctx.fill();
  } else if (m.kind === 'star') {
    ctx.translate(a, b); ctx.beginPath();
    for (let i = 0; i < 10; i++) { const rr = i % 2 ? r * 0.45 : r * 1.2, t = (i * Math.PI) / 5 - Math.PI / 2; ctx.lineTo(Math.cos(t) * rr, Math.sin(t) * rr); }
    ctx.closePath(); ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = INK.ink; ctx.lineWidth = k; ctx.stroke();
  } else { ctx.beginPath(); ctx.arc(a, b, r, 0, 6.2832); ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = '#f4e9d6'; ctx.lineWidth = 1.4 * k; ctx.stroke(); }
  ctx.restore();
  if (m.label) {
    ctx.save();
    ctx.font = `600 ${13 * k}px ${SERIF}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.lineWidth = 3.5 * k; ctx.strokeStyle = 'rgba(236, 228, 207, 0.92)'; ctx.strokeText(m.label, a + 9 * k, b);
    ctx.fillStyle = INK.ink; ctx.fillText(m.label, a + 9 * k, b);
    ctx.restore();
  }
}
