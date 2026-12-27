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
import { badgeOf } from './marks.js';
import { parseCssColor } from './chain-gl-geom.js';
import { exposedUnder, groundUnder } from './plan-pane.js';
import { UHP_ID } from './chart-ids.js';
import { nowMs } from './browser.js';

/** A step before the last one counts for the soft end of this one when the picture between them is no older than this, ms (tc-over.js has the same). */
const RECENT_MS = 60;
const geomOf = (D, kind) => (kind === 'H' ? D.hypGeom() : kind === 'S' ? D.sphereGeom() : kind === 'E' ? D.euclidGeom() : null);

const openOn = new WeakMap();
/** The shutter (openShutter) of the picture that is being laid on ctx's canvas, or null: it stands sharp there. It is opened when the first asks for it. */
export const shutterOn = (ctx) => openOn.get(ctx.canvas)?.() ?? null;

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
      const before = o.over || motion.zoomLog ? was.G : { ...G, ox: was.G.ox, oy: was.G.oy, riemannView: was.G.riemannView };
      return openShutter({
        kind, G, was: before, motion: moving ? { ...motion, X: o.motion ? o.motion.X : null } : { open: D.shutter / 60, step: 1 / 60, shutter: D.shutter },
        pointAt: (x, y) => { const q = D.toPoint(x, y); return q && q.p; },
        before: now.at - was.at <= RECENT_MS && was.shut ? was.shut.stepPx : 0, ground: groundUnder(o.print, !!o.dark), dpr: D.canvas.width / G.W,
      });
    };
    if (G && (moving || o.over)) openOn.set(D.canvas, () => (now.shut ||= open()));
    return !!was.shut && was.shut.laid();
  };
}

// ---- strokes

/** What `trace` draws, as rows of places: the very way that is stroked at rest, so that its dashes are counted from the same end of it. `fine`: how far a circle may lie beside them, px. */
export function rowsBy(trace, fine = 0.05) {
  const rows = [];
  let row = null;
  const moveTo = (x, y) => { rows.push((row = [[x, y]])); }, lineTo = (x, y) => { if (row) row.push([x, y]); else moveTo(x, y); };
  trace({
    moveTo, lineTo, closePath: () => { if (row) lineTo(...row[0]); },
    quadraticCurveTo(x1, y1, x, y) { const [x0, y0] = row[row.length - 1]; for (let i = 1; i <= 32; i++) { const t = i / 32, s = 1 - t; lineTo(s * s * x0 + 2 * s * t * x1 + t * t * x, s * s * y0 + 2 * s * t * y1 + t * t * y); } },
    arc(x, y, r, from, end, back = false) {
      const all = 2 * Math.PI, by = Math.abs(end - from) >= all ? all : (((back ? from - end : end - from) % all) + all) % all, n = Math.max(2, Math.ceil(by / Math.sqrt((8 * fine) / r)));
      for (let i = 0; i <= n; i++) { const a = from + ((back ? -1 : 1) * by * i) / n; lineTo(x + r * Math.cos(a), y + r * Math.sin(a)); }
    },
  });
  return rows.filter((r) => r.length > 1);
}
/** Rows of places as rows of vertices that go with no point of the picture: how each came over the step is `back` of it, or `back` itself for all of them. */
export const cameBy = (rows, back) => rows.map((row) => row.map((at) => Object.assign(at, { back: typeof back === 'function' ? back(at) : back })));
/**
 * Strokes, `traces` = [(pen) => …, …], each a path. The look: `width` px wide in the ink `core`, in dashes where there is a `dash`, and under it a line `edge` px wider in the ink `halo`.
 * At rest one after another; over a picture in motion all of them through its shutter.
 */
export function strokeBy(ctx, traces, { width, edge = 0, dash = [], core, halo = core }) {
  const shut = shutterOn(ctx);
  if (shut) { shut.stroke(ctx, traces.flatMap((trace) => rowsBy(trace)), { width, edge, dash: dash.length ? dash : null, core, halo }); return; }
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
  return shut && !(kind === 'H' && G.chartId === UHP_ID) && Math.hypot(was.cx - G.cx, was.cy - G.cy) + Math.abs(was.Rpx - G.Rpx) > 0.5 ? shut : null;
}
/** What goes with the chart, and with no point of the picture: the rim and what is on it, `trace`, in one ink. */
export function strokeWithChart(ctx, trace, width, ink) {
  const shut = chartWent(ctx);
  if (!shut) { ctx.beginPath(); trace(ctx); ctx.lineWidth = width; ctx.strokeStyle = ink; ctx.stroke(); return; }
  const { G, was } = shut, k = was.Rpx / G.Rpx;
  shut.stroke(ctx, cameBy(rowsBy(trace), ([x, y]) => [was.cx + k * (x - G.cx) - x, was.cy + k * (y - G.cy) - y]), { width, core: ink });
}

// ---- marks

/** So many marks or rings of one look go through the shutter in their shape in a picture, the largest of them: towards a rim they are specks by the hundred, side by side. And one that reaches no further than SPECK_PX from its
 *  middle is a speck in any case, or, in a picture that goes less than SLOW_PX, no further than half of that. */
const MOST_MARKS = 24, SPECK_PX = 5, SLOW_PX = 6;
/** Those of the list that keep their shape; `more`: how much further each reaches than its r tells. */
function inShape(list, more, { stepPx, steps }) {
  const least = (stepPx * steps < SLOW_PX ? 0.5 : 1) * SPECK_PX - more, all = list.filter((m) => m.r > least);
  return new Set(all.length > MOST_MARKS ? all.sort((a, b) => b.r - a.r).slice(0, MOST_MARKS) : all);
}
/** An ink at a part `k` of its strength. */
export function inkAt(css, k) { const [r, g, b, a] = parseCssColor(css, [0.5, 0.5, 0.5, 1]); return `rgba(${Math.round(255 * r)},${Math.round(255 * g)},${Math.round(255 * b)},${a * k})`; }
/** The vertex (lit-exposure.js) that a mark goes with: `v`, its own, or the copy's that it is of. */
const vertexOf = (m) => m.v || [m.x, m.y, [m.c.p[0], m.c.p[1], m.c.p[2] ?? 1]];
/**
 * Marks of one look, [{ c, x, y, r, alpha }…], `c` the copy that a mark is of (its point is c.p), each as its smear. The look: `core`, its ink; round it an `edge` px wide of the ink `halo`, both sides together, or a line of that ink
 * `pen` px wide on its outline. `shapeOf(mark)`: the order it shows and how it is turned, { n, turn }, null for a dot. → those that stand, to be laid as at rest.
 */
export function smearMarks(ctx, list, { edge = 0, pen = 0, core, halo = core }, shapeOf = () => null) {
  const shut = list.length ? shutterOn(ctx) : null;
  if (!shut) return list;
  const most = inShape(list, (edge + pen) / 2, shut), things = [...most].map((m) => {
    const is = shapeOf(m), { x, y } = m, r = m.r - pen / 2;
    return { m, v: vertexOf(m), alpha: m.alpha, ...(is ? { polys: () => sphereMarkPieces(is.n, x, y, r, rotatedAxes(is.turn)) } : { dot: { x, y, r } }) };
  });
  const wide = edge + 2 * pen, few = shut.specks(ctx, list.filter((m) => !most.has(m)).map((m) => ({ m, v: vertexOf(m), r: m.r - pen / 2, alpha: m.alpha })), { edge: wide, core, halo });
  return [...few, ...shut.shapes(ctx, things, { edge: wide, core, halo })].map((t) => t.m);
}
/** Rings round marks as smearMarks has them, their line `width` px wide. */
export function smearRings(ctx, list, { width, core }) {
  const shut = list.length ? shutterOn(ctx) : null;
  if (!shut) return list;
  // (one that goes further than it is large covers a place beside its way for as long as there is of it there: smear.js, smearOfDot. A slower one is a line that goes round)
  const most = inShape(list, width / 2, shut), went = new Set(), sets = [], things = [];
  for (const m of most) {
    const v = vertexOf(m), back = shut.oneBack(v), r = m.r + width / 2;
    if (!back) continue;
    went.add(m);
    if (Math.hypot(...back) * shut.steps > 2 * r) things.push({ m, v, alpha: m.alpha, dot: { x: m.x, y: m.y, r, hole: Math.max(0, m.r - width / 2) } });
    else sets.push({ m, alpha: m.alpha, rows: cameBy(rowsBy((pen) => pen.arc(m.x, m.y, m.r, 0, 2 * Math.PI), 0.08), back) });
  }
  for (const { m } of [...shut.shapes(ctx, things, { edge: 0, core, halo: core }), ...shut.lines(ctx, sets, { width, edge: 0, core, halo: core })]) went.delete(m);
  // (a smaller one has next to nothing in it: a speck, as much of one as it is filled)
  const specks = list.filter((m) => !most.has(m)).map((m) => { const r = m.r + width / 2; return { m, v: vertexOf(m), r, alpha: m.alpha * Math.min(1, (2 * m.r * width) / (r * r)) }; });
  return [...list.filter((m) => most.has(m) && !went.has(m)), ...shut.specks(ctx, specks, { core }).map((t) => t.m)];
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
  for (const { m, r, pen, v } of things) if (!stand.has(m)) smearRings(ctx, [{ ...m, v, r }], { width: pen, core: ink });
  return [...stand];
}
