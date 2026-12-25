// skin-even.js — the sheet of a painted figure (skin-sheet.js), its triangles evened out for the pattern. Pure: no DOM, no WebGL.
//
// Only a triangle's corners are mapped (skin-map.js); the print is drawn straight between them. Where the map draws the sheet out one way much more than
// the other, a triangle that is well shaped on the figure is a flat one in the pattern, with a corner of up to 175°, and comes to lie on the other side of its
// long edge as soon as the slide of a twist moves that corner by as much as the triangle is high: 125 triangles of o∗642 did so with its cuts 1.3 times as long and a Twist of 0.2.
//
// Two triangles that share an edge are cut along the other diagonal of their four corners where that makes fairer ones, by Delaunay's rule on the lengths in the
// pattern and on the figure together. Some edges stay: the sheet's rim, the fold between two pieces of the tile, the lines where the map has a crease,
// and one that the figure's shape would show the loss of. Where a flat triangle leans on such an edge, that edge is cut at the foot of the triangle's height,
// and the edge it is sewn to on the figure with it, at the same place. As in skin-cut.js a new point lies flat between the two ends, so that the figure keeps its shape.
//
// The sheet lies flat in three places at once: on the cell, where its edges are straight; in the pattern, where the map bends them; and on the figure. It has to be
// a good one in the first two, triangle by triangle. So an edge gives way only where that is so before and after; and a triangle that lies the wrong way round in
// the pattern from the start, its longest side bent by more than the triangle is high, has that side cut in the middle until it does not.
//
// In the collar of a cut, where a twist slides the pattern, the sheet is then cut in rows along the cut. A point that stands within a hair of a row is moved onto
// it, as cutting there would leave a splinter. How deep in its collar each point is, is settled here and goes with the sheet: at another Length of the cut the
// map would tell it a little otherwise, the rows would come off the sheet's own lines, and a slide would turn over what lies between.
//
// At last the sheet is proofed at other shapes of the surface (`shapes`), for a Length or a Twist changes the places and never the sheet. The rows and the creases leave
// corners a hair apart, and triangles as thin as that: all of these corners but one are taken out. A triangle that goes over at one of the shapes, or comes near to it, is given another
// diagonal, or one of its corners is moved a little way along an edge, or taken out, or its longest side is cut.
//
//   evened(cut, place, lines, deepIn, shapes, rest)  -> in steps (in-steps.js, whose `rest` goes with the work from hand to hand), a sheet of the same form and `deep`: how deep in a collar each of its points is, for the map (skin-map.js, place);
//                                         and for skin-smooth.js `sides`: { twin, mate }, for each side of a triangle, by its first corner's number in `tri`, the same edge as the triangle beside it has it, or on the rim −1 and in `mate`
//                                         the side that it is sewn to on the figure (−1: none; −2: more than one stands there), and `seen`: the places of its points in the pattern, here and at each of the shapes
//                                         cut: what skin-cut.js made ({ U, piece, pos, tile, tri, fade }); place(u, piece, out, deep): the map; lines: its creases;
//                                         deepIn(u, piece, id): how deep in a collar a point is; shapes: the map's place at other shapes of the same surface
//   withRimsSewn(mesh)                 -> its triangles, those along a rim given the points of a rim that lies on theirs
//   onLines(scene, pos, lines, rest)   -> in steps, { scene, pos } for skin-cut.js: the points that stand very near one of the lines put on it

import { footOn, mdot, windOf } from './hyp.js';
import { createRest } from './in-steps.js';

/** How much the lengths in the pattern count beside those on the figure. */
const PATTERN = 0.9;
/** No corner is left blunter than this in the pattern, by its cosine, where cutting an edge can see to that. */
const BLUNT = Math.cos((145 * Math.PI) / 180);
/** An edge shorter than this in the pattern (the plane's own unit), or than that share of the figure's size on the figure, is not cut: up a cusp's needle the corners stay as they are. */
const LEAST = 2e-3, SHORT = 1.5e-3;
/** How far the figure's surface may move where the diagonal of four corners is changed, and how near together two of its points are one: shares of the figure's size. */
const MOVED = 1.5e-3, NEAR = 3e-6;
const ROUNDS = 3;
/** A triangle is steady whose area at every shape that the sheet is proofed at is at least this share of what it is at another. */
const STEADY = 0.2;
/** A side is cut to set a triangle right where less than this share of what lies the wrong way round is left by it. (What is left may be in the triangle beside it, whose side is cut in the next round.) */
const RIGHTS = 0.95;
/** A line or a row that crosses an edge nearer to its end than this share of it goes through the end: the end is moved onto it. */
const HAIR = 0.04;
/** A triangle has no width that is less wide than this, on the flat cell or on the figure: twice its area by the square of its longer sides. */
const FLAT = 1e-6;
/** Corners as near together as this on the figure (a share of its size), and as this in the pattern (the plane's own unit), are one too many. */
const BESIDE = 0.008, BESIDE_WIDE = 0.04;
/** The figure has the shape it had where its surface moves by less than this share of its size: under a pixel, as large as it is drawn. */
const SAME_SHAPE = 5e-4;

const next = (h) => (h % 3 === 2 ? h - 2 : h + 1), last = (h) => (h % 3 ? h - 1 : h + 2);
const way = (a, b) => a * 1e7 + b;

/** The edges of the rim that are sewn to another on the figure: by an edge's way(a, b) the two points [a, b] stand on; and the set of those where more than two are, which are left alone. */
function* seams(rim, pos, near, rest) {
  const id = new Map(), grid = new Map(), by = new Map(), to = new Map(), still = new Set(), k = 1 / (4 * near);
  let asked = 0;
  for (const i of new Set(rim.flat())) {
    if (!(asked++ & 63)) yield* rest();
    const p = [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]], c = p.map((x) => Math.round(x * k));
    let at = i;
    for (let a = -1; a <= 1 && at === i; a++) for (let b = -1; b <= 1 && at === i; b++) for (let d = -1; d <= 1 && at === i; d++) for (const j of grid.get([c[0] + a, c[1] + b, c[2] + d].join()) || []) if (Math.hypot(pos[3 * j] - p[0], pos[3 * j + 1] - p[1], pos[3 * j + 2] - p[2]) < near) { at = id.get(j); break; }
    id.set(i, at);
    const key = c.join(), l = grid.get(key);
    if (l) l.push(i); else grid.set(key, [i]);
  }
  for (const e of rim) {
    const a = id.get(e[0]), b = id.get(e[1]), key = a < b ? way(a, b) : way(b, a), l = by.get(key);
    if (a === b) still.add(way(e[0], e[1])).add(way(e[1], e[0])); else if (l) l.push(e); else by.set(key, [e]);
  }
  for (const l of by.values()) {
    if (l.length > 2) for (const [a, b] of l) still.add(way(a, b)).add(way(b, a));
    if (l.length !== 2) continue;
    const [[a, b], o] = l, [c, d] = id.get(o[0]) === id.get(a) ? o : [o[1], o[0]];
    sew(to, a, b, c, d);
  }
  return { to, still };
}
/** Say that the edge from a to b stands where the one from c to d does. */
function sew(to, a, b, c, d) { to.set(way(a, b), [c, d]); to.set(way(b, a), [d, c]); to.set(way(c, d), [a, b]); to.set(way(d, c), [b, a]); }

/**
 * The triangles of a sheet of which two parts lie side by side and share no point: the collar beyond a half funnel's waist has points along it of its own
 * (hyperbolic/mesh.js, addCollars). Every point of a rim that lies on an edge of a rim, on the same piece of the tile, becomes a point of that edge's triangle too.
 */
export function withRimsSewn({ U, piece, tri }) {
  const T = Array.from(tri), rim = new Map();
  for (let h = 0; h < T.length; h++) { const a = T[h], b = T[next(h)]; if (!rim.delete(way(b, a))) rim.set(way(a, b), h); }
  const points = [...new Set([...rim.values()].map((h) => T[h]))], flat = (v) => [U[3 * v] / U[3 * v + 2], U[3 * v + 1] / U[3 * v + 2]];
  for (const key of [...rim.keys()]) {
    const h = rim.get(key), a = T[h], b = T[next(h)], c = T[last(h)], [ax, ay] = flat(a), [bx, by] = flat(b), l = Math.hypot(bx - ax, by - ay), on = [];
    if (!(l > 0)) continue;
    for (const v of points) {
      if (v === a || v === b || piece[v] !== piece[a]) continue;
      const [x, y] = flat(v), s = ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / (l * l);
      if (s > 1e-6 && s < 1 - 1e-6 && Math.abs((x - ax) * (by - ay) - (y - ay) * (bx - ax)) < 1e-9 * l) on.push({ v, s });
    }
    if (!on.length) continue;
    // (a b c: a fan about c)
    const row = [a, ...on.sort((x, y) => x.s - y.s).map((x) => x.v), b], end = T.length + 3 * (row.length - 3);
    T[h] = a; T[next(h)] = row[1];
    for (let i = 1; i < row.length - 1; i++) T.push(row[i], row[i + 1], c);
    if (rim.has(way(b, c))) rim.set(way(b, c), end + 1);
  }
  return tri.constructor.from(T);
}

/**
 * The scene and where its points are (as skin-cut.js asks for them), with every point that stands very near one of the lines put on it: cut as it is, the sheet would have
 * triangles there a thousandth as wide as the others, and the pattern's own numbers would not tell which way round they lie. The lines are the cuts between the pairs of pants, which
 * meet the cell's seams square: a point's foot on one is on the rim, or on the fold between the two leaves, where the point is. (A point of the rim goes by the rim's own edges, so
 * that the one it is sewn to goes with it.)
 */
export function* onLines(scene, pos, lines, rest = createRest()) {
  const { mesh } = scene.hyp, { tri } = mesh, U = Float64Array.from(mesh.U), X = Float64Array.from(mesh.X), at = Float32Array.from(pos), n = U.length / 3, far = (n0) => (v) => mdot([U[3 * v], U[3 * v + 1], U[3 * v + 2]], n0) / U[3 * v + 2];
  const rim = new Map(), beside = Array.from({ length: n }, () => []);
  for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) { const a = tri[t + k], b = tri[t + ((k + 1) % 3)], key = Math.min(a, b) * n + Math.max(a, b); rim.set(key, !rim.has(key)); beside[a].push(t); }
  const onRim = new Uint8Array(n);
  yield* rest();
  for (const [key, one] of rim) if (one) { onRim[Math.floor(key / n)] = 1; onRim[key % n] = 1; }
  const col = (A, v) => [A[3 * v], A[3 * v + 1], A[3 * v + 2]], det = (a, b, c) => a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  let any = false;
  for (const line of lines) {
    const d = far(line), D = Float64Array.from({ length: n }, (_, v) => d(v)), moves = [];
    yield* rest();
    for (let v = 0; v < n; v++) {
      if (!D[v] || !(Math.abs(D[v]) < 0.02)) continue;
      const near = beside[v].some((t) => [0, 1, 2].some((k) => { const w = tri[t + k]; return w !== v && D[w] * D[v] < 0 && Math.abs(D[v]) < HAIR * (Math.abs(D[v]) + Math.abs(D[w])) && (!onRim[v] || rim.get(Math.min(v, w) * n + Math.max(v, w))); }));
      if (!near) continue;
      // (its new place in the triangle that holds it, or the nearest: the same on the flat tile and on the figure)
      const F = footOn(col(U, v), line);
      let best = null;
      for (const t of beside[v]) {
        const w = [tri[t], tri[t + 1], tri[t + 2]], [a, b, c] = w.map((x) => col(U, x)), whole = det(a, b, c), s = [det(F, b, c) / whole, det(a, F, c) / whole, det(a, b, F) / whole], least = Math.min(...s);
        if (Number.isFinite(least) && (!best || least > best.least)) best = { w, s, least };
      }
      if (best && best.least > -HAIR) moves.push({ v, F, ...best });
    }
    // (all of them told by where the points stood before)
    const to = moves.map(({ v, F, w, s }) => { const z = s.map((x, i) => x * U[3 * w[i] + 2]), sum = z[0] + z[1] + z[2]; return { v, F, X: [0, 1, 2].map((k) => s.reduce((r, x, i) => r + x * X[3 * w[i] + k], 0)), at: [0, 1, 2].map((k) => z.reduce((r, x, i) => r + (x / sum) * at[3 * w[i] + k], 0)) }; });
    for (const x of to) { any = true; U.set(x.F, 3 * x.v); X.set(x.X, 3 * x.v); at.set(x.at, 3 * x.v); }
  }
  return any ? { scene: { ...scene, hyp: { ...scene.hyp, mesh: { ...mesh, U, X } } }, pos: at } : { scene, pos };
}

/** The sheet that skin-cut.js made, evened out for the map (the head of this file says how, and what it is handed). */
export function* evened(cut, place, lines = [], deepIn = null, shapes = [], rest = createRest()) {
  const U = Array.from(cut.U), piece = Array.from(cut.piece), pos = Array.from(cut.pos), tile = Array.from(cut.tile), fade = cut.fade ? Array.from(cut.fade) : null;
  const T = Array.from(cut.tri), twin = new Array(T.length).fill(-1), P = [], u = [0, 0, 0], p = [0, 0, 0];
  let n = piece.length, size = 0;
  const map = (v, leaf) => { u[0] = U[3 * v]; u[1] = U[3 * v + 1]; u[2] = U[3 * v + 2]; return place(u, leaf, p); };
  for (let v = 0; v < n; v++) { if (!(v & 127)) yield* rest(); map(v, piece[v]); P.push(p[0], p[1], p[2]); }
  for (let i = 0; i < pos.length; i++) size = Math.max(size, Math.abs(pos[i] - pos[i % 3]));

  // ---- every edge by its two sides: the side h of a triangle runs from the corner T[h] to T[next(h)], twin[h] is the same edge as its neighbour has it
  const open = new Map();
  for (let h = 0; h < T.length; h++) {
    if (!(h & 1023)) yield* rest();
    const a = T[h], b = T[next(h)], g = open.get(way(b, a));
    if (g === undefined) { open.set(way(a, b), h); continue; }
    twin[h] = g; twin[g] = h; open.delete(way(b, a));
  }
  const { to: sewn, still } = yield* seams([...open.values()].map((h) => [T[h], T[next(h)]]), pos, NEAR * size, rest);
  const pair = (h, g) => { twin[h] = g; if (g >= 0) twin[g] = h; else open.set(way(T[h], T[next(h)]), h); };
  /** Which crease a point is on: a number for each, as bits. */
  const creases = [], creasesOf = (v) => { let on = 0; lines.forEach((l, k) => { if (Math.abs(U[3 * v] * l[0] + U[3 * v + 1] * l[1] - U[3 * v + 2] * l[2]) < 1e-7 * U[3 * v + 2]) on += 2 ** (k % 48); }); return on; };
  for (let v = 0; v < n; v++) { if (!(v & 255)) yield* rest(); creases.push(lines.length ? creasesOf(v) : 0); }
  const both = (x, y) => { if (!x || !y) return false; for (let k = 0; k < 48 && k < lines.length; k++) if (Math.floor(x / 2 ** k) % 2 && Math.floor(y / 2 ** k) % 2) return true; return false; };

  /** The square of the straight way between two points, in the pattern and on the figure. */
  const inPlane = (a, b) => { const x = P[3 * a] - P[3 * b], y = P[3 * a + 1] - P[3 * b + 1], z = P[3 * a + 2] - P[3 * b + 2]; return x * x + y * y - z * z; };
  const onFigure = (a, b) => { const x = pos[3 * a] - pos[3 * b], y = pos[3 * a + 1] - pos[3 * b + 1], z = pos[3 * a + 2] - pos[3 * b + 2]; return x * x + y * y + z * z; };
  /** Which way round three points run in the pattern. */
  const round = (a, b, c) => windOf(P, a, b, c);
  /** The cotangent of the corner c across from the edge from a to b: in the pattern, on the hyperbolic plane; and on the figure. */
  const cotPlane = (c, a, b) => { const x = inPlane(c, a), y = inPlane(c, b); return ((x + y - inPlane(a, b)) / 2 + (x * y) / 4) / Math.max(1e-300, Math.abs(round(a, b, c))); };
  const cotFigure = (c, a, b) => { const x = onFigure(c, a), y = onFigure(c, b), d = (x + y - onFigure(a, b)) / 2; return d / Math.sqrt(Math.max(1e-300, x * y - d * d)); };
  const fair = (a, b, c, d) => PATTERN * (cotPlane(c, a, b) + cotPlane(d, a, b)) + (1 - PATTERN) * (cotFigure(c, a, b) + cotFigure(d, a, b));
  let sum = 0;
  yield* rest();
  for (let t = 0; t < T.length; t += 3) sum += Math.sign(round(T[t], T[t + 1], T[t + 2]));
  const sense = Math.sign(sum) || 1;
  /** The one piece of the tile that all these points are on, a point of a fold being on two; −1 where there is none. */
  const share = (...v) => {
    if (v.every((x) => piece[x] === piece[v[0]])) return piece[v[0]];
    return [...new Set(v.map((x) => piece[x]))].find((leaf) => v.every((x) => { if (piece[x] === leaf) return true; map(x, leaf); return Math.hypot(p[0] - P[3 * x], p[1] - P[3 * x + 1]) < 1e-6 * p[2]; })) ?? -1;
  };
  /** Twice the area of a triangle on the flat cell, less than nought where it runs the other way round than its piece of the tile does. The sheet stays one there, whatever is changed: an edge that is straight on the cell is bent in the pattern, and by the pattern's straight ones alone a corner would come to lie on the wrong side of it. */
  const inCell = (a, b, c, leaf) => { const z = U[3 * a + 2], x = U[3 * a] / z, y = U[3 * a + 1] / z, w = U[3 * b + 2], v = U[3 * c + 2]; return (hands.get(leaf) || 1) * ((U[3 * b] / w - x) * (U[3 * c + 1] / v - y) - (U[3 * b + 1] / w - y) * (U[3 * c] / v - x)); }, hands = new Map();
  yield* rest();
  for (let t = 0; t < T.length; t += 3) if (piece[T[t]] === piece[T[t + 1]] && piece[T[t]] === piece[T[t + 2]]) { const k = piece[T[t]]; hands.set(k, (hands.get(k) || 0) + sense * Math.sign(inCell(T[t], T[t + 1], T[t + 2], -1))); }
  for (const [k, x] of hands) hands.set(k, sense * Math.sign(x) || 1);
  /** Has a triangle a width on the flat cell, the right way round, and one on the figure? (Three corners in a row on the fold between two pieces of the tile have none on the cell, though the map may bend them apart.) */
  const wide = (a, b, c) => {
    const x = U[3 * a] / U[3 * a + 2], y = U[3 * a + 1] / U[3 * a + 2], away = (v) => (U[3 * v] / U[3 * v + 2] - x) ** 2 + (U[3 * v + 1] / U[3 * v + 2] - y) ** 2;
    if (!(inCell(a, b, c, share(a, b, c)) > FLAT * Math.max(away(b), away(c)))) return false;
    const n = cross(vec(a, b), vec(a, c)), long = Math.max(onFigure(a, b), onFigure(a, c));
    return dot(n, n) > (FLAT * long) ** 2;
  };
  const vec = (a, b) => [pos[3 * b] - pos[3 * a], pos[3 * b + 1] - pos[3 * a + 1], pos[3 * b + 2] - pos[3 * a + 2]], cross = (x, y) => [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], dot = (x, y) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
  /** Do both points stand on one row of a collar? (`deep`: how deep each is in one, once the rows are cut) */
  let deep = null, depthOf = null;
  /** The depth of a point as the map is told it: a point on the cut itself is in the collar on either side of it, and its depth there is nought at any Length. */
  const deepOf = (v) => (deep && !(deep[v] && deep[v].r < 1e-7) ? deep[v] : undefined);
  const onRow = (a, b) => { const A = deep && deep[a], B = deep && deep[b]; return !!A && !!B && A.id === B.id && Math.abs(A.r - B.r) < 1e-7 && Math.abs(A.r * A.rows - Math.round(A.r * A.rows)) < 1e-6; };
  /** Do two points stand on one line that has to stay: a crease of the map, or a row? */
  const onLine = (a, b) => both(creases[a], creases[b]) || onRow(a, b);
  /** Does the line that the edge from a to b lies along run through the corner c instead, between the two? */
  const passes = (a, b, c) => onLine(a, c) && onLine(b, c) && inPlane(a, b) > Math.max(inPlane(a, c), inPlane(b, c));
  /** May the edge from a to b, between the corners c and d, give way to the one from c to d? (Not where that leaves a triangle with all its corners on one line: a row bends a little, and a crease does not.) */
  const free = (a, b, c, d, wrong = false) => {
    if (c === d || (onLine(a, b) && !passes(a, b, c) && !passes(a, b, d)) || (onLine(c, d) && (onLine(a, c) && onLine(a, d) || onLine(b, c) && onLine(b, d))) || !(sense * round(a, d, c) > 0) || !(sense * round(d, b, c) > 0)) return false;
    const leaf = share(a, b, c, d);
    if (leaf < 0 || !(inCell(a, d, c, leaf) > 0) || !(inCell(d, b, c, leaf) > 0)) return false;
    const ab = vec(a, b), ac = vec(a, c), ad = vec(a, d), cd = vec(c, d), x = cross(ab, cd), l = Math.hypot(...x);
    if (!(l > 0) || Math.abs(dot(ac, x)) > MOVED * size * l) return false;
    // (and on the figure the two new triangles look the way the two old ones did; but a triangle that lies the wrong way round in the pattern gives way for as little as that)
    if (wrong) return true;
    const N = cross(ab, ac), M = cross(ad, ab), one = cross(ad, ac), two = cross(vec(d, b), vec(d, c));
    return dot(one, N) > 0 && dot(one, M) > 0 && dot(two, N) > 0 && dot(two, M) > 0;
  };
  /** The edge h, between two triangles, given up for the other diagonal of their four corners. (Not at a corner with three triangles round it: two of them would lie on one another.) */
  const flip = (h) => {
    const g = twin[h], nh = next(h), ng = next(g), c = T[last(h)], d = T[last(g)], ad = twin[ng], bc = twin[nh];
    if ((ad >= 0 && T[last(ad)] === c) || (bc >= 0 && T[last(bc)] === d)) return false;
    T[nh] = d; T[ng] = c;                                                    // a b c and b a d: a d c and b c d
    pair(h, ad); pair(g, bc); pair(nh, ng);
    return true;
  };
  /** The other diagonal, wherever it is the fairer one, or where one of the two triangles lies the wrong way round. */
  function* turning(queue) {
    // (two measures mixed are no potential: five diagonals of a pentagon may follow one another round and round. No edge is given up more than twice)
    const waits = new Uint8Array(T.length), gone = new Map();
    for (const h of queue) waits[h] = 1;
    for (let left = 30 * T.length; queue.length && left > 0; left--) {
      if (!(left & 127)) yield* rest();
      const h = queue.pop(), g = twin[h];
      waits[h] = 0;
      if (g < 0) continue;
      const lh = last(h), lg = last(g), a = T[h], b = T[next(h)], c = T[lh], d = T[lg];
      const wrong = !(sense * round(a, b, c) > 0) || !(sense * round(b, a, d) > 0), now = wrong ? -Infinity : fair(a, b, c, d);
      if (!(now < -1e-9) || !(wrong || fair(c, d, a, b) > now + 1e-9) || !free(a, b, c, d, wrong)) continue;
      const edge = a < b ? way(a, b) : way(b, a), times = gone.get(edge) || 0;
      if (times > 1 || !flip(h)) continue;
      gone.set(edge, times + 1);
      for (const e of [h, g, lh, lg]) if (twin[e] >= 0 && !waits[e] && !waits[twin[e]]) { waits[e] = 1; queue.push(e); }
    }
  }

  /** Straight from a to b, the share s of the way, where the point i is [x(i), y(i), z(i)] on the hyperboloid. */
  const mix = (a, b, s, x, y, z) => { const w0 = (1 - s) / z(a), w1 = s / z(b), q = [w0 * x(a) + w1 * x(b), w0 * y(a) + w1 * y(b)], l = 1 / Math.sqrt(1 - q[0] * q[0] - q[1] * q[1]); return [q[0] * l, q[1] * l, l]; };
  /** Of the cell, into u. */
  const spot = (a, b, s) => { const w0 = (1 - s) / U[3 * a + 2], w1 = s / U[3 * b + 2], x = w0 * U[3 * a] + w1 * U[3 * b], y = w0 * U[3 * a + 1] + w1 * U[3 * b + 1], l = 1 / Math.sqrt(1 - x * x - y * y); u[0] = x * l; u[1] = y * l; u[2] = l; };
  /** The point v put on the edge from a to b, the share s of the way. */
  const putBetween = (v, a, b, s) => {
    const q = mix(a, b, s, (i) => U[3 * i], (i) => U[3 * i + 1], (i) => U[3 * i + 2]), disc = (i) => 1 - tile[2 * i] ** 2 - tile[2 * i + 1] ** 2;
    // (the flat tile is a picture in the disc: straight there is straight in Klein's picture)
    const x = mix(a, b, s, (i) => (2 * tile[2 * i]) / disc(i), (i) => (2 * tile[2 * i + 1]) / disc(i), (i) => (2 - disc(i)) / disc(i)), at = [0, 1, 2].map((k) => pos[3 * a + k] + s * (pos[3 * b + k] - pos[3 * a + k])), f = fade ? fade[a] + s * (fade[b] - fade[a]) : 0;
    tile[2 * v] = x[0] / (1 + x[2]); tile[2 * v + 1] = x[1] / (1 + x[2]);
    for (let k = 0; k < 3; k++) { U[3 * v + k] = q[k]; pos[3 * v + k] = at[k]; }
    if (fade) fade[v] = f;
    map(v, piece[v]);
    for (let k = 0; k < 3; k++) P[3 * v + k] = p[k];
  };
  /** A new point on the edge from a to b, the share s of the way. */
  const between = (a, b, s) => {
    const leaf = share(a, b), v = n++;
    piece.push(leaf < 0 ? piece[a] : leaf); putBetween(v, a, b, s); creases.push(lines.length ? creasesOf(v) : 0);
    return v;
  };
  /** Cut the edge h at the share s of its way, with the triangles on it. */
  const halve = (h, s, touched) => {
    const g = twin[h], nh = next(h), lh = last(h), a = T[h], b = T[nh], c = T[lh], v = between(a, b, s), bc = twin[nh], k = T.length;
    if (deep) deep[v] = onRow(a, b) ? deep[a] : depthOf(v);
    proofed(v);
    for (const grew of grown) grew[v] = (grew[a] + grew[b]) / 2;
    if (g < 0) open.delete(way(a, b));
    T.push(v, b, c); twin.push(-1, -1, -1); T[nh] = v;
    pair(k + 1, bc); pair(nh, k + 2);
    if (g >= 0) {
      const ng = next(g), d = T[last(g)], ad = twin[ng], m = T.length;
      T.push(v, a, d); twin.push(-1, -1, -1); T[ng] = v;
      pair(m + 1, ad); pair(ng, m + 2); pair(h, m); pair(k, g);
      touched.push(m, m + 1, m + 2, g, ng, last(g));
    } else { pair(h, -1); pair(k, -1); }
    touched.push(h, nh, lh, k, k + 1, k + 2);
    return v;
  };

  /** Cut the edge h at the share s, and the one that it is sewn to at the same place, if both may be cut there (`may`). → the new points, or null. */
  const cutSewn = (h, s, touched, may = () => true) => {
    const a = T[h], b = T[next(h)], o = twin[h] < 0 ? sewn.get(way(a, b)) : null;
    let g = -1, back = false;
    if (o) { g = open.get(way(o[0], o[1])) ?? -1; if (g < 0) { g = open.get(way(o[1], o[0])) ?? -1; back = true; } if (g < 0 || Math.floor(g / 3) === Math.floor(h / 3)) return null; }
    if (still.has(way(a, b)) || !may(h, s) || (g >= 0 && !may(g, back ? 1 - s : s))) return null;
    const v = halve(h, s, touched);
    if (g < 0) return [v];
    const w = halve(g, back ? 1 - s : s, touched);
    sew(sewn, a, v, o[0], w); sew(sewn, v, b, w, o[1]);
    return [v, w];
  };
  /** The longest side of the triangle t in the pattern: { k: which, s: where the foot of the triangle's height is on it, far, one, two: the squares of the three, `one` from its first end to the corner across from it }. */
  const longest = (t) => {
    const l = [inPlane(T[t], T[t + 1]), inPlane(T[t + 1], T[t + 2]), inPlane(T[t + 2], T[t])], k = l[0] >= l[1] && l[0] >= l[2] ? 0 : l[1] >= l[2] ? 1 : 2, far = l[k], one = l[(k + 2) % 3], two = l[(k + 1) % 3];
    return { k, s: Math.max(0.1, Math.min(0.9, (one + far - two) / (2 * far))), far, one, two };
  };

  /** Is it well to cut the edge h at the share s? judge(was, one, two): a triangle on it, and the two that it would be cut in, by their corners. */
  const tried = (h, s, judge) => {
    const a = T[h], b = T[next(h)], leaf = share(a, b);
    spot(a, b, s); U.push(u[0], u[1], u[2]); piece.push(leaf < 0 ? piece[a] : leaf); map(n, piece[n]); P.push(p[0], p[1], p[2]);
    for (let k = 0; k < 3; k++) pos.push(pos[3 * a + k] + s * (pos[3 * b + k] - pos[3 * a + k]));
    if (deep) deep.push(onRow(a, b) ? deep[a] : depthOf(n));
    if (proofs.length) { proofed(n); for (const g of grown) g.push((g[a] + g[b]) / 2); }
    const ok = [h, twin[h]].every((g) => g < 0 || judge([T[g], T[next(g)], T[last(g)]], [T[g], n, T[last(g)]], [n, T[next(g)], T[last(g)]]));
    U.length = P.length = pos.length = 3 * n; piece.length = n;
    if (deep) deep.length = n;
    for (const Q of proofs) Q.length = 3 * n;
    for (const g of grown) g.length = n;
    return ok;
  };
  /** Would the triangles on the edge stay the right way round? (The map bends an edge a little, and the corner of a very flat triangle may stand nearer to it than that.) */
  const good = (t) => sense * round(...t) > 0, fits = (h, s) => tried(h, s, (was, one, two) => !good(was) || (good(one) && good(two)));
  /** The sides that run out of the corner T[h], one for each triangle round it; `closed`: they go all the way round. */
  const roundOf = (h) => {
    const out = [h];
    for (let g = twin[last(h)]; g !== h; g = twin[last(g)]) { if (g < 0) { for (let e = twin[h]; e >= 0; e = twin[next(e)]) out.unshift(next(e)); return { out, closed: false }; } out.push(g); }
    return { out, closed: true };
  };
  /** Is the corner on a line that has to stay? */
  const held = (v) => !!creases[v] || (!!deep && !!deep[v] && Math.abs(deep[v].r * deep[v].rows - Math.round(deep[v].r * deep[v].rows)) < 1e-6);
  /**
   * May the corner v be moved along the edge between it and w? Where a line runs through it that has to stay (the rim, the fold between two pieces of the tile, a crease, a row)
   * only along that, and only where it runs straight on there; not where two of them meet. → the sides that run out of it, or null.
   */
  const loose = (v, w, h) => {
    const { out, closed } = roundOf(h), leaf = out.map((g) => share(T[g], T[next(g)], T[last(g)])), to = out.map((g) => T[next(g)]);
    if (leaf.includes(-1) || (!closed && leaf.some((x) => x !== leaf[0]))) return null;
    if (!closed) to.push(T[last(out[out.length - 1])]);
    const ends = to.filter((x, i) => (closed ? leaf[i] !== leaf[(i || leaf.length) - 1] : i === 0 || i === to.length - 1) || onLine(v, x)), on = held(v);
    if (!ends.length && !on) return out;
    if (ends.length !== 2 || !ends.includes(w) || (on && !ends.every((x) => onLine(v, x)))) return null;
    const [a, b] = ends.map((x) => [U[3 * x] / U[3 * x + 2] - U[3 * v] / U[3 * v + 2], U[3 * x + 1] / U[3 * x + 2] - U[3 * v + 1] / U[3 * v + 2]]), one = Math.hypot(...a), two = Math.hypot(...b), row = ends.every((x) => onRow(v, x));
    // (a row bends a little, and the sheet follows it by straight pieces wherever its corners stand on it. Between two corners as good as at one place there is no saying which way it runs)
    if (row && Math.min(one, two) < 1e-6) return out;
    return a[0] * b[0] + a[1] * b[1] < 0 && Math.abs(a[0] * b[1] - a[1] * b[0]) < (row ? 0.1 : 1e-7) * one * two ? out : null;
  };
  /**
   * The corner v, if it may be moved along the edge h between it and w, and the one that it is sewn to, which has to go with it: [{ v, w, out: the sides that run out of it }], or null.
   */
  const together = (h, v, w) => {
    const at = (g, x) => (T[g] === x ? g : next(g)), out = loose(v, w, at(h, v));
    if (!out || (twin[h] < 0 && still.has(way(v, w)))) return null;
    const o = twin[h] < 0 ? sewn.get(way(v, w)) : null;
    if (!o) return [{ v, w, out }];
    // (its other edge of the rim has to be sewn to one with the same corner)
    const ends = [T[next(out[0])], T[last(out[out.length - 1])]], u = ends[0] === w ? ends[1] : ends[0], q = sewn.get(way(v, u)), g = open.get(way(o[0], o[1])) ?? open.get(way(o[1], o[0]));
    if (!q || q[0] !== o[0] || g === undefined || o[0] === v) return null;
    const one = loose(o[0], o[1], at(g, o[0]));
    return one && [{ v, w, out }, { v: o[0], w: o[1], out: one }];
  };
  /**
   * The corner v moved along the edge h between it and w, the share s of the way to w, and the one it is sewn to with it: onto a row that passes within a hair of it (`to`: how deep that
   * is), or where it stands better. good(rounds): is it well there, `rounds` being the sides that run out of either corner? If not, or if on the figure more of the triangles look away from
   * where they all looked before, all is put back. Says whether it was moved.
   */
  const shift = (h, v, w, s, to, good) => {
    const moves = together(h, v, w);
    if (!moves) return false;
    const was = moves.map(({ v: x }) => ({ x, U: U.slice(3 * x, 3 * x + 3), P: P.slice(3 * x, 3 * x + 3), pos: pos.slice(3 * x, 3 * x + 3), tile: tile.slice(2 * x, 2 * x + 2), fade: fade && fade[x], deep: deep && deep[x], proofs: proofs.map((Q) => Q.slice(3 * x, 3 * x + 3)) }));
    const faces = ({ out }) => out.map((g) => cross(vec(T[g], T[next(g)]), vec(T[g], T[last(g)]))), look = moves.map((x) => faces(x).reduce((sum, f) => [sum[0] + f[0], sum[1] + f[1], sum[2] + f[2]], [0, 0, 0]));
    const away = () => moves.reduce((k, x, i) => k + faces(x).filter((f) => !(dot(f, look[i]) > 0)).length, 0), before = away();
    for (const x of moves) { const row = to || (onRow(x.v, x.w) && deep[x.v]); putBetween(x.v, x.v, x.w, s); if (deep) deep[x.v] = row || depthOf(x.v); proofed(x.v); }
    if (good(moves.map((x) => x.out)) && away() <= before) return true;
    for (const x of was) {
      for (let k = 0; k < 3; k++) { U[3 * x.x + k] = x.U[k]; P[3 * x.x + k] = x.P[k]; pos[3 * x.x + k] = x.pos[k]; proofs.forEach((Q, i) => { Q[3 * x.x + k] = x.proofs[i][k]; }); }
      tile[2 * x.x] = x.tile[0]; tile[2 * x.x + 1] = x.tile[1];
      if (fade) fade[x.x] = x.fade;
      if (deep) deep[x.x] = x.deep;
    }
    return false;
  };
  const upright = (rounds) => rounds.every((out) => out.every((g) => { const a = T[g], b = T[next(g)], c = T[last(g)]; return sense * round(a, b, c) > 0 && inCell(a, b, c, share(a, b, c)) > 0; }));

  /** The places of the sheet's points at the other shapes, and of the point v again once it has moved; and how much larger the sheet is about each point there than here. */
  const proofs = [], grown = [], proofed = (v) => proofs.forEach((Q, i) => { u[0] = U[3 * v]; u[1] = U[3 * v + 1]; u[2] = U[3 * v + 2]; shapes[i](u, piece[v], p, deepOf(v)); Q[3 * v] = p[0]; Q[3 * v + 1] = p[1]; Q[3 * v + 2] = p[2]; });
  /** Twice the area of a triangle at one of the shapes, less than nought where it lies the wrong way round there. */
  const areaIn = (Q, a, b, c) => sense * windOf(Q, a, b, c);
  /** How steady a triangle is: its least area among the shapes over its greatest, but for what the whole sheet about it grows or shrinks by. */
  const steady = (a, b, c) => {
    if (!wide(a, b, c)) return -1;
    let least = areaIn(P, a, b, c), most = Math.abs(least);
    proofs.forEach((Q, i) => { const g = grown[i], x = (3 * areaIn(Q, a, b, c)) / (g[a] + g[b] + g[c]); least = Math.min(least, x); most = Math.max(most, Math.abs(x)); });
    return least / Math.max(1e-300, most);
  };
  const weakest = (rounds) => rounds.reduce((m, out) => out.reduce((q, g) => Math.min(q, steady(T[g], T[next(g)], T[last(g)])), m), Infinity);
  /** The triangle t taken off the sheet: the last one takes its number. */
  const drop = (t) => {
    const l = T.length - 3;
    if (t !== l) { for (let k = 0; k < 3; k++) T[t + k] = T[l + k]; for (let k = 0; k < 3; k++) { const g = twin[l + k]; pair(t + k, g); } }
    T.length = twin.length = l;
  };
  /** How far the point v is on the figure from the triangle a b c. */
  const fromTriangle = (v, a, b, c) => {
    const ab = vec(a, b), ac = vec(a, c), av = vec(a, v), nn = cross(ab, ac), long = dot(nn, nn);
    if (long > 0) {
      // (its foot on the triangle's plane is on the triangle)
      const x = dot(cross(av, ac), nn) / long, y = dot(cross(ab, av), nn) / long;
      if (x >= 0 && y >= 0 && x + y <= 1) return Math.abs(dot(av, nn)) / Math.sqrt(long);
    }
    return Math.min(...[[a, b], [b, c], [c, a]].map(([p, q]) => { const e = vec(p, q), w = vec(p, v), s = Math.max(0, Math.min(1, dot(w, e) / (dot(e, e) || 1))), d = [0, 1, 2].map((k) => w[k] - s * e[k]); return Math.sqrt(dot(d, d)); }));
  };
  /** Is there an edge from the first corner of the side h to b? */
  const beside = (h, b) => { const { out, closed } = roundOf(h); return out.some((g) => T[next(g)] === b) || (!closed && T[last(out[out.length - 1])] === b); };
  /**
   * What is round the corner T[h], each part on one side of the line through it that has to stay: [{ v, out: the sides that run out of it there, end: the corner across from the last }], the
   * whole ring as one part (no `end`) where there is no such line; or null, where more than one runs through it or it does not run straight on. A corner on the rim goes with the one it is sewn to.
   */
  const partsOf = (h) => {
    const v = T[h], { out, closed } = roundOf(h);
    if (!closed) return held(v) ? null : (together(out[0], v, T[next(out[0])]) || []).map((x) => ({ v: x.v, w: x.w, out: x.out, end: T[last(x.out[x.out.length - 1])] }));
    const to = out.map((g) => T[next(g)]), leaf = out.map((g) => share(v, T[next(g)], T[last(g)])), ends = [];
    if (leaf.includes(-1) || new Set(to).size !== to.length) return null;
    to.forEach((x, i) => { if (leaf[i] !== leaf[(i || leaf.length) - 1] || onLine(v, x)) ends.push(i); });
    if (!ends.length) return held(v) ? null : [{ v, out }];
    if (ends.length !== 2 || !loose(v, to[ends[0]], h)) return null;
    const [i, j] = ends;
    return [{ v, out: out.slice(i, j), end: to[j] }, { v, out: [...out.slice(j), ...out.slice(0, i)], end: to[i] }];
  };
  /**
   * The corner T[h] taken out, and what was round it laid out anew with triangles between the corners of the ring about it, where the least steady of them is steadier than `least`. Where a
   * line runs through it that has to stay, either side of the line is laid out for itself. They are the steadiest there can be; or, where the ring's corner `onto` stands close by, the old
   * ones with that corner in its place. `same`: only where the figure keeps its shape, to so many times SAME_SHAPE (0: whatever it does). Says whether it was done. (The point itself stays in the lists, on no triangle.)
   */
  const without = (h, least, onto = -1, same = onto >= 0 ? 1 : 0) => {
    const parts = partsOf(h), v = T[h];
    if (!parts || !parts.length || parts.reduce((k, { out }) => k + out.length, 0) < 3) return false;
    const two = parts.length === 2 && parts[1].v === v, ahead = parts[0].w === onto;
    const plans = [];
    for (const { v: x, w, out, end } of parts) {
      const ring = out.map((g) => T[next(g)]), rest = out.map((g) => twin[next(g)]), closed = end === undefined;
      if (!closed) ring.push(end);
      const m = ring.length, made = [];
      if ((!two && held(x)) || m < (two && !closed ? 2 : 3) || (onto < 0 && m > 10) || new Set(ring).size !== m || share(x, ...ring) < 0) return false;
      if (onto < 0) {
        // (of the part of the ring from its i-th corner to its j-th, cut off by the line between those two: how steady it can be, and the corner of the triangle on that line)
        const best = Array.from({ length: m }, () => Array.from({ length: m }, () => ({ how: Infinity, k: -1 })));
        for (let wide = 2; wide < m; wide++) for (let i = 0; i + wide < m; i++) {
          const j = i + wide, one = (best[i][j] = { how: -Infinity, k: -1 });
          for (let k = i + 1; k < j; k++) { const how = Math.min(best[i][k].how, best[k][j].how, steady(ring[i], ring[k], ring[j])); if (how > one.how) { one.how = how; one.k = k; } }
        }
        const lay = (i, j) => { if (j - i < 2) return; const { k } = best[i][j]; made.push([i, k, j]); lay(i, k); lay(k, j); };
        if (!(best[0][m - 1].how > least)) return false;
        lay(0, m - 1);
      } else {
        // (along the rim only from one corner to the next, and the one that it is sewn to the same way)
        const at = closed || two ? ring.indexOf(onto) : (ring[0] === w) === ahead ? 0 : m - 1;
        if (at < 0 || (!closed && x === v && ring[at] !== onto)) return false;
        for (let i = at + 1; i + 1 < m; i++) made.push([at, i, i + 1]);
        if (at > 0 && at + 1 < m) made.push([0, at, m - 1]);
        for (let i = 0; i + 1 < at; i++) made.push([i, i + 1, at]);
      }
      const t = made.map((e) => e.map((i) => ring[i]));
      if ((same && t.length && !t.some((e) => fromTriangle(x, ...e) < same * SAME_SHAPE * size)) || (onto >= 0 && !t.every((e) => steady(...e) > least))) return false;
      // (a line across that the sheet has already, outside the ring, would be there twice. But where one triangle is all there is on the other side of a line that stays, that one's third side is
      // what is left of the line, unless the same corner stands beyond it as on this side)
      const lone = two && parts.find((x) => x.out.length === 1), beyond = lone && T[last(twin[next(lone.out[0])])], left = lone && !made.some((e) => e[0] === 0 && e[2] === m - 1 && ring[e[1]] === beyond);
      const from = (i) => (i < out.length ? next(out[i]) : last(out[out.length - 1])), across = made.flatMap((e) => [[e[0], e[1]], [e[1], e[2]], [e[0], e[2]]]).filter(([i, j]) => j - i > 1 && !((closed || left) && i === 0 && j === m - 1));
      if (across.some(([i, j]) => beside(from(i), ring[j]))) return false;
      plans.push({ x, out, ring, rest, closed, made: t });
    }
    // (by the tip of a cone the rings about the two that are sewn together meet: more than one corner in both, and the one could not be laid out without the other)
    if (!two && plans.length > 1) { const [a, b] = plans; if (a.ring.filter((x) => b.ring.includes(x)).length > 1 || a.ring.includes(b.x) || b.ring.includes(a.x)) return false; }
    const gone = [], shut = [];
    for (const { x, out, ring, rest, closed, made } of plans) {
      const at = out.map((g) => g - (g % 3)), sides = new Map(), a = ring[0], b = ring[ring.length - 1];
      if (!closed && !two) { open.delete(way(x, a)); open.delete(way(b, x)); }
      made.forEach((t, i) => { for (let k = 0; k < 3; k++) { T[at[i] + k] = t[k]; sides.set(way(t[k], t[(k + 1) % 3]), at[i] + k); } });
      if (made.length) ring.slice(1).forEach((y, i) => { pair(sides.get(way(ring[i], y)), rest[i]); });
      if (closed) pair(sides.get(way(b, a)), rest[ring.length - 1]); else if (two) shut.push(made.length ? sides.get(way(b, a)) : rest[0]); else pair(sides.get(way(b, a)), -1);
      for (const [key, g] of sides) { const other = sides.get(way(T[next(g)], T[g])); if (other !== undefined) twin[g] = other; }
      gone.push(...at.slice(made.length));
    }
    if (two) { const [g, o] = shut; if (g >= 0) pair(g, o); else pair(o, g); }
    else if (plans.length > 1) { const [p, q] = plans.map(({ ring }) => [ring[0], ring[ring.length - 1]]), same = sewn.get(way(v, p[0]))[1] === q[0]; for (const { x, ring } of plans) for (const y of [ring[0], ring[ring.length - 1]]) { sewn.delete(way(x, y)); sewn.delete(way(y, x)); } sew(sewn, p[0], p[1], ...(same ? q : [q[1], q[0]])); }
    for (const t of gone.sort((x, y) => y - x)) drop(t);
    return true;
  };
  /** The corners beside the corner T[h] that stand as good as where it does, on the figure and in the pattern at every shape, the nearest first. (A mirror's rim keeps the points that its line is drawn through.) */
  const nearTo = (h) => {
    const v = T[h], { out, closed } = roundOf(h), to = out.map((g) => T[next(g)]);
    if (!closed) to.push(T[last(out[out.length - 1])]);
    if (!closed && !sewn.has(way(v, to[0]))) return [];
    const apart = (Q, a, b) => { const x = Q[3 * a] - Q[3 * b], y = Q[3 * a + 1] - Q[3 * b + 1], z = Q[3 * a + 2] - Q[3 * b + 2]; return x * x + y * y - z * z; };
    /** How far the one is from the other, 1 where they are just near enough. */
    const gap = (a, b) => { const e = vec(a, b); let far = dot(e, e) / (BESIDE * size) ** 2; if (far < 1) for (const Q of [P, ...proofs]) far = Math.max(far, apart(Q, a, b) / BESIDE_WIDE ** 2); return far; };
    return to.map((w) => ({ w, far: gap(v, w) })).filter((x) => x.far < 1).sort((x, y) => x.far - y.far).map((x) => x.w);
  };
  /**
   * Corners that stand as good as at one place, on the figure and in the pattern: where a row or a crease cuts a bundle of thin triangles it leaves many, a hair apart. Those make the
   * triangles about them thinner still, and such go over when the sheet is bent another way. So each is taken out that the figure keeps its shape without. Says whether any was.
   */
  function* thin(again) {
    const seen = new Uint8Array(n);
    let taken = false;
    for (let t = T.length - 3; t >= 0; t -= 3) for (let k = 0; k < 3 && t < T.length; k++) {
      if (!(t & 127)) yield* rest();
      const h = t + k, v = T[h];
      if (seen[v]) continue;
      seen[v] = 1;
      const near = nearTo(h);
      if (!near.length) continue;
      yield* rest();
      const least = 0.99 * Math.min(STEADY, weakest([roundOf(h).out]));
      if (near.some((w) => without(h, least, w)) || (again && without(h, least, -1, 1))) taken = true;
    }
    return taken;
  }
  const SHARES = [0.1, 0.25, 0.03];
  /** How steady a change has to make the least steady triangle there for it to be made, which is `now` as steady as that: well steadier; but where one lies the wrong way round, only the right way round. */
  const enough = (now) => (now > 0 ? Math.max(STEADY / 2, 1.5 * now) : STEADY / 8);
  /**
   * What is left that lies the wrong way round, here or at one of the other shapes, or as good as does: those bend the sheet another way, and a flat triangle goes over with that. The other
   * diagonal of one of its sides, or one of its corners moved a little along an edge, wherever the least steady triangle there is the steadier for it. Says whether anything was mended.
   */
  function* mend() {
    const weak = [], of = (t) => steady(T[t], T[t + 1], T[t + 2]);
    let done = false;
    for (let t = 0; t < T.length; t += 3) { if (!(t & 127)) yield* rest(); const how = of(t); if (how < STEADY) weak.push({ t, how }); }
    for (const { t } of weak.sort((x, y) => x.how - y.how)) {
      yield* rest();
      if (t >= T.length || !(of(t) < STEADY)) continue;
      const sides = [t, t + 1, t + 2];
      if (sides.some((h) => {
        const g = twin[h], a = T[h], b = T[next(h)], c = T[last(h)], d = g < 0 ? c : T[last(g)], now = Math.min(of(t), g < 0 ? 0 : of(g - (g % 3)));
        return d !== c && free(a, b, c, d, !(now > 0)) && Math.min(steady(a, d, c), steady(d, b, c)) > enough(now) && flip(h);
      })) { done = true; continue; }
      if (sides.some((h) => { const { out } = roundOf(h), least = enough(weakest([out])); return SHARES.some((s) => out.some((g) => shift(g, T[h], T[next(g)], s, null, (rounds) => weakest(rounds) > least))); })) { done = true; continue; }
      if (sides.some((h) => without(h, enough(weakest([roundOf(h).out]))))) { done = true; continue; }
      // (the map bends its longest side by more than it is high: cut there, one of the halves at least comes right, and the other is bent by much less. Where neither does, the map itself
      // runs back on itself at that shape, and no cutting helps. A triangle beside it may not become one that would have to be cut in its turn)
      if (of(t) < STEADY / 8) {
        const { k, s } = longest(t);
        const better = (was, one, two) => { const x = steady(...one), y = steady(...two); return steady(...was) < STEADY / 8 ? Math.max(x, y) > STEADY / 2 : Math.min(x, y) > STEADY / 8; };
        if (cutSewn(t + k, Math.max(0.25, Math.min(0.75, s)), [], (h, x) => tried(h, x, better))) done = true;
      }
    }
    return done;
  }
  /** Does the map itself run the right way round in the middle of the triangle v, here (k = 0) or at the k-th of the other shapes? (Asked of a triangle a hundredth as large.) */
  const runsOn = (v, k) => {
    const leaf = share(...v), at = v.map((x) => [U[3 * x] / U[3 * x + 2], U[3 * x + 1] / U[3 * x + 2]]), mid = [0, 1].map((i) => (at[0][i] + at[1][i] + at[2][i]) / 3), E = [];
    for (const a of at) {
      const x = mid[0] + 0.01 * (a[0] - mid[0]), y = mid[1] + 0.01 * (a[1] - mid[1]), l = 1 / Math.sqrt(1 - x * x - y * y);
      u[0] = x * l; u[1] = y * l; u[2] = l;
      const d = k && deepIn ? deepIn(u, leaf) : null;
      if (k) shapes[k - 1](u, leaf, p, d && !(d.r < 1e-7) ? d : undefined); else place(u, leaf, p);
      E.push(p[0], p[1], p[2]);
    }
    return areaIn(E, 0, 1, 2) > 0;
  };
  /** How much of a triangle lies the wrong way round, by its area: here, and at the other shapes. */
  const wrong = (t) => proofs.reduce((sum, Q) => sum + Math.max(0, -areaIn(Q, ...t)), Math.max(0, -sense * round(...t)));
  /** Does cutting the edge h at the share s leave less of the triangles on it the wrong way round? (Half of a side has a quarter of its bend. Where the map itself runs back on itself the parts are as wrong as the whole.) */
  const rights = (h, s) => { let was = 0, now = 0; tried(h, s, (t, one, two) => { was += wrong(t); now += wrong(one) + wrong(two); return true; }); return now < RIGHTS * was; };
  /**
   * What lies the wrong way round after all that, here or at one of the other shapes, though the map runs the right way round there: its longest side at that shape is bent by more than the
   * triangle is high, and is cut in the middle, as in `straighten`. The one beside it may have to be cut in its turn: a few rounds, with the mending between them. (Where the map runs back
   * on itself, as it does in a few places when a surface is bent as far as that, no cutting helps, and each cut makes more of them.) And where the side is one of a bundle of thin triangles, between
   * corners that stand a hair apart at either end, the middle of it lies beyond them all: so two of those corners are made one, though the figure moves by twice what it otherwise may. Says whether anything was done.
   */
  function* unbend() {
    const bent = [], at = [P, ...proofs];
    let done = false;
    for (let t = 0; t < T.length; t += 3) {
      if (!(t & 127)) yield* rest();
      const was = [T[t], T[t + 1], T[t + 2]], k = at.findIndex((Q, i) => areaIn(Q, ...was) < 0 && runsOn(was, i));
      if (k >= 0) bent.push({ t, was, Q: at[k] });
    }
    for (const { t, was, Q } of bent) {
      if (!was.every((x, i) => T[t + i] === x)) continue;
      const long = was.map((a, i) => { const b = was[(i + 1) % 3], x = Q[3 * a] - Q[3 * b], y = Q[3 * a + 1] - Q[3 * b + 1], z = Q[3 * a + 2] - Q[3 * b + 2]; return x * x + y * y - z * z; }), k = long.indexOf(Math.max(...long)), a = was[k], b = was[(k + 1) % 3];
      if (inPlane(a, b) < BESIDE_WIDE ** 2 && onFigure(a, b) < (BESIDE * size) ** 2) continue;
      if (cutSewn(t + k, 0.5, [], rights)) { done = true; continue; }
      const g = twin[t + k];
      if ([t + k, next(t + k), last(t + k), ...(g < 0 ? [] : [last(g)])].some((h) => { const least = 0.99 * Math.min(STEADY, weakest([roundOf(h).out])); return nearTo(h).some((w) => without(h, least, w, 2)); })) done = true;
    }
    return done;
  }
  /**
   * A triangle that no other diagonal sets right lies the wrong way round because its longest side is bent, on the map, by more than the triangle is high. Cut in the middle, the side's halves
   * are bent by a quarter of that each, and the triangle is as high as before. (On the cell it lies the right way round, and so it comes right in a few rounds: all but where its corners are
   * as good as in a row there too. So a side is not cut whose two ends are one corner too many already.)
   */
  function* straighten() {
    for (let r = 0; r < 8; r++) {
      const touched = [], bent = [];
      for (let t = 0; t < T.length; t += 3) if (!(sense * round(T[t], T[t + 1], T[t + 2]) > 0)) bent.push({ t, was: [T[t], T[t + 1], T[t + 2]] });
      if (!bent.length) return;
      for (const { t, was } of bent) {
        const { k, far } = longest(t), short = far < BESIDE_WIDE ** 2 && onFigure(T[t + k], T[next(t + k)]) < (BESIDE * size) ** 2;
        if (!short && was.every((v, i) => T[t + i] === v)) cutSewn(t + k, 0.5, touched);
      }
      if (!touched.length) return;
      yield* turning([...new Set(touched)]);
    }
  }
  /** Even the whole sheet out: the diagonals, and then the edges that have to stay, a round of cutting at a time. */
  function* evenOut() {
    const all = [];
    for (let h = 0; h < T.length; h++) if (twin[h] > h) all.push(h);
    yield* turning(all);
    yield* straighten();
    for (let r = 0; r < ROUNDS && (yield* cutFlats()); r++);
  }
  function* cutFlats() {
    // which edges have a flat triangle leaning on them, the flattest first
    const flats = [];
    for (let t = 0; t < T.length; t += 3) {
      if (!(t & 511)) yield* rest();
      const { k, s, far, one, two } = longest(t);
      if (far > LEAST * LEAST && onFigure(T[t + k], T[t + ((k + 1) % 3)]) > (SHORT * size) ** 2 && one > 0 && two > 0 && (one + two - far) / (2 * Math.sqrt(one * two)) < BLUNT) flats.push({ h: t + k, a: T[t + k], b: T[t + ((k + 1) % 3)], s, how: far / (one + two) });
    }
    if (!flats.length) return false;
    flats.sort((x, y) => y.how - x.how);
    const touched = [], done = new Set();
    for (const { h, a, b, s } of flats) {
      yield* rest();
      // (its triangle was cut already, this round)
      if (T[h] !== a || T[next(h)] !== b) continue;
      // (only where the edge has to stay: a flat triangle inside, that the rule leaves as it is, has a neighbour as flat, and cutting makes more of them)
      if (twin[h] >= 0) { const c = T[last(h)], d = T[last(twin[h])]; if (!(fair(a, b, c, d) < -1e-9) || free(a, b, c, d)) continue; }
      const of = (e) => [e, twin[e]].filter((x) => x >= 0).map((x) => Math.floor(x / 3)), all = [];
      if (cutSewn(h, s, touched, (e, x) => { all.push(...of(e)); return !of(e).some((x) => done.has(x)) && fits(e, x); })) for (const x of all) done.add(x);
    }
    yield* turning([...new Set(touched)]);
    return true;
  }
  yield* evenOut();

  // ---- in the collar of a cut, where a twist slides the pattern along it, rows each as far from the cut all along: a triangle between two of them keeps its way round at any twist
  if (deepIn) {
    // (a point as near to a row as no cut would be told from it is on it)
    const at = depthOf = (v) => { u[0] = U[3 * v]; u[1] = U[3 * v + 1]; u[2] = U[3 * v + 2]; const d = deepIn(u, piece[v]), k = d && Math.round(d.r * d.rows); return d && Math.abs(d.r - k / d.rows) < 1e-4 ? { ...d, r: k / d.rows } : d; };
    const down = [], onCut = (x) => x && x.r < 1e-7;
    for (let v = 0; v < n; v++) { if (!(v & 127)) yield* rest(); down.push(at(v)); }
    const most = (deep = down).reduce((x, d) => (d ? Math.max(x, d.rows) : x), 0);
    /** Where the edge from a to b crosses the k-th row of a collar: { s: the share of the way, to: how deep the new point is }, or null. */
    const crossing = (a, b, k) => {
      const A = deep[a], B = deep[b];
      if ((!A && !B) || (onCut(A) && onCut(B))) return null;
      for (const X of A && B && A.id !== B.id && !onCut(A) && !onCut(B) ? [A, B] : [onCut(A) ? B : A || B]) {
        // (a point on the cut itself is in the collar on either side of it: in that of the edge's other end, or of the edge)
        let to = X;
        if (!to || onCut(to)) { const leaf = share(a, b); if (leaf < 0) return null; spot(a, b, onCut(A) ? 0.02 : 0.98); to = deepIn(u, leaf); }
        if (!to || k > to.rows) continue;
        const { id } = to, row = k / to.rows, rOf = (x) => (onCut(x) ? 0 : x && x.id === id ? x.r : 2), ra = rOf(A), rb = rOf(B);
        if (!((ra < row - 1e-4 && rb > row + 1e-4) || (rb < row - 1e-4 && ra > row + 1e-4))) continue;
        const leaf = share(a, b), f = (s) => { spot(a, b, s); return Math.min(2, deepIn(u, leaf, id)) - row; };
        if (leaf < 0) continue;
        // (between the two by the straight line through them, the end that stays put counting half as much each time)
        let s0 = 0, s1 = 1, f0 = ra - row, f1 = rb - row, s = 0.5, side = 0;
        for (let i = 0; i < 14; i++) {
          s = (s0 * f1 - s1 * f0) / (f1 - f0);
          const x = f(s);
          if (Math.abs(x) < 1e-6) break;
          if (x > 0 === f1 > 0) { s1 = s; f1 = x; if (side === 1) f0 /= 2; side = 1; } else { s0 = s; f0 = x; if (side === -1) f1 /= 2; side = -1; }
        }
        if (s > 1e-4 && s < 1 - 1e-4) return { s, to: { ...to, r: row } };
      }
      return null;
    };
    // (one row after another: an edge that a cut adds starts on that row, and does not cross it)
    for (let k = 1; k <= most; k++) for (let h = 0; h < T.length; h++) {
      if (!(h & 127)) yield* rest();
      if (twin[h] > h) continue;
      const a = T[h], b = T[next(h)], x = still.has(way(a, b)) ? null : crossing(a, b, k);
      if (!x || (x.s < HAIR && shift(h, a, b, x.s, x.to, upright)) || (x.s > 1 - HAIR && shift(h, b, a, 1 - x.s, x.to, upright))) continue;
      for (const v of cutSewn(h, x.s, []) || []) deep[v] = x.to;
    }
    // (they cut slivers off)
    yield* evenOut();
  }

  for (const _ of shapes) proofs.push(new Array(3 * n));
  for (let v = 0; v < n; v++) { if (!(v & 63)) yield* rest(); proofed(v); }
  for (const Q of proofs) {
    const here = new Array(n).fill(1e-300), there = new Array(n).fill(1e-300);
    for (let t = 0; t < T.length; t += 3) { if (!(t & 511)) yield* rest(); const v = [T[t], T[t + 1], T[t + 2]], x = Math.abs(areaIn(P, ...v)), y = Math.abs(areaIn(Q, ...v)); for (const i of v) { here[i] += x; there[i] += y; } }
    grown.push(there.map((x, i) => x / here[i]));
  }
  // (what cannot go for the corners round it may once some of those have gone)
  for (let r = 0; r < 3 && (yield* thin(r > 0)); r++);
  for (let r = 0; r < 6 && (yield* mend()); r++);
  // (nor does the mending, which moves corners and cuts sides, leave them all apart)
  if (yield* thin(true)) for (let r = 0; r < 3 && (yield* mend()); r++);
  for (let r = 0; r < 6 && (yield* unbend()); r++) yield* mend();
  yield* rest();

  // (the points that are on no triangle any more are left out)
  const to = new Int32Array(n).fill(-1), kept = [];
  for (const v of T) to[v] = 0;
  for (let v = 0; v < n; v++) if (!to[v]) { to[v] = kept.length; kept.push(v); }
  yield* rest();
  const of = (list, k, Row) => { const out = new Row(k * kept.length); kept.forEach((v, i) => { for (let j = 0; j < k; j++) out[k * i + j] = list[k * v + j]; }); return out; };
  yield* rest();
  const mate = new Int32Array(T.length).fill(-1);
  for (const [key, h] of open) { const o = still.has(key) ? null : sewn.get(key); mate[h] = still.has(key) ? -2 : o ? open.get(way(o[0], o[1])) ?? open.get(way(o[1], o[0])) ?? -1 : -1; }
  return {
    U: of(U, 3, Float64Array), piece: of(piece, 1, Int32Array), pos: of(pos, 3, Float32Array), tile: of(tile, 2, Float32Array),
    tri: (kept.length > 65535 ? Uint32Array : Uint16Array).from(T, (v) => to[v]), fade: fade && of(fade, 1, Float32Array),
    deep: deep && kept.map(deepOf), sides: { twin: Int32Array.from(twin), mate }, seen: [P, ...proofs].map((Q) => of(Q, 3, Float64Array)),
  };
}
