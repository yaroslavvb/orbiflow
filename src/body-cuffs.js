// body-cuffs.js — the cuffs of a cut body as they stand open: as wide all along the rim as they are meant to be.
//
// How wide a cuff is is settled on the closed body (body-cut.js, cutting), where its rim is the very line of the cut. That line has bends of its own, sharpest where the page's sheet has a seam: beside the
// neck of a crown on 333∗∞ it goes aside there by a sixth of the cuff's width. The rim opens with its bends rounded (body-spread.js, wayOut) and what lies near goes along by its own share of that, so
// the other edge of the cuff kept the bends that the rim had lost, and the cuff was here three quarters and there five quarters as wide as elsewhere. So the points beside an open rim are moved along the
// body, straight to it or away from it, until each is as far from it as it was from the closed one; and beyond the cuff less and less.
//
// And before that the two rims are put on the line that they were to open along, to the last digit (evenRims).
// Pure: no DOM, no WebGL.
//
//   evenCuffs(cut, D, c, pause)     in steps (in-steps.js): D, where the points of the cut body go (body-cut.js, spreading) when the cut c alone is open, is changed in place

/** So many widths of a cuff from the rim the points beyond it are as they were. */
const FADE = 2;
/** So many points of the rim to either side of the one that a point is nearest to, closed, are looked at for the one that it is nearest to when it is open. (Where the line went aside at a seam they stand close: with 12 one of them was missed on o∗∗234, and the cuff had a notch.) */
const ABOUT = 32;
/** So far to either side, in widths of a cuff, the way that the two rims of a cut go together is evened out along them. */
const ALONG = 1.5;
/** A point is moved by all of it where another rim is farther from it than the nearest by this share of a cuff's width: half way between two rims it goes by neither. */
const APART = 0.5;
/**
 * Where the rim had a sharp bend some small triangles beside it are turned over by its rounding, and more of them by this. One that stands the other way round by no more than this share of a cuff's width is
 * too low to be seen (a picture's point or so); where it would be more its corners go half as far, HALVED times at most, and then not at all, which may ask the same of the next ones: AT_MOST rounds.
 */
const SLIP = 0.05, HALVED = 6, AT_MOST = 24;

/**
 * Which points lie so near to each side's rim on the closed body, on that side of it: for each side [the point (by its `node`), how far, the nearest of the rim's points, by how much another rim is farther].
 * A point near two rims goes by the nearer.
 */
function* besideRims({ X, n, tri, node, sides }, far, pause) {
  const start = new Int32Array(n + 1), about = new Int32Array(tri.length), d = new Float64Array(n).fill(Infinity), next = new Float64Array(n).fill(Infinity), whose = new Int32Array(n).fill(-1), spot = new Int32Array(n), met = new Int32Array(n).fill(-1);
  for (let j = 0; j < tri.length; j++) start[node[tri[j]] + 1]++;
  for (let v = 0; v < n; v++) start[v + 1] += start[v];
  const fill = start.slice();
  for (let j = 0; j < tri.length; j++) about[fill[node[tri[j]]]++] = j - (j % 3);
  for (const [k, { rim }] of sides.entries()) {
    yield* pause();
    const near = nearestOn(X, rim), todo = rim.map((i) => node[i]);
    for (const v of todo) { met[v] = k; d[v] = 0; whose[v] = k; }
    for (const v of todo) for (let q = start[v]; q < start[v + 1]; q++) for (let c = 0; c < 3; c++) {
      const w = node[tri[about[q] + c]];
      if (met[w] === k) continue;
      met[w] = k;
      const e = near(X[3 * w], X[3 * w + 1], X[3 * w + 2]);
      if (!(e.far < far)) continue;
      todo.push(w);
      if (e.far < d[w]) { next[w] = d[w]; d[w] = e.far; whose[w] = k; spot[w] = e.at; } else if (e.far < next[w]) next[w] = e.far;
    }
  }
  const out = sides.map(() => []);
  for (let v = 0; v < n; v++) if (whose[v] >= 0 && d[v] > 0) out[whose[v]].push([v, d[v], spot[v], next[v] - d[v]]);
  return out;
}
/** The place of a closed line that is nearest to x, y, z: { far, at, foot }, at: the number of the point before it. P: the places of all points, line: the numbers of the line's own; [from, about]: only so near a place of the line is looked at. */
function nearestOn(P, line) {
  const m = line.length, L = Float64Array.from(line.flatMap((i) => [P[3 * i], P[3 * i + 1], P[3 * i + 2]]));
  return (x, y, z, from = 0, about = m) => {
    let least = Infinity, at = 0, t = 0;
    for (let q = -Math.min(about, m >> 1); q < Math.min(about, m - (m >> 1)); q++) {
      const i = (from + q + m) % m, a = 3 * i, b = i === m - 1 ? 0 : a + 3, ux = L[b] - L[a], uy = L[b + 1] - L[a + 1], uz = L[b + 2] - L[a + 2], px = x - L[a], py = y - L[a + 1], pz = z - L[a + 2];
      const u = ux * ux + uy * uy + uz * uz, f = u > 0 ? Math.max(0, Math.min(1, (px * ux + py * uy + pz * uz) / u)) : 0, e = (px - f * ux) ** 2 + (py - f * uy) ** 2 + (pz - f * uz) ** 2;
      if (e < least) { least = e; at = i; t = f; }
    }
    const a = 3 * at, b = at === m - 1 ? 0 : a + 3;
    return { far: Math.sqrt(least), at, foot: [0, 1, 2].map((k) => L[a + k] + t * (L[b + k] - L[a + k])) };
  };
}

/** How high the triangle a b c stands on its longest side, where `now` has its points: less than nothing if it lies the other way round than X has it. (a, b, c: where the points begin in X) */
function heightOver(X, now, a, b, c) {
  const u0 = now(b) - now(a), u1 = now(b + 1) - now(a + 1), u2 = now(b + 2) - now(a + 2), v0 = now(c) - now(a), v1 = now(c + 1) - now(a + 1), v2 = now(c + 2) - now(a + 2);
  const p0 = X[b] - X[a], p1 = X[b + 1] - X[a + 1], p2 = X[b + 2] - X[a + 2], r0 = X[c] - X[a], r1 = X[c + 1] - X[a + 1], r2 = X[c + 2] - X[a + 2];
  const x = p1 * r2 - p2 * r1, y = p2 * r0 - p0 * r2, z = p0 * r1 - p1 * r0, side = Math.sqrt(Math.max(u0 * u0 + u1 * u1 + u2 * u2, v0 * v0 + v1 * v1 + v2 * v2, (v0 - u0) ** 2 + (v1 - u1) ** 2 + (v2 - u2) ** 2));
  return ((u1 * v2 - u2 * v1) * x + (u2 * v0 - u0 * v2) * y + (u0 * v1 - u1 * v0) * z) / (Math.sqrt(x * x + y * y + z * z) * side || 1);
}

/**
 * The two rims of a cut themselves, x its line on the closed body and R what each point of it goes for the line to have no corners (body-spread.js, wayOut). As the body opens every point of it near the line goes
 * by the mean of what the line's points about it are to go, and so do the line's own. Where the page's sheet has a seam, that sets the neck of a crown on 333∗4 aside by six thousandths of the body within a few of
 * its points; a sixth of that was left, a notch of a pixel or two in both rims (seen from the side at 1.8 times, Thu 24 Dec 2026). So each goes by all of its own R, and what else takes the two rims along
 * together, the sheet about them, by as much as the points beside it on the rim.
 */
function evenRims({ X, n, node, wide }, D, { R, sides: [one, two] }) {
  const m = one.length, E = new Float64Array(3 * m), far = [0], about = ALONG * wide, gone = [0, 0, 0], by = new Float64Array(3 * n);
  for (let q = 0; q < m; q++) {
    const a = 3 * one[q], b = 3 * two[q], c = 3 * one[(q + 1) % m];
    for (let k = 0; k < 3; k++) E[3 * q + k] = (D[a + k] + D[b + k]) / 2 - R[3 * q + k];
    far.push(far[q] + Math.hypot(X[c] - X[a], X[c + 1] - X[a + 1], X[c + 2] - X[a + 2]));
  }
  const all = far[m], long = (q) => (q + m) % m;
  for (let q = 0; q < m; q++) {
    let sum = 0;
    gone.fill(0);
    // (each point stands for the stretch about it)
    for (const way of [1, -1]) for (let o = way > 0 ? 0 : 1; o < m >> 1; o++) {
      const w = long(q + way * o), off = way * (far[w] - far[q]), d = (off + all) % all, t = d / about;
      if (!(t < 1)) break;
      const its = (1 - t * t) ** 2 * (far[w + 1] - far[w] + (w ? far[w] - far[w - 1] : far[m] - far[m - 1]));
      sum += its;
      for (let k = 0; k < 3; k++) gone[k] += its * E[3 * w + k];
    }
    if (sum > 0) for (let k = 0; k < 3; k++) by[3 * node[one[q]] + k] = by[3 * node[two[q]] + k] = gone[k] / sum - E[3 * q + k];
  }
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) D[3 * i + k] += by[3 * node[i] + k];
}

/**
 * For each side the points of its cuff's other edge, by their `node`. The mesh was cut there along a straight line through each triangle, and the way from the rim does not grow as evenly: over a large triangle that
 * edge was up to three thousandths of the body too near or too far, and had a notch there (333∗4, Thu 24 Dec 2026). In steps (in-steps.js): asked of each cuff in turn it was up to 15 ms of work at once.
 */
function* edgesOf({ tri, band, node, sides, n }, pause) {
  const on = new Int16Array(n).fill(-1), more = new Map(), out = sides.map(() => new Set());
  for (const [k, x] of sides.entries()) for (let j = 3 * x.from; j < 3 * (x.from + x.count); j++) {
    const v = node[tri[j]];
    if (on[v] < 0) on[v] = k; else if (on[v] !== k) more.set(v, (more.get(v) ?? new Set()).add(k));
  }
  for (let j = 0; j < tri.length; j++) {
    if (j % 6000 === 0) yield* pause();
    const v = node[tri[j]], k = on[v];
    if (k < 0) continue;
    const b = band[(j - (j % 3)) / 3];
    if (b !== k) out[k].add(v);
    for (const q of more.get(v) ?? []) if (b !== q) out[q].add(v);
  }
  return out;
}

export function* evenCuffs(cut, D, c, pause) {
  const { X, n, tri, node, sides, wide, courses } = cut;
  // (a cut that is not open is left as it is)
  if (!sides.some((x) => x.c === c && x.rim.some((i) => Math.abs(D[3 * i]) + Math.abs(D[3 * i + 1]) + Math.abs(D[3 * i + 2]) > 1e-9 * wide))) return;
  const beside = (cut.beside ??= yield* besideRims(cut, FADE * wide, pause)), line = courses?.find((x) => x.c === c && x.closed);
  yield* pause();
  const edges = (cut.edges ??= yield* edgesOf(cut, pause));
  if (line) evenRims(cut, D, line);
  const at = Float64Array.from(X, (x, i) => x + D[i]), go = new Float64Array(3 * n), goes = new Uint8Array(n);
  for (const [k, side] of sides.entries()) {
    const { rim, lips } = side;
    if (side.c !== c || !rim.length) continue;
    yield* pause();
    const near = nearestOn(at, rim);
    for (const [v, was, spot, more] of beside[k]) {
      // (the place it is nearest to may be another one now, a little way along. The two lips of a slit lie on one line when it is closed: of them it is the one that is near when they are open)
      const p = [at[3 * v], at[3 * v + 1], at[3 * v + 2]], { far, foot } = near(...p, spot, lips ? rim.length : ABOUT), share = Math.min(1, (FADE * wide - was) / ((FADE - 1) * wide)) * Math.min(1, more / (APART * wide));
      if (!(far > 1e-6 * wide)) continue;
      const to = edges[k].has(v) ? wide : was;
      for (let q = 0; q < 3; q++) go[3 * v + q] = (share * (to - far) * (p[q] - foot[q])) / far;
      goes[v] = 1;
    }
  }
  yield* pause();
  // (where that would turn a triangle over for all to see, its corners go less far)
  const some = [];
  for (let j = 0; j < tri.length; j += 3) if (goes[node[tri[j]]] || goes[node[tri[j + 1]]] || goes[node[tri[j + 2]]]) some.push(j);
  for (let round = 0, less = new Set([0]); round < AT_MOST && less.size; round++) {
    yield* pause();
    less = new Set();
    for (const j of some) {
      const [a, b, c] = [3 * node[tri[j]], 3 * node[tri[j + 1]], 3 * node[tri[j + 2]]];
      if (heightOver(X, (i) => at[i] + go[i], a, b, c) < -SLIP * wide) for (const v of [a / 3, b / 3, c / 3]) if (goes[v]) less.add(v);
    }
    for (const v of less) { for (let q = 0; q < 3; q++) go[3 * v + q] *= round < HALVED ? 0.5 : 0; if (round >= HALVED) goes[v] = 0; }
  }
  for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) D[3 * i + q] += go[3 * node[i] + q];
}
