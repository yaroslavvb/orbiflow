// fluid-domain-flat.js — the fluid's piece of a flat surface: a torus with the symmetries that fold it (the wallpapers, the
// friezes on their strip), and the square of a rosette.

import { AREA, defaultFlat, modelOf } from './flat.js';
import { defaultEuclid } from './euclidean.js';
import { modelOfEuclid } from './euclid-model.js';
import { FRIEZE_STRIP_SCALE, ROSETTE_FLUID_MAX, ROSETTE_CELL, ROSETTE_VIEW } from './euclid-rosette.js';
import { buildPlaneLattice } from './vendor/motion/motion-60hz.js';

/**
 * A rosette (n•, ∗n•; euclidean.js) in the fluid. The group keeps one point and has no translation, so its fluid has
 * no torus to live on: it lives on one square, the kept point in its middle, and the engine lets it run out before
 * the square's edge (fluid-shaders-common.js, uRosette): what flows off is gone, as on a plane that has no end.
 *   ROSETTE_RIM   where the fluid ends, as a part of the square's half side (the ink thins out from ROSETTE_FADE of it)
 *   ROSETTE_SYMS  the engine carries twelve symmetries at most: n• up to 12•, ∗n• up to ∗6•. Beyond, no fluid.
 * The ink thins from as far as the page holds a rosette's plane (euclid-rosette.js, ROSETTE_VIEW: 0.9 of the half side),
 * and the picture is kept inside that: it holds no thinning and no end, a plane and no disc (his note of Sat 5 Dec
 * 2026, 17:03). They were 0.94 and 0.55, inside a picture that showed the whole pool.
 */
export const ROSETTE_RIM = 0.96;
export const ROSETTE_FADE = ROSETTE_VIEW / (0.5 * ROSETTE_CELL);
export const ROSETTE_SYMS = ROSETTE_FLUID_MAX;

const SQRT3 = Math.sqrt(3);

/** x brought into [0, 1) by whole steps. */
export const wrap01 = (x) => {
  const r = x - Math.floor(x);
  return r >= 1 || r < 0 ? 0 : r;
};
/** The same, where a place a rounding away from a whole number is that number's. */
const wrap01Tol = (x) => {
  const r = x - Math.floor(x);
  return r < 1e-10 || r > 1 - 1e-10 ? 0 : r;
};

/**
 * A rosette's symmetries on its square: the n turns about the middle of the square (and, with mirrors, each followed
 * by the mirror that stands upright through it). The square's sides are along the axes, so a symmetry's matrix is
 * the same in the square's own coordinates as in the plane's; t is what keeps the middle (1/2, 1/2) in its place.
 */
function rosetteSyms(ro) {
  const out = [];
  for (let flip = 0; flip < (ro.mirror ? 2 : 1); flip++) {
    for (let k = 0; k < ro.n; k++) {
      const a = (2 * Math.PI * k) / ro.n, c = Math.cos(a), s = Math.sin(a);
      // (a turn by a; or the mirror in the upright line x -> -x, and then the turn)
      const A = flip ? [-c, -s, -s, c] : [c, -s, s, c];
      const t = [0.5 - 0.5 * (A[0] + A[1]), 0.5 - 0.5 * (A[2] + A[3])];
      out.push({ M: A.slice(), t, A, det: flip ? -1 : 1 });
    }
  }
  return out;
}

function euclidGens(key, L, h, aSq) {
  const rx = [1, 0, 0, 0, -1, 0], ry = [-1, 0, 0, 0, 1, 0], halfRot = [-1, 0, 0, 0, -1, 0];
  const r60 = [0.5, -SQRT3 / 2, 0, SQRT3 / 2, 0.5, 0], r90 = [0, -1, 0, 1, 0, 0], r120 = [-0.5, -SQRT3 / 2, 0, SQRT3 / 2, -0.5, 0];
  const table = {
    '**': [rx], '*x': [rx], 'i*': [rx],
    xx: [[1, 0, 0.5 * L, 0, -1, 0]], ix: [[1, 0, 0.5 * L, 0, -1, 0]],
    '*ii': [ry], '22i': [halfRot],
    '2*i': [ry, [-1, 0, 0.5 * L, 0, -1, 0]],
    '22*': [rx, [-1, 0, 0, 0, -1, 2 * h]],
    '22x': [halfRot, [1, 0, 0.5 * L, 0, -1, 2 * h]],
    '*2222': [ry, rx], '2*22': [ry, rx], '*22i': [ry, rx],
    '*632': [r60, rx], 632: [r60],
    '*442': [r90, rx], 442: [r90], '4*2': [r90, [0, -1, 0.5 * aSq, -1, 0, 0.5 * aSq]],
    '*333': [r120, ry], 333: [r120], '3*3': [r120, rx],
  };
  return table[key] || [];
}

/** Motions of the plane that make a wallpaper's or a strip's group with the steps of its lattice, each the rows of a 2 x 2 matrix with its shift: [a, b, x, c, d, y]. */
export const motionsOf = ({ key, L, v1 }) => euclidGens(key, L, AREA / L, Math.hypot(v1[0], v1[1]));

/** The motion g after f, each the rows of a 2 x 2 matrix with its shift: [a, b, x, c, d, y]. */
const compose = (g, f) => [
  g[0] * f[0] + g[1] * f[3],
  g[0] * f[1] + g[1] * f[4],
  g[0] * f[2] + g[1] * f[5] + g[2],
  g[3] * f[0] + g[4] * f[3],
  g[3] * f[1] + g[4] * f[4],
  g[3] * f[2] + g[4] * f[5] + g[5],
];

/** Every motion that the generators make, up to the lattice's steps, 24 of them at most. `wrapT`: a shift in the lattice's own coordinates, without its whole steps. */
function closeEuclidGroup(gens, wrapT, shiftOf) {
  const clean = (g) => { const [x, y] = shiftOf(wrapT(g[2], g[5])); return [g[0], g[1], x, g[3], g[4], y]; };
  const isoKey = (g) => {
    const t = wrapT(g[2], g[5]);
    const q = (v) => Math.round(v * 1e5);
    return `${q(g[0])},${q(g[1])},${q(g[3])},${q(g[4])}|${q(t[0])},${q(t[1])}`;
  };
  const all = [[1, 0, 0, 0, 1, 0]];
  const seen = new Set([isoKey(all[0])]);
  for (let head = 0; head < all.length && all.length < 24; head++) {
    const cur = all[head];
    for (const gen of gens) {
      for (const cand of [compose(cur, gen), compose(gen, cur)]) {
        const cleaned = clean(cand);
        const k = isoKey(cleaned);
        if (!seen.has(k)) {
          seen.add(k);
          all.push(cleaned);
        }
      }
    }
  }
  return all;
}

/** A number that is a rounding away from a whole or a half one, as that one. */
const snapHalf = (v) => (Math.abs(v - Math.round(v)) < 1e-8 ? Math.round(v) : Math.abs(2 * v - Math.round(2 * v)) < 1e-8 ? Math.round(2 * v) / 2 : v);

/**
 * The symmetries of a wallpaper or a frieze up to its steps: each { M, t } in the lattice's coordinates (M its matrix, t its shift),
 * `A` its matrix in the plane and `det` whether it turns the plane over.
 */
function generateEuclidSyms(m, e1, e2, invLat) {
  const L = m.L, frieze = !!m.frieze;
  const wrapT = frieze
    ? (bx) => [wrap01Tol(bx / L), 0]
    : (bx, by) => [wrap01Tol(invLat[0] * bx + invLat[1] * by), wrap01Tol(invLat[2] * bx + invLat[3] * by)];
  const shiftOf = frieze
    ? (t) => [t[0] * L, 0]
    : (t) => [t[0] * e1[0] + t[1] * e2[0], t[0] * e1[1] + t[1] * e2[1]];

  return closeEuclidGroup(motionsOf(m), wrapT, shiftOf).map((g) => {
    const A = [g[0], g[1], g[3], g[4]];
    const d = A[0] * A[3] - A[1] * A[2] < 0 ? -1 : 1;
    if (frieze) {
      const m00 = Math.round(A[0]);
      const m11 = Math.round(A[3]);
      const t = [wrap01Tol(g[2] / L), m11 < 0 ? 1 : 0];
      return { M: [m00, 0, 0, m11], t, A, det: d };
    }
    const ae10 = A[0] * e1[0] + A[1] * e1[1];
    const ae11 = A[2] * e1[0] + A[3] * e1[1];
    const ae20 = A[0] * e2[0] + A[1] * e2[1];
    const ae21 = A[2] * e2[0] + A[3] * e2[1];
    const M = [
      snapHalf(invLat[0] * ae10 + invLat[1] * ae11),
      snapHalf(invLat[0] * ae20 + invLat[1] * ae21),
      snapHalf(invLat[2] * ae10 + invLat[3] * ae11),
      snapHalf(invLat[2] * ae20 + invLat[3] * ae21),
    ];
    return { M, t: wrapT(g[2], g[5]), A, det: d };
  });
}

function pickGenericEuclidUV(syms, e1, e2, frieze) {
  const cands = [[0.137, 0.289], [0.193, 0.371], [0.271, 0.143], [0.113, 0.419]];
  let best = cands[0];
  let bestScore = -1;
  for (const c of cands) {
    let minD = Infinity;
    for (let k = 1; k < syms.length; k++) {
      const s = syms[k];
      let uk = s.M[0] * c[0] + s.M[1] * c[1] + s.t[0];
      let vk = s.M[2] * c[0] + s.M[3] * c[1] + s.t[1];
      uk = wrap01Tol(uk);
      if (!frieze) vk = wrap01Tol(vk);
      let du = uk - c[0];
      du -= Math.floor(du + 0.5);
      let dv = vk - c[1];
      if (!frieze) dv -= Math.floor(dv + 0.5);
      const dx = du * e1[0] + dv * e2[0];
      const dy = du * e1[1] + dv * e2[1];
      const d = Math.hypot(dx, dy);
      if (d < minD) minD = d;
    }
    if (minD > bestScore) {
      bestScore = minD;
      best = c;
    }
  }
  return best;
}

// A wallpaper's home piece follows its two model translations as the hand
// reshapes it. Re-scoring the four fluid samples at every Length can switch
// the winner, moving every scroll at once. Keep the opening choice for the
// piece while leaving the fluid's own sample (uv0) alone.
const wallpaperPoints = new Map();
function wallpaperPoint(key, syms) {
  if (!wallpaperPoints.has(key)) {
    const home = key ? modelOfEuclid(defaultEuclid(key)) : modelOf(defaultFlat());
    wallpaperPoints.set(key, pickGenericEuclidUV(syms, home.v1, home.v2, false));
  }
  return wallpaperPoints.get(key);
}

/** The place x, y of the plane on the fluid's torus, as parts of its two sides. A frieze's strip does not come round: the place is held `edge` within it. */
export function torusUv(domain, x, y, edge) {
  const [a, b, c, d] = domain.inv;
  return [wrap01(a * x + b * y), domain.frieze ? Math.max(edge, Math.min(1 - edge, 0.5 + c * x + d * y)) : wrap01(c * x + d * y)];
}

export function euclidGinv([a, b, c, d]) {
  return [a * a + b * b, a * c + b * d, c * c + d * d];
}

/** The square of a rosette: the wedge that the engine measures from stands about its middle. Null where the engine has not the symmetries (a print that walks the copies itself, `forScrolls`, has them all). */
function rosetteDomain(em, key, forScrolls) {
  const ro = em.rosette, S = ro.cell, order = ro.mirror ? 2 * ro.n : ro.n;
  if (!forScrolls && order > ROSETTE_SYMS) return null;
  const syms = rosetteSyms(ro), inv = [1 / S, 0, 0, 1 / S];
  // (the fluid's own ground: the wedge between the upright mirror and the next one, or a turn / n wide about
  // this direction where there are no mirrors. The point the engine measures from stands in the middle of it.)
  const mid = Math.PI / 2 + (ro.mirror ? Math.PI / (2 * ro.n) : 0), rho = 0.21;
  const splatRadius = (ro.n === 1 && !ro.mirror)
    ? 0.13
    : Math.max(0.09, Math.min(0.16, 0.14 / Math.sqrt(Math.max(1, order * 0.5))));
  return {
    kind: 'E', key, euclidKey: em.key, frieze: false, stripHalf: 0,
    rosette: { n: ro.n, mirror: ro.mirror, cell: S, rim: ROSETTE_RIM, fade: ROSETTE_FADE },
    e1: [S, 0], e2: [0, S], inv, Ginv: [1 / (S * S), 0, 1 / (S * S)],
    area: S * S,
    splatRadius,
    syms,
    uv0: [0.5 + rho * Math.cos(mid), 0.5 + rho * Math.sin(mid)],
    // (the same point for the engine's own measure of the ground, where it does not read its baked table)
    domCenter: [0.5 + rho * Math.cos(mid), 0.5 + rho * Math.sin(mid)],
  };
}

/** The torus of a wallpaper, or the strip of a frieze. */
function wallpaperDomain(st, em, key) {
  const frieze = !!em.frieze;
  const stripHalf = frieze ? FRIEZE_STRIP_SCALE * em.L : 0;
  const e1 = em.v1.slice();
  const e2 = frieze ? [0, 2 * stripHalf] : em.v2.slice();
  const detB = e1[0] * e2[1] - e1[1] * e2[0];
  const invDet = 1 / detB;
  const invLat = [e2[1] * invDet, -e2[0] * invDet, -e1[1] * invDet, e1[0] * invDet];
  const syms = generateEuclidSyms(em, e1, e2, invLat);
  const area = frieze ? 2 * em.L * stripHalf : em.area;
  return {
    kind: 'E', key, euclidKey: em.key, frieze, stripHalf, e1, e2, inv: invLat,
    Ginv: euclidGinv(invLat),
    area,
    splatRadius: frieze ? 0.14 : Math.max(0.09, Math.min(0.16, 0.14 * Math.sqrt(AREA / Math.max(0.5, area)))),
    syms, uv0: pickGenericEuclidUV(syms, e1, e2, frieze),
    ...(st.dim > 0 ? { tw: st.tw, len: st.len, pieceUV: wallpaperPoint(em.key, syms) } : {}),
  };
}

/** The torus of 2222 (flat.js), in the two shortest steps of its lattice. */
function pillowDomain(st, key, frame) {
  const fm = modelOf(st);
  const lat = buildPlaneLattice(fm.v1, fm.v2);
  const syms = [{ M: [1, 0, 0, 1], t: [0, 0], A: [1, 0, 0, 1], det: 1 }, { M: [-1, 0, 0, -1], t: [0, 0], A: [-1, 0, 0, -1], det: 1 }];
  const rawDet = fm.v1[0] * fm.v2[1] - fm.v1[1] * fm.v2[0];
  let gaussU = [1, 0, 0, 1];
  if (Math.abs(rawDet) > 1e-12) {
    // Exact GL_2(Z) matrix relating reduced lattice [e1, e2] to [fm.v1, fm.v2].
    const g00 = Math.round((fm.v2[1] * lat.e1[0] - fm.v2[0] * lat.e1[1]) / rawDet);
    const g10 = Math.round((-fm.v1[1] * lat.e1[0] + fm.v1[0] * lat.e1[1]) / rawDet);
    const g01 = Math.round((fm.v2[1] * lat.e2[0] - fm.v2[0] * lat.e2[1]) / rawDet);
    const g11 = Math.round((-fm.v1[1] * lat.e2[0] + fm.v1[0] * lat.e2[1]) / rawDet);
    if (Math.abs(g00 * g11 - g01 * g10) === 1) gaussU = [g00, g01, g10, g11];
  }
  // A change of the shortest two vectors (including the tie at the
  // square) must not change the home copy, with or without a saved Cut.
  // Keep whole translations: a different copy can have a different time.
  const [u, v] = frame || wallpaperPoint(null, syms);
  const [a, b, c, d] = gaussU, det = a * d - b * c;
  const pieceUV = [(d * u - b * v) / det, (a * v - c * u) / det];
  const uv0 = frame ? pieceUV.map(t => t - Math.floor(t)) : pickGenericEuclidUV(syms, lat.e1, lat.e2, false);
  return {
    kind: 'E', key, frieze: false, stripHalf: 0, e1: lat.e1, e2: lat.e2, inv: lat.inv,
    Ginv: euclidGinv(lat.inv),
    area: AREA, splatRadius: 0.14, syms, uv0, pieceUV,
    ...(frame ? { scrollAngle: frame[2] } : {}),
    tw: st.tw, len: st.len,
    gaussU, gaussPair: Array.isArray(st.pair) ? st.pair.join(',') : '',
  };
}

/** The piece of a flat surface. `forScrolls`, `frame`: a print's own (fluid-domain.js, scrollLayoutDomain). */
export function flatDomain(model, key, forScrolls, frame) {
  if (!model.euclid) return pillowDomain(model.st, key, frame);
  const em = modelOfEuclid(model.st);
  return em.rosette ? rosetteDomain(em, key, forScrolls) : wallpaperDomain(model.st, em, key);
}
