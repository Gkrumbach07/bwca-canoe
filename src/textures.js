import * as THREE from 'three';
import { mulberry32 } from './rng.js';

// The foliage sprites (docs/look.md, pivot pass 2): painted once at startup on 2D canvases into one RGBA
// atlas, which every foliage material samples. A sprite is white with a soft value gradient (the vertex
// colour tints it, so the seasons still turn it), its alpha has clean edges for the alpha test plus a faint
// blurred halo around the whole sprite: near the camera the cutoff sits above the halo and the leaf edges
// show, far away it drops below it and the cards fill into one flat silhouette (the puff-out).
//
// The registry. Every sprite has a fixed slot in the atlas (SLOTS: a rectangle in pixels from the atlas's
// top-left, and the anchor where it attaches to a branch, in sprite coordinates s right, t up, 0..1).
// Geometry bakes atlas UVs from the slot (spriteUV), so a slot never moves. To drop a hand-painted sprite
// in, paint it to the slot's size (straight alpha; the halo is added unless { halo: 0 }) and call
//   setSprite('leaf', imageOrCanvas)      or      await loadSprite('leaf', '/sprites/leaf.png')
//
// The far sprites (far*, one per species: the far twins' cards, vegetation.js farTwin) are not painted here.
// Each is the species' own crown as it stands past the LOD distance: vegetation.js registers a painter
// (registerFarPainter) that builds one variant of every species, and paintFarSprite rasterises its cards into
// the slot from the near sprites already in the atlas, each card swollen and cut at the far cutoff as the card
// material draws it out there. So a far crown has the near one's ragged edge and its gaps, and no halo of its
// own to fill them. A replaced near sprite does not repaint them: call repaintFar() after setSprite.
//
//   foliageAtlas()        -> the THREE.Texture (painted on first call; sRGB, mipmapped)
//   spriteUV(name, s, t)  -> [u, v] in the atlas for sprite coordinates (s, t)
//   SLOTS[name].anchor    -> [s, t] where the sprite attaches

export const ATLAS_SIZE = 2048;
export const SLOTS = Object.freeze({
  leaf: { x: 0, y: 0, w: 512, h: 512, anchor: [0.5, 0.5], halo: 0.12 },        // a birch's leaf cluster: twigs from the centre
  // the low bushes (the Unity game's Understory): a whole bough of flat pointed leaves, each folded on its midrib
  leafRound: { x: 1024, y: 1024, w: 512, h: 512, anchor: [0.5, 0.5], halo: 0 },  // broad leaves: hazel, alder
  leafSmall: { x: 1536, y: 1024, w: 512, h: 512, anchor: [0.5, 0.5], halo: 0 },  // small ones: dogwood, sweet gale, blueberry, leatherleaf
  herb: { x: 512, y: 1280, w: 256, h: 256, anchor: [0.5, 0], halo: 0 },          // the woods' low plants: bunchberry, sarsaparilla
  bloom: { x: 384, y: 1280, w: 128, h: 128, anchor: [0.5, 0.5], halo: 0 },       // a head of small white flowers
  grass: { x: 768, y: 0, w: 256, h: 256, anchor: [0.5, 0], halo: 0.22 },       // a clump of blades from one root
  spray: { x: 0, y: 512, w: 512, h: 256, anchor: [0, 0.5], halo: 0.12 },       // a conifer spray: twig along s from the trunk
  tuft: { x: 0, y: 768, w: 512, h: 256, anchor: [0, 0.5], halo: 0.12 },        // a pine branchlet ending in a brush of long needles
  frond: { x: 512, y: 512, w: 256, h: 512, anchor: [0.5, 0], halo: 0.12 },      // a bracken frond, stalk at the bottom
  // the poster's trees (the Unity game's look): a whole conifer painted as a serrated spire, a pine's flat clump from the
  // side and from below. No halo: their edges are their drawing, near and far
  spire: { x: 1024, y: 0, w: 384, h: 1024, anchor: [0.5, 0], halo: 0 },         // white spruce
  spireFir: { x: 1408, y: 0, w: 320, h: 1024, anchor: [0.5, 0], halo: 0 },      // balsam fir, the young fir, the cedar
  spireThin: { x: 1728, y: 0, w: 320, h: 1024, anchor: [0.5, 0], halo: 0 },     // black spruce, a club at its top
  plate: { x: 0, y: 1024, w: 512, h: 256, anchor: [0.5, 0.35], halo: 0 },       // a pine's clump of needles, level, flat below
  pad: { x: 512, y: 1024, w: 256, h: 256, anchor: [0.5, 0.5], halo: 0 },        // the same from above or below
  // the far crowns (vegetation.js FAR_SPRITES paints them): the conifers' cones tall, the rest square
  farTamarack: { x: 896, y: 512, w: 128, h: 256, anchor: [0.5, 0], halo: 0 },
  farWhitePine: { x: 0, y: 1536, w: 256, h: 256, anchor: [0.5, 0], halo: 0 },
  farRedPine: { x: 256, y: 1536, w: 256, h: 256, anchor: [0.5, 0], halo: 0 },
  farTallPine: { x: 512, y: 1536, w: 256, h: 256, anchor: [0.5, 0], halo: 0 },
  farJackPine: { x: 768, y: 1536, w: 256, h: 256, anchor: [0.5, 0], halo: 0 },
  farBirch: { x: 0, y: 1792, w: 256, h: 256, anchor: [0.5, 0], halo: 0 },
  farAspen: { x: 256, y: 1792, w: 256, h: 256, anchor: [0.5, 0], halo: 0 },
  farShrub: { x: 768, y: 896, w: 128, h: 128, anchor: [0.5, 0], halo: 0 },
  farMat: { x: 0, y: 1280, w: 256, h: 128, anchor: [0.5, 0], halo: 0 },         // the leatherleaf's mat
  farSucker: { x: 256, y: 1280, w: 128, h: 128, anchor: [0.5, 0], halo: 0 },    // a burn's aspen suckers
  farClump: { x: 896, y: 896, w: 128, h: 128, anchor: [0.5, 0], halo: 0 },      // hazel and alder
});
// the share of a far sprite left clear on each side, so a ragged edge is never cut by the slot (farTwin
// widens its card by as much)
export const FAR_MARGIN = 0.05;

const INSET = 2.5; // pixels kept off the slot's edge so neighbours do not bleed in
export function spriteUV(name, s, t) {
  const S = SLOTS[name];
  const x = S.x + INSET + s * (S.w - 2 * INSET), y = S.y + INSET + (1 - t) * (S.h - 2 * INSET);
  return [x / ATLAS_SIZE, y / ATLAS_SIZE]; // rows are stored top-down and the texture is not flipped
}

let atlas = null;
const canvases = {};
const farPainters = [];

export function foliageAtlas() {
  if (atlas) return atlas;
  const data = new Uint8Array(ATLAS_SIZE * ATLAS_SIZE * 4);
  for (let i = 0; i < data.length; i += 4) { data[i] = data[i + 1] = data[i + 2] = 200; data[i + 3] = 0; }
  atlas = new THREE.DataTexture(data, ATLAS_SIZE, ATLAS_SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.generateMipmaps = true;
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  atlas.magFilter = THREE.LinearFilter;
  atlas.anisotropy = 4;
  atlas.flipY = false;
  atlas.name = 'foliage-atlas';
  for (const name of ['leaf', 'leafRound', 'leafSmall', 'herb', 'bloom', 'grass', 'spray', 'tuft', 'frond', 'spire', 'spireFir', 'spireThin', 'plate', 'pad']) {
    const S = SLOTS[name], cv = canvas(S.w, S.h);
    PAINT[name](cv.getContext('2d'), S.w, S.h, mulberry32(9000 + name.length * 31 + name.charCodeAt(0)));
    canvases[name] = cv;
    blit(name, cv, S.halo);
  }
  repaintFar();
  atlas.needsUpdate = true;
  return atlas;
}

// The far sprites' painter (vegetation.js): run once the near sprites are in, and again by repaintFar().
export function registerFarPainter(fn) {
  farPainters.push(fn);
  if (atlas) { fn(); atlas.needsUpdate = true; }
}
export function repaintFar() {
  if (!atlas) return;
  for (const fn of farPainters) fn();
  atlas.needsUpdate = true;
}

// A far sprite from a crown's cards, rasterised from the near sprites in the atlas. `cards`: back to front,
// each { uv: [a, b, d], p: [a, b, d], shade } with uv the card's corners (s, t) = (0, 0), (1, 0), (0, 1) in atlas
// pixels and p the same corners in the slot (0..1, x right, y up). Each card samples its sprite as the card
// material draws it at a distance: the sprite and its halo cut at `cut` (the far cutoff), so a card is the
// puff it is out there; `shade` multiplies its value. The cards are laid over each other with no halo after.
export function paintFarSprite(name, cards, { cut = 0.12 } = {}) {
  const S = SLOTS[name], w = S.w, h = S.h, D = atlas.image.data, A = ATLAS_SIZE;
  const acc = new Float32Array(w * h * 4); // premultiplied colour, alpha
  const sample = (x, y, o) => { // bilinear, atlas pixels: alpha in [0], colour in [1..3]
    x -= 0.5; y -= 0.5;
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    let a = 0, v = 0, vg = 0, vb = 0;
    for (let q = 0; q < 4; q++) {
      const ii = Math.min(A - 1, Math.max(0, i + (q & 1))), jj = Math.min(A - 1, Math.max(0, j + (q >> 1)));
      const wq = (q & 1 ? fx : 1 - fx) * (q >> 1 ? fy : 1 - fy), k = (jj * A + ii) * 4;
      a += D[k + 3] * wq; v += D[k] * wq; vg += D[k + 1] * wq; vb += D[k + 2] * wq;
    }
    o[0] = a / 255; o[1] = v / 255; o[2] = vg / 255; o[3] = vb / 255;
  };
  const s = [0, 0, 0, 0];
  for (const c of cards) {
    const [ua, ub, ud] = c.uv, toPx = (p) => [INSET + p[0] * (w - 2 * INSET), INSET + (1 - p[1]) * (h - 2 * INSET)]; // as spriteUV reads it
    const pa = toPx(c.p[0]), pb = toPx(c.p[1]), pd = toPx(c.p[2]);
    const ex = pb[0] - pa[0], ey = pb[1] - pa[1], fx = pd[0] - pa[0], fy = pd[1] - pa[1], det = ex * fy - ey * fx;
    if (Math.abs(det) < 0.25) continue; // edge-on: no area
    const x0 = Math.max(0, Math.floor(Math.min(pa[0], pb[0], pd[0], pb[0] + fx))), x1 = Math.min(w - 1, Math.ceil(Math.max(pa[0], pb[0], pd[0], pb[0] + fx)));
    const y0 = Math.max(0, Math.floor(Math.min(pa[1], pb[1], pd[1], pb[1] + fy))), y1 = Math.min(h - 1, Math.ceil(Math.max(pa[1], pb[1], pd[1], pb[1] + fy)));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const rx = x + 0.5 - pa[0], ry = y + 0.5 - pa[1];
      const sg = (rx * fy - ry * fx) / det, tg = (ex * ry - ey * rx) / det;
      if (sg < 0 || sg > 1 || tg < 0 || tg > 1) continue;
      sample(ua[0] + sg * (ub[0] - ua[0]), ua[1] + tg * (ud[1] - ua[1]), s);
      const al = smooth(cut - 0.035, cut + 0.035, s[0]);
      if (al <= 0) continue;
      const k = (y * w + x) * 4;
      for (let q = 0; q < 3; q++) acc[k + q] = s[q + 1] * c.shade * al + acc[k + q] * (1 - al);
      acc[k + 3] = al + acc[k + 3] * (1 - al);
    }
  }
  // into the slot: straight alpha, the mean value carried into the clear texels (no dark fringe in the mips)
  const sum = [0, 0, 0, 0];
  for (let i = 0; i < acc.length; i++) sum[i & 3] += acc[i];
  const mean = [0, 1, 2].map((q) => (sum[3] ? sum[q] / sum[3] : 0.8));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, a = acc[i + 3], o = ((S.y + y) * A + S.x + x) * 4;
    for (let q = 0; q < 3; q++) D[o + q] = Math.round(255 * Math.min(1, mean[q] + ((a > 1e-4 ? acc[i + q] / a : mean[q]) - mean[q]) * Math.min(1, a * 4)));
    D[o + 3] = Math.round(255 * a);
  }
  atlas.needsUpdate = true;
}

// A hand-painted (or any) image into a slot. The image is scaled to the slot.
export function setSprite(name, image, { halo = SLOTS[name].halo } = {}) {
  const S = SLOTS[name];
  if (!S) throw new Error(`textures: no sprite slot '${name}'`);
  foliageAtlas();
  const cv = canvas(S.w, S.h);
  cv.getContext('2d').drawImage(image, 0, 0, S.w, S.h);
  canvases[name] = cv;
  blit(name, cv, halo);
  atlas.needsUpdate = true;
}
export function loadSprite(name, url, opts) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => { setSprite(name, img, opts); resolve(img); };
    img.onerror = reject;
    img.src = url;
  });
}

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

// The canvas into the atlas: straight alpha, the halo added, and colour carried into the transparent
// texels (the mean painted value), so filtering and mipmaps never pull a dark fringe in from the edges.
function blit(name, cv, halo) {
  const S = SLOTS[name], w = S.w, h = S.h, src = cv.getContext('2d').getImageData(0, 0, w, h).data, n = w * h;
  const A = new Float32Array(n);
  let sr = 0, sg = 0, sb = 0, sa = 0;
  for (let i = 0; i < n; i++) {
    const a = src[i * 4 + 3] / 255; A[i] = a;
    sr += src[i * 4] * a; sg += src[i * 4 + 1] * a; sb += src[i * 4 + 2] * a; sa += a;
  }
  const fr = sa ? sr / sa : 200, fg = sa ? sg / sa : 200, fb = sa ? sb / sa : 200;
  const H = halo > 0 ? blur(A, w, h, Math.max(3, Math.round(Math.min(w, h) / 16))) : null;
  const D = atlas.image.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, o = ((S.y + y) * ATLAS_SIZE + S.x + x) * 4, a = A[i];
    D[o] = Math.round(fr + (src[i * 4] - fr) * a);
    D[o + 1] = Math.round(fg + (src[i * 4 + 1] - fg) * a);
    D[o + 2] = Math.round(fb + (src[i * 4 + 2] - fb) * a);
    const hh = H ? halo * smooth(0.06, 0.4, H[i] * (0.65 + 0.7 * vnoise(x * 9 / w, y * 9 / h, 7))) : 0;
    D[o + 3] = Math.round(255 * (a + hh * (1 - a)));
  }
}
// value noise on a unit lattice, 0..1, for the halo's ragged edge
const hash = (i, j, s) => { let n = (i * 374761393 + j * 668265263 + s * 1274126177) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
function vnoise(x, y, s) {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(i, j, s), b = hash(i + 1, j, s), c = hash(i, j + 1, s), d = hash(i + 1, j + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// three box blurs of radius r (about a Gaussian), rows then columns, edges clamped
function blur(src, w, h, r) {
  let a = Float32Array.from(src), b = new Float32Array(src.length);
  const pass = (from, to, len, count, stride, step) => {
    for (let k = 0; k < count; k++) {
      const base = k * stride;
      let acc = 0;
      for (let i = -r; i <= r; i++) acc += from[base + Math.min(len - 1, Math.max(0, i)) * step];
      for (let i = 0; i < len; i++) {
        to[base + i * step] = acc / (2 * r + 1);
        acc += from[base + Math.min(len - 1, i + r + 1) * step] - from[base + Math.max(0, i - r) * step];
      }
    }
  };
  for (let k = 0; k < 3; k++) { pass(a, b, w, h, w, 1); pass(b, a, h, w, 1, w); }
  return a;
}

// ---------- painting -------------------------------------------------------------------
// Grey values in sRGB; the darkest parts (twigs, the leaves at the back) about 0.55, lit tips white. The
// sprite multiplies the crown's colour, so its value range is kept high and narrow: the light model and the
// occlusion bake shape the crown, the sprite only gives the leaves and needles a little relief.

const grey = (v, a = 1) => { const c = Math.round(Math.min(1, Math.max(0, v)) * 255); return `rgba(${c},${c},${c},${a})`; };
const SPREAD = (rng) => rng() + rng() - 1;

// a twig: a tapering polyline through `pts`
function twig(ctx, pts, w0, w1, v) {
  ctx.strokeStyle = grey(v); ctx.lineCap = 'round';
  for (let i = 1; i < pts.length; i++) {
    ctx.lineWidth = w0 + (w1 - w0) * (i / (pts.length - 1));
    ctx.beginPath(); ctx.moveTo(...pts[i - 1]); ctx.lineTo(...pts[i]); ctx.stroke();
  }
}
// points along a gently curving line from (x, y) at angle a, length L, curving by `curl` radians overall
function curve(x, y, a, L, curl, n = 8) {
  const pts = [[x, y]];
  for (let i = 1; i <= n; i++) { const t = i / n, aa = a + curl * t; x += Math.cos(aa) * L / n; y += Math.sin(aa) * L / n; pts.push([x, y]); }
  return pts;
}
const along = (pts, t) => { const f = t * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f)), k = f - i; return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k, Math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0])]; };

// ---- the poster's foliage: few flat tones, dab by dab ----
// A sprite's colour multiplies the tree's own (its sunlit tip colour, vegetation.js), so a tone is painted as its ratio to
// a tip: the deep tones come out teal, the lit dabs the tip itself. TONES: deepest, body, half light, lit.
const lin = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), srgb = (l) => 255 * (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055);
const tonesOf = (tip, list) => list.map((t) => `rgb(${[16, 8, 0].map((k) => Math.round(srgb(Math.min(1, lin((t >> k) & 255) / lin((tip >> k) & 255))))).join(',')})`);
const TONES = {
  spruce: tonesOf(0xa8bf6e, [0x163a3a, 0x27544c, 0x5c8248, 0xa8bf6e]),
  fir: tonesOf(0x9fbc70, [0x1a3f3a, 0x2c5c4c, 0x608648, 0x9fbc70]),
  black: tonesOf(0x8fa868, [0x153636, 0x234b46, 0x4c7044, 0x8fa868]),
  pine: tonesOf(0xaec06a, [0x1f4743, 0x376650, 0x6c8f4c, 0xaec06a]),
  bush: tonesOf(0xa4b85e, [0x1f4238, 0x3f6b3e, 0x779648, 0xa4b85e]),
  low: tonesOf(0xa3a95c, [0x2c4636, 0x50693b, 0x7f9247, 0xa3a95c]),
  fern: tonesOf(0xa9bc62, [0x2c4a3a, 0x4e743e, 0x809a4c, 0xa9bc62]),
  leaf: tonesOf(0xbcc868, [0x4a7c4c, 0x769c4a, 0xa2b856, 0xbcc868]),
};
// a value of the older needle sprites (0.4 dark .. 1 lit) as a tone between them
const toned = (tones, v) => tones[v < 0.52 ? 0 : v < 0.72 ? 1 : v < 0.88 ? 2 : 3];
// one dab of the brush: a short pointed stroke from (x, y) along a
function dab(ctx, x, y, a, L, wd, col) {
  const c = Math.cos(a), s = Math.sin(a), at = (u, v) => [x + u * c - v * s, y + u * s + v * c];
  ctx.fillStyle = col; ctx.beginPath();
  ctx.moveTo(...at(0, 0)); ctx.lineTo(...at(L * 0.3, -wd)); ctx.lineTo(...at(L * 0.75, -wd * 0.7)); ctx.lineTo(...at(L, 0)); ctx.lineTo(...at(L * 0.6, wd)); ctx.lineTo(...at(L * 0.15, wd * 0.7));
  ctx.closePath(); ctx.fill();
}
// A whole conifer from the side: tiers of drooping boughs either side of the stem, each a toothed wedge hanging over the
// one below, dark, its upper edge caught by the light in dabs toward the tip. env(t) -> the half width (0..1) at t up it.
function paintSpire(ctx, w, h, rng, { tones, tiers, env, droop = 0.35, lit = 1 }) {
  const cx = w / 2, half = w * 0.47, y = (t) => h * (0.992 - 0.985 * t);
  // the stem's own mass, so the spire has no hole up its middle
  ctx.fillStyle = tones[0]; ctx.beginPath(); ctx.moveTo(cx, y(1));
  for (let i = 0; i <= 40; i++) { const t = 1 - i / 40; ctx.lineTo(cx + half * env(t) * (0.42 + 0.2 * rng()), y(t)); }
  for (let i = 40; i >= 0; i--) { const t = 1 - i / 40; ctx.lineTo(cx - half * env(t) * (0.42 + 0.2 * rng()), y(t)); }
  ctx.closePath(); ctx.fill();
  const bough = (t, side, L, back) => {
    const y0 = y(t), dr = droop * (1.1 - 0.5 * t) + SPREAD(rng) * 0.08, th = (h / tiers) * (1.0 + 0.9 * rng()) * (0.55 + 0.45 * (1 - t));
    const px = (u) => cx + side * L * u, top = (u) => y0 + L * dr * (u ** 1.3) - L * 0.12 * u * u, low = (u) => top(u) + th * (1 - u) ** 0.6 * (0.9 + 0.5 * u);
    const N = Math.max(5, Math.round(L / (w * 0.028)));
    ctx.fillStyle = tones[back ? 0 : 1]; ctx.beginPath(); ctx.moveTo(cx, y0 - th * 0.2);
    for (let i = 1; i <= N; i++) ctx.lineTo(px(i / N), top(i / N) - (i % 2) * th * 0.1);
    for (let i = N - 1; i >= 0; i--) { const u = i / N; ctx.lineTo(px(u + 0.45 / N), low(u) + th * (0.25 + 0.35 * rng())); ctx.lineTo(px(u), low(u) - th * 0.12); }
    ctx.closePath(); ctx.fill();
    if (back) return;
    for (let i = 0, n = Math.round(N * 1.8); i < n; i++) { // the half light, then the lit dabs on the outer half
      const u = 0.12 + 0.86 * rng(), a = (side > 0 ? 0 : Math.PI) + side * (0.45 + 0.5 * rng());
      dab(ctx, px(u), top(u) + th * (0.1 + 0.45 * rng()), a, w * 0.034, w * 0.0085, tones[2]);
    }
    for (let i = 0, n = Math.round(N * 0.8 * lit); i < n; i++) {
      const u = 0.4 + 0.58 * rng() ** 0.7, a = (side > 0 ? 0 : Math.PI) + side * (0.3 + 0.45 * rng());
      dab(ctx, px(u), top(u) + th * 0.1 * rng(), a, w * 0.036, w * 0.0085, tones[3]);
    }
  };
  for (let i = 0; i < tiers; i++) {
    const at0 = (i + 0.35) / tiers;
    for (const side of rng() < 0.5 ? [1, -1] : [-1, 1]) {
      const t = Math.max(0.004, at0 + SPREAD(rng) * 0.6 / tiers); // each side's boughs at their own heights: no stack of plates
      bough(Math.min(0.985, t + 0.4 / tiers), side, half * env(t) * (0.7 + 0.25 * rng()), true);
      bough(t, side, half * env(t) * (0.7 + 0.3 * rng() ** 0.6 - (rng() < 0.12 ? 0.2 : 0)), false);
    }
  }
  ctx.fillStyle = tones[1]; ctx.beginPath(); ctx.moveTo(cx - w * 0.012, y(0.93)); ctx.lineTo(cx, y(1)); ctx.lineTo(cx + w * 0.012, y(0.93)); ctx.fill();
}
// a flat pointed leaf folded on its midrib: one half its tone, the other the tone below it
function foldLeaf(ctx, x, y, a, L, wd, col, dark) {
  const c = Math.cos(a), s = Math.sin(a), at = (u, v) => [x + u * c - v * s, y + u * s + v * c];
  for (const [sd, f] of [[1, col], [-1, dark]]) {
    ctx.fillStyle = f; ctx.beginPath(); ctx.moveTo(...at(0, 0));
    ctx.quadraticCurveTo(...at(L * 0.12, sd * wd * 1.15), ...at(L * 0.48, sd * wd)); ctx.quadraticCurveTo(...at(L * 0.8, sd * wd * 0.72), ...at(L, 0));
    ctx.lineTo(...at(L * 0.5, -sd * wd * 0.06)); ctx.closePath(); ctx.fill();
  }
}
// a bough of a low bush: leaves in layers over a ragged round, the deep ones behind, the lit ones in front and toward the
// top; loose ones off its edge and gaps between, so a bush of a few cards is leaves, not discs
function paintBough(ctx, w, h, rng, { n, L, wd, tones, R = 0.39 }) {
  const ph = rng() * 6.28, half = (k) => tones[Math.max(0, k - 1)], C = [];
  // the bough's own clumps, seven round one, each lit on its top: no leaf points at the card's middle, no rim is a circle
  for (let i = 0; i < 8; i++) { const a = ph + i * 0.9, d = i ? w * R * (0.5 + 0.28 * rng()) : 0; C.push([w / 2 + Math.cos(a) * d, h / 2 + Math.sin(a) * d, w * (0.13 + 0.07 * rng()), rng()]); }
  for (const c of C) twig(ctx, [[w / 2, h * 0.56], [(w / 2 + c[0]) / 2, (h * 0.56 + c[1]) / 2 + h * 0.02], [c[0], c[1]]], w * 0.008, w * 0.003, 0.34);
  C.sort((p, q) => p[3] - q[3]);
  const per = n / C.length;
  for (const back of [true, false]) C.forEach(([cx, cy, r], j) => {
    for (let i = 0; i < per * (back ? 0.4 : 0.6); i++) {
      const a = rng() * 6.28, d = Math.sqrt(rng()) * r * (back ? 1.1 : 1), x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d * 0.85;
      const v = 0.62 - 0.5 * (y - cy) / r + 0.16 * (j / C.length) + SPREAD(rng) * 0.3, k = back ? (rng() < 0.7 ? 0 : 1) : v < 0.34 ? 1 : v < 0.8 ? 2 : 3;
      const len = w * L * (0.75 + 0.5 * rng()), ang = rng() < 0.75 ? (Math.cos(a) > 0 ? 0 : Math.PI) + SPREAD(rng) * 1.2 : rng() * 6.28; // (held level, to either side)
      const ex = x + Math.cos(ang) * len, ey = y + Math.sin(ang) * len, cut = Math.min(1, (w * 0.485) / Math.max(1, Math.abs(ex - w / 2), Math.abs(ey - h / 2)));
      foldLeaf(ctx, w / 2 + (x - w / 2) * cut, h / 2 + (y - h / 2) * cut, ang, len, w * L * wd * (0.85 + 0.3 * rng()), tones[k], half(k));
    }
  });
}
// a mass of dabs: `n` of them over a shape, from the deep ones at the back to the lit ones in front. at(rng, k) -> [x, y, angle, out 0..1, light 0..1]
function paintMass(ctx, n, L, wd, tones, rng, at) {
  for (let i = 0; i < n; i++) {
    const z = i / n, [x, y, a, light] = at(rng, z), v = z * 0.75 + light * 0.5 + SPREAD(rng) * 0.16;
    dab(ctx, x, y, a, L * (0.75 + 0.5 * rng()), wd * (0.8 + 0.4 * rng()), tones[v < 0.34 ? 0 : v < 0.62 ? 1 : v < 0.86 ? 2 : 3]);
  }
}

const PAINT = {
  spire(ctx, w, h, rng) { paintSpire(ctx, w, h, rng, { tones: TONES.spruce, tiers: 34, env: (t) => Math.min(1, 0.78 + 1.6 * t) * (1 - t) ** 0.88 + 0.015 }); },
  spireFir(ctx, w, h, rng) { paintSpire(ctx, w, h, rng, { tones: TONES.fir, tiers: 25, env: (t) => Math.min(1, 0.85 + t) * (1 - t) ** 0.95 + 0.015, droop: 0.16, lit: 1.2 }); },
  spireThin(ctx, w, h, rng) { paintSpire(ctx, w, h, rng, { tones: TONES.black, tiers: 34, env: (t) => (0.62 + 0.38 * Math.sin(t * 9) * (1 - t) + (t > 0.8 && t < 0.93 ? 0.2 : 0)) * Math.min(1, (1 - t) * 3.2) ** 0.8 + 0.02, droop: 0.6, lit: 0.7 }); },
  // a pine's clump from the side: a low cloud of needles, flat underneath, its top caught by the light, ragged ends
  plate(ctx, w, h, rng) {
    const base = h * 0.66, lobes = [[0.2, 0.5], [0.38, 0.82], [0.56, 1], [0.74, 0.74], [0.87, 0.42]].map(([x, k]) => [w * (x + SPREAD(rng) * 0.03), k]);
    const top = (x) => { let m = 0; for (const [lx, k] of lobes) m = Math.max(m, k * Math.sqrt(Math.max(0, 1 - ((x - lx) / (w * 0.15)) ** 2))); return base - m * h * 0.5; };
    twig(ctx, [[w * 0.12, base + h * 0.05], [w * 0.5, base + h * 0.02], [w * 0.88, base - h * 0.02]], w * 0.012, w * 0.006, 0.3);
    paintMass(ctx, 620, w * 0.052, w * 0.0062, TONES.pine, rng, (r) => {
      const x = w * (0.09 + 0.82 * r()), t = top(x), u = r(), yy = t + (base - t) * u + h * 0.05 * r();
      return [x, yy, -Math.PI / 2 + (x / w - 0.5) * 1.9 + SPREAD(r) * 0.9, 0.85 - u * 1.25];
    });
  },
  pad(ctx, w, h, rng) {
    twig(ctx, [[w * 0.5, h * 0.5], [w * 0.8, h * 0.55]], w * 0.02, w * 0.01, 0.3);
    paintMass(ctx, 380, w * 0.1, w * 0.013, TONES.pine, rng, (r) => { const a = r() * 6.28, d = Math.sqrt(r()) * w * 0.38 * (0.8 + 0.2 * Math.sin(a * 5 + 1)); return [w / 2 + Math.cos(a) * d, h / 2 + Math.sin(a) * d, a + SPREAD(r) * 0.6, 0.1]; });
  },
  // birch, aspen, ash: a round ragged mass of leaf dabs, loose ones off its edge
  leaf(ctx, w, h, rng) {
    paintMass(ctx, 560, w * 0.062, w * 0.017, TONES.leaf, rng, (r) => {
      const a = r() * 6.28, d = r() ** 0.55 * w * 0.41 * (0.84 + 0.12 * Math.sin(a * 5 + 2) + 0.06 * Math.sin(a * 11));
      return [w / 2 + Math.cos(a) * d, h / 2 + Math.sin(a) * d, a + SPREAD(r) * 1.4, 0.12 + 0.2 * r()];
    });
  },
  leafRound(ctx, w, h, rng) { paintBough(ctx, w, h, rng, { n: 250, L: 0.125, wd: 0.27, tones: TONES.bush }); },
  leafSmall(ctx, w, h, rng) { paintBough(ctx, w, h, rng, { n: 400, L: 0.09, wd: 0.24, tones: TONES.low }); },
  // low plants of the woods' floor: a few stalks from one root, each with a level whorl of leaves seen from a little above
  herb(ctx, w, h, rng) {
    const st = [];
    for (let i = 0; i < 6; i++) st.push({ x: w * (0.2 + 0.6 * (i + 0.5) / 6) + SPREAD(rng) * w * 0.05, y: h * (0.22 + 0.42 * rng()), z: rng() });
    st.sort((p, q) => p.y - q.y);
    for (const p of st) twig(ctx, [[w / 2 + (p.x - w / 2) * 0.35, h - 1], [(p.x + w / 2) / 2, (p.y + h) / 2], [p.x, p.y]], w * 0.012, w * 0.007, 0.4);
    for (const p of st) {
      const n = 5 + Math.floor(rng() * 2), a0 = rng() * 6.28, L = w * (0.13 + 0.035 * rng()), leaves = [];
      for (let i = 0; i < n; i++) leaves.push(a0 + (i / n) * 6.28 + SPREAD(rng) * 0.2);
      leaves.sort((p2, q) => Math.sin(p2) - Math.sin(q));
      // (lying nearly level: foreshortened up the card)
      ctx.save(); ctx.translate(p.x, p.y); ctx.scale(1, 0.55);
      for (const a of leaves) { const k = Math.sin(a) < -0.3 ? 1 : rng() < 0.45 ? 3 : 2; foldLeaf(ctx, 0, 0, a, L, L * 0.3, TONES.fern[k], TONES.fern[k - 1]); }
      ctx.restore();
    }
  },
  bloom(ctx, w, h, rng) {
    for (let i = 0; i < 46; i++) { const a = rng() * 6.28, d = Math.sqrt(rng()) * w * 0.34; ctx.fillStyle = grey(i < 16 ? 0.72 : 1); ctx.beginPath(); ctx.arc(w / 2 + Math.cos(a) * d, h / 2 + Math.sin(a) * d, w * 0.065, 0, 6.3); ctx.fill(); }
  },
  // a conifer spray as a spruce or fir branch end hangs: the twig out from the trunk end (left), sagging toward
  // its tip; branchlets off both sides, the lower ones longer and hanging, the upper ones arching over, each with
  // side shoots of its own, so the spray is a layered mass of shoots with gaps between; every shoot a brush of
  // short needles round a darker body, a bottle brush in depth rather than a fern's flat rows. The layers behind,
  // the inside near the twig and the underside are darker; the outer tips light.
  spray(ctx, w, h, rng) {
    const S = w / 512, cy = h * 0.4, top = h * 0.04, bottom = h * 0.96;
    const axis = curve(w * 0.01, cy, -0.08 + SPREAD(rng) * 0.04, w * 0.93, 0.32 + SPREAD(rng) * 0.08, 18);
    // the spray's half-width along the twig: narrow at the trunk, fullest past the middle, tapering to the tip
    const env = (u) => h * 0.44 * Math.min(1, 1.9 * u ** 0.55 * (1 - u) ** 0.45);
    // a shoot from (x, y) at angle a, length L, sagging by curl, shortened until it stays clear of the slot's edge
    const shoot = (x, y, a, L, curl, n) => {
      let pts = null;
      for (let k = 0; k < 5; k++, L *= 0.82) {
        pts = curve(x, y, a, L, curl, n);
        if (pts.every(([px, py]) => py > top && py < bottom && px < w * 0.97)) break;
      }
      return pts;
    };
    // a branchlet and its shoots share a layer (z); `inner` 0 at the twig, 1 at the spray's edge
    const shoots = [{ pts: axis, z: -0.4, body: 8 * S, nl: 0.8, inner: 0 }];
    let side = rng() < 0.5 ? 1 : -1;
    for (let u = 0.05; u < 0.94; u += 0.022 + rng() * 0.018) {
      const [x, y, a] = along(axis, u), down = side > 0; // the canvas's y runs down: +1 is the lower side
      const off = down ? 0.6 + rng() * 0.75 : 0.5 + rng() * 0.45;
      const L = env(u) * (down ? 0.85 + rng() * 0.55 : 0.6 + rng() * 0.4) / Math.sin(off);
      // every branchlet sags: a lower one hangs, an upper one arches over (a turn toward +y either way)
      const pts = shoot(x, y, a + side * off, L, down ? SPREAD(rng) * 0.35 + 0.2 : 0.35 + rng() * 0.5, 8), z = rng() - (down ? 0.15 : 0);
      shoots.push({ pts, z, body: 6 * S, nl: 1, inner: 0.25 });
      // its side shoots, alternating, forward and sagging, shorter toward its tip
      for (let k = 0, n = 2 + Math.floor(rng() * 3); k < n; k++) {
        const t = 0.18 + (k + rng() * 0.6) * (0.7 / n), [x2, y2, a2] = along(pts, t), sd = k % 2 ? 1 : -1;
        shoots.push({ pts: shoot(x2, y2, a2 + sd * (0.55 + rng() * 0.35), L * (0.42 - 0.22 * t) * (0.8 + rng() * 0.4), 0.35, 5), z: z + (rng() - 0.5) * 0.12, body: 4.5 * S, nl: 0.9, inner: 0.5 + 0.5 * t });
      }
      if (rng() < 0.8) side = -side;
    }
    shoots.sort((p, q) => p.z - q.z);
    ctx.lineJoin = 'round';
    for (const t of shoots) {
      // the shoot's value: the layers behind darker, the inside of the spray darker, its outer half lighter
      const v = 0.5 + 0.2 * Math.min(1, Math.max(0, t.z)) + 0.16 * t.inner;
      // the body: the brush's dark middle, a stroke as wide as its needles reach (from a little way out, so
      // its end does not dot the twig it springs from)
      const body = new Path2D(), [bx, by] = along(t.pts, t.inner ? 0.1 : 0);
      body.moveTo(bx, by);
      for (let i = 1; i < t.pts.length; i++) if ((i / (t.pts.length - 1)) > (t.inner ? 0.1 : 0)) body.lineTo(...t.pts[i]);
      ctx.lineCap = 'butt'; ctx.lineWidth = t.body; ctx.strokeStyle = toned(TONES.spruce, v * 0.72); ctx.stroke(body);
      ctx.lineCap = 'round';
      // needles: six round every step of the shoot, pointing forward and out, short; three bands along it (its
      // inner end darker), the root halves and the tip halves of a band each drawn as one stroke
      let len = 0;
      for (let i = 1; i < t.pts.length; i++) len += Math.hypot(t.pts[i][0] - t.pts[i - 1][0], t.pts[i][1] - t.pts[i - 1][1]);
      const bands = [0, 1, 2].map(() => [new Path2D(), new Path2D()]);
      for (let u = 0.02; u <= 1; u += (1.7 * S) / Math.max(len, 1)) {
        const [x, y, a] = along(t.pts, u), b = bands[Math.min(2, Math.floor(u * 3))];
        const L0 = S * (6 + 4 * rng()) * t.nl * (1 - 0.35 * u);
        for (let k = 0; k < 6; k++) {
          const sd = rng() < 0.5 ? -1 : 1, an = a + sd * (k === 0 ? rng() * 0.3 : 0.35 + rng() * 0.9), L = L0 * (0.7 + rng() * 0.5);
          const ex = x + Math.cos(an) * L, ey = y + Math.sin(an) * L, mx = (x + ex) / 2, my = (y + ey) / 2;
          b[0].moveTo(x, y); b[0].lineTo(mx, my); b[1].moveTo(mx, my); b[1].lineTo(ex, ey);
        }
      }
      ctx.lineWidth = Math.max(1.4, 1.7 * S);
      bands.forEach(([root, tip], i) => {
        const vb = v + 0.07 * i;
        ctx.strokeStyle = toned(TONES.spruce, vb * 0.84); ctx.stroke(root);
        ctx.strokeStyle = toned(TONES.spruce, Math.min(1, vb * 1.2 + 0.05)); ctx.stroke(tip);
      });
    }
  },
  // a pine branch end: a twig out from the branch forking into three to five branchlets, each ending in a
  // brush of long needles fanned forward; the brushes overlap into one clumpy mass
  tuft(ctx, w, h, rng) {
    const cy = h / 2, axis = curve(w * 0.012, cy, SPREAD(rng) * 0.05, w * 0.42, SPREAD(rng) * 0.15, 10);
    const lets = [axis];
    for (let k = 0, n = 4 + Math.floor(rng() * 3); k < n; k++) {
      const [x, y, a] = along(axis, 0.45 + 0.5 * rng()), sd = k % 2 ? 1 : -1;
      lets.push(curve(x, y, a + sd * (0.35 + rng() * 0.5), w * (0.12 + rng() * 0.14), -sd * 0.2, 4));
    }
    for (const t of lets) twig(ctx, t, t === axis ? w * 0.016 : w * 0.009, w * 0.005, 0.44);
    const items = [];
    for (const t of lets) {
      const n = t === axis ? 210 : 160;
      for (let i = 0; i < n; i++) {
        const u = 0.35 + 0.65 * Math.sqrt(rng()), [x, y, a] = along(t, u);
        const ang = a + SPREAD(rng) * (0.35 + 1.2 * u);
        let L = h * (0.22 + rng() * 0.22);
        L = Math.min(L, (cy - h * 0.04 - Math.abs(y - cy)) / Math.max(0.05, Math.abs(Math.sin(ang))), (w * 0.97 - x) / Math.max(0.05, Math.cos(ang)));
        if (L > 2) items.push({ x, y, ang, L, z: rng() });
      }
    }
    items.sort((p, q) => p.z - q.z);
    for (const n of items) {
      const v = 0.72 + 0.28 * n.z;
      const pts = curve(n.x, n.y, n.ang, n.L, SPREAD(rng) * 0.2, 3);
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(1.6, w * 0.0046);
      for (let i = 1; i < pts.length; i++) { ctx.strokeStyle = toned(TONES.pine, v * (0.86 + 0.2 * i / (pts.length - 1))); ctx.beginPath(); ctx.moveTo(...pts[i - 1]); ctx.lineTo(...pts[i]); ctx.stroke(); }
    }
  },
  // a clump of grass blades from one root, curving out, dark at the root and pale at the tips
  grass(ctx, w, h, rng) {
    const blades = [];
    for (let i = 0; i < 24; i++) {
      const lean = SPREAD(rng) * 0.75, L = h * (0.5 + rng() * 0.42) * (1 - 0.3 * Math.abs(lean));
      blades.push({ x: w / 2 + SPREAD(rng) * w * 0.07, lean, L, wd: w * (0.018 + rng() * 0.012), z: rng() });
    }
    blades.sort((p, q) => p.z - q.z);
    for (const b of blades) {
      const pts = curve(b.x, h - 1, -Math.PI / 2 + b.lean * 0.6, b.L, b.lean * 0.7, 8);
      ctx.beginPath();
      const L = pts.length - 1;
      for (let i = 0; i <= L; i++) { const [x, y] = pts[i], hw = b.wd * (1 - i / L) ** 0.8; i ? ctx.lineTo(x - hw, y) : ctx.moveTo(x - hw, y); }
      for (let i = L; i >= 0; i--) { const [x, y] = pts[i], hw = b.wd * (1 - i / L) ** 0.8; ctx.lineTo(x + hw, y); }
      ctx.closePath();
      // (flat: a blade is one of three tones all its length, the poster's)
      ctx.fillStyle = grey(b.z < 0.35 ? 0.42 : b.z < 0.75 ? 0.68 : 0.95); ctx.fill();
    }
  },
  // bracken: a stalk up the middle and paired pinnae, longest low down, each a row of flat pointed leaflets; one side of
  // the frond a tone lighter than the other
  frond(ctx, w, h, rng) {
    const T = TONES.fern, stalk = curve(w / 2, h - 2, -Math.PI / 2, h * 0.95, SPREAD(rng) * 0.25, 20);
    for (let u = 0.2; u < 0.98; u += 0.052) {
      const [x, y, a] = along(stalk, u), L = w * 0.46 * (1 - u) ** 0.7 * (0.85 + rng() * 0.2);
      for (const sd of [-1, 1]) {
        const pin = curve(x, y, a + sd * (1.0 + rng() * 0.2), L, -sd * 0.25, 6), k = (sd > 0 ? 2 : 1) + (rng() < 0.3 ? 1 : 0), n = Math.max(3, Math.round(L / (w * 0.036)));
        ctx.strokeStyle = T[k - 1]; ctx.lineCap = 'round'; ctx.lineWidth = w * 0.012; ctx.beginPath(); pin.forEach((q, i) => (i ? ctx.lineTo(...q) : ctx.moveTo(...q))); ctx.stroke();
        for (let i = 0; i < n; i++) {
          const t = (i + 0.4) / n, [px, py, pa] = along(pin, t), len = Math.max(w * 0.022, L * 0.25 * (1.1 - t * 0.75));
          for (const s2 of [-1, 1]) dab(ctx, px, py, pa + s2 * 1.1, len, len * 0.3, T[s2 * sd > 0 ? k : k - 1]);
        }
      }
    }
    ctx.strokeStyle = T[1]; ctx.lineWidth = w * 0.02; ctx.beginPath(); stalk.forEach((q, i) => (i ? ctx.lineTo(...q) : ctx.moveTo(...q))); ctx.stroke();
  },
};
