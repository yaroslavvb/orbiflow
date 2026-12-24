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
// In the collar of a cut, where a twist slides the pattern, the sheet is then cut in rows along the cut.
//
//   evened(cut, place, lines, deepIn)  -> a sheet of the same form     cut: what skin-cut.js made ({ U, piece, pos, tile, tri, fade }); place(u, piece, out): the map; lines: its creases; deepIn: how deep in a collar a point is
//   withRimsSewn(mesh)                 -> its triangles, those along a rim given the points of a rim that lies on theirs
//   onLines(scene, pos, lines)         -> { scene, pos } for skin-cut.js: the points that stand very near one of the lines put on it

import { footOn, mdot } from './hyp.js';

/** How much the lengths in the pattern count beside those on the figure. */
const PATTERN = 0.9;
/** No corner is left blunter than this in the pattern, by its cosine, where cutting an edge can see to that. */
const BLUNT = Math.cos((145 * Math.PI) / 180);
/** An edge shorter than this in the pattern (the plane's own unit), or than that share of the figure's size on the figure, is not cut: up a cusp's needle the corners stay as they are. */
const LEAST = 2e-3, SHORT = 1.5e-3;
/** How far the figure's surface may move where the diagonal of four corners is changed, and how near together two of its points are one: shares of the figure's size. */
const MOVED = 1.5e-3, NEAR = 3e-6;
const ROUNDS = 5;
/** A line or a row that crosses an edge nearer to its end than this share of it goes through the end: the end is moved onto it. */
const HAIR = 0.04;

const next = (h) => (h % 3 === 2 ? h - 2 : h + 1), last = (h) => (h % 3 ? h - 1 : h + 2);
const way = (a, b) => a * 1e7 + b;

/** The edges of the rim that are sewn to another on the figure: by an edge's way(a, b) the two points [a, b] stand on; and the set of those where more than two are, which are left alone. */
function seams(rim, pos, near) {
  const id = new Map(), grid = new Map(), by = new Map(), to = new Map(), still = new Set(), k = 1 / (4 * near);
  for (const i of new Set(rim.flat())) {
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
export function onLines(scene, pos, lines) {
  const { mesh } = scene.hyp, { tri } = mesh, U = Float64Array.from(mesh.U), X = Float64Array.from(mesh.X), at = Float32Array.from(pos), n = U.length / 3, far = (n0) => (v) => mdot([U[3 * v], U[3 * v + 1], U[3 * v + 2]], n0) / U[3 * v + 2];
  const rim = new Map(), beside = Array.from({ length: n }, () => []);
  for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) { const a = tri[t + k], b = tri[t + ((k + 1) % 3)], key = Math.min(a, b) * n + Math.max(a, b); rim.set(key, !rim.has(key)); beside[a].push(t); }
  const onRim = new Uint8Array(n);
  for (const [key, one] of rim) if (one) { onRim[Math.floor(key / n)] = 1; onRim[key % n] = 1; }
  const col = (A, v) => [A[3 * v], A[3 * v + 1], A[3 * v + 2]], det = (a, b, c) => a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  let any = false;
  for (const line of lines) {
    const d = far(line), D = Float64Array.from({ length: n }, (_, v) => d(v)), moves = [];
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

export function evened(cut, place, lines = [], deepIn = null) {
  const flat = cut.U.length === 3 * cut.piece.length, U = flat ? Array.from(cut.U) : cut.U.flat(), piece = Array.from(cut.piece), pos = Array.from(cut.pos), tile = Array.from(cut.tile), fade = cut.fade ? Array.from(cut.fade) : null;
  const T = Array.from(cut.tri), twin = new Array(T.length).fill(-1), P = [], u = [0, 0, 0], p = [0, 0, 0];
  let n = piece.length, size = 0;
  const map = (v, leaf) => { u[0] = U[3 * v]; u[1] = U[3 * v + 1]; u[2] = U[3 * v + 2]; return place(u, leaf, p); };
  for (let v = 0; v < n; v++) { map(v, piece[v]); P.push(p[0], p[1], p[2]); }
  for (let i = 0; i < pos.length; i++) size = Math.max(size, Math.abs(pos[i] - pos[i % 3]));

  // ---- every edge by its two sides: the side h of a triangle runs from the corner T[h] to T[next(h)], twin[h] is the same edge as its neighbour has it
  const open = new Map();
  for (let h = 0; h < T.length; h++) {
    const a = T[h], b = T[next(h)], g = open.get(way(b, a));
    if (g === undefined) { open.set(way(a, b), h); continue; }
    twin[h] = g; twin[g] = h; open.delete(way(b, a));
  }
  const { to: sewn, still } = seams([...open.values()].map((h) => [T[h], T[next(h)]]), pos, NEAR * size);
  const pair = (h, g) => { twin[h] = g; if (g >= 0) twin[g] = h; else open.set(way(T[h], T[next(h)]), h); };
  /** Which crease a point is on: a number for each, as bits. */
  const creases = [], creasesOf = (v) => { let on = 0; lines.forEach((l, k) => { if (Math.abs(U[3 * v] * l[0] + U[3 * v + 1] * l[1] - U[3 * v + 2] * l[2]) < 1e-7 * U[3 * v + 2]) on += 2 ** (k % 48); }); return on; };
  for (let v = 0; v < n; v++) creases.push(lines.length ? creasesOf(v) : 0);
  const both = (x, y) => { if (!x || !y) return false; for (let k = 0; k < 48 && k < lines.length; k++) if (Math.floor(x / 2 ** k) % 2 && Math.floor(y / 2 ** k) % 2) return true; return false; };

  /** The square of the straight way between two points, in the pattern and on the figure. */
  const inPlane = (a, b) => { const x = P[3 * a] - P[3 * b], y = P[3 * a + 1] - P[3 * b + 1], z = P[3 * a + 2] - P[3 * b + 2]; return x * x + y * y - z * z; };
  const onFigure = (a, b) => { const x = pos[3 * a] - pos[3 * b], y = pos[3 * a + 1] - pos[3 * b + 1], z = pos[3 * a + 2] - pos[3 * b + 2]; return x * x + y * y + z * z; };
  /** Six times the volume under three places: which way round they run in the pattern. */
  const round = (a, b, c) => {
    const x = P[3 * a], y = P[3 * a + 1], z = P[3 * a + 2], x1 = P[3 * b] - x, y1 = P[3 * b + 1] - y, z1 = P[3 * b + 2] - z, x2 = P[3 * c] - x, y2 = P[3 * c + 1] - y, z2 = P[3 * c + 2] - z;
    return x * (y1 * z2 - z1 * y2) + y * (z1 * x2 - x1 * z2) + z * (x1 * y2 - y1 * x2);
  };
  /** The cotangent of the corner c across from the edge from a to b: in the pattern, on the hyperbolic plane; and on the figure. */
  const cotPlane = (c, a, b) => { const x = inPlane(c, a), y = inPlane(c, b); return ((x + y - inPlane(a, b)) / 2 + (x * y) / 4) / Math.max(1e-300, Math.abs(round(a, b, c))); };
  const cotFigure = (c, a, b) => { const x = onFigure(c, a), y = onFigure(c, b), d = (x + y - onFigure(a, b)) / 2; return d / Math.sqrt(Math.max(1e-300, x * y - d * d)); };
  const fair = (a, b, c, d) => PATTERN * (cotPlane(c, a, b) + cotPlane(d, a, b)) + (1 - PATTERN) * (cotFigure(c, a, b) + cotFigure(d, a, b));
  let sum = 0;
  for (let t = 0; t < T.length; t += 3) sum += Math.sign(round(T[t], T[t + 1], T[t + 2]));
  const sense = Math.sign(sum) || 1;
  /** The one piece of the tile that all these points are on, a point of a fold being on two; −1 where there is none. */
  const share = (...v) => {
    if (v.every((x) => piece[x] === piece[v[0]])) return piece[v[0]];
    return [...new Set(v.map((x) => piece[x]))].find((leaf) => v.every((x) => { if (piece[x] === leaf) return true; map(x, leaf); return Math.hypot(p[0] - P[3 * x], p[1] - P[3 * x + 1]) < 1e-6 * p[2]; })) ?? -1;
  };
  const vec = (a, b) => [pos[3 * b] - pos[3 * a], pos[3 * b + 1] - pos[3 * a + 1], pos[3 * b + 2] - pos[3 * a + 2]], cross = (x, y) => [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], dot = (x, y) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
  /** Do both points stand on one row of a collar? (`deep`: how deep each is in one, once the rows are cut) */
  let deep = null, depthOf = null;
  const onRow = (a, b) => { const A = deep && deep[a], B = deep && deep[b]; return !!A && !!B && A.id === B.id && Math.abs(A.r - B.r) < 1e-7 && Math.abs(A.r * A.rows - Math.round(A.r * A.rows)) < 1e-6; };
  /** Do two points stand on one line that has to stay: a crease of the map, or a row? */
  const onLine = (a, b) => both(creases[a], creases[b]) || onRow(a, b);
  /** May the edge from a to b, between the corners c and d, give way to the one from c to d? (Not where that leaves a triangle with all its corners on one line: a row bends a little, and a crease does not.) */
  const free = (a, b, c, d, wrong = false) => {
    if (c === d || onLine(a, b) || (onLine(c, d) && (onLine(a, c) && onLine(a, d) || onLine(b, c) && onLine(b, d))) || !(sense * round(a, d, c) > 0) || !(sense * round(d, b, c) > 0) || share(a, b, c, d) < 0) return false;
    const ab = vec(a, b), ac = vec(a, c), ad = vec(a, d), cd = vec(c, d), x = cross(ab, cd), l = Math.hypot(...x);
    if (!(l > 0) || Math.abs(dot(ac, x)) > MOVED * size * l) return false;
    // (and on the figure the two new triangles look the way the two old ones did; but a triangle that lies the wrong way round in the pattern gives way for as little as that)
    if (wrong) return true;
    const N = cross(ab, ac), M = cross(ad, ab), one = cross(ad, ac), two = cross(vec(d, b), vec(d, c));
    return dot(one, N) > 0 && dot(one, M) > 0 && dot(two, N) > 0 && dot(two, M) > 0;
  };
  /** The other diagonal, wherever it is the fairer one, or where one of the two triangles lies the wrong way round. */
  const turn = (queue) => {
    const waits = new Set(queue);
    for (let left = 30 * T.length; queue.length && left > 0; left--) {
      const h = queue.pop(), g = twin[h];
      waits.delete(h);
      if (g < 0) continue;
      const nh = next(h), lh = last(h), ng = next(g), lg = last(g), a = T[h], b = T[nh], c = T[lh], d = T[lg];
      const wrong = !(sense * round(a, b, c) > 0) || !(sense * round(b, a, d) > 0), now = wrong ? -Infinity : fair(a, b, c, d);
      if (!(now < -1e-9) || !(wrong || fair(c, d, a, b) > now + 1e-9) || !free(a, b, c, d, wrong)) continue;
      const ad = twin[ng], bc = twin[nh];
      // (a corner with three triangles round it: turned, two of them would lie on one another)
      if ((ad >= 0 && T[last(ad)] === c) || (bc >= 0 && T[last(bc)] === d)) continue;
      T[nh] = d; T[ng] = c;                                                  // a b c and b a d: a d c and b c d
      pair(h, ad); pair(g, bc); pair(nh, ng);
      for (const e of [h, g, lh, lg]) if (twin[e] >= 0 && !waits.has(e) && !waits.has(twin[e])) { waits.add(e); queue.push(e); }
    }
  };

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

  /** Would a new point at the share s of the edge h leave the triangles on it the right way round? (The map bends an edge a little, and the corner of a very flat triangle may stand nearer to it than that.) */
  const fits = (h, s) => {
    const a = T[h], b = T[next(h)], leaf = share(a, b);
    spot(a, b, s); place(u, leaf < 0 ? piece[a] : leaf, p); P.push(p[0], p[1], p[2]);
    const good = (x, y, z) => sense * round(x, y, z) > 0, ok = [h, twin[h]].every((g) => { if (g < 0) return true; const x = T[g], y = T[next(g)], z = T[last(g)]; return !good(x, y, z) || (good(x, n, z) && good(n, y, z)); });
    P.length = 3 * n;
    return ok;
  };
  /** The sides that run out of the corner T[h], one for each triangle round it; `closed`: they go all the way round. */
  const roundOf = (h) => {
    const out = [h];
    for (let g = twin[last(h)]; g !== h; g = twin[last(g)]) { if (g < 0) { for (let e = twin[h]; e >= 0; e = twin[next(e)]) out.unshift(next(e)); return { out, closed: false }; } out.push(g); }
    return { out, closed: true };
  };
  /**
   * May the corner v be moved along the edge between it and w? Not off a crease or a row. On the rim it stays on it, and on the fold between two pieces of the tile on that, where they run on
   * straight there. → the sides that run out of it, or null.
   */
  const loose = (v, w, h) => {
    if (creases[v] || (deep && deep[v] && Math.abs(deep[v].r * deep[v].rows - Math.round(deep[v].r * deep[v].rows)) < 1e-6)) return null;
    const { out, closed } = roundOf(h), leaf = out.map((g) => share(T[g], T[next(g)], T[last(g)])), ends = [];
    if (leaf.includes(-1)) return null;
    // (the edges it may be moved along: all of them, or the two that part the pieces, or the rim's two)
    if (!closed) ends.push(T[next(out[0])], T[last(out[out.length - 1])]); else out.forEach((g, i) => { if (leaf[i] !== leaf[(i + leaf.length - 1) % leaf.length]) ends.push(T[next(g)]); });
    if (!closed && leaf.some((x) => x !== leaf[0])) return null;
    if (!ends.length) return out;
    if (ends.length !== 2 || !ends.includes(w)) return null;
    const [a, b] = ends.map((x) => [U[3 * x] / U[3 * x + 2] - U[3 * v] / U[3 * v + 2], U[3 * x + 1] / U[3 * x + 2] - U[3 * v + 1] / U[3 * v + 2]]), l = Math.hypot(...a) * Math.hypot(...b);
    return a[0] * b[0] + a[1] * b[1] < 0 && Math.abs(a[0] * b[1] - a[1] * b[0]) < 1e-7 * l ? out : null;
  };
  /**
   * The corner v moved along the edge h between it and w, the share s of the way to w, and the one it is sewn to with it: onto a row that passes within a hair of it (`to`: how deep that
   * is), or where it stands better. Says whether it could be, with every triangle round it the right way round.
   */
  const shift = (h, v, w, s, to) => {
    const at = (g, x) => (T[g] === x ? g : next(g)), moves = [{ v, w, out: loose(v, w, at(h, v)) }];
    // (sideOut: the side at whose start the corner is; at the edge's far end it is the next one of the triangle)
    if (!moves[0].out) return false;
    if (twin[h] < 0) {
      const o = sewn.get(way(v, w));
      if (still.has(way(v, w))) return false;
      if (o) {
        // (its other edge of the rim has to be sewn to one with the same corner)
        const { out } = moves[0], ends = [T[next(out[0])], T[last(out[out.length - 1])]], u = ends[0] === w ? ends[1] : ends[0], q = sewn.get(way(v, u)), g = open.get(way(o[0], o[1])) ?? open.get(way(o[1], o[0]));
        if (!q || q[0] !== o[0] || g === undefined || o[0] === v) return false;
        const one = loose(o[0], o[1], at(g, o[0]));
        if (!one) return false;
        moves.push({ v: o[0], w: o[1], out: one });
      }
    }
    const was = moves.map(({ v: x }) => ({ x, U: U.slice(3 * x, 3 * x + 3), P: P.slice(3 * x, 3 * x + 3), pos: pos.slice(3 * x, 3 * x + 3), tile: tile.slice(2 * x, 2 * x + 2), fade: fade && fade[x] }));
    // (on the figure no more of the triangles there may look away from where they all looked before)
    const faces = ({ out }) => out.map((g) => cross(vec(T[g], T[next(g)]), vec(T[g], T[last(g)]))), look = moves.map((x) => faces(x).reduce((sum, f) => [sum[0] + f[0], sum[1] + f[1], sum[2] + f[2]], [0, 0, 0]));
    const away = () => moves.reduce((k, x, i) => k + faces(x).filter((f) => !(dot(f, look[i]) > 0)).length, 0), before = away();
    for (const x of moves) putBetween(x.v, x.v, x.w, s);
    if (moves.every(({ out }) => out.every((g) => sense * round(T[g], T[next(g)], T[last(g)]) > 0)) && away() <= before) { if (deep) for (const x of moves) deep[x.v] = to || depthOf(x.v); return true; }
    for (const x of was) { for (let k = 0; k < 3; k++) { U[3 * x.x + k] = x.U[k]; P[3 * x.x + k] = x.P[k]; pos[3 * x.x + k] = x.pos[k]; } tile[2 * x.x] = x.tile[0]; tile[2 * x.x + 1] = x.tile[1]; if (fade) fade[x.x] = x.fade; }
    return false;
  };

  /** A triangle that is still the wrong way round is a flat one, with a corner a hair beyond the edge across from it: that corner is moved a little along another of its edges. */
  const mend = () => {
    for (let t = 0; t < T.length; t += 3) {
      if (sense * round(T[t], T[t + 1], T[t + 2]) > 0) continue;
      [t, t + 1, t + 2].some((h) => { const { out } = roundOf(h); return [0.03, 0.1, 0.25].some((s) => out.some((g) => shift(g, T[h], T[next(g)], s, null))); });
    }
  };
  /** Even the whole sheet out: the diagonals, and then the edges that have to stay, a round of cutting at a time. */
  const evenOut = () => {
    turn(T.map((_, h) => h).filter((h) => twin[h] > h));
    for (let r = 0; r < ROUNDS; r++) if (!cutFlats()) break;
    mend();
  };
  const cutFlats = () => {
    // which edges have a flat triangle leaning on them, the flattest first
    const flats = [];
    for (let t = 0; t < T.length; t += 3) {
      const s = [inPlane(T[t], T[t + 1]), inPlane(T[t + 1], T[t + 2]), inPlane(T[t + 2], T[t])], k = s[0] >= s[1] && s[0] >= s[2] ? 0 : s[1] >= s[2] ? 1 : 2, far = s[k], one = s[(k + 2) % 3], two = s[(k + 1) % 3];
      // (one: from the edge's first end to the corner across from it, two: from there to its other end)
      if (far > LEAST * LEAST && onFigure(T[t + k], T[t + ((k + 1) % 3)]) > (SHORT * size) ** 2 && one > 0 && two > 0 && (one + two - far) / (2 * Math.sqrt(one * two)) < BLUNT) flats.push({ h: t + k, a: T[t + k], b: T[t + ((k + 1) % 3)], s: Math.max(0.1, Math.min(0.9, (one + far - two) / (2 * far))), how: far / (one + two) });
    }
    if (!flats.length) return false;
    flats.sort((x, y) => y.how - x.how);
    const touched = [], done = new Set();
    for (const { h, a, b, s } of flats) {
      // (its triangle was cut already, this round)
      if (T[h] !== a || T[next(h)] !== b) continue;
      // (only where the edge has to stay: a flat triangle inside, that the rule leaves as it is, has a neighbour as flat, and cutting makes more of them)
      if (twin[h] >= 0) { const c = T[last(h)], d = T[last(twin[h])]; if (!(fair(a, b, c, d) < -1e-9) || free(a, b, c, d)) continue; }
      if (still.has(way(a, b)) || done.has(Math.floor(h / 3)) || (twin[h] >= 0 && done.has(Math.floor(twin[h] / 3)))) continue;
      const o = twin[h] < 0 ? sewn.get(way(a, b)) : null;
      let g = -1, back = false;
      if (o) { g = open.get(way(o[0], o[1])) ?? -1; if (g < 0) { g = open.get(way(o[1], o[0])) ?? -1; back = true; } if (g < 0 || done.has(Math.floor(g / 3))) continue; }
      if (!fits(h, s) || (g >= 0 && !fits(g, back ? 1 - s : s))) continue;
      done.add(Math.floor(h / 3)); if (twin[h] >= 0) done.add(Math.floor(twin[h] / 3)); if (g >= 0) done.add(Math.floor(g / 3));
      const v = halve(h, s, touched);
      if (g < 0) continue;
      const w = halve(g, back ? 1 - s : s, touched);
      sew(sewn, a, v, o[0], w); sew(sewn, v, b, w, o[1]);
    }
    turn([...new Set(touched)]);
    return true;
  };
  evenOut();

  // ---- in the collar of a cut, where a twist slides the pattern along it, rows each as far from the cut all along: a triangle between two of them keeps its way round at any twist
  if (deepIn) {
    // (a point as near to a row as no cut would be told from it is on it)
    const at = depthOf = (v) => { u[0] = U[3 * v]; u[1] = U[3 * v + 1]; u[2] = U[3 * v + 2]; const d = deepIn(u, piece[v]), k = d && Math.round(d.r * d.rows); return d && Math.abs(d.r - k / d.rows) < 1e-4 ? { ...d, r: k / d.rows } : d; };
    const most = (deep = piece.map((_, v) => at(v))).reduce((x, d) => (d ? Math.max(x, d.rows) : x), 0), onCut = (x) => x && x.r < 1e-7;
    /** Where the edge from a to b crosses the k-th row of a collar: { s: the share of the way, to: how deep the new point is }, or null. */
    const crossing = (a, b, k) => {
      const A = deep[a], B = deep[b];
      if ((!A && !B) || (onCut(A) && onCut(B))) return null;
      for (const X of A && B && A.id !== B.id && !onCut(A) && !onCut(B) ? [A, B] : [onCut(A) ? B : A || B]) {
        // (a point on the cut itself is in the collar on either side of it: in that of the edge's other end, or of the edge)
        let to = X;
        if (!to || onCut(to)) { const leaf = share(a, b); if (leaf < 0) return null; spot(a, b, onCut(A) ? 0.02 : 0.98); to = deepIn(u, leaf); }
        if (!to || k > to.rows) continue;
        const { id, rows } = to, row = k / rows, rOf = (x) => (onCut(x) ? 0 : x && x.id === id ? x.r : 2), ra = rOf(A), rb = rOf(B);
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
        if (s > 1e-4 && s < 1 - 1e-4) return { s, to: { id, r: row, rows } };
      }
      return null;
    };
    // (one row after another: an edge that a cut adds starts on that row, and does not cross it)
    for (let k = 1; k <= most; k++) for (let h = 0; h < T.length; h++) {
      if (twin[h] > h) continue;
      const a = T[h], b = T[next(h)], x = still.has(way(a, b)) ? null : crossing(a, b, k), o = x && twin[h] < 0 ? sewn.get(way(a, b)) : null;
      if (!x || (x.s < HAIR && shift(h, a, b, x.s, x.to)) || (x.s > 1 - HAIR && shift(h, b, a, 1 - x.s, x.to))) continue;
      let g = -1, back = false;
      if (o) { g = open.get(way(o[0], o[1])) ?? -1; if (g < 0) { g = open.get(way(o[1], o[0])) ?? -1; back = true; } if (g < 0) continue; }
      deep[halve(h, x.s, [])] = x.to;
      if (g < 0) continue;
      const v = n - 1, w = halve(g, back ? 1 - x.s : x.s, []);
      deep[w] = x.to;
      sew(sewn, a, v, o[0], w); sew(sewn, v, b, w, o[1]);
    }
    // (they cut slivers off)
    evenOut();
  }

  return {
    U: flat ? Float64Array.from(U) : Array.from({ length: n }, (_, i) => [U[3 * i], U[3 * i + 1], U[3 * i + 2]]), piece: flat ? Int32Array.from(piece) : piece, pos: Float32Array.from(pos), tile: Float32Array.from(tile),
    tri: n > 65535 ? Uint32Array.from(T) : Uint16Array.from(T), fade: fade && Float32Array.from(fade),
  };
}
