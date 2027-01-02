// euclid-draw.js — 2D canvas renderers for projected Euclidean & Rosette charts:
// Projective disc ('proj'), Riemann sphere ('riemann'), and Conformal ring ('ring').
// Supports both full 2D print rendering (collars/pebbles/rings/ripples, commas/motifs, weave/kagome,
// frieze open-band tint & dashed borders, mirrors/segs/glides, crystallographic marks, ring badges, name pills)
// and overlay-only / fluid mode over WebGL2 passes.

import { projectEuclidInto, unprojectEuclid, ringRadius, euclidScaleAt, euclidMarkAngle, listedRound, isInverted, invertedAt, invertedDisc } from './euclid-chart.js';
import { BAND } from './euclid-rosette.js';
import {
  markShape, markHeading, marked, isRingOrder, markBadge, markInks, markMost, nameAbove, MARK_UNIT, MARK_FILL, MARK_REACH, CHOSEN_FROM, CHOSEN_LEAST, chosenRing, markGlow, DASH_LAP,
  MARK_SHAPE_MIN, MARK_BADGE_MIN, markRefScale, markLocalRadius, largeMarkSize, plainMarkSize, markPen, markArrowOpts, cardArrowOpts, isPort, isBend,
  mirrorInk, mirrorInk4, transInk, transInk4, glideInk, planeGlideInk, mirrorPen, dashPen, flatLineRoom, glowInk, markGlowInk, plateInk, refusedInk, underCutInk, beyondInk, themeOf, generatorLineSample, arrowHeadsPath,
  euclidArrowSpec, euclidCurveArrowPlacements, euclidDashSpec, euclidLineCoord,
} from './marks.js';
import { clipS2Runs, cutAtLimb } from './sphere-draw.js';
import { appendSphereMark } from './sphere-marks.js';
import { steppedPath } from './line-steps.js';
import { apply3, clamp01, mix3, mod, smoothstep } from './gl-math.js';
import { fillBand, outlinesFirst, roundKeep, roundOutline, noteSpan, paintFigures, COMMA_ROUND_PX, recordMarkStat, bucketAsCard, LIT_FINER, bucketInMap, featureCount, conesByFeature, collarPlaces, collarTiers, tierMap, tierBody, tierWide, wayRound, runsBack, sideInPiece, paintCollarTiers, ringStep, fillMarks, paintLitApart, marksByLook, rimHalf, glowHalf, gapHalf, paintOver, paintPile, paintChosenBands, EDGE_FLOOR, openChart, strokeDisc, shadeLimb, chosenLook, GLOW_WIDE, NONE, shutAt, NOBODY } from './paint-2d.js';
import { drawNames, createCopyLabelChooser } from './copy-labels.js';
import { isChosenLine, litEntries } from './scene-by-feature.js';
import { shutterOn, strokeBy, smearMarks, smearRings, strokeGlows, ringsPath, smearBadges, inkAt, GLOW_LIGHT } from './pane-shutter.js';
import { calmMotion } from './browser.js';
import { createSubE2Cache } from './smooth.js';
import { PROJ_MAX_R, apartOf, coverFar, farFrom, lightOf, listEnd, smallOf, underFar } from './euclid-far.js';
import { atlasWoven } from './domain-bake.js';
import { PLANE_ID, PROJ_ID, RIEMANN_ID, RING_ID } from './chart-ids.js';

const TAU = 2 * Math.PI;
const RING_HALF = 8; // Math.PI * (8 / Math.PI)
const SIGHT_PX = 40;        // what is this near to the picture is traced: half a line's width, an arrowhead
const BRIEF_POINTS = 400000;  // a stand-in (stand-in.js) lays copies of so many points, 60 to 120 ms of script on the M4 mini, and the print's mean behind them; half as many on the inverted plane, where each side is laid round infinity (onBall)
const NAME_LEAST = 40;      // a feature's name stands only where a unit of the plane is drawn this many css pixels long or longer

// Reusable scratch buffers
let scX = new Float64Array(256), scY = new Float64Array(256), scK = new Float64Array(256);

function ensureScratch(n) {
  if (scX.length < n) {
    const cap = Math.max(n + 64, scX.length * 2);
    scX = new Float64Array(cap);
    scY = new Float64Array(cap);
    scK = new Float64Array(cap);
  }
}

/** How many px the plane's unit has at zoom 1, on a wallpaper's charts that show the whole plane: the scale at which the folding painter lays its one piece (domain-bake.js, resolveEuclidTargetScale), whose bands and edges have their px there and grow with the chart from that. 0: elsewhere. */
const pieceScale = (o, G) => (G.chartId !== RING_ID && G.subtype === 'wallpaper' && o.scaleE > 0 ? o.scaleE / (o.zoom || G.zoom || 1) : 0);

function signedArea2D(pts) {
  let a = 0;
  const m = pts.length;
  for (let i = 0; i < m; i++) {
    const p = pts[i], q = pts[(i + 1) % m];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a;
}

/**
 * Lift a 2D Euclidean point (x, y) to unit sphere S^2 in Riemann view space: [px, py, pz].
 */
function euclidToS2View(G, x, y) {
  const ax = x / G.stereoR, ay = y / G.stereoR, inv = 1 / (1 + ax * ax + ay * ay);
  return apply3(G.riemannView, [2 * ax * inv, 2 * ay * inv, (1 - (ax * ax + ay * ay)) * inv]);
}

/** Is what lies within `more` px of the box about the points a and b of the ball, as it is seen, in the picture? */
function inSight({ cx, cy, Rpx, W, H }, a, b, more) {
  const x = cx + 0.5 * Rpx * (a[0] + b[0]), y = cy - 0.5 * Rpx * (a[1] + b[1]);
  const hx = 0.5 * Rpx * Math.abs(a[0] - b[0]) + more, hy = 0.5 * Rpx * Math.abs(a[1] - b[1]) + more;
  return x > -hx && x < W + hx && y > -hy && y < H + hy;
}

/** Is a copy in the picture that stands at the point q of the plane and reaches `reach` of its units? Far in on the ball most stand beside it: ∗632 has eight thousand of its Drops, 40 s of outlines. */
function copyInSight(G, q, reach) {
  const at = euclidToS2View(G, q[0], q[1]);
  if (isInverted(G)) {
    // (there the disc about it is a disc, or, with the plane's origin in it, all that is outside of one; and nothing of it comes nearer to infinity than its farthest place on the plane)
    const { x, y, past, k } = invertedAt(G), far = Math.hypot(q[0], q[1]), { out, r } = invertedDisc(k, far, reach);
    if (k / (far + reach) > past + SIGHT_PX) return false;
    if (r < 0) return true;
    const dx = G.cx + G.Rpx * at[0] - x, dy = G.cy - G.Rpx * at[1] - y, by = (out * k) / far / (Math.hypot(dx, dy) || 1), mx = x + by * dx, my = y + by * dy;
    return Math.hypot(Math.max(0, -mx, mx - G.W), Math.max(0, -my, my - G.H)) < 1.02 * r + SIGHT_PX;
  }
  // (by how fast the scale can grow on its way in)
  const k = (2 * G.Rpx) / G.stereoR / (1 + (q[0] * q[0] + q[1] * q[1]) / (G.stereoR * G.stereoR));
  return inSight(G, at, at, reach * Math.exp(reach / G.stereoR) * k + SIGHT_PX);
}

/**
 * Places of the plane, in turn, as places of the ball. On the inverted plane the way between two of them by its origin is a wide arc about infinity, across the picture from its chord: there with places
 * between, where it goes through the picture, until no chord is a quarter of a pixel off it.
 */
function onBall(G, pts, closed = true) {
  const S = pts.map((q) => euclidToS2View(G, q[0], q[1]));
  if (!isInverted(G) || S.length < 2) return S;
  const out = [S[0]], lay = (p, a, q, b, depth) => {
    const w = [0.5 * (p[0] + q[0]), 0.5 * (p[1] + q[1])], m = euclidToS2View(G, w[0], w[1]), bend = m[2] < 0 ? Infinity : G.Rpx * Math.hypot(m[0] - 0.5 * (a[0] + b[0]), m[1] - 0.5 * (a[1] + b[1]));
    if (!(bend > 0.25) || depth > 24 || Math.max(a[2], b[2]) < 0 || !inSight(G, a, b, bend + SIGHT_PX)) { out.push(b); return; }
    lay(p, a, w, m, depth + 1); lay(w, m, q, b, depth + 1);
  };
  for (let i = 1; i < S.length + (closed ? 1 : 0); i++) { const j = i % S.length; lay(pts[i - 1], S[i - 1], pts[j], S[j], 0); }
  if (closed) out.pop();
  return out;
}

/** A band on the inverted plane that is anywhere so wide, px, is laid by its outline: along its way it grows, from px to screens, which no stroke does. */
const OUTLINE_PX = 8;
/** The outline of a band through the places `pts` of the plane, in turn, and `half` of its units to either side of them, with the band to its left. An open one goes on by a little past its ends, over which the next copy's begins. */
function bandOutline(pts, half, open) {
  const n = pts.length, right = [], left = [], way = (a, b) => { const x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
  for (let i = 0; i < (open ? n : n + 1); i++) {
    const b = pts[i % n], come = open && i === 0 ? null : way(pts[(i + n - 1) % n], b), go = open && i === n - 1 ? come : way(b, pts[(i + 1) % n]), [px, py] = come || go, x = px + go[0], y = py + go[1], k = (2 * half) / Math.max(1, x * x + y * y);
    const past = !open || (i > 0 && i < n - 1) ? 0 : i ? 0.25 * half : -0.25 * half, bx = b[0] + past * go[0], by = b[1] + past * go[1];
    right.push([bx + k * y, by - k * x]); left.push([bx - k * y, by + k * x]);
  }
  return right.concat(left.reverse());
}
/**
 * The stretches of a band on the inverted plane that come into the picture or near it, each { pts, open }: its places as far as they lie `least` from the plane's origin, with a little more at either end; or all of it, as it is. (That origin is behind the
 * ball, whose edge is 48,000 px off: an outline that goes by there, as the line round a cell does that has a corner on it, was closed round the whole of the edge, and all of the pane was ink)
 */
function stretchesInSight(pts, open, least) {
  const n = pts.length, isNear = pts.map(([x, y]) => x * x + y * y > least * least), from = open ? 0 : Math.max(0, isNear.indexOf(false)), out = [];
  if (isNear.every(Boolean)) return [{ pts, open }];
  const toward = (a, b) => { for (let t = 1; ; t *= 0.8) { const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; if (t < 0.01 || p[0] * p[0] + p[1] * p[1] > (least * least) / 4) return p; } };
  let run = null;
  for (let k = 0; k < (open ? n : n + 1); k++) {
    const i = (from + k) % n, p = pts[i];
    if (isNear[i]) { if (!run) out.push({ pts: (run = k ? [toward(p, pts[(i + n - 1) % n])] : []), open: true }); run.push(p); } else if (run) { run.push(toward(run.at(-1), p)); run = null; }
  }
  return out;
}

/** Runs of points of the ball as lines, those stretches of them that the picture has. (At a thousand times a line goes on for three million px round the ball, and a dashed one is stroked dash by dash.) */
function traceS2Runs(path, runs, G) {
  const { cx, cy, Rpx } = G;
  for (const { pts, closed } of runs) {
    let on = false, whole = closed;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      if (!inSight(G, a, b, SIGHT_PX)) { on = whole = false; continue; }
      if (!on) path.moveTo(cx + Rpx * a[0], cy - Rpx * a[1]);
      path.lineTo(cx + Rpx * b[0], cy - Rpx * b[1]);
      on = true;
    }
    if (whole) path.closePath();
  }
}

function traceS2ProjSpan(path, pts, cx, cy, Rpx, minDim, commaStats) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const px = cx + Rpx * pts[i][0], py = cy - Rpx * pts[i][1];
    if (commaStats && Number.isFinite(px) && Number.isFinite(py)) {
      if (px < minX) minX = px; if (px > maxX) maxX = px;
      if (py < minY) minY = py; if (py > maxY) maxY = py;
    }
    if (i === 0) path.moveTo(px, py); else path.lineTo(px, py);
  }
  if (commaStats && maxX >= minX && maxY >= minY) noteSpan(commaStats, minX, maxX, minY, maxY, minDim);
  shutAt(path, cx + Rpx * pts[0][0], cy - Rpx * pts[0][1]);
}

/**
 * Trace a closed S^2 polygon (in view space, CCW around interior) clipped against pz >= 0 with smooth limb arcs. On the inverted plane
 * one with the plane's origin in it, which is behind the ball, is all of the picture but what its line goes round.
 */
export function traceS2Fill(path, wCCW, G, commaStats = null, hasOrigin = isInverted(G) && signedArea2D(wCCW) < 0) {
  const m = wCCW.length;
  if (m < 3) return false;
  let anyIn = false, allIn = true;
  let startOut = -1;
  for (let i = 0; i < m; i++) {
    if (wCCW[i][2] >= 0) anyIn = true;
    else { allIn = false; if (startOut < 0) startOut = i; }
  }
  if (!anyIn) return false;
  const { cx, cy, Rpx, W, H } = G;
  const minDim = Math.max(1, Math.min(W || (2 * cx), H || (2 * cy)));
  if (allIn) {
    if (hasOrigin) { const m = SIGHT_PX; path.moveTo(-m, H + m); path.lineTo(W + m, H + m); path.lineTo(W + m, -m); path.lineTo(-m, -m); shutAt(path, -m, H + m); }
    traceS2ProjSpan(path, wCCW, cx, cy, Rpx, minDim, commaStats);
    return true;
  }
  const runs = [];
  let curRun = null;
  for (let step = 0; step < m; step++) {
    const a = wCCW[(startOut + step) % m], b = wCCW[(startOut + step + 1) % m];
    const inA = a[2] >= 0, inB = b[2] >= 0;
    if (!inA && inB) {
      const en = cutAtLimb(a, b);
      curRun = { pts: [en, b], enAng: Math.atan2(en[1], en[0]), exAng: 0 };
    } else if (inA && inB) {
      if (curRun) curRun.pts.push(b);
    } else if (inA && !inB && curRun) {
      const ex = cutAtLimb(a, b);
      curRun.pts.push(ex);
      curRun.exAng = Math.atan2(ex[1], ex[0]);
      runs.push(curRun);
      curRun = null;
    }
  }
  if (!runs.length) return false;

  const events = [];
  for (let r = 0; r < runs.length; r++) {
    events.push({ kind: 'en', runIdx: r, ang: mod(runs[r].enAng, TAU) });
    events.push({ kind: 'ex', runIdx: r, ang: mod(runs[r].exAng, TAU) });
  }
  events.sort((a, b) => (a.ang !== b.ang ? a.ang - b.ang : a.kind === b.kind ? a.runIdx - b.runIdx : a.kind === 'ex' ? -1 : 1));

  const nEv = events.length;
  const usedEntry = new Array(runs.length).fill(false);
  const nextRun = new Array(runs.length).fill(-1);
  for (let i = 0; i < nEv; i++) {
    const ev = events[i];
    if (ev.kind !== 'ex') continue;
    const nxt = events[(i + 1) % nEv];
    if (nxt.kind === 'en' && !usedEntry[nxt.runIdx]) {
      nextRun[ev.runIdx] = nxt.runIdx;
      usedEntry[nxt.runIdx] = true;
    }
  }
  for (let i = 0; i < nEv; i++) {
    const ev = events[i];
    if (ev.kind !== 'ex' || nextRun[ev.runIdx] >= 0) continue;
    for (let off = 1; off < nEv; off++) {
      const cand = events[(i + off) % nEv];
      if (cand.kind === 'en' && !usedEntry[cand.runIdx]) {
        nextRun[ev.runIdx] = cand.runIdx;
        usedEntry[cand.runIdx] = true;
        break;
      }
    }
  }

  const visited = new Array(runs.length).fill(false);
  let drew = false;
  for (let start = 0; start < runs.length; start++) {
    if (visited[start]) continue;
    const sub = [];
    let r = start;
    while (r >= 0 && !visited[r]) {
      visited[r] = true;
      const run = runs[r];
      for (let i = 0; i < run.pts.length; i++) sub.push(run.pts[i]);
      const nr = nextRun[r];
      if (nr >= 0) {
        const a0 = run.exAng, a1 = runs[nr].enAng;
        const da = ((a1 - a0) % TAU + TAU) % TAU;
        if (da > 1e-4 && da < TAU - 1e-4) {
          const steps = Math.max(1, Math.ceil(da / 0.16));
          for (let s = 1; s < steps; s++) {
            const a = a0 + (da * s) / steps;
            sub.push([Math.cos(a), Math.sin(a), 0]);
          }
        }
      }
      r = nr;
      if (r === start) break;
    }
    if (sub.length < 3) continue;
    traceS2ProjSpan(path, sub, cx, cy, Rpx, minDim, commaStats);
    drew = true;
  }
  return drew;
}

/**
 * A line of the plane on Riemann's sphere, a circle through the plane's infinity: at(u) for u from -π to π, at N places
 * round it, and between them where it goes through the picture, until no chord is a quarter of a pixel off it. (At a
 * thousand times a 72nd of the circle is thirty pictures long, and its chord 120 px off.)
 */
function sampleBallCircle(G, at, N, fades = false) {
  const pts = [at(-Math.PI)];
  // (a line fades where its neighbours come near, by the scale at the ends of a stretch. The inverted plane has infinity in the pane, and such a stretch may be all of the way there: it is no longer than a third of what it is from that)
  const far = fades && isInverted(G) ? invertedAt(G) : null, px = (p, x, y) => Math.hypot(G.cx + G.Rpx * p[0] - x, G.cy - G.Rpx * p[1] - y);
  const toInfinity = (a, m, b) => !!far && px(a, G.cx + G.Rpx * b[0], G.cy - G.Rpx * b[1]) > Math.max(4, px(m, far.x, far.y) / 3);
  const lay = (u0, a, u1, b) => {
    const u = 0.5 * (u0 + u1), m = at(u), bend = G.Rpx * Math.hypot(m[0] - 0.5 * (a[0] + b[0]), m[1] - 0.5 * (a[1] + b[1]));
    if (!(bend > 0.25 || toInfinity(a, m, b)) || Math.max(a[2], m[2], b[2]) < 0 || !inSight(G, a, b, bend + SIGHT_PX)) { pts.push(b); return; }
    lay(u0, a, u, m); lay(u, m, u1, b);
  };
  for (let i = 1; i <= N; i++) { const u = -Math.PI + (TAU * i) / N; lay(u - TAU / N, pts.at(-1), u, i < N ? at(u) : pts[0]); }
  return pts;
}

/**
 * Sample an infinite Euclidean line p + s * t into a closed S^2 circle in Riemann view space.
 */
function sampleLineRiemannS2(p, t, G, N = 72) {
  const tl = Math.hypot(t[0], t[1]) || 1;
  const ux = t[0] / tl, uy = t[1] / tl;
  const dot = p[0] * ux + p[1] * uy;
  const px0 = p[0] - dot * ux, py0 = p[1] - dot * uy;
  const r0 = Math.hypot(px0, py0) / G.stereoR;
  const sScale = G.stereoR * Math.sqrt(1 + r0 * r0);
  return sampleBallCircle(G, (u) => { const s = sScale * Math.tan(0.5 * u); return euclidToS2View(G, px0 + s * ux, py0 + s * uy); }, N, true);
}

/**
 * Bucket S^2-clipped runs of a periodic wallpaper line by local spacing in CSS pixels so lines fade
 * smoothly toward the infinity pole instead of crowding on top of (0,0,-1), returning a 3-bit mask.
 */
function traceS2FadeRuns(buckets, runs, G, step) {
  const { cx, cy, Rpx, riemannView: Rv, stereoR } = G;
  const scaleBase = Rpx / Math.max(1e-6, stereoR);
  const qzOf = (pt) => Rv[2] * pt[0] + Rv[5] * pt[1] + Rv[8] * pt[2];
  let mask = 0;
  for (let r = 0; r < runs.length; r++) {
    const rp = runs[r].pts;
    if (!rp || rp.length < 2) continue;
    const lastIdx = [-1, -1, -1, -1];
    for (let i = 0; i < rp.length - 1; i++) {
      let a = rp[i], b = rp[i + 1];
      let sa = step * scaleBase * Math.max(0, 1 + qzOf(a));
      let sb = step * scaleBase * Math.max(0, 1 + qzOf(b));
      if (sa < 0.9 && sb < 0.9) continue;
      if (sa < 0.9 || sb < 0.9) {
        const t = (0.9 - sa) / (sb - sa);
        const cut = mix3(a, b, t);
        if (sa < 0.9) { a = cut; sa = 0.9; lastIdx[0] = lastIdx[1] = lastIdx[2] = lastIdx[3] = -1; }
        else { b = cut; sb = 0.9; }
      }
      if (!inSight(G, a, b, SIGHT_PX)) continue;
      const stepPx = 0.5 * (sa + sb);
      const ax = cx + Rpx * a[0], ay = cy - Rpx * a[1];
      const bx = cx + Rpx * b[0], by = cy - Rpx * b[1];
      const bi = stepPx >= 6.0 ? 3 : stepPx >= 3.2 ? 2 : stepPx >= 1.8 ? 1 : 0;
      const pth = buckets[bi];
      if (lastIdx[bi] !== i) pth.moveTo(ax, ay);
      pth.lineTo(bx, by);
      lastIdx[bi] = i + 1;
      mask |= (1 << bi);
    }
  }
  return mask;
}

/** Four paths for a kind of line, the faintest first (traceS2FadeRuns), and how strongly each is stroked. by: how wide it is, { pen, room }, where it narrows with the copies (line-steps.js). */
const fourPaths = (G, by = null) => Array.from({ length: 4 }, () => (by ? steppedPath(G, { ...by, flat: true }) : new Path2D()));
const LINE_FADE_MULTS = [0.07, 0.22, 0.55, 1.0];
/** So much of a lap a dash has; dashes that begin so near to one another, px, are a whole line with as much ink; and in a stretch so long, px, a lap is as long at both its ends. */
const DASH_PART = 7 / 12, LEAST_LAP = 3, LAP_HOLDS = 20;
/** What lays a line in dashes, each where it lies on the plane: into `path`, and where they cannot be told apart whole into `fine`. lapsAt(x, y): how many laps along the line that place of the picture is; isSeen(x0, y0, x, y): may a stretch be in the picture? (Near by one is thousands of px long.) */
function inDashes(path, fine, lapsAt, isSeen) {
  let x0 = 0, y0 = 0, s0 = NaN;
  function piece(x, y) {
    if (isSeen(x0, y0, x, y)) {
      if (Number.isNaN(s0)) s0 = lapsAt(x0, y0);
      const s1 = lapsAt(x, y), a = Math.min(s0, s1), b = Math.max(s0, s1), at = (s) => { const t = (s - s0) / (s1 - s0); return [x0 + t * (x - x0), y0 + t * (y - y0)]; };
      if (Math.hypot(x - x0, y - y0) < LEAST_LAP * (b - a)) { fine.moveTo(x0, y0); fine.lineTo(x, y); }
      else for (let k = Math.floor(a); k < b; k++) { const from = Math.max(a, k), to = Math.min(b, k + DASH_PART); if (to > from) { path.moveTo(...at(from)); path.lineTo(...at(to)); } }
      s0 = s1;
    } else s0 = NaN;
    x0 = x; y0 = y;
  }
  return {
    moveTo(x, y) { x0 = x; y0 = y; s0 = NaN; },
    lineTo(x, y) { const u = x0, v = y0, n = isSeen(u, v, x, y) ? Math.ceil(Math.hypot(x - u, y - v) / LAP_HOLDS) : 1; for (let i = 1; i <= n; i++) piece(u + ((x - u) * i) / n, v + ((y - v) * i) / n); },
  };
}
/** A path that takes nothing. */
const NO_PEN = { moveTo() {}, lineTo() {} };
function strokeLineFades(ctx, paths, mask) {
  for (let bi = 0; bi < 4; bi++) {
    if (!(mask & (1 << bi))) continue;
    ctx.globalAlpha = LINE_FADE_MULTS[bi];
    if (paths[bi].stroke) paths[bi].stroke(ctx); else ctx.stroke(paths[bi]);
  }
}

/** Does x lie outside the one turn of the strip that the ring shows? (each feature is drawn once, in that turn) */
const offRing = (p, x) => p.chartId === RING_ID && (x < -p.ringHalf - 1e-6 || x >= p.ringHalf - 1e-6);
/** Is a feature at the point q not drawn: outside the ring's turn, or too far out on the projective disc? */
const offChart = (p, q) => offRing(p, q[0]) || (p.chartId === PROJ_ID && Math.hypot(q[0], q[1]) > PROJ_MAX_R);

/** The inner and the outer radius of a frieze bent into the ring, by its open lines (null: it has none); of one line alone, the strip's own two edges. */
export function ringEdges(G, lines) {
  let n = 0, a = 0, b = 0;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l || !l.open || !l.p || !l.t) continue;
    const r = ringRadius(G, Math.abs(l.t[1]) < 1e-4 ? l.p[1] : Math.hypot(l.p[0], l.p[1]) * (l.p[1] >= 0 ? 1 : -1));
    if (n === 0) a = r; else if (n === 1) b = r;
    n++;
  }
  if (!n) return null;
  return n > 1 ? [Math.min(a, b), Math.max(a, b)] : [G.ringMid * Math.exp(-BAND / G.ringKappa), G.ringMid * Math.exp(BAND / G.ringKappa)];
}

/** Two points of a band's outline, each side of its line at (x, y): the i-th down the one side, and its partner on the way back. (ox, oy): from the line to that partner. */
function putSides(pts, i, x, y, ox, oy) {
  pts[i] = [x - ox, y - oy, 1];
  pts[pts.length - 1 - i] = [x + ox, y + oy, 1];
}

/**
 * The outline of a band, `half` wide to each side of the line or the stretch l: points of the plane; of a line on the
 * Riemann sphere, points of the sphere as it is turned (euclidToS2View), for that band runs through the pole.
 */
function lineBand(p, l, half) {
  const { G, chartId, ringHalf } = p;
  if (l.a && l.b) {
    const dx = l.b[0] - l.a[0], dy = l.b[1] - l.a[1], dl = Math.hypot(dx, dy) || 1;
    const ux = dx / dl, uy = dy / dl, nx = -uy, ny = ux, N = 12, pts = new Array(2 * N + 2);
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      putSides(pts, i, l.a[0] + dx * t, l.a[1] + dy * t, nx * half, ny * half);
    }
    return pts;
  }
  const tl = Math.hypot(l.t[0], l.t[1]) || 1;
  const ux = l.t[0] / tl, uy = l.t[1] / tl, nx = -uy, ny = ux;
  if (chartId === RING_ID) {
    // Ring: horizontal lines wrap modulo 16 in x
    const wraps = Math.abs(uy) < 1e-4, N = wraps ? Math.max(72, Math.round(9 * ringHalf)) : 48, big = wraps ? ringHalf : 10, pts = new Array(2 * N + 2);
    for (let i = 0; i <= N; i++) {
      const s = -big + (2 * big * i) / N;
      if (wraps) putSides(pts, i, s, l.p[1], 0, half);
      else putSides(pts, i, l.p[0] + ux * s, l.p[1] + uy * s, nx * half, ny * half);
    }
    return pts;
  }
  const dot = l.p[0] * ux + l.p[1] * uy, px0 = l.p[0] - dot * ux, py0 = l.p[1] - dot * uy, N = 40;
  if (chartId === RIEMANN_ID) {
    // Riemann: sample both parallel edges via tan(u/2) up to south pole
    const r0 = Math.hypot(px0, py0) / G.stereoR, sScale = G.stereoR * Math.sqrt(1 + r0 * r0);
    const side = (off) => sampleBallCircle(G, (u) => { const s = sScale * Math.tan(0.5 * u); return euclidToS2View(G, px0 + s * ux + off * nx, py0 + s * uy + off * ny); }, N);
    return [...side(-half).slice(0, -1), ...side(half).reverse().slice(0, -1)];
  }
  const sScale = Math.max(2.0, G.projR), uMax = 0.47 * Math.PI, pts = new Array(2 * N + 2);
  for (let i = 0; i <= N; i++) {
    const s = sScale * Math.tan(-uMax + (2 * uMax * i) / N);
    putSides(pts, i, px0 + s * ux, py0 + s * uy, nx * half, ny * half);
  }
  return pts;
}

/** A line or a stretch of one: a point on it, its direction, and how long it is. */
function lineInfo(l) {
  const tl = l.a && l.b ? Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]) || 1 : Math.hypot(l.t[0], l.t[1]) || 1;
  const ux = l.a && l.b ? (l.b[0] - l.a[0]) / tl : l.t[0] / tl;
  const uy = l.a && l.b ? (l.b[1] - l.a[1]) / tl : l.t[1] / tl;
  const px = l.a && l.b ? l.a[0] : l.p[0];
  const py = l.a && l.b ? l.a[1] : l.p[1];
  return { px, py, ux, uy, len: l.a && l.b ? tl : Infinity, bounded: !!(l.a && l.b) };
}

/** The part of a band that runs along (ax, ay), `wa` to each side, within `wb` of the line it crosses at (px, py) at an angle of sine sinT. */
function crossingCell(px, py, ax, ay, wa, wb, sinT) {
  const La = wb / sinT;
  const nx = -ay, ny = ax;
  const pts = [];
  const sideN = 5;
  // Walk CCW around parallelogram centered at (px, py)
  for (let i = 0; i <= sideN; i++) {
    const u = -La + (2 * La * i) / sideN;
    pts.push([px + u * ax - wa * nx, py + u * ay - wa * ny, 1]);
  }
  for (let i = 1; i < sideN; i++) {
    const v = -wa + (2 * wa * i) / sideN;
    pts.push([px + La * ax + v * nx, py + La * ay + v * ny, 1]);
  }
  for (let i = sideN; i >= 0; i--) {
    const u = -La + (2 * La * i) / sideN;
    pts.push([px + u * ax + wa * nx, py + u * ay + wa * ny, 1]);
  }
  for (let i = sideN - 1; i >= 1; i--) {
    const v = -wa + (2 * wa * i) / sideN;
    pts.push([px - La * ax + v * nx, py - La * ay + v * ny, 1]);
  }
  return pts;
}

/** What a draw is given, with what a caller leaves out made up from the rest: the painters below take it as `p`. */
function pictureOf(o, G) {
  const sc = o.scene || {}, colors = o.colors || NONE, dark = !!o.dark, theme = themeOf(dark);
  const n = o.n !== undefined ? o.n : featureCount(o);
  const marksOff = o.marksOff !== undefined ? !!o.marksOff : o.marks === false;
  const selC = o.selC || (o.sel && o.sel.cones) || new Set(), selK = o.selK || (o.sel && o.sel.cuts) || new Set(), lit = o.mark || null;
  const chosen = marksOff && (selC.size > 0 || selK.size > 0 || !!(lit && lit.size));
  const conesAll = sc.cones || NONE, linesAll = sc.lines || NONE;
  const markStats = o.markStats || { n: {}, big: {}, dots: 0 };
  markStats.n = {}; markStats.big = {}; markStats.dots = 0;
  const commaStats = o.commaStats || { round: 0, plain: 0, sizes: (o.commas && o.commas.size) ? Array.from(o.commas.size) : [] };
  return {
    o, G, sc, colors, dark, n, selC, selK, byF: o.byF || conesByFeature(sc, n), markStats, commaStats,
    chartId: G.chartId,                   // (the projective disc, Riemann's sphere or the ring)
    ringHalf: G.ringHalf || (G.ringKappa > 0 ? Math.PI * G.ringKappa : RING_HALF),
    W: o.W ?? G.W, H: o.H ?? G.H, cx: o.cx ?? G.cx, cy: o.cy ?? G.cy, Rpx: o.Rpx ?? G.Rpx,
    ground: o.ground || theme.ground, edge: o.edge || theme.edge, ink: o.ink || theme.ink,
    isFluid: !!o.isFluid, overlayOnly: !!o.overlayOnly, over: !!o.over, marksOff,
    glDrewCones: !!o.glDrewCones, glDrewLines: !!o.glDrewLines, glDrewSegs: !!o.glDrewSegs,
    conesShown: o.conesShown || (!marksOff ? conesAll : chosen ? conesAll.filter((c) => selC.has(c.f) || !!(lit && lit.has(c.f))) : NONE),
    linesShown: o.linesShown || (!marksOff || !linesAll.length ? linesAll : linesAll.filter((l) => selK.has(l.c))),
    segsShown: o.segsShown !== undefined ? o.segsShown : (marksOff ? NONE : sc.segs || NONE),
    glidesShown: o.glidesShown !== undefined ? o.glidesShown : (marksOff ? NONE : sc.glides || NONE),
    least: 0,                             // (a copy where the plane's unit is smaller is left out: thinned)
    // (how many times as large as at zoom 1 the folding painter is to have the group's marks and its mirrors, for whom a wallpaper's zoom is a magnifying glass: domain-cell.js, packMarks. 0: this canvas keeps the picture, or another has the print. Until Thu 31 Dec
    // 2026 they were as large at every zoom, and at twice the size all of them doubled as the card's first picture came)
    mag: pieceScale(o, G) > 0 && !o.isFluid && !o.overlayOnly && !o.over && (!(o.weave && o.weave.length) || atlasWoven({ kind: 'E', chart: G.chart, model: o.model, print: o.print, woven: o.woven })) ? Math.max(1, o.zoom || G.zoom || 1) : 0,
    arrows: null, genStroked: false, genConeDrawn: false, generatorLine: null,
  };
}

/**
 * Create a stateful projected-Euclidean 2D canvas drawer.
 */
export function createEuclidDrawer(labelTracker) {
  const subE2 = createSubE2Cache();
  const textWidths = new Map();
  const labelChooser = createCopyLabelChooser();
  let lastPlaneView = null;
  const _proj = [0, 0, 0];

  // On the ring a horizontal step of the frieze rotates the entire outline.
  // Project a unit ring once per orientation, including reflected copies. The
  // centre, zoom and horizontal step are applied to the path and its meter together.
  const ringShapes = new WeakMap();
  function ringShape(poly, frame, T, kappa, points, step, round, outline, keep) {
    let shapes = ringShapes.get(poly);
    if (!shapes) { shapes = []; ringShapes.set(poly, shapes); }
    for (const s of shapes) {
      if (s.round === round && s.step === step && s.kappa === kappa && s.outline === outline && s.keep === keep
        && s.T[0] === T[0] && s.T[1] === T[1] && s.T[3] === T[3] && s.T[4] === T[4] && s.T[5] === T[5]
        && s.frame.every((v, i) => v === frame[i])) return s;
    }
    const unit = { chartId: RING_ID, cx: 0, cy: 0, ringMid: 1, ringKappa: kappa };
    const n = Math.ceil(points.length / step), xs = new Float64Array(n), ys = new Float64Array(n);
    const path = new Path2D();
    for (let i = 0; i < n; i++) {
      const q = points[i * step];
      projectEuclidInto(unit, [T[0] * q[0] + T[1] * q[1], T[3] * q[0] + T[4] * q[1] + T[5]], _proj);
      xs[i] = _proj[0]; ys[i] = _proj[1];
      if (!round) {
        if (i === 0) path.moveTo(xs[i], ys[i]); else path.lineTo(xs[i], ys[i]);
      }
    }
    if (round) outline(path, xs, ys, n); else shutAt(path, xs[0], ys[0]);
    const shape = { frame: frame.slice(0, 6), T: T.slice(0, 6), kappa, step, round, outline, keep, path, xs, ys };
    // Four orientations for the usual friezes, with room for a change of detail.
    if (shapes.length >= 8) shapes.shift();
    shapes.push(shape);
    return shape;
  }

  // ---- Frieze open-band tint (outside |y| > L/2 or BAND)
  // (o.tint: false, without it; true, with it though the picture is an overlay alone; 'only', nothing but that. On a ring that turns in a shutter it lies beside what turns: disc.js, layRingBase)
  function paintOpenTint(ctx, p) {
    const { G, chartId, W, H, cx, cy, dark, isFluid, linesShown } = p;
    const openLines = !p.over && (p.o.tint ?? !p.overlayOnly) && linesShown && linesShown.length
      ? linesShown.filter((l) => l && l.open && l.p && l.t)
      : NONE;
    if (!openLines.length) return;
    ctx.fillStyle = beyondInk(dark, isFluid);
    if (chartId === RING_ID) {
      // Ring: tint r < rInner and r > rOuter
      const [rInner, rOuter] = ringEdges(G, openLines);
      const pTint = new Path2D();
      pTint.moveTo(cx + rInner, cy);
      pTint.arc(cx, cy, rInner, 0, TAU, false);
      pTint.closePath();
      pTint.moveTo(0, 0); pTint.lineTo(W, 0); pTint.lineTo(W, H); pTint.lineTo(0, H); pTint.closePath();
      pTint.moveTo(cx + rOuter, cy);
      pTint.arc(cx, cy, rOuter, 0, TAU, true);
      pTint.closePath();
      ctx.fill(pTint);
    } else if (chartId === RIEMANN_ID) {
      // Riemann: clip spherical cap outside each open boundary to pz >= 0
      for (const l of openLines) {
        const tl = Math.hypot(l.t[0], l.t[1]) || 1;
        const ux = l.t[0] / tl, uy = l.t[1] / tl;
        const nx = -uy, ny = ux;
        const side = l.p[0] * nx + l.p[1] * ny >= 0 ? 1 : -1;
        const N = 48;
        const sPts = sampleLineRiemannS2(l.p, [side * ux, side * uy], G, N);
        // Sampled along (-uy, ux) cross (+ux, +uy): check E^2 orientation at s=0 toward +side*n
        // Tangent is side * u; normal into outward half-plane is side * n.
        // Left-hand normal of (side*u) is (-side*uy, side*ux) = side*n, so walking +side*u keeps outward half-plane on LEFT (CCW)!
        const pTint = new Path2D();
        if (traceS2Fill(pTint, sPts, G)) ctx.fill(pTint);
      }
    } else if (chartId === PROJ_ID) {
      // Projective disc: trace boundary line + outer rim arc
      const pTint = new Path2D();
      const big = PROJ_MAX_R;
      let any = false;
      for (const l of openLines) {
        const tl = Math.hypot(l.t[0], l.t[1]) || 1;
        const ux = l.t[0] / tl, uy = l.t[1] / tl;
        const nx = -uy, ny = ux;
        const side = l.p[0] * nx + l.p[1] * ny >= 0 ? 1 : -1;
        const N = 36;
        for (let i = 0; i <= N; i++) {
          const s = -big + (2 * big * i) / N;
          projectEuclidInto(G, [l.p[0] + ux * s, l.p[1] + uy * s, 1], _proj);
          if (i === 0) pTint.moveTo(_proj[0], _proj[1]); else pTint.lineTo(_proj[0], _proj[1]);
        }
        for (let i = 1; i < 16; i++) {
          const u = (Math.PI * i) / 16;
          const wx = l.p[0] + ux * big * Math.cos(u) + side * nx * big * Math.sin(u);
          const wy = l.p[1] + uy * big * Math.cos(u) + side * ny * big * Math.sin(u);
          projectEuclidInto(G, [wx, wy, 1], _proj);
          pTint.lineTo(_proj[0], _proj[1]);
        }
        pTint.closePath();
        any = true;
      }
      if (any) ctx.fill(pTint);
    }
  }

  // ---- Weave / Kagome
  // (a filled polygon or band of the plane, projected into a path)
  const traceE2BandPoly = (path, ptsE2, { G, chartId }) => {
    const m = ptsE2.length;
    if (m < 2) return false;
    if (chartId === PROJ_ID || chartId === RING_ID) {
      let x0 = 0, y0 = 0;
      for (let i = 0; i < m; i++) {
        projectEuclidInto(G, ptsE2[i], _proj);
        if (i === 0) path.moveTo(x0 = _proj[0], y0 = _proj[1]); else path.lineTo(_proj[0], _proj[1]);
      }
      shutAt(path, x0, y0);
      return true;
    }
    const src = signedArea2D(ptsE2) < 0 ? ptsE2.slice().reverse() : ptsE2;
    return traceS2Fill(path, onBall(G, src), G);
  };

  const traceBandItem = (path, l, half, p) => {
    const stretch = l.a && l.b;
    if (stretch && offRing(p, 0.5 * (l.a[0] + l.b[0]))) return;
    const pts = lineBand(p, l, half);
    if (p.chartId === RIEMANN_ID && !stretch) traceS2Fill(path, pts, p.G); else traceE2BandPoly(path, pts, p);
  };

  function paintWeave(ctx, p) {
    const { o, G, dark, edge } = p;
    if (p.isFluid || p.overlayOnly || p.over || !o.weave || !o.weave.length) return;
    // (pxE: a band's dark edge is half a px wider than its share of the band (paint-2d.js, rimHalf), of the piece where the folding painter is to have the weave, and of this picture where it stays the canvas's. Until Thu 31 Dec 2026 it was of this one
    // everywhere, and at 8 times on Riemann's sphere the edges were 3 times as wide a second later)
    const folds = atlasWoven({ kind: 'E', chart: G.chart, model: o.model, print: o.print, woven: o.woven }), pxE = (folds && pieceScale(o, G)) || Math.max(20, isInverted(G) ? invertedAt(G).unit : G.originScale);
    if (o.woven) { paintKagomeWeave(ctx, p, pxE); return; }
    for (const g of o.weave) {
      const rim = new Path2D(), body = new Path2D(), glow = g.on ? new Path2D() : null;
      for (const l of g.lines) {
        if (!(l.half > 0)) continue;
        if (glow) traceBandItem(glow, l, glowHalf(l.half, pxE), p);
        traceBandItem(rim, l, rimHalf(l.half, pxE), p);
        traceBandItem(body, l, l.half, p);
      }
      if (glow) { ctx.fillStyle = glowInk(dark); ctx.fill(glow); }
      fillBand(ctx, rim, body, g.color, edge);
    }
  }

  function paintKagomeWeave(ctx, p, pxE) {
    const { o, G, chartId, ringHalf, dark, ground, edge } = p, GAP = o.gap || 0.5;
    const NP = o.weave.length;
    const P = o.weave.map((g) => ({ g, halo: new Path2D(), rim: new Path2D(), body: new Path2D(), glow: g.on ? new Path2D() : null, any: false }));
    for (let gi = 0; gi < NP; gi++) {
      const q = P[gi];
      for (const l of q.g.lines) {
        if (!(l.half > 0)) continue;
        if (q.glow) traceBandItem(q.glow, l, glowHalf(l.half, pxE), p);
        if (!q.g.on) traceBandItem(q.halo, l, gapHalf(l.half, GAP, pxE), p);
        traceBandItem(q.rim, l, rimHalf(l.half, pxE), p);
        traceBandItem(q.body, l, l.half, p);
        q.any = true;
      }
    }
    paintPile(ctx, P, ground, edge);
    // Pass 2: interlaced crossing cells (in reverse pile order so top-most group wins multi-way crossings)
    const cellP = P.map(() => ({ halo: new Path2D(), rim: new Path2D(), body: new Path2D(), any: false }));
    for (let i = 0; i < NP; i++) {
      const q = P[i];
      if (q.g.on || !q.any || !q.g.over || !q.g.over.length) continue;
      const cl = cellP[i];
      for (const j of q.g.over) {
        const r = P[j];
        if (!r || r.g.on || !r.any) continue;
        for (const a of q.g.lines) {
          if (!(a.half > 0)) continue;
          const la = lineInfo(a);
          const rimA = rimHalf(a.half, pxE), haloA = gapHalf(a.half, GAP, pxE);
          for (const b of r.g.lines) {
            if (!(b.half > 0)) continue;
            const lb = lineInfo(b);
            const det = la.ux * lb.uy - la.uy * lb.ux;
            const sinT = Math.abs(det);
            if (sinT < 1e-4) continue;
            const dx = lb.px - la.px, dy = lb.py - la.py;
            const sa = (dx * lb.uy - dy * lb.ux) / det;
            const sb = (dx * la.uy - dy * la.ux) / det;
            if (la.bounded && (sa < -0.1 || sa > la.len + 0.1)) continue;
            if (lb.bounded && (sb < -0.1 || sb > lb.len + 0.1)) continue;
            const ix = la.px + sa * la.ux, iy = la.py + sa * la.uy;
            if (chartId === PROJ_ID && Math.hypot(ix, iy) > PROJ_MAX_R) continue;
            if (chartId === RING_ID && (ix < -ringHalf - 0.5 || ix >= ringHalf - 0.5)) continue;
            const haloB = gapHalf(b.half, GAP, pxE);
            if (chartId === RIEMANN_ID && ((!isInverted(G) && euclidToS2View(G, ix, iy)[2] < -0.15) || !copyInSight(G, [ix, iy], (haloA + haloB) / sinT))) continue;
            const padB = 0.02;
            traceE2BandPoly(cl.halo, crossingCell(ix, iy, la.ux, la.uy, haloA, haloB, sinT), p);
            traceE2BandPoly(cl.rim, crossingCell(ix, iy, la.ux, la.uy, rimA, haloB + 0.5 * padB, sinT), p);
            traceE2BandPoly(cl.body, crossingCell(ix, iy, la.ux, la.uy, a.half, haloB + padB, sinT), p);
            cl.any = true;
          }
        }
      }
    }
    for (let i = NP - 1; i >= 0; i--) if (cellP[i].any) paintOver(ctx, cellP[i], P[i].g.color, ground, edge);
    paintChosenBands(ctx, P, edge, dark);
  }

  // ---- Commas / Scrolls / Pinwheels / Drops
  function paintCommasEuclid(ctx, p) {
    const { o, G, chartId, cx, cy, Rpx, over, sc, colors, n, byF, selC, commaStats } = p, roundPx = o.COMMA_ROUND_PX || COMMA_ROUND_PX;
    if (p.isFluid || p.overlayOnly || !o.commas || !o.commas.polys) return;
    const minDimEu = Math.max(1, Math.min(G.W || (2 * cx), G.H || (2 * cy)));
    const trackSpan = (xs, ys, count, place = null) => {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (let i = 0; i < count; i++) {
        const px = place ? place.a * xs[i] + place.c * ys[i] + place.e : xs[i];
        const py = place ? place.b * xs[i] + place.d * ys[i] + place.f : ys[i];
        if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
      }
      if (maxX > 0 && minX < (G.W || Infinity) && maxY > 0 && minY < (G.H || Infinity)) noteSpan(commaStats, minX, maxX, minY, maxY, minDimEu);
    };
    for (let f = n - 1; f >= 0; f--) {
      const fillPolys = o.commas.polys[f], C = o.commas.frames && o.commas.frames[f], size = o.commas.size && o.commas.size[f];
      if (!fillPolys || !C || !size) continue;
      const underPolys = !over && o.commas.under && o.commas.under[f] && o.commas.under[f].length ? o.commas.under[f] : null;
      const list = (o.commas.usesRims && o.commas.usesRims[f] && sc.rims)
        ? sc.rims.filter((r) => r.f === f)
        : (byF[f] || NONE);
      if (!list.length) continue;
      const C0 = C[0], C1 = C[1], C2 = C[2], C3 = C[3], C4 = C[4], C5 = C[5];
      for (let layer = underPolys ? 0 : 1; layer < 2; layer++) {
        const polys = layer ? fillPolys : underPolys;
        const path = new Path2D();
        const pre = new Array(polys.length);
        let reach = 0;                                    // (how far the figure goes from the middle of its first outline)
        for (let pi = 0; pi < polys.length; pi++) {
          const poly = polys[pi], mAll = poly.length;
          const allPts = new Array(mAll);
          let sumX = 0, sumY = 0;
          for (let j = 0; j < mAll; j++) {
            const q = poly[j], q0 = q[0], q1 = q[1], q2 = q[2] ?? 1;
            const rx = C0 * q0 + C1 * q1 + C2 * q2;
            const ry = C3 * q0 + C4 * q1 + C5 * q2;
            allPts[j] = [rx, ry, 1];
            sumX += rx; sumY += ry;
          }
          const keep = roundKeep(poly, false), mKeep = keep.length;
          const keepPts = new Array(mKeep);
          for (let j = 0; j < mKeep; j++) keepPts[j] = allPts[keep[j]];
          pre[pi] = { allPts, mAll, keepPts, mKeep, cent: [sumX / mAll, sumY / mAll] };
          for (const q of allPts) reach = Math.max(reach, Math.hypot(q[0] - pre[0].cent[0], q[1] - pre[0].cent[1]));
        }
        for (const c of list) {
          if (over && !selC.has(f)) continue;
          if (offChart(p, c.p)) continue;
          const T = c.T;
          const T0 = T[0], T1 = T[1], T2 = T[2];
          const T3 = T[3], T4 = T[4], T5 = T[5];

          const cxW = T0 * pre[0].cent[0] + T1 * pre[0].cent[1] + T2;
          const cyW = T3 * pre[0].cent[0] + T4 * pre[0].cent[1] + T5;
          let kScale = euclidScaleAt(G, [cxW, cyW, 1]);
          if (chartId === RIEMANN_ID) {
            // On Riemann, check if copy centroid or any part could be on front hemisphere
            const s2c = euclidToS2View(G, cxW, cyW);
            if ((s2c[2] < -0.45 && size < 1.5 && !isInverted(G)) || !copyInSight(G, [cxW, cyW], reach)) continue;
            if (kScale <= 0) kScale = G.Rpx / G.stereoR;
          }
          if (kScale * size < 1.35 || kScale < p.least) continue;
          const large = kScale * size >= roundPx, wantRound = large && !isInverted(G);   // (whose copies go round about infinity: by all of their places)
          const step = large ? 1 : (kScale * size < 2.2 ? 2 : 1);

          let ringPlace = null;
          if (chartId === RING_ID && typeof path.addPath === 'function') {
            const angle = T2 / G.ringKappa, a = G.ringMid * Math.cos(angle), b = G.ringMid * Math.sin(angle);
            ringPlace = { a, b, c: -b, d: a, e: G.cx, f: G.cy };
          }
          for (let pi = 0; pi < pre.length; pi++) {
            const pr = pre[pi];
            const srcPts = wantRound ? pr.keepPts : pr.allPts;
            const m = srcPts.length;
            if (ringPlace) {
              const shape = ringShape(polys[pi], C, T, G.ringKappa, srcPts, step, wantRound, roundOutline, roundKeep);
              path.addPath(shape.path, ringPlace);
              if (layer) {
                trackSpan(shape.xs, shape.ys, shape.xs.length, ringPlace);
                if (wantRound) commaStats.round++; else commaStats.plain++;
              }
            } else if (chartId === RIEMANN_ID) {
              // Riemann: round when wholly in front hemisphere, else clipS2Fill
              const wPts = new Array(pr.mKeep);
              let allFront = true;
              if (wantRound) {
                for (let j = 0; j < pr.mKeep; j++) {
                  const q = pr.keepPts[j];
                  const wx = T0 * q[0] + T1 * q[1] + T2, wy = T3 * q[0] + T4 * q[1] + T5;
                  const s2 = euclidToS2View(G, wx, wy);
                  wPts[j] = s2;
                  if (!(s2[2] >= 0)) { allFront = false; break; }
                }
              } else {
                allFront = false;
              }
              if (wantRound && allFront) {
                ensureScratch(pr.mKeep);
                for (let j = 0; j < pr.mKeep; j++) {
                  scX[j] = cx + Rpx * wPts[j][0];
                  scY[j] = cy - Rpx * wPts[j][1];
                }
                roundOutline(path, scX, scY, pr.mKeep);
                if (layer) {
                  trackSpan(scX, scY, pr.mKeep);
                  commaStats.round++;
                }
              } else {
                const fullPts = [];
                for (let j = 0; j < pr.mAll; j += step) {
                  const q = pr.allPts[j];
                  fullPts.push([T0 * q[0] + T1 * q[1] + T2, T3 * q[0] + T4 * q[1] + T5, 1]);
                }
                if (signedArea2D(fullPts) < 0) fullPts.reverse();
                const s2Full = onBall(G, fullPts);
                if (traceS2Fill(path, s2Full, G, layer ? commaStats : null) && layer) commaStats.plain++;
              }
            } else {
              // Proj or Ring
              const count = wantRound ? pr.mKeep : Math.ceil(pr.mAll / step);
              ensureScratch(count);
              let idx = 0;
              for (let j = 0; j < m; j += (wantRound ? 1 : step)) {
                const q = srcPts[j];
                const wx = T0 * q[0] + T1 * q[1] + T2, wy = T3 * q[0] + T4 * q[1] + T5;
                projectEuclidInto(G, [wx, wy, 1], _proj);
                scX[idx] = _proj[0];
                scY[idx] = _proj[1];
                idx++;
              }
              if (wantRound) {
                roundOutline(path, scX, scY, idx);
                if (layer) { trackSpan(scX, scY, idx); commaStats.round++; }
              } else {
                for (let j = 0; j < idx; j++) {
                  if (j === 0) path.moveTo(scX[0], scY[0]); else path.lineTo(scX[j], scY[j]);
                }
                shutAt(path, scX[0], scY[0]);
                if (layer) { trackSpan(scX, scY, idx); commaStats.plain++; }
              }
            }
          }
        }
        paintFigures(ctx, path, colors[f] || '#0072B2', !layer, selC.has(f), p);
      }
    }
  }

  // ---- Collars / Pebbles / Rings / Ripples
  function paintCollarsEuclid(ctx, p) {
    const { o, G, chartId, cx, cy, Rpx, dark, edge, sc, colors, n, byF, selC } = p, RIB = o.ribbon || 0.075, levelGap = o.levelGap || 0;
    if (p.isFluid || p.overlayOnly || p.over || !o.collar || !o.collar.length) return;
    const bucketStep = (o.lod || 0) >= 0.25 ? 4 : 6, invLn2 = bucketStep / Math.LN2;
    // (the folding painter is to have the wallpapers' pictures; those of the ring, and of a rosette, are this canvas's for good)
    let finer = 1;
    const bucketIn = (map, w) => (plane ? bucketAsCard : bucketInMap)(map, w, invLn2, bucketStep, finer);
    let side = 0;                                                                 // (how much wider a band is with its dark edge, in parts of its width: paint-2d.js, sideInPiece)
    const emitBucketSeg = (map, prevEntry, prevEnd, a, ax, ay, bx, by, w) => {
      const entry = bucketIn(map, w);
      entry.side = side;
      if (entry === prevEntry && prevEnd === a) entry.d.lineTo(bx, by);
      else { entry.d.moveTo(ax, ay); entry.d.lineTo(bx, by); }
      return entry;
    };
    const kMinMail = 1.0;
    // (how many px the plane's unit has, where a wallpaper lies on Riemann's sphere, the inverted plane or the projective disc: a band is as wide there as the plane has it, and the chart makes that larger in the middle and smaller by the rim.
    // So the card has it, whose picture of one piece is the plane's own: domain-cell.js, flatCell. This canvas has the first pictures, and until Tue 29 Dec 2026 it held a band to its px on the plane everywhere: Voronoi's of 442 doubled in the
    // middle of the ball as the card came; and the outermost of the inverted plane's were a third of what they came to until Thu 31 Dec)
    const plane = pieceScale(o, G), inverted = plane && isInverted(G) ? invertedAt(G) : null;
    const viewFlipE = !!(o.view && (o.view[0] * o.view[4] - o.view[1] * o.view[3] < 0));
    for (let f = n - 1; f >= 0; f--) {
      const got = o.collar[f];
      if (!got) continue;
      const strands = got.strands ? got : [got];
      const at = collarPlaces(sc, byF, f), isLit = litEntries(o.collar, selC).has(f);
      if (!at.length) continue;

      finer = isLit ? LIT_FINER : 1;
      const tiers = collarTiers(got, strands, colors[f] || '#0072B2', viewFlipE);

      for (const poly of strands) {
        const m = poly ? poly.length : 0, open = !!(poly && poly.open);
        if (m < (got.strands && open ? 2 : 3)) continue;
        const rib = poly.rib || RIB;
        const wmax = (poly.wmax || 11) * Math.max(1, o.zoom || G.zoom || 1);
        const look = poly.look || 'mail';
        // (own: how wide it is by the plane's own measure. Not of the lines between tiles, each in an ink of its own: those the card draws by a law, flat-law.js, no wider than their px anywhere. They are straight, and have no step `h` as the line round a stone has)
        const wFloor = poly.fine && look === 'mail' ? 0.06 : 0.5, ofTiles = plane > 0 && look === 'edge' && !!poly.color && !poly.h, own = plane && !ofTiles && (look === 'mail' || look === 'edge') ? Math.max(wFloor, Math.min(poly.wmax || 11, rib * 2 * plane)) / plane : 0;
        side = own ? sideInPiece(own * plane, !!got.fine) : 0;
        // (across: how many px the plane's unit has across the stretch, which the chart may draw out along it. By a ball's rim a stretch that heads over it is as wide as ever and next to nothing long: laid so, the round ends of its pen stood there as a blob)
        const widthAt = (kk, across) => (own ? own * across() : Math.max(look === 'edge' ? EDGE_FLOOR : wFloor, Math.min(wmax, rib * 2 * (ofTiles ? across() : kk))));
        const spE = subE2.getPts(poly);
        const smE = spE.length;
        const radE = subE2.getRad(spE), way = look === 'fill' ? wayRound(spE) : 0;

        for (const c of at) {
          if (offChart(p, c.p)) continue;

          const kCenter = euclidScaleAt(G, c.p);
          if (kCenter < p.least) continue;
          if (poly.level !== undefined && levelGap > 0) {
            const kUse = kCenter > 0 ? kCenter : (chartId === RIEMANN_ID ? G.Rpx / G.stereoR : G.originScale);
            if (poly.level % ringStep(levelGap * kUse)) continue;
          }
          if (chartId === PROJ_ID && kCenter * (radE || 1) < 0.35) continue;
          if (chartId === RIEMANN_ID) {
            const ax = c.p[0] / G.stereoR, ay = c.p[1] / G.stereoR;
            const kConf = ((2 * Rpx) / G.stereoR) / (1 + ax * ax + ay * ay);
            if (kConf * (radE || 1) < 0.35 || !copyInSight(G, c.p, radE)) continue;
          }

          const t = tiers.of(poly, c), map = tierMap(t, look);

          const T = c.T;
          const T0 = T[0], T1 = T[1], T2 = T[2];
          const T3 = T[3], T4 = T[4], T5 = T[5];

          if (chartId === RIEMANN_ID) {
            // Riemann sphere: transform E^2 poly -> lift to S^2 in view space
            const wE2 = new Array(smE);
            for (let j = 0; j < smE; j++) {
              const q = spE[j];
              wE2[j] = [T0 * q[0] + T1 * q[1] + T2 * (q[2] ?? 1), T3 * q[0] + T4 * q[1] + T5 * (q[2] ?? 1), 1];
            }
            if (look === 'fill') {
              if (signedArea2D(wE2) < 0) wE2.reverse();
              const sPts = onBall(G, wE2);
              const d = tierBody(t);
              traceS2Fill(d, sPts, G);
            } else if (inverted && own && inverted.k * own > OUTLINE_PX * wE2.reduce((least, q) => Math.min(least, q[0] * q[0] + q[1] * q[1]), Infinity)) {
              // (a ribbon and, under it, the same with its dark edge; or the thin dark line round a stone, which is no more than that)
              const isLine = look === 'edge', parts = stretchesInSight(wE2, open, inverted.k / (2 * inverted.past)), lay = (path, half) => { for (const it of parts) traceS2Fill(path, onBall(G, bandOutline(it.pts, half, it.open)), G, null, false); }, wide = tierWide(t);
              if (!isLine) lay(wide.body, own / 2);
              lay(wide.edge, 0.5 * (isLine ? own : own + Math.max(1.1 / plane, 0.34 * own)));
            } else {
              const sPts = onBall(G, wE2, !open);
              const runs = clipS2Runs(sPts, !open, 0);
              for (const run of runs) {
                const rp = run.pts, rm = rp.length;
                if (rm < 2) continue;
                const lastSeg = run.closed ? rm : rm - 1;
                let prevEntry = null, prevEnd = -1;
                for (let j = 0; j < lastSeg; j++) {
                  const a = rp[j], b = rp[(j + 1) % rm];
                  const pzAvg = 0.5 * (a[2] + b[2]);
                  // (kk: the plane's scale on the globe where this stretch begins, and a little less towards the globe's rim)
                  const sxA = cx + Rpx * a[0], syA = cy - Rpx * a[1];
                  const sxB = cx + Rpx * b[0], syB = cy - Rpx * b[1];
                  const dPx = Math.hypot(sxB - sxA, syB - syA);
                  const qzA = G.riemannView[2] * a[0] + G.riemannView[5] * a[1] + G.riemannView[8] * a[2];
                  const k = (G.Rpx / G.stereoR) * (1 + qzA), kk = k * (0.82 + 0.18 * pzAvg);
                  if (kk < kMinMail && dPx < 0.2) { prevEntry = null; prevEnd = -1; continue; }
                  prevEntry = emitBucketSeg(map, prevEntry, prevEnd, j, sxA, syA, sxB, syB, widthAt(kk, () => k * Math.min(1, (pzAvg * Rpx * Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])) / Math.max(1e-9, dPx), pzAvg + (4 * dPx) / (own * k))));
                  prevEnd = (j + 1) % rm;
                }
              }
            }
            continue;
          }

          // Proj (1) or Ring (3)
          ensureScratch(smE);
          for (let j = 0; j < smE; j++) {
            const q = spE[j];
            const wx = T0 * q[0] + T1 * q[1] + T2 * (q[2] ?? 1);
            const wy = T3 * q[0] + T4 * q[1] + T5 * (q[2] ?? 1);
            projectEuclidInto(G, [wx, wy, 1], _proj);
            scX[j] = _proj[0];
            scY[j] = _proj[1];
            scK[j] = _proj[2];
          }
          if (look === 'fill') {
            const d = tierBody(t), back = runsBack(way, T);
            for (let j = 0; j < smE; j++) { const i = back ? smE - 1 - j : j; if (j) d.lineTo(scX[i], scY[i]); else d.moveTo(scX[i], scY[i]); }
          } else {
            const lastSeg = open ? smE - 1 : smE;
            let prevEntry = null, prevEnd = -1;
            for (let j = 0; j < lastSeg; j++) {
              const a = j, b2 = (j + 1) % smE;
              const kk = 0.5 * (scK[a] + scK[b2]);
              if (kk < kMinMail && chartId === PROJ_ID) { prevEntry = null; prevEnd = -1; continue; }
              prevEntry = emitBucketSeg(map, prevEntry, prevEnd, a, scX[a], scY[a], scX[b2], scY[b2], widthAt(kk, () => {
                const qa = spE[a], qb = spE[b2], u = (0.5 * (scX[a] + scX[b2]) - cx) / Rpx, v = (0.5 * (scY[a] + scY[b2]) - cy) / Rpx, in2 = (Rpx / G.projR) * Math.max(0, 1 - u * u - v * v);
                return (in2 * in2 * Math.hypot(qb[0] - qa[0], qb[1] - qa[1])) / Math.max(1e-9, Math.hypot(scX[b2] - scX[a], scY[b2] - scY[a]));
              }));
              prevEnd = b2;
            }
          }
        }
      }

      paintCollarTiers(ctx, tiers.byCol, isLit, edge, dark, !!got.fine, dark || !plane ? 0 : o.dpr || 1, plane ? p.ground : '');
    }
  }

  // ---- Mirrors, Crosscaps, Translations, Open-band dashed lines, Segs, and Glides
  /** A line's arrowheads, each at its own place in the plane, along the stretch of it within `span` of the point `at`. */
  function stampArrows(headPath, at, ux, uy, span, { G, W, H, arrows }) {
    arrowHeadsPath(headPath, euclidCurveArrowPlacements(G, W, H, arrows.view, { p: at, t: [ux, uy] }, -span, span, arrows.spec, arrows.opts));
  }

  /** A line through `at` along t: into one path, or into four by how close its neighbours stand (step apart). Its arrowheads into headPath. What was drawn, as traceS2FadeRuns says it. */
  function traceLineInto(target, at, t, p, headPath = null, step = 0) {
    const { G, chartId, cx, cy, Rpx } = p;
    const buckets = Array.isArray(target) ? target : null;
    const path = buckets ? buckets[buckets.length - 1] : target;
    const fullBit = buckets ? (1 << (buckets.length - 1)) : 4;
    const tl = Math.hypot(t[0], t[1]) || 1;
    const ux = t[0] / tl, uy = t[1] / tl;
    if (chartId === RING_ID) {
      if (Math.abs(uy) < 1e-4) {
        const r = ringRadius(G, at[1]);
        path.moveTo(cx + r, cy);
        path.arc(cx, cy, r, 0, TAU, false);
        path.closePath();
        if (headPath) {
          const span = Math.PI * G.ringKappa;
          stampArrows(headPath, at, ux, uy, span, p);
        }
        return fullBit;
      }
      const N = 64, big = 10;
      for (let i = 0; i <= N; i++) {
        const s = -big + (2 * big * i) / N;
        projectEuclidInto(G, [at[0] + ux * s, at[1] + uy * s, 1], _proj);
        if (i === 0) path.moveTo(_proj[0], _proj[1]); else path.lineTo(_proj[0], _proj[1]);
      }
      if (headPath) stampArrows(headPath, at, ux, uy, big, p);
      return fullBit;
    }
    if (chartId === RIEMANN_ID) {
      const runs = clipS2Runs(sampleLineRiemannS2(at, [ux, uy], G, 72), true, 0);
      if (buckets && G.subtype === 'wallpaper' && step > 0) {
        const mask = traceS2FadeRuns(buckets, runs, G, step);
        if (headPath && mask) {
          const span = Math.max(8, 24 * (G.homeR || G.stereoR || 2.1));
          stampArrows(headPath, at, ux, uy, span, p);
        }
        return mask;
      }
      traceS2Runs(path, runs, G);
      if (headPath && runs.length) {
        const span = Math.max(8, 24 * (G.homeR || G.stereoR || 2.1));
        stampArrows(headPath, at, ux, uy, span, p);
      }
      return runs.length ? fullBit : 0;
    }
    if (chartId === PROJ_ID) {
      const dot = at[0] * ux + at[1] * uy;
      const px0 = at[0] - dot * ux, py0 = at[1] - dot * uy;
      const sScale = Math.max(2.0, G.projR);
      const N = 44, uMax = 0.47 * Math.PI;
      for (let i = 0; i <= N; i++) {
        const u = -uMax + (2 * uMax * i) / N;
        const s = sScale * Math.tan(u);
        projectEuclidInto(G, [px0 + ux * s, py0 + uy * s, 1], _proj);
        if (i === 0) path.moveTo(_proj[0], _proj[1]); else path.lineTo(_proj[0], _proj[1]);
      }
      if (headPath) {
        const sLim = sScale * Math.tan(uMax);
        stampArrows(headPath, [px0, py0], ux, uy, sLim, p);
      }
      return fullBit;
    }
    return 0;
  }

  function traceSegInto(path, a, b, p) {
    const { G, chartId, cx, cy, Rpx } = p;
    if (offRing(p, 0.5 * (a[0] + b[0]))) return;
    const N = 16;
    if (chartId === RIEMANN_ID) {
      const pts = Array.from({ length: N + 1 }, (_, i) => [a[0] + (i / N) * (b[0] - a[0]), a[1] + (i / N) * (b[1] - a[1])]);
      traceS2Runs(path, clipS2Runs(onBall(G, pts, false), false, 0), G);
      return;
    }
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      projectEuclidInto(G, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), 1], _proj);
      if (i === 0) path.moveTo(_proj[0], _proj[1]); else path.lineTo(_proj[0], _proj[1]);
    }
  }

  const paintLines = (ctx, p) => paintLitApart(p, (p) => layLines(ctx, p));
  function layLines(ctx, p) {
    const { o, G, W, H, dark, isFluid, selK } = p;
    if (p.over || (p.glDrewLines && !(o.linesUnder && selK.size))) return;
    // (linesUnder: the card has laid the lines, and knows none that is chosen. Those alone are laid once more, over their glow. A cross-cap's are among the glides)
    const some = (list, kind) => (p.glDrewLines ? (list || NONE).filter((l) => isChosenLine(selK, l, kind)) : list), linesShown = some(p.linesShown), glidesShown = some(p.glidesShown, 'cross'), segsShown = some(p.segsShown, 'mirror');
    const mInkE = o.mirrorInk || mirrorInk(dark, isFluid);
    const tInkE = transInk(dark, isFluid);
    const cInkE = isFluid ? glideInk(dark, true) : planeGlideInk(dark);
    // (unitPx: how many px the plane's unit has on the flat plane at zoom 1)
    // (what is chosen lies over the card's picture too, and is as wide there at every zoom: mW. The others have `pen` of it)
    const most = markMost(W, H), mW = mirrorPen(isFluid, most), pen = p.mag || 1, unitPx = G.scaleE / Math.max(1e-6, o.zoom || G.zoom || 1);
    // (apart: how far apart the lines of a kind stand on the whole. They go out as they crowd, and by the step of each family alone the mirrors of ∗632 were a gray ring round infinity, with a hole in it)
    const round = p.chartId === RIEMANN_ID || p.chartId === PROJ_ID, [all, glides] = [linesShown, glidesShown].map((l) => (l || NONE).filter((l) => l && l.p && l.t)), apart = (of) => (round ? 0.6 * apartOf(of) : Infinity);
    // (they narrow with the copies, as the card has them there: domain-cell.js, packMarks. The dashed ones do in a picture that the card is to have, with each dash and each arrowhead where that one has it. In one that this canvas keeps they are as wide everywhere)
    const by = round ? { pen: pen * mW, room: flatLineRoom(mW, unitPx, isFluid), mag: pen } : null, asCard = round && p.mag > 0;
    p.arrows = { spec: euclidArrowSpec(unitPx, 85), opts: asCard ? cardArrowOpts(G, most, p.mag) : markArrowOpts('E', G, G.scaleE, most), view: o.model?.st?.view || null };
    const mirrors = { paths: fourPaths(G, by), heads: null, mask: 0, apart: apart(all.filter((l) => l.mirror)) };
    const crosses = { paths: fourPaths(G, asCard && by), fine: asCard ? fourPaths(G, { ...by, pen: DASH_PART * by.pen, room: DASH_PART * by.room }) : null, heads: new Path2D(), mask: 0, apart: apart([...all.filter((l) => !l.mirror && l.cross), ...glides]) };
    const slides = { paths: fourPaths(G, by), heads: new Path2D(), mask: 0, apart: apart(all.filter((l) => !l.mirror && !l.cross && l.trans)) };
    /** The four paths of a dashed line. (At the edge of a ball or of the disc a place has none on the plane: it is asked a little farther in) */
    const dashed = (l) => {
      if (!asCard) return crosses.paths;
      const { periodE } = euclidDashSpec(unitPx, false, most), placeAt = (x, y) => unprojectEuclid(G, x, y) || unprojectEuclid(G, x + 0.002 * (G.cx - x), y + 0.002 * (G.cy - y)), lapsAt = (x, y) => { const q = placeAt(x, y); return q ? euclidLineCoord(p.arrows.view, l, q.z[0], q.z[1]) / periodE : NaN; };
      const out = by.pen, isSeen = (a, b, c, d) => Math.max(a, c) > -out && Math.min(a, c) < W + out && Math.max(b, d) > -out && Math.min(b, d) < H + out;
      return crosses.paths.map((path, i) => inDashes(path, crosses.fine[i], lapsAt, isSeen));
    };
    /** What is chosen, by how strong it is: the glows of lines that crowd would be one yellow ring at the edge of the projective disc, and a yellow spot at the ball's infinity. So they go out there as the others do, by the room that they have for their glow. */
    const chosen = new Map(), choose = (trace, much = 1) => { if (much > 0) { if (chosen.has(much)) chosen.get(much).push(trace); else chosen.set(much, [trace]); } };
    const chooseLine = (l, heads) => {
      // (its arrowheads are laid with the others of its kind)
      if (heads) traceLineInto(new Path2D(), l.p, l.t, p, heads);
      const wide = mW + GLOW_WIDE;
      if (!(l.step > 0) || !round) choose((pen) => traceLineInto(pen, l.p, l.t, p));
      else if (p.chartId === PROJ_ID) choose((pen) => traceLineInto(pen, l.p, l.t, p), Math.ceil(8 * smoothstep(1.2, 3.2, besideOnDisc(l, p) / wide)) / 8);
      else LINE_FADE_MULTS.forEach((much, k) => choose((pen) => traceLineInto(LINE_FADE_MULTS.map((_, i) => (i === k ? pen : NO_PEN)), l.p, l.t, p, null, (mW / wide) * l.step), much));
      return true;
    };
    // (a line into its kind's paths, or, chosen, into one of its own. Was any of it drawn?)
    const trace = (l, kind) => {
      const drawn = traceLineInto(kind === crosses ? dashed(l) : kind.paths, l.p, l.t, p, kind.heads, l.step > 0 ? Math.min(l.step, kind.apart) : 0);
      kind.mask |= drawn;
      return drawn !== 0;
    }, lay = (l, kind) => (isChosenLine(selK, l) ? chooseLine(l, kind.heads) : trace(l, kind));
    // (the first line drawn, as a sample of how the generators show: where the page asks for one over a Fluid)
    const sampled = isFluid && (!!o.onGeneratorDraw || !!o.wantGenResult);
    const mInk4 = sampled ? mirrorInk4(dark, true) : null, tInk4 = sampled ? transInk4(dark, true) : null;
    const sample = (kind, ink4, l) => {
      projectEuclidInto(G, [l.p[0] - 0.5 * l.t[0], l.p[1] - 0.5 * l.t[1], 1], _proj);
      const ax = _proj[0], ay = _proj[1];
      projectEuclidInto(G, [l.p[0] + 0.5 * l.t[0], l.p[1] + 0.5 * l.t[1], 1], _proj);
      p.generatorLine = generatorLineSample(kind, ink4, dark, false, W, H, ax, ay, _proj[0], _proj[1]);
    };
    // (an open edge of a frieze's band is no line of the group and is not drawn, on the ring no more than on the
    //  strip: his note of Mon 7 Dec 2026, 17:02, of 22∞ on its strip: "I don't understand what this dashed line means. Does it need to be there? It's not a generator". Until then it was dashed.
    //  The tint beyond the band, above, is what shows where the band ends.)

    for (const l of all) {
      if (l.mirror) {
        if (lay(l, mirrors) && sampled && !p.generatorLine) sample('mirror', mInk4, l);
      } else if (l.cross) lay(l, crosses);
      else if (l.trans && lay(l, slides) && sampled && !p.generatorLine) sample('translation', tInk4, l);
    }

    if (!p.glDrewSegs || p.glDrewLines) {
      for (const seg of segsShown || NONE) {
        if (!Array.isArray(seg) || seg.length < 2) continue;
        if (isChosenLine(selK, seg, 'mirror')) { choose((pen) => traceSegInto(pen, seg[0], seg[1], p)); continue; }
        if (p.glDrewSegs) continue;
        traceSegInto(mirrors.paths[3], seg[0], seg[1], p);
        mirrors.mask |= 8;
      }
    }

    if (mirrors.mask) {
      ctx.save();
      ctx.lineWidth = mW;
      ctx.strokeStyle = mInkE;
      strokeLineFades(ctx, mirrors.paths, mirrors.mask);
      ctx.restore();
    }
    if (slides.mask) {
      ctx.lineWidth = mW;
      ctx.strokeStyle = tInkE;
      strokeLineFades(ctx, slides.paths, slides.mask);
      ctx.globalAlpha = 1;
      ctx.fillStyle = tInkE;
      ctx.fill(slides.heads);
    }
    if (crosses.mask || glides.length) {
      for (const g of glides) if (isChosenLine(selK, g, 'cross')) chooseLine(g, p.glDrewLines ? null : crosses.heads); else trace(g, crosses);
      if (crosses.mask) {
        ctx.save();
        if (!asCard) ctx.setLineDash([DASH_PART * DASH_LAP * most, (1 - DASH_PART) * DASH_LAP * most]);
        ctx.lineWidth = dashPen(isFluid, most);
        ctx.strokeStyle = cInkE;
        strokeLineFades(ctx, crosses.paths, crosses.mask); if (asCard) strokeLineFades(ctx, crosses.fine, crosses.mask);
        ctx.restore();
      }
      ctx.fillStyle = cInkE;
      ctx.fill(crosses.heads);
    }
    if (mirrors.mask || slides.mask || crosses.mask || chosen.size) p.genStroked = true;
    const look = chosenLook(mW, mInkE, dark);
    for (const [much, traces] of chosen) strokeBy(ctx, traces, much < 1 ? { ...look, core: inkAt(look.core, much), halo: inkAt(look.halo, much) } : look);
  }
  /** How far the next line of its family, one step farther out, stands from the line l on the projective disc, where that is nearest the middle: px. */
  function besideOnDisc({ p: at, t, step }, { G }) {
    const long = Math.hypot(t[0], t[1]) || 1, n = [-t[1] / long, t[0] / long], d = at[0] * n[0] + at[1] * n[1], out = d + (d < 0 ? -step : step);
    projectEuclidInto(G, [d * n[0], d * n[1], 1], _proj); const [x, y] = _proj;
    projectEuclidInto(G, [out * n[0], out * n[1], 1], _proj);
    return Math.hypot(_proj[0] - x, _proj[1] - y);
  }

  // ---- Cone & Corner Marks
  function paintCones(ctx, p) {
    const { o, G, chartId, W, H, cx, cy, Rpx, dark, ground, ink, isFluid, over, colors, selC, conesShown, glDrewCones, markStats } = p;
    // (where something is chosen the marks are laid once more over the card's, as large as at zoom 1 and over the glow of that one. So they are here: under a mark that a zoom has made larger nobody would see the glow)
    if (p.mag && (selC.size || p.selK.size)) { paintCones(ctx, { ...p, selC: NOBODY, selK: NOBODY }); paintCones(ctx, { ...p, mag: 0 }); return; }
    const big = o.mark || null;
    const ords = o.orders || null;
    const markFrames = o.frames || (o.commas && o.commas.frames) || null;
    const mu = o.markUnit || null;
    const unitOf = (c) => (mu && mu[c.f]) || MARK_UNIT;
    const kRef = markRefScale('E', G, G.scaleE), most = markMost(W, H), { mag } = p;
    // (the folding painter lays a mark on the plane itself, by the plane's own measure, and the chart makes it larger and smaller: by the corners of the inverted plane it has two to four times as many px as anywhere on the plane)
    const share = mag ? (most * mag) / markRefScale('E', G, G.scaleE, true) : 0, inv = share && isInverted(G) ? invertedAt(G) : null, out = MARK_REACH * Math.max(most * (mag || 1), inv ? (share * inv.past * inv.past) / inv.k : 0);
    const sizeOf = (k, c) => (share && !big ? markLocalRadius(k, 0, Math.min(unitOf(c), share), { most, maxR: Infinity }) : plainMarkSize(k, kRef, unitOf(c), big, most));
    const hiCol = markGlowInk(dark);

    // Iterate over projected visible instances of each cone `c`
    const eachConeScreen = (c, fn) => {
      if (!c || !c.p) return;
      if (offChart(p, c.p)) return;
      if (chartId === RIEMANN_ID) {
        const ax = c.p[0] / G.stereoR, ay = c.p[1] / G.stereoR;
        const inv = 1 / (1 + ax * ax + ay * ay);
        const qx = 2 * ax * inv, qy = 2 * ay * inv, qz = (1 - (ax * ax + ay * ay)) * inv;
        const Rv = G.riemannView;
        const sx = Rv[0] * qx + Rv[1] * qy + Rv[2] * qz;
        const sy = Rv[3] * qx + Rv[4] * qy + Rv[5] * qz;
        const sz = Rv[6] * qx + Rv[7] * qy + Rv[8] * qz;
        if (sz <= 0) return;
        const px = cx + Rpx * sx, py = cy - Rpx * sy;
        if (px < -out || px > W + out || py < -out || py > H + out) return;
        const kGeo = ((2 * Rpx) / G.stereoR) * inv;
        fn(px, py, kGeo, 1, pressed(sx, -sy, sz));
        return;
      }
      // proj (1) or ring (3)
      projectEuclidInto(G, c.p, _proj);
      const px = _proj[0], py = _proj[1], k = _proj[2];
      if (px < -out || px > W + out || py < -out || py > H + out) return;
      let fade = 1;
      if (chartId === PROJ_ID) {
        const r2 = ((px - cx) * (px - cx) + (py - cy) * (py - cy)) / (Rpx * Rpx);
        if (r2 >= 0.996) return;
        fade = Math.max(0, Math.min(1, (1 - r2) / 0.12));
        if (fade < 0.04) return;
        // (the disc presses the plane toward its rim: a circle there is so much shorter that way than its mean size, and as much longer across. Until Mon 28 Dec 2026 a mark lay round in the first picture of a visit, and pressed from the
        //  card's first one on, which has it on the plane itself: domain-gl-shaders.js, marksAt)
        const q = Math.sqrt(1 - r2);
        fn(px, py, k, fade, squeezed(px - cx, py - cy, q, 1 / q));
        return;
      }
      fn(px, py, k, fade, null);
    };
    /** What lies at (x, y) from the middle of a round picture, `out` times as long on the way out from there and `round` times across it: the two columns of a matrix. */
    const squeezed = (x, y, out, round) => { const l = Math.hypot(x, y) || 1, u = x / l, v = y / l; return [round + (out - round) * u * u, (out - round) * u * v, (out - round) * u * v, round + (out - round) * v * v]; };
    /**
     * How the ball lays a small thing down that lies on it at (x, y) of its picture, z of the way to the eye: as wide as it is along the rim, and z of that toward it. So a mark comes over the rim as a line, as the card lays them (domain-gl-shaders.js, marksAt), and not at one stroke, as wide as it is
     * in the middle. (Until Mon 28 Dec 2026 each was there at once at four fifths of its size.)
     */
    const pressed = (x, y, z) => squeezed(x, y, z, 1);
    // (… of a mark that the picture shows turned by `ang`: its own way on the ball is that one before the ball pressed it)
    const turned = ([a, b, c, d], ang) => {
      if (ang === null) return [a, b, c, d];
      const u = d * Math.cos(ang) - c * Math.sin(ang), v = a * Math.sin(ang) - b * Math.cos(ang), l = Math.hypot(u, v) || 1, k = u / l, s = v / l;
      return [a * k + c * s, b * k + d * s, c * k - a * s, d * k - b * s];
    };

    // (a point's mark into a path, turned as its copy is: the angle; a point without a shape, or too small to show one, is a dot: null)
    const angleOf = (c, ord, r) => (marked(ord) && r >= MARK_SHAPE_MIN && c.T ? euclidMarkAngle(G, c.p, markHeading(c, markFrames, [1, 0])) : null);
    const traceMark = (target, c, ord, px, py, r, down = null) => {
      const ang = angleOf(c, ord, r);
      if (target && down) appendSphereMark(target, ang === null ? 0 : ord, px, py, r, turned(down, ang));
      else if (target && ang !== null) markShape(target, ord, px, py, r, ang);
      else if (target) { target.moveTo(px + r, py); target.arc(px, py, r, 0, TAU); }
      return ang;
    };
    const countMark = (c, ord, px, py, r, ang) => { if (ang === null) markStats.dots++; else recordMarkStat(markStats, ord, px, py, r, ang, c.corner); };

    // (the marks are listed, [{ c, n, x, y, r, alpha, down }…], and then laid: all of one look as one path, or, over a picture in motion, each through its shutter: pane-shutter.js)
    const at = (c, n, x, y, r, alpha = 1, down = null) => ({ c, n, x, y, r, alpha, down });
    const shapeOf = ({ c, n, r, down }) => { const turn = angleOf(c, n, r); return down ? { n: turn === null ? 0 : n, turn: turn || 0, axes: turned(down, turn) } : turn === null ? null : { n, turn }; };
    const standing = (list, look) => smearMarks(ctx, list, look, shapeOf);
    const pathOf = (list) => { const path = new Path2D(); for (const m of list) traceMark(path, m.c, m.n, m.x, m.y, m.r, m.down); return path; };
    const paintBadge = (m, ink) => {
      if (!smearBadges(ctx, [m], ink, ground).length) return;
      ctx.save();
      if (m.alpha < 0.99) ctx.globalAlpha = m.alpha;
      if (m.down) { ctx.transform(...m.down, m.x, m.y); markBadge(ctx, m.n, 0, 0, m.r, ink, ground); } else markBadge(ctx, m.n, m.x, m.y, m.r, ink, ground);
      ctx.restore();
    };
    const bigCones = [], ringBadges = [], plain = marksByLook(most);
    // (for the sake of a chosen one the marks are laid once more over the card's. In motion the card has exposed its own, and the chosen ones alone are, over their glow)
    const again = !!o.conesUnder && !!shutterOn(ctx);

    // (over a print of this canvas too, which is the first picture of a visit: disc-paint-2d.js, paintCones)
    const glows = !over || isFluid;
    if (glows && selC.size && !glDrewCones) {
      const ports = [], lit = [];
      for (const c of conesShown) {
        if (isBend(c, ords) || !selC.has(c.f)) continue;
        eachConeScreen(c, (px, py, k, _fade, down) => {
          if (isPort(c)) {
            const ring = chosenRing(k, most, false);
            if (ring) ports.push({ ...at(c, 0, px, py, ring.r), glow: ring.glow });
            return;
          }
          const rRes = markLocalRadius(k, kRef, unitOf(c), { most });
          const r = Math.max(CHOSEN_LEAST * most, rRes.r);
          if (rRes.rawR >= CHOSEN_FROM * most) lit.push({ ...at(c, ords ? ords[c.f] : (c.order || 0), px, py, r, 1, down), glow: markGlow(r, most) });
        });
      }
      strokeGlows(ctx, smearRings(ctx, ports, { core: hiCol }), hiCol, ringsPath);
      strokeGlows(ctx, smearRings(ctx, lit, { core: hiCol }, shapeOf), hiCol, pathOf);
    }

    for (const c of conesShown) {
      if (isPort(c) || isBend(c, ords)) continue;
      if (over && !(big && big.has(c.f))) continue;
      if (big && big.has(c.f)) { bigCones.push(c); continue; }
      const ord = ords ? ords[c.f] : (c.order || 0);
      eachConeScreen(c, (px, py, k, fade, down) => {
        const rRes = sizeOf(k, c);
        const coneFade = rRes.alpha * fade;
        if (!(coneFade > 0.01)) return;
        const rr = rRes.r;
        if (isRingOrder(ord) && rr >= MARK_BADGE_MIN * most) {
          ringBadges.push(at(c, ord, px, py, rr, coneFade, down));
          recordMarkStat(markStats, ord, px, py, rr, 0, c.corner);
          return;
        }
        if (!glDrewCones && !(again && !selC.has(c.f))) plain.add(at(c, ord, px, py, rr, 1, down), coneFade);
        countMark(c, ord, px, py, rr, angleOf(c, ord, rr));
      });
    }

    if (!glDrewCones) {
      if (plain.any || ringBadges.length || bigCones.length) p.genConeDrawn = true;
      plain.each((list, look) => {
        const { mult, rim, lit } = look, inks = markInks(lit, ink, dark), stand = standing(list, { edge: rim, halo: inkAt(inks.rim, mult), core: inkAt(inks.ink, MARK_FILL * mult), ...(again && { ground: GLOW_LIGHT }) });
        if (stand.length) fillMarks(ctx, pathOf(stand), look, inks);
      });

      for (const b of ringBadges) paintBadge(b, markInks(b.c.lit, (isFluid && colors[b.c.f]) || ink, dark).ink);

      for (const c of bigCones) {
        const ord = ords ? ords[c.f] : (c.order || 0);
        eachConeScreen(c, (px, py, k, fade, down) => {
          const rRes = largeMarkSize(k, kRef, unitOf(c), most);
          const coneFade = rRes.alpha * fade;
          if (!(coneFade > 0.01)) return;
          const R2 = rRes.r, one = [{ ...at(c, ord, px, py, R2, coneFade, down), glow: markGlow(R2, most) }], lit = glows && selC.has(c.f);
          if (isRingOrder(ord) && R2 >= MARK_BADGE_MIN * most) { paintBadge(one[0], colors[c.f] || ink); return; }
          countMark(c, ord, px, py, R2, angleOf(c, ord, R2));
          if (lit && shutterOn(ctx)) smearRings(ctx, one, { core: hiCol }, shapeOf);
          if (!standing(one, { pen: markPen(R2), halo: ink, core: colors[c.f] || ink }).length) return;
          ctx.beginPath();
          traceMark(ctx, c, ord, px, py, R2, down);
          if (coneFade < 0.99) ctx.globalAlpha = coneFade;
          if (lit) { ctx.strokeStyle = hiCol; ctx.lineWidth = one[0].glow; ctx.stroke(); }
          ctx.fillStyle = colors[c.f] || ink; ctx.fill();
          ctx.lineWidth = markPen(R2); ctx.strokeStyle = ink; ctx.stroke();
          if (coneFade < 0.99) ctx.globalAlpha = 1;
        });
      }
    }
  }

  // ---- Cut preview
  function paintPreview(ctx, p) {
    const { o, dark, ink } = p;
    if (!o.preview || !o.preview.a) return;
    const pv = o.preview, arcInk = pv.ok ? ink : refusedInk(dark), own = pv.ok && o.cutInk;
    strokeBy(ctx, [(pen) => traceSegInto(pen, pv.a, pv.b, p)], { width: 1.8, dash: [5, 4], core: arcInk });
    if (pv.p && pv.t) strokeBy(ctx, [(pen) => traceLineInto(pen, pv.p, pv.t, p)], { width: 2.6, dash: [7, 5], core: own || arcInk, ...(own && { edge: 2.4, halo: underCutInk(dark) }) });
  }

  // ---- Feature name pills
  function paintNames(ctx, p) {
    const { o, G, chartId, W, H, cx, cy, Rpx, dark, ink, over, sc, colors, n, byF, selC, marksOff } = p, ords = o.orders || null;
    if (o.skipNames || !o.names || !o.names.some(Boolean)) { labelChooser.clear(); lastPlaneView = null; return; }
    const plate = plateInk(dark);
    ctx.font = '600 12px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const rest = o.rest === undefined ? true : !!o.rest;
    const calm = calmMotion();
    const rv = G.riemannView, pv = o.view;
    let planeViewChanged = false;
    if (pv) {
      if (!lastPlaneView || lastPlaneView.length !== pv.length) planeViewChanged = true;
      else {
        for (let i = 0; i < pv.length; i++) {
          if (Math.abs(pv[i] - lastPlaneView[i]) > 1e-9) { planeViewChanged = true; break; }
        }
      }
      lastPlaneView = pv.slice();
    } else {
      planeViewChanged = lastPlaneView !== null;
      lastPlaneView = null;
    }
    const viewNums = [
      G.scaleE || 0, G.S || 0, Rpx || 0, G.stereoR || 0,
      rv ? rv[0] : 1, rv ? rv[1] : 0, rv ? rv[2] : 0, rv ? rv[3] : 0, rv ? rv[4] : 1, rv ? rv[5] : 0, rv ? rv[6] : 0, rv ? rv[7] : 0, rv ? rv[8] : 1,
      pv ? pv[0] : 1, pv ? pv[1] : 0, pv ? pv[2] : 0, pv ? pv[3] : 0, pv ? pv[4] : 1, pv ? pv[5] : 0,
    ];
    labelChooser.beginFrame(`${chartId}|${sc.key || ''}|${o.names.join('\0')}`, viewNums, calm);
    const refR = Math.max(100, 0.5 * Math.min(W, H));
    const maxMatchPx = Math.max(72, 0.22 * Math.min(W, H));
    // (a name stands by the copy nearest the middle: the chart's own, or, far in on Riemann's sphere, whose middle is far outside the pane, the picture's. All of them stood at the pane's side there, and from a hundred thousand times on at its left edge, where they went out one after another under a hand)
    const [midX, midY] = listedRound(G) ? [0.5 * W, 0.5 * H] : [cx, cy], placed = [], names = [];
    for (let f = 0; f < n; f++) {
      const text = o.names[f];
      if (!text) continue;
      // (over the mark that is drawn there: a chosen or a parted one is the larger. How large is told by the picture's largest, for the copy that bears the name is one of those near the middle)
      const isBig = !!(o.mark && o.mark.has(f)), up = Math.max(over ? 19 : 0, nameAbove(ords ? ords[f] : 0, marksOff && !isBig && !selC.has(f) ? 0 : (isBig ? 1.7 : 1) * markMost(W, H))), wide = (textWidths.get(text) ?? ctx.measureText(text).width) + 8;
      const cands = [];
      const take = (px, py, at, health) => {
        const pillY = py - up;
        labelTracker?.candidate(f, px, pillY);
        const overlap = placed.some((q) => Math.abs(q.x - px) < 0.5 * (q.wide + wide) + 2 && Math.abs(q.y - pillY) < 20);
        const score = 1 / (1 + Math.hypot(px - midX, py - midY) / refR);
        cands.push({ px, py: pillY, score, health, p: [at[0], at[1]], v: [px, py, [at[0], at[1], 1]], overlap });
      };
      for (const c of byF[f] || NONE) {
        if (!c || c.cusp || !c.p) continue;
        if (offRing(p, c.p[0])) continue;
        if (chartId === RIEMANN_ID) {
          const s2 = euclidToS2View(G, c.p[0], c.p[1]);
          if (s2[2] < 0.15) continue;
          const px = cx + Rpx * s2[0], py = cy - Rpx * s2[1];
          if (px < 24 || px > W - 24 || py < up + 14 || py > H - 20) continue;
          // (round the plane's infinity the features are small and crowd together: a name there points at nothing)
          projectEuclidInto(G, c.p, _proj);
          if (_proj[2] < NAME_LEAST) continue;
          const viewMargin = Math.min(px - 24, W - 24 - px, py - up - 14, H - 20 - py);
          const health = Math.min(clamp01((s2[2] - 0.15) / 0.15), clamp01((_proj[2] - NAME_LEAST) / 20), clamp01(viewMargin / 28));
          take(px, py, c.p, health);
          continue;
        }
        projectEuclidInto(G, c.p, _proj);
        const px = _proj[0], py = _proj[1];
        if (px < 24 || px > W - 24 || py < up + 14 || py > H - 20) continue;
        let health = clamp01(Math.min(px - 24, W - 24 - px, py - up - 14, H - 20 - py) / 28);
        if (chartId === PROJ_ID) {
          const r2 = ((px - cx) * (px - cx) + (py - cy) * (py - cy)) / (Rpx * Rpx);
          if (r2 > 0.88) continue;
          health = Math.min(health, clamp01((0.88 - r2) / 0.20));
        }
        take(px, py, c.p, health);
      }
      const picked = labelChooser.pick(f, cands, { maxMatchPx, rest, calm, allowOverlap: false, matchPoint: chartId === RIEMANN_ID && !planeViewChanged });
      if (!picked) continue;
      placed.push({ x: picked.cand.px, y: picked.cand.py, wide });
      names.push({ f, text, x: picked.cand.px, y: picked.cand.py, color: selC.has(f) ? ink : (colors[f] || ink), alpha: picked.alpha, v: picked.cand.v });
    }
    drawNames(ctx, names, plate, textWidths, labelTracker);
  }

  /** The print itself, whatever it is made of. */
  function paintPrint(ctx, p) {
    paintWeave(ctx, p);
    if (outlinesFirst(p.o.collar)) { paintCollarsEuclid(ctx, p); paintCommasEuclid(ctx, p); }
    else { paintCommasEuclid(ctx, p); paintCollarsEuclid(ctx, p); }
  }

  // ---- Past the last copies, toward the plane's infinity (euclid-far.js)
  // what the light was made of that the print has on the whole, and it: a surface that is moved is the same one
  let farIs = null;
  function farLight(p, at = null) {
    const { o, dark } = p, polys = (o.commas && o.commas.polys) || NONE, is = [o.print, o.model, (o.model && o.model._rev) || 0, dark, !!o.woven, String(o.colors), Math.round(pieceScale(o, p.G)), ...(o.collar || NONE), ...polys];
    if (farIs && is.length === farIs.is.length && is.every((v, i) => v === farIs.is[i])) return farIs.css;
    const { o: small, G, side } = smallOf(p, p.G, at), doc = globalThis.document, cv = doc ? doc.createElement('canvas') : null, g = cv && cv.getContext('2d', { willReadFrequently: true }), q = pictureOf(small, G);
    if (!g || !g.getImageData) return null;
    cv.width = cv.height = side;
    g.fillStyle = q.ground; g.fillRect(0, 0, side, side);
    paintPrint(g, q);
    farIs = { is, css: lightOf(g, side) };
    return farIs.css;
  }
  function paintFar(ctx, p, lay) {
    const { G, chartId } = p;
    if (p.isFluid || p.overlayOnly || p.over || !(chartId === PROJ_ID || chartId === RIEMANN_ID) || G.subtype !== 'wallpaper' || listedRound(G)) return;
    const end = listEnd(p), css = end > 0 ? farLight(p) : null;
    if (css) lay(ctx, G, end, css);
  }

  /**
   * A stand-in, of which no more is painted than its time allows (stand-in.js): the largest copies stay, up to so many points of their outlines, and what is smaller, round infinity,
   * is the print's mean, as past the list's end. That and from where on: { css, from, reach }, the place in the plane of the last copy that stays, and how far it goes; null where all of the picture is painted.
   */
  function thinned(p) {
    const { o, G, sc, byF, n } = p, found = [];
    if (!o.isBrief || p.isFluid || p.overlayOnly || p.over || G.subtype !== 'wallpaper') return null;
    const most = isInverted(G) ? BRIEF_POINTS / 2 : BRIEF_POINTS;
    let all = 0;
    for (let f = 0; f < n; f++) {
      const got = o.collar && o.collar[f], polys = (o.commas && o.commas.polys && o.commas.polys[f]) || NONE, strands = got ? (got.strands ? got : [got]) : NONE;
      let points = 0;
      for (const s of strands) points += s && s.length ? subE2.getPts(s).length : 0;
      for (const s of polys) points += s.length;
      if (!points) continue;
      const reach = Math.max((got && got.reach) || 0, (o.commas && o.commas.size && o.commas.size[f]) || 0, 0.5);
      for (const c of collarPlaces(sc, byF, f)) {
        if (offChart(p, c.p) || (p.chartId === RIEMANN_ID && !copyInSight(G, c.p, reach))) continue;
        found.push([euclidScaleAt(G, c.p), points, c.p, reach]);
        all += points;
      }
    }
    if (all <= most) return null;
    const css = farLight(p, listedRound(G));
    if (!css) return null;
    found.sort((a, b) => b[0] - a[0]);
    let sum = 0, last = found[0];
    for (const one of found) { if ((sum += one[1]) > most) break; last = one; }
    p.least = last[0];
    return { css, from: last[2], reach: last[3] };
  }
  /** The mean where the copies are left out, and under the last that stay: the ring of these has gaps. (Between those that stay the ground is what it will be: under all of the picture the mean stood between the Pebbles, which lie on black.) */
  function layMean(ctx, G, { css, from, reach }) {
    if (!isInverted(G)) { farFrom(ctx, G, Math.max(0, Math.hypot(from[0], from[1]) - reach), css); return; }
    const { x, y } = invertedAt(G), [px, py, k] = projectEuclidInto(G, from, [0, 0, 0]), path = new Path2D();
    path.arc(x, y, Math.hypot(px - x, py - y) + 1.5 * reach * k, 0, TAU);
    ctx.fillStyle = css; ctx.fill(path);
  }

  return function drawEuclidProjected(ctx, opts) {
    const o = opts || {};
    const G = o.euclidGeom;
    if (!G || G.chartId === PLANE_ID) return { markStats: o.markStats || { n: {}, big: {}, dots: 0 }, commaStats: o.commaStats || { round: 0, plain: 0, sizes: [] } };
    const p = pictureOf(o, G), { chartId, cx, cy, Rpx, dark, isFluid, overlayOnly, over, markStats, commaStats } = p;
    if (isFluid && o.fluidOverlaySkip) return { markStats, commaStats };

    const isDiscChart = chartId === PROJ_ID || chartId === RIEMANN_ID, mean = thinned(p);
    openChart(ctx, G, isDiscChart, !isFluid && !overlayOnly && !over ? p.ground : null);
    if (mean) layMean(ctx, G, mean);
    paintOpenTint(ctx, p);
    if (o.tint === 'only') { ctx.restore(); return { markStats, commaStats }; }
    const woven = !!(o.weave && o.weave.length);
    if (woven) paintFar(ctx, p, underFar);
    paintPrint(ctx, p);
    if (!woven && !mean) paintFar(ctx, p, coverFar);
    paintLines(ctx, p);
    paintCones(ctx, p);
    // (the Riemann sphere's limb, where no fluid runs: over the marks too, as the card has it. It stands still while what is under it moves: a picture that goes through a shutter has it from the pass that comes to the screen, disc.js, blurRound)
    if (chartId === RIEMANN_ID && !isFluid && !overlayOnly && !o.skipShade && !over) shadeLimb(ctx, cx, cy, Rpx, [p.W, p.H]);
    paintPreview(ctx, p);
    paintNames(ctx, p);
    ctx.restore();

    // (the crisp circular border of proj and riemann)
    if (!o.skipRim && isDiscChart && !over) strokeDisc(ctx, G, 1.3, dark);

    const { generatorLine } = p, genDrawn = p.genStroked || p.genConeDrawn || markStats.dots > 0 || Object.keys(markStats.n).length > 0;
    if (o.onGeneratorDraw && !over) {
      o.onGeneratorDraw(genDrawn, !!o.marksExposed, generatorLine);
    }

    return { markStats, commaStats, genDrawn, generatorLine };
  };
}
