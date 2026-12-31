// chain-gl-rim.js — the light of a print where its copies are too small to be told apart: by the rim of Poincaré's disc, for the two painters of the pattern, and by the foot of the half-plane, where no list ends (smallOf).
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
/** ... and to a ring of the Rings (chain-gl-ribbons.js, the pass of the borders). */
const RING_BORDER = 0.34;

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
 * What one copy of a feature lays, part by part: [inks, how much of them, how much of their border's, how far from the copy's place, does it go out where the list ends, is it a thin line]; null where a print is told otherwise.
 * (An outline lies half over its own fill. What goes along a cut is listed farther out than the points, and is not let go: chain-gl-ribbons.js)
 */
function strandsLay(got, own, ribbon) {
  const strands = got.strands ? got : [got], filled = strands.some((s) => s && s.look === 'fill'), lays = [];
  for (const s of strands) {
    if (!s || s.length < 3) return null;
    // (a colour symmetry's or a mirror's copies have inks of their own, as many of the one as of the other)
    const ink = s.color || own, inks = got.cosetColors && got.cosetColors.length ? got.cosetColors : [ink, s.flipColor || got.flipColor || ink], look = s.look || 'mail';
    if (look === 'fill') { const { area, way } = fillOf([s], middleOf(s)); lays.push([inks, area, 0, way, !s.half]); continue; }
    if (look !== 'mail' && !(look === 'edge' && filled)) return null;
    const { len, way } = lengthOf(s), wide = len * 2 * (s.rib || ribbon), seen = s.fine ? SEEN : 1;
    lays.push(look === 'edge' ? [inks, -wide / 2, wide, way, !s.open, true] : [inks, seen * wide, seen * (s.fine ? BORDER : RING_BORDER) * wide, way, !s.open]);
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
 * What a print comes to where its copies cannot be told apart, as light over nothing, [r, g, b, how much of the ground it hides]: `all` of it, `body`, all but its thin lines, and `round`, what goes out where the list of the points ends, with
 * `way`, how far from its point that lies, and `goes`, how much of the whole it is; `filled`: it is stones or figures, not bands. null: a print that is told otherwise (a weave, one that is laid by tiles).
 * isEven: a piece of the surface has an area, and the print this light on the average of it. apart: how far it is from one copy to the next, in the plane's unit. lays: 'bands', 'stones' or 'figures'. isRings: its bands keep half a pixel, however small the copy.
 * isLit: the rim is covered by it all round, and has that light. An open end has a ground of its own there, and a cusp's lobes are bare (what is beside them is little, a fiftieth of white on 23∞), but under the Pebbles: until Mon 28 Dec 2026
 * those had a dark ring by the rim on every surface with a cusp, from the zoom on at which the painters change.
 */
function lightOf({ collar, commas, weave, colors, ribbon = 0.075, edgeRgb, model }) {
  const st = model && model.st, figures = commas && commas.polys && commas.polys.some(Boolean) ? commas : null, by = figures ? figures.polys : collar;
  if (!by || by.byTile || (weave && weave.length) || !st || model.kind !== 'H' || st.elementary) return null;
  const key = `${colors}|${ribbon}|${edgeRgb}`, had = made.get(by);
  if (had && had.key === key) return had.got;
  const parts = featuresOf(model).concat(mirrorCorners(model).map((order) => ({ kind: 'corner', order }))), area = areaOfState(st), all = [0, 0, 0, 0], body = [0, 0, 0, 0], round = [0, 0, 0, 0];
  // (up a cusp there is nothing, but in a print of stones: one of them lies there, and goes to the rim)
  const goesUp = (got) => !!got && (got.strands ? got : [got]).some((s) => s && s.cuspE > 0);
  let far = 0, copies = 0, bare = 1, got = { all, body, round, way: 0, goes: 0, filled: false, lays: '', apart: 0, isRings: !figures && Array.from(by).some((s) => s && (s.strands ? s : [s]).some((x) => x && (x.look || 'mail') === 'mail' && !x.fine)), upCusps: cusped(st), isEven: !funnelled(st), isLit: !funnelled(st) && (!cusped(st) || parts.every((x, f) => x.order !== Infinity || goesUp(by[f]))) };
  for (const [f, x] of parts.entries()) {
    if (!by[f]) continue;
    const own = colorAt(colors, f), lays = figures ? figureLays(by[f], figures.under && figures.under[f], own) : strandsLay(by[f], own, ribbon);
    if (!lays) { got = null; break; }
    copies += shareOf(x);
    // (the Rings lie over one another as they fall, the first feature's uppermost, on 237 so close that all of them would cover the plane one and a half times: `bare`, what is left of it for the next feature's)
    const much = (shareOf(x) * lays.reduce((sum, [, core, border]) => sum + core + border, 0)) / area, seen = got.isRings ? (bare * (1 - Math.exp(-much))) / much : 1;
    bare *= Math.exp(-much);
    got.filled ||= !!figures || by[f].some((s) => s.look === 'fill');
    for (const [inks, core, border, way, goes, isLine] of lays) {
      const share = shareOf(x), add = [0, 0, 0, share * (core + border)];
      for (const rgb of inks.map(parseHexRgb)) { const ink = rgbToLin(rgb), rim = rgbToLin(rimRgb(rgb, edgeRgb)); for (let c = 0; c < 3; c++) add[c] += (share * (core * ink[c] + border * rim[c])) / inks.length; }
      for (let c = 0; c < 4; c++) { all[c] += add[c]; if (!isLine) body[c] += seen * add[c]; if (goes) round[c] += add[c]; }
      if (goes) far += add[3] * way;
    }
  }
  if (got && !(all[3] > 0)) got = null;
  if (got && round[3] > 0) { got.way = far / round[3]; got.goes = round[3] / all[3]; }
  if (got) { got.apart = Math.sqrt(area / copies); got.lays = figures ? 'figures' : got.filled ? 'stones' : 'bands'; }
  // (to a piece's own area. That of 22f has none, and nobody asks for its light)
  if (got && got.isEven) for (const sum of [all, body, round]) sum.forEach((v, c) => { sum[c] = v / area; });
  made.set(by, { key, got });
  return got;
}
/** The same by the rim of a round chart, whose painters go by it for every print but the Rings. */
export const sumOfPrint = (frame) => { const sum = lightOf(frame); return sum && !sum.isRings ? sum : null; };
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
/**
 * By the foot of the half-plane no list ends. The copies stand there down to the rim itself, each with an edge as soft as a pixel and with lines as wide as a screen can show, and all together they were a dark strip by day. A hand brings the
 * folding painter, which has the print's own light in the place of copies so small, and as it came down the last rows of pixels turned lighter by up to 51 of a hundred (the Rings of 22222, Wed 30 Dec 2026; seen first at the chainmail of 642, on Mon 28 Dec).
 * So the copies go out by how large they are, by and by, and the ground has their light. WHOLE: `whole` [a, b], a copy is whole where the plane's unit has a + b / apart px, for it stands so far from the next one, and gone at a sixth of that scale: a stone by
 * day from 5 px to the unit down to 1 on 3333, and from 11 to 2 on 237. `lined`: and the dark line round it, round a figure, or a band's border, goes long before it, a stone's from 14 px on 3333 and from 42 on 237, as the folding painter lets those go:
 * they are as wide there as anywhere, and made most of that strip. (With one number for all, as by the rim of the disc, a strip of one gray stood at the foot at rest.) They were set beside the hand's own picture of the same place, on eight surfaces, by the colours that one sees
 * there and not by the light of a whole row of pixels: that is right as well where a gray fog stands for small stones that a hand then brings out of it, as it was on Wed 30 Dec 2026 before that was looked at. By night the stones go in the last
 * two to five pixels alone, and figures, which cover little, and the Rings not at all: their smallest copies are as light as their mean.
 * RINGS: of the Rings, which that painter has as dark as this one by day, so many px to the unit, where it goes over to their light (domain-gl-shaders.js, isFlatRim, seen).
 */
const same = (law) => ({ whole: law, lined: law }), WHOLE = {
  bands: { day: { whole: [1.5, 4], lined: [4, 16] }, night: same([3, 3]) }, figures: { day: { whole: [4, 8], lined: [10, 20] }, night: null }, stones: { day: { whole: [2.5, 3.5], lined: [6, 14] }, night: { whole: [1.5, 1.5], lined: [4, 8] } },
}, RINGS = { day: [3.3, 5, 3.3, 5], night: null };
/**
 * That law for the picture `frame`, in px to the plane's unit, the copies' two numbers and their lines' (chain-gl-shaders.js, uSmall), or null where its ground has no light for them: on another chart, on a surface with open ends, whose rim is bare, or in
 * a print that is told otherwise. Nor where no other painter takes this picture over as a hand comes down: on the band, which rests with the painter that moves it (plan-pattern.js, planPainter), and where the cell is too large for that one (alone:
 * disc.js, isAlone). There all copies stand to the rim, at rest and under a hand. (Under the scissors it has the picture under a hand as well, and keeps this law: the foot is not to change as they are put on.)
 * Where a cusp's lobes come down to the rim, as on 23∞, the lines alone go, for which the ground needs no light. Each lobe is bare ground there, or one stone, however small the copies beside it are, and a gray strip stood across them all at rest that no
 * hand's picture has (Wed 30 Dec 2026, before it was live: a row of pixels had the right light on the average, and no place of it). Under figures by day that light is hardly seen, 4 of a hundred at the most.
 */
export function smallOf(frame) {
  const sum = frame.isUhp && !frame.alone && frame.drawGround ? lightOf(frame) : null;
  if (!sum || !sum.isEven) return null;
  const at = frame.dark ? 'night' : 'day', inLobes = sum.upCusps && sum.lays !== 'figures';
  if (sum.isRings) return inLobes ? null : RINGS[at];
  const law = WHOLE[sum.lays][at], range = ([a, b]) => { const px = a + b / sum.apart; return [px / 6, px]; };
  if (!law || (inLobes && law.lined === law.whole)) return null;
  return [...(inLobes ? [0, 0] : range(law.whole)), ...range(law.lined)];
}
/** What the print comes to by the rim of the strands' picture, where its ground is to have it. (Not in one that the Surface wears, which is read only where the print is whole: disc.js, wholeTo.) */
const rimMean = ({ collar, commas, weave, colors, ribbon, edgeRgb, model, isDisc, G, sceneR, pxUnit }) => ((isDisc || G?.deep) && sceneEnds(G, sceneR) > 2.5 && !pxUnit ? meanOfPrint({ collar, commas, weave, colors, ribbon, edgeRgb, model }) : null);
/**
 * Does the strands' picture end in a ring of bare ground by its rim, or in the light of its print? A flick is averaged from the pictures that it went through (chain-gl-kept.js): the light there is what one sees of copies so small, and
 * counts for as much as any of the print; a bare ring is no part of it.
 */
export const isBareByRim = (frame) => !rimMean(frame);
/** listedAt of gl-utils.js in numbers. */
const GAUSS = [[0.0641299, 0.0379377], [0.2041499, 0.1662694], [0.3953504, 0.2957929]];
function listedAt(z, [ch, sh, end], [from, to], byCopy) {
  const clamp = (v) => Math.max(-1, Math.min(1, v)), drawnTo = (far) => Math.acos(clamp((ch - far / z) / Math.max(1e-6, sh))) / Math.PI, goneAt = (part) => drawnTo(from + (to - from) * part), t = Math.max(0, Math.min(1, (z - from) / (to - from)));
  if (ch * z + sh * Math.sqrt(Math.max(0, z * z - 1)) <= from) return 1;
  return byCopy ? GAUSS.reduce((sum, [part, much]) => sum + much * (goneAt(part) + goneAt(1 - part)), 0) : drawnTo(end) * (1 - t * t * (3 - 2 * t));
}
const RING_STOPS = 12;
/**
 * The same for the 2D canvas, which has the first pictures: the ring's inks from its inner edge to the rim, [[how far out in the disc, 0 to 1, [r, g, b]], …], or null where the ground is bare there. Until Thu 31 Dec 2026 it was bare in those of every
 * print, and a ring of 4 to 10 px lit up all round the disc as the card's picture came.
 */
export function rimRing(frame) {
  const mean = rimMean(frame), law = mean && mean.goes > 0 ? listLaw(mean, sceneEnds(frame.G, frame.sceneR)) : null;
  if (!law) return null;
  const ground = rgbToLin(frame.gRgb), { past, fade, byCopy } = law, first = Math.tanh(0.5 * Math.max(0, Math.acosh(fade[0]) - mean.way));
  return Array.from({ length: RING_STOPS + 1 }, (_, i) => {
    const r = first + ((1 - first) * i) / RING_STOPS, gone = 1 - listedAt((1 + r * r) / Math.max(1e-9, 1 - r * r), past, fade, byCopy);
    return [r, ground.map((g, c) => linChanToSrgb(Math.max(0, g + gone * (mean.round[c] - g * mean.round[3]))))];
  });
}
/** Tells the program `u` of the strands' ground of that light. */
export function tellRim(gl, u, frame) {
  if (frame.small?.[1] > 0) { tellLight(gl, u, frame, [0, 0, 1], lightOf(frame).body); return; }
  const { sceneR } = frame, mean = rimMean(frame), law = mean && mean.goes > 0 ? listLaw(mean, sceneEnds(frame.G, sceneR)) : null;   // (a surface of handles alone has nothing but bands along its cuts, and they are listed out to the rim)
  if (!law) { gl.uniform4f(u.uPast, 0, 0, 0, 0); return; }
  gl.uniform2f(u.uFadeZ, ...law.fade);
  gl.uniform1i(u.uByCopy, law.byCopy ? 1 : 0);
  tellLight(gl, u, frame, law.past, mean.round);
}
/** What the ground takes on where the print is gone: its light there, in the place of as much of the ground's own as it hides. */
function tellLight(gl, u, { gRgb, sharpLinear }, past, light) {
  gl.uniform4f(u.uPast, ...past, sharpLinear ? 1 : 0);
  gl.uniform3f(u.uRound, ...rgbToLin(gRgb).map((g, c) => light[c] - g * light[3]));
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
