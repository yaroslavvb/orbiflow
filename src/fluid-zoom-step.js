// fluid-zoom-step.js — A step of a zoom window: what it is given (prepareZoomStep), its passes in their order
// (runZoomPdeStep), and what the passes are told that fill a window anew when it has moved (bindZoomShiftExtras,
// finishZoomReproject).

import { resolveViscosityTuning } from './fluid-quality.js';
import { setUniform1fIf } from './fluid-zoom-runtime.js';
import { advanceBlend } from './fluid-zoom-core.js';

export function assignZoomCoreProgs(progs, compiled) {
  [
    progs.shiftInitP, progs.curlP, progs.vorticityP, progs.divP, progs.pressureP,
    progs.gradSubP, progs.advectVelP, progs.advectDyeP, progs.macCormackDyeP,
  ] = compiled;
}

/** Shared post-shiftInit uniform bindings (curlScale, parentCrisp, velBox, cascadeAmp). */
export function bindZoomShiftExtras(gl, u, st, {
  isVel, multiscale, velBoxPx = 0, parentWidth = 0, velBoxScale = 1, parentCrisp = undefined,
  simRes, plain = false, curlScale, cascadeCurlScale = 1, simTime = 0,
}) {
  setUniform1fIf(gl, u.uCurlScale, curlScale);
  if (parentCrisp !== undefined) setUniform1fIf(gl, u.uParentCrisp, parentCrisp);
  if (u.uVelBox !== undefined && u.uVelBox !== null) {
    gl.uniform1f(u.uVelBox, (isVel && !multiscale && velBoxPx > 0 && parentWidth > 0) ? (velBoxScale * velBoxPx) / parentWidth : 0);
  }
  if (u.uCascadeAmp !== undefined && u.uCascadeAmp !== null) {
    const vt = resolveViscosityTuning({ velFade: st.curBaseVelFade, curl: st.curBaseCurl, viscosity: st.curViscosity, simRes });
    gl.uniform1f(u.uCascadeAmp, (plain || !multiscale) ? 0 : vt.cascadeScale * cascadeCurlScale);
  }
  setUniform1fIf(gl, u.uTime, simTime);
}

export function finishZoomReproject(rt, st, simRes, clearVel, clearPressure, runVel, runDye) {
  const { vel, pressure } = rt.getFbos();
  rt.setPassState();
  if (runVel) runVel();
  else if (clearVel) { rt.clearFbo(vel.read.fbo, simRes); rt.clearFbo(vel.write.fbo, simRes); }
  runDye();
  st.dyeReprojections++;
  if (clearPressure) { rt.clearFbo(pressure.read.fbo, simRes); rt.clearFbo(pressure.write.fbo, simRes); }
  st.needsStepAfterShift = true;
}

/** Shared step preamble: update tuning, advance blend/fade-out, and compute dissipation & iteration count. */
export function prepareZoomStep(st, {
  dt = 1 / 60, clampDt = true, velFade = 0.985, dyeFade = 0.9975, curlStrength = 28.0, viscosity,
  simRes, blendTau, detailTau = 0.45, targetThreshold = 0.001, maxPressureIters, pressureIters,
  fadeTargetCut = 0, fadeAlphaCut = 0.005, fadeInclusive = false, skipAdvanceIfZeroDt = false,
}) {
  st.needsStepAfterShift = false;
  if (Number.isFinite(viscosity)) st.curViscosity = Math.max(0, Math.min(1, viscosity));
  st.curBaseVelFade = velFade;
  st.curBaseCurl = curlStrength;
  const vt = resolveViscosityTuning({ velFade, curl: curlStrength, viscosity: st.curViscosity, simRes });
  const safeDt = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 1 / 60));
  const stepDt = clampDt ? safeDt : dt;
  if (!skipAdvanceIfZeroDt || safeDt > 0) {
    advanceBlend(st, stepDt, blendTau, detailTau, targetThreshold);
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

/** Shared Navier-Stokes PDE step runner for E^2, H^2, and S^2 zoom solvers. */
export function runZoomPdeStep({
  gl, rt, progs, simRes, dyeRes, simW = simRes, simH = simRes, dyeW = dyeRes, dyeH = dyeRes, iters, dt, velDissip, dyeDissip, curlScale, vt,
  velLock, dyeLock, anchorRate, simTime, dyeAdvect, multiscale, useOneScaleVel, onOneScaleVel, projectedVel = null,
  bindExtent, bindAdvectVelExtent, bindVorticityExtra, bindPressureSize, onBeforeDyeAnchor,
  bindDyeAdvectExtra, bindDyeMacCormackExtra, dyeOnly = false, seepRate = 0, seepCap = 0,
}) {
  const { vel, dye, pressure, curlFbo, divFbo, dyeTmpFbo } = rt.getFbos();
  const invSimX = 1 / simW;
  const invSimY = 1 / simH;
  const invDyeX = 1 / dyeW;
  const invDyeY = 1 / dyeH;
  const { curlP, vorticityP, divP, pressureP, gradSubP, advectVelP, advectDyeP, macCormackDyeP } = progs;

  if (!dyeOnly) {
    if (!multiscale && useOneScaleVel) {
      onOneScaleVel();
    } else {
      gl.useProgram(curlP.prog);
      gl.uniform1i(curlP.u.uVelocity, vel.read.attach(0));
      gl.uniform2f(curlP.u.uTexelSize, invSimX, invSimY);
      bindExtent(curlP.u);
      rt.blit(curlFbo.fbo, simW, simH);

      gl.useProgram(vorticityP.prog);
      gl.uniform1i(vorticityP.u.uVelocity, vel.read.attach(0));
      gl.uniform1i(vorticityP.u.uCurl, curlFbo.attach(1));
      gl.uniform1i(vorticityP.u.uDye, dye.read.attach(2));
      gl.uniform2f(vorticityP.u.uTexelSize, invSimX, invSimY);
      gl.uniform2f(vorticityP.u.uDyeTexelSize, invDyeX, invDyeY);
      gl.uniform1f(vorticityP.u.uDt, dt);
      gl.uniform1f(vorticityP.u.uCurlStrength, vt.curl * curlScale);
      gl.uniform1f(vorticityP.u.uCascadeAmp, vt.cascadeScale * curlScale);
      setUniform1fIf(gl, vorticityP.u.uVelSmooth, vt.velSmooth);
      setUniform1fIf(gl, vorticityP.u.uVelLock, velLock);
      gl.uniform1f(vorticityP.u.uTime, simTime);
      bindVorticityExtra(vorticityP.u);
      rt.blit(vel.write.fbo, simW, simH);
      vel.swap();

      gl.useProgram(divP.prog);
      gl.uniform1i(divP.u.uVelocity, vel.read.attach(0));
      gl.uniform2f(divP.u.uTexelSize, invSimX, invSimY);
      bindExtent(divP.u);
      rt.blit(divFbo.fbo, simW, simH);

      gl.useProgram(pressureP.prog);
      gl.uniform1i(pressureP.u.uDivergence, divFbo.attach(1));
      gl.uniform2f(pressureP.u.uTexelSize, invSimX, invSimY);
      bindPressureSize(pressureP.u, simW, simH);
      for (let i = 0; i < iters; i++) {
        gl.uniform1i(pressureP.u.uPressure, pressure.read.attach(0));
        gl.uniform1f(pressureP.u.uWarmScale, i === 0 ? 0.8 : 1.0);
        rt.blit(pressure.write.fbo, simW, simH);
        pressure.swap();
      }

      gl.useProgram(gradSubP.prog);
      gl.uniform1i(gradSubP.u.uPressure, pressure.read.attach(0));
      gl.uniform1i(gradSubP.u.uVelocity, vel.read.attach(1));
      gl.uniform2f(gradSubP.u.uTexelSize, invSimX, invSimY);
      bindExtent(gradSubP.u);
      rt.blit(vel.write.fbo, simW, simH);
      vel.swap();

      gl.useProgram(advectVelP.prog);
      gl.uniform1i(advectVelP.u.uVelocity, vel.read.attach(0));
      gl.uniform2f(advectVelP.u.uTexelSize, invSimX, invSimY);
      gl.uniform1f(advectVelP.u.uDt, dt);
      bindAdvectVelExtent(advectVelP.u);
      gl.uniform1f(advectVelP.u.uDissip, velDissip);
      rt.blit(vel.write.fbo, simW, simH);
      vel.swap();
    }
  }

  if (onBeforeDyeAnchor) onBeforeDyeAnchor();

  const dyeVelocity = projectedVel || vel.read;
  const effDyeAdvect = dyeOnly ? 'semilag' : dyeAdvect;
  const dyeDt = dyeOnly ? 0.0 : dt;
  const soak = seepRate > 0 && seepCap > 0 ? 1 - Math.pow(1 - seepRate, dt * 60) : 0;
  const bindSoak = (u) => { setUniform1fIf(gl, u.uSeepRate, soak); setUniform1fIf(gl, u.uSeepCap, soak > 0 ? seepCap : 0); };
  const runAdvectDye = (dyeDtArg, dissipArg, anchorInt, lockArg, rateArg, extraFn, targetFbo, swapDye) => {
    gl.useProgram(advectDyeP.prog);
    gl.uniform1i(advectDyeP.u.uVelocity, dyeVelocity.attach(0));
    gl.uniform1i(advectDyeP.u.uDye, dye.read.attach(1));
    gl.uniform2f(advectDyeP.u.uTexelSize, invDyeX, invDyeY);
    gl.uniform1f(advectDyeP.u.uDt, dyeDtArg);
    bindAdvectVelExtent(advectDyeP.u);
    gl.uniform1f(advectDyeP.u.uDissip, dissipArg);
    gl.uniform1i(advectDyeP.u.uAnchorParent, anchorInt);
    setUniform1fIf(gl, advectDyeP.u.uDyeLock, lockArg);
    if (rateArg !== null) setUniform1fIf(gl, advectDyeP.u.uAnchorRate, rateArg);
    bindSoak(advectDyeP.u);
    extraFn(advectDyeP.u, !!anchorInt);
    rt.blit(targetFbo, dyeW, dyeH);
    if (swapDye) dye.swap();
  };

  if (effDyeAdvect === 'semilag') {
    runAdvectDye(dyeDt, dyeDissip, dyeOnly ? 0 : 1, dyeLock, anchorRate, bindDyeAdvectExtra, dye.write.fbo, true);
  } else {
    runAdvectDye(dt, 1.0, 0, 0, null, bindDyeAdvectExtra, dyeTmpFbo.fbo, false);

    gl.useProgram(macCormackDyeP.prog);
    gl.uniform1i(macCormackDyeP.u.uVelocity, dyeVelocity.attach(0));
    gl.uniform1i(macCormackDyeP.u.uDye, dye.read.attach(1));
    gl.uniform1i(macCormackDyeP.u.uDyeHat, dyeTmpFbo.attach(2));
    gl.uniform2f(macCormackDyeP.u.uTexelSize, invDyeX, invDyeY);
    gl.uniform1f(macCormackDyeP.u.uDt, dt);
    bindAdvectVelExtent(macCormackDyeP.u);
    gl.uniform1f(macCormackDyeP.u.uDissip, dyeDissip);
    setUniform1fIf(gl, macCormackDyeP.u.uDyeLock, dyeLock);
    setUniform1fIf(gl, macCormackDyeP.u.uAnchorRate, anchorRate);
    bindSoak(macCormackDyeP.u);
    bindDyeMacCormackExtra(macCormackDyeP.u);
    rt.blit(dye.write.fbo, dyeW, dyeH);
    dye.swap();
  }
}
