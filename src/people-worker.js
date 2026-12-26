// people-mesh.js off the frame: a look in, both its meshes' arrays out
import { buildPerson } from './people-mesh.js';
self.onmessage = (e) => {
  const { id, look } = e.data;
  try { const near = buildPerson(look, true), far = buildPerson(look, false); self.postMessage({ id, near, far }, [near, far].flatMap((m) => [m.pos, m.nor, m.col, m.si, m.sw, m.idx].map((a) => a.buffer))); }
  catch (err) { self.postMessage({ id, error: String((err && err.stack) || err) }); }
};
