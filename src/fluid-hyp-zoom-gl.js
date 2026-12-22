// fluid-hyp-zoom-gl.js — Camera-tracked conformal Poincaré-disc nested fine-scale Navier-Stokes solver
// for zoomed hyperbolic orbifolds and wide multi-wall domains (e.g., 23i zoom and 22-wall oof at 1x).

import { MAX_FLUID_WALLS } from './domain-capacity.js';
import { defineFlag, flag } from './flags.js';
import { deleteFbo, cleanupStagedPrograms } from './gl-utils.js';
import { apply, det as hypDet, inv as hypInv, mul as hypMul } from './hyp.js';
import { toColMajor3, maxAbsDiff3 } from './gl-math.js';
import { ONE_SCALE } from './fluid-quality.js';
import { needsFineProjection } from './jet-velocity-grid.js';
import { packHypWallBuf } from './fluid-gl-programs.js';
import { isPureCuspWell } from './fluid-gl-cusps.js';
import { deviceView, readMaxTexSize } from './device-profile.js';
import {
  hypZoomBase, hypGateTimes, hypWindowShrink, hypZoomFrameNext, hypZoomDyeRes, hypAnchorCadence,
} from './plan-fluid-parts.js';
import { createZoomInk } from './fluid-gl-ink.js';
import { streamInkGap, streamInkLate } from './stream-ink.js';
import {
  createZoomState, runSplatChunks, advanceEnterRamp, evaluateSyncGate, lockFactorNow, smoothCurlScale,
} from './fluid-zoom-core.js';
import {
  createSquareFbo, createNearestDataTex, createZoomRuntime, setUniform1fIf, createZoomFilm,
} from './fluid-zoom-runtime.js';
import {
  assignZoomCoreProgs, bindZoomShiftExtras, prepareZoomStep, finishZoomReproject, runZoomPdeStep,
} from './fluid-zoom-step.js';
import {
  HYP_ZOOM_PASSES, HYP_ZOOM_SPLAT_VEL_FS, HYP_ZOOM_SPLAT_DYE_FS, SPLAT_BLIT_FS, HYP_ZOOM_INK, HYP_ZOOM_TURN_SHOW_FS,
} from './fluid-hyp-zoom-shaders.js';
import {
  I3, uhpToHyp, hypToUhp, rectGridSize, snapHypSpan, snapPitch, maxDiscTravel, findBestHypShift,
} from './fluid-hyp-window.js';
export { HYP_ZOOM_SHADERS, HYP_ZOOM_SPLAT_SHADERS, HYP_ZOOM_INK_SHADERS } from './fluid-hyp-zoom-shaders.js';
export {
  poincareToHyp, hypToPoincare, uhpToHyp, hypToUhp, rectGridSize, snapHypSpan, findBestHypShift,
} from './fluid-hyp-window.js';

defineFlag('fluid.hypZoom', true, {
  desc: 'Conformal Poincare-disc nested fine-scale Navier-Stokes solver for zoomed hyperbolic orbifolds',
});

export const HYP_ZOOM_TAU_S = 0.26;
const WALL_TEX_W = MAX_FLUID_WALLS;
const WALL_TEX_H = 4;

/** Create the lazily-allocated conformal Poincaré-disc nested fine-scale hyperbolic zoom solver. */
export function createFluidHypZoomGL(
  gl,
  { velFmt, dyeFmt, scalarFmt, dev: devGiven = null, isPhone = false, tabletHigh = false, gpuClass = '', simRes = null, dyeRes = null, emptyVao = null, perf = null, staggered = false } = {},
) {
  // (the window's view of the device: the one it is handed (src/fluid-gl.js hands the view of its GL context's class),
  // and where none is handed, the view of the phone's flag and the class it is given, and no touch. Its sizes are
  // hypZoomBase of src/plan-fluid-parts.js, the old lines word for word)
  const dev = devGiven || deviceView({ isPhone }, gpuClass);
  const hypBase = hypZoomBase(dev, { tabletHigh, simRes, dyeRes }, {});
  const { SIM_RES, BASE_DYE_RES, PRESSURE_ITERS, MAX_FOLD_STEPS } = hypBase;
  let DYE_RES = hypBase.DYE_RES;
  let DYE_W = DYE_RES, DYE_H = DYE_RES;
  let SIM_W = SIM_RES, SIM_H = SIM_RES;
  const maxTexSize = Math.min(4096, Math.max(256, readMaxTexSize(gl) || 4096));
  const DETAIL_TAU = 0.45;
  const ENTER_ZOOM = 1.25;
  const EXIT_ZOOM = 1.08;
  const ENTER_PPT = 1.45;
  const EXIT_PPT = 1.22;
  const MIN_DWELL_S = 0.45;

  const anchorRes = hypBase.anchorRes;
  const wallData = new Float32Array(WALL_TEX_W * WALL_TEX_H * 4);
  const IDENTITY_COL3 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);

  const progs = {};
  const splats = createZoomInk(gl, {
    tiles: HYP_ZOOM_INK,
    passes: BASE_DYE_RES > 1024 ? [HYP_ZOOM_SPLAT_VEL_FS, HYP_ZOOM_SPLAT_DYE_FS, SPLAT_BLIT_FS] : [HYP_ZOOM_SPLAT_VEL_FS, HYP_ZOOM_SPLAT_DYE_FS],
  });
  let splatBlitP = null;
  let parentDyeAnchorFbo = null;
  // (the film run backwards, where it is shown: its mark in the window's frame, made when a film is first shown and
  // again when the window or the mark is another (turnMarkAt is where it was made, and for which mark), and its layer
  // in the window's frame, made before every frame. Both are of the piece's own fineness at most: the film is no finer.)
  let turnMarkFbo = null, turnMarkFor = '', turnLayerFbo = null, turnLayerRes = 0;
  const turnMarkAt = new Float64Array(10);
  let splatTmpFbo = null;
  let projectedSize = 0;
  let wallTex = null;

  const rt = createZoomRuntime(gl, {
    label: 'fluid-hyp-zoom-gl',
    coreFsList: HYP_ZOOM_PASSES,
    simRes: SIM_RES, dyeRes: BASE_DYE_RES, velFmt, dyeFmt, scalarFmt, emptyVao, perf, staggered,
    splatBudget: 3, queueSplatEarly: true,
    onAssignCore: (c) => assignZoomCoreProgs(progs, c),
    ...splats.list,
    onAllocateExtraFbos: () => {
      parentDyeAnchorFbo = createSquareFbo(gl, anchorRes, dyeFmt);
      if (BASE_DYE_RES > 1024 && !splatTmpFbo) splatTmpFbo = createSquareFbo(gl, 512, dyeFmt, gl.LINEAR);
      wallTex = createNearestDataTex(gl, WALL_TEX_W, WALL_TEX_H, wallData);
      return { fbos: [parentDyeAnchorFbo, splatTmpFbo].filter(Boolean), textures: [wallTex] };
    },
  });
  splats.setRuntime(rt);
  const film = createZoomFilm(gl, rt, HYP_ZOOM_TURN_SHOW_FS);

  const { st, methods } = createZoomState({ simRes: SIM_RES, dyeRes: BASE_DYE_RES, minDwellS: MIN_DWELL_S, detailTau: DETAIL_TAU, activeCutoff: 0.002 });
  let curHalfR = 0, curWinMode = 0, curWinCenter = [0, 0], curWinHalf = [0, 0], curFeather = 0.085, curPitch = 0;
  let curM = I3.slice(), curMDet = 1, curCinv = I3.slice();
  let sinceInk = 0;   // (for how long the dye was carried since ink was last laid into it: a stream's ink asks, zStreamNozzle)
  let lastCamera = I3, pausedAnchor = null;
  let lastRequested = null;
  const mat3Scratch = new Float32Array(9);
  const splatQBuf = new Float32Array(48 * 3), splatVRBuf = new Float32Array(48 * 3);
  const splatQRBuf = new Float32Array(48 * 4), splatColBuf = new Float32Array(12 * 4), splatRngBuf = new Float32Array(12 * 2);
  // (a packet's copies, and one copy into the splat buffers: runSplatChunks of src/fluid-zoom-core.js)
  const hypCopiesOf = (pkt) => pkt.copies || [];
  const packHypCopy = (slot, cp, push, r, dr) => {
    const o3 = slot * 3;
    const o4 = slot * 4;
    splatQBuf[o3] = cp.q[0]; splatQBuf[o3 + 1] = cp.q[1]; splatQBuf[o3 + 2] = cp.q[2];
    splatVRBuf[o3] = push ? cp.v[0] : 0; splatVRBuf[o3 + 1] = push ? cp.v[1] : 0; splatVRBuf[o3 + 2] = r;
    splatQRBuf[o4] = cp.q[0]; splatQRBuf[o4 + 1] = cp.q[1]; splatQRBuf[o4 + 2] = cp.q[2]; splatQRBuf[o4 + 3] = dr;
  };
  let pendingBlitItem = null;
  let lazySplatTmpFbo = null;
  const parallelBlitExt = typeof gl.getExtension === 'function' ? gl.getExtension('KHR_parallel_shader_compile') : null;
  let cachedWalls = [], cachedWallCount = 0, cachedInradiusCosh = 1.0, cachedDomCenter = [0, 0], cachedDomHalf = [0.96, 0.96];
  let stillFrames = 0, deepRest1024 = false, anchorDirty = true, anchorTick = 0;
  // (what the window's levers in syncWindow are handed, made once: hypZoomBase's answers, kept, and the frame's facts,
  // filled before each call; and the record of the deep rest's two answers. maxDyeRes stays 0: no caller caps the grid)
  const syncS = {
    ...hypBase, dyeOnly: false, highWall: false, forceFadeOut: false, zoom: 1, cameraStill: false,
    sameDomain: false, sameFamily: false, stillFrames: 0, deepRest1024: false, maxDyeRes: 0, isUhp: false,
    wantHalfR: 0.5, curHalfR: 0,
  };
  const syncOut = { stillFrames: 0, deepRest1024: false };
  // (and what the anchor's lever in step is handed, the same way; and the gate's lever, with the window's own thresholds)
  const anchorS = { ...hypBase, anchorDirty: true, iters: 0, anchorTick: 0 };
  const gateS = { domain: null, enterPpt: ENTER_PPT, exitPpt: EXIT_PPT, ENTER_PPT, EXIT_PPT, minDwellS: MIN_DWELL_S, exitCooldownS: 0 };
  const gateOut = { wallCountDom: 0, highWall: false, effEnterPpt: ENTER_PPT, effExitPpt: EXIT_PPT, effMinDwell: MIN_DWELL_S, effExitCooldown: 1.0 };
  const ANCHOR_RATE = 0.85, ANCHOR_LOCK = 2.6, PARENT_CRISP = 0.45;
  const parentCrispNow = () => (st.multiscale ? PARENT_CRISP : ONE_SCALE.parentCrisp);

  /** The window of the tiles' ink: the camera, how far it sees, and the walls by which a place comes home. */
  function setInkWindow(u) {
    bindDomainUniforms(u, 0);
    if (u.uWinMode != null) gl.uniform1i(u.uWinMode, curWinMode);
    if (u.uWinCenter != null) gl.uniform2f(u.uWinCenter, curWinCenter[0], curWinCenter[1]);
    if (u.uWinHalf != null) gl.uniform2f(u.uWinHalf, curWinHalf[0], curWinHalf[1]);
    gl.uniformMatrix3fv(u.uMNow, false, toColMajor3(curM, mat3Scratch));
    bindStreamInk(u, 1);
  }

  /** What a stream's ink asks: the flow that last carried the window's dye (the fine projection where the step made
   *  one at one scale, else the window's own grid), and for how long. */
  function bindStreamInk(u, unit) {
    if (u.uInkFlow == null) return;
    gl.uniform1i(u.uInkFlow, (!st.multiscale && projectedSize && splatTmpFbo ? splatTmpFbo : rt.getFbos().vel.read).attach(unit));
    gl.uniform1f(u.uInkGap, streamInkGap(sinceInk));
    if (u.uInkLate != null) gl.uniform1f(u.uInkLate, streamInkLate(streamInkGap(sinceInk)));
  }

  function ensureHiResSplatHelper() {
    if (splatBlitP && splatTmpFbo) return true;
    try {
      if (!splatBlitP) {
        if (rt.hasParallelCompile && parallelBlitExt && typeof parallelBlitExt.COMPLETION_STATUS_KHR === 'number') {
          if (!pendingBlitItem) {
            pendingBlitItem = rt.startBatch([SPLAT_BLIT_FS])[0] || null;
            return false;
          }
          if (!gl.getProgramParameter(pendingBlitItem.prog, parallelBlitExt.COMPLETION_STATUS_KHR)) {
            return false;
          }
          splatBlitP = rt.linkCompiledItem(pendingBlitItem);
          pendingBlitItem = null;
        } else {
          splatBlitP = rt.linkCompiledItem(rt.startBatch([SPLAT_BLIT_FS])[0]);
        }
      }
      if (!splatTmpFbo) {
        splatTmpFbo = createSquareFbo(gl, 512, dyeFmt, gl.LINEAR);
        lazySplatTmpFbo = splatTmpFbo;
      }
      return !!(splatBlitP && splatTmpFbo);
    } catch {
      if (pendingBlitItem) { cleanupStagedPrograms(gl, [pendingBlitItem]); pendingBlitItem = null; }
      return false;
    }
  }

  function uploadDomainWalls(domain) {
    const walls = Array.isArray(domain.walls) ? domain.walls : [];
    const { count, inradiusCosh } = packHypWallBuf(walls, MAX_FLUID_WALLS, WALL_TEX_W * 4, wallData);
    cachedWalls = walls;
    cachedWallCount = count;
    cachedInradiusCosh = inradiusCosh;
    const r = domain.rBox || 0.96;
    cachedDomCenter = domain.domCenter ? [domain.domCenter[0], domain.domCenter[1]] : [0, 0];
    cachedDomHalf = domain.domHalf ? [domain.domHalf[0], domain.domHalf[1]] : [r, r];

    if (wallTex) {
      gl.bindTexture(gl.TEXTURE_2D, wallTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, WALL_TEX_W, WALL_TEX_H, gl.RGBA, gl.FLOAT, wallData);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
  }

  function bindDomainUniforms(u, wallUnit) {
    if (u.uWallTex != null) gl.uniform1i(u.uWallTex, rt.bindTex(wallTex, wallUnit));
    if (u.uWallCount != null) gl.uniform1i(u.uWallCount, cachedWallCount);
    if (u.uMaxFoldSteps != null) gl.uniform1i(u.uMaxFoldSteps, MAX_FOLD_STEPS);
    setUniform1fIf(gl, u.uInradiusCosh, cachedInradiusCosh);
    if (u.uDomCenter != null) gl.uniform2f(u.uDomCenter, cachedDomCenter[0], cachedDomCenter[1]);
    if (u.uDomHalf != null) gl.uniform2f(u.uDomHalf, cachedDomHalf[0], cachedDomHalf[1]);
  }

  function runShiftInit(target, parentTex, w, h, forceInit, isVel, parentRes, shiftM, shiftDet, prevState, nextMode, nextCenter, nextHalf, nextM, nextMDet, simTime, plain = false, selfRead = target.read, crisp = parentCrispNow()) {
    const p = progs.shiftInitP;
    gl.useProgram(p.prog);
    gl.uniform1i(p.u.uSelf, selfRead.attach(0));
    gl.uniform1i(p.u.uParent, rt.bindTex(parentTex, 1));
    bindDomainUniforms(p.u, 2);
    if (p.u.uRes2 != null) rt.setUniform2i(p.u.uRes2, w, h);
    if (p.u.uPrevRes2 != null) rt.setUniform2i(p.u.uPrevRes2, prevState.w, prevState.h);
    gl.uniform1i(p.u.uForceInit, forceInit ? 1 : 0);
    gl.uniform1i(p.u.uIsVel, isVel ? 1 : 0);
    gl.uniform1f(p.u.uParentRes, parentRes);
    if (p.u.uWinMode != null) gl.uniform1i(p.u.uWinMode, nextMode);
    if (p.u.uWinCenter != null) gl.uniform2f(p.u.uWinCenter, nextCenter[0], nextCenter[1]);
    if (p.u.uWinHalf != null) gl.uniform2f(p.u.uWinHalf, nextHalf[0], nextHalf[1]);
    if (p.u.uPrevWinMode != null) gl.uniform1i(p.u.uPrevWinMode, prevState.mode);
    if (p.u.uPrevWinCenter != null) gl.uniform2f(p.u.uPrevWinCenter, prevState.center[0], prevState.center[1]);
    if (p.u.uPrevWinHalf != null) gl.uniform2f(p.u.uPrevWinHalf, prevState.half[0], prevState.half[1]);
    gl.uniformMatrix3fv(p.u.uShiftM, false, shiftM === I3 ? IDENTITY_COL3 : toColMajor3(shiftM, mat3Scratch));
    gl.uniform1f(p.u.uShiftDet, shiftDet);
    gl.uniformMatrix3fv(p.u.uMNow, false, toColMajor3(nextM, mat3Scratch));
    gl.uniform1f(p.u.uMNowDet, nextMDet);
    const pw = (parentTex && (parentTex.w || parentTex.width || parentTex.size)) || 0;
    bindZoomShiftExtras(gl, p.u, st, {
      isVel, multiscale: st.multiscale, velBoxPx: target === splatTmpFbo ? 0 : ONE_SCALE.velBox,
      parentWidth: pw, parentCrisp: crisp,
      simRes: Math.max(SIM_W, SIM_H), plain, curlScale: smoothCurlScale(st.blendAlpha, st.detailTimer, DETAIL_TAU), cascadeCurlScale: 1, simTime,
    });
    rt.blit(target.write ? target.write.fbo : target.fbo, w, h);
    if (target.swap) target.swap();
  }

  function maxWinTravel(S, mode, center, half) {
    if (mode !== 1) return maxDiscTravel(S) / Math.max(1e-4, Math.max(half[0], half[1]));
    let worst = 0;
    const inv2X = 0.5 / Math.max(1e-4, half[0]), inv2Y = 0.5 / Math.max(1e-4, half[1]);
    for (const [fx, fy] of [[0, 0], [-0.3, 0], [0.3, 0], [0, -0.3], [0, 0.3]]) {
      const u = center[0] + 2 * fx * half[0];
      const v = Math.max(0.02, center[1] + 2 * fy * half[1]);
      const p = apply(S, uhpToHyp([u, v]));
      if (!(p[2] > 0)) return Infinity;
      const [u2, v2] = hypToUhp(p);
      const d = Math.hypot((u2 - u) * inv2X, (v2 - v) * inv2Y);
      if (d > worst) worst = d;
    }
    return worst;
  }

  const baseMethods = methods(rt, () => {
    rt.releaseSpareDye();
    pausedAnchor = null;
    lastRequested = null;
    projectedSize = 0; curHalfR = 0; curWinMode = 0; curWinCenter = [0, 0]; curWinHalf = [0, 0]; curFeather = 0.085; curPitch = 0;
    curM = I3.slice(); curMDet = 1; curCinv = I3.slice();
    sinceInk = 0;
    film.off(); turnMarkFor = '';
  });
  return {
    ...baseMethods,
    get simRes() { return projectedSize || Math.max(SIM_W, SIM_H); },
    get dyeRes() { return DYE_RES; },
    pressureIters: PRESSURE_ITERS,
    isSplatReady: splats.ready,
    halfR: () => curHalfR,
    winInfo: () => ({
      mode: curWinMode,
      center: curWinCenter,
      half: curWinHalf,
      dyeW: DYE_W,
      dyeH: DYE_H,
      simW: SIM_W,
      simH: SIM_H,
      feather: curFeather,
    }),
    /** How many times further the window's next lay follows a stream back, and lists its copies (STREAM_INK.late). */
    inkLate: () => (st.active && st.valid ? streamInkLate(streamInkGap(sinceInk)) : 1),
    /** The least radius that a texel of the window gives a spot, at the window's worst corner. */
    leastInk: () => {
      if (!(curWinHalf[0] > 0 && curWinHalf[1] > 0)) return 0;
      const step = Math.max((2 * curWinHalf[0]) / DYE_W, (2 * curWinHalf[1]) / DYE_H);
      if (curWinMode === 1) return 0.85 * step / Math.max(0.04, curWinCenter[1] - curWinHalf[1]);
      return 0.85 * step * (2 / Math.max(0.08, 1 - (curWinHalf[0] * curWinHalf[0] + curWinHalf[1] * curWinHalf[1])));
    },
    childInvC: () => curCinv,
    /**
     * Before a frame is drawn: the window's ink with the film in it (shownTex), where a film is shown. `layer`: the
     * engine's (fluid-turn-gl.js, layer()), or null where none is shown; `warm`: a film may come, so the program is
     * begun. The layer and the mark are pictures of the piece: each is brought into the window's frame as the piece's
     * ink is for the anchor (plainly: neither is sharpened), the layer at every call, the mark when the window or the
     * mark is another. Gives whether the picture was made.
     */
    showFilm(layer, simTime = 0, warm = false) {
      film.off();
      if (warm || layer) film.warm();
      if (!layer || !rt.isReady() || !st.active || !st.valid || !(curHalfR > 0) || !progs.shiftInitP) return false;
      const { dye } = rt.getFbos();
      if (!dye) return false;
      // (the layer is of the piece's fineness, and the window shows a part of the piece: twice the anchor's grid holds it)
      const res = Math.max(64, Math.min(2 * anchorRes, 1024, Math.max(DYE_W, DYE_H)));
      try {
        if (!turnMarkFbo) { turnMarkFbo = createSquareFbo(gl, anchorRes, dyeFmt); turnMarkFor = ''; }
        if (!turnLayerFbo || turnLayerRes !== res) {
          if (turnLayerFbo) deleteFbo(gl, turnLayerFbo);
          turnLayerFbo = null; turnLayerRes = 0;
          turnLayerFbo = createSquareFbo(gl, res, dyeFmt); turnLayerRes = res;
        }
      } catch { return false; }
      rt.setPassState();
      // (these pictures are no part of the window's step: what the step wrote last stays what it wrote last)
      const last = rt.getLastFbo();
      const curState = { mode: curWinMode, center: curWinCenter, half: curWinHalf, w: DYE_W, h: DYE_H };
      const bring = (target, tex, size) => runShiftInit(target, tex, size, size, true, false, layer.res, I3, 1, curState,
        curWinMode, curWinCenter, curWinHalf, curM, curMDet, simTime, true, dye.read, 0);
      const at = turnMarkAt;
      const same = turnMarkFor === layer.key && at[0] === curWinMode && at[1] === curWinCenter[0] && at[2] === curWinCenter[1] && at[3] === curWinHalf[0] && at[4] === curWinHalf[1]
        && at[5] === curM[0] && at[6] === curM[1] && at[7] === curM[2] && at[8] === curM[5] && at[9] === curMDet;
      if (!same) {
        bring(turnMarkFbo, layer.mark, anchorRes);
        turnMarkFor = layer.key;
        at[0] = curWinMode; at[1] = curWinCenter[0]; at[2] = curWinCenter[1]; at[3] = curWinHalf[0]; at[4] = curWinHalf[1];
        at[5] = curM[0]; at[6] = curM[1]; at[7] = curM[2]; at[8] = curM[5]; at[9] = curMDet;
      }
      bring(turnLayerFbo, layer.layer, res);
      rt.setLastFbo(last);
      return film.show(dye.read, DYE_W, DYE_H, (u) => {
        gl.uniform1i(u.uLayer, rt.bindTex(turnLayerFbo, 1));
        gl.uniform1i(u.uMask, rt.bindTex(turnMarkFbo, 2));
        gl.uniform1f(u.uGain, layer.gain);
        gl.uniform1f(u.uFlip, layer.flip);
      });
    },
    /** The ink the window shows: its own, or the picture with the film in it where showFilm made one for this frame. */
    shownTex: () => film.tex(baseMethods.dyeTex()),
    // Resolve wall crossings relative to the camera at pause. The grid
    // itself can be far off-centre, so using curM as that camera could
    // select a different copy on the very first pixel of travel.
    trackPausedCamera({ M }) {
      if (maxAbsDiff3(lastCamera, M) <= 1e-10) return;
      pausedAnchor ??= { camera: lastCamera, lookup: curCinv };
      const shift = findBestHypShift(pausedAnchor.camera, M, cachedWalls, cachedWallCount);
      curCinv = hypMul(pausedAnchor.lookup, shift);
      lastCamera = M.slice();
    },

    applySplatBatch(queue, opts = null) {
      if (!rt.isReady() || !st.active || !st.valid || !Array.isArray(queue) || queue.length === 0) return false;
      const cusps = opts && Array.isArray(opts.cusps) && opts.cusps.length > 0 ? opts.cusps : null;
      const dyeOnly = !!(opts && opts.dyeOnly);
      const tiles = opts && opts.ink && !st.multiscale ? splats.tiles() : false;
      if (tiles === null) return false;
      if (tiles) {
        const laid = splats.lay(tiles, opts.ink, rt.getFbos().dye.read.fbo, DYE_W, setInkWindow, DYE_H);
        if (laid) sinceInk = 0;
        return laid;
      }
      const passes = splats.passes();
      if (!passes) return false;
      const [splatVelP, splatDyeP] = passes;
      if (!splatBlitP && passes[2]) splatBlitP = passes[2];
      rt.setPassState();
      const { vel, dye } = rt.getFbos();
      const mNowCol = toColMajor3(curM, mat3Scratch);
      let laidDye = false;

      const flushChunk = (copyCount, pktCount, hasPush) => {
        if (hasPush && st.multiscale && !dyeOnly) {
          gl.useProgram(splatVelP.prog);
          gl.uniform1i(splatVelP.u.uTarget, vel.read.attach(0));
          bindDomainUniforms(splatVelP.u, 1);
          if (splatVelP.u.uRes2 != null) rt.setUniform2i(splatVelP.u.uRes2, SIM_W, SIM_H);
          if (splatVelP.u.uWinMode != null) gl.uniform1i(splatVelP.u.uWinMode, curWinMode);
          if (splatVelP.u.uWinCenter != null) gl.uniform2f(splatVelP.u.uWinCenter, curWinCenter[0], curWinCenter[1]);
          if (splatVelP.u.uWinHalf != null) gl.uniform2f(splatVelP.u.uWinHalf, curWinHalf[0], curWinHalf[1]);
          gl.uniformMatrix3fv(splatVelP.u.uMNow, false, mNowCol);
          gl.uniform1f(splatVelP.u.uMNowDet, curMDet);
          gl.uniform1i(splatVelP.u.uSplatCount, copyCount);
          gl.uniform3fv(splatVelP.u.uSplatQ, splatQBuf);
          gl.uniform3fv(splatVelP.u.uSplatVR, splatVRBuf);
          rt.blit(vel.write.fbo, SIM_W, SIM_H);
          vel.swap();
        }
        if (opts && opts.velOnly) return;
        const useCoarseSplat = st.multiscale && !dyeOnly && Math.max(DYE_W, DYE_H) >= 1024 && ensureHiResSplatHelper();
        const splatW = useCoarseSplat ? splatTmpFbo.size : DYE_W;
        const splatH = useCoarseSplat ? splatTmpFbo.size : DYE_H;
        gl.useProgram(splatDyeP.prog);
        gl.uniform1i(splatDyeP.u.uTarget, dye.read.attach(0));
        bindDomainUniforms(splatDyeP.u, 1);
        if (splatDyeP.u.uRes2 != null) rt.setUniform2i(splatDyeP.u.uRes2, splatW, splatH);
        if (splatDyeP.u.uWinMode != null) gl.uniform1i(splatDyeP.u.uWinMode, curWinMode);
        if (splatDyeP.u.uWinCenter != null) gl.uniform2f(splatDyeP.u.uWinCenter, curWinCenter[0], curWinCenter[1]);
        if (splatDyeP.u.uWinHalf != null) gl.uniform2f(splatDyeP.u.uWinHalf, curWinHalf[0], curWinHalf[1]);
        gl.uniformMatrix3fv(splatDyeP.u.uMNow, false, mNowCol);
        gl.uniform1i(splatDyeP.u.uCopyCount, copyCount);
        gl.uniform1i(splatDyeP.u.uPktCount, pktCount);
        if (splatDyeP.u.uAddOnly !== undefined && splatDyeP.u.uAddOnly !== null) {
          gl.uniform1i(splatDyeP.u.uAddOnly, useCoarseSplat ? 1 : 0);
        }
        gl.uniform4fv(splatDyeP.u.uSplatQR, splatQRBuf);
        gl.uniform4fv(splatDyeP.u.uPktColor, splatColBuf);
        gl.uniform2fv(splatDyeP.u.uPktRange, splatRngBuf);
        bindStreamInk(splatDyeP.u, 2);
        laidDye = true;
        if (useCoarseSplat) {
          rt.blit(splatTmpFbo.fbo, splatW, splatH);
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          gl.useProgram(splatBlitP.prog);
          gl.uniform1i(splatBlitP.u.uSrc, splatTmpFbo.attach(0));
          gl.uniform2f(splatBlitP.u.uDstInv, 1 / DYE_W, 1 / DYE_H);
          rt.blit(dye.read.fbo, DYE_W, DYE_H);
          gl.disable(gl.BLEND);
        } else {
          rt.blit(dye.write.fbo, DYE_W, DYE_H);
          dye.swap();
        }
      };

      // (at most 12 packets and 48 copies a chunk; a pure cusp well is left out)
      const didAny = runSplatChunks(queue, 'H', 12, 48, hypCopiesOf, isPureCuspWell, cusps, packHypCopy, splatColBuf, splatRngBuf, flushChunk);
      if (laidDye) sinceInk = 0;
      return didAny;
    },

    syncWindow(domain, {
      M = I3, C = I3, Cinv = null, wantHalfR = 0.5, zoom = 1, parentPpt = 0,
      parentVelTex, parentDyeTex, parentDyeRes = 512, simTime = 0, dt = 1 / 60, forceFadeOut = false,
      dyeOnly = false, enterPpt = ENTER_PPT, exitPpt = EXIT_PPT, minDwellS = MIN_DWELL_S, exitCooldownS = 0,
      isUhp = false, isBand = false, winMode = 0, winCenter = null, winHalf = null, feather = 0.085,
    } = {}) {
      if (!flag('fluid.hypZoom') || !domain || domain.kind !== 'H' || !rt.pollReady()) {
        st.active = false; st.blendAlpha = 0; st.targetBlend = 0; st.detailTimer = 0;
        st.stateAge = MIN_DWELL_S; st.needsStepAfterShift = false;
        return false;
      }
      const safeDt = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 1 / 60));
      st.stateAge = Math.min(10, st.stateAge + safeDt);

      // (what the gate is given, longer on a piece of twelve walls or more: hypGateTimes of src/plan-fluid-parts.js)
      gateS.domain = domain; gateS.enterPpt = enterPpt; gateS.exitPpt = exitPpt; gateS.minDwellS = minDwellS; gateS.exitCooldownS = exitCooldownS;
      hypGateTimes(dev, gateS, gateOut);
      const { highWall, effEnterPpt, effExitPpt, effMinDwell, effExitCooldown } = gateOut;

      pausedAnchor = null;
      const sameDomain = st.valid && st.domainKey === domain.key;
      const sameFamily = !sameDomain && st.valid && st.active && typeof st.domainKey === 'string' && typeof domain.key === 'string'
        && st.domainKey.split('|').slice(0, 3).join('|') === domain.key.split('|').slice(0, 3).join('|');
      const gate = evaluateSyncGate(st, {
        sameOrFamily: sameDomain || sameFamily,
        wantEnter: !forceFadeOut && (zoom > ENTER_ZOOM || parentPpt > effEnterPpt),
        wantStay: !forceFadeOut && (zoom > EXIT_ZOOM || parentPpt > effExitPpt || (st.stateAge < effMinDwell && (zoom > 1.04 || parentPpt > Math.min(1.22, effExitPpt)))),
        strongOverride: !forceFadeOut && (zoom >= 1.55 || parentPpt >= (highWall ? 3.2 : Math.max(1.85, effEnterPpt + 0.4))),
        sameDomainKey: st.domainKey === domain.key,
        dt: safeDt, tau: HYP_ZOOM_TAU_S, minDwellS: effMinDwell, exitCooldownS: effExitCooldown, targetThreshold: 0.5, fadeCutoff: 0.002, fadeCompareInclusive: true, clearValidOnFadeOut: true,
      });
      const baseM = Array.isArray(M) && M.length === 9 ? M : I3;
      if (gate !== 'active') {
        // The fading texture stays in its old chart. Move the lookup with the camera,
        // including changes of representative at walls. Taking each step separately
        // keeps the patch attached to the same copy even after a long swipe.
        if (gate === 'fading' && maxAbsDiff3(lastCamera, baseM) > 1e-10) {
          curCinv = hypMul(curCinv, findBestHypShift(lastCamera, baseM, cachedWalls, cachedWallCount));
          lastCamera = baseM.slice();
        }
        lastRequested = null;
        stillFrames = 0;
        deepRest1024 = false;
        anchorDirty = true;
        return gate === 'fading';
      }

      lastCamera = baseM.slice();
      const childC = Array.isArray(C) && C.length === 9 ? C : I3;
      const childCinv = Array.isArray(Cinv) && Cinv.length === 9 ? Cinv.slice() : hypInv(childC);
      const nextM = childC === I3 ? baseM.slice() : hypMul(baseM, childC);
      const nextMDet = hypDet(nextM) < 0 ? -1 : 1;
      const wasActive = (sameDomain || sameFamily) && st.active;
      // The visible crop can shrink much faster than the whole disc.
      // Use the half-plane's two-step resize hysteresis for it too.
      const shiftedDisc = !isUhp && !isBand && childC[8] > 1;
      syncS.isUhp = isUhp || shiftedDisc; syncS.wantHalfR = wantHalfR; syncS.curHalfR = curHalfR;
      const shrink = hypWindowShrink(dev, syncS);
      if (st.domainKey !== domain.key) uploadDomainWalls(domain);

      const hasPrevFamily = (sameDomain || sameFamily) && curHalfR > 0;
      const shiftM = hasPrevFamily ? findBestHypShift(curM, nextM, cachedWalls, cachedWallCount) : I3.slice();
      const shiftDet = hypDet(shiftM) < 0 ? -1 : 1;
      const nextMode = winMode === 1 && winHalf && winHalf[0] > 0 && winHalf[1] > 0 ? 1 : 0;
      const hasCustomHalf = !!(winHalf && winHalf[0] > 0 && winHalf[1] > 0);
      const wantHalfX = hasCustomHalf ? winHalf[0] : wantHalfR;
      const wantHalfY = hasCustomHalf ? winHalf[1] : wantHalfR;
      const nextCenter = (hasCustomHalf && winCenter) ? [winCenter[0], winCenter[1]] : [0, 0];
      const nextFeather = hasCustomHalf && feather > 0 ? feather : 0.085;
      const wantAr = hasCustomHalf ? Math.max(0.25, Math.min(4, wantHalfX / Math.max(1e-5, wantHalfY))) : 1;

      // (a tablet's deep rest, a rule with memory: hypZoomFrameNext of src/plan-fluid-parts.js)
      const shiftEpsPre = Math.max(1e-4, 0.5 * (curHalfR || 0.5) / Math.max(64, DYE_RES));
      const wantPitchPre = hasCustomHalf ? Math.max((2 * wantHalfX) / DYE_W, (2 * wantHalfY) / DYE_H) : 0;
      const sameShapePre = hasPrevFamily && sameDomain && nextMode === curWinMode
        && (hasCustomHalf
          ? (curPitch > 0 && Math.abs(snapPitch(wantPitchPre, !shrink ? curPitch : 0) - curPitch) <= 1e-6
              && Math.abs(Math.log(wantAr / (DYE_W / Math.max(1, DYE_H)))) < 0.22)
          : Math.abs(snapHypSpan(wantHalfR, !shrink && (sameDomain || sameFamily) ? curHalfR : 0) - curHalfR) <= 1e-6);
      // Small pans move the lookup but can leave curM behind permanently.
      // Measure tablet rest against the last requested view in that case.
      const cameraStill = sameShapePre
        && (maxAbsDiff3(shiftM, I3) <= shiftEpsPre || (lastRequested !== null && maxAbsDiff3(lastRequested, nextM) <= shiftEpsPre));
      lastRequested = hypBase.isTabletHigh ? nextM : null;
      syncS.dyeOnly = dyeOnly; syncS.highWall = highWall; syncS.forceFadeOut = forceFadeOut; syncS.zoom = zoom;
      syncS.cameraStill = cameraStill; syncS.sameDomain = sameDomain; syncS.sameFamily = sameFamily;
      syncS.stillFrames = stillFrames; syncS.deepRest1024 = deepRest1024;
      hypZoomFrameNext(dev, syncS, syncOut);
      stillFrames = syncOut.stillFrames;
      deepRest1024 = syncOut.deepRest1024;

      // (the ink grid the window wants, capped: hypZoomDyeRes of src/plan-fluid-parts.js)
      syncS.deepRest1024 = deepRest1024; syncS.isUhp = isUhp; syncS.DYE_RES = DYE_RES;
      const targetBudgetSide = hypZoomDyeRes(dev, syncS);
      const curAr = DYE_W / Math.max(1, DYE_H);
      const keepAr = hasCustomHalf && sameDomain && Math.abs(Math.log(wantAr / curAr)) < 0.22
        && Math.abs(Math.log((DYE_W * DYE_H) / (targetBudgetSide * targetBudgetSide))) < 0.25;
      const sideCap = highWall ? Math.min(maxTexSize, targetBudgetSide) : maxTexSize;
      const [wantDyeW, wantDyeH] = keepAr
        ? [DYE_W, DYE_H]
        : (hasCustomHalf ? rectGridSize(targetBudgetSide, wantAr, sideCap, 256, 64) : [targetBudgetSide, targetBudgetSide]);
      const [wantSimW, wantSimH] = keepAr
        ? [SIM_W, SIM_H]
        : (hasCustomHalf ? rectGridSize(SIM_RES, wantDyeW / wantDyeH, Math.max(256, SIM_RES * 2), 64, 16) : [SIM_RES, SIM_RES]);
      // On desktop the first pinch can replace the warm grid with 1536
      // and then need it back 32 ms later. Only hold a spare for this
      // crossing. Phones, tablets and the smaller high-wall cap opt out.
      let dyeResChanged = false;
      if (wantDyeW !== DYE_W || wantDyeH !== DYE_H || wantSimW !== SIM_W || wantSimH !== SIM_H) {
        const keepDye = !dev.isPhone && !hypBase.isTabletHigh && !highWall
          && wantDyeW === wantDyeH && DYE_W === DYE_H
          && Math.min(DYE_RES, wantDyeW) === 1536 && Math.max(DYE_RES, wantDyeW) <= 2560;
        const sizeChanged = rt.resizeGrid(wantDyeW, wantDyeH, wantSimW, wantSimH, keepDye ? 120 : 0);
        if (sizeChanged) {
          const [nw, nh] = rt.getDyeSize();
          const [sw, sh] = rt.getSimSize();
          dyeResChanged = nw !== DYE_W || nh !== DYE_H || sw !== SIM_W || sh !== SIM_H;
          DYE_W = nw; DYE_H = nh; DYE_RES = Math.max(nw, nh);
          SIM_W = sw; SIM_H = sh;
        }
      }

      // Quantize the conformal pitch (2*half/res) in half-octaves with hysteresis so gentle zoom never churns.
      const prevState = { mode: curWinMode, center: curWinCenter.slice(), half: curWinHalf.slice(), w: DYE_W, h: DYE_H };
      let nextHalfX, nextHalfY, nextHalfR;
      if (hasCustomHalf) {
        const wantPitch = Math.max((2 * wantHalfX) / DYE_W, (2 * wantHalfY) / DYE_H);
        const allowHyst = !shrink && (sameDomain || sameFamily) && nextMode === curWinMode && !dyeResChanged && curPitch > 0;
        const usePitch = snapPitch(wantPitch, allowHyst ? curPitch : 0);
        nextHalfX = 0.5 * usePitch * DYE_W;
        nextHalfY = 0.5 * usePitch * DYE_H;
        // Clamp disc mode corners strictly inside the unit disc while preserving equal texel pitch.
        if (nextMode === 0) {
          const lim = 0.92;
          if (nextHalfX > lim || nextHalfY > lim) {
            const s = lim / Math.max(nextHalfX, nextHalfY);
            nextHalfX *= s; nextHalfY *= s;
          }
        }
        curPitch = Math.max((2 * nextHalfX) / DYE_W, (2 * nextHalfY) / DYE_H);
        nextHalfR = Math.max(nextHalfX, nextHalfY);
      } else {
        nextHalfR = snapHypSpan(wantHalfR, !shrink && (sameDomain || sameFamily) ? curHalfR : 0);
        nextHalfX = nextHalfR;
        nextHalfY = nextHalfR;
        curPitch = (2 * nextHalfR) / DYE_W;
      }

      const preserveFamily = (sameDomain || sameFamily) && !dyeResChanged;
      const coldInit = !preserveFamily || !(curWinHalf[0] > 0 && curWinHalf[1] > 0);
      const modeChanged = preserveFamily && nextMode !== curWinMode;
      const octaveChanged = preserveFamily && (Math.abs(nextHalfX - curWinHalf[0]) > 1e-6 || Math.abs(nextHalfY - curWinHalf[1]) > 1e-6);
      const centerChanged = preserveFamily && (Math.abs(nextCenter[0] - curWinCenter[0]) > 0.04 * nextHalfX || Math.abs(nextCenter[1] - curWinCenter[1]) > 0.04 * nextHalfY);
      // In a moving window, let the lookup follow small camera
      // steps without filtering the whole dye grid on each step.
      const shiftEps = Math.max(1e-4, 0.5 * (curHalfR || 0.5) / Math.max(64, DYE_RES));
      const keepGrid = sameDomain && !coldInit && !modeChanged && !octaveChanged && !centerChanged
        && maxWinTravel(shiftM, curWinMode, curWinCenter, curWinHalf) < 0.016;
      const needReproject = !keepGrid && (coldInit || modeChanged || octaveChanged || centerChanged || maxAbsDiff3(shiftM, I3) > shiftEps);
      if (needReproject || !sameDomain) anchorDirty = true;

      if (coldInit) {
        st.blendAlpha = 0; st.detailTimer = 0;
        if (!wasActive || st.targetBlend <= 0.5) st.stateAge = 0;
      } else {
        if (!wasActive || st.targetBlend <= 0.5) st.stateAge = 0;
        if (st.multiscale) {
          if (sameFamily) st.detailTimer = Math.min(st.detailTimer, DETAIL_TAU * 0.40);
          else if (octaveChanged && nextHalfR > curHalfR) st.detailTimer = Math.min(st.detailTimer, DETAIL_TAU * 0.60);
        }
      }
      st.targetBlend = 1;
      advanceEnterRamp(st, safeDt, HYP_ZOOM_TAU_S, DETAIL_TAU);

      const prevHalfR = curHalfR;
      const wasValid = st.valid;
      st.domainKey = domain.key;
      if (keepGrid) {
        curCinv = hypMul(shiftM, childCinv);
      } else {
        curHalfR = nextHalfR; curWinMode = nextMode; curWinCenter = nextCenter; curWinHalf = [nextHalfX, nextHalfY]; curFeather = nextFeather;
        curM = nextM; curMDet = nextMDet; curCinv = childCinv;
      }
      st.active = true;

      if (!preserveFamily) st.pendingTransition = { kind: 'init', prevSpan: wasValid ? 2 * prevHalfR : 0, newSpan: 2 * curHalfR, abrupt: false };
      else if (octaveChanged) st.pendingTransition = { kind: 'octave', prevSpan: 2 * prevHalfR, newSpan: 2 * curHalfR, abrupt: false };

      if (needReproject && parentVelTex && parentDyeTex) {
        const { vel, dye } = rt.getFbos();
        finishZoomReproject(
          rt, st, Math.max(SIM_W, SIM_H), coldInit, coldInit,
          dyeOnly ? null : () => runShiftInit(vel, parentVelTex, SIM_W, SIM_H, coldInit, true, parentDyeRes, shiftM, shiftDet, prevState, curWinMode, curWinCenter, curWinHalf, curM, curMDet, simTime),
          () => runShiftInit(dye, parentDyeTex, DYE_W, DYE_H, coldInit, false, parentDyeRes, shiftM, shiftDet, prevState, curWinMode, curWinCenter, curWinHalf, curM, curMDet, simTime),
        );
      }
      st.valid = true;
      return true;
    },

    step({
      dt = 1 / 60, simTime = 0, velFade = 0.985, dyeFade = 0.9975, curlStrength = 28.0,
      viscosity = undefined, parentVelTex, parentDyeTex, parentDyeRes = 512,
      dyeAdvect = 'maccormack', pressureIters = undefined, dyeOnly = false, jetRadius = 0,
    } = {}) {
      if (!rt.isReady() || !st.active || !st.valid || !(curHalfR > 0)) return false;
      const ps = prepareZoomStep(st, {
        dt, clampDt: true, velFade, dyeFade, curlStrength, viscosity,
        simRes: SIM_RES, blendTau: HYP_ZOOM_TAU_S, detailTau: DETAIL_TAU, targetThreshold: 0.5,
        maxPressureIters: PRESSURE_ITERS, pressureIters, fadeAlphaCut: 0.002, fadeInclusive: true,
      });
      if (!ps) { st.blendAlpha = 0; st.active = false; st.valid = false; return false; }
      rt.setPassState();

      const { iters, vt, velDissip, dyeDissip } = ps;
      const mNowCol = toColMajor3(curM, mat3Scratch);
      const lockFrac = lockFactorNow(st.detailTimer, DETAIL_TAU);
      const oneScaleTaper = st.multiscale || curHalfR >= 0.15 ? 1.0 : Math.max(0.0, Math.min(1.0, (curHalfR - 0.03) / 0.12));
      const anchorRate = (st.multiscale ? ANCHOR_RATE : ONE_SCALE.anchorRate) * oneScaleTaper;
      const { vel, dye } = rt.getFbos();
      const bindAnchorDye = (unit) => (parentDyeAnchorFbo ? parentDyeAnchorFbo.attach(unit) : rt.bindTex(parentDyeTex, unit));

      // One scale projects parent flow, with no local velocity solve. The
      // multiscale splat target is idle here. Only a float target can store
      // signed velocity. Read the old velocity from a different attachment.
      const projectedVel = !st.multiscale && !dyeOnly && splatTmpFbo?.size > Math.max(SIM_W, SIM_H)
        && dyeFmt.type === gl.HALF_FLOAT && needsFineProjection(jetRadius, curHalfR, Math.max(SIM_W, SIM_H))
        ? splatTmpFbo : null;
      const curState = { mode: curWinMode, center: curWinCenter, half: curWinHalf, w: DYE_W, h: DYE_H };
      const project = (target, w, h = w) => runShiftInit(target, parentVelTex, w, h, true, true, parentDyeRes,
        I3, 1, curState, curWinMode, curWinCenter, curWinHalf, curM, curMDet, simTime, true, vel.read);
      // On returning to a local solve the old double buffer no longer tracks
      // the parent. Refresh it before curl, even if splats reused the target.
      if (!dyeOnly) {
        if (projectedSize && st.multiscale) project(vel, SIM_W, SIM_H);
        projectedSize = projectedVel?.size || 0;
      }
      const bindWin = (u) => {
        if (u.uWinMode != null) gl.uniform1i(u.uWinMode, curWinMode);
        if (u.uWinCenter != null) gl.uniform2f(u.uWinCenter, curWinCenter[0], curWinCenter[1]);
        if (u.uWinHalf != null) gl.uniform2f(u.uWinHalf, curWinHalf[0], curWinHalf[1]);
      };
      if (!dyeOnly) sinceInk += dt;
      runZoomPdeStep({
        gl, rt, progs, simRes: Math.max(SIM_W, SIM_H), dyeRes: DYE_RES,
        simW: SIM_W, simH: SIM_H, dyeW: DYE_W, dyeH: DYE_H, iters, dt, velDissip, dyeDissip,
        curlScale: smoothCurlScale(st.blendAlpha, st.detailTimer, DETAIL_TAU), vt,
        velLock: Math.min(0.85, (3.4 + 14.0 * lockFrac) * dt),
        dyeLock: Math.min(0.78, ((st.multiscale ? ANCHOR_LOCK : ONE_SCALE.anchorRate * oneScaleTaper) + 12.0 * lockFrac) * dt),
        anchorRate, seepRate: st.seepRate, seepCap: st.seepCap,
        simTime,
        dyeAdvect,
        multiscale: st.multiscale,
        useOneScaleVel: true,
        projectedVel,
        onOneScaleVel: () => project(projectedVel || vel, projectedVel ? projectedSize : SIM_W, projectedVel ? projectedSize : SIM_H),
        bindExtent: bindWin,
        bindAdvectVelExtent: bindWin,
        bindVorticityExtra: (u) => {
          gl.uniform1i(u.uParentVel, rt.bindTex(parentVelTex, 3));
          bindDomainUniforms(u, 4);
          bindWin(u);
          gl.uniformMatrix3fv(u.uMNow, false, mNowCol);
          gl.uniform1f(u.uMNowDet, curMDet);
        },
        bindPressureSize: (u, sw, sh) => {
          if (u.uRes2 != null) rt.setUniform2i(u.uRes2, sw, sh);
        },
        onBeforeDyeAnchor: () => {
          if (!dyeOnly && parentDyeTex && parentDyeAnchorFbo) {
            // (whether the anchor is made again in this step: hypAnchorCadence of src/plan-fluid-parts.js)
            anchorS.anchorDirty = anchorDirty; anchorS.iters = iters; anchorS.anchorTick = anchorTick;
            if (hypAnchorCadence(dev, anchorS)) {
              runShiftInit(parentDyeAnchorFbo, parentDyeTex, anchorRes, anchorRes, true, false, parentDyeRes, I3, 1, curState, curWinMode, curWinCenter, curWinHalf, curM, curMDet, simTime, true, dye.read);
              anchorDirty = false;
            }
            anchorTick++;
          }
        },
        bindDyeAdvectExtra: (u) => {
          gl.uniform1i(u.uParentDye, bindAnchorDye(2));
        },
        bindDyeMacCormackExtra: (u) => {
          gl.uniform1i(u.uParentDye, bindAnchorDye(3));
          if (u.uRes2 != null) rt.setUniform2i(u.uRes2, DYE_W, DYE_H);
        },
        dyeOnly,
      });
      return true;
    },

    dispose() {
      if (pendingBlitItem) { cleanupStagedPrograms(gl, [pendingBlitItem]); pendingBlitItem = null; }
      if (lazySplatTmpFbo) { deleteFbo(gl, lazySplatTmpFbo); lazySplatTmpFbo = null; }
      if (turnMarkFbo) { deleteFbo(gl, turnMarkFbo); turnMarkFbo = null; turnMarkFor = ''; }
      if (turnLayerFbo) { deleteFbo(gl, turnLayerFbo); turnLayerFbo = null; turnLayerRes = 0; }
      film.dispose();
      rt.dispose([...new Set([...splats.take(), splatBlitP, film.take()].filter(Boolean))]);
      splatBlitP = null;
      parentDyeAnchorFbo = splatTmpFbo = wallTex = null;
      baseMethods.invalidate();
    },
  };
}
