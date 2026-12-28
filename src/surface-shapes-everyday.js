// surface-shapes-everyday.js — things of every day, as a topologist sees them (pure: no page, no GL).
//
// Half of them are solids, and what is drawn is the skin of the clay, the dough or the plastic: a handle for every hole that goes
// right through, and nothing for a dent. The others are cloth: one sheet, with a rim where a head, an arm or a leg comes out.
//
// Each is where a distance is zero, put together from the distances to a few plain bodies, every joint with a fillet, as potters
// and bakers make them. What a potter turns is turned here too, and what he puts on afterwards is a level mesh (surface-level.js)
// sewn into a window of the turned one: so the lips and the feet are rings, and the handles are fine enough to be round.

import { levelMesh } from './surface-level.js';

const { PI, sqrt, abs, min, max, floor, round, cos, sin, cosh, exp, log } = Math, TAU = 2 * PI, DEG = PI / 180, NO_SEAMS = () => [];

/** sqrt(a² + b²), and no more (Math.hypot takes ten times as long). */
const hyp = (a, b) => sqrt(a * a + b * b);
/** Two bodies as one, with a fillet between them: the lesser of two distances, less a little where they are nearly the same. (A cubic: its second slope has no step, and the light on it no edge.) */
const join = (a, b, k) => { const h = k - abs(a - b); return h > 0 ? min(a, b) - (h * h * h) / (6 * k * k) : min(a, b); };
/** What lies inside both, the edge between them rounded with the radius r. */
const both = (a, b, r) => (a > -r && b > -r ? hyp(a + r, b + r) - r : max(a, b));
/** About how far (x, y) is from the ellipse of half axes a and b: right near it. */
const oval = (x, y, a, b) => { const e = hyp(x / a, y / b); return (e * (e - 1)) / (hyp(x / (a * a), y / (b * b)) + 1e-9); };
/** Bézier's cubics, each by its four numbers, as one list of coefficients; the one that begins at C[o] at t, and its two slopes there. */
const cubics = (...rows) => Float64Array.from(rows.flatMap(([a, b, c, d]) => [a, 3 * (b - a), 3 * (a - 2 * b + c), d - a + 3 * (b - c)]));
const at = (C, o, t) => C[o] + t * (C[o + 1] + t * (C[o + 2] + t * C[o + 3])), at1 = (C, o, t) => C[o + 1] + t * (2 * C[o + 2] + 3 * t * C[o + 3]), at2 = (C, o, t) => 2 * C[o + 2] + 6 * t * C[o + 3];

/**
 * The line g(u, v) = 0 in a plane, from the point of it nearest to `from`, the lesser side on its left, until `stop` says so: [u, v, and the way out there]. No step is longer than `long`, nor bends by
 * more than `bend` degrees; and there is a point where v is one of the `marks`.
 */
function trace(g, from, { long, bend = 13, marks = [], stop }) {
  const e = 1e-4, put = (u, v) => {
    let a = 0, b = 0, q = 1;
    for (let t = 0; t < 6; t++) { const w = g(u, v); a = (g(u + e, v) - g(u - e, v)) / (2 * e); b = (g(u, v + e) - g(u, v - e)) / (2 * e); q = a * a + b * b || 1; u -= (w * a) / q; v -= (w * b) / q; if (abs(w) < 1e-12) break; }
    return [u, v, a / sqrt(q), b / sqrt(q)];
  };
  const rows = [put(...from)], least = cos(bend * DEG);
  while (rows.length < 600) {
    const p = rows.at(-1), step = (s) => put(p[0] - s * p[3], p[1] + s * p[2]);
    let s = long / 0.8, q;
    for (;;) { s *= 0.8; q = step(s); const a = q[0] - p[0], b = q[1] - p[1], l = least * hyp(a, b); if (s < 0.01 * long || (q[2] * p[2] + q[3] * p[3] > least && b * p[2] - a * p[3] > l && b * q[2] - a * q[3] > l)) break; }
    for (const m of marks) if ((p[1] - m) * (q[1] - m) < 0 && abs(p[1] - m) > 0.03 * long) q = step((s *= (m - p[1]) / (q[1] - p[1])));
    rows.push(q);
    if (stop(q)) break;
  }
  return rows;
}

/** A window in a turned body, about the direction of x (or, with to -1, of -x): so many degrees to either side, between two heights. How far a place is inside its edges. */
const pane = (to, half, lo, hi) => { const s = to * sin(half * DEG), c = cos(half * DEG); return (x, y, z) => min(x * s - abs(y) * c, z - lo, hi - z); };

/** A body turned about z: the line that f(r, 0, z) = 0 draws from the axis at the height z0 round to the axis again, in n columns. Where `open(x, y, z)` says so a face is left out, for something to be put on there. */
function turned(f, z0, { n, open = () => false, ...more }) {
  const rows = trace((r, z) => f(r, 0, z), [0, z0], { ...more, stop: ([r]) => r < 0.2 * more.long }), last = rows.length - 1, pos = [], nrm = [], tri = [];
  rows.forEach(([r, z, a, b], k) => { if (!k || k === last) { pos.push(0, 0, z); nrm.push(0, 0, b); } else for (let i = 0; i < n; i++) { const c = cos((TAU * i) / n), s = sin((TAU * i) / n); pos.push(r * c, r * s, z); nrm.push(a * c, a * s, b); } });
  const id = (k, i) => (k === 0 ? 0 : k === last ? 1 + (last - 1) * n : 1 + (k - 1) * n + (i % n));
  for (let k = 0; k < last; k++) for (let i = 0; i < n; i++) {
    const r = (rows[k][0] + rows[k + 1][0]) / 2, w = (TAU * (i + 0.5)) / n, a = id(k, i), b = id(k, i + 1), c = id(k + 1, i + 1), d = id(k + 1, i);
    if (open(r * cos(w), r * sin(w), (rows[k][1] + rows[k + 1][1]) / 2)) continue;
    if (k) tri.push(a, b, c);
    if (k < last - 1) tri.push(a, c, d);
  }
  return { pos, nrm, tri };
}

/** A tube drawn ring by ring: f(a, s) for the angle a and the numbers `steps` along it. Its outside is where a and then s go counter-clockwise. */
function drawn(f, n, steps) {
  const pos = [], nrm = [], tri = [], e = 1e-4;
  steps.forEach((s, k) => { for (let i = 0; i < n; i++) {
    const w = (TAU * i) / n, p = f(w, s), a = f(w + e, s), b = f(w - e, s), c = f(w, s + e), d = f(w, s - e), u = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], v = [c[0] - d[0], c[1] - d[1], c[2] - d[2]], m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...m);
    pos.push(...p); nrm.push(m[0] / l, m[1] / l, m[2] / l);
    if (k) { const g = k * n + i, h = k * n + ((i + 1) % n); tri.push(g - n, h - n, h, g - n, h, g); }
  } });
  return { pos, nrm, tri };
}

/** Through a hole in a plate 2 t thick, its edges rounded by e: s goes along the plate's upper side, over the edge, down the wall (0 in the middle) and out below. How far beyond the wall that is, and how high. */
const lip = (s, e, t) => { const q = abs(s) - t + e, up = s < 0 ? 1 : -1, a = min(PI / 2, q / e); return q < 0 ? [0, -s] : [e * (1 - cos(a)) + max(0, q - (e * PI) / 2), up * (t - e + e * sin(a))]; };
const lipSteps = (e, t, more, n) => { const up = [t - e + (e * PI) / 2 + more, ...Array.from({ length: n + 1 }, (_, i) => t - e + (e * PI * (n - i)) / (2 * n))]; return [...up.map((v) => -v), ...up.reverse()]; };
/** The loops along which a mesh of n points ends, each as its points in order, the sheet on the left. (Round a point inside, as many edges lead to a neighbour as come from it. What is left over at a point on an edge is the next one less the last: with their squares, that tells both.) */
function edgesOf(tri, n) {
  const D = new Float64Array(n), Q = new Float64Array(n), done = new Uint8Array(n), loops = [], next = (v) => (D[v] + Q[v] / D[v]) / 2;
  for (let t = 0; t < tri.length; t += 3) for (let c = 0; c < 3; c++) { const a = tri[t + c], b = tri[t + ((c + 1) % 3)]; D[a] += b; Q[a] += b * b; D[b] -= a; Q[b] -= a * a; }
  for (let v = 0; v < n; v++) if (D[v] && !done[v]) { const loop = []; for (let w = v; !done[w]; w = next(w)) { done[w] = 1; loop.push(w); } loops.push(loop); }
  return loops;
}

/**
 * Several meshes as one: each loop along which one of them ends is sewn to the loop that lies nearest to it, with a strip of triangles. Where the two run the same way round, the sheet comes
 * back there with its other side out (a surface with one side): the strip has points of its own along the second, lit the other way.
 */
function sewn(...pieces) {
  const pos = [], nrm = [], tri = [], weld = [];
  for (const p of pieces) { const from = pos.length / 3; for (const v of p.pos) pos.push(v); for (const v of p.nrm) nrm.push(v); for (const v of p.tri) tri.push(from + v); }
  for (let i = 0; i < pos.length / 3; i++) weld.push(i);
  const d2 = (a, b) => (pos[3 * a] - pos[3 * b]) ** 2 + (pos[3 * a + 1] - pos[3 * b + 1]) ** 2 + (pos[3 * a + 2] - pos[3 * b + 2]) ** 2;
  const loops = edgesOf(tri, pos.length / 3), turn = (L) => L.reduce((s, v, i) => { const w = L[(i + 1) % L.length]; return s.map((x, k) => x + pos[3 * v + ((k + 1) % 3)] * pos[3 * w + ((k + 2) % 3)] - pos[3 * v + ((k + 2) % 3)] * pos[3 * w + ((k + 1) % 3)]); }, [0, 0, 0]);
  const off = (A, B) => { let s = 0; for (let i = 0; i < 8; i++) { let l = Infinity; for (const w of B) l = min(l, d2(A[floor((i * A.length) / 8)], w)); s += l; } return s; };
  while (loops.length) {
    const A = loops.pop(), away = loops.map((B) => off(A, B)), [L] = loops.splice(away.indexOf(min(...away)), 1), u = turn(A), v = turn(L), back = u[0] * v[0] + u[1] * v[1] + u[2] * v[2] > 0;
    // (the second is run against its own way: beside the first it runs as that does)
    const B = back ? L.map((v) => { const w = pos.length / 3; for (let k = 0; k < 3; k++) { pos.push(pos[3 * v + k]); nrm.push(-nrm[3 * v + k]); } weld.push(v); return w; }) : L.reverse();
    const m = A.length, n = B.length, j0 = B.reduce((j, v, i) => (d2(A[0], v) < d2(A[0], B[j]) ? i : j), 0);
    for (let i = 0, j = 0; i < m || j < n;) {
      const a = A[i % m], b = B[(j0 + j) % n], a1 = A[(i + 1) % m], b1 = B[(j0 + j + 1) % n];
      if (j === n || (i < m && d2(a1, b) <= d2(a, b1))) { tri.push(a1, a, b); i++; } else { tri.push(a, b, b1); j++; }
    }
  }
  return { pos, nrm, tri, weld };
}

/** A body drawn along a curve: the curve in cubic pieces as Bézier writes them (four points, and three more for every further piece), each point [x, y, z, h, w]: how high and how wide the body is there. Where it comes back to itself it is joined to itself, by k. */
function rope(P, k = 0, S = 4) {
  const n = (P.length - 1) / 3, M = n * S, C = cubics(...Array.from({ length: 5 * n }, (_, i) => [0, 1, 2, 3].map((j) => { const p = P[3 * floor(i / 5) + j]; return p[i % 5] ?? p[3]; }))), X = new Float64Array(3 * M + 3), q = new Float64Array(M + 3).fill(Infinity);
  for (let m = 0; m <= M; m++) { const j = min(n - 1, floor(m / S)); for (let c = 0; c < 3; c++) X[3 * m + c] = at(C, 20 * j + 4 * c, m / S - j); }
  // (the next place asked about is mostly right beside the last: then the places found on the curve are the start, and one step does)
  const on = new Float64Array(M + 1);
  let count = 0, lx = Infinity, ly = 0, lz = 0;
  return (x, y, z) => {
    const fresh = !((x - lx) ** 2 + (y - ly) ** 2 + (z - lz) ** 2 < 1e-4);
    if (fresh) {
      lx = x; ly = y; lz = z; count = 0;
      for (let m = 0, o = 0; m <= M; m++, o += 3) { const a = X[o] - x, b = X[o + 1] - y, c = X[o + 2] - z; q[m + 1] = a * a + b * b + c * c; }
      for (let m = 1; m <= M + 1; m++) if (q[m] <= q[m - 1] && q[m] < q[m + 1]) on[count++] = (m - 1) / S;      // (the nearest place of each stretch of it)
    }
    let out = Infinity;
    for (let m = 0; m < count; m++) {
      let T = on[m], a = 0, b = 0, c = 0, o = 0, t = 0;
      for (let i = fresh ? 3 : 1; ; i--) {
        const j = min(n - 1, floor(T)); t = T - j; o = 20 * j;
        a = at(C, o, t) - x; b = at(C, o + 4, t) - y; c = at(C, o + 8, t) - z;
        if (!i) break;
        const u = at1(C, o, t), v = at1(C, o + 4, t), w = at1(C, o + 8, t), g = u * u + v * v + w * w;
        T = min(n, max(0, T - (a * u + b * v + c * w) / max(0.3 * g, g + a * at2(C, o, t) + b * at2(C, o + 4, t) + c * at2(C, o + 8, t))));
      }
      if (fresh) on[m] = T;
      const d = oval(hyp(a, c), b, at(C, o + 12, t), at(C, o + 16, t));
      out = m ? join(out, d, k) : d;
    }
    return out;
  };
}
/** A cubic B-spline along its points, in Bézier's pieces. */
const splined = (D) => D.slice(3).flatMap((d, i) => { const [a, b, c] = [D[i], D[i + 1], D[i + 2]], on = (u, v, w) => u.map((x, k) => (x + 4 * v[k] + w[k]) / 6), mid = (u, v) => u.map((x, k) => (2 * x + v[k]) / 3); return [...(i ? [] : [on(a, b, c)]), mid(b, c), mid(c, b), on(b, c, d)]; });

// ---------------------------------------------------------------------------------------------------------------
// Solids.

// The coffee mug. "A topologist is a man who doesn't know the difference between a doughnut and a coffee cup" (John L. Kelley, General
// Topology, 1955, p. 88, footnote). A straight cup with a round lip, and for its handle half a ring of oval section.
const mugWall = (r, z) => both(r - 1, 0.045 * (r < 0.8 ? (1 - (r * r) / 0.64) ** 2 : 0) - z, 0.14);
const mugEar = (x, y, z) => oval(oval(x - 0.98, z - 1.18, 0.68, 0.63), y, 0.11, 0.165), mugPane = pane(1, 30, 0.17, 2.17);
const mug = (k) => sewn(
  turned((x, y, z) => { const r = hyp(x, y); return both(max(mugWall(r, z), -both(r - 0.88, 0.17 - z, 0.3)), z - 2.26, 0.06); }, 0.045, { n: 96 * k, long: 0.14 / k, bend: 13 / k, marks: [0.17, 2.17], open: (x, y, z) => hyp(x, y) > 0.92 && mugPane(x, y, z) > 0 }),
  levelMesh({ f: (x, y, z) => join(mugWall(hyp(x, y), z), mugEar(x, y, z), 0.3), box: [[0.72, -0.54, 0.1], [1.84, 0.54, 2.24]], cells: 46 * k, keep: (x, y, z) => mugPane(x, y, z) - 0.018 / k }),
);

// The Klein stein of Clifford Stoll's Acme Klein Bottle, in glass 13 cm high, 9 cm wide, with 7 mm of air between its two walls: the mug again, but
// its handle is a pipe. Below it opens into the air between the walls. Above it goes through the outer wall, where the red line is, and opens into the cup.
const IN = 1 - 0.7 / 4.5, TOP = 2.89, MID = 1.5, ARM = 0.68, PIPE = 0.135;
const steinPipe = (x, y, z) => hyp(both(abs(x - 0.92) - 0.95, abs(z - MID) - ARM, 0.4), y) - PIPE, steinWall = (r, z) => both(r - 1, -z, 0.2), steinCup = (r, z) => both(r - IN, 0.17 - z, 0.16);
const low = pane(1, 27, MID - ARM - 0.42, MID - ARM + 0.42), high = pane(1, 27, MID + ARM - 0.42, MID + ARM + 0.42);
const stein = (k) => sewn(
  turned((x, y, z) => { const r = hyp(x, y); return both(max(steinWall(r, z), -steinCup(r, z)), z - TOP, (1 - IN) / 2); }, 0, { n: 80 * k, long: 0.14 / k, bend: 15 / k, marks: [0.4, 1.24, 1.76, 2.6], open: (x, y, z) => (hyp(x, y) > 0.93 ? low : high)(x, y, z) > 0 }),
  levelMesh({ f: (x, y, z) => join(steinWall(hyp(x, y), z), steinPipe(x, y, z), 0.22), box: [[0.7, -0.5, 0.32], [2.08, 0.5, MID + 0.06]], cells: 27 * k, keep: (x, y, z) => (x > 1.4 ? MID - z : low(x, y, z)) - 0.02 / k }),
  levelMesh({ f: (x, y, z) => join(steinCup(hyp(x, y), z), steinPipe(x, y, z), 0.2), box: [[0.5, -0.5, MID - 0.06], [2.08, 0.5, 2.68]], cells: 31 * k, keep: (x, y, z) => (x > 1.4 ? z - MID : high(x, y, z)) - 0.02 / k }),
);
const steinSeam = () => [{ closed: true, points: Array.from({ length: 48 }, (_, i) => { const a = (TAU * i) / 48, y = PIPE * cos(a); return [sqrt(1 - y * y), y, MID + ARM + PIPE * sin(a)]; }) }];

// The Utah teapot (Martin Newell, 1975), as a solid of china: its lid is off, its handle is solid and its spout is a pipe. Body, handle and spout are his own curves, in the
// proportions that Jim Blinn gave them in 1976 and that Frank Crow printed (The origins of the teapot, IEEE Computer Graphics and Applications 7, 1987).
/** The body's half width at the heights 0, 0.01, 0.02 ... : his two curves, and below them the foot. */
const BOWL = (() => {
  const C = cubics([1.5, 1.75, 2, 2], [2.4, 1.875, 1.35, 0.9], [2, 2, 1.5, 1.5], [0.9, 0.45, 0.225, 0.15]), out = new Float64Array(257).fill(1.5);
  for (const o of [0, 8]) for (let i = 0; i < 3000; i++) { const t = i / 3000, z = 100 * at(C, o + 4, t), j = Math.ceil(z), k = at1(C, o, t) / (100 * at1(C, o + 4, t)); if (j < 257 && j - z < 0.1) out[j] = at(C, o, t) + (j - z) * k; }
  for (let j = 241; j < 257; j++) out[j] = 2 * out[j - 1] - out[j - 2];
  return out;
})();
/** About how far (r, z) is from the body, by a smooth curve through those. */
function bowl(r, z) {
  const u = min(254.999, max(1, 100 * z)), i = floor(u), t = u - i, a = BOWL[i - 1], b = BOWL[i], c = BOWL[i + 1], d = BOWL[i + 2], p = (c - a) / 2, q = a - 2.5 * b + 2 * c - d / 2, s = (d - a) / 2 + 1.5 * (b - c), g = 100 * (p + t * (2 * q + 3 * t * s));
  return (r - (b + t * (p + t * (q + t * s)))) / sqrt(1 + g * g);
}
const potWall = (r, z) => both(bowl(r, z), -z, 0.075), potHollow = (r, z) => both(bowl(r, z) + 0.1, 0.12 - z, 0.2);
const HANDLE = rope([[-1.55, 0, 2.1375, 0.123, 0.225], [-2.4, 0, 2.1375, 0.125, 0.225], [-2.85, 0, 2.1375, 0.14, 0.225], [-2.85, 0, 1.8, 0.14, 0.225], [-2.85, 0, 1.4625, 0.14, 0.225], [-2.575, 0, 1.03, 0.11, 0.225], [-1.95, 0, 0.75, 0.12, 0.225]]);
// the spout is made of ovals: the middle of each, half its long axis (from his upper edge to his lower one), and its half width. Then the rolled lip.
const SPOUT = cubics([1.7, 2.85, 2.35, 3], [1.0125, 1.125, 2.0625, 2.4], [0, 0.25, 0.05, 0.3], [-0.4125, -0.3, -0.0375, 0], [0.495, 0.495, 0.1875, 0.1875]), LIP = cubics([3, 3.1625, 3.175, 3], [2.4, 2.484375, 2.49375, 2.4], [0.3, 0.3625, 0.275, 0.2], [0, 0.009375, 0.01875, 0], [0.1875, 0.1875, 0.1125, 0.1125]);
/** About how far (x, y, z) is from the spout, or (hollow) from the pipe in it: 0.1 less every way. */
function spout(x, y, z, hollow) {
  let t = min(0.8, max(0, 0.4 * (x - 1.7) + 0.33 * (z - 1)));
  for (let i = 0; i < 4; i++) { const a = x - at(SPOUT, 0, t), b = z - at(SPOUT, 4, t), c = at(SPOUT, 8, t), d = at(SPOUT, 12, t); t = min(1, max(0, t - (a * d - b * c) / (at1(SPOUT, 4, t) * c - at1(SPOUT, 0, t) * d + a * at1(SPOUT, 12, t) - b * at1(SPOUT, 8, t)))); }
  const c = at(SPOUT, 8, t), d = at(SPOUT, 12, t), l = hyp(c, d), u = at1(SPOUT, 0, t), v = at1(SPOUT, 4, t), h = abs(c * v - d * u) / hyp(u, v), w = at(SPOUT, 16, t), q = ((x - at(SPOUT, 0, t)) * c + (z - at(SPOUT, 4, t)) * d) / (l * l);
  return hollow ? oval(q * h, y, h * (1 - 0.1 / l), w - 0.1 + 0.025 * t) : oval(q * h, y, h, w);
}
/** The ovals by their number: 0 to 1 up the outside from CUT, to 2 over the lip, to 3 down the inside. */
const CUT = 0.36, spoutRing = (a, s) => {
  const lip = s > 1 && s < 2, t = s <= 1 ? CUT + (1 - CUT) * s : lip ? s - 1 : 1 - (1 - CUT) * (s - 2), C = lip ? LIP : SPOUT, c = at(C, 8, t), d = at(C, 12, t), less = s >= 2 ? 1 - 0.1 / hyp(c, d) : 1;
  return [at(C, 0, t) + less * c * cos(a), (at(C, 16, t) - (s >= 2 ? 0.1 - 0.025 * t : 0)) * sin(a), at(C, 4, t) + less * d * cos(a)];
};
const cutPlane = (x, z) => { const c = at(SPOUT, 8, CUT), d = at(SPOUT, 12, CUT); return ((x - at(SPOUT, 0, CUT)) * d - (z - at(SPOUT, 4, CUT)) * c) / hyp(c, d); };
const earPane = pane(-1, 22.5, 0.4, 2.4), spoutPane = pane(1, 26.25, 0.3, 1.95);
const teapot = (k) => sewn(
  turned((x, y, z) => { const r = hyp(x, y); return both(max(potWall(r, z), -potHollow(r, z)), z - 2.5, 0.045); }, 0, { n: 96 * k, long: 0.19 / k, bend: 13 / k, marks: [0.3, 0.4, 1.95, 2.4], open: (x, y, z) => spoutPane(x, y, z) > 0 || (earPane(x, y, z) > 0 && bowl(hyp(x, y), z) > -0.05) }),
  levelMesh({ f: (x, y, z) => join(potWall(hyp(x, y), z), HANDLE(x, y, z), 0.25), box: [[-3.08, -0.85, 0.3], [-1.3, 0.85, 2.46]], cells: 34 * k, keep: (x, y, z) => (x < -2.1 ? 1 : earPane(x, y, z) - 0.025 / k) }),
  levelMesh({ f: (x, y, z) => { const r = hyp(x, y); return max(join(potWall(r, z), spout(x, y, z, false), 0.25), -join(potHollow(r, z), spout(x, y, z, true), 0.2)); }, box: [[1.15, -0.98, 0.2], [2.8, 0.98, 2.05]], cells: 32, keep: (x, y, z) => (x > 2.1 ? cutPlane(x, z) : spoutPane(x, y, z)) - 0.025 }),
  drawn(spoutRing, 40, Array.from({ length: 25 }, (_, i) => (i < 9 ? i / 8 : i < 17 ? 1 + (i - 8) / 8 : 2 + (i - 16) / 8))),
);

// The pretzel ...
const DOUGH = [[0, -0.9], [0.6, -0.84], [1.1, -0.45], [1.28, 0.1], [1.08, 0.68], [0.6, 0.98], [0.18, 0.72], [-0.08, 0.28], [-0.42, -0.12], [-0.85, -0.28], [-1.12, -0.33]], OVER = [-0.02, 0.1, 0.16, 0.26, 0.3], UNDER = [-0.14, -0.15, -0.02, 0.2, 0.3];
const dough = (() => {
  const arm = (side, up) => DOUGH.map(([x, y], i) => { const r = 0.125 + 0.175 / (1 + (i / 3) ** 2.2); return [side * x, y, i > 5 ? up[i - 6] : r - 0.3, r, r]; }), R = arm(1, OVER), L = arm(-1, UNDER), far = (A) => A.at(-1);
  return rope(splined([far(L), ...L.slice(1).reverse(), ...R, far(R)]), 0.1, 3);
})();
const pretzel = (k) => levelMesh({ f: dough, box: [[-1.52, -1.3, -0.42], [1.52, 1.2, 0.54]], cells: 60 * k });

// The button ...
const plate = (r) => 0.075 + 0.03 * r * r, HOLE = { at: 0.21, r: 0.12, e: 0.045 };
const button = () => sewn(
  turned((x, y, z) => { const r = hyp(x, y); return join(hyp(r - 0.84, z) - 0.16, max(abs(z + 0.02) - plate(r), r - 0.84), 0.16); }, -0.095, { n: 80, long: 0.034, bend: 12, open: (x, y, z) => abs(z + 0.02) < 0.12 && hyp(abs(x) - HOLE.at, abs(y) - HOLE.at) < 0.192 }),
  ...[[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => drawn((a, s) => { const [d, h] = lip(s, HOLE.e, 0.075), x = i * HOLE.at + (HOLE.r + d) * cos(a), y = j * HOLE.at + (HOLE.r + d) * sin(a); return [x, y, (h * plate(hyp(x, y))) / 0.075 - 0.02]; }, 36, lipSteps(HOLE.e, 0.075, 0.006, 5))),
);

// The Wiffle ball (David N. Mullany, 1953): eight slots, each three quarters of an inch long, in one half of a hollow ball 73 mm wide.
const WALL = 0.1, SLOT = { lo: 27.6 * DEG, hi: 46.3 * DEG, r: 0.106, e: 0.04 }, ballPane = pane(1, 13.5, 0.29, 0.845);
/** Round the slot in the meridian of x: at the angle a of its outline, and through it by s. */
const slotRing = (a, s) => {
  const { lo, hi, r, e } = SLOT, l = hi - lo, u = (a / TAU) * (2 * l + TAU * r), turn = u < l ? 0 : u < l + PI * r ? (u - l) / r : u < 2 * l + PI * r ? PI : (u - 2 * l) / r, h = u < l ? lo + u : u < l + PI * r ? hi : u < 2 * l + PI * r ? hi + l + PI * r - u : lo;
  // (up one side of its middle line, round the upper end, down the other side, round the lower; and from there out along the ball)
  const [d, up] = lip(s, e, WALL / 2), c = cos(r + d), n = sin(r + d), v = n * sin(turn), R = 1 - WALL / 2 + up;
  return [R * (c * cos(h) - v * sin(h)), R * n * cos(turn), R * (c * sin(h) + v * cos(h))];
};
const wiffle = (k) => {
  const open = (x, y, z) => { const l = sqrt(x * x + y * y + z * z), a = Math.atan2(y, x), b = a - (round((a * 8) / TAU) * TAU) / 8, r = hyp(x, y); return ballPane((r * cos(b)) / l, (r * sin(b)) / l, z / l) > 0; }, set = { n: 80 * k, long: 0.13 / k, bend: 13 / k, open };
  const piece = drawn(slotRing, 60 * k, lipSteps(SLOT.e, WALL / 2, 0.006, 6 * k)), spun = (P, i) => { const c = cos((TAU * i) / 8), s = sin((TAU * i) / 8), out = P.slice(); for (let q = 0; q < P.length; q += 3) { out[q] = c * P[q] - s * P[q + 1]; out[q + 1] = s * P[q] + c * P[q + 1]; } return out; };
  return sewn(turned((x, y, z) => hyp(x, z) - 1, -1, { ...set, marks: [0.29, 0.845] }), turned((x, y, z) => 1 - WALL - hyp(x, z), 1 - WALL, { ...set, marks: [0.29 * (1 - WALL), 0.845 * (1 - WALL)] }), ...Array.from({ length: 8 }, (_, i) => ({ pos: spun(piece.pos, i), nrm: spun(piece.nrm, i), tri: piece.tri })));
};

// The half of a bagel ...
const half = () => {
  const r = 0.5, gap = 0.012, e = 0.05, h = gap + e, cx = sqrt((r - e) ** 2 - h * h), a0 = Math.atan2(h, cx);
  const sec = (s) => { let t = s - floor(s); if (t < 0.42) { const a = a0 + ((PI - 2 * a0) * t) / 0.42; return [r * cos(a), r * sin(a)]; } t -= 0.42; if (t < 0.12) { const a = PI - a0 + ((a0 + PI / 2) * t) / 0.12; return [-cx + e * cos(a), h + e * sin(a)]; } t -= 0.12; if (t < 0.34) return [-cx + (2 * cx * t) / 0.34, gap]; t -= 0.34; const a = -PI / 2 + ((a0 + PI / 2) * t) / 0.12; return [cx + e * cos(a), h + e * sin(a)]; };
  return [{ name: 'half', f: (u, s) => { const [x, y] = sec(s), a = PI / 2 + u, c = cos(a), n = sin(a), d = 1 + x * c - y * n; return [d * cos(u), d * sin(u), x * n + y * c]; }, u: [0, TAU], v: [0, 1], n: [128, 50], wrapU: true, wrapV: true }];
};

// ---------------------------------------------------------------------------------------------------------------
// Cloth.

/** The line that g(u, v) = 0 draws where keep(u, v) is positive, from a place just outside of that. */
function seam(g, keep, from) {
  const out = [];
  let on = false;
  const rows = trace(g, from, { long: 0.05, bend: 8, stop: ([u, v]) => { const was = on; on = keep(u, v) > 0; return was && !on; } });
  for (let i = 1; i < rows.length; i++) {
    const [a, b] = [rows[i - 1], rows[i]], p = keep(a[0], a[1]), q = keep(b[0], b[1]), end = () => { const t = p / (p - q); return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]; };
    if (p <= 0 && q > 0) out.push(end());
    if (q > 0) out.push([b[0], b[1]]);
    if (p > 0 && q <= 0) { out.push(end()); break; }
  }
  return out;
}

/**
 * Trousers, as a tailor has them: two tubes, one for each leg, that run into each other above the fork. The measures at the heights -2.2, -1.8 ... 1.4: how far out a tube is at its outer side and at
 * its inner one (below 0: beyond the middle), its half depth, and how far back its middle is.
 */
const tailored = (M) => {
  const n = M.length - 3, C = cubics(...M.slice(0, n).flatMap((_, j) => [0, 1, 2, 3].map((c) => { const [a, b, d, e] = [0, 1, 2, 3].map((i) => M[j + i][c]); return [(a + 4 * b + d) / 6, (2 * b + d) / 3, (b + 2 * d) / 3, (b + 4 * d + e) / 6]; })));
  return (x, y, z) => { const u = min(n - 1e-9, max(0, (z + 1.8) / 0.4)), j = floor(u), t = u - j, o = 16 * j, e = at(C, o, t), i = at(C, o + 4, t), b = at(C, o + 8, t), v = y - at(C, o + 12, t), m = (e + i) / 2, a = (e - i) / 2; return join(oval(x - m, v, a, b), oval(x + m, v, a, b), 0.2); };
};
const HEM = -1.65, trousersKeep = (x, y, z) => min(z - HEM, 1 + 0.12 * y - z);
const trousersAt = tailored([[0.665, 0.28, 0.245, 0.02], [0.655, 0.245, 0.245, 0.02], [0.65, 0.2, 0.25, 0.02], [0.645, 0.15, 0.265, 0.03], [0.645, 0.105, 0.3, 0.02], [0.64, 0.045, 0.36, 0.02], [0.63, -0.2, 0.43, 0.05], [0.565, -0.3, 0.4, 0.03], [0.48, -0.28, 0.345, 0], [0.42, -0.26, 0.32, 0]]);
const trousers = (k) => levelMesh({ f: trousersAt, box: [[-0.82, -0.62, HEM - 0.09], [0.82, 0.62, 1.14]], cells: 60 * k, keep: trousersKeep });

/** The seams of a piece of clothing are where the plane between front and back cuts it, and the same on the other side of x. */
const SIDE = 0.02, sewnAt = (f, keep, from, twice) => { const line = seam((u, v) => f(u, SIDE, v), (u, v) => keep(u, SIDE, v), from), put = (s) => ({ closed: false, points: line.map(([u, v]) => [s * u, SIDE, v]) }); return twice ? [put(1), put(-1)] : [put(1)]; };
const trousersSeams = () => [...sewnAt(trousersAt, trousersKeep, [0.66, HEM - 0.05], true), ...sewnAt(trousersAt, trousersKeep, [-0.23, HEM - 0.05])];
const shirtAt = (x, y, z) => { const u = abs(x), s = (u - 0.34) * 0.819 - (z - 0.56) * 0.574, q = (u - 0.34) * 0.574 + (z - 0.56) * 0.819; return join(both(oval(x, y, 0.54, 0.28), z - 0.97 + 0.27 * sqrt(x * x + 0.03), 0.2), both(oval(q, y, 0.2, 0.17), -s, 0.17), 0.2); };
const shirtKeep = (x, y, z) => { const u = abs(x); return min(z + 1.25, max(0.65 - (u - 0.34) * 0.819 + (z - 0.56) * 0.574, 0.62 - u), sqrt(x * x + (y + 0.16) ** 2 + (z - 0.95) ** 2) - 0.3); };
const shirtSeams = () => [...sewnAt(shirtAt, shirtKeep, [0.54, -1.3], true), ...sewnAt(shirtAt, shirtKeep, [1.012, 0.334], true)];
const shirt = (k) => levelMesh({ f: shirtAt, box: [[-1.12, -0.42, -1.34], [1.12, 0.42, 1.0]], cells: 60 * k, keep: shirtKeep });

const bellsAt = tailored([[1.35, -0.2, 0.9, 0.02], [0.95, 0.02, 0.58, 0.02], [0.68, 0.17, 0.27, 0.02], [0.62, 0.2, 0.2, 0.03], [0.62, 0.14, 0.24, 0.02], [0.63, 0.045, 0.34, 0.02], [0.63, -0.2, 0.42, 0.05], [0.5, -0.3, 0.35, 0.03], [0.6, -0.32, 0.45, 0], [0.95, -0.35, 0.8, 0]]);
const bellsSeams = () => [...sewnAt(bellsAt, trousersKeep, [0.8, HEM - 0.05], true), ...sewnAt(bellsAt, trousersKeep, [-0.1, HEM - 0.05])];
const bells = (k) => levelMesh({ f: bellsAt, box: [[-1.12, -0.7, HEM - 0.09], [1.12, 0.7, 1.14]], cells: 60 * k, keep: trousersKeep });

// The monkey pants ...
const S8 = sqrt(8) / 3, AXES = [0, 0, 1, ...[-150, -30, 90].flatMap((d) => [S8 * cos(d * DEG), S8 * sin(d * DEG), -1 / 3])];
const monkeyAt = (x, y, z) => {
  let s = 0;
  for (let i = 0; i < 12; i += 3) { const h = x * AXES[i] + y * AXES[i + 1] + z * AXES[i + 2], r = sqrt(max(0, x * x + y * y + z * z - h * h)); s += exp(-(h > 0 ? r - 0.5 * cosh((h - 1) / 1.1) : sqrt(r * r + h * h) - 0.5 * cosh(1 / 1.1)) / 0.12); }
  return -0.12 * log(s);
};
const monkeyKeep = (x, y, z) => { let m = Infinity; for (let i = 0; i < 12; i += 3) m = min(m, 1.35 - x * AXES[i] - y * AXES[i + 1] - z * AXES[i + 2]); return m; };
const monkey = (k) => levelMesh({ f: monkeyAt, box: [[-1.75, -1.75, -1.05], [1.75, 1.75, 1.5]], cells: 60 * k, keep: monkeyKeep });

const monkeySeams = () => {
  const out = [];
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
    // in the mirror of two of the axes: v along the middle between them, u from the one toward the other; w is square to it
    const a = AXES.slice(3 * i, 3 * i + 3), b = AXES.slice(3 * j, 3 * j + 3), unit = (p) => { const l = Math.hypot(...p); return p.map((x) => x / l); }, V = unit(a.map((x, k) => x + b[k])), U = unit(b.map((x, k) => x - a[k])), W = [U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]];
    const put = (u, v) => [0, 1, 2].map((k) => u * U[k] + v * V[k]), line = seam((u, v) => monkeyAt(...put(u, v)), (u, v) => monkeyKeep(...put(u, v)), [0.85, 1.26]);
    out.push({ closed: false, points: line.map(([u, v]) => put(u, v)) });
  }
  return out;
};
export const EVERYDAY = {
  coffee_mug: { id: 'coffee_mug', closed: true, sides: 2, mesh: mug, front: 1, eye: { az: 28, el: 27 }, seams: NO_SEAMS },
  klein_stein: { id: 'klein_stein', closed: true, sides: 1, mesh: stein, front: 1, eye: { az: 8, el: 34 }, seams: steinSeam },
  utah_teapot: { id: 'utah_teapot', closed: true, sides: 2, mesh: teapot, front: 1, eye: { az: -24, el: 30 }, seams: NO_SEAMS },
  pretzel: { id: 'pretzel', closed: true, sides: 2, mesh: pretzel, front: 1, eye: { az: -8, el: 58 }, seams: NO_SEAMS },
  shirt_button: { id: 'shirt_button', closed: true, sides: 2, mesh: button, front: 1, eye: { az: -18, el: 48 }, seams: NO_SEAMS },
  wiffle_ball: { id: 'wiffle_ball', closed: true, sides: 2, mesh: wiffle, front: 1, eye: { az: 10, el: 48 }, seams: NO_SEAMS },
  bagel_half: { id: 'bagel_half', closed: true, sides: 2, charts: half, front: 1, eye: { az: 60, el: 40 }, seams: NO_SEAMS },
  trousers: { id: 'trousers', closed: false, sides: 2, mesh: trousers, lines: trousersSeams, front: 1, eye: { az: 24, el: 20 } },
  t_shirt: { id: 't_shirt', closed: false, sides: 2, mesh: shirt, lines: shirtSeams, front: 1, eye: { az: 20, el: 24 } },
  bell_bottoms: { id: 'bell_bottoms', closed: false, ends: true, sides: 2, mesh: bells, lines: bellsSeams, front: 1, eye: { az: 24, el: 20 } },
  monkey_pants: { id: 'monkey_pants', closed: false, ends: true, sides: 2, mesh: monkey, lines: monkeySeams, front: 1, eye: { az: 22, el: 20 } },
};
