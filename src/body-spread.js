// body-spread.js — how the points of a cut body go when its pieces stand apart: the way out of a cut at each place along it, and the rest of the body after it.
//
// Opened, a cut is two rims with an even gap between them. Where the cut lies in a plane its two sides move apart along that plane's normal, each as one. But a cut of his may go over the
// body, in at one hole and out at another: no one way is square to all of it, and two pieces that move as one pass through each other there, or open on one side and close on the
// other. So each place of a cut has a way out of its own, in the body's own surface and as nearly one with its neighbours' as may be; and the rest of the body goes along as evenly as it can: of
// all the ways that every point could go with those gaps between the rims, the one that stretches the sheet the least. For a cut in a plane that is the two pieces as they are, and for a handle's own
// cut, with one piece on both sides, the whole of that piece bends a little.
//
// Pure: no DOM, no WebGL.
//
//   wayOut(x, n, { closed, size, ofCircle }, pause)  in steps (in-steps.js) -> { J, R }     for a line on the body, its points x and the normals n there, in order: J the way out to the left of it at each point,
//                                         so long that the part of it square to the line is 1; R what the point goes besides, for the line to have no corners. ofCircle: how much is rounded (OF_CIRCLE)
//   openingOf(cut, lines, pause) -> (which, wide, pause) => D     both in steps (in-steps.js): where the points of a cut body go, three numbers each, when these of its cuts stand open by so much: see below

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// ---- the way out of a line ----------------------------------------------------------------------------------------------

/** A line is told anew at so many places, as far from each other everywhere. */
const PLACES = 192;
/** So far to either side, in radii of the body, the line's direction is looked for. */
const ABOUT = 0.03;
/** The way out leans from the one that is square to the line in the sheet at most so far (the cosine), and is evened out along the line so many times. */
const LEAN = 0.8, EVENED = 500;
/** Corners of the line are rounded over so much of the body's size, and over no more than this share of the radius a circle as long as the line has. */
const ROUNDED = 0.1, OF_CIRCLE = 0.35;

/** One more round of evening out: each place a quarter of either neighbour and half its own. At the ends of a line that is not closed the row goes on turned about the end (odd) or as in a mirror. */
function evened(row, closed, odd) {
  const m = row.length / 3, out = new Float64Array(3 * m), at = (q, k) => {
    if (q >= 0 && q < m) return row[3 * q + k];
    if (closed) return row[3 * ((q + m) % m) + k];
    const e = q < 0 ? 0 : m - 1;
    return odd ? 2 * row[3 * e + k] - row[3 * (2 * e - q) + k] : row[3 * (2 * e - q) + k];
  };
  for (let q = 0; q < m; q++) for (let k = 0; k < 3; k++) out[3 * q + k] = (at(q - 1, k) + 2 * row[3 * q + k] + at(q + 1, k)) / 4;
  return out;
}

export function* wayOut(x, n, { closed = true, size = 1, ofCircle = OF_CIRCLE } = {}, pause) {
  const m = x.length / 3, far = [0], last = closed ? m : m - 1, p = (A, i) => { const k = 3 * (i % m); return [A[k], A[k + 1], A[k + 2]]; };
  for (let i = 0; i < last; i++) { const a = p(x, i), b = p(x, i + 1); far.push(far[i] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])); }
  const all = far[last], step = all / (closed ? PLACES : PLACES - 1);
  /** What the row A of the line's points has s along it. */
  const along = (A, s) => {
    s = closed ? s - all * Math.floor(s / all) : Math.max(0, Math.min(all, s));
    let lo = 0, hi = last;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (far[mid] <= s) lo = mid; else hi = mid; }
    const t = far[hi] > far[lo] ? (s - far[lo]) / (far[hi] - far[lo]) : 0, a = p(A, lo), b = p(A, hi);
    return a.map((v, k) => v + t * (b[k] - v));
  };
  /** And what a row told at the places has there. */
  const between = (row, s) => { const q = s / step, a = Math.min(Math.floor(q), closed ? PLACES - 1 : PLACES - 2), t = q - a, b = (a + 1) % PLACES; return [0, 1, 2].map((k) => (1 - t) * row[3 * a + k] + t * row[3 * b + k]); };
  const T = [], square = [], D = new Float64Array(3 * PLACES), round = Math.min(ABOUT * size, all / 12);
  for (let q = 0; q < PLACES; q++) { const s = q * step, a = along(x, s - round), b = along(x, s + round), t = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]); T.push(t); square.push(unit(cross(along(n, s), t))); }
  // it begins with one way for all of the line, the normal of the plane it lies in, near enough; and where that leans too far from the line's own it is drawn back, and evened out again
  let mid = [0, 0, 0], area = [0, 0, 0];
  for (let q = 0; q < PLACES; q++) mid = mid.map((v, k) => v + along(x, q * step)[k] / PLACES);
  for (let q = 0; q < PLACES; q++) { const a = along(x, q * step).map((v, k) => v - mid[k]), b = along(x, (q + 1) * step).map((v, k) => v - mid[k]); area = area.map((v, k) => v + cross(a, b)[k]); }
  const mean = square.reduce((s, w) => s.map((v, k) => v + w[k]), [0, 0, 0]);
  let one = unit(closed ? area : mean);
  if (dot(one, mean) < 0) one = one.map((v) => -v);
  for (let q = 0; q < PLACES; q++) D.set(one, 3 * q);
  let ways = D;
  const drawnBack = () => {
    let any = false;
    for (let q = 0; q < PLACES; q++) {
      const w = square[q], d = unit([ways[3 * q], ways[3 * q + 1], ways[3 * q + 2]]), c = dot(d, w);
      if (c >= LEAN) { ways.set(d, 3 * q); continue; }
      const side = unit(d.map((v, k) => v - c * w[k])), s = Math.sqrt(1 - LEAN * LEAN);
      ways.set(w.map((v, k) => LEAN * v + s * side[k]), 3 * q);
      any = true;
    }
    return any;
  };
  if (drawnBack()) for (let k = 0; k < EVENED; k++) { if (k % 32 === 0) yield* pause(); ways = evened(ways, closed, false); drawnBack(); }
  for (let q = 0; q < PLACES; q++) { const d = [ways[3 * q], ways[3 * q + 1], ways[3 * q + 2]], c = dot(d, T[q]), l = 1 / Math.sqrt(1 - c * c); for (let k = 0; k < 3; k++) ways[3 * q + k] *= l; }
  for (let k = 0; k < 8; k++) ways = evened(ways, closed, false);
  yield* pause();
  // the line with its corners rounded: evened out over that much of it, and what a wide bend has lost by it put back
  let plain = new Float64Array(3 * PLACES);
  for (let q = 0; q < PLACES; q++) plain.set(along(x, q * step), 3 * q);
  const wide = Math.min(ROUNDED * size, (ofCircle * all * (closed ? 1 : 2)) / (2 * Math.PI)), times = Math.max(1, Math.round(2 * (wide / step) ** 2));
  let once = plain;
  for (let k = 0; k < times; k++) once = evened(once, closed, true);
  let twice = once;
  for (let k = 0; k < times; k++) twice = evened(twice, closed, true);
  const smooth = once.map((v, k) => 2 * v - twice[k]), J = new Float64Array(3 * m), R = new Float64Array(3 * m);
  for (let i = 0; i < m; i++) { const s = far[i], a = between(ways, s), b = between(smooth, s); for (let k = 0; k < 3; k++) { J[3 * i + k] = a[k]; R[3 * i + k] = b[k] - x[3 * i + k]; } }
  return { J, R };
}

// ---- the sheet at rest --------------------------------------------------------------------------------------------------

/** So many sides of the sheet are gone through before the clock is looked at (in-steps.js). */
const EVERY = 2048;
/** At most so many rounds, or until one of them moves no point by more than this, in radii of the body. (What is left of the pulls does not tell it. Beside a line they are so strong that the spikes of a
 *  ball with four cusps stood .06 radii off their places when half a hundredth of them was left, and bent as the cut opened.) */
const ROUNDS = 60, ENOUGH = 1e-4;
/** Told by few points the sheet is stiffer than it is: what they say is taken so many times. */
const STIFF = 1.6;
/** A point pulls well on another that it pulls on by this share of its strongest pull. */
const WELL = 0.2;
/** So many answers are kept: after a cut of his the ones before it open as they did. */
const KEPT = 4;

/** Which points pull on which, and how strongly: { V, start, to, by, own }, for the point v those from start[v] on, `own` all of its pulls together. */
function gathered(V, pairs) {
  const start = new Int32Array(V + 1), own = new Float64Array(V);
  pairs((v, w) => { start[v + 1]++; start[w + 1]++; });
  for (let v = 0; v < V; v++) start[v + 1] += start[v];
  const fill = start.slice(), all = new Int32Array(start[V]), pull = new Float64Array(start[V]);
  pairs((v, w, p) => { all[fill[v]] = w; pull[fill[v]++] = p; all[fill[w]] = v; pull[fill[w]++] = p; own[v] += p; own[w] += p; });
  // (two points pull on each other over more than one triangle)
  const begin = new Int32Array(V + 1), spot = new Int32Array(V).fill(-1);
  let n = 0;
  for (let v = 0; v < V; v++) {
    begin[v] = n;
    for (let q = start[v]; q < start[v + 1]; q++) { const w = all[q]; if (spot[w] < begin[v]) { spot[w] = n; all[n] = w; pull[n++] = pull[q]; } else pull[spot[w]] += pull[q]; }
  }
  begin[V] = n;
  return { V, start: begin, to: all.slice(0, n), by: pull.slice(0, n), own };
}
/** The same sheet told by fewer points, each for one of it and those that pull on it well; into: which one each point goes by. */
function coarser({ V, start, to, by }) {
  const into = new Int32Array(V).fill(-1), seeds = [], well = new Float64Array(V);
  for (let v = 0; v < V; v++) { for (let q = start[v]; q < start[v + 1]; q++) well[v] = Math.max(well[v], by[q]); well[v] *= WELL; }
  for (let v = 0; v < V; v++) {
    // (one that nothing pulls on stays where it is, and may go by any)
    if (start[v] === start[v + 1]) into[v] = 0;
    let free = into[v] < 0;
    for (let q = start[v]; q < start[v + 1] && free; q++) free = by[q] < well[v] || into[to[q]] < 0;
    if (!free) continue;
    into[v] = seeds.length;
    for (let q = start[v]; q < start[v + 1]; q++) if (by[q] >= well[v]) into[to[q]] = seeds.length;
    seeds.push(v);
  }
  // (one that is left over goes with the one that pulls on it the most)
  const first = into.slice();
  for (let v = 0; v < V; v++) {
    if (first[v] >= 0) continue;
    let most = -Infinity;
    for (let q = start[v]; q < start[v + 1]; q++) if (first[to[q]] >= 0 && by[q] > most) { most = by[q]; into[v] = first[to[q]]; }
    if (into[v] < 0) { into[v] = seeds.length; seeds.push(v); }
  }
  return { ...gathered(seeds.length, (f) => { for (let v = 0; v < V; v++) for (let q = start[v]; q < start[v + 1]; q++) if (to[q] > v && into[to[q]] !== into[v]) f(into[v], into[to[q]], by[q]); }), into };
}
/** A sheet of few points solved once for all: { V, reach }, reach[i * V + j] how far the point i goes for a pull of 1 at the point j, with the last of them held. */
function outright({ V, start, to, by, own }) {
  const reach = new Float64Array(V * V);
  for (let v = 0; v < V - 1; v++) { reach[v * V + v] = own[v]; for (let q = start[v]; q < start[v + 1]; q++) if (to[q] < V - 1) reach[v * V + to[q]] -= by[q]; }
  for (let p = 0; p < V - 1; p++) {
    const its = reach[p * V + p];
    // (the last of a part that hangs on nothing is held too)
    if (!(its > 1e-12 * own[p])) { for (let i = 0; i < V; i++) reach[i * V + p] = reach[p * V + i] = 0; continue; }
    for (let j = 0; j < V; j++) if (j !== p) reach[p * V + j] /= its;
    for (let i = 0; i < V; i++) { const f = reach[i * V + p]; if (i === p || f === 0) continue; for (let j = 0; j < V; j++) if (j !== p) reach[i * V + j] -= f * reach[p * V + j]; reach[i * V + p] = -f / its; }
    reach[p * V + p] = 1 / its;
  }
  return { V, reach };
}

/**
 * The triangles of a sheet drawn anew between the same points, for each side to lie across from angles of no more than 180 degrees together: then every side pulls and none pushes. (The sheets have
 * triangles as flat as 179 degrees where their edges run over the even rows of points.) They lie in the sheet as it is, over its old edges: told by the lengths of their sides alone, `long`.
 * from: the points of the sheet, of the three of each triangle the one its side begins at; flips: how it came to that, six sides each time (across).
 */
function* evenly({ X, tri }, of, pause) {
  const m = tri.length, from = Int32Array.from(tri, (v) => of[v]), long = new Float64Array(m), mate = new Int32Array(m).fill(-1), sides = new Map(), next = (h) => (h % 3 === 2 ? h - 2 : h + 1), flips = [];
  for (let h = 0; h < m; h++) {
    if (h % EVERY === 0) yield* pause();
    const a = 3 * tri[h], b = 3 * tri[next(h)], v = from[h], w = from[next(h)], key = v < w ? v * 4194304 + w : w * 4194304 + v;
    long[h] = Math.hypot(X[a] - X[b], X[a + 1] - X[b + 1], X[a + 2] - X[b + 2]);
    const o = sides.get(key);
    if (o === undefined) sides.set(key, h); else if (mate[o] < 0 && o !== h) { mate[o] = h; mate[h] = o; }
  }
  // (every side a hair longer, for no triangle to be a line)
  let mean = 0, hair = 0;
  for (let h = 0; h < m; h++) mean += long[h] / m;
  for (let h = 0; h < m; h++) hair = Math.max(hair, 1e-5 * mean + long[h] - long[next(h)] - long[next(next(h))]);
  for (let h = 0; h < m; h++) long[h] += hair;
  /** Half the cotangent of the angle across from the side h. */
  const part = (h) => { const a = long[h], b = long[next(h)], c = long[next(next(h))], s = (a + b + c) / 2, area = Math.sqrt(Math.max(1e-300, s * (s - a) * (s - b) * (s - c))); return (b * b + c * c - a * a) / (8 * area); };
  const todo = Array.from({ length: m }, (_, h) => h);
  for (let k = 0; todo.length; k++) {
    if (k % EVERY === 0) yield* pause();
    const h = todo.pop(), g = mate[h];
    if (g < 0 || !(part(h) + part(g) < -1e-9)) continue;
    // a → b is to be c → d: the triangles a b c and b a d are a d c and d b c then
    const h1 = next(h), h2 = next(h1), g1 = next(g), g2 = next(g1), L = long[h], [bc, ca, ad, db] = [long[h1], long[h2], long[g1], long[g2]];
    const x = (ca * ca + L * L - bc * bc) / (2 * L), y = Math.sqrt(Math.max(0, ca * ca - x * x)), u = (ad * ad + L * L - db * db) / (2 * L), v = Math.sqrt(Math.max(0, ad * ad - u * u)), cd = Math.hypot(x - u, y + v), [a, b, c, d] = [from[h], from[h1], from[h2], from[g2]], [m1, m2, n1, n2] = [mate[h1], mate[h2], mate[g1], mate[g2]];
    const put = (k, v0, l, o) => { from[k] = v0; long[k] = l; mate[k] = o; if (o >= 0) mate[o] = k; };
    put(h, a, ad, n1); put(h1, d, cd, g2); put(h2, c, ca, m2); put(g, d, db, n2); put(g1, b, bc, m1); put(g2, c, cd, h1);
    flips.push(h, h1, h2, g, g1, g2);
    todo.push(h, h2, g, g1);
  }
  return { from, to: Int32Array.from(from, (_, h) => from[next(h)]), part: Float64Array.from(from, (_, h) => part(h)), flips };
}
/** What a way along each side adds up to (`gone`, for the sides of the sheet's own triangles from the first corner on, both ways round), for the sides of the triangles drawn anew. */
function across(gone, flips) {
  const g = Float64Array.from(gone);
  for (let k = 0; k < flips.length; k += 6) {
    const [h, h1, h2, i, i1, i2] = flips.slice(k, k + 6), bc = g[h1], ca = g[h2], ad = g[i1], db = g[i2];
    g[h] = ad; g[h1] = -ad - ca; g[h2] = ca; g[i] = db; g[i1] = bc; g[i2] = ad + ca;
  }
  return g;
}

/**
 * The closed body's sheet, that can be asked how it comes to rest: { of, V, sides, settle }. of: for each of its points the number of the one it is of the surface, V: how many there are. sides: the
 * triangles drawn evenly, each of whose sides pulls by half the cotangent of the angle across from it (part): so the sheet pulls alike everywhere.
 *   settle(b, near) -> where each of the V points goes, three numbers, when it is pulled by b, told until a round of it moves none by more than `near`: so that the sides of the triangles are stretched as
 * little as can be. Together the points stay where they are
 */
function* createRest({ X, tri, weld }, pause) {
  const number = new Int32Array(weld.length).fill(-1);
  let V = 0;
  const of = Int32Array.from(weld, (t) => { if (number[t] < 0) number[t] = V++; return number[t]; }), area = new Float64Array(V), sides = yield* evenly({ X, tri }, of, pause);
  for (let j = 0; j < tri.length; j += 3) {
    const [a, b, c] = [3 * tri[j], 3 * tri[j + 1], 3 * tri[j + 2]], s = Math.hypot(...cross([X[b] - X[a], X[b + 1] - X[a + 1], X[b + 2] - X[a + 2]], [X[c] - X[a], X[c + 1] - X[a + 1], X[c + 2] - X[a + 2]]));
    for (let k = 0; k < 3; k++) area[of[tri[j + k]]] += s;
  }
  yield* pause();
  const levels = [gathered(V, (f) => { const { from, to, part } = sides; for (let h = 0; h < from.length; h++) if (from[h] !== to[h]) f(from[h], to[h], part[h]); })];
  while (levels.at(-1).V > 60) { yield* pause(); const next = coarser(levels.at(-1)); if (next.V > 0.8 * levels.at(-1).V) break; levels.push(next); }
  const room = levels.map(({ V: n }) => ({ r: new Float64Array(3 * n), z: new Float64Array(3 * n), left: new Float64Array(3 * n) })), known = [];
  /** Each point goes where those that pull on it have it, one after another; back: from the last to the first. */
  const sweep = ({ V: n, start, to, by, own }, r, z, back) => {
    for (let k = 0; k < n; k++) {
      const v = back ? n - 1 - k : k, l = own[v] > 0 ? 1 / own[v] : 0;
      let x = r[3 * v], y = r[3 * v + 1], w = r[3 * v + 2];
      for (let q = start[v]; q < start[v + 1]; q++) { const o = 3 * to[q], p = by[q]; x += p * z[o]; y += p * z[o + 1]; w += p * z[o + 2]; }
      z[3 * v] = l * x; z[3 * v + 1] = l * y; z[3 * v + 2] = l * w;
    }
  };
  /** How the points pull when they stand at z, into `out`. */
  const pulls = ({ V: n, start, to, by, own }, z, out) => {
    for (let v = 0; v < n; v++) {
      const l = own[v];
      let x = l * z[3 * v], y = l * z[3 * v + 1], w = l * z[3 * v + 2];
      for (let q = start[v]; q < start[v + 1]; q++) { const o = 3 * to[q], p = by[q]; x -= p * z[o]; y -= p * z[o + 1]; w -= p * z[o + 2]; }
      out[3 * v] = x; out[3 * v + 1] = y; out[3 * v + 2] = w;
    }
    return out;
  };
  const { V: few, reach } = outright(levels.at(-1));
  /**
   * Near enough where the pulls r lead to: first the points of a level, then the ones that stand for many, and the points once more. The levels between take two turns at it, and the last is solved
   * outright: a handle, or the spike of a cusp, hangs on the rest by a narrow neck, and comes along with it only as far as the few points of those levels say.
   */
  function ease(l, r, z) {
    const level = levels[l], { left } = room[l];
    z.fill(0);
    if (l === levels.length - 1) { for (let i = 0; i < few; i++) for (let j = 0; j < few; j++) for (let k = 0; k < 3; k++) z[3 * i + k] += reach[i * few + j] * r[3 * j + k]; return; }
    const { into } = levels[l + 1], { r: below, z: found } = room[l + 1];
    for (let turn = l ? 0 : 1; turn < 2; turn++) {
      sweep(level, r, z, false);
      pulls(level, z, left);
      below.fill(0);
      for (let v = 0; v < level.V; v++) for (let k = 0; k < 3; k++) below[3 * into[v] + k] += r[3 * v + k] - left[3 * v + k];
      ease(l + 1, below, found);
      for (let v = 0; v < level.V; v++) for (let k = 0; k < 3; k++) z[3 * v + k] += STIFF * found[3 * into[v] + k];
      sweep(level, r, z, true);
    }
  }
  const times = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
  function* settle(b, near, pause) {
    const U = new Float64Array(3 * V), r = Float64Array.from(b), A = new Float64Array(3 * V), { z } = room[0];
    // (what is known of it already, from the answers before, the one that says the most of it first. The same question has the same answer; and one to nearly the same makes room for this one)
    for (const others = known.slice(); others.length; ) {
      const all = times(r, r), told = others.map((one) => { const had = times(one.b, one.b), share = times(r, one.b) / had; return { one, share, less: all - share * share * had }; }), { one, share, less } = told.reduce((p, q) => (q.less < p.less ? q : p));
      if (!(less < 0.25 * all)) break;
      for (let i = 0; i < r.length; i++) { r[i] -= share * one.b[i]; U[i] += share * one.U[i]; }
      if (less < 1e-10 * times(b, b)) return U;
      if (less < 1e-4 * times(b, b)) known.splice(known.indexOf(one), 1);
      others.splice(others.indexOf(one), 1);
    }
    // (and what those left undone does not add up from answer to answer)
    pulls(levels[0], U, A);
    for (let i = 0; i < r.length; i++) r[i] = b[i] - A[i];
    let way = null, last = 0, rounds = 0;
    for (let moved = Infinity; rounds < ROUNDS && moved > near; rounds++) {
      yield* pause();
      ease(0, r, z);
      const now = times(r, z), on = last ? now / last : 0;
      if (!(now > 0)) break;
      if (way) for (let i = 0; i < way.length; i++) way[i] = z[i] + on * way[i]; else way = z.slice();
      const step = now / times(way, pulls(levels[0], way, A));
      moved = 0;
      for (let i = 0; i < U.length; i++) { const by = step * way[i]; U[i] += by; r[i] -= step * A[i]; moved = Math.max(moved, by, -by); }
      last = now;
    }
    const mid = [0, 0, 0];
    let all = 0;
    for (let v = 0; v < V; v++) { all += area[v]; for (let k = 0; k < 3; k++) mid[k] += area[v] * U[3 * v + k]; }
    for (let v = 0; v < V; v++) for (let k = 0; k < 3; k++) U[3 * v + k] -= mid[k] / all;
    if (rounds) { known.unshift({ b, U }); known.length = Math.min(known.length, KEPT); }
    return U;
  }
  return { of, V, sides, settle };
}
const rests = new WeakMap();
function* restOf(sheet, pause) { if (!rests.has(sheet)) rests.set(sheet, yield* createRest(sheet, pause)); return rests.get(sheet); }

// ---- a cut body opened ---------------------------------------------------------------------------------------------------

/** How far from a line, in radii of the body, the sheet goes along with the rounding of its corners; and a line that is rounded by less than this is left as it is. */
const COLLAR = 0.22, ROUND_AT_ALL = 1e-3;

/**
 * The opening of a cut body: a function that says where its points go, three numbers each, when the cuts `which` (numbers of `lines`) stand open by `wide`.
 * lines: for each cut { x, J, R, sides }: the points of its rim in order, the way out and the rounding there (wayOut), closed or not, and the numbers of its rim's points on either side, as `node` has them.
 *
 * It is told by the closed body's own triangles, the facets of the sheet, for that is what a cut body is: every point of it lies in one of them, and its place there says how it goes with their corners. So
 * nothing that the cuts have added to the mesh, however thin, is bent or turned over. In a facet that a cut goes through, the corners beyond the cut are taken as they would stand on this side of it.
 */
export function* openingOf({ X, n, tri, node, twin, facet, corner, base: { sheet, size } }, lines, pause) {
  const { of, V, sides: { from, to, part, flips }, settle } = yield* restOf(sheet, pause), K = lines.length, lead = new Int32Array(n).fill(-1), rimCut = new Int8Array(n).fill(-1), rimSide = new Int8Array(n), touched = new Uint8Array(sheet.tri.length / 3);
  lines.forEach(({ sides }, c) => sides.forEach((its, s) => its.forEach((i) => { rimCut[i] = c; rimSide[i] = s; })));
  for (let i = 0; i < tri.length; i++) { const v = node[tri[i]], j = (i - (i % 3)) / 3; if (lead[v] < 0) lead[v] = j; if (rimCut[v] >= 0) touched[facet[j]] = 1; }
  // (where the corners of the facets are: a line that came close by one of them has drawn it onto itself)
  const place = new Float64Array(3 * V), is = Int32Array.from(corner, (v) => (v < 0 ? -1 : of[v])), F3 = Int32Array.from(sheet.tri, (v) => of[v]);
  of.forEach((v, i) => { for (let k = 0; k < 3; k++) place[3 * v + k] = sheet.X[3 * i + k]; });
  is.forEach((v, i) => { if (v >= 0) for (let k = 0; k < 3; k++) place[3 * v + k] = X[3 * i + k]; });
  /** The shares of a facet's corners in the point i. */
  const share = [0, 0, 0], sharesOf = (F, i) => {
    const p = F3[3 * F], q = F3[3 * F + 1], r = F3[3 * F + 2], v = is[i];
    if (v >= 0 && (v === p || v === q || v === r)) { share[0] = v === p ? 1 : 0; share[1] = v === q && v !== p ? 1 : 0; share[2] = 1 - share[0] - share[1]; return share; }
    const a = 3 * p, b = 3 * q, c = 3 * r, x = X[3 * i] - place[a], y = X[3 * i + 1] - place[a + 1], z = X[3 * i + 2] - place[a + 2];
    const ux = place[b] - place[a], uy = place[b + 1] - place[a + 1], uz = place[b + 2] - place[a + 2], vx = place[c] - place[a], vy = place[c + 1] - place[a + 1], vz = place[c + 2] - place[a + 2], uu = ux * ux + uy * uy + uz * uz, uv = ux * vx + uy * vy + uz * vz, vv = vx * vx + vy * vy + vz * vz, xu = x * ux + y * uy + z * uz, xv = x * vx + y * vy + z * vz, d = uu * vv - uv * uv;
    if (d > 1e-9 * uu * vv) { share[1] = Math.max(-0.1, Math.min(1.1, (vv * xu - uv * xv) / d)); share[2] = Math.max(-0.1, Math.min(1.1, (uu * xv - uv * xu) / d)); }
    // (a facet as thin as a line: by its longer side)
    else if (uu > vv) { share[1] = uu > 0 ? Math.max(0, Math.min(1, xu / uu)) : 0; share[2] = 0; } else { share[2] = vv > 0 ? Math.max(0, Math.min(1, xv / vv)) : 0; share[1] = 0; }
    share[0] = 1 - share[1] - share[2];
    return share;
  };
  /** The way out of the line c at the place of it that is nearest to x, y, z. */
  const out = [0, 0, 0], outAt = (c, x, y, z) => {
    const { x: L, J, closed } = lines[c], m = L.length / 3;
    let least = Infinity, at = 0, t = 0;
    for (let q = 0; q < (closed ? m : m - 1); q++) {
      const a = 3 * q, b = 3 * ((q + 1) % m), ux = L[b] - L[a], uy = L[b + 1] - L[a + 1], uz = L[b + 2] - L[a + 2], px = x - L[a], py = y - L[a + 1], pz = z - L[a + 2], u = ux * ux + uy * uy + uz * uz, f = u > 0 ? Math.max(0, Math.min(1, (px * ux + py * uy + pz * uz) / u)) : 0, e = (px - f * ux) ** 2 + (py - f * uy) ** 2 + (pz - f * uz) ** 2;
      if (e < least) { least = e; at = q; t = f; }
    }
    const a = 3 * at, b = 3 * ((at + 1) % m);
    for (let k = 0; k < 3; k++) out[k] = J[a + k] + t * (J[b + k] - J[a + k]);
    return out;
  };
  // facet by facet of those that a line goes through or touches: on which side of it each part of the facet lies, and its corners
  const own = new Map(), over = lines.map(() => null), steps = lines.map(() => []);
  for (let j = 0; j < facet.length; j++) if (touched[facet[j]]) { if (!own.has(facet[j])) own.set(facet[j], []); own.get(facet[j]).push(j); }
  let count = 0;
  for (const [F, js] of own) {
    if (count++ % 32 === 0) yield* pause();
    // over how many lines the way goes from the first of its triangles to each other one, counted from side 0 to side 1
    const beside = new Map(), gone = new Map([[js[0], new Int8Array(K)]]), todo = [js[0]], key = (a, b) => (a < b ? a * 4194304 + b : b * 4194304 + a);
    for (const j of js) for (let k = 0; k < 3; k++) { const e = key(twin[tri[3 * j + k]], twin[tri[3 * j + ((k + 1) % 3)]]); if (!beside.has(e)) beside.set(e, []); beside.get(e).push(j); }
    for (const j of todo) for (let k = 0; k < 3; k++) {
      const a = tri[3 * j + k], b = tri[3 * j + ((k + 1) % 3)];
      for (const o of beside.get(key(twin[a], twin[b]))) {
        if (gone.has(o)) continue;
        const its = gone.get(j).slice();
        // (over a line the points of the side are others there)
        for (const p of [a, b]) {
          const v = node[p];
          if (rimCut[v] < 0) continue;
          let w = -1;
          for (let q = 0; q < 3; q++) if (twin[tri[3 * o + q]] === twin[p]) w = node[tri[3 * o + q]];
          if (w === v || rimCut[w] !== rimCut[v]) continue;
          its[rimCut[v]] += rimSide[w] - rimSide[v];
          break;
        }
        gone.set(o, its); todo.push(o);
      }
    }
    // each corner stands for one side, the first, of a line that goes through it
    const stands = [0, 1, 2].map((k) => { let best = js[0], v = 0; for (const j of js) for (let q = 0; q < 3; q++) if (is[tri[3 * j + q]] === F3[3 * F + k]) { best = j; v = node[tri[3 * j + q]]; } const c = Array.from(gone.get(best) || new Int8Array(K), (x) => -x); if (rimCut[v] >= 0) c[rimCut[v]] += rimSide[v]; return c; });
    for (let k = 0; k < 3; k++) for (let c = 0; c < K; c++) { const many = stands[k][c] - stands[(k + 1) % 3][c]; if (many) (over[c] ??= new Int8Array(sheet.tri.length))[3 * F + k] = many; }
    for (const j of js) for (let k = 0; k < 3; k++) {
      const i = node[tri[3 * j + k]];
      if (lead[i] !== j) continue;
      const s = sharesOf(F, i), g = gone.get(j) || new Int8Array(K);
      for (let c = 0; c < K; c++) { const f = s[0] * (stands[0][c] + g[c]) + s[1] * (stands[1][c] + g[c]) + s[2] * (stands[2][c] + g[c]); if (Math.abs(f) > 1e-12) { const w = outAt(c, X[3 * i], X[3 * i + 1], X[3 * i + 2]); steps[c].push([i, f * w[0], f * w[1], f * w[2]]); } }
    }
  }
  // how the sheet is pulled by each line: along every side that goes over it
  const pull = [];
  for (const [c, many] of over.entries()) {
    const b = new Float64Array(3 * V), gone = many ? across(many, flips) : [];
    yield* pause();
    for (let h = 0; h < gone.length; h++) {
      const times = gone[h];
      if (!times || from[h] === to[h]) continue;
      const i = 3 * from[h], j = 3 * to[h], w = outAt(c, (place[i] + place[j]) / 2, (place[i + 1] + place[j + 1]) / 2, (place[i + 2] + place[j + 2]) / 2), p = times * part[h];
      for (let q = 0; q < 3; q++) { b[3 * to[h] + q] += p * w[q]; b[3 * from[h] + q] -= p * w[q]; }
    }
    pull.push(b);
  }
  /** What rounds the corners of a line, and less and less of it with the way from there: [[point, three numbers], …]. */
  const rounds = [];
  for (const { x: L, R, closed } of lines) {
    const m = L.length / 3, wide = COLLAR * size, places = [];
    let most = 0;
    for (let q = 0; q < m; q++) most = Math.max(most, Math.hypot(R[3 * q], R[3 * q + 1], R[3 * q + 2]));
    if (most < ROUND_AT_ALL * size) { rounds.push([]); continue; }
    // (each point of the line stands for the stretch about it)
    for (let q = 0; q < m; q++) { const a = 3 * (closed ? (q + m - 1) % m : Math.max(0, q - 1)), b = 3 * (closed ? (q + 1) % m : Math.min(m - 1, q + 1)); places.push([L[3 * q], L[3 * q + 1], L[3 * q + 2], Math.hypot(L[b] - L[a], L[b + 1] - L[a + 1], L[b + 2] - L[a + 2]), R[3 * q], R[3 * q + 1], R[3 * q + 2]]); }
    const cells = new Map(), cell = (v) => Math.floor(v / wide), name = (a, b, c) => (a + 512) * 1048576 + (b + 512) * 1024 + c + 512, list = [], tiny = (0.004 * size) ** 2;
    for (const p of places) for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) { const e = name(cell(p[0]) + a, cell(p[1]) + b, cell(p[2]) + c); if (!cells.has(e)) cells.set(e, []); cells.get(e).push(p); }
    for (let i = 0; i < n; i++) {
      if (i % 512 === 0) yield* pause();
      if (node[i] !== i) continue;
      const px = X[3 * i], py = X[3 * i + 1], pz = X[3 * i + 2], near = cells.get(name(cell(px), cell(py), cell(pz)));
      if (!near) continue;
      let least = Infinity, all = 0, x = 0, y = 0, z = 0;
      for (const p of near) { const d = (px - p[0]) ** 2 + (py - p[1]) ** 2 + (pz - p[2]) ** 2, w = p[3] / (d + tiny) ** 2; if (d < least) least = d; all += w; x += w * p[4]; y += w * p[5]; z += w * p[6]; }
      const t = least / (wide * wide);
      if (t < 1 && all > 0) { const w = (1 - t) ** 2 / all; list.push([i, w * x, w * y, w * z]); }
    }
    rounds.push(list);
  }
  // (a slit's lips begin and end in one point each, where nothing opens)
  const at = lines.map(({ closed, sides }) => sides[0].map((_, q) => (closed ? q : q + 1)));
  return function* open(which, wide, pause) {
    const b = new Float64Array(3 * V), D = new Float64Array(3 * n);
    for (const c of which) for (let i = 0; i < b.length; i++) b[i] += wide * pull[c][i];
    const S = yield* settle(b, ENOUGH * size, pause);
    yield* pause();
    for (let i = 0; i < n; i++) if (node[i] === i && lead[i] >= 0) { const F = facet[lead[i]], s = sharesOf(F, i); for (let k = 0; k < 3; k++) { const v = 3 * F3[3 * F + k]; D[3 * i] += s[k] * S[v]; D[3 * i + 1] += s[k] * S[v + 1]; D[3 * i + 2] += s[k] * S[v + 2]; } }
    for (const c of which) { for (const [i, x, y, z] of steps[c]) { D[3 * i] += wide * x; D[3 * i + 1] += wide * y; D[3 * i + 2] += wide * z; } for (const [i, x, y, z] of rounds[c]) { D[3 * i] += x; D[3 * i + 1] += y; D[3 * i + 2] += z; } }
    // (the two rims of a cut, told by facets of their own, stand apart by the way out to the last digit, or not at all)
    lines.forEach(({ J, sides }, c) => { const w = which.includes(c) ? wide : 0; sides[0].forEach((a, q) => { const b = sides[1][q]; for (let k = 0; k < 3; k++) { const j = w * J[3 * at[c][q] + k], mid = (D[3 * a + k] + D[3 * b + k] - j) / 2; D[3 * a + k] = mid; D[3 * b + k] = mid + j; } }); });
    for (let i = 0; i < n; i++) { const v = node[i]; if (v !== i) for (let k = 0; k < 3; k++) D[3 * i + k] = D[3 * v + k]; }
    return D;
  };
}