// smear-many.js — lines in motion by the hundred, the arrowheads on them, and marks, each as its smear (smear.js): the copies of a mirror, a glide, a slide or a turn that is lit over the pattern (lit-copies.js), and of a
// line that is chosen in the pane (lit-exposure.js, lines).
//
// The same average of light as smear.js paints, made for a millisecond of the page's thread. Until Mon 28 Dec 2026 each of them went through smear.js by itself, as some hundred objects and at five heights and more: the lit glide of ∗642
// took 60 ms a picture and had 190,000 corners, most of them those of its dashes. Two things are otherwise here.
//   - What goes no further than SLOW_PX still looks as it does at rest. The pen draws it, as it does then, where it stood in the middle of its way: once for each height of its smear, as wide as it covered beside itself for so long. All that
//     are as strong and go about as far are one path, which is told to the canvas once, and the pen makes the dashes.
//   - What goes farther is outlines, at no more heights than an eye tells apart: a line that goes twenty times as far as it is wide is so faint that two or three do. One that goes farther everywhere than it and its dark edge are wide has both in one ink.
//
// And no outline is closed: a fill closes it, and closePath() has Chrome look over all that the path holds by then (Path::BoundingRect), so that the two thousand outlines of a height took longer than everything else.
//
// The things of a picture are told one after another: begin(), then for each line its vertices in order, vertex(), and end(), or a head() or a mark(); lay() paints all that were told. Their numbers lie in flat arrays, which grow and stay: nothing is made for a line.

import { heightAt, heightsOf, covered, laidFor, styleOver, partOf, reachAt, SLOW_PX, PEN_REACH } from './smear.js';
import { clamp, lerp } from './gl-math.js';
import { arrowHeadPath, arrowHeadHalves, turnTails } from './marks.js';
import { sphereMarkPieces } from './sphere-marks.js';

/** For how much of the time a line's dark edge is there at the least where it is laid beside it; and in one ink with the line it is there for no more than UNDER_MOST. */
const EDGE_FROM = 0.3, UNDER_MOST = 0.35;
/** A line that is exposed over less than STANDS_PX across itself stands; one that leaves its own curve by no more than ITSELF_PX goes along itself; one shorter than SHORT_PX that goes about as far everywhere is laid so. (As lit-exposure.js has them.) */
const STANDS_PX = 0.35, ITSELF_PX = 0.7, SHORT_PX = 60;
/** For the pen those go alike that go as far to FAR_STEP px and whose dashes go as far along them to RUN_STEP; or that are wider than the line, by as much to WIDE_STEP, and go as far to WIDE_FAR. */
const FAR_STEP = 0.6, RUN_STEP = 1.5, WIDE_STEP = 1, WIDE_FAR = 2.4;

/** How long (x, y) is. (Math.hypot, which minds numbers too large to be squared, takes ten times as long.) */
const longOf = (x, y) => Math.sqrt(x * x + y * y);
const arrays = (...names) => Object.fromEntries(names.map((k) => [k, new Float64Array(512)]));
/** The vertices of the line that is being told; the places of all that are laid as outlines (smear.js has what a place is). */
const V = arrays('x', 'y', 'dx', 'dy', 'h', 'tx', 'ty', 'along', 'across', 'bent', 'least', 'go'), P = arrays('x', 'y', 'nx', 'ny', 'go', 'h', 'q', 'H', 'Q', 'dx', 'dy');
const grown = (S) => { for (const k of Object.keys(S)) { const a = new Float64Array(2 * S[k].length); a.set(S[k]); S[k] = a; } };
/** How the things of a sort are laid: a line that has a place where it hardly goes, with its dark edge by itself; one that goes farther everywhere, and one that goes far; an arrowhead or a mark. */
const BRIGHT = 0, FAINT = 1, FAINTER = 2, SMALL = 3;

let look = null, m = 0, n = 0, things = [], pens = new Map(), small = new Map();
/** The lines of a look: how wide they are, their dark edge (both sides together) and how large the picture is, px; `dash`: [a dash, a gap], px, or null. One that goes less than `stands` px is drawn as at rest: by whoever tells it (end), or with 0 by the pen here. */
export function begin({ width, edge = 0, dash = null, stands = STANDS_PX, W, H }) {
  look = { width, edge, lap: dash ? dash[0] + dash[1] : 0, share: dash ? (dash[0] + 2 * PEN_REACH * width) / (dash[0] + dash[1]) : 1, stands, W, H, long: 0 }; m = 0; n = 0; things = []; pens = new Map(); small = new Map();
}
/** A vertex of the line: where it is, its way back while the shutter was open, and how far the line reaches to either side of it, px. */
export function vertex(x, y, dx, dy, h = look.width / 2) {
  if (m === V.x.length) grown(V);
  V.x[m] = x; V.y[m] = y; V.dx[m] = dx; V.dy[m] = dy; V.h[m] = h; m++;
}
function place(x, y, nx, ny, go, h, dx, dy) {
  if (n === P.x.length) grown(P);
  // (the dark edge: what the line hides of it where it stands is seen where it goes farther than it is wide. lit-exposure.js, lineOf)
  const H = h + look.edge / 2 - h * clamp(Math.abs(go) / (2 * h + look.edge) - 1, 0, 1);
  P.x[n] = x; P.y[n] = y; P.nx[n] = nx; P.ny[n] = ny; P.go[n] = go; P.h[n] = h; P.q[n] = partOf(h, go); P.H[n] = H; P.Q[n] = partOf(H, go); P.dx[n] = dx; P.dy[n] = dy; n++;
}

/**
 * How each vertex lies along the line and goes, along it and across, and by how much of that it only follows the line's own bend (lit-exposure.js, lineOf, has the reasons). → how far the line goes, px: across itself, or along itself where an end of it is in
 * the picture.
 */
function goes() {
  const { x, y, dx, dy, h, tx, ty, along, across, bent, least, go } = V, last = m - 1;
  let long = 0, itself = true, most = 0, slip = 0;
  for (let k = 1; k < m; k++) long += longOf(x[k] - x[k - 1], y[k] - y[k - 1]);
  for (let k = 0; k < m; k++) {
    const a = k ? k - 1 : 0, b = k < last ? k + 1 : last, c = clamp(k, 1, last - 1);
    let ux = x[b] - x[a], uy = y[b] - y[a], bend = 0;
    const l = longOf(ux, uy) || 1;
    ux /= l; uy /= l;
    if (last > 1) {
      const px = x[c] - x[c - 1], py = y[c] - y[c - 1], qx = x[c + 1] - x[c], qy = y[c + 1] - y[c];
      bend = (2 * Math.atan2(px * qy - py * qx, px * qx + py * qy)) / (longOf(px, py) + longOf(qx, qy) || 1);
    }
    // (at an end the way to its neighbour is by half of the bend between them off the line's own)
    if (k === 0 || k === last) { const s = ((k ? 1 : -1) * bend * l) / 2, r = 1 / longOf(1, s), vx = r * (ux - s * uy); uy = r * (uy + s * ux); ux = vx; }
    tx[k] = ux; ty[k] = uy; along[k] = dx[k] * ux + dy[k] * uy; across[k] = dy[k] * ux - dx[k] * uy;
    bent[k] = (bend * along[k] * along[k]) / 2; least[k] = Math.abs(along[k]) * Math.max(0, Math.sqrt(2 * h[k] * Math.abs(bend)) / 2 - (2 * h[k]) / long);
    if (!(Math.abs(across[k] - bent[k]) < ITSELF_PX + 0.3 * Math.abs(across[k]))) itself = false;
  }
  const round = longOf(x[0] - x[last], y[0] - y[last]) < 4, seen = (k) => x[k] > 0 && x[k] < look.W && y[k] > 0 && y[k] < look.H;
  for (let k = 0; k < m; k++) {
    go[k] = itself ? across[k] - bent[k] : (across[k] < 0 ? -1 : 1) * Math.max(Math.abs(across[k]), least[k]);
    if (itself) least[k] = 0;
    most = Math.max(most, Math.abs(go[k]));
    if ((k === 0 || k === last) && !round && seen(k)) slip = Math.max(slip, Math.abs(along[k]));
  }
  look.long = long;
  return Math.max(most, slip);
}
/** The line is told: `alpha`, how strong it is. false: it stands, and is to be drawn as at rest. */
export function end(alpha) {
  const far = m > 1 ? goes() : -1;
  if (far >= look.stands) { if (far < SLOW_PX) byPen(alpha); else byPlaces(alpha, far); }
  m = 0;
  return far >= look.stands;
}

// ---- what goes slowly

/** The pen's path for what is so strong, goes so far, is so much wider than the line and has dashes that go so far along it. */
function penOf(paths, alpha, far, more = 0, run = 0) {
  const w = Math.round(more / WIDE_STEP), by = w ? WIDE_FAR : FAR_STEP, f = Math.round(far / by), r = w ? 0 : Math.round(run / RUN_STEP), key = 65536 * Math.round(64 * alpha) + 1024 * r + 32 * f + w;
  let p = paths.get(key);
  if (!p) paths.set(key, (p = { path: new Path2D(), alpha, far: f * by, by, more: w * WIDE_STEP, run: r * RUN_STEP }));
  return p;
}
/** How far along the line, from its beginning at (ax, ay), it passes the middle of the window, px. */
function footAt(ax, ay) {
  const { x, y, dx, dy } = V, { W, H } = look;
  let best = Infinity, foot = 0, run = 0;
  for (let k = 1; k < m; k++) {
    const bx = x[k] + dx[k] / 2, by = y[k] + dy[k] / 2, ux = bx - ax, uy = by - ay, l = longOf(ux, uy), t = l > 0 ? clamp(((W / 2 - ax) * ux + (H / 2 - ay) * uy) / (l * l), 0, 1) : 0, d = longOf(W / 2 - ax - t * ux, H / 2 - ay - t * uy);
    if (d < best) { best = d; foot = run + t * l; }
    run += l; ax = bx; ay = by;
  }
  return foot;
}
/** The line goes into the paths of those that are like it. A dashed one goes from one path to another where a dash begins; and one that is wider than its look has no dashes. */
function byPen(alpha) {
  const { x, y, dx, dy, h, go, along } = V, last = m - 1, { width, lap, W, H } = look;
  let ax = x[0] + dx[0] / 2, ay = y[0] + dy[0] / 2, run = 0, p = null;
  // (at rest a dash begins where a line passes the middle of the window that begins beyond it: tc-over.js, dashRow)
  if (lap && !(ax > 0 && ax < W && ay > 0 && ay < H)) run = -(footAt(ax, ay) % lap);
  for (let k = 1; k <= last; k++) {
    let bx = x[k] + dx[k] / 2, by = y[k] + dy[k] / 2, l = longOf(bx - ax, by - ay) || 1e-9;
    const far = Math.abs(go[k - 1] + go[k]) / 2, more = h[k - 1] + h[k] - width, runs = lap ? Math.abs(along[k - 1] + along[k]) / 2 : 0;
    // (a round pen reaches beyond the two ends of an undashed one)
    const over = lap ? 0 : (PEN_REACH * width) / l;
    if (over && k === 1) { ax -= over * (bx - ax); ay -= over * (by - ay); }
    if (over && k === last) { bx += over * (bx - ax); by += over * (by - ay); }
    if (run < 0) { if (run + l <= 0) { run += l; ax = bx; ay = by; continue; } const t = -run / l; ax += t * (bx - ax); ay += t * (by - ay); l += run; run = 0; }
    if (!p) { p = penOf(pens, alpha, far, more, runs); p.path.moveTo(ax, ay); } else if (Math.abs(far - p.far) > p.by || Math.abs(more - p.more) > WIDE_STEP || (more < WIDE_STEP / 2) !== !p.more || Math.abs(runs - p.run) > RUN_STEP) {
      const s = lap && !p.more ? Math.ceil(run / lap - 1e-9) * lap - run : 0;
      if (s < l) { const cx = ax + (s / l) * (bx - ax), cy = ay + (s / l) * (by - ay); if (s > 0) p.path.lineTo(cx, cy); p = penOf(pens, alpha, far, more, runs); p.path.moveTo(cx, cy); }
    }
    p.path.lineTo(bx, by);
    run += l; ax = bx; ay = by;
  }
}
/**
 * Strokes along the paths of `list`, in one ink, at each height of their smears as wide as what they are of covered beside itself for so long (smear.js, putPlace). `under`: the ink that lies under it all along, where it does.
 * `alone`: nothing else is on the canvas yet. At rest all copies of one strength are one path, and where two of them cross they are as light as either. Here they are several paths: so each takes away what the others have laid where it lies, the paler and wider ones first. (Without that a yellow dot came up
 * at every corner of the mirrors as the picture began to move.)
 */
function strokes(ctx, list, width, dash, { rgb, own, ground, soft, dpr }, under, alone) {
  const cap = ctx.lineCap, long = dash ? dash[0] + 2 * PEN_REACH * width : 0, lap = dash ? dash[0] + dash[1] : 0;
  ctx.lineCap = 'butt';
  for (const { path, alpha, far, more, run } of list) {
    const wide = width + more, q = partOf(wide / 2, far), top = covered(soft, wide / Math.max(1e-9, far)), dark = under && { ...under, own: under.own * alpha, part: 1e9, most: 1 };
    const heights = heightsOf(rgb, own * alpha, ground, Math.min(4, (more ? 2 : 1) + Math.ceil(Math.max(far, run))), top, top > 0.99 ? [1] : [], dark);
    let first = alone;
    for (const { e, f, style } of heights) {
      // (what is wider than the line is a row of arrowheads that crowd: it has less and less in it towards its sides)
      const height = heightAt(soft, e), w = (more ? 1.35 - 0.7 * e : 1) * wide + 2 * far * reachAt(height, q) - (2 * heights.hair / dpr) * Math.max(0, 1 - 0.5 * dpr * far);
      if (!(f > 0 && w > 0 && (1 - height.from ** 2) * wide >= height.from ** 2 * far)) continue;
      // (a dash is as much longer or shorter as it covered along the line for so long)
      if (dash) { const l = more ? lap : long + 2 * run * reachAt(height, partOf(long / 2, run)); ctx.setLineDash(l < lap ? [l, lap - l] : []); ctx.lineDashOffset = (l - dash[0]) / 2; }
      ctx.lineWidth = w;
      if (first) { ctx.globalCompositeOperation = 'destination-out'; ctx.globalAlpha = 1; ctx.stroke(path); ctx.globalCompositeOperation = 'source-over'; first = false; }
      ctx.strokeStyle = style; ctx.globalAlpha = f; ctx.stroke(path);
    }
  }
  ctx.setLineDash([]); ctx.lineDashOffset = 0; ctx.lineCap = cap; ctx.globalAlpha = 1;
}

// ---- what goes far

function byPlaces(alpha, far) {
  const { x, y, dx, dy, h, tx, ty, least, go } = V, from = n, { width, edge, share } = look;
  let low = Infinity, high = 0;
  // (the dashes of it are laid as one line, so much the paler, and where it is wider it has none)
  if (share < 1) for (let k = 0; k < m; k++) if (h[k] > width / 2) h[k] /= share;
  for (let k = 0; k < m; k++) { low = Math.min(low, Math.abs(go[k])); high = Math.max(high, Math.abs(go[k])); }
  const even = look.long < SHORT_PX && low > 0.4 * high ? (low + high) / 2 : 0;
  for (let k = 0; k < m; k++) {
    // (where it goes the other way from: a place that stands, or on a bent line one that goes the least, both ways)
    if (k && go[k - 1] * go[k] < 0) {
      const t = go[k - 1] / (go[k - 1] - go[k]), s = 1 - t, by = lerp(least[k - 1], least[k], t), side = go[k - 1] < 0 ? -1 : 1;
      for (const g of by > ITSELF_PX ? [side * by, -side * by] : [0]) place(s * x[k - 1] + t * x[k], s * y[k - 1] + t * y[k], -(s * ty[k - 1] + t * ty[k]), s * tx[k - 1] + t * tx[k], g, s * h[k - 1] + t * h[k], s * dx[k - 1] + t * dx[k], s * dy[k - 1] + t * dy[k]);
      low = Math.min(low, by > ITSELF_PX ? by : 0);
    }
    place(x[k], y[k], -ty[k], tx[k], even ? (go[k] < 0 ? -even : even) : go[k], h[k], dx[k], dy[k]);
  }
  const wide = width + edge, sort = low < 1.5 * wide ? BRIGHT : low < 5 * wide ? FAINT : FAINTER;
  things.push({ from, to: n, alpha, sort, far, wide: width / Math.max(1e-9, even || low) });
}

// ---- small things
// Each is one of a few shapes, and how it lies in its smear is a matter of the angle between its heading and its way alone. So that is found once for an angle, to ANGLES of a turn.

const ANGLES = 120, shapes = new Map(), lies = new Map();
const areaOf = (p) => p.reduce((a, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return a + x * v - y * u; }, 0) / 2;
/** A shape 1 px large with its heading along x, by its convex pieces, all of them the same way round: what lies over another is one with it. An arrowhead (marks.js), or the mark of a turn (sphere-marks.js): its `order`, which way its tails go, and how large it is beside them. */
function shapeOf(order, sense = 0, core = 1) {
  const key = `${order}|${sense}|${core}`;
  let is = shapes.get(key);
  if (!is) shapes.set(key, (is = { key, head: order === 'head', pieces: (order === 'head' ? arrowHeadHalves(0, 0, 1, 0, 1) : [...sphereMarkPieces(order, 0, 0, core, [1, 0, 0, 1]), ...turnTails(order, 0, 0, 1, 0, sense)]).map((p) => (areaOf(p) < 0 ? p.slice().reverse() : p)) }));
  return is;
}
/** How much of the convex piece p is in the row `row` beside its way, [from, to] along it, or null. */
function inRow(p, row) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < p.length; i++) { const [a, b] = p[i], [c, d] = p[(i + 1) % p.length], t = Math.abs(c - a) > 1e-9 ? (row - a) / (c - a) : -1; if (t >= 0 && t <= 1) { const v = b + t * (d - b); lo = Math.min(lo, v); hi = Math.max(hi, v); } }
  return hi > lo ? [lo, hi] : null;
}
/**
 * The shape as it lies when its heading is so many ANGLES-ths of a turn from its way: things (smear.js), each a row of numbers, three a place: how far beside its way, how far on along it, and half of how much of the thing is there. `whole`: it goes farther than it is large, and is one thing, by how much of it there is in each row whatever its
 * shape; else its pieces are looked at in the rows of their corners. `wide`: the most that there is in a row.
 */
function lieOf(shape, turn, whole) {
  const key = `${shape.key}|${turn}|${whole}`;
  let is = lies.get(key);
  if (is) return is;
  const c = Math.cos((2 * Math.PI * turn) / ANGLES), s = Math.sin((2 * Math.PI * turn) / ANGLES), pieces = shape.pieces.map((p) => p.map(([x, y]) => [x * s + y * c, x * c - y * s]));
  const things = (whole ? [pieces] : pieces.map((p) => [p])).map((of) => {
    const own = [...new Set(of.flat().map(([row]) => Math.round(200 * row) / 200))].sort((a, b) => a - b), first = own[0], deep = own[own.length - 1] - first, most = whole ? 6 : 5;
    const rows = own.length <= most ? own : Array.from({ length: most }, (_, i) => first + (i * deep) / (most - 1)), out = [];
    for (const row of rows) {
      // (just within the first row and the last one: an edge may lie along them)
      const r = clamp(row, first + 0.004 * deep, first + 0.996 * deep);
      let one = 0, sum = 0, end = -Infinity;
      for (const [lo, hi] of of.map((p) => inRow(p, r)).filter(Boolean).sort((a, b) => a[0] - b[0])) { const from = Math.max(lo, end); if (hi > from) { one += hi - from; sum += ((hi - from) * (hi + from)) / 2; end = hi; } }
      out.push(row, one > 0 ? sum / one : 0, one / 2);
    }
    return out;
  });
  lies.set(key, (is = { things, wide: 2 * Math.max(...things.map((t) => t.reduce((m, v, i) => (i % 3 === 2 ? Math.max(m, v) : m), 0))) }));
  return is;
}
/**
 * A small thing at (x, y), `size` px large, its heading the unit vector (ux, uy), with its way back. The dark edge of one that goes slowly is the pen's, round it as it stood in the middle of its way; and an arrowhead that goes slowly is all the pen's (filled).
 */
function smallThing(shape, x, y, ux, uy, size, dx, dy, alpha) {
  const far = longOf(dx, dy), slow = far < SLOW_PX;
  if (slow) {
    const { path } = penOf(small, alpha, far), cx = x + dx / 2, cy = y + dy / 2, c = size * ux, s = size * uy;
    if (shape.head) { arrowHeadPath(path, cx, cy, ux, uy, size, true); return; }
    for (const p of shape.pieces) for (let i = 0; i <= p.length; i++) { const [u, v] = p[i % p.length]; if (i) path.lineTo(cx + c * u - s * v, cy + s * u + c * v); else path.moveTo(cx + c * u - s * v, cy + s * u + c * v); }
  }
  const mx = far > 0 ? dx / far : 1, my = far > 0 ? dy / far : 0, turn = Math.round((Math.atan2(uy * mx - ux * my, ux * mx + uy * my) * ANGLES) / (2 * Math.PI)), { things: all, wide } = lieOf(shape, (turn + ANGLES) % ANGLES, far > 1.6 * size);
  for (const t of all) {
    const from = n;
    // (across its way to the left: -my, mx)
    for (let i = 0; i < t.length; i += 3) place(x + size * (t[i + 1] * mx - t[i] * my), y + size * (t[i + 1] * my + t[i] * mx), mx, my, far, size * t[i + 2], dx, dy);
    things.push({ from, to: n, alpha, sort: SMALL, far, wide: (size * wide) / Math.max(1e-9, far) });
  }
}
/** An arrowhead whose point is at (x, y) + 0.58 `size` (ux, uy). */
export const head = (x, y, ux, uy, size, dx, dy, alpha) => smallThing(shapeOf('head'), x, y, ux, uy, size, dx, dy, alpha);
/** The mark of a turn of an order, R px large: `sense`, which way its tails go, `core`, how large it is itself beside them. */
export const mark = (x, y, R, ux, uy, order, sense, core, dx, dy, alpha) => smallThing(shapeOf(order, sense, core), x, y, ux, uy, R, dx, dy, alpha);

// (one outline at a time: its rear is kept for the way back)
let rear = new Float64Array(256);
/** The outlines of the things `list`, or of their dark edges, at one height of their smears, into the path (smear.js, outline). */
function outlines(ctx, list, dark, height, hair, dpr) {
  const { x, y, nx, ny, go, dx, dy } = P, h = dark ? P.H : P.h, q = dark ? P.Q : P.q, B = height.from ** 2, A = 2 * (1 - B), { at, begin: atFrom } = height;
  let any = false;
  for (const { from, to } of list) {
    if (rear.length < 8 * (to - from)) rear = new Float64Array(16 * (to - from));
    let r = 0, begun = false, was = 0;
    for (let k = from; k < to; k++) {
      const g = Math.abs(go[k]), is = A * h[k] - B * g;
      if (k > from && was < 0 !== is < 0) {
        // (between the two it is there for just so long)
        const t = was / (was - is), s = 1 - t, a = k - 1, side = s * go[a] + t * go[k] < 0 ? -1 : 1, H = s * h[a] + t * h[k], X = s * x[a] + t * x[k], Y = s * y[a] + t * y[k], NX = H * (s * nx[a] + t * nx[k]), NY = H * (s * ny[a] + t * ny[k]), DX = s * dx[a] + t * dx[k], DY = s * dy[a] + t * dy[k], u = 0.5 + side * atFrom, w = 1 - u;
        if (begun) ctx.lineTo(X - NX + w * DX, Y - NY + w * DY); else { ctx.moveTo(X - NX + w * DX, Y - NY + w * DY); begun = any = true; }
        rear[r++] = X + NX + u * DX; rear[r++] = Y + NY + u * DY;
        if (is < 0) { while (r > 0) { r -= 2; ctx.lineTo(rear[r], rear[r + 1]); } begun = false; }
      }
      if (is >= 0) {
        const i = Math.min(at.length - 2, Math.floor(q[k])), e = at[i] + (q[k] - i) * (at[i + 1] - at[i]), u = go[k] < 0 ? 0.5 - e : 0.5 + e, w = 1 - u, stands = 1 - 0.5 * dpr * g, half = stands > 0 ? Math.max(0, h[k] - (hair / dpr) * stands) : h[k];
        const px = x[k] - half * nx[k] + w * dx[k], py = y[k] - half * ny[k] + w * dy[k];
        if (begun) ctx.lineTo(px, py); else { ctx.moveTo(px, py); begun = any = true; }
        rear[r++] = x[k] + half * nx[k] + u * dx[k]; rear[r++] = y[k] + half * ny[k] + u * dy[k];
      }
      was = is;
    }
    if (begun) while (r > 0) { r -= 2; ctx.lineTo(rear[r], rear[r + 1]); }
  }
  return any;
}
/** So many heights show a thing that is there for a share `top` of the time as smoothly as an eye tells apart. */
const heightsFor = ({ rgb, ground }, own, top) => { const [r, g, b, a] = laidFor(rgb, own, ground, top); return 1 + Math.ceil(24 * Math.max(...[r, g, b].map((c) => Math.abs(c - a * ground)))); };
/**
 * The things `list`, or their dark edges, in the ink { rgb, own }, those of one strength after another: at as many heights as show what is there, from `least` to `most`. `under`: with the dark that goes with them in the same ink (heightsOf). An edge by itself is laid where it is there for EDGE_FROM of the time and more: there one
 * sees it beside the line.
 */
function fills(ctx, list, dark, least, most, ink, under = null) {
  const { rgb, own, ground, soft, dpr } = ink, by = new Map();
  for (const t of list) { const all = by.get(t.alpha); if (all) all.push(t); else by.set(t.alpha, [t]); }
  for (const [alpha, all] of by) {
    const top = all.reduce((a, t) => Math.max(a, covered(soft, dark ? t.wide * (1 + look.edge / look.width) : t.wide)), 0);
    if (!(top > 0)) continue;
    const heights = heightsOf(rgb, own * alpha, ground, clamp(heightsFor(ink, own * alpha, top), least, most), top, top > 0.99 ? [1] : [], under && { ...under, own: under.own * alpha });
    for (const { e, f, style } of heights) {
      if (!(f > 0 && e <= 0.995)) continue;
      ctx.beginPath();
      if (outlines(ctx, all, dark, heightAt(soft, dark ? Math.max(e, EDGE_FROM) : e), heights.hair, dpr)) { ctx.fillStyle = style; ctx.globalAlpha = f; ctx.fill(); }
    }
  }
  ctx.globalAlpha = 1;
}

/**
 * All that was told, painted: `core` and `halo`, { rgb, own }, the ink and that of the dark edge (or null); `dash`: [a dash, a gap], px; `ground`: how light it is under them, `edgeOn`: and under the edges; `paler(alpha)`: how strong a dashed
 * line is that is laid as one; `alone`: strokes; `most`: at how many heights a small thing is laid at the most, `rimmed`: for how much longer than itself the dark edge of a fast one is there, and `heads`: they are arrowheads. → was there anything?
 */
export function lay(ctx, { core, halo = null, dash = null, ground, edgeOn = ground, soft, dpr, paler = null, alone = false, most = 3, rimmed = 0, heads = true }) {
  const ink = { ...core, ground, soft, dpr }, rim = halo && look.edge > 0 && (edgeOn > 0.1 || Math.max(...halo.rgb) > 0.1) ? { ...halo, ground: edgeOn, soft, dpr } : null, sorts = [[], [], [], []], rims = [...small.values()];
  // (the pen's: the palest first, and of those the ones that go farthest)
  const slow = [...pens.values()].sort((a, b) => a.alpha - b.alpha || b.far - a.far);
  for (const t of things) { if (paler && t.sort !== SMALL) t.alpha = paler(t.alpha); sorts[t.sort].push(t); }
  // (there are more heights where there are fewer places, and fewer where there are thousands)
  const more = n < 700 ? 3 : n > 3000 ? -1 : 0, under = rim && { ...rim, part: look.edge / look.width, most: UNDER_MOST };
  if (rim && slow.length) strokes(ctx, slow, look.width + look.edge, null, rim, null, alone);
  if (slow.length) strokes(ctx, slow, look.width, dash, ink, alone ? rim : null, alone);
  if (rim) { fills(ctx, sorts[BRIGHT], true, 2, 3 + more, rim); if (rims.length) strokes(ctx, rims, look.edge, null, rim, null, false); }
  fills(ctx, sorts[FAINTER], false, 2, 3 + more, ink, under);
  fills(ctx, sorts[FAINT], false, 2, 5 + 2 * more, ink, under);
  fills(ctx, sorts[BRIGHT], false, 5, 8 + 2 * more, ink, under);
  if (heads) for (const p of rims) filled(ctx, p, ink);
  const [fast, slowly] = [true, false].map((is) => sorts[SMALL].filter((t) => t.far >= SLOW_PX === is));
  fills(ctx, slowly, false, 2, Math.min(4, most), ink);
  fills(ctx, fast, false, 2, most + Math.min(0, more), ink, rimmed && rim ? { ...rim, part: rimmed, most: UNDER_MOST } : null);
  return things.length + slow.length + rims.length > 0;
}
/** The arrowheads of the pen: a line round them for what they covered for a small part of the time, and themselves. */
function filled(ctx, { path, alpha, far }, { rgb, own, ground }) {
  const soft = Math.min(1, far / 3), few = laidFor(rgb, own * alpha, ground, 0.2 * soft), all = laidFor(rgb, own * alpha, ground, 1 - 0.25 * soft), f = (all[3] - few[3]) / (1 - few[3]);
  if (few[3] > 0) { ctx.strokeStyle = styleOver(few, [0, 0, 0, 0], few[3]); ctx.globalAlpha = few[3]; ctx.lineWidth = 0.6 * far; ctx.stroke(path); }
  ctx.fillStyle = styleOver(all, few, f); ctx.globalAlpha = f; ctx.fill(path); ctx.globalAlpha = 1;
}
