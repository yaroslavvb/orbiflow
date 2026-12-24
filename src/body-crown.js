// body-crown.js — a mirror with corners on the closed body that is cut (body-map.js): what hangs on its neck, and where its name and the signs of its corners stand.
//
// His ask of Wed 23 Dec 2026, 22:45, for every surface: "Ideally, use the same shape, and the cut functionality works with it." Mirrors with corners were the last that had the bare figure of balls and
// tubes in place of their own shape as soon as the scissors were on.
//
// Such a mirror, ∗642 of o∗642, hangs on the rest of the surface by its neck, and is one end of it: a crown. Beyond the neck stand pairs of pants that the page never cuts, the first with the neck and the
// neck's image in the mirror for two of its ends, and each with corners (tree.js, addCollarChain). A surface that is nothing but mirrors with corners, or has one thing more (∗2223, ∗23∗, 2∗32: the
// model's `mirrorDouble`), hangs on no neck, and there each corner is an end by itself.
// Pure: no DOM, no WebGL.
//
//   collarOf(st, neck)         what hangs on the neck of a crown: { word, keys, pants }
//   withCollars(st, h0, as)    which end of h0 each end of st is, with what hangs on their crowns told apart as well
//   crownOver(st)              for each pair of pants the neck that it hangs on, or undefined
//   crownNames(cut, pointsOf)  the things of these mirrors that have a name or a sign: [{ key, c, k, order, y, i, rim }]
//   pastEdge(cut, points)      for each of these points of a mirror the way out of the body there, past its edge
//   ringNear(x)                the plain ring that a closed line goes round nearly: how the thin neck of a crown stands open

import { inCollar, keyOf } from './tree.js';
import { sidesOver } from './body-tiles.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(a[0], a[1], a[2]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/**
 * The pants beyond the neck of a crown, their ends by their keys as a walk from the neck meets them, and a word, the same for two crowns that may stand for each other. (The first has [the neck, its
 * image, …] for its ends, and each leads to the next by an arc from mirror to mirror.)
 */
export function collarOf(st, neck) {
  const keys = [], pants = [], beyond = (y, i) => {
    pants.push(y);
    return '(' + [1, 2].map((d) => {
      const e = st.pants[y][(i + d) % 3], isIt = (x) => x.c === e.c && !x.twin;
      keys.push(keyOf(e));
      if (e.twin) return '~';
      if (e.k !== undefined) return st.corners[e.k];
      const z = st.pants.findIndex((p, q) => q !== y && p.some(isIt));
      return beyond(z, st.pants[z].findIndex(isIt));
    }).join() + ')';
  };
  return { word: beyond(st.pants.findIndex((p) => p[1].twin && String(p[0].c) === String(neck)), 0), keys, pants };
}
/** The necks of the crowns that hang on a surface. */
const necksOf = (st) => (st.mirrorDouble ? [] : Object.keys(st.cuts).filter((c) => st.cuts[c].crown !== undefined));

export function withCollars(st, h0, as) {
  const out = new Map(as);
  for (const c of necksOf(st)) if (as.has('c' + c)) { const to = collarOf(h0, as.get('c' + c).slice(1)).keys; collarOf(st, c).keys.forEach((k, i) => out.set(k, to[i])); }
  return out;
}
export function crownOver(st) {
  const over = st.pants.map(() => undefined);
  for (const c of necksOf(st)) for (const y of collarOf(st, c).pants) over[y] = Number(c);
  return over;
}

/**
 * A crown has one name, which may stand anywhere along its mirror, and each of its corners the sign of its order. A corner that is an end by itself has its name there. A corner at infinity has no sign:
 * the horn that runs out there says it. pointsOf(y, i): the points of the mesh where that end of the pants y is (body-cut.js).
 */
export function crownNames({ tri, twin, n, triTile, tiles: { list }, ref: { st } }, pointsOf) {
  if (!st.pants.some(inCollar) && !st.mirrorDouble) return [];
  const of = crownOver(st), over = sidesOver(tri, n, twin), mirrors = new Map();
  over.forEach((other, j) => { const c = of[list[triTile[(j - (j % 3)) / 3]].y]; if (other < 0 && c !== undefined) { if (!mirrors.has(c)) mirrors.set(c, new Set()); mirrors.get(c).add(tri[j]); } });
  const out = [...mirrors].map(([c, points]) => ({ key: 'c' + c, c, rim: [...points] }));
  st.pants.forEach((p, y) => p.forEach(({ k }, i) => {
    if (k === undefined || (of[y] !== undefined && st.corners[k] === Infinity)) return;
    out.push({ ...(of[y] === undefined ? { key: 'k' + k, k } : { key: `c${of[y]}:${k}`, c: of[y], order: st.corners[k] }), y, i, rim: pointsOf(y, i) });
  }));
  return out;
}

export function pastEdge({ tri, X }, points) {
  const out = new Map(points.map((i) => [i, [0, 0, 0]]));
  for (let j = 0; j < tri.length; j++) {
    const o = out.get(tri[j]);
    if (!o) continue;
    // (away from the middle of the side across, of each triangle there, by how wide the triangle is at the point)
    const [a, b, c] = [j, j - (j % 3) + ((j + 1) % 3), j - (j % 3) + ((j + 2) % 3)].map((k) => 3 * tri[k]), u = [0, 1, 2].map((k) => X[b + k] - X[a + k]), v = [0, 1, 2].map((k) => X[c + k] - X[a + k]), lu = Math.hypot(...u), lv = Math.hypot(...v);
    if (!(lu > 0 && lv > 0)) continue;
    const turn = Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (lu * lv))));
    for (let k = 0; k < 3; k++) o[k] -= turn * (u[k] / lu + v[k] / lv);
  }
  for (const o of out.values()) { const l = Math.hypot(...o) || 1; for (let k = 0; k < 3; k++) o[k] /= l; }
  return out;
}

/**
 * The plain ring that a closed line goes round nearly, an ellipse in space: x, the line's points in order, three numbers each, with each of them moved to its own place on it, by the way it is seen from
 * the middle. None comes to stand behind the one before it, though the line may turn back there.
 */
export function ringNear(x) {
  const m = x.length / 3, at = (i) => { const k = 3 * ((i + m) % m); return [x[k], x[k + 1], x[k + 2]]; }, long = Array.from({ length: m }, (_, i) => len(sub(at(i + 1), at(i)))), all = long.reduce((a, b) => a + b, 0), middle = [0, 0, 0];
  let area = [0, 0, 0];
  for (let i = 0; i < m; i++) for (let k = 0; k < 3; k++) middle[k] += ((long[i] + long[(i - 1 + m) % m]) / (2 * all)) * at(i)[k];
  for (let i = 0; i < m; i++) { const c = cross(sub(at(i), middle), sub(at(i + 1), middle)); area = area.map((v, k) => v + c[k]); }
  const axis = unit(area), own = sub(at(0), middle), one = unit(sub(own, axis.map((v) => v * dot(own, axis)))), two = cross(axis, one), near = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
  // how far round each point is, from the first; a quarter as far on as along the line at least
  const turn = new Float64Array(m + 1), seen = (i) => { const p = sub(at(i), middle); return Math.atan2(dot(p, two), dot(p, one)); };
  for (let i = 0; i < m; i++) turn[i + 1] = turn[i] + Math.max(near(seen(i + 1) - seen(i)), (Math.PI * long[i]) / (2 * all));
  const over = (2 * Math.PI) / turn[m], sums = [0, 1, 2].map(() => [0, 0, 0]);
  for (let i = 0; i <= m; i++) turn[i] *= over;
  // (the mean of the line, and of its first turn round, by the angle)
  for (let i = 0; i < m; i++) { const w = (turn[i + 1] - (i ? turn[i - 1] : turn[m - 1] - 2 * Math.PI)) / (4 * Math.PI), p = at(i); for (let k = 0; k < 3; k++) { sums[0][k] += w * p[k]; sums[1][k] += 2 * w * p[k] * Math.cos(turn[i]); sums[2][k] += 2 * w * p[k] * Math.sin(turn[i]); } }
  return Float64Array.from(x, (_, q) => { const i = (q - (q % 3)) / 3, k = q % 3; return sums[0][k] + sums[1][k] * Math.cos(turn[i]) + sums[2][k] * Math.sin(turn[i]); });
}
