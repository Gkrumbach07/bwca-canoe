// Which map this page is on (scale.js), settled before any other module is read (boot.js). A season is of one map for good:
//   a season begun before the small map (none written), or on the big one    → the big map
//   a season begun since, and a new one                                     → the small map
// `bwca-canoe:map` ('small' | 'big') is a season key like any other: it goes with its slot, a copy and an exported file, and a new
// season over an old one starts without it. A guest is on the host's map, whatever their own season's: coop.js asks for it
// (visitOn) and the page comes back on it once. `?map=small|big` picks for a browser with no season (the tests, a look).
import { kv } from './store.js';
import { isSeasonKey } from './save.js'; // (the season slot mounted first)
import { setScale } from './scale.js';

export const MAP_KEY = 'bwca-canoe:map', VISIT = 'bwca-canoe-visit-map';
const parse = (s) => { try { return JSON.parse(s); } catch { return null; } };
export function seasonMap(get = (k) => kv.getItem(k), asked = null) {
  const pr = parse(get('bwca-canoe:profile'));
  if ((pr && pr.started) || get('bwca-canoe-trip')) return get(MAP_KEY) === 'small' ? 'small' : 'big';
  return asked || 'small';
}
// a visit to a trip on the other map: one load of the page on theirs, straight in by its code
export function visitOn(map, code, who) {
  try { sessionStorage.setItem(VISIT, JSON.stringify({ map, code, who, at: Date.now() })); } catch { return false; }
  const u = new URL(location.href); u.searchParams.set('join', code); location.replace(u.toString());
  return true;
}
export let visit = null; // { map, code, who }: this load is a visit on their map (coop.js goes straight in)
export let MAP = 'big';
if (typeof document !== 'undefined') {
  const asked = (/[?&]map=(small|big)\b/.exec(location.search) || [])[1] || null;
  try { const v = parse(sessionStorage.getItem(VISIT)); sessionStorage.removeItem(VISIT); if (v && v.code && Date.now() - v.at < 120000) visit = v; } catch { /* none */ }
  const own = seasonMap(undefined, asked);
  MAP = visit ? visit.map : own;
  if (!visit && kv.getItem(MAP_KEY) !== own) kv.setItem(MAP_KEY, own);
  // (on a visit nothing of this browser's own season is written, from the first moment: it is of the other map)
  if (visit) { kv.freeze((k) => k !== 'bwca-canoe:visitor'); kv.hide(isSeasonKey); }
  setScale(MAP === 'small');
}
