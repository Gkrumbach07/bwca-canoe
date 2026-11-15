// The chase camera close in (ux round 3): a new season at Moose Lake 25, the first view at the door, then standing at
// the provisions and the tackle shelves facing them. For each: how far the camera is pulled in (chase.pull), the head's
// place on the screen and how much of the screen's middle the walker covers (a pick of rays across the middle third:
// the share that hit his own body), and a shot. --shots dir
//   APP=http://localhost:5400 node scripts/ux-cam-probe.mjs [--shots dir]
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
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-angle=metal', '--ignore-gpu-blocklist'] });
try {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  page.on('pageerror', (e) => log('pageerror', e.message));
  const ev = (fn, a) => page.evaluate(fn, a);
  await page.goto(APP, { timeout: 180000 });
  await page.waitForFunction(() => window.__game && window.__game.title && window.__game.title.state === 'title' && typeof window.__game.step === 'function', null, { timeout: 300000, polling: 500 });
  await ev(async () => { const g = window.__game; g.title.setPick('adventure'); await g.title.newSeason(g.world.entryPoints.find((e) => e.ep === 25), { confirm: false, start: { year: 2027, doy: 191 } }); });
  await page.waitForFunction(() => { const g = window.__game; return g.title.state === 'game' && !g.player.teleporting && !!g.outfitter.visit; }, null, { timeout: 240000, polling: 250 });
  await ev(HELPERS_T);
  await ev(() => { const g = window.__game; if (g.outfitter.open) g.outfitter.hide(); g.day.setClock(g.day.year, g.day.doy, 7.2); window.__t.step(60); });
  // what the camera sees: the pull, the head on screen, the share of the screen's middle third that is the walker
  const look = (tag) => ev((tag) => {
    const g = window.__game, T = g.THREE, cam = g.camera, ch = g.chase, fig = g.player.canoe.figure, head = new T.Vector3();
    fig.bones.head.getWorldPosition(head);
    const ndc = head.clone().project(cam);
    const rc = new T.Raycaster(), meshes = []; fig.group.traverse((o) => { if (o.isMesh || o.isSkinnedMesh) meshes.push(o); });
    let hit = 0, n = 0;
    for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) { const x = -1 / 3 + (2 / 3) * (i / 8), y = -1 / 3 + (2 / 3) * (j / 8); rc.setFromCamera(new T.Vector2(x, y), cam); n++; if (rc.intersectObjects(meshes, false).length) hit++; }
    return { tag, pull: Number.isFinite(ch.pull) ? +ch.pull.toFixed(2) : String(ch.pull), camD: +cam.position.distanceTo(head).toFixed(2), camY: +(cam.position.y - head.y).toFixed(2), head: { x: +ndc.x.toFixed(2), y: +ndc.y.toFixed(2) }, neck: +fig.bones.neck.scale.x.toFixed(3), middleCovered: +(hit / n).toFixed(2) };
  }, tag);
  const shot = async (n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `cam-${n}.png`) }); };
  const out = [];
  out.push(await look('door')); await shot('door');
  // each store hotspot faced from 1.4 m out toward it (in the aisle), the camera behind you
  const keys = await ev(() => (window.__game.outfitter.layout(25).hot || []).map((h) => h.key));
  for (const k of keys.filter((k) => /tackle|food|prov|shelf|gear|map/.test(k)).slice(0, 4)) {
    await ev((k) => { const g = window.__game, L = g.outfitter.layout(25), q = L.hot.find((h) => h.key === k), dx = q.x - L.centre.x, dz = q.z - L.centre.z, n = Math.hypot(dx, dz) || 1, me = { x: q.x - dx / n * 1.4, z: q.z - dz / n * 1.4 }; window.__t.standAt(me.x, me.z, Math.atan2(-(q.z - me.z), q.x - me.x)); window.__t.step(45); }, k);
    out.push(await look(k)); await shot(k);
  }
  for (const o of out) log(JSON.stringify(o));
} finally { await browser.close(); }
