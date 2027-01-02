// pane.js — Extracts a convex Dirichlet tile (with glued edges and spinor maps) from tree.js for the Poincaré pane.

import { FLIP_X, mul, inv, apply, flipOf, dist, toOrigin } from './hyp.js';
import { tilesWithin } from './tile-walk.js';
import { areaOf, areaOfState, geometry, cusped, funnelled } from './tree.js';
import { GH } from './vendor/psu.js';
import { makeDomain } from './vendor/sym/domains.js';
import { analyse } from './vendor/sym/orbifold.js';

/** How far the look for copies of the standing hexagon goes, try after try; and how far any copy is taken (cosh of the distance). */
const REACHES = [5.2, 6.6, 8, 9.4], Z_FAR = Math.cosh(13);
/** A product g = a b is taken only if its own height is more than this part of the product of theirs (what is left of it after the cancelling is then sound to 1e-12). */
const SOUND = 1e-4;
/** Where p0 stands in the standing hexagon: off its middle, towards two of its corners by unlike amounts (nothing of the surface's own symmetry passes through such a point). */
const NUDGE = [0.137, 0.059];

const stateOf = (m) => (m && m.st ? m.st : m);
/** The area of the model's surface (also accepts a raw hyperbolic state). */
export const surfaceArea = (m) => {
  const st = stateOf(m);
  if (st.elementary) return 0;
  if (st.mirrorDouble === 'poly' || st.mirrorDouble === 'cone-crown') return areaOf(st.orders, 0, [st.corners || []]);
  if (st.mirrorDouble === 'half-funnel') return areaOf([], 0, st.corners && st.corners.length ? [st.corners] : [], 0, st.halfFunnels || 0);
  return areaOfState(st);
};

/**
 * A motion of the hyperbolic plane (3 x 3 on the hyperboloid, turning the plane over or not) as the spinor the pane
 * works with: w -> (a w + b) / (conj(b) w + conj(a)), after w -> conj(w) when flip. Read off the entries (the pane's
 * own so21ToPSU goes through a boost and loses the far ones).
 */
export function spinorOf(M) {
  const flip = flipOf(M) < 0, s = flip ? -1 : 1;
  // a^2 and a b, from which a (either root: a spinor is known up to sign) and b
  const a2r = (M[0] + s * M[4]) / 2, a2i = (M[3] - s * M[1]) / 2, abr = M[2] / 2, abi = M[5] / 2;
  const r = Math.hypot(a2r, a2i), ar = Math.sqrt(Math.max(0, (r + a2r) / 2)), ai = (a2i < 0 ? -1 : 1) * Math.sqrt(Math.max(0, (r - a2r) / 2));
  const d = ar * ar + ai * ai || 1;
  // b = (a b) / a = (a b) conj(a) / |a|^2
  return [ar, ai, (abr * ar + abi * ai) / d, (abi * ar - abr * ai) / d, flip ? 1 : 0];
}

/** A set of points of the plane, each with a hand: has this one been met? (By its place in the disc, to a tolerance that follows the disc's scale.) */
class Seen {
  constructor() { this.map = new Map(); }
  add(w, flip) {
    const k = 1 / (1 + w[2]), x = w[0] * k, y = w[1] * k, Q = 65536, ix = Math.floor(x * Q), iy = Math.floor(y * Q), tol = 1e-9 + 2e-6 * (1 - x * x - y * y);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const cell = this.map.get((ix + dx) * 262144 + (iy + dy) + (flip ? 0.5 : 0));
      if (cell) for (let q = 0; q < cell.length; q += 2) if (Math.abs(cell[q] - x) < tol && Math.abs(cell[q + 1] - y) < tol) return false;
    }
    const key = ix * 262144 + iy + (flip ? 0.5 : 0), cell = this.map.get(key);
    if (cell) cell.push(x, y); else this.map.set(key, [x, y]);
    return true;
  }
}

const hyp = (q) => { const k = 1 / Math.sqrt(Math.max(1e-300, 1 - q[0] * q[0] - q[1] * q[1])); return [q[0] * k, q[1] * k, k]; };

/**
 * The convex polygon of all points nearer to the origin than to any w (points of the hyperboloid, in a frame with p0
 * at the origin), in the Klein picture, where the lines half-way are straight: X w0 + Y w1 <= w2 - 1.
 * Returns { P: [[X, Y]], own: [index into ws of the copy each edge is half-way to, or -1], rho }.
 */
function clipAll(ws) {
  // (a square round the whole disc to start from: its sides are cut away once the copies close round the origin.
  // A polygon with its corners ON the rim would not do: its sides pass within 3 or 4 of the middle)
  let P = [[-1.01, -1.01], [1.01, -1.01], [1.01, 1.01], [-1.01, 1.01]], own = [-1, -1, -1, -1];
  const order = ws.map((w, i) => i).sort((a, b) => ws[a][2] - ws[b][2]);
  let r2 = 4;
  for (const k of order) {
    const w = ws[k];
    // a copy farther than twice the polygon's reach cuts nothing off
    const rho = r2 < 1 ? Math.atanh(Math.min(1 - 1e-15, Math.sqrt(r2))) : 18;
    if (w[2] > Math.cosh(2 * rho) * (1 + 1e-9)) break;
    const nx = w[0], ny = w[1], rhs = w[2] - 1, n = P.length, s = new Array(n);
    let cut = false;
    for (let i = 0; i < n; i++) { s[i] = P[i][0] * nx + P[i][1] * ny - rhs; if (s[i] > 1e-12 * (1 + w[2])) cut = true; }
    if (!cut) continue;
    const eps = 1e-12 * (1 + w[2]), Q = [], qo = [];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ina = s[i] <= eps, inb = s[j] <= eps;
      if (ina) { Q.push(P[i]); qo.push(own[i]); }
      if (ina !== inb) {
        const t = s[i] / (s[i] - s[j]), X = [P[i][0] + t * (P[j][0] - P[i][0]), P[i][1] + t * (P[j][1] - P[i][1])];
        Q.push(X); qo.push(ina ? k : own[i]);
      }
    }
    if (Q.length < 3) return null;
    P = Q; own = qo;
    r2 = 0;
    for (const q of P) r2 = Math.max(r2, q[0] * q[0] + q[1] * q[1]);
  }
  // (edges too short to be edges: three lines half-way that pass through one point leave one of no length)
  const keepP = [], keepO = [], n = P.length;
  const inside = (q) => q[0] * q[0] + q[1] * q[1] < 1 - 1e-12;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (own[i] < 0 || !inside(P[i]) || !inside(P[j]) || dist(hyp(P[i]), hyp(P[j])) > 1e-7) { keepP.push(P[i]); keepO.push(own[i]); } }
  return { P: keepP, own: keepO, closed: keepO.every((k) => k >= 0) && keepP.every(inside), rho: r2 < 1 ? Math.atanh(Math.min(1 - 1e-15, Math.sqrt(r2))) : 18 };
}

/** Why the last tileOf() gave no tile (for the tests and for looking into one). */
let lastFail = '';
const fail = (why) => { lastFail = why; return null; };
/**
 * The polygon as the pane's tile: corners, edges with what each is glued to, the gluings. null (with the reason in
 * lastFail) if an edge has no partner or the corners do not close up as analyse() requires: then a copy is still
 * missing, and the search goes on.
 */
function tileFrom(poly, els, Ci, C, p0) {
  const P = poly.P, own = poly.own, corners = [], edges = [], gOf = [], n = P.length;
  const involution = (e) => { const w2 = apply(e.g, e.w); return Math.hypot(w2[0], w2[1]) < 1e-6 * w2[2]; };
  for (let i = 0; i < n; i++) {
    const e = els[own[i]], a = hyp(P[i]), b = hyp(P[(i + 1) % n]);
    corners.push(a);
    if (involution(e)) {
      if (e.flip) { edges.push({ mirror: true }); gOf.push(e); continue; }
      // a half turn: the edge is glued to itself about its middle, which is the turn's centre
      const mid = GH.norm([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
      edges.push({ to: edges.length + 1, rev: false }); gOf.push(e);
      corners.push(mid);
      edges.push({ to: edges.length - 1, rev: false }); gOf.push(e);
      continue;
    }
    edges.push({ owner: own[i] }); gOf.push(e);
  }
  // an edge half-way to g(p0) is glued to the edge half-way to g^-1(p0)
  for (let i = 0; i < edges.length; i++) {
    if (edges[i].owner === undefined) continue;
    const e = gOf[i], back = apply(inv(e.g), [0, 0, 1]);
    let j = -1;
    for (let q = 0; q < edges.length; q++) if (q !== i && edges[q].owner !== undefined && gOf[q].flip === e.flip && dist(gOf[q].w, back) < 1e-6 * (1 + back[2])) { j = q; break; }
    if (j < 0) return fail('an edge with no edge to be glued to');
    edges[i] = { to: j, rev: e.flip, owner: edges[i].owner };
  }
  for (const e of edges) delete e.owner;
  // Keep the tile centered at origin (via C/Ci) so pane boundary walks avoid large-coordinate cancellation.
  const maps = gOf.map((e) => e.g);
  const D = makeDomain(GH, corners, edges, { at: [0, 0, 1] });
  let A;
  try { A = analyse(D); } catch (e) { return fail('analyse: ' + (e && e.message)); }
  return { D, A: { ...A, maps, maps2: maps.map(spinorOf) }, C, Ci, p0, n: edges.length };
}

/**
 * The Dirichlet tile of the model's pattern, about a point of the pair of pants the picture stands on.
 * null if none is found (lastFail says why): then the page draws the pattern in its own way.
 */
export function tileOf(m, log = null, from = 0) {
  lastFail = '';
  if (!m) return null;
  if (!m.kind && m.pants && m.cuts) m = { kind: 'H', st: m, geo: geometry(m) };
  if (m.kind !== 'H') return null;
  // (a surface with a cusp, or with a corner at infinity: its tile reaches the rim of the disc, which the pane's tiles do not; the page draws it itself)
  if (cusped(m.st)) { lastFail = 'a surface with a cusp is drawn by the page itself'; return null; }
  if (funnelled(m.st) || m.st.elementary) { lastFail = 'a surface with a funnel has no compact tile'; return null; }
  const geo = m.geo || geometry(m.st), st = geo.st;
  let rootY = st.root;
  if (geo.hex[rootY].flat) {
    const nf = geo.hex.findIndex((Hx) => !Hx.flat);
    if (nf >= 0) rootY = nf;
  }
  const H = geo.hex[rootY], M0 = geo.M[rootY], target = surfaceArea(m);
  const rootTop = !!(st.pants[rootY][1] && st.pants[rootY][1].twin);
  const rootAllPar = st.mirrorDouble === 'poly' || ((st.mirrorDouble === 'cone-crown' || st.mirrorDouble === 'two-border') && !rootTop);
  const allowFlip = !!(st.B || st.X || st.mirrorDouble);
  // p0: in the standing hexagon, off its middle (and away from the x = 0 symmetry axis when standing on a symmetric top pants)
  const c = H.centre, v0 = H.verts[0], v1 = H.verts[Math.floor(H.verts.length / 2)];
  let local = GH.norm([c[0] + NUDGE[0] * (v0[0] - c[0]) + NUDGE[1] * (v1[0] - c[0]), c[1] + NUDGE[0] * (v0[1] - c[1]) + NUDGE[1] * (v1[1] - c[1]), c[2] + NUDGE[0] * (v0[2] - c[2]) + NUDGE[1] * (v1[2] - c[2])]);
  if (rootTop && Math.abs(local[0]) < 1e-3) {
    const vSide = H.verts.find((v) => Math.abs(v[0]) > 1e-3) || v0;
    local = GH.norm([c[0] + 0.17 * (vSide[0] - c[0]), c[1] + 0.17 * (vSide[1] - c[1]), c[2] + 0.17 * (vSide[2] - c[2])]);
  }
  const p0 = apply(M0, local), C = toOrigin(p0), Ci = inv(C);
  // (the same tiling seen from p0: the walk for copies is then round p0, wherever in the picture the page stands)
  const geoC = geometry({ ...st, view: mul(C, st.view) }), M0ci = inv(geoC.M[rootY]);
  // the symmetries, each as its motion in the frame that has p0 at the origin
  const els = [], seen = new Seen();
  seen.add([0, 0, 1], false);
  // (whether a symmetry turns the plane over is kept as a fact, from the tile it was read off and through every
  // product: far out a determinant is rounding)
  const take = (g, flip) => {
    const w = [g[2], g[5], g[8]];
    if (!(w[2] < Z_FAR) || !Number.isFinite(w[0] + w[1] + w[2])) return;
    // (a point that has left the hyperboloid is rounding gone wild: not a copy)
    if (!(w[2] >= 1) || Math.abs(w[0] * w[0] + w[1] * w[1] - w[2] * w[2] + 1) > 1e-9 * w[2] * w[2]) return;
    if (seen.add(w, flip)) els.push({ g, w, flip });
  };
  // The copies near by are read off the engine's tiles; the farther ones are products. A short reach finds the
  // symmetries of a small surface at once. On a large one (several handles) the near copies do not yet go round every
  // handle, and no product of them ever will: then the reach is lengthened.
  // (`from`: the reach that found the last tile of this surface; while a slider moves, the search starts there)
  let rounds = 0;
  for (const reach of REACHES) {
    if (reach < from - 1e-9) continue;
    const z = Math.cosh(reach);
    for (const t of tilesWithin(geoC, z)) {
      if (t.y !== rootY) continue;
      if (t.par === 0 || rootAllPar) {
        const g = mul(t.M, M0ci), flip = flipOf(g) < 0;
        if (!flip || allowFlip) take(g, flip);
        if (rootTop && t.par === 0) {
          const gf = mul(mul(t.M, FLIP_X), M0ci);
          take(gf, !flip);
        }
      }
    }
    if (!els.length) continue;
    // (for the products: the nearest few of them; all of them would be thousands on a large surface)
    const near = els.slice().sort((a, b) => a.w[2] - b.w[2]).slice(0, 48);
    for (let k = 0; k < 5; k++, rounds++) {
      const poly = clipAll(els.map((e) => e.w));
      if (!poly) return fail('the copies leave no room');
      const closed = poly.closed, area = closed ? Math.abs(GH.area(poly.P.map(hyp))) : Infinity;
      if (log) log({ reach, round: rounds, els: els.length, n: poly.P.length, closed, area, target, rho: poly.rho });
      // near enough to the surface's area to be the tile: it is one if every edge has its partner and the corners close. (About the middle pair of ooo, where that opens, the copies that are met last cut off a sliver of 5e-6: left on,
      // the tile had two edges too few, and two of its others lay 2.5e-3 beside their partners. Every other tile has its area to 5e-9)
      if (closed && Math.abs(area - target) < 1e-7 * (1 + target)) {
        const T = tileFrom(poly, els, Ci, C, p0);
        if (T) return { ...T, rounds, reach };
      } else if (closed && area < target) return fail('smaller than the surface: ' + area + ' of ' + target);
      // not all of its copies are here yet: the products of those that own an edge, with each other and with the near ones
      const owners = [...new Set(poly.own.filter((q) => q >= 0))].map((q) => els[q]), zmax = Math.min(Z_FAR, Math.cosh(2 * Math.min(6.6, poly.rho) + 0.6));
      const before = els.length;
      for (const a of owners) for (const b2 of owners.concat(near)) {
        // (a product of two far motions that nearly undo each other is rounding: its entries are known to about
        // 1e-16 of the product of theirs. Such a one is left out; the near copy it stands for is found otherwise)
        const lim = SOUND * a.g[8] * b2.g[8];
        const g = mul(a.g, b2.g);
        if (g[8] <= zmax && g[8] > lim) take(g, a.flip !== b2.flip);
        const h = mul(b2.g, a.g);
        if (h[8] <= zmax && h[8] > lim) take(h, a.flip !== b2.flip);
      }
      if (els.length === before) break;                                     // (nothing new from products: a longer reach)
      if (els.length > 20000) return fail('too many copies');
    }
  }
  return fail(lastFail || 'no tile of the surface\'s area within reach');
}
