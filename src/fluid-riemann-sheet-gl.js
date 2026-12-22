// fluid-riemann-sheet-gl.js — the sheet of a turning Riemann sphere on the card: its four programs and its two targets,
// and how a frame's moments are read from it (riemann-sheet.js has the geometry, fluid-shaders-chart-shut.js the shaders).

import { defineFlag } from './flags.js';
import { DISPLAY_VS } from './fluid-shaders-display.js';
import { stageProgramSpec, finalizeStagedProgram, cleanupStagedPrograms, deleteFbo } from './gl-utils.js';
import { turnAbout, sheetTurn, sheetMargin, sheetZMin, sheetSpanRim, sheetReach, sheetLayout, sheetShutterTaps, SHEET_MAX_TURN, SHEET_MIN_RADIUS_PX } from './riemann-sheet.js';
import { readMaxTexSize } from './device-profile.js';
import { E_RIEM_SHEET_FS, E_RIEM_READ_FS, E_RIEM_SPAN_FS, E_RIEM_SUM_FS } from './fluid-shaders-chart-shut.js';
import { beginScaledOut, finishScaledOut, drawClipped } from './fluid-display-chart-shut.js';
import { countPasses } from './fluid-display-metrics.js';

defineFlag('fluid.riemannSheet', true, { desc: 'On Riemann\'s sphere of a flat pattern, expose a frame in which only the sphere turned from one sharp picture of it (a sheet) and not by folding every moment into the piece' });

// The sheet's four programs, by the display program as the one pass's is. They are compiled as the chart opens and
// handed over only when all are linked: a frame never waits for them, the one pass has it until then.
const riemannSheetCache = new WeakMap();
const RIEM_SHEET_PROGRAMS = [['bake', E_RIEM_SHEET_FS], ['read', E_RIEM_READ_FS], ['span', E_RIEM_SPAN_FS], ['sum', E_RIEM_SUM_FS]];
export function ensureRiemannSheetP(gl, display) {
  let item = riemannSheetCache.get(display);
  if (item === null || item?.bake) return item;
  try {
    if (!item) {
      const ready = gl.getExtension('KHR_parallel_shader_compile')?.COMPLETION_STATUS_KHR;
      item = { stages: RIEM_SHEET_PROGRAMS.map(([, fs]) => stageProgramSpec(gl, [DISPLAY_VS, fs, false])), ready };
      riemannSheetCache.set(display, item);
      return null;
    }
    if (item.ready != null && !item.stages.every((st) => gl.getProgramParameter(st.prog, item.ready))) return null;
    const made = { drawn: false, fbo: null, fbo2: null, maxSide: 0, noW: 0, noH: 0 };
    RIEM_SHEET_PROGRAMS.forEach(([name], i) => { made[name] = finalizeStagedProgram(gl, item.stages[i]); });
    riemannSheetCache.set(display, made);
    return made;
  } catch {
    if (item?.stages) cleanupStagedPrograms(gl, item.stages);
    riemannSheetCache.set(display, null);
    return null;
  }
}
// The sheets themselves: two targets, the picture's size and two margins each way (riemann-sheet.js, sheetMargin; a
// frame lays the picture in them so that the room is where its moments come from), kept while they are large enough: the sharp picture's, and the short exposures' of a frame laid in two passes. A
// frame at rest makes them, so that nothing is made under a hand, and makes smaller ones where the picture has shrunk.
// They take light where the card renders to an sRGB target (eight bits then hold the dark ground's light), and the
// colour as shown where it does not.
function ensureRiemannSheetFbo(ctx, item, wPx, hPx, atRest) {
  const gl = ctx.gl;
  if (!item.maxSide) item.maxSide = readMaxTexSize(gl) || 2048;
  const margin = sheetMargin(wPx, hPx, item.maxSide);
  if (!margin) return null;
  const needW = wPx + 2 * margin, needH = hPx + 2 * margin, have = item.fbo;
  if (have && item.fbo2 && have.w >= needW && have.h >= needH && !(atRest && have.w * have.h > 1.5 * needW * needH)) return have;
  // (a size the card refused is not asked for again, frame after frame)
  if (item.noW === needW && item.noH === needH) return null;
  releaseRiemannSheetFbos(gl, item);
  const make = () => {
    let fbo = null, srgb = item.noSrgb !== true;
    for (let turn = 0; turn < 2 && !fbo; turn++) {
      const f = ctx.createFbo(needW, needH, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f.fbo);
      const whole = typeof gl.checkFramebufferStatus !== 'function' || gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (whole) fbo = f;
      else { deleteFbo(gl, f); if (!srgb) break; srgb = false; item.noSrgb = true; }
    }
    if (fbo) fbo.srgb = srgb;
    return fbo;
  };
  const a = make(), b = a ? make() : null;
  if (!a || !b || a.srgb !== b.srgb) { deleteFbo(gl, a); deleteFbo(gl, b); item.noW = needW; item.noH = needH; return null; }
  item.noW = item.noH = 0;
  item.fbo = a;
  item.fbo2 = b;
  return a;
}
function releaseRiemannSheetFbos(gl, item) {
  if (item.fbo) { deleteFbo(gl, item.fbo); item.fbo = null; }
  if (item.fbo2) { deleteFbo(gl, item.fbo2); item.fbo2 = null; }
}
// (another chart has no use for them)
export function releaseRiemannSheet(gl, display) {
  const item = riemannSheetCache.get(display);
  if (item && (item.fbo || item.fbo2)) releaseRiemannSheetFbos(gl, item);
}
/** At rest: the sheets of a picture that has changed its size are made again now, and not under the next hand. */
export function refitRiemannSheets(ctx, frame, F, sheetP) {
  const { wPx, hPx } = frame, gl = ctx.gl;
  const had = sheetP.fbo;
  ensureRiemannSheetFbo(ctx, sheetP, wPx, hPx, true);
  if (sheetP.fbo !== had) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, F.mainOutFbo); ctx.setVp(0, 0); ctx.syncViewport(wPx, hPx);
    // (the first sheets this picture could have: the next frame at rest warms the four in them)
    if (!had) sheetP.drawn = false;
  }
}

const sheetTurnOut = { D: new Array(9).fill(0), axis: [0, 0, 1], angle: 0 };
const sheetStepMat = new Array(9).fill(0);
const sheetStrideMat = new Array(9).fill(0);
const sheetShutterTapsOut = { cTaps: 0, cNoJit: false, n1: 0, n: 0, nodes: 0, few: 0, soft: 0, reads: 0 };
const sheetReachOut = [0, 0, 0, 0];
const sheetGrowOut = [0, 0, 0, 0];
function sheetStep(axis, step, radial, out, ox = 0, oy = 0) {
  if (!radial) return turnAbout(axis, step, out);
  const e = Math.exp(step), d = e - 1;
  out.fill(0);
  out[0] = out[4] = e;
  out[6] = ox * d;
  out[7] = oy * d;
  out[8] = 1;
  return out;
}

// Look back along rays from the zoom pivot. For an expanding disc, the source
// may be outside the screen but never beyond the disc itself; for a shrinking
// off-screen pivot, pixels can still be pulled past the edge toward it.
function zoomReach(d, cx, cy, radius, w, h, kx, ky, out, ox = 0, oy = 0) {
  const px = cx - ox, py = cy - oy;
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
// log; ox, oy the point's offset, uOx, uOy the same on the unit sphere) or a turn about sheetTurnOut.axis; the angle from
// one moment to the next (stepAngle) and over the whole exposure; in two passes or in one; and the size of the sphere.
const T = { radial: 0, ox: 0, oy: 0, uOx: 0, uOy: 0, kx: 1, ky: 1, rCss: 0, two: false, stepAngle: 0, whole: 0, canSheet: false };

function turnOfFrame(frame, S) {
  const { W, H, wPx, hPx, Rpx, Ge, before, nTaps } = frame;
  const { warm, fbOpenE, openAll, chartTravelPx, cReachPx, cTaps } = S;
  const th = warm ? 0 : sheetTurn(Ge.riemannView, before.riemannView, sheetTurnOut);
  const radial = warm ? 0 : before.zoomLogDelta || 0;
  const ox = radial ? before.zoomOffsetX || 0 : 0;
  const oy = radial ? before.zoomOffsetY || 0 : 0;
  const kx = wPx / W, ky = hPx / H, rCss = Ge.Rpx || Rpx;
  // (the sheet's own count, beside the one pass's for this frame, which is the plan's by device and level. In
  //  one pass the moments share the whole exposure. In two a step of the picture is sN strides of sN1 moments,
  //  and the exposure the strides that carry light and one more: riemann-sheet.js, sheetSpanWeights)
  const { cTaps: sTaps, n1: sN1, n: sN, nodes: sNodes } = sheetShutterTaps(cReachPx, chartTravelPx, nTaps, cTaps, sheetShutterTapsOut);
  const two = sNodes > 0;
  const stepAngle = (radial || th) * (two ? fbOpenE / (sN * sN1) : openAll / sTaps);
  const whole = two ? stepAngle * sN1 * (sNodes + 1) : (radial || th) * openAll;
  T.radial = radial; T.ox = ox; T.oy = oy; T.uOx = ox / Math.max(1e-6, rCss); T.uOy = -oy / Math.max(1e-6, rCss);
  T.kx = kx; T.ky = ky; T.rCss = rCss; T.two = two; T.stepAngle = stepAngle; T.whole = whole;
  // Rotation and radial scaling do not commute. Mixed steps take
  // the one pass, which evaluates both at each sample.
  T.canSheet = (!radial || th < 1e-8) && Math.abs(whole) <= SHEET_MAX_TURN && rCss * kx >= SHEET_MIN_RADIUS_PX;
}

// Where a picture of wPx x hPx of its own pixels, kx and ky to a CSS pixel, lies in the sheet: null where it does not fit.
function layOutSheet(frame, sheet, kx, ky, wPx, hPx) {
  const { W, H, Ge } = frame;
  const { radial, ox, oy, rCss, two, stepAngle, whole } = T;
  const axis = sheetTurnOut.axis;
  // (how far from its pixel a moment of this exposure can stand, towards each side: a drag reaches to one; and
  //  how far from its middle a moment of a short exposure stands, either way)
  const zoomSpanR = rCss + Math.hypot(ox, oy);
  const reach = radial ? zoomReach(whole, Ge.cx, Ge.cy, rCss, W, H, kx, ky, sheetReachOut, ox, oy)
    : sheetReach(axis, whole, rCss * kx, rCss * ky, sheetReachOut);
  const halfSpan = (sheetShutterTapsOut.n1 - 1) * Math.abs(stepAngle);
  const grow = !two ? 0 : 1 + (radial ? zoomSpanR * Math.max(kx, ky) * Math.expm1(halfSpan)
    : Math.max(...sheetReach(axis, halfSpan, rCss * kx, rCss * ky, sheetGrowOut)));
  return sheetLayout(wPx, hPx, Ge.cx * kx, (H - Ge.cy) * ky, rCss * kx, rCss * ky, reach, grow, sheet.w, sheet.h, sheetLayoutOut);
}

// The frame's passes: the sharp picture into the sheet, its short exposures into the second one where the frame is laid in
// two, and the frame from them. A frame at rest makes every one of the four once, clipped to a pixel.
function drawFromSheet(ctx, frame, S, sheetP, sheet, L, rMin, bindShut) {
  const gl = ctx.gl;
  const { warm, cSoft, openAll } = S;
  const { radial, uOx, uOy, two, stepAngle } = T;
  const axis = sheetTurnOut.axis;
  const { cTaps: sTaps, cNoJit: sNoJit, n1: sN1, n: sN, nodes: sNodes, few: sFew, soft: sSoft } = sheetShutterTapsOut;
  const zMin = sheetZMin(rMin);
  // (what every one of the four is told of the sheet and of the turn)
  const bindSheet = (P, taps, noJit) => {
    const u = bindShut(P, taps, openAll, cSoft, noJit);
    if (u.uSheet != null) gl.uniform1i(u.uSheet, sheet.attach(2));
    if (u.uSheetMap != null) gl.uniform4f(u.uSheetMap, L.cu, L.cv, L.ku, L.kv);
    if (u.uSheetBox != null) gl.uniform4f(u.uSheetBox, L.ulo, L.vlo, L.uhi, L.vhi);
    if (u.uSheetZMin != null) gl.uniform1f(u.uSheetZMin, zMin);
    if (u.uSheetLinear != null) gl.uniform1f(u.uSheetLinear, sheet.srgb ? 1.0 : 0.0);
    if (u.uSheetAxis != null) gl.uniform3f(u.uSheetAxis, axis[0], axis[1], axis[2]);
    if (u.uSheetStepAngle != null) gl.uniform1f(u.uSheetStepAngle, stepAngle);
    if (u.uSheetStep != null) gl.uniformMatrix3fv(u.uSheetStep, false, sheetStep(axis, stepAngle, radial, sheetStepMat, uOx, uOy));
    if (u.uSheetOff != null) gl.uniform2f(u.uSheetOff, L.ox, L.oy);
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
  if (warm) drawClipped(gl); else drawBox(L.x0, L.y0, L.w, L.h);
  // the short exposures of a frame laid in two passes
  if (warm || two) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, sheetP.fbo2.fbo);
    const su = bindSheet(sheetP.span, 1, true);
    if (su.uSheetRim != null) gl.uniform1f(su.uSheetRim, sheetSpanRim(rMin));
    if (warm) drawClipped(gl); else drawBox(L.ax0, L.ay0, L.aw, L.ah);
  }
  countPasses(ctx, two ? 2 : 1);
  gl.bindFramebuffer(gl.FRAMEBUFFER, S.shutOutFbo);
  ctx.syncViewport(S.outW, S.outH);
  // the frame
  if (warm || two) {
    const mu = bindSheet(sheetP.sum, Math.max(1, sNodes), sNoJit);
    if (mu.uSpan != null) gl.uniform1i(mu.uSpan, sheetP.fbo2.attach(3));
    if (mu.uSpanBox != null) gl.uniform4f(mu.uSpanBox, L.aulo, L.avlo, L.auhi, L.avhi);
    if (mu.uSpanSteps != null) gl.uniform2f(mu.uSpanSteps, Math.max(1, sN), sSoft * Math.max(1, sN));
    if (mu.uSpanFew != null) gl.uniform1i(mu.uSpanFew, warm ? 2 : sFew);
    if (mu.uSpanStride != null) gl.uniformMatrix3fv(mu.uSpanStride, false, sheetStep(axis, Math.max(1, sN1) * stepAngle, radial, sheetStrideMat, uOx, uOy));
    if (warm) drawClipped(gl); else gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  if (warm || !two) {
    bindSheet(sheetP.read, sTaps, sNoJit);
    if (warm) drawClipped(gl); else gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

/**
 * Where the sphere turned (or grew about a point) and the plane under it stood, the frame's sharp picture is painted once, as
 * the screen shows it and as far past the screen's sides as the frame reaches, and the moments are read from it along the
 * turn, in one pass or in two. A frame at rest warms the four programs in the targets they will draw to, as the one pass's
 * is warmed, and makes the sheets. `S` is the exposure, `bindShut` its binding (fluid-display-chart-shut.js). Gives whether
 * the frame is drawn.
 */
export function drawRiemannSheet(ctx, frame, F, S, sheetP, bindShut) {
  const { W, H, wPx, hPx } = frame, gl = ctx.gl;
  const { warm, fastRiem, fbOpenE, cSoft, openAll, chartTravelPx } = S;
  const had = sheetP.fbo;
  turnOfFrame(frame, S);
  const { canSheet, two, kx, ky, rCss } = T;
  const sheet = canSheet ? ensureRiemannSheetFbo(ctx, sheetP, wPx, hPx, warm) : null;
  let L = sheet ? layOutSheet(frame, sheet, kx, ky, wPx, hPx) : null;
  if (!L) {
    // (making a target leaves the frame's own unbound: it is bound again here, and below once the sheets are painted)
    if (sheetP.fbo !== had) { gl.bindFramebuffer(gl.FRAMEBUFFER, S.shutOutFbo); ctx.setVp(0, 0); ctx.syncViewport(S.outW, S.outH); }
    return false;
  }
  let rMin = rCss * Math.min(kx, ky);
  if (fastRiem) {
    beginScaledOut(ctx, frame, F, S, 0.5);
    const fkx = S.outW / W, fky = S.outH / H;
    L = layOutSheet(frame, sheet, fkx, fky, S.outW, S.outH);
    rMin = rCss * Math.min(fkx, fky);
  }
  drawFromSheet(ctx, frame, S, sheetP, sheet, L, rMin, bindShut);
  if (fastRiem) finishScaledOut(ctx, frame, F, S);
  sheetP.drawn = true;
  if (warm) return false;
  // (what the meter is told: the moments of one step, and the exposure's length in steps, which is the
  //  rule's in two passes too: the soft end's last stride takes the part of a stride that is left of it.
  //  `reads` is what a pixel of the frame costs, `sheet` the texels painted)
  const { cTaps: sTaps, cNoJit: sNoJit, n1: sN1, n: sN, nodes: sNodes, soft: sSoft } = sheetShutterTapsOut;
  ctx.lastFlowTaps = two
    ? { n1: sN1, n2: sNodes, total: sTaps, effective: sN * sN1, passes: 2, jitter: !sNoJit, tentTravel: chartTravelPx, steps: 1 + sSoft, coveredSteps: fbOpenE * (1 + sSoft), sheet: L.w * L.h, reads: 2 * sN1 - 1 + sNodes }
    : { n1: sTaps, n2: 0, total: sTaps, effective: Math.floor(sTaps / (1 + cSoft) + 1e-9), passes: 1, jitter: !sNoJit, tentTravel: chartTravelPx, steps: 1 + cSoft, coveredSteps: openAll, sheet: L.w * L.h, reads: sTaps };
  return true;
}
