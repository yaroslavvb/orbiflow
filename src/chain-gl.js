// chain-gl.js — WebGL2 instanced ribbon renderer + 2-pass flow blur for hyperbolic Voronoi chainmail
// and 2D-uploaded prints on <canvas class="chain-gl">, supporting Poincaré disc, upper half-plane, and Klein disc.

import { createFlowBlurPass, setLatticeUniforms } from './vendor/motion/flow-blur.js';
import { psuMaxTravel, eMaxTravelPx, genDelta } from './vendor/motion/motion-60hz.js';
import { finerKept, isNearer, subdivideH2, subdivideE2 } from './smooth.js';
import { chartGeom, chartGeomAt } from './chart.js';
import { bindDeepUniforms } from './hyp-deep-zoom.js';
import { bindRadialUniform } from './radial-chart.js';
import { defineFlag, flag } from './flags.js';
import { defineKnob, knob } from './knobs.js';
import { createSphereCubemapPass } from './sphere-gl.js';
import { createChainGpuTimer } from './gpu-monitor.js';
import { nowMs, touchScreen } from './browser.js';
import { createKagomeCells } from './kagome-geom.js';
import {
  SRGB_GLSL, QUAD_VS, compileProgramBatch, createGlBuffer, createColorTex, uploadCanvasTex, attachTex2D, clearTarget, createLruPool,
  probeFormat, safeDel, sizeCanvas, askAhead
} from './gl-utils.js';
import { shaderCompile } from './shader-compile.js';
import { drawFirst, forgetTurns, nameOfTexts, turnsOf } from './first-draw.js';
import { theLinks } from './card-programs.js';
import { strandsShutter, moversOf } from './plan-pane.js';
import { programsAhead, programsAtOnce } from './programs-ahead.js';
import {
  GROUND_VS, GROUND_FS, RIBBON_VS, RIBBON_FS, DOT_VS, DOT_FS, BAND_FIELD_VS, BAND_FIELD_DOT_VS, BAND_FIELD_FS, LINE_FIELD_FS,
  CONE_VS, CONE_FS, FUNNEL_VS, FUNNEL_FS, FUNNEL_CUFF_FS, CUSP_FILL_VS, CUSP_FILL_FS,
  LINE_VS, LINE_FS, FLAT_VS, FLAT_FS, WEAVE_VS, WEAVE_FS,
  COMMA_VS, COMMA_FS, KAGOME_POLY_VS, KAGOME_POLY_FS,
  FLOW_CHART_VS, FLOW_MAX_TAPS, FLOW_CHART_FS, FLOW_DISC_FAST_FS, FLOW_PLANE_FAST_FS, FLOW_ECHART_FS,
} from './chain-gl-shaders.js';
import { besideZoom } from './exposure.js';
import { TAP_PITCH_PX } from './exposure-spacing.js';
import { WAY_PARTS, isDiscChart, echartOf, chartTravelPx, chartWay, chartSlides, zoomGrowth } from './e-chart-motion.js';
import { fromAnchor, placeAt, setBall } from './ball-near.js';
import {
  resolveBlurPlan, exposureSpan, rampedMotion, ringTravelPx, psuMul4, genExp4, uhpMob4, uhpMaxTravelPx, bandMaxTravelPx, discMaxTravelPx, fillPlaneTapMats,
  decimateClosedPoly, ID3, buildCommaMeshData, buildHypFillMeshData, buildLightFillMeshData, isCollapsedPoly, buildStripData,
  DRS_TIERS,
  blurCapOf, tier0BlurCapOf, blurOnsetRamp, tierScaleOf,
} from './chain-gl-geom.js';
import { CONE_FLOATS, LINE_FLOATS, WEAVE_FLOATS, WEAVE_SEGS, WEAVE_VERTS, LINE_STRIP_SEGS, LINE_STRIP_VERTS } from './chain-gl-insts.js';
import { renderSceneContent, programsOfScene } from './chain-gl-layers.js';
import { createTileSheets, SHEET_FILL_VS, SHEET_FILL_FS, SHEET_LINE_VS, SHEET_LINE_FS } from './chain-gl-sheets.js';
import { FLOW_DEEP_FS, bindDeepWay, deepTravelPx } from './chain-gl-deep.js';
import { KEPT_FS, KEPT_DEEP_FS, KEPT_MOMENTS, createKeptPictures, stepAtMiddle } from './chain-gl-kept.js';
import { createPixelProbe } from './chain-gl-probe.js';
import { conesByFeature } from './paint-2d.js';

import { perf } from './perf.js';
import { soon } from './loop.js';
import { DISC_ID, UHP_ID, KLEIN_ID, BAND_ID } from './chart-ids.js';

const NONE = Object.freeze([]);
const EMPTY_SET = new Set();

/**
 * The last picture shown again, moved, in place of a drawn one (reproject) is read between its pixels, and that alone takes three
 * tenths off its sharpness. Under a blur this long, CSS px, it is not seen. Until Thu 24 Dec 2026 it was shown under any blur and
 * under none: in a slow turn about a point the picture was soft at every step and sharp again as the turn ended.
 */
const MOVED_LEAST_BLUR_PX = 1;

defineFlag('sphere.gl', true, { desc: 'Hardware WebGL2 spherical cubemap renderer with exact SO(3) coprime 2-pass tent motion blur' });
defineFlag('weave.gl', true, { desc: 'Native WebGL2 analytic plain Weave renderer during motion' });
defineFlag('commas.gl', true, { desc: 'Native WebGL2 instanced smooth Commas renderer during motion' });
defineFlag('commas.glRest', true, { desc: 'Render Commas/Scrolls/Pinwheels in WebGL2 at rest as well as in motion' });

defineKnob('chain.blurTaps', [12, 8, 6], 12);
defineKnob('chain.blurPasses', [2, 1], 2);
/** Whether the governor has taken the quality down: the globe then holds its picture at a smaller size (sphere-gl.js). */
const lowTierNow = () => (knob('chain.blurTaps') || 12) < 12;
/**
 * The finer strips of the strands (finerStrip) are made for so many points in a picture of a view that moves, and one strand's over that; the others keep theirs, half a px off at the most, until the next one.
 * As a zoom passed a doubling all of them came in one picture: 13 ms more for seventeen 2s, a late frame (Fri 25 Dec 2026). The picture at rest, which always follows (page-lod.js, finishRestTimer), makes what is left.
 */
const FINER_A_PICTURE = 1000;

export function createChainGL(overlayCanvas, opts = {}) {
  if (typeof document === 'undefined' || !overlayCanvas) return null;
  const asyncCompile = !!(opts && opts.asyncCompile);
  const tellReady = opts && typeof opts.onReady === 'function' ? opts.onReady : null;
  // A picture is warmed once, at its first rest (page-draw2.js), and that may come before the programs. What was asked of
  // a ball then is done as they come, this painter's own and after them the globe's. It was lost: the first press on
  // Peirce's square, or on another of the ball's sheets, showed the canvas's picture, of wider bands, until its programs came.
  // (And what the flick of a hyperbolic picture is read from: prepareFlick.)
  let warmAsked = null, flickAsked = false;
  const onShadersReady = () => { if (warmAsked) warmSpherePass(warmAsked); prepareFlick(); if (tellReady) tellReady(); };
  // Opening the context waits for whatever the card is at, 5 to 380 ms. An owner that is told when a picture wants it opens
  // it between two (open): the picture is painted on the canvas until then, as it is while the programs compile.
  const tellWanted = opts && typeof opts.onWanted === 'function' ? opts.onWanted : null;
  const isUnderHand = opts && typeof opts.isUnderHand === 'function' ? opts.isUnderHand : () => false;     // (whether a hand moves the picture)
  let compileJob = null;
  const cancelAsyncJobs = () => {
    if (compileJob) { compileJob.cancel(); compileJob = null; }
    laterDraws.length = 0; underNext = null;
    chartShutter.forget(); deepShutter.forget(); fieldPrograms.forget(); kept.lost();
  };
  const glCanvas = document.createElement('canvas');
  glCanvas.className = 'chain-gl';
  glCanvas.setAttribute('aria-hidden', 'true');
  glCanvas.style.visibility = 'hidden';

  const openContext = () => {
    try {
      return askAhead(glCanvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, depth: false, stencil: false }));
    } catch {
      return null;
    }
  };

  const isDomCanvas = typeof HTMLCanvasElement !== 'undefined' && overlayCanvas instanceof HTMLCanvasElement;
  let gl = null;
  let inited = false, failed = false;
  let canUse = false;
  if (!isDomCanvas) {
    if (overlayCanvas.parentElement) overlayCanvas.parentElement.insertBefore(glCanvas, overlayCanvas);
    gl = openContext();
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

  const {
    ensurePixelProbe, kickPixelProbe, pollPixelProbe, hasPixelProbePending, resetPixelProbe, markDefaultFboDrawn, clearDefaultFboDrawn,
  } = createPixelProbe({ canvas: glCanvas, getGl: () => gl, isReady: () => ready && !lost, isActive: () => active });

  const isSrgbFboSupported = () => {
    if (srgbFboCap === null) srgbFboCap = probeFormat(gl, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE);
    return srgbFboCap;
  };

  let poolDpr = 1, blurScales = DRS_TIERS.slice();
  let bandFieldP = null, bandDotP = null, lineFieldP = null;   // (made ahead of the first field: fieldPrograms)
  let groundP, ribbonP, dotP, coneP, funnelP, funnelCuffP, cuspFillP, lineP, flatP, weaveP, commaP, kagomePolyP, flowChartP, flowDiscFastP, flowPlaneFastP, sheetFillP, sheetLineP;
  let emptyVao, sheetInstVbo, instVbo, fineInstVbo, loInstVbo, midInstVbo, tinyInstVbo, dotVbo, dotSlot, coneVbo, coneVao, funnelVbo, funnelVao, cuspVbo, cuspVao, lineVbo, lineVao, lineStripVbo, lineStripVao, lineLongVao, flatVbo, flatVao;
  let weaveStripVbo, weaveInstVbo, weaveVao, kagomeVbo, kagomeVao;
  let flowBlur = null, spherePass = null, lastSphereArgs = null;
  const chartSlots = [], meshSlots = [], chartUploadSlots = [], ringAnchorSlots = [];
  let flowEChartP = null, flowDeepP = null;   // (made ahead of the frame that needs them: chartShutter and deepShutter)
  const echartWay = new Float32Array(16 * WAY_PARTS), echartGrown = new Float32Array(WAY_PARTS), echartSlid = new Float32Array(4 * WAY_PARTS);
  let meshCopy = null, gather = null, externalTmpSlot = null, srgbLinSlot = null, activeChartSlot = null, chartSrcFlipped = false, sharpAnchorSlot = null, sharpAnchorMeta = null, ringAnchorMeta = null;
  let lastPreparedW = 0, lastPreparedH = 0, lastPreparedDpr = 0;
  let lastBlurActive = false, lastBlurTaps = 0, lastBlurEffectiveTaps = 0, lastBlurPasses = 0, lastBlurJitter = false;
  let lastBlurSteps = 0; // the exposure's length in steps of the frame: 1 for the step's own box, up to 2 with a soft end
  let lastDrewCones = false, lastDrewLines = false, lastDrewSegs = false, lastDrewIdeal = false, lastDrewOverlay = false;
  let lastDrsScale = 1.0, lastSphereFaceSize = 0, lastSphereBaseFaceSize = 0, lastSpherePpt = 1.0, lastMarksInTex = true, lastPxPerCss = 0;

  // The way of the frame drawn before, in CSS px over its own step: the soft end of a fast frame's exposure reaches no
  // further back than the picture really came (exposure.js), so the first moving frame after rest has none. Rest is a
  // frame drawn sharp, a pane hidden or drawn by another shutter, or no frame for longer than the pacer itself takes
  // for a new start (motion-60hz.js, FRESH_GAP_FRAMES).
  let stepBeforePx = 0, stepBeforeAt = -Infinity;
  const noteRest = () => { stepBeforePx = 0; kept.forget(); };
  const stepBefore = (motion) => {
    const frameMs = 1000 * (motion && motion.frameT > 0 ? motion.frameT : 1 / 60);
    return nowMs() - stepBeforeAt <= 6.5 * frameMs ? stepBeforePx : 0;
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
    sizeCanvas(glCanvas, wPx, hPx);
    if (!active) { glCanvas.style.visibility = ''; active = true; }
  }

  let instBuf = new Float32Array(256 * 9), fineInstBuf = new Float32Array(256 * 9), loInstBuf = new Float32Array(256 * 9), midInstBuf = new Float32Array(256 * 9), tinyInstBuf = new Float32Array(256 * 9);
  let coneBuf = new Float32Array(256 * CONE_FLOATS), funnelBuf = new Float32Array(64 * 16), cuspBuf = new Float32Array(64 * 16), lineBuf = new Float32Array(128 * LINE_FLOATS);
  let flatBuf = new Float32Array(24), weaveBuf = new Float32Array(256 * WEAVE_FLOATS), kagomeVtxBuf = new Float32Array(4096 * 3);
  const kagEnx = new Float64Array(200), kagEny = new Float64Array(200), kagCells = createKagomeCells();
  const kagCellPool = new Map(), tapsMatBuf = new Float32Array(FLOW_MAX_TAPS * 4);
  const planeJitStep = new Float64Array(4);   // (the plane pass's uJitStep, as fillPlaneTapMats leaves it)
  // (64 outlines at most: room for a new one is made before its strips are, so that the strips let go serve it. But all that this picture has and the last one had: the Ripples of 222222 are 90 outlines, those of seventeen
  // 2s 391, and until Fri 25 Dec 2026 each picture of them made all its strips anew, and near by the finer ones too)
  let pictures = 0;
  const stillDrawn = (entry) => entry.drawn >= pictures - 1, drawnNow = (entry) => { entry.drawn = pictures; return entry; };
  const polyCache = createLruPool(63, recyclePoly, stillDrawn), fillPolyCache = createLruPool(63, freeFill, stillDrawn), stripPool = [];
  let commaCache = new WeakMap(), lastKind = 'H';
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
    fineInstBuf = growBuf(fineInstBuf, need, false, fineInstVbo, 'fineInstBuf');
    loInstBuf = growBuf(loInstBuf, need, false, loInstVbo, 'loInstBuf');
    midInstBuf = growBuf(midInstBuf, need, false, midInstVbo, 'midInstBuf');
    tinyInstBuf = growBuf(tinyInstBuf, need, false, tinyInstVbo, 'tinyInstBuf');
  }
  const ensureWeaveCap = (count) => { weaveBuf = growBuf(weaveBuf, count * WEAVE_FLOATS, false, weaveInstVbo, 'weaveBuf'); };
  const ensureConeCap = (count) => { coneBuf = growBuf(coneBuf, count * CONE_FLOATS, false, coneVbo, 'coneBuf'); };
  const ensureFunnelCap = (count) => { funnelBuf = growBuf(funnelBuf, count * 16, false, funnelVbo, 'funnelBuf'); };
  const ensureCuspCap = (count) => { cuspBuf = growBuf(cuspBuf, count * 16, false, cuspVbo, 'cuspBuf'); };
  const ensureLineCap = (count) => { lineBuf = growBuf(lineBuf, count * LINE_FLOATS, true, lineVbo, 'lineBuf'); };
  const ensureFlatCap = (floats) => { flatBuf = growBuf(flatBuf, floats, true, flatVbo, 'flatBuf'); };
  const ensureKagomeCap = (floats) => { kagomeVtxBuf = growBuf(kagomeVtxBuf, floats, false, kagomeVbo, 'kagomeVtxBuf'); };

  const layerCtx = {
    gl,
    instBuf, fineInstBuf, loInstBuf, midInstBuf, tinyInstBuf, coneBuf, funnelBuf, cuspBuf, lineBuf, flatBuf, weaveBuf, kagomeVtxBuf,
    kagEnx, kagEny, kagCellPool, kagCells, _p3, _pA, _pB,
    _frame: {}, _sceneRes: { drewCones: false, drewLines: false, drewSegs: false, drewIdeal: false, bareByRim: false },
    _rimByF: [], _activeStrands: [], _fillStrands: [], _batches: [],
    _strandCounts: { tinyCount: 0, midCount: 0, loCount: 0, hiCount: 0, fineCount: 0, finePx: 0 },
    setChartUniforms,
    ensureInstCap, ensureWeaveCap, ensureConeCap, ensureFunnelCap, ensureCuspCap, ensureLineCap, ensureFlatCap, ensureKagomeCap,
    getPolyEntry, standsOff, finerStrip, finerFill, getFillPolyEntry, getCommaEntry, finerFigure, sheets: createTileSheets(),
    bindInstAttrib, bindDotInstAttrib, bindCommaInstAttrib,
    ribbonWmax: (poly, zWmax) => (poly.wmax || 11.0) * zWmax,
    strandWmaxPad: (poly, zWmax) => (poly.wmax || 11) * zWmax,
  };

  function syncLayerCtxResources() {
    Object.assign(layerCtx, {
      groundP, ribbonP, dotP, coneP, funnelP, funnelCuffP, cuspFillP, lineP, flatP, weaveP, commaP, kagomePolyP, sheetFillP, sheetLineP,
      emptyVao, sheetInstVbo, instVbo, fineInstVbo, loInstVbo, midInstVbo, tinyInstVbo, coneVbo, coneVao, funnelVbo, funnelVao, cuspVbo, cuspVao,
      lineVbo, lineVao, lineStripVao, lineLongVao, flatVbo, flatVao, weaveInstVbo, weaveVao, kagomeVbo, kagomeVao,
      instBuf, fineInstBuf, loInstBuf, midInstBuf, tinyInstBuf, coneBuf, funnelBuf, cuspBuf, lineBuf, flatBuf, weaveBuf, kagomeVtxBuf,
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
    slot.sharpTex = createColorTex(gl, rw, rh, useSharpSrgb);
    if (!isUpload) attachTex2D(gl, slot.sharpFbo, slot.sharpTex);
    if (withTmp) {
      const useTmpSrgb = isSrgbFboSupported();
      slot.tmpTex = createColorTex(gl, rw, rh, useTmpSrgb);
      attachTex2D(gl, slot.tmpFbo, slot.tmpTex);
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
    const blurCap = blurCapOf(wPx, hPx, dpr), tier0Cap = tier0BlurCapOf(wPx, hPx);
    blurScales = DRS_TIERS.map((_, i) => tierScaleOf(i, dpr, i === 0 ? tier0Cap : blurCap));
    if (flowBlur) prepareFlowTiers();
    const useSrgbSlot = isSrgbFboSupported();
    for (let i = 0; i < DRS_TIERS.length; i++) {
      const cap = i === 0 ? tier0Cap : blurCap;
      ensureChartSlot(chartSlots, i, Math.round(wPx * cap * blurScales[i]), Math.round(hPx * cap * blurScales[i]), true, false, useSrgbSlot);
    }
    if (useSrgbSlot) shownTarget = sizeTarget(shownTarget, chartSlots[0].w, chartSlots[0].h, false);
  }

  const tierIdxOf = (drsTier) => (drsTier >= 2 ? 2 : drsTier >= 1 ? 1 : 0);
  const chartSlotAt = (i) => chartSlots[i] || chartSlots[0];

  // ONE LIGHT AT REST AND IN MOTION. A picture that goes through the shutter is painted as the resting one is, every layer
  // mixed over the last by the values as the screen keeps them, and is turned into light only then, for the moments of the
  // exposure to be added up (exposure.js: "averaged as light"). Until Tue 22 Dec 2026 a moving picture was painted straight
  // into a target that mixes light. An edge, a thin line, a piece that fades toward the rim is half its ink and half the
  // ground, and half the light of a blue over black is much lighter than the half of its stored value: the last twentieth
  // of o2's log-radial disc went from L* 20 to 29 in the frame in which a slide began and back in the one in which it
  // ended, and at a slow scroll, whose steps are about where the shutter opens, to and fro. His note of that day, 12:59:
  // "it switches between the regular view and the approximate view, and there's something about approximation that
  // changes the intensity". (On the black ground of Fri 18 Dec 2026 the two ways of mixing are furthest apart.)
  // At a lower tier too it is painted at the screen's own pixels, and its light drawn together in the slot's larger ones: what
  // is half ink and half ground is a pixel wide whatever its size, so a picture painted in larger ones was darker by as much
  // more, and a step of the quality in the middle of a drag was a step of the light (0.7 of L* on oo∗∗ at the iPad's size).
  //   beginAsShown(s)   the target to paint the slot's picture in: one of its own, that keeps its values as the screen does.
  //                     null: the card has no picture in light, or no program to make one, and the slot itself is painted
  //   layAsLight(s)     that picture, as light, in the slot
  let shownTarget = null;
  function beginAsShown(s) {
    activeChartSlot = s;
    chartSrcFlipped = false;
    const w = Math.max(s.w, chartSlots[0].w), h = Math.max(s.h, chartSlots[0].h);
    if (!s.sharpSrgb || !meshCopy || (w > s.w && !gather)) { clearTarget(gl, s.sharpFbo, s.w, s.h); return null; }
    shownTarget = sizeTarget(shownTarget, w, h, false);
    clearTarget(gl, shownTarget.fbo, w, h);
    return shownTarget;
  }
  function layAsLight(s) {
    clearTarget(gl, s.sharpFbo, s.w, s.h);
    const to = { fbo: s.sharpFbo, tex: s.sharpTex, w: s.w, h: s.h };
    linearizeTex(shownTarget.tex, s.w, s.h, to, s.w < shownTarget.w ? shownTarget : null);
  }

  function captureRingAnchor(sourceCanvas, key, tx, patScale = 1.0) {
    if (!ensureReady() || lost || !sourceCanvas || !sourceCanvas.width || !sourceCanvas.height || !key) return false;
    const sw = Math.max(2, sourceCanvas.width | 0), sh = Math.max(2, sourceCanvas.height | 0);
    const s = ensureChartSlot(ringAnchorSlots, 0, sw, sh, true, true);
    uploadCanvasTex(gl, s.sharpTex, sourceCanvas);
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
    uploadCanvasTex(gl, s.sharpTex, sourceCanvas);
    return true;
  }

  // (the one-pass blur's turn: it goes on by one with every such pass, so that the grain is another one each frame)
  let jitTurn = 0;
  function setJitter(u, jit) {
    if (jit) jitTurn = (jitTurn + 1) & 63;
    gl.uniform2f(u.uJit, jit ? 1 : 0, jit ? jitTurn : 0);
  }

  // Each pass of a steady slide reads the very same displacements at every
  // frame. Keep both lists, independent of the picture, never a prior pose.
  const hypTaps = [0, 1].map(() => ({ values: new Float32Array(tapsMatBuf.length) }));
  let preparedTaps = 0;
  // A pass's taps stand at tau0 + (j + phase) * (tau1 - tau0) / taps: in the middle of their parts of the span
  // (phase 0.5), or at their starts (phase 0: the first of two passes, runPlannedBlur). A jittered pass lays them at
  // the starts and each pixel moves on by its own part of a part, in the shader.
  // (`zoomed`: a zoom of the same step beside a slide of the strip or of the half-plane, { stepT, grown }: besideZoom, exposure.js)
  function fillHypTapMats(X, tau0, tau1, taps, jit, isUhp, cosA, sinA, reprojPsu = null, phase = 0.5, zoomed = null) {
    const dt = (tau1 - tau0) / taps, off = jit ? 0 : phase;
    const slot = hypTaps[phase === 0 ? 0 : 1];
    // A reprojected frame also needs its particular anchor, so use scratch
    // space for those. For the ordinary shutter the generator and times
    // determine the transforms completely (also the pole in the half-plane).
    if (!reprojPsu && !zoomed && slot.k === X.k && slot.br === X.br && slot.bi === X.bi &&
        slot.tau0 === tau0 && slot.tau1 === tau1 && slot.taps === taps && slot.off === off &&
        slot.isUhp === isUhp && (!isUhp || (slot.cosA === cosA && slot.sinA === sinA))) {
      preparedTaps += taps;
      return slot.values;
    }
    const out = reprojPsu || zoomed ? tapsMatBuf : slot.values;
    for (let j = 0; j < taps; j++) {
      const at = tau0 + (j + off) * dt, tau = zoomed ? zoomed.stepT * besideZoom(at / zoomed.stepT, zoomed.grown) : at;
      let m = isUhp ? uhpMob4(X, tau, cosA, sinA) : genExp4(X, tau);
      if (!isUhp && reprojPsu) m = psuMul4(reprojPsu, m);
      const o = j * 4;
      out[o] = m[0]; out[o + 1] = m[1]; out[o + 2] = m[2]; out[o + 3] = m[3];
    }
    if (!reprojPsu && !zoomed) Object.assign(slot, { k: X.k, br: X.br, bi: X.bi, tau0, tau1, taps, off, isUhp, cosA, sinA });
    return out;
  }

  function beginBlurPass(progObj, srcTex, dstFbo, dstW, dstH, { gW, gH, srcFlipY, srcLinear, dstLinear, phase = 0.5 }) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, dstFbo);
    gl.viewport(0, 0, dstW, dstH);
    gl.disable(gl.SCISSOR_TEST);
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
  // the picture's rectangle and the source's, and the point that a zoom leaves where it is (disc.js, withZoomStep).
  const setZoomPivot = (u, motion, Rpx) => { const at = motion && motion.zoomAbout; gl.uniform2f(u.uZoomPivot, at ? at[0] / Rpx : 0, at ? -at[1] / Rpx : 0); };
  function setDiscBlurUniforms(u, chartId, G, gH, dstFbo, dpr, srcRect, motion) {
    setZoomPivot(u, motion, G.Rpx);
    if (u.uApplyRim !== undefined && u.uApplyRim !== null) gl.uniform1f(u.uApplyRim, dstFbo === null ? 1.0 : 0.0);
    if (u.uDpr !== undefined && u.uDpr !== null) gl.uniform1f(u.uDpr, dpr);
    if (chartId !== null) gl.uniform1i(u.uChart, chartId);
    gl.uniform4f(u.uRect, G.cx, gH - G.cy, G.Rpx, 0);
    if (u.uSrcRect !== undefined && u.uSrcRect !== null) {
      gl.uniform4f(u.uSrcRect, srcRect ? srcRect[0] : 0, srcRect ? srcRect[1] : 0, srcRect ? srcRect[2] : 0, srcRect ? srcRect[3] : 0);
    }
  }

  function runChartBlurPass(srcTex, dstFbo, dstW, dstH, opts) {
    const { G, gW, gH, motion, tau0, tau1, taps, srcFlipY, srcLinear = 0, dstLinear = 0, dpr = poolDpr, jit = false, reprojPsu = null, srcRect = null, phase = 0.5 } = opts;
    const u = beginBlurPass(flowChartP, srcTex, dstFbo, dstW, dstH, { gW, gH, srcFlipY, srcLinear, dstLinear, phase });
    setDiscBlurUniforms(u, G.chartId, G, gH, dstFbo, dpr, srcRect, motion);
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
    if (u.uJit) setJitter(u, jit);
    const useFast = gate <= 0 && u.uFast !== undefined && u.uTapsMat;
    if (u.uFast !== undefined && u.uFast !== null) gl.uniform1i(u.uFast, useFast ? 1 : 0);
    if (useFast) {
      const straight = G.chartId === UHP_ID || G.chartId === BAND_ID, zoomed = straight && motion.zoomLog && motion.step > 1e-6 ? { stepT: motion.step, grown: motion.zoomLog } : null;
      gl.uniform4fv(u.uTapsMat, fillHypTapMats(X, tau0, tau1, taps, jit, straight, G.cosA, G.sinA, reprojPsu, phase, zoomed));
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function runFastDiscBlurPass(srcTex, dstFbo, dstW, dstH, opts) {
    const { G, gW, gH, motion, tau0, tau1, taps, srcFlipY, srcLinear = 0, dstLinear = 0, dpr = poolDpr, jit = false, reprojPsu = null, srcRect = null, phase = 0.5 } = opts;
    const u = beginBlurPass(flowDiscFastP, srcTex, dstFbo, dstW, dstH, { gW, gH, srcFlipY, srcLinear, dstLinear, phase });
    setDiscBlurUniforms(u, null, G, gH, dstFbo, dpr, srcRect, motion);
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
    setJitter(u, jit);
    gl.uniform4fv(u.uTapsMat, fillHypTapMats(X, tau0, tau1, taps, jit, false, 1, 0, reprojPsu, phase));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function runFastPlaneBlurPass(srcTex, dstFbo, dstW, dstH, opts) {
    const { G, gW, gH, scalePx, motion, tau0, tau1, taps, srcFlipY, srcLinear = 0, dstLinear = 0, jit = false, phase = 0.5 } = opts;
    const u = beginBlurPass(flowPlaneFastP, srcTex, dstFbo, dstW, dstH, { gW, gH, srcFlipY, srcLinear, dstLinear });
    const lat = motion.lattice, latMode = lat ? (lat.mode || 0) : 0;
    gl.uniform4f(u.uRect, G.cx, gH - G.cy, scalePx, latMode);
    setLatticeUniforms(gl, u, latMode > 0 ? lat : null);
    gl.uniform1i(u.uTaps, taps);
    setJitter(u, jit);
    const pureTrans = fillPlaneTapMats(tapsMatBuf, planeJitStep, motion.X, tau0, tau1, taps, jit ? 0 : phase, scalePx, opts.z0 || 0, opts.z1 || 0, opts.baseTheta || 0, motion.step > 1e-6 ? motion.step : 0);
    gl.uniform1i(u.uPureTrans, pureTrans ? 1 : 0);
    gl.uniform4f(u.uJitStep, planeJitStep[0], planeJitStep[1], planeJitStep[2], planeJitStep[3]);
    gl.uniform4fv(u.uTapsMat, tapsMatBuf);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function runDeepBlurPass(srcTex, dstFbo, dstW, dstH, opts) {
    const { gW, gH, taps, srcFlipY, srcLinear = 0, dstLinear = 0, jit = false, phase = 0.5 } = opts;
    const u = beginBlurPass(flowDeepP, srcTex, dstFbo, dstW, dstH, { gW, gH, srcFlipY, srcLinear, dstLinear, phase });
    bindDeepWay(gl, u, opts);
    gl.uniform1i(u.uTaps, taps);
    setJitter(u, jit);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // Programs apart from the batch of initResources, made ahead of the picture that needs them (programs-ahead.js): not every
  // one does, and a card that refuses them loses no more than what they are for.
  const programsApart = (specs, furnish) => (asyncCompile ? programsAhead : programsAtOnce)({ context: () => gl, specs, furnish });
  // The flat pattern's shutter on the projective chart and on Riemann's sphere (e-chart-motion.js; FLOW_ECHART_FS). A frame
  // that comes before it is drawn sharp: linked in the first frame that asked for it, it held that one for 75 to 98 ms.
  const chartShutter = programsApart([[FLOW_CHART_VS, FLOW_ECHART_FS]], ([program]) => {
    flowEChartP = program;
    // (its two passes, each in a turn: into a picture in light, and onto the canvas; where one is shown there, under the next at rest: firstDraw)
    return ['light', 'canvas'].map((way) => () => {
      const draw = () => drawFirst(gl, emptyVao, program, { into: kindOf(way) });
      if (way === 'canvas' && active) laterDraws.push({ name: 'flowEChart', way, draw }); else draw();
    });
  });
  // And that of a hyperbolic picture past 16 times (chain-gl-deep.js): asked for from a zoom of DEEP_AHEAD on, by the pictures of the zoom itself, for a hand goes through 16 times with no rest before it.
  const deepShutter = programsApart([[FLOW_CHART_VS, FLOW_DEEP_FS]], ([program]) => {
    flowDeepP = program;
    return drawnAhead('flowDeep', program);
  });
  // The fields that the folding painter has drawn here (renderToFbo, bandField and lineField; domain-gl.js, bakeField and bakeLines).
  const fieldPrograms = programsApart([[BAND_FIELD_VS, BAND_FIELD_FS], [BAND_FIELD_DOT_VS, BAND_FIELD_FS], [BAND_FIELD_VS, LINE_FIELD_FS]], (programs) => {
    [bandFieldP, bandDotP, lineFieldP] = programs;
    Object.assign(layerCtx, { bandFieldP, bandDotP, lineFieldP });
    return [];
  });

  // The pictures before the one in hand, for the exposure of a flick (runPlannedBlur).
  const kept = createKeptPictures({
    gl: () => gl, begin: beginBlurPass, fit: (T, w, h) => sizeTarget(T, w, h, true),
    programs: programsApart([[FLOW_CHART_VS, KEPT_FS]], ([program]) => drawnAhead('flowKept', program)),
    deepPrograms: programsApart([[FLOW_CHART_VS, KEPT_DEEP_FS]], ([program]) => drawnAhead('flowKeptDeep', program)),
  });
  /** The first draws of a pass of the shutter, each in a turn: into a picture in light, and onto the canvas; where one is shown there, under the next picture at rest, which is asked for. */
  function drawnAhead(name, program) {
    return ['light', 'canvas'].map((way) => () => {
      const draw = () => drawFirst(gl, emptyVao, program, { into: kindOf(way) });
      if (way === 'light' || !active) { draw(); return; }
      laterDraws.push({ name, way, draw });
      soon(`chain-gl.${name}`, () => firstDraw([keyOf({ name, way })]));
    });
  }
  const prepareFlick = () => { if (flickAsked && ready && lastPreparedW >= 2 && isSrgbFboSupported()) kept.prepare(lastPreparedW, lastPreparedH); };

  // `echart`: e-chart-motion.js, echartOf; the motion's sphere turn is `motion.omega` (page-motion.js, buildFrameMotion), its
  // lattice in CSS px of the plane chart's scale (scaleE), which this pass takes back to plane units.
  function runEChartBlurPass(srcTex, dstFbo, dstW, dstH, opts) {
    const { gW, gH, motion, echart, tau0, tau1, taps, srcFlipY, srcLinear = 0, dstLinear = 0, srcTransparent = 0, jit = false, phase = 0.5 } = opts, { near, cx, cy, Rpx } = echart;
    const u = beginBlurPass(flowEChartP, srcTex, dstFbo, dstW, dstH, { gW, gH, srcFlipY, srcLinear, dstLinear, phase });
    if (u.uSrcTransparent !== undefined && u.uSrcTransparent !== null) gl.uniform1f(u.uSrcTransparent, srcTransparent ? 1.0 : 0.0);
    gl.uniform1f(u.uShade, opts.shade && !dstFbo ? 1.0 : 0.0);      // (by the pass that comes to the screen, once)
    const z0 = opts.z0 || 0, z1 = opts.z1 || 0;
    // (a place is told from the disc's middle, in its radii, and on the ball from its record's anchor, in px)
    if (near) {
      const about = motion.zoomAbout;
      setBall(gl, u, near);
      gl.uniform4f(u.uRect, near.at[0], gH - near.at[1], 1, echart.id);
      // (with no zoom any place does, and it is the anchor. Beside the ball's own middle, thirty thousand million px off a hundred million times in, a place of the picture has no digits left, and every moment from outside of it was taken from one spot)
      gl.uniform2f(u.uZoomPivot, ...(about ? fromAnchor(near, cx + about[0], cy + about[1]) : [0, 0]));
    } else {
      gl.uniform4f(u.uRect, cx, gH - cy, Rpx, echart.id);
      gl.uniform1f(u.uParam, echart.param);
      setZoomPivot(u, motion, Rpx);
    }
    // (of the picture's corners the one farthest from the ball: there the ground is)
    gl.uniform2f(u.uGround, 2 * cx <= gW ? 1 - 1 / gW : 1 / gW, 2 * cy >= gH ? 1 - 1 / gH : 1 / gH);
    gl.uniform2f(u.uZoomSpan, z0, (z1 - z0) / taps);
    gl.uniform1fv(u.uGrown, zoomGrowth(z0, z1, echartGrown));
    gl.uniform1f(u.uGrownAll, Math.expm1(opts.zAll || 0));
    gl.uniform1f(u.uPast, echart.past || 0);
    gl.uniformMatrix4fv(u.uWay, false, chartWay(echart, motion.X, motion.omega, tau0, tau1, echartWay));
    const slides = chartSlides(echart, motion.X, tau0, tau1, echartSlid);
    gl.uniform1f(u.uSlides, slides ? 1.0 : 0.0);
    if (slides) gl.uniform4fv(u.uSlid, slides);
    const lat = motion.lattice, k = 1 / (echart.scaleE > 0 ? echart.scaleE : 1);
    const uc = [(0.5 * gW - cx) / Rpx, (cy - 0.5 * gH) / Rpx], r2 = uc[0] * uc[0] + uc[1] * uc[1], s = echart.param / Math.sqrt(1 - r2);
    const wc = near ? placeAt(near, 0.5 * gW, 0.5 * gH)?.w : r2 < 1 ? [s * uc[0], s * uc[1]] : null;
    const mode = lat && lat.mode > 0 && wc ? lat.mode : 0;
    setLatticeUniforms(gl, u, mode > 0 ? lat : null, k);
    gl.uniform4f(u.uLatMode, mode, wc ? wc[0] : 0, wc ? wc[1] : 0, 0);
    gl.uniform1i(u.uTaps, taps);
    setJitter(u, jit);
    gl.uniform1f(u.uDpr, dstW / Math.max(1, gW));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  const isTouchDevice = touchScreen();

  // (`spanPx`: the picture's shorter side, CSS px, by which the soft end's two sizes go: exposure.js)
  const blurPlanFor = (motion, travelPx, spanPx) => {
    const prevStepPx = stepBefore(motion);
    if (!prevStepPx) kept.forget();
    const plan = resolveBlurPlan(motion, travelPx, {
      kTaps: knob('chain.blurTaps') || 12,
      kPasses: knob('chain.blurPasses') || 2,
      adaptive: travelPx > 0,
      allowTent: true,
      isTouch: isTouchDevice,
      prevStepPx,
      spanPx,
    });
    stepBeforePx = plan.stepPx > 0 ? plan.stepPx : 0;
    stepBeforeAt = nowMs();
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
  //
  // A flick over the hyperbolic plane is averaged from the two pictures before it too (chain-gl-kept.js; `seen`: what the picture shows). There this picture
  // and the one before it are first drawn out over the part of the way that one moment stands for, and the last pass lays the moments of the whole.
  function runPlannedBlur(runPass, srcTex, dstFbo, dstW, dstH, tmp, baseArgs, plan) {
    const { G, gW, gH, srcFlipY, srcLinear, dstLinear, reprojPsu, srcRect, motion, seen } = baseArgs;
    const T = plan.span;
    const stepPart = motion && motion.step > 1e-6 ? Math.min(1, T / motion.step) : 1;
    const zLog = ((motion && Number.isFinite(motion.zoomLog)) ? motion.zoomLog : 0) * stepPart;
    const flick = seen && plan.passes === 2 && !zLog && !reprojPsu && srcLinear && tmp.srgb && !dstFbo && kept.isFlick(stepAtMiddle(G, motion), G);
    if (!flick) kept.forget();
    if (plan.passes === 1) {
      runPass(srcTex, dstFbo, dstW, dstH, {
        ...baseArgs, tau0: 0, tau1: T, z0: 0, z1: zLog, zAll: zLog, taps: plan.taps1, jit: plan.jitter, phase: 0.5,
      });
      return { passes: 1, taps: plan.taps1, effective: plan.taps1, jitter: plan.jitter, span: T, moments: plan.taps1, steps: 1 };
    }
    if (flick) {
      const picture = { ...seen, G, W: gW, H: gH }, steps = plan.steps || 1, part = T * steps / KEPT_MOMENTS, most = isTouchDevice ? 24 : FLOW_MAX_TAPS;
      const taps = Math.max(4, Math.min(most, Math.ceil(plan.stepPx * steps / KEPT_MOMENTS / TAP_PITCH_PX))), moments = KEPT_MOMENTS * taps;
      const drawOut = (tex, to, flip = 0) => runPass(tex, to.fbo, to.w, to.h, {
        ...baseArgs, tau0: -part, tau1: 0, z0: 0, z1: 0, zAll: 0, taps, phase: 0.5,
        srcFlipY: flip, srcLinear: 1, dstLinear: 1, jit: false, reprojPsu: null, srcRect: null, baseTheta: 0,
      });
      drawOut(srcTex, tmp, srcFlipY);
      kept.expose({ fbo: null, w: dstW, h: dstH }, tmp.tex, picture, motion, plan, baseArgs.dpr, drawOut);
      kept.keep(srcTex, srcFlipY, tmp.tex, picture, motion, dstW, dstH);
      return { passes: 2, taps: Math.max(KEPT_MOMENTS, taps), effective: Math.floor(moments / steps), jitter: false, span: T, moments, steps };
    }
    const n1 = plan.taps1, n2 = plan.taps2, parts = 1 + (plan.soft > 0 ? plan.soft : 0), zAll = zLog * parts;
    runPass(srcTex, tmp.fbo, tmp.w, tmp.h, {
      ...baseArgs, tau0: 0, tau1: T, z0: 0, z1: zLog, zAll, taps: n1, phase: 0,
      srcFlipY, srcLinear, dstLinear: tmp.srgb ? 1 : 0, jit: false, reprojPsu, srcRect,
    });
    runPass(tmp.tex, dstFbo, dstW, dstH, {
      ...baseArgs, tau0: 0, tau1: parts * T / n1, z0: 0, z1: parts * zLog / n1, zAll, taps: n2, phase: 0.5,
      srcFlipY: 0, srcLinear: tmp.srgb ? 1 : 0, dstLinear, jit: false, reprojPsu: null, srcRect: null, baseTheta: 0,
    });
    return {
      passes: 2, taps: Math.max(n1, n2), effective: parts > 1 ? plan.effective : n1 * n2, jitter: false, span: T,
      moments: n1 * n2, steps: parts > 1 ? plan.steps : 1,
    };
  }

  // The planned blur (runPlannedBlur) of the sharp picture in the active slot onto the screen, by the pass runPass:
  // the chart's, the fast disc's or the plane's. The picture is made linear first when it is not.
  function applyPlannedBlur(runPass, { G, gW, gH, scalePx, dstW, dstH, dpr = poolDpr, motion, travelPx = 0, reprojPsu = null, srcRect = null, baseTheta = 0, echart = null, seen = null }) {
    const s = activeChartSlot || chartSlots[0];
    if (!s || !s.sharpTex || !s.tmpTex || !motion || !(motion.open > 0)) return false;
    const plan = blurPlanFor(motion, travelPx, Math.min(gW, gH));
    const linTex = !s.sharpSrgb ? linearizeTex(s.sharpTex, s.w, s.h) : null;
    const srcTex = linTex || s.sharpTex, srcLinear = linTex || s.sharpSrgb ? 1 : 0;
    const res = runPlannedBlur(
      runPass, srcTex, null, dstW, dstH,
      { fbo: s.tmpFbo, tex: s.tmpTex, w: s.w, h: s.h, srgb: s.tmpSrgb },
      { G, gW, gH, scalePx, motion, echart, srcFlipY: chartSrcFlipped ? 1 : 0, srcLinear, dstLinear: 0, dpr, reprojPsu, srcRect, baseTheta, seen },
      plan,
    );
    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return res;
  }

  /** What a picture shows, as chain-gl-kept.js asks: null where nobody named it, and then the pictures before it are not read. sceneR: how far out its print goes, where it ends in bare ground there (chain-gl-rim.js); 0: it has none. */
  const shown = (key, sceneR = 0) => (key ? { key, sceneR } : null);
  /** The pass that blurs a picture of the plane, of the disc, or of a chart of its own. */
  const blurPassOf = (isEuclid, G) => (isEuclid ? runFastPlaneBlurPass : G.deep ? runDeepBlurPass : G.chartId === DISC_ID ? runFastDiscBlurPass : runChartBlurPass);

  function applyFastBlur(a) {
    if (!a.isEuclid && a.G.chartId !== DISC_ID && !flowChartP) return false;
    return applyPlannedBlur(a.echart ? runEChartBlurPass : blurPassOf(a.isEuclid, a.G), a);
  }

  function unbindAll() {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, null);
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

  function instAttrib(loc, size, strideBytes, offset) {
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, strideBytes, offset);
    gl.vertexAttribDivisor(loc, 1);
  }
  /** An isometry for each instance, by its three rows (instVbo and its smaller kin). */
  const instMat3 = (baseLoc) => { for (let k = 0; k < 3; k++) instAttrib(baseLoc + k, 3, 36, k * 12); };

  /** Corners at location 0; then for each instance `locCount` fours, and a pair where the stride has room for one. */
  function bindInstFloats(vao, quadVbo, instBufObj, locCount, strideBytes) {
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, instBufObj);
    for (let k = 0; k < locCount; k++) instAttrib(1 + k, 4, strideBytes, k * 16);
    if (strideBytes > locCount * 16) instAttrib(1 + locCount, 2, strideBytes, locCount * 16);
  }

  const CORE_PROGRAM_SPECS = [
    [GROUND_VS, GROUND_FS], [RIBBON_VS, RIBBON_FS], [DOT_VS, DOT_FS], [CONE_VS, CONE_FS],
    [FUNNEL_VS, FUNNEL_FS], [FUNNEL_VS, FUNNEL_CUFF_FS], [CUSP_FILL_VS, CUSP_FILL_FS], [LINE_VS, LINE_FS], [FLAT_VS, FLAT_FS],
    [WEAVE_VS, WEAVE_FS], [COMMA_VS, COMMA_FS], [KAGOME_POLY_VS, KAGOME_POLY_FS],
    [FLOW_CHART_VS, FLOW_CHART_FS], [FLOW_CHART_VS, FLOW_DISC_FAST_FS], [FLOW_CHART_VS, FLOW_PLANE_FAST_FS],
    [SHEET_FILL_VS, SHEET_FILL_FS], [SHEET_LINE_VS, SHEET_LINE_FS],
  ];
  // Two more, which put a picture blended in display colours into light (linearizeTex): `meshCopy` pixel for pixel, `gather`
  // where it is drawn together in fewer, larger ones, each of which has the light of those it covers. Where a card refuses
  // them the shutter decodes the raw colour samples itself.
  const LIGHT_PROGRAM_SPECS = [[QUAD_VS, `#version 300 es
    precision highp float;
    uniform sampler2D uSrc;
    out vec4 colour;
    ${SRGB_GLSL}
    void main() {
      vec4 t = texelFetch(uSrc, ivec2(gl_FragCoord.xy), 0);
      colour = t.a > 1e-4 ? vec4(srgbToLin(clamp(t.rgb / t.a, 0.0, 1.0)) * t.a, t.a) : vec4(0.0);
    }`], [QUAD_VS, `#version 300 es
    precision highp float;
    uniform sampler2D uSrc;
    uniform vec2 uStep;   // how many of its pixels one of these spans: not over two
    out vec4 colour;
    ${SRGB_GLSL}
    void main() {
      vec2 lo = floor(gl_FragCoord.xy) * uStep, hi = lo + uStep;
      ivec2 first = ivec2(floor(lo + 1e-4)), last = textureSize(uSrc, 0) - 1;
      vec4 sum = vec4(0.0);
      for (int y = 0; y < 3; y++) for (int x = 0; x < 3; x++) {
        ivec2 at = first + ivec2(x, y);
        vec2 part = min(vec2(at) + 1.0, hi) - max(vec2(at), lo);
        if (part.x <= 1e-4 || part.y <= 1e-4) continue;
        vec4 t = texelFetch(uSrc, min(at, last), 0);
        if (t.a > 1e-4) sum += part.x * part.y * vec4(srgbToLin(clamp(t.rgb / t.a, 0.0, 1.0)) * t.a, t.a);
      }
      colour = sum / (uStep.x * uStep.y);
    }`]];

  function assignCorePrograms(compiled) {
    [
      groundP, ribbonP, dotP, coneP, funnelP, funnelCuffP, cuspFillP, lineP, flatP,
      weaveP, commaP, kagomePolyP, flowChartP, flowDiscFastP, flowPlaneFastP, sheetFillP, sheetLineP,
    ] = compiled;
    syncLayerCtxResources();
  }

  function initResources() {
    cancelAsyncJobs();
    bandFieldP = bandDotP = lineFieldP = null;
    groundP = ribbonP = dotP = coneP = funnelP = funnelCuffP = cuspFillP = lineP = flatP = null;
    weaveP = commaP = kagomePolyP = flowChartP = flowDiscFastP = flowPlaneFastP = sheetFillP = sheetLineP = null;

    emptyVao = gl.createVertexArray();
    instVbo = createGlBuffer(gl, gl.ARRAY_BUFFER, instBuf.byteLength);
    sheetInstVbo = createGlBuffer(gl, gl.ARRAY_BUFFER, 4);
    layerCtx.sheets.forget();
    fineInstVbo = createGlBuffer(gl, gl.ARRAY_BUFFER, fineInstBuf.byteLength);
    loInstVbo = createGlBuffer(gl, gl.ARRAY_BUFFER, loInstBuf.byteLength);
    midInstVbo = createGlBuffer(gl, gl.ARRAY_BUFFER, midInstBuf.byteLength);
    tinyInstVbo = createGlBuffer(gl, gl.ARRAY_BUFFER, tinyInstBuf.byteLength);

    dotSlot = { vao: gl.createVertexArray(), boundVbo: instVbo, boundOff: 0 };
    gl.bindVertexArray(dotSlot.vao);
    dotVbo = createGlBuffer(gl, gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
    instMat3(1);

    coneVao = gl.createVertexArray();
    coneVbo = createGlBuffer(gl, gl.ARRAY_BUFFER, coneBuf.byteLength);
    bindInstFloats(coneVao, dotVbo, coneVbo, 3, CONE_FLOATS * 4);

    funnelVao = gl.createVertexArray();
    funnelVbo = createGlBuffer(gl, gl.ARRAY_BUFFER, funnelBuf.byteLength);
    bindInstFloats(funnelVao, dotVbo, funnelVbo, 4, 64);
    cuspVao = gl.createVertexArray();              // (the cusps' own: the funnels' numbers are read again after them, for their edges)
    cuspVbo = createGlBuffer(gl, gl.ARRAY_BUFFER, cuspBuf.byteLength);
    bindInstFloats(cuspVao, dotVbo, cuspVbo, 4, 64);

    lineVao = gl.createVertexArray();
    lineVbo = createGlBuffer(gl, gl.ARRAY_BUFFER, lineBuf.byteLength);
    bindInstFloats(lineVao, dotVbo, lineVbo, 6, LINE_FLOATS * 4);

    lineStripVbo = makeStripVao(LINE_STRIP_SEGS, new Float32Array(LINE_STRIP_VERTS * 2));
    lineStripVao = gl.createVertexArray();
    bindInstFloats(lineStripVao, lineStripVbo, lineVbo, 6, LINE_FLOATS * 4);

    weaveStripVbo = makeStripVao(WEAVE_SEGS, new Float32Array(WEAVE_VERTS * 2));
    lineLongVao = gl.createVertexArray();          // (a line on the weave's strip of twice the pieces: a radial view's)
    bindInstFloats(lineLongVao, weaveStripVbo, lineVbo, 6, LINE_FLOATS * 4);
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
    lastSphereArgs = null;
    meshCopy = gather = flowEChartP = null;
    chartSlots.length = meshSlots.length = chartUploadSlots.length = ringAnchorSlots.length = 0;
    activeChartSlot = null; chartSrcFlipped = false; clearAnchor(); clearRingAnchor();
    lastPreparedW = lastPreparedH = 0;
    commaCache = new WeakMap();
    srgbFboCap = null;
    isSrgbFboSupported();
    polyCache.clear(); fillPolyCache.clear(); stripPool.length = 0;
    lastKind = 'H';
    resetBlurMeta();
    resetDrewMeta(true);

    if (asyncCompile) {
      ready = false;
      turnsOf(gl).holdWhile((one) => !!one.last && isUnderHand());     // (what the folding painter needs: the strands are up, and nobody waits for it)
      compileJob = shaderCompile.compileBatchAsync(gl, [...CORE_PROGRAM_SPECS, ...LIGHT_PROGRAM_SPECS], {
        label: 'Compiling pattern shaders',
        priority: 1,
        patient: true,                                       // (the canvas has the picture until they are there)
        allowItemError: true,
        isCancelled: () => lost || !gl,
        firstDraws: (idx, made) => dueNow(firstDrawsOf(idx, made)),
        onDone(compiled) {
          compileJob = null;
          if (lost || !gl || compiled.slice(0, CORE_PROGRAM_SPECS.length).includes(null)) return;      // (one of the core refused: no painter)
          assignCorePrograms(compiled);
          [meshCopy, gather] = compiled.slice(CORE_PROGRAM_SPECS.length);
          ready = true;
          onShadersReady();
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
    [meshCopy, gather] = LIGHT_PROGRAM_SPECS.map((spec) => { try { return compileProgramBatch(gl, [spec])[0]; } catch { return null; } });
    [groundP, ribbonP, dotP, coneP, funnelP, funnelCuffP, cuspFillP, lineP, flatP, weaveP, commaP, kagomePolyP, flowChartP, flowDiscFastP, flowPlaneFastP, sheetFillP, sheetLineP, meshCopy, gather]
      .forEach((made, idx) => { if (made) for (const one of firstDrawsOf(idx, made)) one.draw(); });
    ready = true;
  }

  // THE FIRST DRAWS. What the driver draws with it builds at a program's first draw into each kind of picture, 40 to 150 ms apiece on an M5
  // that never saw it, and nothing of any page is shown meanwhile. Until Thu 24 Dec 2026 all of them were sent in one go, 1.0 to 1.25 s of the
  // card, and into a picture in light, where of all these only the shutter draws and the folding painter's atlas: the strands' were built
  // again in the first picture on the canvas, and again under the first move of a hand (his ask of Wed 23 Dec 2026: "drops in frames,
  // hitches"). Now each is a step of its own (first-draw.js). Those that the picture at hand needs come first, at rest and as it moves, and
  // the painter is ready when the card is through with them; the rest are made while the page rests (firstDraw), and the shutter of a chart
  // that comes up at once (prepareShutter).
  //   canvas   what a picture at rest is painted on, and what the shutter's last pass draws on
  //   shown    a picture that keeps its values as the screen does: what moves is painted in it (beginAsShown), and a print's marks (blurCanvas2D)
  //   light    a picture in light: what the shutter reads and its first pass writes, and the folding painter's atlas (renderToFbo)
  const PROGRAM_NAMES = [
    'ground', 'ribbon', 'dot', 'cone', 'funnel', 'funnelCuff', 'cuspFill', 'line', 'flat', 'weave', 'comma', 'kagomePoly',
    'flowChart', 'flowDiscFast', 'flowPlaneFast', 'sheetFill', 'sheetLine', 'meshCopy', 'gather',
  ];
  const isShutter = (name) => name.startsWith('flow'), isCopy = (name) => name === 'meshCopy' || name === 'gather';
  const isFolding = (name) => name.startsWith('fold');                                // (the folding painter's own two: domain-gl.js)
  /** The corners a program reads: draw(vao). (Any that lie as its own do.) */
  function onCorners(name, draw) {
    const bit = [[0, 0, 1], [0.02, 0, 1], [0, 0.02, 1]];
    if (name === 'ribbon') {
      const strip = createStripVao(bit);
      draw(strip.vao);
      recycleStrip(strip);
    } else if (name === 'comma') {
      const { data, vertCount } = buildCommaMeshData([bit], ID3, true, false), mesh = createCommaMeshVao(data, vertCount);
      draw(mesh.vao);
      gl.deleteVertexArray(mesh.vao); gl.deleteBuffer(mesh.vbo);
    } else if (name === 'sheetFill' || name === 'sheetLine') layerCtx.sheets.withCorners(gl, draw);
    else {
      draw({
        dot: dotSlot.vao, cone: coneVao, funnel: funnelVao, funnelCuff: funnelVao, cuspFill: cuspVao, line: lineStripVao, flat: flatVao,
        weave: weaveVao, kagomePoly: kagomeVao,
      }[name] || emptyVao);
    }
  }
  /** The kind of picture that a way draws into, as drawFirst takes it. */
  const kindOf = (way) => (way === 'canvas' ? null : { internal: way === 'light' && isSrgbFboSupported() ? gl.SRGB8_ALPHA8 : gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE });
  /** The first draws with the idx-th program, one into each kind of picture. */
  function firstDrawsOf(idx, made) {
    const name = PROGRAM_NAMES[idx];
    const ways = isCopy(name) ? ['light'] : isShutter(name) ? ['light', 'canvas'] : isSrgbFboSupported() ? ['canvas', 'shown', 'light'] : ['canvas', 'shown'];
    const blend = name === 'ground' || isShutter(name) || isCopy(name) ? null : ['ONE', 'ONE_MINUS_SRC_ALPHA'];
    const [vs, fs] = idx < CORE_PROGRAM_SPECS.length ? CORE_PROGRAM_SPECS[idx] : LIGHT_PROGRAM_SPECS[idx - CORE_PROGRAM_SPECS.length], texts = nameOfTexts(vs, fs);
    return ways.map((way) => ({
      name, way, key: texts + way,
      weight: fs.length,                                                                // (the time goes by this text; the corners' own, as long, takes next to none)
      draw: () => onCorners(name, (vao) => drawFirst(gl, vao, made, { into: kindOf(way), blend })),
    }));
  }

  let told = null;            // the picture at hand, as the pane tells of it: { kind, chart, alone, folds, isBall, names }
  const laterDraws = [], keyOf = ({ name, way }) => `${name} ${way}`;
  /** Does the picture at hand need it, at rest or as it moves? Where nobody told of one, it may. */
  function isNeeded({ name, way }) {
    if (!told) return true;
    if (isCopy(name)) return !!told.kind;
    if (told.folds === 'first') return name === 'fold' + told.kind || (way === 'light' && told.names.has(name));
    if (isFolding(name)) return false;
    if (isShutter(name)) return name === strandsShutter(told.kind, told.chart);
    return way !== 'light' && told.names.has(name) && !(way === 'canvas' && told.alone);
  }
  /** Those of these first draws that the picture waits for. What the folding painter needs for its atlas, where it comes after the strands, goes to the card after them, and the others wait for the page to rest. */
  function dueNow(draws) {
    return draws.filter((one) => {
      if (isNeeded(one)) return true;
      if (told.folds === 'after' && (one.name === 'fold' + told.kind || (one.way === 'light' && told.names.has(one.name)))) turnsOf(gl).add({ ...one, last: true });
      else laterDraws.push(one);
      return false;
    });
  }
  /**
   * The pane tells of its picture while the programs are being made: { kind, chart, alone, folds, isBall, and its parts, as programsOfScene
   * takes them (chain-gl-layers.js) }. kind: '' where nothing of it is drawn here. alone: another painter has the pattern, and these are the
   * marks over it. folds: the folding painter is to have it, 'after' the painter of the strands, or 'first', where that one never draws it.
   */
  function foresee({ kind, chart = '', alone = false, folds = '', isBall = false, ...parts }) {
    told = { kind, chart, alone, folds, isBall, names: kind ? programsOfScene({ kind, alone, ...parts }) : new Set() };
    if (!ready) for (const one of dueNow(laterDraws.splice(0))) turnsOf(gl).add({ ...one, last: false });
  }
  let underNext = null;      // a first draw onto the shown canvas: the next picture at rest is painted over it (beginPicture)
  /**
   * One more first draw, with a program that the picture had no need of: one to a call, and none under a hand or while the card is at one.
   * For a page that rests. True while there may be more. What another chart or print has for a picture that moves comes first, the
   * shutters and then the folding painter's: it is a hand's first move there that would wait, 130 to 290 ms.
   * (None is made by itself onto a canvas that is shown, for the browser would show the empty canvas. What a picture at rest draws with has
   * its first draw there in one, as it is pressed. With a shutter none such draws: so the page paints its picture again, over that draw.)
   * `wanted`: these and no other, the first of them first ('program picture', as in PROGRAM_NAMES and the ways above).
   */
  function firstDraw(wanted = null) {
    if (!ready || lost) return false;
    const turns = turnsOf(gl);
    if (isUnderHand() || turns.busy()) return true;
    const isFree = ({ way }) => way !== 'canvas' || !active, take = (isOne) => { const i = laterDraws.findIndex(isOne); return i < 0 ? null : laterDraws.splice(i, 1)[0]; };
    const next = wanted?.find((key) => laterDraws.some((it) => keyOf(it) === key)), isFirst = (it) => (wanted ? keyOf(it) === next : isShutter(it.name));
    let one = take((it) => isFirst(it) && isFree(it));
    if (!one && !underNext && (underNext = take(isFirst))) { onShadersReady(); return true; }
    if (!wanted) one ||= take((it) => isFolding(it.name) && isFree(it)) || take(isFree);
    if (!one) return false;
    turns.add(one);
    if (!turns.busy()) gl.flush?.();     // (the card made it on an earlier visit, and nobody waits for it. Whether more wait behind it is asked in the next call)
    return true;
  }
  /**
   * What the picture that has come up needs as it moves, its own programs and the shutter of its chart, where the card has not drawn with them yet: made between this view's pictures, and not left for
   * a page that rests. A hand comes sooner, and a print that moves by itself never rests: 3333's Clocks, pressed into Klein's chart, stood
   * for 275 ms under the first move (the times of an M5; his ask of Wed 23 Dec 2026, "drops in frames, hitches").
   */
  function prepareShutter(kind, chart) {
    const wanted = moversOf({ ...told, kind, chart });
    flickAsked = kind === 'H';
    prepareFlick();
    if (ready && laterDraws.some((one) => wanted.includes(keyOf(one)))) soon('chain-gl.shutter', () => firstDraw(wanted));
  }
  /** A picture begins, whole, on the canvas. */
  function beginPicture(isMoving) {
    if (underNext && !isMoving && !isUnderHand() && !turnsOf(gl).busy()) {
      underNext.draw();
      underNext = null;
      turnsOf(gl).sent();
    }
    gpuTimer.beginFrame(isMoving);
  }

  /** The gated shutter's own targets, at the size and the scales the pools were prepared for last. */
  function prepareFlowTiers() {
    const w = lastPreparedW, h = lastPreparedH;
    flowBlur.prepareTiers(w, h, blurScales, Math.round(tier0BlurCapOf(w, h) * Math.max(1, w, h)));
  }

  function ensureFlowBlur() {
    if (!ready || lost || !gl) return null;
    if (!flowBlur) {
      flowBlur = createFlowBlurPass(gl);
      if (flowBlur && lastPreparedW >= 2 && lastPreparedH >= 2) prepareFlowTiers();
    }
    return flowBlur;
  }

  /** Whether the programs of a frame's shutter stand: past 16 times its own, a chart's own, the fast ones, or the gated one (made when asked). */
  function hasShutter(G, useChartBlur, useFastBlur) {
    if (G.deep) return !!deepShutter.ask();
    if (useChartBlur) return !!flowChartP;
    if (useFastBlur) return !!(flowDiscFastP && flowPlaneFastP);
    const gated = ensureFlowBlur();
    return !!(gated && gated.isReady());
  }

  function ensureSpherePass() {
    if (!spherePass) spherePass = createSphereCubemapPass(gl, emptyVao, { asyncCompile, onReady: onShadersReady, srgb: isSrgbFboSupported(), isShown: () => active, isNext: () => !told || told.isBall });
    return spherePass;
  }

  function warmSpherePass(args = {}) {
    warmAsked = args.onBall ? args : null;
    if (!flag('sphere.gl') || !ensureReady() || !ready || lost) return false;
    if (!ensureSpherePass() || !spherePass.warmPipelines) return false;
    const done = spherePass.warmPipelines({ ...args, lowTier: lowTierNow() });
    if (done) warmAsked = null;
    return done;
  }

  let listenersBound = false;
  function bindContextListeners() {
    if (listenersBound) return;
    listenersBound = true;
    glCanvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      cancelAsyncJobs();
      forgetTurns(gl);
      lost = true; ready = false; active = false;
      srgbLinSlot = shownTarget = externalTmpSlot = null;
      clearAnchor();
      clearRingAnchor();
      resetPixelProbe();
      gpuTimer.onContextLost();
      glCanvas.style.visibility = 'hidden';
      spherePass?.dispose(); spherePass = null;  // (now, and not once the context is back: then it refuses even to delete what was made before)
    });
    glCanvas.addEventListener('webglcontextrestored', () => {
      lost = false;
      resetPixelProbe();
      gpuTimer.resetTimer();
      try { initResources(); } catch { ready = false; }
    });
  }

  function ensureReady(now = !tellWanted) {
    if (ready && !lost) return true;
    if (failed || lost) return false;
    if (inited) return true;
    if (!now) { tellWanted(); return false; }
    inited = true;
    if (!gl) {
      if (overlayCanvas.parentElement && !glCanvas.parentElement) {
        overlayCanvas.parentElement.insertBefore(glCanvas, overlayCanvas);
      }
      gl = openContext();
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
    if (!ensureReady(true)) return null;
  }

  function recycleStrip(slot) {
    if (!slot) return;
    if (stripPool.length < 512) stripPool.push(slot);
    else { safeDel(gl, 'deleteVertexArray', slot.vao); safeDel(gl, 'deleteBuffer', slot.vbo); }
  }

  function recyclePoly(entry) { recycleStrip(entry.tiny); recycleStrip(entry.mid); recycleStrip(entry.lo); recycleStrip(entry.hi); recycleStrip(entry.fine); }
  function freeFill({ slot, light, fine }) {
    for (const mesh of [slot, light, fine]) if (mesh) { safeDel(gl, 'deleteVertexArray', mesh.vao); safeDel(gl, 'deleteBuffer', mesh.vbo); }
  }

  function recyclePolyCache() {
    for (const entry of polyCache.values()) recyclePoly(entry);
    polyCache.clear();
    for (const entry of fillPolyCache.values()) freeFill(entry);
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
      instMat3(4);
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
  function bindDotInstAttrib(vbo, off) { return bindSlotInstAttrib(dotSlot, 1, vbo, off); }

  function createCommaMeshVao(data, vertCount) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = createGlBuffer(gl, gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
    gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
    instMat3(3);
    gl.bindVertexArray(null);
    return { vao, vbo, vertCount, boundVbo: instVbo, boundOff: 0 };
  }

  function getCommaEntry(polys, C, isHyp) {
    const frameKey = `${C[0].toFixed(6)},${C[1].toFixed(6)},${C[2].toFixed(6)},${C[3].toFixed(6)},${C[4].toFixed(6)},${C[5].toFixed(6)},${C[6].toFixed(6)},${C[7].toFixed(6)},${C[8].toFixed(6)}|${isHyp ? 1 : 0}`;
    let entry = commaCache.get(polys);
    if (entry && entry.frameKey === frameKey) return entry;
    if (entry) freeFill({ slot: entry.hi, light: entry.lo, fine: entry.fine });
    const hiMesh = buildCommaMeshData(polys, C, isHyp, true);
    const hi = hiMesh.vertCount > 0 ? createCommaMeshVao(hiMesh.data, hiMesh.vertCount) : null;
    const loMesh = isHyp ? buildCommaMeshData(polys, C, isHyp, false) : null;
    const lo = loMesh && loMesh.vertCount > 0 ? createCommaMeshVao(loMesh.data, loMesh.vertCount) : null;
    // (how far the figures go from their own place, for the half-plane: chain-gl-layers.js, drawCommasLayer)
    let maxZ = 1;
    if (isHyp) for (const poly of polys) if (poly) for (const q of poly) maxZ = Math.max(maxZ, C[6] * q[0] + C[7] * q[1] + C[8] * q[2]);
    entry = { frameKey, hi, lo, off: hiMesh.off, ...hypBoundsOf(maxZ) };
    commaCache.set(polys, entry);
    if (finerLeft < Infinity) finerLeft = 0;
    return entry;
  }
  /**
   * The mesh of those figures for the copies that a zoom has brought so near that one sees what their curves are cut into (finerStrip, for a strand). The one before it, while there is no time left to make it.
   * (Until Sun 27 Dec 2026 they had one mesh at every zoom: at six times a comma of 3333 was a polygon with corners of four degrees, and at the top of the half-plane as it opens. His note of Fri 4 Dec: "I can see angles, find a way to
   * make it smoother")
   */
  function finerFigure(entry, polys, C, isHyp, px) {
    if (!(finerLeft > 0)) return entry.fine || entry.hi;
    return finerKept(entry, px, (within, was) => {
      const { data, vertCount } = buildCommaMeshData(polys, C, isHyp, true, within);
      freeFill({ slot: was });
      finerLeft -= vertCount / 9;                                       // (a point has three triangles, one of the figure and two of its edge)
      return createCommaMeshVao(data, vertCount);
    });
  }

  const flatBoundsOf = (poly) => {
    let maxExtent = 0;
    for (let i = 0; i < poly.length; i++) maxExtent = Math.max(maxExtent, Math.hypot(poly[i][0], poly[i][1]));
    return { maxExtent, maxR: 0, maxScaleMul: 1, coshMaxR: 1, sinhMaxR: 0, expNegMaxR: 1 };
  };
  const hypBoundsOf = (maxZ) => {
    const maxR = Math.acosh(Math.max(1, maxZ)), maxScaleMul = Math.exp(maxR);
    return { maxR, maxScaleMul, coshMaxR: Math.cosh(maxR), sinhMaxR: Math.sinh(maxR), expNegMaxR: 1 / maxScaleMul, maxExtent: 2.0 * maxZ };
  };

  function getPolyEntry(poly, isEuclid = false) {
    let entry = polyCache.get(poly);
    if (entry) return drawnNow(entry);
    polyCache.trim();
    if (isCollapsedPoly(poly)) {
      const r0 = isEuclid ? 0 : Math.acosh(Math.max(1, poly[0][2] || 1));
      entry = { collapsed: true, pt: poly[0], maxExtent: 0, maxR: r0, maxScaleMul: Math.exp(r0), coshMaxR: Math.cosh(r0), sinhMaxR: Math.sinh(r0), expNegMaxR: Math.exp(-r0) };
      polyCache.set(poly, entry);
      return drawnNow(entry);
    }
    const lo = createStripVao(poly);
    let tiny = null, mid = null, hi = null, hiFactor = 0, centerPt = [0, 0, 1], bounds;
    if (isEuclid) {
      bounds = flatBoundsOf(poly);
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
    if (finerLeft < Infinity) finerLeft = 0;
    return drawnNow(entry);
  }

  // How many more points of finer strips the picture in hand may make: FINER_A_PICTURE while the view moves, none once it has made a strand's first strips (as this painter takes over from the folding one, in the middle of a zoom of ∗237:
  // 19 ms with both, Fri 25 Dec 2026), and all that it wants at rest (drawFrame) and in a cell's picture.
  let finerLeft = Infinity;
  function finerCurveOf(poly, isEuclid, within) {
    const got = (isEuclid ? subdivideE2 : subdivideH2)(poly, { within });
    finerLeft -= got.pts.length;
    return got;
  }
  /** How far the pieces of a strand's finest strip of all pictures stand off its curve, in the plane's unit: asked once a picture has been brought nearer. 0 while there is no time left to ask. */
  function standsOff(entry, poly, isEuclid) {
    if (entry.off === undefined && !entry.collapsed && finerLeft > 0) entry.off = finerCurveOf(poly, isEuclid, 0).off;
    return entry.off ?? 0;
  }
  /** The strip of a strand for the copies that are so large that one sees that one's pieces: where a unit of the plane has `px` of the picture's pixels (smooth.js, finerKept). The one before it, while there is no time left to make it. */
  function finerStrip(entry, poly, isEuclid, px) {
    if (!(finerLeft > 0)) return entry.fine || entry.hi || entry.lo;
    return finerKept(entry, px, (within, was) => { recycleStrip(was); return createStripVao(finerCurveOf(poly, isEuclid, within).pts); });
  }
  /** The mesh of a stone's fill for the copies where its line would not hide how it is cut (chain-gl-ribbons.js, drawFillStrandList). */
  function finerFill(entry, poly, px) {
    return finerKept(entry, px, (within, was) => {
      const { data, vertCount } = buildHypFillMeshData(poly, { within });
      freeFill({ slot: was });
      return createCommaMeshVao(data, vertCount);
    });
  }

  function getFillPolyEntry(poly, isEuclid = false) {
    let entry = fillPolyCache.get(poly);
    if (entry) return drawnNow(entry);
    fillPolyCache.trim();
    let maxZ = 1;
    if (!isEuclid) for (let i = 0; i < poly.length; i++) if (poly[i][2] > maxZ) maxZ = poly[i][2];
    const bounds = isEuclid ? flatBoundsOf(poly) : hypBoundsOf(maxZ);
    const mesh = !isEuclid ? buildHypFillMeshData(poly) : buildCommaMeshData([poly], ID3, false, false);
    const slot = mesh.vertCount > 0 ? createCommaMeshVao(mesh.data, mesh.vertCount) : null, small = poly.light && !isEuclid ? buildLightFillMeshData(poly) : null;
    // (lightR: how far out its rim goes. A stone at infinity is as large as its rim, however deep the strip it is made of runs)
    entry = { slot, light: small && createCommaMeshVao(small.data, small.vertCount), lightR: small && Math.sqrt(poly.slice(0, poly.half || poly.length).reduce((most, q) => Math.max(most, q[2] * q[2] - 1), 0)), ...bounds };
    fillPolyCache.set(poly, entry);
    return drawnNow(entry);
  }

  /** How far the picture goes while the shutter is open, CSS px, a zoom of the same step with it. */
  function computeMotionTravel(kind, G, W, H, motion, scaleE) {
    if (!motion || !(motion.open > 0)) return 0;
    const { X, open } = motion;
    const raw = kind === 'E' ? eMaxTravelPx(X, open, W, H, G.cx, G.cy, scaleE)
      : G.deep ? deepTravelPx(G.deep, W, H, X, open)
        : G.chartId === UHP_ID ? Math.max(psuMaxTravel(X, open) * G.S, uhpMaxTravelPx(G, W, H, X, open))
          : G.chartId === BAND_ID ? bandMaxTravelPx(G, W, H, X, open) : discMaxTravelPx(G, W, H, X, open);
    const zT = Number.isFinite(motion.zoomTravelPx) && motion.zoomTravelPx > 0 ? motion.zoomTravelPx : 0;
    return zT > 0 ? Math.hypot(raw, zT) : raw;
  }

  function syncCacheKind(kind) {
    if (lastKind !== kind) { recyclePolyCache(); lastKind = kind; }
  }

  function drawFrame(args) {
    if (!ready || lost) return false;
    const {
      W, H, dpr, cx, cy, Rpx, scaleE = 1, kind = 'H', ground, edge, dark, ribbon, collar, byF, collarByF = null, rims, colors, selC, selK = null, n,
      motion = null, cones = null, mark = null, ink = null, mirrorInk = null, funnels = null, orders = null, frames = null, markUnit = null,
      lines = null, segs = null, glides = null, ideal = null, sceneIdeal = null, marksOff = false,
      weave = null, woven = false, gap = 0.5, levelGap = 0, commas = null,
      chart = 'disc', uhpAngle = 0, zoom = 1, deep = null, magnify = false, lod = 0, drsTier = 0, sceneR = 0, px = null, finer = 1, folded = false,
    } = args;
    const isEuclid = kind === 'E';
    const G = chartGeomAt(chart, W, H, uhpAngle, cx, cy, Rpx, zoom, isEuclid ? null : deep);
    const wPx = Math.max(2, Math.round(W * dpr)), hPx = Math.max(2, Math.round(H * dpr));
    ensureCanvasActive(wPx, hPx);
    ensureDrsPools(wPx, hPx, dpr);
    syncCacheKind(kind);

    const tierIdx = tierIdxOf(drsTier);
    const useFastBlur = !motion || !(motion.gate > 0) || !!G.deep;
    const useChartBlur = !isEuclid && G.chartId !== DISC_ID;
    const blurCapable = hasShutter(G, useChartBlur, useFastBlur);
    const travel = computeMotionTravel(kind, G, W, H, motion, scaleE);
    let useBlur = !!(motion && motion.open > 0 && blurCapable && travel >= 1.5);
    const blurRamp = useBlur ? blurOnsetRamp(travel) : 0;
    if (blurRamp <= 0.02) useBlur = false;
    const blurMotion = useBlur ? rampedMotion(motion, blurRamp) : motion;
    const effTravel = travel * blurRamp;
    const useSlotBlur = useBlur && (useChartBlur || useFastBlur);
    const useCaptureSharp = !!(
      !useBlur && args.captureSharp && !isEuclid && (G.chartId === DISC_ID || G.chartId === KLEIN_ID)
      && (G.chartId === DISC_ID ? !!flowDiscFastP : !!flowChartP)
    );

    let targetW = wPx, targetH = hPx, keptSlot = null, asShown = null;
    if (useBlur && !useSlotBlur) {
      const sz = flowBlur.beginSharpTier(tierIdx);
      if (sz) { targetW = sz.w; targetH = sz.h; } else flowBlur.beginSharp(wPx, hPx);
    } else if (useBlur || useCaptureSharp) {
      // (the picture is kept in a slot, for the shutter or to be shown again, moved: the anchor of reproject below)
      keptSlot = useBlur ? chartSlotAt(tierIdx) : chartSlots[0];
      asShown = beginAsShown(keptSlot);
      targetW = (asShown || keptSlot).w; targetH = (asShown || keptSlot).h;
    } else {
      // (with no blur the picture has the screen's own pixels at every tier. Until Thu 24 Dec 2026 it was painted as small as the tier
      // says: its edges, half ink in larger pixels, were darker and thinner, and the Weave lost 8 % of its light on his phone as a finger
      // that had gone fast came to a stand, and had it back when the finger was lifted. The moving picture before it costs more.)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, wPx, hPx);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    }

    const fboDpr = dpr * (targetW / wPx), chartRpx = isEuclid ? scaleE : G.Rpx;
    const sharpLinear = !!(keptSlot && keptSlot.sharpSrgb && !asShown);
    Object.assign(sceneParams, {
      W, H, targetW, targetH, fboDpr, G, isEuclid, sharpLinear,
      ground, edge, dark, ribbon, collar, byF, collarByF, rims, colors, selC, selK, litBands: null, n,
      cones, mark, ink, mirrorInk, funnels, orders, frames, markUnit,
      lines, segs, glides, ideal, sceneIdeal: sceneIdeal || ideal, weave, woven, gap, levelGap, commas,
      nearer: !args.sliding && isNearer(zoom * finer, G.chartId === UHP_ID) ? 1 : 0, scaleE, zoom, magnify, scene: args.scene || null, model: args.model || null, view: args.view || null,
      lod, sceneR, useBlur, travel,
      drawGround: true, drawCones: true, drawLines: true, useCull: true, wholeBands: false, laid: 1, px, finer, folded, bandField: null, lineField: null, noLines: false, noCuffs: false, noFunnelFill: false, marksOff: !!marksOff,
    });
    pictures++;
    finerLeft = args.rest === false ? FINER_A_PICTURE : Infinity;
    const sceneRes = renderSceneContent(layerCtx, sceneParams);
    if (asShown) layAsLight(keptSlot);
    lastDrewCones = sceneRes.drewCones; lastDrewLines = sceneRes.drewLines;
    lastDrewSegs = sceneRes.drewSegs; lastDrewIdeal = sceneRes.drewIdeal; lastDrewOverlay = true;

    let savedAnchor = false;
    if (useBlur) {
      // (the gated blur, asked for in the address alone, is the vendor's own two passes over `open`: given the step for it)
      const info = !useSlotBlur
        ? flowBlur.applyBlur({ kind: isEuclid ? 'E' : 'H', gW: W, gH: H, cxL: G.cx, cyL: G.cy, scalePx: chartRpx, dstW: wPx, dstH: hPx, motion: { ...blurMotion, open: exposureSpan(blurMotion) } })
        : applyFastBlur({ isEuclid, G, gW: W, gH: H, scalePx: chartRpx, dstW: wPx, dstH: hPx, dpr, motion: blurMotion, travelPx: effTravel, seen: isEuclid ? null : shown(args.pictureKey, sceneRes.bareByRim ? sceneR : 0) });
      if (useSlotBlur && !isEuclid && !G.deep && (G.chartId === DISC_ID || G.chartId === KLEIN_ID) && activeChartSlot && activeChartSlot.sharpTex) savedAnchor = true;
      if (!useSlotBlur) noteRest();
      setBlurMetaFromInfo(info, motion.passes === 1 ? 1 : 2, motion.taps || 12);
    } else if (useCaptureSharp && activeChartSlot && activeChartSlot.sharpTex) {
      blurPassOf(false, G)(activeChartSlot.sharpTex, null, wPx, hPx, {
        G, gW: W, gH: H, motion: null, tau0: 0, tau1: 0, taps: 1,
        srcFlipY: 0, srcLinear: activeChartSlot.sharpSrgb ? 1 : 0, dstLinear: 0, dpr,
        reprojPsu: [1, 0, 0, 0], srcRect: [G.cx, H - G.cy, G.Rpx, 1],
      });
      gl.bindTexture(gl.TEXTURE_2D, null);
      savedAnchor = true;
      resetBlurMeta();
    } else {
      resetBlurMeta();
    }

    const keptW = keptSlot ? keptSlot.w : targetW;             // (what is shown is as fine as the slot, whatever it was painted at)
    lastDrsScale = useBlur ? keptW / wPx : 1.0;
    lastPxPerCss = dpr * (keptW / wPx);
    if (savedAnchor) {
      sharpAnchorSlot = activeChartSlot;
      sharpAnchorMeta = {
        W, H, dpr, cx: G.cx, cy: G.cy, Rpx: G.Rpx, chartId: G.chartId, flipped: false,
        drewCones: lastDrewCones, drewLines: lastDrewLines, drewSegs: lastDrewSegs,
        drewIdeal: lastDrewIdeal, drewOverlay: lastDrewOverlay, drsScale: lastDrsScale, pxPerCss: lastPxPerCss,
      };
    } else clearAnchor();

    gl.bindVertexArray(null);
    markDefaultFboDrawn();
    return true;
  }

  /** A picture to draw into, w x h: the one given, made again when its size changes. */
  function sizeTarget(target, w, h, srgb) {
    const rw = Math.max(2, w | 0), rh = Math.max(2, h | 0);
    const t = target || { fbo: gl.createFramebuffer(), tex: null, w: 0, h: 0, srgb };
    if (t.tex && t.w === rw && t.h === rh) return t;
    if (t.tex) gl.deleteTexture(t.tex);
    t.w = rw; t.h = rh;
    t.tex = createColorTex(gl, rw, rh, srgb);
    attachTex2D(gl, t.fbo, t.tex);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return t;
  }
  function ensureExternalTmp(w, h) {
    return (externalTmpSlot = sizeTarget(externalTmpSlot, w, h, isSrgbFboSupported()));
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
    const byF = opts.byF || conesByFeature(scOpt, n);
    if ((opts.bandField || opts.lineField) && !fieldPrograms.ask()) return false;
    syncCacheKind(kind);

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo || null);
    gl.viewport(0, 0, rw, rh);
    gl.disable(gl.SCISSOR_TEST); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    // (bandField: the features whose bands go into it as a field of distances, and not as a picture; wholeBands: a band
    // as wide as the plane has it, however many pixels that is)
    // (lineField, with noLines for the picture that then goes without them: the thin lines, drawLineField)
    const field = opts.bandField || null, lines = opts.lineField || null, way = !!lines && !lines.ink, far = field || way ? 9 : 0;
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
      nearer: opts.nearer || 0, scaleE, zoom, magnify: false, scene: scOpt, model: opts.model || null, view: opts.view || opts.model?.st?.view || null,
      lod: opts.lod || 0, sceneR: opts.sceneR || 0, useBlur: false, travel: 0,
      drawGround: opts.drawGround !== false, drawCones: !!opts.drawCones,
      drawLines: opts.drawLines !== false, useCull: opts.useCull !== false,
      wholeBands: !!opts.wholeBands, laid: opts.laid ?? 1, px: null, finer: 1, folded: false, noCuffs: !!opts.noCuffs, bandField: field, lineField: lines, noLines: !!opts.noLines, marksOff: !!opts.marksOff, noFunnelFill: !!opts.noFunnelFill,
    });
    pictures++;
    finerLeft = Infinity;
    renderSceneContent(layerCtx, sceneParams);
    // (a cell's picture is made once, and finer than the pane that asks for the same strands next may want them: it makes its own)
    if (opts.nearer) {
      for (const entry of polyCache.values()) { recycleStrip(entry.fine); entry.fine = null; }
      for (const entry of fillPolyCache.values()) { freeFill({ slot: entry.fine }); entry.fine = null; }
    }

    unbindAll();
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
    if (ech ? !chartShutter.ask() : !hasShutter(G, !isEuclid && G.chartId !== DISC_ID, true)) return false;

    const motion = opts.motion;
    const rawTravel = Number.isFinite(opts.travelPx) ? opts.travelPx
      : ech ? echartTravelPx(ech, motion)
        : computeMotionTravel(kind, G, W, H, motion, scaleE);
    if (rawTravel < (Number.isFinite(opts.travelPx) ? 0.01 : 1.5)) { noteRest(); return false; }
    const travel = !isEuclid && !G.deep && G.chartId === UHP_ID ? Math.max(rawTravel, uhpMaxTravelPx(G, W, H, motion.X, motion.open)) : rawTravel;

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
      ech ? runEChartBlurPass : blurPassOf(isEuclid, G),
      passSrcTex, dstFbo || null, dstW, dstH, tmp,
      {
        G, gW: W, gH: H, scalePx: scaleE, motion, echart: ech,
        srcFlipY: opts.srcFlipY ? 1 : 0,
        srcLinear: passSrcLinear,
        dstLinear: opts.dstLinear ? 1 : 0,
        srcTransparent: opts.srcTransparent ? 1 : 0,
        shade: !!opts.shade,
        dpr,
        reprojPsu: opts.reprojPsu || null,
        srcRect: opts.srcRect || null,
        seen: isEuclid ? null : shown(opts.pictureKey, opts.bareFrom || 0),
      },
      plan,
    );

    unbindAll();

    if (toScreen) {
      markDefaultFboDrawn();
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

  function ensureSrgbLinSlot(w, h) {
    if (!isSrgbFboSupported()) return null;
    return (srgbLinSlot = sizeTarget(srgbLinSlot, w, h, true));
  }

  // Convert an RGBA8 offscreen sharp texture once into an SRGB8_ALPHA8 texture so pass 1 of
  // the shutter blur uses hardware bilinear filtering + hardware sRGB decode instead of 4x
  // manual texelFetch + pow(2.4) per tap.
  // (from: the larger picture that it is, to be drawn together into this one, by `gather`)
  function linearizeTex(srcTex, w, h, target = null, from = null) {
    const by = from ? gather : meshCopy;
    if (!srcTex || !by || !isSrgbFboSupported()) return null;
    const dst = target || ensureSrgbLinSlot(w, h);
    if (!dst) return null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
    gl.viewport(0, 0, dst.w, dst.h);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(by.prog);
    gl.bindVertexArray(emptyVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    gl.uniform1i(by.u.uSrc, 0);
    if (from) gl.uniform2f(by.u.uStep, from.w / dst.w, from.h / dst.h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return dst.tex;
  }

  function prepareMeshCopy(slot) {
    if (!slot.tmpSrgb || !meshCopy) return null;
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
  /** How far a picture on the projective chart or on Riemann's sphere goes over the frame's exposure, CSS px, a zoom of the same step with it. */
  const echartTravelPx = (ech, motion) => Math.hypot(chartTravelPx(ech, motion.X, motion.omega, motion.open), motion.zoomTravelPx || 0);
  /**
   * Does the shutter for a finished picture open on this motion, and how far does the picture go under it? null where it stays shut: no
   * shutter for the chart as yet, a step too short for one. The pane asks here before it paints a picture for it (opens2D).
   */
  function opening2D({ W, H, cx, cy, Rpx, scaleE, kind = 'H', chart = 'disc', euclidChart = 'plane', euclidGeom = null, uhpAngle = 0, zoom = 1, deep = null, motion = null, travelPx = null, past = 0 }) {
    if (!ready || lost || !motion || !(motion.open > 0) || !W || !H) return null;
    const G = chartGeomAt(chart, W, H, uhpAngle, cx, cy, Rpx, zoom, kind === 'E' ? null : deep);
    const isRingE = kind === 'E' && euclidChart === 'ring' && !!euclidGeom, echart = kind === 'E' ? echartOf(euclidGeom, scaleE, past) : null;
    const useFastBlur = !(motion.gate > 0) || !!G.deep, useChartBlur = kind === 'H' && G.chartId !== DISC_ID;
    if (!(echart ? chartShutter.ask() : hasShutter(G, useChartBlur, useFastBlur))) return null;
    const rawTravel = travelPx ?? (isRingE
      ? ringTravelPx(motion.X, motion.open, euclidGeom, W, H, G.cx, G.cy)
      : echart ? echartTravelPx(echart, motion) : computeMotionTravel(kind, G, W, H, motion, scaleE));
    if (rawTravel < 1.5) return null;
    const travel = travelPx != null && kind === 'H' ? (G.chartId === UHP_ID ? Math.max(rawTravel, uhpMaxTravelPx(G, W, H, motion.X, motion.open)) : G.chartId === BAND_ID ? bandMaxTravelPx(G, W, H, motion.X, motion.open) : rawTravel) : rawTravel;
    const ramp = blurOnsetRamp(travel);
    return ramp > 0.02 ? { G, isRingE, echart, useFastBlur, useChartBlur, travel, ramp } : null;
  }
  /** Feed a sharp pattern canvas or native ink into the same WebGL2 shutter. */
  function blurCanvas2D(args) {
    const {
      sourceCanvas, paintMesh, marks = null, W, H, dpr, scaleE, kind = 'H', euclidChart = 'plane', euclidGeom = null,
      reuseRingAnchor = false, ringAnchorKey = '', ringAnchorTx = 0, zoom = 1, drsTier = 0, motion = null, patScale = 1.0,
    } = args;
    clearAnchor();
    const failBlur2D = (resetMarks = false) => { resetBlurMeta(); resetDrewMeta(resetMarks || lastMarksInTex); return false; };
    const opened = opening2D(args);
    if (!opened) return failBlur2D();
    const { G, isRingE, echart, useFastBlur, useChartBlur, travel, ramp } = opened;
    const marksOnly = !!marks?.marksOnly && !paintMesh;
    const hasRingSlot = !!(reuseRingAnchor && isRingE && ringAnchorKey && ringAnchorMeta && ringAnchorMeta.key === ringAnchorKey && ringAnchorSlots[0]?.sharpTex);
    const native = !!paintMesh || marksOnly;
    if (!sourceCanvas && !native && !hasRingSlot) return failBlur2D();

    const motion2d = rampedMotion(motion, ramp);
    const effTravel2d = travel * ramp;
    const wPx = Math.max(2, Math.round(W * dpr)), hPx = Math.max(2, Math.round(H * dpr));
    ensureCanvasActive(wPx, hPx);
    ensureDrsPools(wPx, hPx, dpr);

    let info, marksRes = null, baseTheta = 0, usedPatScale = patScale, srcWidthPx = sourceCanvas ? sourceCanvas.width : wPx;
    if (native && marks) {
      Object.assign(overlayParams, {
        W, H, G, isEuclid: kind === 'E', euclidChart, euclidGeom, isFluidMarks: isRingE,
        ground: marks.ground, edge: marks.edge, dark: !!marks.dark, ribbon: marks.ribbon || 0.075,
        collar: NONE, byF: marks.byF, rims: NONE, colors: marks.colors,
        selC: marks.selC, selK: marks.selK, n: marks.n,
        cones: marks.cones, mark: marks.mark, ink: marks.ink, mirrorInk: marks.mirrorInk,
        funnels: marks.funnels || null, orders: marks.orders, frames: marks.frames, markUnit: marks.markUnit,
        lines: marks.lines, segs: marks.segs, glides: marks.glides, ideal: marks.ideal,
        weave: null, woven: false, gap: 0.5, levelGap: 0, commas: null,
        scaleE, zoom, scene: marks.scene || null, model: marks.model || null, view: marks.view || null, lod: marks.lod || 0,
        useBlur: true, travel: effTravel2d,
        drawGround: false, drawCones: true, drawLines: true, useCull: true, openTint: !!marks.openTint,
      });
    }
    if (paintMesh) {
      if (!useFastBlur && !useChartBlur) return failBlur2D();
      const slot = meshSlot(wPx, hPx);
      if (!paintMesh(gl, slot.sharpFbo, wPx, hPx)) return failBlur2D(true);
      if (marks) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, slot.sharpFbo);
        gl.viewport(0, 0, wPx, hPx);
        gl.disable(gl.SCISSOR_TEST);
        overlayParams.targetW = wPx; overlayParams.targetH = hPx; overlayParams.fboDpr = dpr;
        overlayParams.sharpLinear = false; overlayParams.sceneR = marks.sceneR || 0;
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
      const slot = chartSlotAt(tierIdxOf(drsTier)), asShown = beginAsShown(slot), on = asShown || slot;
      usedPatScale = 1.0;
      srcWidthPx = slot.w;
      overlayParams.targetW = on.w; overlayParams.targetH = on.h; overlayParams.fboDpr = dpr * (on.w / wPx);
      overlayParams.sharpLinear = slot.sharpSrgb && !asShown; overlayParams.sceneR = 0;
      marksRes = renderSceneContent(layerCtx, overlayParams, true);
      if (asShown && marksRes.submitted) layAsLight(slot);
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
        lastDrewOverlay = true;
        if (marks.onGeneratorDraw) marks.onGeneratorDraw(false, lastBlurActive);
        lastDrsScale = patScale;
        lastPxPerCss = slot.w / Math.max(1, W);
        markDefaultFboDrawn();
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
      info = applyFastBlur({ isEuclid: kind === 'E', G, gW: W, gH: H, scalePx: kind === 'E' ? scaleE : G.Rpx, dstW: wPx, dstH: hPx, dpr, motion: motion2d, travelPx: effTravel2d, baseTheta, echart, seen: kind === 'H' ? shown(args.pictureKey) : null });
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
    lastDrewOverlay = !!marksRes || (isRingE && !paintMesh);
    if (marks?.onGeneratorDraw && marksRes) marks.onGeneratorDraw(!!marksRes.submitted, lastBlurActive, marksRes.generatorLine);
    lastDrsScale = usedPatScale;
    lastPxPerCss = srcWidthPx / Math.max(1, W);
    markDefaultFboDrawn();
    return true;
  }

  return {
    canvas: glCanvas,
    /** Does it lay this print tile by tile, by the tiles of the scene it is handed (chain-gl-sheets.js)? */
    laysTiles: (collar) => !!(inited && ready && !lost && collar && layerCtx.sheets.lays(layerCtx, collar)),
    isReady: () => (inited ? (ready && !lost) : canUse),
    /** Are its programs on their way? The 2D canvas stands in for it until they are there. */
    isComing: () => !!compileJob,
    /** The context opened and its programs begun, now, and the ball's if one is up: for a turn that draws no picture. */
    open: (ball = false) => ensureReady(true) && !!(!ball || !ready || ensureSpherePass()),
    isInitialized: () => inited && ready && !lost,
    isActive: () => active,
    peekGL: () => (inited && ready && !lost ? gl : null),
    getGL: () => (ensureReady() ? gl : null),
    getEmptyVao: () => (ensureReady() ? emptyVao : null),
    foresee,
    /** Is the folding painter to have the picture at hand, of this kind of plane, once its programs are there? */
    willFold: (kind) => (told && told.kind === kind ? told.folds : ''),
    keepForRest: (draws) => { laterDraws.push(...draws); },
    firstDraw,
    /** May its programs be begun under a picture that moves, before one needs them? On a card that links in its line they would hold each picture: there only where it has made them all before (card-programs.js). */
    mayComeAhead: () => [...CORE_PROGRAM_SPECS, ...LIGHT_PROGRAM_SPECS].every(([vs, fs]) => theLinks.mayBeAhead(vs, fs)),
    hasFirstDraws: () => ready && !lost && laterDraws.length > 0,
    prepareShutter,
    prewarmAll(wPx = 0, hPx = 0, dpr = poolDpr) {
      // Both initialisation paths warm the programs before setting ready.
      if (!ensureReady() || !ready) return false;
      if (wPx >= 2 && hPx >= 2) ensureDrsPools(wPx, hPx, dpr);
      return true;
    },
    getBlurTarget(wPx, hPx, drsTier = 0, dpr = poolDpr) {
      if (!ensureReady() || !(wPx >= 2 && hPx >= 2)) return null;
      ensureDrsPools(wPx, hPx, dpr);
      return chartSlotAt(tierIdxOf(drsTier)) || null;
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
    /** The programs of the ball's flat charts, asked for before the first picture that needs them. */
    prepareBallChart() { if (ensureReady() && spherePass) spherePass.prepareChart(); },
    /** Whether the flat charts' shutter has its program. The first to ask has it made. */
    prepareChartShutter: () => ensureReady() && !!chartShutter.ask(),
    /** ... and that of a picture past 16 times, which a zoom on the way there asks for. */
    prepareDeepShutter: () => ready && !lost && !!deepShutter.ask(),
    /** ... and the fields theirs: null while they are made, false where the card has none. */
    prepareFields: (told = null) => (ensureReady() ? fieldPrograms.ask(told) && true : null),
    hasSharpAnchor: () => !!(inited && ready && !lost && sharpAnchorSlot && sharpAnchorSlot.sharpTex && sharpAnchorMeta),
    invalidateSharpAnchor: clearAnchor,
    captureRingAnchor,
    hasRingAnchor: (key) => !!(inited && ready && !lost && key && ringAnchorMeta && ringAnchorMeta.key === key && ringAnchorSlots[0]?.sharpTex),
    reproject(args) {
      if (!inited || !ready || lost) return false;
      const { W, H, dpr, cx, cy, Rpx, chart = 'disc', uhpAngle = 0, zoom = 1, deep = null, motion = null, reprojPsu = null } = args || {};
      if (!sharpAnchorSlot || !sharpAnchorSlot.sharpTex || !sharpAnchorMeta || !reprojPsu || !W || !H || deep) return false;
      const meta = sharpAnchorMeta;
      if (meta.W !== W || meta.H !== H || meta.dpr !== dpr) return false;
      const G = chartGeomAt(chart, W, H, uhpAngle, cx, cy, Rpx, zoom, deep);
      if (G.chartId !== meta.chartId || (G.chartId !== DISC_ID && G.chartId !== KLEIN_ID)) return false;
      if (G.chartId === DISC_ID ? !flowDiscFastP : !flowChartP) return false;
      const wPx = Math.max(2, Math.round(W * dpr)), hPx = Math.max(2, Math.round(H * dpr));
      if (glCanvas.width !== wPx || glCanvas.height !== hPx) return false;
      const travel = motion && !(motion.gate > 0) ? computeMotionTravel('H', G, W, H, motion) : 0, ramp = blurOnsetRamp(travel);
      if (travel * ramp < MOVED_LEAST_BLUR_PX) return false;
      if (!active) { glCanvas.style.visibility = ''; active = true; }
      activeChartSlot = sharpAnchorSlot;
      chartSrcFlipped = !!meta.flipped;
      const srcRect = [meta.cx, H - meta.cy, meta.Rpx, 1.0];
      gpuTimer.beginFrame(true);
      try {
        const info = applyFastBlur({ isEuclid: false, G, gW: W, gH: H, scalePx: G.Rpx, dstW: wPx, dstH: hPx, dpr, motion: rampedMotion(motion, ramp), travelPx: travel * ramp, reprojPsu, srcRect });
        if (!info) return false;
        setBlurMetaFromInfo(info, motion.passes === 1 ? 1 : 2, motion.taps || 12);
      } finally {
        gpuTimer.endFrame();
      }
      lastDrewCones = meta.drewCones; lastDrewLines = meta.drewLines; lastDrewSegs = meta.drewSegs;
      lastDrewIdeal = meta.drewIdeal; lastDrewOverlay = meta.drewOverlay;
      lastDrsScale = meta.drsScale; lastPxPerCss = meta.pxPerCss; lastSphereFaceSize = 0;
      markDefaultFboDrawn();
      return true;
    },
    render(args) {
      if (!ensureReady()) return false;
      lastSphereArgs = null; lastSphereFaceSize = 0; lastArgs = args;
      beginPicture(Boolean(args && args.motion && args.motion.open > 0));
      try { return drawFrame(args); } finally { gpuTimer.endFrame(); }
    },
    renderSphere(args) {
      clearAnchor();
      noteRest();
      if (!flag('sphere.gl') || !args || !args.W || !args.H || !ensureReady() || !ready || lost) return false;
      if (!spherePass && tellWanted) { tellWanted(); return false; }
      if (!ensureSpherePass()) return false;
      const { W, H, dpr } = args;
      ensureCanvasActive(Math.max(2, Math.round(W * dpr)), Math.max(2, Math.round(H * dpr)));
      const lowTier = lowTierNow();
      beginPicture(Boolean(args && args.motion && args.motion.open > 0));
      let info;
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
      markDefaultFboDrawn();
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
        unbindAll();
      }
      gl.flush?.();                                      // (and sent, as the steps of programs-ahead.js are)
    },
    prepare2DTargets(w, h, fullW = w, fullH = h, dpr = poolDpr, patSizes = null) {
      if (!ensureReady()) return;
      if (fullW >= 2 && fullH >= 2) {
        ensureDrsPools(fullW, fullH, dpr);
        // (the copy of the picture that the shutter reads in linear light, 19 MB at the iPad's size: here, and not in the
        // first frame of a drag)
        ensureSrgbLinSlot(fullW, fullH);
      }
      layerCtx.sheets.warm(layerCtx);
      if (Array.isArray(patSizes) && patSizes.length) {
        if (flowBlur) flowBlur.prepareUploadSizes(patSizes);
        let idx = 0;
        for (const pair of patSizes) {
          if (!pair) continue;
          const sw = Math.round(pair[0]), sh = Math.round(pair[1]);
          if (sw >= 2 && sh >= 2) ensureChartSlot(chartUploadSlots, idx++, sw, sh, true, true);
        }
      } else if (w >= 2 && h >= 2) {
        if (flowBlur) flowBlur.prepareUploadTiers(w, h, [1.0, 0.78, 0.60]);
        for (let i = 0; i < 3; i++) {
          const sc = [1.0, 0.78, 0.60][i];
          ensureChartSlot(chartUploadSlots, i, Math.round(w * sc), Math.round(h * sc), true, true);
        }
      }
    },
    /** Would blurCanvas2D's shutter open, handed the same? Asked before a picture is painted for it (src/plan-pane.js). */
    opens2D: (args) => ensureReady() && !!opening2D(args),
    blurCanvas2D(args) {
      if (!ensureReady()) return false;
      lastSphereFaceSize = 0;
      gpuTimer.beginFrame(Boolean(args && args.motion && args.motion.open > 0));
      try { return blurCanvas2D(args); } finally { gpuTimer.endFrame(); }
    },
    beginGpuFrame: (isMoving = false) => beginPicture(isMoving),
    endGpuFrame: () => gpuTimer.endFrame(),
    getGpuMetrics: () => gpuTimer.getMetrics(),
    resetGpuMonitor: () => gpuTimer.resetTimer(),
    warmSphereMarks: (args) => (ensureReady() && spherePass && spherePass.warmMarks ? spherePass.warmMarks({ ...args, lowTier: lowTierNow() }) : false),
    warmSpherePass,
    /** The small targets the page reads its own picture by, made at rest and not in the first moving frame (1.6 ms). */
    warmPixelProbe: () => (ensureReady() ? ensurePixelProbe() : false),
    kickPixelProbe,
    pollPixelProbe,
    hasPixelProbePending,
    markDefaultFboDrawn,
    /** A frame that went to this canvas with no shutter, drawn by another pass (domain-gl.js): rest, to the soft end. */
    noteSharpFrame: resetBlurMeta,
    /** … or exposed in the pass that drew it (the marks alone): one pass, whose moments lie as close as one likes. */
    noteExposedFrame: () => { resetBlurMeta(); setBlurMetaFromInfo(null, 1, FLOW_MAX_TAPS); },
    clearDefaultFboDrawn,
    redraw() {
      if (!active || !inited || !ready || lost) return;
      if (lastSphereArgs && spherePass) {
        if (spherePass.render({ ...lastSphereArgs, motion: null, lowTier: lowTierNow() })) markDefaultFboDrawn();
        return;
      }
      if (lastArgs) drawFrame({ ...lastArgs, motion: null, lod: 0, drsTier: 0 });
    },
  };
}
