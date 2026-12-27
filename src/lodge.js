// The look of the outfitters' stores (after the owner's second game's lodge at Loon Narrows): the fieldstone (the chimney,
// the wall behind the stove, the foundation), the light over the door in the gable, the porch's rail and slats and its
// lanterns, the painted boards' lettering and the map on the wall behind the counter. Looks only: where everything
// stands, the floor and what holds the walker are props.js's (ST, IN, porchAndSteps), and nothing here stands further out
// from a wall than the walker's own half width.
// Everything is in the store's frame (a across, y up from the floor, b along it, +b to the lake) and goes into the
// builder it is given, so a store stays the one mesh it was.
import * as THREE from 'three';
import { TILE } from './prop-kit.js';
import { mulberry32 } from './rng.js';
import { CELL_M2 } from './scale.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const C = (hex) => new THREE.Color(hex);
const AX = V(1, 0, 0), AY = V(0, 1, 0), AZ = V(0, 0, 1);
const box = (b, a0, a1, y0, y1, c0, c1, tile, col, opts) => b.box(V((a0 + a1) / 2, (y0 + y1) / 2, (c0 + c1) / 2), AX, AY, AZ, Math.abs(a1 - a0) / 2, Math.abs(y1 - y0) / 2, Math.abs(c1 - c0) / 2, tile, col, opts);

export const SIGN_GREEN = '#2c463b', SIGN_CREAM = '#f0e6cc';
export const STONE = 0x9b958c, MORTAR = 0x77716a, BRASS = 0xc9a24a;
const POSTER = 'Jost, Futura, "Avenir Next", "Century Gothic", "Trebuchet MS", sans-serif';

// A rectangle of fieldstone: from o, w along U and h up W, facing N. The stones are the cells of a jittered brick bond
// (each a flat six-sided face a finger proud of the mortar), so no two are alike and no joint runs through. The joints
// are only a shade under the stone: far off the two run together with nothing to crawl. `low(u)`: the height the ground
// stands to at u, no stone drawn under it. `foot(u)`: the slope the wall stands on (a roof), cut to it.
export function fieldstone(b, o, U, W, N, w, h, rng, { cell = 0.27, row = 0.2, tint = STONE, low = null, foot = () => 0 } = {}) {
  const at = (u, v, n = 0) => o.clone().addScaledVector(U, u).addScaledVector(W, v).addScaledVector(N, n);
  const nr = Math.max(1, Math.round(h / row)), nc = Math.max(1, Math.round(w / cell)), rh = h / nr, hw = w / nc / 2, back = o.clone().addScaledVector(N, -1).addScaledVector(U, w / 2).addScaledVector(W, h / 2);
  b.face([at(0, foot(0)), at(w, foot(w)), at(w, h), at(0, h)], TILE.PLAIN, C(MORTAR), { ref: back });
  // the joints' corners: on each course line a point every half stone, up where two stones of the course over it meet and
  // down where two of the course under it do
  const P = [];
  for (let j = 0; j <= nr; j++) {
    const line = [];
    for (let k = -1; k <= 2 * nc + 1; k++) {
      const edgeV = j === 0 || j === nr, up = (((k % 2) + 2) % 2) === j % 2 ? 1 : -1;
      const u = k * hw + (rng() - 0.5) * hw * 0.7, v = j * rh + (edgeV ? 0 : up * rh * 0.17 + (rng() - 0.5) * rh * 0.3);
      line.push([Math.min(w, Math.max(0, k <= 0 ? 0 : k >= 2 * nc ? w : u)), v]);
    }
    P.push(line);
  }
  const GAP = 0.011;
  for (let j = 0; j < nr; j++) for (let k = -(j % 2); k < 2 * nc; k += 2) {
    const i = k + 1, a = P[j], c = P[j + 1];
    let poly = [a[i], a[i + 1], a[i + 2], c[i + 2], c[i + 1], c[i]].filter(Boolean);
    poly = poly.filter((p, q) => { const r = poly[(q + 1) % poly.length]; return Math.hypot(p[0] - r[0], p[1] - r[1]) > 0.012; });
    if (poly.length < 3 || Math.max(...poly.map((p) => p[1] - foot(p[0]))) < 0.03) continue;
    poly = poly.map(([u, v]) => [u, Math.max(v, foot(u))]);
    const cu = poly.reduce((s, p) => s + p[0], 0) / poly.length, cv = poly.reduce((s, p) => s + p[1], 0) / poly.length;
    if (low && Math.max(...poly.map((p) => p[1])) < low(cu)) continue;
    const small = Math.min(...poly.map((p) => Math.hypot(p[0] - cu, p[1] - cv)));
    if (small < 0.03) continue;
    const t = rng(), col = C(tint).offsetHSL((rng() - 0.5) * 0.03, (rng() - 0.5) * 0.05, (t - 0.5) * 0.09);
    b.face(poly.map(([u, v]) => { const d = Math.hypot(u - cu, v - cv), s = Math.max(0.4, 1 - GAP / d); return at(cu + (u - cu) * s, cv + (v - cv) * s, 0.012); }), TILE.STONE, col, { ref: back, U, shift: [rng(), rng()] });
  }
}
// four sides of a stone stack standing on (a0..a1, c0..c1) from y0 to y1 (skip: '-a', '+a', '-b', '+b')
// (foot(a): the slope it stands on)
export function stack(b, a0, a1, y0, y1, c0, c1, rng, skip = [], foot = () => y0) {
  const w = a1 - a0, d = c1 - c0, h = y1 - y0;
  if (!skip.includes('+b')) fieldstone(b, V(a0, y0, c1), AX, AY, AZ, w, h, rng, { foot: (u) => foot(a0 + u) - y0 });
  if (!skip.includes('-b')) fieldstone(b, V(a1, y0, c0), AX.clone().negate(), AY, AZ.clone().negate(), w, h, rng, { foot: (u) => foot(a1 - u) - y0 });
  if (!skip.includes('+a')) fieldstone(b, V(a1, foot(a1), c1), AZ.clone().negate(), AY, AX, d, y1 - foot(a1), rng);
  if (!skip.includes('-a')) fieldstone(b, V(a0, foot(a0), c0), AZ, AY, AX.clone().negate(), d, y1 - foot(a0), rng);
}

// The chimney over the stove: a breast of fieldstone a hand deep up the outside of the wall (the walker's own half width
// keeps him off it), a stack through the roof, its cap and a clay pot. g(a, b): the ground.
export const CHIM = { a0: -3.22, a1: -2.24, c0: -3.27, c1: -2.23, over: 0.72 };
export function chimney(b, ST, roofTop, g, rng) {
  const K = CHIM, low = Math.min(g(K.a0, K.c0), g(K.a0, K.c1)) - 0.12, eave = ST.eave - 0.02, top = ST.ridge + K.over;
  stack(b, K.a0, -ST.hW, Math.min(low, -0.3), eave, K.c0 - 0.1, K.c1 + 0.1, rng, ['+a']);
  stack(b, K.a0, K.a1, roofTop(K.a0) - 0.05, top, K.c0, K.c1, rng, [], (a) => roofTop(a) - 0.05); // (its foot in the roof's own thickness, clear of the ceiling)
  const pale = C(STONE).offsetHSL(0, 0, 0.09);
  box(b, K.a0 - 0.07, K.a1 + 0.07, top, top + 0.11, K.c0 - 0.07, K.c1 + 0.07, TILE.STONE, pale, { grain: 'x' });
  const a = (K.a0 + K.a1) / 2, c = (K.c0 + K.c1) / 2, clay = C(0xa8593c);
  for (const s of [-0.24, 0.24]) {
    b.cyl(V(a, top + 0.11, c + s), V(a, top + 0.44, c + s), 0.13, 0.112, 12, TILE.PLAIN, clay, {});
    b.cyl(V(a, top + 0.44, c + s), V(a, top + 0.5, c + s), 0.14, 0.14, 12, TILE.PLAIN, clay.clone().offsetHSL(0, 0, 0.03), { cap1: true, cap0: true, capTile: TILE.PLAIN, capCol: C(0x3a2a24) });
  }
}

// The window up in the gable over the name: a sash of four panes on the wall (the loft is not a place: it is shut).
export const LOFT = { hw: 0.44, y0: 3.58, y1: 4.1 };
export function loftWindow(b, front, roleTrim, roleFix, trim) {
  const { hw, y0, y1 } = LOFT, z = front, T = (a0, a1, p0, p1, d, grain = 'y') => box(b, a0, a1, p0, p1, z, z + d, TILE.PAINT, trim, { grain });
  b.role = roleFix;
  b.face([V(-hw, y1, z + 0.012), V(hw, y1, z + 0.012), V(hw, y0, z + 0.012), V(-hw, y0, z + 0.012)], TILE.GLASS, C(0xffffff), { ref: V(0, 3, 0), uvs: [[0.02, 0.02], [0.98, 0.02], [0.98, 0.98], [0.02, 0.98]] });
  b.role = roleTrim;
  T(-hw - 0.1, -hw, y0 - 0.02, y1, 0.04); T(hw, hw + 0.1, y0 - 0.02, y1, 0.04);
  T(-hw - 0.14, hw + 0.14, y1, y1 + 0.1, 0.055, 'x'); T(-hw - 0.15, hw + 0.15, y0 - 0.08, y0, 0.08, 'x');
  T(-0.016, 0.016, y0, y1, 0.028); T(-hw, hw, (y0 + y1) / 2 - 0.013, (y0 + y1) / 2 + 0.013, 0.028, 'x');
  b.role = roleFix;
}

// A run of rail between two points (its top `h` over y, a bar near the deck, thin balusters between)
export function railing(b, p, q, y0, y1, col, { h = 0.92, foot = 0.12, step = 0.17 } = {}) {
  const A = V(p[0], y0, p[1]), B = V(q[0], y1, q[1]), d = B.clone().sub(A), L = d.length(); if (L < 0.15) return;
  const along = d.clone().normalize(), side = along.clone().cross(AY).normalize(), up = side.clone().cross(along).normalize(), mid = A.clone().add(B).multiplyScalar(0.5);
  b.box(mid.clone().setY(mid.y + h - 0.025), along, up, side, L / 2, 0.025, 0.05, TILE.PAINT, col, { grain: 'x' });
  b.box(mid.clone().setY(mid.y + foot), along, up, side, L / 2, 0.028, 0.022, TILE.PAINT, col, { grain: 'x' });
  const flat = V(along.x, 0, along.z).normalize(), n = Math.round(L / step);
  for (let k = 1; k < n; k++) { const m = A.clone().addScaledVector(d, k / n); b.box(m.setY(m.y + (h + foot) / 2), flat, AY, side, 0.016, (h - foot) / 2 - 0.02, 0.016, TILE.PAINT, col, { grain: 'y' }); }
}

// The dark under a porch behind upright slats, along the line pts and down into the ground
export function slats(b, pts, y0, g, col, inside) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [a0, c0] = pts[i], [a1, c1] = pts[i + 1], L = Math.hypot(a1 - a0, c1 - c0), dir = V(a1 - a0, 0, c1 - c0).normalize(), out = V(dir.z, 0, -dir.x);
    if (out.dot(V((a0 + a1) / 2, 0, (c0 + c1) / 2).sub(inside)) < 0) out.negate();
    const at = (t) => V(a0 + (a1 - a0) * t, 0, c0 + (c1 - c0) * t), k = Math.max(1, Math.ceil(L / 1.0));
    for (let j = 0; j < k; j++) {
      const p = at(j / k), q = at((j + 1) / k), gp = Math.min(y0, g(p.x, p.z) - 0.08), gq = Math.min(y0, g(q.x, q.z) - 0.08);
      if (gp >= y0 && gq >= y0) continue;
      const s = -0.09; // the dark stands back behind them
      b.face([V(p.x + out.x * s, gp, p.z + out.z * s), V(q.x + out.x * s, gq, q.z + out.z * s), V(q.x + out.x * s, y0, q.z + out.z * s), V(p.x + out.x * s, y0, p.z + out.z * s)], TILE.PLAIN, C(0x2f3132), { ref: inside });
    }
    const n = Math.max(1, Math.round(L / 0.2));
    for (let j = 0; j < n; j++) {
      const m = at((j + 0.5) / n), gy = g(m.x, m.z) - 0.08;
      if (y0 - gy < 0.05) continue;
      b.box(V(m.x, (gy + y0) / 2, m.z), dir, AY, out, 0.052, (y0 - gy) / 2, 0.014, TILE.PAINT, col, { grain: 'y' });
    }
  }
}

// The lanterns by the door: an iron arm and roof, the pane between them (its light is the store's glow: glowParts)
export const LANTERNS = [-1.2, 0.64], LANTERN = { y: 1.82, out: 0.13 };
export function lanterns(b, front) {
  const iron = C(0x35363a);
  for (const a of LANTERNS) {
    const c = front + LANTERN.out, y = LANTERN.y;
    box(b, a - 0.035, a + 0.035, y + 0.02, y + 0.2, front, front + 0.012, TILE.PLAIN, iron, { grain: 'y' });
    box(b, a - 0.01, a + 0.01, y + 0.17, y + 0.19, front, c, TILE.PLAIN, iron, { grain: 'z' });
    b.cyl(V(a, y - 0.02, c), V(a, y + 0.005, c), 0.058, 0.058, 8, TILE.PLAIN, iron, { cap0: true, cap1: true, capTile: TILE.PLAIN });
    b.cyl(V(a, y + 0.005, c), V(a, y + 0.115, c), 0.036, 0.042, 8, TILE.PLAIN, C(0xf0d9a0), {});
    b.cyl(V(a, y + 0.115, c), V(a, y + 0.175, c), 0.07, 0.014, 8, TILE.PLAIN, iron, { cap0: true, capTile: TILE.PLAIN });
  }
}

// What burns after dark, in one small mesh shown when the panes' daylight goes (main.js, with L.glass): the lanterns'
// flames, the window up in the gable, the bulb over the aisle. Quads as flat arrays, wound outward.
export function glowGeometry(front, lamp) {
  const p = [], n = [], u = [];
  const quad = (a, c, d, e) => { const N = c.clone().sub(a).cross(e.clone().sub(a)).normalize(); for (const q of [a, c, d, a, d, e]) { p.push(q.x, q.y, q.z); n.push(N.x, N.y, N.z); u.push(0.5, 0.5); } };
  const drum = (a, y0, y1, c, r0, r1, sides) => { for (let i = 0; i < sides; i++) { const t0 = (i / sides) * 6.28319, t1 = ((i + 1) / sides) * 6.28319, q = (t, y, r) => V(a + Math.sin(t) * r, y, c + Math.cos(t) * r); quad(q(t0, y0, r0), q(t1, y0, r0), q(t1, y1, r1), q(t0, y1, r1)); } };
  for (const a of LANTERNS) drum(a, LANTERN.y + 0.006, LANTERN.y + 0.114, front + LANTERN.out, 0.046, 0.052, 8);
  const { hw, y0, y1 } = LOFT, ym = (y0 + y1) / 2, z = front + 0.024;
  for (const [a0, a1] of [[-hw, -0.016], [0.016, hw]]) for (const [q0, q1] of [[y0, ym - 0.013], [ym + 0.013, y1]]) quad(V(a0, q0, z), V(a1, q0, z), V(a1, q1, z), V(a0, q1, z));
  drum(lamp.a, lamp.y + 0.024, lamp.y + 0.076, lamp.b, 0.036, 0.032, 8);
  return { position: p, normal: n, uv: u };
}

// --- the painted boards ------------------------------------------------------------------------------------------
// Drawn at once with what face the page has, and again when the poster face is in (index.html's web font).
export function whenLettered(draw) {
  draw();
  if (typeof document !== 'undefined' && document.fonts && document.fonts.load) document.fonts.load(`700 40px Jost`).then((f) => { if (f && f.length) draw(); }).catch(() => {});
}
function board(x, x0, y0, w, h, line) {
  x.fillStyle = SIGN_GREEN; x.fillRect(x0, y0, w, h);
  x.strokeStyle = SIGN_CREAM; x.lineWidth = line; x.strokeRect(x0 + line / 2, y0 + line / 2, w - line, h - line);
}
// words centred at (cx, cy), capitals `high` px tall, letters `em` of that apart, drawn smaller when over `max` wide
function words(x, text, cx, cy, high, em, max) {
  x.fillStyle = SIGN_CREAM; x.textAlign = 'left'; x.textBaseline = 'alphabetic';
  let px = high / 0.7, wide = 0, gap = 0;
  for (let i = 0; i < 2; i++) { x.font = `700 ${px}px ${POSTER}`; gap = em * px * 0.7; wide = [...text].reduce((s, ch) => s + x.measureText(ch).width + gap, -gap); if (wide > max) px *= max / wide; else break; }
  x.font = `700 ${px}px ${POSTER}`; gap = em * px * 0.7; wide = [...text].reduce((s, ch) => s + x.measureText(ch).width + gap, -gap);
  let at = cx - wide / 2; for (const ch of text) { x.fillText(ch, at, cy + px * 0.35); at += x.measureText(ch).width + gap; }
}
const TRADES = /^(.*\S)\s+(Outfitters|Outfitting|Canoe Co\.|Canoe Livery|Canoe Post|Canoe Base|Trading Post|Landing Post|Portage Co\.|Outfitting Co\.)$/;
// the name over the door: the place large, what it does small under it
export function drawName(cv, name) {
  const x = cv.getContext('2d'), W = cv.width, H = cv.height, m = TRADES.exec(name);
  board(x, 0, 0, W, H, H * 0.045);
  if (m) { words(x, m[1].toUpperCase(), W / 2, H * 0.37, H * 0.3, 0.1, W * 0.88); words(x, m[2].toUpperCase(), W / 2, H * 0.755, H * 0.155, 0.36, W * 0.8); } else words(x, name.toUpperCase(), W / 2, H * 0.5, H * 0.32, 0.1, W * 0.88);
}
// the boards inside, one over the other on one sheet: signs = [{ text, w, h }]; returns each one's [v0, v1] from the foot
export const INNER = { w: 512, row: 100, h: 1024, map: [640, 300] }; // (map: the country's own part of the sheet, its top and height)
export function innerRows(signs) {
  const texts = [...new Set(signs.map((s) => s.text))];
  return new Map(texts.map((t, i) => [t, { y: i * INNER.row, s: signs.find((q) => q.text === t) }]));
}
export function drawInner(cv, rows) {
  const x = cv.getContext('2d');
  x.fillStyle = SIGN_GREEN; x.fillRect(0, 0, cv.width, INNER.map[0]); // (between the boards too: the empty sheet's black came into their edges from afar)
  for (const [t, r] of rows) { const h = INNER.row - 6, asp = r.s.w / r.s.h, w = Math.min(INNER.w, h * asp); r.uv = [0, w / INNER.w, 1 - (r.y + h) / INNER.h, 1 - r.y / INNER.h]; board(x, 0, r.y, w, h, 5); words(x, t, w / 2, r.y + h / 2, h * 0.42, 0.12, w * 0.86); }
}
// the country on the wall behind the counter: every lake of the world's own list where it lies, drawn as long as it is
// wide by its water and lying the way the ice left them
export function drawCountry(x, x0, y0, w, h, world) {
  x.save(); x.beginPath(); x.rect(x0, y0, w, h); x.clip();
  x.fillStyle = '#e6dcb4'; x.fillRect(x0, y0, w, h);
  const r = mulberry32(711), all = (world && world.lakes ? world.lakes : []).filter((l) => l && Number.isFinite(l.cx) && l.cells > 30 && l.cells < 4e5);
  if (all.length) {
    const xs = all.map((l) => l.cx).sort((p, q) => p - q), zs = all.map((l) => l.cz).sort((p, q) => p - q), at = (s, t) => s[Math.floor((s.length - 1) * t)];
    const ax = at(xs, 0.03), bx = at(xs, 0.97), az = at(zs, 0.03), bz = at(zs, 0.97), k = Math.max(w / (bx - ax), h / (bz - az));
    x.fillStyle = '#6fa3b4';
    for (const l of all) {
      const A = l.cells * CELL_M2 * k * k, len = Math.sqrt(A / Math.PI * (l.river ? 9 : 3)), wide = A / Math.PI / Math.max(0.2, len); if (len < 0.8) continue;
      const cx = x0 + w / 2 + (l.cx - (ax + bx) / 2) * k, cy = y0 + h / 2 + (l.cz - (az + bz) / 2) * k, t = -0.38 + (r() - 0.5) * 0.7, n = len > 6 ? 5 : 1;
      for (let i = 0; i < n; i++) { const f = n > 1 ? (i / (n - 1) - 0.5) * 1.5 : 0, q = (r() - 0.5) * wide * 1.4; x.beginPath(); x.ellipse(cx + Math.cos(t) * len * f - Math.sin(t) * q, cy + Math.sin(t) * len * f + Math.cos(t) * q, Math.max(0.6, n > 1 ? len * (0.3 + r() * 0.2) : len), Math.max(0.5, wide * (n > 1 ? 0.6 + r() * 0.5 : 1)), t + (r() - 0.5) * 0.5, 0, 7); x.fill(); }
    }
  }
  x.restore();
}
