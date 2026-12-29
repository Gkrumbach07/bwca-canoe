// The moved stores played (the edge round, 2026-12-28; the cheap check over all fourteen is scripts/outfitters-check.mjs).
// Headless Chromium against a running Vite, for each --ep (6,12) on each --map (small,big):
//   1 a new season: the keeper suggests the first night, the notice is held, its site is in the wilderness
//   2 the whole pencilled way paddled, dock to site: "You have left the Boundary Waters" never up; the site's parts looked
//     over, the notice done; the way back paddled, in at the dock, paid
//   3 the ground: store, yard, dock looked at (--shots dir)
//   --make-old <profile dir>   (against an older build) a season stood at the store, saved: one per --ep
//   --load-old <profile dir>   that season continued on this build: at the store where it stands now, and saved again
//   --stay                     a season saved on this build at the store's old spot stays there when continued
//   APP=http://localhost:5204 node scripts/outfitters-play.mjs [--ep 6,12] [--map small] [--shots dir]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const APP = process.env.APP || 'http://localhost:5204', EPS = arg('ep', '6,12').split(',').map(Number), MAPS = arg('map', 'small').split(','), SHOTS = arg('shots', null), OLD = arg('make-old', null), LOAD = arg('load-old', null);
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright-core');
const opts = { executablePath: process.env.CHROME, args: ['--use-angle=metal', '--ignore-gpu-blocklist'], viewport: { width: 1280, height: 760 } };
const t0 = Date.now(), log = (...a) => console.log(`${((Date.now() - t0) / 1000).toFixed(0)}s`, ...a), results = [], errors = [];
const result = (name, pass, more = {}) => { results.push(!!pass); log(pass ? 'PASS' : 'FAIL', name, JSON.stringify(more).slice(0, 1100)); };
const HELPERS = () => {
  const g = window.__game, H = window.__op = {};
  H.step = (n = 30, dt = 1 / 30) => { for (let left = n; left > 0; left -= 200) g.step(dt, Math.min(200, left)); };
  H.wait = (ms) => new Promise((r) => setTimeout(r, ms));
  H.settle = async (ms = 60000) => { const s = performance.now(); while (g.player.teleporting && performance.now() - s < ms) { H.step(5); await H.wait(30); } H.step(20); };
  H.standAt = (x, z, heading = 0) => {
    const p = g.player; p.landing = null; p.ashore = null; p.swim = null; p.speed = 0; p.yawRate = 0; p.mode = 'walk';
    if (!p.carry || !p.carry.drop) p.carry = { trail: null, drop: { x: p.x, z: p.z, heading: p.heading }, hitCooldown: 0, from: null, choice: false };
    p.x = x; p.z = z; p.heading = heading; p.foot = { y: p.groundAt(x, z), vy: 0, air: false, t: 0, land: 0, near: null }; p.placeOnGround();
  };
  H.talk = async () => { const d = g.npcs.dialogue, said = []; for (let i = 0; i < 14 && d.convo; i++) { said.push(d.convo.node.say); d.choose(0); await H.wait(30); } return said; };
  H.sign = () => { const e = document.getElementById('edge-sign'); return e && e.classList.contains('show') ? e.textContent : ''; };
  // paddle a way (points), W held, the bow put on the next point; what the notice said on it
  H.paddle = async (way) => {
    const p = g.player, inp = p.input, held = inp.held.bind(inp), signs = []; let k = 1, n = 0, far = 0;
    inp.held = (...c) => c.includes('KeyW') || held(...c);
    let bx = p.x, bz = p.z, still = 0; const stuck = [];
    for (; n < 20000 && k < way.length; n++) {
      const [tx, tz] = way[k], d = Math.hypot(tx - p.x, tz - p.z); if (d < 9) { k++; continue; }
      // (as a paddler does: the bow off the nearest shore, the least turn that has water ahead of it)
      const want = Math.atan2(-(tz - p.z), tx - p.x), room = (h) => Math.max(...[4, 8].map((q) => g.world.shoreAt(p.x + Math.cos(h) * q, p.z - Math.sin(h) * q)));
      let h = want, best = Infinity; for (const a of [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.3, -1.3, 1.8, -1.8, 2.4, -2.4]) { const r = room(want + a), c = Math.max(0, r + 3) * 1.5 + Math.abs(a); if (c < best) { best = c; h = want + a; } }
      p.heading = h; p.yawRate = 0; H.step(4);
      if (H.sign() && signs.length < 5) signs.push([Math.round(p.x), Math.round(p.z), H.sign()]);
      if (n % 50 === 49) { const m = Math.hypot(p.x - bx, p.z - bz); far += m; if (m < 1 && ++still >= 2) { stuck.push([Math.round(p.x), Math.round(p.z), k, p.mode, `to ${Math.round(d)} m`, `depth ${g.world.depthAt ? (+g.world.depthAt(p.x, p.z)).toFixed(2) : '?'}`, p.prompt && p.prompt.text]); if (stuck.length > 6) break; await p.teleport(tx, tz); await H.settle(); k++; still = 0; } else if (m >= 1) still = 0; bx = p.x; bz = p.z; await H.wait(2); }
    }
    inp.held = held;
    return { points: `${k}/${way.length}`, m: Math.round(far), signs, stuck, mode: p.mode };
  };
  // look from a spot (y over the ground there) at another
  H.look = (from, at) => { const c = g.chase; if (!H.up) { H.up = c.update.bind(c); c.update = (...a) => { const r = H.up(...a); if (H.cam) { g.camera.position.set(...H.cam[0]); g.camera.lookAt(...H.cam[1]); g.camera.updateMatrixWorld(); } return r; }; } H.cam = from ? [from, at] : null; };
  return true;
};
async function open(ctx, map) {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { errors.push(e.message); log('pageerror', e.message); });
  await page.goto(`${APP}/${map ? `?map=${map}` : ''}`, { timeout: 180000 });
  await page.waitForFunction(() => { const g = window.__game; return g && g.title && g.onboarding && g.starter && g.permits && typeof g.step === 'function' && g.title.state === 'title'; }, null, { timeout: 300000, polling: 500 });
  await page.evaluate(HELPERS);
  return page;
}
async function season(page, ep) {
  await page.evaluate(() => window.__game.title.askNewSeason('adventure'));
  await page.waitForFunction(() => !document.getElementById('entry-card').hidden && document.querySelectorAll('.startmap .pin').length > 0, null, { timeout: 90000, polling: 250 });
  await page.waitForTimeout(400);
  await page.click(`.startmap .pin[data-ep="${ep}"]`);
  await page.evaluate(() => { const w = window.__game.title.wizard; w.setDate(191); w.next(); });
  await page.click('#btn-start');
  await page.waitForFunction(() => { const g = window.__game; return g.title.state === 'game' && !g.player.teleporting && !!g.outfitter.visit; }, null, { timeout: 300000, polling: 250 });
}
const where = (page) => page.evaluate(() => { const g = window.__game, p = g.player, h = g.profile.home, P = g.outfitters.placeOf(h), v = g.outfitter.visit; return { ep: h, x: Math.round(p.x), z: Math.round(p.z), mode: p.mode, visit: v && v.ep, toStore: Math.round(Math.hypot(p.x - P.store.x, p.z - P.store.z)), toDock: Math.round(Math.hypot(p.x - P.dock.x, p.z - P.dock.z)), over: +(p.foot ? p.foot.y - g.tiles.groundAt(p.x, p.z) : 0).toFixed(2), wet: g.world.isWater(p.x, p.z), sign: window.__op.sign(), money: g.profile.money }; });

try {
  for (const map of MAPS) for (const ep of EPS) {
    const tag = `${ep} ${map}`;
    if (OLD || LOAD) {
      const ctx = await chromium.launchPersistentContext(path.join(OLD || LOAD, `${ep}-${map}`), opts);
      try {
        const page = await open(ctx, OLD ? map : null);
        if (OLD) { await season(page, ep); await page.evaluate(async () => { const g = window.__game, H = window.__op, o = g.outfitter; if (o.open) o.hide(); H.step(60); if (g.trip.save) o.save(); o.save(); g.saver && g.saver.write && g.title.saver.write(); window.dispatchEvent(new Event('pagehide')); await H.wait(1500); }); log(`old ${tag}`, JSON.stringify(await where(page))); await page.waitForTimeout(1500); }
        else {
          await page.evaluate(() => window.__game.title.continueTrip());
          await page.waitForFunction(() => { const g = window.__game; return g.title.state === 'game' && !g.player.teleporting; }, null, { timeout: 180000, polling: 250 });
          await page.waitForTimeout(3000); await page.evaluate(async () => { window.__op.step(60); await window.__op.settle(); });
          const w = await where(page);
          result(`${tag}: an old season saved at the store's old spot continues at the store where it stands now`, w.ep === ep && w.toStore < 60 && !w.sign && (w.mode !== 'walk' || !w.wet), w);
          if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `old-${ep}-${map}.png`) });
        }
      } finally { await ctx.close(); }
      continue;
    }
    if (process.argv.includes('--stay')) { // a season of this build, saved at a store's old spot (Burntside's portage), stays there
      const b = await chromium.launch(opts), ctx = await b.newContext({ viewport: opts.viewport });
      try {
        let page = await open(ctx, map); await season(page, ep);
        const at = await page.evaluate(async () => { const g = window.__game, H = window.__op, o = g.outfitter, e = g.world.entryPoints.find((q) => q.ep === g.profile.home), q = e.storeMoved; if (o.open) o.hide(); const way = g.starter.route(e.ep).way[3]; await g.player.teleport(way[0], way[1]); await H.settle(); H.step(60); await g.player.teleport(q.x, q.z); await H.settle(); H.step(60); o.save(); g.title.saver.write(); window.dispatchEvent(new Event('pagehide')); await H.wait(1500); return { x: g.player.x, z: g.player.z, old: [q.x, q.z], active: g.trip.active }; });
        await page.waitForTimeout(1500); await page.close(); page = await open(ctx, null);
        await page.evaluate(() => window.__game.title.continueTrip()); await page.waitForFunction(() => window.__game.title.state === 'game' && !window.__game.player.teleporting, null, { timeout: 180000, polling: 250 }); await page.waitForTimeout(3000);
        const w = await where(page); result(`${tag}: a season of now, saved at the store's old spot, stays there`, Math.hypot(w.x - at.x, w.z - at.z) < 60, { at, w });
      } finally { await b.close(); }
      continue;
    }
    const browser = await chromium.launch(opts), page = await open(await browser.newContext({ viewport: opts.viewport }), map);
    try {
      await season(page, ep); log(tag, JSON.stringify(await where(page)));
      const s = await page.evaluate(async () => {
        const g = window.__game, H = window.__op, o = g.outfitter; if (o.open) o.hide();
        const L = o.layout(g.profile.home), at = L.counter || L.centre; H.standAt(at.x, at.z); g.day.setClock(g.day.year, g.day.doy, 9); H.step(30);
        o.openHot('counter', o.visit.landing); const said = await H.talk(); if (g.starter.pending) await g.starter.pending; H.step(5); if (o.open) o.hide();
        const t = g.tasks.active.find((x) => x.kind === 'starter'), r = g.starter.route(g.profile.home);
        return { task: t && { status: t.status, title: t.title, text: t.text, pay: t.pay }, lake: r && r.lake, km: r && r.km, refused: t ? g.tasks.pastNotice(t) : null, said: said.filter((l) => /night/i.test(l)).slice(0, 2) };
      });
      result(`${tag}: the first night taken from the keeper`, s.task && s.task.status === 'open' && s.refused === false, s);
      if (SHOTS) {
        const V = await page.evaluate(async () => {
          const g = window.__game, H = window.__op, P = g.outfitters.placeOf(g.profile.home), S = P.store, D = P.dock; g.weather.set('clear');
          const L = g.outfitter.layout(g.profile.home), at = L.steps || S; H.standAt(at.x ?? at[0], at.z ?? at[1]); g.day.setClock(g.day.year, g.day.doy, 14);
          const w0 = Date.now(); while (Date.now() - w0 < 25000) { H.step(4); await H.wait(100); }
          const dx = S.x - D.x, dz = S.z - D.z, l = Math.hypot(dx, dz) || 1, u = [dx / l, dz / l], v = [-u[1], u[0]], y = g.tiles.groundAt(S.x, S.z), m = g.storyFamily && g.storyFamily.familyCast.motel;
          const q = (a, b, h) => [S.x + u[0] * a + v[0] * b, y + h, S.z + u[1] * a + v[1] * b], c = [S.x, y + 2, S.z];
          const out = { water: [q(-l - 30, 10, 9), c], side: [q(-14, 26, 22), c], back: [q(24, -8, 24), c], other: [q(-14, -26, 22), c], above: [q(-20, 0, 85), c] };
          const door = L.door || null; void door;
          if (m && m.at) { const M = [m.at.x, m.at.y + 2, m.at.z]; out.motel = [[m.at.x + u[0] * 26, m.at.y + 11, m.at.z + u[1] * 26], M]; out.motelwater = [[m.at.x - u[0] * 26, m.at.y + 9, m.at.z - u[1] * 26], M]; }
          return out;
        });
        for (const [k, [f, a]] of Object.entries(V)) { await page.evaluate(async ([f, a]) => { const H = window.__op; H.look(f, a); for (let i = 0; i < 15; i++) { H.step(2); await H.wait(60); } }, [f, a]); await page.screenshot({ path: path.join(SHOTS, `${ep}-${map}-${k}.png`) }); }
        await page.evaluate(() => { const H = window.__op; H.look(null); H.step(10); });
        await page.screenshot({ path: path.join(SHOTS, `${ep}-${map}-door.png`) });
      }
      const out = await page.evaluate(async () => {
        const g = window.__game, H = window.__op, o = g.outfitter, home = g.profile.home, r = g.starter.route(home), m0 = g.profile.money; o.port = o.landing(home);
        await g.player.teleport(r.way[0][0], r.way[0][1]); await H.settle(); H.step(60);
        const go = await H.paddle(r.way);
        const s = r.siteRec, A = s.access; await g.player.teleport(A && A.landing ? A.landing[0] : s.x, A && A.landing ? A.landing[1] : s.z); await H.settle();
        for (let k = 0; k < 80 && !s.layout; k++) { H.step(10); await H.wait(80); }
        H.step(90);
        return { go, active: g.trip.active, permit: !!(g.trip.state.permit && g.trip.state.permit.id), dayUse: g.trip.state.dayUse, edge: g.edge.stats(), zoneSite: g.edge.raw, m0 };
      });
      result(`${tag}: paddled dock to site on the permit, the notice never up`, out.active && out.permit && !out.go.signs.length && !out.edge.shown && out.zoneSite === 1 && out.go.points === `${out.go.points.split('/')[1]}/${out.go.points.split('/')[1]}` && out.go.stuck.length <= 1, out);
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${ep}-${map}-site.png`) });
      const done = await page.evaluate(async () => {
        const g = window.__game, H = window.__op, home = g.profile.home, r = g.starter.route(home), s = r.siteRec, L = s.layout, A = s.access, t = g.tasks.active.find((x) => x.kind === 'starter');
        const prompts = {};
        for (const [k, q] of Object.entries({ grate: L.fire, latrine: L.latrine || (A && A.latrine), pad: L.pad })) { if (!q) continue; H.standAt(q.x + 1.2, q.z + 0.6); g.player.prompt = null; H.step(4); prompts[k] = g.player.prompt && g.player.prompt.text; g.taskKinds2.checkPart(t, k); }
        const status = t.status, m0 = g.profile.money, back = r.way.slice().reverse();
        await g.player.teleport(back[0][0], back[0][1]); await H.settle(); H.step(30);
        const home2 = await H.paddle(back); H.step(60);
        if (g.trip.active) g.trip.comeIn(home);
        for (let k = 0; k < 40 && !g.record.shown; k++) { H.step(30); await H.wait(30); }
        return { prompts, status, back: home2, active: g.trip.active, paid: g.profile.money - m0, pay: t.pay, sign: H.sign() };
      });
      result(`${tag}: looked over, paddled back without the notice, paid`, done.status === 'done' && !done.back.signs.length && !done.sign && !done.active && done.paid >= done.pay, done);
    } finally { await browser.close(); }
  }
  result('no page errors', !errors.length, errors);
} catch (e) { log(e.stack); result('the run finished', false, e.message); }
log(`${results.filter(Boolean).length}/${results.length} passed`); process.exit(results.every(Boolean) ? 0 : 1);
