// handle-shape.js — the closed surface with two or three holes as the printed drawing has it (oo, ooo), and where on it a point
// of the pattern lies.
//
// His note of Tue 22 Dec 2026, 12:04, on ooo: "maybe I need a more aesthetically pleasing shape". The body is a flat region
// with g round holes, blown up: its two sides stand at z = ± √V over it, where V is nought on the outline and on the holes and
// rises between them as a soap film under pressure does, so that a strip as wide as a tube is round. The pattern is laid on it
// by the map that stretches it least. tools/handle-shape.mjs finds both, and writes them down as two short lists of numbers
// (handle-shape-data.js); this file reads them. Pure: no DOM, no WebGL.
//
//   bodyOf(shape)      -> { terms(x, y), at(x, y, out) }: V's own terms, and V with its two slopes
//   handleShape(g)     -> { g, cuff, place(l, h, on, out) }, or null where no shape is made
//        place: the point of the body where the pattern's point (l, h) lies, the outline's far points 1 from the middle. The
//        surface is 4g mirror images of one part (a hole's half, front or back, out to the middle of the front and the middle
//        of the notch); the part here is the one with y ≥ 0 and z ≥ 0, about the hole on the x axis. l, h: the point in the band
//        whose axis is the cuff at the hole's far end (l along it, from the hole to the outline; h = gd of the distance from it).
//        on: which of the part's sides it is on (ON_RIM: hole's edge or outline; ON_AXIS: the plane through the hole's middle;
//        ON_NOTCH: the plane between two holes); a point on a side is set on that side exactly, so that the parts meet.

import { HANDLE_SHAPES } from './handle-shape-data.js';

export const ON_RIM = 1, ON_AXIS = 2, ON_NOTCH = 4;

/** V = −r²/2 + the terms: powers of z in g-fold symmetry, and in each hole and beyond each notch a source and its first poles. */
export function bodyOf({ g, D, hole = 0.2, notch, powers, holes, notches, u }) {
  const ring = (r, a0) => Array.from({ length: g }, (_, i) => { const a = a0 + (2 * Math.PI * i) / g; return [r * Math.cos(a), r * Math.sin(a), Math.cos(a), Math.sin(a)]; });
  const inHoles = ring(D, 0), beyond = ring(notch, Math.PI / g), N = powers + 1 + (holes + 1) + (notches + 1), unit = 0.2;
  const val = new Float64Array(N), dx = new Float64Array(N), dy = new Float64Array(N);
  /** One pole and its first `most` multiples, from the term i on: Re log(z − c), and Re (unit·e / (z − c))^m. */
  function pole([cx, cy, ex, ey], i, most, x, y) {
    const X = x - cx, Y = y - cy, q = X * X + Y * Y;
    val[i] += 0.5 * Math.log(q); dx[i] += X / q; dy[i] += Y / q;
    const vr = (unit * (X * ex + Y * ey)) / q, vi = (unit * (X * ey - Y * ex)) / q;
    let sr = 1, si = 0;
    for (let m = 1; m <= most; m++) {
      const t = sr * vr - si * vi, a = -m / q;
      si = sr * vi + si * vr; sr = t;
      // (a function f of z = x + iy: Re f slopes by Re f′ along x and by −Im f′ along y)
      val[i + m] += sr; dx[i + m] += a * (sr * X + si * Y); dy[i + m] -= a * (si * X - sr * Y);
    }
  }
  function fill(x, y) {
    val.fill(0); dx.fill(0); dy.fill(0);
    let pr = 1, pi = 0, wr = 1, wi = 0;
    for (let k = 0; k < g; k++) { const t = pr * x - pi * y; pi = pr * y + pi * x; pr = t; }              // z to the g
    const q = x * x + y * y || 1e-30;
    for (let k = 0; k <= powers; k++) {
      const m = (g * k) / q, t = wr * pr - wi * pi;
      val[k] = wr; dx[k] = m * (wr * x + wi * y); dy[k] = -m * (wi * x - wr * y);
      wi = wr * pi + wi * pr; wr = t;
    }
    for (const c of inHoles) pole(c, powers + 1, holes, x, y);
    for (const c of beyond) pole(c, powers + holes + 2, notches, x, y);
  }
  return {
    terms(x, y) { fill(x, y); return Array.from(val); },
    at(x, y, out) {
      fill(x, y);
      let v = -(x * x + y * y) / 2, a = -x, b = -y;
      for (let i = 0; i < N; i++) { v += u[i] * val[i]; a += u[i] * dx[i]; b += u[i] * dy[i]; }
      out[0] = v; out[1] = a; out[2] = b;
      return out;
    },
  };
}

const made = new Map();

/** The shape with g holes, made once. */
export function handleShape(g) {
  if (made.has(g)) return made.get(g);
  const S = HANDLE_SHAPES[g];
  if (!S) { made.set(g, null); return null; }
  const { n, m, map: [mx, my, mz], cuff, high } = S, body = bodyOf(S), cn = Math.cos(Math.PI / g), sn = Math.sin(Math.PI / g), v = [0, 0, 0];
  /** Where the series puts the point: cosines (z: sines) across the tube, and polynomials in h² along the ring (y: times h). */
  function lay(l, h, out) {
    const s = h / high, x = 2 * s * s - 1;
    let px = 0, py = 0, pz = 0;
    for (let i = 0; i < n; i++) {
      let a = 0, b = 0, c = 0, t0 = 1, t1 = x;
      for (let j = 0; j < m; j++) {
        a += mx[i * m + j] * t0; b += my[i * m + j] * t0; if (i) c += mz[(i - 1) * m + j] * t0;
        const t2 = 2 * x * t1 - t0;
        t0 = t1; t1 = t2;
      }
      const q = (i * Math.PI * l) / cuff, C = Math.cos(q);
      px += a * C; py += b * C; pz += c * Math.sin(q);
    }
    out[0] = px; out[1] = py * s; out[2] = pz;
  }
  /** A point on a side of the part stays in that side's plane. */
  function hold(p, on) {
    if (on & ON_RIM || p[2] < 0) p[2] = 0;
    if (on & ON_AXIS) p[1] = 0;
    if (on & ON_NOTCH) { const t = p[0] * cn + p[1] * sn; p[0] = t * cn; p[1] = t * sn; }
    if ((on & ON_AXIS) && (on & ON_NOTCH)) p[0] = 0;
  }
  function place(l, h, on, out = [0, 0, 0]) {
    lay(l, h, out);
    hold(out, on);
    // onto the body, by Newton's steps along its slope
    for (let it = 0; it < 6; it++) {
      body.at(out[0], out[1], v);
      const f = v[0] - out[2] * out[2], gz = on & ON_RIM ? 0 : -2 * out[2], q = v[1] * v[1] + v[2] * v[2] + gz * gz;
      if (!(q > 1e-14)) break;
      const s = f / q;
      out[0] -= s * v[1]; out[1] -= s * v[2]; out[2] -= s * gz;
      hold(out, on);
      if (Math.abs(f) < 1e-12) break;
    }
    return out;
  }
  const shape = { g, cuff, high, body, place };
  made.set(g, shape);
  return shape;
}
