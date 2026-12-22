// unfold-gather.js — a figure that was cut comes together again before its sheet opens. Pure.
//
// The scissors leave the page's figure in two balls or more, and a Twist leaves the points of the one ball that a Join
// makes of them where the twist has them, out of the picture's plane. The sheet that Unfold opens is the whole surface's,
// and starts on the figure that the surface opens with: from either of those it went by a fade of two shapes, the one
// through the other (his words of Fri 11 Dec 2026, 20:54: "The transition is clunky. I need smooth transitions for all
// examples"). So the first leg of such a figure begins with a part of its own: the pieces run together, one cut after
// another, as they do when he joins them (figure-cut.js, planJoin), and every point goes to where it stands when the surface
// opens. The sheet then comes up on the whole figure. The surface itself, its cuts and its address are as they were, and so
// is the figure when the view is shut.
//
//   gatherOf(m, L) -> { seconds, pose, at } | null
//     m, L      the page's surface (model.js) and its figure's layout (figure-layout.js) as they stand
//     seconds   how long it takes;   pose: the whole figure's, which the sheet starts on (unfold-figure.js, placeOnFigure)
//     at(s)     the figure at s of the way, 0 as it stands, 1 whole: { layout, view, frame }: what figure.js's pose is made
//               of, and the sphere { c, r } it is seen in, which goes from the one figure's own to the next's at every cut
//     null      where the figure is whole and stands as the surface opens

import { build, cloneLayout, mix, retarget } from './figure-layout.js';
import { planJoin } from './figure-cut.js';
import { pose } from './figure.js';
import { cutsOf, piecesOf, sigOf } from './model.js';
import { join } from './carve.js';
import { defaultState } from './tree.js';
import { defaultFlat, joinFlat } from './flat.js';

/** How long the first cut takes to close, each one after it, and the way home that is left, seconds; and the longest that all of it takes. */
const FIRST = 1.1, NEXT = 0.6, HOME = 0.5, MOST = 2.2;
const viewOf = (x) => ({ orders: x.st.orders, pieces: piecesOf(x), cuts: cutsOf(x) });
const ball = (p) => !p.shape || p.shape === 'ball';
/** The cuts that part the figure: each with a piece on either side. */
const parting = (L) => Object.values(L.cuts).filter((c) => L.pieces[c.a] && L.pieces[c.b] && c.a !== c.b);

/** The layout with the ends of its one ball where they stand when the surface opens: home's, by their names. */
function asItOpens(m, L, view) {
  const at = viewOf({ kind: m.kind, st: m.kind === 'E' ? defaultFlat() : defaultState(sigOf(m)) }), home = Object.values(build(at).pieces), B = cloneLayout(L), p = Object.values(B.pieces)[0];
  if (home.length !== 1 || !ball(home[0]) || home[0].ends.length !== p.ends.length) return null;
  const k = p.ends.length, spread = k > 10 && k % 2 === 1;
  for (const e of p.ends) {
    const i = home[0].ends.findIndex((x) => x.key === e.key);
    if (i < 0) return null;
    // (an odd number of points too many for one ring, 11 or 13: the page stands two of them one over the other. The sheet
    //  starts where they are evenly round)
    const a = Math.PI - Math.PI / k + (2 * Math.PI * i) / k, q = home[0].ends[i];
    e.h = spread ? [Math.sin(a), 0, Math.cos(a)] : q.h; e.hf = spread ? [0, 1, 0] : q.hf;
  }
  return retarget(B, view);
}

export function gatherOf(m, L) {
  if (!m || !L || (m.kind !== 'H' && !(m.kind === 'E' && !m.euclid))) return null;
  const here = viewOf(m), legs = [], frameOf = (l, v) => { const p = pose(l, v); return { c: p.centre.slice(), r: p.radius }; };
  let x = { kind: m.kind, st: m.st }, view = here, at = L, frame = frameOf(L, here);
  const seen = frame;
  /** A part of the way: the steps that take the figure from where it stands to `to`, in so many seconds. */
  const leg = (steps, to, seconds) => { const all = steps.reduce((s, p) => s + p.seconds, 0), next = frameOf(to, view); legs.push({ seconds, steps: steps.filter((p) => p.seconds > 0).map((p) => ({ ...p, seconds: (p.seconds * seconds) / (all || 1) })), view, f0: frame, f1: next }); at = to; frame = next; };
  while (parting(at).length) {
    const cut = parting(at)[0];
    x = { kind: x.kind, st: x.kind === 'E' ? joinFlat(x.st) : join(x.st, cut.id) };
    view = viewOf(x);
    if (view.cuts.some((c) => c.id === cut.id)) return null;                 // (a cut that does not go)
    const plan = planJoin(at, view, cut.id);
    leg(plan, plan[plan.length - 1].to, legs.length ? NEXT : FIRST);
  }
  if (Object.keys(at.pieces).length !== 1 || !ball(Object.values(at.pieces)[0])) return null;
  const home = asItOpens(m, at, view);
  if (!home) return null;
  const p0 = Object.values(at.pieces)[0], p1 = Object.values(home.pieces)[0], far = p0.ends.some((e, i) => Math.hypot(...e.d.map((c, j) => c - p1.ends[i].d[j])) > 2e-3);
  if (far) leg([{ from: at, to: home, seconds: HOME }], home, HOME);
  if (!legs.length) return null;
  // (a figure in many pieces does not keep him waiting: they close faster)
  const all = legs.reduce((s, l) => s + l.seconds, 0), quick = Math.min(1, MOST / all), seconds = all * quick;
  for (const l of legs) { l.seconds *= quick; for (const p of l.steps) p.seconds *= quick; }
  const whole = { layout: at, view, frame }, ease = (u) => u * u * (3 - 2 * u);
  return {
    seconds, pose: pose(at, view),
    at(s) {
      if (!(s > 0)) return { layout: L, view: here, frame: seen };
      if (s >= 1) return whole;
      let t = s * seconds, i = 0, k = 0;
      while (i < legs.length - 1 && t > legs[i].seconds) t -= legs[i++].seconds;
      const { steps, f0, f1, view: v } = legs[i], f = ease(Math.min(1, t / legs[i].seconds));
      while (k < steps.length - 1 && t > steps[k].seconds) t -= steps[k++].seconds;
      // (each step eased as the page's own: page-loop.js)
      return { layout: mix(steps[k].from, steps[k].to, ease(Math.min(1, t / steps[k].seconds))), view: v, frame: { c: f0.c.map((c, j) => c + (f1.c[j] - c) * f), r: f0.r * Math.pow(f1.r / f0.r, f) } };
    },
  };
}
