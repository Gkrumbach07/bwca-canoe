// The items' icons: a picture of each item's own model (item-models.js pictureGeometry, containers.js), drawn as the Unity
// game drew its own (Pack/Looks.cs, Picture.shader): three flat tones, a dark line round it, thinner ones where its parts
// meet. All go in one atlas, src/icons.webp, with src/icons.json: { px, at: [[x, y, w, h]], of: { item id: index } }.
// The game only cuts pictures out of it (icon-atlas.js). Run it again when a model or an item's footprint changes:
//   node scripts/bake-icons.mjs --out out-icons      (then copy icons.webp and icons.json into src/)
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('out', 'out-icons')), PX = +arg('px', 128), Q = +arg('q', 0.86); mkdirSync(OUT, { recursive: true });
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright-core');
// how each picture looks at its thing, in degrees: tipped toward you, turned, and turned on the paper (Shapes*.cs)
const VIEW = {
  bag: [12, -18], trailmix: [10, -16], jerky: [10, -16], pouch: [10, -16], granola: [10, -16], coffee: [10, -16], bowl: [34, -10], pancakes: [34, -10], bannock: [48, 0], tortilla: [34, -10], bar: [8, -14, 8], sausage: [8, 0, 10],
  cup: [24, -10], fish: [0, 0], fillet: [0, 0], plate: [48, 0], tin: [34, -20], net: [0, 0], knife: [0, 0], tentbag: [10, -10], sleepbag: [12, -16], pad: [24, 0], padroll: [24, 0], tarpsack: [34, -24], sack: [12, -12], drybag: [12, -20],
  chair: [66, -10, 90], stove: [20, -10], canister: [20, -8], saw: [0, 0], axe: [0, 0], hatchet: [0, 0, -8], tube: [18, -8], pump: [12, -10], gravity: [8, -10], bottle: [14, -6], jacket: [0, 0], headnet: [12, 0], headlamp: [8, -14], toque: [12, -10],
  cap: [16, -28], socks: [8, 0], yokepads: [30, 0], cedaryoke: [48, 0], kneelers: [34, -18], dillybobs: [0, 0], camera: [16, -14], canvas: [34, -18], sailroll: [0, 0], tump: [48, 0], blanket: [34, -26], card: [0, 0], map: [0, 0], paper: [0, 0, 6],
  book: [56, -20], reel: [14, -34], brooch: [0, 0], secchi: [0, 0], crate: [16, -24], radio: [10, -20], tincup: [24, -10], makersplate: [0, 0], spoon: [0, 0], pan: [58, -38], board: [48, -10], blade: [0, 0], cartridge: [14, -10, -24], can: [24, -8],
  glassbottle: [12, -8], butt: [30, 0, -24], lens: [0, 0], foxfire: [24, -16, 12], pie: [48, 20], berrypail: [18, -14],
  pack: [12, -22], barrel: [14, -20], bucket: [14, -34], tacklebox: [20, -20], pot: [18, 76], junespot: [14, 84], tradekettle: [18, 76], chaga: [20, -16],
};
Object.assign(VIEW, { // (gear-shapes.js's)
  paddle: [0, 0], rod: [0, 0], mapcase: [0, 0], grate: [34, -24], stringer: [0, 0], bow: [0, 0], arrow: [0, 24], spear: [0, 0], doughstick: [0, 0], branch: [0, 0], log: [24, 0], pole: [0, 0], firewood: [20, -36], stone: [40, -20],
  cord: [10, -24], hide: [12, -8, 78], feather: [0, 0, -24], harmonica: [26, -14], game: [0, 0], trashbag: [14, -10], hammock: [6, 0, 90], nightline: [0, 0], cards: [0, 0], pfd: [0, 0],
});
const LURE = { jig: 28, jigminnow: 28, spinner: 14, spinnerbait: 24, spoon: 28, silverminnow: 28, copperspoon: 28, crankbait: 38 }; // the rest, the plugs: 26
// drawn by hand still: the clean water and the lake's are told apart by their drops
const BY_HAND = ['water:lake', 'water:clean'];

const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-angle=metal', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await (await b.newContext({ viewport: { width: 800, height: 500 } })).newPage(); let bad = 0;
p.on('pageerror', (e) => { bad++; console.log('pageerror', e.message); }); p.on('console', (m) => { if (m.type() === 'error') console.log('console', m.text().slice(0, 400)); });
await p.goto(`${process.env.APP}/?map=small`, { timeout: 200000 });
await p.waitForFunction(() => window.__game && window.__game.title && typeof window.__game.step === 'function', null, { timeout: 200000, polling: 300 });
const r = await p.evaluate(async ({ PX, Q, VIEW, LURE, BY_HAND }) => {
  const T = window.__game.THREE, { ITEMS } = await import('/src/items.js'), M = await import('/src/item-models.js'), OVER = 4, D = Math.PI / 180;
  const cont = window.__game.invView || Object.values(window.__game).find((v) => v && typeof v.meshKey === 'function' && typeof v.geo === 'function');
  // the packs lie on their backs in the hull (x up, the front toward -y): stood up, facing you
  const PACK = new T.Matrix4().set(0, 0, -1, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 0, 1);
  // the parts of a mesh that does not say: what hangs together
  const parts = (g) => {
    const P = g.getAttribute('position'), n = P.count, up = Array.from({ length: n }, (_, i) => i), at = new Map(), root = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    for (let i = 0; i < n; i++) { const k = [P.getX(i), P.getY(i), P.getZ(i)].map((v) => Math.round(v * 5000)).join(); if (at.has(k)) up[root(i)] = root(at.get(k)); else at.set(k, i); }
    for (let i = 0; i < n; i += 3) { up[root(i + 1)] = root(i); up[root(i + 2)] = root(i); }
    const id = new Map(), a = new Float32Array(n); for (let i = 0; i < n; i++) { const q = root(i); if (!id.has(q)) id.set(q, id.size + 1); a[i] = id.get(q); } g.setAttribute('aPart', new T.BufferAttribute(a, 1)); return g;
  };
  const thing = (id, d) => {
    if (BY_HAND.includes(id)) return null;
    const m = M.pictureGeometry(id);
    if (m) return m.key === 'sack' ? null : { geo: m.geo, view: m.key === 'lure' ? [0, 0, LURE[m.lure] ?? 26] : m.forage ? (/chanterelle|hedgehog|lobster/.test(id) ? [12, 0] : [26, -8]) : VIEW[m.key], key: m.key };
    if (d.kind !== 'container' || !cont) return null;
    const k = cont.meshKey(id); if (!k || !/^(gear|food|packdry|barrel|bucket|tacklebox|pot:)/.test(k)) return null;
    let g = cont.geo(k); g = g.index ? g.toNonIndexed() : g.clone(); const pack = /^(gear|food|packdry)/.test(k); if (pack) g.applyMatrix4(PACK);
    return { geo: parts(g), view: VIEW[pack ? 'pack' : id] || VIEW[k.replace(/30|60|:.*/g, '')], key: k };
  };
  const R = new T.WebGLRenderer({ antialias: false, alpha: true }), gl = R.getContext(); gl.getExtension('EXT_color_buffer_float'); R.outputColorSpace = T.LinearSRGBColorSpace; R.autoClear = false;
  const tone = new T.RawShaderMaterial({ glslVersion: T.GLSL3, side: T.DoubleSide, uniforms: { uClip: { value: new T.Matrix4() }, uView: { value: new T.Matrix3() } },
    vertexShader: `in vec3 position, normal, color; in float aPart, aPropTile; uniform mat4 uClip; uniform mat3 uView; out vec3 vN, vC; out float vZ; flat out vec2 vT;
      void main() { gl_Position = uClip * vec4(uView * position, 1.); vN = uView * normal; vC = color; vZ = (uView * position).z; vT = vec2(aPart, aPropTile); }`,
    fragmentShader: `precision highp float; in vec3 vN, vC; in float vZ; flat in vec2 vT; layout(location = 0) out vec4 oCol; layout(location = 1) out vec4 oGeo;
      void main() {
        vec3 n = normalize(vN), base = mix(vC * 12.92, 1.055 * pow(max(vC, vec3(0.)), vec3(1. / 2.4)) - .055, step(.0031308, vC)); if (n.z < 0.) n = -n;
        vec3 l = normalize(vec3(-.52, .66, .62)), warm = vec3(1., .95, .80), cool = vec3(.60, .62, .75); float d = dot(n, l), lum = dot(base, vec3(.3, .59, .11));
        vec3 lit = mix(base, warm, .15 + .12 * clamp(1. - lum * 1.8, 0., 1.)), shade = mix(base * cool, vec3(.20, .22, .32), .10), c = d > .62 ? lit : d > .22 ? base : shade;
        float g = vT.y < .5 ? .5 : 0., s = dot(n, normalize(l + vec3(0., 0., 1.))); // (what is neither cloth, wood nor rope shines a little)
        if (g > .25 && s > mix(.985, .955, g)) c = mix(c, vec3(1., .99, .94), .35 + .45 * g);
        oCol = vec4(c, 1.); oGeo = vec4(n.xy, vZ, vT.x);
      }` });
  const ink = new T.RawShaderMaterial({ glslVersion: T.GLSL3, depthTest: false, uniforms: { tTone: { value: null }, tGeo: { value: null }, uSize: { value: new T.Vector2() }, uLines: { value: new T.Vector4() } },
    vertexShader: 'in vec3 position; void main() { gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `precision highp float; precision highp int; uniform highp sampler2D tTone, tGeo; uniform vec2 uSize; uniform vec4 uLines; out vec4 o;
      vec4 T(ivec2 p) { return any(lessThan(p, ivec2(0))) || any(greaterThanEqual(p, ivec2(uSize))) ? vec4(0.) : texelFetch(tTone, p, 0); }
      vec4 G(ivec2 p) { return texelFetch(tGeo, clamp(p, ivec2(0), ivec2(uSize) - 1), 0); }
      vec4 One(ivec2 p) {
        const vec3 INK = vec3(.150, .147, .185); vec4 c = T(p);
        if (c.a < .5) { for (int r = 1; r <= 3; r++) for (int k = 0; k < 16; k++) { float a = (float(k) + float(r) * .33) * 6.2831853 / 16.; if (T(p + ivec2(round(vec2(cos(a), sin(a)) * uLines.x * float(r) / 3.))).a > .5) return vec4(INK, 1.); } return vec4(0.); }
        vec4 g = G(p); bool line = false; vec3 n1 = vec3(g.xy, sqrt(clamp(1. - dot(g.xy, g.xy), 0., 1.)));
        for (int k = 0; k < 8; k++) {
          float a = float(k) * .7853982; ivec2 q = p + ivec2(round(vec2(cos(a), sin(a)) * uLines.y)); if (T(q).a < .5) return vec4(mix(INK, c.rgb * .3, .15), 1.);
          vec4 h = G(q); if (abs(h.w - g.w) > .5 || abs(h.z - g.z) > uLines.y * uLines.z * 9. + .12) line = true; if (dot(n1, vec3(h.xy, sqrt(clamp(1. - dot(h.xy, h.xy), 0., 1.)))) < .62) line = true;
        }
        return line ? vec4(mix(c.rgb * .42, INK, .45), 1.) : c;
      }
      void main() { ivec2 at = ivec2(gl_FragCoord.xy) * ${OVER}; vec4 s = vec4(0.); for (int y = 0; y < ${OVER}; y++) for (int x = 0; x < ${OVER}; x++) { vec4 c = One(at + ivec2(x, y)); s += vec4(c.rgb * c.a, c.a); } o = s / ${OVER * OVER}.; }` });
  const cam = new T.Camera(), quad = new T.Mesh(new T.PlaneGeometry(2, 2), ink); quad.frustumCulled = false; const sq = new T.Scene(); sq.add(quad);
  const list = [], skip = [], keys = {}, seen = new Map(), of = {}; let nan = 0;
  for (const [id, d] of Object.entries(ITEMS)) {
    const t = thing(id, d); if (!t) { skip.push(id); continue; }
    if (!t.geo.getAttribute('aPart')) parts(t.geo);
    const g = t.geo, n = g.getAttribute('position').count; for (const [k, v] of [['aPropTile', 0]]) if (!g.getAttribute(k)) g.setAttribute(k, new T.BufferAttribute(new Float32Array(n).fill(v), 1));
    const at = (roll) => { const [a, y, z = 0] = t.view || [16, -24], m = new T.Matrix4().makeRotationZ((z + roll) * D).multiply(new T.Matrix4().makeRotationX(a * D)).multiply(new T.Matrix4().makeRotationY(y * D)), v = new T.Vector3(), bb = new T.Box3(), P = g.getAttribute('position'); for (let i = 0; i < n; i++) bb.expandByPoint(v.fromBufferAttribute(P, i).applyMatrix4(m)); return { m, bb, s: bb.getSize(new T.Vector3()) }; };
    const W = (d.w || 1) * PX, H = (d.h || 1) * PX, unit = PX / 32, edge = unit * ((d.w || 1) * (d.h || 1) <= 1 ? 1.7 : 2.6), fit = (s) => Math.min((W - edge * 2) / s.x, (H - edge * 2) / s.y);
    const v = at(0), f = fit(v.s); if (!Number.isFinite(f)) { nan++; skip.push(id); continue; }
    const w = Math.ceil(v.s.x * f + edge * 2), h = Math.ceil(v.s.y * f + edge * 2), ww = w * OVER, hh = h * OVER, k = f * OVER; // (only what it covers is kept)
    const A = new T.WebGLRenderTarget(ww, hh, { count: 2, type: T.FloatType, minFilter: T.NearestFilter, magFilter: T.NearestFilter }), B = new T.WebGLRenderTarget(w, h, { depthBuffer: false });
    const c = v.bb.getCenter(new T.Vector3()), dz = Math.max(1e-4, v.s.z) * 1.1;
    tone.uniforms.uView.value.setFromMatrix4(v.m); tone.uniforms.uClip.value.set((2 * k) / ww, 0, 0, (-c.x * 2 * k) / ww, 0, (2 * k) / hh, 0, (-c.y * 2 * k) / hh, 0, 0, -2 / dz, (c.z * 2) / dz, 0, 0, 0, 1);
    const mesh = new T.Mesh(g, tone); mesh.frustumCulled = false; const sc = new T.Scene(); sc.add(mesh);
    R.setClearColor(0, 0); R.setRenderTarget(A); R.clear(); R.render(sc, cam);
    ink.uniforms.tTone.value = A.textures[0]; ink.uniforms.tGeo.value = A.textures[1]; ink.uniforms.uSize.value.set(ww, hh); ink.uniforms.uLines.value.set(1.05 * unit * OVER, 0.34 * unit * OVER, 1 / k, OVER);
    R.setRenderTarget(B); R.clear(); R.render(sq, cam);
    const px = new Uint8Array(w * h * 4); R.readRenderTargetPixels(B, 0, 0, w, h, px); A.dispose(); B.dispose();
    const im = new ImageData(w, h); let hash = 7; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((h - 1 - y) * w + x) * 4, j = (y * w + x) * 4, a = px[i + 3]; for (let q = 0; q < 3; q++) im.data[j + q] = a ? Math.min(255, (px[i + q] * 255) / a) : 0; im.data[j + 3] = a; hash = (Math.imul(hash, 31) + px[i] + px[i + 1] * 3 + px[i + 2] * 7 + a) | 0; }
    const sig = `${w}x${h}:${hash}`; (keys[t.key] ||= []).push(id);
    if (!seen.has(sig)) { seen.set(sig, list.length); list.push({ im, w, h }); } of[id] = seen.get(sig);
  }
  // the atlas: rows, the tallest first
  const AW = 2048, G = 4, ord = list.map((_, i) => i).sort((a, c) => list[c].h - list[a].h || list[c].w - list[a].w); let x = 0, y = 0, row = 0; const at = [];
  for (const i of ord) { const q = list[i]; if (x + q.w > AW) { x = 0; y += row + G; row = 0; } at[i] = [x, y, q.w, q.h]; x += q.w + G; row = Math.max(row, q.h); }
  const cv = document.createElement('canvas'); cv.width = AW; cv.height = y + row; const c2 = cv.getContext('2d'); list.forEach((q, i) => c2.putImageData(q.im, at[i][0], at[i][1]));
  const page = document.createElement('canvas'); page.width = AW; page.height = cv.height; const pc = page.getContext('2d'); pc.fillStyle = '#d9cba6'; pc.fillRect(0, 0, AW, cv.height); pc.drawImage(cv, 0, 0);
  R.dispose(); return { webp: cv.toDataURL('image/webp', Q), page: page.toDataURL('image/jpeg', 0.88), at, of, skip, keys, nan, size: [AW, cv.height] };
}, { PX, Q, VIEW, LURE, BY_HAND });
const buf = Buffer.from(r.webp.split(',')[1], 'base64'); writeFileSync(path.join(OUT, 'icons.webp'), buf); writeFileSync(path.join(OUT, 'page.jpg'), Buffer.from(r.page.split(',')[1], 'base64'));
writeFileSync(path.join(OUT, 'icons.json'), JSON.stringify({ px: PX, at: r.at, of: r.of }));
console.log(`${Object.keys(r.of).length} items, ${r.at.length} pictures, atlas ${r.size.join(' x ')}, ${(buf.length / 1024).toFixed(0)} KB, bad sizes ${r.nan}`);
console.log('by hand still:', r.skip.join(' ')); for (const [k, v] of Object.entries(r.keys)) console.log(' ', k, v.join(' '));
await b.close(); process.exit(bad || r.nan ? 1 : 0);
