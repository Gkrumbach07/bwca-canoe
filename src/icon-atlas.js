// The items' pictures: cut out of one atlas (icons.webp, baked from the items' own models by scripts/bake-icons.mjs), so
// an icon in the book is the thing you see in your hand. It is fetched and decoded once, while the game loads: a book, a
// shelf or a drag never waits for it. An item not in it (or no atlas at all) keeps inv-ui.js's drawing.
//
//   iconArt(id) → { img, x, y, w, h } | null    where its picture is (img: an ImageBitmap)
//   iconsReady(fn)                              fn() once the atlas is in (at once if it is)
import MAP from './icons.json';

let img = null, waiting = [];
if (typeof createImageBitmap === 'function' && typeof document !== 'undefined') {
  fetch(new URL('./icons.webp', import.meta.url)).then((r) => { if (!r.ok) throw new Error(`icons.webp ${r.status}`); return r.blob(); }).then((b) => createImageBitmap(b))
    .then((b) => { img = b; for (const fn of waiting) fn(); waiting = []; }).catch((e) => { console.warn('the icons did not load; the drawn ones stand in', e.message); });
}
export function iconsReady(fn) { if (img) fn(); else waiting.push(fn); }
export function iconArt(id) {
  if (!img) return null;
  const i = MAP.of[id] ?? (/^sheet:/.test(id) ? MAP.of.guidemap : undefined), r = MAP.at[i]; // (every map sheet is a folded map)
  return r ? { img, x: r[0], y: r[1], w: r[2], h: r[3] } : null;
}
