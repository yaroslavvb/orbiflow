// fluid-riemann-sheet-gl.js — the sheet of a turning Riemann sphere on the card: its four programs and its two targets,
// and how a frame's moments are read from it (riemann-sheet.js has the geometry, fluid-shaders-chart-shut.js the shaders).

import { defineFlag } from './flags.js';
import { deleteFbo, isTargetWhole } from './gl-utils.js';
import { theLine } from './card-line.js';
import { sheetMargin, sheetZMin, sheetSpanUp, sheetReach, sheetSeen, sheetLayout, sheetShutterTaps, SHEET_MAX_TURN, SHEET_MIN_RADIUS_PX } from './riemann-sheet.js';
import { ballOf, turnFrom, turnPx, turnWay } from './ball-near.js';
import { readMaxTexSize } from './device-profile.js';
import { beginScaledOut, finishScaledOut } from './fluid-display-chart-shut.js';
import { countPasses } from './fluid-display-metrics.js';

defineFlag('fluid.riemannSheet', true, { desc: 'On Riemann\'s sphere of a flat pattern, expose a frame in which the sphere alone turned or grew from one sharp picture of it (a sheet) and not by folding every moment into the piece' });

/**
 * The sheet: its four programs, and its targets where they are made. null while the card is still at one of the four: the one
 * pass has the frames until then.
 */
export function ensureRiemannSheetP(ctx) {
  const have = ctx.riemannSheet, bake = ctx.lateProgram('chart.bake');
  if (have && have.bake === bake) return have;
  const read = ctx.lateProgram('chart.read'), span = ctx.lateProgram('chart.span'), sum = ctx.lateProgram('chart.sum');
  // (a context that came back has programs of its own, and none of the pictures of before)
  return (ctx.riemannSheet = bake && read && span && sum ? { bake, read, span, sum, fbo: null, fbo2: null, whole: false, maxSide: 0, noW: 0, noH: 0 } : null);
}

// The sheets themselves: two targets, the picture's size and two margins each way (riemann-sheet.js, sheetMargin; a
// frame lays the picture in them so that the room is where its moments come from), kept while they are large enough:
// the sharp picture's, and the short exposures' of a frame laid in two passes. A frame at rest makes them, so that
// nothing is made under a hand, and makes smaller ones where the picture has shrunk. One is made in a frame, for each is
// larger than the picture, and in the next the card is asked whether it has them. (One that is out of memory says so nowhere
// else. Asked in the frame that made them, it answered when it was through with that.) Without asyncCompile all of it is done
// at once, as its programs are. They take light where the card renders to an sRGB target (eight bits then hold the dark
// ground's light), and the colour as shown where it does not.
// Gives the sharp picture's once both are there. `out`: what the frame is painted into, which is bound again after either.
function ensureRiemannSheetFbo(ctx, item, wPx, hPx, out, atRest) {
  const gl = ctx.gl;
  if (!item.maxSide) item.maxSide = readMaxTexSize(gl) || 2048;
  const margin = sheetMargin(wPx, hPx, item.maxSide);
  if (!margin) return null;
  const needW = wPx + 2 * margin, needH = hPx + 2 * margin, have = item.fbo;
  const fits = have && have.w >= needW && have.h >= needH && !(atRest && have.w * have.h > 1.5 * needW * needH);
  if (fits && item.whole) return have;
  // (a size the card refused is not asked for again, frame after frame)
  if (item.noW === needW && item.noH === needH) return null;
  if (!fits) {
    releaseRiemannSheetFbos(gl, item);
    item.fbo = makeSheetFbo(ctx, needW, needH);
  } else if (!item.fbo2) item.fbo2 = makeSheetFbo(ctx, have.w, have.h);
  else if (!ctx.asyncCompile) seeWhole(gl, item, needW, needH);
  else if (item.asked !== item.fbo2) { item.asked = item.fbo2; theLine.early(() => { if (item.asked && item.asked === item.fbo2) seeWhole(gl, item, needW, needH); }); }     // (a question: as the next picture begins, card-line.js)
  if (!ctx.asyncCompile && item.fbo && !item.whole) return ensureRiemannSheetFbo(ctx, item, wPx, hPx, out, atRest);
  gl.bindFramebuffer(gl.FRAMEBUFFER, out); ctx.setVp(0, 0); ctx.syncViewport(wPx, hPx);
  return item.whole ? item.fbo : null;
}
function makeSheetFbo(ctx, w, h) {
  const { gl } = ctx, srgb = !!ctx.srgbFboCap, f = ctx.createFbo(w, h, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
  f.srgb = srgb;
  return f;
}
/** Has the card the room for the two? Else they go, and that size is not asked for again. */
function seeWhole(gl, item, needW, needH) {
  const isWhole = (f) => { gl.bindFramebuffer(gl.FRAMEBUFFER, f.fbo); return isTargetWhole(gl); };
  if (isWhole(item.fbo) && isWhole(item.fbo2)) { item.whole = true; item.noW = item.noH = 0; } else { releaseRiemannSheetFbos(gl, item); item.noW = needW; item.noH = needH; }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}
function releaseRiemannSheetFbos(gl, item) {
  if (item.fbo) { deleteFbo(gl, item.fbo); item.fbo = null; }
  if (item.fbo2) { deleteFbo(gl, item.fbo2); item.fbo2 = null; }
  item.whole = false; item.asked = null;
}
/** Another chart has no use for them. */
export function releaseRiemannSheet(ctx) {
  if (ctx.riemannSheet) releaseRiemannSheetFbos(ctx.gl, ctx.riemannSheet);
}
/** At rest: the sheets are made, and those of a picture that has changed its size are made again, now and not under the next hand. */
export const refitRiemannSheets = (ctx, frame, F, sheetP) => { ensureRiemannSheetFbo(ctx, sheetP, frame.wPx, frame.hPx, F.mainOutFbo, true); };

const sheetShutterTapsOut = { cTaps: 0, cNoJit: false, n1: 0, n: 0, nodes: 0, few: 0, soft: 0, reads: 0 };
const sheetReachOut = [0, 0, 0, 0];
const sheetGrowOut = [0, 0, 0, 0];
const sheetSeenOut = [0, 0, 0, 0, 0, 0];
/** No turn. */
const STANDS = Object.freeze([0, 0, 0]);

// Look back along rays from the zoom pivot. For an expanding disc, the source
// may be outside the screen but never beyond the disc itself; for a shrinking
// off-screen pivot, pixels can still be pulled past the edge toward it.
function zoomReach(d, cx, cy, radius, w, h, kx, ky, out, px, py) {
  const x0 = Math.max(0, cx - radius), x1 = Math.min(w, cx + radius);
  const y0 = Math.max(0, cy - radius), y1 = Math.min(h, cy + radius);
  const g = Math.expm1(d);
  if (g >= 0) {
    out[0] = kx * Math.max(0, px - x0) * g;
    out[1] = kx * Math.max(0, x1 - px) * g;
    out[2] = ky * Math.max(0, y1 - py) * g;
    out[3] = ky * Math.max(0, py - y0) * g;
  } else {
    const sg = -g, keep = 1 - sg;
    out[0] = kx * Math.max(0, -(x0 * keep + px * sg));
    out[1] = kx * Math.max(0, x1 * keep + px * sg - w);
    out[2] = ky * Math.max(0, y1 * keep + py * sg - h);
    out[3] = ky * Math.max(0, -(y0 * keep + py * sg));
  }
  return out;
}
const sheetLayoutOut = { ox: 0, oy: 0, x0: 0, y0: 0, w: 0, h: 0, ax0: 0, ay0: 0, aw: 0, ah: 0, cu: 0, cv: 0, ku: 0, kv: 0, ulo: 0, vlo: 0, uhi: 0, vhi: 0, aulo: 0, avlo: 0, auhi: 0, avhi: 0 };

// ---- a frame from the sheet

// How the sphere went over the step, written again at each frame that asks for a sheet: a zoom about a point (radial, its
// log; px, py the point in the picture), a turn (its axis as long as its angle), or both at once, as two fingers make them;
// the part of either from one moment to the next (part), and its log and its angle over the whole exposure (grown,
// turned); in two passes or in one; and the size of the sphere.
const T = { radial: 0, px: 0, py: 0, turn: STANDS, kx: 1, ky: 1, rCss: 0, two: false, part: 0, grown: 0, turned: 0, canSheet: false };

function turnOfFrame(frame, S) {
  const { W, H, wPx, hPx, Rpx, Ge, before, nTaps } = frame;
  const { fbOpenE, openAll, chartTravelPx, cReachPx, cTaps } = S;
  const kx = wPx / W, ky = hPx / H, rCss = Ge.Rpx || Rpx, radial = before.zoomLogDelta || 0;
  // (beside a zoom a turn of a hundredth of a pixel is none)
  const went = turnFrom(before.riemannView, Ge.riemannView), th = Math.hypot(...went), turns = !radial || th * rCss * kx >= 0.01;
  // (the sheet's own count, beside the one pass's for this frame, which is the plan's by device and level. In
  //  one pass the moments share the whole exposure. In two a step of the picture is sN strides of sN1 moments,
  //  and the exposure the strides that carry light and one more: riemann-sheet.js, sheetSpanWeights)
  const { cTaps: sTaps, n1: sN1, n: sN, nodes: sNodes } = sheetShutterTaps(cReachPx, chartTravelPx, nTaps, cTaps, sheetShutterTapsOut);
  const two = sNodes > 0;
  const part = two ? fbOpenE / (sN * sN1) : openAll / sTaps;
  const open = two ? part * sN1 * (sNodes + 1) : openAll;
  T.radial = radial; T.px = Ge.cx - (radial ? before.zoomOffsetX || 0 : 0); T.py = Ge.cy - (radial ? before.zoomOffsetY || 0 : 0); T.turn = turns ? went : STANDS;
  T.kx = kx; T.ky = ky; T.rCss = rCss; T.two = two; T.part = part; T.grown = radial * open; T.turned = turns ? th * open : 0;
  T.canSheet = Math.max(Math.abs(T.grown), T.turned) <= SHEET_MAX_TURN && rCss * kx >= SHEET_MIN_RADIUS_PX;
}

// Where a picture of wPx x hPx of its own pixels, kx and ky to a CSS pixel, lies in the sheet: null where it does not fit.
function layOutSheet(frame, sheet, kx, ky, wPx, hPx) {
  const { W, H, Ge } = frame;
  const { radial, px, py, turn, rCss, two, part, grown, turned } = T;
  const th = Math.hypot(...turn), axis = th > 0 ? turn.map((v) => v / th) : [0, 0, 1], seen = sheetSeen(Ge.cx, Ge.cy, rCss, W, H, sheetSeenOut);
  // (how far from its pixel a moment of this exposure can stand, towards each side: a drag reaches to one; and
  //  how far from its middle a moment of a short exposure stands, either way. By the zoom, and by the turn after it)
  const reach = zoomReach(grown, Ge.cx, Ge.cy, rCss, W, H, kx, ky, sheetReachOut, px, py), byTurn = sheetReach(axis, turned, rCss * kx, rCss * ky, sheetGrowOut, seen);
  for (let i = 0; i < 4; i++) reach[i] += byTurn[i];
  const halfSpan = (by) => (sheetShutterTapsOut.n1 - 1) * Math.abs(part * by);
  const far = Math.max(kx, ky) * Math.min(rCss + Math.hypot(Ge.cx - px, Ge.cy - py), Math.hypot(Math.max(Math.abs(px), Math.abs(W - px)), Math.max(Math.abs(py), Math.abs(H - py))));
  const grow = !two ? 0 : 1 + (far + Math.max(...reach)) * Math.expm1(halfSpan(radial)) + Math.max(...sheetReach(axis, halfSpan(th), rCss * kx, rCss * ky, sheetGrowOut, seen));
  // (the reader's places are the ball's own, CSS px from its anchor: ball-near.js)
  const [ax, ay] = ballOf(Ge).at;
  return sheetLayout(wPx, hPx, Ge.cx * kx, (H - Ge.cy) * ky, rCss * kx, rCss * ky, reach, grow, sheet.w, sheet.h, [ax * kx, (H - ay) * ky, kx, ky], sheetLayoutOut);
}

// The frame's passes: the sharp picture into the sheet, its short exposures into the second one where the frame is laid in
// two, and the frame from them.
function drawFromSheet(ctx, S, sheetP, sheet, L, rMin, bindShut) {
  const gl = ctx.gl;
  const { cSoft, openAll } = S;
  const { radial, turn, two, part, rCss } = T;
  // (the way of so many moments: a zoom's by how much larger, a turn's as a matrix; less the place itself)
  const wayOf = (steps) => { const by = Math.expm1(steps * part * radial); return radial ? [by, 0, 0, 0, by, 0, 0, 0, 0] : turnWay(turn, steps * part, rCss); };
  const { cTaps: sTaps, cNoJit: sNoJit, n1: sN1, n: sN, nodes: sNodes, few: sFew, soft: sSoft } = sheetShutterTapsOut;
  const zMin = sheetZMin(rMin);
  // (what each of the four is told of the sheet and of the turn)
  const bindSheet = (P, taps, noJit) => {
    const u = bindShut(P, taps, openAll, cSoft, noJit);
    if (u.uSheet != null) gl.uniform1i(u.uSheet, sheet.attach(2));
    if (u.uSheetMap != null) gl.uniform4f(u.uSheetMap, L.cu, L.cv, L.ku, L.kv);
    if (u.uSheetBox != null) gl.uniform4f(u.uSheetBox, L.ulo, L.vlo, L.uhi, L.vhi);
    if (u.uSheetZMin != null) gl.uniform1f(u.uSheetZMin, zMin);
    if (u.uSheetLinear != null) gl.uniform1f(u.uSheetLinear, sheet.srgb ? 1.0 : 0.0);
    if (u.uBallTurn != null) gl.uniform3f(u.uBallTurn, ...turnPx(turn, part, rCss));
    if (u.uSheetStepLog != null) gl.uniform1f(u.uSheetStepLog, part * radial);
    if (u.uSheetStep != null) gl.uniformMatrix3fv(u.uSheetStep, false, wayOf(1));
    if (u.uSheetOff != null) gl.uniform2f(u.uSheetOff, L.ox, L.oy);
    if (u.uSheetMid != null) gl.uniform1f(u.uSheetMid, T.turned > 0 ? (0.5 * openAll) / part : 0);
    if (u.uSpanN != null) gl.uniform1i(u.uSpanN, Math.max(1, sN1));
    return u;
  };
  const drawBox = (x, y, w, h) => {
    gl.enable(gl.SCISSOR_TEST);
    try { gl.scissor(x, y, w, h); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    finally { gl.disable(gl.SCISSOR_TEST); }
  };
  // the sharp picture
  gl.bindFramebuffer(gl.FRAMEBUFFER, sheet.fbo);
  ctx.syncViewport(sheet.w, sheet.h);
  bindSheet(sheetP.bake, 1, true);
  drawBox(L.x0, L.y0, L.w, L.h);
  // the short exposures of a frame laid in two passes
  if (two) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, sheetP.fbo2.fbo);
    const su = bindSheet(sheetP.span, 1, true);
    if (su.uSheetRim != null) gl.uniform1f(su.uSheetRim, sheetSpanUp(rMin));
    drawBox(L.ax0, L.ay0, L.aw, L.ah);
  }
  countPasses(ctx, two ? 2 : 1);
  gl.bindFramebuffer(gl.FRAMEBUFFER, S.shutOutFbo);
  ctx.syncViewport(S.outW, S.outH);
  // the frame
  if (two) {
    const mu = bindSheet(sheetP.sum, Math.max(1, sNodes), sNoJit);
    if (mu.uSpan != null) gl.uniform1i(mu.uSpan, sheetP.fbo2.attach(3));
    if (mu.uSpanBox != null) gl.uniform4f(mu.uSpanBox, L.aulo, L.avlo, L.auhi, L.avhi);
    if (mu.uSpanSteps != null) gl.uniform2f(mu.uSpanSteps, Math.max(1, sN), sSoft * Math.max(1, sN));
    if (mu.uSpanFew != null) gl.uniform1i(mu.uSpanFew, sFew);
    if (mu.uSpanStride != null) gl.uniformMatrix3fv(mu.uSpanStride, false, wayOf(Math.max(1, sN1)));
  } else bindSheet(sheetP.read, sTaps, sNoJit);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

/**
 * Where the sphere turned, or grew about a point, or both, and the plane under it stood, the frame's sharp picture is painted once, as
 * the screen shows it and as far past the screen's sides as the frame reaches, and the moments are read from it along the
 * turn, in one pass or in two. `S` is the exposure, `bindShut` its binding (fluid-display-chart-shut.js). Gives whether the
 * frame is drawn.
 */
export function drawRiemannSheet(ctx, frame, F, S, sheetP, bindShut) {
  const { W, H, wPx, hPx } = frame;
  const { fastRiem, fbOpenE, cSoft, openAll, chartTravelPx } = S;
  turnOfFrame(frame, S);
  const { canSheet, two, kx, ky, rCss } = T;
  const sheet = canSheet ? ensureRiemannSheetFbo(ctx, sheetP, wPx, hPx, S.shutOutFbo, false) : null;
  let L = sheet ? layOutSheet(frame, sheet, kx, ky, wPx, hPx) : null;
  if (!L) return false;
  let rMin = rCss * Math.min(kx, ky);
  if (fastRiem) {
    beginScaledOut(ctx, frame, F, S, 0.5);
    const fkx = S.outW / W, fky = S.outH / H;
    L = layOutSheet(frame, sheet, fkx, fky, S.outW, S.outH);
    rMin = rCss * Math.min(fkx, fky);
  }
  drawFromSheet(ctx, S, sheetP, sheet, L, rMin, bindShut);
  if (fastRiem) finishScaledOut(ctx, frame, F, S);
  // (what the meter is told: the moments of one step, and the exposure's length in steps, which is the
  //  rule's in two passes too: the soft end's last stride takes the part of a stride that is left of it.
  //  `reads` is what a pixel of the frame costs, `sheet` the texels painted)
  const { cTaps: sTaps, cNoJit: sNoJit, n1: sN1, n: sN, nodes: sNodes, soft: sSoft } = sheetShutterTapsOut;
  ctx.lastFlowTaps = two
    ? { n1: sN1, n2: sNodes, total: sTaps, effective: sN * sN1, passes: 2, jitter: !sNoJit, tentTravel: chartTravelPx, steps: 1 + sSoft, coveredSteps: fbOpenE * (1 + sSoft), sheet: L.w * L.h, reads: 2 * sN1 - 1 + sNodes }
    : { n1: sTaps, n2: 0, total: sTaps, effective: Math.floor(sTaps / (1 + cSoft) + 1e-9), passes: 1, jitter: !sNoJit, tentTravel: chartTravelPx, steps: 1 + cSoft, coveredSteps: openAll, sheet: L.w * L.h, reads: sTaps };
  return true;
}
