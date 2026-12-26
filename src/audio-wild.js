// The voices of the animals in wild.js, synthesized on the engine's kit like the ones in audio-voices.js: a woodpecker's
// drum, chickadee, warbler, osprey, a duckling's peep, wolves. audio.js EMIT names them.
import { env, smooth } from './audio-kit.js';
import { nz, tone } from './audio-voices.js';

const far = (au, pos, wet, echo) => { const d = au.distTo(pos); return { wet: wet + 0.25 * smooth(60, 900, d), echo: echo * au.S.open * smooth(40, 400, d) }; };

// a pileated woodpecker's roll on a dead top: hard wooden knocks, quickening, then dying away
export function drum(au, pos, size = 1) {
  const q = far(au, pos, 0.3, 0.3), v = au.voice({ ...pos, gain: 0.5 * size, ref: 14, wet: q.wet, echo: q.echo }); if (!v) return null;
  const R = au.rand, n = 14 + Math.floor(R() * 8), f = 620 + R() * 260, [o, g] = tone(v, 'triangle', f, v.t, v.t + 3), [z] = nz(v, 'white', 'bandpass', f * 2.6, 3);
  let s = v.t; for (let i = 0; i < n; i++) { const k = i / n, a = Math.sin(Math.PI * Math.min(1, 0.25 + k * 0.85)) ** 0.7; o.frequency.setValueAtTime(f, s); for (const [p, l] of [[g.gain, 0.8], [z.gain, 0.6]]) { p.setTargetAtTime(l * a, s, 0.001); p.setTargetAtTime(0, s + 0.006, 0.011); } s += 0.075 - 0.028 * k; }
  return v.until(s + 0.2);
}
// "chick-a-dee-dee-dee", or in spring the two whistled notes "fee-bee"
export function chickadee(au, pos) {
  const v = au.voice({ ...pos, gain: 0.16, ref: 9, wet: 0.2 }); if (!v) return null;
  const R = au.rand, [o, g] = tone(v, 'sine', 4000, v.t, v.t + 3), A = g.gain, F = o.frequency; let s = v.t;
  if (au.S.doy < 190 && R() < 0.5) { for (const [f, l] of [[4050, 0.42], [3500, 0.46]]) { F.setValueAtTime(f, s); A.setTargetAtTime(0.9, s, 0.02); A.setTargetAtTime(0, s + l - 0.05, 0.02); s += l; } return v.until(s + 0.1); }
  for (const f of [7200, 6100]) { F.setValueAtTime(f, s); F.linearRampToValueAtTime(f * 0.8, s + 0.05); A.setTargetAtTime(0.6, s, 0.004); A.setTargetAtTime(0, s + 0.05, 0.008); s += 0.09; }
  const h = v.osc('sawtooth', 430, s, s + 1.4), bp = v.filter('bandpass', 3700, 3), hg = v.gain(0); h.connect(bp); bp.connect(hg); hg.connect(v.input);
  for (let i = 0, n = 2 + Math.floor(R() * 4); i < n; i++) { hg.gain.setTargetAtTime(0.75, s, 0.008); hg.gain.setTargetAtTime(0, s + 0.12, 0.015); s += 0.17; }
  return v.until(s + 0.1);
}
// a yellow warbler: "sweet sweet sweet I'm so sweet"
export function warbler(au, pos) {
  const v = au.voice({ ...pos, gain: 0.13, ref: 10, wet: 0.25 }); if (!v) return null;
  const R = au.rand, k = 0.95 + R() * 0.1, [o, g] = tone(v, 'sine', 5000, v.t, v.t + 3); let s = v.t;
  for (const [a, b, l] of [[4600, 6200, 0.13], [4600, 6200, 0.13], [4600, 6200, 0.13], [5200, 4400, 0.08], [5600, 4700, 0.08], [6300, 4300, 0.1], [4300, 6900, 0.2]]) { o.frequency.setValueAtTime(a * k, s); o.frequency.linearRampToValueAtTime(b * k, s + l); g.gain.setTargetAtTime(0.9, s, 0.008); g.gain.setTargetAtTime(0, s + l - 0.02, 0.012); s += l + 0.045; }
  return v.until(s + 0.1);
}
// an osprey: a run of short thin whistles, rising and falling
export function osprey(au, pos) {
  const q = far(au, pos, 0.25, 0.3), v = au.voice({ ...pos, gain: 0.22, ref: 24, wet: q.wet, echo: q.echo }); if (!v) return null;
  const R = au.rand, n = 6 + Math.floor(R() * 5), [o, g] = tone(v, 'sine', 3000, v.t, v.t + 4); let s = v.t;
  for (let i = 0; i < n; i++) { const f = 2700 + 700 * Math.sin(Math.PI * i / n); o.frequency.setValueAtTime(f * 0.9, s); o.frequency.linearRampToValueAtTime(f * 1.12, s + 0.05); o.frequency.linearRampToValueAtTime(f * 0.9, s + 0.13); g.gain.setTargetAtTime(0.8, s, 0.01); g.gain.setTargetAtTime(0, s + 0.11, 0.02); s += 0.2 + 0.04 * R(); }
  return v.until(s + 0.1);
}
export function peep(au, pos) {
  const v = au.voice({ ...pos, gain: 0.1, ref: 6, wet: 0.08 }); if (!v) return null;
  const R = au.rand, [o, g] = tone(v, 'sine', 4000, v.t, v.t + 1.2); let s = v.t;
  for (let i = 0, n = 2 + Math.floor(R() * 3); i < n; i++) { o.frequency.setValueAtTime(3500 + R() * 400, s); o.frequency.linearRampToValueAtTime(4500, s + 0.06); g.gain.setTargetAtTime(0.8, s, 0.006); g.gain.setTargetAtTime(0, s + 0.05, 0.012); s += 0.14 + R() * 0.12; }
  return v.until(s + 0.1);
}
// one wolf: the slide up, the long held note that wavers, the fall. A pack is several of these, each on its own pitch.
export function howl(au, pos, size = 1) {
  const q = far(au, pos, 0.45, 0.5), v = au.voice({ ...pos, gain: 0.55 * size, ref: 90, wet: q.wet, echo: q.echo, pri: 2 }); if (!v) return null;
  const R = au.rand, t = v.t, f = 340 + R() * 170, L = 2.6 + R() * 2.4, lp = v.filter('lowpass', 1300, 0.6), A = v.gain(0);
  const vib = v.osc('sine', 4.6 + R(), t, t + L + 1), vg = v.gain(0); vib.connect(vg); vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(5, t + L);
  for (const [k, l, ty] of [[1, 0.75, 'triangle'], [2, 0.16, 'sine'], [3, 0.07, 'sine']]) {
    const o = v.osc(ty, f * k, t, t + L + 1), g = v.gain(l), F = o.frequency; vg.connect(F);
    F.setValueAtTime(f * k * 0.62, t); F.exponentialRampToValueAtTime(f * k * 1.06, t + 0.55); F.linearRampToValueAtTime(f * k, t + 0.9); F.setValueAtTime(f * k, t + L * 0.7); F.exponentialRampToValueAtTime(f * k * 0.68, t + L + 0.3); o.connect(g); g.connect(lp);
  }
  lp.connect(A); A.connect(v.input); env(A.gain, t, 0.4, 0.8, L - 0.6, 0.5); return v.until(t + L + 0.9);
}
