// pane-shutter.js — the shutter of what the Pattern's pane lays on its own 2D canvas (#c2) over a picture that moves: the names,
// what is chosen, what Cut would do, the ticks across a waist, the numbers of high orders, the cusps' dots, the rim. (Who paints them:
// disc-paint-2d.js, euclid-draw.js, sphere-draw.js.) The picture under them goes through the shutter of the painter that has it, and
// they rode sharp over that.
//
// His note of Sat 26 Dec 2026, 13:41: "I thought there was a shared way of doing motion blur, or why do I keep finding new cases?"
// The shared way is the one of what is lit over the pattern (tc-over.js): how long is exposure.js's to say, how each thing came
// lit-exposure.js's, and smear.js paints it. Here is whether such a shutter is open on the pane's canvas, what the picture before was
// like, and how marks and strokes are handed to it. A painter asks for it by the canvas that it paints (shutterOn), and does so for
// whatever it lays: what asks for none stays sharp over a blur, which is the fault.
//
// They stand sharp where the picture under them does: at rest, while its painter's programs are being made, over a print that has no
// shutter on the chart (plan-pane.js, exposedUnder). And what is painted for another shutter to take is left as it is: the picture of
// the pool, and the marks and names over the Clocks, the Scrolls and Draw on a ball (page-copies.js).

import { openShutter } from './lit-exposure.js';
import { sphereMarkPieces, rotatedAxes } from './sphere-marks.js';
import { badgeOf, isRingOrder } from './marks.js';
import { parseCssColor } from './chain-gl-geom.js';
import { exposedUnder, groundUnder, groundBeside } from './plan-pane.js';
import { GLOBE_ID, UHP_ID } from './chart-ids.js';
import { nowMs } from './browser.js';

/** A step before the last one counts for the soft end of this one when the picture between them is no older than this, ms (tc-over.js has the same). */
const RECENT_MS = 60;
const geomOf = (D, kind) => (kind === 'H' ? D.hypGeom() : kind === 'S' ? D.sphereGeom() : kind === 'E' ? D.euclidGeom() : null);

const openOn = new WeakMap();
/** The shutter (openShutter) of the picture that is being laid on ctx's canvas, or null: it stands sharp there. It is opened when the first asks for it. */
export const shutterOn = (ctx) => openOn.get(ctx.canvas)?.() ?? null;
/** ctx's canvas, which nobody sees, has a shutter open over no picture: what is laid there is laid as in motion, `dpr` pixels to the px, and what that asks for is there when the first motion comes. */
export function rehearseOn(ctx, dpr) {
  const G = { chartId: GLOBE_ID, W: ctx.canvas.width, H: ctx.canvas.height, S: 1, Rpx: 1, cx: 0, cy: 0, originScale: 1 }, shut = openShutter({ kind: 'S', G, was: { ...G, cx: 9 }, motion: { open: 1 / 60, step: 1 / 60, shutter: 2 }, pointAt: () => null, dpr });
  openOn.set(ctx.canvas, () => shut);
}

/**
 * The pane D tells of each picture as it begins to draw it: what it was told to draw (`o`; null: a picture that is none of the pane's own, D.apart) and the motion that its
 * painters go by. → was anything of the picture before laid through its shutter? (Then the canvas is not to be kept as it is.)
 * And D.laidOver() says of the last picture whether anything was laid over it through its shutter (`exposed`), and whether something was laid as it stands though the picture moved, for its painters said that they had not exposed it (`sharp`).
 * Where they had, that is a ghost: pattern-ghost.js counts it.
 */
export function createPaneShutter(D) {
  let last = { kind: '', G: null, at: -Infinity, shut: null, sharp: false };
  D.laidOver = () => ({ sharp: last.sharp, exposed: !!last.shut && last.shut.laid() });
  return (o, motion) => {
    openOn.delete(D.canvas);
    if (!o) return false;
    const { kind } = o, G = geomOf(D, kind), was = last, now = (last = { kind, G, at: nowMs(), shut: null, sharp: false }), moving = !!motion && motion.open > 0;
    const open = () => {
      const { euclidChart } = D, own = exposedUnder({ ...o, euclidChart, underShut: o.underShut ?? (o.over || (o.fluid && !o.underPaint) ? D.underShut?.() : undefined) });
      if (!(own ?? !!D.blurInfo().blurActive)) { now.sharp = own !== false; return null; }
      if (!was.G || was.kind !== kind) return null;
      // (what a hand has zoomed is in the motion, disc.js, withZoomStep, but for the pane of the Commas, which was told of it by itself. A picture that leapt to another size has gone no way: of
      // its chart then only what a hand slides or turns counts, a sheet of the ball and Riemann's sphere)
      const before = o.over || motion.zoomLog ? was.G : { ...G, ox: was.G.ox, oy: was.G.oy, riemannView: was.G.riemannView }, last = now.at - was.at <= RECENT_MS ? was.shut : null;
      const shut = openShutter({
        kind, G, was: before, motion: moving ? { ...motion, X: o.motion ? o.motion.X : null } : { open: D.shutter / 60, step: 1 / 60, shutter: D.shutter },
        pointAt: (x, y) => { const q = D.toPoint(x, y); return q && q.p; },
        before: last ? last.stepPx : 0, held: !!last && last.laid(), ground: groundUnder(o.print, !!o.dark), dpr: D.canvas.width / G.W,
      });
      return shut && Object.assign(shut, { beside: groundBeside(!!o.dark) });
    };
    if (G && (moving || o.over)) openOn.set(D.canvas, () => (now.shut ||= open()));
    return !!was.shut && was.shut.laid();
  };
}

// ---- strokes

/** The places of a row that is an arc and no more: so far may the circle lie beside the way from one to the next, px, and so large, in turns of a radian, may the step be all the same, but no longer than ARC_LONG px. (Between two of them it goes as an arc does: smear.js, layArcs.) */
const ARC_FINE = 0.5, ARC_STEP = 0.07, ARC_LONG = 64;
/**
 * Of a circle round (x, y) that is much larger than the pane the part that comes into it: [the angle where it begins, how far round it goes], all the way round of one that is not so large, or null, for none of it does. The pane is taken for the disc round it and
 * `far` px more, and from the circle's middle that is as wide as this part goes round. (The ball of the inverted plane is 128 times as large as Riemann's sphere, and a zoom of that goes further: with a place every 64 px all the way round it had 6,300 of them and more.)
 */
function partIn({ W, H, far }, x, y, r) {
  const dx = W / 2 - x, dy = H / 2 - y, away = Math.hypot(dx, dy), reach = Math.hypot(W, H) / 2 + far;
  if (r < 2 * reach) return [0, 2 * Math.PI];
  const half = Math.abs(away - r) < reach ? Math.asin(reach / away) : 0;
  return half ? [Math.atan2(dy, dx) - half, 2 * half] : null;
}
/** What `trace` draws, as rows of places: the very way that is stroked at rest, so that its dashes are counted from the same end of it. `fine`: how far a circle may lie beside them, px; `arcs`: a row that is an arc and no more is told as one (`arc`:
 *  smear.js, layArcs, `round`), and where that is the pane, { W, H, far }, a circle much larger than it has the part of it alone that comes no further than `far` px beside it (partIn). */
export function rowsBy(trace, fine = 0.05, arcs = false) {
  const rows = [];
  let row = null;
  const moveTo = (x, y) => { rows.push((row = [[x, y]])); }, on = (x, y) => { if (row) row.push([x, y]); else moveTo(x, y); }, lineTo = (x, y) => { on(x, y); row.arc = 0; };
  trace({
    moveTo, lineTo, closePath: () => { if (row) lineTo(...row[0]); },
    quadraticCurveTo(x1, y1, x, y) { const [x0, y0] = row[row.length - 1]; for (let i = 1; i <= 32; i++) { const t = i / 32, s = 1 - t; lineTo(s * s * x0 + 2 * s * t * x1 + t * t * x, s * s * y0 + 2 * s * t * y1 + t * t * y); } },
    arc(x, y, r, from, end, back = false) {
      const all = 2 * Math.PI, arc = arcs && !row; let by = Math.abs(end - from) >= all ? all : (((back ? from - end : end - from) % all) + all) % all;
      if (arc && arcs.W && by === all && !back) { const part = partIn(arcs, x, y, r); if (!part) return; [from, by] = part; }
      const step = arc ? Math.min(ARC_LONG / r, Math.max(ARC_STEP, Math.sqrt((8 * Math.max(fine, Math.min(ARC_FINE, r / 1000))) / r))) : Math.sqrt((8 * fine) / r), n = Math.max(2, Math.ceil(by / step));
      for (let i = 0; i <= n; i++) { const a = from + ((back ? -1 : 1) * by * i) / n; on(x + r * Math.cos(a), y + r * Math.sin(a)); }
      row.arc = !arc ? 0 : back ? -r : r;
    },
  });
  return rows.filter((r) => r.length > 1);
}
/** Rows of places as rows of vertices that go with no point of the picture: how each came over the step is `back` of it, or `back` itself for all of them. `rim`: they go with the chart (smear.js, fillSmears). */
export const cameBy = (rows, back, rim = false) => rows.map((row) => Object.assign(row.map((at) => Object.assign(at, { back: typeof back === 'function' ? back(at) : back })), { arc: row.arc, rim }));
/**
 * Strokes, `traces` = [(pen) => …, …], each a path. The look: `width` px wide in the ink `core`, in dashes where there is a `dash`, and under it a line `edge` px wider in the ink `halo`. `from`: the place [x, y] that a straight one is laid out from, its
 * ends always as far from it.
 * At rest one after another; over a picture in motion all of them through its shutter.
 */
export function strokeBy(ctx, traces, { width, edge = 0, dash = [], from = null, core, halo = core }) {
  const shut = shutterOn(ctx);
  if (shut) { shut.stroke(ctx, traces.flatMap((trace) => rowsBy(trace)), { width, edge, dash: dash.length ? dash : null, from, core, halo }); return; }
  for (const trace of traces) {
    ctx.beginPath(); trace(ctx);
    if (edge > 0) { ctx.lineWidth = width + edge; ctx.strokeStyle = halo; ctx.stroke(); }
    ctx.setLineDash(dash); ctx.lineWidth = width; ctx.strokeStyle = core; ctx.stroke();
    ctx.setLineDash([]);
  }
}

/** The shutter that is open on ctx's canvas, where the chart itself went since the picture before: a hand zooms. (The half-plane's rim is at the foot of the window or below it at every zoom.) */
export function chartWent(ctx) {
  const shut = shutterOn(ctx), { kind, G, was } = shut || {};
  // (past 16 times, and in the picture that comes out of there, a chart's middle and radius say nothing of it, and the place does that the zoom left where it was: disc.js, hypGeom)
  if (shut && (G.came || G.deep || was.deep)) return G.came ? shut : null;
  return shut && !(kind === 'H' && G.chartId === UHP_ID) && Math.hypot(was.cx - G.cx, was.cy - G.cy) + Math.abs(was.Rpx - G.Rpx) > 0.5 ? shut : null;
}
/** What goes with the chart, and with no point of the picture: the rim and what is on it, `trace`, in one ink. (It lies at the edge of the picture, on the page's own ground, and not on the print's.) */
export function strokeWithChart(ctx, trace, width, ink) {
  const shut = chartWent(ctx);
  if (!shut) { ctx.beginPath(); trace(ctx); ctx.lineWidth = width; ctx.strokeStyle = ink; ctx.stroke(); return; }
  const { G, was } = shut, { came, W, H } = G, k = came ? came.by : was.Rpx / G.Rpx, [now, then] = came ? [[came.x, came.y], [came.x, came.y]] : [[G.cx, G.cy], [was.cx, was.cy]];
  const back = ([x, y]) => [then[0] + k * (x - now[0]) - x, then[1] + k * (y - now[1]) - y];
  // (what is so far beside the pane now was not in it while the shutter was open: a place there went as far as the pane's own corners do, and a little further for each px that it is further out)
  const way = shut.steps * Math.max(...[[0, 0], [W, 0], [0, H], [W, H]].map((p) => Math.hypot(...back(p)))), far = 2 * ARC_LONG + way / Math.max(0.25, 1 - shut.steps * Math.abs(1 - k));
  shut.stroke(ctx, cameBy(rowsBy(trace, 0.05, { W, H, far }), back, true), { width, core: ink, ground: shut.beside });
}

// ---- marks

/** So many marks or rings of one look go through the shutter in their shape in a picture, the largest of them: towards a rim they are specks by the hundred, side by side. One that reaches no further than SPECK_PX from its middle is
 *  a speck too, unless it is of the FEW largest or the picture goes less than SLOW_PX, where one sees its shape: then one of half that size is. Of the glows round chosen ones more do (MOST_GLOWS): a small one is a single piece, and as a speck
 *  a yellow dot lay over a long thin mark, on the projective disc from the 25th on. */
const MOST_MARKS = 24, MOST_GLOWS = 60, FEW = 6, SPECK_PX = 5, SLOW_PX = 6;
/** Those of the list that keep their shape; `more`: how much further each reaches than its r tells. */
function inShape(list, more, { stepPx, steps }, most = MOST_MARKS) {
  const all = list.filter((m) => m.r > SPECK_PX / 2 - more).sort((a, b) => b.r - a.r), seen = stepPx * steps < SLOW_PX ? all.length : all.filter((m) => m.r > SPECK_PX - more).length;
  return new Set(all.slice(0, Math.min(most, Math.max(FEW, seen))));
}
/** So many rows are enough of each where they are many (lit-exposure.js, shapes). */
const rowsOf = (n) => (n > 8 ? 6 : 11);
/** How light the glow of what is chosen is. */
export const GLOW_LIGHT = 0.7;
/** An ink at a part `k` of its strength. */
export function inkAt(css, k) { const [r, g, b, a] = parseCssColor(css, [0.5, 0.5, 0.5, 1]); return `rgba(${Math.round(255 * r)},${Math.round(255 * g)},${Math.round(255 * b)},${a * k})`; }
/** The vertex (lit-exposure.js) that a mark goes with: `v`, its own, or the copy's that it is of. */
const vertexOf = (m) => m.v || [m.x, m.y, [m.c.p[0], m.c.p[1], m.c.p[2] ?? 1]];
/** A dot that has as much in it as the mark of the order 2, 3 or 4 has a radius so many times that mark's (marks.js, markShape); the others are as large as a dot. */
const AS_DOT = { 2: 0.71, 3: 0.8, 4: 0.86 }, asDot = (is) => (is && AS_DOT[is.n]) || 1;
/**
 * Marks of one look, [{ c, x, y, r, alpha }…], `c` the copy that a mark is of (its point is c.p), each as its smear. The look: `core`, its ink; round it an `edge` px wide of the ink `halo`, both sides together, or a line of that ink
 * `pen` px wide on its outline; `ground`: how light it is under them, where they lie on something else than the print's own ground. `shapeOf(mark)`: the order it shows and how it is turned, { n, turn }, or how it is laid down, { n, axes } (sphere-marks.js), null for a dot. → those that stand, to be laid as at rest.
 */
export function smearMarks(ctx, list, { edge = 0, pen = 0, core, halo = core, ground }, shapeOf = () => null) {
  const shut = list.length ? shutterOn(ctx) : null;
  if (!shut) return list;
  const most = inShape(list, (edge + pen) / 2, shut), things = [...most].map((m) => {
    const is = shapeOf(m), { x, y } = m, r = m.r - pen / 2;
    return { m, v: vertexOf(m), alpha: m.alpha, ...(is ? { polys: () => sphereMarkPieces(is.n, x, y, r, is.axes || rotatedAxes(is.turn)) } : { dot: { x, y, r } }) };
  });
  const wide = edge + 2 * pen, few = shut.specks(ctx, list.filter((m) => !most.has(m)).map((m) => ({ m, v: vertexOf(m), r: (m.r - pen / 2) * asDot(shapeOf(m)), alpha: m.alpha })), { edge: wide, core, halo, ground });
  return [...few, ...shut.shapes(ctx, things, { edge: wide, rows: rowsOf(things.length), core, halo, ground })].map((t) => t.m);
}
/** A middle that reaches no further than this to its sides, px, is not seen through a glow in motion. */
const LEAST_FREE = 1.8;
/** The band `width` px wide along the outline of the mark of an order, round at its corners as a stroke is: a convex piece to each side, or one for all of it where next to nothing is left free in its middle. `fine`: with a point to every 30 degrees of the round, and not to 60. */
function bandOf({ n, turn, axes }, { x, y, r }, width, fine) {
  const [poly] = sphereMarkPieces(n, x, y, r, axes || rotatedAxes(turn)), next = (i) => (i + 1) % poly.length, half = width / 2;
  // (each side: its own way, a unit vector, the one out of the mark, and how far it is from the middle)
  const sides = poly.map(([a, b], i) => {
    const [c, d] = poly[next(i)], l = Math.hypot(c - a, d - b) || 1, ux = (c - a) / l, uy = (d - b) / l, deep = (a - x) * uy - (b - y) * ux;
    return { ux, uy, ox: Math.sign(deep) * uy, oy: -Math.sign(deep) * ux, deep: Math.abs(deep) };
  }), deep = Math.min(...sides.map((s) => s.deep)), free = 1 - half / deep;
  /** The round of a corner, from the one side to the next. */
  const corner = (i) => {
    const [a, b] = poly[next(i)], s = sides[i], t = sides[next(i)], turn = Math.atan2(s.ox * t.oy - s.oy * t.ox, s.ox * t.ox + s.oy * t.oy), n = Math.max(1, Math.ceil(Math.abs(turn) / (fine ? 0.53 : 1.06)));
    return Array.from({ length: n + 1 }, (_, j) => { const c = half * Math.cos((turn * j) / n), d = half * Math.sin((turn * j) / n); return [a + c * s.ox - d * s.oy, b + c * s.oy + d * s.ox]; });
  };
  if (!(free * deep > LEAST_FREE)) return [poly.flatMap((_, i) => corner(i))];
  // (a piece reaches a little over the one after it: side by side there would be a line between them)
  const inner = ([a, b]) => [x + free * (a - x), y + free * (b - y)], over = ([a, b], { ux, uy }) => [a + 0.4 * ux, b + 0.4 * uy];
  return poly.map(([a, b], i) => { const all = corner(i), s = sides[i]; return [[a + half * s.ox, b + half * s.oy], ...all.slice(0, -1), over(all[all.length - 1], sides[next(i)]), over(inner(poly[next(i)]), sides[next(i)]), inner([a, b])]; });
}
/** Lines round marks as smearMarks has them, `width` px wide, or each as wide as its own mark has it, `glow`, and along their outlines: the glow of what is chosen, through whose middle one sees what is under it. */
export function smearRings(ctx, list, { width = 0, core }, shapeOf = () => null) {
  const shut = list.length ? shutterOn(ctx) : null;
  if (!shut) return list;
  // (one that goes further than it is large covers a place beside its way for as long as there is of it there: smear.js, smearOfDot. A slower one is a line that goes round)
  const wideOf = (m) => m.glow ?? width, most = inShape(list, list.reduce((w, m) => Math.max(w, wideOf(m)), 0) / 2, shut, MOST_GLOWS), went = new Set(), sets = [], things = [];
  for (const m of most) {
    const is = shapeOf(m), width = wideOf(m);
    if (is) { went.add(m); things.push({ m, v: vertexOf(m), alpha: m.alpha, ...(isRingOrder(is.n) ? { dot: { x: m.x, y: m.y, r: m.r + width / 2 } } : { polys: () => bandOf(is, m, width, most.size <= 8) }) }); continue; }
    const v = vertexOf(m), back = shut.oneBack(v), r = m.r + width / 2, far = back ? Math.hypot(...back) * shut.steps : 0;
    // (as `shapes` has it: the ring and the mark in it are laid by one drawing, or both stand)
    if (far < shut.goes) continue;
    went.add(m);
    if (far > 2 * r) things.push({ m, v, alpha: m.alpha, dot: { x: m.x, y: m.y, r, hole: Math.max(0, m.r - width / 2) } });
    else sets.push({ m, width, alpha: m.alpha, rows: cameBy(rowsBy((pen) => pen.arc(m.x, m.y, m.r, 0, 2 * Math.PI), 0.08, true), back) });
  }
  const gone = [...shut.shapes(ctx, things, { edge: 0, rows: rowsOf(things.length), core, halo: core })];
  for (const width of new Set(sets.map((t) => t.width))) gone.push(...shut.lines(ctx, sets.filter((t) => t.width === width), { width, edge: 0, core, halo: core, stands: 0 }));
  for (const { m } of gone) went.delete(m);
  // (a smaller one has next to nothing in it: a speck, as much of one as it is filled)
  const specks = list.filter((m) => !most.has(m)).map((m) => { const own = m.r * asDot(shapeOf(m)), width = wideOf(m), r = own + width / 2; return { m, v: vertexOf(m), r, alpha: m.alpha * Math.min(1, (2 * own * width) / (r * r)) }; });
  return [...list.filter((m) => most.has(m) && !went.has(m)), ...shut.specks(ctx, specks, { core }).map((t) => t.m)];
}
/** The glow of those that stand, `pathOf(marks)` their outlines: the marks whose glow is as wide are stroked as one. */
export function strokeGlows(ctx, list, ink, pathOf) {
  for (const wide of new Set(list.map((m) => m.glow))) { ctx.strokeStyle = ink; ctx.lineWidth = wide; ctx.stroke(pathOf(list.filter((m) => m.glow === wide))); }
}
/** … of rings: a circle to each. */
export function ringsPath(list) {
  const path = new Path2D();
  for (const { x, y, r } of list) { path.moveTo(x + r, y); path.arc(x, y, r, 0, 2 * Math.PI); }
  return path;
}
/** The rings with a number in them, `n`, of the orders from ten on (marks.js, markBadge), in the ink `ink` on the ground's: a plate with a word, and the ring on its edge. */
export function smearBadges(ctx, list, ink, ground) {
  const shut = list.length ? shutterOn(ctx) : null;
  if (!shut) return list;
  const things = list.map((m) => {
    const { label, r, pen, font } = badgeOf(m.n, m.r);
    return { m, r, pen, v: vertexOf(m), alpha: m.alpha, dot: { x: m.x, y: m.y, r }, word: { text: label, x: m.x, y: m.y + 0.45, wide: 2 * r, color: ink, font } };
  });
  // (what stands under it is the print's colour there, and not the ground between)
  const stand = new Set(shut.shapes(ctx, things, { edge: 0, core: ground, halo: ground, ground: 0.4 }).map((t) => t.m));
  for (const { m, r, pen, v } of things) if (!stand.has(m)) smearRings(ctx, [{ ...m, v, r, glow: pen }], { core: ink });
  return [...stand];
}
