// The book's pack side: all you carry open at once, the canoe's floor. A pack moved along the floor, out to your back and
// back in, an item dropped on a pack in the hull. `node scripts/pack-look.mjs --out out-pack`
import { createRequire } from 'node:module'; import { mkdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)(process.env.PW), OUT = process.argv[process.argv.indexOf('--out') + 1]; mkdirSync(OUT, { recursive: true });
let bad = 0; const log = (...a) => console.log(new Date().toISOString().slice(11, 23), ...a), ok = (n, p, m) => { if (!p) bad++; log(p ? 'PASS' : 'FAIL', n, JSON.stringify(m ?? '')); };
const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-angle=metal', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
p.on('pageerror', (e) => { bad++; log('pageerror', e.message, (e.stack || '').split('\n')[1]); });
await p.goto(`${process.env.APP}/?map=small`);
await p.waitForFunction(() => window.__game && window.__game.title && typeof window.__game.step === 'function', null, { timeout: 60000, polling: 200 });
const made = await p.evaluate(async () => {
  const g = window.__game, w = g.world; g.title.setPick('sandbox'); await g.title.newSeason(w.entryPoints.find((e) => e.ep === 30), { confirm: false }); if (g.outfitter.open) g.outfitter.hide();
  const inv = g.inventory; for (const it of ['pack4', 'pack3', 'barrel30', 'bucket']) if (!inv.containers.some((c) => c.item === it && c.where === 'canoe')) inv.addContainer(it, 'canoe');
  return inv.containers.map((c) => `${c.item}:${c.where}`);
});
log('things', made.join(' '));
await p.waitForTimeout(1200); await p.keyboard.press('i'); await p.waitForTimeout(700);
await p.evaluate(() => window.__game.journal.pack.mine.openAt('canoe')); await p.waitForTimeout(500);
await p.screenshot({ path: `${OUT}/0.jpg`, type: 'jpeg', quality: 85 });
const at = (it) => p.evaluate((it) => window.__game.inventory.containers.filter((c) => c.item === it).map((c) => ({ id: c.id, where: c.where, floor: c.floor || null, n: c.grid.length }))[0], it);
const box = async (sel) => { const e = await p.$(sel); return e ? e.boundingBox() : null; };
const drag = async (a, x, y) => { await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await p.mouse.down(); await p.mouse.move(x - 9, y - 9, { steps: 5 }); await p.mouse.move(x, y, { steps: 3 }); await p.mouse.up(); await p.waitForTimeout(350); };
let q = await at('barrel30'), f = await box('.cf'), t = await box(`.cf-thing[data-tab="${q.id}"]`);
ok('the canoe’s floor shows the barrel', !!(f && t), q);
if (f && t) {
  await drag(t, f.x + f.width * 0.12, f.y + f.height * 0.5); const q1 = await at('barrel30'); ok('moved along the floor', q1.where === 'canoe' && q1.floor && q1.floor[0] <= 1, q1);
  t = await box(`.cf-thing[data-tab="${q.id}"]`); const back = await box('.slot[data-dz=back]'), chest = await box('.slot[data-dz=chest]'); await drag(t, chest.x + chest.width / 2, chest.y + chest.height / 2); ok('out of the hull onto your chest', (await at('barrel30')).where === 'chest', await at('barrel30'));
  const p4 = await at('pack4'); t = await box(`.cf-thing[data-tab="${p4.id}"]`); await drag(t, back.x + back.width / 2, back.y + back.height / 2); ok('a pack onto your back', (await at('pack4')).where === 'back', await at('pack4'));
  await p.screenshot({ path: `${OUT}/1.jpg`, type: 'jpeg', quality: 85 });
  const both = await p.evaluate(() => { const m = document.querySelector('.mn-tabs'), r = [...m.querySelectorAll('.ct')].map((e) => e.getBoundingClientRect()), pg = m.querySelector('.tabpage'); return { grids: r.length, side: pg.scrollHeight - pg.clientHeight, wide: document.querySelector('.mine').scrollWidth - document.querySelector('.mine').clientWidth }; });
  ok('the back and the chest open at once, nothing to scroll at 1280 × 720', both.grids >= 2 && both.side <= 1 && both.wide <= 1, both);
  { const it = await p.$(`.tp-col .ig[data-cid="${q.id}"] .ig-item`), p3 = await at('pack3'), to = await box(`.cf-thing[data-tab="${p3.id}"]`), was = (await at('barrel30')).n;
    if (it && to) { await drag(await it.boundingBox(), to.x + to.width / 2, to.y + to.height / 2); const p3b = await at('pack3'), now = (await at('barrel30')).n; ok('an item dropped on a pack in the hull goes in it', now === was - 1 && p3b.n >= p3.n, { barrel: [was, now], pack: [p3.n, p3b.n] }); } else ok('an item to drop on a pack', false); }
  t = await box('.slot[data-dz=chest] .slot-frame'); f = await box('.cf'); await drag(t, f.x + f.width * 0.85, f.y + f.height * 0.5); const q2 = await at('barrel30'); ok('back into the hull where it was put', q2.where === 'canoe' && q2.floor && q2.floor[0] >= 8, q2);
  const kept = await p.evaluate(() => { const i = window.__game.inventory, s = JSON.parse(JSON.stringify(i.serialize())), f = i.containers.find((c) => c.item === 'barrel30').floor; i.restore(s); return [f, i.containers.find((c) => c.item === 'barrel30').floor]; }); ok('its place is saved', JSON.stringify(kept[0]) === JSON.stringify(kept[1]) && kept[0], kept);
  await p.screenshot({ path: `${OUT}/2.jpg`, type: 'jpeg', quality: 85 });
}
log(bad ? `${bad} FAIL` : 'all pass'); await b.close(); process.exit(bad ? 1 : 0);
