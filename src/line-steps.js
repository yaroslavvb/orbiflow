// line-steps.js — a line of the group on a 2D canvas, narrower where the pattern is smaller.
//
// On the hyperbolic plane a mirror, a glide or a slide is as wide as its pen wherever a copy of the surface has the room for it, and no wider than so much of a copy beyond (marks.js, lineRoom): it shrinks toward the rim with all that is round it.
// The card asks that at every pixel (chain-gl-shaders.js, LINE_FS). A canvas strokes a path in one width, so here a line is laid into several, a path to each step of the width, an eighth of an octave apart: a tenth of a px at the widest, which nobody sees.
//
//   steppedPath(G, { pen, room })   what a painter lays its lines into as into a Path2D: moveTo, lineTo, quadraticCurveTo, arc
//     .stroke(ctx)                    all of it, in the ink that is set
//   G: the chart (its scale is asked at the px: marks.js, screenScaleAt); pen: the widest, px; room: the widest on the surface, the plane's unit (Infinity: as wide as the pen everywhere)

import { screenScaleAt } from './marks.js';

/** So many steps halve the width; and a line that is so many steps finer than its pen is gone: it has a twentieth of the ink of one px then. */
const STEPS = 8, FINEST = 40;
/** A stretch is looked at in pieces so long, px, and in so many at the most. */
const PIECE = 12, MOST = 64;

export function steppedPath(G, { pen, room = Infinity }) {
  const paths = [];
  let x0 = 0, y0 = 0, at = -1, x1 = NaN, y1 = NaN;
  const narrows = room < Infinity, stepAt = (x, y) => { const w = room * screenScaleAt('H', G, x, y); return w >= pen ? 0 : w > 0 ? Math.round(STEPS * Math.log2(pen / w)) : FINEST; };
  /** The path of that step, standing at (x, y): a stretch that goes on from the last one in the same step goes on in the path. */
  const pathAt = (step, x, y) => {
    const path = paths[step] || (paths[step] = new Path2D());
    if (step !== at || x !== x1 || y !== y1) path.moveTo(x, y);
    at = step;
    return path;
  };
  /**
   * A stretch from where the pen stands, `long` px, in as many parts as its width has steps: point(t) is its place a part t of the way, and lay(path, s, t, end) lays what is between two of them.
   */
  function stretch(long, x, y, point, lay) {
    const put = (step, s, t) => {
      const from = s ? point(s) : [x0, y0], to = t < 1 ? point(t) : [x, y];
      if (step < FINEST) { lay(pathAt(step, ...from), s, t, to); [x1, y1] = to; }
    };
    if (!narrows) { put(0, 0, 1); x0 = x; y0 = y; return; }
    const n = Math.max(1, Math.min(MOST, Math.ceil(long / PIECE)));
    // (most are short, and of one width)
    let was = stepAt(...point(0.5 / n)), s = 0;
    for (let i = 1; i < n; i++) { const step = stepAt(...point((i + 0.5) / n)); if (step !== was) { put(was, s, i / n); s = i / n; was = step; } }
    put(was, s, 1);
    x0 = x; y0 = y;
  }
  const lineTo = (x, y) => {
    const a = x0, b = y0, long = Math.hypot(x - a, y - b);
    if (long < Infinity) stretch(long, x, y, (t) => [a + t * (x - a), b + t * (y - b)], (path, s, t, end) => path.lineTo(...end));
  };
  return {
    moveTo(x, y) { x0 = x; y0 = y; }, lineTo,
    quadraticCurveTo(cx, cy, x, y) {
      const a = x0, b = y0, on = (p, c, q, t) => (1 - t) * (1 - t) * p + 2 * t * (1 - t) * c + t * t * q;
      // (the part of it between s and t is such a curve again, whose third point is where the two lines along it at its ends meet)
      const mid = (p, c, q, s, t) => (1 - s) * (1 - t) * p + (s + t - 2 * s * t) * c + s * t * q;
      stretch(Math.hypot(cx - a, cy - b) + Math.hypot(x - cx, y - cy), x, y, (t) => [on(a, cx, x, t), on(b, cy, y, t)], (path, s, t, end) => path.quadraticCurveTo(mid(a, cx, x, s, t), mid(b, cy, y, s, t), ...end));
    },
    arc(cx, cy, r, from, to, back = false) {
      const all = 2 * Math.PI, by = (back ? -1 : 1) * (Math.abs(to - from) >= all ? all : (((back ? from - to : to - from) % all) + all) % all), a = (t) => from + t * by, point = (t) => [cx + r * Math.cos(a(t)), cy + r * Math.sin(a(t))];
      stretch(r * Math.abs(by), ...point(1), point, (path, s, t) => path.arc(cx, cy, r, a(s), a(t), back));
    },
    stroke(ctx) {
      const cap = ctx.lineCap;
      ctx.lineCap = 'butt';                                   // (two steps meet end to end: with round ends each such place would be a dot, for the ink is clear)
      paths.forEach((path, step) => { ctx.lineWidth = pen * 2 ** (-step / STEPS); ctx.stroke(path); });
      ctx.lineCap = cap;
    },
    get any() { return paths.length > 0; },
  };
}
