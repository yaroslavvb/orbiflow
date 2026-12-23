// handle-sheet.js — the sheet of the printed oo and ooo, cut evenly over the closed surface (handle-shape.js) and laid on it.
//
// The surface is 4g mirror images of one part (a hole's half, front or back). The sheet of Unfold is cut into the same parts,
// each a grid: `across` steps round the tube, from the hole's edge to the outline, and `along` steps from the cuff at the hole's
// far end to the two sides that meet in the middle of the front. The mesh that Unfold folds elsewhere (unfold-handle-mesh.js)
// lies in rings about the middle of the sheet: its longest steps fell on the outline, where a facet shows, and its shortest
// where nobody looks. Pure: no DOM, no WebGL.
//
//   handleSheet(W, across, along, ends) -> { n, U, piece, tri, part, hole, half, P, on, count }
//        U: each point's place in the cell's own frame; piece: 0 the back leaf, 1 the front (as in unfold-handle-mesh.js);
//        tri: the triangles, upright on the open tile. part: which point of the one part each is an image of, by the hole and the
//        half it is about; of the part: where its points lie in the cell (P), and which sides they are on (handle-shape.js, `on`)
//        ends: { cuff, roof, mid }: where the part's columns begin on the cuff and where they end on its two far sides, 0 .. 1 each,
//        and which of them ends in the middle; evenly in the cell where none are given (across even)
//   evenEnds(W, across, shape, band) -> such places, evenly far apart on the closed surface: no outline of it shows a facet
//   laySheet(sheet, shape, band)     -> every point of the sheet on the closed surface

import { apply, dist, frameToward, offAxis } from './hyp.js';
import { ON_RIM, ON_AXIS, ON_NOTCH } from './handle-shape.js';
import { smooth } from './gl-math.js';

const TAU = 2 * Math.PI;

/** A mesh's triangles as the pass draws them (gl3-printed.js): 16 bits an index where they do for its n points, else 32. */
export const indicesOf = (tri, n) => {
  const Kind = n > 65535 ? Uint32Array : Uint16Array;
  return tri instanceof Kind ? tri : Kind.from(tri);
};

/** The part of the cell: the half of the first hole that ends at the cuff b. at(l, h): its points, in the band whose axis is that cuff (l from the hole's corner). */
function partOf({ cell, units }) {
  const s = units[0].b, V = cell.verts, K = frameToward(V[s], V[(s + 1) % cell.k]), len = dist(V[s], V[(s + 1) % cell.k]);
  // (the cell is regular and its angles right ones: its middle is `rho` off the middle of the cuff, and the two sides of the part that
  //  meet there run through the middles of the cell's sides beside the cuff, `turn` to either side of the way to it)
  const { rho } = cell, tan = Math.tan(Math.PI / (2 * units.length)), ch = Math.cosh(rho), sh = Math.sinh(rho);
  const roof = (l) => { const t = Math.abs(l - len / 2); return Math.asin((Math.cosh(t) * sh - Math.sinh(t) / tan) / ch); };
  return { len, high: Math.atan(Math.sinh(rho)), roof, at: (l, h) => apply(K, offAxis(l, Math.asinh(Math.tan(h)))) };
}

export function evenEnds(W, across, shape, band) {
  const { len, high, roof, at } = partOf(W), fine = 160;
  /** The line from l = a to l = b (shares of the cuff), whose points lineAt gives, on the surface: its length, and where each of so many even steps ends. */
  const along = (a, b, lineAt, on) => {
    const L = [], far = [0];
    let was = null;
    for (let i = 0; i <= fine; i++) {
      const s = a + ((b - a) * i) / fine, v = band(lineAt(s)), q = shape.place(Math.atanh(v[0] / v[2]), Math.atan(v[1]), on(s), [0, 0, 0]);
      if (was) far.push(far[i - 1] + Math.hypot(q[0] - was[0], q[1] - was[1], q[2] - was[2]));
      L.push(s); was = q;
    }
    const even = (steps) => {
      const out = [a];
      for (let k = 1, i = 1; k < steps; k++) {
        const want = (far[fine] * k) / steps;
        while (i < fine && far[i] < want) i++;
        out.push(L[i - 1] + ((L[i] - L[i - 1]) * (want - far[i - 1])) / (far[i] - far[i - 1] || 1));
      }
      return [...out, b];
    };
    return { length: far[fine], even };
  };
  const rim = (s) => (s === 0 || s === 1 ? ON_RIM : 0), top = (s) => at(len * s, s === 0.5 ? high : roof(len * s));
  const cuff = along(0, 1, (s) => at(len * s, 0), (s) => ON_AXIS | rim(s)), near = along(0, 0.5, top, (s) => ON_AXIS | rim(s) | (s === 0.5 ? ON_NOTCH : 0)), off = along(0.5, 1, top, (s) => ON_NOTCH | rim(s) | (s === 0.5 ? ON_AXIS : 0));
  const mid = Math.max(2, Math.min(across - 2, Math.round((across * near.length) / (near.length + off.length))));
  return { mid, cuff: cuff.even(across), roof: [...near.even(mid), ...off.even(across - mid).slice(1)] };
}

export function handleSheet(W, across, along, ends = null) {
  const { cell } = W, g = W.units.length, na = across, nb = along, wide = na + 1, mid = ends ? ends.mid : na / 2, { len, high, roof, at } = partOf(W);
  const count = wide * (nb + 1), P = new Float64Array(3 * count), on = new Uint8Array(count);
  for (let i = 0; i <= na; i++) for (let j = 0; j <= nb; j++) {
    // (each column goes from its place on the cuff over to its place on the far sides)
    const v = j * wide + i, w = smooth(j / nb), l = len * (ends ? (1 - w) * ends.cuff[i] + w * ends.roof[i] : i / na);
    P.set(at(l, ((j === nb && i === mid ? high : roof(l)) * j) / nb), 3 * v);
    on[v] = (i === 0 || i === na ? ON_RIM : 0) | (j === 0 || (j === nb && i <= mid) ? ON_AXIS : 0) | (j === nb && i >= mid ? ON_NOTCH : 0);
  }
  // the parts' points on the two sides that meet in the middle are shared; so are both leaves' on the hinge, the first hole's edge
  const U = [], piece = [], part = [], hole = [], half = [], tri = [], seen = new Map();
  const first = cell.psi[W.units[0].inner], axis = [Math.cos(first), Math.sin(first)];
  function point(pc, u, sg, i, j) {
    const v = j * wide + i;
    let key = '';
    if (j === nb) key = i === mid ? `${pc}o` : i < mid ? `${pc}a${u}.${i}` : `${pc}d${sg > 0 ? u : (u + g - 1) % g}.${i}`;
    if (u === 0 && i === 0) key = `h${sg * (nb - j)}`;
    const old = key && seen.get(key);
    if (old !== undefined && key) return old;
    // the part's mirror image in the first hole's axis, and turned to the hole u
    let x = P[3 * v], y = P[3 * v + 1];
    if (sg < 0) { const t = 2 * (x * axis[0] + y * axis[1]); x = t * axis[0] - x; y = t * axis[1] - y; }
    const a = (TAU * u) / g, c = Math.cos(a), d = Math.sin(a), id = piece.length;
    U.push(c * x - d * y, d * x + c * y, P[3 * v + 2]); piece.push(u === 0 && i === 0 ? 0 : pc); part.push(v); hole.push(u); half.push(sg);
    if (key) seen.set(key, id);
    return id;
  }
  for (const pc of [0, 1]) for (let u = 0; u < g; u++) for (const sg of [1, -1]) {
    const id = Array.from({ length: count }, (_, v) => point(pc, u, sg, v % wide, Math.floor(v / wide))), flip = (sg > 0) !== (pc === 0);
    const put = (a, b, c) => { if (flip) tri.push(id[a], id[c], id[b]); else tri.push(id[a], id[b], id[c]); };
    for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) {
      const p = j * wide + i, q = p + 1, r = p + wide, t = r + 1;
      if (i < mid) { put(p, q, r); put(q, t, r); } else { put(p, q, t); put(p, t, r); }
    }
  }
  const n = piece.length;
  return { n, U: Float64Array.from(U), piece: Uint8Array.from(piece), part: Uint32Array.from(part), hole, half, P, on, count, tri: indicesOf(tri, n) };
}

/**
 * Where each point of the sheet lies on the closed surface: out, 3 numbers a point. shape: handle-shape.js's; band: a point of the
 * part, from the cell to the pattern at the Lengths the surface opens with, seen from the hole's cuff: [sinh l cosh q, sinh q, …].
 */
export function laySheet(sheet, shape, band, out = new Float32Array(3 * sheet.n)) {
  const { count, P, on, part, hole, half, piece, n } = sheet, at = new Float64Array(3 * count), p = [0, 0, 0], g = shape.g;
  for (let v = 0; v < count; v++) {
    const b = band([P[3 * v], P[3 * v + 1], P[3 * v + 2]]);
    shape.place(Math.atanh(b[0] / b[2]), Math.atan(b[1]), on[v], p);
    at[3 * v] = p[0]; at[3 * v + 1] = p[1]; at[3 * v + 2] = p[2];
  }
  for (let i = 0; i < n; i++) {
    const v = 3 * part[i], a = (TAU * hole[i]) / g, c = Math.cos(a), d = Math.sin(a), y = half[i] * at[v + 1];
    out[3 * i] = c * at[v] - d * y; out[3 * i + 1] = d * at[v] + c * y; out[3 * i + 2] = piece[i] ? at[v + 2] : -at[v + 2];
  }
  return out;
}
