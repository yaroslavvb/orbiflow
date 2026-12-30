// tile-walk.js — the tiles of a surface (tree.js) that a view shows, found by a walk from one to the next: within a
// distance, near the middle of the picture, or round a point; and what a walk need not go to, beyond a cut-off by
// direction or outside the half-plane's window.

import { mul, apply, inv, tx, FLIP_Y, footOn, toOrigin, ORIGIN } from './hyp.js';
import { flag } from './flags.js';
import { TileSet, knownWithin } from './tile-set.js';
import { locate, tileHere, barred } from './tile-locate.js';
import { isOnceRound } from './ring-chart.js';

/** How far along the waist of an elementary surface (the line y = 0) the foot of the point p lies. */
export const alongWaist = (p) => Math.asinh(p[0] / Math.hypot(1, p[1]));
/** The k-th power of the glide along the waist of f×, whose length is L. */
export const glide = (L, k) => (((k % 2) + 2) % 2 ? mul(tx((k * L) / 2), FLIP_Y) : tx((k * L) / 2));

/** Periodic deck elements for elementary 2-funnel cylinders (ff, f*, f×) within hyperbolic reach R of the picture origin. */
export function elementaryTiles(geo, R = 6, max = 800) {
  const st = geo.st, elem = st.elementary, L = st.cuts[1].len, V = st.view;
  const s0 = alongWaist(apply(inv(V), ORIGIN));
  const step = elem === 'fx' ? L / 2 : L;
  const k0 = Math.round(s0 / step);
  const span = Math.min(Math.floor(max / 2), Math.ceil((R + L + 2) / Math.max(0.05, step)) + 2);
  const out = [];
  for (let k = k0 - span; k <= k0 + span; k++) {
    if (elem === 'ff') {
      const M = mul(V, tx(k * L));
      out.push({ y: 0, par: 0, M, Mc: M, k });
    } else if (elem === 'f*') {
      const M0 = mul(V, tx(k * L)), M1 = mul(V, mul(tx(k * L), FLIP_Y));
      out.push({ y: 0, par: 0, M: M0, Mc: M0, k }, { y: 0, par: 1, M: M1, Mc: M1, k });
    } else {
      const M = mul(V, glide(L, k));
      out.push({ y: 0, par: ((k % 2) + 2) % 2, M, Mc: M, k });
    }
  }
  return out;
}

/** The tile the page stands on: where a walk starts that is given no other. */
export const rootTile = (geo) => ({ y: geo.st.root, par: 0, M: geo.M[geo.st.root] });

const _twSeenPool = [];
/** The radius of the largest hexagon of the surface. */
export function geoMaxHexR(geo) {
  let r = geo._maxHexR;
  if (r === undefined) {
    r = 0;
    for (let y = 0; y < geo.hc.length; y++) {
      if (geo.hc[y].radius > r) r = geo.hc[y].radius;
    }
    geo._maxHexR = r;
  }
  return r;
}

/**
 * The window of the band (chart.js), for the same walks: `xHalf` to either side along its line, `maxDen` up and down (the
 * height of a place over the line, as sinh of its distance), and `slack`, how far from its middle a tile may reach. The
 * tests are those of the half-plane's window with other numbers in them: `den` is a place's height z itself, and what is
 * held under maxDen is its distance from the line. A tile's middle at (a, n, z) is let in where a <= T z + sh, T the tanh
 * of xHalf: it is then within `slack` of the upright line at xHalf, or on this side of it.
 */
export function bandWindow(xHalf, slack, maxDen, coreZ) {
  const T = Math.tanh(xHalf);
  return { band: true, cosA: 1, sinA: 0, xHalf, slack, xMin: -T, xMax: T, maxDen, sh: Math.sinh(slack) / Math.cosh(xHalf), coreZ };
}

/**
 * Normalize a UHP viewport frustum spec into fast hyperboloid-space rejection bounds:
 *   den = cz - ry <= maxDen  AND  xMin * den - sh <= rx <= xMax * den + sh
 * where (rx, ry) = rot(uhpAngle) * (cx, cy).
 * Accepts either a pre-normalized { cosA, sinA, xMin, xMax, maxDen, sh } or a raw viewport
 * { cosA, sinA, xMin, xMax, yMin, yMax, padR } or [xMin, xMax, yMin, yMax].
 * Returns null when `uhp.frustumPrune` is off or no finite bounds apply.
 */
export function normalizeUhpFrustum(raw, geo) {
  if (!raw || !flag('uhp.frustumPrune')) return null;
  if (raw.band) return { ...bandWindow(raw.xHalf, raw.slack, raw.maxDen, raw.coreZ || 0), at: raw.at };
  let cosA = 1, sinA = 0, xMin = -Infinity, xMax = Infinity, maxDen, sh, coreZ = 0;
  if (Array.isArray(raw)) {
    xMin = Number.isFinite(raw[0]) ? raw[0] : -Infinity;
    xMax = Number.isFinite(raw[1]) ? raw[1] : Infinity;
    const yMin = raw[2] > 0 ? raw[2] : 0;
    const padR = geoMaxHexR(geo) + 0.6;
    maxDen = yMin > 0 ? Math.exp(padR) / yMin : Infinity;
    sh = Math.sinh(padR);
  } else {
    cosA = Number.isFinite(raw.cosA) ? raw.cosA : 1;
    sinA = Number.isFinite(raw.sinA) ? raw.sinA : 0;
    if (Number.isFinite(raw.xMin)) xMin = raw.xMin;
    else if (Number.isFinite(raw.uMax)) xMin = -raw.uMax;
    if (Number.isFinite(raw.xMax)) xMax = raw.xMax;
    else if (Number.isFinite(raw.uMax)) xMax = raw.uMax;
    if (Number.isFinite(raw.maxDen) && Number.isFinite(raw.sh)) {
      maxDen = raw.maxDen;
      sh = raw.sh;
    } else {
      const yMin = raw.yMin > 0 ? raw.yMin : 0;
      const padR = (Number.isFinite(raw.padR) ? raw.padR : 0.6) + geoMaxHexR(geo);
      maxDen = Number.isFinite(raw.maxDen) ? raw.maxDen : (yMin > 0 ? Math.exp(padR) / yMin : Infinity);
      sh = Number.isFinite(raw.sh) ? raw.sh : Math.sinh(padR);
    }
    if (Number.isFinite(raw.coreZ) && raw.coreZ > 0) coreZ = raw.coreZ;
  }
  if (!Number.isFinite(maxDen) && !Number.isFinite(xMin) && !Number.isFinite(xMax)) return null;
  return { cosA, sinA, xMin, xMax, maxDen, sh, coreZ };
}

/** The numbers of a walk with no such window. */
export const NO_FRUSTUM = { cosA: 0, sinA: 0, xMin: -Infinity, xMax: Infinity, maxDen: Infinity, sh: 0, coreZ: 0, band: false };

/**
 * Where a walk in a window sets out besides the tile `start` under the picture's own middle: the tile under the window's, uf.at. By the rim, past 16 times, the two may be places apart (hyp-deep-zoom.js, deepViewport), and where the
 * picture's own is deep in a cusp the tiles round it may all lie beside the window, so that no way led on to those in it. (Until Fri 25 Dec 2026: one such view in ten had an empty pane, on the band as in the half-plane.) null where the window
 * says no such place, or no tile is found there: in an open funnel is none.
 */
export const startInWindow = (geo, uf, start) => (uf && uf.at ? locate(geo, uf.at, start, 400) : null);

export function uhpPointInFrustum(uf, cx, cy, cz) {
  if (uf.coreZ > 0 && cz <= uf.coreZ) return true;
  const rx = uf.cosA * cx - uf.sinA * cy;
  const ry = uf.sinA * cx + uf.cosA * cy;
  const den = uf.band ? cz : cz - ry;
  return (uf.band ? Math.abs(ry) : den) <= uf.maxDen && rx >= uf.xMin * den - uf.sh && rx <= uf.xMax * den + uf.sh;
}

export function uhpFrustumCovers(prev, next) {
  if (!prev && !next) return true;
  if (!prev || !next || !prev.band !== !next.band) return false;
  if (prev.band) return next.xHalf <= prev.xHalf + 0.04 && next.slack <= prev.slack + 0.04 && next.maxDen <= prev.maxDen * 1.04 && (next.coreZ || 0) <= (prev.coreZ || 0) * 1.02 + 1e-6;
  return Math.abs(prev.cosA - next.cosA) < 1e-5
    && Math.abs(prev.sinA - next.sinA) < 1e-5
    && next.xMin >= prev.xMin - 0.04
    && next.xMax <= prev.xMax + 0.04
    && next.maxDen <= prev.maxDen * 1.04
    && next.sh <= prev.sh * 1.04 + 0.04
    && (next.coreZ || 0) <= (prev.coreZ || 0) * 1.02 + 1e-6;
}

export function uhpFrustumEqual(a, b) {
  if (!a && !b) return true;
  if (!a || !b || !a.band !== !b.band) return false;
  if (a.band) return Math.abs(a.xHalf - b.xHalf) < 0.02 && Math.abs(a.slack - b.slack) < 0.02 && Math.abs(a.maxDen - b.maxDen) <= 0.02 * Math.max(1, a.maxDen) && Math.abs((a.coreZ || 0) - (b.coreZ || 0)) <= 0.02 * Math.max(1, a.coreZ || 0);
  return Math.abs(a.cosA - b.cosA) < 1e-5
    && Math.abs(a.sinA - b.sinA) < 1e-5
    && Math.abs(a.xMin - b.xMin) < 0.02
    && Math.abs(a.xMax - b.xMax) < 0.02
    && Math.abs(a.maxDen - b.maxDen) <= 0.02 * Math.max(1, a.maxDen)
    && Math.abs(a.sh - b.sh) < 0.02
    && Math.abs((a.coreZ || 0) - (b.coreZ || 0)) <= 0.02 * Math.max(1, a.coreZ || 0);
}

/** The same tiles (tilesWithin) as they stand in the picture whose view is `from`, told from the tile that the page stands on: those whose middles are within zmax of that picture's. null: in the page's own. */
export function tilesAbout({ geo, st }, zmax, from = null, max = 60000) {
  if (!from) return tilesWithin(geo, zmax, { max });
  if (!st.elementary) return tilesWithin(geo, zmax, { from: { y: st.root, par: 0, M: from }, max });
  const T = mul(from, inv(st.view)), far = Math.acosh(Math.max(1, T[8]));
  return tilesWithin(geo, Math.cosh(Math.min(12, Math.acosh(Math.max(1, zmax)) + far)), { max }).map((t) => ({ ...t, M: mul(T, t.M) })).filter((t) => t.M[8] <= zmax * (1 + 1e-9));
}

/**
 * The tiles whose centre has height at most zmax (cosh of its distance from the picture's centre), walking from the
 * tile `from` (default: the standing root). `cross` (optional) says which cuts the walk may cross.
 * `uhpFrustum` (optional) prunes BFS subtrees outside the visible Upper Half-Plane viewport frustum.
 */
export function tilesWithin(geo, zmax, { from = null, cross = null, max = 60000, uhpFrustum = null } = {}) {
  if (geo.st.elementary) {
    const R = Math.acosh(Math.max(1, zmax));
    return elementaryTiles(geo, R, max).filter((t) => t.M[8] <= zmax * (1 + 1e-9));
  }
  const start = from || rootTile(geo);
  const seen = _twSeenPool.pop() || new TileSet(512);
  seen.clear(knownWithin(geo));
  const out = [start], hex = geo.hex, nb = geo.nb;
  try {
    const s0 = hex[start.y].centre, sM = start.M;
    const scx = sM[0] * s0[0] + sM[1] * s0[1] + sM[2] * s0[2];
    const scy = sM[3] * s0[0] + sM[4] * s0[1] + sM[5] * s0[2];
    const scz = sM[6] * s0[0] + sM[7] * s0[1] + sM[8] * s0[2];
    let uf = normalizeUhpFrustum(uhpFrustum, geo);
    if (uf && !uhpPointInFrustum(uf, scx, scy, scz)) uf = null;
    const { cosA: uCos, sinA: uSin, xMin: uXMin, xMax: uXMax, maxDen: uMaxDen, sh: uSh, coreZ: uCoreZ, band: uBand = false } = uf || NO_FRUSTUM;
    seen.addXYZ(start.y, start.par, scx, scy, scz);
    for (let q = 0; q < out.length && out.length < max; q++) {
      const t = out[q], list = nb[t.y][t.par], a = t.M;
      const a0 = a[0], a1 = a[1], a2 = a[2], a3 = a[3], a4 = a[4], a5 = a[5], a6 = a[6], a7 = a[7], a8 = a[8];
      for (let k = 0; k < list.length; k++) {
        const r = list[k];
        if (cross && barred(r.via, cross)) continue;
        const rc = r._rc || (r._rc = apply(r.M, hex[r.y].centre));
        const cz = a6 * rc[0] + a7 * rc[1] + a8 * rc[2];
        if (cz > zmax) continue;
        const cx = a0 * rc[0] + a1 * rc[1] + a2 * rc[2];
        const cy = a3 * rc[0] + a4 * rc[1] + a5 * rc[2];
        if (uf && cz > uCoreZ) {
          const rx = uCos * cx - uSin * cy;
          const ry = uSin * cx + uCos * cy;
          const den = uBand ? cz : cz - ry;
          if ((uBand ? Math.abs(ry) : den) > uMaxDen || rx < uXMin * den - uSh || rx > uXMax * den + uSh) continue;
        }
        if (!seen.addXYZ(r.y, r.par, cx, cy, cz)) continue;
        out.push({ y: r.y, par: r.par, M: mul(a, r.M) });
      }
    }
  } finally {
    if (_twSeenPool.length < 4) _twSeenPool.push(seen);
  }
  return out;
}

function ensureGapData(H) {
  const m = H.verts.length;
  const vx = new Float64Array(m), vy = new Float64Array(m), vz = new Float64Array(m);
  const nx = new Float64Array(m), ny = new Float64Array(m), nz = new Float64Array(m);
  const sc = new Float64Array(m);
  for (let k = 0; k < m; k++) {
    const v = H.verts[k], v1 = H.verts[k + 1 < m ? k + 1 : 0], n = H.sides[k].n;
    vx[k] = v[0]; vy[k] = v[1]; vz[k] = v[2];
    nx[k] = n[0]; ny[k] = n[1]; nz[k] = n[2];
    sc[k] = -(v[0] * v1[0] + v[1] * v1[1] - v[2] * v1[2]);
  }
  H.sideCosh = sc;
  H.zs = new Float64Array(m + 1);
  H._vx = vx; H._vy = vy; H._vz = vz;
  H._nx = nx; H._ny = ny; H._nz = nz;
  H._m = m;
}

export function coshGapRow(H, m6, m7, m8, zmax = Infinity, shmax = 0) {
  if (H.maxCoshR !== undefined && m8 > zmax * H.maxCoshR + shmax * H.maxSinhR) return Infinity;
  if (!H._vx) ensureGapData(H);
  const m = H._m, zs = H.zs, vx = H._vx, vy = H._vy, vz = H._vz;
  const nx = H._nx, ny = H._ny, nz = H._nz, sc = H.sideCosh;
  let inside = !H.flat, best = Infinity;
  for (let k = 0; k < m; k++) {
    const z = m6 * vx[k] + m7 * vy[k] + m8 * vz[k];
    zs[k] = z;
    if (z < best) best = z;
  }
  zs[m] = zs[0];
  for (let k = 0; k < m; k++) {
    // (s: sinh of how far the centre is beyond the side's line; then the foot of the perpendicular is sqrt(1 + s^2) high)
    const s = -(m6 * nx[k] + m7 * ny[k] + m8 * nz[k]);
    if (s > 1e-12) inside = false;
    const w = Math.sqrt(1 + s * s), lim = sc[k] * w * (1 + 1e-12);
    if (zs[k] <= lim && zs[k + 1] <= lim && w < best) best = w;
  }
  return inside ? 1 : best;
}

/** Fast boolean predicate equivalent to `coshGapRow(H, m6, m7, m8, zmax, shmax) <= zmax` (for `zmax >= 1`). */
export function coshGapLe(H, m6, m7, m8, zmax, shmax) {
  if (H.maxCoshR !== undefined && m8 > zmax * H.maxCoshR + shmax * H.maxSinhR) return false;
  if (!H._vx) ensureGapData(H);
  const m = H._m, zs = H.zs, vx = H._vx, vy = H._vy, vz = H._vz;
  for (let k = 0; k < m; k++) {
    const z = m6 * vx[k] + m7 * vy[k] + m8 * vz[k];
    if (z <= zmax) return true;
    zs[k] = z;
  }
  zs[m] = zs[0];
  const nx = H._nx, ny = H._ny, nz = H._nz, sc = H.sideCosh;
  const shLim = shmax * (1 + 1e-12) + 1e-12;
  let inside = !H.flat;
  for (let k = 0; k < m; k++) {
    const s = -(m6 * nx[k] + m7 * ny[k] + m8 * nz[k]);
    if (s > 1e-12) inside = false;
    if (s <= shLim && s >= -shLim) {
      const w = Math.sqrt(1 + s * s);
      if (w <= zmax) {
        const lim = sc[k] * w * (1 + 1e-12);
        if (zs[k] <= lim && zs[k + 1] <= lim) return true;
      }
    }
  }
  return inside && 1 <= zmax;
}

/**
 * cosh of how far the tile of hexagon H carried by M is from the picture's centre (1 if the centre lies in it).
 * Exact, and cheap: a corner's distance is its height, and the foot of the perpendicular on a side lies on the side
 * if neither end of the side is farther from it than the side is long.
 */
export function coshGap(H, M, zmax = Infinity, shmax = 0) {
  return coshGapRow(H, M[6], M[7], M[8], zmax, shmax);
}

export function fillZLim(hc, zmax, shmax, scale = 1, out = null) {
  const nY = hc.length, arr = out && out.length >= nY ? out : new Float64Array(nY);
  for (let y = 0; y < nY; y++) {
    const H = hc[y];
    arr[y] = H.maxCoshR !== undefined ? (zmax * H.maxCoshR + shmax * H.maxSinhR) * scale : Infinity;
  }
  return arr;
}

const _armSeen = new TileSet(512);
/** For each hexagon that runs out to a cusp: the cusps' ideal points, how deep in them its outline is cut off, and the lines of its seams, all as seen from its centre. */
function armsOf(geo) {
  if (geo._arms === undefined) {
    const of = geo.hex.map((H, y) => H.end.flatMap((e, i) => (e.kind === 'cusp' ? [{ i, X: apply(geo.Ci[y], e.X), cut: -(e.ta[0] * e.X[0] + e.ta[1] * e.X[1] - e.ta[2] * e.X[2]), w: H.w.map((n) => apply(geo.Ci[y], n)) }] : [])));
    geo._arms = of.some((l) => l.length) ? of : null;
  }
  return geo._arms;
}
/**
 * The tiles that show by a cusp's arm alone. A walk measures a tile by its outline, which is cut off inside a cusp's horoball
 * (pants.js, hexagon), and past the cut the arms of all the tiles round the cusp stand side by side: an arm may pass the middle
 * of the picture while its tile's outline lies twice as far out. Those within R of the middle that are not among `tiles`, from
 * one to the next across the seams that run to the cusp. (23∞'s Quotient had two black holes beside a cusp that a hand had
 * brought near: in Poincaré's disc a pixel or two at the rim, in the equal-area one a fifth of the radius. Until 22 Dec 2026)
 */
export function cuspArms(geo, tiles, R) {
  const arms = geo.hex && geo.hex.length ? armsOf(geo) : null, out = [];
  if (!arms) return out;
  const shR = Math.sinh(R), at = (t) => t.Mc || mul(t.M || t.Ma, geo.C[t.y]), seen = _armSeen, has = (y, par, a) => !seen.addXYZ(y, par, a[2], a[5], a[8], TileSet.slack(a[8]));
  seen.clear();
  for (const t of tiles) if (arms[t.y].length) has(t.y, t.par, at(t));
  for (const t of tiles) for (const { i, X, cut, w } of arms[t.y]) for (const first of [(i + 1) % 3, (i + 2) % 3]) {
    let a = at(t), par = t.par, seam = first;
    const up = (v) => a[6] * v[0] + a[7] * v[1] + a[8] * v[2];
    for (let n = 0; n < 4096; n++) {
      // (the seam's line comes within R, and where it does lies past the cut: the tile on its other side shows there)
      const s = up(w[seam]);
      if (!(Math.abs(s) <= shR && up(X) < cut * Math.sqrt(1 + s * s))) break;
      a = mul(a, geo.nb[t.y][par].find((r) => r.via.seam === seam).Mc); par = 1 - par;
      if (has(t.y, par, a)) break;
      out.push({ y: t.y, par, Mc: a, M: mul(a, geo.Ci[t.y]) });
      seam = seam === (i + 1) % 3 ? (i + 2) % 3 : (i + 1) % 3;
    }
  }
  return out;
}

/** The heights a picture that moves lets in, from its front (rFront) round to its back, rSpan nearer, in 33 steps: made once for a cull and kept on it (zLut, their cosh; shLut, their sinh). */
export function cullByDirection(dirCull, rFront, rSpan) {
  if (!dirCull.zLut) {
    const zLut = new Float64Array(33), shLut = new Float64Array(33);
    for (let i = 0; i <= 32; i++) {
      const rr = rFront - (rSpan * i) / 32;
      zLut[i] = Math.cosh(rr);
      shLut[i] = Math.sinh(rr);
    }
    dirCull.zLut = zLut;
    dirCull.shLut = shLut;
  }
  return dirCull;
}

const _tnSeenPool = [];
let _zLimFrontBuf = new Float64Array(16);
export function tilesNear(geo, R, { from = null, max = 60000, dirCull = null, uhpFrustum = null } = {}) {
  if (geo.st.elementary) return elementaryTiles(geo, dirCull ? dirCull.rFront : R, max);
  const start = from || tileHere(geo) || rootTile(geo);
  const zFront = dirCull ? dirCull.zFront : Math.cosh(R), shFront = Math.sqrt(Math.max(0, zFront * zFront - 1));
  const seen = _tnSeenPool.pop() || new TileSet(512);
  seen.clear(knownWithin(geo));
  const rFront = dirCull ? dirCull.rFront : R, rBack = dirCull ? dirCull.rBack : R, rSpan = rFront - rBack;
  const ux = dirCull ? dirCull.ux : 0, uy = dirCull ? dirCull.uy : 0, stats = dirCull ? dirCull.stats : null;
  let zLut = null, shLut = null;
  if (dirCull && rSpan > 1e-6) ({ zLut, shLut } = cullByDirection(dirCull, rFront, rSpan));
  const hc = geo.hc, nb = geo.nb, Ci = geo.Ci;
  _zLimFrontBuf = fillZLim(hc, zFront, shFront, 1 + 1e-9, _zLimFrontBuf);
  const zLimFront = _zLimFrontBuf;
  // (the walk carries every tile by the frame at its centre, geo.nb's Mc: see geometry)
  const firstMc = mul(start.M, geo.C[start.y]);
  let uf = normalizeUhpFrustum(uhpFrustum, geo);
  if (uf && !uhpPointInFrustum(uf, firstMc[2], firstMc[5], firstMc[8])) uf = null;
  const { cosA: uCos, sinA: uSin, xMin: uXMin, xMax: uXMax, maxDen: uMaxDen, sh: uSh, coreZ: uCoreZ, band: uBand = false } = uf || NO_FRUSTUM;
  const first = { y: start.y, par: start.par, M: start.M, Mc: firstMc }, out = [first];
  try {
    seen.addXYZ(first.y, first.par, firstMc[2], firstMc[5], firstMc[8]);
    const more = startInWindow(geo, uf, start), moreMc = more && mul(more.M, geo.C[more.y]);
    if (more && coshGapLe(hc[more.y], moreMc[6], moreMc[7], moreMc[8], zFront, shFront) && seen.addXYZ(more.y, more.par, moreMc[2], moreMc[5], moreMc[8], TileSet.slack(moreMc[8]))) out.push({ y: more.y, par: more.par, M: more.M, Mc: moreMc });
    for (let q = 0; q < out.length && out.length < max; q++) {
      const t = out[q], list = nb[t.y][t.par], a = t.Mc;
      const a0 = a[0], a1 = a[1], a2 = a[2], a3 = a[3], a4 = a[4], a5 = a[5], a6 = a[6], a7 = a[7], a8 = a[8];
      for (let k = 0; k < list.length; k++) {
        const r = list[k], b = r.Mc, ry = r.y, H = hc[ry];
        const b2 = b[2], b5 = b[5], b8 = b[8];
        const cz = a6 * b2 + a7 * b5 + a8 * b8;
        let localZmax = zFront, shLoc = shFront, backFrac = 0;
        let cx = 0, cy = 0, haveXY = false;
        if (zLut && cz > 2.2) {
          cx = a0 * b2 + a1 * b5 + a2 * b8;
          cy = a3 * b2 + a4 * b5 + a5 * b8;
          haveXY = true;
          const r2 = cx * cx + cy * cy;
          if (r2 > 1e-18) {
            const dot = cx * ux + cy * uy;
            if (!(dot > 0 && dot * dot >= 0.04 * r2)) {
              const dir = dot / Math.sqrt(r2);
              backFrac = dir <= -1 ? 1 : (0.2 - dir) / 1.2;
              const li = (backFrac * 32 + 0.5) | 0;
              localZmax = zLut[li];
              shLoc = shLut[li];
            }
          }
        }
        if (backFrac === 0) {
          if (cz > zLimFront[ry]) continue;
        } else if (H.maxCoshR !== undefined) {
          const zLim = (localZmax * H.maxCoshR + shLoc * H.maxSinhR) * (1 + 1e-9);
          if (cz > zLim) {
            if (stats && cz <= zLimFront[ry]) stats.culledTrailing++;
            continue;
          }
        }
        if (uf && cz > uCoreZ) {
          if (!haveXY) {
            cx = a0 * b2 + a1 * b5 + a2 * b8;
            cy = a3 * b2 + a4 * b5 + a5 * b8;
            haveXY = true;
          }
          const rx = uCos * cx - uSin * cy;
          const ryU = uSin * cx + uCos * cy;
          const den = uBand ? cz : cz - ryU;
          if ((uBand ? Math.abs(ryU) : den) > uMaxDen || rx < uXMin * den - uSh || rx > uXMax * den + uSh) continue;
        }
        if (!haveXY) {
          cx = a0 * b2 + a1 * b5 + a2 * b8;
          cy = a3 * b2 + a4 * b5 + a5 * b8;
        }
        if (!seen.addXYZ(ry, r.par, cx, cy, cz, TileSet.slack(cz))) continue;
        const b0 = b[0], b1 = b[1], b3 = b[3], b4 = b[4], b6 = b[6], b7 = b[7];
        const m6 = a6 * b0 + a7 * b3 + a8 * b6;
        const m7 = a6 * b1 + a7 * b4 + a8 * b7;
        if (stats && backFrac > 0) {
          const gap = coshGapRow(H, m6, m7, cz, localZmax, shLoc);
          if (!(gap <= localZmax)) {
            if (gap <= zFront) stats.culledTrailing++;
            continue;
          }
        } else if (!coshGapLe(H, m6, m7, cz, localZmax, shLoc)) {
          continue;
        }
        const m0 = a0 * b0 + a1 * b3 + a2 * b6;
        const m1 = a0 * b1 + a1 * b4 + a2 * b7;
        const m3 = a3 * b0 + a4 * b3 + a5 * b6;
        const m4 = a3 * b1 + a4 * b4 + a5 * b7;
        const Mc = [m0, m1, cx, m3, m4, cy, m6, m7, cz];
        const ci = Ci[ry];
        const c0 = ci[0], c1 = ci[1], c2 = ci[2], c3 = ci[3], c4 = ci[4], c5 = ci[5], c6 = ci[6], c7 = ci[7], c8 = ci[8];
        const M = [
          m0 * c0 + m1 * c3 + cx * c6, m0 * c1 + m1 * c4 + cx * c7, m0 * c2 + m1 * c5 + cx * c8,
          m3 * c0 + m4 * c3 + cy * c6, m3 * c1 + m4 * c4 + cy * c7, m3 * c2 + m4 * c5 + cy * c8,
          m6 * c0 + m7 * c3 + cz * c6, m6 * c1 + m7 * c4 + cz * c7, m6 * c2 + m7 * c5 + cz * c8,
        ];
        out.push({ y: ry, par: r.par, M, Mc });
      }
    }
  } finally {
    if (_tnSeenPool.length < 4) _tnSeenPool.push(seen);
  }
  return out;
}

/**
 * The tiles that stand round the conformal ring of a tube (ring-chart.js), `half` to either side of its top along the waist, and a repeat of the length `len` farther, for what a tile at the seam has on it. Those of the one repeat at the top are walked to, and
 * each is carried from there to the others at once. (By a walk all the way round, 22f's tiles at Lengths of 5 to 7 had no digits left twenty units on: one of them was told from itself over another wall, and at some turns of the picture
 * the walk went on to sixty thousand, for half a minute. Found Tue 29 Dec 2026, before anybody had the ring.)
 */
export function tilesRound(geo, { half, len }) {
  const along = ({ Mc }) => alongWaist([Mc[2], Mc[5], Mc[8]]), top = tilesNear(geo, len / 2 + 1).filter((t) => isOnceRound(len / 2, along(t))), out = top.slice();
  for (const t of top) {
    const at = along(t);
    for (let k = Math.ceil((-half - at) / len) - 1; at + k * len < half + len; k++) if (k) out.push({ y: t.y, par: t.par, M: mul(tx(k * len), t.M), Mc: mul(tx(k * len), t.Mc) });
  }
  return out;
}

/**
 * Local tile walk around an arbitrary hyperboloid point `pt` (radius `R`, up to `max` tiles).
 * Read-only on `geo`: uses `toOrigin(pt)` so BFS distance checks and `TileSet` dedup operate
 * near the origin with full precision even near the UHP real axis. Returns `null` if `pt`
 * cannot be located or the walk hits `max` so callers can fall back to a full scene walk.
 */
export function tilesAroundPoint(geo, pt, R, max = 320) {
  if (!geo || !pt || geo.st.elementary) return null;
  const by = geo.open ? {} : null;
  let start = locate(geo, pt, null, 2000, null, 1e-9, false, null, by);
  // (out in an open funnel no tile holds the place. Then the walk begins at the one by its foot on the cuff, as the page stands on that: tree.js, reroot. `funnel` is the first along the cuff that the search met, and from there the walk
  //  found nothing where that lay farther off than R: on 22f, whose points of order 2 stand on the cuff itself, half of a mark near the rim did not play. Until Tue 29 Dec 2026)
  if (!start && by?.funnel) { const t = by.funnel; start = locate(geo, footOn(pt, apply(t.M, geo.hex[t.y].end[by.end].n)), t, 2000, null, 1e-7, true, null, {}) || t; }
  if (!start) return null;
  const T = toOrigin(pt), Ti = inv(T);
  const zR = Math.cosh(R), shR = Math.sinh(R);
  const hc = geo.hc, nb = geo.nb, Ci = geo.Ci;
  const zLim = fillZLim(hc, zR, shR, 1 + 1e-9);
  const firstTMc = mul(T, mul(start.M, geo.C[start.y]));
  const seen = _tnSeenPool.pop() || new TileSet(512);
  seen.clear(knownWithin(geo));
  const out = [{ y: start.y, par: start.par, M: start.M, TMc: firstTMc }];
  try {
    seen.addXYZ(start.y, start.par, firstTMc[2], firstTMc[5], firstTMc[8]);
    for (let q = 0; q < out.length; q++) {
      const t = out[q], list = nb[t.y][t.par], a = t.TMc;
      const a0 = a[0], a1 = a[1], a2 = a[2], a3 = a[3], a4 = a[4], a5 = a[5], a6 = a[6], a7 = a[7], a8 = a[8];
      for (let k = 0; k < list.length; k++) {
        const r = list[k], b = r.Mc, ry = r.y, H = hc[ry];
        const b2 = b[2], b5 = b[5], b8 = b[8];
        const cz = a6 * b2 + a7 * b5 + a8 * b8;
        if (cz > zLim[ry]) continue;
        const b0 = b[0], b1 = b[1], b3 = b[3], b4 = b[4], b6 = b[6], b7 = b[7];
        const m6 = a6 * b0 + a7 * b3 + a8 * b6;
        const m7 = a6 * b1 + a7 * b4 + a8 * b7;
        if (!coshGapLe(H, m6, m7, cz, zR, shR)) continue;
        const cx = a0 * b2 + a1 * b5 + a2 * b8;
        const cy = a3 * b2 + a4 * b5 + a5 * b8;
        if (!seen.addXYZ(ry, r.par, cx, cy, cz, TileSet.slack(cz))) continue;
        if (out.length >= max) return null;
        const m0 = a0 * b0 + a1 * b3 + a2 * b6;
        const m1 = a0 * b1 + a1 * b4 + a2 * b7;
        const m3 = a3 * b0 + a4 * b3 + a5 * b6;
        const m4 = a3 * b1 + a4 * b4 + a5 * b7;
        const TMc = [m0, m1, cx, m3, m4, cy, m6, m7, cz];
        const Mc = mul(Ti, TMc);
        out.push({ y: ry, par: r.par, M: mul(Mc, Ci[ry]), TMc });
      }
    }
  } finally {
    if (_tnSeenPool.length < 4) _tnSeenPool.push(seen);
  }
  return out;
}
