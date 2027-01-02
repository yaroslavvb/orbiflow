// line-steps.js — a line of the group on a 2D canvas, narrower where the pattern is smaller.
//
// On the hyperbolic plane a mirror, a glide or a slide is as wide as its pen wherever a copy of the surface has the room for it, and no wider than so much of a copy beyond (marks.js, lineRoom): it shrinks toward the rim with all that is round it.
// The card asks that at every pixel (chain-gl-shaders.js, LINE_FS). A canvas strokes a path in one width, so here a line is laid into several, a path to each step of the width, an eighth of an octave apart: a tenth of a px at the widest, which nobody sees.
//
//   steppedPath(G, { pen, room, flat, few, mag })   what a painter lays its lines into as into a Path2D: moveTo, lineTo, quadraticCurveTo, arc
//     .stroke(ctx)                               all of it, in the ink that is set
//   G: the chart (its scale is asked at the px: marks.js, screenScaleAt); pen: the widest, px; room: the widest on the surface, the plane's unit (Infinity: as wide as the pen everywhere); flat: on the flat plane's round charts (marks.js, flatLineRoom); few: in fewer steps; mag: how many times as wide as at zoom 1 the pen is

import { screenScaleAt } from './marks.js';
import { BAND_ID, DISC_ID, UHP_ID } from './chart-ids.js';

/** So many steps halve the width; and so often halved a line is gone: it has a twentieth of the ink of one px then. (few: half as many steps, and gone sooner, for lines that go out as they come together: ∗23∞ has three hundred bundles of them in the band, and each step of each is a stroke) */
const STEPS = 8, HALVES = 5, FEW = 4, FEW_HALVES = 3.5;
/** A stretch is looked at in pieces so long, px, and in so many at the most. (Those charts' lines come in stretches of 20 px, and the scale of a ball is dear) */
const PIECE = 12, FLAT_PIECE = 30, MOST = 64;

/** How many px the unit has at a place (screenScaleAt): of the charts in which a surface has a hundred thousand stretches told here. */
function scaleOf(G, flat) {
  if (flat) return (x, y) => screenScaleAt('E', G, x, y, G.scaleE);
  const { cx, cy, y0, S } = G, by = 1 / Math.max(1, G.Rpx), half = 0.5 * G.Rpx, id = G.deep ? -1 : G.chartId;
  if (id === UHP_ID) return (x, y) => y0 - y;
  if (id === BAND_ID && !G.upright) return (x, y) => { const d = Math.abs(y - cy) / S; return d < 1.5707 ? S * Math.cos(d) : 0; };
  if (id === DISC_ID) return (x, y) => { const u = (x - cx) * by, v = (y - cy) * by; return half * (1 - u * u - v * v); };
  return (x, y) => screenScaleAt('H', G, x, y);
}

export function steppedPath(G, { pen, room = Infinity, flat = false, few = false, mag = 1 }) {
  const STEP = few ? FEW : STEPS, FINEST = few ? FEW * FEW_HALVES : Math.round(STEPS * (HALVES + Math.log2(mag))), paths = [], narrows = room < Infinity, piece = flat ? FLAT_PIECE : PIECE, full = pen / room, scale = scaleOf(G, flat);
  let x0 = 0, y0 = 0, at = -1, x1 = NaN, y1 = NaN;
  // (full: from so many px to the unit on it is as wide as its pen)
  const stepAt = (x, y) => { const k = scale(x, y); return k >= full ? 0 : k > 0 ? Math.min(FINEST, Math.round(STEP * Math.log2(full / k))) : FINEST; };
  /** The path of that step, standing at (x, y): a stretch that goes on from the last one in the same step goes on in the path. */
  const pathAt = (step, x, y) => {
    const path = paths[step] || (paths[step] = new Path2D());
    if (step !== at || x !== x1 || y !== y1) path.moveTo(x, y);
    at = step;
    return path;
  };
  /** The pen stands at (x, y) now, by a path or by none. */
  const stands = (x, y, path) => { x0 = x; y0 = y; if (path) { x1 = x; y1 = y; } };
  /** A stretch no longer than a piece, as most are, is as wide as in its middle: the path for it, null where it is too fine to lay. */
  const pathBy = (x, y) => { const step = narrows ? stepAt(x, y) : 0; return step < FINEST ? pathAt(step, x0, y0) : null; };
  /** A longer one, to (x, y) and `long` px, in as many parts as its width has steps: point(t) is its place a part t of the way, and lay(path, s, t, end) lays what is between two of them. */
  function stretch(long, x, y, point, lay) {
    const n = Math.min(MOST, Math.ceil(long / piece)), put = (step, s, t) => {
      const from = s ? point(s) : [x0, y0], to = t < 1 ? point(t) : [x, y];
      if (step < FINEST) { lay(pathAt(step, ...from), s, t, to); [x1, y1] = to; }
    };
    let was = stepAt(...point(0.5 / n)), s = 0;
    for (let i = 1; i < n; i++) { const step = stepAt(...point((i + 0.5) / n)); if (step !== was) { put(was, s, i / n); s = i / n; was = step; } }
    put(was, s, 1);
    x0 = x; y0 = y;
  }
  const isShort = (long) => !narrows || long <= piece;
  return {
    moveTo(x, y) { x0 = x; y0 = y; },
    lineTo(x, y) {
      const a = x0, b = y0, dx = x - a, dy = y - b, long = Math.sqrt(dx * dx + dy * dy);
      if (!(long < Infinity)) return;
      if (isShort(long)) { const path = pathBy(a + dx / 2, b + dy / 2); if (path) path.lineTo(x, y); stands(x, y, path); return; }
      stretch(long, x, y, (t) => [a + t * dx, b + t * dy], (path, s, t, end) => path.lineTo(...end));
    },
    quadraticCurveTo(cx, cy, x, y) {
      const a = x0, b = y0, ux = cx - a, uy = cy - b, vx = x - cx, vy = y - cy, long = Math.sqrt(ux * ux + uy * uy) + Math.sqrt(vx * vx + vy * vy);
      if (isShort(long)) { const path = pathBy((a + 2 * cx + x) / 4, (b + 2 * cy + y) / 4); if (path) path.quadraticCurveTo(cx, cy, x, y); stands(x, y, path); return; }
      // (the part of it between s and t is such a curve again, whose third point is where the two lines along it at its ends meet)
      const on = (p, c, q, t) => (1 - t) * (1 - t) * p + 2 * t * (1 - t) * c + t * t * q, mid = (p, c, q, s, t) => (1 - s) * (1 - t) * p + (s + t - 2 * s * t) * c + s * t * q;
      stretch(long, x, y, (t) => [on(a, cx, x, t), on(b, cy, y, t)], (path, s, t, end) => path.quadraticCurveTo(mid(a, cx, x, s, t), mid(b, cy, y, s, t), ...end));
    },
    arc(cx, cy, r, from, to, back = false) {
      const all = 2 * Math.PI, by = (back ? -1 : 1) * (Math.abs(to - from) >= all ? all : (((back ? from - to : to - from) % all) + all) % all), a = (t) => from + t * by, long = r * Math.abs(by), x = cx + r * Math.cos(a(1)), y = cy + r * Math.sin(a(1));
      if (isShort(long)) { const path = pathBy(cx + r * Math.cos(a(0.5)), cy + r * Math.sin(a(0.5))); if (path) path.arc(cx, cy, r, from, to, back); stands(x, y, path); return; }
      stretch(long, x, y, (t) => [cx + r * Math.cos(a(t)), cy + r * Math.sin(a(t))], (path, s, t) => path.arc(cx, cy, r, a(s), a(t), back));
    },
    stroke(ctx) {
      const cap = ctx.lineCap;
      ctx.lineCap = 'butt';                                   // (two steps meet end to end: with round ends each such place would be a dot, for the ink is clear)
      paths.forEach((path, step) => { ctx.lineWidth = pen * 2 ** (-step / STEP); ctx.stroke(path); });
      ctx.lineCap = cap;
    },
    get any() { return paths.length > 0; },
  };
}
