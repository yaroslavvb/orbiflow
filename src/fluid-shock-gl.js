// fluid-shock-gl.js — Velocity-guided coherence-enhancing shock filter for magnified fluid views.
// Runs in RGBA16F right before bloomPass across Hyperbolic (H), Euclidean (E), and Spherical (S)
// charts when the rendered view has magnified texels (ppt > 1.65) and low motion blur.

import { defineFlag, flag } from './flags.js';
import { stageProgramSpec, finalizeStagedProgram, cleanupStagedPrograms, createFbo, deleteFbo, deletePrograms, bindTex2D, bindUniforms, drawFullscreen, createLruPool } from './gl-utils.js';
import { toColMajor3 } from './gl-math.js';
import { setPassStateGl } from './fluid-shaders-common.js';
import { bindRadialUniform } from './radial-chart.js';
import { bindDeepUniforms } from './hyp-deep-zoom.js';
import { setBall } from './ball-near.js';
import { SHOCK_SHADERS } from './fluid-shock-shaders.js';
import { createPassPrograms, passVao } from './fluid-pass-gl.js';
import { bindInks } from './fluid-display-uniforms.js';
import { bindRingStep } from './fluid-ring-round.js';

export { SHOCK_SHADERS };

defineFlag('fluid.shockFilter', true, {
  desc: 'Velocity-guided coherence-enhancing shock filter for magnified fluid views',
});

const ss = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Pure per-frame plan for whether and how strongly the shock filter runs.
 * Requires `paused === true` and `ppt > 2.0`, guaranteeing zero live program compiles or FBO
 * passes while playing, panning, or zooming live views. Ramps smoothly across ppt in [2.0, 5.0],
 * scales stride/tensor reach with `ppt` up to z=32+, and keeps paused scroll/pan active (with
 * bounded iterations) whenever motion blur shutter is not heavy.
 */
export function computeShockPlan({
  ppt = 1,
  paused = false,
  overlay = false,
  shut = false,
  shutOpen = 0,
  motionAlpha = 0,
  tier = 0,
  isPhone = false,
  flagOn = true,
  zooming = false,
  movingTouch = false,
  seeding = false,
} = {}) {
  const inactive = { active: false, strength: 0, iters: 0, maxRadius: 1, tensorScale: 1 };
  if (!paused || seeding || !flagOn || overlay || tier >= 2 || !Number.isFinite(ppt) || ppt <= 2.0) return inactive;

  const pptWeight = ss(2.0, 5.0, ppt);
  const shutWeight = shut
    ? (1 - ss(0.05, 0.30, Number.isFinite(shutOpen) && shutOpen > 0 ? shutOpen : 1))
    : 1;
  const mAlpha = Number.isFinite(motionAlpha) ? Math.max(0, motionAlpha) : 0;
  // Keep shock active during gentle/settling paused scroll so sharpness and intensity do not drop out
  // as soon as motionAlpha rises above 0.10; gently taper at high motionAlpha while capping iters.
  const motionWeight = 1 - 0.25 * ss(0.20, 0.90, mAlpha);

  const strength = pptWeight * shutWeight * motionWeight;
  if (!(strength > 0.01)) return inactive;

  const maxIters = isPhone ? 5 : 8;
  let iters = Math.max(3, Math.round(maxIters * (0.45 + 0.55 * strength)));
  if (zooming || movingTouch || mAlpha > 0.15) iters = Math.min(iters, maxIters <= 5 ? 3 : 4);
  const maxRadius = Math.max(1.5, Math.min(isPhone ? 7.5 : 14.0, 0.62 * ppt));
  const tensorScale = Math.max(1.5, Math.min(isPhone ? 14.0 : 26.0, 1.15 * ppt));
  return { active: true, strength, iters, maxRadius, tensorScale };
}

const spec = (name, label, wall = false) => [SHOCK_SHADERS.QUAD_VS, SHOCK_SHADERS[name], { ...(wall ? { wall } : null), label: `fluid-shock-gl ${label} failed` }];
const CORE = [spec('SHOCK_TENSOR_FS', 'tensor'), spec('SHOCK_TENSOR_BLUR_FS', 'blur'), spec('SHOCK_STEP_FS', 'step'), spec('SHOCK_BLIT_FS', 'blit')];
const VELOCITY = { H: spec('SHOCK_VEL_H_FS', 'velH', true), E: spec('SHOCK_VEL_E_FS', 'velE'), S: spec('SHOCK_VEL_S_FS', 'velS') };

/**
 * Create the velocity-guided coherence-enhancing shock filter pass. A picture of it: beginScene, the piece drawn into sceneFbo(), the
 * flow's directions (renderVelocityH, E or S), and apply.
 */
export function createFluidShockPass(gl, emptyVao = null, { isFloat = true, perf = null } = {}) {
  const own = passVao(gl, emptyVao), { vao } = own;
  let perfHooks = perf || null;
  const mat3Scratch = new Float32Array(9), toCol3 = (M) => toColMajor3(M, mat3Scratch);
  const core = createPassPrograms(gl, CORE, { off: !isFloat });
  const drawPass = (fbo, w, h) => drawFullscreen(gl, fbo, w, h, perfHooks);

  // ---- the flow's directions: a program for each kind of piece, made when it is first asked for ({ st }: begun, { p }: made)
  const velocity = { H: {}, E: {}, S: {} }, made = [];
  function ensureVelocity(kind, forceSync) {
    const it = velocity[kind];
    if (it.p || it.failed) return it.p || null;
    try {
      if (!it.st) it.st = stageProgramSpec(gl, VELOCITY[kind]);
      if (!forceSync && !core.linked(it.st)) return null;
      it.p = finalizeStagedProgram(gl, it.st);
      made.push(it.p);
    } catch {
      cleanupStagedPrograms(gl, [it.st]);
      it.failed = true;
    }
    it.st = null;
    return it.p || null;
  }

  // ---- the pictures of a size: the scene twice, read and written in turn, the tensor twice at half its size, the directions at a quarter
  let at = null;
  const targets = (b) => [b.sceneIn, b.sceneOut, b.tenA, b.tenB, b.velFbo];
  const freeBundle = (b) => { for (const f of targets(b)) deleteFbo(gl, f); };
  const bundlePool = createLruPool(2, freeBundle);
  function ensureFbos(wPx, hPx) {
    const key = `${wPx}x${hPx}`;
    if (at && at.key === key) return true;
    let b = bundlePool.get(key);
    if (!b) {
      const make = (w, h) => createFbo(gl, w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR);
      const tenW = Math.max(64, Math.ceil(wPx / 2)), tenH = Math.max(64, Math.ceil(hPx / 2));
      b = {
        key, wPx, hPx,
        sceneIn: make(wPx, hPx), sceneOut: make(wPx, hPx), tenA: make(tenW, tenH), tenB: make(tenW, tenH),
        velFbo: make(Math.min(tenW, Math.max(64, Math.ceil(wPx / 4))), Math.min(tenH, Math.max(64, Math.ceil(hPx / 4)))),
      };
      if (!targets(b).every(Boolean)) { freeBundle(b); return false; }
      bundlePool.set(key, b);
      bundlePool.trim(key);
    }
    at = b;
    return true;
  }

  function clearPicture(target) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.viewport(0, 0, target.w, target.h);
    setPassStateGl(gl, vao);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  /** The picture of the flow's directions on a piece of that kind, from its flow `velTex`; an empty one where it cannot be drawn. Gives whether it was. */
  function renderVelocity(kind, velTex, forceSync, size, setPiece) {
    const p = at && velTex ? ensureVelocity(kind, forceSync) : null;
    if (!p) { if (at) clearPicture(at.velFbo); return false; }
    const { fbo, w, h } = at.velFbo;
    setPassStateGl(gl, vao);
    gl.useProgram(p.prog);
    setPiece(p, [size[0] / w, size[1] / h]);
    drawPass(fbo, w, h);
    return true;
  }

  return {
    setPerf(p) { perfHooks = p || null; },
    isReady: core.ready,
    pollReady: core.poll,

    beginScene(wPx, hPx, { forceSync = false } = {}) {
      if (core.failed() || !flag('fluid.shockFilter') || !gl || !(wPx > 0) || !(hPx > 0)) return false;
      if (!core.poll(forceSync)) return false;
      if (!ensureFbos(Math.max(1, Math.round(wPx)), Math.max(1, Math.round(hPx)))) return false;
      clearPicture(at.sceneIn);
      return true;
    },

    sceneFbo: () => (at ? at.sceneIn : null),

    renderVelocityH: ({
      velTex, chartId, uhp, center, rpx, deep = null, radial = null, size, picToDom, uhpPeriod = 0, round = null,
      wallCount = 0, maxFoldSteps = 40, inradiusCosh = 1.0, domCenter, domHalf, colorSym = null, onSheet = 0, forceSync = false,
    } = {}) => renderVelocity('H', velTex, forceSync, size, (p, uInvPxScale) => {
      bindUniforms(gl, p, {
        uVelocity: { tex: velTex, unit: 0 },
        uChart: { i: chartId },
        uUhp: uhp,
        uCenter: center,
        uRpx: rpx,
        uSize: size,
        uInvPxScale,
        uPicToDom: toCol3(picToDom),
        uUhpPeriod: round?.turn || uhpPeriod,
        uWallCount: { i: wallCount },
        uMaxFoldSteps: { i: maxFoldSteps },
        uInradiusCosh: inradiusCosh,
        uDomCenter: domCenter,
        uDomHalf: domHalf,
        uOnSheet: { i: onSheet },
      });
      bindInks(gl, p.u, colorSym, null);
      bindRingStep(gl, p.u, round);
      bindDeepUniforms(gl, p.u, deep ? { deep } : null);
      bindRadialUniform(gl, p.u, radial);
    }),

    renderVelocityE: ({
      velTex, center, size, scaleE, vi0, vi1, inv, frieze = 0, stripHalf = 1,
      rpx = 1, euclidChart = 0, euclidParam, near = null, forceSync = false,
    } = {}) => renderVelocity('E', velTex, forceSync, size, (p, uInvPxScale) => {
      bindUniforms(gl, p, {
        uVelocity: { tex: velTex, unit: 0 },
        uCenter: center,
        uSize: size,
        uInvPxScale,
        uScaleE: scaleE,
        uVi0: [vi0[0], vi0[1], vi0[2], 0],
        uVi1: [vi1[0], vi1[1], vi1[2], 0],
        uInv: inv,
        uFrieze: { i: frieze ? 1 : 0 },
        uStripHalf: stripHalf,
        uRpx: rpx,
        uEuclidChart: { i: euclidChart },
        uEuclidParam: euclidParam,
      });
      if (near) setBall(gl, p.u, near);
    }),

    renderVelocityS: ({
      velCubeTex, peirceLutTex = null, usePeirceLut = 0, peircePan, sphereChart = 0,
      sphereScale = 1, center, rpx = 1, dpr = 1, size, picToDom, forceSync = false,
    } = {}) => renderVelocity('S', velCubeTex, forceSync, size, (p, uInvPxScale) => {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, velCubeTex);
      bindUniforms(gl, p, {
        uVelCube: { i: 0 },
        uPeirceLut: { tex: peirceLutTex || null, unit: 1 },
        uUsePeirceLut: { i: usePeirceLut ? 1 : 0 },
        uPeircePan: peircePan || null,
        uSphereChart: { i: sphereChart },
        uSphereScale: sphereScale,
        uCenter: center,
        uRpx: rpx,
        uDpr: dpr,
        uSize: size,
        uInvPxScale,
        uPicToDom: toCol3(picToDom),
      });
    }),

    apply({ wPx, hPx, strength = 1, iters = 8, maxRadius = 5, tensorScale = 10, targetFbo = undefined } = {}) {
      if (core.failed() || !core.ready() || !at) return null;
      const [tensorP, blurP, stepP, blitP] = core.list(), { tenA, tenB, velFbo } = at;
      const w = wPx > 0 ? Math.round(wPx) : at.wPx;
      const h = hPx > 0 ? Math.round(hPx) : at.hPx;
      const tenW = tenA.w, tenH = tenA.h;
      const invW = 1 / w, invH = 1 / h;
      const invTenW = 1 / tenW, invTenH = 1 / tenH;
      const tenRatioX = tenW / w, tenRatioY = tenH / h;
      const nIters = Math.max(1, Math.round(iters));
      const baseR = Math.max(1.0, maxRadius);
      const tScale = Math.max(1.5, tensorScale);
      const tBase = Math.max(1.2, Math.min(8.0, 0.35 * tScale));
      const refreshAt = Math.floor(nIters / 2);
      const bindTex = (tex, unit) => bindTex2D(gl, tex, unit);

      setPassStateGl(gl, vao);
      let read = at.sceneIn;
      let write = at.sceneOut;

      const runBlurStage = (bStep) => {
        gl.useProgram(blurP.prog);
        gl.uniform2f(blurP.u.uTexel, invTenW, invTenH);
        gl.uniform1i(blurP.u.uSrc, bindTex(tenA.tex, 0));
        gl.uniform2f(blurP.u.uStep, bStep * tenRatioX * invTenW, 0);
        drawPass(tenB.fbo, tenW, tenH);

        gl.uniform1i(blurP.u.uSrc, bindTex(tenB.tex, 0));
        gl.uniform2f(blurP.u.uStep, 0, bStep * tenRatioY * invTenH);
        drawPass(tenA.fbo, tenW, tenH);
      };
      /** The tensor of the picture as it is, guided by the flow, and blurred twice. */
      const measureEdges = (decay) => {
        const tStride = Math.max(1.0, Math.min(10.0, 0.32 * tScale * decay));
        gl.useProgram(tensorP.prog);
        gl.uniform1i(tensorP.u.uSrc, bindTex(read.tex, 0));
        gl.uniform1i(tensorP.u.uVelMap, bindTex(velFbo.tex, 1));
        gl.uniform2f(tensorP.u.uTexel, invW, invH);
        if (tensorP.u.uDstTexel != null) gl.uniform2f(tensorP.u.uDstTexel, invTenW, invTenH);
        gl.uniform1f(tensorP.u.uStride, tStride);
        drawPass(tenA.fbo, tenW, tenH);

        runBlurStage(Math.max(1.0, Math.min(8.5, 0.28 * tScale * decay)));
        runBlurStage(Math.max(2.0, Math.min(18.0, 0.58 * tScale * decay)));
      };

      for (let it = 0; it < nIters; it++) {
        const frac = nIters > 1 ? it / (nIters - 1) : 1;
        const stride = Math.max(1.0, baseR * Math.pow(1.0 / baseR, frac));
        const tanStep = Math.max(1.0, tBase * Math.pow(1.2 / tBase, frac));
        if (it === 0 || it === refreshAt) measureEdges(it === 0 ? 1.0 : 0.7);

        const stepShock = (it < 2 ? 0.62 : it < nIters - 2 ? 0.78 : 0.65) * strength;
        const stepTan = (it < 2 ? 0.56 : it < nIters - 2 ? 0.40 : 0.28) * strength;
        gl.useProgram(stepP.prog);
        gl.uniform1i(stepP.u.uSrc, bindTex(read.tex, 0));
        gl.uniform1i(stepP.u.uTensor, bindTex(tenA.tex, 1));
        gl.uniform1i(stepP.u.uVelMap, bindTex(velFbo.tex, 2));
        gl.uniform2f(stepP.u.uTexel, invW, invH);
        gl.uniform1f(stepP.u.uStride, stride);
        if (stepP.u.uTanStep != null) gl.uniform1f(stepP.u.uTanStep, tanStep);
        gl.uniform1f(stepP.u.uShockGain, stepShock);
        gl.uniform1f(stepP.u.uTanGain, stepTan);
        drawPass(write.fbo, w, h);
        const tmp = read;
        read = write;
        write = tmp;
      }

      if (targetFbo !== undefined) {
        gl.useProgram(blitP.prog);
        gl.uniform1i(blitP.u.uSrc, bindTex(read.tex, 0));
        gl.uniform2f(blitP.u.uTexel, invW, invH);
        drawPass(targetFbo, w, h);
      }

      gl.bindVertexArray(null);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, null);
      return read.tex;
    },

    dispose() {
      const all = Object.values(velocity);
      cleanupStagedPrograms(gl, all.map((it) => it.st));
      core.dispose();
      deletePrograms(gl, made.splice(0));
      for (const it of all) it.st = it.p = null;
      for (const b of bundlePool.values()) freeBundle(b);
      bundlePool.clear();
      at = null;
      own.dispose();
    },
  };
}
