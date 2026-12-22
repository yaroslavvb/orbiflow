// fluid-zoom-runtime.js — A zoom window on the card: its programs, begun beside the frames where the card can and linked a few
// at a time, its targets and their sizes, a pass into one of them, and what is made only when it is first asked for (a late
// program, the picture of a film run backwards).

import {
  QUAD_VS,
  stageProgramSpec,
  finalizeStagedProgram,
  cleanupStagedPrograms,
  createFbo as glCreateFbo,
  createDoubleFbo as glCreateDoubleFbo,
  deleteFbo,
  deleteDoubleFbo,
  bindTex2D,
  drawFullscreen,
} from './gl-utils.js';
import { setPassStateGl } from './fluid-shaders-common.js';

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
  if (texOrFbo && typeof texOrFbo.attach === 'function') return texOrFbo.attach(unit);
  const raw = texOrFbo && texOrFbo.tex !== undefined ? texOrFbo.tex : texOrFbo;
  return bindTex2D(gl, raw || null, unit);
}

function clearFbo(gl, fbo, w, h = w) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.viewport(0, 0, w, h);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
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
    resizeGrid, releaseSpareDye,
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

/**
 * A program a window makes when it is first asked for, beside its frames where the card can make one so: get() gives
 * it, or null while it is being made (and for good where the card would not make it). take(): hand it over to be
 * deleted with the runtime's own.
 */
export function createLateProgram(gl, rt, fs) {
  const ext = typeof gl.getExtension === 'function' ? gl.getExtension('KHR_parallel_shader_compile') : null;
  const beside = !!(rt.hasParallelCompile && ext && typeof ext.COMPLETION_STATUS_KHR === 'number');
  let prog = null, pending = null, failed = false;
  return {
    get() {
      if (prog || failed) return prog;
      try {
        if (beside) {
          if (!pending) { pending = rt.startBatch([fs])[0] || null; return null; }
          if (!gl.getProgramParameter(pending.prog, ext.COMPLETION_STATUS_KHR)) return null;
          prog = rt.linkCompiledItem(pending); pending = null;
        } else prog = rt.linkCompiledItem(rt.startBatch([fs])[0]);
      } catch {
        if (pending) { cleanupStagedPrograms(gl, [pending]); pending = null; }
        failed = true; prog = null;
      }
      return prog;
    },
    take() {
      if (pending) { cleanupStagedPrograms(gl, [pending]); pending = null; }
      const p = prog; prog = null;
      return p;
    },
  };
}

/**
 * "Time + Color" with a time reversal (fluid-turn-gl.js), at a zoom window. The window's own ink is one fluid that
 * runs forwards, as the piece's is, and nothing of the film is laid into it. What the window shows is its ink and the
 * film's, each over the other by the mark: a picture made before each frame while a film is shown, on the scratch
 * picture the window's step keeps for its ink (the runtime's dyeTmpFbo, of the ink's size and kind). A step writes
 * that picture before it reads it and nothing reads it between two steps, so the film takes no memory here and
 * nothing of it can reach the window's ink.
 *   warm()               begin making the program (a film may come)
 *   show(ink, w, h, bind)   make the picture of `ink` (the window's ink, w by h): bind(u) sets what the program asks
 *                        besides uInk (unit 0) and uSize. Gives whether it was made.
 *   off()                no film is shown: tex(own) is the window's own ink again
 *   tex(own)             the picture, or `own` where none was made for this frame
 *   take()               the program, to be deleted with the runtime's own;  dispose(): nothing is shown
 */
export function createZoomFilm(gl, rt, fs) {
  const late = createLateProgram(gl, rt, fs);
  let fbo = null, ok = false;
  return {
    warm() { late.get(); },
    show(ink, w, h, bind) {
      ok = false;
      const p = late.get();
      if (!p || !ink || !(w > 0) || !(h > 0)) return false;
      fbo = rt.getFbos().dyeTmpFbo || null;
      if (!fbo) return false;
      rt.setPassState();
      gl.useProgram(p.prog);
      gl.uniform1i(p.u.uInk, rt.bindTex(ink, 0));
      if (p.u.uSize != null) rt.setUniform2i(p.u.uSize, w, h);
      bind(p.u);
      // (the picture is no part of the window's step: what the step wrote last stays what it wrote last)
      const last = rt.getLastFbo();
      rt.blit(fbo.fbo, w, h);
      rt.setLastFbo(last);
      ok = true;
      return true;
    },
    off() { ok = false; fbo = null; },
    tex: (own) => (ok && fbo ? fbo : own),
    take: () => late.take(),
    dispose() { fbo = null; ok = false; },
  };
}
