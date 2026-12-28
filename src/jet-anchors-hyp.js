// jet-anchors-hyp.js — the frames of the features that carry jets on a hyperbolic surface, found by a walk over the tiles of its
// own: the same frames as the scene's (jet-anchors.js), without the scene's lines and funnels.

import { mul, apply, mdot, horo, rot, det, dist, frameToward, tx, FLIP_X, I3, ORIGIN } from './hyp.js';
import { cornerFrame } from './collars-h.js';
import { acrossCut } from './tree.js';
import { TileSet, knownWithin } from './tile-set.js';
import { coshGap } from './tile-walk.js';
import { tileHere } from './tile-locate.js';
import { acquireTileSet, releaseTileSet } from './fluid-domain-seen.js';
import { featuresOf } from './model.js';
import { TUNE } from './jet-look.js';

/** How far out the scene is listed, in turn, until it holds every feature (hyperbolic surfaces). */
export const SCENE_REACH = [3.0, 4.4, 5.8, 7.2];

// Metric floor for identifying coincident hyperboloid scene copies (accounts for slider drift scaling with h).
export const SELF = (h) => Math.max(0.02, 3e-5 * h);

const BESIDE = [0, Math.sinh(0.5), Math.cosh(0.5)];

// Reusable scratch buffers for fast hyperbolic anchor extraction (avoids full scene() + segs/lines/funnels work)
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

/** That where a nozzle stands beside a cut, on the side of the hexagon `H` that has it for its end `i`: `part` of the cut's length from the seam that arrives there. */
export const roomBeside = (H, i, part = TUNE.beside) => handleRoom(H, H.end[i], part * H.end[i].len);

// What a tile holds that may carry a jet (getJetMeta's `kind`): a cone point, a cusp, a corner, a corner at infinity, a side of
// a cut handle, a mirror's or a crosscap's or a funnel's edge.
const CONE = 1, CUSP = 2, CORNER = 3, IDEAL = 4, ROW = 5, EDGE = 6;

/** The frame of a corner in its hexagon: at its point and along the side from there, or for one at infinity on its horocycle. `top`: the pants have a twin end (tree.js). */
function cornerInHexagon(H, end, top) {
  if (end.kind === 'cusp') return top ? mul(end.K, horo(0.25)) : end.K;
  const P = end.P;
  if (top) return frameToward(P, ORIGIN);
  const idx = H.verts.indexOf(P);
  let q = P;
  for (let s = 1; s <= H.verts.length && dist(q, P) < 1e-9; s++) q = H.verts[(idx + s) % H.verts.length];
  return dist(q, P) > 1e-9 ? frameToward(P, q) : I3.slice();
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
      const cut = e.c !== undefined ? st.cuts[e.c] : null;
      const isMir = !!(cut && cut.mir !== undefined);
      const isCr = !!(cut && cut.cross !== undefined);
      const twinCone = !!(e.twin && e.f !== undefined);
      const twinBorder = !!(e.twin && st.mirrorDouble === 'two-border' && cut && (isMir || isCr));
      if (e.twin && !twinCone && !twinBorder) continue;
      const end = H.end[i], atInfinity = end.kind === 'cusp';
      const refl = H.refl[(i + 1) % 3];
      const edgeOk = !collar || st.mirrorDouble === 'half-funnel' || (st.mirrorDouble === 'two-border' && (isMir || isCr));
      const isEdge = cut && edgeOk && (isMir || cut.crown !== undefined || isCr);
      const line = cut && { c: e.c, cNum: Number(e.c), cStr: String(e.c) }, halfLenLim = cut ? cut.len / 2 + 0.6 : 0;
      const cornerF = e.k !== undefined ? cornerInHexagon(H, end, top) : null;

      for (let par = 0; par < 2; par++) {
        const evenM = par === 0 ? Ci : mul(Ci, refl);
        const addF = (kind, F, extra) => byPar[par].push({ kind, F, p0: F[2], p1: F[5], p2: F[8], ...extra });
        const addCone = (F, P) => { const p = apply(F, P); byPar[par].push({ kind: CONE, f: e.f, F, p0: p[0], p1: p[1], p2: p[2] }); };
        if (cornerF) { addF(atInfinity ? IDEAL : CORNER, mul(top ? evenM : Ci, cornerF), { k: e.k }); continue; }
        if (e.s !== undefined) {
          addF(ROW, mul(evenM, end.K), { ...line, s: e.s, halfLenLim });
        } else if (isEdge) {
          // As in pattern.js, the twin must carry the first cuff's marked origin.
          const K = twinBorder ? mul(FLIP_X, H.end[0].K) : end.K;
          const F = mul(evenM, K), bs = apply(F, BESIDE);
          addF(EDGE, F, { ...line, halfLenLim, flip: det(F) < 0 ? 1 : 0, b0: bs[0], b1: bs[1], b2: bs[2] });
        }
        if (twinCone) {
          const Te = mul(evenM, FLIP_X), E0 = H.end[0];
          if (E0.kind === 'cusp') addF(CUSP, mul(Te, E0.K), { f: e.f });
          else addCone(Te, E0.P);
        } else if (e.f !== undefined) {
          if (atInfinity) addF(CUSP, mul(evenM, end.K), { f: e.f });
          else addCone(evenM, end.P);
        }
      }
    }
    meta[y] = byPar;
  }
  geo._jetMeta = meta;
  return meta;
}

/**
 * What the walk looks for: one slot for every frame that jetAnchors(model, sc) would give, in its order, and the slots by
 * what a tile calls them (a cone's or a cusp's f, a cut's c, a corner's k). `points`: whether there is a cone or a corner,
 * whose room is wanted.
 */
function slotsOf({ st, geo }, feats) {
  const slots = [];
  const coneSlot = new Map(), cuspSlot = new Map(), rowSlot = new Map(), edgeSlot = new Map(), cornerSlot = new Map();
  let points = false;
  const add = (s) => { slots.push(s); return slots.length - 1; };
  const addTo = (map, key, idx) => { const prev = map.get(key); if (prev) prev.push(idx); else map.set(key, [idx]); };
  const addLine = (map, x, kind, more) => {
    const { c } = x.end || {}, cut = st.cuts && st.cuts[c], cStr = String(c);
    addTo(map, cStr, add({ x, kind, cStr, fi: x.i, len: cut ? cut.len : 0, tw: cut?.tw || 0, ...more }));
  };
  for (const x of feats) {
    const e = x.end || {};
    if (x.kind === 'cone') {
      points = true;
      coneSlot.set(e.f, add({ x, kind: 'cone', f: e.f, order: x.order, fi: x.i, cf: cornerFrame(geo, e.f) }));
    } else if (x.kind === 'cusp') {
      cuspSlot.set(e.f, add({ x, kind: 'cusp', f: e.f, fi: x.i }));
    } else if (x.kind === 'port') {
      addLine(rowSlot, x, e.s === 0 ? 'port' : 'round');
    } else if (x.kind === 'mirror' || x.kind === 'cross' || x.kind === 'funnel' || x.kind === 'halfFunnel') {
      addLine(edgeSlot, x, x.kind, { side: e.s });
    } else if (x.kind === 'crown') {
      (x.corners || []).forEach((k, j) => {
        if (st.corners[k] !== Infinity) points = true;
        cornerSlot.set(k, add({ x, kind: 'corner', k, ord: (x.orders && x.orders[j]) || 2, fi: x.i, sub: j }));
      });
    } else if (x.kind === 'corner' || x.kind === 'ideal-corner') {
      if (x.kind === 'corner' && st.corners[e.k] !== Infinity) points = true;
      cornerSlot.set(e.k, add({ x, kind: 'corner', k: e.k, ord: x.order, fi: x.i, sub: undefined }));
    }
  }
  return { slots, coneSlot, cuspSlot, rowSlot, edgeSlot, cornerSlot, points };
}

/** Where every pair of pants stands beside the pair `root`, whose frame is F: Map of its number to a frame. Over each cut by the way that its Length and its Twist go along with, so that no slider changes which copy it is, and no hand. */
export function pantsAround({ st, sides, glueOf }, root, F = I3) {
  const at = new Map([[root, F]]);
  for (const [y, M] of at) st.pants[y].forEach((e, i) => {
    const glue = glueOf[`${y}:${i}`], to = glue && acrossCut(sides, e.c, y, i).y;
    if (glue && !at.has(to)) at.set(to, mul(M, glue));
  });
  return at;
}
/** Is the item of a tile (getJetMeta) what the slot (slotsOf) looks for? */
const fills = (s, it) => (s.kind === 'cone' ? it.kind === CONE && it.f === s.f : s.kind === 'cusp' ? it.kind === CUSP && it.f === s.f : s.kind === 'corner' ? (it.kind === CORNER || it.kind === IDEAL) && it.k === s.k
  : it.cStr === s.cStr && (s.kind === 'port' || s.kind === 'round' ? it.kind === ROW && it.s === 0 : it.kind === EDGE));
/** The frames of the same features on the copies of their pairs of pants that stand in that tree: Map of `fi.sub` to a frame, in the frame of the pair `root`. */
export function treeAnchors(model, root) {
  const { st, geo } = model, meta = getJetMeta(geo, st), at = pantsAround(geo, root), out = new Map();
  for (const s of slotsOf(model, featuresOf(model)).slots) for (const [y, M] of at) {
    const it = meta[y][0].find((x) => fills(s, x));
    if (!it) continue;
    const B = mul(mul(M, geo.C[y]), it.F);
    out.set(`${s.fi}.${s.sub || 0}`, s.cf ? mul(B, s.cf) : B);
    break;
  }
  return out;
}

/** cosh(base + lim), each `lim` worked out once. */
function coshPast(base) {
  const cache = new Map();
  return (lim) => { let v = cache.get(lim); if (v === undefined) { v = Math.cosh(base + lim); cache.set(lim, v); } return v; };
}

/**
 * The walk over the tiles from `start` out, that keeps for every slot the copy nearest to the picture's middle.
 *   collectAt(R, checkR)   a walk as far as R: { missing, missingInCheck }, how many slots it did not meet, and how many a
 *                          walk as far as checkR would not have met
 *   anchors()              what the last walk met, as jetAnchors gives it
 *   beyond(R)              whether that walk met a cone's nearest copy only beyond R
 */
function createAnchorWalk(geo, meta, start, { slots, coneSlot, cuspSlot, rowSlot, edgeSlot, cornerSlot }) {
  const nSlots = slots.length;
  const bestZ = new Float64Array(nSlots);
  const bestPx = new Float64Array(nSlots);
  const bestPy = new Float64Array(nSlots);
  const bestIdeal = new Uint8Array(nSlots);
  const bestTileIdx = new Int32Array(nSlots);
  const bestItem = new Array(nSlots);
  const foundInCheckR = new Uint8Array(nSlots);
  let qLen = 0, ptCount = 0, missing = 0;       // the tiles in _jw…, and the cone points and corners in _jwPtBuf
  let zmax = 0, shmax = 0, zCuspLim = 0, checkZ = 0, checkCuspZ = 0, lineLim = null, checkLineLim = null;
  let seen = null;                              // the sets of the walk that is on: the tiles, and each kind of feature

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

  /** Extract the features of tile q, in exact scene() order. */
  const readTile = (q) => {
    const tin3 = _jwIn3[q], off = q * 9;
    const a0 = _jwMc[off], a1 = _jwMc[off + 1], a2 = _jwMc[off + 2];
    const a3 = _jwMc[off + 3], a4 = _jwMc[off + 4], a5 = _jwMc[off + 5];
    const a6 = _jwMc[off + 6], a7 = _jwMc[off + 7], a8 = _jwMc[off + 8];
    const items = meta[_jwY[q]][_jwPar[q]];
    for (let ii = 0; ii < items.length; ii++) {
      const it = items[ii];
      const pz = a6 * it.p0 + a7 * it.p1 + a8 * it.p2;
      const knd = it.kind;
      const isPoint = knd === CONE || knd === CORNER, isTip = knd === CUSP || knd === IDEAL;
      const lim = isPoint ? zmax : (isTip ? zCuspLim : lineLim(it.halfLenLim));
      if (pz > lim) continue;
      const px = a0 * it.p0 + a1 * it.p1 + a2 * it.p2;
      const py = a3 * it.p0 + a4 * it.p1 + a5 * it.p2;
      if (knd === EDGE) {
        _jwV3[0] = a0 * it.b0 + a1 * it.b1 + a2 * it.b2;
        _jwV3[1] = a3 * it.b0 + a4 * it.b1 + a5 * it.b2;
        _jwV3[2] = a6 * it.b0 + a7 * it.b1 + a8 * it.b2;
        if (!seen.edges.add(it.cNum, it.flip, _jwV3)) continue;
        recordSlotList(edgeSlot.get(it.cStr), q, pz, px, py, it, tin3 && pz <= checkLineLim(it.halfLenLim));
        continue;
      }
      _jwV3[0] = px; _jwV3[1] = py; _jwV3[2] = pz;
      if (isPoint) {
        const ok = knd === CONE ? seen.points.add(it.f, 0, _jwV3) : seen.corners.add(it.k, 0, _jwV3);
        if (!ok) continue;
        const pOff = ptCount * 3;
        if (pOff + 3 > _jwPtBuf.length) ensureJwPtCap(pOff + 3);
        _jwPtBuf[pOff] = px; _jwPtBuf[pOff + 1] = py; _jwPtBuf[pOff + 2] = pz;
        ptCount++;
        recordBest(knd === CONE ? coneSlot.get(it.f) : cornerSlot.get(it.k), q, pz, px, py, it, tin3 && pz <= checkZ, knd === CORNER ? 0 : undefined);
      } else if (isTip) {
        const ok = knd === IDEAL ? seen.corners.add(it.k, 0, _jwV3) : seen.cusps.add(it.f, 0, _jwV3);
        if (!ok) continue;
        recordBest(knd === IDEAL ? cornerSlot.get(it.k) : cuspSlot.get(it.f), q, pz, px, py, it, tin3 && pz <= checkCuspZ, knd === IDEAL ? 1 : undefined);
      } else {
        if (!seen.rows.add(it.cNum, it.s, _jwV3)) continue;
        if (it.s === 0) recordSlotList(rowSlot.get(it.cStr), q, pz, px, py, it, tin3 && pz <= checkLineLim(it.halfLenLim));
      }
    }
  };

  /** Expand the neighbours of tile q identically to tilesNear(geo, R), computing cz & row-2 before full 3x3 mul. */
  const expandTile = (q) => {
    const tin3 = _jwIn3[q], off = q * 9;
    const a0 = _jwMc[off], a1 = _jwMc[off + 1], a2 = _jwMc[off + 2];
    const a3 = _jwMc[off + 3], a4 = _jwMc[off + 4], a5 = _jwMc[off + 5];
    const a6 = _jwMc[off + 6], a7 = _jwMc[off + 7], a8 = _jwMc[off + 8];
    const list = geo.nb[_jwY[q]][_jwPar[q]];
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
      if (!seen.tiles.add(r.y, r.par, _jwV3, TileSet.slack(cz))) continue;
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
  };

  const collectAt = (R, checkR = 0) => {
    zmax = Math.cosh(R); shmax = Math.sqrt(Math.max(0, zmax * zmax - 1)); zCuspLim = Math.cosh(R + 1.1);
    checkZ = checkR > 0 ? Math.cosh(checkR) : 0; checkCuspZ = checkR > 0 ? Math.cosh(checkR + 1.1) : 0;
    lineLim = coshPast(R); checkLineLim = checkR > 0 ? coshPast(checkR) : null;
    bestZ.fill(Infinity);
    bestTileIdx.fill(-1);
    bestIdeal.fill(0);
    foundInCheckR.fill(0);
    ptCount = 0;
    seen = { tiles: acquireTileSet(512, knownWithin(geo)), points: acquireTileSet(256), corners: acquireTileSet(256), cusps: acquireTileSet(64), rows: acquireTileSet(64), edges: acquireTileSet(64) };
    try {
      // Seed walk identically to tilesNear(geo, R, { from: start })
      _jwMc.set(mul(start.M, geo.C[start.y]));
      _jwY[0] = start.y;
      _jwPar[0] = start.par;
      _jwIn3[0] = checkR > 0 ? 1 : 0;
      _jwV3[0] = _jwMc[2]; _jwV3[1] = _jwMc[5]; _jwV3[2] = _jwMc[8];
      seen.tiles.add(start.y, start.par, _jwV3);
      qLen = 1;
      for (let q = 0; q < qLen && qLen < 60000; q++) { readTile(q); expandTile(q); }
      let missingInCheck = 0;
      missing = 0;
      for (let sl = 0; sl < nSlots; sl++) {
        if (bestTileIdx[sl] < 0) missing++;
        if (!foundInCheckR[sl]) missingInCheck++;
      }
      return { missing, missingInCheck };
    } finally {
      for (const ts of Object.values(seen)) releaseTileSet(ts);
      seen = null;
    }
  };

  /** How far from the slot's point the nearest other cone point or corner stands. */
  const roomOf = (sl) => {
    const px = bestPx[sl], py = bestPy[sl], pz = bestZ[sl], chOwn = Math.cosh(SELF(pz));
    let bestCh = Infinity;
    const n3 = ptCount * 3;
    for (let j = 0; j < n3; j += 3) {
      const ch = pz * _jwPtBuf[j + 2] - px * _jwPtBuf[j] - py * _jwPtBuf[j + 1];
      if (ch > chOwn && ch < bestCh) bestCh = ch;
    }
    return bestCh < Infinity ? Math.acosh(Math.max(1, bestCh)) : Infinity;
  };

  const anchorAt = (sl) => {
    const s = slots[sl], it = bestItem[sl], off = bestTileIdx[sl] * 9;
    const F = mul(Array.from(_jwMc.subarray(off, off + 9)), it.F);
    if (s.kind === 'cone') return { kind: 'cone', order: s.order, B: mul(F, s.cf), fi: s.fi, room: roomOf(sl) };
    if (s.kind === 'cusp') return { kind: 'cusp', order: Infinity, B: F, fi: s.fi };
    if (s.kind === 'port' || s.kind === 'round') {
      const { y, i } = geo.sides[s.cStr][s.x.end.s];
      return { kind: s.kind, B: F, fi: s.fi, len: s.len, tw: s.tw, room: roomBeside(geo.hex[y], i) };
    }
    if (s.kind === 'corner') {
      const ideal = !!bestIdeal[sl];
      const rec = { kind: ideal ? 'ideal-corner' : 'corner', order: ideal ? Infinity : s.ord, B: F, fi: s.fi, room: ideal ? Infinity : roomOf(sl) };
      if (s.sub !== undefined) rec.sub = s.sub;
      return rec;
    }
    return { kind: s.kind, B: F, fi: s.fi, len: s.len, side: s.side };
  };

  return {
    collectAt,
    anchors() {
      const out = [];
      out.missing = missing;
      for (let sl = 0; sl < nSlots; sl++) if (bestTileIdx[sl] >= 0) out.push(anchorAt(sl));
      return out;
    },
    beyond(R) {
      const z = Math.cosh(R);
      for (let sl = 0; sl < nSlots; sl++) if (!foundInCheckR[sl] && slots[sl].kind === 'cone' && bestZ[sl] > z) return true;
      return false;
    },
  };
}

/** Fast exact hyperbolic anchor extraction without building unused scene segments/funnels. */
export function hyperbolicAnchors(model) {
  const { st, geo } = model;
  const feats = featuresOf(model);
  const meta = getJetMeta(geo, st);
  const start = tileHere(geo) || { y: st.root, par: 0, M: geo.M[st.root] };
  const table = slotsOf(model, feats);
  const { collectAt, anchors, beyond } = createAnchorWalk(geo, meta, start, table);
  const anchorsWithin = (R) => { collectAt(R); return anchors(); };

  if (!table.points) {
    for (const R of SCENE_REACH) if (collectAt(R).missing === 0) break;
    return anchors();
  }
  // Almost every surface finds all features within R=3.0 and then steps to R=4.4 for roomOf;
  // check R=4.4 directly while proving R=3.0 coverage in the same single walk!
  const { missing, missingInCheck } = collectAt(SCENE_REACH[1], SCENE_REACH[0]);
  if (missing === 0 && missingInCheck === 0) return anchors();
  if (missing === 0) {
    // Rare: all found at 4.4, check if 3.0 actually missed any (if so, step to 5.8)
    if (!beyond(SCENE_REACH[0]) && collectAt(SCENE_REACH[0]).missing === 0) return anchorsWithin(SCENE_REACH[1]);
    return anchorsWithin(SCENE_REACH[2]);
  }
  // Missing at 4.4 too: as far as the walk goes.
  return anchorsWithin(SCENE_REACH[3]);
}
