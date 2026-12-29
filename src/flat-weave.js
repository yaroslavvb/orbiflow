// The flat Weave in the pane and in the periodic texture on Riemann's sphere.
import { COLORS } from './model.js';
import { weave, linesOf, bandOf, rateOf } from './weave.js';
import { groupsOf, kagomeOf } from './weaving.js';

export const WEAVE = { W0: 0.055 };

// euclid-prints.js gives the lines in the classes' drawing order, top first.
// strands: as the closed shape has it, a group is a strand and not a way (weave-strands.js). They are told in their own order, for the first line of the list is of one strand here and of another there.
export function euclidGroupsOf(W, lines, lit, strands = null) {
  const byK = new Map();
  for (const l of lines) {
    const k = strands ? strands.of(l.k, l.j) : l.k;
    let g = byK.get(k);
    if (!g) {
      const cls = W.classes[l.k] || {};
      g = { color: strands?.colours[k] || l.color || cls.color || COLORS[l.k % COLORS.length], lines: [], on: lit(cls), over: [] };
      byK.set(k, g);
    }
    g.lines.push({ p: l.p, t: l.t, half: l.half, a: l.a, b: l.b });
  }
  return (strands ? [...byK].sort(([a], [b]) => a - b).map(([, g]) => g) : [...byK.values()]).reverse();
}

/** The lines a flat Kagome is painted along: midway between the rows of cone points, where linesOf's own run through them. */
export const linesBetween = (model, W, R, at) => linesOf(model, { ...W, opt: { ...W.opt, between: true } }, null, R, at);

// At the plane's infinity a finite list of lines around the observer
// always runs out. Draw the lines through the atlas and its margin in
// lattice coordinates. The shader can then visit arbitrarily far cells.
export function atlasWeave(model, scene, radius, colors, woven, selected) {
  const W = weave(model, null, WEAVE);
  const lines = linesOf(model, W, null, radius);
  // The only cut belonging to a flat Weave band is the first waist,
  // on the torus and the pillow. Selection includes an active slider.
  const lit = c => selected && c.cut === 1;
  if (model.euclid) return euclidGroupsOf(W, lines, lit);

  // On 2222, all four features are cones. Kagome uses the same
  // partition for the colours but paints midway between cone rows.
  const opts = { colors, lit };
  const n = model.st.orders.length;
  if (!woven) return groupsOf(W, lines, bandOf, scene.cones, n, new Map(), opts);
  return kagomeOf(W, lines, scene.cones, n, new Map(), { ...opts, draw: linesBetween(model, W, radius), rate: rateOf(model, W) });
}
