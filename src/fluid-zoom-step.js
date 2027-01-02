// fluid-zoom-step.js — A step of a zoom window: what it is given (prepareZoomStep), its passes in their order
// (runZoomPdeStep), and what the passes are told that fill a window anew when it has moved (bindZoomShiftExtras,
// finishZoomReproject).

import { resolveViscosityTuning } from './fluid-quality.js';
import { streamInkGap, streamInkLate } from './stream-ink.js';
import { setUniform1fIf } from './fluid-zoom-runtime.js';
import { advanceBlend } from './fluid-zoom-core.js';
import { atOneScale } from './fluid-shaders-common.js';

/**
 * A window's passes in the order of their sources: the name of each on the window's record, and what it draws into
 * (fluid-gl-warm.js). `flow`: one of the six that step a flow of the window's own. At one scale, the only one his page has had
 * since Thu 10 Dec 2026, the flow is the piece's: those six were linked at every start and drew nothing. So with `mends`, the second pass of the ink: since Thu 31 Dec 2026 one pass that reads it sharp carries it (parentStep, plan-fluid-step.js).
 */
const PASSES = [
  { name: 'shiftInitP', into: 'vel dye' },
  { name: 'curlP', into: 'scalar', flow: true }, { name: 'vorticityP', into: 'vel', flow: true }, { name: 'divP', into: 'scalar', flow: true },
  { name: 'pressureP', into: 'scalar', flow: true }, { name: 'gradSubP', into: 'vel', flow: true }, { name: 'advectVelP', into: 'vel', flow: true },
  { name: 'advectDyeP', into: 'dye' }, { name: 'macCormackDyeP', into: 'dye', mends: true },
];
export const zoomPasses = (sources, multiscale) => PASSES.map((p, i) => ({ ...p, fs: multiscale ? sources[i] : atOneScale(sources[i]) })).filter((p) => multiscale || !(p.flow || p.mends));

/**
 * What the pass that fills a window anew is told alike in the three windows: how sharp it reads the piece's ink
 * (parentCrisp); at one scale, over how wide a box it takes the mean of the piece's flow (velBoxPx texels of a picture
 * parentWidth wide); and at two, how strong the fine eddies are that it adds (none where the filling is `plain`).
 */
export function bindZoomShiftExtras(gl, u, st, {
  isVel, velBoxPx, parentWidth, velBoxScale = 1, parentCrisp, simRes, plain, curlScale, cascadeCurlScale, simTime,
}) {
  setUniform1fIf(gl, u.uCurlScale, curlScale);
  setUniform1fIf(gl, u.uParentCrisp, parentCrisp);
  if (u.uVelBox !== undefined && u.uVelBox !== null) {
    gl.uniform1f(u.uVelBox, (isVel && !st.multiscale && velBoxPx > 0 && parentWidth > 0) ? (velBoxScale * velBoxPx) / parentWidth : 0);
  }
  if (u.uCascadeAmp !== undefined && u.uCascadeAmp !== null) {
    const vt = resolveViscosityTuning({ velFade: st.curBaseVelFade, curl: st.curBaseCurl, viscosity: st.curViscosity, simRes });
    gl.uniform1f(u.uCascadeAmp, (plain || !st.multiscale) ? 0 : vt.cascadeScale * cascadeCurlScale);
  }
  setUniform1fIf(gl, u.uTime, simTime);
}

/** What a stream's ink asks of a window (zStreamInk): the flow that last carried its dye, and for how long, `since` seconds; `rate`: how many times as fast it is laid (streamInkRate). */
export function bindStreamInk(gl, u, flow, unit, since, rate) {
  if (u.uInkFlow == null) return;
  gl.uniform1i(u.uInkFlow, flow.attach(unit));
  gl.uniform1f(u.uInkGap, streamInkGap(since));
  if (u.uInkLate != null) gl.uniform1f(u.uInkLate, streamInkLate(streamInkGap(since)));
  setUniform1fIf(gl, u.uInkRate, rate);
}

const longTo = new WeakMap();
/**
 * By what each nozzle of the splats at hand is longer than wide (inkLongs, jet-packets.js), told to a program by its uniforms `u`: the first `n` of the list `longs`, `wide` numbers each. Most pieces have no such nozzle, and their programs are told nothing: only where
 * one is long, and once more where one was, for a program keeps what it was told (`longTo`: how many of its own may be long).
 */
export function tellLongs(gl, u, longs, n, wide) {
  const its = longs.subarray(0, wide * n), was = longTo.get(u) || 0, isLong = its.some((x) => x !== 0);
  if (!isLong && !was) return;
  const list = isLong ? its : new Float32Array(wide * was);
  if (wide === 3) gl.uniform3fv(u.uSplatLong, list); else gl.uniform2fv(u.uSplatLong, list);
  longTo.set(u, isLong ? Math.max(was, n) : 0);
}

/** Fill the window anew when it has moved: its flow (runVel; null: none, and the old one is cleared where clearVel says so) and its ink. (Where nobody sees them they stay as they are, and are old.) */
export function finishZoomReproject(rt, st, simRes, clearVel, clearPressure, runVel, runDye) {
  st.needsStepAfterShift = st.isMoved = true;
  if ((st.isOld = st.unseen)) return;
  const { vel, pressure } = rt.getFbos();
  rt.setPassState();
  if (runVel) runVel();
  else if (clearVel) { rt.clearFbo(vel.read.fbo, simRes); rt.clearFbo(vel.write.fbo, simRes); }
  runDye();
  st.dyeReprojections++;
  if (clearPressure && pressure) { rt.clearFbo(pressure.read.fbo, simRes); rt.clearFbo(pressure.write.fbo, simRes); }
}

/**
 * The numbers of a step: the tuning it is given is kept, the window's coming in or fading goes one step on, and what is left of
 * flow and ink after it, and how often the pressure is asked, are worked out. null where the window has faded out.
 */
export function prepareZoomStep(st, {
  dt, clampDt, velFade, dyeFade, curlStrength, viscosity, simRes, blendTau, targetThreshold, maxPressureIters, pressureIters,
  fadeTargetCut = 0, fadeAlphaCut, fadeInclusive, skipAdvanceIfZeroDt = false,
}) {
  st.needsStepAfterShift = false;
  if (Number.isFinite(viscosity)) st.curViscosity = Math.max(0, Math.min(1, viscosity));
  st.curBaseVelFade = velFade;
  st.curBaseCurl = curlStrength;
  const vt = resolveViscosityTuning({ velFade, curl: curlStrength, viscosity: st.curViscosity, simRes });
  const safeDt = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 1 / 60));
  const stepDt = clampDt ? safeDt : dt;
  if (!skipAdvanceIfZeroDt || safeDt > 0) {
    advanceBlend(st, stepDt, blendTau, targetThreshold);
    const faded = fadeInclusive ? st.blendAlpha <= fadeAlphaCut : st.blendAlpha < fadeAlphaCut;
    if (st.targetBlend <= fadeTargetCut && faded) return null;
  }
  const iters = Number.isFinite(pressureIters) && pressureIters >= 1
    ? Math.min(maxPressureIters, Math.round(pressureIters))
    : maxPressureIters;
  return {
    vt,
    safeDt,
    iters,
    velDissip: Math.pow(vt.velFade, dt * 60.0),
    dyeDissip: Math.pow(dyeFade, dt * 60.0),
  };
}

/**
 * A step of a window, pass by pass: its flow (at one scale the piece's own, which onOneScaleVel lays in), then its ink. The
 * window makes `s` anew for each step:
 *   gl, rt, progs                    the card, the window's runtime and its programs
 *   simW, simH, dyeW, dyeH           the grids of its flow and of its ink
 *   dt, iters, vt, velDissip, dyeDissip, curlScale, simTime    the step (prepareZoomStep)
 *   velLock, dyeLock, anchorRate     how firmly the window is held to the piece
 *   seepRate, seepCap                how its bare ground soaks up thin ink
 *   multiscale, useOneScaleVel, onOneScaleVel    whose flow it is (a window made at one scale has no programs for one of its own)
 *   dyeAdvect, dyeOnly, projectedVel    how the ink is carried ('semilag' or 'maccormack'), whether nothing but the ink is
 *                                    stepped, and by which flow (null: the window's own)
 *   onBeforeDyeAnchor                what is made between the flow and the ink, where something is
 *   bindExtent, bindVorticityExtra, bindPressureSize, bindDyeAdvectExtra, bindDyeMacCormackExtra
 *                                    what the geometry gives a program besides: the window's extent, the piece's pictures, a
 *                                    grid's size
 */
export function runZoomPdeStep(s) {
  if (!s.dyeOnly) {
    if (!s.multiscale && s.useOneScaleVel) s.onOneScaleVel();
    else if (s.progs.curlP) runFlowPasses(s);
  }
  if (s.onBeforeDyeAnchor) s.onBeforeDyeAnchor();
  runInkPasses(s);
}

function beginFlowPass(gl, p, vel, texelX, texelY) {
  gl.useProgram(p.prog);
  gl.uniform1i(p.u.uVelocity, vel.read.attach(0));
  gl.uniform2f(p.u.uTexelSize, texelX, texelY);
}

/** The window's own flow, one step on: its curl, the vortices, the pressure that keeps it from gathering, and the flow by itself. */
function runFlowPasses(s) {
  const { gl, rt, simW, simH, dt, vt, curlScale } = s;
  const { curlP, vorticityP, divP, pressureP, gradSubP, advectVelP } = s.progs;
  const { vel, dye, pressure, curlFbo, divFbo } = rt.getFbos();
  const texelX = 1 / simW, texelY = 1 / simH;

  beginFlowPass(gl, curlP, vel, texelX, texelY);
  s.bindExtent(curlP.u);
  rt.blit(curlFbo.fbo, simW, simH);

  gl.useProgram(vorticityP.prog);
  gl.uniform1i(vorticityP.u.uVelocity, vel.read.attach(0));
  gl.uniform1i(vorticityP.u.uCurl, curlFbo.attach(1));
  gl.uniform1i(vorticityP.u.uDye, dye.read.attach(2));
  gl.uniform2f(vorticityP.u.uTexelSize, texelX, texelY);
  gl.uniform2f(vorticityP.u.uDyeTexelSize, 1 / s.dyeW, 1 / s.dyeH);
  gl.uniform1f(vorticityP.u.uDt, dt);
  gl.uniform1f(vorticityP.u.uCurlStrength, vt.curl * curlScale);
  gl.uniform1f(vorticityP.u.uCascadeAmp, vt.cascadeScale * curlScale);
  setUniform1fIf(gl, vorticityP.u.uVelSmooth, vt.velSmooth);
  setUniform1fIf(gl, vorticityP.u.uVelLock, s.velLock);
  gl.uniform1f(vorticityP.u.uTime, s.simTime);
  s.bindVorticityExtra(vorticityP.u);
  rt.blit(vel.write.fbo, simW, simH);
  vel.swap();

  beginFlowPass(gl, divP, vel, texelX, texelY);
  s.bindExtent(divP.u);
  rt.blit(divFbo.fbo, simW, simH);

  gl.useProgram(pressureP.prog);
  gl.uniform1i(pressureP.u.uDivergence, divFbo.attach(1));
  gl.uniform2f(pressureP.u.uTexelSize, texelX, texelY);
  s.bindPressureSize(pressureP.u, simW, simH);
  for (let i = 0; i < s.iters; i++) {
    gl.uniform1i(pressureP.u.uPressure, pressure.read.attach(0));
    gl.uniform1f(pressureP.u.uWarmScale, i === 0 ? 0.8 : 1.0);
    rt.blit(pressure.write.fbo, simW, simH);
    pressure.swap();
  }

  gl.useProgram(gradSubP.prog);
  gl.uniform1i(gradSubP.u.uPressure, pressure.read.attach(0));
  gl.uniform1i(gradSubP.u.uVelocity, vel.read.attach(1));
  gl.uniform2f(gradSubP.u.uTexelSize, texelX, texelY);
  s.bindExtent(gradSubP.u);
  rt.blit(vel.write.fbo, simW, simH);
  vel.swap();

  beginFlowPass(gl, advectVelP, vel, texelX, texelY);
  gl.uniform1f(advectVelP.u.uDt, dt);
  s.bindExtent(advectVelP.u);
  gl.uniform1f(advectVelP.u.uDissip, s.velDissip);
  rt.blit(vel.write.fbo, simW, simH);
  vel.swap();
}

/** A pass that carries the ink begins: `by` which flow, how long, and how much of it is left; `hat`: the ink carried once, for the second pass. */
function beginInkPass(s, p, by, dye, hat, dt, dissip) {
  const { gl } = s, { u } = p;
  gl.useProgram(p.prog);
  gl.uniform1i(u.uVelocity, by.attach(0));
  gl.uniform1i(u.uDye, dye.read.attach(1));
  if (hat) gl.uniform1i(u.uDyeHat, hat.attach(2));
  gl.uniform2f(u.uTexelSize, 1 / s.dyeW, 1 / s.dyeH);
  gl.uniform1f(u.uDt, dt);
  s.bindExtent(u);
  gl.uniform1f(u.uDissip, dissip);
}

/** How the ink is held to the piece's as it is laid (`rate` null: a pass that holds nothing is told no rate), and how its bare ground soaks. */
function bindInkHold(gl, u, lock, rate, soak, soakCap) {
  setUniform1fIf(gl, u.uDyeLock, lock);
  if (rate !== null) setUniform1fIf(gl, u.uAnchorRate, rate);
  setUniform1fIf(gl, u.uSeepRate, soak);
  setUniform1fIf(gl, u.uSeepCap, soak > 0 ? soakCap : 0);
}

/** The ink, carried back along the flow in one pass that reads it sharp; or, in a window that has the program for it, by MacCormack in two: there by the first, and mended by the way on in the second. */
function runInkPasses(s) {
  const { gl, rt, dyeW, dyeH, dt, dyeOnly, seepRate, seepCap } = s;
  const { advectDyeP, macCormackDyeP } = s.progs;
  const { vel, dye, dyeTmpFbo } = rt.getFbos();
  const by = s.projectedVel || vel.read;
  const soak = seepRate > 0 && seepCap > 0 ? 1 - Math.pow(1 - seepRate, dt * 60) : 0;

  if (dyeOnly || s.dyeAdvect === 'semilag' || !macCormackDyeP) {
    beginInkPass(s, advectDyeP, by, dye, null, dyeOnly ? 0.0 : dt, s.dyeDissip);
    gl.uniform1i(advectDyeP.u.uAnchorParent, dyeOnly ? 0 : 1);
    bindInkHold(gl, advectDyeP.u, s.dyeLock, s.anchorRate, soak, seepCap);
    s.bindDyeAdvectExtra(advectDyeP.u, !dyeOnly);
    rt.blit(dye.write.fbo, dyeW, dyeH);
    dye.swap();
    return;
  }
  beginInkPass(s, advectDyeP, by, dye, null, dt, 1.0);
  gl.uniform1i(advectDyeP.u.uAnchorParent, 0);
  bindInkHold(gl, advectDyeP.u, 0, null, soak, seepCap);
  s.bindDyeAdvectExtra(advectDyeP.u, false);
  rt.blit(dyeTmpFbo.fbo, dyeW, dyeH);

  beginInkPass(s, macCormackDyeP, by, dye, dyeTmpFbo, dt, s.dyeDissip);
  bindInkHold(gl, macCormackDyeP.u, s.dyeLock, s.anchorRate, soak, seepCap);
  s.bindDyeMacCormackExtra(macCormackDyeP.u);
  rt.blit(dye.write.fbo, dyeW, dyeH);
  dye.swap();
}
