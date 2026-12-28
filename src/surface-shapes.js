// surface-shapes.js: the known drawings of a surface, each as charts (pure: no page, no GL).
//
// His ask, Sat 12 Dec 2026, 21:33: "a button in the surface view which links to other surfaces, which, if it's a famous
// surface ... tries to give me a choice among other known representations. So for instance, the strange surface, that
// twice-holed torus, it should give me a surface visualization from Conway's book ... And for the X orbifold, the
// projective plane, it should use the [Boy's] surface there." And Sun 13 Dec, 08:44: "additional surface views and then
// keep filling them out."
//
// Only shapes are written down here: where the paper is. Which surface a drawing is a drawing of (how many handles,
// cross-caps and rims it has) is counted on its welded mesh (surface-mesh.js, kindOf), never typed in:
// test/surface-views.test.js holds every drawing to the surface it is listed under (surface-views.js).
//
// A drawing: { id, closed, sides, charts(), front, eye, seams }
//   closed    a closed surface: it has no rim, and is seen from its outside alone. So it is drawn in the one colour of
//             the figure's outside, and where it passes through itself a red line says so (surface-mesh.js,
//             crossingsOf; `seams`, where the lines are known exactly).
//   sides     2: a sheet with two sides. One with rims is drawn in the figure's two colours, its outside and its
//             inside. 1: a one-sided sheet has no two colours to keep apart, and is drawn in one, as the figure's own
//             Möbius band is. (Typed in, and held to what is counted: the test.)
//   charts()  [{ f(u, v) -> [x, y, z], u: [from, to], v: [from, to], n: [cells along u, cells along v],
//                wrapU, wrapV   the chart closes on itself that way: f(to, v) = f(from, v)
//                pole0          the whole line v = from is one point
//                across1        the line v = to is glued to itself by half a turn of u: f(u + half, to) = f(u, to),
//                               the rim of a cross-cap (n[0] even)
//                left(u, v)     how much of the sheet is left to see there (1 all): an end that runs on for ever fades
//                turnU          u closes on itself with v turned over: f(to, v) = f(from, PI - v), a Klein bottle's
//                               tube (v from 0 round to 2 PI, n[1] even) }]
//             World units; +z is up. A chart is defined a little beyond its patch as well (the normals are taken from it).
//   ends      its rims are no edges but where an end that runs on for ever is cut off: no red rail
//   front     +1: chart 0 shows the figure's outside where du x dv points (a two-sided drawing with rims)
//   eye       { az, el }, degrees: where it is best seen from, in its own axes: el above the plane of x and y, az
//             round z from the side of -y towards +x. The stage's eye has its own home, so the mesh is turned to
//             show this side to it (surface-mesh.js): Reset view comes back to it, and an address's eye means the same.

import { add3 as add, sub3 as sub, scale3 as mul, mix3 as mix, dot3 as dot, cross3 as cross, norm3 as norm, mod, smoothstep } from './gl-math.js';

const TAU = 2 * Math.PI, DEG = Math.PI / 180;
/** 0 to 1 with no speed and no turn at either end (a strip's half twist begins and ends flat). */
const smoother = (t) => { const x = Math.max(0, Math.min(1, t)); return x * x * x * (x * (6 * x - 15) + 10); };
const NO_SEAMS = () => [];
/** How much is left of an end that runs on for ever, `v` of the way in from where it is cut off (a chart's own number). */
const endLeft = (v) => smoothstep(0, 0.5, v);

// ---------------------------------------------------------------------------------------------------------------
// The projective plane.

// Boy's surface, as Bryant and Kusner gave it (Kusner, "Conformal geometry and complete minimal surfaces", 1987): the
// unit disc of the complex plane, each point of its rim one with the point opposite, laid in space with no pinch
// point. It passes through itself along three loops that meet in one point, on its axis of three-fold symmetry. Here
// the axis is z, the point of the three loops is below and the smooth cap (the disc's middle) on top.
const SQRT5 = Math.sqrt(5), BOY_SCALE = 0.58, BOY_LIFT = 0.56;
function boyAt(th, r) {
  const x = r * Math.cos(th), y = r * Math.sin(th);
  // powers of w = x + iy
  const x2 = x * x - y * y, y2 = 2 * x * y, x3 = x2 * x - y2 * y, y3 = x2 * y + y2 * x, x4 = x2 * x2 - y2 * y2, y4 = 2 * x2 * y2, x6 = x3 * x3 - y3 * y3, y6 = 2 * x3 * y3;
  const dr = x6 + SQRT5 * x3 - 1, di = y6 + SQRT5 * y3, dd = dr * dr + di * di || 1e-300;
  // (a / d for a = w (1 - w^4), w (1 + w^4), 1 + w^6)
  const ar = x - (x * x4 - y * y4), ai = y - (x * y4 + y * x4), br = x + (x * x4 - y * y4), bi = y + (x * y4 + y * x4), cr = 1 + x6, ci = y6;
  const g1 = -1.5 * ((ai * dr - ar * di) / dd), g2 = -1.5 * ((br * dr + bi * di) / dd), g3 = (ci * dr - cr * di) / dd - 0.5;
  const g = g1 * g1 + g2 * g2 + g3 * g3 || 1e-300;
  return [(BOY_SCALE * g1) / g, (BOY_SCALE * g2) / g, -(BOY_SCALE * g3) / g - BOY_LIFT];
}
// The disc's lines of one angle lie five times as far apart on the surface's three lobes as between them. So the
// chart turns as it goes out, and more of its lines run over the lobes (BOY_LOBE: where they lie farthest apart).
// On the rim it does not turn: there each line is glued to the one opposite.
const BOY_LOBE = 100 * DEG, BOY_TURN = 0.5;
const boyChart = (t, r) => boyAt(t - ((BOY_TURN * (1 - r ** 8)) / 3) * Math.sin(3 * (t - BOY_LOBE)), r);
function boy() {
  return [{ name: 'disc', f: boyChart, u: [0, TAU], v: [0, 1], n: [192, 64], wrapU: true, pole0: true, across1: true }];
}

// The Roman surface (Steiner, 1844): the sphere's point (x, y, z) sent to (yz, xz, xy), which opposite points share.
// Three lines of it lie along the axes, each ending in two pinch points, and meet in the middle. The chart is half the
// sphere, round the direction (1, 1, 1): the middle of one of its four lobes, away from every line.
const ROMAN_SCALE = 1.1, ROMAN_UP = [1 / Math.sqrt(3), 1 / Math.sqrt(3), 1 / Math.sqrt(3)], ROMAN_E1 = [1 / Math.sqrt(2), -1 / Math.sqrt(2), 0], ROMAN_E2 = [1 / Math.sqrt(6), 1 / Math.sqrt(6), -2 / Math.sqrt(6)];
function romanAt(al, ps) {
  const c = Math.cos(ps), s = Math.sin(ps), ca = Math.cos(al), sa = Math.sin(al);
  const x = c * ROMAN_UP[0] + s * (ca * ROMAN_E1[0] + sa * ROMAN_E2[0]), y = c * ROMAN_UP[1] + s * (ca * ROMAN_E1[1] + sa * ROMAN_E2[1]), z = c * ROMAN_UP[2] + s * (ca * ROMAN_E1[2] + sa * ROMAN_E2[2]);
  return [2 * ROMAN_SCALE * y * z, 2 * ROMAN_SCALE * x * z, 2 * ROMAN_SCALE * x * y];
}
function roman() {
  return [{ name: 'half sphere', f: romanAt, u: [0, TAU], v: [0, Math.PI / 2], n: [168, 56], wrapU: true, pole0: true, across1: true }];
}
/** Its three lines, exactly: along each axis, from one pinch point to the other. */
const romanSeams = () => [0, 1, 2].map((k) => ({ closed: false, points: [-1, -0.5, 0, 0.5, 1].map((t) => { const p = [0, 0, 0]; p[k] = t * ROMAN_SCALE; return p; }) }));

// ---------------------------------------------------------------------------------------------------------------
// The seven surfaces of "The Symmetries of Things", pp. 104-106, as his page Classification of Surfaces draws them
// (its examples/surfaces.js: the same numbers, so that the two pages show the same paper).

// Disc.
const diskAt = (th, r) => [r * Math.cos(th), r * Math.sin(th), 0];
function disk() { return [{ name: 'disc', f: diskAt, u: [0, TAU], v: [0, 1], n: [96, 10], wrapU: true, pole0: true }]; }

// Annulus, as the book draws it: a short wide band, like a ring for a finger.
const BAND_R = 1, BAND_W = 0.3;
function annulus() { return [{ name: 'band', f: (u, w) => [BAND_R * Math.cos(u), BAND_R * Math.sin(u), w], u: [0, TAU], v: [-BAND_W, BAND_W], n: [120, 8], wrapU: true }]; }

// Torus.
export const TORUS_R = 0.82, TORUS_r = 0.38;
function torus() {
  const f = (u, v) => { const d = TORUS_R + TORUS_r * Math.cos(v); return [d * Math.cos(u), d * Math.sin(u), TORUS_r * Math.sin(v)]; };
  return [{ name: 'torus', f, u: [0, TAU], v: [0, TAU], n: [120, 56], wrapU: true, wrapV: true }];
}

// Möbius band: the same ring as the annulus, with a half twist on its left. Going once round turns the band's cross
// direction over, so f(u + 2 pi, w) = f(u, -w): the chart closes on itself reversed, and its two ends are its seam.
const TWIST_FROM = 95 * DEG, TWIST_SPAN = 170 * DEG, BAND_FROM = -112.5 * DEG;
function mobius() {
  const f = (u, w) => {
    const x = u - TWIST_FROM, k = Math.floor(x / TAU), th = Math.PI / 2 + Math.PI * (k + smoother((x - k * TAU) / TWIST_SPAN));
    const d = BAND_R + w * Math.cos(th);
    return [d * Math.cos(u), d * Math.sin(u), w * Math.sin(th)];
  };
  return [{ name: 'band', f, u: [BAND_FROM, BAND_FROM + TAU], v: [-BAND_W, BAND_W], n: [160, 8] }];
}

// Klein bottle, the classic one: a tube of circles. Station k says where a circle's centre is (x, z in the plane of
// the picture) and its radius; a Catmull-Rom spline runs through the stations. Up the body (0-3), over the neck
// (4-7), in through the wall (8-10), down inside (11-12), and round the lip (13) back to station 0, where the tube
// arrives from the inside: its circles have turned by half a turn on the way, so f(t + n, v) = f(t, pi - v).
const KLEIN = [
  [0, 0, 0.5], [0, 0.5, 0.6], [0, 1, 0.47], [0, 1.45, 0.25], [0.12, 1.87, 0.21], [0.5, 2.13, 0.2], [0.9, 1.85, 0.2],
  [1.01, 1.4, 0.2], [0.87, 0.98, 0.2], [0.5, 0.7, 0.205], [0.16, 0.46, 0.215], [0, 0.2, 0.24], [0, 0, 0.27], [0, -0.115, 0.385],
];
const KLEIN_SCALE = 0.86, KLEIN_SHIFT = [-0.3, 0, -1.08];
function kleinChart() {
  const n = KLEIN.length, st = (k) => KLEIN[mod(k, n)];
  // the direction each circle faces, as an angle in the picture plane: along the centre line, except on the lip,
  // where the centre only dips and comes back while the circle keeps facing down and grows
  const dir = [];
  for (let k = 0; k < n; k++) {
    let a = k >= 12 ? -Math.PI / 2 : Math.atan2(st(k + 1)[1] - st(k - 1)[1], st(k + 1)[0] - st(k - 1)[0]);
    if (k > 0) while (a - dir[k - 1] > Math.PI) a -= TAU;
    if (k > 0) while (a - dir[k - 1] < -Math.PI) a += TAU;
    dir.push(a);
  }
  const ang = (k) => dir[mod(k, n)] - Math.PI * Math.floor(k / n);        // half a turn less per lap
  const spline = (p0, p1, p2, p3, u) => 0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (3 * p1 - p0 - 3 * p2 + p3) * u * u * u);
  const f = (t, v) => {
    const k = Math.floor(t), u = t - k, at = (c) => spline(st(k - 1)[c], st(k)[c], st(k + 1)[c], st(k + 2)[c], u);
    const x = at(0), z = at(1), rad = at(2), al = spline(ang(k - 1), ang(k), ang(k + 1), ang(k + 2), u);
    const c = rad * Math.cos(v), s = rad * Math.sin(v);                    // the circle: c along its in-plane normal, s toward the eye
    return [KLEIN_SCALE * (x + c * Math.sin(al) + KLEIN_SHIFT[0]), KLEIN_SCALE * -s, KLEIN_SCALE * (z - c * Math.cos(al) + KLEIN_SHIFT[2])];
  };
  return { f, n };
}
function klein() {
  const { f, n } = kleinChart();
  return [{ name: 'tube', f, u: [0, n], v: [0, TAU], n: [n * 14, 48], wrapV: true, turnU: true }];
}

// "This strange-looking surface" (p. 106): an oval with two holes side by side, and a half twist in the strip of
// paper between them. Laid flat it would be an oval with two round holes; the twist joins their rims into one
// figure-eight. Charts: the oval round both holes (six pieces, cut straight across the strip's two ends), the strip.
const OVAL = [1.3, 0.97], LOBE = { c: 0.47, p: 0.33, q: 0.42, cut: 55 * DEG }, OVAL_BETA = 21 * DEG, PER_PIECE = 16;
function punched() {
  const { c, p, q, cut } = LOBE, xc = c - p * Math.cos(cut), yc = q * Math.sin(cut);
  const right = (ph) => [c + p * Math.cos(ph), q * Math.sin(ph), 0], left = (ph) => [-c + p * Math.cos(ph), q * Math.sin(ph), 0];
  const along = (g, from, to) => (u) => g(from + (to - from) * u), line = (P, Q) => (u) => mix(P, Q, u);
  const inner = [
    along(right, 0, Math.PI - cut), line([xc, yc, 0], [-xc, yc, 0]), along(left, cut, Math.PI),
    along(left, Math.PI, TAU - cut), line([-xc, -yc, 0], [xc, -yc, 0]), along(right, Math.PI + cut, TAU),
  ];
  const outerAt = [0, 90 * DEG - OVAL_BETA, 90 * DEG + OVAL_BETA, Math.PI, 270 * DEG - OVAL_BETA, 270 * DEG + OVAL_BETA, TAU];
  const oval = (b, t) => {
    const bb = mod(b, 6), k = Math.min(5, Math.floor(bb)), u = bb - k, th = outerAt[k] + (outerAt[k + 1] - outerAt[k]) * u;
    return mix(inner[k](u), [OVAL[0] * Math.cos(th), OVAL[1] * Math.sin(th), 0], t);
  };
  const strip = (w, s) => {
    const y = (2 * s - 1) * yc, half = c - p * Math.sqrt(Math.max(0, 1 - (y * y) / (q * q))), th = Math.PI * smoother(s);
    return [w * half * Math.cos(th), y, w * half * Math.sin(th)];
  };
  return [
    { name: 'oval', f: oval, u: [0, 6], v: [0, 1], n: [6 * PER_PIECE, 8], wrapU: true },
    { name: 'strip', f: strip, u: [-1, 1], v: [0, 1], n: [PER_PIECE, 28] },
  ];
}

// "The following strange surface" (p. 104): a round sheet with three holes, and a half twist in each of the three
// strips of paper between neighbouring holes, all three twisted the same way. A hole is an oval bent round the
// centre: at the angle spread * sin(tau) from its axis, at the distance mid + deep * cos(tau). Charts: the outside
// (six pieces: across a strip's outer end, round the outside of a hole, ...), the middle (six slices: a strip's inner
// end, the inside of a hole, ...), and the three strips.
const HOLES = { mid: 0.5, deep: 0.25, spread: 46 * DEG, inner: 140 * DEG }, STRIP_AT = [30 * DEG, 150 * DEG, 270 * DEG];
// A strip's outer end is cut where its two sides (the rims of the two holes beside it) are farthest out along the
// strip, plus a hair: any further round the holes and the strip's chart would fold back over itself.
HOLES.outer = (() => {
  const out = (tau) => (HOLES.mid + HOLES.deep * Math.cos(tau)) * Math.cos(60 * DEG - HOLES.spread * Math.sin(tau));
  let best = 90 * DEG;
  for (let tau = 90 * DEG; tau > 0; tau -= 0.05 * DEG) if (out(tau) > out(best)) best = tau;
  return best + 3 * DEG;
})();
function strange() {
  const H = HOLES, polar = (r, a) => [r * Math.cos(a), r * Math.sin(a), 0];
  const hole = (axis, tau) => polar(H.mid + H.deep * Math.cos(tau), axis + H.spread * Math.sin(tau));
  // one strip end as [across the strip (u = 0 .. 1, a straight cut), round the next hole (u = 0 .. 1)]
  const pieces = (tau, outside) => STRIP_AT.flatMap((at) => {
    const A = hole(at - 60 * DEG, tau), B = hole(at + 60 * DEG, -tau);
    return [(u) => mix(A, B, u), outside ? (u) => hole(at + 60 * DEG, -tau + 2 * tau * u) : (u) => hole(at + 60 * DEG, TAU - tau - (TAU - 2 * tau) * u)];
  });
  const rimOut = pieces(H.outer, true), rimIn = pieces(H.inner, false);
  const piece = (rim, b) => { const bb = mod(b, 6), k = Math.min(5, Math.floor(bb)); return rim[k](bb - k); };
  const outside = (b, t) => { const p = piece(rimOut, b), a = Math.atan2(p[1], p[0]); return mix(p, [Math.cos(a), Math.sin(a), 0], t); };
  const middle = (b, t) => { const p = piece(rimIn, b); return [p[0] * t, p[1] * t, 0]; };
  const strip = (at) => (s, w) => {
    const tau = H.inner + (H.outer - H.inner) * s, rho = H.mid + H.deep * Math.cos(tau), off = 60 * DEG - H.spread * Math.sin(tau);
    const r = rho * Math.cos(off), h = w * rho * Math.sin(off), th = Math.PI * smoother(s), c = Math.cos(at), sn = Math.sin(at);
    return [r * c - h * Math.cos(th) * sn, r * sn + h * Math.cos(th) * c, h * Math.sin(th)];
  };
  return [
    { name: 'outside', f: outside, u: [0, 6], v: [0, 1], n: [6 * PER_PIECE, 6], wrapU: true },
    { name: 'middle', f: middle, u: [0, 6], v: [0, 1], n: [6 * PER_PIECE, 6], wrapU: true, pole0: true },
    ...STRIP_AT.map((at, m) => ({ name: 'strip ' + (m + 1), f: strip(at), u: [0, 1], v: [-1, 1], n: [28, PER_PIECE] })),
  ];
}

// ---------------------------------------------------------------------------------------------------------------
// Additional immersions & historical surface models.

// Classic pinched cross-cap of RP^2: two Whitney-umbrella pinches joined by one red seam, tilted off-axis so the crease sits cleanly across pixels.
const CROSSCAP_C = Math.cos(0.35), CROSSCAP_S = Math.sin(0.35);
const crosscapRot = ([x, y, z]) => [x * CROSSCAP_C + z * CROSSCAP_S, y, -x * CROSSCAP_S + z * CROSSCAP_C];
function crosscap() {
  const f = (u, v) => crosscapRot([0.75 * Math.cos(u) * Math.sin(2 * v), 0.75 * Math.sin(u) * Math.sin(2 * v), Math.cos(v) ** 2 - Math.cos(u) ** 2 * Math.sin(v) ** 2]);
  return [{ name: 'half sphere', f, u: [0, TAU], v: [0, Math.PI / 2], n: [120, 48], wrapU: true, pole0: true, across1: true }];
}
const crosscapSeams = () => [{ closed: false, points: [0, 0.25, 0.5, 0.75, 1].map((t) => crosscapRot([0, 0, -t])) }];

// Figure-8 Klein bottle immersion: a figure-eight loop swept round a circle of radius 2 with a half twist, crossing itself along that circle.
const FIG8_R = 2.0;
function fig8() {
  const f = (u, w) => {
    const v = w - Math.PI / 2, c = Math.cos(u / 2), s = Math.sin(u / 2);
    const rad = FIG8_R + c * Math.sin(v) - s * Math.sin(2 * v);
    return [rad * Math.cos(u), rad * Math.sin(u), s * Math.sin(v) + c * Math.sin(2 * v)];
  };
  return [{ name: 'figure-8', f, u: [0, TAU], v: [0, TAU], n: [160, 64], wrapV: true, turnU: true }];
}
const fig8Seams = () => [{ closed: true, points: Array.from({ length: 120 }, (_, i) => { const a = (TAU * i) / 120; return [FIG8_R * Math.cos(a), FIG8_R * Math.sin(a), 0]; }) }];

// Trefoil-knotted torus (as on the historical-surfaces page).
function knotted() {
  const f = (u, v) => {
    const c = [Math.sin(u) + 2 * Math.sin(2 * u), Math.cos(u) - 2 * Math.cos(2 * u), -Math.sin(3 * u)];
    const t = norm([Math.cos(u) + 4 * Math.cos(2 * u), -Math.sin(u) + 4 * Math.sin(2 * u), -3 * Math.cos(3 * u)]);
    const s = norm(cross(t, [0, 0, 1])), up = cross(s, t), r = 0.62, cv = r * Math.cos(v), sv = r * Math.sin(v);
    return [c[0] + s[0] * cv + up[0] * sv, c[1] + s[1] * cv + up[1] * sv, c[2] + s[2] * cv + up[2] * sv];
  };
  return [{ name: 'knotted', f, u: [0, TAU], v: [0, TAU], n: [240, 48], wrapU: true, wrapV: true }];
}

// Clifford torus rotated in R^4 and stereographically projected to R^3 (Dupin cyclide).
function clifford() {
  const s = Math.SQRT1_2, a = 0.38, ca = Math.cos(a), sa = Math.sin(a);
  const f = (u, v) => {
    const q1 = s * Math.cos(u), q2 = s * Math.sin(u), q3 = s * Math.cos(v), q4 = s * Math.sin(v);
    const x1 = q1 * ca - q4 * sa, x4 = q1 * sa + q4 * ca, d = 1 - x4;
    return [x1 / d, q2 / d, q3 / d];
  };
  return [{ name: 'clifford', f, u: [0, TAU], v: [0, TAU], n: [200, 96], wrapU: true, wrapV: true }];
}

// Halpern–Weaver Sudanese Möbius band in S^3 stereographically projected to R^3, with a circular boundary edge.
function sudanese() {
  const S = Math.SQRT1_2;
  const f = (u, v) => {
    const x1 = Math.sin(v) * Math.cos(u), x2 = Math.sin(v) * Math.sin(u);
    const x3 = Math.cos(v) * Math.cos(u / 2), x4 = Math.cos(v) * Math.sin(u / 2);
    const d = 1 - (-S * x1 + S * x3);
    return [(S * x1 + S * x3) / d, x2 / d, x4 / d];
  };
  return [{ name: 'band', f, u: [0, TAU], v: [0, Math.PI], n: [140, 48] }];
}

// ---------------------------------------------------------------------------------------------------------------
// Convex Platonic / Archimedean polyhedra & Kepler-Poinsot great dodecahedron (flat-faceted multi-chart manifolds).

function polyhedronCharts(faces, steps = 4) {
  return faces.map((pts, fi) => {
    const k = pts.length;
    const c = pts.reduce((a, b) => [a[0] + b[0] / k, a[1] + b[1] / k, a[2] + b[2] / k], [0, 0, 0]);
    const f = (u, v) => {
      const uu = mod(u, k), i = Math.min(k - 1, Math.floor(uu)), t = uu - i;
      return mix(c, mix(pts[i], pts[(i + 1) % k], t), v);
    };
    return { name: 'face-' + fi, f, u: [0, k], v: [0, 1], n: [k * steps, 2], wrapU: true, pole0: true };
  });
}

function icosaVerts() {
  const phi = (1 + Math.sqrt(5)) / 2, raw = [];
  for (const s1 of [-1, 1]) for (const s2 of [-1, 1]) raw.push([0, s1, s2 * phi], [s1, s2 * phi, 0], [s2 * phi, 0, s1]);
  return raw.map(norm);
}
const octaVerts = () => [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const tetraVerts = () => [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]].map(norm);
/** Faces told by the numbers of their corners, as their corners. */
const facesOf = (V, faces) => faces.map((face) => face.map((i) => V[i]));

function icosaFaces() {
  const V = icosaVerts(), faces = [];
  for (let i = 0; i < V.length; i++) for (let j = i + 1; j < V.length; j++) if (dot(V[i], V[j]) > 0.3) {
    for (let k = j + 1; k < V.length; k++) if (dot(V[i], V[k]) > 0.3 && dot(V[j], V[k]) > 0.3) {
      const n = add(add(V[i], V[j]), V[k]);
      faces.push(dot(cross(sub(V[j], V[i]), sub(V[k], V[i])), n) >= 0 ? [V[i], V[j], V[k]] : [V[i], V[k], V[j]]);
    }
  }
  return faces;
}

function ringAround(V, axis, list) {
  const u0 = norm(sub(V[list[0]], mul(axis, dot(V[list[0]], axis)))), w0 = cross(axis, u0);
  return list.slice().sort((a, b) => Math.atan2(dot(sub(V[a], axis), w0), dot(sub(V[a], axis), u0)) - Math.atan2(dot(sub(V[b], axis), w0), dot(sub(V[b], axis), u0))).map((j) => V[j]);
}

function dodecaFaces() {
  const ico = icosaFaces();
  const centers = ico.map(([a, b, c]) => norm(add(add(a, b), c)));
  return icosaVerts().map((v) => {
    const near = [];
    centers.forEach((c, i) => { if (dot(v, c) > 0.72) near.push(i); });
    return ringAround(centers, v, near);
  });
}

function greatDodecaFaces() {
  const V = icosaVerts();
  return V.map((v, i) => {
    const nbrs = [];
    for (let j = 0; j < V.length; j++) if (j !== i && dot(v, V[j]) > 0.3) nbrs.push(j);
    return ringAround(V, v, nbrs);
  });
}

function greatDodecaSeams() {
  const V = icosaVerts(), out = [];
  for (let i = 0; i < V.length; i++) for (let j = i + 1; j < V.length; j++) if (dot(V[i], V[j]) > 0.3) {
    out.push({ closed: false, points: [V[i], mul(add(V[i], V[j]), 0.5), V[j]] });
  }
  return out;
}

function cubeFaces() {
  const V = [];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) V.push([x, y, z]);
  return facesOf(V, [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]);
}

const octaFaces = () => facesOf(octaVerts(), [[0, 2, 4], [2, 1, 4], [1, 3, 4], [3, 0, 4], [2, 0, 5], [1, 2, 5], [3, 1, 5], [0, 3, 5]]);
const tetraFaces = () => facesOf(tetraVerts(), [[0, 1, 2], [0, 3, 1], [0, 2, 3], [1, 3, 2]]);

function truncTetraFaces() {
  const T = tetraVerts();
  const P = (i, j) => mix(T[i], T[j], 1 / 3);
  const faces = [];
  for (let i = 0; i < 4; i++) {
    const others = [0, 1, 2, 3].filter((j) => j !== i);
    const tri = others.map((j) => P(i, j));
    if (dot(cross(sub(tri[1], tri[0]), sub(tri[2], tri[0])), T[i]) < 0) [tri[1], tri[2]] = [tri[2], tri[1]];
    faces.push(tri);
    const [a, b, c] = others;
    const hex = [P(a, b), P(b, a), P(b, c), P(c, b), P(c, a), P(a, c)];
    if (dot(cross(sub(hex[1], hex[0]), sub(hex[2], hex[0])), mul(T[i], -1)) < 0) hex.reverse();
    faces.push(hex);
  }
  return faces;
}

// ---------------------------------------------------------------------------------------------------------------
// Smooth genus-g surfaces from regular degree-3 and degree-4 symmetric graphs (genus 2, 3, 4, 7).

function graphCharts(verts, edges, { rTube = 0.2, Lhub = 0.36, hHub = 0.3, M = 8, K = 14, bulge = 0 } = {}) {
  const vInfo = verts.map((v, vi) => {
    const nV = v.n, uRef = norm(Math.abs(nV[2]) < 0.9 ? cross([0, 0, 1], nV) : cross([1, 0, 0], nV)), vRef = cross(nV, uRef);
    const nbrs = [];
    edges.forEach(([a, b], ei) => {
      if (a !== vi && b !== vi) return;
      const other = a === vi ? b : a, rawDir = v.dirFn ? v.dirFn(ei, other) : norm(sub(verts[other].p, v.p));
      nbrs.push({ ei, other, dir: rawDir, ang: Math.atan2(dot(rawDir, vRef), dot(rawDir, uRef)) });
    });
    nbrs.sort((p, q) => p.ang - q.ang);
    const ports = nbrs.map((nb, k) => {
      const e = nb.dir, b = norm(cross(nV, e)), p = cross(e, b);
      return { ...nb, k, e, b, p, C: add(v.p, mul(e, Lhub)) };
    });
    return { ...v, nV, ports };
  });
  const bez3 = (A, P1, P2, B, t) => {
    const mt = 1 - t, a = mt * mt * mt, b = 3 * mt * mt * t, c = 3 * mt * t * t, d = t * t * t;
    return [a * A[0] + b * P1[0] + c * P2[0] + d * B[0], a * A[1] + b * P1[1] + c * P2[1] + d * B[1], a * A[2] + b * P1[2] + c * P2[2] + d * B[2]];
  };
  const hermite = (P0, T0, P1, T1, s) => {
    const s2 = s * s, s3 = s2 * s, h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
    return [h00 * P0[0] + h10 * T0[0] + h01 * P1[0] + h11 * T1[0], h00 * P0[1] + h10 * T0[1] + h01 * P1[1] + h11 * T1[1], h00 * P0[2] + h10 * T0[2] + h01 * P1[2] + h11 * T1[2]];
  };
  const charts = [];
  for (const vi of vInfo) {
    const d = vi.ports.length, P = vi.ports;
    const saddles = P.map((pk, k) => {
      const qk = P[(k + 1) % d], A = add(pk.C, mul(pk.b, rTube)), B = sub(qk.C, mul(qk.b, rTube));
      const arm = 0.38 * Math.hypot(...sub(B, A)), P1 = sub(A, mul(pk.e, arm)), P2 = sub(B, mul(qk.e, arm));
      return (t) => bez3(A, P1, P2, B, t);
    });
    for (const sgn of [1, -1]) {
      const pole = add(vi.p, mul(vi.nV, sgn * hHub));
      const f = (u, s) => {
        const uu = mod(u, d), k = Math.min(d - 1, Math.floor(uu)), loc = uu - k;
        let Q, T1;
        if (loc <= 0.5) {
          const t = loc * 2, pk = P[k], ang = Math.PI * (1 - t);
          Q = add(pk.C, add(mul(pk.b, rTube * Math.cos(ang)), mul(pk.p, sgn * rTube * Math.sin(ang))));
          T1 = norm(mix(mul(vi.nV, -sgn), pk.e, Math.sin(Math.PI * t)));
        } else {
          Q = saddles[k]((loc - 0.5) * 2);
          T1 = mul(vi.nV, -sgn);
        }
        const dv = sub(Q, pole), horiz = sub(dv, mul(vi.nV, dot(dv, vi.nV))), dlen = Math.hypot(...dv), hl = Math.hypot(...horiz) || 1;
        return hermite(pole, mul(horiz, (1.35 * dlen) / hl), Q, mul(T1, 0.85 * dlen), s);
      };
      charts.push({ name: 'hub', f, u: [0, d], v: [0, 1], n: [d * 2 * M, 10], wrapU: true, pole0: true });
    }
  }
  edges.forEach(([ai, bi], ei) => {
    const va = vInfo[ai], vb = vInfo[bi], pa = va.ports.find((p) => p.ei === ei), pb = vb.ports.find((p) => p.ei === ei);
    const A = pa.C, B = pb.C, dist = Math.hypot(...sub(B, A)), arm = (0.35 + bulge) * dist;
    const P1 = add(A, mul(pa.e, arm)), P2 = add(B, mul(pb.e, arm));
    const tangAt = (s) => {
      const mt = 1 - s;
      return norm([3 * mt * mt * (P1[0] - A[0]) + 6 * mt * s * (P2[0] - P1[0]) + 3 * s * s * (B[0] - P2[0]),
        3 * mt * mt * (P1[1] - A[1]) + 6 * mt * s * (P2[1] - P1[1]) + 3 * s * s * (B[1] - P2[1]),
        3 * mt * mt * (P1[2] - A[2]) + 6 * mt * s * (P2[2] - P1[2]) + 3 * s * s * (B[2] - P2[2])]);
    };
    let uVec = pa.b;
    const frames = [{ u: uVec, v: pa.p }];
    for (let k = 1; k <= K; k++) {
      const t = tangAt(k / K);
      uVec = norm(sub(uVec, mul(t, dot(uVec, t))));
      frames.push({ u: uVec, v: cross(t, uVec) });
    }
    const endU = mul(pb.b, -1), endAngle = Math.atan2(dot(endU, frames[K].v), dot(endU, frames[K].u));
    charts.push({
      name: 'tube-' + ei,
      f: (th, s) => {
        const sc = Math.max(0, Math.min(1, s)), sk = sc * K, k = Math.min(K - 1, Math.floor(sk)), f = sk - k;
        const pt = bez3(A, P1, P2, B, s);
        const fu = norm(mix(frames[k].u, frames[k + 1].u, f)), fv = norm(mix(frames[k].v, frames[k + 1].v, f));
        const ang = th + endAngle * sc;
        return add(pt, add(mul(fu, rTube * Math.cos(ang)), mul(fv, rTube * Math.sin(ang))));
      },
      u: [0, TAU], v: [0, 1], n: [2 * M, K], wrapU: true,
    });
  });
  return charts;
}

function theta2() {
  const V = [
    { p: [0, 0, 0.85], n: [0, 0, 1], dirFn: (ei) => { const a = (TAU * ei) / 3; return norm([0.99 * Math.cos(a), 0.99 * Math.sin(a), -0.14]); } },
    { p: [0, 0, -0.85], n: [0, 0, -1], dirFn: (ei) => { const a = (TAU * ei) / 3; return norm([0.99 * Math.cos(a), 0.99 * Math.sin(a), 0.14]); } },
  ];
  return graphCharts(V, [[0, 1], [0, 1], [0, 1]], { rTube: 0.17, Lhub: 0.30, hHub: 0.21, bulge: 0.22 });
}

function triple3() {
  const R = 1.35;
  const V = [{ p: [0, 0, 0], n: [0, 0, 1], dirFn: (ei) => { const a = (TAU * ei) / 3; return [Math.cos(a), Math.sin(a), 0]; } }];
  for (let k = 0; k < 3; k++) {
    const a = (TAU * k) / 3, p = [R * Math.cos(a), R * Math.sin(a), 0];
    V.push({
      p, n: [0, 0, 1],
      dirFn: (ei) => {
        if (ei < 3) return [-Math.cos(a), -Math.sin(a), 0];
        const side = ei === 3 + k ? 1 : -1;
        const b = a + Math.PI + side * (Math.PI / 3);
        return [Math.cos(b), Math.sin(b), 0];
      },
    });
  }
  return graphCharts(V, [[0, 1], [0, 2], [0, 3], [1, 2], [2, 3], [3, 1]], { rTube: 0.17, Lhub: 0.30, hHub: 0.20, bulge: 0.08 });
}

function tetra3() {
  const V = tetraVerts().map((p) => ({ p, n: p }));
  return graphCharts(V, [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]], { rTube: 0.16, Lhub: 0.32, hHub: 0.21 });
}

function prism4() {
  const V = [];
  for (const z of [0.65, -0.65]) for (let k = 0; k < 3; k++) { const a = (TAU * k) / 3, p = [Math.cos(a), Math.sin(a), z]; V.push({ p, n: norm(p) }); }
  return graphCharts(V, [[0, 1], [1, 2], [2, 0], [3, 4], [4, 5], [5, 3], [0, 3], [1, 4], [2, 5]], { rTube: 0.14, Lhub: 0.28, hHub: 0.18 });
}

function octa7() {
  const V = octaVerts().map((p) => ({ p, n: p }));
  const E = [];
  for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) if (dot(V[i].p, V[j].p) === 0) E.push([i, j]);
  return graphCharts(V, E, { rTube: 0.12, Lhub: 0.26, hHub: 0.16 });
}

// ---------------------------------------------------------------------------------------------------------------
// Cusped minimal & hyperbolic surfaces (open ends as boundary rims).

function sqEdge(u, rx = 0.25, ry = 0.25) {
  const k = mod(u, 4);
  if (k < 1) return [rx, -ry + 2 * ry * k];
  if (k < 2) return [rx - 2 * rx * (k - 1), ry];
  if (k < 3) return [-rx, ry - 2 * ry * (k - 2)];
  return [-rx + 2 * rx * (k - 3), -ry];
}

// Exact closed-form Weierstrass–Enneper Costa minimal surface on the square torus C / (Z + iZ).
const COSTA_Q = Math.exp(-Math.PI);
function theta1Costa(zr, zi) {
  const ur = Math.PI * zr, ui = Math.PI * zi;
  let t0r = 0, t0i = 0, t1r = 0, t1i = 0, t2r = 0, t2i = 0;
  for (let n = 0; n <= 4; n++) {
    const k = 2 * n + 1, w = 2 * (n & 1 ? -1 : 1) * Math.pow(COSTA_Q, (n + 0.5) * (n + 0.5));
    const skr = Math.sin(k * ur), ckr = Math.cos(k * ur), ch = Math.cosh(k * ui), sh = Math.sinh(k * ui);
    const sr = skr * ch, si = ckr * sh, cr = ckr * ch, ci = -skr * sh;
    t0r += w * sr; t0i += w * si; t1r += w * k * cr; t1i += w * k * ci; t2r += -w * k * k * sr; t2i += -w * k * k * si;
  }
  const d0 = t0r * t0r + t0i * t0i || 1e-300;
  const fr = (t1r * t0r + t1i * t0i) / d0, fi = (t1i * t0r - t1r * t0i) / d0;
  const t2r0 = (t2r * t0r + t2i * t0i) / d0, t2i0 = (t2i * t0r - t2r * t0i) / d0;
  return { f: [fr, fi], fp: [t2r0 - (fr * fr - fi * fi), t2i0 - 2 * fr * fi] };
}
const COSTA_C0 = Math.PI * Math.PI * theta1Costa(0.5, 0.5).fp[0];
const COSTA_E1 = -Math.PI * Math.PI * theta1Costa(0.5, 0).fp[0] + COSTA_C0;
const COSTA_C2 = 8 * Math.PI * COSTA_E1 * COSTA_E1, COSTA_Z = Math.sqrt(2 * Math.PI) / 4, COSTA_K = 1 / (16 * COSTA_E1 ** 3);
const costaZeta = (x, y) => { const { f } = theta1Costa(x, y); return [Math.PI * f[0] - COSTA_C0 * x, Math.PI * f[1] - COSTA_C0 * y]; };
function costaAt(x, y) {
  const z0 = costaZeta(x, y), z1 = costaZeta(x - 0.5, y), z3 = costaZeta(x, y - 0.5);
  const i2r = COSTA_K * (-z1[0] + z3[0] - 2 * COSTA_E1 * x), i2i = COSTA_K * (-z1[1] + z3[1] - 2 * COSTA_E1 * y);
  const { fp } = theta1Costa(x, y), p = -Math.PI * Math.PI * fp[0] + COSTA_C0, pi = -Math.PI * Math.PI * fp[1];
  const num2 = (p - COSTA_E1) ** 2 + pi * pi, den2 = (p + COSTA_E1) ** 2 + pi * pi || 1e-300;
  return [0.5 * (-z0[0] - COSTA_C2 * i2r), -0.5 * (-z0[1] + COSTA_C2 * i2i), COSTA_Z * 0.5 * Math.log(num2 / den2)];
}
function costa() {
  const K = 18, NV = 14;
  const tile = (cx, cy, rIn, name, pole0 = false) => ({
    name,
    f: (u, s) => {
      const [ex, ey] = sqEdge(u, 0.25, 0.25), ang = Math.atan2(ey, ex);
      return costaAt(cx + rIn * Math.cos(ang) * (1 - s) + ex * s, cy + rIn * Math.sin(ang) * (1 - s) + ey * s);
    },
    u: [0, 4], v: [0, 1], n: [4 * K, NV], wrapU: true, pole0,
  });
  return [tile(0, 0, 0.155, 'planar'), tile(0.5, 0, 0.065, 'lower'), tile(0, 0.5, 0.065, 'upper'), tile(0.5, 0.5, 0, 'saddle', true)];
}

// Punctured torus (o∞) and twice-punctured torus (o∞∞) with smooth flaring cusp horns.
function torusHorn(u01, v01, holes) {
  const u = u01 * TAU, v = v01 * TAU, R = 0.85, r = 0.38;
  let lift = 0, pinch = 0;
  for (const [hu, hv, rH] of holes) {
    const du = mod(u01 - hu + 0.5, 1) - 0.5, dv = mod(v01 - hv + 0.5, 1) - 0.5;
    const t = Math.max(0, 1 - (Math.hypot(du, dv) - rH) / 0.18), s = t * t * (3 - 2 * t);
    lift += 0.65 * s * s; pinch += 0.14 * s;
  }
  const d = R + (r - pinch) * Math.cos(v), nx = Math.cos(v) * Math.cos(u), ny = Math.cos(v) * Math.sin(u), nz = Math.sin(v);
  return [d * Math.cos(u) + lift * nx, d * Math.sin(u) + lift * ny, (r - pinch) * Math.sin(v) + lift * nz];
}
function torusCusp() {
  return [{
    name: 'torus',
    f: (u, s) => {
      const [ex, ey] = sqEdge(u, 0.5, 0.5), ang = Math.atan2(ey, ex), r0 = 0.075;
      return torusHorn(r0 * Math.cos(ang) * (1 - s) + ex * s, r0 * Math.sin(ang) * (1 - s) + ey * s, [[0, 0, r0]]);
    },
    u: [0, 4], v: [0, 1], n: [96, 24], wrapU: true,
  }];
}
function torus2Cusp() {
  return [0, 0.5].map((cx, i) => ({
    name: 'half-' + i,
    f: (u, s) => {
      const [ex, ey] = sqEdge(u, 0.25, 0.5), ang = Math.atan2(ey, ex), r0 = 0.065;
      return torusHorn(cx + r0 * Math.cos(ang) * (1 - s) + ex * s, r0 * Math.sin(ang) * (1 - s) + ey * s, [[0, 0, r0], [0.5, 0, r0]]);
    },
    u: [0, 4], v: [0, 1], n: [64, 20], wrapU: true,
  }));
}

// Jorge–Meeks 3-noid (∞∞∞): exact Weierstrass–Enneper minimal surface with 3 catenoidal ends.
const JM_W = [0, 1, 2].map((k) => [Math.cos((TAU * k) / 3), Math.sin((TAU * k) / 3)]);
function jm3(xr, xi) {
  let ar = 0, ai = 0, br = 0, bi = 0;
  for (let k = 0; k < 3; k++) {
    const w = JM_W[k], w2r = w[0] * w[0] - w[1] * w[1], w2i = 2 * w[0] * w[1];
    const dx = xr - w[0], dy = xi - w[1], d2 = dx * dx + dy * dy || 1e-300;
    const ir = dx / d2, ii = -dy / d2, lr = 0.5 * Math.log(d2), li = Math.atan2(dy, dx);
    ar += (-w2r * ir + w2i * ii - 2 * (w[0] * lr - w[1] * li)) / 9;
    ai += (-w2r * ii - w2i * ir - 2 * (w[0] * li + w[1] * lr)) / 9;
    br += (ir - 2 * (w[0] * lr + w[1] * li)) / 9;
    bi += (ii - 2 * (w[0] * li - w[1] * lr)) / 9;
  }
  const z2r = xr * xr - xi * xi, z2i = 2 * xr * xi, z3r = z2r * xr - z2i * xi - 1, z3i = z2r * xi + z2i * xr;
  return [0.5 * (ar + br), 0.5 * (bi - ai), (-z3r / 3) / (z3r * z3r + z3i * z3i || 1e-300)];
}
function trinoid() {
  const S = [0, 0, -1], N = [0, 0, 1], r0 = 0.28;
  return [0, 1, 2].map((k) => {
    const a0 = (TAU * k) / 3, aR = a0 + Math.PI / 3, aL = a0 - Math.PI / 3;
    const C = [Math.cos(a0), Math.sin(a0), 0], ER = [Math.cos(aR), Math.sin(aR), 0], EL = [Math.cos(aL), Math.sin(aL), 0];
    const rt = [-Math.sin(a0), Math.cos(a0), 0], pairs = [[S, ER], [ER, N], [N, EL], [EL, S]];
    return {
      name: 'wing-' + k,
      f: (u, s) => {
        const uu = mod(u, 4), seg = Math.min(3, Math.floor(uu)), rim3 = mix(pairs[seg][0], pairs[seg][1], uu - seg);
        const th = -Math.PI / 2 + (Math.PI / 2) * u, in3 = [C[0] + r0 * Math.cos(th) * rt[0], C[1] + r0 * Math.cos(th) * rt[1], r0 * Math.sin(th)];
        const p3 = norm(mix(in3, rim3, s)), den = 1 - p3[2];
        return den < 1e-12 ? [0, 0, 0] : jm3(p3[0] / den, p3[1] / den);
      },
      u: [0, 4], v: [0, 1], n: [48, 20], wrapU: true,
    };
  });
}

// Beltrami's pseudosphere (23∞) and 3-lobed pillow horn (222∞), each closed by a smooth base dome and open at its cusp tip.
function cuspHorn(lobeAmp = 0) {
  const mod = (u, s) => 1 + lobeAmp * Math.cos(3 * u) * Math.exp(-2.8 * s);
  const cap = (u, t) => { const a = (Math.PI / 2) * t, r = Math.sin(a) * mod(u, 0); return [r * Math.cos(u), r * Math.sin(u), -0.35 * Math.cos(a)]; };
  const horn = (u, t) => { const s = 2.5 * t, r = (mod(u, s)) / Math.cosh(s); return [r * Math.cos(u), r * Math.sin(u), s - Math.tanh(s)]; };
  return [
    { name: 'cap', f: cap, u: [0, TAU], v: [0, 1], n: [96, 16], wrapU: true, pole0: true },
    { name: 'horn', f: horn, u: [0, TAU], v: [0, 1], n: [96, 48], wrapU: true, left: (u, v) => endLeft(1.6 * (1 - v)) },
  ];
}

// ---------------------------------------------------------------------------------------------------------------

/** The drawings, by id. (front: -1 where chart 0 runs counter-clockwise and then outward, so that du x dv points down:
 *  the flat sheets show the figure's outside on top.) */
export const SHAPES = {
  boy: { id: 'boy', closed: true, sides: 1, charts: boy, front: 1, eye: { az: 90, el: -50 } },
  roman: { id: 'roman', closed: true, sides: 1, charts: roman, front: 1, eye: { az: -30, el: 28 }, seams: romanSeams },
  crosscap: { id: 'crosscap', closed: true, sides: 1, charts: crosscap, front: 1, eye: { az: 14, el: -18 }, seams: crosscapSeams },
  bottle: { id: 'bottle', closed: true, sides: 1, charts: klein, front: 1, eye: { az: 30, el: 12 } },
  fig8: { id: 'fig8', closed: true, sides: 1, charts: fig8, front: 1, eye: { az: 25, el: 34 }, seams: fig8Seams },
  torus: { id: 'torus', closed: true, sides: 2, charts: torus, front: 1, eye: { az: -16, el: 44 }, seams: NO_SEAMS },
  knotted: { id: 'knotted', closed: true, sides: 2, charts: knotted, front: 1, eye: { az: -20, el: 48 }, seams: NO_SEAMS },
  clifford: { id: 'clifford', closed: true, sides: 2, charts: clifford, front: 1, eye: { az: -35, el: 30 }, seams: NO_SEAMS },
  sudanese: { id: 'sudanese', closed: false, sides: 1, charts: sudanese, front: 1, eye: { az: -35, el: 28 } },
  icosahedron: { id: 'icosahedron', closed: true, weld: true, sides: 2, charts: () => polyhedronCharts(icosaFaces()), front: 1, eye: { az: -22, el: 24 }, seams: NO_SEAMS },
  dodecahedron: { id: 'dodecahedron', closed: true, weld: true, sides: 2, charts: () => polyhedronCharts(dodecaFaces()), front: 1, eye: { az: -22, el: 24 }, seams: NO_SEAMS },
  cube: { id: 'cube', closed: true, weld: true, sides: 2, charts: () => polyhedronCharts(cubeFaces()), front: 1, eye: { az: -28, el: 26 }, seams: NO_SEAMS },
  octahedron: { id: 'octahedron', closed: true, weld: true, sides: 2, charts: () => polyhedronCharts(octaFaces()), front: 1, eye: { az: -24, el: 24 }, seams: NO_SEAMS },
  tetrahedron: { id: 'tetrahedron', closed: true, weld: true, sides: 2, charts: () => polyhedronCharts(tetraFaces()), front: 1, eye: { az: -26, el: 24 }, seams: NO_SEAMS },
  trunc_tetra: { id: 'trunc_tetra', closed: true, weld: true, sides: 2, charts: () => polyhedronCharts(truncTetraFaces()), front: 1, eye: { az: -26, el: 24 }, seams: NO_SEAMS },
  theta2: { id: 'theta2', closed: true, weld: true, sides: 2, charts: theta2, front: 1, eye: { az: 25, el: 22 }, seams: NO_SEAMS },
  triple3: { id: 'triple3', closed: true, weld: true, sides: 2, charts: triple3, front: 1, eye: { az: -15, el: 52 }, seams: NO_SEAMS },
  tetra3: { id: 'tetra3', closed: true, weld: true, sides: 2, charts: tetra3, front: 1, eye: { az: 20, el: 25 }, seams: NO_SEAMS },
  great_dodecahedron: { id: 'great_dodecahedron', closed: true, weld: true, sides: 2, charts: () => polyhedronCharts(greatDodecaFaces(), 5), front: 1, eye: { az: -20, el: 25 }, seams: greatDodecaSeams },
  prism4: { id: 'prism4', closed: true, weld: true, sides: 2, charts: prism4, front: 1, eye: { az: 25, el: 25 }, seams: NO_SEAMS },
  octa7: { id: 'octa7', closed: true, weld: true, sides: 2, charts: octa7, front: 1, eye: { az: 25, el: 22 }, seams: NO_SEAMS },
  costa: { id: 'costa', closed: false, ends: true, sides: 2, charts: costa, front: 1, eye: { az: 30, el: 22 } },
  torus_cusp: { id: 'torus_cusp', closed: false, sides: 2, charts: torusCusp, front: -1, eye: { az: -25, el: 35 } },
  torus_2cusp: { id: 'torus_2cusp', closed: false, sides: 2, charts: torus2Cusp, front: -1, eye: { az: -25, el: 35 } },
  trinoid: { id: 'trinoid', closed: false, ends: true, sides: 2, charts: trinoid, front: 1, eye: { az: 25, el: 35 } },
  pseudosphere: { id: 'pseudosphere', closed: false, ends: true, sides: 2, charts: () => cuspHorn(0), front: 1, eye: { az: 20, el: 22 } },
  pillow_horn: { id: 'pillow_horn', closed: false, sides: 2, charts: () => cuspHorn(0.16), front: 1, eye: { az: 20, el: 24 } },
  disk: { id: 'disk', closed: false, sides: 2, charts: disk, front: -1, eye: { az: -14, el: 52 } },
  annulus: { id: 'annulus', closed: false, sides: 2, charts: annulus, front: 1, eye: { az: -16, el: 30 } },
  mobius: { id: 'mobius', closed: false, sides: 1, charts: mobius, front: 1, eye: { az: -50, el: 35 } },
  eight: { id: 'eight', closed: false, sides: 1, charts: punched, front: -1, eye: { az: -8, el: 64 } },
  strange: { id: 'strange', closed: false, sides: 2, charts: strange, front: -1, eye: { az: -10, el: 58 } },
};
