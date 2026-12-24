// open-even.js — a closed figure's sheet made fit to be cut: no triangle without size, no part that lies beside another without having its points, and the two sides of
// every cut divided alike. Pure: no DOM, no GL. All in steps (in-steps.js): `rest` is what a step ends by.
//
//   cleaned(plane, figure, rest)   -> the triangles without the far ends of horns, and without those that have no size in the pattern
//   stitched(plane, figure, rest)  -> the triangles, parts that lie side by side joined
//   evened(plane, figure, rest)    -> the figure, each cut with the points of both its sides on both, `known`: what is glued to what there, `first`: the point that each was
//   figure   as open-sheet.js has it: { X, places, standard, tri, near, piece, rails, pinch, folded }

import { apply } from './hyp.js';
import { NEAR, alongPinch, fromLine, gluedOf, sewn, wayOf } from './open-glue.js';
import { MANY, aloneOf, matesOf } from './open-mates.js';

const mix = (a, b, t) => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])];
/** So far apart, as a share of the figure's size, may two sides of a cut stand where each goes straight between points of its own. */
const APART = 0.012;

/** The border of the figure's sheet as it is now, and what is glued to what along it. */
function* borderNow({ X, standard, tri, near, pinch, folded, known }, rest) {
  const edges = aloneOf(tri, yield* matesOf(tri, X.length / 3, rest));
  return { edges, glued: yield* gluedOf(X, edges, near, pinch, folded ? standard : null, known, rest) };
}

/** The triangles with points on their sides: `split`: triangle -> [{ k, on: the points on its side k in order }]; `as`: the number that a point goes by. */
function* refined(plane, P, tri, split, rest, as = null) {
  const out = [];
  for (let f = 0; f < tri.length / 3; f++) {
    if (!(f & 255)) yield* rest();
    const cuts = split.get(f);
    // (two of its corners may have become one point: it is a line then)
    if (!cuts) { let a = tri[3 * f], b = tri[3 * f + 1], c = tri[3 * f + 2]; if (as) { a = as(a); b = as(b); c = as(c); } if (a !== b && b !== c && c !== a) out.push(a, b, c); continue; }
    let round = [0, 1, 2].flatMap((k) => [tri[3 * f + k], ...(cuts.find((c) => c.k === k)?.on || [])]);
    if (as) round = round.map(as);
    // (ear by ear, each time the one with the widest corners; three points on one side are none)
    const T = plane.toOrigin(P[round[0]]), at = new Map(round.map((i) => { const q = apply(T, P[i]); return [i, [q[0], q[1]]]; }));
    const least = (i, j, k) => { const [a, b, c] = [at.get(i), at.get(j), at.get(k)], area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])), u = Math.hypot(b[0] - a[0], b[1] - a[1]), v = Math.hypot(c[0] - b[0], c[1] - b[1]), w = Math.hypot(a[0] - c[0], a[1] - c[1]); return area / (Math.max(u, v, w) ** 2 || 1); };
    while (round.length > 3) {
      let best = 0, most = -1;
      for (let i = 0; i < round.length; i++) {
        const a = round[(i + round.length - 1) % round.length], b = round[(i + 1) % round.length], v = least(a, round[i], b);
        // (not one whose cut would run along the points that are left)
        if (v > most && round.every((q) => q === a || q === b || q === round[i] || least(a, b, q) > 1e-7)) { most = v; best = i; }
      }
      out.push(round[(best + round.length - 1) % round.length], round[best], round[(best + 1) % round.length]);
      round.splice(best, 1);
    }
    out.push(round[0], round[1], round[2]);
  }
  return out;
}

/** So far out (the last number of a place) a horn is cut off where it has come to its tip on the figure: that is within a three-hundredth of the disc's rim, and farther out the numbers are too large to tell what lies where. */
const TIP = 300;

/**
 * The triangles without the far ends of horns, which have no size on the figure; and without those that have no size in the pattern: the points of
 * one lie on a line, and it is joined to the triangle beyond its longest side.
 */
export function* cleaned(plane, { X, places: P, standard: S, tri, near }, rest) {
  const n = P.length;
  let out = tri;
  if (plane.kappa > 0) {
    // (what lies so far out hangs together as one end or more: each goes as a whole, where all of it has next to no size on the figure)
    const M = tri.length / 3, past = [];
    for (let f = 0; f < M; f++) { if (S[tri[3 * f]][2] > TIP && S[tri[3 * f + 1]][2] > TIP && S[tri[3 * f + 2]][2] > TIP) past.push(f); if (!(f & 511)) yield* rest(); }
    if (past.length) {
      const up = Int32Array.from({ length: n }, (_, i) => i), find = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, ends = new Map(), far = new Uint8Array(M);
      const size = (a, b, c) => { const u = [0, 1, 2].map((k) => X[3 * b + k] - X[3 * a + k]), v = [0, 1, 2].map((k) => X[3 * c + k] - X[3 * a + k]); return Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; };
      for (const f of past) { up[find(tri[3 * f])] = find(tri[3 * f + 1]); up[find(tri[3 * f + 2])] = find(tri[3 * f + 1]); }
      for (const f of past) { const e = find(tri[3 * f]); ends.set(e, (ends.get(e) || 0) + size(tri[3 * f], tri[3 * f + 1], tri[3 * f + 2])); }
      for (const f of past) if (ends.get(find(tri[3 * f])) < 3e-3 * (near / NEAR) ** 2) far[f] = 1;
      yield* rest();
      out = [];
      for (let f = 0; f < M; f++) if (!far[f]) out.push(tri[3 * f], tri[3 * f + 1], tri[3 * f + 2]);
    }
  }
  const m = out.length / 3, thin = new Set(), { kappa } = plane, wide = (p, q) => { const x = p[0] - q[0], y = p[1] - q[1], z = p[2] - q[2]; return x * x + y * y - kappa * z * z; };
  for (let f = 0; f < m; f++) { const a = P[out[3 * f]], b = P[out[3 * f + 1]], c = P[out[3 * f + 2]]; if (Math.abs(wayOf(plane, a, b, c)) < 1e-8 * Math.max(wide(a, b), wide(b, c), wide(c, a))) thin.add(f); if (!(f & 255)) yield* rest(); }
  if (!thin.size) return out;
  // (what lies beyond a side: as the triangles were, and for the new ones as they come)
  const mates = yield* matesOf(out, n, rest), beside = new Map(), gone = new Set(), key = (a, b) => (a < b ? a * n + b : b * n + a);
  const all = (x, y, f, k) => { const e = key(x, y), had = beside.get(e); if (had) return had; const o = mates[3 * f + k], l = o >= 0 ? [f, Math.floor(o / 3)] : o === MANY ? null : [f]; if (l) beside.set(e, l); return l || []; };
  const tell = (f) => { for (let k = 0; k < 3; k++) all(out[3 * f + k], out[3 * f + (k + 1) % 3], f, k); };
  for (const f of thin) {
    if (gone.has(f)) continue;
    const v = [out[3 * f], out[3 * f + 1], out[3 * f + 2]], long = [0, 1, 2].map((k) => plane.dist(P[v[k]], P[v[(k + 1) % 3]])), k = long.indexOf(Math.max(...long)), a = v[k], b = v[(k + 1) % 3], c = v[(k + 2) % 3];
    if (f < m) tell(f);
    const g = (beside.get(key(a, b)) || []).find((x) => x !== f && !gone.has(x) && !thin.has(x));
    gone.add(f);
    if (g === undefined || a === b || b === c || c === a) continue;
    // (the one beyond, b a d, becomes b c d and c a d)
    if (g < m) tell(g);
    const w = [out[3 * g], out[3 * g + 1], out[3 * g + 2]], d = w.find((x) => x !== a && x !== b), h = out.length / 3;
    gone.add(g);
    if (out === tri) out = Array.from(tri);
    out.push(b, c, d, c, a, d);
    for (const [x, y, now] of [[b, c, h], [c, d, h], [d, b, h], [c, a, h + 1], [a, d, h + 1], [d, c, h + 1]]) { const e = key(x, y), l = (beside.get(e) || []).filter((q) => q !== f && q !== g); l.push(now); beside.set(e, l); }
  }
  const kept = [];
  for (let f = 0; f < out.length / 3; f++) if (!gone.has(f)) kept.push(out[3 * f], out[3 * f + 1], out[3 * f + 2]);
  return kept;
}

/**
 * The triangles of a sheet whose parts lie side by side without having their points in common (the end of a funnel is a band of its own along the waist): of two points
 * that stand together and lie together in the pattern one is kept, and a point that lies on an edge is made a point of that edge.
 */
export function* stitched(plane, figure, rest) {
  const { X, places: P, tri, near } = figure, { edges, glued } = yield* borderNow(figure, rest), lone = edges.filter((e) => !glued.has(e));
  if (!lone.length) return tri;
  const at = (i) => [X[3 * i], X[3 * i + 1], X[3 * i + 2]], points = [...new Set(lone.flatMap((e) => [e.a, e.b]))], same = new Map(), split = new Map(), tall = near / NEAR, apart = (i, j) => Math.hypot(X[3 * i] - X[3 * j], X[3 * i + 1] - X[3 * j + 1], X[3 * i + 2] - X[3 * j + 2]);
  for (let i = 0; i < points.length; i++) { const v = points[i]; for (let j = 0; j < i; j++) { const u = points[j]; if (apart(u, v) < 1e-3 * tall && !same.has(u) && plane.dist(P[u], P[v]) < 1e-6) { same.set(v, u); break; } } if (!(i & 15)) yield* rest(); }
  const as = (i) => same.get(i) ?? i, kept = points.filter((v) => !same.has(v));
  let c = 0;
  for (const e of lone) {
    if (!(++c & 7)) yield* rest();
    const a = as(e.a), b = as(e.b), long = plane.dist(P[a], P[b]);
    if (!(long > 1e-5)) continue;
    // (only what stands near the edge is asked, and most does not)
    const line = plane.line(P[a], P[b]), rod = [at(a), at(b)], [x, y, z] = [0, 1, 2].map((k) => (rod[0][k] + rod[1][k]) / 2), near2 = (apart(a, b) / 2 + APART * tall) ** 2;
    const on = kept.filter((v) => (X[3 * v] - x) ** 2 + (X[3 * v + 1] - y) ** 2 + (X[3 * v + 2] - z) ** 2 <= near2 && v !== a && v !== b && Math.abs(plane.off(P[v], line)) < 1e-5 && plane.dist(P[a], P[v]) + plane.dist(P[v], P[b]) < long + 1e-6 && fromLine(at(v), rod) < APART * tall && Math.min(plane.dist(P[a], P[v]), plane.dist(P[b], P[v])) > 1e-6);
    if (on.length) split.set(e.f, [...(split.get(e.f) || []), { k: e.k, on: on.sort((u, v) => plane.dist(P[a], P[u]) - plane.dist(P[a], P[v])) }]);
  }
  return same.size || split.size ? yield* refined(plane, P, tri, split, rest, as) : tri;
}

/**
 * The sheet with the two sides of each cut divided alike: a cut that one side has in other steps than the other (a donut's, a Klein bottle's, the crease beside a
 * cross-cap on a flat figure) cannot be glued edge by edge. From a place where a point of each stands to another such place, both are followed, equally far in the
 * pattern; and each is given the other's points. The rims of mirrors are glued to nothing, and stay as they are.
 */
export function* evened(plane, figure, rest) {
  const { X, places: P, standard: S, tri, piece, near, rails, pinch } = figure, { edges, glued } = yield* borderNow(figure, rest), size = near / NEAR, rim = (i) => rails.some((r) => fromLine([X[3 * i], X[3 * i + 1], X[3 * i + 2]], r) < 1.5e-3 * size);
  const long = (e) => plane.dist(P[e.a], P[e.b]), after = new Map(edges.map((e) => [e.a, e])), before = new Map(edges.map((e) => [e.b, e]));
  // (two that stand together and are not as long as each other are not glued yet: at the point that a cross-cap's line runs out into one side may have a point where the other has none)
  const alike = (e) => { const o = glued.get(e); if (!o) return false; const l = long(e); return Math.abs(l - plane.dist(P[o.a], P[o.b])) < 1e-4 + 0.02 * l; };
  const lone = new Set(edges.filter((e) => !alike(e) && !(rim(e.a) && rim(e.b))));
  if (!lone.size) return figure;
  yield* rest();
  const chains = [], done = new Set(), begins = new Set(lone);
  for (const e of lone) begins.delete(after.get(e.b));
  // (a cut that goes all round begins at a corner: where the most of its points stand together)
  const crowd = new Map(), idOf = sewn(X, new Set([...lone].flatMap((e) => [e.a, e.b])), 40 * near);
  for (const e of lone) crowd.set(idOf[e.a], (crowd.get(idOf[e.a]) || 0) + 1);
  for (const e0 of [...begins, ...[...lone].sort((e, o) => crowd.get(idOf[o.a]) - crowd.get(idOf[e.a]))]) { if (done.has(e0)) continue; const c = { edges: [], at: [0] }; for (let e = e0; e && lone.has(e) && !done.has(e); e = after.get(e.b)) { done.add(e); c.edges.push(e); c.at.push(c.at[c.at.length - 1] + long(e)); } c.points = [...c.edges.map((e) => e.a), c.edges[c.edges.length - 1].b]; c.long = c.at[c.at.length - 1]; chains.push(c); }
  // the edge of a chain on which the length t is, and how far along it
  const on = (c, t) => { let lo = 0, hi = c.at.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c.at[m] <= t) lo = m; else hi = m; } const d = c.at[lo + 1] - c.at[lo]; return [lo, d > 0 ? Math.max(0, Math.min(1, (t - c.at[lo]) / d)) : 0]; };
  // where that stands; and how long the edge is there: where the figure bends sharply its steps are long, and go straight past each other's points by as much as a share of a step
  const spot = (c, k, t, to) => { const d = c.at[k + 1] - c.at[k], f = d > 0 ? Math.max(0, Math.min(1, (t - c.at[k]) / d)) : 0, i = 3 * c.points[k], j = 3 * c.points[k + 1], x = X[j] - X[i], y = X[j + 1] - X[i + 1], z = X[j + 2] - X[i + 2]; to[0] = X[i] + f * x; to[1] = X[i + 1] + f * y; to[2] = X[i + 2] + f * z; to[3] = Math.sqrt(x * x + y * y + z * z); };
  const stands = new Map(), found = [], p = [0, 0, 0, 0], q = [0, 0, 0, 0];
  chains.forEach((c, u) => c.points.forEach((v, i) => { const l = stands.get(idOf[v]); if (l) l.push([u, i]); else stands.set(idOf[v], [[u, i]]); }));
  /**
   * Forward on the chain c from its point i, back on d from its point j (or forward on both, where the two run the same way round): how far, to the last place where both have a
   * point and stand together, before they part. Both are gone along point by point, whichever has the next one.
   */
  const together = (c, i, d, j, along, most) => {
    const t0 = c.at[i], s0 = d.at[j], end = c.at.length - 1, last = d.at.length - 1;
    let a = i, b = j, good = 0;
    for (;;) {
      const ta = a < end ? c.at[a + 1] - t0 : Infinity, tb = along ? (b < last ? d.at[b + 1] - s0 : Infinity) : b > 0 ? s0 - d.at[b - 1] : Infinity, t = Math.min(ta, tb);
      if (!(t <= most + 1e-7)) return good;
      if (t > 1e-9) {
        spot(c, Math.min(a, end - 1), t0 + t, p); spot(d, along ? Math.min(b, last - 1) : Math.max(0, b - 1), along ? s0 + t : s0 - t, q);
        const off = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
        if (off > APART * size && off > 0.25 * Math.max(p[3], q[3])) return good;
        // (two that run against each other do not belong together on a cross-cap's line, however near they stand)
        if (!along && pinch.length && alongPinch(pinch, [X[3 * c.points[i]], X[3 * c.points[i] + 1], X[3 * c.points[i] + 2]], p, near)) return good;
        if (off < 60 * near) good = t;
      }
      if (ta <= t) a++;
      if (tb <= t) b += along ? 1 : -1;
    }
  };
  for (const l of stands.values()) {
    for (const [u, i] of l) for (const [w, j] of l) for (const along of [false, true]) {
      const c = chains[u], d = chains[w], t0 = c.at[i], s0 = d.at[j], most = Math.min(c.long - t0, along ? d.long - s0 : s0);
      if (!(most > 1e-6) || (u === w && along && s0 <= t0 + 1e-9)) continue;
      const good = together(c, i, d, j, along, most);
      if (good > 1e-6 && !(u === w && (along ? t0 + good > s0 + 1e-6 : t0 < s0 && t0 + good > s0 - good + 1e-6))) found.push({ u, w, t0, s0, along, long: good });
    }
    yield* rest();
  }
  if (!found.length) return figure;
  // (first of all what goes on from two edges that are glued already, or ends at such: where many stand together at one spot, that tells which belong together; and before all, two of a
  // cross-cap's line, for a seam ends where that begins. Then the longest)
  const point = (c, t) => { for (let i = 0; i < c.at.length; i++) if (Math.abs(c.at[i] - t) < 1e-7) return c.points[i]; return -1; }, past = (e) => (e && alike(e) ? glued.get(e) : null);
  const goesOn = ({ u, w, t0, s0, along, long: l }) => {
    const c = chains[u], d = chains[w], from = t0 < 1e-9 && past(before.get(c.points[0])), to = t0 + l > c.long - 1e-7 && past(after.get(c.points[c.points.length - 1]));
    return Math.max(from && from.b === point(d, s0) ? 1 + !!from.over : 0, to && to.a === point(d, along ? s0 + l : s0 - l) ? 1 + !!to.over : 0);
  };
  for (const f of found) f.sure = goesOn(f);
  found.sort((x, y) => y.sure - x.sure || y.long - x.long);
  const taken = chains.map(() => []), free = (u, from, to) => taken[u].every(([x, y]) => to <= x + 1e-6 || from >= y - 1e-6), adds = chains.map(() => []), known = new Map(), out = { X: Array.from(X), P: P.slice(), S: S === P ? null : S.slice(), piece: piece && Array.from(piece), from: P.map((_, i) => i) };
  // a new point on the chain u at the length t, standing at x
  const put = (u, t, x) => { const c = chains[u], [k, f] = on(c, t), e = c.edges[k], i = out.P.length; out.X.push(...x); out.P.push(place(c, P, t)); out.S?.push(place(c, S, t)); out.piece?.push(piece[e.a]); out.from.push(f < 0.5 ? e.a : e.b); adds[u].push({ t, k, i }); return i; };
  const place = (c, A, t) => { const [k, f] = on(c, t), e = c.edges[k]; return plane.unit(partOf(plane, A[e.a], A[e.b], f)); };
  for (const { u, w, t0, s0, along, long: l } of found) {
    const from = along ? s0 : s0 - l, over = (t) => (along ? s0 + t : s0 - t);
    if (!free(u, t0, t0 + l) || !free(w, from, from + l)) continue;
    yield* rest();
    taken[u].push([t0, t0 + l]); taken[w].push([from, from + l]);
    // the points of both on the way, by how far along they are; two that are nearly one become one
    const c = chains[u], d = chains[w], a = c.at.map((t, k) => ({ t: t - t0, k })).filter(({ t }) => t > -1e-9 && t < l + 1e-9), b = d.at.map((s, k) => ({ t: along ? s - s0 : s0 - s, k })).filter(({ t }) => t > -1e-9 && t < l + 1e-9).sort((x, y) => x.t - y.t);
    const step = (list, i) => Math.min(...[list[i].t - (list[i - 1]?.t ?? -Infinity), (list[i + 1]?.t ?? Infinity) - list[i].t].filter((x) => x > 1e-9), Infinity), mate = new Map(), of = new Map();
    a.forEach((x, i) => { let m = 0; b.forEach((y, j) => { if (Math.abs(y.t - x.t) < Math.abs(b[m].t - x.t)) m = j; }); if (b.length && Math.abs(b[m].t - x.t) <= 0.15 * Math.min(step(a, i), step(b, m)) + 1e-7 && !of.has(m)) { mate.set(i, m); of.set(m, i); } });
    yield* rest();
    const pairs = [], stand = (i) => [X[3 * i], X[3 * i + 1], X[3 * i + 2]];
    a.forEach(({ t, k }, i) => {
      const v = c.points[k], x = stand(v);
      if (!mate.has(i)) { pairs.push([t, v, put(w, over(t), x)]); return; }
      const y = d.points[b[mate.get(i)].k];
      for (let j = 0; j < 3; j++) out.X[3 * y + j] = x[j];
      if (Math.abs(b[mate.get(i)].t - t) > 1e-9) { out.P[y] = place(d, P, over(t)); if (out.S) out.S[y] = place(d, S, over(t)); }
      pairs.push([t, v, y]);
    });
    b.forEach(({ t, k }, j) => { if (!of.has(j)) pairs.push([t, put(u, t0 + t, stand(d.points[k])), d.points[k]]); });
    pairs.sort((x, y) => x[0] - y[0]);
    for (let i = 0; i + 1 < pairs.length; i++) { const [, v, y] = pairs[i], [, r, z] = pairs[i + 1]; for (const [x, x1, o, o1] of [[v, r, y, z], [r, v, z, y], [y, z, v, r], [z, y, r, v]]) known.set(`${x},${x1}`, [o, o1]); }
  }
  yield* rest();
  const split = new Map();
  chains.forEach((c, u) => {
    for (const { k, i } of adds[u].sort((x, y) => x.t - y.t)) {
      const e = c.edges[k], l = split.get(e.f) || [], side = l.find((y) => y.k === e.k);
      if (side) side.on.push(i); else l.push({ k: e.k, on: [i] });
      split.set(e.f, l);
    }
  });
  return { ...figure, X: Float64Array.from(out.X), places: out.P, standard: out.S || out.P, piece: out.piece, tri: yield* refined(plane, out.P, tri, split, rest), first: out.from, known };
}
/** The place a share f of the way from a to b. */
const partOf = (plane, a, b, f) => { if (!plane.kappa) return mix(a, b, f); const d = plane.dist(a, b), g = plane.kappa > 0 ? Math.sinh : Math.sin, s = g(d); if (!(s > 1e-9)) return mix(a, b, f); const u = g(d * (1 - f)) / s, v = g(d * f) / s; return [u * a[0] + v * b[0], u * a[1] + v * b[1], u * a[2] + v * b[2]]; };
