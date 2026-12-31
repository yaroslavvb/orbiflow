// fluid-zoom-runtime.js — A zoom window on the card: its programs, begun beside the frames where the card can and linked a few
// at a time, its targets and their sizes, a pass into one of them, and what is made only when it is first asked for (a late
// program, the picture of a film run backwards).

import {
  QUAD_VS,
  stageProgramSpecs,
  finalizeStagedProgram,
  cleanupStagedPrograms,
  createFbo as glCreateFbo,
  createDoubleFbo as glCreateDoubleFbo,
  deleteFbo,
  deleteDoubleFbo,
  bindTex2D,
  drawFullscreen,
  setTexParams,
  isLinked,
} from './gl-utils.js';
import { setPassStateGl } from './fluid-shaders-common.js';
import { isAtFirstDraw, turnsOf } from './first-draw.js';

/** Create a rectangular 2D FBO with `.size` alias (`max(w, h)`). */
function createRectFbo(gl, w, h, fmt, filterOverride = null) {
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
  setTexParams(gl, gl.TEXTURE_2D, gl.NEAREST, gl.NEAREST, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, width, height, 0, gl.RGBA, gl.FLOAT, data);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return tex;
}

/** The card's extension by which a program is made beside the frames and says when it is done, or null. */
export function parallelCompileOf(gl) {
  const ext = typeof gl.getExtension === 'function' ? gl.getExtension('KHR_parallel_shader_compile') : null;
  return ext && typeof ext.COMPLETION_STATUS_KHR === 'number' ? ext : null;
}
/** Can it be finished without a wait: is it linked, and the card at nobody's first draw? */
const isDone = (gl, item) => !isAtFirstDraw() && isLinked(gl, item);

/**
 * A window's pictures: its flow and ink, a scratch picture of the ink, what the geometry has besides (onAllocateExtraFbos:
 * { fbos, textures }), and for a flow of its own (`multiscale`) pressure, curl and divergence. makeNext makes the next few of
 * them, and says whether all stand.
 */
function createZoomTargets(gl, { simRes, dyeRes, velFmt, dyeFmt, scalarFmt, multiscale = true, onAllocateExtraFbos = null }) {
  // (one record, handed out at every pass: getFbos)
  const pics = { vel: null, dye: null, pressure: null, curlFbo: null, divFbo: null, dyeTmpFbo: null };
  let curDyeW = dyeRes;
  let curDyeH = dyeRes;
  let curSimW = simRes;
  let curSimH = simRes;
  let extraResources = { fbos: [], textures: [] };

  const toMake = [
    () => { pics.vel = createRectDoubleFbo(gl, curSimW, curSimH, velFmt); },
    () => { pics.dye = createRectDoubleFbo(gl, curDyeW, curDyeH, dyeFmt); },
    ...(multiscale ? [() => {
      pics.pressure = createRectDoubleFbo(gl, curSimW, curSimH, scalarFmt);
      pics.curlFbo = createRectFbo(gl, curSimW, curSimH, scalarFmt, gl.NEAREST);
      pics.divFbo = createRectFbo(gl, curSimW, curSimH, scalarFmt, gl.NEAREST);
    }] : []),
    () => {
      pics.dyeTmpFbo = createRectFbo(gl, curDyeW, curDyeH, dyeFmt);
      if (onAllocateExtraFbos) extraResources = onAllocateExtraFbos() || { fbos: [], textures: [] };
    },
  ];
  function makeNext() {
    if (toMake.length) toMake.shift()();
    return !toMake.length;
  }

  // A quick pinch can cross the same size boundary twice within two
  // frames. Keep only the previous allocation, never the previous field:
  // whoever wants what it held reads it in the frame of the change (spareDye).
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
      if (keepMs > 0 && pics.dye && pics.dyeTmpFbo) {
        spareDye = { pair: pics.dye, tmp: pics.dyeTmpFbo, w: curDyeW, h: curDyeH, timer: setTimeout(releaseSpareDye, keepMs) };
        // Context loss invalidates these handles and drops the whole child.
        // Cancel expiry without deleting old handles on a restored context.
        gl.canvas?.addEventListener?.('webglcontextlost', takeSpareDye);
      } else {
        deleteDoubleFbo(gl, pics.dye);
        deleteFbo(gl, pics.dyeTmpFbo);
      }
      curDyeW = dw;
      curDyeH = dh;
      if (reuse) {
        pics.dye = reuse.pair;
        pics.dyeTmpFbo = reuse.tmp;
        // Match createFbo's zero initial state, including the scratch pass.
        gl.disable(gl.SCISSOR_TEST);
        clearFbo(gl, pics.dye.read.fbo, dw, dh);
        clearFbo(gl, pics.dye.write.fbo, dw, dh);
        clearFbo(gl, pics.dyeTmpFbo.fbo, dw, dh);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      } else {
        if (pics.dye) pics.dye = createRectDoubleFbo(gl, dw, dh, dyeFmt);
        if (pics.dyeTmpFbo) pics.dyeTmpFbo = createRectFbo(gl, dw, dh, dyeFmt);
      }
    }
    if (simChanged) {
      if (pics.vel) deleteDoubleFbo(gl, pics.vel);
      if (pics.pressure) deleteDoubleFbo(gl, pics.pressure);
      if (pics.curlFbo) deleteFbo(gl, pics.curlFbo);
      if (pics.divFbo) deleteFbo(gl, pics.divFbo);
      curSimW = sw;
      curSimH = sh;
      if (pics.vel) pics.vel = createRectDoubleFbo(gl, sw, sh, velFmt);
      if (pics.pressure) pics.pressure = createRectDoubleFbo(gl, sw, sh, scalarFmt);
      if (pics.curlFbo) pics.curlFbo = createRectFbo(gl, sw, sh, scalarFmt, gl.NEAREST);
      if (pics.divFbo) pics.divFbo = createRectFbo(gl, sw, sh, scalarFmt, gl.NEAREST);
    }
    return true;
  }

  return {
    makeNext, resizeGrid, releaseSpareDye,
    /** The ink on the grid of before, as it was left there, while that is kept (resizeGrid's keepMs); null: it is not. */
    spareDye: () => spareDye?.pair.read ?? null,
    getDyeRes: () => Math.max(curDyeW, curDyeH),
    getDyeSize: () => [curDyeW, curDyeH],
    getSimSize: () => [curSimW, curSimH],
    getFbos: () => pics,
    dispose() {
      releaseSpareDye();
      deleteDoubleFbo(gl, pics.vel);
      deleteDoubleFbo(gl, pics.dye);
      deleteDoubleFbo(gl, pics.pressure);
      deleteFbo(gl, pics.curlFbo);
      deleteFbo(gl, pics.divFbo);
      deleteFbo(gl, pics.dyeTmpFbo);
      for (const f of (extraResources.fbos || [])) deleteFbo(gl, f);
      for (const t of (extraResources.textures || [])) { if (t) gl.deleteTexture(t); }
      extraResources = { fbos: [], textures: [] };
      pics.vel = pics.dye = pics.pressure = pics.curlFbo = pics.divFbo = pics.dyeTmpFbo = null;
    },
  };
}

/**
 * A window's programs: the core ones (coreFsList; onAssignCore takes them when all are linked), and after them the splats'
 * (getSplatFsList, onAssignSplat, onSplatReady). Where the card can they are made beside the frames and linked as they are
 * done; `staggered`: begun a few at a time too (warmStep). The window is ready when the core ones are linked and its
 * pictures stand (makeNextTarget).
 *
 * The page makes a window in the frames of a running picture, by warmStep(1): one program begun in a frame, where nobody else has
 * begun one (`mayBegin`), or one linked, or a picture or two made. Until a zoom asks for the window (`asked`) only those are begun that
 * `mayComeAhead` (their texts) says may be: a card that links in its line holds every picture meanwhile. And once it asks the first draws
 * of its programs (`firstDraws(spec, made)`: fluid-gl-warm.js), after which it is ready. Until Wed 23 Dec 2026 a desk linked nine
 * programs and made twelve pictures in one frame, and drew with five programs for the first time in two.
 *
 * While a film is all that is seen in the window (fluid-gl-film.js, readUnseen) it needs none of this but its pictures and the first `forFilm` of the core programs, by which that is brought here and laid over the piece: warmForFilm makes them first, and it `stands` with these.
 */
function createZoomPrograms(gl, {
  label, coreFsList, getSplatFsList, staggered = false, splatBudget = 2, queueSplatEarly = false, requireReadyForSplat = true,
  onAssignCore, onAssignSplat, onSplatReady, makeNextTarget, mayBegin = () => true, mayComeAhead = () => true, firstDraws = null, isMetBefore = () => false, forFilm = 0,
}) {
  const parallelExt = parallelCompileOf(gl);
  const hasParallelCompile = !!parallelExt;

  // (a program is the source of its fragments; or that, the source of its vertices, its name and what it draws into)
  const specOf = (src) => [src.vs || QUAD_VS, src.fs || src, { label: `${label} link failed`, into: src.into }];
  const startBatch = (list) => {
    const specs = list.map(specOf);
    return stageProgramSpecs(gl, specs).map((item, i) => ({ ...item, spec: specs[i] }));
  };
  const undrawn = [];
  function linkCompiledItem(item) {
    const made = finalizeStagedProgram(gl, item);
    if (firstDraws) undrawn.push([item.spec, made]);
    return made;
  }
  /** Whether the card is through with the first draws of all that was linked, or of `only` these; they are asked for here. (Of one whose turn comes when the window is gone, nothing.) */
  function drawnFirst(only = null) {
    if (!firstDraws) return true;
    const now = undrawn.filter(([, made]) => !only || only.includes(made));
    for (const one of now) {
      const [spec, made] = one;
      undrawn.splice(undrawn.indexOf(one), 1);
      for (const { draw, ...first } of firstDraws(spec, made)) turnsOf(gl).add({ ...first, draw() { if (!gone) draw(); } });
    }
    return !turnsOf(gl).busy();
  }

  let pendingBatch = staggered ? [] : startBatch(coreFsList);
  let compiledQueued = staggered ? 0 : coreFsList.length;
  const compiledCore = new Array(coreFsList.length);
  let linkedCoreCount = 0;
  let ready = false;
  let standing = false;                                  // (what a film is shown with is there)
  let drawn = !firstDraws;
  let failed = false;
  let allPrograms = [];
  let pendingSplatBatch = null;
  let splatFailed = false;
  let gone = false;

  function cleanupCorePending() {
    standing = false;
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

  /** The core programs are linked up to the number `most`, `limit` in this call. Gives whether they are there, and hands them over then. */
  function linkCore(most, stepped, limit) {
    for (let n = 0; linkedCoreCount < most && n < limit; n++) {
      const item = pendingBatch[linkedCoreCount];
      if (hasParallelCompile && stepped && limit < Infinity && !isDone(gl, item)) return false;
      compiledCore[linkedCoreCount] = linkCompiledItem(item);
      pendingBatch[linkedCoreCount++] = null;
    }
    if (linkedCoreCount < most) return false;
    onAssignCore(Object.fromEntries(compiledCore.slice(0, most).map((p, i) => [coreFsList[i].name, p])));
    return true;
  }

  function finalizeBatch(stepped = false, linkLimit = Infinity) {
    if (ready) return true;
    if (!pendingBatch) return false;
    try {
      if (linkedCoreCount < coreFsList.length) {
        if (!linkCore(coreFsList.length, stepped, linkLimit)) return false;
        pendingBatch = [];
        allPrograms = compiledCore.slice();
        if (stepped && linkLimit === 1) return false;
      }
      if (stepped) {
        if (!makeNextTarget()) return false;
      } else {
        while (!makeNextTarget()) { /* allocate all */ }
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
  const queueSplatBatchIfNeeded = (asked = true) => {
    if (!splatFailed && !pendingSplatBatch && !onSplatReady() && (asked || getSplatFsList().every((src) => mayComeAhead(specOf(src)))) && mayBegin()) pendingSplatBatch = buildSplatBatch();
  };
  const failSplatBatch = (batch) => {
    splatFailed = true;
    if (batch) cleanupStagedPrograms(gl, batch);
    pendingSplatBatch = null;
    return false;
  };

  function warmSplatStep(budget = 1, asked = true) {
    const blocked = requireReadyForSplat ? (!ready && !hasParallelCompile) : !ready;
    if (onSplatReady() || splatFailed || blocked || failed) return onSplatReady();
    try {
      if (!pendingSplatBatch) { queueSplatBatchIfNeeded(asked); return false; }
      const limit = Math.max(1, budget | 0);
      let linked = 0;
      while (pendingSplatBatch.length > 0 && linked < limit) {
        const item = pendingSplatBatch[0];
        if (hasParallelCompile && !isDone(gl, item)) return false;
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
      if (!isDone(gl, pendingBatch[i])) return false;
    }
    return true;
  }

  const isReady = () => ready && drawn;

  let met = null;
  /** Did the card make all of them on an earlier visit, so that they take next to nothing now? */
  const isMet = () => (met ??= [...coreFsList, ...getSplatFsList()].every((src) => isMetBefore(specOf(src))));

  /** A step towards what a film alone is shown with: one of its programs begun or linked, or a picture or two made. False: it is there, or the card will not have it. */
  function warmForFilm() {
    if (standing || failed) return false;
    try {
      if (compiledQueued < forFilm) {
        if (mayBegin()) pendingBatch.push(startBatch([coreFsList[compiledQueued++]])[0]);
      } else if (linkedCoreCount < forFilm) linkCore(forFilm, true, 1);
      else if (drawnFirst(compiledCore.slice(0, forFilm))) standing = ready || makeNextTarget();
      return true;
    } catch { failed = true; cleanupCorePending(); return false; }
  }

  function warmStep(budget = 2, asked = false) {
    if (ready) {
      const inked = warmSplatStep(budget, asked) || splatFailed;
      if (!drawn && inked && asked) drawn = drawnFirst();
      return isReady();
    }
    if (failed) return false;
    const b = Math.max(1, budget | 0);
    if (compiledQueued < coreFsList.length) {
      if (!(asked || mayComeAhead(specOf(coreFsList[compiledQueued]))) || !mayBegin()) return false;
      const end = Math.min(coreFsList.length, compiledQueued + b);
      while (compiledQueued < end) pendingBatch.push(startBatch([coreFsList[compiledQueued++]])[0]);
      if (queueSplatEarly && hasParallelCompile && compiledQueued >= coreFsList.length) queueSplatBatchIfNeeded(asked);
      return false;
    }
    if (queueSplatEarly && hasParallelCompile) queueSplatBatchIfNeeded(asked);
    if (b >= 2 && hasParallelCompile && linkedCoreCount < coreFsList.length && !allCoreCompiled()) return false;
    const coreDone = finalizeBatch(true, b === 1 ? 1 : Infinity);
    if (coreDone && queueSplatEarly && hasParallelCompile) warmSplatStep(b, asked);
    return coreDone;
  }

  function pollReady() {
    if (ready) { if (queueSplatEarly && hasParallelCompile) warmSplatStep(splatBudget); return isReady(); }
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
    hasParallelCompile, startBatch, linkCompiledItem, drawnFirst, mayBegin, pollReady, warmStep, warmForFilm, ensureSplatProgs, isReady, isMet,
    stands: () => standing, splatFailed: () => splatFailed || failed,
    dispose(extraPrograms) {
      gone = true;
      cleanupCorePending();
      if (pendingSplatBatch) { cleanupStagedPrograms(gl, pendingSplatBatch); pendingSplatBatch = null; }
      for (const p of allPrograms) { if (p && p.prog) gl.deleteProgram(p.prog); }
      allPrograms = [];
      for (const p of extraPrograms) { if (p && p.prog) gl.deleteProgram(p.prog); }
      ready = false;
    },
  };
}

/** What a window stands on: its programs, its pictures, and a pass into one of them (blit). `spec`: what the two above ask. */
export function createZoomRuntime(gl, { emptyVao = null, perf = null, ...spec }) {
  const ownsVao = !emptyVao;
  const vao = emptyVao || gl.createVertexArray();
  let perfHooks = perf || null;
  let lastFbo = null;
  const targets = createZoomTargets(gl, spec);
  const programs = createZoomPrograms(gl, { ...spec, makeNextTarget: targets.makeNext });
  const { hasParallelCompile, startBatch, linkCompiledItem, drawnFirst, mayBegin, pollReady, warmStep, warmForFilm, ensureSplatProgs, isReady, isMet, stands, splatFailed } = programs;
  const { getDyeRes, getDyeSize, getSimSize, getFbos, releaseSpareDye, spareDye } = targets;
  return {
    vao, hasParallelCompile, startBatch, linkCompiledItem, drawnFirst, mayBegin, pollReady, warmStep, warmForFilm, ensureSplatProgs, isReady, isMet, stands, splatFailed,
    getDyeRes, getDyeSize, getSimSize, getFbos, releaseSpareDye, spareDye,
    setPerf(p) { perfHooks = p || null; },
    getLastFbo: () => lastFbo,
    setLastFbo(f) { lastFbo = f; },
    resizeGrid(dyeW, dyeH, simW, simH, keepMs) {
      const resized = targets.resizeGrid(dyeW, dyeH, simW, simH, keepMs);
      if (resized) lastFbo = null;
      return resized;
    },
    setPassState() { setPassStateGl(gl, vao); },
    blit(fbo, w, h = w, over = false) {
      drawFullscreen(gl, fbo, w, h, perfHooks, over);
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
    dispose(extraPrograms = []) {
      programs.dispose(extraPrograms);
      targets.dispose();
      if (ownsVao && vao && typeof gl.deleteVertexArray === 'function') gl.deleteVertexArray(vao);
      lastFbo = null;
    },
  };
}

/**
 * A program a window makes when it is first asked for, beside its frames where the card can make one so: get() gives
 * it, or null while it is being made (and for good where the card would not make it). take(): hand it over to be
 * deleted with the runtime's own.
 */
function createLateProgram(gl, rt, spec) {
  const ext = parallelCompileOf(gl);
  const beside = rt.hasParallelCompile && !!ext;
  let prog = null, pending = null, failed = false, drawn = false;
  return {
    /** Is it there, drawn with once? (Nothing is begun by this.) And is it still to come: the card has not refused it. */
    isMade: () => drawn && !!prog, isAwaited: () => !drawn && !failed,
    get() {
      if (drawn || failed) return prog;
      try {
        if (!prog && beside) {
          if (!pending) { if (rt.mayBegin()) pending = rt.startBatch([spec])[0] || null; return null; }
          if (!isDone(gl, pending)) return null;
          prog = rt.linkCompiledItem(pending); pending = null;
        } else if (!prog) prog = rt.linkCompiledItem(rt.startBatch([spec])[0]);
      } catch {
        if (pending) { cleanupStagedPrograms(gl, [pending]); pending = null; }
        failed = true; prog = null;
        return null;
      }
      drawn = rt.drawnFirst([prog]);
      return drawn ? prog : null;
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
 * runs forwards, as the piece's is, and nothing of the film is laid into it. What the window shows is the film's two inks,
 * mixed as the piece shows them (fluid-shaders-common.js, WINDOW_FILM_GLSL): a picture made before each frame while a film is shown, on the scratch
 * picture the window's step keeps for its ink (the runtime's dyeTmpFbo, of the ink's size and kind). A step writes
 * that picture before it reads it and nothing reads it between two steps, so the film takes no memory here and
 * nothing of it can reach the window's ink.
 *   warm()               begin making the program (a film may come)
 *   show(ink, w, h, bind, finer)   make the picture of `ink` (the window's ink, w by h): bind(u) sets what the program asks
 *                        besides uInk (unit 0) and uSize. `finer`: so many texels a side, if that is more than the ink has, on a picture
 *                        of its own that stays until rest() (the ball's window: plan-film.js, windowSide). Gives whether it was made.
 *   side()               how many texels a side the picture has that is shown; 0: the ink's
 *   off()                no film is shown: tex(own) is the window's own ink again;  rest(): nor will one be soon
 *   tex(own)             the picture, or `own` where none was made for this frame
 *   intoInk()            the picture is the window's ink from now on: the piece is about to go, and the film with it (fluid-gl-film.js, filmIntoInk). Gives whether there was one
 *   isMade(), isAwaited()   whether the program is there, and whether it is still to come
 *   take()               the program, to be deleted with the runtime's own;  dispose(): nothing is shown
 */
/** What each of the windows tells it of the film (fluid-turn-gl.js, layers()): the pictures its two inks are read from, on two units from `unit` on, and how large a cell of the film is on them, of the whole (null: the window says so itself). */
export function bindFilm(gl, rt, u, { much, gain, cells }, blown, caught, unit, cell = [1 / cells[0], 1 / cells[1]]) {
  gl.uniform1i(u.uBlown, rt.bindTex(blown, unit)); gl.uniform1i(u.uCaught, rt.bindTex(caught, unit + 1));
  gl.uniform2f(u.uMuch, much[0], much[1]); gl.uniform1f(u.uGain, gain);
  gl.uniform2f(u.uCell, cell[0], cell[1]);
}
export function createZoomFilm(gl, rt, fs, inkFmt = null) {
  const late = createLateProgram(gl, rt, { fs, into: 'dye' });
  let fbo = null, ok = false, own = null;
  const letOwn = () => { if (own) deleteFbo(gl, own); own = null; };
  return {
    isMade: late.isMade, isAwaited: late.isAwaited,
    warm() { late.get(); },
    show(ink, w, h, bind, finer = 0) {
      ok = false;
      const p = late.get();
      if (!p || !ink || !(w > 0) || !(h > 0)) return false;
      if (own && own.w !== finer) letOwn();
      if (finer > w && !own) { own = createSquareFbo(gl, finer, inkFmt); rt.setLastFbo(null); }
      fbo = own || rt.getFbos().dyeTmpFbo || null;
      if (!fbo) return false;
      if (own) w = h = finer;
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
    side: () => (ok && own ? own.w : 0),
    off() { ok = false; fbo = null; },
    rest() { this.off(); letOwn(); },
    tex: (ink) => (ok && fbo ? fbo : ink),
    intoInk() { const has = ok && !!fbo; if (has) { const pics = rt.getFbos(); pics.dyeTmpFbo = pics.dye.take(fbo); } this.off(); return has; },
    take: () => late.take(),
    dispose() { this.rest(); },
  };
}
