// fluid-sphere-splats.js — the jets', the wells' and the pencil's splats laid on the ball: their pushes on the flow, their ink on
// the dye, as many to a pass as the shaders take.

import { MAX_SPHERE_SPLAT_COPIES, MAX_SPHERE_SPLAT_BATCH, MAX_SPHERE_BATCH_COPIES, MAX_SPHERE_GROUP } from './fluid-sphere-shaders.js';

const copiesOf = (pkt) => pkt.splats || pkt.copies || [];

// The least radius a spot is laid with, on a face of so many texels a side: minR of fluid-sphere-step-shaders.js where a texel is widest.
const LEAST_PUSH = 2.3, LEAST_INK = 1.7;

// (by the piece itself and not on it: under a colouring a piece is copied, and given a smaller group: tc-kernel.js)
const wallsKept = new WeakMap();

/**
 * The walls of the ball's piece, each a unit normal that looks into it. The piece is what lies nearer to p0 than to any image
 * of p0: there the fold brings every texel (fluid-sphere-folds.js, which takes as many of the group). A wall stands half way
 * between p0 and an image.
 */
function wallsOf(domain) {
  let walls = wallsKept.get(domain);
  if (walls) return walls;
  walls = [];
  const p = domain.p0, group = p && domain.group || [];
  for (let k = 0; k < group.length && k < MAX_SPHERE_GROUP; k++) {
    const g = group[k];
    const x = p[0] - (g[0] * p[0] + g[1] * p[1] + g[2] * p[2]);
    const y = p[1] - (g[3] * p[0] + g[4] * p[1] + g[5] * p[2]);
    const z = p[2] - (g[6] * p[0] + g[7] * p[1] + g[8] * p[2]);
    const l = Math.hypot(x, y, z);
    if (l > 1e-6) walls.push([x / l, y / l, z / l]);
  }
  wallsKept.set(domain, walls);
  return walls;
}

/** Whether a spot of radius r at the place q comes into the ball's piece at all (`hard`: one with an edge): nearPiece of fluid-gl-ink.js, for the ball. */
export function nearBallPiece(domain, q, r, hard = false) {
  // (the shaders cut a spot's weight at arg 14, or 1 with an edge; and a little over)
  const reach = r * (hard ? 1 : Math.sqrt(14)) * 1.002 + 1e-4, walls = wallsOf(domain);
  for (let i = 0; i < walls.length; i++) {
    const n = walls[i];
    if (n[0] * q[0] + n[1] * q[1] + n[2] * q[2] < -reach) return false;
  }
  return true;
}

/** `ball`: what the engine's parts share (fluid-sphere-gl.js). Gives lay(splats, …). */
export function createSphereSplats(gl, ball, { targets, folds, programs }) {
  const splatQBuf = new Float32Array(MAX_SPHERE_BATCH_COPIES * 3);
  const splatV3Buf = new Float32Array(MAX_SPHERE_BATCH_COPIES * 3);
  const pktRangeBuf = new Float32Array(MAX_SPHERE_SPLAT_BATCH * 4);
  const pktColorBuf = new Float32Array(MAX_SPHERE_SPLAT_BATCH * 3);
  const near = [];                          // (of the packet at hand, the copies that are laid)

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

  /**
   * A packet's copies that come into the piece, in their order. Every texel of the six faces asks each copy that is laid how
   * far off it is: of 432's fifty copies ten are near, and the ink of the other forty cost more than the rest of the step.
   */
  function takeNear(pkt, radius, hard) {
    const copies = copiesOf(pkt);
    near.length = 0;
    for (let i = 0; i < copies.length && i < MAX_SPHERE_SPLAT_COPIES; i++) {
      if (nearBallPiece(ball.domain, copies[i].p, radius, hard)) near.push(copies[i]);
    }
    return near;
  }

  /** The list laid, batch after batch. `velPace`: how much faster than time the flow carries (sphereChartPace). */
  function layQueue(pkts, isVel, mrtW, velPace) {
    const least = isVel ? LEAST_PUSH / ball.simRes : LEAST_INK / ball.dyeRes;
    let nPkts = 0, nCopies = 0, nListed = 0;
    for (let i = 0; i < pkts.length; i++) {
      const pkt = pkts[i];
      // (the far ones count here too, so that a step keeps its passes: each pass of pushes also damps the flow at a mirror and a pole)
      const listed = Math.min(MAX_SPHERE_SPLAT_COPIES, copiesOf(pkt).length);
      if (nPkts >= MAX_SPHERE_SPLAT_BATCH || nListed + listed > MAX_SPHERE_BATCH_COPIES) {
        if (nPkts > 0) layBatch(nPkts, isVel, mrtW);
        nPkts = 0;
        nCopies = 0;
        nListed = 0;
      }
      nListed += listed;
      const push = pkt.radius || ball.domain.splatRadius || 0.14;
      const radius = isVel ? push : (pkt.dyeRadius || push), hard = !isVel && !!pkt.inkOnly;
      const copies = takeNear(pkt, Math.max(radius, least), hard), cnt = copies.length;
      const start = nCopies;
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
      pktRangeBuf[o4 + 2] = radius;
      pktRangeBuf[o4 + 3] = hard ? 1.0 : 0.0;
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
