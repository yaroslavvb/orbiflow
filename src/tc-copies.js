// tc-copies.js — every copy of a generator, for the drawing over the picture (tc-over.js).
//
// His note of Sat 12 Dec 2026, 21:50, of 332: "When I hover over, a generator in the color and time selector, right now
// ... it highlights a single generator. ... I also want to highlight all the copies of the generators." And five
// minutes later, of ∗3•: "when I'm hovering over ... the mirror generators, there's no mirrors being highlighted."
//
// A copy of the generator M is g M g⁻¹, for a symmetry g of the surface: g carries a mirror's line to its copy's
// line, a turn's centre to its copy's centre. So the copies are found by walking over the copies of the surface's
// piece, as the Clocks do (clocks.js, clockCopies), and carrying what the generator is drawn by along. A line runs
// through many copies of the piece and is taken once. On the plane the lines need no walk: the parallel copies of a
// line stand at whole steps of one length.
//
// All in the frame of the fluid's domain, as points of the model (the plane, the sphere, the hyperboloid). No canvas.

import { mdot as mink, mcross } from './hyp.js';
import { apply3, mul3, invIso, moveOf, fixOf, flipsIso, riseOf, dot3, cross3, unit3, squareTo, onH } from './tc-group.js';
import { step as pointAlong } from './draw-geom.js';
import { clockCopies } from './clocks.js';
import { copiesRound } from './ring-copies.js';
import { alongRing } from './ring-chart.js';
import { tcLocate } from './tc-kernel.js';
import { otherSide, screwTails } from './marks.js';
import { combine3, wrapPi } from './gl-math.js';

const TAU = 2 * Math.PI;

/** H: the unit direction at the point p in which the vector v lies there (`off`: a direction at p that it is made square to). */
export function headingH(p, v, off = null) {
  const a = mink(v, p);
  let t = [v[0] + a * p[0], v[1] + a * p[1], v[2] + a * p[2]];
  if (off) { const b = mink(t, off); t = [t[0] - b * off[0], t[1] - b * off[1], t[2] - b * off[2]]; }
  const l = Math.sqrt(Math.max(1e-300, mink(t, t)));
  return [t[0] / l, t[1] / l, t[2] / l];
}

/** The unit direction at the point p in which v lies there: a direction, or (S, H) a point of the model. */
export function headingAt(kind, p, v) {
  if (kind === 'H') return headingH(p, v);
  if (kind === 'S') { const k = dot3(v, p); return unit3([v[0] - k * p[0], v[1] - k * p[1], v[2] - k * p[2]]); }
  const l = Math.hypot(v[0], v[1]) || 1;
  return [v[0] / l, v[1] / l, 0];
}
/** How far the point beside a turn's centre that tells the heading of its mark stands from it (near[2]; the plane: in the piece's scale). */
const BESIDE = 1e-3;

/** H: the foot c0 of the point x on the line with the unit normal n, the line's unit direction d there, and k = ⟨x, n⟩. */
export function footH(n, x) {
  const k = mink(x, n), f = [x[0] - k * n[0], x[1] - k * n[1], x[2] - k * n[2]], l = Math.sqrt(Math.max(1e-300, -mink(f, f)));
  const c0 = [f[0] / l, f[1] / l, f[2] / l], w = mcross(c0, n), dl = Math.sqrt(Math.max(1e-300, mink(w, w)));
  return { k, c0, d: [w[0] / dl, w[1] / dl, w[2] / dl] };
}

// ---------------------------------------------------------------------------------------------------------------
// the walk

const walks = new WeakMap();
/**
 * The surface's piece as clockCopies walks over it, for a drawing that keeps no count of colours or times; kept for
 * each group. `step`: how far a neighbour's point stands from the piece's own, on the average of the walls.
 */
export function walkOf(grp) {
  let s = walks.get(grp);
  if (s) return s;
  const kind = grp.kind, p0 = Array.from(grp.p0);
  let step = 0;
  for (const M of grp.faces) step += moveOf(kind, M, p0);
  const walls = grp.faces.map((M) => { const g = Array.from(M); return { g, gInv: Array.from(invIso(kind, g)), w: apply3(g, p0), vi: 0 }; });
  s = { kind, N: 1, q: p0, p0, walls, mul: [0], scale: grp.scale || 1, step: walls.length ? step / walls.length : 1 };
  // (two points half a step from p0, at right angles as seen there: how large a copy is drawn is read off them)
  const h = 0.5 * s.step;
  if (kind === 'E') s.arms = [[p0[0] + h, p0[1], 1], [p0[0], p0[1] + h, 1]];
  else if (kind === 'S') {
    const u = squareTo(p0), v = cross3(p0, u);
    s.arms = [u, v].map((d) => unit3(pointAlong('S', p0, d, Math.min(h, 1.2))));
  } else {
    const u = headingH(p0, [1, 0, 0]), v = headingH(p0, [0, 1, 0], u);
    s.arms = [u, v].map((d) => onH(pointAlong('H', p0, d, h)));
  }
  walks.set(grp, s);
  return s;
}

/** Whether the surface has finitely many copies of its piece (a sphere, a rosette): then all of them are taken, once. */
export const fewCopies = (grp) => grp.kind === 'S' || (grp.kind === 'E' && !!grp.els && !grp.els.some((M) => isSlide(M)));
const isSlide = (M) => Math.abs(M[0] - 1) < 1e-9 && Math.abs(M[1]) < 1e-9 && Math.abs(M[4] - 1) < 1e-9 && Math.hypot(M[2], M[5]) > 1e-9;

/** The least a copy is drawn, px from its point to a neighbour's; a smaller one is not walked to. */
const LEAST_COPY = 5;

/**
 * The copies of the piece that the picture shows: [{ M }…], the largest first. `at(x)`: where a point of the model is
 * drawn (css px of the canvas, or null); `W`, `H`: the canvas; `from`: a point of the model in the picture's middle, or
 * a list of points to begin at, where the middle may show nothing large enough (walkPlaces, clocks.js). `round`: on a tube's
 * ring what goes round that, and the frame of the generators to the picture's: { T, len, repeats } (ring-copies.js, copiesRound).
 */
export function copiesInView(grp, at, W, H, from = null, most = 900, round = null) {
  const set = walkOf(grp);
  if (!set.walls.length) return [];
  if (fewCopies(grp)) return clockCopies(set, () => 1, null, 600);
  const taken = new Set(), [q1, q2] = set.arms;
  const keep = (M, p) => {
    const a = at(p);
    if (!a) return 0;
    const b = at(apply3(M, q1)), c = at(apply3(M, q2));
    const px = 2 * Math.max(b ? Math.hypot(b[0] - a[0], b[1] - a[1]) : 0, c ? Math.hypot(c[0] - a[0], c[1] - a[1]) : 0);
    if (!(px >= LEAST_COPY)) return 0;
    // (a line or a centre of a copy whose own point is outside the picture may still be in it; keep a bounded margin
    // around the viewport and prioritize on-screen copies ahead of off-screen ones so huge off-screen cusp tiles on
    // UHP do not exhaust the walk budget)
    const onScr = a[0] >= 0 && a[0] <= W && a[1] >= 0 && a[1] <= H;
    const pad = Math.min(0.45 * Math.max(W, H), 3 * px + 30);
    if (!onScr && !(a[0] > -pad && a[0] < W + pad && a[1] > -pad && a[1] < H + pad)) return 0;
    // (a chart that winds the plane round, as a frieze's ring does, shows many copies at one place: one is enough)
    const spot = Math.round(a[0]) * 65536 + Math.round(a[1]);
    if (taken.has(spot)) return 0;
    taken.add(spot);
    return onScr ? Math.min(px, 1e6) : Math.min(px * 0.01, LEAST_COPY - 0.1);
  };
  if (round) return copiesRound({ ...set, tc: set }, round.T, round, keep);
  const seeds = (!from || !from.length ? [] : Array.isArray(from[0]) ? from : [from]).map((x) => ({ M: tcLocate(set, x).g, vi: 0 }));
  return clockCopies(set, keep, seeds, most);
}

// ---------------------------------------------------------------------------------------------------------------
// what a generator is drawn by, and its copies

/**
 * What the generator is drawn by: { line, wall, dashed, centre, near, way, horo }, each null where it has none.
 *   line    E: { n, c }, the line { x : n·x = c } with n a unit vector; S, H: the unit normal of { x : ⟨x, n⟩ = 0 }
 *   wall    a mirror's stretch of it from corner to corner, where it has one; and `ways`, by which a copy of the piece has a copy of the mirror on each of its sides (tc-mirror.js)
 *   centre  a turn's centre; `near`: a point near it and where a quarter of the turn takes that point; and a third, hard by
 *           the centre, in the direction in which the mark lies (headFigure). A copy has the images of all three. `M`: the
 *           turn itself, and `sense` 1 where it goes counter-clockwise there, -1 where it goes the other way
 *   way     [p0, M p0] of a slide of the plane, which has no line of its own
 *   horo    H, a turn about a point at infinity: { n, p, A }, the curve s ↦ exp(s A) p it moves the piece's point p
 *           along (n: that point at infinity, a lightlike vector)
 * `shapes`: tcGenShapes' account of it (tc-over.js).
 */
export function figureOf(kind, p0, M, shapes) {
  const what = shapes.what, out = { kind, type: what.type, order: what.order || 0, line: null, lineDir: null, wall: null, ways: shapes.ways || null, dashed: !!shapes.dashed, centre: null, near: null, way: null, horo: null };
  if (kind === 'E' && what.type === 'slide') { out.way = [Array.from(p0), fixOf('E')(apply3(M, p0))]; return out; }
  if (shapes.axis) out.line = kind === 'E' ? flatLine(shapes.axis.at, shapes.axis.dir) : upright(shapes.axis);
  if (shapes.axisDir) out.lineDir = shapes.axisDir.map((x) => Array.from(x));
  if (shapes.wall) {
    const w = shapes.wall;
    out.wall = w.type === 'seg' ? { type: 'seg', a: w.a.slice(), b: w.b.slice() }
      : w.type === 'semi' ? { type: 'semi', a: w.a.slice(), m: w.m.slice(), b: w.b.slice() }
        : { type: 'ray', a: w.a.slice(), d: w.d.slice() };
  }
  if (shapes.centre) { out.centre = shapes.centre.slice(); out.near = shapes.near ? shapes.near.map((x) => x.slice()) : null; out.M = Array.from(M); out.sense = out.near ? Math.sign(dot3(out.centre, cross3(...out.near))) : 0; }
  if (kind === 'H' && what.type === 'limit') {
    // (M is unipotent: its logarithm ends with the second term)
    const D = M.map((x, i) => x - (i % 4 === 0 ? 1 : 0)), D2 = mul3(D, D), A = D.map((x, i) => x - D2[i] / 2);
    let n = what.at.slice();
    const k = -mink(n, p0);
    n = n.map((x) => x / (k || 1));
    out.horo = { n, p: Array.from(p0), A };
  }
  return out;
}

/**
 * The mark of the turn `fig` lies the way the direction v goes: the pattern's own mark at the centre lies so (commas.js,
 * markHeadingAt), and every copy's as the symmetry that makes the copy carries it. Null: no mark stands there, and any
 * way will do that goes with the surface.
 */
export function headFigure(fig, v, scale = 1) {
  const { kind, centre: c, near: [a] } = fig, dir = headingAt(kind, c, v || (kind === 'E' ? [a[0] - c[0], a[1] - c[1]] : a));
  fig.near[2] = fixOf(kind)(pointAlong(kind, c, dir, BESIDE * (kind === 'E' ? scale : 1)));
}

/** A line of the plane by its unit normal, one of the two ways to say it. */
export function flatLine(at, dir) {
  const l = Math.hypot(dir[0], dir[1]) || 1;
  return canonE(-dir[1] / l, dir[0] / l, (-dir[1] * at[0] + dir[0] * at[1]) / l);
}
const canonE = (x, y, c) => (x < -1e-7 || (Math.abs(x) <= 1e-7 && y < 0) ? { n: [-x, -y], c: -c } : { n: [x, y], c });
/** Of a normal and its opposite, the one whose first number that is not nought is positive. */
const upright = (n) => { const s = Math.abs(n[0]) > 1e-6 ? n[0] : Math.abs(n[1]) > 1e-6 ? n[1] : n[2]; return s < 0 ? [-n[0], -n[1], -n[2]] : Array.from(n); };

// (a thing is known by its numbers on a grid of no round size, so that none of those that turn up falls between two)
const GRID = 1.3717e-4;
const SAME_ON_RING = 0.02;
const keyOf = (v, unit = GRID) => v.map((x) => Math.round(x / unit)).join(',');
const ptKey = (kind, v, unit) => keyOf(v, kind === 'H' ? unit * Math.max(1, Math.abs(v[2] || 0)) : unit);
const lineKey = (kind, l, scale) => (kind === 'E' ? keyOf(l.n) + '|' + Math.round(l.c / (GRID * scale)) : keyOf(l));
function wallKey(kind, w, unit) {
  if (w.type === 'seg') {
    const ka = ptKey(kind, w.a, unit), kb = ptKey(kind, w.b, unit);
    return ka <= kb ? `s|${ka}|${kb}` : `s|${kb}|${ka}`;
  }
  if (w.type === 'semi') return `m|${ptKey(kind, w.m, GRID)}`;
  return `r|${ptKey(kind, w.a, unit)}|${ptKey(kind, w.d, GRID)}`;
}
/** A mirror's stretch of line (tc-mirror.js) as the symmetry C carries it. `fix`: fixOf(kind). */
export function mapWall(kind, fix, C, w) {
  const a = fix(apply3(C, w.a));
  if (w.type === 'seg') return { type: 'seg', a, b: fix(apply3(C, w.b)) };
  if (w.type === 'semi') return { type: 'semi', a, m: fix(apply3(C, w.m)), b: fix(apply3(C, w.b)) };
  if (kind === 'E') {
    const dx = C[0] * w.d[0] + C[1] * w.d[1], dy = C[3] * w.d[0] + C[4] * w.d[1], dl = Math.hypot(dx, dy) || 1;
    return { type: 'ray', a, d: [dx / dl, dy / dl, 0] };
  }
  return { type: 'ray', a, d: headingH(a, apply3(C, w.d)) };
}

/** The greatest length that each of these is a whole number of times (0: they are all nought). */
function commonStep(list, tol) {
  let g = 0;
  for (const x of list) {
    let a = Math.abs(x), b = g;
    while (a > tol) { const t = b - a * Math.round(b / a); b = a; a = Math.abs(t); }
    g = b;
  }
  return g;
}

/**
 * The families of parallel lines that the surface makes of a line of the plane, each once: [{ n, c, gap, C }…], gap the
 * distance to the next parallel one that the surface's slides give (0: they give none), c in [0, gap), C the motion that
 * carries the line there.
 */
export function lineFamilies(grp, line) {
  const scale = grp.scale || 1, tol = 1e-6 * scale, els = grp.els || [], slides = els.filter(isSlide), out = [], seen = new Set();
  for (const C of els) {
    const n0 = line.n, at = [n0[0] * line.c, n0[1] * line.c, 1], p = apply3(C, at), d = [-n0[1], n0[0]];
    const l = flatLine(p, [C[0] * d[0] + C[1] * d[1], C[3] * d[0] + C[4] * d[1]]);
    const gap = commonStep(slides.map((T) => l.n[0] * T[2] + l.n[1] * T[5]), tol);
    let c = l.c;
    if (gap > 0) { c -= gap * Math.floor(c / gap); if (gap - c < tol) c = 0; }
    const key = lineKey('E', { n: l.n, c }, scale);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ n: l.n, c, gap, C });
  }
  return out;
}

/** On the plane, every copy of the line within `reach` of the point `o`: [{ n, c, gap }…], gap as lineFamilies has it. */
export function flatCopies(grp, line, o, reach, lineDir = null) {
  const out = [];
  for (const { n, c, gap, C } of lineFamilies(grp, line)) {
    const dir = lineDir ? [apply3(C, lineDir[0]), apply3(C, lineDir[1])] : null;
    const mid = n[0] * o[0] + n[1] * o[1];
    if (!(gap > 0)) { if (Math.abs(c - mid) <= reach) out.push({ n, c, gap: 0, ...(dir ? { dir } : null) }); continue; }
    const k0 = Math.ceil((mid - reach - c) / gap), k1 = Math.floor((mid + reach - c) / gap);
    for (let k = k0; k <= k1 && out.length < 2000; k++) out.push({ n, c: c + k * gap, gap, ...(dir ? { dir } : null) });
  }
  return out;
}

/** Where a line's arrowheads are counted from may lie so far from the piece (the third number of a point: cosh 5), or so many times as far as the copy that is met first: a point farther off has no digits left. */
const FAR_OFF = 74, FAR_BY = 8;
/** Does the way from a to b go along the line of the normal n as footH has its direction, or against it? (The hyperbolic plane.) */
const alongH = (n, [a, b]) => { const { d } = footH(n, a); return mink(onH(b), d) > mink(onH(a), d); };
/**
 * The generator's copies in the copies of the piece `list` ([{ M }…]): { lines, lineDirs, marks: [{ centre, near, C }…], ways, horos },
 * the generator itself left out, each once. The lines of the plane are flatCopies' own.
 *
 * `was`: what this gave for the picture before. A line that was in it goes the way that it went: where a symmetry of the surface turns a line round, as a mirror across it does, a glide along it goes either way, and which of them it is is only
 * which copy of the piece is met first. (Until Mon 28 Dec 2026 its arrowheads turned round now and then as the picture went on.) `since`: the frame is another one than that of `was`, for another copy of the piece lies in the middle now: what is at x there is at since x here.
 */
export function figureCopies(grp, fig, list, was = null, since = null, round = null) {
  const kind = grp.kind, fix = fixOf(kind), scale = grp.scale || 1, out = { lines: [], lineDirs: [], ways: [], walls: [], marks: [], horos: [], went: new Map() };
  const seen = new Set(), unit = kind === 'E' ? GRID * scale : GRID;
  const once = (tag, key) => { const k = tag + key; if (seen.has(k)) return false; seen.add(k); return true; };
  /**
   * On a tube's ring, `round` as copiesInView has it, a thing is known by where its points stand along the waist and off it, to a fiftieth of a unit: what is a whole round on is the same, and by their own numbers (ptKey) two walls that lie five units off and
   * more, one behind the other, are one.
   */
  const stood = [], whole = round ? round.len * round.repeats : 0, placeOn = (x) => { const p = onH(apply3(round.T, x)); return [alongRing(p), p[1]]; };
  const isThere = (a, b) => a.every(([s, h], i) => { const by = s - b[i][0]; return Math.abs(h - b[i][1]) < SAME_ON_RING && Math.abs(by - whole * Math.round(by / whole)) < SAME_ON_RING; });
  const onceThere = (tag, ...xs) => { const at = xs.map(placeOn).sort((a, b) => a[0] - b[0]); if (stood.some((o) => o.tag === tag && isThere(o.at, at))) return false; stood.push({ tag, at }); return true; };
  const oncePoint = (c) => (round ? onceThere('c', c) : once('c', keyOf(c, unit))), onceWall = (w) => (round && w.type === 'seg' ? onceThere('W', w.a, w.b) : once('W', wallKey(kind, w, unit)));
  const back = since && was ? invIso(kind, since) : null;
  /** Two points of the line n, of the copy C: its arrowheads are counted from the first, and point to the second. As they were; and once the first is FAR_OFF, two of this copy's own, the same way round. */
  const dirOf = (n, key, C) => {
    const own = fig.lineDir.map((x) => fix(apply3(C, x))), then = was?.went.get(back ? lineKey(kind, upright(apply3(back, n)), scale) : key), went = then && back ? then.map((x) => fix(apply3(since, x))) : then;
    if (went && !(kind === 'H' && went[0][2] > Math.max(FAR_OFF, FAR_BY * own[0][2]))) return went;
    return !went || alongH(n, own) === alongH(n, went) ? own : [own[0], onH(own[0].map((v, i) => -2 * mink(own[0], own[1]) * v - own[1][i]))];
  };
  const isSame = (a, b) => [0, 1].every((i) => Math.abs(b[i] - a[i] - (fig.way[1][i] - fig.way[0][i])) < 1e-6 * scale);
  if (fig.line) once('l', lineKey(kind, fig.line, scale));
  if (fig.wall) onceWall(fig.wall);
  if (fig.centre) oncePoint(fig.centre);
  if (fig.way) once('w', keyOf(fig.way[0], unit));
  if (fig.horo) once('h', keyOf(fig.horo.n));
  // (a mirror that lies on several sides of the piece is met by each of them: by the one side that the generator is, a copy whose own part of it is out of the picture was missing. Where the list has all copies there are it is met anyway)
  const ways = fig.ways && !fewCopies(grp) ? fig.ways : [null];
  for (const { M: C } of list) {
    for (const way of ways) {
      const D = way ? mul3(C, way) : C;
      // (every line that a generator of a tube goes along is its waist, and round the ring there is one)
      if (fig.line && kind !== 'E' && !round) {
        const n = upright(apply3(D, fig.line)), key = lineKey(kind, n, scale);
        if (once('l', key)) {
          const dir = fig.lineDir ? dirOf(n, key, C) : null;
          out.lines.push(n);
          out.lineDirs.push(dir);
          if (dir) out.went.set(key, dir);
        }
      }
      if (fig.wall) {
        const w = mapWall(kind, fix, D, fig.wall);
        if (onceWall(w)) out.walls.push(round ? { ...w, of: fig.wall, C: D } : w);
      }
    }
    if (fig.centre) {
      const c = fix(apply3(C, fig.centre));
      if (oncePoint(c)) out.marks.push({ centre: c, near: fig.near ? fig.near.map((x) => fix(apply3(C, x))) : null, C });
    }
    // (the same slide from another place. What a turn or a mirror makes of it is another one, and on 4∗2 arrows to all four sides lay over the whole picture)
    if (fig.way) { const [a, b] = fig.way.map((x) => fix(apply3(C, x))); if (isSame(a, b) && once('w', keyOf(a, unit))) out.ways.push([a, b]); }
    if (fig.horo) { const n = apply3(C, fig.horo.n); if (once('h', keyOf(n))) out.horos.push({ n, C }); }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// a turn under a colouring or a timing: the crystallographers' screw n over m (marks.js, turnTails)

/** Does the symmetry C turn the surface over? (On the hyperbolic plane by four of its numbers, which say so far out as well: there its determinant has no digits left.) */
export const turnsOver = (kind, C) => (kind === 'S' ? flipsIso(kind, C) : C[0] * C[4] - C[1] * C[3] < 0);

/**
 * What the colours and the times that a picture has make of the turn `fig` (figureOf) and of its copies `marks`
 * (figureCopies): each is given `m`, the screw n over m that it is as one sees it in the generators' frame.
 *   under   { tc, at(x), still }: the plan that the picture is drawn by (tc-kernel.js), the number of the value of the copy
 *           that it shows at the place x, and whether the print has no times
 * A copy's own value is asked for, and not the generator's taken over: a mirror that turns time round makes of a quarter
 * of a turn that comes a quarter of the period later one the other way round, a quarter sooner, which is the same screw;
 * and permutations of the colours need not commute.
 * → how the marks lie, for the next picture's `was` (layTails; `since`: figureCopies), or null where all their corners are alike
 */
export function tellScrews(grp, fig, marks, { tc, at, still }, was = null, since = null) {
  const { N, mul, inv, vals, m: parts } = tc, { kind, p0 } = grp, n = fig.order, fix = fixOf(kind), to = fix(apply3(fig.M, p0));
  // (from: the copy that lies at the piece's own point, or at its image; to: the one that the turn makes of it)
  const screw = (from, to, sense) => { const m = riseOf(n, vals[mul[at(to) * N + inv[at(from)]]], parts, still); return sense < 0 ? otherSide(n, m) : m; };
  fig.m = screw(p0, to, fig.sense);
  for (const k of marks) k.m = fig.m && screw(fix(apply3(k.C, p0)), fix(apply3(k.C, to)), turnsOver(kind, k.C) ? -fig.sense : fig.sense);
  const tails = screwTails(n, fig.m);
  return tails && tails < n ? layTails(grp, fig, marks, tails, was, since) : null;
}

/** The direction from the point p of the model to the point q, and the angle from the direction u to v there, counter-clockwise, radians. */
const toward = (kind, p, q) => headingAt(kind, p, kind === 'E' ? [q[0] - p[0], q[1] - p[1]] : q);
const angleAt = (kind, p, u, v) => Math.atan2(dot3(p, cross3(u, v)), kind === 'H' ? mink(u, v) : dot3(u, v));
/** Of a list the one with the least f, the first of those that are alike. */
export const leastOf = (list, f) => list.reduce((a, b) => (f(b) < f(a) - 1e-9 ? b : a));
/**
 * The first `count` corners of the mark of the turn `fig`, each as a point hard by its centre, from its heading (near[2]) on,
 * as the turn carries that round. (One with a mirror takes it to the other side of the ball, and is made twice.)
 */
export function cornersOf(kind, { M, near }, count) {
  const fix = fixOf(kind), on = turnsOver(kind, M) ? mul3(M, M) : M, out = [near[2]];
  while (out.length < count) out.push(fix(apply3(on, out[out.length - 1])));
  return out;
}
/**
 * A screw with fewer `tails` than its mark has corners has them at every second corner, or third, and which of them is
 * nobody's to say but the picture's. The generator's own begin at its heading (near[2]). A copy's lie as near to that way
 * as its corners let them, the one told from the other along the line between the two centres: so on the plane they are all
 * parallel, as on a plate of his catalogue. And a mark that was in the picture before lies as it lay, by `was`. (By the copy
 * of the piece that is met first the tails leap from corner to corner as the picture goes on.) → the heading of each mark, by
 * its centre
 */
function layTails({ kind, scale = 1 }, fig, marks, tails, was, since) {
  const fix = fixOf(kind), back = since && invIso(kind, since), keyAt = (c) => keyOf(c, kind === 'E' ? GRID * scale : GRID), lies = new Map(), c0 = fig.centre, heads = cornersOf(kind, fig, fig.order / tails);
  for (const k of [fig, ...marks]) {
    const c = k.centre, its = k.C ? heads.map((x) => fix(apply3(k.C, x))) : heads, then = was?.get(keyAt(back ? fix(apply3(back, c)) : c)), lay = then ? (since ? apply3(since, then) : then) : k === fig && fig.near[2];
    // (the way that it is to lie, as the angle `aim` from the direction `from`)
    const [from, aim] = lay ? [toward(kind, c, lay), 0] : [toward(kind, c, c0).map((x) => -x), angleAt(kind, c0, toward(kind, c0, c), toward(kind, c0, fig.near[2]))];
    k.near[2] = leastOf(its, (x) => Math.abs(wrapPi(tails * (angleAt(kind, c, from, toward(kind, c, x)) - aim))));
    lies.set(keyAt(c), k.near[2]);
  }
  return lies;
}

// ---------------------------------------------------------------------------------------------------------------
// curves, as the chart shows them

/** The places from 0 to `len` in N equal steps. */
function evenly(len, N) { const ts = []; for (let k = 0; k <= N; k++) ts.push((len * k) / N); return ts; }

/**
 * A line as a curve: { f(t) → a point of the model, ts: the places it is looked at first }. `o`: the point of the
 * model in the picture's middle; `reach`: how far from it the picture shows anything (E, H). Null: the line does not
 * come that near. `long` (E): the chart shows the plane to its very end (the projective disc, Riemann's sphere), and
 * the line is followed far out.
 *
 * The places stand close together near the picture's middle, whatever the surface's size: until Sat 12 Dec 2026 a
 * line of the plane was 97 points spread over 40 times the farthest corner of the piece, and where a piece is open
 * (a rosette's wedge, a frieze's strip) that corner is the edge of a square of two thousand: of a mirror of ∗3• one
 * point fell in the picture, and nothing was drawn.
 */
export function lineCurve(kind, line, o, reach, long = false, dir = null) {
  if (kind === 'E') {
    const n = line.n, u = [-n[1], n[0]], off = n[0] * o[0] + n[1] * o[1] - line.c, s0 = u[0] * o[0] + u[1] * o[1];
    if (!(Math.abs(off) < reach)) return null;
    const f = (s) => [n[0] * line.c + s * u[0], n[1] * line.c + s * u[1], 1];
    const half = Math.sqrt(reach * reach - off * off), ts = [], turned = dir && ((dir[1][0] - dir[0][0]) * u[0] + (dir[1][1] - dir[0][1]) * u[1]) < 0;
    if (long) {
      const N = 36, top = Math.atan(4000), sc = Math.max(2, Math.abs(off), 0.3 * reach);
      const sOf = (ang) => s0 + sc * Math.tan(ang);
      for (let k = 0; k <= N; k++) ts.push(-top + (2 * top * k) / N);
      if (turned) ts.reverse();
      return { f: (ang) => f(sOf(ang)), ts, far: (a0, a1) => Math.abs(sOf(a1) - sOf(a0)) };
    }
    for (let k = 0; k <= 12; k++) ts.push(s0 + half * (k / 6 - 1));
    if (turned) ts.reverse();
    return { f, ts };
  }
  if (kind === 'S') {
    const u = squareTo(line), v = cross3(line, u);
    return { f: (t) => pointAlong('S', u, v, t), ts: evenly(TAU, 24) };
  }
  const { k, c0, d } = footH(line, o), away = Math.asinh(Math.abs(k));
  if (!(away < reach)) return null;
  const top = Math.acosh(Math.max(1.05, Math.cosh(reach) / Math.cosh(away))), N = Math.max(3, Math.ceil(top / 1.1)), ts = [];
  for (let i = -N; i <= N; i++) { if (i) ts.push((top * i) / N); else ts.push(-0.05, 0.05); }
  if (dir && mink(dir[1], d) < mink(dir[0], d)) ts.reverse();
  return { f: (t) => onH(pointAlong('H', c0, d, t)), ts, few: [0, N >> 1, N, N + 1, 2 * N + 1 - (N >> 1), 2 * N + 1].map((i) => ts[i]) };
}

/**
 * A mirror wall (segment, spherical half-meridian, or geodesic ray) as a curve for traceCurve.
 * Parameterized by model arc length so `traceCurve`'s `size` is px per unit, matching `lineCurve`.
 * (S: `len`, the wall's whole length, for whoever takes more points of it.)
 */
export function wallCurve(kind, wall, o, reach, long = false) {
  if (!wall) return null;
  // (a copy round a tube's ring is the one at the top, carried there: twenty units off its own two ends no longer say how long it is)
  if (wall.of) { const c = wallCurve(kind, wall.of, wall.of.a, Infinity, long); return c && { ...c, f: (s) => onH(apply3(wall.C, c.f(s))) }; }
  if (wall.type === 'seg') {
    const a = wall.a, b = wall.b;
    if (kind === 'E') {
      const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
      if (!(len > 1e-9)) return null;
      const u = [dx / len, dy / len];
      if (!long) {
        const off = Math.abs(-u[1] * (o[0] - a[0]) + u[0] * (o[1] - a[1]));
        if (!(off < reach)) return null;
        const s0 = u[0] * (o[0] - a[0]) + u[1] * (o[1] - a[1]), half = Math.sqrt(reach * reach - off * off);
        if (s0 + half <= 0 || s0 - half >= len) return null;
      }
      return { f: (s) => [a[0] + s * u[0], a[1] + s * u[1], 1], ts: evenly(len, long ? 8 : 4), few: evenly(len, 2) };
    }
    if (kind === 'S') {
      const len = Math.acos(Math.max(-1, Math.min(1, dot3(a, b)))), sinL = Math.sin(len);
      if (!(sinL > 1e-9)) return null;
      return { f: (s) => unit3(combine3(Math.sin(len - s) / sinL, a, Math.sin(s) / sinL, b)), ts: evenly(len, 6), few: evenly(len, 2), len };
    }
    const ch = Math.max(1, -mink(a, b)), len = Math.acosh(ch), sh = Math.sinh(len);
    if (!(sh > 1e-9)) return null;
    if (-mink(o, a) > Math.cosh(reach + len)) return null;
    return { f: (s) => { const ka = Math.sinh(len - s) / sh, kb = Math.sinh(s) / sh; return onH([ka * a[0] + kb * b[0], ka * a[1] + kb * b[1]]); }, ts: evenly(len, Math.max(4, Math.ceil(len / 0.8))), few: evenly(len, 2) };
  }
  if (wall.type === 'semi' && kind === 'S') return { f: (s) => unit3(pointAlong('S', wall.a, wall.m, s)), ts: evenly(Math.PI, 12), len: Math.PI };
  if (wall.type === 'ray') {
    const a = wall.a, d = wall.d;
    if (kind === 'E') {
      const n = [-d[1], d[0]], off = n[0] * (o[0] - a[0]) + n[1] * (o[1] - a[1]), s0 = d[0] * (o[0] - a[0]) + d[1] * (o[1] - a[1]);
      if (!(Math.abs(off) < reach)) return null;
      const f = (s) => [a[0] + s * d[0], a[1] + s * d[1], 1];
      if (long) {
        const sc = Math.max(2, Math.abs(s0), Math.abs(off), 0.3 * reach), sOf = (ang) => sc * Math.tan(ang);
        return { f: (ang) => f(sOf(ang)), ts: evenly(Math.atan(4000), 24), far: (a0, a1) => Math.abs(sOf(a1) - sOf(a0)) };
      }
      const half = Math.sqrt(reach * reach - off * off), sMin = Math.max(0, s0 - half), sMax = s0 + half, ts = [];
      if (!(sMax > sMin + 1e-9)) return null;
      for (let k = 0; k <= 8; k++) ts.push(sMin + (sMax - sMin) * (k / 8));
      return { f, ts };
    }
    if (kind === 'H') {
      const u = -mink(o, a), v = mink(o, d), coshAway = Math.sqrt(Math.max(1, u * u - v * v));
      if (!(coshAway < Math.cosh(reach))) return null;
      const tFoot = Math.atanh(Math.max(-0.999999999999, Math.min(0.999999999999, v / u)));
      const half = Math.acosh(Math.max(1.02, Math.cosh(reach) / coshAway));
      const t0 = Math.max(0, tFoot - half), t1 = tFoot + half;
      if (!(t1 > t0 + 1e-9)) return null;
      const N = Math.max(4, Math.ceil((t1 - t0) / 0.8)), ts = [];
      for (let k = 0; k <= N; k++) ts.push(t0 + ((t1 - t0) * k) / N);
      return { f: (t) => onH(pointAlong('H', a, d, t)), ts };
    }
  }
  return null;
}

/** The way a turn about a point at infinity moves the piece's point, all of it, as a curve like lineCurve's. `C`: the copy. */
export function horoCurve(horo, C = null) {
  const { p, A } = horo, a1 = apply3(A, p), a2 = apply3(A, a1), L = Math.sqrt(Math.max(1e-12, mink(a1, a1))), ts = [];
  for (let k = 0; k <= 24; k++) ts.push((2 / L) * Math.tan(0.4985 * Math.PI * (k / 12 - 1)));
  return { f: (s) => { const x = [p[0] + s * a1[0] + (s * s / 2) * a2[0], p[1] + s * a1[1] + (s * s / 2) * a2[1], p[2] + s * a1[2] + (s * s / 2) * a2[2]]; return onH(C ? apply3(C, x) : x); }, ts, few: ts.filter((_, k) => k % 3 === 0) };
}

/** A short way from a to b (the plane). */
export const wayCurve = ([a, b]) => ({ f: (t) => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), 1], ts: [0, 0.5, 1] });

const DEEP = 9, FLAT = 0.35, NEAR = 5;
/** So often a curve that is begun with few places is halved at the most: a part between two of those may be most of a curve about a point at infinity. */
const DEEP_OF_FEW = 20;
/**
 * The curve on the canvas: { rows: [[[x, y]…]…], long, size }. The rows are cut where the chart does not show the
 * curve or tears it apart; between two places the curve is followed until it is straight to a third of a pixel.
 * `long`: how many px of it lie on the canvas; `size`: the largest number of px that a unit of the curve's own length
 * takes between two of the places looked at first (`far(t0, t1)`: the curve's length between them, by default t1 − t0).
 * `out`: how far beside the canvas it is still followed, px.
 *
 * `lean`, px: the curve of a picture in motion, of which there are hundreds, by as few places as it may be told by: it is begun at the `few` of them that it has, a straight one is told by its
 * two ends, and it lies as far beside itself. Each of its rows has `per`: how many px a unit of the curve's length takes from the place before to each of its places.
 */
export function traceCurve({ f, ts, few, far }, at, W, H, out = 40, lean = 0) {
  const rows = [], flat = lean || FLAT, deep = lean ? DEEP_OF_FEW : DEEP, unit = far || ((a, b) => b - a), first = (lean && few) || ts, part = first === ts ? Infinity : 0.75 * Math.abs(unit(ts[0], ts[1]));
  let row = null, long = 0, size = 0;
  const off = (a, b, m) => (a[0] < -out && b[0] < -out && m[0] < -out) || (a[0] > W + out && b[0] > W + out && m[0] > W + out)
    || (a[1] < -out && b[1] < -out && m[1] < -out) || (a[1] > H + out && b[1] > H + out && m[1] > H + out);
  const inside = (p) => p[0] >= 0 && p[0] <= W && p[1] >= 0 && p[1] <= H;
  /** What a unit takes from a to b counts for the size, where one of them is in the picture. */
  const sized = (a, b, ta, tb) => { const l = Math.abs(unit(ta, tb)); if (a && b && l > 1e-12 && (inside(a) || inside(b))) size = Math.max(size, Math.hypot(b[0] - a[0], b[1] - a[1]) / l); };
  const step = (a, b, ta, tb) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!row) { row = [a]; rows.push(row); if (lean) row.per = [0]; }
    row.push(b);
    if (lean) { row.per.push(l / Math.max(1e-12, Math.abs(unit(ta, tb)))); if (row.length === 2) row.per[0] = row.per[1]; }
    if (inside(a) || inside(b)) long += l;
  };
  const seg = (ta, a, tb, b, d) => {
    if (!a && !b) { row = null; return; }
    const gap = a && b ? Math.hypot(b[0] - a[0], b[1] - a[1]) : Infinity;
    if (d >= deep) { if (gap < 12) step(a, b, ta, tb); else row = null; return; }
    // (two places of it that near are joined as they are: of the many small copies towards a rim that is half of the reckoning)
    if (gap < NEAR && inside(a) && inside(b)) { step(a, b, ta, tb); return; }
    const tm = (ta + tb) / 2, m = at(f(tm));
    // (a curve that is begun with few places is as large as it is at rest: by parts as long as those that it is looked at in then)
    if (Math.abs(unit(ta, tm)) > part) { sized(a, m, ta, tm); sized(m, b, tm, tb); }
    if (a && b && m) {
      if (off(a, b, m)) { row = null; return; }
      const am = Math.hypot(m[0] - a[0], m[1] - a[1]), mb = Math.hypot(b[0] - m[0], b[1] - m[1]);
      const bend = gap > 1e-9 ? Math.abs((m[0] - a[0]) * (b[1] - a[1]) - (m[1] - a[1]) * (b[0] - a[0])) / gap : am;
      // (nearly straight, and the middle about midway between the two: a tear puts it beside one of them)
      if (bend < flat && am + mb - gap < 1 && Math.max(am, mb) < 4 * Math.min(am, mb) + 2 && (d > 0 || gap < 400)) { if (lean) step(a, b, ta, tb); else { step(a, m, ta, tm); step(m, b, tm, tb); } return; }
    }
    seg(ta, a, tm, m, d + 1); seg(tm, m, tb, b, d + 1);
  };
  let ta = first[0], a = at(f(ta));
  for (let i = 1; i < first.length; i++) {
    const tb = first[i], b = at(f(tb));
    sized(a, b, ta, tb);
    seg(ta, a, tb, b, 0);
    ta = tb; a = b;
  }
  return { rows, long, size };
}
