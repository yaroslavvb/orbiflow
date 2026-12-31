// fluid-sphere-splats.js — the jets', the wells' and the pencil's splats laid on the ball: their pushes on the flow, their ink on
// the dye, as many to a pass as the shaders take.

import { MAX_SPHERE_SPLAT_COPIES, MAX_SPHERE_SPLAT_BATCH, MAX_SPHERE_BATCH_COPIES, MAX_SPHERE_GROUP } from './fluid-sphere-shaders.js';
import { inkKind } from './fluid-shaders-common.js';
import { tellLongs } from './fluid-zoom-step.js';

const copiesOf = (pkt) => pkt.splats || pkt.copies || [], ROUND = [0, 0, 0];

// The least radius a spot is laid with, on a face of so many texels a side: minR of fluid-sphere-step-shaders.js where a texel is widest.
const LEAST_PUSH = 2.3, LEAST_INK = 1.7;

// (by the piece itself and not on it: under a colouring a piece is copied, and given a smaller group: tc-kernel.js)
const wallsKept = new WeakMap();

/**
 * The walls of the ball's piece, each a unit normal that looks into it. The piece is what lies nearer to p0 than to any image
 * of p0: there the fold brings every texel (fluid-sphere-folds.js, which takes as many of the group). A wall stands half way
 * between p0 and an image.
 */
export function wallsOf(domain) {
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

/**
 * How far the spot of a packet reaches, of that radius and no less than `least`: the shaders cut its weight at arg 14, or 1 with an edge (and a little over). The way on which a narrow nozzle's ink is laid reaches no farther than the spot of the full size (`kind`: inkKind).
 */
export const spotReach = (radius, kind, least) => Math.max(radius * Math.max(1, -kind), least) * (kind > 0 ? 1 : Math.sqrt(14)) * 1.002 + 1e-4;
/** Whether a spot at q that reaches so far lies all beside the piece. */
export const liesBeside = (walls, q, reach) => walls.some((n) => n[0] * q[0] + n[1] * q[1] + n[2] * q[2] < -reach);

/** `ball`: what the engine's parts share (fluid-sphere-gl.js). Gives lay(splats, …), and by itself lay.strokes(splats, …). */
export function createSphereSplats(gl, ball, { targets, folds, programs }) {
  const splatQBuf = new Float32Array(MAX_SPHERE_BATCH_COPIES * 3);
  const splatV3Buf = new Float32Array(MAX_SPHERE_BATCH_COPIES * 3);               // (the pushes; of the ink, by what each nozzle is longer than wide: inkLongs, jet-packets.js)
  const pktRangeBuf = new Float32Array(MAX_SPHERE_SPLAT_BATCH * 4);
  const pktColorBuf = new Float32Array(MAX_SPHERE_SPLAT_BATCH * 3);

  /** The splats in the buffers laid on a cube: `isVel`, on the flow, else on the ink. `way`: for how long the flow carries the ink from this lay to the next, where a nozzle is narrower than the full size (NARROW_INK_GLSL), else 0. `beside`: how far beside the piece the ink is read then (SPLAT_DYE_SPEC). */
  function layBatch(pktCount, copies, isVel, mrtW, way, beside) {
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
    else {
      gl.uniform3fv(p.u.uPktColor, pktColorBuf);
      tellLongs(gl, p.u, splatV3Buf, copies, 3);
      gl.uniform1i(p.u.uInkFlow, (ball.wind || ball.velCube.read).attach(3));
      gl.uniform1f(p.u.uInkWay, way);
      gl.uniform1f(p.u.uBeside, beside);
    }
    targets.blitCube(cube.write, p, mrtW, table, 1);
    cube.swap();
  }

  /**
   * The list laid, batch after batch, and of a packet the copies that come into the piece: every texel of the six faces asks each
   * copy that is laid how far off it is, of 432's fifty ten are near, and the ink of the other forty cost more than the rest of
   * the step. `velPace`: how much faster than time the flow carries (sphereChartPace); `inkFor`: for how long it carries the ink from this lay to the next; `beside`: layBatch's.
   */
  function layQueue(pkts, isVel, mrtW, velPace, inkFor = 0, beside = 2) {
    const least = isVel ? LEAST_PUSH / ball.simRes : LEAST_INK / ball.dyeRes;
    const walls = folds.bringsHome ? wallsOf(ball.domain) : [];   // (else a texel feels the copy it lies under)
    const way = !isVel && pkts.some((pkt) => inkKind(pkt) < 0) ? inkFor : 0;
    let nPkts = 0, nCopies = 0, nListed = 0;
    for (let i = 0; i < pkts.length; i++) {
      const pkt = pkts[i];
      const copies = copiesOf(pkt);
      const cnt = Math.min(MAX_SPHERE_SPLAT_COPIES, copies.length);
      // (the far ones count here too, so that a step keeps its passes: each pass of pushes also damps the flow at a mirror and a pole)
      if (nPkts >= MAX_SPHERE_SPLAT_BATCH || nListed + cnt > MAX_SPHERE_BATCH_COPIES) {
        if (nPkts > 0) layBatch(nPkts, nCopies, isVel, mrtW, way, beside);
        nPkts = 0;
        nCopies = 0;
        nListed = 0;
      }
      nListed += cnt;
      const start = nCopies;
      const push = pkt.radius || ball.domain.splatRadius || 0.14;
      const radius = isVel ? push : (pkt.dyeRadius || push), kind = isVel ? 0 : inkKind(pkt), reach = spotReach(radius, kind, least);
      // Advection dt already scales jet motion by velPace; scale only pointer strokes inversely
      // so finger velocity stays locked to screen pointer speed without squaring jet pace.
      const vScale = isVel && pkt.isBrush ? 1 / Math.max(1e-3, velPace) : 1;
      for (let j = 0; j < cnt; j++) {
        const cp = copies[j], q = (!isVel && cp.ink) || cp.p;
        if (liesBeside(walls, q, reach)) continue;
        const o3 = nCopies * 3;
        splatQBuf[o3] = q[0];
        splatQBuf[o3 + 1] = q[1];
        splatQBuf[o3 + 2] = q[2];
        const v = isVel ? cp.v : cp.long || ROUND, by = isVel ? vScale : 1;
        splatV3Buf[o3] = v[0] * by;
        splatV3Buf[o3 + 1] = v[1] * by;
        splatV3Buf[o3 + 2] = v[2] * by;
        nCopies++;
      }
      const o4 = nPkts * 4, o3 = nPkts * 3;
      pktRangeBuf[o4] = start; pktRangeBuf[o4 + 1] = nCopies;
      pktRangeBuf[o4 + 2] = radius;
      pktRangeBuf[o4 + 3] = kind;
      if (!isVel) {
        const color = pkt.color || [0.3, 0.85, 0.8];
        pktColorBuf[o3] = color[0]; pktColorBuf[o3 + 1] = color[1]; pktColorBuf[o3 + 2] = color[2];
      }
      nPkts++;
    }
    if (nPkts > 0) layBatch(nPkts, nCopies, isVel, mrtW, way, beside);
  }

  const isOne = (pkt) => !!pkt && pkt.kind === 'S' && copiesOf(pkt).length > 0;
  /** The splats of a step: the ink, in passes of dyeMrtW faces, which the flow carries for `inkFor` seconds from one lay to the next, then the pushes, in passes of simMrtW. `flowOnly`: the ink stands still, and only a pencil lays any. `beside`: how far beside the piece the ink is read then. `inkRests`: nobody lays any. */
  function lay(splats, simMrtW, dyeMrtW, velPace, flowOnly = false, inkFor = 0, beside = 2, inkRests = false) {
    const velPkts = [];
    const dyePkts = [];
    for (let i = 0; i < splats.length; i++) {
      const pkt = splats[i];
      if (!isOne(pkt)) continue;
      if (!inkRests && (!flowOnly || pkt.isBrush)) dyePkts.push(pkt);
      if (!pkt.inkOnly) velPkts.push(pkt);
    }
    // (the ink first: it asks for the flow that has carried it until now, before this step's pushes)
    layQueue(dyePkts, false, dyeMrtW, velPace, inkFor, beside);
    layQueue(velPkts, true, simMrtW, velPace);
  }
  /** The ink of what a hand draws in it, and nothing else. */
  lay.strokes = (splats, dyeMrtW) => layQueue(splats.filter((pkt) => isOne(pkt) && pkt.isBrush), false, dyeMrtW, 1);
  return lay;
}
