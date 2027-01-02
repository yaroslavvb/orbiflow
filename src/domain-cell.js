// domain-cell.js — what is drawn into a piece before it is folded over the plane: its scene, laid once in the
// piece's own frame, and the bands and lines that the shader draws for itself.

import { I3 } from './hyp.js';
import { geometry } from './tree.js';
import { featuresOf } from './model.js';
import { scene } from './pattern.js';
import { framesOf } from './commas.js';
import { sceneByFeature, mirrorCorners, ordersWith } from './scene-by-feature.js';
import { atlasWeave } from './flat-weave.js';
import { parseCssColor, rgbaOverGroundToLin, rimRgb } from './chain-gl-geom.js';
import { parseHexRgb, rgbToLin, safeHexRgb } from './gl-math.js';
import { filterMarksForOmit } from './gen-omit.js';
import { FAR_TEXELS, SWOLLEN, computeHypBakeZoom, farTexels, resolveHypTargetRpx, resolveEuclidTargetScale, computeEuclidBakeMetrics, atlasWoven, litBandsOf } from './domain-bake.js';
import { BAND_MOST, CUFF_MOST } from './domain-gl-shaders.js';
import { UHP_ID, BAND_ID } from './chart-ids.js';
import { LAW_MOST } from './flat-law.js';
import { MARK_FAMS, MARK_POINTS, MARK_INKS } from './flat-marks.js';
import { ARROW_MOST, MARK_FILL, MARK_FADE_LO, MARK_FADE_HI, flatLineRoom, lineRoom, markMost, markRefScale, mirrorPen, mirrorInk4, transInk4, glideInk, planeGlideInk, markRimInk, LIT_INK, LIT_RIM, LIT_MIRROR, euclidDashSpec, euclidArrowSpec } from './marks.js';

/** Whether the chart of that number (uChart) is one whose rim is a straight line: the half-plane or the band. */
export const straightId = (id) => id === UHP_ID || id === BAND_ID;

/** What a cell's painter is told in either geometry: a square of w CSS px at zoom 1 with dpr of the atlas's to each, in the page's looks. */
function cellOpts(opts, feats, extraCorners, w, dpr, isSrgb) {
  return {
    W: w, H: w, dpr, cx: 0.5 * w, cy: 0.5 * w, zoom: 1, chart: 'disc', uhpAngle: 0, lod: 0, srgb: !!isSrgb, clear: true, drawGround: true,
    ground: opts.ground, edge: opts.edge, dark: !!opts.dark, ink: opts.ink, mirrorInk: opts.mirrorInk || null,
    ribbon: opts.ribbon || 0.075, gap: opts.gap || 0.5, levelGap: opts.levelGap || 0,
    collar: opts.collar || [], colors: opts.colors || feats.map((x) => x.color),
    n: opts.n !== undefined ? opts.n : feats.length + extraCorners.length,
    orders: opts.orders || ordersWith(feats, extraCorners),
    markUnit: opts.markUnit || null, most: markMost(opts.W, opts.H), mark: opts.mark || null, marksOff: opts.marks === false, drawLines: opts.marks !== false,
    selC: new Set(), selK: new Set(), litBands: litBandsOf(opts),
  };
}

export function flatCell(opts, domain, bakeSize, isSrgb) {
  const { bakeScaleE, canonR } = computeEuclidBakeMetrics(domain, bakeSize);
  const canonModel = { ...opts.model, st: { ...opts.model.st, view: I3.slice() } };
  const raw = scene(canonModel, canonR, { cache: false });
  const frames = framesOf(canonModel, opts.theta || []);
  // (W, scaleE and dpr: the picture at zoom 1 in CSS pixels, and how many of the atlas's stand for one)
  const cssScale = resolveEuclidTargetScale(opts) || bakeScaleE, bakeDpr = bakeScaleE / cssScale, canonW = bakeSize / bakeDpr;
  const cell = cellOpts(opts, featuresOf(opts.model), [], canonW, bakeDpr, isSrgb), { marksOff } = cell;
  const weave = atlasWoven(opts) ? atlasWeave(canonModel, raw, canonR, cell.colors, opts.woven, opts.weave?.some(g => g.on)) : null;
  const marks = marksOff ? { cones: [], lines: [], segs: [], glides: [] } : { cones: raw.cones, lines: raw.lines, segs: raw.segs, glides: raw.glides };
  const omit = !marksOff && opts.omitGen && opts.omitGen.omit;
  return {
    ...cell, kind: 'E', Rpx: 0.5 * canonW, scaleE: cssScale, sceneR: canonR, scene: raw, frames,
    commas: opts.commas ? { ...opts.commas, frames } : null, weave, woven: !!(weave && opts.woven),
    drawCones: !marksOff, ...(omit ? filterMarksForOmit(omit, null, marks) : marks), rims: raw.rims || [], funnels: [],
  };
}

/** How far the disc's cell is walked: past the atlas's edge by the farthest collar. */
function discCellReach(collar, domain, bz) {
  const rDom = domain.rMaxP > 0 && domain.rMaxP < 0.98 ? 2 * Math.atanh(domain.rMaxP) : 2.5;
  let maxReach = 0;
  for (const c of collar) if (c && c.reach > maxReach) maxReach = c.reach;
  const rBakeEdge = bz > 1.01 ? 2 * Math.atanh(Math.min(0.96, 1.0 / bz)) : Math.max(2.5, rDom);
  return Math.min(6.4, Math.max(bz > 1.01 ? 2.6 : 4.6, rBakeEdge + Math.max(1.8, maxReach + 1.0)));
}

/** The Poincaré disc about the domain's own middle (view = domain.C0 on domain.domPants). opts.mirrors false: with all its marks but the mirrors, which the shader draws (domain-gl.js, marksOf). */
export function discCell(opts, domain, bakeSize, isSrgb, bakeZoom) {
  const canonSt = { ...opts.model.st, root: domain.domPants || 0, view: domain.C0 ? domain.C0.slice() : I3.slice() };
  const canonModel = { ...opts.model, st: canonSt, geo: geometry(canonSt) }, feats = featuresOf(opts.model);
  const bz = Math.max(1.0, bakeZoom || 1.0), targetRpx = resolveHypTargetRpx(opts, domain), canonW = (2 * targetRpx) / bz;
  const unmirrored = opts.marks === false || opts.mirrors === false;
  const raw = scene(canonModel, discCellReach(opts.collar || [], domain, bz), { cache: false, ...(unmirrored ? { skipSegs: true } : null) });
  const frames = framesOf(canonModel, opts.theta || []);
  const extraCorners = mirrorCorners(canonModel);
  const cell = cellOpts(opts, feats, extraCorners, canonW, bakeSize / canonW, isSrgb), { marksOff, mark: lit } = cell;
  const all = sceneByFeature(raw, canonModel, feats, new Map(feats.map((x) => [x.key, x])), frames);
  const shown = (list) => (!marksOff ? list : lit && lit.size ? list.filter((c) => lit.has(c.f)) : []);
  let marks = { cones: shown(all.cones), lines: marksOff ? [] : (raw.lines || []).filter((l) => !(unmirrored && l.mirror)), segs: unmirrored ? [] : raw.segs || [] };
  if (!marksOff && opts.omitGen && opts.omitGen.omit) {
    const { cones, lines, segs } = filterMarksForOmit(opts.omitGen.omit, domain.midInv || null, { ...marks, lit });
    marks = { cones, lines, segs };
  }
  // (model: by it the dashes and the arrows of a line are counted from their place on the surface, as in the other painter's picture: marks.js, getHypLineAnchors. Until Mon 28 Dec 2026 they stood by the atlas's edge)
  // (with a colour symmetry what is in the atlas is turned through the inks from copy to copy, and the ground is none: the shader lays it under. Until Sun 27 Dec 2026 it was in it, and by day two tones of it took turns round the middle of ∗238c)
  return {
    ...cell, kind: 'H', model: canonModel, lineRoom: lineRoom(opts.model), drawGround: !domain.colorSym, Rpx: targetRpx, scaleE: 1, sceneR: 0, useCull: false, scene: all, frames,
    commas: opts.commas ? { ...opts.commas, frames: frames.concat(extraCorners.map(() => I3)) } : null, weave: null, woven: false,
    drawCones: marks.cones.length > 0, ...marks, glides: null, rims: all.rims, funnels: all.funnels,
  };
}

/**
 * How far the atlas is stretched on the screen, as a share of what it bears: 1 where a texel has about a pixel.
 * With the cell given, its far end counts too, where the atlas is coarsest (farTexels).
 */
export const atlasStretch = (Rpx, dpr, bakeSize, bakeZoom, domain = null) => Math.max(
  (0.94 * Rpx * dpr) / (0.5 * bakeSize * bakeZoom),
  domain ? FAR_TEXELS / Math.max(1e-6, farTexels(domain, bakeSize, Rpx * dpr)) : 0,
);

/**
 * How far it may be stretched until the other painter draws, `one` being how far it is at zoom 1: as far as it bears, but to 1.2 times at the least. What the two have otherwise goes over on the way there and nothing changes at zoom 1 (bandLaw),
 * so where the other took over just past zoom 1 it all changed in one picture: at his laptop's size the bands of 222222 were nearly twice as wide from 1.02 times on, 21 % of white in 2,100 cells of 8 px (Mon 28 Dec 2026). A texel has 1.3 px at the most then.
 */
export const bearsTo = (one) => (one < 1 ? Math.max(1, 1.2 * one) : 1);
/** So much of that way is done at a zoom at which it is stretched so far: past 1 the other painter draws (isCrisp). */
export const worn = (stretch, zoom) => stretch / bearsTo(stretch / zoom);
/** The radius of the disc that shows the middle of the picture as large as the chart does (the band's middle line is drawn as the middle of a disc of twice its unit is). */
export const midRpx = (G) => (G.chartId === BAND_ID ? 2 * G.S : G.Rpx);
/** Is it sharp enough for a hyperbolic picture in the chart G, or one so many times as `large`? (On the band the two painters have one width, and nothing to go over. The top of the half-plane is as large as one likes) */
export const isSharpIn = (G, dpr, bakeSize, domain, large = 1) => {
  const stretch = atlasStretch(midRpx(G) / large, dpr, bakeSize, computeHypBakeZoom(domain), domain);
  return G.chartId !== UHP_ID && (straightId(G.chartId) ? stretch : worn(stretch, G.zoom / large)) <= 1;
};
/** Is the cell so large that it is too coarse at the cell's ends already at zoom 1, in any chart? physRpx: the disc's radius there, device px. */
export const isTooLarge = (domain, bakeSize, physRpx) => farTexels(domain, bakeSize, physRpx) < FAR_TEXELS;

/**
 * How wide the field's bands are: [how far from the atlas's width to the other painter's, how much of the field is seen,
 * how many times its 11 px the widest is, how many CSS px the atlas's disc has], or null where the atlas is the picture.
 *
 * In the half-plane a band is as wide as the still picture has it. On the disc and on Klein's chart the folding painter
 * draws the still picture too, up to the zoom where its atlas would be stretched, and there the widths changed in one
 * frame, on two surfaces in three by more than 5 % of white at the iPad's size: the atlas has a band as wide as the
 * domain in the middle has it, smaller in every copy further out, and the other painter 11 px wherever there is the room
 * (his note of Fri 11 Dec 2026, 22:04: "If I zoom out, the, the outline of the thing just appears and disappears"). So
 * over the last third of that zoom a band goes from the one width to the other. At zoom 1 and below nothing changes. So do the thin
 * lines of a print of figures (fieldLinesOf; domain-gl.js, goesOver), and all of the picture by the rim, where the other painter's ends.
 * finer: a part of a picture that the Surface wears, painted so many times as large (disc.js, setPart). That one is drawn at
 * zoom 1, so here too the bands are as wide as the atlas has them, and all from the field, whose edges are sharp at any size.
 */
export function bandLaw({ chartId, Rpx, zoom = 1, finer = 1, dpr, bakeSize, bakeZoom, atlasRpx, domain = null }) {
  const most = Math.max(1, zoom);
  if (straightId(chartId)) return [1, 1, most, atlasRpx];
  if (finer > 1) return [0, 1, 1, atlasRpx];
  const s = atlasStretch(Rpx, dpr, bakeSize, bakeZoom, domain), one = s / zoom, from = one < 1 ? Math.max(2 / 3, one) : 2 / 3;
  if (!(s > from)) return null;
  const t = Math.min(1, (s - from) / (bearsTo(one) - from));
  return [t * t * (3 - 2 * t), Math.min(1, 8 * t), most, atlasRpx];
}

/**
 * How the marks go over from the atlas's look to the other painter's, as the disc or Klein's chart is zoomed into: { gone: how far they have gone, 0 to 1; laid: how strong those are that are laid over the
 * folded picture, in the other painter's own way (0: none is) }. The atlas that has the marks is seen for the rest, 1 - gone (domain-gl-shaders.js, uMarked).
 *
 * In the atlas they are `swell` times as wide as they should be in the middle (domain-bake.js, bakedSwell), and the thinner the farther out their copy lies; and a small point there has its shape, where the
 * other painter has a dot. So whatever is changed at one zoom changes in one frame, somewhere in the picture. The one comes in as the other goes, over a third more of zoom: from SWOLLEN on, or from two thirds
 * of where the other painter takes over (stretch: worn, 1 there), as the bands do (bandLaw), if that is sooner. Up to a swell of 1 nothing changes, and where the other painter takes over within three
 * hundredths of where this would begin the marks are the atlas's until it does. (laid: so much more than `gone` that a line that is in both keeps its light)
 */
export function marksLook(swell, stretch) {
  const over = swell / Math.max(1e-6, stretch), from = Math.min(SWOLLEN, over > 1 ? Math.max(1, (2 / 3) * over) : (2 / 3) * over), to = Math.min(over, (4 / 3) * from);
  const t = to > 1.03 * from ? Math.min(1, Math.max(0, (swell - from) / (to - from))) : 0, gone = t * t * (3 - 2 * t);
  return { gone, laid: gone / (1 - 0.7 * (1 - gone)) };
}

/**
 * The lines at the waists of a domain's funnels, each { n: [x, y, z], f } (pattern.js): the strands' painter lays them over the bands, and so they are in the atlas. Where the bands come from the field they lie over that, and the
 * shader lays the lines over them, as wide as the atlas has them at first (the atlas of a finer part of a picture that the Surface wears, disc.js, setPart, has none of them). Until Fri 25 Dec 2026 the line of 23f lay under the
 * bands of its Voronoi as such a part came, and over them before that and at the end of Unfold.   -> { n, way, ink } as the shader takes it, of the few that lie nearest to the domain's middle; null: it has none
 */
export function packCuffs({ funnels, colors, ground }, linear) {
  if (!funnels?.length) return null;
  const near = [...funnels].sort((a, b) => Math.abs(a.n[2]) - Math.abs(b.n[2])).slice(0, CUFF_MOST), way = new Float32Array(3 * CUFF_MOST), ink = new Float32Array(3 * CUFF_MOST);
  near.forEach(({ n, f }, i) => { const rgb = safeHexRgb(colors?.[f], parseHexRgb(ground)); way.set(n.slice(0, 3), 3 * i); ink.set(linear ? rgbToLin(rgb) : rgb, 3 * i); });
  return { n: near.length, way, ink };
}

/** The mirrors' ink as the shader takes it: in the atlas's light, and as strong over the ground as the other painter lays it. */
const NO_MIRROR = [0, 0, 0, 0];
export const mirrorOf = (ink, linear, p) => (!ink ? NO_MIRROR : linear ? rgbaOverGroundToLin(ink, p.groundSrgb, p.groundLin) : ink);

/** What the shader is told of them: `law` (half width, widest, least), `ink` (colour, border) in the atlas's light, the thinnest. */
export function packBands(bands, linear) {
  const law = new Float32Array(3 * BAND_MOST), ink = new Float32Array(6 * BAND_MOST), light = (c) => (linear ? rgbToLin(c) : c);
  bands.forEach((b, i) => { law.set([b.rib, b.wmax, b.least], 3 * i); ink.set(light(b.ink), 6 * i); ink.set(light(b.edge), 6 * i + 3); });
  return { n: bands.length, law, ink, least: Math.min(...bands.map((b) => b.rib)) };
}

/** A law as the shader takes it (domain-gl-shaders.js, FLAT_LAW_GLSL). zoom: the widest a line is goes with it, and not under what it is at 1, as in every other picture of these prints. */
export function packLaw(law, { zoom = 1, edge = null } = {}) {
  const fam = new Float32Array(4 * LAW_MOST), line = new Float32Array(4 * LAW_MOST), tone = new Float32Array(12), ink = new Float32Array(9), most = Math.max(1, zoom), edgeRgb = safeHexRgb(edge, [0.07, 0.09, 0.09]);
  law.fams.forEach((f, i) => {
    const look = f.line ? law.lines[f.line] : null;
    fam.set([f.k[0], f.k[1], f.c, f.flips === 'hue' ? 2 : f.flips === 'tone' ? 1 : 0], 4 * i);
    line.set([look ? 2 * look.rib * Math.hypot(f.k[0], f.k[1]) : 0, look ? look.wmax * most : 0, !look ? 0 : f.line === 'cut' ? 2 : 1, f.sheared ? 1 : 0], 4 * i);
  });
  law.tones.forEach((pair, h) => pair.forEach((hex, k) => tone.set(rgbToLin(safeHexRgb(hex, [0.5, 0.5, 0.5])), 3 * (2 * h + k))));
  const inkOf = (look, h) => { const rgb = safeHexRgb(look.inks[Math.min(h, look.inks.length - 1)], [0, 0, 0]); return rgbToLin(look.look === 'edge' ? rimRgb(rgb, edgeRgb) : rgb); };
  if (law.lines.thin) { ink.set(inkOf(law.lines.thin, 0), 0); ink.set(inkOf(law.lines.thin, 1), 3); }
  if (law.lines.cut) ink.set(inkOf(law.lines.cut, 0), 6);
  return { n: law.fams.length, fam, line, tone, ink, shear: law.shear ? [law.shear.off[0], law.shear.off[1], law.shear.step] : [0, 0, 0] };
}

/** Which of the inks a family of lines has (packMarks). */
const INK_OF = { mirror: 0, glide: 1, slide: 2, lit: 7 };
/**
 * The marks as the shader takes them (FLAT_MARKS_GLSL). G: the chart; cssScale: how many CSS px the plane's unit has in the
 * plane chart at zoom 1, by which a line has its share of the cell far out, as in the atlas of the plane; over: they lie
 * over another canvas (a fluid's, the Clocks'), in the inks and the finer pen that marks have there, and keep their size
 * under a zoom, where in the prints drawn here a zoom is a magnifying glass (chain-gl-layers.js, pen). There a line keeps
 * its width until the copies are half as large as in the plane (marks.js, flatLineRoom).
 * steps: what the pose was told less of (ball-near.js, poseAt). The dashes and the arrows along a line do not repeat by the cell: they are told by how much they begin sooner for it, or they would go to and fro on their lines as he drags.
 */
export function packMarks(marks, G, { cssScale, over = false, dark = false, mirrorInk = null, ink = null, groundSrgb, groundLin, steps = [0, 0] }) {
  const most = markMost(G.W, G.H), dash = euclidDashSpec(cssScale, false, most).periodE, arrows = euclidArrowSpec(cssScale, 85).periodE, from = new Float32Array(2 * MARK_FAMS), of = (l, step) => { const t = (l.to[0] * steps[0] + l.to[1] * steps[1]) / step; return (t - Math.round(t)) * step; };
  const fam = new Float32Array(4 * MARK_FAMS), way = new Float32Array(4 * MARK_FAMS), pt = new Float32Array(4 * MARK_POINTS), to = new Float32Array(2 * MARK_POINTS), inks = new Float32Array(4 * MARK_INKS);
  const mag = over ? 1 : Math.max(1, G.zoom || 1), kRef = Math.max(1e-6, markRefScale('E', G, G.scaleE, !over)), pen = mirrorPen(over, most), inkRgb = safeHexRgb(ink, dark ? [0.91, 0.91, 0.93] : [0.133, 0.133, 0.165]);
  marks.lines.forEach((l, i) => { fam.set([l.k[0], l.k[1], l.c, INK_OF[l.kind]], 4 * i); way.set([l.to[0], l.to[1], l.kind === 'glide' ? 1 : 0, l.arrows ? 1 : 0], 4 * i); from.set([of(l, dash), of(l, arrows)], 2 * i); });
  marks.points.forEach((p, i) => { pt.set([p.at[0], p.at[1], p.n, Math.min(p.unit, (most * mag) / kRef)], 4 * i); to.set(p.lit ? p.to.map((x) => 2 * x) : p.to, 2 * i); });
  const all = [parseCssColor(mirrorInk, mirrorInk4(dark, over)), parseCssColor(over ? glideInk(dark, true) : planeGlideInk(dark)), transInk4(dark, over), [...inkRgb, MARK_FILL], parseCssColor(markRimInk(dark)), [...parseCssColor(LIT_INK).slice(0, 3), MARK_FILL], parseCssColor(LIT_RIM), parseCssColor(LIT_MIRROR)];
  all.forEach((c, i) => inks.set(over ? [...rgbToLin(c), c[3]] : rgbaOverGroundToLin(c, groundSrgb, groundLin), 4 * i));
  return { lines: marks.lines.length, points: marks.points.length, fam, way, from, pt, to, inks, pen: [flatLineRoom(pen, cssScale, over), pen * mag, dash, arrows], arrow: (ARROW_MOST * most * mag) / kRef, fade: [MARK_FADE_LO * most, MARK_FADE_HI * most, 0.14 * most] };
}

/**
 * The bands of a hyperbolic picture for the field, or null where the picture is not bands alone on the ground (a print
 * of figures, a fill, a weave, a mark, a funnel's tint unless `tinted`) or has more of them than the field holds:
 * [{ f, rib (half the width, the plane's unit), wmax (the widest, CSS px), least (the least, CSS px), ink, edge (colours,
 * 0 to 1) }] in the features' order. What makes a band is the collar's: one strand or more, of one width, in the chainmail's
 * look. `rings`: the Rings' too, which are no `fine` strands: the painter of rest gives them half a pixel at least, and all
 * their ink. They are asked for in the half-plane alone, where that one draws the rest and this field the motion. Until Thu
 * 24 Dec 2026 they came from the atlas there: 3333's Rings swelled to five times their width at the top as a hand came down.
 */
export function fieldBandsOf(o, tinted = false, rings = false) {
  if (!o || !o.collar || (o.commas && o.commas.polys && o.commas.polys.some((p) => p && p.length)) || (o.weave && o.weave.length) || (!tinted && o.funnels && o.funnels.length)) return null;
  if ((o.cones && o.cones.length && o.drawCones !== false) || (o.mark && o.mark.size)) return null;
  const out = [], edgeRgb = safeHexRgb(o.edge, [0.07, 0.09, 0.09]);
  for (let f = 0; f < o.collar.length; f++) {
    const got = o.collar[f];
    if (!got) continue;
    if (got.outlineOnly) return null;
    const strands = got.strands ? got : [got], rib = strands[0] && (strands[0].rib || o.ribbon || 0.075), wmax = (strands[0] && strands[0].wmax) || 11;
    for (const s of strands) {
      if (!s || s.length < 3 || (s.look || 'mail') !== 'mail' || !(s.fine || rings) || s.level !== undefined || s.color) return null;
      if (Math.abs((s.rib || o.ribbon || 0.075) - rib) > 1e-9 || (s.wmax || 11) !== wmax) return null;
    }
    if (!strands.length || out.length === BAND_MOST) return null;
    const ink = safeHexRgb(o.colors && o.colors[f], [0.5, 0.5, 0.5]);
    out.push({ f, rib, wmax, least: strands[0].fine ? 0 : 0.5, ink, edge: rimRgb(ink, edgeRgb) });
  }
  return out.length ? out : null;
}

/**
 * The thin lines of a picture of figures, for the field that the shader lays them from (domain-gl.js, bakeLines), or null where it has none or not of one
 * width: { rib (half the width, the plane's unit), wmax (the widest, CSS px), under (they lie under the figures) }. The
 * faint outlines of the pieces under the Scrolls, the Commas and the Pinwheels, and the rims of the Pebbles.
 */
export function fieldLinesOf(o) {
  if (!o || !o.collar || (o.weave && o.weave.length)) return null;
  let law = null;
  for (const got of o.collar) for (const s of got ? (got.strands ? got : [got]) : []) {
    if (!s || s.look === 'fill') continue;
    const under = !!got.outlineOnly;
    if (s.look !== 'edge' || s.level !== undefined || !(s.rib > 0) || !(s.wmax > 0) || (law && (law.rib !== s.rib || law.wmax !== s.wmax || law.under !== under))) return null;
    law = { rib: s.rib, wmax: s.wmax, under };
  }
  return law;
}
