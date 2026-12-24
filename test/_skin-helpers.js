// _skin-helpers.js — what the tests of the painted figure share (skin-sheet.test.js): a place of the sheet as a vector, which of its
// points are sewn into one, and how far apart two places are on the surface itself, over the group of its pattern.
import { makeModel, parseSignature, cutsOf, setLen, setTw, pan } from '../src/model.js';
import { apply, dist, inv, mul, triArea, FLIP_X, I3 } from '../src/hyp.js';
import { geometry, seamsMirror } from '../src/tree.js';
import { locate } from '../src/tile-locate.js';
import { flatDomain } from '../src/fluid-domain-flat.js';
import { ROSETTE_CELL, rosetteOfKey } from '../src/euclid-rosette.js';
import { sphereGroup } from '../src/sphere.js';

export { makeModel, parseSignature, cutsOf, setLen, setTw };

/** Slide the pattern in its picture by d. */
export function moveView(m, d) {
  if (m.kind === 'H') pan(m, [0, 0, 1], [Math.sinh(d), 0, Math.cosh(d)]);
  else pan(m, [0, 0, 1], m.kind === 'E' ? [d, 0, 1] : [Math.sin(d), 0, Math.cos(d)]);
}

/** The place of the sheet's point i as a vector of its flat picture. */
export function vectorOf({ kappa, mesh }, i) {
  const { uv } = mesh.at(1), x = uv[2 * i], y = uv[2 * i + 1];
  if (!kappa) return [x, y, 1];
  const r = x * x + y * y, k = 1 / (1 - kappa * r);
  return [2 * x * k, 2 * y * k, (1 + kappa * r) * k];
}

/**
 * Pairs of points of the sheet that stand in one place on the figure, `most` of them, evenly picked. Points that lie close on the flat tile are none:
 * the rows of a handle's mouth are finer than the figure's own numbers, a cusp is a needle, and a spike's tip is one point of the figure for a few of the sheet's.
 */
export function sewnPairs({ mesh }, most) {
  const { pos, tile } = mesh.at(1), at = new Map(), out = [], n = pos.length / 3;
  let size = 0;
  for (let i = 0; i < n; i++) size = Math.max(size, Math.hypot(tile[2 * i], tile[2 * i + 1]));
  for (let i = 0; i < n; i++) {
    const k = [0, 1, 2].map((x) => Math.round(pos[3 * i + x] * 1e5)).join(), j = at.get(k);
    if (j === undefined) at.set(k, i);
    else if (Math.hypot(tile[2 * i] - tile[2 * j], tile[2 * i + 1] - tile[2 * j + 1]) > 0.2 * size) out.push([j, i]);
  }
  const step = Math.max(1, Math.floor(out.length / most));
  return out.filter((_, k) => k % step === 0);
}

const grounds = new WeakMap();
/** How far apart two points of the home frame are on the hyperbolic surface: over the motions that carry the tile of the one onto a tile near the other. */
function apartH(m, a, b) {
  if (!grounds.has(m.geo)) grounds.set(m.geo, geometry({ ...m.st, view: I3.slice() }));
  const geo = grounds.get(m.geo), x = locate(geo, a, null, 60000, null, 1e-7, true), y = locate(geo, b, null, 60000, null, 1e-7, true);
  if (!x || !y) return 0;                                                      // (in a funnel, which no tile holds)
  const near = [{ y: y.y, par: y.par, M: y.M, far: 0 }], seen = new Set();
  let best = dist(a, b);
  for (let k = 0; k < near.length && best > 1e-5; k++) {
    // (the seams of a crown's lower pairs of pants are mirrors, on every surface: weave.js)
    const t = near[k], same = t.y === x.y && (t.par === x.par || seamsMirror(geo.st) || geo.st.pants[t.y].some((e) => e.k !== undefined));
    if (same) {
      best = Math.min(best, dist(apply(mul(t.M, inv(x.M)), a), b));
      // (a crown's top pair of pants is its own mirror image)
      if (geo.st.pants[t.y][1].twin) best = Math.min(best, dist(apply(mul(mul(t.M, FLIP_X), inv(x.M)), a), b));
    }
    if (t.far < 3) for (const r of geo.nb[t.y][t.par]) {
      const M = mul(t.M, r.M), key = r.y + ':' + r.par + ':' + apply(M, geo.hex[r.y].centre).map((v) => v.toFixed(5)).join();
      if (!seen.has(key)) { seen.add(key); near.push({ y: r.y, par: r.par, M, far: t.far + 1 }); }
    }
  }
  return best;
}
/** On a rosette: over the turns about its point, and with a mirror over their mirror images. */
function apartRosette({ n, mirror }, a, b) {
  const c = ROSETTE_CELL / 2, r = Math.hypot(b[0] - c, b[1] - c), s = Math.hypot(a[0] - c, a[1] - c), to = Math.atan2(b[1] - c, b[0] - c), from = Math.atan2(a[1] - c, a[0] - c), one = (2 * Math.PI) / n;
  const off = (d) => Math.abs(d - one * Math.round(d / one)), d = Math.min(off(to - from), mirror ? off(to + from - Math.PI) : Infinity);
  return Math.hypot(r - s, 2 * Math.sqrt(r * s) * Math.sin(d / 2));
}
function apartE(m, a, b) {
  const rosette = m.st.rosette && rosetteOfKey(m.st.key);
  if (rosette) return apartRosette(rosette, a, b);
  const D = flatDomain(m, '', false, null);
  let best = Infinity;
  for (const g of D.syms) {
    const x = g.A[0] * a[0] + g.A[1] * a[1] + g.t[0] * D.e1[0] + g.t[1] * D.e2[0] - b[0], y = g.A[2] * a[0] + g.A[3] * a[1] + g.t[0] * D.e1[1] + g.t[1] * D.e2[1] - b[1];
    let u = D.inv[0] * x + D.inv[1] * y, v = D.inv[2] * x + D.inv[3] * y;
    u -= Math.round(u); v -= Math.round(v);
    best = Math.min(best, Math.hypot(u * D.e1[0] + v * D.e2[0], u * D.e1[1] + v * D.e2[1]));
  }
  return best;
}
const apartS = (m, a, b) => Math.min(...sphereGroup(m.st).group.map((g) => { const p = apply(g, a); return Math.hypot(p[0] - b[0], p[1] - b[1], p[2] - b[2]); }));

/** How far apart the sheet's points a and b are on the surface (each a number, or a point of the home frame), as places of the pattern. */
export function apartOn(m, shape, a, b) {
  const [p, q] = [a, b].map((x) => (typeof x === 'number' ? apply(shape.home, vectorOf(shape, x)) : x));
  return m.kind === 'H' ? apartH(m, p, q) : m.kind === 'E' ? apartE(m, p, q) : apartS(m, p, q);
}

/** The area of the sheet's triangles as they lie in the pattern: those that run one way round, and those that run the other. */
export function areaOfPlaces(shape) {
  const { uv, tri } = shape.mesh.at(1);
  let up = 0, down = 0;
  for (let t = 0; t < tri.length; t += 3) {
    let a;
    if (shape.kappa > 0) a = triArea(vectorOf(shape, tri[t]), vectorOf(shape, tri[t + 1]), vectorOf(shape, tri[t + 2]));
    else { const [i, j, k] = [2 * tri[t], 2 * tri[t + 1], 2 * tri[t + 2]]; a = ((uv[j] - uv[i]) * (uv[k + 1] - uv[i + 1]) - (uv[j + 1] - uv[i + 1]) * (uv[k] - uv[i])) / 2; }
    if (a > 0) up += a; else down -= a;
  }
  return { up, down };
}
