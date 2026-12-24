// open-sheet.js — a closed figure that wears its print, cut open: the one way in which every surface unfolds.
//
// His ask of Wed 23 Dec 2026, 22:45: "I want to make sure that all catalog surfaces and all the surfaces I've opened ... have consistent
// unfolding visualizations ... and also maybe redo the unfolding animations to be more pretty". Until then two engines did it, with a tile, a
// fold and an end of their own for each kind of surface.
//
// THE CUT. A figure with a front and a back (a ball with its cone points, its handles, its mirrors' rims all round) is two leaves, mirror images
// in the seams where they meet. The back stays whole: it is the middle of the tile. The front is cut from its middle, where the eye looks, to every
// end: to a cone's tip, to the nearest point of a rim. So it falls into petals, one for each seam, and each petal turns outward about its seam and
// comes to lie beside the back. (His words of 20 Dec: "make sure the things unfold from the front so it's easier to see this way".) A figure of one
// leaf, a plate or a hat, keeps the cut that its sheet has.
//
// THE PAPER'S FRAME. x to the right, y up, z toward the eye, as the closed figure stands; and the open tile lies in the plane z = 0, turned so that
// its middle lies as the back did. The eye looks into the opened figure and sees the pattern from within, as it stands on the Pattern.
//
//   openSheet({ plane, pos, places, standard, tri, fade, rails, pinch, piece, folded })  -> { n, closed, places, tri, fade, root, middle, petals, sides, mirrors, border }
//        plane      one of three-planes.js; pos: 3n numbers in the paper's frame about the figure's middle; places: n vectors; standard: the same
//                   for the tile that no Length and no Twist has changed, in which the cuts are straight lines (the places, where there is none);
//                   rails: the rims of its mirrors, pinch: the lines along which a cross-cap passes through itself, each a list of points in the paper's
//                   frame; piece: for each point the piece of the sheet it is on, where the sheet is made of pieces;
//                   folded: `standard` is given with the front laid on the back, both in one frame, as a cell and its mirror images are
//        closed     Float64Array, where each point of the sheet stands on the closed figure; places: where it lies in the pattern (n vectors), all in
//                   one frame, the back's
//        root       a triangle at the middle of the back; middle: the place that the picture of the tile is drawn about
//        petals     how many the front fell into, 0 for a figure that keeps its cut
//        sides      the motions that carry the tile to its neighbours across glued sides, each way: [{ g, edges, length }]
//        mirrors    the mirrors along its border: [{ g, edges, length }]
//        over, along  the points that are one on the closed figure, two and two: over a cross-cap's rim, where the sheet comes back turned over, and everywhere else
//        border     the border, round the tile: [{ from, to (points), side (number in sides, or −1), mirror (number in mirrors, or −1), points (all of them, in turn) }]
//
// Pure: no DOM, no GL.

import { I3, apply, det, mul } from './hyp.js';
import { PLANES, onto } from './three-planes.js';
import { halved, roundChart } from './open-halves.js';
import { straightened } from './open-straight.js';

const mix = (a, b, t) => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])];

/** Two points of the closed figure are one where they stand so near together, as a share of its size: more than its numbers err by, and less than the end of a horn is wide. */
const NEAR = 3e-6;

/** Points that stand at one place of the figure have one number: found through a grid. Only `some` are asked. */
function sewn(X, some, near) {
  const id = new Int32Array(X.length / 3).fill(-1), grid = new Map(), k = 1 / (4 * near), key = (a, b, c) => ((a * 73856093) ^ (b * 19349663) ^ (c * 83492791)) | 0;
  for (const i of some) {
    const x = X[3 * i], y = X[3 * i + 1], z = X[3 * i + 2], a = Math.round(x * k), b = Math.round(y * k), c = Math.round(z * k);
    let found = -1;
    for (let u = -1; u <= 1 && found < 0; u++) for (let v = -1; v <= 1 && found < 0; v++) for (let w = -1; w <= 1 && found < 0; w++) for (const j of grid.get(key(a + u, b + v, c + w)) || []) if (Math.hypot(X[3 * j] - x, X[3 * j + 1] - y, X[3 * j + 2] - z) < near) { found = id[j]; break; }
    id[i] = found < 0 ? i : found;
    const h = key(a, b, c), l = grid.get(h);
    if (l) l.push(i); else grid.set(h, [i]);
  }
  return id;
}

/** How far a point is from a line of points (3 numbers each). */
function fromLine(p, line) {
  let best = Infinity;
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], b = line[i + 1], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [p[0] - a[0], p[1] - a[1], p[2] - a[2]], l = u[0] ** 2 + u[1] ** 2 + u[2] ** 2, t = l ? Math.max(0, Math.min(1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / l)) : 0;
    best = Math.min(best, Math.hypot(v[0] - t * u[0], v[1] - t * u[1], v[2] - t * u[2]));
  }
  return best;
}

/** The edges that one triangle alone has: [{ a, b, f, k }], a to b as that triangle f runs, its side k. */
function borderOf(tri, n) {
  const seen = new Map();
  for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = tri[t + k], b = tri[t + (k + 1) % 3], key = a < b ? a * n + b : b * n + a;
    if (seen.has(key)) seen.set(key, null); else seen.set(key, { a, b, f: t / 3, k });
  }
  return [...seen.values()].filter(Boolean);
}

/**
 * What is glued to what along the border of a sheet that stands closed at X: edge -> the edge that stands where it does, { a, b, f, k, over }, its ends in the same
 * order. Four stand together where a cross-cap passes through itself (`pinch`: those lines), and each goes with the one that runs the same way round; `over`: there the
 * sheet comes back turned over. At the end of a horn more stand together than belong together. There the cell tells: a seam of the front lies upon the back's in the
 * cell's own frame (`cell`: the points' places in it, where the sheet is a cell and its mirror images). And where front and back do not quite meet on the figure it
 * tells too: beside a mirror with an odd number of corners. known: what `evened` has told already: `a,b` -> [a, b] on the other side.
 */
function gluedOf(X, edges, near, pinch, cell = null, known = null) {
  const n = X.length / 3, id = sewn(X, new Set(edges.flatMap((e) => [e.a, e.b])), near), by = new Map(), out = new Map(), after = new Map(edges.map((e) => [e.a, e])), before = new Map(edges.map((e) => [e.b, e]));
  const at = (i) => [X[3 * i], X[3 * i + 1], X[3 * i + 2]], apart = (i, j) => Math.hypot(X[3 * i] - X[3 * j], X[3 * i + 1] - X[3 * j + 1], X[3 * i + 2] - X[3 * j + 2]);
  // full: edge -> { o, along (the two run the same way round, and not against each other), over }
  const full = new Map(), glue = (e, o, along, over = false) => { full.set(e, { o, along, over }); full.set(o, { o: e, along, over }); };
  // the gluing goes on as it came: past a glued edge, with the next one of the side it is glued to. (Along a seam that the cell tells of, as far as it runs straight there)
  const upon = cell ? cellPairs(cell, edges) : new Map(), lies = (e, o) => !!upon.get(e)?.includes(o);
  const straight = (a, b, c) => { const l = lineOf(cell[a], cell[b]), p = cell[c]; return Math.abs(p[0] * l[0] + p[1] * l[1] - p[2] * l[2]) < 0.2 * chord(cell[b], p); };
  const goOn = (queue) => {
    while (queue.length) {
      const e = queue.pop(), { o, along, over } = full.get(e), seam = !along && lies(e, o);
      for (const ahead of [true, false]) {
        const x = ahead ? after.get(e.b) : before.get(e.a), y = along === ahead ? after.get(o.b) : before.get(o.a);
        if (!x || !y || x === y || full.has(x) || full.has(y)) continue;
        const far = along ? Math.max(apart(x.a, y.a), apart(x.b, y.b)) : Math.max(apart(x.a, y.b), apart(x.b, y.a));
        if (seam ? !(lies(x, y) && far < ODD * (near / NEAR) && (ahead ? straight(e.a, e.b, x.b) : straight(e.b, e.a, x.a))) : far > 40 * near) continue;
        glue(x, y, along, over); queue.push(x);
      }
    }
  };
  if (known) {
    const run = new Map(edges.map((e) => [`${e.a},${e.b}`, e]));
    for (const e of edges) { const o = known.get(`${e.a},${e.b}`), y = o && (run.get(`${o[1]},${o[0]}`) || run.get(`${o[0]},${o[1]}`)); if (y && y !== e && !full.has(e) && !full.has(y)) glue(e, y, y.a === o[0]); }
  }
  for (const e of edges) { if (full.has(e)) continue; const a = id[e.a], b = id[e.b]; if (a === b) continue; const key = a < b ? a * n + b : b * n + a, l = by.get(key); if (l) l.push(e); else by.set(key, [e]); }
  for (const l of by.values()) if (l.length === 4 && pinch.some((r) => fromLine(at(l[0].a), r) + fromLine(at(l[0].b), r) < 1e4 * near)) for (const e of l) { const same = l.filter((o) => o !== e && id[o.a] === id[e.a]); if (same.length === 1) glue(e, same[0], true, true); }
  goOn([...full].filter(([, { over }]) => over).map(([e]) => e));
  // (two that stand together where all is so near together that the cell has to say yes to it: not said, not glued)
  const crowded = (e, o) => !lies(e, o) && (upon.get(e) || []).some((u) => Math.max(apart(e.a, u.b), apart(e.b, u.a)) < 40 * near), fresh = [];
  for (const l of by.values()) if (l.length === 2 && !full.has(l[0]) && !full.has(l[1]) && !crowded(l[0], l[1]) && !crowded(l[1], l[0])) { glue(l[0], l[1], id[l[0].a] === id[l[1].a]); fresh.push(l[0]); }
  goOn(fresh);
  for (const [e, { o, along, over }] of full) out.set(e, { a: along ? o.a : o.b, b: along ? o.b : o.a, f: o.f, k: o.k, over });
  return out;
}
/** So far apart, as a share of its size, may the two sides of a seam stand on a figure and be glued: beside a mirror with an odd number of corners. */
const ODD = 0.09;

/** How far two vectors of the hyperboloid are from each other, by the chord; and the line through two of them, as mcross has it, of length one. */
const chord = (p, q) => { const x = p[0] - q[0], y = p[1] - q[1], z = p[2] - q[2]; return Math.sqrt(Math.abs(x * x + y * y - z * z)); };
const lineOf = (p, q) => PLANES[1].line(p, q);
/**
 * Of the edges, those that lie upon each other in the cell's frame and run opposite ways. A seam's front side lies upon its back side; and where the cell itself is cut,
 * the other side of the cut lies there too, and the front's. edge -> [edges]
 */
function cellPairs(cell, edges) {
  const STEP = 1e-3, grid = new Map(), out = new Map(), spot = (i) => [Math.round(cell[i][0] / STEP), Math.round(cell[i][1] / STEP)];
  for (const e of edges) { const k = spot(e.a).join(), l = grid.get(k); if (l) l.push(e); else grid.set(k, [e]); }
  for (const e of edges) {
    const [x, y] = spot(e.b);
    const all = [];
    for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const o of grid.get(`${x + u},${y + v}`) || []) if (o !== e && chord(cell[e.b], cell[o.a]) + chord(cell[e.a], cell[o.b]) < 1e-4) all.push(o);
    if (all.length) out.set(e, all);
  }
  return out;
}

/** The third corner of an edge's triangle. */
const beyond = (tri, { a, b, f }) => { for (let k = 0; k < 3; k++) { const c = tri[3 * f + k]; if (c !== a && c !== b) return c; } return a; };

/**
 * The motion that carries the sheet beyond an edge to where it goes on past the edge on this side. `P`: places on this side, `Q` beyond; pairs: the edges, on
 * this side and beyond, that are one on the figure, their ends in the same order. The longest way between two of their points tells it best.
 */
function across(plane, tri, P, Q, pairs) {
  const pts = pairs.flatMap(({ e, o }) => [[e.a, o.a], [e.b, o.b]]);
  // (two points as near the middle of the picture as there are, and a good way apart: far out in the plane the numbers are too large to tell a motion by)
  let u = pts[0], v = null, far = 0;
  for (const p of pts) if (P[p[0]][2] + Q[p[1]][2] < P[u[0]][2] + Q[u[1]][2]) u = p;
  for (const p of pts) { const d = plane.dist(P[u[0]], P[p[0]]), good = d < 2.2 ? d : 2.2 / d; if (good > far) { far = good; v = p; } }
  if (!(far > 1e-7)) return null;
  // Two motions do that, one of them turning over: the one that carries the other points over too. Where all of them lie on one line both do, and then it is the
  // one that lays the triangle beyond an edge beside the triangle on this side and not upon it (told best near the middle, where the numbers are small).
  const both = [1, -1].map((side) => onto(plane, P[u[0]], P[v[0]], Q[u[1]], Q[v[1]], side)), step = Math.max(1, Math.floor(pairs.length / 9)), some = pairs.filter((_, i) => !(i % step));
  const [plain, turned] = both.map((g) => some.reduce((s, { e, o }) => s + plane.dist(P[e.a], plane.unit(apply(g, Q[o.a]))) + plane.dist(P[e.b], plane.unit(apply(g, Q[o.b]))), 0));
  // (far out the numbers err by up to a hundred-thousandth: a difference as small as that says nothing)
  if (Math.max(plain, turned) > 1e-3 && Math.min(plain, turned) < 0.1 * Math.max(plain, turned)) return both[plain < turned ? 0 : 1];
  let over = 0;
  for (const { e, o } of some) {
    const long = plane.dist(P[e.a], P[e.b]);
    if (!(long > 1e-9)) continue;
    const here = plane.line(P[e.a], P[e.b]), x = P[e.a][2], y = Q[o.a][2];
    over += (Math.sign(plane.off(P[beyond(tri, e)], here) * plane.off(apply(both[0], Q[beyond(tri, o)]), here)) * long) / (plane.kappa > 0 ? (x * y) ** 2 : 1);
  }
  return both[over < 0 ? 0 : 1];
}

/**
 * The triangles of a sheet whose parts lie side by side without having their points in common (the end of a funnel is a band of its own along the waist): of two points
 * that stand together and lie together in the pattern one is kept, and a point that lies on an edge is made a point of that edge.
 */
function stitched(plane, X, P, tri, near, pinch, cell) {
  const edges = borderOf(tri, P.length), glued = gluedOf(X, edges, near, pinch, cell), lone = edges.filter((e) => !glued.has(e));
  if (!lone.length) return tri;
  const at = (i) => [X[3 * i], X[3 * i + 1], X[3 * i + 2]], points = [...new Set(lone.flatMap((e) => [e.a, e.b]))], same = new Map(), split = new Map(), tall = near / NEAR, apart = (i, j) => Math.hypot(X[3 * i] - X[3 * j], X[3 * i + 1] - X[3 * j + 1], X[3 * i + 2] - X[3 * j + 2]);
  points.forEach((v, i) => { for (let j = 0; j < i; j++) { const u = points[j]; if (!same.has(u) && apart(u, v) < 1e-3 * tall && plane.dist(P[u], P[v]) < 1e-6) { same.set(v, u); break; } } });
  const as = (i) => same.get(i) ?? i, kept = points.filter((v) => !same.has(v));
  for (const e of lone) {
    const a = as(e.a), b = as(e.b), long = plane.dist(P[a], P[b]);
    if (!(long > 1e-5)) continue;
    const line = plane.line(P[a], P[b]), rod = [at(a), at(b)], on = kept.filter((v) => v !== a && v !== b && Math.abs(plane.off(P[v], line)) < 1e-5 && plane.dist(P[a], P[v]) + plane.dist(P[v], P[b]) < long + 1e-6 && fromLine(at(v), rod) < APART * tall && Math.min(plane.dist(P[a], P[v]), plane.dist(P[b], P[v])) > 1e-6);
    if (on.length) split.set(e.f, [...(split.get(e.f) || []), { k: e.k, on: on.sort((u, v) => plane.dist(P[a], P[u]) - plane.dist(P[a], P[v])) }]);
  }
  return same.size || split.size ? refined(plane, P, tri, split, as) : tri;
}

/** The triangles with points on their sides: `split`: triangle -> [{ k, on: the points on its side k in order }]; `as`: the number that a point goes by. */
function refined(plane, P, tri, split, as = (i) => i) {
  const out = [];
  for (let f = 0; f < tri.length / 3; f++) {
    const cuts = split.get(f), round = [0, 1, 2].flatMap((k) => [tri[3 * f + k], ...((cuts || []).find((c) => c.k === k)?.on || [])]).map(as);
    // (two of its corners may have become one point: it is a line then)
    if (!cuts) { if (round[0] !== round[1] && round[1] !== round[2] && round[2] !== round[0]) out.push(round[0], round[1], round[2]); continue; }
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
function cleaned(plane, { X, places: P, standard: S, tri, near }) {
  const n = P.length;
  let out = tri;
  if (plane.kappa > 0) {
    // (what lies so far out hangs together as one end or more: each goes as a whole, where all of it has next to no size on the figure)
    const M = tri.length / 3, up = Int32Array.from({ length: n }, (_, i) => i), find = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, ends = new Map(), out3 = (f) => S[tri[3 * f]][2] > TIP && S[tri[3 * f + 1]][2] > TIP && S[tri[3 * f + 2]][2] > TIP;
    const size = (a, b, c) => { const u = [0, 1, 2].map((k) => X[3 * b + k] - X[3 * a + k]), v = [0, 1, 2].map((k) => X[3 * c + k] - X[3 * a + k]); return Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; };
    const past = [];
    for (let f = 0; f < M; f++) if (out3(f)) { past.push(f); up[find(tri[3 * f])] = find(tri[3 * f + 1]); up[find(tri[3 * f + 2])] = find(tri[3 * f + 1]); }
    for (const f of past) { const e = find(tri[3 * f]); ends.set(e, (ends.get(e) || 0) + size(tri[3 * f], tri[3 * f + 1], tri[3 * f + 2])); }
    if (past.length) { out = []; for (let f = 0; f < M; f++) if (!(out3(f) && ends.get(find(tri[3 * f])) < 3e-3 * (near / NEAR) ** 2)) out.push(tri[3 * f], tri[3 * f + 1], tri[3 * f + 2]); }
  }
  const m = out.length / 3, beside = new Map(), key = (a, b) => (a < b ? a * n + b : b * n + a), gone = new Set(), thin = [];
  for (let f = 0; f < m; f++) for (let k = 0; k < 3; k++) { const e = key(out[3 * f + k], out[3 * f + (k + 1) % 3]), l = beside.get(e); if (l) l.push(f); else beside.set(e, [f]); }
  for (let f = 0; f < m; f++) { const [a, b, c] = [out[3 * f], out[3 * f + 1], out[3 * f + 2]], l = Math.max(plane.dist(P[a], P[b]), plane.dist(P[b], P[c]), plane.dist(P[c], P[a])); if (Math.abs(wayOf(plane, P[a], P[b], P[c])) < 1e-8 * l * l) thin.push(f); }
  for (const f of thin) {
    if (gone.has(f)) continue;
    const v = [out[3 * f], out[3 * f + 1], out[3 * f + 2]], long = [0, 1, 2].map((k) => plane.dist(P[v[k]], P[v[(k + 1) % 3]])), k = long.indexOf(Math.max(...long)), a = v[k], b = v[(k + 1) % 3], c = v[(k + 2) % 3], g = (beside.get(key(a, b)) || []).find((x) => x !== f && !gone.has(x) && !thin.includes(x));
    gone.add(f);
    if (g === undefined || a === b || b === c || c === a) continue;
    // (the one beyond, b a d, becomes b c d and c a d)
    const w = [out[3 * g], out[3 * g + 1], out[3 * g + 2]], d = w.find((x) => x !== a && x !== b), h = out.length / 3;
    gone.add(g);
    out.push(b, c, d, c, a, d);
    for (const [x, y, now] of [[b, c, h], [c, d, h], [d, b, h], [c, a, h + 1], [a, d, h + 1], [d, c, h + 1]]) { const e = key(x, y), l = (beside.get(e) || []).filter((q) => q !== f && q !== g); l.push(now); beside.set(e, l); }
  }
  if (!gone.size && out === tri) return tri;
  const kept = [];
  for (let f = 0; f < out.length / 3; f++) if (!gone.has(f)) kept.push(out[3 * f], out[3 * f + 1], out[3 * f + 2]);
  return kept;
}

/** So far apart, as a share of the figure's size, may two sides of a cut stand where each goes straight between points of its own. */
const APART = 0.012;

/**
 * The sheet with the two sides of each cut divided alike: a cut that one side has in other steps than the other (a donut's, a Klein bottle's, the crease beside a
 * cross-cap on a flat figure) cannot be glued edge by edge. From a place where a point of each stands to another such place, both are followed, equally far in the
 * pattern; and each is given the other's points. The rims of mirrors are glued to nothing, and stay as they are.
 */
function evened(plane, figure) {
  const { X, places: P, standard: S, tri, piece, near, rails, pinch, folded } = figure, n = P.length, edges = borderOf(tri, n), glued = gluedOf(X, edges, near, pinch, folded ? S : null), size = near / NEAR, rim = (i) => rails.some((r) => fromLine([X[3 * i], X[3 * i + 1], X[3 * i + 2]], r) < 1.5e-3 * size);
  const lone = new Set(edges.filter((e) => !glued.has(e) && !(rim(e.a) && rim(e.b)))), after = new Map(edges.map((e) => [e.a, e]));
  if (!lone.size) return figure;
  const long = (e) => plane.dist(P[e.a], P[e.b]), chains = [], done = new Set(), begins = new Set(lone);
  for (const e of lone) begins.delete(after.get(e.b));
  // (a cut that goes all round begins at a corner: where the most of its points stand together)
  const crowd = new Map(), idOf = sewn(X, new Set([...lone].flatMap((e) => [e.a, e.b])), 40 * near);
  for (const e of lone) crowd.set(idOf[e.a], (crowd.get(idOf[e.a]) || 0) + 1);
  for (const e0 of [...begins, ...[...lone].sort((e, o) => crowd.get(idOf[o.a]) - crowd.get(idOf[e.a]))]) { if (done.has(e0)) continue; const c = { edges: [], at: [0] }; for (let e = e0; e && lone.has(e) && !done.has(e); e = after.get(e.b)) { done.add(e); c.edges.push(e); c.at.push(c.at[c.at.length - 1] + long(e)); } c.points = [...c.edges.map((e) => e.a), c.edges[c.edges.length - 1].b]; c.long = c.at[c.at.length - 1]; chains.push(c); }
  // the edge of a chain on which the length t is, and how far along it; and where that stands
  const on = (c, t) => { let lo = 0, hi = c.at.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c.at[m] <= t) lo = m; else hi = m; } const d = c.at[lo + 1] - c.at[lo]; return [lo, d > 0 ? Math.max(0, Math.min(1, (t - c.at[lo]) / d)) : 0]; };
  const where = (c, t) => { const [k, f] = on(c, t), i = c.points[k], j = c.points[k + 1]; return [0, 1, 2].map((q) => X[3 * i + q] + f * (X[3 * j + q] - X[3 * i + q])); };
  // (where the figure bends sharply its steps are long, and go straight past each other's points by as much as a share of a step)
  const step = (c, t) => { const [k] = on(c, t), i = 3 * c.points[k], j = 3 * c.points[k + 1]; return Math.hypot(X[i] - X[j], X[i + 1] - X[j + 1], X[i + 2] - X[j + 2]); };
  const stands = new Map(), found = [];
  chains.forEach((c, u) => c.points.forEach((p, i) => { const l = stands.get(idOf[p]); if (l) l.push([u, i]); else stands.set(idOf[p], [[u, i]]); }));
  for (const l of stands.values()) for (const [u, i] of l) for (const [w, j] of l) for (const along of [false, true]) {
    // forward on the one, back on the other (or forward on both, where the two run the same way round): as far as another place where both have a point
    const c = chains[u], d = chains[w], t0 = c.at[i], s0 = d.at[j], most = Math.min(c.long - t0, along ? d.long - s0 : s0);
    if (!(most > 1e-6) || (u === w && along && s0 <= t0 + 1e-9)) continue;
    const steps = [...c.at.map((t) => t - t0), ...d.at.map((t) => (along ? t - s0 : s0 - t))].filter((t) => t > 1e-9 && t <= most + 1e-7).sort((x, y) => x - y);
    let good = 0;
    for (const t of steps) { const p = where(c, t0 + t), q = where(d, along ? s0 + t : s0 - t), off = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); if (off > APART * size && off > 0.25 * Math.max(step(c, t0 + t), step(d, along ? s0 + t : s0 - t))) break; if (off < 60 * near) good = t; }
    if (good > 1e-6 && !(u === w && (along ? t0 + good > s0 + 1e-6 : t0 < s0 && t0 + good > s0 - good + 1e-6))) found.push({ u, w, t0, s0, along, long: good });
  }
  if (!found.length) return figure;
  found.sort((x, y) => y.long - x.long);
  const taken = chains.map(() => []), free = (u, from, to) => taken[u].every(([x, y]) => to <= x + 1e-6 || from >= y - 1e-6), adds = chains.map(() => []), known = new Map(), out = { X: Array.from(X), P: P.slice(), S: S === P ? null : S.slice(), piece: piece && Array.from(piece), from: P.map((_, i) => i) };
  // a new point on the chain u at the length t, standing at x
  const put = (u, t, x) => { const c = chains[u], [k, f] = on(c, t), e = c.edges[k], i = out.P.length; out.X.push(...x); out.P.push(place(c, P, t)); out.S?.push(place(c, S, t)); out.piece?.push(piece[e.a]); out.from.push(f < 0.5 ? e.a : e.b); adds[u].push({ t, k, i }); return i; };
  const place = (c, A, t) => { const [k, f] = on(c, t), e = c.edges[k]; return plane.unit(partOf(plane, A[e.a], A[e.b], f)); };
  for (const { u, w, t0, s0, along, long: l } of found) {
    const from = along ? s0 : s0 - l, over = (t) => (along ? s0 + t : s0 - t);
    if (!free(u, t0, t0 + l) || !free(w, from, from + l)) continue;
    taken[u].push([t0, t0 + l]); taken[w].push([from, from + l]);
    // the points of both on the way, by how far along they are; two that are nearly one become one
    const c = chains[u], d = chains[w], a = c.at.map((t, k) => ({ t: t - t0, k })).filter(({ t }) => t > -1e-9 && t < l + 1e-9), b = d.at.map((s, k) => ({ t: along ? s - s0 : s0 - s, k })).filter(({ t }) => t > -1e-9 && t < l + 1e-9).sort((p, q) => p.t - q.t);
    const step = (list, i) => Math.min(...[list[i].t - (list[i - 1]?.t ?? -Infinity), (list[i + 1]?.t ?? Infinity) - list[i].t].filter((x) => x > 1e-9), Infinity), mate = new Map(), of = new Map();
    a.forEach((p, i) => { let m = 0; b.forEach((q, j) => { if (Math.abs(q.t - p.t) < Math.abs(b[m].t - p.t)) m = j; }); if (b.length && Math.abs(b[m].t - p.t) <= 0.15 * Math.min(step(a, i), step(b, m)) + 1e-7 && !of.has(m)) { mate.set(i, m); of.set(m, i); } });
    const pairs = [], stand = (p) => [X[3 * p], X[3 * p + 1], X[3 * p + 2]];
    a.forEach(({ t, k }, i) => {
      const p = c.points[k], x = stand(p);
      if (!mate.has(i)) { pairs.push([t, p, put(w, over(t), x)]); return; }
      const q = d.points[b[mate.get(i)].k];
      for (let v = 0; v < 3; v++) out.X[3 * q + v] = x[v];
      if (Math.abs(b[mate.get(i)].t - t) > 1e-9) { out.P[q] = place(d, P, over(t)); if (out.S) out.S[q] = place(d, S, over(t)); }
      pairs.push([t, p, q]);
    });
    b.forEach(({ t, k }, j) => { if (!of.has(j)) pairs.push([t, put(u, t0 + t, stand(d.points[k])), d.points[k]]); });
    pairs.sort((p, q) => p[0] - q[0]);
    for (let i = 0; i + 1 < pairs.length; i++) { const [, p, q] = pairs[i], [, r, z] = pairs[i + 1]; for (const [x, y, v, o] of [[p, r, q, z], [r, p, z, q], [q, z, p, r], [z, q, r, p]]) known.set(`${x},${y}`, [v, o]); }
  }
  const split = new Map();
  chains.forEach((c, u) => {
    for (const { k, i } of adds[u].sort((p, q) => p.t - q.t)) {
      const e = c.edges[k], l = split.get(e.f) || [], side = l.find((y) => y.k === e.k);
      if (side) side.on.push(i); else l.push({ k: e.k, on: [i] });
      split.set(e.f, l);
    }
  });
  return { ...figure, X: Float64Array.from(out.X), places: out.P, standard: out.S || out.P, piece: out.piece, tri: refined(plane, out.P, tri, split), first: out.from, known };
}
/** The place a share f of the way from a to b. */
const partOf = (plane, a, b, f) => { if (!plane.kappa) return mix(a, b, f); const d = plane.dist(a, b), g = plane.kappa > 0 ? Math.sinh : Math.sin, s = g(d); if (!(s > 1e-9)) return mix(a, b, f); const u = g(d * (1 - f)) / s, v = g(d * f) / s; return [u * a[0] + v * b[0], u * a[1] + v * b[1], u * a[2] + v * b[2]]; };

/** So far off, as a share of an edge's length, may a point lie where a motion puts it, and the motion still be the edge's own: a turn about its end, even a fortieth of a full one, moves it farther. */
const FITS = 0.06;
/** An edge as short as this tells no motion. */
const DOT = 2e-4;

/**
 * A border part by part: its edges in order, `pairs[i]` = { e, o } as `across` takes them, or null where nothing is glued. Edges one after another that one
 * motion carries over are a run. -> [{ at: [numbers of the edges], g }], g null for a run of edges that are not glued; the first and the last are one run where they fit.
 */
function runsOf(plane, tri, P, pairs, round) {
  const N = pairs.length, long = (i) => plane.dist(P[pairs[i].e.a], P[pairs[i].e.b]), runs = [];
  const off = (g, i) => { const { e, o } = pairs[i]; return plane.dist(P[e.a], plane.unit(apply(g, P[o.a]))) + plane.dist(P[e.b], plane.unit(apply(g, P[o.b]))); };
  const motion = (at) => { const step = Math.max(1, Math.floor(at.length / 5)); return across(plane, tri, P, P, at.filter((_, k) => !(k % step) || k === at.length - 1).map((i) => pairs[i]).filter(Boolean)); };
  let run = null;
  for (let i = 0; i < N; i++) {
    if (!pairs[i]) { if (run && !run.g && !run.unsure) run.at.push(i); else runs.push(run = { at: [i], g: null }); continue; }
    const l = long(i);
    // (an edge of no length says nothing: it goes with the one before it)
    if (l < DOT) { if (run && (run.g || run.unsure)) run.at.push(i); else runs.push(run = { at: [i], g: null, unsure: true }); continue; }
    if (run && run.unsure) { run.at.push(i); run.g = motion([i]); run.unsure = !run.g; continue; }
    if (run && run.g && off(run.g, i) < FITS * l) { run.at.push(i); run.g = motion(run.at) || run.g; continue; }
    const g = motion([i]);
    runs.push(run = { at: [i], g, unsure: !g });
  }
  if (round && runs.length > 1) {
    const a = runs[0], b = runs[runs.length - 1], first = a.at.find((i) => pairs[i] && long(i) >= DOT);
    if ((!a.g && !b.g && !a.unsure && !b.unsure) || (b.g && a.g && first !== undefined && off(b.g, first) < FITS * long(first)) || a.unsure) { a.at = [...b.at, ...a.at]; a.g = b.g && motion(a.at); a.unsure = false; runs.pop(); }
  }
  return runs.map(({ at, g }) => ({ at, g }));
}

/**
 * Of some triangles of the sheet, a mesh of its own in one frame: parts that hang together only through a glued edge are brought together over it, and the edge is
 * closed. `beside`: for each side (3 f + k) of each triangle the glued side as { a, b, f, k }, or undefined; beside.sides: all the sides where the sheet is cut. -> { X, P, S, from, tri, src (the triangle that each
 * was), at(f, i) (the number of the point i of the triangle f here), whole }
 */
function leafOf(plane, { X, places, standard, tri, folded }, beside, faces, first) {
  const n = X.length / 3, m = faces.length, up = new Map(faces.map((f) => [f, f])), find = (f) => { let r = f; while (up.get(r) !== r) r = up.get(r); while (up.get(f) !== r) { const g = up.get(f); up.set(f, r); f = g; } return r; }, had = new Map();
  // its parts: the triangles that hang together by their edges (two petals of a pillow have a corner in common, and are two)
  for (const f of faces) for (let k = 0; k < 3; k++) { const a = tri[3 * f + k], b = tri[3 * f + (k + 1) % 3], key = a < b ? a * n + b : b * n + a, g = had.get(key); if (g === undefined) had.set(key, f); else up.set(find(f), find(g)); }
  const between = new Map(), parts = new Map([[find(first), { P: I3, S: I3 }]]);
  for (const f of faces) for (let k = 0; k < 3; k++) {
    const o = beside.get(3 * f + k);
    if (!o || o.over || !up.has(o.f)) continue;
    const p = find(f), q = find(o.f);
    if (p === q) continue;
    const pair = { e: { a: tri[3 * f + k], b: tri[3 * f + (k + 1) % 3], f }, o }, l = between.get(p) || new Map();
    between.set(p, l);
    if (l.has(q)) l.get(q).push(pair); else l.set(q, [pair]);
  }
  for (const queue = [find(first)]; queue.length;) {
    const p = queue.shift(), at = parts.get(p);
    for (const [q, pairs] of between.get(p) || []) {
      if (parts.has(q)) continue;
      // (the longest stretch that one motion carries over: where a horn is thin an edge may have been glued to its neighbour's)
      let g = null, most = 0;
      for (const r of runsOf(plane, tri, places, pairs, false)) { const long = r.g ? r.at.reduce((s, i) => s + plane.dist(places[pairs[i].e.a], places[pairs[i].e.b]), 0) : 0; if (long > most) { most = long; g = r.g; } }
      const s = folded ? I3 : standard === places ? g : across(plane, tri, standard, standard, pairs);
      if (!g || !s) continue;
      parts.set(q, { P: mul(at.P, g), S: mul(at.S, s) }); queue.push(q);
    }
  }
  // its points once each: two along the cuts that lie together in the frame are one (and stand together on the figure, where the frame is not a cell's own)
  const cut = new Set();
  for (const x of beside.sides) { const f = Math.floor(x / 3), k = x % 3; if (up.has(f)) { cut.add(tri[x]); cut.add(tri[3 * f + (k + 1) % 3]); } }
  const id = folded ? null : sewn(X, cut, beside.near), together = new Map(), number = new Map(), out = { X: [], P: [], S: [], from: [], tri: [], src: [], whole: new Set(faces.map(find)).size === parts.size };
  const cellOf = (S) => { const [x, y] = plane.flat(S); return [Math.round(x * 4096), Math.round(y * 4096)]; };
  out.at = (f, i) => {
    const p = find(f), key = p * n + i, known = number.get(key);
    if (known !== undefined) return known;
    const M = parts.get(p), S = plane.unit(apply(M.S, standard[i])), P = standard === places ? S : plane.unit(apply(M.P, places[i]));
    let k;
    if (cut.has(i)) {
      if (id) k = (together.get(id[i]) || []).find((j) => plane.dist(out.S[j], S) < 1e-4);
      else { const [x, y] = cellOf(S); for (let u = -1; u <= 1 && k === undefined; u++) for (let v = -1; v <= 1 && k === undefined; v++) k = (together.get(`${x + u},${y + v}`) || []).find((j) => plane.dist(out.S[j], S) < 1e-6); }
    }
    if (k === undefined) {
      k = out.X.length; out.X.push([X[3 * i], X[3 * i + 1], X[3 * i + 2]]); out.S.push(S); out.P.push(P); out.from.push(i);
      if (cut.has(i)) { const key = id ? id[i] : cellOf(S).join(), l = together.get(key); if (l) l.push(k); else together.set(key, [k]); }
    }
    number.set(key, k);
    return k;
  };
  for (const f of faces) { if (!parts.has(find(f))) continue; const [a, b, c] = [0, 1, 2].map((k) => out.at(f, tri[3 * f + k])); if (a !== b && b !== c && a !== c) { out.tri.push(a, b, c); out.src.push(f); } }
  return out;
}

/** The border of a leaf as one round of its points: of the largest of its parts, where the end of a funnel is a part of its own. null where that part is no disc. */
function roundOf(tri, n) {
  const up = Int32Array.from({ length: n }, (_, i) => i), find = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, size = new Map(), next = new Map();
  for (let t = 0; t < tri.length; t += 3) { const a = find(tri[t]); up[find(tri[t + 1])] = a; up[find(tri[t + 2])] = a; }
  for (let t = 0; t < tri.length; t += 3) { const p = find(tri[t]); size.set(p, (size.get(p) || 0) + 1); }
  const main = [...size].reduce((a, b) => (b[1] > a[1] ? b : a))[0], edges = borderOf(tri, n).filter((e) => find(e.a) === main);
  for (const { a, b } of edges) { if (next.has(a)) return null; next.set(a, b); }
  if (!edges.length) return null;
  const out = [];
  for (let i = edges[0].a; ;) { out.push(i); i = next.get(i); if (i === undefined) return null; if (i === out[0]) break; if (out.length > edges.length) return null; }
  return out.length === edges.length ? out : null;
}

/** So near to a corner, as a share of the edge, a line that is cut along goes through the corner: it is moved there, and no sliver is left. */
const SNAP = 0.16;

/** A leaf with a point of its own at the place s of its standard frame: a corner that is there, or one moved there, or a new one. -> its number */
function pointAt(plane, L, s) {
  const { S, tri, X, P } = L;
  let best = null;
  for (let t = 0; t < tri.length; t += 3) {
    const v = [S[tri[t]], S[tri[t + 1]], S[tri[t + 2]]];
    // (s as a sum of the three corners' vectors: all of one sign inside)
    const c = [0, 1, 2].map((k) => { const p = v[(k + 1) % 3], q = v[(k + 2) % 3]; return s[0] * (p[1] * q[2] - p[2] * q[1]) + s[1] * (p[2] * q[0] - p[0] * q[2]) + s[2] * (p[0] * q[1] - p[1] * q[0]); }), sum = c[0] + c[1] + c[2];
    if (!(Math.abs(sum) > 1e-14)) continue;
    const w = c.map((x) => x / sum), least = Math.min(...w);
    if (!best || least > best.least) best = { least, w, t };
  }
  if (!best || best.least < -0.05) return -1;
  const { w, t } = best, blend = (A) => [0, 1, 2].map((k) => w[0] * A[tri[t]][k] + w[1] * A[tri[t + 1]][k] + w[2] * A[tri[t + 2]][k]), k = w.indexOf(Math.max(...w));
  const x = blend(X), p = plane.unit(blend(P));
  if (w[k] > 0.6 && !L.fixed?.has(tri[t + k])) { const i = tri[t + k]; X[i] = x; P[i] = p; S[i] = s; return i; }
  const i = X.length, [a, b, c] = [tri[t], tri[t + 1], tri[t + 2]];
  X.push(x); P.push(p); S.push(s); L.from.push(-1);
  tri.splice(t, 3, a, b, i, b, c, i, c, a, i);
  return i;
}

/** A leaf cut along the straight way (in its standard frame) from its point `pole` as far as it goes through its point `aim`: no triangle has points on both sides of it. -> the points on it */
function cutAlong(plane, L, pole, aim) {
  const { S, X, P, from } = L, flat = L.flat ?? plane, line = flat.line(S[pole], S[aim]), T = flat.toOrigin(S[pole]), way = apply(T, S[aim]), on = new Set([pole]);
  // how far each point is off the way, and how far along it (both are sums over a vector's numbers, so between two points they go straight)
  const d = S.map((p) => { const v = flat.off(p, line); return Math.abs(v) < 1e-9 ? 0 : v; }), along = S.map((p) => { const q = apply(T, p); return q[0] * way[0] + q[1] * way[1]; });
  d[pole] = d[aim] = 0;
  const crossing = (a, b) => { if (!(d[a] * d[b] < 0)) return -1; const s = d[a] / (d[a] - d[b]); return along[a] + s * (along[b] - along[a]) > 0 ? s : -1; };
  // corners that are nearly on it are moved onto it, each along the edge that crosses it nearest to it
  const nearest = new Map();
  for (let t = 0; t < L.tri.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = L.tri[t + k], b = L.tri[t + (k + 1) % 3], s = crossing(a, b);
    if (d[a] === 0 && along[a] > 0) on.add(a);
    if (s < 0) continue;
    for (const [i, j, x] of [[a, b, s], [b, a, 1 - s]]) if (x < SNAP && !L.fixed.has(i) && (!nearest.has(i) || nearest.get(i).x > x)) nearest.set(i, { x, j });
  }
  const about = new Map([...nearest.keys()].map((i) => [i, []]));
  for (let t = 0; t < L.tri.length; t += 3) for (let k = 0; k < 3; k++) about.get(L.tri[t + k])?.push(L.tri[t + (k + 1) % 3], L.tri[t + (k + 2) % 3]);
  for (const [i, { x, j }] of nearest) {
    // (one that is on the border stays on it: it is moved along a border edge alone. And none is moved past the line between two of its neighbours: that triangle would be turned over)
    if ((L.edge.has(i) && !L.edge.has(j)) || d[j] === 0) continue;
    const p = plane.unit(mix(P[i], P[j], x)), u = about.get(i);
    let over = false;
    for (let k = 0; k < u.length && !over; k += 2) over = wayOf(plane, P[i], P[u[k]], P[u[k + 1]]) * wayOf(plane, p, P[u[k]], P[u[k + 1]]) < 0;
    if (over) continue;
    X[i] = mix(X[i], X[j], x); P[i] = p; S[i] = flat.unit(mix(S[i], S[j], x)); along[i] += x * (along[j] - along[i]); d[i] = 0; on.add(i); L.fixed.add(i);
  }
  const made = new Map(), out = [];
  const between = (a, b) => {
    const key = a < b ? `${a},${b}` : `${b},${a}`, had = made.get(key);
    if (had !== undefined) return had;
    const s = d[a] / (d[a] - d[b]), i = X.length;
    X.push(mix(X[a], X[b], s)); P.push(plane.unit(mix(P[a], P[b], s))); S.push(flat.unit(mix(S[a], S[b], s))); from.push(-1); d.push(0); along.push(along[a] + s * (along[b] - along[a])); on.add(i); L.fixed.add(i);
    if (L.edge.has(a) && L.edge.has(b)) L.edge.add(i);
    made.set(key, i);
    return i;
  };
  const gap = (p, q) => flat.dist(S[p], S[q]);
  for (let t = 0; t < L.tri.length; t += 3) {
    const v = [L.tri[t], L.tri[t + 1], L.tri[t + 2]], crossed = [0, 1, 2].filter((k) => crossing(v[k], v[(k + 1) % 3]) >= 0);
    if (!crossed.length) { out.push(...v); continue; }
    if (crossed.length === 1) {
      // from the corner that is on it to the side across (and where the way begins or ends inside a triangle, the side it leaves by is cut in two all the same: its neighbour has it so)
      const k = crossed[0], a = v[k], b = v[(k + 1) % 3], c = v[(k + 2) % 3], i = between(a, b);
      out.push(a, i, c, i, b, c);
      continue;
    }
    const k = [0, 1, 2].find((x) => !crossed.includes(x)), a = v[k], b = v[(k + 1) % 3], c = v[(k + 2) % 3], i = between(b, c), j = between(c, a);
    // (the four-sided part along its shorter way across)
    if (gap(a, i) < gap(b, j)) out.push(a, b, i, a, i, j, j, i, c); else out.push(a, b, j, b, i, j, j, i, c);
  }
  L.tri = out;
  return on;
}

/**
 * The petal that each triangle of a front is of, once it is cut from its middle to every end: what still hangs together with the seam, `seams[k]` (its edges, as
 * a · points + b). A sliver between two cuts hangs together with none, and goes with a triangle beside it.
 */
function petalsOf(plane, L, pole, aims, lines, seams) {
  const { tri, X } = L, n = X.length, m = tri.length / 3, out = new Int32Array(m).fill(-1), beside = new Map(), queue = [], cut = (a, b) => lines.some((l) => l.has(a) && l.has(b));
  for (let f = 0; f < m; f++) for (let k = 0; k < 3; k++) {
    const a = tri[3 * f + k], b = tri[3 * f + (k + 1) % 3], key = a < b ? a * n + b : b * n + a, l = beside.get(key);
    if (l) l.push(f); else beside.set(key, [f]);
    const s = seams.findIndex((edges) => edges.has(a * n + b));
    if (s >= 0 && out[f] < 0) { out[f] = s; queue.push(f); }
  }
  const spread = (past) => {
    for (let q = 0; q < queue.length; q++) {
      const f = queue[q];
      for (let k = 0; k < 3; k++) {
        const a = tri[3 * f + k], b = tri[3 * f + (k + 1) % 3];
        if (!past && cut(a, b)) continue;
        for (const g of beside.get(a < b ? a * n + b : b * n + a)) if (out[g] < 0) { out[g] = out[f]; queue.push(g); }
      }
    }
  };
  spread(false);
  spread(true);
  return out;
}

/** Why the last figure asked was not cut into petals: for a test to say. */
export const why = { last: '' };
const no = (reason) => { why.last = reason; return null; };

/** Which way round three places run, as twice the size of their triangle: seen from the first of them, so that it is told far out in the plane too, where the numbers are large. */
export function wayOf(plane, a, b, c) { const T = plane.toOrigin(a), p = apply(T, b), q = apply(T, c); return p[0] * q[1] - p[1] * q[0]; }

/** The triangles of the front and of the back: by the pieces that the sheet was made of, each of which is on one side; or by where each triangle stands. null where there are no two such sides. */
function sidesOfEye(plane, { X, standard, tri, piece, folded }, tall) {
  const m = tri.length / 3, high = new Float64Array(m), flat = 2e-3 * tall, split = (front) => { const out = [[], []]; for (let f = 0; f < m; f++) out[front(f) ? 0 : 1].push(f); return out[0].length && out[1].length ? out : null; };
  for (let f = 0; f < m; f++) high[f] = (X[3 * tri[3 * f] + 2] + X[3 * tri[3 * f + 1] + 2] + X[3 * tri[3 * f + 2] + 2]) / 3;
  // (of a cell and its mirror images the cell is the back, though its end at a mirror with corners may stand forward. In the cell's own frame the images' triangles run the other way round)
  if (folded) {
    const way = new Float64Array(m);
    let cell = 0;
    for (let f = 0; f < m; f++) {
      way[f] = wayOf(plane, standard[tri[3 * f]], standard[tri[3 * f + 1]], standard[tri[3 * f + 2]]);
      if ([0, 1, 2].every((k) => piece[tri[3 * f + k]] === 0)) cell += way[f];
    }
    return split((f) => way[f] * cell < 0 || (way[f] === 0 && high[f] > 0));
  }
  if (piece) {
    const by = new Map();
    // (a point of a crease is counted to one of its two pieces: a triangle with points of two of them goes by where it stands)
    for (let f = 0; f < m; f++) { const p = piece[tri[3 * f]], v = by.get(p) || [0, 0]; if (p !== piece[tri[3 * f + 1]] || p !== piece[tri[3 * f + 2]]) continue; v[high[f] > 0 ? 0 : 1] += Math.abs(high[f]); by.set(p, v); }
    if (by.size > 1 && [...by.values()].every(([a, b]) => Math.min(a, b) < 0.35 * (a + b))) return split((f) => { const [p, q, r] = [0, 1, 2].map((k) => piece[tri[3 * f + k]]), [a, b] = by.get(p); return p === q && q === r ? a > b : high[f] > 0; });
  }
  for (let f = 0; f < m; f++) { const z = [0, 1, 2].map((k) => X[3 * tri[3 * f + k] + 2]); if (Math.max(...z) > flat && Math.min(...z) < -flat) return null; }
  return split((f) => high[f] > 0);
}

/** Whether two layouts of the same points are the same but for a motion: told by points that lie not far out in either. */
function alike(plane, P, S) {
  const near = P.map((_, i) => i).filter((i) => P[i][2] < 60 && S[i][2] < 60), step = Math.max(1, Math.floor(near.length / 40)), some = near.filter((_, k) => !(k % step));
  if (some.length < 8) return false;
  for (const i of some) for (const j of some) { const d = plane.dist(S[i], S[j]); if (Math.abs(plane.dist(P[i], P[j]) - d) > 1e-5 * (1 + d)) return false; }
  return true;
}

/** The triangle that the axis of the eye goes through, of those that stand higher than `least`; −1 where it meets none. */
function overAxis(X, tri, least) {
  for (let t = 0; t < tri.length; t += 3) {
    const a = 3 * tri[t], b = 3 * tri[t + 1], c = 3 * tri[t + 2];
    if (X[a + 2] < least || X[b + 2] < least || X[c + 2] < least) continue;
    const u = X[a] * X[b + 1] - X[a + 1] * X[b], v = X[b] * X[c + 1] - X[b + 1] * X[c], w = X[c] * X[a + 1] - X[c + 1] * X[a];
    if ((u >= 0 && v >= 0 && w >= 0) || (u <= 0 && v <= 0 && w <= 0)) return t / 3;
  }
  return -1;
}

/** The cut of a figure with a front and a back: the whole back and the front's petals about it; null where the figure is of another kind. */
function* petals(plane, figure) {
  const { near, pinch } = figure;
  let { X, tri } = figure, n0 = X.length / 3, low = 0, high = 0;
  for (let i = 2; i < X.length; i += 3) { low = Math.min(low, X[i]); high = Math.max(high, X[i]); }
  const tall = high - low;
  if (!(low < -0.12 * tall && high > 0.12 * tall)) return no('one leaf');
  let two = sidesOfEye(plane, figure, tall);
  yield;
  if (!two) {
    // (one sheet all round: it is cut in two first. Not a band, which the axis of the eye goes through the hole of: it has no middle to be cut from, and opens as it is)
    if (overAxis(X, tri, 0.3 * high) < 0) return no('no middle');
    const cuts = borderOf(tri, n0), half = yield* halved(plane, figure, cuts, gluedOf(X, cuts, near, pinch, figure.folded ? figure.standard : null, figure.known), tall);
    if (!half) return no('no front and back');
    ({ X, tri } = figure = half); n0 = X.length / 3; two = sidesOfEye(plane, figure, tall);
    yield;
    if (!two) return no('no front and back');
  }
  const [front, back] = two, isFront = new Uint8Array(tri.length / 3);
  for (const f of front) isFront[f] = 1;
  // what lies beside each triangle where the sheet is cut
  const beside = new Map(), cuts = borderOf(tri, n0), glued = gluedOf(X, cuts, near, pinch, figure.folded ? figure.standard : null, figure.known);
  for (const [e, o] of glued) beside.set(3 * e.f + e.k, o);
  yield;
  beside.near = near; beside.sides = cuts.map((e) => 3 * e.f + e.k);
  // the middle of the back: where the axis of the eye comes out of it
  let floor = back[0], most = -Infinity;
  for (const f of back) { const [x, y, z] = [0, 1, 2].map((c) => (X[3 * tri[3 * f] + c] + X[3 * tri[3 * f + 1] + c] + X[3 * tri[3 * f + 2] + c]) / 3), v = -z - 2 * Math.hypot(x, y); if (v > most) { most = v; floor = f; } }
  const B = leafOf(plane, figure, beside, back, floor);
  yield;
  const A = leafOf(plane, figure, beside, front, front[0]);
  yield;
  if (!A.whole || !B.whole) return no(`in parts: front ${A.whole}, back ${B.whole}`);
  // (each about its own middle: far out the numbers are large, and a motion told by them is none. And where no Length and no Twist has changed the tile, as the cell
  // itself has it: a piece far from the middle comes by a long way of motions, and has lost digits)
  for (const L of [A, B]) if (figure.folded && alike(plane, L.P, L.S)) L.P = L.S.slice();
  for (const L of [A, B]) { const C = plane.toOrigin(middleOfPlaces(plane, L.P)); L.P = L.P.map((p) => plane.unit(apply(C, p))); }
  const ring = roundOf(A.tri, A.X.length);
  if (!ring) return no('the front is no disc');
  // the sheet's own edges between the front and the back
  const sheetEdge = new Map();
  for (let f = 0; f < isFront.length; f++) if (!isFront[f]) for (let k = 0; k < 3; k++) sheetEdge.set(tri[3 * f + k] * n0 + tri[3 * f + (k + 1) % 3], f);
  // round the front: which of its edges are seams, and the motion that brings the front beside the back over each. (Back and front as one list of triangles.)
  const k0 = B.X.length, F0 = B.tri.length / 3, both = [...B.tri, ...A.tri.map((i) => i + k0)], bothP = [...B.P, ...A.P], backAt = new Map(B.src.map((f, t) => [f, t]));
  const N = ring.length, own = new Map(borderOf(A.tri, A.X.length).map((e) => [e.a, e])), ringSide = new Map(ring.map((a, i) => { const { f, k } = own.get(a); return [a * n0 + ring[(i + 1) % N], 3 * A.src[f] + k]; }));
  const seam = ring.map((a, i) => {
    const b = ring[(i + 1) % N], { f, k } = own.get(a), f0 = A.src[f], i0 = tri[3 * f0 + k], j0 = tri[3 * f0 + (k + 1) % 3], o = beside.get(3 * f0 + k), direct = sheetEdge.get(j0 * n0 + i0);
    const e = o ? (isFront[o.f] ? null : o) : direct === undefined ? null : { a: i0, b: j0, f: direct };
    return e && backAt.has(e.f) ? { e: { a: B.at(e.f, e.a), b: B.at(e.f, e.b), f: backAt.get(e.f) }, o: { a: a + k0, b: b + k0, f: f + F0 } } : null;
  });
  yield;
  const runs = runsOf(plane, both, bothP, seam, true).map((r) => ({ ...r, end: !r.g }));
  yield;
  const seams = runs.filter((r) => !r.end);
  if (seams.length < 2) return no(`seams: ${seams.length}`);
  // the ends, between each seam and the next: a tip, or the foremost point of a rim
  const aims = [];
  runs.forEach((r, i) => {
    if (r.end) return;
    const after = runs[(i + 1) % runs.length];
    if (!after.end) { aims.push({ point: ring[after.at[0]], tip: true }); return; }
    const pts = [...after.at.map((k) => ring[k]), ring[(after.at[after.at.length - 1] + 1) % N]];
    let best = pts[0], top = -Infinity;
    // (of two that stand equally far to the front the one nearer the middle of the rim)
    pts.forEach((p, k) => { const v = A.X[p][2] - 1e-4 * tall * Math.abs(k / (pts.length - 1) - 0.5); if (v > top) { top = v; best = p; } });
    aims.push({ point: best, tip: false });
  });
  if (figure.halves) { A.S = yield* roundChart(plane, A, ring, aims.map(({ point }) => ring.indexOf(point))); A.flat = PLANES[0]; yield; }
  // the middle of the front: over the middle of the back
  A.fixed = new Set(ring); A.edge = new Set(ring);
  let pole = -1, least = Infinity;
  const tops = A.X.map((x, i) => i).filter((i) => A.X[i][2] > 0.3 * high);
  for (const i of tops) { const v = Math.hypot(A.X[i][0], A.X[i][1]) - 1e-3 * A.X[i][2]; if (v < least) { least = v; pole = i; } }
  if (pole < 0 || A.edge.has(pole)) return no('no middle');
  if (least > 0.004 * tall) {
    // (between its points: in the triangle that the axis goes through)
    let s = null;
    for (let t = 0; t < A.tri.length && !s; t += 3) {
      const [a, b, c] = [A.tri[t], A.tri[t + 1], A.tri[t + 2]], [p, q, r] = [A.X[a], A.X[b], A.X[c]];
      if (p[2] + q[2] + r[2] < high) continue;
      const D = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
      if (Math.abs(D) < 1e-12) continue;
      const u = ((q[0]) * (r[1]) - (q[1]) * (r[0])) / D, v = ((r[0]) * (p[1]) - (r[1]) * (p[0])) / D, w = 1 - u - v;
      if (u >= -1e-9 && v >= -1e-9 && w >= -1e-9) s = (A.flat ?? plane).unit([0, 1, 2].map((k) => u * A.S[a][k] + v * A.S[b][k] + w * A.S[c][k]));
    }
    if (s) { const i = pointAt(plane, A, s); if (i >= 0) pole = i; }
  }
  A.fixed.add(pole);
  const lines = [];
  for (const { point } of aims) { lines.push(cutAlong(plane, A, pole, point)); yield; }
  const K = seams.length, petal = petalsOf(plane, A, pole, aims, lines, seams.map((r) => new Set(r.at.map((i) => ring[i] * A.X.length + ring[(i + 1) % N]))));
  yield;
  const out = { closed: [], places: [], tri: [], from: [] }, put = (x, p, i) => { out.closed.push(...x); out.places.push(p); out.from.push(i); return out.places.length - 1; };
  B.X.forEach((x, i) => put(x, B.P[i], B.from[i]));
  for (const i of B.tri) out.tri.push(i);
  // (the points of a seam are the back's own)
  const g = seams.map((r) => r.g), sewnTo = seams.map(() => new Map());
  seams.forEach((r, k) => { for (const i of r.at) if (seam[i]) { sewnTo[k].set(ring[i], seam[i].e.a); sewnTo[k].set(ring[(i + 1) % N], seam[i].e.b); } });
  const wayRound = (L) => { let sum = 0; for (let t = 0; t < L.tri.length; t += 3) if (L.P[L.tri[t]][2] < 30) sum += wayOf(plane, L.P[L.tri[t]], L.P[L.tri[t + 1]], L.P[L.tri[t + 2]]); return Math.sign(sum) || 1; }, facing = wayRound(A) * wayRound(B);
  const number = seams.map(() => new Map()), corners = [], F1 = out.tri.length / 3;   // (corners: of each triangle of the front as it is in the tile, its points in the leaf)
  for (let t = 0; t < A.tri.length; t += 3) {
    const v = [A.tri[t], A.tri[t + 1], A.tri[t + 2]], k = petal[t / 3];
    const [a, b, c] = v.map((i) => {
      if (sewnTo[k].has(i)) return sewnTo[k].get(i);
      if (!number[k].has(i)) number[k].set(i, put(A.X[i], plane.unit(apply(g[k], A.P[i])), A.from[i]));
      return number[k].get(i);
    });
    // (over a cross-cap the sheet comes back turned over, and in a cell's own frame the front is a mirror image: in the tile all triangles run one way round)
    if (det(g[k]) * facing > 0) { out.tri.push(a, b, c); corners.push(v); } else { out.tri.push(a, c, b); corners.push([v[0], v[2], v[1]]); }
  }
  // What is glued to what round the tile: along the front's cuts the same edge of the leaf in the petal beside, and everywhere else what the sheet had glued there.
  // (Known from the cut, and not found again by what stands together: at the end of a horn all of it does.)
  yield;
  const about = new Map(), leaf = new Map(), ofBack = new Map(), swap = (e) => ({ ...e, a: e.b, b: e.a }), pairOf = (u, w) => (u < w ? u * A.X.length + w : w * A.X.length + u), cutUp = [];
  for (const e of borderOf(out.tri, out.places.length)) {
    if (e.f < F1) { ofBack.set(3 * B.src[e.f] + e.k, e); continue; }
    e.u = corners[e.f - F1][e.k]; e.w = corners[e.f - F1][(e.k + 1) % 3];
    const key = pairOf(e.u, e.w), l = leaf.get(key);
    if (l) l.push(e); else leaf.set(key, [e]);
    cutUp.push(e);
  }
  // (where a side of the sheet is on the tile now, its ends in the order asked)
  const onTile = (o) => {
    if (!isFront[o.f]) { const e = ofBack.get(3 * o.f + o.k); return e && (e.a === B.at(o.f, o.a) ? e : swap(e)); }
    const u = A.at(o.f, o.a), e = (leaf.get(pairOf(u, A.at(o.f, o.b))) || [])[0];
    return e && (e.u === u ? e : swap(e));
  };
  const tell = (e, o) => { if (o) about.set(3 * e.f + e.k, o); };
  for (const [side, e] of ofBack) { const o = beside.get(side); if (o) tell(e, onTile(o)); }
  for (const e of cutUp) {
    const l = leaf.get(pairOf(e.u, e.w));
    if (l.length === 2) { const o = l[l[0] === e ? 1 : 0]; tell(e, o.u === e.u ? o : swap(o)); continue; }
    const straight = ringSide.get(e.u * n0 + e.w), side = straight ?? ringSide.get(e.w * n0 + e.u), o = side === undefined ? undefined : beside.get(side);
    if (o) tell(e, onTile(straight === undefined ? swap(o) : o));
  }
  // (the back's triangle at its middle, among the triangles as they are now)
  let root = 0, best = Infinity;
  for (let t = 0; t < B.tri.length; t += 3) { let x = 0, y = 0; for (let k = 0; k < 3; k++) { x += B.X[B.tri[t + k]][0] / 3; y += B.X[B.tri[t + k]][1] / 3; } const z = B.X[B.tri[t]][2], v = Math.hypot(x, y) - 0.02 * Math.abs(z); if (z < 0 && v < best) { best = v; root = t / 3; } }
  why.last = '';
  return { ...out, root, about, petals: K, first: figure.first, aims: aims.length, lines, runs: runs.map((r) => [r.end ? 'end' : 'seam', r.at.length]) };
}

/** The sheet as the figure has it cut: for a plate, a hat, a donut, a band. */
function asCut(plane, { X, places, tri, first }) {
  // the middle: of the places, weighed by how much of the figure lies about each
  const n = places.length, w = new Float64Array(n);
  for (let t = 0; t < tri.length; t += 3) {
    const [a, b, c] = [3 * tri[t], 3 * tri[t + 1], 3 * tri[t + 2]], ux = X[b] - X[a], uy = X[b + 1] - X[a + 1], uz = X[b + 2] - X[a + 2], vx = X[c] - X[a], vy = X[c + 1] - X[a + 1], vz = X[c + 2] - X[a + 2], area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    for (let k = 0; k < 3; k++) w[tri[t + k]] += area;
  }
  return { closed: Array.from(X), places: places.slice(), tri: Array.from(tri), from: places.map((_, i) => i), first, root: -1, petals: 0, weights: w };
}

/** The middle of the smallest disc that holds the places, near enough (Badoiu and Clarkson: a step toward the farthest, shorter each time). */
export function middleOfPlaces(plane, places) {
  let c = places[0].slice();
  for (const p of places) for (let k = 0; k < 3; k++) c[k] += p[k];
  c = plane.unit(c);
  for (let k = 1; k <= 80; k++) {
    let far = null, most = -1;
    for (const p of places) { const d = plane.dist(c, p); if (d > most) { most = d; far = p; } }
    if (!(most > 1e-9)) break;
    const t = 1 / (k + 1);
    if (!plane.kappa) c = mix(c, far, t);
    else { const f = plane.kappa > 0 ? Math.sinh : Math.sin, a = f(most * (1 - t)), b = f(most * t); c = plane.unit([a * c[0] + b * far[0], a * c[1] + b * far[1], a * c[2] + b * far[2]]); }
  }
  return c;
}

/** The glued sides and the mirrors of the open sheet: each stretch of its border, and the motion over it. */
function sidesOf(plane, sheet, { near, rails, pinch, known }) {
  const { closed, places, tri } = sheet, edges = borderOf(tri, places.length), found = sheet.about ? null : gluedOf(closed, edges, near, pinch, null, known), about = new Map(edges.map((e) => [e, sheet.about ? sheet.about.get(3 * e.f + e.k) : found.get(e)]).filter(([, o]) => o)), next = new Map(edges.map((e) => [e.a, e]));
  const long = (e) => plane.dist(places[e.a], places[e.b]), sum = (list) => list.reduce((s, e) => s + long(e), 0), c = middleOfPlaces(plane, places);
  // (two motions are one where they carry three places of the tile alike)
  const three = [c, places[edges[0].a], places[edges[Math.floor(edges.length / 3)].a], places[edges[Math.floor((2 * edges.length) / 3)].a]], same = (g, h) => three.every((p) => plane.dist(plane.unit(apply(g, p)), plane.unit(apply(h, p))) < 2e-3);
  const sides = [], mirrors = [], border = [], done = new Set(), over = [], along = [];
  // (which points are one on the closed figure, and whether the sheet comes back turned over there: the triangle beside then runs the same way along the edge)
  for (const [e, o] of about) { const same3 = [0, 1, 2].some((k) => tri[3 * o.f + k] === o.a && tri[3 * o.f + (k + 1) % 3] === o.b), list = same3 ? over : along; list.push([e.a, o.a], [e.b, o.b]); }
  const note = (list, g, own) => { let i = list.findIndex((s) => same(s.g, g)); if (i < 0) { i = list.length; list.push({ g, edges: 0, length: 0 }); } list[i].edges += own.length; list[i].length += sum(own); return i; };
  for (const first of edges) {
    if (done.has(first)) continue;
    const loop = [];
    for (let e = first; e && !done.has(e); e = next.get(e.b)) { done.add(e); loop.push(e); }
    for (const { at, g } of runsOf(plane, tri, places, loop.map((e) => (about.has(e) ? { e, o: about.get(e) } : null)), loop[loop.length - 1].b === first.a)) {
      const own = at.map((i) => loop[i]);
      if (g) { border.push({ from: own[0].a, to: own[own.length - 1].b, side: note(sides, g, own), mirror: -1, edges: own }); continue; }
      // what is glued to nothing: along a mirror's rim, line by line, or an end
      const isRim = (e) => rails.some((r) => fromLine([closed[3 * e.a], closed[3 * e.a + 1], closed[3 * e.a + 2]], r) + fromLine([closed[3 * e.b], closed[3 * e.b + 1], closed[3 * e.b + 2]], r) < 3e-3 * (near / NEAR));
      let line = null;
      for (const e of own) {
        const rim = isRim(e), last = border[border.length - 1], l = long(e);
        if (line && last === line && rim === line.rim && (!rim || l < 1e-6 || Math.abs(plane.off(places[e.b], line.l)) < FITS * l)) { line.edges.push(e); line.to = e.b; if (rim && (plane.kappa >= 0 || plane.dist(places[line.from], places[e.b]) < Math.PI / 2)) line.l = plane.line(places[line.from], places[e.b]); continue; }
        border.push(line = { from: e.a, to: e.b, side: -1, mirror: -1, rim, edges: [e], l: rim && l > 1e-6 ? plane.line(places[e.a], places[e.b]) : [0, 0, 0] });
      }
    }
  }
  // (a loop may have begun in the middle of a mirror)
  // (on the sphere it may go half round, or all round: its line is told by the point of it that stands the most across from where it begins)
  const across = (r) => (plane.kappa < 0 ? r.edges.map((e) => places[e.b]).reduce((m, p) => (Math.abs(plane.dot(places[r.from], p)) < Math.abs(plane.dot(places[r.from], m)) ? p : m)) : places[r.to]);
  for (const r of border) if (r.rim) { const a = places[r.from], b = across(r); if (plane.dist(a, b) > 1e-6) r.mirror = note(mirrors, onto(plane, a, b, a, b, -1), r.edges); }
  return { sides, mirrors, border: border.map(({ from, to, side, mirror, edges: own }) => ({ from, to, side, mirror, length: sum(own), points: [own[0].a, ...own.map((e) => e.b)] })), over, along };
}

export function* openSheet({ plane, pos, places, standard = places, tri, fade = null, rails = [], pinch = [], piece = null, folded = false }) {
  let far = 0;
  for (let i = 0; i < pos.length; i++) far = Math.max(far, Math.abs(pos[i]));
  const near = NEAR * far;
  let figure = { X: pos, places, standard, tri: Array.from(tri), near, piece, rails, pinch, folded };
  figure.tri = cleaned(plane, figure);
  yield;
  figure.tri = stitched(plane, pos, places, figure.tri, near, pinch, folded ? standard : null);
  yield;
  figure = evened(plane, figure);
  yield;
  figure.tri = cleaned(plane, figure);
  yield;
  let sheet = (yield* petals(plane, figure)) || asCut(plane, figure);
  yield;
  let found = sidesOf(plane, sheet, figure);
  yield;
  // (a cut that goes over from one piece of the sheet to another is not straight yet)
  const straight = sheet.petals ? yield* straightened(plane, sheet, found) : null;
  if (straight) { sheet = straight; found = sidesOf(plane, sheet, figure); yield; }
  const n = sheet.places.length;
  let middle;
  if (sheet.petals) {
    // the place of the back's middle: where the axis of the eye goes through its triangle
    const v = [0, 1, 2].map((k) => sheet.tri[3 * sheet.root + k]), x = v.map((i) => [sheet.closed[3 * i], sheet.closed[3 * i + 1]]), D = (x[1][0] - x[0][0]) * (x[2][1] - x[0][1]) - (x[1][1] - x[0][1]) * (x[2][0] - x[0][0]);
    const clip = (w) => Math.max(0, Math.min(1, w)), a = Math.abs(D) > 1e-14 ? clip((x[1][0] * x[2][1] - x[1][1] * x[2][0]) / D) : 1 / 3, b = Math.abs(D) > 1e-14 ? clip((x[2][0] * x[0][1] - x[2][1] * x[0][0]) / D) : 1 / 3, c = clip(1 - a - b), P = sheet.places;
    middle = plane.unit([0, 1, 2].map((k) => a * P[v[0]][k] + b * P[v[1]][k] + c * P[v[2]][k]));
  } else {
    middle = middleOfPlaces(plane, sheet.places);
    // the triangle that lies nearest to it
    let best = Infinity;
    for (let t = 0; t < sheet.tri.length; t += 3) { const d = plane.dist(middle, sheet.places[sheet.tri[t]]) + plane.dist(middle, sheet.places[sheet.tri[t + 1]]) + plane.dist(middle, sheet.places[sheet.tri[t + 2]]); if (d < best) { best = d; sheet.root = t / 3; } }
  }
  const from = sheet.first ? sheet.from.map((i) => (i < 0 ? -1 : sheet.first[i])) : sheet.from;
  return { n, closed: Float64Array.from(sheet.closed), places: sheet.places, tri: sheet.tri, fade: fade && Float32Array.from(from, (i) => (i < 0 ? 0 : fade[i])), from, root: sheet.root, middle, petals: sheet.petals, runs: sheet.runs, about: sheet.about, ...found };
}

export const inner = { leafOf, borderOf, gluedOf, roundOf, runsOf, sidesOfEye, cleaned, stitched, evened, NEAR };
