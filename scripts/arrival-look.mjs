// The lake's card: first arrivals on a few waters, then back on the first. `node scripts/arrival-look.mjs --out out-arrive`
import { createRequire } from 'node:module'; import { mkdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)(process.env.PW), OUT = process.argv[process.argv.indexOf('--out') + 1]; mkdirSync(OUT, { recursive: true });
const log = (...a) => console.log(new Date().toISOString().slice(11, 23), ...a), b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-angle=metal', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
let errors = 0; p.on('pageerror', (e) => { errors++; log('pageerror', e.message, (e.stack || '').split('\n')[1]); });
await p.goto(`${process.env.APP}/?map=small`);
await p.waitForFunction(() => window.__game && window.__game.title && typeof window.__game.step === 'function', null, { timeout: 60000, polling: 200 });
await p.evaluate(async () => { const g = window.__game; g.title.setPick('sandbox'); await g.title.newSeason(g.world.entryPoints.find((e) => e.ep === 30), { confirm: false }); if (g.outfitter.open) g.outfitter.hide(); });
await p.waitForTimeout(1500);
let n = 0;
for (const name of ['Lake One', 'Snowbank Lake', 'Clearwater Lake', 'Lake Two', 'Lake One']) {
  const r = await p.evaluate(async (name) => {
    const g = window.__game, w = g.world, l = w.lakes.filter((q) => q && q.name === name && Math.hypot(q.cx + 6500, q.cz - 6000) < 9000).sort((a, b) => b.cells - a.cells)[0]; if (!l) return null;
    const c = w.campsites.find((c) => c.lake === l.id && c.access && c.access.landing), t = c ? c.access.landing : [l.cx, l.cz];
    let at = null; for (let r = 4; r < 80 && !at; r += 3) for (let a = 0; a < 6.28; a += 0.4) { const x = t[0] + Math.cos(a) * r, z = t[1] + Math.sin(a) * r; if (w.lakeIdAt(x, z) === l.id && w.shoreAt(x, z) < -4) { at = [x, z]; break; } }
    const T0 = performance.now(); await g.player.teleport(...(at || t)); g.player.mode = 'paddle';
    const el = document.getElementById('arrive'), t0 = performance.now(); let worst = 0, last = t0, up = null;
    while (performance.now() - t0 < 4500) { await new Promise(requestAnimationFrame); const n = performance.now(); worst = Math.max(worst, n - last); last = n; if (up === null && el.classList.contains('show')) up = Math.round(n - t0); if (up !== null && n - t0 > up + 900) break; }
    return { up, worst: Math.round(worst), text: el.classList.contains('show') ? el.innerText.replace(/\s*\n\s*/g, ' | ') : '', place: document.getElementById('place').classList.contains('show') ? document.getElementById('place-name').textContent : '' };
  }, name);
  log(name, JSON.stringify(r)); await p.screenshot({ path: `${OUT}/${n++}.jpg`, quality: 80, type: 'jpeg' });
}
log('errors', errors); await b.close();
