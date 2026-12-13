// collars-h.js — hyperbolic Voronoi rims (rims, around) and hit-testing (pick), extracted from pattern.js.
//
// Re-exported verbatim from pattern.js so all existing importers remain unbroken.

import { I3, mul, mulInto, apply, applyInto, inv, mdot, dist, frameToward, footOn, tx, rot, ty, horo, horoMark, horoDist, ORIGIN } from './hyp.js';
import { TileSet, inCollar, coshGap } from './tree.js';
import { gapTo, _segStart as segStart } from './carve.js';
import { pickEuclid } from './euclidean.js';
import { pickSphere } from './sphere.js';

/** Bound ring vertex count safely for large p (e.g. p = 30, 99) while preserving exact p-fold symmetry. */
export const ringCount = (p, target) => (p <= 24 ? p * Math.max(1, Math.round(target / p)) : p * Math.max(1, Math.floor(120 / p)));

export const OVERLAP = 1.08, OWN = 0.84;

let _softA = new Float64Array(256), _softB = new Float64Array(256);
/** Closed-ring Gaussian blur using reused ping-pong Float64Array buffers. */
export function softenArr(rs, v, fast = false) {
  const n = rs.length;
  if (!(v > 0) || n <= 1) return Array.from(rs);
  const maxBlocks = fast ? 2 : 40;
  const P = 12 * Math.max(1, Math.min(maxBlocks, Math.ceil(v / 6)));
  const w = Math.min(0.25, v / (2 * P)), c = 1 - 2 * w;
  if (_softA.length < n) {
    let cap = _softA.length;
    while (cap < n) cap <<= 1;
    _softA = new Float64Array(cap);
    _softB = new Float64Array(cap);
  }
  let a = _softA, b = _softB;
  for (let i = 0; i < n; i++) a[i] = rs[i];
  for (let p = 0; p < P; p++) {
    b[0] = w * a[n - 1] + c * a[0] + w * a[1];
    for (let i = 1; i < n - 1; i++) b[i] = w * a[i - 1] + c * a[i] + w * a[i + 1];
    b[n - 1] = w * a[n - 2] + c * a[n - 1] + w * a[0];
    const tmp = a; a = b; b = tmp;
  }
  const out = new Array(n);
  for (let i = 0; i < n; i++) out[i] = a[i];
  return out;
}

/** The cone point's own frame on its pair of pants: at the corner, heading along the hexagon's side that leaves it. */
export function cornerFrame(geo, f) {
  const h = geo.home[f], H = geo.hex[h.y], P = H.end[h.i].P;
  if (H.end[h.i].kind === 'cusp') return H.end[h.i].K;                    // (a cusp: its frame on its horocycle)
  let k = H.verts.indexOf(P), q = P;
  for (let s = 1; s <= H.verts.length && dist(q, P) < 1e-9; s++) q = H.verts[(k + s) % H.verts.length];
  return frameToward(P, q);
}

/** A corner's base frame on pants y end i (reuses geo._sceneMeta when present, else computes identically). */
function cornerEndFrame(geo, st, y, i) {
  const m = geo._sceneMeta && geo._sceneMeta[y];
  if (m && m.activeEnds) {
    const e = st.pants[y][i];
    for (let j = 0; j < m.activeEnds.length; j++) {
      const ae = m.activeEnds[j];
      if (ae.e === e && ae.isCorner) {
        const cached = ae.isCornerCusp ? ae.cuspCornerF0 : ae.cornerT0;
        if (cached) return cached;
      }
    }
  }
  const H = geo.hex[y], top = !!st.pants[y][1].twin;
  if (H.end[i].kind === 'cusp') return top ? mul(H.end[i].K, horo(0.25)) : H.end[i].K;
  const P = H.end[i].P;
  if (top) return frameToward(P, ORIGIN);
  const idx = H.verts.indexOf(P);
  let q = P;
  for (let s = 1; s <= H.verts.length && dist(q, P) < 1e-9; s++) q = H.verts[(idx + s) % H.verts.length];
  return dist(q, P) > 1e-9 ? frameToward(P, q) : I3.slice();
}

/** A rim stands this far from its feature at most: where nothing else comes as near for longer, it runs at this distance. */
export const RMAX = 4;
/** How many points a cone point's ring has (about: a multiple of its order), and how round its corners are (radians). */
export const RING = 72, ROUND = 0.192;
/**
 * How many points one turn of a band has, whatever its length, and how round its corners are (a distance). The
 * number is fixed: while it followed the length (16 a unit), every sixteenth of a unit on a waist's own Length slider
 * the points were dealt out anew, and the corners of its rim shifted by up to 0.04 at a stroke.
 */
export const BAND = 64, SOFT = 0.0765;
/**
 * A cusp's rim is measured from its horocycle of length 1/2, this much deeper than the one of length 1 (to the cusp
 * itself everything is infinitely far, so some horocycle must stand for it). The one of length 1 is the largest
 * that lies inside every pair of pants, but on 23∞ the cone point of order 2 lies ON it, and a rim measured from
 * there is pinched to nothing at that point; from the one half as long everything keeps ln 2 away or more, and 23∞
 * is a mail of even links.
 */
export const CUSP_DEEP = Math.LN2;
/**
 * An open funnel's rim is measured from the curve that runs this far beyond its cuff, inside the funnel (a
 * hypercycle: the curve at one distance from the cuff's line), as a cusp's is from a horocycle inside it. Measured
 * from the cuff itself, a cone point ON the cuff would have no cell at all, and with two cone points of order 2 and a
 * funnel (22f) both are: the cuff is the segment between them, there and back. From ln 2 deeper every feature keeps
 * ln 2 away or more, and 22f is a chain of two links by turns with the funnel's ribbon along either side.
 */
export const FUNNEL_DEEP = Math.LN2;
/**
 * A crown whose neck runs through cone points is measured from within its collar too (his question of Wed 2 Dec 2026,
 * with a picture of 22*22 in the chainmail: "why does the Voronoi diagram have everything the same color, is it a
 * bug?"). With two cone points of order 2 and a crown and nothing else (22*3, 22*22, 22*∞), the pair of pants outside
 * the neck is flat: the neck is the segment between the two cone points, there and back, and both lie ON it. Measured
 * from its neck, the crown then left the cone points no cell at all, and the crown's band, held back by nothing but
 * its own mirror image, filled the collar: one colour everywhere. So there the crown is measured from the curve that
 * runs this share of the way from the neck to the mirror, where the mirror comes nearest (a hypercycle, as an open
 * funnel's rim is measured from one beyond its cuff), and FUNNEL_DEEP at most: the cone points keep that far from
 * it, and 22*N is a chain of links along the neck with the crown's ribbon along either side, as 22f is.
 */
export const NECK_SHARE = 0.84;
/**
 * How far within its collar the crown with the neck `id` is measured from: 0 for every crown but one whose neck has
 * a flat pair of pants outside it. The curve must lie inside the collar, short of the mirror all along: the collar
 * is convex (the neck, and the mirror's stretches meeting at corners of less than a half turn), so nothing of the
 * mirror is nearer to the neck than the nearest of its stretches' whole lines. In the collar's top pair of pants
 * [neck, the neck's mirror image, the rest] the mirror is the line midway between the two, and whatever other
 * stretches there are lie beyond the third end (an arc square to the mirror, which a straight way from the neck to
 * them must cross): so min(to that middle line, to the arc's line) is never more than the way to the mirror, and
 * with the arcs as the page makes them it is the way itself. Both are smooth in the neck's Length.
 */
export function neckDepth(model, id) {
  const { st, geo } = model, cut = st.cuts[id];
  if (!cut || cut.crown === undefined) return 0;
  const sides = geo.sides[id] || [], out = sides.find((x) => x && !inCollar(st.pants[x.y])), top = sides.find((x) => x && inCollar(st.pants[x.y]));
  if (!out || !top || !geo.hex[out.y].flat) return 0;
  const H = geo.hex[top.y], n = H.end[top.i].n, E = H.end[2];
  let w = Math.acosh(Math.max(1, Math.abs(n[0])));                        // (to the line x = 0, the top pants' own mirror)
  if (E.kind === 'cuff') w = Math.min(w, Math.acosh(Math.max(1, Math.abs(mdot(n, E.n)))));
  return Math.min(FUNNEL_DEEP, NECK_SHARE * w);
}

/**
 * The features round one of them, as that one sees them: in its own coordinates (it is the origin, or lies along the
 * x axis with its own side above), found by walking the tiles outward from it, nearest first. So whatever lies
 * within a given distance of the feature has been met, wherever the picture stands and however long the cuts are.
 * (Until Mon 30 Nov 2026 the neighbours were taken from one list made round the middle of the picture. A feature
 * whose nearest copy stood 3.6 from the middle then found none on its far side, and its rim ran 4.5 off it, across
 * the whole disc, coming and going with every small move: his reports of that day, "the orange things just pop out
 * of nowhere" and "golden ribbons in the center appear and disappear randomly".)
 *   key: the feature's name; start: it as a point or a stretch of line; from: the tile it is an end of;
 *   oneSide: the walk stays on the feature's own side of its line (nothing across it is nearer than the line);
 *   ownCut: the cut a line feature is (its own line is met again along it, and is no neighbour);
 *   deeps: deepCuts(model).
 * A cusp sets out from one turn of the horocycle its rim is measured from (CUSP_DEEP), which lies within
 * start.slack of the origin (the middle of that turn): start is then that point, with cusp: true, and every
 * distance is taken that much shorter.
 * Returns { pts: [{ p, own }], lines: [{ n, own }], horos: [{ X, own }], next(), upTo(rho, wanted) }: n points to the
 * feature's side of the line (a line with deep, ch, sh: it stands for the curve `deep` beyond it, on the side n
 * points away from, and ch, sh are that depth's cosh and sinh); X: a cusp, or a crown's corner at infinity, as the horocycle a cusp's rim is measured
 * from; own: another copy of the feature itself. upTo walks on until every tile within rho of the start has been
 * looked at; wanted(tile, corners) may say that a tile cannot matter (it is then dropped, with all that lies behind
 * it). next(): how far off the nearest tile not yet looked at is.
 */
const DEEP = Math.exp(CUSP_DEEP);
const CH5 = Math.cosh(0.5), SH5 = Math.sinh(0.5);
const CONE_NB = 24, CONE_W = (2 * Math.PI) / CONE_NB, CONE_HW = CONE_W * 0.5;
const CONE_COS_HW = Math.cos(CONE_HW), CONE_SIN_HW = Math.sin(CONE_HW);
const CONE_BIN_COS = new Float64Array(CONE_NB), CONE_BIN_SIN = new Float64Array(CONE_NB);
for (let b = 0; b < CONE_NB; b++) {
  const ang = (b + 0.5) * CONE_W;
  CONE_BIN_COS[b] = Math.cos(ang);
  CONE_BIN_SIN[b] = Math.sin(ang);
}
const _coneOrdT = new Float64Array(CONE_NB);
const _coneOrdCos = new Float64Array(CONE_NB);
const _coneOrdSin = new Float64Array(CONE_NB);
const TAN15 = Math.tan(Math.PI / 12), TAN30 = Math.tan(Math.PI / 6);

// Pooled TileSets and scratch buffers for around() / feel()
const _arTsPool = [];
function acquireArTs(cap = 512) {
  const ts = _arTsPool.pop();
  if (ts) { ts.clear(); return ts; }
  return new TileSet(cap);
}
function releaseArTs(ts) {
  if (_arTsPool.length < 16) _arTsPool.push(ts);
}
// Reusable flat storage for around() heap nodes (zero Float64Array / object allocations per tile)
let _hnCap = 2048;
let _hnY = new Int32Array(_hnCap);
let _hnPar = new Uint8Array(_hnCap);
let _hnLb = new Float64Array(_hnCap);
let _hnVer = new Int32Array(_hnCap);
let _hnMc = new Float64Array(_hnCap * 9);
function ensureHnCap(need) {
  if (need <= _hnCap) return;
  let cap = _hnCap;
  while (cap < need) cap <<= 1;
  const nY = new Int32Array(cap), nP = new Uint8Array(cap), nL = new Float64Array(cap), nV = new Int32Array(cap), nM = new Float64Array(cap * 9);
  nY.set(_hnY); nP.set(_hnPar); nL.set(_hnLb); nV.set(_hnVer); nM.set(_hnMc);
  _hnCap = cap; _hnY = nY; _hnPar = nP; _hnLb = nL; _hnVer = nV; _hnMc = nM;
}

class IdMinHeap {
  constructor() {
    this.ids = new Int32Array(256);
    this.lbs = new Float64Array(256);
    this.size = 0;
  }
  reset() { this.size = 0; }
  push(id, lb) {
    let i = this.size;
    if (i >= this.ids.length) {
      const cap = this.ids.length << 1;
      const nI = new Int32Array(cap), nL = new Float64Array(cap);
      nI.set(this.ids); nL.set(this.lbs);
      this.ids = nI; this.lbs = nL;
    }
    const ids = this.ids, lbs = this.lbs;
    this.size = i + 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (lbs[p] <= lb) break;
      ids[i] = ids[p];
      lbs[i] = lbs[p];
      i = p;
    }
    ids[i] = id;
    lbs[i] = lb;
  }
  pop() {
    const ids = this.ids, lbs = this.lbs;
    const top = ids[0];
    const n = --this.size;
    if (n > 0) {
      const lastId = ids[n], lb = lbs[n];
      let i = 0;
      for (;;) {
        let m = i, mlb = lb;
        const l = (i << 1) + 1, r = l + 1;
        if (l < n && lbs[l] < mlb) { m = l; mlb = lbs[l]; }
        if (r < n && lbs[r] < mlb) { m = r; }
        if (m === i) break;
        ids[i] = ids[m];
        lbs[i] = lbs[m];
        i = m;
      }
      ids[i] = lastId;
      lbs[i] = lb;
    }
    return top;
  }
}
const _arHeapPool = [];
function acquireArHeap() {
  const h = _arHeapPool.pop();
  if (h) { h.reset(); return h; }
  return new IdMinHeap();
}
function releaseArHeap(h) {
  if (_arHeapPool.length < 4) _arHeapPool.push(h);
}

const _arMc = new Float64Array(9);
const _arV3 = new Float64Array(3);
const _arVx = new Float64Array(16), _arVy = new Float64Array(16), _arVz = new Float64Array(16);
const _arNx = new Float64Array(16), _arNy = new Float64Array(16), _arNz = new Float64Array(16);
const _arDu = new Float64Array(16), _arDv = new Float64Array(16);
const _arXs = new Float64Array(16), _arYs = new Float64Array(16);

function xformHexVerts(vf, nv, m0, m1, m2, m3, m4, m5, m6, m7, m8) {
  for (let vi = 0, o = 0; vi < nv; vi++, o += 3) {
    const v0 = vf[o], v1 = vf[o + 1], v2 = vf[o + 2];
    _arVx[vi] = m0 * v0 + m1 * v1 + m2 * v2;
    _arVy[vi] = m3 * v0 + m4 * v1 + m5 * v2;
    _arVz[vi] = m6 * v0 + m7 * v1 + m8 * v2;
  }
}

function ensureHexSideTrig(H) {
  if (H.sideInvS) return;
  const verts = H.verts, m = verts.length;
  if (!H.sideCosh) {
    H.sideCosh = verts.map((v, k) => -mdot(v, verts[(k + 1) % m]));
    H.zs = new Float64Array(m);
  }
  const s = new Float64Array(m), invS = new Float64Array(m);
  for (let k = 0; k < m; k++) {
    const c = H.sideCosh[k], d = c * c - 1, sv = d > 0 ? Math.sqrt(d) : 0;
    s[k] = sv;
    invS[k] = sv > 1e-12 ? 1 / sv : 0;
  }
  H.sideSinh = s;
  H.sideInvS = invS;
  H.coshR = Math.cosh(H.radius);
  H.sinhR = Math.sinh(H.radius + 1e-9);
  const vf = new Float64Array(m * 3), sf = new Float64Array(m * 3);
  const sides = H.sides;
  for (let k = 0; k < m; k++) {
    const v = verts[k], sn = sides[k].n;
    const o = k * 3;
    vf[o] = v[0]; vf[o + 1] = v[1]; vf[o + 2] = v[2];
    sf[o] = sn[0]; sf[o + 1] = sn[1]; sf[o + 2] = sn[2];
  }
  H.vFlat = vf;
  H.sFlat = sf;
  H.nv = m;
}

/**
 * Zero-allocation exact hyperbolic distance from a segment `[u, v]` on the x-axis (normal `[0, 1, 0]`)
 * to the hexagon `H` carried by `M`. Assumes `_arVx/_arVy/_arVz` already hold transformed `H.verts` when `vertsReady=true`.
 */
function gapToXSeg(u0, u2, v0, v2, uvC, H, M, vertsReady = false) {
  if (!H.sideInvS) ensureHexSideTrig(H);
  const m = H.nv, vf = H.vFlat, sf = H.sFlat, sideCosh = H.sideCosh;
  const m0 = M[0], m1 = M[1], m2 = M[2], m3 = M[3], m4 = M[4], m5 = M[5], m6 = M[6], m7 = M[7], m8 = M[8];

  let inU = !H.flat, inV = !H.flat;
  for (let k = 0, o = 0; k < m; k++, o += 3) {
    if (!vertsReady) {
      const p0 = vf[o], p1 = vf[o + 1], p2 = vf[o + 2];
      _arVx[k] = m0 * p0 + m1 * p1 + m2 * p2;
      _arVy[k] = m3 * p0 + m4 * p1 + m5 * p2;
      _arVz[k] = m6 * p0 + m7 * p1 + m8 * p2;
    }
    const s0 = sf[o], s1 = sf[o + 1], s2 = sf[o + 2];
    const n0 = m0 * s0 + m1 * s1 + m2 * s2;
    const n1 = m3 * s0 + m4 * s1 + m5 * s2;
    const n2 = m6 * s0 + m7 * s1 + m8 * s2;
    _arNx[k] = n0; _arNy[k] = n1; _arNz[k] = n2;
    if (inU && u0 * n0 - u2 * n2 > 1e-12) inU = false;
    if (inV && v0 * n0 - v2 * n2 > 1e-12) inV = false;
  }
  if (inU || inV) return 0;

  let bestCosh = Infinity;
  // 1. Vertex distances to segment [u, v] on x-axis (computed once per vertex)
  for (let k = 0; k < m; k++) {
    const vx = _arVx[k], vy = _arVy[k], vz = _arVz[k];
    const duk = vz * u2 - vx * u0;
    const dvk = vz * v2 - vx * v0;
    _arDu[k] = duk;
    _arDv[k] = dvk;
    const w = Math.sqrt(1 + vy * vy);
    const lim = uvC * w;
    if (duk <= lim && dvk <= lim) {
      if (w < bestCosh) bestCosh = w;
    } else {
      const dm = duk < dvk ? duk : dvk;
      if (dm < bestCosh) bestCosh = dm;
    }
  }

  // 2. Side-to-segment intersections, ultraparallel common perpendiculars, and endpoints u, v to side
  for (let k = 0; k < m; k++) {
    const k2 = k + 1 < m ? k + 1 : 0;
    const abC = sideCosh[k] * (1 + 1e-9) + 1e-9;
    const n0 = _arNx[k], n1 = _arNy[k], n2 = _arNz[k];
    const g = Math.abs(n1);
    if (g < 1 - 1e-12) {
      const q = n0 * n0 - n2 * n2;
      const invQ = (n0 < 0 ? -1 : 1) / Math.sqrt(q > 1e-300 ? q : 1e-300);
      const x0 = n2 * invQ, x2 = n0 * invQ;
      if (u2 * x2 - u0 * x0 <= uvC && v2 * x2 - v0 * x0 <= uvC) {
        if (_arVz[k] * x2 - _arVx[k] * x0 <= abC && _arVz[k2] * x2 - _arVx[k2] * x0 <= abC) return 0;
      }
    } else if (g > 1 + 1e-12 && g < bestCosh) {
      const q = n2 * n2 - n0 * n0;
      const invS = 1 / Math.sqrt(q > 1e-300 ? q : 1e-300);
      const sgn1 = n2 < 0 ? -invS : invS;
      const f1_0 = n0 * sgn1, f1_2 = n2 * sgn1;
      if (u2 * f1_2 - u0 * f1_0 <= uvC && v2 * f1_2 - v0 * f1_0 <= uvC) {
        const c0 = n1 * n0, c1 = q, c2 = n1 * n2;
        const sgn2 = c2 < 0 ? -invS : invS;
        const f2_0 = c0 * sgn2, f2_1 = c1 * sgn2, f2_2 = c2 * sgn2;
        if (_arVz[k] * f2_2 - _arVx[k] * f2_0 - _arVy[k] * f2_1 <= abC &&
            _arVz[k2] * f2_2 - _arVx[k2] * f2_0 - _arVy[k2] * f2_1 <= abC) {
          bestCosh = g;
          continue;
        }
      }
    }
    const su = u0 * n0 - u2 * n2;
    const wu = Math.sqrt(1 + su * su);
    if (wu < bestCosh) {
      const limU = abC * wu;
      if (_arDu[k] <= limU && _arDu[k2] <= limU) bestCosh = wu;
    }
    const sv = v0 * n0 - v2 * n2;
    const wv = Math.sqrt(1 + sv * sv);
    if (wv < bestCosh) {
      const limV = abC * wv;
      if (_arDv[k] <= limV && _arDv[k2] <= limV) bestCosh = wv;
    }
  }
  return Math.acosh(bestCosh > 1 ? bestCosh : 1);
}

/** The cuts whose line is measured from a curve beyond it: { cut: how far beyond } (open funnels, and the necks of neckDepth). */
export function deepCuts(model) {
  const out = {};
  for (const id of Object.keys(model.st.cuts)) { const d = model.st.cuts[id].open ? FUNNEL_DEEP : neckDepth(model, id); if (d > 0) out[id] = d; }
  return out;
}
export function around(model, key, start, from, oneSide, ownCut = null, deeps = {}, maxLooked = 40000) {
  // (how near to the feature's own line another copy of that line can pass at most: two copies of a closed geodesic of
  // length L keep 2 asinh(1 / sinh(L / 2)) apart, the collar; a quarter of the sinh of half of that is the mark)
  const ownTol = ownCut === null ? 0 : 0.25 * (1 / Math.sinh(Math.max(0.05, model.st.cuts[ownCut].len) / 2));
  const { st, geo } = model, heap = acquireArHeap();
  const seenT = acquireArTs(512), seenP = acquireArTs(256), seenL = acquireArTs(256), seenH = acquireArTs(64);
  const pts = [], lines = [], horos = [];
  // (the start lies within `ext` of the origin: so a tile is no nearer to it than its centre is to the origin, less its
  // own radius and ext)
  const slack = start.slack || 0, ext = start.kind === 'pt' ? slack : start.len;
  const isOriginPt = start.kind === 'pt' && start.p[0] === 0 && start.p[1] === 0 && start.p[2] === 1;
  const isXSeg = start.kind === 'seg' && start.n[0] === 0 && start.n[1] === 1 && start.n[2] === 0 && start.u[1] === 0 && start.v[1] === 0;
  const xU0 = isXSeg ? start.u[0] : 0, xU2 = isXSeg ? start.u[2] : 0;
  const xV0 = isXSeg ? start.v[0] : 0, xV2 = isXSeg ? start.v[2] : 0;
  const xUvC = isXSeg ? (xU2 * xV2 - xU0 * xV0) * (1 + 1e-9) + 1e-9 : 0;

  // Precompute per-pants cutoff cosh(maxRho + H.radius + ext) cache updated only when maxRho tightens
  const nPants = geo.hc.length;
  for (let y = 0; y < nPants; y++) if (!geo.hc[y].sideInvS) ensureHexSideTrig(geo.hc[y]);
  const zCut = new Float64Array(nPants).fill(Infinity);
  let lastMaxRho = Infinity;
  let coshMaxRho = Infinity;
  const updateZCut = (maxRho) => {
    if (maxRho === lastMaxRho) return;
    lastMaxRho = maxRho;
    if (!Number.isFinite(maxRho)) { zCut.fill(Infinity); coshMaxRho = Infinity; return; }
    coshMaxRho = Math.cosh(maxRho + slack + 1e-12);
    for (let y = 0; y < nPants; y++) zCut[y] = Math.cosh(maxRho + geo.hc[y].radius + ext + 1e-6);
  };

  // Precompute per-pants-end metadata to avoid repeated object/string/inCollar lookups inside the BFS
  const collarOf = new Uint8Array(nPants);
  for (let y = 0; y < nPants; y++) collarOf[y] = inCollar(st.pants[y]) ? 1 : 0;
  const deepCh = {}, deepSh = {};
  for (const cid of Object.keys(deeps)) { deepCh[cid] = Math.cosh(deeps[cid]); deepSh[cid] = Math.sinh(deeps[cid]); }

  // NOTE: `around` uses the shared flat node store ONLY while active (rims() uses one around() at a time).
  // For external callers that might hold multiple around() instances simultaneously, fall back if nested.
  let nodeCount = 0;
  const useFlat = _hnInUse === 0;
  if (useFlat) _hnInUse = 1;
  const localNodes = useFlat ? null : [];

  const pushNode = (y, par, Mc, lb, ver = -1) => {
    if (useFlat) {
      const id = nodeCount++;
      if (id >= _hnCap) ensureHnCap(id + 1);
      _hnY[id] = y;
      _hnPar[id] = par;
      _hnLb[id] = lb;
      _hnVer[id] = ver;
      const off = id * 9;
      _hnMc[off] = Mc[0]; _hnMc[off + 1] = Mc[1]; _hnMc[off + 2] = Mc[2];
      _hnMc[off + 3] = Mc[3]; _hnMc[off + 4] = Mc[4]; _hnMc[off + 5] = Mc[5];
      _hnMc[off + 6] = Mc[6]; _hnMc[off + 7] = Mc[7]; _hnMc[off + 8] = Mc[8];
      heap.push(id, lb);
    } else {
      const id = localNodes.length;
      localNodes.push({ y, par, Mc: Float64Array.from(Mc), lb, ver });
      heap.push(id, lb);
    }
  };

  const computeLb = (H, Mc, cz, vertsReady = false) => {
    const lbC = Math.acosh(cz > 1 ? cz : 1) - H.radius - ext;
    let g;
    if (isOriginPt) {
      const cg = coshGap(H, Mc);
      g = cg <= 1 ? 0 : Math.acosh(cg);
    } else if (isXSeg) {
      g = gapToXSeg(xU0, xU2, xV0, xV2, xUvC, H, Mc, vertsReady);
    } else {
      g = gapTo(start, H, Mc);
    }
    const lbG = g - slack;
    return lbG > lbC ? lbG : lbC;
  };

  {
    const M0 = mul(from.M, geo.C[from.y]);
    const c0 = M0[2], c1 = M0[5], c2 = M0[8];
    if (!(oneSide && c1 < -1e-9)) {
      _arV3[0] = c0; _arV3[1] = c1; _arV3[2] = c2;
      if (seenT.add(from.y, from.par, _arV3, TileSet.slack(c2))) {
        let lb = computeLb(geo.hc[from.y], M0, c2);
        if (lb > -1e9) { if (lb < 0) lb = 0; pushNode(from.y, from.par, M0, lb); }
      }
    }
  }
  let looked = 0;
  const upTo = (rho, wanted = null, maxRho = Infinity, flatWanted = null, wantedUsesLb = true, getVer = null) => {
    updateZCut(maxRho);
    const hasMaxRho = Number.isFinite(maxRho);
    const curVer = getVer ? getVer() : -1;
    // (no cell of a surface this page takes needs anywhere near 40000 tiles: more would be a walk gone wrong, and is not made)
    while (heap.size && heap.lbs[0] <= rho && looked++ < maxLooked) {
      const id = heap.pop();
      let ty, tpar, tlb, tver, m0, m1, m2, m3, m4, m5, m6, m7, m8;
      if (useFlat) {
        ty = _hnY[id]; tpar = _hnPar[id]; tlb = _hnLb[id]; tver = _hnVer[id];
        const off = id * 9;
        m0 = _hnMc[off]; m1 = _hnMc[off + 1]; m2 = _hnMc[off + 2];
        m3 = _hnMc[off + 3]; m4 = _hnMc[off + 4]; m5 = _hnMc[off + 5];
        m6 = _hnMc[off + 6]; m7 = _hnMc[off + 7]; m8 = _hnMc[off + 8];
      } else {
        const nd = localNodes[id], M = nd.Mc;
        ty = nd.y; tpar = nd.par; tlb = nd.lb; tver = nd.ver;
        m0 = M[0]; m1 = M[1]; m2 = M[2]; m3 = M[3]; m4 = M[4]; m5 = M[5]; m6 = M[6]; m7 = M[7]; m8 = M[8];
      }
      const H = geo.hc[ty], pp = st.pants[ty];
      if (flatWanted) {
        // Skip redundant re-check on heap pop when tVersion did not change since push!
        if (tver < 0 || tver !== curVer) {
          const fastHit = flatWanted.quickAccept ? flatWanted.quickAccept(tlb, -1, m2, m5) : 0;
          if (fastHit < 0) continue;
          if (fastHit === 0) {
            xformHexVerts(H.vFlat, H.nv, m0, m1, m2, m3, m4, m5, m6, m7, m8);
            if (!flatWanted(tlb, _arVx, _arVy, _arVz, H.nv, H, m2, m5, -1)) continue;
          }
        }
      } else if (wanted) {
        const M = [m0, m1, m2, m3, m4, m5, m6, m7, m8];
        if (!wanted({ y: ty, par: tpar, Mc: M, lb: tlb }, H.verts.map((v) => apply(M, v)))) continue;
      }
      for (let i = 0; i < 3; i++) {
        const e = pp[i];
        const twinCone = !!(e.twin && e.f !== undefined);
        const twinBorder = !!(e.twin && st.mirrorDouble === 'two-border' && e.c !== undefined && (st.cuts[e.c].mir !== undefined || st.cuts[e.c].cross !== undefined));
        if (e.twin && !twinCone && !twinBorder) continue;
        if (e.k !== undefined || e.f !== undefined) {
          const isCorner = e.k !== undefined;
          const tag = isCorner ? -(e.k + 1) : e.f;
          const mine = (isCorner ? 'k' + e.k : 'f' + e.f) === key;
          if (H.end[i].kind === 'cusp') {
            const Xe = H.end[i].X;
            const X0 = DEEP * (m0 * Xe[0] + m1 * Xe[1] + m2 * Xe[2]);
            const X1 = DEEP * (m3 * Xe[0] + m4 * Xe[1] + m5 * Xe[2]);
            const X2 = DEEP * (m6 * Xe[0] + m7 * Xe[1] + m8 * Xe[2]);
            if (mine && start.cusp && Math.abs(X0) + Math.abs(X1 + 1) + Math.abs(X2 - 1) < 1e-6) continue;
            const q2 = X2 + 1, qq = q2 * q2 - X0 * X0 - X1 * X1, qk = (q2 < 0 ? -1 : 1) / Math.sqrt(qq > 1e-300 ? qq : 1e-300);
            const h0 = X0 * qk, h1 = X1 * qk, h2 = q2 * qk;
            if (seenH.addXYZ(tag, 0, h0, h1, h2, TileSet.slack(h2))) horos.push({ X: [X0, X1, X2], own: mine });
          } else if (!isCorner || st.mirrorDouble) {
            const Pe = H.end[i].P;
            const p0 = m0 * Pe[0] + m1 * Pe[1] + m2 * Pe[2];
            const p1 = m3 * Pe[0] + m4 * Pe[1] + m5 * Pe[2];
            const p2 = m6 * Pe[0] + m7 * Pe[1] + m8 * Pe[2];
            if ((!mine || p2 > 1 + 1e-9) && seenP.addXYZ(tag, 0, p0, p1, p2, TileSet.slack(p2))) pts.push({ p: [p0, p1, p2], own: mine });
          }
          continue;
        }
        const cut = st.cuts[e.c], waist = cut.o !== undefined;
        if (st.mirrorDouble === 'two-border' && cut.crown !== undefined) continue;
        if (!waist && cut.mir === undefined && cut.crown === undefined && cut.cross === undefined) continue;
        const Ne = H.end[i].n;
        let n0 = m0 * Ne[0] + m1 * Ne[1] + m2 * Ne[2];
        let n1 = m3 * Ne[0] + m4 * Ne[1] + m5 * Ne[2];
        let n2 = m6 * Ne[0] + m7 * Ne[1] + m8 * Ne[2];
        const dp = deeps[e.c];
        if (dp !== undefined) {
          if (!cut.open && collarOf[ty]) { n0 = -n0; n1 = -n1; n2 = -n2; }
          if (ownCut !== null && String(e.c) === ownCut && Math.abs(n2) < ownTol && n1 > 0) continue;
          const w = Math.sqrt(1 + n2 * n2), invW = 1 / w;
          const ft0 = n0 * n2 * invW, ft1 = n1 * n2 * invW, ft2 = w;
          const l0 = ft0 * CH5 - n0 * SH5, l1 = ft1 * CH5 - n1 * SH5, l2 = ft2 * CH5 - n2 * SH5;
          if (!seenL.addXYZ(Number(e.c), 1, l0, l1, l2, TileSet.slack(l2))) continue;
          lines.push({ n: [n0, n1, n2], own: 'c' + e.c === key, deep: dp, ch: deepCh[e.c], sh: deepSh[e.c] });
          continue;
        }
        if (ownCut !== null && String(e.c) === ownCut && Math.abs(n2) < ownTol) continue;
        const w = Math.sqrt(1 + n2 * n2), invW = 1 / w;
        if (!seenL.addXYZ(Number(e.c), 0, n0 * n2 * invW, n1 * n2 * invW, w, TileSet.slack(w))) continue;
        const here = n2 < 0, face = waist ? 'c' + e.c + ((here ? e.s : 1 - e.s) ? '+' : '-') : 'c' + e.c;
        lines.push({ n: here ? [n0, n1, n2] : [-n0, -n1, -n2], own: face === key });
      }
      const list = geo.nb[ty][tpar];
      for (let ni = 0; ni < list.length; ni++) {
        const r = list[ni], R = r.Mc, ry = r.y;
        const r2 = R[2], r5 = R[5], r8 = R[8];
        const cy = m3 * r2 + m4 * r5 + m5 * r8;
        if (oneSide && cy < -1e-9) continue;
        const cz = m6 * r2 + m7 * r5 + m8 * r8;
        if (cz > zCut[ry]) continue;
        const r0 = R[0], r1 = R[1], r3 = R[3], r4 = R[4], r6 = R[6], r7 = R[7];
        const nrH = geo.hc[ry];
        if (isOriginPt) {
          // For origin point, coshGap only needs row 2 (_arMc[6..8]) — reject cg > coshMaxRho BEFORE acosh & seenT.add!
          _arMc[6] = m6 * r0 + m7 * r3 + m8 * r6;
          _arMc[7] = m6 * r1 + m7 * r4 + m8 * r7;
          _arMc[8] = cz;
          const cg = coshGap(nrH, _arMc);
          if (hasMaxRho && cg > coshMaxRho) continue;
          const cx = m0 * r2 + m1 * r5 + m2 * r8;
          if (!seenT.addXYZ(ry, r.par, cx, cy, cz, TileSet.slack(cz))) continue;
          const cgPos = cg > 1 ? cg : 1;
          const noCoshCheck = slack === 0 && cz <= cgPos * nrH.coshR;
          let lb = -1, thFast = -1;
          if (noCoshCheck) {
            if (!(cg > -1e9)) continue;
            thFast = cg > 1 ? Math.sqrt((cg - 1) / (cg + 1)) : 0;
          } else {
            const lbG = (cg <= 1 ? 0 : Math.acosh(cg)) - slack;
            lb = lbG;
            if (cz > cgPos * nrH.coshR) {
              const lbC = Math.acosh(cz > 1 ? cz : 1) - nrH.radius - ext;
              if (lbC > lb) lb = lbC;
            }
            if (!(lb > -1e9)) continue;
            if (lb < 0) lb = 0;
            if (hasMaxRho && lb > maxRho) continue;
          }
          if (flatWanted) {
            const fastHit = flatWanted.quickAccept ? flatWanted.quickAccept(noCoshCheck ? (cg > 1 ? 1 : 0) : lb, thFast, cx, cy) : 0;
            if (fastHit < 0) continue;
            _arMc[0] = m0 * r0 + m1 * r3 + m2 * r6; _arMc[1] = m0 * r1 + m1 * r4 + m2 * r7; _arMc[2] = cx;
            _arMc[3] = m3 * r0 + m4 * r3 + m5 * r6; _arMc[4] = m3 * r1 + m4 * r4 + m5 * r7; _arMc[5] = cy;
            if (fastHit === 0) {
              xformHexVerts(nrH.vFlat, nrH.nv, _arMc[0], _arMc[1], cx, _arMc[3], _arMc[4], cy, _arMc[6], _arMc[7], cz);
              if (!flatWanted(noCoshCheck ? (cg > 1 ? 1 : 0) : lb, _arVx, _arVy, _arVz, nrH.nv, nrH, cx, cy, thFast)) continue;
            }
          } else {
            _arMc[0] = m0 * r0 + m1 * r3 + m2 * r6; _arMc[1] = m0 * r1 + m1 * r4 + m2 * r7; _arMc[2] = cx;
            _arMc[3] = m3 * r0 + m4 * r3 + m5 * r6; _arMc[4] = m3 * r1 + m4 * r4 + m5 * r7; _arMc[5] = cy;
          }
          if (noCoshCheck) {
            lb = cg <= 1 ? 0 : Math.acosh(cg);
            if (hasMaxRho && lb > maxRho) continue;
          }
          pushNode(ry, r.par, _arMc, lb, flatWanted ? curVer : -1);
        } else {
          const cx = m0 * r2 + m1 * r5 + m2 * r8;
          if (!seenT.addXYZ(ry, r.par, cx, cy, cz, TileSet.slack(cz))) continue;
          _arMc[0] = m0 * r0 + m1 * r3 + m2 * r6; _arMc[1] = m0 * r1 + m1 * r4 + m2 * r7; _arMc[2] = cx;
          _arMc[3] = m3 * r0 + m4 * r3 + m5 * r6; _arMc[4] = m3 * r1 + m4 * r4 + m5 * r7; _arMc[5] = cy;
          _arMc[6] = m6 * r0 + m7 * r3 + m8 * r6; _arMc[7] = m6 * r1 + m7 * r4 + m8 * r7; _arMc[8] = cz;
          let vertsReady = false;
          if (flatWanted && !wantedUsesLb) {
            xformHexVerts(nrH.vFlat, nrH.nv, _arMc[0], _arMc[1], cx, _arMc[3], _arMc[4], cy, _arMc[6], _arMc[7], cz);
            if (!flatWanted(0, _arVx, _arVy, _arVz, nrH.nv, nrH, cx, cy)) continue;
            vertsReady = true;
          }
          let lb = computeLb(nrH, _arMc, cz, vertsReady);
          if (lb > -1e9) {
            if (lb < 0) lb = 0;
            if (hasMaxRho && lb > maxRho) continue;
            pushNode(ry, r.par, _arMc, lb, vertsReady ? curVer : -1);
          }
        }
      }
    }
  };
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    if (useFlat) _hnInUse = 0;
    releaseArHeap(heap);
    releaseArTs(seenT);
    releaseArTs(seenP);
    releaseArTs(seenL);
    releaseArTs(seenH);
  };
  return { pts, lines, horos, upTo, next: () => (heap.size && looked < maxLooked ? heap.lbs[0] : Infinity), release };
}
let _hnInUse = 0;

/**
 * The chainmail: a rim for EVERY feature (his note from the page's board, Mon 30 Nov 2026, on oo2: "I only have a
 * single color of the chainmail, and I have the commas also. For the chainmail, I don't need the commas"). A
 * feature's cell is what lies nearer to it than to any other feature:
 *   a cone point is a point; an end of a handle is its waist, on that end's side of it; a mirror is its line; a
 *   crown is its neck, seen from outside; a cusp is its horocycle of length 1, seen from outside (to the cusp itself
 *   everything is infinitely far: its horocycle of length 1 is the largest that lies inside every pair of pants).
 * Between a point and a line the border of a cell is no straight line in any chart, so the cells are not clipped (as
 * collarsH does among cone points) but measured along rays from the feature. Along the ray that leaves the point a
 * in the direction v, another point p becomes as near as the feature at the distance r with
 *   tanh r = (cosh d(a, p) - 1) / <v, p>,     and a line n (n towards the feature) at    tanh r = <a, n> / (1 - <v, n>):
 * no search along the ray, and each a smooth function of the shape. The rim is the nearest of these, pushed out by
 * `overlap` where the neighbour is another feature (so that neighbouring rims link like mail) and held back (OWN)
 * where it is another copy of the same. The two are taken apart, rim = min(OWN r_own, overlap r_other): a rim that
 * took its factor from whichever was nearest would jump where the two change places.
 * So every rim moves continuously with every Length and Twist (his words, the same day: "when moving handles, I need
 * to make sure there are no abrupt changes").
 *
 * What is looked at: a neighbour can hold the ray's rim back to R only if it lies within R of the ray's point at R,
 * that is in a disc that touches the feature at the ray's foot. Those discs, over all rays, make a region that is
 * star-shaped from the feature, so a walk outward that drops every tile outside it loses nothing; and it is no
 * larger than the cell itself asks for, where a walk to a fixed distance takes e^distance tiles.
 *   starts: { key: where the rim's points are counted from } (the page gives where that feature's comma stands, which
 *           no slider jerks and no Cut moves: so the same points are drawn however the surface is cut): for a cone
 *           point an angle from its corner's frame, for a line a distance along it.
 * Returns { key: { pts, open, reach } }: for a cone point a closed ring in the standard position of its pair of
 * pants (the frame T of its scene entry); for the others the turn of the rim that belongs to one point of the line,
 * half a turn to either side of it, in the frame F of a row (or an edge) of the scene, open: it ends where the next
 * row's begins. reach: how far the rim stands off its feature at most.
 */
export function rims(model, starts = {}, overlap = OVERLAP, opts = {}) {
  if (model.kind !== 'H') return {};
  if (typeof overlap === 'object' && overlap !== null) {
    opts = overlap;
    overlap = OVERLAP;
  } else if (arguments.length === 2 && starts && typeof starts === 'object' && ('fast' in starts || 'raw' in starts || 'everything' in starts || 'own' in starts || 'make' in starts)) {
    opts = starts;
    starts = {};
  }
  const { st, geo } = model, out = {}, hold = Math.min(opts.own === undefined ? OWN : opts.own, overlap);
  // (for the tests. raw: the rim as measured, its corners not rounded; everything: no tile is dropped from the walk)
  const raw = !!opts.raw, everything = !!opts.everything, fast = !!opts.fast, deeps = deepCuts(model);
  // A slider may search in larger batches and bound the foreground work
  // while the worker runs. Keep its rays, reach and rounding identical. At
  // 3333's short neck the old 24-ray ring moved by 0.30 at a corner on
  // release, even when every one of those rays had found the right wall.
  const coarse = fast && !opts.slider;
  const rmax = coarse ? Math.min(RMAX, 2.8) : RMAX, tmax = Math.tanh(rmax), STEP = fast ? 0.65 : 0.4;
  const maxLooked = fast ? 2500 : 40000;
  const bandN = coarse ? 24 : BAND;
  const ringFor = (p) => (coarse && p > 24 ? p * Math.max(1, Math.floor(48 / p)) : ringCount(p, coarse ? 24 : RING));
  const make = opts.make || null;
  if (st.elementary) {
    // Elementary 2-funnel cylinder / 1-funnel tubes: periodic ribbon along the closed waist geodesic
    const len = st.cuts[1].len, N = bandN, h = len / N, deep = FUNNEL_DEEP;
    const baseR = deep + Math.min(0.65, Math.max(0.28, 0.28 * len));
    const buildElem = (key) => {
      const u0 = starts[key] || 0, first = u0 + h * Math.ceil((-len / 2 - u0) / h - 1e-9);
      const rs = new Array(N);
      for (let k = 0; k < N; k++) {
        const u = first + h * k;
        rs[k] = baseR + 0.08 * Math.min(0.6, len * 0.25) * Math.cos((2 * Math.PI * u) / len);
      }
      const at = (u, r) => { const q = r - deep; return [Math.sinh(u) * Math.cosh(q), Math.sinh(q), Math.cosh(u) * Math.cosh(q)]; };
      const i0 = Math.ceil((-len / 2 - u0) / h - 1e-9);
      if (make) {
        return make({ kind: 'band', key, n: N, open: true, rs, round: (a) => a, gap: (r) => h * Math.cosh(r - deep), reach: (r) => Math.abs(r - deep), i0, floor: deep, deep, pt: (k, r) => at(first + h * k, r) });
      }
      const pts = [];
      for (let k = 0; k <= N; k++) pts.push(at(first + h * k, rs[k % N]));
      const room = { own: baseR - deep, oth: baseR - deep, hold, overlap };
      return { open: true, room, reach: Math.max(...rs.map((r) => Math.abs(r - deep))), h, i0, pts, prev: at(first - h, rs[N - 1]), next: at(first + h * (N + 1), rs[1 % N]), off: rs, deep };
    };
    out['c1'] = buildElem('c1');
    if (st.elementary === 'ff') { out['c1-'] = buildElem('c1-'); out['c1+'] = buildElem('c1+'); }
    Object.defineProperty(out, 'fast', { value: !!fast, enumerable: false, configurable: true, writable: true });
    return out;
  }
  /**
   * How far the rim stands off along each of n rays. A, V: the rays' feet and directions; G: the feature's
   * neighbours; bins(k) -> which stretch of the rays the ray k belongs to (of nb); wanted(T) -> the test a tile must
   * pass, given T[b]: tanh of how far the rays of stretch b can still be held back from.
   */
  const feel = (G, n, A, V, nb, binOf, wantedFor, extra = 0, wantedUsesLb = true) => {
    const tOwn = new Float64Array(n).fill(tmax), tOth = new Float64Array(n).fill(tmax), rs = new Float64Array(n), T = new Float64Array(nb);
    const binIdx = new Int32Array(n), binMaxR = new Float64Array(nb);
    const ax = new Float64Array(n), ay = new Float64Array(n), az = new Float64Array(n);
    const vx = new Float64Array(n), vy = new Float64Array(n), vz = new Float64Array(n);
    let allOriginRays = true, allUpAxisRays = true;
    for (let k = 0; k < n; k++) {
      binIdx[k] = binOf(k);
      const ak = A[k], vk = V[k];
      ax[k] = ak[0]; ay[k] = ak[1]; az[k] = ak[2];
      vx[k] = vk[0]; vy[k] = vk[1]; vz[k] = vk[2];
      if (ak[0] !== 0 || ak[1] !== 0 || ak[2] !== 1 || vk[2] !== 0) allOriginRays = false;
      if (ak[1] !== 0 || vk[0] !== 0 || vk[1] !== 1 || vk[2] !== 0) allUpAxisRays = false;
    }
    let nP = 0, nL = 0, nH = 0, top = rmax, tVersion = 0;
    const getVer = () => tVersion;
    const DIV_GUARD = 1 + 1e-15;
    const INV_DIV_GUARD = 1 - 1e-15;
    let maxTOwn = tmax, maxTOth = tmax;
    const absorb = () => {
      const P = G.pts, L = G.lines, Hc = G.horos;
      const pLen = P.length, lLen = L.length, hLen = Hc.length;
      let changed = nP === 0 && nL === 0 && nH === 0 && top === rmax;
      if (nP < pLen || nL < lLen || nH < hLen) {
        if (allOriginRays) {
          for (let i = nP; i < pLen; i++) {
            const item = P[i], p = item.p, p0 = p[0], p1 = p[1], p2 = p[2], num = p2 - 1;
            const maxT = item.own ? maxTOwn : maxTOth;
            if (num * num > maxT * maxT * (p0 * p0 + p1 * p1) * (1 + 1e-12)) continue;
            const arr = item.own ? tOwn : tOth;
            const numLo = num * INV_DIV_GUARD;
            for (let k = 0; k < n; k++) {
              const B = vx[k] * p0 + vy[k] * p1;
              if (!(B > 1e-9)) continue;
              const cur = arr[k];
              if (cur * B >= numLo) {
                const t = num / B;
                if (t < cur) { arr[k] = t; changed = true; }
              }
            }
          }
        } else if (allUpAxisRays) {
          for (let i = nP; i < pLen; i++) {
            const item = P[i], p = item.p, B = p[1];
            if (!(B > 1e-9)) continue;
            const p0 = p[0], p2 = p[2], arr = item.own ? tOwn : tOth;
            const bGuard = B * DIV_GUARD;
            for (let k = 0; k < n; k++) {
              const num = az[k] * p2 - ax[k] * p0 - 1;
              const cur = arr[k];
              if (num <= cur * bGuard) {
                const t = num / B;
                if (t < cur) { arr[k] = t; changed = true; }
              }
            }
          }
        } else {
          for (let i = nP; i < pLen; i++) {
            const item = P[i], p = item.p, p0 = p[0], p1 = p[1], p2 = p[2];
            const arr = item.own ? tOwn : tOth;
            for (let k = 0; k < n; k++) {
              const B = vx[k] * p0 + vy[k] * p1 - vz[k] * p2;
              if (!(B > 1e-9)) continue;
              const num = az[k] * p2 - ax[k] * p0 - ay[k] * p1 - 1;
              const cur = arr[k];
              if (num <= cur * B * DIV_GUARD) {
                const t = num / B;
                if (t < cur) { arr[k] = t; changed = true; }
              }
            }
          }
        }
        for (let i = nL; i < lLen; i++) {
          const item = L[i], m = item.n, m0 = m[0], m1 = m[1], m2 = m[2];
          const arr = item.own ? tOwn : tOth;
          if (item.deep) {
            const ch = item.ch, sh = item.sh;
            if (allUpAxisRays) {
              const dNeg = ch + m1, dPos = ch - m1;
              for (let k = 0; k < n; k++) {
                const s = ax[k] * m0 - az[k] * m2 + sh;
                const D = s < 0 ? dNeg : dPos;
                if (!(D > 0)) continue;
                const absS = s < 0 ? -s : s;
                const cur = arr[k];
                if (absS <= cur * D * DIV_GUARD) {
                  const t = absS / D;
                  if (t < cur) { arr[k] = t; changed = true; }
                }
              }
            } else {
              for (let k = 0; k < n; k++) {
                const B = vx[k] * m0 + vy[k] * m1 - vz[k] * m2;
                const s = ax[k] * m0 + ay[k] * m1 - az[k] * m2 + sh;
                const D = s < 0 ? ch + B : ch - B;
                if (!(D > 0)) continue;
                const absS = s < 0 ? -s : s;
                const cur = arr[k];
                if (absS <= cur * D * DIV_GUARD) {
                  const t = absS / D;
                  if (t < cur) { arr[k] = t; changed = true; }
                }
              }
            }
          } else if (allUpAxisRays) {
            const D = 1 - m1;
            const dGuard = D * DIV_GUARD;
            for (let k = 0; k < n; k++) {
              const rawA = ax[k] * m0 - az[k] * m2;
              const Ak = rawA > 0 ? rawA : 0;
              if (Ak < 1e-9) {
                if (0 < arr[k]) { arr[k] = 0; changed = true; }
              } else if (D > 0) {
                const cur = arr[k];
                if (Ak <= cur * dGuard) {
                  const t = Ak / D;
                  if (t < cur) { arr[k] = t; changed = true; }
                }
              }
            }
          } else {
            for (let k = 0; k < n; k++) {
              const D = 1 - (vx[k] * m0 + vy[k] * m1 - vz[k] * m2);
              const rawA = ax[k] * m0 + ay[k] * m1 - az[k] * m2;
              const Ak = rawA > 0 ? rawA : 0;
              if (Ak < 1e-9) {
                if (0 < arr[k]) { arr[k] = 0; changed = true; }
              } else if (D > 0) {
                const cur = arr[k];
                if (Ak <= cur * D * DIV_GUARD) {
                  const t = Ak / D;
                  if (t < cur) { arr[k] = t; changed = true; }
                }
              }
            }
          }
        }
        for (let i = nH; i < hLen; i++) {
          const item = Hc[i], X = item.X, X0 = X[0], X1 = X[1], X2 = X[2];
          const arr = item.own ? tOwn : tOth;
          if (allUpAxisRays) {
            const D = 1 + X1;
            if (!(D > 0)) continue;
            const dGuard = D * DIV_GUARD;
            for (let k = 0; k < n; k++) {
              const num = az[k] * X2 - ax[k] * X0 - 1;
              const posNum = num > 0 ? num : 0;
              const cur = arr[k];
              if (posNum <= cur * dGuard) {
                const t = posNum / D;
                if (t < cur) { arr[k] = t; changed = true; }
              }
            }
          } else {
            for (let k = 0; k < n; k++) {
              const D = 1 + (vx[k] * X0 + vy[k] * X1 - vz[k] * X2);
              if (!(D > 0)) continue;
              const num = az[k] * X2 - ax[k] * X0 - ay[k] * X1 - 1;
              const posNum = num > 0 ? num : 0;
              const cur = arr[k];
              if (posNum <= cur * D * DIV_GUARD) {
                const t = posNum / D;
                if (t < cur) { arr[k] = t; changed = true; }
              }
            }
          }
        }
      }
      nP = pLen; nL = lLen; nH = hLen;
      if (!changed) return;
      tVersion++;
      binMaxR.fill(0); top = 0;
      let mo = 0, mh = 0;
      const invHold = 1 / hold;
      for (let k = 0; k < n; k++) {
        const to = tOwn[k], th2 = tOth[k];
        if (to > mo) mo = to;
        if (th2 > mh) mh = th2;
        const r1 = hold * (to < tmax ? Math.atanh(to) : rmax);
        const r2 = overlap * (th2 < tmax ? Math.atanh(th2) : rmax);
        const rk = r1 < r2 ? r1 : r2;
        rs[k] = rk;
        const R = rk * invHold < rmax ? rk * invHold : rmax;
        if (R > top) top = R;
        const b = binIdx[k];
        if (R > binMaxR[b]) binMaxR[b] = R;
      }
      maxTOwn = mo; maxTOth = mh;
      for (let b = 0; b < nb; b++) T[b] = Math.tanh(binMaxR[b]);
    };
    try {
      absorb();
      const flatWanted = everything ? null : wantedFor(T, getVer);
      for (let guard = 0; guard < 400; guard++) {
        const at = G.next();
        const maxRho = 2 * top + extra;
        // (what is farther than twice the reach cannot hold anything back; `extra`: the rays set out that far behind
        // the line the walk counts its distances from)
        if (!(at <= maxRho)) break;
        G.upTo(Math.min(maxRho, at + STEP), null, maxRho, flatWanted, wantedUsesLb, getVer);
        absorb();
      }
    } finally {
      if (G.release) G.release();
    }
    // (room: how near the nearest wall of the cell comes, to another feature and to another copy of this one.
    // What a ribbon's width is taken from: ribOf, below)
    const res = Array.from(rs);
    let own = tmax, oth = tmax;
    for (let k = 0; k < n; k++) { if (tOwn[k] < own) own = tOwn[k]; if (tOth[k] < oth) oth = tOth[k]; }
    res.room = { own: own < tmax ? Math.atanh(own) : RMAX, oth: oth < tmax ? Math.atanh(oth) : RMAX, hold, overlap };
    return res;
  };
  /**
   * Round the corners of a closed run of numbers: a blur of the variance v (in steps squared), as passes of
   * [w, 1 - 2 w, w]. v need be no whole number of passes, so the rounding changes smoothly with the spacing of the points.
   */
  const soften = (rs, v) => {
    if (raw || !(v > 0)) return rs;
    return softenArr(rs, v, coarse);
  };
  const INV_TAU = 1 / (2 * Math.PI);
  const binOfVec = (cx, cy) => {
    const ax = cx < 0 ? -cx : cx, ay = cy < 0 ? -cy : cy;
    let sub;
    if (ay <= ax) {
      sub = ay < ax * TAN15 ? 0 : (ay < ax * TAN30 ? 1 : 2);
    } else {
      sub = ax < ay * TAN15 ? 5 : (ax < ay * TAN30 ? 4 : 3);
    }
    if (cx >= 0) return cy >= 0 ? sub : 23 - sub;
    return cy >= 0 ? 11 - sub : 12 + sub;
  };
  const makeConeWantedFor = (T, getVer) => {
    let ver = -1, maxT = 0;
    const ordT = _coneOrdT, ordCos = _coneOrdCos, ordSin = _coneOrdSin;
    const syncBins = () => {
      const cv = getVer();
      if (cv === ver) return;
      ver = cv;
      // Insertion sort 24 bins descending by T[b] so bin loop breaks early as soon as Tb < th!
      for (let b = 0; b < CONE_NB; b++) {
        const tb = T[b], bc = CONE_BIN_COS[b], bs = CONE_BIN_SIN[b];
        let j = b;
        while (j > 0 && ordT[j - 1] < tb) {
          ordT[j] = ordT[j - 1]; ordCos[j] = ordCos[j - 1]; ordSin[j] = ordSin[j - 1];
          j--;
        }
        ordT[j] = tb; ordCos[j] = bc; ordSin[j] = bs;
      }
      maxT = ordT[0];
    };
    const fn = (tlb, vx, vy, vz, m, _H, cx, cy, thPre = -1) => {
      syncBins();
      if (tlb <= 0) return maxT >= 0;
      const th = thPre >= 0 ? thPre : Math.tanh(tlb * 0.5);
      if (th > maxT) return false;
      const rc2 = cx * cx + cy * cy;
      if (!(rc2 > 1e-18)) return true;
      const invRc = 1 / Math.sqrt(rc2);
      const ux0 = cx * invRc, uy0 = cy * invRc;
      let aLo = 0, bLo = 0, aHi = 0, bHi = 0, allFront = true;
      for (let j = 0; j < m; j++) {
        const x = vx[j], y = vy[j];
        const a = x * ux0 + y * uy0;
        if (!(a > 1e-12)) { allFront = false; break; }
        const b = -x * uy0 + y * ux0;
        if (j === 0) {
          aLo = a; bLo = b; aHi = a; bHi = b;
        } else {
          if (b * aLo < bLo * a) { aLo = a; bLo = b; }
          if (b * aHi > bHi * a) { aHi = a; bHi = b; }
        }
      }
      let ux, uy, ch, sh;
      if (allFront) {
        const invLo = 1 / Math.sqrt(aLo * aLo + bLo * bLo);
        const invHi = 1 / Math.sqrt(aHi * aHi + bHi * bHi);
        const cLo = aLo * invLo, sLo = bLo * invLo, cHi = aHi * invHi, sHi = bHi * invHi;
        const bx = cLo + cHi, by = sLo + sHi, blen2 = bx * bx + by * by;
        if (!(blen2 > 1e-24)) return true;
        const blen = Math.sqrt(blen2), invBlen = 1 / blen;
        const mx = bx * invBlen, my = by * invBlen;
        ux = ux0 * mx - uy0 * my;
        uy = uy0 * mx + ux0 * my;
        const cosH = blen * 0.5, sinH2 = 1 - cosH * cosH, sinH = sinH2 > 0 ? Math.sqrt(sinH2) : 0;
        ch = cosH * CONE_COS_HW - sinH * CONE_SIN_HW;
        sh = sinH * CONE_COS_HW + cosH * CONE_SIN_HW;
      } else {
        let lo = 0, hi = 0;
        const base = Math.atan2(vy[0], vx[0]);
        for (let j = 1; j < m; j++) {
          let d = Math.atan2(vy[j], vx[j]) - base;
          d -= 2 * Math.PI * Math.round(d * INV_TAU);
          if (d < lo) lo = d;
          if (d > hi) hi = d;
        }
        const half = (hi - lo) * 0.5 + CONE_HW;
        if (half >= Math.PI) return true;
        const mid = base + (lo + hi) * 0.5;
        ux = Math.cos(mid); uy = Math.sin(mid);
        ch = Math.cos(half); sh = Math.sin(half);
      }
      for (let i = 0; i < CONE_NB; i++) {
        const Tb = ordT[i];
        if (Tb < th) break;
        const bc = ordCos[i], bs = ordSin[i];
        const dot = ux * bc + uy * bs;
        if (dot >= ch) return true;
        const cr = ux * bs - uy * bc;
        const ad = cr < 0 ? -cr : cr;
        if (Tb * (dot * ch + ad * sh) >= th) return true;
      }
      return false;
    };
    // O(1) pre-vertex check: returns +1 (guaranteed accept: center bin >= th), -1 (guaranteed reject: th > maxT), 0 (need vertex check)
    fn.quickAccept = (tlb, thPre, cx, cy) => {
      syncBins();
      if (tlb <= 0) return maxT >= 0 ? 1 : -1;
      const th = thPre >= 0 ? thPre : Math.tanh(tlb * 0.5);
      if (th > maxT) return -1;
      if (T[binOfVec(cx, cy)] >= th) return 1;
      return 0;
    };
    return fn;
  };
  const feelCone = (key, p, y, Phi, outFrame) => {
    const G = around(model, key, { kind: 'pt', p: ORIGIN }, { y, par: 0, M: inv(Phi) }, false, null, deeps, maxLooked);
    const n = ringFor(p), dirs = [], feet = [], NB = CONE_NB;
    for (let k = 0; k < n; k++) { const a = (2 * Math.PI * k) / n; dirs.push([Math.cos(a), Math.sin(a), 0]); feet.push(ORIGIN); }
    const felt = feel(G, n, feet, dirs, NB, (k) => Math.min(NB - 1, Math.floor((k * NB) / n)), makeConeWantedFor, 0, true), blur = ((ROUND * n) / (2 * Math.PI)) ** 2;
    if (make) {
      out[key] = make({ kind: 'cone', key, order: p, n, open: false, rs: felt, round: (a) => soften(a, blur), gap: (r) => ((2 * Math.PI) / n) * Math.sinh(r), reach: (r) => r,
        pt: (k, r) => { const a = (2 * Math.PI * k) / n; return apply(outFrame, [Math.sinh(r) * Math.cos(a), Math.sinh(r) * Math.sin(a), Math.cosh(r)]); } });
      return;
    }
    const rs = soften(felt, blur), reach = Math.max(...rs);
    out[key] = { open: false, reach, room: felt.room, h: ((2 * Math.PI) / n) * Math.sinh(0.7 * reach), pts: rs.map((r, k) => apply(outFrame, [Math.sinh(r) * dirs[k][0], Math.sinh(r) * dirs[k][1], Math.cosh(r)])) };
  };
  const feelCusp = (key, baseF, y) => {
    const N = bandN, turn = Math.exp(-CUSP_DEEP), h = turn / N, Kr = mul(baseF, ty(-CUSP_DEEP)), down = ty(-CUSP_DEEP);
    const s0 = (starts[key] || 0) * turn, first = s0 + h * Math.ceil((-turn / 2 - s0) / h - 1e-9), feet = [], outs = [];
    for (let k = 0; k < N; k++) { const u = first + h * k, q = (u * u) / 2; feet.push([u, -q, 1 + q]); outs.push([u, 1 - q, q]); }
    const G = around(model, key, { kind: 'pt', p: ORIGIN, slack: 0.27, cusp: true }, { y, par: 0, M: inv(Kr) }, false, null, deeps, maxLooked);
    const NB = 4, wb = turn / NB;
    const wantedFor = (T) => (_tlb, vx, vy, vz, m) => {
      let x1 = Infinity, x2 = -Infinity, y1 = Infinity, y2 = 0;
      for (let j = 0; j < m; j++) {
        const lam = vy[j] + vz[j], xj = vx[j] / lam, yj = 1 / lam;
        _arXs[j] = xj; _arYs[j] = yj;
        if (xj < x1) x1 = xj; if (xj > x2) x2 = xj; if (yj < y1) y1 = yj;
      }
      for (let j = 0; j < m; j++) {
        const i2 = j + 1 < m ? j + 1 : 0, xj = _arXs[j], yj = _arYs[j], x2j = _arXs[i2], y2j = _arYs[i2], dx = xj - x2j;
        let top = yj > y2j ? yj : y2j;
        if (Math.abs(dx) > 1e-12) {
          const c = (xj * xj + yj * yj - x2j * x2j - y2j * y2j) / (2 * dx);
          if ((c - xj) * (c - x2j) < 0) top = Math.hypot(xj - c, yj);
        }
        if (top > y2) y2 = top;
      }
      for (let b = 0; b < NB; b++) {
        const Tb = T[b];
        if (!(Tb > 0)) continue;
        const E = (1 - Tb) / (1 + Tb), lo = y1 > E ? y1 : E, hi = y2 < 1 ? y2 : 1;
        if (lo > hi) continue;
        const ym = Math.max(lo, Math.min(hi, (1 + E) * 0.5)), most = (ym - E) * (1 - ym);
        const gap = Math.max(0, x1 - (first + (b + 1) * wb), first + b * wb - x2);
        if (gap * gap <= most) return true;
      }
      return false;
    };
    const felt = feel(G, N, feet, outs, NB, (k) => Math.min(NB - 1, Math.floor((k * NB) / N)), wantedFor, 0, false);
    if (make) {
      out[key] = make({ kind: 'cusp', key, n: N, open: true, rs: felt, round: (a) => soften(a, (SOFT / (h / turn)) ** 2), gap: (r) => h * Math.exp(r), reach: (r) => Math.max(0, r - CUSP_DEEP), i0: Math.ceil((-turn / 2 - s0) / h - 1e-9), floor: -9,
        pt: (k, r) => { const u = first + h * k, e = Math.exp(r), q = (u * u * e) / 2; return apply(down, [u * e, Math.sinh(r) - q, Math.cosh(r) + q]); } });
      return;
    }
    const rs = soften(felt, (SOFT / (h / turn)) ** 2), pts = [];
    const atCusp = (k) => { const u = first + h * k, r = rs[((k % N) + N) % N], e = Math.exp(r), q = (u * u * e) / 2; return apply(down, [u * e, Math.sinh(r) - q, Math.cosh(r) + q]); };
    for (let k = 0; k <= N; k++) pts.push(atCusp(k));
    out[key] = { open: true, cusp: true, room: felt.room, reach: Math.max(0, Math.max(...rs) - CUSP_DEEP), off: rs, h: h / turn, i0: Math.ceil((-turn / 2 - s0) / h - 1e-9), pts, prev: atCusp(-1), next: atCusp(N + 1) };
  };
  // ---- cone points: a ring, its rays counted from the direction the cone point's comma is turned to
  for (let f = 0; f < st.orders.length; f++) {
    if (st.orders[f] === Infinity) continue;                              // (a cusp: below)
    const h = geo.home[f], key = 'f' + f, Phi = mul(cornerFrame(geo, f), rot(starts[key] || 0));
    feelCone(key, st.orders[f], h.y, Phi, Phi);
  }
  // ---- the ends of handles, mirrors and necks: beside the line, on the feature's side of it
  const UP = [0, 1, 0];
  const along = (key, c, sd, deep = 0) => {
    const K = geo.hex[sd.y].end[sd.i].K, len = st.cuts[c].len, N = bandN, h = len / N, chd = Math.cosh(deep), shd = Math.sinh(deep);
    // (the points stand at u0 + k h along the line; a row draws those from half a turn before its own point to half a turn after)
    const u0 = starts[key] || 0, first = u0 + h * Math.ceil((-len / 2 - u0) / h - 1e-9), feet = [], ups = [];
    for (let k = 0; k < N; k++) {
      const u = first + h * k;
      if (deep) { feet.push([Math.sinh(u) * chd, -shd, Math.cosh(u) * chd]); ups.push([-Math.sinh(u) * shd, chd, -Math.cosh(u) * shd]); }
      else { feet.push([Math.sinh(u), 0, Math.cosh(u)]); ups.push(UP); }
    }
    const at = (u, r) => { const q = r - deep; return [Math.sinh(u) * Math.cosh(q), Math.sinh(q), Math.cosh(u) * Math.cosh(q)]; };
    const G = around(model, key, segStart(tx(-len / 2), len + h), { y: sd.y, par: 0, M: inv(K) }, true, String(c), deeps, maxLooked);
    const NB = Math.max(1, Math.ceil(len / 0.25)), wb = len / NB;
    const wantedFor = (T, getVer) => {
      // Cache per-bin hyperbolic coefficients whenever T changes (zero atanh/cosh per tile!)
      const bKk = new Float64Array(NB), bT2 = new Float64Array(NB), bHyp = new Float64Array(NB), bYLim = new Float64Array(NB);
      const bTLo = new Float64Array(NB), bTHi = new Float64Array(NB);
      const bChLo = new Float64Array(NB), bShLo = new Float64Array(NB);
      const bChHi = new Float64Array(NB), bShHi = new Float64Array(NB);
      for (let b = 0; b < NB; b++) {
        const lo = first + b * wb, hi = first + (b + 1) * wb;
        bTLo[b] = Math.tanh(lo); bTHi[b] = Math.tanh(hi);
        bChLo[b] = Math.cosh(lo); bShLo[b] = Math.sinh(lo);
        bChHi[b] = Math.cosh(hi); bShHi[b] = Math.sinh(hi);
      }
      let ver = -1, maxYLim = Infinity;
      return (_tlb, vx, vy, vz, m, H) => {
        const cv = getVer();
        if (cv !== ver) {
          ver = cv;
          let myl = -1;
          for (let b = 0; b < NB; b++) {
            const Tb = T[b];
            if (!(Tb > 0)) { bKk[b] = 0; bYLim[b] = -1; continue; }
            const kk = 1 / (chd - Tb * shd), T2 = (Tb * chd - shd) * kk;
            const hyp2 = kk * kk + T2 * T2;
            bKk[b] = kk; bT2[b] = T2; bHyp[b] = Math.sqrt(hyp2);
            let ylim = -1;
            if (hyp2 >= 1) {
              const den = 1 - T2 * T2;
              ylim = den > 1e-12 ? (kk * T2 + Math.sqrt(hyp2 - 1)) / den : Infinity;
            }
            bYLim[b] = ylim;
            if (ylim > myl) myl = ylim;
          }
          maxYLim = myl;
        }
        const sideCosh = H.sideCosh, sideSinh = H.sideSinh, sideInvS = H.sideInvS;
        let xMin = vx[0], zMin = vz[0], xMax = xMin, zMax = zMin, ymin = Infinity;
        for (let j = 0; j < m; j++) {
          const j2 = j + 1 < m ? j + 1 : 0;
          const p1 = vy[j], q1 = vy[j2];
          const xv = vx[j], zv = vz[j];
          if (j > 0) {
            if (xv * zMin < xMin * zv) { xMin = xv; zMin = zv; }
            if (xv * zMax > xMax * zv) { xMax = xv; zMax = zv; }
          }
          let low = p1 < q1 ? p1 : q1;
          const invS = sideInvS[j];
          if (p1 > 0 && invS > 0) {
            const C = sideCosh[j], be = (q1 - p1 * C) * invS;
            if (be < 0 && -be * C < p1 * sideSinh[j]) {
              const d2 = p1 * p1 - be * be;
              if (d2 < low * low) low = d2 > 0 ? Math.sqrt(d2) : 0;
            }
          }
          if (low < ymin) ymin = low;
        }
        if (ymin < 0) ymin = 0;
        if (ymin > maxYLim) return false;
        let r1 = xMin / zMin, r2 = xMax / zMax;
        if (r1 < -1 + 1e-15) r1 = -1 + 1e-15; else if (r1 > 1 - 1e-15) r1 = 1 - 1e-15;
        if (r2 < -1 + 1e-15) r2 = -1 + 1e-15; else if (r2 > 1 - 1e-15) r2 = 1 - 1e-15;
        const tFirst = bTLo[0], tLast = bTHi[NB - 1];
        // Disjoint right of all bins: only need ch1/sh1 (no overlap possible, no ch2/sh2)
        if (r1 > tLast) {
          const ch1 = 1 / Math.sqrt(1 - r1 * r1), sh1 = r1 * ch1;
          const invSqrtY = 1 / Math.sqrt(1 + ymin * ymin);
          for (let b = NB - 1; b >= 0; b--) {
            if (ymin > bYLim[b]) continue;
            const kk = bKk[b], T2 = bT2[b];
            const most = T2 > 0 && ymin * kk <= T2 ? bHyp[b] : (kk + T2 * ymin) * invSqrtY;
            if (ch1 * bChHi[b] - sh1 * bShHi[b] <= most) return true;
          }
          return false;
        }
        // Disjoint left of all bins: only need ch2/sh2
        if (r2 < tFirst) {
          const ch2 = 1 / Math.sqrt(1 - r2 * r2), sh2 = r2 * ch2;
          const invSqrtY = 1 / Math.sqrt(1 + ymin * ymin);
          for (let b = 0; b < NB; b++) {
            if (ymin > bYLim[b]) continue;
            const kk = bKk[b], T2 = bT2[b];
            const most = T2 > 0 && ymin * kk <= T2 ? bHyp[b] : (kk + T2 * ymin) * invSqrtY;
            if (bChLo[b] * ch2 - bShLo[b] * sh2 <= most) return true;
          }
          return false;
        }
        // Overlaps [tFirst, tLast]: check overlapping bins first (zero sqrt!), then check remaining bins
        for (let b = 0; b < NB; b++) {
          if (r1 <= bTHi[b] && r2 >= bTLo[b] && ymin <= bYLim[b]) return true;
        }
        const ch1 = 1 / Math.sqrt(1 - r1 * r1), sh1 = r1 * ch1;
        const ch2 = 1 / Math.sqrt(1 - r2 * r2), sh2 = r2 * ch2;
        const invSqrtY = 1 / Math.sqrt(1 + ymin * ymin);
        for (let b = 0; b < NB; b++) {
          if (ymin > bYLim[b]) continue;
          const kk = bKk[b], T2 = bT2[b];
          const most = T2 > 0 && ymin * kk <= T2 ? bHyp[b] : (kk + T2 * ymin) * invSqrtY;
          if (r1 > bTHi[b]) {
            if (ch1 * bChHi[b] - sh1 * bShHi[b] <= most) return true;
          } else if (r2 < bTLo[b]) {
            if (bChLo[b] * ch2 - bShLo[b] * sh2 <= most) return true;
          }
        }
        return false;
      };
    };
    const felt = feel(G, N, feet, ups, NB, (k) => Math.min(NB - 1, Math.floor((k * NB) / N)), wantedFor, deep, false);
    if (make) {
      // (an open funnel's distances are counted from the hypercycle its rim is measured from, `deep` beyond its cuff:
      // the floor of its cell is that curve)
      out[key] = make({ kind: 'band', key, n: N, open: true, rs: felt, round: (a) => soften(a, (SOFT / h) ** 2), gap: (r) => h * Math.cosh(r - deep), reach: (r) => Math.abs(r - deep), i0: Math.ceil((-len / 2 - u0) / h - 1e-9), floor: 0, deep,
        pt: (k, r) => at(first + h * k, r) });
      return;
    }
    const rs = soften(felt, (SOFT / h) ** 2), pts = [];
    for (let k = 0; k <= N; k++) pts.push(at(first + h * k, rs[k % N]));
    // (i0: which point of the rim's own row of points the first one is, counted from u0. A picture that draws a
    // small copy with fewer points takes every second, fourth or eighth by THAT count, so that it draws the same
    // points wherever a turn of the rim begins: a Cut moves where the turns begin, and must not move a pixel)
    out[key] = { open: true, room: felt.room, reach: Math.max(...rs.map((r) => Math.abs(r - deep))), h, i0: Math.ceil((-len / 2 - u0) / h - 1e-9), pts, prev: at(first - h, rs[N - 1]), next: at(first + h * (N + 1), rs[1 % N]), ...(deep ? { off: rs, deep } : {}) };
  };
  // ---- cusps: beside the horocycle the rim is measured from (CUSP_DEEP inside the one of length 1), outside it.
  for (let f = 0; f < st.orders.length; f++) {
    if (st.orders[f] !== Infinity) continue;
    const hm = geo.home[f];
    feelCusp('f' + f, geo.hex[hm.y].end[hm.i].K, hm.y);
  }
  // ---- corners on mirror-double surfaces (reflective polygons, cone+crown, two-border crowns, half-funnels with corners)
  if (st.mirrorDouble && st.corners && st.corners.length) {
    for (let k = 0; k < st.corners.length; k++) {
      const hm = geo.corner[k];
      if (!hm) continue;
      const key = 'k' + k, p = st.corners[k];
      if (p === Infinity) {
        feelCusp(key, cornerEndFrame(geo, st, hm.y, hm.i), hm.y);
      } else {
        const sAng = starts[key] || 0, Phi = mul(cornerEndFrame(geo, st, hm.y, hm.i), rot(sAng));
        feelCone(key, p, hm.y, Phi, rot(sAng));
      }
    }
  }
  const collar = (y) => st.pants[y].some((e) => e.k !== undefined || e.twin);
  for (const id of Object.keys(st.cuts)) {
    const cut = st.cuts[id], sides = geo.sides[id] || [];
    if (cut.o !== undefined) { for (const s of [0, 1]) if (sides[s]) along('c' + id + (s ? '+' : '-'), id, sides[s]); }
    else if (cut.mir !== undefined || cut.cross !== undefined || (cut.crown !== undefined && st.mirrorDouble !== 'two-border')) {
      const sd = st.mirrorDouble === 'half-funnel' || st.mirrorDouble === 'two-border' ? sides[0] : sides.find((x) => x && !collar(x.y));
      if (sd) along('c' + id, id, sd, deeps[id] || 0);
    }
  }
  Object.defineProperty(out, 'fast', { value: !!fast, enumerable: false, configurable: true, writable: true });
  return out;
}

/** The nearest thing to the point x of the picture: { f } or { c }, within the given reaches (distances); else null. */
export function pick(model, sc, x, reachCone, reachLine, fullSphere = false) {
  if (model.kind === 'B') return null;
  if (model.kind === 'S') return pickSphere(model.st, sc, x, reachCone, fullSphere);
  if (model.kind === 'E' && model.euclid) return pickEuclid(model.st, sc, x, reachCone, reachLine);
  let best = null;
  if (model.kind === 'H') {
    for (const c of sc.cones) { const d = dist(c.p, x); if (d < reachCone && (!best || d < best.d)) best = { d, hit: { f: c.f } }; }
    // (a cusp: anywhere in its horoball of length 1, or that near to it)
    for (const c of sc.ideal || []) { const d = Math.max(0, horoDist(x, c.X)); if (d < reachCone && (!best || d < best.d)) best = { d, hit: { f: c.f } }; }
    if (!best) for (const l of sc.lines) { const d = Math.abs(Math.asinh(mdot(x, l.n))); if (d < reachLine && (!best || d < best.d)) best = { d, hit: { c: l.c } }; }
    // (an open funnel: anywhere in it, or that near to its cuff)
    if (!best) for (const l of sc.funnels || []) { const d = Math.max(0, Math.asinh(mdot(x, l.n))); if (d < reachLine && (!best || d < best.d)) best = { d, hit: { c: l.c } }; }
  } else {
    for (const c of sc.cones) { const d = Math.hypot(c.p[0] - x[0], c.p[1] - x[1]); if (d < reachCone && (!best || d < best.d)) best = { d, hit: { f: c.f } }; }
    if (!best) for (const l of sc.lines) { const d = Math.abs((x[0] - l.p[0]) * -l.t[1] + (x[1] - l.p[1]) * l.t[0]); if (d < reachLine && (!best || d < best.d)) best = { d, hit: { c: l.c } }; }
  }
  return best ? best.hit : null;
}
