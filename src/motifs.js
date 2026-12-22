// motifs.js — rigid feature motifs ('scrolls', 'pinwheels', 'drops') in tangent coordinates with dark outlines.
//   figure(style, order, size), kaleido(style, order, size), lone(style, radius) -> { fill, edge }
//   lift(polygon, kind) -> [x, y, z] on H^2, S^2, or R^2; sharp corners are duplicated for roundKeep rounding.

import { glyph } from './vendor/folding/patterns/paisley.js';

const TAU = 2 * Math.PI;

/** The prints of this family, in the list's order; the first is the one that stands where the commas stood. */
export const MOTIFS = ['scrolls', 'pinwheels', 'drops'];
export const isMotif = (kind) => MOTIFS.includes(kind);
// A canvas of the print's own under the pattern's marks, laid in every copy of the surface's piece: a scroll in each
// (the Scrolls; the Clocks, which alone animate the fill), or what he drew (Draw: draw-view.js).
export const usesClockCopies = (kind) => kind === 'scrolls' || kind === 'clocks';
export const usesScrollLayout = (kind) => usesClockCopies(kind) || kind === 'draw';
/** The prints that an assignment of "Time + Color" is live for (the Scrolls stand still, and take its colours alone). */
export const takesTc = (kind) => kind === 'jets' || usesScrollLayout(kind);

/** How far a print of size 1 reaches from a cone point of order p: its pinwheel of commas (commas.js), or a figure of these. */
export const reachOf = (p) => 0.6 * (1 + Math.min(0.38, 1.9 / p));
/** ... and from a corner of order p: its ring of commas, or of these figures. */
export const cornerReachOf = (p) => 0.6 * (1 + Math.min(0.34, (0.22 * Math.PI) / p));
/** The dark edge round a figure, as a part of the figure's reach. */
export const EDGE = 0.032;
/** How much of a wedge between two mirrors a corner's figure may take up (it keeps clear of both). */
const WEDGE_KEEP = 0.8;

// ---- outlines ---------------------------------------------------------------------------------------------------

const rot2 = (q, a) => { const c = Math.cos(a), s = Math.sin(a); return [c * q[0] - s * q[1], s * q[0] + c * q[1]]; };
const flipY = (q) => [q[0], -q[1]];
const same = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) < 1e-12;
const area2 = (poly) => { let a = 0; for (let i = 0, n = poly.length; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; } return a; };

/**
 * The outline a distance e outside a polygon: every corner moved out along the bisector of its two sides, by e over
 * the cosine of half the turn there (and by no more than twice e: a sharp tip is not drawn out into a spike). A point
 * that stands twice stands twice in the answer.
 */
export function outset(poly, e) {
  // (the points once each, and how often each stood)
  const P = [], times = [];
  for (const q of poly) { if (P.length && same(P[P.length - 1], q)) times[times.length - 1]++; else { P.push(q); times.push(1); } }
  if (P.length > 1 && same(P[0], P[P.length - 1])) { P.pop(); times[0] += times.pop(); }
  const n = P.length, sign = area2(P) >= 0 ? 1 : -1, out = [];
  for (let i = 0; i < n; i++) {
    const a = P[(i + n - 1) % n], b = P[i], c = P[(i + 1) % n];
    let ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1];
    const ul = Math.hypot(ux, uy) || 1, vl = Math.hypot(vx, vy) || 1;
    ux /= ul; uy /= ul; vx /= vl; vy /= vl;
    // (the outward normals of the two sides, added: for a polygon run round anticlockwise a side's is (y, -x))
    let nx = sign * (uy + vy), ny = -sign * (ux + vx);
    const nl = Math.hypot(nx, ny);
    let q;
    if (nl < 1e-9) q = [b[0] + sign * e * uy, b[1] - sign * e * ux];
    else { nx /= nl; ny /= nl; const cos = Math.max(0.5, sign * (nx * uy - ny * ux)); q = [b[0] + (e / cos) * nx, b[1] + (e / cos) * ny]; }
    for (let k = 0; k < times[i]; k++) out.push(q);
  }
  return out;
}

/**
 * A band along a line of points: its outline. half: the half width (a number, or a function of the place 0..1 along
 * the line). Each end is 'round' (a half circle), 'flat' (cut square) or [nx, ny, off]: cut along the line
 * { q : q . (nx, ny) = off } (a plank that ends against the side of another). A cut end's two corners stand twice.
 */
export function band(pts, half, endA = 'round', endB = 'round') {
  const n = pts.length, hw = typeof half === 'function' ? half : () => half, L = [], R = [], len = [0];
  for (let i = 1; i < n; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = len[n - 1] || 1;
  const dirAt = (i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  for (let i = 0; i < n; i++) { const d = dirAt(i), h = hw(len[i] / total); L.push([pts[i][0] - d[1] * h, pts[i][1] + d[0] * h]); R.push([pts[i][0] + d[1] * h, pts[i][1] - d[0] * h]); }
  // (a side's end point slid along the band's own direction onto the cutting line)
  const cut = (q, d, end) => { const den = d[0] * end[0] + d[1] * end[1]; if (Math.abs(den) < 1e-9) return q; const t = (end[2] - (q[0] * end[0] + q[1] * end[1])) / den; return [q[0] + t * d[0], q[1] + t * d[1]]; };
  // (a half circle round an end: at the far end from the left side round the front to the right, at the near end from
  // the right side round the back to the left)
  const cap = (i, far) => {
    const d = dirAt(i), h = hw(i ? 1 : 0), out = [], N = 8, s = far ? 1 : -1;
    for (let k = 1; k < N; k++) { const a = (Math.PI * k) / N, c = Math.cos(a) * s, f = Math.sin(a) * s; out.push([pts[i][0] + h * (-d[1] * c + d[0] * f), pts[i][1] + h * (d[0] * c + d[1] * f)]); }
    return out;
  };
  // (a cut may take off more than the first stretch of a side: the points of the side that lie past the cut go too.
  // Which side of the line is kept: the one the band's other end is on)
  const kept = Array.from({ length: n }, () => [true, true]);
  const trim = (end, at, other) => {
    const d = dirAt(at), on = (q) => q[0] * end[0] + q[1] * end[1] - end[2], keep = Math.sign(on(pts[other])) || 1;
    L[at] = cut(L[at], d, end); R[at] = cut(R[at], d, end);
    for (let i = 0; i < n; i++) { if (i === at) continue; if (on(L[i]) * keep <= 1e-12) kept[i][0] = false; if (on(R[i]) * keep <= 1e-12) kept[i][1] = false; }
  };
  if (Array.isArray(endA)) trim(endA, 0, n - 1);
  if (Array.isArray(endB)) trim(endB, n - 1, 0);
  const out = [], sharpA = endA !== 'round', sharpB = endB !== 'round';
  for (let i = 0; i < n; i++) { if (!kept[i][0]) continue; out.push(L[i]); if ((i === 0 && sharpA) || (i === n - 1 && sharpB)) out.push(L[i]); }
  if (!sharpB) out.push(...cap(n - 1, true));
  for (let i = n - 1; i >= 0; i--) { if (!kept[i][1]) continue; out.push(R[i]); if ((i === 0 && sharpA) || (i === n - 1 && sharpB)) out.push(R[i]); }
  if (!sharpA) out.push(...cap(0, false));
  return out;
}

/** A straight plank from a to b: a band with its sides given every so often (on a curved surface a long side bends). */
function plank(a, b, h, endA = 'flat', endB = 'flat') {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), N = Math.max(1, Math.min(8, Math.round(L / (2.5 * h)))), pts = [];
  for (let i = 0; i <= N; i++) pts.push([a[0] + ((b[0] - a[0]) * i) / N, a[1] + ((b[1] - a[1]) * i) / N]);
  return band(pts, h, endA, endB);
}

/** A polygon of the tangent plane on the surface: lengths along the rays from the feature are kept. */
export function lift(poly, kind) {
  return like(poly, poly.map((q) => {
    const r = Math.hypot(q[0], q[1]);
    if (kind !== 'H' && kind !== 'S') return [q[0], q[1], 1];
    if (r < 1e-12) return [0, 0, 1];
    const s = (kind === 'H' ? Math.sinh(r) : Math.sin(r)) / r;
    return [q[0] * s, q[1] * s, kind === 'H' ? Math.cosh(r) : Math.cos(r)];
  }));
}

// ---- one figure, in a wedge ---------------------------------------------------------------------------------------
// A figure is made for a WEDGE of the plane at the feature: out to the distance R, and as wide as the feature leaves
// each of its figures: a p-th of a turn round a cone point of order p, a 2p-th round a corner of order p (less what
// keeps it clear of the two mirrors). A lone figure (a handle's end, a cusp, a plane with no symmetry) has the disc.

/**
 * A polygon made from another point for point (turned, lifted, set out by its edge) says of itself what that one
 * said: `half`, below.
 */
export const like = (src, dst) => { if (src && src.half > 0 && dst.length === src.length) dst.half = src.half; return dst; };

/**
 * Tapered curved comma polygon (outer/inner sides + rounded head) evaluated via `at(r, phi)`.
 *
 * Its points are a LADDER: the first half of them run from the back of the head round its outer side and along the
 * comma's outer side to the tip, and the rest come back along the inner side and round the head's inner side, so
 * that the point k and the point n - 1 - k stand across the comma from each other. `poly.half` says so (n / 2).
 * The pane fills a hyperbolic polygon that says it as a strip between its two sides (chain-gl-geom.js,
 * buildHypFillMeshData), as it fills a band. Without it a comma, which is no star, was cut into triangles by its
 * corners as they lie in the disc, and a triangle whose side runs the length of the comma is not that triangle in
 * another chart or far from the middle: in the half plane a straight facet stood across the comma's hollow side,
 * the larger the closer he looked. (His note of Fri 11 Dec 2026, 15:38, of 23∞ in the half plane at five times:
 * "I just zoomed in on the commas visualization and it looks a little blocky".)
 */
export function buildCommaPoly(N, headSteps, rh, a, sweep, hand, at, base = 0) {
  // (the head's round has an even number of points, half of them on each side of its back)
  const H = headSteps % 2 ? headSteps : headSteps + 1, m = (H - 1) / 2;
  const cap = (i) => { const t = Math.PI + (Math.PI * i) / H, hx = rh + a * Math.cos(t), hy = a * Math.sin(t) * 0.9; return at(Math.hypot(hx, hy), base + hand * Math.atan2(hy, hx)); };
  const side = (i, s) => { const u = i / N, w = a * Math.pow(1 - u, 1.25); return at(rh * (1 - 0.08 * u) + s * w, base + hand * sweep * u); };
  const poly = [];
  for (let i = m + 1; i < H; i++) poly.push(cap(i));
  for (let i = 0; i <= N; i++) poly.push(side(i, 1));
  for (let i = N; i >= 0; i--) poly.push(side(i, -1));
  for (let i = 1; i <= m; i++) poly.push(cap(i));
  poly.half = m + N + 1;
  return poly;
}

/**
 * The large mark in the *× Unfold tile (Paisley's pinned curl, cut and tip).
 * Sample the two sides of its envelope at matching stations. The round ends
 * have no duplicate point. Keeping the opposite samples paired lets even a
 * cusp in the half plane use short triangles instead of chords across the curl.
 */
function paisleyOutline() {
  const { pts } = glyph(10 / 16, 0, 1);
  // In shapeOf: 120 steps round the head, 360 up each side, 22 round the tip.
  const point = i => [pts[2 * i], pts[2 * i + 1]];
  const side = [65, 76, 87, 98, 109];
  for (let i = 0; i <= 16; i++) side.push(120 + Math.round(i * 360 / 16));
  side.push(484, 489);
  const poly = side.map(point).concat(side.map(i => point((120 - i + pts.length / 2) % (pts.length / 2))).reverse());
  poly.half = side.length;
  return poly;
}

// A single unwarped mark per old Commas site. In a wedge, try turns of
// the same mark, sliding it up to both walls and leaving room for its edge.
// Only the order matters, so all sizes and both mirror hands share this fit.
const paisleys = new Map();
function paisleyIn(count, R) {
  let unit = paisleys.get(count);
  if (!unit) {
    const raw = paisleyOutline();
    if (count === 1) unit = raw;
    else {
      const s = Math.sin(Math.PI / count), c = Math.cos(Math.PI / count);
      const centre = roundOf([raw]).c;
      let best = 0;
      for (let j = 0; j < 36; j++) {
        const turned = raw.map(([x, y]) => rot2([x - centre[0], y - centre[1]], j * TAU / 36));
        let a = Infinity, b = Infinity;
        for (const [x, y] of turned) {
          a = Math.min(a, s * x + c * y);
          b = Math.min(b, s * x - c * y);
        }
        const dx = -(a + b) / (2 * s), dy = count === 2 ? 0 : (b - a) / (2 * c);
        const off = Math.min(0.9, 1.6 * EDGE / s), radius = 1 - EDGE;
        // Largest scale k with |(off,0) + k (x+dx,y+dy)| <= radius for every point.
        let k = Infinity;
        for (const [x, y] of turned) {
          const u = x + dx, v = y + dy, q = radius * radius - off * off;
          k = Math.min(k, q / (off * u + Math.sqrt(radius * radius * u * u + q * v * v)));
        }
        if (k > best) {
          best = k;
          unit = like(raw, turned.map(([x, y]) => [off + k * (x + dx), k * (y + dy)]));
        }
      }
    }
    if (paisleys.size >= 128) paisleys.clear();
    paisleys.set(count, unit);
  }
  return like(unit, unit.map(([x, y]) => [R * x, R * y]));
}

/** How many times a scroll's band goes round its eye, and how much nearer the eye it ends than it began. */
const SCROLL_TURNS = 1.15, SCROLL_SHRINK = 0.74, SCROLL_HALF = 0.19;
/**
 * A scroll: a band that comes in along a straight stem and curls up, anticlockwise, round its own eye E, within the
 * distance c of it. `from`: where, seen from the eye, the stem comes from; `stem`: how long it is.
 */
function scroll(E, c, from, stem) {
  const S = scrollSpine(E, c, from, stem);
  return band(S.pts, S.half);
}
/**
 * A scroll's middle line and its half width along it (the place 0..1 by length): { pts, half }. `fine`: how many
 * times as many points round the coil (the Clocks print draws one scroll large: clocks.js).
 */
export function scrollSpine(E, c, from, stem, fine = 1) {
  const h = SCROLL_HALF * c, r1 = c - h, N = Math.round(30 * SCROLL_TURNS) * fine, pts = [];
  const a0 = from - Math.PI / 2;                                           // (where the stem touches the first coil)
  const T = [E[0] + r1 * Math.cos(a0), E[1] + r1 * Math.sin(a0)], d = [-Math.sin(a0), Math.cos(a0)];
  if (stem > 0) { const M = Math.max(2, Math.round(stem / (0.5 * c))); for (let i = M; i >= 1; i--) pts.push([T[0] - (d[0] * stem * i) / M, T[1] - (d[1] * stem * i) / M]); }
  for (let i = 0; i <= N; i++) { const t = i / N, r = r1 * (1 - SCROLL_SHRINK * t), a = a0 + TAU * SCROLL_TURNS * t; pts.push([E[0] + r * Math.cos(a), E[1] + r * Math.sin(a)]); }
  // (the band thins a little as it nears the eye, so the last coil stands clear of the one before it)
  return { pts, half: (u) => h * (1 - 0.3 * Math.max(0, (u - 0.5) / 0.5)) };
}

/**
 * The scroll of a wedge W out to R: its eye on the wedge's middle line, its stem running in towards the corner.
 * mirror: { half, clear } if the wedge it is made for stands in the middle of a wider one between two mirrors, each
 * `half` from the middle line: the band then starts where it is `clear` and more from them (near the corner the two
 * mirrors are closer together than the band and its edge are wide).
 */
function scrollIn(W, R, mirror = null) {
  const s = Math.sin(Math.min(W, Math.PI) / 2), d = R / (1 + 0.9 * s), c = R - d, h = SCROLL_HALF * c, r1 = c - h;
  // (the stem lies along the line from the corner that touches the first coil, and starts where the band stands
  // clear of the wedge's side and of the middle, where the feature's own mark is)
  const beta = Math.asin(Math.min(1, r1 / d)), touch = Math.sqrt(Math.max(0, d * d - r1 * r1));
  let start = Math.max(0.3 * R, (1.25 * h) / Math.max(0.05, Math.sin(Math.max(0.05, W / 2 - beta))));
  if (mirror) start = Math.max(start, (h + mirror.clear) / Math.sin(Math.max(0.02, mirror.half - beta)));
  start = Math.min(0.9 * touch, start);
  return [scroll([d, 0], c, TAU - beta, Math.max(0, touch - start))];
}

/**
 * The pinwheel's planks of one wedge. Round a point of order p >= 3 the planks lie along the sides of a regular
 * p-gon, as the bands of a weave lie round such a point: each from the side of the plank before it (a gap away) on
 * past the next corner and out, free. Round a point of order 2 there are two, side by side, each running on its own
 * way past the other.
 */
function planksIn(p, R) {
  if (p === 2) {
    // (two planks side by side, the point between them, each running on its own way: the one on the right up, and
    // the other, half a turn on, down)
    const h = 0.13 * R, q = 0.3 * R, far = Math.sqrt(Math.max(0, (R - h) * (R - h) - q * q)) - 0.3 * h;
    return [plank([q, -0.42 * far], [q, far], h)];
  }
  // (the hollow's corners stand a little over half of the way out, so that every plank runs on past its corner by a
  // third of the reach and more: it is those free ends that give the figure its hand)
  const t = Math.tan(Math.PI / p), q = R * Math.cos(Math.PI / p) * (0.5 + 0.18 / p), side = 2 * q * t;
  const h = Math.min(0.105 * R, 0.24 * side), g = 0.45 * h, far = Math.sqrt(Math.max(0, (R - h) * (R - h) - q * q)) - 0.25 * h;
  // (this plank lies along the line x = q, running up; the one before it lies along that line turned back by a p-th
  // of a turn, and this one's near end is cut along that plank's inner side, a gap off)
  const a = -TAU / p;
  return [plank([q, -q * t - 2 * h], [q, far], h, [Math.cos(a), Math.sin(a), q - h - g])];
}

/**
 * A plank aslant across a wedge of the angle w out to R, clear of its two sides by `clear` and more: near the corner
 * at the one side, far out at the other.
 */
function slantIn(w, R, clear) {
  let h = Math.min(0.1 * R, 0.15 * R * Math.sin(Math.min(w, Math.PI / 2)));
  const ra = 0.44 * R;
  for (let k = 0; k < 12; k++) {
    const rb = R - 1.15 * h, off = h + Math.max(0.7 * h, clear), ma = Math.asin(Math.min(1, off / ra)), mb = Math.asin(Math.min(1, off / rb));
    if (ma + mb < 0.85 * w) return [plank([ra * Math.cos(ma), ra * Math.sin(ma)], [rb * Math.cos(w - mb), rb * Math.sin(w - mb)], h)];
    h *= 0.8;
  }
  return [plank([ra * Math.cos(w / 2), ra * Math.sin(w / 2)], [(R - 1.15 * h) * Math.cos(w / 2), (R - 1.15 * h) * Math.sin(w / 2)], Math.min(h, 0.2 * ra * Math.sin(w / 2)))];
}

/** A lone figure within the distance R of the origin (fill only). */
function loneIn(style, R) {
  if (style === 'scrolls') {
    // (the coil and its stem: the two together stand in the middle of the disc)
    const c = 0.72 * R;
    return [scroll([0.17 * R, -0.2 * R], c, Math.PI, 1.05 * c)];
  }
  if (style === 'pinwheels') {
    // (an L: a plank, and a shorter one standing on its side, off its middle)
    const h = 0.12 * R, g = 0.45 * h, y0 = -0.52 * R, x1 = 0.36 * R;
    const half = Math.sqrt(Math.max(0, (R - h) * (R - h) - y0 * y0)) - 0.6 * h, top = Math.sqrt(Math.max(0, (R - h) * (R - h) - x1 * x1)) - 0.3 * h;
    return [plank([-half, y0], [half, y0], h), plank([x1, y0 + h + g], [x1, top], h)];
  }
  return [paisleyIn(1, R)];
}

const farOf = (polys) => { let far = 0; for (const poly of polys) for (const q of poly) { const r = Math.hypot(q[0], q[1]); if (r > far) far = r; } return far; };
/**
 * A figure with its edge: { fill, edge }. If the edge reaches past R (a tip's mitre can, by a hair), the whole is made
 * smaller about the feature until it does not: a figure keeps within its room, edge and all, and that is what the
 * fitting of figures to each other goes by (commas.js, discsIn).
 */
const edged = (fill, e, R) => {
  let got = { fill, edge: fill.map((poly) => like(poly, outset(poly, e))) };
  const far = farOf(got.edge);
  if (far > R) { const k = (R / far) * (1 - 1e-12), less = (polys) => polys.map((poly) => like(poly, poly.map((q) => [q[0] * k, q[1] * k]))); got = { fill: less(got.fill), edge: less(got.edge) }; }
  return got;
};

/**
 * The middle and the radius of the least circle round the polygons' points, nearly (Badoiu and Clarkson: step towards
 * the farthest point, by less each time).
 */
function roundOf(polys) {
  const pts = polys.flat();
  let cx = 0, cy = 0;
  for (const q of pts) { cx += q[0] / pts.length; cy += q[1] / pts.length; }
  for (let k = 1; k <= 200; k++) {
    let far = null, d = -1;
    for (const q of pts) { const r = Math.hypot(q[0] - cx, q[1] - cy); if (r > d) { d = r; far = q; } }
    cx += (far[0] - cx) / (k + 1); cy += (far[1] - cy) / (k + 1);
  }
  return { c: [cx, cy], r: Math.max(...pts.map((q) => Math.hypot(q[0] - cx, q[1] - cy))) };
}

/**
 * A lone figure within that distance of the origin, edge and all: the figure is made, and then moved and sized so
 * that the least circle round it is the circle of that radius about the origin, less the edge.
 */
export function lone(style, radius) {
  const e = EDGE * radius, raw = loneIn(style, 1), at = roundOf(raw), k = (radius - e) / at.r;
  return edged(raw.map((poly) => like(poly, poly.map((q) => [(q[0] - at.c[0]) * k, (q[1] - at.c[1]) * k]))), e, radius);
}

/** The figures round a cone point of order p (p = 1: a lone figure), in the tangent plane. */
export function figure(style, order, size) {
  const p = order, R = reachOf(p) * size, e = EDGE * R, W = TAU / p;
  if (p === 1) return lone(style, R);
  let one, lead = 0;
  if (style === 'scrolls') { one = scrollIn(W, R - e); lead = W / 2; }     // (made about its wedge's middle line)
  else if (style === 'pinwheels') one = planksIn(p, R - e);
  else { one = [paisleyIn(p, R)]; lead = W / 2; }
  const fill = [];
  for (let k = 0; k < p; k++) for (const poly of one) fill.push(like(poly, poly.map((q) => rot2(q, lead + k * W))));
  return edged(fill, e, R);
}

/** Whether every point of the polygons lies in the wedge between the x axis and the ray at the angle w, `clear` and more from both. */
const inWedge = (polys, w, clear) => polys.every((poly) => poly.every((q) => q[1] >= clear && q[0] * Math.sin(w) - q[1] * Math.cos(w) >= clear));

/**
 * The figures round a corner of order p: one in each of its 2p wedges, each the mirror image of its neighbours. A
 * figure keeps clear of the two mirrors of its wedge, edge and all (it is made for a narrower wedge, in the middle of
 * its own, and narrower still until it does): on the other side of a mirror lies its own mirror image.
 */
export function kaleido(style, order, size) {
  const p = order, R = cornerReachOf(p) * size, e = EDGE * R, w = Math.PI / p;
  let one = null;
  for (let keep = WEDGE_KEEP; keep > 0.2 && !one; keep -= 0.1) {
    let got;
    if (style === 'scrolls') got = scrollIn(keep * w, R - e, { half: w / 2, clear: 1.6 * e }).map((poly) => poly.map((q) => rot2(q, w / 2)));
    else if (style === 'pinwheels') got = slantIn(w, R - e, (1.5 + 5 * (WEDGE_KEEP - keep)) * e);
    else {
      const mark = paisleyIn(2 * p, R);
      one = [like(mark, mark.map(q => rot2(q, w / 2)))];
      break;
    }
    if (inWedge(got.map((poly) => outset(poly, e)), w, 0.3 * e) || keep - 0.1 <= 0.2) one = got;
  }
  const fill = [];
  // (a ladder run the other way round is a ladder still: its point k and its point n - 1 - k are the same two)
  for (let k = 0; k < p; k++) for (const poly of one) { fill.push(like(poly, poly.map((q) => rot2(q, k * 2 * w)))); fill.push(like(poly, poly.map((q) => rot2(flipY(q), k * 2 * w)).reverse())); }
  return edged(fill, e, R);
}

// ---- the same arrays for the same asking -------------------------------------------------------------------------
// A drawer keeps a feature's mesh by the identity of the outlines it is handed. A flat surface makes its figures
// afresh at every build of the scene (their size follows the shape), so the figures are kept here by what was asked:
// while the shape rests, the drawer is handed the very same arrays, frame after frame.
const kept = new Map();
const keep = (key, make) => {
  let got = kept.get(key);
  if (!got) { if (kept.size >= 160) kept.clear(); got = make(); kept.set(key, got); }
  return got;
};
const lifted = (got, kind) => ({ polys: got.fill.map((poly) => lift(poly, kind)), under: got.edge.map((poly) => lift(poly, kind)) });
/** figure(style, order, size) on a geometry (lift's kinds): { polys, under: the edges }, the same object for the same asking. */
export const figureOn = (style, order, size, kind) => keep(`f|${style}|${order}|${size}|${kind}`, () => lifted(figure(style, order, size), kind));
/** kaleido(style, order, size) likewise. */
export const kaleidoOn = (style, order, size, kind) => keep(`k|${style}|${order}|${size}|${kind}`, () => lifted(kaleido(style, order, size), kind));
