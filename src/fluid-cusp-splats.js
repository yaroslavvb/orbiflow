// fluid-cusp-splats.js — the jets', the wells' and the pencil's splats laid on the cusps' two grids: which copies of a splat reach
// into a cusp, and where, and the passes that lay them, as many to a pass as the shaders take.

import { apply } from './hyp.js';
import { wrap01 } from './fluid-domain-flat.js';
import { inkKind } from './fluid-shaders-common.js';
import { tellLongs } from './fluid-zoom-step.js';
import { CUSP_Y_MIN, CUSP_Y_MAX, CUSP_S_MIN, CUSP_S_MAX, domainVelToCusp, wrapDist } from './fluid-cusp-frame.js';

const MAX_CUSP_SPLATS = 4;
const MAX_CUSP_VEL_BATCH = 12;
const MAX_CUSP_DYE_PKTS = 12;
const MAX_CUSP_DYE_HITS = 32;
const ROUND = [0, 0];

/** Where a point q of the plane is in the cusp `sl`: x round it, wrapped, and s along it; or null where that is nowhere. */
function placeIn(sl, q) {
  const [x, y, t] = apply(sl.Finv, q), den = y + t, ys = 1 / den;
  return den > 1e-9 ? { xs: wrap01(x * ys), ss: Math.log(ys) } : null;
}

/** The places of a packet's copies in the cusp `sl`: { velHits, dyeHits, … }, or null for a packet of no copies. */
function collectHitsForSlot(sl, pkt) {
  const copies = pkt.copies || [];
  if (!copies.length) return null;
  const radius = pkt.radius || 0.14;
  const dyeRadius = pkt.dyeRadius || radius;
  const push = !pkt.inkOnly;
  const deepKind = pkt.deep ? Number(pkt.deep) : 0;
  const isDeep = deepKind > 0;
  const sVelMin = CUSP_S_MIN - 3.5 * radius;
  const sVelMax = Math.log(CUSP_Y_MAX) + 3.5 * radius;
  // (the way on which a narrow nozzle's ink is laid reaches no farther than the spot of the full size)
  const inkFar = 3.5 * dyeRadius * Math.max(1, -inkKind(pkt));
  const sDyeMin = CUSP_S_MIN - inkFar;
  const sDyeMax = CUSP_S_MAX + inkFar;
  const velHits = [];
  const dyeHits = [];
  // By Shimizu's lemma, horocycles of length 1 (s > 0) around distinct cusps are pairwise disjoint,
  // so a deep cusp well (always at s > 0.5 in its own cusp) can only belong to the cusp where ss > 0.25.
  const isIn = (at) => !!at && !(isDeep && !(at.ss > 0.25)) && at.ss >= sDyeMin && at.ss <= sDyeMax;
  // (told apart by where they blow, `by`: the inks of a jet beside a mirror and of its image may be laid nearer to each other than that)
  const isNew = (arr, { xs, ss }) => arr.length < MAX_CUSP_SPLATS && !arr.some(({ by: h }) => Math.abs(h.ss - ss) < 0.04 && (isDeep || wrapDist(h.xs, xs) < 0.04 || (sl.ideal && wrapDist(1 - h.xs, xs) < 0.04)));
  for (const cp of copies) {
    // (where it pushes, and where its ink is laid: jet-packets.js, inkPlaces)
    const at = placeIn(sl, cp.q), inked = cp.ink ? placeIn(sl, cp.ink) : at, by = at || inked;
    // (and by what its nozzle is longer than wide, inkLongs of jet-packets.js, in the cusp's own directions)
    if (isIn(inked) && isNew(dyeHits, by)) { const l = cp.long && domainVelToCusp(sl.Finv, cp.ink, cp.long); dyeHits.push({ ...inked, by, long: l ? [l.vx, l.vy] : ROUND }); }
    if (push && isIn(at) && at.ss >= sVelMin && at.ss <= sVelMax && isNew(velHits, at)) {
      const tr = domainVelToCusp(sl.Finv, cp.q, cp.v || [0, 0]);
      velHits.push({ xs: wrap01(tr.xs), ss: at.ss, ys: tr.ys, vx: tr.vx, vy: tr.vy, by });
    }
  }
  return { velHits, dyeHits, radius, dyeRadius, kind: deepKind > 0 ? 1 + deepKind : inkKind(pkt), color: pkt.color || [0.3, 0.85, 0.8] };
}

/** `cusps`: what the solver's parts share, `passes`: how it draws (fluid-cusp-gl.js). Gives lay(queue, …). */
export function createCuspSplats(gl, cusps, { programs, passes }) {
  const { SIM_W, SIM_H, DYE_W, DYE_H } = cusps.grid;
  const splatXYVBuf = new Float32Array(MAX_CUSP_VEL_BATCH * 4);
  const splatRBuf = new Float32Array(MAX_CUSP_VEL_BATCH);
  const pktRangeBuf = new Float32Array(MAX_CUSP_DYE_PKTS * 4);
  const pktColorBuf = new Float32Array(MAX_CUSP_DYE_PKTS * 3);
  const splatXSBuf = new Float32Array(MAX_CUSP_DYE_HITS * 2), splatLongBuf = new Float32Array(MAX_CUSP_DYE_HITS * 2);
  // (how many are in the buffers for the cusp at hand)
  let vCnt = 0, dPkts = 0, dHits = 0;

  function flushVel(sl, fuseFlag) {
    if (vCnt > 0) {
      const u = passes.bind(programs.p.splatVel, SIM_W, SIM_H, sl, fuseFlag);
      gl.uniform1i(u.uTarget, sl.vel.read.attach(0));
      gl.uniform2f(u.uYRange, CUSP_Y_MIN, CUSP_Y_MAX);
      gl.uniform1i(u.uSplatCount, vCnt);
      gl.uniform4fv(u.uSplatXYV, splatXYVBuf);
      gl.uniform1fv(u.uSplatR, splatRBuf);
      passes.intoVel(sl, fuseFlag);
    }
    vCnt = 0;
  }

  function flushDye(sl, fuseFlag, inkFor) {
    if (dPkts > 0) {
      sl.mipDirty = true;
      const u = passes.bind(programs.p.splatDye, DYE_W, DYE_H, sl, fuseFlag);
      gl.uniform1i(u.uTarget, sl.dye.read.attach(0));
      gl.uniform1i(u.uInkFlow, sl.vel.read.attach(1));
      gl.uniform2f(u.uYRange, CUSP_Y_MIN, CUSP_Y_MAX);
      gl.uniform1f(u.uInkWay, inkFor);
      gl.uniform2f(u.uSRange, CUSP_S_MIN, CUSP_S_MAX);
      if (u.uTime != null) gl.uniform1f(u.uTime, cusps.simTime);
      gl.uniform1i(u.uPktCount, dPkts);
      gl.uniform4fv(u.uPktRange, pktRangeBuf);
      gl.uniform3fv(u.uPktColor, pktColorBuf);
      gl.uniform2fv(u.uSplatXS, splatXSBuf);
      tellLongs(gl, u, splatLongBuf, dHits, 2);
      passes.intoDye(sl);
      if (!fuseFlag) passes.syncDye(sl);
    }
    dPkts = dHits = 0;
  }

  function addPush(sl, { velHits, radius }, velScale, fuseFlag) {
    if (vCnt + velHits.length > MAX_CUSP_VEL_BATCH) flushVel(sl, fuseFlag);
    for (let i = 0; i < velHits.length; i++) {
      const h = velHits[i], o4 = vCnt * 4;
      splatXYVBuf[o4] = h.xs; splatXYVBuf[o4 + 1] = h.ys;
      splatXYVBuf[o4 + 2] = h.vx * velScale; splatXYVBuf[o4 + 3] = h.vy * velScale;
      splatRBuf[vCnt++] = radius;
    }
  }

  function addInk(sl, { dyeHits, dyeRadius, kind, color }, fuseFlag, inkFor) {
    if (dPkts >= MAX_CUSP_DYE_PKTS || dHits + dyeHits.length > MAX_CUSP_DYE_HITS) flushDye(sl, fuseFlag, inkFor);
    const start = dHits;
    for (let i = 0; i < dyeHits.length; i++, dHits++) {
      splatXSBuf[dHits * 2] = dyeHits[i].xs;
      splatXSBuf[dHits * 2 + 1] = dyeHits[i].ss;
      splatLongBuf.set(dyeHits[i].long, dHits * 2);
    }
    const p4 = dPkts * 4, p3 = dPkts * 3;
    pktRangeBuf[p4] = start; pktRangeBuf[p4 + 1] = dHits; pktRangeBuf[p4 + 2] = dyeRadius;
    pktRangeBuf[p4 + 3] = kind;
    pktColorBuf[p3] = color[0]; pktColorBuf[p3 + 1] = color[1]; pktColorBuf[p3 + 2] = color[2];
    dPkts++;
  }

  /**
   * The packets laid on the cusp `sl`: their ink (`doDye`), which the cusp's flow carries for `inkFor` seconds from one lay to the next, and their pushes (`doVel`), as strong as `velScale` says. The ink first: it asks for the flow that has
   * carried it until now.
   */
  return function lay(sl, queue, doVel, doDye, velScale, fuseFlag, inkFor) {
    vCnt = dPkts = dHits = 0;       // (a pass that threw has left its count)
    const infos = [];
    for (let i = 0; i < queue.length; i++) {
      const pkt = queue[i], info = pkt && pkt.kind === 'H' ? collectHitsForSlot(sl, pkt) : null;
      if (info) infos.push(info);
    }
    const way = infos.some(({ kind }) => kind < 0) ? inkFor : 0;
    if (doDye) for (const info of infos) if (info.dyeHits.length > 0) addInk(sl, info, fuseFlag, way);
    flushDye(sl, fuseFlag, way);
    if (doVel) for (const info of infos) if (info.velHits.length > 0) addPush(sl, info, velScale, fuseFlag);
    flushVel(sl, fuseFlag);
  };
}
