// The way to a place, on the screen: a small flag over it, or an arrow at the edge of the view when it is off it, with
// how far. Used by the friends' marks (coop-maps.js) and by your things (my-things.js: the paddle you left behind).
//
//   const ways = new Ways(camera, 'coop-ways');  ways.draw([{ id, x, z, name, words, colour }])   once a frame, after the camera
import { Vector3 } from 'three';
import './coop.css';

const _v = new Vector3();

export class Ways {
  constructor(camera, id) {
    this.camera = camera; this.tags = new Map();
    this.el = document.createElement('div'); this.el.id = id; this.el.className = 'ways'; this.el.hidden = true; document.body.appendChild(this.el);
  }
  draw(list) {
    const hide = !list.length; if (this.el.hidden !== hide) this.el.hidden = hide;
    const W = window.innerWidth, H = window.innerHeight, seen = new Set(), cam = this.camera;
    for (const w of list) {
      seen.add(w.id);
      let t = this.tags.get(w.id);
      if (!t) {
        const e = document.createElement('div'); e.className = 'way'; e.innerHTML = '<i></i><b></b><span></span>'; this.el.appendChild(e);
        t = { e, name: e.children[1], far: e.children[2] }; this.tags.set(w.id, t);
      }
      if (t.colour !== w.colour) t.e.style.setProperty('--c', t.colour = w.colour);
      if (t.nm !== w.name) t.name.textContent = t.nm = w.name;
      if (t.words !== w.words) t.far.textContent = t.words = w.words;
      // the place as far off as the camera draws it, level with the eye, so one miles away still stands on the horizon
      const cx = cam.position.x, cz = cam.position.z, dc = Math.max(1, Math.hypot(w.x - cx, w.z - cz)), r = Math.min(dc, 500);
      _v.set(cx + (w.x - cx) / dc * r, cam.position.y, cz + (w.z - cz) / dc * r).applyMatrix4(cam.matrixWorldInverse);
      const behind = _v.z > -0.01, sx = _v.x; _v.applyMatrix4(cam.projectionMatrix);
      let x = (_v.x * 0.5 + 0.5) * W, y = (0.5 - _v.y * 0.5) * H;
      const M = 70, off = behind || x < M || x > W - M;
      if (off) { x = sx < 0 ? M : W - M; y = H * 0.45; } else y = Math.max(110, Math.min(H * 0.7, y - 46));
      const cls = off ? (sx < 0 ? 'way left' : 'way right') : 'way'; if (t.cls !== cls) t.e.className = t.cls = cls;
      t.e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
    }
    for (const [id, t] of this.tags) if (!seen.has(id)) { t.e.remove(); this.tags.delete(id); }
  }
}
