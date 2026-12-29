// surface-shapes-balls.js: surfaces that a topologist cannot tell from a round ball, and nobody else would take for one (pure: no page, no GL).
//
// Morin's half-way model, where a sphere that is being turned inside out has as much of its inside out as of its outside; two spheres
// that are wild (Alexander's, with horns, and the one of Fox and Artin); solids that roll, or will not lie still, or are equally wide
// every way; an ellipsoid with the lines along which it bends; and four spindles on which every straightest line comes back to itself.

import { add3 as add, sub3 as sub, scale3 as mul, mix3 as mix, combine3 as lin, dot3 as dot, cross3 as cross, norm3 as norm, len3 as len, mod, clamp, smoothstep } from './gl-math.js';

const { PI, SQRT2, abs, acos, asin, atan, atan2, cbrt, cos, floor, log, max, min, round, sign, sin, sqrt, tan } = Math, TAU = 2 * PI, DEG = PI / 180, NO_SEAMS = () => [];
const list = (n, f) => Array.from({ length: n }, (_, i) => f(i));

/** The point a part t of the way from a to b on the unit sphere. */
const slerp = (a, b, t) => { const w = acos(clamp(dot(a, b), -1, 1)); return lin(sin((1 - t) * w) / sin(w), a, sin(t * w) / sin(w), b); };
/** The six sides of a cube, each as its way out and the two ways along it. */
const SIDES = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, -1, 0], [0, 0, -1]].map((c) => { const a = [c[2], c[0], c[1]].map(abs); return [c, a, cross(c, a)]; });
/**
 * A map f of the whole sphere as one mesh: a cube blown up, with N cells along an edge. It has no pole, and its cells are all of about one size. light(p, n): the way out of the skin at p, where the point n of the
 * sphere has gone. (It is known for all that is made so, and six charts, each of which has to feel for it, took five times as long.)
 */
function blown(f, light, N) {
  const pos = [], nrm = [], tri = [], weld = [], known = new Map(), way = (i) => tan((PI / 4) * ((2 * i) / N - 1));
  for (const [c, a, b] of SIDES) for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    // (a point on an edge of the cube is told by every side that has it, and is one)
    const n = norm(add(c, lin(way(i), a, way(j), b))), p = f(n), q = light(p, n), v = weld.length, key = i % N && j % N ? v : n.map((x) => x.toFixed(4)).join();
    if (!known.has(key)) known.set(key, v);
    pos.push(p[0], p[1], p[2]); nrm.push(q[0], q[1], q[2]); weld.push(known.get(key));
    if (i < N && j < N) tri.push(v, v + 1, v + N + 2, v, v + N + 2, v + N + 1);
  }
  return { pos, nrm, tri, weld };
}

/** A closed line with no more points than it needs: one where it has turned by 4 degrees since the last, or gone on by 0.12. */
function sparse(P) {
  const points = [];
  let was = null;
  P.forEach((p, i) => { const d = norm(sub(P[(i + 1) % P.length], p)); if (!was || dot(d, was) < 0.9976 || len(sub(p, points.at(-1))) > 0.12) { points.push(p); was = d; } });
  return { closed: true, points };
}

/**
 * A point p of a line that lies on the skin, let into it. The stage draws a line as a tube, 0.0096 in radius to a drawing that reaches 1 from its middle. With the middle of the tube on the skin a stub of it stood out
 * wherever a line goes over the outline: so it lies below, by `part` of its radius. (Much deeper than this the line breaks up at the edges of the mesh.) n: the way out there; far: how far the drawing reaches.
 */
const letIn = (p, n, far, part = 0.6) => sub(p, mul(n, 0.0096 * part * far));

/** The integral of f from a to b: Gauss's rule, five places in each of six pieces. */
const GAUSS = [[-0.906179845938664, 0.236926885056189], [-0.538469310105683, 0.478628670499366], [0, 0.568888888888889], [0.538469310105683, 0.478628670499366], [0.906179845938664, 0.236926885056189]];
function integral(f, a, b) {
  const h = (b - a) / 6;
  let s = 0;
  for (let i = 0; i < 6; i++) for (const [x, w] of GAUSS) s += w * f(a + h * (i + 0.5 + x / 2));
  return (s * h) / 2;
}

/**
 * A round skin along a line, told by its rows: c a point of the line, way where the line goes there, r how far out the skin is, lean how far its light leans forward (an angle), n how many points the row has.
 * A row of one point closes it, and two rows may have different numbers of points.
 */
function hose(rows) {
  const pos = [], nrm = [], tri = [];
  let u = null, was = 0, m = 0;
  for (const { c, way, r, lean, n } of rows) {
    // (the two ways across are carried along the line, and turn no more than it does)
    u = norm(u ? sub(u, mul(way, dot(u, way))) : cross(way, abs(way[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    const v = cross(way, u), at = pos.length / 3;
    for (let i = 0; i < n; i++) {
      const w = lin(cos((TAU * i) / n), u, sin((TAU * i) / n), v), p = add(c, mul(w, r)), q = lin(cos(lean), w, sin(lean), way);
      pos.push(p[0], p[1], p[2]); nrm.push(q[0], q[1], q[2]);
    }
    // the strip from the row before: a step along the one or along the other, whichever is behind
    for (let i = 0, j = 0; m && (i < m || j < n);) {
      if (j === n || (i < m && (i + 1) * n <= (j + 1) * m)) { if (m > 1) tri.push(was + i, was + ((i + 1) % m), at + (j % n)); i++; } else { if (n > 1) tri.push(was + (i % m), at + ((j + 1) % n), at + j); j++; }
    }
    was = at; m = n;
  }
  return { pos, nrm, tri };
}

/**
 * A smooth skin from a coarse closed cage of faces with four corners. Every round cuts each face into four and draws all points in towards those round them (Edwin Catmull and Jim Clark, Recursively generated
 * B-spline surfaces on arbitrary topological meshes, 1978). P: the corners, three numbers each. Q: the faces, four corners each, counter-clockwise from outside.
 * fit(p) may say where a point p belongs in the end, and its light: [p, n].
 */
function smoothed([P, Q], rounds, fit) {
  for (; rounds > 0; rounds--) {
    // the old corners, then the middles of the faces, then those of the edges: a closed cage has two edges for every face
    const n = P.length / 3, m = Q.length / 4, A = new Float64Array(3 * (n + 3 * m)), deg = new Uint8Array(n), edges = new Map(), out = [];
    for (let q = 0; q < m; q++) {
      const g = n + q, e = [];
      for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) A[3 * g + k] += P[3 * Q[4 * q + i] + k] / 4;
      for (let i = 0; i < 4; i++) {
        const a = Q[4 * q + i], b = Q[4 * q + ((i + 1) & 3)], key = a < b ? a * 1e6 + b : b * 1e6 + a, first = !edges.has(key);
        if (first) edges.set(key, n + m + edges.size);
        e[i] = edges.get(key); deg[a]++;
        for (let k = 0; k < 3; k++) { const ab = P[3 * a + k] + P[3 * b + k], c = A[3 * g + k]; A[3 * e[i] + k] += ((first ? ab : 0) + c) / 4; A[3 * a + k] += ab + c; }
      }
      for (let i = 0; i < 4; i++) out.push(Q[4 * q + i], e[i], g, e[(i + 3) & 3]);
    }
    for (let v = 0; v < n; v++) for (let k = 0; k < 3; k++) A[3 * v + k] = A[3 * v + k] / deg[v] ** 2 + (1 - 3 / deg[v]) * P[3 * v + k];
    P = A; Q = out;
  }
  // each face in two along the shorter way across; and the light, from the faces round a point
  const nrm = new Float64Array(P.length), tri = [], at = (v) => [P[3 * v], P[3 * v + 1], P[3 * v + 2]], fitted = list(P.length / 3, (v) => fit(at(v)));
  fitted.forEach((f, v) => { if (f) P.set(f[0], 3 * v); });
  for (let q = 0; q < Q.length; q += 4) {
    const [a, b, c, d] = Q.slice(q, q + 4), x = sub(at(c), at(a)), y = sub(at(d), at(b)), g = cross(x, y);
    for (const v of [a, b, c, d]) for (let k = 0; k < 3; k++) nrm[3 * v + k] += g[k];
    if (dot(x, x) < dot(y, y)) tri.push(a, b, c, a, c, d); else tri.push(a, b, d, b, c, d);
  }
  fitted.forEach((f, v) => nrm.set(f ? f[1] : norm(nrm.subarray(3 * v, 3 * v + 3)), 3 * v));
  return { pos: P, nrm, tri };
}

// ---------------------------------------------------------------------------------------------------------------
// The sphere, half turned inside out.

// Bernard Morin's half-way model of a sphere eversion, by the formula of Rob Kusner (Conformal geometry and complete minimal surfaces, Bulletin AMS 17, 1987): a minimal sphere with four flat ends, z running over
// the plane of numbers and infinity, and that turned inside out about a point of its axis, so that each end closes and all four go through one point. A quarter turn about the axis is z -> i / conj z on the
// sphere, and so turns the sphere over: what was outside is inside then, and the second half of the eversion is the first half run backwards. Both colours are seen, in equal parts (`both`).
//   LIFT: how far that point of the axis is from the middle. The nearer, the longer the lobes.
const LIFT = 0.4, R12 = 2 * sqrt(3);
function morinAt(x, y) {
  const x2 = x * x - y * y, y2 = 2 * x * y, x3 = x2 * x - y2 * y, y3 = x2 * y + y2 * x, x4 = x2 * x2 - y2 * y2, y4 = 2 * x2 * y2;
  const dr = x4 + R12 * x2 - 1, di = y4 + R12 * y2, dd = dr * dr + di * di;
  const a = (x3 - x) * di - (y3 - y) * dr, b = (x3 + x) * dr + (y3 + y) * di, c = ((x4 + 1) * di - y4 * dr) / 2 + LIFT * dd, g = dd / (a * a + b * b + c * c || 1e-300);
  return [g * a, -g * b, -g * c];
}
/**
 * The mesh is one of its four lobes and that lobe's three quarter turns, each with its other side out. On the sphere the four are the faces of a tetrahedron blown up. In the middle of a face the map stretches the
 * sphere some ten times as much as at its corners: so the points stand closer there (`spread`), and lie evenly on the lobe. Every other row stands half a step on, and no cell is long from corner to corner.
 */
function morin(k) {
  const N = 28 * k, M = 36 * k, n = 3 * N, all = n * M + 1, first = [], pos = [], nrm = [], tri = [], weld = [];
  const id = (l, i, j) => (l & 3) * all + (j ? 1 + (j - 1) * n + mod(i, n) : 0), ca = cos(66 * DEG), sa = sin(66 * DEG);
  const [mid, ...corners] = [[0, 1, -0.97], [-SQRT2, 0, -1], [SQRT2, 0, -1], [0, SQRT2, 1]].map(([x, y, z]) => norm([x * ca - y * sa, x * sa + y * ca, z]));
  /** The part t of the way over the angle w, in steps that are short near 0 and grow from there: the larger `zoom`, the shorter the first. */
  const spread = (t, w, zoom) => atan(tan(t * atan(zoom * tan(w))) / zoom) / w;
  // row j from the middle, and i the way round: three sides, from corner to corner (half a side has the angle whose tangent is the root of 2)
  for (let j = 0; j <= M; j++) for (let i = 0; i < (j ? n : 1); i++) {
    const at = (i + (j & 1) / 2) / N, s = floor(at), rim = slerp(corners[s], corners[(s + 1) % 3], (1 + spread(2 * (at - s) - 1, atan(SQRT2), 1.5)) / 2), w = acos(dot(rim, mid)) / 2, p = slerp(mid, rim, spread(j / M, w, 5));
    const x = p[0] / (1 - p[2]), y = p[1] / (1 - p[2]), e = 1e-4;
    first.push([morinAt(x, y), norm(cross(sub(morinAt(x + e, y), morinAt(x - e, y)), sub(morinAt(x, y + e), morinAt(x, y - e))))]);
  }
  for (let l = 0; l < 4; l++) {
    const side = l & 1 ? -1 : 1, turn = ([x, y, z], s) => [[x, y], [y, -x], [-x, -y], [-y, x]][l].concat(z).map((v) => s * v), face = (a, b, c) => (side > 0 ? tri.push(a, b, c) : tri.push(a, c, b));
    for (const [p, m] of first) { weld.push(weld.length); pos.push(...turn(p, 1)); nrm.push(...turn(m, side)); }
    for (let j = 0; j < M; j++) for (let i = 0, o = j & 1; i < n; i++) { if (j) face(id(l, i, j), id(l, i + o, j + 1), id(l, i + 1, j)); face(id(l, i + 1 - o, j), id(l, i, j + 1), id(l, i + 1, j + 1)); }
  }
  // the seams between the lobes: a face's first side is one with that of the face across, run the other way, and its two others go to the next face and to the last
  for (let l = 0; l < 4; l++) for (let i = 0; i <= N; i++) for (const [a, b] of [[i, id(l + 2, N - i, M)], [N + i, id(l + 3, 2 * N + i, M)], [2 * N + i, id(l + 1, N + i, M)]]) weld[id(l, a, M)] = min(weld[id(l, a, M)], b);
  return { pos, nrm, tri, weld };
}
/** Where it passes through itself: two circles, which cross on the axis above and below; and one line that goes four times through the point of all four sheets, a quarter turn on each time. */
function morinSeams() {
  const e = 1e-5, h = 0.05, slope = (p, q) => mul(sub(p, q), 0.5 / e);
  const sheet = ([x, y]) => { const U = slope(morinAt(x + e, y), morinAt(x - e, y)), V = slope(morinAt(x, y + e), morinAt(x, y - e)); return { P: morinAt(x, y), U, V, N: cross(U, V) }; };
  // The line is followed on both of its sheets at once, from the ends at z = 0.5176 and z = -1.9319 i: each step goes to where the two sheets meet in a plane across the way (Newton). The way is where the last
  // step went, and not what the two sheets say: where the line crosses a circle they only touch.
  const a = [sqrt(2 - sqrt(3)), 0], b = [0, -sqrt(2 + sqrt(3))], loop = [[0, 0, 0]];
  for (let way = null, p = loop[0]; loop.length < 400;) {
    let q = p;
    for (let i = 0; i < 6; i++) {
      const A = sheet(a), B = sheet(b), n = cross(A.N, B.N);
      way = way || norm(n);
      q = add(p, mul(add(lin(dot(A.N, sub(A.P, p)), cross(B.N, way), dot(B.N, sub(B.P, p)), cross(way, A.N)), mul(n, h)), 1 / dot(way, n)));
      for (const [z, S] of [[a, A], [b, B]]) { const o = sub(q, S.P), l = dot(S.N, S.N); z[0] += dot(cross(o, S.V), S.N) / l; z[1] += dot(cross(S.U, o), S.N) / l; }
    }
    if (loop.length > 9 && len(q) < h) break;
    way = norm(sub(q, p));
    loop.push(p = q);
  }
  const quarter = ([x, y, z]) => [-y, x, z], once = loop.map(quarter), twice = once.map(quarter), ring = list(72, (i) => [sin(5 * i * DEG) / (2 * LIFT), 0, -(1 + cos(5 * i * DEG)) / (2 * LIFT)]);
  return [{ closed: true, points: ring }, { closed: true, points: ring.map(quarter) }, sparse([...loop, ...once, ...twice, ...twice.map(quarter)])];
}

// ---------------------------------------------------------------------------------------------------------------
// Two wild spheres.

// Alexander's horned sphere (J. W. Alexander, An example of a simply connected surface bounding a region which is not simply connected, Proceedings of the National Academy of Sciences 10, 1924). Two horns grow from
// a ball and bend towards each other. Where a horn ends it bears a ring that is open at one place and clasped with the ring of the horn across, as in his own figure; and in each opening the same begins again, for
// ever. Here it stops after the fourth time, and no ring is closed: it is a sphere yet. Every horn is an arc of a circle, and a half turn about the upright axis brings the whole back to itself.
//   GROW: a ring to the one that it stands in; FIRST: the first two to the circles of the great horns, which have the radius 1. BALL: the ball's radius; RISE: how steeply the great horns leave it.
//   TILT, LEAN: how far a ring is turned out of the plane that its horn lies in, and its horn out of its way there: so the two rings of a pair keep 0.72 of their radius apart.
//   THICK: half the side of the square that a horn's round section is made of, to its ring; ROOT: the same where a great horn leaves the ball.
//   STAGES: how often it begins again; STEPS: how many degrees of its circle a horn goes from square to square, by its stage.
const GROW = 0.45, FIRST = 0.8, BALL = 0.85, RISE = 18 * DEG, TILT = 30 * DEG, LEAN = 8 * DEG, THICK = 0.19, ROOT = 0.22, STAGES = 4, STEPS = [15, 30, 40, 45, 45];
/** Half the opening of a ring of radius 1 about x = x0, seen from its middle, when it is to hold two rings of radius r, the middle of each on the rim of the other: sin a + x0 = r (cos a + 1/2). */
const opening = (r, x0) => { let a = 0; for (let i = 0; i < 60; i++) a += (asin(clamp(r * (cos(a) + 0.5) - x0, -1, 1)) - a) / 2; return a; };
/** The middles of the two great circles, (X0, 0, Z0) and its image; the angle at which the horns on them end, from below, and their section there. */
const X0 = BALL * cos(RISE) - sin(RISE), Z0 = BALL * sin(RISE) + cos(RISE), LAST = PI - opening(FIRST, X0), NARROW = 1.25 * THICK * FIRST;
function hornedCage() {
  const P = [], Q = [], put = (p) => P.push(p[0], p[1], p[2]) / 3 - 1;
  /** Four corners round c, h to either side along a and along b: counter-clockwise for who sees the horn come. */
  const square = (c, a, b, h) => [[h, h], [-h, h], [-h, -h], [h, -h]].map(([s, t]) => put(add(c, lin(s, a, t, b))));
  const wall = (A, B, open = -1) => { for (let i = 0; i < 4; i++) if (i !== open) Q.push(A[i], A[(i + 1) & 3], B[(i + 1) & 3], B[i]); }, half = opening(GROW, 0);
  /** A horn from the square `from` along the circle c + r (cos a X + sin a Y), from a0 to a1, its section h0 at first and h1 at last; and then what it bears. */
  const horn = (from, c, r, X, Y, a0, a1, h0, h1, stage) => {
    const n = max(1, round((a1 - a0) / (STEPS[stage] * DEG))), step = (a1 - a0) / n, tip = stage === STAGES;
    const N = cross(Y, X), out = (a) => lin(cos(a), X, sin(a), Y), E = out(a1), T = lin(-sin(a1), X, cos(a1), Y), end = add(c, mul(E, r));
    const set = (at, e, w, h) => square(at, lin(cos(w), e, sin(w), N), lin(-sin(w), e, cos(w), N), h);
    let ring = from;
    // (a circle comes out a little smaller than the squares that it is told by; and they turn on the way to how the next ring lies)
    for (let i = 1; i < n + tip; i++) { const e = out(a0 + i * step), next = set(add(c, mul(e, (3 * r) / (2 + cos(step)))), e, (TILT * i) / n, h0 + ((h1 - h0) * i) / n); wall(ring, next); ring = next; }
    if (tip) { const top = set(add(end, mul(T, 0.95 * h1)), E, TILT, 0.62 * h1); wall(ring, top); Q.push(...top); return; }
    // the fork: a piece of the next ring, A to B, that lies open to the outside, where this horn ends; and from it the ring's two arms, a short one and a long one
    const way = lin(cos(LEAN), T, sin(LEAN), N), back = mul(way, -1), up = lin(cos(TILT), E, sin(TILT), cross(way, E)), M = cross(way, up);
    const R = r * (stage ? GROW : FIRST), h = THICK * R, mid = add(end, mul(way, R)), d = asin((1.4 * h) / (R + h));
    const [A, B] = [-1, 1].map((s) => { const e = lin(cos(d), back, s * sin(d), up); return square(add(mid, mul(e, R)), e, M, h); });
    wall(A, B, 3); wall(ring, [B[0], A[0], A[3], B[3]]);
    horn(B, mid, R, back, up, d, PI / 2 - half, h, 0.6 * h, stage + 1);
    horn(A.reverse(), mid, R, back, mul(up, -1), d, 1.5 * PI - half, h, 0.6 * h, stage + 1);
  };
  // The ball: a cube blown up, each side cut in 25, left and right turned up by RISE. The middle squares there are where the horns grow.
  const w = tan(asin(ROOT / BALL)), g = [-1, -0.56, -w, w, 0.56, 1], known = new Map();
  const at = (p) => {
    const key = p.map((x) => x.toFixed(3)).join();
    if (!known.has(key)) { const [x, y, z] = norm(p), a = RISE * x; known.set(key, put(mul([x * cos(a) - z * sin(a), y, x * sin(a) + z * cos(a)], 1.04 * BALL))); }
    return known.get(key);
  };
  for (const [c, a, b] of SIDES) for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
    const face = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([p, q]) => at(add(c, lin(g[p], a, g[q], b)))), k = c[0] > 0 ? 1 : 3;
    if (!c[0] || i !== 2 || j !== 2) Q.push(...face); else horn([0, 1, 2, 3].map((q) => face[(q + k) & 3]), [c[0] * X0, 0, Z0], 1, [0, 0, -1], c, RISE, LAST, ROOT, NARROW, 0);
  }
  return [P, Q];
}
/** About how far a point is outside the ball and the two great horns together, with a fillet between them that is gone where the left half meets the right. (0.93: how wide a smoothed square is, to its half side.) */
function outsideBall(x, y, z) {
  const u = abs(x) - X0, v = Z0 - z, a = sqrt(x * x + y * y + z * z) - BALL, c = sqrt(u * u + v * v) - 1;
  const b = sqrt(c * c + y * y) - 0.93 * (ROOT + ((NARROW - ROOT) * (atan2(u, v) - RISE)) / (LAST - RISE)), h = 0.4 - abs(a - b);
  return min(a, b) - (h > 0 ? (smoothstep(0, 0.4, abs(x)) * h * h * h) / 0.96 : 0);
}
/** The cage alone leaves dents where a horn leaves the ball. So below the middle of the great horns the points are put on the ball and the horns themselves (Newton), and lit as these are. */
function onBall(p) {
  if (p[2] > Z0) return null;
  let q = p, g = null;
  for (let i = 0; i < 4; i++) {
    const [x, y, z] = q, e = 1e-4, f = outsideBall(x, y, z);
    g = [outsideBall(x + e, y, z) - f, outsideBall(x, y + e, z) - f, outsideBall(x, y, z + e) - f];
    q = sub(q, mul(g, (e * f) / dot(g, g)));
  }
  return [mix(q, p, smoothstep(Z0 - 0.6, Z0, p[2])), norm(g)];
}
const horned = (k) => smoothed(hornedCage(), k < 1 ? 1 : 2, onBall);

// The sphere of Ralph Fox and Emil Artin (Some wild cells and spheres in three-dimensional space, Annals of Mathematics 49, 1948): a ball with one horn, and the horn is a chain stitch, every loop drawn through the
// loop before, for ever smaller towards one point. ("Just the chain stitch of knitting extended indefinitely in both directions", they say of such a line; here it goes on in one.) Sixteen loops are drawn.
// (It is the sphere of their Example 3.2, round the arc of Figure 7, but made with the chain stitch of Example 1.1* in place of the pieces of 1.1, as their footnote 9 allows.)
//   STITCH: one stitch as a thread takes it, forward two and back one: how far it is along the chain (besides t), across, and towards the eye, each as three harmonics, cos and sin by turns. It is a crocheted chain
//   sketched by hand and left to straighten itself while its strands keep apart. Its picture crosses itself three times a stitch, over and under by turns, in the same order as in the drawing of Lucien Grillet (3D
//   printed models of wild spheres, Bridges 2022).
//   The chain lies along a spiral, e^(q x) / q in the plane of numbers with q = ln SHRINK + i BOW: every stitch is SHRINK times as large as the one before, and turned on by BOW. SLOPE turns the whole.
const STITCH = [[-0.732, 0.369, 0.112, 0.105, 0.026, 0.034], [0.051, 0.469, -0.016, -0.185, 0.018, 0.047], [-0.09, 0.009, -0.268, 0.062, -0.068, 0.033]], SHRINK = 0.78, BOW = 30 * DEG, SLOPE = 38 * DEG;
/** The thread's middle at t, and how large everything is there. */
function threadAt(t) {
  const [x, y, z] = STITCH.map((h) => { let v = 0; for (let j = 0; j < 3; j++) v += h[2 * j] * cos(TAU * (j + 1) * t) + h[2 * j + 1] * sin(TAU * (j + 1) * t); return v; });
  const L = log(SHRINK), d = L * L + BOW * BOW, g = SHRINK ** (t + x), w = BOW * (t + x) + SLOPE, a = (g * L) / d, b = g * (y - BOW / d);
  // (the first strand has no loop to go through, and comes straight from the ball)
  return { p: [a * cos(w) - b * sin(w), -g * z * smoothstep(0, 0.3, t), a * sin(w) + b * cos(w)], g };
}
function foxArtin(k) {
  const R = 0.64, F = 0.4, THREAD = 0.112, e = 1e-3, rows = [];
  const row = (t, n) => { const p = threadAt(t - e), q = threadAt(t + e), { p: c, g } = threadAt(t), s = sub(q.p, p.p); return { c, way: norm(s), r: THREAD * g, lean: -atan((THREAD * (q.g - p.g)) / len(s)), n }; };
  // the ball, from its far side, and the hollow of radius F that leads over to the thread
  const { c, way, r } = row(0, 0), reach = sqrt((R + F) ** 2 - (r + F) ** 2), edge = asin(reach / (R + F)), on = (x) => add(c, mul(way, x - reach - 0.1)), nb = 28 * k, nf = 12 * k;
  for (let i = 0; i <= nb; i++) { const a = -PI / 2 + ((edge + PI / 2) * i) / nb; rows.push({ c: on(R * sin(a)), way, r: R * cos(a), lean: a, n: i ? 48 * k : 1 }); }
  for (let i = 1; i <= nf; i++) { const a = edge * (1 - i / nf); rows.push({ c: on(reach - F * sin(a)), way, r: r + F - F * cos(a), lean: a, n: (i < nf / 2 ? 48 : 24) * k }); }
  for (let s = 0; s < 16; s++) { const m = round(max(26, 84 * 0.86 ** s) * k); for (let i = 0; i < m; i++) rows.push(row(s + i / m, (s < 3 ? 24 : s < 8 ? 16 : 8) * k)); }
  rows.push({ ...row(16, 1), r: 0, lean: PI / 2 });
  return hose(rows);
}

// ---------------------------------------------------------------------------------------------------------------
// Solids.

/**
 * What two arcs span that lie in planes at right angles. Its skin is one band of straight lines, each from a point A(u) of the one arc to a point B(u) of the other, u once round from 0 to 4. Each arc is run along
 * forth and back, A(u) = A(2 - u) and B(u) = B(-u), so the band's two edges are each sewn to themselves. When the body rolls, one line after another lies flat on the table: along a line the light is the same.
 */
function roller(A, B, k) {
  const nu = 192 * k, nv = 8, e = 1e-4, pos = [], nrm = [], tri = [], weld = [], id = (i, j) => mod(i, nu) * (nv + 1) + j;
  for (let i = 0; i < nu; i++) {
    const u = (4 * i) / nu, a = A(u), b = B(u), n = norm(cross(sub(add(A(u + e), B(u + e)), add(A(u - e), B(u - e))), sub(b, a)));
    for (let j = 0; j <= nv; j++) { const p = mix(a, b, j / nv); pos.push(p[0], p[1], p[2]); nrm.push(n[0], n[1], n[2]); weld.push(min(id(i, j), j === 0 ? id(nu / 2 - i, 0) : j === nv ? id(-i, nv) : id(i, j))); }
    for (let j = 0; j < nv; j++) tri.push(id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j), id(i + 1, j + 1), id(i, j + 1));
  }
  return { pos, nrm, tri, weld };
}

// The oloid (Paul Schatz, 1929): two circles of radius 1 in planes at right angles, each through the middle of the other. A line of its skin goes from the angle s of the one to the angle t of the other where
// (1 + cos s)(1 + cos t) = 1, that is cos(s/2) cos(t/2) = 1/2, and all of them are sqrt(3) long (Hans Dirnböck and Hellmuth Stachel, The development of the oloid, Journal for Geometry and Graphics 1, 1997).
// (With cos(s/2) = 2^(-sin² a) and cos(t/2) = 2^(-cos² a) the product is 1/2 for every a, and both ends of a line go smoothly. Told by s alone, t would run away where s turns back.)
const swing = (x) => 2 * sign(x) * acos(2 ** -(x * x));
const oloid = (k) => roller((u) => { const s = swing(sin((PI * u) / 2)); return [sin(s), -0.5 - cos(s), 0]; }, (u) => { const t = swing(cos((PI * u) / 2)); return [0, 0.5 + cos(t), sin(t)]; }, k);

// The sphericon (Colin Roberts, 1969; David Hirsch, 1980): a double cone with right angles at its tips, cut in two through them, and one half turned by a quarter. It is what two half circles span: while one end of a
// line runs along the one, the other rests at a tip, which is an end of the other half circle.
const swung = (u) => (PI / 2) * clamp(2 - 2 * abs(mod(u, 4) - 1.5), -1, 1);
const sphericon = (k) => roller((u) => [cos(swung(u + 0.5)), sin(swung(u + 0.5)), 0], (u) => [-cos(swung(u - 0.5)), 0, -sin(swung(u - 0.5))], k);

// Ernst Meissner's solid of constant width (about 1911; in plaster with Friedrich Schilling, Drei Gipsmodelle von Flächen konstanter Breite, 1912). Four balls of radius 1, each about a corner of a regular tetrahedron
// with edges of length 1, have a common part that is a little too wide from edge to edge. So the three edges at one corner are rounded: from the one face to the other the arc between two corners, which has the
// corner across for its middle, is turned about the straight edge. The three edges that stay sharp are arcs of radius sqrt(3) / 2 about the middle of the edge across. It stands on the corner of the round ones.
function meissner() {
  const P = [[0, 0, -sqrt(2 / 3)], ...list(3, (i) => [cos((TAU * i) / 3) / sqrt(3), -sin((TAU * i) / 3) / sqrt(3), 0])], N = 20, H = sqrt(3) / 2;
  /** The piece of the ball about corner c, from its middle to its three sides: `ring`, the other corners, clockwise from outside. */
  const cap = (c, ring) => {
    const mid = norm(sub(add(add(P[ring[0]], P[ring[1]]), P[ring[2]]), mul(P[c], 3)));
    const side = (s) => {
      const i = min(2, floor(mod(s, 3))), t = mod(s, 3) - i, a = ring[i], b = ring[(i + 1) % 3], m = mix(P[c], P[ring[(i + 2) % 3]], 0.5);
      if (!a || !b) return slerp(sub(P[a], P[c]), sub(P[b], P[c]), t);
      return sub(add(m, mul(slerp(mul(sub(P[a], m), 1 / H), mul(sub(P[b], m), 1 / H), t), H)), P[c]);
    };
    return { name: `cap ${c}`, f: (s, v) => add(P[c], v ? slerp(mid, side(s), v) : mid), u: [0, 3], v: [0, 1], n: [3 * N, N], wrapU: true, pole0: true };
  };
  /** The round edge from corner 0 to corner a, between the faces across from c and from d. */
  const edge = (a, c, d) => {
    const m = mix(P[0], P[a], 0.5), along = sub(P[a], P[0]), x = norm(sub(m, P[c])), y = norm(sub(m, P[d]));
    return { name: `edge ${a}`, f: (v, t) => add(m, lin(cos(t) - H, slerp(x, y, v), sin(t), along)), u: [0, 1], v: [-PI / 6, PI / 6], n: [12, N] };
  };
  return [cap(0, [1, 2, 3]), cap(1, [0, 3, 2]), cap(2, [0, 1, 3]), cap(3, [0, 2, 1]), edge(1, 2, 3), edge(2, 3, 1), edge(3, 1, 2)];
}

// Gaspard Monge's ellipsoid (Sur les lignes de courbure de la surface de l'ellipsoïde, Journal de l'École polytechnique, 1796) with its lines of curvature, along which it bends most and least. They run round four
// points, the umbilics, where it bends alike every way. In Jacobi's two angles, w and b, a line has one of them the same all along. The steps from line to line are such that both sets are equally close
// everywhere, and with these three axes the net is one of squares, six by four to a quarter.
const AXES = [1.5, 1.107, 0.75], [AA, BB, CC] = AXES.map((x) => x * x);
const ellipsoid = ([x, y, z]) => [AXES[0] * x, AXES[1] * y, AXES[2] * z];
/** The way out of its skin at p. */
const outOf = (p) => norm([p[0] / AA, p[1] / BB, p[2] / CC]);
const jacobi = (w, b) => ellipsoid([cos(w) * sqrt((AA - BB * sin(b) ** 2 - CC * cos(b) ** 2) / (AA - CC)), cos(b) * sin(w), sin(b) * sqrt((AA * sin(w) ** 2 + BB * cos(w) ** 2 - CC) / (AA - CC))]);
function curvatureLines() {
  const fw = (w) => { const q = AA * sin(w) ** 2 + BB * cos(w) ** 2; return sqrt(q / (q - CC)); }, fb = (b) => { const q = BB * sin(b) ** 2 + CC * cos(b) ** 2; return sqrt(q / (AA - q)); };
  /** The angle up to which the integral of f is the part t of what it is up to a right angle (Newton). */
  const upTo = (f, t) => { const all = t * integral(f, 0, PI / 2); let x = (t * PI) / 2; for (let i = 0; i < 6; i++) x -= (integral(f, 0, x) - all) / f(x); return x; };
  const line = (f) => sparse(list(180, (i) => { const p = f(2 * i * DEG); return letIn(p, outOf(p), AXES[0]); })), out = [line((a) => ellipsoid([cos(a), 0, sin(a)]))];
  for (let i = 1; i < 12; i++) { const w = i < 7 ? upTo(fw, i / 6) : PI - upTo(fw, 2 - i / 6); out.push(line((a) => (cos(a) >= 0 ? jacobi(w, a) : jacobi(-w, PI - a)))); }
  for (let j = -3; j < 4; j++) { const b = sign(j) * upTo(fb, abs(j) / 4); out.push(line((a) => jacobi(a, b))); }
  return out;
}

// The Gömböc: a convex body of even density that rests on one point only and balances on one other. Vladimir Arnold asked in 1995 whether there is one, and Gábor Domokos and Péter Várkonyi made it (Mono-monostatic
// bodies: the answer to Arnold's question, The Mathematical Intelligencer 28, 2006). The makers of the one in the shops give no formula. This one is the page's own, with the same two mirrors, found by a search on
// 28 Dec 2026 and tried at 1.8 million places, not proved. The plane that touches it square to n = (x, y, z) is h = sum of c z^i (x² - y²)^j from the middle; GOMBOC has a row of numbers c for each j.
const GOMBOC = [[1, 0, -0.0199, 0.1268, 0.0335, 0.0099, -0.0155, 0.0161, -0.0013], [-0.033, 0.0129, 0.203, -0.0195, -0.0622, 0.0021, 0.1103], [0.0033, 0.1062, -0.0015, 0.1163, -0.0079], [0.0764, -0.013, -0.0088], [-0.0075]];
/** The point of its skin whose way out is n: the slope of h, taken as a function that grows with the length of n. */
function gombocAt([x, y, z]) {
  const q = x * x - y * y;
  let h = 0, hz = 0, hq = 0;
  for (let j = 4; j >= 0; j--) {
    let a = 0, b = 0;
    for (let i = 8 - 2 * j; i >= 0; i--) { b = b * z + a; a = a * z + GOMBOC[j][i]; }
    hq = hq * q + h; h = h * q + a; hz = hz * q + b;
  }
  const s = h - 2 * q * hq - z * hz;
  return [s * x + 2 * x * hq, s * y - 2 * y * hq, s * z + hz];
}

// Five lines on it that say why it will not lie still: where it touches the table along one of them, the middle of its weight, (0, 0, 0.10185), stands equally high. Each is a single ring, one within the other from
// the lowest place to the highest: one more place to rest would have rings of its own. From 0.9458 to 1.0477 the lines are equal steps apart. (Without them it is a potato to the eye.)
function gombocLines() {
  const see = (n) => { const p = gombocAt(n), d = [p[0], p[1], p[2] - 0.10185], h = dot(d, n); return { p, h, g: sub(d, mul(n, h)) }; };
  return list(5, (i) => {
    const level = 0.9458 + (0.1019 * (i + 0.5)) / 5, line = [];
    // it begins on the one mirror, y = 0, where the height grows all the way up, and goes to the other, x = 0: the mirrors show the rest
    let lo = -PI / 2, hi = PI / 2;
    for (let j = 0; j < 40; j++) { const a = (lo + hi) / 2; if (see([cos(a), 0, sin(a)]).h < level) lo = a; else hi = a; }
    for (let n = [cos(lo), 0, sin(lo)]; line.length < 400;) {
      const { p, g } = see(n), w = norm(cross(g, n)), last = n[0] + 0.02 * w[0] <= 0;
      // (not so deep as elsewhere: along the ridge the mesh has its sharpest edges)
      line.push(letIn(p, n, 1.06, 0.5));
      if (n[0] < 1e-9) break;
      n = add(n, mul(w, last ? -n[0] / w[0] : 0.02));
      for (let j = 0; j < 5; j++) { n = norm(last ? [0, n[1], n[2]] : n); const q = see(n); n = norm(add(n, mul(q.g, (level - q.h) / dot(q.g, q.g)))); }
    }
    const as = (P, a, b) => P.map(([x, y, z]) => [a * x, b * y, z]), back = line.slice(1, -1).reverse();
    return sparse([...line, ...as(back, -1, 1), ...as(line, -1, -1), ...as(back, 1, -1)]);
  });
}

// The heart of Gabriel Taubin (Rasterizing algebraic curves and surfaces, IEEE Computer Graphics and Applications 14, 1994, Figure 8), 6 per cent flatter from front to back, as MathWorld has it after a posting by
// Callahan, 2003: (x² + 9 y² / 4 + z² - 1)³ = x² z³ + 9 y² z³ / 80. A straight line from the middle meets it once, at t where A t² - C t^(5/3) = 1. At the notch and at the tip the skin rises as the cube root of a
// square does, to a point as sharp as a needle's: so near the axis the places are told by the cube of how far they are from it.
function heartAt([x, y, z]) {
  const f = x * x + y * y, r = (f + 1e-4) / (f + 0.06), a = x * r, b = y * r, A = a * a + 2.25 * b * b + z * z, C = z * cbrt(a * a + (9 / 80) * b * b);
  let s = 1.4 / sqrt(cbrt(A));                                               // (the cube root of t, from outside)
  for (let i = 0; i < 30; i++) { const q = s * s * s * s, d = (q * s * (A * s - C) - 1) / (q * (6 * A * s - 5 * C)); s -= d; if (abs(d) < 1e-12) break; }
  return mul([a, b, z], s * s * s);
}
/** The way out of its skin at a point: the slope of the cube root of the equation, x² + 9 y² / 4 + z² - 1 = z (x² + 9 y² / 80)^(1/3); and straight up or down at the notch and at the tip, where that has none. */
function heartOut([x, y, z]) {
  const c = cbrt(x * x + (9 / 80) * y * y), s = z / (c * c);
  return c ? norm([(2 - (2 / 3) * s) * x, (4.5 - (3 / 40) * s) * y, 2 * z - c]) : [0, 0, sign(z)];
}

// ---------------------------------------------------------------------------------------------------------------
// Spindles.

// The surface of revolution with the metric (p + q cos t)² dt² + sin² t dφ², p = (m + n) / 2 and q = (m - n) / 2, t from 0 to PI. Near t = 0 it is a cone of the angle 2 PI / m, and near t = PI one of the angle
// 2 PI / n: a sphere with a cone point of the order m and one of the order n. And all its geodesics close (Christian Lange, On metrics on 2-orbifolds all of whose geodesics are closed, arXiv 1603.08455, section 2.2,
// after theorem 4.13 of Arthur Besse's Manifolds all of whose geodesics are closed, 1978).
//   n and n: it bends alike everywhere. It is a slice of a round sphere, its n-th part from one meridian to another, with the two edges sewn together: the orbifold nn itself, true to length (Ferdinand Minding, 1839).
//   3 and 1: the pear of Jules Tannery, 1892, the first surface that does not bend alike everywhere and on which all geodesics were found to close (Galliano Valent, arXiv 1404.1793, section 4). It is the drop, an
//   orbifold that no surface covers.
//   3 and 2: the same with two unlike points. No surface covers this one either.
function spindle(m, n) {
  const p = (m + n) / 2, q = (m - n) / 2, rise = (t) => sqrt(max(0, (p + q * cos(t)) ** 2 - cos(t) ** 2)), high = (t) => -integral(rise, 0, t);
  // (a hair from each tip there is a row already, so that the light of the cone goes up to it)
  const mesh = (k) => {
    const N = 72 * k, row = (t) => ({ c: [0, 0, high(t)], way: [0, 0, -1], r: sin(t), lean: -atan2(cos(t), rise(t)), n: 96 * k }), tip = (t, lean) => ({ ...row(t), r: 0, lean, n: 1 });
    return hose([tip(0, -PI / 2), row(1e-3), ...list(N - 1, (i) => row((PI * (i + 1)) / N)), row(PI - 1e-3), tip(PI, PI / 2)]);
  };
  // The geodesic that comes as near to the tips as t = t0: when its picture on the round sphere, a great circle, has gone on by s, it has gone round the axis p times as far as that, and a little to and fro. So it
  // closes when the great circle has been gone round once, or twice where p is not whole.
  const laps = 1 + ((m + n) % 2), far = -high(PI) / 2;
  const geodesic = (t0) => () => [sparse(list(360 * laps, (i) => {
    const s = i * DEG, w = atan2(sin(s), sin(t0) * cos(s)), a = p * (w + TAU * round((s - w) / TAU)) + q * atan(sin(s) / tan(t0)), t = acos(cos(t0) * cos(s)), speed = p + q * cos(t), out = rise(t) / speed;
    return letIn([sin(t) * cos(a), sin(t) * sin(a), high(t)], [out * cos(a), out * sin(a), cos(t) / speed], far);
  }))];
  return { mesh, geodesic };
}
const PEAR = spindle(3, 1), LEMON = spindle(3, 2), MINDING_2 = spindle(2, 2), MINDING_3 = spindle(3, 3);

export const BALLS = {
  morin: { id: 'morin', closed: true, both: true, sides: 2, mesh: morin, front: 1, eye: { az: 67, el: 45 }, seams: morinSeams },
  horned_sphere: { id: 'horned_sphere', closed: true, sides: 2, mesh: horned, front: 1, eye: { az: 15, el: 12 }, seams: NO_SEAMS },
  fox_artin: { id: 'fox_artin', closed: true, sides: 2, mesh: foxArtin, front: 1, eye: { az: 0, el: 0 }, seams: NO_SEAMS },
  gomboc: { id: 'gomboc', closed: true, sides: 2, mesh: (k) => blown(gombocAt, (p, n) => n, 36 * k), front: 1, eye: { az: 78, el: 18 }, seams: NO_SEAMS, lines: gombocLines },
  oloid: { id: 'oloid', closed: true, sides: 2, mesh: oloid, front: 1, eye: { az: 68, el: 24 }, seams: NO_SEAMS },
  sphericon: { id: 'sphericon', closed: true, sides: 2, mesh: sphericon, front: 1, eye: { az: 25, el: 20 }, seams: NO_SEAMS },
  meissner: { id: 'meissner', closed: true, weld: true, sides: 2, charts: meissner, front: 1, eye: { az: 110, el: 34 }, seams: NO_SEAMS },
  monge_ellipsoid: { id: 'monge_ellipsoid', closed: true, sides: 2, mesh: (k) => blown(ellipsoid, outOf, 28 * k), front: 1, eye: { az: 32, el: 54 }, seams: NO_SEAMS, lines: curvatureLines },
  heart: { id: 'heart', closed: true, sides: 2, mesh: (k) => blown(heartAt, heartOut, 36 * k), front: 1, eye: { az: 14, el: 5 }, seams: NO_SEAMS },
  tannery_pear: { id: 'tannery_pear', closed: true, sides: 2, mesh: PEAR.mesh, front: 1, eye: { az: -78, el: 12 }, seams: NO_SEAMS, lines: PEAR.geodesic(28 * DEG) },
  tannery_lemon: { id: 'tannery_lemon', closed: true, sides: 2, mesh: LEMON.mesh, front: 1, eye: { az: 14, el: 12 }, seams: NO_SEAMS, lines: LEMON.geodesic(30 * DEG) },
  spindle_2: { id: 'spindle_2', closed: true, sides: 2, mesh: MINDING_2.mesh, front: 1, eye: { az: -78, el: 12 }, seams: NO_SEAMS, lines: MINDING_2.geodesic(32 * DEG) },
  spindle_3: { id: 'spindle_3', closed: true, sides: 2, mesh: MINDING_3.mesh, front: 1, eye: { az: -78, el: 12 }, seams: NO_SEAMS, lines: MINDING_3.geodesic(32 * DEG) },
};
