// The rules of src/cribbage.js: known hands, then whole games to 61 played out by themselves. Exits non-zero on a failure.
import { newGame, deal, act, think, score, pegging, RANK, SUIT } from '../src/cribbage.js';
const c = (s) => RANK.indexOf(s.slice(0, -1)) + 13 * SUIT.indexOf(s.slice(-1)), H = (s) => s.split(' ').map(c); let bad = 0;
const is = (what, a, b) => { if (a !== b) { bad++; console.log('FAIL', what, a, 'not', b); } else console.log('PASS', what, a); };
is('the perfect hand', score(H('5♣ 5♦ 5♥ J♠'), c('5♠')).n, 29); is('4 5 5 6 + 6', score(H('4♣ 5♦ 5♥ 6♠'), c('6♣')).n, 24); is('a flush of four', score(H('2♣ 4♣ 6♣ Q♣'), c('9♦')).n, 8 /* 4 for the flush, 2-4-9 and 6-9 */); is('no flush of four in the crib', score(H('2♣ 4♣ 6♣ Q♣'), c('9♦'), true).n, 4); is('nothing', score(H('2♣ 4♦ 6♥ 8♠'), c('K♦')).n, 0);
is('a pair on the table', pegging(H('7♣ 7♦'), 14).n, 2); is('a run out of order', pegging(H('3♣ 5♦ 4♥'), 12).n, 3); is('thirty-one', pegging(H('K♣ Q♦ A♥ J♠'), 31).n, 2);
let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, wins = [0, 0]; let stuck = 0;
for (let g = 0; g < 300; g++) { const G = deal(newGame(['a', 'b'], rnd)); let k = 0; while (G.phase !== 'over' && k++ < 4000) { let did = false; for (const w of [0, 1]) { const a = think(G, w); if (a && act(G, w, a)) { did = true; if (G.phase === 'over') break; } } if (!did) break; if (G.count > 31) bad++; } if (G.phase !== 'over') stuck++; else wins[G.won]++; }
is('games that stuck', stuck, 0); is('games won by either', wins[0] > 100 && wins[1] > 100, true); process.exit(bad ? 1 : 0);
