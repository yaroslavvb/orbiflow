// chain-gl-rim.js — the light of a print where its copies are too small to be told apart: by the rim of Poincaré's disc, for the two painters of the pattern.
//
// The list of the strands' painter ends a few pixels short of the rim (page-scene-reach.js, sceneRadius), at copies that are still some eight pixels wide, and the last of
// them are let go (chain-gl-insts.js, setFadeZUniform). So its disc ended in a ring of bare ground, 7 px wide, where the folding painter has the pattern up to the rim: in a
// zoom the ring came, or went, in the one picture in which the painters change, and the disc's outline with it (found Sun 27 Dec 2026, at 1.3 times on 222222 and 2 times on
// 22222; of what he saw on Fri 11 Dec, 22:04: "the outline of the thing just appears and disappears"). The ground there has the print's own light now, by as much as is missing
// of it; and the folding painter, whose atlas has less than that so far out, comes to the same in its last three pixels on the way to the zoom at which it gives way (domain-cell.js, rimSeen). His word for the rim, of
// the Jets, Thu 17 Dec 2026, 09:55: "I want the rim to have the color of the location … at infinity".

import { ORIGIN, dist, triArea, unitPt } from './hyp.js';
import { colorAt, linChanToSrgb, parseHexRgb, rgbToLin } from './gl-math.js';
import { rimRgb } from './chain-gl-geom.js';
import { FADE_FROM, FADE_TO } from './chain-gl-insts.js';
import { areaOfState, cusped, funnelled } from './tree.js';
import { featuresOf } from './model.js';
import { mirrorCorners } from './scene-by-feature.js';

/** So much of a band is seen: the rest lies under its neighbours, where they cross. And its border adds so much to that, where the bands are thin. (Asked place by place on 25 surfaces, Sun 27 Dec 2026: 0.77 to 1 of a band, but on o3 0.73, and three quarters of the border.) */
const SEEN = 0.88, BORDER = 0.47;

/** How many copies of what a feature lays there are to one piece of the surface: a cone point's goes round it p times over, and a corner's 2p. Of a cut's side it is a turn. */
const shareOf = ({ kind, order }) => (kind === 'cone' ? 1 / order : kind === 'corner' ? 1 / (2 * order) : 1);
/** The middle of an outline, from which the painter tells how far out a copy of it is (chain-gl.js, getPolyEntry, centerPt): a strand is told in its tile's frame, and not from its own point. */
const middleOf = (poly) => unitPt(poly.reduce((sum, q) => sum.map((v, k) => v + q[k]), [0, 0, 0]));
/** How long a strand is, and how far from there it lies, on the average. */
function lengthOf(poly) {
  const o = middleOf(poly);
  let len = 0, way = 0;
  for (let i = poly.open ? 1 : 0; i < poly.length; i++) { const a = poly[(i || poly.length) - 1], b = poly[i], d = dist(a, b); len += d; way += (d * (dist(o, a) + dist(o, b))) / 2; }
  return { len, way: len > 0 ? way / len : 0 };
}
/** What these outlines fill, and how far from the place o that lies, on the average. */
function fillOf(polys, o = ORIGIN) {
  let area = 0, way = 0;
  for (const poly of polys || []) for (let i = 0; i < poly.length; i++) { const a = poly[(i || poly.length) - 1], b = poly[i], t = triArea(o, a, b); area += t; way += (t * (dist(o, a) + dist(o, b))) / 3; }
  return { area: Math.abs(area), way: area ? way / area : 0 };
}

/**
 * What one copy of a feature lays, part by part: [inks, how much of them, how much of their border's, how far from the copy's place, does it go out where the list ends]; null where a print is told otherwise.
 * (An outline lies half over its own fill. What goes along a cut is listed farther out than the points, and is not let go: chain-gl-ribbons.js)
 */
function strandsLay(got, own, ribbon) {
  const strands = got.strands ? got : [got], filled = strands.some((s) => s && s.look === 'fill'), lays = [];
  for (const s of strands) {
    if (!s || s.length < 3) return null;
    // (a colour symmetry's or a mirror's copies have inks of their own, as many of the one as of the other)
    const ink = s.color || own, inks = got.cosetColors && got.cosetColors.length ? got.cosetColors : [ink, s.flipColor || got.flipColor || ink], look = s.look || 'mail';
    if (look === 'fill') { const { area, way } = fillOf([s], middleOf(s)); lays.push([inks, area, 0, way, !s.half]); continue; }
    if (!(look === 'mail' && s.fine) && !(look === 'edge' && filled)) return null;
    const { len, way } = lengthOf(s), wide = len * 2 * (s.rib || ribbon);
    lays.push(look === 'edge' ? [inks, -wide / 2, wide, way, !s.open] : [inks, SEEN * wide, SEEN * BORDER * wide, way, !s.open]);
  }
  return lays;
}
/** The same of a figure: `edge`, a little larger, lies under it. */
function figureLays(polys, edge, own) {
  const { area, way } = fillOf(polys);
  return [[[own], area, Math.max(0, fillOf(edge).area - area), way, true]];
}

const made = new WeakMap();
/**
 * What a print comes to where its copies cannot be told apart, as light over nothing, [r, g, b, how much of the ground it hides]: `all` of it, and `round`, what goes out where the list of the points ends, with
 * `way`, how far from its point that lies; `filled`: it is stones or figures, not bands. null: a print that is told otherwise (a weave, one that is laid by tiles), and a surface whose rim is not covered by it:
 * an open end has a ground of its own there, and a cusp's lobes are bare (what is beside them is little, a fiftieth of white on 23∞).
 */
export function meanOfPrint({ collar, commas, weave, colors, ribbon = 0.075, edgeRgb, model }) {
  const st = model && model.st, figures = commas && commas.polys && commas.polys.some(Boolean) ? commas : null, by = figures ? figures.polys : collar;
  if (!by || by.byTile || (weave && weave.length) || !st || model.kind !== 'H' || st.elementary || funnelled(st) || cusped(st)) return null;
  const key = `${colors}|${ribbon}|${edgeRgb}`, had = made.get(by);
  if (had && had.key === key) return had.got;
  const parts = featuresOf(model).concat(mirrorCorners(model).map((order) => ({ kind: 'corner', order }))), area = areaOfState(st), all = [0, 0, 0, 0], round = [0, 0, 0, 0];
  let far = 0, got = { all, round, way: 0, filled: false };
  for (const [f, x] of parts.entries()) {
    if (!by[f]) continue;
    const own = colorAt(colors, f), lays = figures ? figureLays(by[f], figures.under && figures.under[f], own) : strandsLay(by[f], own, ribbon);
    if (!lays) { got = null; break; }
    got.filled ||= !!figures || by[f].some((s) => s.look === 'fill');
    for (const [inks, core, border, way, goes] of lays) {
      const share = shareOf(x) / area, add = [0, 0, 0, share * (core + border)];
      for (const rgb of inks.map(parseHexRgb)) { const ink = rgbToLin(rgb), rim = rgbToLin(rimRgb(rgb, edgeRgb)); for (let c = 0; c < 3; c++) add[c] += (share * (core * ink[c] + border * rim[c])) / inks.length; }
      for (let c = 0; c < 4; c++) { all[c] += add[c]; if (goes) round[c] += add[c]; }
      if (goes) far += add[3] * way;
    }
  }
  if (got && !(all[3] > 0)) got = null;
  if (got && round[3] > 0) got.way = far / round[3];
  made.set(by, { key, got });
  return got;
}

/** All of it as an atlas has it, whose texels keep light, or the values of the screen. */
export const meanInAtlas = (mean, light) => {
  const [r, g, b, a] = (mean && mean.all) || [0, 0, 0, 0];
  return light || !(a > 0) ? [r, g, b, a] : [...[r, g, b].map((v) => linChanToSrgb(v / a) * a), a];
};

/** Tells the program `u` of the strands' ground of it. (A picture that the Surface wears is read only where the print is whole: disc.js, wholeTo.) */
export function tellRim(gl, u, { collar, commas, weave, colors, ribbon, edgeRgb, gRgb, model, isDisc, sceneR, pxUnit, sharpLinear }) {
  const mean = isDisc && sceneR > 2.5 && !pxUnit ? meanOfPrint({ collar, commas, weave, colors, ribbon, edgeRgb, model }) : null, got = mean && mean.way > 0 ? mean : null;
  // (a copy's bands go out as a whole, by how far off its own middle is: for the law of the ground they end where the half of it is gone. A fill goes out pixel by pixel: COMMA_FS, hypEdgeFade)
  const from = Math.cosh(sceneR - FADE_FROM), to = Math.cosh(sceneR - FADE_TO), filled = got && got.filled;
  gl.uniform4f(u.uPast, ...(got ? [Math.cosh(got.way), Math.sinh(got.way), filled ? Math.cosh(sceneR) : (from + to) / 2, sharpLinear ? 1 : 0] : [0, 0, 0, 0]));
  gl.uniform2f(u.uFadeZ, ...(filled ? [from, to] : [0, 0]));
  if (got) gl.uniform3f(u.uRound, ...rgbToLin(gRgb).map((g, c) => got.round[c] - g * got.round[3]));
}
