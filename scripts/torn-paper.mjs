// The torn sheet every slip of paper is cut from (src/ink.css): a nine-slice SVG, its edges wobbling as torn card does and
// meeting themselves at the slice lines, so the sides repeat without a step.   node scripts/torn-paper.mjs > src/torn.svg
const W = 300, H = 180, S = 24, STEP = 6;
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const wob = (n) => { const a = []; let v = 0; for (let i = 0; i <= n; i++) { v = v * 0.55 + (rnd() - 0.5) * 3.1; a.push(v); } return a; };
const side = (len) => { // offsets along one side; the two slice lines carry the same offset
  const n = Math.round(len / STEP), a = wob(n), i0 = Math.round(S / STEP), i1 = n - i0; const d = a[i1] - a[i0]; for (let i = i0; i <= n; i++) a[i] -= d * Math.min(1, (i - i0) / (i1 - i0)); return a; };
const run = (len, at) => side(len).map((o, i, a) => at(i * STEP, i === 0 || i === a.length - 1 ? 0 : o));
const M = 5, f = (v) => v.toFixed(1);
const top = run(W - 2 * M, (t, o) => [M + t, M + o]), right = run(H - 2 * M, (t, o) => [W - M + o, M + t]), bot = run(W - 2 * M, (t, o) => [W - M - t, H - M + o]), left = run(H - 2 * M, (t, o) => [M + o, H - M - t]);
const d = `M${[...top, ...right.slice(1), ...bot.slice(1), ...left.slice(1)].map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}Z`;
console.log(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><path d="${d}" fill="#2b2a33" fill-opacity=".22" transform="translate(0 2)"/><path d="${d}" fill="#d5c4a2"/><path d="${d}" fill="#f2e8d5" transform="translate(${W / 2} ${H / 2}) scale(${f((W - 4) / W * 1000) / 1000} ${f((H - 4) / H * 1000) / 1000}) translate(${-W / 2} ${-H / 2})"/></svg>`);
