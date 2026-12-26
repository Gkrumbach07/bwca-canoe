// Cribbage for two, to 61 (once round the board): the rules only, no drawing. One game keeps the truth (the one whose deck
// it is); a friend's moves come to it over the relay and what they may see goes back (view()). pastimes.js lays it out.
//   const G = deal(newGame(['You', 'Sam'])); act(G, who, { do: 'crib', cards: [a, b] }) · { do: 'play', card } · { do: 'go' } · { do: 'on' }
// A card is 0..51: rank c % 13 (0 the ace), suit floor(c / 13).
export const RANK = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'], SUIT = ['♣', '♦', '♥', '♠'];
export const rank = (c) => c % 13, suit = (c) => Math.floor(c / 13), worth = (c) => Math.min(10, rank(c) + 1), name = (c) => RANK[rank(c)] + SUIT[suit(c)];
const TARGET = 61, other = (p) => 1 - p;

export function newGame(names, rand = Math.random) { return { names, scores: [0, 0], dealer: rand() < 0.5 ? 0 : 1, phase: 'deal', rand, n: 0 }; }
export function deal(G) {
  const d = [...Array(52).keys()]; for (let i = 51; i > 0; i--) { const j = Math.floor(G.rand() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
  Object.assign(G, { deck: d.slice(12), hands: [d.slice(0, 6), d.slice(6, 12)].map((h) => h.sort((a, b) => rank(a) - rank(b))), kept: [null, null], crib: [], starter: null, pile: [], run: [], count: 0, turn: other(G.dealer), said: [false, false], show: null, ready: [false, false], phase: 'crib', say: '' }); G.n++; return G;
}
function peg(G, who, n, why) { if (!n || G.phase === 'over') return; G.scores[who] = Math.min(TARGET, G.scores[who] + n); G.say = `${G.names[who]}: ${why} ${n}`; if (G.scores[who] >= TARGET) { G.phase = 'over'; G.won = who; } }

// a hand of four with the card turned up → { n, parts: [[what, points]] }
export function score(four, up, crib = false) {
  const all = up === null ? four : [...four, up], parts = []; let n15 = 0, pairs = 0;
  for (let m = 1; m < 1 << all.length; m++) { let s = 0; for (let i = 0; i < all.length; i++) if (m & (1 << i)) s += worth(all[i]); if (s === 15) n15++; }
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) if (rank(all[i]) === rank(all[j])) pairs++;
  const c = Array(14).fill(0); for (const x of all) c[rank(x)]++; let best = 0; for (let i = 0; i < 13; i++) { let l = 0, k = 1; while (c[i + l]) k *= c[i + l++]; if (l >= 3) { best = Math.max(best, l * k); i += l; } }
  if (n15) parts.push(['fifteens', n15 * 2]); if (pairs) parts.push([pairs > 1 ? 'pairs' : 'a pair', pairs * 2]); if (best) parts.push([best > 5 ? 'runs' : 'a run', best]);
  if (four.length === 4 && four.every((x) => suit(x) === suit(four[0]))) { const five = up !== null && suit(up) === suit(four[0]); if (five || !crib) parts.push(['a flush', five ? 5 : 4]); }
  if (up !== null && four.some((x) => rank(x) === 10 && suit(x) === suit(up))) parts.push(['his nobs', 1]);
  return { n: parts.reduce((s, p) => s + p[1], 0), parts };
}
// what the last card laid on the run is good for
export function pegging(run, count) {
  let n = 0; const why = []; if (count === 15) { n += 2; why.push('fifteen'); } if (count === 31) { n += 2; why.push('thirty-one'); }
  let k = 1; while (k < run.length && rank(run[run.length - 1 - k]) === rank(run[run.length - 1])) k++; if (k > 1) { n += k * (k - 1); why.push(['', '', 'a pair', 'three of them', 'four of them'][k]); }
  for (let l = run.length; l >= 3; l--) { const r = run.slice(-l).map(rank).sort((a, b) => a - b); if (r.every((x, i) => !i || x === r[i - 1] + 1)) { n += l; why.push(`a run of ${l}`); break; } }
  return { n, why: why.join(' and ') };
}
export const canPlay = (G, who) => G.hands[who].some((c) => G.count + worth(c) <= 31);

function next(G) { // whose card is it; nobody can: the last card's point, and the count begins again
  if (G.phase !== 'play') return;
  if (!G.hands[0].length && !G.hands[1].length) { if (G.count !== 31 && G.count) peg(G, G.last, 1, 'last card for'); if (G.phase === 'play') show(G); return; }
  if (G.count === 31 || (!canPlay(G, 0) && !canPlay(G, 1))) { if (G.count !== 31) peg(G, G.last, 1, 'a go for'); if (G.phase !== 'play') return; G.count = 0; G.run = []; G.turn = other(G.last); if (!G.hands[G.turn].length) G.turn = G.last; return; }
  const o = other(G.last); G.turn = canPlay(G, o) ? o : G.last;
}
function show(G) {
  const nd = other(G.dealer), S = []; G.phase = 'show';
  for (const [who, cards, crib] of [[nd, G.kept[nd], false], [G.dealer, G.kept[G.dealer], false], [G.dealer, G.crib, true]]) { const s = score(cards, G.starter, crib); S.push({ who, cards, crib, ...s }); if (G.phase !== 'over') peg(G, who, s.n, crib ? 'the crib,' : 'the hand,'); }
  G.show = S;
}
export function act(G, who, a) {
  if (!a || (who !== 0 && who !== 1)) return false;
  if (a.do === 'crib' && G.phase === 'crib' && !G.kept[who] && Array.isArray(a.cards) && a.cards.length === 2 && a.cards[0] !== a.cards[1] && a.cards.every((c) => G.hands[who].includes(c))) {
    G.hands[who] = G.hands[who].filter((c) => !a.cards.includes(c)); G.kept[who] = G.hands[who].slice(); G.crib.push(...a.cards);
    if (G.kept[0] && G.kept[1]) { G.starter = G.deck[Math.floor(G.rand() * G.deck.length)]; G.phase = 'play'; G.say = `${name(G.starter)} turned up`; if (rank(G.starter) === 10) peg(G, G.dealer, 2, 'his heels for'); } return true;
  }
  if (a.do === 'play' && G.phase === 'play' && G.turn === who && G.hands[who].includes(a.card) && G.count + worth(a.card) <= 31) {
    G.hands[who] = G.hands[who].filter((c) => c !== a.card); G.count += worth(a.card); G.run.push(a.card); G.pile.push({ c: a.card, who }); G.last = who; G.say = `${G.names[who]}: ${G.count}`; const p = pegging(G.run, G.count); peg(G, who, p.n, `${p.why} for`); next(G); return true;
  }
  if (a.do === 'on' && (G.phase === 'show' || G.phase === 'over')) { G.ready[who] = true; if (G.ready[0] && G.ready[1]) { if (G.phase === 'over') { G.scores = [0, 0]; G.won = undefined; } G.dealer = other(G.dealer); deal(G); } return true; }
  return false;
}
// what one of them may see
export function view(G, who) { const v = { me: who, names: G.names, scores: G.scores, dealer: G.dealer, phase: G.phase, hand: G.hands[who], theirs: G.hands[other(who)].length, kept: !!G.kept[who], starter: G.starter, pile: G.pile, run: G.run, count: G.count, turn: G.turn, say: G.say, won: G.won, ready: G.ready, n: G.n }; if (G.phase === 'show' || G.phase === 'over') v.show = G.show; return v; }

// the other hand, when you play alone: a fair player, no more
export function think(G, who) {
  if (G.phase === 'crib' && !G.kept[who]) { const h = G.hands[who]; let best = null, bs = -99; for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) { const four = h.filter((_, k) => k !== i && k !== j), g = rank(h[i]) === rank(h[j]) || worth(h[i]) + worth(h[j]) === 15 ? 2 : 0, s = score(four, null).n + (G.dealer === who ? g : -g); if (s > bs) { bs = s; best = [h[i], h[j]]; } } return { do: 'crib', cards: best }; }
  if (G.phase === 'play' && G.turn === who) { let best = null, bs = -99; for (const c of G.hands[who]) { const n = G.count + worth(c); if (n > 31) continue; const s = pegging([...G.run, c], n).n * 3 + (n === 5 || n === 21 ? -2 : 0) + worth(c) * 0.05; if (s > bs) { bs = s; best = c; } } return best === null ? null : { do: 'play', card: best }; }
  if ((G.phase === 'show' || G.phase === 'over') && !G.ready[who]) return { do: 'on' };
  return null;
}
