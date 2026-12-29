// The small and middling animals of the woods, the shore and the camp (2026-12-26, the owner: "just add more wildlife.
// like smaller critters, medium sized aniamals, more birds. its just sorta dead"), and what a throw does to an animal, any
// animal, the old ones too ("if u kill something that is not in season and you bring it back or someone else sees you then
// you get a fine. but dont limit the sandbox").
//
// Who is where is worked out from the ground and the hour alone (a cell's own dice, turned every three hours), so in
// co-op every screen has the same hare by the same log. One player's game says where each walker and swimmer really is
// (the lowest id that has it, every two seconds; the others ease over), a fright is told at once and so is a kill. All of
// them share one sense: how near, how fast you move, and what lands beside them. Otters, birds, owls, bats: wild.js.
import * as THREE from 'three';
import { Parts, Shape, V3, col, frameMatrix, partMatrix, headingOf, turnToward, easeHeading, smooth } from './fauna-kit.js';
import { bird, body, done, MOOSE, mooseModels, loonModels, beaverModels, BEAVER_TAIL, gullModels, eagleModels, ravenModels, fishModel } from './fauna-models.js';
import { itemDef, defineItem } from './items.js';
import { hold } from './hold.js';
import { segDist } from './throw.js';
import { WILD_MODELS } from './wild-models.js';
import { MINDS, AIR, inTheAir, idOf, clock, Fireflies, wolves } from './wild.js';

const CELL = 34, NEAR = 85, FAR = 170, MAX = 48, SLOT = 3; // m, m, m, animals, hours (near: how far off a kind is kept)
const PARTS = ['body', 'head', 'leg', 'hind', 'legs', 'wingR', 'wingL', 'fish'];
const _m = new THREE.Matrix4(), _p = new THREE.Matrix4();
const hash = (a, b, c = 0, d = 0) => { let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c, 1274126177) ^ Math.imul(d, 2246822519); h = Math.imul(h ^ (h >>> 13), 1103515245); h ^= h >>> 15; h = Math.imul(h, 2654435761); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const between = (d, a, b) => (a <= b ? d >= a && d <= b : d >= a || d <= b);

// --- who they are ---------------------------------------------------------------------------------------------------------
// at: wood | shore | water | camp; doy: when they are about; hrs: weight by dawn+dusk, day, night; see: m at a walk;
// hp: the energy (J) that kills; open: the season [from, to] (days of the year), true always, null never; fine: dollars
export const KINDS = {
  squirrel: { name: 'red squirrel', at: 'wood', w: 5, doy: [1, 366], hrs: [1, 1, 0], see: 8, hp: 9, kg: 0.25, r: 0.13, v: 4.5, tree: true, open: true, meat: 1, hop: 0.07 },
  chipmunk: { name: 'chipmunk', at: 'camp', w: 5, doy: [95, 305], hrs: [1, 1, 0], see: 5, hp: 6, kg: 0.1, r: 0.1, v: 3.6, open: true, meat: 1, hop: 0.04 },
  jay: { name: 'Canada jay', at: 'camp', w: 5, doy: [1, 366], hrs: [1, 1, 0], see: 3.5, hp: 6, kg: 0.07, r: 0.15, v: 7, fly: true, open: null, fine: 40, meat: 1, hop: 0.05 },
  hare: { name: 'snowshoe hare', at: 'wood', w: 4, doy: [1, 366], hrs: [1.4, 0.4, 0.9], see: 9, hp: 22, kg: 1.4, r: 0.2, v: 8, open: [262, 59], fine: 40, meat: 2, hop: 0.16 },
  grouse: { name: 'ruffed grouse', at: 'wood', w: 4, doy: [1, 366], hrs: [1.2, 0.8, 0], see: 4.5, hp: 16, kg: 0.6, r: 0.2, v: 10, fly: true, open: [262, 3], fine: 40, meat: 2 },
  deer: { cap: 3, near: 140, name: 'white-tailed deer', at: 'wood', w: 2.2, doy: [1, 366], hrs: [1.6, 0.25, 0.7], see: 24, hp: 190, kg: 60, r: 0.55, v: 9, open: [262, 365], fine: 120, meat: 6, hop: 0.35, big: true },
  fox: { name: 'red fox', at: 'wood', w: 0.9, doy: [1, 366], hrs: [1.5, 0.3, 1], see: 17, hp: 60, kg: 4.5, r: 0.25, v: 8, open: [290, 75], fine: 60, meat: 2, hop: 0.05 },
  heron: { cap: 3, near: 165, name: 'great blue heron', at: 'shore', w: 1.6, doy: [98, 295], hrs: [1.3, 0.8, 0.1], see: 18, hp: 30, kg: 2.4, r: 0.3, v: 8, fly: true, open: null, fine: 100, meat: 2, still: true },
  turtle: { name: 'painted turtle', at: 'log', w: 2.2, doy: [130, 262], hrs: [0.2, 1.3, 0], see: 7, hp: 45, kg: 0.5, r: 0.13, v: 0.7, plop: true, open: null, fine: 40, meat: 1, still: true },
  duck: { cap: 6, near: 165, name: 'mallard', at: 'water', w: 3, doy: [98, 310], hrs: [1.2, 0.9, 0.3], see: 16, hp: 18, kg: 1.1, r: 0.22, v: 11, fly: true, swim: true, open: [269, 328], fine: 60, meat: 2 },
  otter: { cap: 5, name: 'river otter', at: 'shore', w: 1.5, doy: [95, 325], hrs: [1.4, 0.9, 0.4], see: 13, hp: 70, kg: 8, r: 0.3, v: 5, near: 150, max: 6, float: 0.145, many: [1, 3], open: null, fine: 150, meat: 3 },
  mink: { name: 'mink', at: 'shore', w: 1, doy: [1, 366], hrs: [1.3, 0.6, 1], see: 9, hp: 20, kg: 0.9, r: 0.14, v: 5, float: 0.075, open: [325, 75], fine: 40, meat: 1, hop: 0.06 },
  marten: { name: 'pine marten', at: 'wood', w: 0.9, doy: [1, 366], hrs: [1.3, 0.5, 1], see: 11, hp: 22, kg: 0.9, r: 0.17, v: 6, tree: true, open: [325, 350], fine: 60, meat: 1, hop: 0.09 },
  frog: { cap: 8, name: 'green frog', at: 'shore', w: 3.4, doy: [120, 275], hrs: [1.2, 0.9, 1.4], see: 2.6, hp: 4, kg: 0.05, r: 0.07, v: 2, max: 14, many: [1, 3], still: true, near: 45, open: true, meat: 1 },
  merganser: { cap: 2, name: 'common merganser', at: 'water', w: 2.6, doy: [98, 315], hrs: [1.2, 1, 0], see: 15, hp: 18, kg: 1.2, r: 0.24, v: 11, fly: true, swim: true, near: 170, open: [269, 328], fine: 60, meat: 2 },
  mergling: { cap: 16, name: 'merganser duckling', w: 0, doy: [1, 0], see: 0, hp: 5, kg: 0.15, r: 0.09, v: 3, swim: true, near: 170, max: 20, open: null, fine: 80, meat: 1 },
  woodpecker: { name: 'pileated woodpecker', at: 'wood', w: 2, doy: [1, 366], hrs: [1, 1, 0], see: 9, hp: 10, kg: 0.3, r: 0.18, v: 8, near: 110, tall: true, open: null, fine: 60, meat: 1 },
  chickadee: { cap: 8, name: 'chickadee', at: 'wood', w: 3.4, doy: [1, 366], hrs: [1, 1, 0], see: 2.2, hp: 2, kg: 0.012, r: 0.08, v: 6, near: 45, max: 16, many: [2, 4], tall: true, open: null, fine: 40, meat: 1 },
  warbler: { cap: 5, name: 'yellow warbler', at: 'shore', w: 3, doy: [130, 245], hrs: [1.3, 1, 0], see: 3, hp: 2, kg: 0.01, r: 0.08, v: 6, near: 50, max: 10, many: [1, 2], tall: true, open: null, fine: 40, meat: 1 },
  owl: { name: 'barred owl', at: 'wood', w: 2.2, doy: [1, 366], hrs: [0.5, 0.03, 1.5], see: 7, hp: 16, kg: 0.8, r: 0.24, v: 7, near: 90, tall: true, open: null, fine: 100, meat: 1 },
  wolf: { cap: 1, name: 'gray wolf', at: 'wood', w: 0.14, doy: [1, 366], hrs: [1.2, 0.05, 1.3], see: 48, hp: 260, kg: 38, r: 0.45, v: 9, near: 130, open: null, fine: 500, meat: 5, hop: 0.12, big: true },
  // in the air, by the clock (wild.js AIR says where)
  osprey: { cap: 2, name: 'osprey', w: 0, doy: [1, 0], see: 0, hp: 25, kg: 1.6, r: 0.4, v: 9, near: 330, max: 4, air: true, open: null, fine: 200, meat: 1 },
  swallow: { cap: 12, name: 'tree swallow', w: 0, doy: [1, 0], see: 0, hp: 2, kg: 0.02, r: 0.12, v: 9, near: 125, max: 26, air: true, beat: 5, open: null, fine: 40, meat: 1 },
  bat: { cap: 9, name: 'little brown bat', w: 0, doy: [1, 0], see: 0, hp: 2, kg: 0.01, r: 0.12, v: 7, near: 70, max: 20, air: true, beat: 9, open: null, fine: 60, meat: 1 },
  // the ones that were here before (loons.js, fauna.js, fauna-birds.js): only their body once killed
  loon: { name: 'common loon', hp: 45, kg: 4, r: 0.35, open: null, fine: 200, meat: 2, old: true },
  beaver: { name: 'beaver', hp: 110, kg: 18, r: 0.4, open: [304, 135], fine: 60, meat: 4, big: true, old: true },
  moose: { name: 'moose', hp: 900, kg: 400, r: 1, open: null, fine: 300, meat: 8, big: true, old: true },
  gull: { name: 'herring gull', hp: 18, kg: 1, r: 0.25, open: null, fine: 40, meat: 1, old: true },
  eagle: { name: 'bald eagle', hp: 40, kg: 4.5, r: 0.4, open: null, fine: 400, meat: 1, old: true },
  raven: { name: 'raven', hp: 20, kg: 1.2, r: 0.25, open: null, fine: 40, meat: 1, old: true },
};
export const inSeason = (kind, doy) => { const o = (KINDS[kind] || {}).open; return o === true || (Array.isArray(o) && between(doy, o[0], o[1])); };
const cap = (s) => s[0].toUpperCase() + s.slice(1), an = (s) => `${/^[aeiou]/.test(s) ? 'an' : 'a'} ${s}`;
for (const [k, d] of Object.entries(KINDS)) if (!d.big) defineItem({ id: `game:${k}`, name: cap(d.name), kind: 'gear', w: d.kg > 1 ? 2 : 1, h: 2, kg: d.kg, icon: 'fish', model: 'game', tint: { squirrel: 0x9a5a32, chipmunk: 0x9a6a42, jay: 0x8a9098, hare: 0x8a7458, grouse: 0x7a6248, fox: 0xb8602a, heron: 0x7c8a98, turtle: 0x38402c, duck: 0x6a5c48, loon: 0x22262a, gull: 0xc8ccd0, eagle: 0x3a2c20, raven: 0x15171a, otter: 0x4e3626, mink: 0x2c1c14, marten: 0x6d4527, frog: 0x5d8a34, merganser: 0x8b9299, mergling: 0x5a4a3c, woodpecker: 0x1e1e22, chickadee: 0x7d8288, warbler: 0xf2cf35, owl: 0x5f4b3a, osprey: 0x46362a, swallow: 0x27508a, bat: 0x3a2c24 }[k], identity: 'Fresh game' });
defineItem({ id: 'fillet:game', name: 'Wild meat', short: 'Meat', kind: 'fish', w: 1, h: 2, kg: 0.4, species: 'game', fillet: true, icon: 'fillet', model: 'fillet', tint: 0x8c3a30, eat: { ...itemDef('fillet:walleye').eat }, identity: 'Dressed out · not cooked yet' });
defineItem({ id: 'fried:game', name: 'Roast wild meat', short: 'Roast', kind: 'food', w: 2, h: 1, kg: 0.35, cooked: 'fillet:game', keep: 6, species: 'game', eat: { ...itemDef('fried:walleye').eat }, icon: 'fish', identity: 'Roasted on the grate' });

// --- their shapes (the rest of them in wild-models.js), facing +x, the ground at y = 0 -------------------------------------------
const Z = V3(0, 0, 1), SIDE = V3(0, 0, -1);
const feather = (o) => { const m = bird(o); m.hip = (o.legs || {}).len || 0; return m; };
const MODELS = {
  ...WILD_MODELS,
  jay: () => feather({ legs: { len: 0.05, apart: 0.014, thick: 0.003, colour: 0x1c1c1e, toe: 0.02 }, rows: [[-0.08, 0, 0.018, 0.016], [-0.03, 0.004, 0.036, 0.036], [0.03, 0.012, 0.04, 0.042], [0.07, 0.034, 0.03, 0.031], [0.1, 0.044, 0.028, 0.03], [0.122, 0.042, 0.017, 0.02]], colourAt: (x, up) => col(x > 0.085 ? 0xeceae4 : up > 0.1 ? 0x6e747c : 0xb6b6b2), bill: { rows: [[0.118, 0.04, 0.008, 0.009], [0.13, 0.037, 0.005, 0.006]], tip: V3(0.142, 0.033, 0) }, billColour: col(0x18181a), tail: [[-0.06, 0, 0.018, 0.007], [-0.16, -0.012, 0.024, 0.005]], tailColour: col(0x5a6068), wingRows: [[0.012, 0.045, 0.1, 0.01], [0.1, 0.04, 0.1, 0.008], [0.17, 0.01, 0.06, 0.005]], wingOpts: { top: col(0x5c626a), under: col(0x9a9c9c), tip: V3(-0.04, 0, 0.21) } }),
  grouse: () => feather({ legs: { len: 0.07, apart: 0.025, thick: 0.006, colour: 0x8a7a62, toe: 0.035 }, rows: [[-0.14, 0, 0.035, 0.03], [-0.07, 0.004, 0.075, 0.075], [0.03, 0.02, 0.08, 0.085], [0.1, 0.07, 0.045, 0.055], [0.145, 0.11, 0.034, 0.038], [0.175, 0.112, 0.024, 0.026]], colourAt: (x, up) => col(up > 0 ? (Math.abs(Math.sin(x * 90)) > 0.55 ? 0x5e432b : 0x8a6a48) : 0xb8a482), bill: { rows: [[0.17, 0.108, 0.01, 0.012], [0.186, 0.104, 0.006, 0.008]], tip: V3(0.198, 0.096, 0) }, billColour: col(0x3a3026), tail: [[-0.11, 0.0, 0.035, 0.012], [-0.2, 0.0, 0.07, 0.008], [-0.25, -0.004, 0.075, 0.006]], tailColour: col(0x7a5636), wingRows: [[0.03, 0.08, 0.17, 0.018], [0.16, 0.08, 0.17, 0.014], [0.25, 0.04, 0.12, 0.009]], wingOpts: { top: col(0x74553a), under: col(0xb09a7a), tip: V3(-0.03, 0, 0.3) } }),
  duck: () => feather({ rows: [[-0.2, 0.03, 0.03, 0.02], [-0.12, 0.02, 0.08, 0.06], [0.0, 0.015, 0.1, 0.075], [0.1, 0.03, 0.08, 0.07], [0.15, 0.09, 0.042, 0.055], [0.18, 0.14, 0.038, 0.04], [0.22, 0.142, 0.026, 0.028]], colourAt: (x, up) => col(x > 0.145 ? 0x1f5a40 : x > 0.125 ? 0xeceae4 : x > 0.06 ? 0x5e3524 : up > 0.2 ? 0x8a8478 : 0xb0aca2), bill: { rows: [[0.21, 0.138, 0.02, 0.013], [0.25, 0.128, 0.02, 0.008]], tip: V3(0.275, 0.124, 0) }, billColour: col(0xc9a83a), tail: [[-0.16, 0.03, 0.04, 0.012], [-0.25, 0.05, 0.03, 0.008]], tailColour: col(0xe4e2dc), wingRows: [[0.05, 0.08, 0.16, 0.018], [0.22, 0.08, 0.14, 0.014], [0.36, 0.03, 0.08, 0.008]], wingOpts: { top: col(0x7e766a), under: col(0xd8d6ce), tip: V3(-0.05, 0, 0.45) } }),
  heron: () => {
    const g = 0x6f8499, m = feather({ legs: { len: 0.55, apart: 0.035, thick: 0.009, colour: 0x5a5140, toe: 0.09 }, rows: [[-0.25, -0.03, 0.03, 0.03], [-0.14, 0, 0.08, 0.08], [0.02, 0.05, 0.095, 0.1], [0.14, 0.12, 0.06, 0.075], [0.18, 0.18, 0.03, 0.04]], colourAt: (x, up) => col(up > -0.3 ? g : 0xaab0b4), bill: { rows: [[0.17, 0.17, 0.01, 0.01], [0.175, 0.17, 0.008, 0.008]], tip: V3(0.18, 0.17, 0) }, billColour: col(g), tail: [[-0.2, -0.02, 0.05, 0.015], [-0.34, -0.06, 0.05, 0.01]], tailColour: col(0x5a6876), wingRows: [[0.04, 0.12, 0.32, 0.024], [0.4, 0.14, 0.32, 0.018], [0.75, 0.06, 0.2, 0.012]], wingOpts: { top: col(g), under: col(0x8a949c), tipTop: col(0x364454), tipFrom: 0.5, tip: V3(-0.1, 0, 0.92) } });
    const n = new Shape(), nc = col(0x9a9ea2); // the S of the neck, the white head with its black plume, the dagger bill
    n.tube([[V3(0.15, 0.14, 0), 0.04, 0.05], [V3(0.22, 0.24, 0), 0.026, 0.032], [V3(0.17, 0.36, 0), 0.02, 0.026], [V3(0.19, 0.48, 0), 0.02, 0.024], [V3(0.24, 0.53, 0), 0.028, 0.032]], Z, 7, () => [nc], { capStart: true, capEnd: true });
    n.tube([[V3(0.2, 0.53, 0), 0.02, 0.02], [V3(0.25, 0.535, 0), 0.028, 0.03], [V3(0.31, 0.53, 0), 0.016, 0.018]], SIDE, 7, (th) => [col(Math.sin(th) > 0.35 ? 0x1c1e22 : 0xeeece6)], { tipStart: V3(0.1, 0.51, 0), tipEnd: V3(0.33, 0.525, 0) });
    n.tube([[V3(0.3, 0.53, 0), 0.014, 0.015], [V3(0.36, 0.522, 0), 0.01, 0.01]], SIDE, 7, () => [col(0xe0a030)], { capStart: true, tipEnd: V3(0.47, 0.505, 0) });
    m.head = done(n, { reach: 0.05 }); m.neckAt = [0, 0]; return m;
  },
};
// a dead one, in one piece: its parts put together, lying on its side
export function whole(kind) { // (fieldbook.js draws from it too)
  const list = [], add = (g, m = null) => { const c = g.clone(); if (m) c.applyMatrix4(m); list.push(c); }, T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
  if (KINDS[kind].old) {
    if (kind === 'moose') { const m = mooseModels(); add(m.body); add(m.cow, T(MOOSE.neck[0], MOOSE.neck[1], 0)); MOOSE.legs.forEach((l, i) => add(i > 1 ? m.hind : m.leg, T(...l))); } else if (kind === 'loon') { const m = loonModels(); add(m.body); add(m.head, T(0.27, 0, 0)); } else if (kind === 'beaver') { const m = beaverModels(); add(m.body); add(m.tail, T(...BEAVER_TAIL)); } else add({ gull: gullModels, eagle: eagleModels, raven: ravenModels }[kind]().body);
  } else { const m = MODELS[kind](); add(m.body, m.hip && !m.leg ? T(0, m.hip, 0) : null); if (m.head) add(m.head, m.leg || m.upright ? T(m.neckAt[0], m.neckAt[1], 0) : T(0, m.hip, 0)); if (m.leg) m.legs.forEach((l, i) => add(i > 1 && m.hind ? m.hind : m.leg, T(l[0], l[1], l[2]))); if (m.legs && !m.leg && !m.upright) add(m.legs, T(0, m.hip, 0)); }
  const g = new THREE.BufferGeometry(); let nV = 0, nI = 0; for (const q of list) { nV += q.attributes.position.count; nI += q.index.count; }
  for (const [k, n] of [['position', 3], ['normal', 3], ['color', 3], ['aPat', 4]]) { const A = new Float32Array(nV * n); let o = 0; for (const q of list) { A.set(q.attributes[k].array, o); o += q.attributes[k].array.length; } g.setAttribute(k, new THREE.BufferAttribute(A, n)); }
  const I = new Uint32Array(nI); let o = 0, base = 0; for (const q of list) { for (const i of q.index.array) I[o++] = i + base; base += q.attributes.position.count; } g.setIndex(new THREE.BufferAttribute(I, 1));
  g.computeBoundingBox(); const b = g.boundingBox, thick = Math.max(-b.min.z, b.max.z) * (KINDS[kind].old && kind !== 'moose' ? 0.4 : 0.55);
  g.applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI / 2 * 0.94)); g.translate(0, thick, -(b.min.y + b.max.y) / 2); g.computeBoundingSphere();
  return g;
}

export class Critters {
  constructor(d) {
    Object.assign(this, d); // scene world tiles player fauna loons audio hud day inventory pointer coop people outfitter profile throwing
    this.cells = new Map(); this.list = []; this.gone = new Set(); this.pools = {}; this.deadPools = {}; this.dead = []; this.scanT = 0; this.slot = null; this.n = 1; this.stat = { kills: 0, fines: 0, paid: 0 }; this.lawT = 0; this.air = new Map(); this.moved = new Map(); this.bushes = new Map(); this.tellT = 2; this.flies = new Fireflies(this.scene); this.sky = { wolf: 0, howl: null };
    this.siteCell = new Map(); for (const c of this.world.campsites || []) { const k = `${Math.floor(c.x / 64)},${Math.floor(c.z / 64)}`; let l = this.siteCell.get(k); if (!l) this.siteCell.set(k, l = []); l.push(c); }
    const T = this.throwing;
    T.hitters.push((b, x0, y0, z0, x1, y1, z1, E) => T.hitFriend(b, x0, y0, z0, x1, y1, z1, E) || this.hitPerson(b, x0, y0, z0, x1, y1, z1) || this.hitAnimal(b, x0, y0, z0, x1, y1, z1, E));
    T.landers.push((x, z, kg) => this.noise(x, z, 5 + 4 * Math.min(2, kg)));
    T.onUse = () => this.dressHeld();
    this.pointer.register((ray, near) => this.targets(near));
    const c = this.coop;
    // what is about, for the camera and whatever keeps count (fauna.js subjects)
    const F = this.fauna, was = F.subjects.bind(F); F.subjects = () => { const o = was(); for (const a of this.list) if (!a.hide) o.push({ kind: a.kind, state: a.state, x: a.x, y: (a.y || 0) + a.d.r, z: a.z, label: an(a.d.name), reach: Math.max(12, Math.min(120, a.d.r * 110)) }); return o; };
    if (c) {
      c.on('kill', (m) => { if (!KINDS[m.kind] || ![m.x, m.z].every(Number.isFinite)) return; this.gone.add(m.id); this.list = this.list.filter((q) => q.id !== m.id); if (!this.dead.some((q) => q.id === m.id)) this.addDead({ id: String(m.id), kind: m.kind, x: m.x, z: m.z, heading: +m.h || 0, poached: !!m.p }); });
      c.on('shy', (m) => { if (![m.x, m.z, m.fx, m.fz].every(Number.isFinite)) return; const a = this.list.find((q) => q.id === m.id); if (!a) { this.moved.set(m.id, { x: m.x, z: m.z, fled: true }); return; } a.fix = { x: m.x - a.x, z: m.z - a.z }; this.flee(a, m.fx, m.fz, false); });
      c.on('anim', (m) => { if (!Array.isArray(m.l)) return; const now = clock(), first = m.from < c.id; for (const [id, x, z] of m.l) { if (!Number.isFinite(x) || !Number.isFinite(z)) continue; const a = this.list.find((q) => q.id === id); if (!a) { this.moved.set(id, { x, z }); continue; } if (!first) continue; a.theirs = now; a.fix = { x: x - a.x, z: z - a.z }; } if (this.moved.size > 300) this.moved.clear(); });
      c.on('carc', (m) => { this.dead = this.dead.filter((q) => q.id !== m.id); });
    }
  }
  pool(kind) {
    let P = this.pools[kind]; if (P) return P;
    const m = MODELS[kind](), D = KINDS[kind.replace('white', '')], n = D.max || 8, mats = this.fauna.materials.solid, mk = (g, q, name) => new Parts(this.scene, g, mats, q, { shadow: !D.air, reflect: !!(D.swim || D.air || D.float || kind === 'heron'), name: `${kind} ${name}` });
    P = this.pools[kind] = { m, body: mk(m.body, n, 'body') }; if (m.head) P.head = mk(m.head, n, 'head'); if (m.leg) P.leg = mk(m.leg, m.hind ? n * 2 : n * 4, 'leg'); if (m.hind) P.hind = mk(m.hind, n * 2, 'hind leg'); if (kind === 'otter' || kind === 'osprey') P.fish = mk(fishModel(), n, 'catch'); if (m.legs && !m.leg) P.legs = mk(m.legs, n, 'legs'); if (m.wingR) { P.wingR = mk(m.wingR, n, 'wing'); P.wingL = mk(m.wingL, n, 'wing'); }
    return P;
  }
  sitesNear(x, z, r) { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) for (const c of this.siteCell.get(`${Math.floor(x / 64) + i},${Math.floor(z / 64) + j}`) || []) if (Math.hypot(c.x - x, c.z - z) < r) return true; return false; }

  // --- who is about ---------------------------------------------------------------------------------------------------------
  cellOf(ci, cj, slot, doy, H) {
    const w = this.world, out = [];
    for (let k = 0; k < 3; k++) {
      const x = (ci + hash(ci, cj, k, slot)) * CELL, z = (cj + hash(ci, cj, k + 10, slot)) * CELL;
      if (!w.isReady(x, z)) return null;
      const s = w.shoreAt(x, z), at = s < -140 ? null : s < -4 ? 'water' : s < 3 ? 'shore' : this.sitesNear(x, z, 26) ? 'camp' : 'wood';
      if (!at || hash(ci, cj, k + 20, slot) > (at === 'camp' ? 0.9 : at === 'water' ? (s < -40 ? 0.05 : 0.17) : at === 'shore' ? 0.62 : 0.44)) continue;
      let sum = 0; const L = [];
      for (const [kind, d] of Object.entries(KINDS)) { if (d.old || !(d.at === at || (at === 'camp' && (kind === 'squirrel' || kind === 'chickadee')) || (at === 'shore' && kind === 'chickadee') || (at === 'shore' && d.at === 'log')) || !between(doy, d.doy[0], d.doy[1])) continue; const q = d.w * d.hrs[H]; if (q > 0) { sum += q; L.push([kind, q]); } }
      let r = hash(ci, cj, k + 30, slot) * sum, kind = null; for (const [q, v] of L) { r -= v; if (r <= 0) { kind = q; break; } }
      if (!kind) continue;
      const u = hash(ci, cj, k + 40, slot), M = KINDS[kind].many, many = kind === 'duck' ? 2 + Math.floor(u * 2) : M ? M[0] + Math.floor(u * (M[1] - M[0] + 1)) : 1, young = kind === 'merganser' && doy > 158 && doy < 245 ? 4 + Math.floor(u * 5) : 0;
      for (let i = 0; i < many; i++) out.push({ id: `${ci}:${cj}:${slot}:${k}:${i}`, kind, x: x + i * 1.3, z: z + (i % 2) * 1.1 });
      for (let i = 1; i <= young; i++) out.push({ id: `${ci}:${cj}:${slot}:${k}:y${i}`, kind: 'mergling', x: x - i * 0.4, z, lead: `${ci}:${cj}:${slot}:${k}:0`, i });
    }
    return out;
  }
  scan() {
    const p = this.player, doy = this.day.doy, h = this.day.hours, L = this.fauna.light, H = Math.max(L.dawn, L.dusk) > 0.3 ? 0 : L.night > 0.5 ? 2 : 1, slot = doy * 8 + Math.floor(h / SLOT);
    if (slot !== this.slot) { this.slot = slot; this.cells.clear(); }
    if (this.sx !== undefined && Math.hypot(p.x - this.sx, p.z - this.sz) > 45) this.warm = false; this.sx = p.x; this.sz = p.z; // (set down somewhere else: they are simply there)
    const nearOf = (k) => KINDS[k].near || NEAR, view = this.fauna.view, want = [], n = Math.ceil(FAR / CELL), ci = Math.floor(p.x / CELL), cj = Math.floor(p.z / CELL);
    for (let j = cj - n; j <= cj + n; j++) for (let i = ci - n; i <= ci + n; i++) {
      const key = `${i},${j}`; let c = this.cells.get(key);
      if (c === undefined) { c = this.cellOf(i, j, slot, doy, H); if (c) this.cells.set(key, c); }
      for (const q of c || []) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < nearOf(q.kind) && !this.gone.has(q.id)) want.push([d / nearOf(q.kind) + (q.lead ? 0.05 : 0), q, d]); }
    }
    for (const q of inTheAir(this, p.x, p.z, doy)) if (!this.gone.has(q.id)) want.push([Math.hypot(q.x - p.x, q.z - p.z) / nearOf(q.kind), q, 1e3]);
    this.list = this.list.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < nearOf(q.kind) * (q.d.air ? 1.25 : q.wound ? 3 : 1.5) && !(q.d.air && !(AIR[q.kind].when(this.fauna.light) > 0.2))); // (a hurt one is kept to be followed: sign.js)
    want.sort((a, b) => a[0] - b[0]);
    const have = new Set(this.list.map((q) => q.id)), fresh = new Set(), num = {}; for (const q of this.list) num[q.kind] = (num[q.kind] || 0) + 1;
    const clear = (q, d) => { if (!this.warm || d > 900) return true; const k = nearOf(q.kind), f = ((q.x - p.x) * view.x + (q.z - p.z) * view.z) / (d || 1); return d > k * 0.72 || (d > 12 && f < 0.35); }; // nothing appears under your eyes
    for (const [, q, d] of want) { if (this.list.length >= MAX) break; if (have.has(q.id) || !(clear(q, d) || fresh.has(q.lead)) || (num[q.kind] || 0) >= (KINDS[q.kind].cap || 4) || (q.lead && !have.has(q.lead))) continue; if (this.add(q)) { have.add(q.id); fresh.add(q.id); num[q.kind] = (num[q.kind] || 0) + 1; } }
    this.warm = true;
  }
  add({ id, kind, x, z, lead = null, i = 0 }) {
    const mv = this.moved.get(id); if (mv) { x = mv.x; z = mv.z; }
    const d = KINDS[kind], a = { id, n: idOf(String(id)), lead, i, kind, d, x, z, y: 0, hx: x, hz: z, heading: hash(idOf(String(id)), 3) * 6.28, state: 'idle', t: 0, hold: 1 + Math.random() * 4, hp: d.hp, phase: 0, speed: 0, up: 0, head: 0, fold: 1, tx: x, tz: z };
    if (kind === 'turtle' || kind === 'heron') { // on the waterline: a log's end, a stone; in the shallows
      const w = this.world; let g = null; try { g = w.deeperDir(x, z); } catch { g = null; }
      if (!g) return null; for (let i = 0; i < 12 && w.shoreAt(a.x, a.z) > (kind === 'heron' ? -0.6 : 0.5); i++) { a.x += g.x * 0.5; a.z += g.z * 0.5; } a.heading = headingOf(g.x, g.z);
    }
    const M = MINDS[kind]; if (M && M.place && M.place(a, this) === false) { if (this.world.isReady(x, z)) this.gone.add(id); return null; }
    this.list.push(a); return a;
  }
  shareBrush(x, z, find) { const k = `${Math.floor(x / 6)},${Math.floor(z / 6)}`; let b = this.bushes.get(k); if (!b || clock() - b.t > 60) { b = { t: clock(), l: find() }; this.bushes.set(k, b); if (this.bushes.size > 60) this.bushes.delete(this.bushes.keys().next().value); } return b.l; }
  stay(a) { a.speed = 0; return true; }

  // --- what they do -----------------------------------------------------------------------------------------------------------
  ground(a) { const w = this.world; if (a.d.swim) return w.levelAt(a.x, a.z, 3) - 0.02; const g = this.tiles.groundAt(a.x, a.z); return a.d.float && w.shoreAt(a.x, a.z) < 0.6 ? Math.max(g, w.levelAt(a.x, a.z, 3) - a.d.float) : g; }
  // told to the others: this one has taken fright, here, of somebody there
  scared(a) { const c = this.coop, p = this.threat || this.player; if (a.told !== false && c && c.live) c.send({ t: 'shy', id: a.id, x: +a.x.toFixed(2), z: +a.z.toFixed(2), fx: +p.x.toFixed(2), fz: +p.z.toFixed(2) }); }
  flee(a, fx, fz, tell = true) {
    if (a.d.air) return;
    if (MINDS[a.kind] && !(a.kind === 'merganser' && tell === 'fly')) { a.spook = { x: fx, z: fz }; a.told = tell; return; }
    if (a.state === 'flee' || a.state === 'climb' || a.state === 'fly' || a.state === 'under' || a.state === 'plop') return;
    const g = Math.hypot(a.x - fx, a.z - fz) || 1; a.dx = (a.x - fx) / g; a.dz = (a.z - fz) / g; a.t = 0; a.head = 0; a.fold = 1; a.pitch = a.sink = undefined; if (tell) { this.threat = { x: fx, z: fz }; this.scared(a); }
    if (a.d.fly) { a.state = 'fly'; a.vy = a.d.swim ? 1.4 : 2.6; a.heading = headingOf(a.dx, a.dz); if (a.kind === 'grouse') this.whirr(a); if (a.d.swim) this.fauna.splash(a.x, a.z, 0.5, 6); return; }
    a.state = a.d.plop ? 'plop' : 'flee'; a.tree = null; // (a turtle has one way out: off the log)
    if (a.d.tree) { let best = 14; for (const t of this.tiles.treesNear(a.x, a.z, 10)) if (!t.shape && !t.box && t.r > 0.09 && t.r < 0.6) { const q = Math.hypot(t.x - a.x, t.z - a.z); if (q < best) { best = q; a.tree = t; } } }
  }
  noise(x, z, r) { for (const a of this.list) if (Math.hypot(a.x - x, a.z - z) < r) this.flee(a, x + (Math.random() - 0.5), z + (Math.random() - 0.5)); }
  walkTo(a, dt, v) {
    const w = this.world, dx = a.tx - a.x, dz = a.tz - a.z, d = Math.hypot(dx, dz); if (d < 0.15) return true;
    v = a.go = (a.go || 0) + ((v > 2 ? v : Math.min(v, 0.25 + 1.6 * d)) - (a.go || 0)) * (1 - Math.exp(-dt * (v > 2 ? 9 : 4))); // (off from a standstill and down to one, not in a frame)
    a.heading = turnToward(a.heading, headingOf(dx, dz), 6 * dt); const s = Math.min(d, v * dt), nx = a.x + (dx / d) * s, nz = a.z + (dz / d) * s, wet = w.shoreAt(nx, nz) < (a.d.swim ? -1 : a.kind === 'heron' ? -2 : 0.2);
    if (a.d.swim ? !wet : wet) return true;
    if ((a.look = (a.look || 0) - dt) <= 0) { a.look = 0.2; const f = 0.3 + a.d.r; a.block = !a.d.swim && this.tiles.treesNear(a.x + (dx / d) * f, a.z + (dz / d) * f, a.d.r * 0.7).some((t) => !t.log); }
    if (a.block) { const c = headingOf(dx, dz) + (a.turn || (a.turn = Math.random() < 0.5 ? 1.1 : -1.1)); a.x += Math.cos(c) * s; a.z -= Math.sin(c) * s; } else { a.x = nx; a.z = nz; a.turn = 0; }
    a.speed = v; a.phase += dt * v / Math.max(0.12, a.d.r * 3.2); return false;
  }
  step(a, dt, v) {
    const p = a.spook || this.player, d = a.spook ? 0 : Math.hypot(a.x - p.x, a.z - p.z), k = a.d; this.threat = p; a.t += dt; if (!(a.speed > 0)) a.go = 0; a.speed = 0;
    if (a.fix && !/^(fly|climb|flit|cling|perch|under|leap)$/.test(a.state)) { const q = Math.hypot(a.fix.x, a.fix.z) > 25 ? 1 : 1 - Math.exp(-1.2 * dt), x = a.fix.x * q, z = a.fix.z * q; a.x += x; a.z += z; a.fix.x -= x; a.fix.z -= z; }
    const pace = this.pace < 0.3 ? 0.4 : this.pace < 4.5 ? 1 : 1.5, see = k.see * pace, M = MINDS[a.kind];
    if (M && M.step) { const r = M.step(a, dt, this, d, a.spook ? Math.max(1, see) : see); a.spook = null; a.told = undefined; if (r !== undefined) return r; }
    if (a.state === 'idle' || a.state === 'walk' || a.state === 'alert') {
      if (d < see) { if (k.plop) { a.state = 'plop'; a.t = 0; } else this.flee(a, p.x, p.z); } else if (d < see * 1.7 && a.state !== 'alert' && pace > 0.5) { a.state = 'alert'; a.t = 0; a.hold = 2 + Math.random() * 2; if (a.kind === 'squirrel' && Math.random() < 0.5) this.scold(a); }
    }
    switch (a.state) {
      case 'idle': a.head += ((a.kind === 'deer' || a.kind === 'hare' || a.kind === 'grouse' ? -1 : 0) - a.head) * Math.min(1, 3 * dt);
        if (a.t > a.hold) { if (k.still) { a.t = 0; a.hold = 6 + Math.random() * 10; break; } a.state = 'walk'; a.t = 0; const q = Math.random() * 6.28, r = 1 + Math.random() * (k.big ? 7 : 4); a.tx = a.hx + Math.cos(q) * r; a.tz = a.hz + Math.sin(q) * r; } break;
      case 'walk': a.head += -a.head * Math.min(1, 4 * dt); if (this.walkTo(a, dt, k.swim ? 0.5 : k.big ? 0.9 : k.v * 0.28) || a.t > 9) { a.state = 'idle'; a.t = 0; a.hold = 1.5 + Math.random() * (k.big ? 9 : 5); } break;
      case 'alert': a.head += (0.25 - a.head) * Math.min(1, 8 * dt); if (k.big) a.heading = turnToward(a.heading, headingOf(p.x - a.x, p.z - a.z), 1.5 * dt); if (a.t > a.hold) { a.state = 'idle'; a.t = 0; } break;
      case 'flee':
        if (a.tree) { a.tx = a.tree.x; a.tz = a.tree.z; if (Math.hypot(a.x - a.tx, a.z - a.tz) < a.tree.r + 0.12 || this.walkTo(a, dt, k.v)) { a.state = 'climb'; a.t = 0; a.up = 0; a.goal = 3.5 + Math.random() * 3; a.side = headingOf(a.x - a.tree.x, a.z - a.tree.z); } break; }
        a.tx = a.x + a.dx * 6; a.tz = a.z + a.dz * 6; if (this.walkTo(a, dt, k.v) && !a.block) { const q = Math.random() < 0.5 ? 1 : -1, ox = a.dx; a.dx = -a.dz * q; a.dz = ox * q; }
        if (a.t > (k.big ? 7 : 4.5)) { a.state = 'idle'; a.t = 0; a.hold = 5; a.hx = a.x; a.hz = a.z; } break;
      case 'climb': { const r = a.tree.r + 0.03; a.side += (a.up < a.goal ? 0.9 : 0) * dt; a.x = a.tree.x + Math.cos(a.side) * r; a.z = a.tree.z - Math.sin(a.side) * r; const up = a.t < 26 || d < 12 ? a.goal : 0; a.up += Math.sign(up - a.up) * Math.min(Math.abs(up - a.up), 2.6 * dt); if (Math.random() < dt * 0.06) this.scold(a); if (up === 0 && a.up <= 0.02) { a.state = 'idle'; a.t = 0; a.up = 0; a.x += Math.cos(a.side) * 0.3; a.z -= Math.sin(a.side) * 0.3; } break; }
      case 'fly': { const tr = Math.min(1, a.t * 2), V = k.v * (0.4 + 0.6 * tr); a.fold = 0; a.x += a.dx * V * dt; a.z += a.dz * V * dt; a.up += a.vy * dt * (a.up > 14 ? 0 : 1); a.phase += dt * (a.kind === 'heron' ? 2.2 : a.kind === 'jay' ? 5 : 9); a.speed = V; if (a.t > 9 || d > 110) return false;
        if (a.kind === 'jay' && a.t > 1.6 && a.up > 0) { a.vy = -2.4; if (a.up < 0.15) { a.up = 0; a.fold = 1; a.state = 'idle'; a.t = 0; a.hx = a.x; a.hz = a.z; if (this.world.shoreAt(a.x, a.z) < 0.3) return false; } } break; }
      case 'plop': { const w = this.world; let g = null; try { g = w.deeperDir(a.x, a.z); } catch { g = null; } if (!g) return false; a.heading = headingOf(g.x, g.z); a.x += g.x * 1.1 * dt; a.z += g.z * 1.1 * dt; if (w.levelAt(a.x, a.z, 3) - this.tiles.groundAt(a.x, a.z) > 0.12 || a.t > 5) { this.fauna.ring(a.x, a.z, 0.1, 0.8, 2); this.fauna.emit('splash', a.x, w.levelAt(a.x, a.z, 3), a.z, 0.1); return false; } break; }
      default: break;
    }
    return true;
  }
  scold(a) { const au = this.audio; if (au && au.ctx && au.enabled && this.squirrel) { const now = performance.now(); if (now - (this.scoldAt || 0) > 6000) { this.scoldAt = now; this.squirrel(au, { x: a.x, y: a.y + 0.5, z: a.z }); } } }
  whirr(a) { this.throwing.swish({ x: a.x, y: a.y + 0.3, z: a.z }, 0.2); for (let i = 1; i < 5; i++) setTimeout(() => this.throwing.swish({ x: a.x, y: a.y + 0.3 + i * 0.2, z: a.z }, 0.4), i * 70); }
  draw(a, dt) {
    if (a.hide) { a.dh = undefined; return; }
    // as drawn: the heading comes round, the legs' and the hop's swing grows and dies with the pace (they had cut in and
    // out at full swing, the legs stopped wherever in a stride they were)
    a.dh = a.state === 'climb' ? undefined : easeHeading(a.dh, a.heading, a.d.big ? 7 : 13, dt);
    a.sv = (a.sv || 0) + ((a.still ? 0 : a.speed) - (a.sv || 0)) * (1 - Math.exp(-9 * dt));
    const speed = a.sv;
    const kind = a.kind === 'hare' && (this.day.doy < 100 || this.day.doy > 325) ? 'harewhite' : a.kind, P = this.pool(kind), m = P.m, flying = a.fold < 0.5;
    const go = Math.min(1, speed * 3), hop = a.d.hop && go > 0.02 ? Math.abs(Math.sin(a.phase * Math.PI)) * a.d.hop * Math.min(1, speed / a.d.v + 0.3) * go : 0;
    a.y = a.abs !== undefined && a.state !== 'fly' ? a.abs : (a.state === 'climb' ? this.tiles.groundAt(a.tree.x, a.tree.z) : a.state === 'fly' && !a.d.swim ? (a.gy = Math.max(this.ground(a), (a.gy ?? -1e9) - 0.05)) : this.ground(a)) + a.up + (a.sink || 0);
    if (a.state === 'climb') { const vy = a.up >= a.goal ? 0.25 : 1.5; frameMatrix(_m, a.x, a.y, a.z, a.side + Math.PI, vy === 0.25 ? 1.2 : 1.5, 0); } else {
      const lift = m.leg || a.d.air || a.pitch > 1 ? 0 : a.d.swim ? 0.02 : m.hip * (flying ? 0.4 : 1);
      frameMatrix(_m, a.x, a.y + hop + lift, a.z, a.dh, (a.pitch ?? (a.state === 'fly' ? 0.12 : 0)) + (hop ? 0.25 * Math.cos(a.phase * Math.PI * 2) * Math.min(1, a.d.hop * 4) * go : 0), a.roll || 0);
    }
    P.body.push(_m);
    if (P.head) P.head.push(m.leg ? partMatrix(_p, _m, m.neckAt[0], m.neckAt[1], 0, 0, 0, a.state === 'look' ? -0.75 : a.head * (a.kind === 'deer' ? 1.5 : 0.8), 'YZX') : m.upright ? partMatrix(_p, _m, m.neckAt[0], m.neckAt[1], 0, 0, flying ? 0 : a.headYaw || 0, flying ? 0.9 : 0, 'YZX') : a.state === 'fly' ? partMatrix(_p, _m, -0.06, 0.02, 0, 0, 0, -0.5, 'YZX') : _m);
    if (P.leg) { const sw = Math.min(0.75, 0.3 + 0.4 * speed / a.d.v) * go; m.legs.forEach((l, i) => (i > 1 && P.hind ? P.hind : P.leg).push(partMatrix(_p, _m, l[0], l[1], l[2], 0, 0, sw * Math.sin(a.phase * Math.PI * 2 + (a.d.hop && speed > 2 ? (i < 2 ? 0 : 2.4) : i === 0 || i === 3 ? 0 : Math.PI)) + (a.state === 'slide' ? (i < 2 ? -1.2 : -1.3) : 0), 'XYZ'))); }
    if (P.legs && (!flying || a.legs) && !(a.pitch > 1)) P.legs.push(a.legs && flying ? partMatrix(_p, _m, 0, 0, 0, 0, 0, 0.5) : _m);
    if (P.wingR && flying) {
      const f = a.glide ? 0.1 : (a.tuck ? 0.1 : 0.75) * Math.sin(a.phase * Math.PI * 2) + (a.d.air ? 0.12 : 0), t = a.tuck ? 1.15 : 0;
      if (m.upright) { P.wingR.push(partMatrix(_p, _m, 0.0, 0.2, 0.05, 0, -f, Math.PI / 2, 'XYZ')); P.wingL.push(partMatrix(_p, _m, 0.0, 0.2, -0.05, 0, f, Math.PI / 2, 'XYZ')); } else { P.wingR.push(partMatrix(_p, _m, 0.02, 0.03, 0.02, -f, -t, 0, 'XYZ')); P.wingL.push(partMatrix(_p, _m, 0.02, 0.03, -0.02, f, t, 0, 'XYZ')); }
    }
    if (P.fish && a.fish) { if (a.kind === 'otter') { if (a.state === 'eat') P.fish.push(partMatrix(_p, _m, 0.47, 0.115 + 0.03 * Math.sin(clock() * 7), 0, 0, Math.PI / 2, 0, 'XYZ', 0.75, 0.75, 0.75)); } else P.fish.push(partMatrix(_p, _m, 0.05, -0.24, 0, 0, 0, 0)); }
  }

  // --- hit ------------------------------------------------------------------------------------------------------------------------
  // the old ones as the same kind of thing: { kind, x, y, z, die(), scare() }
  *old() {
    const F = this.fauna;
    for (const l of (this.loons && this.loons.loons) || []) if (l.state !== 'under' && Number.isFinite(l.x)) yield { o: l, kind: 'loon', x: l.x, y: this.world.levelAt(l.x, l.z, 3) + 0.1, z: l.z, die: () => { l.state = 'under'; l.t = 0; l.under = 900; }, scare: () => this.loons.startDive(l, NaN, NaN, false) };
    for (const b of F.beavers.list) if (b.lodge && b.state !== 'home' && b.state !== 'under') yield { o: b, kind: 'beaver', x: b.x, y: this.world.levelAt(b.x, b.z, 3), z: b.z, die: () => { b.state = 'home'; b.t = 0; b.wait = 3000; }, scare: () => {} };
    for (const m of F.moose.list) if (m.alive) yield { o: m, kind: 'moose', x: m.x, y: this.world.heightAt(m.x, m.z) + 1.3 * m.scale, z: m.z, die: () => { m.alive = false; }, scare: () => { m.state = 'leave'; m.t = 0; } };
    for (const [kind, L] of [['gull', F.birds.gulls], ['eagle', F.birds.eagles], ['raven', [F.birds.raven]]]) for (const b of L) if (b && b.alive) yield { o: b, kind, x: b.x, y: b.y, z: b.z, die: () => { b.alive = false; }, scare: () => {} };
  }
  hitAnimal(b, x0, y0, z0, x1, y1, z1, E) {
    const lo = Math.min(y0, y1) - b.r, hi = Math.max(y0, y1) + b.r;
    for (const a of this.list) {
      if (a.hide || b.hit.has(a) || segDist(a.x, a.z, x0, z0, x1, z1) > a.d.r + b.r) continue;
      const top = a.kind === 'deer' ? 1.35 : a.kind === 'heron' ? 1.1 : a.d.r * 2.2; if (hi < a.y || lo > a.y + top) continue;
      b.hit.add(a); a.hp -= E; this.lastHit = { a, b, E }; if (a.hp <= 0) this.kill(a, () => { this.gone.add(a.id); for (const q of this.list) if (q.lead === a.id) q.spook = { x: x0, z: z0 }; this.list = this.list.filter((q) => q !== a); }); else this.flee(a, x0, z0); return true;
    }
    for (const a of this.old()) {
      const d = KINDS[a.kind]; if (b.hit.has(a.o) || segDist(a.x, a.z, x0, z0, x1, z1) > d.r + b.r || Math.abs((lo + hi) / 2 - a.y) > d.r * (a.kind === 'moose' ? 1 : 1.6) + b.r) continue;
      b.hit.add(a.o); const hp = (a.o.hurt || 0) + E; if (hp >= d.hp) { a.o.hurt = 0; this.kill({ id: `old:${this.coop && this.coop.id != null ? this.coop.id : 0}:${Date.now() % 1e8}:${this.n++}`, kind: a.kind, x: a.x, z: a.z, heading: a.o.heading || 0 }, a.die); } else { a.o.hurt = hp; a.scare(); } return true;
    }
    return false;
  }
  kill(a, die) {
    const doy = this.day.doy, poached = !inSeason(a.kind, doy), d = KINDS[a.kind]; die(); this.stat.kills++;
    const c = this.addDead({ id: a.id, kind: a.kind, x: a.x, z: a.z, heading: a.heading || 0, poached });
    if (this.coop && this.coop.live) this.coop.send({ t: 'kill', id: a.id, kind: a.kind, x: +a.x.toFixed(2), z: +a.z.toFixed(2), h: +(a.heading || 0).toFixed(2), p: poached ? 1 : 0 });
    this.hud.note(`${cap(an(d.name))}${poached ? `, ${d.open ? 'out of season' : 'protected'}` : ''}.`, 4);
    if (poached) { const w = this.witness(a.x, a.z, 70); if (w) { c.fined = true; this.fine(a.kind, `${w} saw it`); } }
  }
  // it lies where it fell; on the water it comes to the shore by itself
  addDead(c) {
    const w = this.world; let n = 0;
    while (w.isReady(c.x, c.z) && w.shoreAt(c.x, c.z) < 0.4 && n++ < 400) { let g = null; try { g = w.deeperDir(c.x, c.z); } catch { g = null; } if (!g) break; c.x -= g.x * 0.5; c.z -= g.z * 0.5; }
    this.dead.push(c); if (this.dead.length > 24) this.dead.shift(); return c;
  }
  hitPerson(b, x0, y0, z0, x1, y1, z1) {
    const P = this.people; if (!P || !P.bodies) return false;
    for (const q of P.bodies) {
      const v = q.who && q.who.person, f = v && v.figs && v.figs[q.who.fig]; if (!f || b.hit.has(f) || segDist(f.x, f.z, x0, z0, x1, z1) > 0.34 + b.r) continue;
      const g = Number.isFinite(f.y) ? f.y : this.tiles.groundAt(f.x, f.z); if (y1 > g + 1.9 || y1 < g - 0.2) continue;
      b.hit.add(f); const line = ['Hey! Watch it!', 'Ow! What was that for?', 'Quit throwing things!', 'You did not just do that.'][Math.floor(Math.random() * 4)];
      let said = null; try { said = P.bark(v, q.who.fig, line); } catch { said = null; } if (said == null) this.hud.note(`“${line}”`, 3); return true;
    }
    return false;
  }

  // --- the law: you can, and it may cost you ------------------------------------------------------------------------------------------
  // somebody who is not in your party, within r of (x, z): who, in words, or null
  witness(x, z, r) { const P = this.people; for (const q of (P && P.bodies) || []) { const v = q.who && q.who.person, f = v && v.figs && v.figs[q.who.fig]; if (f && Math.hypot(f.x - x, f.z - z) < r) return v.keeper ? v.name : (P.s && P.s.talked && P.s.talked[v.key] && v.first) || 'Somebody'; } return null; }
  fine(kind, why) {
    const d = KINDS[kind], $ = Math.min(d.fine || 40, Math.floor(this.profile.s.money)); this.stat.fines++; this.stat.paid += $;
    if ($ > 0) this.profile.spend($, `fine: ${d.name}`);
    this.hud.note(`${cap(why)}. Fined $${$}: ${an(d.name)}, ${d.open ? 'out of season' : 'protected'}.`, 8);
  }
  carried() { const inv = this.inventory, out = []; if (inv && inv.attached) for (const c of inv.containers) for (const e of c.grid) if (e.data && e.data.poached && !e.data.fined && ['hands', 'back', 'chest', 'canoe', 'pockets'].includes(inv.rootWhere(c))) out.push({ c, e, open: c.where === 'hands' }); return out; }
  law() {
    const L = this.carried(); if (!L.length) return;
    const p = this.player, store = this.outfitter && this.outfitter.visit, w = store ? null : this.witness(p.x, p.z, 22);
    for (const q of L) { if (!store && !(w && q.open)) continue; q.e.data.fined = true; this.fine(q.e.data.poached, store ? 'The outfitter has to report it' : `${w} saw what you are carrying`); for (const r of this.carried()) if (r.e.data.kill === q.e.data.kill) r.e.data.fined = true; return; }
  }

  // --- picked up, dressed -------------------------------------------------------------------------------------------------------------
  targets(near) {
    const out = [];
    for (const c of this.dead) {
      const d = KINDS[c.kind], g = this.tiles.groundAt(c.x, c.z), R = Math.max(0.28, d.r); if (near.flat(c.x, c.z) > near.reach + (d.big ? 0.8 : 0)) continue;
      const h = near.sphere(c.x, g + R * 0.4, c.z, R * 1.1); if (!h) continue;
      const bl = this.throwing.blade();
      out.push({ dist: h.t, miss: h.miss, target: { kind: 'item', ref: `dead:${c.id}`, label: `the ${d.name}`, box: { x: c.x, y: g + R * 0.4, z: c.z, hx: R, hy: R * 0.5, hz: R },
        e: d.big ? (bl ? { verb: 'Dress it', held: true, run: () => this.dress(c.kind, c, () => this.unDead(c)) } : { verb: 'Dress it', why: 'No blade with you', next: 'A knife, a hatchet or a saw does it', run: () => {} }) : { verb: 'Pick up', run: () => { const r = this.inventory.toHandNew(`game:${c.kind}`, { data: { kill: c.id, ...(c.poached ? { poached: c.kind, ...(c.fined ? { fined: true } : {}) } : {}) } }); if (r.ok) this.unDead(c); else this.hud.note(r.why || this.inventory.handsFullWords, 3); } } } });
    }
    return out;
  }
  unDead(c) { this.dead = this.dead.filter((q) => q !== c); if (this.coop && this.coop.live) this.coop.send({ t: 'carc', id: c.id }); }
  dressHeld() { const h = this.throwing.inHands((id) => /^game:/.test(id)); if (!h || !this.throwing.blade()) return; const kind = h.e.id.slice(5), inv = this.inventory; this.dress(kind, { ...(h.e.data || {}), id: h.e.data && h.e.data.kill, poached: h.e.data && h.e.data.poached }, () => { inv.take(h.c.id, h.e.uid, 1); if (!h.c.grid.length) { const i = inv.containers.indexOf(h.c); if (i >= 0) inv.containers.splice(i, 1); } }, 'Mouse0'); }
  dress(kind, c, away, key = 'KeyE') {
    const p = this.player, d = KINDS[kind], inv = this.inventory;
    hold.begin({ key, keys: [key, 'Mouse0'], id: 'dress', label: `Dressing the ${d.name}`, phases: [{ name: 'Dressed out', doing: `Dressing the ${d.name}`, seconds: d.big ? 5 : 2.5 }], at: 0, near: { x: p.x, z: p.z, r: 1.5 }, crouch: true,
      onDone: () => {
        away(); const data = { kill: c.id, until: this.day.doy * 24 + this.day.hours + 30, ...(c.poached ? { poached: kind, ...(c.fined ? { fined: true } : {}) } : {}) };
        for (let i = 0; i < d.meat; i++) { const r = inv.place('fillet:game', 1, { data: { ...data }, quiet: true, exclude: inv.reachable().filter((k) => /^(stringer|pockets|grate|firefuel)$/.test(k.item)).map((k) => k.id) }); if (!r || !r.ok) { const pl = inv.containers.find((k) => k.item === 'pile' && k.where === 'ground' && k.at && Math.hypot(k.at.x - p.x, k.at.z - p.z) < 2 && inv.firstFit(k, 'fillet:game')) || inv.addContainer('pile', 'ground', { ...(inv.downSpot() || { x: p.x, z: p.z }), y: p.groundAt(p.x, p.z), heading: p.heading, left: true }, { quiet: true }); inv.put(pl, 'fillet:game', { data: { ...data }, quiet: true }); } }
        // the hide, the long feathers (bow.js fletches with them)
        if (/^(deer|moose|beaver|fox|hare)$/.test(kind)) this.throwing.gain('hide', 1, { from: kind }); else if (d.fly || /^(loon|gull|eagle|raven)$/.test(kind)) this.throwing.gain('feather', 3);
        inv.emit('containers');
      } });
  }

  // --- the frame ------------------------------------------------------------------------------------------------------------------------
  update(dt, shell) {
    const p = this.player; if (shell || !p || p.teleporting) return; const d = Math.min(dt, 0.1);
    const mv = this.lx === undefined ? 0 : Math.hypot(p.x - this.lx, p.z - this.lz) / Math.max(1e-3, dt); this.lx = p.x; this.lz = p.z; this.pace = (this.pace || 0) + (Math.min(12, mv) - (this.pace || 0)) * Math.min(1, 4 * d);
    if ((this.scanT -= d) <= 0) { this.scanT = 0.8; this.scan(); }
    if ((this.lawT -= d) <= 0) { this.lawT = 1; this.law(); }
    this.flies.update(this, d, p.x, p.z); wolves(this, this.sky);
    if ((this.tellT -= d) <= 0) { this.tellT = 2; this.tell(); }
    for (const P of Object.values(this.pools)) for (const k of PARTS) if (P[k]) P[k].begin();
    this.list = this.list.filter((a) => { if (!this.world.isReady(a.x, a.z)) return false; const ok = this.step(a, d); if (!ok) this.gone.add(a.id); return ok; });
    for (const a of this.list) this.draw(a, d);
    for (const P of Object.values(this.pools)) for (const k of PARTS) if (P[k]) P[k].end();
    for (const P of Object.values(this.deadPools)) P.begin();
    for (const c of this.dead) { if (Math.hypot(c.x - p.x, c.z - p.z) > 150) continue; let P = this.deadPools[c.kind]; if (!P) { P = this.deadPools[c.kind] = new Parts(this.scene, whole(c.kind), this.fauna.materials.solid, 24, { shadow: true, name: `dead ${c.kind}` }); P.begin(); } P.push(frameMatrix(_m, c.x, this.tiles.groundAt(c.x, c.z), c.z, c.heading)); }
    for (const P of Object.values(this.deadPools)) P.end();
  }
  // the walkers and swimmers as they are here, for the friends who came to them later or whose copy has strayed
  tell() {
    const c = this.coop; if (!c || !c.live || !c.remotes || !c.remotes.size) return; const now = clock(), l = [];
    for (const a of this.list) if (!a.d.air && !a.d.tall && !a.lead && a.state !== 'fly' && a.state !== 'climb' && !(now - (a.theirs || 0) < 6) && !String(a.id).startsWith('f:') && l.length < 40) l.push([a.id, +a.x.toFixed(1), +a.z.toFixed(1)]);
    if (l.length) c.send({ t: 'anim', l });
  }
  // for the tests and the console: one of a kind, `dist` m ahead of the camera's way
  force(kind = 'hare', dist = 8) { const p = this.player, v = this.fauna.view, id = `f:${this.coop && this.coop.id || 0}:${this.n++}`, a = this.add({ id, kind, x: p.x + v.x * dist, z: p.z + v.z * dist }); if (a && kind === 'merganser') for (let i = 1; i < 6; i++) this.add({ id: `${id}:y${i}`, kind: 'mergling', x: a.x - i * 0.4, z: a.z, lead: id, i }); return a; }
  stats() { return { n: this.list.length, kinds: this.list.reduce((o, a) => { o[a.kind] = (o[a.kind] || 0) + 1; return o; }, {}), states: this.list.map((a) => a.state), dead: this.dead.length, ...this.stat }; }
}
