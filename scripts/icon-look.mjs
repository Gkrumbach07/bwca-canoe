// The items' pictures where they are drawn: the pack open with many things, three shelves, the fire's card with the grate
// full; and what a drag costs (a thing carried round the open book: time a pointer move takes, long frames, and whether
// anything was decoded). `--old` refuses the atlas, so the drawn icons stand in (the picture before, and the fallback).
//   node scripts/icon-look.mjs --out out-icon [--old 1]
import { createRequire } from 'node:module'; import { mkdirSync } from 'node:fs';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const { chromium } = createRequire(import.meta.url)(process.env.PW), OUT = arg('out', 'out-icon'), OLD = !!arg('old', ''); mkdirSync(OUT, { recursive: true });
let bad = 0; const log = (...a) => console.log(new Date().toISOString().slice(11, 23), ...a), ok = (n, p, m) => { if (!p) bad++; log(p ? 'PASS' : 'FAIL', n, JSON.stringify(m ?? '')); };
const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-angle=metal', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await (await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 })).newPage();
p.on('pageerror', (e) => { bad++; log('pageerror', e.message, (e.stack || '').split('\n')[1]); });
if (OLD) await p.route(/icons\.webp/, (r) => r.abort());
await p.goto(`${process.env.APP}/?map=small`, { timeout: 200000 });
await p.waitForFunction(() => window.__game && window.__game.title && typeof window.__game.step === 'function', null, { timeout: 200000, polling: 200 });
const shot = async (n) => { await p.waitForTimeout(500); await p.screenshot({ path: `${OUT}/${n}.jpg`, type: 'jpeg', quality: 90 }); };
const full = await p.evaluate(async () => {
  const g = window.__game, w = g.world; g.settings.set('quality', 'low'); g.title.setPick('sandbox'); await g.title.newSeason(w.entryPoints.find((e) => e.ep === 30), { confirm: false }); if (g.outfitter.open) g.outfitter.hide();
  g.renderer.setPixelRatio(1);
  const inv = g.inventory; for (const it of ['pack4', 'pack3', 'barrel60', 'tacklebox', 'bucket']) if (!inv.containers.some((c) => c.item === it)) inv.addContainer(it, 'canoe');
  const put = (it, ids) => { const c = inv.containers.find((k) => k.item === it), no = []; for (const id of ids) if (!c || !inv.put(c.id, id, { quiet: true })) no.push(id); return no; };
  const out = { pack4: put('pack4', ['dome', 'sleepingbag', 'net', 'chair', 'tarp', 'axehead', 'saw', 'stove', 'fuel', 'camera', 'knife', 'headnet', 'toque', 'headlamp2']),
    pack3: put('pack3', ['clothes', 'rainjacket', 'pump', 'yokepads', 'gravity', 'tablets', 'dillybobs', 'guidemap', 'hatchet', 'luckycap', 'brassreel', 'blueberries', 'chanterelles', 'strawberries']),
    barrel60: put('barrel60', ['meal:breakfast', 'meal:supper', 'meal:freeze', 'meal:pancakes', 'meal:bannock', 'meal:chili', 'snack:trailmix', 'snack:jerky', 'snack:chocolate', 'snack:sausage', 'snack:granola', 'snack:apricots', 'snack:tortilla', 'coffee', 'cocoa', 'fillet:walleye', 'fried:walleye', 'fish:walleye', 'fish:pike']) };
  inv.emit('containers'); return out;
});
log('did not fit', JSON.stringify(full));
await p.waitForTimeout(1500); await p.keyboard.press('i'); await p.waitForTimeout(900);
for (const it of ['pack4', 'pack3', 'barrel60']) { await p.evaluate((it) => { const g = window.__game, c = g.inventory.containers.find((k) => k.item === it); g.journal.pack.mine.openAt(c.id); }, it); await shot(`pack-${it}`); }
const kind = await p.evaluate(() => { const c = document.querySelectorAll('.ig-item canvas'); return { items: c.length, dpr: window.devicePixelRatio }; }); ok('the book draws things', kind.items > 8, kind);
// the drag: 240 moves round the page with a thing in hand, turned on the way
{
  const it = await p.$('.ig-item .ig-pic'), r = await it.boundingBox(), cdp = await p.context().newCDPSession(p); await cdp.send('Performance.enable');
  const M = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
  await p.evaluate(() => { const d = (window.__drag = { ms: [], gaps: [], imgs: 0 }); let t0 = 0; window.addEventListener('pointermove', () => { t0 = performance.now(); }, true); window.addEventListener('pointermove', () => { d.ms.push(performance.now() - t0); }); let l = performance.now(); const f = () => { const n = performance.now(); d.gaps.push(n - l); l = n; if (!d.stop) requestAnimationFrame(f); }; requestAnimationFrame(f);
    const di = CanvasRenderingContext2D.prototype.drawImage; CanvasRenderingContext2D.prototype.drawImage = function (s, ...a) { if (s instanceof ImageBitmap && s.width === 2048) d.imgs++; return di.call(this, s, ...a); }; });
  await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await p.mouse.down(); const m0 = await M();
  for (let i = 0; i < 240; i++) { const a = i / 24; await p.mouse.move(700 + Math.cos(a) * 380, 420 + Math.sin(a * 1.3) * 240); if (i === 80 || i === 160) await p.keyboard.press('r'); if (i === 120) await p.screenshot({ path: `${OUT}/drag.jpg`, type: 'jpeg', quality: 85 }); }
  const m1 = await M(); await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await p.mouse.up();
  const d = await p.evaluate(() => { const d = window.__drag; d.stop = true; const q = (l, f) => +l.slice().sort((a, b) => a - b)[Math.floor(l.length * f)].toFixed(2); return { moves: d.ms.length, moveMs: { median: q(d.ms, 0.5), p95: q(d.ms, 0.95), max: q(d.ms, 0.9999) }, frameMs: { median: q(d.gaps, 0.5), p95: q(d.gaps, 0.95), max: q(d.gaps, 0.9999) }, cutFromAtlas: d.imgs }; });
  log('drag', JSON.stringify({ ...d, layouts: m1.LayoutCount - m0.LayoutCount, layoutMs: +((m1.LayoutDuration - m0.LayoutDuration) * 1000).toFixed(1), styleMs: +((m1.RecalcStyleDuration - m0.RecalcStyleDuration) * 1000).toFixed(1), scriptMs: +((m1.ScriptDuration - m0.ScriptDuration) * 1000).toFixed(0) }));
  ok('nothing is cut from the atlas while a thing is dragged', d.cutFromAtlas === 0, d.cutFromAtlas);
}
await p.evaluate(() => window.__game.journal.close());
for (const kind of ['food', 'tackle', 'lure', 'gear']) {
  const r = await p.evaluate((kind) => { const g = window.__game, o = g.outfitter, e = g.world.entryPoints.find((x) => x.ep === 30), l = (o.landings || []).find((x) => x.ep === 30) || { ep: 30, name: e.name, x: e.x, z: e.z }; o.openShelf(kind, l); return { open: o.shelfOpen, n: document.querySelectorAll('#shelf .ig-item').length }; }, kind);
  ok(`the ${kind} shelf`, r.open && r.n > 1, r); await shot(`shelf-${kind}`); await p.evaluate(() => window.__game.outfitter.shelf.close());
}
// the fire's card: the grate over a lit fire, a pot, a small pot, pancakes and a fillet
const fire = await p.evaluate(async () => {
  const g = window.__game, W = g.world, inv = g.inventory, m = await import('/src/lookboard.js'), ep = W.entryPoints.find((e) => e.ep === 30), s = W.campsites.slice().sort((a, b) => Math.hypot(a.x - ep.x, a.z - ep.z) - Math.hypot(b.x - ep.x, b.z - ep.z))[1];
  await g.player.teleport(s.x, s.z); await new Promise((r) => setTimeout(r, 6000)); const c = g.camp.nearestSite(s.x, s.z, 80, true), F = c.layout.fire;
  m.place(g, { mode: 'walk', x: F.x + 1.4, z: F.z, heading: Math.PI, canoe: [3.2, 0] }); for (let i = 0; i < 10; i++) g.step(1 / 30, 6);
  const near = () => { const n = typeof g.nearby.objects === 'function' ? g.nearby.objects() : []; return n.find((o) => o.kind === 'fire'); }, o = near(), gr = inv.containers.find((k) => k.item === 'grate' && k.at && Math.hypot(k.at.x - F.x, k.at.z - F.z) < 1), out = [];
  if (gr) { for (const id of ['pot', 'potsmall']) out.push([id, !!inv.nestNew(gr, id)]); for (const id of ['meal:supper', 'fillet:walleye', 'hot:pancakes']) out.push([id, !!inv.put(gr.id, id, { quiet: true })]); inv.emit('containers'); }
  return { opened: o ? g.cards.open('fire', o) : null, out };
});
ok('the fire’s card', !!fire.opened, fire); await shot('cook');
log(bad ? `${bad} FAIL` : 'all pass'); await b.close(); process.exit(bad ? 1 : 0);
