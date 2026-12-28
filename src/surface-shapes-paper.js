// surface-shapes-paper.js — first version, in work
import { add3 as add, sub3 as sub, scale3 as mul, dot3 as dot, cross3 as cross, norm3 as norm, mix3 as mix, len3 as len } from './gl-math.js';
import { solidMesh } from './surface-solid.js';

const { PI, sin, cos, sqrt, exp, atan2, asin, acos, min, max, abs, round, ceil } = Math;
const TAU = 2 * PI, NO_SEAMS = () => [];

// ---------------------------------------------------------------------------------------------------------------
// Folded from flat paper.

/** The hinges of the ring, each as its two ends; s: how far the ring is turned through itself. */
function hinges(s) {
  const d = sqrt(2 / 3), re = d * exp(s), ro = d * exp(-s), w = sqrt(5 / 3 - re * re - ro * ro), H = [];
  for (let i = 0; i < 6; i++) {
    const odd = i % 2, r = odd ? ro : re, p = odd ? atan2(re / 2 - ro, w) : atan2(re - ro / 2, w), a = (i * PI) / 3, c = 1 / sqrt(3);
    H.push([-c, c].map((t) => [(r + t * cos(p)) * cos(a), (r + t * cos(p)) * sin(a), (odd ? w : -w) / 2 + t * sin(p)]));
  }
  return H;
}
function kaleidoFaces(s) {
  const H = hinges(s), out = [];
  for (let i = 0; i < 6; i++) {
    const A = H[i], B = H[(i + 1) % 6], m = mul(add(add(A[0], A[1]), add(B[0], B[1])), 1 / 4);
    for (const [E, O] of [[A, B], [B, A]]) for (const e of [0, 1]) {
      const f = [E[0], mix(E[0], E[1], e ? 0.4 : 0.6), E[1], O[e]];
      out.push(dot(cross(sub(E[1], E[0]), sub(O[e], E[0])), sub(E[0], m)) > 0 ? f : f.reverse());
    }
  }
  return out;
}

function cartonFaces({ w = 1, long = 1, seal = 0.085, gap = 0.012 } = {}) {
  const H = sqrt(long * long - (w * w) / 4), h = w / 2, P = [-h, 0, 0], Q = [h, 0, 0], F = [0, -gap, 0], K = [0, gap, 0], S = [0, -h, H], T = [0, h, H], R = [gap, 0, H], M = [-gap, 0, H];
  const p = [-h, 0, -seal], q = [h, 0, -seal], s = [0, -h, H + seal], t = [0, h, H + seal];
  return [[P, F, Q, S], [Q, K, P, T], [Q, T, R, S], [P, S, M, T], [p, q, Q, F, P], [q, p, P, K, Q], [s, S, R, T, t], [t, T, M, S, s]];
}

function teaBagFaces() {
  const s = Math.SQRT2 - 1, a = s / 2, tip = a + sqrt((0.5 / cos(PI / 8)) ** 2 - (s * s) / 2);
  const ring = [[a, -a], [a, a], [-a, a], [-a, -a]], up = ring.map(([x, y]) => [x, y, a]), dn = ring.map(([x, y]) => [x, y, -a]), tips = [[tip, 0, 0], [0, tip, 0], [-tip, 0, 0], [0, -tip, 0]];
  const faces = [up, dn.slice().reverse()];
  for (let k = 0; k < 4; k++) { const j = (k + 1) % 4, A = dn[k], B = dn[j], C = up[j], D = up[k], T = tips[k]; faces.push([A, B, T], [B, C, T], [C, D, T], [D, A, T]); }
  return faces;
}

/** What is left of a mesh below the height z, ended on a clean line there. */
function cutAt({ pos, nrm, tri, weld }, z) {
  const to = new Map(), out = { pos: [], nrm: [], tri: [], weld: [] }, Z = (v) => pos[3 * v + 2] - z;
  const put = (key, p, n, as) => { const v = out.pos.length / 3; to.set(key, v); out.pos.push(...p); out.nrm.push(...n); out.weld.push(as === undefined ? v : as); return v; };
  const old = (v) => to.get(v) ?? put(v, pos.slice(3 * v, 3 * v + 3), nrm.slice(3 * v, 3 * v + 3), weld[v] === v ? undefined : old(weld[v]));
  const on = (a, b, k, n) => {
    if (a > b) [a, b, k] = [b, a, n - k];
    const key = `${a},${b},${k}/${n}`;
    return to.get(key);
  };
  void on;
  const between = (a, b) => {
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    if (to.has(key)) return to.get(key);
    const t = Z(a) / (Z(a) - Z(b));
    return put(key, mix(pos.slice(3 * a, 3 * a + 3), pos.slice(3 * b, 3 * b + 3), t), norm(mix(nrm.slice(3 * a, 3 * a + 3), nrm.slice(3 * b, 3 * b + 3), t)));
  };
  for (let t = 0; t < tri.length; t += 3) {
    const T = [tri[t], tri[t + 1], tri[t + 2]], poly = [];
    let from = -1, till = -1;
    for (let c = 0; c < 3; c++) {
      const a = T[c], b = T[(c + 1) % 3];
      if (Z(a) <= 0) poly.push(old(a));
      if (Z(a) <= 0 !== Z(b) <= 0) { const v = between(a, b); if (Z(a) <= 0) from = v; else till = v; poly.push(v); }
    }
    if (poly.length < 3) continue;
    if (from >= 0) {
      // (the side on the cut is halved until it is short: the rail that runs along it is as smooth as its points are close)
      const i = poly.indexOf(from), A = out.pos.slice(3 * from, 3 * from + 3), B = out.pos.slice(3 * till, 3 * till + 3), n = max(1, ceil(len(sub(B, A)) / 0.05)), more = [];
      for (let q = 1; q < n; q++) more.push(put(`${from},${till},${q}`, mix(A, B, q / n), norm(mix(out.nrm.slice(3 * from, 3 * from + 3), out.nrm.slice(3 * till, 3 * till + 3), q / n))));
      poly.splice(i + 1, 0, ...more);
      const far = poly.findIndex((v) => v !== from && v !== till && !more.includes(v)), ring = [...poly.slice(far), ...poly.slice(0, far)];
      for (let c = 2; c < ring.length; c++) out.tri.push(ring[0], ring[c - 1], ring[c]);
    } else for (let c = 2; c < poly.length; c++) out.tri.push(poly[0], poly[c - 1], poly[c]);
  }
  return out;
}

/** A regular polygon rolled up round its own middle, `turns` times round, until it lies on itself: a cone, and its rim is the polygon's edge. */
function rolled(sides, turns, k) {
  const n = 2 * round(64 * k), rows = 10, up = 1 / turns, dn = sqrt(1 - up * up), T = PI / turns, pos = [], nrm = [], tri = [], weld = [];
  for (let i = 0; i <= n; i++) {
    const th = -T + (2 * T * i) / n, a = turns * th;
    // (how near the edge is that way: the nearest of the sides, the corner rounded by a hair)
    let c0 = -1, c1 = -1;
    for (let q = 0; q < sides; q++) { const c = cos(th - (TAU * q) / sides); if (c > c0) { c1 = c0; c0 = c; } else if (c > c1) c1 = c; }
    const far = 2 / (c0 + c1 + sqrt((c0 - c1) ** 2 + 6e-4));
    for (let j = 0; j <= rows; j++) {
      const r = (far * j) / rows, v = pos.length / 3;
      pos.push(r * up * cos(a), r * up * sin(a), r * dn); nrm.push(dn * cos(a), dn * sin(a), -up);
      weld.push(j === 0 ? 0 : i === n ? j : v);
      if (i && j) { const p = v - rows - 1; tri.push(p, v, p - 1); if (j > 1) tri.push(v, v - 1, p - 1); }
    }
  }
  return { pos, nrm, tri, weld };
}

/** The band: w = 1 wide */
function bandCharts({ c = 3, h = 0.2 } = {}) {
  const Q = sqrt(3), r = [h / 2, h / 2, h], up = [1, 1, -1], D = [0, 1, 2].map((i) => [cos((TAU * i) / 3), sin((TAU * i) / 3), 0]), charts = [];
  let O = [0, 0, 0], side = 1;
  for (let i = 0; i < 3; i++) {
    const d = D[i], e = [-d[1] * side, d[0] * side, 0], a = add(D[i], D[(i + 1) % 3]), n = norm(sub(d, mul(a, dot(d, a)))), from = O, sd = side, ri = r[i], s = (TAU * ri) / Q, L = c + (PI * r[(i + 1) % 3]) / Q, z = up[i];
    const flat = (t, y) => add(from, add(mul(d, (-sd * y) / Q + t * (L + (2 * sd * y) / Q)), mul(e, y)));
    const roll = (t, y) => { const f = PI * t; return add(add(flat(1, y), mul(a, (t * s) / 2)), add(mul(n, ri * sin(f)), [0, 0, z * ri * (1 - cos(f))])); };
    charts.push({ name: 'flat', f: flat, u: [0, 1], v: [-0.5, 0.5], n: [12, 10] }, { name: 'roll', f: roll, u: [0, 1], v: [-0.5, 0.5], n: [16, 10] });
    O = roll(1, 0); side = -side;
  }
  return charts;
}

// ---------------------------------------------------------------------------------------------------------------
// Balls.

/** The way from a to b along a great circle, in n steps. */
const straight = (a, b, n = 12) => Array.from({ length: n + 1 }, (_, i) => norm(mix(a, b, i / n)));
/** A line of points, taken again in n even steps. */
function even(P, n) {
  const at = [0];
  for (let i = 1; i < P.length; i++) at.push(at[i - 1] + len(sub(P[i], P[i - 1])));
  const all = at[P.length - 1], out = [];
  for (let i = 0, q = 0; i <= n; i++) { const s = (all * i) / n; while (q < P.length - 2 && at[q + 1] < s) q++; out.push(norm(mix(P[q], P[q + 1], (s - at[q]) / (at[q + 1] - at[q] || 1)))); }
  return out;
}
/** The rows of a groove, from the seam out: [how far from the seam, how deep, how far the sheet leans]. A panel's edge turns down in a quarter of an ellipse, to a crease. */
const crease = (wide, deep, n) => Array.from({ length: n + 1 }, (_, j) => { const a = (PI * j) / 2 / n; return [wide * (1 - cos(a)), deep * (1 - sin(a)), atan2(deep * cos(a), wide * sin(a))]; });
/** The same with a flat floor, and no crease anywhere. */
const channel = (floor, wide, deep, n) => [[0, deep, 0], ...Array.from({ length: n + 1 }, (_, j) => { const a = (PI * j) / n; return [floor + (wide * j) / n, (deep * (1 + cos(a))) / 2, Math.atan(((deep * PI) / 2 / wide) * sin(a))]; })];

function ballMesh(arcs, rows, k, step = 0.05) {
  const pos = [], nrm = [], tri = [], weld = [], J = rows.length - 1, reach = rows[J][0] + 0.5 * step;
  const put = (q, r, n, as = -1) => { const v = weld.length; pos.push(r * q[0], r * q[1], r * q[2]); nrm.push(n[0], n[1], n[2]); weld.push(as < 0 ? v : as); return v; };
  // every seam twice, once each way: a panel's groove lies on the left of the seams round it
  const half = arcs.flatMap((P) => [P, P.slice().reverse()]).map((P) => {
    const n = P.length - 1, loop = len(sub(P[0], P[n])) < 1e-9;
    let long = 0;
    for (let i = 0; i < n; i++) long += len(sub(P[i + 1], P[i]));
    const way = P.map((p, i) => { const a = i ? P[i - 1] : loop ? P[n - 1] : p, b = i < n ? P[i + 1] : loop ? P[1] : p, t = sub(b, a); return norm(sub(t, mul(p, dot(t, p)))); });
    return { P, way, n, loop, long, m: max(2, 2 * round((k * long) / step / 2)), next: null, trim: rows.map(() => [0, 0]) };
  });
  half.forEach((h, i) => { h.twin = half[i ^ 1]; h.id = i; });
  /** The point of h's left side at the length s along it and the angle d from it: [the point, the way on, the way to the seam] */
  const beside = (h, s, d) => {
    const x = max(0, min(h.n, (s / h.long) * h.n)), i = min(h.n - 1, Math.floor(x)), b = norm(mix(h.P[i], h.P[i + 1], x - i)), t = norm(mix(h.way[i], h.way[i + 1], x - i)), v = cross(b, t), c = cos(d), z = sin(d);
    return [[b[0] * c + v[0] * z, b[1] * c + v[1] * z, b[2] * c + v[2] * z], t, [b[0] * z - v[0] * c, b[1] * z - v[1] * c, b[2] * z - v[2] * c]];
  };
  // round each corner: the seam that a panel's edge goes on along is the next one, the other way round, from the one it came by
  for (const h of half) {
    if (h.loop) { h.next = h; continue; }
    const c = h.P[h.n], back = mul(h.way[h.n], -1), y = cross(c, back);
    let best = null, most = Infinity;
    for (const g of half) {
      if (g === h.twin || g.loop || len(sub(g.P[0], c)) > 1e-6) continue;
      let a = -atan2(dot(g.way[0], y), dot(g.way[0], back));
      if (a < 1e-6) a += TAU;
      if (a < most) { most = a; best = g; }
    }
    h.next = best; h.angle = most;
  }
  // where two grooves meet in a corner, each of their rows ends on the line half way between the two
  for (const h of half) {
    if (h.loop || abs(h.angle - PI) < 1e-3) continue;
    const g = h.next;
    rows.forEach(([d], j) => {
      let x = Math.tan(d) / Math.tan(h.angle / 2), y = x;
      for (let i = 0; i < 6; i++) {
        const [p, t] = beside(h, h.long - x, d), [q, u] = beside(g, y, d), e = sub(p, q), c = dot(t, u), a = dot(e, t), b = dot(e, u), w = 1 - c * c;
        x += (a - c * b) / w; y += (b - c * a) / w;
      }
      h.trim[j][1] = x; g.trim[j][0] = y;
    });
  }
  // the grooves
  for (const h of half) h.first = weld.length + 0 * (h.at = Array.from({ length: h.m }, (_, i) => rows.map(([d, deep, lean], j) => {
    const [from, till] = h.trim[j], s = from + ((h.long - from - till) * i) / h.m, [q, , w] = beside(h, s, d);
    let n = add(mul(q, cos(lean)), mul(w, sin(lean)));
    if (i === 0 && !h.loop) { const g = half.find((x) => x.next === h), [q1, , w1] = beside(g, g.long - g.trim[j][1], d); n = norm(add(n, add(mul(q1, cos(lean)), mul(w1, sin(lean))))); }
    return put(q, 1 - deep, n);
  })));
  for (const h of half) {
    const col = (i) => (i < h.m ? h.at[i] : h.next.at[0]);
    for (let i = 0; i < h.m; i++) for (let j = 0; j < J; j++) { const a = col(i)[j], b = col(i + 1)[j], c = col(i + 1)[j + 1], e = col(i)[j + 1]; tri.push(a, b, c, a, c, e); }
    // (the seam itself: a point for each side of it)
    for (let i = 0; i < h.m; i++) { const v = h.at[i][0], w = i ? h.twin.at[h.m - i][0] : h.loop ? h.twin.at[0][0] : v; weld[v] = min(v, w); }
  }
  for (const h of half) if (!h.loop) for (let g = h.twin.next; g !== h; g = g.twin.next) weld[h.at[0][0]] = min(weld[h.at[0][0]], g.at[0][0]);
  // the ball between them: a round mesh, cut off just short of the grooves
  const G = (1 + sqrt(5)) / 2, U = [], near = [], S = half.filter((_, i) => i % 2 === 0).flatMap((h) => h.P);
  const vertex = (p) => {
    const u = norm(p);
    let c = -1;
    for (const s of S) { const d = u[0] * s[0] + u[1] * s[1] + u[2] * s[2]; if (d > c) c = d; }
    U.push(u); near.push(acos(min(1, c)) - reach);
    return U.length - 1;
  };
  for (const [a, b] of [[1, G], [1, -G], [-1, G], [-1, -G]]) { vertex([0, a, b]); vertex([a, b, 0]); vertex([b, 0, a]); }
  let T = [];
  for (let a = 0; a < 12; a++) for (let b = a + 1; b < 12; b++) for (let c = b + 1; c < 12; c++) if (dot(U[a], U[b]) > 0.4 && dot(U[b], U[c]) > 0.4 && dot(U[a], U[c]) > 0.4) T.push(dot(cross(U[a], U[b]), U[c]) > 0 ? [a, b, c] : [a, c, b]);
  for (let r = k < 1 ? 3 : 4; r > 0; r--) {
    const mid = new Map(), m = (a, b) => { const q = a < b ? a * 1e5 + b : b * 1e5 + a; if (!mid.has(q)) mid.set(q, vertex(add(U[a], U[b]))); return mid.get(q); };
    T = T.flatMap(([a, b, c]) => { const x = m(a, b), y = m(b, c), z = m(c, a); return [[a, x, z], [x, b, y], [z, y, c], [x, y, z]]; });
  }
  const kept = new Map(), on = new Map(), edge = new Map();
  const whole = (v) => { if (!kept.has(v)) kept.set(v, put(U[v], 1, U[v])); return kept.get(v); };
  const cut = (a, b) => { const q = a < b ? a * 1e5 + b : b * 1e5 + a; if (!on.has(q)) { const p = norm(mix(U[a], U[b], near[a] / (near[a] - near[b]))); on.set(q, put(p, 1, p)); } return on.get(q); };
  for (const t of T) {
    const poly = [];
    for (let c = 0; c < 3; c++) { const a = t[c], b = t[(c + 1) % 3]; if (near[a] > 0) poly.push(whole(a)); if (near[a] > 0 !== near[b] > 0) poly.push(cut(a, b)); }
    for (let c = 2; c < poly.length; c++) tri.push(poly[0], poly[c - 1], poly[c]);
    for (let c = 0; c < poly.length; c++) { const a = poly[c], b = poly[(c + 1) % poly.length]; if (edge.get(b) === a) edge.delete(b); else edge.set(a, b); }
  }
  return { pos, nrm, tri, weld, edge, half, J, cutRim: new Set(on.values()) };
}

export const PAPER = {
  kaleidocycle: { id: 'kaleidocycle', closed: true, sides: 2, mesh: () => solidMesh(kaleidoFaces(0.12), { round: 0.03 }), front: 1, eye: { az: 20, el: 55 }, seams: NO_SEAMS },
  tetra_pak: { id: 'tetra_pak', closed: true, sides: 2, mesh: () => solidMesh(cartonFaces(), { round: 0.02 }), front: 1, eye: { az: -30, el: 26 }, seams: NO_SEAMS },
  tea_bag: { id: 'tea_bag', closed: true, sides: 2, mesh: () => solidMesh(teaBagFaces(), { round: 0.014 }), front: 1, eye: { az: 10, el: 55 }, seams: NO_SEAMS },
  recycling_symbol: { id: 'recycling_symbol', closed: false, sides: 1, charts: () => bandCharts(), front: 1, eye: { az: 0, el: 64 } },
  cone_442: { id: 'cone_442', closed: false, sides: 2, mesh: (k) => rolled(4, 4, k), front: 1, eye: { az: 20, el: 28 } },
  cone_333: { id: 'cone_333', closed: false, sides: 2, mesh: (k) => rolled(3, 3, k), front: 1, eye: { az: 20, el: 28 } },
  cone_2222: { id: 'cone_2222', closed: false, sides: 2, mesh: (k) => rolled(4, 2, k), front: 1, eye: { az: 20, el: 28 } },
  open_carton: { id: 'open_carton', closed: false, sides: 2, mesh: () => cutAt(solidMesh(cartonFaces(), { round: 0.02 }), 0.5), front: 1, eye: { az: 35, el: 28 } },
};
void asin; void straight; void even; void crease; void channel; void ballMesh;
