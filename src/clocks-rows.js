// clocks-rows.js — the pieces of a scroll by a knot of a sheet (a fold of Peirce's squares or of Lee's triangles, an end of Mercator's strip): how they are cut into cells, which cells are one row,
// and how rows go into a path.
//
// A sheet has a full turn about its knot in half a turn, so what lies over a knot has no one place there, and what lies by it is bent. Such pieces of the band are laid in rows of cells, each cell where the sheet has it. A row lies between two lines
// right across the band. A line is laid once, with as many corners as it needs where it passes the knot, and the row before it and the row after it both end on it. So every side of a cell is the side of one other cell, to the last bit, or a side
// of the scroll: nothing can show between them at any zoom, nor at a front, which cuts all cells of a row at one share of it.
//
// (Until Wed 30 Dec 2026 each piece was cut in two over and over by itself, across its longer way, for as long as it was large beside its distance from the knot. Where a large cell met two small ones its side, which is straight, left a gap to the
// corner that the two shared: thin dark slits in a scroll by a fold, 100 by 10 px at six times. QUEUE.md had them, seen on 332 and × that day.)

import { SCROLLS } from './clocks.js';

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
const HAIR = 2e-5;         // in the sheet's units: .005 px as a map opens, .04 at eight times
const TOP = 11;            // how far up an end of the strip is closed: farther than any picture goes (at its own size the strip is in sight to 4.7, on an upright phone to 7.7)

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const apart = (a, b) => Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]) + (a[2] - b[2]) * (a[2] - b[2]));
/** The place p of the sheet, moved a hair away from q. */
const back = (p, q) => { const x = p[0] - q[0], y = p[1] - q[1], l = HAIR / (Math.sqrt(x * x + y * y) || 1); return [p[0] + l * x, p[1] + l * y]; };
/** How far the place m of the sheet stands from the straight way between a and b. */
const bend = (a, m, b) => { const x = b[0] - a[0], y = b[1] - a[1], l = Math.sqrt(x * x + y * y); return l > 1e-9 ? Math.abs(x * (m[1] - a[1]) - y * (m[0] - a[0])) / l : 0; };
/** Is it as far from there to a as to b, to a twentieth of both? */
const isMidway = (a, m, b) => { const x = Math.hypot(m[0] - a[0], m[1] - a[1]), y = Math.hypot(b[0] - m[0], b[1] - m[1]); return Math.abs(x - y) <= 0.05 * (x + y); };
const zb = [0, 0];

const ROWS = new WeakMap();
/**
 * The rows in a list of cells, for the time that they are laid as they are: where in the list each begins and ends, between which places of the ladder it lies, and does it go on from the row before it, on the very line that that one ends on?
 * (A cell goes on with a row where it has the last side of the cell before it for its first)
 */
export function rowsOf(cs) {
  let rows = ROWS.get(cs), row = null;
  if (rows) return rows;
  ROWS.set(cs, (rows = []));
  const same = (i, j) => cs[i] === cs[j] && cs[i + 1] === cs[j + 1];
  for (let q = 0; q < cs.length; q += NUMBERS) {
    if (row && cs[q + 8] === row.s0 && same(q, q - 6) && same(q + 2, q - 8)) row.to = q + NUMBERS;
    else rows.push((row = { from: q, to: q + NUMBERS, s0: cs[q + 8], s1: cs[q + 9], goesOn: false }));
  }
  rows.forEach((r, i) => { const p = rows[i - 1]; r.goesOn = !!p && r.s0 === p.s1 && same(r.from, p.from + 2) && same(r.to - 6, p.to - 8); });
  return rows;
}
/**
 * Such rows, one after another, from the place lo of the first to the place hi of the last, as one shape into the path g: up along their left side, across the last line, down along the right side and back across the first, the way round that the
 * band goes (clocks-outline.js, band). The line between two rows would go there and back again: it is no part of the shape, and nothing can show on it.
 */
function shapeInto(g, cs, rows, lo, hi) {
  const first = rows[0], last = rows[rows.length - 1], a = Math.max(0, lo - first.s0) / (first.s1 - first.s0), b = Math.min(1, (hi - last.s0) / (last.s1 - last.s0));
  let x = NaN, y = NaN;
  // (from the corner i of the cell at q the share f of the way to its corner j. Two that are one place are gone to once)
  const go = (q, i, j, f) => { const u = cs[q + i] + f * (cs[q + j] - cs[q + i]), v = cs[q + i + 1] + f * (cs[q + j + 1] - cs[q + i + 1]); if (u === x && v === y) return; if (x !== x) g.moveTo(u, v); else g.lineTo(u, v); x = u; y = v; };
  go(first.from, 0, 2, a);
  for (const row of rows) go(row.from, 0, 2, row === last ? b : 1);
  for (let q = last.from; q < last.to; q += NUMBERS) go(q, 6, 4, b);
  for (let i = rows.length - 1; i >= 0; i--) go(rows[i].to - NUMBERS, 6, 4, i ? 0 : a);
  for (let q = first.to - NUMBERS; q > first.from; q -= NUMBERS) go(q, 0, 2, a);
}
/** Of the cells cs all that lies between the places lo and hi of the ladder, into the path g. → was there any? */
export function cellsInto(g, cs, lo = 0, hi = Infinity) {
  let on = [], any = false;
  for (const row of rowsOf(cs)) {
    const isIn = Math.min(hi, row.s1) > Math.max(lo, row.s0) + 1e-9;
    if (on.length && !(isIn && row.goesOn)) { shapeInto(g, cs, on, lo, hi); on = []; }
    if (isIn) { on.push(row); any = true; }
  }
  if (on.length) shapeInto(g, cs, on, lo, hi);
  return any;
}

/**
 * The band of a scroll as it lies on the ball, for the cutting: `X`, the places of its outline there (clocks-square.js); `hand`, the sheet's own (peirce-table.js, sheetHand).
 * → cut(from, to, cells): the pieces from the rung `from` to the rung `to`, into the list `cells`. The rest of the scroll ends on these two rungs, straight across, and so does what is laid here.
 */
export function rowsOnSheet(M, X, hand) {
  const n = M.n, last = M.rl.length - 1, at = (i) => ((i % n) + n) % n, { along, least } = hand.cuts, across = M === SCROLLS[0] ? hand.cuts.finest : hand.cuts.across, ofBall = (i) => [X[3 * i], X[3 * i + 1], X[3 * i + 2]];

  // ---- the band on the ball
  // (a side of the band, from its point i to the next, `d` on round the outline: the four places of the curve that the rest of the outline is drawn by, clocks-outline.js, smoothRun)
  const curve = (i, d) => { const [h, p, q, g] = [-d, 0, d, 2 * d].map((e) => ofBall(at(i + e))); return [p, p.map((x, c) => x + (q[c] - h[c]) / 6), q.map((x, c) => x - (g[c] - p[c]) / 6), q]; };
  const onCurve = ([p, a, b, q], g) => { const r = 1 - g, x = r * r * r, y = 3 * r * r * g, z = 3 * r * g * g, w = g * g * g; return [x * p[0] + y * a[0] + z * b[0] + w * q[0], x * p[1] + y * a[1] + z * b[1] + w * q[1], x * p[2] + y * a[2] + z * b[2] + w * q[2]]; };
  let piece = -1, left = null, right = null;
  /** The two ends of the line across the band at the place s of the ladder, on the piece from the rung k: on its left side and on its right one. */
  const ends = (s, k) => { if (k !== piece) { piece = k; left = curve(M.tip + k, 1); right = curve(M.tip - k, -1); } return [onCurve(left, s - k), onCurve(right, s - k)]; };
  /** The place of the ball on such a line, the part t of the way across. */
  const spot = ([l, r], t) => { const w = 1 - t, x = w * l[0] + t * r[0], y = w * l[1] + t * r[1], z = w * l[2] + t * r[2], a = Math.sqrt(x * x + y * y + z * z) || 1; return [x / a, y / a, z / a]; };
  /** How far the middle between two places is from the nearest knot. */
  const gap = (p, q) => { const x = p[0] + q[0], y = p[1] + q[1], z = p[2] + q[2], l = Math.sqrt(x * x + y * y + z * z) || 1; return hand.toKnot(x / l, y / l, z / l); };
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
    // (it begins in the copy of the ball that lies on the sheet first: which copies are in sight is told from that one, sphere-chart.js, sheetCopies)
    let s0 = from, z0 = [0, 1].map((t) => { hand.of(spot(ends(from, from), t), zb); return [zb[0], zb[1]]; });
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
   * from the knot. `knot`: which of the corners is one; -1, none. (`z`, their places on the sheet, and `after`: laySheet). `beside`: the places of the lines next to it on the ladder
   */
  function lineAt({ s, left }, knots, beside) {
    const k = Math.min(Math.floor(s), last - 1), two = ends(s, k), on = knots.find((q) => q.isIn && q.s === s), line = { s, t: [0], p: [spot(two, 0)], z: [left], after: null, knot: -1 };
    // (from a knot the first step is no longer than it is to the lines next to it: seen from the end of a longer one those have a bend)
    const wayTo = (x) => { const two = ends(x, Math.min(Math.floor(x), last - 1)), [l, r] = two, e = [r[0] - l[0], r[1] - l[1], r[2] - l[2]]; return apart(on.q, spot(two, Math.min(1, Math.max(0, (dot(on.q, e) - dot(l, e)) / (dot(e, e) || 1))))); };
    const first = on ? Math.max(DOT, Math.min(least, ...beside.map(wayTo))) : 0;
    // (by a tip of the scroll the steps are short beside the way to the tip, too: a longer one would pass it by)
    const toTip = k === 0 || k === last - 1 ? apart(spot(two, 0.5), ofBall(at(M.tip + (k && last)))) : 9;
    const isShort = (p, q) => { const h = apart(p, q), g = gap(p, q); return h < DOT || (across * h <= g && h * h <= 2 * g * toTip); };
    const go = (t0, p0, t1, p1) => {
      const cut = knots.find(({ t, isIn }) => isIn && t > t0 && t < t1);
      if (on && (t0 === on.t || t1 === on.t) ? apart(p0, p1) <= first : !(on && cut === on) && isShort(p0, p1)) { line.t.push(t1); line.p.push(p1); return; }
      const t = cut ? cut.t : 0.5 * (t0 + t1), p = cut && cut === on ? on.q : spot(two, t);
      go(t0, p0, t, p);
      if (p === on?.q) line.knot = line.t.length - 1;
      go(t, p, t1, p1);
    };
    go(0, line.p[0], 1, spot(two, 1));
    return line;
  }
  /**
   * Where the lines are on the sheet: from the left end each corner near the one before it. Past a knot a line has two ways to go on, half a turn apart (round an end of the strip a whole one): `z`, as
   * the row before it goes, and `after`, as the row after it does. The two meet in the picture where one copy of the ball ends and the next begins, whose places agree to some thousandth of a px: so the row after it starts a hair before it there.
   * An end of the strip itself has no place: null.
   */
  function laySheet(lines) {
    for (const { p, knot, z } of lines) for (let j = 1; j <= (knot < 0 ? p.length - 1 : knot); j++) z.push(j === knot && hand.end ? null : place(p[j], z[j - 1]));
    lines.forEach((line, i) => {
      if (line.knot < 0) return;
      const { p, knot, z } = line, beyond = (beside) => { const rest = []; for (let j = p.length - 1, by = beside.z.at(-1); j > knot; j--) rest.unshift((by = place(p[j], by))); return [...z, ...rest]; };
      const end = lines[i + 1].z.at(-1), over = beyond(lines[i + 1]), far = over.at(-1), [x, y] = back(far, end);
      line.after = over.map((q, j) => (j > knot ? [q[0] + x - far[0], q[1] + y - far[1]] : q)); line.z = beyond(lines[i - 1]);
    });
  }
  /** The first line and the last are straight, as the rest of the scroll ends there, and a hair over that end. What a line has aside of a straight one fades in over half the width of the band, or as far as to the next knot or to the other end. */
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
    // (but for a tip of the scroll, which has nothing beyond)
    for (const [line, { z }] of [[lines[0], lines[1]], [lines.at(-1), lines.at(-2)]]) { const [a, b] = [line.z[0], line.z.at(-1)]; line.z = line.s > 0 && line.s < last ? [back(a, z[0]), back(b, z.at(-1))] : [a, b]; line.t = [0, 1]; line.p = [line.p[0], line.p.at(-1)]; }
  }

  // ---- the rows
  /** The row between two lines, from the left side of the band to the right: a step of the one line and the same of the other for a cell, or, where one line has shorter steps, a step of that and a corner of the other. */
  function row(lo, hi, cells) {
    const a = lo.after || lo.z, b = hi.z, s = lo.t, t = hi.t;
    for (let i = 0, j = 0; i + 1 < s.length || j + 1 < t.length;) {
      // (x, y: the middles of the next steps, twice. Of two that differ the one that leaves the shorter way across, on the ball: an end of the strip is a place there as any other)
      const x = i + 1 < s.length ? s[i] + s[i + 1] : 9, y = j + 1 < t.length ? t[j] + t[j + 1] : 9, isBoth = Math.abs(x - y) < 1e-9, isFirst = x === 9 || y === 9 ? x < y : apart(lo.p[i + 1], hi.p[j]) < apart(lo.p[i], hi.p[j + 1]);
      const i1 = isBoth || isFirst ? i + 1 : i, j1 = isBoth || !isFirst ? j + 1 : j, corners = [a[i], b[j], b[j1], a[i1]];
      if (corners.includes(null)) closeEnd(corners, lo, hi, cells);
      else cells.push(...corners[0], ...corners[1], ...corners[2], ...corners[3], lo.s, hi.s, i || j ? 0 : 1, i1 + 1 < s.length || j1 + 1 < t.length ? 0 : 1);
      i = i1; j = j1;
    }
  }
  /** A cell with an end of the strip for a corner: over each step round its other corners the strip is there from side to side up to TOP, full once the front has passed the end. */
  function closeEnd(corners, lo, hi, cells) {
    const from = corners.indexOf(null), round = [1, 2, 3].map((d) => corners[(from + d) % 4]).filter((z, i, all) => z && z !== all[i - 1]), isAfter = lo.knot >= 0, s0 = isAfter ? lo.s : Math.max(lo.s, hi.s - 1e-3), s1 = isAfter ? Math.min(hi.s, lo.s + 1e-3) : hi.s;
    for (let i = 0; i + 1 < round.length; i++) { const [p, q] = [round[i], round[i + 1]], top = Math.sign(p[1]) * Math.max(TOP, Math.abs(p[1]) + 1, Math.abs(q[1]) + 1); cells.push(p[0], p[1], q[0], q[1], q[0], top, p[0], top, s0, s1, 0, 0); }
  }

  return (from, to, cells) => {
    const knots = [];
    for (let k = from; k < to; k++) { const q = knotBy(k); if (q && !knots.some(({ s }) => Math.abs(s - q.s) < SNAP)) knots.push(q); }
    const lines = linesAlong(from, to, knots).map((line, i, all) => lineAt(line, knots, [all[i - 1]?.s, all[i + 1]?.s]));
    laySheet(lines);
    straightenEnds(lines);
    for (let i = 0; i + 1 < lines.length; i++) row(lines[i], lines[i + 1], cells);
  };
}
