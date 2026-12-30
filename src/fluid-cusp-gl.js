// fluid-cusp-gl.js — high-resolution conformal (x, y) velocity + logarithmic (x, s = ln y) dye
// WebGL2 fluid solver for hyperbolic cusps and ideal corners, coupled seamlessly to the main
// Poincaré-disc Dirichlet solver in fluid-gl.js.
//
// This file keeps a pair of grids for each cusp that is near, puts them in their places when the surface changes, and gives
// the solver's handle. Its parts: fluid-cusp-frame.js, -shaders.js, -programs.js, -splats.js, -step.js.

import { MAX_FLUID_WALLS } from './domain-capacity.js';
import { apply } from './hyp.js';
import { wrap01 } from './fluid-domain-flat.js';
import { defineFlag, flag } from './flags.js';
import { defineKnob } from './knobs.js';
import { toColMajor3 } from './gl-math.js';
import { resolveViscosityTuning } from './fluid-quality.js';
import { deviceView } from './device-profile.js';
import { cuspBase } from './plan-fluid-parts.js';
import { createFbo as glCreateFbo, createDoubleFbo as glCreateDoubleFbo, deleteFbo, deleteDoubleFbo, drawFullscreen } from './gl-utils.js';
import { CUSP_Y_MIN, CUSP_Y_MAX, CUSP_Y_COUPLE_HI, CUSP_S_MIN, CUSP_S_MAX, CUSP_S_COUPLE_HI, fromCuspXY, toCuspXY } from './fluid-cusp-frame.js';
import { createCuspPrograms } from './fluid-cusp-programs.js';
import { createCuspSplats } from './fluid-cusp-splats.js';
import { createCuspStep } from './fluid-cusp-step.js';
import './fluid-flags.js';   // last of the modules: the page's flags keep their order (src/fluid-flags.js says why)

export { CUSP_Y_MIN, CUSP_Y_MAX, CUSP_S_MIN, CUSP_S_MAX, fromCuspXY, toCuspXY, cuspBasis, domainVelToCusp } from './fluid-cusp-frame.js';
export { CUSP_SHADERS } from './fluid-cusp-shaders.js';

defineFlag('fluid.lazyCusp', true, { desc: 'Gate or stagger offscreen/peripheral cusp velocity solves while keeping prominently visible cusps at full 60 Hz' });
defineKnob('fluid.cuspCadence', ['auto', 'half', 'zoom', 'off'], 'auto');

export const MAX_CUSP_PATCHES = 4;

// How a frame may pace one cusp (`pacing[i]` of a step and of its splats): whether its flow and its ink are stepped in it at all.
const paceOf = (pacing, i) => (pacing && pacing[i] ? pacing[i] : null);
const stepsVel = (pc) => !pc || pc.stepVel !== false;
const stepsDye = (pc) => !pc || pc.stepDye !== false;

/**
 * Create the conformal cusp fluid solver sharing `gl`, `emptyVao`, and `wallUbo` with `fluid-gl.js`.
 */
export function createFluidCuspGL(gl, { dev = deviceView(), velFmt, dyeFmt, scalarFmt, lutFmt, emptyVao, maxFoldSteps = 40, perf = null, asyncCompile = false, patient = false, firstDraws = null, onReady = null }) {
  // (the solver's view of the device: the one it is handed (src/fluid-gl-children.js hands the view of the GL context's
  // class), and a desk's where none is handed. Its grids and its iterations are cuspBase of src/plan-fluid-parts.js, the
  // old lines word for word)
  const { SIM_W, SIM_H, DYE_W, DYE_H, PRESSURE_ITERS } = cuspBase(dev, {}, {});

  // What the solver's parts share: one record, made once.
  const cusps = {
    grid: { SIM_W, SIM_H, DYE_W, DYE_H },
    active: [],                                                     // the cusps of the surface that is on, each a slot with its grids
    simTime: 0,
    velFade: 0.985, dyeFade: 0.9975, curl: 28.0, viscosity: 0.5,    // setTuning
    lastFbo: null, perfHooks: perf || null,                         // the target last drawn into, and the meter's counters
  };
  let pendingDomain = null, disposed = false;

  const programs = createCuspPrograms(gl, {
    asyncCompile, patient, firstDraws,
    onCompiled() {
      if (pendingDomain) {
        const { domain, opts } = pendingDomain;
        pendingDomain = null;
        api.setDomain(domain, opts);
      }
      if (typeof onReady === 'function') onReady();
    },
  });

  // ---- the grids

  const createFbo = (w, h, fmt, filterOverride = null) =>
    glCreateFbo(gl, w, h, fmt.internal, fmt.format, fmt.type, filterOverride ?? fmt.filter, [gl.REPEAT, gl.CLAMP_TO_EDGE]);
  const createDoubleFbo = (w, h, fmt) =>
    glCreateDoubleFbo(gl, w, h, fmt.internal, fmt.format, fmt.type, fmt.filter, [gl.REPEAT, gl.CLAMP_TO_EDGE]);

  // Shared scratch FBOs reused across all active cusp patches
  const scratch = {
    curl: createFbo(SIM_W, SIM_H, scalarFmt, gl.NEAREST),
    div: createFbo(SIM_W, SIM_H, scalarFmt, gl.NEAREST),
    dyeTmp: createFbo(DYE_W, DYE_H, dyeFmt),
  };

  // Per-cusp persistent state (allocated lazily up to MAX_CUSP_PATCHES)
  const slots = [];
  function ensureSlot(idx) {
    while (slots.length <= idx) {
      slots.push({
        key: null, ideal: false, F: null, Finv: null,
        domainRef: null, boxRef: null, couplePending: false,        // the piece and its grid's box, and whether the tables of the coupling wait for their program
        mipDirty: false,                                            // the ink has changed since its pyramid was made
        vel: createDoubleFbo(SIM_W, SIM_H, velFmt),
        dye: createDoubleFbo(DYE_W, DYE_H, dyeFmt),
        pressure: createDoubleFbo(SIM_W, SIM_H, scalarFmt),
        coupleVelLut: createFbo(SIM_W, SIM_H, lutFmt, gl.NEAREST),
        coupleDyeLut: createFbo(DYE_W, DYE_H, lutFmt, gl.NEAREST),
      });
    }
    return slots[idx];
  }

  function clearSlot(sl) {
    sl.mipDirty = true;
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    for (const f of [sl.vel.read, sl.vel.write, sl.dye.read, sl.dye.write, sl.pressure.read, sl.pressure.write]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, f.fbo);
      gl.viewport(0, 0, f.w, f.h);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  // ---- the passes

  function openPasses() {
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(emptyVao);
  }
  const passes = {
    blit(targetFbo, w, h) {
      drawFullscreen(gl, targetFbo, w, h, cusps.perfHooks);
      cusps.lastFbo = targetFbo;
    },
    /** A program put in use for a w x h grid; `sl`: the cusp whose mirror it minds; `fuseFlag`: whether it makes the mirror's two halves alike as it goes. Gives its uniforms. */
    bind(p, w, h, sl = null, fuseFlag = undefined) {
      gl.useProgram(p.prog);
      gl.uniform2f(p.u.uSize, w, h);
      if (sl) gl.uniform1i(p.u.uIdeal, sl.ideal ? 1 : 0);
      if (fuseFlag !== undefined) gl.uniform1i(p.u.uFuseSync, fuseFlag);
      return p.u;
    },
    /** The program in use drawn into a cusp's flow (and its mirror's halves made alike, where the pass did not), or into its ink. */
    intoVel(sl, fuseFlag) {
      passes.blit(sl.vel.write.fbo, SIM_W, SIM_H);
      sl.vel.swap();
      if (!fuseFlag && sl.ideal) syncGrid(programs.later('syncVel'), sl.vel, 'uVelocity', SIM_W, SIM_H);
    },
    intoDye(sl) {
      passes.blit(sl.dye.write.fbo, DYE_W, DYE_H);
      sl.dye.swap();
    },
    syncDye(sl) { if (sl.ideal) syncGrid(programs.later('syncDye'), sl.dye, 'uDye', DYE_W, DYE_H); },
  };
  function syncGrid(p, dbl, loc, w, h) {
    gl.useProgram(p.prog);
    gl.uniform1i(p.u[loc], dbl.read.attach(0));
    gl.uniform2f(p.u.uSize, w, h);
    passes.blit(dbl.write.fbo, w, h);
    dbl.swap();
  }
  const laySplats = createCuspSplats(gl, cusps, { programs, passes });
  const { stepVel, stepDye } = createCuspStep(gl, cusps, { programs, passes, scratch });

  // ---- a cusp put in its place

  const mat3Scratch = new Float32Array(9);

  /** The two tables that say where a texel of the cusp's grids lies on the main one, as far up as the two are coupled. */
  function bakeCoupleLuts(sl) {
    const { domainRef: domain, boxRef: box } = sl, p = programs.p.bakeCouple, u = p.u;
    gl.useProgram(p.prog);
    gl.uniform1i(u.uWallCount, Math.min(MAX_FLUID_WALLS, domain.walls ? domain.walls.length : 0));
    gl.uniform1i(u.uMaxFoldSteps, maxFoldSteps);
    gl.uniform2f(u.uDomCenter, box.cx, box.cy);
    gl.uniform2f(u.uDomHalf, box.hx, box.hy);
    gl.uniformMatrix3fv(u.uCuspF, false, toColMajor3(sl.F, mat3Scratch));

    gl.uniform2f(u.uSize, SIM_W, SIM_H);
    gl.uniform2f(u.uRange, CUSP_Y_MIN, CUSP_Y_MAX);
    gl.uniform1i(u.uIsVel, 1);
    gl.uniform1f(u.uCoupleHi, CUSP_Y_COUPLE_HI + 0.02);
    passes.blit(sl.coupleVelLut.fbo, SIM_W, SIM_H);

    gl.uniform2f(u.uSize, DYE_W, DYE_H);
    gl.uniform2f(u.uRange, CUSP_S_MIN, CUSP_S_MAX);
    gl.uniform1i(u.uIsVel, 0);
    gl.uniform1f(u.uCoupleHi, CUSP_S_COUPLE_HI + 0.02);
    passes.blit(sl.coupleDyeLut.fbo, DYE_W, DYE_H);
  }
  /** Those tables, now or, while their program is still being made, once it is there (flushPendingCoupleBakes). */
  function bakeOrWait(sl) {
    sl.couplePending = !programs.p.bakeCouple;
    if (!sl.couplePending) bakeCoupleLuts(sl);
  }
  function flushPendingCoupleBakes() {
    let didBake = false;
    for (const sl of cusps.active) {
      if (!sl.couplePending) continue;
      if (!didBake) { openPasses(); didBake = true; }
      sl.couplePending = false;
      bakeCoupleLuts(sl);
    }
  }

  /** The cusp `c` of the piece `domain` in the slot. */
  function seat(sl, c, domain, box) {
    sl.key = c.key;
    sl.ideal = !!c.ideal;
    sl.F = c.F;
    sl.Finv = c.Finv;
    sl.domainRef = domain;
    sl.boxRef = box;
  }

  /** The cusp's grids slid round it by dx, a part of once round. */
  function shiftSlotX(sl, dx) {
    sl.mipDirty = true;
    const pShift = programs.later('shift');
    gl.useProgram(pShift.prog);
    gl.uniform1f(pShift.u.uShiftX, dx);
    for (const [dbl, w, h, isVel] of [[sl.vel, SIM_W, SIM_H, 1], [sl.dye, DYE_W, DYE_H, 0]]) {
      gl.uniform1i(pShift.u.uSrc, dbl.read.attach(0));
      gl.uniform2f(pShift.u.uSize, w, h);
      gl.uniform1i(pShift.u.uIsVel, isVel);
      passes.blit(dbl.write.fbo, w, h);
      dbl.swap();
    }
  }
  /** Check horizontal phase shift dx under remapM (remapM maps qNew -> qOld): how far round the slot's cusp the new frame `F` starts. */
  function phaseShift(sl, F, remapM) {
    const qOld = apply(remapM, apply(F, fromCuspXY(0, 2.0)));
    const [xOld] = toCuspXY(apply(sl.Finv, qOld));
    return wrap01(xOld);
  }

  /** The slots for the cusps of a new piece, in their order: a cusp that was there keeps its own, so zero copies/clears are needed. */
  function seatCusps(domain, { preserve, remapM, box }) {
    const list = domain.cusps.slice(0, MAX_CUSP_PATCHES);
    const prevByKey = new Map();
    if (preserve) for (const sl of cusps.active) if (sl.key) prevByKey.set(sl.key, sl);
    const used = new Set();
    // First match preserved cusps to their existing FBO slots
    const next = list.map((c) => {
      const prev = prevByKey.get(c.key);
      if (!prev || used.has(prev)) return null;
      used.add(prev);
      if (remapM && prev.Finv) {
        const dx = phaseShift(prev, c.F, remapM);
        if (dx > 5e-4 && 1 - dx > 5e-4) shiftSlotX(prev, dx);
      }
      seat(prev, c, domain, box);
      bakeOrWait(prev);
      return prev;
    });
    // Allocate fresh/unused slots for new cusps
    let allocIdx = 0;
    list.forEach((c, i) => {
      if (next[i]) return;
      let sl = ensureSlot(allocIdx++);
      while (used.has(sl)) sl = ensureSlot(allocIdx++);
      used.add(sl);
      seat(sl, c, domain, box);
      clearSlot(sl);
      bakeOrWait(sl);
      next[i] = sl;
    });
    return next;
  }

  // (the display's: each cusp's frame, as a uniform takes it)
  const invMatsBuf = new Float32Array(MAX_CUSP_PATCHES * 9);
  function writeFrames(frames = cusps.active) {
    invMatsBuf.fill(0);
    frames.forEach((sl, i) => toColMajor3(sl.Finv, invMatsBuf.subarray(i * 9, i * 9 + 9)));
  }

  function pollReady(maxLinks = 6) {
    if (!asyncCompile) {
      programs.poll(maxLinks);
      if (programs.p.bakeCouple) flushPendingCoupleBakes();
    }
    return programs.isReady();
  }
  const isFused = (useFuse) => (useFuse !== undefined ? !!useFuse : flag('fluid.fusePasses') !== false);

  const api = {
    count: () => (disposed || (asyncCompile && !programs.isReady()) ? 0 : cusps.active.length),
    isReady: (poll = false) => (!asyncCompile && poll ? pollReady() : programs.isReady()),
    isMaking: programs.isMaking,
    pollReady,
    pressureIters: PRESSURE_ITERS,
    lastWrittenFbo: () => cusps.lastFbo,
    setPerf(p) { cusps.perfHooks = p || null; },

    setTuning(t) {
      if (!t) return;
      if (Number.isFinite(t.velFade)) cusps.velFade = t.velFade;
      if (Number.isFinite(t.dyeFade)) cusps.dyeFade = t.dyeFade;
      if (Number.isFinite(t.curl)) cusps.curl = t.curl;
      if (Number.isFinite(t.viscosity)) cusps.viscosity = Math.max(0, Math.min(1, t.viscosity));
    },

    clear() {
      for (const sl of cusps.active) clearSlot(sl);
      cusps.lastFbo = null;
    },

    setDomain(domain, { preserve = false, remapM = null, box = null } = {}) {
      if (!domain || domain.kind !== 'H' || !Array.isArray(domain.cusps) || domain.cusps.length === 0) {
        pendingDomain = null;
        cusps.active = [];
        return;
      }
      if (asyncCompile && !programs.isReady()) {
        pendingDomain = { domain, opts: { preserve, remapM, box } };
        return;
      }
      openPasses();
      cusps.active = seatCusps(domain, { preserve, remapM, box });
      writeFrames();
    },

    applySplatPacket(pkt, opts = undefined) {
      if (!cusps.active.length || !pkt || pkt.kind !== 'H') return;
      this.applySplatBatch([pkt], opts);
    },

    /** `inkFor`: for how long the flow carries the ink from this lay to the next, seconds, where a cusp has no pace of its own. */
    applySplatBatch(queue, { useFuse = undefined, pacing = null, inkFor = 1 / 60 } = {}) {
      if (!cusps.active.length || !queue || queue.length === 0) return;
      if (!pollReady()) return;
      const fuseFlag = isFused(useFuse) ? 1 : 0;
      gl.bindVertexArray(emptyVao);
      for (let ci = 0; ci < cusps.active.length; ci++) {
        const pc = paceOf(pacing, ci), doVel = stepsVel(pc), doDye = stepsDye(pc);
        if (doVel || doDye) laySplats(cusps.active[ci], queue, doVel, doDye, pc && Number.isFinite(pc.velScale) ? pc.velScale : 1, fuseFlag, pc && Number.isFinite(pc.dtDye) ? pc.dtDye : inkFor);
      }
    },

    step(dt, mainVelRead, mainDyeRead, mainDyeRes, { useFuse = undefined, pressureIters = undefined, dyeAdvect = undefined, pacing = null } = {}) {
      if (!cusps.active.length || !pollReady()) return;
      cusps.simTime += dt;
      gl.bindVertexArray(emptyVao);
      const fuseFlag = isFused(useFuse) ? 1 : 0;
      const iters = Number.isFinite(pressureIters) && pressureIters >= 1
        ? Math.min(PRESSURE_ITERS, Math.round(pressureIters))
        : PRESSURE_ITERS;
      const vt = resolveViscosityTuning({ velFade: cusps.velFade, curl: cusps.curl, viscosity: cusps.viscosity, simRes: Math.max(SIM_W, SIM_H) });
      for (let ci = 0; ci < cusps.active.length; ci++) {
        const sl = cusps.active[ci], pc = paceOf(pacing, ci);
        if (stepsVel(pc)) stepVel(sl, pc && Number.isFinite(pc.dtVel) ? pc.dtVel : dt, mainVelRead, vt, iters, fuseFlag);
        if (stepsDye(pc)) stepDye(sl, pc && Number.isFinite(pc.dtDye) ? pc.dtDye : dt, mainDyeRead, mainDyeRes, dyeAdvect === 'semilag' || !!(pc && pc.dyeAdvect === 'semilag'), fuseFlag);
      }
    },

    /** For one picture the cusps stand as they do on the piece `domain`, of the same surface as a slider has it (fluid-slide-gl.js, dress), with the inks that they have; null: as on their own again. false: it has other cusps. */
    standIn(domain) {
      const { active } = cusps;
      if (domain && !(active.length === (domain.cusps?.length || 0) && active.every((sl, i) => sl.key === domain.cusps[i].key))) return false;
      writeFrames(domain ? domain.cusps : active);
      return true;
    },

    bindBakeUniforms(u) {
      if (u.uCuspCount != null) gl.uniform1i(u.uCuspCount, cusps.active.length);
      if (cusps.active.length > 0 && u.uCuspInv != null) gl.uniformMatrix3fv(u.uCuspInv, false, invMatsBuf);
    },

    // A swipe can hold the solver for multiple presentations. Reuse the
    // pyramid until that cusp is written again, even at half cadence.
    displayMip(setMipFilter, enabled) {
      for (const sl of cusps.active) {
        setMipFilter(gl, sl.dye.read, enabled, sl.mipDirty);
        if (enabled) sl.mipDirty = false;
      }
    },

    bindForDisplay(u, fallbackUnit = 0) {
      const { active } = cusps;
      if (u.uCuspCount != null) gl.uniform1i(u.uCuspCount, active.length);
      if (u.uCuspSRange != null) gl.uniform2f(u.uCuspSRange, CUSP_S_MIN, CUSP_S_MAX);
      if (u.uCuspDyeSize != null) gl.uniform2f(u.uCuspDyeSize, DYE_W, DYE_H);
      if (active.length > 0 && u.uCuspInv != null) gl.uniformMatrix3fv(u.uCuspInv, false, invMatsBuf);
      for (let i = 0; i < MAX_CUSP_PATCHES; i++) {
        const loc = u[`uCuspDye${i}`];
        if (loc != null) gl.uniform1i(loc, i < active.length ? active[i].dye.read.attach(1 + i) : fallbackUnit);
      }
    },

    dispose() {
      disposed = true;
      programs.stop();
      pendingDomain = null;
      deleteFbo(gl, scratch.curl);
      deleteFbo(gl, scratch.div);
      deleteFbo(gl, scratch.dyeTmp);
      for (const sl of slots) {
        deleteDoubleFbo(gl, sl.vel);
        deleteDoubleFbo(gl, sl.dye);
        deleteDoubleFbo(gl, sl.pressure);
        deleteFbo(gl, sl.coupleVelLut);
        deleteFbo(gl, sl.coupleDyeLut);
      }
      slots.length = 0;
      cusps.active = [];
      cusps.lastFbo = null;
      programs.destroy();
    },
  };
  return api;
}
