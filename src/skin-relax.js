// skin-relax.js — the places of a sheet that wears a hyperbolic pattern, made even. Pure: no DOM, no WebGL.
//
// A painted figure is a sheet, cut along its seams, and every point of it has a place in the pattern (skin-sheet.js). Laid patch by patch
// (skin-map.js, skin-crown.js) the places are right where the sheet is sewn, and the print has a bend at every line where one patch ends
// and the next begins. Here each point goes, over and over, to the middle of its neighbours in the pattern, and the bends are drawn out over the figure.
// Across a seam a neighbour is seen through the motion of the pattern that the seam is sewn by, so the seam stays shut to the last bit
// and is no line of the print. A cone point stays where it is, and so does a mirror's corner; a point of a mirror slides along it; and
// the last row of what runs on for ever stays, and holds the print there.
//
// How much a neighbour weighs is told by the figure's own shape, by the two angles that see the edge between them: so the print keeps its shapes
// as well as it can and goes on smoothly, however the figure's triangles lie. Where a triangle is blunt such a weight may be less than nothing, and
// then a point may come to rest outside the ring of its neighbours, and a triangle turned over. There the point's weights are mixed with others that
// are never less than nothing, Floater's mean value weights, as much of them as it takes and no more. Either kind leaves a flat piece of the figure
// as it is, whatever its triangles, so the print has no bend where the one goes over into the other. And with weights that are all more than nothing
// no triangle is turned over at rest, on a hyperbolic surface: each point is inside the ring of its neighbours, so round each point the angles make a
// full turn or more, and all of them together are, by Gauss and Bonnet, no more than that.
//
//   createRelaxer({ pos, tri, sewn, mirrors, still, one })  -> { settle(places), relax(places, bent, rounds), weld(pos), drawn(), normals(), many }
//       sewn     [{ a, b, turn }]   the points a[k] and b[k] of the sheet are one point of the surface. One motion of the pattern carries every place of b
//                                   to that of a: with the pattern's own hand (turn 1), or as a mirror image (turn −1)
//       mirrors  [[points]]         each list lies along one mirror
//       still    [points]           these stay
//       one      [[i, j]]           neighbours in one place on the figure: they are one point, and have one place in the pattern
//       settle(places)              places: Float64Array, three numbers a point (the hyperboloid). How every point's place at rest stands to its first one
//       relax(places, bent, rounds) the places of the same sheet after a Length or a Twist has moved them: each is led by what settle found, and a few rounds do the rest.
//                                   So a slider's step costs little, and the print depends on where the slider stands and not on how it came there
//       weld(pos)                   the points of the sheet that are one point of the surface, put in one place on the figure to the last digit
//       drawn()                     the sheet's triangles without those that have no size, two of their corners being one point
//       normals()                   the sheet's normals, lit as one over every seam, also where the sheet comes back to it with its other side

import { I3, apply, inv, mcross, mdot, mul } from './hyp.js';

/** No neighbour weighs less than this part of its mean value weight. */
const LEAST = 0.05;
/** How far past the middle of its neighbours a point goes in one round. Near 2 the print settles over the whole figure in about as many rounds as it has points across; and it begins and ends with less, for that is how the small unevenness goes. */
const PAST = 1.97, LAST = 1.3, WARM = 8, COOL = 20;
/** A point with mixed weights goes only this part of the way that is past the middle, and in the last rounds none of it: what it weighs for a neighbour is not what the neighbour weighs for it, and then a few points may go round and round, or run away. */
const PART = 0.7;
/** The rounds that a sheet settles in, and those of a slider's step, where the way is known. */
const ROUNDS = 180, STEP = 45;
/** Then as many again, up to so many times, for as long as more than this share of the print is turned over: less of it is no larger than a dot on the screen. */
const MORE = 6, SPECK = 1e-6;
/** The cosh of a step that is long: such a one goes to the middle and not past it. */
const FAR = 1.02;
/** A motion is read off places no farther out than this, where they still have all their digits. */
const NEAR = 40;

const frameAt = (p, q) => {
  const d = mdot(p, q), t = [q[0] + d * p[0], q[1] + d * p[1], q[2] + d * p[2]], l = Math.sqrt(Math.max(1e-300, mdot(t, t))), e = [t[0] / l, t[1] / l, t[2] / l], n = mcross(p, e);
  return [e[0], n[0], p[0], e[1], n[1], p[1], e[2], n[2], p[2]];
};
/** The motion that carries p to r and the way from p to q to the way from r to s; turn −1: as a mirror image. */
export const motionBy = (p, q, r, s, turn = 1) => mul(turn > 0 ? frameAt(r, s) : mul(frameAt(r, s), [1, 0, 0, 0, -1, 0, 0, 0, 1]), inv(frameAt(p, q)));

/** Two of the points, far apart and not too far out: the indices into the list. */
function farTwo(at, list) {
  const all = list.map((_, i) => i), out = list.map((i) => at(i)[2]), limit = Math.max(NEAR, 4 * out.reduce((x, y) => Math.min(x, y), Infinity)), some = all.filter((i) => out[i] < limit), pick = some.length > 1 ? some : all;
  let a = pick[0], b = pick[0];
  for (let round = 0; round < 2; round++) {
    const o = at(list[a]); let most = -1;
    for (const i of pick) { const d = -mdot(o, at(list[i])); if (d > most) { most = d; b = i; } }
    [a, b] = [b, a];
  }
  return [a, b];
}

export function createRelaxer({ pos, tri, sewn = [], mirrors = [], still = [], one = [] }) {
  const n = pos.length / 3;
  // ---- the points of the surface: each with the sheet's points that are it, and the seams crossed from the first of them to every other (its word)
  const near = new Map(), cls = new Int32Array(n).fill(-1), word = new Int32Array(n), first = [], loops = [], words = [{ from: -1, seam: -1, back: false }], made = new Map();
  const join = (i, j, seam) => { for (const [p, q, back] of [[i, j, false], [j, i, true]]) { if (!near.has(p)) near.set(p, []); near.get(p).push([q, seam, back]); } };
  sewn.forEach(({ a, b }, k) => a.forEach((i, x) => join(i, b[x], k)));
  for (const [i, j] of one) join(i, j, -1);
  const wordOn = (w, seam, back) => { const key = w + '/' + seam + (back ? '-' : '+'); if (!made.has(key)) { made.set(key, words.length); words.push({ from: w, seam, back }); } return made.get(key); };
  for (let r = 0; r < n; r++) {
    if (cls[r] >= 0) continue;
    const c = first.length, walk = [r];
    first.push(r); cls[r] = c;
    if (near.has(r)) for (let i; (i = walk.pop()) !== undefined;) for (const [j, seam, back] of near.get(i) || []) {
      const w = seam < 0 ? word[i] : wordOn(word[i], seam, back);
      if (cls[j] < 0) { cls[j] = c; word[j] = w; walk.push(j); } else if (w !== word[j]) loops.push([c, w, word[j]]);
    }
  }
  const many = first.length;
  // ---- the neighbours of each: which, through which motion it is seen (from its own first point's frame into this one's; 0: the same), and how much it weighs
  const pairs = [null], pairAt = new Map(), pairOf = (w, v) => { if (w === v) return 0; const key = w * 4096 + v; if (!pairAt.has(key)) { pairAt.set(key, pairs.length); pairs.push([w, v]); } return pairAt.get(key); };
  const room = new Int32Array(many + 1);
  for (let t = 0; t < tri.length; t++) room[cls[tri[t]] + 1] += 4;
  for (let c = 0; c < many; c++) room[c + 1] += room[c];
  const end = room.slice(0, many), to = new Int32Array(room[many]), over = new Int32Array(room[many]), weight = new Float64Array(room[many]), mean = new Float64Array(room[many]);
  /** The neighbour j weighs so much more for i: by an angle that sees the edge, and by one beside it at i. */
  const weigh = (i, j, w, v) => {
    const c = cls[i], d = cls[j], m = pairOf(word[i], word[j]);
    let e = room[c];
    while (e < end[c] && !(to[e] === d && over[e] === m)) e++;
    if (e === end[c]) { to[e] = d; over[e] = m; end[c]++; }
    weight[e] += w; mean[e] += v;
  };
  for (let t = 0; t < tri.length; t += 3) {
    const v = [tri[t], tri[t + 1], tri[t + 2]];
    // (a triangle with two corners in one place is none)
    if (v.some((i, k) => { const j = v[(k + 1) % 3]; return cls[i] === cls[j] && word[i] === word[j]; })) continue;
    const way = [0, 1, 2].map((k) => { const i = 3 * v[k], j = 3 * v[(k + 1) % 3]; return [pos[j] - pos[i], pos[j + 1] - pos[i + 1], pos[j + 2] - pos[i + 2]]; }), long = way.map((w) => Math.hypot(...w));
    // (one whose corners stand in one line is taken as a very low one: then the corner between the two others is held there)
    const [[a, b, c], [d, e, f]] = way, area = Math.max(Math.hypot(b * f - c * e, c * d - a * f, a * e - b * d), 1e-5 * Math.max(...long) ** 2, 1e-18);
    // (at the corner k the sides run to the corners k + 1 and k + 2: the cotangent of its angle, and the tangent of half of it)
    for (let k = 0; k < 3; k++) {
      const q = (k + 2) % 3, i = v[k], j = v[(k + 1) % 3], o = v[q], dot = -(way[k][0] * way[q][0] + way[k][1] * way[q][1] + way[k][2] * way[q][2]), cot = dot / (2 * area), half = (long[k] * long[q] - dot) / area;
      weigh(j, o, cot, 0); weigh(o, j, cot, 0);
      weigh(i, j, 0, half / Math.max(long[k], 1e-9)); weigh(i, o, 0, half / Math.max(long[q], 1e-9));
    }
  }
  const mixed = new Uint8Array(many);
  for (let c = 0; c < many; c++) {
    let own = 0, its = 0, mix = 0;
    for (let e = room[c]; e < end[c]; e++) { own += weight[e]; its += mean[e]; }
    if (!(own > 0 && its > 0)) { mixed[c] = 1; for (let e = room[c]; e < end[c]; e++) weight[e] = mean[e]; continue; }
    for (let e = room[c]; e < end[c]; e++) { weight[e] /= own; mean[e] /= its; const least = LEAST * mean[e]; if (weight[e] < least) mix = Math.max(mix, (least - weight[e]) / (mean[e] - weight[e])); }
    if (!mix) continue;
    mixed[c] = 1;
    for (let e = room[c]; e < end[c]; e++) weight[e] += mix * (mean[e] - weight[e]);
  }
  /** For each a point of the sheet beside its first one: it tells the way there. */
  const beside = new Int32Array(many).fill(-1);

  /** What the caller holds as it is laid: the last rows of what runs on. */
  const last = new Uint8Array(many);
  for (const i of still) last[cls[i]] = 1;

  let stay = null;
  /** Everything that a state of the surface settles: its seams' motions, its mirrors' lines, and what stays. */
  function held(places) {
    const at = (i) => [places[3 * i], places[3 * i + 1], places[3 * i + 2]];
    const seams = sewn.map(({ a, b, turn }) => { const [x, y] = farTwo(at, a); return motionBy(at(b[x]), at(b[y]), at(a[x]), at(a[y]), turn); }), back = seams.map(inv);
    const M = []; for (const w of words) M.push(w.from < 0 ? I3 : mul(M[w.from], w.back ? back[w.seam] : seams[w.seam]));
    const N = new Float64Array(9 * pairs.length); pairs.forEach((p, k) => { if (p) N.set(mul(M[p[0]], inv(M[p[1]])), 9 * k); });
    // (a cone point and a corner stay: going round one once is a motion of the pattern and not nothing. Told once: no Length and no Twist changes it)
    if (!stay) {
      stay = last.slice();
      for (const [c, w, v] of loops) { const A = M[w], B = M[v]; let d = 0, s = 1; for (let k = 0; k < 9; k++) { d = Math.max(d, Math.abs(A[k] - B[k])); s = Math.max(s, Math.abs(A[k])); } if (d > 1e-5 * s) stay[c] = 1; }
    }
    const line = new Float64Array(3 * many), stays = Uint8Array.from(stay), on = new Uint8Array(many);
    for (const list of mirrors) {
      const [x, y] = farTwo(at, list), v = mcross(at(list[x]), at(list[y])), l = Math.sqrt(Math.max(1e-300, mdot(v, v))), u = [v[0] / l, v[1] / l, v[2] / l];
      for (const i of list) {
        const c = cls[i], w = word[i] ? apply(M[word[i]], u) : u;
        if (!on[c]) { on[c] = 1; line.set(w, 3 * c); } else if (Math.abs(Math.abs(w[0] * line[3 * c] + w[1] * line[3 * c + 1] - w[2] * line[3 * c + 2]) - 1) > 1e-6) stays[c] = 1;
      }
    }
    return { M, N, line, stays, on };
  }
  /** The rounds: each point in turn to the middle of its neighbours, and past it. X: the places of the first points, and is changed. */
  function go(X, { N, line, stays, on }, rounds) {
    for (let s = 0; s < rounds; s++) {
      const warm = (PAST - 1) * Math.min(1, s / WARM), cool = Math.min(1, (rounds - s) / COOL), past = LAST + (1 + warm - LAST) * cool, less = 1 + PART * warm * cool;
      for (let c = 0; c < many; c++) {
        if (stays[c]) continue;
        let x = 0, y = 0, z = 0;
        for (let e = room[c], last = end[c]; e < last; e++) {
          const j = 3 * to[e], w = weight[e], p = X[j], q = X[j + 1], r = X[j + 2], m = 9 * over[e];
          if (!m) { x += w * p; y += w * q; z += w * r; } else { x += w * (N[m] * p + N[m + 1] * q + N[m + 2] * r); y += w * (N[m + 3] * p + N[m + 4] * q + N[m + 5] * r); z += w * (N[m + 6] * p + N[m + 7] * q + N[m + 8] * r); }
        }
        const j = 3 * c, a = X[j], b = X[j + 1], d = X[j + 2];
        if (on[c]) { const u = line[j], v = line[j + 1], w = line[j + 2], h = x * u + y * v - z * w; x -= h * u; y -= h * v; z -= h * w; }
        const l = z * z - x * x - y * y;
        if (!(l > 0)) continue;
        const f = 1 / Math.sqrt(l);
        x *= f; y *= f; z *= f;
        // (past it, along the same way; a long step goes there and no farther)
        const o = z * d - x * a - y * b > FAR ? 1 : mixed[c] ? less : past;
        x = a + o * (x - a); y = b + o * (y - b); z = d + o * (z - d);
        const g = 1 / Math.sqrt(z * z - x * x - y * y);
        X[j] = x * g; X[j + 1] = y * g; X[j + 2] = z * g;
      }
    }
  }
  const start = (places) => { const X = new Float64Array(3 * many); for (let c = 0; c < many; c++) { const i = 3 * first[c]; X[3 * c] = places[i]; X[3 * c + 1] = places[i + 1]; X[3 * c + 2] = places[i + 2]; } return X; };
  /** The places of all the sheet's points, from those of the first ones. */
  function spread(X, { M }) {
    const out = new Float64Array(3 * n), home = M.map((m, w) => (w ? inv(m) : null));
    for (let i = 0; i < n; i++) {
      const c = 3 * cls[i], x = X[c], y = X[c + 1], z = X[c + 2], m = home[word[i]];
      if (!m) { out[3 * i] = x; out[3 * i + 1] = y; out[3 * i + 2] = z; } else { const p = m[0] * x + m[1] * y + m[2] * z, q = m[3] * x + m[4] * y + m[5] * z; out[3 * i] = p; out[3 * i + 1] = q; out[3 * i + 2] = Math.hypot(1, p, q); }
    }
    return out;
  }
  /** How much of the print is turned over: the share of the triangles that run the other way round from the most of it. (Those at a last row are not asked: there the figure has faded, or ends.) */
  function turned(P) {
    let up = 0, down = 0;
    for (let t = 0; t < tri.length; t += 3) {
      if (last[cls[tri[t]]] || last[cls[tri[t + 1]]] || last[cls[tri[t + 2]]]) continue;
      const a = 3 * tri[t], b = 3 * tri[t + 1], c = 3 * tri[t + 2], d = P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]);
      if (d > 0) up += d; else down -= d;
    }
    return Math.min(up, down) / (up + down);
  }
  /** At rest: the places after so many rounds, and after as many more as it takes until nothing of the print is turned over that one could see. */
  function rested(X, state, rounds) {
    go(X, state, rounds);
    let P = spread(X, state);
    for (let k = 0; k < MORE && turned(P) > SPECK; k++) { go(X, state, STEP); P = spread(X, state); }
    return P;
  }
  const frameOf = (places, c) => { const i = 3 * first[c], j = 3 * beside[c]; return frameAt([places[i], places[i + 1], places[i + 2]], [places[j], places[j + 1], places[j + 2]]); };

  function settle(places) {
    const state = held(places), X = start(places), bent = new Float64Array(3 * many), far = new Float64Array(many);
    rested(X, state, ROUNDS);
    for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) for (const q of [1, 2]) {
      const i = tri[t + k], j = tri[t + ((k + q) % 3)], c = cls[i];
      if (first[c] !== i) continue;
      const d = places[3 * i + 2] * places[3 * j + 2] - places[3 * i] * places[3 * j] - places[3 * i + 1] * places[3 * j + 1];
      if (beside[c] < 0 || d > far[c]) { far[c] = d; beside[c] = j; }
    }
    for (let c = 0; c < many; c++) bent.set(state.stays[c] || beside[c] < 0 ? [0, 0, 1] : apply(inv(frameOf(places, c)), [X[3 * c], X[3 * c + 1], X[3 * c + 2]]), 3 * c);
    return bent;
  }
  function relax(places, bent, rounds = STEP) {
    const state = held(places), X = start(places), { stays, on, line } = state;
    for (let c = 0; c < many; c++) {
      if (stays[c] || beside[c] < 0) continue;
      const F = frameOf(places, c), x = bent[3 * c], y = bent[3 * c + 1], z = bent[3 * c + 2];
      let p = F[0] * x + F[1] * y + F[2] * z, q = F[3] * x + F[4] * y + F[5] * z, r = F[6] * x + F[7] * y + F[8] * z;
      if (on[c]) { const u = line[3 * c], v = line[3 * c + 1], w = line[3 * c + 2], h = p * u + q * v - r * w; p -= h * u; q -= h * v; r -= h * w; }
      const g = 1 / Math.sqrt(r * r - p * p - q * q);
      X[3 * c] = p * g; X[3 * c + 1] = q * g; X[3 * c + 2] = r * g;
    }
    return rested(X, state, rounds);
  }

  /** The triangles to draw: one point for all that are one point of the sheet, and no triangle that has two corners there. */
  function drawn() {
    const up = Int32Array.from(cls, (_, i) => i), find = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, same = new Map(), join = (i, j) => { const a = find(i), b = find(j); up[Math.max(a, b)] = Math.min(a, b); }, out = [];
    for (let i = 0; i < n; i++) { const key = cls[i] * words.length + word[i]; if (same.has(key)) join(i, same.get(key)); else same.set(key, i); }
    for (const [i, j] of one) join(i, j);
    for (let t = 0; t < tri.length; t += 3) { const a = find(tri[t]), b = find(tri[t + 1]), c = find(tri[t + 2]); if (a !== b && b !== c && c !== a) out.push(a, b, c); }
    return tri.constructor.from(out);
  }
  function weld(pos) { for (let i = 0; i < n; i++) { const c = 3 * first[cls[i]]; for (let k = 0; k < 3; k++) pos[3 * i + k] = pos[c + k]; } }

  /** The sheet's normals. At a seam where the sheet comes back with its other side out the two are told by one normal, one of them turned about. */
  function normals() {
    const norm = new Float32Array(3 * n), sum = new Float64Array(3 * many), own = new Float64Array(3 * n), side = words.map(() => 1);
    words.forEach((w, k) => { if (w.from >= 0) side[k] = side[w.from] * (sewn[w.seam].turn > 0 ? 1 : -1); });
    for (let t = 0; t < tri.length; t += 3) {
      const a = 3 * tri[t], b = 3 * tri[t + 1], c = 3 * tri[t + 2], x = pos[b] - pos[a], y = pos[b + 1] - pos[a + 1], z = pos[b + 2] - pos[a + 2], u = pos[c] - pos[a], v = pos[c + 1] - pos[a + 1], w = pos[c + 2] - pos[a + 2];
      const nx = y * w - z * v, ny = z * u - x * w, nz = x * v - y * u;
      for (const i of [a, b, c]) { own[i] += nx; own[i + 1] += ny; own[i + 2] += nz; }
    }
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) sum[3 * cls[i] + k] += side[word[i]] * own[3 * i + k];
    for (let i = 0; i < n; i++) {
      const c = 3 * cls[i], l = Math.hypot(sum[c], sum[c + 1], sum[c + 2]), s = l > 1e-30 ? side[word[i]] / l : 0;
      if (s) for (let k = 0; k < 3; k++) norm[3 * i + k] = s * sum[c + k]; else norm[3 * i + 2] = 1;
    }
    return norm;
  }
  return { settle, relax, weld, drawn, normals, many };
}
