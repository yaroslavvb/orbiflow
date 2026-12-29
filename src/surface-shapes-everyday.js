// surface-shapes-everyday.js: things of every day, as a topologist sees them (pure: no page, no GL).
//
// Half of them are solids, and what is drawn is the skin of the clay, the dough or the plastic: a handle for every hole that goes
// right through, and nothing for a dent. The others are cloth: one sheet, with a rim where a head, an arm or a leg comes out.
//
// They are made as the things themselves are. What comes off a potter's wheel is turned (`turned`). A handle that he puts on is a
// level mesh of two bodies that run into each other (`level`, by surface-level.js), and a hole or a spout is drawn ring by ring
// (`drawn`); each is sewn into a window of the turned one (`sewn`). So a lip is a ring without a corner, and a handle has as many
// faces as it needs. The pretzel and the clothes are level meshes from end to end, and half a bagel is one chart.

import { add3 as add, cross3 as cross, norm3 as norm, sub3 as sub } from './gl-math.js';
import { levelMesh } from './surface-level.js';

const { PI, sqrt, abs, min, max, floor, round, cos, sin, atan2, exp, log } = Math, TAU = 2 * PI, DEG = PI / 180, NO_SEAMS = () => [];
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));

// ---------------------------------------------------------------------------------------------------------------
// Distances, less than 0 inside.

/** sqrt(a² + b²), and no more (Math.hypot takes ten times as long). */
const hyp = (a, b) => sqrt(a * a + b * b);
/** Two bodies as one, with a fillet between them: the lesser of two distances, less a little where they are nearly the same. (A cubic: its second slope has no step, and the light on it no edge.) */
const join = (a, b, k) => { const h = k - abs(a - b); return h > 0 ? min(a, b) - (h * h * h) / (6 * k * k) : min(a, b); };
/** What lies inside both, the edge between them rounded with the radius r. */
const both = (a, b, r) => (a > -r && b > -r ? hyp(a + r, b + r) - r : max(a, b));
/** About how far (x, y) is from the ellipse of half axes a and b: right near it. (The hair more: in the very middle it is less than 0 too.) */
const oval = (x, y, a, b) => { const e = hyp(x / a, y / b) + 1e-9; return (e * (e - 1)) / (hyp(x / (a * a), y / (b * b)) + 1e-9); };

/** Bézier's cubics, each by its four numbers, as one list of coefficients: the one that begins at C[o] at t, and its two slopes there. */
const cubics = (...rows) => Float64Array.from(rows.flatMap(([a, b, c, d]) => [a, 3 * (b - a), 3 * (a - 2 * b + c), d - a + 3 * (b - c)]));
const at = (C, o, t) => C[o] + t * (C[o + 1] + t * (C[o + 2] + t * C[o + 3])), slope = (C, o, t) => C[o + 1] + t * (2 * C[o + 2] + 3 * t * C[o + 3]), bend = (C, o, t) => 2 * C[o + 2] + 6 * t * C[o + 3];
/** A cubic B-spline along the rows of D, in Bézier's pieces, end to end: a piece's last point is the first of the next. */
const splined = (D) => D.slice(3).flatMap((d, i) => { const [a, b, c] = D.slice(i), on = (u, v, w) => u.map((x, k) => (x + 4 * v[k] + w[k]) / 6), mid = (u, v) => u.map((x, k) => (2 * x + v[k]) / 3); return [...(i ? [] : [on(a, b, c)]), mid(b, c), mid(c, b), on(b, c, d)]; });
/** Such pieces as cubics: for every piece one to each number of a row. */
const pieces = (P) => cubics(...range((P.length - 1) / 3, (j) => P[0].map((_, c) => range(4, (i) => P[3 * j + i][c]))).flat());

/** A body drawn along a curve, given in pieces: each point [x, y, z, h, w], where it is and how high and how wide the body is there. (h is measured in the plane of x and z and w along y: for a curve in the plane y = 0, or a body as wide as it is high.) Where the body comes back to itself it is joined to itself, by k. S: at how many places of a piece one looks for the nearest. */
function rope(P, k = 0, S = 4) {
  const n = (P.length - 1) / 3, M = n * S, C = pieces(P), X = new Float64Array(3 * M + 3), q = new Float64Array(M + 3).fill(Infinity), on = new Float64Array(M + 1);
  for (let m = 0; m <= M; m++) { const j = min(n - 1, floor(m / S)); for (let c = 0; c < 3; c++) X[3 * m + c] = at(C, 20 * j + 4 * c, m / S - j); }
  let count = 0, lx = Infinity, ly = 0, lz = 0;
  return (x, y, z) => {
    // (the next place asked about is mostly right beside the last: then the places found on the curve are where one begins, and one of Newton's steps does)
    const fresh = !((x - lx) ** 2 + (y - ly) ** 2 + (z - lz) ** 2 < 1e-4);
    if (fresh) {
      let least = Infinity;
      lx = x; ly = y; lz = z; count = 0;
      for (let m = 0, o = 0; m <= M; m++, o += 3) { const a = X[o] - x, b = X[o + 1] - y, c = X[o + 2] - z, l = (q[m + 1] = a * a + b * b + c * c); if (l < least) least = l; }
      least = (sqrt(least) + 0.52) ** 2;
      for (let m = 1; m <= M + 1; m++) if (q[m] < least && q[m] <= q[m - 1] && q[m] < q[m + 1]) on[count++] = (m - 1) / S;      // (the nearest place of each stretch of it that comes near)
    }
    let out = Infinity;
    for (let m = 0; m < count; m++) {
      let T = on[m], a = 0, b = 0, c = 0, o = 0, t = 0;
      for (let i = fresh ? 5 : 1; ; i--) {
        const j = min(n - 1, floor(T)); t = T - j; o = 20 * j;
        a = at(C, o, t) - x; b = at(C, o + 4, t) - y; c = at(C, o + 8, t) - z;
        if (!i) break;
        const u = slope(C, o, t), v = slope(C, o + 4, t), w = slope(C, o + 8, t), g = u * u + v * v + w * w;
        T = min(n, max(0, T - (a * u + b * v + c * w) / max(0.3 * g, g + a * bend(C, o, t) + b * bend(C, o + 4, t) + c * bend(C, o + 8, t))));
      }
      if (fresh) on[m] = T;
      const d = oval(hyp(a, c), b, at(C, o + 12, t), at(C, o + 16, t));
      out = m ? join(out, d, k) : d;
    }
    return out;
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Meshes.

/**
 * The line g(u, v) = 0 in a plane, from the point of it nearest to `from`, the lesser side on its left, until `stop` says so: [u, v, and the way out there]. No step is longer than `long`, nor bends by
 * more than `turn` degrees; and there is a point where v is one of the `marks`.
 */
function trace(g, from, { long, turn = 12, marks = [], stop }) {
  const e = 1e-4, put = (u, v) => {
    let a = 0, b = 0, q = 1;
    for (let t = 0; t < 6; t++) { const w = g(u, v); a = (g(u + e, v) - g(u - e, v)) / (2 * e); b = (g(u, v + e) - g(u, v - e)) / (2 * e); q = a * a + b * b || 1; u -= (w * a) / q; v -= (w * b) / q; if (abs(w) < 1e-12) break; }
    return [u, v, a / sqrt(q), b / sqrt(q)];
  };
  const rows = [put(...from)], least = cos(turn * DEG);
  for (;;) {
    if (rows.length === 600) throw new Error('surface-shapes-everyday: a line does not come to its end');
    const p = rows.at(-1), step = (s) => put(p[0] - s * p[3], p[1] + s * p[2]);
    let s = long, q;
    // (the way there has to agree with the line at both ends as well: else a step leaps over the foot of a pot)
    for (; ; s *= 0.8) { q = step(s); const a = q[0] - p[0], b = q[1] - p[1], l = least * hyp(a, b); if (s < 0.01 * long || (q[2] * p[2] + q[3] * p[3] > least && b * p[2] - a * p[3] > l && b * q[2] - a * q[3] > l)) break; }
    for (const m of marks) if ((p[1] - m) * (q[1] - m) < 0 && abs(p[1] - m) > 0.03 * long) q = step((s *= (m - p[1]) / (q[1] - p[1])));
    rows.push(q);
    if (stop(q)) break;
  }
  return rows;
}

/** A body turned about z: the line that f(r, 0, z) = 0 draws from the axis at the height z0 round to the axis again, in n columns. Where `open(x, y, z)` says so a face is left out, for something to be put on there. */
function turned(f, z0, { n, open = () => false, ...more }) {
  const rows = trace((r, z) => f(r, 0, z), [0, z0], { ...more, stop: ([r]) => r < 0.2 * more.long }), last = rows.length - 1, pos = [], nrm = [], tri = [];
  rows.forEach(([r, z, a, b], k) => { if (!k || k === last) { pos.push(0, 0, z); nrm.push(0, 0, Math.sign(b)); } else for (let i = 0; i < n; i++) { const c = cos((TAU * i) / n), s = sin((TAU * i) / n); pos.push(r * c, r * s, z); nrm.push(a * c, a * s, b); } });
  const id = (k, i) => (k === 0 ? 0 : k === last ? 1 + (last - 1) * n : 1 + (k - 1) * n + (i % n));
  for (let k = 0; k < last; k++) for (let i = 0; i < n; i++) {
    const r = (rows[k][0] + rows[k + 1][0]) / 2, w = (TAU * (i + 0.5)) / n, a = id(k, i), b = id(k, i + 1), c = id(k + 1, i + 1), d = id(k + 1, i);
    if (open(r * cos(w), r * sin(w), (rows[k][1] + rows[k + 1][1]) / 2)) continue;
    if (k) tri.push(a, b, c);
    if (k < last - 1) tri.push(a, c, d);
  }
  return { pos, nrm, tri };
}
/** A window in a turned body, about the direction of x (or, with to -1, of -x): so many degrees to either side, between two heights. How far a place is inside its edges. */
const pane = (to, half, lo, hi) => { const s = to * sin(half * DEG), c = cos(half * DEG); return (x, y, z) => min(x * s - abs(y) * c, z - lo, hi - z); };

/** A tube drawn ring by ring: f(a, s) for n angles a and the numbers `steps` along it. Its outside is where a and then s go counter-clockwise. */
function drawn(f, n, steps) {
  const pos = [], nrm = [], tri = [], e = 1e-4;
  steps.forEach((s, k) => { for (let i = 0; i < n; i++) {
    const w = (TAU * i) / n;
    pos.push(...f(w, s)); nrm.push(...norm(cross(sub(f(w + e, s), f(w - e, s)), sub(f(w, s + e), f(w, s - e)))));
    if (k) { const g = k * n + i, h = k * n + ((i + 1) % n); tri.push(g - n, h - n, h, g - n, h, g); }
  } });
  return { pos, nrm, tri };
}
/** Through a hole in a plate 2 t thick, its edges rounded by e: s goes along the plate's upper side, over the edge, down the wall (0 in the middle) and out below. How far beyond the wall that is, and how high. */
const lip = (s, e, t) => { const q = abs(s) - t + e, a = min(PI / 2, q / e); return q < 0 ? [0, -s] : [e * (1 - cos(a)) + max(0, q - (e * PI) / 2), (s < 0 ? 1 : -1) * (t - e + e * sin(a))]; };
/** The steps for `drawn` through such a hole: n over each edge, and a hair more of the plate. */
const lipSteps = (e, t, n) => { const down = [t - e + (e * PI) / 2 + 0.006, ...range(n + 1, (i) => t - e + (e * PI * (n - i)) / (2 * n))]; return [...down.map((v) => -v), ...down.reverse()]; };

/** The point p put onto f = 0 along the slope, in so many steps, and the way out there. */
function onto(f, p, steps) {
  const e = 1e-4;
  for (; ; steps--) {
    const [x, y, z] = p, g = [f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)];
    if (!steps) return [p, norm(g)];
    const s = (2 * e * f(x, y, z)) / (g[0] * g[0] + g[1] * g[1] + g[2] * g[2]);
    p = [x - s * g[0], y - s * g[1], z - s * g[2]];
  }
}
/**
 * levelMesh, and then more points where the sheet bends at once, as in the corner between an arm and a belly: a side that the sheet stands off by more than `off` in its middle (l w / 8, for an arc of length l that turns by w) is
 * halved there, for both triangles that share it; twice over. (So fine everywhere, a mesh has more than three times as many triangles.) cells: how many for the small picture, k < 1, which needs none of that, and for the stage.
 */
function level(k, { off, cells, ...how }) {
  const { pos, nrm, tri } = levelMesh({ ...how, cells: cells[k < 1 ? 0 : 1] }), much = (8 * off) ** 2;
  let from = tri;
  for (let t = 0; t < 2 && k === 1; t++) {
    const to = [], made = new Map();
    const middle = (a, b) => {
      const x = 3 * a, y = 3 * b, ll = (pos[x] - pos[y]) ** 2 + (pos[x + 1] - pos[y + 1]) ** 2 + (pos[x + 2] - pos[y + 2]) ** 2, key = min(a, b) * 1e6 + max(a, b);
      if (ll * (2 - 2 * (nrm[x] * nrm[y] + nrm[x + 1] * nrm[y + 1] + nrm[x + 2] * nrm[y + 2])) < much) return -1;
      if (!made.has(key)) { made.set(key, pos.length / 3); const [p, n] = onto(how.f, [(pos[x] + pos[y]) / 2, (pos[x + 1] + pos[y + 1]) / 2, (pos[x + 2] + pos[y + 2]) / 2], 2); pos.push(...p); nrm.push(...n); }
      return made.get(key);
    };
    for (let i = 0; i < from.length; i += 3) {
      let a = from[i], b = from[i + 1], c = from[i + 2], x = middle(a, b), y = middle(b, c), z = middle(c, a);
      if (x < 0 && y < 0 && z < 0) { to.push(a, b, c); continue; }
      while (x < 0) [a, b, c, x, y, z] = [b, c, a, y, z, x];
      if (y >= 0 && z >= 0) to.push(a, x, z, b, y, x, c, z, y, x, y, z); else if (y >= 0) to.push(x, b, y, x, y, c, x, c, a); else if (z >= 0) to.push(x, b, c, x, c, z, x, z, a); else to.push(x, b, c, x, c, a);
    }
    from = to;
  }
  return { pos, nrm, tri: from };
}

/** The loops along which a mesh of n points ends, each as its points in order, the sheet on the left. (Round a point inside, as many edges lead to a neighbour as come from it. What is left over at a point on an edge is the next one less the last: with their squares, that tells both.) */
function loopsOf(tri, n) {
  const D = new Float64Array(n), Q = new Float64Array(n), done = new Uint8Array(n), loops = [], next = (v) => (D[v] + Q[v] / D[v]) / 2;
  for (let t = 0; t < tri.length; t += 3) for (let c = 0; c < 3; c++) { const a = tri[t + c], b = tri[t + ((c + 1) % 3)]; D[a] += b; Q[a] += b * b; D[b] -= a; Q[b] -= a * a; }
  for (let v = 0; v < n; v++) if (D[v] && !done[v]) { const loop = []; for (let w = v; !done[w]; w = next(w)) { done[w] = 1; loop.push(w); } loops.push(loop); }
  return loops;
}
/**
 * Several meshes as one: each loop along which one of them ends is sewn to the loop that lies nearest to it, with a strip of triangles. Where the two run the same way round, the sheet comes
 * back there with its other side out (a surface with one side): the strip has points of its own along the second, lit the other way.
 */
function sewn(...parts) {
  const pos = [], nrm = [], tri = [], weld = [];
  for (const p of parts) { const from = pos.length / 3; for (const v of p.pos) pos.push(v); for (const v of p.nrm) nrm.push(v); for (const v of p.tri) tri.push(from + v); }
  for (let i = 0; i < pos.length / 3; i++) weld.push(i);
  const loops = loopsOf(tri, pos.length / 3), d2 = (a, b) => (pos[3 * a] - pos[3 * b]) ** 2 + (pos[3 * a + 1] - pos[3 * b + 1]) ** 2 + (pos[3 * a + 2] - pos[3 * b + 2]) ** 2;
  /** which way a loop turns; and how far two of them are apart: eight points of the one that has fewer from the other, and farther where the light on them differs (the two walls of a pot are nearer to each other than some windows are to what is put into them) */
  const way = (L) => L.reduce((s, v, i) => { const w = L[(i + 1) % L.length]; return add(s, cross(pos.slice(3 * v, 3 * v + 3), pos.slice(3 * w, 3 * w + 3))); }, [0, 0, 0]);
  const off = (A, B) => { if (A.length > B.length) return off(B, A); let s = 0; for (let i = 0; i < 8; i++) { let l = Infinity; const p = A[floor((i * A.length) / 8)]; for (const w of B) l = min(l, d2(p, w) * (4 - 3 * (nrm[3 * p] * nrm[3 * w] + nrm[3 * p + 1] * nrm[3 * w + 1] + nrm[3 * p + 2] * nrm[3 * w + 2]))); s += l; } return s; };
  while (loops.length) {
    const A = loops.pop(), away = loops.map((B) => off(A, B)), [L] = loops.splice(away.indexOf(min(...away)), 1), u = way(A), v = way(L), back = u[0] * v[0] + u[1] * v[1] + u[2] * v[2] > 0;
    // (the second is run against its own way: beside the first it runs as that does)
    const B = back ? L.map((p) => { for (let k = 0; k < 3; k++) { pos.push(pos[3 * p + k]); nrm.push(-nrm[3 * p + k]); } return weld.push(p) - 1; }) : L.reverse();
    const m = A.length, n = B.length, j0 = B.reduce((j, p, i) => (d2(A[0], p) < d2(A[0], B[j]) ? i : j), 0);
    for (let i = 0, j = 0; i < m || j < n;) {
      const a = A[i % m], b = B[(j0 + j) % n], a1 = A[(i + 1) % m], b1 = B[(j0 + j + 1) % n];
      if (j === n || (i < m && d2(a1, b) <= d2(a, b1))) { tri.push(a1, a, b); i++; } else { tri.push(a, b, b1); j++; }
    }
  }
  return { pos, nrm, tri, weld };
}

// ---------------------------------------------------------------------------------------------------------------
// Solids.

// The coffee mug (o). "A topologist is a man who doesn't know the difference between a doughnut and a coffee cup": John L. Kelley, General
// Topology, 1955, in a footnote on p. 88. A straight cup, hollow under the foot, and half a ring of oval section for the handle.
const foot = (r) => 0.045 * max(0, 1 - (r * r) / 0.64) ** 2, mugWall = (r, z) => both(r - 1, foot(r) - z, 0.14);
const mugEar = (x, y, z) => oval(oval(x - 0.98, z - 1.18, 0.68, 0.63), y, 0.11, 0.165), mugPane = pane(1, 30, 0.17, 2.17);
const mug = (k) => sewn(
  turned((x, y, z) => { const r = hyp(x, y); return both(max(mugWall(r, z), -both(r - 0.88, 0.17 - z, 0.3)), z - 2.26, 0.06); }, foot(0), { n: 72 * k, long: 0.16 / k, turn: 12 / k, marks: [0.17, 2.17], open: (x, y, z) => hyp(x, y) > 0.92 && mugPane(x, y, z) > 0 }),
  level(k, { off: 0.0015, f: (x, y, z) => join(mugWall(hyp(x, y), z), mugEar(x, y, z), 0.3), box: [[0.72, -0.54, 0.1], [1.84, 0.54, 2.24]], cells: [23, 40], keep: (x, y, z) => mugPane(x, y, z) - 0.018 / k }),
);

// The Klein stein (xx) that Clifford Stoll's Acme Klein Bottle sells in glass: 13 cm high, 9 cm wide, with 7 mm of air between its two walls. The mug again, but its handle is a pipe.
// Below, it opens into the air between the walls. Above, it goes through the outer wall, where the red line is, and opens into the cup. (It meets the wall at a fifth and at three quarters of its height, as on their photographs.)
const IN = 1 - 7 / 45, MID = 1.41, ARM = 0.82, PIPE = 0.145;
const steinPipe = (x, y, z) => hyp(both(abs(x - 0.92) - 0.95, abs(z - MID) - ARM, 0.4), y) - PIPE, steinWall = (r, z) => both(r - 1, foot(r) - z, 0.2), steinCup = (r, z) => both(r - IN, 0.2 - z, 0.16);
const lowPane = pane(1, 27, MID - ARM - 0.38, MID - ARM + 0.38), highPane = pane(1, 27, MID + ARM - 0.38, MID + ARM + 0.38);
const stein = (k) => sewn(
  turned((x, y, z) => { const r = hyp(x, y); return both(max(steinWall(r, z), -steinCup(r, z)), z - 130 / 45, (1 - IN) / 2); }, foot(0), { n: 80 * k, long: 0.16 / k, turn: 12 / k, marks: [-0.38, 0.38].flatMap((h) => [MID - ARM + h, MID + ARM + h]), open: (x, y, z) => (hyp(x, y) > 0.93 ? lowPane : highPane)(x, y, z) > 0 }),
  level(k, { off: 0.002, f: (x, y, z) => join(steinWall(hyp(x, y), z), steinPipe(x, y, z), 0.22), box: [[0.7, -0.5, 0.08], [2.1, 0.5, MID + 0.06]], cells: [17, 28], keep: (x, y, z) => (x > 1.4 ? MID - z : lowPane(x, y, z)) - 0.02 / k }),
  level(k, { off: 0.002, f: (x, y, z) => join(steinCup(hyp(x, y), z), steinPipe(x, y, z), 0.22), box: [[0.5, -0.5, MID - 0.06], [2.1, 0.5, 2.68]], cells: [19, 31], keep: (x, y, z) => (x > 1.4 ? z - MID : highPane(x, y, z)) - 0.02 / k }),
);
const steinCrossing = () => [{ closed: true, points: range(48, (i) => { const a = (TAU * i) / 48, y = PIPE * cos(a); return [sqrt(1 - y * y), y, MID + ARM + PIPE * sin(a)]; }) }];

// The Utah teapot (oo; Martin Newell, 1975) as a solid of china: the lid is off, the handle is solid and the spout is a pipe. Body, handle and spout are his curves, three quarters as high as he drew
// them, as Jim Blinn had them in 1976, Frank Crow printed them (The origins of the teapot, IEEE Computer Graphics and Applications 7, 1987) and everybody has drawn them since.
const BODY = cubics([1.5, 1.75, 2, 2], [2.4, 1.875, 1.35, 0.9], [2, 2, 1.5, 1.5], [0.9, 0.45, 0.225, 0.15]);
/** The body's half width at the heights 0, 0.01, 0.02, ...: below his two curves its foot, and above them straight on. */
const BOWL = Float64Array.from({ length: 257 }, (_, i) => {
  const z = i / 100, o = z > 0.9 ? 0 : 8;
  if (z < 0.15 || z > 2.4) return 1.5 - max(0, z - 2.4) / 2.1;
  let lo = 0, hi = 1;
  for (let n = 0; n < 40; n++) { const t = (lo + hi) / 2; if (at(BODY, o + 4, t) > z) lo = t; else hi = t; }
  return at(BODY, o, lo);
});
/** About how far (r, z) is from the body, by a smooth curve through those. */
function bowl(r, z) {
  const u = min(254.999, max(1, 100 * z)), i = floor(u), t = u - i, a = BOWL[i - 1], b = BOWL[i], c = BOWL[i + 1], d = BOWL[i + 2], p = (c - a) / 2, q = a - 2.5 * b + 2 * c - d / 2, s = (d - a) / 2 + 1.5 * (b - c), g = 100 * (p + t * (2 * q + 3 * t * s));
  return (r - (b + t * (p + t * (q + t * s)))) / sqrt(1 + g * g);
}
/** The pot's outside and its inside, b = bowl(r, z) from its body. (The floor lies above the foot. Where that begins the body's outline turns at once and b is no distance: a floor there had a groove all round.) */
const potWall = (b, z) => both(b, -z, 0.075), potHollow = (b, z) => both(b + 0.1, 0.22 - z, 0.4);
const HANDLE = rope([[-1.55, 2.1375, 0.123], [-2.4, 2.1375, 0.125], [-2.85, 2.1375, 0.14], [-2.85, 1.8, 0.14], [-2.85, 1.4625, 0.14], [-2.575, 1.03, 0.11], [-1.95, 0.75, 0.12]].map(([x, z, h]) => [x, 0, z, h, 0.225]));
// The spout is a row of ovals: the middle of each (x, z), half its long axis (x, z: from his upper edge to his lower one), and its half width. Then in the same way his rolled lip.
const SPOUT = cubics([1.7, 2.85, 2.35, 3], [1.0125, 1.125, 2.0625, 2.4], [0, 0.25, 0.05, 0.3], [-0.4125, -0.3, -0.0375, 0], [0.495, 0.495, 0.1875, 0.1875]);
const LIP = cubics([3, 3.1625, 3.175, 3], [2.4, 2.484375, 2.49375, 2.4], [0.3, 0.3625, 0.275, 0.2], [0, 0.009375, 0.01875, 0], [0.1875, 0.1875, 0.1125, 0.1125]);
/** About how far (x, y, z) is from the spout; and in `pipe`, how far from the hollow of it, 0.1 less every way. */
let pipe = 0;
function spout(x, y, z) {
  let t = min(0.8, max(0, 0.4 * (x - 1.7) + 0.33 * (z - 1)));               // (the oval in whose plane the place lies: three of Newton's steps)
  for (let i = 0; i < 3; i++) { const a = x - at(SPOUT, 0, t), b = z - at(SPOUT, 4, t), c = at(SPOUT, 8, t), d = at(SPOUT, 12, t); t = min(1, max(0, t - (a * d - b * c) / (slope(SPOUT, 4, t) * c - slope(SPOUT, 0, t) * d + a * slope(SPOUT, 12, t) - b * slope(SPOUT, 8, t)))); }
  const c = at(SPOUT, 8, t), d = at(SPOUT, 12, t), l = hyp(c, d), u = slope(SPOUT, 0, t), v = slope(SPOUT, 4, t), h = abs(c * v - d * u) / hyp(u, v), w = at(SPOUT, 16, t), q = (h * ((x - at(SPOUT, 0, t)) * c + (z - at(SPOUT, 4, t)) * d)) / (l * l);
  pipe = oval(q, y, h * (1 - 0.1 / l), w - 0.1 + 0.025 * t);
  return oval(q, y, h, w);
}
/** The ovals from CUT on: s from 0 to 1 up the outside, to 2 over the lip, to 3 down the inside. */
const CUT = 0.36, spoutRing = (a, s) => {
  const t = s <= 1 ? CUT + (1 - CUT) * s : s < 2 ? s - 1 : 1 - (1 - CUT) * (s - 2), C = s > 1 && s < 2 ? LIP : SPOUT, c = at(C, 8, t), d = at(C, 12, t), less = s < 2 ? 1 : 1 - 0.1 / hyp(c, d);
  return [at(C, 0, t) + less * c * cos(a), (at(C, 16, t) - (s < 2 ? 0 : 0.1 - 0.025 * t)) * sin(a), at(C, 4, t) + less * d * cos(a)];
};
const belowCut = (x, z) => { const c = at(SPOUT, 8, CUT), d = at(SPOUT, 12, CUT); return ((x - at(SPOUT, 0, CUT)) * d - (z - at(SPOUT, 4, CUT)) * c) / hyp(c, d); };
const earLow = pane(-1, 22.5, 0.36, 1.16), earHigh = pane(-1, 22.5, 1.78, 2.4), earPane = (x, y, z) => max(earLow(x, y, z), earHigh(x, y, z)), spoutPane = pane(1, 22.5, 0.36, 1.78);
const teapot = (k) => sewn(
  turned((x, y, z) => { const b = bowl(hyp(x, y), z); return both(max(potWall(b, z), -potHollow(b, z)), z - 2.5, 0.045); }, 0, { n: 64 * k, long: 0.18 / k, turn: 11 / k, marks: [0.36, 1.16, 1.78, 2.4], open: (x, y, z) => spoutPane(x, y, z) > 0 || (earPane(x, y, z) > 0 && bowl(hyp(x, y), z) > -0.05) }),
  level(k, { off: 0.0025, f: (x, y, z) => join(potWall(bowl(hyp(x, y), z), z), HANDLE(x, y, z), 0.3), box: [[-3.08, -0.82, 0.26], [-1.3, 0.82, 2.46]], cells: [22, 26], rounds: 2, keep: (x, y, z) => (x < -2.1 ? 1 : earPane(x, y, z) - 0.02 / k) }),
  levelMesh({ f: (x, y, z) => { const b = bowl(hyp(x, y), z), out = spout(x, y, z); return max(join(potWall(b, z), out, 0.25), -join(potHollow(b, z), pipe, 0.2)); }, box: [[1.15, -0.85, 0.26], [2.8, 0.85, 1.9]], cells: 25, rounds: 2, keep: (x, y, z) => (x > 2.1 ? belowCut(x, z) : spoutPane(x, y, z)) - 0.02 }),
  drawn(spoutRing, 32, range(37, (i) => (i < 16 ? i / 15 : i < 30 ? 1 + (i - 15) / 14 : 2 + (i - 29) / 7))),
);

// The pretzel (ooo). One rope of dough, a ball to begin with, pressed together in three places: where the arms cross, and where each end lies on the belly. German has the word for all such
// surfaces: P. Bergau and J. Mennicke, Über topologische Abbildungen der Brezelfläche vom Geschlecht 2, Mathematische Zeitschrift 74 (1960).
// The right half of the rope from the middle of the belly on, a smooth curve along these; the left is its mirror image. It lies flat, but for the arms: the heights of the last five on the right, and on the left, which goes under.
const DOUGH = [[0, -0.92], [0.62, -0.86], [1.12, -0.45], [1.26, 0.12], [1.05, 0.7], [0.6, 0.96], [0.2, 0.72], [-0.08, 0.3], [-0.36, -0.12], [-0.68, -0.44], [-0.9, -0.62]], OVER = [-0.03, 0.08, 0.17, 0.29, 0.3], UNDER = [-0.14, -0.15, 0, 0.26, 0.3];
const dough = (() => {
  const arm = (side, up) => DOUGH.map(([x, y], i) => { const r = 0.112 + 0.21 / (1 + (i / 3) ** 2.2); return [side * x, y, i > 5 ? up[i - 6] : r - 0.322, r, r]; }), R = arm(1, OVER), L = arm(-1, UNDER).slice(1).reverse();
  return rope(splined([L[0], ...L, ...R, R.at(-1)]), 0.3, 3);
})();
const pretzel = (k) => level(k, { off: 0.0016, f: dough, box: [[-1.52, -1.32, -0.42], [1.52, 1.2, 0.54]], cells: [30, 50] });

// The shirt button (oooo). A ball pressed flat, and four holes through it: 2 - 2 · 4 = -6. A plate in a ring; it ends inside the ring on a round edge, for a sharp one was to be seen on the rim, as a crease all round.
const plate = (r) => 0.075 + 0.03 * r * r, HOLE = { at: 0.21, r: 0.12, e: 0.045 };
const button = () => sewn(
  turned((x, y, z) => { const r = hyp(x, y); return join(hyp(r - 0.84, z) - 0.16, both(abs(z + 0.02) - plate(r), r - 0.84, 0.1), 0.16); }, -0.095, { n: 96, long: 0.034, open: (x, y, z) => abs(z + 0.02) < 0.12 && hyp(abs(x) - HOLE.at, abs(y) - HOLE.at) < 0.2 }),
  ...range(4, (i) => drawn((a, s) => { const [d, h] = lip(s, HOLE.e, 0.075), x = HOLE.at * (i & 1 ? -1 : 1) + (HOLE.r + d) * cos(a), y = HOLE.at * (i & 2 ? -1 : 1) + (HOLE.r + d) * sin(a); return [x, y, (h * plate(hyp(x, y))) / 0.075 - 0.02]; }, 36, lipSteps(HOLE.e, 0.075, 5))),
);

// The Wiffle ball (ooooooo; David N. Mullany, Connecticut, 1953): a hollow ball 73 mm wide with a wall of 3 mm, in one half of it eight slots of three quarters of an inch (off a photograph:
// from 21.5 to 52.4 degrees of latitude). Two spheres, joined by eight tubes: seven handles, one fewer than the slots. From 40 degrees up and straight at a slot, five of them lie whole inside the outline and three behind it: from
// most other sides one is cut by the outline, and the ball looks dented.
const WALL = 0.085, SLOT = { lo: 27.6 * DEG, hi: 46.3 * DEG, r: 0.106, e: 0.035 }, ballPane = pane(1, 15, 0.29, 0.845);
/** Round the slot in the meridian of x, at the angle a of its outline: up one side of its middle line, round the upper end, down the other side, round the lower. (The sides are straight: a third of the points is enough for them.) Through it by s. */
const slotRing = (a, s) => {
  const { lo, hi, r, e } = SLOT, back = a >= PI, t = (3 * a) / PI - (back ? 3 : 0), along = (hi - lo) * min(1, t), h = back ? hi - along : lo + along, w = (back ? PI : 0) + (max(0, t - 1) * PI) / 2;
  const [d, up] = lip(s, e, WALL / 2), c = cos(r + d), n = sin(r + d), v = n * sin(w), R = 1 - WALL / 2 + up;
  return [R * (c * cos(h) - v * sin(h)), R * n * cos(w), R * (c * sin(h) + v * cos(h))];
};
const wiffle = (k) => {
  const spun = (P, i) => { const c = cos((TAU * i) / 8), s = sin((TAU * i) / 8), out = P.slice(); for (let q = 0; q < P.length; q += 3) { out[q] = c * P[q] - s * P[q + 1]; out[q + 1] = s * P[q] + c * P[q + 1]; } return out; };
  const slot = drawn(slotRing, 48 * k, lipSteps(SLOT.e, WALL / 2, k < 1 ? 3 : 5)), ball = (R, out, more) => turned((x, y, z) => out * (hyp(x, z) - R), -out * R, { ...more, turn: 12 / k, marks: [0.29 * R, 0.845 * R], open: (x, y, z) => { const a = atan2(y, x), b = a - (TAU / 8) * round((8 * a) / TAU), r = hyp(x, y) / R; return ballPane(r * cos(b), r * sin(b), z / R) > 0; } });
  return sewn(ball(1, 1, { n: 96 * k, long: 0.066 / k }), ball(1 - WALL, -1, { n: 48, long: 0.16 }), ...range(8, (i) => ({ pos: spun(slot.pos, i), nrm: spun(slot.nrm, i), tri: slot.tri })));
};

// Half a bagel (o), cut by a knife that turns once about the dough while it goes once round the hole: the other half is the same, and hangs in it as one link of a chain in the next (George W. Hart,
// Mathematically Correct Breakfast). Keizo Ushio made the pair in granite in 1999: Oushi Zokei. The section is half a disc, its corners rounded; it leans at the angle u + 90 degrees where the ring is at u.
const half = () => {
  const r = 0.5, e = 0.05, h = 0.012 + e, w = sqrt((r - e) ** 2 - h * h), a0 = atan2(h, w), arc = (R, x, a, b, t) => [x + R * cos(a + (b - a) * t), (R === r ? 0 : h) + R * sin(a + (b - a) * t)];
  const section = (s) => { const t = 50 * (s - floor(s)); return t < 21 ? arc(r, 0, a0, PI - a0, t / 21) : t < 27 ? arc(e, -w, PI - a0, 1.5 * PI, (t - 21) / 6) : t < 44 ? [w * ((t - 35.5) / 8.5), h - e] : arc(e, w, -PI / 2, a0, (t - 44) / 6); };
  return [{ name: 'half', f: (u, s) => { const [x, y] = section(s), c = -sin(u), n = cos(u), d = 1 + x * c - y * n; return [d * cos(u), d * sin(u), x * n + y * c]; }, u: [0, TAU], v: [0, 1], n: [128, 50], wrapU: true, wrapV: true }];
};

// ---------------------------------------------------------------------------------------------------------------
// Cloth. Each piece is the skin of a body, cut off where the wearer comes out of it, and has its seams drawn on it.

/** Where g(u, v) = 0 and keep(u, v) is positive: the line from one end to the other, from a place a little before it. */
function stitch(g, keep, from) {
  const out = [];
  let on = false;
  const rows = trace(g, from, { long: 0.05, turn: 8, stop: ([u, v]) => { const was = on; on = keep(u, v) > 0; return was && !on; } });
  for (let i = 1; i < rows.length; i++) {
    const [a, b] = [rows[i - 1], rows[i]], p = keep(a[0], a[1]), q = keep(b[0], b[1]), t = p / (p - q);
    if (p > 0 !== q > 0) out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
    if (q > 0) out.push([b[0], b[1]]);
  }
  return out;
}
/** The seams between a front and a back that are alike: they lie in the plane between the two. Each is given by a place just before it; `twice`, and it is on the left as on the right. */
const stitches = (f, keep, ...starts) => starts.flatMap(([u0, v0, twice]) => { const line = stitch((u, v) => f(u, 0, v), (u, v) => keep(u, 0, v), [u0, v0]); return (twice ? [1, -1] : [1]).map((side) => ({ closed: false, points: line.map(([u, v]) => [side * u, 0, v]) })); });

/** Trousers, by a tailor's measures: two tubes, one for each leg, that run into each other above the fork. At the heights -2.2, -1.8 ... 1.4, how far out a leg is at its outer side and at its inner one (below 0: beyond the middle), and its half depth. */
const tailored = (M) => {
  const C = pieces(splined(M)), n = M.length - 3;
  return (x, y, z) => { const u = min(n - 1e-9, max(0, (z + 1.8) / 0.4)), j = floor(u), t = u - j, o = 12 * j, e = at(C, o, t), i = at(C, o + 4, t), b = at(C, o + 8, t), m = (e + i) / 2, a = (e - i) / 2; return join(oval(x - m, y, a, b), oval(x + m, y, a, b), 0.26); };
};
const WAIST = 0.95, HEM = -1.65, worn = (x, y, z) => min(z - HEM, WAIST - z), wide = (w) => [[-w, -0.7, HEM - 0.09], [w, 0.7, WAIST + 0.09]];

// The pair of pants (∗∗∗): a sphere with three rims. Every closed surface with two handles or more is sewn together from such pieces, and how long their rims are and how far each is turned as it is sewn on are its Fenchel–Nielsen
// coordinates. Three lines join the rims two by two and meet them at right angles. Geometers call them the seams too: cut along them it falls into two hexagons with right angles, a front and a back.
const trousersAt = tailored([[0.665, 0.28, 0.245], [0.655, 0.245, 0.245], [0.65, 0.2, 0.25], [0.645, 0.15, 0.265], [0.645, 0.105, 0.3], [0.64, 0.045, 0.36], [0.63, -0.2, 0.43], [0.565, -0.3, 0.4], [0.48, -0.28, 0.345], [0.42, -0.26, 0.32]]);
const trousers = (k) => level(k, { off: 0.0013, f: trousersAt, box: wide(0.82), cells: [30, 56], keep: worn }), trousersStitches = () => stitches(trousersAt, worn, [0.66, HEM - 0.05, true], [-0.23, HEM - 0.05]);

// The same with ends that run on for ever (fff, ffi, fii). A funnel grows as wide as cosh of the way along it: hence the legs, and the waist.
const bellsAt = tailored([[1.35, -0.2, 0.9], [0.95, 0.02, 0.58], [0.68, 0.17, 0.27], [0.62, 0.2, 0.2], [0.62, 0.14, 0.24], [0.63, 0.045, 0.34], [0.63, -0.2, 0.42], [0.5, -0.34, 0.35], [0.6, -0.5, 0.43], [0.95, -0.85, 0.76]]);
const bells = (k) => level(k, { off: 0.0013, f: bellsAt, box: wide(1.12), cells: [30, 56], keep: worn }), bellsStitches = () => stitches(bellsAt, worn, [0.8, HEM - 0.05, true], [-0.1, HEM - 0.05]);

// The T-shirt (∗∗∗∗): a sphere with four rims, two octagons sewn along every other side; from the front one sees the one of them. "If you want a mathematical justification that a T-shirt and a pair of pants are different, you should turn to a
// topologist, not a geometer": David S. Richeson, Topology 101: The Hole Truth, Quanta Magazine, 2021. Two tubes: an oval one for the body, and one bent over both shoulders and into the sleeves; its middle runs
// along z = 1.245 - sqrt(x² + 0.36), and q is the height above that line. (Two straight sleeves on a body with a roof had a dent on each shoulder: where two bodies are joined there are only inward corners.)
const shirtAt = (x, y, z) => { const h = hyp(x, 0.6), q = (z - 1.245 + h) / hyp(1, x / h); return join(both(oval(x, y, 0.54, 0.29), q - 0.12, 0.25), oval(q, y, 0.2, 0.21), 0.3); };
const shirtKeep = (x, y, z) => min(z + 1.25, max(0.49 - 0.77 * abs(x) + 0.64 * z, 0.62 - abs(x)), sqrt(x * x + (y + 0.14) ** 2 + (z - 0.88) ** 2) - 0.28);
const shirt = (k) => level(k, { off: 0.0012, f: shirtAt, box: [[-1.12, -0.42, -1.34], [1.12, 0.42, 1]], cells: [30, 52], keep: shirtKeep }), shirtStitches = () => stitches(shirtAt, shirtKeep, [0.54, -1.3, true], [0.985, 0.36, true]);

// The monkey pants (ffff, iiii) of Kelly Delp and William Thurston, trousers with a fourth hole for the tail, in paper (Playing with surfaces: spheres, monkey pants, and zippergons, Bridges 2011, figure 5c): four pieces
// of six sides each, one to each face of a tetrahedron, sewn along seams that go to and fro, five fingers to a seam, so that the sheet bends all over and not along a line. (With cusps for ends, and as even as this, it is the
// modular curve Y(3), which is X(3) without its four cusps: the twelve turns of the tetrahedron make the modular surface 23∞ of it.)
/** The four openings: the waist, two legs and the tail, each as far from the others as can be. */
const AXES = [0, 0, 1, ...[-150, -30, 90].flatMap((d) => [(sqrt(8) / 3) * cos(d * DEG), (sqrt(8) / 3) * sin(d * DEG), -1 / 3])];
const monkeyAt = (x, y, z) => {
  let s = 0;
  for (let i = 0; i < 12; i += 3) { const h = max(0, x * AXES[i] + y * AXES[i + 1] + z * AXES[i + 2]), v = h * h; s += exp((0.43 + 0.24 / (1 + 2.8 * v) ** 2 + 0.01 * v * v * v - sqrt(max(0, x * x + y * y + z * z - v))) / 0.2); }
  return -0.2 * log(s);                                                     // (all four alike: the logarithm of a sum has no order in which they are joined)
};
const monkeyKeep = (x, y, z) => { let m = Infinity; for (let i = 0; i < 12; i += 3) m = min(m, 1.35 - x * AXES[i] - y * AXES[i + 1] - z * AXES[i + 2]); return m; };
const monkey = (k) => level(k, { off: 0.0013, f: monkeyAt, box: [[-1.75, -1.75, -1.05], [1.75, 1.75, 1.5]], cells: [28, 46], keep: monkeyKeep });
const monkeyStitches = () => {
  // (one curve does for all six, in the frame of the two axes that it runs between: u from the one toward the other, v along the middle between them, w square to both)
  const N = 220, frame = (i, j) => { const A = AXES.slice(3 * i, 3 * i + 3), B = AXES.slice(3 * j, 3 * j + 3), U = norm(sub(B, A)), V = norm(add(A, B)), W = cross(U, V); return ([u, v, w]) => range(3, (k) => u * U[k] + v * V[k] + w * W[k]); };
  // first the straight one, in the mirror through both axes; then to and fro across it, and each point back onto the paper
  const put = frame(0, 1), on = (u, v, w) => monkeyAt(...put([u, v, w])), line = stitch((u, v) => on(u, v, 0), (u, v) => monkeyKeep(...put([u, v, 0])), [0.85, 1.26]), S = [0];
  for (let q = 1; q < line.length; q++) S.push(S[q - 1] + hyp(line[q][0] - line[q - 1][0], line[q][1] - line[q - 1][1]));
  const curve = range(N + 1, (n) => {
    const t = (5 * TAU * n) / N, s = min(S.at(-1), max(0, (S.at(-1) * (t - 0.3 * sin(2 * t))) / (5 * TAU))), q = max(1, S.findIndex((x) => x >= s)), r = (s - S[q - 1]) / (S[q] - S[q - 1]);
    return onto(on, [line[q - 1][0] + r * (line[q][0] - line[q - 1][0]), line[q - 1][1] + r * (line[q][1] - line[q - 1][1]), 0.17 * sin(t)], 4)[0];
  });
  return [[0, 1], [0, 2], [0, 3], [1, 2], [2, 3], [3, 1]].map(([i, j]) => ({ closed: false, points: curve.map(frame(i, j)) }));
};

export const EVERYDAY = {
  coffee_mug: { id: 'coffee_mug', closed: true, sides: 2, mesh: mug, front: 1, eye: { az: 28, el: 27 }, seams: NO_SEAMS },
  utah_teapot: { id: 'utah_teapot', closed: true, sides: 2, mesh: teapot, front: 1, eye: { az: -24, el: 30 }, seams: NO_SEAMS },
  pretzel: { id: 'pretzel', closed: true, sides: 2, mesh: pretzel, front: 1, eye: { az: -6, el: 62 }, seams: NO_SEAMS },
  shirt_button: { id: 'shirt_button', closed: true, sides: 2, mesh: button, front: 1, eye: { az: -18, el: 48 }, seams: NO_SEAMS },
  wiffle_ball: { id: 'wiffle_ball', closed: true, sides: 2, mesh: wiffle, front: 1, eye: { az: 0, el: 40 }, seams: NO_SEAMS },
  bagel_half: { id: 'bagel_half', closed: true, sides: 2, charts: half, front: 1, eye: { az: 60, el: 40 }, seams: NO_SEAMS },
  klein_stein: { id: 'klein_stein', closed: true, sides: 1, mesh: stein, front: 1, eye: { az: -44, el: 48 }, seams: steinCrossing },
  trousers: { id: 'trousers', closed: false, sides: 2, mesh: trousers, lines: trousersStitches, front: 1, eye: { az: 34, el: 20 } },
  t_shirt: { id: 't_shirt', closed: false, sides: 2, mesh: shirt, lines: shirtStitches, front: 1, eye: { az: 0, el: 28 } },
  bell_bottoms: { id: 'bell_bottoms', closed: false, ends: true, sides: 2, mesh: bells, lines: bellsStitches, front: 1, eye: { az: 34, el: 20 } },
  monkey_pants: { id: 'monkey_pants', closed: false, ends: true, sides: 2, mesh: monkey, lines: monkeyStitches, front: 1, eye: { az: 0, el: 20 } },
};
