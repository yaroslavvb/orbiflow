import { mul, rot, tx } from '../../../src/hyp.js';
import { encode, makeModel, parseSignature, refresh, shift, viewToken } from '../../../src/model.js';
import { scene } from '../../../src/pattern.js';
import { reroot } from '../../../src/tree.js';

// ---- A cusp, or a mirror's corner at infinity, stands on the rim straight below the middle of the picture.
/** The address of a surface so turned, with the middle of the picture so deep in that cusp. */
export function cuspBelow(sig, deep) {
  const m = makeModel(parseSignature(sig)), sc = scene(m, 4, { cache: false }), X = [...sc.ideal, ...sc.tips].map((c) => c.X).sort((a, b) => a[2] - b[2])[0];
  shift(m, mul(rot(-Math.PI / 2), mul(tx(-deep - Math.log(X[2])), rot(-Math.atan2(X[1], X[0])))));
  reroot(m.st, m.geo); refresh(m);
  return `${encode(m)}&v=${viewToken(m)}`;
}

/**
 * What the page shows about that place, by its light (white is 1). The mark of a cusp reaches 20 px from it, its dot 6 (13 and 4 until Mon 28 Dec 2026, and 27 and 8 for the day after).
 *   mark    how many css px of a white dot lie there on the picture's side of the rim, and how many beyond it (by night)
 *   light   the mean light inside the rim from 14 to 34 px from the place, and from 40 to 80
 *   tone    how much of the first of these two is of one tone
 */
export const aboutTheCusp = (page) => page.evaluate(() => window.__aboutTheCusp());
/** (given to a page before its own scripts, for one that is read from its first picture on) */
export const readTheCusp = () => {
  window.__aboutTheCusp = () => {
    const g = window.__ink.grab(1), { cx, cy, Rpx, geom } = window.orbiflow.paintView(), { chart } = window.orbiflow.state(), flat = chart === 'uhp' || chart === 'band';
    const st = document.getElementById('stage2').getBoundingClientRect(), cv = document.getElementById('c2').getBoundingClientRect(), left = cv.left - st.left, top = cv.top - st.top, X = (flat ? geom.cx : cx) + left, Y = (flat ? geom.y0 : cy + Rpx) + top;
    const mark = [0, 0], light = [0, 0], many = [0, 0], tones = new Map();
    for (let y = Math.max(0, Math.floor(Y - 82)); y < Math.min(g.h, Y + 14); y++) for (let x = Math.max(0, Math.floor(X - 82)); x < Math.min(g.w, X + 82); x++) {
      const d = Math.hypot(x + 0.5 - X, y + 0.5 - Y), over = flat ? y + 0.5 - Y : Math.hypot(x + 0.5 - cx - left, y + 0.5 - cy - top) - Rpx, k = 3 * (y * g.w + x), [r, v, b] = [g.o[k], g.o[k + 1], g.o[k + 2]];
      if (d < 12 && Math.min(r, v, b) > 0.55) mark[over > 0 ? 1 : 0]++;
      const ring = over > -2 ? -1 : d > 14 && d < 34 ? 0 : d > 40 && d < 80 ? 1 : -1; if (ring < 0) continue;
      many[ring]++; light[ring] += 0.2126 * r + 0.7152 * v + 0.0722 * b;
      if (!ring) { const t = [r, v, b].map((c) => Math.round(c * 40)).join(' '); tones.set(t, (tones.get(t) || 0) + 1); }
    }
    return { path: window.orbiflow.disc.renderPath(), mark, light: light.map((s, i) => s / Math.max(1, many[i])), tone: Math.max(0, ...tones.values()) / Math.max(1, many[0]) };
  };
};
