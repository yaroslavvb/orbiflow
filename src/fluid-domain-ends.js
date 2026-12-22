// fluid-domain-ends.js — where the ink ends on a copied piece with cusps or funnels ("Time + Color"), told by rows of three
// numbers (fluid-veil.js), and the box that holds it.

import { ORIGIN, mul, apply, inv } from './hyp.js';
import { TIP_INK, rowAt, besideCuff } from './fluid-veil.js';
import { clipKleinDomain, sideEnds, clampDomBox } from './fluid-domain-poly.js';

/**
 * The limit for full-strength ink in a cusp. The fading tail must still
 * fit the grid (rBox). The older o∗∞ surface already reaches 0.94.
 */
const KERNEL_CORE_RMAX = 0.945;

/** ... and the height in a cusp up to which the grid's box goes, as on the surface's own piece (tightenCuspedCoreBox). */
export const CORE_S_MAX = 1.25;

/**
 * The same with funnels: how far out the grid may go there, and how far beyond the cuffs the ink must at least be seen
 * and can at most (the surface's own piece shows it up to about 3 beyond the cuff, where that is nearest to its middle).
 */
const KERNEL_FLARE_RMAX = 0.957;
export const FLARE_MIN = 1, FLARE_MAX = 3;

/**
 * The sides of a piece, each by its length from the wall's foot (the point of the wall nearest to the piece's own):
 * at(t) = foot cosh t + dir sinh t for t from a to b. A side that runs out to a tip is cut off at `most`.
 */
export function pieceSides(els, poly) {
  const n = poly.own.length, most = 7, out = [];
  for (let i = 0; i < n; i++) {
    if (poly.own[i] < 0) continue;
    const w = els[poly.own[i]].w, l = Math.hypot(w[0], w[1]), h = Math.sqrt(0.5 * (w[2] + 1)), sh = Math.sqrt(0.5 * (w[2] - 1));
    const foot = [(w[0] / l) * sh, (w[1] / l) * sh, h], dir = [-w[1] / l, w[0] / l];
    const len = (p) => Math.atanh(Math.max(-1 + 1e-12, Math.min(1 - 1e-12, (p[0] * dir[0] + p[1] * dir[1]) * h)));
    const t0 = len(poly.P[i]), t1 = len(poly.P[(i + 1) % n]);
    out.push({ foot, dir, a: Math.max(-most, Math.min(t0, t1)), b: Math.min(most, Math.max(t0, t1)) });
  }
  return out;
}

/** The point of a side at the length t. */
const sideAt = (sd, t) => { const c = Math.cosh(t), s = Math.sinh(t); return [sd.foot[0] * c + sd.dir[0] * s, sd.foot[1] * c + sd.dir[1] * s, sd.foot[2] * c]; };

/**
 * The rows of three numbers by which the ink's end is told on a copied piece (fluid-veil.js), all of them that the
 * piece meets. `seeds`: one for each cusp, or funnel, of the piece. The piece can meet a cusp in more corners than one,
 * and where the ink ends, a wall can stand between it and the tip: so a row is carried over the piece's walls for as
 * long as somewhere in the piece its value is under `top`. { rows, far }: `far`, the place where the piece meets one that
 * stands farther from its middle than any grid can reach (the rest is not looked for), or null.
 */
export function pieceRows(seeds, walls, sides, top) {
  const out = [];
  let far = null;
  const add = (l) => {
    // (two cuffs do not cross, nor do the places under one height of two cusps: their rows' product is −1 or less there,
    // and −2 here. The same one again has 1, or 0, and a walk round the cusp or the funnel brings it back a little off)
    for (const m of out) if (m[0] * l[0] + m[1] * l[1] - m[2] * l[2] > -0.5) return;
    for (const sd of sides) {
      const c = rowAt(l, sd.foot), d = l[0] * sd.dir[0] + l[1] * sd.dir[1], at = (t) => c * Math.cosh(t) + d * Math.sinh(t);
      const low = c > Math.abs(d) ? Math.max(sd.a, Math.min(sd.b, Math.atanh(-d / c))) : sd.a;
      if (Math.min(at(sd.a), at(sd.b), at(low)) < top) {
        if (Math.abs(l[2]) > 400 || out.length >= 400) far = sideAt(sd, at(low) < top ? low : at(sd.a) < top ? sd.a : sd.b); else out.push(l);
        return;
      }
    }
  };
  for (const seed of seeds) {
    const first = out.length;
    add(seed);
    for (let i = first; i < out.length && !far; i++) {
      for (const { g } of walls) {
        const l = out[i];
        add([l[0] * g[0] + l[1] * g[3] + l[2] * g[6], l[0] * g[1] + l[1] * g[4] + l[2] * g[7], l[0] * g[2] + l[1] * g[5] + l[2] * g[8]]);
      }
    }
  }
  return { rows: out, far };
}

/**
 * The cuffs of a surface's funnels, read off its own piece: { row, at } with row·p = −sinh(how far the point p lies
 * beyond the cuff) and `at` a point beyond it. A funnel runs out to the rim between two walls. Crossing the second of
 * them, and bringing the copy behind it back onto the piece, the rim goes on at another such stretch, or on the same one
 * the other way; and so on round, until the first comes again. What has been crossed is then the slide once round the
 * funnel, and the cuff is the line it slides along.
 */
export function ownCuffs(walls) {
  const poly = clipKleinDomain(walls);
  if (!poly) return [];
  const n = poly.own.length, sides = [], arcs = [], out = [];
  for (let i = 0; i < n; i++) if (poly.own[i] >= 0) sides.push({ i, g: walls[poly.own[i]].g, ends: sideEnds(walls[poly.own[i]].w, poly.P[i], poly.P[(i + 1) % n]).map((p) => Math.atan2(p[1], p[0])) });
  // (a stretch of the rim, from the wall before it to the wall behind it. Where those two cross just beyond the rim, the
  // polygon has a corner there and no side)
  for (let k = 0; k < sides.length; k++) {
    const u = sides[k], v = sides[(k + 1) % sides.length], c = poly.P[v.i];
    if ((u.i + 1) % n !== v.i || c[0] * c[0] + c[1] * c[1] > 1 + 1e-7) arcs.push({ ends: [u.ends[1], v.ends[0]], g: [u.g, v.g] });
  }
  const apart = (a, b) => { const d = a - b; return Math.abs(d - 2 * Math.PI * Math.round(d / (2 * Math.PI))); };
  for (const first of arcs) {
    let arc = first, end = 1, h = null, lost = false;
    for (let step = 0; step < 2 * arcs.length; step++) {
      const g = arc.g[end], p = apply(inv(g), [Math.cos(arc.ends[end]), Math.sin(arc.ends[end]), 1]), at = Math.atan2(p[1], p[0]);
      h = h ? mul(h, g) : g;
      let best = Infinity, next = null, side = 0;
      for (const a of arcs) for (let e = 0; e < 2; e++) { const d = apart(a.ends[e], at); if (d < best) { best = d; next = a; side = e; } }
      if (!(best < 1e-3)) { lost = true; break; }
      arc = next; end = 1 - side;
      if (arc === first && end === 1) break;
    }
    if (lost) continue;
    // (the slide is exp of p → n × p, n the line's unit normal: read n off what is odd in it, pointing out to the rim)
    const back = inv(h), N = h.map((x, i) => 0.5 * (x - back[i])), l2 = N[7] * N[7] + N[2] * N[2] - N[3] * N[3];
    if (!(l2 > 1e-12)) continue;
    let d = first.ends[1] - first.ends[0];
    d -= 2 * Math.PI * Math.floor(d / (2 * Math.PI));
    const m = first.ends[0] + 0.5 * d, u = [Math.cos(m), Math.sin(m), 1];
    let v = [-N[7], N[2], N[3]].map((x) => x / Math.sqrt(l2)), c = u[0] * v[0] + u[1] * v[1] - v[2];
    if (c < 0) { v = v.map((x) => -x); c = -c; }
    // (the line's point from which the way straight out ends at the middle of the stretch: foot = u / c − v)
    const C = Math.cosh(FLARE_MIN), S = Math.sinh(FLARE_MIN);
    out.push({ row: [-v[0], -v[1], v[2]], at: v.map((x, i) => C * (u[i] / c - x) + S * x) });
  }
  return out;
}

/**
 * Where the ink ends on a copied piece with cusps or funnels, and the box of the fluid's grid for it. `tips`, `cuffs`:
 * the rows of fluid-veil.js. In a cusp the ink ends at the height at which it ends on the surface's own piece. In a
 * funnel it goes as far out as the grid can hold on the farthest copy, `most` at most: up to the distance `flare`
 * from the cuff. The box holds all of it. `z`, `at`: how far out the grid has to reach for what must be seen, the body
 * and FLARE_MIN beyond the cuffs, and the place there. Where it cannot, that is all (`holds` false).
 */
export function inkEnds(domain, sides, tips, cuffs, most) {
  const full = Math.exp(-TIP_INK[0]), gone = Math.exp(-TIP_INK[1]), end = Math.exp(-CORE_S_MAX);
  const rMax = cuffs.length ? KERNEL_FLARE_RMAX : KERNEL_CORE_RMAX;
  const zBox = (1 + domain.rBox ** 2) / (1 - domain.rBox ** 2);
  const zMax = (1 + rMax * rMax) / (1 - rMax * rMax), far = (l, p) => Math.asinh(-rowAt(l, p)), seen = [];
  let flare = most, at = ORIGIN;
  const look = (p) => {
    let least = Infinity, out = -Infinity;
    for (const l of tips) least = Math.min(least, rowAt(l, p));
    for (const r of cuffs) out = Math.max(out, far(r, p));
    // Raising the end of the fade must not make the whole piece fail
    // the tighter core limit. Keep sizing the actual box to the far end.
    const limit = least >= full ? zMax : zBox;
    if (least >= gone && p[2] > limit) {
      if (out <= FLARE_MIN && p[2] > at[2]) at = p;
      flare = Math.min(flare, out);
    }
    if (least >= end) seen.push([p, out]);
  };
  for (const sd of sides) {
    const m = Math.max(1, Math.ceil((sd.b - sd.a) / 0.06));
    for (let k = 0; k <= m; k++) look(sideAt(sd, sd.a + ((sd.b - sd.a) * k) / m));
  }
  if (at[2] > zMax) return { holds: false, z: at[2], at };
  // (and the edges of the box inside the piece: the horocycles at CORE_S_MAX, round discs' edges as in fluid-veil.js,
  // and the lines at the distance `flare` from the cuffs)
  const inside = (p) => domain.walls.every(({ w }) => p[2] * w[2] - p[0] * w[0] - p[1] * w[1] > p[2] - 1e-6);
  for (const l of tips) {
    const k = 1 / (l[2] + end), r = end * k;
    for (let j = 0; j < 48; j++) {
      const a = (Math.PI * j) / 24, p = fromDisc(-l[0] * k + r * Math.cos(a), -l[1] * k + r * Math.sin(a));
      if (p && inside(p)) seen.push([p, -Infinity]);
    }
  }
  for (const r of cuffs) for (const p of besideCuff(r, flare, 48)) if (inside(p)) seen.push([p, flare]);
  let x0 = 0, x1 = 0, y0 = 0, y1 = 0;
  for (const [p, out] of seen) {
    if (out > flare + 1e-6) continue;
    const k = 1 / (1 + p[2]), x = p[0] * k, y = p[1] * k;
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const px = Math.max(0.04, 0.06 * (x1 - x0)), py = Math.max(0.04, 0.06 * (y1 - y0));
  return { holds: true, z: at[2], at, flare, ...clampDomBox(Math.max(-0.98, x0 - px), Math.min(0.98, x1 + px), Math.max(-0.98, y0 - py), Math.min(0.98, y1 + py)) };
}

/** The point of the hyperbolic plane at the place x, y of the Poincaré disc; null on the rim and beyond. */
const fromDisc = (x, y) => { const d = 1 - x * x - y * y; return d > 1e-6 ? [(2 * x) / d, (2 * y) / d, (2 - d) / d] : null; };
