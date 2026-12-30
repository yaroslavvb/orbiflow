// lit-exposure.js — the shutter of what is lit over the pattern (tc-over.js), so that the yellow marks and lines go through
// the exposure that the pattern under them does. His note of Wed 23 Dec 2026, 17:29, of a generator of 3333 lit under Play:
// "the motion blur is not quite correct. I can see the ghosting in the rotating generator."
// And of what the pane itself lays over the pattern: the names, what is chosen, what Cut would do, the rim (pane-shutter.js).
//
// A picture shows the way it came since the picture before: behind itself and never ahead, along the way it really made,
// averaged as light, with a soft end at speed (exposure.js). The pattern's painters read that average in a shader. What is lit
// lies on a 2D canvas (a WebGL context more is one that a phone may not have), and is painted there as its smear (smear.js).
// This file says how each thing came. What went less than a hair's breadth while the shutter was open is handed back, and is
// drawn as at rest. The rest comes to its smear by degrees (partExposed): a slow hand goes a px in the one picture and two in the next, and a
// name was sharp in the one and smeared in the other, fifteen to thirty times in a drag of two seconds.
//
// Where a thing stood is asked of the picture's own geometry: its point is taken back by the frame's motion (page-motion.js)
// and put through the chart, and what the chart itself did since the picture before is added in proportion. So a zoom, the
// slide of a sheet of the ball and the turn of Riemann's sphere, which move the chart and not the points, need no rule of
// their own.

import { apply3, rodrigues, lerp, clamp, smoothstep } from './gl-math.js';
import { project, projectInto } from './chart.js';
import { projectEuclid, projectEuclidInto, ringRadius } from './euclid-chart.js';
import { projectSphere, isSheetChart, sheetOf, sheetNear, sheetStep } from './sphere-chart.js';
import { GLOBE_ID, PROJDISC_ID, RIEMANN_ID, RING_ID } from './chart-ids.js';
import { roundRim } from './chart-kinds.js';
import { exposureSpan, parseCssColor } from './chain-gl-geom.js';
import { softEnd } from './exposure.js';
import { fillSmears, smearOf, smearOfDot, smearOfBar, laySmearedWords, laySpecks, layArcs, onArc, between, partOf, forShare, PEN_REACH, SLOW_PX, SMALL_PX } from './smear.js';
import * as HUNDREDS from './smear-many.js';
import { TAP_PITCH_PX } from './exposure-spacing.js';
import { genExp, eExp } from './vendor/motion/motion-60hz.js';
import { psuToSO21 } from './vendor/psu.js';

/** So many dashes are drawn one by one in a picture. */
const MOST_DASHES = 300;
/** From so far on, px, a thing is exposed over the whole of its way. */
const WHOLE_PX = 7;
/**
 * How much of its way a thing is exposed over that goes `far` px while the shutter is open. Two sharp pictures of a thing can stand TAP_PITCH_PX apart and are not seen as two: so much is left open between one smear and the next while it goes
 * slowly, and less and less of it on to WHOLE_PX. So a slow thing is as sharp as may be, a name can be read, and a hand that goes a px in the one picture and two in the next makes no step from sharp to smeared. (The print under it comes
 * to its blur by degrees too: blurOnsetRamp.)
 */
export const partExposed = (far) => (far > TAP_PITCH_PX ? 1 - (TAP_PITCH_PX * (1 - smoothstep(TAP_PITCH_PX, WHOLE_PX, far))) / far : 0);
/** A thing goes through the shutter from TAP_PITCH_PX on; and once something has, from this on, px, for as long as pictures of the motion follow one another: it has one drawing in it, and not two by turns. */
const HELD_PX = 0.3;
/** A line that is exposed over less than this across itself, px, is drawn as at rest; and one that leaves its own curve by no more goes along itself. */
const STANDS_PX = 0.35, ITSELF_PX = 0.7;
/** At so many places of its way back, evenly spaced, it is looked up where a mark stood, and a place of a line; between two of
 *  them it went straight. */
const MARK_PLACES = 4, LINE_PLACES = 2;
/** What is out of sight of a line whose dashes are counted from its beginning is looked at in so many pieces, for how long it was. */
const BEFORE = 24;
/** A line is laid straight from one of its places to the next: no further than this beside itself, px, and further where there are MANY of them; and no longer than
 *  REACH_PX, for its way is not the same everywhere. */
const BEND_PX = 0.15, BEND_OF_MANY_PX = 0.35, MANY = 40, REACH_PX = 64;
/** From so many rows on lines are many. */
const MANY_ROWS = 16;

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

/** The picture before of a hyperbolic surface past 16 times, or on the way there and back, that a hand has zoomed since: as this one shows it, but so much smaller about the place under the hand (disc.js, hypGeom). Its own camera counts from another place than this one's does. */
const beforeZoom = (was, G) => (G && G.came && was && was.deep !== G.deep ? { ...G, seen: G.came } : was);
/** The place `s` of a chart as the picture showed it that G stands for: as it is, or where beforeZoom has it. */
const seenBy = ({ seen }, s) => (seen ? [seen.x + seen.by * (s[0] - seen.x), seen.y + seen.by * (s[1] - seen.y)] : s);
/** Where the chart of the geometry G shows the picture's point p: [x, y], or null where it does not. */
function placeOn(kind, G, p) {
  if (G.seen) { const s = project(G, p); return Number.isFinite(s[0] + s[1]) ? seenBy(G, s) : null; }
  if (kind === 'S' && p[2] < 0 && (G.chartId === GLOBE_ID || G.chartId === PROJDISC_ID)) return null;
  const s = kind === 'H' ? project(G, p) : kind === 'S' ? projectSphere(G, p) : projectEuclid(G, p);
  return !Number.isFinite(s[0] + s[1]) || (kind === 'E' && G.chartId === RIEMANN_ID && !(s[2] > 0)) ? null : s;
}

/**
 * The shutter of one picture, or null where none is open or nothing went anywhere.
 *   kind, G, was    the surface's; its chart's geometry now, and as it was in the picture before (disc.js, hypGeom and its kin)
 *   motion          the frame's (page-motion.js): how the points went, and how long the shutter is open
 *   pointAt(x, y)   the picture's point under a place of the canvas, or null
 *   before          how far the picture went in the step before, px (0: it stood); `held`: something of the picture before went through its shutter
 *   ground          how light the picture under it is, a stored value from 0 to 1
 *   dpr             the canvas's pixels to one of CSS
 * A vertex is a place on the canvas with the picture's point there, [x, y, p]; on a sheet of the ball with which way up the
 * copy of the ball there lies as well (1, -1). Without them they are looked up. What goes with no point of the picture, as the rim does, says itself how it came: `back`, [dx, dy], its way over the step.
 */
export function openShutter({ kind, G, was: shown, motion, pointAt, before = 0, held = false, ground = 0.4, dpr = 1 }) {
  const was = beforeZoom(shown, G), span = motion ? exposureSpan(motion) : 0, open = span / (motion && motion.step > 0 ? motion.step : 1);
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
  /** A way back `w`, [dx, dy] at so many places of it, cut to as much of it as is exposed. → how far all of it went, px */
  function exposed(w) {
    const far = Math.hypot(w[w.length - 2], w[w.length - 1]), part = partExposed(far);
    if (part < 1) for (let i = 0; i < w.length; i++) w[i] *= part;
    return far;
  }

  // How far the picture goes in the step, px, by the measure that its own painter takes its shutter from: a ball's by its
  // turn, its slide, a zoom and how far a hand takes all of it along (sphere-gl.js), the others' where they go furthest, near the rim or at the sides of the window.
  let stepPx = 0;
  if (kind === 'S') {
    stepPx = (motion.omega ? motion.omega.radPerSec * motion.step * G.originScale : 0) + (sheet ? Math.hypot(slid[0], slid[1]) * G.S : 0) + Math.abs(1 - was.S / G.S) * G.Rpx + Math.hypot(was.cx - G.cx, was.cy - G.cy);
    chartMoves = was.S !== G.S || was.cx !== G.cx || was.cy !== G.cy;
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
  const evenly = (n) => placesAt(Array.from({ length: n }, (_, i) => (steps * (i + 1)) / n)), ofMarks = evenly(MARK_PLACES), ofLines = evenly(LINE_PLACES), straight = evenly(1);
  const one3 = [0, 0, 0], two3 = [0, 0, 0];                        // (straightBack's own)
  /** From how far on a thing goes through the shutter. */
  const goes = held ? HELD_PX : TAP_PITCH_PX;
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
   * move are given back. (`ground`: how light it is under them, where they lie over something else than the print's own ground; `rows`: in how many beside its way each is looked at, at the most.)
   */
  function shapes(ctx, list, { edge, rows = list.length > MANY ? 5 : 11, ...look }) {
    const still = [], edges = [], cores = [], words = [];
    for (const t of list) {
      const d = new Float64Array(2 * MARK_PLACES), far = wayBack(t.v, ofMarks, d) ? exposed(d) : 0;
      if (far < goes) { still.push(t); continue; }
      // (one that goes slowly still has its shape: it is looked at in twice as many rows, those of all its pieces together)
      const polys = t.dot ? null : t.polys(), each = polys && Math.max(5, ((far < SLOW_PX ? 16 : 8) * rows) / 11 / polys.length);
      const one = t.dot ? smearOfDot(t.dot.x, t.dot.y, t.dot.r, edge, d, t.alpha, t.dot.hole) : smearOf(polys, edge, d, t.alpha, rows, Math.round(each));
      if (edge > 0) edges.push(...one.edges);
      cores.push(...one.cores);
      if (t.word) words.push({ word: t.word, rgb: inkOf(t.word.color).rgb, d, alpha: t.alpha });
    }
    lay(ctx, edges, cores, look);
    const plate = words.length ? inkOf(look.core) : null, light = plate && lerp(look.ground ?? ground, plate.rgb.reduce((a, b) => a + b, 0) / 3, plate.own);
    if (words.length) laySmearedWords(ctx, words, { ground: light, soft, dpr });
    return still;
  }

  /** How light it is under an edge in the ink `css`, over a print that is told as so light. One as light as that, white by day and black by night, parts the thing from the colours of the print, and is seen over those alone. */
  const underEdge = (css, light) => (inkOf(css).rgb.every((c) => Math.abs(c - light) < 0.1) ? 0.4 : Math.max(light, 0.4));
  /** Specks, [{ v, r, alpha }…], too many and too small for shapes(): dots of the radius r (`ground` as there). Those that did not move are given back. */
  function specks(ctx, list, { edge = 0, core, halo, ground: under = ground }) {
    const still = [], went = [];
    for (const t of list) {
      const [x, y] = t.v, d = (oneBack(t.v) || [0, 0]).map((v) => steps * v);
      if (exposed(d) < goes) still.push(t); else went.push({ x, y, r: t.r, dx: d[0], dy: d[1], alpha: t.alpha });
    }
    if (went.length && edge > 0) laySpecks(ctx, went, edge / 2, soft, { ...inkOf(halo), ground: underEdge(halo, under) }, core !== halo);
    if (went.length && !(edge > 0 && core === halo)) laySpecks(ctx, went, 0, soft, { ...inkOf(core), ground: under });
    laid ||= went.length > 0;
    return still;
  }

  const inside = ([x, y]) => x > 0 && x < G.W && y > 0 && y < G.H, long = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  /**
   * A row that is an arc (pane-shutter.js, rowsBy: each of its vertices says how it came, `back`) as it is laid: as a whole, for that asks for the least; or, where a part of it goes less out of sight than any in sight does, from vertex to vertex what may
   * be seen of it, and one more at either end. For at which heights a smear is laid is told by its place that went the least (smear.js, fillSmears). Of a circle larger than the window that is nearly always one out of sight, where it goes along itself, and
   * with that one counted the rim in sight had a height or two: half as bright again as it is on the one side of a place, and half as bright on the other.
   */
  function arcsInSight(row) {
    const last = row.length - 1, isRound = long(row[0], row[last]) < 1e-3, pad = 8 + long(row[0], row[1]) ** 2 / Math.abs(8 * row.arc), whole = Object.assign(row, { begins: 0, ends: true }), at = (i) => row[isRound ? (i + last) % last : clamp(i, 0, last)];
    const seen = (a, b, c) => { const l = [a[c], b[c], a[c] + steps * a.back[c], b[c] + steps * b.back[c]]; return Math.max(...l) > -pad && Math.min(...l) < (c ? G.H : G.W) + pad; };
    /** How far the i-th vertex goes across the circle, px, to either side. */
    const across = (i) => { const p = at(i - 1), q = at(i + 1), { back } = row[i]; return (back[0] * (q[1] - p[1]) - back[1] * (q[0] - p[0])) / (long(p, q) || 1); };
    const parts = [], least = [Infinity, Infinity];
    for (let i = 0, a = across(0), from = -1; i <= last; i++) {
      const on = i < last && seen(row[i], row[i + 1], 0) && seen(row[i], row[i + 1], 1);
      if (i < last) { const b = across(i + 1), k = on ? 0 : 1; least[k] = Math.min(least[k], a * b < 0 ? 0 : Math.abs(a), Math.abs(b)); a = b; }
      if (on && from < 0) from = i; else if (!on && from >= 0) { parts.push([from, i]); from = -1; }
    }
    if (!(least[1] < 0.7 * least[0])) return parts.length ? [whole] : [];
    // (one that is in sight where its row begins goes on there: a round has `last` steps)
    if (isRound && parts.length > 1 && parts[0][0] === 0 && parts.at(-1)[1] === last) parts[0][0] = parts.pop()[0] - last;
    return parts.map(([a, b]) => Object.assign(Array.from({ length: b - a + 3 }, (_, i) => at(a - 1 + i)).filter((v, i, l) => v !== l[i - 1]), { arc: row.arc, begins: 0, ends: true }));
  }
  /** A row as it is laid: straight from one of its vertices to the next, no longer than REACH_PX, and only what may be seen of it: [vertices…], cut where it is out of the window; `begins`: how far from the row's beginning that is, px; `ends`: it goes on to the row's end. */
  function stretches(row, bent) {
    if (row.arc) return arcsInSight(row);
    const pad = REACH_PX + Math.min(400, stepPx * steps), out = [];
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
      at.ends = t1 === 1 && j === row.length - 1;
      if (t1 < 1) at = null;
    }
    return out;
  }
  /** The way back of a line's vertex, or null. An end on the rim is no point of the picture: it goes as the line does hard by it, on the way to its neighbour `next`. */
  function wayOnLine(v, next, set = ofLines) {
    const w = new Float64Array(2 * set.s.length);
    if (wayBack(v, set, w)) { exposed(w); return w; }
    for (const t of next ? [0.02, 0.1] : []) if (wayBack([lerp(v[0], next[0], t), lerp(v[1], next[1], t)], set, w)) { exposed(w); return w; }
    return null;
  }
  /**
   * A stretch of a line `width` px wide as a thing, or null: it stands, or it cannot be told where it was. A place of it went as far as it went across the line: one
   * that goes along itself shows no motion, though its places go. At its ends, where they are in the window, it does. (Not as far as it is now from where the
   * line was: a small circle that goes as far as it is large would seem to stand where its places land on its other side.) `dashed`: how its dashes go along it is seen, and told
   * as `pattern` (patternOf); `run`: how far they do. `stands`: it does where it is exposed over less than so much, px.
   */
  function lineOf(at, width, edge, dashed, stands) {
    const K = at.length, end = 2 * LINE_PLACES - 2, d = at.map((v, k) => wayOnLine(v, at[k ? k - 1 : 1]));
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
    const round = Math.hypot(at[0][0] - at[K - 1][0], at[0][1] - at[K - 1][1]) < 4, itself = ways.every((w) => Math.abs(w.across - w.bent) < ITSELF_PX + 0.3 * Math.abs(w.across)), places = [];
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
        // (of an arc it is always both: there its outline leaps from the one side of its way to the other, and beside that it bends as the circle does)
        const t = b.go / (b.go - go), low = itself ? 0 : lerp(ways[k - 1].least, least, t), some = low > ITSELF_PX ? low : at.arc ? 1e-6 : 0;
        for (const go of some ? [Math.sign(b.go) * some, -Math.sign(b.go) * some] : [0]) places.push({ ...(at.arc ? onArc(between(b, c, t), b, c) : between(b, c, t)), go, H: darkAt(go), q: partOf(h, go), Q: partOf(darkAt(go), go) });
      }
      places.push(c);
    });
    // (a small one goes about as far everywhere, and is laid so: with few heights there would be a patch wherever one of them ends)
    const slow = places.reduce((m, c) => Math.min(m, Math.abs(c.go)), Infinity);
    if (size < SMALL_PX && slow > 0.4 * most) for (const c of places) { c.go = (Math.sign(c.go) * (slow + most)) / 2; c.q = partOf(c.h, c.go); c.Q = partOf(c.H, c.go); }
    const pattern = dashed ? patternOf(places, at) : null, alongs = pattern ? pattern.places.map((c) => Math.abs(c.d[end] * c.ny - c.d[end + 1] * c.nx)) : [], run = alongs.length ? alongs[alongs.length >> 1] : 0;
    if (pattern) slip = Math.max(...alongs);
    return most < stands && slip < stands ? null : { places, pattern, run, begins: at.begins || 0, size, far: Math.max(most, slip), across: most };
  }
  /**
   * How long a line was, at the places of its way back, from its beginning to where that place of it was that is `begins` px on now. `from`: the place of the picture that a straight one is laid out from, whose ends are
   * always as far from it.
   */
  function lengthBefore(row, at, from) {
    const { begins } = at, was = new Float64Array(LINE_PLACES);
    if (from) {
      const l = Math.hypot(at[1][0] - at[0][0], at[1][1] - at[0][1]) || 1, tx = (at[1][0] - at[0][0]) / l, ty = (at[1][1] - at[0][1]) / l, a = wayOnLine(at[0]), b = wayOnLine(from);
      return was.map((_, i) => begins + (a && b ? (a[2 * i] - b[2 * i]) * tx + (a[2 * i + 1] - b[2 * i + 1]) * ty : 0));
    }
    if (!(begins > 0)) return was;
    let last = null;
    for (let i = 0, k = 1, run = 0; i <= BEFORE; i++) {
      const s = (begins * i) / BEFORE;
      let l = Math.hypot(row[k][0] - row[k - 1][0], row[k][1] - row[k - 1][1]);
      while (run + l < s && k < row.length - 1) { run += l; k++; l = Math.hypot(row[k][0] - row[k - 1][0], row[k][1] - row[k - 1][1]); }
      const t = l > 0 ? (s - run) / l : 0, v = t < 1 ? [lerp(row[k - 1][0], row[k][0], t), lerp(row[k - 1][1], row[k][1], t)] : row[k], d = wayOnLine(v, row[t < 1 ? k : k - 1]);
      if (!d) continue;
      const then = d.map((x, j) => x + v[j & 1]);
      if (last) for (let j = 0; j < LINE_PLACES; j++) was[j] += Math.hypot(then[2 * j] - last[2 * j], then[2 * j + 1] - last[2 * j + 1]);
      last = then;
    }
    return was;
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
  /**
   * The places of a line as its dashes go: { places, was, now }. The dashes are counted from the line's beginning, where that is in the window or the painter does so everywhere (`at.before`, lengthBefore): each stood where the line was so far
   * on, and not where its point of the surface was (on a disc the two part, for the line is stretched as it goes). `was`, `now`: how long it was at the end of its way back, and is, where all of it is there. Else they are counted from
   * where it passes the middle of the window (tc-over.js, dashRow), which goes along the line by itself: they go with that.
   */
  function patternOf(places, { before, begins = 0, ends }) {
    if (!before && !inside([places[0].x, places[0].y])) {
      const now = footOf(places), c = between(places[now.k], places[now.k + 1], now.t);
      const along = Array.from({ length: LINE_PLACES }, (_, i) => { const then = footOf(places, i); return (then.x - now.x - c.d[2 * i]) * c.ny - (then.y - now.y - c.d[2 * i + 1]) * c.nx; });
      return { places: places.map((q) => ({ ...q, d: q.d.map((x, i) => x + along[i >> 1] * (i & 1 ? -q.nx : q.ny)) })) };
    }
    const long = (row, from) => { const out = [from]; for (let k = 1; k < row.length; k++) out.push(out[k - 1] + Math.hypot(row[k][0] - row[k - 1][0], row[k][1] - row[k - 1][1])); return out; };
    const now = long(places.map((c) => [c.x, c.y]), before ? begins : 0), d = places.map((c) => c.d.slice());
    let was = null;
    for (let i = 0; i < 2 * LINE_PLACES; i += 2) {
      const then = places.map((c) => [c.x + c.d[i], c.y + c.d[i + 1]]);
      was = long(then, before ? before[i >> 1] : 0);
      for (let k = 0, j = 0; k < places.length; k++) {
        while (j < was.length - 2 && was[j + 1] < now[k]) j++;
        const t = (now[k] - was[j]) / (was[j + 1] - was[j] || 1);
        d[k][i] = lerp(then[j][0], then[j + 1][0], t) - places[k].x; d[k][i + 1] = lerp(then[j][1], then[j + 1][1], t) - places[k].y;
      }
    }
    return { places: places.map((c, k) => ({ ...c, d: d[k] })), ...(ends && { was: was[was.length - 1], now: now[now.length - 1] }) };
  }
  /** The dashes of a line, `dash` = [a dash, a gap], px, each a thing by itself, a bar that goes along the line as well as across it; `round`: with round ends, as the pen draws them, and `fine` ones; `paler(alpha, share)`: how strong one is laid that was there for a share of the time. */
  function dashesOf({ pattern: { places, was, now }, begins, alpha }, [on, off], round, fine, paler) {
    const out = [], first = begins - (begins % (on + off)), add = (one, run) => {
      const a = one[0], b = one[one.length - 1], l = Math.hypot(b.x - a.x, b.y - a.y), { d } = between(a, b, 0.5), s = first + run;
      // (one that is further on than the line went has come only since: an arc between two points that part)
      const share = s > was ? Math.max(0.1, (now - s) / (now - was)) : 1;
      if (l > 1e-6) out.push(smearOfBar((a.x + b.x) / 2, (a.y + b.y) / 2, (b.x - a.x) / l, (b.y - a.y) / l, l / 2, a.h, share < 1 ? d.map((x) => share * x) : d, share < 1 ? paler(alpha, share) : alpha, round, fine));
    };
    // (the dash that is begun; how far along the line it is, and where that dash or gap ends)
    let run = begins - first, one = run < on ? [places[0]] : null, turn = run < on ? on : on + off;
    for (let k = 1; k < places.length; k++) {
      const a = places[k - 1], b = places[k], l = Math.hypot(b.x - a.x, b.y - a.y);
      for (; turn < run + l; ) {
        const c = between(a, b, (turn - run) / l);
        if (one) { one.push(c); add(one, turn - on / 2); one = null; turn += off; } else { one = [c]; turn += on; }
      }
      run += l;
      if (one) one.push(b);
    }
    if (one && one.length > 1) add(one, run);
    return out;
  }
  /**
   * The way back of what stands at (x, y), the picture's point p, over all of the exposure and straight: [dx, dy] into `out`. → how far that is, px (0: it cannot be told). It is `wayBack` for the hundreds (smear-many.js), on a chart of the
   * plane or of the hyperbolic plane: nothing is made for it.
   */
  function straightBack(p, x, y, out) {
    const into = kind === 'H' ? projectInto : projectEuclidInto, { M: [M] } = straight;
    let cx = 0, cy = 0;
    if (chartMoves) { const at = first ? apply3(first, p) : p; into(was, at, one3); cx = one3[0]; cy = one3[1]; into(G, at, one3); cx = steps * (cx - one3[0]); cy = steps * (cy - one3[1]); }
    if (M) { for (let i = 0; i < 9; i += 3) two3[i / 3] = M[i] * p[0] + M[i + 1] * p[1] + M[i + 2] * p[2]; into(G, two3, one3); cx += one3[0] - x; cy += one3[1] - y; }
    const far = Math.sqrt(cx * cx + cy * cy), part = partExposed(far);
    if (!Number.isFinite(far)) { out[0] = out[1] = 0; return 0; }
    out[0] = part * cx; out[1] = part * cy;
    return part * far;
  }
  /** What is told of hundreds of things (smear-many.js) painted in these inks; `how`: more of what lay() takes. */
  function layMany(ctx, { core, halo = null, ground: under = ground, edgeOn = under, ...how }) {
    const ink = inkOf(core), rim = halo && inkOf(halo), between = rim ? lerp(under, (rim.rgb[0] + rim.rgb[1] + rim.rgb[2]) / 3, rim.own) : under;
    laid = HUNDREDS.lay(ctx, { core: ink, halo: rim, ground: under, edgeOn, soft, dpr, paler: (alpha, share) => forShare(ink, between, alpha, share), ...how }) || laid;
  }
  /** Marks by the hundred on a chart that keeps angles, as `shapes` has small things: `list` = [{ v, x, y, R, axes, m, alpha }…] of one `order`, m its screw, `size`: smear-many.js, mark (`core`). Those that did not move are given back. */
  function manyMarks(ctx, list, { order, size, edge, ...look }) {
    const still = [];
    HUNDREDS.begin({ width: 1, edge, W: G.W, H: G.H });
    for (const t of list) { const d = wayOnLine(t.v, null, straight); if (d && Math.hypot(d[0], d[1]) >= goes) HUNDREDS.mark(t.x, t.y, t.R, t.axes[0], t.axes[1], order, t.m, size, d[0], d[1], t.alpha); else still.push(t); }
    layMany(ctx, { ...look, most: 5, rimmed: 0.6, heads: false });
    return still;
  }
  /** Arrowheads by the hundred, [{ x, y, ux, uy, size, v, alpha }…]: smear-many.js, head. Those that did not move are given back. */
  function manyHeads(ctx, list, { edge, ...look }) {
    const still = [];
    HUNDREDS.begin({ width: 1, edge, W: G.W, H: G.H });
    for (const t of list) { const d = wayOnLine(t.v, null, straight); if (d && Math.hypot(d[0], d[1]) >= goes) HUNDREDS.head(t.x, t.y, t.ux, t.uy, t.size, d[0], d[1], t.alpha); else still.push(t); }
    layMany(ctx, look);
    return still;
  }
  /** Lines as `lines` has them, by smear-many.js: each went straight, and the dashes of one that goes far are one line, so much the paler. `most`: those that go less far than so much, px. The rest is given back. */
  function manyLines(ctx, sets, { width, edge, dash = null, stands = STANDS_PX, most, ...look }) {
    const rest = [];
    HUNDREDS.begin({ width, edge, dash, stands, most, W: G.W, H: G.H });
    for (const set of sets) {
      const kept = [];
      for (const row of set.rows) {
        const parts = row.length > 1 ? stretches(row, most ? BEND_PX : BEND_OF_MANY_PX) : [];
        // (the dashes of a row that is given back are counted from its beginning: it is as it was)
        if (most && parts.length !== 1) { kept.push(row); continue; }
        for (const at of parts) {
          at.forEach((v, k) => { const d = wayOnLine(v, at[k ? k - 1 : 1], straight); HUNDREDS.vertex(v[0], v[1], d ? d[0] : 0, d ? d[1] : 0); });
          if (!HUNDREDS.end(set.alpha)) kept.push(parts.length > 1 ? at : row);
        }
      }
      if (kept.length) rest.push({ ...set, rows: kept, part: kept.length < set.rows.length });
    }
    layMany(ctx, look);
    return rest;
  }
  /**
   * Lines: `sets` = [{ rows, alpha }…], rows of vertices; { width, edge, dash, core, halo }: how wide the line is and its dark edge (both sides
   * together), and in what colours. `fromStart`: the painter counts the dashes from the line's beginning wherever that is; `from`: lengthBefore. Their ends are as the canvas has them. The rows that stand (`stands`: lineOf) are given back, as sets (`part`: others of the set moved).
   */
  function lines(ctx, sets, { width, edge, dash = null, fromStart = false, from = null, stands = STANDS_PX, ...look }) {
    if (!(dash && fromStart)) {
      if (sets.reduce((n, t) => n + t.rows.length, 0) >= MANY_ROWS) return manyLines(ctx, sets, { width, edge, dash, stands, ...look });
      // (a line that goes slowly has its dashes from the pen, however few there are: each by itself they were a thousand outlines for seven lines of 4∗2)
      if (dash) sets = manyLines(ctx, sets, { width, edge, dash, stands, most: HUNDREDS.PEN_PX, ...look });
    }
    const still = [], things = [];
    for (const set of sets) {
      const kept = [];
      for (const row of set.rows) {
        const parts = row.length > 1 ? stretches(row, BEND_PX) : [];
        if (dash && fromStart) for (const at of parts) at.before = lengthBefore(row, at, from);
        const moved = parts.map((at) => lineOf(at, width, edge, !!dash, stands));
        // (a row that stands does so as a whole, for its ends to be as at rest)
        if (!moved.some(Boolean)) { kept.push(row); continue; }
        moved.forEach((t, i) => { if (t) { t.alpha = set.alpha; t.arc = row.arc; t.rim = row.rim; things.push(t); } else kept.push(parts[i]); });
      }
      if (kept.length) still.push({ ...set, rows: kept, part: set.part || kept.length < set.rows.length });
    }
    // (where there are too many dashes to draw them one by one, those of the lines that go far are one line, so much the paler. And so are those that run along their own line by most of a dash and a gap: there
    // one comes where the other was, and there is as much of them everywhere)
    const lap = dash ? dash[0] + dash[1] : 0, many = dash && things.reduce((n, t) => n + t.size, 0) > MOST_DASHES * lap;
    const asOne = (t) => (many && t.far > SLOW_PX) || (t.run > 0.7 * lap && t.across < 0.2 * t.run);
    const round = ctx.lineCap === 'round', line = (t) => ({ ...t, round: round && !t.arc });
    // (between the dashes one sees the line's own edge, which lies under all of it)
    const edgeInk = edge > 0 ? inkOf(look.halo) : null, under = edgeInk ? lerp(ground, (edgeInk.rgb[0] + edgeInk.rgb[1] + edgeInk.rgb[2]) / 3, edgeInk.own) : ground, paler = (alpha, share) => forShare(inkOf(look.core), under, alpha, share);
    const cores = dash ? things.flatMap((t) => (asOne(t) ? line({ ...t, alpha: paler(t.alpha, (dash[0] + (round ? 0.8 * width : 0)) / lap) }) : dashesOf(t, dash, round, !many, paler))) : things.map(line);
    lay(ctx, edge > 0 ? things.map(line) : [], cores, look);
    return still;
  }

  /** One line, its `rows` of vertices, with the look of `lines`: what of it moved through the shutter, and what stands as at rest. (`ground`: how light it is under it, where that is not the print) */
  function stroke(ctx, rows, { width, edge = 0, dash = null, from = null, core, halo = core, ground: under = ground }) {
    const still = lines(ctx, [{ rows, alpha: 1 }], { width, edge, dash, fromStart: true, from, core, halo, ground: under, edgeOn: underEdge(halo, under) }).flatMap((t) => t.rows);
    if (!still.length) return;
    for (const [ink, w, line] of [[halo, width + edge, []], [core, width, dash || []]].slice(edge > 0 ? 0 : 1)) {
      ctx.strokeStyle = ink; ctx.lineWidth = w; ctx.setLineDash(line); ctx.beginPath();
      for (const r of still) { ctx.moveTo(r[0][0], r[0][1]); if (r.arc) layArcs(ctx, r.flatMap(([x, y]) => [x, y, 0.01]), 0, r.length - 1, r.arc); else for (let i = 1; i < r.length; i++) ctx.lineTo(r[i][0], r[i][1]); }
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }
  /** How a thing came that goes with no point of the picture, over the step: place(G, M) says where it stands on the chart G once the points have gone by M (null: they stand). */
  const back = (place) => { const a = seenBy(was, place(was, first)), b = place(G, null); return [a[0] - b[0], a[1] - b[1]]; };
  return { kind, G, was, stepPx, soft, steps, goes, oneBack, straightBack, shapes, specks, lines, layMany, manyMarks, manyHeads, stroke, back, laid: () => laid };
}
