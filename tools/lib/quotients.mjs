// quotients.mjs: which surfaces a regular map stands over. Its symmetries act simply on its small triangles (a corner, the middle of a side at it, the middle of a face at that), so a group of n of them
// makes of the whole map an orbifold with one n-th of the triangles, and how those are glued says which. All kinds of subgroups are run through.
//
// For the lines of COVERS in src/surface-views.js: "168 copies of 237 make up Klein's surface" is more than a sum of Euler numbers, and this is where it is proved (test/surface-covers.test.js).
// The P surface has 131 kinds, as V. Robins, S. J. Ramsden and S. T. Hyde found (2D hyperbolic groups induce three-periodic Euclidean reticulations, 2004).
//
//   quotientsOf(map)   -> [{ sig, n }]: every surface that it stands over, as one types it, and of how many copies it is made then
//   MAPS               the maps, by name: { moves, orders }: moves[t][i] the triangle across side i of triangle t; orders { '01', '12', '02' } how many moves i, j by turns lead round the corner between
//                      them, halved (Infinity: the corner is a cusp)

/** The triangles of a map from its rules (each a list of moves that leads back to where it began), by Todd and Coxeter's enumeration. */
function byRules(rules, most = 60000) {
  const T = [[-1, -1, -1]], gone = [false], one = [0], due = [];
  const find = (a) => { while (one[a] !== a) a = one[a] = one[one[a]]; return a; };
  const make = (a, i) => { const b = T.length; if (b > most) throw new Error('quotients: the map has no end'); T.push([-1, -1, -1]); one.push(b); gone.push(false); T[a][i] = b; T[b][i] = a; };
  const same = (a, b) => { a = find(a); b = find(b); if (a === b) return; if (a > b) [a, b] = [b, a]; one[b] = a; due.push(b); };
  const settle = () => {
    while (due.length) {
      const b = due.pop(); gone[b] = true;
      for (let i = 0; i < 3; i++) {
        let c = T[b][i]; if (c < 0) continue;
        T[b][i] = -1; if (T[c][i] === b) T[c][i] = -1;
        const a = find(b); c = find(c);
        if (T[a][i] >= 0) same(T[a][i], c); else if (T[c][i] >= 0) same(T[c][i], a); else { T[a][i] = c; T[c][i] = a; }
      }
    }
  };
  const follow = (a, w) => {
    for (;;) {
      let f = a, i = 0, b = a, j = w.length;
      while (i < w.length && T[f][w[i]] >= 0) f = T[f][w[i++]];
      if (i === w.length) { if (f !== a) { same(f, a); settle(); } return; }
      while (j > i && T[b][w[j - 1]] >= 0) b = T[b][w[--j]];
      if (j === i) { same(f, b); settle(); return; }
      if (j === i + 1) { T[f][w[i]] = b; T[b][w[i]] = f; return; }
      make(f, w[i]);
    }
  };
  for (let a = 0; a < T.length; a++) {
    for (const w of rules) { if (gone[a]) break; follow(a, w); }
    if (!gone[a]) for (let i = 0; i < 3; i++) if (T[a][i] < 0) make(a, i);
  }
  const live = T.map((_, a) => a).filter((a) => !gone[a]), at = new Map(live.map((a, k) => [a, k]));
  return live.map((a) => T[a].map((b) => at.get(find(b))));
}
const times = (w, n) => Array.from({ length: n }, () => w).flat(), orders = (p, q) => ({ '01': p, 12: q, '02': 2 });
/** Coxeter's {p, q | h} (a hole of h sides) and {p, q}_r (a Petrie polygon of r). */
const regular = (p, q, { hole, petrie, also = [] } = {}) => ({ orders: orders(p, q), moves: byRules([[0, 0], [1, 1], [2, 2], times([0, 1], p), times([1, 2], q), [0, 2, 0, 2], ...(hole ? [times([0, 1, 2, 1], hole)] : []), ...(petrie ? [times([0, 1, 2], petrie)] : []), ...also]) });
/** The mirrors of a sphere's triangle, with cusps at some of its corners: a sphere less so many points. cusps: which pairs of moves. */
const sphere = (p, q, ...cusps) => less(regular(p, q), ...cusps);
/** A map less some of its corners, which are cusps. */
const less = (m, ...cusps) => ({ moves: m.moves, orders: Object.fromEntries(Object.entries(m.orders).map(([k, v]) => [k, cusps.includes(k) ? Infinity : v])) });
/** Motions of space modulo a lattice: three of them, each its own inverse. */
function byMotions(gens, mod) {
  const wrap = (x) => ((x % mod) + mod) % mod, key = (g) => JSON.stringify([g.A, g.t]), then = (a, b) => ({ A: a.A.map((r) => [0, 1, 2].map((j) => r[0] * b.A[0][j] + r[1] * b.A[1][j] + r[2] * b.A[2][j])), t: a.A.map((r, i) => wrap(r[0] * b.t[0] + r[1] * b.t[1] + r[2] * b.t[2] + a.t[i])) });
  const all = [{ A: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0] }], at = new Map([[key(all[0]), 0]]), moves = [];
  for (let i = 0; i < all.length; i++) moves.push(gens.map((g) => { const m = then(all[i], g), k = key(m); if (!at.has(k)) { at.set(k, all.length); all.push(m); } return at.get(k); }));
  return moves;
}
/** The octahemioctahedron as 48 triangles: a corner of the cuboctahedron, a hexagon through it, and a triangle there that has a side in common with that. The moves change the triangle, the corner, the hexagon. */
function octahemi() {
  const V = [[0, 1], [1, 2], [0, 2]].flatMap(([i, j]) => [1, -1].flatMap((a) => [1, -1].map((b) => { const p = [0, 0, 0]; p[i] = a; p[j] = b; return p; }))), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const n = [1, -1].flatMap((x) => [1, -1].flatMap((y) => [1, -1].map((z) => [x, y, z]))), on = (d, s) => V.map((_, i) => i).filter((i) => dot(V[i], d) === s), T = n.map((d) => on(d, 2)), H = n.filter((d) => d[0] > 0).map((d) => on(d, 0)), C = [];
  V.forEach((_, v) => H.forEach((h, a) => T.forEach((t, b) => { if (h.includes(v) && t.includes(v) && h.filter((x) => t.includes(x)).length === 2) C.push([v, a, b]); })));
  return C.map((c) => [2, 0, 1].map((k) => C.findIndex((d) => d !== c && [0, 1, 2].every((i) => i === k || d[i] === c[i]))));
}
export const MAPS = {
  lawson: () => regular(4, 6, { hole: 2 }),
  klein: () => regular(3, 7, { petrie: 8 }),
  dyck: () => regular(3, 8, { petrie: 6 }),
  bring: () => regular(4, 5, { petrie: 6 }),
  great: () => regular(5, 5, { hole: 3 }),
  stott: () => regular(4, 6, { hole: 3 }),
  octahemi: () => ({ orders: orders(6, 3), moves: octahemi() }),
  // Blaine Lawson's surfaces ξ(m, k) of the 3-sphere are {2k + 2, 2m + 2 | 2}: each is laid of four-sided pieces, m + 1 and k + 1 round the points of two great circles
  lawson_22: () => regular(6, 6, { hole: 2 }), lawson_41: () => regular(4, 10, { hole: 2 }), lawson_51: () => regular(4, 12, { hole: 2 }),
  // the page z^p + w^q of a torus link: p turns of z and q of w, which commute, and the mirror that turns both about
  ...Object.fromEntries([[2, 3], [2, 4], [2, 5], [2, 6], [3, 3], [3, 6]].map(([p, q]) => [`page_${p}${q}`, () => ({ orders: { '01': p, '02': q, 12: Infinity }, moves: byRules([[0, 0], [1, 1], [2, 2], times([0, 1], p), times([0, 2], q), times([1, 2], p * q), [0, 1, 0, 2, 1, 0, 2, 0]]) })])),
  // z^5 + w^5 = 1 less its points at infinity: the same with the exchange of z and w
  fermat_5: () => less(regular(5, 10, { also: [[0, 1, 2, 1, 0, 2, 1, 0, 2, 0, 1, 2]] }), '12'),
  // the squares of Petrie's mucube, modulo the shifts that keep its two sides apart: a cell of it, and of the P, the D and the G surface
  cell: () => ({ orders: orders(4, 6), moves: byMotions([{ A: [[-1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [1, 0, 0] }, { A: [[0, 1, 0], [1, 0, 0], [0, 0, -1]], t: [0, 0, 0] }, { A: [[1, 0, 0], [0, 0, 1], [0, 1, 0]], t: [0, 0, 0] }], 2) }),
  // spheres less the points where a surface's ends are: three, four, five and six in a ring, and at the corners of a solid
  ...Object.fromEntries([3, 4, 5, 6].map((n) => [`noid_${n}`, () => sphere(2, n, '02')])),
  tetrahedron: () => sphere(3, 3, '12'), octahedron: () => sphere(3, 4, '12'), icosahedron: () => sphere(3, 5, '12'),
};

/** The surface that is left of the map when the triangles that the elements H carry to each other are one. M[a][c]: where the symmetry that carries triangle 0 to a carries c. */
function quotient({ moves, orders: m }, M, H) {
  const of = new Int32Array(moves.length).fill(-1), first = [];
  for (let c = 0; c < moves.length; c++) if (of[c] < 0) { for (const h of H) of[M[h][c]] = first.length; first.push(c); }
  const S = first.map((c) => moves[c].map((d) => of[d])), N = S.length, side = new Int8Array(N), way = [0];
  let two = true; side[0] = 1;
  while (way.length) { const x = way.pop(); for (const y of S[x]) { if (y === x) continue; if (!side[y]) { side[y] = -side[x]; way.push(y); } else if (side[y] === side[x]) two = false; } }
  // round each corner: all the way, which is a cone point, or from a mirror to a mirror
  const cones = [], on = new Map();
  for (const [i, j] of [[0, 1], [1, 2], [0, 2]]) {
    const seen = new Uint8Array(N), k = 3 - i - j;
    for (let x = 0; x < N; x++) {
      if (seen[x]) continue;
      const round = [x]; seen[x] = 1;
      for (let a = 0; a < round.length; a++) for (const s of [i, j]) { const y = S[round[a]][s]; if (!seen[y]) { seen[y] = 1; round.push(y); } }
      const ends = round.flatMap((y) => [i, j].filter((s) => S[y][s] === y).map((s) => [y, s]));
      if (!ends.length) { const v = m[`${i}${j}`] / (round.length / 2); if (v > 1) cones.push(v); } else { const v = m[`${i}${j}`] / round.length; on.set(`${ends[0]}/${k}`, [ends[1], v]); on.set(`${ends[1]}/${k}`, [ends[0], v]); }
    }
  }
  const mirrors = [], done = new Set();
  for (let x = 0; x < N; x++) for (let i = 0; i < 3; i++) {
    if (S[x][i] !== x || done.has(`${x},${i}`)) continue;
    const ring = [];
    let at = [x, i], k = i === 0 ? 1 : 0;
    do { done.add(at.join()); const [to, v] = on.get(`${at}/${k}`); if (v > 1) ring.push(v); k = 3 - to[1] - k; at = to; } while (at.join() !== `${x},${i}`);
    mirrors.push(ring);
  }
  const chi = (N * (1 / m['01'] + 1 / m['12'] + 1 / m['02'] - 1)) / 2, closed = chi + cones.reduce((s, v) => s + 1 - 1 / v, 0) + mirrors.reduce((s, r) => s + 1 + r.reduce((t, v) => t + (1 - 1 / v) / 2, 0), 0), e = Math.round(closed);
  if (Math.abs(closed - e) > 1e-9) throw new Error(`quotients: an Euler number of ${closed}`);
  const word = (v) => (v === Infinity ? 'i' : v > 9 ? `(${v})` : String(v));
  return { sig: ('o'.repeat(two ? (2 - e) / 2 : 0) + cones.map(word).join('') + mirrors.map((r) => '*' + r.map(word).join('')).join('') + 'x'.repeat(two ? 0 : 2 - e)) || '1', n: H.length };
}

export function quotientsOf(map) {
  const { moves } = map, n = moves.length, M = Array.from({ length: n }, () => new Int32Array(n)), from = new Array(n).fill(null), order = [0], seen = new Uint8Array(n);
  seen[0] = 1;
  for (const a of order) for (let i = 0; i < 3; i++) { const b = moves[a][i]; if (!seen[b]) { seen[b] = 1; from[b] = [a, i]; order.push(b); } }
  for (let a = 0; a < n; a++) { M[a][0] = a; for (const c of order) if (from[c]) M[a][c] = moves[M[a][from[c][0]]][from[c][1]]; }
  const back = M.map((row) => row.indexOf(0)), word = (list) => list.slice().sort((a, b) => a - b).join();
  const grown = (H, g) => { const has = new Uint8Array(n), all = [0], by = [...H.by, g]; has[0] = 1; for (const a of all) for (const x of by) { const y = M[a][x]; if (!has[y]) { has[y] = 1; all.push(y); } } return { all, by, has }; };
  // (two groups are of one kind where a symmetry of the map carries one to the other)
  const kindOf = (H) => { let best = null; for (let g = 0; g < n; g++) { const w = word(H.all.map((h) => M[M[g][h]][back[g]])); if (best === null || w < best) best = w; } return best; };
  const kinds = [{ all: [0], by: [], has: Uint8Array.from({ length: n }, (_, i) => +(i === 0)) }], known = new Set(['0']), met = new Set();
  for (const H of kinds) for (let g = 0; g < n; g++) {
    if (H.has[g]) continue;
    const K = grown(H, g), own = word(K.all);
    if (met.has(own)) continue;
    met.add(own);
    const k = kindOf(K);
    if (!known.has(k)) { known.add(k); kinds.push(K); }
  }
  return kinds.map((H) => quotient(map, M, H.all));
}
