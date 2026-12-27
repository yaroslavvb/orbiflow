// lit-exposure.js — the shutter of what is lit over the pattern (tc-over.js), so that the yellow marks and lines go through
// the exposure that the pattern under them does. His note of Wed 23 Dec 2026, 17:29, of a generator of 3333 lit under Play:
// "the motion blur is not quite correct. I can see the ghosting in the rotating generator."
// And of what the pane itself lays over the pattern: the names, what is chosen, what Cut would do, the rim (pane-shutter.js).
//
// A picture shows the way it came since the picture before: behind itself and never ahead, along the way it really made,
// averaged as light, with a soft end at speed (exposure.js). The pattern's painters read that average in a shader. What is lit
// lies on a 2D canvas (a WebGL context more is one that a phone may not have), and is painted there as its smear (smear.js).
// This file says how each thing came. What went less than a hair's breadth while the shutter was open is handed back, and is
// drawn as at rest.
//
// Where a thing stood is asked of the picture's own geometry: its point is taken back by the frame's motion (page-motion.js)
// and put through the chart, and what the chart itself did since the picture before is added in proportion. So a zoom, the
// slide of a sheet of the ball and the turn of Riemann's sphere, which move the chart and not the points, need no rule of
// their own.

import { apply3, rodrigues, lerp, clamp } from './gl-math.js';
import { project } from './chart.js';
import { projectEuclid, ringRadius } from './euclid-chart.js';
import { projectSphere, isSheetChart, sheetOf, sheetNear, sheetStep } from './sphere-chart.js';
import { GLOBE_ID, PROJDISC_ID, RIEMANN_ID, RING_ID } from './chart-ids.js';
import { roundRim } from './chart-kinds.js';
import { exposureSpan, parseCssColor } from './chain-gl-geom.js';
import { softEnd } from './exposure.js';
import { fillSmears, smearOf, smearOfDot, laySmearedWords, laySpecks, between, partOf, SLOW_PX, SMALL_PX } from './smear.js';
import { TAP_PITCH_PX } from './exposure-spacing.js';
import { genExp, eExp } from './vendor/motion/motion-60hz.js';
import { psuToSO21 } from './vendor/psu.js';

/** So many dashes are drawn one by one in a picture. */
const MOST_DASHES = 300;
/** A line that goes less far than this across itself while the shutter is open, px, is drawn as at rest. */
const STANDS_PX = 0.7;
/** At so many places of its way back, evenly spaced, it is looked up where a mark stood, and a place of a line; between two of
 *  them it went straight. */
const MARK_PLACES = 4, LINE_PLACES = 2;
/** A line is laid straight from one of its places to the next: no further than this beside itself, px, and further where there are MANY of them; and no longer than
 *  REACH_PX, for its way is not the same everywhere. */
const BEND_PX = 0.15, BEND_OF_MANY_PX = 0.35, MANY = 40, REACH_PX = 64;

/** How much a row of points bends at its k-th, in turns of a radian a px, towards its left where that is positive (0 where it has no two neighbours). */
function bendAt(row, k) {
  if (!row[k - 1] || !row[k + 1]) return 0;
  const [p, v, q] = [row[k - 1], row[k], row[k + 1]], ax = v[0] - p[0], ay = v[1] - p[1], bx = q[0] - v[0], by = q[1] - v[1];
  return (2 * Math.atan2(ax * by - ay * bx, ax * bx + ay * by)) / (Math.hypot(ax, ay) + Math.hypot(bx, by) || 1);
}
/** How far the point p is beside the straight way from a to b, px. */
const beside = (p, a, b) => { const ux = b[0] - a[0], uy = b[1] - a[1], l = Math.hypot(ux, uy); return l > 1e-9 ? Math.abs((p[0] - a[0]) * uy - (p[1] - a[1]) * ux) / l : Math.hypot(p[0] - a[0], p[1] - a[1]); };

/** The motion of the picture's points over `n` steps, taken back: a matrix for points of the model as the pane has them (disc.js,
 *  toPoint), or null: they stood. */
export function stepsBack(kind, motion, G, n) {
  const T = n * motion.step, w = motion.omega, X = motion.X;
  if (kind === 'S') return w ? rodrigues(-w.wx * T, -w.wy * T, -w.wz * T) : null;
  if (!X) return null;
  if (kind === 'H') return psuToSO21(genExp(X, -T));
  // (on a frieze's ring the motion is told as the ring's own turn: a slide of the strip)
  if (G.chartId === RING_ID) return [1, 0, 2 * X.k * G.ringKappa * T, 0, 1, 0, 0, 0, 1];
  const [c, s, x, y] = eExp(X, -T);
  return [c, -s, x, s, c, y, 0, 0, 1];
}

/** Where the chart of the geometry G shows the picture's point p: [x, y], or null where it does not. */
function placeOn(kind, G, p) {
  if (kind === 'S' && p[2] < 0 && (G.chartId === GLOBE_ID || G.chartId === PROJDISC_ID)) return null;
  const s = kind === 'H' ? project(G, p) : kind === 'S' ? projectSphere(G, p) : projectEuclid(G, p);
  return !Number.isFinite(s[0] + s[1]) || (kind === 'E' && G.chartId === RIEMANN_ID && !(s[2] > 0)) ? null : s;
}

/**
 * The shutter of one picture, or null where none is open or nothing went anywhere.
 *   kind, G, was    the surface's; its chart's geometry now, and as it was in the picture before (disc.js, hypGeom and its kin)
 *   motion          the frame's (page-motion.js): how the points went, and how long the shutter is open
 *   pointAt(x, y)   the picture's point under a place of the canvas, or null
 *   before          how far the picture went in the step before, px (0: it stood)
 *   ground          how light the picture under it is, a stored value from 0 to 1
 *   dpr             the canvas's pixels to one of CSS
 * A vertex is a place on the canvas with the picture's point there, [x, y, p]; on a sheet of the ball with which way up the
 * copy of the ball there lies as well (1, -1). Without them they are looked up. What goes with no point of the picture, as the rim does, says itself how it came: `back`, [dx, dy], its way over the step.
 */
export function openShutter({ kind, G, was, motion, pointAt, before = 0, ground = 0.4, dpr = 1 }) {
  const span = motion ? exposureSpan(motion) : 0, open = span / (motion && motion.step > 0 ? motion.step : 1);
  if (!(open > 0) || !G || !was || was.chartId !== G.chartId || was.W !== G.W || was.H !== G.H || (was.deep || null) !== (G.deep || null)) return null;
  const sheet = kind === 'S' && isSheetChart(G.chartId), slid = sheet ? sheetStep(G.chartId, [G.ox, G.oy], [was.ox, was.oy]) : null;
  /** The places `s` of a way back, in steps, with the motion's matrix for each; `turned`: what a sheet has reckoned at them. */
  const placesAt = (s) => ({ s, M: s.map((x) => stepsBack(kind, motion, G, x)), turned: new Map() });
  const one = placesAt([1]), [first] = one.M;

  /** The way back of what stands at the vertex v, at the places `set`: [dx, dy] for each, px from where it is, into `out` from `o`
   *  on. False: that cannot be told. */
  function wayBack(v, set, out, o = 0) {
    if (v.back) { set.s.forEach((s, i) => { out[o + 2 * i] = s * v.back[0]; out[o + 2 * i + 1] = s * v.back[1]; }); return true; }
    const p = v[2] || pointAt(v[0], v[1]);
    if (!p) return false;
    if (sheet) backOnSheet(v, p, set, out, o); else backOnChart(v, p, set, out, o);
    return true;
  }
  let chartMoves = true;                                           // (told by the places of the window that are asked below)
  function backOnChart(v, p, { s, M }, out, o) {
    let cx = 0, cy = 0;                                            // (what the chart itself did in the step, at this point)
    if (chartMoves) {
      const at = first ? apply3(first, p) : p, a = placeOn(kind, was, at), b = a && placeOn(kind, G, at);
      if (b) { cx = a[0] - b[0]; cy = a[1] - b[1]; }
    }
    for (let i = 0; i < s.length; i++) {
      const q = M[i] ? placeOn(kind, G, apply3(M[i], p)) : v, k = o + 2 * i;
      if (q) { out[k] = q[0] - v[0] + s[i] * cx; out[k + 1] = q[1] - v[1] + s[i] * cy; continue; }
      // (it has come round a ball's edge since: the way it came from there, drawn on past the edge, where the picture ends)
      const f = (s[i] - (i ? s[i - 1] : 0)) / s[0];
      let x = i ? out[k - 2] : 0, y = i ? out[k - 1] : 0;
      if (i) { x += f * (x - (i > 1 ? out[k - 4] : 0)); y += f * (y - (i > 1 ? out[k - 3] : 0)); }
      else for (const g of [0.5, 0.2, 0.05]) { const c = placeOn(kind, G, apply3(stepsBack(kind, motion, G, g * s[0]), p)); if (c) { x = (c[0] - v[0]) / g; y = (c[1] - v[1]) / g; break; } }
      out[k] = x; out[k + 1] = y;
    }
  }
  /** A sheet shows a point of the ball over and over: how far it goes on the sheet, in the sheet's units, is reckoned once for all
   *  its copies. */
  function backOnSheet(v, p, { s, M, turned }, out, o) {
    const u = (v[0] - G.cx) / G.S, w = (G.cy - v[1]) / G.S, up = v[3], side = up || 1;
    let d = up ? turned.get(p) : null;
    if (!d) {
      d = new Float64Array(2 * s.length);
      if (first) {
        const Z = up ? sheetOf(G.chartId).fromBall(p, [0, 0]) : [u - G.ox, w - G.oy];
        let near = Z;
        for (let i = 0; i < s.length; i++) { near = sheetNear(G.chartId, near, apply3(M[i], p)); d[2 * i] = near[0] - Z[0]; d[2 * i + 1] = near[1] - Z[1]; }
      }
      if (up) turned.set(p, d);
    }
    for (let i = 0; i < s.length; i++) {
      const x = u + side * d[2 * i], y = w + side * d[2 * i + 1];
      out[o + 2 * i] = G.cx + G.S * x - v[0] + s[i] * (was.cx - G.cx + (was.S - G.S) * x + was.S * slid[0]);
      out[o + 2 * i + 1] = G.cy - G.S * y - v[1] + s[i] * (was.cy - G.cy - (was.S - G.S) * y - was.S * slid[1]);
    }
  }
  const oneBack = (v) => { const d = [0, 0]; return wayBack(v, one, d) ? d : null; };

  // How far the picture goes in the step, px, by the measure that its own painter takes its shutter from: a ball's by its
  // turn and its slide (sphere-gl.js), the others' where they go furthest, near the rim or at the sides of the window.
  let stepPx = 0;
  if (kind === 'S') {
    stepPx = (motion.omega ? motion.omega.radPerSec * motion.step * G.originScale : 0) + (sheet ? Math.hypot(slid[0], slid[1]) * G.S : 0) + Math.abs(1 - was.S / G.S) * G.Rpx;
    chartMoves = was.S !== G.S;
  } else {
    const r = roundRim(kind, G.chart) ? 0.95 * G.Rpx : G.chartId === RING_ID && kind === 'E' ? ringRadius(G, 1.5) : 0, put = (x, most) => Math.max(1, Math.min(most - 1, x));
    let own = 0;
    const at = (i, j) => {
      const [x, y] = r ? [put(G.cx + i * r, G.W), put(G.cy + j * r, G.H)] : [(0.5 + 0.49 * i) * G.W, (0.5 + 0.49 * j) * G.H], p = pointAt(x, y), a = p && placeOn(kind, was, p), b = a && placeOn(kind, G, p);
      if (b) own = Math.max(own, Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
      return p && oneBack([x, y, p]);
    };
    for (const [i, j] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) {
      // (one of the charts puts what no number holds hard by its rim: then a little further in)
      const d = at(i, j) || at(0.8 * i, 0.8 * j) || at(0.6 * i, 0.6 * j);
      if (d) stepPx = Math.max(stepPx, Math.hypot(d[0], d[1]) || 0);
    }
    chartMoves = own > 1e-6;
  }
  if (!(stepPx > 0)) return null;
  const soft = softEnd(stepPx * open, motion.shutter >= 0 ? motion.shutter : 2, before, Math.min(G.W, G.H)), steps = open * (1 + soft);
  const evenly = (n) => placesAt(Array.from({ length: n }, (_, i) => (steps * (i + 1)) / n)), ofMarks = evenly(MARK_PLACES), ofLines = evenly(LINE_PLACES);
  let laid = false;

  const inkOf = (css) => { const [r, g, b, a] = parseCssColor(css, [0.5, 0.5, 0.5, 1]); return { rgb: [r, g, b], own: a }; };
  /** Things of one look (smear.js): first the edges of all of them, `halo`, and then all of them, `core`, as at rest. (Over black a dark edge is not seen. `edgeOn`: how light it is under the edges, where they part the things from what is there already.) */
  function lay(ctx, edges, cores, { core, halo, ground: under = ground, edgeOn = under }) {
    const all = { ground: under, soft, dpr }, edge = inkOf(halo);
    if (edges.length && (edgeOn > 0.1 || Math.max(...edge.rgb) > 0.1)) laid = fillSmears(ctx, edges, { ...all, ground: edgeOn, ...edge, dark: true }) || laid;
    laid = fillSmears(ctx, cores, { ...all, ...inkOf(core), dark: false }) || laid;
  }
  /**
   * Small things that keep their shape, [{ v, alpha, polys(), dot, word }…]. `v`: the vertex that a thing stands at; polys(): the convex pieces of it as it
   * stands, each a row of points, or `dot`: it is one, { x, y, r }, or a ring that goes further than it is large, with nothing within { …, hole } px; `word`: what is written on it, if anything, { text, x, y, wide, color, font } (smear.js, laySmearedWords). `edge`: how wide its edge is, both sides together. Those that did not
   * move are given back. (`ground`: how light it is under them, where they lie over something else than the print's own ground.)
   */
  function shapes(ctx, list, { edge, ...look }) {
    const still = [], edges = [], cores = [], words = [], end = 2 * MARK_PLACES - 2;
    for (const t of list) {
      const d = new Float64Array(2 * MARK_PLACES), far = wayBack(t.v, ofMarks, d) ? Math.hypot(d[end], d[end + 1]) : 0;
      if (far < TAP_PITCH_PX) { still.push(t); continue; }
      // (one that goes slowly still has its shape: it is looked at in twice as many rows)
      const one = t.dot ? smearOfDot(t.dot.x, t.dot.y, t.dot.r, edge, d, t.alpha, t.dot.hole) : smearOf(t.polys(), edge, d, t.alpha, list.length > MANY ? 5 : 11, far < SLOW_PX ? 16 : 8);
      if (edge > 0) edges.push(...one.edges);
      cores.push(...one.cores);
      if (t.word) words.push({ word: t.word, rgb: inkOf(t.word.color).rgb, d, alpha: t.alpha });
    }
    lay(ctx, edges, cores, look);
    const plate = words.length ? inkOf(look.core) : null, light = plate && lerp(look.ground ?? ground, plate.rgb.reduce((a, b) => a + b, 0) / 3, plate.own);
    if (words.length) laySmearedWords(ctx, words, { ground: light, soft, dpr });
    return still;
  }

  /** Specks, [{ v, r, alpha }…], too many and too small for shapes(): dots of the radius r. Those that did not move are given back. */
  function specks(ctx, list, { edge = 0, core, halo }) {
    const still = [], went = [];
    for (const t of list) {
      const [x, y] = t.v, d = oneBack(t.v) || [0, 0], dx = steps * d[0], dy = steps * d[1];
      if (Math.hypot(dx, dy) < TAP_PITCH_PX) still.push(t); else went.push({ x, y, r: t.r, dx, dy, alpha: t.alpha });
    }
    if (went.length && edge > 0) laySpecks(ctx, went, edge / 2, soft, { ...inkOf(halo), ground: Math.max(ground, 0.4) });
    if (went.length && !(edge > 0 && core === halo)) laySpecks(ctx, went, 0, soft, { ...inkOf(core), ground });
    laid ||= went.length > 0;
    return still;
  }

  const inside = ([x, y]) => x > 0 && x < G.W && y > 0 && y < G.H;
  /** A row as it is laid: straight from one of its vertices to the next, no longer than REACH_PX, and only what may be seen of it: [vertices…], cut where it is out of the window;
   *  `begins`: how far from the row's beginning that is, px. */
  function stretches(row, bent) {
    const long = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]), pad = REACH_PX + Math.min(400, stepPx * steps), out = [];
    let at = null, run = 0;
    for (let i = 0, j; i < row.length - 1; run += long(row[i], row[j]), i = j) {
      for (j = i + 1; j + 1 < row.length && long(row[i], row[j + 1]) < REACH_PX; j++) {
        let bend = 0;
        for (let k = i + 1; k <= j; k++) bend = Math.max(bend, beside(row[k], row[i], row[j + 1]));
        if (bend > bent) break;
      }
      // (from the part t0 of the way between the two on, up to t1, it is in the window or near it)
      const a = row[i], b = row[j];
      let t0 = 0, t1 = 1;
      for (const c of [0, 1]) {
        const most = (c ? G.H : G.W) + pad, d = b[c] - a[c], lo = (-pad - a[c]) / d, hi = (most - a[c]) / d;
        if (Math.abs(d) > 1e-9) { t0 = Math.max(t0, Math.min(lo, hi)); t1 = Math.min(t1, Math.max(lo, hi)); } else if (a[c] < -pad || a[c] > most) t1 = -1;
      }
      if (!(t1 > t0)) { at = null; continue; }
      const n = Math.max(1, Math.ceil(((t1 - t0) * long(a, b)) / REACH_PX)), part = (t) => (t === 0 ? a : t === 1 ? b : [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]);
      if (!at || t0 > 0) { out.push((at = [part(t0)])); at.begins = run + t0 * long(a, b); }
      for (let k = 1; k <= n; k++) at.push(part(k === n ? t1 : lerp(t0, t1, k / n)));
      if (t1 < 1) at = null;
    }
    return out;
  }
  /**
   * A stretch of a line `width` px wide as a thing, or null: it stands, or it cannot be told where it was. A place of it went as far as it went across the line: one
   * that goes along itself shows no motion, though its places go. At its ends, where they are in the window, it does. (Not as far as it is now from where the
   * line was: a small circle that goes as far as it is large would seem to stand where its places land on its other side.)
   */
  function lineOf(at, width, edge) {
    const K = at.length, end = 2 * LINE_PLACES - 2, d = at.map(() => null);
    at.forEach((v, k) => { const w = new Float64Array(2 * LINE_PLACES); if (wayBack(v, ofLines, w)) d[k] = w; });
    // (one whose way cannot be told goes as its neighbour does)
    for (let k = 1; k < K; k++) d[k] ||= d[k - 1];
    for (let k = K - 2; k >= 0; k--) d[k] ||= d[k + 1];
    if (!d[0]) return null;
    // (how each place lies along the line and went, along it and across; and by how much of that it only followed the line's own bend)
    const long = at.reduce((n, v, k) => n + (k ? Math.hypot(v[0] - at[k - 1][0], v[1] - at[k - 1][1]) : 0), 0) || 1, ways = at.map((v, k) => {
      // (at an end the way to its neighbour is not yet the line's own way there: that is by half of the bend between them off it)
      const p = at[Math.max(0, k - 1)], q = at[Math.min(K - 1, k + 1)], bend = bendAt(at, clamp(k, 1, K - 2)), a = Math.atan2(q[1] - p[1], q[0] - p[0]) + (((k === K - 1) - (k === 0)) * bend * Math.hypot(q[0] - p[0], q[1] - p[1])) / 2;
      const tx = Math.cos(a), ty = Math.sin(a), x = d[k][end], y = d[k][end + 1], along = x * tx + y * ty;
      return { tx, ty, along, across: y * tx - x * ty, bent: (bend * along * along) / 2, least: Math.abs(along) * Math.max(0, Math.sqrt(width * Math.abs(bend)) / 2 - width / long) };
    });
    // (a line that slides in itself all along it, one that Play runs along or a circle that turns about its middle; and one that comes round to its beginning has no ends)
    const round = Math.hypot(at[0][0] - at[K - 1][0], at[0][1] - at[K - 1][1]) < 4, itself = ways.every((w) => Math.abs(w.across - w.bent) < STANDS_PX + 0.3 * Math.abs(w.across)), places = [];
    // (the dark lies under the line where that stands. Where it goes further than it is wide the line hides it no longer, and there is as much of it as there is beside the line)
    const h = width / 2, darkAt = (go) => h + edge / 2 - h * clamp(Math.abs(go) / (width + edge) - 1, 0, 1);
    let most = 0, slip = 0, size = 0;
    at.forEach((v, k) => {
      // (where a bent line goes along itself it leaves its own tangent all the same: that is covered for no longer than the line is within its width of it, which makes the
      // least that it goes there. A short one has ended before)
      const { tx, ty, along, across, bent, least } = ways[k], go = itself ? across - bent : Math.sign(across || 1) * Math.max(Math.abs(across), least), b = places[places.length - 1];
      const H = darkAt(go), c = { x: v[0], y: v[1], nx: -ty, ny: tx, go, h, q: partOf(h, go), H, Q: partOf(H, go), d: d[k] };
      most = Math.max(most, Math.abs(go));
      if (b) size += Math.hypot(v[0] - b.x, v[1] - b.y);
      if ((k === 0 || k === K - 1) && !round && inside(v)) slip = Math.max(slip, Math.abs(along));
      // (where it goes the other way from: a place that stands, or on a bent line one that goes the least, both ways)
      if (b && b.go * go < 0) {
        const t = b.go / (b.go - go), low = itself ? 0 : lerp(ways[k - 1].least, least, t);
        for (const go of low > STANDS_PX ? [Math.sign(b.go) * low, -Math.sign(b.go) * low] : [0]) places.push({ ...between(b, c, t), go, H: darkAt(go), q: partOf(h, go), Q: partOf(darkAt(go), go) });
      }
      places.push(c);
    });
    // (a small one goes about as far everywhere, and is laid so: with few heights there would be a patch wherever one of them ends)
    const least = places.reduce((m, c) => Math.min(m, Math.abs(c.go)), Infinity);
    if (size < SMALL_PX && least > 0.4 * most) for (const c of places) { c.go = (Math.sign(c.go) * (least + most)) / 2; c.q = partOf(c.h, c.go); c.Q = partOf(c.H, c.go); }
    return most < STANDS_PX && slip < STANDS_PX ? null : { places, begins: at.begins || 0, cap: 0.4 * width, size, far: Math.max(most, slip) };
  }
  /** Where the line passes the middle of the window: now, or at the time i of those that its ways back tell. → { x, y, k, t }: a part t of the way from the place k on. */
  function footOf(places, i = -1) {
    const at = (c) => (i < 0 ? [c.x, c.y] : [c.x + c.d[2 * i], c.y + c.d[2 * i + 1]]);
    let best = Infinity, foot = null;
    for (let k = 0; k < places.length - 1; k++) {
      const p = at(places[k]), q = at(places[k + 1]), ux = q[0] - p[0], uy = q[1] - p[1], t = clamp(((G.W / 2 - p[0]) * ux + (G.H / 2 - p[1]) * uy) / (ux * ux + uy * uy || 1), 0, 1), x = p[0] + t * ux, y = p[1] + t * uy, far = Math.hypot(x - G.W / 2, y - G.H / 2);
      if (far < best) { best = far; foot = { x, y, k, t }; }
    }
    return foot;
  }
  /** The places of a line whose dashes are counted from its beginning: each stood where the line was so far on, and not where its point of the surface was (on a disc the two part, for the line is stretched as it goes). */
  function counted(places) {
    const long = (row) => { const out = [0]; for (let k = 1; k < row.length; k++) out.push(out[k - 1] + Math.hypot(row[k][0] - row[k - 1][0], row[k][1] - row[k - 1][1])); return out; };
    const now = long(places.map((c) => [c.x, c.y])), d = places.map((c) => c.d.slice());
    for (let i = 0; i < 2 * LINE_PLACES; i += 2) {
      const then = places.map((c) => [c.x + c.d[i], c.y + c.d[i + 1]]), was = long(then);
      for (let k = 0, j = 0; k < places.length; k++) {
        while (j < was.length - 2 && was[j + 1] < now[k]) j++;
        const t = (now[k] - was[j]) / (was[j + 1] - was[j] || 1);
        d[k][i] = lerp(then[j][0], then[j + 1][0], t) - places[k].x; d[k][i + 1] = lerp(then[j][1], then[j + 1][1], t) - places[k].y;
      }
    }
    return places.map((c, k) => ({ ...c, d: d[k] }));
  }
  /**
   * The dashes of a line, `dash` = [a dash, a gap], px, each a thing. They are counted from the line's beginning, where that is in the window or the painter does so everywhere (`fromStart`); else from
   * where the line passes the middle of the window (tc-over.js, dashRow), which goes along the line by itself: they go with that.
   */
  function dashesOf(line, [on, off], fromStart) {
    let { places } = line;
    if (fromStart || inside([places[0].x, places[0].y])) places = counted(places);
    else {
      const now = footOf(places), c = between(places[now.k], places[now.k + 1], now.t);
      const along = Array.from({ length: LINE_PLACES }, (_, i) => { const then = footOf(places, i); return (then.x - now.x - c.d[2 * i]) * c.ny - (then.y - now.y - c.d[2 * i + 1]) * c.nx; });
      places = places.map((q) => ({ ...q, d: q.d.map((x, i) => x + along[i >> 1] * (i & 1 ? -q.nx : q.ny)) }));
    }
    const out = [];
    // (the dash that is begun; how far along the line it is, and where that dash or gap ends)
    let run = line.begins % (on + off), one = run < on ? [places[0]] : null, turn = run < on ? on : on + off;
    for (let k = 1; k < places.length; k++) {
      const a = places[k - 1], b = places[k], l = Math.hypot(b.x - a.x, b.y - a.y);
      for (; turn < run + l; ) {
        const c = between(a, b, (turn - run) / l);
        if (one) { one.push(c); out.push({ ...line, places: one }); one = null; turn += off; } else { one = [c]; turn += on; }
      }
      run += l;
      if (one) one.push(b);
    }
    if (one && one.length > 1) out.push({ ...line, places: one });
    return out;
  }
  /**
   * Lines: `sets` = [{ rows, alpha }…], rows of vertices; { width, edge, dash, core, halo }: how wide the line is and its dark edge (both sides
   * together), and in what colours. The rows that stand are given back, as sets (`part`: others of the set moved).
   */
  function lines(ctx, sets, { width, edge, dash = null, fromStart = false, ...look }) {
    const still = [], things = [], bent = sets.reduce((n, t) => n + t.rows.length, 0) < MANY ? BEND_PX : BEND_OF_MANY_PX;
    for (const set of sets) {
      const kept = [];
      for (const row of set.rows) {
        const parts = row.length > 1 ? stretches(row, bent) : [], moved = parts.map((at) => lineOf(at, width, edge));
        // (a row that stands does so as a whole, for its ends to be as at rest)
        if (!moved.some(Boolean)) { kept.push(row); continue; }
        moved.forEach((t, i) => { if (t) { t.alpha = set.alpha; things.push(t); } else kept.push(parts[i]); });
      }
      if (kept.length) still.push({ ...set, rows: kept, part: kept.length < set.rows.length });
    }
    // (where there are too many dashes to draw them one by one, those of the lines that go far are one line, so much the paler)
    const many = dash && things.reduce((n, t) => n + t.size, 0) > MOST_DASHES * (dash[0] + dash[1]);
    const cores = dash ? things.flatMap((t) => (many && t.far > SLOW_PX ? { ...t, alpha: (t.alpha * (dash[0] + 0.8 * width)) / (dash[0] + dash[1]) } : dashesOf(t, dash, fromStart))) : things;
    lay(ctx, edge > 0 ? things.map((t) => ({ ...t, cap: 0.4 * (width + edge) })) : [], cores, look);
    return still;
  }

  /** One line, its `rows` of vertices, with the look of `lines`: what of it moved through the shutter, and what stands as at rest. */
  function stroke(ctx, rows, { width, edge = 0, dash = null, core, halo = core }) {
    const still = lines(ctx, [{ rows, alpha: 1 }], { width, edge, dash, fromStart: true, core, halo, edgeOn: Math.max(ground, 0.4) }).flatMap((t) => t.rows);
    if (!still.length) return;
    for (const [ink, w, line] of [[halo, width + edge, []], [core, width, dash || []]].slice(edge > 0 ? 0 : 1)) {
      ctx.strokeStyle = ink; ctx.lineWidth = w; ctx.setLineDash(line); ctx.beginPath();
      for (const r of still) { ctx.moveTo(r[0][0], r[0][1]); for (let i = 1; i < r.length; i++) ctx.lineTo(r[i][0], r[i][1]); }
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }
  /** How a thing came that goes with no point of the picture, over the step: place(G, M) says where it stands on the chart G once the points have gone by M (null: they stand). */
  const back = (place) => { const a = place(was, first), b = place(G, null); return [a[0] - b[0], a[1] - b[1]]; };
  return { kind, G, was, stepPx, soft, steps, oneBack, shapes, specks, lines, stroke, back, laid: () => laid };
}
