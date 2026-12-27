// tiler.js — the tiles of a picture that moves: kept from one picture to the next, so that only those that come into
// view are walked to (tile-walk.js finds them all afresh).

import { I3, mul, mulInto, inv, invInto, tidy, det } from './hyp.js';
import { inv3, sameMat9 } from './gl-math.js';
import { TileSet, knownWithin } from './tile-set.js';
import { elementaryTiles, rootTile, geoMaxHexR, bandWindow, normalizeUhpFrustum, NO_FRUSTUM, startInWindow, uhpPointInFrustum, uhpFrustumCovers, uhpFrustumEqual, coshGapRow, coshGapLe, fillZLim } from './tile-walk.js';
import { cusped } from './tree.js';
import { tileHere } from './tile-locate.js';

export const AHEAD_MARGIN = 0.3;
/** Farther out than this (a cosh) the camera of a page is counted anew at the next walk, as the hand's own is (model.js, advanceCam). */
const CAM_FAR = 50;

/**
 * Incremental directional-frontier tiler. Maintains active tiles + boundary frontier in an anchor frame,
 * re-anchoring when relView[8] > cosh(3.0) or topology changes, evicting trailing tiles with hysteresis R + 0.15,
 * and seeding BFS only from leading-hemisphere boundary tiles.
 */
/** Is the page's view the one that geo.cam was last said to be the camera of? */
const standsAsSaid = (geo) => geo._expectedRoot === geo.st.root && sameMat9(geo._expectedView, geo.st.view);

export function createIncrementalTiler() {
  let activeSet = new TileSet(1024);
  let active = [];
  let ahead = null;             // (a set of tiles being made ahead of the next change of anchor: makeAhead)
  let spareSet = null;
  const queue = [];
  const evicted = [];
  const tilePool = [];
  // (the tile of each number. A set tells a tile by its number and not by its place in the list: a tile that goes moves
  // all those after it, and each of them was looked up in the set at every step to be told its new place)
  const byNo = [], freeNos = [];
  let geoRef = null;
  let RRef = NaN;
  let lastViewR = NaN;
  let maxRef = 60000;
  let anchorCam = null;
  let anchorRel = null;
  let prevCam = null;
  let prevRelIn = null;
  let prevRoot = -1;
  let prevRootM = null;
  let prevEpoch = 0;
  let prevFrustum = null;
  let travelDist = 0;
  // (the number of the anchor the tiles are laid from: whoever keeps anything in its coordinates, as the scene keeps
  // its marks (pattern.js), asks this before using them, because the walk that moved the anchor may have been another's)
  let anchorNo = 0;
  let maxHexR = 0;
  const relView = new Float64Array(9);
  const stepMat = new Float64Array(9);
  const stepInv = new Float64Array(9);
  const _inv = new Float64Array(9);
  const _rel2 = new Float64Array(9);

  function copy9(dst, src) {
    dst[0] = src[0]; dst[1] = src[1]; dst[2] = src[2];
    dst[3] = src[3]; dst[4] = src[4]; dst[5] = src[5];
    dst[6] = src[6]; dst[7] = src[7]; dst[8] = src[8];
  }

  function acquireTile(y, par, needM) {
    const t = tilePool.pop();
    if (t) {
      t.y = y;
      t.par = par;
      t.near = 0;
      if (needM && !t.M) t.M = [0, 0, 0, 0, 0, 0, 0, 0, 0];
      t.inView = true;
      t.isBoundary = false;
      t.bMask = 0;
      // The two scene caches mark independent walks on the same pooled tile.
      t._featEpoch = 0;
      t._lineEpoch = 0;
      t.feats = null;
      return t;
    }
    const no = nextNo();
    if (freeNos.length) freeNos.pop();
    return (byNo[no] = {
      y, par, no,
      near: 0,                    // (which of its neighbours, geo.nb[y][par], are known to be in the set: a bit each. There are 15 at the most)
      Ma: [0, 0, 0, 0, 0, 0, 0, 0, 0],
      Mca: [0, 0, 0, 0, 0, 0, 0, 0, 0],
      Mc: [0, 0, 0, 0, 0, 0, 0, 0, 0],
      M: needM ? [0, 0, 0, 0, 0, 0, 0, 0, 0] : null,
      cx: 0, cy: 0, cz: 0,
      inView: true, isBoundary: false, bMask: 0, _featEpoch: 0, _lineEpoch: 0, feats: null,
    });
  }
  /** The number that the next tile acquired will have. */
  const nextNo = () => (tilePool.length ? tilePool[tilePool.length - 1].no : freeNos.length ? freeNos[freeNos.length - 1] : byNo.length);

  function releaseTile(t) {
    t.feats = null;
    if (tilePool.length < 20000) tilePool.push(t);
    else { byNo[t.no] = null; freeNos.push(t.no); }
  }

  function releaseActive() {
    for (let i = 0; i < active.length; i++) releaseTile(active[i]);
    active.length = 0;
  }

  function reset() {
    activeSet.clear();
    releaseActive();
    queue.length = 0;
    evicted.length = 0;
    geoRef = null;
    RRef = NaN;
    lastViewR = NaN;
    anchorCam = null;
    anchorRel = null;
    prevCam = null;
    prevRelIn = null;
    prevRoot = -1;
    prevRootM = null;
    prevEpoch = 0;
    prevFrustum = null;
    travelDist = 0;
    dropAhead();
  }

  function expandAheadFrustum(uf) {
    if (!uf) return null;
    const chA = Math.cosh(AHEAD_MARGIN), shA = Math.sinh(AHEAD_MARGIN);
    const scale = Math.exp(AHEAD_MARGIN);
    const coreZ = uf.coreZ > 0 ? Math.cosh(Math.acosh(Math.max(1, uf.coreZ)) + AHEAD_MARGIN) : 0;
    if (uf.band) return bandWindow(uf.xHalf + AHEAD_MARGIN, uf.slack, uf.maxDen * scale, coreZ);
    return {
      cosA: uf.cosA,
      sinA: uf.sinA,
      xMin: Number.isFinite(uf.xMin) ? Math.min(uf.xMin * scale - 0.4, uf.xMin - 0.6) : -Infinity,
      xMax: Number.isFinite(uf.xMax) ? Math.max(uf.xMax * scale + 0.4, uf.xMax + 0.6) : Infinity,
      maxDen: uf.maxDen * scale,
      sh: uf.sh * chA + shA * Math.sqrt(1 + uf.sh * uf.sh),
      coreZ,
    };
  }

  function fullRebuild(geo, R, max, relViewIn, needM, why = '', uf = null) {
    dropAhead();
    activeSet.clear(knownWithin(geo));
    releaseActive();
    queue.length = 0;
    while (evicted.length) releaseTile(evicted.pop());
    maxHexR = geoMaxHexR(geo);
    const start = tileHere(geo) || rootTile(geo);
    walk(geo, start, R, max, needM, activeSet, active, uf);
    if (!geo.cam) geo.cam = I3.slice();
    // (from here on geo.cam is where the tiles count the camera while the page's view is this one. That it was so for another view, before the page jumped here, is no longer true, and
    // whoever goes by geo.cam is told so by the epoch. Until Thu 24 Dec 2026 a view that was left by a jump and come back to was taken for one that had not moved, and had the
    // tiles of the place that the page had jumped to: the pictures that a figure wears are drawn each from a place of its own, torus-print.js)
    // And it is counted from here: a view that goes out by a step and comes back by a jump, over and over, as from one of those pictures to the pane's own, took the camera a step farther each time and never back. After a
    // dozen rests it stood so far out that its numbers had no digit left for where it stands to the tiles, and those were lost, or walked again beside themselves up to the last one there is room for: pictures of o∗642 with
    // nothing on them (found the same day)
    if (!relViewIn && (!standsAsSaid(geo) || geo.cam[8] > CAM_FAR)) {
      geo._expectedView = geo.st.view.slice(); geo._expectedRoot = geo.st.root;
      geo.cam = I3.slice(); geo.camEpoch = (geo.camEpoch || 0) + 1; geo.camPrev = null;
    }
    anchorNo++;
    anchorCam = geo.cam.slice();
    prevCam = anchorCam.slice();
    anchorRel = relViewIn ? relViewIn.slice() : I3.slice();
    prevRelIn = relViewIn ? relViewIn.slice() : null;
    prevRoot = geo.st.root;
    prevRootM = geo.st.view.slice();
    prevEpoch = geo.camEpoch || 0;
    prevFrustum = uf ? { ...uf } : null;
    travelDist = 0;
    geoRef = geo;
    RRef = R;
    lastViewR = R;
    maxRef = max;
    relView.set(I3);
    const out = [];
    for (let i = 0; i < active.length; i++) if (active[i].inView) out.push(active[i]);
    return { tiles: out, rebuilt: true, why, reused: 0, added: out.length, evicted: 0, relView: I3 };      // (why: what made a walk inside the frame necessary, for whoever asks what a slow frame was doing)
  }

  function initBfs(job, geo, walkR, startY, startPar, startM, uf) {
    job.zmax = Math.cosh(walkR);
    job.shmax = Math.sinh(walkR);
    job.zLimByY = fillZLim(geo.hc, job.zmax, job.shmax, 1);
    const first = acquireTile(startY, startPar, job.needM);
    mulInto(first.Mca, startM, geo.C[startY]);
    copy9(first.Ma, startM);
    copy9(first.Mc, first.Mca);
    if (job.needM) copy9(first.M, first.Ma);
    const fx = first.Mc[2], fy = first.Mc[5], fz = first.Mc[8];
    first.cx = fx; first.cy = fy; first.cz = fz;
    let useUf = uf;
    if (useUf && !uhpPointInFrustum(useUf, fx, fy, fz)) useUf = null;
    job.useUf = useUf;
    const uCoreZ = useUf ? useUf.coreZ : 0;
    job.uCoreNearZ = uCoreZ > 0 ? Math.cosh(Math.acosh(Math.max(1, uCoreZ)) + 2 * geoMaxHexR(geo) + 0.15) : 0;
    first.inView = coshGapLe(geo.hc[startY], first.Mc[6], first.Mc[7], fz, job.zmax, job.shmax);
    job.set.addIdxXYZ(first.y, first.par, fx, fy, fz, TileSet.slack(fz), first.no);
    job.list.push(first);
    addInWindow(geo, useUf, { y: startY, par: startPar, M: startM }, job.set, job.list, job.needM, job.zmax, job.shmax, null);
    job.q = 0;
  }

  /** The tile under the window's own middle, where the window tells it (tile-walk.js, startInWindow), laid with those of `into`; null where it is one of them, or lies out of reach. back: the motion from the picture's frame to the one they are laid in, null where it is the same. */
  function addInWindow(geo, uf, start, set, into, needM, zmax, shmax, back) {
    const at = startInWindow(geo, uf, start);
    if (!at) return null;
    const t = acquireTile(at.y, at.par, needM), c = mulInto(t.Mc, at.M, geo.C[at.y]), a = back ? mulInto(t.Mca, back, c) : t.Mca;
    if (!back) copy9(a, c);
    mulInto(t.Ma, a, geo.Ci[at.y]);
    if (needM) copy9(t.M, at.M);
    t.cx = c[2]; t.cy = c[5]; t.cz = c[8];
    if (!coshGapLe(geo.hc[at.y], c[6], c[7], c[8], zmax, shmax) || !set.addIdxXYZ(at.y, at.par, a[2], a[5], a[8], TileSet.slack(a[8]), t.no)) { releaseTile(t); return null; }
    into.push(t);
    return t;
  }

  function advanceBfs(job, sliced, deadline) {
    const { geo, list: into, set, max, needM, zmax, shmax, zLimByY, useUf, uCoreNearZ } = job;
    const hc = geo.hc, nb = geo.nb, Ci = geo.Ci;
    const { cosA: uCos, sinA: uSin, xMin: uXMin, xMax: uXMax, maxDen: uMaxDen, sh: uSh, coreZ: uCoreZ, band: uBand = false } = useUf || NO_FRUSTUM;
    let q = job.q, processed = 0;
    for (; q < into.length && into.length < max; q++) {
      const t = into[q], list = nb[t.y][t.par], a = t.Mca;
      const a0 = a[0], a1 = a[1], a2 = a[2], a3 = a[3], a4 = a[4], a5 = a[5], a6 = a[6], a7 = a[7], a8 = a[8];
      let bMask = 0, near = 0;
      for (let k = 0; k < list.length; k++) {
        const r = list[k], b = r.Mc, ry = r.y;
        const b2 = b[2], b5 = b[5], b8 = b[8];
        const cz = a6 * b2 + a7 * b5 + a8 * b8;
        if (cz > zLimByY[ry]) { bMask |= 1; continue; }
        let cx = 0, cy = 0, haveXY = false;
        if (useUf && cz > uCoreZ) {
          cx = a0 * b2 + a1 * b5 + a2 * b8;
          cy = a3 * b2 + a4 * b5 + a5 * b8;
          haveXY = true;
          const rx = uCos * cx - uSin * cy;
          const ryU = uSin * cx + uCos * cy;
          const den = uBand ? cz : cz - ryU;
          const coreBit = cz <= uCoreNearZ ? 1 : 0;
          if ((uBand ? Math.abs(ryU) : den) > uMaxDen) { bMask |= 2 | coreBit; continue; }
          if (rx < uXMin * den - uSh) { bMask |= 4 | coreBit; continue; }
          if (rx > uXMax * den + uSh) { bMask |= 8 | coreBit; continue; }
        }
        const b0 = b[0], b1 = b[1], b3 = b[3], b4 = b[4], b6 = b[6], b7 = b[7];
        const m6 = a6 * b0 + a7 * b3 + a8 * b6;
        const m7 = a6 * b1 + a7 * b4 + a8 * b7;
        if (!coshGapLe(hc[ry], m6, m7, cz, zmax, shmax)) { bMask |= 1; continue; }
        if (!haveXY) {
          cx = a0 * b2 + a1 * b5 + a2 * b8;
          cy = a3 * b2 + a4 * b5 + a5 * b8;
        }
        near |= 1 << k;                                                // (taken now, or there already)
        if (!set.addIdxXYZ(ry, r.par, cx, cy, cz, TileSet.slack(cz), nextNo())) continue;
        const m0 = a0 * b0 + a1 * b3 + a2 * b6;
        const m1 = a0 * b1 + a1 * b4 + a2 * b7;
        const m3 = a3 * b0 + a4 * b3 + a5 * b6;
        const m4 = a3 * b1 + a4 * b4 + a5 * b7;
        const nt = acquireTile(ry, r.par, needM);
        const dMca = nt.Mca, dMc = nt.Mc, dMa = nt.Ma;
        dMca[0] = m0; dMca[1] = m1; dMca[2] = cx; dMca[3] = m3; dMca[4] = m4; dMca[5] = cy; dMca[6] = m6; dMca[7] = m7; dMca[8] = cz;
        dMc[0] = m0; dMc[1] = m1; dMc[2] = cx; dMc[3] = m3; dMc[4] = m4; dMc[5] = cy; dMc[6] = m6; dMc[7] = m7; dMc[8] = cz;
        const ci = Ci[ry];
        const c0 = ci[0], c1 = ci[1], c2 = ci[2], c3 = ci[3], c4 = ci[4], c5 = ci[5], c6 = ci[6], c7 = ci[7], c8 = ci[8];
        dMa[0] = m0 * c0 + m1 * c3 + cx * c6; dMa[1] = m0 * c1 + m1 * c4 + cx * c7; dMa[2] = m0 * c2 + m1 * c5 + cx * c8;
        dMa[3] = m3 * c0 + m4 * c3 + cy * c6; dMa[4] = m3 * c1 + m4 * c4 + cy * c7; dMa[5] = m3 * c2 + m4 * c5 + cy * c8;
        dMa[6] = m6 * c0 + m7 * c3 + cz * c6; dMa[7] = m6 * c1 + m7 * c4 + cz * c7; dMa[8] = m6 * c2 + m7 * c5 + cz * c8;
        if (needM) copy9(nt.M, dMa);
        nt.cx = cx; nt.cy = cy; nt.cz = cz;
        into.push(nt);
        if (into.length >= max) break;
      }
      t.near = near;
      if (bMask) { t.isBoundary = true; t.bMask = bMask; }
      if (sliced && (++processed & 63) === 0 && performance.now() >= deadline) {
        job.q = q + 1;
        return false;
      }
    }
    job.q = q;
    for (let u = q; u < into.length; u++) { into[u].isBoundary = true; into[u].bMask = 15; }
    return true;
  }

  function walk(geo, start, R, max, needM, set, into, uf = null) {
    const job = { geo, max, needM, set, list: into, q: 0, zmax: 0, shmax: 0, zLimByY: null, useUf: null, uCoreNearZ: 0 };
    initBfs(job, geo, R, start.y, start.par, start.M, uf);
    advanceBfs(job, false, Infinity);
  }

  const Z_AHEAD_FITS = Math.cosh(AHEAD_MARGIN - 0.02), Z_AHEAD_AT = Math.cosh(1.45), TRAVEL_AHEAD_AT = 3.0;

  function dropAhead() {
    const job = ahead;
    ahead = null;
    if (!job || !job.list) return;
    for (let i = 0; i < job.list.length; i++) releaseTile(job.list[i]);
    job.list = null;
    if (!spareSet && job.set) spareSet = job.set;
  }

  function makeAhead(geo, R, max, needM, cam, defer, warm, uf = null) {
    if (ahead) dropAhead();
    const start = tileHere(geo) || rootTile(geo);
    const sm = start.M, aheadUf = expandAheadFrustum(uf);
    const job = ahead = {
      geo, R, max, needM, y: start.y, par: start.par,
      M: [sm[0], sm[1], sm[2], sm[3], sm[4], sm[5], sm[6], sm[7], sm[8]],
      cam: cam.slice(), uf: uf ? { ...uf } : null, aheadUf, set: null, list: null, done: false,
      stage: 0, q: 0, warmIdx: 0, zmax: 0, shmax: 0, zLimByY: null, useUf: null, uCoreNearZ: 0,
    };
    const stepAhead = (remainingMs) => {
      if (ahead !== job) return false;
      const sliced = Number.isFinite(remainingMs) && remainingMs > 0 && typeof performance !== 'undefined';
      const deadline = sliced ? performance.now() + Math.min(3.0, remainingMs) : Infinity;

      if (job.stage === 0) {
        job.set = spareSet || new TileSet(1024);
        spareSet = null;
        job.set.clear(knownWithin(geo));
        job.list = [];
        initBfs(job, geo, R + AHEAD_MARGIN, job.y, job.par, job.M, aheadUf);
        job.stage = 1;
      }

      if (job.stage === 1) {
        if (!advanceBfs(job, sliced, deadline)) return true;
        job.stage = 2;
        if (sliced && warm && performance.now() >= deadline) return true;
      }

      if (job.stage === 2) {
        if (warm) {
          const into = job.list;
          let wi = job.warmIdx, wCount = 0;
          for (; wi < into.length; wi++) {
            warm(geo, into[wi]);
            if (sliced && (++wCount & 31) === 0 && performance.now() >= deadline) {
              job.warmIdx = wi + 1;
              return true;
            }
          }
          job.warmIdx = wi;
        }
        job.stage = 3;
        job.done = true;
      }
      return false;
    };
    defer(stepAhead);
    return job;
  }

  /** The set made ahead becomes the set: its anchor is where the view stood when it was asked for, `rel` the way from there to here. */
  function takeAhead(rel) {
    const job = ahead;
    ahead = null;
    releaseActive();
    spareSet = activeSet;
    activeSet = job.set;
    active = job.list;
    anchorNo++;
    anchorCam = job.cam;
    RRef = job.R;
    relView.set(rel);
    travelDist = Math.acosh(Math.max(1, rel[8]));
  }

  /**
   * The page's own view as the tiles count it (geo.cam), moved on by what the page's motion (st.view) has moved by since
   * the last step where nobody moved it: the camera. Or the reason why the tiles cannot follow the view, in words.
   */
  function cameraNow(geo) {
    if (!geo.cam) return 'no view to go by';
    const ep = geo.camEpoch || 0;
    if (ep !== prevEpoch) {
      if (ep !== prevEpoch + 1 || !geo.camPrev) return 'the view was set anew';
      const invP = inv(geo.camPrev);
      anchorCam = tidy(mul(anchorCam, invP));
      prevCam = tidy(mul(prevCam, invP));
      if (ahead) ahead.cam = tidy(mul(ahead.cam, invP));
      prevEpoch = ep;
    }
    if (standsAsSaid(geo)) return geo.cam;
    if (geo.st.root !== prevRoot || !prevRootM) return 'the view was set anew';
    // (by the whole inverse, and not by the short one of a true motion: the view that an open tile's picture is drawn from is the plain product of all that a hand has done, open-hand.js. Told from a tile six units off, the
    // step from one such picture to the next was wrong by three in ten thousand of the plane's unit, and that many px on the screen at a zoom of 16. Found Fri 25 Dec 2026)
    mulInto(stepMat, geo.st.view, inv3(prevRootM));
    if (!(stepMat[8] <= Math.cosh(1.2) && det(stepMat) > 0)) return 'the view jumped';
    const cam = tidy(mul(stepMat, prevCam));
    geo.cam = cam.slice();
    geo._expectedView = geo.st.view.slice();
    geo._expectedRoot = geo.st.root;
    return cam;
  }

  /** The view the tiles stand at now, for the next step to go from. */
  function noteView(geo, R, relViewIn, curCam) {
    lastViewR = R;
    if (relViewIn) prevRelIn = relViewIn.slice();
    else prevCam = curCam.slice();
    prevRoot = geo.st.root;
    prevRootM = geo.st.view.slice();
  }

  /** The tiles in view where nothing moved: those of the step before, asked again if the reach is another. */
  function tilesStill(geo, R, rViewChanged) {
    const out = [];
    if (rViewChanged) {
      const zView = Math.cosh(R), shView = Math.sinh(R), hc = geo.hc;
      for (let i = 0; i < active.length; i++) {
        const t = active[i], mc = t.Mc;
        const ok = coshGapLe(hc[t.y], mc[6], mc[7], mc[8], zView, shView);
        t.inView = ok;
        if (ok) out.push(t);
      }
    } else {
      for (let i = 0; i < active.length; i++) if (active[i].inView) out.push(active[i]);
    }
    return out;
  }

  // Pure SO(2) rotation about the hyperbolic origin on Disc/Klein: every tile's hyperbolic distance to the
  // origin is strictly invariant, so rotate Mc (and M) rows 0..1 in-place without coshGapRow, eviction, or BFS.
  function tilesTurned(geo, R, rViewChanged, needM) {
    const cRaw = 0.5 * (stepMat[0] + stepMat[4]);
    const sRaw = 0.5 * (stepMat[3] - stepMat[1]);
    const invL = 1 / Math.hypot(cRaw, sRaw);
    const rc = cRaw * invL, rs = sRaw * invL;
    const hc = geo.hc, Ci = geo.Ci;
    const zView = rViewChanged ? Math.cosh(R) : 0;
    const shView = rViewChanged ? Math.sinh(R) : 0;
    const out = [];
    for (let i = 0; i < active.length; i++) {
      const t = active[i], mc = t.Mc;
      const m0 = mc[0], m1 = mc[1], m2 = mc[2], m3 = mc[3], m4 = mc[4], m5 = mc[5];
      mc[0] = rc * m0 - rs * m3; mc[1] = rc * m1 - rs * m4; mc[2] = rc * m2 - rs * m5;
      mc[3] = rs * m0 + rc * m3; mc[4] = rs * m1 + rc * m4; mc[5] = rs * m2 + rc * m5;
      t.cx = mc[2]; t.cy = mc[5];
      if (needM) {
        if (!t.M) {
          t.M = [0, 0, 0, 0, 0, 0, 0, 0, 0];
          mulInto(t.M, mc, Ci[t.y]);
        } else {
          const tm = t.M;
          const u0 = tm[0], u1 = tm[1], u2 = tm[2], u3 = tm[3], u4 = tm[4], u5 = tm[5];
          tm[0] = rc * u0 - rs * u3; tm[1] = rc * u1 - rs * u4; tm[2] = rc * u2 - rs * u5;
          tm[3] = rs * u0 + rc * u3; tm[4] = rs * u1 + rc * u4; tm[5] = rs * u2 + rc * u5;
        }
      }
      if (rViewChanged) t.inView = coshGapLe(hc[t.y], mc[6], mc[7], mc[8], zView, shView);
      if (t.inView) out.push(t);
    }
    return out;
  }

  // Hysteresis for zoom-in/out: keep covered radius RRef pinned across modest zoom-in (up to 0.85) so
  // zooming in and back out reuses active tiles with 0 rebuilds; when R grows past RRef by <= 1.5,
  // expand incrementally from existing boundary tiles (with +0.25 headroom) instead of fullRebuild.
  const R_SHRINK_HYST = 0.85;
  const R_GROW_MAX = 1.5;
  const R_GROW_PAD = 0.25;

  function update(geo, R, relViewIn = null, dirVecIn = null, { max = 60000, needM = true, defer = null, warm = null, uhpFrustum = null } = {}) {
    if (geo.st.elementary) {
      const tiles = elementaryTiles(geo, R, max);
      return { tiles, rebuilt: true, reused: 0, added: tiles.length, evicted: 0, relView: I3 };
    }
    const uf = normalizeUhpFrustum(uhpFrustum, geo);
    const sameGeo = geoRef === geo && maxRef === max && active.length > 0;
    const fNeedRebuild = prevFrustum && !uf
      ? true
      : (prevFrustum && uf && !uhpFrustumCovers(prevFrustum, uf));
    const fShrank = !fNeedRebuild && (
      (!prevFrustum && !!uf)
      || (prevFrustum && uf && !uhpFrustumEqual(prevFrustum, uf))
    );
    const rShrinkDrop = sameGeo && R < RRef - R_SHRINK_HYST;
    let rGrew = sameGeo && !fNeedRebuild && R > RRef + 1e-12 && (R - RRef) <= R_GROW_MAX && active.length < max;
    const rViewChanged = !(Math.abs(R - lastViewR) <= 1e-12);
    if (!sameGeo || fNeedRebuild || (R > RRef + 1e-12 && !rGrew)) {
      const why = geoRef !== geo ? (geoRef ? 'the shape changed' : 'the first walk')
        : R > RRef + 1e-12 ? 'the reach changed'
        : fNeedRebuild ? 'the frustum changed'
        : 'the tiles were let go';
      return fullRebuild(geo, R, max, relViewIn, needM, why, uf);
    }
    if (rShrinkDrop) {
      RRef = R;
      if (ahead && ahead.R < R - 1e-6) dropAhead();
    } else if (rGrew) {
      RRef = R <= 7.4 ? Math.min(7.4, R + R_GROW_PAD) : R;
      if (ahead && ahead.R < R - 1e-6) dropAhead();
    }
    if (fShrank) {
      prevFrustum = uf ? { ...uf } : null;
      if (ahead && !uhpFrustumCovers(ahead.aheadUf, uf)) dropAhead();
    }

    let curCam = null;
    if (relViewIn) {
      if (!prevRelIn) return fullRebuild(geo, R, max, relViewIn, needM, 'no view to go by', uf);
      mulInto(relView, relViewIn, invInto(_inv, anchorRel));
      mulInto(stepMat, relViewIn, invInto(_inv, prevRelIn));
    } else {
      curCam = cameraNow(geo);
      if (typeof curCam === 'string') return fullRebuild(geo, R, max, null, needM, curCam, uf);
      mulInto(relView, curCam, invInto(_inv, anchorCam));
      mulInto(stepMat, curCam, invInto(_inv, prevCam));
    }

    invInto(stepInv, stepMat);
    const stepDist = Math.acosh(Math.max(1, stepInv[8]));
    if (!(stepDist <= 1.2) || det(stepMat) <= 0) {
      return fullRebuild(geo, R, max, relViewIn, needM, 'the view jumped', uf);
    }

    const stepTrans = Math.hypot(stepMat[2], stepMat[5]);
    const stepRot = Math.abs(stepMat[0] - 1) + Math.abs(stepMat[1]);
    const sameReach = !rShrinkDrop && !rGrew && !fShrank;
    const still = sameReach && stepTrans < 1e-11 && stepRot < 1e-11 && (!rViewChanged || !uf);
    if (still || (sameReach && stepTrans < 1e-9 && !uf && relView[8] <= Math.cosh(3.0))) {
      const out = still ? tilesStill(geo, R, rViewChanged) : tilesTurned(geo, R, rViewChanged, needM);
      noteView(geo, R, relViewIn, curCam);
      return { tiles: out, rebuilt: false, reused: out.length, added: 0, evicted: 0, relView };
    }

    travelDist += stepDist;
    // A set made ahead (makeAhead) is taken as soon as it is there: the further the view goes on, the more of its margin is used up.
    let swapped = false;
    if (ahead && ahead.done) {
      if (curCam && ahead.geo === geo && ahead.R >= R - 1e-6 && ahead.max === max && ahead.needM === needM && ((!ahead.aheadUf && !uf) || (ahead.aheadUf && uf && uhpFrustumCovers(ahead.aheadUf, uf)))) {
        mulInto(_rel2, curCam, invInto(_inv, ahead.cam));
        if (_rel2[8] <= Z_AHEAD_FITS) { takeAhead(_rel2); swapped = true; rGrew = false; }
      }
      if (!swapped) dropAhead();
    }
    // Re-anchor cleanly via fullRebuild when relView drifts beyond cosh(3.0) or cumulative path exceeds 5.0 units
    if (relView[8] > Math.cosh(3.0) || travelDist > 5.0) {
      return fullRebuild(geo, R, max, relViewIn, needM, 'the view had gone 3 from where the tiles were walked, with no set made ahead', uf);
    }

    const rCov = RRef;
    const zCov = Math.cosh(rCov), shCov = Math.sinh(rCov);
    const zView = Math.cosh(R), shView = Math.sinh(R);
    const rEvict = rCov + 0.15, zEvict = Math.cosh(rEvict), shEvict = Math.sinh(rEvict);
    const maxCenterGap = geo.open || cusped(geo.st) ? Math.cosh(2.2) : 1 + 1e-5;
    const shCenter = Math.sqrt(Math.max(0, maxCenterGap * maxCenterGap - 1));
    const rv0 = relView[0], rv1 = relView[1], rv2 = relView[2];
    const rv3 = relView[3], rv4 = relView[4], rv5 = relView[5];
    const rv6 = relView[6], rv7 = relView[7], rv8 = relView[8];
    const hc = geo.hc, nb = geo.nb, Ci = geo.Ci;
    const zEvictLim = fillZLim(hc, zEvict, shEvict, 1), zCovLim = fillZLim(hc, zCov, shCov, 1);
    const zCenterLim = fillZLim(hc, maxCenterGap, shCenter, 1);
    const { cosA: uCos, sinA: uSin, xMin: uXMin, xMax: uXMax, maxDen: uMaxDen, sh: uSh, coreZ: uCoreZ, band: uBand = false } = uf || NO_FRUSTUM;
    const evBand = uBand ? bandWindow(uf.xHalf + 0.15, uf.slack + 0.1, uf.maxDen, 0) : null;
    const evCoreZ = uCoreZ > 0 ? Math.cosh(Math.acosh(Math.max(1, uCoreZ)) + 0.15) : 0;
    const uCoreNearZ = uCoreZ > 0 ? Math.cosh(Math.acosh(Math.max(1, uCoreZ)) + 2 * maxHexR + 0.15) : 0;
    const evXMin = evBand ? evBand.xMin : uf ? (Number.isFinite(uXMin) ? uXMin - 0.12 : -Infinity) : -Infinity;
    const evXMax = evBand ? evBand.xMax : uf ? (Number.isFinite(uXMax) ? uXMax + 0.12 : Infinity) : Infinity;
    const evMaxDen = uf ? uMaxDen * 1.161834242728283 : Infinity;
    const evSh = evBand ? evBand.sh : uf ? uSh * 1.161834242728283 + 0.15 : 0;

    const uAt = uf ? uf.at : null;

    evicted.length = 0;
    let write = 0, reusedCount = 0, minGap = Infinity, uNear = null, uNearZ = Infinity;
    for (let i = 0; i < active.length; i++) {
      const t = active[i], a = t.Mca, ty = t.y, H = hc[ty];
      const a0 = a[0], a1 = a[1], a2 = a[2], a3 = a[3], a4 = a[4], a5 = a[5], a6 = a[6], a7 = a[7], a8 = a[8];
      const m8 = rv6 * a2 + rv7 * a5 + rv8 * a8;
      if (m8 > zEvictLim[ty]) { evicted.push(t); continue; }
      const mc2 = rv0 * a2 + rv1 * a5 + rv2 * a8;
      const mc5 = rv3 * a2 + rv4 * a5 + rv5 * a8;
      let inFrustum = true;
      if (uf) {
        if (m8 <= uCoreZ) {
          inFrustum = true;
        } else {
          const rx = uCos * mc2 - uSin * mc5;
          const ryU = uSin * mc2 + uCos * mc5;
          const den = uBand ? m8 : m8 - ryU, far = uBand ? Math.abs(ryU) : den;
          if (m8 > evCoreZ && (far > evMaxDen || rx < evXMin * den - evSh || rx > evXMax * den + evSh)) { evicted.push(t); continue; }
          inFrustum = far <= uMaxDen && rx >= uXMin * den - uSh && rx <= uXMax * den + uSh;
        }
      }
      const m6 = rv6 * a0 + rv7 * a3 + rv8 * a6;
      const m7 = rv6 * a1 + rv7 * a4 + rv8 * a7;
      // (how near it comes is asked in full by the middle alone, where the least of it counts; elsewhere whether it is within reach is enough)
      let inRad;
      if (m8 > zCenterLim[ty]) {
        inRad = (!H.flat && m8 <= zView) || coshGapLe(H, m6, m7, m8, zView, shView);
        if (!inRad && !coshGapLe(H, m6, m7, m8, zEvict, shEvict)) { evicted.push(t); continue; }
      } else {
        const g = coshGapRow(H, m6, m7, m8, zEvict, shEvict);
        if (g > zEvict) { evicted.push(t); continue; }
        if (g < minGap) minGap = g;
        inRad = g <= zView;
      }
      const mc = t.Mc;
      mc[0] = rv0 * a0 + rv1 * a3 + rv2 * a6;
      mc[1] = rv0 * a1 + rv1 * a4 + rv2 * a7;
      mc[2] = mc2;
      mc[3] = rv3 * a0 + rv4 * a3 + rv5 * a6;
      mc[4] = rv3 * a1 + rv4 * a4 + rv5 * a7;
      mc[5] = mc5;
      mc[6] = m6; mc[7] = m7; mc[8] = m8;
      t.inView = inRad && inFrustum;
      if (t.inView) reusedCount++;
      if (uAt) { const z = uAt[2] * m8 - uAt[0] * mc2 - uAt[1] * mc5; if (z < uNearZ) { uNearZ = z; uNear = t; } }
      if (needM) {
        if (!t.M) t.M = [0, 0, 0, 0, 0, 0, 0, 0, 0];
        mulInto(t.M, mc, Ci[ty]);
      }
      active[write++] = t;
    }
    active.length = write;

    if (active.length === 0 || !(minGap <= maxCenterGap)) {
      return fullRebuild(geo, R, max, relViewIn, needM, 'the middle of the view had no tile', uf);
    }

    // Mark surviving neighbors of evicted tiles as boundary seeds
    for (let eIdx = 0; eIdx < evicted.length; eIdx++) { const e = evicted[eIdx]; activeSet.deleteAt(e.y, e.par, e.Mca[2], e.Mca[5], e.Mca[8], e.no); }
    for (let eIdx = 0; eIdx < evicted.length; eIdx++) {
      const e = evicted[eIdx], list = nb[e.y][e.par], a = e.Mca;
      const a0 = a[0], a1 = a[1], a2 = a[2], a3 = a[3], a4 = a[4], a5 = a[5], a6 = a[6], a7 = a[7], a8 = a[8];
      for (let k = 0; k < list.length; k++) {
        const r = list[k], b = r.Mc;
        const b2 = b[2], b5 = b[5], b8 = b[8];
        const cz = a6 * b2 + a7 * b5 + a8 * b8;
        const cx = a0 * b2 + a1 * b5 + a2 * b8;
        const cy = a3 * b2 + a4 * b5 + a5 * b8;
        const no = activeSet.findIdxXYZ(r.y, r.par, cx, cy, cz, TileSet.slack(cz));
        if (no >= 0) {
          const n = byNo[no];
          n.isBoundary = true;
          n.bMask |= 15;
          n.near = 0;                                                    // (which of them it was is not looked up: they are all asked again, once)
        }
      }
      releaseTile(e);
    }
    const evictedCount = evicted.length;
    evicted.length = 0;

    // Seed directional frontier BFS from leading-hemisphere / entering-frustum boundary tiles (+ safety band)
    const qx = dirVecIn ? dirVecIn[0] : stepInv[2];
    const qy = dirVecIn ? dirVecIn[1] : stepInv[5];
    const qLen = Math.hypot(qx, qy);
    const ux = qLen > 1e-12 ? qx / qLen : 0;
    const uy = qLen > 1e-12 ? qy / qLen : 0;
    const cosSafety = -Math.min(1.0, 0.25 + (2 * maxHexR) / Math.max(1, shCov));
    const zInner = Math.cosh(Math.max(1.5, rCov - 2 * maxHexR));

    queue.length = 0;
    const existingCount = active.length;
    if (rGrew) {
      // Radial reach grew: seed every boundary tile (all 360 degrees) so BFS expands only the new outer annulus.
      for (let i = 0; i < existingCount; i++) {
        if (active[i].isBoundary) queue.push(active[i]);
      }
    } else if (uf && !uBand && !swapped && !rShrinkDrop && !fShrank && (stepDist > 1e-11 || stepRot > 1e-11)) {
      const si0 = stepInv[0], si1 = stepInv[1], si2 = stepInv[2];
      const si3 = stepInv[3], si4 = stepInv[4], si5 = stepInv[5];
      const si6 = stepInv[6], si7 = stepInv[7], si8 = stepInv[8];
      const qn0 = stepMat[0] * uSin + stepMat[1] * uCos + stepMat[2];
      const qn1 = stepMat[3] * uSin + stepMat[4] * uCos + stepMat[5];
      const qn2 = stepMat[6] * uSin + stepMat[7] * uCos + stepMat[8];
      const isBorel = Math.abs(qn2 - (uSin * qn0 + uCos * qn1)) < 1e-7 * Math.max(1, Math.abs(qn2));
      const denSlack = isBorel ? 0 : Math.max(1e-6, stepDist * 2.5 * maxHexR);
      const uSlack = isBorel ? 1e-9 : Math.max(1e-6, stepDist * 2.5 * maxHexR);
      for (let i = 0; i < existingCount; i++) {
        const t = active[i];
        if (!t.isBoundary) continue;
        const bm = t.bMask || 15;
        const tcx = t.Mc[2], tcy = t.Mc[5], tcz = t.Mc[8];
        const pz = si6 * tcx + si7 * tcy + si8 * tcz;
        if ((bm & 1) && (tcz < zInner || tcz <= pz + 1e-9 || (qLen > 1e-12 && (ux * tcx + uy * tcy) >= cosSafety * Math.hypot(tcx, tcy)))) {
          queue.push(t);
          continue;
        }
        if (bm & 14) {
          const px = si0 * tcx + si1 * tcy + si2 * tcz;
          const py = si3 * tcx + si4 * tcy + si5 * tcz;
          const rx = uCos * tcx - uSin * tcy;
          const ryU = uSin * tcx + uCos * tcy;
          const den = tcz - ryU;
          const prx = uCos * px - uSin * py;
          const pryU = uSin * px + uCos * py;
          const pden = pz - pryU;
          if ((bm & 2) && (isBorel ? den < pden - 1e-9 : den <= pden * (1 + denSlack))) {
            queue.push(t);
            continue;
          }
          if ((bm & 4) && (rx - uXMin * den >= prx - uXMin * pden - uSlack * den || rx * pden >= prx * den - uSlack * den * pden)) {
            queue.push(t);
            continue;
          }
          if ((bm & 8) && (uXMax * den - rx >= uXMax * pden - prx - uSlack * den || rx * pden <= prx * den + uSlack * den * pden)) {
            queue.push(t);
            continue;
          }
        }
      }
    } else {
      for (let i = 0; i < existingCount; i++) {
        const t = active[i];
        if (!t.isBoundary) continue;
        if (!uf && qLen > 1e-12 && t.cz >= zInner) {
          const cLen = Math.hypot(t.cx, t.cy);
          if (cLen > 1e-12 && (ux * t.cx + uy * t.cy) / cLen < cosSafety) continue;
        }
        queue.push(t);
      }
    }

    let addedCount = 0;
    // (and from the tile under the window's own middle, looked for from the nearest: as the window comes out of a cusp, in whose depth no tile is kept, none of those on the other side leads to it)
    const uTile = uNear ? addInWindow(geo, uf, { y: uNear.y, par: uNear.par, M: mul(uNear.Mc, Ci[uNear.y]) }, activeSet, active, needM, zView, shView, invInto(_inv, relView)) : null;
    if (uTile) { uTile.isBoundary = true; uTile.bMask = 15; queue.push(uTile); addedCount++; }
    let qHead = 0;
    for (; qHead < queue.length && active.length < max; qHead++) {
      const t = queue[qHead], list = nb[t.y][t.par], a = t.Mca;
      const a0 = a[0], a1 = a[1], a2 = a[2], a3 = a[3], a4 = a[4], a5 = a[5], a6 = a[6], a7 = a[7], a8 = a[8];
      let bMask = 0, near = t.near;
      for (let k = 0; k < list.length; k++) {
        // (a neighbour known to be there needs no asking; one that is not is looked for in the set only when it is in sight. Until 24 Dec 2026
        // every neighbour of every tile of the rim was looked for in every picture: 27 thousand look-ups for the 4 thousand tiles of oo in the band)
        if (near & (1 << k)) continue;
        const r = list[k], b = r.Mc, ry = r.y;
        const b2 = b[2], b5 = b[5], b8 = b[8];
        const acz = a6 * b2 + a7 * b5 + a8 * b8;
        const acx = a0 * b2 + a1 * b5 + a2 * b8;
        const acy = a3 * b2 + a4 * b5 + a5 * b8;
        const cm8 = rv6 * acx + rv7 * acy + rv8 * acz;
        let cm2 = 0, cm5 = 0, haveCmXY = false;
        if (uf && cm8 > uCoreZ) {
          cm2 = rv0 * acx + rv1 * acy + rv2 * acz;
          cm5 = rv3 * acx + rv4 * acy + rv5 * acz;
          haveCmXY = true;
          const rx = uCos * cm2 - uSin * cm5;
          const ryU = uSin * cm2 + uCos * cm5;
          const den = uBand ? cm8 : cm8 - ryU;
          const coreBit = cm8 <= uCoreNearZ ? 1 : 0;
          if ((uBand ? Math.abs(ryU) : den) > uMaxDen) { bMask |= 2 | coreBit; continue; }
          if (rx < uXMin * den - uSh) { bMask |= 4 | coreBit; continue; }
          if (rx > uXMax * den + uSh) { bMask |= 8 | coreBit; continue; }
        }
        if (cm8 > zCovLim[ry]) { bMask |= 1; continue; }
        const b0 = b[0], b1 = b[1], b3 = b[3], b4 = b[4], b6 = b[6], b7 = b[7];
        const am0 = a0 * b0 + a1 * b3 + a2 * b6;
        const am1 = a0 * b1 + a1 * b4 + a2 * b7;
        const am3 = a3 * b0 + a4 * b3 + a5 * b6;
        const am4 = a3 * b1 + a4 * b4 + a5 * b7;
        const am6 = a6 * b0 + a7 * b3 + a8 * b6;
        const am7 = a6 * b1 + a7 * b4 + a8 * b7;
        const cm6 = rv6 * am0 + rv7 * am3 + rv8 * am6;
        const cm7 = rv6 * am1 + rv7 * am4 + rv8 * am7;
        if (!coshGapLe(hc[ry], cm6, cm7, cm8, zCov, shCov)) { bMask |= 1; continue; }
        near |= 1 << k;                                                  // (taken now, or there already)
        if (!activeSet.addIdxXYZ(ry, r.par, acx, acy, acz, TileSet.slack(acz), nextNo())) continue;
        const tile = acquireTile(ry, r.par, needM);
        const dMca = tile.Mca, dMc = tile.Mc;
        dMca[0] = am0; dMca[1] = am1; dMca[2] = acx;
        dMca[3] = am3; dMca[4] = am4; dMca[5] = acy;
        dMca[6] = am6; dMca[7] = am7; dMca[8] = acz;
        dMc[0] = rv0 * am0 + rv1 * am3 + rv2 * am6;
        dMc[1] = rv0 * am1 + rv1 * am4 + rv2 * am7;
        dMc[2] = haveCmXY ? cm2 : (rv0 * acx + rv1 * acy + rv2 * acz);
        dMc[3] = rv3 * am0 + rv4 * am3 + rv5 * am6;
        dMc[4] = rv3 * am1 + rv4 * am4 + rv5 * am7;
        dMc[5] = haveCmXY ? cm5 : (rv3 * acx + rv4 * acy + rv5 * acz);
        dMc[6] = cm6; dMc[7] = cm7; dMc[8] = cm8;
        mulInto(tile.Ma, dMca, Ci[ry]);
        if (needM) mulInto(tile.M, dMc, Ci[ry]);
        tile.cx = dMc[2]; tile.cy = dMc[5]; tile.cz = cm8;
        tile.inView = rCov <= R + 1e-12 ? true : coshGapLe(hc[ry], cm6, cm7, cm8, zView, shView);
        tile.isBoundary = true; tile.bMask = 15;
        active.push(tile);
        queue.push(tile);
        addedCount++;
        if (active.length >= max) break;
      }
      t.near = near;
      if (active.length < max) {
        if (bMask) { t.isBoundary = true; t.bMask = bMask; }
        else { t.isBoundary = false; t.bMask = 0; }
      }
    }

    const out = [];
    for (let i = 0; i < active.length; i++) {
      const t = active[i];
      t.cx = t.Mc[2]; t.cy = t.Mc[5]; t.cz = t.Mc[8];
      if (t.inView) out.push(t);
    }
    noteView(geo, R, relViewIn, curCam);
    if (defer && curCam && !ahead && (relView[8] > Z_AHEAD_AT || travelDist > TRAVEL_AHEAD_AT)) makeAhead(geo, rCov, max, needM, curCam, defer, warm, uf);
    return { tiles: out, rebuilt: false, swapped, reused: reusedCount, added: addedCount, evicted: evictedCount, relView };
  }

  return { update, reset, fullRebuild, makeAhead, get anchorNo() { return anchorNo; } };
}

/**
 * Standalone plain-function entrypoint for `fullRebuild`: walks all tiles reaching within `R` of the picture origin
 * without going through `update()`'s incremental frontier diffing. Pass `{ tiler }` to reuse an existing tiler's
 * tile pool and TileSet across calls, or omit to allocate a fresh one.
 */
export function fullRebuild(geo, R, { max = 60000, relViewIn = null, needM = false, why = '', tiler = null } = {}) {
  const t = tiler || createIncrementalTiler();
  return t.fullRebuild(geo, R, max, relViewIn, needM, why);
}

/**
 * Standalone plain-function entrypoint for `makeAhead`: builds the ahead tile set (radius `R + AHEAD_MARGIN`) and
 * optionally warms each tile via `warm(geo, tile)`. Defaults to synchronous execution (`defer = fn => fn()`) so
 * callers and benchmarks can time and inspect the completed job directly.
 */
export function makeAhead(geo, R, { max = 60000, needM = false, cam = null, defer = null, warm = null, tiler = null } = {}) {
  const t = tiler || createIncrementalTiler();
  return t.makeAhead(geo, R, max, needM, cam || geo.cam || I3, defer || ((fn) => fn()), warm);
}

export function tilesIncremental(geo, R, relView = null, dirVec = null, opts = {}) {
  if (!geo._tiler) geo._tiler = createIncrementalTiler();
  return geo._tiler.update(geo, R, relView, dirVec, opts).tiles;
}
