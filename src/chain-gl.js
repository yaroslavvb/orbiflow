// chain-gl.js — WebGL2 instanced ribbon renderer + 2-pass flow blur for hyperbolic Voronoi chainmail
// and 2D-uploaded prints on <canvas class="chain-gl">, supporting Poincaré disc, upper half-plane, and Klein disc.

import { rimRects } from './disc-rim-gap.js';
import { createFlowBlurPass } from './vendor/motion/flow-blur.js';
import { psuMaxTravel, eMaxTravelPx, genDelta } from './vendor/motion/motion-60hz.js';
import { subdivideH2, subdivideE2 } from './smooth.js';
import { chartGeom, chartGeomAt, BAND_ID } from './chart.js';
import { bindDeepUniforms } from './hyp-deep-zoom.js';
import { bindRadialUniform } from './radial-chart.js';
import { defineFlag, flag } from './flags.js';
import { defineKnob, knob } from './knobs.js';
import { createSphereCubemapPass } from './sphere-gl.js';
import { createChainGpuTimer } from './gpu-monitor.js';
import { createKagomeCells } from './kagome-geom.js';
import { SRGB_GLSL, QUAD_VS, compileProgramBatch, createGlBuffer, createTex2D, probeFormat } from './gl-utils.js';
import { shaderCompile } from './shader-compile.js';
import {
  GROUND_VS, GROUND_FS, RIBBON_VS, RIBBON_FS, DOT_VS, DOT_FS, BAND_FIELD_VS, BAND_FIELD_DOT_VS, BAND_FIELD_FS, LINE_FIELD_FS,
  CONE_VS, CONE_FS, FUNNEL_VS, FUNNEL_FS, FUNNEL_CUFF_FS, CUSP_FILL_VS, CUSP_FILL_FS,
  LINE_VS, LINE_FS, FLAT_VS, FLAT_FS, WEAVE_VS, WEAVE_FS,
  COMMA_VS, COMMA_FS, KAGOME_POLY_VS, KAGOME_POLY_FS,
  FLOW_CHART_VS, FLOW_MAX_TAPS, FLOW_CHART_FS, FLOW_DISC_FAST_FS, FLOW_PLANE_FAST_FS, FLOW_ECHART_FS,
} from './chain-gl-shaders.js';
import { isDiscChart, chartTravelPx, chartPlanePoint } from './e-chart-motion.js';
import {
  resolveBlurPlan, exposureSpan, rampedMotion, ringTravelPx, psuMul4, genExp4, uhpMob4, uhpMaxTravelPx, bandMaxTravelPx, discMaxTravelPx, fillPlaneTapMats,
  decimateClosedPoly, ID3, buildCommaMeshData, buildHypFillMeshData, isCollapsedPoly, buildStripData,
  DRS_TIERS,
  blurCapOf, tier0BlurCapOf, blurOnsetRamp, tierScaleOf,
} from './chain-gl-geom.js';
import {
  CONE_FLOATS, LINE_FLOATS, WEAVE_FLOATS, WEAVE_SEGS, WEAVE_VERTS,
  LINE_STRIP_SEGS, LINE_STRIP_VERTS, renderSceneContent,
} from './chain-gl-layers.js';

import { perf } from './perf.js';

const NONE = Object.freeze([]);
const EMPTY_SET = new Set();

defineFlag('sphere.gl', true, { desc: 'Hardware WebGL2 spherical cubemap renderer with exact SO(3) coprime 2-pass tent motion blur' });
defineFlag('weave.gl', true, { desc: 'Native WebGL2 analytic plain Weave renderer during motion' });
defineFlag('commas.gl', true, { desc: 'Native WebGL2 instanced smooth Commas renderer during motion' });
defineFlag('commas.glRest', true, { desc: 'Render Commas/Scrolls/Pinwheels in WebGL2 at rest as well as in motion' });

defineKnob('chain.blurTaps', [12, 8, 6], 12);
defineKnob('chain.blurPasses', [2, 1], 2);
/** Whether the governor has taken the quality down: the globe then holds its picture at a smaller size (sphere-gl.js). */
const lowTierNow = () => (knob('chain.blurTaps') || 12) < 12;

export function createChainGL(overlayCanvas, opts = {}) {
  if (typeof document === 'undefined' || !overlayCanvas) return null;
  const asyncCompile = !!(opts && opts.asyncCompile);
  const onShadersReady = opts && typeof opts.onReady === 'function' ? opts.onReady : null;
  let compileJob = null;
  let warmJob = null;
  const cancelAsyncJobs = () => {
    if (compileJob) { compileJob.cancel(); compileJob = null; }
    if (warmJob) { warmJob.cancel(); warmJob = null; }
  };
  const glCanvas = document.createElement('canvas');
  glCanvas.className = 'chain-gl';
  glCanvas.setAttribute('aria-hidden', 'true');
  glCanvas.style.visibility = 'hidden';

  const isDomCanvas = typeof HTMLCanvasElement !== 'undefined' && overlayCanvas instanceof HTMLCanvasElement;
  let gl = null;
  let inited = false, failed = false;
  let canUse = false;
  if (!isDomCanvas) {
    if (overlayCanvas.parentElement) overlayCanvas.parentElement.insertBefore(glCanvas, overlayCanvas);
    try {
      gl = glCanvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, depth: false, stencil: false });
    } catch {
      gl = null;
    }
    if (!gl) {
      glCanvas.remove();
      return null;
    }
    canUse = true;
  } else {
    // Lightweight capability probe: reuse #c3's bare WebGL2 context when present so blocked WebGL2 is detected
    // without allocating any programs, textures, or FBOs on boot.
    const c3 = typeof document.getElementById === 'function' ? document.getElementById('c3') : null;
    if (c3 && typeof c3.getContext === 'function') {
      canUse = !!c3.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true });
    } else {
      canUse = typeof WebGL2RenderingContext === 'function';
    }
    if (!canUse) return null;
  }

  let lost = false, active = false, ready = false;
  let srgbFboCap = null, lastArgs = null;

  // A 32-square grid aliases the repeating lines of fast Voronoi into
  // apparent changes in thickness (442, episode 13133). Read the existing
  // 64-square stage for that print, keeping the ordinary 32-square probe
  // and the same detector thresholds for all the others.
  const PROBE_SIZE = 32, LINE_PROBE_SIZE = 64;
  const PROBE_MIP_SIZES = [256, 128, LINE_PROBE_SIZE];
  const PROBE_BYTES = LINE_PROBE_SIZE * LINE_PROBE_SIZE * 4;
  const probeMipTex = PROBE_MIP_SIZES.map(() => null);
  const probeMipFbo = PROBE_MIP_SIZES.map(() => null);
  let probeFbo = null, probeTex = null;
  const probePbos = [null, null], probeSyncs = [null, null];
  const probePending = [false, false], probeMeta = [null, null], probeSeq = [0, 0];
  let nextProbeSeq = 1, probeWriteSlot = 0, probeFailed = false, drewDefaultFboThisFrame = false;
  const lineBufs = [new Uint8Array(PROBE_BYTES), new Uint8Array(PROBE_BYTES)];
  const probeBufs = lineBufs.map(buf => buf.subarray(0, PROBE_SIZE * PROBE_SIZE * 4));
  // The normal 32-square view fills one quarter of the existing line
  // buffer. Two close-ups of the moving rim fit in the next quarter.
  const rimBufs = lineBufs.map(buf => buf.subarray(0, 2 * PROBE_SIZE * PROBE_SIZE * 4));
  const probeSize = meta => meta?.source === 'chain' ? LINE_PROBE_SIZE : PROBE_SIZE;

  const safeDel = (fn, obj) => { if (obj && gl) { try { gl[fn](obj); } catch {} } };

  function disposePixelProbe() {
    for (let i = 0; i < PROBE_MIP_SIZES.length; i++) {
      safeDel('deleteFramebuffer', probeMipFbo[i]);
      safeDel('deleteTexture', probeMipTex[i]);
      probeMipFbo[i] = probeMipTex[i] = null;
    }
    safeDel('deleteFramebuffer', probeFbo);
    safeDel('deleteTexture', probeTex);
    probeFbo = probeTex = null;
    for (let i = 0; i < 2; i++) {
      safeDel('deleteSync', probeSyncs[i]);
      safeDel('deleteBuffer', probePbos[i]);
      probePbos[i] = null;
    }
  }

  function resetPixelProbe() {
    drewDefaultFboThisFrame = false;
    for (let i = 0; i < 2; i++) {
      safeDel('deleteSync', probeSyncs[i]);
      probeSyncs[i] = null; probePending[i] = false; probeMeta[i] = null; probeSeq[i] = 0;
      probePbos[i] = null;
    }
    for (let i = 0; i < PROBE_MIP_SIZES.length; i++) probeMipTex[i] = probeMipFbo[i] = null;
    probeFbo = probeTex = null;
    probeWriteSlot = 0;
    probeFailed = false;
  }

  const makeChartTex = (w, h, srgb = false) => createTex2D(gl, w, h, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);

  function makeProbeTarget(size) {
    const tex = makeChartTex(size, size, false);
    const fbo = gl.createFramebuffer();
    if (!tex || !fbo) { safeDel('deleteTexture', tex); safeDel('deleteFramebuffer', fbo); return null; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      safeDel('deleteFramebuffer', fbo);
      safeDel('deleteTexture', tex);
      return null;
    }
    return { tex, fbo };
  }

  function ensurePixelProbe() {
    if (probeFailed || !gl || !ready || lost) return false;
    if (probeFbo && probeTex && probePbos[0] && probePbos[1]) return true;
    if (typeof gl.blitFramebuffer !== 'function' || typeof gl.fenceSync !== 'function'
      || typeof gl.clientWaitSync !== 'function' || typeof gl.getBufferSubData !== 'function'
      || !gl.PIXEL_PACK_BUFFER || !gl.READ_FRAMEBUFFER || !gl.DRAW_FRAMEBUFFER || !gl.SYNC_GPU_COMMANDS_COMPLETE) {
      probeFailed = true;
      return false;
    }
    try {
      for (let i = 0; i < PROBE_MIP_SIZES.length; i++) {
        const mip = makeProbeTarget(PROBE_MIP_SIZES[i]);
        if (!mip) { disposePixelProbe(); probeFailed = true; return false; }
        probeMipTex[i] = mip.tex;
        probeMipFbo[i] = mip.fbo;
      }
      const fin = makeProbeTarget(PROBE_SIZE);
      const usage = gl.STREAM_COPY || gl.STREAM_READ;
      const p0 = createGlBuffer(gl, gl.PIXEL_PACK_BUFFER, PROBE_BYTES, usage);
      const p1 = createGlBuffer(gl, gl.PIXEL_PACK_BUFFER, PROBE_BYTES, usage);
      if (!fin || !p0 || !p1) {
        if (fin) { safeDel('deleteFramebuffer', fin.fbo); safeDel('deleteTexture', fin.tex); }
        safeDel('deleteBuffer', p0); safeDel('deleteBuffer', p1);
        disposePixelProbe();
        probeFailed = true;
        return false;
      }
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      probeTex = fin.tex; probeFbo = fin.fbo; probePbos[0] = p0; probePbos[1] = p1;
      return true;
    } catch {
      disposePixelProbe();
      probeFailed = true;
      return false;
    }
  }

  function kickPixelProbe(meta = null) {
    if (!ready || lost || !active || probeFailed || !drewDefaultFboThisFrame) return false;
    const w = glCanvas.width, h = glCanvas.height;
    const size = probeSize(meta);
    if (!(w >= size && h >= size) || !ensurePixelProbe()) return false;
    const slot = probeWriteSlot;
    if (probePending[slot]) return false;
    try {
      let readFbo = null, rw = w, rh = h;
      for (let i = 0; i < PROBE_MIP_SIZES.length; i++) {
        const sz = PROBE_MIP_SIZES[i];
        if (sz === size) break;
        if (rw > sz || rh > sz) {
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, readFbo);
          gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, probeMipFbo[i]);
          gl.blitFramebuffer(0, 0, rw, rh, 0, 0, sz, sz, gl.COLOR_BUFFER_BIT, gl.LINEAR);
          if (readFbo === null) drewDefaultFboThisFrame = false;
          readFbo = probeMipFbo[i];
          rw = rh = sz;
        }
      }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, readFbo);
      const target = size === LINE_PROBE_SIZE ? probeMipFbo[probeMipFbo.length - 1] : probeFbo;
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target);
      gl.blitFramebuffer(0, 0, rw, rh, 0, 0, size, size, gl.COLOR_BUFFER_BIT, gl.LINEAR);
      if (readFbo === null) drewDefaultFboThisFrame = false;
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, probePbos[slot]);
      gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, 0);
      if (meta?.rimRegion && size === PROBE_SIZE) {
        // Reuse the completed downsample target, buffer and fence.
        // Stack the opposite arcs with their outsides first.
        const a = rimRects(meta.rimRegion, w, h);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
        gl.blitFramebuffer(a.x, h - a.y, a.x + a.w, h - a.y - a.h, 0, 0, 32, 16, gl.COLOR_BUFFER_BIT, gl.LINEAR);
        gl.blitFramebuffer(a.x, a.y, a.x + a.w, a.y + a.h, 0, 16, 32, 32, gl.COLOR_BUFFER_BIT, gl.LINEAR);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, target);
        gl.readPixels(0, 0, 32, 32, gl.RGBA, gl.UNSIGNED_BYTE, probeBufs[slot].length);
      }
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      probeSyncs[slot] = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (meta && meta.flush === true && typeof gl.flush === 'function') gl.flush();
      probeMeta[slot] = meta;
      probeSeq[slot] = nextProbeSeq++;
      probePending[slot] = true;
      probeWriteSlot = 1 - slot;
      return true;
    } catch {
      try { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); } catch {}
      try { gl.bindFramebuffer(gl.FRAMEBUFFER, null); } catch {}
      probeFailed = true;
      return false;
    }
  }

  function pollPixelProbe() {
    if (!ready || lost || !gl || probeFailed) {
      return { buf: null, w: PROBE_SIZE, h: PROBE_SIZE, pending: false, meta: null, results: [] };
    }
    const results = [], order = probeSeq[0] <= probeSeq[1] ? [0, 1] : [1, 0];
    for (const slot of order) {
      if (!probePending[slot] || !probeSyncs[slot]) continue;
      const st = gl.clientWaitSync(probeSyncs[slot], 0, 0);
      if (st === gl.TIMEOUT_EXPIRED) continue;
      gl.deleteSync(probeSyncs[slot]);
      probeSyncs[slot] = null; probePending[slot] = false;
      const slotMeta = probeMeta[slot];
      probeMeta[slot] = null; probeSeq[slot] = 0;
      if (st === gl.ALREADY_SIGNALED || st === gl.CONDITION_SATISFIED) {
        try {
          gl.bindBuffer(gl.PIXEL_PACK_BUFFER, probePbos[slot]);
          const size = probeSize(slotMeta), buf = size === LINE_PROBE_SIZE ? lineBufs[slot] : probeBufs[slot];
          const withRim = slotMeta?.rimRegion && size === PROBE_SIZE;
          gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, withRim ? rimBufs[slot] : buf);
          gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
          const result = { buf, w: size, h: size, meta: slotMeta };
          if (withRim) result.rim = rimBufs[slot].slice(buf.length);
          results.push(result);
        } catch {
          try { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); } catch {}
        }
      }
    }
    const last = results.length > 0 ? results[results.length - 1] : null;
    return {
      buf: last ? last.buf : null, w: last?.w || PROBE_SIZE, h: last?.h || PROBE_SIZE,
      pending: Boolean(probePending[0] || probePending[1]),
      meta: last ? last.meta : null, results,
    };
  }

  const isSrgbFboSupported = () => {
    if (srgbFboCap === null) srgbFboCap = probeFormat(gl, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE);
    return srgbFboCap;
  };

  let poolDpr = 1, blurScales = DRS_TIERS.slice(), sharpScales = DRS_TIERS.slice();
  let bandFieldP = null, bandDotP = null, lineFieldP = null;   // (made when a field is first asked for: renderToFbo, opts.bandField and opts.lineField)
  let groundP, ribbonP, dotP, coneP, funnelP, funnelCuffP, cuspFillP, lineP, flatP, weaveP, commaP, kagomePolyP, flowChartP, flowDiscFastP, flowPlaneFastP;
  let emptyVao, instVbo, loInstVbo, midInstVbo, tinyInstVbo, dotVbo, dotVao, coneVbo, coneVao, funnelVbo, funnelVao, lineVbo, lineVao, lineStripVbo, lineStripVao, flatVbo, flatVao;
  let weaveStripVbo, weaveInstVbo, weaveVao, kagomeVbo, kagomeVao;
  let flowBlur = null, spherePass = null, lastSphereArgs = null;
  const chartSlots = [], meshSlots = [], chartUploadSlots = [], sharpDrsSlots = [], ringAnchorSlots = [];
  let flowEChartP = null;   // (made when a frame first asks for it: ensureEChartProg; false where the device refused it)
  const echartMat = new Float32Array(9);
  let meshCopy = null, externalTmpSlot = null, srgbLinSlot = null, activeChartSlot = null, chartSrcFlipped = false, sharpAnchorSlot = null, sharpAnchorMeta = null, ringAnchorMeta = null;
  let lastPreparedW = 0, lastPreparedH = 0, lastPreparedDpr = 0;
  let lastBlurActive = false, lastBlurTaps = 0, lastBlurEffectiveTaps = 0, lastBlurPasses = 0, lastBlurJitter = false;
  let lastBlurSteps = 0; // the exposure's length in steps of the frame: 1 for the step's own box, up to 2 with a soft end
  let lastDrewCones = false, lastDrewLines = false, lastDrewSegs = false, lastDrewIdeal = false, lastDrewOverlay = false;
  let lastDrsScale = 1.0, lastSphereFaceSize = 0, lastSphereBaseFaceSize = 0, lastSpherePpt = 1.0, lastMarksInTex = true, lastPxPerCss = 0;

  // The way of the frame drawn before, in CSS px over its own step: the soft end of a fast frame's exposure reaches no
  // further back than the picture really came (exposure.js), so the first moving frame after rest has none. Rest is a
  // frame drawn sharp, a pane hidden or drawn by another shutter, or no frame for longer than the pacer itself takes
  // for a new start (loop.js, FRESH_GAP_FRAMES).
  let stepBeforePx = 0, stepBeforeAt = -Infinity;
  const clockMs = () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());
  const noteRest = () => { stepBeforePx = 0; };
  const stepBefore = (motion) => {
    const frameMs = 1000 * (motion && motion.frameT > 0 ? motion.frameT : 1 / 60);
    return clockMs() - stepBeforeAt <= 6.5 * frameMs ? stepBeforePx : 0;
  };

  const gpuTimer = {
    _real: null,
    beginFrame(isMoving = false) { if (this._real) this._real.beginFrame(isMoving); },
    endFrame() { if (this._real) this._real.endFrame(); },
    getMetrics() { return this._real ? this._real.getMetrics() : null; },
    resetTimer() { if (this._real) this._real.resetTimer(); },
    onContextLost() { if (this._real) this._real.onContextLost(); },
  };
  const initGpuTimer = () => {
    if (!gpuTimer._real && gl) {
      gpuTimer._real = createChainGpuTimer(gl, {
        everyNthMoving: 4,
        ringSize: 2,
        getDims: () => ({ w: glCanvas.width || 0, h: glCanvas.height || 0 }),
        getMeta: () => ({ dyeRes: lastSphereFaceSize || 0, shutTaps: lastBlurActive ? (lastBlurTaps || 0) : 0 }),
      });
    }
  };
  if (gl) initGpuTimer();

  function resetBlurMeta() {
    noteRest();
    lastBlurActive = false;
    lastBlurPasses = 0;
    lastBlurTaps = 0;
    lastBlurEffectiveTaps = 0;
    lastBlurJitter = false;
    lastBlurSteps = 0;
  }

  function resetDrewMeta(marksInTex = true) {
    lastDrewCones = lastDrewLines = lastDrewSegs = lastDrewIdeal = lastDrewOverlay = false;
    lastDrsScale = 1.0;
    lastMarksInTex = marksInTex;
  }

  function setBlurMetaFromInfo(info, fallbackPasses, fallbackTaps) {
    lastBlurActive = true;
    lastBlurPasses = info && info.passes ? info.passes : fallbackPasses;
    lastBlurJitter = !!(info && info.jitter);
    lastBlurTaps = info && info.taps ? info.taps : fallbackTaps;
    lastBlurEffectiveTaps = info && (info.effectiveTaps || info.effective) ? (info.effectiveTaps || info.effective) : lastBlurTaps;
    lastBlurSteps = info && info.steps > 0 ? info.steps : 1;
  }

  function clearAnchor() { sharpAnchorSlot = null; sharpAnchorMeta = null; }
  function clearRingAnchor() { ringAnchorMeta = null; }

  function ensureCanvasActive(wPx, hPx) {
    if (glCanvas.width !== wPx || glCanvas.height !== hPx) { glCanvas.width = wPx; glCanvas.height = hPx; }
    if (!active) { glCanvas.style.visibility = ''; active = true; }
  }

  let instBuf = new Float32Array(256 * 9), loInstBuf = new Float32Array(256 * 9), midInstBuf = new Float32Array(256 * 9), tinyInstBuf = new Float32Array(256 * 9);
  let coneBuf = new Float32Array(256 * CONE_FLOATS), funnelBuf = new Float32Array(64 * 16), lineBuf = new Float32Array(128 * LINE_FLOATS);
  let flatBuf = new Float32Array(24), weaveBuf = new Float32Array(256 * WEAVE_FLOATS), kagomeVtxBuf = new Float32Array(4096 * 3);
  const kagEnx = new Float64Array(200), kagEny = new Float64Array(200), kagCells = createKagomeCells();
  const kagCellPool = new Map(), tapsMatBuf = new Float32Array(FLOW_MAX_TAPS * 4);
  const planeJitStep = new Float64Array(4);   // (the plane pass's uJitStep, as fillPlaneTapMats leaves it)
  const polyCache = new Map(), fillPolyCache = new Map(), stripPool = [];
  let commaCache = new WeakMap(), dotBoundVbo = null, dotBoundOff = -1, lastCollarRef = null, lastKind = 'H';
  const _p3 = [0, 0, 0], _pA = [0, 0, 0], _pB = [0, 0, 0], sceneParams = {};

  function growBuf(cur, need, preserve, vbo, ctxKey) {
    if (need <= cur.length) return cur;
    let next = cur.length;
    while (next < need) next *= 2;
    const grown = new Float32Array(next);
    if (preserve) grown.set(cur);
    if (ctxKey) layerCtx[ctxKey] = grown;
    if (vbo) { gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, grown.byteLength, gl.DYNAMIC_DRAW); }
    return grown;
  }

  function ensureInstCap(count) {
    const need = count * 9;
    if (need <= instBuf.length) return;
    instBuf = growBuf(instBuf, need, false, instVbo, 'instBuf');
    loInstBuf = growBuf(loInstBuf, need, false, loInstVbo, 'loInstBuf');
    midInstBuf = growBuf(midInstBuf, need, false, midInstVbo, 'midInstBuf');
    tinyInstBuf = growBuf(tinyInstBuf, need, false, tinyInstVbo, 'tinyInstBuf');
  }
  const ensureWeaveCap = (count) => { weaveBuf = growBuf(weaveBuf, count * WEAVE_FLOATS, false, weaveInstVbo, 'weaveBuf'); };
  const ensureConeCap = (count) => { coneBuf = growBuf(coneBuf, count * CONE_FLOATS, false, coneVbo, 'coneBuf'); };
  const ensureFunnelCap = (count) => { funnelBuf = growBuf(funnelBuf, count * 16, false, funnelVbo, 'funnelBuf'); };
  const ensureLineCap = (count) => { lineBuf = growBuf(lineBuf, count * LINE_FLOATS, true, lineVbo, 'lineBuf'); };
  const ensureFlatCap = (floats) => { flatBuf = growBuf(flatBuf, floats, true, flatVbo, 'flatBuf'); };
  const ensureKagomeCap = (floats) => { kagomeVtxBuf = growBuf(kagomeVtxBuf, floats, false, kagomeVbo, 'kagomeVtxBuf'); };

  const layerCtx = {
    gl,
    instBuf, loInstBuf, midInstBuf, tinyInstBuf, coneBuf, funnelBuf, lineBuf, flatBuf, weaveBuf, kagomeVtxBuf,
    kagEnx, kagEny, kagCellPool, kagCells, _p3, _pA, _pB,
    _frame: {}, _sceneRes: { drewCones: false, drewLines: false, drewSegs: false, drewIdeal: false, leftToCanvas: false },
    _rimByF: [], _activeStrands: [], _fillStrands: [], _batches: [],
    _strandCounts: { tinyCount: 0, midCount: 0, loCount: 0, hiCount: 0 },
    setChartUniforms,
    ensureInstCap, ensureWeaveCap, ensureConeCap, ensureFunnelCap, ensureLineCap, ensureFlatCap, ensureKagomeCap,
    getPolyEntry, getFillPolyEntry, getCommaEntry,
    bindInstAttrib, bindDotInstAttrib, bindCommaInstAttrib,
    ribbonWmax: (poly, zWmax) => (poly.wmax || 11.0) * zWmax,
    strandWmaxPad: (poly, zWmax) => (poly.wmax || 11) * zWmax,
  };

  function syncLayerCtxResources() {
    Object.assign(layerCtx, {
      groundP, ribbonP, dotP, coneP, funnelP, funnelCuffP, cuspFillP, lineP, flatP, weaveP, commaP, kagomePolyP,
      emptyVao, instVbo, loInstVbo, midInstVbo, tinyInstVbo, coneVbo, coneVao, funnelVbo, funnelVao,
      lineVbo, lineVao, lineStripVao, flatVbo, flatVao, weaveInstVbo, weaveVao, kagomeVbo, kagomeVao,
      instBuf, loInstBuf, midInstBuf, tinyInstBuf, coneBuf, funnelBuf, lineBuf, flatBuf, weaveBuf, kagomeVtxBuf,
    });
  }

  function ensureChartSlot(arr, idx, w, h, withTmp = true, uploadSrgb = false, wantSharpSrgb = null) {
    const rw = Math.max(2, w | 0), rh = Math.max(2, h | 0), isUpload = !!uploadSrgb;
    const useSharpSrgb = wantSharpSrgb === null ? isUpload : !!wantSharpSrgb;
    let slot = arr[idx];
    if (!slot) {
      slot = {
        sharpFbo: isUpload ? null : gl.createFramebuffer(),
        tmpFbo: withTmp ? gl.createFramebuffer() : null,
        sharpTex: null, tmpTex: null, sharpSrgb: useSharpSrgb, tmpSrgb: false, w: 0, h: 0,
      };
      arr[idx] = slot;
    }
    if (slot.sharpTex && (!withTmp || slot.tmpTex) && slot.w === rw && slot.h === rh && slot.sharpSrgb === useSharpSrgb) return slot;
    if (slot.sharpTex) gl.deleteTexture(slot.sharpTex);
    if (slot.tmpTex) gl.deleteTexture(slot.tmpTex);
    slot.w = rw; slot.h = rh; slot.sharpSrgb = useSharpSrgb;
    slot.sharpTex = makeChartTex(rw, rh, useSharpSrgb);
    if (!isUpload) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, slot.sharpFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, slot.sharpTex, 0);
    }
    if (withTmp) {
      const useTmpSrgb = isSrgbFboSupported();
      slot.tmpTex = makeChartTex(rw, rh, useTmpSrgb);
      gl.bindFramebuffer(gl.FRAMEBUFFER, slot.tmpFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, slot.tmpTex, 0);
      slot.tmpSrgb = useTmpSrgb;
    } else {
      slot.tmpSrgb = false;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return slot;
  }

  function ensureDrsPools(wPx, hPx, dpr = poolDpr) {
    if (wPx < 2 || hPx < 2) return;
    if (lastPreparedW === wPx && lastPreparedH === hPx && lastPreparedDpr === dpr) return;
    lastPreparedW = wPx; lastPreparedH = hPx; lastPreparedDpr = dpr;
    clearAnchor();
    poolDpr = dpr;
    const maxSide = Math.max(1, wPx, hPx), blurCap = blurCapOf(wPx, hPx, dpr), tier0Cap = tier0BlurCapOf(wPx, hPx);
    blurScales = DRS_TIERS.map((_, i) => tierScaleOf(i, dpr, i === 0 ? tier0Cap : blurCap));
    sharpScales = DRS_TIERS.map((_, i) => tierScaleOf(i, dpr));
    if (flowBlur && flowBlur.prepareTiers) flowBlur.prepareTiers(wPx, hPx, blurScales, Math.round(tier0Cap * maxSide));
    const useSrgbSlot = isSrgbFboSupported();
    for (let i = 0; i < DRS_TIERS.length; i++) {
      const cap = i === 0 ? tier0Cap : blurCap;
      ensureChartSlot(chartSlots, i, Math.round(wPx * cap * blurScales[i]), Math.round(hPx * cap * blurScales[i]), true, false, useSrgbSlot);
      if (i > 0 && sharpScales[i] < 1) {
        ensureChartSlot(sharpDrsSlots, i, Math.round(wPx * sharpScales[i]), Math.round(hPx * sharpScales[i]), false, false, false);
      }
    }
  }

  const ensureChartTargets = (w, h) => (activeChartSlot = ensureChartSlot(chartSlots, 0, w, h, true, false, isSrgbFboSupported()));

  function clearFboTarget(fbo, w, h) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  function beginChartSharp(w, h, slot = null) {
    const s = slot || ensureChartTargets(w, h);
    activeChartSlot = s;
    chartSrcFlipped = false;
    clearFboTarget(s.sharpFbo, s.w, s.h);
    return s;
  }

  function captureRingAnchor(sourceCanvas, key, tx, patScale = 1.0) {
    if (!ensureReady() || lost || !sourceCanvas || !sourceCanvas.width || !sourceCanvas.height || !key) return false;
    const sw = Math.max(2, sourceCanvas.width | 0), sh = Math.max(2, sourceCanvas.height | 0);
    const s = ensureChartSlot(ringAnchorSlots, 0, sw, sh, true, true);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, s.sharpTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.bindTexture(gl.TEXTURE_2D, null);
    ringAnchorMeta = { key, tx: Number(tx) || 0, patScale: Number(patScale) > 0 ? Number(patScale) : 1.0 };
    return true;
  }

  function uploadChartCanvas(sourceCanvas) {
    if (!sourceCanvas || !sourceCanvas.width || !sourceCanvas.height) return false;
    const sw = Math.max(2, sourceCanvas.width | 0), sh = Math.max(2, sourceCanvas.height | 0);
    let idx = chartUploadSlots.findIndex((s) => s && s.w === sw && s.h === sh);
    if (idx < 0) idx = chartUploadSlots.length < 4 ? chartUploadSlots.length : 0;
    const s = ensureChartSlot(chartUploadSlots, idx, sw, sh, true, true);
    activeChartSlot = s;
    chartSrcFlipped = true;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, s.sharpTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    return true;
  }

  let jitTurn = 0;
  // Each pass of a steady slide reads the very same displacements at every
  // frame. Keep both lists, independent of the picture, never a prior pose.
  const hypTaps = [0, 1].map(() => ({ values: new Float32Array(tapsMatBuf.length) }));
  let preparedTaps = 0;
  // A pass's taps stand at tau0 + (j + phase) * (tau1 - tau0) / taps: in the middle of their parts of the span
  // (phase 0.5), or at their starts (phase 0: the first of two passes, runPlannedBlur). A jittered pass lays them at
  // the starts and each pixel moves on by its own part of a part, in the shader.
  function fillHypTapMats(X, tau0, tau1, taps, jit, isUhp, cosA, sinA, reprojPsu = null, phase = 0.5) {
    const dt = (tau1 - tau0) / taps, off = jit ? 0 : phase;
    const slot = hypTaps[phase === 0 ? 0 : 1];
    // A reprojected frame also needs its particular anchor, so use scratch
    // space for those. For the ordinary shutter the generator and times
    // determine the transforms completely (also the pole in the half-plane).
    if (!reprojPsu && slot.k === X.k && slot.br === X.br && slot.bi === X.bi &&
        slot.tau0 === tau0 && slot.tau1 === tau1 && slot.taps === taps && slot.off === off &&
        slot.isUhp === isUhp && (!isUhp || (slot.cosA === cosA && slot.sinA === sinA))) {
      preparedTaps += taps;
      return slot.values;
    }
    const out = reprojPsu ? tapsMatBuf : slot.values;
    for (let j = 0; j < taps; j++) {
      const tau = tau0 + (j + off) * dt;
      let m = isUhp ? uhpMob4(X, tau, cosA, sinA) : genExp4(X, tau);
      if (!isUhp && reprojPsu) m = psuMul4(reprojPsu, m);
      const o = j * 4;
      out[o] = m[0]; out[o + 1] = m[1]; out[o + 2] = m[2]; out[o + 3] = m[3];
    }
    if (!reprojPsu) Object.assign(slot, { k: X.k, br: X.br, bi: X.bi, tau0, tau1, taps, off, isUhp, cosA, sinA });
    return out;
  }

  function beginBlurPass(progObj, srcTex, dstFbo, dstW, dstH, { G, gW, gH, srcFlipY, srcLinear, dstLinear, scissor1x1, phase = 0.5 }) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, dstFbo);
    gl.viewport(0, 0, dstW, dstH);
    if (scissor1x1) { gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, 1, 1); }
    else gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(progObj.prog);
    gl.bindVertexArray(emptyVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    const u = progObj.u;
    gl.uniform1i(u.uSrc, 0);
    gl.uniform1f(u.uSrcFlipY, srcFlipY ? 1.0 : 0.0);
    if (u.uSrcLinear !== undefined && u.uSrcLinear !== null) gl.uniform1f(u.uSrcLinear, srcLinear ? 1.0 : 0.0);
    if (u.uDstLinear !== undefined && u.uDstLinear !== null) gl.uniform1f(u.uDstLinear, dstLinear ? 1.0 : 0.0);
    if (u.uTapPhase !== undefined && u.uTapPhase !== null) gl.uniform1f(u.uTapPhase, phase);
    gl.uniform2f(u.uCssSize, gW, gH);
    gl.uniform2f(u.uDstInv, 1 / dstW, 1 / dstH);
    return u;
  }

  // What the chart's and the fast disc's blur passes set alike after beginBlurPass, in the order they set it: the rim,
  // the device pixels, the chart (the chart pass's program alone has uChart: chartId is null for the fast disc's),
  // the picture's rectangle and the source's.
  function setDiscBlurUniforms(u, chartId, G, gH, dstFbo, dpr, srcRect) {
    if (u.uApplyRim !== undefined && u.uApplyRim !== null) gl.uniform1f(u.uApplyRim, dstFbo === null ? 1.0 : 0.0);
    if (u.uDpr !== undefined && u.uDpr !== null) gl.uniform1f(u.uDpr, dpr);
    if (chartId !== null) gl.uniform1i(u.uChart, chartId);
    gl.uniform4f(u.uRect, G.cx, gH - G.cy, G.Rpx, 0);
    if (u.uSrcRect !== undefined && u.uSrcRect !== null) {
      gl.uniform4f(u.uSrcRect, srcRect ? srcRect[0] : 0, srcRect ? srcRect[1] : 0, srcRect ? srcRect[2] : 0, srcRect ? srcRect[3] : 0);
    }
  }

  function runChartBlurPass(srcTex, dstFbo, dstW, dstH, opts) {
    const { G, gW, gH, motion, tau0, tau1, taps, srcFlipY, srcLinear = 0, dstLinear = 0, dpr = poolDpr, jit = false, reprojPsu = null, srcRect = null, scissor1x1 = false, phase = 0.5 } = opts;
    const u = beginBlurPass(flowChartP, srcTex, dstFbo, dstW, dstH, { G, gW, gH, srcFlipY, srcLinear, dstLinear, scissor1x1, phase });
    setDiscBlurUniforms(u, G.chartId, G, gH, dstFbo, dpr, srcRect);
    gl.uniform4f(u.uUhp, gH - G.y0, G.S, G.cosA, G.sinA);
    bindRadialUniform(gl, u, G);
    if (!motion && reprojPsu) {
      gl.uniform4f(u.uLabGen, 0, 0, 0, 0);
      gl.uniform2f(u.uLabSpan, 0, 0);
      gl.uniform4f(u.uLabGate, 0, 0, 1 / 60, G.Rpx);
      gl.uniform1i(u.uTaps, 1);
      if (u.uJit) gl.uniform2f(u.uJit, 0, 0);
      if (u.uFast !== undefined && u.uFast !== null) gl.uniform1i(u.uFast, 1);
      if (u.uZoomSpan) gl.uniform2f(u.uZoomSpan, 0, 0);
      tapsMatBuf.set(reprojPsu, 0);
      gl.uniform4fv(u.uTapsMat, tapsMatBuf);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return;
    }
    const X = motion.X, gate = motion.gate > 0 ? motion.gate : 0;
    gl.uniform4f(u.uLabGen, X.k || 0, X.br || 0, X.bi || 0, genDelta(X));
    gl.uniform2f(u.uLabSpan, tau0, tau1);
    if (u.uZoomSpan) gl.uniform2f(u.uZoomSpan, opts.z0 || 0, opts.z1 || 0);
    gl.uniform4f(u.uLabGate, gate, gate > 0 ? 2 * gate : 0, motion.frameT || (1 / 60), G.Rpx);
    gl.uniform1i(u.uTaps, taps);
    if (u.uJit) { if (jit) jitTurn = (jitTurn + 1) & 63; gl.uniform2f(u.uJit, jit ? 1 : 0, jit ? jitTurn : 0); }
    const useFast = gate <= 0 && u.uFast !== undefined && u.uTapsMat;
    if (u.uFast !== undefined && u.uFast !== null) gl.uniform1i(u.uFast, useFast ? 1 : 0);
    if (useFast) {
      gl.uniform4fv(u.uTapsMat, fillHypTapMats(X, tau0, tau1, taps, jit, G.chartId === 1 || G.chartId === BAND_ID, G.cosA, G.sinA, reprojPsu, phase));
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function runFastDiscBlurPass(srcTex, dstFbo, dstW, dstH, opts) {
    const { G, gW, gH, motion, tau0, tau1, taps, srcFlipY, srcLinear = 0, dstLinear = 0, dpr = poolDpr, jit = false, reprojPsu = null, srcRect = null, scissor1x1 = false, phase = 0.5 } = opts;
    const u = beginBlurPass(flowDiscFastP, srcTex, dstFbo, dstW, dstH, { G, gW, gH, srcFlipY, srcLinear, dstLinear, scissor1x1, phase });
    setDiscBlurUniforms(u, null, G, gH, dstFbo, dpr, srcRect);
    if (!motion && reprojPsu) {
      gl.uniform4f(u.uLabGen, 0, 0, 0, 0);
      gl.uniform2f(u.uLabSpan, 0, 0);
      if (u.uZoomSpan) gl.uniform2f(u.uZoomSpan, 0, 0);
      gl.uniform1i(u.uTaps, 1);
      gl.uniform2f(u.uJit, 0, 0);
      tapsMatBuf.set(reprojPsu, 0);
      gl.uniform4fv(u.uTapsMat, tapsMatBuf);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return;
    }
    const X = motion.X;
    gl.uniform4f(u.uLabGen, X.k || 0, X.br || 0, X.bi || 0, genDelta(X));
    gl.uniform2f(u.uLabSpan, tau0, tau1);
    if (u.uZoomSpan) gl.uniform2f(u.uZoomSpan, opts.z0 || 0, opts.z1 || 0);
    gl.uniform1i(u.uTaps, taps);
    if (jit) jitTurn = (jitTurn + 1) & 63;
    gl.uniform2f(u.uJit, jit ? 1 : 0, jit ? jitTurn : 0);
    gl.uniform4fv(u.uTapsMat, fillHypTapMats(X, tau0, tau1, taps, jit, false, 1, 0, reprojPsu, phase));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function runFastPlaneBlurPass(srcTex, dstFbo, dstW, dstH, opts) {
    const { G, gW, gH, scalePx, motion, tau0, tau1, taps, srcFlipY, srcLinear = 0, dstLinear = 0, jit = false, scissor1x1 = false, phase = 0.5 } = opts;
    const u = beginBlurPass(flowPlaneFastP, srcTex, dstFbo, dstW, dstH, { G, gW, gH, srcFlipY, srcLinear, dstLinear, scissor1x1 });
    const lat = motion.lattice, latMode = lat ? (lat.mode || 0) : 0;
    gl.uniform4f(u.uRect, G.cx, gH - G.cy, scalePx, latMode);
    if (lat && latMode > 0) {
      gl.uniform4f(u.uLatE, lat.e1[0], lat.e1[1], lat.e2 ? lat.e2[0] : 0, lat.e2 ? lat.e2[1] : 0);
      gl.uniform4f(u.uLatInv, lat.inv ? lat.inv[0] : 0, lat.inv ? lat.inv[1] : 0, lat.inv ? lat.inv[2] : 0, lat.inv ? lat.inv[3] : 0);
    } else {
      gl.uniform4f(u.uLatE, 0, 0, 0, 0);
      gl.uniform4f(u.uLatInv, 0, 0, 0, 0);
    }
    gl.uniform1i(u.uTaps, taps);
    if (jit) jitTurn = (jitTurn + 1) & 63;
    gl.uniform2f(u.uJit, jit ? 1 : 0, jit ? jitTurn : 0);
    const pureTrans = fillPlaneTapMats(tapsMatBuf, planeJitStep, motion.X, tau0, tau1, taps, jit ? 0 : phase, scalePx, opts.z0 || 0, opts.z1 || 0, opts.baseTheta || 0);
    gl.uniform1i(u.uPureTrans, pureTrans ? 1 : 0);
    gl.uniform4f(u.uJitStep, planeJitStep[0], planeJitStep[1], planeJitStep[2], planeJitStep[3]);
    gl.uniform4fv(u.uTapsMat, tapsMatBuf);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // The flat pattern's shutter on the projective chart and on Riemann's sphere (e-chart-motion.js; FLOW_ECHART_FS).
  // Made when a frame first asks for it, apart from the batch of initResources, so that a device that refuses it loses
  // this shutter alone: those frames are then drawn sharp, as all of them were before.
  function ensureEChartProg() {
    if (flowEChartP === false) return false;
    if (!flowEChartP) {
      try {
        [flowEChartP] = compileProgramBatch(gl, [[FLOW_CHART_VS, FLOW_ECHART_FS]]);
      } catch {
        flowEChartP = false;
      }
    }
    return flowEChartP;
  }

  // `echart`: { id (1 projective, 2 Riemann), cx, cy, Rpx (CSS px, y down), param (projR or stereoR), riemannView,
  // scaleE }, from domain-gl.js; the motion's sphere turn is `motion.omega` (page-loop.js, buildFrameMotion), its
  // lattice in CSS px of the plane chart's scale (scaleE), which this pass takes back to plane units.
  function runEChartBlurPass(srcTex, dstFbo, dstW, dstH, opts) {
    const { G, gW, gH, motion, echart, tau0, tau1, taps, srcFlipY, srcLinear = 0, dstLinear = 0, srcTransparent = 0, jit = false, scissor1x1 = false, phase = 0.5 } = opts;
    const u = beginBlurPass(flowEChartP, srcTex, dstFbo, dstW, dstH, { G, gW, gH, srcFlipY, srcLinear, dstLinear, scissor1x1, phase });
    if (u.uSrcTransparent !== undefined && u.uSrcTransparent !== null) gl.uniform1f(u.uSrcTransparent, srcTransparent ? 1.0 : 0.0);
    const X = motion.X || {}, om = echart.id === 2 ? motion.omega : null;
    const rate = om && om.radPerSec > 0 ? om.radPerSec : 0;
    const R = echart.riemannView || ID3;
    gl.uniform4f(u.uRect, echart.cx, gH - echart.cy, echart.Rpx, echart.id);
    gl.uniform4f(u.uEGen, 2 * (X.k || 0), X.br || 0, X.bi || 0, echart.param);
    gl.uniform4f(u.uOmega, rate ? om.wx / rate : 0, rate ? om.wy / rate : 0, rate ? om.wz / rate : 1, rate);
    const z0 = opts.z0 || 0, z1 = opts.z1 || 0;
    gl.uniform4f(u.uSpan, tau0, (tau1 - tau0) / taps, z0, (z1 - z0) / taps);
    echartMat.set(R);   // (row-major R read as column-major: the shader's matrix is R^T, q = uRiemannT * p, as domain-gl.js's)
    gl.uniformMatrix3fv(u.uRiemannT, false, echartMat);
    const lat = motion.lattice, k = 1 / (echart.scaleE > 0 ? echart.scaleE : 1);
    const uc = [(0.5 * gW - echart.cx) / echart.Rpx, -(0.5 * gH - echart.cy) / echart.Rpx], r2 = uc[0] * uc[0] + uc[1] * uc[1];
    const wc = r2 < 1 ? chartPlanePoint(echart.id, [uc[0], uc[1], Math.sqrt(1 - r2)], echart.param, R) : null;
    const mode = lat && lat.mode > 0 && wc ? lat.mode : 0;
    if (mode > 0) {
      gl.uniform4f(u.uLatE, lat.e1[0] * k, lat.e1[1] * k, lat.e2 ? lat.e2[0] * k : 0, lat.e2 ? lat.e2[1] * k : 0);
      gl.uniform4f(u.uLatInv, lat.inv ? lat.inv[0] / k : 0, lat.inv ? lat.inv[1] / k : 0, lat.inv ? lat.inv[2] / k : 0, lat.inv ? lat.inv[3] / k : 0);
    } else {
      gl.uniform4f(u.uLatE, 0, 0, 0, 0);
      gl.uniform4f(u.uLatInv, 0, 0, 0, 0);
    }
    gl.uniform4f(u.uLatMode, mode, wc ? wc[0] : 0, wc ? wc[1] : 0, 0);
    gl.uniform1i(u.uTaps, taps);
    if (jit) jitTurn = (jitTurn + 1) & 63;
    gl.uniform2f(u.uJit, jit ? 1 : 0, jit ? jitTurn : 0);
    gl.uniform1f(u.uDpr, dstW / Math.max(1, gW));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  const isTouchDevice = (typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches)
    || (typeof navigator !== 'undefined' && (navigator.maxTouchPoints | 0) > 0 && typeof window !== 'undefined' && !window.matchMedia?.('(pointer: fine)').matches);

  // (`spanPx`: the picture's shorter side, CSS px, by which the soft end's two sizes go: exposure.js)
  const blurPlanFor = (motion, travelPx, spanPx) => {
    const plan = resolveBlurPlan(motion, travelPx, {
      kTaps: knob('chain.blurTaps') || 12,
      kPasses: knob('chain.blurPasses') || 2,
      adaptive: travelPx > 0,
      allowTent: true,
      isTouch: isTouchDevice,
      prevStepPx: stepBefore(motion),
      spanPx,
    });
    stepBeforePx = plan.stepPx > 0 ? plan.stepPx : 0;
    stepBeforeAt = clockMs();
    return plan;
  };

  // The frame's exposure as planned (chain-gl-geom.js, "the exposure of a moving frame"): the picture as it stood at
  // each of the plan's moments on the way from the frame before (tau = span) to this one (tau = 0), averaged in
  // linear light. A zoom made over the same step (`motion.zoomLog`) goes the same way, in proportion: all of it, or
  // the part of the step a shutter of less than a frame covers.
  //
  // Two passes: the first lays a moment at the start of each of taps1 equal parts of the span, the second fills one
  // part with taps2 more, so the taps1 * taps2 moments stand at equal distances over the span and over no more:
  // (i + (j + 1/2) / taps2) * span / taps1. (Until Sat 12 Dec 2026 both passes lay over the whole of a frame: a tent
  // over two frames, whose moments stand in bunches a pass's pitch apart, single at its ends.)
  //
  // A fast frame's soft end (`plan.soft` parts more, chain-gl-geom.js): the second pass lies across 1 + soft parts,
  // further back along the same map. The step's box is averaged once more over soft / taps1 of a step: a trapezoid,
  // a tent of two steps when soft is taps1, and still nothing ahead of the pose.
  function runPlannedBlur(runPass, srcTex, dstFbo, dstW, dstH, tmp, baseArgs, plan) {
    const { srcFlipY, srcLinear, dstLinear, reprojPsu, srcRect, motion } = baseArgs;
    const T = plan.span;
    const stepPart = motion && motion.step > 1e-6 ? Math.min(1, T / motion.step) : 1;
    const zLog = ((motion && Number.isFinite(motion.zoomLog)) ? motion.zoomLog : 0) * stepPart;
    if (plan.passes === 1) {
      runPass(srcTex, dstFbo, dstW, dstH, {
        ...baseArgs, tau0: 0, tau1: T, z0: 0, z1: zLog, taps: plan.taps1, jit: plan.jitter, phase: 0.5,
      });
      return { passes: 1, taps: plan.taps1, effective: plan.taps1, jitter: plan.jitter, span: T, moments: plan.taps1, steps: 1 };
    }
    const n1 = plan.taps1, n2 = plan.taps2, parts = 1 + (plan.soft > 0 ? plan.soft : 0);
    runPass(srcTex, tmp.fbo, tmp.w, tmp.h, {
      ...baseArgs, tau0: 0, tau1: T, z0: 0, z1: zLog, taps: n1, phase: 0,
      srcFlipY, srcLinear, dstLinear: tmp.srgb ? 1 : 0, jit: false, reprojPsu, srcRect,
    });
    runPass(tmp.tex, dstFbo, dstW, dstH, {
      ...baseArgs, tau0: 0, tau1: parts * T / n1, z0: 0, z1: parts * zLog / n1, taps: n2, phase: 0.5,
      srcFlipY: 0, srcLinear: tmp.srgb ? 1 : 0, dstLinear, jit: false, reprojPsu: null, srcRect: null, baseTheta: 0,
    });
    return {
      passes: 2, taps: Math.max(n1, n2), effective: parts > 1 ? plan.effective : n1 * n2, jitter: false, span: T,
      moments: n1 * n2, steps: parts > 1 ? plan.steps : 1,
    };
  }

  // The planned blur (runPlannedBlur) of the sharp picture in the active slot onto the screen, by the pass runPass:
  // the chart's, the fast disc's or the plane's. The picture is made linear first when it is not.
  function applyPlannedBlur(runPass, { G, gW, gH, scalePx, dstW, dstH, dpr = poolDpr, motion, travelPx = 0, reprojPsu = null, srcRect = null, baseTheta = 0 }) {
    const s = activeChartSlot || chartSlots[0];
    if (!s || !s.sharpTex || !s.tmpTex || !motion || !(motion.open > 0)) return false;
    const plan = blurPlanFor(motion, travelPx, Math.min(gW, gH));
    const linTex = !s.sharpSrgb ? linearizeTex(s.sharpTex, s.w, s.h) : null;
    const srcTex = linTex || s.sharpTex, srcLinear = linTex || s.sharpSrgb ? 1 : 0;
    const res = runPlannedBlur(
      runPass, srcTex, null, dstW, dstH,
      { fbo: s.tmpFbo, tex: s.tmpTex, w: s.w, h: s.h, srgb: s.tmpSrgb },
      { G, gW, gH, scalePx, motion, srcFlipY: chartSrcFlipped ? 1 : 0, srcLinear, dstLinear: 0, dpr, reprojPsu, srcRect, baseTheta },
      plan,
    );
    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return res;
  }

  function applyChartBlur(a) {
    return flowChartP ? applyPlannedBlur(runChartBlurPass, a) : false;
  }

  function applyFastBlur(a) {
    if (!a.isEuclid && a.G.chartId !== 0) return applyChartBlur(a);
    return applyPlannedBlur(a.isEuclid ? runFastPlaneBlurPass : runFastDiscBlurPass, a);
  }

  function setChartUniforms(u, G, isEuclid = false) {
    if (u.uChart !== undefined && u.uChart !== null) gl.uniform1i(u.uChart, isEuclid ? 3 : G.chartId);
    if (u.uUhp !== undefined && u.uUhp !== null) gl.uniform4f(u.uUhp, G.y0, G.S, G.cosA, G.sinA);
    bindDeepUniforms(gl, u, isEuclid ? null : G);
    bindRadialUniform(gl, u, isEuclid ? null : G);
  }

  function makeStripVao(segs, data) {
    for (let i = 0; i <= segs; i++) {
      const uVal = -1 + (2 * i) / segs;
      data[4 * i] = uVal; data[4 * i + 1] = -1; data[4 * i + 2] = uVal; data[4 * i + 3] = 1;
    }
    return createGlBuffer(gl, gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  }

  function bindInstFloats(vao, quadVbo, instBufObj, locCount, strideBytes, divisorLocStart = 1) {
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, instBufObj);
    for (let k = 0; k < locCount; k++) {
      gl.enableVertexAttribArray(divisorLocStart + k);
      gl.vertexAttribPointer(divisorLocStart + k, 4, gl.FLOAT, false, strideBytes, k * 16);
      gl.vertexAttribDivisor(divisorLocStart + k, 1);
    }
  }

  const CORE_PROGRAM_SPECS = [
    [GROUND_VS, GROUND_FS], [RIBBON_VS, RIBBON_FS], [DOT_VS, DOT_FS], [CONE_VS, CONE_FS],
    [FUNNEL_VS, FUNNEL_FS], [FUNNEL_VS, FUNNEL_CUFF_FS], [CUSP_FILL_VS, CUSP_FILL_FS], [LINE_VS, LINE_FS], [FLAT_VS, FLAT_FS],
    [WEAVE_VS, WEAVE_FS], [COMMA_VS, COMMA_FS], [KAGOME_POLY_VS, KAGOME_POLY_FS],
    [FLOW_CHART_VS, FLOW_CHART_FS], [FLOW_CHART_VS, FLOW_DISC_FAST_FS], [FLOW_CHART_VS, FLOW_PLANE_FAST_FS],
  ];

  function ensureFlowBlur() {
    if (!flowBlur && gl && !lost) {
      flowBlur = createFlowBlurPass(gl);
    }
    return flowBlur;
  }

  function assignCorePrograms(compiled) {
    [
      groundP, ribbonP, dotP, coneP, funnelP, funnelCuffP, cuspFillP, lineP, flatP,
      weaveP, commaP, kagomePolyP, flowChartP, flowDiscFastP, flowPlaneFastP,
    ] = compiled;
    syncLayerCtxResources();
  }

  function initResources() {
    cancelAsyncJobs();
    bandFieldP = bandDotP = lineFieldP = null;
    groundP = ribbonP = dotP = coneP = funnelP = funnelCuffP = cuspFillP = lineP = flatP = null;
    weaveP = commaP = kagomePolyP = flowChartP = flowDiscFastP = flowPlaneFastP = null;

    emptyVao = gl.createVertexArray();
    instVbo = createGlBuffer(gl, gl.ARRAY_BUFFER, instBuf.byteLength);
    loInstVbo = createGlBuffer(gl, gl.ARRAY_BUFFER, loInstBuf.byteLength);
    midInstVbo = createGlBuffer(gl, gl.ARRAY_BUFFER, midInstBuf.byteLength);
    tinyInstVbo = createGlBuffer(gl, gl.ARRAY_BUFFER, tinyInstBuf.byteLength);

    dotVao = gl.createVertexArray();
    gl.bindVertexArray(dotVao);
    dotVbo = createGlBuffer(gl, gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
    for (let k = 0; k < 3; k++) {
      gl.enableVertexAttribArray(1 + k);
      gl.vertexAttribPointer(1 + k, 3, gl.FLOAT, false, 36, k * 12);
      gl.vertexAttribDivisor(1 + k, 1);
    }
    dotBoundVbo = instVbo; dotBoundOff = 0;

    coneVao = gl.createVertexArray();
    coneVbo = createGlBuffer(gl, gl.ARRAY_BUFFER, coneBuf.byteLength);
    bindInstFloats(coneVao, dotVbo, coneVbo, 3, CONE_FLOATS * 4);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 2, gl.FLOAT, false, CONE_FLOATS * 4, 48);
    gl.vertexAttribDivisor(4, 1);

    funnelVao = gl.createVertexArray();
    funnelVbo = createGlBuffer(gl, gl.ARRAY_BUFFER, funnelBuf.byteLength);
    bindInstFloats(funnelVao, dotVbo, funnelVbo, 4, 64);

    lineVao = gl.createVertexArray();
    lineVbo = createGlBuffer(gl, gl.ARRAY_BUFFER, lineBuf.byteLength);
    bindInstFloats(lineVao, dotVbo, lineVbo, 6, LINE_FLOATS * 4);
    gl.enableVertexAttribArray(7);
    gl.vertexAttribPointer(7, 2, gl.FLOAT, false, LINE_FLOATS * 4, 96);
    gl.vertexAttribDivisor(7, 1);

    lineStripVbo = makeStripVao(LINE_STRIP_SEGS, new Float32Array(LINE_STRIP_VERTS * 2));
    lineStripVao = gl.createVertexArray();
    bindInstFloats(lineStripVao, lineStripVbo, lineVbo, 6, LINE_FLOATS * 4);
    gl.enableVertexAttribArray(7);
    gl.vertexAttribPointer(7, 2, gl.FLOAT, false, LINE_FLOATS * 4, 96);
    gl.vertexAttribDivisor(7, 1);

    weaveStripVbo = makeStripVao(WEAVE_SEGS, new Float32Array(WEAVE_VERTS * 2));
    weaveInstVbo = createGlBuffer(gl, gl.ARRAY_BUFFER, weaveBuf.byteLength);
    weaveVao = gl.createVertexArray();
    bindInstFloats(weaveVao, weaveStripVbo, weaveInstVbo, 2, WEAVE_FLOATS * 4);

    flatVao = gl.createVertexArray();
    gl.bindVertexArray(flatVao);
    flatVbo = createGlBuffer(gl, gl.ARRAY_BUFFER, flatBuf.byteLength);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);

    kagomeVao = gl.createVertexArray();
    gl.bindVertexArray(kagomeVao);
    kagomeVbo = createGlBuffer(gl, gl.ARRAY_BUFFER, kagomeVtxBuf.byteLength);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 12, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 12, 8);
    gl.bindVertexArray(null);

    flowBlur = null;
    if (spherePass) { try { spherePass.dispose(); } catch {} spherePass = null; }
    lastSphereArgs = null;
    meshCopy = null;
    flowEChartP = null;
    chartSlots.length = meshSlots.length = chartUploadSlots.length = sharpDrsSlots.length = ringAnchorSlots.length = 0;
    activeChartSlot = null; chartSrcFlipped = false; clearAnchor(); clearRingAnchor();
    lastPreparedW = lastPreparedH = 0;
    commaCache = new WeakMap();
    if (externalTmpSlot) {
      safeDel('deleteTexture', externalTmpSlot.tex);
      safeDel('deleteFramebuffer', externalTmpSlot.fbo);
      externalTmpSlot = null;
    }
    srgbFboCap = null;
    isSrgbFboSupported();
    polyCache.clear(); fillPolyCache.clear(); stripPool.length = 0;
    lastCollarRef = null; lastKind = 'H';
    resetBlurMeta();
    resetDrewMeta(true);

    if (asyncCompile) {
      ready = false;
      compileJob = shaderCompile.compileBatchAsync(gl, CORE_PROGRAM_SPECS, {
        label: 'Compiling pattern shaders',
        priority: 1,
        isCancelled: () => lost || !gl,
        onDone(compiled) {
          compileJob = null;
          if (lost || !gl) return;
          assignCorePrograms(compiled);
          warmJob = shaderCompile.runSlicedAsync([() => prewarmPrograms()], {
            sliceMs: 6,
            isCancelled: () => lost || !gl,
            onDone() {
              warmJob = null;
              if (lost || !gl) return;
              ready = true;
              if (onShadersReady) onShadersReady();
            },
            onCancel() {
              warmJob = null;
            },
          });
        },
        onError() {
          compileJob = null;
          ready = false;
        },
        onCancel() {
          compileJob = null;
        },
      });
      return;
    }

    assignCorePrograms(compileProgramBatch(gl, CORE_PROGRAM_SPECS));
    prewarmPrograms();
    ready = true;
  }

  function prewarmPrograms() {
    // prepare2DTargets can run while shaders compile. Resizing its tier 0
    // here would leave the display-size cache pointing at a 2×2 texture.
    const slot = ensureChartSlot([], 0, 2, 2, true, false, isSrgbFboSupported());
    try {
      drawWarmPrograms(slot);
    } finally {
      gl.disable(gl.SCISSOR_TEST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindVertexArray(null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      safeDel('deleteFramebuffer', slot.sharpFbo);
      safeDel('deleteFramebuffer', slot.tmpFbo);
      safeDel('deleteTexture', slot.sharpTex);
      safeDel('deleteTexture', slot.tmpTex);
    }
  }

  function drawWarmPrograms(warmSlot) {
    const warmG = chartGeom('disc', 2, 2, 0);
    const setWarmCommon = (u) => {
      gl.uniform2f(u.uSize, 2, 2);
      gl.uniform2f(u.uCenter, 1, 1);
      gl.uniform1f(u.uRpx, 1);
      gl.uniform1f(u.uDpr, 1);
      setChartUniforms(u, warmG);
    };
    const drawWarmGround = () => {
      gl.disable(gl.BLEND);
      gl.useProgram(groundP.prog);
      gl.bindVertexArray(emptyVao);
      setWarmCommon(groundP.u);
      gl.uniform2f(groundP.u.uInvPxScale, 1, 1);
      if (groundP.u.uOpaqueRim !== undefined && groundP.u.uOpaqueRim !== null) gl.uniform1f(groundP.u.uOpaqueRim, 0);
      gl.uniform3f(groundP.u.uGround, 0.05, 0.07, 0.07);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    clearFboTarget(warmSlot.sharpFbo, 2, 2);
    drawWarmGround();

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    flatBuf[0] = 0; flatBuf[1] = 0; flatBuf[2] = 2; flatBuf[3] = 0; flatBuf[4] = 1; flatBuf[5] = 2;
    gl.bindBuffer(gl.ARRAY_BUFFER, flatVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, flatBuf.subarray(0, 6));
    gl.useProgram(flatP.prog);
    gl.bindVertexArray(flatVao);
    gl.uniform2f(flatP.u.uSize, 2, 2);
    gl.uniform4f(flatP.u.uColor, 0, 0.4, 0.7, 0.1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    funnelBuf.set([1, 0, 0, 1, 0.5, 0.5, 0.5, 0.1, 1, 0.42, 0, 0, 0.5, 0.5, 0.5, 0.1]);
    gl.bindBuffer(gl.ARRAY_BUFFER, funnelVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, funnelBuf.subarray(0, 16));
    gl.bindVertexArray(funnelVao);
    for (const progObj of [funnelP, funnelCuffP, cuspFillP]) {
      gl.useProgram(progObj.prog);
      setWarmCommon(progObj.u);
      if (progObj.u.uHiCol) gl.uniform4f(progObj.u.uHiCol, 1, 0.8, 0, 0.95);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1);
    }

    instBuf.set([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, instBuf.subarray(0, 9));

    const warmStrip = createStripVao([[0, 0, 1], [0.02, 0, 1], [0, 0.02, 1]]);
    gl.useProgram(ribbonP.prog);
    bindInstAttrib(warmStrip, instVbo, 0);
    for (const [progObj, isDot] of [[ribbonP, false], [dotP, true]]) {
      gl.useProgram(progObj.prog);
      if (isDot) bindDotInstAttrib(instVbo, 0);
      setWarmCommon(progObj.u);
      gl.uniform1f(progObj.u.uRib2, 0.15);
      gl.uniform1f(progObj.u.uWmax, 11);
      if (progObj.u.uFadeZ) gl.uniform2f(progObj.u.uFadeZ, 0, 0);
      if (isDot) gl.uniform3f(progObj.u.uPt, 0, 0, 1);
      else if (progObj.u.uCenterPt) gl.uniform3f(progObj.u.uCenterPt, 0, 0, 1);
      gl.uniform2f(progObj.u.uPass, 0, 0);
      if (progObj.u.uThin) gl.uniform1f(progObj.u.uThin, 0);
      gl.uniform4f(progObj.u.uColor, 0, 0.4, 0.7, 1);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, isDot ? 4 : warmStrip.vertCount, 1);
    }
    recycleStrip(warmStrip);

    const warmCommaMesh = buildCommaMeshData([[[0, 0, 1], [0.02, 0, 1], [0, 0.02, 1]]], ID3, true, false);
    if (warmCommaMesh.vertCount > 0) {
      const warmCommaSlot = createCommaMeshVao(warmCommaMesh.data, warmCommaMesh.vertCount);
      gl.useProgram(commaP.prog);
      setWarmCommon(commaP.u);
      gl.uniform4f(commaP.u.uColor, 0, 0.4, 0.7, 1);
      bindCommaInstAttrib(warmCommaSlot, instVbo, 0);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, warmCommaSlot.vertCount, 1);
      gl.deleteVertexArray(warmCommaSlot.vao);
      gl.deleteBuffer(warmCommaSlot.vbo);
    }

    coneBuf.fill(0, 0, CONE_FLOATS);
    coneBuf[0] = 1; coneBuf[1] = 1; coneBuf[2] = 2; coneBuf[3] = 0.5;
    coneBuf[4] = coneBuf[5] = coneBuf[6] = 0.5; coneBuf[7] = 1;
    coneBuf[8] = coneBuf[9] = coneBuf[10] = 0.1; coneBuf[11] = 1; coneBuf[12] = 3;
    gl.bindBuffer(gl.ARRAY_BUFFER, coneVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, coneBuf.subarray(0, CONE_FLOATS));
    gl.useProgram(coneP.prog);
    gl.bindVertexArray(coneVao);
    setWarmCommon(coneP.u);
    if (coneP.u.uClipRim) gl.uniform1f(coneP.u.uClipRim, 1);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1);

    lineBuf.fill(0, 0, LINE_FLOATS);
    lineBuf[0] = 1; lineBuf[3] = 0.65; lineBuf[6] = 2; lineBuf[7] = 2;
    lineBuf[8] = lineBuf[9] = lineBuf[10] = lineBuf[11] = 0.5; lineBuf[15] = 1;
    gl.bindBuffer(gl.ARRAY_BUFFER, lineVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, lineBuf.subarray(0, LINE_FLOATS));
    gl.useProgram(lineP.prog);
    gl.bindVertexArray(lineStripVao);
    setWarmCommon(lineP.u);
    if (lineP.u.uArcStrip) gl.uniform1f(lineP.u.uArcStrip, 1.0);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, LINE_STRIP_VERTS, 1);
    gl.bindVertexArray(lineVao);
    if (lineP.u.uArcStrip) gl.uniform1f(lineP.u.uArcStrip, 0.0);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1);

    weaveBuf.set([1, 0, 0, 0.03, 0, 3.14, 0, 0]);
    gl.bindBuffer(gl.ARRAY_BUFFER, weaveInstVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, weaveBuf.subarray(0, WEAVE_FLOATS));
    gl.useProgram(weaveP.prog);
    gl.bindVertexArray(weaveVao);
    setWarmCommon(weaveP.u);
    gl.uniform1f(weaveP.u.uHalfMul, 1);
    gl.uniform1f(weaveP.u.uHalfAdd, 0);
    gl.uniform4f(weaveP.u.uColor, 0, 0.4, 0.7, 1);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, WEAVE_VERTS, 1);

    kagomeVtxBuf.set([0, 0, 1, 2, 0, 1, 1, 2, 1]);
    gl.bindBuffer(gl.ARRAY_BUFFER, kagomeVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, kagomeVtxBuf.subarray(0, 9));
    gl.useProgram(kagomePolyP.prog);
    gl.bindVertexArray(kagomeVao);
    setWarmCommon(kagomePolyP.u);
    gl.uniform4f(kagomePolyP.u.uColor, 0, 0.4, 0.7, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    const warmMotion = { X: { k: 0, br: 0, bi: 0 }, gate: 0, frameT: 1 / 60, lattice: null };
    const warmSrcLin = warmSlot.sharpSrgb ? 1 : 0;
    for (const ch of ['uhp', 'klein', 'band']) {
      runChartBlurPass(warmSlot.sharpTex, warmSlot.tmpFbo, 2, 2, { G: chartGeom(ch, 2, 2, 0), gW: 2, gH: 2, motion: warmMotion, tau0: 0, tau1: 0, taps: 4, srcFlipY: 0, srcLinear: warmSrcLin });
    }
    runFastDiscBlurPass(warmSlot.sharpTex, warmSlot.tmpFbo, 2, 2, { G: warmG, gW: 2, gH: 2, motion: warmMotion, tau0: 0, tau1: 0, taps: 4, srcFlipY: 0, srcLinear: warmSrcLin });
    runFastPlaneBlurPass(warmSlot.sharpTex, warmSlot.tmpFbo, 2, 2, { G: warmG, gW: 2, gH: 2, scalePx: 1, motion: warmMotion, tau0: 0, tau1: 0, taps: 4, srcFlipY: 0, srcLinear: warmSrcLin });

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, 2, 2);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 0, 1, 1);
    drawWarmGround();
    runChartBlurPass(warmSlot.sharpTex, null, 2, 2, { G: chartGeom('uhp', 2, 2, 0), gW: 2, gH: 2, motion: warmMotion, tau0: 0, tau1: 0, taps: 4, srcFlipY: 0, srcLinear: warmSrcLin, dstLinear: 1, scissor1x1: true });
    runFastDiscBlurPass(warmSlot.sharpTex, null, 2, 2, { G: warmG, gW: 2, gH: 2, motion: warmMotion, tau0: 0, tau1: 0, taps: 4, srcFlipY: 0, srcLinear: warmSrcLin, dstLinear: 1, scissor1x1: true });
    runFastPlaneBlurPass(warmSlot.sharpTex, null, 2, 2, { G: warmG, gW: 2, gH: 2, scalePx: 1, motion: warmMotion, tau0: 0, tau1: 0, taps: 4, srcFlipY: 0, srcLinear: warmSrcLin, dstLinear: 1, scissor1x1: true });
    if (warmSlot.tmpSrgb) {
      linearizeTex(warmSlot.sharpTex, 2, 2, { fbo: warmSlot.tmpFbo, tex: warmSlot.tmpTex, w: 2, h: 2 });
    }
  }

  function ensureFlowBlur() {
    if (!ready || lost || !gl) return null;
    if (!flowBlur) {
      flowBlur = createFlowBlurPass(gl);
      if (flowBlur && lastPreparedW >= 2 && lastPreparedH >= 2) {
        const tier0Cap = tier0BlurCapOf(lastPreparedW, lastPreparedH);
        if (flowBlur.prepareTiers) flowBlur.prepareTiers(lastPreparedW, lastPreparedH, blurScales, Math.round(tier0Cap * Math.max(1, lastPreparedW, lastPreparedH)));
      }
    }
    return flowBlur;
  }

  let listenersBound = false;
  function bindContextListeners() {
    if (listenersBound) return;
    listenersBound = true;
    glCanvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      cancelAsyncJobs();
      lost = true; ready = false; active = false;
      srgbLinSlot = null;
      clearAnchor();
      clearRingAnchor();
      resetPixelProbe();
      gpuTimer.onContextLost();
      glCanvas.style.visibility = 'hidden';
    });
    glCanvas.addEventListener('webglcontextrestored', () => {
      lost = false;
      resetPixelProbe();
      gpuTimer.resetTimer();
      try { initResources(); } catch { ready = false; }
    });
  }

  function ensureReady() {
    if (ready && !lost) return true;
    if (failed || lost) return false;
    if (inited) return !failed && !lost;
    inited = true;
    if (!gl) {
      if (overlayCanvas.parentElement && !glCanvas.parentElement) {
        overlayCanvas.parentElement.insertBefore(glCanvas, overlayCanvas);
      }
      try {
        gl = glCanvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, depth: false, stencil: false });
      } catch {
        gl = null;
      }
      if (!gl) {
        glCanvas.remove();
        failed = true; canUse = false;
        return false;
      }
      layerCtx.gl = gl;
      initGpuTimer();
    }
    bindContextListeners();
    try {
      perf.registerGl('chain', gl);
    } catch { /* ignore */ }
    try {
      initResources();
      return !failed && !lost;
    } catch {
      glCanvas.remove();
      failed = true; canUse = false; ready = false;
      return false;
    }
  }

  if (!isDomCanvas) {
    if (!ensureReady()) return null;
  }

  function recycleStrip(slot) {
    if (!slot) return;
    if (stripPool.length < 512) stripPool.push(slot);
    else { safeDel('deleteVertexArray', slot.vao); safeDel('deleteBuffer', slot.vbo); }
  }

  function recyclePolyCache() {
    for (const entry of polyCache.values()) {
      recycleStrip(entry.tiny); recycleStrip(entry.mid); recycleStrip(entry.lo); recycleStrip(entry.hi);
    }
    polyCache.clear();
    for (const entry of fillPolyCache.values()) {
      if (entry.slot) { safeDel('deleteVertexArray', entry.slot.vao); safeDel('deleteBuffer', entry.slot.vbo); }
    }
    fillPolyCache.clear();
  }

  function createStripVao(poly) {
    const { data, vertCount } = buildStripData(poly);
    let slot = stripPool.pop();
    if (!slot) {
      const vao = gl.createVertexArray(), vbo = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      for (let k = 0; k < 4; k++) { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, 3, gl.FLOAT, false, 48, k * 12); }
      gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
      for (let k = 0; k < 3; k++) { gl.enableVertexAttribArray(4 + k); gl.vertexAttribPointer(4 + k, 3, gl.FLOAT, false, 36, k * 12); gl.vertexAttribDivisor(4 + k, 1); }
      gl.bindVertexArray(null);
      slot = { vao, vbo, capBytes: 0, vertCount: 0, boundVbo: instVbo, boundOff: 0 };
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, slot.vbo);
    if (data.byteLength > slot.capBytes) {
      slot.capBytes = Math.max(data.byteLength, slot.capBytes ? slot.capBytes * 2 : 0);
      gl.bufferData(gl.ARRAY_BUFFER, slot.capBytes, gl.DYNAMIC_DRAW);
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
    slot.vertCount = vertCount;
    return slot;
  }

  function bindSlotInstAttrib(slot, baseLoc, targetVbo, targetOff) {
    gl.bindVertexArray(slot.vao);
    if (slot.boundVbo !== targetVbo || slot.boundOff !== targetOff) {
      gl.bindBuffer(gl.ARRAY_BUFFER, targetVbo);
      for (let k = 0; k < 3; k++) gl.vertexAttribPointer(baseLoc + k, 3, gl.FLOAT, false, 36, targetOff + k * 12);
      slot.boundVbo = targetVbo; slot.boundOff = targetOff;
    }
  }
  function bindInstAttrib(slot, vbo, off) { return bindSlotInstAttrib(slot, 4, vbo, off); }
  function bindCommaInstAttrib(slot, vbo, off) { return bindSlotInstAttrib(slot, 3, vbo, off); }
  function bindDotInstAttrib(targetVbo, targetOff) {
    gl.bindVertexArray(dotVao);
    if (dotBoundVbo !== targetVbo || dotBoundOff !== targetOff) {
      gl.bindBuffer(gl.ARRAY_BUFFER, targetVbo);
      for (let k = 0; k < 3; k++) gl.vertexAttribPointer(1 + k, 3, gl.FLOAT, false, 36, targetOff + k * 12);
      dotBoundVbo = targetVbo; dotBoundOff = targetOff;
    }
  }

  function createCommaMeshVao(data, vertCount) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = createGlBuffer(gl, gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
    gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
    for (let k = 0; k < 3; k++) { gl.enableVertexAttribArray(3 + k); gl.vertexAttribPointer(3 + k, 3, gl.FLOAT, false, 36, k * 12); gl.vertexAttribDivisor(3 + k, 1); }
    gl.bindVertexArray(null);
    return { vao, vbo, vertCount, boundVbo: instVbo, boundOff: 0 };
  }

  function getCommaEntry(polys, C, isHyp) {
    const frameKey = `${C[0].toFixed(6)},${C[1].toFixed(6)},${C[2].toFixed(6)},${C[3].toFixed(6)},${C[4].toFixed(6)},${C[5].toFixed(6)},${C[6].toFixed(6)},${C[7].toFixed(6)},${C[8].toFixed(6)}|${isHyp ? 1 : 0}`;
    let entry = commaCache.get(polys);
    if (entry && entry.frameKey === frameKey) return entry;
    if (entry) {
      if (entry.hi) { gl.deleteVertexArray(entry.hi.vao); gl.deleteBuffer(entry.hi.vbo); }
      if (entry.lo) { gl.deleteVertexArray(entry.lo.vao); gl.deleteBuffer(entry.lo.vbo); }
    }
    const hiMesh = buildCommaMeshData(polys, C, isHyp, true);
    const hi = hiMesh.vertCount > 0 ? createCommaMeshVao(hiMesh.data, hiMesh.vertCount) : null;
    const loMesh = isHyp ? buildCommaMeshData(polys, C, isHyp, false) : null;
    const lo = loMesh && loMesh.vertCount > 0 ? createCommaMeshVao(loMesh.data, loMesh.vertCount) : null;
    // (how far the figures go from their own place, for the half-plane: chain-gl-layers.js, drawCommasLayer)
    let maxZ = 1;
    if (isHyp) for (const poly of polys) if (poly) for (const q of poly) maxZ = Math.max(maxZ, C[6] * q[0] + C[7] * q[1] + C[8] * q[2]);
    entry = { frameKey, hi, lo, maxR: Math.acosh(maxZ) };
    commaCache.set(polys, entry);
    return entry;
  }

  const POLY_CACHE_MAX = 64;
  const hypBoundsOf = (maxZ) => {
    const maxR = Math.acosh(Math.max(1, maxZ)), maxScaleMul = Math.exp(maxR);
    return { maxR, maxScaleMul, coshMaxR: Math.cosh(maxR), sinhMaxR: Math.sinh(maxR), expNegMaxR: 1 / maxScaleMul, maxExtent: 2.0 * maxZ };
  };

  function getPolyEntry(poly, isEuclid = false) {
    let entry = polyCache.get(poly);
    if (entry) { polyCache.delete(poly); polyCache.set(poly, entry); return entry; }
    while (polyCache.size >= POLY_CACHE_MAX) {
      const oldest = polyCache.entries().next().value;
      if (!oldest) break;
      polyCache.delete(oldest[0]);
      recycleStrip(oldest[1].tiny); recycleStrip(oldest[1].mid); recycleStrip(oldest[1].lo); recycleStrip(oldest[1].hi);
    }
    if (isCollapsedPoly(poly)) {
      const r0 = isEuclid ? 0 : Math.acosh(Math.max(1, poly[0][2] || 1));
      entry = { collapsed: true, pt: poly[0], maxExtent: 0, maxR: r0, maxScaleMul: Math.exp(r0), coshMaxR: Math.cosh(r0), sinhMaxR: Math.sinh(r0), expNegMaxR: Math.exp(-r0) };
      polyCache.set(poly, entry);
      return entry;
    }
    const lo = createStripVao(poly);
    let tiny = null, mid = null, hi = null, hiFactor = 0, centerPt = [0, 0, 1];
    let bounds = { maxExtent: 0, maxR: 0, maxScaleMul: 1, coshMaxR: 1, sinhMaxR: 0, expNegMaxR: 1 };
    if (isEuclid) {
      for (let i = 0; i < poly.length; i++) bounds.maxExtent = Math.max(bounds.maxExtent, Math.hypot(poly[i][0], poly[i][1]));
      const sub = subdivideE2(poly);
      if (sub.sub) { hi = createStripVao(sub.pts); hiFactor = 1; }
    } else {
      const sub = subdivideH2(poly);
      let maxZ = sub.maxZ || 1, sx = 0, sy = 0, sz = 0;
      for (let i = 0; i < poly.length; i++) {
        if (poly[i][2] > maxZ) maxZ = poly[i][2];
        sx += poly[i][0]; sy += poly[i][1]; sz += poly[i][2];
      }
      const mn = Math.sqrt(Math.max(1e-12, sz * sz - sx * sx - sy * sy));
      if (!poly.open && mn > 1e-6) centerPt = [sx / mn, sy / mn, sz / mn];
      bounds = hypBoundsOf(maxZ);
      if (!poly.open && poly.length >= 24) {
        tiny = createStripVao(decimateClosedPoly(poly, 4));
        mid = createStripVao(decimateClosedPoly(poly, 2));
      }
      if (sub.sub) { hi = createStripVao(sub.pts); hiFactor = 2.0 * bounds.maxScaleMul * sub.maxDs; }
    }
    entry = { collapsed: false, tiny, mid, lo, hi, hiFactor, ...bounds, centerPt };
    polyCache.set(poly, entry);
    return entry;
  }

  function getFillPolyEntry(poly, isEuclid = false) {
    let entry = fillPolyCache.get(poly);
    if (entry) { fillPolyCache.delete(poly); fillPolyCache.set(poly, entry); return entry; }
    while (fillPolyCache.size >= POLY_CACHE_MAX) {
      const oldest = fillPolyCache.entries().next().value;
      if (!oldest) break;
      fillPolyCache.delete(oldest[0]);
      if (oldest[1].slot) { safeDel('deleteVertexArray', oldest[1].slot.vao); safeDel('deleteBuffer', oldest[1].slot.vbo); }
    }
    let bounds = { maxExtent: 0, maxR: 0, maxScaleMul: 1, coshMaxR: 1, sinhMaxR: 0, expNegMaxR: 1 };
    if (isEuclid) {
      for (let i = 0; i < poly.length; i++) bounds.maxExtent = Math.max(bounds.maxExtent, Math.hypot(poly[i][0], poly[i][1]));
    } else {
      let maxZ = 1;
      for (let i = 0; i < poly.length; i++) if (poly[i][2] > maxZ) maxZ = poly[i][2];
      bounds = hypBoundsOf(maxZ);
    }
    const mesh = !isEuclid ? buildHypFillMeshData(poly) : buildCommaMeshData([poly], ID3, false, false);
    const slot = mesh.vertCount > 0 ? createCommaMeshVao(mesh.data, mesh.vertCount) : null;
    entry = { slot, ...bounds };
    fillPolyCache.set(poly, entry);
    return entry;
  }

  /** How far the fastest place of a hyperbolic picture goes while the shutter is open, CSS px (the zoom's own way apart). */
  const hypTravelPx = (G, W, H, X, open) => (G.chartId === BAND_ID ? bandMaxTravelPx(G, W, H, X, open) : psuMaxTravel(X, open) * (G.chartId === 1 ? G.S : G.Rpx));

  function computeMotionTravel(kind, G, W, H, scalePx, motion) {
    if (!motion || !(motion.open > 0)) return 0;
    const isEuclid = kind === 'E';
    if (!isEuclid && G.deep) {
      const sD = G.deep.mode === 2 ? Math.max(1, G.deep.scalePx) : Math.max(1, G.deep.vRefPx);
      const rawD = psuMaxTravel(motion.X, motion.open) * sD;
      const zTD = Number.isFinite(motion.zoomTravelPx) && motion.zoomTravelPx > 0 ? motion.zoomTravelPx : 0;
      return zTD > 0 ? Math.hypot(rawD, zTD) : rawD;
    }
    const raw0 = isEuclid
      ? eMaxTravelPx(motion.X, motion.open, W, H, G.cx, G.cy, scalePx)
      : (G.chartId === 1
        ? Math.max(psuMaxTravel(motion.X, motion.open) * scalePx, uhpMaxTravelPx(G, W, H, motion.X, motion.open))
        : G.chartId === BAND_ID
          ? bandMaxTravelPx(G, W, H, motion.X, motion.open)
          : discMaxTravelPx(G, W, H, motion.X, motion.open));
    const zT = Number.isFinite(motion.zoomTravelPx) && motion.zoomTravelPx > 0 ? motion.zoomTravelPx : 0;
    return zT > 0 ? Math.hypot(raw0, zT) : raw0;
  }

  function syncCacheKind(kind, collar) {
    if (lastKind !== kind) { recyclePolyCache(); lastKind = kind; }
    lastCollarRef = collar;
  }

  function drawFrame(args) {
    if (!ready || lost) return false;
    const {
      W, H, dpr, cx, cy, Rpx, scaleE = 1, kind = 'H', ground, edge, dark, ribbon, collar, byF, collarByF = null, rims, colors, selC, selK = null, n,
      motion = null, cones = null, mark = null, ink = null, mirrorInk = null, funnels = null, orders = null, frames = null, markUnit = null,
      lines = null, segs = null, glides = null, ideal = null, sceneIdeal = null, marksOff = false,
      weave = null, woven = false, gap = 0.5, levelGap = 0, commas = null,
      chart = 'disc', uhpAngle = 0, zoom = 1, deep = null, magnify = false, lod = 0, drsTier = 0, sceneR = 0,
    } = args;
    const isEuclid = kind === 'E';
    const G = chartGeomAt(chart, W, H, uhpAngle, cx, cy, Rpx, zoom, isEuclid ? null : deep);
    const wPx = Math.max(2, Math.round(W * dpr)), hPx = Math.max(2, Math.round(H * dpr));
    ensureCanvasActive(wPx, hPx);
    ensureDrsPools(wPx, hPx, dpr);
    syncCacheKind(kind, collar);

    const tierIdx = drsTier >= 2 ? 2 : drsTier >= 1 ? 1 : 0;
    const chartScale = isEuclid ? scaleE : (G.chartId === 1 || G.chartId === BAND_ID ? G.S : G.Rpx);
    const useFastBlur = !motion || !(motion.gate > 0);
    const useChartBlur = !isEuclid && G.chartId !== 0;
    const gatedFlow = (!useChartBlur && !useFastBlur) ? ensureFlowBlur() : null;
    const blurCapable = !G.deep && (useChartBlur ? !!flowChartP : (useFastBlur ? !!(flowDiscFastP && flowPlaneFastP) : !!(gatedFlow && gatedFlow.isReady())));
    const travel = computeMotionTravel(kind, G, W, H, chartScale, motion);
    let useBlur = !!(motion && motion.open > 0 && blurCapable && travel >= 1.5);
    const blurRamp = useBlur ? blurOnsetRamp(travel) : 0;
    if (blurRamp <= 0.02) useBlur = false;
    const blurMotion = useBlur ? rampedMotion(motion, blurRamp) : motion;
    const effTravel = travel * blurRamp;
    const useSlotBlur = useBlur && (useChartBlur || useFastBlur);
    const useCaptureSharp = !!(
      !useBlur && args.captureSharp && !isEuclid && (G.chartId === 0 || G.chartId === 2)
      && (G.chartId === 0 ? !!flowDiscFastP : !!flowChartP)
    );

    let targetW = wPx, targetH = hPx, sharpDrsSlot = null;
    if (useBlur) {
      if (!useSlotBlur) {
        const sz = flowBlur.beginSharpTier(tierIdx);
        if (sz) { targetW = sz.w; targetH = sz.h; } else flowBlur.beginSharp(wPx, hPx);
      } else {
        const s = beginChartSharp(wPx, hPx, chartSlots[tierIdx] || chartSlots[0]);
        targetW = s.w; targetH = s.h;
      }
    } else if (useCaptureSharp) {
      const s = beginChartSharp(wPx, hPx, chartSlots[0]);
      targetW = s.w; targetH = s.h;
    } else if (tierIdx > 0 && sharpScales[tierIdx] < 1 && sharpDrsSlots[tierIdx]) {
      sharpDrsSlot = sharpDrsSlots[tierIdx];
      targetW = sharpDrsSlot.w; targetH = sharpDrsSlot.h;
      clearFboTarget(sharpDrsSlot.sharpFbo, targetW, targetH);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, wPx, hPx);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    }

    const fboDpr = dpr * (targetW / wPx), chartRpx = isEuclid ? scaleE : G.Rpx;
    const sharpLinear = !!((useSlotBlur || useCaptureSharp) && (chartSlots[tierIdx] || chartSlots[0])?.sharpSrgb);
    Object.assign(sceneParams, {
      W, H, targetW, targetH, fboDpr, G, isEuclid, sharpLinear,
      ground, edge, dark, ribbon, collar, byF, collarByF, rims, colors, selC, selK, litBands: null, n,
      cones, mark, ink, mirrorInk, funnels, orders, frames, markUnit,
      lines, segs, glides, ideal, sceneIdeal: sceneIdeal || ideal, weave, woven, gap, levelGap, commas,
      scaleE, zoom, magnify, scene: args.scene || null, model: args.model || null, view: args.view || null,
      lod, sceneR, useBlur, travel,
      drawGround: true, drawCones: true, drawLines: true, useCull: true, wholeBands: false, bandField: null, lineField: null, noLines: false, marksOff: !!marksOff,
    });
    const sceneRes = renderSceneContent(layerCtx, sceneParams);
    lastDrewCones = sceneRes.drewCones; lastDrewLines = sceneRes.drewLines;
    // (the overlay counts as drawn here, but in a radial view: there the layers leave the lines, the funnels and the
    //  cusps to the 2D painter, and say so: chain-gl-layers.js renderSceneContent, leftToCanvas)
    lastDrewSegs = sceneRes.drewSegs; lastDrewIdeal = sceneRes.drewIdeal; lastDrewOverlay = !sceneRes.leftToCanvas;

    let savedAnchor = false;
    if (useBlur) {
      // (the gated blur, asked for in the address alone, is the vendor's own two passes over `open`: given the step for it)
      const info = !useSlotBlur
        ? flowBlur.applyBlur({ kind: isEuclid ? 'E' : 'H', gW: W, gH: H, cxL: G.cx, cyL: G.cy, scalePx: chartRpx, dstW: wPx, dstH: hPx, motion: { ...blurMotion, open: exposureSpan(blurMotion) } })
        : applyFastBlur({ isEuclid, G, gW: W, gH: H, scalePx: chartRpx, dstW: wPx, dstH: hPx, dpr, motion: blurMotion, travelPx: effTravel });
      if (useSlotBlur && !isEuclid && (G.chartId === 0 || G.chartId === 2) && activeChartSlot && activeChartSlot.sharpTex) savedAnchor = true;
      if (!useSlotBlur) noteRest();
      setBlurMetaFromInfo(info, motion.passes === 1 ? 1 : 2, motion.taps || 12);
    } else if (useCaptureSharp && activeChartSlot && activeChartSlot.sharpTex) {
      const runPass = G.chartId === 0 ? runFastDiscBlurPass : runChartBlurPass;
      runPass(activeChartSlot.sharpTex, null, wPx, hPx, {
        G, gW: W, gH: H, motion: null, tau0: 0, tau1: 0, taps: 1,
        srcFlipY: 0, srcLinear: activeChartSlot.sharpSrgb ? 1 : 0, dstLinear: 0, dpr,
        reprojPsu: [1, 0, 0, 0], srcRect: [G.cx, H - G.cy, G.Rpx, 1],
      });
      gl.bindTexture(gl.TEXTURE_2D, null);
      savedAnchor = true;
      resetBlurMeta();
    } else if (sharpDrsSlot) {
      gl.disable(gl.SCISSOR_TEST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, sharpDrsSlot.sharpFbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      gl.viewport(0, 0, wPx, hPx);
      gl.blitFramebuffer(0, 0, targetW, targetH, 0, 0, wPx, hPx, gl.COLOR_BUFFER_BIT, gl.LINEAR);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      resetBlurMeta();
    } else {
      resetBlurMeta();
    }

    lastDrsScale = useBlur ? targetW / wPx : sharpDrsSlot ? sharpScales[tierIdx] : 1.0;
    lastPxPerCss = dpr * (targetW / wPx);
    if (savedAnchor) {
      sharpAnchorSlot = activeChartSlot;
      sharpAnchorMeta = {
        W, H, dpr, cx: G.cx, cy: G.cy, Rpx: G.Rpx, chartId: G.chartId, flipped: false,
        drewCones: lastDrewCones, drewLines: lastDrewLines, drewSegs: lastDrewSegs,
        drewIdeal: lastDrewIdeal, drewOverlay: lastDrewOverlay, drsScale: lastDrsScale, pxPerCss: lastPxPerCss,
      };
    } else clearAnchor();

    gl.bindVertexArray(null);
    drewDefaultFboThisFrame = true;
    return true;
  }

  function ensureExternalTmp(w, h) {
    const rw = Math.max(2, w | 0), rh = Math.max(2, h | 0);
    if (!externalTmpSlot) externalTmpSlot = { fbo: gl.createFramebuffer(), tex: null, w: 0, h: 0, srgb: false };
    if (externalTmpSlot.tex && externalTmpSlot.w === rw && externalTmpSlot.h === rh) return externalTmpSlot;
    if (externalTmpSlot.tex) gl.deleteTexture(externalTmpSlot.tex);
    externalTmpSlot.w = rw; externalTmpSlot.h = rh;
    const useSrgb = isSrgbFboSupported();
    externalTmpSlot.tex = makeChartTex(rw, rh, useSrgb);
    gl.bindFramebuffer(gl.FRAMEBUFFER, externalTmpSlot.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, externalTmpSlot.tex, 0);
    externalTmpSlot.srgb = useSrgb;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return externalTmpSlot;
  }

  function renderToFbo(targetFbo, width, height, opts = {}) {
    if (!ready || lost) return false;
    const rw = Math.max(2, width | 0), rh = Math.max(2, height | 0);
    const W = Number.isFinite(opts.W) && opts.W > 0 ? opts.W : rw;
    const H = Number.isFinite(opts.H) && opts.H > 0 ? opts.H : rh;
    const fboDpr = Number.isFinite(opts.dpr) && opts.dpr > 0 ? opts.dpr * (rw / Math.max(1e-6, W * opts.dpr)) : rw / W;
    const kind = opts.kind || 'H', isEuclid = kind === 'E', zoom = opts.zoom ?? 1, scaleE = opts.scaleE ?? 1;
    const G = chartGeomAt(opts.chart || 'disc', W, H, opts.uhpAngle || 0, opts.cx, opts.cy, opts.Rpx, zoom, opts.deep || null);
    const scOpt = opts.scene || null, colors = opts.colors || [], collar = opts.collar || NONE;
    const n = Number.isFinite(opts.n) ? opts.n : (collar.length || colors.length);
    let byF = opts.byF || null;
    if (!byF) {
      byF = Array.from({ length: n }, () => []);
      if (scOpt && scOpt.cones) for (const c of scOpt.cones) if (c && c.f >= 0 && c.f < n) byF[c.f].push(c);
    }
    syncCacheKind(kind, collar);

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo || null);
    gl.viewport(0, 0, rw, rh);
    gl.disable(gl.SCISSOR_TEST); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    // (bandField: the features whose bands go into it as a field of distances, and not as a picture; wholeBands: a band
    // as wide as the plane has it, however many pixels that is)
    // (lineField, with noLines for the picture that then goes without them: the thin lines, drawLineField)
    const field = opts.bandField || null, lines = opts.lineField || null, way = !!lines && !lines.ink, far = field || way ? 9 : 0;
    if (field && !bandFieldP) {
      [bandFieldP, bandDotP] = compileProgramBatch(gl, [[BAND_FIELD_VS, BAND_FIELD_FS], [BAND_FIELD_DOT_VS, BAND_FIELD_FS]]);
      Object.assign(layerCtx, { bandFieldP, bandDotP });
    }
    if (lines && !lineFieldP) { [lineFieldP] = compileProgramBatch(gl, [[BAND_FIELD_VS, LINE_FIELD_FS]]); Object.assign(layerCtx, { lineFieldP }); }
    if (way) { gl.depthMask(true); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); }
    if (opts.clear !== false) { gl.disable(gl.BLEND); gl.clearColor(far, far, far, far); gl.clear(gl.COLOR_BUFFER_BIT); }

    Object.assign(sceneParams, {
      W, H, targetW: rw, targetH: rh, fboDpr, G, isEuclid, sharpLinear: !!opts.srgb,
      ground: opts.ground || (opts.dark ? '#0c1211' : '#f3faf8'),
      edge: opts.edge || (opts.dark ? '#111817' : '#1d1d24'),
      dark: !!opts.dark, ribbon: opts.ribbon || 0.075, collar, byF, collarByF: opts.collarByF || null,
      rims: opts.rims !== undefined ? opts.rims : (scOpt && scOpt.rims) || null,
      colors, selC: opts.selC || EMPTY_SET, selK: opts.selK || null, litBands: opts.litBands || null, n,
      cones: opts.cones !== undefined ? opts.cones : (scOpt && scOpt.cones) || null,
      mark: opts.mark || null, ink: opts.ink || null, mirrorInk: opts.mirrorInk || null,
      funnels: opts.funnels !== undefined ? opts.funnels : (scOpt && scOpt.funnels) || null,
      orders: opts.orders || null, frames: opts.frames || (opts.commas && opts.commas.frames) || null, markUnit: opts.markUnit || null,
      lines: opts.lines !== undefined ? opts.lines : (scOpt && scOpt.lines) || null,
      segs: opts.segs !== undefined ? opts.segs : (scOpt && scOpt.segs) || null,
      glides: opts.glides !== undefined ? opts.glides : (scOpt && scOpt.glides) || null,
      ideal: opts.ideal !== undefined ? opts.ideal : (scOpt && scOpt.ideal) || null,
      sceneIdeal: opts.sceneIdeal || (scOpt && scOpt.ideal) || opts.ideal || null,
      weave: opts.weave || null, woven: !!opts.woven, gap: opts.gap ?? 0.5, levelGap: opts.levelGap || 0, commas: opts.commas || null,
      scaleE, zoom, magnify: false, scene: scOpt, model: opts.model || null, view: opts.view || opts.model?.st?.view || null,
      lod: opts.lod || 0, sceneR: opts.sceneR || 0, useBlur: false, travel: 0,
      drawGround: opts.drawGround !== false, drawCones: !!opts.drawCones,
      drawLines: opts.drawLines !== false, useCull: opts.useCull !== false,
      wholeBands: !!opts.wholeBands, bandField: field, lineField: lines, noLines: !!opts.noLines, marksOff: !!opts.marksOff, noFunnelFill: !!opts.noFunnelFill,
    });
    renderSceneContent(layerCtx, sceneParams);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return true;
  }

  function applyBlurToFbo(srcTex, dstFbo, width, height, opts = {}) {
    if (!ready || lost || !srcTex || !opts || !opts.motion || !(opts.motion.open > 0) || !width || !height) return false;
    const dstW = Math.max(2, width | 0), dstH = Math.max(2, height | 0);
    const dpr = Number.isFinite(opts.dpr) && opts.dpr > 0 ? opts.dpr : 1;
    const W = Number.isFinite(opts.W) && opts.W > 0 ? opts.W : dstW / dpr;
    const H = Number.isFinite(opts.H) && opts.H > 0 ? opts.H : dstH / dpr;
    const kind = opts.kind || 'H', isEuclid = kind === 'E', scaleE = opts.scaleE ?? 1;
    const ech = isEuclid && opts.echart && isDiscChart(opts.echart.id) ? opts.echart : null;
    const G = chartGeomAt(opts.chart || 'disc', W, H, opts.uhpAngle || 0, opts.cx, opts.cy, opts.Rpx, opts.zoom ?? 1, opts.deep || null);
    const useChartBlur = !isEuclid && G.chartId !== 0;
    if (ech ? !ensureEChartProg() : useChartBlur ? !flowChartP : !(flowDiscFastP && flowPlaneFastP)) return false;

    const motion = opts.motion, scalePx = isEuclid ? scaleE : (G.chartId === 1 || G.chartId === BAND_ID ? G.S : G.Rpx);
    const rawTravel = Number.isFinite(opts.travelPx) ? opts.travelPx
      : ech ? chartTravelPx(ech.id, motion.X, motion.omega, motion.open, { W, H, cx: ech.cx, cy: ech.cy, Rpx: ech.Rpx, param: ech.param, R: ech.riemannView })
        : computeMotionTravel(kind, G, W, H, scalePx, motion);
    if (rawTravel < (Number.isFinite(opts.travelPx) ? 0.01 : 1.5)) { noteRest(); return false; }
    const travel = !isEuclid && G.chartId === 1 ? Math.max(rawTravel, uhpMaxTravelPx(G, W, H, motion.X, motion.open)) : rawTravel;

    const toScreen = !dstFbo && opts.activate !== false;
    if (toScreen) ensureCanvasActive(dstW, dstH);

    const plan = blurPlanFor(motion, travel, Math.min(W, H));
    const baseSrcLinear = opts.srcLinear === undefined ? 1 : (opts.srcLinear ? 1 : 0);
    const linSrcW = Math.max(2, (opts.srcW || opts.tmpW || dstW) | 0);
    const linSrcH = Math.max(2, (opts.srcH || opts.tmpH || dstH) | 0);
    const linTex = !baseSrcLinear ? linearizeTex(srcTex, linSrcW, linSrcH) : null;
    const passSrcTex = linTex || srcTex;
    const passSrcLinear = (baseSrcLinear || linTex) ? 1 : 0;
    const tmp = plan.passes > 1
      ? (opts.tmpFbo && opts.tmpTex
        ? { fbo: opts.tmpFbo, tex: opts.tmpTex, w: opts.tmpW || dstW, h: opts.tmpH || dstH, srgb: opts.tmpLinear !== undefined ? !!opts.tmpLinear : true }
        : ensureExternalTmp(opts.tmpW || dstW, opts.tmpH || dstH))
      : null;
    const res = runPlannedBlur(
      ech ? runEChartBlurPass : useChartBlur ? runChartBlurPass : (isEuclid ? runFastPlaneBlurPass : runFastDiscBlurPass),
      passSrcTex, dstFbo || null, dstW, dstH, tmp,
      {
        G, gW: W, gH: H, scalePx, motion, echart: ech,
        srcFlipY: opts.srcFlipY ? 1 : 0,
        srcLinear: passSrcLinear,
        dstLinear: opts.dstLinear ? 1 : 0,
        srcTransparent: opts.srcTransparent ? 1 : 0,
        dpr,
        reprojPsu: opts.reprojPsu || null,
        srcRect: opts.srcRect || null,
      },
      plan,
    );

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, null);

    if (toScreen) {
      drewDefaultFboThisFrame = true;
      lastArgs = null; lastSphereArgs = null; clearAnchor();
      setBlurMetaFromInfo(res, plan.passes, res.taps);
      lastDrewCones = !!opts.drewCones; lastDrewLines = opts.drewLines !== false;
      lastDrewSegs = opts.drewSegs !== false; lastDrewIdeal = !!opts.drewIdeal;
      lastDrewOverlay = opts.drewOverlay !== false;
      lastDrsScale = opts.drsScale ?? 1.0; lastPxPerCss = opts.pxPerCss ?? dpr;
    }
    return {
      blurred: true, passes: res.passes, taps: res.taps, blurTaps: res.taps,
      effective: res.effective, effectiveTaps: res.effective, jitter: res.jitter, steps: res.steps,
    };
  }

  // The tessellated ink was blended in display colours, just as on
  // Canvas2D. Put the resolved opaque picture in an sRGB texture once.
  // Otherwise every exposure sample decodes and mixes four texels by hand.
  function meshSlot(w, h) {
    return ensureChartSlot(meshSlots, 0, w, h, true, false, false);
  }

  function ensureMeshCopyProg() {
    if (meshCopy === false) return false;
    if (!meshCopy) {
      try {
        [meshCopy] = compileProgramBatch(gl, [[QUAD_VS, `#version 300 es
        precision highp float;
        uniform sampler2D uSrc;
        out vec4 colour;
        ${SRGB_GLSL}
        void main() {
          vec4 t = texelFetch(uSrc, ivec2(gl_FragCoord.xy), 0);
          colour = t.a > 1e-4 ? vec4(srgbToLin(clamp(t.rgb / t.a, 0.0, 1.0)) * t.a, t.a) : vec4(0.0);
        }`]]);
      } catch {
        // The shutter can also decode the raw colour samples itself.
        meshCopy = false;
        return false;
      }
    }
    return true;
  }

  function ensureSrgbLinSlot(w, h) {
    if (!isSrgbFboSupported()) return null;
    const rw = Math.max(2, w | 0), rh = Math.max(2, h | 0);
    if (!srgbLinSlot) srgbLinSlot = { fbo: gl.createFramebuffer(), tex: null, w: 0, h: 0 };
    if (srgbLinSlot.tex && srgbLinSlot.w === rw && srgbLinSlot.h === rh) return srgbLinSlot;
    if (srgbLinSlot.tex) gl.deleteTexture(srgbLinSlot.tex);
    srgbLinSlot.w = rw; srgbLinSlot.h = rh;
    srgbLinSlot.tex = makeChartTex(rw, rh, true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, srgbLinSlot.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, srgbLinSlot.tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return srgbLinSlot;
  }

  // Convert an RGBA8 offscreen sharp texture once into an SRGB8_ALPHA8 texture so pass 1 of
  // the shutter blur uses hardware bilinear filtering + hardware sRGB decode instead of 4x
  // manual texelFetch + pow(2.4) per tap.
  function linearizeTex(srcTex, w, h, target = null) {
    if (!srcTex || !isSrgbFboSupported() || !ensureMeshCopyProg()) return null;
    const dst = target || ensureSrgbLinSlot(w, h);
    if (!dst) return null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
    gl.viewport(0, 0, dst.w, dst.h);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(meshCopy.prog);
    gl.bindVertexArray(emptyVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    gl.uniform1i(meshCopy.u.uSrc, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return dst.tex;
  }

  function prepareMeshCopy(slot) {
    if (!slot.tmpSrgb || !ensureMeshCopyProg()) return null;
    return ensureExternalTmp(slot.w, slot.h);
  }

  function linearMeshSource(slot) {
    const dst = prepareMeshCopy(slot);
    if (!dst) return slot;
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
    gl.viewport(0, 0, dst.w, dst.h);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(meshCopy.prog);
    gl.bindVertexArray(emptyVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, slot.sharpTex);
    gl.uniform1i(meshCopy.u.uSrc, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return { ...slot, sharpTex: dst.tex, sharpSrgb: true };
  }

  // Separate from sceneParams so an atlas field or magnification cannot
  // be inherited by the next overlay.
  const overlayParams = {};
  /** Feed a sharp pattern canvas or native ink into the same WebGL2 shutter. */
  function blurCanvas2D({
    sourceCanvas, paintMesh, marks = null, W, H, dpr, cx, cy, Rpx, scaleE,
    kind = 'H', chart = 'disc', euclidChart = 'plane', euclidGeom = null,
    reuseRingAnchor = false, ringAnchorKey = '', ringAnchorTx = 0,
    uhpAngle = 0, zoom = 1, deep = null, drsTier = 0, motion = null, travelPx = null, patScale = 1.0,
  }) {
    clearAnchor();
    const failBlur2D = (resetMarks = false) => { resetBlurMeta(); resetDrewMeta(resetMarks || lastMarksInTex); return false; };
    const G = chartGeomAt(chart, W, H, uhpAngle, cx, cy, Rpx, zoom, kind === 'E' ? null : deep);
    const isRingE = kind === 'E' && euclidChart === 'ring' && !!euclidGeom;
    const useFastBlur = !motion || !(motion.gate > 0), useChartBlur = kind === 'H' && G.chartId !== 0;
    const gatedFlow = (!useChartBlur && !useFastBlur) ? ensureFlowBlur() : null;
    const blurCapable = !(kind === 'H' && G.deep) && (useChartBlur ? !!flowChartP : (useFastBlur ? !!(flowDiscFastP && flowPlaneFastP) : !!(gatedFlow && gatedFlow.isReady())));
    const marksOnly = !!marks?.marksOnly && !paintMesh;
    const hasRingSlot = !!(reuseRingAnchor && isRingE && ringAnchorKey && ringAnchorMeta && ringAnchorMeta.key === ringAnchorKey && ringAnchorSlots[0]?.sharpTex);
    const native = !!paintMesh || marksOnly;
    if (!ready || lost || !blurCapable || (!sourceCanvas && !native && !hasRingSlot) || !motion || !(motion.open > 0) || !W || !H) return failBlur2D();

    const scalePx = kind === 'E' ? scaleE : G.chartId === 1 || G.chartId === BAND_ID ? G.S : G.Rpx;
    const rawTravel = travelPx ?? (isRingE
      ? ringTravelPx(motion.X, motion.open, euclidGeom, W, H, G.cx, G.cy)
      : computeMotionTravel(kind, G, W, H, scalePx, motion));
    if (rawTravel < 1.5) return failBlur2D();
    const travel = travelPx != null && kind === 'H' ? (G.chartId === 1 ? Math.max(rawTravel, uhpMaxTravelPx(G, W, H, motion.X, motion.open)) : G.chartId === BAND_ID ? bandMaxTravelPx(G, W, H, motion.X, motion.open) : rawTravel) : rawTravel;
    const ramp2d = blurOnsetRamp(travel);
    if (ramp2d <= 0.02) return failBlur2D();

    const motion2d = rampedMotion(motion, ramp2d);
    const effTravel2d = travel * ramp2d;
    const wPx = Math.max(2, Math.round(W * dpr)), hPx = Math.max(2, Math.round(H * dpr));
    ensureCanvasActive(wPx, hPx);
    ensureDrsPools(wPx, hPx, dpr);

    let info, marksRes = null, marksSlotW = wPx, baseTheta = 0, usedPatScale = patScale, srcWidthPx = sourceCanvas ? sourceCanvas.width : wPx;
    if (paintMesh) {
      if (!useFastBlur && !useChartBlur) return failBlur2D();
      const slot = meshSlot(wPx, hPx);
      if (!paintMesh(gl, slot.sharpFbo, wPx, hPx)) return failBlur2D(true);
      if (marks) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, slot.sharpFbo);
        gl.viewport(0, 0, wPx, hPx);
        gl.disable(gl.SCISSOR_TEST);
        Object.assign(overlayParams, {
          W, H, targetW: wPx, targetH: hPx, fboDpr: dpr, G, isEuclid: kind === 'E',
          euclidChart, euclidGeom, isFluidMarks: isRingE, sharpLinear: false,
          ground: marks.ground, edge: marks.edge, dark: !!marks.dark, ribbon: marks.ribbon || 0.075,
          collar: NONE, byF: marks.byF, rims: NONE, colors: marks.colors,
          selC: marks.selC, selK: marks.selK, n: marks.n,
          cones: marks.cones, mark: marks.mark, ink: marks.ink, mirrorInk: marks.mirrorInk,
          funnels: null, orders: marks.orders, frames: marks.frames, markUnit: marks.markUnit,
          lines: marks.lines, segs: marks.segs, glides: marks.glides, ideal: marks.ideal,
          weave: null, woven: false, gap: 0.5, levelGap: 0, commas: null,
          scaleE, zoom, scene: marks.scene || null, model: marks.model || null, view: marks.view || null,
          lod: marks.lod || 0, sceneR: marks.sceneR || 0,
          useBlur: true, travel: effTravel2d,
          drawGround: false, drawCones: true, drawLines: true, useCull: true,
        });
        // (the marks over a print that paints its own mesh, the Clocks and the Draw print, in the style the resting
        //  overlay gives them over such a print, disc-paint-2d.js `isFluid`: the thinner line and its ink. They were
        //  drawn in the plain style here, 1.3 px wide against 1.1 at rest, and swelled whenever the hand moved.)
        marksRes = renderSceneContent(layerCtx, overlayParams, true);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }
      activeChartSlot = linearMeshSource(slot);
      chartSrcFlipped = false;
      usedPatScale = 1.0;
      srcWidthPx = wPx;
    } else if (marksOnly) {
      if (!useFastBlur && !useChartBlur) return failBlur2D();
      const tierIdx = drsTier >= 2 ? 2 : drsTier >= 1 ? 1 : 0;
      const slot = beginChartSharp(wPx, hPx, chartSlots[tierIdx] || chartSlots[0]);
      marksSlotW = slot.w;
      usedPatScale = 1.0;
      srcWidthPx = marksSlotW;
      Object.assign(overlayParams, {
        W, H, targetW: slot.w, targetH: slot.h, fboDpr: dpr * (slot.w / wPx), G, isEuclid: kind === 'E',
        euclidChart, euclidGeom, isFluidMarks: isRingE, sharpLinear: !!slot.sharpSrgb,
        ground: marks.ground, edge: marks.edge, dark: !!marks.dark, ribbon: marks.ribbon || 0.075,
        collar: NONE, byF: marks.byF, rims: NONE, colors: marks.colors,
        selC: marks.selC, selK: marks.selK, n: marks.n,
        cones: marks.cones, mark: marks.mark, ink: marks.ink, mirrorInk: marks.mirrorInk,
        funnels: null, orders: marks.orders, frames: marks.frames, markUnit: marks.markUnit,
        lines: marks.lines, segs: marks.segs, glides: marks.glides, ideal: marks.ideal,
        weave: null, woven: false, gap: 0.5, levelGap: 0, commas: null,
        scaleE, zoom, scene: marks.scene || null, model: marks.model || null, view: marks.view || null,
        lod: marks.lod || 0, sceneR: 0,
        useBlur: true, travel: effTravel2d,
        drawGround: false, drawCones: true, drawLines: true, useCull: true,
      });
      marksRes = renderSceneContent(layerCtx, overlayParams, true);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (!marksRes.submitted) {
        gl.viewport(0, 0, wPx, hPx);
        gl.disable(gl.SCISSOR_TEST);
        gl.disable(gl.BLEND);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        lastArgs = null;
        setBlurMetaFromInfo({ passes: 0, taps: 0, effective: 0, jitter: false }, 0, 0);
        lastDrewCones = !!marksRes.drewCones;
        lastDrewLines = !!marksRes.drewLines;
        lastDrewSegs = !!marksRes.drewSegs;
        lastDrewIdeal = !!marksRes.drewIdeal;
        lastDrewOverlay = !marksRes.leftToCanvas;
        if (marks.onGeneratorDraw) marks.onGeneratorDraw(false, lastBlurActive);
        lastDrsScale = patScale;
        lastPxPerCss = marksSlotW / Math.max(1, W);
        drewDefaultFboThisFrame = true;
        return true;
      }
    } else if (hasRingSlot) {
      if (!useFastBlur) return failBlur2D();
      activeChartSlot = ringAnchorSlots[0];
      chartSrcFlipped = true;
      baseTheta = (ringAnchorTx - ringAnchorMeta.tx) / euclidGeom.ringKappa;
      usedPatScale = ringAnchorMeta.patScale || 1.0;
      srcWidthPx = ringAnchorSlots[0].w;
    } else if (isRingE && ringAnchorKey && useFastBlur) {
      if (!captureRingAnchor(sourceCanvas, ringAnchorKey, ringAnchorTx, patScale)) return failBlur2D(true);
      activeChartSlot = ringAnchorSlots[0];
      chartSrcFlipped = true;
      srcWidthPx = ringAnchorSlots[0].w;
    }
    if (useChartBlur || useFastBlur) {
      if (!native && !hasRingSlot && !(isRingE && ringAnchorKey) && !uploadChartCanvas(sourceCanvas)) return failBlur2D(true);
      info = applyFastBlur({ isEuclid: kind === 'E', G, gW: W, gH: H, scalePx: kind === 'E' ? scaleE : G.Rpx, dstW: wPx, dstH: hPx, dpr, motion: motion2d, travelPx: effTravel2d, baseTheta });
    } else {
      if (!flowBlur.uploadCanvas(sourceCanvas)) return failBlur2D(true);
      info = flowBlur.applyBlur({ kind, gW: W, gH: H, cxL: G.cx, cyL: G.cy, scalePx: kind === 'E' ? scaleE : G.Rpx, dstW: wPx, dstH: hPx, motion: { ...motion2d, open: exposureSpan(motion2d) } });
    }
    if (marksOnly && !info) return failBlur2D(true);
    lastArgs = null;
    setBlurMetaFromInfo(info, motion.passes === 1 ? 1 : 2, motion.taps || 12);
    lastDrewCones = marksRes ? !!marksRes.drewCones : true;
    lastDrewLines = marksRes ? !!marksRes.drewLines : (isRingE && !paintMesh);
    lastDrewSegs = marksRes ? !!marksRes.drewSegs : (isRingE && !paintMesh);
    lastDrewIdeal = marksRes ? !!marksRes.drewIdeal : false;
    lastDrewOverlay = (!!marksRes && !marksRes.leftToCanvas) || (isRingE && !paintMesh);
    if (marks?.onGeneratorDraw && marksRes) marks.onGeneratorDraw(!!marksRes.submitted, lastBlurActive, marksRes.generatorLine);
    lastDrsScale = usedPatScale;
    lastPxPerCss = srcWidthPx / Math.max(1, W);
    drewDefaultFboThisFrame = true;
    return true;
  }

  return {
    canvas: glCanvas,
    isReady: () => (inited ? (ready && !lost) : canUse),
    isInitialized: () => inited && ready && !lost,
    isActive: () => active,
    peekGL: () => (inited && ready && !lost ? gl : null),
    getGL: () => (ensureReady() ? gl : null),
    getEmptyVao: () => (ensureReady() ? emptyVao : null),
    prewarmAll(wPx = 0, hPx = 0, dpr = poolDpr) {
      // Both initialisation paths warm the programs before setting ready.
      if (!ensureReady() || !ready) return false;
      if (wPx >= 2 && hPx >= 2) ensureDrsPools(wPx, hPx, dpr);
      return true;
    },
    getBlurTarget(wPx, hPx, drsTier = 0, dpr = poolDpr) {
      if (!ensureReady() || !(wPx >= 2 && hPx >= 2)) return null;
      ensureDrsPools(wPx, hPx, dpr);
      return chartSlots[drsTier >= 2 ? 2 : drsTier >= 1 ? 1 : 0] || chartSlots[0] || null;
    },
    renderToFbo(targetFbo, width, height, opts = {}) {
      if (!ensureReady()) return false;
      return renderToFbo(targetFbo, width, height, opts);
    },
    applyBlurToFbo(srcTex, dstFbo, width, height, opts = {}) {
      if (!ensureReady()) return false;
      return applyBlurToFbo(srcTex, dstFbo, width, height, opts);
    },
    blurInfo: () => ({
      preparedTaps,
      blurActive: lastBlurActive, blurTaps: lastBlurTaps, effectiveTaps: lastBlurEffectiveTaps,
      blurPasses: lastBlurPasses, passes: lastBlurPasses, blurSteps: lastBlurActive ? lastBlurSteps : 0,
      blurJitter: lastBlurActive && lastBlurPasses === 1 && lastBlurJitter,
      jitter: lastBlurActive && lastBlurPasses === 1 && lastBlurJitter,
      marksInTex: lastMarksInTex, drewCones: lastDrewCones, drewLines: lastDrewLines,
      drewSegs: lastDrewSegs, drewIdeal: lastDrewIdeal, drewOverlay: lastDrewOverlay,
      drsScale: lastDrsScale, pxPerCss: lastPxPerCss, sphereFaceSize: lastSphereFaceSize,
      sphereBaseFaceSize: lastSphereBaseFaceSize,
      ppt: lastSphereFaceSize > 0 ? lastSpherePpt : +(1 / Math.max(0.25, lastDrsScale || 1)).toFixed(3),
    }),
    setVisible(on) {
      const want = !!on;
      if (!want) {
        lastArgs = null; lastSphereArgs = null; lastSphereFaceSize = 0; lastSphereBaseFaceSize = 0; lastSpherePpt = 1.0;
        clearAnchor(); resetBlurMeta(); resetDrewMeta(true);
        if (!inited && !active) return;
      } else if (!ensureReady()) {
        return;
      }
      if (active === want) return;
      active = want;
      glCanvas.style.visibility = want ? '' : 'hidden';
    },
    hasSharpAnchor: () => !!(inited && ready && !lost && sharpAnchorSlot && sharpAnchorSlot.sharpTex && sharpAnchorMeta),
    invalidateSharpAnchor: clearAnchor,
    captureRingAnchor,
    hasRingAnchor: (key) => !!(inited && ready && !lost && key && ringAnchorMeta && ringAnchorMeta.key === key && ringAnchorSlots[0]?.sharpTex),
    invalidateRingAnchor: clearRingAnchor,
    reproject(args) {
      if (!inited || !ready || lost) return false;
      const { W, H, dpr, cx, cy, Rpx, chart = 'disc', uhpAngle = 0, zoom = 1, deep = null, motion = null, reprojPsu = null } = args || {};
      if (!sharpAnchorSlot || !sharpAnchorSlot.sharpTex || !sharpAnchorMeta || !reprojPsu || !W || !H || deep) return false;
      const meta = sharpAnchorMeta;
      if (meta.W !== W || meta.H !== H || meta.dpr !== dpr) return false;
      const G = chartGeomAt(chart, W, H, uhpAngle, cx, cy, Rpx, zoom, deep);
      if (G.chartId !== meta.chartId || (G.chartId !== 0 && G.chartId !== 2)) return false;
      if (G.chartId === 0 ? !flowDiscFastP : !flowChartP) return false;
      const wPx = Math.max(2, Math.round(W * dpr)), hPx = Math.max(2, Math.round(H * dpr));
      if (glCanvas.width !== wPx || glCanvas.height !== hPx) return false;
      if (!active) { glCanvas.style.visibility = ''; active = true; }
      activeChartSlot = sharpAnchorSlot;
      chartSrcFlipped = !!meta.flipped;
      const srcRect = [meta.cx, H - meta.cy, meta.Rpx, 1.0];
      const useBlur = !!(motion && motion.open > 0 && (!motion.gate || motion.gate <= 0));
      const travel = useBlur ? computeMotionTravel('H', G, W, H, G.Rpx, motion) : 0;
      gpuTimer.beginFrame(true);
      try {
        if (useBlur && travel >= 1.5) {
          const rRamp = blurOnsetRamp(travel);
          const rMotion = rampedMotion(motion, rRamp);
          const info = applyFastBlur({ isEuclid: false, G, gW: W, gH: H, scalePx: G.Rpx, dstW: wPx, dstH: hPx, dpr, motion: rMotion, travelPx: travel * rRamp, reprojPsu, srcRect });
          if (!info) return false;
          setBlurMetaFromInfo(info, motion.passes === 1 ? 1 : 2, motion.taps || 12);
        } else {
          const runPass = G.chartId === 0 ? runFastDiscBlurPass : runChartBlurPass;
          runPass(sharpAnchorSlot.sharpTex, null, wPx, hPx, {
            G, gW: W, gH: H, motion: null, tau0: 0, tau1: 0, taps: 1,
            srcFlipY: chartSrcFlipped ? 1 : 0, srcLinear: sharpAnchorSlot.sharpSrgb ? 1 : 0, dstLinear: 0, dpr, reprojPsu, srcRect,
          });
          gl.bindVertexArray(null);
          gl.bindTexture(gl.TEXTURE_2D, null);
          resetBlurMeta();
        }
      } finally {
        gpuTimer.endFrame();
      }
      lastDrewCones = meta.drewCones; lastDrewLines = meta.drewLines; lastDrewSegs = meta.drewSegs;
      lastDrewIdeal = meta.drewIdeal; lastDrewOverlay = meta.drewOverlay;
      lastDrsScale = meta.drsScale; lastPxPerCss = meta.pxPerCss; lastSphereFaceSize = 0;
      drewDefaultFboThisFrame = true;
      return true;
    },
    render(args) {
      if (!ensureReady()) return false;
      lastSphereArgs = null; lastSphereFaceSize = 0; lastArgs = args;
      gpuTimer.beginFrame(Boolean(args && args.motion && args.motion.open > 0));
      try { return drawFrame(args); } finally { gpuTimer.endFrame(); }
    },
    renderSphere(args) {
      clearAnchor();
      noteRest();
      if (!flag('sphere.gl') || !args || !args.W || !args.H || !ensureReady() || !ready || lost) return false;
      if (!spherePass) spherePass = createSphereCubemapPass(gl, emptyVao, { asyncCompile, onReady: onShadersReady });
      if (!spherePass) return false;
      const { W, H, dpr } = args;
      ensureCanvasActive(Math.max(2, Math.round(W * dpr)), Math.max(2, Math.round(H * dpr)));
      const lowTier = lowTierNow();
      gpuTimer.beginFrame(Boolean(args && args.motion && args.motion.open > 0));
      let info = null;
      try { info = spherePass.render({ ...args, lowTier }); } finally { gpuTimer.endFrame(); }
      if (!info) return false;
      lastArgs = null; lastSphereArgs = args;
      lastSphereBaseFaceSize = info.faceSize || (spherePass ? spherePass.faceSize : 0) || 0;
      lastSphereFaceSize = info.effectiveFaceSize || lastSphereBaseFaceSize;
      lastSpherePpt = Number.isFinite(info.ppt) && info.ppt > 0 ? info.ppt : 1.0;
      lastBlurActive = !!info.blurActive; lastBlurPasses = info.blurPasses || 0;
      lastBlurTaps = info.blurTaps || 0; lastBlurEffectiveTaps = info.effectiveTaps || lastBlurTaps;
      lastBlurSteps = info.blurSteps > 0 ? info.blurSteps : (lastBlurActive ? 1 : 0);
      lastBlurJitter = !!info.blurJitter; lastMarksInTex = info.marksInTex !== false;
      lastDrewCones = lastDrewLines = lastDrewSegs = lastDrewOverlay = true; lastDrewIdeal = false;
      lastDrsScale = 1.0; lastPxPerCss = dpr;
      drewDefaultFboThisFrame = true;
      return true;
    },
    prepareMeshTarget(w, h, warm = null) {
      if (active || !(w >= 2 && h >= 2) || !ensureReady()) return;
      const slot = meshSlot(w, h);
      if (!warm) {
        prepareMeshCopy(slot);
        // Allocate the probe pyramid before the first measurement. The
        // first sample still comes from the real frame, after the shutter.
        ensurePixelProbe();
      } else if (slot !== sharpAnchorSlot && warm(gl, slot.sharpFbo, w, h)) {
        linearMeshSource(slot);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.bindVertexArray(null);
        gl.bindTexture(gl.TEXTURE_2D, null);
      }
    },
    prepare2DTargets(w, h, fullW = w, fullH = h, dpr = poolDpr, patSizes = null) {
      if (!ensureReady()) return;
      if (fullW >= 2 && fullH >= 2) {
        ensureDrsPools(fullW, fullH, dpr);
        // (the copy of the picture that the shutter reads in linear light, 19 MB at the iPad's size: here, and not in the
        // first frame of a drag)
        ensureSrgbLinSlot(fullW, fullH);
      }
      if (Array.isArray(patSizes) && patSizes.length) {
        if (flowBlur && flowBlur.prepareUploadSizes) flowBlur.prepareUploadSizes(patSizes);
        else if (flowBlur && flowBlur.prepareTargets && w >= 2 && h >= 2) flowBlur.prepareTargets(w, h);
        let idx = 0;
        for (const pair of patSizes) {
          if (!pair) continue;
          const sw = Math.round(pair[0]), sh = Math.round(pair[1]);
          if (sw >= 2 && sh >= 2) ensureChartSlot(chartUploadSlots, idx++, sw, sh, true, true);
        }
      } else if (w >= 2 && h >= 2) {
        if (flowBlur && flowBlur.prepareUploadTiers) flowBlur.prepareUploadTiers(w, h, [1.0, 0.78, 0.60]);
        else if (flowBlur && flowBlur.prepareTargets) flowBlur.prepareTargets(w, h);
        for (let i = 0; i < 3; i++) {
          const sc = [1.0, 0.78, 0.60][i];
          ensureChartSlot(chartUploadSlots, i, Math.round(w * sc), Math.round(h * sc), true, true);
        }
      }
    },
    blurCanvas2D(args) {
      if (!ensureReady()) return false;
      lastSphereFaceSize = 0;
      gpuTimer.beginFrame(Boolean(args && args.motion && args.motion.open > 0));
      try { return blurCanvas2D(args); } finally { gpuTimer.endFrame(); }
    },
    beginGpuFrame: (isMoving = false) => gpuTimer.beginFrame(isMoving),
    endGpuFrame: () => gpuTimer.endFrame(),
    getGpuMetrics: () => gpuTimer.getMetrics(),
    resetGpuMonitor: () => gpuTimer.resetTimer(),
    warmSphereMarks: (args) => (ensureReady() && spherePass && spherePass.warmMarks ? spherePass.warmMarks({ ...args, lowTier: lowTierNow() }) : false),
    warmSpherePass(args = {}) {
      if (!flag('sphere.gl') || !ensureReady() || !ready || lost) return false;
      if (!spherePass) spherePass = createSphereCubemapPass(gl, emptyVao, { asyncCompile, onReady: onShadersReady });
      if (!spherePass || !spherePass.warmPipelines) return false;
      return spherePass.warmPipelines({ ...args, lowTier: lowTierNow() });
    },
    /** The small targets the page reads its own picture by, made at rest and not in the first moving frame (1.6 ms). */
    warmPixelProbe: () => (ensureReady() ? ensurePixelProbe() : false),
    kickPixelProbe,
    pollPixelProbe,
    hasPixelProbePending: () => Boolean(probePending[0] || probePending[1]),
    markDefaultFboDrawn: () => { drewDefaultFboThisFrame = true; },
    /** A frame that went to this canvas with no shutter, drawn by another pass (domain-gl.js): rest, to the soft end. */
    noteSharpFrame: noteRest,
    clearDefaultFboDrawn: () => { drewDefaultFboThisFrame = false; },
    redraw() {
      if (!active || !inited || !ready || lost) return;
      if (lastSphereArgs && spherePass) {
        if (spherePass.render({ ...lastSphereArgs, motion: null, lowTier: lowTierNow() })) drewDefaultFboThisFrame = true;
        return;
      }
      if (lastArgs) drawFrame({ ...lastArgs, motion: null, lod: 0, drsTier: 0 });
    },
  };
}
