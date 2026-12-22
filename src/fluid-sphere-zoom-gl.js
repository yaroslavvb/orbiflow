// fluid-sphere-zoom-gl.js — Camera-tracked conformal stereographic tangent-plane nested
// fine-scale Navier-Stokes child solver for zoomed spherical orbifolds (*532, 532, *432, etc.).

import { defineFlag, flag } from './flags.js';
import { fluidDarkMode } from './fluid-shaders-common.js';
import { sphereChartGeom } from './sphere-chart.js';
import { SPHERE_CHART_PACE, sphereChartPace } from './fluid-sphere-shaders.js';
import { toColMajor3, det3, transpose3 } from './gl-math.js';
import { ONE_SCALE } from './fluid-quality.js';
import { deviceView } from './device-profile.js';
import { zoomBase } from './plan-fluid-sphere.js';
import {
  createZoomState, runSplatChunks, advanceEnterRamp, evaluateSyncGate, lockFactorNow, smoothCurlScale, snapHalfSpan,
  stepShutFade,
} from './fluid-zoom-core.js';
import { createSquareFbo, createNearestDataTex, createZoomRuntime } from './fluid-zoom-runtime.js';
import {
  assignZoomCoreProgs, bindZoomShiftExtras, prepareZoomStep, finishZoomReproject, runZoomPdeStep,
} from './fluid-zoom-step.js';
import {
  MAX_SPHERE_ZOOM_GROUP, SPHERE_ZOOM_BAKE_FOLD_FS, SPHERE_ZOOM_PASSES, SPHERE_ZOOM_COMPOSITE_FS, SPHERE_ZOOM_SPLAT_VEL_FS,
  SPHERE_ZOOM_SPLAT_DYE_FS,
} from './fluid-sphere-zoom-shaders.js';
export { MAX_SPHERE_ZOOM_GROUP, SPHERE_ZOOM_SHADERS, SPHERE_ZOOM_SPLAT_SHADERS } from './fluid-sphere-zoom-shaders.js';

defineFlag('fluid.sphereZoom', true, {
  desc: 'Conformal stereographic tangent-plane nested fine-scale Navier-Stokes solver for zoomed spherical orbifolds',
});

export const SPHERE_ZOOM_TAU_S = 0.26;

const FOLD_LUT_RES = 128;
const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export function stereoToS2(w) {
  const r2 = w[0] * w[0] + w[1] * w[1];
  const s = 1 / (1 + r2);
  return [2 * w[0] * s, 2 * w[1] * s, (1 - r2) * s];
}

export function s2ToStereo(q) {
  const k = 1 / Math.max(1e-4, 1 + q[2]);
  return [q[0] * k, q[1] * k];
}

export const snapSphereSpan = (wantHalfR, prevHalfR = 0) => snapHalfSpan(wantHalfR, prevHalfR, 3, 1.12, 0.4);

/**
 * Create the lazily-allocated conformal stereographic tangent-plane nested spherical zoom solver.
 */
export function createFluidSphereZoomGL(
  gl,
  { velFmt, dyeFmt, scalarFmt, lutFmt = null, dev: devGiven = null, isPhone = false, simRes = null, dyeRes = null, emptyVao = null, perf = null, staggered = false } = {},
) {
  // (the view it is handed (src/fluid-gl.js hands the view of its detector's two flags), and where none is handed, the
  // view of its one flag: it is given no touch flag and no class; the plan's zoomBase is handed it)
  const dev = devGiven || deviceView({ isPhone });
  const { SIM_RES, DYE_RES, PRESSURE_ITERS } = zoomBase(dev, { simRes, dyeRes }, {});
  const DETAIL_TAU = 0.45;
  const ENTER_ZOOM = 1.48;
  const EXIT_ZOOM = 1.24;
  const ENTER_PPT = 1.85;
  const EXIT_PPT = 1.50;
  const MIN_DWELL_S = 0.35;

  const groupData = new Float32Array(MAX_SPHERE_ZOOM_GROUP * 3 * 4);
  const progs = {};
  let bakeFoldP = null;
  let compositeP = null;
  let splatVelP = null;
  let splatDyeP = null;
  let foldOctFbo = null;
  let groupTex = null;
  let dummyCubeTex = null;

  function createDummyCube() {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (gl.TEXTURE_WRAP_R !== undefined) gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
    const px = new Uint8Array([0, 0, 0, 0]);
    for (let f = 0; f < 6; f++) {
      gl.texImage2D((gl.TEXTURE_CUBE_MAP_POSITIVE_X || 0x8515) + f, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    }
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    return tex;
  }

  const rt = createZoomRuntime(gl, {
    label: 'fluid-sphere-zoom-gl',
    coreFsList: [SPHERE_ZOOM_BAKE_FOLD_FS, ...SPHERE_ZOOM_PASSES, SPHERE_ZOOM_COMPOSITE_FS],
    getSplatFsList: () => [SPHERE_ZOOM_SPLAT_VEL_FS, SPHERE_ZOOM_SPLAT_DYE_FS],
    simRes: SIM_RES, dyeRes: DYE_RES, velFmt, dyeFmt, scalarFmt, emptyVao, perf, staggered,
    // Pre-warm splat shaders alongside core shaders at rest on tablets/desktop so the first Play or drag
    // frame never blocks on lazy compilation; phones still step them one at a time via warmStep.
    splatBudget: 2, queueSplatEarly: !dev.isPhone, requireReadyForSplat: false,
    onAssignCore: (c) => {
      bakeFoldP = c[0];
      assignZoomCoreProgs(progs, c.slice(1));
      compositeP = c[c.length - 1];
    },
    onAssignSplat: (idx, compiled) => { if (idx === 0) splatVelP = compiled; else splatDyeP = compiled; },
    onSplatReady: () => !!(splatVelP && splatDyeP),
    onAllocateExtraFbos: () => {
      const foldFmt = lutFmt || dyeFmt;
      foldOctFbo = createSquareFbo(gl, FOLD_LUT_RES, { ...foldFmt, filter: gl.NEAREST }, gl.NEAREST);
      groupTex = createNearestDataTex(gl, MAX_SPHERE_ZOOM_GROUP, 3, groupData);
      dummyCubeTex = createDummyCube();
      return { fbos: [foldOctFbo], textures: [groupTex, dummyCubeTex] };
    },
  });

  function bindCubeTex(texOrObj, unit) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    const raw = texOrObj && texOrObj.tex !== undefined ? texOrObj.tex : texOrObj;
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, raw || dummyCubeTex);
    return unit;
  }

  const { st, methods } = createZoomState({ simRes: SIM_RES, dyeRes: DYE_RES, minDwellS: MIN_DWELL_S, detailTau: DETAIL_TAU, activeCutoff: 0.005 });
  let lastEffBlend = 0, curHalfR = 0, curB = I3.slice(), curGroupCount = 1, parentVelRes = 0;
  let suppressedByMotion = false, needsResync = false, sphereShutFade = 1;
  let oneScaleVelFresh = false, lastParentVelTex = null;
  let activeChart = 'globe';
  const ANCHOR_RATE = 0.85;
  const PARENT_CRISP = 0.45;
  const mat3Scratch = new Float32Array(9);
  const splatPRBuf = new Float32Array(24 * 4), splatV3Buf = new Float32Array(24 * 3);
  const splatColBuf = new Float32Array(8 * 4), splatRngBuf = new Float32Array(8 * 2);
  // (a packet's copies, and one copy into the splat buffers: runSplatChunks of src/fluid-zoom-core.js)
  const sphereCopiesOf = (pkt) => pkt.splats || pkt.copies || [];
  let splatVelScale = 1;
  const packSphereCopy = (slot, cp, push, r, dr) => {
    const o4 = slot * 4;
    const o3 = slot * 3;
    splatPRBuf[o4] = cp.p[0]; splatPRBuf[o4 + 1] = cp.p[1]; splatPRBuf[o4 + 2] = cp.p[2]; splatPRBuf[o4 + 3] = dr;
    splatV3Buf[o3] = push ? cp.v[0] * splatVelScale : 0;
    splatV3Buf[o3 + 1] = push ? cp.v[1] * splatVelScale : 0;
    splatV3Buf[o3 + 2] = push ? cp.v[2] * splatVelScale : 0;
  };

  function uploadAndBakeFold(domain) {
    const grp = Array.isArray(domain.group) ? domain.group : [];
    const cnt = Math.min(MAX_SPHERE_ZOOM_GROUP, grp.length);
    curGroupCount = Math.max(1, cnt);
    groupData.fill(0);
    const rowStride = MAX_SPHERE_ZOOM_GROUP * 4;
    for (let i = 0; i < cnt; i++) {
      const m = grp[i];
      const o = i * 4;
      groupData[o] = m[0]; groupData[o + 1] = m[1]; groupData[o + 2] = m[2]; groupData[o + 3] = det3(m) < 0 ? -1 : 1;
      groupData[rowStride + o] = m[3]; groupData[rowStride + o + 1] = m[4]; groupData[rowStride + o + 2] = m[5];
      groupData[2 * rowStride + o] = m[6]; groupData[2 * rowStride + o + 1] = m[7]; groupData[2 * rowStride + o + 2] = m[8];
    }
    if (cnt === 0) {
      groupData[0] = 1; groupData[3] = 1;
      groupData[rowStride + 1] = 1;
      groupData[2 * rowStride + 2] = 1;
    }
    if (groupTex) {
      gl.bindTexture(gl.TEXTURE_2D, groupTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, MAX_SPHERE_ZOOM_GROUP, 3, gl.RGBA, gl.FLOAT, groupData);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
    const p0 = domain.p0 || [0, 0, 1];
    const pl = Math.hypot(p0[0], p0[1], p0[2]) || 1;
    rt.setPassState();
    gl.useProgram(bakeFoldP.prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, groupTex);
    gl.uniform1i(bakeFoldP.u.uGroupTex, 0);
    gl.uniform1i(bakeFoldP.u.uGroupCount, curGroupCount);
    gl.uniform1i(bakeFoldP.u.uRes, FOLD_LUT_RES);
    gl.uniform3f(bakeFoldP.u.uAnchorP0, p0[0] / pl, p0[1] / pl, p0[2] / pl);
    rt.blit(foldOctFbo.fbo, FOLD_LUT_RES);
  }

  function runShiftInit(targetDbl, parentCubeTex, parentVelCubeTex, size, forceInit, isVel, prevHalfR, nextHalfR, prevB, nextB, simTime, plain = false) {
    const p = progs.shiftInitP;
    gl.useProgram(p.prog);
    gl.uniform1i(p.u.uSelf, targetDbl.read.attach(0));
    gl.uniform1i(p.u.uParentDye, bindCubeTex(parentCubeTex, 1));
    if (p.u.uParentVel !== undefined && p.u.uParentVel !== null) {
      gl.uniform1i(p.u.uParentVel, bindCubeTex(parentVelCubeTex, 3));
      gl.uniform1i(p.u.uHasParentVel, parentVelCubeTex ? 1 : 0);
    }
    gl.uniform1i(p.u.uFoldOctTex, foldOctFbo.attach(2));
    if (p.u.uGroupTex != null) {
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, groupTex);
      gl.uniform1i(p.u.uGroupTex, 4);
    }
    gl.uniform1i(p.u.uHasParentDye, parentCubeTex ? 1 : 0);
    gl.uniform1i(p.u.uUseFold, curGroupCount > 1 ? 1 : 0);
    gl.uniform1i(p.u.uRes, size);
    gl.uniform1i(p.u.uForceInit, forceInit ? 1 : 0);
    gl.uniform1i(p.u.uIsVel, isVel ? 1 : 0);
    gl.uniform1f(p.u.uHalfR, nextHalfR);
    gl.uniform1f(p.u.uPrevHalfR, prevHalfR);
    gl.uniformMatrix3fv(p.u.uBNow, false, toColMajor3(nextB, mat3Scratch));
    gl.uniformMatrix3fv(p.u.uBPrev, false, toColMajor3(prevB, mat3Scratch));
    bindZoomShiftExtras(gl, p.u, st, {
      isVel, multiscale: st.multiscale, velBoxPx: ONE_SCALE.velBox, parentWidth: parentVelRes, velBoxScale: 2,
      parentCrisp: st.multiscale ? PARENT_CRISP : ONE_SCALE.parentCrisp,
      simRes: SIM_RES, plain, curlScale: smoothCurlScale(st.blendAlpha, st.detailTimer, DETAIL_TAU), cascadeCurlScale: 1, simTime,
    });
    rt.blit(targetDbl.write.fbo, size);
    targetDbl.swap();
  }

  function resetSphereState(clearValid) {
    st.active = false; st.blendAlpha = 0; lastEffBlend = 0; sphereShutFade = 1;
    suppressedByMotion = false; needsResync = false; oneScaleVelFresh = false;
    st.targetBlend = 0; st.detailTimer = 0;
    if (clearValid) { st.valid = false; st.stateAge = MIN_DWELL_S; }
    return false;
  }

  const baseMethods = methods(rt, () => {
    lastEffBlend = 0; curHalfR = 0; curB = I3.slice(); sphereShutFade = 1;
    suppressedByMotion = false; needsResync = false; oneScaleVelFresh = false; lastParentVelTex = null;
  });
  return {
    ...baseMethods,
    pressureIters: PRESSURE_ITERS,
    isSplatReady: () => !!(splatVelP && splatDyeP),
    isSuppressed: () => suppressedByMotion,
    isShutFaded: () => sphereShutFade <= 0.01,
    effectiveBlendWeight: () => (rt.isReady() && st.active && st.valid ? lastEffBlend : 0),
    halfR: () => curHalfR,
    basis: () => curB,

    applySplatBatch(queue, opts = null) {
      if (!rt.isReady() || !st.active || !st.valid || !Array.isArray(queue) || queue.length === 0) return false;
      const dyeOnly = !!(opts && opts.dyeOnly);
      if (!rt.ensureSplatProgs()) return false;
      rt.setPassState();
      const { vel, dye } = rt.getFbos();
      const bNowCol = toColMajor3(curB, mat3Scratch);
      const bindHome = (u) => {
        gl.uniform1i(u.uFoldOctTex, foldOctFbo.attach(1));
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, groupTex);
        gl.uniform1i(u.uGroupTex, 2);
        gl.uniform1i(u.uUseFold, curGroupCount > 1 ? 1 : 0);
      };

      const flushChunk = (copyCount, pktCount, hasPush) => {
        if (hasPush && st.multiscale && !dyeOnly) {
          gl.useProgram(splatVelP.prog);
          gl.uniform1i(splatVelP.u.uTarget, vel.read.attach(0));
          gl.uniform1i(splatVelP.u.uRes, SIM_RES);
          gl.uniform1f(splatVelP.u.uHalfR, curHalfR);
          gl.uniformMatrix3fv(splatVelP.u.uBNow, false, bNowCol);
          bindHome(splatVelP.u);
          gl.uniform1i(splatVelP.u.uSplatCount, copyCount);
          gl.uniform4fv(splatVelP.u.uSplatPR, splatPRBuf);
          gl.uniform3fv(splatVelP.u.uSplatV3, splatV3Buf);
          rt.blit(vel.write.fbo, SIM_RES);
          vel.swap();
          oneScaleVelFresh = false;
        }
        gl.useProgram(splatDyeP.prog);
        gl.uniform1i(splatDyeP.u.uTarget, dye.read.attach(0));
        gl.uniform1i(splatDyeP.u.uRes, DYE_RES);
        gl.uniform1f(splatDyeP.u.uHalfR, curHalfR);
        gl.uniformMatrix3fv(splatDyeP.u.uBNow, false, bNowCol);
        bindHome(splatDyeP.u);
        gl.uniform1i(splatDyeP.u.uCopyCount, copyCount);
        gl.uniform1i(splatDyeP.u.uPktCount, pktCount);
        gl.uniform4fv(splatDyeP.u.uSplatPR, splatPRBuf);
        gl.uniform4fv(splatDyeP.u.uPktColor, splatColBuf);
        gl.uniform2fv(splatDyeP.u.uPktRange, splatRngBuf);
        rt.blit(dye.write.fbo, DYE_RES);
        dye.swap();
      };

      // (at most 8 packets and 24 copies a chunk)
      // Advection dt already scales jet motion by pace; only inverse-scale pointer strokes.
      const pace = sphereChartPace(activeChart);
      const hasBrush = queue.some((p) => p && p.isBrush);
      if (!hasBrush || pace === 1) {
        splatVelScale = 1;
        return runSplatChunks(queue, 'S', 8, 24, sphereCopiesOf, null, null, packSphereCopy, splatColBuf, splatRngBuf, flushChunk);
      }
      const jetPkts = queue.filter((p) => p && !p.isBrush);
      const brushPkts = queue.filter((p) => p && p.isBrush);
      let did = false;
      if (jetPkts.length) {
        splatVelScale = 1;
        did = runSplatChunks(jetPkts, 'S', 8, 24, sphereCopiesOf, null, null, packSphereCopy, splatColBuf, splatRngBuf, flushChunk) || did;
      }
      if (brushPkts.length) {
        splatVelScale = 1 / Math.max(1e-3, pace);
        did = runSplatChunks(brushPkts, 'S', 8, 24, sphereCopiesOf, null, null, packSphereCopy, splatColBuf, splatRngBuf, flushChunk) || did;
      }
      return did;
    },

    syncWindow(domain, {
      B = I3, wantHalfR = 0.35, zoom = 1, parentPpt = 0,
      parentVelTex = null, parentDyeTex = null, simTime = 0, dt = 1 / 60, forceFadeOut = false,
      suppress = false, dyeOnly = false,
    } = {}) {
      if (!flag('fluid.sphereZoom') || !domain || domain.kind !== 'S') return resetSphereState(true);
      if (!rt.pollReady()) return resetSphereState(false);

      const safeDt = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 1 / 60));
      st.stateAge = Math.min(10, st.stateAge + safeDt);
      const sameDomain = st.valid && st.domainKey === domain.key;
      const gate = evaluateSyncGate(st, {
        sameOrFamily: sameDomain,
        wantEnter: !forceFadeOut && (zoom >= ENTER_ZOOM || parentPpt > ENTER_PPT),
        wantStay: !forceFadeOut && (zoom >= EXIT_ZOOM || parentPpt > EXIT_PPT || st.stateAge < MIN_DWELL_S),
        strongOverride: !forceFadeOut && (zoom >= 2.1 || parentPpt > 2.2),
        sameDomainKey: st.domainKey === domain.key,
        dt: safeDt, tau: SPHERE_ZOOM_TAU_S, minDwellS: MIN_DWELL_S, targetThreshold: 0.5, fadeCutoff: 0.005, fadeCompareInclusive: true, clearValidOnFadeOut: true,
      });
      if (gate !== 'active') {
        if (gate === 'inactive') {
          lastEffBlend = 0;
          sphereShutFade = 1;
          suppressedByMotion = false;
          needsResync = false;
        }
        return gate === 'fading';
      }

      const nextB = Array.isArray(B) && B.length === 9 ? B.slice() : I3.slice();
      const nextHalfR = snapSphereSpan(wantHalfR, sameDomain ? curHalfR : 0);
      if (st.domainKey !== domain.key) uploadAndBakeFold(domain);

      const coldInit = !sameDomain || !(curHalfR > 0);
      const wasActive = sameDomain && st.active;
      const octaveChanged = sameDomain && Math.abs(nextHalfR - curHalfR) > 1e-6;
      const poleDot = Math.max(-1, Math.min(1, curB[2] * nextB[2] + curB[5] * nextB[5] + curB[8] * nextB[8]));
      const poleDrift = Math.acos(poleDot);
      const poleDrifted = !coldInit && poleDrift > 0.15 * curHalfR;
      const needReproject = coldInit || octaveChanged || needsResync || poleDrifted;

      if (coldInit) {
        st.blendAlpha = 0; lastEffBlend = 0; sphereShutFade = 1; st.detailTimer = 0; st.stateAge = 0;
        suppressedByMotion = false; needsResync = false; oneScaleVelFresh = false;
      } else {
        if (!wasActive || st.targetBlend <= 0.5) st.stateAge = 0;
        if (octaveChanged && nextHalfR > curHalfR) st.detailTimer = Math.min(st.detailTimer, DETAIL_TAU * 0.60);
      }
      st.targetBlend = 1;
      advanceEnterRamp(st, safeDt, SPHERE_ZOOM_TAU_S, DETAIL_TAU);

      const prevHalfR = curHalfR;
      const prevB = curB;
      const wasValid = st.valid;
      st.domainKey = domain.key;
      st.active = true;

      if (!sameDomain) st.pendingTransition = { kind: 'init', prevSpan: wasValid ? 2 * prevHalfR : 0, newSpan: 2 * nextHalfR, abrupt: false };
      else if (octaveChanged && !suppress) st.pendingTransition = { kind: 'octave', prevSpan: 2 * prevHalfR, newSpan: 2 * nextHalfR, abrupt: false };

      if (!coldInit && suppress) {
        suppressedByMotion = true;
        if (octaveChanged || poleDrifted) needsResync = true;
        curHalfR = prevHalfR;
        curB = prevB;
      } else {
        suppressedByMotion = false;
        if (needReproject) {
          curHalfR = nextHalfR;
          curB = nextB;
          oneScaleVelFresh = false;
          const { vel, dye } = rt.getFbos();
          finishZoomReproject(
            rt, st, SIM_RES, coldInit, coldInit,
            dyeOnly ? null : () => runShiftInit(vel, parentDyeTex, parentVelTex, SIM_RES, coldInit, true, prevHalfR, nextHalfR, prevB, nextB, simTime),
            () => runShiftInit(dye, parentDyeTex, parentVelTex, DYE_RES, coldInit, false, prevHalfR, nextHalfR, prevB, nextB, simTime),
          );
          needsResync = false;
        } else {
          curHalfR = prevHalfR;
          curB = prevB;
        }
      }
      st.valid = true;
      return true;
    },

    step({
      dt = 1 / 60, simTime = 0, velFade = 0.985, dyeFade = 0.9975, curlStrength = 28.0,
      viscosity = undefined, parentDyeTex = null, parentVelTex = null, parentSimRes = 0,
      parentStepped = true, dyeAdvect = 'maccormack', pressureIters = undefined, dyeOnly = false, suppress = false,
      chart = undefined,
    } = {}) {
      if (!rt.isReady() || !st.active || !st.valid || !(curHalfR > 0)) return false;
      if (chart && SPHERE_CHART_PACE[chart]) activeChart = chart;
      if (parentSimRes > 0) parentVelRes = parentSimRes;
      if (parentStepped || parentVelTex !== lastParentVelTex) {
        oneScaleVelFresh = false;
        lastParentVelTex = parentVelTex;
      }
      const ps = prepareZoomStep(st, {
        dt, clampDt: true, velFade, dyeFade, curlStrength, viscosity,
        simRes: SIM_RES, blendTau: SPHERE_ZOOM_TAU_S, detailTau: DETAIL_TAU, targetThreshold: 0.5,
        maxPressureIters: PRESSURE_ITERS, pressureIters, fadeTargetCut: 0.001, fadeAlphaCut: 0.005, fadeInclusive: true, skipAdvanceIfZeroDt: true,
      });
      if (!ps) {
        st.blendAlpha = 0; lastEffBlend = 0; st.active = false; st.valid = false; st.stateAge = 0;
        suppressedByMotion = false; needsResync = false; oneScaleVelFresh = false;
        return false;
      }
      if (suppressedByMotion || suppress) {
        suppressedByMotion = true;
        needsResync = true;
        oneScaleVelFresh = false;
        return false;
      }
      rt.setPassState();

      const { iters, vt, velDissip, dyeDissip, safeDt } = ps;
      const pace = sphereChartPace(activeChart);
      const advDt = Math.min(1 / 12, safeDt) * pace;
      const bNowCol = toColMajor3(curB, mat3Scratch);
      const lockFrac = lockFactorNow(st.detailTimer, DETAIL_TAU);
      const anchorRate = st.multiscale ? ANCHOR_RATE : ONE_SCALE.anchorRate;
      const { vel } = rt.getFbos();

      runZoomPdeStep({
        gl, rt, progs, simRes: SIM_RES, dyeRes: DYE_RES, iters, dt: advDt, velDissip, dyeDissip,
        curlScale: smoothCurlScale(st.blendAlpha, st.detailTimer, DETAIL_TAU), vt,
        velLock: Math.min(0.85, (1.8 + 12.0 * lockFrac) * advDt),
        dyeLock: Math.min(0.78, (anchorRate + 12.0 * lockFrac) * advDt),
        anchorRate, seepRate: st.seepRate, seepCap: st.seepCap,
        simTime,
        dyeAdvect,
        multiscale: st.multiscale,
        useOneScaleVel: !!parentVelTex,
        onOneScaleVel: () => {
          if (oneScaleVelFresh) return;
          runShiftInit(vel, parentDyeTex, parentVelTex, SIM_RES, true, true, curHalfR, curHalfR, curB, curB, simTime, true);
          oneScaleVelFresh = true;
        },
        bindExtent: (u) => { gl.uniform1f(u.uHalfR, curHalfR); },
        bindAdvectVelExtent: (u) => { gl.uniform1f(u.uHalfR, curHalfR); },
        bindVorticityExtra: (u) => {
          gl.uniform1i(u.uFoldOctTex, foldOctFbo.attach(3));
          if (u.uGroupTex != null) {
            gl.activeTexture(gl.TEXTURE4);
            gl.bindTexture(gl.TEXTURE_2D, groupTex);
            gl.uniform1i(u.uGroupTex, 4);
          }
          gl.uniform1i(u.uUseFold, curGroupCount > 1 ? 1 : 0);
          gl.uniform1f(u.uHalfR, curHalfR);
          gl.uniformMatrix3fv(u.uBNow, false, bNowCol);
        },
        bindPressureSize: (u, sz) => { gl.uniform1i(u.uRes, sz); },
        bindDyeAdvectExtra: (u) => {
          gl.uniform1i(u.uParentDye, bindCubeTex(parentDyeTex, 2));
          gl.uniform1i(u.uHasParentDye, parentDyeTex ? 1 : 0);
          gl.uniformMatrix3fv(u.uBNow, false, bNowCol);
        },
        bindDyeMacCormackExtra: (u) => {
          gl.uniform1i(u.uParentDye, bindCubeTex(parentDyeTex, 3));
          gl.uniform1i(u.uHasParentDye, parentDyeTex ? 1 : 0);
          gl.uniform1i(u.uRes, DYE_RES);
          gl.uniformMatrix3fv(u.uBNow, false, bNowCol);
        },
        dyeOnly,
      });
      return true;
    },

    composite({
      targetFbo = null, wPx, hPx, W, H, fitW = 0, cx, cy, Rpx, curDpr = 1, chart = 'globe', zoom = 1,
      dark = false, jets = false, picToDom = null, simTime = 0, filter = 0, open = 0,
      motionAlpha = -1, nTaps = -1, activePlay = false, travelPx = 0, dyeOnly = false,
    } = {}) {
      if (!rt.isReady() || !st.active || !st.valid || !(curHalfR > 0) || !(st.blendAlpha > 0.002)) { lastEffBlend = 0; return false; }
      let targetShutFade = 1;
      const travelOver = (nTaps > 1 && travelPx > 2.5) ? Math.min(1, (travelPx - 2.5) / 4.5) : 0;
      if (motionAlpha >= 0 || nTaps >= 0 || travelPx > 0) {
        if (activePlay) {
          const mOver = motionAlpha > 0.78 ? Math.min(1, (motionAlpha - 0.78) / 0.22) : 0;
          targetShutFade = Math.max(0, 1 - Math.min(1, Math.max(mOver, travelOver)));
        } else if (nTaps >= 6 || motionAlpha > 0.45 || travelOver > 0) {
          const tapOver = nTaps >= 6 ? Math.max(0, (nTaps - 5) / 3) : 0;
          const mOver = motionAlpha > 0.45 ? Math.max(0, (motionAlpha - 0.45) / 0.40) : 0;
          targetShutFade = Math.max(0, 1 - Math.min(1, Math.max(tapOver, mOver, travelOver)));
        }
      } else if (open > 1.35) {
        targetShutFade = Math.max(0, 1 - Math.min(1, (open - 1.35) / 0.45));
      }
      if (!activePlay && (nTaps >= 8 || motionAlpha >= 0.85)) sphereShutFade = targetShutFade;
      else sphereShutFade = stepShutFade(sphereShutFade, targetShutFade);
      const effWeight = st.blendAlpha * sphereShutFade;
      if (effWeight <= 0.002) {
        lastEffBlend = 0;
        if (!activePlay && sphereShutFade <= 0.01) suppressedByMotion = true;
        return false;
      }
      suppressedByMotion = false;

      const Gs = sphereChartGeom(chart, W, H, picToDom && picToDom.peircePan, zoom, fitW || W);
      activeChart = Gs.chart || 'globe';
      const V = (picToDom && picToDom.view) || I3;
      const { dye } = rt.getFbos();

      rt.setPassState();
      gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo);
      gl.viewport(0, 0, wPx, hPx);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      gl.useProgram(compositeP.prog);
      gl.uniform1i(compositeP.u.uChildDye, dye.read.attach(0));
      gl.uniform1i(compositeP.u.uSphereChart, Gs.chartId);
      gl.uniform1f(compositeP.u.uSphereScale, Gs.S);
      gl.uniform2f(compositeP.u.uPeircePan, Gs.ox, Gs.oy);
      gl.uniform2f(compositeP.u.uCenter, cx, cy);
      gl.uniform1f(compositeP.u.uRpx, Rpx);
      gl.uniform1f(compositeP.u.uDpr, curDpr);
      gl.uniform2f(compositeP.u.uSize, W, H);
      gl.uniform2f(compositeP.u.uInvPxScale, W / wPx, H / hPx);
      gl.uniformMatrix3fv(compositeP.u.uPicToDom, false, toColMajor3(transpose3(V), mat3Scratch));
      gl.uniformMatrix3fv(compositeP.u.uBInv, false, toColMajor3(transpose3(curB), mat3Scratch));
      gl.uniform1f(compositeP.u.uHalfR, curHalfR);
      gl.uniform1f(compositeP.u.uBlendWeight, effWeight);
      gl.uniform1f(compositeP.u.uDark, fluidDarkMode(dark, jets));
      if (compositeP.u.uOverlay != null) gl.uniform1f(compositeP.u.uOverlay, 0.0);
      if (compositeP.u.uMsCascade != null) gl.uniform1f(compositeP.u.uMsCascade, st.multiscale ? 1.0 : 0.0);
      gl.uniform1f(compositeP.u.uChildDyeRes, DYE_RES);
      gl.uniform1i(compositeP.u.uFilter, filter ? 1 : 0);
      gl.uniform1f(compositeP.u.uSimTime, simTime);
      if (compositeP.u.uDyeOnly != null) gl.uniform1i(compositeP.u.uDyeOnly, dyeOnly ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.BLEND);
      gl.bindTexture(gl.TEXTURE_2D, null);
      lastEffBlend = effWeight;
      return true;
    },

    dispose() {
      rt.dispose([splatVelP, splatDyeP]);
      splatVelP = splatDyeP = null;
      foldOctFbo = groupTex = dummyCubeTex = null;
      baseMethods.invalidate();
    },
  };
}
