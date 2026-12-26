// The small map in co-op: a host on it, a guest whose own season is on the big one (and is left alone), and back again. Two browsers.
import { createRequire } from 'node:module'; import { readdirSync, existsSync } from 'node:fs'; import { homedir } from 'node:os'; import path from 'node:path';
const APP = process.env.APP || 'http://localhost:5293', RELAY = process.env.RELAY || 'ws://localhost:8793';
function pw() { if (process.env.PW) return process.env.PW; const b = path.join(homedir(), '.npm/_npx'); for (const d of existsSync(b) ? readdirSync(b) : []) { const p = path.join(b, d, 'node_modules/playwright-core'); if (existsSync(p)) return p; } return 'playwright-core'; }
const { chromium } = createRequire(import.meta.url)(pw()), log = (...a) => console.log(new Date().toISOString().slice(11, 23), ...a);
let bad = 0; const ok = (n, p, m = {}) => { if (!p) bad++; log(p ? 'PASS' : 'FAIL', n, JSON.stringify(m)); };
const open = async (name, q) => {
  const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-angle=metal', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await (await b.newContext({ viewport: { width: 900, height: 560 } })).newPage();
  p.on('pageerror', (e) => { bad++; log(`[${name}] pageerror`, e.message); }); p.b = b;
  await p.goto(`${APP}/?relay=${encodeURIComponent(RELAY)}${q}`); await ready(p); return p;
};
const ready = (p) => p.waitForFunction(() => window.__game && window.__game.coop && window.__game.title && window.__game.world && document.getElementById('loading')?.classList.contains('done') !== false && typeof window.__game.step === 'function', null, { timeout: 60000, polling: 200 });
const cell = (p) => p.evaluate(() => window.__game.world.cell);
const start = (p) => p.evaluate(async () => { const g = window.__game, ep = g.world.entryPoints.find((e) => e.ep === 30); await g.title.newSeason(ep, { confirm: false }); g.slots.claim(); g.slots.flush(); return g.profile.started; });
const [A, B] = await Promise.all([open('host', ''), open('guest', '&map=big')]);
ok('a new season is on the small map, one asked onto the big is on it', Math.abs((await cell(A)) - 10 / 3) < 0.01 && (await cell(B)) === 10);
await Promise.all([start(A), start(B)]);
const mine = await B.evaluate(() => { const g = window.__game; g.profile.money = 77; if (g.profile.save) g.profile.save(); g.slots.flush(); return { map: localStorage.getItem('x'), money: g.profile.money }; });
const code = await A.evaluate(() => window.__game.coop.invite({ name: 'Ada', shirt: 1 })); log('code', code);
const nav = B.waitForNavigation({ timeout: 40000 }).catch(() => null);
B.evaluate((c) => { window.__game.coop.join(c, { name: 'Ben', shirt: 2 }).catch((e) => console.warn(e)); }, code).catch(() => {});
await nav; await ready(B);
await B.waitForFunction(() => window.__game.coop.role === 'guest' && window.__game.coop.remotes.size === 1, null, { timeout: 40000, polling: 200 }).catch(() => {});
const hx = await A.evaluate(() => window.__game.player.x);
await B.waitForFunction((x) => Math.abs(window.__game.player.x - x) < 60, hx, { timeout: 15000, polling: 200 }).catch(() => {});
const g = await B.evaluate(() => { const g = window.__game, r = [...g.coop.remotes.values()][0]; return { cell: g.world.cell, role: g.coop.role, name: g.coop.visitor.name, d: r ? Math.hypot(r.x - g.player.x, r.z - g.player.z) : null, px: g.player.x }; }), ax = await A.evaluate(() => ({ x: window.__game.player.x, z: window.__game.player.z, peers: window.__game.coop.remotes.size }));
ok('the guest is on the host’s map, on the trip, beside them', Math.abs(g.cell - 10 / 3) < 0.01 && g.role === 'guest' && ax.peers === 1 && Math.abs(g.px - ax.x) < 60, { ...g, ax });
await Promise.all([B.waitForNavigation({ timeout: 30000 }).catch(() => null), B.evaluate(() => { window.__game.coop.leave(); }).catch(() => {})]); await ready(B);
const back = await B.evaluate(() => ({ cell: window.__game.world.cell, started: window.__game.profile.started, money: window.__game.profile.money, url: location.search }));
ok('leaving: their own season, on its own map, as it was', back.cell === 10 && back.started && back.money === mine.money, back);
log(bad ? `${bad} FAIL` : 'all pass'); await Promise.all([A.b.close(), B.b.close()]); process.exit(bad ? 1 : 0);
