// chain-gl-lines.js — the lines as the chain renderer draws them: mirrors, glides, cuts and rungs with their dashes and
// arrows, the sides of a crown.

import { markArrowOpts, mirrorInk4, transInk4, mirrorPen, dashPen, arcPen, crowdedAt, DASH_LAP, clipSegmentRect, hypLineScreenRuns, polylineArrowPlacements, generatorLineSample, hypBasePx, hypDashSpec, hypArrowSpec, euclidDashSpec, euclidArrowSpec, euclidLineCoord, getHypLineAnchors, hypLinePhase, hypLineArrowPlacements, euclidLineArrowPlacements } from './marks.js';
import { projectInto, projectIdeal, funnelView, bandLineScale, radialRunEnd } from './chart.js';
import { goesByLine, radialAcross } from './radial-chart.js';
import { isRingGeom, lineAtTop } from './ring-chart.js';
import { projectEuclidInto, ringRadius } from './euclid-chart.js';
import { discLine } from './arcs.js';
import { deepRadius, deepSight, pointAlong, runIn, stretchBetween } from './hyp-deep-zoom.js';
import { parseCssColor } from './chain-gl-geom.js';
import { safeHexRgb } from './gl-math.js';
import { bothBeyond, GLOW_WIDE } from './paint-2d.js';
import { isChosenLine } from './scene-by-feature.js';
import { DEFAULT_RING_HALF, LINE_FLOATS, LINE_STRIP_VERTS, WEAVE_VERTS, faded, inkOf, GLIDE_E_FLUID, GLIDE_E, CROSS_H, ARC_H, ZERO4, toColor4Over, bindChartProgram, uploadSubBuf, drawConeInsts, writeConeInst, funnelSeen } from './chain-gl-insts.js';

/**
 * The end of a crown's line where it fades toward a cusp (makeTip, below), or none: into its slot of a line's record. `turn`: in a radial view, by the room that it has at each place (LINE_FS): half a turn about the corner where the line comes nearest
 * the middle, in the plane's own measure, and whether the corner lies along the line (1) or against it (-1).
 */
function writeLineTip(buf, o, rOff, lOff, tip) {
  if (tip && tip.turn > 0) {
    buf[o + rOff] = tip.turn; buf[o + rOff + 1] = tip.along; buf[o + rOff + 2] = 0; buf[o + rOff + 3] = -1;
    buf[o + lOff] = 0;
  } else if (tip && tip.r1 > 0) {
    const r0sq = tip.r0 * tip.r0, r1sq = tip.r1 * tip.r1;
    buf[o + rOff] = tip.x; buf[o + rOff + 1] = tip.y; buf[o + rOff + 2] = r0sq;
    buf[o + rOff + 3] = 1 / Math.max(1e-5, r1sq - r0sq);
    buf[o + lOff] = tip.least;
  } else {
    buf[o + rOff] = 0; buf[o + rOff + 1] = 0; buf[o + rOff + 2] = 0; buf[o + rOff + 3] = 0;
    buf[o + lOff] = 1;
  }
}

/**
 * The dashes of a line that is dashed on its surface, in the slot where a crown's line has its first tip: { x: their
 * period and y: their length, in the plane's units; z: their phase; w: css px to the unit, on the flat plane }. A dashed
 * line has no tips (chain-gl-shaders.js, `surfDash`).
 */
function writeLineDash(buf, o, dash) {
  buf[o + 16] = dash.x; buf[o + 17] = dash.y; buf[o + 18] = dash.z; buf[o + 19] = dash.w;
  buf[o + 24] = 1;
}

/** Arrowheads where `placed` puts them on a line, each of the size it was given there. */
function pushPlacedArrows(arrowInsts, placed, col) {
  for (let k = 0; k < placed.length; k++) {
    const pk = placed[k];
    arrowInsts.push({ x: pk.x, y: pk.y, r: pk.size, ang: pk.ang, col });
  }
}

/**
 * The lines of a frieze bent into a ring: one along the strip is a circle round the ring's middle, any other a curve cut
 * into chords. Returns whether a circle is among them.
 */
function layRingLines(ctx, frame, fluidRing, mirrorCol, transCol, pushLineInst) {
  const { euclidGeom: Ge, dark, sharpLinear, gRgb, gCol, lines, segs, glides, most } = frame;
  const { _pA, _pB } = ctx;
  let hasRingCircles = false;
  const ringHalf = Ge.ringHalf || DEFAULT_RING_HALF;
  const halfWMir = mirrorPen(fluidRing, most) / 2, halfWCr = dashPen(fluidRing, most) / 2, dashOn = (7 / 12) * DASH_LAP * most, dashOff = (5 / 12) * DASH_LAP * most;
  const crossColE = toColor4Over(inkOf(fluidRing ? GLIDE_E_FLUID : GLIDE_E, dark), sharpLinear, gRgb, gCol);
  const pushChord = (P, Q, halfW, col, dashOn, dashOff) => {
    projectEuclidInto(Ge, P, _pA);
    projectEuclidInto(Ge, Q, _pB);
    pushLineInst(0, 0, 0, halfW, _pA[0], _pA[1], _pB[0], _pB[1], col, dashOn, dashOff, 1, 0);
  };
  const pushRingLine = (p, t, halfW, col, dashOn, dashOff) => {
    const tl = Math.hypot(t[0], t[1]) || 1, ux = t[0] / tl, uy = t[1] / tl;
    if (Math.abs(uy) < 1e-4) {
      const r = ringRadius(Ge, p[1]);
      if (!(r >= 0.5)) return;
      let dOn = dashOn, dOff = dashOff;
      if (dOn > 0) {
        const per = dOn + dOff, circ = 2 * Math.PI * r;
        const sc = circ / (per * Math.max(1, Math.round(circ / per)));
        dOn *= sc; dOff *= sc;
      }
      pushLineInst(Ge.cx, Ge.cy, r, halfW, 0, Math.PI, 0, 0, col, dOn, dOff, 0, 0);
      pushLineInst(Ge.cx, Ge.cy, r, halfW, Math.PI, Math.PI, 0, 0, col, dOn, dOff, 0, 0);
      hasRingCircles = true;
      return;
    }
    const N = 64, big = 10;
    for (let i = 0; i < N; i++) {
      const s0 = -big + (2 * big * i) / N, s1 = -big + (2 * big * (i + 1)) / N;
      pushChord([p[0] + ux * s0, p[1] + uy * s0, 1], [p[0] + ux * s1, p[1] + uy * s1, 1], halfW, col, dashOn, dashOff);
    }
  };
  if (lines) for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l || !l.p || !l.t) continue;
    if (l.mirror) pushRingLine(l.p, l.t, halfWMir, mirrorCol, 0, 0);
    else if (l.cross) pushRingLine(l.p, l.t, halfWCr, crossColE, dashOn, dashOff);
    else if (l.trans) pushRingLine(l.p, l.t, halfWMir, transCol, 0, 0);
  }
  if (segs) for (let i = 0; i < segs.length; i++) {
    const seg = segs[i];
    if (!Array.isArray(seg) || seg.length < 2) continue;
    const a = seg[0], b = seg[1], xm = 0.5 * (a[0] + b[0]);
    if (xm < -ringHalf - 1e-6 || xm >= ringHalf - 1e-6) continue;
    if (Math.abs(a[0] - b[0]) < 1e-4) {
      pushChord(a, b, halfWMir, mirrorCol, 0, 0);
    } else {
      const N = 16;
      for (let k = 0; k < N; k++) {
        const t0 = k / N, t1 = (k + 1) / N;
        pushChord([a[0] + t0 * (b[0] - a[0]), a[1] + t0 * (b[1] - a[1]), 1], [a[0] + t1 * (b[0] - a[0]), a[1] + t1 * (b[1] - a[1]), 1], halfWMir, mirrorCol, 0, 0);
      }
    }
  }
  if (glides) for (let i = 0; i < glides.length; i++) {
    const g = glides[i];
    if (g && g.p && g.t) pushRingLine(g.p, g.t, halfWCr, crossColE, dashOn, dashOff);
  }
  return hasRingCircles;
}

/** The lines of the flat plane, each a straight one from beyond one side of the picture to beyond the other. */
function layFlatLines(frame, mirrorCol, transCol, pushLineInst, arrowInsts) {
  const { W, H, G, scaleE, dark, sharpLinear, gRgb, gCol, lines, segs, glides, pen, most, selK, hiCol } = frame, mirrorHalf = (pen * mirrorPen(false, most)) / 2, dashHalf = (pen * dashPen(false, most)) / 2;
  const big = Math.hypot(W, H) / Math.max(1e-6, scaleE) + 2;
  const halfDiag = 0.5 * Math.hypot(W, H) + 20, midX = 0.5 * W, midY = 0.5 * H;
  const crossColE = toColor4Over(inkOf(GLIDE_E, dark), sharpLinear, gRgb, gCol);
  const specE = euclidDashSpec(scaleE / Math.max(1e-6, frame.zoom || 1), false, most);
  const aSpecE = euclidArrowSpec(scaleE / Math.max(1e-6, frame.zoom || 1), 85);
  const eView = frame.view || frame.model?.st?.view || null;
  const eArrowG = { cx: G.cx, cy: G.cy, scaleE };
  /** heads: the ink of its arrowheads; null: it has none. */
  const pushInfE = (l, halfW, col, dashOn, dashOff, heads = null) => {
    const px0 = G.cx + scaleE * l.p[0], py0 = G.cy - scaleE * l.p[1];
    const tl = Math.hypot(l.t[0], l.t[1]) || 1, tx = l.t[0] / tl, ty = -l.t[1] / tl;
    if (Math.abs((px0 - midX) * (-ty) + (py0 - midY) * tx) > halfDiag) return;
    const dx = scaleE * l.t[0] * big, dy = -scaleE * l.t[1] * big;
    const ax = px0 - dx, ay = py0 - dy, bx = px0 + dx, by = py0 + dy;
    const sEndA = dashOn > 0 ? euclidLineCoord(eView, l, l.p[0] - l.t[0] * big, l.p[1] - l.t[1] * big) : 0;
    const dashTip = dashOn > 0 ? { x: specE.periodE, y: specE.dashE, z: sEndA, w: scaleE } : null;
    pushLineInst(0, 0, 0, halfW, ax, ay, bx, by, col, dashOn, dashOff, 1, 0, dashTip);
    if (heads) {
      const seg = clipSegmentRect(ax, ay, bx, by, -12, -12, W + 12, H + 12);
      if (seg) {
        pushPlacedArrows(arrowInsts, euclidLineArrowPlacements(eArrowG, eView, l, seg, aSpecE, markArrowOpts('E', G, scaleE, most, pen)), heads);
      }
    }
  };
  const pushSegE = ([a, b], halfW, col, dashOff = 0) => pushLineInst(0, 0, 0, halfW, G.cx + scaleE * a[0], G.cy - scaleE * a[1], G.cx + scaleE * b[0], G.cy - scaleE * b[1], col, 0, dashOff, 1, 0);
  // (what is chosen, a mirror's lines, its stretches on a strip or a cross-cap's glides, lies over its glow and over the others, as the 2D canvas has it, which draws the first picture of a visit: a whole line, a glide's as well, with its arrowheads. Until Tue 29 Dec 2026 a glide
  //  was in dashes here and whole there, and changed as the card's first picture came)
  const chosen = [...(lines || []).filter((l) => isChosenLine(selK, l)), ...(glides || []).filter((g) => isChosenLine(selK, g, 'cross'))].filter((l) => l.p && l.t), stretches = (segs || []).filter((sg) => isChosenLine(selK, sg, 'mirror'));
  if (lines) for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l.p || !l.t || isChosenLine(selK, l)) continue;
    if (l.mirror) pushInfE(l, mirrorHalf, mirrorCol, 0, 0);
    else if (l.cross) pushInfE(l, dashHalf, crossColE, 7 * pen, 5 * pen, crossColE);
    else if (l.trans) pushInfE(l, (pen * mirrorPen(frame.fluidMarks, most)) / 2, transCol, 0, 0, transCol);
  }
  if (segs) for (let i = 0; i < segs.length; i++) {
    const seg = segs[i];
    if (Array.isArray(seg) && seg.length >= 2 && !isChosenLine(selK, seg, 'mirror')) pushSegE(seg, mirrorHalf, mirrorCol);
  }
  if (glides) for (let i = 0; i < glides.length; i++) {
    const g = glides[i];
    if (g && g.p && g.t && !isChosenLine(selK, g, 'cross')) pushInfE(g, dashHalf, crossColE, 7 * pen, 5 * pen, crossColE);
  }
  const glowHalf = mirrorHalf + (pen * GLOW_WIDE) / 2;
  for (const l of chosen) pushInfE(l, glowHalf, hiCol, 0, WHOLE);
  for (const sg of stretches) pushSegE(sg, glowHalf, hiCol, WHOLE);
  for (const l of chosen) pushInfE(l, mirrorHalf, mirrorCol, 0, WHOLE, l.mirror ? null : crossColE);
  for (const sg of stretches) pushSegE(sg, mirrorHalf, mirrorCol, WHOLE);
}

/**
 * The hyperbolic plane's line with the unit normal n in a radial view (radial-chart.js), or its stretch from a to b, points
 * of it: how far along it the picture begins and ends to show it, counted from its point nearest the middle (LINE_VS and
 * LINE_FS draw it from the one to the other: no circle and no chord, but its own points). null where none of it is seen.
 */
function radialRun(G, n0, n1, a = null, b = null) {
  const h = Math.hypot(n0, n1), T = radialRunEnd(G, [n0, n1, 0]);
  if (!(T > 0)) return null;
  if (!a) return [-T, T];
  const at = (p) => Math.asinh((n1 * p[0] - n0 * p[1]) / h), sa = at(a), sb = at(b);
  const lo = Math.max(-T, Math.min(sa, sb)), hi = Math.min(T, Math.max(sa, sb));
  return hi > lo ? [lo, hi] : null;
}
/** Where the run [s0, s1] of that line begins and ends on the screen, CSS px: for the meter's look at one line's ink. */
function radialRunPx(G, n0, n1, n2, run, p, q) {
  const h = Math.hypot(n0, n1), at = (s, out) => {
    const ch = Math.cosh(s), sh = Math.sinh(s);
    return projectInto(G, [((n2 * n0) * ch + n1 * sh) / h, ((n2 * n1) * ch - n0 * sh) / h, h * ch], out);
  };
  at(run[0], p); at(run[1], q);
  return [p[0], p[1], q[0], q[1]];
}

const deepAt = [0, 0, 0];
/**
 * What LINE_VS and LINE_FS are handed of a line past 16 times, where the picture has the deep camera (hyp-deep-zoom.js) and the line the unit normal n in its frame, from s0 to s1 along it:
 * those two, and the line by the camera's half-plane, in two numbers told here. (Of the normal's own the card has too few digits left in the middle of the disc: at 40 times a line was
 * 4 px off.) In Klein's chart by the rim it is straight, as in the whole chart, and is told by where its two ends stand, px.
 */
function deepRecord(G, n, s0, s1) {
  if (G.deep.mode !== 3) return [s0, s1, n[2] - n[1], n[2] + n[1]];
  const a = projectInto(G, pointAlong(n, s0, deepAt), [0, 0, 0]), b = projectInto(G, pointAlong(n, s1, deepAt), [0, 0, 0]);
  return [a[0], a[1], b[0], b[1]];
}

/**
 * How much of a handle's axis is shown in a radial view, 0 to 1, by where it comes nearest the middle. Far out such a line is a
 * hairpin from the rim, and a large surface has hundreds: on oooooo they lay over the print's last fifth as one veil. So one is
 * there where a tile is 40 px wide, and gone where it is 20. (At 0.15 before the frame's sceneR a tile is 4 px wide:
 * page-scene-reach.js, radialReach. The marks over a print with a canvas of its own have no such end, and are all there.)
 */
export function axisSeen(G, sceneR, n) {
  if (!(sceneR > 0) || goesByLine(G)) return 1;
  const t = Math.max(0, Math.min(1, radialAcross(G.rk, G.ra, Math.asinh(Math.abs(n[2]))) / radialAcross(G.rk, G.ra, sceneR - 0.15) / 5 - 1));
  return t * t * (3 - 2 * t);
}

/** Where a line that is not dashed has the length of its gaps it says that it is as wide everywhere (chain-gl-shaders.js, LINE_FS): a chosen one, and an open funnel's cuff, as #c2 has them. */
const WHOLE = 1;
/** The whole lines of the hyperbolic plane, with their arrows and the funnels' cuffs'. */
function layHypLines(frame, mirrorCol, transCol, pushLineInst, arrowInsts) {
  const { W, H, G, isUhp, isBand, isKlein, isRadial, scaleE, dark, sharpLinear, gRgb, gCol, hiCol, lines, selK, useCull, pen, most } = frame;
  const halfWidth = mirrorPen(frame.fluidMarks, most) / 2;
  const crossColH = toColor4Over(inkOf(CROSS_H, dark), sharpLinear, gRgb, gCol);
  const arcColH = toColor4Over(inkOf(ARC_H, dark), sharpLinear, gRgb, gCol);
  const vTopUhp = (G.y0 + 8) / G.S;
  const baseHyp = hypBasePx(G), sight = G.deep ? deepSight(G.deep, W, H) : null;
  const hypAnchors = frame.scene && frame.model ? getHypLineAnchors(frame.scene, frame.model) : null;
  const emitHypLine = (rawN, halfW, col, dashOn, dashOff, dashTip = null) => {
    let n0 = rawN[0], n1 = rawN[1], n2 = rawN[2];
    const nn = Math.sqrt(n0 * n0 + n1 * n1 - n2 * n2);
    if (!(nn > 1e-9)) return;
    n0 /= nn; n1 /= nn; n2 /= nn;
    if (sight) {
      const run = runIn(sight, n0, n1, n2);
      if (run) pushLineInst(n0, n1, n2, halfW, ...deepRecord(G, [n0, n1, n2], ...run), col, dashOn, dashOff, 0, 1, dashTip);
      return;
    }
    if (isUhp) {
      const rx = G.cosA * n0 - G.sinA * n1, ry = G.sinA * n0 + G.cosA * n1;
      n0 = rx; n1 = ry;
      const a = n2 - n1, b = n2 + n1;
      if (Math.abs(a) <= 1e-4) {
        if (Math.abs(n0) < 1e-6) return;
        const sg = n0 >= 0 ? 1 : -1;
        const uhpX = (v) => G.cx + G.S * ((b + a * v * v) / (n0 + sg * Math.sqrt(Math.max(0, 1 - a * a * v * v))));
        pushLineInst(n0, n1, n2, halfW, uhpX(0), G.y0, uhpX(vTopUhp), G.y0 - G.S * vTopUhp, col, dashOn, dashOff, 0, 1, dashTip);
        return;
      }
      const sx = G.cx + G.S * (n0 / a), rPx = G.S / Math.abs(a);
      if (sx + rPx < -10 || sx - rPx > W + 10 || rPx < 0.4) return;
      pushLineInst(n0, n1, n2, halfW, sx + rPx, G.y0, sx - rPx, G.y0, col, dashOn, dashOff, 0, 1, dashTip);
      return;
    }
    if (isBand) {
      if (bandLineScale(G, [n0, n1, n2])) pushLineInst(-n1, n0, n2, halfW, 0, 0, 0, 0, col, dashOn, dashOff, 0, 1, dashTip);
      return;
    }
    if (isRadial) {
      // (on a tube's ring a line is told as it stands at the top, and turned from there: LINE_VS)
      const top = isRingGeom(G) ? lineAtTop(G, [n0, n1, n2]) : null, end = top && radialRunEnd(G, top.n), run = top ? [-end, end] : radialRun(G, n0, n1);
      if (top) [n0, n1, n2] = top.n;
      if (run && run[1] > 0) pushLineInst(n0, n1, n2, halfW, run[0], run[1], top ? top.turn : 0, 0, col, dashOn, dashOff, 0, 1, dashTip);
      return;
    }
    if (isKlein) {
      const h = Math.hypot(n0, n1);
      if (!(h > 1e-9)) return;
      const phi = Math.atan2(n1, n0), al = Math.acos(Math.max(-1, Math.min(1, n2 / h)));
      const ax = G.cx + G.Rpx * Math.cos(phi + al), ay = G.cy - G.Rpx * Math.sin(phi + al);
      const bx = G.cx + G.Rpx * Math.cos(phi - al), by = G.cy - G.Rpx * Math.sin(phi - al);
      if (useCull && !clipSegmentRect(ax, ay, bx, by, -16, -16, W + 16, H + 16)) return;
      pushLineInst(n0, n1, n2, halfW, ax, ay, bx, by, col, dashOn, dashOff, 0, 1, dashTip);
      return;
    }
    const L = discLine([n0, n1, n2], G.cx, G.cy, G.Rpx);
    if (!L) return;
    if (useCull) {
      if (Number.isFinite(L.R) && L.R < 1e7) {
        const px = Math.max(0, Math.min(W, L.Cx)), py = Math.max(0, Math.min(H, L.Cy));
        const fx = L.Cx < 0.5 * W ? W : 0, fy = L.Cy < 0.5 * H ? H : 0;
        if (Math.hypot(px - L.Cx, py - L.Cy) > L.R + 16 || Math.hypot(fx - L.Cx, fy - L.Cy) < L.R - 16) return;
      } else if (!clipSegmentRect(L.ax, L.ay, L.bx, L.by, -16, -16, W + 16, H + 16)) {
        return;
      }
    }
    pushLineInst(n0, n1, n2, halfW, L.ax, L.ay, L.bx, L.by, col, dashOn, dashOff, 0, 1, dashTip);
  };
  const emitDashed = (l, arc, halfW, col, dashOn) => {
    const anc = hypAnchors && hypAnchors.get(l);
    const spec = hypDashSpec(baseHyp, anc ? anc.stepL : 0, arc, most);
    const phaseH = anc ? hypLinePhase(l.n, anc.q, spec.periodH).phaseH : 0;
    emitHypLine(l.n, halfW, col, dashOn, 5, { x: spec.periodH, y: spec.dashH, z: phaseH, w: 1 });
  };

  const arrowOpts = markArrowOpts('H', G, scaleE, most, pen);
  const pushHypArrows = (item, rawN, orient, col) => {
    const anc = hypAnchors && hypAnchors.get(item);
    if (anc) {
      const aSpec = hypArrowSpec(baseHyp, anc.stepL, 85);
      const { s0 } = hypLinePhase(rawN, anc.q, aSpec.periodH);
      pushPlacedArrows(arrowInsts, hypLineArrowPlacements(G, { W, H, cx: G.cx, cy: G.cy, Rpx: G.Rpx, isUhp, isBand, isKlein }, rawN, orient, aSpec, s0, arrowOpts), col);
    } else {
      const runs = hypLineScreenRuns(G, W, H, G.cx, G.cy, G.Rpx, isUhp, isKlein, rawN, orient);
      for (let r = 0; r < runs.length; r++) {
        const placed = polylineArrowPlacements(runs[r], arrowOpts);
        for (let k = 0; k < placed.length; k++) {
          const pk = placed[k];
          const sz = arrowOpts.sizeAt(pk.x, pk.y);
          if (sz > 0) arrowInsts.push({ x: pk.x, y: pk.y, r: sz, ang: pk.ang, col });
        }
      }
    }
  };
  /** The cuffs of the open funnels with their arrows. */
  const layCuffs = () => {
    if (frame.marksOff || !frame.funnels) return;
    // (one end of a tube to both sides of its waist, as f× and f∗ have it, has one cuff there: a line in one ink, laid once as the canvas strokes it)
    const fColors = frame.colors, laidOf = frame.lineRoom === Infinity ? new Set() : null;
    for (let i = 0; i < frame.funnels.length; i++) {
      const fn = frame.funnels[i];
      funnelView(G, fn.n, G.Rpx, funnelSeen);
      if (funnelSeen[0]) continue;
      const fcRgb = safeHexRgb(fColors && fColors[fn.f], gRgb);
      // (over a print with a canvas of its own the cuff itself is a line among the marks, as the resting overlay strokes it: disc-paint-2d.js, paintFunnelCuffs)
      if (frame.fluidMarks && !laidOf?.has(fn.f)) emitHypLine(fn.n, dashPen(false, most) / 2, toColor4Over([fcRgb[0], fcRgb[1], fcRgb[2], 0.65], sharpLinear, gRgb, gCol), 0, WHOLE);
      laidOf?.add(fn.f);
      const fCol = toColor4Over([fcRgb[0], fcRgb[1], fcRgb[2], 0.9], sharpLinear, gRgb, gCol);
      pushHypArrows(fn, fn.n, fn.orient || 1, fCol);
    }
  };
  // (over a print with a canvas of its own they lie under the group's lines, as the overlay of a picture at rest has them: disc-paint-2d.js, paintFunnelCuffs before paintLinesAndRungs. Till Mon 28 Dec 2026 they came after: the waist of
  // ff, which is both, was green over the Clocks and went orange as a hand moved the picture)
  if (frame.fluidMarks) layCuffs();
  if (lines && lines.length) {
    const selList = [];
    const { sceneR } = frame, fadedTo = (k) => [transCol[0], transCol[1], transCol[2], transCol[3] * k];
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i], sel = !!((l.mirror || l.cross || l.trans) && selK && selK.has(l.c)), seen = isRadial && l.trans && !sel ? axisSeen(G, sceneR, l.n) : 1;
      if (seen < 0.02) continue;
      const axisCol = seen < 1 ? fadedTo(seen) : transCol;
      if (sel) selList.push(l);
      else if (l.mirror) emitHypLine(l.n, halfWidth, mirrorCol, 0, 0);
      else if (l.cross) emitDashed(l, false, halfWidth, crossColH, 7);
      else if (l.trans) emitHypLine(l.n, halfWidth, axisCol, 0, 0);
      else if (l.arc) emitDashed(l, true, arcPen(most) / 2, arcColH, 3);
      if (l.mirror) continue;
      if (l.cross) pushHypArrows(l, l.n, l.orient || 1, sel ? hiCol : crossColH);
      else if (l.trans) pushHypArrows(l, l.n, l.orient || 1, sel ? hiCol : axisCol);
    }
    for (let i = 0; i < selList.length; i++) {
      emitHypLine(selList[i].n, halfWidth + GLOW_WIDE / 2, hiCol, 0, WHOLE);
      emitHypLine(selList[i].n, halfWidth, selList[i].trans ? transCol : mirrorCol, 0, WHOLE);
    }
  }
  if (!frame.fluidMarks) layCuffs();
}

const endA = [0, 0, 0], endB = [0, 0, 0], tipA = { turn: 0, along: 1 }, tipB = { turn: 0, along: 1 };

/** Where the ends of the kept stretches (marks-kept.js, Stretches) stand in the picture, two numbers for each. */
function endsInPicture(ctx, G, { ends, top }) {
  if (!(ctx.endPx && ctx.endPx.length >= 2 * top)) ctx.endPx = new Float64Array(4 * top);
  const { _pA, endPx } = ctx;
  for (let i = 0; i < top; i++) {
    endA[0] = ends[3 * i]; endA[1] = ends[3 * i + 1]; endA[2] = ends[3 * i + 2];
    projectInto(G, endA, _pA);
    endPx[2 * i] = _pA[0]; endPx[2 * i + 1] = _pA[1];
  }
  return endPx;
}

/** The mirror of a crown: stretches of line from corner to corner, each fading towards the cusps it runs to (`tips`). */
function layHypSegs(ctx, frame, mirrorCol, pushLineInst) {
  const { W, H, G, isDisc, isUhp, isBand, isRadial, chartScale, segs, useCull, most } = frame;
  if (!segs || !segs.length) return;
  const { _pA, _pB } = ctx, halfWidth = mirrorPen(frame.fluidMarks, most) / 2;
  const { lo: FADE_LO, hi: FADE_HI, small: SMALL } = crowdedAt(most), FADE_LEVELS = 8, FADE_SCALE = Math.sqrt(FADE_LO / FADE_HI);
  const tipCache = new Map();
  const makeTip = (T) => {
    if (!T) return null;
    let tip = tipCache.get(T);
    if (tip !== undefined) return tip;
    const pt = projectIdeal(G, T);
    const r1 = pt.atInf ? 0 : isDisc ? Math.sqrt((4 * G.Rpx * FADE_HI) / T[2]) : Math.sqrt(4 * pt.rad * FADE_HI);
    if (r1 > SMALL) {
      const least = r1 >= 2 * SMALL ? 0 : Math.round(FADE_LEVELS * (2 - r1 / SMALL)) / FADE_LEVELS;
      tip = { atInf: false, x: pt.x, y: pt.y, r0: r1 * FADE_SCALE, r1, least };
    } else tip = { atInf: !!pt.atInf, r1: 0 };
    tipCache.set(T, tip);
    return tip;
  };
  // (a radial view keeps no angle: there is no such circle, and each place of the line is asked for its own room, radial-chart.js, radialRoom)
  const radialTip = (into, T, n0, n1, n2) => { into.turn = T[2] / (2 * Math.sqrt(1 + n2 * n2) * FADE_LO); into.along = n1 * T[0] - n0 * T[1] < 0 ? -1 : 1; return into; };
  if (G.deep) {
    // (its own camera: each stretch as far as the window shows it)
    const sight = deepSight(G.deep, W, H), radius = deepRadius(G.deep, W, H);
    for (const [a, b, spread, tips] of segs) {
      const tip0 = tips ? makeTip(tips[0]) : null, tip1 = tips && tips.length > 1 ? makeTip(tips[1]) : null;
      if (spread !== undefined && 4 * radius * spread <= FADE_LO && !(tip0?.atInf || tip1?.atInf)) continue;
      const on = stretchBetween(sight, a, b);
      if (on) pushLineInst(...on.n, halfWidth, ...deepRecord(G, on.n, on.s0, on.s1), mirrorCol, 0, 0, 1, 1, tip0, tip1);
    }
    return;
  }
  // (the kept marks tell theirs by the numbers of the two ends, and each end, where several stretches meet, is brought into the
  // picture once. One loop for them and for a list of stretches: with its body as a function that both called, WebKit's engine
  // laid *642 in 1.2 ms, not .4, for the first 700 pictures)
  const { ends, pairs, paired = 0, single = segs, length } = segs, endPx = paired ? endsInPicture(ctx, G, segs) : null;
  for (let i = 0; i < length; i++) {
    let a = endA, b = endB, thin = false, tips = null, ax, ay, bx, by;
    if (i < paired) {
      const A = pairs[2 * i], B = pairs[2 * i + 1];
      a[0] = ends[3 * A]; a[1] = ends[3 * A + 1]; a[2] = ends[3 * A + 2]; ax = endPx[2 * A]; ay = endPx[2 * A + 1];
      b[0] = ends[3 * B]; b[1] = ends[3 * B + 1]; b[2] = ends[3 * B + 2]; bx = endPx[2 * B]; by = endPx[2 * B + 1];
    } else {
      const seg = single[i - paired], spread = seg[2];
      a = seg[0]; b = seg[1]; tips = seg[3];
      // (a line has nowhere more than four times its spread to itself: one with too little is not drawn at all, nor one off
      //  the picture, but in the half-plane for those that run to the cusp at infinity)
      thin = spread !== undefined && 4 * chartScale * spread <= FADE_LO;
      if (!isUhp && thin) continue;
      projectInto(G, a, _pA);
      projectInto(G, b, _pB);
      ax = _pA[0]; ay = _pA[1]; bx = _pB[0]; by = _pB[1];
    }
    if (!Number.isFinite(ax + ay + bx + by)) continue;
    if (useCull && Math.abs(ax - bx) < 0.35 && Math.abs(ay - by) < 0.35) continue;
    // (in a radial view both ends may lie far past the rim, to one side of the window, and the line go through the middle of the picture: how far it is seen says radialRun. Until Mon 28 Dec 2026 a third of the lines about a corner of ∗∞∞∞ were left out
    // in the log view for that, and half in the equidistant one)
    const off = useCull && !isRadial && bothBeyond(ax, ay, bx, by, W, H);
    if (!isUhp && off) continue;
    const tip0 = tips && tips.length > 0 && !isRadial ? makeTip(tips[0]) : null;
    const tip1 = tips && tips.length > 1 && !isRadial ? makeTip(tips[1]) : null;
    if ((thin || off) && !((tip0 && tip0.atInf) || (tip1 && tip1.atInf))) continue;
    let n0 = a[1] * b[2] - a[2] * b[1], n1 = a[2] * b[0] - a[0] * b[2], n2 = -(a[0] * b[1] - a[1] * b[0]);
    const nn = Math.sqrt(n0 * n0 + n1 * n1 - n2 * n2);
    if (!(nn > 0)) continue;
    n0 /= nn; n1 /= nn; n2 /= nn;
    if (isUhp) {
      const rx = G.cosA * n0 - G.sinA * n1, ry = G.sinA * n0 + G.cosA * n1;
      n0 = rx; n1 = ry;
      const aU = n2 - n1;
      if (useCull && Math.abs(aU) > 1e-4) {
        const sxU = G.cx + G.S * (n0 / aU), rU = G.S / Math.abs(aU);
        if (sxU + rU < -10 || sxU - rU > W + 10 || rU < 0.3) continue;
      }
    }
    if (isBand) { const t = n0; n0 = -n1; n1 = t; }
    if (isRadial) {
      const run = radialRun(G, n0, n1, a, b);
      if (run) pushLineInst(n0, n1, n2, halfWidth, run[0], run[1], 0, 0, mirrorCol, 0, 0, 1, 1, tips ? radialTip(tipA, tips[0], n0, n1, n2) : null, tips && tips.length > 1 ? radialTip(tipB, tips[1], n0, n1, n2) : null);
      continue;
    }
    if (isUhp && Math.abs(n2 - n1) <= 1e-4 && (ay < -2000 || by < -2000)) {
      if (ay < -20 && by < -20) continue;
      if (ay < -20) { const t = (-20 - by) / (ay - by); ax = bx + t * (ax - bx); ay = -20; }
      else if (by < -20) { const t = (-20 - ay) / (by - ay); bx = ax + t * (bx - ax); by = -20; }
    }
    pushLineInst(n0, n1, n2, halfWidth, ax, ay, bx, by, mirrorCol, 0, 0, 1, 1, tip0, tip1);
  }
}

export function drawLinesLayer(ctx, frame) {
  if (!frame.drawLines) return;
  const { W, H, G, isEuclid, isEuclidRing, isFluidMarks, isKlein, isRadial, dark, sharpLinear, gRgb, gCol, mirrorInk } = frame;
  const { gl, lineP, lineVbo, lineVao, lineStripVao, lineLongVao } = ctx;

  let lineCount = 0;
  let hasRingCircles = false;
  const { laid } = frame, bent = !isEuclid && !!G.deep && G.deep.mode !== 3;   // (told by how far along itself a line runs: deepRecord)
  // (tip0, tip1: how the line fades at its two ends. Of a dashed line tip0 is its dashes, as the surface has them; without them
  // the dashes are dashOn and dashOff px along the screen)
  const pushLineInst = (n0, n1, n2, halfW, ax, ay, bx, by, col, dashOn, dashOff, isSeg, clipRim, tip0 = null, tip1 = null) => {
    ctx.ensureLineCap(lineCount + 1);
    const b = ctx.lineBuf, o = lineCount * LINE_FLOATS;
    b[o] = n0; b[o + 1] = n1; b[o + 2] = n2; b[o + 3] = halfW;
    b[o + 4] = ax; b[o + 5] = ay; b[o + 6] = bx; b[o + 7] = by;
    b[o + 8] = col[0]; b[o + 9] = col[1]; b[o + 10] = col[2]; b[o + 11] = col[3] * laid;
    b[o + 12] = dashOn; b[o + 13] = dashOff; b[o + 14] = isSeg; b[o + 15] = clipRim;
    if (dashOn > 0 && tip0) writeLineDash(b, o, tip0); else writeLineTip(b, o, 16, 24, tip0);
    writeLineTip(b, o, 20, 25, tip1);
    if ((frame.fluidMarks || (isEuclidRing && isFluidMarks)) && !frame.generatorLine && (col === mirrorCol || col === transCol)) {
      const ends = isRadial || bent ? radialRunPx(G, n0, n1, n2, [ax, ay], ctx._pA, ctx._pB) : [ax, ay, bx, by];
      frame.generatorLine = generatorLineSample(col === mirrorCol ? 'mirror' : 'translation', col,
        dark, sharpLinear, W, H, ...ends);
    }
    lineCount++;
  };

  const fluidRing = !!(isEuclidRing && (isFluidMarks || frame.fluidMarks));
  const mirrorCol = toColor4Over(parseCssColor(mirrorInk, mirrorInk4(dark, fluidRing || (frame.fluidMarks && !isEuclid))), sharpLinear, gRgb, gCol);
  const transCol = toColor4Over(transInk4(dark, frame.fluidMarks || fluidRing), sharpLinear, gRgb, gCol);
  const arrowInsts = [];

  if (isEuclidRing) hasRingCircles = layRingLines(ctx, frame, fluidRing, mirrorCol, transCol, pushLineInst);
  else if (isEuclid) layFlatLines(frame, mirrorCol, transCol, pushLineInst, arrowInsts);
  else {
    layHypLines(frame, mirrorCol, transCol, pushLineInst, arrowInsts);
    layHypSegs(ctx, frame, mirrorCol, pushLineInst);
  }

  if (lineCount || arrowInsts.length) frame.submitted = true;
  if (lineCount > 0) {
    // (a radial view bends its lines most, and has a strip of twice the pieces; and so has the deep camera, whose lines run from the rim to the rim)
    const long = isRadial || bent, useArcStrip = (!isEuclid && !isKlein) || hasRingCircles;
    uploadSubBuf(gl, lineVbo, ctx.lineBuf, lineCount * LINE_FLOATS);
    bindChartProgram(ctx, frame, lineP, long ? lineLongVao : useArcStrip ? lineStripVao : lineVao);
    if (lineP.u.uArcStrip) gl.uniform1f(lineP.u.uArcStrip, useArcStrip ? 1.0 : 0.0);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, long ? WEAVE_VERTS : useArcStrip ? LINE_STRIP_VERTS : 4, lineCount);
  }

  if (arrowInsts.length > 0) {
    ctx.ensureConeCap(arrowInsts.length);
    for (let i = 0; i < arrowInsts.length; i++) {
      const a = arrowInsts[i];
      writeConeInst(ctx.coneBuf, i, a.x, a.y, a.r, 0, faded(a.col, laid), ZERO4, -1, a.ang);
    }
    // (on the flat plane as on the plane that it is: over a print it was told there as a disc a unit of the plane wide till Mon 28 Dec 2026, and of all its arrows the card had the few in the middle, those on the disc's edge cut off)
    drawConeInsts(ctx, frame, arrowInsts.length, isEuclidRing ? 0.0 : 1.0);
  }
}
