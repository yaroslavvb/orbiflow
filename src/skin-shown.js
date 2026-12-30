// skin-shown.js — the print of a mesh, read the other way about: which of its triangles shows a place of the pattern, and where on the painted figure that is. Pure: no DOM, no WebGL.
//
// Where a mirror has a corner at infinity its print comes to rest on a mesh of the crown, or of the band, that it is on (skin-relax.js). The places of the mesh are then other ones than those that a Length and a Twist
// move, and it is these that the sheet has to go by. So a crown's sheet keeps its places, and each of its points goes to where the mesh shows that place (whereShown; skin-mouth.js). And a band, whose mesh is its sheet, keeps its
// points, and each has its place at rest told by the triangle of the band, as it is laid, that this is in (carried; skin-cross.js, bandMesh).
//
// One goes to a place straight from the triangle that was found last, from side to side; over a seam by the motion that it is sewn by.
//
//   whereShown(mesh, Q, sewn, figure, rest)   -> in steps (in-steps.js), (p, leaf, crown) => where on the figure the place p is shown, told in the frame that the places of that leaf have. In the triangle the figure is told by its three corners and by how it runs on from
//                                       each: straight between them alone the print would have a bend at every edge of the mesh, which is a coarse one
//   carried(mesh, P, sewn, Q)           -> (L) => the places Q that the mesh has at rest, as they are when it is laid at L and no more at P
//       mesh     { tri, twin, pos, piece, crown }   twin: for each side of a triangle, by its first corner's number in `tri`, the same edge as the triangle beside it has it, −1 on the rim (twinsOf); piece: the leaf that each point is
//                on; crown: for each triangle the number of the crown it is on (two may hang on two necks of a ball, with no way from the one to the other)
//       Q        the places of its points
//       sewn     its seams, [{ a, b, turn }] (skin-relax.js)
//       figure   { amid, onto, spikes }   amid(v, as, leaf): the figure's own point between the points v of the mesh, each counting as `as` says; onto(p): what a place beside the figure is on it; spikes: the steep ones, each with how far
//                up it a point is (skin-ball.js, spikesOn): there the mesh is far too coarse, and the figure's own points stand

import { cross3, dot3 } from './gl-math.js';
import { FLIP_Y, apply, dist, frameToward, inv, mul, unitPt, windOf } from './hyp.js';
import { createRest } from './in-steps.js';
import { between, wayTo } from './skin-relax.js';

/** The cosh of how far two points of a seam are apart that tell which way it goes. */
const APART = 1.005;
const D = new Float64Array(9);
/** Up a spike's side, from its foot to so far up it, what the mesh shows gives way to the figure's own points: farther up the figure is too steep to be told by a mesh as coarse. */
const HIGH = 0.5;
/** No part of a triangle is told narrower by the slopes at its corners than this share of what it is straight between them; and so often are they halved for that, and then left out. */
const NARROW = 0.2, HALVES = 5;
/** A triangle holds a place that is beyond one of its sides by no more than this share of its height. */
const HOLDS = -0.01;

const next = (h) => (h % 3 === 2 ? h - 2 : h + 1), last = (h) => (h % 3 ? h - 1 : h + 2);
const spot = (A, v) => [A[3 * v], A[3 * v + 1], A[3 * v + 2]];

/** Each side's own other one: `twin`, as above. */
export function twinsOf(T, n) {
  const twin = new Array(T.length).fill(-1), from = new Int32Array(n).fill(-1), more = new Int32Array(T.length);
  for (let h = 0; h < T.length; h++) { more[h] = from[T[h]]; from[T[h]] = h; }
  for (let h = 0; h < T.length; h++) for (let g = from[T[next(h)]]; g >= 0; g = more[g]) if (T[next(g)] === T[h]) { twin[h] = g; break; }
  return twin;
}
/** Which leaf the triangle of the side h is on. (A point of the hinge, where the two hang together, is listed with the first.) */
export const leafAt = ({ tri, piece }, h) => { const t = h - (h % 3); return Math.max(piece[tri[t]], piece[tri[t + 1]], piece[tri[t + 2]]); };

/**
 * What each seam does, over to its one side and to the other: { to: the point that each of its points is there, M: the motion that carries a place there, turn: −1 where that is a mirror image }. It is told by the seam's point that is the
 * least far out and by one a length away from that: far out a place has no digits left to tell it, and an edge may be too short to.
 */
const crossings = (sewn, Q) => sewn.flatMap(({ a, b, turn }) => {
  const least = (of) => a.reduce((x, _, k) => (of(k) < of(x) ? k : x), 0), k = least((x) => Q[3 * a[x] + 2] + Q[3 * b[x] + 2]), l = least((x) => Math.abs(dist(spot(Q, a[x]), spot(Q, a[k])) - 1));
  const back = inv(frameToward(spot(Q, a[k]), spot(Q, a[l]))), M = mul(frameToward(spot(Q, b[k]), spot(Q, b[l])), turn < 0 ? mul(FLIP_Y, back) : back);
  return [{ to: new Map(a.map((v, i) => [v, b[i]])), M, turn }, { to: new Map(b.map((v, i) => [v, a[i]])), M: inv(M), turn }];
});

/** The point of a seam that tells which way it goes on from its point x: the nearest one along it that stands well apart. */
function onward(Q, list, x) {
  let best = x, most = 1 + 1e-12;
  for (let k = 1; k < list.length && most < APART; k++) for (const y of [x + k, x - k]) { if (!(y >= 0 && y < list.length)) continue; between(Q, 3 * list[x], 3 * list[y], D); if (D[8] > most) { most = D[8]; best = y; } }
  return best;
}
/**
 * How the figure runs on from each point of the mesh, six numbers each: a way in the pattern, as one sees it who stands at the point (skin-relax.js, between), goes to a way on the figure. It is the mean of what the triangles round the
 * point say, on both sides of a seam. (Where two seams meet the pattern goes round a cone point or a corner, and the mean over the way round is nothing.)
 */
function* slopesOf({ tri: T, pos }, Q, sewn, sense, rest) {
  const n = pos.length / 3, J = new Float64Array(6 * n), broad = new Float64Array(n), met = new Uint8Array(n);
  for (let h = 0; h < T.length; h++) {
    if (!(h & 63)) yield* rest();
    const v = T[h], b = 3 * T[next(h)], c = 3 * T[last(h)], a = 3 * v;
    between(Q, a, b, D); const x = D[2], y = D[5];
    between(Q, a, c, D); const p = D[2], q = D[5], all = sense * (x * q - y * p);
    if (!(all > 0)) continue;
    for (let k = 0; k < 3; k++) { const e = pos[b + k] - pos[a + k], f = pos[c + k] - pos[a + k]; J[6 * v + 2 * k] += sense * (q * e - y * f); J[6 * v + 2 * k + 1] += sense * (x * f - p * e); }
    broad[v] += all;
  }
  for (const { a, b } of sewn) for (const v of [...a, ...b]) met[v]++;
  for (const { a, b, turn } of sewn) a.forEach((v, x) => {
    const w = b[x];
    if (met[v] > 1 || met[w] > 1) return;
    // (one way along the seam, and square to it, as it is seen from either point)
    const y = onward(Q, a, x), [c, s] = wayTo(Q, v, a[y]), [e, f] = wayTo(Q, w, b[y]), R = [e * c + turn * f * s, e * s - turn * f * c, f * c - turn * e * s, f * s + turn * e * c], A = J.slice(6 * v, 6 * v + 6), B = J.slice(6 * w, 6 * w + 6);
    for (let k = 0; k < 6; k += 2) { J[6 * v + k] += B[k] * R[0] + B[k + 1] * R[2]; J[6 * v + k + 1] += B[k] * R[1] + B[k + 1] * R[3]; J[6 * w + k] += A[k] * R[0] + A[k + 1] * R[1]; J[6 * w + k + 1] += A[k] * R[2] + A[k + 1] * R[3]; }
    broad[v] = broad[w] = broad[v] + broad[w];
  });
  for (let v = 0; v < n; v++) for (let j = 0; j < 6; j++) J[6 * v + j] = met[v] > 1 || !broad[v] ? 0 : J[6 * v + j] / broad[v];
  return J;
}

/** The corners of a triangle, the middles of its sides and its own, by how much each corner counts there. */
const PARTS = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5], [1 / 3, 1 / 3, 1 / 3]], mix = (e, w) => [0, 1, 2].map((k) => w[0] * e[0][k] + w[1] * e[1][k] + w[2] * e[2][k]);
/**
 * The slopes J, less steep where a triangle would be told folded over by them: one that is long in the pattern, with the figure running on by unlike ways from its corners. There those of its corners count half as much, and half of that, until
 * no part of it lies the other way round. (By the lower mouth of *2i*3i the print ran back on itself so, and a line of the Quotient had a tooth.)
 */
function* tamed({ tri: T, pos }, Q, J, rest) {
  const L = new Float64Array(4 * T.length), P = (v) => [pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  // (from each corner the ways to the next one and to the last, as it sees them)
  for (let h = 0; h < T.length; h++) { if (!(h & 63)) yield* rest(); [T[next(h)], T[last(h)]].forEach((w, j) => { between(Q, 3 * T[h], 3 * w, D); L[4 * h + 2 * j] = D[2]; L[4 * h + 2 * j + 1] = D[5]; }); }
  /** Twice what the slopes at its two ends put to the middle of the side h. */
  const bow = (h) => { const g = next(h), v = T[h], w = T[g]; return [0, 1, 2].map((k) => (J[6 * v + 2 * k] * L[4 * h] + J[6 * v + 2 * k + 1] * L[4 * h + 1] + J[6 * w + 2 * k] * L[4 * g + 2] + J[6 * w + 2 * k + 1] * L[4 * g + 3]) / 4); };
  /** Is some part of the triangle t told turned over, or all but? (Its sides are curves of the second degree, and so its two ways along are straight between those at its corners.) */
  const folds = (t) => {
    const a = P(T[t]), x = sub(P(T[t + 1]), a), y = sub(P(T[t + 2]), a), N = cross3(x, y), [p, q, r] = [bow(t), bow(t + 1), bow(t + 2)];
    // (at the three corners: along the first side, and along the last one back)
    const u = [0, 1, 2].map((c) => x.map((z, k) => z + 2 * (c === 0 ? p[k] : c === 1 ? -p[k] : q[k] - r[k]))), v = [0, 1, 2].map((c) => y.map((z, k) => z + 2 * (c === 0 ? r[k] : c === 1 ? q[k] - p[k] : -r[k])));
    return PARTS.some((w) => dot3(cross3(mix(u, w), mix(v, w)), N) < NARROW * dot3(N, N));
  };
  const all = Array.from({ length: T.length / 3 }, (_, t) => 3 * t);
  for (let r = 0, ask = all; r <= HALVES && ask.length; r++) {
    const steep = new Set();
    for (const t of ask) { if (!(t & 63)) yield* rest(); if (folds(t)) steep.add(T[t]).add(T[t + 1]).add(T[t + 2]); }
    for (const v of steep) for (let j = 0; j < 6; j++) J[6 * v + j] *= r < HALVES ? 0.5 : 0;
    ask = steep.size ? all.filter((t) => steep.has(T[t]) || steep.has(T[t + 1]) || steep.has(T[t + 2])) : [];
  }
  return J;
}

/**
 * The way over a mesh, with its places Q: { to(x, y, leaf, crown): the triangle that holds that place, told in the frame that the places of that leaf have; w: how much each of its corners counts there; at(): the place as that triangle has
 * it; crossed: the seams gone over on the way, in their order; seams, sense: which way round its triangles run }.
 */
function walkOn(mesh, Q, sewn) {
  const { tri: T, twin, piece } = mesh, n = piece.length, seams = crossings(sewn, Q), over = new Int32Array(T.length).fill(-1), by = new Int32Array(T.length), rim = new Map(), crossed = [], w = [0, 0, 0];
  twin.forEach((g, h) => { if (g < 0) rim.set(T[h] * n + T[next(h)], h); });
  for (const h of rim.values()) seams.forEach(({ to, turn }, s) => { const a = to.get(T[h]), b = to.get(T[next(h)]); if (over[h] < 0 && a !== undefined && b !== undefined) { over[h] = rim.get(turn < 0 ? a * n + b : b * n + a) ?? -1; by[h] = s; } });
  // (behind the mesh's own places: where the way begins, and where it goes)
  const R = new Float64Array(3 * n + 6), S = n, G = n + 1, put = (v, x, y) => { R[3 * v] = x; R[3 * v + 1] = y; R[3 * v + 2] = Math.sqrt(1 + x * x + y * y); };
  R.set(Q);
  const area = (t) => windOf(R, T[t], T[t + 1], T[t + 2]), large = [];
  let sum = 0, found = 0;
  for (let t = 0; t < T.length; t += 3) { sum += Math.sign(area(t)); const d = 2 * mesh.crown[t / 3] + leafAt(mesh, t); if (large[d] === undefined || Math.abs(area(t)) > Math.abs(area(large[d]))) large[d] = t; }
  const sense = Math.sign(sum), from = large.slice(), onLeft = (v) => sense * windOf(R, S, G, v) > 0;
  /** Begin in the middle of the triangle t: → the side that the way leaves it by, whose first corner is on the right of the way and whose second is on the left. */
  function begin(t) {
    let x = 0, y = 0, z = 0;
    for (let k = 0; k < 3; k++) { const v = 3 * T[t + k]; x += R[v]; y += R[v + 1]; z += R[v + 2]; }
    const l = 1 / Math.sqrt(z * z - x * x - y * y);
    put(S, x * l, y * l);
    const a = onLeft(T[t]), b = onLeft(T[t + 1]), c = onLeft(T[t + 2]);
    return !a && b ? t : !b && c ? t + 1 : t + 2;
  }
  /** How much each corner of the triangle t counts at the place in G, into w: → the least of the three, less than nought where the place is not in it. */
  function countIn(t) {
    const a = T[t], b = T[t + 1], c = T[t + 2], all = sense * windOf(R, a, b, c), x0 = (sense * windOf(R, G, b, c)) / all, x1 = (sense * windOf(R, a, G, c)) / all, x2 = (sense * windOf(R, a, b, G)) / all, s = Math.max(0, x0) + Math.max(0, x1) + Math.max(0, x2);
    if (!(all > 0)) { w.fill(1 / 3); return -Infinity; }
    w[0] = Math.max(0, x0) / s; w[1] = Math.max(0, x1) / s; w[2] = Math.max(0, x2) / s;
    return Math.min(x0, x1, x2);
  }
  /** The same from the triangle t on, into `found` and w. → by how much it holds it (countIn) */
  function find(x, y, t) {
    put(G, x, y); crossed.length = 0;
    let h = begin(t);
    for (let left = 2 * T.length; left > 0 && sense * windOf(R, T[h], T[next(h)], G) < 0; left--) {
      let g = twin[h];
      if (g < 0 && over[h] < 0) {
        // (the rim. A place on it is no farther beyond than its last digits; but one far along may be come to too soon: on from the middle of the triangle here)
        const here = h - (h % 3);
        if (here === t) break;
        t = here; h = begin(t);
        continue;
      }
      if (g < 0) { g = over[h]; crossed.push(by[h]); for (const v of [S, G]) { const q = apply(seams[by[h]].M, spot(R, v)); put(v, q[0], q[1]); } }
      h = onLeft(T[last(g)]) ? next(g) : last(g);
    }
    found = h - (h % 3);
    return countIn(found);
  }
  // (at an end's last stretch a few triangles have no width, and none is to be begun from; nor one that is over a seam, whose places are told in another frame)
  const to = (x, y, leaf, crown) => {
    const door = 2 * crown + leaf;
    if (find(x, y, from[door]) > HOLDS) { if (!crossed.length) from[door] = found; return found; }
    const far = find(x, y, large[door]);
    if (far > HOLDS) return found;
    // (a place at the very end of a needle may be by its last digits outside the mesh, and the way to it leaves the mesh too soon: of all the triangles of that leaf the one that has it the most)
    put(G, x, y);
    let most = far, at = -1;
    for (let t = 0; t < T.length; t += 3) if (mesh.crown[t / 3] === crown && leafAt(mesh, t) === leaf) { const much = countIn(t); if (much > most) { most = much; at = t; } }
    if (at < 0) { find(x, y, large[door]); return found; }
    crossed.length = 0; found = at; countIn(at);
    return found;
  };
  return { to, w, at: () => spot(R, G), crossed, seams, sense };
}

/** As the head of this file says. (A seam is another line on the figure now than it was, and a place that a leaf has may be shown beyond it.) */
export function* whereShown(mesh, Q, sewn, { amid, onto, spikes }, rest = createRest()) {
  const { tri: T, twin, pos } = mesh, walk = walkOn(mesh, Q, sewn), { w } = walk, J = yield* tamed(mesh, Q, yield* slopesOf(mesh, Q, sewn, walk.sense, rest), rest), two = new Float64Array(6);
  /** Where the mesh has the place p between its points v, each counting as `as` says: straight between, and half of the way on that the figure runs from each (where a map bends alike all over a triangle that leaves nothing out). */
  const bent = (v, as, p) => {
    const m = [0, 0, 0];
    for (let k = 0; k < 3; k++) two[3 + k] = p[k];
    for (let j = 0; j < v.length; j++) {
      const i = 3 * v[j];
      for (let k = 0; k < 3; k++) two[k] = Q[i + k];
      between(two, 0, 3, D);
      for (let k = 0; k < 3; k++) m[k] += as[j] * (pos[i + k] + (J[2 * i + 2 * k] * D[2] + J[2 * i + 2 * k + 1] * D[5]) / 2);
    }
    return m;
  };
  return ([x, y], leaf, crown) => {
    const t = walk.to(x, y, leaf, crown), v = [T[t], T[t + 1], T[t + 2]], m = bent(v, w, walk.at());
    let near = 0;
    for (const { up } of spikes) near = Math.max(near, up(m) / HIGH);
    if (near >= 1) return amid(v, w, leafAt(mesh, t));
    // (on the mesh's border, the rim and the seams, it is the figure's own point between two of them, and beside it as much the more as it is nearer)
    for (let i = 0; i < 3; i++) if (twin[t + ((i + 1) % 3)] < 0 && w[i] < 1 - 1e-9) {
      const a = (i + 1) % 3, b = (i + 2) % 3, on = 1 - w[i], ends = [v[a], v[b]], as = [w[a] / on, w[b] / on], x = amid(ends, as, leafAt(mesh, t)), had = bent(ends, as, unitPt([0, 1, 2].map((k) => as[0] * Q[3 * ends[0] + k] + as[1] * Q[3 * ends[1] + k])));
      for (let k = 0; k < 3; k++) m[k] += on * (x[k] - had[k]);
    }
    const p = onto(m);
    if (!(near > 0)) return p;
    const own = amid(v, w, leafAt(mesh, t)), s = near * near * (3 - 2 * near);
    return onto(p.map((x, k) => x + s * (own[k] - x)));
  };
}

/** As the head of this file says. */
export function carried(mesh, P, sewn, Q) {
  const { tri: T, piece } = mesh, n = piece.length, walk = walkOn(mesh, P, sewn), on = new Int32Array(n), by = new Float64Array(3 * n), over = [];
  for (let v = 0; v < n; v++) { on[v] = walk.to(Q[3 * v], Q[3 * v + 1], piece[v], 0); by.set(walk.w, 3 * v); if (walk.crossed.length) over[v] = [...walk.crossed].reverse(); }
  return (L) => {
    const out = new Float64Array(3 * n), seams = crossings(sewn, L);
    for (let v = 0; v < n; v++) {
      let p = [0, 0, 0];
      for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) p[k] += by[3 * v + j] * L[3 * T[on[v] + j] + k];
      // (back over the seams that it went over: what the one of two sides does, the other undoes)
      for (const s of over[v] || []) p = apply(seams[s ^ 1].M, p);
      out.set(unitPt(p), 3 * v);
    }
    return out;
  };
}
