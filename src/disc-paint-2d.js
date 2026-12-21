// disc-paint-2d.js — Hyperbolic ('H') and Euclidean ('E') 2D canvas painting layers extracted from disc.js.
//
// Owns:
//   - Shared curve/color utilities (COMMA_ROUND_PX, roundKeep, roundOutline, mixHex, EDGE_MIN, EDGE_FLOOR, BAND_MIN)
//   - Per-disc subdivision caches and zero-allocation scratch buffers
//   - Pattern layers: open funnels, frieze tint, commas, plain & Kagome weave bands, tier collars,
//     cone marks & ring badges, funnel cuffs, mirrors/crosscaps/arcs/rungs/glides, crown segments with fade fans
//   - Overlay layers: cut preview, fading feature names/tags, outer rim, and ideal cusp dots

import { mcross, mdot, unitPt } from './hyp.js';
import { arcOn, traceDiscLine } from './arcs.js';
import { projectInto, scaleMax, projectIdeal, markAngleChart, uhpReachSeen, funnelView, bandReachSeen, bandBeyond, bandCurve, bandLineScale, radialCurve, radialLineSeen } from './chart.js';
import {
  markShape, markAngle, marked, isRingOrder, markBadge, MARK_MAX, MARK_UNIT, MARK_FADE,
  MARK_SHAPE_MIN, MARK_BADGE_MIN, MARK_FADE_MULTS, markFadeBucket, markRefScale, markLocalRadius, markArrowSize,
  mirrorInk, transInk, clipSegmentRect, hypLineScreenRuns, traceArrowHeadsOnPolyline, traceCuspArrow, arrowHeadPath,
  mirrorInk4, transInk4, generatorLineSample,
  hypBasePx, hypDashSpec, hypArrowSpec, euclidDashSpec, euclidArrowSpec, euclidLineCoord, getHypLineAnchors, hypLinePhase,
  traceHypDashedLine, traceHypLineArrows, euclidLineArrowPlacements,
} from './marks.js';
import { parseCssColor } from './chain-gl-geom.js';
import { subdivideH2, subdivideE2 } from './smooth.js';
import { createKagomeCells } from './kagome-geom.js';

/** The curves drawn in an open funnel: how far beyond its cuff each runs. And how far beyond the cuff its name stands. */
const FUNNEL_LEVELS = [0.5, 1, 1.5, 2, 2.5, 3], FUNNEL_NAME_AT = 0.45;
const TAU = 2 * Math.PI;

/** The rim's ink, in the dark theme and the light. */
export const RIM_INK = Object.freeze({ dark: '#5d6b68', light: '#7d8a87' });
/**
 * The rim of a picture: the disc's circle (cx, cy, Rpx), or with isUhp the half-plane's edge, the line y = y0 across
 * the width W. 1.2 px wide in the hyperbolic charts, 1.3 on the sphere's discs and the projected flat charts. (disc.js's
 * kept rim of the hyperbolic plane is written out still: test/pane-tape.test.js spoils that text to prove its tape;
 * sphere-gl.js lays the globe's rim with the same ink in GL.)
 */
export function strokeRim(ctx, cx, cy, Rpx, width, dark, isUhp = false, y0 = 0, W = 0, isBand = false, yTop = 0, bandUpright = false, xLeft = 0, xRight = 0, H = 0) {
  ctx.beginPath();
  if (isUhp) { ctx.moveTo(0, y0); ctx.lineTo(W, y0); }
  else if (isBand) {
    if (bandUpright) { ctx.moveTo(xLeft, 0); ctx.lineTo(xLeft, H); ctx.moveTo(xRight, 0); ctx.lineTo(xRight, H); }
    else { ctx.moveTo(0, y0); ctx.lineTo(W, y0); ctx.moveTo(0, yTop); ctx.lineTo(W, yTop); }
  }
  else if (Rpx > 1e6) return;
  else ctx.arc(cx, cy, Rpx, 0, TAU);
  ctx.lineWidth = width; ctx.strokeStyle = dark ? RIM_INK.dark : RIM_INK.light; ctx.stroke();
}

// A comma is an outline of some thirty points (commas.js), and drawn with straight sides the round of its head shows
// six of them (his note, Fri 4 Dec 2026: "The commas look slightly unpleasant, I can see angles, find a way to make
// it smoother"). A copy this many px large or more is drawn as a curve instead: from the middle of each side to the
// middle of the next, bent towards the corner between them (a quadratic with the corner as its control point). The
// curve touches every side at its middle, so the round of the head, six sides to the half turn, becomes a circle to
// one part in a thousand; the tail's tip, where the outline has the same point twice, stays a point. It costs two additions a
// point and no square root (the closed Catmull-Rom spline of the pane was measured first: half as much again on a
// flat pattern's paint). A smaller copy's sides are under 2 px long, where a corner cannot be told from a curve: it
// keeps its straight sides, so the thousands of small ones near the rim cost what they did.
// And a curve needs fewer points than straight sides do: along a comma's two long sides, which turn 5 to 10 degrees
// a point, every second or third point carries it (roundKeep), so a comma is some twenty curves where it was thirty
// lines, and the picture paints as fast as it did.
export const COMMA_ROUND_PX = 3.5;
const ROUND_KEEP = new WeakMap(), ROUND_SHARP = (24 * Math.PI) / 180, ROUND_TURN = (15 * Math.PI) / 180;

/**
 * Which points of a closed outline its curve is led by (indices, in order): every point where the outline turns
 * ROUND_SHARP or more (the round of a comma's head) or that is given twice (its tip: both are kept, and the curve has
 * its corner there), and of the others so many that the outline turns no more than ROUND_TURN between two that are
 * kept. hyp: the points lie on the hyperboloid (their angles are read in the Poincare disc, which keeps angles).
 */
export function roundKeep(poly, hyp = false) {
  let keep = ROUND_KEEP.get(poly);
  if (keep) return keep;
  const n = poly.length, X = new Float64Array(n), Y = new Float64Array(n), out = [];
  for (let i = 0; i < n; i++) { const q = poly[i], w = hyp ? 1 / (1 + q[2]) : 1; X[i] = q[0] * w; Y[i] = q[1] * w; }
  let acc = 0;
  for (let i = 0; i < n; i++) {
    const a = i === 0 ? n - 1 : i - 1, b = i + 1 === n ? 0 : i + 1;
    const ux = X[i] - X[a], uy = Y[i] - Y[a], vx = X[b] - X[i], vy = Y[b] - Y[i], lu = ux * ux + uy * uy, lv = vx * vx + vy * vy;
    const twice = !(lu > 1e-18) || !(lv > 1e-18), t = twice ? 0 : Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy));
    if (twice || t >= ROUND_SHARP || acc + t > ROUND_TURN) { out.push(i); acc = 0; } else acc += t;
  }
  keep = out.length >= 3 ? Int16Array.from(out) : Int16Array.from({ length: n }, (_, i) => i);
  ROUND_KEEP.set(poly, keep);
  return keep;
}

/**
 * The curve of a closed outline, for a test or another drawer: path gets moveTo, quadraticCurveTo and closePath.
 * xs, ys: the outline's n points in px (a point given twice running stays a corner).
 */
export function roundOutline(path, xs, ys, n) {
  if (n < 3) { for (let i = 0; i < n; i++) { if (i) path.lineTo(xs[i], ys[i]); else path.moveTo(xs[i], ys[i]); } if (n > 1) path.closePath(); return; }
  const mx0 = (xs[0] + xs[1]) / 2, my0 = (ys[0] + ys[1]) / 2;
  path.moveTo(mx0, my0);
  for (let i = 1; i < n; i++) { const j = i + 1 === n ? 0 : i + 1; path.quadraticCurveTo(xs[i], ys[i], (xs[i] + xs[j]) / 2, (ys[i] + ys[j]) / 2); }
  path.quadraticCurveTo(xs[0], ys[0], mx0, my0);
  path.closePath();
}

// The ink of the lines to a corner at infinity, by how far they are drawn from the corner's place on the rim: none
// within some r0, all of `ink` from r1 = r0 sqrt(ratio) on, and between the two as the room a line has there, which
// goes as the square of that distance (see where the mirror of a crown is drawn). As the colour stops of a radial
// gradient from r0 to r1; null for an ink that is not written rgb(...) or rgba(...): its lines are drawn in full.
// `least` (0 to FADE_LEVELS): the lines keep that many parts in FADE_LEVELS of their ink wherever they are.
const FADES = new Map(), FADE_LEVELS = 8;
function fadeStops(ink, ratio, least = 0) {
  const key = ink + '|' + ratio + '|' + least;
  let stops = FADES.get(key);
  if (stops !== undefined) return stops;
  const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(ink);
  stops = null;
  if (m) {
    const q = Math.sqrt(ratio), full = m[4] === undefined ? 1 : +m[4], N = 8;
    stops = [];
    for (let i = 0; i <= N; i++) { const t = i / N, u = 1 + t * (q - 1); stops.push([t, `rgba(${m[1]},${m[2]},${m[3]},${(full * Math.max(least / FADE_LEVELS, (u * u - 1) / (ratio - 1))).toFixed(4)})`]); }
  }
  FADES.set(key, stops);
  return stops;
}

/** The line round a filled shape: its least width on the screen (px), and the least it is taken for (it is that much fainter). */
export const EDGE_MIN = 0.8, EDGE_FLOOR = 0.2;
/** A band of the weave narrower than this where it is widest (px) is left out. */
export const BAND_MIN = 0.6;
const TAG_IN = 200, TAG_OUT = 140, TAG_NEAR_H = Math.cosh(0.3), TAG_NEAR_E = 0.3;
const COPY_TAG_IN = 180, COPY_TAG_OUT = 90;

export function createCopyLabelChooser() {
  const entries = new Map();
  let sessionKey = '', frame = 0, lastAt = 0, stepMs = 0, lastCalm = false, lastView = null, lastMoved = false;

  function clear() {
    entries.clear();
    sessionKey = '';
    lastView = null;
    lastMoved = false;
  }

  function beginFrame(key, viewNums = null, calm = false) {
    const nowT = typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
    lastCalm = !!calm;
    if (key !== sessionKey) {
      entries.clear();
      sessionKey = key;
      frame = 1;
      lastAt = nowT;
      stepMs = 0;
      lastMoved = false;
      lastView = viewNums ? viewNums.slice() : null;
      return;
    }
    let moved = false;
    if (viewNums) {
      if (!lastView || lastView.length !== viewNums.length) moved = true;
      else {
        for (let i = 0; i < viewNums.length; i++) {
          if (Math.abs(viewNums[i] - lastView[i]) > 1e-9) { moved = true; break; }
        }
      }
      if (!lastView || lastView.length !== viewNums.length) lastView = viewNums.slice();
      else for (let i = 0; i < viewNums.length; i++) lastView[i] = viewNums[i];
    }
    frame++;
    const rawDt = lastAt ? Math.max(0, nowT - lastAt) : 0;
    // In synchronous frame-stepped tests, consecutive draws take <1 ms; advance one 60 Hz step when the view moved.
    stepMs = rawDt >= 1 ? Math.min(250, rawDt) : (moved ? 16.67 : 0);
    lastMoved = moved;
    lastAt = nowT;
  }

  function pick(f, cands, { maxMatchPx = 72, rest = true, calm = lastCalm, allowOverlap = true, matchPoint = false } = {}) {
    let entry = entries.get(f);
    if (!entry) { entry = { cur: null, retiredFrame: -999 }; entries.set(f, entry); }
    if (!cands || cands.length === 0) {
      if (entry.cur) { entry.cur = null; entry.retiredFrame = frame; }
      return null;
    }
    let best = null;
    for (let i = 0; i < cands.length; i++) {
      const c = cands[i];
      if (c.overlap) continue;
      if (!best || c.score > best.score + 1e-9 || (Math.abs(c.score - best.score) <= 1e-9 && (c.px < best.px || (c.px === best.px && c.py < best.py)))) best = c;
    }
    if (!best && allowOverlap) {
      for (let i = 0; i < cands.length; i++) {
        const c = cands[i];
        if (!best || c.score > best.score + 1e-9 || (Math.abs(c.score - best.score) <= 1e-9 && (c.px < best.px || (c.px === best.px && c.py < best.py)))) best = c;
      }
    }

    const cur = entry.cur;
    let matched = null;
    if (cur) {
      let bestD2 = Infinity;
      const maxD2 = maxMatchPx > 0 ? maxMatchPx * maxMatchPx : Infinity;
      if (cur.obj) {
        for (let i = 0; i < cands.length; i++) {
          const c = cands[i];
          if (!c.obj) continue;
          const dot = c.obj[0] * cur.obj[0] + c.obj[1] * cur.obj[1] + c.obj[2] * cur.obj[2];
          if (dot <= 0.985) continue;
          const dx = c.px - cur.px, dy = c.py - cur.py, d2 = dx * dx + dy * dy;
          if (d2 <= maxD2 && d2 < bestD2) { bestD2 = d2; matched = c; }
        }
      } else {
        if (matchPoint && cur.p) {
          for (let i = 0; i < cands.length; i++) {
            const c = cands[i];
            if (!c.p) continue;
            if (Math.abs(c.p[0] - cur.p[0]) < 1e-4 && Math.abs(c.p[1] - cur.p[1]) < 1e-4) { matched = c; break; }
          }
        }
        if (!matched) {
          for (let i = 0; i < cands.length; i++) {
            const c = cands[i];
            const dx = c.px - cur.px, dy = c.py - cur.py, d2 = dx * dx + dy * dy;
            if (d2 <= maxD2 && d2 < bestD2) { bestD2 = d2; matched = c; }
          }
        }
      }
    }

    const restSettle = rest && !lastMoved;
    if (!cur) {
      if (!best) return null;
      const recentHandoff = (frame - entry.retiredFrame) <= 2;
      const a0 = (!recentHandoff || calm || restSettle) ? 1 : Math.min(1, Math.max(0.08, stepMs / COPY_TAG_IN));
      entry.cur = { obj: best.obj || null, p: best.p || null, px: best.px, py: best.py, a: a0, goal: 1 };
      return { cand: best, alpha: a0 };
    }

    if (!matched) {
      entry.cur = null;
      entry.retiredFrame = frame;
      if ((calm || restSettle) && best) {
        entry.cur = { obj: best.obj || null, p: best.p || null, px: best.px, py: best.py, a: 1, goal: 1 };
        return { cand: best, alpha: 1 };
      }
      return null;
    }

    cur.obj = matched.obj || null;
    cur.p = matched.p || null;
    cur.px = matched.px;
    cur.py = matched.py;

    const better = best && best !== matched && best.score > matched.score;
    const leavingEdge = better && matched.health < 0.72 && best.health > matched.health + 0.18;
    if (cur.goal === 0) {
      if (matched.health >= 0.80) cur.goal = 1;
    } else if (leavingEdge) {
      cur.goal = 0;
    }

    if (calm || restSettle) cur.a = cur.goal;
    else if (cur.goal === 1) cur.a = Math.min(1, cur.a + stepMs / COPY_TAG_IN);
    else cur.a = Math.max(0, cur.a - stepMs / COPY_TAG_OUT);

    const edgeCap = (cur.goal === 0 && matched.health < 0.35) ? Math.max(0, matched.health / 0.35) : 1;
    const alpha = Math.min(cur.a, edgeCap);
    if (cur.goal === 0 && alpha <= 0.004) {
      entry.cur = null;
      entry.retiredFrame = frame;
      if (restSettle && best) {
        entry.cur = { obj: best.obj || null, p: best.p || null, px: best.px, py: best.py, a: 1, goal: 1 };
        return { cand: best, alpha: 1 };
      }
      return null;
    }
    return { cand: matched, alpha };
  }

  return { clear, beginFrame, pick };
}

export const mixHex = (a, b, t) => {
  if (!/^#[0-9a-f]{6}$/i.test(a) || !/^#[0-9a-f]{6}$/i.test(b)) return a;
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (s) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
};

export function recordMarkStat(markStats, ord, x, y, r, ang, corner) {
  markStats.n[ord] = (markStats.n[ord] || 0) + 1;
  if (!markStats.big[ord] || r > markStats.big[ord].r + 1e-9) {
    markStats.big[ord] = { x, y, r, ang, corner: !!corner };
  }
}

export function drawNamePill(ctx, text, px, py, plate, color, widthCache, labelTracker, f, alpha = 1) {
  if (!(alpha > 0.004)) return;
  const prevAlpha = Number.isFinite(ctx.globalAlpha) ? ctx.globalAlpha : 1;
  if (alpha < 1) ctx.globalAlpha = prevAlpha * alpha;
  let w = widthCache ? widthCache.get(text) : undefined;
  if (w === undefined) {
    w = ctx.measureText(text).width;
    if (widthCache) widthCache.set(text, w);
  }
  const bw = w + 8;
  ctx.fillStyle = plate;
  ctx.beginPath();
  ctx.roundRect(px - bw / 2, py - 9, bw, 18, 5);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillText(text, px, py + 0.5);
  if (alpha < 1) ctx.globalAlpha = prevAlpha;
  labelTracker?.place(f, text, px, py);
}

export function bucketInMap(map, w, invLn2, bucketStep) {
  const b = Math.round(Math.log(w) * invLn2);
  let entry = map.get(b);
  if (!entry) { entry = { b, w: Math.pow(2, b / bucketStep), d: new Path2D() }; map.set(b, entry); }
  return entry;
}

export function paintCollarTierPaths(ctx, { sel, col, flipCol, edge, dark, buckets, lines, linesFlip, plains, body, bodyFlip, fine }) {
  if (sel) {
    ctx.strokeStyle = dark ? 'rgba(255,214,64,0.9)' : 'rgba(255,196,0,0.95)';
    for (const bp of buckets.values()) { ctx.lineWidth = bp.w + Math.max(4, bp.w * 0.9); ctx.stroke(bp.d); }
    for (const bp of lines.values()) { ctx.lineWidth = bp.w + 5; ctx.stroke(bp.d); }
    if (linesFlip) for (const bp of linesFlip.values()) { ctx.lineWidth = bp.w + 5; ctx.stroke(bp.d); }
    for (const bp of plains.values()) { ctx.lineWidth = bp.w + 4; ctx.stroke(bp.d); }
  }
  if (body) { ctx.fillStyle = col; ctx.fill(body); }
  if (bodyFlip && flipCol) { ctx.fillStyle = flipCol; ctx.fill(bodyFlip); }
  ctx.strokeStyle = mixHex(col, edge, 0.62);
  let curAlpha = 1;
  const setAlpha = (a) => { if (a !== curAlpha) { curAlpha = a; ctx.globalAlpha = a; } };
  for (const bp of buckets.values()) {
    const w = Math.max(0.5, bp.w);
    setAlpha(fine ? Math.min(1, bp.w / 0.5) : 1);
    ctx.lineWidth = w + (fine ? Math.max(w * 0.34, Math.min(1.1, 0.55 * bp.w)) : Math.max(1.1, w * 0.34));
    ctx.stroke(bp.d);
  }
  for (const bp of lines.values()) {
    ctx.lineWidth = Math.max(EDGE_MIN, bp.w);
    setAlpha(Math.min(1, bp.w / EDGE_MIN));
    ctx.stroke(bp.d);
  }
  if (linesFlip && linesFlip.size && flipCol) {
    ctx.strokeStyle = mixHex(flipCol, edge, 0.62);
    for (const bp of linesFlip.values()) {
      ctx.lineWidth = Math.max(EDGE_MIN, bp.w);
      setAlpha(Math.min(1, bp.w / EDGE_MIN));
      ctx.stroke(bp.d);
    }
  }
  ctx.strokeStyle = col;
  for (const bp of buckets.values()) {
    setAlpha(fine ? Math.min(1, bp.w / 0.5) : 1);
    ctx.lineWidth = Math.max(0.5, bp.w);
    ctx.stroke(bp.d);
  }
  setAlpha(1);
  for (const bp of plains.values()) { ctx.lineWidth = bp.w; ctx.stroke(bp.d); }
}

function projectPt2D(G, pt, hypK, isDisc, cx, cy, Rpx, scaleE, out) {
  if (!hypK) { out[0] = cx + scaleE * pt[0]; out[1] = cy - scaleE * pt[1]; out[2] = scaleE; return; }
  if (isDisc) { const k = Rpx / (1 + pt[2]); out[0] = cx + k * pt[0]; out[1] = cy - k * pt[1]; out[2] = k; return; }
  projectInto(G, pt, out);
}

/**
 * Compute mark stats (counts per order, largest per order, plain dot count) matching `paintCones`
 * for frames whose marks were drawn on WebGL2.
 */
export function computeMarkStatsFromArgs(a) {
  const out = { n: {}, big: {}, dots: 0 };
  const { conesShown, ords, markFrames, hypK, isDisc, isUhp, isBand, G, W, cx, cy, Rpx, scaleE, chart, uhpAngle, mu, big, over } = a;
  const unitOf = (c) => (mu && mu[c.f]) || MARK_UNIT;
  const kRef = markRefScale(hypK ? 'H' : 'E', G, scaleE);
  const _p = [0, 0, 0];
  for (let i = 0; i < conesShown.length; i++) {
    const c = conesShown[i];
    if (c.port && !c.corner) continue;
    if (c.corner && !(ords && marked(ords[c.f]))) continue;
    if (over && !(big && big.has(c.f))) continue;
    projectPt2D(G, c.p, hypK, isDisc, cx, cy, Rpx, scaleE, _p);
    const px = _p[0], py = _p[1], k = _p[2];
    if ((isUhp || isBand) && (px < -20 || px > W + 20 || py < -20 || py > G.y0 + 20)) continue;
    const isBig = !!(big && big.has(c.f));
    const ord = ords ? ords[c.f] : 0;
    const u = unitOf(c);
    const rRes = markLocalRadius(k, kRef, isBig ? 1.3 * u : (big ? 0.8 : 1) * u, { maxR: isBig ? 8.5 : (big ? 0.8 * MARK_MAX : MARK_MAX) });
    if (!(rRes.alpha > 0)) continue;
    const rr = rRes.r;
    const ring = isRingOrder(ord) && rr >= MARK_BADGE_MIN;
    if (!marked(ord) || rr < MARK_SHAPE_MIN || (!c.T && !ring)) { out.dots++; continue; }
    const ang = ring ? 0 : (hypK ? markAngleChart(chart, uhpAngle, c.T, c.corner ? null : markFrames && markFrames[c.f], c.p, !!(G && G.upright), G && G.deep) : markAngle(false, c.T, c.corner ? null : markFrames && markFrames[c.f], c.p));
    recordMarkStat(out, ord, px, py, rr, ang, c.corner);
  }
  return out;
}

/** A run of places, laid into a path. */
const layPts = (path, pts) => { for (let i = 0; i < pts.length; i++) { if (i) path.lineTo(pts[i][0], pts[i][1]); else path.moveTo(pts[i][0], pts[i][1]); } };
function uhpRotN(G, n) {
  return [G.cosA * n[0] - G.sinA * n[1], G.sinA * n[0] + G.cosA * n[1], n[2]];
}

function uhpLineX(G, nx, a, b, s, v) {
  return G.cx + G.S * ((b - 2 * s * v + a * v * v) / (nx + (nx >= 0 ? 1 : -1) * Math.sqrt(Math.max(0, 1 + 2 * a * s * v - a * a * v * v))));
}

function traceUhpGeodesic(path, G, W, n, moveFirst = true) {
  const [nx, ny, nz] = uhpRotN(G, n), a = nz - ny, b = nz + ny;
  if (Math.abs(a) < 1e-3) {
    if (Math.abs(nx) < 1e-6) return;
    const vTop = (G.y0 + 8) / G.S, N = 16;
    for (let i = 0; i <= N; i++) {
      const v = (vTop * i) / N, px = uhpLineX(G, nx, a, b, 0, v), py = G.y0 - G.S * v;
      if (i === 0 && moveFirst) path.moveTo(px, py); else path.lineTo(px, py);
    }
    return;
  }
  const sx = G.cx + G.S * (nx / a), rPx = G.S / Math.abs(a);
  if (sx + rPx < -10 || sx - rPx > W + 10 || rPx < 0.4) return;
  if (moveFirst) path.moveTo(sx + rPx, G.y0);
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

/**
 * Create a stateful 2D canvas painter for hyperbolic ('H') and Euclidean ('E') patterns.
 * Holds per-disc subdivision caches and reusable hot-path scratch typed arrays.
 */
export function createDiscPaint2D() {
  const subH2Cache = new WeakMap();
  const subH2LodCache = new WeakMap();
  const subE2Cache = new WeakMap();
  const subE2RadCache = new WeakMap();
  const textWidths = new Map();
  const _proj = [0, 0, 0], _projV = [0, 0, 0];
  const kagomeCells = createKagomeCells();
  let X2Buf = new Float64Array(128), Y2Buf = new Float64Array(128), K2Buf = new Float64Array(128);
  const seen = { k: 0, kMax: 0, xlo: 0, xhi: 0, ylo: 0, yhi: 0 };
  const calmNames = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const getSubE2 = (poly) => {
    let pts = subE2Cache.get(poly);
    if (!pts) { pts = subdivideE2(poly).pts; subE2Cache.set(poly, pts); }
    return pts;
  };
  const getSubE2Rad = (sp) => {
    let r = subE2RadCache.get(sp);
    if (r === undefined) {
      r = 0;
      for (let i = 0; i < sp.length; i++) {
        const d = Math.hypot(sp[i][0], sp[i][1]);
        if (d > r) r = d;
      }
      subE2RadCache.set(sp, r);
    }
    return r;
  };
  const getSubH2 = (poly, half = 0, fast = false) => {
    const cache = fast ? subH2LodCache : subH2Cache;
    let entry = cache.get(poly);
    if (!entry) {
      const subOpts = fast ? { maxSeg: 0.12, sagTarget: 0.004, maxSub: 5 } : undefined;
      if (half > 0) {
        const rim = poly.slice(0, half);
        rim.open = true; rim.prev = poly.prev; rim.next = poly.next;
        const sub = subdivideH2(rim, subOpts);
        entry = sub.sub ? { pts: sub.pts.concat(poly.slice(half)), half: sub.pts.length } : { pts: poly, half };
      } else {
        entry = { pts: subdivideH2(poly, subOpts).pts, half: 0 };
      }
      cache.set(poly, entry);
    }
    return entry;
  };

  const funnelSeen = new Float64Array(3);   // (a funnel's [skip, showLevels, rho]: chart.js, funnelView)
  // ---- the open funnels. Beyond its cuff a funnel holds nothing of the pattern: that half of the plane is tinted in
  // the funnel's colour, with the curves that run at one depth after another beyond the cuff (hypercycles; on the
  // surface they are closed curves, each longer than the last by the cosh of its depth: the funnel flares), fainter
  // the deeper. A funnel's entry is { c, n, f }: its cuff's line with n towards the pattern, f its feature.
  // (kept for the cuffs' own lines and the names, drawn over the print further down)
  function paintFunnels(ctx, p) {
    const { o, G, W, cx, cy, Rpx, isUhp, isBand, isKlein, isRadial, dark, isFluid, funnels, selC } = p;
    // (in a radial view chain-gl leaves the funnels to this painter, chain-gl-layers.js renderSceneContent: a funnel's
    //  cuff is neither the disc's circle nor Klein's chord there)
    const usedGL = p.usedGL && !isRadial;
    const funnelArt = new Map();
    if (!funnels) return funnelArt;
    // (a radial view, radial-chart.js: the cuff through its points, and what lies beyond it closed round the rim by
    //  the side away from the pattern, which is where the normal shows)
    const radialBeyond = (path, n) => {
      const pts = radialCurve(G, n);
      if (pts.length < 2) return;
      layPts(path, pts);
      const a1 = Math.atan2(pts[pts.length - 1][1] - cy, pts[pts.length - 1][0] - cx), a0 = Math.atan2(pts[0][1] - cy, pts[0][0] - cx);
      const turn = (x) => ((x % TAU) + TAU) % TAU, toPattern = Math.atan2(-n[1], n[0]);
      path.arc(cx, cy, Rpx + 2, a1, a0, turn(toPattern - a1) < turn(a0 - a1));
      path.closePath();
    };
    const curveDisc = (path, n, s, from) => {
      const h = Math.hypot(n[0], n[1]), phi = Math.atan2(n[1], n[0]), al = Math.acos(Math.max(-1, Math.min(1, n[2] / h)));
      const e1 = [Math.cos(phi + al), Math.sin(phi + al)], e2 = [Math.cos(phi - al), Math.sin(phi - al)], q = n[2] + s;
      const to = (u, v, first) => { const x = cx + Rpx * u, y = cy - Rpx * v; if (first && !from) path.moveTo(x, y); else path.lineTo(x, y); };
      if (Math.abs(q) < 1e-7 * h) { to(e1[0], e1[1], true); to(e2[0], e2[1], false); return [phi, al]; }
      const C0 = n[0] / q, C1 = n[1] / q, Rc = Math.sqrt(1 + s * s) / Math.abs(q), wrap = (a) => a - TAU * Math.round(a / TAU);
      // (the middle of the arc: on the line through the disc's middle and the circle's, on the side towards the disc's)
      const t1 = Math.atan2(e1[1] - C1, e1[0] - C0), t2 = Math.atan2(e2[1] - C1, e2[0] - C0), tm = q > 0 ? phi + Math.PI : phi;
      const a = wrap(tm - t1), b = wrap(t2 - tm), m = Math.max(6, Math.min(140, Math.ceil((Rpx * Rc * (Math.abs(a) + Math.abs(b))) / 7)));
      for (let i = 0; i <= m; i++) { const t = t1 + ((a + b) * i) / m; to(C0 + Rc * Math.cos(t), C1 + Rc * Math.sin(t), i === 0); }
      return [phi, al];
    };
    const curveKlein = (path, n, s) => {
      const h = Math.hypot(n[0], n[1]), phi = Math.atan2(n[1], n[0]), al = Math.acos(Math.max(-1, Math.min(1, n[2] / h)));
      const e1 = [Math.cos(phi + al), Math.sin(phi + al)], e2 = [Math.cos(phi - al), Math.sin(phi - al)];
      const to = (u, v, first) => { const x = cx + Rpx * u, y = cy - Rpx * v; if (first) path.moveTo(x, y); else path.lineTo(x, y); };
      if (!(s > 0)) { to(e1[0], e1[1], true); to(e2[0], e2[1], false); return [phi, al]; }
      const ch = Math.sqrt(1 + s * s), p0 = [(n[2] * n[0]) / h, (n[2] * n[1]) / h, h], v = [n[1] / h, -n[0] / h, 0];
      const m = Math.max(8, Math.min(48, Math.ceil((2 * Rpx / h) / 10)));
      for (let i = 0; i <= m; i++) {
        const u = (-0.5 + i / m) * Math.PI, cu = Math.cos(u), su = Math.sin(u);
        const wx = p0[0] * ch + v[0] * ch * su - n[0] * s * cu, wy = p0[1] * ch + v[1] * ch * su - n[1] * s * cu, wz = p0[2] * ch - n[2] * s * cu;
        to(wx / wz, wy / wz, i === 0);
      }
      return [phi, al];
    };
    const addUhpFunnel = (g, n, rhoUhp, showLevels) => {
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
        if (a < 0) {
          if (sx + rPx >= -10 && sx - rPx <= W + 10) {
            g.area.moveTo(sx + rPx, G.y0);
            g.area.arc(sx, G.y0, rPx, 0, Math.PI, true);
            g.area.closePath();
          }
        } else {
          g.area.moveTo(0, 0); g.area.lineTo(W, 0); g.area.lineTo(W, G.y0); g.area.lineTo(0, G.y0); g.area.closePath();
          if (sx + rPx >= -10 && sx - rPx <= W + 10) {
            g.area.moveTo(sx + rPx, G.y0);
            g.area.arc(sx, G.y0, rPx, 0, Math.PI, true);
            g.area.closePath();
          }
        }
      }
      traceUhpCurve(g.cuff, 0);
      if (showLevels) for (let j = 0; j < FUNNEL_LEVELS.length; j++) { traceUhpCurve(g.levels[j], Math.sinh(FUNNEL_LEVELS[j])); g.has[j] = true; }
    };
    for (const l of funnels) {
      const n = l.n;
      funnelView(G, n, Rpx, funnelSeen);
      if (funnelSeen[0]) continue;
      const rho = funnelSeen[2], showLevels = funnelSeen[1] === 1;
      let g = funnelArt.get(l.f);
      if (!g) funnelArt.set(l.f, (g = usedGL ? { best: null, cuff: null } : { area: new Path2D(), cuff: new Path2D(), levels: FUNNEL_LEVELS.map(() => new Path2D()), has: FUNNEL_LEVELS.map(() => false), best: null }));
      const p0 = unitPt([n[2] * n[0], n[2] * n[1], 1 + n[2] * n[2]]);
      if (!usedGL) {
        if (isUhp) {
          if (!isFluid) addUhpFunnel(g, n, rho, showLevels);
          else traceUhpGeodesic(g.cuff, G, W, n, true);
        } else if (isBand) {
          if (!isFluid) {
            layPts(g.area, bandBeyond(G, n)); g.area.closePath();
            if (showLevels) for (let j = 0; j < FUNNEL_LEVELS.length; j++) { layPts(g.levels[j], bandCurve(G, n, -FUNNEL_LEVELS[j])); g.has[j] = true; }
          }
          layPts(g.cuff, bandCurve(G, n));
        } else if (isRadial) {
          if (!isFluid) {
            radialBeyond(g.area, n);
            if (showLevels) for (let j = 0; j < FUNNEL_LEVELS.length; j++) { layPts(g.levels[j], radialCurve(G, n, -FUNNEL_LEVELS[j])); g.has[j] = true; }
          }
          layPts(g.cuff, radialCurve(G, n));
        } else {
          const fn = isKlein ? curveKlein : curveDisc;
          if (!isFluid) {
            const [phi, al] = fn(g.area, n, 0, false);
            g.area.arc(cx, cy, Rpx + 2, -(phi - al), -(phi + al) + TAU, false);
            g.area.closePath();
            if (showLevels) for (let j = 0; j < FUNNEL_LEVELS.length; j++) { fn(g.levels[j], n, Math.sinh(FUNNEL_LEVELS[j]), false); g.has[j] = true; }
          }
          fn(g.cuff, n, 0, false);
        }
      } else if (usedGL && p.isDomainGL && selC.has(l.f)) {
        if (!g.cuff) g.cuff = new Path2D();
        if (isUhp) traceUhpGeodesic(g.cuff, G, W, n, true);
        else if (isBand) layPts(g.cuff, bandCurve(G, n));
        else if (isRadial) layPts(g.cuff, radialCurve(G, n));
        else (isKlein ? curveKlein : curveDisc)(g.cuff, n, 0, false);
      }
      // (the funnel's name stands in its largest copy: the one the middle is in, or whose cuff passes nearest)
      // (of two equally near, as on a symmetric shape: the upper one, then the one further left, whatever order the list comes in)
      const was = g.best;
      if (!was || (Math.abs(n[2] - was.n[2]) > 1e-7 * (1 + Math.abs(n[2])) ? n[2] > was.n[2] : Math.abs(p0[1] - was.p0[1]) > 1e-6 * (1 + p0[2]) ? p0[1] > was.p0[1] : p0[0] < was.p0[0])) g.best = { n, p0, rho, openInf: isUhp && (n[2] - (G.sinA * n[0] + G.cosA * n[1]) >= 0) };
    }
    if (!usedGL && !isFluid) for (const [f, g] of funnelArt) {
      const on = selC.has(f);
      ctx.fillStyle = o.colors[f];
      ctx.globalAlpha = (dark ? 0.16 : 0.1) * (on ? 2 : 1); ctx.fill(g.area);
      ctx.strokeStyle = o.colors[f]; ctx.lineWidth = 1;
      for (let j = 0; j < g.levels.length; j++) { if (!g.has[j]) continue; ctx.globalAlpha = (dark ? 0.5 : 0.42) * Math.pow(0.74, j); ctx.stroke(g.levels[j]); }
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
        ctx.fillStyle = dark ? 'rgba(90,140,145,0.11)' : 'rgba(0,114,178,0.065)';
        hasOpenTint = true;
      }
      const tx0 = l.t[0], ty0 = l.t[1], nx0 = -ty0, ny0 = tx0;
      // Outward normal points away from strip center (0,0) in line's side or use sign of dot(p, n)
      const side = l.p[0] * nx0 + l.p[1] * ny0 >= 0 ? 1 : -1;
      const ox = side * nx0 * big, oy = side * ny0 * big;
      const ax = cx + scaleE * (l.p[0] - tx0 * big), ay = cy - scaleE * (l.p[1] - ty0 * big);
      const bx = cx + scaleE * (l.p[0] + tx0 * big), by = cy - scaleE * (l.p[1] + ty0 * big);
      const cx1 = cx + scaleE * (l.p[0] + tx0 * big + ox), cy1 = cy - scaleE * (l.p[1] + ty0 * big + oy);
      const dx1 = cx + scaleE * (l.p[0] - tx0 * big + ox), dy1 = cy - scaleE * (l.p[1] - ty0 * big + oy);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(cx1, cy1); ctx.lineTo(dx1, dy1); ctx.closePath();
      ctx.fill();
    }
  }

  // ---- the plain print: a pinwheel of commas round every copy of every cone point (o.commas), one fill per cone point
  // (a print of motifs.js gives each feature's figures a dark edge besides, o.commas.under: the same figures a little
  // larger, in the feature's colour darkened, painted first and under them all)
  function paintCommas(ctx, p) {
    const { o, G, W, H, cx, cy, scaleE, isUhp, isBand, isKlein, isRadial, dark, edge, isFluid, over, usedGL, glCommas, sc, n, byF, selC, commaStats } = p;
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
          pre[pi] = { allPts, mAll, keepPts, mKeep };
        }
        const euPad = isHypC ? 0 : scaleE * euMaxR + 12, hypR = Math.acosh(hypZ);   // (how far the figures go from their place)
        for (const c of list) {
          let k;
          if (isHypC) {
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
          const T = c.T, T0 = T[0], T1 = T[1], T2 = T[2], T3 = T[3], T4 = T[4], T5 = T[5], T6 = T[6], T7 = T[7], T8 = T[8];
          const round = k * size >= COMMA_ROUND_PX, step = round ? 1 : (k * size < 2.2 ? 2 : 1);
          if (layer) { if (round) commaStats.round += polys.length; else commaStats.plain += polys.length; }
          for (let pi = 0; pi < pre.length; pi++) {
            const pr = pre[pi];
            const pts = round ? pr.keepPts : pr.allPts, m = round ? pr.mKeep : pr.mAll;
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
                const c = 1 / Math.sqrt(1 + y * y);
                px = G.cx + G.S * Math.asinh(x * c); py = G.cy - G.S * Math.atan(y);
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
              } else if (j === 0) path.moveTo(px, py); else path.lineTo(px, py);
            }
            if (layer && maxX > 0 && minX < W && maxY > 0 && minY < H) {
              const spanFrac = Math.max(maxX - minX, maxY - minY) / Math.max(1, Math.min(W, H));
              if (spanFrac > (commaStats.maxSpanFrac || 0)) commaStats.maxSpanFrac = spanFrac;
            }
            if (round) { path.quadraticCurveTo(lx, ly, (lx + x0) / 2, (ly + y0) / 2); path.quadraticCurveTo(x0, y0, mx0, my0); }
            path.closePath();
          }
        }
        if (!layer) { ctx.fillStyle = mixHex(o.colors[f], edge, 0.62); ctx.fill(path); continue; }
        if (selC.has(f)) { ctx.strokeStyle = dark ? 'rgba(255,214,64,0.95)' : 'rgba(255,196,0,0.98)'; ctx.lineWidth = over ? 3.2 : 5; ctx.stroke(path); }
        if (!over) { ctx.fillStyle = o.colors[f]; ctx.fill(path); }
      }
    }
  }

  // ---- the weave: bands along lines (o.weave: groups, the lowest first, each { color, lines: [{ n | p, t, half }] }).
  // A group's bands are one fill, with the dark of their edges under all of them: where two of a group cross
  // nothing says which is above. A later group lies over the earlier ones, edges and all.
  function paintWeave(ctx, p) {
    const { o, G, W, H, cx, cy, Rpx, scaleE, isUhp, isBand, isKlein, dark, ground, edge, isFluid, over, usedGL, glWeave, funnels } = p;
    if (!o.weave || !o.weave.length || over || isFluid || (usedGL && glWeave)) return;

    const traceKleinBand = (path, n, half, push) => {
      const ch = Math.cosh(half), sh = Math.sinh(half), h = Math.hypot(n[0], n[1]);
      const p0 = [(n[2] * n[0]) / h, (n[2] * n[1]) / h, h], v = [n[1] / h, -n[0] / h, 0];
      const N = Math.max(8, Math.min(48, Math.ceil((2 * Rpx / h) / 10)));
      for (let s = -1; s <= 1; s += 2) for (let i = 0; i <= N; i++) {
        const u = (s < 0 ? -0.5 + i / N : 0.5 - i / N) * Math.PI, cu = Math.cos(u), su = Math.sin(u);
        const wx = p0[0] * ch + v[0] * ch * su - s * n[0] * sh * cu, wy = p0[1] * ch + v[1] * ch * su - s * n[1] * sh * cu, wz = p0[2] * ch - s * n[2] * sh * cu;
        const px = cx + (Rpx * wx) / wz, py = cy - (Rpx * wy) / wz;
        if (push) push.push([px, py]);
        else if (s < 0 && i === 0) path.moveTo(px, py); else path.lineTo(px, py);
      }
      if (path) path.closePath();
    };
    const band = (l, half) => {
      const path = new Path2D();
      if (o.kind === 'H') {
        if (isKlein) { traceKleinBand(path, l.n, half); return path; }
        const n = l.n, ch = Math.cosh(half), sh = Math.sinh(half);
        // the two curves at the distance `half` from the line with normal n: p(t) cosh(half) +- n sinh(half)
        const p0 = unitPt([n[2] * n[0], n[2] * n[1], 1 + n[2] * n[2]]), v = mcross(n, p0), zmax = 2 / Math.max(1e-3, 3 / Rpx), tmax = Math.acosh(Math.max(1.0001, zmax / p0[2]));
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
      } else if (l.a && l.b) {
        const dx = l.b[0] - l.a[0], dy = l.b[1] - l.a[1], dl = Math.hypot(dx, dy) || 1;
        const nx = -dy / dl, ny = dx / dl;
        const P = (q, b) => [cx + scaleE * (q[0] + nx * b), cy - scaleE * (q[1] + ny * b)];
        [P(l.a, half), P(l.b, half), P(l.b, -half), P(l.a, -half)].forEach((q, i) => (i ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1])));
      } else {
        const big = Math.hypot(W, H) / scaleE, nx = -l.t[1], ny = l.t[0];
        const P = (a, b) => [cx + scaleE * (l.p[0] + l.t[0] * a + nx * b), cy - scaleE * (l.p[1] + l.t[1] * a + ny * b)];
        [P(-big, half), P(big, half), P(big, -half), P(-big, -half)].forEach((q, i) => (i ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1])));
      }
      path.closePath();
      return path;
    };

    // (a band in the disc or the half-plane: the lune between its two curves, laid as two circular arcs)
    const LUNE = 1;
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
      if ((ar >= 0) === (LUNE > 0)) {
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
      if (o.kind !== 'H') { const q = band(l, half); if (q) slow.push(q); return; }
      if (isKlein) { traceKleinBand(path, l.n, half); return; }
      if (layHypLune(path, l, half)) return;
      if (isUhp) {
        const [nx, ny, nz] = uhpRotN(G, l.n), a = nz - ny, b = nz + ny, s = Math.sinh(half);
        const vTop = (G.y0 + 8) / G.S, N = 14;
        for (let i = 0; i <= N; i++) {
          const v = (vTop * i) / N, px = uhpLineX(G, nx, a, b, s, v), py = G.y0 - G.S * v;
          if (i === 0) path.moveTo(px, py); else path.lineTo(px, py);
        }
        for (let i = N; i >= 0; i--) {
          const v = (vTop * i) / N, px = uhpLineX(G, nx, a, b, -s, v), py = G.y0 - G.S * v;
          path.lineTo(px, py);
        }
        path.closePath();
        return;
      }
      if (isBand) {
        if (bandLineScale(G, l.n, 60)) { layPts(path, bandCurve(G, l.n, half).concat(bandCurve(G, l.n, -half).reverse())); path.closePath(); }
        return;
      }
      const q = band(l, half); if (q) slow.push(q);
    };
    const bandMinEff = BAND_MIN;
    // (a band too narrow to draw, or out of sight: left out)
    const tooThin = (l) => {
      if (o.kind !== 'H') return false;
      if (isBand) return 2 * l.half * bandLineScale(G, l.n, 60) < bandMinEff;
      if (isUhp) {
        const [nx, ny, nz] = uhpRotN(G, l.n), a = nz - ny;
        if (Math.abs(a) > 1e-7) {
          const rc = 1 / Math.abs(a), uc = nx / a, ro = rc * Math.cosh(2.5 * l.half);
          if (2 * l.half * G.S * rc < bandMinEff) return true;
          if (G.cx + G.S * (uc + ro) < -20 || G.cx + G.S * (uc - ro) > W + 20) return true;
        }
        return false;
      }
      if (isKlein) return 2 * l.half * Rpx < bandMinEff * Math.sqrt(1 + l.n[2] * l.n[2]);
      return 2 * l.half * Rpx < bandMinEff * (1 + Math.sqrt(1 + l.n[2] * l.n[2]));
    };

    if (o.woven) {
      paintKagomeWeave(ctx, p, { LUNE, lune, inDisc, inUhp, tooThin, layHypLune });
      return;
    }

    for (const g of o.weave) {
      const rim = new Path2D(), body = new Path2D(), rimSlow = [], bodySlow = [], glow = g.on ? new Path2D() : null, glowSlow = [];
      for (const l of g.lines) {
        if (!(l.half > 0) || tooThin(l)) continue;
        if (glow) lay(glow, glowSlow, l, l.half * 2.3 + (o.kind === 'H' ? 0 : 2 / scaleE));
        lay(rim, rimSlow, l, l.half * 1.34 + (o.kind === 'H' ? 0 : 0.55 / scaleE)); lay(body, bodySlow, l, l.half);
      }
      if (glow) { ctx.fillStyle = dark ? 'rgba(255,214,64,0.9)' : 'rgba(255,196,0,0.95)'; ctx.fill(glow); for (const q of glowSlow) ctx.fill(q); }
      ctx.fillStyle = mixHex(g.color, edge, 0.62); ctx.fill(rim); for (const q of rimSlow) ctx.fill(q);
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
  // For the paths of a group to fill as one, every band and cell in them runs round the same way (LUNE): what is
  // laid point by point is turned so (poly), and so are the lunes of the disc and the half-plane (lune).
  function paintKagomeWeave(ctx, p, { LUNE, tooThin, layHypLune }) {
    const { o, G, W, H, cx, cy, Rpx, scaleE, isUhp, isBand, isKlein, dark, ground, edge, funnels } = p;
    const poly = (path, pts) => {
      let a = 0;
      for (let i = 0, n = pts.length; i < n; i++) { const pt = pts[i], q = pts[(i + 1) % n]; a += pt[0] * q[1] - q[0] * pt[1]; }
      const fwd = (a >= 0) === (LUNE > 0), n = pts.length;
      for (let i = 0; i < n; i++) { const pt = pts[fwd ? i : n - 1 - i]; if (i) path.lineTo(pt[0], pt[1]); else path.moveTo(pt[0], pt[1]); }
      path.closePath();
    };
    // (a band point by point: the two curves at the distance `half` from the line, out to the edge of the picture)
    const ptsOf = (l, half) => {
      const pts = [];
      if (o.kind !== 'H') {
        const big = Math.hypot(W, H) / scaleE, nx = -l.t[1], ny = l.t[0];
        const P = (a, b) => [cx + scaleE * (l.p[0] + l.t[0] * a + nx * b), cy - scaleE * (l.p[1] + l.t[1] * a + ny * b)];
        return [P(-big, half), P(big, half), P(big, -half), P(-big, -half)];
      }
      const n = l.n, ch = Math.cosh(half), sh = Math.sinh(half);
      if (isBand) return bandCurve(G, n, half).concat(bandCurve(G, n, -half).reverse());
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
      const p0 = unitPt([nn[2] * nn[0], nn[2] * nn[1], 1 + nn[2] * nn[2]]), v = mcross(nn, p0), zmax = 2 / Math.max(1e-3, 3 / Rpx), tmax = Math.acosh(Math.max(1.0001, zmax / p0[2]));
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
      if (o.kind === 'H') {
        if (isKlein) {
          const n = l.n, s = Math.sinh(half), ch = Math.cosh(half), hh = n[0] * n[0] + n[1] * n[1], h = Math.sqrt(hh), k = hh + s * s;
          if (!(h > 1e-9)) return;
          const ex = n[0] / h, ey = n[1] / h, u0 = (h * n[2]) / k, A = (Rpx * s * ch) / k, B = (Rpx * ch) / Math.sqrt(k);
          const x0 = cx + Rpx * u0 * ex, y0 = cy - Rpx * u0 * ey, rot = Math.atan2(-ey, ex);
          path.moveTo(x0 + A * Math.cos(rot), y0 + A * Math.sin(rot));
          path.ellipse(x0, y0, A, B, rot, 0, TAU, true);
          return;
        }
        if (!isBand && layHypLune(path, l, half)) return;
      }
      const pts = ptsOf(l, half);
      if (pts.length >= 3) poly(path, pts);
    };
    const E0 = o.kind === 'H' ? 0 : 0.55 / scaleE, GAP = o.gap || 0.5;
    const P = o.weave.map((g) => ({ g, halo: new Path2D(), rim: new Path2D(), body: new Path2D(), glow: g.on ? new Path2D() : null, any: false, ls: [] }));
    const hyp = o.kind === 'H';
    let cmax = 0, nls = 0;
    const cuffs = hyp && funnels ? funnels.map((f) => { const k = 1 / Math.sqrt(Math.max(1e-300, mdot(f.n, f.n))); return [f.n[0] * k, f.n[1] * k, f.n[2] * k]; }) : [];
    const onCuff = (n) => { for (const c of cuffs) if (Math.abs(Math.abs(mdot(n, c)) - 1) < 1e-6) return true; return false; };
    for (let gi = 0; gi < P.length; gi++) {
      const q = P[gi];
      for (const l of q.g.lines) {
        if (!(l.half > 0) || tooThin(l)) continue;
        const rim = l.half * 1.34 + E0, halo = rim + l.half * GAP + (hyp ? 0 : 0.6 / scaleE);
        if (q.glow) layW(q.glow, l, l.half * 2.3 + (hyp ? 0 : 2 / scaleE));
        if (!q.g.on) {
          // (each band's line for the cells below: its unit normal n, <x, n> = 0 on it; in the plane the normal
          // and the offset, n = (m0, m1, offset), and a point as (x, y, 1))
          let n;
          if (hyp) { const v = l.n, k = 1 / Math.sqrt(Math.max(1e-300, mdot(v, v))); n = [v[0] * k, v[1] * k, v[2] * k]; }
          else { const m0 = -l.t[1], m1 = l.t[0]; n = [m0, m1, m0 * l.p[0] + m1 * l.p[1]]; }
          if (!(cuffs.length && onCuff(n))) layW(q.halo, l, halo);
          q.ls.push({ half: l.half, rim, halo, id: q.ls.length, gi, g: nls++, n, n0: n[0], n1: n[1], n2: n[2] });
          if (halo > cmax) cmax = halo;
        }
        layW(q.rim, l, rim); layW(q.body, l, l.half); q.any = true;
      }
    }
    const paint = (q, rim = q.rim, body = q.body) => { ctx.fillStyle = mixHex(q.g.color, edge, 0.62); ctx.fill(rim); ctx.fillStyle = q.g.color; ctx.fill(body); };
    let below = false;
    for (const q of P) {
      if (q.g.on || !q.any) continue;
      if (below) { ctx.fillStyle = ground; ctx.fill(q.halo); }
      paint(q);
      below = true;
    }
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
    // into paths, each running round the same way as the rest of its group's (LUNE). A cell or a coat less than a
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
      const fwd = (ar >= 0) === (LUNE > 0);
      for (let i = 0; i < n; i++) { const k = fwd ? i : n - 1 - i; if (i) path.lineTo(buf[2 * k], buf[2 * k + 1]); else path.moveTo(buf[2 * k], buf[2 * k + 1]); }
    };
    const NP = P.length;
    const ord2 = kagomeCells.lay(P, nls, cmax, hyp, G, W, H, scaleE, 1, 1, cellOf, emit);
    for (let i = 0; i < NP; i++) {
      const cl = cells.get(1024 + i);
      if (!cl) continue;
      ctx.fillStyle = ground; ctx.fill(cl.halo);
      paint(P[i], cl.rim, cl.body);
    }
    for (const i of ord2) {
      const cl = cells.get(2048 + i);
      if (!cl) continue;
      ctx.fillStyle = ground; ctx.fill(cl.halo);
      paint(P[i], cl.rim, cl.body);
    }
    // (a band that is chosen: over everything, in the glow of a chosen collar)
    for (const q of P) {
      if (!q.g.on || !q.any) continue;
      ctx.fillStyle = dark ? 'rgba(255,214,64,0.9)' : 'rgba(255,196,0,0.95)'; ctx.fill(q.glow);
      paint(q);
    }
  }

  // ---- collars, tier by tier; within a tier by width (a few buckets), so that a tier is a handful of strokes.
  // A feature's entry is its rim (the chainmail), or a list of strands (prints.js): each a ribbon with a dark
  // edge (the default), a line in the feature's colour ('plain'), a thin dark line ('edge') or a filled shape ('fill').
  function paintCollars(ctx, p) {
    const { o, G, W, H, cx, cy, Rpx, scaleE, collarWmax, isUhp, isBand, isKlein, isRadial, isDisc, dark, edge, isFluid, usedGL, lod, fastLod, sc, n, byF, collarByF = null, selC, RIB } = p;
    if (usedGL || isFluid) return;
    const tileMode = !!(collarByF && o.collar && o.collar.byTile);
    const activeByF = tileMode ? collarByF : byF;
    const activeN = tileMode ? o.collar.length : n;
    const bucketStep = fastLod ? 4 : 6, invLn2 = bucketStep / Math.LN2;
    const levelGap = o.levelGap || 0;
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
          const c = 1 / Math.sqrt(1 + y * y);
          sx = G.cx + G.S * Math.asinh(x * c); sy = G.cy - G.S * Math.atan(y);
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
    // (the chainmail itself may have been drawn by chain-gl.js, on its own canvas under this one: then not here)
    const kMinFill = 1.1, boxMin = 0.6, kMinMail = 1.1;
    const pxStepTarget = 2.4 + 1.6 * lod, subThresh = 2.0 + 1.5 * lod;
    const viewE = o.kind !== 'H' && o.model && o.model.st && o.model.st.view;
    const viewFlipE = !!(viewE && (viewE[0] * viewE[4] - viewE[1] * viewE[3] < 0));
    for (let f = activeN - 1; f >= 0; f--) {
      const got = o.collar ? o.collar[f] : null;
      if (!got) continue;
      const strands = got.strands ? got : [got];
      const baseCol = o.colors[f % Math.max(1, o.colors.length)] || '#0072B2';
      const flipCol = got.flipColor ? got.flipColor : null;
      const cosetCols = got.cosetColors || null;
      const hasStrandColors = strands.some((s) => s && (s.color || s.flipColor));
      const multiColor = !!(flipCol || cosetCols || hasStrandColors);
      // (a mirror's or a neck's rim is laid along its line turn by turn: where, the scene says in `rims`)
      const at = !tileMode && sc.rims && sc.rims.length ? activeByF[f].concat(sc.rims.filter((c) => c.f === f)) : (activeByF[f] || []);
      if (!at.length) continue;
      const buckets = new Map(), lines = new Map(), plains = new Map();
      let body = null;
      const tierByCol = multiColor ? new Map() : null;
      const tierOf = (colKey) => {
        let t = tierByCol.get(colKey);
        if (!t) { t = { buckets: new Map(), lines: new Map(), plains: new Map(), body: null }; tierByCol.set(colKey, t); }
        return t;
      };
      const bucketIn = (map, w) => bucketInMap(map, w, invLn2, bucketStep);
      const colOf = (poly, c) => {
        if (cosetCols && c.coset !== undefined) return cosetCols[c.coset % cosetCols.length];
        const T = c.T;
        const flipped = ((T[0] * T[4] - T[1] * T[3] < 0) !== viewFlipE);
        return flipped ? (poly.flipColor || flipCol || poly.color || baseCol) : (poly.color || baseCol);
      };
      for (const poly of strands) {
        const m = poly ? poly.length : 0, open = !!(poly && poly.open);
        if (m < (got.strands && open ? 2 : 3)) continue;
        const rib = poly.rib || RIB, wmax = collarWmax(poly), look = poly.look || 'mail', map = look === 'edge' ? lines : look === 'plain' ? plains : buckets;
        // (a fine ribbon, the chainmail's: where it is under half a pixel wide it is listed at its own width, and drawn fainter for it below)
        const wFloor = poly.fine && look === 'mail' ? 0.06 : 0.5;
        let X2 = X2Buf, Y2 = Y2Buf, K2 = K2Buf;
        const ensureBuf = (len) => {
          if (len > X2Buf.length) { X2Buf = new Float64Array(len); Y2Buf = new Float64Array(len); K2Buf = new Float64Array(len); }
          X2 = X2Buf; Y2 = Y2Buf; K2 = K2Buf;
        };
        const isEuclid = o.kind !== 'H';
        const spE = isEuclid ? getSubE2(poly) : null, smE = spE ? spE.length : 0;
        const euRad = spE ? getSubE2Rad(spE) * scaleE + 20 : 0;
        const dE = !multiColor && spE && poly.level === undefined
          ? (look === 'fill' ? (body || (body = new Path2D())) : bucketIn(map, Math.max(0.5, Math.min(wmax, rib * 2 * scaleE))).d)
          : null;
        if (!isEuclid) ensureBuf(m);
        for (const c of at) {
          const T = c.T;
          // (a ring of ripples drawn small: where two rings would stand less than seven pixels apart every second
          // one is left out, and so on)
          if (poly.level !== undefined && levelGap > 0) {
            const gap = levelGap * (o.kind === 'H' ? (isDisc ? Rpx / (1 + c.p[2]) : scaleMax(G, c.p)) : scaleE), every = gap >= 7 ? 1 : gap >= 3.5 ? 2 : gap >= 1.75 ? 4 : 8;
            if (poly.level % every) continue;
          }
          if (isEuclid) {
            // the plane: one scale everywhere, one width
            const pxc = cx + scaleE * T[2], pyc = cy - scaleE * T[5];
            if (pxc + euRad < -20 || pxc - euRad > W + 20 || pyc + euRad < -20 || pyc - euRad > H + 20) continue;
            let d = dE;
            if (!d) {
              const t = multiColor ? tierOf(colOf(poly, c)) : null;
              if (look === 'fill') {
                d = t ? (t.body || (t.body = new Path2D())) : (body || (body = new Path2D()));
              } else {
                const targetMap = t ? (look === 'edge' ? t.lines : look === 'plain' ? t.plains : t.buckets) : map;
                d = bucketIn(targetMap, Math.max(0.5, Math.min(wmax, rib * 2 * scaleE))).d;
              }
            }
            // (A closed strand ends with a line back to its first point, and a filled one is left as it is: a fill
            // closes every shape itself. Path2D's closePath takes as long as the path has points, in Chrome: with a
            // thousand shapes in one path it took a third of a frame.)
            let fx = 0, fy = 0;
            const T0 = T[0] * scaleE, T1 = T[1] * scaleE, T2 = T[2] * scaleE;
            const T3 = T[3] * scaleE, T4 = T[4] * scaleE, T5 = T[5] * scaleE;
            for (let j = 0; j < smE; j++) { const q = spE[j], px = cx + T0 * q[0] + T1 * q[1] + T2 * q[2], py = cy - (T3 * q[0] + T4 * q[1] + T5 * q[2]); if (j === 0) { d.moveTo(px, py); fx = px; fy = py; } else d.lineTo(px, py); }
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
            if ((isUhp || isBand) && (seen.xhi < -40 || seen.xlo > W + 40 || seen.yhi < -40 || seen.ylo > G.y0 + 40)) continue;
            const want = poly.h ? pxStepTarget / (seen.kMax * poly.h) : 1, st = want >= 8 ? 8 : want >= 4 ? 4 : want >= 2 ? 2 : 1;
            let drawPoly = poly, dm = m, dhN = hN;
            if (st === 1 && seen.kMax * (poly.h || 0.15) > subThresh) {
              const sub = getSubH2(poly, hN, fastLod);
              if (sub.pts !== poly) { drawPoly = sub.pts; dm = drawPoly.length; dhN = sub.half; ensureBuf(dm); }
            }
            if (st < 8) { unseen(); spanAll(drawPoly, T, dm, dhN, st); }
            if ((isUhp || isBand) && (seen.xhi < -40 || seen.xlo > W + 40 || seen.yhi < -40 || seen.ylo > G.y0 + 40)) continue;
            if (seen.xhi - seen.xlo < boxMin && seen.yhi - seen.ylo < boxMin) continue;
            // (the line round a small shape: no thinner than EDGE_MIN on the screen, and fainter instead. See where it is stroked.)
            const t = multiColor ? tierOf(colOf(poly, c)) : null;
            const d = look === 'fill'
              ? (t ? (t.body || (t.body = new Path2D())) : (body || (body = new Path2D())))
              : bucketIn(t ? t.lines : map, Math.max(EDGE_FLOOR, Math.min(wmax, rib * 2 * seen.k))).d;
            if (dhN) {
              for (let j = 0; j < dhN; j += st) { if (j === 0) d.moveTo(X2[0], Y2[0]); else d.lineTo(X2[j], Y2[j]); }
              if ((dhN - 1) % st) d.lineTo(X2[dhN - 1], Y2[dhN - 1]);
              for (let j = dhN; j < dm; j += st) d.lineTo(X2[j], Y2[j]);
              if ((dm - dhN - 1) % st) d.lineTo(X2[dm - 1], Y2[dm - 1]);
            } else {
              for (let j = 0; j < dm; j += st) { if (j === 0) d.moveTo(X2[0], Y2[0]); else d.lineTo(X2[j], Y2[j]); }
              if ((dm - 1) % st) d.lineTo(X2[dm - 1], Y2[dm - 1]);
            }
            if (!open && look !== 'fill') d.lineTo(X2[0], Y2[0]);                // (not closePath: see the plane's, above)
            continue;
          }
          ensureBuf(m);
          let counted = open && poly.h && poly.i0 !== undefined;
          let dm = m, step = 1;
          if (!counted && m >= 16) {
            unseen(); span(poly, T, 0, m, 8);
            if (open && (m - 1) % 8) span(poly, T, m - 1, m, 1);
            if (seen.kMax * 1.1 < kMinMail) continue;                               // too small to see
            if ((isUhp || isBand) && (seen.xhi < -40 || seen.xlo > W + 40 || seen.yhi < -40 || seen.ylo > G.y0 + 40)) continue;
            step = poly.h ? Math.max(1, Math.min(12, Math.floor(pxStepTarget / (seen.kMax * poly.h)))) : seen.kMax < 7 ? 4 : seen.kMax < 18 ? 2 : 1;
            if (step >= 8) {
              step = 8;
            } else if (step > 1) {
              unseen(); span(poly, T, 0, m, step);
              if (open && (m - 1) % step) span(poly, T, m - 1, m, 1);
            } else {
              if (seen.kMax * (poly.h || 0.15) > subThresh) {
                const sub = getSubH2(poly, 0, fastLod);
                if (sub.pts !== poly) { dm = sub.pts.length; ensureBuf(dm); unseen(); span(sub.pts, T, 0, dm, 1); }
                else { unseen(); span(poly, T, 0, m, 1); }
              } else {
                unseen(); span(poly, T, 0, m, 1);
              }
            }
          } else {
            unseen(); span(poly, T, 0, m, 1);
            if (seen.kMax * 0.9 < kMinMail) continue;                               // too small to see
            if ((isUhp || isBand) && (seen.xhi < -40 || seen.xlo > W + 40 || seen.yhi < -40 || seen.ylo > G.y0 + 40)) continue;
            step = poly.h ? Math.max(1, Math.min(12, Math.floor(pxStepTarget / (seen.kMax * poly.h)))) : seen.kMax < 7 ? 4 : seen.kMax < 18 ? 2 : 1;
            if (step === 1 && seen.kMax * (poly.h || 0.15) > subThresh) {
              const sub = getSubH2(poly, 0, fastLod);
              if (sub.pts !== poly) {
                dm = sub.pts.length;
                ensureBuf(dm);
                unseen(); span(sub.pts, T, 0, dm, 1);
                counted = false;
              }
            }
          }
          const kmax = seen.k, kStep = seen.kMax, xlo = seen.xlo, xhi = seen.xhi, ylo = seen.ylo, yhi = seen.yhi;
          if (kStep * 0.9 < kMinMail) continue;                                     // too small to see
          if ((isUhp || isBand) && (xhi < -40 || xlo > W + 40 || yhi < -40 || ylo > G.y0 + 40)) continue;
          // A rim with no room at all is a point: a cone point that lies on another feature's line (on 22*3 both cone
          // points lie on the neck of the crown). It is drawn as what a ring comes to as it closes: a dot as wide as
          // the ribbon. (Left to the strokes of a ring of no length, some copies of it were drawn and some were not.)
          if (!open && xhi - xlo < 0.2 && yhi - ylo < 0.2) { if (poly.level === undefined) { const d = bucketIn(map, Math.max(0.5, Math.min(wmax, rib * 2 * kmax))).d; d.moveTo(X2[0], Y2[0]); d.lineTo(X2[0] + 0.02, Y2[0]); } continue; }
          const last = open ? dm - 1 : dm;
          let prevEntry = null, prevEnd = -1;
          for (let j = 0; j < last;) {
            let j2 = j + step;
            if (counted) { const want = pxStepTarget / (K2[j] * poly.h), s = want >= 8 ? 8 : want >= 4 ? 4 : want >= 2 ? 2 : 1; j2 = j + s - ((((poly.i0 + j) % s) + s) % s); }
            j2 = Math.min(j2, last);
            const a = j, b2 = j2 % dm, kk = (K2[a] + K2[b2]) * 0.5;
            if (kk * 0.9 >= kMinMail) {
              const w = Math.max(wFloor, Math.min(wmax, rib * 2 * kk));
              const entry = bucketIn(map, w);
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
      if (tierByCol) {
        if (selC.has(f)) {
          ctx.strokeStyle = dark ? 'rgba(255,214,64,0.9)' : 'rgba(255,196,0,0.95)';
          for (const t of tierByCol.values()) {
            for (const bp of t.buckets.values()) { ctx.lineWidth = bp.w + Math.max(4, bp.w * 0.9); ctx.stroke(bp.d); }
            for (const bp of t.lines.values()) { ctx.lineWidth = bp.w + 5; ctx.stroke(bp.d); }
            for (const bp of t.plains.values()) { ctx.lineWidth = bp.w + 4; ctx.stroke(bp.d); }
          }
        }
        for (const [colKey, t] of tierByCol) {
          paintCollarTierPaths(ctx, { sel: false, col: colKey, flipCol: null, edge, dark, buckets: t.buckets, lines: t.lines, linesFlip: null, plains: t.plains, body: t.body, bodyFlip: null, fine: !!got.fine });
        }
      } else {
        paintCollarTierPaths(ctx, { sel: selC.has(f), col: baseCol, flipCol: null, edge, dark, buckets, lines, linesFlip: null, plains, body, bodyFlip: null, fine: !!got.fine });
      }
    }
  }

  // ---- the cone points themselves
  // (a cut is shown by the cone points it parts, not by a line: those on its carved side are drawn large, in their colour)
  function paintCones(ctx, p) {
    const { o, G, W, H, cx, cy, Rpx, scaleE, chart, uhpAngle, isUhp, isBand, isDisc, dark, ground, ink, isFluid, over, usedGL, isDomainGL, selC, conesShown, glDrewCones, hasRingOrder, markStats } = p;
    const big = o.mark || null;
    // Each is marked as crystallographers mark a point of its order: a lens for 2, a triangle for 3, a square ...
    // (marks.js; his note of Thu 3 Dec 2026: "use crystallographic symbols like in [Classification of Surfaces] to
    // mark the location of those features"). A corner of a crown has the mark of its order too, its corners on the
    // mirror's lines. A copy drawn too small to show a shape is a dot, and so is a point of no finite order.
    const ords = o.orders || null, markFrames = (o.commas && o.commas.frames) || null, hypK = o.kind === 'H';
    // (how large a point's mark may be on the surface: less than a tenth of a unit where it has little room, marks.js)
    const mu = o.markUnit || null, unitOf = (c) => (mu && mu[c.f]) || MARK_UNIT;
    const kRef = markRefScale(hypK ? 'H' : 'E', G, scaleE);
    const putMark = (target, c, r, x, y) => {
      const n = ords ? ords[c.f] : 0;
      if (!marked(n) || r < MARK_SHAPE_MIN || !c.T) { markStats.dots++; target.moveTo(x + r, y); target.arc(x, y, r, 0, TAU); return; }
      const ang = hypK ? markAngleChart(chart, uhpAngle, c.T, c.corner ? null : markFrames && markFrames[c.f], c.p, !!(G && G.upright), G && G.deep) : markAngle(false, c.T, c.corner ? null : markFrames && markFrames[c.f], c.p);
      recordMarkStat(markStats, n, x, y, r, ang, c.corner);
      markShape(target, n, x, y, r, ang);
    };
    const projC = (pt) => {
      projectPt2D(G, pt, hypK, isDisc, cx, cy, Rpx, scaleE, _proj);
      const yMax = (isUhp || isBand ? G.y0 : H) + 20;
      return !(_proj[0] < -20 || _proj[0] > W + 20 || _proj[1] < -20 || _proj[1] > yMax);
    };
    if (!glDrewCones) {
      const bigCones = [], selCones = [], ringBadges = [];
      const fadePaths = [new Path2D(), new Path2D(), new Path2D()];
      const hasFade = [false, false, false];
      const hiCol = dark ? 'rgba(255,214,64,0.95)' : 'rgba(255,196,0,0.98)';
      if ((isFluid || usedGL) && selC.size) {
        const selPorts = new Path2D();
        let hasSelPort = false;
        for (const c of conesShown) {
          if ((c.corner && !(ords && marked(ords[c.f]))) || !selC.has(c.f) || !projC(c.p)) continue;
          const px = _proj[0], py = _proj[1], k = _proj[2];
          if (c.port && !c.corner) {
            const rp = Math.max(2.2, Math.min(6.5, 0.075 * k));
            if (rp >= 1.2) { selPorts.moveTo(px + rp, py); selPorts.arc(px, py, rp, 0, TAU); hasSelPort = true; }
            continue;
          }
          const rRes = markLocalRadius(k, kRef, unitOf(c));
          if (rRes.rawR >= 0.7) selCones.push({ c, px, py, r: Math.max(1.6, rRes.r) });
        }
        if (hasSelPort) { ctx.strokeStyle = hiCol; ctx.lineWidth = 3.5; ctx.stroke(selPorts); }
        if (selCones.length) {
          const selPath = new Path2D();
          for (const s of selCones) putMark(selPath, s.c, s.r, s.px, s.py);
          ctx.strokeStyle = hiCol; ctx.lineWidth = 4.6; ctx.stroke(selPath);
        }
      }
      for (const c of conesShown) {
        if ((c.port && !c.corner) || (c.corner && !(ords && marked(ords[c.f]))) || (over && !(big && big.has(c.f)))) continue;
        if (big && big.has(c.f)) { bigCones.push(c); continue; }
        if (!projC(c.p)) continue;
        const px = _proj[0], py = _proj[1], u = unitOf(c);
        const rRes = markLocalRadius(_proj[2], kRef, (big ? 0.8 : 1) * u, { maxR: big ? 0.8 * MARK_MAX : MARK_MAX });
        if (!(rRes.alpha > 0)) continue;
        const rr = rRes.r, ord = ords ? ords[c.f] : 0;
        if (isRingOrder(ord) && rr >= MARK_BADGE_MIN) {
          ringBadges.push({ n: ord, x: px, y: py, r: rr, alpha: rRes.alpha });
          recordMarkStat(markStats, ord, px, py, rr, 0, c.corner);
          continue;
        }
        const bi = markFadeBucket(rRes.alpha);
        putMark(fadePaths[bi], c, rr, px, py);
        hasFade[bi] = true;
      }
      const baseAlpha = isFluid ? 0.85 : MARK_FADE;
      for (let bi = 0; bi < 3; bi++) {
        if (!hasFade[bi]) continue;
        const mult = MARK_FADE_MULTS[bi], pth = fadePaths[bi];
        if (isFluid) {
          ctx.lineWidth = mult < 0.4 ? 0.45 : mult < 0.8 ? 0.85 : 1.4;
          ctx.strokeStyle = dark ? 'rgba(12,18,17,0.72)' : 'rgba(255,255,255,0.78)';
          ctx.globalAlpha = mult;
          ctx.stroke(pth);
        }
        ctx.fillStyle = ink; ctx.globalAlpha = baseAlpha * mult; ctx.fill(pth);
      }
      ctx.globalAlpha = 1;
      for (const b of ringBadges) {
        if (b.alpha < 0.99) ctx.globalAlpha = b.alpha;
        markBadge(ctx, b.n, b.x, b.y, b.r, ink, ground);
      }
      ctx.globalAlpha = 1;
      for (const c of bigCones) {
        if (!projC(c.p)) continue;
        const px = _proj[0], py = _proj[1], u = unitOf(c);
        const rRes = markLocalRadius(_proj[2], kRef, 1.3 * u, { maxR: 8.5 });
        if (!(rRes.alpha > 0)) continue;
        const R2 = rRes.r, ord = ords ? ords[c.f] : 0;
        if (isRingOrder(ord) && R2 >= MARK_BADGE_MIN) {
          if (rRes.alpha < 0.99) ctx.globalAlpha = rRes.alpha;
          markBadge(ctx, ord, px, py, R2, o.colors[c.f], ground);
          ctx.globalAlpha = 1;
          continue;
        }
        const bp = new Path2D();
        putMark(bp, c, R2, px, py);
        if (rRes.alpha < 0.99) ctx.globalAlpha = rRes.alpha;
        if ((isFluid || usedGL) && selC.has(c.f)) { ctx.strokeStyle = hiCol; ctx.lineWidth = 4.6; ctx.stroke(bp); }
        ctx.fillStyle = o.colors[c.f]; ctx.fill(bp);
        ctx.lineWidth = Math.max(0.4, R2 * 0.22); ctx.strokeStyle = ink; ctx.stroke(bp);
        ctx.globalAlpha = 1;
      }
    } else {
      const hiCol = dark ? 'rgba(255,214,64,0.95)' : 'rgba(255,196,0,0.98)';
      if (selC.size) {
        const selPorts = new Path2D();
        const selCones = [];
        let hasSelPort = false;
        for (const c of conesShown) {
          if ((c.corner && !(ords && marked(ords[c.f]))) || !selC.has(c.f) || !projC(c.p)) continue;
          const px = _proj[0], py = _proj[1], k = _proj[2];
          if (c.port && !c.corner) {
            const rp = Math.max(2.2, Math.min(6.5, 0.075 * k));
            if (rp >= 1.2) { selPorts.moveTo(px + rp, py); selPorts.arc(px, py, rp, 0, TAU); hasSelPort = true; }
            continue;
          }
          const rRes = markLocalRadius(k, kRef, unitOf(c));
          if (rRes.rawR >= 0.7) selCones.push({ c, px, py, r: Math.max(1.6, rRes.r) });
        }
        if (hasSelPort) { ctx.strokeStyle = hiCol; ctx.lineWidth = 3.5; ctx.stroke(selPorts); }
        if (selCones.length) {
          const selPath = new Path2D();
          for (const s of selCones) putMark(selPath, s.c, s.r, s.px, s.py);
          ctx.strokeStyle = hiCol; ctx.lineWidth = 4.6; ctx.stroke(selPath);
          ctx.fillStyle = ink; ctx.globalAlpha = MARK_FADE; ctx.fill(selPath); ctx.globalAlpha = 1;
        }
      }
      if (isDomainGL && big && big.size) {
        for (const c of conesShown) {
          if ((c.port && !c.corner) || (c.corner && !(ords && marked(ords[c.f]))) || !big.has(c.f) || !projC(c.p)) continue;
          const px = _proj[0], py = _proj[1], u = unitOf(c);
          const rRes = markLocalRadius(_proj[2], kRef, 1.3 * u, { maxR: 8.5 });
          if (!(rRes.alpha > 0)) continue;
          const R2 = rRes.r, ord = ords ? ords[c.f] : 0;
          if (isRingOrder(ord) && R2 >= MARK_BADGE_MIN) {
            if (rRes.alpha < 0.99) ctx.globalAlpha = rRes.alpha;
            markBadge(ctx, ord, px, py, R2, o.colors[c.f], ground);
            ctx.globalAlpha = 1;
            continue;
          }
          const bp = new Path2D();
          putMark(bp, c, R2, px, py);
          if (rRes.alpha < 0.99) ctx.globalAlpha = rRes.alpha;
          if (selC.has(c.f)) { ctx.strokeStyle = hiCol; ctx.lineWidth = 4.6; ctx.stroke(bp); }
          ctx.fillStyle = o.colors[c.f]; ctx.fill(bp);
          ctx.lineWidth = Math.max(0.4, R2 * 0.22); ctx.strokeStyle = ink; ctx.stroke(bp);
          ctx.globalAlpha = 1;
        }
      }
      if (hasRingOrder) {
        for (const c of conesShown) {
          if (c.port && !c.corner) continue;
          const ord = ords ? ords[c.f] : 0;
          if (!isRingOrder(ord) || !projC(c.p)) continue;
          const rRes = markLocalRadius(_proj[2], kRef, unitOf(c));
          if (rRes.alpha > 0 && rRes.r >= MARK_BADGE_MIN) {
            if (rRes.alpha < 0.99) ctx.globalAlpha = rRes.alpha;
            markBadge(ctx, ord, _proj[0], _proj[1], rRes.r, ink, ground);
            ctx.globalAlpha = 1;
          }
        }
      }
    }
  }

  // ---- the cuffs of the open funnels: where the pattern ends, a line in the funnel's colour (lit when it is chosen)
  function paintFunnelCuffs(ctx, p, funnelArt) {
    const { o, G, W, H, cx, cy, Rpx, isUhp, isBand, isKlein, isRadial, dark, isFluid, isDomainGL, selC, funnels, marksOff, over } = p;
    const usedGL = p.usedGL && !isRadial;                     // (as in paintFunnels)
    if (usedGL) {
      if (isDomainGL && selC.size) {
        for (const [f, g] of funnelArt) {
          if (!selC.has(f) || !g.cuff) continue;
          ctx.lineWidth = 6; ctx.strokeStyle = dark ? 'rgba(255,214,64,0.9)' : 'rgba(255,196,0,0.95)'; ctx.stroke(g.cuff);
          ctx.lineWidth = 1.6; ctx.strokeStyle = o.colors[f]; ctx.stroke(g.cuff);
        }
      }
      return;
    }
    for (const [f, g] of funnelArt) {
      if (isFluid && marksOff && !selC.has(f)) continue;
      if (selC.has(f)) { ctx.lineWidth = 6; ctx.strokeStyle = dark ? 'rgba(255,214,64,0.9)' : 'rgba(255,196,0,0.95)'; ctx.stroke(g.cuff); }
      if (isFluid) ctx.globalAlpha = 0.65;
      ctx.lineWidth = isFluid ? 1.25 : 1.6; ctx.strokeStyle = o.colors[f]; ctx.stroke(g.cuff);
      if (isFluid) ctx.globalAlpha = 1;
    }
    if (!marksOff && !over && funnels && funnels.length) {
      const headByF = new Map();
      const arrowOpts = { size: 6.2, sizeAt: (ax, ay) => markArrowSize(o.kind, G, ax, ay, 6.2, p.scaleE), spacing: 85, minLen: 20, edgeMargin: 16 };
      const baseHyp = hypBasePx(G);
      const hypAnchors = getHypLineAnchors(p.sc, o.model);
      for (const l of funnels) {
        funnelView(G, l.n, Rpx, funnelSeen);
        if (funnelSeen[0]) continue;
        let hp = headByF.get(l.f);
        if (!hp) { hp = new Path2D(); headByF.set(l.f, hp); }
        const anc = hypAnchors && hypAnchors.get(l);
        if (anc) {
          const aSpec = hypArrowSpec(baseHyp, anc.stepL, 85);
          const { s0 } = hypLinePhase(l.n, anc.q, aSpec.periodH);
          traceHypLineArrows(hp, G, p, l.n, l.orient || 1, aSpec, s0, arrowOpts);
        } else {
          const runs = hypLineScreenRuns(G, W, H, cx, cy, Rpx, isUhp, isKlein, l.n, l.orient || 1);
          for (let i = 0; i < runs.length; i++) traceArrowHeadsOnPolyline(hp, runs[i], arrowOpts);
        }
      }
      if (headByF.size) {
        p.generatorStroke = true;
        ctx.globalAlpha = isFluid ? 0.85 : 0.92;
        for (const [f, hp] of headByF) { ctx.fillStyle = o.colors[f]; ctx.fill(hp); }
        ctx.globalAlpha = 1;
      }
    }
  }

  const traceHypLine = (target, n, { G, W, cx, cy, Rpx, isUhp, isBand, isKlein, isRadial }) => {
    if (G && G.deep) return;
    if (isUhp) traceUhpGeodesic(target, G, W, n, true);
    else if (isBand) { if (bandLineScale(G, n)) layPts(target, bandCurve(G, n)); }
    else if (isRadial) { if (radialLineSeen(G, n)) layPts(target, radialCurve(G, n)); }
    else if (isKlein) {
      const h = Math.hypot(n[0], n[1]), phi = Math.atan2(n[1], n[0]), al = Math.acos(Math.max(-1, Math.min(1, n[2] / h)));
      target.moveTo(cx + Rpx * Math.cos(phi + al), cy - Rpx * Math.sin(phi + al));
      target.lineTo(cx + Rpx * Math.cos(phi - al), cy - Rpx * Math.sin(phi - al));
    } else traceDiscLine(target, n, cx, cy, Rpx);
  };

  // ---- mirrors, crosscap cores, orthogeodesic arcs, elementary waist rungs, Euclidean mirrors/glides, and crown segs
  function paintLinesAndRungs(ctx, p) {
    const { o, G, W, H, cx, cy, Rpx, scaleE, isUhp, isBand, isKlein, isRadial, isDisc, chartScale, dark, isFluid, over, fastLod, sc, selK, linesShown, segsShown, glidesShown, showRungs, glDrewLines, glDrewSegs } = p;
    p.generatorLine = null;
    const sample = isFluid && o.onGeneratorDraw && !over;
    let mirror, translation;
    function line(kind, ax, ay, bx, by) {
      const color = kind === 'mirror'
        ? (mirror ??= parseCssColor(o.mirrorInk, mirrorInk4(dark, o.kind === 'H')))
        : (translation ??= transInk4(dark, true));
      p.generatorLine = generatorLineSample(kind, color, dark, false, W, H, ax, ay, bx, by);
    }
    if (glDrewLines && p.isDomainGL && o.kind === 'H' && !over && selK.size && linesShown && linesShown.length) {
      const mInk = o.mirrorInk || mirrorInk(dark, isFluid);
      const hiStroke = dark ? 'rgba(255,214,64,0.9)' : 'rgba(255,196,0,0.95)';
      const sp = new Path2D();
      let hasSelL = false;
      for (const l of linesShown) {
        if ((l.mirror || l.cross || l.trans) && selK.has(l.c)) { traceHypLine(sp, l.n, p); hasSelL = true; }
      }
      if (hasSelL) {
        ctx.lineWidth = 6; ctx.strokeStyle = hiStroke; ctx.stroke(sp);
        ctx.lineWidth = 1.3; ctx.strokeStyle = mInk; ctx.stroke(sp);
      }
    }
    if (!glDrewLines && o.kind === 'H' && !over && !(G && G.deep)) {
      const mirrorPath = new Path2D(), crossPath = new Path2D(), crossSolid = new Path2D(), crossHeads = new Path2D();
      const transPath = new Path2D(), transHeads = new Path2D(), arcPath = new Path2D(), arcSolid = new Path2D();
      const selMirrors = [];
      let hasMirrors = false, hasCross = false, hasCrossSolid = false, hasTrans = false, hasArcs = false, hasArcSolid = false;
      const arrowOpts = { size: 6.2, sizeAt: (ax, ay) => markArrowSize(o.kind, G, ax, ay, 6.2, scaleE), spacing: 85, minLen: 20, edgeMargin: 16 };
      const baseHyp = hypBasePx(G);
      const hypAnchors = getHypLineAnchors(p.sc, o.model);
      for (const l of linesShown || []) {
        if (l.mirror) {
          const target = selK.has(l.c) ? new Path2D() : mirrorPath;
          traceHypLine(target, l.n, p);
          if (target === mirrorPath) hasMirrors = true; else selMirrors.push(target);
          if (sample && !p.generatorLine && target === mirrorPath) {
            const run = hypLineScreenRuns(G, W, H, cx, cy, Rpx, isUhp, isKlein, l.n)[0];
            if (run?.length) line('mirror', ...run[0], ...run[run.length - 1]);
          }
        } else if (l.cross) {
          if (selK.has(l.c)) {
            const sp = new Path2D();
            traceHypLine(sp, l.n, p);
            selMirrors.push(sp);
          } else {
            const anc = hypAnchors && hypAnchors.get(l);
            const spec = hypDashSpec(baseHyp, anc ? anc.stepL : 0, false);
            const s0 = anc ? hypLinePhase(l.n, anc.q, spec.periodH).s0 : 0;
            if (traceHypDashedLine(crossPath, crossSolid, G, p, l.n, spec, s0)) {
              hasCross = true;
              hasCrossSolid = true;
            }
          }
          const anc = hypAnchors && hypAnchors.get(l);
          if (anc) {
            const aSpec = hypArrowSpec(baseHyp, anc.stepL, 85);
            const { s0 } = hypLinePhase(l.n, anc.q, aSpec.periodH);
            if (traceHypLineArrows(crossHeads, G, p, l.n, l.orient || 1, aSpec, s0, arrowOpts)) hasCross = true;
          } else {
            const runs = hypLineScreenRuns(G, W, H, cx, cy, Rpx, isUhp, isKlein, l.n, l.orient || 1);
            for (let i = 0; i < runs.length; i++) if (traceArrowHeadsOnPolyline(crossHeads, runs[i], arrowOpts)) hasCross = true;
          }
        } else if (l.trans) {
          const target = selK.has(l.c) ? new Path2D() : transPath;
          traceHypLine(target, l.n, p);
          if (target === transPath) hasTrans = true; else selMirrors.push(target);
          if (sample && !p.generatorLine && target === transPath) {
            const run = hypLineScreenRuns(G, W, H, cx, cy, Rpx, isUhp, isKlein, l.n, l.orient || 1)[0];
            if (run?.length) line('translation', ...run[0], ...run[run.length - 1]);
          }
          const anc = hypAnchors && hypAnchors.get(l);
          if (anc) {
            const aSpec = hypArrowSpec(baseHyp, anc.stepL, 85);
            const { s0 } = hypLinePhase(l.n, anc.q, aSpec.periodH);
            if (traceHypLineArrows(transHeads, G, p, l.n, l.orient || 1, aSpec, s0, arrowOpts)) hasTrans = true;
          } else {
            const runs = hypLineScreenRuns(G, W, H, cx, cy, Rpx, isUhp, isKlein, l.n, l.orient || 1);
            for (let i = 0; i < runs.length; i++) if (traceArrowHeadsOnPolyline(transHeads, runs[i], arrowOpts)) hasTrans = true;
          }
        } else if (l.arc) {
          const anc = hypAnchors && hypAnchors.get(l);
          const spec = hypDashSpec(baseHyp, anc ? anc.stepL : 0, true);
          const s0 = anc ? hypLinePhase(l.n, anc.q, spec.periodH).s0 : 0;
          if (traceHypDashedLine(arcPath, arcSolid, G, p, l.n, spec, s0)) {
            hasArcs = true;
            hasArcSolid = true;
          }
        }
      }
      const mInk = o.mirrorInk || mirrorInk(dark, isFluid);
      const tInk = transInk(dark, isFluid);
      const cInk = dark ? 'rgba(235,196,136,0.78)' : 'rgba(130,78,38,0.70)';
      const mW = isFluid ? 1.1 : 1.3;
      if (hasMirrors || hasCross || hasTrans || hasArcs || selMirrors.length) p.generatorStroke = true;
      if (hasMirrors) { ctx.lineWidth = mW; ctx.strokeStyle = mInk; ctx.stroke(mirrorPath); }
      if (hasTrans) {
        ctx.lineWidth = mW; ctx.strokeStyle = tInk; ctx.stroke(transPath);
        ctx.fillStyle = tInk; ctx.fill(transHeads);
      }
      if (hasCross) {
        ctx.lineCap = 'butt';
        ctx.lineWidth = mW; ctx.strokeStyle = cInk; ctx.stroke(crossPath);
        if (hasCrossSolid) { ctx.globalAlpha = 7 / 12; ctx.stroke(crossSolid); ctx.globalAlpha = 1; }
        ctx.lineCap = 'round';
        ctx.fillStyle = cInk; ctx.fill(crossHeads);
      }
      if (hasArcs) {
        ctx.lineCap = 'butt';
        ctx.lineWidth = 1.05;
        ctx.strokeStyle = dark ? 'rgba(190,206,214,0.48)' : 'rgba(60,76,92,0.42)';
        ctx.stroke(arcPath);
        if (hasArcSolid) { ctx.globalAlpha = 3 / 8; ctx.stroke(arcSolid); ctx.globalAlpha = 1; }
        ctx.lineCap = 'round';
      }
      for (const sp of selMirrors) {
        ctx.lineWidth = 6; ctx.strokeStyle = dark ? 'rgba(255,214,64,0.9)' : 'rgba(255,196,0,0.95)'; ctx.stroke(sp);
        ctx.lineWidth = mW; ctx.strokeStyle = mInk; ctx.stroke(sp);
      }
    }
    // Periodic waist rungs on elementary hyperbolic tubes (ff / f* / fx, chain with marks on)
    if (showRungs) {
      const rp = new Path2D();
      for (const rg of sc.rungs) {
        projectInto(G, rg.a, _proj); rp.moveTo(_proj[0], _proj[1]);
        projectInto(G, rg.b, _proj); rp.lineTo(_proj[0], _proj[1]);
      }
      ctx.lineWidth = 1.1; ctx.strokeStyle = dark ? 'rgba(210,222,232,0.52)' : 'rgba(60,74,90,0.48)';
      ctx.stroke(rp);
    }
    // ---- Euclidean mirror lines, vertical frieze mirror segments, translation axes, and dashed glide axes
    if (!glDrewLines && o.kind === 'E' && !over) {
      const mInkE = o.mirrorInk || mirrorInk(dark);
      const tInkE = transInk(dark, isFluid);
      const cInkE = dark ? 'rgba(235,196,136,0.72)' : 'rgba(130,78,38,0.62)';
      const big = Math.hypot(W, H) / scaleE + 2;
      const mirP = new Path2D(), crossP = new Path2D(), crossSolidE = new Path2D(), crossHeads = new Path2D();
      const transP = new Path2D(), transHeads = new Path2D();
      const arrowOptsE = { size: 6.2, sizeAt: (ax, ay) => markArrowSize(o.kind, G, ax, ay, 6.2, scaleE), spacing: 85, minLen: 20, edgeMargin: 16 };
      const specE = euclidDashSpec(scaleE / Math.max(1e-6, p.zoom || 1), false);
      const aSpecE = euclidArrowSpec(scaleE / Math.max(1e-6, p.zoom || 1), 85);
      const eView = o.model?.st?.view || null;
      const eArrowG = { cx, cy, scaleE };
      const stampEArrows = (headPath, l, seg) => {
        const list = euclidLineArrowPlacements(eArrowG, eView, l, seg, aSpecE, arrowOptsE);
        for (let i = 0; i < list.length; i++) arrowHeadPath(headPath, list[i].x, list[i].y, list[i].ux, list[i].uy, list[i].size);
      };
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
      for (const l of linesShown || []) {
        if (!l.p || !l.t) continue;
        const ax = cx + scaleE * (l.p[0] - l.t[0] * big), ay = cy - scaleE * (l.p[1] - l.t[1] * big);
        const bx = cx + scaleE * (l.p[0] + l.t[0] * big), by = cy - scaleE * (l.p[1] + l.t[1] * big);
        if (sample && !p.generatorLine && (l.mirror || l.trans)) line(l.mirror ? 'mirror' : 'translation', ax, ay, bx, by);
        if (l.mirror) { mirP.moveTo(ax, ay); mirP.lineTo(bx, by); hasMir = true; }
        else if (l.cross) {
          const seg = clipSegmentRect(ax, ay, bx, by, -12, -12, W + 12, H + 12);
          if (seg) {
            traceEuclidDashes(l, seg);
            stampEArrows(crossHeads, l, seg);
          }
        } else if (l.trans) {
          transP.moveTo(ax, ay); transP.lineTo(bx, by); hasTr = true;
          const seg = clipSegmentRect(ax, ay, bx, by, -12, -12, W + 12, H + 12);
          if (seg) stampEArrows(transHeads, l, seg);
        }
        // (an open edge of a frieze's band is no line of the group and is not drawn: his note of Mon 7 Dec 2026, 17:02, of 22∞ on its strip: "I don't understand what this dashed line means. Does it need to be there? It's not a generator".
        //  Until then it was dashed. The tint beyond the band, above, is what shows where the band ends.)
      }
      for (const seg of segsShown || []) {
        if (Array.isArray(seg) && seg.length >= 2) {
          mirP.moveTo(cx + scaleE * seg[0][0], cy - scaleE * seg[0][1]);
          mirP.lineTo(cx + scaleE * seg[1][0], cy - scaleE * seg[1][1]);
          hasMir = true;
        }
      }
      if (hasMir) { ctx.lineWidth = 1.3; ctx.strokeStyle = mInkE; ctx.stroke(mirP); p.generatorStroke = true; }
      if (hasTr) {
        p.generatorStroke = true;
        ctx.lineWidth = isFluid ? 1.15 : 1.3; ctx.strokeStyle = tInkE; ctx.stroke(transP);
        ctx.fillStyle = tInkE; ctx.fill(transHeads);
      }
      if (hasCr || (glidesShown && glidesShown.length)) {
        for (const g of glidesShown || []) {
          if (!g.p || !g.t) continue;
          const ax = cx + scaleE * (g.p[0] - g.t[0] * big), ay = cy - scaleE * (g.p[1] - g.t[1] * big);
          const bx = cx + scaleE * (g.p[0] + g.t[0] * big), by = cy - scaleE * (g.p[1] + g.t[1] * big);
          const seg = clipSegmentRect(ax, ay, bx, by, -12, -12, W + 12, H + 12);
          if (seg) {
            traceEuclidDashes(g, seg);
            stampEArrows(crossHeads, g, seg);
          }
        }
        if (hasCr) {
          p.generatorStroke = true;
          ctx.lineCap = 'butt';
          ctx.lineWidth = 1.25; ctx.strokeStyle = cInkE; ctx.stroke(crossP);
          if (hasCrSolid) { ctx.globalAlpha = 7 / 12; ctx.stroke(crossSolidE); ctx.globalAlpha = 1; }
          ctx.lineCap = 'round';
          ctx.fillStyle = cInkE; ctx.fill(crossHeads);
        }
      }
    }
    // (the mirror of a crown: stretches of line from corner to corner)
    if (!glDrewSegs && o.kind === 'H' && !over && !(G && G.deep) && segsShown && segsShown.length) {
      const FADE_LO = 1, FADE_HI = 3.2, SMALL = 4, segInk = o.mirrorInk || mirrorInk(dark, isFluid), stops = fadeStops(segInk, FADE_HI / FADE_LO);
      const plain = new Path2D(), fans = new Map(), tipPathCache = new Map();
      const fanOf = (T) => {
        let cached = tipPathCache.get(T);
        if (cached !== undefined) return cached;
        const pt = projectIdeal(G, T);
        if (pt.atInf) { tipPathCache.set(T, plain); return plain; }
        const r1 = isDisc ? Math.sqrt((4 * Rpx * FADE_HI) / T[2]) : Math.sqrt(4 * pt.rad * FADE_HI);
        if (!stops || !(r1 > SMALL)) { tipPathCache.set(T, plain); return plain; }
        const key = isUhp ? Math.round(pt.u * 1e6) : Math.round(Math.atan2(T[1], T[0]) * 1e6);
        let f = fans.get(key);
        if (!f) fans.set(key, (f = { path: new Path2D(), x: pt.x, y: pt.y, r1, least: r1 >= 2 * SMALL ? 0 : Math.round(FADE_LEVELS * (2 - r1 / SMALL)) }));
        tipPathCache.set(T, f.path);
        return f.path;
      };
      for (const [a, b, spread, tips] of segsShown) {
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
        if (!isUhp && ((ax < -24 && bx < -24) || (ax > W + 24 && bx > W + 24) || (ay < -24 && by < -24) || (ay > H + 24 && by > H + 24))) continue;
        const hasAtInf = isUhp && tips && tips.some((T) => projectIdeal(G, T).atInf);
        // (a line has nowhere more than four times its spread to itself: one with too little is not drawn at all)
        if (!hasAtInf && spread !== undefined && 4 * chartScale * spread <= FADE_LO) continue;
        if (isUhp && !hasAtInf && ((ax < -24 && bx < -24) || (ax > W + 24 && bx > W + 24) || (ay < -24 && by < -24) || (ay > H + 24 && by > H + 24))) continue;
        p.generatorStroke = true;
        const px = Math.hypot(bx - ax, by - ay);
        if (px < 0.35) continue;
        if (sample && !p.generatorLine && px >= 24) line('mirror', ax, ay, bx, by);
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
      if (fans.size) ctx.lineCap = 'butt';
      ctx.lineWidth = isFluid ? 1.1 : 1.3; ctx.strokeStyle = segInk; ctx.stroke(plain);
      for (const f of fans.values()) {
        const g = ctx.createRadialGradient(f.x, f.y, f.r1 * Math.sqrt(FADE_LO / FADE_HI), f.x, f.y, f.r1);
        for (const st of f.least ? fadeStops(segInk, FADE_HI / FADE_LO, f.least) : stops) g.addColorStop(st[0], st[1]);
        ctx.strokeStyle = g; ctx.stroke(f.path);
      }
      ctx.lineCap = 'round';
    }
  }

  // ---- what Cut would do: the arc between the two chosen, and the cut round them
  function paintPreview(ctx, p) {
    const { o, G, W, H, cx, cy, Rpx, scaleE, isUhp, isKlein, dark, ink } = p;
    if (!o.preview || !o.preview.a) return;
    const pv = o.preview;
    ctx.setLineDash([5, 4]); ctx.lineWidth = 1.8; ctx.strokeStyle = pv.ok ? ink : (dark ? '#f08a4b' : '#c2500a');
    ctx.beginPath();
    if (o.kind === 'H' && !isKlein) {
      // the geodesic from a to b
      const a = pv.a, b = pv.b, c = -(a[0] * b[0] + a[1] * b[1] - a[2] * b[2]), d = Math.acosh(Math.max(1, c)), sh = Math.sinh(d) || 1;
      // (an arc to a cusp runs on to the rim: a long way, with most of its bend near the middle of the picture)
      const N = Math.max(24, Math.min(240, Math.ceil(d * 8)));
      for (let i = 0; i <= N; i++) { const t = (i / N) * d, ka = d > 30 ? (t < d / 2 ? Math.exp(-t) : 0) : Math.sinh(d - t) / sh, kb = d > 30 ? (t > d / 2 ? Math.exp(t - d) : 0) : Math.sinh(t) / sh; _projV[0] = a[0] * ka + b[0] * kb; _projV[1] = a[1] * ka + b[1] * kb; _projV[2] = a[2] * ka + b[2] * kb; projectInto(G, _projV, _proj); if (i) ctx.lineTo(_proj[0], _proj[1]); else ctx.moveTo(_proj[0], _proj[1]); }
    } else { projectInto(G, pv.a, _proj); ctx.moveTo(_proj[0], _proj[1]); projectInto(G, pv.b, _proj); ctx.lineTo(_proj[0], _proj[1]); }
    ctx.stroke();
    const line = o.kind === 'H' ? (pv.line ? { n: pv.line } : null) : (pv.p ? { p: pv.p, t: pv.t } : null);
    if (line) {
      // the cut itself: in the colour of the button that makes it (his ask, Mon 30 Nov 2026: "use different colors
      // for the dashed line connecting the two points I selected and the cut that separates them. Use the same color
      // for the dashed line of the cut and the button which says Cut"); the arc between the two stays in ink
      ctx.setLineDash([7, 5]); ctx.lineWidth = 2.6;
      if (pv.ok && o.cutInk) ctx.strokeStyle = o.cutInk;
      ctx.beginPath();
      if (o.kind === 'H') traceHypLine(ctx, line.n, p);
      else { const big = Math.hypot(W, H) / scaleE; ctx.moveTo(cx + scaleE * (line.p[0] - line.t[0] * big), cy - scaleE * (line.p[1] - line.t[1] * big)); ctx.lineTo(cx + scaleE * (line.p[0] + line.t[0] * big), cy - scaleE * (line.p[1] + line.t[1] * big)); }
      if (pv.ok && o.cutInk) { const ink2 = ctx.strokeStyle; ctx.save(); ctx.setLineDash([]); ctx.lineWidth = 5; ctx.strokeStyle = dark ? 'rgba(12,18,17,0.5)' : 'rgba(255,255,255,0.62)'; ctx.stroke(); ctx.restore(); ctx.strokeStyle = ink2; }
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  // ---- names, where there is room for them. A name stands on ONE copy of its feature and rides with it while the
  // pattern moves; when the pattern rests the names are picked anew, as a fresh page shows them (see `tags` in
  // disc.js): a name whose copy is still the one stays as it is, another comes up where it belongs, the old one goes.
  function paintNames(ctx, p, funnelArt, ideal) {
    const { o, G, W, H, cx, cy, Rpx, scaleE, baseS, baseR, isUhp, isBand, isKlein, isRadial, isDisc, dark, ink, over, fastLod, sc, n, byF, selC, tags } = p;
    if (!o.names) return;
    const textWidth = (t) => { let w = textWidths.get(t); if (w === undefined) { w = ctx.measureText(t).width; textWidths.set(t, w); } return w; };
    const ords = o.orders || null;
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
        const nearest = new Array(n).fill(null);
        const sooner = (a, b) => (Math.abs(a[1] - b[1]) > 1e-6 * (1 + a[2]) ? a[1] > b[1] : a[0] < b[0]);
        for (const c of sc.cones) { if (c.cusp) continue; const d = hyp ? c.p[2] : Math.hypot(c.p[0], c.p[1]), was = nearest[c.f]; if (!was || d < was.d - 1e-7 * (1 + d) || (Math.abs(d - was.d) <= 1e-7 * (1 + d) && sooner(c.p, was.c.p))) nearest[c.f] = { c, d }; }
        const best = new Map();
        if (isUhp || isBand) {
          const uhpScore = (c) => {
            const pt = projectIdeal(G, c.X);
            if (pt.atInf) return (pt.y >= 16 && pt.y <= G.y0 - 8 ? 1e9 : 1e6) - Math.abs(pt.y - (G.y0 - G.S));
            return (pt.x >= -pt.rad && pt.x <= W + pt.rad ? 0 : -1e5) + pt.rad;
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
    const plate = dark ? 'rgba(23,34,32,0.86)' : 'rgba(255,255,255,0.88)';
    const put = (t, x, y, room) => {
      t.x = x; t.y = y; t.seen = t.a * room;
      if (!(t.seen > 0.004)) return;
      ctx.globalAlpha = t.seen;
      drawNamePill(ctx, o.names[t.f], x, y, plate, selC.has(t.f) ? ink : o.colors[t.f], textWidths);
      ctx.globalAlpha = 1;
    };
    const ramp = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u);
    const k0 = !hyp ? 1 : isUhp || isBand ? 0.14 * baseS : 0.07 * baseR;
    for (const t of tags.list) {
      if (!freezeTags) {
        if (t.a < t.goal) t.a = Math.min(t.goal, t.a + dt / TAG_IN); else if (t.a > t.goal) t.a = Math.max(t.goal, t.a - dt / TAG_OUT);
      }
      const c = t.c;
      t.seen = 0;
      if (!o.names[t.f]) continue;
      if (t.kind === 'p') {
        const vp = freezeTags ? t.v : (c ? (t.v = [c.p[0], c.p[1], c.p[2]]) : t.v);
        if (!vp) continue;
        projectPt2D(G, vp, hyp, isDisc, cx, cy, Rpx, scaleE, _proj);
        const px = _proj[0], py = _proj[1], k = _proj[2];
        if ((isUhp || isBand) && (px < (isBand && G.upright ? G.xLeft + 8 : -20) || px > (isBand && G.upright ? G.xRight - 8 : W + 20) || py < (isBand && !G.upright ? G.yTop + 8 : 8) || py > (isBand && G.upright ? H - 8 : G.y0 - 4))) continue;
        const ringOff = ords && isRingOrder(ords[t.f]) ? 22 : (over ? 19 : 13);
        put(t, px, py - ringOff, ramp((k - k0) / (0.3 * k0)));
      } else if (t.kind === 'x') {
        const vx = freezeTags ? t.v : (c ? (t.v = [c.X[0], c.X[1], c.X[2]]) : t.v);
        if (!vx) continue;
        if (isUhp || isBand) {
          const pt = projectIdeal(G, vx);
          if (pt.atInf) {
            const ly = Math.max(24, Math.min(G.y0 - 22, pt.y - 24));
            put(t, G.cx, ly, pt.y >= 12 && pt.y <= G.y0 - 8 ? 1 : 0);
          } else if (isBand && G.upright) {
            if (pt.y >= -pt.rad && pt.y <= H + pt.rad) {
              put(t, pt.up > 0 ? G.xLeft + pt.rad : G.xRight - pt.rad, pt.y, ramp((pt.rad - 15) / 5));
            }
          } else if (pt.x >= -pt.rad && pt.x <= W + pt.rad) {
            put(t, pt.x, isBand && pt.up > 0 ? G.yTop + pt.rad : G.y0 - pt.rad, ramp((pt.rad - 15) / 5));
          }
        } else if (isRadial) {
          // (a radial view: in the middle of what the cusp's horodisc takes of the radius, as in the disc)
          const pt = projectIdeal(G, vx), rc = 1 - pt.rad / Rpx, dl = Math.hypot(vx[0], vx[1]) || 1;
          put(t, cx + (Rpx * rc * vx[0]) / dl, cy - (Rpx * rc * vx[1]) / dl, ramp((pt.rad - 15) / 5));
        } else if (isKlein) {
          const z = vx[2], r0 = (z * z - 1) / (z * z + 1), rad = (Rpx * (1 - r0)) / 2, dl = Math.hypot(vx[0], vx[1]) || 1, rc = (1 + r0) / 2;
          put(t, cx + (Rpx * rc * vx[0]) / dl, cy - (Rpx * rc * vx[1]) / dl, ramp((rad - 15) / 5));
        } else {
          const z = vx[2], r0 = (z - 1) / (z + 1), rad = (Rpx * (1 - r0)) / 2, dl = Math.hypot(vx[0], vx[1]) || 1, rc = (1 + r0) / 2;
          put(t, cx + (Rpx * rc * vx[0]) / dl, cy - (Rpx * rc * vx[1]) / dl, ramp((rad - 15) / 5));
        }
      } else if (c) {
        // an open funnel's name: in its largest copy, a little beyond the cuff, where the middle's foot on it is
        t.v = [c.n[0], c.n[1], c.n[2]];
        if (c.n[2] < 0 && !c.openInf && c.rho < 60) continue;
        const d = FUNNEL_NAME_AT;
        _projV[0] = c.p0[0] * Math.cosh(d) - c.n[0] * Math.sinh(d);
        _projV[1] = c.p0[1] * Math.cosh(d) - c.n[1] * Math.sinh(d);
        _projV[2] = c.p0[2] * Math.cosh(d) - c.n[2] * Math.sinh(d);
        projectInto(G, _projV, _proj);
        const fx = _proj[0], fy = _proj[1];
        if ((isUhp || isBand) && (fx < (isBand && G.upright ? G.xLeft + 10 : 10) || fx > (isBand && G.upright ? G.xRight - 10 : W - 10) || fy < (isBand && !G.upright ? G.yTop + 10 : 14) || fy > (isBand && G.upright ? H - 10 : G.y0 - 10))) continue;
        put(t, fx, fy, 1);
      }
    }
    if (!freezeTags) tags.list = tags.list.filter((t) => t.a > 0 || t.goal > 0);
  }

  function paintRimAndCusps(ctx, p, ideal) {
    const { o, G, W, H, cx, cy, Rpx, isUhp, isBand, dark, ink, over, marksOff, selC, glDrewIdeal } = p;
    ctx.restore();
    if (o.kind === 'H' && !over && !(G && G.deep)) strokeRim(ctx, cx, cy, Rpx, 1.2, dark, isUhp, G.y0, W, isBand, G.yTop, !!(G && G.upright), G.xLeft, G.xRight, H);
    // (and the cusps themselves: a dot on the rim for each whose horocycle is a few pixels across, in its colour when chosen)
    if ((!glDrewIdeal || (p.isDomainGL && selC.size > 0)) && ideal.length) {
      const selOnly = glDrewIdeal && p.isDomainGL;
      let hasCuspHi = false, hasCuspInk = false, hasCuspArrows = false;
      const cuspHi = new Path2D(), cuspInk = new Path2D(), cuspArcs = new Path2D(), cuspHeads = new Path2D();
      for (const c of ideal) {
        const on = selC.has(c.f);
        if (selOnly && !on) continue;
        const pt = projectIdeal(G, c.X);
        if (pt.atInf || pt.rad < 2.5) continue;
        if (isBand && G.upright ? (pt.y < -10 || pt.y > H + 10) : ((isUhp || isBand) && (pt.x < -10 || pt.x > W + 10))) continue;
        const x = pt.x, y = pt.y, r = Math.max(1.3, Math.min(3.6, 0.2 * pt.rad));
        if (marksOff && !on) continue;
        if (on) { cuspHi.moveTo(x + r + 2.6, y); cuspHi.arc(x, y, r + 2.6, 0, TAU); hasCuspHi = true; }
        cuspInk.moveTo(x + r, y); cuspInk.arc(x, y, r, 0, TAU); hasCuspInk = true;
        if (!marksOff && !over && pt.rad >= 5) {
          let ix = 0, iy = -1;
          if (isBand) {
            if (G.upright) { ix = pt.up; iy = 0; }
            else iy = pt.up;
          } else if (!isUhp) {
            const dx = cx - x, dy = cy - y, d = Math.hypot(dx, dy);
            if (d > 1e-3) { ix = dx / d; iy = dy / d; }
          }
          if (traceCuspArrow(cuspArcs, cuspHeads, x, y, ix, iy, pt.rad, { size: 5.2 })) hasCuspArrows = true;
        }
      }
      if (hasCuspHi) { ctx.fillStyle = dark ? 'rgba(255,214,64,0.95)' : 'rgba(255,196,0,0.98)'; ctx.fill(cuspHi); }
      if (hasCuspInk) {
        ctx.fillStyle = ink; ctx.fill(cuspInk);
        if (hasCuspArrows) {
          ctx.lineWidth = 1.15; ctx.strokeStyle = ink; ctx.globalAlpha = 0.82; ctx.stroke(cuspArcs);
          ctx.fillStyle = ink; ctx.fill(cuspHeads); ctx.globalAlpha = 1;
        }
        // Cusp dots are added after the shutter on the stationary rim.
        // Keep a mixed pass in the sharp count while any escape it.
        p.generatorStroke = true;
        p.marksExposed = false;
      }
    }
  }

  /**
   * Paint all hyperbolic/Euclidean pattern layers (inside clip) onto `ctx`.
   * Leaves `ctx` saved & clipped so either blur handover or `paintOverlay` closes it cleanly.
   */
  function paintPattern(ctx, p) {
    const { o, G, W, H, cx, cy, Rpx, isUhp, isBand, ground, isFluid, over, usedGL } = p;
    ctx.save();
    ctx.beginPath();
    if (o.kind === 'H') {
      if (G && G.deep) {
        if (G.deep.mode === 2) {
          ctx.rect(0, 0, W, H);
        } else {
          // Clip cleanly against the local horizon line/arc without passing huge Rpx to ctx.arc.
          const { nx, ny, h0Px, kap } = G.deep;
          const span = Math.hypot(W, H) + 8;
          const hcx = 0.5 * W + nx * h0Px, hcy = 0.5 * H + ny * h0Px;
          const tx0 = ny, ty0 = -nx; // tangent along rim
          const steps = 24;
          for (let i = 0; i <= steps; i++) {
            const s = -span + (2 * span * i) / steps;
            const eps = kap > 0 && G.deep.mode !== 4 && Math.abs(kap * s) < 0.99
              ? (kap * s * s) / (1 + Math.sqrt(1 - kap * kap * s * s))
              : 0;
            const px = hcx + tx0 * s - nx * eps;
            const py = hcy + ty0 * s - ny * eps;
            if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.lineTo(hcx + tx0 * span - nx * span * 2, hcy + ty0 * span - ny * span * 2);
          ctx.lineTo(hcx - tx0 * span - nx * span * 2, hcy - ty0 * span - ny * span * 2);
          ctx.closePath();
        }
      } else if (isUhp) ctx.rect(0, 0, W, G.y0);
      else if (isBand) { if (G.upright) ctx.rect(G.xLeft, 0, G.xRight - G.xLeft, H); else ctx.rect(0, G.yTop, W, G.y0 - G.yTop); }
      else ctx.arc(cx, cy, Rpx, 0, TAU);
    } else ctx.rect(0, 0, W, H);
    if (!over && !usedGL && !isFluid) { ctx.fillStyle = ground; ctx.fill(); }
    ctx.clip();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';

    const funnelArt = paintFunnels(ctx, p);
    paintFriezeTint(ctx, p);
    const outlineFirst = !!(o.collar && (o.collar.outlineOnly || (Array.isArray(o.collar) && o.collar.some((c) => c && c.outlineOnly))));
    if (outlineFirst) paintCollars(ctx, p);
    paintCommas(ctx, p);
    paintWeave(ctx, p);
    if (!outlineFirst) paintCollars(ctx, p);
    paintCones(ctx, p);
    paintFunnelCuffs(ctx, p, funnelArt);
    paintLinesAndRungs(ctx, p);
    return funnelArt;
  }

  /**
   * Paint unblurred UI overlay layers (cut preview, feature names/tags), restore clip,
   * and draw the outer rim and ideal cusp dots.
   */
  function paintOverlay(ctx, p, funnelArt) {
    const ideal = p.o.kind === 'H' && p.sc.ideal ? p.sc.ideal : [];
    paintPreview(ctx, p);
    paintNames(ctx, p, funnelArt, ideal);
    paintRimAndCusps(ctx, p, ideal);
    if (p.o.onGeneratorDraw && !p.usedGL && !p.over) {
      const marks = p.markStats;
      p.o.onGeneratorDraw(!!p.generatorStroke || marks.dots > 0 || Object.keys(marks.n).length > 0, p.marksExposed, p.generatorLine);
    }
  }

  return { paintPattern, paintOverlay };
}
