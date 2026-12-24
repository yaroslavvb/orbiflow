// unbend-arms.js — a sheet with a cross-cap opens its arms first, and then lies down.
//
// Round the end of the line along which a cross-cap passes through itself the triangles' turns do not close up: a whole turn is left over, whichever way they are told (unbend.js, countedOut). So there is
// a line over the sheet, from that end to its border, where neighbours turned by a whole turn less and more. At the two ends of the way that is the same; between them they stood apart, half-way with their
// backs to one another, and the sheet, which is one, curled up there: arms with holes and creases, on xxx from a third to two thirds of its way. It is not to be mended by a better count, for there is none.
//
// So the turns are parted in two. One is smooth over all of the sheet: a stiff plate, laid through the turns of the most triangles. What is left then of a triangle's own turn, half a turn at most, is made
// the shortest way, and first (OUT): the leaves of the cross-caps come out from one another. Then all neighbours have the same turn before them, or nearly, and the sheet lies down as one. Its triangles have
// the size of the open tile by then too, and it only bends.
//
//   armsOf({ open, tri, W, R, most }, turnVector, rest)  in steps (in-steps.js)  -> { body, first, share(s), at(s, A, O, rest) }
//        W, R     each triangle's turn, as an axis times its angle and as a matrix (unbend.js)
//        body     the smooth turn, three numbers a triangle: it is made evenly over the way
//        first    what is left of a triangle's own beside it, and share(s) how much of that is made at s
//        at       the triangles' sides at s with the smooth turn still to come: A as they are closed, O as they are open with their whole turn undone (six numbers each)
//
// Pure: no DOM, no WebGL.

/** Neighbours whose turns differ by more than this have such a line between them, radians. (On the 364 of 411 names that have a sheet to open they differ by 6.26 at least somewhere, or nowhere by more than 4.41) */
export const PARTED = 1.5 * Math.PI;

/** The arms are out when so much of the way is done. (Sooner, and they are flung; later, and the sheet lies down with the curls still in it) */
const OUT = 0.5;
const early = (s) => { const x = Math.min(1, s / OUT); return x * x * (3 - 2 * x); };

/** The plate: so many fields a side over the square that holds the sheet, with a cubic over each, and how stiff it is beside what draws it to the turns. */
const FIELDS = 5, SIDE = FIELDS + 3, STIFF = 0.03;
/** It is laid so many times, each time with less regard for the triangles that it passes by at more than `near` radians: nearly half a turn at first, a tenth of one at last. About so many triangles tell where it lies. */
const ROUNDS = 8, near = (round) => Math.max(0.6, 3 * 0.7 ** round), TOLD = 1200;

/** The four cubics that count at x (0 to FIELDS), and the first of them. */
function cubicsAt(x, out, o) {
  const i = Math.max(0, Math.min(FIELDS - 1, Math.floor(x))), t = x - i, r = 1 - t;
  out[o] = (r * r * r) / 6; out[o + 1] = (3 * t * t * t - 6 * t * t + 4) / 6; out[o + 2] = (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6; out[o + 3] = (t * t * t) / 6;
  return i;
}

/** What it costs the plate to bend: the squares of its second differences, all of them, as the matrix of a sum of squares. */
function stiffness() {
  const K = SIDE * SIDE, N = new Float64Array(K * K), at = (i, j) => SIDE * i + j, add = (list) => { for (const [i, a] of list) for (const [j, b] of list) N[K * i + j] += a * b; };
  for (let i = 0; i < SIDE; i++) {
    for (let j = 0; j < SIDE; j++) {
      if (i > 0 && i < SIDE - 1) add([[at(i - 1, j), 1], [at(i, j), -2], [at(i + 1, j), 1]]);
      if (j > 0 && j < SIDE - 1) add([[at(i, j - 1), 1], [at(i, j), -2], [at(i, j + 1), 1]]);
      if (i < SIDE - 1 && j < SIDE - 1) add([[at(i, j), Math.SQRT2], [at(i + 1, j), -Math.SQRT2], [at(i, j + 1), -Math.SQRT2], [at(i + 1, j + 1), Math.SQRT2]]);
    }
  }
  return N;
}

/** The three systems N x = Y (three numbers a row of Y), whose matrix is symmetric: x in the place of Y. N is used up. */
function solved(N, Y, K) {
  for (let k = 0; k < K; k++) {
    for (let l = 0; l <= k; l++) { let q = N[K * k + l]; for (let i = 0; i < l; i++) q -= N[K * k + i] * N[K * l + i]; N[K * k + l] = k === l ? Math.sqrt(Math.max(1e-30, q)) : q / N[K * l + l]; }
    for (let c = 0; c < 3; c++) { let q = Y[3 * k + c]; for (let i = 0; i < k; i++) q -= N[K * k + i] * Y[3 * i + c]; Y[3 * k + c] = q / N[K * k + k]; }
  }
  for (let k = K - 1; k >= 0; k--) for (let c = 0; c < 3; c++) { let q = Y[3 * k + c]; for (let i = k + 1; i < K; i++) q -= N[K * i + k] * Y[3 * i + c]; Y[3 * k + c] = q / N[K * k + k]; }
  return Y;
}

/** The turn round w by its length as a matrix, nine numbers. */
function matrixOf(x, y, z, M) {
  const th = Math.hypot(x, y, z), c = Math.cos(th), s = Math.sin(th), d = 1 - c, k = th || 1;
  x /= k; y /= k; z /= k;
  M[0] = c + d * x * x; M[1] = d * x * y - s * z; M[2] = d * x * z + s * y;
  M[3] = d * x * y + s * z; M[4] = c + d * y * y; M[5] = d * y * z - s * x;
  M[6] = d * x * z - s * y; M[7] = d * y * z + s * x; M[8] = c + d * z * z;
  return M;
}

export function* armsOf({ open, tri, W, R }, turnVector, rest) {
  const m = tri.length / 3, K = SIDE * SIDE, B = new Float64Array(8 * m), field = new Int32Array(2 * m), size = new Float64Array(m), body = new Float64Array(3 * m), left = new Float64Array(3 * m);
  let far = 0;
  for (let i = 0; i < open.length; i += 3) far = Math.max(far, Math.abs(open[i]), Math.abs(open[i + 1]));
  for (let f = 0; f < m; f++) {
    const a = 3 * tri[3 * f], b = 3 * tri[3 * f + 1], c = 3 * tri[3 * f + 2], half = FIELDS / 2, u = half + (half * (open[a] + open[b] + open[c])) / (3 * far), v = half + (half * (open[a + 1] + open[b + 1] + open[c + 1])) / (3 * far);
    field[2 * f] = cubicsAt(u, B, 8 * f); field[2 * f + 1] = cubicsAt(v, B, 8 * f + 4);
    size[f] = Math.abs((open[b] - open[a]) * (open[c + 1] - open[a + 1]) - (open[b + 1] - open[a + 1]) * (open[c] - open[a])) / 2;
    if (!(f & 511)) yield* rest();
  }
  const M = new Float64Array(9), E = new Float64Array(9), v = [0, 0, 0], none = [0, 0, 0];
  /** What is left of a triangle's turn once the smooth one is made: R = the smooth one after this. */
  const leftOver = (f) => {
    matrixOf(-body[3 * f], -body[3 * f + 1], -body[3 * f + 2], M);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) E[3 * i + j] = M[3 * i] * R[9 * f + j] + M[3 * i + 1] * R[9 * f + 3 + j] + M[3 * i + 2] * R[9 * f + 6 + j];
    turnVector(E, 0, none, v); left.set(v, 3 * f);
  };
  /** The plate's own turn at a triangle. */
  const plate = (C, f) => {
    let x = 0, y = 0, z = 0;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const w = B[8 * f + i] * B[8 * f + 4 + j], k = 3 * (SIDE * (field[2 * f] + i) + field[2 * f + 1] + j); x += w * C[k]; y += w * C[k + 1]; z += w * C[k + 2]; }
    body[3 * f] = x; body[3 * f + 1] = y; body[3 * f + 2] = z;
  };
  const every = Math.max(1, Math.floor(m / TOLD)), stiff = stiffness();
  let all = 0;
  for (let f = 0; f < m; f += every) all += size[f];
  let C = null;
  for (let round = 0; round < ROUNDS; round++) {
    const N = Float64Array.from(stiff, (x) => STIFF * all * x), Y = new Float64Array(3 * K), g = near(round), w = new Float64Array(16), k = new Int32Array(16);
    for (let f = 0; f < m; f += every) {
      // (the first time through the turns as they were counted out from the root, and then through what each triangle's turn is beside the plate that lies there: the one of all its names that is nearest)
      const r = C ? Math.hypot(left[3 * f], left[3 * f + 1], left[3 * f + 2]) / g : 0, much = size[f] / (1 + r * r) ** 2;
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { w[4 * i + j] = B[8 * f + i] * B[8 * f + 4 + j]; k[4 * i + j] = SIDE * (field[2 * f] + i) + field[2 * f + 1] + j; }
      for (let i = 0; i < 16; i++) { const a = much * w[i], o = K * k[i]; for (let j = 0; j <= i; j++) N[o + k[j]] += a * w[j]; for (let c = 0; c < 3; c++) Y[3 * k[i] + c] += a * (C ? body[3 * f + c] + left[3 * f + c] : W[3 * f + c]); }
      if (!(f & 255)) yield* rest();
    }
    C = solved(N, Y, K);
    yield* rest();
    for (let f = 0, i = 0; f < m; f += every) { plate(C, f); leftOver(f); if (!(++i & 127)) yield* rest(); }
  }
  for (let f = 0; f < m; f++) { plate(C, f); leftOver(f); if (!(f & 127)) yield* rest(); }

  let out = null, last = null;
  return {
    body, first: left, share: early,
    * at(s, A, O, rest) {
      const share = early(s);
      if (share === 1 && last) return last;
      out ??= new Float64Array(6 * m);
      for (let f = 0; f < m; f++) {
        let x = left[3 * f], y = left[3 * f + 1], z = left[3 * f + 2];
        const th = Math.hypot(x, y, z), c = Math.cos(share * th), n = Math.sin(share * th), k = th || 1;
        x /= k; y /= k; z /= k;
        for (let o = 6 * f; o < 6 * f + 6; o += 3) {
          const p = A[o] + share * (O[o] - A[o]), q = A[o + 1] + share * (O[o + 1] - A[o + 1]), r = A[o + 2] + share * (O[o + 2] - A[o + 2]), d = (1 - c) * (x * p + y * q + z * r);
          out[o] = c * p + n * (y * r - z * q) + d * x; out[o + 1] = c * q + n * (z * p - x * r) + d * y; out[o + 2] = c * r + n * (x * q - y * p) + d * z;
        }
        if (!(f & 255)) yield* rest();
      }
      if (share === 1) last = out;
      return out;
    },
  };
}
