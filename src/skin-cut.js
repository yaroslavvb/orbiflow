// skin-cut.js — the sheet of a painted figure (skin-sheet.js), its triangles cut finer where the map onto the pattern asks for it: along
// the lines the map has a crease on, and across every edge that it draws out long. A new point lies on an edge of the sheet, flat
// between its two ends, so that the figure's shape does not change. (Where the sheet has too few points for the figure it stands for, its new ones are put on the
// figure: `onto`.) Pure: no DOM, no WebGL.
//
// (All in rows of numbers, a point's three together: a sheet has up to 50,000 points, and is made while his hand is at the keys.)
//
//   createSheet(scene, pos, onto)  -> { cut(lines), refine(place, limit), raise(limit), done() }

import { FLIP_X, apply, dist } from './hyp.js';

/** The numbers of A at the head of a row with room for `size`. */
const row = (A, size, Row = A.constructor) => { const out = new Row(size); out.set(A); return out; };

/**
 * scene: Unfold's scene of a hyperbolic surface (its mesh: U each point in the cell's frame, X in the tile's, piece the leaf it is on); pos: where the figure has each point.
 * onto(p, u, leaf): where the figure is, beside the place p, for the point u of the cell on that leaf; or none is given, and a new point stays where it is made.
 */
export function createSheet(scene, pos, onto = null) {
  const { mesh, handle } = scene.hyp;
  let n = mesh.piece.length, room = 2 * n, tri = new Uint32Array(mesh.tri);
  let U = row(mesh.U, 3 * room, Float64Array), X = row(mesh.X, 3 * room, Float64Array), at = row(pos, 3 * room, Float64Array), piece = row(mesh.piece, room, Int32Array), fade = mesh.fade ? row(mesh.fade, room, Float64Array) : null;
  // The points made in one pass, by the edge each is on: last[a], the last made on an edge from a to a point of a higher number (−1: none); far[v], that
  // point; and before[v], the one made before v from the same a.
  let last = new Int32Array(room), far = new Int32Array(room), before = new Int32Array(room);

  function makeRoom() {
    room *= 2;
    U = row(U, 3 * room); X = row(X, 3 * room); at = row(at, 3 * room); piece = row(piece, room); if (fade) fade = row(fade, room);
    last = row(last, room); far = row(far, room); before = row(before, room);
  }
  /** Where the leaf p has the cell's point u on the tile. */
  const onTile = (u, p) => { if (!handle) return apply(mesh.pieces[p].M, u); const x = apply(handle.W.A, u); return p ? apply(FLIP_X, x) : x; };
  /** The leaf that the edge from a to b lies in: a point of a fold is listed with one of the two leaves it is on. */
  function leafOf(a, b) {
    if (piece[a] === piece[b]) return piece[a];
    const x = onTile(U.subarray(3 * a, 3 * a + 3), piece[b]);
    return Math.hypot(x[0] - X[3 * a], x[1] - X[3 * a + 1]) < 1e-6 * X[3 * a + 2] ? piece[b] : piece[a];
  }
  /** Into A's point v: u of its point a and w of its point b, back on the hyperboloid. */
  function mix(A, v, a, u, b, w) {
    const x = u * A[3 * a] + w * A[3 * b], y = u * A[3 * a + 1] + w * A[3 * b + 1], z = u * A[3 * a + 2] + w * A[3 * b + 2], q = -(x * x + y * y - z * z), k = (z < 0 ? -1 : 1) / Math.sqrt(q > 1e-300 ? q : 1e-300);
    A[3 * v] = x * k; A[3 * v + 1] = y * k; A[3 * v + 2] = z * k;
  }
  /** The point v is put on the figure. */
  function put(v) { const p = onto([at[3 * v], at[3 * v + 1], at[3 * v + 2]], [U[3 * v], U[3 * v + 1], U[3 * v + 2]], piece[v]); for (let k = 0; k < 3; k++) at[3 * v + k] = p[k]; }
  /** The point t of the way from a to b (in the Klein picture, where the triangles are flat), once for every edge. */
  function between(a, b, t) {
    const low = Math.min(a, b), high = Math.max(a, b);
    for (let v = last[low]; v >= 0; v = before[v]) if (far[v] === high) return v;
    if (n === room) makeRoom();
    const v = n++, u = (1 - t) / U[3 * a + 2], w = t / U[3 * b + 2];
    piece[v] = leafOf(a, b); mix(U, v, a, u, b, w); mix(X, v, a, u, b, w);
    for (let k = 0; k < 3; k++) at[3 * v + k] = at[3 * a + k] + t * (at[3 * b + k] - at[3 * a + k]);
    if (onto) put(v);
    if (fade) fade[v] = fade[a] + t * (fade[b] - fade[a]);
    far[v] = high; before[v] = last[low]; last[low] = v;
    return v;
  }
  /** One pass over the triangles: each(a, b, c, add) adds what is to stand in its place. */
  function pass(each) {
    let out = new Uint32Array(2 * tri.length), m = 0;
    const add = (a, b, c) => { if (m === out.length) out = row(out, 2 * m); out[m] = a; out[m + 1] = b; out[m + 2] = c; m += 3; };
    last.fill(-1);
    for (let j = 0; j < tri.length; j += 3) each(tri[j], tri[j + 1], tri[j + 2], add);
    tri = out.subarray(0, m);
  }

  // (the triangle a b c, halved at m between a and b, and at l between b and c where that is a point)
  const split = (a, b, c, m, l, add) => { add(a, m, c); if (l < 0) add(m, b, c); else { add(m, b, l); add(m, l, c); } };
  /** Part every edge from a to b that isLong(a, b) at its middle, and the triangles beside it with it. */
  function halve(isLong) {
    const half = (a, b) => (isLong(a, b) ? between(a, b, 0.5) : -1);
    pass((a, b, c, add) => {
      const ab = half(a, b), bc = half(b, c), ca = half(c, a);
      if (ab < 0 && bc < 0 && ca < 0) add(a, b, c);
      else if (ab >= 0 && bc >= 0 && ca >= 0) { add(a, ab, ca); add(ab, b, bc); add(ca, bc, c); add(ab, bc, ca); }
      else if (ab >= 0 && ca < 0) split(a, b, c, ab, bc, add);
      else if (bc >= 0 && ab < 0) split(b, c, a, bc, ca, add);
      else split(c, a, b, ca, ab, add);
    });
  }

  return {
    /** Cut along lines of the cell: every triangle is then on one side of each. */
    cut(lines) {
      for (const [x, y, z] of lines) {
        const d = new Float64Array(n), poly = [0, 0, 0, 0];
        for (let i = 0; i < n; i++) { const w = U[3 * i + 2], h = (U[3 * i] * x + U[3 * i + 1] * y - w * z) / w; d[i] = Math.abs(h) < 1e-7 ? 0 : h; }
        pass((a, b, c, add) => {
          if (!(d[a] > 0 || d[b] > 0 || d[c] > 0) || !(d[a] < 0 || d[b] < 0 || d[c] < 0)) { add(a, b, c); return; }
          // the polygons on either side, fanned
          const v = [a, b, c];
          for (const s of [1, -1]) {
            let many = 0;
            for (let k = 0; k < 3; k++) {
              const p = v[k], q = v[(k + 1) % 3];
              if (d[p] * s >= 0) poly[many++] = p;
              if (d[p] * d[q] < 0) poly[many++] = between(p, q, d[p] / (d[p] - d[q]));
            }
            for (let k = 2; k < many; k++) add(poly[0], poly[k - 1], poly[k]);
          }
        });
      }
    },
    /**
     * Halve every edge that the map draws out to more than `limit`, in the plane's own unit; twice over at the most. place(u, leaf, out): the map (skin-map.js).
     * -> where it has put the sheet's points so far, three numbers to each: all of them but the last round's.
     */
    refine(place, limit) {
      const u = [0, 0, 0], p = [0, 0, 0], q = [0, 0, 0];
      // (how long an edge is, its chord says without a logarithm; where that is as good as at the limit, the length itself is asked)
      const chord = 4 * Math.sinh(limit / 2) ** 2;
      let P = new Float64Array(3 * room), had = 0;
      const isLong = (a, b) => {
        const i = 3 * a, j = 3 * b, x = P[i] - P[j], y = P[i + 1] - P[j + 1], z = P[i + 2] - P[j + 2], c = x * x + y * y - z * z;
        if (c < chord * (1 - 1e-9)) return false;
        if (c > chord * (1 + 1e-9)) return true;
        for (let k = 0; k < 3; k++) { p[k] = P[i + k]; q[k] = P[j + k]; }
        return dist(p, q) > limit;
      };
      for (let round = 0; round < 2 && n > had; round++) {
        if (P.length < 3 * n) P = row(P, 3 * room);
        for (let i = had; i < n; i++) { for (let k = 0; k < 3; k++) u[k] = U[3 * i + k]; place(u, piece[i], p); for (let k = 0; k < 3; k++) P[3 * i + k] = p[k]; }
        had = n;
        halve(isLong);
      }
      return P.subarray(0, 3 * had);
    },
    /** Put every point on the figure, and halve every edge whose middle is farther than `limit` from it: four times over at the most. */
    raise(limit) {
      for (let v = 0; v < n; v++) put(v);
      // (the middle of the edge on the cell is made in the row's first free place, and stays there for no longer than it is asked for)
      const m = [0, 0, 0], isDeep = (a, b) => { if (n === room) makeRoom(); mix(U, n, a, 0.5 / U[3 * a + 2], b, 0.5 / U[3 * b + 2]); for (let k = 0; k < 3; k++) m[k] = (at[3 * a + k] + at[3 * b + k]) / 2; const p = onto(m, [U[3 * n], U[3 * n + 1], U[3 * n + 2]], leafOf(a, b)); return Math.hypot(p[0] - m[0], p[1] - m[1], p[2] - m[2]) > limit; };
      for (let round = 0, had = -1; round < 4 && n !== had; round++) { had = n; halve(isDeep); }
    },
    /** The sheet as it is now: { U, piece, pos, tile (each point in the tile's flat picture), tri, fade }. */
    done() {
      const tile = new Float32Array(2 * n);
      for (let i = 0; i < n; i++) { const k = 1 + X[3 * i + 2]; tile[2 * i] = X[3 * i] / k; tile[2 * i + 1] = X[3 * i + 1] / k; }
      return { U: U.slice(0, 3 * n), piece: piece.slice(0, n), pos: new Float32Array(at.subarray(0, 3 * n)), tile, tri: n > 65535 ? tri.slice() : new Uint16Array(tri), fade: fade && new Float32Array(fade.subarray(0, n)) };
    },
  };
}
