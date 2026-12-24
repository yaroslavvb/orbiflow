// seam-light.js — which points of a closed sheet are lit as one where its sides meet, and which way each of them faces.
//
// His note of Wed 23 Dec 2026, 12:50, on ∗×: "the star X unfolds, the seam. There's weird triangular teeth artifacts around the seam". A band with one side comes back to its own beginning with its
// other side out. The normals of the two ends lie on one line there, one each way, and added up they came to nothing: each triangle along the seam was lit at one corner as nothing is, and
// together they made a row of teeth. So on every surface with a cross-cap; the band of ∞× alone had been mended. Now the two are lit by one normal, each on its own side.
//
// Where a cross-cap passes through itself four sides stand together, and are two places of the surface: each of the two sheets is lit by itself.
//
//   sidesOf(pos, tri)              -> { seams, signs }  of a sheet with one side, from its triangles alone
//   partedBy(groups, over, along)  -> the same, where it is known which points are one: pairs over which the sheet comes back turned over, and pairs over which it does not (open-sheet.js)
//        seams, signs   as computeSeamNormals (double-mesh.js) takes them: lists of points of the surface, three times their numbers, and for each point 1 or −1: how it is lit against the first
//   oneSided(model)                whether a surface has a cross-cap
//
// Pure: no DOM, no GL.

import { closedSeams } from './double-mesh.js';

/** Two points of a border that stand together and have no side of a triangle in common are one where their own normals are as near to one line as this. */
const LEVEL = 0.9;

export const oneSided = (m) => (m.kind === 'H' ? m.st.X > 0 : /x/.test(m.st.key || ''));

/** Each group of points that stand together, parted into those that hang together by the ties: point -> [[the other, 1 or −1], …]. */
function parted(groups, ties) {
  const seams = [], signs = [];
  for (const group of groups) {
    const left = new Set(group.map((i) => i / 3));
    for (const i of group) {
      if (!left.delete(i / 3)) continue;
      const own = [[i / 3, 1]];
      for (const [p, s] of own) for (const [q, t] of ties.get(p) || []) if (left.delete(q)) own.push([q, s * t]);
      if (own.length > 1) { seams.push(own.map(([p]) => 3 * p)); signs.push(own.map(([, s]) => s)); }
    }
  }
  return { seams, signs };
}

function createTies() {
  const ties = new Map(), put = (a, b, s) => { const l = ties.get(a); if (l) l.push([b, s]); else ties.set(a, [[b, s]]); };
  return { ties, tie(a, b, s) { if (a !== b) { put(a, b, s); put(b, a, s); } } };
}

export function partedBy(groups, over, along) {
  const { ties, tie } = createTies();
  for (const [a, b] of over) tie(a, b, -1);
  for (const [a, b] of along) tie(a, b, 1);
  return parted(groups, ties);
}

export function sidesOf(pos, tri) {
  const groups = closedSeams(pos), n = pos.length / 3, spot = new Int32Array(n).fill(-1), N = groups.length, { ties, tie } = createTies();
  groups.forEach((group, k) => { for (const i of group) spot[i / 3] = k; });
  const normal = (t) => {
    const [a, b, c] = [3 * tri[t], 3 * tri[t + 1], 3 * tri[t + 2]], [x, y, z] = [0, 1, 2].map((k) => pos[b + k] - pos[a + k]), [u, v, w] = [0, 1, 2].map((k) => pos[c + k] - pos[a + k]);
    return [y * w - z * v, z * u - x * w, x * v - y * u];
  }, unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  // the border where it stands on itself: the sides that one triangle has, by the two places that they go between
  const once = new Map(), met = new Map();
  for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = tri[t + k], b = tri[t + (k + 1) % 3];
    if (spot[a] < 0 || spot[b] < 0 || spot[a] === spot[b]) continue;
    const key = a < b ? a * n + b : b * n + a;
    once.set(key, once.has(key) ? null : { a, b, t });
  }
  for (const e of once.values()) if (e) { const p = spot[e.a], q = spot[e.b], key = p < q ? p * N + q : q * N + p, l = met.get(key), side = { ...e, up: p < q, way: unit(normal(e.t)) }; if (l) l.push(side); else met.set(key, [side]); }
  // Two that run the same way along it are one with the sheet turned over, and else as it is. Of four, those two first between which it goes on the straightest
  for (const sides of met.values()) {
    const pairs = [], done = new Set();
    sides.forEach((x, i) => sides.slice(0, i).forEach((y, j) => { const s = x.up === y.up ? -1 : 1; pairs.push({ i, j, s, level: s * dot(x.way, y.way) }); }));
    for (const { i, j, s } of pairs.sort((x, y) => y.level - x.level)) {
      if (done.has(i) || done.has(j)) continue;
      done.add(i).add(j);
      const x = sides[i], y = sides[j];
      tie(x.a, s < 0 ? y.a : y.b, s); tie(x.b, s < 0 ? y.b : y.a, s);
    }
  }
  // (a point of the border whose neighbour there is none of the other side's: with the one that is lit the most like it)
  const lone = new Set();
  for (const e of once.values()) if (e) for (const i of [e.a, e.b]) if (!ties.has(i)) lone.add(i);
  if (lone.size) {
    const own = new Float64Array(3 * n);
    for (let t = 0; t < tri.length; t += 3) { const v = normal(t); for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) own[3 * tri[t + k] + c] += v[c]; }
    const way = (i) => unit([own[3 * i], own[3 * i + 1], own[3 * i + 2]]);
    for (const i of lone) {
      let best = null;
      for (const j of groups[spot[i]]) if (j / 3 !== i) { const d = dot(way(i), way(j / 3)); if (Math.abs(d) > Math.max(LEVEL, Math.abs(best?.d ?? 0))) best = { j: j / 3, d }; }
      if (best) tie(i, best.j, Math.sign(best.d));
    }
  }
  return parted(groups, ties);
}
