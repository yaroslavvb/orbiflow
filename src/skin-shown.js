// skin-shown.js — the print of a mesh, read the other way about: which of its triangles shows a place of the pattern, and where on the painted figure that is. Pure: no DOM, no WebGL.
//
// Where a mirror has a corner at infinity its print comes to rest on a mesh of the crown, or of the band, that it is on (skin-relax.js). The places of the mesh are then other ones than those that a Length and a Twist
// move, and it is these that the sheet has to go by. So a crown's sheet keeps its places, and each of its points goes to where the mesh shows that place (whereShown; skin-mouth.js). And a band, whose mesh is its sheet, keeps its
// points, and each has its place at rest told by the triangle of the band, as it is laid, that this is in (carried; skin-cross.js, bandMesh).
//
// One goes to a place straight from the triangle that was found last, from side to side; over a seam by the motion that it is sewn by.
//
//   whereShown(mesh, Q, sewn, figure)   -> (p, leaf, crown) => where on the figure the place p is shown, told in the frame that the places of that leaf have. In the triangle the figure is told by its three corners and by how it runs on from
//                                       each: straight between them alone the print would have a bend at every edge of the mesh, which is a coarse one
//   carried(mesh, P, sewn, Q)           -> (L) => the places Q that the mesh has at rest, as they are when it is laid at L and no more at P
//       mesh     { tri, twin, pos, piece, crown }   twin: for each side of a triangle, by its first corner's number in `tri`, the same edge as the triangle beside it has it, −1 on the rim (twinsOf); piece: the leaf that each point is
//                on; crown: for each triangle the number of the crown it is on (two may hang on two necks of a ball, with no way from the one to the other)
//       Q        the places of its points
//       sewn     its seams, [{ a, b, turn }] (skin-relax.js)
//       figure   { between, onto, spikes }   between(v, as, leaf): the figure's own point between the points v of the mesh, each counting as `as` says; onto(p): what a place beside the figure is on it; spikes: each with how far up it a
//                point is (skin-ball.js, spikesOn): there the mesh is far too coarse, and the figure's own points stand

import { FLIP_Y, apply, dist, frameToward, inv, mul, unitPt, windOf } from './hyp.js';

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

/**
 * How the figure runs on from each point of the mesh, nine numbers each: a way in the pattern, as a difference of two places, goes to a way on the figure. It is the mean of what the triangles round the point say, on both sides of a
 * seam. (Where two seams meet the pattern goes round a cone point or a corner, and the mean over the way round is nothing.)
 */
function slopesOf({ tri: T, pos }, Q, seams, sense) {
  const n = pos.length / 3, J = new Float64Array(9 * n), broad = new Float64Array(n), met = new Uint8Array(n);
  for (let t = 0; t < T.length; t += 3) {
    const a = 3 * T[t], b = 3 * T[t + 1], c = 3 * T[t + 2], ex = Q[b] - Q[a], ey = Q[b + 1] - Q[a + 1], ez = Q[b + 2] - Q[a + 2], fx = Q[c] - Q[a], fy = Q[c + 1] - Q[a + 1], fz = Q[c + 2] - Q[a + 2];
    // (m: the triangle's middle, and what lies along that is no way in the plane. E and F: how much of e and of f there is in a way, as many times as the triangle is large)
    const [mx, my, mz] = unitPt([Q[a] + Q[b] + Q[c], Q[a + 1] + Q[b + 1] + Q[c + 1], Q[a + 2] + Q[b + 2] + Q[c + 2]]), E = [sense * (fy * mz - fz * my), sense * (fz * mx - fx * mz), sense * (fx * my - fy * mx)], F = [sense * (my * ez - mz * ey), sense * (mz * ex - mx * ez), sense * (mx * ey - my * ex)], all = ex * E[0] + ey * E[1] + ez * E[2];
    if (!(all > 0)) continue;
    for (let k = 0; k < 3; k++) for (let j = 0; j < 3; j++) { const x = (pos[b + k] - pos[a + k]) * E[j] + (pos[c + k] - pos[a + k]) * F[j]; J[3 * a + 3 * k + j] += x; J[3 * b + 3 * k + j] += x; J[3 * c + 3 * k + j] += x; }
    broad[a / 3] += all; broad[b / 3] += all; broad[c / 3] += all;
  }
  for (const { to } of seams) for (const v of to.keys()) met[v]++;
  for (let s = 0; s < seams.length; s += 2) for (const [v, w] of seams[s].to) if (met[v] < 2) {
    const A = J.slice(9 * v, 9 * v + 9), B = J.slice(9 * w, 9 * w + 9), over = mul(B, seams[s].M), back = mul(A, seams[s + 1].M);
    for (let j = 0; j < 9; j++) { J[9 * v + j] = A[j] + over[j]; J[9 * w + j] = B[j] + back[j]; }
    broad[v] = broad[w] = broad[v] + broad[w];
  }
  for (let v = 0; v < n; v++) for (let j = 0; j < 9; j++) J[9 * v + j] = met[v] > 1 || !broad[v] ? 0 : J[9 * v + j] / broad[v];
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
  /** The same from the triangle t on, into `found` and w. → does it hold it? */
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
    const a = T[found], b = T[found + 1], c = T[found + 2], all = sense * windOf(R, a, b, c), x0 = (sense * windOf(R, G, b, c)) / all, x1 = (sense * windOf(R, a, G, c)) / all, x2 = (sense * windOf(R, a, b, G)) / all, s = Math.max(0, x0) + Math.max(0, x1) + Math.max(0, x2);
    if (!(all > 0)) { w.fill(1 / 3); return false; }
    w[0] = Math.max(0, x0) / s; w[1] = Math.max(0, x1) / s; w[2] = Math.max(0, x2) / s;
    return Math.min(x0, x1, x2) > -0.01;
  }
  // (at an end's last stretch a few triangles have no width, and none is to be begun from; nor one that is over a seam, whose places are told in another frame)
  const to = (x, y, leaf, crown) => { const door = 2 * crown + leaf, holds = find(x, y, from[door]); if (!holds) find(x, y, large[door]); else if (!crossed.length) from[door] = found; return found; };
  return { to, w, at: () => spot(R, G), crossed, seams, sense };
}

/** As the head of this file says. (A seam is another line on the figure now than it was, and a place that a leaf has may be shown beyond it.) */
export function whereShown(mesh, Q, sewn, { between, onto, spikes }) {
  const { tri: T, twin, pos } = mesh, walk = walkOn(mesh, Q, sewn), { w } = walk, J = slopesOf(mesh, Q, walk.seams, walk.sense);
  /** Where the mesh has the place p between its points v, each counting as `as` says: straight between, and half of the way on that the figure runs from each (where a map bends alike all over a triangle that leaves nothing out). */
  const bent = (v, as, p) => {
    const m = [0, 0, 0];
    for (let j = 0; j < v.length; j++) { const i = 3 * v[j], x = p[0] - Q[i], y = p[1] - Q[i + 1], z = p[2] - Q[i + 2]; for (let k = 0; k < 3; k++) { const o = 3 * i + 3 * k; m[k] += as[j] * (pos[i + k] + (J[o] * x + J[o + 1] * y + J[o + 2] * z) / 2); } }
    return m;
  };
  return ([x, y], leaf, crown) => {
    const t = walk.to(x, y, leaf, crown), v = [T[t], T[t + 1], T[t + 2]], m = bent(v, w, walk.at());
    if (spikes.some(({ up }) => up(m) > 0)) return between(v, w, leafAt(mesh, t));
    // (on the mesh's border, the rim and the seams, it is the figure's own point between two of them, and beside it as much the more as it is nearer)
    for (let i = 0; i < 3; i++) if (twin[t + ((i + 1) % 3)] < 0 && w[i] < 1 - 1e-9) {
      const a = (i + 1) % 3, b = (i + 2) % 3, on = 1 - w[i], two = [v[a], v[b]], as = [w[a] / on, w[b] / on], x = between(two, as, leafAt(mesh, t)), had = bent(two, as, unitPt([0, 1, 2].map((k) => as[0] * Q[3 * two[0] + k] + as[1] * Q[3 * two[1] + k])));
      for (let k = 0; k < 3; k++) m[k] += on * (x[k] - had[k]);
    }
    return onto(m);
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
