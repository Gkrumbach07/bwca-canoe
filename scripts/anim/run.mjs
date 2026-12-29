// The animation lab, headless: every motion of lab.js measured and drawn as a strip, the strips stacked in sheets.
//   APP=http://localhost:5311 node scripts/anim/run.mjs --out <dir> [--only 'hop,walk'] [--fps 60]
// slideRate, slideMax: m/s the heel or ball touching the ground moves over it (0 = planted), mean and worst; gapMax: how far
// off the ground a foot the gait has planted is drawn (m; the leg too short for it), gap: the share of the stance so; hip: the pelvis' range; jerk: the largest change of a bone's turn from a frame to the next
// (degrees; a cut); yawStep / yawAcc: the body's turn in a frame and its change; grip: a hand short of its hold (m).
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { launch, APP, log } from '../gl-e-lib.mjs';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const out = path.resolve(arg('out', 'anim-out')), only = arg('only', ''), fps = +arg('fps', 60); mkdirSync(out, { recursive: true });
const b = await launch(), p = await (await b.newContext({ viewport: { width: 900, height: 600 } })).newPage();
p.on('pageerror', (e) => log('pageerror', e.message)); p.on('console', (m) => { if (m.type() === 'error') log('console', m.text().slice(0, 300)); });
await p.goto(`${APP}/scripts/anim/lab.html`); await p.waitForFunction(() => window.lab, null, { timeout: 60000 });
const names = (await p.evaluate(() => window.lab.names)).filter((n) => !only || only.split(',').some((o) => n.includes(o)));
const all = {}, sheets = [];
for (const n of names) {
  try { const r = await p.evaluate(({ n, fps }) => window.lab.run(n, { fps }), { n, fps }); all[n] = r.m; sheets.push(r.sheet); if (arg('track', '')) writeFileSync(path.join(out, `${n.replace(/\W+/g, '-')}.track.json`), JSON.stringify(r.track)); log(n.padEnd(24), JSON.stringify(r.m)); }
  catch (e) { log('FAIL', n, e.message.split('\n')[0]); }
}
writeFileSync(path.join(out, 'metrics.json'), JSON.stringify(all, null, 1));
for (let i = 0; i < sheets.length; i += 6) {
  const url = await p.evaluate(async (L) => { const im = await Promise.all(L.map((u) => new Promise((r) => { const q = new Image(); q.onload = () => r(q); q.src = u; }))); const c = document.createElement('canvas'); c.width = im[0].width; c.height = im.reduce((a, q) => a + q.height + 4, 0); const g = c.getContext('2d'); let y = 0; for (const q of im) { g.drawImage(q, 0, y); y += q.height + 4; } return c.toDataURL('image/jpeg', 0.88); }, sheets.slice(i, i + 6));
  writeFileSync(path.join(out, `sheet-${i / 6 + 1}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
}
await b.close();
