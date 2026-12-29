// surface-shapes-tunnels.js: minimal surfaces with tunnels, whose ends run on for ever (pure: no page, no GL).
//
// Costa's surface and its two sisters, Chen and Gackstatter's two, the genus-one helicoid, a torus of Weber's, and Riemann's staircase, which has no tunnel itself and rolls
// up into a torus. Each is given by its Weierstrass data, a function g and a form eta: over the plane of z = x + iy, as they were published, or over a torus, rewritten
// here. The sheet is
//   X = Re of the integral of ((1 - g^2) eta, i (1 + g^2) eta, 2 g eta),
// and its light leads to the point of the ball opposite to g. Only the smallest piece that its symmetries leave is integrated, in one to four bricks: along the first row
// of a brick and then out along every column, so that each point costs one short step more. The mirrors of the sheet, and the straight lines in it, lay the rest. How far
// out an end is cut off is ours to choose.

const { PI, abs, atan2, ceil, cos, exp, hypot, log, max, min, sin, sinh, sqrt, tanh } = Math;

// ---------------------------------------------------------------------------------------------------------------
// From the data to a brick. A sheet S is { forms, step, turn, k }. forms(x, y, f) puts eta, g^2 eta and 2 g eta at x + iy into f, each as (real, imaginary). step is how
// long an edge of its mesh may be, and turn how far the light may turn along it: so the points lie close where the sheet is bent, as round a tunnel, and wide where it
// is flat. k is 1, or 1/2 for a mesh half as fine.

/** The light where the forms are f, into N from o on. What comes back: how far the sheet goes there for a step of 1 in the plane. */
function lit(f, N, o) {
  const a = hypot(f[0], f[1]), b = hypot(f[2], f[3]), s = 1 / (a + b);
  N[o] = (-s * (f[4] * f[0] + f[5] * f[1])) / a; N[o + 1] = (-s * (f[5] * f[0] - f[4] * f[1])) / a; N[o + 2] = s * (a - b);
  return a + b;
}

/** In how many places along a way the sheet is looked at. */
const LOOKS = 40;
/** A way (t, z) over the plane, t from 0 to 1, paced: how many edges of the mesh it takes, and at which t a share of them has gone. */
function paced(way, { forms, step, turn, k }) {
  const gone = new Float64Array(LOOKS + 1), N = new Float64Array(3 * LOOKS), f = new Float64Array(6), p = [0, 0], q = [0, 0], z = [0, 0];
  for (let i = 0; i < LOOKS; i++) {
    way(i / LOOKS, p); way((i + 1) / LOOKS, q); way((i + 0.5) / LOOKS, z); forms(z[0], z[1], f);
    gone[i + 1] = (lit(f, N, 3 * i) * hypot(q[0] - p[0], q[1] - p[1])) / step;
  }
  for (let i = 0; i < LOOKS; i++) {
    const a = 3 * max(0, i - 1), b = 3 * min(LOOKS - 1, i + 1);
    gone[i + 1] = gone[i] + hypot(gone[i + 1], (3 * hypot(N[b] - N[a], N[b + 1] - N[a + 1], N[b + 2] - N[a + 2])) / ((b - a) * turn));
  }
  const at = (share) => { const want = share * gone[LOOKS]; let i = 0; while (i < LOOKS - 1 && gone[i + 1] < want) i++; return (i + (want - gone[i]) / (gone[i + 1] - gone[i])) / LOOKS; };
  return { at, steps: ceil(k * gone[LOOKS]) };
}
/** The points of a broken line through the corners, each side of it paced. (Two bricks that have a side in common have its points in common.) */
function edge(corners, S) {
  const out = [corners[0]];
  for (let i = 1; i < corners.length; i++) {
    const [a, b] = corners[i - 1], [c, d] = corners[i], { at, steps } = paced((t, z) => { z[0] = a + (c - a) * t; z[1] = b + (d - b) * t; }, S);
    for (let j = 1; j <= steps; j++) { const t = at(j / steps); out.push([a + (c - a) * t, b + (d - b) * t]); }
  }
  return out;
}

/** Gauss's five points between 0 and 1, and their weights. */
const GAUSS = [0.046910077030668, 0.230765344947158, 0.5, 0.769234655052842, 0.953089922969332], WEIGHT = [0.118463442528095, 0.239314335249683, 0.284444444444444, 0.239314335249683, 0.118463442528095];
/**
 * A brick: n columns of points, the i-th along the way (i, t, z); `from` is where in space the first of them begins. rays: the columns are the rays
 * z = c + e t^rays from a branch point c, and the sheet is smooth in t there, as it is not in z. hem: the points of the last row, where it is to be finer than the
 * columns are: an end is seen by its rim, and a rim shows every corner.
 * What comes back: { X, N, tri, rim, first, last }: its points, their light and its triangles, which points lie on its rim, and where in space the first and the last
 * column end.
 */
function brick(n, way, S, from, { rays = 0, hem = [] } = {}) {
  const pace = Array.from({ length: n }, (_, i) => paced((t, z) => way(i, t, z), S)), rows = pace.reduce((m, p) => max(m, p.steps), 1), m = hem.length, h = n * (rows + 1);
  const X = new Float64Array(3 * (h + m)), N = new Float64Array(X.length), f = new Float64Array(6), a = [0, 0], b = [0, 0], c = [0, 0], z = [0, 0], tri = [], rim = [];
  // from the point o of the list to the point p: straight from a to b over the plane, or along the ray i from t0 to t1
  const go = (o, p, i, t0, t1) => {
    let x = X[3 * o], y = X[3 * o + 1], w = X[3 * o + 2];
    for (let q = 0; q < 5; q++) {
      let u = b[0] - a[0], v = b[1] - a[1];
      if (t1) { const t = t0 + (t1 - t0) * GAUSS[q], s = (rays * (t1 - t0)) / t; way(i, t, z); u = s * (z[0] - c[0]); v = s * (z[1] - c[1]); } else { z[0] = a[0] + u * GAUSS[q]; z[1] = a[1] + v * GAUSS[q]; }
      S.forms(z[0], z[1], f); u *= WEIGHT[q]; v *= WEIGHT[q];
      x += (f[0] - f[2]) * u - (f[1] - f[3]) * v; y -= (f[0] + f[2]) * v + (f[1] + f[3]) * u; w += f[4] * u - f[5] * v;
    }
    X[3 * p] = x; X[3 * p + 1] = y; X[3 * p + 2] = w;
  };
  const light = (o, [x, y]) => { S.forms(x, y, f); lit(f, N, 3 * o); };
  X.set(from);
  for (let i = 0; i < n; i++) {
    way(i, 0, b);
    if (rays) { c[0] = b[0]; c[1] = b[1]; X.set(from, 3 * i); } else if (i) { way(i - 1, 0, a); go(i - 1, i); }
    for (let j = 0, was = 0; j <= rows && !(m && i && j === rows); j++) {
      const t = pace[i].at(j / rows), o = j * n + i;
      a[0] = b[0]; a[1] = b[1]; way(i, t, b);
      if (j) go(o - n, o, i, was, rays && t);
      way(i, max(t, 1e-9), z); light(o, z);                                      // (at a branch point itself the forms are 0 and infinite)
      was = t;
      if (!i || !j || i === n - 1 || j === rows) rim.push(o);
      if (i && j) tri.push(o - n - 1, o - n, o - 1, o - n, o, o - 1);
    }
  }
  // the hem goes on from the end of the first column; then the last row of triangles, from the columns to it
  for (let j = 0; j < m; j++) {
    if (j) { [a[0], a[1]] = hem[j - 1]; [b[0], b[1]] = hem[j]; go(h + j - 1, h + j); } else X.copyWithin(3 * h, 3 * (h - n), 3 * (h - n) + 3);
    light(h + j, hem[j]); rim.push(h + j);
  }
  for (let i = 0, j = 0; m && (i < n - 1 || j < m - 1);) {
    const v = h - 2 * n + i, w = h + j;
    if (j === m - 1 || (i < n - 1 && (i + 1) * (m - 1) <= (j + 1) * (n - 1))) { tri.push(v, v + 1, w); i++; } else { tri.push(v, w + 1, w); j++; }
  }
  const at = (o) => X.slice(3 * o, 3 * o + 3);
  return { X, N, tri, rim, first: at(h - n), last: at(h + m - 1) };
}
/** The brick round a branch point c of the real line where m sheets of the data meet, out to a broken line. */
const fan = (c, m, corners, S, from) => { const E = edge(corners, S); return brick(E.length, (i, t, z) => { const s = t ** m; z[0] = c + (E[i][0] - c) * s; z[1] = E[i][1] * s; }, S, from, { rays: m }); };
/** How many times as fine as the sheet its hems are. */
const HEM = 2.5;
/** The brick of an end, from a broken line to the circle of radius r about c, where it is cut off. */
function toEnd(c, r, corners, S, from) {
  const E = edge(corners, S), n = E.length - 1, arg = ([x, y]) => atan2(y, x - c), a0 = arg(E[0]), a1 = arg(E[n]) - a0, out = (a) => [c + r * cos(a), r * sin(a)];
  // (evenly round the circle, for the columns as for the hem)
  const round = paced((t, z) => { [z[0], z[1]] = out(a0 + a1 * t); }, S), m = ceil(HEM * round.steps), to = E.map((_, i) => a0 + a1 * round.at(i / n)), hem = Array.from({ length: m + 1 }, (_, j) => out(a0 + a1 * round.at(j / m)));
  return brick(n + 1, (i, t, z) => { const q = hypot(E[i][0] - c, E[i][1]), s = q * (r / q) ** t, a = arg(E[i]) * (1 - t) + to[i] * t; z[0] = c + s * cos(a); z[1] = s * sin(a); }, S, from, { hem });
}

// ---------------------------------------------------------------------------------------------------------------
// From a brick to the whole.

/** The upright mirror over the line at the angle a of the level plane, and the half-turn about that line. side: -1 where the two sides of the sheet change places, as about a line in it. */
const mirror = (a) => ({ m: [cos(2 * a), sin(2 * a), sin(2 * a), -cos(2 * a), 1], side: 1 }), halfTurn = (a, side = -1) => ({ m: [cos(2 * a), sin(2 * a), sin(2 * a), -cos(2 * a), -1], side });
/** All that these make together. m: what is done to x and y, by rows, and to z. */
function group(...by) {
  const out = [{ m: [1, 0, 0, 1, 1], side: 1 }];
  for (const { m: [a, b, c, d, e], side } of out) for (const { m: [p, q, r, s, t], side: turned } of by) {
    const m = [p * a + q * c, p * b + q * d, r * a + s * c, r * b + s * d, t * e];
    if (!out.some((o) => o.m.every((x, i) => abs(x - m[i]) < 1e-9))) out.push({ m, side: side * turned });
  }
  return out;
}
/** The bricks and all their copies, sewn together: { pos, nrm, tri }. off: how far a copy stands from the middle. */
function sewn(bricks, copies) {
  const pos = [], nrm = [], tri = [], rim = [], P = [], L = [], T = [], to = [];
  for (const { m: [a, b, c, d, e], side, off = [0, 0, 0] } of copies) for (const { X, N, ...B } of bricks) {
    const o = pos.length / 3;
    for (let i = 0; i < X.length; i += 3) {
      pos.push(a * X[i] + b * X[i + 1] + off[0], c * X[i] + d * X[i + 1] + off[1], e * X[i + 2] + off[2]);
      nrm.push(side * (a * N[i] + b * N[i + 1]), side * (c * N[i] + d * N[i + 1]), side * e * N[i + 2]);
    }
    for (const v of B.tri) tri.push(o + v);
    for (const v of B.rim) rim.push(o + v);
  }
  // points of the bricks' rims that lie in one place are one point: they stand side by side in the order along a slanting line
  const one = Int32Array.from({ length: pos.length / 3 }, (_, v) => v), far = Float64Array.from(one, (v) => pos[3 * v] + 0.7549 * pos[3 * v + 1] + 0.5698 * pos[3 * v + 2]);
  rim.sort((v, w) => far[v] - far[w]);
  rim.forEach((v, i) => { for (let j = i + 1; far[rim[j]] - far[v] < 1e-4; j++) { const w = rim[j]; if (hypot(pos[3 * v] - pos[3 * w], pos[3 * v + 1] - pos[3 * w + 1], pos[3 * v + 2] - pos[3 * w + 2]) < 1e-4) one[w] = one[v]; } });
  const use = (v) => { if (to[v] === undefined) { to[v] = P.length / 3; for (let i = 3 * v; i < 3 * v + 3; i++) { P.push(pos[i]); L.push(nrm[i]); } } return to[v]; };
  for (let t = 0; t < tri.length; t += 3) {
    const u = one[tri[t]], v = one[tri[t + 1]], w = one[tri[t + 2]], A = 3 * u, B = 3 * v, C = 3 * w;
    if (u === v || v === w || w === u) continue;
    // (counter-clockwise for who stands where the light leads)
    const x = pos[B] - pos[A], y = pos[B + 1] - pos[A + 1], z = pos[B + 2] - pos[A + 2], p = pos[C] - pos[A], q = pos[C + 1] - pos[A + 1], r = pos[C + 2] - pos[A + 2];
    const out = (y * r - z * q) * (nrm[A] + nrm[B] + nrm[C]) + (z * p - x * r) * (nrm[A + 1] + nrm[B + 1] + nrm[C + 1]) + (x * q - y * p) * (nrm[A + 2] + nrm[B + 2] + nrm[C + 2]);
    T.push(use(u), use(out > 0 ? v : w), use(out > 0 ? w : v));
  }
  return { pos: P, nrm: L, tri: T };
}
/** The record of a drawing. make(k): its bricks and their copies. */
const shape = (id, make, eye, more = {}) => ({ id, closed: false, ends: true, sides: 2, mesh: (k) => sewn(...make(k)), front: 1, eye, ...more });

/** Into f from i on: (a + ib)(c + id). */
const put = (f, i, a, b, c, d) => { f[i] = a * c - b * d; f[i + 1] = a * d + b * c; };
/** The product of the (z - p)^e of a list [[p, e] ..] at z = x + iy, into o, over the upper half-plane: each is positive for large z. (On the real line y may be a last digit below 0.) */
const product = (list) => (x, y, o) => {
  let r = 0, a = 0;
  for (let i = 0; i < list.length; i++) { const d = x - list[i][0], e = list[i][1]; r += 0.5 * e * log(d * d + y * y + 1e-99); a += e * atan2(abs(y), d); }
  r = exp(r); o[0] = r * cos(a); o[1] = r * sin(a);
};

// ---------------------------------------------------------------------------------------------------------------
// Costa's surface (Celso Costa, 1982) and its sisters with two, three and any number of handles (David Hoffman and William Meeks, 1985 and 1990): a flat sheet between
// the two mouths of a catenoid. For m - 1 handles (m tunnels stand round the axis above the sheet, and m below), as Shoichi Fujimori's gallery has them (Hiroshima):
//   w^m = z^(m-1) (z^2 - 1),  g = c/w,  eta = w dz/(z^2 - 1),
// with the mouths at z = 1 and -1 and the sheet at infinity. The periods close for c^2 = B(1 - 1/2m, 1/m)/|B(1/2m, -1/m)|. m straight lines cross in the middle.
// mouth: they are cut off on a level, c times as high. flat: the sheet is cut off at |z| = flat^m.
const COSTA_C = { 2: 0.955977595, 3: 0.9880704353, 4: 0.995117456 };
const costaLike = (m, { mouth, flat, ...fine }) => (k) => {
  const c = COSTA_C[m], w = product([[0, 1 - 1 / m], [1, 1 / m], [-1, 1 / m]]), o = [0, 0];
  const forms = (x, y, f) => {
    w(x, y, o);
    const a = x * x - y * y - 1, b = 2 * x * y, d = a * a + b * b, r = (c * c) / (o[0] * o[0] + o[1] * o[1]);
    put(f, 0, o[0], o[1], a / d, -b / d); put(f, 2, r * o[0], -r * o[1], a / d, -b / d); f[4] = (2 * c * a) / d; f[5] = (-2 * c * b) / d;
  };
  // three bricks over a quarter of the plane, which meet at B. (The circle about 1/tanh h of radius 1/sinh h is where |(z - 1)/(z + 1)| = e^-h: a level)
  const S = { forms, k, ...fine }, A = [0.6, 0], B = [0.86, 0.55], C = [0, 0.8], D = [1.65, 0], middle = fan(0, m, [A, B, C], S, [0, 0, 0]);
  return [[middle, toEnd(1 / tanh(mouth), 1 / sinh(mouth), [A, B, D], S, middle.first), toEnd(0, flat ** m, [C, B, D], S, middle.last)], group(mirror(0), halfTurn(PI / (2 * m)))];
};

// Chen and Gackstatter's surfaces (Chi Cheng Chen and Fritz Gackstatter, 1982): Enneper's saddle with a tunnel through it, or two, one over the other. Fujimori again:
//   w^2 = z/(z^2 - 1), or z (z^2 - a^2)/(z^2 - 1),  g = c w,  eta = dz/w,
// with the one end at infinity. The height is 2 c Re z, and the points over 0, 1, -1, a and -a lie on the axis, above and below the tunnels.
// A: [1] or [1, a]. mids: where the bricks part on the real line, between those points and beyond the last; up: how high they stand there. end: it is cut off at
// |z| = end.
const chenGackstatter = (A, c, { mids, up, end, ...fine }) => (k) => {
  const at = [0, ...A], w = product([[0, 0.5], ...A.flatMap((p, i) => [[p, i - 0.5], [-p, i - 0.5]])]), o = [0, 0];
  const forms = (x, y, f) => { w(x, y, o); const r = 1 / (o[0] * o[0] + o[1] * o[1]); f[0] = r * o[0]; f[1] = -r * o[1]; f[2] = c * c * o[0]; f[3] = c * c * o[1]; f[4] = 2 * c; f[5] = 0; };
  const S = { forms, k, ...fine }, low = mids.map((x) => [x, 0]), top = mids.map((x) => [x, up]), side = [0, up];
  const fans = at.map((p, i) => fan(p, 2, i ? [low[i], top[i], top[i - 1], low[i - 1]] : [low[0], top[0], side], S, [0, 0, 2 * c * p]));
  return [[...fans, toEnd(0, end, [low.at(-1), ...top.reverse(), side], S, fans.at(-1).first)], group(mirror(0), mirror(PI / 2), halfTurn(PI / 4))];
};

// ---------------------------------------------------------------------------------------------------------------
// Elliptic functions, all by one series: theta_1 less its factor, the sum of (-1)^n q^(n (n + 1)/2) sin (2n + 1)(x + iy), and its first and second slope, into t.
// q is the square of the nome: e^(-2 pi) for the square torus, and below 0 for a torus with the symmetry of a rhombus.
function theta(q, x, y, t) {
  t.fill(0);
  for (let n = 0, w = 1, p = 1; n < 6; n++, p *= q, w *= -p) {
    const m = 2 * n + 1, s = w * sin(m * x), c = w * cos(m * x), e = exp(m * y), ch = (e + 1 / e) / 2, sh = (e - 1 / e) / 2;
    t[0] += s * ch; t[1] += c * sh; t[2] += m * c * ch; t[3] -= m * s * sh; t[4] -= m * m * s * ch; t[5] -= m * m * c * sh;
  }
}
const _t = new Float64Array(6), _u = new Float64Array(6), _v = new Float64Array(6), SQUARE = exp(-2 * PI);
/** The slope of log theta, from theta's series t: its real and its imaginary part. */
const re = (t) => (t[2] * t[0] + t[3] * t[1]) / (t[0] * t[0] + t[1] * t[1]), im = (t) => (t[3] * t[0] - t[2] * t[1]) / (t[0] * t[0] + t[1] * t[1]);
/** Weierstrass's P at x + iy on the square torus C/(Z + iZ), into o: -(log theta)'' - pi. */
function weierstrassP(x, y, o) {
  theta(SQUARE, PI * x, PI * y, _t);
  const a = re(_t), b = im(_t), d = _t[0] * _t[0] + _t[1] * _t[1];
  o[0] = PI * PI * (a * a - b * b - (_t[4] * _t[0] + _t[5] * _t[1]) / d) - PI; o[1] = PI * PI * (2 * a * b - (_t[5] * _t[0] - _t[4] * _t[1]) / d);
}
/** Its value at 1/2, Gamma(1/4)^4/(8 pi). At i/2 it is as much below 0, and at (1 + i)/2 it is 0. */
const E1 = (() => { const o = [0, 0]; weierstrassP(0.5, 0, o); return o[0]; })();

// A torus with one mouth like a catenoid's and one end like Enneper's, from Matthias Weber's Minimal Surface Repository. (Two such mouths it cannot have: Richard Schoen,
// 1983.) His data:
//   g = rho (z - 1) sqrt((z - a)/(z (z - b))),  dh = (z - 1)/z dz,
// and "there is a curiosity": a = -1, b = -1/2 looked exact in his computer. It is: the torus is the square one there, z = (p - 1)/2 with p = P/P(1/2), and both
// periods ask for rho^2 = 3 pi/(7 P(1/2)). (Worked out for this page.) mouth, end: the radius on the torus at which each is cut off, about 1/2 and about 0.
const catenoidEnneper = ({ mouth, end, ...fine }) => (k) => {
  const r = sqrt(E1), rho = sqrt((3 * PI) / 7) / r, a = r / (Math.SQRT2 * rho), b = (r * rho) / (2 * Math.SQRT2), root = product([[0, 0.5], [-1, 0.5], [1, -0.5]]), p = [0, 0], o = [0, 0], q = [0, 0];
  const forms = (x, y, f) => {
    weierstrassP(x, y, p); p[0] /= E1; p[1] /= E1;
    root(p[0], p[1], o); put(q, 0, p[0] - 3, p[1], o[0], -o[1]);               // q = (p - 3) sqrt(p (p + 1)/(p - 1)). (Over the brick p lies in the lower half-plane)
    const d = b / (p[0] * p[0] + p[1] * p[1]);
    f[0] = a * p[0]; f[1] = a * p[1]; put(f, 2, q[0] * q[0] - q[1] * q[1], 2 * q[0] * q[1], d * p[0], -d * p[1]); f[4] = -r * q[0]; f[5] = -r * q[1];
  };
  const S = { forms, k, ...fine }, B = [0.25, 0.5], C = [0.25, 0];
  return [[toEnd(0, end, [[0, 0.5], B, C], S, [0, 0, -1]), toEnd(0.5, mouth, [[0.5, 0.5], B, C], S, [0, 0, log(2) - 0.5])], group(mirror(0), mirror(PI / 2))];
};

// Riemann's staircase (Bernhard Riemann, written in 1866 and printed in 1867): with the catenoid, all the minimal surfaces whose level curves are circles. Flat sheets,
// each joined to the next by one slanting neck; at the height of a sheet the circle is a straight line. This is the square one of the family:
//   g = P/P(1/2),  eta = 2 sqrt(P(1/2)) dt/g.
// A step up is t -> t + (1 + i)/2 and turns the sheet's other side up, so that two of them are the translation that rolls the staircase up into a torus with two ends.
// hole: the radius on the torus at which a sheet is cut off. (None of the circles is drawn: round a neck, a line looks like one more cut.)
const STEP_UP = [(2 * PI) / sqrt(E1), 0, 2 * sqrt(E1)];
const riemannStairs = ({ floors, hole, ...fine }) => (k) => {
  const c = 2 * sqrt(E1), p = [0, 0];
  const forms = (x, y, f) => { weierstrassP(x, y, p); const a = p[0] / E1, b = p[1] / E1, d = c / (a * a + b * b); f[0] = d * a; f[1] = -d * b; f[2] = c * a; f[3] = c * b; f[4] = 2 * c; f[5] = 0; };
  const quarter = toEnd(0, hole, [[0, 0.5], [0.25, 0.5], [0.25, 0]], { forms, k, ...fine }, [0, 0, 0]);
  return [[quarter], floors.flatMap((n) => group(mirror(0), halfTurn(PI / 2)).map(({ m, side }) => ({ m, side: n & 1 ? -side : side, off: STEP_UP.map((x) => n * x) })))];
};

// The genus-one helicoid (David Hoffman, Fusheng Wei and Hermann Karcher, 1993): a helicoid with one tunnel beside its axis, the first complete embedded minimal surface
// of finite topology and infinite total curvature to be found since the helicoid itself, in the eighteenth century. (That one need not cross itself was proved by Matthias
// Weber, David Hoffman and Michael Wolf, 2004.) Alexander Bobenko's formulas (Math. Z. 229, 1998), written here in theta functions, on the torus of a rhombus with the end
// at t = 0:
//   g = E theta_2(v - b)/theta_2(v + b),  eta = -i (K theta_2(v + b)/theta_1(v))^2 dt/E,  E = exp(s theta_1'(v)/theta_1(v)),  v = s t,
// where s = pi/(2a), b = s/2 and K = s theta_1'(0)/theta_2(b), with a and h the halves of the rhombus's diagonals: for these the two periods close. (He gives five digits,
// 2 x 0.61529 and 2 x 0.53298.) It is left-handed, as his picture is. With i for -i it would be its mirror image, which no turn brings back.
// wide, high: in the plane of 1/t = x + iy, where the end is the helicoid of sinh x and y, it is cut off along a rectangle. Beside the tunnel the rectangle bows out, and
// the rim stands as far from the axis there as it does above and below.
const RHOMBUS = [1.230575670166, 1.065958723116], bow = (y) => 1 + 0.1 * exp(-((y / 1.5) ** 2));
const genusOneHelicoid = ({ wide, high, ...fine }) => (k) => {
  const [a, h] = RHOMBUS, q = -exp((-PI * h) / a), s = PI / (2 * a), b = s / 2, u = [0, 0], v = [0, 0], w = [0, 0];
  theta(q, 0, 0, _t); theta(q, PI / 2 + b, 0, _u);
  const K = (s * _t[2]) / _u[0];
  const forms = (x, y, f) => {
    const d = x * x + y * y, tx = x / d, ty = -y / d;
    theta(q, s * tx, s * ty, _t); theta(q, s * tx + PI / 2 - b, s * ty, _u); theta(q, s * tx + PI / 2 + b, s * ty, _v);
    const c = K / (_t[0] * _t[0] + _t[1] * _t[1]), r = exp(s * re(_t)), o = s * im(_t), C = cos(o), D = sin(o);
    put(w, 0, tx, ty, c * _t[0], -c * _t[1]); put(u, 0, _u[0], _u[1], w[0], w[1]); put(v, 0, _v[0], _v[1], w[0], w[1]);    // (dt = -t^2 d(1/t): a factor t to each)
    put(f, 0, v[0] * v[0] - v[1] * v[1], 2 * v[0] * v[1], D / r, C / r); put(f, 2, u[0] * u[0] - u[1] * u[1], 2 * u[0] * u[1], -r * D, r * C); put(f, 4, u[0], u[1], -2 * v[1], 2 * v[0]);
  };
  // one brick with the tunnel, from a side of the rhombus out to a rectangle, and one from there on up
  const S = { forms, k, ...fine }, on = 1.6, box = edge([[wide, 0], [wide, on], [0, on]], S).map(([x, y]) => [x * bow(y), y]), n = box.length - 1, foot = edge([[0, on], [wide, on]], S), l = foot.length - 1;
  const tunnel = brick(n + 1, (i, t, z) => { const x = a * (1 - i / n), y = (h * i) / n, d = x * x + y * y; z[0] = (x / d) * (1 - t) + box[i][0] * t; z[1] = (y / d) * (1 - t) + box[i][1] * t; }, S, [0, 0, 0]);
  // (the last few columns round the rectangle's corner off: the cord along the rim would pinch at a sharp one)
  const r = 0.13, few = ceil(6 * k), top = foot.map((_, i) => { const a = ((i - l + few) / few) * (PI / 2); return a < 0 ? [((wide - r) * i) / (l - few), high] : [wide - r + r * sin(a), high - r + r * cos(a)]; });
  return [[tunnel, brick(l + 1, (i, t, z) => { z[1] = on * (1 - t) + top[i][1] * t; z[0] = (foot[i][0] * (1 - t) + top[i][0] * t) * bow(z[1]); }, S, tunnel.last)], group(halfTurn(0, 1), halfTurn(PI / 2))];
};

// ---------------------------------------------------------------------------------------------------------------

export const TUNNELS = {
  costa: shape('costa', costaLike(2, { mouth: 3.3, flat: 2.4, step: 0.34, turn: 0.105 }), { az: 106, el: 30 }),
  hoffman_meeks: shape('hoffman_meeks', costaLike(3, { mouth: 3.3, flat: 2, step: 0.5, turn: 0.11 }), { az: 66, el: 33 }),
  hoffman_meeks_3: shape('hoffman_meeks_3', costaLike(4, { mouth: 3.6, flat: 1.8, step: 0.68, turn: 0.116 }), { az: 52, el: 34 }),
  chen_gackstatter: shape('chen_gackstatter', chenGackstatter([1], 1.2078740594, { mids: [0.5, 1.6], up: 0.8, end: 2.15, step: 0.4, turn: 0.09 }), { az: 22, el: 20 }, { front: -1 }),
  chen_gack_2: shape('chen_gack_2', chenGackstatter([1, 1.712682422], 0.7579975372, { mids: [0.52, 1.35, 2.3], up: 1.1, end: 3.3, step: 0.45, turn: 0.1 }), { az: 22, el: 20 }),
  genus_one_helicoid: shape('genus_one_helicoid', genusOneHelicoid({ wide: 2.05, high: 1.5 * PI, step: 0.45, turn: 0.11 }), { az: 184, el: 28 }, { front: -1 }),
  catenoid_enneper: shape('catenoid_enneper', catenoidEnneper({ mouth: 0.075, end: 0.19, step: 0.3, turn: 0.1 }), { az: 30, el: 20 }),
  riemann_stairs: shape('riemann_stairs', riemannStairs({ floors: [-2, -1, 0, 1], hole: 0.09, step: 1.18, turn: 0.14 }), { az: 25, el: 12 }, { front: -1 }),
};
