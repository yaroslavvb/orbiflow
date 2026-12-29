// surface-shapes-paper.js: surfaces folded from flat paper, and balls sewn from panels (pure: no page, no GL).
//
// The paper ones are flat surfaces themselves, to the last length: nothing is stretched, so a pattern of the plane would lie on
// them without a wrinkle, and at every corner the angles of the paper add up to a full turn, or to what the signature says.
//
// The balls are covers. Each has seams with exactly the symmetry of one group of the sphere, so that many copies of the group's
// orbifold make it up: 120 of ∗532 the soccer ball, 24 of 3∗2 the volleyball.

import { add3 as add, sub3 as sub, scale3 as mul, dot3 as dot, cross3 as cross, norm3 as norm, mix3 as mix, len3 as len, clamp } from './gl-math.js';
import { solidMesh } from './surface-solid.js';

const { PI, SQRT2, sin, cos, tan, acos, atan2, sqrt, exp, hypot, min, max, abs, floor, ceil, round } = Math;
const TAU = 2 * PI, NO_SEAMS = () => [];

// ---------------------------------------------------------------------------------------------------------------
// Folded from flat paper.

// The kaleidocycle (Paul Schatz turned such a ring through itself in 1929; Doris Schattschneider and Wallace Walker, M. C. Escher
// Kaleidocycles, 1977): six tetrahedra in a ring, each hinged to the next along an edge. Its paper has twelve corners, with six faces
// and 360 degrees round each: a flat torus. TURNED says how far it is turned: 0 half way, and at ln 2 / 2 and its negative the hole closes.
// With hinges 2 / sqrt 3 long, 1 apart and each at right angles to the next, the threefold symmetry leaves one pose for every such number.
// (The pose is worked out here, not taken from a book: the hinges' middles lie `even` and `odd` from the axis by turns, and even times odd is 2 / 3.)
const TURNED = 0.06;
function hinges() {
  const d = sqrt(2 / 3), even = d * exp(TURNED), odd = d * exp(-TURNED), w = sqrt(5 / 3 - even * even - odd * odd);
  return [0, 1, 2, 3, 4, 5].map((i) => {
    const o = i % 2, r = o ? odd : even, lean = o ? atan2(even / 2 - odd, w) : atan2(even - odd / 2, w), a = (i * PI) / 3;
    return [-1, 1].map((e) => { const t = e / sqrt(3), x = r + t * cos(lean); return [x * cos(a), x * sin(a), (o ? w : -w) / 2 + t * sin(lean)]; });
  });
}
function kaleidocycle() {
  const H = hinges(), out = [];
  for (let i = 0; i < 6; i++) {
    const A = H[i], B = H[(i + 1) % 6], m = mul(add(add(A[0], A[1]), add(B[0], B[1])), 1 / 4);
    // (along a hinge the paper has two edges in one place, one on either side, and solidMesh would find four faces at one edge there. So the hinge is
    // cut in two, on the one side a little before its middle and on the other a little after it: then each piece has its own two faces. At the cuts the mesh
    // folds over and passes through itself, out of sight inside the hinge: without NO_SEAMS there would be red ticks on it)
    for (const [E, O] of [[A, B], [B, A]]) for (const e of [0, 1]) {
      const ring = [E[0], mix(E[0], E[1], 0.4 + 0.2 * e), E[1], O[e]];
      out.push(dot(cross(sub(E[1], E[0]), sub(O[e], E[0])), sub(E[0], m)) > 0 ? ring : ring.reverse());
    }
  }
  return out;
}
/** The six hinges as lines. On top of a hinge two faces meet at 157 degrees and in nearly one tone: without a line two tetrahedra would look like one plate. */
const hinged = () => hinges().map(([p, q]) => ({ closed: false, points: [mix(p, q, 0.05), mix(p, q, 0.95)] }));

// The Tetra Pak (Erik Wallenberg, 1944): a tube of paper pressed shut at both ends, the second time crosswise. The paper is flat across
// a pressed end but for the end's two corners, where half a turn is left: 2222, with the tube's girth and length free. The patent (Ruben
// Rausing, US 2,741,079, applied for in 1945) asks for "approximately regular tetrahedrons", and so the ends, 1 wide, are 1 / sqrt 2 apart here.
// They are drawn as the thin double strip that they are, `thin` for half its thickness.
const PACK = { seal: 0.085, thin: 0.01, high: 1 / SQRT2 };
function carton() {
  const { seal, thin, high } = PACK, low = (z) => [[-0.5, -thin, z], [0.5, -thin, z], [0.5, thin, z], [-0.5, thin, z]], top = (z) => [[-thin, -0.5, z], [thin, -0.5, z], [thin, 0.5, z], [-thin, 0.5, z]];
  const rings = [low(-seal), low(0), top(high), top(high + seal)], out = [rings[0].slice().reverse(), rings[3]];
  for (let i = 0; i < 3; i++) for (let k = 0; k < 4; k++) { const A = rings[i], B = rings[i + 1], j = (k + 1) % 4; out.push([A[k], A[j], B[j], B[k]]); }
  return out;
}
/** The lines along which its ends are pressed, on either side: the lower end alone, or both. */
const presses = (ends) => [1.05 * PACK.thin, -1.05 * PACK.thin].flatMap((e) => [[[-0.468, e, 0], [0.468, e, 0]], [[e, -0.468, PACK.high], [e, 0.468, PACK.high]]].slice(0, ends)).map((points) => ({ closed: false, points }));
// The same cut open half way up: two of its four corners are left, and its rim, a square in space, is a straight line on the paper: 22∗.
const openCarton = () => below(solidMesh(carton(), { round: 0.008 }), PACK.high / 2);

/** What is left of a mesh below the height z, ended on a clean line there, with points close enough together for the rail along it. */
function below({ pos, nrm, tri, weld }, z) {
  const out = { pos: [], nrm: [], tri: [], weld: [] }, to = new Map(), at = (A, v) => [A[3 * v], A[3 * v + 1], A[3 * v + 2]];
  const put = (p, n, as = out.weld.length) => { out.pos.push(...p); out.nrm.push(...n); return out.weld.push(as) - 1; };
  const keep = (v) => { if (!to.has(v)) to.set(v, put(at(pos, v), at(nrm, v), weld[v] === v ? undefined : keep(weld[v]))); return to.get(v); };
  const cut = (a, b) => {
    const key = `${min(a, b)},${max(a, b)}`, t = (pos[3 * a + 2] - z) / (pos[3 * a + 2] - pos[3 * b + 2]);
    if (!to.has(key)) to.set(key, put(mix(at(pos, a), at(pos, b), t), norm(mix(at(nrm, a), at(nrm, b), t))));
    return to.get(key);
  };
  for (let t = 0; t < tri.length; t += 3) {
    const T = [tri[t], tri[t + 1], tri[t + 2]], in3 = T.map((v) => pos[3 * v + 2] < z), k = [0, 1, 2].find((i) => in3[i] && !in3[(i + 1) % 3]);
    if (k === undefined) { if (in3[0]) out.tri.push(...T.map(keep)); continue; }
    const a = T[k], b = T[(k + 1) % 3], c = T[(k + 2) % 3], far = in3[(k + 2) % 3], x = cut(a, b), y = far ? cut(b, c) : cut(c, a);
    const X = at(out.pos, x), Y = at(out.pos, y), n = ceil(len(sub(Y, X)) / 0.04), N = at(out.nrm, x), rim = [x];
    for (let i = 1; i < n; i++) rim.push(put(mix(X, Y, i / n), N));
    rim.push(y);
    for (let i = 0; i < n; i++) out.tri.push(keep(a), rim[i], rim[i + 1]);
    if (far) out.tri.push(keep(a), y, keep(c));
  }
  return out;
}

// The tea bag (Dan Hirschberg on David Eppstein's Geometry Junkyard, 12 May 1997, for the question how much a bag of two squares can hold): two unit
// squares sealed round their edges and creased at 22.5 degrees. A cube with sides of sqrt 2 - 1 and a pyramid on each of four sides; the
// angles are 180 degrees at the four tips and 360 at the cube's corners: 2222 with a square shape. The line on it is where the squares are sealed.
const BAG = (SQRT2 - 1) / 2, TIP = BAG + sqrt((0.5 / cos(PI / 8)) ** 2 - 2 * BAG * BAG), quarters = (k, [x, y, z]) => [[x, y, z], [-y, x, z], [-x, -y, z], [y, -x, z]][k & 3];
function teaBag() {
  const a = BAG, side = [[a, -a, -a], [a, a, -a], [a, a, a], [a, -a, a]], out = [1, -1].map((s) => [0, 1, 2, 3].map((k) => quarters(s * k, [a, a, s * a])));
  for (let k = 0; k < 4; k++) side.forEach((p, i) => out.push([p, side[(i + 1) % 4], [TIP, 0, 0]].map((q) => quarters(k, q))));
  return out;
}
const sealed = () => { const x = TIP - 0.05, y = (0.05 * BAG) / (TIP - BAG); return [0, 1, 2, 3].map((k) => ({ closed: false, points: [[x, y, 0], [BAG, BAG, 0], [y, x, 0]].map((p) => quarters(k, p)) })); };

// The recycling symbol (Gary Anderson, for the first Earth Day, 1970): a strip of paper, 1 wide, folded over, over and under as its arrows run, and joined: a
// Möbius band. The arrows run clockwise, up on the left, so that the side along the bottom lies in front at both its ends; folded the other way it is the symbol's
// mirror image. It lies in three layers, h apart, flat but for the folds: there it goes round half a cylinder whose axis is at 60 degrees to the strip, and leaves in
// the direction turned by 120. long: how much of a side would be straight if the folds were sharp; a round one lengthens the side across from it by pi r / sqrt 3.
// (As short as it can be the band is a triangle, and no paper band is shorter: Richard Schwartz, 2023.)
function chasingBand() {
  const long = 3, h = 0.3, Q = sqrt(3), rad = [h / 2, h / 2, h], up = [1, 1, -1], way = [1, -1, -3].map((i) => [cos((PI * i) / 3), sin((PI * i) / 3), 0]), charts = [];
  let from = [0, 0, 0], side = 1;                                             // (side: which way the strip's width runs. It turns over at each fold)
  for (let i = 0; i < 3; i++) {
    const o = from, s = side, d = way[i], wide = [d[1] * s, -d[0] * s, 0], axis = add(d, way[(i + 1) % 3]), out = norm(sub(d, mul(axis, dot(d, axis)))), r = rad[i], z = up[i], l = long + (PI * rad[(i + 1) % 3]) / Q;
    const flat = (t, y) => add(o, add(mul(d, (-s * y) / Q + t * (l + (2 * s * y) / Q)), mul(wide, y)));
    const fold = (t, y) => add(add(flat(1, y), mul(axis, (t * PI * r) / Q)), add(mul(out, r * sin(PI * t)), [0, 0, z * r * (1 - cos(PI * t))]));
    charts.push({ name: 'side', f: flat, u: [0, 1], v: [-0.5, 0.5], n: [16, 10] }, { name: 'fold', f: fold, u: [0, 1], v: [-0.5, 0.5], n: [20, 10] });
    from = fold(1, 0); side = -side;
  }
  return charts;
}

// Paper cones (Linda Green, Orbifolds, notes for Math 53 at Chapel Hill: roll a wallpaper up at its turning points until equal points lie on each other, and it
// may look "like a cone with a corner"; Vi Hart, OrbiFold and Cut, Bridges 2013, curls paper so for the turns about one point). A regular polygon
// is rolled up round its own middle, `times` over, until it lies on itself. The middle is the tip; its edge is the rim, a mirror, with the corners that
// are left: a square four times round has one of 90 degrees (4∗2), a triangle three times round one of 60 (3∗3), a square twice round two of 90 (2∗22). This last
// is how a square of filter paper, folded in four and opened, stands in a funnel.
function rolled(sides, times, k) {
  const n = 144 * k, rows = 8, slope = 1 / times, high = sqrt(1 - slope * slope), wide = PI / sides, pos = [], nrm = [], tri = [], weld = [];
  for (let i = 0; i <= n; i++) {
    // (th: from the middle of a side, as far as its corners. There the points stand ten times as close, and the corner is rounded by a hair: the rail along the rim is thicker than that)
    const at = (i * sides) / times / n, side = min(floor(at), sides / times - 1), x = 2 * (at - side) - 1, th = wide * (x + (0.9 * sin(PI * x)) / PI);
    const c = cos(th), b = cos(2 * wide - abs(th)), far = 2 / (c + b + hypot(c - b, 0.015)), a = times * (2 * wide * side + th);
    for (let j = 0; j <= rows; j++) {
      const r = (far * j) / rows, v = weld.length, w = v - rows - 1;
      pos.push(r * slope * cos(a), r * slope * sin(a), r * high); nrm.push(high * cos(a), high * sin(a), -slope); weld.push(!j ? 0 : i === n ? j : v);
      if (i && j) tri.push(v, w, w - 1, v - 1, v, w - 1);
    }
  }
  return { pos, nrm, tri, weld };
}

// ---------------------------------------------------------------------------------------------------------------
// Balls. Each is given by its seams alone, as lines of points of the unit sphere.

/** The way from a to b along a great circle, in n steps. */
const straight = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => norm(mix(a, b, i / n)));
/** A line of points taken again, in n steps: even ones where it is straight, and closer together where it bends. */
function even(P, n) {
  const at = [0], way = (i) => norm(sub(P[i], P[i - 1]));
  for (let i = 1; i < P.length; i++) at.push(at[i - 1] + len(sub(P[i], P[i - 1])) + (i > 1 ? 0.25 * len(sub(way(i), way(i - 1))) : 0));
  let q = 0;
  return Array.from({ length: n + 1 }, (_, i) => { const s = (at[P.length - 1] * i) / n; while (q < P.length - 2 && at[q + 1] < s) q++; return norm(mix(P[q], P[q + 1], (s - at[q]) / (at[q + 1] - at[q]))); });
}
/** Every edge of the solid with corners V (two of them are neighbours where their cosine is `near`), bent: bend(t), t from -1 to 1, is where it goes, along the edge and to its left, as angles about its middle. */
function bent(V, near, n, bend) {
  const wave = even(Array.from({ length: 201 }, (_, i) => { const [x, y] = bend(i / 100 - 1), r = hypot(x, y) || 1e-9; return [(sin(r) * x) / r, (sin(r) * y) / r, cos(r)]; }), n), out = [];
  V.forEach((a, i) => V.forEach((b, j) => {
    if (i >= j || abs(dot(a, b) - near) > 1e-6) return;
    const m = norm(add(a, b)), e = norm(sub(b, a)), l = cross(m, e);
    out.push(wave.map(([x, y, z], q) => (q === 0 ? a : q === n ? b : add(mul(m, z), add(mul(e, x), mul(l, y))))));
  }));
  return out;
}
const TETRA = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]].map(norm), CUBE = [1, -1].flatMap((x) => [1, -1].flatMap((y) => [1, -1].map((z) => norm([x, y, z]))));

/**
 * A ball grooved along its seams: each from corner to corner, or one that closes. A panel's edge turns down to the seam in a quarter of an ellipse, `wide` by `deep`.
 * Either side of a seam is a strip of rows at fixed distances from it, so that the groove is even wherever the seam goes. The rest is a round mesh, cut off just short of the strips and joined to them.
 */
function grooved(seams, { wide, deep }, k) {
  const pos = [], nrm = [], tri = [], weld = [], J = round(6 * k), W = J + 1, REACH = wide + 0.02;
  const put = (x, y, z, r, a, b, c) => { pos.push(r * x, r * y, r * z); nrm.push(a, b, c); return weld.push(weld.length) - 1; };
  // (one step up the wall for what lies under the thread, and the rest of them for the shoulder: it is seen from the side where a groove crosses the ball's outline)
  const rows = Array.from({ length: W }, (_, j) => { const a = j && (PI / 2) * (0.28 + (0.72 * (j - 1)) / (J - 1)), d = wide * (1 - cos(a)), u = wide * sin(a), v = deep * cos(a), h = hypot(u, v); return { c: cos(d), s: sin(d), r: 1 - deep * (1 - sin(a)), up: u / h, lean: v / h }; });
  // each seam twice, once each way: the panel to the left of it is its own
  const all = seams.flatMap((L) => [L, L.slice().reverse()]).map((L) => {
    const n = L.length - 1, loop = dot(L[0], L[n]) > 1 - 1e-12, way = L.map((p, i) => { const a = i ? L[i - 1] : loop ? L[n - 1] : p, b = i < n ? L[i + 1] : loop ? L[1] : p, t = sub(b, a); return norm(sub(t, mul(p, dot(t, p)))); });
    return { L, way, P: Float64Array.from(L.flat()), T: Float64Array.from(way.flat()), n, loop, m: 2 * round((k * n) / 2), trim: rows.map(() => [0, 0]) };
  });
  /** The point of a row beside the seam h, x of its steps along it, into o: the point, the way on, and the way down to the seam. */
  const beside = ({ P, T, n }, x, { c, s }, o) => {
    const i = 3 * clamp(floor(x), 0, n - 1), f = x - i / 3, e = 1 - f;
    let bx = e * P[i] + f * P[i + 3], by = e * P[i + 1] + f * P[i + 4], bz = e * P[i + 2] + f * P[i + 5], tx = e * T[i] + f * T[i + 3], ty = e * T[i + 1] + f * T[i + 4], tz = e * T[i + 2] + f * T[i + 5];
    const l = 1 / sqrt(bx * bx + by * by + bz * bz), q = 1 / sqrt(tx * tx + ty * ty + tz * tz);
    bx *= l; by *= l; bz *= l; tx *= q; ty *= q; tz *= q;
    const vx = by * tz - bz * ty, vy = bz * tx - bx * tz, vz = bx * ty - by * tx;
    o[0] = c * bx + s * vx; o[1] = c * by + s * vy; o[2] = c * bz + s * vz; o[3] = tx; o[4] = ty; o[5] = tz; o[6] = s * bx - c * vx; o[7] = s * by - c * vy; o[8] = s * bz - c * vz;
  };
  const A = new Float64Array(9), B = new Float64Array(9);
  // from seam to seam round a panel: at a corner on along the next one clockwise. There each row ends where it meets the same row of the other seam
  all.forEach((h, i) => { h.twin = all[i ^ 1]; if (h.loop) h.next = h.last = h; });
  for (const h of all) {
    if (h.loop) continue;
    const c = h.L[h.n], back = mul(h.way[h.n], -1), y = cross(c, back);
    let turn = TAU + 1;
    for (const g of all) if (g !== h.twin && dot(g.L[0], c) > 1 - 1e-12) { const a = atan2(dot(g.way[0], y), dot(g.way[0], back)), q = a < -1e-6 ? -a : TAU - a; if (q < turn) { turn = q; h.next = g; } }
    const g = h.next, p = len(sub(c, h.L[h.n - 1])), q = len(sub(g.L[1], c));   // (p, q: how long their steps are there)
    g.last = h;
    if (abs(turn - PI) > 1e-3) rows.forEach((row, j) => {
      let x = row.s / row.c / tan(turn / 2) / p, z = (x * p) / q;
      for (let i = 0, far = 1; i < 8 && far > 1e-7; i++) {
        beside(h, h.n - x, row, A); beside(g, z, row, B);
        const ex = A[0] - B[0], ey = A[1] - B[1], ez = A[2] - B[2], w = A[3] * B[3] + A[4] * B[4] + A[5] * B[5], a = ex * A[3] + ey * A[4] + ez * A[5], b = ex * B[3] + ey * B[4] + ez * B[5];
        x += (a - w * b) / (1 - w * w) / p; z += (b - w * a) / (1 - w * w) / q; far = abs(a) + abs(b);
      }
      h.trim[j][1] = x; g.trim[j][0] = z;
    });
  }
  // the grooves. (Points of the seam are there once for each side: the light changes at once from the one wall to the other)
  for (const h of all) {
    h.base = weld.length;
    for (let i = 0; i < h.m; i++) for (let j = 0; j < W; j++) {
      const row = rows[j], [from, till] = h.trim[j], { up, lean } = row;
      beside(h, from + ((h.n - from - till) * i) / h.m, row, A);
      let a = up * A[0] + lean * A[6], b = up * A[1] + lean * A[7], c = up * A[2] + lean * A[8];
      if (i === 0 && !h.loop) { beside(h.last, h.last.n - h.last.trim[j][1], row, B); a += up * B[0] + lean * B[6]; b += up * B[1] + lean * B[7]; c += up * B[2] + lean * B[8]; const l = hypot(a, b, c); a /= l; b /= l; c /= l; }
      put(A[0], A[1], A[2], row.r, a, b, c);
    }
  }
  for (const h of all) {
    for (let i = 0; i < h.m; i++) {
      const a = h.base + i * W, b = i < h.m - 1 ? a + W : h.next.base;
      for (let j = 0; j < J; j++) tri.push(a + j, b + j, b + j + 1, a + j, b + j + 1, a + j + 1);
      if (i || h.loop) weld[a] = min(a, h.twin.base + ((h.m - i) % h.m) * W);
    }
    if (!h.loop) for (let g = h.twin.next; g !== h; g = g.twin.next) weld[h.base] = min(weld[h.base], g.base);
  }
  // the round mesh: an icosahedron, each face in four, five times over (after four the ball's outline had corners on a large screen); what is left of it is what lies farther than REACH from every seam
  const G = (1 + sqrt(5)) / 2, U = [], over = [], S = Float64Array.from(seams.flat(2)), key = (a, b) => (a < b ? a * 1e5 + b : b * 1e5 + a), u = (v) => [U[3 * v], U[3 * v + 1], U[3 * v + 2]];
  const point = (x, y, z) => {
    const l = 1 / sqrt(x * x + y * y + z * z); let c = -1;
    x *= l; y *= l; z *= l; U.push(x, y, z);
    for (let i = 0; i < S.length; i += 3) { const d = x * S[i] + y * S[i + 1] + z * S[i + 2]; if (d > c) c = d; }
    return over.push(acos(min(1, c)) - REACH) - 1;
  };
  for (const a of [1, -1]) for (const b of [G, -G]) { point(0, a, b); point(a, b, 0); point(b, 0, a); }
  let T = [];
  for (let a = 0; a < 12; a++) for (let b = a + 1; b < 12; b++) for (let c = b + 1; c < 12; c++) if (min(dot(u(a), u(b)), dot(u(b), u(c)), dot(u(c), u(a))) > 0.4) T.push(a, ...(dot(cross(u(a), u(b)), u(c)) > 0 ? [b, c] : [c, b]));
  for (let r = 0; r < (k < 1 ? 4 : 5); r++) {
    const mid = new Map(), out = [], half = (a, b) => { const q = key(a, b); let v = mid.get(q); if (v === undefined) mid.set(q, v = point(U[3 * a] + U[3 * b], U[3 * a + 1] + U[3 * b + 1], U[3 * a + 2] + U[3 * b + 2])); return v; };
    for (let i = 0; i < T.length; i += 3) { const a = T[i], b = T[i + 1], c = T[i + 2], x = half(a, b), y = half(b, c), z = half(c, a); out.push(a, x, z, x, b, y, z, y, c, x, y, z); }
    T = out;
  }
  const made = new Map(), edge = new Map(), keep = (q, p) => { let v = made.get(q); if (v === undefined) { const [x, y, z] = p(); made.set(q, v = put(x, y, z, 1, x, y, z)); } return v; };
  const whole = (v) => keep(v, () => u(v)), cut = (a, b) => keep(-key(a, b), () => norm(mix(u(a), u(b), over[a] / (over[a] - over[b]))));
  for (let i = 0; i < T.length; i += 3) {
    const q = over[T[i]] > 0, r = over[T[i + 1]] > 0, s = over[T[i + 2]] > 0, o = q && !r ? 0 : r && !s ? 1 : s && !q ? 2 : -1;
    if (o < 0) { if (q) tri.push(whole(T[i]), whole(T[i + 1]), whole(T[i + 2])); continue; }
    const a = T[i + o], b = T[i + ((o + 1) % 3)], c = T[i + ((o + 2) % 3)], x = cut(a, b), y = over[c] > 0 ? cut(b, c) : cut(c, a);
    tri.push(whole(a), x, y); edge.set(x, y);
    if (over[c] > 0) tri.push(whole(a), y, whole(c));
  }
  // round each panel, what is left of the round mesh is joined to the last row of the groove: from point to point along both, always over the shorter way across
  const apart = (a, b) => (pos[3 * a] - pos[3 * b]) ** 2 + (pos[3 * a + 1] - pos[3 * b + 1]) ** 2 + (pos[3 * a + 2] - pos[3 * b + 2]) ** 2, done = new Set(), inner = [];
  for (const v of edge.keys()) if (!done.has(v)) { const ring = []; for (let q = v; !done.has(q); q = edge.get(q)) { done.add(q); ring.push(q); } inner.push(ring); }
  for (const h of all) {
    if (done.has(h)) continue;
    const row = [];
    for (let g = h; !done.has(g); g = g.next) { done.add(g); for (let i = 0; i < g.m; i++) row.push(g.base + i * W + J); }
    let ring = null, from = 0, best = Infinity;
    for (const q of inner) for (let i = 0; i < q.length; i++) { const d = apart(q[i], row[0]); if (d < best) { best = d; ring = q; from = i; } }
    const n = row.length, m = ring.length, a = (i) => row[i % n], b = (j) => ring[(from + j) % m];
    for (let i = 0, j = 0; i < n || j < m;) if (j === m || (i < n && apart(a(i + 1), b(j)) < apart(a(i), b(j + 1)))) { tri.push(a(i), a(i + 1), b(j)); i++; } else { tri.push(a(i), b(j + 1), b(j)); j++; }
  }
  return { pos, nrm, tri, weld };
}
/** A ball's record: the mesh, and the thread that lies in its grooves. */
function sewn(net, groove) {
  let made = null;
  const seams = () => (made ??= net());
  return {
    closed: true, sides: 2, front: 1, seams: NO_SEAMS, mesh: (k) => grooved(seams(), groove, k),
    lines: () => seams().map((L) => { const closed = dot(L[0], L[L.length - 1]) > 1 - 1e-12; return { closed, points: L.slice(closed ? 1 : 0).map((p) => mul(p, 1 - 0.62 * groove.deep)) }; }),
  };
}

// The soccer ball of 1970 (Eigil Nielsen's 32 panels, Select Sport, 1962; the Telstar of the World Cup in Mexico): the truncated icosahedron. Every
// edge of an icosahedron is cut at its thirds, and round each of its corners the cuts are joined to a pentagon. ∗532.
function soccerSeams() {
  const g = (1 + sqrt(5)) / 2, V = [1, -1].flatMap((a) => [g, -g].flatMap((b) => [[0, a, b], [a, b, 0], [b, 0, a]])), out = [], near = (a, b) => a !== b && dot(a, b) > 1, cut = (a, b) => norm(mix(a, b, 1 / 3));
  V.forEach((a, i) => V.forEach((b, j) => {
    if (!near(a, b)) return;
    if (i < j) out.push(straight(cut(a, b), cut(b, a), 8));
    V.forEach((c, l) => { if (l > j && near(a, c) && near(b, c)) out.push(straight(cut(a, b), cut(a, c), 8)); });
  }));
  return out;
}

// The volleyball: a cube blown up, each face cut into three strips, which run crosswise from one face to the next (Paul Bourke, Geometry of sports balls. He
// cuts the flat face in thirds; here the cuts are at equal angles, so that all 18 strips are 30 degrees wide). That spoils the cube's quarter turns and its
// slanting mirrors; three mirrors at right angles are left, and eight threefold points: 3∗2.
function volleySeams() {
  const out = [], q = tan(PI / 12), at = [-1, -q, q, 1];
  for (let k = 0; k < 3; k++) for (const s of [1, -1]) {
    const on = (x, y) => { const p = [0, 0, 0]; p[k] = s; p[(k + 1) % 3] = x; p[(k + 2) % 3] = y; return norm(p); };
    for (const y of [-q, q]) out.push(straight(on(-1, y), on(1, y), 28));
    for (const x of [-1, 1]) for (let i = 0; i < 3; i++) out.push(straight(on(x, at[i]), on(x, at[i + 1]), 10));
  }
  return out;
}

// The tennis ball: the curve x = a cos t + b cos 3t, y = a sin t - b sin 3t, z = 2 sqrt(ab) sin 2t with a = 3b (Robert Ferréol, mathcurve.com: near to
// the real one). It bends the other way four times, as every curve that halves the ball must at the least: Arnold's tennis ball theorem, 1994. 2∗2.
const tennisSeams = () => [even(Array.from({ length: 721 }, (_, i) => { const t = (TAU * i) / 720; return [0.75 * cos(t) + 0.25 * cos(3 * t), 0.75 * sin(t) - 0.25 * sin(3 * t), sqrt(0.75) * sin(2 * t)]; }), 200)];

// The balls of two World Cups: a tetrahedron (the Trionda, 2026) and a cube (the Brazuca, 2014), each edge a wave that a half turn about its middle carries to itself. The mirrors are
// gone and the turns are left: 332 and 432. We found no drawing of the seams by their maker. The numbers are fitted to photographs, two of each ball (Wikimedia Commons), and miss the seams in them
// by 0.01 to 0.02 of a radian in the mean. The Brazuca's then come to 3.37 m on a ball of 69 cm round, and Hong and Asai measured 3.32 (Scientific Reports 4, 5068, 2014).
const triondaSeams = () => bent(TETRA, -1 / 3, 104, (t) => [acos(sqrt(1 / 3)) * t - 0.51 * sin(PI * t) - 0.108 * sin(TAU * t), -0.589 * sin(PI * t) + 0.163 * sin(TAU * t)]);
const brazucaSeams = () => bent(CUBE, 1 / 3, 64, (t) => [acos(sqrt(2 / 3)) * t - 0.044 * sin(TAU * t), -0.516 * sin(PI * t) - 0.088 * sin(TAU * t)]);

// ---------------------------------------------------------------------------------------------------------------

export const PAPER = {
  kaleidocycle: { id: 'kaleidocycle', closed: true, sides: 2, mesh: () => solidMesh(kaleidocycle(), { round: 0.016 }), front: 1, eye: { az: 45, el: 68 }, seams: NO_SEAMS, lines: hinged },
  tetra_pak: { id: 'tetra_pak', closed: true, sides: 2, mesh: () => solidMesh(carton(), { round: 0.008 }), front: 1, eye: { az: -25, el: 26 }, seams: NO_SEAMS, lines: () => presses(2) },
  tea_bag: { id: 'tea_bag', closed: true, sides: 2, mesh: () => solidMesh(teaBag(), { round: 0.014 }), front: 1, eye: { az: -14, el: 42 }, seams: NO_SEAMS, lines: sealed },
  recycling_symbol: { id: 'recycling_symbol', closed: false, sides: 1, charts: chasingBand, front: 1, eye: { az: 0, el: 60 } },
  cone_442: { id: 'cone_442', closed: false, sides: 2, mesh: (k) => rolled(4, 4, k), front: 1, eye: { az: 55, el: 18 } },
  cone_333: { id: 'cone_333', closed: false, sides: 2, mesh: (k) => rolled(3, 3, k), front: 1, eye: { az: 40, el: 8 } },
  cone_2222: { id: 'cone_2222', closed: false, sides: 2, mesh: (k) => rolled(4, 2, k), front: 1, eye: { az: 105, el: 14 } },
  open_carton: { id: 'open_carton', closed: false, sides: 2, mesh: openCarton, front: 1, eye: { az: -30, el: 26 }, lines: () => presses(1) },
  soccer_ball: { id: 'soccer_ball', ...sewn(soccerSeams, { wide: 0.075, deep: 0.045 }), eye: { az: 24, el: 50 } },
  volleyball: { id: 'volleyball', ...sewn(volleySeams, { wide: 0.075, deep: 0.045 }), eye: { az: 30, el: 26 } },
  tennis_ball: { id: 'tennis_ball', ...sewn(tennisSeams, { wide: 0.09, deep: 0.05 }), eye: { az: 24, el: 86 } },
  trionda: { id: 'trionda', ...sewn(triondaSeams, { wide: 0.075, deep: 0.045 }), eye: { az: -45, el: 35 } },
  brazuca: { id: 'brazuca', ...sewn(brazucaSeams, { wide: 0.06, deep: 0.04 }), eye: { az: 14, el: 16 } },
};
