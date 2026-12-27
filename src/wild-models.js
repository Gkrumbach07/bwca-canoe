// The small and middling animals as shapes (2026-12-26): the woods' four-legged ones on one frame (beast), the birds on
// fauna-models.js's bird(), and the few with a frame of their own (owl, frog, turtle, bat). Proportions, colours and the
// painted markings follow the Unity game's figures (bwca-next Figures.cs), but every loft shares its vertices, so the
// light runs over them in one piece; colour goes from vertex to vertex, no texture, nothing that can shimmer.
// All face +x with the ground at y = 0; a part that moves (head, leg, wing) has its joint at its own origin.
import { Shape, V3, col, smooth } from './fauna-kit.js';
import { body, bird, done } from './fauna-models.js';

const Z = V3(0, 0, 1), SIDE = V3(0, 0, -1), X = V3(1, 0, 0), Y = V3(0, 1, 0);
const mix = (a, b, k) => a.clone().lerp(b, Math.max(0, Math.min(1, k)));

// --- four legs -------------------------------------------------------------------------------------------------------------
// L the barrel's length, h its middle's height, w and t its half width and half height; neck [x, y] from its root to the
// skull; head the skull's radius, snout its length in radii; ear [length, half width]; leg the hip's height
export function beast({ L, h, w, t, top, side, belly, neck, neckR = 0.55, head, snout = 1.3, ear, round = false, earIn = null, leg, legW, thigh = 1, sock = null, foot = null, nose = 0x1e1917, mask = null, throat = null, tail = null, tailC = null, tailUnder = null, stripe = null, ride = 0, muzzle = null }) {
  const T = col(top), S = col(side), B = col(belly), sk = col(sock ?? side), ft = col(foot ?? sock ?? side), th0 = throat === null ? B : col(throat);
  const coat = (up) => mix(mix(S, T, smooth(0.15, 0.85, up)), B, smooth(-0.3, -0.8, up));
  const b = new Shape();
  body(b, [[-0.52, 0.3, 0.32, 0.12], [-0.47, 0.72, 0.72, 0.06], [-0.36, 0.97, 0.98, 0.02], [-0.2, 0.97, 1, 0], [-0.02, 0.9, 0.95, 0], [0.16, 0.93, 1.02, -0.04], [0.32, 0.92, 1.03, 0], [0.43, 0.72, 0.84, 0.1], [0.51, 0.36, 0.46, 0.2]].map(([x, a, c, y]) => [x * L, h + y * t + ride * t * (x > 0 ? x : 0), a * w, c * t]), 14, (a, p) => {
    const up = Math.sin(a); let c = coat(up);
    if (stripe && up > 0.1) { const z = Math.abs(p.z) / w; c = mix(c, col(stripe), z < 0.16 || (z > 0.52 && z < 0.75) ? 0.9 : 0); if (z >= 0.22 && z <= 0.5) c = mix(c, col(0xe8dcc6), 0.7); }
    return [c];
  });
  if (tail) b.tube(tail.map(([x, y, r]) => [V3(-L * 0.47 + x, h + y, 0), r, r]), Z, 9, (a, p, f) => { let c = mix(T, S, 0.4); if (tailUnder !== null) c = mix(c, col(tailUnder), Math.sin(a) < 0 ? 0.9 : 0); if (tailC !== null) c = mix(c, col(tailC), smooth(0.62, 0.86, f)); return [c]; }, { capStart: true, capEnd: true });
  // the head and neck: pivot at the neck's root
  const H = new Shape(), [nx, ny] = neck, nl = Math.hypot(nx, ny) || 1, r0 = Math.max(w * 0.72, head * neckR * 1.3);
  H.tube([[V3(-0.09 * L, -0.12 * t - 0.03 * L, 0), r0, t * 0.74], [V3(nx * 0.3, ny * 0.24, 0), r0 * 0.86, t * 0.6], [V3(nx * 0.68, ny * 0.64, 0), head * neckR * 1.1, head * neckR * 1.25], [V3(nx, ny, 0), head * 0.78, head * 0.8]], SIDE, 12,
    (a) => [mix(coat(-Math.sin(a) * (ny > nx * 0.6 ? 1 : -1)), th0, smooth(0.35, 0.85, Math.sin(a) * (ny > nx * 0.6 ? 1 : -1)))], { capStart: true });
  const s = snout * head, pale = th0, face = (a, p, f) => { const up = Math.sin(a); let c = mix(coat(up), pale, smooth(0.1, -0.55, up) * smooth(0.1, 0.45, f)); if (mask !== null) c = mix(c, col(mask), smooth(0.35, 0.7, f) * (up > -0.2 ? 0.85 : 0)); return [c]; };
  H.tube([[V3(nx - head * 0.72, ny + head * 0.02, 0), head * 0.42, head * 0.44], [V3(nx - head * 0.4, ny + head * 0.1, 0), head * 0.86, head * 0.84], [V3(nx + head * 0.05, ny + head * 0.1, 0), head * 0.98, head * 0.93], [V3(nx + head * 0.5, ny, 0), head * 0.76, head * 0.72], [V3(nx + head * 0.6 + s * 0.45, ny - head * 0.22, 0), head * 0.46, head * 0.42], [V3(nx + head * 0.6 + s * 0.9, ny - head * 0.36, 0), head * 0.3, head * 0.28]], SIDE, 12, face, { capStart: true, tipEnd: V3(nx + head * 0.66 + s, ny - head * 0.4, 0) });
  H.bead(V3(nx + head * 0.62 + s, ny - head * 0.27, 0), head * 0.15, col(nose), 0.8, 0.8, 1.1);
  if (muzzle !== null) H.bead(V3(nx + head * 0.62 + s * 0.78, ny - head * 0.34, 0), head * 0.56, col(muzzle), 1.25, 0.92, 0.86); // a moose's: blunt, and hung over the lip
  const [el, ew] = ear;
  for (const g of [1, -1]) {
    const base = V3(nx - head * 0.22, ny + head * 0.72, g * head * 0.52), out = round ? 0.35 : 0.32, tip = V3(base.x - el * (round ? 0.05 : 0.14), base.y + el, base.z + g * el * out), ic = col(earIn ?? belly);
    H.tube([[base, ew * 0.55, ew * 0.4], [V3(base.x, base.y + el * 0.45, base.z + g * el * out * 0.45), ew, ew * 0.42], [V3(base.x - el * 0.06, base.y + el * 0.8, base.z + g * el * out * 0.8), ew * (round ? 0.85 : 0.6), ew * 0.32]], Z, 8, (a) => [Math.sin(a) < -0.2 ? mix(S, ic, 0.85) : mix(S, T, 0.6)], { capStart: true, tipEnd: tip });
    H.bead(V3(nx + head * 0.36, ny + head * 0.3, g * head * 0.74), head * 0.14, col(0x120d0b), 1, 1, 0.6);
  }
  // a leg that starts as a shoulder or a haunch: fore and hind, the hind one with its hock
  const limb = (pts, r) => { const l = new Shape(); l.tube(pts.map(([x, y, a, c]) => [V3(x * leg, y * leg, 0), a, c]), SIDE, 9, (a, p) => [mix(mix(S, sk, smooth(-0.35, -0.6, p.y / leg)), ft, smooth(-0.86, -0.95, p.y / leg))], { capStart: true, tipEnd: V3(pts[pts.length - 1][0] * leg + r * 1.5, -leg * 0.985, 0) }); return done(l, { reach: leg * 0.2, ground: -leg }); };
  const R = Math.max(0.03, L * 0.25), q = legW;
  const fore = limb([[0, 0.2 * t / leg, w * 0.26, t * 0.3 * thigh], [-0.01, -0.12, w * 0.36, t * 0.4 * thigh], [-0.05, -0.36, q * 1.35, q * 1.6], [0.0, -0.62, q, q * 1.05], [-0.01, -0.86, q * 0.85, q * 0.85], [0.03, -0.97, q * 1.15, q * 1.3]], q);
  const hind = limb([[0, 0.25 * t / leg, w * 0.3, t * 0.36 * thigh], [0.03, -0.1, w * 0.42, t * 0.56 * thigh], [0.1, -0.34, q * 1.6, q * 2.1], [-0.13, -0.62, q * 1.0, q * 1.15], [-0.08, -0.87, q * 0.85, q * 0.85], [-0.03, -0.97, q * 1.15, q * 1.35]], q);
  return { body: done(b, { reach: R }), head: done(H, { reach: R * 0.5 }), leg: fore, hind, neckAt: [L * 0.41, h + t * 0.12], legs: [[L * 0.31, leg, w * 0.6], [L * 0.31, leg, -w * 0.6], [-L * 0.34, leg, w * 0.62], [-L * 0.34, leg, -w * 0.62]], hip: leg, h };
}

const feather = (o) => { const m = bird(o); m.hip = (o.legs || {}).len || 0; return m; };
const deerLike = { top: 0xa35e2c, side: 0xb8743a, belly: 0xeadfc8, throat: 0xf1e9d8, earIn: 0xe6d2b8, sock: 0xc0935e, foot: 0x2a2320 };
const hareOf = (c) => () => beast({ L: 0.27, h: 0.135, w: 0.082, t: 0.098, neck: [0.045, 0.075], neckR: 0.8, head: 0.046, snout: 0.55, ear: [0.13, 0.024], leg: 0.105, legW: 0.013, thigh: 1.05, tail: [[0.01, 0.0, 0.02], [-0.02, 0.015, 0.03], [-0.04, 0.02, 0.018]], tailC: 0xf4f1e8, ...c });

export const WILD_MODELS = {
  squirrel: () => beast({ L: 0.17, h: 0.068, w: 0.034, t: 0.038, top: 0x8f4622, side: 0xa9592c, belly: 0xf0e6d4, earIn: 0xc88a5c, neck: [0.02, 0.032], neckR: 0.85, head: 0.026, snout: 0.6, ear: [0.022, 0.009], leg: 0.055, legW: 0.007, thigh: 1.05, tail: [[0, 0.01, 0.012], [-0.045, 0.03, 0.026], [-0.066, 0.09, 0.036], [-0.05, 0.145, 0.037], [-0.085, 0.19, 0.018]], tailC: 0xb8693a }),
  chipmunk: () => beast({ L: 0.12, h: 0.046, w: 0.025, t: 0.027, top: 0x9a5a30, side: 0xa8683a, belly: 0xefe5d2, stripe: 0x2b1f18, neck: [0.014, 0.02], neckR: 0.9, head: 0.019, snout: 0.6, ear: [0.012, 0.007], round: true, leg: 0.036, legW: 0.005, tail: [[0, 0.005, 0.007], [-0.04, 0.025, 0.012], [-0.075, 0.055, 0.011], [-0.095, 0.08, 0.005]] }),
  hare: hareOf({ top: 0x6e5238, side: 0x8a6a4a, belly: 0xcdbb9c, earIn: 0xcdb394, foot: 0xe4dac6 }),
  harewhite: hareOf({ top: 0xf2f1ec, side: 0xeceae4, belly: 0xf8f7f3, earIn: 0xdccfc4 }),
  fox: () => beast({ L: 0.56, h: 0.35, w: 0.088, t: 0.105, top: 0xb64f1c, side: 0xc9652a, belly: 0xefe6d6, throat: 0xf4eee2, earIn: 0xe8d8c2, neck: [0.1, 0.12], neckR: 0.8, head: 0.068, snout: 1.35, ear: [0.1, 0.034], leg: 0.32, legW: 0.017, sock: 0x2a201c, foot: 0x1e1815, tail: [[0, 0, 0.026], [-0.1, -0.035, 0.055], [-0.24, -0.09, 0.072], [-0.36, -0.125, 0.06], [-0.44, -0.14, 0.02]], tailC: 0xf4f0e8 }),
  deer: () => beast({ L: 1.16, h: 0.9, w: 0.175, t: 0.215, ...deerLike, neck: [0.26, 0.42], neckR: 0.74, head: 0.085, snout: 1.75, ear: [0.19, 0.05], leg: 0.84, legW: 0.024, thigh: 1.05, tail: [[0.02, 0.08, 0.035], [-0.04, 0.0, 0.055], [-0.07, -0.14, 0.05], [-0.075, -0.22, 0.015]], tailUnder: 0xf6f2e8, ride: 0.12 }),
  wolf: () => beast({ L: 0.86, h: 0.6, w: 0.13, t: 0.165, top: 0x55514c, side: 0x8a837a, belly: 0xcfc7b8, throat: 0xdcd5c6, earIn: 0xb3a797, neck: [0.2, 0.12], neckR: 1.05, head: 0.095, snout: 1.45, ear: [0.1, 0.036], leg: 0.55, legW: 0.026, sock: 0xb0a898, tail: [[0, 0.02, 0.035], [-0.08, -0.08, 0.055], [-0.14, -0.24, 0.06], [-0.17, -0.38, 0.02]], tailC: 0x3a3632 }),
  marten: () => beast({ L: 0.38, h: 0.13, w: 0.046, t: 0.05, top: 0x4a2f1f, side: 0x6d4527, belly: 0x7d5431, throat: 0xe6a75a, earIn: 0xe2cfae, neck: [0.07, 0.055], neckR: 0.95, head: 0.036, snout: 0.85, ear: [0.032, 0.019], round: true, leg: 0.115, legW: 0.013, sock: 0x33211a, tail: [[0, 0, 0.018], [-0.09, 0.0, 0.032], [-0.19, 0.005, 0.034], [-0.27, 0.02, 0.012]], tailC: 0x2c1d16 }),
  mink: () => beast({ L: 0.32, h: 0.075, w: 0.034, t: 0.036, top: 0x432b1e, side: 0x543826, belly: 0x5e412d, throat: 0xe9e2d4, neck: [0.055, 0.025], neckR: 1.05, head: 0.025, snout: 0.8, ear: [0.011, 0.01], round: true, leg: 0.062, legW: 0.009, tail: [[0, 0, 0.012], [-0.08, 0.0, 0.018], [-0.16, 0.012, 0.014], [-0.2, 0.02, 0.005]], tailC: 0x1c120d }),
  otter: () => beast({ L: 0.62, h: 0.13, w: 0.08, t: 0.078, top: 0x35241a, side: 0x4e3626, belly: 0xa58c6e, throat: 0xb9a183, neck: [0.12, 0.03], neckR: 1.02, head: 0.06, snout: 0.62, ear: [0.02, 0.015], round: true, leg: 0.115, legW: 0.022, thigh: 1.0, foot: 0x2a1c14, tail: [[0.03, 0.0, 0.056], [-0.12, -0.02, 0.044], [-0.3, -0.045, 0.028], [-0.46, -0.05, 0.009]] }),
  frog: () => {
    const s = new Shape(), g = col(0x5d8a34), dk = col(0x4c6a2c), y = col(0xdfe0a2);
    body(s, [[-0.045, 0.018, 0.01, 0.008], [-0.035, 0.021, 0.024, 0.016], [-0.01, 0.026, 0.031, 0.022], [0.015, 0.031, 0.028, 0.02], [0.034, 0.032, 0.02, 0.013], [0.044, 0.031, 0.009, 0.006]], 12, (a) => [mix(mix(g, dk, smooth(0.6, 1, Math.sin(a)) * 0.6), y, smooth(-0.15, -0.6, Math.sin(a)))]);
    for (const k of [1, -1]) {
      s.bead(V3(0.022, 0.05, 0.016 * k), 0.008, g).bead(V3(0.0235, 0.0515, 0.0205 * k), 0.0052, col(0x16120c));
      s.tube([[V3(-0.03, 0.02, 0.02 * k), 0.011, 0.012], [V3(-0.004, 0.022, 0.04 * k), 0.01, 0.011], [V3(-0.035, 0.007, 0.046 * k), 0.006, 0.006], [V3(-0.006, 0.004, 0.055 * k), 0.007, 0.003]], Y, 7, () => [dk], { capStart: true, capEnd: true }); // the folded hind leg
      s.tube([[V3(0.022, 0.024, 0.02 * k), 0.007, 0.007], [V3(0.028, 0.004, 0.03 * k), 0.005, 0.004]], X, 6, () => [g], { capStart: true, tipEnd: V3(0.04, 0.002, 0.034 * k) });
    }
    return { body: done(s, { reach: 0.03, ground: 0 }), hip: 0 };
  },
  turtle: () => {
    const s = new Shape(), shell = col(0x2c3829), lite = col(0x46563c), rim = col(0xc8452e), un = col(0xd9a53a), skin = col(0x232b1f), st = col(0xd9c23a);
    s.loft([[0.008, 0.07, un], [0.014, 0.1, rim], [0.026, 0.103, rim], [0.034, 0.096, shell], [0.056, 0.075, lite], [0.072, 0.044, shell]].map(([y, r, c]) => s.ring(V3(0, y, 0), Y, X, 16, r, r * 0.8, (a) => [c === rim && Math.sin(a * 8) > 0.2 ? un : c])), { capStart: true, tipEnd: V3(0, 0.077, 0) });
    s.tube([[V3(0.08, 0.028, 0), 0.015, 0.014], [V3(0.12, 0.05, 0), 0.014, 0.013], [V3(0.145, 0.068, 0), 0.018, 0.016], [V3(0.165, 0.07, 0), 0.012, 0.011]], SIDE, 10, (a) => [Math.abs(Math.cos(a)) > 0.75 ? st : skin], { capStart: true, tipEnd: V3(0.178, 0.067, 0) });
    for (const [x, z] of [[0.062, 0.07], [0.062, -0.07], [-0.062, 0.066], [-0.062, -0.066]]) s.tube([[V3(x * 0.8, 0.022, z * 0.8), 0.016, 0.01], [V3(x * 1.35, 0.007, z * 1.4), 0.013, 0.006]], Y, 7, () => [skin], { capStart: true, capEnd: true });
    return { body: done(s, { reach: 0.05, ground: 0 }), hip: 0 };
  },
  // --- birds ---
  merganser: () => feather({ rows: [[-0.24, 0.03, 0.03, 0.018], [-0.14, 0.015, 0.075, 0.05], [0.0, 0.01, 0.092, 0.068], [0.12, 0.024, 0.074, 0.064], [0.175, 0.08, 0.034, 0.045], [0.195, 0.135, 0.032, 0.034], [0.235, 0.145, 0.034, 0.033], [0.27, 0.138, 0.02, 0.021]], colourAt: (x, up) => (x > 0.172 ? col(0xa9532c) : x > 0.12 ? col(0xf1ede4) : mix(col(0xd9d5ca), col(0x737b83), smooth(-0.55, -0.1, up))), bill: { rows: [[0.262, 0.136, 0.011, 0.012], [0.31, 0.126, 0.006, 0.006]], tip: V3(0.335, 0.119, 0) }, billColour: col(0xc8452e), tail: [[-0.2, 0.03, 0.035, 0.01], [-0.29, 0.035, 0.03, 0.007]], tailColour: col(0x6d747b), wingRows: [[0.05, 0.08, 0.16, 0.018], [0.22, 0.08, 0.14, 0.014], [0.38, 0.03, 0.08, 0.008]], wingOpts: { top: col(0x767d84), under: col(0xe2e0d8), tipTop: col(0x3a3d42), tipFrom: 0.25, tip: V3(-0.05, 0, 0.47) } }),
  mergling: () => feather({ rows: [[-0.075, 0.012, 0.014, 0.01], [-0.045, 0.008, 0.034, 0.026], [0, 0.008, 0.04, 0.033], [0.038, 0.018, 0.03, 0.03], [0.055, 0.048, 0.02, 0.022], [0.075, 0.062, 0.022, 0.022], [0.094, 0.058, 0.013, 0.013]], colourAt: (x, up) => (x > 0.05 ? mix(col(0xefe4cf), col(0x9a5a34), smooth(-0.3, 0.2, up)) : mix(col(0xefe9dc), col(0x5a4a3c), smooth(-0.1, 0.3, up))), bill: { rows: [[0.09, 0.057, 0.006, 0.006], [0.11, 0.053, 0.004, 0.003]], tip: V3(0.12, 0.05, 0) }, billColour: col(0x8a5a48), tail: [[-0.06, 0.014, 0.012, 0.006], [-0.095, 0.022, 0.006, 0.004]], tailColour: col(0x5a4a3c), wingRows: [[0.0, 0.02, 0.03, 0.004], [0.03, 0.01, 0.02, 0.003]], wingOpts: { top: col(0x5a4a3c), under: col(0x8a7a68), tip: V3(0, 0, 0.045) } }),
  woodpecker: () => feather({ legs: { len: 0.045, apart: 0.02, thick: 0.004, colour: 0x4a4a4c, toe: 0.03 }, rows: [[-0.13, 0, 0.024, 0.02], [-0.07, 0.002, 0.045, 0.045], [0.02, 0.006, 0.052, 0.052], [0.09, 0.016, 0.036, 0.038], [0.125, 0.03, 0.028, 0.03], [0.155, 0.036, 0.032, 0.036], [0.185, 0.03, 0.022, 0.024]], colourAt: (x, up) => (x > 0.14 ? (up > 0.25 ? col(0xc92a20) : up > -0.45 ? col(0xf0ece2) : col(0xc92a20)) : x > 0.08 ? (Math.abs(up) < 0.45 ? col(0xf0ece2) : col(0x1c1c20)) : col(0x1e1e22)), bill: { rows: [[0.178, 0.028, 0.011, 0.012], [0.215, 0.022, 0.006, 0.006]], tip: V3(0.24, 0.018, 0) }, billColour: col(0x3a3c40), tail: [[-0.1, 0, 0.024, 0.01], [-0.19, -0.03, 0.03, 0.007], [-0.24, -0.05, 0.012, 0.005]], tailColour: col(0x17171a), wingRows: [[0.02, 0.06, 0.15, 0.014], [0.16, 0.06, 0.16, 0.011], [0.28, 0.03, 0.12, 0.008]], wingOpts: { top: col(0x1c1c20), under: col(0xe8e4da), fingers: 4, fingerLen: 0.08, fingerW: 0.016 } }),
  chickadee: () => feather({ legs: { len: 0.028, apart: 0.008, thick: 0.0018, colour: 0x3a3c42, toe: 0.012 }, rows: [[-0.036, 0, 0.01, 0.009], [-0.016, 0.002, 0.024, 0.024], [0.012, 0.006, 0.026, 0.027], [0.032, 0.018, 0.021, 0.022], [0.046, 0.024, 0.02, 0.021], [0.06, 0.022, 0.011, 0.012]], colourAt: (x, up) => (x > 0.022 ? (up > 0.35 || up < -0.6 ? col(0x1b1b1f) : col(0xf4f1ea)) : mix(col(0xe4cdaa), col(0x7d8288), smooth(-0.1, 0.35, up))), bill: { rows: [[0.057, 0.021, 0.004, 0.004]].concat([[0.064, 0.019, 0.0028, 0.0028]]), tip: V3(0.071, 0.017, 0) }, billColour: col(0x1b1b1f), tail: [[-0.03, 0, 0.01, 0.004], [-0.088, -0.006, 0.013, 0.003]], tailColour: col(0x5d6269), wingRows: [[0.008, 0.022, 0.048, 0.005], [0.05, 0.02, 0.05, 0.004], [0.085, 0.004, 0.03, 0.003]], wingOpts: { top: col(0x666c74), under: col(0xc6c6c2), tip: V3(-0.02, 0, 0.108) } }),
  warbler: () => feather({ legs: { len: 0.026, apart: 0.008, thick: 0.0018, colour: 0x9a7a4a, toe: 0.012 }, rows: [[-0.038, 0, 0.01, 0.009], [-0.016, 0.002, 0.021, 0.022], [0.012, 0.005, 0.023, 0.024], [0.032, 0.016, 0.018, 0.02], [0.046, 0.022, 0.017, 0.018], [0.06, 0.021, 0.01, 0.01]], colourAt: (x, up) => mix(col(0xf2cf35), col(0xa3a32e), smooth(0.2, 0.7, up) * (x < 0.03 ? 1 : 0.35)), bill: { rows: [[0.057, 0.02, 0.0035, 0.0035], [0.065, 0.018, 0.0025, 0.0025]], tip: V3(0.073, 0.016, 0) }, billColour: col(0x3a3630), tail: [[-0.03, 0, 0.009, 0.004], [-0.078, -0.005, 0.011, 0.003]], tailColour: col(0x8a8a2c), wingRows: [[0.008, 0.02, 0.045, 0.005], [0.05, 0.018, 0.046, 0.004], [0.08, 0.004, 0.028, 0.003]], wingOpts: { top: col(0x86872e), under: col(0xeadb7a), tip: V3(-0.02, 0, 0.1) } }),
  swallow: () => feather({ rows: [[-0.05, 0, 0.01, 0.009], [-0.02, 0, 0.021, 0.02], [0.015, 0.002, 0.024, 0.024], [0.042, 0.006, 0.02, 0.021], [0.06, 0.006, 0.013, 0.014]], colourAt: (x, up) => (up > -0.05 ? col(0x27508a) : col(0xf4f2ec)), bill: { rows: [[0.058, 0.005, 0.006, 0.005], [0.064, 0.004, 0.004, 0.003]], tip: V3(0.07, 0.003, 0) }, billColour: col(0x1c1c20), tail: [[-0.04, 0, 0.011, 0.004], [-0.085, 0, 0.02, 0.003]], tailColour: col(0x1e2a3e), wingRows: [[0.01, 0.028, 0.05, 0.005], [0.06, 0.036, 0.046, 0.004], [0.12, 0.012, 0.03, 0.003]], wingOpts: { top: col(0x223a60), under: col(0x8a8e94), tip: V3(-0.055, 0, 0.18) } }),
  bat: () => {
    const m = feather({ rows: [[-0.04, 0, 0.007, 0.006], [-0.02, 0, 0.015, 0.014], [0.015, 0, 0.018, 0.017], [0.035, 0.004, 0.014, 0.014], [0.048, 0.003, 0.008, 0.008]], colourAt: () => col(0x3a2c24), bill: { rows: [[0.045, 0.003, 0.006, 0.006], [0.05, 0.002, 0.004, 0.004]], tip: V3(0.054, 0.001, 0) }, billColour: col(0x241b17), tail: [[-0.03, 0, 0.008, 0.003], [-0.06, 0, 0.014, 0.002]], tailColour: col(0x241b17), wingRows: [[0.008, 0.035, 0.075, 0.004], [0.06, 0.05, 0.085, 0.003], [0.12, 0.03, 0.06, 0.002]], wingOpts: { top: col(0x2a201c), under: col(0x32261f), tip: V3(-0.03, 0, 0.175) } }); return m;
  },
  osprey: () => {
    const br = col(0x46362a), wh = col(0xf4f1e8);
    return feather({ legs: { len: 0.17, apart: 0.04, thick: 0.01, colour: 0xc4ccd0, toe: 0.055, feathered: 0xf0ece2, featherLen: 0.09 }, rows: [[-0.2, 0, 0.04, 0.032], [-0.1, 0.002, 0.075, 0.07], [0.03, 0.006, 0.085, 0.082], [0.13, 0.02, 0.065, 0.066], [0.18, 0.035, 0.046, 0.05], [0.225, 0.042, 0.044, 0.046], [0.265, 0.036, 0.03, 0.032]], colourAt: (x, up) => (x > 0.15 ? (Math.abs(up - 0.12) < 0.3 ? br : wh) : up > 0 ? br : wh), bill: { rows: [[0.255, 0.034, 0.017, 0.02], [0.285, 0.026, 0.01, 0.013]], tip: V3(0.3, 0.004, 0) }, billColour: col(0x26262a), tail: [[-0.16, 0, 0.04, 0.012], [-0.26, 0, 0.075, 0.01], [-0.33, 0, 0.08, 0.008]], tailColour: col(0x9a8a76), wingRows: [[0.04, 0.09, 0.22, 0.024], [0.3, 0.17, 0.21, 0.02], [0.55, 0.1, 0.18, 0.015], [0.68, 0.03, 0.14, 0.012]], wingOpts: { top: col(0x3f3026), under: col(0xd9d2c4), fingers: 4, fingerLen: 0.17, fingerW: 0.022 } });
  },
  owl: () => { // barred owl, sitting up: the body on end, the round head a part of its own that turns to look
    const w = feather({ rows: [[-0.01, 0, 0.01, 0.01], [0.01, 0, 0.01, 0.01]], colourAt: () => col(0x5a4838), bill: { rows: [[0.0, 0, 0.004, 0.004], [0.004, 0, 0.003, 0.003]], tip: V3(0.006, 0, 0) }, billColour: col(0x5a4838), tail: [[0, 0, 0.004, 0.004], [-0.004, 0, 0.004, 0.004]], tailColour: col(0x5a4838), wingRows: [[0.03, 0.12, 0.26, 0.022], [0.24, 0.13, 0.27, 0.018], [0.44, 0.08, 0.22, 0.013]], wingOpts: { top: col(0x5f4b3a), under: col(0xcfc2aa), fingers: 4, fingerLen: 0.12, fingerW: 0.028 } });
    const b = new Shape(), br = col(0x5f4b3a), cr = col(0xe2d6c0), dk = col(0x43342a);
    b.tube([[V3(-0.11, -0.12, 0), 0.03, 0.014], [V3(-0.06, 0.02, 0), 0.075, 0.06], [V3(-0.01, 0.12, 0), 0.105, 0.1], [V3(0.005, 0.22, 0), 0.108, 0.1], [V3(0, 0.3, 0), 0.085, 0.08], [V3(0, 0.35, 0), 0.055, 0.055]], SIDE, 16, (a, p) => { const f = p.x - 0.01, k = smooth(-0.02, 0.05, f); return [mix(br, mix(cr, dk, Math.abs(Math.sin(a * 6)) > 0.8 && p.y < 0.2 ? 0.55 : 0), k)]; }, { capStart: true, capEnd: true });
    for (const k of [1, -1]) b.tube([[V3(0.02, 0.05, 0.035 * k), 0.022, 0.022], [V3(0.03, 0.005, 0.035 * k), 0.014, 0.012]], X, 7, () => [cr], { capStart: true, tipEnd: V3(0.06, -0.004, 0.035 * k) });
    const h = new Shape();
    h.tube([[V3(0, -0.02, 0), 0.07, 0.065], [V3(0.004, 0.03, 0), 0.104, 0.092], [V3(0.004, 0.085, 0), 0.104, 0.09], [V3(0, 0.125, 0), 0.07, 0.062]], SIDE, 18, (a, p) => [mix(br, cr, smooth(0.035, 0.07, p.x))], { capStart: true, tipEnd: V3(0, 0.142, 0) });
    for (const k of [1, -1]) h.bead(V3(0.082, 0.066, 0.036 * k), 0.017, col(0x120d0a), 0.6, 1, 1);
    h.tube([[V3(0.086, 0.05, 0), 0.009, 0.008], [V3(0.102, 0.034, 0), 0.006, 0.006]], SIDE, 6, () => [col(0xd9a53a)], { capStart: true, tipEnd: V3(0.1, 0.018, 0) });
    const st = new Shape(), bk = col(0x4a3b30); st.tube([[V3(-0.26, -0.07, 0), 0.032, 0.032], [V3(-0.05, -0.025, 0), 0.024, 0.024], [V3(0.09, -0.02, 0.01), 0.018, 0.018]], SIDE, 8, () => [bk], { capStart: true, tipEnd: V3(0.12, -0.012, 0.015) }); // the dead stub it sits on
    return { body: done(b, { reach: 0.08 }), head: done(h, { reach: 0.04 }), neckAt: [0, 0.35], wingR: w.wingR, wingL: w.wingL, legs: done(st, { reach: 0.03 }), hip: 0, upright: true };
  },
};

// The moose's calf (fauna.js draws it by its cow, at its own small scale): all leg, a short back and hardly a hump,
// the face not yet drawn out, no bell, and the red-brown coat it wears its first summer.
export const calfModels = () => beast({ L: 1.66, h: 1.56, w: 0.26, t: 0.34, ride: 0.3, top: 0x5f4a3a, side: 0x65503f, belly: 0x4a3a2f, throat: 0x59463a, neck: [0.5, 0.2], neckR: 0.9, head: 0.2, snout: 1.75, ear: [0.3, 0.09], earIn: 0x9c8674, leg: 1.4, legW: 0.055, thigh: 0.95, sock: 0x93806e, foot: 0x241f1c, nose: 0x3a2c25, muzzle: 0x655448, tail: [[0.02, 0.1, 0.05], [-0.06, 0.04, 0.04], [-0.09, -0.06, 0.015]] });
