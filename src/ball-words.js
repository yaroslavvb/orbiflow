// ball-words.js — a picture far in on Riemann's sphere, as an address tells it.
//
// Up to 8 times an address has how the ball is turned, how near it is and how far aside (`ball`, `z`, `pan`: page-address.js), each to its seventh digit. Far in those say nothing any more. So past 8 five words take their place,
// which tell the picture as its painters have it, from the pane's own middle (ball-near.js), and are as short at any depth:
//
//   bz   the zoom's logarithm
//   bf   how far the plane's infinity is from the middle, as a logarithm, and which way
//   bt   which way the plane lies there
//   bm   how far the ball's edge is, and which way
//   bp   which place of the pattern the middle is: its steps along the surface's own two, less whole 720,720s of them
//
// Lengths go by the radius that the ball has at zoom 1, so that a pane of another size opens the same place as near. Infinity's place says to seven digits where on the plane the middle is, and that far out there are thousands of cells in
// the seventh. The last word has the rest: what is read is the ball's turn nearest to the other four that has this very place in the middle.

import { euclidChartGeom, euclidZoomMax, FLAT_BALL } from './euclid-chart.js';
import { nearOf, viewFrom } from './ball-near.js';
import { cellScaleOf, invE, modelOfEuclid } from './euclid-model.js';
import { modelOf } from './flat.js';
import { apply } from './hyp.js';

/** Every cell that a painter folds into goes into so many steps of the surface's lattice, and so does the lattice of every coloring of it in up to sixteen colors. */
const STEPS = 720720;
/** A middle that lies beside the ball is told from the nearest place so far inside its edge (in its radius at zoom 1). */
const INSIDE = 5e-4;
const PANE = 1000;                                                           // (px: any size would do)
const pictureOf = (m, chart, more = {}) => euclidChartGeom(chart, PANE, PANE, { cellScale: cellScaleOf(m), ...more });

/** The ball's radius at zoom 1, in the picture's own (`unit` below, by which a shift is told): the inverted plane's is the larger one. */
export const sizeOf = (chart) => (chart === 'inverted' ? FLAT_BALL : 1);

/** The surface's two steps: how many of them the plane's place w is from its origin, and how far so many of them go, both as the chart has the plane. */
function stepsOf(m) {
  const { v1, v2 } = m.euclid ? modelOfEuclid(m.st) : modelOf(m.st), V = m.st.view, back = invE(V), det = v1[0] * v2[1] - v1[1] * v2[0];
  return {
    of: (w) => { const [x, y] = apply(back, [w[0], w[1], 1]); return [(v2[1] * x - v2[0] * y) / det, (v1[0] * y - v1[1] * x) / det]; },
    way: ([i, j]) => { const x = i * v1[0] + j * v2[0], y = i * v1[1] + j * v2[1]; return [V[0] * x + V[1] * y, V[3] * x + V[4] * y]; },
  };
}

/** The words of a picture of the surface m that is so near (`zoom`), shifted so far in its pane (`off`: right and down, in the ball's radius at zoom 1), and whose ball is turned so. */
export function ballWords(m, { zoom: grown, off, ball, chart = 'riemann' }) {
  const zoom = grown * sizeOf(chart), G = pictureOf(m, chart, { zoom: grown, riemannView: ball }), unit = G.RpxBase, aside = Math.hypot(...off), to = Math.min(1, (zoom - INSIDE) / aside);
  Object.assign(G, { cx: G.cx + off[0] * unit, cy: G.cy + off[1] * unit });
  const { a, b, w0 } = nearOf(G, off.map((v, i) => (i ? G.cy : G.cx) - v * unit * to)), told = (v, places) => String(Number(v.toFixed(places)));
  // (the plane's origin itself in the middle: infinity is as far off as makes no difference)
  const near = Math.log(zoom), far = Math.min(near + 40, -Math.log(Math.hypot(...b) * unit));
  return [
    `bz=${told(near, 7)}`, `bf=${told(far, 7)}_${told(Math.atan2(-b[1], b[0]), 7)}`, `bt=${told(Math.atan2(a[1], a[0]), 7)}`,
    `bm=${Number((zoom - aside).toPrecision(8))}_${told(Math.atan2(off[1], -off[0]), 7)}`, `bp=${stepsOf(m).of(w0).map((v) => told(v - STEPS * Math.floor(v / STEPS), 8)).join('_')}`,
  ];
}

/** And back, { zoom, off, ball }; null where the address q (its words, URLSearchParams) has them not all, or they are no picture's. The plane lies as the model m has it already. */
export function ballFrom(q, m, chart = 'riemann') {
  const said = ['bz', 'bf', 'bt', 'bm', 'bp'].map((word) => (q.get(word) || '').split('_').map((v) => (v ? Number(v) : NaN))), [[near], [far, farWay], [lies], [rim, rimWay], place] = said;
  if (!said.every((v, i) => v.length === [1, 2, 1, 2, 2][i] && v.every(Number.isFinite))) return null;
  const S = pictureOf(m, chart).stereoR, w = 2 * S * Math.exp(near - far), w0 = [w * Math.cos(farWay + lies), w * Math.sin(farWay + lies)];
  const steps = stepsOf(m), rest = steps.way(steps.of(w0).map((v, i) => { const more = place[i] - v; return more - STEPS * Math.round(more / STEPS); }));
  // (one that says it is nearer than the chart goes: the same place, as near as that)
  const over = Math.max(1, Math.exp(near) / (euclidZoomMax(chart) * sizeOf(chart))), zoom = Math.exp(near) / over, edge = rim / over, way = [Math.cos(rimWay), Math.sin(rimWay)], inside = Math.max(edge, INSIDE) / zoom;
  const off = [(edge - zoom) * way[0], (zoom - edge) * way[1]], ball = viewFrom({ p: way.map((v) => v * (1 - inside)), c: Math.sqrt(inside * (2 - inside)) }, w0.map((v, i) => v + rest[i]), [Math.cos(lies), Math.sin(lies)], S);
  // (a zoom of a thousand digits, an edge farther off than the ball is wide)
  return [zoom, ...off, ...ball].every(Number.isFinite) ? { zoom: zoom / sizeOf(chart), off, ball } : null;
}
