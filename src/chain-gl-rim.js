// chain-gl-rim.js — the light of a print where its copies are too small to be told apart: by the rim of Poincaré's disc, for the two painters of the pattern.
//
// The list of the strands' painter ends a few pixels short of the rim (page-scene-reach.js, sceneRadius), at copies that are still some eight pixels wide, and the last of
// them are let go (chain-gl-insts.js, setFadeZUniform). So its disc ended in a ring of bare ground, 7 px wide, where the folding painter has the pattern up to the rim: in a
// zoom the ring came, or went, in the one picture in which the painters change, and the disc's outline with it (found Sun 27 Dec 2026, at 1.3 times on 222222 and 2 times on
// 22222; of what he saw on Fri 11 Dec, 22:04: "the outline of the thing just appears and disappears"). The ground there has the print's own light now, by as much as is missing
// of it. His word for the rim, of the Jets, Thu 17 Dec 2026, 09:55: "I want the rim to have the color of the location … at infinity".
//
// So by the rim there is one law for both, listLaw: which part of the print the list has at a place. The strands' painter has the rest of it as light in its ground. The folding one has the stones and the bands themselves up to the rim, and
// as the disc opens they are seen. It goes over to that picture by and by, from two thirds on of the zoom at which that one takes over (domain-cell.js, bandLaw), as its widths do. Where the print has no light of its own there, beside a
// funnel, on a surface with a cusp and on Klein's chart, that painter's ground is bare, and the folding one lets as much of its picture go in the same ring. That is not all of it: what lies along a cut, at a cusp and round an open end is
// listed out to the rim and stays: three quarters of what the stones of 23∞ cover.

import { ORIGIN, dist, triArea, unitPt } from './hyp.js';
import { colorAt, linChanToSrgb, parseHexRgb, rgbToLin } from './gl-math.js';
import { rimRgb } from './chain-gl-geom.js';
import { FADE_FROM, FADE_TO, sceneEnds } from './chain-gl-insts.js';
import { areaOfState, cusped, funnelled } from './tree.js';
import { featuresOf } from './model.js';
import { mirrorCorners } from './scene-by-feature.js';

/** So much of a band is seen: the rest lies under its neighbours, where they cross. And its border adds so much to that, where the bands are thin. (Asked place by place on 25 surfaces, Sun 27 Dec 2026: 0.77 to 1 of a band, but on o3 0.73, and three quarters of the border.) */
const SEEN = 0.88, BORDER = 0.47;

/** How many copies of what a feature lays there are to one piece of the surface: a cone point's goes round it p times over, and a corner's 2p. Of a cut's side, a cusp and an open end it is a turn, and of a corner at infinity half of one. */
const shareOf = ({ kind, order }) => (kind === 'cone' ? 1 / order : kind === 'corner' ? 1 / (2 * order) : kind === 'ideal-corner' ? 1 / 2 : 1);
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
 * `way`, how far from its point that lies, and `goes`, how much of the whole it is; `filled`: it is stones or figures, not bands. null: a print that is told otherwise (a weave, one that is laid by tiles).
 * isLit: the rim is covered by it all round, and has that light. An open end has a ground of its own there, and a cusp's lobes are bare (what is beside them is little, a fiftieth of white on 23∞), but under the Pebbles: until Mon 28 Dec 2026
 * those had a dark ring by the rim on every surface with a cusp, from the zoom on at which the painters change.
 */
export function sumOfPrint({ collar, commas, weave, colors, ribbon = 0.075, edgeRgb, model }) {
  const st = model && model.st, figures = commas && commas.polys && commas.polys.some(Boolean) ? commas : null, by = figures ? figures.polys : collar;
  if (!by || by.byTile || (weave && weave.length) || !st || model.kind !== 'H' || st.elementary) return null;
  const key = `${colors}|${ribbon}|${edgeRgb}`, had = made.get(by);
  if (had && had.key === key) return had.got;
  const parts = featuresOf(model).concat(mirrorCorners(model).map((order) => ({ kind: 'corner', order }))), area = areaOfState(st), all = [0, 0, 0, 0], round = [0, 0, 0, 0];
  // (up a cusp there is nothing, but in a print of stones: one of them lies there, and goes to the rim)
  const goesUp = (got) => !!got && (got.strands ? got : [got]).some((s) => s && s.cuspE > 0);
  let far = 0, got = { all, round, way: 0, goes: 0, filled: false, upCusps: cusped(st), isLit: !funnelled(st) && (!cusped(st) || parts.every((x, f) => x.order !== Infinity || goesUp(by[f]))) };
  for (const [f, x] of parts.entries()) {
    if (!by[f]) continue;
    const own = colorAt(colors, f), lays = figures ? figureLays(by[f], figures.under && figures.under[f], own) : strandsLay(by[f], own, ribbon);
    if (!lays) { got = null; break; }
    got.filled ||= !!figures || by[f].some((s) => s.look === 'fill');
    for (const [inks, core, border, way, goes] of lays) {
      const share = shareOf(x), add = [0, 0, 0, share * (core + border)];
      for (const rgb of inks.map(parseHexRgb)) { const ink = rgbToLin(rgb), rim = rgbToLin(rimRgb(rgb, edgeRgb)); for (let c = 0; c < 3; c++) add[c] += (share * (core * ink[c] + border * rim[c])) / inks.length; }
      for (let c = 0; c < 4; c++) { all[c] += add[c]; if (goes) round[c] += add[c]; }
      if (goes) far += add[3] * way;
    }
  }
  if (got && !(all[3] > 0)) got = null;
  if (got && round[3] > 0) { got.way = far / round[3]; got.goes = round[3] / all[3]; }
  // (to a piece's own area. That of 22f has none, and nobody asks for its light)
  if (got && got.isLit) for (const sum of [all, round]) sum.forEach((v, c) => { sum[c] = v / area; });
  made.set(by, { key, got });
  return got;
}
/** The same of a print whose light the rim has; null of any other. */
export const meanOfPrint = (frame) => { const sum = sumOfPrint(frame); return sum && sum.isLit ? sum : null; };

/** All of it as an atlas has it, whose texels keep light, or the values of the screen. */
export const meanInAtlas = (mean, light) => {
  const [r, g, b, a] = (mean && mean.all) || [0, 0, 0, 0];
  return light || !(a > 0) ? [r, g, b, a] : [...[r, g, b].map((v) => linChanToSrgb(v / a) * a), a];
};

/**
 * Which part of that print its list has at a place, where that ends sceneR from the middle, as gl-utils.js, listedAt, takes it: { past, fade, byCopy }.
 * (A copy's bands go out as a whole, by how far off its own middle is. A fill goes out pixel by pixel: COMMA_FS, hypEdgeFade)
 */
const listLaw = ({ way, filled }, sceneR) => ({ past: [Math.cosh(way), Math.sinh(way), Math.cosh(sceneR)], fade: [Math.cosh(sceneR - FADE_FROM), Math.cosh(sceneR - FADE_TO)], byCopy: !filled });
/** What the print comes to by the rim of the strands' picture, where its ground is to have it. (Not in one that the Surface wears, which is read only where the print is whole: disc.js, wholeTo.) */
const rimMean = ({ collar, commas, weave, colors, ribbon, edgeRgb, model, isDisc, G, sceneR, pxUnit }) => ((isDisc || G?.deep) && sceneEnds(G, sceneR) > 2.5 && !pxUnit ? meanOfPrint({ collar, commas, weave, colors, ribbon, edgeRgb, model }) : null);
/**
 * Does the strands' picture end in a ring of bare ground by its rim, or in the light of its print? A flick is averaged from the pictures that it went through (chain-gl-kept.js): the light there is what one sees of copies so small, and
 * counts for as much as any of the print; a bare ring is no part of it.
 */
export const isBareByRim = (frame) => !rimMean(frame);
/** Tells the program `u` of the strands' ground of that light. */
export function tellRim(gl, u, frame) {
  const { gRgb, sceneR, sharpLinear } = frame, mean = rimMean(frame), law = mean && mean.goes > 0 ? listLaw(mean, sceneEnds(frame.G, sceneR)) : null;   // (a surface of handles alone has nothing but bands along its cuts, and they are listed out to the rim)
  gl.uniform4f(u.uPast, ...(law ? [...law.past, sharpLinear ? 1 : 0] : [0, 0, 0, 0]));
  if (!law) return;
  gl.uniform2f(u.uFadeZ, ...law.fade);
  gl.uniform1i(u.uByCopy, law.byCopy ? 1 : 0);
  gl.uniform3f(u.uRound, ...rgbToLin(gRgb).map((g, c) => mean.round[c] - g * mean.round[3]));
}
/** A print that is told otherwise goes out pixel by pixel, all of it: each as a thing that lies where it is listed. */
const BY_PLACE = { way: 0, filled: true, goes: 1 };
/**
 * The same for the folding painter's program, which comes to that one's picture: { past: listedAt's three, and 1 where a copy goes out as a whole; goes: how much of the print does }. Its uFadeZ it has as every program of a chart: chain-gl-insts.js, fadeZ.
 * (hasLight: that one has the print's light by its rim. Then of the Pebbles of a cusped surface nothing goes: three quarters of what they cover are the stones of the cusps, and those stay)
 */
export function listedOf(sum, sceneR, hasLight = !!sum && sum.isLit) {
  const { past, byCopy } = listLaw(sum || BY_PLACE, sceneR), { goes, upCusps } = sum || BY_PLACE;
  return { past: [...past, byCopy ? 1 : 0], goes: hasLight && upCusps ? 0 : goes };
}
