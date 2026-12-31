// fluid-gl-splats.js — what is put into the fluid of a flat or a hyperbolic piece in a step: the packets of the jets, the wells and the
// brush, packed many to a pass (or one to a pass, with fluid.batchSplat off), and the ink laid in tiles.

import { MAX_FLUID_WALLS, MAX_SPLAT_COPIES, MAX_BATCH_COPIES, MAX_BATCH_JETS } from './fluid-shaders-sim.js';
import { inkTilesOn, drawInkTiles, nearPiece, reachSinh } from './fluid-gl-ink.js';
import { DEFAULT_E_SYMS } from './fluid-gl-programs.js';
import { isPureCuspWell } from './fluid-gl-cusps.js';
import { blitSwap } from './fluid-gl-fold.js';
import { sheetRange } from './fluid-sheets.js';
import { inkKind } from './fluid-shaders-common.js';
import { bindStreamInk, tellLongs } from './fluid-zoom-step.js';
import { streamInkGap, streamInkLate, streamInkRate } from './stream-ink.js';

const COLOR = [0.3, 0.85, 0.8];                          // (a packet that names none)
const radiusOf = (pkt, domain) => pkt.radius || domain.splatRadius || 0.14;

/** What a pass of the ink asks of the fluid where a nozzle is narrower than the full size (NARROW_INK_GLSL): the flow that carries the ink, on the unit `unit`, and for how long it does from one lay to the next (ctx.inkFor). */
function tellInkWay(ctx, u, unit, queue) {
  const { gl } = ctx;
  gl.uniform1i(u.uInkFlow, ctx.carrier().attach(unit));
  gl.uniform1f(u.uInkWay, queue.some((pkt) => pkt && inkKind(pkt) < 0) ? ctx.inkFor : 0);
}

// ---- one packet to a pass

/** Whether a packet lays its ink at other places than those it pushes at (jet-packets.js, inkPlaces): a pass of the one is told the ones, and a pass of the other the others. */
const isInkApart = (pkt) => !!pkt && !!(pkt.inkUv || pkt.copies?.[0]?.ink);

/** (a nozzle that is as long as wide: inkLongs, jet-packets.js) */
const ROUND = [0, 0];
/** The copies of a packet on the hyperbolic plane, for the uniforms of its passes; `forInk`: where its ink is laid, and in the place of each push by what the nozzle is longer than wide (inkLongs). Gives how many. */
function fillCopies(ctx, copies, forInk = false) {
  const count = Math.min(MAX_SPLAT_COPIES, copies.length), { splatQBuf, splatVBuf } = ctx;
  for (let i = 0; i < count; i++) {
    const cp = copies[i], q = (forInk && cp.ink) || cp.q, v = forInk ? cp.long || ROUND : cp.v;
    splatQBuf[i * 3] = q[0]; splatQBuf[i * 3 + 1] = q[1]; splatQBuf[i * 3 + 2] = q[2];
    splatVBuf[i * 2] = v[0]; splatVBuf[i * 2 + 1] = v[1];
  }
  return count;
}
/** That of a nozzle on a flat piece, `l`, at each of its images under the piece's turns and mirrors. Gives how many. */
function fillLongsE({ splatVBuf }, { syms }, l = ROUND) {
  const all = Array.isArray(syms) && syms.length ? syms : DEFAULT_E_SYMS, count = Math.min(MAX_SPLAT_COPIES, all.length);
  for (let k = 0; k < count; k++) { const { A } = all[k]; splatVBuf[2 * k] = A[0] * l[0] + A[1] * l[1]; splatVBuf[2 * k + 1] = A[2] * l[0] + A[3] * l[1]; }
  return count;
}

export function applySplatPacket(ctx, pkt, dyeOnly = false, velOnly = false) {
  const { gl, currentDomain } = ctx;
  if (!pkt || !currentDomain || pkt.kind !== currentDomain.kind) return;
  const velP = ctx.ensureSplatVelP(), dyeP = ctx.ensureSplatDyeP();
  const radius = radiusOf(pkt, currentDomain), color = pkt.color || COLOR;
  const push = !pkt.inkOnly, isE = pkt.kind === 'E';
  const uv = pkt.uv || [0.5, 0.5], v = pkt.v || [0, 0];
  const count = isE ? 0 : fillCopies(ctx, pkt.copies || []);
  if (!isE && count === 0) return;

  const begin = ({ prog, u }, target, res, r) => {
    gl.useProgram(prog);
    gl.uniform1i(u.uTarget, target);
    gl.uniform1i(u.uRes, ctx.texSide(res));
    ctx.setDomainModeUniforms(u);
    gl.uniform1f(u.uSplatRadius, r);
    return u;
  };
  if (push && !dyeOnly) {
    const u = begin(velP, ctx.velFbo.read.attach(0), ctx.SIM_RES, radius);
    if (isE) {
      gl.uniform2f(u.uSplatUV, uv[0], uv[1]);
      gl.uniform2f(u.uSplatVelE, v[0], v[1]);
    } else {
      gl.uniform3fv(u.uSplatQ, ctx.splatQBuf);
      gl.uniform2fv(u.uSplatV, ctx.splatVBuf);
      gl.uniform1i(u.uSplatCount, count);
    }
    blitSwap(ctx, ctx.velFbo, ctx.SIM_RES);
  }
  if (!velOnly) {
    const u = begin(dyeP, ctx.dyeFbo.read.attach(0), ctx.DYE_RES, pkt.dyeRadius || radius), at = pkt.inkUv || uv;
    let laid;
    if (isE) { gl.uniform2f(u.uSplatUV, at[0], at[1]); laid = fillLongsE(ctx, currentDomain, pkt.inkLong); } else {
      laid = fillCopies(ctx, pkt.copies, true);
      gl.uniform3fv(u.uSplatQ, ctx.splatQBuf);
      gl.uniform1i(u.uSplatCount, count);
    }
    // (the pushes are laid by now)
    tellLongs(gl, u, ctx.splatVBuf, laid, 2);
    gl.uniform3f(u.uSplatColor, color[0], color[1], color[2]);
    gl.uniform1f(u.uSplatHard, inkKind(pkt));
    tellInkWay(ctx, u, 1, [pkt]);
    blitSwap(ctx, ctx.dyeFbo, ctx.DYE_RES);
  }
}

// ---- the ink, in tiles

/** The least radius that the cells of a grid give a spot on a hyperbolic piece, where the piece is farthest out. */
function leastRadiusH(domain, half2, res, cells) {
  const out = !domain.hasIdeal && !domain.hasFunnel && domain.rMaxP > 0 ? domain.rMaxP * domain.rMaxP : 1;
  return (cells * half2 / res) * (2 / (1 - Math.min(out, 0.985)));
}

/** Is the piece's ink as fine as a figure asked for that wears it, or wears it now (plan-surface.js, coatInk)? */
const isWornInk = (ctx) => ctx.currentDomain?.kind === 'H' && (ctx.worn > 0 || ctx.wornRes === ctx.DYE_RES);
export const WORN = ['ink.ribbon', 'ink.carry', 'ink.mend'];
/**
 * The programs of such an ink: the one that lays its streams as ribbons, and the two that carry it, there and back (fluid-gl-step.js, carryDye). They go back by one way, and so all come at once; null: it is no such ink, or the card has not
 * made them all yet.
 */
export function wornPrograms(ctx) {
  if (!isWornInk(ctx) || !ctx.lateProgram) return null;
  const [ribbon, carry, mend] = WORN.map((name) => ctx.lateProgram(name));
  return ribbon && carry && mend ? { ribbon, carry, mend } : null;
}

/** The ink of these packets, read for the piece's own picture and for the window's (fluid-gl-ink.js). Gives how many draws it is. */
export function packInk(ctx, queue, cusps) {
  const { ink, currentDomain, DYE_RES, hypZoomGL } = ctx;
  const isH = currentDomain.kind === 'H', windowOn = isH && hypZoomGL && hypZoomGL.isActive();
  const child = windowOn && typeof hypZoomGL.leastInk === 'function' ? hypZoomGL.leastInk() : 0;
  const least = isH ? Math.max(leastRadiusH(currentDomain, ctx.domHx + ctx.domHy, DYE_RES, 0.85), child) : 0;
  const late = Math.max(windowOn && typeof hypZoomGL.inkLate === 'function' ? hypZoomGL.inkLate() : 1, isWornInk(ctx) ? streamInkLate(streamInkGap(ctx.sinceInk)) : 1);
  return ink.pack(queue, currentDomain, { cusps, least, late });
}

/** The step's ink, in one draw over the tiles that it falls on. */
function layInk(ctx, inkP, queue, cusps) {
  const { gl, ink, currentDomain, DYE_RES, perfHooks } = ctx, n = packInk(ctx, queue, cusps);
  if (!n) return;
  const ribbon = queue.some((pkt) => pkt?.stream) ? wornPrograms(ctx)?.ribbon : null, { prog, u } = ribbon || inkP;
  const side = ctx.texSide(DYE_RES);
  gl.useProgram(prog);
  gl.uniform1i(u.uRes, side);
  if (u.uFoldDye != null) gl.uniform1i(u.uFoldDye, ctx.foldDyeFbo.attach(0));
  if (u.uWallCount != null) gl.uniform1i(u.uWallCount, Math.min(MAX_FLUID_WALLS, currentDomain.walls ? currentDomain.walls.length : 0));
  ctx.setDomainModeUniforms(u);
  if (ribbon) bindStreamInk(gl, u, ctx.carrier(), 1, ctx.sinceInk, streamInkRate(queue)); else tellInkWay(ctx, u, 1, queue);
  ctx.sinceInk = 0;
  ctx.syncViewport(side, side);
  for (let i = 0; i < n; i++) {
    ink.upload(i);
    ink.tellCopies(u, i);
    drawInkTiles(gl, ctx.dyeFbo.read.fbo, side, ctx.usedRows(DYE_RES));
    if (perfHooks && typeof perfHooks.addCount === 'function') perfHooks.addCount('fboPasses', 1);
  }
  ctx.setLastWritten(ctx.dyeFbo.read.fbo, ctx.simIsFloat);
}

// ---- many packets to a pass: the block of the batch (ctx.splatUboBuf) is packed, and laid when it is full and at the end

const OFF_V = MAX_BATCH_COPIES * 4, OFF_COL = MAX_BATCH_COPIES * 8, OFF_RNG = OFF_COL + MAX_BATCH_JETS * 4;

function packBatchJetHeader(buf, jetIdx, color, kind, startIdx, copyCount, radius, dyeRadius) {
  const j4 = jetIdx * 4;
  buf[OFF_COL + j4] = color[0];
  buf[OFF_COL + j4 + 1] = color[1];
  buf[OFF_COL + j4 + 2] = color[2];
  buf[OFF_COL + j4 + 3] = kind;
  buf[OFF_RNG + j4] = startIdx;
  buf[OFF_RNG + j4 + 1] = copyCount;
  buf[OFF_RNG + j4 + 2] = radius;
  buf[OFF_RNG + j4 + 3] = dyeRadius;
}

/** The copy `cp` of a packet on the hyperbolic plane as the block's n-th, at its place q and pushed by (vx, vy). */
function packCopyH(buf, n, cp, q, vx, vy, radius, dyeRadius) {
  const o4 = n * 4;
  buf[o4] = q[0];
  buf[o4 + 1] = q[1];
  buf[o4 + 2] = q[2];
  buf[o4 + 3] = radius;
  buf[OFF_V + o4] = vx;
  buf[OFF_V + o4 + 1] = vy;
  buf[OFF_V + o4 + 2] = dyeRadius;
  // (a colour symmetry: the permutation of the inks this copy lays its ink under, color-sym.js; 0 is none)
  buf[OFF_V + o4 + 3] = cp.c || 0;
}

// Which copies of the block are on which sheet, on a piece that has any (fluid-sheets.js): there it is packed sheet by sheet, and a texel asks those of its own.
const range = sheetRange();
const sheetsToPack = (domain) => domain.colorSym?.sheets || 1;
const isOn = (cp, sheet) => (cp.s || 0) === sheet;

/** One pass of the block; `pushed`: how many of its copies push (the ink's pass is not told that, but the queue that the block is of, `queue`, and whether by what each nozzle is longer than wide stands in the place of its push, `longs`). */
function runBatch(ctx, { prog, u }, field, foldLoc, foldFbo, res, fuseSync, jetCount, pushed = -1, queue = null, longs = false) {
  const { gl } = ctx;
  gl.useProgram(prog);
  gl.uniform1i(u.uTarget, field.read.attach(0));
  gl.uniform1i(foldLoc, foldFbo.attach(1));
  gl.uniform1i(u.uRes, ctx.texSide(res));
  if (pushed >= 0) gl.uniform1i(u.uBatchCount, pushed);
  gl.uniform1i(u.uJetCount, jetCount);
  gl.uniform1i(u.uFuseSync, fuseSync ? 1 : 0);
  if (u.uSheetFrom != null && ctx.across > 1) gl.uniform1iv(u.uSheetFrom, range.from);
  ctx.setDomainModeUniforms(u);
  if (queue) tellInkWay(ctx, u, 2, queue);
  if (u.uInkLongs != null) gl.uniform1i(u.uInkLongs, longs ? 1 : 0);
  blitSwap(ctx, field, res);
}

/** Lay the block as it is packed: a pass for the ink that is not laid in tiles, and one for the push of its first `copyCount` copies. */
function layBlock(ctx, how, jetCount, copyCount, hasPush) {
  if (jetCount <= 0) return;
  const { gl, splatUbo } = ctx;
  gl.bindBuffer(gl.UNIFORM_BUFFER, splatUbo);
  gl.bufferSubData(gl.UNIFORM_BUFFER, 0, ctx.splatUboBuf);
  gl.bindBufferBase(gl.UNIFORM_BUFFER, 1, splatUbo);
  gl.bindBuffer(gl.UNIFORM_BUFFER, null);
  // (the ink first: it asks for the flow that has carried it until now, before this step's pushes)
  if (!how.inkP && !how.velOnly && !how.rests) {
    const p = ctx.batchSplatDyeP;
    runBatch(ctx, p, ctx.dyeFbo, p.u.uFoldDye, ctx.foldDyeFbo, ctx.DYE_RES, how.fuseSync, jetCount, -1, how.queue, how.dyeOnly);
  }
  if (hasPush && !how.dyeOnly) {
    const p = ctx.batchSplatVelP;
    runBatch(ctx, p, ctx.velFbo, p.u.uFoldSim, ctx.foldSimFbo, ctx.SIM_RES, how.fuseSync, jetCount, copyCount);
  }
}

/** On a flat piece: a packet's copies are its images under the piece's own turns and mirrors. */
function batchE(ctx, queue, how) {
  const { currentDomain, splatUboBuf } = ctx, { inkP, dyeOnly } = how;
  const syms = Array.isArray(currentDomain.syms) && currentDomain.syms.length > 0 ? currentDomain.syms : DEFAULT_E_SYMS;
  const symCount = Math.min(12, syms.length);
  const isFrieze = !!currentDomain.frieze;
  let jetCount = 0, copyCount = 0;
  // Trailing wells add zero velocity. Keep their dye ranges and the original
  // order of every copy, but stop the velocity loop after the last push.
  let velocityCount = 0;
  for (let qIdx = 0; qIdx < queue.length; qIdx++) {
    const pkt = queue[qIdx];
    if (!pkt || pkt.kind !== 'E') continue;
    if (inkP && (dyeOnly || pkt.inkOnly)) continue;
    if (copyCount + symCount > MAX_BATCH_COPIES || (!inkP && jetCount >= MAX_BATCH_JETS)) {
      layBlock(ctx, how, inkP ? 1 : jetCount, velocityCount, velocityCount > 0);
      jetCount = copyCount = velocityCount = 0;
    }
    const push = !pkt.inkOnly;
    const radius = radiusOf(pkt, currentDomain);
    const dyeRadius = pkt.dyeRadius || radius;
    const uv = (dyeOnly && pkt.inkUv) || pkt.uv || [0.5, 0.5];
    // (a block for the ink alone has no pushes: runBatch)
    const v = (dyeOnly ? pkt.inkLong : push && pkt.v) || null;
    const startIdx = copyCount;
    for (let k = 0; k < symCount; k++) {
      const s = syms[k];
      let uvx = s.M[0] * uv[0] + s.M[1] * uv[1] + s.t[0];
      let uvy = s.M[2] * uv[0] + s.M[3] * uv[1] + s.t[1];
      uvx -= Math.floor(uvx);
      if (!isFrieze) uvy -= Math.floor(uvy);
      const vx = v ? (s.A[0] * v[0] + s.A[1] * v[1]) : 0;
      const vy = v ? (s.A[2] * v[0] + s.A[3] * v[1]) : 0;
      const o4 = copyCount * 4;
      splatUboBuf[o4] = uvx;
      splatUboBuf[o4 + 1] = uvy;
      splatUboBuf[o4 + 2] = radius;
      splatUboBuf[o4 + 3] = dyeRadius;
      splatUboBuf[OFF_V + o4] = vx;
      splatUboBuf[OFF_V + o4 + 1] = vy;
      splatUboBuf[OFF_V + o4 + 2] = 0;
      splatUboBuf[OFF_V + o4 + 3] = 0;
      copyCount++;
    }
    if (push) velocityCount = copyCount;
    packBatchJetHeader(splatUboBuf, jetCount, pkt.color || COLOR, inkKind(pkt), startIdx, copyCount, radius, dyeRadius);
    jetCount++;
  }
  layBlock(ctx, how, inkP ? 1 : jetCount, velocityCount, velocityCount > 0);
}

/** On the hyperbolic plane, the ink laid in tiles: the push alone, of the copies that reach the piece. */
function batchPushH(ctx, queue, how, cusps) {
  const { currentDomain, splatUboBuf } = ctx, sheets = sheetsToPack(currentDomain);
  const leastPush = leastRadiusH(currentDomain, ctx.domHx + ctx.domHy, ctx.SIM_RES, 1.15);
  let copyCount = 0;
  range.begin(0);
  for (let sheet = 0; sheet < sheets; sheet++) {
    for (let qIdx = 0; qIdx < queue.length; qIdx++) {
      const pkt = queue[qIdx];
      if (!pkt || pkt.kind !== currentDomain.kind) continue;
      const copies = pkt.copies || [];
      const count = Math.min(MAX_SPLAT_COPIES, copies.length);
      if (count === 0 || pkt.inkOnly) continue;
      const radius = radiusOf(pkt, currentDomain);
      const dyeRadius = pkt.dyeRadius || radius;
      if (cusps && isPureCuspWell(pkt, cusps, count, dyeRadius)) continue;
      // (a copy whose push does not reach the piece is left out: the texels past the walls are read where they come home)
      const reach = reachSinh(Math.max(radius, leastPush));
      for (let i = 0; i < count; i++) {
        const cp = copies[i];
        if (!isOn(cp, sheet) || !nearPiece(currentDomain.walls, cp.q, reach)) continue;
        if (copyCount >= MAX_BATCH_COPIES) {
          range.end(sheet, copyCount);
          layBlock(ctx, how, 1, copyCount, true);
          copyCount = 0;
          range.begin(sheet);
        }
        packCopyH(splatUboBuf, copyCount++, cp, cp.q, cp.v[0], cp.v[1], radius, dyeRadius);
      }
    }
    range.end(sheet, copyCount);
  }
  if (copyCount > 0) layBlock(ctx, how, 1, copyCount, true);
}

/** The same with its ink in the passes too: every packet with a range of its own in the block. */
function batchH(ctx, queue, how, cusps) {
  const { currentDomain, splatUboBuf } = ctx, { dyeOnly } = how, sheets = sheetsToPack(currentDomain);
  let jetCount = 0, copyCount = 0, hasPush = false;
  range.begin(0);
  for (let sheet = 0; sheet < sheets; sheet++) {
    for (let qIdx = 0; qIdx < queue.length; qIdx++) {
      const pkt = queue[qIdx];
      if (!pkt || pkt.kind !== currentDomain.kind) continue;
      const copies = pkt.copies || [];
      const count = Math.min(MAX_SPLAT_COPIES, copies.length);
      if (count === 0) continue;
      const push = !pkt.inkOnly, pushes = push && !dyeOnly;
      const radius = radiusOf(pkt, currentDomain);
      const dyeRadius = pkt.dyeRadius || radius;
      if (cusps && isPureCuspWell(pkt, cusps, count, dyeRadius)) continue;
      if (jetCount >= MAX_BATCH_JETS || copyCount + count > MAX_BATCH_COPIES) {
        range.end(sheet, copyCount);
        layBlock(ctx, how, jetCount, copyCount, hasPush);
        jetCount = 0;
        copyCount = 0;
        hasPush = false;
        range.begin(sheet);
      }
      if (pushes) hasPush = true;
      const startIdx = copyCount;
      for (let i = 0; i < count; i++) {
        const cp = copies[i], v = dyeOnly ? cp.long || ROUND : pushes ? cp.v : ROUND;
        if (!isOn(cp, sheet)) continue;
        packCopyH(splatUboBuf, copyCount++, cp, (dyeOnly && cp.ink) || cp.q, v[0], v[1], radius, dyeRadius);
      }
      if (copyCount === startIdx) continue;
      packBatchJetHeader(splatUboBuf, jetCount, pkt.color || COLOR, inkKind(pkt), startIdx, copyCount, radius, dyeRadius);
      jetCount++;
    }
    range.end(sheet, copyCount);
  }
  layBlock(ctx, how, jetCount, copyCount, hasPush);
}

/** (`rests`: the pushes are laid as ever, and none of the ink, which nobody sees: fluid-gl-film.js, inkRests) */
export function applySplatBatch(ctx, queue, fuseSync, dyeOnly = false, velOnly = false, rests = false) {
  const { currentDomain, cuspGL } = ctx;
  if (!currentDomain || !queue || queue.length === 0) return;
  // (with the ink in tiles the passes are the push alone, and only what pushes is in them)
  const inkP = !velOnly && fuseSync && inkTilesOn() && typeof ctx.ensureInkP === 'function' ? ctx.ensureInkP(currentDomain.kind) : null;
  ctx.inkLaid = !!inkP;
  const how = { inkP, fuseSync, dyeOnly, velOnly, rests, queue }, isE = currentDomain.kind === 'E';
  const cusps = !isE && cuspGL && cuspGL.count() > 0 && Array.isArray(currentDomain.cusps) ? currentDomain.cusps : null;
  // (the ink before the push, though neither reads the other: in the second step of a frame its picture is the one that the step before
  // has just written, and is laid on in that same pass; after the push a card that draws by tiles would store it and load it again)
  if (rests) ctx.sinceInk = 0; else if (inkP) layInk(ctx, inkP, queue, cusps);
  const lay = (way) => { if (isE) batchE(ctx, queue, way); else if (inkP) batchPushH(ctx, queue, way, cusps); else batchH(ctx, queue, way, cusps); };
  // (a block has one place for a copy: the ink that is laid elsewhere than the push has blocks of its own)
  if (!inkP && !dyeOnly && !velOnly && queue.some(isInkApart)) { lay({ ...how, dyeOnly: true }); lay({ ...how, velOnly: true }); } else lay(how);
}
