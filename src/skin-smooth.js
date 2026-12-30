// skin-smooth.js — the last stage of the sheet of a painted figure (skin-sheet.js): put on the figure itself, cut finer where the figure or its print bends, and lit. Pure: no DOM, no WebGL.
//
// The sheet starts with few points, and each one that the cutting and the evening add (skin-cut.js, skin-even.js) lies flat between two others. So the figure had as few corners as its
// first mesh: on a ball the outline was a polygon and the light was mottled, and a line of the print broke from triangle to triangle. Here every point goes where the figure has it (`stand`), and an
// edge is halved whose middle stands well off the figure, or shows a place of the pattern that belongs well beside it. The figure alone tells how many points there are to be: a ball needs few,
// the foot of a spike and the mouth of a crown many.
//
// A spike's side comes up out of the ball, or the plate, all at once: the light turns at its foot as at an edge, and triangles that lie across that ring would show it in points. So the sheet
// is cut along the ring, and along two more above it, before anything else.
//
// A triangle that is thinner than the figure bends along it goes over when its corners go where they belong. Its long edge is given up for the other diagonal of the four corners there; where
// that edge has to stay (a crease of the map, a row of a collar, the fold between the two leaves) it is halved; and what is left, a few triangles a hair wide, has a corner put in the middle of those round it.
//
// An edge of the sheet's rim that is sewn to another is halved with it, at the same place. No edge is halved or given up where one of the triangles on it would go over by that, in the pattern, here
// or at one of the shapes that the sheet was proofed at, or on the cell. A new point stands on a crease or in a row of a collar as its edge does: the lines that the sheet was cut along stay whole.
//
//   smoothed(cut, on, rest)   -> in steps (in-steps.js), a sheet of the same form, and { together, up, wrong }: for each point the number of the one it stands with (its own where it stands alone), and
//                                whether it is on a spike (lightOf); and with `again` how much of its print is turned over at home, as a share
//                                cut: what skin-even.js made;  on: { stand, spikes, W (skin-ball.js, ballSheet), places: the map here and at the other shapes, lines: what the sheet was cut along,
//                                deepIn (skin-map.js), size: the figure's, again: is it a crown's that is laid out once more (skin-mouth.js), slid: the shapes all along the sliders' ways that such a one is proofed at, { many, at } (skin-map.js,
//                                placesAt), or null where no slider moves it }
//   lightOf(pos, tri, together, up, rest)  -> in steps too, the way out at every point, for the light

import { apply, footOn, form, onSheet } from './vendor/folding/hyperbolic/h2.js';
import { windOf } from './hyp.js';
import { createRest } from './in-steps.js';

/** The middle of an edge may be so far off the figure, and what it shows so far beside its place there: shares of the figure's size. It is a pixel of his tablet's, where a ball has 460 from its middle to its rim. */
const OFF = 0.002, BESIDE = 0.002;
/** An edge much shorter than the figure is large is halved for less, where the figure or the print turns by more along it than this (radians), and is so far off as this. */
const TURN = 0.18, LINE = 0.2, LEAST = 0.001;
/** The figure's own outline is a line that is drawn, and is asked for more: it may turn by so much along an edge, and so far off it is seen. */
const RIM_TURN = 0.1, RIM_LEAST = 0.0003;
/** No edge is halved that is shorter than this; and a half is asked again only if the whole was over by so much: a half bends a quarter as much. */
const SHORT = 0.025, AGAIN = 2;
/** But to set right what is turned over along the ways of the sliders sides are halved in so many rounds, down to this length: under four pixels of his laptop's. (Down to half of it a line of 333*i had a notch in the mouth.) */
const TIMES = 8, SHORTEST = 0.008;
/**
 * Up to so many points, or this many times as many as the sheet came with, edges are halved for the figure and the print to look smooth: each has its place told anew at every step of a slider. (A
 * surface with four holes had as many before.) A pillow with 19 points would take more: there the edges go first that are farthest beside where they belong.
 */
const MANY = 32000, MORE = 1.5;
/** So often are the edges gone through; so often after that those alone whose triangles face away from each other; and so often what is still the wrong way round at the end. */
const ROUNDS = 4, BACKS = 4, SETTLES = 3;
/** And so often where the points stand as the print has them (skin-mouth.js): there an edge may begin eight times as long as it is to be. (Gone through four times, the rim of *3i3224* was a polygon of twelve sides at one end.) */
const ROUNDS_FAR = 7;
/** How far up a spike the rings round it are that the sheet is cut along: the light turns there by about as much from each to the next. */
const RINGS = [0, 0.07, 0.28];
/** By how much an edge along such a ring may turn. */
const RING_TURN = 0.3;
/** An end of an edge that is as near as this (a share of the edge) to a ring that goes over it is put on the ring. */
const NEAR = 0.2;
/** The cosine of the angle from which on a corner lies all but on the edge across from it. */
const FLAT = -0.87;

const next = (h) => (h % 3 === 2 ? h - 2 : h + 1), last = (h) => (h % 3 ? h - 1 : h + 2);

/**
 * The way out at every point, by the triangles round it: each counts by the sine of its corner there over the lengths of the two sides that meet in it (Nelson Max, Weights for computing vertex
 * normals from facet normals, 1999). On a ball that is the ball's own, however unlike the triangles are; weighted by their areas it leans to the side of the larger ones. A triangle that faces
 * away from what is round it is left out: the smallest count the most here, and one of those that lay the wrong way round would tell the light for all the others.
 * In steps (in-steps.js).
 *   up   for each point 1 on the ring at a spike's foot, 2 on the spike, 0 elsewhere: at its foot a spike still lies on the ball, or the plate, and so its side has no say in the light there
 */
export function* lightOf(pos, tri, together, up = null, rest = createRest()) {
  const norm = new Float32Array(pos.length), sum = new Float64Array(pos.length), broad = new Float64Array(pos.length);
  for (const [into, own] of [[broad, false], [sum, true]]) for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) {
    if (!(t & 8191) && !k) yield* rest();
    if (up && up[tri[t + k]] === 1 && (up[tri[t + ((k + 1) % 3)]] === 2 || up[tri[t + ((k + 2) % 3)]] === 2)) continue;
    const a = 3 * tri[t + k], b = 3 * tri[t + ((k + 1) % 3)], c = 3 * tri[t + ((k + 2) % 3)], x = pos[b] - pos[a], y = pos[b + 1] - pos[a + 1], z = pos[b + 2] - pos[a + 2], u = pos[c] - pos[a], v = pos[c + 1] - pos[a + 1], w = pos[c + 2] - pos[a + 2];
    const i = 3 * together[tri[t + k]], p = y * w - z * v, q = z * u - x * w, r = x * v - y * u;
    if (own && !(p * broad[i] + q * broad[i + 1] + r * broad[i + 2] > 0)) continue;
    const s = own ? 1 / Math.max(1e-300, (x * x + y * y + z * z) * (u * u + v * v + w * w)) : 1;
    into[i] += s * p; into[i + 1] += s * q; into[i + 2] += s * r;
  }
  for (let v = 0; v < together.length; v++) {
    const i = 3 * together[v], l = Math.hypot(sum[i], sum[i + 1], sum[i + 2]);
    for (let k = 0; k < 3; k++) norm[3 * v + k] = l > 0 ? sum[i + k] / l : k === 2 ? 1 : 0;
  }
  return norm;
}

export function* smoothed(cut, { stand, spikes = [], W, places, again = false, slid = null, lines, deepIn, size }, rest = createRest()) {
  const { normals } = W.cell, U = Array.from(cut.U), piece = Array.from(cut.piece), tile = Array.from(cut.tile), fade = cut.fade ? Array.from(cut.fade) : null, deep = cut.deep ? cut.deep.slice() : null;
  yield* rest();
  const T = Array.from(cut.tri), twin = Array.from(cut.sides.twin), mate = Array.from(cut.sides.mate), seen = cut.seen.map((Q) => Array.from(Q)), pos = Array.from(cut.pos);
  let n = piece.length;
  yield* rest();

  // ---- which points stand together: the ends of two edges that are sewn, each with the one it is nearer to
  const one = Array.from({ length: n }, (_, v) => v), rootOf = (v) => { while (one[v] !== v) v = one[v] = one[one[v]]; return v; }, join = (a, b) => { const x = rootOf(a), y = rootOf(b); if (x !== y) one[Math.max(x, y)] = Math.min(x, y); };
  const apart = (a, b) => Math.hypot(pos[3 * a] - pos[3 * b], pos[3 * a + 1] - pos[3 * b + 1], pos[3 * a + 2] - pos[3 * b + 2]);
  /** Do the sides h and g, which are sewn, run the same way? (On a figure with an inside and an outside they never do.) */
  const alike = (h, g) => apart(T[h], T[g]) + apart(T[next(h)], T[next(g)]) < apart(T[h], T[next(g)]) + apart(T[next(h)], T[g]), same = new Map();
  for (let h = 0; h < T.length; h++) {
    if (!(h & 1023)) yield* rest();
    const g = mate[h];
    if (g < h) continue;
    const s = alike(h, g);
    same.set(h, s).set(g, s);
    join(T[h], T[s ? g : next(g)]); join(T[next(h)], T[s ? next(g) : g]);
  }
  for (let v = 0; v < n; v++) one[v] = rootOf(v);
  /** All that stand where the point v does, itself among them. */
  const company = new Map(), withIt = (v) => company.get(one[v]) || [v];
  for (let v = 0; v < n; v++) if (one[v] !== v) { if (!company.has(one[v])) company.set(one[v], [one[v]]); company.get(one[v]).push(v); }

  // ---- every point on the figure, those that stand together in one place
  {
    const sum = new Float64Array(3 * n), many = new Int32Array(n), u = [0, 0, 0];
    for (let v = 0; v < n; v++) {
      if (!(v & 31)) yield* rest();
      for (let k = 0; k < 3; k++) u[k] = U[3 * v + k];
      const p = stand(u, piece[v]), r = one[v];
      many[r]++;
      for (let k = 0; k < 3; k++) sum[3 * r + k] += p[k];
    }
    for (let v = 0; v < n; v++) for (let k = 0; k < 3; k++) pos[3 * v + k] = sum[3 * one[v] + k] / many[one[v]];
  }

  // ---- the rings round each spike: which spike a point is on (−1: none), and how far up it
  const spike = [], high = [], upAt = (p) => { let best = -1, x = -0.5; for (let i = 0; i < spikes.length; i++) { const y = spikes[i].up(p); if (y > x) { x = y; best = i; } } return [best, x]; };
  if (spikes.length) for (let v = 0; v < n; v++) { if (!(v & 255)) yield* rest(); const [i, x] = one[v] < v ? [spike[one[v]], high[one[v]]] : upAt([pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]]); spike.push(i); high.push(x); }

  // ---- the edges, each with a number: sideOf[e] is one of its sides, and edgeOf[h] the edge of the side h
  const sideOf = [], edgeOf = new Array(T.length);
  yield* rest();
  for (let h = 0; h < T.length; h++) if (twin[h] < h) { edgeOf[h] = sideOf.length; if (twin[h] >= 0) edgeOf[twin[h]] = sideOf.length; sideOf.push(h); }
  let sum = 0;
  yield* rest();
  for (let t = 0; t < T.length; t += 3) sum += Math.sign(windOf(seen[0], T[t], T[t + 1], T[t + 2]));
  const sense = Math.sign(sum) || 1, hands = [0, 0];
  // (and on the cell: there the two leaves run round opposite ways)
  for (let t = 0; t < T.length; t += 3) hands[Math.max(piece[T[t]], piece[T[t + 1]], piece[T[t + 2]])] += Math.sign(windOf(U, T[t], T[t + 1], T[t + 2]));
  /** Does the triangle a b c run the right way round on the cell, and is it any wider than a line there? */
  const onCell = (a, b, c) => { const A = 3 * a, B = 3 * b, C = 3 * c, k = Math.sign(hands[Math.max(piece[a], piece[b], piece[c])]), wide = Math.max(...[[A, B], [B, C], [C, A]].map(([p, q]) => (U[p] / U[p + 2] - U[q] / U[q + 2]) ** 2 + (U[p + 1] / U[p + 2] - U[q + 1] / U[q + 2]) ** 2)); return k * windOf(U, a, b, c) > 1e-7 * wide * U[A + 2] * U[B + 2] * U[C + 2]; };
  /** The middle of the edge from a to b on the cell, and the leaf it is on. (The hinge's points are listed as the cell's: an edge from one of them to its mirror image is on that. On the rim it is put on its side to the last digit, by which `stand` knows it.) */
  const middle = (a, b, rim, t = 0.5) => {
    let u = onSheet([0, 1, 2].map((k) => (1 - t) * U[3 * a + k] + t * U[3 * b + k]));
    if (rim) { const on = normals.find((nm) => Math.abs(form(u, nm)) < 1e-9 * u[2]); if (on) u = footOn(on, u); }
    return { u, leaf: Math.max(piece[a], piece[b]) };
  };
  const onRow = (a, b) => { const A = deep && deep[a], B = deep && deep[b]; return !!A && !!B && A.id === B.id && Math.abs(A.r - B.r) < 1e-7 && Math.abs(A.r * A.rows - Math.round(A.r * A.rows)) < 1e-6; };
  /** How deep in a collar the middle of an edge is, as the map is told it (skin-even.js has it so): its row's, where it runs along one; left out for a point on the cut itself. */
  const depthOf = (a, b, { u, leaf }) => {
    if (onRow(a, b)) return deep[a];
    const d = deepIn(u, leaf), k = d && Math.round(d.r * d.rows), at = d && Math.abs(d.r - k / d.rows) < 1e-4 ? { ...d, r: k / d.rows } : d;
    return at && at.r < 1e-7 ? undefined : at;
  };
  /** Its place in the pattern, here (0) or at the i-th of the other shapes, put behind the others of seen[i]. */
  const put = (i, v, { u, leaf }, d) => { const p = [0, 0, 0]; places[i](u, leaf, p, d); for (let k = 0; k < 3; k++) seen[i][3 * v + k] = p[k]; };

  /** The way out of the triangle a b c, as long as twice its area; and the cosine between two of them. */
  const outOf = (a, b, c) => {
    const x = pos[3 * a], y = pos[3 * a + 1], z = pos[3 * a + 2], x1 = pos[3 * b] - x, y1 = pos[3 * b + 1] - y, z1 = pos[3 * b + 2] - z, x2 = pos[3 * c] - x, y2 = pos[3 * c + 1] - y, z2 = pos[3 * c + 2] - z;
    return [y1 * z2 - z1 * y2, z1 * x2 - x1 * z2, x1 * y2 - y1 * x2];
  };
  const lean = (N, M) => (N[0] * M[0] + N[1] * M[1] + N[2] * M[2]) / (Math.sqrt((N[0] * N[0] + N[1] * N[1] + N[2] * N[2]) * (M[0] * M[0] + M[1] * M[1] + M[2] * M[2])) || 1);
  /** Do the two triangles on an edge face away from each other on the figure, and is it the longest of either? One of them has then gone over as its corners went where they belong: it was thinner than the figure bends there. */
  const facesAway = (h, g, long) => {
    const a = T[h], b = T[next(h)], c = T[last(h)], d = T[last(g)];
    return !(lean(outOf(a, b, c), outOf(b, a, d)) >= 0) && ((long >= apart(a, c) && long >= apart(b, c)) || (long >= apart(a, d) && long >= apart(b, d)));
  };

  /** Do more than two edges stand where the side h does, or is its triangle sewn to itself there? (At the tip of a cone: such an edge is let be.) */
  const atTip = (h) => twin[h] < 0 && (mate[h] === -2 || (mate[h] >= 0 && Math.floor(mate[h] / 3) === Math.floor(h / 3)));

  /** Are both ends of an edge on one ring? (It runs along it, or across the spike.) */
  const ringEdge = (a, b) => spikes.length > 0 && spike[a] >= 0 && spike[a] === spike[b] && high[a] === high[b] && RINGS.includes(high[a]);
  /** The middle of such an edge moved onto the ring, toward the corner of the one or the other triangle on the edge; null for an edge that runs across the spike. */
  const onRing = (h, g) => {
    const at = middle(T[h], T[next(h)], false), { up } = spikes[spike[T[h]]], level = high[T[h]], over = (u, leaf) => up(stand(u, leaf)) - level, x0 = over(at.u, at.leaf), c = [T[last(h)], T[last(g)]].find((v) => ((spike[v] === spike[T[h]] ? high[v] : -0.5) - level) * x0 < 0);
    if (Math.abs(x0) < 1e-4) return at;
    if (c === undefined || Math.abs(x0) > 0.05) return null;
    const leaf = Math.max(at.leaf, piece[c]), go = (t) => onSheet([0, 1, 2].map((k) => (1 - t) * at.u[k] + t * U[3 * c + k]));
    let t0 = 0, t1 = 1, u = at.u;
    for (let r = 0; r < 10; r++) { const t = (t0 + t1) / 2; u = go(t); if (over(u, leaf) * x0 > 0) t0 = t; else t1 = t; }
    return { u, leaf };
  };

  /**
   * Is the edge e to be halved? The middle of it, as { at (as `middle` has it), p: where that stands }, and of the one that it is sewn to, `more`; or null. Two things are asked of the figure's place p of the middle: how far the
   * edge runs beside it, off the figure (`off`); and how far beside it on the figure either triangle shows the place of the pattern that belongs there (`wide`).
   */
  const four = new Float64Array(12), asked = (e) => {
    const h = sideOf[e], g = twin[h], a = T[h], b = T[next(h)], long = apart(a, b);
    const back = g >= 0 && long > 0.002 * size && facesAway(h, g, long);
    if (!(back || long > SHORT * size) || atTip(h)) return null;
    const ring = g >= 0 && ringEdge(a, b) ? onRing(h, g) : null, at = ring || middle(a, b, g < 0), m = g < 0 ? mate[h] : -1;
    let p = stand(at.u, at.leaf).slice(), more = null;
    if (m >= 0) { const c = T[m], d = T[next(m)]; more = middle(c, d, true); const q = stand(more.u, more.leaf); p = p.map((x, k) => (x + q[k]) / 2); }
    // (the way out there: that of the triangles on the edge, by their areas)
    const N = [0, 0, 0], sides = [h, g >= 0 ? g : m].filter((x) => x >= 0);
    sides.forEach((x, i) => {
      const [A, B, C] = [T[x], T[next(x)], T[last(x)]].map((v) => 3 * v), s = i && m >= 0 && same.get(m) ? -1 : 1, x1 = pos[B] - pos[A], y1 = pos[B + 1] - pos[A + 1], z1 = pos[B + 2] - pos[A + 2], x2 = pos[C] - pos[A], y2 = pos[C + 1] - pos[A + 1], z2 = pos[C + 2] - pos[A + 2];
      N[0] += s * (y1 * z2 - z1 * y2); N[1] += s * (z1 * x2 - x1 * z2); N[2] += s * (x1 * y2 - y1 * x2);
    });
    const l = Math.hypot(...N) || 1, off = Math.abs([0, 1, 2].reduce((sum, k) => sum + (p[k] - (pos[3 * a + k] + pos[3 * b + k]) / 2) * N[k], 0)) / l, d = depthOf(a, b, at);
    // (the place that belongs there, and where a triangle on the edge has it drawn: straight between its corners)
    const P = seen[0], S = [0, 0, 0];
    let wide = 0;
    for (const x of [h, g, m]) {
      if (x < 0) continue;
      if (x === h) places[0](at.u, at.leaf, S, d); else if (x === m) places[0](more.u, more.leaf, S, depthOf(T[m], T[next(m)], more));
      const [A, B, C] = [T[x], T[next(x)], T[last(x)]].map((y) => 3 * y);
      for (let k = 0; k < 3; k++) { four[k] = P[A + k]; four[3 + k] = P[B + k]; four[6 + k] = P[C + k]; four[9 + k] = S[k]; }
      const D = windOf(four, 0, 1, 2);
      if (!(Math.abs(D) > 1e-300)) continue;
      const f = windOf(four, 0, 3, 2) / D, r = windOf(four, 0, 1, 3) / D, w = [0, 1, 2].map((k) => pos[A + k] + f * (pos[B + k] - pos[A + k]) + r * (pos[C + k] - pos[A + k]) - p[k]), up = (w[0] * N[0] + w[1] * N[1] + w[2] * N[2]) / l;
      wide = Math.max(wide, Math.sqrt(Math.max(0, w[0] * w[0] + w[1] * w[1] + w[2] * w[2] - up * up)));
    }
    // (an edge that no other triangle is on is the figure's own outline: there it counts how far the figure is beside the edge, whichever way)
    const bow = ring || (g < 0 && m < 0) ? Math.hypot(...[0, 1, 2].map((k) => p[k] - (pos[3 * a + k] + pos[3 * b + k]) / 2)) : 0;
    const much = Math.max(off / (OFF * size), wide / (BESIDE * size), off > LEAST * size ? (8 * off) / (TURN * long) : 0, wide > LEAST * size ? (4 * wide) / (LINE * long) : 0, bow > RIM_LEAST * size ? (8 * bow) / ((ring ? RING_TURN : RIM_TURN) * long) : 0, back ? 1e3 : 0);
    // (beside: how far what is drawn is from where it belongs)
    return much > 1 ? { e, long, at, p, d, more, much, beside: back ? Infinity : Math.max(off, wide, bow), ring: ring ? high[a] : null } : null;
  };

  /** The number of a new point, the middle of the edge from a to b; `beside`: the one that it stands with, if there is one. */
  const add = (a, b, at, p, d, beside = -1) => {
    const v = n++, x = apply(W.A, at.u), k = 1 / (1 + x[2]);
    if (spikes.length) { const [i, y] = beside < 0 ? upAt(p) : [spike[beside], high[beside]]; spike.push(i); high.push(y); }
    U.push(...at.u); pos.push(...p); piece.push(at.leaf); tile.push((at.leaf ? -1 : 1) * k * x[0], k * x[1]); one.push(beside < 0 ? v : one[beside]);
    if (beside >= 0) company.set(one[beside], [...withIt(beside), v]);
    if (fade) fade.push((fade[a] + fade[b]) / 2);
    if (deep) deep.push(d);
    return v;
  };
  // (nor is it any more with those that it stood with: the next point has its number)
  const drop = () => { n--; if (one[n] !== n) company.get(one[n]).pop(); U.length = pos.length = 3 * n; tile.length = 2 * n; piece.length = one.length = n; if (spikes.length) spike.length = high.length = n; if (fade) fade.length = n; if (deep) deep.length = n; for (const Q of seen) Q.length = 3 * n; };
  /** Would the triangle on the side h, with its new corner v, be two that run the right way round wherever it does, at every shape? */
  const holds = (h, v) => { const a = T[h], b = T[next(h)], c = T[last(h)]; return seen.every((Q) => { const was = sense * windOf(Q, a, b, c), least = 0.02 * was; return !(was > 0) || (sense * windOf(Q, a, v, c) > least && sense * windOf(Q, v, b, c) > least); }) && onCell(a, v, c) && onCell(v, b, c); };
  const pair = (h, g) => { twin[h] = g; if (g >= 0) twin[g] = h; }, own = (h, e) => { edgeOf[h] = e; sideOf[e] = h; };
  /** The triangle on the side h in two, by the point v on it: h is what runs to v, and → the side that runs on from it. The edge from v to the corner across is new. */
  const touched = new Set(), part = (h, v, fresh) => {
    const nh = next(h), b = T[nh], c = T[last(h)], bc = twin[nh], e = edgeOf[nh], m = mate[nh], k = T.length;
    T.push(v, b, c); twin.push(-1, -1, -1); mate.push(-1, m, -1); edgeOf.push(-1, -1, -1); T[nh] = v; mate[nh] = -1;
    if (m >= 0) { mate[m] = k + 1; same.set(k + 1, same.get(nh)); }
    pair(k + 1, bc); edgeOf[k + 1] = e; if (sideOf[e] === nh) sideOf[e] = k + 1;
    pair(nh, k + 2);
    const mid = sideOf.push(nh) - 1;
    edgeOf[nh] = edgeOf[k + 2] = mid; fresh.push(mid);
    touched.add(mid).add(edgeOf[h]).add(edgeOf[k]).add(edgeOf[k + 1]).add(edgeOf[last(h)]);
    return k;
  };
  /** The edge h halved at v, with the triangles on it. → the two halves as sides: [the one to v, the one from it] */
  const halve = (h, v, fresh, again) => {
    const g = twin[h], e = edgeOf[h], k = part(h, v, fresh), f = sideOf.push(k) - 1;
    edgeOf[k] = f; if (again) fresh.push(e, f);
    if (g < 0) { twin[h] = twin[k] = -1; return [h, k]; }
    const o = part(g, v, fresh);                                              // (g: from b to v, o: on from v to a)
    pair(h, o); pair(k, g);
    own(h, e); edgeOf[o] = e; own(k, f); edgeOf[g] = f;
    return [h, k];
  };

  /** The edge e cut in two at `at` (where that stands: p; how deep in a collar: d), and the one that it is sewn to at `more`, if every triangle there goes on running the right way round. → the new point, or −1 */
  const cutAt = ({ e, at, p, d, more }, fresh, again) => {
    const h = sideOf[e], g = twin[h], m = g < 0 ? mate[h] : -1, v = add(T[h], T[next(h)], at, p, d);
    places.forEach((_, i) => put(i, v, at, d));
    if (!holds(h, v) || (g >= 0 && !holds(g, v))) { drop(); return -1; }
    if (far.length) putFar(v);
    if (m >= 0) {
      const w = add(T[m], T[next(m)], more, p, depthOf(T[m], T[next(m)], more), v);
      places.forEach((_, i) => put(i, w, more, deep ? deep[w] : undefined));
      if (!holds(m, w)) { drop(); drop(); return -1; }
      if (far.length) putFar(w);
      const s = same.get(h), [h0, h1] = halve(h, v, fresh, again), [m0, m1] = halve(m, w, fresh, again);
      for (const [x, y] of s ? [[h0, m0], [h1, m1]] : [[h0, m1], [h1, m0]]) { mate[x] = y; mate[y] = x; same.set(x, s).set(y, s); }
    } else halve(h, v, fresh, again);
    return v;
  };

  // ---- the rings round the spikes
  /**
   * The corner v of the side h put on a ring, at the place `at` near by, which stands at p: with its place in the pattern where it is free to move, and every triangle round it goes on running the right way
   * round; where it is not (it is on a line that has to stay, or is sewn to another) only if p is no way off. → was it?
   */
  const putOn = (h, at, p) => {
    const v = T[h], ring = [h];
    for (let g = twin[last(h)]; g !== h; g = twin[last(g)]) { if (g < 0 || ring.length > 60) { ring.length = 0; break; } ring.push(g); }
    if (ring.length && !heldAt(v) && !(deep && deep[v]) && at.leaf === piece[v]) {
      const was = U.slice(3 * v, 3 * v + 3), had = seen.map((Q) => Q.slice(3 * v, 3 * v + 3)), rounds = () => seen.map((Q) => ring.map((g) => sense * windOf(Q, T[g], T[next(g)], T[last(g)]))), before = rounds();
      for (let k = 0; k < 3; k++) U[3 * v + k] = at.u[k];
      places.forEach((_, i) => put(i, v, at, undefined));
      if (rounds().every((all, i) => all.every((x, j) => x > 0.2 * before[i][j])) && ring.every((g) => onCell(T[g], T[next(g)], T[last(g)]))) {
        const x = apply(W.A, at.u), k = 1 / (1 + x[2]);
        for (let j = 0; j < 3; j++) pos[3 * v + j] = p[j];
        tile[2 * v] = (at.leaf ? -1 : 1) * k * x[0]; tile[2 * v + 1] = k * x[1];
        return true;
      }
      for (let k = 0; k < 3; k++) U[3 * v + k] = was[k];
      seen.forEach((Q, i) => { for (let k = 0; k < 3; k++) Q[3 * v + k] = had[i][k]; });
    }
    if (Math.hypot(p[0] - pos[3 * v], p[1] - pos[3 * v + 1], p[2] - pos[3 * v + 2]) > BESIDE * size) return false;
    for (const x of withIt(v)) for (let k = 0; k < 3; k++) pos[3 * x + k] = p[k];
    return true;
  };
  /** Every edge that goes over the ring so far up a spike cut where it does. An end that stands all but on the ring is put on it (but for one on another ring: it stays there). */
  function* ringed(level, fresh = []) {
    const upOf = (v, i) => (spike[v] === i ? high[v] : -0.5), mark = (v, i) => { for (const x of withIt(v)) { spike[x] = i; high[x] = level; } };
    for (let e = 0, all = sideOf.length, many = 0; e < all; e++) {
      const h = sideOf[e], g = twin[h], m = g < 0 ? mate[h] : -1, a = T[h], b = T[next(h)], i = high[a] > level ? spike[a] : spike[b], x0 = upOf(a, i) - level;
      if (i < 0 || !(x0 * (upOf(b, i) - level) < 0) || (m >= 0 && edgeOf[m] < e) || atTip(h)) continue;
      if (!(many++ & 3)) yield* rest();
      let t0 = 0, t1 = 1, t = 0.5, at = null, p = null;
      for (let r = 0; r < 9; r++) {
        t = (t0 + t1) / 2; at = middle(a, b, g < 0, t); p = stand(at.u, at.leaf).slice();
        const x = spikes[i].up(p) - level;
        if (Math.abs(x) < 1e-3) break;
        if (x * x0 > 0) t0 = t; else t1 = t;
      }
      const end = t < 0.5 ? a : b;
      if (Math.min(t, 1 - t) < NEAR && !RINGS.includes(high[end]) && putOn(t < 0.5 ? h : next(h), at, p)) { mark(end, i); continue; }
      const v = cutAt({ e, at, p, d: depthOf(a, b, at), more: m >= 0 ? middle(T[m], T[next(m)], true, same.get(h) ? t : 1 - t) : null }, fresh, false);
      if (v >= 0) mark(v, i);
    }
  }

  // ---- the places of the points along the ways of the sliders (`slid`), told when the figure and its print at home have all their points
  // (where nothing is told of a point it has no number, and a triangle with it is not asked there)
  const far = [], where = [0, 0, 0], tell = { v: 0, at: (i, p) => { const Q = far[i], j = 3 * tell.v; Q[j] = p[0]; Q[j + 1] = p[1]; Q[j + 2] = p[2]; } };
  const putFar = (v) => { for (let k = 0; k < 3; k++) where[k] = U[3 * v + k]; for (const Q of far) Q[3 * v] = NaN; tell.v = v; slid.at(where, piece[v], deep ? deep[v] : undefined, tell.at); };
  /** At the i-th of those shapes, does the triangle a b c lie the wrong way round? And at the first of them that it does so at, −1: at none; and at how many, of the two triangles a b c and d e f together. */
  const isOver = (i, a, b, c) => { const Q = far[i], x = Q[3 * a] + Q[3 * b] + Q[3 * c]; return x === x && sense * windOf(Q, a, b, c) < 0; }, overAt = (a, b, c) => { for (let i = 0; i < far.length; i++) if (isOver(i, a, b, c)) return i; return -1; };
  const overs = (a, b, c, d, e, f) => { let k = 0; for (let i = 0; i < far.length; i++) { if (isOver(i, a, b, c)) k++; if (isOver(i, d, e, f)) k++; } return k; };

  // ---- a corner that lies all but on the edge across from it
  const { hinge } = W.cell, hingeLine = normals[hinge];
  /** The lines that have to stay which a point is on, as bits: the fold between the two leaves, and the creases of the map. */
  const linesOf = (v) => { let on = Math.abs(form([U[3 * v], U[3 * v + 1], U[3 * v + 2]], hingeLine)) < 1e-9 * U[3 * v + 2] ? 1 : 0; lines.forEach((l, k) => { if (Math.abs(U[3 * v] * l[0] + U[3 * v + 1] * l[1] - U[3 * v + 2] * l[2]) < 1e-7 * U[3 * v + 2]) on |= 2 << (k % 30); }); return on; };
  const held = [], heldAt = (v) => { while (held.length <= v) held.push(linesOf(held.length)); return held[v]; };
  const far2 = (a, b) => { const x = pos[3 * a] - pos[3 * b], y = pos[3 * a + 1] - pos[3 * b + 1], z = pos[3 * a + 2] - pos[3 * b + 2]; return x * x + y * y + z * z; };
  /** The cosine of the angle at c between a and b, on the figure. */
  const cosAt = (c, a, b) => { const x = far2(c, a), y = far2(c, b); return (x + y - far2(a, b)) / (2 * Math.sqrt(Math.max(1e-300, x * y))); };
  /**
   * The edge e given up for the other diagonal of its four corners, where one of them lies all but on it, or the two triangles face away from each other, if they then run the right way round at every shape. → was it?
   * `upright`: or where fewer of the two are turned over so along the ways of the sliders, and the figure has no sharper an edge there.
   */
  const turned = (e, upright = false) => {
    const h = sideOf[e], g = twin[h];
    if (g < 0) return false;
    const nh = next(h), lh = last(h), ng = next(g), lg = last(g), a = T[h], b = T[nh], c = T[lh], d = T[lg], cc = cosAt(c, a, b), cd = cosAt(d, a, b);
    if (c === d) return false;
    const flatly = Math.min(cc, cd) < FLAT && Math.min(cosAt(a, c, d), cosAt(b, c, d)) > Math.min(cc, cd), over = lean(outOf(a, b, c), outOf(b, a, d));
    if (upright ? !(lean(outOf(a, d, c), outOf(d, b, c)) > Math.min(over, 0.9) - 1e-9) : !(over > 0 ? flatly : lean(outOf(a, d, c), outOf(d, b, c)) > Math.max(0, over))) return false;
    if (far.length) { const now = overs(a, b, c, b, a, d), then = overs(a, d, c, d, b, c); if (upright ? then >= now : then > now) return false; }
    if (heldAt(a) & heldAt(b) || onRow(a, b) || (over > 0 && ringEdge(a, b))) return false;
    const leaf = Math.max(piece[a], piece[b], piece[c], piece[d]);
    if ([a, b, c, d].some((v) => piece[v] !== leaf && !(heldAt(v) & 1))) return false;
    const ad = twin[ng], bc = twin[nh];
    if ((ad >= 0 && T[last(ad)] === c) || (bc >= 0 && T[last(bc)] === d)) return false;
    if (!seen.every((Q) => { const least = 0.02 * Math.min(sense * windOf(Q, a, b, c), sense * windOf(Q, b, a, d)); return sense * windOf(Q, a, d, c) > Math.max(0, least) && sense * windOf(Q, d, b, c) > Math.max(0, least); }) || !onCell(a, d, c) || !onCell(d, b, c)) return false;
    const mbc = mate[nh], mad = mate[ng], ebc = edgeOf[nh], ead = edgeOf[ng], sbc = same.get(nh), sad = same.get(ng);
    T[nh] = d; T[ng] = c;
    const put1 = (x, tw, mt, ed, sm) => { pair(x, tw); mate[x] = mt; if (mt >= 0) { mate[mt] = x; same.set(x, sm); } own(x, ed); };
    put1(h, ad, mad, ead, sad); put1(g, bc, mbc, ebc, sbc); pair(nh, ng); mate[nh] = mate[ng] = -1; edgeOf[nh] = edgeOf[ng] = e; sideOf[e] = nh;
    return true;
  };
  /** The same for all the edges `from`, and then for those round each that was: → which were. */
  function* turnAll(from) {
    const queue = [...from], waits = new Set(queue), times = new Map(), went = [];
    let many = 0;
    while (queue.length) {
      if (!(many++ & 31)) yield* rest();
      const e = queue.pop();
      waits.delete(e);
      if ((times.get(e) || 0) > 2 || !turned(e)) continue;
      times.set(e, (times.get(e) || 0) + 1); went.push(e);
      const h = sideOf[e], g = twin[h];
      for (const x of [next(h), last(h), next(g), last(g)]) { const f = edgeOf[x]; if (!waits.has(f)) { waits.add(f); queue.push(f); } }
    }
    return went;
  }

  /**
   * What is still the wrong way round on the figure: a triangle so small, or so thin, that the figure bends by more than its width within it. One of its corners is put in the middle of those round it, or half
   * way there, with the one that it stands with, where fewer triangles there then face away from one another. It moves by less than they are large. Says how many were moved.
   */
  function* settle() {
    const side = new Array(n).fill(-1), WAYS = [1, 0.5, 0.25];
    for (let h = 0; h < T.length; h++) if (side[T[h]] < 0 || twin[h] < 0) side[T[h]] = h;
    /** The sides that run out of a corner, from its side on the rim if it is on it. */
    const ringOf = (v) => { const out = []; let h = side[v]; do { out.push(h); h = twin[last(h)]; } while (h >= 0 && h !== side[v] && out.length < 200); return out; };
    const over = (h) => { const g = twin[h] >= 0 ? twin[h] : mate[h]; return g >= 0 && !(lean(outOf(T[h], T[next(h)], T[last(h)]), outOf(T[g], T[next(g)], T[last(g)])) >= 0) ? 1 : 0; };
    /** Do the triangles round a corner look much the same way? */
    const flatly = (ring) => { const all = [0, 0, 0]; let sum = 0; for (const h of ring) { const N = outOf(T[h], T[next(h)], T[last(h)]); sum += Math.hypot(...N); for (let k = 0; k < 3; k++) all[k] += N[k]; } return Math.hypot(...all) > 0.6 * sum; };
    let many = 0;
    for (let t = 0; t < T.length; t += 3) {
      if (!(t & 127)) yield* rest();
      if (!over(t) && !over(t + 1) && !over(t + 2)) continue;
      for (const v of [T[t], T[t + 1], T[t + 2]]) {
        const all = withIt(v), ring = all.flatMap(ringOf);
        // (a mirror's rim stays where it is)
        if (ring.some((h) => (twin[h] < 0 && mate[h] < 0) || (twin[last(h)] < 0 && mate[last(h)] < 0))) continue;
        const wrong = () => ring.reduce((k, h) => k + over(h) + over(next(h)), 0), before = wrong();
        // (nor does a corner whose ring goes round something, a horn near its end)
        if (!before || !flatly(ring)) continue;
        const from = [0, 1, 2].map((k) => pos[3 * v + k]), mid = [0, 1, 2].map((k) => ring.reduce((q, g) => q + pos[3 * T[next(g)] + k] + pos[3 * T[last(g)] + k], 0) / (2 * ring.length)), go = (s) => { for (const x of all) for (let k = 0; k < 3; k++) pos[3 * x + k] = from[k] + s * (mid[k] - from[k]); };
        if (WAYS.some((s) => { go(s); return wrong() < before; })) { many++; break; }
        go(0);
      }
    }
    return many;
  }

  /**
   * What is turned over somewhere along the ways of the sliders though the map runs on there: a side of it is bent there by more than the triangle is high. One of its sides gives way to the other diagonal where that leaves fewer turned
   * over, or else its longest side at that shape is halved, and so a few rounds of those that a round has changed. (Until Tue 29 Dec 2026 nothing was asked beyond the four shapes about home, and at some place of the sliders up to a
   * hundredth of the figure of such a crown lay turned over, 3i*3i's and 64*2i's.)
   */
  function* unbent() {
    for (let i = 0; i < slid.many; i++) far.push(new Array(3 * n));
    for (let v = 0; v < n; v++) { if (!(v & 31)) yield* rest(); putFar(v); }
    let ask = Array.from({ length: T.length / 3 }, (_, t) => 3 * t);
    for (let r = 0; r < TIMES && ask.length; r++) {
      const over = [], fresh = [], touch = (t) => { for (let h = t; h < t + 3; h++) touched.add(edgeOf[h]); };
      let some = 0;
      for (const t of ask) { if (!(some++ & 63)) yield* rest(); const i = overAt(T[t], T[t + 1], T[t + 2]); if (i >= 0) over.push([t, T[t], T[t + 1], T[t + 2], i]); }
      for (const [t, a, b, c, i] of over) {
        if (T[t] !== a || T[t + 1] !== b || T[t + 2] !== c) continue;
        if (!(some++ & 3)) yield* rest();
        const across = [t, t + 1, t + 2].find((h) => { const g = twin[h], o = g - (g % 3); if (!turned(edgeOf[h], true)) return false; touch(o); return true; });
        if (across !== undefined) { touch(t); continue; }
        const Q = far[i], long = (x, y) => { const p = Q[3 * x] - Q[3 * y], q = Q[3 * x + 1] - Q[3 * y + 1], w = Q[3 * x + 2] - Q[3 * y + 2]; return p * p + q * q - w * w; }, [p, q, w] = [long(a, b), long(b, c), long(c, a)];
        const e = edgeOf[t + (p >= q && p >= w ? 0 : q >= w ? 1 : 2)], h = sideOf[e], m = twin[h] < 0 ? mate[h] : -1;
        if (apart(T[h], T[next(h)]) < SHORTEST * size || atTip(h)) continue;
        const at = middle(T[h], T[next(h)], twin[h] < 0), more = m >= 0 ? middle(T[m], T[next(m)], true) : null, x = stand(at.u, at.leaf), y = more ? stand(more.u, more.leaf) : x;
        cutAt({ e, at, p: x.map((z, k) => (z + y[k]) / 2), d: depthOf(T[h], T[next(h)], at), more }, fresh, false);
      }
      touched.delete(-1);
      for (const e of yield* turnAll(touched)) touched.add(e);
      ask = [...new Set([...touched].flatMap((e) => [sideOf[e], twin[sideOf[e]]]).filter((h) => h >= 0).map((h) => h - (h % 3)))];
      touched.clear();
    }
  }

  const most = Math.max(MANY, MORE * n), rounds = again ? ROUNDS_FAR : ROUNDS;
  yield* turnAll(sideOf.map((_, e) => e));
  if (spikes.length) for (const level of RINGS) yield* ringed(level);
  let ask = sideOf.map((_, e) => e);
  for (let r = 0; r < rounds + BACKS && ask.length; r++) {
    const long = [], done = new Set(), fresh = [];
    let some = 0;
    for (const e of ask) {
      if (!(some++ & 15)) yield* rest();
      const h = sideOf[e], m = twin[h] < 0 ? mate[h] : -1;
      if (m >= 0) { const o = edgeOf[m]; if (done.has(o)) continue; done.add(e); }
      const x = asked(e);
      if (x && (r < rounds || x.beside === Infinity)) long.push(x);
    }
    const room = Math.max(0, most - n - (long.length >> 3));
    if (long.length > room) { long.sort((x, y) => (x.beside === y.beside ? 0 : y.beside > x.beside ? 1 : -1)); while (long.length > room && long[long.length - 1].beside < Infinity) long.pop(); }
    // (the longest first: a triangle with all its edges halved is then four that are shaped much as it was)
    long.sort((x, y) => y.long - x.long);
    for (const x of long) { if (!(some++ & 7)) yield* rest(); const v = cutAt(x, fresh, x.much > AGAIN); if (v >= 0 && x.ring !== null) high[v] = x.ring; }
    // (an edge between two points outside a spike may have run over its foot, and its middle stands on the spike)
    if (spikes.length) for (const level of RINGS) yield* ringed(level, fresh);
    touched.delete(-1);
    const turns = yield* turnAll(touched), away = (e) => { const h = sideOf[e], g = twin[h]; return g >= 0 && facesAway(h, g, apart(T[h], T[next(h)])); };
    yield* rest();
    ask = [...new Set([...(r < rounds - 1 ? [...fresh, ...turns] : []), ...[...fresh, ...turns, ...touched].filter(away)])];
    touched.clear();
  }
  if (slid) yield* unbent();
  /** How much of the print is turned over at home, as a share of it. */
  const wrong = () => { let up = 0, down = 0; for (let t = 0; t < T.length; t += 3) { const x = sense * windOf(seen[0], T[t], T[t + 1], T[t + 2]); if (x > 0) up += x; else down -= x; } return down / (up + down); };
  for (let r = 0; r < SETTLES && (yield* settle()); r++);
  yield* rest();
  return {
    U: Float64Array.from(U), piece: Int32Array.from(piece), pos: Float32Array.from(pos), tile: Float32Array.from(tile), tri: (n > 65535 ? Uint32Array : Uint16Array).from(T), fade: fade && Float32Array.from(fade), deep, wrong: again ? wrong() : 0, together: Int32Array.from(one), up: spikes.length ? Uint8Array.from(high, (x, v) => (spike[v] < 0 || x < 0 ? 0 : x ? 2 : 1)) : null,
  };
}
