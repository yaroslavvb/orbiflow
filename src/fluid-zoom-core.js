// fluid-zoom-core.js — Shared WebGL2 warmup, FBO, transition/blend state, noise/sampling GLSL,
// and unified Navier-Stokes PDE shader builders & step runner for E^2, H^2, and S^2 zoom solvers.

import {
  QUAD_VS,
  stageProgramSpec,
  finalizeStagedProgram,
  cleanupStagedPrograms,
  createFbo as glCreateFbo,
  createDoubleFbo as glCreateDoubleFbo,
  deleteFbo,
  deleteDoubleFbo,
  drawFullscreen,
} from './gl-utils.js';
import { resolveViscosityTuning } from './fluid-quality.js';
import { GLSL_HDR, clampVelGLSL, buildCatmull5TapGLSL, setPassStateGl } from './fluid-shaders-common.js';
export { GLSL_HDR, clampVelGLSL };

export { QUAD_VS };

/** Create a rectangular 2D FBO with `.size` alias (`max(w, h)`). */
export function createRectFbo(gl, w, h, fmt, filterOverride = null) {
  const fbo = glCreateFbo(gl, w, h, fmt.internal, fmt.format, fmt.type, filterOverride ?? fmt.filter);
  fbo.size = Math.max(w, h);
  return fbo;
}

/** Create a square 2D FBO with `.size` alias on top of `gl-utils.createFbo`. */
export function createSquareFbo(gl, size, fmt, filterOverride = null) {
  return createRectFbo(gl, size, size, fmt, filterOverride);
}

/** Create a rectangular ping-pong double FBO with `.size` alias (`max(w, h)`). */
function createRectDoubleFbo(gl, w, h, fmt) {
  const dbl = glCreateDoubleFbo(gl, w, h, fmt.internal, fmt.format, fmt.type, fmt.filter);
  dbl.size = Math.max(w, h);
  return dbl;
}

/** Create a square ping-pong double FBO with `.size` alias on top of `gl-utils.createDoubleFbo`. */
function createSquareDoubleFbo(gl, size, fmt) {
  return createRectDoubleFbo(gl, size, size, fmt);
}

function setUniform2i(gl, loc, x, y) {
  if (loc === undefined || loc === null) return;
  if (typeof gl.uniform2i === 'function') gl.uniform2i(loc, x, y);
  else if (typeof gl.uniform2iv === 'function') gl.uniform2iv(loc, [x, y]);
  else if (typeof gl.uniform2f === 'function') gl.uniform2f(loc, x, y);
}

export function setUniform1fIf(gl, loc, val) {
  if (loc !== undefined && loc !== null) gl.uniform1f(loc, val);
}

function bindTex(gl, texOrFbo, unit) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  if (texOrFbo && typeof texOrFbo.attach === 'function') return texOrFbo.attach(unit);
  const raw = texOrFbo && texOrFbo.tex !== undefined ? texOrFbo.tex : texOrFbo;
  gl.bindTexture(gl.TEXTURE_2D, raw || null);
  return unit;
}

function clearFbo(gl, fbo, w, h = w) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.viewport(0, 0, w, h);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
}

function quintic01(t) {
  const p = Math.max(0, Math.min(1, t));
  return p * p * p * (p * (p * 6 - 15) + 10);
}

function detailWeightNow(detailTimer, detailTau = 0.45) {
  return quintic01(detailTimer / detailTau);
}

/**
 * A zoom child's shutter fade one frame on (the hyperbolic child's in fluid-gl-render.js bindHypChildDisplay, the
 * sphere child's in its composite): the target where the fade is not yet a number; whole where the target is whole and
 * the fade nearly so; else 0.60 of the way up or 0.25 of the way down, per frame and not per second.
 */
export function stepShutFade(cur, target) {
  if (!Number.isFinite(cur)) return target;
  if (target >= 0.999 && cur >= 0.90) return 1.0;
  const kFade = target > cur ? 0.60 : 0.25;
  return cur + (target - cur) * kFade;
}

export function lockFactorNow(detailTimer, detailTau = 0.45) {
  const dw = detailWeightNow(detailTimer, detailTau);
  if (dw >= 0.25) return 0;
  const s = dw / 0.25;
  return 1 - s * s * (3 - 2 * s);
}

export function smoothCurlScale(blendAlpha, detailTimer = null, detailTau = 0.45) {
  const b = Math.max(0, Math.min(1, blendAlpha));
  const sb = b * b * (3 - 2 * b);
  return detailTimer === null ? sb : sb * (0.2 + 0.8 * detailWeightNow(detailTimer, detailTau));
}

export function advanceBlend(state, dt, tau, detailTau = 0.45, targetThreshold = 0.001) {
  if (!(dt > 0)) return;
  state.stateAge = Math.min(10, state.stateAge + dt);
  const k = 1 - Math.exp(-dt / tau);
  state.blendAlpha = Math.max(0, Math.min(1, state.blendAlpha + (state.targetBlend - state.blendAlpha) * k));
  if (state.targetBlend > targetThreshold) {
    state.detailTimer = Math.min(detailTau, state.detailTimer + dt);
  } else {
    state.detailTimer = Math.max(0, state.detailTimer - dt);
  }
}

/** Exponential blend ramp + detail-timer update during active syncWindow frame. */
export function advanceEnterRamp(state, dt, tau, detailTau = 0.45) {
  const k = dt > 0 ? 1 - Math.exp(-dt / tau) : 0;
  state.blendAlpha = state.blendAlpha + (1 - state.blendAlpha) * k;
  state.detailTimer = Math.min(detailTau, state.detailTimer + dt);
}

/** Allocate and upload an RGBA32F NEAREST lookup texture (wall/group tables). */
export function createNearestDataTex(gl, width, height, data) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, width, height, 0, gl.RGBA, gl.FLOAT, data);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return tex;
}

export function assignZoomCoreProgs(progs, compiled) {
  [
    progs.shiftInitP, progs.curlP, progs.vorticityP, progs.divP, progs.pressureP,
    progs.gradSubP, progs.advectVelP, progs.advectDyeP, progs.macCormackDyeP,
  ] = compiled;
}

/**
 * How a stream's ink has changed colour since the step before, as one number that a float of 32 bits holds whole:
 * seven bits a channel, each the step back from `now` to `was` over INK_WAS_SPAN, 64 where there is none. 0 says
 * nothing is known, and reads as no change. zInkWas (ZOOM_SPLAT_INK_GLSL) reads it back; unpackInkWas is the same
 * in JS, for the tests.
 */
export const INK_WAS_SPAN = 0.25;
export function packInkWas(now, was) {
  if (!now || !was) return 0;
  let packed = 0;
  for (let i = 2; i >= 0; i--) {
    const step = Number.isFinite(was[i] - now[i]) ? (was[i] - now[i]) / INK_WAS_SPAN : 0;
    packed = packed * 128 + Math.max(1, Math.min(127, Math.round(step * 63) + 64));
  }
  return packed;
}
export function unpackInkWas(packed) {
  if (!(packed >= 0.5)) return [0, 0, 0];
  const b = Math.floor(packed / 16384), g = Math.floor((packed - b * 16384) / 128), r = packed - b * 16384 - g * 128;
  return [r, g, b].map((v) => ((v - 64) * INK_WAS_SPAN) / 63);
}

/**
 * What the passes' blend reads of a spot besides its colour: 1 where it has an edge (a well); -1 or under for the
 * ink of a nozzle that stands in a stream (zStreamCopy: a jet's), by as much under as its colour's change since the
 * step before (packInkWas); else its strength over one, from -0.4 to 0.48.
 */
export const STREAM_GAIN = -1;
const STREAM_GAIN_CUT = '-0.6';
export function encodeSplatGain(pkt, push) {
  if (!push) return 1.0;
  return pkt.stream ? STREAM_GAIN - packInkWas(pkt.color, pkt.colorWas) : Math.min(0.48, Math.max(-0.4, (pkt.alphaGain || 1) - 1));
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

export function packSplatPktMeta(colBuf, rngBuf, pktIdx, pkt, push, start, end) {
  const col = pkt.color || [0.3, 0.85, 0.8];
  const p4 = pktIdx * 4, p2 = pktIdx * 2;
  colBuf[p4] = col[0]; colBuf[p4 + 1] = col[1]; colBuf[p4 + 2] = col[2];
  colBuf[p4 + 3] = encodeSplatGain(pkt, push);
  rngBuf[p2] = start; rngBuf[p2 + 1] = end;
}

/**
 * The splat chunks of the hyperbolic and the sphere zoom child (their applySplatBatch). The queue's packets of one
 * kind, the first 12 copies of each, are packed into the child's buffers copy by copy (packCopy(slot, copy, push, r,
 * dr)) and packet by packet (packSplatPktMeta, into colBuf and rngBuf); a chunk holds at most maxPkts packets and
 * maxCopies copies, and is flushed (flush(copyCount, pktCount, hasPush): the child's passes) before a packet that would
 * overfill it, and once at the end. A packet for which skip(pkt, skipWith, cnt, dr) holds is left out: the hyperbolic
 * child's pure cusp wells (none without skipWith). Returns whether a chunk was flushed. (The plane's child packs single
 * splats with no copies, and has a loop of its own.)
 */
export function runSplatChunks(queue, kind, maxPkts, maxCopies, copiesOf, skip, skipWith, packCopy, colBuf, rngBuf, flush) {
  let didAny = false;
  let copyCount = 0;
  let pktCount = 0;
  let hasPush = false;
  for (let qIdx = 0; qIdx < queue.length; qIdx++) {
    const pkt = queue[qIdx];
    if (!pkt || pkt.kind !== kind) continue;
    const copies = copiesOf(pkt);
    const cnt = Math.min(12, copies.length);
    if (cnt === 0) continue;
    const r = pkt.radius || 0.14;
    const dr = pkt.dyeRadius || r;
    if (skipWith && skip(pkt, skipWith, cnt, dr)) continue;
    if ((pktCount >= maxPkts || copyCount + cnt > maxCopies) && pktCount > 0 && copyCount > 0) {
      flush(copyCount, pktCount, hasPush);
      didAny = true;
      copyCount = 0;
      pktCount = 0;
      hasPush = false;
    }
    const push = !pkt.inkOnly;
    if (push) hasPush = true;
    const start = copyCount;
    for (let i = 0; i < cnt; i++) {
      packCopy(copyCount, copies[i], push, r, dr);
      copyCount++;
    }
    packSplatPktMeta(colBuf, rngBuf, pktCount, pkt, push, start, copyCount);
    pktCount++;
  }
  if (pktCount > 0 && copyCount > 0) {
    flush(copyCount, pktCount, hasPush);
    didAny = true;
  }
  return didAny;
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

/** Shared hysteresis + dwell + smooth fade-out state gate for nested zoom windows. */
export function evaluateSyncGate(state, {
  sameOrFamily,
  wantEnter,
  wantStay,
  strongOverride,
  sameDomainKey,
  dt,
  tau,
  minDwellS = 0.45,
  exitCooldownS = 0,
  targetThreshold = 0.5,
  fadeCutoff = 0.002,
  fadeCompareInclusive = true,
  clearValidOnFadeOut = true,
}) {
  const wasActive = sameOrFamily && state.active;
  const reenterDwell = Math.max(minDwellS, exitCooldownS);
  const wantActive = wasActive
    ? (state.targetBlend > targetThreshold ? wantStay : (wantEnter && (state.stateAge >= reenterDwell || strongOverride)))
    : (wantEnter && (!sameDomainKey || state.stateAge >= reenterDwell || strongOverride));

  if (wantActive) return 'active';

  if (state.targetBlend > targetThreshold) state.stateAge = 0;
  state.targetBlend = 0;
  const keepFading = fadeCompareInclusive ? state.blendAlpha > fadeCutoff : state.blendAlpha >= fadeCutoff;
  if (wasActive && keepFading) {
    if (dt > 0) {
      const k = 1 - Math.exp(-dt / tau);
      state.blendAlpha = Math.max(0, state.blendAlpha - state.blendAlpha * k);
      state.detailTimer = Math.max(0, state.detailTimer - dt);
    }
    const done = fadeCompareInclusive ? state.blendAlpha <= fadeCutoff : state.blendAlpha < fadeCutoff;
    if (done) {
      state.blendAlpha = 0;
      state.detailTimer = 0;
      state.active = false;
      if (clearValidOnFadeOut) state.valid = false;
      state.stateAge = 0;
      state.needsStepAfterShift = false;
      return 'inactive';
    }
    return 'fading';
  }

  if (wasActive) state.stateAge = 0;
  state.blendAlpha = 0;
  state.detailTimer = 0;
  state.active = false;
  state.needsStepAfterShift = false;
  return 'inactive';
}

/** Shared progressive shader compile/link, FBO allocation, blit, and disposal runtime. */
export function createZoomRuntime(gl, {
  label,
  coreFsList,
  getSplatFsList,
  simRes,
  dyeRes,
  velFmt,
  dyeFmt,
  scalarFmt,
  emptyVao = null,
  perf = null,
  staggered = false,
  splatBudget = 2,
  queueSplatEarly = false,
  requireReadyForSplat = true,
  onAssignCore,
  onAssignSplat,
  onSplatReady,
  onAllocateExtraFbos = null,
}) {
  const ownsVao = !emptyVao;
  const vao = emptyVao || gl.createVertexArray();
  let perfHooks = perf || null;
  const parallelExt = typeof gl.getExtension === 'function' ? gl.getExtension('KHR_parallel_shader_compile') : null;
  const hasParallelCompile = !!(parallelExt && typeof parallelExt.COMPLETION_STATUS_KHR === 'number');

  // (a program is the source of its fragments, or the sources of both: fluid-gl-ink.js)
  const startBatch = (fsList) => fsList.map((src) => stageProgramSpec(gl, [src.vs || QUAD_VS, src.fs || src, { label: `${label} link failed` }]));
  const linkCompiledItem = (item) => finalizeStagedProgram(gl, item);

  let pendingBatch = staggered ? [] : startBatch(coreFsList);
  let compiledQueued = staggered ? 0 : coreFsList.length;
  const compiledCore = new Array(coreFsList.length);
  let linkedCoreCount = 0;
  let fboWarmStep = 0;
  let ready = false;
  let failed = false;
  let allPrograms = [];
  let pendingSplatBatch = null;
  let splatFailed = false;
  let vel = null;
  let dye = null;
  let pressure = null;
  let curlFbo = null;
  let divFbo = null;
  let dyeTmpFbo = null;
  let curDyeW = dyeRes;
  let curDyeH = dyeRes;
  let curSimW = simRes;
  let curSimH = simRes;
  let extraResources = { fbos: [], textures: [] };
  let lastFbo = null;

  function allocateNextFboStep() {
    if (fboWarmStep === 0) { vel = createRectDoubleFbo(gl, curSimW, curSimH, velFmt); fboWarmStep = 1; return false; }
    if (fboWarmStep === 1) { dye = createRectDoubleFbo(gl, curDyeW, curDyeH, dyeFmt); fboWarmStep = 2; return false; }
    if (fboWarmStep === 2) { pressure = createRectDoubleFbo(gl, curSimW, curSimH, scalarFmt); fboWarmStep = 3; return false; }
    if (fboWarmStep === 3) {
      curlFbo = createRectFbo(gl, curSimW, curSimH, scalarFmt, gl.NEAREST);
      divFbo = createRectFbo(gl, curSimW, curSimH, scalarFmt, gl.NEAREST);
      dyeTmpFbo = createRectFbo(gl, curDyeW, curDyeH, dyeFmt);
      if (onAllocateExtraFbos) extraResources = onAllocateExtraFbos() || { fbos: [], textures: [] };
      fboWarmStep = 4;
      return true;
    }
    return true;
  }

  // A quick pinch can cross the same size boundary twice within two
  // frames. Keep only the previous allocation, never the previous field.
  let spareDye = null;
  function takeSpareDye() {
    const spare = spareDye;
    if (spare) {
      clearTimeout(spare.timer);
      gl.canvas?.removeEventListener?.('webglcontextlost', takeSpareDye);
      spareDye = null;
    }
    return spare;
  }

  function releaseSpareDye() {
    const spare = takeSpareDye();
    if (!spare) return;
    deleteDoubleFbo(gl, spare.pair);
    deleteFbo(gl, spare.tmp);
  }

  function resizeGrid(newDyeW, newDyeH, newSimW = curSimW, newSimH = curSimH, keepMs = 0) {
    const dw = Math.max(256, Math.round(newDyeW));
    const dh = Math.max(256, Math.round(newDyeH));
    const sw = Math.max(64, Math.round(newSimW));
    const sh = Math.max(64, Math.round(newSimH));
    if (!Number.isFinite(dw) || !Number.isFinite(dh) || !Number.isFinite(sw) || !Number.isFinite(sh)) return false;
    const dyeChanged = dw !== curDyeW || dh !== curDyeH;
    const simChanged = sw !== curSimW || sh !== curSimH;
    if (!dyeChanged && !simChanged) return false;
    if (dyeChanged) {
      const reuse = spareDye?.w === dw && spareDye?.h === dh ? takeSpareDye() : null;
      if (!reuse) releaseSpareDye();
      if (keepMs > 0 && dye && dyeTmpFbo) {
        spareDye = { pair: dye, tmp: dyeTmpFbo, w: curDyeW, h: curDyeH, timer: setTimeout(releaseSpareDye, keepMs) };
        // Context loss invalidates these handles and drops the whole child.
        // Cancel expiry without deleting old handles on a restored context.
        gl.canvas?.addEventListener?.('webglcontextlost', takeSpareDye);
      } else {
        deleteDoubleFbo(gl, dye);
        deleteFbo(gl, dyeTmpFbo);
      }
      curDyeW = dw;
      curDyeH = dh;
      if (reuse) {
        dye = reuse.pair;
        dyeTmpFbo = reuse.tmp;
        // Match createFbo's zero initial state, including the scratch pass.
        gl.disable(gl.SCISSOR_TEST);
        clearFbo(gl, dye.read.fbo, dw, dh);
        clearFbo(gl, dye.write.fbo, dw, dh);
        clearFbo(gl, dyeTmpFbo.fbo, dw, dh);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      } else {
        if (dye) dye = createRectDoubleFbo(gl, dw, dh, dyeFmt);
        if (dyeTmpFbo) dyeTmpFbo = createRectFbo(gl, dw, dh, dyeFmt);
      }
    }
    if (simChanged) {
      if (vel) deleteDoubleFbo(gl, vel);
      if (pressure) deleteDoubleFbo(gl, pressure);
      if (curlFbo) deleteFbo(gl, curlFbo);
      if (divFbo) deleteFbo(gl, divFbo);
      curSimW = sw;
      curSimH = sh;
      if (vel) vel = createRectDoubleFbo(gl, sw, sh, velFmt);
      if (pressure) pressure = createRectDoubleFbo(gl, sw, sh, scalarFmt);
      if (curlFbo) curlFbo = createRectFbo(gl, sw, sh, scalarFmt, gl.NEAREST);
      if (divFbo) divFbo = createRectFbo(gl, sw, sh, scalarFmt, gl.NEAREST);
    }
    lastFbo = null;
    return true;
  }

  function resizeDye(newRes, keepMs = 0) {
    return resizeGrid(newRes, newRes, curSimW, curSimH, keepMs);
  }

  function cleanupCorePending() {
    if (pendingBatch) {
      cleanupStagedPrograms(gl, pendingBatch);
      pendingBatch = null;
    }
    if (!allPrograms.length) {
      for (const p of compiledCore) {
        if (p && p.prog && typeof gl.deleteProgram === 'function') {
          try { gl.deleteProgram(p.prog); } catch { /* ignore */ }
        }
      }
      compiledCore.fill(null);
    }
  }

  function finalizeBatch(stepped = false, linkLimit = Infinity) {
    if (ready) return true;
    if (!pendingBatch) return false;
    try {
      if (linkedCoreCount < coreFsList.length) {
        let linkedThisCall = 0;
        while (linkedCoreCount < coreFsList.length && linkedThisCall < linkLimit) {
          const item = pendingBatch[linkedCoreCount];
          if (hasParallelCompile && stepped && linkLimit < Infinity
            && !gl.getProgramParameter(item.prog, parallelExt.COMPLETION_STATUS_KHR)) {
            return false;
          }
          compiledCore[linkedCoreCount] = linkCompiledItem(item);
          pendingBatch[linkedCoreCount] = null;
          linkedCoreCount++;
          linkedThisCall++;
        }
        if (linkedCoreCount < coreFsList.length) return false;
        pendingBatch = [];
        allPrograms = compiledCore.slice();
        onAssignCore(compiledCore);
        if (stepped && linkLimit === 1) return false;
      }
      if (stepped) {
        if (!allocateNextFboStep()) return false;
      } else {
        while (!allocateNextFboStep()) { /* allocate all */ }
      }
      pendingBatch = null;
      ready = true;
      return true;
    } catch (err) {
      failed = true;
      cleanupCorePending();
      if (!hasParallelCompile) throw err;
      return false;
    }
  }

  const buildSplatBatch = () => startBatch(getSplatFsList()).map((item, slotIdx) => ({ ...item, slotIdx }));
  const queueSplatBatchIfNeeded = () => {
    if (!splatFailed && !pendingSplatBatch && !onSplatReady()) pendingSplatBatch = buildSplatBatch();
  };
  const failSplatBatch = (batch) => {
    splatFailed = true;
    if (batch) cleanupStagedPrograms(gl, batch);
    pendingSplatBatch = null;
    return false;
  };

  function warmSplatStep(budget = 1) {
    const blocked = requireReadyForSplat ? (!ready && !hasParallelCompile) : !ready;
    if (onSplatReady() || splatFailed || blocked || failed) return onSplatReady();
    try {
      if (!pendingSplatBatch) { queueSplatBatchIfNeeded(); return false; }
      const limit = Math.max(1, budget | 0);
      let linked = 0;
      while (pendingSplatBatch.length > 0 && linked < limit) {
        const item = pendingSplatBatch[0];
        if (hasParallelCompile && !gl.getProgramParameter(item.prog, parallelExt.COMPLETION_STATUS_KHR)) return false;
        pendingSplatBatch.shift();
        onAssignSplat(item.slotIdx, linkCompiledItem(item));
        linked++;
      }
      if (pendingSplatBatch.length === 0) pendingSplatBatch = null;
      return onSplatReady();
    } catch { return failSplatBatch(pendingSplatBatch); }
  }

  function allCoreCompiled() {
    for (let i = linkedCoreCount; i < pendingBatch.length; i++) {
      if (!gl.getProgramParameter(pendingBatch[i].prog, parallelExt.COMPLETION_STATUS_KHR)) return false;
    }
    return true;
  }

  function warmStep(budget = 2) {
    if (ready) { warmSplatStep(budget); return true; }
    if (failed) return false;
    const b = Math.max(1, budget | 0);
    if (compiledQueued < coreFsList.length) {
      const end = Math.min(coreFsList.length, compiledQueued + b);
      while (compiledQueued < end) pendingBatch.push(startBatch([coreFsList[compiledQueued++]])[0]);
      if (queueSplatEarly && hasParallelCompile && compiledQueued >= coreFsList.length) queueSplatBatchIfNeeded();
      return false;
    }
    if (queueSplatEarly && hasParallelCompile) queueSplatBatchIfNeeded();
    if (b >= 2 && hasParallelCompile && linkedCoreCount < coreFsList.length && !allCoreCompiled()) return false;
    const coreDone = finalizeBatch(true, b === 1 ? 1 : Infinity);
    if (coreDone && queueSplatEarly && hasParallelCompile) warmSplatStep(b);
    return coreDone;
  }

  function pollReady() {
    if (ready) { if (queueSplatEarly && hasParallelCompile) warmSplatStep(splatBudget); return true; }
    if (failed) return false;
    while (compiledQueued < coreFsList.length) pendingBatch.push(startBatch([coreFsList[compiledQueued++]])[0]);
    if (queueSplatEarly && hasParallelCompile) queueSplatBatchIfNeeded();
    if (!pendingBatch && linkedCoreCount < coreFsList.length) return false;
    if (hasParallelCompile && linkedCoreCount < coreFsList.length && !allCoreCompiled()) return false;
    const ok = finalizeBatch(false, Infinity);
    if (ok && queueSplatEarly && hasParallelCompile) warmSplatStep(splatBudget);
    return ok;
  }

  function ensureSplatProgs() {
    if (onSplatReady()) return true;
    if (!ready || failed || splatFailed) return false;
    if (hasParallelCompile && queueSplatEarly) return warmSplatStep(splatBudget) && onSplatReady();
    const batch = pendingSplatBatch || buildSplatBatch();
    pendingSplatBatch = null;
    try {
      for (const item of batch) onAssignSplat(item.slotIdx, linkCompiledItem(item));
      return onSplatReady();
    } catch { return failSplatBatch(batch); }
  }

  if (!hasParallelCompile && !staggered) finalizeBatch(false);

  return {
    vao,
    hasParallelCompile,
    isReady: () => ready,
    setPerf(p) { perfHooks = p || null; },
    getLastFbo: () => lastFbo,
    setLastFbo(f) { lastFbo = f; },
    getDyeRes: () => Math.max(curDyeW, curDyeH),
    getDyeSize: () => [curDyeW, curDyeH],
    getSimSize: () => [curSimW, curSimH],
    resizeDye, resizeGrid, releaseSpareDye,
    getFbos: () => ({ vel, dye, pressure, curlFbo, divFbo, dyeTmpFbo }),
    startBatch,
    linkCompiledItem,
    setPassState() { setPassStateGl(gl, vao); },
    blit(fbo, w, h = w) {
      drawFullscreen(gl, fbo, w, h, perfHooks);
      lastFbo = fbo;
    },
    /** A draw that was not a blit: the picture it wrote, and one pass more. */
    noteDraw(fbo) {
      lastFbo = fbo;
      if (perfHooks && typeof perfHooks.addCount === 'function') perfHooks.addCount('fboPasses', 1);
    },
    clearFbo: (fbo, w, h = w) => clearFbo(gl, fbo, w, h),
    bindTex: (texOrFbo, unit) => bindTex(gl, texOrFbo, unit),
    setUniform2i: (loc, x, y) => setUniform2i(gl, loc, x, y),
    pollReady,
    warmStep,
    warmSplatStep,
    ensureSplatProgs,
    splatFailed: () => splatFailed || failed,
    dispose(extraPrograms = []) {
      cleanupCorePending();
      if (pendingSplatBatch) { cleanupStagedPrograms(gl, pendingSplatBatch); pendingSplatBatch = null; }
      for (const p of allPrograms) { if (p && p.prog) gl.deleteProgram(p.prog); }
      allPrograms = [];
      for (const p of extraPrograms) { if (p && p.prog) gl.deleteProgram(p.prog); }
      releaseSpareDye();
      deleteDoubleFbo(gl, vel);
      deleteDoubleFbo(gl, dye);
      deleteDoubleFbo(gl, pressure);
      deleteFbo(gl, curlFbo);
      deleteFbo(gl, divFbo);
      deleteFbo(gl, dyeTmpFbo);
      for (const f of (extraResources.fbos || [])) deleteFbo(gl, f);
      for (const t of (extraResources.textures || [])) { if (t) gl.deleteTexture(t); }
      extraResources = { fbos: [], textures: [] };
      vel = dye = pressure = curlFbo = divFbo = dyeTmpFbo = null;
      if (ownsVao && vao && typeof gl.deleteVertexArray === 'function') gl.deleteVertexArray(vao);
      ready = false;
      lastFbo = null;
    },
  };
}

const SNAP_MIN_HALF = 0.011;
const SNAP_MAX_HALF = 0.92;

/** Quantize local zoom half-extent in `octSteps` per octave with hysteresis. */
export function snapHalfSpan(wantHalfR, prevHalfR = 0, octSteps = 6, upperHyst = 1.03, defWant = 0.5) {
  const safeWant = Math.max(SNAP_MIN_HALF, Math.min(SNAP_MAX_HALF, Number.isFinite(wantHalfR) ? wantHalfR : defWant));
  if (Number.isFinite(prevHalfR) && prevHalfR > 0.01 && prevHalfR <= SNAP_MAX_HALF) {
    if (safeWant <= prevHalfR * upperHyst && safeWant >= prevHalfR * 0.56) return prevHalfR;
    if (prevHalfR >= SNAP_MAX_HALF - 1e-6 && safeWant >= SNAP_MAX_HALF * 0.56) return SNAP_MAX_HALF;
  }
  const step = Math.ceil(octSteps * Math.log2(safeWant));
  return Math.max(SNAP_MIN_HALF, Math.min(SNAP_MAX_HALF, Math.pow(2, step / octSteps)));
}

/**
 * Shared zoom solver state, tuning, query getters, and invalidation shell.
 */
export function createZoomState({ simRes, dyeRes, minDwellS, detailTau = 0.45, activeCutoff = 0.002 }) {
  const st = {
    valid: false,
    active: false,
    blendAlpha: 0,
    targetBlend: 0,
    detailTimer: 0,
    stateAge: minDwellS,
    dyeReprojections: 0,
    needsStepAfterShift: false,
    curViscosity: 0.5,
    curBaseVelFade: 0.985,
    curBaseCurl: 28.0,
    seepRate: 0,      // (how fast bare ground soaks up thin ink, a sixtieth of a second, and up to how much: buildDyeAnchorBlock)
    seepCap: 0,
    multiscale: true,
    domainKey: null,
    pendingTransition: null,
  };

  function methods(rt, onInvalidateExtra = null) {
    return {
      simRes,
      get dyeRes() { return typeof rt.getDyeRes === 'function' ? rt.getDyeRes() : dyeRes; },
      isReady: () => rt.isReady(),
      pollReady: rt.pollReady,
      warmStep: rt.warmStep,
      setTuning(t = null) {
        if (t == null) {
          st.curViscosity = 0.5;
          st.curBaseVelFade = 0.985;
          st.curBaseCurl = 28.0;
          st.seepRate = st.seepCap = 0;
          return;
        }
        if (Number.isFinite(t.viscosity)) st.curViscosity = Math.max(0, Math.min(1, t.viscosity));
        if (Number.isFinite(t.velFade)) st.curBaseVelFade = Math.max(0.9, Math.min(1, t.velFade));
        if (Number.isFinite(t.curl)) st.curBaseCurl = Math.max(0, Math.min(60, t.curl));
        if (Number.isFinite(t.seep)) st.seepRate = Math.max(0, Math.min(1, t.seep));
        if (Number.isFinite(t.seepCap)) st.seepCap = Math.max(0, Math.min(1, t.seepCap));
        if (typeof t.multiscale === 'boolean') st.multiscale = t.multiscale;
      },
      isMultiscale: () => st.multiscale,
      dyeReprojections: () => st.dyeReprojections,
      matchesDomain: domain => st.domainKey === domain.key,
      isActive: () => rt.isReady() && st.active && st.valid && (st.blendAlpha >= activeCutoff || st.targetBlend > 0.001),
      needsStep: () => st.needsStepAfterShift,
      blendWeight: () => (rt.isReady() && st.active && st.valid ? st.blendAlpha : 0),
      detailWeight: () => (rt.isReady() && st.active && st.valid ? detailWeightNow(st.detailTimer, detailTau) : 0),
      dyeTex: () => { const d = rt.getFbos().dye; return d ? d.read : null; },
      lastWrittenFbo: rt.getLastFbo,
      setPerf: rt.setPerf,
      didTransition() {
        const t = st.pendingTransition;
        st.pendingTransition = null;
        return t;
      },
      invalidate() {
        st.valid = false; st.active = false; st.blendAlpha = 0; st.targetBlend = 0;
        st.detailTimer = 0; st.stateAge = minDwellS; st.needsStepAfterShift = false;
        st.domainKey = null; st.pendingTransition = null;
        rt.setLastFbo(null);
        if (onInvalidateExtra) onInvalidateExtra();
      },
    };
  }
  return { st, methods };
}

/** Shared 2D gradient noise & 3-octave streamfunction for symmetry-equivariant curl cascades. */
export const ZOOM_NOISE_GLSL = `
vec2 zHash2(vec2 p) {
  vec2 q = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(q) * 43758.5453123) * 2.0 - 1.0;
}
float zGradNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(zHash2(i + vec2(0.0, 0.0)), f - vec2(0.0, 0.0));
  float b = dot(zHash2(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
  float c = dot(zHash2(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
  float d = dot(zHash2(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float zStreamRaw(vec2 q, float t) {
  return zGradNoise(q + vec2(0.14 * t, -0.09 * t))
    + 0.50 * zGradNoise(q * 2.03 + vec2(-0.22 * t, 0.17 * t) + vec2(7.3, -4.1))
    + 0.25 * zGradNoise(q * 4.07 + vec2(0.31 * t, 0.25 * t) + vec2(-11.7, 9.2));
}
`;

export function buildZoomVelBoxGLSL(vecType, dstVar, sampleCall) {
  return `    if (uVelBox > 0.0) {
      ${dstVar} = ${vecType}(0.0);
      for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) ${dstVar} += ${sampleCall};
      }
      ${dstVar} /= 9.0;
    }`;
}

export function buildZoomCurlDiffGLSL(fnCallPrefix, coordVar, epsExpr, argSuffix, denomScale = '') {
  return `  float pL = ${fnCallPrefix}(${coordVar} - vec2(${epsExpr}, 0.0)${argSuffix});
  float pR = ${fnCallPrefix}(${coordVar} + vec2(${epsExpr}, 0.0)${argSuffix});
  float pB = ${fnCallPrefix}(${coordVar} - vec2(0.0, ${epsExpr})${argSuffix});
  float pT = ${fnCallPrefix}(${coordVar} + vec2(0.0, ${epsExpr})${argSuffix});
  return vec2(pT - pB, -(pR - pL)) / max(1e-5, 2.0 * ${epsExpr}${denomScale} * freq);`;
}

/**
 * The rate at which a window lays a round soft spot, by the spot's level w = exp(-d²/r²) at the texel: slow in the
 * spot's skirt and fast in its middle (zBlendSplatInk lays 1 - exp(-w·rate) of the ink at every step).
 */
export const SOFT_RATE = Object.freeze({ skirt: 0.42, core: 1.55, from: 0.24, to: 0.80 });

/**
 * A stream's ink in a window: the ink of a nozzle that stands still in a stream (a jet's). A window laid a round soft
 * spot at every step (SOFT_RATE), and fluid that passed the nozzle left with a ribbon of them: the most ink in the
 * middle of the stream, less to its sides. Now a window paints the fluid that passes inside a line whole, in the
 * colour the ink had at the moment the fluid left. The line is where a ribbon of whole ink carries the light that the
 * soft spots' ribbon carried: it is no brighter than what it stands for, and as wide as that was at half its ink.
 *   rise, half: the level of that line (exp(-d²/r²) there, for a nozzle by itself) by the pace p of the flow where
 *     the fluid passed the nozzle, in spot radii a sixtieth of a second: rise·p / (p + half). Counted from SOFT_RATE
 *     to a hundredth of the ribbon's width; test/stream-ink.test.js counts it again. Slow fluid is inked further out
 *     than fast fluid, as the soft spots inked it: a slow stream is a broad lobe and a fast one a thin ribbon.
 *   far: the pace is asked no further from the nozzle's middle than this, in spot radii. The level falls fastest
 *     where the pace is least (a pace of 0.04 has its line 1.83 radii out, one of 0.16 at 1.43), and the fluid that
 *     passes a jet's flank far out is the slowest there is: asked where it passed, it stood inside a line of its own
 *     and took ink as a second band outside the ribbon, with a tooth to a step at its inner edge. Held to the line
 *     of the fluid at `far`, the flank is outside one outline and takes none.
 *   rim: half the width of the ribbon's side, in texels.
 *   whole: fluid that the step before covered by this much or more is in the ribbon's middle and is laid again whole;
 *     under it the fluid is at the ribbon's side and takes only what its cover wants (zStreamInk, "once").
 *   reach: how far from a texel a copy of the nozzle is asked, in spot radii. A tile lists a copy as far as a soft
 *     spot's ink goes, 3.74 radii; the fluid's way back is followed as far as this leaves beyond the nozzle's width.
 *   late: a lay that comes later than a sixtieth of a second after the one before follows the fluid's way back that
 *     many times as far, and a window's tiles list a stream's copy that many times as far (streamInkLate): the time
 *     between the two lays in sixtieths of a second, between the first of these and the second. The fluid goes at
 *     its own pace whatever the screen's rate is, so where thirty pictures a second are drawn a lay has twice the
 *     way to bridge. Held to a sixtieth's reach, each lay's piece ended short of the piece before it, and the
 *     ribbon was a row of beads again. In such a frame the window's dye is also carried once and not twice
 *     (LONG_FRAME_S, fluid-gl-step.js): two carries between two lays go a way of two legs where the lay asks one,
 *     and the new piece stood beside the one before it, a notch to a frame. Counted at his view on a clock of 30
 *     frames a second: 49 ribbed lines by the soft spots on the laptop and 17 on the iPad; 12 and 0 by this ink
 *     without the two rules (8 on the laptop and 13 on the iPad at 25); none with them at 45, 30 and 25, on the
 *     laptop, the iPad and a phone, on a clock whose frames are equally long. Not mended: at 20 the ribbon still
 *     breaks into shards downstream (5 ribbed lines; 6 before), and where frames come at uneven times (a thirtieth
 *     and a twentieth of a second by turns, as this Mac's WebKit draws his view off the screen) it swells at each
 *     long frame and breaks the same way.
 *   pace: the stream's pace is read between these for the line, in spot radii a sixtieth of a second: under the first
 *     the line would lie outside what a tile lists, and over the second it would close on the nozzle's middle.
 *   still: fluid slower than the first of these is at rest and takes the window's own soft spot, whole; from the
 *     second on it is a stream. Ink that gathers in fluid at rest has no side to keep sharp, and a round spot with a
 *     sharp rim there is a coin.
 *   fine: a nozzle whose radius is the first of these or less, in texels of the window's coarsest place, has no side
 *     to keep there and lays the window's own soft spot, whole, as every window did; from the second on it is a
 *     stream's. Under the first the fastest stream's line is nearer the nozzle's middle than the side is wide. By
 *     the coarsest place (zStreamCoarse: on the plane any texel, in the hyperbolic window the corner or the row
 *     furthest from where its chart is finest), so that one window lays all of a jet's copies by one law: the two
 *     laws differ by a tenth in the light of a young flow, and a window that drew the ribbon at one copy and the
 *     spot at another had the copies of one jet unlike. His view has the thinner nozzle 27 texels on the laptop,
 *     10.7 on the iPad and 6.8 on a phone.
 * The sphere's window lays no stream: it keeps the soft spot (jets.js marks no packet of the sphere's). Counted on
 * Sat 19 Dec 2026 with a ribbon in it: the soft spots had left no ribbed line in six deep views of the sphere, whose
 * zoom ends at 8x with 3.2 to 4.1 of the screen's pixels to a texel on the laptop and the iPad and 2 on a phone; the
 * ribbon made the sides steeper by 0 to 7 levels a pixel there; and at the scale of the whole sphere it made the
 * copies of one jet less alike (77.8 to 112.6 in a hundred on a phone, where the soft spot gives 89.9 to 104.1) and
 * a step of quality plainer (4.65 in a hundred of the picture's sharpness in one frame on the iPad's globe, where
 * the soft spot loses 3.63). Little to gain there and two checks lost: a zoomed sphere wants a finer window first.
 * What was tried on Sat 19 Dec 2026 before this, each measured at his view (∗238 in the band at 9.2×), and why it went:
 *   - a line by the piece's rate of 1.5 (blendInkIntoCurGLSL): twice as wide as the streak a window drew, with half
 *     as much light again;
 *   - less ink inside the line in a fast stream, as the soft spots had (0.89 of it at a radius a step), by the
 *     texel's pace and by the pace at the nozzle's own middle: every step's front stayed in the picture, a crest two
 *     levels in a hundred high and a step apart, because each step's fluid left at a level of its own;
 *   - the line by the texel's own pace: the ribbon's side had a tooth to a step, 1.3 device pixels high and carried
 *     down the stream (it strayed 0.5 to 0.7 px from an even line; the soft spots' row 1.0). A stream slows as it
 *     leaves the nozzle, and a step finds its fluid anywhere along that. Asked where the fluid passed (zStreamInk),
 *     the side strays 0.14 px;
 *   - one line for every pace (that of a radius a step): as even, but a slow stream's broad lobe became a thin tube
 *     inside its own older ink, with a sixth less light on the plane;
 *   - asked where the fluid passed, however far out: even at his view, but in the first seconds of a slow flow on the
 *     plane (∗632 at 7× and 8×, 2 to 4 seconds in) the band outside the ribbon had its tooth to a step, 15 to 35
 *     device pixels apart, where the soft spots drew none (3 to 5 ribbed lines in four of five views). The pace
 *     between the flow of the last lay and the flow of now, by when the fluid passed, left them as they were (4, 3,
 *     4, 5), and so did nothing that touched fluid at rest alone;
 *   - the pace at the nozzle's own middle, for all of its fluid: no teeth, and a ribbon far too thin with a dark
 *     core, because a jet's middle is several times faster than the fluid at its ribbon's side. `far` keeps the
 *     passing place for the fluid within 1.1 radii, which is all of the ribbon's side, and holds only the flank to
 *     one line: no ribbed line in those five views nor in eighteen older ones, and the side at his view as even as
 *     before (0.14 px).
 *   - the soft spot of fluid at rest laid for the time the dye was carried since the last lay, in sixtieths: where
 *     a step carries the dye for longer (the sphere's flatter charts carry it 1.85 sixtieths, and its window laid
 *     a stream then) that was 1.85 spots a lay, and a fine window's picture came a twentieth lighter than every
 *     window drew it. It is one spot a lay, as it was.
 * Three more things together took out the teeth that were left once the line stood still (0.31 px to 0.15; they were
 * not tried one by one there, and none of them did it while the line moved): fluid is painted once (zStreamInk), the
 * flow is read as a smooth surface (zInkFlow), and the way back goes by the flow at its middle, as the dye's own
 * trace does (hStreamBack, eStreamBack).
 */
export const STREAM_INK = Object.freeze({
  rise: 1.36, half: 1.53, far: 1.1, rim: 1.5, whole: 0.85, reach: 3.5,
  pace: Object.freeze([0.04, 2.5]), still: Object.freeze([0.04, 0.16]), fine: Object.freeze([3, 6]),
  late: Object.freeze([1, 3]),
});

/** For how long a window's dye was carried since ink was last laid into it, as a stream's ink is told: at most a twentieth of a second. */
export function streamInkGap(sinceInk) {
  return Math.max(0, Math.min(0.05, Number.isFinite(sinceInk) ? sinceInk : 0));
}

/** How many times further a lay follows the fluid's way back, and a tile lists a stream's copy, `gap` seconds after the lay before (STREAM_INK.late). */
export function streamInkLate(gap) {
  return Math.max(STREAM_INK.late[0], Math.min(STREAM_INK.late[1], 60 * (Number.isFinite(gap) ? gap : 0)));
}

/** Shared splat dye ink blend GLSL helper (used across E^2, H^2, and S^2 splat shaders). */
export const ZOOM_SPLAT_INK_GLSL = `
// The rate of a soft spot by its level (SOFT_RATE).
float zSoftRate(float w) { return mix(${SOFT_RATE.skirt.toFixed(2)}, ${SOFT_RATE.core.toFixed(2)}, smoothstep(${SOFT_RATE.from.toFixed(2)}, ${SOFT_RATE.to.toFixed(2)}, w)); }
vec4 zBlendSplatInk(vec4 cur, float wSum, vec4 colH, float boostScale, float boostCap) {
  if (wSum <= 1e-5) return cur;
  float isHard = colH.w >= 0.5 ? 1.0 : 0.0;
  float alphaGain = colH.w >= 0.5 ? 1.0 : max(0.5, 1.0 + colH.w);
  float effRate = isHard > 0.5 ? 0.14 : zSoftRate(wSum);
  float alpha = clamp(1.0 - exp(-wSum * effRate), 0.0, 1.0);
  vec3 boostedCol = mix(colH.rgb, max(colH.rgb, vec3(0.99)), smoothstep(0.06, 0.36, wSum) * clamp(boostScale * max(0.0, alphaGain - 1.0), 0.0, boostCap));
  vec3 srcRgb = clamp(boostedCol, 0.0, 1.0) * alpha;
  return vec4(clamp(srcRgb + cur.rgb * (1.0 - alpha), 0.0, 1.0), clamp(alpha + cur.a * (1.0 - alpha), 0.0, 1.0));
}
// The ink of a nozzle that stands still in a stream (STREAM_INK), in a window whose texels are many to the nozzle's
// width (where they are few it lays the soft spot it always did: zStreamCoarse).
// A round soft spot laid whole at every step showed there as a row of spots, one to a step, each as soft as the spot
// is wide; and ink that changes colour, laid whole in each step's colour, showed as a stair of bands. Here the nozzle
// is a place with a side: the line inside which a stream painted whole carries the light that the soft spots,
// summed over the nozzle's copies, gave a stream of the fluid's pace. Fluid that was inside it at any moment since ink
// was last laid is painted whole, so the steps join whatever the fluid's speed; its colour is the ink's at the moment
// it left, between the step before and this one, so a colour that changes runs evenly down the stream; and the side
// is a few texels wide at any zoom. Two nozzles whose soft spots ran together, a jet and its image in a mirror, are
// one place as they were; where two of different inks run together each has the texels in which it lies deeper,
// whichever is laid first.
//   nz: x one over the spot's radius squared; y the level of the nozzle's side (the soft spots' sum there); z how
//       much of the ink is the soft spot's (0 a stream; 1 fluid at rest, or a nozzle too small in this window to have
//       a side: the soft spot, whole); w half the side's width, as a level.
//   acc, of one ink at one texel: x the level, each copy's where the fluid's way since ink was last laid came nearest
//       to it; y the soft spots' sum at the texel itself (asked for fluid at rest only); z the level as x, by the way
//       the fluid came in the step before that, were the stream steady: what the last step laid on this fluid.
//   dom: the copy that gives most of the level: its share, the square of the texel's distance from it, and the
//       product of the way back with the texel's offset from it.
//   rank, of one texel through the inks of a step: x how deep the deepest stream's ink lies there so far (its level
//       over its side's), y how much of the texel the streams have painted.
// One copy of the nozzle. e2: the square of the texel's distance from it. back: the way to where the texel's fluid
// was when ink was last laid; eb its product with the texel's offset from the nozzle, b2 the square of its length.
// True where this copy now gives most of the level: the caller keeps where it stands (zStreamInk's \`mid\`).
bool zStreamCopy(inout vec3 acc, inout vec3 dom, float e2, float eb, float b2, vec4 nz) {
  float at = b2 > 1e-16 ? -eb / b2 : 0.0, t = clamp(at, 0.0, 1.0), u = clamp(at, 1.0, 2.0);
  float level = exp(-min(40.0, max(0.0, e2 + t * (2.0 * eb + t * b2)) * nz.x));
  acc.x += level;
  if (nz.z > 0.0) acc.y += exp(-min(40.0, e2 * nz.x));
  acc.z += exp(-min(40.0, max(0.0, e2 + u * (2.0 * eb + u * b2)) * nz.x));
  if (level <= dom.x) return false;
  dom = vec3(level, e2, eb);
  return true;
}
// A stream's nozzle in a window whose texel is \`cell\` wide, for a spot of radius r, where the fluid went \`b2\`
// (squared) in the \`gap\` seconds since ink was last laid. cut: how much of the way back is followed, \`late\` times
// as far as after a sixtieth of a second (streamInkLate).
// The nozzle's line for fluid that passed it at \`pace\`, in spot radii a sixtieth of a second: its level, and half
// the width of its side as a level, in a window whose texel is \`cell\` wide.
void zStreamLine(inout vec4 nz, float cell, float pace) {
  float paced = clamp(pace, ${STREAM_INK.pace[0].toFixed(3)}, ${STREAM_INK.pace[1].toFixed(3)});
  nz.y = ${STREAM_INK.rise.toFixed(3)} * paced / (paced + ${STREAM_INK.half.toFixed(3)});
  // (a nozzle by itself has its side sqrt(ln(1 / level)) spot radii out; two that meet have it ln 2 further, squared)
  nz.w = nz.y * clamp(${(2 * STREAM_INK.rim).toFixed(3)} * sqrt(log(1.0 / nz.y)) * cell * sqrt(nz.x), 0.05, 0.9);
}
// How far a nozzle of radius r is from having a side to keep, in a window whose coarsest texel is \`wide\` across: 0
// where the texels are many to its radius, 1 where they are few (STREAM_INK.fine), and there it lays the window's own
// soft spot, whole, as fluid at rest takes it. By the coarsest texel, so that one window lays a jet's copies by one law.
float zStreamCoarse(float r, float wide) {
  return 1.0 - smoothstep(${STREAM_INK.fine[0].toFixed(3)}, ${STREAM_INK.fine[1].toFixed(3)}, r / max(wide, 1e-24));
}
void zStreamNozzle(float r, float cell, float coarse, float b2, float gap, float late, out vec4 nz, out float cut) {
  float inv = 1.0 / max(r * r, 1e-24);
  float pace = sqrt(b2 * inv) / max(60.0 * gap, 1e-3);
  nz = vec4(inv, 0.0, max(coarse, 1.0 - smoothstep(${STREAM_INK.still[0].toFixed(3)}, ${STREAM_INK.still[1].toFixed(3)}, pace)), 0.0);
  // (the line by the texel's own pace, for how far its way back is followed; zStreamInk asks the pace again where
  // the fluid passes the nozzle)
  zStreamLine(nz, cell, pace);
  cut = min(1.0, max(0.0, ${STREAM_INK.reach.toFixed(3)} * late - sqrt(log(1.0 / nz.y) + 0.6931472)) * r * inversesqrt(max(b2, 1e-24)));
}
// The flow that carried the dye, at a texel of the ink. The fluid's grid is several times coarser than the ink's, and
// a read between its values has a corner at each of its cells, where a ribbon's side stands by what the flow says of
// the fluid's way. Here the read is a cubic B-spline of the grid's values, smooth to its second derivative, by four
// reads of a texture that gives the mean of four values.
vec2 zInkFlow(sampler2D flow, vec2 uv) {
  vec2 size = vec2(textureSize(flow, 0)), at = uv * size - 0.5, i = floor(at), f = at - i, g = 1.0 - f;
  vec2 w0 = g * g * g / 6.0, w3 = f * f * f / 6.0, w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0;
  vec2 lo = w0 + w1, hi = 1.0 - lo;
  vec2 a = (i - 0.5 + w1 / lo) / size, b = (i + 1.5 + w3 / hi) / size;
  return lo.y * (lo.x * textureLod(flow, a, 0.0).xy + hi.x * textureLod(flow, vec2(b.x, a.y), 0.0).xy)
    + hi.y * (lo.x * textureLod(flow, vec2(a.x, b.y), 0.0).xy + hi.x * textureLod(flow, b, 0.0).xy);
}
// How the ink's colour has changed since the step before: what packInkWas wrote.
vec3 zInkWas(float packed) {
  if (packed < 0.5) return vec3(0.0);
  float b = floor(packed / 16384.0), g = floor((packed - b * 16384.0) / 128.0), r = packed - b * 16384.0 - g * 128.0;
  return (vec3(r, g, b) - 64.0) * ${(INK_WAS_SPAN / 63).toFixed(8)};
}
// What one ink lays at a texel, of its copies' sum. b2: the square of the way back that was followed, \`cut\` of the
// whole; flow: the flow that carried the dye; mid, uv, backUv: in that flow's square, where the copy that gives most
// of the level stands, where the texel does, and the whole way back; coarse: how far the nozzle is from having a
// side to keep in this window (zStreamCoarse); mask: what a window's own edge leaves of it; was: the ink's change of
// colour since the step before (packInkWas).
vec4 zStreamInk(vec4 cur, inout vec2 rank, vec3 acc, vec3 dom, float b2, float cut, vec4 nz, float cell, float coarse, sampler2D flow, vec2 mid, vec2 uv, vec2 backUv, float mask, vec3 rgb, float was) {
  // The line, by the pace of the flow where this fluid passes the nozzle: where the line of its way comes nearest to
  // the middle of the copy that gives most of the level (behind it, or ahead where it has yet to pass), and no
  // further from that middle than \`far\` radii. Every piece of fluid that goes one way past the nozzle is then held
  // to one line, in whichever step it passes and wherever a step finds it; and the fluid that passes further out than
  // \`far\` is held to the line of the fluid at \`far\` on its side, so the nozzle has one outline there however slow
  // the fluid beyond is. What each other way of asking left in the picture is listed at STREAM_INK.
  if (acc.x > 0.003) {
    float at = b2 > 1e-16 ? -dom.z / b2 : 0.0;
    float off = sqrt(max(0.0, dom.y - at * at * b2));
    vec2 place = clamp(mix(mid, uv + at * cut * backUv, min(1.0, ${STREAM_INK.far.toFixed(3)} * inversesqrt(nz.x) / max(off, 1e-9))), vec2(0.0), vec2(1.0));
    float pace = length(zInkFlow(flow, place)) * sqrt(nz.x) / 60.0;
    // (fluid at rest takes the window's soft spot only where the fluid that passes the nozzle is at rest too: slow
    // fluid beside a stream takes no half ink)
    nz.z = max(coarse, nz.z * (1.0 - smoothstep(${STREAM_INK.still[0].toFixed(3)}, ${STREAM_INK.still[1].toFixed(3)}, pace)));
    zStreamLine(nz, cell, pace);
  }
  float brink = nz.y, depth = acc.x / brink;
  float cover = smoothstep(brink - nz.w, brink + nz.w, acc.x);
  float soft = max(1e-4, min(0.9, 2.0 * nz.w / brink) * max(depth, rank.x));
  float ribbon = cover * (1.0 - rank.y * (1.0 - smoothstep(rank.x - soft, rank.x + soft, depth)));
  // Once. The nozzle is wider than a step is long, so the same fluid is under it for several steps, and a side laid
  // again at each of them hardens until it shows the texels. What the last step laid on this fluid is there already
  // (unless an ink before this one has the texel now): a side takes only what is wanting of its cover, and the sum
  // over the steps is the cover itself, wherever in a step the fluid passed. The middle is laid again whole, in the
  // ink's colour of now.
  float had = (1.0 - rank.y) * smoothstep(brink - nz.w, brink + nz.w, acc.z);
  float fresh = max(ribbon * smoothstep(${STREAM_INK.whole.toFixed(2)}, 1.0, had), clamp((ribbon - had) / max(1.0 - had, 1e-3), 0.0, 1.0));
  rank = vec2(max(rank.x, depth), 1.0 - (1.0 - rank.y) * (1.0 - cover));
  // (fluid at rest, and a nozzle too small in this window to have a side, take the window's own soft spot at the
  // window's own rate: one spot a lay, however long the dye was carried between two)
  float spot = min(1.2, acc.y);
  float alpha = clamp(mask * mix(fresh, 1.0 - exp(-spot * zSoftRate(spot)), nz.z), 0.0, 1.0);
  // (when the fluid left: by the copy that gives most of the level, the nozzle's side is a circle round that copy)
  float out2 = log(max(acc.x, 1e-9) / (brink * max(dom.x, 1e-9))) / nz.x;
  float left = b2 > 1e-16 ? clamp((-dom.z - sqrt(max(0.0, dom.z * dom.z - b2 * (dom.y - out2)))) / b2, 0.0, 1.0) : 0.0;
  vec3 ink = clamp(rgb + (1.0 - nz.z) * cut * left * zInkWas(was), 0.0, 1.0);
  return vec4(clamp(ink * alpha + cur.rgb * (1.0 - alpha), 0.0, 1.0), clamp(alpha + cur.a * (1.0 - alpha), 0.0, 1.0));
}
`;

/** What a window's ink asks of the step besides its spots: the flow that last carried its dye, and for how long. */
export const STREAM_INK_UNIFORMS = 'uniform sampler2D uInkFlow;\nuniform float uInkGap;\nuniform float uInkLate;\n';

// packSplatPktMeta stores [start, end). Each packet has one dye radius
// shared by all of its copies. Visit only those copies, in blend order.
// `stream`: a statement that adds the i-th copy of a stream's ink to `acc` and `dom` (zStreamCopy), where the shader
// has `cell` and `back2`, and the nozzle's `nz` and `cut`; `streamVars`: what that statement keeps of the copy that
// gives most of the level, declared; `streamMid`: where that copy stands in the flow's square, from it; `streamWide`:
// the window's coarsest texel, in the length the radius is in (zStreamCoarse).
export function buildZoomSplatPktLoopGLSL({ maxPkt, maxCopy, copies, argExpr, boostScale, boostCap, stream = null, streamVars = '', streamMid = 'vec2(0.5)', streamWide = 'cell' }) {
  return `  ${stream ? 'vec2 rank = vec2(0.0);\n  ' : ''}for (int p = 0; p < ${maxPkt}; p++) {
    if (p >= uPktCount) break;
    vec2 rng = uPktRange[p]; int i0 = int(rng.x + 0.5), i1 = int(rng.y + 0.5);
    vec4 colH = uPktColor[p];
    float isHard = colH.w >= 0.5 ? 1.0 : 0.0, wSum = 0.0;
    int iStart = max(i0, 0), iEnd = min(i1, min(uCopyCount, ${maxCopy}));
    if (iStart >= iEnd) continue;
    float radius = max(${copies}[iStart].w, minR);
    float r2 = max(1e-6, radius * radius);${stream ? `
    if (colH.w < ${STREAM_GAIN_CUT}) {
      vec3 acc = vec3(0.0), dom = vec3(0.0);
      vec4 nz;
      float cut;
      ${streamVars}
      float coarse = zStreamCoarse(radius, ${streamWide});
      zStreamNozzle(radius, cell, coarse, back2, uInkGap, uInkLate, nz, cut);
      for (int i = iStart; i < iEnd; i++) { ${stream} }
      cur = zStreamInk(cur, rank, acc, dom, cut * cut * back2, cut, nz, cell, coarse, uInkFlow, ${streamMid}, uv, backUv, 1.0, colH.rgb, ${STREAM_GAIN.toFixed(1)} - colH.w);
      continue;
    }` : ''}
    for (int i = iStart; i < iEnd; i++) {
      float arg = ${argExpr};
      if (isHard > 0.5) { if (arg < 1.0) wSum += 1.0 - smoothstep(0.42, 1.0, arg); }
      else wSum += arg < 14.0 ? exp(-arg) : 0.0;
    }
    cur = zBlendSplatInk(cur, min(1.2, wSum), colH, ${boostScale}, ${boostCap});
  }`;
}

/** Build the 5-tap Catmull-Rom + unsharp-clamped (or 4-tap C2 cubic B-spline when crisp==0) dye sampler GLSL function. */
export function buildSampleCrispGLSL({ fnName = 'sampleDyeCrisp', domainClamp = false, fixedCrisp = null } = {}) {
  const params = domainClamp
    ? 'sampler2D tex, vec2 uv, float res, int domainType, float crisp'
    : (fixedCrisp !== null ? 'sampler2D tex, vec2 uv, float res' : 'sampler2D tex, vec2 uv, float res, float crisp');
  const clampEdge = domainClamp
    ? `  if (domainType == 1) { tc0.y = clamp(tc0.y, eps, hi); tc12.y = clamp(tc12.y, eps, hi); tc3.y = clamp(tc3.y, eps, hi); }
  else if (domainType == 2) { tc0 = clamp(tc0, vec2(eps), vec2(hi)); tc12 = clamp(tc12, vec2(eps), vec2(hi)); tc3 = clamp(tc3, vec2(eps), vec2(hi)); }`
    : `  tc0 = clamp(tc0, vec2(eps), vec2(hi)); tc12 = clamp(tc12, vec2(eps), vec2(hi)); tc3 = clamp(tc3, vec2(eps), vec2(hi));`;
  const bsplineClamp = domainClamp
    ? `    if (domainType == 1) { bh0.y = clamp(bh0.y, eps, hi); bh1.y = clamp(bh1.y, eps, hi); }
    else if (domainType == 2) { bh0 = clamp(bh0, vec2(eps), vec2(hi)); bh1 = clamp(bh1, vec2(eps), vec2(hi)); }`
    : `    bh0 = clamp(bh0, vec2(eps), vec2(hi)); bh1 = clamp(bh1, vec2(eps), vec2(hi));`;
  const smoothBsplineBranch = fixedCrisp !== null ? '' : `
  if (crisp <= 1e-4) {
    vec2 bPos = (${domainClamp ? 'uv' : 'clamp(uv, vec2(eps), vec2(hi))'}) * res;
    vec2 bIdx = floor(bPos - 0.5) + 0.5;
    vec2 bf = bPos - bIdx;
    vec2 bf2 = bf * bf, bf3 = bf2 * bf;
    vec2 bg0 = (1.0 - 3.0 * bf + 3.0 * bf2 - bf3) * (1.0 / 6.0);
    vec2 bg1 = (4.0 - 6.0 * bf2 + 3.0 * bf3) * (1.0 / 6.0);
    vec2 bg3 = bf3 * (1.0 / 6.0);
    vec2 bg01 = bg0 + bg1;
    vec2 bg23 = 1.0 - bg01;
    vec2 bh0 = (bIdx - 1.0 + bg1 / max(vec2(1e-5), bg01)) / res;
    vec2 bh1 = (bIdx + 1.0 + bg3 / max(vec2(1e-5), bg23)) / res;
${bsplineClamp}
    vec4 bs00 = textureLod(tex, vec2(bh0.x, bh0.y), 0.0);
    vec4 bs10 = textureLod(tex, vec2(bh1.x, bh0.y), 0.0);
    vec4 bs01 = textureLod(tex, vec2(bh0.x, bh1.y), 0.0);
    vec4 bs11 = textureLod(tex, vec2(bh1.x, bh1.y), 0.0);
    return clamp(mix(mix(bs00, bs10, bg23.x), mix(bs01, bs11, bg23.x), bg23.y), vec4(0.0), vec4(1.0));
  }`;
  return `
vec4 ${fnName}(${params}) {
  float eps = 0.5 / max(1.0, res), hi = 1.0 - eps;${smoothBsplineBranch}
` + buildCatmull5TapGLSL({
  uvExpr: domainClamp ? 'uv' : 'clamp(uv, vec2(eps), vec2(hi))',
  resExpr: 'res',
  prepCoords: clampEdge,
  sharpExpr: fixedCrisp !== null ? fixedCrisp : 'crisp',
}) + `
  return clamp(resCol, vec4(0.0), vec4(1.0));
}
`;
}

const CLAMP_VEL_GLSL = clampVelGLSL('vel');

/** Build low-frequency parent dye anchoring + border blend GLSL block. */
export function buildDyeAnchorBlock({
  guardAndSample,
  smoothTex = 'uDye',
  blurRadius = '10.0 * uTexelSize',
  edgeWidth = '0.025',
  edgeMix = '0.25',
  postMask = '',
}) {
  return `${guardAndSample}
    vec2 r = ${blurRadius};
    vec2 rIn = 0.45 * r, rDiag = 0.70710678 * r;
    // The anchor subtracts this average every step. A negative frequency
    // response feeds ripples back into the dye. Keep more weight at the
    // centre than on both rings together, for every radius and direction.
    vec4 dyeSmooth = 0.58 * cur
      + 0.06 * (
        texture(${smoothTex}, clamp(uv + vec2(rIn.x, 0.0), 0.0, 1.0)) +
        texture(${smoothTex}, clamp(uv - vec2(rIn.x, 0.0), 0.0, 1.0)) +
        texture(${smoothTex}, clamp(uv + vec2(0.0, rIn.y), 0.0, 1.0)) +
        texture(${smoothTex}, clamp(uv - vec2(0.0, rIn.y), 0.0, 1.0))
      )
      + 0.045 * (
        texture(${smoothTex}, clamp(uv + vec2(rDiag.x, rDiag.y), 0.0, 1.0)) +
        texture(${smoothTex}, clamp(uv + vec2(-rDiag.x, rDiag.y), 0.0, 1.0)) +
        texture(${smoothTex}, clamp(uv + vec2(rDiag.x, -rDiag.y), 0.0, 1.0)) +
        texture(${smoothTex}, clamp(uv + vec2(-rDiag.x, -rDiag.y), 0.0, 1.0))
      );
    // Across an edge, even a positive blur can ask for a push past the
    // parent or away from it. Project the correction onto the segment
    // from this texel to its parent, keeping premultiplied RGBA together.
    vec4 toward = parentCol - cur;
    float pull = clamp(dot(parentCol - dyeSmooth, toward) / max(dot(toward, toward), 1e-8), 0.0, 1.0);
    cur = mix(cur, parentCol, pull * clamp(max(uAnchorRate * uDt, uDyeLock), 0.0, 0.78));
    float edgeDist = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
    float wEdge = 1.0 - smoothstep(0.0, ${edgeWidth}, edgeDist);
    cur = mix(cur, parentCol, wEdge * ${edgeMix});
    // Bare ground soaks up thin ink, up to a cap: the dim floor of the Jets' look (jets.js, seepCap). Only the base picture
    // soaks by itself, and a window had its floor by the pull above, which at one scale is no stronger than the fading: its
    // ground stood at half the base's, and leapt when a drag took the window off. Here it soaks from the base's ink.
    float bare = uSeepCap - cur.a;
    if (uSeepRate > 0.0 && bare > 0.0 && parentCol.a > 1e-4)
      cur = clamp(cur + min(bare, uSeepRate * parentCol.a) * vec4(parentCol.rgb / parentCol.a, 1.0), vec4(0.0), vec4(1.0));${postMask ? '\n' + postMask : ''}`;
}

function buildZoomCurlFS({ commonGlsl = '', lamFn = null, winUniforms = false } = {}) {
  const metric = !!lamFn;
  const uDecl = winUniforms ? 'uniform int uWinMode;\nuniform vec2 uWinCenter;\nuniform vec2 uWinHalf;\n' : (metric ? 'uniform float uHalfR;\n' : '');
  const lCall = (uvExpr) => (winUniforms ? `${lamFn}(${uvExpr}, uWinMode, uWinCenter, uWinHalf)` : `${lamFn}(${uvExpr}, uHalfR)`);
  return `${GLSL_HDR}uniform sampler2D uVelocity;\nuniform vec2 uTexelSize;\n${uDecl}out vec4 o;\n${commonGlsl}void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
${metric ? `  float hx = uTexelSize.x, hy = uTexelSize.y; vec2 uvLo = 0.5 * uTexelSize, uvHi = vec2(1.0) - uvLo;
  float vL = texture(uVelocity, uv - vec2(hx, 0.0)).y, vR = texture(uVelocity, uv + vec2(hx, 0.0)).y;
  float vB = texture(uVelocity, uv - vec2(0.0, hy)).x, vT = texture(uVelocity, uv + vec2(0.0, hy)).x;
  float lL = ${lCall('clamp(uv - vec2(hx, 0.0), uvLo, uvHi)')}, lR = ${lCall('clamp(uv + vec2(hx, 0.0), uvLo, uvHi)')};
  float lB = ${lCall('clamp(uv - vec2(0.0, hy), uvLo, uvHi)')}, lT = ${lCall('clamp(uv + vec2(0.0, hy), uvLo, uvHi)')};
  float lC = ${lCall('uv')};
  float curl = 0.5 * ((lR * vR - lL * vL) - (lT * vT - lB * vB)) / (lC * lC);`
    : `  float vL = texture(uVelocity, uv - vec2(uTexelSize.x, 0.0)).y, vR = texture(uVelocity, uv + vec2(uTexelSize.x, 0.0)).y;
  float vB = texture(uVelocity, uv - vec2(0.0, uTexelSize.y)).x, vT = texture(uVelocity, uv + vec2(0.0, uTexelSize.y)).x;
  float curl = 0.5 * ((vR - vL) - (vT - vB));`}
  o = vec4(curl, 0.0, 0.0, 1.0);
}`;
}

function buildZoomDivFS({ commonGlsl = '', lamFn = null, winUniforms = false } = {}) {
  const metric = !!lamFn;
  const uDecl = winUniforms ? 'uniform int uWinMode;\nuniform vec2 uWinCenter;\nuniform vec2 uWinHalf;\n' : (metric ? 'uniform float uHalfR;\n' : '');
  const lCall = (uvExpr) => (winUniforms ? `${lamFn}(${uvExpr}, uWinMode, uWinCenter, uWinHalf)` : `${lamFn}(${uvExpr}, uHalfR)`);
  return `${GLSL_HDR}uniform sampler2D uVelocity;\nuniform vec2 uTexelSize;\n${uDecl}out vec4 o;\n${commonGlsl}void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
${metric ? `  float hx = uTexelSize.x, hy = uTexelSize.y; vec2 uvLo = 0.5 * uTexelSize, uvHi = vec2(1.0) - uvLo;
  float vL = texture(uVelocity, uv - vec2(hx, 0.0)).x, vR = texture(uVelocity, uv + vec2(hx, 0.0)).x;
  float vB = texture(uVelocity, uv - vec2(0.0, hy)).y, vT = texture(uVelocity, uv + vec2(0.0, hy)).y;
  float lL = ${lCall('clamp(uv - vec2(hx, 0.0), uvLo, uvHi)')}, lR = ${lCall('clamp(uv + vec2(hx, 0.0), uvLo, uvHi)')};
  float lB = ${lCall('clamp(uv - vec2(0.0, hy), uvLo, uvHi)')}, lT = ${lCall('clamp(uv + vec2(0.0, hy), uvLo, uvHi)')};
  o = vec4(0.5 * ((lR * vR - lL * vL) + (lT * vT - lB * vB)), 0.0, 0.0, 1.0);`
    : `  float vL = texture(uVelocity, uv - vec2(uTexelSize.x, 0.0)).x, vR = texture(uVelocity, uv + vec2(uTexelSize.x, 0.0)).x;
  float vB = texture(uVelocity, uv - vec2(0.0, uTexelSize.y)).y, vT = texture(uVelocity, uv + vec2(0.0, uTexelSize.y)).y;
  o = vec4(0.5 * ((vR - vL) + (vT - vB)), 0.0, 0.0, 1.0);`}
}`;
}

function buildZoomPressureFS({ sizeUniform = 'int uRes', damped = true } = {}) {
  const szName = sizeUniform.startsWith('ivec2') ? sizeUniform.trim().split(/\s+/)[1] : '';
  const boundCond = szName
    ? `px.x <= 0 || px.y <= 0 || px.x >= ${szName}.x - 1 || px.y >= ${szName}.y - 1`
    : 'px.x <= 0 || px.y <= 0 || px.x >= uRes - 1 || px.y >= uRes - 1';
  return `${GLSL_HDR}uniform sampler2D uPressure;\nuniform sampler2D uDivergence;\nuniform vec2 uTexelSize;\nuniform ${sizeUniform};\nuniform float uWarmScale;\nout vec4 o;\nvoid main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  if (${boundCond}) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }
  vec2 uv = gl_FragCoord.xy * uTexelSize;
  float pL = uWarmScale * texture(uPressure, uv - vec2(uTexelSize.x, 0.0)).x;
  float pR = uWarmScale * texture(uPressure, uv + vec2(uTexelSize.x, 0.0)).x;
  float pB = uWarmScale * texture(uPressure, uv - vec2(0.0, uTexelSize.y)).x;
  float pT = uWarmScale * texture(uPressure, uv + vec2(0.0, uTexelSize.y)).x;
  float div = texelFetch(uDivergence, px, 0).x;
${damped ? `  float p = 0.25 * (pL + pR + pB + pT - div);\n  o = vec4(mix(uWarmScale * texelFetch(uPressure, px, 0).x, p, 0.85), 0.0, 0.0, 1.0);`
    : '  o = vec4(0.25 * (pL + pR + pB + pT - div), 0.0, 0.0, 1.0);'}
}`;
}

function buildZoomGradSubFS({ commonGlsl = '', lamFn = null, winUniforms = false } = {}) {
  const metric = !!lamFn;
  const uDecl = winUniforms ? 'uniform int uWinMode;\nuniform vec2 uWinCenter;\nuniform vec2 uWinHalf;\n' : (metric ? 'uniform float uHalfR;\n' : '');
  const lCall = winUniforms ? `${lamFn}(uv, uWinMode, uWinCenter, uWinHalf)` : `${lamFn}(uv, uHalfR)`;
  return `${GLSL_HDR}uniform sampler2D uPressure;\nuniform sampler2D uVelocity;\nuniform vec2 uTexelSize;\n${uDecl}out vec4 o;\n${commonGlsl}void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
  float pL = texture(uPressure, uv - vec2(uTexelSize.x, 0.0)).x, pR = texture(uPressure, uv + vec2(uTexelSize.x, 0.0)).x;
  float pB = texture(uPressure, uv - vec2(0.0, uTexelSize.y)).x, pT = texture(uPressure, uv + vec2(0.0, uTexelSize.y)).x;
  vec2 grad = 0.5 * vec2(pR - pL, pT - pB);
  vec2 vel = texture(uVelocity, uv).xy - ${metric ? `grad / ${lCall}` : 'grad'};
${CLAMP_VEL_GLSL}
  o = vec4(vel, 0.0, 1.0);
}`;
}

function rk2TraceGlsl(lamFn, suffix = '', sign = '-', winUniforms = false) {
  if (!lamFn) {
    return `  vec2 uvMid${suffix} = clamp(uv ${sign} (0.5 * uDt * uInvSpan) * v0, uvLo, uvHi);
  vec2 vMid${suffix} = texture(uVelocity, uvMid${suffix}).xy;
  vec2 uvOut${suffix} = clamp(uv ${sign} (uDt * uInvSpan) * vMid${suffix}, uvLo, uvHi);`;
  }
  const lCall = (uvExpr) => (winUniforms ? `${lamFn}(${uvExpr}, uWinMode, uWinCenter, uWinHalf)` : `${lamFn}(${uvExpr}, uHalfR)`);
  return `  vec2 uvMid${suffix} = clamp(uv ${sign} (0.5 * uDt * inv2R / l0) * v0, uvLo, uvHi);
  float lMid${suffix} = ${lCall(`uvMid${suffix}`)};
  vec2 vMid${suffix} = texture(uVelocity, uvMid${suffix}).xy;
  vec2 uvOut${suffix} = clamp(uv ${sign} (uDt * inv2R / lMid${suffix}) * vMid${suffix}, uvLo, uvHi);`;
}

function buildZoomAdvectVelFS({ commonGlsl = '', lamFn = null, winUniforms = false } = {}) {
  const metric = !!lamFn;
  const uDecl = winUniforms ? 'uniform int uWinMode;\nuniform vec2 uWinCenter;\nuniform vec2 uWinHalf;' : (metric ? 'float uHalfR;' : 'float uInvSpan;');
  const initInv = winUniforms
    ? `  vec2 inv2R = 0.5 / max(vec2(1e-4), uWinHalf);\n  float l0 = ${lamFn}(uv, uWinMode, uWinCenter, uWinHalf);`
    : (metric ? `  float inv2R = 0.5 / max(1e-4, uHalfR);\n  float l0 = ${lamFn}(uv, uHalfR);` : '');
  return `${GLSL_HDR}uniform sampler2D uVelocity;\nuniform vec2 uTexelSize;\nuniform float uDt;\n${winUniforms ? uDecl : `uniform ${uDecl}`}\nuniform float uDissip;\nout vec4 o;\n${commonGlsl}void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize, uvLo = 0.5 * uTexelSize, uvHi = vec2(1.0) - 0.5 * uTexelSize;
${initInv}
  vec2 v0 = texture(uVelocity, uv).xy;
${rk2TraceGlsl(lamFn, '', '-', winUniforms)}
  vec2 vel = uDissip * texture(uVelocity, uvOut).xy;
${CLAMP_VEL_GLSL}
  o = vec4(vel, 0.0, 1.0);
}`;
}

const SEEP_UNIFORMS = 'uniform float uSeepRate;\nuniform float uSeepCap;\n';

function buildZoomAdvectDyeFS({
  commonGlsl = '', extraGlsl = '', lamFn = null, winUniforms = false, parentSampler = 'sampler2D uParentDye',
  extraUniforms = '', anchorUniforms = '', anchorCond = 'uAnchorParent != 0', anchorBody = '',
} = {}) {
  const metric = !!lamFn;
  const uDecl = winUniforms ? 'uniform int uWinMode;\nuniform vec2 uWinCenter;\nuniform vec2 uWinHalf;' : `uniform ${metric ? 'float uHalfR' : 'float uInvSpan'};`;
  const initInv = winUniforms
    ? `  vec2 inv2R = 0.5 / max(vec2(1e-4), uWinHalf);\n  float l0 = ${lamFn}(uv, uWinMode, uWinCenter, uWinHalf);`
    : (metric ? `  float inv2R = 0.5 / max(1e-4, uHalfR);\n  float l0 = ${lamFn}(uv, uHalfR);` : '');
  return `${GLSL_HDR}uniform sampler2D uVelocity;\nuniform sampler2D uDye;\nuniform ${parentSampler};\nuniform vec2 uTexelSize;\nuniform float uDt;\n${uDecl}\nuniform float uDissip;\nuniform int uAnchorParent;\n${SEEP_UNIFORMS}${extraUniforms}${anchorUniforms}out vec4 o;\n${commonGlsl}${extraGlsl}void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize, uvLo = 0.5 * uTexelSize, uvHi = vec2(1.0) - 0.5 * uTexelSize;
${initInv}
  vec2 v0 = texture(uVelocity, uv).xy;
${rk2TraceGlsl(lamFn, '', '-', winUniforms)}
  vec4 cur = clamp(uDissip * texture(uDye, uvOut), vec4(0.0), vec4(1.0));
  if (${anchorCond}) {\n${anchorBody}\n  }
  o = cur;
}`;
}

function buildZoomMacCormackDyeFS({
  commonGlsl = '', extraGlsl = '', lamFn = null, winUniforms = false, parentSampler = 'sampler2D uParentDye',
  sizeUniform = 'int uRes', extraUniforms = '', anchorUniforms = '', anchorCond = null, anchorBody = '',
} = {}) {
  const metric = !!lamFn;
  const szExpr = sizeUniform.startsWith('ivec2') ? (sizeUniform.includes('uSize') ? 'uSize' : sizeUniform.split(/\s+/)[1]) : 'ivec2(uRes)';
  const anchored = anchorCond ? `  if (${anchorCond}) {\n${anchorBody}\n  }` : anchorBody;
  const uDecl = winUniforms ? 'uniform int uWinMode;\nuniform vec2 uWinCenter;\nuniform vec2 uWinHalf;' : `uniform ${metric ? 'float uHalfR' : 'float uInvSpan'};`;
  const initInv = winUniforms
    ? `  vec2 inv2R = 0.5 / max(vec2(1e-4), uWinHalf);\n  float l0 = ${lamFn}(uv, uWinMode, uWinCenter, uWinHalf);`
    : (metric ? `  float inv2R = 0.5 / max(1e-4, uHalfR);\n  float l0 = ${lamFn}(uv, uHalfR);` : '');
  return `${GLSL_HDR}uniform sampler2D uVelocity;\nuniform sampler2D uDye;\nuniform sampler2D uDyeHat;\nuniform ${parentSampler};\nuniform vec2 uTexelSize;\nuniform ${sizeUniform};\nuniform float uDt;\n${uDecl}\nuniform float uDissip;\n${SEEP_UNIFORMS}${extraUniforms}${anchorUniforms}out vec4 o;\n${commonGlsl}${extraGlsl}void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = (vec2(ij) + 0.5) * uTexelSize, uvLo = 0.5 * uTexelSize, uvHi = vec2(1.0) - 0.5 * uTexelSize;
${initInv}
  vec2 v0 = texture(uVelocity, uv).xy;
${rk2TraceGlsl(lamFn, 'B', '-', winUniforms)}
${rk2TraceGlsl(lamFn, 'F', '+', winUniforms)}
  vec4 phi0 = texelFetch(uDye, ij, 0), phiHat = texelFetch(uDyeHat, ij, 0);
  vec4 phiCorr = phiHat + 0.5 * (phi0 - texture(uDyeHat, uvOutF));
  ivec2 sz = ${szExpr};
  ivec2 b0 = clamp(ivec2(floor(uvOutB * vec2(sz) - 0.5)), ivec2(0), sz - 2);
  vec4 s00 = texelFetch(uDye, b0, 0), s10 = texelFetch(uDye, b0 + ivec2(1, 0), 0);
  vec4 s01 = texelFetch(uDye, b0 + ivec2(0, 1), 0), s11 = texelFetch(uDye, b0 + ivec2(1, 1), 0);
  vec4 cur = clamp(uDissip * clamp(phiCorr, min(min(s00, s10), min(s01, s11)), max(max(s00, s10), max(s01, s11))), vec4(0.0), vec4(1.0));
${anchored}
  o = cur;
}`;
}

function buildZoomVorticityCascadeFS({
  commonGlsl = '', extraGlsl = '', extraUniforms = '', coordInit = '',
  parentVelBlock = '', flowRefExpr = 'max(length(vel), length(parentVel))',
  cascadeBody = '', hasParentVel = true, postMask = '', lazyNeighbors = false,
} = {}) {
  const readNbrs = `    vL = texture(uVelocity, uv - vec2(uTexelSize.x, 0.0)).xy; vR = texture(uVelocity, uv + vec2(uTexelSize.x, 0.0)).xy;
    vB = texture(uVelocity, uv - vec2(0.0, uTexelSize.y)).xy; vT = texture(uVelocity, uv + vec2(0.0, uTexelSize.y)).xy;`;
  const anchorVelBlock = hasParentVel
    ? `  vec2 r = 5.0 * uTexelSize;
  vec2 velSmooth = 0.2 * (vel + texture(uVelocity, clamp(uv + vec2(r.x, 0.0), 0.0, 1.0)).xy + texture(uVelocity, clamp(uv - vec2(r.x, 0.0), 0.0, 1.0)).xy + texture(uVelocity, clamp(uv + vec2(0.0, r.y), 0.0, 1.0)).xy + texture(uVelocity, clamp(uv - vec2(0.0, r.y), 0.0, 1.0)).xy);
  vel = mix(velSmooth, parentVel, clamp(max(3.4 * uDt, uVelLock), 0.0, 0.85)) + (vel - velSmooth) * 0.992;
  float wEdge = 1.0 - smoothstep(0.0, 0.08, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
  vel = mix(vel, parentVel, wEdge * 0.65);`
    : `  if (uVelLock > 0.001) {
    vec2 r = 4.0 * uTexelSize;
    vec2 velSmooth = 0.2 * (vel + texture(uVelocity, clamp(uv + vec2(r.x, 0.0), 0.0, 1.0)).xy + texture(uVelocity, clamp(uv - vec2(r.x, 0.0), 0.0, 1.0)).xy + texture(uVelocity, clamp(uv + vec2(0.0, r.y), 0.0, 1.0)).xy + texture(uVelocity, clamp(uv - vec2(0.0, r.y), 0.0, 1.0)).xy);
    vel = mix(vel, velSmooth, clamp(uVelLock, 0.0, 0.65));
  }
  float wEdge = 1.0 - smoothstep(0.0, 0.08, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
  vel *= (1.0 - 0.45 * wEdge);`;

  return `${GLSL_HDR}uniform sampler2D uVelocity;\nuniform sampler2D uCurl;\nuniform sampler2D uDye;\n${extraUniforms}uniform vec2 uTexelSize;\nuniform vec2 uDyeTexelSize;\nuniform float uDt;\nuniform float uCurlStrength;\nuniform float uCascadeAmp;\nuniform float uVelSmooth;\nuniform float uVelLock;\nuniform float uTime;\nout vec4 o;\n${commonGlsl}${extraGlsl}void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
${coordInit}
  vec2 vel = texture(uVelocity, uv).xy;
  float cC = texture(uCurl, uv).x;
  float cL = abs(texture(uCurl, uv - vec2(uTexelSize.x, 0.0)).x), cR = abs(texture(uCurl, uv + vec2(uTexelSize.x, 0.0)).x);
  float cB = abs(texture(uCurl, uv - vec2(0.0, uTexelSize.y)).x), cT = abs(texture(uCurl, uv + vec2(0.0, uTexelSize.y)).x);
  vec2 grad = 0.5 * vec2(cR - cL, cT - cB);
  float gLen = length(grad);
  vec2 nrm = gLen > 1e-5 ? grad / gLen : vec2(0.0);
  vec2 confDelta = vec2(nrm.y, -nrm.x) * (uCurlStrength * cC * uDt);
  float maxStep = max(0.45, length(vel) * 0.30);
  float cLen = length(confDelta);
  if (cLen > maxStep) confDelta *= maxStep / cLen;
  bool needCascade = uCascadeAmp > 0.0;
${parentVelBlock}
${lazyNeighbors ? `  vec2 vL = vec2(0.0), vR = vec2(0.0), vB = vec2(0.0), vT = vec2(0.0);
  if (needCascade || uVelSmooth > 1e-4) {\n${readNbrs}\n  }
  vec2 cascadeDelta = vec2(0.0);
  if (needCascade) {` : `  vec2 vL, vR, vB, vT;\n${readNbrs}\n  vec2 cascadeDelta = vec2(0.0);`}
    float shear = 0.5 * (length(vR - vL) + length(vT - vB));
    vec4 dC = texture(uDye, uv);
    vec4 dL = texture(uDye, uv - vec2(uDyeTexelSize.x * 2.0, 0.0)), dR = texture(uDye, uv + vec2(uDyeTexelSize.x * 2.0, 0.0));
    vec4 dB = texture(uDye, uv - vec2(0.0, uDyeTexelSize.y * 2.0)), dT = texture(uDye, uv + vec2(0.0, uDyeTexelSize.y * 2.0));
    float dyeGrad = 0.5 * (length(dR.rgb - dL.rgb) + length(dT.rgb - dB.rgb) + abs(dR.a - dL.a) + abs(dT.a - dB.a));
    float flowRef = ${flowRefExpr};
    float activity = max(smoothstep(0.012, 0.22, shear * 1.4 + dyeGrad * 1.3), 0.45 * smoothstep(0.03, 0.16, dC.a) * smoothstep(0.08, 0.85, flowRef));
    if (activity > 0.005${lazyNeighbors ? '' : ' && needCascade'} && flowRef > 0.04) {
${cascadeBody}
      cascadeDelta = cn * (activity * uCascadeAmp * clamp(flowRef, 0.35, 3.2) * uDt);
      float cl = length(cascadeDelta);
      if (cl > maxStep) cascadeDelta *= maxStep / cl;
    }
${lazyNeighbors ? '  }' : ''}
  vel += confDelta + cascadeDelta;
  if (uVelSmooth > 1e-4) vel = mix(vel, 0.25 * (vL + vR + vB + vT), clamp(uVelSmooth, 0.0, 0.25));
${anchorVelBlock}
${postMask}
${CLAMP_VEL_GLSL}
  o = vec4(vel, 0.0, 1.0);
}`;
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

export function buildZoomCoreShaders({
  commonGlsl = '', extraVorticityGlsl = '', extraDyeGlsl = '', lamFn = null, winUniforms = false, sizeUniform = 'int uRes', damped = true,
  parentSampler = 'sampler2D uParentDye', extraVorticityUniforms = '', coordInit = '', parentVelBlock = '',
  flowRefExpr = 'max(length(vel), length(parentVel))', cascadeBody = '', hasParentVel = true,
  postMask = '', lazyNeighbors = false, extraDyeUniforms = '', anchorUniforms = '',
  anchorCond = 'uAnchorParent != 0', anchorBody = '',
}) {
  return {
    curl: buildZoomCurlFS({ commonGlsl, lamFn, winUniforms }),
    vorticity: buildZoomVorticityCascadeFS({
      commonGlsl, extraGlsl: extraVorticityGlsl, extraUniforms: extraVorticityUniforms, coordInit, parentVelBlock,
      flowRefExpr, cascadeBody, hasParentVel, postMask, lazyNeighbors,
    }),
    div: buildZoomDivFS({ commonGlsl, lamFn, winUniforms }),
    pressure: buildZoomPressureFS({ sizeUniform, damped }),
    gradSub: buildZoomGradSubFS({ commonGlsl, lamFn, winUniforms }),
    advectVel: buildZoomAdvectVelFS({ commonGlsl, lamFn, winUniforms }),
    advectDye: buildZoomAdvectDyeFS({
      commonGlsl, extraGlsl: extraDyeGlsl, lamFn, winUniforms, parentSampler,
      extraUniforms: extraDyeUniforms, anchorUniforms, anchorCond, anchorBody: anchorBody('uDye'),
    }),
    macCormackDye: buildZoomMacCormackDyeFS({
      commonGlsl, extraGlsl: extraDyeGlsl, lamFn, winUniforms, parentSampler, sizeUniform,
      extraUniforms: extraDyeUniforms, anchorUniforms,
      anchorCond: anchorCond === 'uAnchorParent != 0' ? null : anchorCond.replace('uAnchorParent != 0 && ', ''),
      anchorBody: anchorBody('uDyeHat'),
    }),
  };
}

