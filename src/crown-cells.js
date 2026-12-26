// crown-cells.js — what a crown has past its neck (tree.js): the ground between the neck and the mirrors, and a cell round each of the mirrors'
// corners, for the print that fills a feature's ground (prints.js, the Pebbles).
//
// The rims of collars-h.js are measured from the neck outward alone, as the chainmail hangs, and a corner is no feature to them. The Pebbles left
// all that lies past the neck black, half of the disc on 22∗∞, until Fri 25 Dec 2026. Here the places that are as far from one thing as from
// another are told in closed form, by what stands in the crown's collar: under a slider they are worked out again at every step.

import { apply, inv, mul, mdot, posOf, tx, ty } from './hyp.js';
import { cornerBase, ringCount, softenArr, RMAX, CUSP_DEEP, RING, ROUND, BAND, SOFT } from './collars-h.js';

/** The way out from a line, a point or a horocycle: at the distance r it stands at e^r A + e^-r B. Out of the neck at u, inward; out of a corner at the angle u; out of a cusp at the place u of its horocycle. */
const fromNeck = (u) => { const s = Math.sinh(u) / 2, c = Math.cosh(u) / 2; return [[s, -0.5, c], [s, 0.5, c]]; };
const fromPoint = (u) => { const c = Math.cos(u) / 2, s = Math.sin(u) / 2; return [[c, s, 0.5], [-c, -s, 0.5]]; };
const fromCusp = (u) => { const q = (u * u) / 2; return [[u, 0.5 - q, 0.5 + q], [0, -0.5, 0.5]]; };
/** How far along such a way it is as far to the thing x as back to where it began: to a line (`v` its normal, this side of it), a point, a horocycle; or to where it meets a line (a `wall`). Infinity: nowhere. */
function halfway([A, B], { v, is }) {
  const a = mdot(A, v), b = mdot(B, v);
  let far = b, near = -a;
  if (is === 'line') { far = 0.5 + b; near = 0.5 - a; } else if (is === 'point') { far = -0.5 - b; near = 0.5 + a; } else if (is === 'cusp') { far = -b; near = 1 + a; }
  return near > 0 && far > 0 ? Math.log(far / near) / 2 : Infinity;
}

/**
 * What a crown has past its neck, the cut `id`, as the side `sd` of the neck sees it that looks out (geo.sides). Each part is told as rims() tells a feature to its `make`
 * (collars-h.js), at the share `share` of the way to the wall:
 *   inside(u)   how far from the neck the crown's own ground goes on, at the place u along it in the frame of a row: to the mirror, or to halfway to a corner
 *   corners     [info], a cell round each corner k (key 'k0', ...) in the frame that the scene draws it in: to halfway to the neck and to the other corners
 */
export function crownCells({ st, geo }, id, sd, share = 1) {
  const len = st.cuts[id].len, home = geo.hex[sd.y], Ki = inv(home.end[sd.i].K), walls = [], corners = [];
  // (a thing comes again a turn on: the nearest of its turns counts)
  const off = (u) => u - len * Math.round(u / len);
  const crossed = (r) => (r.via.mirror === undefined && r.via.cut !== undefined ? String(r.via.cut) : null);
  // (the pairs of pants of the collar, from the neck on: over an arc from one to the next, and never back)
  const go = (y, par, M, from) => {
    const H = geo.hex[y], pp = st.pants[y], top = !!pp[1].twin;
    for (const w of top ? [[1, 0, 0]] : H.w) {
      const n = apply(M, w), g = Math.abs(n[1]), u = Math.atanh(n[0] / n[2]);
      if (g > 1 + 1e-12 && n[1] * n[2] < 0 && !walls.some((x) => Math.abs(off(u - x.u)) < 1e-7 && Math.abs(x.v[1] - g) < 1e-7 * g)) walls.push({ u, is: 'wall', v: n[1] > 0 ? n : n.map((x) => -x) });
    }
    pp.forEach((e, i) => {
      if (e.k === undefined) return;
      const T = cornerBase(H, i, top), cusp = H.end[i].kind === 'cusp', F0 = mul(M, top && par ? mul(H.refl[(i + 1) % 3], T) : T), at = (F) => (cusp ? apply(F, [0, -1, 1]) : posOf(F));
      const v0 = at(F0), u0 = Math.atanh(v0[0] / v0[2]), F1 = mul(tx(off(u0) - u0), F0), F = cusp ? mul(F1, ty(-CUSP_DEEP)) : F1, v = at(F);
      // (the pairs of pants lie over the mirrors: of a corner's places the nearest is the one on this side)
      const was = corners.findIndex((c) => c.k === e.k);
      if (was < 0 || v[1] > corners[was].v[1] + 1e-9) corners[was < 0 ? corners.length : was] = { k: e.k, order: st.corners[e.k], F, u: Math.atanh(v[0] / v[2]), is: cusp ? 'cusp' : 'point', v };
    });
    for (const r of geo.nb[y][par]) { const c = crossed(r); if (c !== null && c !== from) go(r.y, r.par, mul(M, r.M), c); }
  };
  for (const par of [0, 1]) for (const r of geo.nb[sd.y][par]) if (r.via.i === sd.i && crossed(r) === String(id)) go(r.y, r.par, mul(par ? mul(Ki, home.refl[(sd.i + 1) % 3]) : Ki, r.M), String(id));
  const things = [...walls, ...corners], inside = (u) => things.reduce((r, x) => Math.min(r, halfway(fromNeck(x.u + off(u - x.u)), x)), RMAX);
  return { inside: (u) => share * inside(u), corners: corners.map((c) => cornerCell(c, things, len, share)) };
}

/** The cell of the corner c among the crown's `things`, in the frame that the scene draws it in: `info`, as rims() tells one of a cone point or of a cusp. */
function cornerCell(c, things, len, share) {
  const Fi = inv(c.F), cusp = c.is === 'cusp', neck = apply(Fi, [0, -1, 0]), way = cusp ? fromCusp : fromPoint, key = 'k' + c.k;
  // (every other corner, a turn on either way too; and the mirrors that do not go through this one, past which it would meet its own image)
  const others = things.flatMap((q) => [-1, 0, 1].map((by) => ({ is: q.is, v: apply(tx(by * len), q.v), self: q === c && !by }))).filter((q) => !q.self && (q.is !== 'wall' || Math.abs(mdot(q.v, c.v)) > 1e-7 * c.v[2])).map((q) => ({ is: q.is, v: apply(Fi, q.v) }));
  // (mirrors go through a corner at every `half`, one along its frame, and the cell is the same on both sides of each: it is told between the two that have the neck between them)
  const turn = cusp ? Math.exp(-CUSP_DEEP) : 2 * Math.PI, half = turn / 2 / (cusp ? 1 : c.order), first = half * Math.floor((cusp ? neck[0] / (neck[1] + neck[2]) : Math.atan2(-neck[1], -neck[0])) / half);
  const n = cusp ? BAND : ringCount(c.order, RING), h = turn / n, from = cusp ? -turn / 2 : 0, blur = cusp ? (SOFT / (h / turn)) ** 2 : (ROUND / h) ** 2, down = ty(-CUSP_DEEP);
  const rs = Array.from({ length: n }, (_, k) => {
    const t = (from + h * k - first) / (2 * half), out = way(first + 2 * half * Math.abs(t - Math.round(t)));
    return share * others.reduce((r, x) => Math.min(r, halfway(out, x)), Math.min(RMAX, halfway(out, { is: 'line', v: neck })));
  });
  const info = { key, order: c.order, n, rs, round: (a) => softenArr(a, blur) };
  if (cusp) return { ...info, kind: 'cusp', open: true, i0: -n / 2, floor: -9, gap: (r) => h * Math.exp(r), reach: (r) => Math.max(0, r - CUSP_DEEP), pt: (k, r) => { const [A, B] = fromCusp(from + h * k), e = Math.exp(r); return apply(down, A.map((a, i) => a * e + B[i] / e)); } };
  return { ...info, kind: 'cone', open: false, gap: (r) => h * Math.sinh(r), reach: (r) => r, pt: (k, r) => [Math.sinh(r) * Math.cos(h * k), Math.sinh(r) * Math.sin(h * k), Math.cosh(r)] };
}
