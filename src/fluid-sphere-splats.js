// fluid-sphere-splats.js — the jets', the wells' and the pencil's splats laid on the ball: their pushes on the flow, their ink on
// the dye, as many to a pass as the shaders take.

import { MAX_SPHERE_SPLAT_COPIES, MAX_SPHERE_SPLAT_BATCH, MAX_SPHERE_BATCH_COPIES } from './fluid-sphere-shaders.js';

const copiesOf = (pkt) => pkt.splats || pkt.copies || [];

/** `ball`: what the engine's parts share (fluid-sphere-gl.js). Gives lay(splats, …). */
export function createSphereSplats(gl, ball, { targets, folds, programs }) {
  const splatQBuf = new Float32Array(MAX_SPHERE_BATCH_COPIES * 3);
  const splatV3Buf = new Float32Array(MAX_SPHERE_BATCH_COPIES * 3);
  const pktRangeBuf = new Float32Array(MAX_SPHERE_SPLAT_BATCH * 4);
  const pktColorBuf = new Float32Array(MAX_SPHERE_SPLAT_BATCH * 3);

  /** The splats in the buffers laid on a cube: `isVel`, on the flow, else on the ink. */
  function layBatch(pktCount, isVel, mrtW) {
    const p = isVel ? programs.sim(mrtW).splatVelP : programs.dye(mrtW).splatDyeP;
    const cube = isVel ? ball.velCube : ball.dyeCube, table = isVel ? folds.simTable(mrtW) : folds.dyeTable(mrtW);
    gl.useProgram(p.prog);
    gl.uniform1i(p.u.uTarget, cube.read.attach(0));
    folds.bindState(p.u, 1, 2, cube.res, !!table);
    gl.uniform1i(p.u.uUseFold, table ? 1 : 0);
    gl.uniform3fv(p.u.uSplatQ, splatQBuf);
    gl.uniform1i(p.u.uPktCount, pktCount);
    gl.uniform4fv(p.u.uPktRange, pktRangeBuf);
    if (isVel) gl.uniform3fv(p.u.uSplatV3, splatV3Buf);
    else gl.uniform3fv(p.u.uPktColor, pktColorBuf);
    targets.blitCube(cube.write, p, mrtW, table, 1);
    cube.swap();
  }

  /** The list laid, batch after batch. `velPace`: how much faster than time the flow carries (sphereChartPace). */
  function layQueue(pkts, isVel, mrtW, velPace) {
    let nPkts = 0, nCopies = 0;
    for (let i = 0; i < pkts.length; i++) {
      const pkt = pkts[i];
      const copies = copiesOf(pkt);
      const cnt = Math.min(MAX_SPHERE_SPLAT_COPIES, copies.length);
      if (nPkts >= MAX_SPHERE_SPLAT_BATCH || nCopies + cnt > MAX_SPHERE_BATCH_COPIES) {
        if (nPkts > 0) layBatch(nPkts, isVel, mrtW);
        nPkts = 0;
        nCopies = 0;
      }
      const start = nCopies;
      const radius = pkt.radius || ball.domain.splatRadius || 0.14;
      // Advection dt already scales jet motion by velPace; scale only pointer strokes inversely
      // so finger velocity stays locked to screen pointer speed without squaring jet pace.
      const vScale = isVel && pkt.isBrush ? 1 / Math.max(1e-3, velPace) : 1;
      for (let j = 0; j < cnt; j++) {
        const cp = copies[j];
        const o3 = nCopies * 3;
        splatQBuf[o3] = cp.p[0];
        splatQBuf[o3 + 1] = cp.p[1];
        splatQBuf[o3 + 2] = cp.p[2];
        if (isVel) {
          splatV3Buf[o3] = cp.v[0] * vScale;
          splatV3Buf[o3 + 1] = cp.v[1] * vScale;
          splatV3Buf[o3 + 2] = cp.v[2] * vScale;
        }
        nCopies++;
      }
      const o4 = nPkts * 4, o3 = nPkts * 3;
      pktRangeBuf[o4] = start; pktRangeBuf[o4 + 1] = nCopies;
      pktRangeBuf[o4 + 2] = isVel ? radius : (pkt.dyeRadius || radius);
      pktRangeBuf[o4 + 3] = isVel ? 0.0 : (pkt.inkOnly ? 1.0 : 0.0);
      if (!isVel) {
        const color = pkt.color || [0.3, 0.85, 0.8];
        pktColorBuf[o3] = color[0]; pktColorBuf[o3 + 1] = color[1]; pktColorBuf[o3 + 2] = color[2];
      }
      nPkts++;
    }
    if (nPkts > 0) layBatch(nPkts, isVel, mrtW);
  }

  /** The splats of a step: the pushes, in passes of simMrtW faces, then the ink, in passes of dyeMrtW. */
  return function lay(splats, simMrtW, dyeMrtW, velPace) {
    const velPkts = [];
    const dyePkts = [];
    for (let i = 0; i < splats.length; i++) {
      const pkt = splats[i];
      if (!pkt || pkt.kind !== 'S') continue;
      if (copiesOf(pkt).length === 0) continue;
      dyePkts.push(pkt);
      if (!pkt.inkOnly) velPkts.push(pkt);
    }
    layQueue(velPkts, true, simMrtW, velPace);
    layQueue(dyePkts, false, dyeMrtW, velPace);
  };
}
