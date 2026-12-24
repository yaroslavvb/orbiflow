// lit-exposure.js — the shutter of what is lit over the pattern (tc-over.js), so that the yellow marks and lines go through
// the exposure that the pattern under them does. His note of Wed 23 Dec 2026, 17:29, of a generator of 3333 lit under Play:
// "the motion blur is not quite correct. I can see the ghosting in the rotating generator."
//
// A picture shows the way it came since the picture before: behind itself and never ahead, along the way it really made, at
// evenly spaced moments, averaged as light, with a soft end at speed (exposure.js). The pattern's painters read that average in
// a shader. What is lit lies on a 2D canvas (a WebGL context more is one that a phone may not have), so here the moments are
// laid one over another, each with its share of the strength, and add up ('lighter'):
//   a mark, an arrowhead, a dot   is painted once on a small canvas as it stands, dark edge and all, and that is laid at every
//                                 moment, turned as the thing turned (stamps). In one piece: its edge and its core, laid apart,
//                                 would add up where they overlap
//   a line                        is stroked at every moment, its core and its two dark edges apart (lines), on a second canvas,
//                                 which is then laid over: where many lines cross they are one light, as at rest
// What went less than a moment's width while the shutter was open is handed back, and is drawn as at rest.
//
// Where a thing stood is asked of the picture's own geometry: its point is taken back by the frame's motion (page-motion.js)
// and put through the chart, and what the chart itself did since the picture before is added in proportion. So a zoom, the
// slide of a sheet of the ball and the turn of Riemann's sphere, which move the chart and not the points, need no rule of
// their own.

import { apply3, rodrigues, lightIn, lightOut, smoothstep } from './gl-math.js';
import { project } from './chart.js';
import { projectEuclid, ringRadius } from './euclid-chart.js';
import { projectSphere, isSheetChart, sheetOf, sheetNear, sheetStep } from './sphere-chart.js';
import { GLOBE_ID, PROJDISC_ID, RIEMANN_ID, RING_ID } from './chart-ids.js';
import { roundRim } from './chart-kinds.js';
import { exposureSpan } from './chain-gl-geom.js';
import { exposureShare, exposureWeights, softEnd } from './exposure.js';
import { TAP_PITCH_PX } from './exposure-spacing.js';
import { genExp, eExp } from './vendor/motion/motion-60hz.js';
import { psuToSO21 } from './vendor/psu.js';

/** How many moments of marks are laid in a picture, and of one mark, before they stand further apart than TAP_PITCH_PX. (A share of
 *  less than a sixtieth is lost in the 256 steps of a canvas.) */
const MOST_STAMPS = 1500, MOST_OF_ONE = 64;
/** The moments of a line stand STROKE_PITCH of its width apart, but for a picture whose strokes would go through more than MOST_PLACES
 *  places: there the ones that go far have fewer. */
const MOST_PLACES = 12000, STROKE_PITCH = 0.6;
/** What goes less far than this while the shutter is open, px, is drawn as at rest, a piece of a line at a time. */
const STANDS_PX = 0.7;
/** At so many places of its way back, evenly spaced, it is looked up where a mark stood, and a vertex of a line; between two of
 *  them it went straight. */
const MARK_PLACES = 4, LINE_PLACES = 2;
/** A line that moves is laid through about one of its vertices for every eight px of it, and VERTICES of them at the most. */
const VERTICES = 16;
/** (the ways back of a line's vertices, while they are looked at) */
const ways = new Float64Array(8 * LINE_PLACES * VERTICES);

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

/** The strength with which a thing of the strength `alpha` has to be laid that stood in a place for a `share` of the exposure. The
 *  average is one of light, and a canvas mixes the stored values: over a dark ground a quarter of the light shows as half of the
 *  way to it; over a light one the two are near enough alike. */
const GROUND = 0.2, BLACK = lightIn(GROUND);
const shownAs = (alpha, share, dark) => (dark && share < 1 ? (lightOut(BLACK + share * (lightIn(GROUND + (1 - GROUND) * alpha) - BLACK)) - GROUND) / (1 - GROUND) : share * alpha);

/**
 * The shutter of one picture, or null where none is open or nothing went anywhere.
 *   kind, G, was    the surface's; its chart's geometry now, and as it was in the picture before (disc.js, hypGeom and its kin)
 *   motion          the frame's (page-motion.js): how the points went, and how long the shutter is open
 *   pointAt(x, y)   the picture's point under a place of the canvas, or null
 *   before          how far the picture went in the step before, px (0: it stood)
 *   dark            over a dark ground?
 * A vertex is a place on the canvas with the picture's point there, [x, y, p]; on a sheet of the ball with which way up the
 * copy of the ball there lies as well (1, -1). Without them they are looked up.
 */
export function openShutter({ kind, G, was, motion, pointAt, before = 0, dark = true }) {
  const span = motion ? exposureSpan(motion) : 0, open = span / (motion && motion.step > 0 ? motion.step : 1);
  if (!(open > 0) || !G || !was || was.chartId !== G.chartId || was.W !== G.W || was.H !== G.H || (was.deep || null) !== (G.deep || null)) return null;
  const sheet = kind === 'S' && isSheetChart(G.chartId), slid = sheet ? sheetStep(G.chartId, [G.ox, G.oy], [was.ox, was.oy]) : null;
  /** The places `s` of a way back, in steps, with the motion's matrix for each; `turned`: what a sheet has reckoned at them. */
  const placesAt = (s) => ({ s, M: s.map((x) => stepsBack(kind, motion, G, x)), turned: new Map() });
  const one = placesAt([1]), [first] = one.M;

  /** The way back of what stands at the vertex v, at the places `set`: [dx, dy] for each, px from where it is, into `out` from `o`
   *  on. False: that cannot be told. */
  function wayBack(v, set, out, o = 0) {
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
  const weights = new Map(), weightsOf = (n) => { let w = weights.get(n); if (!w) weights.set(n, (w = exposureWeights(n, soft))); return w; };
  /** For how much of the exposure a thing stood over the place where it was the part u of it back; `wide`: the part it needs to go
   *  as far as it is wide. */
  const over = (u, wide) => exposureShare((u + wide / 2) * (1 + soft), soft) - exposureShare((u - wide / 2) * (1 + soft), soft);
  let laid = false;

  /**
   * Things that keep their shape, each laid as a picture of itself: [{ v, ahead, axes, size, reach, alpha, picture() }…]. `v`:
   * its vertex; `ahead`: another, a hair or more along its first axis, by which it is seen to turn and to grow; `axes`: the two
   * sides of its picture on the canvas (sphere-marks.js); `size`: how wide it is on the average, `reach`: how far it reaches,
   * px; `picture()`: { canvas, half }, itself upright on a small canvas `2 half` px wide. Those that did not move are given back.
   */
  function stamps(ctx, list, dpr) {
    const still = [], moved = [], end = 2 * MARK_PLACES - 2, h = new Float64Array(2 * MARK_PLACES);
    let far = 0;
    for (const t of list) {
      const d = new Float64Array(2 * MARK_PLACES), known = wayBack(t.v, ofMarks, d);
      let turn = 0, grow = 1, goes = 0;                             // (over the whole exposure)
      if (known && t.ahead && wayBack(t.ahead, ofMarks, h)) {
        const x0 = t.ahead[0] - t.v[0], y0 = t.ahead[1] - t.v[1], x1 = x0 + h[end] - d[end], y1 = y0 + h[end + 1] - d[end + 1];
        turn = Math.atan2(x0 * y1 - y0 * x1, x0 * x1 + y0 * y1); grow = Math.max(0.5, Math.min(2, Math.hypot(x1, y1) / (Math.hypot(x0, y0) || 1)));
      }
      for (let i = 0; i <= end; i += 2) goes += Math.hypot(d[i] - (i ? d[i - 2] : 0), d[i + 1] - (i ? d[i - 1] : 0));
      goes = Math.max(goes, t.reach * Math.abs(turn));
      if (goes < TAP_PITCH_PX) { still.push(t); continue; }
      far += goes;
      moved.push({ t, d, turn, grow, goes });
    }
    if (!moved.length) return still;
    const pitch = Math.max(TAP_PITCH_PX, far / MOST_STAMPS);
    laid = true; ctx.globalCompositeOperation = 'lighter';
    for (const { t, d, turn, grow, goes } of moved) {
      const n = Math.max(2, Math.min(MOST_OF_ONE, Math.ceil(goes / pitch))), w = weightsOf(n), { canvas, half } = t.picture(), [a, b, c, e] = t.axes;
      for (let j = 0; j < n; j++) {
        const u = (j + 0.5) / n, i = Math.min(MARK_PLACES - 1, Math.floor(u * MARK_PLACES)), f = u * MARK_PLACES - i, k = 1 + u * (grow - 1), cs = k * Math.cos(turn * u), sn = k * Math.sin(turn * u);
        const x = (1 - f) * (i ? d[2 * i - 2] : 0) + f * d[2 * i], y = (1 - f) * (i ? d[2 * i - 1] : 0) + f * d[2 * i + 1];
        ctx.setTransform(dpr * (cs * a - sn * b), dpr * (sn * a + cs * b), dpr * (cs * c - sn * e), dpr * (sn * c + cs * e), dpr * (t.v[0] + x), dpr * (t.v[1] + y));
        // (the moments that lie one over another there add up to what it showed there)
        const share = over(u, t.size / goes);
        ctx.globalAlpha = Math.min(1, (w[j] * shownAs(t.alpha, share, dark)) / share);
        ctx.drawImage(canvas, -half, -half, 2 * half, 2 * half);
      }
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    return still;
  }

  /**
   * A row as it is laid: some of its vertices (`at`); how much of the row there is up to each, px (`run`), and the normal of the
   * line there (`n`); where the line is at each earlier place, seen from there (`d`: [dx, dy], LINE_PLACES to a vertex); how far that is
   * across the line (`off`), and by its ends along it (`slip`), px. Null: that cannot be told. A line that goes along itself
   * shows no motion, though its vertices go: there it is looked for on the normal of the vertex. Where it goes well across
   * itself, and by its ends, it is where the vertex was.
   */
  function waysOf(row) {
    const last = row.length - 1, ks = [], P = LINE_PLACES, sum = [0];
    for (let i = 1; i <= last; i++) sum.push(sum[i - 1] + Math.hypot(row[i][0] - row[i - 1][0], row[i][1] - row[i - 1][1]));
    const long = sum[last], every = Math.max(1, Math.round(last / Math.max(1, Math.min(VERTICES, long / 8))));
    for (let i = 0; i < last; i += every) ks.push(i);
    ks.push(last);
    const K = ks.length, at = ks.map((k) => row[k]), run = ks.map((k) => sum[k]), w = ways, n = new Float64Array(2 * K), d = new Float64Array(2 * P * K), off = new Float64Array(K), slip = new Float64Array(K);
    let known = -1;
    // (one whose way cannot be told goes as its neighbour does)
    at.forEach((v, i) => {
      if (!wayBack(v, ofLines, w, 2 * P * i)) { if (known >= 0) w.copyWithin(2 * P * i, 2 * P * (i - 1), 2 * P * i); return; }
      if (known < 0) for (let j = 0; j < i; j++) w.copyWithin(2 * P * j, 2 * P * i, 2 * P * (i + 1));
      known = i;
    });
    if (known < 0) return null;
    for (let k = 0; k < K; k++) {
      const v = at[k], p = at[Math.max(0, k - 1)], q = at[Math.min(K - 1, k + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, tx = (q[0] - p[0]) / l, ty = (q[1] - p[1]) / l, end = Math.min(run[k], long - run[k]);
      n[2 * k] = -ty; n[2 * k + 1] = tx;
      for (let c = 0; c < P; c++) {
        const o = 2 * (P * k + c), x = (i) => at[i][0] + w[2 * (P * i + c)] - v[0], y = (i) => at[i][1] + w[2 * (P * i + c) + 1] - v[1], along = (i) => x(i) * tx + y(i) * ty, across = (i) => y(i) * tx - x(i) * ty;
        const s = along(k), way = s > 0 ? -1 : 1;
        let i = k, was = s, now = s;
        while (was * now > 0 && i + way >= 0 && i + way < K && Math.abs(i - k) < 4) { i += way; was = now; now = along(i); }
        const far = was * now < 0 ? across(i - way) + (was / (was - now)) * (across(i) - across(i - way)) : across(k), byEnd = smoothstep(0.5, 1, Math.abs(s) / Math.max(1e-3, end)), f = Math.max(byEnd, smoothstep(2, 8, Math.abs(far)));
        off[k] = Math.max(off[k], Math.abs(far)); slip[k] = Math.max(slip[k], byEnd * Math.abs(s));
        d[o] = f * w[o] - (1 - f) * far * ty; d[o + 1] = f * w[o + 1] + (1 - f) * far * tx;
      }
    }
    return { at, ks, run, n, d, off, slip };
  }

  /**
   * Lines: `sets` = [{ rows, alpha }…], rows of vertices; { width, edge, dash, core, halo }: how wide the line is and its dark
   * edge (both sides together), and in what colours. A line goes as far as it goes across itself, which is another way at each
   * of its places: it is laid in pieces, by the half doublings of that way (by whole ones where there are many lines: each
   * group is stroked by itself). The pieces that did not move are given back, as sets
   * (`part`: others of the set moved). `layer()`: { canvas, ctx } of a second canvas as large as the picture's, empty.
   */
  function lines(ctx, sets, { width, edge, dash = null, core, halo, layer }) {
    const still = [], groups = new Map(), lap = dash ? dash.reduce((a, b) => a + b) : 1;
    const grain = sets.reduce((n, t) => n + t.rows.length, 0) > 60 ? 1 : 2;
    let top = 0;
    for (const set of sets) {
      const kept = [];
      let part = false;
      for (const row of set.rows) {
        const way = row.length > 1 ? waysOf(row) : null;
        if (!way) { kept.push(row); continue; }
        // (the stretch before the vertex i: by how many of these steps from STANDS_PX on it goes across itself, and whether its
        // end asks for four moments or for eight; 0: it stands)
        const { ks, run, off, slip } = way, last = ks.length - 1, size = (i) => { const far = Math.max(off[i - 1], off[i]); return far < STANDS_PX ? 0 : 1 + Math.floor(grain * Math.log2(far / STANDS_PX)); }, ends = (i) => { const far = Math.max(slip[i - 1], slip[i]); return far < STANDS_PX ? 0 : far < 12 ? 1 : 2; };
        for (let i = 1, from = 0; i <= last; i++) {
          const a = size(i), b = ends(i);
          if (i < last && size(i + 1) === a && ends(i + 1) === b) continue;
          if (!a && !b) kept.push(row.slice(ks[from], ks[i] + 1));
          else {
            // (its dashes are counted from the beginning of the row)
            const phase = dash ? Math.round(run[from] % lap) : 0, key = `${a}|${b}|${phase}|${set.alpha}`;
            part = true; top = Math.max(top, set.alpha);
            if (!groups.has(key)) groups.set(key, { alpha: set.alpha, far: STANDS_PX * 2 ** (a / grain), ends: 4 * b, phase, places: 0, pieces: [] });
            const g = groups.get(key);
            g.pieces.push({ ...way, from, to: i }); g.places += i - from + 1;
          }
          from = i;
        }
      }
      if (kept.length) still.push({ ...set, rows: kept, part });
    }
    if (!groups.size) return still;
    laid = true;
    const { canvas, ctx: g } = layer();
    g.globalCompositeOperation = 'lighter'; g.lineCap = 'butt'; g.lineJoin = 'bevel';
    // (an even number of moments: exposure.js)
    let most = 48;
    const moments = ({ far, ends }) => 2 * Math.ceil(Math.max(2, ends, Math.min(most, far / (STROKE_PITCH * width))) / 2), all = () => { let n = 0; for (const x of groups.values()) n += x.places * moments(x); return n; };
    while (most > 6 && all() > MOST_PLACES) most -= 6;
    for (const group of groups.values()) {
      const { alpha, far, phase, pieces } = group, n = moments(group), w = weightsOf(n), pitch = far / n;
      // (hard by the line its edges lie on either side of it; where it goes further than it is wide they are one light, and
      // where that is less than a tenth of the dark they are left out)
      const aside = (width + edge / 2) / 2, sides = far < 1.5 * (width + edge) ? [[-aside, edge / 2], [aside, edge / 2]] : alpha * edge > 0.05 * far ? [[0, edge]] : [];
      for (const [beside, broad, color] of [...sides.map((x) => [...x, halo]), [0, width, core]]) {
        // (with fewer moments their strokes are wider, so that two of them lie at every place of the way)
        const lay = Math.max(broad, 2 * pitch - (2 * STROKE_PITCH - 1) * width);
        g.strokeStyle = color; g.lineWidth = lay; g.setLineDash(color === core && dash ? dash : []); g.lineDashOffset = phase;
        for (let j = 0; j < n; j++) {
          const share = over((j + 0.5) / n, broad / ((grain > 1 ? 0.85 : 0.75) * far)), shown = color === core ? shownAs(alpha, share, dark) / share : alpha;
          g.globalAlpha = Math.min(1, (shown * w[j] * broad) / (lay * top));
          g.beginPath();
          for (const piece of pieces) trace(g, piece, (j + 0.5) / n, beside);
          g.stroke();
        }
      }
    }
    g.setLineDash([]); g.lineDashOffset = 0; g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = top; ctx.drawImage(canvas, 0, 0); ctx.restore();
    return still;
  }
  /** A piece of a row as it was the part u of the exposure back, `aside` px beside itself, into the path. */
  function trace(g, { at, n, d, from, to }, u, aside) {
    const P = LINE_PLACES, i = Math.min(P - 1, Math.floor(u * P)), f = u * P - i;
    for (let k = from; k <= to; k++) {
      const o = 2 * (P * k + i), x = at[k][0] + aside * n[2 * k] + (i ? (1 - f) * d[o - 2] : 0) + f * d[o], y = at[k][1] + aside * n[2 * k + 1] + (i ? (1 - f) * d[o - 1] : 0) + f * d[o + 1];
      if (k > from) g.lineTo(x, y); else g.moveTo(x, y);
    }
  }

  return { stepPx, soft, steps, oneBack, stamps, lines, laid: () => laid };
}
