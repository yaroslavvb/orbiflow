// How the model goes when a hand takes it from one place of the chart to another.
import { ORIGIN, apply, blend, minus, mul, range, sum } from '../math.js';

// What a hand moves is the model, or the ball that it lies on.
export const heldIn = ({ chart, scene }) => chart.ball ?? { G: scene.G, toModel: chart.toModel };
// Whether it can take hold there. A strip it takes from anywhere.
export const allowed = ({ kind, edge, inset = 0.002 }, z, margin = inset) =>
  kind === 'strip' || edge(z) > margin;
// How far one can go from a place on the chart to another one.
export function upTo(chart, from, to, margin) {
  let part = 0;
  for (let d = 1; d > 1e-7; d /= 2)
    if (part + d <= 1 && allowed(chart, blend(from, to, part + d), margin)) part += d;
  return blend(from, to, part);
}

// Move the model straight from q back to p, or on from there so many times as far. The hyperbolic picture is always the
// one that it began with, slid through its middle. Then how it is turned depends on where it stands, not on the way
// there, and a round of many strokes brings it back as it was. Such a slide is two half turns, one about the middle and
// one half way to where the first middle is now. Tell that place, not so far off that numbers fail.
function straight(G, p, q, far, { half: from }) {
  if (G.curvature >= 0) return { motion: (t) => G.translate(G.mix(p, q, t), p) };
  const back = G.turn(from);
  const to = G.norm(sum(apply(back, p), q));
  const half = G.norm(G.mix(from, to, far));
  const motion = (t) => mul(back, G.turn(G.mix(from, to, t)));
  return { motion, half: G.mix(ORIGIN, half, Math.min(1, 4 / G.dist(ORIGIN, half))) };
}

export function dragger(state, eye) {
  // What the next slide has to know of those before it: that place half way, and the depth of a chart with a slide of
  // its own. Begin anew after a turn.
  let stand;
  function anew() {
    stand = { half: ORIGIN, depth: 0 };
  }
  anew();
  // Take what is at a to b, and the same step again for each of so many doublings. Close to a rim a small step can
  // go so far that numbers fail, so eight units in all have to do.
  function drag(a, b, source, doublings = 0) {
    const { G, toModel } = heldIn(state);
    const [p, q] = [toModel(a), toModel(b)];
    const part = Math.min(1, 8 / 2 ** doublings / G.dist(p, q));
    const { motion, ...then } =
      state.chart.slide?.(a, b, stand) ?? straight(G, p, G.mix(p, q, part), 2 ** doublings, stand);
    const all = (t) => range(doublings).reduce((M) => mul(M, M), motion(t));
    if (eye.transform(all, source)) Object.assign(stand, then);
    // Up a cusp the view goes only so deep. Go half as far then, and so on. A flick that just stood
    // there would leap once more when it has slowed down.
    else if (Math.hypot(...minus(a, b)) > 1e-7) drag(a, blend(a, b, 0.5), source, doublings);
  }
  // The next one goes straight, whatever was before.
  const forget = () => (stand.half = ORIGIN);
  return { drag, anew, forget };
}
