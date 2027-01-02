// The map that carries a pattern of the plane to a surface, by the "Neandertal method" of Montag, Reinhardt and
// Richter-Gebert (arXiv 2507.07569): every point goes to the average of where its neighbors go, and a neighbor beyond a
// side goes where the mirror in that side says. That is done again and again until nothing moves.
//
// They do so on the pixels of a triangle that has mirrors for sides. Here the points lie on the flags of a net (net.js),
// so a surface needs no mirrors. Each flag goes to the one triangle of ∗632 or of ∗442, and whoever crosses a side of a
// flag crosses the same side there. Where as many flags meet as in the plane nothing is held, and the map is conformal if
// the surface lets it. At other corners the corner is held, as the centers of the paper are.
import { apply, sum, times } from '../mini/math.js';
import { groundOf, netOf } from './net.js';

const R = Math.sqrt(3);
/** The triangles of the plane: where V, M and C are, and how many flags of each meet there. One step of the lattice is 1. */
export const PLANES = {
  6: { name: '∗632', corners: [[0, 0], [0.5, 0], [0.5, 0.5 / R]], degree: [6, 3], area: 1 / (8 * R) },
  4: { name: '∗442', corners: [[0, 0], [0.5, 0], [0.5, 0.5]], degree: [4, 4], area: 1 / 8 },
};

/** A motion of the plane as [a, b, x, c, d, y]. */
const go = ([a, b, x, c, d, y], [p, q]) => [a * p + b * q + x, c * p + d * q + y];
const after = (m, n) => [m[0] * n[0] + m[1] * n[3], m[0] * n[1] + m[1] * n[4], m[0] * n[2] + m[1] * n[5] + m[2], m[3] * n[0] + m[4] * n[3], m[3] * n[1] + m[4] * n[4], m[3] * n[2] + m[4] * n[5] + m[5]];
const still = [1, 0, 0, 0, 1, 0];
const mirrorIn = ([a, b], [c, d]) => {
  const [x, y] = [c - a, d - b], s = x * x + y * y, p = (x * x - y * y) / s, q = (2 * x * y) / s;
  return [p, q, a - p * a - q * b, q, -p, b - q * a + p * b];
};
/** The mirrors in the sides across from V, M and C. */
export const mirrorsOf = ([v, m, c]) => [mirrorIn(m, c), mirrorIn(v, c), mirrorIn(v, m)];

/** A point of a flag from its three shares. */
export const pointIn = (G, [v, m, c], [a, b, d]) => G.norm(sum(sum(times(a, v), times(b, m)), times(d, c)));
/** Where a point lies in a map of the plane that keeps angles, about a place. */
const flat = (G, back, p) => { const [x, y, z] = apply(back, p); return G.kind === 'E' ? [x, y] : [x / (1 + z), y / (1 + z)]; };

/** The points of a flag cut n times: [number of V, of M, of C] with their sum n, and the row they stand in. */
export function gridOf(n) {
  const nodes = [], at = new Map();
  for (let i = n; i >= 0; i--) for (let j = n - i; j >= 0; j--) { at.set(i * (n + 1) + j, nodes.length); nodes.push([i, j, n - i - j]); }
  const index = (i, j) => at.get(i * (n + 1) + j);
  return { nodes, index, cells: trianglesOf(n, index) };
}
function trianglesOf(n, index) {
  const out = [];
  for (let i = 0; i < n; i++) for (let j = 0; i + j < n; j++) {
    out.push([index(i + 1, j), index(i, j + 1), index(i, j)]);
    if (i + j + 2 <= n) out.push([index(i + 1, j), index(i + 1, j + 1), index(i, j + 1)]);
  }
  return out;
}

/** How a net is laid out for the averaging: who is next to whom with which weight, and by which mirrors. */
export function weave(scene, net, plane, n) {
  const { G } = scene, { nodes, index, cells } = gridOf(n), { flags } = net, size = nodes.length;
  const mirrors = mirrorsOf(plane.corners);
  const last = [1, 0, 0].map((x, i) => index(...[[n, 0], [0, n], [0, 0]][i]));
  // The stiffness of each little triangle, from its angles. A conformal map does not see how large it is.
  const near = flags.map(({ corners }) => {
    const mid = G.norm(corners.reduce(sum)), back = G.inverse(G.lift(mid));
    const at = nodes.map((t) => {
      const ideal = t[0] === n && G.kind === 'H' && Math.abs(G.form(corners[0], corners[0])) < 1e-6 * Math.max(1, corners[0][2] ** 2);
      if (!ideal) return flat(G, back, pointIn(G, corners, t));
      const [x, y, z] = apply(back, corners[0]);
      return [x / z, y / z];
    });
    const links = nodes.map(() => []);
    for (const cell of cells) for (let i = 0; i < 3; i++) {
      const [o, p, q] = [cell[i], cell[(i + 1) % 3], cell[(i + 2) % 3]];
      const [u, v] = [p, q].map((k) => [at[k][0] - at[o][0], at[k][1] - at[o][1]]);
      const w = (0.5 * (u[0] * v[0] + u[1] * v[1])) / Math.max(1e-14, Math.abs(u[0] * v[1] - u[1] * v[0]));
      links[p].push([q, w]); links[q].push([p, w]);
    }
    return links.map((list) => { const by = new Map(); for (const [k, w] of list) by.set(k, (by.get(k) ?? 0) + w); return [...by]; });
  });
  // A node on a side is one of two flags, and at a corner of all that meet there. The first that comes has its number.
  const owner = new Int32Array(flags.length * size).fill(-1), moves = [], held = [];
  const rows = [];
  flags.forEach((flag, f) => nodes.forEach((t, k) => {
    const id = f * size + k;
    if (owner[id] >= 0) return;
    const zero = [0, 1, 2].filter((i) => t[i] === 0), stars = [[f, still]];
    if (zero.length === 1) stars.push([flag.to[zero[0]], mirrors[zero[0]]]);
    let fixed = false;
    if (zero.length === 2) {
      const corner = last.indexOf(k), meet = corner === 1 ? 2 : flag.degree[corner / 2], usual = corner === 1 ? 2 : plane.degree[corner / 2];
      fixed = meet !== usual;
      let g = f, T = still;
      for (let i = 1; i < 2 * Math.min(meet, 999); i++) { const side = zero[i % 2]; T = after(T, mirrors[side]); g = flags[g].to[side]; if (!fixed) stars.push([g, T]); else if (owner[g * size + k] < 0) { owner[g * size + k] = rows.length; moves[g * size + k] = still; } }
    }
    for (const [g, T] of stars) if (owner[g * size + k] < 0) { owner[g * size + k] = rows.length; moves[g * size + k] = T; }
    rows.push({ stars, k, fixed });
    held.push(fixed);
  }));
  // (a flag's own value is the owner's, brought over by the mirrors between them; those undo themselves the other way round)
  const undo = ([a, b, x, c, d, y]) => [a, c, -a * x - c * y, b, d, -b * x - d * y];
  const reach = moves.map(undo);
  const start = [0], who = [], weight = [], motion = [];
  for (const { stars, k, fixed } of rows) {
    if (!fixed) for (const [g, T] of stars) for (const [q, w] of near[g][k]) { who.push(owner[g * size + q]); weight.push(w); motion.push(after(T, reach[g * size + q])); }
    start.push(who.length);
  }
  const first = new Float64Array(2 * rows.length);
  const seed = (values) => rows.forEach(({ stars: [[f]], k }, r) => { const [x, y] = values(f, nodes[k]); first[2 * r] = x; first[2 * r + 1] = y; });
  const straight = ([a, b, c]) => [0, 1].map((i) => (a * plane.corners[0][i] + b * plane.corners[1][i] + c * plane.corners[2][i]) / n);
  seed((f, t) => straight(t));
  const [v, m, c] = plane.corners, sense = Math.sign((m[0] - v[0]) * (c[1] - v[1]) - (m[1] - v[1]) * (c[0] - v[0]));
  return { sense, net, plane, n, size, nodes, cells, index, near, owner, reach, start, who, weight: Float64Array.from(weight), motion: Float64Array.from(motion.flat()), at: first, held, seed };
}

/** One round of the averaging, and how far the farthest point went. */
export function average({ start, who, weight, motion, at, held }, more = 1) {
  let most = 0;
  for (let r = 0; r + 1 < start.length; r++) {
    if (held[r]) continue;
    let all = 0, x = 0, y = 0;
    for (let i = start[r]; i < start[r + 1]; i++) {
      const w = weight[i], p = at[2 * who[i]], q = at[2 * who[i] + 1], m = 6 * i;
      all += w; x += w * (motion[m] * p + motion[m + 1] * q + motion[m + 2]); y += w * (motion[m + 3] * p + motion[m + 4] * q + motion[m + 5]);
    }
    if (!(all > 0)) continue;
    const dx = x / all - at[2 * r], dy = y / all - at[2 * r + 1];
    at[2 * r] += more * dx; at[2 * r + 1] += more * dy;
    most = Math.max(most, Math.abs(dx), Math.abs(dy));
  }
  return most;
}
/** Where the nodes of a flag go. */
export function valuesOf(w, f) {
  return w.nodes.map((_, k) => { const r = w.owner[f * w.size + k]; return go(w.reach[f * w.size + k], [w.at[2 * r], w.at[2 * r + 1]]); });
}
/** How much more the map stretches than one that keeps angles, which has 1. */
export function strain(w) {
  let energy = 0;
  w.net.flags.forEach((_, f) => {
    const u = valuesOf(w, f);
    w.near[f].forEach((list, p) => { for (const [q, c] of list) if (q > p) energy += c * ((u[p][0] - u[q][0]) ** 2 + (u[p][1] - u[q][1]) ** 2); });
  });
  return energy / (2 * w.plane.area * w.net.flags.length);
}
/** The part of the surface that the map turns over, where it folds back on itself: none in a good one. */
export function folded(w) {
  const ideal = w.net.flags.map((f) => f.degree[0] === Infinity), least = (-1e-3 * 2 * w.plane.area) / w.n ** 2;
  let over = 0, all = 0;
  const way = ([a, b, c]) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  w.net.flags.forEach((_, f) => { const u = valuesOf(w, f); for (const cell of w.cells) { if (ideal[f] && cell.includes(0)) continue; all++; if (way(cell.map((k) => u[k])) * w.sense < least) over++; } });
  return over / all;
}
/**
 * At a vertex with another count than the plane's and no turn of its own, the averaging can fold the map over itself. Then
 * go only as far from the straight triangles as it does not. Returns that part, and leaves the map there.
 */
export function stop(w) {
  const at = w.at.slice(), straight = straightOf(w), part = (t) => { for (let i = 0; i < at.length; i++) w.at[i] = straight[i] + t * (at[i] - straight[i]); return folded(w); };
  if (part(1) === 0) return 1;
  let low = 0, high = 1;
  for (let i = 0; i < 7; i++) { const t = (low + high) / 2; if (part(t) > 0) high = t; else low = t; }
  part(0.9 * low);
  return 0.9 * low;
}
/** The straight triangles themselves, as numbers of the nodes. */
export function straightOf(w) {
  const keep = w.at.slice(), { corners } = w.plane;
  w.seed((_, t) => [0, 1].map((i) => t.reduce((a, x, c) => a + (x * corners[c][i]) / w.n, 0)));
  const out = w.at.slice();
  w.at.set(keep);
  return out;
}
/** Average until nothing moves, from a coarse net to a fine one. */
export function settle(scene, net, plane, fine = 16, rounds = 400) {
  let w = null;
  for (let n = Math.min(4, fine); n <= fine; n *= 2) {
    const next = weave(scene, net, plane, n);
    if (w) {
      const old = w, known = new Map();
      next.seed((f, [i, j, k]) => {
        if (!known.has(f)) known.set(f, valuesOf(old, f));
        const u = known.get(f), at = (a, b) => u[old.index(a, b)];
        const ups = [[i, j, k]].flatMap((t) => (t.every((x) => x % 2 === 0) ? [[t, t]] : [[t.map((x, s) => x + (x % 2 ? [1, -1][t.slice(0, s).filter((y) => y % 2).length] : 0)), t.map((x, s) => x - (x % 2 ? [1, -1][t.slice(0, s).filter((y) => y % 2).length] : 0))]]));
        const [[p, q]] = ups, [a, b] = [p, q].map((t) => at(t[0] / 2, t[1] / 2));
        return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      });
    }
    w = next;
    const more = 2 / (1 + Math.sin(Math.PI / (2 * n)));
    w.rounds = 0;
    while (w.rounds++ < rounds && average(w, more) > 1e-7);
  }
  return w;
}

/** How far a net is from what one wants: what it stretches in the end, how odd its corners are, and how many pieces it has. */
export function costOf(scene, net, plane, fine = 4) {
  const w = settle(scene, net, plane, fine, 200), off = (d, usual) => Math.log(Math.min(d, 40) / usual) ** 2;
  const odd = Math.sqrt(net.flags.reduce((a, f) => a + off(f.degree[0], plane.degree[0]) + off(f.degree[1], plane.degree[1]), 0) / net.flags.length);
  stop(w);
  return 5 * Math.log(strain(w)) + 0.5 * odd + 0.015 * Math.min(net.flags.length, 16);
}
/** A point of a surface that is no feature, as a site. */
export const spotAt = (scene, p) => ({ kind: 0, order: 1, frame: scene.G.lift(scene.G.norm(p)) });
/** The choices of vertices that are worth a try, each as a list of numbers of the surface's sites and of places. */
export function choicesOf(scene) {
  const { kinds } = groundOf(scene), all = kinds.map((_, i) => i), sets = [...all.map((i) => [i]), ...(kinds.length > 1 ? [all] : [])];
  if (kinds.length === 3 || kinds.length === 4) for (const i of all) for (const j of all) if (j < i) sets.push([i, j]);
  // Where a surface has too few points of its own, other places may make a better net: the middle of the cell, its corners and sides.
  if (kinds.some((k) => k.order === 1)) {
    const { G, center, vertices, walls } = scene, places = [center, ...vertices.filter((v) => !v.ideal), ...vertices.flatMap((v, i) => { const u = vertices[(i + 1) % vertices.length]; return v.ideal || u.ideal ? [] : [G.mix(v, u, 0.5)]; })];
    const own = all.filter((i) => kinds[i].order !== 1);
    for (const p of places.slice(0, walls.length > 12 ? 1 : 13)) { sets.push([p.slice(0, 3)]); if (own.length) sets.push([...own, p.slice(0, 3)]); }
  }
  return sets;
}
export const sitesIn = (scene, choice) => choice.map((c) => (typeof c === 'number' ? groundOf(scene).kinds[c] : spotAt(scene, c)));
/** The best of them: first on a coarse net, and the first few of those on a finer one. */
export function bestNet(scene, plane, choices = choicesOf(scene)) {
  const tried = [];
  for (const choice of choices) {
    const net = netOf(scene, sitesIn(scene, choice));
    if (net) tried.push({ net, choice, cost: costOf(scene, net, plane) });
  }
  tried.sort((a, b) => a.cost - b.cost);
  const last = tried.slice(0, 3);
  if (last.length > 1) for (const one of last) one.cost = costOf(scene, one.net, plane, 8);
  return last.reduce((a, b) => (!a || b.cost < a.cost - 1e-4 ? b : a), null);
}
