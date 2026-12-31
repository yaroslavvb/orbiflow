// clocks-rows.js — the pieces of a scroll by a knot of a sheet (a fold of Peirce's squares or of Lee's triangles, an end of Mercator's strip): how they are cut into cells, which cells are one row,
// and how a scroll of which some is cut so goes into a path.
//
// A sheet has a full turn about its knot in half a turn, so what lies over a knot has no one place there, and what lies by it is bent. Such pieces of the band are laid in rows of cells, each cell where the sheet has it. A row lies between two lines
// right across the band. A line is laid once, with as many corners as it needs where it passes the knot, and the row before it and the row after it both end on it; the first line and the last are those on which the rest of the band ends. So every side
// of a cell is the side of one other cell, to the last bit, or a side of the scroll: nothing can show between them at any zoom, nor at a front, which cuts all cells of a row at one share of it. (Past a knot the next copy of the ball goes on, and
// there the two lie a hair over each other.) The mesh has a strip of triangles for each row; on a canvas a scroll is one shape, its rows and the rest of its band together.
//
// (Until Wed 30 Dec 2026 each piece was cut in two over and over by itself, across its longer way, for as long as it was large beside its distance from the knot. Where a large cell met two small ones its side, which is straight, left a gap to the
// corner that the two shared: thin dark slits in a scroll by a fold, 100 by 10 px at six times. QUEUE.md had them, seen on 332 and × that day.)

import { SCROLLS } from './clocks.js';
import { smoothRun } from './clocks-outline.js';
import { MERC_END } from './sphere-sheet.js';

/**
 * A cell is twelve numbers:
 *   0 to 7    its corners on the sheet: one on the line that its row begins on, the one across from it on the line that the row ends on, the next on that line, and the next on the first
 *   8, 9      the places of the two lines on the scroll's ladder (clocks.js, scrollOf); a cell is on one rung
 *   10, 11    is the way from its first corner to its second a side of the scroll, and the way from its fourth to its third?
 */
const NUMBERS = 12;

const SNAP = 1e-4;         // two places of the ladder nearer to each other than this, in rungs, are one
const RIM = 1e-5;          // a knot on a side of the band is taken for one so far inside, in widths of it
const DOT = 1e-6;          // a step on the ball shorter than this is not cut
const OFF = 5e-4;          // a side of the scroll stands no farther from its curve, in the sheet's units: a tenth of a px as the maps open on his laptop
const FADE = 0.15;         // half the width of a band, by its scroll's reach
const HAIR = 5e-5;         // by so much two copies of the ball lie over each other past a knot, in the sheet's units: a tenth of a px at eight times
const LAP = 0.75;          // … on a canvas, css px. Chrome smooths the edges of a path, and where two lie on one another it may leave specks
const TOP = MERC_END + 1;  // how far up a line goes over an end of the strip: above whatever the map puts there, and farther than any picture goes (at its own size the strip is in sight to 4.7, on an upright phone to 7.7)

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const apart = (a, b) => Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]) + (a[2] - b[2]) * (a[2] - b[2]));
/** How far the place m of the sheet stands from the straight way between a and b. */
const bend = (a, m, b) => { const x = b[0] - a[0], y = b[1] - a[1], l = Math.sqrt(x * x + y * y); return l > 1e-9 ? Math.abs(x * (m[1] - a[1]) - y * (m[0] - a[0])) / l : 0; };
/** Is it as far from there to a as to b, to a twentieth of both? */
const isMidway = (a, m, b) => { const x = Math.hypot(m[0] - a[0], m[1] - a[1]), y = Math.hypot(b[0] - m[0], b[1] - m[1]); return Math.abs(x - y) <= 0.05 * (x + y); };
const zb = [0, 0];

const ROWS = new WeakMap();
/** The rows in a list of cells, for the time that they are laid as they are: where in the list each begins and ends, and between which places of the ladder it lies. (A cell goes on with a row where it has the last side of the cell before it for its first) */
export function rowsOf(cs) {
  let rows = ROWS.get(cs), row = null;
  if (rows) return rows;
  ROWS.set(cs, (rows = []));
  for (let q = 0; q < cs.length; q += NUMBERS) {
    if (row && cs[q + 8] === row.s0 && isOne(cs, q, q - 6) && isOne(cs, q + 2, q - 8)) row.to = q + NUMBERS;
    else rows.push((row = { from: q, to: q + NUMBERS, s0: cs[q + 8], s1: cs[q + 9] }));
  }
  return rows;
}
/** Are the corners at i and at j of the list one place? */
const isOne = (cs, i, j) => cs[i] === cs[j] && cs[i + 1] === cs[j + 1];
/** The corners of the line that a row begins on (i = 0, j = 6) or ends on (2, 4), from the left side of the band to the right: where in the list each stands, once. */
const cornersOf = (cs, { from, to }, i, j) => { const at = [from + i]; for (let q = from + j; q < to; q += NUMBERS) if (!isOne(cs, q, at.at(-1))) at.push(q); return at; };

/**
 * What there is of a scroll on a sheet, piece after piece up its ladder. `it`: the places `pts` of its outline, the `runs` of its band (clocks-pieces.js) and its `cells`, all three as one copy of the ball has them. A piece is a run, { s0, s1 }, or a row.
 *   goesOn   it begins on the line that the one before it ends on
 *   slit     … but only as far as to a knot, past which the one before goes on in this copy of the ball and this one in the next: the corners of the line there, past the knot as the one before has them, and from the knot on as this one has them. Else null
 */
function piecesOf(it) {
  if (it.pieces) return it.pieces;
  const { runs = [], cells: cs } = it, all = rowsOf(cs).slice();
  for (let r = 0; r < runs.length; r += 2) all.push({ s0: runs[r], s1: runs[r + 1] });
  all.sort((a, b) => a.s0 - b.s0);
  return (it.pieces = all.map((one, i) => {
    const was = all[i - 1], goesOn = was?.s1 === one.s0;
    // (the line between two rows is one line but past a knot, and so it is if its right end is one place)
    if (!goesOn || !was.to || !one.to || isOne(cs, was.to - 8, one.to - 6)) return { ...one, goesOn, slit: null };
    const a = cornersOf(cs, was, 2, 4), b = cornersOf(cs, one, 0, 6), j = a.findIndex((q, k) => !isOne(cs, q, b[k]));
    return { ...one, goesOn: j > 0, slit: j > 0 ? [a.slice(j), b.slice(j - 1)] : null };
  }));
}
/**
 * Pieces that go on from one another, from the place lo of the ladder to the place hi, into the path g, as one shape, the way round that the band goes (clocks-outline.js, band): up their left side, across, down the right side, with every slit in it, and back across the first. No line between two of
 * them is in it. (As shapes of their own, a quarter of a px over each other, Chrome left a line a px high and a fifth darker there, right across a scroll, in one view of twenty; on small maps in one of seven. Thu 31 Dec 2026)
 */
function shapeInto(g, it, M, on, lo, hi) {
  const { pts, cells: cs } = it, { n, tip } = M, first = on[0], last = on.at(-1), from = (one) => Math.max(lo, one.s0), till = (one) => Math.min(hi, one.s1), share = (one, s) => (s - one.s0) / (one.s1 - one.s0);
  let x = NaN, y = NaN;                                       // (where the path stands. NaN: it has not begun)
  const to = (u, v) => { if (u === x && v === y) return; if (x !== x) g.moveTo(u, v); else g.lineTo(u, v); x = u; y = v; };
  // (from the corner i of the cell at q the share f of the way to its corner j; and a side of a run, from the place a round the outline to the place b)
  const go = (q, i, j, f) => to(cs[q + i] + f * (cs[q + j] - cs[q + i]), cs[q + i + 1] + f * (cs[q + j + 1] - cs[q + i + 1])), run = (a, b) => { smoothRun(g, pts, n, a, b, x !== x); x = y = Infinity; };
  if (first.to) go(first.from, 0, 2, share(first, from(first)));
  for (const one of on) if (one.to) go(one.from, 0, 2, share(one, till(one))); else run(tip + from(one), tip + till(one));
  if (last.to) for (let q = last.from; q < last.to; q += NUMBERS) go(q, 6, 4, share(last, till(last)));
  for (const one of on.slice().reverse()) {
    if (!one.to) { run(tip - till(one), tip - from(one)); continue; }
    const q = one.to - NUMBERS;
    go(q, 6, 4, share(one, from(one)));
    if (!one.slit || one === first) continue;
    // (in to the knot, LAP over what the next copy of the ball has there, and out again)
    const [out, [knot, ...back]] = one.slit, u = cs[q + 6] - cs[q + 4], v = cs[q + 7] - cs[q + 5], k = LAP / (it.S ?? 1) / (Math.sqrt(u * u + v * v) || 1);
    for (const j of back.reverse()) to(cs[j] + k * u, cs[j + 1] + k * v);
    for (const j of [knot, ...out]) to(cs[j], cs[j + 1]);
  }
  if (first.to) for (let q = first.to - NUMBERS; q > first.from; q -= NUMBERS) go(q, 0, 2, share(first, from(first)));
}
/** Of a scroll on a sheet (piecesOf; `S`: how many css px a unit of its places is, 1 where they are px) all that lies between the places lo and hi of the ladder, into the path g. → was there any? */
export function piecesInto(g, it, M, lo = 0, hi = Infinity) {
  let on = [], any = false;
  for (const one of piecesOf(it)) {
    if (one.s0 >= hi) break;
    if (!(Math.min(hi, one.s1) > Math.max(lo, one.s0) + 1e-9)) continue;
    if (on.length && !one.goesOn) { shapeInto(g, it, M, on, lo, hi); on = []; }
    on.push(one); any = true;
  }
  if (any) shapeInto(g, it, M, on, lo, hi);
  return any;
}
/** And its two sides, as lines, into the path e. (A run's arcs lean on all of the outline's places, those by a knot too: the outline has no corner where the rows begin) */
export function sidesInto(e, it, M) {
  const { pts, cells: cs } = it, { n, tip } = M, line = (q, i, j) => { e.moveTo(cs[q + i], cs[q + i + 1]); e.lineTo(cs[q + j], cs[q + j + 1]); };
  for (const { from, to, s0, s1 } of piecesOf(it)) {
    if (to) { line(from, 0, 2); line(to - NUMBERS, 6, 4); } else { smoothRun(e, pts, n, tip + s0, tip + s1, true); smoothRun(e, pts, n, tip - s1, tip - s0, true); }
  }
}

/**
 * The band of a scroll as it lies on the ball, for the cutting: `X`, the places of its outline there, and `L`, those on the sheet, as far as they are known (clocks-square.js); `hand`, the sheet's own (peirce-table.js, sheetHand).
 * → cut(from, to, cells): the pieces from the rung `from`, whose places are in L, to the rung `to`, into the list `cells`, and the places of the rungs after `from` into L. The rest of the scroll ends on these two rungs, straight across from the one place of the outline to the other, and what is laid here
 * begins and ends there, to the last bit.
 */
export function rowsOnSheet(M, X, L, hand) {
  const n = M.n, last = M.rl.length - 1, at = (i) => ((i % n) + n) % n, { along, least } = hand.cuts, across = M === SCROLLS[0] ? hand.cuts.finest : hand.cuts.across, ofBall = (i) => [X[3 * i], X[3 * i + 1], X[3 * i + 2]];

  // ---- the band on the ball
  // (a side of the band, from its point i to the next, `d` on round the outline: the four places of the curve that the rest of the outline is drawn by, clocks-outline.js, smoothRun)
  const curve = (i, d) => { const [h, p, q, g] = [-d, 0, d, 2 * d].map((e) => ofBall(at(i + e))); return [p, p.map((x, c) => x + (q[c] - h[c]) / 6), q.map((x, c) => x - (g[c] - p[c]) / 6), q]; };
  const onCurve = ([p, a, b, q], g) => { const r = 1 - g, x = r * r * r, y = 3 * r * r * g, z = 3 * r * g * g, w = g * g * g; return [x * p[0] + y * a[0] + z * b[0] + w * q[0], x * p[1] + y * a[1] + z * b[1] + w * q[1], x * p[2] + y * a[2] + z * b[2] + w * q[2]]; };
  const sides = [];
  /** The two ends of the line across the band at the place s of the ladder, on the piece from the rung k: on its left side and on its right one. */
  const ends = (s, k) => { const [l, r] = (sides[k] ||= [curve(M.tip + k, 1), curve(M.tip - k, -1)]); return [onCurve(l, s - k), onCurve(r, s - k)]; };
  /** The place of the ball on such a line, the part t of the way across. */
  const spot = ([l, r], t) => { const w = 1 - t, x = w * l[0] + t * r[0], y = w * l[1] + t * r[1], z = w * l[2] + t * r[2], a = Math.sqrt(x * x + y * y + z * z) || 1; return [x / a, y / a, z / a]; };
  /** How far the middle between two places is from the nearest knot. */
  const gap = (p, q) => { const x = p[0] + q[0], y = p[1] + q[1], z = p[2] + q[2], l = Math.sqrt(x * x + y * y + z * z) || 1; return hand.toKnot(x / l, y / l, z / l); };
  /** The two ends of a rung, where the outline has them. */
  const rung = (k) => [M.tip + k, M.tip - k].map((i) => [L[2 * at(i)], L[2 * at(i) + 1]]);
  /** Where the sheet has the place p of the ball, of all its places there the one nearest to `by`. */
  const place = (p, by) => { hand.near(p, by[0], by[1], zb); return [zb[0], zb[1]]; };

  /** Where the piece from the rung k passes the knot q that is nearest to it: at the place s of the ladder, and there at the part t of the way across (below 0 and above 1: beside the band). Null: nowhere near. */
  function knotBy(k) {
    const q = hand.knot(...spot(ends(k + 0.5, k), 0.5)), side = (s) => { const [l, r] = ends(s, k); return dot(cross(l, r), q); };
    let a = k ? k : 1e-3, b = k + 1 < last ? k + 1 : last - 1e-3;            // (at a tip of the scroll the band has no width)
    const way = Math.sign(side(a));
    if (side(b) * way > 0) return null;
    for (let i = 0; i < 40; i++) { const m = 0.5 * (a + b); if (side(m) * way > 0) a = m; else b = m; }
    const s = Math.abs(a - Math.round(a)) < SNAP ? Math.round(a) : a, [l, r] = ends(s, k), up = cross(l, r), x = dot(cross(q, r), up), y = dot(cross(l, q), up), t = y / (x + y);
    return x + y > 0 && t > -1 && t < 2 ? { s, t: Math.abs(t) < RIM ? RIM : Math.abs(1 - t) < RIM ? 1 - RIM : t, q, isIn: t > -RIM && t < 1 + RIM } : null;
  }

  // ---- the lines
  /** Where the lines stand on the ladder: on each rung, where a knot is, and between these wherever a side of the scroll bends more than OFF on the way, or a knot in the band is near. → of each { s, left }: its place there, and on the sheet that of its left end, from line to line on along that side. */
  function linesAlong(from, to, knots) {
    let s0 = from, z0 = rung(from);
    const out = [{ s: s0, left: z0[0] }];
    // (is the way from s0 to s1 short where it passes a knot in the band, or begins at one?)
    const isShort = ({ s, t, isIn }, s0, s1, k) => { if (!isIn) return true; const p = spot(ends(s0, k), t), q = spot(ends(s1, k), t), h = apart(p, q); return s === s0 || s === s1 ? h <= least : along * h <= gap(p, q); };
    // (z0, z1: where the sheet has the two ends of the line at s0, and those at s1. Where a side keeps its pace it bends evenly, and a half of it stands a quarter as far from its curve, a third a ninth: there it is cut in so many at once, and nobody asks for their middles)
    const cut = (k, s0, z0, s1, z1) => {
      const s = 0.5 * (s0 + s1), two = ends(s, k), z = z0.map((by, t) => place(spot(two, t), by)), isLast = s1 - s0 < 2 * SNAP;
      const parts = isLast ? 1 : Math.ceil(Math.sqrt(Math.max(OFF, bend(z0[0], z[0], z1[0]), bend(z0[1], z[1], z1[1])) / OFF));
      if (isLast || (knots.every((q) => isShort(q, s0, s1, k)) && (parts < 2 || (parts < 4 && isMidway(z0[0], z[0], z1[0]) && isMidway(z0[1], z[1], z1[1]))))) {
        for (let i = 1, left = z0[0]; i < parts; i++) { const x = s0 + (i / parts) * (s1 - s0); out.push({ s: x, left: (left = 2 * i === parts ? z[0] : place(spot(ends(x, k), 0), left)) }); }
        out.push({ s: s1, left: z1[0] });
      } else { cut(k, s0, z0, s, z); cut(k, s, z, s1, z1); }
    };
    for (let k = from; k < to; k++) for (const s1 of [...knots.map(({ s }) => s).filter((s) => s > k && s < k + 1), k + 1]) {
      const two = ends(s1, k), z1 = z0.map((by, t) => place(spot(two, t), by));
      cut(k, s0, z0, s1, z1);
      s0 = s1; z0 = z1;
    }
    return out;
  }
  /**
   * The line at the place s of the ladder: { s, t, p, z, after, knot }: how far across each of its corners is, 0 on the left side of the band and 1 on the right, and where on the ball. A step from one to the next is short beside its distance
   * from the knot. `knot`: which of the corners is one, the first of two where it is an end of the strip; -1, none. (`z`, their places on the sheet, and `after`: laySheet)
   */
  function lineAt({ s, left }, knots) {
    const k = Math.min(Math.floor(s), last - 1), two = ends(s, k), on = knots.find((q) => q.isIn && q.s === s), line = { s, t: [0], p: [spot(two, 0)], z: [left], after: null, knot: -1 };
    // (by a tip of the scroll the steps are short beside the way to the tip, too: a longer one would pass it by)
    const toTip = k === 0 || k === last - 1 ? apart(spot(two, 0.5), ofBall(at(M.tip + (k && last)))) : 9;
    const isShort = (p, q) => { const h = apart(p, q), g = gap(p, q); return h < DOT || (across * h <= g && h * h <= 2 * g * toTip); };
    const go = (t0, p0, t1, p1) => {
      const cut = knots.find(({ t, isIn }) => isIn && t > t0 && t < t1);
      if (on && (t0 === on.t || t1 === on.t) ? apart(p0, p1) <= least : !(on && cut === on) && isShort(p0, p1)) { line.t.push(t1); line.p.push(p1); return; }
      const t = cut ? cut.t : 0.5 * (t0 + t1), p = cut && cut === on ? on.q : spot(two, t);
      go(t0, p0, t, p);
      if (p === on?.q) { line.knot = line.t.length - 1; if (hand.end) { line.t.push(t); line.p.push(p); } }
      go(t, p, t1, p1);
    };
    go(0, line.p[0], 1, spot(two, 1));
    return line;
  }
  /**
   * Where the lines are on the sheet: from the left end each corner near the one before it. Past a knot a line has two ways to go on, half a turn apart (round an end of the strip a whole one): `z`, as the row before it goes, and `after`, as the row
   * after it does, a hair back: in the picture that is where one copy of the ball ends and the next begins.
   * An end of the strip has no place: there a line goes straight up as far as TOP, across, and down again.
   */
  function laySheet(lines) {
    const up = hand.end ? 1 : 0, above = (z) => [z[0], Math.sign(z[1]) * TOP];
    for (const { p, knot, z } of lines) for (let j = 1; j <= (knot < 0 ? p.length - 1 : knot); j++) z.push(j === knot && up ? above(z[j - 1]) : place(p[j], z[j - 1]));
    lines.forEach((line, i) => {
      if (line.knot < 0) return;
      const { p, knot, z } = line, next = lines[i + 1].z, beyond = (beside) => { const rest = []; for (let j = p.length - 1, by = beside.at(-1); j > knot + up; j--) rest.unshift((by = place(p[j], by))); if (up) rest.unshift(above(rest[0])); return [...z, ...rest]; };
      const over = beyond(next), [u, v] = [0, 1].map((c) => over.at(-1)[c] - next.at(-1)[c]), k = HAIR / (Math.sqrt(u * u + v * v) || 1);
      line.after = over.map((q, j) => (j > knot ? [q[0] + k * u, q[1] + k * v] : q)); line.z = beyond(lines[i - 1].z);
    });
  }
  /** The first line and the last are those that the rest of the scroll ends on, straight. What a line has aside of a straight one fades in over half the width of the band, or as far as to the next knot or to the other end. */
  function straightenEnds(lines) {
    const far = (s) => { const k = Math.min(Math.floor(s), last - 1); return M.rl[k] + (s - k) * (M.rl[k + 1] - M.rl[k]); }, stops = lines.filter((l, i) => l.knot >= 0 || !i || i === lines.length - 1);
    const asides = [[stops[0], stops[1]], [stops.at(-1), stops.at(-2)]].map(([{ s, t, z }, next]) => {
      const a = z[0], b = z.at(-1), aside = z.map(([x, y], j) => [a[0] + t[j] * (b[0] - a[0]) - x, a[1] + t[j] * (b[1] - a[1]) - y]);
      return { from: far(s), long: Math.min(FADE, Math.abs(far(next.s) - far(s))), of: (x) => { let j = 1; while (t[j] < x) j++; const f = (x - t[j - 1]) / (t[j] - t[j - 1]); return [0, 1].map((c) => aside[j - 1][c] + f * (aside[j][c] - aside[j - 1][c])); } };
    });
    for (const line of lines) for (const { from, long, of } of asides) {
      const w = 1 - Math.abs(far(line.s) - from) / long;
      if (w > 0 && line.knot < 0) line.z = line.z.map((z, j) => { const o = of(line.t[j]); return [z[0] + w * o[0], z[1] + w * o[1]]; });
    }
    for (const line of [lines[0], lines.at(-1)]) { line.z = rung(line.s); line.t = [0, 1]; line.p = [line.p[0], line.p.at(-1)]; }
  }

  // ---- the rows
  /** The row between two lines, from the left side of the band to the right: a step of the one line and the same of the other for a cell, or, where one line has shorter steps, a step of that and a corner of the other. */
  function row(lo, hi, cells) {
    const a = lo.after || lo.z, b = hi.z, s = lo.t, t = hi.t;
    for (let i = 0, j = 0; i + 1 < s.length || j + 1 < t.length;) {
      // (x, y: the middles of the next steps, twice. Of two that differ the one that leaves the shorter way across, on the ball: an end of the strip is a place there as any other)
      const x = i + 1 < s.length ? s[i] + s[i + 1] : 9, y = j + 1 < t.length ? t[j] + t[j + 1] : 9, isBoth = Math.abs(x - y) < 1e-9, isFirst = x === 9 || y === 9 ? x < y : apart(lo.p[i + 1], hi.p[j]) < apart(lo.p[i], hi.p[j + 1]);
      const i1 = isBoth || isFirst ? i + 1 : i, j1 = isBoth || !isFirst ? j + 1 : j, p = a[i], q = b[j], u = b[j1], v = a[i1];
      cells.push(p[0], p[1], q[0], q[1], u[0], u[1], v[0], v[1], lo.s, hi.s, i || j ? 0 : 1, i1 + 1 < s.length || j1 + 1 < t.length ? 0 : 1);
      i = i1; j = j1;
    }
  }

  return (from, to, cells) => {
    const knots = [];
    for (let k = from; k < to; k++) { const q = knotBy(k); if (q && !knots.some(({ s }) => Math.abs(s - q.s) < SNAP)) knots.push(q); }
    const lines = linesAlong(from, to, knots).map((line) => lineAt(line, knots));
    laySheet(lines);
    for (const { s, z } of lines) if (s > from && Number.isInteger(s)) { L.set(z[0], 2 * at(M.tip + s)); L.set(z.at(-1), 2 * at(M.tip - s)); }
    straightenEnds(lines);
    for (let i = 0; i + 1 < lines.length; i++) row(lines[i], lines[i + 1], cells);
  };
}
