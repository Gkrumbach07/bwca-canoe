// The goods the wildlife round put on the tackle shelf: bought at the store with money, as a player does, and used from the hand.
//   node scripts/shop-new.mjs [--map small|big] --out out
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const APP = process.env.APP || 'http://localhost:5293';
const RELAY = process.env.RELAY || 'ws://localhost:8793';
const OUT = path.resolve(arg('out', 'small-out'));
mkdirSync(OUT, { recursive: true });

function findPw() {
  if (process.env.PW) return process.env.PW;
  const base = path.join(homedir(), '.npm/_npx');
  for (const d of existsSync(base) ? readdirSync(base) : []) { const p = path.join(base, d, 'node_modules/playwright-core'); if (existsSync(p)) return p; }
  return 'playwright-core';
}
function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const base = path.join(homedir(), 'Library/Caches/ms-playwright');
  const shells = existsSync(base) ? readdirSync(base).filter((d) => d.startsWith('chromium_headless_shell-')).sort().reverse() : [];
  for (const s of shells) for (const d of readdirSync(path.join(base, s))) { const p = path.join(base, s, d, 'chrome-headless-shell'); if (existsSync(p)) return p; }
  return undefined;
}
const { chromium } = createRequire(import.meta.url)(findPw());
const launch = () => chromium.launch({ executablePath: findChrome(), args: ['--use-angle=metal', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const browsers = [];
const log = (...a) => console.log(new Date().toISOString().slice(11, 23), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const result = (name, pass, more = {}) => { results.push({ name, pass, ...more }); log(pass ? 'PASS' : 'FAIL', name, JSON.stringify(more)); };

const MAP = arg('map', 'small'), errs = [];
const b = await launch(), P = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
P.on('pageerror', (e) => { errs.push(e.message); log('pageerror', (e.stack || e.message).slice(0, 600)); });
const until = async (fn, a, timeout = 120000) => { const t = Date.now(); while (Date.now() - t < timeout) { try { if (await P.evaluate(fn, a)) return true; } catch { /* the page is loading */ } await sleep(300); } throw new Error('timed out: ' + String(fn).slice(0, 120)); };
const shot = (n) => P.screenshot({ path: path.join(OUT, `${n}.jpg`), quality: 84, type: 'jpeg' });
try {
  await P.goto(`${APP}/?map=${MAP}&story=0`);
  await until(() => window.__game && window.__game.title && typeof window.__game.step === 'function', null, 200000);
  await P.evaluate(async () => { const g = window.__game, ep = g.world.entryPoints.find((e) => e.ep === 30); g.title.setPick('adventure'); await g.title.newSeason(ep, { confirm: false }); });
  await until(() => window.__game.title.state === 'game' && !window.__game.player.teleporting); await sleep(3000);
  const up = await P.evaluate(() => { const g = window.__game, o = g.outfitter; o.arrival = null; if (o.open) o.hide(); if (o.profile.money < 60) o.profile.money = 60; o.openShelf('tackle', o.nearest(g.player.x, g.player.z).l); return { open: o.shelfOpen, money: o.profile.money, sandbox: !!o.sandbox }; });
  await sleep(1500); await shot('shelf');
  const seen = await P.evaluate(() => Object.fromEntries(['hammock', 'nightline', 'cards'].map((id) => { const el = document.querySelector(`.ig-shelf .ig-item[data-id="${id}"]`); if (el) el.scrollIntoView({ block: 'center' }); return [id, !!el]; })));
  result('1 the three stand on the tackle shelf', up.open && Object.values(seen).every(Boolean), { up, seen });
  const tags = await P.evaluate(() => { const o = window.__game.outfitter; return ['hammock', 'nightline', 'cards'].map((id) => [id, (o.shop.shelfStock('tackle', o.at.ep).find((s) => s.id === id) || {}).price]); }); // (each store has its own prices)
  for (const [id, price] of tags) {
    const get = () => P.evaluate((id) => { const g = window.__game; return { money: g.outfitter.profile.money, n: g.inventory.count(id, { reachable: false }) }; }, id);
    const was = await get(), el = await P.$(`.ig-shelf .ig-item[data-id="${id}"]`); if (!el) { result(`2 ${id} bought`, false, { none: true }); continue; }
    await el.scrollIntoViewIfNeeded(); await sleep(300); await el.dblclick(); await sleep(900); const now = await get();
    result(`2 ${id} bought by a double click, paid once`, now.n === was.n + 1 && was.money - now.money === price, { was, now, price });
  }
  await shot('bought'); await P.keyboard.press('Escape'); await sleep(700);
  // the cards from the pack to the hand, and laid down with the left mouse's own verb
  const deck = await P.evaluate(async () => { const g = window.__game, f = g.inventory.find('cards')[0]; if (!f) return { none: true }; const r = g.inventory.toHand(f.c.id, f.e.uid); await new Promise((q) => setTimeout(q, 300)); const used = g.pastimes.use(); await new Promise((q) => setTimeout(q, 500)); return { r: r && (r.ok ?? r), why: r && r.why, from: f.c.item, used, game: !!g.pastimes.game, box: !!document.querySelector('#deck:not([hidden])') }; });
  await shot('deck'); result('3 the bought cards come to the hand and open a game', deck.game && deck.box, deck);
  result('no page errors', !errs.length, { errs });
} catch (e) { result('the run', false, { e: String(e.stack || e).slice(0, 500) }); }
await b.close(); writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 1));
process.exit(results.some((r) => !r.pass) ? 1 : 0);
