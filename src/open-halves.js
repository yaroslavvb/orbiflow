// open-halves.js — a closed figure cut in two where it passes through the picture's plane: the half toward the eye, and the half behind it.
//
// Most figures come as two such halves already (skin-sheet.js makes them so), and open-sheet.js lays the back down and lets the front fall open in petals. Some come as
// one sheet that runs round the figure as it likes: the Klein bottle is a ball with a cross-cap at either end, wound with one rectangle. Opened along the sides of that
// rectangle some of its parts turn by 309 degrees and neighbours of them by 401, and it crumples on the way. Its outline and the two lines that it passes through
// itself along cut it into a front and a back like any other's, and then it opens like the rest.
//
// Where the outline comes to the end of such a line, front, back, front and back meet about one point. The figure's numbers err by a ten-thousandth of its size, and by
// so little front would hang together with front there, or back with back: neither is a disc then. So the plane is bent by that little, and goes through the point.
//
//   halved(plane, figure, edges, glued, tall, rest) -> the figure again, its points and triangles divided: `piece` is 1 for a point of the front and 0 for one of the back, which
//        have no point in common, and `known` says what is glued to what. null where all of it is on one side. In steps (in-steps.js)
//   figure   as open-sheet.js has it: { X, places, standard, tri, ... }; edges: its border's; glued: Map of an edge -> the one it is glued to; tall: how deep it is
//
//   roundChart(plane, leaf, ring, corners, rest) -> a place on a round disc for each point of a half (vectors of the plane, three-planes.js), in steps: its border goes round the
//        disc's rim, and every other point is the mean of those beside it. The half's own border is as crooked as the lines it was cut along, and a straight way through the
//        pattern may leave it. On the disc none does: open-sheet.js cuts it from its middle to its corners along the straight lines there
//        leaf: { X, P, tri }; ring: its border's points in turn; corners: places in `ring`, each the beginning of a stretch
//
// Pure: no DOM, no GL.

import { factorOf } from './unbend.js';
import { ALONE, matesOf, nextOf } from './open-mates.js';

const mix = (a, b, t) => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])];
/** So near to a corner, as a share of the edge, the plane goes through the corner: it is moved there, and no sliver is left. */
const SNAP = 0.16;
/** So near the plane, as a share of the figure's depth, a saddle of its height is one that the plane was meant to go through; and so wide about it, as a share of the depth, the plane is bent. */
const LEVEL = 2e-3, BENT = 0.12;

/** The heights over the plane, after it is bent through every saddle that is as good as on it. one: a point's number -> the number of all the points that are one with it on the figure. */
function* heightsOf(X, tri, one, tall, rest) {
  const n = X.length / 3, h = new Float64Array(n), changes = new Uint8Array(n);
  for (let i = 0; i < n; i++) h[i] = X[3 * i + 2];
  // (about a saddle the points beside it lie above and below it by turns, four times or more)
  for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) {
    const v = tri[t + k], z = h[v];
    if (Math.abs(z) < LEVEL * tall && (h[tri[t + (k + 1) % 3]] > z) !== (h[tri[t + (k + 2) % 3]] > z)) changes[one[v]]++;
  }
  const saddles = [];
  for (let i = 0; i < n; i++) if (one[i] === i && changes[i] >= 4) saddles.push(i);
  yield* rest();
  const apart = (i, j) => Math.hypot(X[3 * i] - X[3 * j], X[3 * i + 1] - X[3 * j + 1]);
  for (const s of saddles) {
    const wide = saddles.reduce((w, o) => (o === s ? w : Math.min(w, apart(s, o) / 2)), BENT * tall), by = h[s];
    if (!(wide > 1e-3 * tall)) continue;
    for (let i = 0; i < n; i++) { const d = apart(i, s) / wide; if (d < 1) h[i] -= by * (1 - d * d) ** 2; }
  }
  for (let i = 0; i < n; i++) if (Math.abs(h[i]) < 1e-9 * tall && saddles.includes(one[i])) h[i] = 0;
  return h;
}

export function* halved(plane, figure, edges, glued, tall, rest) {
  const { places, standard, tri } = figure, n = places.length, X = Array.from(figure.X), P = places.slice(), S = standard === places ? null : standard.slice(), first = figure.first ? figure.first.slice() : places.map((_, i) => i);
  const one = Int32Array.from({ length: n }, (_, i) => i), find = (i) => { while (one[i] !== i) i = one[i] = one[one[i]]; return i; };
  for (const [e, o] of glued) { one[find(e.a)] = find(o.a); one[find(e.b)] = find(o.b); }
  for (let i = 0; i < n; i++) one[i] = find(i);
  const h = yield* heightsOf(X, tri, one, tall, rest);
  yield* rest();

  // Points that are nearly on the plane are moved onto it, each along the edge that crosses it nearest to it. One on the sheet's own cut goes along the cut, and the point it is glued to with it.
  const onCut = new Uint8Array(n), kin = new Map(), open = new Uint8Array(n), best = new Float64Array(n).fill(SNAP), moves = new Map();
  for (const e of edges) for (const i of [e.a, e.b]) { if (!onCut[i]) { onCut[i] = 1; const l = kin.get(one[i]); if (l) l.push(i); else kin.set(one[i], [i]); } if (!glued.has(e)) open[one[i]] = 1; }
  const share = (a, b) => (h[a] * h[b] < 0 ? h[a] / (h[a] - h[b]) : -1);
  for (let t = 0; t < tri.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = tri[t + k], b = tri[t + (k + 1) % 3], s = share(a, b);
      if (s < 0) continue;
      if (s < best[a] && !onCut[a]) { best[a] = s; moves.set(a, [a, b]); }
      if (1 - s < best[b] && !onCut[b]) { best[b] = 1 - s; moves.set(b, [b, a]); }
    }
    if (!(t % 3072)) yield* rest();
  }
  for (const e of edges) {
    const s = share(e.a, e.b), o = glued.get(e);
    if (s < 0) continue;
    for (const [i, j, x, p, q] of [[e.a, e.b, s, o?.a, o?.b], [e.b, e.a, 1 - s, o?.b, o?.a]]) {
      const c = one[i], all = kin.get(c).length;
      if (x < best[c] && (o ? all === 2 && p !== i : all === 1)) { best[c] = x; moves.set(c, o ? [i, j, p, q] : [i, j]); }
    }
  }
  // (not one that its half hangs together by: what lies about it across the plane is one stretch then, and not two)
  const about = new Map([...moves.keys()].map((c) => [c, []]));
  for (let t = 0; t < tri.length; t += 3) { for (let k = 0; k < 3; k++) about.get(one[tri[t + k]])?.push(tri[t + (k + 1) % 3], tri[t + (k + 2) % 3]); if (!(t % 1536)) yield* rest(); }
  for (const [c, [i, j, p, q]] of [...moves].sort((u, v) => best[u[0]] - best[v[0]])) {
    if (h[i] === 0 || h[j] === 0) continue;
    const ring = about.get(c), sign = Math.sign(h[i]);
    let turns = 0;
    for (let k = 0; k < ring.length; k += 2) if ((h[ring[k]] * sign < 0) !== (h[ring[k + 1]] * sign < 0)) turns++;
    if (turns > (open[c] ? 1 : 2)) continue;
    for (const [u, w] of p === undefined ? [[i, j]] : [[i, j], [p, q]]) {
      for (let k = 0; k < 3; k++) X[3 * u + k] += best[c] * (X[3 * w + k] - X[3 * u + k]);
      P[u] = plane.unit(mix(P[u], P[w], best[c])); if (S) S[u] = plane.unit(mix(S[u], S[w], best[c]));
      h[u] = 0;
    }
    if (p !== undefined) for (let k = 0; k < 3; k++) X[3 * p + k] = X[3 * i + k];
  }
  yield* rest();

  // The triangles divided along it. Where an edge of the sheet's cut is crossed, the edge it is glued to is too, at the same point.
  const made = new Map(), mate = new Map(), key = (a, b) => (a < b ? a * n + b : b * n + a);
  for (const [e, o] of glued) mate.set(key(e.a, e.b), o);
  const put = (a, b, s) => {
    const i = P.length;
    for (let k = 0; k < 3; k++) X.push(X[3 * a + k] + s * (X[3 * b + k] - X[3 * a + k]));
    P.push(plane.unit(mix(P[a], P[b], s))); S?.push(plane.unit(mix(S[a], S[b], s))); first.push(first[s < 0.5 ? a : b]);
    made.set(key(a, b), i);
    return i;
  };
  const crossing = (a, b) => made.get(key(a, b)) ?? put(a, b, share(a, b));
  for (const [e, o] of glued) if (!made.has(key(e.a, e.b))) { const s = share(e.a, e.b); if (s >= 0) { put(e.a, e.b, s); if (key(o.a, o.b) !== key(e.a, e.b)) put(o.a, o.b, s); } }
  const out = [], up = [], long = (i, j) => plane.dist(P[i], P[j]);
  // (a triangle that lies in the plane goes with the side that it was on)
  const add = (a, b, c, was) => { const v = (h[a] || 0) + (h[b] || 0) + (h[c] || 0); out.push(a, b, c); up.push((v || was) > 0 ? 1 : 0); };
  for (let t = 0; t < tri.length; t += 3) {
    if (!(t % 768)) yield* rest();
    const x = tri[t], y = tri[t + 1], z = tri[t + 2], was = figure.X[3 * x + 2] + figure.X[3 * y + 2] + figure.X[3 * z + 2];
    if ((h[x] >= 0 && h[y] >= 0 && h[z] >= 0) || (h[x] <= 0 && h[y] <= 0 && h[z] <= 0)) { add(x, y, z, was); continue; }
    const v = [x, y, z], over = [0, 1, 2].filter((k) => h[v[k]] * h[v[(k + 1) % 3]] < 0), k = over.length === 1 ? over[0] : [0, 1, 2].find((q) => !over.includes(q)), a = v[k], b = v[(k + 1) % 3], c = v[(k + 2) % 3];
    if (over.length === 1) { const i = crossing(a, b); add(a, i, c, was); add(i, b, c, was); continue; }
    const i = crossing(b, c), j = crossing(c, a);
    // (the four-sided part along its shorter way across)
    if (long(a, i) < long(b, j)) { add(a, b, i, was); add(a, i, j, was); } else { add(a, b, j, was); add(b, i, j, was); }
    add(j, i, c, was);
  }
  if (up.every((u) => u === up[0])) return null;

  // Front and back have no point in common, and neither have two parts of one of them that touch in a point alone: so a point goes once for each fan of triangles about it.
  const N = P.length, m = out.length / 3, corner = Int32Array.from({ length: 3 * m }, (_, i) => i), root = (i) => { while (corner[i] !== i) i = corner[i] = corner[corner[i]]; return i; }, mates = yield* matesOf(out, N, rest), cut = [], alone = new Map();
  for (let x = 0; x < 3 * m; x++) {
    const y = mates[x], x1 = nextOf(x);
    if (y === ALONE) alone.set(out[x] * N + out[x1], [x, x1]);
    if (y < 0 || y > x) continue;
    const y1 = nextOf(y), same = out[y] === out[x];
    if (up[Math.floor(x / 3)] !== up[Math.floor(y / 3)]) { cut.push([x, x1, same ? y : y1, same ? y1 : y]); continue; }
    corner[root(x)] = root(same ? y : y1); corner[root(x1)] = root(same ? y1 : y);
    if (!(x & 511)) yield* rest();
  }
  const number = new Int32Array(3 * m).fill(-1), at = { X: [], P: [], S: [], first: [], piece: [] }, name = (x) => {
    const r = root(x);
    if (number[r] < 0) { const i = out[r]; number[r] = at.P.length; at.X.push(X[3 * i], X[3 * i + 1], X[3 * i + 2]); at.P.push(P[i]); if (S) at.S.push(S[i]); at.first.push(first[i]); at.piece.push(up[Math.floor(r / 3)]); }
    return number[r];
  };
  const triangles = new Array(3 * m), known = new Map(), tell = (a, b, c, d) => { known.set(`${a},${b}`, [c, d]); known.set(`${b},${a}`, [d, c]); };
  for (let x = 0; x < 3 * m; x++) { triangles[x] = name(x); if (!(x & 511)) yield* rest(); }
  // what is glued to what: along the plane the front to the back, and along the sheet's own cut as it was
  for (const [x, x1, y, y1] of cut) { tell(name(x), name(x1), name(y), name(y1)); tell(name(y), name(y1), name(x), name(x1)); }
  yield* rest();
  const part = Int32Array.from({ length: m }, (_, t) => t), partOf = (t) => { while (part[t] !== t) t = part[t] = part[part[t]]; return t; }, ties = [];
  for (const [e, o] of glued) {
    const i = made.get(key(e.a, e.b)), j = i === undefined ? undefined : made.get(key(o.a, o.b));
    for (const [a, b, c, d] of i === undefined ? [[e.a, e.b, o.a, o.b]] : [[e.a, i, o.a, j], [i, e.b, j, o.b]]) {
      const mine = alone.get(a * N + b), along = alone.get(c * N + d), its = along ?? alone.get(d * N + c)?.slice().reverse();
      if (!mine || !its) continue;
      tell(name(mine[0]), name(mine[1]), name(its[0]), name(its[1]));
      const t = Math.floor(mine[0] / 3), u = Math.floor(its[0] / 3);
      if (up[t] === up[u]) ties.push([t, u, along ? -1 : 1]);
    }
  }
  // All of a half runs one way round: a part of it that comes over a glide is a mirror image of the others, and its triangles are turned.
  const byCorner = new Int32Array(3 * m).fill(-1);
  for (let x = 0; x < 3 * m; x++) { const r = root(x), t = Math.floor(x / 3); if (byCorner[r] < 0) byCorner[r] = t; else part[partOf(t)] = partOf(byCorner[r]); if (!(x & 511)) yield* rest(); }
  const beside = new Map(), way = new Map();
  for (const [t, u, s] of ties) { const a = partOf(t), b = partOf(u); if (a === b) continue; for (const [p, q] of [[a, b], [b, a]]) { const l = beside.get(p) || new Map(); beside.set(p, l); l.set(q, s); } }
  for (let t = 0; t < m; t++) {
    const p = partOf(t);
    if (!way.has(p)) { way.set(p, 1); for (const queue = [p]; queue.length;) { const a = queue.pop(); for (const [b, s] of beside.get(a) || []) if (!way.has(b)) { way.set(b, s * way.get(a)); queue.push(b); } } }
    if (way.get(p) < 0) { const x = triangles[3 * t + 1]; triangles[3 * t + 1] = triangles[3 * t + 2]; triangles[3 * t + 2] = x; }
  }
  return { ...figure, X: Float64Array.from(at.X), places: at.P, standard: S ? at.S : at.P, tri: triangles, piece: at.piece, first: at.first, known, folded: false, halves: true };
}

/** So much of the disc's rim, as a share of an even one, a stretch of the border has at least: a short one keeps a petal wide enough to be seen. */
const LEAST = 0.5;

export function* roundChart(plane, { X, P, tri }, ring, corners, rest) {
  const n = P.length, chart = new Array(n).fill(null), long = ring.map((a, i) => plane.dist(P[a], P[ring[(i + 1) % ring.length]])), K = corners.length;
  // the border, stretch by stretch, each by how long it is
  const spans = corners.map((from, k) => { const to = corners[(k + 1) % K], at = []; let sum = 0; for (let i = from; ; i = (i + 1) % ring.length) { at.push([i, sum]); sum += long[i]; if ((i + 1) % ring.length === to) break; } return { at, sum }; });
  const all = spans.reduce((s, r) => s + r.sum, 0), shares = spans.map((r) => Math.max(LEAST / K, r.sum / all)), total = shares.reduce((s, v) => s + v, 0);
  let turn = 0;
  spans.forEach(({ at, sum }, k) => { const wide = (2 * Math.PI * shares[k]) / total; for (const [i, l] of at) { const a = turn + (wide * l) / (sum || 1); chart[ring[i]] = [Math.cos(a), Math.sin(a), 1]; } turn += wide; });
  // the rest: how much a neighbour counts is as its two triangles say (the half has nearly the shape on the figure that it has in the pattern)
  const beside = Array.from({ length: n }, () => new Map()), tie = (a, b, w) => { if (chart[a]) return; beside[a].set(b, (beside[a].get(b) || 0) + w); };
  for (let t = 0; t < tri.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const o = X[tri[t + k]], a = tri[t + (k + 1) % 3], b = tri[t + (k + 2) % 3], ux = X[a][0] - o[0], uy = X[a][1] - o[1], uz = X[a][2] - o[2], vx = X[b][0] - o[0], vy = X[b][1] - o[1], vz = X[b][2] - o[2];
      const w = Math.max(0.05, Math.min(20, (ux * vx + uy * vy + uz * vz) / Math.max(1e-12, Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx))));
      tie(a, b, w); tie(b, a, w);
    }
    if (!(t % 192)) yield* rest();
  }
  const start = new Int32Array(n + 1), near = [], value = [], diag = new Float64Array(n).fill(1), b = new Float64Array(3 * n), xy = new Float64Array(2 * n);
  for (let i = 0; i < n; i++) {
    const q = plane.flat(P[i]);
    xy[2 * i] = q[0]; xy[2 * i + 1] = q[1];
    if (chart[i]) { b[3 * i] = chart[i][0]; b[3 * i + 1] = chart[i][1]; } else if (beside[i].size) {
      let sum = 0;
      for (const [j, w] of beside[i]) { sum += w; if (chart[j]) { b[3 * i] += w * chart[j][0]; b[3 * i + 1] += w * chart[j][1]; } else { near.push(j); value.push(-w); } }
      diag[i] = sum;
    }
    start[i + 1] = near.length;
    if (!(i & 127)) yield* rest();
  }
  const factor = yield* factorOf(n, start, Int32Array.from(near), Float64Array.from(value), diag, xy, rest), x = yield* factor.solve(b, new Float64Array(3 * n));
  return chart.map((c, i) => c ?? [x[3 * i], x[3 * i + 1], 1]);
}
