// skin-crown.js — a mirror with corners on a painted figure: the crown on its neck, or the whole Möbius band where there is nothing but
// a cross-cap beside it. Pure: no DOM, no WebGL.
//
// Unfold's sheet has a mirror's corners where its two leaves meet, or alike on both. The page's figure has them evenly round the crown, a quarter turn
// from there, and any corners at all. So a painted figure takes the body of its sheet from the surface that has a plain mirror in the crown's place, and the crown
// is put on as a ring of its own: rows round it from its foot to its rim, as the page draws them (rim.js), and at each corner at infinity the page's open end.
// A place in the pattern is told from the crown's neck, a closed line there: how far along it, and how far out from it, square to it. At its foot the ring
// goes along the neck as the body does. Toward the rim it goes a little faster here and slower there, until every corner of the figure stands on one of the pattern's.
//
//   crownChart(model, k)       the crown k of the surface as the pattern has it, told from its neck
//   cupOn(piece, end)          the figure's crown on the neck `end` of a ball; bandOn(piece) the figure's Möbius band
//   rimLines(shape)            the crown's mirrors on the figure, as lines
//   ringOn(shape, foot)        the ring: its points on the figure, its triangles, and what of it is sewn to what (foot: the points of the body that it stands on)
//   ring.fit(chart, u0, dir)   which corner of the pattern stands on which of the figure's: null where they do not go
//   ring.places(chart, fit, …) where its points lie in the pattern

import { cupOf, bandPoint, bandRim } from './rim.js';
import { HORN_LEN, endHalf } from './open-end.js';
import { FLIP_Y, I3, ORIGIN, apply, dist, footOn, inv, mdot, mul, tx, unitPt } from './hyp.js';
import { geometry } from './tree.js';

const TAU = 2 * Math.PI, wrap = (x, one) => x - one * Math.floor(x / one);

// ---- in the pattern -----------------------------------------------------------------------------------------------------

/** The point at the part t of the way from p to q. */
const between = (p, q, t) => { const d = dist(p, q); if (!(d > 1e-9)) return t < 0.5 ? p : q; const a = Math.sinh((1 - t) * d), b = Math.sinh(t * d); return unitPt([a * p[0] + b * q[0], a * p[1] + b * q[1], a * p[2] + b * q[2]]); };

/** How wide the mouth of a corner at infinity is in the pattern, along the horocycle there. */
const MOUTH = 0.3;

/** The point of the line n that runs out to the ideal point p, on the horocycle of the level b about it. */
const onLine = (n, p, b) => { const f = footOn(ORIGIN, n), l = -mdot(p, f), s = Math.log(l / b), c = Math.cosh(s), t = Math.sinh(s) / l, h = c - Math.sinh(s); return [t * p[0] + h * f[0], t * p[1] + h * f[1], t * p[2] + h * f[2]]; };
/** The two mirrors that run out to a corner at infinity, X, in its pair of pants: two of the pair's seams; but in a crown's top pair, whose two halves are each other's image, the line midway and that one over the seam from the neck to the corner. */
function mirrorsAt(X, { sides, end }, top) {
  const [m, n] = sides.map(({ n: w }) => ({ w, off: Math.abs(mdot(w, X)) })).sort((a, b) => a.off - b.off).map(({ w }) => w);
  if (!top) return [m, n];
  const neck = [end[0].K[1], end[0].K[4], end[0].K[7]], seam = Math.abs(mdot(m, neck)) < Math.abs(mdot(n, neck)) ? m : n, mid = [1, 0, 0], a = 2 * mdot(mid, seam);
  return [mid, [0, 1, 2].map((q) => mid[q] - a * seam[q])];
}
/** The mouth of a corner at infinity, X, between two mirrors: (x, how far out) -> the point, carried by the motion `out` to where uOf grows with x. */
function mouthOf(X, [m, n], out, uOf) {
  const arc = (b) => { const A = onLine(m, X, b), B = onLine(n, X, b); return { A, B, k: mdot(A, B) }; }, level = MOUTH / Math.sqrt(2 * Math.max(1e-12, -arc(1).k - 1)), { A, B } = arc(level);
  if (uOf(apply(out, A)) > uOf(apply(out, B))) [m, n] = [n, m];
  // (a horocycle from A to B: a parabola along the ideal point's own direction)
  return (x, up) => { const b = level * Math.exp(-up), { A, B, k } = arc(b), w = (1 + x) / 2, z = ((1 + k) / b) * w * (1 - w); return apply(out, [0, 1, 2].map((q) => (1 - w) * A[q] + w * B[q] + z * X[q])); };
}
/**
 * The crown k of the surface, in the frame of its neck: the neck runs along the x axis, `turn` once round, and the crown lies on the side y > 0. A place is told by u, how
 * far along the neck, and d, how far out from it. Its corners are numbered along the neck, on and on: the corner i + many is the corner i once more round.
 *   N             the frame, in the coordinates of the crown's top pair of pants, which is the pair y of the surface
 *   corner(i)     { order, u, at, j }: at is the corner itself, an ideal point where the order is without end; j its number on the surface, whatever the Twist
 *   nearest(j, u) the number i of the corner j that stands nearest to u
 *   tw            the neck's Twist, in turns
 *   at(u, d)      the point
 *   mouth(i, x, on)   the point of the open end of the corner i: x from −1 to 1 across it, toward greater u, and `on` further out than its mouth
 * null where the crown stands on no closed line.
 * (A crown with five corners and short Lengths goes seventeen away from its neck, where a place is told in numbers of ten million. So the surface is told from the crown's top pair, whatever pair the picture has in its
 * middle, and what is as small as a corner is made at home there, in the corner's own pair, and carried out: worked out in the neck's frame, the line through two such corners was wrong by its own length.)
 */
export function crownChart({ st, geo }, k) {
  const neck = st.crowns[k].neck, y = st.pants.findIndex((p) => p[0].c === neck && p[1].twin), end = y < 0 ? null : geo.hex[y].end[0];
  if (!end || end.kind !== 'cuff') return null;
  const N = end.K, turn = end.len, told = geometry({ ...st, root: y, view: I3 }), uOf = (p) => Math.atanh(Math.max(-1 + 1e-15, Math.min(1 - 1e-15, p[0] / p[2])));
  const round = st.crowns[k].corners.map((j) => {
    const { y: z, i } = told.corner[j], e = told.hex[z].end[i], X = e.kind === 'cusp' ? e.X : null, own = mul(inv(N), told.M[z]), p = apply(own, X || e.P), n = Math.floor(uOf(p) / turn), out = n ? mul(tx(-n * turn), own) : own;
    return { j, order: st.corners[j], u: uOf(p) - n * turn, p: n ? apply(tx(-n * turn), p) : p, across: X && mouthOf(X, mirrorsAt(X, told.hex[z], z === y), out, uOf) };
  }).sort((a, b) => a.u - b.u), many = round.length;
  if (!many || !round.every((c) => c.p[1] > 0)) return null;
  const on = (n, v) => (n ? apply(tx(n * turn), v) : v), split = (i) => { const n = Math.floor(i / many); return [n, i - n * many]; };
  const corner = (i) => { const [n, r] = split(i), c = round[r]; return { j: c.j, order: c.order, u: c.u + n * turn, at: on(n, c.p) }; }, nearest = (j, u) => { const r = round.findIndex((c) => c.j === j); return r + many * Math.round((u - round[r].u) / turn); };
  return { y, N, turn, many, tw: st.cuts[neck].tw || 0, corner, nearest, at: (u, d) => { const c = Math.cosh(d); return [Math.sinh(u) * c, Math.sinh(d), Math.cosh(u) * c]; }, mouth: (i, x, out) => { const [n, r] = split(i); return on(n, round[r].across(x, out)); } };
}

// ---- on the figure ------------------------------------------------------------------------------------------------------

/**
 * A crown of the figure: { rim (rim.js, rimOf), angle(q) the angle round it at which the point q stands, at(t, phi) its point from its foot, at 0, to its rim, at 1;
 * past(i, on, x) the point of the open end at the corner i, the part `on` of its length out, x from −1 to 1 across it, toward greater phi }.
 */
export function cupOn(p, e) {
  const cup = cupOf(p, e), { rim } = cup, side = cup.out(TAU / 4), up = HORN_LEN / Math.hypot(1, cup.lean), gap = cup.h0 - e.rimH;
  return {
    rim, past: (i, on, x) => cup.past(i, up * on, x * rim.half[i] * endHalf(on)),
    angle(q) { const v = [q[0] - p.c[0], q[1] - p.c[1], q[2] - p.c[2]], of = (a) => v[0] * a[0] + v[1] * a[1] + v[2] * a[2]; return Math.atan2(of(side), of(cup.e1)); },
    // (the page leaves a gap between a neck and its crown, for the cut that is there: the sheet goes straight over it)
    at(t, phi) { const top = cup.topAt(phi), h = t * (gap + top); if (h >= gap) return cup.at((h - gap) / top, phi); const o = cup.axis(e.rimH + h), w = cup.out(phi); return [o[0] + cup.rho * w[0], o[1] + cup.rho * w[1], o[2] + cup.rho * w[2]]; },
  };
}
/** The Möbius band: its foot is the line along its middle, which the rim goes round twice. */
export function bandOn(p) {
  const tb = p.tube, P = bandPoint(tb), rim = bandRim(tb), put = (u, s) => { const q = P(u, s); return [p.c[0] + q[0], p.c[1] + q[1], p.c[2] + q[2]]; };
  return {
    rim, at: (t, phi) => put(2 * phi, t * (1 + rim.highAt(phi) / tb.halfH)),
    past: (i, on, x) => put(2 * (rim.mid(i) + x * rim.wide[i] * endHalf(on)), 1 + (rim.high + HORN_LEN * on) / tb.halfH),
  };
}

/** How many rows a ring has from its foot to its rim, and an open end from its mouth to where it is gone; and how many columns a crown has half round, and a band once along. */
const ROWS = 9, OUT = 12, COLS = 26, ALONG = 72;

/** The angles `must`, in order, with others evenly between them, about `step` apart. */
const evenly = (must, step) => must.flatMap((s, j) => { if (j + 1 === must.length) return [s]; const d = must[j + 1] - s, n = Math.max(1, Math.round(d / step)); return Array.from({ length: n }, (_, q) => s + (d * q) / n); });

/** The mirrors of a crown on the figure, as lines (three numbers a point): once round where no corner is at infinity, else each from the end of one open end to the end of the next. (Finer than the sheet has its rim, so that they lie on it.) */
export function rimLines({ rim, at, past }) {
  const corners = Array.from({ length: rim.k }, (_, i) => ({ i, a: wrap(rim.mid(i), TAU), wide: rim.far[i] ? rim.wide[i] : 0 })).sort((p, q) => p.a - q.a), cols = [...rim.cols.map((a) => wrap(a, TAU)), ...corners.map((c) => c.a)].sort((a, b) => a - b).filter((a, i, all) => !i || a - all[i - 1] > 1e-7);
  const far = corners.filter((c) => c.wide), up = (c, x) => Array.from({ length: OUT + 1 }, (_, r) => past(c.i, r / OUT, x)), step = Math.PI / (2 * ALONG);
  if (!far.length) return [evenly([...cols, cols[0] + TAU], step).map((a) => at(1, a))];
  return far.map((c, n) => {
    const d = far[(n + 1) % far.length], from = c.a + c.wide, to = d.a - d.wide + (n + 1 < far.length ? 0 : TAU);
    return [...up(c, 1).reverse(), ...evenly([from, ...[...cols, ...cols.map((a) => a + TAU)].filter((a) => a > from + 1e-6 && a < to - 1e-6), to], step).slice(1, -1).map((a) => at(1, a)), ...up(d, -1)];
  });
}

/**
 * The ring that a crown of the figure is, as a part of the sheet. It has two halves, front and back, and in each half its columns stand at the angles s from 0, at the seam A, to
 * half a turn, at the seam B. foot: what each half stands on, [[{ i, phi }], [{ i, phi }]], the body's points i from A to B at the angle phi of the crown. Without a foot it is a band:
 * it stands on the line along its middle, where each half is the other side of the other, and it is cut across once, where no corner is near.
 *   points  [{ h, a, t, c, x, on }]   the half; how far round, from A by the front (a full turn is 2π); from 0 at the foot to 1 at the rim; and in an open end the figure's corner, how far across and how far out
 *   pos     where they stand on the figure
 *   tri     triangles of them, a number below 0 being the body's point −1 − i
 *   sewn    [{ a, b, turn }] and `sides` [{ h, side, points }], the mirror's sides, each as one half has it; `still`, the points at the end of an open end
 */
export function ringOn(shape, foot = null) {
  const { rim } = shape, band = !foot, k = rim.k, points = [], pos = [], tri = [], still = [], put = (p, q) => { points.push(p); pos.push(q[0], q[1], q[2]); return points.length - 1; };
  // ---- the angle a round the ring: from A by the front to B, and on by the back
  let phiA = 0, way = 1;
  if (band) {
    let best = -1;
    for (let j = 0; j < 128; j++) { const phi = (TAU * j) / 128, d = Math.min(...Array.from({ length: k }, (_, i) => { const w = wrap(phi - rim.mid(i), Math.PI); return Math.min(w, Math.PI - w); })); if (d > best + 1e-9) { best = d; phiA = phi; } }
  } else { const [p, q] = foot[0], d = q.phi - p.phi; phiA = p.phi; way = d - TAU * Math.round(d / TAU) > 0 ? 1 : -1; }
  const aOf = (phi) => { const a = wrap(way * (phi - phiA), TAU); return a > TAU - 1e-9 ? 0 : a; }, phiOf = (a) => phiA + way * a;
  const corners = Array.from({ length: k }, (_, i) => ({ i, order: rim.orders[i], a: aOf(rim.mid(i)), wide: rim.far[i] ? rim.wide[i] : 0 })).sort((p, q) => p.a - q.a);
  /** Round the ring by the half h: where its angle s is. */
  const ofHalf = (h, s) => (band ? h * Math.PI + s : h ? TAU - s : s);
  // ---- what each half stands on, [{ v, s }] from A to B: the body's points, or the band's own middle line
  const middle = band && Array.from({ length: ALONG + 1 }, (_, j) => { const s = (Math.PI * j) / ALONG; return { v: put({ h: 0, a: s, t: 0, c: -1, x: 0, on: 0 }, shape.at(0, phiOf(s))), s }; });
  const feet = band ? [middle, middle] : foot.map((list) => { let last = 0; return list.map(({ i, phi }) => { let s = wrap(Math.abs(phi - phiA), TAU); if (s > Math.PI + 1e-6) s = TAU - s; last = Math.max(last, s); return { v: -1 - i, s: last }; }); });
  // ---- the columns of a half: where the figure has a corner or an edge of an open end, and evenly between
  const needed = [...rim.cols, ...Array.from({ length: k }, (_, i) => rim.mid(i))].map(aOf);
  const columnsOf = (h) => {
    const mine = band ? needed.filter((a) => a >= h * Math.PI && a <= (h + 1) * Math.PI).map((a) => a - h * Math.PI) : needed.filter((a) => (h ? a >= Math.PI : a <= Math.PI)).map((a) => (h ? TAU - a : a));
    const must = [0, Math.PI, ...mine].sort((a, b) => a - b).filter((s, j, all) => !j || s - all[j - 1] > 1e-6), step = Math.PI / (band ? ALONG : COLS);
    return evenly(must, step);
  };
  /** The open end that the angle a is in the mouth of: [the corner, how far across]. */
  const inMouth = (a) => { for (const c of corners) if (c.wide) for (const d of [a - c.a, a - c.a - TAU, a - c.a + TAU]) if (Math.abs(d) <= c.wide * (1 + 1e-7)) return [c, Math.max(-1, Math.min(1, d / c.wide))]; return null; };
  const grids = [0, 1].map((h) => columnsOf(h).map((s) => {
    const a = ofHalf(h, s), phi = phiOf(a), m = inMouth(a), col = [];
    for (let r = 1; r <= ROWS; r++) col.push(put({ h, a, t: r / ROWS, c: r === ROWS && m ? m[0].i : -1, x: m ? m[1] : 0, on: 0 }, shape.at(r / ROWS, phi)));
    if (m) for (let r = 1; r <= OUT; r++) col.push(put({ h, a, t: 1, c: m[0].i, x: m[1], on: r / OUT }, shape.past(m[0].i, r / OUT, way * m[1])));
    if (m) still.push(col[col.length - 1]);
    return { s, col, m };
  }));
  // ---- the triangles, seen with A at the left and the rim above. The back goes round the other way, and is seen from its other side
  grids.forEach((grid, h) => {
    const face = (p, q, r) => (h ? tri.push(p, r, q) : tri.push(p, q, r)), list = feet[h];
    for (let j = 0; j + 1 < grid.length; j++) {
      const { col: A, m } = grid[j], { col: B, m: n } = grid[j + 1], rows = m && n && m[0] === n[0] ? A.length : ROWS;
      for (let r = 0; r + 1 < rows; r++) { face(A[r], B[r], B[r + 1]); face(A[r], B[r + 1], A[r + 1]); }
    }
    // (from the foot to the first row: whichever of the two lines has its next point sooner)
    for (let i = 0, j = 0; i + 1 < list.length || j + 1 < grid.length;) {
      if (j + 1 >= grid.length || (i + 1 < list.length && list[i + 1].s <= grid[j + 1].s)) { face(list[i].v, list[i + 1].v, grid[j].col[0]); i++; } else { face(list[i].v, grid[j + 1].col[0], grid[j].col[0]); j++; }
    }
  });
  // ---- what is sewn to what
  const [[A, A1], [B, B1]] = [0, 1].map((x) => grids.map((g) => g[x ? g.length - 1 : 0].col));
  const sewn = band ? [{ a: [middle[ALONG].v, ...B, ...B1], b: [middle[0].v, ...A1, ...A], turn: -1 }] : [{ a: A, b: A1, turn: 1 }, { a: B, b: B1, turn: 1 }];
  // ---- the mirror: its sides, numbered by the corners passed on the way round
  const sides = new Map(), put2 = (h, side, v) => { const key = h + ':' + side; if (!sides.has(key)) sides.set(key, { h, side, points: [] }); sides.get(key).points.push(v); };
  points.forEach((p, v) => {
    if (p.t !== 1) return;
    const m = inMouth(p.a);
    if (m) { const n = corners.indexOf(m[0]) + (p.a - m[0].a > Math.PI ? k : p.a - m[0].a < -Math.PI ? -k : 0); if (m[1] < -1 + 1e-6) put2(p.h, n - 1, v); else if (m[1] > 1 - 1e-6) put2(p.h, n, v); return; }
    const n = corners.filter((c) => c.a < p.a - 1e-7).length - 1, at = corners.findIndex((c) => Math.abs(c.a - p.a) <= 1e-7 || Math.abs(c.a + TAU - p.a) <= 1e-7);
    if (at < 0) put2(p.h, n, v); else { const q = p.a > TAU - 1e-6 && corners[at].a < 1e-6 ? k : at; put2(p.h, q - 1, v); put2(p.h, q, v); }
  });
  // (each side in order: out of the one corner's open end, along the rim, and up the next one's)
  const order = (v) => { const p = points[v]; return p.a + (p.on ? (p.x > 0 ? -1e-3 : 1e-3) * p.on : 0); };
  for (const s of sides.values()) s.points.sort((v, w) => order(v) - order(w));

  /**
   * How the pattern's corners go on the figure's: { j, far, tw, dir, lean, own }. The figure's corners in their order round the ring are the pattern's one after the other, from the corner j on; dir: 1 where u grows from
   * the seam A by the front to B. u0: where along the neck the seam A is on the front. far: how many turns j is from there, at the Twist tw. Of all the ways that have the same orders, the one that turns the ring least on
   * its way up; lean: by how much that is. own: has every corner the pattern's one of its own number, by which the page calls it? (A band slides along its own middle line, and nothing is turned by it: there such a way is
   * taken before any other)
   */
  function fit(chart, u0, dir) {
    if (chart.many !== k) return null;
    const low = Math.min(...corners.map((_, i) => chart.corner(i).j));
    let best = null;
    for (let first = -2 * k; first <= 2 * k; first++) {
      const c = corners.map((_, n) => chart.corner(first + dir * n));
      if (!c.every((x, n) => x.order === corners[n].order)) continue;
      const lean = corners.reduce((s, q, n) => s + (dir * (c[n].u - u0) * TAU) / chart.turn - q.a, 0) / k, own = c.every((x, n) => x.j - low === corners[n].i), less = best ? Math.abs(best.lean) - Math.abs(lean) : Infinity;
      if (best && own !== best.own && (band || Math.abs(less) < 1e-6) ? own : less > 1e-9) best = { j: c[0].j, far: (c[0].u - u0) / chart.turn, tw: chart.tw, dir, lean, own };
    }
    return best;
  }
  /**
   * Where the ring's points lie in the pattern. A column goes straight from its foot on the neck to its place on the mirror, and the places on the mirror are even from corner to corner: two such ways never
   * cross, for the crown is convex, so no triangle is turned over, however far out from its neck a crown reaches. fit: as above. F: where the neck's frame stands, for a band. halves: else, for
   * the front and the back { F, u, along(s) }: where that half's neck stands, where the seam A is along it (the same place of the neck on both, on the back perhaps some turns on), and how far along from there the
   * body has the angle s. A band needs none: its own middle line is its neck.
   */
  function places(chart, { j, far, tw, dir, lean }, F, halves, out, base) {
    // (a Twist goes by so much of a turn, and the corner with it)
    const { turn } = chart, per = turn / TAU, u0 = band ? 0 : halves[0].u, first = chart.nearest(j, u0 + turn * (far + tw - chart.tw));
    // the rim: from the way out of one corner to the way into the next, straight, and over the mouth of a corner at infinity
    const ways = [];
    for (let n = -1; n <= k; n++) { const w = Math.floor(n / k), c = corners[n - w * k], i = first + dir * n, end = (x) => (c.wide ? chart.mouth(i, x * dir, 0) : chart.corner(i).at), a = c.a + w * TAU; ways.push({ i, c, a, from: a - c.wide, to: a + c.wide, into: end(-1), off: end(1) }); }
    const rimAt = (a) => {
      for (const w of ways) if (w.c.wide && a >= w.from && a <= w.to) return chart.mouth(w.i, (dir * (a - w.a)) / w.c.wide, 0);
      let j = 0; while (j + 2 < ways.length && ways[j + 1].from < a) j++;
      const [p, q] = [ways[j], ways[j + 1]]; return between(p.off, q.into, (a - p.to) / Math.max(1e-12, q.from - p.to));
    };
    // (an open end's points stand as far out as its sheet there is long for its width: neither drawn out nor pressed)
    const deep = Array.from({ length: OUT + 1 }, () => 0); { let s = 0; for (let r = 1; r <= OUT; r++) { s += HORN_LEN / OUT / (2 * endHalf((r - 0.5) / OUT)); deep[r] = s; } }
    const at = band ? [F, mul(F, mul(tx((-dir * turn) / 2), FLIP_Y))] : halves.map((half, h) => mul(half.F, tx(half.u - u0 - (h ? dir * turn : 0)))), rims = new Map();
    points.forEach((p, v) => {
      const { h, a, t, c, x, on } = p;
      let q;
      if (c >= 0) { const n = corners.findIndex((w) => w.i === c), w = a - corners[n].a > Math.PI ? 1 : a - corners[n].a < -Math.PI ? -1 : 0; q = chart.mouth(first + dir * (n + w * k), dir * x, Math.log(1 + (MOUTH * deep[Math.round(on * OUT)]) / rim.half[c])); } else {
        if (!rims.has(a)) rims.set(a, rimAt(a));
        q = between(chart.at(u0 + dir * (band ? per * (a + lean) : (h ? turn : 0) + dir * halves[h].along(h ? TAU - a : a)), 0), rims.get(a), t);
      }
      const r = apply(at[h], q);
      out[3 * (base + v)] = r[0]; out[3 * (base + v) + 1] = r[1]; out[3 * (base + v) + 2] = r[2];
    });
    return out;
  }
  return { points, pos, tri, sewn, sides: [...sides.values()], still, fit, places, footAt: feet.map((l) => l.map((f) => f.s)) };
}
