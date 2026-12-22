// jet-anchors-hyp.js — the frames of the features that carry jets on a hyperbolic surface, found by a walk over the tiles of its
// own: the same frames as the scene's (jet-anchors.js), without the scene's lines and funnels.

import { mul, apply, mdot, horo, rot, det, dist, frameToward, tx, FLIP_X, I3, ORIGIN } from './hyp.js';
import { cornerFrame } from './collars-h.js';
import { TileSet, coshGap, tileHere } from './tree.js';
import { featuresOf } from './model.js';

/** How far out the scene is listed, in turn, until it holds every feature (hyperbolic surfaces). */
export const SCENE_REACH = [3.0, 4.4, 5.8, 7.2];

// Metric floor for identifying coincident hyperboloid scene copies (accounts for slider drift scaling with h).
export const SELF = (h) => Math.max(0.02, 3e-5 * h);

const BESIDE = [0, Math.sinh(0.5), Math.cosh(0.5)];

// Reusable scratch buffers for fast hyperbolic anchor extraction (avoids full scene() + segs/lines/funnels work)
const _jtPool = [];
function acquireJetTileSet(cap = 512) {
  const ts = _jtPool.pop();
  if (ts) { ts.clear(); return ts; }
  return new TileSet(cap);
}
function releaseJetTileSet(ts) {
  if (_jtPool.length < 10) _jtPool.push(ts);
}
let _jwCap = 2048;
let _jwY = new Int32Array(_jwCap);
let _jwPar = new Uint8Array(_jwCap);
let _jwIn3 = new Uint8Array(_jwCap);
let _jwMc = new Float64Array(_jwCap * 9);
function ensureJwCap(need) {
  if (need <= _jwCap) return;
  let cap = _jwCap;
  while (cap < need) cap <<= 1;
  const nY = new Int32Array(cap), nP = new Uint8Array(cap), nI = new Uint8Array(cap), nM = new Float64Array(cap * 9);
  nY.set(_jwY); nP.set(_jwPar); nI.set(_jwIn3); nM.set(_jwMc);
  _jwCap = cap; _jwY = nY; _jwPar = nP; _jwIn3 = nI; _jwMc = nM;
}
let _jwPtBuf = new Float64Array(3072);
function ensureJwPtCap(needFloats) {
  if (needFloats <= _jwPtBuf.length) return;
  let cap = _jwPtBuf.length;
  while (cap < needFloats) cap <<= 1;
  const nb = new Float64Array(cap);
  nb.set(_jwPtBuf);
  _jwPtBuf = nb;
}
const _jwTmpMc = new Float64Array(9);
const _jwV3 = new Float64Array(3);

/** Interior clearance from cuff `end` at `along` into its pants hexagon `H`, along the inward normal (+y). */
export function handleRoom(H, end, along) {
  let room = Infinity;
  const F0 = mul(end.K, mul(tx(along), rot(Math.PI / 2)));
  const p = [F0[2], F0[5], F0[8]], v = [F0[0], F0[3], F0[6]];
  for (const sd of H.sides) {
    const a = mdot(p, sd.n), b = mdot(v, sd.n);
    if (b > -a + 1e-12 && a <= 1e-9) {
      const t = Math.atanh(Math.max(0, Math.min(1 - 1e-12, -a / b)));
      if (t > 1e-4 && t < room) room = t;
    }
  }
  return room;
}

/** Precompute centre-frame local point & frame descriptors per (pants y, par, end i) on geo._jetMeta. */
function getJetMeta(geo, st) {
  if (geo._jetMeta) return geo._jetMeta;
  const nP = st.pants.length;
  const meta = new Array(nP);
  const allMirSeams = st.mirrorDouble === 'poly' || st.mirrorDouble === 'half-funnel';
  for (let y = 0; y < nP; y++) {
    const H = geo.hex[y], pp = st.pants[y], Ci = geo.Ci[y];
    const top = !!pp[1].twin, collar = top || allMirSeams || pp.some((e) => e.k !== undefined);
    const byPar = [[], []];
    for (let i = 0; i < 3; i++) {
      const e = pp[i];
      const twinCone = !!(e.twin && e.f !== undefined);
      const twinBorder = !!(e.twin && st.mirrorDouble === 'two-border' && e.c !== undefined && (st.cuts[e.c].mir !== undefined || st.cuts[e.c].cross !== undefined));
      if (e.twin && !twinCone && !twinBorder) continue;
      const end = H.end[i];
      const refl = H.refl[(i + 1) % 3];
      const cut = e.c !== undefined ? st.cuts[e.c] : null;
      const isMir = !!(cut && cut.mir !== undefined);
      const isCr = !!(cut && cut.cross !== undefined);
      const edgeOk = !collar || st.mirrorDouble === 'half-funnel' || (st.mirrorDouble === 'two-border' && (isMir || isCr));
      const isRow = e.s !== undefined;
      const isEdge = e.c !== undefined && edgeOk && (isMir || cut.crown !== undefined || isCr);
      const halfLenLim = cut ? cut.len / 2 + 0.6 : 0;

      let cornerT = null, cuspCornerF = null;
      if (e.k !== undefined) {
        if (end.kind === 'cusp') {
          cuspCornerF = top ? mul(end.K, horo(0.25)) : end.K;
        } else {
          const P = end.P;
          if (top) {
            cornerT = frameToward(P, ORIGIN);
          } else {
            const idx = H.verts.indexOf(P);
            let q = P;
            for (let s = 1; s <= H.verts.length && dist(q, P) < 1e-9; s++) q = H.verts[(idx + s) % H.verts.length];
            cornerT = dist(q, P) > 1e-9 ? frameToward(P, q) : I3.slice();
          }
        }
      }

      for (let par = 0; par < 2; par++) {
        const evenM = par === 0 ? Ci : mul(Ci, refl);
        const addF = (kind, F, extra) => byPar[par].push({ kind, F, p0: F[2], p1: F[5], p2: F[8], ...extra });
        if (e.k !== undefined && end.kind === 'cusp') { addF(4, mul(top ? evenM : Ci, cuspCornerF), { k: e.k }); continue; }
        if (e.k !== undefined) { addF(3, mul(top ? evenM : Ci, cornerT), { k: e.k }); continue; }
        if (isRow) {
          const room = e.s === 0 && cut ? handleRoom(H, end, 0.16 * (cut.len || 2)) : Infinity;
          addF(5, mul(evenM, end.K), { c: e.c, cNum: Number(e.c), cStr: String(e.c), s: e.s, halfLenLim, room });
        }
        else if (isEdge) {
          // As in pattern.js, the twin must carry the first cuff's marked origin.
          const K = twinBorder ? mul(FLIP_X, H.end[0].K) : end.K;
          const F = mul(evenM, K), bs = apply(F, BESIDE);
          addF(6, F, { c: e.c, cNum: Number(e.c), cStr: String(e.c), halfLenLim, flip: det(F) < 0 ? 1 : 0, b0: bs[0], b1: bs[1], b2: bs[2] });
        }
        if (twinCone) {
          const Te = mul(evenM, FLIP_X), E0 = H.end[0];
          if (E0.kind === 'cusp') addF(2, mul(Te, E0.K), { f: e.f });
          else { const p = apply(Te, E0.P); byPar[par].push({ kind: 1, f: e.f, F: Te, p0: p[0], p1: p[1], p2: p[2] }); }
        } else if (e.f !== undefined && end.kind === 'cusp') {
          addF(2, mul(evenM, end.K), { f: e.f });
        } else if (e.f !== undefined) {
          const p = apply(evenM, end.P);
          byPar[par].push({ kind: 1, f: e.f, F: evenM, p0: p[0], p1: p[1], p2: p[2] });
        }
      }
    }
    meta[y] = byPar;
  }
  geo._jetMeta = meta;
  return meta;
}

/** Fast exact hyperbolic anchor extraction without building unused scene segments/funnels. */
export function hyperbolicAnchors(model) {
  const { st, geo } = model;
  const feats = featuresOf(model);
  const meta = getJetMeta(geo, st);
  const start = tileHere(geo) || { y: st.root, par: 0, M: geo.M[st.root] };

  // Build descriptor slots matching jetAnchors(model, sc) feature order
  const slots = [];
  const coneSlot = new Map(), cuspSlot = new Map(), rowSlot = new Map(), edgeSlot = new Map(), cornerSlot = new Map();
  let hasPointFeat = false;
  for (let fi = 0; fi < feats.length; fi++) {
    const x = feats[fi], e = x.end || {};
    if (x.kind === 'cone') {
      hasPointFeat = true;
      const idx = slots.length;
      slots.push({ x, kind: 'cone', f: e.f, order: x.order, fi: x.i, cf: cornerFrame(geo, e.f) });
      coneSlot.set(e.f, idx);
    } else if (x.kind === 'cusp') {
      const idx = slots.length;
      slots.push({ x, kind: 'cusp', f: e.f, fi: x.i });
      cuspSlot.set(e.f, idx);
    } else if (x.kind === 'port') {
      const cut = st.cuts && st.cuts[e.c];
      const cStr = String(e.c);
      const idx = slots.length;
      slots.push({ x, kind: e.s === 0 ? 'port' : 'round', cStr, fi: x.i, len: cut ? cut.len : 0 });
      const prev = rowSlot.get(cStr);
      if (prev) prev.push(idx); else rowSlot.set(cStr, [idx]);
    } else if (x.kind === 'mirror' || x.kind === 'cross' || x.kind === 'funnel' || x.kind === 'halfFunnel') {
      const cut = st.cuts && st.cuts[e.c];
      const cStr = String(e.c);
      const idx = slots.length;
      slots.push({ x, kind: x.kind, cStr, fi: x.i, len: cut ? cut.len : 0, side: e.s });
      const prev = edgeSlot.get(cStr);
      if (prev) prev.push(idx); else edgeSlot.set(cStr, [idx]);
    } else if (x.kind === 'crown') {
      const cs = x.corners || [];
      for (let j = 0; j < cs.length; j++) {
        const k = cs[j];
        const ord = (x.orders && x.orders[j]) || 2;
        if (st.corners[k] !== Infinity) hasPointFeat = true;
        const idx = slots.length;
        slots.push({ x, kind: 'corner', k, ord, fi: x.i, sub: j });
        cornerSlot.set(k, idx);
      }
    } else if (x.kind === 'corner' || x.kind === 'ideal-corner') {
      if (x.kind === 'corner' && st.corners[e.k] !== Infinity) hasPointFeat = true;
      const idx = slots.length;
      slots.push({ x, kind: 'corner', k: e.k, ord: x.order, fi: x.i, sub: undefined });
      cornerSlot.set(e.k, idx);
    }
  }

  const nSlots = slots.length;
  const bestZ = new Float64Array(nSlots);
  const bestPx = new Float64Array(nSlots);
  const bestPy = new Float64Array(nSlots);
  const bestIdeal = new Uint8Array(nSlots);
  const bestTileIdx = new Int32Array(nSlots);
  const bestItem = new Array(nSlots);
  const foundInCheckR = new Uint8Array(nSlots);

  const collectAt = (R, checkR = 0) => {
    const zmax = Math.cosh(R), shmax = Math.sqrt(Math.max(0, zmax * zmax - 1)), zCuspLim = Math.cosh(R + 1.1);
    const checkZ = checkR > 0 ? Math.cosh(checkR) : 0, checkCuspZ = checkR > 0 ? Math.cosh(checkR + 1.1) : 0;
    const coshLimCache = new Map(), checkLimCache = checkR > 0 ? new Map() : null;
    const cachedCosh = (cache, base, lim) => { let v = cache.get(lim); if (v === undefined) { v = Math.cosh(base + lim); cache.set(lim, v); } return v; };
    const getCoshLim = (lim) => cachedCosh(coshLimCache, R, lim);
    const getCheckLim = (lim) => cachedCosh(checkLimCache, checkR, lim);

    bestZ.fill(Infinity);
    bestTileIdx.fill(-1);
    bestIdeal.fill(0);
    foundInCheckR.fill(0);
    let ptCount = 0;

    const tileSeen = acquireJetTileSet(512);
    const seenP = acquireJetTileSet(256);
    const seenK = acquireJetTileSet(256);
    const seenC = acquireJetTileSet(64);
    const seenR = acquireJetTileSet(64);
    const seenE = acquireJetTileSet(64);

    try {
      // Seed walk identically to tilesNear(geo, R, { from: start })
      _jwMc.set(mul(start.M, geo.C[start.y]));
      _jwY[0] = start.y;
      _jwPar[0] = start.par;
      _jwIn3[0] = checkR > 0 ? 1 : 0;
      _jwV3[0] = _jwMc[2]; _jwV3[1] = _jwMc[5]; _jwV3[2] = _jwMc[8];
      tileSeen.add(start.y, start.par, _jwV3);

      const recordBest = (sl, qIdx, pz, px, py, it, in3Ok, idealFlag) => {
        if (sl === undefined) return;
        if (in3Ok) foundInCheckR[sl] = 1;
        if (pz < bestZ[sl]) {
          bestZ[sl] = pz; bestPx[sl] = px; bestPy[sl] = py; bestTileIdx[sl] = qIdx; bestItem[sl] = it;
          if (idealFlag !== undefined) bestIdeal[sl] = idealFlag;
        }
      };
      const recordSlotList = (sls, qIdx, pz, px, py, it, in3Ok) => {
        if (!sls) return;
        for (let si = 0; si < sls.length; si++) recordBest(sls[si], qIdx, pz, px, py, it, in3Ok);
      };

      let qLen = 1;
      for (let q = 0; q < qLen && qLen < 60000; q++) {
        const ty = _jwY[q], tpar = _jwPar[q], tin3 = _jwIn3[q];
        const off = q * 9;
        const a0 = _jwMc[off], a1 = _jwMc[off + 1], a2 = _jwMc[off + 2];
        const a3 = _jwMc[off + 3], a4 = _jwMc[off + 4], a5 = _jwMc[off + 5];
        const a6 = _jwMc[off + 6], a7 = _jwMc[off + 7], a8 = _jwMc[off + 8];

        // Extract features for tile q in exact scene() order
        const items = meta[ty][tpar];
        for (let ii = 0; ii < items.length; ii++) {
          const it = items[ii];
          const pz = a6 * it.p0 + a7 * it.p1 + a8 * it.p2;
          const knd = it.kind;
          const lim = knd === 1 || knd === 3 ? zmax : (knd === 2 || knd === 4 ? zCuspLim : getCoshLim(it.halfLenLim));
          if (pz > lim) continue;
          const px = a0 * it.p0 + a1 * it.p1 + a2 * it.p2;
          const py = a3 * it.p0 + a4 * it.p1 + a5 * it.p2;
          if (knd === 1 || knd === 3) {
            _jwV3[0] = px; _jwV3[1] = py; _jwV3[2] = pz;
            const ok = knd === 1 ? seenP.add(it.f, 0, _jwV3) : seenK.add(it.k, 0, _jwV3);
            if (!ok) continue;
            const pOff = ptCount * 3;
            if (pOff + 3 > _jwPtBuf.length) ensureJwPtCap(pOff + 3);
            _jwPtBuf[pOff] = px; _jwPtBuf[pOff + 1] = py; _jwPtBuf[pOff + 2] = pz;
            ptCount++;
            recordBest(knd === 1 ? coneSlot.get(it.f) : cornerSlot.get(it.k), q, pz, px, py, it, tin3 && pz <= checkZ, knd === 3 ? 0 : undefined);
          } else if (knd === 2 || knd === 4) {
            _jwV3[0] = px; _jwV3[1] = py; _jwV3[2] = pz;
            const ok = knd === 4 ? seenK.add(it.k, 0, _jwV3) : seenC.add(it.f, 0, _jwV3);
            if (!ok) continue;
            recordBest(knd === 4 ? cornerSlot.get(it.k) : cuspSlot.get(it.f), q, pz, px, py, it, tin3 && pz <= checkCuspZ, knd === 4 ? 1 : undefined);
          } else if (knd === 5) {
            _jwV3[0] = px; _jwV3[1] = py; _jwV3[2] = pz;
            if (!seenR.add(it.cNum, it.s, _jwV3)) continue;
            if (it.s === 0) recordSlotList(rowSlot.get(it.cStr), q, pz, px, py, it, tin3 && pz <= getCheckLim(it.halfLenLim));
          } else {
            _jwV3[0] = a0 * it.b0 + a1 * it.b1 + a2 * it.b2;
            _jwV3[1] = a3 * it.b0 + a4 * it.b1 + a5 * it.b2;
            _jwV3[2] = a6 * it.b0 + a7 * it.b1 + a8 * it.b2;
            if (!seenE.add(it.cNum, it.flip, _jwV3)) continue;
            recordSlotList(edgeSlot.get(it.cStr), q, pz, px, py, it, tin3 && pz <= getCheckLim(it.halfLenLim));
          }
        }

        // Expand neighbors identically to tilesNear(geo, R), computing cz & row-2 before full 3x3 mul
        const list = geo.nb[ty][tpar];
        for (let k = 0; k < list.length; k++) {
          const r = list[k], rM = r.Mc, H = geo.hc[r.y];
          const b2 = rM[2], b5 = rM[5], b8 = rM[8];
          const cz = a6 * b2 + a7 * b5 + a8 * b8;
          if (H.maxCoshR !== undefined && cz > (zmax * H.maxCoshR + shmax * H.maxSinhR) * (1 + 1e-9)) continue;
          const b0 = rM[0], b1 = rM[1], b3 = rM[3], b4 = rM[4], b6 = rM[6], b7 = rM[7];
          _jwTmpMc[6] = a6 * b0 + a7 * b3 + a8 * b6;
          _jwTmpMc[7] = a6 * b1 + a7 * b4 + a8 * b7;
          _jwTmpMc[8] = cz;
          const gap = coshGap(H, _jwTmpMc, zmax, shmax);
          if (!(gap <= zmax)) continue;
          const cx = a0 * b2 + a1 * b5 + a2 * b8;
          const cy = a3 * b2 + a4 * b5 + a5 * b8;
          _jwV3[0] = cx; _jwV3[1] = cy; _jwV3[2] = cz;
          if (!tileSeen.add(r.y, r.par, _jwV3, TileSet.slack(cz))) continue;
          if (qLen >= _jwCap) ensureJwCap(qLen + 1);
          const nOff = qLen * 9;
          _jwMc[nOff]     = a0 * b0 + a1 * b3 + a2 * b6;
          _jwMc[nOff + 1] = a0 * b1 + a1 * b4 + a2 * b7;
          _jwMc[nOff + 2] = cx;
          _jwMc[nOff + 3] = a3 * b0 + a4 * b3 + a5 * b6;
          _jwMc[nOff + 4] = a3 * b1 + a4 * b4 + a5 * b7;
          _jwMc[nOff + 5] = cy;
          _jwMc[nOff + 6] = _jwTmpMc[6];
          _jwMc[nOff + 7] = _jwTmpMc[7];
          _jwMc[nOff + 8] = cz;
          _jwY[qLen] = r.y;
          _jwPar[qLen] = r.par;
          _jwIn3[qLen] = tin3 && gap <= checkZ ? 1 : 0;
          qLen++;
          if (qLen >= 60000) break;
        }
      }

      let missing = 0, missingInCheck = 0;
      for (let sl = 0; sl < nSlots; sl++) {
        if (bestTileIdx[sl] < 0) missing++;
        if (!foundInCheckR[sl]) missingInCheck++;
      }

      const buildResult = () => {
        const out = [];
        out.missing = missing;
        const roomOf = (px, py, pz) => {
          const chOwn = Math.cosh(SELF(pz));
          let bestCh = Infinity;
          const n3 = ptCount * 3;
          for (let j = 0; j < n3; j += 3) {
            const ch = pz * _jwPtBuf[j + 2] - px * _jwPtBuf[j] - py * _jwPtBuf[j + 1];
            if (ch > chOwn && ch < bestCh) bestCh = ch;
          }
          return bestCh < Infinity ? Math.acosh(Math.max(1, bestCh)) : Infinity;
        };
        for (let sl = 0; sl < nSlots; sl++) {
          const tIdx = bestTileIdx[sl];
          if (tIdx < 0) continue;
          const s = slots[sl], it = bestItem[sl];
          const off = tIdx * 9;
          const Mc = [_jwMc[off], _jwMc[off + 1], _jwMc[off + 2], _jwMc[off + 3], _jwMc[off + 4], _jwMc[off + 5], _jwMc[off + 6], _jwMc[off + 7], _jwMc[off + 8]];
          const F = mul(Mc, it.F);
          if (s.kind === 'cone') {
            out.push({ kind: 'cone', order: s.order, B: mul(F, s.cf), fi: s.fi, room: roomOf(bestPx[sl], bestPy[sl], bestZ[sl]) });
          } else if (s.kind === 'cusp') {
            out.push({ kind: 'cusp', order: Infinity, B: F, fi: s.fi });
          } else if (s.kind === 'port' || s.kind === 'round') {
            out.push({ kind: s.kind, B: F, fi: s.fi, len: s.len, room: it.room });
          } else if (s.kind === 'corner') {
            const ideal = !!bestIdeal[sl];
            const rec = { kind: ideal ? 'ideal-corner' : 'corner', order: ideal ? Infinity : s.ord, B: F, fi: s.fi, room: ideal ? Infinity : roomOf(bestPx[sl], bestPy[sl], bestZ[sl]) };
            if (s.sub !== undefined) rec.sub = s.sub;
            out.push(rec);
          } else {
            out.push({ kind: s.kind, B: F, fi: s.fi, len: s.len, side: s.side });
          }
        }
        return out;
      };

      return { missing, missingInCheck, buildResult };
    } finally {
      for (const ts of [tileSeen, seenP, seenK, seenC, seenR, seenE]) releaseJetTileSet(ts);
    }
  };

  if (hasPointFeat) {
    // Almost every surface finds all features within R=3.0 and then steps to R=4.4 for roomOf;
    // check R=4.4 directly while proving R=3.0 coverage in the same single walk!
    const r1 = collectAt(SCENE_REACH[1], SCENE_REACH[0]);
    if (r1.missing === 0 && r1.missingInCheck === 0) return r1.buildResult();
    if (r1.missing === 0) {
      // Rare: all found at 4.4, check if 3.0 actually missed any (if so, step to 5.8)
      let anyBeyond3 = false;
      const z3 = Math.cosh(SCENE_REACH[0]);
      for (let sl = 0; sl < nSlots; sl++) {
        if (!foundInCheckR[sl] && slots[sl].kind === 'cone' && bestZ[sl] > z3) { anyBeyond3 = true; break; }
      }
      if (!anyBeyond3) {
        const r0 = collectAt(SCENE_REACH[0]);
        if (r0.missing === 0) return collectAt(SCENE_REACH[1]).buildResult();
      }
      return collectAt(SCENE_REACH[2]).buildResult();
    }
    // Missing at 4.4 too -> continue from k = 2 (5.8, 7.2)
    for (let k = 2; k < SCENE_REACH.length; k++) {
      const rk = collectAt(SCENE_REACH[k]);
      if (rk.missing === 0) {
        if (k + 1 < SCENE_REACH.length) return collectAt(SCENE_REACH[k + 1]).buildResult();
        return rk.buildResult();
      }
      if (k === SCENE_REACH.length - 1) return rk.buildResult();
    }
  }

  let last = null;
  for (let k = 0; k < SCENE_REACH.length; k++) {
    last = collectAt(SCENE_REACH[k]);
    if (last.missing === 0) return last.buildResult();
  }
  return last ? last.buildResult() : Object.assign([], { missing: nSlots });
}
