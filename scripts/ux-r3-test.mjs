// The UX pass's "should fix" items (ux round 3, 2026-11-15), in the real game with the story on (no ?story=), a new
// season at Moose Lake 25:
//   1 one line at the door: the arrival note, and no "… · the door is open" action line beside it
//   2 your own figure seen through near the lens: its body and hat draw with the see-through copy (camera.js SELF_SEE),
//     on in third person on foot, off in first person; shots at the door and pulled in close in the store
//   3 the opening talk ends with the counter's paper shut
//   4 a "…" taken to keep listening is not printed back; a one-choice node's foot says E
//   5 the morning after night one: plain notes wait while the notebook has the screen, then come
//   6 the clock and date have their wash
//   7 remarks are hidden under a paper (the counter's)
//   8 no page errors
//   APP=http://localhost:5400 node scripts/ux-r3-test.mjs [--shots dir]
import { createRequire } from 'node:module';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { HELPERS_T } from './slice/c1-talk.mjs';

const APP = (process.env.APP || 'http://localhost:5400').replace(/\/$/, '');
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const SHOTS = arg('shots', null); if (SHOTS) mkdirSync(SHOTS, { recursive: true });
function findPw() { if (process.env.PW) return process.env.PW; const base = path.join(homedir(), '.npm/_npx'); for (const d of existsSync(base) ? readdirSync(base) : []) { const p = path.join(base, d, 'node_modules/playwright-core'); if (existsSync(p)) return p; } return 'playwright-core'; }
const { chromium } = createRequire(import.meta.url)(findPw());
const log = (...a) => console.log(new Date().toISOString().slice(11, 23), ...a);
const results = [];
const result = (name, pass, more = {}) => { results.push(!!pass); log(pass ? 'PASS' : 'FAIL', name, JSON.stringify(more).slice(0, 1400)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-angle=metal', '--ignore-gpu-blocklist'] });
const errors = [];
try {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  page.on('pageerror', (e) => { errors.push(e.message); log('pageerror', e.message); });
  page.on('console', (m) => { if (m.type() === 'error') log('console', m.text().slice(0, 300)); });
  const ev = (fn, a) => page.evaluate(fn, a);
  const shot = async (n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `r3-${n}.png`) }); };
  await page.goto(APP, { timeout: 180000 });
  await page.waitForFunction(() => window.__game && window.__game.title && window.__game.title.state === 'title' && typeof window.__game.step === 'function', null, { timeout: 300000, polling: 500 });
  await ev(async () => { const g = window.__game; g.title.setPick('adventure'); await g.title.newSeason(g.world.entryPoints.find((e) => e.ep === 25), { confirm: false, start: { year: 2027, doy: 191 } }); });
  await page.waitForFunction(() => { const g = window.__game; return g.title.state === 'game' && !g.player.teleporting && !!g.outfitter.visit; }, null, { timeout: 240000, polling: 250 });
  await ev(HELPERS_T);
  const run = (secs) => ev(async (secs) => { const g = window.__game; for (let k = 0; k < secs * 30; k += 15) { g.step(1 / 30, 15); await new Promise((r) => setTimeout(r, 15)); } }, secs);

  // 1 one line at the door
  await run(1);
  const door = await ev(() => { const g = window.__game, p = g.player, L = g.outfitter.layout(25), lines = [...document.querySelectorAll('#lines .line')].map((e) => e.textContent); return { prompt: p.prompt ? p.prompt.text : null, lines, d: L && L.door ? +Math.hypot(L.door.x - p.x, L.door.z - p.z).toFixed(1) : null }; });
  result('1 at the door: the arrival note, and no "the door is open" action line', !/door is open/.test(door.prompt || '') && door.lines.some((l) => /door is open/i.test(l)), door);

  // 2 your own figure seen through near the lens
  const self = await ev(() => {
    const g = window.__game, fig = g.player.canoe.figure, ms = []; fig.group.traverse((o) => { if (o.isMesh || o.isSkinnedMesh) ms.push(o); });
    const selfM = ms.filter((m) => m.material && m.material.userData && m.material.userData.self).length;
    const u = (m) => { const s = m.material; return s && s.userData && s.userData.self; };
    return { meshes: ms.length, selfM, hat: u(fig.hat), body: ms.some((m) => m.isSkinnedMesh && u(m)), mode: g.chase.mode, pull: +g.chase.pull.toFixed(2) };
  });
  await shot('2-door');
  // strength: read back through a probe on the uniform (the material's own uniforms object after compile)
  const strength = async () => ev(() => { const g = window.__game, m = g.player.canoe.figure.hat.material, sh = m.userData.shader; let v = null; g.renderer.info; const prg = g.renderer.properties.get(m); const uni = prg && prg.uniforms; return uni && uni.uSelfSee ? uni.uSelfSee.value : null; });
  const s3 = await strength();
  await ev(() => { const g = window.__game; g.chase.setMode('first'); }); await run(0.5);
  const s1 = await strength();
  await ev(() => { const g = window.__game; g.chase.setMode('third'); }); await run(0.5);
  result('2 your own figure draws see-through near the lens (body and hat), on in third person on foot, off in first person', self.selfM >= 2 && self.hat && self.body && s3 > 0.5 && s1 === 0, { self, third: s3, first: s1 });
  // pulled in close in the store: walk in, face down an aisle, shot
  await ev(() => { const g = window.__game, L = g.outfitter.layout(25), T = window.__t; T.walkIn(25); T.step(30); const c = L.centre, w = L.door; const yaw = Math.atan2(-(w.z - c.z), w.x - c.x); T.standAt(c.x + (w.x - c.x) * 0.15, c.z + (w.z - c.z) * 0.15, yaw); T.step(45); });
  const close = await ev(() => { const g = window.__game; return { pull: +g.chase.pull.toFixed(2), cam: +g.camera.position.distanceTo(g.player.canoe.figure.hat.getWorldPosition(new g.THREE.Vector3())).toFixed(2) }; });
  log('in the store, facing the door', JSON.stringify(close));
  await shot('2-store');

  // 3 the opening talk ends with the counter shut
  const talk = await ev(async () => {
    const g = window.__game, L = g.outfitter.layout(25), d = g.dialogue; window.__t.standAt(L.counter.x, L.counter.z, L.counter.heading); window.__t.step(4);
    if (g.outfitter.open) g.outfitter.hide();
    g.onboarding.start(25);
    const said = [];
    for (let k = 0; k < 20 && d.convo; k++) { const n = d.convo.node; said.push(n && n.say ? n.say.slice(0, 50) : ''); const ch = (n && n.choices) || []; const i = ch.findIndex((c) => /^I.ll take it/.test(c.text)); d.choose(i >= 0 ? i : ch.length - 1); await new Promise((r) => setTimeout(r, 40)); window.__t.step(2); }
    window.__t.step(20);
    return { talking: !!d.convo, open: !!g.outfitter.open, paper: g.hud.paper || null, said, done: g.onboarding.state.done };
  });
  result('3 the opening talk ends with the counter\'s paper shut', !talk.talking && !talk.open && !talk.paper && talk.done, talk);
  await shot('3-after-talk');

  // 4 "…" not printed back; one choice says E
  const dots = await ev(() => {
    const g = window.__game, d = g.dialogue, sp = { key: 'probe', name: 'Probe', pos: () => null };
    d.open({ speaker: sp, name: 'Probe', start: () => ({ say: 'First.', choices: [{ text: '…', go: () => ({ say: 'Second.', choices: [{ text: 'Thanks.', go: () => ({ say: 'Third.', choices: [{ text: 'Goodbye.', kind: 'bye', go: () => null }, { text: 'More?', go: () => null }] }) }] }) }] }) });
    const foot1 = document.querySelector('#talk .foot') ? document.querySelector('#talk .foot').textContent : null;
    d.choose(0);
    const you1 = document.querySelector('#talk .you') ? document.querySelector('#talk .you').textContent : null;
    d.choose(0);
    const you2 = document.querySelector('#talk .you') ? document.querySelector('#talk .you').textContent : null;
    const foot3 = document.querySelector('#talk .foot') ? document.querySelector('#talk .foot').textContent : null;
    d.leave();
    return { foot1, you1, you2, foot3 };
  });
  result('4 "…" is not printed back (a real answer is); one choice says E, two say their numbers', dots.you1 == null && /Thanks/.test(dots.you2 || '') && /E or click/.test(dots.foot1 || '') && /1.2/.test(dots.foot3 || ''), dots);

  // 5 the quiet morning
  const quiet = await ev(async () => {
    const g = window.__game, W = g.walt, H = g.hud, box = document.getElementById('lines'), has = (t) => [...box.querySelectorAll('.line')].some((e) => e.textContent === t);
    const keep = W.cutNight; W.cutNight = { at: performance.now() - 60000, done: true, end: performance.now() };
    const q = W.quiet;
    H.note('Probe: rain in the pack.', 5); window.__t.step(2);
    const during = has('Probe: rain in the pack.');
    W.cutNight.end = performance.now() - 60000; window.__t.step(3); await new Promise((r) => setTimeout(r, 300));
    const after = has('Probe: rain in the pack.');
    W.cutNight = keep;
    return { quiet: q, during, after };
  });
  result('5 the morning after night one: a plain note waits while the notebook has the screen, then shows', quiet.quiet && !quiet.during && quiet.after, quiet);

  // 6 the clock's wash
  const wash = await ev(() => { const el = document.querySelector('#energy .when'); return el ? getComputedStyle(el).backgroundImage.slice(0, 60) : null; });
  result('6 the clock and date have their wash', /gradient/.test(wash || ''), { wash });
  await ev(() => { const g = window.__game, T = window.__t; T.walkOut(25); T.step(30); g.chase.viewPitch = 0.35; T.step(10); });
  await shot('6-clock-sky');

  // 7 remarks hidden under a paper
  const under = await ev(() => { const g = window.__game, l = g.outfitter.landing(25); g.outfitter.show(l, 'counter'); window.__t.step(4); const el = document.querySelector('#talk .barks'); const v = el ? getComputedStyle(el).visibility : null; g.outfitter.hide(); window.__t.step(2); return { paper: !!document.body.classList.contains('paper-open') || null, barks: v }; });
  result('7 remarks are hidden under a paper (the counter\'s)', under.barks === 'hidden', under);

  result('8 no page errors', errors.length === 0, { errors: errors.slice(0, 5) });
} finally { await browser.close(); }
const n = results.filter(Boolean).length;
log(`ux-r3-test: ${n}/${results.length} ${n === results.length ? 'PASS' : 'FAIL'}`);
process.exit(n === results.length ? 0 : 1);
