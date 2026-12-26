// A table script on the small map (`--map small`): the index as the game has it there (world.js: the release's fixes in, keyPlaces,
// shrink), in place, stamped for it, before the script reads anything off it. The tables go to src/small/.
import fs from 'node:fs';
import path from 'node:path';
export const small = process.argv[process.argv.indexOf('--map') + 1] === 'small' && process.argv.includes('--map');
export const outOf = (root, name) => path.join(root, small ? 'src/small' : 'src', name);
export async function onMap(vite, index, root) {
  if (!small) return null;
  (await vite.ssrLoadModule('/src/scale.js')).setScale(true);
  const { World } = await vite.ssrLoadModule('/src/world.js');
  const j = (f) => { try { return JSON.parse(fs.readFileSync(path.join(root, 'src', f), 'utf8')); } catch { return null; } };
  const w = new World(index, '', j('world-fixes.json'), j('ep-fixes.json'));
  w.keyPlaces(); w.shrink();
  fs.mkdirSync(path.join(root, 'src/small'), { recursive: true });
  return w;
}
