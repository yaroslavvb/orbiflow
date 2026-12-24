// open-faces.js — which faces of a closed shape are its outside, where it has one side and its sheet cannot say. Pure: no DOM, no GL.
//
// Under Plain a closed shape is teal wherever one looks at it, and sand within. The sheet that it opens into has a side of each colour, and on a surface with a cross-cap the two do not agree: on its way round
// the sheet comes out with its other side, over a quarter of ×'s front, a third of xx's and most of the band ∞×. Until Thu 24 Dec 2026 all of that turned from teal to sand in the first third of a second,
// before anything had moved. Now each face begins in the colour that it has on the closed shape, and goes over to its side's while the sheet opens (gl3-printed.js).
//
//   facesOf(X, tri, rest)   in steps (in-steps.js) -> { faces, front }. faces: three numbers to a point (as the card is fed them): how much of the front of the triangles about it is outside, how much of their
//                           back, and nothing; front: is the front of the sheet outside, over the most of it. X: the points of the closed shape; tri: the sheet's triangles, which run round alike
//
// A face is outside if it is seen from anywhere without: the shape is looked at from the 26 sides, corners and edges of a die. (Of a closed ball that is one face of each triangle, and of an open band both)

/** So many places each look has along and up; a triangle whose middle lies no deeper than this under the foremost there, of the shape's size, is seen; and it is not seen where it stands on edge. */
const PLACES = 44, UNDER = 0.03, EDGEWISE = 0.25;
const LOOKS = [];
for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || y || z) LOOKS.push([x, y, z].map((v) => v / Math.hypot(x, y, z)));

export function* facesOf(X, tri, rest) {
  const m = tri.length / 3, mid = new Float32Array(3 * m), way = new Float32Array(3 * m), size = new Float32Array(m), out = new Uint8Array(2 * m), near = new Float32Array(PLACES * PLACES), at = new Int32Array(m), deep = new Float32Array(m);
  let far = 0;
  for (let t = 0; t < m; t++) {
    const a = 3 * tri[3 * t], b = 3 * tri[3 * t + 1], c = 3 * tri[3 * t + 2];
    for (let k = 0; k < 3; k++) {
      const i = (k + 1) % 3, j = (k + 2) % 3;
      mid[3 * t + k] = (X[a + k] + X[b + k] + X[c + k]) / 3;
      way[3 * t + k] = (X[b + i] - X[a + i]) * (X[c + j] - X[a + j]) - (X[b + j] - X[a + j]) * (X[c + i] - X[a + i]);
      far = Math.max(far, Math.abs(mid[3 * t + k]));
    }
    size[t] = Math.hypot(way[3 * t], way[3 * t + 1], way[3 * t + 2]);
    if (!(t & 2047)) yield* rest();
  }
  const half = PLACES / 2, scale = half / (1.75 * far);
  for (const [p, q, s] of LOOKS) {
    // (two ways across the look, square to it and to one another)
    const l = Math.hypot(p, q), r = l > 0.1 ? [q / l, -p / l, 0] : [1, 0, 0], u = [q * r[2] - s * r[1], s * r[0] - p * r[2], p * r[1] - q * r[0]];
    near.fill(-Infinity);
    for (let t = 0; t < m; t++) {
      const x = mid[3 * t], y = mid[3 * t + 1], z = mid[3 * t + 2], k = Math.floor(half + scale * (r[0] * x + r[1] * y + r[2] * z)) + PLACES * Math.floor(half + scale * (u[0] * x + u[1] * y + u[2] * z)), d = p * x + q * y + s * z;
      at[t] = k; deep[t] = d;
      if (d > near[k]) near[k] = d;
    }
    for (let t = 0; t < m; t++) if (deep[t] > near[at[t]] - UNDER * far) { const w = p * way[3 * t] + q * way[3 * t + 1] + s * way[3 * t + 2]; if (w > EDGEWISE * size[t]) out[2 * t] = 1; else if (w < -EDGEWISE * size[t]) out[2 * t + 1] = 1; }
    yield* rest();
  }
  // (from the triangles to their points, each by its size)
  const faces = new Float32Array(X.length), sum = new Float32Array(X.length / 3);
  let front = 0, all = 0;
  for (let t = 0; t < m; t++) {
    front += size[t] * out[2 * t]; all += size[t];
    for (let k = 0; k < 3; k++) { const i = tri[3 * t + k]; sum[i] += size[t]; faces[3 * i] += size[t] * out[2 * t]; faces[3 * i + 1] += size[t] * out[2 * t + 1]; }
  }
  for (let i = 0; i < sum.length; i++) if (sum[i] > 0) { faces[3 * i] /= sum[i]; faces[3 * i + 1] /= sum[i]; }
  return { faces, front: front > all / 2 };
}
