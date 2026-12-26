// Every pack, shelf, counter and fire screen photographed, with things of all kinds in them.
//   node scripts/pack-look.mjs [--map small|big] --out out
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
  await P.evaluate(async () => { const g = window.__game, ep = g.world.entryPoints.find((e) => e.ep === 30); g.title.setPick('sandbox'); await g.title.newSeason(ep, { confirm: false }); });
  await until(() => window.__game.title.state === 'game' && !window.__game.player.teleporting); await sleep(3000);
  // things of every kind in the packs, so each ground, chip and bar shows
  log('filled', await P.evaluate(() => { const g = window.__game, inv = g.inventory, o = g.outfitter; o.arrival = null; if (o.open) o.hide(); if (!inv.worn('back')) inv.addContainer('pack3', 'back'); const got = [];
    for (const id of ['meal:breakfast', 'meal:bannock', 'bar', 'jerky', 'gorp', 'pot', 'lighter', 'matches', 'knife', 'cards', 'nightline', 'hammock', 'leeches', 'fuel', 'stick:sharp', 'fish:walleye', 'forage:blueberry', 'summerbag', 'tarp']) { let ok = false; for (const c of inv.reachable()) { try { const r = inv.put(c.id, id); if (r && r.ok !== false) { ok = true; break; } } catch { /* not a thing here */ } } got.push([id, ok]); } return got; }));
  await P.evaluate(() => window.__game.journal.show('pack')); await sleep(1500); await shot('pack-canoe');
  const tabs = await P.evaluate(() => [...document.querySelectorAll('#journal .side.p .ctab')].map((e) => e.textContent.trim().slice(0, 30)));
  for (let i = 0; i < tabs.length; i++) { await P.evaluate((i) => { const e = document.querySelectorAll('#journal .side.p .ctab')[i]; if (e) e.click(); }, i); await sleep(500); await shot(`pack-tab${i}`); }
  // a drag under way: the ghost, the fit
  const it = await P.$('#journal .mn-pockets .ig-item'); if (it) { const q = await it.boundingBox(); await P.mouse.move(q.x + q.width / 2, q.y + q.height / 2); await P.mouse.down(); for (let k = 1; k < 9; k++) await P.mouse.move(q.x + q.width / 2 + k * 14, q.y + q.height / 2 + k * 9); await sleep(250); await shot('pack-drag'); await P.keyboard.press('Escape'); await P.mouse.up(); }
  await P.evaluate(() => { const g = window.__game; if (g.journal.open) g.journal.close(); });
  for (const k of ['food', 'tackle', 'gear', 'lure', 'map']) { await P.evaluate((k) => { const g = window.__game, o = g.outfitter; o.openShelf(k, o.nearest(g.player.x, g.player.z).l); }, k); await sleep(900); await shot(`shelf-${k}`); await P.evaluate(() => window.__game.outfitter.shelf.close()); }
  await P.evaluate(() => { const g = window.__game, o = g.outfitter; o.show(o.nearest(g.player.x, g.player.z).l); }); await sleep(1200); await shot('counter'); await P.evaluate(() => window.__game.outfitter.hide());
  // the fire's card at the nearest ring
  const fire = await P.evaluate(async () => { const g = window.__game, p = g.player, wait = (ms) => new Promise((r) => setTimeout(r, ms)); g.day.setClock(2026, 190, 10.5); let c = null; const W = g.world, ep = W.entryPoints.find((e) => e.ep === 30); await p.teleport(ep.x, ep.z, 0); await wait(4000); c = g.camp.nearestSite(p.x, p.z, 4000, true); if (!c) return { none: true }; await p.teleport(c.x, c.z, 0); await wait(1500); p.mode = 'walk'; p.landing = null; p.speed = 0; if (!p.carry || !p.carry.drop) p.carry = { trail: null, drop: { x: c.x + 6, z: c.z, heading: 0 }, hitCooldown: 0, from: null, choice: false }; p.x = c.x; p.z = c.z; p.foot = { y: p.groundAt(p.x, p.z), vy: 0, air: false, t: 0, land: 0, near: null }; p.placeOnGround(); for (let i = 0; i < 80; i++) { await wait(250); const f = g.inventory.fireNear && g.inventory.fireNear(12); if (f && f.site && f.site.layout) { const F = f.site.layout.fire; p.mode = 'walk'; p.x = F.x - 1.4; p.z = F.z; await wait(400); return { key: f.key, open: g.cards.open('fire', f.key) }; } } return { no: true }; });
  await sleep(1200); await shot('fire'); log('fire', JSON.stringify(fire));
  result('no page errors', !errs.length, { errs });
} catch (e) { result('the run', false, { e: String(e.stack || e).slice(0, 500) }); }
await b.close(); writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 1));
process.exit(results.some((r) => !r.pass) ? 1 : 0);
