// lit-copies.js — the many copies of a line or of a turn that is lit over the pattern (tc-over.js), in a picture that moves: hundreds of mirrors' walls, of glides and slides with their arrowheads, of curves about points at infinity, of
// marks. smear-many.js paints them.
//
// The list of the copies stays for many pictures (tc-over.js, copiesFor). So what may be found once is found once for a list: at which places of the surface each copy is told, few of them, and where its arrowheads may stand. A picture
// then puts those places on the canvas, asks how far each of them went, and has how strong a copy is by how large it is now, as at rest. (Until Mon 28 Dec 2026 a picture in motion followed every copy over the chart anew, as one at rest does,
// and had 6,500 arrowheads of a glide of ∗642 looked up to draw 200 of them: with the painting 60 ms a picture.)
//
// Arrowheads crowd towards a rim, and there they are a row of teeth at rest. In motion those are drawn that stand so far from their neighbours or more, APART: every other one, every fourth and so on, each the smaller the nearer it has them, and so
// none comes or goes at once. The light of the others is in the line, which is as much wider there.

import { mdot as mink } from './hyp.js';
import { step as pointAlong } from './draw-geom.js';
import { onH, gapOf } from './tc-group.js';
import { footH, traceCurve } from './tc-copies.js';
import { hypBasePx, hypArrowSpec, euclidArrowSpec, markMost, mirrorPen, polylineArrowPlacements } from './marks.js';
import { projectInto } from './chart.js';
import { evenlyRound, isRingGeom } from './ring-chart.js';
import { projectEuclidInto } from './euclid-chart.js';
import { lerp, smoothstep } from './gl-math.js';
import * as MANY from './smear-many.js';

/** A copy: how far its arrowheads stand from one another where the picture is at its first size, px; and how strong a copy is beside the generator itself. */
export const COPY = Object.freeze({ spacing: 92, alpha: 0.62 });
/** … and how it is drawn in a picture whose largest mark is `most` px (marks.js, markMost): how wide its line is and the line's dark edge, both sides together, its dashes, how large its arrowheads are, with theirs, and a turn's mark at the most. A little more of each than the group's own lines and marks have.
 */
export const copyLook = (most) => ({ width: 0.3 * most, edge: 2, dash: [1.2 * most, most], head: 1.3 * most, headEdge: 2, mark: 1.12 * most });
/** How wide the line of a mirror's copy is, px, where the pane has its mirrors `pen` times as wide as at zoom 1 (disc.js, markPen): it lays the ones of this kind as well (gen-omit.js), and a copy lies on one of them, so it is no narrower. To the next half px, so that those that go together are few. */
export const copyWidth = (most, pen = 1) => { const least = 0.3 * most, own = pen * mirrorPen(false, most); return own > least ? Math.ceil(2 * own) / 2 : least; };
/** How strong a copy `px` wide is drawn: not at all up to `a` px, as strong as copies are from `b` on. So copies too small to tell apart are not drawn, and none comes or goes at once. */
export const copyAlpha = (px, a, b) => COPY.alpha * smoothstep(a, b, px);
/** A copy's strength, to the next eighth above: the copies of one strength are stroked together. */
export const eighth = (alpha) => Math.ceil(8 * alpha) / 8;

/** More copies of a line than this are many, and more marks. */
export const MANY_LINES = 12, MANY_MARKS = 40;
/** A copy is told so near to its curve, px; and followed so far beyond the picture, in parts of it, for a list of them stays while the picture goes on. */
const LEAN_PX = 0.35, BEYOND = 0.1;
/** Arrowheads that are drawn stand so far apart, slow ones and fast ones, in parts of the picture's largest mark; one that has its neighbours nearer is the smaller, and at last gone. */
const APART = [0.8, 3.2];
export const partOfHead = (near, least) => smoothstep(0.75 * least, 1.25 * least, near);
const apartFor = (far, most) => most * lerp(APART[0], APART[1], smoothstep(3, 10, far));
/** Of a list with more places for arrowheads than this fewer are drawn, and they stand as much farther apart: there are thirty thousand of them where the logarithmic chart shows a whole disc full of lines. */
const MANY_HEADS = 4000;
/** How much larger a copy may have become by the time that its list is made anew; and from so far on, px, a place goes fast. */
const GROWS = 1.5, FAST_PX = 12;

/** Half of how wide a row of arrowheads is on the average that stand `px` apart along a line and are of such a size (marks.js, arrowHeadPath): px. */
const rowWidth = (px, size) => (px < 0.78 * size ? 0.44 * size * (1 - px / (1.56 * size)) : (0.1716 * size * size) / px);

/** How far the arrowheads of a line stand from one another along it, in the model's measure; on a tube's ring so that they meet where it closes. */
export function arrowPeriod(kind, G, zoom, spacingPx) {
  if (kind === 'H') { const { periodH } = hypArrowSpec(hypBasePx(G), 0, spacingPx); return G && isRingGeom(G) ? evenlyRound(G, periodH) : periodH; }
  return euclidArrowSpec((G && G.scaleE ? G.scaleE : 100) / Math.max(1e-6, zoom || 1), spacingPx).periodE;
}
/** The line l with its direction `dir` as its arrowheads are counted: { from, u, sgn, mid }: they stand at whole periods from its point `from`, whose direction there is u; the generator goes that way (sgn 1) or the other; and `mid` is where along it the point `mid` of the model is. */
export function anchorOf(kind, l, dir, mid) {
  if (kind === 'E') {
    const [a, b] = dir, long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
    return { from: a, u, sgn: 1, mid: (mid[0] - a[0]) * u[0] + (mid[1] - a[1]) * u[1] };
  }
  const p = onH(dir[0]), { c0: from, d: u } = footH(l, p);
  return { from, u, sgn: mink(onH(dir[1]), u) < mink(p, u) ? -1 : 1, mid: Math.asinh(mink(mid, u)) };
}
/** A line's point at the length s from its point p, with the unit direction u there (the plane, the hyperbolic plane). */
export const lineAt = (kind, p, u, s) => (kind === 'E' ? pointAlong('E', p, u, s) : onH(pointAlong('H', p, u, s)));

/**
 * Of the places k0 … k1 along a line those that stand `least` px or more from their neighbours: of places that crowd every other one, every fourth and so on. tell(k, where it is on the canvas, its point, how many places from it the nearest is of those that are as many apart, how far that is, px). `point(k)`: a place's point of the model,
 * `at` puts that on the canvas. The coarsest are looked at first, and between two of them only where there is room.
 */
export function apartOn(point, at, k0, k1, least, W, H, tell) {
  let step = 1;
  while (k1 - k0 > 6 * step) step *= 2;
  const placed = (k) => { const q = point(k), p = at(q); return p && { k, q, p }; }, gapOf = (a, b) => (a && b ? Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]) : Infinity);
  const beside = (a, b, by) => { const [x, y] = a.p, [v, w] = b.p; return (x < -by && v < -by) || (x > W + by && v > W + by) || (y < -by && w < -by) || (y > H + by && w > H + by); };
  const keep = (c, by, near) => { if (c && c.k >= k0 && c.k <= k1) tell(c.k, c.p, c.q, by, near); };
  const between = (a, b, step) => {
    const gap = gapOf(a, b);
    if (step < 2 || gap < 1.5 * least || (gap < Infinity && beside(a, b, 60 + gap / 2))) return;
    const c = placed(((a ? a.k : b.k - step) + (b ? b.k : a.k + step)) / 2);
    keep(c, step / 2, Math.min(gapOf(a, c), gapOf(c, b)));
    if (a || c) between(a, c, step / 2);
    if (c || b) between(c, b, step / 2);
  };
  const all = [];
  for (let k = Math.floor(k0 / step) * step; k < k1 + step; k += step) all.push(placed(k));
  all.forEach((c, i) => { keep(c, step, Math.min(gapOf(all[i - 1], c), gapOf(c, all[i + 1]))); if (i && (c || all[i - 1])) between(all[i - 1], c, step); });
}

export function createLitCopies() {
  let kept = null, turns = null;
  /**
   * The copies of the list as they are told while it stays: `lines` = [{ from, to, grows, gap, sort, heads }…], from which place on to which of `at` (three numbers each, points of the model), `unit`: how long the line is from the place before to each (0: a row begins there), `grows`: how much larger than its longest
   * part says it counts as; `heads`: five numbers each, its point of the model, the place that it stands before, with a minus where it points back, and how far it is from the nearest that is drawn when it is.
   */
  function gather({ list, kind, G, zoom, W, H, at, curveOf, mid, reach, stepPx, arrows }) {
    const places = [], unit = [], lines = [], out = 20 + Math.max(BEYOND * Math.hypot(W, H), 0.4 * Math.min(4000, stepPx)), period = arrows ? arrowPeriod(kind, G, zoom, COPY.spacing) : 0, most = markMost(W, H);
    const told = (x) => { const s = at(x); if (s) s[3] = x; return s; };
    const add = (of, sort, curve, dir = null, gap = 0) => {
      const t = curve && traceCurve(curve, told, W, H, out, LEAN_PX);
      if (!t || !t.rows.length) return;
      const from = unit.length;
      let grown = 0;
      for (const row of t.rows) row.forEach((v, k) => { places.push(v[3][0], v[3][1], v[3][2] ?? 1); const l = k ? Math.hypot(v[0] - row[k - 1][0], v[1] - row[k - 1][1]) : 0; unit.push(k ? Math.max(1e-12, l / row.per[k]) : 0); if (k) grown = Math.max(grown, row.per[k]); });
      lines.push({ from, to: unit.length, sort, gap, grows: grown > 0 && t.size > 0 ? t.size / grown : 1, heads: dir && arrows ? headsOn({ kind, at, mid, reach, period, most, W, H }, of, dir, places, unit, from) : null });
    };
    for (const w of list.walls) add(w, 'wall', curveOf.wall(w));
    if (!list.walls.length) list.lines.forEach((l, i) => add(l, 'line', curveOf.line(l, list.lineDirs[i]), list.lineDirs[i], l.gap));
    for (const h of list.horos) add(h, 'horo', curveOf.horo(h));
    for (const w of list.ways) add(w, 'way', curveOf.way(w));
    const n = unit.length, crowd = Math.max(1, Math.sqrt(lines.reduce((sum, t) => sum + (t.heads ? t.heads.length / 5 : 0), 0) / MANY_HEADS));
    return { list, period, most, crowd, lines, n, at: Float64Array.from(places), unit: Float64Array.from(unit), p: new Float64Array(3 * n), x: new Float64Array(n), y: new Float64Array(n), dx: new Float64Array(n), dy: new Float64Array(n) };
  }
  /** What is found once for a list, found: in the page's slack, where the copies are looked for anew there (tc-over.js, lookAgain); else by the first picture that has the list. `how`: layLines. */
  function ready(how) {
    if (!kept || kept.list !== how.list || kept.most !== markMost(how.W, how.H) || kept.period !== (how.arrows ? arrowPeriod(how.kind, how.G, how.zoom, COPY.spacing) : 0)) kept = gather(how);
    return kept;
  }

  /** Where on the line l, that goes the way `dir` and is told by `places` from the one `first` on, arrowheads may stand while the list stays. */
  function headsOn({ kind, at, mid, reach, period, most, W, H }, l, dir, places, unit, first) {
    const { from, u, sgn, mid: m } = anchorOf(kind, l, dir, mid), out = [], kept = [];
    // (how far along the line each of its places is, by which it goes on or back)
    const along = Array.from({ length: unit.length - first }, (_, i) => { const j = 3 * (first + i), p = [places[j], places[j + 1], places[j + 2]]; return kind === 'E' ? (p[0] - from[0]) * u[0] + (p[1] - from[1]) * u[1] : Math.asinh(mink(p, u)); }), way = along[along.length - 1] < along[0] ? -1 : 1;
    apartOn((k) => lineAt(kind, from, u, k * period), at, Math.ceil((m - reach) / period), Math.floor((m + reach) / period), (APART[0] * most) / GROWS, W, H, (k, p, q, by) => kept.push({ s: k * period, q, by: by * period }));
    kept.sort((a, b) => way * (a.s - b.s));
    let i = 1;
    for (const { s, q, by } of kept) {
      while (i < along.length && way * along[i] < way * s) i++;
      if (i === along.length) break;
      // (on the hyperbolic plane its neighbours are the nearer the farther out they are)
      if (unit[first + i] > 0 && way * along[i - 1] <= way * s) out.push(q[0], q[1], q[2] ?? 1, sgn * way * (first + i), kind === 'H' ? 1 - Math.exp(-by) : by);
    }
    return out;
  }

  const back = [0, 0], q = [0, 0, 0], s = [0, 0, 0];
  /** The point at `i` of the array a, on the canvas: into s, and into q as the picture has it. (`to`: lay) */
  function put(kind, G, to, a, i) {
    const u = a[i], v = a[i + 1], w = a[i + 2];
    q[0] = to[0] * u + to[1] * v + to[2] * w; q[1] = to[3] * u + to[4] * v + to[5] * w; q[2] = kind === 'H' ? Math.sqrt(1 + q[0] * q[0] + q[1] * q[1]) : 1;
    (kind === 'H' ? projectInto : projectEuclidInto)(G, q, s);
  }
  /**
   * The copies of a picture that went through `shutter` (lit-exposure.js), painted on ctx, on which there is nothing yet. `how`: { `list`: them (tc-copies.js, figureCopies); `kind`, `G`, `W`, `H`: the picture; `to`: the matrix that takes a point of the generators' frame to the picture's, and `at` such a point to the canvas; `curveOf`: { wall, line, horo, way }, a copy as a curve;
   * `mid`, `reach`: the point of the model in the middle and how far from it lines go; `step`: how long a step of the surface is, `stepPx`: and on the canvas, px; `dashed`; `arrows`: they have arrowheads; `penAt`: (k) → how much larger the pane has its mirrors where a unit has k px (disc.js, markPen; none: as at zoom 1); `ink`: { image, halo } }.
   * → how many there are: { lines, ways, horos, arrows }
   */
  function layLines(ctx, shutter, how) {
    const { kind, G, W, H, to, step, dashed, arrows, ink } = how, { lines, n, at: P, unit, period, most, crowd, p, x, y, dx, dy } = ready(how), tally = { lines: 0, ways: 0, horos: 0, arrows: 0 }, seen = [], look = { core: ink.image, halo: ink.halo }, { width, edge, dash, head, headEdge } = copyLook(most), wideAt = (k) => copyWidth(most, how.penAt?.(k)), even = wideAt() === width;
    const pad = 20 + wideAt() / 2 + Math.min(400, shutter.stepPx * shutter.steps);
    /** Half of how wide the line of a copy is at the place k: as the pane has its mirror there. */
    const halfAt = (k) => { if (even) return width / 2; const px = pxAt(unit[k] > 0 ? k : k + 1); return wideAt(px < Infinity ? px : undefined) / 2; };
    /** How much of the way from the place before k to it is in the picture, px. (Both may be beside it: a straight line is told by its two ends.) */
    const lengthIn = (k) => {
      const a = x[k - 1], b = y[k - 1], u = x[k] - a, v = y[k] - b;
      let from = 0, to = 1;
      if (u) { const s = -a / u, t = (W - a) / u; from = Math.max(from, Math.min(s, t)); to = Math.min(to, Math.max(s, t)); } else if (a < 0 || a > W) return 0;
      if (v) { const s = -b / v, t = (H - b) / v; from = Math.max(from, Math.min(s, t)); to = Math.min(to, Math.max(s, t)); } else if (b < 0 || b > H) return 0;
      return to > from ? (to - from) * Math.sqrt(u * u + v * v) : 0;
    };
    /** Is the place k beside the picture, farther than anything is smeared? And may anything of the way from the place before to it be in the picture? */
    const beside = (k) => x[k] < -pad || x[k] > W + pad || y[k] < -pad || y[k] > H + pad;
    const touches = (k) => { const a = x[k - 1], b = x[k], c = y[k - 1], d = y[k]; return !((a < -pad && b < -pad) || (a > W + pad && b > W + pad) || (c < -pad && d < -pad) || (c > H + pad && d > H + pad)); };
    /** The line begins or ends where its way from the place i, that is beside the picture, to the place j comes in. */
    const cut = (i, j) => {
      const at = (a, b, most) => (a < -pad ? (-pad - a) / (b - a) : a > most + pad ? (most + pad - a) / (b - a) : 0), t = Math.min(1, Math.max(at(x[i], x[j], W), at(y[i], y[j], H)));
      MANY.vertex(lerp(x[i], x[j], t), lerp(y[i], y[j], t), lerp(dx[i], dx[j], t), lerp(dy[i], dy[j], t), halfAt(j));
    };
    /** How far the place k went, px; its way back is in dx and dy. */
    const wayOf = (k) => { q[0] = p[3 * k]; q[1] = p[3 * k + 1]; q[2] = p[3 * k + 2]; const far = shutter.straightBack(q, x[k], y[k], back); dx[k] = back[0]; dy[k] = back[1]; return far; };
    const lengthTo = (k) => { const a = x[k] - x[k - 1], b = y[k] - y[k - 1]; return Math.sqrt(a * a + b * b); }, pxAt = (k) => (k > 0 && unit[k] > 0 ? lengthTo(k) / unit[k] : Infinity);
    /** The place k of the copy t is told. Where its heads crowd the line is as much wider as they are who are not drawn; how far apart they stand there goes by the shorter of the two parts beside it. */
    const tell = (t, k, far) => {
      const half = halfAt(k), gap = t.heads ? period * Math.min(pxAt(k), k + 1 < t.to ? pxAt(k + 1) : Infinity) : Infinity, less = 1 - gap / (crowd * apartFor(far, most));
      if (less > 0) MANY.vertex(x[k], y[k], dx[k], dy[k], Math.max(half, rowWidth(gap, head) * less + half * Math.max(0, (dashed ? 0.65 : 1) - (0.78 * head) / gap)));
      else MANY.vertex(x[k], y[k], dx[k], dy[k], half);
    };
    for (let k = 0; k < n; k++) { put(kind, G, to, P, 3 * k); x[k] = s[0]; y[k] = s[1]; p[3 * k] = q[0]; p[3 * k + 1] = q[1]; p[3 * k + 2] = q[2]; }

    MANY.begin({ width, edge, dash: dashed ? dash : null, stands: 0, alone: true, W, H });
    for (const t of lines) {
      let size = 0, long = 0;
      for (let k = t.from + 1; k < t.to; k++) { const l = unit[k] > 0 ? lengthIn(k) : 0; if (l > 0) { long += l; size = Math.max(size, pxAt(k)); } }
      if (!(long > 0)) continue;
      const wider = wideAt(size > 0 ? size : undefined) / width;
      const px = t.sort === 'horo' ? long / 3 : t.sort === 'way' ? long : t.sort === 'wall' ? (size > 0 ? step * t.grows * size : wider * Math.min(13, long)) : (kind === 'E' ? t.gap || 1e9 : step) * t.grows * size, alpha = copyAlpha(px / wider, 4, 13);
      if (!(alpha > 0.02)) continue;
      const strong = eighth(alpha);
      let open = false, skip = false;
      for (let k = t.from + 1; k < t.to; k++) {
        // (what lies beside the picture and is not smeared into it is no part of the line: it ends there)
        if (!(unit[k] > 0 && touches(k))) { if (open) MANY.end(strong); open = false; continue; }
        if (!open) { const far = wayOf(k - 1); if (beside(k - 1)) { wayOf(k); cut(k - 1, k); } else tell(t, k - 1, far); open = true; skip = false; }
        if (beside(k)) { wayOf(k); cut(k, k - 1); MANY.end(strong); open = false; continue; }
        // (every other place of a line that goes far is passed over: beside its smear nobody sees what it lies off its curve)
        if (skip && k + 1 < t.to && unit[k + 1] > 0 && !beside(k + 1)) { skip = false; continue; }
        const far = wayOf(k);
        tell(t, k, far); skip = far > FAST_PX;
      }
      if (open) MANY.end(strong);
      seen.push([t, strong]); tally[t.sort === 'horo' ? 'horos' : t.sort === 'way' ? 'ways' : 'lines']++;
    }
    shutter.layMany(ctx, look);
    if (!arrows) return tally;

    MANY.begin({ width: 1, edge: headEdge, W, H });
    const out = 3 * most, near = (u, v) => u > -out && u < W + out && v > -out && v < H + out, headAt = (u, v, ux, uy, size, bx, by, alpha) => { MANY.head(u, v, ux, uy, size, bx, by, alpha); tally.arrows++; };
    for (const [t, strong] of seen) {
      for (let i = 0, a = t.heads || []; i < a.length; i += 5) {
        // (it lies as the part of the line does that it is on)
        const turn = a[i + 3] < 0 ? -1 : 1, j = turn * a[i + 3], ux = x[j] - x[j - 1], uy = y[j] - y[j - 1], l = Math.sqrt(ux * ux + uy * uy);
        const gap = (l / unit[j]) * a[i + 4];
        // (too near its neighbours even where it stands: not looked at any further, and that are most of them)
        if (!(l > 1e-9 && gap > 0.75 * crowd * APART[0] * most && touches(j))) continue;
        put(kind, G, to, a, i);
        if (!near(s[0], s[1])) continue;
        const far = shutter.straightBack(q, s[0], s[1], back), part = partOfHead(gap, crowd * apartFor(far, most));
        if (part > 0.1) headAt(s[0], s[1], (turn * ux) / l, (turn * uy) / l, part * head, back[0], back[1], strong);
      }
      if (t.sort !== 'horo' && t.sort !== 'way') continue;
      // (a curve about a point at infinity and a step of the plane have their heads where they are at rest, by how long they are on the canvas)
      for (let from = t.from, k = from + 1; k <= t.to; k++) if (k === t.to || !unit[k]) {
        const row = Array.from({ length: k - from }, (_, i) => [x[from + i], y[from + i]]);
        for (const h of polylineArrowPlacements(row, { spacing: COPY.spacing, minLen: 16, edgeMargin: 12 })) if (near(h.x, h.y)) {
          const i = from + h.seg, j = i + 1;
          wayOf(i); wayOf(j); headAt(h.x, h.y, h.ux, h.uy, head, lerp(dx[i], dx[j], h.t), lerp(dy[i], dy[j], h.t), strong);
        }
        from = k;
      }
    }
    shutter.layMany(ctx, look);
    return tally;
  }

  /**
   * Of the copies `list` = [{ centre, near }…] of a turn's mark those that a picture shows, as layLines has lines: [{ i, x, y, px, alpha, dx, dy }…], which of the list, where on the canvas, how large a step of the surface is there, how strong it is and its way back. `least`: as large as this a step is where a copy is drawn at all, px.
   */
  function marksIn(shutter, { list, kind, G, W, H, to, step, least }) {
    if (!turns || turns.list !== list) turns = { list, at: Float64Array.from(list.flatMap(({ centre, near }) => [centre, near[0], near[2]].flatMap((p) => [p[0], p[1], p[2] ?? 1]))), gap: list.map(({ centre, near }) => Math.max(1e-9, gapOf(kind, centre, near[0]))) };
    const { at: P, gap } = turns, pad = 20 + Math.min(400, shutter.stepPx * shutter.steps), out = [];
    for (let i = 0; i < list.length; i++) {
      put(kind, G, to, P, 9 * i); const x = s[0], y = s[1];
      if (!(x > -pad && x < W + pad && y > -pad && y < H + pad)) continue;
      shutter.straightBack(q, x, y, back);
      put(kind, G, to, P, 9 * i + 3); const px = (step * Math.sqrt((s[0] - x) ** 2 + (s[1] - y) ** 2)) / gap[i], alpha = copyAlpha(px, least, 1.8 * least);
      if (alpha > 0.02) out.push({ i, x, y, px, alpha, dx: back[0], dy: back[1] });
    }
    return out;
  }
  /** Hundreds of them painted: `seen`, marksIn, each with its radius R, px; `look`: { order, core, edge, screw(of the list) }. */
  function layMarks(ctx, shutter, seen, { list, kind, G, W, H, to, look: { order, core, edge, screw }, ink }) {
    MANY.begin({ width: 1, edge, W, H });
    for (const { i, x, y, R, alpha, dx, dy } of seen) {
      put(kind, G, to, turns.at, 9 * i + 6); const u = s[0] - x, v = s[1] - y, l = Math.sqrt(u * u + v * v) || 1;
      MANY.mark(x, y, R, u / l, v / l, order, screw(list[i]), core, dx, dy, eighth(alpha));
    }
    shutter.layMany(ctx, { core: ink.image, halo: ink.halo, most: 5, rimmed: 0.6, heads: false });
  }
  return { ready, layLines, marksIn, layMarks };
}
