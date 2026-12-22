// fluid-zoom-gl.js — Camera-tracked nested fine-scale Navier-Stokes child solver for zoomed Euclidean domains.

import { ONE_SCALE } from './fluid-quality.js';
import { deviceView } from './device-profile.js';
import { flatZoomBase } from './plan-fluid-parts.js';
import { createZoomInk } from './fluid-gl-ink.js';
import { streamInkGap, streamInkLate } from './stream-ink.js';
import {
  createZoomState, encodeSplatGain, evaluateSyncGate, lockFactorNow, smoothCurlScale, advanceBlend,
} from './fluid-zoom-core.js';
import { createZoomRuntime, createZoomFilm, setUniform1fIf } from './fluid-zoom-runtime.js';
import {
  assignZoomCoreProgs, bindZoomShiftExtras, prepareZoomStep, finishZoomReproject, runZoomPdeStep,
} from './fluid-zoom-step.js';
import { ZOOM_PASSES, ZOOM_SPLAT_VEL_FS, ZOOM_SPLAT_DYE_FS, ZOOM_INK, ZOOM_TURN_SHOW_FS } from './fluid-flat-zoom-shaders.js';
export { ZOOM_SHADERS, ZOOM_SPLAT_SHADERS, ZOOM_INK_SHADERS } from './fluid-flat-zoom-shaders.js';

/**
 * Pure half-octave window snap helper (exported for unit tests).
 */
export function snapZoomWindow(camX, camY, wantSpan, simRes, curSpan = 0) {
  const safeWant = Math.max(0.04, wantSpan);
  let span = curSpan;
  if (!(span > 0) || safeWant > span * 1.03 || safeWant < span * 0.62) {
    const step = Math.ceil(4 * Math.log2(safeWant));
    span = Math.pow(2, step / 4);
  }
  const simDx = span / simRes;
  const ox = Math.round((camX - 0.5 * span) / simDx) * simDx;
  const oy = Math.round((camY - 0.5 * span) / simDx) * simDx;
  return { originX: ox, originY: oy, span, simDx };
}

/**
 * Create the lazily-allocated nested fine-scale Euclidean wallpaper zoom solver.
 */
export function createFluidZoomGL(gl, { velFmt, dyeFmt, scalarFmt, dev: devGiven = null, isPhone = false, dyeRes = null, perf = null, staggered = false } = {}) {
  // (the window's view of the device: the one it is handed (src/fluid-gl.js hands the view of its detector's two flags),
  // and where none is handed, the view of the phone's flag alone. Its sizes are flatZoomBase of
  // src/plan-fluid-parts.js, the old lines word for word)
  const dev = devGiven || deviceView({ isPhone });
  const { SIM_RES, DYE_RES, DYE_PER_SIM, PRESSURE_ITERS } = flatZoomBase(dev, { dyeRes }, {});
  const BLEND_TAU = 0.28;
  const DETAIL_TAU = 0.45;
  const MIN_DWELL_S = 0.55;

  const progs = {};
  const splats = createZoomInk(gl, { tiles: ZOOM_INK, passes: [ZOOM_SPLAT_VEL_FS, ZOOM_SPLAT_DYE_FS] });

  const rt = createZoomRuntime(gl, {
    label: 'fluid-zoom-gl',
    coreFsList: ZOOM_PASSES,
    simRes: SIM_RES,
    dyeRes: DYE_RES,
    velFmt,
    dyeFmt,
    scalarFmt,
    perf,
    staggered,
    splatBudget: 2,
    queueSplatEarly: true,
    onAssignCore: (c) => assignZoomCoreProgs(progs, c),
    ...splats.list,
  });
  splats.setRuntime(rt);
  const film = createZoomFilm(gl, rt, ZOOM_TURN_SHOW_FS);

  const { st, methods } = createZoomState({ simRes: SIM_RES, dyeRes: DYE_RES, minDwellS: MIN_DWELL_S, detailTau: DETAIL_TAU, activeCutoff: 0.005 });
  let originX = 0;
  let originY = 0;
  let span = 0;
  const splatUvrBuf = new Float32Array(16 * 4);
  const splatVelBuf = new Float32Array(16 * 2);
  const splatColHBuf = new Float32Array(16 * 4);
  const symMBuf = new Float32Array(12 * 4);
  const symTBuf = new Float32Array(12 * 2);
  const symABuf = new Float32Array(12 * 4);
  let sinceInk = 0;   // (for how long the dye was carried since ink was last laid into it: a stream's ink asks, zStreamNozzle)
  let cachedSymCount = 1, cachedDomainType = 0, cachedRosette = [0, 0];
  let cachedInv = [1, 0, 0, 1], cachedE1 = [1, 0], cachedE2 = [0, 1], cachedDomCenter = [0.5, 0.5];
  const ANCHOR_RATE = 0.85, PARENT_CRISP = 0.45;
  const anchorRateNow = () => (st.multiscale ? ANCHOR_RATE : ONE_SCALE.anchorRate);
  const parentCrispNow = () => (st.multiscale ? PARENT_CRISP : ONE_SCALE.parentCrisp);

  function loadDomainSyms(domain) {
    const syms = domain.syms || [{ M: [1, 0, 0, 1], t: [0, 0], A: [1, 0, 0, 1] }];
    cachedSymCount = Math.min(12, Math.max(1, syms.length));
    for (let k = 0; k < 12; k++) {
      const s = k < cachedSymCount ? syms[k] : syms[0];
      symMBuf[k * 4] = s.M[0]; symMBuf[k * 4 + 1] = s.M[1];
      symMBuf[k * 4 + 2] = s.M[2]; symMBuf[k * 4 + 3] = s.M[3];
      symTBuf[k * 2] = s.t[0]; symTBuf[k * 2 + 1] = s.t[1];
      symABuf[k * 4] = s.A[0]; symABuf[k * 4 + 1] = s.A[1];
      symABuf[k * 4 + 2] = s.A[2]; symABuf[k * 4 + 3] = s.A[3];
    }
    cachedDomainType = domain.frieze ? 1 : domain.rosette ? 2 : 0;
    const ro = domain.rosette || null;
    cachedRosette = ro ? [0.5 * (ro.rim ?? 0.96), 0.5 * (ro.fade ?? 0.9)] : [0, 0];
    cachedInv = domain.inv || [1, 0, 0, 1];
    cachedE1 = domain.e1 || [1, 0];
    cachedE2 = domain.e2 || [0, 1];
    cachedDomCenter = (cachedDomainType === 2 && cachedSymCount === 1)
      ? [0.5, 0.5]
      : (domain.domCenter || domain.uv0 || (cachedDomainType === 2 ? [0.5, 0.71] : [0.5, 0.5]));
  }

  function bindSymUniforms(u) {
    gl.uniform1i(u.uDomainType, cachedDomainType);
    gl.uniform2f(u.uRosette, cachedRosette[0], cachedRosette[1]);
    gl.uniform4f(u.uInv, cachedInv[0], cachedInv[1], cachedInv[2], cachedInv[3]);
    gl.uniform2f(u.uE1, cachedE1[0], cachedE1[1]);
    gl.uniform2f(u.uE2, cachedE2[0], cachedE2[1]);
    gl.uniform2f(u.uDomCenter, cachedDomCenter[0], cachedDomCenter[1]);
    gl.uniform1i(u.uSymCount, cachedSymCount);
    gl.uniform4fv(u.uSymM, symMBuf);
    gl.uniform2fv(u.uSymT, symTBuf);
    gl.uniform4fv(u.uSymA, symABuf);
  }

  /** The window of the tiles' ink: where it lies on the plane, and the cell. */
  function setInkWindow(u) {
    gl.uniform2f(u.uOrigin, originX, originY);
    gl.uniform1f(u.uSpan, span);
    gl.uniform1i(u.uDomainType, cachedDomainType);
    gl.uniform2f(u.uRosette, cachedRosette[0], cachedRosette[1]);
    gl.uniform4f(u.uInv, cachedInv[0], cachedInv[1], cachedInv[2], cachedInv[3]);
    gl.uniform2f(u.uE1, cachedE1[0], cachedE1[1]);
    gl.uniform2f(u.uE2, cachedE2[0], cachedE2[1]);
    bindStreamInk(u, 0);
  }

  /** What a stream's ink asks: the flow that last carried the window's dye, and for how long. */
  function bindStreamInk(u, unit) {
    if (u.uInkFlow == null) return;
    gl.uniform1i(u.uInkFlow, rt.getFbos().vel.read.attach(unit));
    gl.uniform1f(u.uInkGap, streamInkGap(sinceInk));
    if (u.uInkLate != null) gl.uniform1f(u.uInkLate, streamInkLate(streamInkGap(sinceInk)));
  }
  function bindDyeDomainUniforms(u, parentDyeRes) {
    gl.uniform2f(u.uOrigin, originX, originY);
    gl.uniform1f(u.uSpan, span);
    gl.uniform4f(u.uInv, cachedInv[0], cachedInv[1], cachedInv[2], cachedInv[3]);
    gl.uniform1f(u.uParentRes, parentDyeRes);
    gl.uniform1i(u.uDomainType, cachedDomainType);
    gl.uniform2f(u.uRosette, cachedRosette[0], cachedRosette[1]);
  }

  function runShiftInit(targetDbl, parentTex, size, shiftX, shiftY, forceInit, isVel, parentRes, simTime, prevChild, plain = false) {
    const p = progs.shiftInitP;
    gl.useProgram(p.prog);
    gl.uniform1i(p.u.uSelf, targetDbl.read.attach(0));
    gl.uniform1i(p.u.uParent, parentTex.attach(1));
    gl.uniform1i(p.u.uPrevTex, targetDbl.read.attach(2));
    rt.setUniform2i(p.u.uSize, size, size);
    rt.setUniform2i(p.u.uShiftTexels, shiftX, shiftY);
    gl.uniform1i(p.u.uForceInit, forceInit ? 1 : 0);
    gl.uniform1i(p.u.uIsVel, isVel ? 1 : 0);
    gl.uniform1f(p.u.uParentRes, parentRes);
    gl.uniform2f(p.u.uOrigin, originX, originY);
    gl.uniform1f(p.u.uSpan, span);
    gl.uniform1i(p.u.uHasPrevChild, prevChild ? 1 : 0);
    gl.uniform2f(p.u.uPrevOrigin, prevChild ? prevChild.originX : 0, prevChild ? prevChild.originY : 0);
    gl.uniform1f(p.u.uPrevSpan, prevChild ? prevChild.span : 0);
    const pw = (parentTex && (parentTex.w || parentTex.width || parentTex.size)) || 0;
    const cs = smoothCurlScale(st.blendAlpha);
    bindZoomShiftExtras(gl, p.u, st, {
      isVel, multiscale: st.multiscale, velBoxPx: ONE_SCALE.velBox, parentWidth: pw, parentCrisp: parentCrispNow(),
      simRes: SIM_RES, plain, curlScale: cs, cascadeCurlScale: cs, simTime,
    });
    bindSymUniforms(p.u);
    rt.blit(targetDbl.write.fbo, size);
    targetDbl.swap();
  }

  let suppressedByMotion = false;
  const baseMethods = methods(rt, () => { span = 0; suppressedByMotion = false; sinceInk = 0; film.off(); });
  return {
    ...baseMethods,
    isSplatReady: splats.ready,
    rect: () => ({ originX, originY, span, invSpan: span > 0 ? 1 / span : 0 }),

    /**
     * Before a frame is drawn: the window's ink with the film in it (shownTex), where a film is shown. `layer`: the
     * engine's (fluid-turn-gl.js, layer()), or null where none is shown; `warm`: a film may come, so the program is
     * begun. Gives whether the picture was made.
     */
    showFilm(layer, simTime = 0, warm = false) {
      film.off();
      if (warm || layer) film.warm();
      if (!layer || !rt.isReady() || !st.active || !st.valid || !(span > 0)) return false;
      const { dye } = rt.getFbos(), size = rt.getDyeSize();
      if (!dye) return false;
      return film.show(dye.read, size[0], size[1], (u) => {
        gl.uniform1i(u.uLayer, rt.bindTex(layer.layer, 1));
        gl.uniform1i(u.uMask, rt.bindTex(layer.mark, 2));
        bindDyeDomainUniforms(u, layer.res);
        gl.uniform1f(u.uGain, layer.gain);
        gl.uniform1f(u.uFlip, layer.flip);
      });
    },
    /** The ink the window shows: its own, or the picture with the film in it where showFilm made one for this frame. */
    shownTex: () => film.tex(baseMethods.dyeTex()),

    applySplatBatch(queue, opts = null) {
      if (!rt.isReady() || !st.active || !st.valid || !Array.isArray(queue) || queue.length === 0) return false;
      const tiles = opts && opts.ink && !st.multiscale ? splats.tiles() : false;
      if (tiles === null) return false;
      if (tiles) {
        const laid = splats.lay(tiles, opts.ink, rt.getFbos().dye.read.fbo, DYE_RES, setInkWindow);
        if (laid) sinceInk = 0;
        return laid;
      }
      const passes = splats.passes();
      if (!passes) return false;
      const [splatVelP, splatDyeP] = passes;
      rt.setPassState();
      const { vel, dye } = rt.getFbos();
      let didAny = false;
      let count = 0;
      let hasPush = false;
      let laidDye = false;
      const flushChunk = () => {
        if (count <= 0) return;
        if (hasPush && st.multiscale) {
          gl.useProgram(splatVelP.prog);
          gl.uniform1i(splatVelP.u.uTarget, vel.read.attach(0));
          rt.setUniform2i(splatVelP.u.uSize, SIM_RES, SIM_RES);
          gl.uniform2f(splatVelP.u.uOrigin, originX, originY);
          gl.uniform1f(splatVelP.u.uSpan, span);
          bindSymUniforms(splatVelP.u);
          gl.uniform1i(splatVelP.u.uSplatCount, count);
          gl.uniform4fv(splatVelP.u.uSplatUVR, splatUvrBuf);
          gl.uniform2fv(splatVelP.u.uSplatVel, splatVelBuf);
          rt.blit(vel.write.fbo, SIM_RES);
          vel.swap();
        }
        if (!(opts && opts.velOnly)) {
          gl.useProgram(splatDyeP.prog);
          gl.uniform1i(splatDyeP.u.uTarget, dye.read.attach(0));
          rt.setUniform2i(splatDyeP.u.uSize, DYE_RES, DYE_RES);
          gl.uniform2f(splatDyeP.u.uOrigin, originX, originY);
          gl.uniform1f(splatDyeP.u.uSpan, span);
          bindSymUniforms(splatDyeP.u);
          gl.uniform1i(splatDyeP.u.uSplatCount, count);
          gl.uniform4fv(splatDyeP.u.uSplatUVR, splatUvrBuf);
          gl.uniform4fv(splatDyeP.u.uSplatColH, splatColHBuf);
          bindStreamInk(splatDyeP.u, 1);
          rt.blit(dye.write.fbo, DYE_RES);
          dye.swap();
          laidDye = true;
        }
        didAny = true;
        count = 0;
        hasPush = false;
      };

      for (let i = 0; i < queue.length; i++) {
        const pkt = queue[i];
        if (!pkt || pkt.kind !== 'E') continue;
        if (count >= 16) flushChunk();
        const uv = pkt.uv || [0.5, 0.5];
        const v = pkt.v || [0, 0];
        const col = pkt.color || [0.3, 0.85, 0.8];
        const r = pkt.radius || 0.14;
        const dr = pkt.dyeRadius || r;
        const push = !pkt.inkOnly;
        if (push) hasPush = true;
        const o4 = count * 4;
        const o2 = count * 2;
        splatUvrBuf[o4] = uv[0]; splatUvrBuf[o4 + 1] = uv[1];
        splatUvrBuf[o4 + 2] = r; splatUvrBuf[o4 + 3] = dr;
        splatVelBuf[o2] = push ? v[0] : 0; splatVelBuf[o2 + 1] = push ? v[1] : 0;
        splatColHBuf[o4] = col[0]; splatColHBuf[o4 + 1] = col[1]; splatColHBuf[o4 + 2] = col[2];
        splatColHBuf[o4 + 3] = encodeSplatGain(pkt, push);
        count++;
      }
      if (count > 0) flushChunk();
      if (laidDye) sinceInk = 0;
      return didAny;
    },

    syncWindow(domain, { camX, camY, wantSpan, zoom = 1, dt = 0, parentVelTex, parentDyeTex, parentDyeRes, simTime = 0, forceFadeOut = false, suppress = false }) {
      if (!domain || domain.kind !== 'E') { suppressedByMotion = false; baseMethods.invalidate(); return false; }
      if (!rt.pollReady()) { suppressedByMotion = false; st.active = false; st.blendAlpha = 0; st.targetBlend = 0; return false; }
      if (suppress && st.valid && st.domainKey === domain.key && st.active && !forceFadeOut) {
        suppressedByMotion = true;
        return true;
      }
      suppressedByMotion = false;
      const parentDyeDx = Math.max(Math.hypot(domain.e1[0], domain.e1[1]), Math.hypot(domain.e2[0], domain.e2[1])) / Math.max(64, parentDyeRes);
      const sameDomain = st.valid && st.domainKey === domain.key;
      const snapped = snapZoomWindow(camX, camY, wantSpan, SIM_RES, sameDomain ? span : 0);
      const gain = parentDyeDx / Math.max(1e-7, snapped.span / DYE_RES);
      const gate = evaluateSyncGate(st, {
        sameOrFamily: sameDomain,
        wantEnter: !forceFadeOut && gain >= 1.12,
        wantStay: !forceFadeOut && (gain >= 0.88 || (zoom > 1.05 && gain >= 0.82) || (st.stateAge < MIN_DWELL_S && gain >= 0.72)),
        strongOverride: !forceFadeOut && gain >= 1.45,
        sameDomainKey: st.domainKey === domain.key,
        dt, tau: BLEND_TAU, minDwellS: MIN_DWELL_S, targetThreshold: 0.001, fadeCutoff: 0.005, fadeCompareInclusive: false, clearValidOnFadeOut: false,
      });
      if (gate !== 'active') return gate === 'fading';

      const nextBlend = Math.max(0.25, Math.min(1, (gain - 0.96) / 0.64));
      const wasValid = st.valid, wasActive = sameDomain && st.active;
      const prevSpanVal = span, prevOriginX = originX, prevOriginY = originY;
      const octaveChanged = sameDomain && Math.abs(snapped.span - prevSpanVal) > 1e-7;
      const needReinit = !sameDomain || octaveChanged;
      const shiftSimX = needReinit ? 0 : Math.round((snapped.originX - originX) / snapped.simDx);
      const shiftSimY = needReinit ? 0 : Math.round((snapped.originY - originY) / snapped.simDx);
      const fullShift = needReinit || Math.abs(shiftSimX) >= SIM_RES || Math.abs(shiftSimY) >= SIM_RES;

      if (!sameDomain) { loadDomainSyms(domain); st.blendAlpha = 0; st.detailTimer = 0; st.stateAge = 0; }
      else { if (!wasActive || st.targetBlend <= 0.001) st.stateAge = 0; if (st.multiscale && octaveChanged) st.detailTimer = Math.min(st.detailTimer, DETAIL_TAU * 0.25); }
      st.targetBlend = nextBlend;
      advanceBlend(st, dt, BLEND_TAU, DETAIL_TAU, 0.001);

      st.domainKey = domain.key; originX = snapped.originX; originY = snapped.originY; span = snapped.span; st.active = true;
      if (!sameDomain) st.pendingTransition = { kind: 'init', prevSpan: wasValid ? prevSpanVal : 0, newSpan: span, abrupt: false };
      else if (octaveChanged) st.pendingTransition = { kind: 'octave', prevSpan: prevSpanVal, newSpan: span, abrupt: false };

      const prevChild = octaveChanged ? { originX: prevOriginX, originY: prevOriginY, span: prevSpanVal } : null;
      if (fullShift || shiftSimX !== 0 || shiftSimY !== 0) {
        const { vel, dye } = rt.getFbos();
        finishZoomReproject(
          rt, st, SIM_RES, false, fullShift,
          () => runShiftInit(vel, parentVelTex, SIM_RES, shiftSimX, shiftSimY, fullShift, true, parentDyeRes, simTime, prevChild, octaveChanged),
          () => runShiftInit(dye, parentDyeTex, DYE_RES, shiftSimX * DYE_PER_SIM, shiftSimY * DYE_PER_SIM, fullShift, false, parentDyeRes, simTime, prevChild, octaveChanged),
        );
      }
      st.valid = true;
      return true;
    },

    step({
      dt = 1 / 60, simTime = 0, velFade = 0.985, dyeFade = 0.9975, curlStrength = 28.0,
      viscosity = undefined, parentVelTex, parentDyeTex, parentDyeRes = 1024,
      dyeAdvect = 'maccormack', pressureIters = undefined,
    }) {
      if (!rt.isReady() || !st.active || !st.valid || !(span > 0) || suppressedByMotion) return false;
      const ps = prepareZoomStep(st, {
        dt, clampDt: false, velFade, dyeFade, curlStrength, viscosity,
        simRes: SIM_RES, blendTau: BLEND_TAU, detailTau: DETAIL_TAU, targetThreshold: 0.001,
        maxPressureIters: PRESSURE_ITERS, pressureIters, fadeAlphaCut: 0.005, fadeInclusive: false,
      });
      if (!ps) { st.blendAlpha = 0; st.active = false; return false; }
      gl.bindVertexArray(rt.vao);
      const { iters, vt, velDissip, dyeDissip } = ps;
      const invSpan = 1 / span;
      const lockFrac = lockFactorNow(st.detailTimer, DETAIL_TAU);
      const anchorRate = anchorRateNow();
      const parentCrisp = parentCrispNow();
      const { vel } = rt.getFbos();

      sinceInk += dt;
      runZoomPdeStep({
        gl, rt, progs, simRes: SIM_RES, dyeRes: DYE_RES, iters, dt, velDissip, dyeDissip,
        curlScale: smoothCurlScale(st.blendAlpha), vt,
        velLock: Math.min(0.85, (3.4 + 14.0 * lockFrac) * dt),
        dyeLock: Math.min(0.78, (anchorRate + 12.0 * lockFrac) * dt),
        anchorRate, seepRate: st.seepRate, seepCap: st.seepCap, simTime, dyeAdvect, multiscale: st.multiscale, useOneScaleVel: true,
        onOneScaleVel: () => runShiftInit(vel, parentVelTex, SIM_RES, 0, 0, true, true, parentDyeRes, simTime, null, true),
        bindExtent: () => {},
        bindAdvectVelExtent: (u) => { gl.uniform1f(u.uInvSpan, invSpan); },
        bindVorticityExtra: (u) => {
          gl.uniform1i(u.uParentVel, parentVelTex.attach(3));
          gl.uniform2f(u.uOrigin, originX, originY);
          gl.uniform1f(u.uSpan, span);
          bindSymUniforms(u);
        },
        bindPressureSize: (u, sz) => { rt.setUniform2i(u.uSize, sz, sz); },
        bindDyeAdvectExtra: (u, anchored) => {
          gl.uniform1i(u.uParentDye, parentDyeTex.attach(2));
          bindDyeDomainUniforms(u, parentDyeRes);
          if (anchored) setUniform1fIf(gl, u.uParentCrisp, parentCrisp);
        },
        bindDyeMacCormackExtra: (u) => {
          gl.uniform1i(u.uParentDye, parentDyeTex.attach(3));
          rt.setUniform2i(u.uSize, DYE_RES, DYE_RES);
          bindDyeDomainUniforms(u, parentDyeRes);
          setUniform1fIf(gl, u.uParentCrisp, parentCrisp);
        },
      });
      return true;
    },

    dispose() {
      film.dispose();
      rt.dispose([...splats.take(), film.take()].filter(Boolean));
      baseMethods.invalidate();
    },
  };
}
