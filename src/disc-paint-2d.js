// disc-paint-2d.js — Hyperbolic ('H') and Euclidean ('E') 2D canvas painting layers extracted from disc.js.
//
// Owns:
//   - Per-disc subdivision caches and zero-allocation scratch buffers
//   - Pattern layers: open funnels, frieze tint, commas, plain & Kagome weave bands, tier collars,
//     cone marks & ring badges, funnel cuffs, mirrors/crosscaps/arcs/rungs/glides, crown segments with fade fans
//   - Overlay layers: cut preview, fading feature names/tags, outer rim, and ideal cusp dots
// What the painters of the other charts paint by too is in paint-2d.js, and which copy bears a name in copy-labels.js.

import { I3, apply, footOf, inv, mcross, mdot, mul, unitLn } from './hyp.js';
import { arcOn, traceDiscLine } from './arcs.js';
import { projectInto, scaleMax, projectIdeal, uhpReachSeen, funnelView, bandReachSeen, bandBeyond, bandCurve, bandLineScale, radialBand, radialCurve, radialLineEnd, radialLineSeen, radialStretch, closesIn } from './chart.js';
import { markShape, markTurn, marked, isRingOrder, markBadge, MARK_UNIT, MARK_FILL, MARK_SHAPE_MIN, MARK_BADGE_MIN, MARK_REACH, CHOSEN_FROM, CHOSEN_LEAST, chosenRing, markGlow, markMost, nameAbove, markRefScale, markLocalRadius, largeMarkSize, plainMarkSize, markPen, markArrowOpts, isPort, isBend, mirrorInk, transInk, planeGlideInk, crossInk, arcInk, mirrorPen, dashPen, glowInk, markGlowInk, markInks, plateInk, refusedInk, underCutInk, beyondInk, themeOf, beyondCorners, clipSegmentRect, hypLineScreenRuns, traceArrowHeadsOnPolyline, CUSP_LEAST, CUSP_ARROW, cuspDot, cuspInward, cuspStandsIn, cuspDotIn, cuspArrowIn, cuspArcParams, traceCuspArrow, arrowHeadPath, arrowHeadHalves, arrowHeadsPath, mirrorInk4, transInk4, generatorLineSample, crowdedAt, lineRoom, arcPen, hypBasePx, hypDashSpec, hypArrowSpec, euclidDashSpec, euclidArrowSpec, euclidLineCoord, getHypLineAnchors, hypLinePhase, traceHypDashedLine, traceHypLineArrows, euclidLineArrowPlacements } from './marks.js';
import { deepLine, deepMiddle, deepRadius, deepSight, layDeepSide, stretchBetween } from './hyp-deep-zoom.js';
import { radialR, radialRoom, radialScales } from './radial-chart.js';
import { fadeZ } from './chain-gl-insts.js';
import { rimRing } from './chain-gl-rim.js';
import { tileGround } from './chain-gl-sheets.js';
import { isStripGeom } from './strip-chart.js';
import { holeRadius, isRingGeom } from './ring-chart.js';
import { figureOutline, parseCssColor } from './chain-gl-geom.js';
import { TILES_LONG, eachCuspEnd } from './chain-gl-cusps.js';
import { FINE_PX, finerKept, isNearer, subdivideH2, createSubE2Cache } from './smooth.js';
import { createKagomeCells } from './kagome-geom.js';
import { steppedPath } from './line-steps.js';
import { calmMotion, density } from './browser.js';
import { clamp01, mod, parseHexRgb, wrapTurn } from './gl-math.js';
import { hexOfRgb } from './color-sym.js';
import { TAU, strokeRim, strokeHole, strokeDeepRim, bothBeyond, strokeChosen, chosenLook, GLOW_WIDE, COMMA_ROUND_PX, roundKeep, noteSpan, paintFigures, FADE_LEVELS, fadeStops, EDGE_FLOOR, edgeInk, rimHalf, glowHalf, gapHalf, bandLeftOut, paintOver, paintPile, paintChosenBands, collarPlaces, recordMarkStat, ringStep, strideOf, marksByLook, fillMarks, paintLitApart, outlinesFirst, bucketAsCard, LIT_FINER, bucketInMap, tierMap, tierBody, collarTiers, layTiers, paintCollarTiers, projectPt2D, wayRound, runsBack, sideInPiece, shutAt, NONE, NOBODY } from './paint-2d.js';
import { TAG_NEAR_H, TAG_NEAR_E, TAG_IN, TAG_OUT, drawNames } from './copy-labels.js';
import { isChosenLine, litEntries } from './scene-by-feature.js';
import { shutterOn, rowsBy, cameBy, strokeBy, smearMarks, smearRings, strokeGlows, ringsPath, smearBadges, inkAt, GLOW_LIGHT } from './pane-shutter.js';

/** The curves drawn in an open funnel: how far beyond its cuff each runs. And how far beyond the cuff its name stands. */
const FUNNEL_LEVELS = [0.5, 1, 1.5, 2, 2.5, 3], FUNNEL_NAME_AT = 0.45;
/** So far from its true way, px, a figure's side may lie; and from so large on, px, a comma is led by all of its points, as the card's is, and not by those that a small one needs (paint-2d.js, roundKeep). */
const OFF_PX = 0.25, LARGE_FIGURE_PX = 24;
/** A cusp so far beside the pane, in parts of the picture's largest mark, may still reach into it with the arc about it. */
const CUSP_REACH = 6.4;
/** A strength from 0 to 1 by sixteenths. */
const sixteenth = (k) => Math.round(16 * k) / 16;
/** What is laid at several strengths, by sixteenths of it: of(strength) is what `make` made for that, and each(f) calls f(it, strength) for all there are. */
function inSteps(make) {
  const steps = new Map();
  return { of: (k) => { const at = 16 * sixteenth(k); if (!steps.has(at)) steps.set(at, make()); return steps.get(at); }, each: (f) => steps.forEach((it, at) => { if (at > 0) f(it, at / 16); }) };
}
/** The end of the arms up a cusp: where two strips up it are so many px apart, how much more of their one colour is laid. */
const CUSP_ENDS = [[5, 0.25], [4, 0.34], [3, 0.5], [2.2, 1]];
/**
 * Past 16 times the camera's own middle may lie outside of the picture, by the rim, and a name stands on the copy nearest the picture's: `to` tells a place about that one, `from` tells it back. null where the
 * two are one. (Until Fri 25 Dec 2026 the names went by the camera's: none was left in the picture as the zoom passed 16.)
 */
const aboutMiddle = (G, W, H) => { const from = G && G.deep ? deepMiddle(G.deep, W, H).T : null; return from && { from, to: inv(from) }; };

/**
 * Past 16 times: may what goes `far` from the place (x, y, z) of the plane come into the window? sight: what that shows of the plane (hyp-deep-zoom.js, deepSight), or null, and then nobody knows. By the rim the camera's list goes out to
 * where its own middle lies, a dozen windows away, and of the four hundred tiles of 3333 on the band six come in: all of them laid, a picture took this painter 80 ms. With the rim itself in the window the ball round it has the whole
 * list in it, and what comes in is told on the camera's half-plane, where the circle round the place is a circle too: is it too far to a side, or all of it too high up?
 */
function comesNear(sight, x, y, z, far) {
  if (!sight) return true;
  const { c, r, side, high } = sight, down = z - y;   // (1 / down: how high the place lies there)
  if (side < Infinity) return Math.abs(x) - Math.sinh(far) < side * down && Math.exp(-far) < high * down;
  return c[2] * z - c[0] * x - c[1] * y < Math.cosh(r + far);
}

/** Goes a strand to the picture's rim, whatever becomes of the copies round it? What runs up a cusp or a funnel, or past a crown's neck, does, and no list's end is seen on it (chain-gl-insts.js, bindChartProgram: open). */
const goesToRim = (poly) => !!poly && (!!poly.open || poly.half > 0);
/** A copy that is no mirror image. */
const UPRIGHT = { T: I3 };
/** So many places of a horocycle on either side of the one nearest the middle. */
const HOROCYCLE = 24;
/**
 * What lies up the cusp X from its horocycle `long` on, for the stone there, as the card has it (chain-gl-cusps.js, drawStoneDiscs): laid into `path` the way round of all that a tier fills (paint-2d.js, runsBack). A copy of such a stone is a strip that
 * runs up the cusp with a chord for each of its sides, and the list has so many of them and no more: until Thu 31 Dec 2026 the great stone of 23∞ on the half-plane was cut off by a slanting edge in the first pictures.
 */
function layCuspDisc(path, { G, W, H, cx, cy, isDisc, isUhp, isKlein }, X, long) {
  const N = [X[0] / long, X[1] / long, X[2] / long], { x, y, rad, atInf } = projectIdeal(G, N), z = N[2], ex = N[0] / z, ey = N[1] / z;
  if (!(rad >= 0.5)) return;
  if (isUhp && !G.deep) {
    if (rad < 8000) { if (x + rad > -2 && x - rad < W + 2) { path.moveTo(x + rad, y - rad); path.arc(x, y - rad, rad, TAU, 0, true); } return; }
    // (the cusp is the top of the picture, or its foot lies far out: all that is over the line, or the long low arc)
    const top = -H, over = (px) => { const d = px - x; return atInf ? G.y0 - G.S * z : Math.abs(d) < rad ? G.y0 - (d * d) / (rad + Math.sqrt(rad * rad - d * d)) : top; };
    path.moveTo(W + 40, top); path.lineTo(-40, top);
    for (let i = 0; i <= HOROCYCLE; i++) { const px = -40 + ((W + 80) * i) / HOROCYCLE; path.lineTo(px, Math.max(top, over(px))); }
    path.lineTo(W + 40, top);
    return;
  }
  if (isDisc) { path.moveTo(x - rad * ex + rad, y + rad * ey); path.arc(x - rad * ex, y + rad * ey, rad, TAU, 0, true); return; }
  if (isKlein) { const turn = Math.atan2(-ey, ex); path.moveTo(x, y); path.ellipse(x - rad * ex, y + rad * ey, rad, G.Rpx / Math.sqrt(1 + z * z), turn, TAU, 0, true); return; }
  // (the other charts have no such round one: through its places, from far up on the one side of the cusp to far up on the other)
  const sh = 0.5 * (z - 1 / z), ch = 0.5 * (z + 1 / z), q = [0, 0, 0], at = [0, 0, 0];
  path.moveTo(x, y);
  for (let i = HOROCYCLE; i >= -HOROCYCLE; i--) {
    const t = Math.tan((i / (HOROCYCLE + 0.5)) * (Math.PI / 2)), u = 0.5 * t * t;
    q[0] = sh * ex - t * ey + u * N[0]; q[1] = sh * ey + t * ex + u * N[1]; q[2] = ch + u * z;
    projectInto(G, q, at); path.lineTo(at[0], at[1]);
  }
  shutAt(path, x, y);
}

/** A run of places, laid into a path. */
const layPts = (path, pts) => { for (let i = 0; i < pts.length; i++) { if (i) path.lineTo(pts[i][0], pts[i][1]); else path.moveTo(pts[i][0], pts[i][1]); } };
/** An outline of many in one path, shut (shutAt). */
const layShut = (path, pts) => { layPts(path, pts); if (pts.length) shutAt(path, pts[0][0], pts[0][1]); };
function uhpRotN(G, n) {
  return [G.cosA * n[0] - G.sinA * n[1], G.sinA * n[0] + G.cosA * n[1], n[2]];
}

function uhpLineX(G, nx, a, b, s, v) {
  return G.cx + G.S * ((b - 2 * s * v + a * v * v) / (nx + (nx >= 0 ? 1 : -1) * Math.sqrt(Math.max(0, 1 + 2 * a * s * v - a * a * v * v))));
}

function traceUhpGeodesic(path, G, W, n) {
  const [nx, ny, nz] = uhpRotN(G, n), a = nz - ny, b = nz + ny;
  if (Math.abs(a) < 1e-3) {
    if (Math.abs(nx) < 1e-6) return;
    const vTop = (G.y0 + 8) / G.S, N = 16;
    for (let i = 0; i <= N; i++) {
      const v = (vTop * i) / N, px = uhpLineX(G, nx, a, b, 0, v), py = G.y0 - G.S * v;
      if (i === 0) path.moveTo(px, py); else path.lineTo(px, py);
    }
    return;
  }
  const sx = G.cx + G.S * (nx / a), rPx = G.S / Math.abs(a);
  if (sx + rPx < -10 || sx - rPx > W + 10 || rPx < 0.4) return;
  path.moveTo(sx + rPx, G.y0);
  path.arc(sx, G.y0, rPx, 0, Math.PI, true);
}

// A line of the pattern is round, and is drawn round: laid into its path as the arc of a circle it is (arcs.js,
// which says why: his note of Thu 3 Dec 2026 on lines that broke while the picture moved).
// The circle a line lies on: of the line with the normal (n0, n1, n2), n0^2 + n1^2 - n2^2 = 1. In the disc it is
// the circle about (n0, n1) / n2 with radius 1 / |n2|; in the half-plane the half circle on the rim's line that
// traceUhpGeodesic draws. Null where there is none to speak of (a line of the half-plane that stands upright,
// which is drawn as before).
function circleOf(G, isUhp, cx, cy, Rpx, n0, n1, n2) {
  if (isUhp) {
    const [nx, ny, nz] = uhpRotN(G, [n0, n1, n2]), a = nz - ny;
    return Math.abs(a) < 1e-3 ? null : { x: G.cx + G.S * (nx / a), y: G.y0, r: G.S / Math.abs(a) };
  }
  return { x: cx + (Rpx * n0) / n2, y: cy - (Rpx * n1) / n2, r: Rpx / Math.abs(n2) };
}

/** What of the picture is plane, as a path, for all that is painted to be clipped to: the disc, the ring, the half-plane or the strip, and past 16 times the plane's side of the horizon as the deep camera has it. */
export function layPlane(ctx, { o, G, W, H, cx, cy, Rpx, isUhp, isBand }) {
  ctx.beginPath();
  if (o.kind !== 'H') ctx.rect(0, 0, W, H);
  else if (G && G.deep) { if (G.deep.mode === 2) ctx.rect(0, 0, W, H); else layDeepSide(ctx, G.deep, W, H); }
  else if (isUhp) ctx.rect(0, 0, W, G.y0);
  else if (isBand) { if (G.upright) ctx.rect(G.xLeft, 0, G.xRight - G.xLeft, H); else ctx.rect(0, G.yTop, W, G.y0 - G.yTop); }
  else {
    ctx.arc(cx, cy, Rpx, 0, TAU);
    if (G && isRingGeom(G)) { ctx.moveTo(cx + holeRadius(G), cy); ctx.arc(cx, cy, holeRadius(G), 0, TAU, true); }
  }
}

/** Stroke a line's dashes, and `solid`, the stretches where they would be too fine to tell apart, fainter by the dashes' share of the line (line-steps.js). */
function strokeDashed(ctx, dashes, solid, share, ink) {
  ctx.strokeStyle = ink; dashes.stroke(ctx);
  if (solid) { ctx.globalAlpha = share; solid.stroke(ctx); ctx.globalAlpha = 1; }
}

/**
 * Create a stateful 2D canvas painter for hyperbolic ('H') and Euclidean ('E') patterns.
 * Holds per-disc subdivision caches and reusable hot-path scratch typed arrays.
 */
export function createDiscPaint2D() {
  const subH2Cache = new WeakMap();
  const subH2LodCache = new WeakMap();
  const subE2 = createSubE2Cache();
  const textWidths = new Map();
  const _proj = [0, 0, 0], _projV = [0, 0, 0], _two = [0, 0];
  const kagomeCells = createKagomeCells();
  let X2Buf = new Float64Array(128), Y2Buf = new Float64Array(128), K2Buf = new Float64Array(128);
  const seen = { k: 0, kMax: 0, xlo: 0, xhi: 0, ylo: 0, yhi: 0 };
  const calmNames = calmMotion();

  const rimOf = (poly, half) => (half > 0 ? Object.assign(poly.slice(0, half), { open: true, prev: poly.prev, next: poly.next }) : poly);
  /** px: how many of the screen's pixels a unit has where a copy that a zoom has brought near is drawn largest, or 0. Its curve is cut as fine as that asks (smooth.js, finerKept). */
  const getSubH2 = (poly, half = 0, fast = false, px = 0) => {
    const cache = fast ? subH2LodCache : subH2Cache, back = (pts) => (half > 0 ? { pts: pts.concat(poly.slice(half)), half: pts.length } : { pts, half: 0 });
    let entry = cache.get(poly);
    if (!entry) {
      const subOpts = fast ? { maxSeg: 0.12, sagTarget: 0.004, maxSub: 5 } : undefined, sub = subdivideH2(rimOf(poly, half), subOpts);
      entry = sub.sub ? back(sub.pts) : { pts: poly, half };
      cache.set(poly, entry);
    }
    if (!(px > 0) || fast) return entry;
    entry.off ??= subdivideH2(rimOf(poly, half), { within: 0 }).off;
    return entry.off * px > FINE_PX ? finerKept(entry, px, (within) => back(subdivideH2(rimOf(poly, half), { within }).pts)) : entry;
  };

  const pointLists = new Map();
  /** Which of an outline's n points a copy is laid by, as spanAll works them out: every st-th and the last; of a rim (`half` points of them) and of its way back along the feature's line the same ones of both. */
  const pointsOf = (n, half, st) => {
    const key = (n * 8192 + half) * 16 + st;
    let list = pointLists.get(key);
    if (list) return list;
    list = [];
    for (const [a, b] of half ? [[0, half], [half, n]] : [[0, n]]) { for (let j = a; j < b; j += st) list.push(j); if ((b - a - 1) % st) list.push(b - 1); }
    if (pointLists.size > 400) pointLists.clear();
    pointLists.set(key, list);
    return list;
  };

  const funnelSeen = new Float64Array(3);   // (a funnel's [skip, showLevels, rho]: chart.js, funnelView)
  const tintQuad = new Float64Array(8);
  /**
   * The lines of the open funnels of the feature f that run `far` beyond the waist, as the folding painter is to have them: `px` wide in its picture of the piece (canvas-bands.js, lineAt), and so in this one the thinner the farther out they go, and on Klein's
   * chart twice as wide in the middle. (Until Thu 31 Dec 2026 they came up so many px wide in this one, and were three times as wide a second later at twice the size)
   */
  function strokeFolded(ctx, f, far, px, { G, Rpx, funnels, bands }) {
    // (widths: a path for each width, by quarters of an octave at the waist and by halves for the faint ones beyond it)
    const widths = new Map(), per = far ? 2 : 4, at = [0, 0, 0], q = [0, 0, 0], ch = Math.cosh(far), sh = Math.sinh(far), LEAST = 0.25, cap = ctx.lineCap; let wide = 0;
    for (const { n: normal, f: of } of funnels) {
      if (of !== f || funnelView(G, normal, Rpx, funnelSeen)[0] || (far && !funnelSeen[1])) continue;
      const n = unitLn(normal), foot = footOf(n), way = mcross(n, foot);
      wide ||= bands.lineAt(n, far, px);
      // (from its place nearest the middle out to either side, in stretches of some 24 px, till nothing of it is left to see)
      for (const side of [-1, 1]) for (let t = 0, step = 0, x = 0, y = 0, k = 0, w = 1, was = null; t < 12 && w > LEAST; t += step) {
        const a = Math.cosh(t) * ch, b = side * Math.sinh(t) * ch;
        for (let c = 0; c < 3; c++) q[c] = foot[c] * a + way[c] * b - n[c] * sh;
        projectInto(G, q, at);
        const long = Math.hypot(at[0] - x, at[1] - y), here = 0.5 * (k + at[2]);
        if (step && long > 0.05) {
          // (across it a unit has the px that its area leaves, for along it the stretch is as long as it is)
          const own = (wide * here * here * step * ch) / long, key = Math.round(per * Math.log2((w = own + bands.gone * (px - own))));
          let path = widths.get(key);
          if (!path) widths.set(key, (path = new Path2D()));
          if (path !== was) path.moveTo(x, y);
          path.lineTo(at[0], at[1]); was = path;
        }
        [x, y, k] = at; step = Math.min(0.5, 24 / (k * ch));
      }
    }
    ctx.lineCap = 'butt';                                                         // (where one width ends the next begins: with round ends a faint line had a dot there)
    for (const [key, path] of widths) { ctx.lineWidth = 2 ** (key / per); ctx.stroke(path); }
    ctx.lineCap = cap;
  }
  // ---- the open funnels. Beyond its cuff a funnel holds nothing of the pattern: that half of the plane is tinted in
  // the funnel's colour, with the curves that run at one depth after another beyond the cuff (hypercycles; on the
  // surface they are closed curves, each longer than the last by the cosh of its depth: the funnel flares), fainter
  // the deeper. A funnel's entry is { c, n, f }: its cuff's line with n towards the pattern, f its feature.
  // (kept for the cuffs' own lines and the names, drawn over the print further down)
  function paintFunnels(ctx, p) {
    const { o, G, W, H, cx, cy, Rpx, isUhp, isBand, isKlein, isRadial, dark, isFluid, funnels, selC, usedGL, finer = 1 } = p;
    const funnelArt = new Map(), bare = isFluid || !!G.deep;   // (the tint knows the charts' own formulas alone, and past 16 times it is the card's, as the weaves are: paintPattern)
    if (!funnels) return funnelArt;
    // (a radial view, radial-chart.js: the cuff through its points, and what lies beyond it closed round the rim by
    //  the side away from the pattern, which is where the normal shows)
    const radialBeyond = (path, n) => {
      const pts = radialCurve(G, n);
      if (pts.length < 2) return;
      layPts(path, pts);
      if (isRingGeom(G)) {
        // (the cuff is the waist's circle, and beyond it lies all to the rim, or all to the hole: gone round the other way)
        const out = n[1] < 0, r = out ? Rpx + 2 : Math.max(0, holeRadius(G) - 2);
        path.closePath(); path.moveTo(cx + r, cy); path.arc(cx, cy, r, 0, TAU, out); path.closePath();
        return;
      }
      const a1 = Math.atan2(pts[pts.length - 1][1] - cy, pts[pts.length - 1][0] - cx), a0 = Math.atan2(pts[0][1] - cy, pts[0][0] - cx);
      const toPattern = Math.atan2(-n[1], n[0]);
      path.arc(cx, cy, Rpx + 2, a1, a0, mod(toPattern - a1, TAU) < mod(a0 - a1, TAU));
      path.closePath();
    };
    const to = (path, u, v, first) => { const x = cx + Rpx * u, y = cy - Rpx * v; if (first) path.moveTo(x, y); else path.lineTo(x, y); };
    const curveDisc = (path, n, s) => {
      const h = Math.hypot(n[0], n[1]), phi = Math.atan2(n[1], n[0]), al = Math.acos(Math.max(-1, Math.min(1, n[2] / h)));
      const e1 = [Math.cos(phi + al), Math.sin(phi + al)], e2 = [Math.cos(phi - al), Math.sin(phi - al)], q = n[2] + s;
      if (Math.abs(q) < 1e-7 * h) { to(path, e1[0], e1[1], true); to(path, e2[0], e2[1], false); return [phi, al]; }
      const C0 = n[0] / q, C1 = n[1] / q, Rc = Math.sqrt(1 + s * s) / Math.abs(q);
      // (the middle of the arc: on the line through the disc's middle and the circle's, on the side towards the disc's)
      const t1 = Math.atan2(e1[1] - C1, e1[0] - C0), t2 = Math.atan2(e2[1] - C1, e2[0] - C0), tm = q > 0 ? phi + Math.PI : phi;
      const a = wrapTurn(tm - t1), b = wrapTurn(t2 - tm), m = Math.max(6, Math.min(140, Math.ceil((Rpx * Rc * (Math.abs(a) + Math.abs(b))) / 7)));
      for (let i = 0; i <= m; i++) { const t = t1 + ((a + b) * i) / m; to(path, C0 + Rc * Math.cos(t), C1 + Rc * Math.sin(t), i === 0); }
      return [phi, al];
    };
    const curveKlein = (path, n, s) => {
      const h = Math.hypot(n[0], n[1]), phi = Math.atan2(n[1], n[0]), al = Math.acos(Math.max(-1, Math.min(1, n[2] / h)));
      const e1 = [Math.cos(phi + al), Math.sin(phi + al)], e2 = [Math.cos(phi - al), Math.sin(phi - al)];
      if (!(s > 0)) { to(path, e1[0], e1[1], true); to(path, e2[0], e2[1], false); return [phi, al]; }
      const ch = Math.sqrt(1 + s * s), p0 = [(n[2] * n[0]) / h, (n[2] * n[1]) / h, h], v = [n[1] / h, -n[0] / h, 0];
      const m = Math.max(8, Math.min(48, Math.ceil((2 * Rpx / h) / 10)));
      for (let i = 0; i <= m; i++) {
        const u = (-0.5 + i / m) * Math.PI, cu = Math.cos(u), su = Math.sin(u);
        const wx = p0[0] * ch + v[0] * ch * su - n[0] * s * cu, wy = p0[1] * ch + v[1] * ch * su - n[1] * s * cu, wz = p0[2] * ch - n[2] * s * cu;
        to(path, wx / wz, wy / wz, i === 0);
      }
      return [phi, al];
    };
    const addUhpFunnel = (g, n, showLevels) => {
      const [nx, ny, nz] = uhpRotN(G, n), a = nz - ny, b = nz + ny;
      const vTop = (G.y0 + 8) / G.S;
      const traceUhpCurve = (path, s) => {
        if (Math.abs(a) < 1e-3) {
          if (Math.abs(nx) < 1e-6) return;
          for (let i = 0; i <= 16; i++) {
            const v = (vTop * i) / 16, px = uhpLineX(G, nx, a, b, s, v), py = G.y0 - G.S * v;
            if (i === 0) path.moveTo(px, py); else path.lineTo(px, py);
          }
          return;
        }
        const sx = G.cx + G.S * (nx / a), sy = G.y0 - G.S * (s / a), rPx = (G.S * Math.sqrt(1 + s * s)) / Math.abs(a);
        if (sx + rPx < -10 || sx - rPx > W + 10) return;
        if (s <= 0) {
          path.moveTo(sx + rPx, G.y0);
          path.arc(sx, G.y0, rPx, 0, Math.PI, true);
        } else {
          const al = Math.atan(s);
          path.moveTo(sx + rPx * Math.cos(al), G.y0);
          if (a < 0) path.arc(sx, sy, rPx, -al, -(Math.PI - al), true);
          else path.arc(sx, sy, rPx, al, -(Math.PI + al), true);
        }
      };
      if (Math.abs(a) < 1e-3) {
        if (Math.abs(nx) >= 1e-6) {
          const edgeX = nx > 0 ? 0 : W;
          g.area.moveTo(edgeX, G.y0);
          for (let i = 0; i <= 16; i++) {
            const v = (vTop * i) / 16;
            g.area.lineTo(uhpLineX(G, nx, a, b, 0, v), G.y0 - G.S * v);
          }
          g.area.lineTo(edgeX, 0);
          g.area.closePath();
        }
      } else {
        const sx = G.cx + G.S * (nx / a), rPx = G.S / Math.abs(a);
        if (!(a < 0)) { g.area.moveTo(0, 0); g.area.lineTo(W, 0); g.area.lineTo(W, G.y0); g.area.lineTo(0, G.y0); g.area.closePath(); }
        if (sx + rPx >= -10 && sx - rPx <= W + 10) {
          g.area.moveTo(sx + rPx, G.y0);
          g.area.arc(sx, G.y0, rPx, 0, Math.PI, true);
          g.area.closePath();
        }
      }
      traceUhpCurve(g.cuff, 0);
      if (showLevels) for (let j = 0; j < FUNNEL_LEVELS.length; j++) { traceUhpCurve(g.levels[j], Math.sinh(FUNNEL_LEVELS[j])); g.has[j] = true; }
    };
    const curve = isKlein ? curveKlein : curveDisc;
    const layCuff = (path, n) => {
      if (G.deep) layPts(path, deepLine(G.deep, W, H, unitLn(n), p.sight));
      else if (isUhp) traceUhpGeodesic(path, G, W, n);
      else if (isBand) layPts(path, bandCurve(G, n));
      else if (isRadial) layPts(path, radialCurve(G, n));
      else curve(path, n, 0);
    };
    const layLevel = (path, n, depth) => {
      if (isBand) layPts(path, bandCurve(G, n, -depth));
      else if (isRadial) layPts(path, radialCurve(G, n, -depth));
      else curve(path, n, Math.sinh(depth));
    };
    const about = aboutMiddle(G, W, H);
    for (const l of funnels) {
      const n = l.n;
      funnelView(G, n, Rpx, funnelSeen);
      if (funnelSeen[0]) continue;
      const rho = funnelSeen[2], showLevels = funnelSeen[1] === 1;
      let g = funnelArt.get(l.f);
      if (!g) funnelArt.set(l.f, (g = usedGL ? { best: null, cuff: null } : { area: new Path2D(), cuff: new Path2D(), levels: FUNNEL_LEVELS.map(() => new Path2D()), has: FUNNEL_LEVELS.map(() => false), best: null }));
      if (!usedGL) {
        if (isUhp && !bare) addUhpFunnel(g, n, showLevels);
        else {
          if (!bare) {
            if (isBand) { layPts(g.area, bandBeyond(G, n)); g.area.closePath(); }
            else if (isRadial) radialBeyond(g.area, n);
            else {
              const [phi, al] = curve(g.area, n, 0);
              g.area.arc(cx, cy, Rpx + 2, -(phi - al), -(phi + al) + TAU, false);
              g.area.closePath();
            }
            if (showLevels) for (let j = 0; j < FUNNEL_LEVELS.length; j++) { if (!p.bands) layLevel(g.levels[j], n, FUNNEL_LEVELS[j]); g.has[j] = true; }
          }
          layCuff(g.cuff, n);
        }
      } else if (p.isDomainGL && selC.has(l.f)) {
        if (!g.cuff) g.cuff = new Path2D();
        layCuff(g.cuff, n);
      }
      // (the funnel's name stands in its largest copy: the one the middle is in, or whose cuff passes nearest)
      // (of two equally near, as on a symmetric shape: the upper one, then the one further left, whatever order the list comes in. And of two whose waist goes through the middle itself, as on 22f as it opens, the one that lies above it, or on
      // its left: told by the last digit of a foot it was now the one, now the other, and a name stays with its copy. So the small pane beside the scissors lost its f half a second after the press: until Thu 31 Dec 2026)
      const near = about ? apply(about.to, n) : n, p0 = footOf(near), was = g.best, isAsNear = (a, b, by) => Math.abs(a - b) <= by;
      if (!was || (!isAsNear(near[2], was.near[2], 1e-7 * (1 + Math.abs(near[2]))) ? near[2] > was.near[2] : !isAsNear(p0[1], was.p0[1], 1e-6 * (1 + p0[2])) ? p0[1] > was.p0[1] : !isAsNear(p0[0], was.p0[0], 1e-6 * (1 + p0[2])) ? p0[0] < was.p0[0] : !isAsNear(near[1], was.near[1], 1e-6) ? near[1] < was.near[1] : near[0] > was.near[0] + 1e-6)) g.best = { n, near, p0, foot: about ? apply(about.from, p0) : p0, rho, openInf: isUhp && (n[2] - (G.deep ? n[1] : G.sinA * n[0] + G.cosA * n[1]) >= 0) };
    }
    if (!usedGL && !bare) for (const [f, g] of funnelArt) {
      const on = selC.has(f);
      ctx.fillStyle = o.colors[f];
      ctx.globalAlpha = (dark ? 0.16 : 0.1) * (on ? 2 : 1); ctx.fill(g.area);
      ctx.strokeStyle = o.colors[f]; ctx.lineWidth = finer;
      for (let j = 0; j < g.levels.length; j++) { if (!g.has[j]) continue; ctx.globalAlpha = (dark ? 0.5 : 0.42) * Math.pow(0.74, j); if (p.bands) strokeFolded(ctx, f, FUNNEL_LEVELS[j], finer, p); else ctx.stroke(g.levels[j]); }
      ctx.globalAlpha = 1;
    }
    return funnelArt;
  }

  // ---- Euclidean frieze open-band tint outside |y| > L/2 (when the lines shown carry l.open: the tint goes with the
  // dashed edge it lies beyond, as in the other renderer, which is given the same list: with the marks off neither is
  // drawn, whichever of the two draws the frame)
  function paintFriezeTint(ctx, p) {
    const { o, W, H, cx, cy, scaleE, dark, isFluid, over, usedGL, linesShown } = p;
    if (usedGL || o.kind !== 'E' || over || isFluid || !linesShown || !linesShown.length) return;
    let hasOpenTint = false;
    const big = Math.hypot(W, H) / scaleE + 4;
    for (const l of linesShown) {
      if (!l.open || !l.p || !l.t) continue;
      if (!hasOpenTint) {
        ctx.fillStyle = beyondInk(dark);
        hasOpenTint = true;
      }
      const q = beyondCorners(tintQuad, l, big, cx, cy, scaleE);
      ctx.beginPath(); ctx.moveTo(q[0], q[1]); ctx.lineTo(q[2], q[3]); ctx.lineTo(q[4], q[5]); ctx.lineTo(q[6], q[7]); ctx.closePath();
      ctx.fill();
    }
  }

  // ---- the plain print: a pinwheel of commas round every copy of every cone point (o.commas), one fill per cone point
  // (a print of motifs.js gives each feature's figures a dark edge besides, o.commas.under: the same figures a little
  // larger, in the feature's colour darkened, painted first and under them all)
  function paintCommas(ctx, p) {
    const { o, G, W, H, cx, cy, scaleE, isUhp, isBand, isKlein, isRadial, isFluid, over, usedGL, glCommas, sc, n, byF, selC, commaStats, sight = null } = p;
    if (!o.commas || isFluid || (usedGL && glCommas)) return;
    const isHypC = o.kind === 'H';
    for (let f = n - 1; f >= 0; f--) {
      const fillPolys = o.commas.polys[f], C = o.commas.frames[f], size = o.commas.size[f];
      if (!fillPolys || !C) continue;
      const underPolys = !over && o.commas.under && o.commas.under[f] && o.commas.under[f].length ? o.commas.under[f] : null;
      for (let layer = underPolys ? 0 : 1; layer < 2; layer++) {
        const polys = layer ? fillPolys : underPolys, path = new Path2D();
        const list = (o.commas.usesRims && o.commas.usesRims[f] && sc.rims) ? sc.rims.filter((r) => r.f === f) : byF[f];
        if (!list.length) break;
        const C0 = C[0], C1 = C[1], C2 = C[2], C3 = C[3], C4 = C[4], C5 = C[5], C6 = C[6], C7 = C[7], C8 = C[8];
        const pre = new Array(polys.length);
        let euMaxR = 0, hypZ = 1;
        for (let pi = 0; pi < polys.length; pi++) {
          const poly = polys[pi], mAll = poly.length;
          const allPts = new Float64Array(mAll * 3);
          for (let j = 0; j < mAll; j++) {
            const q = poly[j], q0 = q[0], q1 = q[1], q2 = q[2];
            const rx = C0 * q0 + C1 * q1 + C2 * q2, ry = C3 * q0 + C4 * q1 + C5 * q2, rz = C6 * q0 + C7 * q1 + C8 * q2;
            allPts[3 * j] = rx; allPts[3 * j + 1] = ry; allPts[3 * j + 2] = rz;
            if (!isHypC) { const rr = Math.hypot(rx, ry); if (rr > euMaxR) euMaxR = rr; } else if (rz > hypZ) hypZ = rz;
          }
          const keep = roundKeep(poly, isHypC), mKeep = keep.length;
          const keepPts = new Float64Array(mKeep * 3);
          for (let j = 0; j < mKeep; j++) {
            const idx3 = 3 * keep[j];
            keepPts[3 * j] = allPts[idx3]; keepPts[3 * j + 1] = allPts[idx3 + 1]; keepPts[3 * j + 2] = allPts[idx3 + 2];
          }
          pre[pi] = { allPts, mAll, keepPts, mKeep, curve: null };
        }
        const euPad = isHypC ? 0 : scaleE * euMaxR + 12, hypR = Math.acosh(hypZ);   // (how far the figures go from their place)
        for (const c of list) {
          let k;
          if (isHypC) {
            if (!comesNear(sight, c.p[0], c.p[1], c.p[2], hypR)) continue;
            projectInto(G, c.p, _proj);
            const cx0 = _proj[0];
            k = _proj[2];
            if (isUhp ? !uhpReachSeen(G, cx0, k, hypR, 4) : isBand && !bandReachSeen(G, cx0, _proj[1], k, hypR, 4)) continue;
          } else {
            k = scaleE;
            const tx0 = cx + k * c.T[2], ty0 = cy - k * c.T[5];
            if (tx0 + euPad < 0 || tx0 - euPad > W || ty0 + euPad < 0 || ty0 - euPad > H) continue;
          }
          if (k * size < 1.4 || (over && !selC.has(f))) continue; // a speck: its dot will do (over the pane: only the chosen ones, as outlines)
          const T = c.T, isRound = k * size >= COMMA_ROUND_PX, step = isRound ? 1 : (k * size < 2.2 ? 2 : 1);
          if (layer) { if (isRound) commaStats.round += polys.length; else commaStats.plain += polys.length; }
          let own = T;
          for (let pi = 0; pi < pre.length; pi++) {
            // (a large copy goes by the card's own outline: all of a comma's points lead its curve. And a chart draws a straight side as a curve, as each of a Pinwheel's planks: there it is laid in pieces, as fine as it is large here. Until Thu 31 Dec 2026
            // those were straight from corner to corner, and bent as the card's came)
            const pr = pre[pi], curve = isRound && !over ? (pr.curve ||= figureOutline(polys[pi], isHypC)) : null, isBent = !!curve && curve.bends * k > OFF_PX, round = isRound && !isBent, isLed = round && !(curve && curve.ladder && k * size > LARGE_FIGURE_PX);
            let pts = isLed ? pr.keepPts : pr.allPts, m = isLed ? pr.mKeep : pr.mAll;
            if (isBent) { pts = curve.at(2 ** Math.max(1, Math.min(6, Math.ceil(0.5 * Math.log2((curve.off * k) / OFF_PX))))); m = pts.length / 3; if (own === T) own = mul(T, C); }
            const U = isBent ? own : T, T0 = U[0], T1 = U[1], T2 = U[2], T3 = U[3], T4 = U[4], T5 = U[5], T6 = U[6], T7 = U[7], T8 = U[8];
            let x0 = 0, y0 = 0, mx0 = 0, my0 = 0, lx = 0, ly = 0;
            let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
            for (let j = 0; j < m; j += step) {
              const j3 = 3 * j, q0 = pts[j3], q1 = pts[j3 + 1], q2 = pts[j3 + 2];
              const x = T0 * q0 + T1 * q1 + T2 * q2, y = T3 * q0 + T4 * q1 + T5 * q2, z = T6 * q0 + T7 * q1 + T8 * q2;
              let px, py;
              if (!isHypC) {
                px = cx + scaleE * x; py = cy - scaleE * y;
              } else if (isUhp) {
                const rx = G.cosA * x - G.sinA * y, ry = G.sinA * x + G.cosA * y, pk = G.S / Math.max(1e-9, z - ry);
                px = G.cx + pk * rx; py = G.y0 - pk;
              } else if (isBand) {
                const along = G.S * Math.asinh(x / Math.sqrt(1 + y * y)), up = G.S * Math.atan(y);
                if (G.upright) { px = G.cx - up; py = G.cy - along; } else { px = G.cx + along; py = G.cy - up; }
              } else if (isKlein) {
                const invZ = 1 / Math.max(1, z);
                px = G.cx + G.Rpx * x * invZ; py = G.cy - G.Rpx * y * invZ;
              } else if (isRadial) {
                _projV[0] = x; _projV[1] = y; _projV[2] = z;
                projectInto(G, _projV, _proj);
                px = _proj[0]; py = _proj[1];
              } else {
                const pk = G.Rpx / (1 + z);
                px = G.cx + pk * x; py = G.cy - pk * y;
              }
              if (layer && Number.isFinite(px) && Number.isFinite(py)) {
                if (px < minX) minX = px;
                if (px > maxX) maxX = px;
                if (py < minY) minY = py;
                if (py > maxY) maxY = py;
              }
              if (round) {
                // (from the middle of the side before this point to the middle of the side after it, bent towards the point)
                if (j === 0) { x0 = px; y0 = py; }
                else if (j === 1) { mx0 = (lx + px) / 2; my0 = (ly + py) / 2; path.moveTo(mx0, my0); }
                else path.quadraticCurveTo(lx, ly, (lx + px) / 2, (ly + py) / 2);
                lx = px; ly = py;
              } else if (j === 0) path.moveTo(x0 = px, y0 = py); else path.lineTo(px, py);
            }
            if (layer && maxX > 0 && minX < W && maxY > 0 && minY < H) noteSpan(commaStats, minX, maxX, minY, maxY, Math.max(1, Math.min(W, H)));
            if (round) { path.quadraticCurveTo(lx, ly, (lx + x0) / 2, (ly + y0) / 2); path.quadraticCurveTo(x0, y0, mx0, my0); } else shutAt(path, x0, y0);
          }
        }
        paintFigures(ctx, path, o.colors[f], !layer, selC.has(f), p);
      }
    }
  }

  /** The corners of the plane's band along l, `half` wide to each side: from l.a to l.b, where it has ends (a strip's), or from beyond one edge of the picture to beyond the other. */
  const planeBand = (l, half, { W, H, cx, cy, scaleE }) => {
    const { p, t, a, b } = l, big = Math.hypot(W, H) / scaleE, dl = a && b ? Math.hypot(b[0] - a[0], b[1] - a[1]) || 1 : 0, [ux, uy] = dl ? [(b[0] - a[0]) / dl, (b[1] - a[1]) / dl] : t;
    const [q, r] = dl ? [a, b] : [[p[0] - ux * big, p[1] - uy * big], [p[0] + ux * big, p[1] + uy * big]], P = (c, by) => [cx + scaleE * (c[0] - uy * by), cy - scaleE * (c[1] + ux * by)];
    return [P(q, half), P(r, half), P(r, -half), P(q, -half)];
  };

  // ---- the weave: bands along lines (o.weave: groups, the lowest first, each { color, lines: [{ n | p, t, half }] }).
  // A group's bands are one fill, with the dark of their edges under all of them: where two of a group cross
  // nothing says which is above. A later group lies over the earlier ones, edges and all.
  function paintWeave(ctx, p) {
    const { o, G, W, cx, cy, Rpx, scaleE, isUhp, isBand, isKlein, isRadial, dark, edge, isFluid, over, usedGL, glWeave } = p;
    if (!o.weave || !o.weave.length || over || isFluid || (usedGL && glWeave)) return;
    const hyp = o.kind === 'H';

    const traceKleinBand = (path, n, half) => {
      const ch = Math.cosh(half), sh = Math.sinh(half), h = Math.hypot(n[0], n[1]);
      const p0 = [(n[2] * n[0]) / h, (n[2] * n[1]) / h, h], v = [n[1] / h, -n[0] / h, 0];
      const N = Math.max(8, Math.min(48, Math.ceil((2 * Rpx / h) / 10)));
      let x0 = 0, y0 = 0;
      for (let s = -1; s <= 1; s += 2) for (let i = 0; i <= N; i++) {
        const u = (s < 0 ? -0.5 + i / N : 0.5 - i / N) * Math.PI, cu = Math.cos(u), su = Math.sin(u);
        const wx = p0[0] * ch + v[0] * ch * su - s * n[0] * sh * cu, wy = p0[1] * ch + v[1] * ch * su - s * n[1] * sh * cu, wz = p0[2] * ch - s * n[2] * sh * cu;
        const px = cx + (Rpx * wx) / wz, py = cy - (Rpx * wy) / wz;
        if (s < 0 && i === 0) path.moveTo(x0 = px, y0 = py); else path.lineTo(px, py);
      }
      shutAt(path, x0, y0);
    };
    const band = (l, half) => {
      const path = new Path2D();
      if (hyp) {
        if (isKlein) { traceKleinBand(path, l.n, half); return path; }
        const n = l.n, ch = Math.cosh(half), sh = Math.sinh(half);
        // the two curves at the distance `half` from the line with normal n: p(t) cosh(half) +- n sinh(half)
        const p0 = footOf(n), v = mcross(n, p0), zmax = 2 / Math.max(1e-3, 3 / Rpx), tmax = Math.acosh(Math.max(1.0001, zmax / p0[2]));
        if (!(tmax > 0)) return null;
        const N = Math.max(8, Math.min(60, Math.round(tmax * 14)));
        let firstPt = true;
        for (let s = -1; s <= 1; s += 2) for (let i = 0; i <= N; i++) {
          const t = (s < 0 ? -1 + (2 * i) / N : 1 - (2 * i) / N) * tmax, a = Math.cosh(t), b = Math.sinh(t);
          _projV[0] = (p0[0] * a + v[0] * b) * ch - s * n[0] * sh;
          _projV[1] = (p0[1] * a + v[1] * b) * ch - s * n[1] * sh;
          _projV[2] = (p0[2] * a + v[2] * b) * ch - s * n[2] * sh;
          projectInto(G, _projV, _proj);
          if (firstPt) { path.moveTo(_proj[0], _proj[1]); firstPt = false; } else path.lineTo(_proj[0], _proj[1]);
        }
      } else layPts(path, planeBand(l, half, p));
      path.closePath();
      return path;
    };

    // (a band in the disc or the half-plane: the lune between its two curves, laid as two circular arcs)
    const arcIn = (x, y, r, sx, sy, ex, ey, inside) => {
      const s0 = Math.atan2(sy - y, sx - x), e0 = Math.atan2(ey - y, ex - x);
      let d = e0 - s0;
      if (d < 0) d += TAU;
      const m = s0 + d / 2, mx = x + r * Math.cos(m), my = y + r * Math.sin(m), cw = inside(mx, my);
      return { s0, e0, ccw: !cw, mx: cw ? mx : 2 * x - mx, my: cw ? my : 2 * y - my };
    };
    const lune = (path, x1, y1, r1, x2, y2, r2, ax, ay, bx, by, inside) => {
      const p1 = arcIn(x1, y1, r1, ax, ay, bx, by, inside), q1 = arcIn(x2, y2, r2, bx, by, ax, ay, inside);
      const ar = ax * p1.my - p1.mx * ay + p1.mx * by - bx * p1.my + bx * q1.my - q1.mx * by + q1.mx * ay - ax * q1.my;
      if (ar >= 0) {
        path.moveTo(ax, ay); path.arc(x1, y1, r1, p1.s0, p1.e0, p1.ccw); path.arc(x2, y2, r2, q1.s0, q1.e0, q1.ccw);
      } else {
        const p2 = arcIn(x2, y2, r2, ax, ay, bx, by, inside), q2 = arcIn(x1, y1, r1, bx, by, ax, ay, inside);
        path.moveTo(ax, ay); path.arc(x2, y2, r2, p2.s0, p2.e0, p2.ccw); path.arc(x1, y1, r1, q2.s0, q2.e0, q2.ccw);
      }
    };
    const inDisc = (x, y) => (x - cx) * (x - cx) + (y - cy) * (y - cy) < Rpx * Rpx, inUhp = (x, y) => y < G.y0;
    const layHypLune = (path, l, half) => {
      if (isUhp) {
        const [nx, ny, nz] = uhpRotN(G, l.n), a = nz - ny, s = Math.sinh(half), ch = Math.cosh(half);
        const absA = Math.abs(a), rPx = absA > 1e-7 ? (G.S * ch) / absA : Infinity;
        if (rPx <= 8000) {
          const sx = G.cx + G.S * (nx / a);
          if (sx + rPx < -10 || sx - rPx > W + 10) return true;
          const sy1 = G.y0 - G.S * (s / absA), sy2 = G.y0 + G.S * (s / absA);
          const dy = sy1 - G.y0, dx = Math.sqrt(Math.max(0, rPx * rPx - dy * dy));
          lune(path, sx, sy1, rPx, sx, sy2, rPx, sx - dx, G.y0, sx + dx, G.y0, inUhp);
          return true;
        }
        return false;
      }
      let n = l.n;
      if (n[2] < 0) n = [-n[0], -n[1], -n[2]];
      const s = Math.sinh(half), ch = Math.cosh(half);
      if (n[2] - s < 0.03) return false;
      const u = 1 / (n[2] + s), w = 1 / (n[2] - s);
      const x1 = cx + Rpx * n[0] * u, y1 = cy - Rpx * n[1] * u, r1 = Rpx * ch * u, x2 = cx + Rpx * n[0] * w, y2 = cy - Rpx * n[1] * w, r2 = Rpx * ch * w;
      const mm = Math.hypot(n[0], n[1]), e0 = n[0] / mm, e1 = n[1] / mm, k0 = n[2] / mm, k1 = 1 / mm;
      const ax = k0 * e0 - k1 * e1, ay = k0 * e1 + k1 * e0, bx = k0 * e0 + k1 * e1, by = k0 * e1 - k1 * e0;
      lune(path, x1, y1, r1, x2, y2, r2, cx + Rpx * ax, cy - Rpx * ay, cx + Rpx * bx, cy - Rpx * by, inDisc);
      return true;
    };
    const lay = (path, slow, l, half) => {
      if (!hyp) { slow.push(band(l, half)); return; }
      if (isKlein) { traceKleinBand(path, l.n, half); return; }
      if (isRadial) { const pts = radialBand(G, unitLn(l.n), half); if (pts) layShut(path, pts); return; }
      if (!isBand && layHypLune(path, l, half)) return;
      if (isUhp) {
        // (by its left side first, whichever way its normal shows, for so all bands of an ink run round the same way: paint-2d.js, runsBack. Until Thu 31 Dec 2026 the ground showed wherever a band that stands upright was crossed by another)
        const [nx, ny, nz] = uhpRotN(G, l.n), a = nz - ny, b = nz + ny, s = nx < 0 ? -Math.sinh(half) : Math.sinh(half);
        const vTop = (G.y0 + 8) / G.S, N = 14;
        let x0 = 0, y0 = 0;
        for (let i = 0; i <= N; i++) {
          const v = (vTop * i) / N, px = uhpLineX(G, nx, a, b, s, v), py = G.y0 - G.S * v;
          if (i === 0) path.moveTo(x0 = px, y0 = py); else path.lineTo(px, py);
        }
        for (let i = N; i >= 0; i--) {
          const v = (vTop * i) / N, px = uhpLineX(G, nx, a, b, -s, v), py = G.y0 - G.S * v;
          path.lineTo(px, py);
        }
        shutAt(path, x0, y0);
        return;
      }
      if (isBand) {
        if (bandLineScale(G, l.n, 60)) layShut(path, bandCurve(G, l.n, half).concat(bandCurve(G, l.n, -half).reverse()));
        return;
      }
      const q = band(l, half); if (q) slow.push(q);
    };
    const tooThin = (l) => hyp && bandLeftOut(G, W, Rpx, l.n, l.half);

    if (o.woven) {
      paintKagomeWeave(ctx, p, tooThin, layHypLune);
      return;
    }

    const pxE = hyp ? Infinity : scaleE;
    for (const g of o.weave) {
      const rim = new Path2D(), body = new Path2D(), rimSlow = [], bodySlow = [], glow = g.on ? new Path2D() : null, glowSlow = [];
      for (const l of g.lines) {
        if (!(l.half > 0) || tooThin(l)) continue;
        if (glow) lay(glow, glowSlow, l, glowHalf(l.half, pxE));
        lay(rim, rimSlow, l, rimHalf(l.half, pxE)); lay(body, bodySlow, l, l.half);
      }
      if (glow) { ctx.fillStyle = glowInk(dark); ctx.fill(glow); for (const q of glowSlow) ctx.fill(q); }
      ctx.fillStyle = edgeInk(g.color, edge); ctx.fill(rim); for (const q of rimSlow) ctx.fill(q);
      ctx.fillStyle = g.color; ctx.fill(body); for (const q of bodySlow) ctx.fill(q);
    }
  }

  // ---- the Kagome weave (weaving.js kagomeOf): over and under by colour. The groups, bottom first, are painted
  // as a pile: each colour's ground-coloured halo first (it leaves a gap round the band in whatever lies below),
  // then its dark edges, then its bands. Where a colour lies over one painted after it (g.over) it is painted again
  // round each crossing, in cells (below). Nothing is clipped: on an Intel Mac Chrome's clips by the bands' paths
  // took longer on the GPU than all the rest of a frame (3333 fell from 60 frames a second to 30, 234567 to 10),
  // a clip's soft edge left a hairline across every band painted again within it, and another a faint outline in
  // every gap. (Under the weave lie only the ground and a funnel's tint. A funnel's cuff is itself a line of the
  // weave, and no band crosses it: its band has no halo, which would only cut a pale strip into the tint beyond.)
  // For the paths of a group to fill as one, every band and cell in them runs round the same way: what is
  // laid point by point is turned so (poly), and so are the lunes of the disc and the half-plane (lune).
  function paintKagomeWeave(ctx, p, tooThin, layHypLune) {
    const { o, G, W, H, cx, cy, Rpx, scaleE, isUhp, isBand, isKlein, isRadial, dark, ground, edge, funnels } = p;
    const hyp = o.kind === 'H', pxE = hyp ? Infinity : scaleE;
    const poly = (path, pts) => {
      let a = 0;
      for (let i = 0, n = pts.length; i < n; i++) { const pt = pts[i], q = pts[(i + 1) % n]; a += pt[0] * q[1] - q[0] * pt[1]; }
      const fwd = a >= 0, n = pts.length;
      for (let i = 0; i < n; i++) { const pt = pts[fwd ? i : n - 1 - i]; if (i) path.lineTo(pt[0], pt[1]); else path.moveTo(pt[0], pt[1]); }
      if (n) shutAt(path, ...pts[fwd ? 0 : n - 1]);
    };
    // (a band point by point: the two curves at the distance `half` from the line, out to the edge of the picture)
    const ptsOf = (l, half) => {
      if (!hyp) return planeBand(l, half, p);
      const pts = [], n = l.n, ch = Math.cosh(half), sh = Math.sinh(half);
      if (isBand) return bandCurve(G, n, half).concat(bandCurve(G, n, -half).reverse());
      if (isRadial) return radialBand(G, unitLn(n), half) || pts;
      if (isKlein || isUhp) {
        const h = Math.hypot(n[0], n[1]), p0 = [(n[2] * n[0]) / h, (n[2] * n[1]) / h, h], v = [n[1] / h, -n[0] / h, 0];
        const N = Math.max(10, Math.min(64, Math.ceil((2 * Rpx / h) / 10)));
        for (let s = -1; s <= 1; s += 2) for (let i = 0; i <= N; i++) {
          // (the ideal ends of the curve, approached along it: u from -pi/2 to pi/2 runs the whole curve)
          const u = (s < 0 ? -0.5 + i / N : 0.5 - i / N) * Math.PI * 0.999, cu = Math.cos(u), su = Math.sin(u);
          const wx = p0[0] * ch + v[0] * ch * su - s * n[0] * sh * cu, wy = p0[1] * ch + v[1] * ch * su - s * n[1] * sh * cu, wz = p0[2] * ch - s * n[2] * sh * cu;
          if (isKlein) pts.push([cx + (Rpx * wx) / wz, cy - (Rpx * wy) / wz]);
          else {
            _projV[0] = wx / cu; _projV[1] = wy / cu; _projV[2] = wz / cu;
            projectInto(G, _projV, _proj);
            if (Number.isFinite(_proj[0] + _proj[1])) pts.push([Math.max(-4 * W, Math.min(5 * W, _proj[0])), Math.min(G.y0 + 2, Math.max(-4 * H, _proj[1]))]);
          }
        }
        return pts;
      }
      let nn = n;
      if (nn[2] < 0) nn = [-nn[0], -nn[1], -nn[2]];
      const p0 = footOf(nn), v = mcross(nn, p0), zmax = 2 / Math.max(1e-3, 3 / Rpx), tmax = Math.acosh(Math.max(1.0001, zmax / p0[2]));
      if (!(tmax > 0)) return pts;
      const N = Math.max(8, Math.min(60, Math.round(tmax * 14)));
      for (let s = -1; s <= 1; s += 2) for (let i = 0; i <= N; i++) {
        const t = (s < 0 ? -1 + (2 * i) / N : 1 - (2 * i) / N) * tmax, a = Math.cosh(t), b = Math.sinh(t);
        _projV[0] = (p0[0] * a + v[0] * b) * ch - s * nn[0] * sh;
        _projV[1] = (p0[1] * a + v[1] * b) * ch - s * nn[1] * sh;
        _projV[2] = (p0[2] * a + v[2] * b) * ch - s * nn[2] * sh;
        projectInto(G, _projV, _proj);
        pts.push([_proj[0], _proj[1]]);
      }
      return pts;
    };
    const layW = (path, l, half) => {
      if (hyp) {
        if (isKlein) {
          const n = l.n, s = Math.sinh(half), ch = Math.cosh(half), hh = n[0] * n[0] + n[1] * n[1], h = Math.sqrt(hh), k = hh + s * s;
          if (!(h > 1e-9)) return;
          const ex = n[0] / h, ey = n[1] / h, u0 = (h * n[2]) / k, A = (Rpx * s * ch) / k, B = (Rpx * ch) / Math.sqrt(k);
          const x0 = cx + Rpx * u0 * ex, y0 = cy - Rpx * u0 * ey, rot = Math.atan2(-ey, ex);
          path.moveTo(x0 + A * Math.cos(rot), y0 + A * Math.sin(rot));
          path.ellipse(x0, y0, A, B, rot, 0, TAU, true);
          return;
        }
        if (!isBand && !isRadial && layHypLune(path, l, half)) return;
      }
      const pts = ptsOf(l, half);
      if (pts.length >= 3) poly(path, pts);
    };
    const GAP = o.gap || 0.5;
    const P = o.weave.map((g) => ({ g, halo: new Path2D(), rim: new Path2D(), body: new Path2D(), glow: g.on ? new Path2D() : null, any: false, ls: [] }));
    let cmax = 0, nls = 0;
    const cuffs = hyp && funnels ? funnels.map((f) => unitLn(f.n)) : [];
    const onCuff = (n) => { for (const c of cuffs) if (Math.abs(Math.abs(mdot(n, c)) - 1) < 1e-6) return true; return false; };
    for (let gi = 0; gi < P.length; gi++) {
      const q = P[gi];
      for (const l of q.g.lines) {
        if (!(l.half > 0) || tooThin(l)) continue;
        const rim = rimHalf(l.half, pxE), halo = gapHalf(l.half, GAP, pxE);
        if (q.glow) layW(q.glow, l, glowHalf(l.half, pxE));
        if (!q.g.on) {
          // (each band's line for the cells below: its unit normal n, <x, n> = 0 on it; in the plane the normal
          // and the offset, n = (m0, m1, offset), and a point as (x, y, 1))
          let n;
          if (hyp) n = unitLn(l.n);
          else { const m0 = -l.t[1], m1 = l.t[0]; n = [m0, m1, m0 * l.p[0] + m1 * l.p[1]]; }
          if (!(cuffs.length && onCuff(n))) layW(q.halo, l, halo);
          q.ls.push({ half: l.half, rim, halo, id: q.ls.length, gi, g: nls++, n, n0: n[0], n1: n[1], n2: n[2] });
          if (halo > cmax) cmax = halo;
        }
        layW(q.rim, l, rim); layW(q.body, l, l.half); q.any = true;
      }
    }
    paintPile(ctx, P, ground, edge);
    // ---- the cells. Where a colour lies over one painted after it, it is painted again round each crossing: its
    // halo (ground, which cuts the gap in the band under it), its dark edge and its band, each as far along it as
    // the halo of the band under it reaches, the edge half a pixel further and the band a pixel, so that the soft
    // end of each falls on what the next lays down and the last on the band's own colour: no seam. A cell is the
    // part of a band within a distance of the other band's line: in the plane a parallelogram, in the hyperbolic
    // plane four arcs of equidistant curves, laid point by point. A band of a third colour that passes through a
    // cell, and should lie over it, is painted again after the cells, as a coat (below): three colours in one order
    // come out right at every point. Three that stand in a ring have no right order, and there the cell lies over
    // the third band within the halo of the band under the cell: one crossing drawn the wrong way, that looks like
    // any other. (Cells that ran on to 1.15 and 1.3 times that halo, and third bands painted again as far round
    // their own crossing but left out where a band over them came through, put the wrong colour on top at 21 of
    // 66,445 points six pixels apart on 14 surfaces, where this puts it at none; tools/check.mjs reads eight of
    // them so. Ordering each crossing's own neighbourhood instead, the order that breaks fewest of its crossings,
    // drew 16 of 101 crossings the wrong way on 33333 and 15 of 81 on 44444.)
    // (the cells and the coats, where they lie and in what order: kagome-geom.js, the card's painter's too. Laid here
    // into paths, each running round the same way as the rest of its group's. A cell or a coat less than a
    // pixel across is left out, and a curve is cut as finely as it bends: as the card does at rest)
    const cells = new Map();
    const cellOf = (k) => {
      let c = cells.get(k);
      if (!c) cells.set(k, (c = { halo: new Path2D(), rim: new Path2D(), body: new Path2D() }));
      return c;
    };
    const emit = (path, buf, n) => {
      let ar = 0;
      for (let i = 0; i < n; i++) { const j = (i + 1) % n; ar += buf[2 * i] * buf[2 * j + 1] - buf[2 * j] * buf[2 * i + 1]; }
      if (!Number.isFinite(ar)) return;
      const fwd = ar >= 0;
      for (let i = 0; i < n; i++) { const k = fwd ? i : n - 1 - i; if (i) path.lineTo(buf[2 * k], buf[2 * k + 1]); else path.moveTo(buf[2 * k], buf[2 * k + 1]); }
    };
    const ord2 = kagomeCells.lay(P, nls, cmax, hyp, G, W, H, scaleE, 1, 1, cellOf, emit);
    const paintCell = (k, i) => { const cl = cells.get(k + i); if (cl) paintOver(ctx, cl, P[i].g.color, ground, edge); };
    for (let i = 0; i < P.length; i++) paintCell(1024, i);
    for (const i of ord2) paintCell(2048, i);
    paintChosenBands(ctx, P, edge, dark);
  }

  // ---- collars, tier by tier; within a tier by width (a few buckets), so that a tier is a handful of strokes.
  // A feature's entry is its rim (the chainmail), or a list of strands (prints.js): each a ribbon with a dark
  // edge (the default), a line in the feature's colour ('plain'), a thin dark line ('edge') or a filled shape ('fill').
  // toRim: a list that is given what of it goes to the picture's rim (goesToRim), feature by feature, to be laid there once more over the ground in which the list of the copies ends (paintListEnd).
  function paintCollars(ctx, p, toRim = null) {
    const { o, G, W, H, cx, cy, Rpx, scaleE, collarWmax, isUhp, isBand, isKlein, isRadial, isDisc, dark, edge, isFluid, over, usedGL, lod, fastLod, sc, n, byF, collarByF = null, selC, RIB, sight = null, bands = null, dpr = 1 } = p;
    if (usedGL || isFluid || !o.collar || !o.collar.length) return;
    const tileMode = !!(collarByF && o.collar.byTile), lit = litEntries(o.collar, selC);
    const activeByF = tileMode ? collarByF : byF;
    const activeN = tileMode ? o.collar.length : n;
    const bucketStep = fastLod ? 4 : 6, invLn2 = bucketStep / Math.LN2;
    // (what lies over a print with a canvas of its own is this one's for good)
    let finer = 1;
    const bucketIn = (map, w) => (over ? bucketInMap : bucketAsCard)(map, w, invLn2, bucketStep, finer), under = over || !lit.size ? '' : groundOf(p);
    const pathIn = (t, look, w) => (look === 'fill' ? tierBody(t) : bucketIn(tierMap(t, look), w).d);
    const levelGap = o.levelGap || 0, near = !o.sliding && isNearer(p.zoom, isUhp) ? density() : 0;
    // (the points a, a + s, ... below b of a strand, as the picture shows them at the copy with the frame TT: where
    // they fall goes to X2Buf and Y2Buf, the picture's scale there to K2Buf, and what they come to into `seen`)
    const unseen = () => { seen.k = 0; seen.kMax = 0; seen.xlo = Infinity; seen.xhi = -Infinity; seen.ylo = Infinity; seen.yhi = -Infinity; };
    const span = (poly, TT, a, b, st) => {
      const T0 = TT[0], T1 = TT[1], T2 = TT[2], T3 = TT[3], T4 = TT[4], T5 = TT[5], T6 = TT[6], T7 = TT[7], T8 = TT[8], X2 = X2Buf, Y2 = Y2Buf, K2 = K2Buf;
      let kmax = seen.k, kStepMax = seen.kMax, xlo = seen.xlo, xhi = seen.xhi, ylo = seen.ylo, yhi = seen.yhi;
      for (let j = a; j < b; j += st) {
        const q = poly[j], q0 = q[0], q1 = q[1], q2 = q[2];
        const x = T0 * q0 + T1 * q1 + T2 * q2, y = T3 * q0 + T4 * q1 + T5 * q2, z = T6 * q0 + T7 * q1 + T8 * q2;
        let sx, sy, k, km;
        if (isUhp) {
          const rx = G.cosA * x - G.sinA * y, ry = G.sinA * x + G.cosA * y;
          const den = ry > 0 ? (1 + rx * rx) / (z + ry) : z - ry;
          k = G.S / Math.max(1e-12, den); km = k;
          sx = G.cx + k * rx; sy = G.y0 - k;
        } else if (isBand) {
          // (on a pane that is higher than wide the strip stands upright: chart.js, projectInto. Until Thu 31 Dec 2026 the first pictures on a phone had the Pebbles, the bands and the figures lying across the pane there, and all of it turned as the card's came)
          const c = 1 / Math.sqrt(1 + y * y), along = G.S * Math.asinh(x * c), up = G.S * Math.atan(y);
          if (G.upright) { sx = G.cx - up; sy = G.cy - along; } else { sx = G.cx + along; sy = G.cy - up; }
          k = G.S * c; km = k;
        } else if (isKlein) {
          const zz = z > 1 ? z : 1, invZ = 1 / zz;
          km = Rpx * invZ; k = km / Math.sqrt(zz);
          sx = cx + Rpx * x * invZ; sy = cy - Rpx * y * invZ;
        } else if (isRadial) {
          // (a radial view: the chart's own projection; km, the larger of its two scales, as Klein's is here)
          _projV[0] = x; _projV[1] = y; _projV[2] = z;
          projectInto(G, _projV, _proj);
          sx = _proj[0]; sy = _proj[1]; k = _proj[2]; km = scaleMax(G, _projV);
        } else {
          k = Rpx / (1 + z); km = k;
          sx = cx + k * x; sy = cy - k * y;
        }
        X2[j] = sx; Y2[j] = sy; K2[j] = k;
        if (k > kmax) kmax = k;
        if (km > kStepMax) kStepMax = km;
        if (sx < xlo) xlo = sx; if (sx > xhi) xhi = sx; if (sy < ylo) ylo = sy; if (sy > yhi) yhi = sy;
      }
      seen.k = kmax; seen.kMax = kStepMax; seen.xlo = xlo; seen.xhi = xhi; seen.ylo = ylo; seen.yhi = yhi;
    };
    // (every st-th point of a strand, and its last; of a rim and its way back along the feature's line, hN points
    // and the rest, the same ones of both and the corners where the two meet)
    const spanAll = (poly, TT, m, hN, st) => {
      if (hN) { span(poly, TT, 0, hN, st); if ((hN - 1) % st) span(poly, TT, hN - 1, hN, 1); span(poly, TT, hN, m, st); if ((m - hN - 1) % st) span(poly, TT, m - 1, m, 1); } else { span(poly, TT, 0, m, st); if ((m - 1) % st) span(poly, TT, m - 1, m, 1); }
    };
    const hasEdge = isUhp || isBand, beyond = (xlo, xhi, ylo, yhi) => xhi < -40 || xlo > W + 40 || yhi < -40 || ylo > G.y0 + 40;
    /**
     * Does a copy lie beyond the half-plane's or the band's picture? some: those of its places that have been looked at, where they are not all. Between two of them it may come in: a ring by the height of its arc over that chord, of which it is given twice as
     * much, and a cell by its corner, half as far as the two are apart where that is a right angle. (Until Thu 31 Dec 2026 it was given nothing: at 8 times a ring of 33× whose every eighth point lay beyond the edge was missing from the first pictures, though a
     * sixth of it was in sight)
     */
    const away = (some = null, open = false) => {
      let { xlo, xhi, ylo, yhi } = seen;
      if (!hasEdge || !beyond(xlo, xhi, ylo, yhi)) return false;
      const across = Math.max(xhi - xlo, yhi - ylo), long = 8 * (W + H), X = X2Buf, Y = Y2Buf;
      if (!some || beyond(xlo - across, xhi + across, ylo - across, yhi + across)) return true;   // (nothing of it rises farther than it is wide)
      for (let i = open ? 1 : 0, j = some[i ? 0 : some.length - 1]; i < some.length; j = some[i++]) {
        const q = some[i], dx = X[q] - X[j], dy = Y[q] - Y[j], l = Math.sqrt(dx * dx + dy * dy);
        if (!(l > 0) || l > long) continue;                                       // (so long a stretch runs up a cusp, and straight)
        const rise = Math.max(0.55, (across - Math.sqrt(Math.max(0, across * across - l * l))) / l), x = X[j] + 0.5 * dx, y = Y[j] + 0.5 * dy, rx = Math.abs(dy) * rise, ry = Math.abs(dx) * rise;
        xlo = Math.min(xlo, x - rx); xhi = Math.max(xhi, x + rx); ylo = Math.min(ylo, y - ry); yhi = Math.max(yhi, y + ry);
      }
      return beyond(xlo, xhi, ylo, yhi);
    };
    /**
     * How many px the plane's unit has across the stretch from the point a to the point b of `pts`, where it has k as an area goes. In Klein's disc and in a radial view a unit has one scale along the radius and another across it (chain-gl-shaders.js,
     * ACROSS_PX_GLSL): a stretch that takes so much longer a way there than on the plane is so much narrower. (Until Thu 31 Dec 2026 a band had the mean of the two whichever way it ran, and those of oo in the equal-area disc, which run out to its rim
     * and are as wide on the card as in the middle, came up twice as wide)
     */
    const acrossOf = (pts, a, b, k) => {
      const p = pts[a], q = pts[b], dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], X = X2Buf[b] - X2Buf[a], Y = Y2Buf[b] - Y2Buf[a], px2 = X * X + Y * Y;
      return px2 > 0.0025 ? k * k * Math.sqrt(Math.max(0, dx * dx + dy * dy - dz * dz) / px2) : k;
    };
    // (the chainmail itself may have been drawn by chain-gl.js, on its own canvas under this one: then not here)
    const kMinFill = 1.1, boxMin = 0.6, kMinMail = 1.1;
    const pxStepTarget = 2.4 + 1.6 * lod, subThresh = 2.0 + 1.5 * lod;
    const stepOf = (poly) => (poly.h ? Math.max(1, Math.min(12, Math.floor(pxStepTarget / (seen.kMax * poly.h)))) : seen.kMax < 7 ? 4 : seen.kMax < 18 ? 2 : 1);
    const viewE = o.kind !== 'H' && o.model && o.model.st && o.model.st.view;
    const viewFlipE = !!(viewE && (viewE[0] * viewE[4] - viewE[1] * viewE[3] < 0));
    for (let f = activeN - 1; f >= 0; f--) {
      const got = o.collar[f];
      if (!got) continue;
      const strands = got.strands ? got : [got];
      const baseCol = o.colors[f % Math.max(1, o.colors.length)] || '#0072B2';
      const at = collarPlaces(tileMode ? null : sc, activeByF, f), ups = !tileMode && sc.ideal && sc.ideal.length && strands.some((s) => s && s.cuspE > 0) ? sc.ideal.filter((c) => c.f === f && c.X) : NONE;
      if (!at.length && !ups.length) continue;
      finer = lit.has(f) ? LIT_FINER : 1;
      const tiers = collarTiers(got, strands, baseCol, viewFlipE), apart = toRim && strands.some(goesToRim) ? collarTiers(got, strands, baseCol, viewFlipE) : null;
      for (const poly of strands) {
        const m = poly ? poly.length : 0, open = !!(poly && poly.open);
        if (m < (got.strands && open ? 2 : 3)) continue;
        // (into: the tier of its copy at c. Its colour comes in its turn in the feature's own tiers all the same)
        const into = apart && goesToRim(poly) ? (c) => { tiers.of(poly, c); return apart.of(poly, c); } : (c) => tiers.of(poly, c);
        const rib = poly.rib || RIB, wmax = collarWmax(poly), look = poly.look || 'mail';
        // (a fine ribbon, the chainmail's: where it is under half a pixel wide it is listed at its own width, and drawn fainter for it below)
        const wFloor = poly.fine && look === 'mail' ? 0.06 : 0.5;
        let X2 = X2Buf, Y2 = Y2Buf, K2 = K2Buf;
        const ensureBuf = (len) => {
          if (len > X2Buf.length) { X2Buf = new Float64Array(len); Y2Buf = new Float64Array(len); K2Buf = new Float64Array(len); }
          X2 = X2Buf; Y2 = Y2Buf; K2 = K2Buf;
        };
        const isEuclid = o.kind !== 'H';
        const spE = isEuclid ? subE2.getPts(poly) : null, smE = spE ? spE.length : 0;
        const euRad = spE ? subE2.getRad(spE) * scaleE + 20 : 0;
        const wE = Math.max(0.5, Math.min(wmax, rib * 2 * scaleE));
        const dE = !tiers.many && spE && poly.level === undefined ? pathIn(tiers.base, look, wE) : null;
        let top = 1;                                                              // (how far the strand goes from its copy's place, with the half of its width)
        if (sight) for (let j = 0; j < m; j++) if (poly[j][2] > top) top = poly[j][2];
        const far = Math.acosh(top) + 2 * rib;
        // (how wide a stretch is from its point a to its point b, where a unit has k px across it; inPiece: canvas-bands.js, wideAt)
        const w0 = rib * 2, gone = bands ? bands.gone : 0, way = look === 'fill' ? wayRound(spE || poly) : 0;
        let inPiece = null, meanOf = null, mean = 0;
        const wideAt = (a, b, k) => {
          const w = inPiece ? 0.5 * (inPiece[a] + inPiece[b]) * k : 0;
          if (inPiece && !gone) return w;
          const own = Math.max(wFloor, Math.min(wmax, w0 * k));
          return inPiece ? w + gone * (own - w) : own;
        };
        if (!isEuclid) ensureBuf(m);
        if (look === 'fill' && poly.cuspE > 0) for (const { X } of ups) layCuspDisc(tierBody(into(UPRIGHT)), p, X, poly.cuspE);
        for (const c of at) {
          const T = c.T;
          if (!comesNear(sight, T[2], T[5], T[8], far)) continue;
          // (a ring of ripples drawn small)
          if (poly.level !== undefined && levelGap > 0) {
            const gap = levelGap * (o.kind === 'H' ? (isDisc ? Rpx / (1 + c.p[2]) : scaleMax(G, c.p)) : scaleE);
            if (poly.level % ringStep(gap)) continue;
          }
          if (isEuclid) {
            // the plane: one scale everywhere, one width
            const pxc = cx + scaleE * T[2], pyc = cy - scaleE * T[5];
            if (pxc + euRad < -20 || pxc - euRad > W + 20 || pyc + euRad < -20 || pyc - euRad > H + 20) continue;
            const d = dE || pathIn(tiers.of(poly, c), look, wE);
            // (A closed strand ends with a line back to its first point, and a filled one is left as it is: a fill
            // closes every shape itself. Path2D's closePath takes as long as the path has points, in Chrome: with a
            // thousand shapes in one path it took a third of a frame.)
            let fx = 0, fy = 0;
            const T0 = T[0] * scaleE, T1 = T[1] * scaleE, T2 = T[2] * scaleE;
            const T3 = T[3] * scaleE, T4 = T[4] * scaleE, T5 = T[5] * scaleE;
            const back = look === 'fill' && runsBack(way, T);
            for (let j = 0; j < smE; j++) { const q = spE[back ? smE - 1 - j : j], px = cx + T0 * q[0] + T1 * q[1] + T2 * q[2], py = cy - (T3 * q[0] + T4 * q[1] + T5 * q[2]); if (j === 0) { d.moveTo(px, py); fx = px; fy = py; } else d.lineTo(px, py); }
            if (!open && look !== 'fill') d.lineTo(fx, fy);
            continue;
          }
          // The disc: a ribbon as wide everywhere on the surface is not as wide everywhere in the picture. Its width
          // follows the disc's scale from point to point: every stretch between two of its points is stroked at the
          // width the scale there gives. Contiguous stretches in the same width bucket share one polyline subpath so
          // Skia/CoreGraphics strokes connected ribbons instead of disconnected round-capped segments.
          if (look === 'fill' || look === 'edge') {
            // A filled shape, or the thin line round one. Most copies are drawn small, and of a small one few points
            // are used: every second, fourth or eighth, so that a stretch between two is two pixels or so. Every
            // eighth is looked at first, which says how large this copy is drawn; the rest are worked out only if
            // they are used. (Of a rim and its way back along the feature's line the same ones of both are used,
            // and the corners where a turn ends always: two turns' fills meet edge to edge. The line round a shape
            // takes the points the shape takes.)
            const hN = look === 'fill' ? (poly.half || 0) : 0;
            ensureBuf(m);
            unseen(); spanAll(poly, T, m, hN, 8);
            if (seen.kMax * 1.2 < kMinFill) continue;                                // too small to see
            if (hasEdge && away(pointsOf(m, hN, 8), open)) continue;
            const st = poly.h ? strideOf(pxStepTarget / (seen.kMax * poly.h)) : 1;
            let drawPoly = poly, dm = m, dhN = hN;
            if (st === 1 && seen.kMax * (poly.h || 0.15) > subThresh) {
              const sub = getSubH2(poly, hN, fastLod, seen.kMax * near);
              if (sub.pts !== poly) { drawPoly = sub.pts; dm = drawPoly.length; dhN = sub.half; ensureBuf(dm); }
            }
            if (st < 8) { unseen(); spanAll(drawPoly, T, dm, dhN, st); }
            if (away()) continue;
            if (seen.xhi - seen.xlo < boxMin && seen.yhi - seen.ylo < boxMin) continue;
            // (the line round a small shape: no thinner than EDGE_MIN on the screen, and fainter instead. See where it is stroked.)
            const laid = pointsOf(dm, dhN, st), end = laid.length - 1, back = look === 'fill' && runsBack(way, T);
            let wide = Math.max(EDGE_FLOOR, Math.min(wmax, w0 * seen.k));
            if (bands && look === 'edge') {
              // (one width for the whole of a copy's line, by the mean of its places)
              if (meanOf !== laid) { const own = bands.wideAt(drawPoly, T, w0, poly.wmax || 11, EDGE_FLOOR); mean = 0; for (const j of laid) mean += own[j]; mean /= laid.length; meanOf = laid; }
              let here = 0;
              for (let i = 0; i <= end; i++) here += K2[laid[i]];
              here *= mean / laid.length; wide = here + gone * (wide - here);
            }
            const d = pathIn(into(c), look, wide);
            for (let i = 0; i <= end; i++) { const j = laid[back ? end - i : i]; if (i) d.lineTo(X2[j], Y2[j]); else d.moveTo(X2[j], Y2[j]); }
            if (!open && look !== 'fill') d.lineTo(X2[0], Y2[0]);                // (not closePath: see the plane's, above)
            continue;
          }
          const map = tierMap(into(c), look);
          ensureBuf(m);
          let counted = open && poly.h && poly.i0 !== undefined;
          let dm = m, step, pts = poly;
          if (!counted && m >= 16) {
            unseen(); span(poly, T, 0, m, 8);
            if (open && (m - 1) % 8) span(poly, T, m - 1, m, 1);
            if (seen.kMax * 1.1 < kMinMail) continue;                               // too small to see
            if (hasEdge && away(pointsOf(open ? m : 8 * Math.ceil(m / 8) - 7, 0, 8), open)) continue;   // (of a closed one every eighth, and not its last)
            step = stepOf(poly);
            if (step >= 8) {
              step = 8;
            } else if (step > 1) {
              unseen(); span(poly, T, 0, m, step);
              if (open && (m - 1) % step) span(poly, T, m - 1, m, 1);
            } else {
              if (seen.kMax * (poly.h || 0.15) > subThresh) {
                const sub = getSubH2(poly, 0, fastLod, seen.kMax * near);
                if (sub.pts !== poly) { pts = sub.pts; dm = pts.length; ensureBuf(dm); unseen(); span(pts, T, 0, dm, 1); }
                else { unseen(); span(poly, T, 0, m, 1); }
              } else {
                unseen(); span(poly, T, 0, m, 1);
              }
            }
          } else {
            unseen(); span(poly, T, 0, m, 1);
            if (seen.kMax * 0.9 < kMinMail) continue;                               // too small to see
            if (away()) continue;
            step = stepOf(poly);
            if (step === 1 && seen.kMax * (poly.h || 0.15) > subThresh) {
              const sub = getSubH2(poly, 0, fastLod, seen.kMax * near);
              if (sub.pts !== poly) {
                pts = sub.pts;
                dm = pts.length;
                ensureBuf(dm);
                unseen(); span(pts, T, 0, dm, 1);
                counted = false;
              }
            }
          }
          const kmax = seen.k, kStep = seen.kMax, xlo = seen.xlo, xhi = seen.xhi, ylo = seen.ylo, yhi = seen.yhi;
          if (kStep * 0.9 < kMinMail) continue;                                     // too small to see
          if (away()) continue;
          // A rim with no room at all is a point: a cone point that lies on another feature's line (on 22*3 both cone
          // points lie on the neck of the crown). It is drawn as what a ring comes to as it closes: a dot as wide as
          // the ribbon. (Left to the strokes of a ring of no length, some copies of it were drawn and some were not.)
          inPiece = bands && bands.wideAt(pts, T, w0, poly.wmax || 11, wFloor);
          const side = inPiece && !gone ? sideInPiece(bands.pxOf(pts), !!got.fine) : 0;
          if (!open && xhi - xlo < 0.2 && yhi - ylo < 0.2) { if (poly.level === undefined) { const d = bucketIn(map, Math.max(0.5, wideAt(0, 0, kmax))).d; d.moveTo(X2[0], Y2[0]); d.lineTo(X2[0] + 0.02, Y2[0]); } continue; }
          const last = open ? dm - 1 : dm;
          let prevEntry = null, prevEnd = -1;
          for (let j = 0; j < last;) {
            let j2 = j + step;
            if (counted) { const s = strideOf(pxStepTarget / (K2[j] * poly.h)); j2 = j + s - ((((poly.i0 + j) % s) + s) % s); }
            j2 = Math.min(j2, last);
            const a = j, b2 = j2 % dm, kk = (K2[a] + K2[b2]) * 0.5;
            if (kk * 0.9 >= kMinMail) {
              const entry = bucketIn(map, wideAt(a, b2, isKlein || isRadial ? acrossOf(pts, a, b2, kk) : kk));
              entry.side = side;
              if (entry === prevEntry && prevEnd === a) {
                entry.d.lineTo(X2[b2], Y2[b2]);
              } else {
                entry.d.moveTo(X2[a], Y2[a]);
                entry.d.lineTo(X2[b2], Y2[b2]);
              }
              prevEntry = entry;
              prevEnd = b2;
            } else {
              prevEntry = null;
              prevEnd = -1;
            }
            j = j2;
          }
        }
      }
      if (apart) { layTiers(tiers.byCol, apart.byCol); toRim.push([apart.byCol, lit.has(f), edge, dark, !!got.fine, 0, under]); }
      paintCollarTiers(ctx, tiers.byCol, lit.has(f), edge, dark, !!got.fine, dark || !o.folds ? 0 : dpr, under);
    }
  }

  // ---- the cone points themselves
  // (a cut is shown by the cone points it parts, not by a line: those on its carved side are drawn large, in their colour)
  function paintCones(ctx, p) {
    const { o, G, W, H, cx, cy, Rpx, scaleE, chart, uhpAngle, isUhp, isBand, isDisc, dark, ground, ink, isFluid, over, usedGL, isDomainGL, selC, conesShown, glDrewCones, hasRingOrder, markStats, pen = 1 } = p;
    // (where a zoom has made the marks larger, what is chosen lies over them as it does over the card's: as large as at zoom 1, with its glow. Under such a mark nobody would see that)
    if (pen !== 1 && !glDrewCones && selC.size) { paintCones(ctx, { ...p, selC: NOBODY }); paintCones(ctx, { ...p, pen: 1, glDrewCones: true }); return; }
    const big = o.mark || null;
    // Each is marked as crystallographers mark a point of its order: a lens for 2, a triangle for 3, a square ...
    // (marks.js; his note of Thu 3 Dec 2026: "use crystallographic symbols like in [Classification of Surfaces] to
    // mark the location of those features"). A corner of a crown has the mark of its order too, its corners on the
    // mirror's lines. A copy drawn too small to show a shape is a dot, and so is a point of no finite order.
    const ords = o.orders || null, markFrames = (o.commas && o.commas.frames) || null, hypK = o.kind === 'H';
    // (how large a point's mark may be on the surface: less than a tenth of a unit where it has little room, marks.js)
    const mu = o.markUnit || null, unitOf = (c) => (mu && mu[c.f]) || MARK_UNIT;
    // (and the largest is as large on the figure in a finer part of the picture that it wears: disc.js, setPart)
    const kRef = markRefScale(hypK ? 'H' : 'E', G, scaleE), most = markMost(W, H) * (p.finer ?? 1), reach = MARK_REACH * most * pen;
    const putMark = (target, c, r, x, y) => {
      const n = ords ? ords[c.f] : 0;
      if (!marked(n) || r < MARK_SHAPE_MIN || !c.T) { markStats.dots++; target.moveTo(x + r, y); target.arc(x, y, r, 0, TAU); return; }
      const ang = markTurn(c, markFrames, hypK, chart, uhpAngle, G);
      recordMarkStat(markStats, n, x, y, r, ang, c.corner);
      markShape(target, n, x, y, r, ang);
    };
    const projC = (pt) => {
      projectPt2D(G, pt, hypK, isDisc, cx, cy, Rpx, scaleE, _proj);
      const yMax = (isUhp || isBand ? G.y0 : H) + reach;
      return !(_proj[0] < -reach || _proj[0] > W + reach || _proj[1] < -reach || _proj[1] > yMax);
    };
    const hiCol = markGlowInk(dark);
    // (the marks are listed, [{ c, x, y, r, alpha }…], and then laid: all of one look as one path, or, over a picture in motion, each through its shutter. pane-shutter.js: smearMarks gives back those that stand)
    const shapeOf = ({ c, r }) => { const n = ords ? ords[c.f] : 0; return !marked(n) || r < MARK_SHAPE_MIN || !c.T ? null : { n, turn: markTurn(c, markFrames, hypK, chart, uhpAngle, G) }; };
    const standing = (list, look) => smearMarks(ctx, list, look, shapeOf);
    const pathOf = (list) => { const path = new Path2D(); for (const m of list) putMark(path, m.c, m.r, m.x, m.y); return path; };
    const paintSelectedCones = (fillInk) => {
      const ports = [], cones = [];
      for (const c of conesShown) {
        if (isBend(c, ords) || !selC.has(c.f) || !projC(c.p)) continue;
        const px = _proj[0], py = _proj[1], k = _proj[2];
        if (isPort(c)) {
          const ring = chosenRing(k, most, !!c.cusp);
          if (ring) ports.push({ c, ...ring, x: px, y: py, alpha: 1 });
          continue;
        }
        const rRes = markLocalRadius(k, kRef, unitOf(c), { most, pen });
        if (rRes.rawR >= CHOSEN_FROM * most) { const r = Math.max(CHOSEN_LEAST * most, rRes.r); cones.push({ c, r, x: px, y: py, alpha: 1, glow: markGlow(r, most) }); }
      }
      strokeGlows(ctx, smearRings(ctx, ports, { core: hiCol }), hiCol, ringsPath);
      const lit = smearRings(ctx, cones, { core: hiCol }, shapeOf), filled = fillInk ? standing(cones, { core: inkAt(ink, MARK_FILL), ground: GLOW_LIGHT }) : [];
      strokeGlows(ctx, lit, hiCol, pathOf);
      if (filled.length) { ctx.fillStyle = ink; ctx.globalAlpha = MARK_FILL; ctx.fill(pathOf(filled)); ctx.globalAlpha = 1; }
    };
    /** The rings with their numbers, of high orders, `own` their ink where they are not lit. */
    const paintBadges = (badges, own) => {
      for (const lit of [false, true]) {
        const { ink } = markInks(lit, own, dark);
        for (const { n, x, y, r, alpha } of smearBadges(ctx, badges.filter((b) => !!b.c.lit === lit), ink, ground)) {
          if (alpha < 0.99) ctx.globalAlpha = alpha;
          markBadge(ctx, n, x, y, r, ink, ground);
          ctx.globalAlpha = 1;
        }
      }
    };
    const paintBigCone = (c, showHi) => {
      if (!projC(c.p)) return;
      const px = _proj[0], py = _proj[1];
      const rRes = largeMarkSize(_proj[2], kRef, unitOf(c), most, pen);
      if (!(rRes.alpha > 0)) return;
      const R2 = rRes.r, ord = ords ? ords[c.f] : 0;
      const lit = showHi && selC.has(c.f), one = [{ c, n: ord, r: R2, x: px, y: py, alpha: rRes.alpha, glow: markGlow(R2, most) }];
      if (isRingOrder(ord) && R2 >= MARK_BADGE_MIN * most) { paintBadges(one, o.colors[c.f]); return; }
      if (lit && shutterOn(ctx)) smearRings(ctx, one, { core: hiCol }, shapeOf);
      if (!standing(one, { pen: markPen(R2), halo: ink, core: o.colors[c.f] }).length) return;
      const bp = pathOf(one);
      if (rRes.alpha < 0.99) ctx.globalAlpha = rRes.alpha;
      if (lit) { ctx.strokeStyle = hiCol; ctx.lineWidth = one[0].glow; ctx.stroke(bp); }
      ctx.fillStyle = o.colors[c.f]; ctx.fill(bp);
      ctx.lineWidth = markPen(R2); ctx.strokeStyle = ink; ctx.stroke(bp);
      ctx.globalAlpha = 1;
    };
    if (!glDrewCones) {
      const bigCones = [], ringBadges = [], plain = marksByLook(most * pen);
      // (over a print of this canvas too: it draws the first picture of a visit, until the card has its programs. Until Mon 28 Dec 2026 a chosen mark had its glow from the card alone, and came by it a moment later)
      const glows = !over || isFluid || usedGL;
      if (glows && selC.size) paintSelectedCones(false);
      for (const c of conesShown) {
        if (isPort(c) || isBend(c, ords) || (over && !(big && big.has(c.f)))) continue;
        if (big && big.has(c.f)) { bigCones.push(c); continue; }
        if (!projC(c.p)) continue;
        const px = _proj[0], py = _proj[1];
        const rRes = plainMarkSize(_proj[2], kRef, unitOf(c), big, most, pen);
        if (!(rRes.alpha > 0)) continue;
        const rr = rRes.r, ord = ords ? ords[c.f] : 0;
        if (isRingOrder(ord) && rr >= MARK_BADGE_MIN * most) {
          ringBadges.push({ c, n: ord, x: px, y: py, r: rr, alpha: rRes.alpha });
          recordMarkStat(markStats, ord, px, py, rr, 0, c.corner);
          continue;
        }
        plain.add({ c, r: rr, x: px, y: py, alpha: 1 }, rRes.alpha);
      }
      plain.each((list, look) => {
        const { mult, rim, lit } = look, inks = markInks(lit, ink, dark), stand = standing(list, { edge: rim, halo: inkAt(inks.rim, mult), core: inkAt(inks.ink, MARK_FILL * mult) });
        if (stand.length) fillMarks(ctx, pathOf(stand), look, inks);
      });
      paintBadges(ringBadges, ink);
      for (const c of bigCones) paintBigCone(c, glows);
    } else {
      if (selC.size) paintSelectedCones(true);
      if (isDomainGL && big && big.size) {
        for (const c of conesShown) {
          if (isPort(c) || isBend(c, ords) || !big.has(c.f)) continue;
          paintBigCone(c, true);
        }
      }
      if (hasRingOrder) {
        const badges = [];
        for (const c of conesShown) {
          if (isPort(c)) continue;
          const ord = ords ? ords[c.f] : 0;
          if (!isRingOrder(ord) || !projC(c.p)) continue;
          const rRes = markLocalRadius(_proj[2], kRef, unitOf(c), { most });
          if (rRes.alpha > 0 && rRes.r >= MARK_BADGE_MIN * most) badges.push({ c, n: ord, x: _proj[0], y: _proj[1], r: rRes.r, alpha: rRes.alpha });
        }
        paintBadges(badges, ink);
      }
    }
  }

  // ---- the cuffs of the open funnels: where the pattern ends, a line in the funnel's colour (lit when it is chosen)
  // (finer: a part of a picture that the Surface wears has so many px to one of that picture's, disc.js, setPart. The Kagome's of 33f, which this painter draws, went from 10 px to 4 as its parts came: found Fri 25 Dec 2026)
  function paintFunnelCuffs(ctx, p, funnelArt) {
    const { o, G, W, H, Rpx, dark, isFluid, isDomainGL, selC, funnels, marksOff, over, usedGL, finer = 1 } = p, most = markMost(W, H);
    // (over a print of its own canvas the cuff is there with the marks alone, and is a line among them)
    const pen = isFluid ? dashPen(false, most) : 1.6;
    // (a chosen one over a picture in motion goes through its shutter: pane-shutter.js)
    const moves = selC.size && funnelArt.size && shutterOn(ctx), strokes = (f) => [(pen) => { for (const l of funnels) if (l.f === f && !funnelView(G, l.n, Rpx, funnelSeen)[0]) traceHypLine(pen, l.n, p); }];
    if (usedGL) {
      if (isDomainGL && selC.size) {
        for (const [f, g] of funnelArt) {
          if (!selC.has(f) || !g.cuff) continue;
          if (moves) strokeBy(ctx, strokes(f), chosenLook(1.6, o.colors[f], dark)); else strokeChosen(ctx, g.cuff, 1.6, o.colors[f], dark);
        }
      }
      return;
    }
    for (const [f, g] of funnelArt) {
      if (isFluid && marksOff && !selC.has(f)) continue;
      if (moves && selC.has(f)) { strokeBy(ctx, strokes(f), chosenLook(pen, inkAt(o.colors[f], isFluid ? 0.65 : 1), dark)); continue; }
      if (selC.has(f)) { ctx.lineWidth = pen + GLOW_WIDE; ctx.strokeStyle = glowInk(dark); ctx.stroke(g.cuff); }
      if (isFluid) ctx.globalAlpha = 0.65;
      ctx.lineWidth = pen * finer; ctx.strokeStyle = o.colors[f]; if (p.bands && !isFluid) strokeFolded(ctx, f, 0, pen * finer, p); else ctx.stroke(g.cuff);
      if (isFluid) ctx.globalAlpha = 1;
    }
    if (!marksOff && !over && funnels && funnels.length) {
      const headByF = new Map();
      const arrowOpts = markArrowOpts(o.kind, G, p.scaleE, most);
      const baseHyp = hypBasePx(G);
      const hypAnchors = getHypLineAnchors(p.sc, o.model);
      for (const l of funnels) {
        funnelView(G, l.n, Rpx, funnelSeen);
        if (funnelSeen[0]) continue;
        let hp = headByF.get(l.f);
        if (!hp) { hp = new Path2D(); headByF.set(l.f, hp); }
        traceHypArrows(hp, l, hypAnchors && hypAnchors.get(l), baseHyp, arrowOpts, p);
      }
      if (headByF.size) {
        p.generatorStroke = true;
        ctx.globalAlpha = isFluid ? 0.85 : 0.92;
        for (const [f, hp] of headByF) { ctx.fillStyle = o.colors[f]; ctx.fill(hp); }
        ctx.globalAlpha = 1;
      }
    }
  }

  const traceHypLine = (target, n, { G, W, H, cx, cy, Rpx, isUhp, isBand, isKlein, isRadial, sight }) => {
    if (G.deep) layPts(target, deepLine(G.deep, W, H, unitLn(n), sight));
    else if (isUhp) traceUhpGeodesic(target, G, W, n);
    else if (isBand) { if (bandLineScale(G, n)) layPts(target, bandCurve(G, n)); }
    else if (isRadial) { if (radialLineSeen(G, n)) layPts(target, radialCurve(G, n)); }
    else if (isKlein) {
      const h = Math.hypot(n[0], n[1]), phi = Math.atan2(n[1], n[0]), al = Math.acos(Math.max(-1, Math.min(1, n[2] / h)));
      target.moveTo(cx + Rpx * Math.cos(phi + al), cy - Rpx * Math.sin(phi + al));
      target.lineTo(cx + Rpx * Math.cos(phi - al), cy - Rpx * Math.sin(phi - al));
    } else traceDiscLine(target, n, cx, cy, Rpx);
  };

  /**
   * A line's arrowheads: where the line has an anchor each stands at its own place on the surface, else they are spaced
   * along what shows of it. Was any laid?
   */
  function traceHypArrows(heads, l, anc, baseHyp, opts, p) {
    const { G, W, H, cx, cy, Rpx, isUhp, isKlein } = p, orient = l.orient || 1;
    if (anc) {
      const spec = hypArrowSpec(baseHyp, anc.stepL, 85);
      return traceHypLineArrows(heads, G, p, l.n, orient, spec, hypLinePhase(l.n, anc.q, spec.periodH).s0, opts) > 0;
    }
    let laid = false;
    for (const run of hypLineScreenRuns(G, W, H, cx, cy, Rpx, isUhp, isKlein, l.n, orient)) if (traceArrowHeadsOnPolyline(heads, run, opts)) laid = true;
    return laid;
  }

  /** A line in dashes that keep their places on the surface where the line has an anchor; an arc's (isArc) are finer. Was any laid? */
  function traceHypDashes(dashes, solid, l, anc, baseHyp, isArc, p) {
    const spec = hypDashSpec(baseHyp, anc ? anc.stepL : 0, isArc, markMost(p.W, p.H));
    return traceHypDashedLine(dashes, solid, p.G, p, l.n, spec, anc ? hypLinePhase(l.n, anc.q, spec.periodH).s0 : 0);
  }

  // ---- mirrors, crosscap cores, orthogeodesic arcs, elementary waist rungs, Euclidean mirrors/glides, and crown segs
  const paintLinesAndRungs = (ctx, p) => paintLitApart(p, (p) => layLinesAndRungs(ctx, p));
  function layLinesAndRungs(ctx, p) {
    const { o, over, selK, linesShown, segsShown, showRungs, glDrewLines, glDrewSegs } = p;
    const hyp = o.kind === 'H', sample = lineSampler(p);
    p.generatorLine = null;
    if (glDrewLines && p.isDomainGL && !over && selK.size) paintChosenLines(ctx, p);
    if (!glDrewLines && hyp && !over) paintHypLines(ctx, p, sample);
    if (showRungs) paintRungs(ctx, p);
    if (!glDrewLines && o.kind === 'E' && !over) { paintPlaneLines(ctx, p, sample); if (selK.size) paintChosenLines(ctx, p); }
    if (!glDrewSegs && hyp && !over && segsShown && segsShown.length) paintCrownMirrors(ctx, p, sample);
  }

  /** For a Fluid whose page asks how its generators show: what takes a line drawn, a 'mirror' or a 'translation', and notes it in p.generatorLine (marks.js generatorLineSample). Else null. */
  function lineSampler(p) {
    const { o, W, H, dark } = p;
    if (!p.isFluid || !o.onGeneratorDraw || p.over) return null;
    let mirror, translation;
    return (kind, ax, ay, bx, by) => {
      const color = kind === 'mirror'
        ? (mirror ??= parseCssColor(o.mirrorInk, mirrorInk4(dark, o.kind === 'H')))
        : (translation ??= transInk4(dark, true));
      p.generatorLine = generatorLineSample(kind, color, dark, false, W, H, ax, ay, bx, by);
    };
  }

  /** The lines that are chosen, over the folding painter's, and on the flat plane over this one's: a cut's, a mirror's, on a strip its stretches, and a cross-cap's, whose glides a flat surface has in a list of their own. */
  function paintChosenLines(ctx, p) {
    const { o, dark, cx, cy, scaleE, selK, linesShown, segsShown, glidesShown } = p, flat = o.kind === 'E', big = Math.hypot(p.W, p.H) / scaleE + 2;
    const glides = flat ? (glidesShown || []).filter((g) => g.p && g.t && isChosenLine(selK, g, 'cross')) : [], lines = [...(linesShown || []).filter((l) => (flat ? l.p && l.t : l.mirror || l.cross || l.trans) && isChosenLine(selK, l)), ...glides], stretches = flat ? (segsShown || []).filter((sg) => isChosenLine(selK, sg, 'mirror')) : [];
    const ends = (l) => { const [x, y] = [cx + scaleE * l.p[0], cy - scaleE * l.p[1]], [u, v] = [scaleE * l.t[0] * big, -scaleE * l.t[1] * big]; return [x - u, y - v, x + u, y + v]; };
    const lay = (pen, l) => { if (!flat) { traceHypLine(pen, l.n, p); return; } const [ax, ay, bx, by] = ends(l); pen.moveTo(ax, ay); pen.lineTo(bx, by); };
    if (!lines.length && !stretches.length) return;
    p.generatorStroke = true;
    strokeBy(ctx, [(pen) => { for (const l of lines) lay(pen, l); for (const [a, b] of stretches) { pen.moveTo(cx + scaleE * a[0], cy - scaleE * a[1]); pen.lineTo(cx + scaleE * b[0], cy - scaleE * b[1]); } }], chosenLook(mirrorPen(false, markMost(p.W, p.H)), o.mirrorInk || mirrorInk(dark, p.isFluid), dark, p.pen));
    // (a glide's arrowheads, over its line as the card's strands have them. Those of the folding painter's picture lie in that)
    const its = p.glDrewLines ? [] : lines.filter((l) => flat && !l.mirror);
    if (!its.length) return;
    const heads = new Path2D(), stamp = flatHeads(p);
    for (const l of its) { const seg = clipSegmentRect(...ends(l), -12, -12, p.W + 12, p.H + 12); if (seg) stamp(heads, l, seg); }
    ctx.fillStyle = planeGlideInk(dark); ctx.fill(heads);
  }

  /** Arrowheads for the picture p of the flat plane: (path, l, seg) lays those of the line l along the stretch `seg` of it, px. */
  function flatHeads(p) {
    const { o, G, W, H, cx, cy, scaleE } = p, opts = markArrowOpts(o.kind, G, scaleE, markMost(W, H), p.pen), spec = euclidArrowSpec(scaleE / Math.max(1e-6, p.zoom || 1), 85), view = o.model?.st?.view || null, at = { cx, cy, scaleE };
    return (path, l, seg) => arrowHeadsPath(path, euclidLineArrowPlacements(at, view, l, seg, spec, opts));
  }

  function paintHypLines(ctx, p, sample) {
    const { o, G, W, H, cx, cy, Rpx, scaleE, isUhp, isKlein, dark, isFluid, selK, linesShown } = p;
    const most = markMost(W, H), mW = mirrorPen(isFluid, most), room = lineRoom(o.model), lines = () => steppedPath(G, { pen: mW, room }), arcs = () => steppedPath(G, { pen: arcPen(most), room });
    const mirrorPath = lines(), crossPath = lines(), crossSolid = lines(), crossHeads = new Path2D();
    const transPath = lines(), transHeads = new Path2D(), arcPath = arcs(), arcSolid = arcs();
    const selMirrors = [], selHeads = new Path2D();
    let hasMirrors = false, hasCross = false, hasCrossSolid = false, hasTrans = false, hasArcs = false;
    const arrowOpts = markArrowOpts(o.kind, G, scaleE, most);
    const baseHyp = hypBasePx(G);
    const hypAnchors = getHypLineAnchors(p.sc, o.model);
    const sampleRun = (kind, n, orient) => {
      const run = hypLineScreenRuns(G, W, H, cx, cy, Rpx, isUhp, isKlein, n, orient)[0];
      if (run?.length) sample(kind, ...run[0], ...run[run.length - 1]);
    };
    for (const l of linesShown || []) {
      const anc = hypAnchors && hypAnchors.get(l), on = selK.has(l.c), lay = (pen) => traceHypLine(pen, l.n, p);
      if (l.mirror) {
        if (on) selMirrors.push(lay); else { lay(mirrorPath); hasMirrors = true; }
        if (sample && !p.generatorLine && !on) sampleRun('mirror', l.n);
      } else if (l.cross) {
        if (on) selMirrors.push(lay); else if (traceHypDashes(crossPath, crossSolid, l, anc, baseHyp, false, p)) hasCross = hasCrossSolid = true;
        if (traceHypArrows(on ? selHeads : crossHeads, l, anc, baseHyp, arrowOpts, p) && !on) hasCross = true;
      } else if (l.trans) {
        if (on) selMirrors.push(lay); else { lay(transPath); hasTrans = true; }
        if (sample && !p.generatorLine && !on) sampleRun('translation', l.n, l.orient || 1);
        if (traceHypArrows(on ? selHeads : transHeads, l, anc, baseHyp, arrowOpts, p) && !on) hasTrans = true;
      } else if (l.arc && traceHypDashes(arcPath, arcSolid, l, anc, baseHyp, true, p)) hasArcs = true;
    }
    const mInk = o.mirrorInk || mirrorInk(dark, isFluid);
    const tInk = transInk(dark, isFluid);
    const cInk = crossInk(dark);
    if (hasMirrors || hasCross || hasTrans || hasArcs || selMirrors.length) p.generatorStroke = true;
    if (hasMirrors) { ctx.strokeStyle = mInk; mirrorPath.stroke(ctx); }
    if (hasTrans) {
      ctx.strokeStyle = tInk; transPath.stroke(ctx);
      ctx.fillStyle = tInk; ctx.fill(transHeads);
    }
    if (hasCross) {
      strokeDashed(ctx, crossPath, hasCrossSolid ? crossSolid : null, 7 / 12, cInk);
      ctx.fillStyle = cInk; ctx.fill(crossHeads);
    }
    if (hasArcs) strokeDashed(ctx, arcPath, arcSolid, 3 / 8, arcInk(dark));
    // (over a line that is chosen its arrowheads, in the glow's ink, as the card has them. Until Tue 29 Dec 2026 they lay under its glow, and came up with the card's first picture)
    if (selMirrors.length) { strokeBy(ctx, selMirrors, chosenLook(mW, mInk, dark)); ctx.fillStyle = glowInk(dark); ctx.fill(selHeads); }
  }

  // Periodic waist rungs on elementary hyperbolic tubes (ff / f* / fx, chain with marks on)
  function paintRungs(ctx, p) {
    const { G, dark, sc } = p;
    strokeBy(ctx, [(pen) => { for (const rg of sc.rungs) { projectInto(G, rg.a, _proj); pen.moveTo(_proj[0], _proj[1]); projectInto(G, rg.b, _proj); pen.lineTo(_proj[0], _proj[1]); } }],
      { width: mirrorPen(true, markMost(p.W, p.H)), core: dark ? 'rgba(210,222,232,0.52)' : 'rgba(60,74,90,0.48)' });
  }

  // Euclidean mirror lines, vertical frieze mirror segments, translation axes, and dashed glide axes
  function paintPlaneLines(ctx, p, sample) {
    const { o, G, W, H, cx, cy, scaleE, dark, isFluid, selK, linesShown, segsShown, glidesShown, pen = 1 } = p;
    const mInkE = o.mirrorInk || mirrorInk(dark);
    const tInkE = transInk(dark, isFluid);
    const cInkE = planeGlideInk(dark);
    const big = Math.hypot(W, H) / scaleE + 2;
    const most = markMost(W, H), dashes = () => steppedPath(G, { pen: pen * dashPen(false, most) });
    const mirP = new Path2D(), crossP = dashes(), crossSolidE = dashes(), crossHeads = new Path2D();
    const transP = new Path2D(), transHeads = new Path2D();
    const specE = euclidDashSpec(scaleE / Math.max(1e-6, p.zoom || 1), false, most);
    const eView = o.model?.st?.view || null, stampEArrows = flatHeads(p);
    let hasMir = false, hasCr = false, hasCrSolid = false, hasTr = false;
    const traceEuclidDashes = (l, seg) => {
      const x0 = seg[0][0], y0 = seg[0][1], dx = seg[1][0] - x0, dy = seg[1][1] - y0;
      let sA = euclidLineCoord(eView, l, (x0 - cx) / scaleE, (cy - y0) / scaleE);
      let sB = euclidLineCoord(eView, l, (seg[1][0] - cx) / scaleE, (cy - seg[1][1]) / scaleE);
      let sx0 = x0, sy0 = y0, sdx = dx, sdy = dy;
      if (sB < sA) { const tmp = sA; sA = sB; sB = tmp; sx0 = seg[1][0]; sy0 = seg[1][1]; sdx = -dx; sdy = -dy; }
      const span = sB - sA;
      if (!(span > 1e-6)) return;
      const perPx = specE.periodE * scaleE;
      if (perPx < 2.2) { crossSolidE.moveTo(sx0, sy0); crossSolidE.lineTo(sx0 + sdx, sy0 + sdy); hasCrSolid = true; hasCr = true; return; }
      const { periodE, dashE } = specE;
      const kMin = Math.ceil((sA - 0.5 * dashE) / periodE), kMax = Math.floor((sB + 0.5 * dashE) / periodE);
      const maxD = 420, stepK = kMax - kMin + 1 > maxD ? Math.ceil((kMax - kMin + 1) / maxD) : 1;
      for (let k = kMin; k <= kMax; k += stepK) {
        const a = Math.max(sA, k * periodE - 0.5 * dashE), b = Math.min(sB, k * periodE + 0.5 * dashE);
        if (!(b > a)) continue;
        const u0 = (a - sA) / span, u1 = (b - sA) / span;
        crossP.moveTo(sx0 + sdx * u0, sy0 + sdy * u0);
        crossP.lineTo(sx0 + sdx * u1, sy0 + sdy * u1);
      }
      hasCr = true;
    };
    const layGlide = (l, ax, ay, bx, by) => {
      const seg = clipSegmentRect(ax, ay, bx, by, -12, -12, W + 12, H + 12);
      if (!seg) return;
      traceEuclidDashes(l, seg);
      stampEArrows(crossHeads, l, seg);
    };
    // (what is chosen is laid over all this: paintChosenLines)
    for (const l of linesShown || []) {
      if (!l.p || !l.t || isChosenLine(selK, l)) continue;
      const ax = cx + scaleE * (l.p[0] - l.t[0] * big), ay = cy - scaleE * (l.p[1] - l.t[1] * big);
      const bx = cx + scaleE * (l.p[0] + l.t[0] * big), by = cy - scaleE * (l.p[1] + l.t[1] * big);
      if (sample && !p.generatorLine && (l.mirror || l.trans)) sample(l.mirror ? 'mirror' : 'translation', ax, ay, bx, by);
      if (l.mirror) { mirP.moveTo(ax, ay); mirP.lineTo(bx, by); hasMir = true; }
      else if (l.cross) layGlide(l, ax, ay, bx, by);
      else if (l.trans) {
        transP.moveTo(ax, ay); transP.lineTo(bx, by); hasTr = true;
        const seg = clipSegmentRect(ax, ay, bx, by, -12, -12, W + 12, H + 12);
        if (seg) stampEArrows(transHeads, l, seg);
      }
      // (an open edge of a frieze's band is no line of the group and is not drawn: his note of Mon 7 Dec 2026, 17:02, of 22∞ on its strip: "I don't understand what this dashed line means. Does it need to be there? It's not a generator".
      //  Until then it was dashed. The tint beyond the band, above, is what shows where the band ends.)
    }
    for (const seg of segsShown || []) {
      if (Array.isArray(seg) && seg.length >= 2 && !isChosenLine(selK, seg, 'mirror')) {
        mirP.moveTo(cx + scaleE * seg[0][0], cy - scaleE * seg[0][1]);
        mirP.lineTo(cx + scaleE * seg[1][0], cy - scaleE * seg[1][1]);
        hasMir = true;
      }
    }
    if (hasMir) { ctx.lineWidth = pen * mirrorPen(false, most); ctx.strokeStyle = mInkE; ctx.stroke(mirP); p.generatorStroke = true; }
    if (hasTr) {
      p.generatorStroke = true;
      ctx.lineWidth = pen * mirrorPen(isFluid, most); ctx.strokeStyle = tInkE; ctx.stroke(transP);
      ctx.fillStyle = tInkE; ctx.fill(transHeads);
    }
    if (hasCr || (glidesShown && glidesShown.length)) {
      for (const g of glidesShown || []) {
        if (!g.p || !g.t || isChosenLine(selK, g, 'cross')) continue;
        const ax = cx + scaleE * (g.p[0] - g.t[0] * big), ay = cy - scaleE * (g.p[1] - g.t[1] * big);
        const bx = cx + scaleE * (g.p[0] + g.t[0] * big), by = cy - scaleE * (g.p[1] + g.t[1] * big);
        layGlide(g, ax, ay, bx, by);
      }
      if (hasCr) {
        p.generatorStroke = true;
        strokeDashed(ctx, crossP, hasCrSolid ? crossSolidE : null, 7 / 12, cInkE);
        ctx.fillStyle = cInkE; ctx.fill(crossHeads);
      }
    }
  }

  /**
   * Where the arms of the tiles round a cusp close in on one another and end: one colour, as the painter on the card has it (chain-gl-cusps.js). Until Mon 28 Dec 2026 the first pictures of the Quotient and of the Pants, before that one has its
   * programs, had a dark spot there with two black half discs in it, past the last of the arms. (In the disc and on the half-plane as many px lie between two arms all along a circle about the cusp's own place: layHypSegs, chain-gl-lines.js.
   * In the other charts it is another place on each arm: chart.js, closesIn. By a circle there each cusp of Klein's chart, of the equidistant and of the log view had a pale round patch in the first pictures)
   */
  function paintCuspEnds(ctx, p) {
    const { o, G, W, H, Rpx, isDisc, isUhp, edge, usedGL, isFluid, collarByF } = p, isRound = isDisc || isUhp;
    if (usedGL || isFluid || !collarByF || !o.collar || !o.collar.byTile || G.deep) return;
    // (many: so many strips to half a turn, by which these laws tell how far apart they are. By two to a turn, whatever there was, the four of ∞∞∞ had closed in on one another to a dark ring before their colour began)
    eachCuspEnd(o.collar, collarByF, parseHexRgb(edge), (X, rgb, many) => {
      const pt = projectIdeal(G, X), r = (px) => Math.sqrt(4 * (isDisc ? Rpx / X[2] : pt.rad) * many * px), far = isRound ? r(CUSP_ENDS[0][0]) : W + H;
      if (pt.atInf || far < 1.5 || pt.x < -far || pt.x > W + far || pt.y < -far || pt.y > H + far) return;
      ctx.fillStyle = `rgb(${rgb.map((v) => Math.round(255 * v)).join(',')})`;
      for (const [px, k] of CUSP_ENDS) {
        const on = isRound || closesIn(G, X, many * px, TILES_LONG); if (!on) break;
        ctx.globalAlpha = k; ctx.beginPath();
        if (isRound) ctx.arc(pt.x, pt.y, r(px), 0, TAU); else layPts(ctx, on);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    });
  }

  // (the mirror of a crown: stretches of line from corner to corner)
  function paintCrownMirrors(ctx, p, sample) {
    const { o, G, W, H, cx, cy, Rpx, isUhp, isBand, isKlein, isRadial, isDisc, chartScale, dark, isFluid, fastLod, segsShown } = p;
    const most = markMost(W, H), { lo: FADE_LO, hi: FADE_HI, small: SMALL } = crowdedAt(most), segInk = o.mirrorInk || mirrorInk(dark, isFluid), stops = fadeStops(segInk, FADE_HI / FADE_LO);
    const lines = { pen: mirrorPen(isFluid, most), room: lineRoom(o.model) }, plain = steppedPath(G, lines), fans = new Map(), tipPathCache = new Map();
    const fanOf = (T) => {
      let cached = tipPathCache.get(T);
      if (cached !== undefined) return cached;
      const pt = projectIdeal(G, T);
      if (pt.atInf) { tipPathCache.set(T, plain); return plain; }
      const r1 = isDisc ? Math.sqrt((4 * Rpx * FADE_HI) / T[2]) : Math.sqrt(4 * pt.rad * FADE_HI);
      if (!stops || !(r1 > SMALL)) { tipPathCache.set(T, plain); return plain; }
      const key = isUhp ? Math.round(pt.u * 1e6) : Math.round(Math.atan2(T[1], T[0]) * 1e6);
      let f = fans.get(key);
      if (!f) fans.set(key, (f = { path: steppedPath(G, { ...lines, few: true }), x: pt.x, y: pt.y, r1, least: r1 >= 2 * SMALL ? 0 : Math.round(FADE_LEVELS * (2 - r1 / SMALL)) }));
      tipPathCache.set(T, f.path);
      return f.path;
    };
    // (past 16 times the picture has a camera of its own: a stretch is laid by its places as far as the window shows it, and between two corners by halves, each under the fade of its own)
    const radius = G.deep ? deepRadius(G.deep, W, H) : 0, layDeep = (a, b, spread, tips) => {
      const thin = spread !== undefined && 4 * radius * spread <= FADE_LO && !(tips && tips.some((T) => projectIdeal(G, T).atInf)), on = thin ? null : stretchBetween(p.sight, a, b);
      if (!on) return;
      const lay = (path, s0, s1) => {
        const pts = deepLine(G.deep, W, H, on.n, p.sight, Math.max(on.s0, s0), Math.min(on.s1, s1)), last = pts.at(-1);
        if (!pts.length || Math.hypot(last[0] - pts[0][0], last[1] - pts[0][1]) < 0.35) return;
        layPts(path, pts);
        p.generatorStroke = true;
        if (sample && !p.generatorLine) sample('mirror', ...pts[0], ...last);
      };
      const first = tips ? fanOf(tips[0]) : plain, second = tips && tips.length > 1 ? fanOf(tips[1]) : first;
      if (first === second) { lay(first, on.s0, on.s1); return; }
      // (mid: where the line is as far from the one corner's horocycle as from the other's)
      const p0 = footOf(on.n), mid = 0.5 * Math.log(mdot(p0, tips[on.turned ? 0 : 1]) / mdot(p0, tips[on.turned ? 1 : 0]));
      lay(on.turned ? second : first, on.s0, mid);
      lay(on.turned ? first : second, mid, on.s1);
    };
    // (and in a radial view through its places too, 10 px apart at the most, where it runs up a corner or past the rim. There is no such circle there, for the view keeps no angle: each place of a line that runs up a corner has the ink that its own room asks
    // for, radial-chart.js, radialRoom, in so many steps, each with a path of its own. Past where a unit even as wide as it is where the line comes nearest the middle leaves no px between two of them it is not asked)
    const STEPS = 16, zRim = isRadial ? Math.cosh(radialLineEnd(G)) : 0, atRim = isRadial ? Math.max(...radialScales(G.rk, G.rn, zRim, _two)) : 0;
    let paler = null;
    const stepOf = (ink) => Math.max(0, Math.min(STEPS, Math.round(ink))), pathOf = (k) => (k === STEPS ? plain : (paler ||= Array.from({ length: STEPS }, () => steppedPath(G, lines)))[k]);
    const layRadial = (a, b, spread, tips) => {
      const on = spread !== undefined && 4 * chartScale * spread <= FADE_LO ? null : radialStretch(G, a, b);
      if (!on) return;
      const { n } = on, w = Math.hypot(n[0], n[1]), ways = tips && tips.map((T) => (n[0] * T[1] < n[1] * T[0] ? -1 : 1)), widest = Rpx * Math.max(atRim, ...radialScales(G.rk, G.rn, Math.abs(n[2]), _two));
      let { s0, s1 } = on;
      if (tips) tips.forEach((T, i) => { const last = Math.log((widest * T[2]) / (2 * w * FADE_LO)); if (ways[i] > 0) s1 = Math.min(s1, last); else s0 = Math.max(s0, -last); });
      if (!(s1 > s0)) return;
      const N = Math.max(1, Math.ceil(((s1 - s0) * widest) / 10)), whole = [];
      let step = 0, ink = 0, x = 0, y = 0;
      const start = (k, px, py) => { step = k; if (k > 0) pathOf(k).moveTo(px, py); };
      for (let i = 0; i <= N; i++) {
        const s = s0 + ((s1 - s0) * i) / N, c = Math.cosh(s) / w, t = Math.sinh(s) / w;
        let room = FADE_HI;
        if (tips) for (let k = 0; k < tips.length; k++) room = Math.min(room, radialRoom(G.rk, G.rn, Rpx, tips[k][2], n[2], ways[k] * s));
        _projV[0] = n[2] * n[0] * c - n[1] * t; _projV[1] = n[2] * n[1] * c + n[0] * t; _projV[2] = w * w * c;
        projectInto(G, _projV, _proj);
        const next = (STEPS * ((room > 0 ? room : 0) - FADE_LO)) / (FADE_HI - FADE_LO);
        if (!i) start(stepOf(next), _proj[0], _proj[1]);
        // (where it goes over from one step to the next, on the way from the last place to this one)
        while (step !== stepOf(next)) {
          const by = next > ink ? 0.5 : -0.5, at = (step + by - ink) / (next - ink), px = x + at * (_proj[0] - x), py = y + at * (_proj[1] - y);
          if (step > 0) pathOf(step).lineTo(px, py);
          start(step + 2 * by, px, py);
        }
        if (i && step > 0) { pathOf(step).lineTo(_proj[0], _proj[1]); p.generatorStroke = true; }
        [x, y] = _proj; ink = next;
        if (step === STEPS) whole.push(x, y);
      }
      if (sample && !p.generatorLine && whole.length > 2) sample('mirror', whole[0], whole[1], whole.at(-2), whole.at(-1));
    };
    for (const [a, b, spread, tips] of segsShown) {
      if (G.deep) { layDeep(a, b, spread, tips); continue; }
      if (isRadial && (tips || a[2] > zRim || b[2] > zRim)) { layRadial(a, b, spread, tips); continue; }
      if (!isUhp && spread !== undefined && 4 * chartScale * spread <= FADE_LO) continue;
      let ax, ay, bx, by;
      if (isDisc) {
        const ka = Rpx / (1 + a[2]), kb = Rpx / (1 + b[2]);
        ax = cx + ka * a[0]; ay = cy - ka * a[1];
        bx = cx + kb * b[0]; by = cy - kb * b[1];
      } else {
        projectInto(G, a, _proj); ax = _proj[0]; ay = _proj[1];
        projectInto(G, b, _proj); bx = _proj[0]; by = _proj[1];
      }
      if (!Number.isFinite(ax + ay + bx + by)) continue;
      if (!isUhp && bothBeyond(ax, ay, bx, by, W, H)) continue;
      const hasAtInf = isUhp && tips && tips.some((T) => projectIdeal(G, T).atInf);
      // (a line has nowhere more than four times its spread to itself: one with too little is not drawn at all)
      if (!hasAtInf && spread !== undefined && 4 * chartScale * spread <= FADE_LO) continue;
      if (isUhp && !hasAtInf && bothBeyond(ax, ay, bx, by, W, H)) continue;
      p.generatorStroke = true;
      const px = Math.hypot(bx - ax, by - ay);
      if (px < 0.35) continue;
      if (sample && !p.generatorLine && px >= 24) sample('mirror', ax, ay, bx, by);
      let path = tips ? fanOf(tips[0]) : plain, next = tips && tips.length > 1 ? fanOf(tips[1]) : null, laid = false;
      if (next === path) next = null;
      path.moveTo(ax, ay);
      if ((!isKlein && px > 9) || (isKlein && next)) {
        let n0 = a[1] * b[2] - a[2] * b[1], n1 = a[2] * b[0] - a[0] * b[2], n2 = -(a[0] * b[1] - a[1] * b[0]);
        const nn = Math.sqrt(n0 * n0 + n1 * n1 - n2 * n2);
        if (nn > 0) {
          n0 /= nn; n1 /= nn; n2 /= nn;
          const w = Math.sqrt(1 + n2 * n2), p0 = [(n2 * n0) / w, (n2 * n1) / w, w], v = [n1 * p0[2] - n2 * p0[1], n2 * p0[0] - n0 * p0[2], -(n0 * p0[1] - n1 * p0[0])];
          const sa = Math.tanh(Math.asinh(a[0] * v[0] + a[1] * v[1] - a[2] * v[2]) / 2), sb = Math.tanh(Math.asinh(b[0] * v[0] + b[1] * v[1] - b[2] * v[2]) / 2), N = isKlein ? 1 : Math.max(2, Math.min(fastLod ? 12 : 48, Math.ceil(px / (fastLod ? 16 : 8))));
          let part = 2;
          if (next) {
            const A = tips[0], B = tips[1], cA = p0[2] * A[2] - p0[0] * A[0] - p0[1] * A[1], cB = p0[2] * B[2] - p0[0] * B[0] - p0[1] * B[1];
            part = Math.tanh(0.25 * Math.log(sb > sa ? cB / cA : cA / cB));
            if (!((part - sa) * (sb - sa) > 0 && (sb - part) * (sb - sa) > 0)) part = (sa + sb) / 2;
          }
          // (in the disc and in the half-plane the stretch is an arc of a circle, and is laid as that arc: in one
          // piece or, where one corner's fade hands over to the other's, in two. See arcOn. Until Thu 3 Dec 2026 it
          // was straight pieces 8 px long, 16 px while the picture moved, and never fewer than two: a short stretch
          // showed as a corner.)
          const circ = isKlein || isBand || isRadial || !Number.isFinite(ax + ay + bx + by) ? null : circleOf(G, isUhp, cx, cy, Rpx, n0, n1, n2);
          const segPt = (s) => {
            const q = 1 - s * s, ch = (1 + s * s) / q, sh = (2 * s) / q;
            const qx = p0[0] * ch + v[0] * sh, qy = p0[1] * ch + v[1] * sh, qz = p0[2] * ch + v[2] * sh;
            if (isDisc) { const kk = Rpx / (1 + qz); return [cx + kk * qx, cy - kk * qy]; }
            _projV[0] = qx; _projV[1] = qy; _projV[2] = qz; projectInto(G, _projV, _proj);
            return [_proj[0], _proj[1]];
          };
          if (circ) {
            let fx = ax, fy = ay;
            if (next) {
              const [pxp, pyp] = segPt(part);
              if (Number.isFinite(pxp + pyp)) { arcOn(path, fx, fy, pxp, pyp, circ.x, circ.y, circ.r); path = next; next = null; path.moveTo(pxp, pyp); fx = pxp; fy = pyp; }
            }
            if (!next) { arcOn(path, fx, fy, bx, by, circ.x, circ.y, circ.r); laid = true; }
          } else for (let i = 1; i <= N; i++) {
            const at = i < N ? sa + ((sb - sa) * i) / N : sb;
            if (next && (at - part) * (sb - sa) >= 0) {
              const [pxp, pyp] = segPt(part);
              path.lineTo(pxp, pyp);
              path = next; next = null; path.moveTo(pxp, pyp);
            }
            if (i === N) break;
            const [pxa, pya] = segPt(at);
            path.lineTo(pxa, pya);
          }
        }
      }
      if (laid) continue;
      if (next) { const x = (ax + bx) / 2, y = (ay + by) / 2; path.lineTo(x, y); path = next; path.moveTo(x, y); }
      path.lineTo(bx, by);
    }
    ctx.strokeStyle = segInk; plain.stroke(ctx);
    if (paler) { for (let k = 1; k < STEPS; k++) { ctx.globalAlpha = k / STEPS; paler[k].stroke(ctx); } ctx.globalAlpha = 1; }
    for (const f of fans.values()) {
      const g = ctx.createRadialGradient(f.x, f.y, f.r1 * Math.sqrt(FADE_LO / FADE_HI), f.x, f.y, f.r1);
      for (const st of f.least ? fadeStops(segInk, FADE_HI / FADE_LO, f.least) : stops) g.addColorStop(st[0], st[1]);
      ctx.strokeStyle = g; f.path.stroke(ctx);
    }
  }

  // ---- what Cut would do: the arc between the two chosen, and the cut round them
  function paintPreview(ctx, p) {
    const { o, G, W, H, cx, cy, scaleE, isKlein, dark, ink } = p;
    if (!o.preview || !o.preview.a) return;
    const pv = o.preview, arcInk = pv.ok ? ink : refusedInk(dark), own = pv.ok && o.cutInk;
    const layArc = (pen) => {
      if (G && G.deep) { const on = stretchBetween(p.sight, pv.a, pv.b); if (on) layPts(pen, deepLine(G.deep, W, H, on.n, p.sight, on.s0, on.s1)); }
      else if (o.kind === 'H' && !isKlein) {
        // the geodesic from a to b
        const a = pv.a, b = pv.b, c = -(a[0] * b[0] + a[1] * b[1] - a[2] * b[2]), d = Math.acosh(Math.max(1, c)), sh = Math.sinh(d) || 1;
        // (an arc to a cusp runs on to the rim: a long way, with most of its bend near the middle of the picture)
        const N = Math.max(24, Math.min(240, Math.ceil(d * 8)));
        for (let i = 0; i <= N; i++) { const t = (i / N) * d, ka = d > 30 ? (t < d / 2 ? Math.exp(-t) : 0) : Math.sinh(d - t) / sh, kb = d > 30 ? (t > d / 2 ? Math.exp(t - d) : 0) : Math.sinh(t) / sh; _projV[0] = a[0] * ka + b[0] * kb; _projV[1] = a[1] * ka + b[1] * kb; _projV[2] = a[2] * ka + b[2] * kb; projectInto(G, _projV, _proj); if (i) pen.lineTo(_proj[0], _proj[1]); else pen.moveTo(_proj[0], _proj[1]); }
      } else {
        // (the flat plane has a scale of its own: by the disc's, until Fri 25 Dec 2026, the line on 2222 lay 21 px beside both of its points)
        for (const q of [pv.a, pv.b]) { projectPt2D(G, q, o.kind === 'H', false, cx, cy, p.Rpx, scaleE, _proj); if (q === pv.a) pen.moveTo(_proj[0], _proj[1]); else pen.lineTo(_proj[0], _proj[1]); }
      }
    };
    // (two points of order two are cut round along the very arc between them, and there it lies under the cut's dark edge. In motion both are laid as smears, one over the other, and it shone through)
    const hidden = own && o.kind === 'H' && pv.line && shutterOn(ctx) && [pv.a, pv.b].every((q) => Math.abs(mdot(unitLn(pv.line), q)) < 1e-6);
    strokeBy(ctx, [layArc], { width: 1.8, dash: [5, 4], core: hidden ? inkAt(arcInk, 0.4) : arcInk });
    const line = o.kind === 'H' ? (pv.line ? { n: pv.line } : null) : (pv.p ? { p: pv.p, t: pv.t } : null);
    if (line) {
      // the cut itself: in the colour of the button that makes it (his ask, Mon 30 Nov 2026: "use different colors
      // for the dashed line connecting the two points I selected and the cut that separates them. Use the same color
      // for the dashed line of the cut and the button which says Cut"); the arc between the two stays in ink
      const layCut = (pen) => {
        if (o.kind === 'H') traceHypLine(pen, line.n, p);
        else { const big = Math.hypot(W, H) / scaleE; pen.moveTo(cx + scaleE * (line.p[0] - line.t[0] * big), cy - scaleE * (line.p[1] - line.t[1] * big)); pen.lineTo(cx + scaleE * (line.p[0] + line.t[0] * big), cy - scaleE * (line.p[1] + line.t[1] * big)); }
      };
      strokeBy(ctx, [layCut], { width: 2.6, dash: [7, 5], from: o.kind === 'H' ? null : [cx + scaleE * line.p[0], cy - scaleE * line.p[1]], core: own || arcInk, ...(own && { edge: 2.4, halo: underCutInk(dark) }) });
    }
  }

  // ---- names, where there is room for them. A name stands on ONE copy of its feature and rides with it while the
  // pattern moves; when the pattern rests the names are picked anew, as a fresh page shows them (see `tags` in
  // disc.js): a name whose copy is still the one stays as it is, another comes up where it belongs, the old one goes.
  function paintNames(ctx, p, funnelArt, ideal) {
    const { o, G, W, H, cx, cy, Rpx, scaleE, baseS, baseR, isUhp, isBand, isKlein, isRadial, isDisc, ink, over, fastLod, marksOff, sc, n, byF, selC, tags } = p;
    if (!o.names) return;
    const ords = o.orders || null, big = o.mark || null, most = markMost(W, H), kRef = markRefScale(o.kind === 'H' ? 'H' : 'E', G, scaleE);
    /**
     * How high the name of the feature f stands whose point is at the height y, where the picture has k px to the unit: over the mark that is drawn there, and with it inside of the picture, over the mark at the last, until the point itself goes out
     * of it. With no mark drawn it goes as its point does (or it would stand still by the pane's top while all under it is zoomed: found Mon 28 Dec 2026 by the check of his note of 11 Dec, 22:04).
     */
    const heightOf = (f, y, k) => {
      const unit = (o.markUnit && o.markUnit[f]) || MARK_UNIT, isBig = !!(big && big.has(f));
      const r = marksOff && !isBig && !selC.has(f) ? 0 : (isBig ? largeMarkSize(k, kRef, unit, most) : plainMarkSize(k, kRef, unit, big, most)).r;
      const up = Math.max(over ? 19 : 0, nameAbove(ords ? ords[f] : 0, r));
      return r > 0 ? Math.max(11 + Math.min(0, y), y - up) : y - up;
    };
    const nowT = performance.now(), dt = tags.at ? Math.min(64, Math.max(0, nowT - tags.at)) : 0, hyp = o.kind === 'H';
    tags.at = nowT;
    const FONT = '600 13px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.font = FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const rest = o.rest === undefined ? true : !!o.rest;
    const needPick = tags.fresh || tags.force || (rest && !tags.picked);
    const freezeTags = (fastLod || o.carryNames) && !needPick;
    tags.carried = freezeTags ? tags.carried + 1 : 0;
    if (!freezeTags) {
      // Every tag finds its copy again before picking or riding.
      for (const t of tags.list) {
        t.c = null;
        if (t.kind === 'p') {
          let near = Infinity;
          for (const c of byF[t.f] || []) { if (c.cusp) continue; const w = hyp ? t.v[2] * c.p[2] - t.v[0] * c.p[0] - t.v[1] * c.p[1] : 1 + Math.hypot(t.v[0] - c.p[0], t.v[1] - c.p[1]); if (w < near) { near = w; t.c = c; } }
          if (!(near < (hyp ? TAG_NEAR_H : 1 + TAG_NEAR_E))) t.c = null;
        } else if (t.kind === 'x') {
          let near = 0.02;
          for (const c of ideal) { if (c.f !== t.f) continue; const d = Math.abs(c.X[0] / c.X[2] - t.v[0] / t.v[2]) + Math.abs(c.X[1] / c.X[2] - t.v[1] / t.v[2]); if (d < near && Math.abs(Math.log(c.X[2] / t.v[2])) < 0.7) { near = d; t.c = c; } }
        } else {
          const g = funnelArt.get(t.f), q = g && g.best;
          if (q && Math.abs(q.n[0] - t.v[0]) + Math.abs(q.n[1] - t.v[1]) + Math.abs(q.n[2] - t.v[2]) < 1e-3 * (1 + Math.abs(q.n[2]))) t.c = q;
        }
      }
      tags.list = tags.list.filter((t) => t.c);
      if (needPick) {
        const nearest = new Array(n).fill(null), about = hyp ? aboutMiddle(G, W, H) : null;
        const sooner = (a, b) => (Math.abs(a[1] - b[1]) > 1e-6 * (1 + a[2]) ? a[1] > b[1] : a[0] < b[0]);
        for (const c of sc.cones) { if (c.cusp) continue; const q = about ? apply(about.to, c.p) : c.p, d = hyp ? q[2] : Math.hypot(q[0], q[1]), was = nearest[c.f]; if (!was || d < was.d - 1e-7 * (1 + d) || (Math.abs(d - was.d) <= 1e-7 * (1 + d) && sooner(q, was.q))) nearest[c.f] = { c, d, q }; }
        const best = new Map();
        if (about) {
          for (const c of ideal) { const z = apply(about.to, c.X)[2], was = best.get(c.f); if (!was || z < was.z) best.set(c.f, { c, z }); }
          for (const [f, entry] of best) best.set(f, entry.c);
        } else if (isUhp || isBand) {
          const uhpScore = (c) => {
            const pt = projectIdeal(G, c.X);
            if (pt.atInf) return (pt.y >= 16 && pt.y <= G.y0 - 8 ? 1e9 : 1e6) - Math.abs(pt.y - (G.y0 - G.S));
            // (a name stands at the cusp's own point: one that lies farther beside the picture is listed for its stone's disc alone, pattern.js, windowOf)
            const [at, end] = isBand && G.upright ? [pt.y, H] : [pt.x, W];
            return (pt.x >= -pt.rad && pt.x <= W + pt.rad && at >= -36 && at <= end + 36 ? 0 : -1e5) + pt.rad;
          };
          for (const c of ideal) { const s = uhpScore(c), was = best.get(c.f); if (!was || s > was.s + 1e-7 * (1 + Math.abs(s))) best.set(c.f, { c, s }); }
          for (const [f, entry] of best) best.set(f, entry.c);
        } else {
          for (const c of ideal) { const was = best.get(c.f), z = c.X[2]; if (!was || z < was.X[2] * (1 - 1e-7) || (z <= was.X[2] * (1 + 1e-7) && (Math.abs(c.X[1] / z - was.X[1] / was.X[2]) > 1e-6 ? c.X[1] / z > was.X[1] / was.X[2] : c.X[0] / z < was.X[0] / was.X[2]))) best.set(c.f, c); }
        }
        const want = [];
        for (const nc of nearest) if (nc && o.names[nc.c.f] && !funnelArt.has(nc.c.f)) want.push(['p', nc.c.f, nc.c, nc.c.p]);
        for (const [f, c] of best) if (o.names[f]) want.push(['x', f, c, c.X]);
        for (const [f, g] of funnelArt) if (o.names[f] && g.best) want.push(['n', f, g.best, g.best.n]);
        for (const t of tags.list) t.goal = 0;
        for (const [kind, f, c, v] of want) {
          let t = tags.list.find((q) => q.kind === kind && q.f === f && q.c === c);
          if (!t) tags.list.push((t = { kind, f, c, v: v.slice(), a: 0, goal: 1, x: 0, y: 0, seen: 0 }));
          t.goal = 1;
        }
        if (tags.fresh || tags.force || calmNames) for (const t of tags.list) t.a = t.goal;
        tags.fresh = false; tags.force = false; tags.picked = true;
      }
    }
    // (nameLook: the page's theme and the features' colours, told where the print and its ground have two tones of their own, as the commas past 16 times: the names look there as they do over the commas' pane)
    const { dark: night, colors } = o.nameLook ?? o, plate = plateInk(!!night), chosen = o.nameLook ? themeOf(!!night).ink : ink;
    // (`v`: the vertex of the feature that the name goes with. A cusp's and a funnel's stand by no point of the picture, and go from where they stood in the last one, `was`; or are there anew, where another copy of a funnel is the largest now)
    const names = [], put = (t, x, y, room, v = null) => {
      const was = t.was > 0.004 && Math.hypot(t.x - x, t.y - y) < 0.2 * Math.min(W, H) ? [t.x - x, t.y - y] : [0, 0];
      t.x = x; t.y = y; t.seen = t.a * room;
      names.push({ f: t.f, text: o.names[t.f], x, y, color: selC.has(t.f) ? chosen : colors[t.f], alpha: t.seen, v: v || Object.assign([x, y], { back: was }) });
    };
    const k0 = !hyp ? 1 : isUhp || isBand ? 0.14 * baseS : 0.07 * baseR;
    for (const t of tags.list) {
      if (!freezeTags) {
        if (t.a < t.goal) t.a = Math.min(t.goal, t.a + dt / TAG_IN); else if (t.a > t.goal) t.a = Math.max(t.goal, t.a - dt / TAG_OUT);
      }
      const c = t.c;
      t.was = t.seen; t.seen = 0;
      if (!o.names[t.f]) continue;
      if (t.kind === 'p') {
        const vp = freezeTags ? t.v : (c ? (t.v = [c.p[0], c.p[1], c.p[2]]) : t.v);
        if (!vp) continue;
        projectPt2D(G, vp, hyp, isDisc, cx, cy, Rpx, scaleE, _proj);
        const px = _proj[0], py = _proj[1], k = _proj[2];
        const y = heightOf(t.f, py, k);
        // (over the top it goes when all of it is out, its pill 18 px high. By where its point was it went at once, whole, since it stands inside of the picture there with its mark)
        if (G.deep ? px < -20 || px > W + 20 || y < -9 || py > H + 20 : (isUhp || isBand) && (px < (isBand && G.upright ? G.xLeft + 8 : -20) || px > (isBand && G.upright ? G.xRight - 8 : W + 20) || (isBand && !G.upright ? py < G.yTop + 8 : y < -9) || py > (isBand && G.upright ? H - 8 : G.y0 - 4))) continue;
        put(t, px, y, clamp01((k - k0) / (0.3 * k0)), [px, py, vp]);
      } else if (t.kind === 'x') {
        const vx = freezeTags ? t.v : (c ? (t.v = [c.X[0], c.X[1], c.X[2]]) : t.v);
        if (!vx) continue;
        if (G.deep) {
          // (its own camera: in the middle of the horocycle's disc, as in each chart; at the half-plane's point at infinity over the horocycle)
          const pt = projectIdeal(G, vx);
          if (pt.atInf) put(t, G.cx, Math.max(24, pt.y - 24), pt.y >= 12 && pt.y <= H + 24 ? 1 : 0);
          else put(t, pt.x + pt.rad * pt.inward[0], pt.y + pt.rad * pt.inward[1], clamp01((pt.rad - 15) / 5));
        } else if (isUhp || isBand) {
          const pt = projectIdeal(G, vx);
          if (pt.atInf) {
            const ly = Math.max(24, Math.min(G.y0 - 22, pt.y - 24));
            put(t, G.cx, ly, pt.y >= 12 && pt.y <= G.y0 - 8 ? 1 : 0);
          } else if (isBand && G.upright) {
            if (pt.y >= -pt.rad && pt.y <= H + pt.rad) {
              put(t, pt.up > 0 ? G.xLeft + pt.rad : G.xRight - pt.rad, pt.y, clamp01((pt.rad - 15) / 5));
            }
          } else if (pt.x >= -pt.rad && pt.x <= W + pt.rad) {
            put(t, pt.x, isBand && pt.up > 0 ? G.yTop + pt.rad : G.y0 - pt.rad, clamp01((pt.rad - 15) / 5));
          }
        } else if (isRadial) {
          // (a radial view: in the middle of what the cusp's horodisc takes of the radius, as in the disc)
          const pt = projectIdeal(G, vx), rc = 1 - pt.rad / Rpx, dl = Math.hypot(vx[0], vx[1]) || 1;
          put(t, cx + (Rpx * rc * vx[0]) / dl, cy - (Rpx * rc * vx[1]) / dl, clamp01((pt.rad - 15) / 5));
        } else {
          // (Klein's disc has at the height z² what the other has at z)
          const z = isKlein ? vx[2] * vx[2] : vx[2], r0 = (z - 1) / (z + 1), rad = (Rpx * (1 - r0)) / 2, dl = Math.hypot(vx[0], vx[1]) || 1, rc = (1 + r0) / 2;
          put(t, cx + (Rpx * rc * vx[0]) / dl, cy - (Rpx * rc * vx[1]) / dl, clamp01((rad - 15) / 5));
        }
      } else if (c) {
        // an open funnel's name: in its largest copy, a little beyond the cuff, where the middle's foot on it is
        t.v = [c.n[0], c.n[1], c.n[2]];
        if (c.near[2] < 0 && !c.openInf && c.rho < 60) continue;
        const d = FUNNEL_NAME_AT;
        _projV[0] = c.foot[0] * Math.cosh(d) - c.n[0] * Math.sinh(d);
        _projV[1] = c.foot[1] * Math.cosh(d) - c.n[1] * Math.sinh(d);
        _projV[2] = c.foot[2] * Math.cosh(d) - c.n[2] * Math.sinh(d);
        projectInto(G, _projV, _proj);
        const fx = _proj[0], fy = _proj[1];
        if (G.deep ? fx < 10 || fx > W - 10 || fy < 14 || fy > H - 10 : (isUhp || isBand) && (fx < (isBand && G.upright ? G.xLeft + 10 : 10) || fx > (isBand && G.upright ? G.xRight - 10 : W - 10) || fy < (isBand && !G.upright ? G.yTop + 10 : 14) || fy > (isBand && G.upright ? H - 10 : G.y0 - 10))) continue;
        put(t, fx, fy, 1);
      }
    }
    drawNames(ctx, names, plate, textWidths);
    if (!freezeTags) tags.list = tags.list.filter((t) => t.a > 0 || t.goal > 0);
  }

  /** The arrows of the turns about the cusps, [{ x, y, ix, iy, rad, alpha, v }…]: an arc beside the dot, and a head at its end. In motion each is its own smear: there are some thirty of them, for the many small cusps by the rim have none. */
  function paintCuspArrows(ctx, list, ink, most) {
    const shut = shutterOn(ctx), size = CUSP_ARROW * most, pen = 0.23 * most, steps = inSteps(() => ({ arcs: new Path2D(), heads: new Path2D() }));
    if (!shut) for (const { x, y, ix, iy, rad, alpha } of list) { const { arcs, heads } = steps.of(alpha); traceCuspArrow(arcs, heads, x, y, ix, iy, rad, { most, size }); }
    else {
      const core = inkAt(ink, 0.82), turns = list.map(({ x, y, ix, iy, rad, alpha, v }) => { const a = cuspArcParams(x, y, ix, iy, rad, most); return { v, alpha, a, polys: () => arrowHeadHalves(a.tipX, a.tipY, a.ux, a.uy, size) }; });
      const arcs = turns.map(({ a, v, alpha }) => ({ rows: cameBy(rowsBy((pen) => pen.arc(a.cx, a.cy, a.hR, a.a0, a.a1), 0.2), v.back), alpha }));
      for (const { rows, alpha } of shut.lines(ctx, arcs, { width: pen, edge: 0, core })) for (const row of rows) layPts(steps.of(alpha).arcs, row);
      for (const { a, alpha } of shut.shapes(ctx, turns, { edge: 0, core })) arrowHeadPath(steps.of(alpha).heads, a.tipX, a.tipY, a.ux, a.uy, size);
    }
    ctx.lineWidth = pen; ctx.strokeStyle = ctx.fillStyle = ink;
    steps.each(({ arcs, heads }, k) => { ctx.globalAlpha = 0.82 * k; ctx.stroke(arcs); ctx.fill(heads); });
    ctx.globalAlpha = 1;
  }

  function paintRimAndCusps(ctx, p, ideal) {
    const { o, G, W, H, cx, cy, Rpx, isUhp, isBand, dark, over } = p;
    ctx.restore();
    if (o.kind === 'H' && !over && G?.deep) strokeDeepRim(ctx, G, 1.2, dark);
    else if (o.kind === 'H' && !over && !isStripGeom(G)) { strokeRim(ctx, cx, cy, Rpx, 1.2, dark, isUhp, G.y0, W, isBand, G.yTop, !!(G && G.upright), G.xLeft, G.xRight, H); strokeHole(ctx, G, 1.2, dark); }
    paintCusps(ctx, p, ideal);
  }

  /**
   * The marks of the cusps `ideal`, [{ f, X }]: for each whose horocycle is a few pixels across a dot on the rim, with an arc that turns about it, and lit when chosen. They are the pane's own over every
   * painter's picture, and so one mark in all the prints. Until Mon 28 Dec 2026 each painter had its own: the strands' was cut off at the rim that it stands on, by half in the Quotient, and to three slivers in the
   * Weave; the folding painter had it in its picture of one piece, where it grew with that up the cusp, to three times its size in Voronoi and in the Pebbles. p: the picture's chart as the painters here have it, and what is chosen.
   */
  function paintCusps(ctx, p, ideal) {
    const { G, W, H, cx, cy, dark, ink, over, marksOff, selC } = p, most = markMost(W, H), out = CUSP_REACH * most;
    if (ideal.length) {
      const shut = shutterOn(ctx), lit = [], dots = [], arrows = [];
      for (const c of ideal) {
        const on = selC.has(c.f);
        const pt = projectIdeal(G, c.X);
        if (pt.atInf || pt.rad < CUSP_LEAST || pt.x < -out || pt.x > W + out || pt.y < -out || pt.y > H + out) continue;
        if (marksOff && !on) continue;
        cuspInward(G, pt, cx, cy, _proj);
        const r = cuspDot(pt.rad, most), [ix, iy] = _proj, off = cuspStandsIn(G, pt, ix, iy, r), x = pt.x + off * ix, y = pt.y + off * iy;
        // (over a picture in motion: it goes along the rim, from where its cusp was)
        const v = shut && Object.assign([x, y], { back: shut.back((G, M) => { const q = projectIdeal(G, M ? apply(M, c.X) : c.X); return q.atInf ? [x, y] : [q.x + off * ix, q.y + off * iy]; }) });
        // (in motion as at rest by sixteenths. A slow thing has a height of its smear for each strength (smear.js, heightsOf), and every arrow by the rim has its own: forty of them were laid at forty heights each, half of the script of a picture of 23∞ under Play)
        const dot = on ? 1 : sixteenth(cuspDotIn(pt.rad)), arrow = marksOff || over ? 0 : sixteenth(cuspArrowIn(pt.rad));
        if (on) lit.push({ x, y, r: r + markGlow(r, most) / 2, alpha: 1, v });
        if (dot > 0) dots.push({ x, y, r, alpha: dot, v });
        if (arrow > 0) arrows.push({ x, y, ix, iy, rad: pt.rad, alpha: arrow, v });
      }
      const lay = (list, ink) => {
        const steps = inSteps(() => new Path2D());
        // (in motion the smallest and the largest go as specks, for each of the two is of one size, and those between them, which grow, as their own smears: a speck's size goes by half a px, and under a zoom one or another leapt by that in every picture)
        const grows = (m) => m.r > cuspDot(0, most) && m.r < cuspDot(Infinity, most), stand = !shut ? list : [...shut.specks(ctx, list.filter((m) => !grows(m)), { core: ink }), ...shut.shapes(ctx, list.filter(grows).map((m) => ({ m, v: m.v, alpha: m.alpha, dot: m })), { edge: 0, core: ink }).map((t) => t.m)];
        for (const { x, y, r, alpha } of stand) { const path = steps.of(alpha); path.moveTo(x + r, y); path.arc(x, y, r, 0, TAU); }
        ctx.fillStyle = ink;
        steps.each((path, k) => { ctx.globalAlpha = k; ctx.fill(path); });
        ctx.globalAlpha = 1;
      };
      lay(lit, markGlowInk(dark)); lay(dots, ink);
      if (dots.length) {
        if (arrows.length) paintCuspArrows(ctx, arrows, ink, most);
        p.generatorStroke = true;
        // Cusp dots are added after the shutter on the stationary rim.
        // Keep a mixed pass in the sharp count while any escape it.
        if (!shut) p.marksExposed = false;
      }
    }
  }

  // ---- the ground, as the card's painter has it: a visit's first pictures are this canvas's, and nothing is to change over as that one's come
  const inkOf = (rgb) => `rgb(${rgb.map((v) => Math.round(255 * v)).join(',')})`;
  /** The page's; or, of a print that is laid by tiles, their mean, wherever they end in pieces too small to be told apart. */
  function groundOf(p) {
    const { o, W, H, isUhp, isBand, dark, edge, marksOff, segsShown, RIB, zoom } = p;
    const mean = o.kind === 'H' && o.collar && o.collar.byTile ? tileGround({ collar: o.collar, model: o.model, isUhp, isBand, drawLines: !marksOff, segs: segsShown, mirrorInk: o.mirrorInk, dark, most: markMost(W, H), lineRoom: lineRoom(o.model), ribbon: RIB, zWmax: Math.max(1, zoom), edgeRgb: parseHexRgb(edge) }, (poly, most) => (poly.wmax || 11) * most) : null;
    return mean ? hexOfRgb(mean) : p.ground;
  }
  /** By the disc's rim the light of the copies that the list leaves out (chain-gl-rim.js). Has it any there? */
  function paintRimLight(ctx, { o, G, cx, cy, Rpx, isDisc, RIB, ground, edge }) {
    const ring = o.kind === 'H' && isDisc && o.model ? rimRing({ collar: o.collar, commas: o.commas, weave: o.weave, colors: o.colors, ribbon: RIB, edgeRgb: parseHexRgb(edge), gRgb: parseHexRgb(ground), model: o.model, isDisc, G, sceneR: o.sceneR || 0 }) : null;
    if (!ring) return false;
    const [[from]] = ring, light = ctx.createRadialGradient(cx, cy, from * Rpx, cx, cy, Rpx);
    for (const [r, rgb] of ring) light.addColorStop((r - from) / (1 - from), inkOf(rgb));
    ctx.fillStyle = light; ctx.beginPath(); ctx.arc(cx, cy, Rpx, 0, TAU); ctx.arc(cx, cy, from * Rpx, TAU, 0, true); ctx.fill();
    return true;
  }
  /**
   * Where the list ends the strands' painter lets the copies go by and by, over the ground (chain-gl-insts.js, fadeZ): here that is laid over them. The folding painter has its picture to the rim. (Until Thu 31 Dec 2026 the soft disc of the first
   * pictures had a ragged edge, up to 10 px farther out than the card's.) again(): lays there once more what goes to the rim all the same (goesToRim).
   */
  function paintListEnd(ctx, { G, cx, cy, Rpx, isKlein, isRadial }, ground, ends, again) {
    const at = (z) => (isRadial ? radialR(G.rk, G.ra, Math.acosh(z)) : isKlein ? Math.sqrt(1 - 1 / (z * z)) : Math.sqrt((z - 1) / (z + 1))), [from, to] = ends.map(at), [r, g, b] = parseHexRgb(ground).map((v) => Math.round(255 * v));
    if (!(from < 1)) return;
    const over = ctx.createRadialGradient(cx, cy, from * Rpx, cx, cy, to * Rpx), ring = () => { ctx.beginPath(); ctx.arc(cx, cy, Rpx, 0, TAU); ctx.arc(cx, cy, from * Rpx, TAU, 0, true); };
    for (let i = 0; i <= 8; i++) { const t = i / 8; over.addColorStop(Math.max(0, Math.min(1, (at(ends[0] + (ends[1] - ends[0]) * t) - from) / Math.max(1e-6, to - from))), `rgba(${r},${g},${b},${(t * t * (3 - 2 * t)).toFixed(4)})`); }
    ctx.fillStyle = over; ring(); ctx.fill();
    if (again) { ctx.save(); ring(); ctx.clip(); again(); ctx.restore(); }
  }

  /**
   * Paint all hyperbolic/Euclidean pattern layers (inside clip) onto `ctx`.
   * Leaves `ctx` saved & clipped so either blur handover or `paintOverlay` closes it cleanly.
   */
  function paintPattern(ctx, p) {
    const { o, G, W, H, isFluid, over, usedGL } = p, deep = G && G.deep;
    p.sight = deep ? deepSight(deep, W, H) : null;
    ctx.save();
    layPlane(ctx, p);
    const bare = over || usedGL || isFluid ? '' : groundOf(p);
    if (bare) { ctx.fillStyle = bare; ctx.fill(); }
    ctx.clip();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    // (a print is what has a list, and an end of it. A surface with no Kagome has bare ground there, and the tint of its open funnels, for good, and the canvas keeps that)
    const isPrinted = !!((o.collar && o.collar.length) || (o.weave && o.weave.length) || (o.commas && o.commas.polys && o.commas.polys.some((figures) => figures && figures.length)));
    const ends = bare && isPrinted && !paintRimLight(ctx, p) && o.kind === 'H' && !o.folds && !deep && !isRingGeom(G) ? fadeZ(G, o.sceneR || 0) : null;

    const funnelArt = paintFunnels(ctx, p);
    paintFriezeTint(ctx, p);
    // (past 16 times each point goes through the camera's own projection, as in a radial view, whatever the chart is: by the charts' own formulas a print stood at other places than the card has it. The weaves know those alone,
    // and are the card's there)
    const laid = deep ? { ...p, isUhp: false, isBand: false, isKlein: false, isDisc: false, isRadial: true } : p, outlineFirst = outlinesFirst(o.collar), toRim = ends && !outlineFirst ? [] : null;
    if (outlineFirst) paintCollars(ctx, laid);
    paintCommas(ctx, laid);
    if (!deep) paintWeave(ctx, p);
    if (!outlineFirst) paintCollars(ctx, laid, toRim);
    if (ends) paintListEnd(ctx, p, bare, ends, toRim?.length ? () => toRim.forEach((tiers) => paintCollarTiers(ctx, ...tiers)) : null);
    paintCuspEnds(ctx, p);
    // (the marks last, as every painter has them: a corner's lies whole where its mirrors cross)
    paintFunnelCuffs(ctx, p, funnelArt);
    paintLinesAndRungs(ctx, p);
    paintCones(ctx, p);
    return funnelArt;
  }

  /**
   * Paint unblurred UI overlay layers (cut preview, feature names/tags), restore clip,
   * and draw the outer rim and ideal cusp dots.
   */
  function paintOverlay(ctx, p, funnelArt) {
    const ideal = p.o.kind === 'H' && p.sc.ideal ? p.sc.ideal : [];
    paintPreview(ctx, p);
    p.o.beforeNames?.(ctx.canvas);
    paintNames(ctx, p, funnelArt, ideal);
    paintRimAndCusps(ctx, p, ideal);
    if (p.o.onGeneratorDraw && !p.usedGL && !p.over) {
      const marks = p.markStats;
      p.o.onGeneratorDraw(!!p.generatorStroke || marks.dots > 0 || Object.keys(marks.n).length > 0, p.marksExposed, p.generatorLine);
    }
  }

  return { paintPattern, paintOverlay, paintCusps };
}
