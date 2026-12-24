// body-draw.js — two things that a shape which is cut is drawn with, whatever plane its pattern lies in (body-figure.js, body-pillow.js): it with few points, for hiding what stands behind it, and a line in dashes.
// Pure: no DOM, no WebGL.

/** The loop about two chosen ends is drawn in dashes, and so is an arc: how long one is, and the gap after it, in radii of the body. */
const DASH = 0.1, GAP = 0.055;

/** The mesh with few points, for what stands behind it (render3d-mesh.js, hiddenBehind): one for each little box of space. -> { of: the mesh's points it has, tri } */
export function coarse({ X, n, tri, piece }, box) {
  const cells = new Map(), of = [], to = new Int32Array(n), out = [];
  for (let i = 0; i < n; i++) {
    const key = (((Math.floor(X[3 * i] / box) + 512) * 1024 + Math.floor(X[3 * i + 1] / box) + 512) * 1024 + Math.floor(X[3 * i + 2] / box) + 512) * 64 + piece[i];
    if (!cells.has(key)) { cells.set(key, of.length); of.push(i); }
    to[i] = cells.get(key);
  }
  for (let j = 0; j < tri.length; j += 3) { const a = to[tri[j]], b = to[tri[j + 1]], c = to[tri[j + 2]]; if (a !== b && b !== c && c !== a) out.push(a, b, c); }
  return { of: Int32Array.from(of), tri: Uint32Array.from(out) };
}

/** A line in dashes. P: its points in turn, and the first once more at the end of a closed one; size: the body's radius. -> [[[x, y, z], …], …] */
export function dashed(P, size) {
  const n = P.length - 1, at = [0];
  for (let k = 1; k <= n; k++) at.push(at[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1], P[k][2] - P[k - 1][2]));
  const all = at[n], count = Math.max(4, Math.round(all / ((DASH + GAP) * size))), each = all / count, dash = (each * DASH) / (DASH + GAP), out = [];
  const point = (s, k) => { const u = (s - at[k]) / Math.max(1e-12, at[k + 1] - at[k]); return P[k].map((v, q) => v + u * (P[k + 1][q] - v)); };
  for (let d = 0, k = 0; d < count; d++) {
    const from = d * each, to = from + dash, line = [];
    while (k < n - 1 && at[k + 1] <= from) k++;
    line.push(point(from, k));
    // (as fine as a dash needs, and no finer: the line has a point on every edge it goes over)
    for (let e = k + 1, last = from; e < n && at[e] < to; e++) if (at[e] - last > 0.012 * size) { line.push(P[e]); last = at[e]; }
    let e = k; while (e < n - 1 && at[e + 1] <= to) e++;
    line.push(point(to, e));
    out.push(line);
  }
  return out;
}
