// surface-shapes-tunnels.js: minimal surfaces with tunnels, and ends that run on for ever (pure: no page, no GL).
//
// Costa's surface and its two sisters, Chen and Gackstatter's two, the genus-one helicoid, a torus of Weber's, and the oldest of this kind, Riemann's staircase.
// Each is given by its Weierstrass data, as it was published: a function g and a form eta on a surface over the plane of z = x + iy, and then the sheet is
//   X = Re of the integral of ((1 - g^2) eta, i (1 + g^2) eta, 2 g eta),
// and g is the way its light leads, seen on the ball. Only one brick of a sheet is integrated here; its mirrors and the straight lines in it lay the others.
// The way of a brick goes along its first row and out along each column, so that every point costs one short step. Where the ends are cut off is ours.

const { PI, abs, atan2, ceil, cos, exp, hypot, log, max, min, sin, sqrt } = Math;

// ---------------------------------------------------------------------------------------------------------------
// From the data to a brick. forms(x, y, f) puts eta, g^2 eta and 2 g eta at x + iy into f, each as (real, imaginary).

/** The light where the forms are f, into N from o on. What it returns: how far the sheet goes there for a step of 1 in the plane. */
function lit(f, N, o) {
  const a = hypot(f[0], f[1]), b = hypot(f[2], f[3]), s = 1 / (a + b);
  N[o] = (-s * (f[4] * f[0] + f[5] * f[1])) / a; N[o + 1] = (-s * (f[5] * f[0] - f[4] * f[1])) / a; N[o + 2] = s * (a - b);
  return a + b;
}
/** Into f from i on: (a + ib)(c + id). */
const put = (f, i, a, b, c, d) => { f[i] = a * c - b * d; f[i + 1] = a * d + b * c; };

/**
 * A way (t, z) over the plane, t from 0 to 1, paced: how many steps long it is, and at which t a share of them has gone. A step is `step` along the sheet or
 * TURN of its light, whichever is the shorter, so that the points lie close where the sheet is bent, as round a tunnel, and wide where it is flat.
 */
const SEEN = 40, TURN = 0.2;
function paced(way, { forms, step, k }) {
  const gone = new Float64Array(SEEN + 1), N = new Float64Array(3 * SEEN), f = new Float64Array(6), p = [0, 0], q = [0, 0], z = [0, 0];
  for (let i = 0; i < SEEN; i++) {
    way(i / SEEN, p); way((i + 1) / SEEN, q); way((i + 0.5) / SEEN, z); forms(z[0], z[1], f);
    gone[i + 1] = (lit(f, N, 3 * i) * hypot(q[0] - p[0], q[1] - p[1])) / step;
  }
  for (let i = 0; i < SEEN; i++) { const a = 3 * max(0, i - 1), b = 3 * min(SEEN - 1, i + 1); gone[i + 1] = gone[i] + hypot(gone[i + 1], (3 * hypot(N[b] - N[a], N[b + 1] - N[a + 1], N[b + 2] - N[a + 2])) / (TURN * (b - a))); }
  const at = (share) => { const want = share * gone[SEEN]; let i = 0; while (i < SEEN - 1 && gone[i + 1] < want) i++; return (i + (want - gone[i]) / (gone[i + 1] - gone[i])) / SEEN; };
  return { at, steps: ceil(k * gone[SEEN]) };
}
/** The points of a broken line through the corners, every side paced. Two bricks that share a side share its points. */
function edge(corners, S) {
  const out = [corners[0]];
  for (let i = 1; i < corners.length; i++) {
    const [a, b] = corners[i - 1], [c, d] = corners[i], { at, steps } = paced((t, z) => { z[0] = a + (c - a) * t; z[1] = b + (d - b) * t; }, S);
    for (let j = 1; j <= steps; j++) { const t = at(j / steps); out.push([a + (c - a) * t, b + (d - b) * t]); }
  }
  return out;
}

/** Gauss's five points between 0 and 1, and their weights. */
const NODE = [0.046910077030668, 0.230765344947158, 0.5, 0.769234655052842, 0.953089922969332], SHARE = [0.118463442528095, 0.239314335249683, 0.284444444444444];
/**
 * A brick: n columns of points, the i-th along the way (i, t, z). from: where in space the first one begins. rays: the columns are rays z = c + e t^rays from a
 * branch point c, and in t the sheet is smooth there, as it is not in z.
 * { n, X, N, first, last }: its points and their light, row by row, and where the first and the last column end.
 */
function brick(n, way, S, from, rays = 0) {
  const { forms } = S, pace = Array.from({ length: n }, (_, i) => paced((t, z) => way(i, t, z), S)), rows = pace.reduce((m, p) => max(m, p.steps), 1);
  const X = new Float64Array(3 * n * (rows + 1)), N = new Float64Array(X.length), f = new Float64Array(6), a = [0, 0], b = [0, 0], c = [0, 0], z = [0, 0];
  // from the point o of the list, at a, to the point p, at b; on a ray: from t0 to t1 of the way i
  const go = (o, p, i, t0, t1) => {
    let x = X[o], y = X[o + 1], h = X[o + 2];
    for (let q = 0; q < 5; q++) {
      const s = NODE[q], w = SHARE[min(q, 4 - q)], t = t0 + (t1 - t0) * s;
      if (rays) way(i, t, z); else { z[0] = a[0] + (b[0] - a[0]) * s; z[1] = a[1] + (b[1] - a[1]) * s; }
      const u = rays ? (rays * (t1 - t0) * (z[0] - c[0])) / t : b[0] - a[0], v = rays ? (rays * (t1 - t0) * (z[1] - c[1])) / t : b[1] - a[1];
      forms(z[0], z[1], f);
      x += w * ((f[0] - f[2]) * u - (f[1] - f[3]) * v); y -= w * ((f[0] + f[2]) * v + (f[1] + f[3]) * u); h += w * (f[4] * u - f[5] * v);
    }
    X[p] = x; X[p + 1] = y; X[p + 2] = h;
  };
  X.set(from);
  for (let i = 0; i < n; i++) {
    if (rays) { way(i, 0, c); X.set(from, 3 * i); } else if (i) { way(i - 1, 0, a); way(i, 0, b); go(3 * i - 3, 3 * i); }
    for (let j = 0, was = 0; j <= rows; j++) {
      const t = pace[i].at(j / rows), o = 3 * (j * n + i);
      way(i, t, b);
      if (j) go(o - 3 * n, o, i, was, t);
      way(i, max(t, 1e-9), z); forms(z[0], z[1], f); lit(f, N, o);
      a[0] = b[0]; a[1] = b[1]; was = t;
    }
  }
  const end = (i) => X.slice(3 * (rows * n + i), 3 * (rows * n + i) + 3);
  return { n, X, N, first: end(0), last: end(n - 1) };
}
/** The brick round a branch point c of the real line, where m sheets of the data meet: out to a broken line. */
const fan = (c, m, corners, S, from) => { const E = edge(corners, S); return brick(E.length, (i, t, z) => { const s = t ** m; z[0] = c + (E[i][0] - c) * s; z[1] = E[i][1] * s; }, S, from, m); };
/** The brick of an end: from a broken line to the circle of radius r about c, where the end is cut off. Its points lie evenly there too. */
function toEnd(c, r, corners, S, from) {
  const E = edge(corners, S), n = E.length - 1, arg = ([x, y]) => atan2(y, x - c), a0 = arg(E[0]), a1 = arg(E[n]) - a0;
  const round = paced((t, z) => { z[0] = c + r * cos(a0 + a1 * t); z[1] = r * sin(a0 + a1 * t); }, S), rim = E.map((_, i) => a0 + a1 * round.at(i / n));
  return brick(n + 1, (i, t, z) => { const q = hypot(E[i][0] - c, E[i][1]), s = q * (r / q) ** t, a = arg(E[i]) * (1 - t) + rim[i] * t; z[0] = c + s * cos(a); z[1] = s * sin(a); }, S, from);
}

// ---------------------------------------------------------------------------------------------------------------
// From a brick to the whole.

/** The upright mirror over the line at the angle a in the plane of x and y; the half-turn about that line. side: -1 where it changes the two sides of the sheet, as about a line that lies in it. */
const mirror = (a) => ({ m: [cos(2 * a), sin(2 * a), sin(2 * a), -cos(2 * a), 1], side: 1 }), halfTurn = (a, side = -1) => ({ m: [cos(2 * a), sin(2 * a), sin(2 * a), -cos(2 * a), -1], side });
/** All that these make together. m: the turn of the plane, by rows, and what is done to z. */
function made(...by) {
  const out = [{ m: [1, 0, 0, 1, 1], side: 1 }];
  for (const { m: [a, b, c, d, z], side } of out) for (const { m: [p, q, r, s, w], side: t } of by) {
    const m = [p * a + q * c, p * b + q * d, r * a + s * c, r * b + s * d, w * z];
    if (!out.some((o) => o.m.every((x, i) => abs(x - m[i]) < 1e-9))) out.push({ m, side: side * t });
  }
  return out;
}
/** The bricks and all their copies, sewn: { pos, nrm, tri }. A copy may stand off the middle, by `off`. */
function sewn(bricks, copies) {
  const pos = [], nrm = [], tri = [], edge = [], P = [], L = [], T = [], to = [];
  for (const { m: [a, b, c, d, z], side, off = [0, 0, 0] } of copies) for (const { n, X, N } of bricks) {
    const o = pos.length / 3, rows = X.length / 3 / n;
    for (let i = 0; i < X.length; i += 3) { pos.push(a * X[i] + b * X[i + 1] + off[0], c * X[i] + d * X[i + 1] + off[1], z * X[i + 2] + off[2]); nrm.push(side * (a * N[i] + b * N[i + 1]), side * (c * N[i] + d * N[i + 1]), side * z * N[i + 2]); }
    for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { const v = o + j * n + i; if (!i || !j || i === n - 1 || j === rows - 1) edge.push(v); if (i < n - 1 && j < rows - 1) tri.push(v, v + 1, v + n, v + 1, v + n + 1, v + n); }
  }
  // two points of the bricks' edges that lie in one place are one point. They stand side by side in the order along a slanting line
  const one = Int32Array.from({ length: pos.length / 3 }, (_, v) => v), far = one.length ? Float64Array.from(one, (v) => pos[3 * v] + 0.7549 * pos[3 * v + 1] + 0.5698 * pos[3 * v + 2]) : [];
  edge.sort((v, w) => far[v] - far[w]);
  for (let i = 0; i < edge.length; i++) for (let j = i + 1, v = edge[i], w; far[w = edge[j]] - far[v] < 1e-4; j++) if (hypot(pos[3 * v] - pos[3 * w], pos[3 * v + 1] - pos[3 * w + 1], pos[3 * v + 2] - pos[3 * w + 2]) < 1e-4) one[w] = one[v];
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
const open = (id, make, eye, more = {}) => ({ id, closed: false, ends: true, sides: 2, mesh: (k) => sewn(...make(k)), front: 1, eye, ...more });

/** The product of the (z - p)^e of the list [[p, e] ..] at x + iy into o: every root begins at the positive numbers and goes over the upper half-plane. (On the real line itself y may be a last digit below 0.) */
const product = (list) => (x, y, o) => { let r = 0, a = 0; for (let i = 0; i < list.length; i++) { const d = x - list[i][0], e = list[i][1]; r += 0.5 * e * log(d * d + y * y + 1e-99); a += e * atan2(abs(y), d); } r = exp(r); o[0] = r * cos(a); o[1] = r * sin(a); };

// ---------------------------------------------------------------------------------------------------------------
// Costa's surface (Celso Costa, 1982) and its sisters of two, three, .. tunnels round the axis (David Hoffman and William Meeks, 1985 and 1990): a flat sheet, and
// the two mouths of a catenoid. With m = tunnels + 1:  w^m = z^(m-1) (z^2 - 1),  g = c/w,  eta = w dz/(z^2 - 1), as in Shoichi Fujimori's gallery (Hiroshima); at z = 1 and
// -1 are the mouths, at infinity the sheet. The periods close for c^2 = B(1 - 1/2m, 1/m) / |B(1/2m, -1/m)|. m straight lines cross in the middle of the flat sheet.
// high: the mouths are cut off on a level, at the height c high; wide: the sheet is, at |z| = wide^m.
const COSTA_C = { 2: 0.955977595, 3: 0.9880704353, 4: 0.995117456 };
export const costaLike = (m, { high, wide, step }) => (k) => {
  const c = COSTA_C[m], w = product([[0, 1 - 1 / m], [1, 1 / m], [-1, 1 / m]]), o = [0, 0];
  const forms = (x, y, f) => {
    w(x, y, o);
    const a = x * x - y * y - 1, b = 2 * x * y, d = a * a + b * b, r = (c * c) / (o[0] * o[0] + o[1] * o[1]);
    put(f, 0, o[0], o[1], a / d, -b / d); put(f, 2, r * o[0], -r * o[1], a / d, -b / d); f[4] = (2 * c * a) / d; f[5] = (-2 * c * b) / d;
  };
  const S = { forms, step, k }, A = [0.6, 0], B = [0.86, 0.55], C = [0, 0.8], D = [1.65, 0];
  const middle = fan(0, m, [A, B, C], S, [0, 0, 0]);
  // (the circle about coth(high) of radius 1/sinh(high) is where |(z - 1)/(z + 1)| = e^-high: a level)
  return [[middle, toEnd(1 / Math.tanh(high), 1 / Math.sinh(high), [A, B, D], S, middle.first), toEnd(0, wide ** m, [C, B, D], S, middle.last)], made(mirror(0), halfTurn(PI / (2 * m)))];
};

// Chen and Gackstatter's surfaces (Chi Cheng Chen and Fritz Gackstatter, 1982): Enneper's saddle with a tunnel through it, or two, one over the other. In Fujimori's gallery:
//   w^2 = z/(z^2 - 1), or z (z^2 - a^2)/(z^2 - 1),  g = c w,  eta = dz/w,  the one end at infinity.
// The height is 2 c Re z, and the points over 0, 1, -1, a, -a lie on the axis, above and below the tunnels.
export const chenGackstatter = (A, c, { mids, up, wide, step }) => (k) => {
  const at = [0, ...A], w = product(at.flatMap((p, i) => { const e = i & 1 ? -0.5 : 0.5; return p ? [[p, e], [-p, e]] : [[p, e]]; })), o = [0, 0];
  const forms = (x, y, f) => { w(x, y, o); const r = 1 / (o[0] * o[0] + o[1] * o[1]); f[0] = r * o[0]; f[1] = -r * o[1]; f[2] = c * c * o[0]; f[3] = c * c * o[1]; f[4] = 2 * c; f[5] = 0; };
  const S = { forms, step, k }, low = mids.map((x) => [x, 0]), top = mids.map((x) => [x, up]), end = mids.length - 1;
  const fans = at.map((p, i) => fan(p, 2, i ? [low[i], top[i], top[i - 1], low[i - 1]] : [low[0], top[0], [0, up]], S, [0, 0, 2 * c * p]));
  return [[...fans, toEnd(0, wide, [low[end], ...top.reverse(), [0, up]], S, fans[end].first)], made(mirror(0), mirror(PI / 2), halfTurn(PI / 4))];
};

// ---------------------------------------------------------------------------------------------------------------
// Elliptic functions, by one series: theta_1 less its factor, sum (-1)^n q^(n (n + 1)/2) sin (2n + 1)(x + iy), with its first and second slope, into t. q is the square
// of the nome: e^(-2 pi) for the square torus, and below 0 for a rhombic one.
function theta(q, x, y, t) {
  t.fill(0);
  for (let n = 0, w = 1; n < 6; n++, w *= -(q ** n)) {
    const m = 2 * n + 1, s = w * sin(m * x), c = w * cos(m * x), e = exp(m * y), ch = (e + 1 / e) / 2, sh = (e - 1 / e) / 2;
    t[0] += s * ch; t[1] += c * sh; t[2] += m * c * ch; t[3] -= m * s * sh; t[4] -= m * m * s * ch; t[5] -= m * m * c * sh;
  }
}
const _t = new Float64Array(6), _u = new Float64Array(6), _v = new Float64Array(6), SQUARE = exp(-2 * PI);
/** Weierstrass' P of the square torus C/(Z + iZ) at x + iy, into o: -(log theta)'' - pi. */
function weierstrassP(x, y, o) {
  theta(SQUARE, PI * x, PI * y, _t);
  const d = _t[0] * _t[0] + _t[1] * _t[1], a = (_t[2] * _t[0] + _t[3] * _t[1]) / d, b = (_t[3] * _t[0] - _t[2] * _t[1]) / d;
  o[0] = PI * PI * (a * a - b * b - (_t[4] * _t[0] + _t[5] * _t[1]) / d) - PI; o[1] = PI * PI * (2 * a * b - (_t[5] * _t[0] - _t[4] * _t[1]) / d);
}
/** Its value at 1/2, Gamma(1/4)^4/(8 pi); at i/2 it is as much below 0, and at (1 + i)/2 it is 0. */
const E1 = (() => { const o = [0, 0]; weierstrassP(0.5, 0, o); return o[0]; })();

// A torus with one mouth like a catenoid's and one end like Enneper's (Matthias Weber's Minimal Surface Repository). By Richard Schoen's theorem (1983) both cannot be a catenoid's.
// Weber:  g = rho (z - 1) sqrt((z - a)/(z (z - b))),  dh = (z - 1)/z dz, and "there is a curiosity": a = -1, b = -1/2 seemed exact in his computer. It is. There the torus is the
// square one, z = (p - 1)/2 with p = P/e1, and both periods ask for rho^2 = 3 pi/(7 e1). (That is worked out here, and not in print.)
export const catenoidEnneper = ({ wide, high, step }) => (k) => {
  const rho = sqrt((3 * PI) / (7 * E1)), r = sqrt(E1), root = product([[0, 0.5], [-1, 0.5], [1, -0.5]]), p = [0, 0], o = [0, 0], q = [0, 0];
  const forms = (x, y, f) => {
    weierstrassP(x, y, p); p[0] /= E1; p[1] /= E1;
    root(p[0], p[1], o); put(q, 0, p[0] - 3, p[1], o[0], -o[1]);               // q = (p - 3) sqrt(p (p + 1)/(p - 1)); in the brick p lies in the lower half-plane
    const d = p[0] * p[0] + p[1] * p[1], a = (rho * r) / (2 * Math.SQRT2 * d), b = r / (Math.SQRT2 * rho);
    f[0] = b * p[0]; f[1] = b * p[1]; put(f, 2, q[0] * q[0] - q[1] * q[1], 2 * q[0] * q[1], a * p[0], -a * p[1]); f[4] = -r * q[0]; f[5] = -r * q[1];
  };
  const S = { forms, step, k }, B = [0.25, 0.5], C = [0.25, 0];
  return [[toEnd(0, wide, [[0, 0.5], B, C], S, [0, 0, -1]), toEnd(0.5, high, [[0.5, 0.5], B, C], S, [0, 0, log(2) - 0.5])], made(mirror(0), mirror(PI / 2))];
};

// Riemann's staircase (Bernhard Riemann, written in 1866, printed in 1867): besides the catenoid, the only minimal surfaces whose level curves are all circles: flat sheets, each joined
// to the next by a slanting neck. Here the square one of the family:  g = P/e1,  eta = 2 sqrt(e1) dt/g. A step up is t -> t + (1 + i)/2, and turns the sheet's other side up. At the
// height of a sheet the circle is a straight line. The lines drawn on it are those levels, eight to the period.
const STEP_UP = [(2 * PI) / sqrt(E1), 0, 2 * sqrt(E1)];
export const riemannStairs = ({ floors, wide, step }) => (k) => {
  const c = 2 * sqrt(E1), p = [0, 0];
  const forms = (x, y, f) => { weierstrassP(x, y, p); const a = p[0] / E1, b = p[1] / E1, d = c / (a * a + b * b); f[0] = d * a; f[1] = -d * b; f[2] = c * a; f[3] = c * b; f[4] = 2 * c; f[5] = 0; };
  const quarter = toEnd(0, wide, [[0, 0.5], [0.25, 0.5], [0.25, 0]], { forms, step, k }, [0, 0, 0]);
  return [[quarter], floors.flatMap((n) => made(mirror(0), halfTurn(PI / 2)).map(({ m, side }) => ({ m, side: n & 1 ? -side : side, off: STEP_UP.map((x) => n * x) })))];
};
/** The level curve x = the share of the period, from edge to edge where the sheet is cut off: a point of it for each y, by zeta = pi (theta'/theta + t). */
const re = (t) => (t[2] * t[0] + t[3] * t[1]) / (t[0] * t[0] + t[1] * t[1]), im = (t) => (t[3] * t[0] - t[2] * t[1]) / (t[0] * t[0] + t[1] * t[1]);
export const levels = (shares, wide) => () => shares.map((x) => {
  const n = Math.round(2 * x), d = x - n / 2, r = 1.05 * wide, cut = abs(d) < r ? sqrt(r * r - d * d) : 0, m = 90;
  return { closed: !cut, points: Array.from({ length: cut ? m + 1 : m }, (_, i) => {
    const y = (n & 1) / 2 + cut + ((1 - 2 * cut) * i) / m;
    theta(SQUARE, PI * x, PI * y, _t); theta(SQUARE, PI * (x + 0.5), PI * (y + 0.5), _u);
    return [STEP_UP[0] * (re(_t) + re(_u) + 2 * x), STEP_UP[0] * (im(_t) - im(_u) - 1), 2 * STEP_UP[2] * x];
  }) };
});

// The genus-one helicoid (David Hoffman, Fusheng Wei and Hermann Karcher, 1993), the first new surface of its kind since the helicoid: one tunnel beside the axis, and far out a plain
// helicoid. Bobenko's formulas (Math. Z. 229, 1998) on the torus of a rhombus, its end at t = 0, in theta functions:
//   g = E theta_2(v - b)/theta_2(v + b),  eta = i dt (K theta_2(v + b)/theta_1(v))^2/E,  E = exp(s theta_1'/theta_1 (v)),  v = s t,
// theta_2 being theta_1 a quarter-turn on. Both periods close for one rhombus alone; these are its half diagonals. (He prints them to five digits: 2 x 0.61529 and 2 x 0.53298.)
const RHOMB = [1.230575670166, 1.065958723116];
export const genusOneHelicoid = ({ wide, high, step }) => (k) => {
  const [a, b] = RHOMB, q = -exp((-PI * b) / a), s = PI / (2 * a), c = PI / (4 * a);
  theta(q, 0, 0, _t); theta(q, PI / 2 + c, 0, _u);
  const K = (s * _t[2]) / _u[0], e = [0, 0], g = [0, 0], u = [0, 0], v = [0, 0], w = [0, 0];
  // The plane here is that of 1/t = X + iY: near the end the sheet is the helicoid of sinh X and Y. dt = -t^2 d(1/t)
  const forms = (x, y, f) => {
    const d = x * x + y * y, tx = x / d, ty = -y / d;
    theta(q, s * tx, s * ty, _t); theta(q, s * tx + PI / 2 - c, s * ty, _u); theta(q, s * tx + PI / 2 + c, s * ty, _v);
    const n = _t[0] * _t[0] + _t[1] * _t[1], h = K / n;
    put(w, 0, tx, ty, h * _t[0], -h * _t[1]);                                  // K t/theta_1
    put(u, 0, _u[0], _u[1], w[0], w[1]); put(v, 0, _v[0], _v[1], w[0], w[1]);
    const r = exp((s * (_t[2] * _t[0] + _t[3] * _t[1])) / n), o = (s * (_t[3] * _t[0] - _t[2] * _t[1])) / n;
    e[0] = r * sin(o); e[1] = -r * cos(o); g[0] = -sin(o) / r; g[1] = -cos(o) / r;   // -i E, -i/E
    put(f, 0, v[0] * v[0] - v[1] * v[1], 2 * v[0] * v[1], g[0], g[1]); put(f, 2, u[0] * u[0] - u[1] * u[1], 2 * u[0] * u[1], e[0], e[1]); put(f, 4, u[0], u[1], 2 * v[1], -2 * v[0]);
  };
  // the tunnel's brick goes from a side of the rhombus out to a rectangle, the other on from there to the end of the axis
  const S = { forms, step, k }, reach = 1.6, out = edge([[wide, 0], [wide, reach], [0, reach]], S), n = out.length - 1;
  const tunnel = brick(n + 1, (i, t, z) => { const x = a * (1 - i / n), y = (b * i) / n, d = x * x + y * y; z[0] = (x / d) * (1 - t) + out[i][0] * t; z[1] = (y / d) * (1 - t) + out[i][1] * t; }, S, [0, 0, 0]);
  const flight = edge([[0, reach], [wide, reach]], S);
  return [[tunnel, brick(flight.length, (i, t, z) => { z[0] = flight[i][0]; z[1] = reach + (high - reach) * t; }, S, tunnel.last)], made(halfTurn(0, 1), halfTurn(PI / 2))];
};

// ---------------------------------------------------------------------------------------------------------------

export const TUNNELS = {
  costa: open('costa', costaLike(2, { high: 3.3, wide: 2.4, step: 0.24 }), { az: 106, el: 30 }),
  hoffman_meeks: open('hoffman_meeks', costaLike(3, { high: 3.3, wide: 2, step: 0.32 }), { az: 66, el: 33 }),
  hoffman_meeks_3: open('hoffman_meeks_3', costaLike(4, { high: 3.6, wide: 1.8, step: 0.42 }), { az: 52, el: 34 }),
  chen_gackstatter: open('chen_gackstatter', chenGackstatter([1], 1.2078740594, { mids: [0.5, 1.6], up: 0.8, wide: 2.15, step: 0.3 }), { az: 22, el: 20 }, { front: -1 }),
  chen_gack_2: open('chen_gack_2', chenGackstatter([1, 1.712682422], 0.7579975372, { mids: [0.52, 1.35, 2.3], up: 1.1, wide: 3.3, step: 0.28 }), { az: 22, el: 20 }),
  genus_one_helicoid: open('genus_one_helicoid', genusOneHelicoid({ wide: 2.1, high: 1.6 * PI, step: 0.55 }), { az: 170, el: 22 }),
  catenoid_enneper: open('catenoid_enneper', catenoidEnneper({ wide: 0.19, high: 0.075, step: 0.2 }), { az: 16, el: 17 }),
  riemann_stairs: open('riemann_stairs', riemannStairs({ floors: [-1, 0, 1], wide: 0.105, step: 0.55 }), { az: -26, el: 26 }, { lines: levels([-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5].map((n) => n / 8), 0.105) }),
};
