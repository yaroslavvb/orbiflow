// flat-law-reference.js — a law of src/flat-law.js asked of one point of the plane, as the painter's shader asks it of a pixel
// (domain-gl-shaders.js, lawAt), and the same print asked of its pieces, as the canvas painters lay them: for the tests.

import { scene } from '../../src/pattern.js';
import { printOf } from '../../src/prints.js';

/** What a law says of the model's point (x, y): its colour, the pair of pants (hue), light or deep (tone), and how far the nearest border lies (the plane's unit). */
export function lawAt(law, x, y) {
  let hue = 0, tone = 0, off = Infinity, row = 0;
  const h = law.fams.find((f) => f.flips === 'hue');
  if (h) row = Math.floor(h.k[0] * x + h.k[1] * y + h.c);
  for (const f of law.fams) {
    let t = f.k[0] * x + f.k[1] * y + f.c;
    if (f.sheared) t -= law.shear.off[((row % 2) + 2) % 2] + Math.floor(row / 2) * law.shear.step;
    if (f.flips === 'hue') hue += Math.floor(t);
    if (f.flips === 'tone') tone += Math.floor(t);
    off = Math.min(off, Math.abs(t - Math.round(t)) / Math.hypot(f.k[0], f.k[1]));
  }
  const odd = (v) => ((v % 2) + 2) % 2;
  return { color: law.tones[odd(hue)][odd(tone)], hue: odd(hue), tone: odd(tone), off };
}

const inside = (poly, x, y) => {
  let yes = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) yes = !yes;
  }
  return yes;
};

/** The print's pieces round the model's origin, out to R, and the colour of the uppermost of them at a point (null: the ground shows). */
export function piecesOf(model, print, cut = null, R = 9) {
  const still = { ...model, st: { ...model.st, view: [1, 0, 0, 0, 1, 0, 0, 0, 1] } }, sc = scene(still, R, { cache: false });
  const collar = printOf(still, null, print, cut ? { cut } : null), laid = [];
  for (let f = collar.length - 1; f >= 0; f--) {
    const got = collar[f];
    if (!got) continue;
    const at = sc.cones.filter((c) => c.f === f).concat((sc.rims || []).filter((c) => c.f === f));
    for (const s of got) if (s.look === 'fill') for (const c of at) laid.push({ s, T: c.T, over: c.T[0] * c.T[4] - c.T[1] * c.T[3] < 0 });
  }
  return (x, y) => {
    let color = null;
    for (const { s, T, over } of laid) {
      const det = T[0] * T[4] - T[1] * T[3], dx = x - T[2], dy = y - T[5];
      if (inside(s, (T[4] * dx - T[1] * dy) / det, (-T[3] * dx + T[0] * dy) / det)) color = over ? s.flipColor || s.color : s.color;
    }
    return color;
  };
}
