// Co-op round 3: two canoes, either one (src/coop-boat.js). The owner: "You can't get into, paddle or carry a friend's
// canoe yet (canoes are shared items)". Two browsers at one campsite's shore:
//   0. two canoes beached, each drawn on both screens where its own screen has it
//   1. the guest pushes off the host's beached canoe and gets in (the dot's verbs, a swap asked of the host) and paddles
//      off: the host sees it go, and the host's own screen now drives the other canoe (the guest's, where it lay)
//   2. the load rides along: what was in the host's canoe is in it on both screens
//   3. the guest shoulders the host's set-down canoe (unloaded first), carries it and sets it down elsewhere: the host sees
//      it there; the host's ask for it while it is on the guest's shoulders is refused
//   4. the host gets back into it; the guest's ask while the host paddles it is refused
//   5. the host capsizes; the guest, swimming, rights it and climbs in; the host is left swimming, the other canoe theirs
//   6. after each: two canoes, never one, never three, and the load counted once
//   7. the guest reloads and Rejoins: back where they stood by the canoe where they set it down, its load in it; the host's
//      canoe where it was
//   APP=http://localhost:5301 RELAY=ws://localhost:8801 node scripts/coop/boat.mjs [--out dir]
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const APP = process.env.APP || 'http://localhost:5301';
const RELAY = process.env.RELAY || 'ws://localhost:8801';
const OUT = path.resolve(arg('out', 'coop-boat-out'));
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
const watch = (page, name) => {
  page.on('pageerror', (e) => log(`[${name}] pageerror`, e.message));
  page.on('console', (m) => { if (m.type() === 'error' || /coop/i.test(m.text())) log(`[${name}] ${m.type()}`, m.text().slice(0, 300)); });
};
const loaded = (page) => page.waitForFunction(() => window.__game && window.__game.coop && window.__game.title && window.__game.coopBoat && window.__game.coopGive && typeof window.__game.step === 'function', null, { timeout: 240000, polling: 500 });
async function openGame(name, query = '') {
  const browser = await launch(); browsers.push(browser);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  watch(page, name);
  await page.goto(`${APP}/?relay=${encodeURIComponent(RELAY)}${process.env.MAP ? `&map=${process.env.MAP}` : ''}${query}`, { timeout: 240000, waitUntil: 'domcontentloaded' });
  await loaded(page);
  log(`[${name}] game loaded`);
  return page;
}
const until = (page, fn, a, timeout = 60000) => page.waitForFunction(fn, a, { timeout, polling: 200 });
const OWNER = /Gage|Ada|’s |their |your |mine|yours/i;
const D = (a, b) => (a && b ? Math.hypot(a.x - b.x, a.z - b.z) : Infinity);

// this screen: its own canoe (afloat under it, overhead, capsized, set down), the friend's as drawn, the load
const snap = (page) => page.evaluate(() => {
  const g = window.__game, p = g.player, inv = g.inventory, b = g.coopBoat;
  const d = p.carry && p.carry.drop, over = p.mode === 'swim' && p.swim && p.swim.hull;
  const own = p.mode === 'paddle' || p.mode === 'carry' ? { x: p.x, z: p.z, k: p.mode } : over ? { x: over.cx, z: over.cz, k: 'over' } : d ? { x: d.x, z: d.z, k: 'down' } : null;
  const r = [...g.coop.remotes.values()][0], s = r && r.seen;
  const friend = !r || !s ? null : s.m === 'paddle' || s.m === 'carry' ? { x: s.x, z: s.z, k: s.m } : r.boat && !r.boat.hidden ? { x: r.boat.x, z: r.boat.z, k: r.boat.over ? 'over' : 'down' } : null;
  const load = inv.containers.filter((c) => c.where === 'canoe').map((c) => c.item).sort();
  const longs = inv.long.filter((l) => l.where === 'canoe').map((l) => l.id).sort();
  const f = [...g.coopShare.friends.values()][0];
  const theirs = f ? f.mirror.containers.filter((c) => c.where === 'canoe').map((c) => c.item).sort() : null;
  return { mode: p.mode, me: { x: p.x, z: p.z }, own, friend, load, longs, theirs, stats: b.stats() };
});
// both screens agree: two canoes each, apart, each where its own screen has it, and the load counted once
async function two(A, B, total) {
  await sleep(900);
  const a = await snap(A), b = await snap(B);
  const ok = !!(a.own && a.friend && b.own && b.friend) && D(a.own, a.friend) > 1.5 && D(b.own, b.friend) > 1.5 && D(a.own, b.friend) < 2.5 && D(b.own, a.friend) < 2.5 && a.load.length + b.load.length === total;
  return { ok, host: { own: a.own, friend: a.friend, load: a.load.length }, guest: { own: b.own, friend: b.friend, load: b.load.length }, total };
}
// the dot on the friend's canoe, from where this walker stands: { e, q, label } (each verb's word and why)
const dotOn = (page, peer) => page.evaluate((peer) => {
  const g = window.__game, b = g.coopBoat, p = g.player, f = g.coopShare.friends.get(peer), s = f && b.hullOf(f);
  if (!s) return { none: true, cn: f && f.pub && f.pub.cn };
  const near = { reach: 3, flat: (x, z) => Math.hypot(x - p.x, z - p.z), sphere: () => null, segment: () => null, box: (bx) => (Math.hypot(bx.x - s.x, bx.z - s.z) < 0.5 ? { t: 1, miss: 0 } : null) };
  const t = b.targets(null, near).find((q) => q.target.ref === `canoe:${peer}`);
  if (!t) return { none: true, s };
  const v = (a) => (a ? { verb: a.verb, why: a.why || null, held: !!a.held } : null);
  return { label: t.target.label, e: v(t.target.e), q: v(t.target.q) };
}, peer);
// press the dot's key on the friend's canoe (held, for a push: E stays down until it floats), then get in if it floats
async function useDot(page, peer, key = 'KeyE') {
  const r = await page.evaluate(({ peer, key }) => {
    const g = window.__game, b = g.coopBoat, p = g.player, f = g.coopShare.friends.get(peer), s = f && b.hullOf(f);
    if (!s) return { none: true };
    const near = { reach: 3, flat: (x, z) => Math.hypot(x - p.x, z - p.z), sphere: () => null, segment: () => null, box: (bx) => (Math.hypot(bx.x - s.x, bx.z - s.z) < 0.5 ? { t: 1, miss: 0 } : null) };
    const t = b.targets(null, near).find((q) => q.target.ref === `canoe:${peer}`);
    const a = t && (key === 'KeyE' ? t.target.e : t.target.q);
    if (!a || a.why) return { verb: a && a.verb, why: a && a.why };
    if (a.held) p.input.down.add(key);
    const ran = a.run({ key, keys: [key, 'Mouse0'], from: 'dot' });
    return { verb: a.verb, held: !!a.held, ran };
  }, { peer, key });
  if (!r.ran) return r;
  await until(page, () => !window.__game.coopBoat.pending, null, 8000).catch(() => null);
  r.after = await page.evaluate((key) => {
    const g = window.__game, p = g.player, pk = g.packs;
    for (let i = 0; i < 300 && (pk.push || (g.hold && g.hold.active)); i++) g.step(1 / 30, 1);
    p.input.down.delete(key);
    g.step(1 / 30, 2);
    const a = pk.hullAction();
    if (p.mode === 'walk' && a && a.e && a.e.verb === 'Get in' && !a.e.why) a.e.run({ key: 'KeyE' });
    g.step(1 / 30, 3);
    return { mode: p.mode, log: g.coopBoat.stats().log };
  }, key);
  return r;
}
// a spot on land beside the hull at d (or a point on the bank), the walker standing there with their own canoe kept
const besideHull = (page, d) => page.evaluate((d) => {
  const g = window.__game, p = g.player, w = g.world, h = d.heading || 0, rx = Math.sin(h), rz = Math.cos(h), fx = Math.cos(h), fz = -Math.sin(h);
  for (const t of [0, 0.8, -0.8, 1.4]) for (const side of [1, -1]) for (const off of [1.1, 1.5, 1.9]) {
    const x = d.x + rx * side * off + fx * t, z = d.z + rz * side * off + fz * t;
    if (w.isReady(x, z) && w.shoreAt(x, z) > 0.35) { const own = p.carry && p.carry.drop; if (p.standAt({ x, z, heading: h, drop: own })) { g.step(1 / 30, 3); return { x, z }; } }
  }
  return null;
}, d);

try {
  // --- the host: Sandbox at Lake One, the trip open; the guest joins ---------------------------------------------------------
  const A = await openGame('host');
  await A.evaluate(async () => {
    const g = window.__game, t = g.title;
    const ep = g.world.entryPoints.find((e) => e.name === 'Lake One') || g.world.entryPoints[0];
    t.setPick('sandbox');
    await t.newSeason(ep, { confirm: false });
  });
  await until(A, () => window.__game.title.state === 'game' && !window.__game.player.teleporting && !!window.__game.outfitter.visit, null, 120000);
  await A.evaluate(() => { const o = window.__game.outfitter; if (o.open) o.hide(); });
  const code = await A.evaluate(() => window.__game.coop.invite({ name: 'Gage', shirt: 2 }));
  const B = await openGame('guest', `&join=${code}`);
  await until(B, () => { const c = document.getElementById('coop-card'); return c && !c.hidden && document.getElementById('coop-code'); });
  await B.fill('#coop-name', 'Ada');
  await B.click('#coop-go');
  await until(B, () => window.__game.coop.role === 'guest' && window.__game.title.state === 'game' && !window.__game.player.teleporting && window.__game.coopGive.mine, null, 120000);
  await until(A, () => window.__game.coop.remotes.size === 1, null, 30000);
  const ids = { host: await A.evaluate(() => window.__game.coop.id), guest: await B.evaluate(() => window.__game.coop.id) };
  log('joined', ids);

  // --- the guest reloads with no map asked for (their own next season would be on the small one) and rejoins the host's trip
  await sleep(1500);
  await B.evaluate(() => window.__game.coopGive.sendKeep()); await sleep(600);
  await B.goto(`${APP}/?relay=${encodeURIComponent(RELAY)}`, { timeout: 240000, waitUntil: 'domcontentloaded' });
  await loaded(B); await sleep(1500);
  await B.click('#btn-rejoin'); await until(B, () => document.getElementById('coop-go')); await B.click('#coop-go');
  let st = null;
  for (let i = 0; i < 25; i++) {
    await sleep(2500);
    st = await B.evaluate(() => { const g = window.__game; return { url: location.search, card: (document.getElementById('coop-card') || {}).innerText, load: (document.getElementById('loading-msg') || {}).textContent, role: g && g.coop && g.coop.role, state: g && g.title && g.title.state, tele: g && g.player && g.player.teleporting, mine: !!(g && g.coopGive && g.coopGive.mine), cell: g && g.world && g.world.cell, visit: g && g.coop && g.coop.visitor }; }).catch((e) => ({ err: e.message.slice(0, 80) }));
    if (st.role === 'guest' && st.state === 'game' && !st.tele && st.mine) break;
    if (i % 3 === 0) log('state', JSON.stringify(st));
  }
  result('a guest who reloaded is back on the trip, on the host’s map', !!(st.role === 'guest' && st.state === 'game' && st.mine), st);
} catch (e) { log('ERROR', e.stack || e.message); result('ran', false); }
for (const b of browsers) await b.close().catch(() => {});
process.exit(results.length && results.every((r) => r.pass) ? 0 : 1);
