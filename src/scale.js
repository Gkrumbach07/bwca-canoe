// The small map (the owner, 2026-12-26: "yes small map with the faster canoe"): the whole wilderness a third across, its
// heights at 0.6, with the trees, the people, the canoe and everything built at their real size. The release's files are the same:
// a tile's cells are simply 3.33 m instead of 10, and its stored decimetres are read as this many metres (QH, QS). What
// is worked out in the stored numbers (a bed's depth by its distance off the shore) stays in them. Every position from a table
// goes through sx (or scaleDeep) once, as it is read. A season is of one map for good: save.js says which before any of
// this is read (season-map.js). The tile workers are told in their init (setScale).
export let SMALL = false, HS = 1, VS = 1, QH = 0.1, QS = 0.1, KM = 1000, CELL_M2 = 100, REGION = 640, SMALL_REGION = 320;
export function setScale(small) { SMALL = !!small; HS = SMALL ? 1 / 3 : 1; VS = SMALL ? 0.6 : 1; QH = 0.1 * VS; QS = 0.1 * HS; KM = 1000 * HS; CELL_M2 = 100 * HS * HS; REGION = 640 * HS; SMALL_REGION = 320 * HS; }
// REGION, SMALL_REGION: the squares the woods are binned in (placement.js), four and eight to a tile on either map: a bin near
// you is drawn in full, so at 640 m on the small map nearly every tree round you was
export const sx = (v) => v * HS;
// KM: the map's metres in a real kilometre. A way or a place far off is told in real miles (the maps, the notices, the drives, the
// distance paddled); what is near you in the feet you would walk. CELL_M2: a cell of water, in the map's square metres
// a release's stamp on this map: the small map's own tables carry it, so none made on the big one is taken for it
export const stampFor = (baked) => (SMALL && baked ? `${baked}/small` : baked);
// { x, z } and [x, z] pairs scaled in place through a record; `skip`: keys left alone
export function scaleDeep(o, skip = null) {
  if (!SMALL || !o || typeof o !== 'object') return o;
  if (Array.isArray(o)) {
    if (o.length === 2 && typeof o[0] === 'number' && typeof o[1] === 'number') { o[0] *= HS; o[1] *= HS; } else for (const v of o) scaleDeep(v, skip);
    return o;
  }
  if (Number.isFinite(o.x) && Number.isFinite(o.z)) { o.x *= HS; o.z *= HS; }
  for (const k in o) if (!(skip && skip.includes(k)) && o[k] && typeof o[k] === 'object') scaleDeep(o[k], skip);
  return o;
}
