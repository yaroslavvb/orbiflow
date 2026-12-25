// body-twist.js — what the shape that is cut shows of a cut's Twist: one thin line across the cut while that Twist is under the hand, and a bead on either rim.
//
// His note of Tue 1 Dec 2026: "the twist on the handle should be a slight diagonal line, similar to how the twist of o is done ..., it should only appear when I'm adjusting the twist". The page's bare
// figure has both (gl3-figure.js, tube). The closed shape that the scissors cut in its place had neither until Thu 24 Dec 2026: a Twist slid the print along the cut, and in Plain nothing moved at all.
//
// THE BEADS are the two points of the cut, one of either side, that meet at Twist 0. They slide with the print, and so they stand off from each other by the Twist.
// THE LINE is told on the shape, not in the pattern: square to the cut at Twist 0, whatever Twist the shape was made at. It goes through one place of the cut, midway between the beads, and its two far
// ends go round by the Twist from each other. That is the way a straight line of the pattern across the cut goes as the print slides, so it leans with the print; and it leans evenly all along,
// as on the tube of the bare figure. (The print's own slide dies out near a long cut: a line that kept to it had a kink there.)
//
// Pure: no DOM, no WebGL. For a shape as body-cut.js cuts it, and for the flat pillow (body-pillow.js), which has `Q` and the `line` of its cut in place of hexagons.
//
//   createTwists(cut) -> { beads(c, tw, shares), line(c, tw, shares), ready(pause) }      ready: in steps (in-steps.js), what the other two would work out when they are first asked
//        shares   how much of the Twist each side takes, [side 0, side 1], together 1 (sharesOf)
//        beads    [{ key, on: [i, j, t] }], one for each side: it stands between the points i and j of the mesh, at the share t of the way
//        line     its two halves, from either rim outwards: [[{ tri, at }, …], …]: the triangles, and the shares of their corners
//   sharesOf(geo, c)    as the print slides at the Lengths of now (body-places.js, hexagonsOf)
//   twistsAt(twists, cut, pos, cuts) -> { lines, beads }      all of it where the points of the shape stand now: see below

import { apply, inv, mcross, mdot, mul, unitLn } from './hyp.js';
import { roomAt } from './body-places.js';
import { sidesOver } from './body-tiles.js';
import { createRest, whole } from './in-steps.js';

/** How far the line runs from either rim, in radii of the shape: over a cut between two pieces; and along a handle at most, for it ends so far short of where the tube has grown so much wider than it is at the cut. */
const REACH = 0.55, TUBE = 1.4, WIDE = 1.6, SHORT = 0.15;
/** In how many steps it is told; how far from the cut it is looked for in the pattern, and how near, as a share of its way, it may come to another end, and by how many places; and at how many places round it a tube is measured. */
const STEPS = 32, DEEP = 2.6, SHY = 0.18, FINE = 60, ROUND = 12;

const at3 = (A, i) => [A[3 * i], A[3 * i + 1], A[3 * i + 2]], after = (k) => (k % 3 === 2 ? k - 2 : k + 1), wrap = (x) => x - Math.floor(x);
/** The volume between three vectors: on which side of the line a b the place c lies. */
const vol = (a, b, c) => a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
const pairOf = (a, b) => (a < b ? a * 4194304 + b : b * 4194304 + a);

export function sharesOf(geo, c) {
  const [a, b] = geo.sides[c].map((q) => roomAt(geo, q));
  return a + b > 0 ? [a / (a + b), b / (a + b)] : [0.5, 0.5];
}

/** The pattern about a cut of a hyperbolic surface. from(side, i, j): how far round the cut the point i of the triangle j lies, in turns; to(side, j, i, turn, h): the place that is so many turns on from it, and h away from the cut, as the triangle j has the pattern. */
function hyperbolic({ tiles: { list, hand }, ref: { geo }, P, triTile }) {
  const backs = new Map(), back = (t) => { if (!backs.has(t)) backs.set(t, inv(list[t].M)); return backs.get(t); };
  const own = ({ y, i }) => { const { n, K, len } = geo.hex[y].end[i], k = inv(K); return { n, len, a: [K[0], K[3], K[6]], p: [K[2], K[5], K[8]], x: (q) => Math.atanh((k[0] * q[0] + k[1] * q[1] + k[2] * q[2]) / (k[6] * q[0] + k[7] * q[1] + k[8] * q[2])) }; };
  /** Which way the cut runs in the hexagon t, as its side 0 has it. */
  const way = (side, t) => (list[t].par ? -hand : hand) * (side.s === 0 ? 1 : -1);
  const to = (side, j, i, turn, h) => {
    const t = triTile[j], F = own(side), x = F.x(apply(back(t), at3(P, i))) + way(side, t) * turn * F.len, ch = Math.cosh(h), sh = Math.sinh(h), c = Math.cosh(x), s = Math.sinh(x);
    return apply(list[t].M, [0, 1, 2].map((k) => ch * (c * F.p[k] + s * F.a[k]) + sh * F.n[k]));
  };
  return {
    P, hand, to,
    /**
     * How far from the cut the line may go that begins in the triangle j, `off` turns on from its point a: until it has come as near to another end of its piece as SHY of its way. (On a small piece it went up
     * a spike and down on its other side. Told by the end that is nearest to any place of the cut, it was a stub on many a long one, 23456 and ooo among them)
     */
    deep(side, tube, { j, a, off }) {
      if (tube) return DEEP;
      const { end } = geo.hex[side.y], k = back(triTile[j]), farFrom = (p, e) => (e.kind === 'cuff' ? Math.asinh(Math.abs(mdot(p, e.n))) : Math.acosh(Math.max(1, Math.abs(mdot(p, e.P)))));
      for (let q = 1; q <= FINE; q++) { const h = (DEEP * q) / FINE, p = apply(k, to(side, j, a, off, h)); if (end.some((e, n) => n !== side.i && e.kind !== 'cusp' && farFrom(p, e) < SHY * h)) return h; }
      return DEEP;
    },
    from(side, i, j) { const F = own(side), t = triTile[j]; return (way(side, t) * F.x(apply(back(t), at3(P, i)))) / F.len; },
    /** The motion that takes the edge a b to the edge c d; turned: over a mirror as well. */
    motion(a, b, c, d, turned) {
      const frame = (p, q) => { const m = mdot(p, q), u = unitLn(q.map((v, k) => v + m * p[k])), n = mcross(p, u); return [u[0], n[0], p[0], u[1], n[1], p[1], u[2], n[2], p[2]]; }, A = frame(c, d);
      return mul(turned ? A.map((v, k) => (k % 3 === 1 ? -v : v)) : A, inv(frame(a, b)));
    },
  };
}
/** The same of the flat pillow: a place is its steps along and up the square pillow (Q), and a cut runs half-way between two rows of cone points, along the steps (d, −c) for `line` = [c, d]. */
function flat({ Q, n, tri, line: [c, d] }) {
  const P = new Float64Array(3 * n), l = Math.hypot(c, d);
  for (let i = 0; i < n; i++) { P[3 * i] = Q[2 * i]; P[3 * i + 1] = Q[2 * i + 1]; P[3 * i + 2] = 1; }
  // (the steps along the cut are counted by a U = a u + b v that goes up by 1 from cone point to cone point: so it says the same on every sheet of the pattern)
  let [a, b] = [1, 0];
  search: for (let r = 0; r < 200; r++) for (const p of [r, -r]) { if (d !== 0 && Number.isInteger((1 + p * c) / d)) { a = (1 + p * c) / d; b = p; break search; } if (d === 0) { b = -1 / c; a = 0; break search; } }
  /** On which sheet the triangle j is told: 1 where side 1 lies farther up, −1 where it lies farther down. */
  const up = (side, j) => { let most = 0; for (let k = 0; k < 3; k++) { const i = tri[3 * j + k], v = Q[2 * i] * c + Q[2 * i + 1] * d, off = v - Math.round(v - 0.5) - 0.5; if (Math.abs(off) > Math.abs(most)) most = off; } return Math.sign(most) * (side.s ? 1 : -1) || 1; };
  return {
    // (up to the row of cone points: beyond it is the pillow's other face)
    P, hand: 1, deep: () => 0.47 / l,
    from: (side, i, j) => (up(side, j) * (a * Q[2 * i] + b * Q[2 * i + 1])) / 2,
    to(side, j, i, turn, h) { const w = up(side, j), g = 2 * w * turn, o = ((side.s ? w : -w) * h) / l; return [Q[2 * i] + g * d + o * c, Q[2 * i + 1] - g * c + o * d, 1]; },
    motion(p, q, r, s, turned) { const f = (x, y) => { const e = Math.hypot(y[0] - x[0], y[1] - x[1]) || 1; return [(y[0] - x[0]) / e, (y[1] - x[1]) / e]; }, [e, g] = f(p, q), [m, k] = f(r, s), z = turned ? -1 : 1, A = [m * e + z * k * g, m * g - z * k * e, k * e - z * m * g, k * g + z * m * e]; return [A[0], A[1], r[0] - A[0] * p[0] - A[1] * p[1], A[2], A[3], r[1] - A[2] * p[0] - A[3] * p[1], 0, 0, 1]; },
  };
}

/** Each cut's two rims, as the pattern counts them, and where on them the line goes through. eye: where the home eye is, as the shape has it. */
export function createTwists(cut, eye = cut.base.eye) {
  const { sides, tri, twin, band, X, N, base: { size } } = cut, about = cut.Q ? null : hyperbolic(cut), rims = new Map(), edges = new Set();
  let over = null;
  for (const { rim } of sides) rim.forEach((i, k) => edges.add(pairOf(twin[i], twin[rim[(k + 1) % rim.length]])));
  /**
   * The cut c: { chart, m: how many places its rim has, turn: how far round each of them is, begins: for each side { side, edge: for each place the triangle that begins there and the two points of it that
   * are on the rim }, front: where on the rim the line goes through, deep: for either half of the line how far from the cut each step of it is }; and of a slit { lone: its one side, across }. Or null.
   */
  const rimsOf = (c) => (rims.has(c) ? rims.get(c) : whole(measured(c, createRest())));
  function* measured(c, pause) {
    if (rims.has(c)) return rims.get(c);
    const own = sides.filter((x) => x.c === c), lone = own.find((x) => x.lips), chart = about ?? flat(cut);
    if (own.length < 2 || !(lone ?? own[0]).rim.length) { rims.set(c, null); return null; }
    /** Its triangles along the rim: for the k-th place of it { j, a, b }, a at that place and b at the next. */
    const along = (side) => {
      const { rim } = side, m = rim.length, at = new Map(rim.map((i, k) => [lone ? cut.node[i] : twin[i], k])), out = Array(m).fill(null), s = sides.indexOf(side), spot = (i) => at.get(lone ? cut.node[i] : twin[i]);
      for (let e = 0; e < tri.length; e++) {
        const j = (e - (e % 3)) / 3;
        if (band[j] !== s) continue;
        const p = spot(tri[e]), q = spot(tri[after(e)]);
        if (p === undefined || q === undefined) continue;
        if (q === (p + 1) % m) out[p] ??= { j, a: tri[e], b: tri[after(e)] }; else if (p === (q + 1) % m) out[q] ??= { j, a: tri[after(e)], b: tri[e] };
      }
      return out;
    };
    over ??= sidesOver(tri, cut.n, twin);
    yield* pause();
    const first = lone ?? own.find((x) => x.s === 0), begins = lone ? [{ side: lone, edge: along(lone) }] : own.map((side) => ({ side, edge: along(side) })), edge = begins[0].edge, m = first.rim.length;
    yield* pause();
    if (!edge.every(Boolean)) { rims.set(c, null); return null; }
    const turn = Float64Array.from(edge, ({ j, a }) => wrap(chart.from(first, a, j)));
    // the middle of the part of the rim that faces the home eye. (Of a slit: of its lip there)
    const faces = first.rim.map((i, k) => (N[3 * i] * eye[0] + N[3 * i + 1] * eye[1] + N[3 * i + 2] * eye[2]) - (lone && lone.lips[k] === i ? 1 : 0)), most = Math.max(...faces), best = faces.indexOf(most), good = (k) => faces[((k % m) + m) % m] > most - 0.12;
    let from = best, to = best;
    while (from > best - m / 2 && good(from - 1)) from--;
    while (to < best + m / 2 && good(to + 1)) to++;
    const middle = ((Math.round((from + to) / 2) % m) + m) % m, r = { chart, m, turn, begins, lone, front: turn[middle] };
    // (over a slit the line goes on from the other lip, at the place across)
    if (lone) { const across = lone.rim.indexOf(lone.lips[middle]); r.across = across < 0 ? r.front : turn[across]; }
    // (a handle's waist has one pair of pants on both its sides)
    r.deep = [];
    for (const half of [0, 1]) r.deep.push(yield* depths(r, begins[half] ?? begins[0], half && lone ? r.across : r.front, !lone && begins[0].side.key !== begins[1].side.key, pause));
    rims.set(c, r);
    return r;
  }
  /** Which two places of the rim the turn `at` lies between: { k, t, off }: off: how far on from the k-th. */
  function spotOf({ m, turn }, at) {
    let k = 0, least = Infinity;
    for (let q = 0; q < m; q++) { const d = wrap(at - turn[q]); if (d < least) { least = d; k = q; } }
    const long = wrap(turn[(k + 1) % m] - turn[k]);
    return { k, off: least, t: long > 0 ? Math.min(1, least / long) : 0 };
  }
  /** The places `targets` (functions of the triangle that the way begins in) in turn, from the triangle j on: in which triangle each lies, and where in it. The way ends at the edge of the surface, and at a cut that is open. */
  function walk(chart, j, targets) {
    const { P } = chart, out = [];
    let G = null;
    for (const T0 of targets) {
      let T = G ? apply(G, T0) : T0, came = -1;
      for (let steps = 0; ; steps++) {
        const v = [tri[3 * j], tri[3 * j + 1], tri[3 * j + 2]], [a, b, c] = v.map((i) => at3(P, i)), all = vol(a, b, c), w = [vol(T, b, c) / all, vol(a, T, c) / all, vol(a, b, T) / all];
        let k = -1;
        for (let q = 0; q < 3; q++) if (w[q] < -1e-7 && 3 * j + ((q + 1) % 3) !== came && (k < 0 || w[q] < w[k])) k = q;
        // (it begins on the rim, which the two sides have to a hair alike)
        if (k < 0 || !out.length) { const x = w.map((y) => Math.max(0, y)), sum = x[0] + x[1] + x[2]; if (!(sum > 0)) return out; out.push({ tri: j, at: x.map((y) => y / sum) }); break; }
        const e = 3 * j + ((k + 1) % 3), o = over[e], p = tri[e], q = tri[after(e)];
        if (o < 0 || steps > 300 || edges.has(pairOf(twin[p], twin[q]))) return out;
        const same = twin[tri[o]] === twin[p], r = same ? tri[o] : tri[after(o)], s = same ? tri[after(o)] : tri[o];
        if (Math.abs(P[3 * p] - P[3 * r]) + Math.abs(P[3 * p + 1] - P[3 * r + 1]) + Math.abs(P[3 * q] - P[3 * s]) + Math.abs(P[3 * q + 1] - P[3 * s + 1]) > 1e-9) {
          // (over a sewn edge the pattern goes on elsewhere on the sheet)
          const A = at3(P, p), B = at3(P, q), C = at3(P, r), D = at3(P, s), third = at3(P, tri[o - (o % 3) + ((o + 2) % 3)]);
          let M = chart.motion(A, B, C, D, false);
          if (vol(C, D, apply(M, v.map((i) => at3(P, i))[k])) * vol(C, D, third) > 0) M = chart.motion(A, B, C, D, true);
          T = apply(M, T); G = G ? mul(M, G) : M;
        }
        j = (o - (o % 3)) / 3; came = o;
      }
    }
    return out;
  }
  const place = ({ tri: j, at }) => [0, 1, 2].map((k) => at[0] * X[3 * tri[3 * j] + k] + at[1] * X[3 * tri[3 * j + 1] + k] + at[2] * X[3 * tri[3 * j + 2] + k]);
  /** How far from the cut, in the pattern, the straight line at `turn` is after each of STEPS equal parts of its way on the shape. tube: it runs along a handle, as far as that is a tube. */
  function* depths(r, { side, edge }, turn, tube, pause) {
    const first = spotOf(r, wrap(turn)), deep = r.chart.deep(side, tube, { ...edge[first.k], off: first.off }), h = Array.from({ length: FINE + 1 }, (_, q) => (deep * q) / FINE), run = (turn) => { const { k, off } = spotOf(r, wrap(turn)), { j, a } = edge[k]; return walk(r.chart, j, h.map((d) => r.chart.to(side, j, a, off, d))).map(place); }, at = run(turn), far = [0], out = [], apart = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    for (let q = 1; q < at.length; q++) far.push(far[q - 1] + apart(at[q], at[q - 1]));
    let all = Math.min((tube ? TUBE : REACH) * size, far.at(-1));
    if (tube) {
      // (the tube ends where it grows wide: how long the way round it is at one distance from the cut, beside the cut itself)
      const about = [];
      for (let q = 0; q < ROUND; q++) { yield* pause(); about.push(run(turn + q / ROUND)); }
      const long = (q) => about.reduce((s, p, i) => { const o = about[(i + 1) % ROUND]; return p[q] && o[q] ? s + apart(p[q], o[q]) : Infinity; }, 0), wide = WIDE * long(0);
      let q = far.length - 1;
      while (q > 0 && !(far[q] < all && long(q) < wide)) q--;
      all = Math.min(all, Math.max(far[q] - SHORT * size, REACH * size));
    }
    for (let s = 0, q = 0; s <= STEPS; s++) { const z = (all * s) / STEPS; while (q < far.length - 2 && far[q + 1] < z) q++; const t = far.length > 1 ? Math.min(1, (z - far[q]) / Math.max(1e-9, far[q + 1] - far[q])) : 0; out.push(h[q] + t * ((h[q + 1] ?? h[q]) - h[q])); }
    return out;
  }
  return {
    /** All that is worked out once for each cut, in steps (in-steps.js). */
    *ready(pause) { for (const c of new Set(sides.map((x) => x.c))) yield* measured(c, pause); },
    beads(c, tw, shares) {
      const r = rimsOf(c);
      if (!r) return [];
      const { chart: { hand }, lone, front } = r, at = (side, turn) => { const { k, t } = spotOf(r, wrap(turn)); return { key: side.key, c, s: side.s, on: [side.rim[k], side.rim[(k + 1) % r.m], t] }; };
      // (a slit has one piece on both its lips: its bead goes round from the one that stays. That stands on the other lip, at the place across: both on one, they were a single bead at Twist 0)
      if (lone) return [at(lone, r.across), at(lone, front + (lone.s ? 1 : -1) * hand * tw)];
      return r.begins.map(({ side }) => at(side, front + (side.s ? 1 : -1) * hand * tw * shares[side.s]));
    },
    line(c, tw, shares) {
      const r = rimsOf(c);
      if (!r) return [];
      const { chart, lone, front } = r;
      return r.deep.map((h, half) => {
        const { side, edge } = r.begins[lone ? 0 : half], { k, off } = spotOf(r, lone && half ? r.across : front), { j, a } = edge[k], far = (side.s ? -1 : 1) * chart.hand * tw * (lone ? 0.5 : shares[side.s]);
        // (in more steps the more it leans: at half a turn its far end goes a fifth of the shape's radius in one of them)
        const more = 1 + Math.round(5 * Math.abs(far));
        return walk(chart, j, Array.from({ length: STEPS * more + 1 }, (_, s) => { const q = Math.min(STEPS - 1, Math.floor(s / more)), t = s / more - q; return chart.to(side, j, a, off + (far * s) / (STEPS * more), h[q] + t * (h[q + 1] - h[q])); }));
      });
    },
  };
}

/**
 * What is seen of the Twists where the points of the shape stand now: { lines: [{ c, points }], beads: [{ key, c, s, at, out }] }. cuts: [{ c, tw, shares, out, line }], out: how far its cuffs are out,
 * 0 to 1, and the line goes with them as the beads do; line: is its Twist under the hand?
 */
export function twistsAt(twists, { tri }, pos, cuts) {
  const put = ({ tri: j, at }) => [0, 1, 2].map((k) => at[0] * pos[3 * tri[3 * j] + k] + at[1] * pos[3 * tri[3 * j + 1] + k] + at[2] * pos[3 * tri[3 * j + 2] + k]);
  return {
    lines: cuts.filter((x) => x.line && x.out > 0.02).flatMap(({ c, tw, shares, out }) => twists.line(c, tw, shares).map((half) => ({ c, out, points: half.map(put) }))),
    beads: cuts.filter((x) => x.out > 0.02).flatMap(({ c, tw, shares, out }) => twists.beads(c, tw, shares).map(({ on: [i, j, t], key, s }) => ({ key, c, s, out, at: [0, 1, 2].map((k) => (1 - t) * pos[3 * i + k] + t * pos[3 * j + k]) }))),
  };
}
