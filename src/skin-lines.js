// skin-lines.js — the mesh of a painted figure, parted along the lines that its surface is cut by as it opens. Pure: no DOM, no WebGL.
//
// The map that carries the print from one Length to another (body-map.js) stretches it on the two sides of a cut by different amounts, so it bends at the cut. A triangle that lay over that line was stretched as
// one, by its corners, and the line came out of it with teeth, one to a triangle, as soon as a slider moved. So each such triangle is parted at the line. Nothing of the figure moves by it: a new point is told
// between the two that it lies between, on the figure as in the pattern.
//
//   partedOnCuts(mesh, at)   mesh: { pos, norm, tri, piece, P }, P its points' places; at: what pointsOn (body-map.js) says of them in the surface as it opens. -> the same mesh with the new points after its own, and
//                            `ends`: for each of those the two that it lies between and how far along from the one to the other, [i, j, t]. In steps

import { apply, mdot, unitPt } from './hyp.js';

/** A point is on the line when it is no farther from it than this, in the pattern: a five-hundredth of its unit is no dot on the screen, and the triangle that it would cost is a sliver. */
const NEAR = 2e-3;
/** An edge lies over so many lines at most, and a triangle is parted once for each. */
const LINES = 6;
/** So many triangles are looked at before the page may have a picture. */
const AT_ONCE = 1024;

export function* partedOnCuts({ pos, norm, tri, piece, P }, { tile, tiles, polys }) {
  const X = Array.from(pos), N = Array.from(norm), Q = Array.from(P), own = Array.from(piece), ends = [], on = Array.from(tile), out = [], walls = new Map(), made = new Map();
  const place = (i) => [Q[3 * i], Q[3 * i + 1], Q[3 * i + 2]];
  /** The lines of the cuts at the ends of the hexagon that the tile t is, each with the tile on its positive side. */
  const wallsOf = (t) => { let w = walls.get(t); if (!w) { const { y, M } = tiles.list[t], poly = polys[y]; w = poly ? poly.cuffs.map(({ k }) => apply(M, poly.lines[k])) : []; walls.set(t, w); } return w; };
  /** A line of a cut that the two points lie on either side of, or none. */
  const lineBetween = (i, j) => {
    const p = place(i), q = place(j);
    for (const [t, a, b] of [[on[i], p, q], [on[j], q, p]]) for (const n of wallsOf(t)) if (mdot(n, a) > NEAR && mdot(n, b) < -NEAR) return n;
    return null;
  };
  /** The point where the edge from i to j meets a line, s and r from it: one for all the triangles at that edge. */
  const between = (i, j, s, r) => {
    if (i > j) return between(j, i, r, s);
    const key = i * 4194304 + j, t = s / (s - r), had = made.get(key) || [], same = had.find((x) => Math.abs(x.t - t) < 1e-6);
    if (same) return same.v;
    const v = X.length / 3, mix = (A) => [0, 1, 2].map((k) => A[3 * i + k] + t * (A[3 * j + k] - A[3 * i + k])), m = mix(N), l = Math.hypot(...m) || 1, p = unitPt(mix(Q));
    X.push(...mix(X)); N.push(...m.map((x) => x / l)); Q.push(...p); own.push(own[t < 0.5 ? i : j]); on.push(tiles.find(p, on[i]));
    had.push({ t, v }); made.set(key, had); ends.push([i, j, t]);
    return v;
  };
  const part = (a, b, c, left) => {
    const n = left ? lineBetween(a, b) || lineBetween(b, c) || lineBetween(c, a) : null;
    if (!n) { out.push(a, b, c); return; }
    const v = [a, b, c], s = v.map((i) => { const d = mdot(n, place(i)); return Math.abs(d) <= NEAR ? 0 : d; }), k = [0, 1, 2].find((q) => s[q] && s[(q + 1) % 3] * s[q] <= 0 && s[(q + 2) % 3] * s[q] <= 0 && (s[(q + 1) % 3] || s[(q + 2) % 3]));
    // (k: the corner that is alone on its side. The other two are beyond, or one of them is on the line itself)
    const [p, q, r] = [v[k], v[(k + 1) % 3], v[(k + 2) % 3]], [x, y, z] = [s[k], s[(k + 1) % 3], s[(k + 2) % 3]], one = y ? between(p, q, x, y) : q, two = z ? between(p, r, x, z) : r;
    part(p, one, two, left - 1);
    if (y) part(one, q, two, left - 1);
    if (z) part(...(y ? [q, r, two] : [one, r, two]), left - 1);
  };
  for (let t = 0; t < tri.length; t += 3) { if (t && !(t % (3 * AT_ONCE))) yield; part(tri[t], tri[t + 1], tri[t + 2], LINES); }
  yield;
  return { pos: Float32Array.from(X), norm: Float32Array.from(N), tri: (X.length > 3 * 65535 ? Uint32Array : Uint16Array).from(out), piece: own, ends, P: Float64Array.from(Q) };
}
