// sphere-draw.js — 2D canvas renderers for the Stereographic chart of the sphere and for its sheets: Peirce's
// Quincuncial square, and Lee's triangle and Mercator's strip beside it (sphere-chart.js, sheetOf), which one renderer draws.
// Handles every print (Voronoi chainmail, Pebbles, Rings, Ripples, Commas, Weave, Kagome, Fluid/Jets overlay),
// mirrors, antipodal glides, crystallographic marks, ring badges, and feature pills.

import { PEIRCE_TILE, PEIRCE_PERIOD, sheetOf, sheetCopies, sheetLift, sheetNear, onKnot, projectSphereInto, markAngleSphere } from './sphere-chart.js';
import { MERC_END } from './sphere-sheet.js';
import {
  marked, isRingOrder, markBadge, markMost, markRim, nameAbove,
  MARK_FILL, MARK_REACH, MARK_SHAPE_MIN, MARK_BADGE_MIN, MARK_FADE_MULTS, markFadeBucket, markRefScale,
  mirrorInk, glideInk, dashPen, glowInk, plateInk, markInks, markGlowInk, markGlow, markShape, CHOSEN_FROM, CHOSEN_LEAST,
} from './marks.js';
import { sphereMarkAxes, rotatedAxes, appendSphereMark, appendMarkRim, layMark, globeMarkRadius, chartMarkSize, roomOnBall } from './sphere-marks.js';
import { sphereDashBucket, sphereDashSpec, traceSphereProjectedDashes, sliceLiftedPeirceDashes, stampPeirceDashes } from './sphere-dashes.js';
import { edgeInk, fillBand, featureCount, conesByFeature, collarPlaces, outlinesFirst, recordMarkStat, openChart, shutAt, strokeRim, GLOW_WIDE } from './paint-2d.js';
import { litEntries } from './scene-by-feature.js';
import { bandRadius, bodiesOf, strandCoats, weaveCoats, patchReach, PATCH_EDGE, PATCH_BODY } from './sphere-bands.js';
import { drawNames, createCopyLabelChooser } from './copy-labels.js';
import { strokeWithChart } from './pane-shutter.js';
import { add3, apply3, combine3, cross3, det3, len3, norm3, sub3, transpose3, clamp01 } from './gl-math.js';
import { calmMotion, density } from './browser.js';
import { sphereSceneWithout } from './gen-omit.js';
import { GLOBE_ID, STEREO_ID, PROJDISC_ID, LAMBERT_ID } from './chart-ids.js';
import { flatSphereDisc } from './chart-kinds.js';
import { whenEmptied } from './print-canvas.js';

// (no file of src/ takes xform3 from here since Mon 14 Dec 2026: euclid-draw.js calls gl-math.js's apply3. Only
// test/gl-math.test.js still imports the name, to hold that it is apply3; this line goes with that import)
export { apply3 as xform3 };

/**
 * The colour a figure of the sphere's commas is painted in: its own, or darkened towards the theme's edge colour.
 */
export const edgeOf = (col, isEdge, edge) => (isEdge ? edgeInk(col, edge) : col);

const TAU = 2 * Math.PI;
/** On a flat chart of the ball the marks look as they do over a fluid, under every print: so they are laid over the card's picture too (disc-paint-sphere.js, paintSphereGLOverlay). Until Sun 27 Dec 2026 they were twice as strong here, and faded as the card's painter took over. */
const AS_OVER_FLUID = true;
const _projTmp = [0, 0, 0];
const _peircePq = [0, 0];

/** The features of the ball that the scissors have chosen; and is a mirror or a cross-cap one of them? A ball has one of either at the most, and all of its lines are that one's. */
const NOT_ONE = new Set();
export const chosenOn = (o) => (o.sel && o.sel.cones) || NOT_ONE;
export const chosenLine = (o) => !!(o.sel && o.sel.cuts && o.sel.cuts.size);

/** Is it a picture of a motion, and no more than that? What lies on the ball is laid by the browser then, one call for all of a kind, and point by point where it stands. */
export const movesNow = (o) => o.rest === false;
/** How the sphere is turned in a draw. */
const viewOf = (o) => o.sphereView || (o.scene && o.scene.view) || [1, 0, 0, 0, 1, 0, 0, 0, 1];

/**
 * Collect candidates, select/track one copy per feature with hysteresis and smooth fade handoff,
 * and paint feature name pills for any spherical chart (globe, stereo, projdisc, lambert, peirce).
 */
export function paintSphereNamePills(ctx, chooser, labelTracker, {
  chart, G, W, H, cx, cy, Rpx, viewS, o, nS, selCS, dark, ink,
  byFS = null, cones = null, useViewOnRef = false, peirceCones = null, markTiles = null,
}) {
  const names = o.names;
  if (!names || !names.some(Boolean)) { chooser.clear(); return; }
  const plateS = plateInk(dark);
  ctx.font = '600 12px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const rest = o.rest === undefined ? true : !!o.rest;
  const calm = calmMotion();
  const scKey = (o.scene && o.scene.key) || (o.sphereCanonScene && o.sphereCanonScene.key) || '';
  const sessionKey = `${chart}|${scKey}|${names.join('\0')}`;
  const ox = G ? G.ox : 0, oy = G ? G.oy : 0;
  chooser.beginFrame(sessionKey, [
    viewS[0], viewS[1], viewS[2], viewS[3], viewS[4], viewS[5], viewS[6], viewS[7], viewS[8],
    ox, oy, Rpx,
  ], calm);

  const invV = useViewOnRef ? null : transpose3(viewS);
  const candsByF = Array.from({ length: nS }, () => []);
  const refR = Math.max(100, 0.5 * Math.min(W || 2 * cx, H || 2 * cy));
  const hasBox = W > 0 && H > 0;
  // (a name stands clear of its point's mark: how far over the point)
  const most = markMost(W || 2 * cx, H || 2 * cy), above = (f) => nameAbove(o.orders ? o.orders[f] : 0, o.marks === false ? 0 : chart === 'globe' ? globeMarkRadius(Rpx, most) : most);
  let maxMatchPx = 0;

  if (chart === 'globe') {
    for (let f = 0; f < nS; f++) {
      if (!names[f]) continue;
      const list = byFS ? byFS[f] : cones, up = above(f);
      if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (!c || c.f !== f || !c.p) continue;
        const p = useViewOnRef ? apply3(viewS, c.p) : c.p;
        if (p[2] <= 0.15) continue;
        const px = cx + Rpx * p[0], py = cy - Rpx * p[1] - up;
        if (hasBox && (px < 8 || px > W - 8 || py < 8 || py > H - 8)) continue;
        labelTracker?.candidate(f, px, py);
        const viewMargin = hasBox ? Math.min(px - 16, W - 16 - px, py - 18, H - 18 - py) : 100;
        const viewHealth = hasBox ? clamp01(viewMargin / 24) : 1;
        const zHealth = clamp01((p[2] - 0.15) / 0.15);
        const obj = useViewOnRef ? c.p : apply3(invV, c.p);
        candsByF[f].push({ px, py, score: p[2] * (0.2 + 0.8 * viewHealth), health: Math.min(zHealth, viewHealth), obj, v: [px, py + up, p] });
      }
    }
  } else if (sheetOf(chart)) {
    maxMatchPx = Math.max(84, 0.25 * Math.min(W, H));
    const sheet = sheetOf(chart), tiles = markTiles || sheetCopies(G, sheet.reach);
    const list = peirceCones || cones || [];
    for (let ci = 0; ci < list.length; ci++) {
      const c = list[ci];
      const f = c.f;
      if (f < 0 || f >= nS || !names[f]) continue;
      const up = above(f);
      let u0 = c.u, v0 = c.v, obj = c.obj, p = c.p;
      if (u0 === undefined || v0 === undefined) {
        if (!c.p) continue;
        p = useViewOnRef ? apply3(viewS, c.p) : c.p;
        if (!sheet.half && onKnot(chart, p, 1e-5)) continue;   // (an end of Mercator's strip is nowhere on it)
        sheet.fromBall(p, _peircePq);
        u0 = _peircePq[0]; v0 = _peircePq[1];
        obj = useViewOnRef ? c.p : apply3(invV, c.p);
      }
      for (let ti = 0; ti < tiles.length; ti++) {
        const tile = tiles[ti], s = tile.s;
        const px = G.cx + G.S * (tile.u + s * u0 + G.ox);
        const py = G.cy - G.S * (tile.v + s * v0 + G.oy);
        if (px < 24 || px > W - 24 || py < up + 14 || py > H - 20) continue;
        const pillY = py - up;
        labelTracker?.candidate(f, px, pillY);
        const viewMargin = Math.min(px - 24, W - 24 - px, py - up - 14, H - 20 - py);
        const health = clamp01(viewMargin / 32);
        const score = 1 / (1 + Math.hypot(px - cx, py - cy) / refR);
        candsByF[f].push({ px, py: pillY, score, health, obj, v: [px, py, p, s] });
      }
    }
  } else {
    const discClip = flatSphereDisc(chart), zLim = discClip ? (chart === 'lambert' ? -0.995 : -0.02) : G.zCut;
    for (let f = 0; f < nS; f++) {
      if (!names[f]) continue;
      const list = byFS ? byFS[f] : cones, up = above(f);
      if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (!c || c.f !== f || !c.p) continue;
        const p = useViewOnRef ? apply3(viewS, c.p) : c.p;
        if (p[2] < zLim) continue;
        projectSphereCompat(G, p, _projTmp);
        const px = _projTmp[0], py = _projTmp[1];
        if (discClip && (px - cx) * (px - cx) + (py - cy) * (py - cy) > (Rpx + 1) * (Rpx + 1)) continue;
        if (px < 24 || px > W - 24 || py < up + 14 || py > H - 20) continue;
        const pillY = py - up;
        labelTracker?.candidate(f, px, pillY);
        const viewMargin = Math.min(px - 24, W - 24 - px, py - up - 14, H - 20 - py);
        const viewHealth = clamp01(viewMargin / 32);
        const discHealth = discClip ? clamp01((1 - Math.hypot(px - cx, py - cy) / Math.max(1, Rpx)) / 0.16) : 1;
        const zHealth = clamp01((p[2] - zLim) / 0.15);
        const obj = useViewOnRef ? c.p : apply3(invV, c.p);
        const score = 1 / (1 + Math.hypot(px - cx, py - cy) / refR);
        candsByF[f].push({ px, py: pillY, score, health: Math.min(viewHealth, discHealth, zHealth), obj, v: [px, py, p] });
      }
    }
  }

  const shown = [];
  for (let f = 0; f < nS; f++) {
    const text = names[f];
    if (!text) continue;
    const picked = chooser.pick(f, candsByF[f], { maxMatchPx, rest, calm });
    if (picked) shown.push({ f, text, x: picked.cand.px, y: picked.cand.py, color: selCS.has(f) ? ink : (o.colors[f] || ink), alpha: picked.alpha, v: picked.cand.v });
  }
  drawNames(ctx, shown, plateS, null, labelTracker);
}

/**
 * Stroke the crisp spherical disc rim and, for the Projective disc (`projdisc`),
 * draw compact same-sense antipodal chevrons at 12 o'clock (+x) and 6 o'clock (-x).
 */
export function drawSphereDiscRim(ctx, cx, cy, Rpx, dark, antipodalArrows = false) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  strokeRim(ctx, cx, cy, Rpx, 1.3, dark);
  if (antipodalArrows) {
    const tip = 3.0;
    const back = 2.0;
    const wing = 3.2;
    strokeWithChart(ctx, (pen) => {
      // Top (12 o'clock) pointing right (+x)
      pen.moveTo(cx - back, cy - Rpx - wing);
      pen.lineTo(cx + tip, cy - Rpx);
      pen.lineTo(cx - back, cy - Rpx + wing);
      // Bottom (6 o'clock) pointing left (-x) — same sense around boundary circle
      pen.moveTo(cx + back, cy + Rpx - wing);
      pen.lineTo(cx - tip, cy + Rpx);
      pen.lineTo(cx + back, cy + Rpx + wing);
    }, 1.4, dark ? '#8ca09b' : '#566460');
  }
  ctx.restore();
}

export const projectSphereCompat = projectSphereInto;

export function sampleArcS2(q, tVec, angHalf, N = 10) {
  const pts = new Array(N + 1);
  for (let i = 0; i <= N; i++) {
    const a = -angHalf + (2 * angHalf * i) / N;
    const ca = Math.cos(a), sa = Math.sin(a);
    pts[i] = [ca * q[0] + sa * tVec[0], ca * q[1] + sa * tVec[1], ca * q[2] + sa * tVec[2]];
  }
  return pts;
}

/**
 * Resolve spherical Kagome crossings (including multi-way vertices) into over-crossing patches, as `viewS` turns them (null: as they stand).
 * `acceptQ(q)` returns truthy if `q` is visible in the current chart; `onPatch(band, q, tVec, near, bUnder, sinCross)` emits the patch.
 */
export function forEachSphereKagomePatch(bands, crossings, viewS, { bothHemispheres = false, acceptQ = null }, onPatch) {
  const viewNormals = bands.map((b) => (viewS ? norm3(apply3(viewS, b.n)) : b.n));
  const vertexDone = [];
  const signs = bothHemispheres ? [1, -1] : [1];
  for (const cr of crossings) {
    const qBase = viewS ? apply3(viewS, cr.p) : cr.p;
    for (const sgn of signs) {
      let q = [sgn * qBase[0], sgn * qBase[1], sgn * qBase[2]];
      if (!bothHemispheres && q[2] < 0) q = [-q[0], -q[1], -q[2]];
      if (acceptQ && !acceptQ(q)) continue;
      const near = [];
      for (let bi = 0; bi < bands.length; bi++) {
        const nv = viewNormals[bi];
        if (Math.abs(q[0] * nv[0] + q[1] * nv[1] + q[2] * nv[2]) < 0.045) near.push(bi);
      }
      let winBand, sinCross = 1, bUnder = null;
      if (near.length >= 3) {
        if (vertexDone.some((u) => Math.hypot(u[0] - q[0], u[1] - q[1], u[2] - q[2]) < 0.08)) continue;
        vertexDone.push(q);
        winBand = bands[near[0]];
      } else {
        if (cr.over > cr.under) continue;
        winBand = bands[cr.over];
        bUnder = bands[cr.under];
        const na = viewNormals[cr.over], nb = viewNormals[cr.under];
        const cxv = na[1] * nb[2] - na[2] * nb[1], cyv = na[2] * nb[0] - na[0] * nb[2], czv = na[0] * nb[1] - na[1] * nb[0];
        sinCross = Math.max(0.22, Math.hypot(cxv, cyv, czv));
      }
      const nv = viewNormals[winBand.index];
      const tx0 = nv[1] * q[2] - nv[2] * q[1];
      const ty0 = nv[2] * q[0] - nv[0] * q[2];
      const tz0 = nv[0] * q[1] - nv[1] * q[0];
      const tl = Math.hypot(tx0, ty0, tz0);
      if (!(tl > 1e-6)) continue;
      onPatch(winBand, q, [tx0 / tl, ty0 / tl, tz0 / tl], near.length >= 3 ? near : null, bUnder, sinCross);
    }
  }
}

/**
 * Count a mark of the sphere, and note it for laySphereMarks in `list`; each only where it is given. (most: the picture's largest mark; `area`: the area the chart leaves of a unit there)
 */
export function recordSphereMark(markStats, list, most, c, ord, px, py, r, axes, area = 1, alpha = 1) {
  const ang = axes ? Math.atan2(axes[1], axes[0]) : 0;
  // The largest visible mark is the one with the greatest projected
  // area. Use its equal-area radius for the meter and the tap probes.
  const isBadge = isRingOrder(ord) && r >= MARK_BADGE_MIN * most;
  if (markStats && (isBadge || (marked(ord) && r >= MARK_SHAPE_MIN))) recordMarkStat(markStats, ord, px, py, r * Math.sqrt(area), ang, c.corner);
  else if (markStats) markStats.dots++;
  if (list) list.push({ n: ord, x: px, y: py, r, f: c.f, axes, alpha, isBadge, lit: !!c.lit });
}

/**
 * Lay the marks of a picture of the ball (recordSphereMark): in three steps of strength, those that are lit apart, and of each first the lines round them all and then themselves; and over them the badges of the high orders. most: the picture's largest mark.
 * The line is laid as the ball has it, wide where the mark is and thin where the ball turns away, as the card's six faces have it. Under all of them lies the glow of those that are chosen, `sel`, as it does on the plane (marks.js, markGlow):
 * until Mon 28 Dec 2026 a ball said what was chosen by its name alone. In a picture that `moves` each goes by one call (sphere-marks.js, layMark).
 */
export function laySphereMarks(ctx, list, { ink, ground, dark, most, colors, sel = NOT_ONE, moves = false }) {
  if (sel.size) for (const { f, n, x, y, r, axes } of list) {
    if (!sel.has(f) || !(r >= CHOSEN_FROM * most)) continue;
    const large = Math.max(CHOSEN_LEAST * most, r);
    ctx.save(); ctx.transform(...axes, x, y); ctx.beginPath();
    if (marked(n)) markShape(ctx, n, 0, 0, large, 0); else ctx.arc(0, 0, large, 0, TAU);
    ctx.lineJoin = 'round'; ctx.lineWidth = markGlow(large, most); ctx.strokeStyle = markGlowInk(dark); ctx.stroke(); ctx.restore();
  }
  const fillAll = (some, append) => {
    if (moves) { const path = new Path2D(); for (const m of some) append(path, m, layMark); ctx.fill(path); return; }
    ctx.beginPath(); for (const m of some) append(ctx, m, appendSphereMark); ctx.fill();
  };
  for (let step = 0; step < MARK_FADE_MULTS.length; step++) for (const lit of [false, true]) {
    const some = list.filter((m) => !m.isBadge && m.lit === lit && markFadeBucket(m.alpha) === step), inks = markInks(lit, ink, dark);
    if (!some.length) continue;
    ctx.fillStyle = inks.rim; ctx.globalAlpha = MARK_FADE_MULTS[step]; fillAll(some, (path, { n, x, y, r, axes }, append) => appendMarkRim(path, n, x, y, r, axes, markRim(r, most) / 2, append));
    ctx.fillStyle = inks.ink; ctx.globalAlpha = MARK_FILL * MARK_FADE_MULTS[step]; fillAll(some, (path, { n, x, y, r, axes }, append) => append(path, n, x, y, r, axes));
    ctx.globalAlpha = 1;
  }
  for (const b of list) {
    if (!b.isBadge) continue;
    ctx.save();
    if (b.alpha < 0.99) ctx.globalAlpha = b.alpha;
    ctx.transform(...b.axes, b.x, b.y);
    markBadge(ctx, b.n, 0, 0, b.r, markInks(b.lit, (colors && colors[b.f]) || ink, dark).ink, ground);
    ctx.restore();
  }
}

/** Where the step a → b of the sphere passes the globe's limb, z = 0: on the chord, and out on the limb's circle itself. */
export const chordAtLimb = (a, b) => { const t = a[2] / (a[2] - b[2]); return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), 0]; };
export const cutAtLimb = (a, b) => { const p = chordAtLimb(a, b), l = Math.hypot(p[0], p[1]) || 1; p[0] /= l; p[1] /= l; return p; };

/** Where the step a → b of the sphere crosses the height zCut: on that circle, whose radius is rXY. */
function cutAtZ(a, b, zCut, rXY) {
  const t = (zCut - a[2]) / (b[2] - a[2]);
  const ix = a[0] + t * (b[0] - a[0]), iy = a[1] + t * (b[1] - a[1]);
  const l = Math.hypot(ix, iy) || 1;
  return [(ix / l) * rXY, (iy / l) * rXY, zCut];
}

/**
 * Clip an S^2 polyline (in view space) against `pz >= zCut`, returning contiguous runs.
 */
export function clipS2Runs(w, closed, zCut = 0) {
  const m = w.length;
  if (m < 2) return [];
  let anyIn = false, allIn = true;
  for (let i = 0; i < m; i++) {
    if (w[i][2] >= zCut) anyIn = true; else allIn = false;
  }
  if (!anyIn) return [];
  if (allIn) return [{ pts: w, closed }];
  const runs = [];
  let cur = null;
  const total = closed ? m : m - 1;
  const rXY = Math.sqrt(Math.max(0, 1 - zCut * zCut));
  for (let i = 0; i < total; i++) {
    const a = w[i], b = w[(i + 1) % m];
    const inA = a[2] >= zCut, inB = b[2] >= zCut;
    if (!inA && !inB) {
      if (cur) { runs.push({ pts: cur, closed: false }); cur = null; }
      continue;
    }
    if (inA && inB) {
      if (!cur) cur = [a];
      cur.push(b);
    } else if (!inA && inB) {
      cur = [cutAtZ(a, b, zCut, rXY), b];
    } else {
      const p1 = cutAtZ(a, b, zCut, rXY);
      if (!cur) cur = [a];
      cur.push(p1);
      runs.push({ pts: cur, closed: false });
      cur = null;
    }
  }
  if (cur && cur.length >= 2) {
    if (closed && runs.length > 0 && w[0][2] >= zCut) {
      const first = runs[0].pts;
      cur.pop();
      runs[0].pts = cur.concat(first);
    } else {
      runs.push({ pts: cur, closed: false });
    }
  }
  return runs;
}

// Subdivide long geodesic steps on S^2 (e.g. 2-point mirror segments) so curves render smoothly in conformal charts. And none is longer than an
// eighth of the way from there to the point behind, where a flat chart grows without end or goes round its whole rim: on the equal-area disc a
// line that passes near it had its two halves apart, and at a quarter a band along the rim still lay 3 px inside its arc.
function refineS2(pts, M, closed, maxCos = 0.992) {
  const m = pts.length;
  const src = new Array(m);
  for (let i = 0; i < m; i++) src[i] = M ? apply3(M, pts[i]) : pts[i];
  const out = [];
  const total = closed ? m : m - 1;
  const emit = (a, b, depth) => {
    const dp = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    if (dp > -0.999 && ((depth < 4 && dp < maxCos) || (depth < 8 && 64 * (1 - dp) > 1 + Math.min(a[2], b[2])))) {
      const mid = norm3([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
      emit(a, mid, depth + 1);
      emit(mid, b, depth + 1);
      return;
    }
    out.push(b);
  };
  out.push(src[0]);
  for (let i = 0; i < total; i++) {
    emit(src[i], src[(i + 1) % m], 0);
  }
  if (closed && out.length > 1) out.pop();
  return out;
}

// Reusable scratch buffers for zero-GC ribbon construction
let rbLx = new Float64Array(256), rbLy = new Float64Array(256);
let rbRx = new Float64Array(256), rbRy = new Float64Array(256);
let scX = new Float64Array(256), scY = new Float64Array(256);

function ensureScratch(n) {
  if (rbLx.length < n) {
    const cap = Math.max(n + 64, rbLx.length * 2);
    rbLx = new Float64Array(cap); rbLy = new Float64Array(cap);
    rbRx = new Float64Array(cap); rbRy = new Float64Array(cap);
    scX = new Float64Array(cap); scY = new Float64Array(cap);
  }
}

/** The straight outline through the first n points of the scratch (scX, scY). */
function traceScratch(path, n) {
  path.moveTo(scX[0], scY[0]);
  for (let i = 1; i < n; i++) path.lineTo(scX[i], scY[i]);
  shutAt(path, scX[0], scY[0]);
}

/** The band between two lines, its sides, of nL and nR places, as they stand in the scratch (rbL, rbR). */
function traceSides(path, nL, nR, closed) {
  path.moveTo(rbLx[0], rbLy[0]);
  for (let i = 1; i < nL; i++) path.lineTo(rbLx[i], rbLy[i]);
  if (closed) { shutAt(path, rbLx[0], rbLy[0]); path.moveTo(rbRx[nR - 1], rbRy[nR - 1]); }
  for (let i = nR - (closed ? 2 : 1); i >= 0; i--) path.lineTo(rbRx[i], rbRy[i]);
  if (closed) shutAt(path, rbRx[nR - 1], rbRy[nR - 1]); else shutAt(path, rbLx[0], rbLy[0]);
}

/** What of a strand is in sight on such a chart, by steps of 3.6 degrees and less: at twice as many the sides of a wide band lay up to 2 px inside their arc by the edge of the stereographic picture. */
function clipStereoRuns(pts, M, closed, zCut) {
  if (!pts || pts.length < 2) return [];
  return clipS2Runs(refineS2(pts, M, closed, 0.998), closed, zCut);
}

function traceStereoFill(path, pts, M, flip, half, G, roundOutline, wantRound = false, stats = null, zCutOverride = undefined) {
  if (!pts || pts.length < 3) return false;
  let w = refineS2(pts, M, true, 0.992);
  // Normalize winding to CCW around interior on S^2 (point collars & commas are CCW when !flip; band fills when flip)
  const reverse = (half > 0) !== !!flip;
  if (reverse) w = w.slice().reverse();

  const m = w.length;
  const zCut = zCutOverride !== undefined ? zCutOverride : G.zCut;
  let anyIn = false, allIn = true;
  for (let i = 0; i < m; i++) {
    if (w[i][2] >= zCut) anyIn = true; else allIn = false;
  }
  if (!anyIn) return false;

  const { cx, cy, S, Rpx, rVis } = G;
  const scale = (G.chartId === PROJDISC_ID || G.chartId === LAMBERT_ID) ? Rpx : S;
  if (allIn) {
    ensureScratch(m);
    let area2 = 0, uPrev = 0, vPrev = 0, u0 = 0, v0 = 0;
    for (let i = 0; i < m; i++) {
      projectSphereCompat(G, w[i], _projTmp);
      scX[i] = _projTmp[0];
      scY[i] = _projTmp[1];
      const u = (scX[i] - cx) / scale;
      const v = -(scY[i] - cy) / scale;
      if (i === 0) { u0 = u; v0 = v; }
      else area2 += uPrev * v - u * vPrev;
      uPrev = u;
      vPrev = v;
    }
    area2 += uPrev * v0 - u0 * vPrev;
    if (area2 < 0) {
      // Polygon encloses the antipodal south pole (0, 0, -1): add CCW outer circle so nonzero fills the exterior
      const R = G.chartId === LAMBERT_ID ? Rpx * 1.02 : S * (rVis + 0.25);
      const N = 48;
      for (let i = 0; i < N; i++) {
        const a = (TAU * i) / N;
        const px = cx + R * Math.cos(a), py = cy - R * Math.sin(a);
        if (i === 0) path.moveTo(px, py); else path.lineTo(px, py);
      }
      path.closePath();
      traceScratch(path, m);
      if (stats) stats.plain++;
      return true;
    }
    if (wantRound && roundOutline) {
      roundOutline(path, scX, scY, m);
      if (stats) stats.round++;
    } else {
      traceScratch(path, m);
      if (stats) stats.plain++;
    }
    return true;
  }

  // Cut off at the height zCut, a circle round the picture: some stretches of the outline are in sight, each from where it comes in over that circle to where it goes out. From there the fill goes along the circle, counterclockwise, to the first place where a
  // stretch comes in, and that need not be the one that the outline has next. (Until Wed 30 Dec 2026 it was taken to be: the way round was then one time too long, and the tile lay over all of the picture. In the Quotient 24 of 31 balls would have opened so on the
  // stereographic map in the laptop's window, 13 at the size of before, for the moment until the card's painter is there.)
  const rXY = Math.sqrt(Math.max(0, 1 - zCut * zCut)), left = new Set(clipS2Runs(w, true, zCut)), way = (p) => Math.atan2(p[1], p[0]);
  const by = (from, to) => { const a = (((way(to) - way(from)) % TAU) + TAU) % TAU; return a < TAU - 1e-4 ? a : 0; };
  const go = (p, first) => { projectSphereCompat(G, p, _projTmp); if (first) path.moveTo(_projTmp[0], _projTmp[1]); else path.lineTo(_projTmp[0], _projTmp[1]); };
  for (const start of left) {
    for (let run = start, next; next !== start; run = next) {
      left.delete(run);
      run.pts.forEach((p, i) => go(p, run === start && !i));
      const out = run.pts[run.pts.length - 1];
      let far = by(out, start.pts[0]); next = start;
      for (const r of left) { const a = by(out, r.pts[0]); if (a < far) { far = a; next = r; } }
      const a0 = way(out), steps = Math.max(1, Math.ceil(far / 0.18));
      for (let s = 1; s < steps; s++) { const a = a0 + (far * s) / steps; go([rXY * Math.cos(a), rXY * Math.sin(a), zCut]); }
    }
    go(start.pts[0]);                                                          // (it is shut by a line: shutAt)
  }
  if (stats) stats.plain++;
  return true;
}

/**
 * The coats of a strand (sphere-bands.js) along its runs, on a chart that shows the ball as it lies: the globe, the stereographic one and the two discs. The two sides of a
 * coat are lines of the ball beside the strand, and go where the chart has them. (What of a side lies behind the globe goes along its rim.) Was any laid?
 * On the equal-area disc a run ends by the point behind, which is all of the rim: the way across its end goes along the rim there, in as many steps, and not straight through the picture.
 */
export function layCoats(runs, G, coats, paths) {
  let drew = false;
  const steps = G.chartId === LAMBERT_ID ? 12 : 1;
  const side = (p, across, c, s, xs, ys, i) => {
    const q = combine3(c, p, s, across);
    projectSphereCompat(G, G.chartId === GLOBE_ID && q[2] < 0 ? norm3([q[0], q[1], 0]) : q, _projTmp);
    xs[i] = _projTmp[0]; ys[i] = _projTmp[1];
  };
  for (const { pts, closed } of runs) {
    const n = pts ? pts.length : 0;
    if (n < 2) continue;
    ensureScratch(n + 2 * steps);
    const across = pts.map((p, i) => norm3(cross3(p, sub3(pts[i + 1 < n ? i + 1 : closed ? 0 : i], pts[i ? i - 1 : closed ? n - 1 : 0]))));
    for (const coat of Object.keys(paths)) {
      if (!paths[coat] || !(coats[coat] > 0)) continue;
      const half = coats[coat], c = Math.cos(half), s = Math.sin(half); let nL = 0;
      const end = (i, way) => { for (let j = 1; j < steps && !closed; j++) { const a = way * half * (1 - (2 * j) / steps); side(pts[i], across[i], Math.cos(a), Math.sin(a), rbLx, rbLy, nL++); } };
      end(0, -1);
      for (let i = 0; i < n; i++) { side(pts[i], across[i], c, s, rbLx, rbLy, nL++); side(pts[i], across[i], c, -s, rbRx, rbRy, i); }
      end(n - 1, 1);
      traceSides(paths[coat], nL, n, closed);
    }
    drew = true;
  }
  return drew;
}

/** Is the copy whose frame is T a mirror image? */
export const isFlipT3 = (T) => !!(T && det3(T) < 0);

/** Of the paths that gather the commas' figures by colour, this figure's: its own colour's, or, of a figure's dark edge, that colour's darkened. */
function figurePath(byCol, colors, fig, edge) {
  const col = edgeOf(colors[fig.colorIdx % Math.max(1, colors.length)] || '#0072B2', fig.edge, edge);
  let path = byCol.get(col);
  if (!path) byCol.set(col, (path = new Path2D()));
  return path;
}

function getSphereBucket(buckets, hex) {
  let b = buckets.get(hex);
  if (!b) buckets.set(hex, (b = { fillP: null, mailEdgeP: null, mailBodyP: null, edgeP: null, plainP: null, hasFill: false, hasMail: false, hasEdge: false, hasPlain: false }));
  return b;
}

function paintSphereRibbonTier(ctx, { edge, dark, hiP, hasHi, buckets }) {
  if (hiP && hasHi) {
    ctx.fillStyle = glowInk(dark);
    ctx.fill(hiP);
  }
  for (const [col, b] of buckets) if (b.hasFill) { ctx.fillStyle = col; ctx.fill(b.fillP); }
  for (const [col, b] of buckets) if (b.hasMail) fillBand(ctx, b.mailEdgeP, b.mailBodyP, col, edge);
  for (const [col, b] of buckets) if (b.hasEdge) { ctx.fillStyle = edgeInk(col, edge); ctx.fill(b.edgeP); }
  for (const [col, b] of buckets) if (b.hasPlain) { ctx.fillStyle = col; ctx.fill(b.plainP); }
}

/** Stroke the dashes of the sphere's mirrors or its glides: each is a stretch of its own in the path, cut square. `glow`: the ink that lies under them where they are chosen, as under a chosen line of the plane (paint-2d.js, chosenLook), or null. */
export function strokeSphereDashes(ctx, path, width, ink, glow = null) {
  ctx.save(); ctx.lineCap = 'butt'; ctx.setLineDash([]);
  if (glow) { ctx.lineWidth = width + GLOW_WIDE; ctx.strokeStyle = glow; ctx.stroke(path); }
  ctx.lineWidth = width; ctx.strokeStyle = ink; ctx.stroke(path); ctx.restore();
}

/** The bands of the weave's great circles on such a chart, plain or Kagome interlaced. */
export function paintStereoWeave(ctx, { G, o, ground, edge, viewS, isDisc, zCut }) {
  if (!o.sphereWeave || !o.sphereWeave.bands || !o.sphereWeave.bands.length) return;
  const { W, H, cx, cy, Rpx } = G, bands = o.sphereWeave.bands, R = bandRadius(G.RpxBase);
  // (each band is filled by itself: two that cross in one path may leave a hole where they do)
  bodiesOf(bands).forEach((body, i) => {
    const color = body[0].color, laid = body.map((b) => ({ runs: clipStereoRuns(b.pts, viewS, true, zCut), coats: weaveCoats(b, o.woven, R) }));
    for (const [coat, ink] of [['halo', o.woven && i > 0 && ground], ['edge', edgeInk(color, edge)], ['body', color]]) {
      if (!ink) continue;
      ctx.fillStyle = ink;
      for (const { runs, coats } of laid) { const path = new Path2D(); if (layCoats(runs, G, coats, { [coat]: path })) ctx.fill(path); }
    }
  });
  if (!o.woven) return;
  forEachSphereKagomePatch(bands, o.sphereWeave.crossings || [], viewS, {
    bothHemispheres: true,
    acceptQ: (q) => {
      if (q[2] < zCut + 0.02) return false;
      projectSphereCompat(G, q, _projTmp);
      const qx = _projTmp[0], qy = _projTmp[1];
      if (isDisc && (qx - cx) * (qx - cx) + (qy - cy) * (qy - cy) > (Rpx + 8) * (Rpx + 8)) return false;
      return qx >= -36 && qx <= W + 36 && qy >= -36 && qy <= H + 36;
    },
  }, (band, q, tVec, near, bUnder, sinCross) => {
    const angHalf = patchReach(bands, near, bUnder, sinCross, R), coats = weaveCoats(band, true, R);
    for (const [coat, far, color] of [['halo', 1, ground], ['edge', PATCH_EDGE, edgeInk(band.color, edge)], ['body', PATCH_BODY, band.color]]) {
      const runs = clipStereoRuns(sampleArcS2(q, tVec, angHalf * far, 10), null, false, zCut), path = new Path2D();
      if (layCoats(runs, G, coats, { [coat]: path })) { ctx.fillStyle = color; ctx.fill(path); }
    }
  });
}

/** The commas, and the collars over them; under them where those are outlines alone, as the card's painter has them. */
export function inOrder(o, commas, collars) { if (outlinesFirst(o.collar)) { collars(); commas(); } else { commas(); collars(); } }

function paintStereoCommas(ctx, { G, o, edge, roundOutline, commaStats, viewS, zCut }) {
  if (!o.sphereCommas || !o.sphereCommas.polys || !o.sphereCommas.polys.length) return;
  const byCol = new Map();
  for (const fig of o.sphereCommas.polys) {
    traceStereoFill(figurePath(byCol, o.colors, fig, edge), fig.pts, viewS, !!fig.flip, 0, G, roundOutline, true, commaStats, zCut);
  }
  for (const [col, path] of byCol) { ctx.fillStyle = col; ctx.fill(path); }
}

/** The collars, pebbles, rings and ripples of the features, the last feature's first; `byFS` has each feature's copies. fillOf(path, poly, copy): how a stone is laid, where that is not as here. */
export function paintStereoCollars(ctx, { G, o, edge, dark, roundOutline, scS, nS, selCS, zCut, fillOf = null }, byFS) {
  if (!o.collar || !o.collar.length) return;
  const RIB_S = o.ribbon || 0.075, R = bandRadius(G.RpxBase), lit = litEntries(o.collar, selCS);
  for (let f = nS - 1; f >= 0; f--) {
    const got = o.collar[f];
    if (!got) continue;
    const strands = got.strands ? got : [got];
    const at = collarPlaces(scS, byFS, f);
    if (!at.length) continue;
    const col = o.colors[f] || '#0072B2';
    const flipCol = got.flipColor || null;
    const hiP = lit.has(f) ? new Path2D() : null;
    const buckets = new Map();
    let hasHi = false;
    for (const poly of strands) {
      if (!poly || poly.length < 2) continue;
      const open = !!poly.open, look = poly.look || 'mail', coats = strandCoats(poly, RIB_S, R);
      const uCol = poly.color || col;
      const fCol = poly.flipColor || flipCol || uCol;
      for (const c of at) {
        const b = getSphereBucket(buckets, isFlipT3(c.T) ? fCol : uCol);
        if (look === 'fill') {
          if (!b.fillP) b.fillP = new Path2D();
          if (fillOf ? fillOf(b.fillP, poly, c) : traceStereoFill(b.fillP, poly, c.T, !!c.flip, poly.half || 0, G, roundOutline, false, null, zCut)) b.hasFill = true;
          continue;
        }
        const runs = clipStereoRuns(poly, c.T, !open, zCut);
        if (look === 'edge') {
          if (!b.edgeP) b.edgeP = new Path2D();
          if (layCoats(runs, G, coats, { edge: b.edgeP })) b.hasEdge = true;
        } else if (look === 'plain') {
          if (!b.plainP) b.plainP = new Path2D();
          if (layCoats(runs, G, coats, { body: b.plainP, glow: hiP })) { b.hasPlain = true; hasHi = true; }
        } else {
          if (!b.mailEdgeP) { b.mailEdgeP = new Path2D(); b.mailBodyP = new Path2D(); }
          if (layCoats(runs, G, coats, { edge: b.mailEdgeP, body: b.mailBodyP, glow: hiP })) { b.hasMail = true; hasHi = true; }
        }
      }
    }
    paintSphereRibbonTier(ctx, { edge, dark, hiP, hasHi, buckets });
  }
}

/** The mirrors and the antipodal glides of `sc` in their dashes. Was any seen? */
function strokeStereoLines(ctx, { G, o, dark, zCut }, sc) {
  let any = false;
  for (let glide = 0; glide < 2; glide++) {
    const circles = glide ? sc.glides : sc.mirrors && sc.mirrors.length ? sc.mirrors : sc.segs;
    if (!circles || !circles.length) continue;
    const path = new Path2D();
    if (!traceSphereProjectedDashes(path, circles, G, zCut, sphereDashSpec(G.RpxBase, glide ? 'glide' : 'mirror', markMost(G.W, G.H)), projectSphereCompat)) continue;
    strokeSphereDashes(ctx, path, dashPen(AS_OVER_FLUID, markMost(G.W, G.H)), glide ? glideInk(dark, AS_OVER_FLUID) : o.mirrorInk || mirrorInk(dark, AS_OVER_FLUID), chosenLine(o) ? glowInk(dark) : null);
    any = true;
  }
  return any;
}

/** The marks at the cones and the corners of `sc`, over the whole of the chart. Was any seen? */
function paintStereoMarks(ctx, { G, o, ground, ink, dark, markStats, zCut }, sc) {
  const { W, H } = G, list = [], cones = (sc && sc.cones) || [], room = roomOnBall(cones), most = markMost(W, H), out = MARK_REACH * most;
  const kRef = markRefScale('S', G);
  for (const c of cones) {
    if (!c.p || c.p[2] < zCut) continue;
    projectSphereCompat(G, c.p, _projTmp);
    const px = _projTmp[0], py = _projTmp[1], k = _projTmp[2];
    if (px < -out || px > W + out || py < -out || py > H + out) continue;
    const rRes = chartMarkSize(k, kRef, most);
    if (!(rRes.alpha > 0)) continue;
    recordSphereMark(markStats, list, most, c, o.orders ? o.orders[c.f] : (c.order || 0), px, py, Math.min(rRes.r, room[c.f] * k), sphereMarkAxes(G, c.T, c.p), 1, rRes.alpha);
  }
  laySphereMarks(ctx, list, { ink, ground, dark, most, colors: o.colors, sel: chosenOn(o), moves: movesNow(o) });
  return list.length > 0;
}

/** The stereographic chart, and the projective disc and Lambert's (`isDisc`). */
function drawStereo(ctx, p) {
  const { G, o, ground, ink, dark, isFluid, marksOff, scS, viewS, nS, selCS, isDisc } = p;
  const { W, H, cx, cy, Rpx, chartId } = G;
  const byFS = conesByFeature(scS, nS);
  openChart(ctx, G, isDisc, isFluid ? null : ground);
  if (!isFluid) {
    paintStereoWeave(ctx, p);
    inOrder(o, () => paintStereoCommas(ctx, p), () => paintStereoCollars(ctx, p, byFS));
  }
  const markSc = marksOff ? null : o.markScene || (scS && o.omitGen && o.omitGen.omit ? sphereSceneWithout(scS, o.omitGen.omit, o.omitGen.fromMat) : scS);
  const linesSeen = !!markSc && strokeStereoLines(ctx, p, markSc), marksSeen = paintStereoMarks(ctx, p, markSc);
  o.onGeneratorDraw?.(linesSeen || marksSeen, !!o.marksExposed);
  // Feature name pills when decomposing (smooth copy tracking & handoff)
  paintSphereNamePills(ctx, p.labelChooser, p.labelTracker, {
    chart: chartId === PROJDISC_ID ? 'projdisc' : (chartId === LAMBERT_ID ? 'lambert' : 'stereo'), G, W, H, cx, cy, Rpx, viewS, o, nS, selCS, dark, ink, byFS,
  });
  ctx.restore();
  if (isDisc && p.rim && (!isFluid || o.underPaint || chartId === PROJDISC_ID)) drawSphereDiscRim(ctx, cx, cy, Rpx, dark, chartId === PROJDISC_ID);
}

// ===============================================================================================================
// 2. PEIRCE QUINCUNCIAL RENDERER (WITH VIEW-KEYED LIFTED VECTOR CACHE FOR 0 ms INFINITE PANNING!)
//    It draws each of the sheets: a tile is a copy of the ball as sheetCopies gives it, { s, u, v, even }, and what is
//    at Z of the first copy is at s Z + [u, v] of that one.
// ===============================================================================================================

function bboxOf(pts) {
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const u = pts[i][0], v = pts[i][1];
    if (u < u0) u0 = u; if (u > u1) u1 = u;
    if (v < v0) v0 = v; if (v > v1) v1 = v;
  }
  return [u0, u1, v0, v1];
}

function tileBBoxVisible(bb, tile, G, padPx = 44) {
  const { cx, cy, S, W, H, ox, oy } = G;
  const mu = tile.u, nv = tile.v;
  let uMin, uMax, vMin, vMax;
  if (tile.s > 0) {
    uMin = mu + bb[0]; uMax = mu + bb[1];
    vMin = nv + bb[2]; vMax = nv + bb[3];
  } else {
    uMin = mu - bb[1]; uMax = mu - bb[0];
    vMin = nv - bb[3]; vMax = nv - bb[2];
  }
  const xMin = cx + S * (uMin + ox), xMax = cx + S * (uMax + ox);
  const yMin = cy - S * (vMax + oy), yMax = cy - S * (vMin + oy);
  return xMax >= -padPx && xMin <= W + padPx && yMax >= -padPx && yMin <= H + padPx;
}

/** A line or an outline of the ball carried onto the sheet: its places there (us, vs), and those of the ball that they are (s2). */
function precomputeLifted(sheet, pts, M, closed, wantFill, flip = false, half = 0) {
  if (!pts || pts.length < 2) return null;
  let w = new Array(pts.length);
  for (let i = 0; i < pts.length; i++) w[i] = M ? apply3(M, pts[i]) : pts[i];
  if (wantFill && ((half > 0) !== !!flip)) w = w.slice().reverse();
  const lifted = sheetLift(sheet.name, w, closed, wantFill);
  if (!lifted || lifted.pts.length < 2) return null;
  const L = lifted.pts.length;
  const us = new Float64Array(L), vs = new Float64Array(L);
  for (let i = 0; i < L; i++) {
    us[i] = lifted.pts[i][0];
    vs[i] = lifted.pts[i][1];
  }
  return { us, vs, s2: lifted.s2, sides: {}, n: L, kind: lifted.kind, evenOnly: lifted.evenOnly, bbox: bboxOf(lifted.pts) };
}

/**
 * The next place of a strand's side by a knot: p of the ball, near the strand's own place Z. Where the knot lies between the two, the side goes over there from the one place that the sheet has for such a point to
 * the other. The strand's copies on both sides of the knot meet in the line between them, so each goes a step past it, and nothing is seen through there. (By an end of Mercator's strip the band has all of it, out to the end.)
 */
function stepByKnot(sheet, side, Z, p) {
  const at = sheetNear(sheet.name, Z, p, true), k = side.us.length - 1, put = (u, v) => { side.us.push(u); side.vs.push(v); };
  if (side.was) {
    const on = sheetNear(sheet.name, [side.us[k], side.vs[k]], p, true);
    if (Math.hypot(on[0] - at[0], on[1] - at[1]) > 1e-6) {
      const back = sheetNear(sheet.name, at, side.was, true);
      put(on[0], on[1]);
      if (!sheet.half) for (const u of [on[0], back[0]]) put(u, Math.sign(at[1]) * MERC_END);
      put(back[0], back[1]);
    }
  }
  put(at[0], at[1]); side.was = p;
}

/**
 * The two sides of a lifted strand, each so far from it (`half` an angle), on the sheet: { left, right, reach }, how far from it at the most. As far as the sheet's scale has
 * it there, square to the strand. By a knot that scale grows without bound, within the strand's own width too: there each stands where the sheet has that point of the ball (`was`).
 */
function sidesOf(sheet, { us, vs, s2, n, kind }, half) {
  const left = { us: [], vs: [], was: null }, right = { us: [], vs: [], was: null }, last = n - 1, c = Math.cos(half), s = Math.sin(half);
  // (the way from a place to the next one: of a line that is shut or comes back a period on, there is one behind its first and after its last)
  const wayAt = (i) => (kind === 'closed' ? (i + n) % n : kind === 'wave' ? (i < 0 ? last - 1 : i % last) : Math.max(0, Math.min(last - 1, i)));
  let reach = 0;
  for (let i = 0; i < n; i++) {
    const a = wayAt(i - 1), b = wayAt(i), a1 = (a + 1) % n, b1 = (b + 1) % n, Z = [us[i], vs[i]], from = [left.us.length, right.us.length];
    if (onKnot(sheet.name, s2[i], 18 * half * half)) {                                        // (six times as far as that, or less)
      const step = (p, along, at) => { const across = norm3(cross3(p, along)); stepByKnot(sheet, left, at, combine3(c, p, s, across)); stepByKnot(sheet, right, at, combine3(c, p, -s, across)); };
      // (from the place before in steps of a quarter of its half width, or both sides are cornered there: the sheet's scale changes as fast as they go by the knot)
      const way = i ? sub3(s2[i], s2[i - 1]) : [0, 0, 0], many = Math.min(16, Math.ceil((4 * len3(way)) / half));
      for (let j = 1, at = i ? [us[i - 1], vs[i - 1]] : Z; j < many; j++) { const p = norm3(combine3(1, s2[i - 1], j / many, way)); at = sheetNear(sheet.name, at, p, true); step(p, way, at); }
      step(s2[i], add3(sub3(s2[a1], s2[a]), sub3(s2[b1], s2[b])), Z);
    } else {
      const du = us[a1] - us[a] + us[b1] - us[b], dv = vs[a1] - vs[a] + vs[b1] - vs[b], w = (half * sheet.scaleAt(s2[i])) / (Math.hypot(du, dv) || 1);
      left.us.push(Z[0] - w * dv); left.vs.push(Z[1] + w * du); right.us.push(Z[0] + w * dv); right.vs.push(Z[1] - w * du);
      left.was = right.was = null;
    }
    [left, right].forEach((side, j) => { for (let k = from[j]; k < side.us.length; k++) reach = Math.max(reach, Math.hypot(side.us[k] - Z[0], side.vs[k] - Z[1])); });
  }
  return { left, right, reach };
}

function buildPeirceCache(sheet, o, viewS, isFluid, marksOff, rpxBase = 200, most = undefined) {
  const scS = o.scene;
  const nS = featureCount(o), R = bandRadius(rpxBase);
  const byFS = conesByFeature(scS, nS);

  // 1. Weave & Kagome
  const weaveBands = [];
  const kagomePatches = [];
  if (!isFluid && o.sphereWeave && o.sphereWeave.bands && o.sphereWeave.bands.length) {
    const bands = o.sphereWeave.bands;
    for (let bi = 0; bi < bands.length; bi++) {
      const b = bands[bi], coats = weaveCoats(b, o.woven, R);
      const lifted = precomputeLifted(sheet, b.pts, viewS, true, false);
      if (lifted) weaveBands.push({ band: b, bi, lifted, coats });
    }
    if (o.woven) {
      forEachSphereKagomePatch(bands, o.sphereWeave.crossings || [], viewS, { bothHemispheres: true }, (band, q, tVec, near, bUnder, sinCross) => {
        const angHalf = patchReach(bands, near, bUnder, sinCross, R), coats = weaveCoats(band, true, R);
        const [lH, lE, lB] = [1, PATCH_EDGE, PATCH_BODY].map((far) => precomputeLifted(sheet, sampleArcS2(q, tVec, angHalf * far, 10), null, false, false));
        if (lH && lE && lB) kagomePatches.push({ band, coats, lH, lE, lB });
      });
    }
  }

  // 2. Commas
  const commas = [];
  if (!isFluid && o.sphereCommas && o.sphereCommas.polys && o.sphereCommas.polys.length) {
    for (const p of o.sphereCommas.polys) {
      const lifted = precomputeLifted(sheet, p.pts, viewS, true, true, !!p.flip);
      if (lifted) commas.push({ colorIdx: p.colorIdx, lifted, edge: !!p.edge });
    }
  }

  // 3. Collars / Pebbles / Rings / Ripples (per feature f)
  const collarTiers = [];
  if (!isFluid && o.collar && o.collar.length) {
    for (let f = nS - 1; f >= 0; f--) {
      const got = o.collar[f];
      if (!got) continue;
      const strands = got.strands ? got : [got];
      const at = collarPlaces(scS, byFS, f);
      if (!at.length) continue;
      const items = [];
      for (const poly of strands) {
        if (!poly || poly.length < 2) continue;
        const open = !!poly.open, look = poly.look || 'mail';
        const half = poly.half || 0;
        const wantFill = look === 'fill', coats = wantFill ? null : strandCoats(poly, o.ribbon || 0.075, R);
        // Equatorial bands in sphere.js have open=true but wrap k=0..N back to start; treat as closed loop for continuous lifting!
        const isClosed = wantFill || !open || (poly.length > 2 && Math.hypot(poly[0][0] - poly[poly.length - 1][0], poly[0][1] - poly[poly.length - 1][1], poly[0][2] - poly[poly.length - 1][2]) < 1e-4);
        const srcPoly = isClosed && !wantFill && open ? poly.slice(0, poly.length - 1) : poly;
        for (const c of at) {
          const lifted = precomputeLifted(sheet, srcPoly, c.T, isClosed, wantFill, !!c.flip, half);
          if (lifted) items.push({ look, coats, lifted, strandCol: poly.color || null, strandFlipCol: poly.flipColor || got.flipColor || null, flipped: isFlipT3(c.T) });
        }
      }
      if (items.length) collarTiers.push({ f, items });
    }
  }

  // 4. Mirrors & Glides
  const markScS = (!marksOff && scS && (o.markScene || (o.omitGen && o.omitGen.omit)))
    ? (o.markScene || sphereSceneWithout(scS, o.omitGen.omit, o.omitGen.fromMat))
    : scS;
  const mirrors = [], glides = [];
  if (!marksOff && markScS) {
    const mSpec = sphereDashSpec(rpxBase, 'mirror', most);
    const gSpec = sphereDashSpec(rpxBase, 'glide', most);
    // (the dashes are cut on the ball, on every sheet: sphere-dashes.js takes the sheet's own rule for the next point)
    const near = (from, q) => sheetNear(sheet.name, from, q);
    if (markScS.mirrors && markScS.mirrors.length) {
      for (const mObj of markScS.mirrors) {
        if (mObj && mObj.pts && mObj.pts.length >= 2) {
          const l = sheetLift(sheet.name, mObj.pts, true, false);
          const d = l && sliceLiftedPeirceDashes(l, mObj, mSpec, near);
          if (d) mirrors.push(d);
        }
      }
    } else if (markScS.segs && markScS.segs.length) {
      for (const seg of markScS.segs) {
        if (Array.isArray(seg) && seg.length >= 2) {
          const l = sheetLift(sheet.name, refineS2(seg, null, false, 0.992), false, false);
          const d = l && sliceLiftedPeirceDashes(l, { pts: seg }, mSpec, near);
          if (d) mirrors.push(d);
        }
      }
    }
    if (markScS.glides && markScS.glides.length) {
      for (const g of markScS.glides) {
        const pts = g && g.pts ? g.pts : g;
        if (Array.isArray(pts) && pts.length >= 2) {
          const l = sheetLift(sheet.name, pts, true, false);
          const d = l && sliceLiftedPeirceDashes(l, g, gSpec, near);
          if (d) glides.push(d);
        }
      }
    }
  }

  // 5. Cones & Corner Marks
  const dummyG = { chartId: sheet.id };
  const cones = [];
  // (the marks that are drawn, by the place of each: one that is lit is a copy of its own, gen-omit.js, and both scenes may have been turned)
  const shown = !marksOff && markScS && markScS !== scS ? new Map((markScS.cones || []).map((c) => [String(c.p), c])) : null;
  const invV = transpose3(viewS);
  if (scS && scS.cones) {
    for (const c of scS.cones) {
      if (!c.p) continue;
      // (a knot of the sheet has two copies of the ball on it; an end of Mercator's strip is nowhere on it)
      const onBranch = onKnot(sheet.name, c.p, 5e-5);
      if (onBranch && !sheet.half) continue;
      const Z = sheet.fromBall(c.p, [0, 0]);
      const kScale = sheet.scaleAt(c.p);
      const ang = !marksOff ? markAngleSphere(dummyG, c.T, c.p) : 0;
      cones.push({ f: c.f, order: c.order || 0, corner: !!c.corner, u: Z[0], v: Z[1], obj: apply3(invV, c.p), kScale, ang, onBranch, omitMark: !!shown && !shown.has(String(c.p)), lit: !!shown?.get(String(c.p))?.lit });
    }
  }

  return { weaveBands, kagomePatches, commas, collarTiers, mirrors, glides, cones };
}

function peirceViewKey(o, viewS, isFluid, marksOff, rBucket = 0) {
  const omitKey = !marksOff && o.omitGen && o.omitGen.omit ? o.omitGen.omit.key : '';
  let vk = `${o.scene && o.scene.key}|${isFluid ? 1 : 0}|${marksOff ? 1 : 0}|${omitKey}|${rBucket}|${o.woven ? 1 : 0}|${o.sphereCommas ? o.sphereCommas.count : 0}|${o.sphereWeave ? o.sphereWeave.count : 0}`;
  for (let i = 0; i < 9; i++) vk += '|' + Math.round(viewS[i] * 1e7);
  return vk;
}

/**
 * The sphere's curves lifted into the chart: lifted again when the view, the print or a collar changed, never by a pan. (A print with no collars hands over an empty list, another one with every picture: until Tue 29 Dec 2026
 * that was taken for other collars, and in the Jets, the Scrolls, the Clocks and Draw every mirror went through an elliptic integral anew in each picture of a slide, a fifth to a third of all their script on his phone.)
 */
function peirceLifts(cache, { G, o, viewS, isFluid, marksOff }) {
  const most = markMost(G.W, G.H), sheet = sheetOf(G.chartId), vk = sheet.name + '|' + peirceViewKey(o, viewS, isFluid, marksOff, `${sphereDashBucket(G.RpxBase)}/${bandRadius(G.RpxBase)}/${most}`), collar = o.collar?.length ? o.collar : null;
  if (cache.key !== vk || cache.collar !== collar || cache.commas !== o.sphereCommas || cache.weave !== o.sphereWeave) {
    cache.data = buildPeirceCache(sheet, o, viewS, isFluid, marksOff, G.RpxBase, most);
    cache.key = vk;
    cache.collar = collar;
    cache.commas = o.sphereCommas;
    cache.weave = o.sphereWeave;
  }
  return cache.data;
}

/** Where a tile has the n places (us, vs) of the sheet's first copy, px. */
function placeOnTile(us, vs, n, tile, G, xs, ys) {
  const { cx, cy, S, ox, oy } = G;
  const mu = tile.u, nv = tile.v;
  const s = tile.s;
  for (let i = 0; i < n; i++) {
    xs[i] = cx + S * (mu + s * us[i] + ox);
    ys[i] = cy - S * (nv + s * vs[i] + oy);
  }
}

/** The coats of a lifted strand, over the tiles. Was any laid? */
function stampCoats(lifted, tiles, G, coats, paths) {
  const { kind, evenOnly, bbox } = lifted;
  let drew = false;
  for (const coat of Object.keys(paths)) {
    if (!paths[coat] || !(coats[coat] > 0)) continue;
    const { left, right, reach } = (lifted.sides[coat] ??= sidesOf(sheetOf(G.chartId), lifted, coats[coat])), nL = left.us.length, nR = right.us.length;
    ensureScratch(Math.max(nL, nR));
    for (const tile of tiles) {
      if ((evenOnly && !tile.even) || !tileBBoxVisible(bbox, tile, G, G.S * reach + 2)) continue;
      placeOnTile(left.us, left.vs, nL, tile, G, rbLx, rbLy); placeOnTile(right.us, right.vs, nR, tile, G, rbRx, rbRy);
      traceSides(paths[coat], nL, nR, kind === 'closed');
      drew = true;
    }
  }
  return drew;
}

function stampPeirceFill(path, lifted, tiles, G, roundOutline, wantRound = false, stats = null) {
  const { us, vs, n, kind, evenOnly, bbox } = lifted;
  if (n < 3) return false;
  let drew = false;
  ensureScratch(n);
  for (let ti = 0; ti < tiles.length; ti++) {
    const tile = tiles[ti];
    if ((evenOnly && !tile.even) || !tileBBoxVisible(bbox, tile, G, 20)) continue;
    placeOnTile(us, vs, n, tile, G, scX, scY);
    if (wantRound && kind === 'closed' && roundOutline) {
      roundOutline(path, scX, scY, n);
      if (stats) stats.round++;
    } else {
      traceScratch(path, n);
      if (stats) stats.plain++;
    }
    drew = true;
  }
  return drew;
}

/** Stamp the mirrors, or the glides, of the sphere's scene over the tiles and stroke their dashes. Was any seen? */
function strokePeirceLines(ctx, lines, tiles, G, width, ink, glow, moves) {
  if (!lines.length) return false;
  const path = new Path2D();
  let any = false;
  for (const l of lines) if (stampPeirceDashes(path, l, tiles, G, tileBBoxVisible, moves)) any = true;
  if (any) strokeSphereDashes(ctx, path, width, ink, glow);
  return any;
}

function paintPeirceWeave(ctx, { G, o, ground, edge }, C, tiles) {
  for (const { band, bi, lifted, coats } of C.weaveBands) {
    const haloP = o.woven && bi > 0 ? new Path2D() : null, edgeP = new Path2D(), bodyP = new Path2D();
    stampCoats(lifted, tiles, G, coats, { halo: haloP, edge: edgeP, body: bodyP });
    if (haloP) { ctx.fillStyle = ground; ctx.fill(haloP); }
    fillBand(ctx, edgeP, bodyP, band.color, edge);
  }
  for (const { band, coats, lH, lE, lB } of C.kagomePatches) {
    const haloP = new Path2D(), edgeP = new Path2D(), bodyP = new Path2D();
    stampCoats(lH, tiles, G, coats, { halo: haloP });
    stampCoats(lE, tiles, G, coats, { edge: edgeP });
    stampCoats(lB, tiles, G, coats, { body: bodyP });
    ctx.fillStyle = ground; ctx.fill(haloP);
    fillBand(ctx, edgeP, bodyP, band.color, edge);
  }
}

function paintPeirceCommas(ctx, { G, o, edge, roundOutline, commaStats }, C, tiles) {
  if (!C.commas.length) return;
  const byCol = new Map();
  for (const item of C.commas) {
    stampPeirceFill(figurePath(byCol, o.colors, item, edge), item.lifted, tiles, G, roundOutline, true, commaStats);
  }
  for (const [col, path] of byCol) { ctx.fillStyle = col; ctx.fill(path); }
}

/** The collars, pebbles, rings and ripples of the features, the last feature's first. */
function paintPeirceCollars(ctx, { G, o, edge, dark, roundOutline, selCS }, C, tiles) {
  const lit = litEntries(o.collar, selCS);
  for (const { f, items } of C.collarTiers) {
    const col = o.colors[f] || '#0072B2';
    const hiP = lit.has(f) ? new Path2D() : null;
    const buckets = new Map();
    let hasHi = false;
    for (const it of items) {
      const uCol = it.strandCol || col;
      const fCol = it.strandFlipCol || uCol;
      const b = getSphereBucket(buckets, it.flipped ? fCol : uCol);
      if (it.look === 'fill') {
        if (!b.fillP) b.fillP = new Path2D();
        if (stampPeirceFill(b.fillP, it.lifted, tiles, G, roundOutline, false)) b.hasFill = true;
      } else if (it.look === 'edge') {
        if (!b.edgeP) b.edgeP = new Path2D();
        if (stampCoats(it.lifted, tiles, G, it.coats, { edge: b.edgeP })) b.hasEdge = true;
      } else if (it.look === 'plain') {
        if (!b.plainP) b.plainP = new Path2D();
        if (stampCoats(it.lifted, tiles, G, it.coats, { body: b.plainP, glow: hiP })) { b.hasPlain = true; hasHi = true; }
      } else {
        if (!b.mailEdgeP) { b.mailEdgeP = new Path2D(); b.mailBodyP = new Path2D(); }
        if (stampCoats(it.lifted, tiles, G, it.coats, { edge: b.mailEdgeP, body: b.mailBodyP, glow: hiP })) { b.hasMail = true; hasHi = true; }
      }
    }
    paintSphereRibbonTier(ctx, { edge, dark, hiP, hasHi, buckets });
  }
}

/**
 * The marks at the cones and the corners, over the tiles of `tG`: the window's own chart, whose marks are counted
 * (with no ctx they are counted alone), or the one period that the fluid's overlay keeps. Was any seen?
 */
function paintPeirceCones(ctx, { G, o, ground, ink, dark, markStats }, cones, tiles, tG) {
  const own = tG === G, { S } = G, list = [], room = roomOnBall(cones), most = markMost(G.W, G.H), pad = MARK_REACH * most;
  const kRef = markRefScale('S', G);
  for (let ti = 0; ti < tiles.length; ti++) {
    const tile = tiles[ti], mu = tile.u, nv = tile.v, s = tile.s;
    for (let ci = 0; ci < cones.length; ci++) {
      const c = cones[ci];
      if (c.omitMark || (c.onBranch && !tile.even)) continue;
      const px = tG.cx + S * (mu + s * c.u + tG.ox), py = tG.cy - S * (nv + s * c.v + tG.oy);
      if (px < -pad || px > tG.W + pad || py < -pad || py > tG.H + pad) continue;
      const rRes = chartMarkSize(S * c.kScale, kRef, most);
      if (!(rRes.alpha > 0)) continue;
      recordSphereMark(own ? markStats : null, list, most, c, o.orders ? o.orders[c.f] : c.order, px, py, Math.min(rRes.r, room[c.f] * S * c.kScale), rotatedAxes(s > 0 ? c.ang : c.ang + Math.PI), 1, rRes.alpha);
    }
  }
  if (ctx) laySphereMarks(ctx, list, { ink, ground, dark, most, colors: o.colors, sel: chosenOn(o), moves: movesNow(o) });
  return list.length > 0;
}

/**
 * The mirrors, the glides and the marks over this chart's fluid: painted once on a canvas of one period, which is then
 * laid over the window, so that a pan paints none of them again. False where a period is too small or too large to keep,
 * and on the sheets whose period is no square of the screen (Lee's, Mercator's): there they are stamped anew.
 */
function layPeirceOverlay(ctx, p, C, cache) {
  const { G, o, ground, ink, dark } = p, { W, H, cx, cy, S, ox, oy } = G;
  const periodPx = PEIRCE_PERIOD * S;
  if (sheetOf(G.chartId).name !== 'peirce' || typeof document === 'undefined' || !(periodPx >= 32 && periodPx <= 2400)) return false;
  const rawDpr = density();
  const tileDpr = Math.min(rawDpr, 1536 / periodPx);
  const tW = Math.max(16, Math.round(periodPx * tileDpr));
  const colKey = Array.isArray(o.colors) ? o.colors.join(',') : '';
  const ordKey = Array.isArray(o.orders) ? o.orders.join(',') : '';
  const moves = movesNow(o), glow = chosenLine(o) ? glowInk(dark) : null, most = markMost(W, H), oKey = `${cache.key}|${Math.round(S * 4)}|${tW}|${most}|${dark ? 1 : 0}|${ink}|${ground}|${o.mirrorInk || ''}|${colKey}|${ordKey}|${[...chosenOn(o)].join()}`;
  if (!cache.overlayCanvas) cache.overlayCanvas = whenEmptied(document.createElement('canvas'), () => { cache.overlayKey = ''; });
  const oc = cache.overlayCanvas;
  // (one that was laid in a motion is laid anew, point by point, once the picture stands)
  if (cache.overlayKey !== oKey || oc.width !== tW || oc.height !== tW || (cache.overlayMoved && !moves)) {
    if (oc.width !== tW || oc.height !== tW) { oc.width = tW; oc.height = tW; }
    const octx = oc.getContext('2d');
    octx.setTransform(1, 0, 0, 1, 0, 0);
    octx.clearRect(0, 0, tW, tW);
    const sc = tW / periodPx;
    octx.setTransform(sc, 0, 0, sc, 0, 0);
    octx.lineJoin = 'round';
    octx.lineCap = 'round';
    const tileG = { W: periodPx, H: periodPx, cx: 0, cy: periodPx, S, ox: 0, oy: 0 };
    const pTiles = [];
    for (let m = -1; m <= 3; m++) for (let n = -1; n <= 3; n++) pTiles.push({ s: ((m + n) & 1) === 0 ? 1 : -1, u: m * PEIRCE_TILE, v: n * PEIRCE_TILE, even: ((m + n) & 1) === 0 });
    strokePeirceLines(octx, C.mirrors, pTiles, tileG, dashPen(AS_OVER_FLUID, most), o.mirrorInk || mirrorInk(dark, AS_OVER_FLUID), glow, moves);
    strokePeirceLines(octx, C.glides, pTiles, tileG, dashPen(AS_OVER_FLUID, most), glideInk(dark, AS_OVER_FLUID), glow, moves);
    paintPeirceCones(octx, p, C.cones, pTiles, tileG);
    cache.overlayKey = oKey; cache.overlayMoved = moves;
  }
  const baseLeft = cx + S * ox, baseBot = cy - S * oy;
  const pMin = Math.floor(-baseLeft / periodPx), pMax = Math.floor((W - baseLeft) / periodPx);
  const qMin = Math.floor((baseBot - H) / periodPx), qMax = Math.floor(baseBot / periodPx);
  for (let i = pMin; i <= pMax; i++) {
    const dx = baseLeft + i * periodPx;
    for (let q = qMin; q <= qMax; q++) ctx.drawImage(oc, dx, baseBot - (q + 1) * periodPx, periodPx, periodPx);
  }
  return true;
}

/** Peirce's quincuncial chart, whose square repeats over the whole window; and Lee's triangle and Mercator's strip, which repeat as it does. */
function drawPeirce(ctx, p, cache) {
  const { G, o, ground, ink, dark, isFluid, marksOff, viewS, nS, selCS } = p;
  const { W, H, cx, cy, Rpx } = G;
  const C = peirceLifts(cache, p);
  const sheet = sheetOf(G.chartId), tiles = sheetCopies(G, sheet.span), markTiles = sheetCopies(G, sheet.reach);
  openChart(ctx, G, false, isFluid ? null : ground);
  if (!isFluid) {
    paintPeirceWeave(ctx, p, C, tiles);
    inOrder(o, () => paintPeirceCommas(ctx, p, C, tiles), () => paintPeirceCollars(ctx, p, C, tiles));
  }
  let seen = false;
  if (isFluid && !marksOff && layPeirceOverlay(ctx, p, C, cache)) {
    if (!o.motion && C.cones.length) paintPeirceCones(null, p, C.cones, markTiles, G);
    seen = C.mirrors.length > 0 || C.glides.length > 0 || C.cones.length > 0;
  } else if (!marksOff) {
    const lineW = dashPen(AS_OVER_FLUID, markMost(W, H)), glow = chosenLine(o) ? glowInk(dark) : null;
    if (strokePeirceLines(ctx, C.mirrors, tiles, G, lineW, o.mirrorInk || mirrorInk(dark, AS_OVER_FLUID), glow, movesNow(o))) seen = true;
    if (strokePeirceLines(ctx, C.glides, tiles, G, lineW, glideInk(dark, AS_OVER_FLUID), glow, movesNow(o))) seen = true;
    if (C.cones.length && paintPeirceCones(ctx, p, C.cones, markTiles, G)) seen = true;
  }
  o.onGeneratorDraw?.(seen, !!o.marksExposed);
  // Feature name pills (smooth copy tracking & handoff across visible tiles)
  paintSphereNamePills(ctx, p.labelChooser, p.labelTracker, {
    chart: sheet.name, G, W, H, cx, cy, Rpx, viewS, o, nS, selCS, dark, ink, peirceCones: C.cones, markTiles,
  });
  ctx.restore();
}

/**
 * Create a stateful projected-sphere drawer (keeps a lightweight lifted-geometry cache for Peirce Quincuncial).
 */
export function createSphereDrawer(labelTracker, sharedChooser = null) {
  const peirceCache = { key: '', collar: null, commas: null, weave: null, data: null };
  const labelChooser = sharedChooser || createCopyLabelChooser();
  return function drawSphereProjected(ctx, G, o, helpers) {
    const { chartId } = G, { ground, edge, ink, dark, isFluid, marksOff, rim = true, roundOutline, commaStats, markStats } = helpers;
    if (isFluid && o.fluidOverlaySkip) return;
    const isDisc = chartId === PROJDISC_ID || chartId === LAMBERT_ID;
    const p = {
      G, o, ground, edge, ink, dark, isFluid, marksOff, rim, roundOutline, commaStats, markStats, labelTracker, labelChooser,
      scS: o.scene, viewS: viewOf(o), nS: featureCount(o), selCS: chosenOn(o),
      isDisc, zCut: chartId === PROJDISC_ID ? -0.02 : (chartId === LAMBERT_ID ? -0.992 : G.zCut),
    };
    if (sheetOf(chartId)) drawPeirce(ctx, p, peirceCache);
    else if (chartId === STEREO_ID || isDisc) drawStereo(ctx, p);
  };
}
