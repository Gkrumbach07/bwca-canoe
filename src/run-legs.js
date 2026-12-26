// The run's legs (docs/story/50-finale.md §6.7, §6.11, §6.13; campaign-design §8.3; Round 3 stream R). Data only, no
// game imports (story-unit and the solver read it in Node). Every x/z is the doc's (03-places, looked up again in v9
// by the doc's authors); a place the doc gives no point for (the bay mouth) is drawn between the two it lies between.
//
//   ROUTES.lakeone | ROUTES.gabbro | ROUTES.any    { id, ep, nights, legs: [{ id, from, to, carry?, rods?, cps, who, beat }] }
//   routeFor(meeting) → the route for a meeting ({ ep } or null): 30 → lakeone, 33 → gabbro (then Farm 31), else any
//   legAt(route, x, z, last) → the leg the player is on: the nearest leg's line, never more than one leg back from the
//     furthest reached (a feint west at the narrows does not throw the route back to the bay)
//   STASHES   the three stashes (§6.9): { id, x, z, item, line }, each a checkpoint when taken
//   PORTAGE_ENDS  every carry end on the designed routes: a checkpoint when reached in a good state (§8.5)
//   POSTS     named spots the watchers sit on (watchers.js): the bay mouth, the narrows, the 214's Rock Island end …

import { sx } from './scale.js'; // the small map
export const PT = {
  dam: [sx(-19835), sx(26740)], bayMouth: [sx(-20420), sx(26880)], camp: [sx(-19385), sx(27355)], pit: [sx(-18885), sx(27725)],
  p530g: [sx(-22741), sx(27131)], p530p: [sx(-22708), sx(26891)], p27p: [sx(-22212), sx(25436)], p27c: [sx(-22195), sx(25118)],
  p24c: [sx(-22270), sx(24726)], p24w: [sx(-21984), sx(24210)], p26w: [sx(-21182), sx(23400)], p26r: [sx(-20505), sx(22631)],
  p233: [sx(-19711), sx(21224)], lakeOne: [sx(-19407), sx(19614)], ep30: [sx(-19615), sx(16805)], c1584: [sx(-18802), sx(17562)],
  // the west: the P256 narrows at Gull's west end (the doc names it, gives no point: the fork's far side, 1.4 km on),
  // Bald Eagle's crews' landing, Turtle (round by P497/P25 to Clearwater's west end)
  narrows: [sx(-24180), sx(27420)], crews: [sx(-25825), sx(29925)], turtle: [sx(-23050), sx(23620)], p25w: [sx(-22410), sx(23880)],
  paddle: [sx(-22705), sx(26855)], drybag: [sx(-22275), sx(24755)], grumman: [sx(-20495), sx(22645)],
};

export const STASHES = [
  { id: 'paddle', x: PT.paddle[0], z: PT.paddle[1], item: 'sparepaddle', leg: 'pietro', walt: 'run.walt.paddle' },
  { id: 'drybag', x: PT.drybag[0], z: PT.drybag[1], item: 'scanner', leg: 'camdre', walt: 'run.walt.drybag' },
  { id: 'grumman', x: PT.grumman[0], z: PT.grumman[1], item: null, leg: 'p26', walt: 'run.walt.grumman' },
];

const L = (id, from, to, o = {}) => ({ id, from: PT[from] || from, to: PT[to] || to, ...o });

export const ROUTES = {
  // Walt's own plan: "Back door to the Front Porch in one dark." EP 30, ≥ 11.6 km, 7 carries, 544 r
  lakeone: { id: 'lakeone', ep: 30, nights: 1, legs: [
    L('bay', 'dam', 'bayMouth', { who: ['one'], cps: ['pit'] }),
    L('gull', 'bayMouth', 'p530g', { who: ['one', 'three'], cps: ['p530g'], fork: 'narrows' }),
    L('pietro', 'p530p', 'p27p', { carry: 'P530', rods: 50, who: [], cps: ['p530p', 'paddle'] }),
    L('camdre', 'p27c', 'p24c', { carry: 'P27', rods: 63, who: [], cps: ['p27c', 'p24c', 'drybag'] }),
    L('clearwater', 'p24w', 'p26w', { carry: 'P24', rods: 121, who: ['three'], cps: ['p24w'], fork: 'p25w' }),
    L('p26', 'p26w', 'p26r', { carry: 'P26', rods: 214, who: ['two'], cps: ['p26w', 'p26r', 'grumman'] }),
    L('rockisland', 'p26r', 'p233', { carry: 'P233', rods: 30, who: ['two'], cps: ['p233'] }),
    L('laketwo', 'p233', 'lakeOne', { carry: 'P234/P235', rods: 66, who: ['two'], cps: ['lakeOne'], tieoff: true }),
    L('lakeone', 'lakeOne', 'ep30', { who: ['base', 'two'], cps: ['c1584'], last: true }),
  ] },
  // the variant (§6.11): Gull → the narrows → Bald Eagle → Little Gabbro (EP 33), a day hidden, then Farm 31
  gabbro: { id: 'gabbro', ep: 33, then: 31, nights: 2, legs: [
    L('bay', 'dam', 'bayMouth', { who: ['one'], cps: ['pit'] }),
    L('gull', 'bayMouth', 'narrows', { who: ['one', 'three'], cps: ['narrows'] }),
    L('baldeagle', 'narrows', 'crews', { carry: 'P256/P255', rods: 255, who: ['one'], cps: ['crews'] }),
    L('gabbro', 'crews', [sx(-27800), sx(27200)], { carry: 'P693', rods: 6, who: ['base'], cps: [], last: true }),
  ] },
  any: { id: 'any', ep: null, nights: 1, legs: [L('bay', 'dam', 'bayMouth', { who: ['one'], cps: ['pit'] }), L('out', 'bayMouth', 'bayMouth', { who: ['one', 'base'], cps: [], last: true, open: true })] },
};

export function routeFor(meeting) {
  const ep = meeting && Number(meeting.ep);
  if (ep === 30) return ROUTES.lakeone;
  if (ep === 33) return ROUTES.gabbro;
  // final join: Maggie's note at Little Gabbro (company.js gabbroTick) moves the meeting to Farm 31 ({ ep: 31, from: 33 }):
  // the run is still the gabbro variant (its legs end at the Little Gabbro lot, a day hidden, then Farm), so a boot into
  // the run under way, or the thaw's watchers, keep its route; the lot it ends at is Farm's (run.lotNear: ep 31)
  if (ep === 31 && Number(meeting.from) === 33) return ROUTES.gabbro;
  return ROUTES.any;
}

const segD = (x, z, a, b) => {
  const ux = b[0] - a[0], uz = b[1] - a[1], c = ux * ux + uz * uz;
  const t = c > 1e-6 ? Math.max(0, Math.min(1, ((x - a[0]) * ux + (z - a[1]) * uz) / c)) : 0;
  return Math.hypot(a[0] + ux * t - x, a[1] + uz * t - z);
};
// the leg the player is on (index), at most one behind the furthest reached
export function legAt(route, x, z, last = 0) {
  let best = last, bd = Infinity;
  route.legs.forEach((g, i) => {
    if (i < last - 1) return;
    const d = segD(x, z, g.from, g.to) + (i < last ? 150 : 0);
    if (d < bd) { bd = d; best = i; }
  });
  return { i: best, d: bd, leg: route.legs[best] };
}

// the carry ends on the designed routes (a checkpoint when reached unseen: §8.5)
export const PORTAGE_ENDS = ['p530g', 'p530p', 'p27p', 'p27c', 'p24c', 'p24w', 'p26w', 'p26r', 'p233', 'lakeOne', 'narrows']
  .map((id) => ({ id, x: PT[id][0], z: PT[id][1] }));

// where the watchers sit (watchers.js reads these by name)
export const POSTS = {
  bayMouth: { x: PT.bayMouth[0] - 60, z: PT.bayMouth[1] + 40 },
  narrows: { x: PT.narrows[0] + 40, z: PT.narrows[1] },
  p26r: { x: PT.p26r[0] + 70, z: PT.p26r[1] - 50 }, p26rNear: { x: PT.p26r[0] + 35, z: PT.p26r[1] - 25 },
  ep30: { x: PT.ep30[0], z: PT.ep30[1] }, ep30off: { x: PT.ep30[0] + 20, z: PT.ep30[1] + 100 },
  p24w: { x: PT.p24w[0] + 50, z: PT.p24w[1] - 30 }, p25w: { x: PT.p25w[0], z: PT.p25w[1] },
};
// Two's way south up the chain and back (Lake One landing → P235 → Lake Two → P233 → Rock Island → the 214's end)
export const TWO_SOUTH = [PT.ep30, [sx(-19520), sx(18200)], PT.lakeOne, [sx(-19560), sx(20400)], PT.p233, [sx(-20100), sx(21900)], [POSTS.p26r.x, POSTS.p26r.z]];
// Three round by Turtle onto Clearwater
export const THREE_ROUND = [[POSTS.narrows.x, POSTS.narrows.z], [sx(-23600), sx(25600)], PT.turtle, PT.p25w, [POSTS.p24w.x, POSTS.p24w.z]];
