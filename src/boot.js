// The page's first module: the map is settled (season-map.js, from the season's own save), then the game is read. Many
// modules work out positions as they are evaluated, so none of them may come in before the map is known.
import './season-map.js';
import('./main.js').catch((e) => { console.error(e); const m = document.getElementById('loading-msg'); if (m) m.textContent = 'The game could not load. Reload the page to try again.'; });
