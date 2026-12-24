// skin-cut.js — the sheet of a painted figure (skin-sheet.js), its triangles cut finer where the map onto the pattern asks for it: along
// the lines the map has a crease on, and across every edge that it draws out long. A new point lies on an edge of the sheet, flat
// between its two ends, so that the figure's shape does not change. (Where the sheet has too few points for the figure it stands for, its new ones are put on the
// figure: `onto`.) Pure: no DOM, no WebGL.
//
//   createSheet(scene, pos, onto)  -> { cut(lines), refine(far, limit), raise(limit), done() }

import { FLIP_X, apply, mdot, unitPt } from './hyp.js';

/**
 * scene: Unfold's scene of a hyperbolic surface (its mesh: U each point in the cell's frame, X in the tile's, piece the leaf it is on); pos: where the figure has each point.
 * onto(p): where the figure is, beside the place p; or none is given, and a new point stays where it is made.
 */
export function createSheet(scene, pos, onto = null) {
  const { mesh, handle } = scene.hyp, pointsOf = (A) => Array.from({ length: mesh.piece.length }, (_, i) => [A[3 * i], A[3 * i + 1], A[3 * i + 2]]);
  const U = pointsOf(mesh.U), X = pointsOf(mesh.X), piece = Array.from(mesh.piece), at = Array.from(pos), fade = mesh.fade ? Array.from(mesh.fade) : null;
  let tri = Array.from(mesh.tri), made = new Map();

  /** Where the leaf p has the cell's point u on the tile. */
  const onTile = (u, p) => { if (!handle) return apply(mesh.pieces[p].M, u); const x = apply(handle.W.A, u); return p ? apply(FLIP_X, x) : x; };
  /** The leaf that the edge from a to b lies in: a point of a fold is listed with one of the two leaves it is on. */
  function leafOf(a, b) {
    if (piece[a] === piece[b]) return piece[a];
    const x = onTile(U[a], piece[b]);
    return Math.hypot(x[0] - X[a][0], x[1] - X[a][1]) < 1e-6 * X[a][2] ? piece[b] : piece[a];
  }
  /** The point t of the way from a to b (in the Klein picture, where the triangles are flat), once for every edge. */
  function between(a, b, t) {
    const key = a < b ? a * 1e6 + b : b * 1e6 + a, had = made.get(key);
    if (had !== undefined) return had;
    const u = (1 - t) / U[a][2], w = t / U[b][2], mix = (p, q) => unitPt([u * p[0] + w * q[0], u * p[1] + w * q[1], u * p[2] + w * q[2]]), v = U.length;
    piece.push(leafOf(a, b)); U.push(mix(U[a], U[b])); X.push(mix(X[a], X[b]));
    const p = [0, 1, 2].map((k) => at[3 * a + k] + t * (at[3 * b + k] - at[3 * a + k]));
    at.push(...(onto ? onto(p) : p));
    if (fade) fade.push(fade[a] + t * (fade[b] - fade[a]));
    made.set(key, v);
    return v;
  }

  /** Part every edge from a to b that isLong(a, b) at its middle, and the triangles beside it with it. */
  function halve(isLong) {
    made = new Map();
    const long = new Map(), out = [], half = (a, b) => {
      const key = a < b ? a * 1e6 + b : b * 1e6 + a;
      if (!long.has(key)) long.set(key, isLong(a, b));
      return long.get(key) ? between(a, b, 0.5) : -1;
    };
    for (let j = 0; j < tri.length; j += 3) {
      const v = [tri[j], tri[j + 1], tri[j + 2]], m = [half(v[0], v[1]), half(v[1], v[2]), half(v[2], v[0])], n = m.filter((x) => x >= 0).length;
      if (!n) out.push(...v);
      else if (n === 3) out.push(v[0], m[0], m[2], m[0], v[1], m[1], m[2], m[1], v[2], m[0], m[1], m[2]);
      else {
        // (turned so that the first edge is halved, and the last is not)
        const k = [0, 1, 2].find((x) => m[x] >= 0 && m[(x + 2) % 3] < 0), a = v[k], b = v[(k + 1) % 3], c = v[(k + 2) % 3], p = m[k], q = m[(k + 1) % 3];
        if (q < 0) out.push(a, p, c, p, b, c); else out.push(a, p, c, p, b, q, p, q, c);
      }
    }
    tri = out;
  }

  return {
    /** Cut along lines of the cell: every triangle is then on one side of each. */
    cut(lines) {
      for (const n of lines) {
        made = new Map();
        const d = U.map((p) => { const x = mdot(p, n) / p[2]; return Math.abs(x) < 1e-7 ? 0 : x; }), out = [];
        for (let j = 0; j < tri.length; j += 3) {
          const v = [tri[j], tri[j + 1], tri[j + 2]];
          if (!v.some((i) => d[i] > 0) || !v.some((i) => d[i] < 0)) { out.push(...v); continue; }
          // the polygons on either side, fanned
          for (const s of [1, -1]) {
            const poly = [];
            for (let k = 0; k < 3; k++) {
              const a = v[k], b = v[(k + 1) % 3];
              if (d[a] * s >= 0) poly.push(a);
              if (d[a] * d[b] < 0) poly.push(between(a, b, d[a] / (d[a] - d[b])));
            }
            for (let k = 2; k < poly.length; k++) out.push(poly[0], poly[k - 1], poly[k]);
          }
        }
        tri = out;
      }
    },
    /** Halve every edge that the map draws out to more than `limit`: far(places of the points so far) tells how long; twice over at the most. */
    refine(placeOf, lengthOf, limit) {
      const P = U.map((u, i) => placeOf(u, piece[i]));
      for (let round = 0; round < 2; round++) {
        const had = U.length;
        halve((a, b) => lengthOf(P[a], P[b]) > limit);
        if (U.length === had) break;
        for (let i = had; i < U.length; i++) P.push(placeOf(U[i], piece[i]));
      }
    },
    /** Put every point on the figure, and halve every edge whose middle is farther than `limit` from it: four times over at the most. */
    raise(limit) {
      for (let i = 0; i < at.length; i += 3) onto(at.slice(i, i + 3)).forEach((x, k) => { at[i + k] = x; });
      for (let round = 0, had = -1; round < 4 && U.length !== had; round++) {
        had = U.length;
        halve((a, b) => { const m = [0, 1, 2].map((k) => (at[3 * a + k] + at[3 * b + k]) / 2), p = onto(m.slice()); return Math.hypot(p[0] - m[0], p[1] - m[1], p[2] - m[2]) > limit; });
      }
    },
    /** The sheet as it is now: { U, piece, pos, tile (each point in the tile's flat picture), tri, fade }. */
    done() {
      const tile = new Float32Array(2 * U.length);
      X.forEach((x, i) => { tile[2 * i] = x[0] / (1 + x[2]); tile[2 * i + 1] = x[1] / (1 + x[2]); });
      return { U, piece, pos: Float32Array.from(at), tile, tri: U.length > 65535 ? Uint32Array.from(tri) : Uint16Array.from(tri), fade: fade && Float32Array.from(fade) };
    },
  };
}
