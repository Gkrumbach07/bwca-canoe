import * as THREE from 'three';

// The people's own bodies on the figure pool (npcs.js Body): a look's `folk` (people-looks.js: plain colours and garments)
// built once in a worker (people-mesh.js), kept by what it says, and hung on a figure's bones in place of the paddler's
// mesh, on the same material: one draw a person (the paddler's hat and bun are in the mesh), no program added. A store's
// people are asked for as they are settled (70 m off), before they are drawn (40 m); one not ready yet is not drawn until
// they are, so nobody is seen to change; after WAIT the paddler's figure stands in, should the worker have failed.
const KEEP = 40;           // bodies kept once nobody wears them
const WAIT = 2500;         // ms
const FAR = [7.5, 9];    // metres from you: past the second the coarse mesh, within the first the fine one
const made = new Map();    // the look's words -> { key, near, far, state, use, wait: [] }
let worker = null, seq = 0; const asked = new Map();

function mesh(m) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(m.nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(m.col, 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(m.si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(m.sw, 4, true));
  g.setIndex(new THREE.BufferAttribute(m.idx, 1)); g.computeBoundingSphere();
  return { geo: g, pfdAt: m.pfdAt, vestAt: m.vestAt };
}
function start() {
  if (worker || typeof Worker === 'undefined') return worker;
  worker = new Worker(new URL('./people-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data: d }) => {
    const e = asked.get(d.id); asked.delete(d.id); if (!e) return;
    if (d.error) { console.warn('people: a body', d.error); e.state = 'failed'; } else { e.near = mesh(d.near); e.far = mesh(d.far); e.state = 'ready'; }
    for (const f of e.wait.splice(0)) f();
  };
  worker.onerror = (err) => { console.warn('people: the worker', err.message); for (const e of asked.values()) { e.state = 'failed'; for (const f of e.wait.splice(0)) f(); } asked.clear(); };
  return worker;
}
function ask(folk) {
  const key = JSON.stringify(folk); let e = made.get(key);
  if (e) { made.delete(key); made.set(key, e); return e; } // (the last asked for, last to go)
  e = { key, near: null, far: null, state: 'asked', use: 0, wait: [] }; made.set(key, e);
  const w = start(); if (!w) { e.state = 'failed'; return e; }
  asked.set(++seq, e); w.postMessage({ id: seq, look: JSON.parse(key) }); // (as it was keyed: nothing undefined goes over the builder's own values)
  if (made.size > KEEP) for (const [k, x] of made) { if (x.use || x.state === 'asked') continue; made.delete(k); if (x.near) { x.near.geo.dispose(); x.far.geo.dispose(); } if (made.size <= KEEP) break; }
  return e;
}
export function warmFolk(list) { for (const f of list) if (f) ask(f); }
export const folkStats = () => ({ made: made.size, asked: asked.size, ready: [...made.values()].filter((e) => e.state === 'ready').length });

export class FolkBody {
  constructor(fig, extras = []) { this.fig = fig; this.extras = [fig.hat, ...extras]; this.e = null; this.isFar = false; this.timer = 0; }
  // after the figure is dressed in the paddler's way (its hat and bun shown as that look says)
  wear(folk) {
    if (this.e) this.e.use--;
    clearTimeout(this.timer); this.timer = 0; this.e = folk ? ask(folk) : null; this.fig.mesh.visible = true;
    if (!this.e) { this.fig.wearMesh(null); return; }
    const e = this.e; e.use++;
    if (e.state === 'ready') { this.put(); return; }
    this.fig.wearMesh(null); if (e.state === 'failed') return;
    const shown = this.extras.map((x) => x.visible); this.fig.mesh.visible = false; for (const x of this.extras) x.visible = false;
    const stand = () => { this.fig.mesh.visible = true; this.extras.forEach((x, i) => { x.visible = shown[i]; }); };
    e.wait.push(() => { if (this.e !== e || e.use < 1) return; clearTimeout(this.timer); this.timer = 0; if (e.state === 'ready') this.put(); else stand(); });
    this.timer = setTimeout(() => { if (this.e === e && e.state !== 'ready') stand(); }, WAIT);
  }
  put() { for (const x of this.extras) x.visible = false; this.fig.mesh.visible = true; this.fig.wearMesh(this.isFar ? this.e.far : this.e.near); }
  // how far you are from them: which mesh
  near(x, z) {
    const m = this.fig.group.matrixWorld.elements, d = Math.hypot(m[12] - x, m[14] - z), far = this.isFar ? d > FAR[0] : d > FAR[1];
    if (far === this.isFar) return; this.isFar = far; if (this.e && this.e.state === 'ready') this.put();
  }
}
