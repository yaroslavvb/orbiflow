// domain-gl.js — GPU Dirichlet fundamental-domain folding + mipmapped/anisotropic fundamental-domain atlas
// renderer for Hyperbolic (Poincaré disc, UHP, Klein) and Euclidean (wallpapers + 2222) orbifolds, with
// exact analytic 2x2 Jacobian textureGrad sampling and 2-pass Lie-group motion blur via chainGL. (What a piece's picture
// holds: domain-cell.js. How large it is baked, and which are kept: domain-bake.js. The GLSL: domain-gl-shaders.js.)

import { defineFlag, flag } from './flags.js';
import { I3, apply } from './hyp.js';
import { geometry, isGeoStale, seamsMirror } from './tree.js';
import { chartGeomAt } from './chart.js';
import { bindDeepUniforms } from './hyp-deep-zoom.js';
import { deepTravelPx } from './chain-gl-deep.js';
import { euclidChartGeom, euclidSubtype } from './euclid-chart.js';
import { fromAnchor, poseAt, setBall, turnPx } from './ball-near.js';
import { MAX_FLUID_WALLS, buildFluidDomain, domainShapeKey, foldPoint, picToDomMatrix } from './fluid-domain.js';
import { psuMaxTravel, eMaxTravelPx } from './vendor/motion/motion-60hz.js';
import { echartOf, chartTravelPx, planeWay } from './e-chart-motion.js';
import { bandMaxTravelPx, blurOnsetRamp, exposureSpan, parseCssColor, rampedMotion, uhpMaxTravelPx } from './chain-gl-geom.js';
import { setFadeZUniform } from './chain-gl-insts.js';
import { listedOf, meanInAtlas, sumOfPrint } from './chain-gl-rim.js';
import { MARK_MAX, crowdedAt, lineRoom, markMost, mirrorInk4, mirrorPen } from './marks.js';
import { rgbToLin, safeHexRgb, toColMajor3 } from './gl-math.js';
import { compileProgramWithUniforms, createGlBuffer, createTex2D, createColorTex, attachTex2D, probeFormat, sizeCanvas, limitsOf, slantExtOf, isTargetWhole } from './gl-utils.js';
import { touchScreen, density } from './browser.js';
import { shaderCompile } from './shader-compile.js';
import { soon } from './loop.js';
import { cardIsBusy, drawFirst, nameOfTexts } from './first-draw.js';
import { theLinks } from './card-programs.js';
import { DOMAIN_MAX_FOLD_STEPS, BAND_FIELD_SIZE, DOMAIN_H_VS, DOMAIN_E_VS, DOMAIN_H_FS, DOMAIN_E_FS } from './domain-gl-shaders.js';
import { DOMAIN_CACHE_SLOTS, DomainBakeCache, bakedSwell, computeHypBakeZoom, FAR_TEXELS, farTexels, computeEuclidBakeMetrics, packDomainWalls, symCollarColors, buildDomainBakeKey, canRenderDomainGL, resolveEuclidTargetScale, resolveHypTargetRpx, wholePlane, printCell, lawOf } from './domain-bake.js';
import { straightId, flatCell, discCell, atlasStretch, worn, bandLaw, marksLook, mirrorOf, packBands, packCuffs, packLaw, packMarks, fieldBandsOf, fieldLinesOf } from './domain-cell.js';
import { flatMarksOf } from './flat-marks.js';
import { DISC_ID, UHP_ID, KLEIN_ID, BAND_ID, PLANE_ID, PROJ_ID } from './chart-ids.js';
import { straightRim } from './chart-kinds.js';
import { isHalfPlane } from './plan-pattern.js';

/**
 * Tight per-domain/per-chart hyperbolic Dirichlet fold step budget.
 * Larger compact domains (like `oo`, 18 walls, inradius ~1.14) converge in <= 5-9 steps across the entire disc,
 * whereas small-inradius triangles (`*237`, `*238c`) need up to 56 steps.
 */
export function foldStepsForDomain(domain, inradiusCosh, chartId = DISC_ID) {
  if (!domain || domain.hasIdeal || domain.hasFunnel) return DOMAIN_MAX_FOLD_STEPS;
  const inrad = inradiusCosh > 1 ? Math.acosh(inradiusCosh) : 0;
  if (!(inrad > 0.08)) return DOMAIN_MAX_FOLD_STEPS;
  const rDom = domain.rMaxP > 0 && domain.rMaxP < 0.99 ? 2 * Math.atanh(domain.rMaxP) : 2.5;
  const maxD = (chartId === KLEIN_ID ? 4.6 : chartId === UHP_ID ? 15.0 : chartId === BAND_ID ? 9.6 : 8.6) + rDom;
  const est = Math.ceil((maxD / inrad) * 1.25) + 6;
  return Math.max(12, Math.min(DOMAIN_MAX_FOLD_STEPS, est));
}
const DOMAIN_ANISO_MAX = 8;

/** The radius of the disc that shows the middle of the picture as large as the chart does (the band's middle line is drawn as the middle of a disc of twice its unit is). */
const midRpx = (G) => (G.chartId === BAND_ID ? 2 * G.S : G.Rpx);
const dprOf = (opts) => opts.dpr || density();

defineFlag('domain.gl', true, { desc: 'GPU Dirichlet fundamental-domain folding + mipmapped atlas renderer' });
defineFlag('domain.gl.aniso', true, { desc: 'Use EXT_texture_filter_anisotropic (up to 8x) for fundamental-domain atlas sampling' });
defineFlag('domain.gl.bands', true, { desc: 'Voronoi\'s bands from a field of distances: in the half-plane\'s moving picture, and on the disc and Klein\'s chart as a zoom comes to where the other painter takes over; and so the pieces\' faint outlines and the Pebbles\' rims' });
defineFlag('domain.gl.bakeSize', 2048, { type: 'number', min: 256, max: 2048, desc: 'Canonical fundamental-domain atlas resolution (px)' });

/** The side of the cell's small picture, by which the pattern goes on to the plane's infinity (bakeFar). */
const FAR_SIZE = 256;
const NO_GROUND = [0, 0, 0];
/** The widths are all the atlas's own (bandLaw). */
const AS_BAKED = [0, 0, 1, 1];
/**
 * What the flat shader is told of a frame's exposure, where it exposes by itself (exposedWay): the ball's turn over the open time (near: the ball's record, ball-near.js; null on the projective disc), what the plane's own
 * motion adds to a place, by how much larger a zoom has made the picture, less one, and the place that the zoom goes about. As chain-gl's shutter reads a motion (runEChartBlurPass, runPlannedBlur). null where nothing is open.
 */
function exposureOf(motion, Ge, near) {
  const T = exposureSpan(motion);
  if (!(T > 0)) return null;
  const om = near && motion.omega, part = motion.step > 1e-6 ? Math.min(1, T / motion.step) : 1, [ax, ay] = motion.zoomAbout || [0, 0];
  return {
    turn: om ? turnPx([om.wx, om.wy, om.wz], T, Ge.Rpx) : [0, 0, 0], slid: planeWay(motion.X, T, near ? near.w0 : undefined),
    grown: Number.isFinite(motion.zoomLog) ? Math.expm1(motion.zoomLog * part) : 0, about: !near ? [ax / Ge.Rpx, -ay / Ge.Rpx] : motion.zoomAbout ? fromAnchor(near, Ge.cx + ax, Ge.cy + ay) : [0, 0],
  };
}
/** How far from a line its field is written, the plane's unit: the widest half of one, and a pixel, where the unit has nine. */
const LINE_REACH = 0.14;
/** A field is sharp from however near it is looked at, so its lines are laid as round as for a picture so many times nearer than its own pixels (smooth.js, FINE_PX). */
const FIELD_NEARER = 8;

// ---- WebGL2 Pass Factory ----

/**
 * Create the WebGL2 Dirichlet fundamental-domain atlas renderer (`createDomainGLPass(gl, emptyVao, chainGL)`).
 */
let passes = 0;
export function createDomainGLPass(gl, emptyVao, chainGL = null, opts = {}) {
  if (!gl || !emptyVao) return null;
  const asyncCompile = !!(opts && opts.asyncCompile);
  const onShadersReady = opts && typeof opts.onReady === 'function' ? opts.onReady : null;

  let lost = false;
  let disposed = false;
  // A program for each kind of plane, made when a picture of that kind first asks for it, and the other one when the page rests. (Until Mon 28 Dec 2026 both were made for either.)
  let progH = null;
  let progE = null;
  const toBegin = new Set(), beginKey = `domain-gl.begin-${++passes}-`;
  const awaited = new Set();                               // (the kinds of which a picture has asked for the program: it is told when that is there)
  const jobs = new Map(), SPECS = { H: [DOMAIN_H_VS, DOMAIN_H_FS], E: [DOMAIN_E_VS, DOMAIN_E_FS] };
  const isMade = (kind) => !!(kind === 'E' ? progE : kind === 'H' ? progH : null);
  /** Can it draw a picture of that kind (of any, without one)? The first to ask has the program made. */
  const isReady = (kind = progE ? 'E' : 'H') => !lost && !disposed && (isMade(kind) || (beginAfter(kind), isMade(kind)));
  let wallUbo = null;
  let wallDomain = null;
  let wallCountCached = 0;
  let inradiusCoshCached = 1.0;
  let wallUploads = 0;
  let anisoExt = null;
  let maxAniso = 1;
  let maxTexSize = 2048;
  let srgbFboCap = null;
  const defaultIsTouch = touchScreen();

  function canRenderSrgbFbo() {
    if (srgbFboCap === null) srgbFboCap = probeFormat(gl, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE);
    return srgbFboCap;
  }

  const wallBuf = new Float32Array(MAX_FLUID_WALLS * 4 * 4);
  const mat3Buf = new Float32Array(9);
  const domainMemo = new Map(); // shapeKey -> domain (bounded 16 entries)
  let fallbackSlot = null;
  let bare = null;               // (what stands for an atlas where a frame reads none: a print that has a law, the marks alone)
  let slid = null;               // (the picture of one piece while a slider makes a new surface at every step: one, laid over again)
  let floatFbo = null, fieldFbo = null;   // (whether the card draws into RGBA16F, asked once; the target of bakeField)

  let totalCompiles = 0;
  let totalFboAllocs = 0;
  let psoWarmedH = false;
  let psoWarmedE = false;

  const deleteBakeEntry = (entry) => {
    if (!entry) return;
    try {
      if (entry.fields) for (const t of entry.fields) gl.deleteTexture(t);
      if (entry.far) gl.deleteTexture(entry.far);
      if (entry.lines) { gl.deleteTexture(entry.lines.way); gl.deleteTexture(entry.lines.ink); }
      if (entry.tex) gl.deleteTexture(entry.tex);
      if (entry.fbo) gl.deleteFramebuffer(entry.fbo);
    } catch {
      // ignore if context lost
    }
  };

  const cache = new DomainBakeCache(DOMAIN_CACHE_SLOTS, deleteBakeEntry);

  /**
   * The first draws with a program of this painter's: onto the canvas as long as nothing is shown there, and into the picture in light that
   * the shutter reads. Where the picture at hand is one it takes over they are made before it does, and if the strands are on the screen until
   * then, painted one by one, the second behind those that a picture waits for: the first can be made only as long as nothing stands on that canvas, and
   * held the picture in which this painter took over. Else the painter of the strands has them, for a page that rests (chain-gl-programs.js, firstDraw).
   */
  function firstDrawsOf(kind, made) {
    if (!chainGL || !chainGL.willFold) return [];
    const [vs, fs] = SPECS[kind], turn = chainGL.willFold(kind);
    const draws = ['canvas', 'light'].map((way) => ({
      name: 'fold' + kind, way, key: nameOfTexts(vs, fs) + way, weight: vs.length + fs.length, last: turn !== 'first' && way !== 'canvas',
      draw(isUnder = false) {                              // (isUnder: the picture is painted over it: chain-gl-programs.js, underPicture)
        if (lost || disposed || (way === 'canvas' && chainGL.isActive() && !isUnder)) return false;
        gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, wallUbo);
        drawFirst(gl, chainGL.getEmptyVao(), made, { into: way === 'canvas' ? null : { internal: gl.SRGB8_ALPHA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE } });
      },
    }));
    if (turn) return draws;
    chainGL.keepForRest(draws);
    return [];
  }

  function put(kind, program) {
    if (kind === 'H') progH = program; else progE = program;
    totalCompiles += 1;
  }
  /** That kind's program is begun, where it is still to be. One that the card would not have is not asked for again. quiet: no picture asks for it, and the page's progress bar says nothing of it. */
  function begin(kind, quiet = false) {
    if (!quiet) awaited.add(kind);
    if (!SPECS[kind] || jobs.has(kind) || isMade(kind) || lost || disposed) return;
    const [vs, fs] = SPECS[kind];
    if (!asyncCompile) {
      jobs.set(kind, null);
      try { put(kind, compileProgramWithUniforms(gl, vs, fs, { wall: true, label: 'domain-gl' })); } catch { /* the other painter has these pictures */ }
      return;
    }
    jobs.set(kind, shaderCompile.compileBatchAsync(gl, [[vs, fs, { wall: true, label: 'domain-gl' }]], {
      label: 'Compiling folding shaders',
      priority: 1,
      quiet,
      patient: true,                                       // (another painter has the picture until it is there)
      isCancelled: () => lost || disposed,
      firstDraws: (_, made) => firstDrawsOf(kind, made),
      onDone([program]) {
        jobs.set(kind, null);
        if (lost || disposed) return;
        put(kind, program);
        // (what the card draws into is asked here, and not by the first bake in a frame: it answers only when it is
        // through with all it was told, and held one up to 150 ms. Where it is at another painter's programs, once it is through with those)
        canRenderSrgbFbo();
        const askTheRest = () => { if (cardIsBusy()) setTimeout(askTheRest, 50); else if (!lost && !disposed) canRenderField(); };
        askTheRest();
        if (onShadersReady && awaited.has(kind)) onShadersReady();
      },
      onError: () => jobs.set(kind, null),
      onCancel: () => jobs.set(kind, null),
    }));
  }
  /** The same for a picture that asks whether it is there: that one begins none itself, and the card is given it in a turn of its own after it. (Asked for once: each picture that comes meanwhile would put that turn off.) */
  function beginAfter(kind) {
    if (!asyncCompile) { begin(kind); return; }
    awaited.add(kind);
    if (!SPECS[kind] || jobs.has(kind) || isMade(kind) || lost || disposed || toBegin.has(kind)) return;
    const task = shaderCompile.beginTask('Compiling folding shaders', 1, { quiet: true });      // (whoever waits for the page to be idle waits for it too)
    toBegin.add(kind);
    soon(beginKey + kind, () => { toBegin.delete(kind); begin(kind); task.finish(); return false; });
  }
  function forgetPrograms() {
    for (const job of jobs.values()) job?.cancel();
    jobs.clear();
    awaited.clear();
    progH = progE = null;
  }

  const init = () => {
    forgetPrograms();
    try {
      maxTexSize = limitsOf(gl).side;
      anisoExt = slantExtOf(gl);
      maxAniso = Math.min(DOMAIN_ANISO_MAX, limitsOf(gl).slant);
      wallUbo = createGlBuffer(gl, gl.UNIFORM_BUFFER, wallBuf.byteLength, gl.DYNAMIC_DRAW);
      wallDomain = null;
      wallCountCached = 0;
      inradiusCoshCached = 1.0;
      srgbFboCap = null;
      floatFbo = null;
      fieldFbo = null;
      bare = null;
      slid = null;
      // (that of the plane that is up, though its print is none that is folded: another chart, or another print, is. But on a card that links in its line, where the picture at hand would wait for it)
      for (const kind of ['H', 'E']) if (!asyncCompile || !chainGL?.willFold || chainGL.willFold(kind) || (chainGL.isOn?.(kind) && theLinks.isBeside())) begin(kind);
    } catch { /* a card that refuses what it is to draw from has no painter that folds */ }
  };

  if (gl.canvas && typeof gl.canvas.addEventListener === 'function') {
    gl.canvas.addEventListener('webglcontextlost', () => {
      lost = true;
      forgetPrograms();
      cache.clear();
    });
    gl.canvas.addEventListener('webglcontextrestored', () => {
      lost = false;
      emptyVao = gl.createVertexArray();         // (the one that was handed over went with the context)
      cache.clear();
      init();
    });
  }

  init();

  function resolvedBakeSize(opts) {
    const req = (opts && Number.isFinite(opts.bakeSize) ? opts.bakeSize : flag('domain.gl.bakeSize')) | 0;
    return Math.max(256, Math.min(maxTexSize, req || 2048));
  }

  function applyAnisoParam(tex, entry, isTouch = false) {
    if (!anisoExt || !anisoExt.TEXTURE_MAX_ANISOTROPY_EXT) return;
    const want = flag('domain.gl.aniso') ? (isTouch ? Math.min(4, maxAniso) : maxAniso) : 1;
    if (entry && entry.aniso === want) return;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameterf(gl.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, want);
    if (entry) entry.aniso = want;
  }

  function createBakeTarget(size) {
    const fbo = gl.createFramebuffer();
    totalFboAllocs += 1;
    let isSrgb = srgbFboCap !== false;
    let tex = null;

    const alloc = (srgb) => {
      tex = createTex2D(
        gl, size, size, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8,
        gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR_MIPMAP_LINEAR, gl.CLAMP_TO_EDGE, gl.LINEAR,
      );
      attachTex2D(gl, fbo, tex);
      if (srgbFboCap === null && srgb) {
        srgbFboCap = isTargetWhole(gl);
        return srgbFboCap;
      }
      return true;
    };

    if (!alloc(isSrgb)) {
      gl.deleteTexture(tex);
      isSrgb = false;
      alloc(false);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const entry = { fbo, tex, size, isSrgb, aniso: 0, bakeZoom: 1, bakeScaleE: 1 };
    applyAnisoParam(tex, entry);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return entry;
  }

  function deleteFallbackSlot() {
    if (!fallbackSlot) return;
    if (fallbackSlot.sharpTex) gl.deleteTexture(fallbackSlot.sharpTex);
    if (fallbackSlot.tmpTex) gl.deleteTexture(fallbackSlot.tmpTex);
    if (fallbackSlot.sharpFbo) gl.deleteFramebuffer(fallbackSlot.sharpFbo);
    if (fallbackSlot.tmpFbo) gl.deleteFramebuffer(fallbackSlot.tmpFbo);
  }

  function ensureFallbackBlurSlot(w, h) {
    const rw = Math.max(2, w | 0);
    const rh = Math.max(2, h | 0);
    if (fallbackSlot && fallbackSlot.w === rw && fallbackSlot.h === rh) return fallbackSlot;
    try { deleteFallbackSlot(); } catch { /* ignore */ }
    const srgb = canRenderSrgbFbo();
    const makeFboTex = () => {
      const fbo = gl.createFramebuffer();
      totalFboAllocs += 1;
      const tex = createColorTex(gl, rw, rh, srgb);
      attachTex2D(gl, fbo, tex);
      return { fbo, tex, srgb };
    };
    const sharp = makeFboTex();
    const tmp = makeFboTex();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    fallbackSlot = {
      w: rw, h: rh,
      sharpFbo: sharp.fbo, sharpTex: sharp.tex, sharpSrgb: sharp.srgb,
      tmpFbo: tmp.fbo, tmpTex: tmp.tex, tmpSrgb: tmp.srgb,
    };
    return fallbackSlot;
  }

  const freshModel = (m) => (m && isGeoStale(m) ? { ...m, geo: geometry(m.st) } : m);

  function resolveDomain(opts) {
    if (opts.domain) return opts.domain;
    const m = freshModel(opts.model);
    if (!m) return null;
    const key = domainShapeKey(m);
    let dom = domainMemo.get(key);
    if (!dom) {
      dom = buildFluidDomain(m);
      if (dom) {
        if (domainMemo.size >= 16) {
          const oldest = domainMemo.keys().next().value;
          if (oldest !== undefined) domainMemo.delete(oldest);
        }
        domainMemo.set(key, dom);
      }
    }
    return dom;
  }

  function resolvePicToDom(opts, domain) {
    if (opts.picToDom) return opts.picToDom;
    const m = freshModel(opts.model);
    if (m && domain) return picToDomMatrix(m, domain);
    return null;
  }

  /** How many times wider, by the plane's own measure, a line of the cell's picture is at the place q of the disc's picture than in the cell's middle: that picture is the disc about it. null: there is no such cell. */
  function widerAt({ model }, q) {
    const domain = resolveDomain({ model }), to = domain?.kind === 'H' ? resolvePicToDom({ model }, domain) : null;
    return to ? (1 + foldPoint(domain, apply(to.M, q)).q[2]) / 2 : null;
  }

  /** Does the card draw into the pictures the fields are kept in (bakeField, bakeLines)? Asked once. */
  function canRenderField() {
    if (floatFbo === null) {
      const ext = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
      const two = !!ext && gl.MIN !== undefined && probeFormat(gl, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT)
        // (the page does not ask about the two together: such a target is whole by the specification, and the answer comes when the card is through with what it has)
        && linesPictures(4, canRenderSrgbFbo(), () => asyncCompile || isTargetWhole(gl));
      floatFbo = !!two;
      if (two) for (const t of two) gl.deleteTexture(t);
    }
    return floatFbo;
  }
  /** May this picture be drawn from a field? (getOrBakeEntry says which are.) Then it is the other painter's until chain-gl has the fields' programs. */
  const mayField = (opts, domain) => domain.kind === 'H' && (straightRim(opts.chart) ? !domain.hasFunnel : opts.marks === false) && !domain.colorSym && flag('domain.gl.bands');
  const hasField = (opts, domain, { chartId }) => !!domain && mayField(opts, domain) && !(domain.hasFunnel && chartId === KLEIN_ID) && !!fieldBandsOf({ ...opts, cones: null }, true, true) && canRenderField();
  /** Are the fields' programs still in the making? (The pane is told when they are there.) */
  const fieldsToCome = () => !!chainGL && !!chainGL.prepareFields && canRenderField() && chainGL.prepareFields(onShadersReady) === null;
  /**
   * Is the atlas to go without what the shader lays, on the disc or Klein's chart: has a zoom come to where widths go over to the other painter's (bandLaw)? The atlas has a line as wide as the cell has it in its middle and thinner in every
   * copy farther out, on Klein's chart twice as wide in the middle of the picture; the other painter as wide as its pen wherever there is the room. Voronoi's field stands for the atlas there. Two kinds have to leave it for that: the thin
   * lines of a print of figures (the Pebbles' rims changed by 2 to 7 px in one frame until Sun 27 Dec 2026); and the bands beside a funnel's tint with the lines at the waists, for there the shader's are laid over the atlas, and its own looked out from under any that were thinner.
   */
  const goesOver = (opts, domain, widths) => !!widths && widths[0] > 0 && !straightRim(opts.chart) && !!(fieldLinesOf(opts) || (domain.hasFunnel && fieldBandsOf({ ...opts, cones: null }, true))) && canRenderField() && !fieldsToCome();
  const awaitsField = (opts, domain) => mayField(opts, domain) && fieldsToCome();
  const canDraw = (opts, domain) => canRenderDomainGL(opts, { gl, chainGL, domain }) && (opts.kind === 'S' || (isReady(opts.kind) && (opts.kind !== 'H' || !awaitsField(opts, domain))));

  /**
   * The bands of the half-plane's moving picture, as a field of distances over the domain, four features to a texture.
   * In the half-plane the unit has from no pixels at the rim to hundreds at the top, and a still band is 11 px wide
   * wherever it has the room. An atlas holds one width for each place of the domain: drawn from it, a band swelled
   * six times at the top as a hand came down, and fell back when it stopped (his note of Tue 8 Dec 2026, 12:40: "When
   * it stops scrolling ... the thickness jumps"). How far a place lies from the band's middle is the same wherever the
   * domain is laid, so the width is settled on the screen, by the still picture's own rule (bandsAt).
   */
  function bakeField(bakeOpts, bands) {
    const texs = [];
    if (!fieldFbo) { fieldFbo = gl.createFramebuffer(); totalFboAllocs += 1; }
    try {
      for (let i = 0; i < bands.length; i += 4) {
        const tex = createTex2D(gl, BAND_FIELD_SIZE, BAND_FIELD_SIZE, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR);
        texs.push(tex);
        attachTex2D(gl, fieldFbo, tex);
        // (written so far from the middle that its edge, its border's and a pixel beyond lie in it wherever it is drawn from)
        const four = bands.slice(i, i + 4).map((b) => ({ f: b.f, reach: 3 * b.rib }));
        if (!chainGL.renderToFbo(fieldFbo, BAND_FIELD_SIZE, BAND_FIELD_SIZE, { ...bakeOpts, bandField: four, nearer: FIELD_NEARER * bakeOpts.nearer })) throw new Error('no field');
      }
      return texs;
    } catch {
      for (const t of texs) gl.deleteTexture(t);
      return null;
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
  }

  /**
   * The thin lines of the half-plane's moving picture, likewise settled on the screen: the way from each place of the
   * domain to the nearest of them, and the ink there (chain-gl-ribbons.js, drawLineField). In the atlas a line is a
   * pixel and a quarter wide at the domain's own scale, so near the top it was drawn five times as wide, and the net of the
   * pieces' outlines stood out while a hand moved the picture and was gone when it stopped (his note of Fri 11 Dec 2026,
   * 22:04: "the outline of the thing just appears and disappears"). 12 MB, for any number of features.
   */
  function bakeLines(bakeOpts, law) {
    const size = BAND_FIELD_SIZE;
    const made = linesPictures(size, bakeOpts.srgb, (ink, way) => chainGL.renderToFbo(fieldFbo, size, size, { ...bakeOpts, lineField: { reach: LINE_REACH, ink, way }, nearer: FIELD_NEARER * bakeOpts.nearer }));
    return made && { way: made[0], ink: made[1], law: [2 * law.rib, law.wmax], under: law.under };
  }
  /** Those two pictures, with one depth behind them: fieldFbo holds each while draw(ink, the first of them) lays it. Null where a draw says no. */
  function linesPictures(size, srgb, draw) {
    const made = [], near = gl.createRenderbuffer();
    if (!fieldFbo) { fieldFbo = gl.createFramebuffer(); totalFboAllocs += 1; }
    const hold = (tex, depth) => {
      attachTex2D(gl, fieldFbo, tex);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    };
    try {
      gl.bindRenderbuffer(gl.RENDERBUFFER, near);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, size, size);
      gl.bindRenderbuffer(gl.RENDERBUFFER, null);
      for (const ink of [false, true]) {
        const tex = ink
          ? createColorTex(gl, size, size, srgb)
          : createTex2D(gl, size, size, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.NEAREST);
        made.push(tex);
        hold(tex, near);
        if (!draw(ink, made[0])) throw new Error('no field');
      }
      return made;
    } catch {
      for (const t of made) gl.deleteTexture(t);
      return null;
    } finally {
      hold(null, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteRenderbuffer(near);
    }
  }

  /**
   * Where a hyperbolic picture has its marks, or null where it has none: { gone, laid } (domain-cell.js, marksLook), of which the half-plane and the band have all laid over the picture; and `folds`: the mirrors' lines are drawn by the
   * folding shader itself, which knows how far each pixel lies from the sides of its piece. So it does wherever marks are laid on the disc and on Klein's chart. `up`: and on a surface with a mirror up a cusp at every zoom, where
   * the atlas then goes without them: in the atlas a line comes out the wider the deeper in the cusp the picture stands, and the shader holds each to its pen by its own place, so that nothing of the picture changes over as a
   * hand goes in and out. (But where a mirror is left out, for it is lit: gen-omit.js. That one the list knows, and the shader does not.)
   */
  function marksOf(opts, domain) {
    if (domain.kind !== 'H' || opts.marks === false) return null;
    if (straightRim(opts.chart)) return { gone: 1, laid: 1, folds: false, up: false };
    const { finer = 1 } = opts, G = chartGeomOf(opts), look = marksLook(bakedSwell(opts.chart, opts.zoom), worn(atlasStretch(G.Rpx / finer, dprOf(opts), resolvedBakeSize(opts), computeHypBakeZoom(domain), domain), G.zoom / finer));
    const all = !(opts.omitGen && opts.omitGen.omit), up = all && !!opts.model && (opts.model.st.corners || []).includes(Infinity);
    return { ...look, folds: all && (up || look.laid > 0), up };
  }

  /**
   * How often a mirror's line is laid, for the shader: where the surface is one side of a mirror (1), the stretches that run up a cusp are laid twice by the other painter, for each copy has its own
   * (marks-kept.js, holdSpecial); and where it is a polygon of mirrors (2), all of them are in the atlas, by the two tiles that share them (pattern.js, freshMarks).
   */
  const laysOf = (model) => (!(model && model.st && model.st.mirrorDouble) ? 0 : seamsMirror(model.st) ? 2 : 1);

  /** An atlas of one point, which nothing reads. */
  const bareEntry = () => bare || (bare = { tex: createColorTex(gl, 1, 1, true), size: 1, isSrgb: true, bakeZoom: 1, bakeScaleE: 1 });

  /**
   * What a frame is drawn from: the print's picture of one piece, made now where it is not kept. A print that has a law
   * (flat-law.js) and the marks alone have none. On the two charts that show a flat surface's whole plane the marks are not
   * in it either: the shader draws them (flat-marks.js), and there the picture has the cell once more, for infinity.
   * Of a hyperbolic one with marks (`where`: marksOf) it is the picture without them as soon as any are laid over it, and `marked`, the one that has them, as long as it is seen still.
   * `apart`: that one goes without what the shader lays itself (goesOver).
   */
  function entryFor(opts, domain, bakeSize, law, where = null, apart = false) {
    if (law || opts.marksAlone) return { entry: bareEntry(), cacheHit: true };
    if (where) {
      const marked = where.gone < 1 ? getOrBakeEntry(where.up ? { ...opts, mirrors: false } : opts, domain, bakeSize) : null;
      if (!(where.gone > 0)) return marked;
      const plain = getOrBakeEntry({ ...opts, marks: false, apart }, domain, bakeSize);
      return plain && { entry: plain.entry, cacheHit: plain.cacheHit && (!marked || marked.cacheHit), marked: marked && marked.entry };
    }
    if (!wholePlane(opts)) return getOrBakeEntry(apart ? { ...opts, apart } : opts, domain, bakeSize);
    const cell = printCell(opts, domain), baked = getOrBakeEntry({ ...opts, marks: false }, cell, bakeSize);
    if (baked && !(baked.entry.far && baked.cacheHit)) baked.entry.far = bakeFar(baked.entry, cell);
    return baked;
  }

  /**
   * The cell of a flat pattern as a small picture that goes on over its own edges, its sides the lattice's two steps, with
   * all its smaller pictures: the last of them, one point, is the mean of the cell. That is what stands at infinity. The
   * atlas itself is a square with the cell in it and a margin round that, and its own last point is the mean of the square:
   * until Tue 22 Dec 2026 a disc of another tone stood round infinity on Riemann's sphere, a fifth too bright under the Voronoi of
   * ∗632 and two thirds under the Pinwheels of 2222. Read from the atlas by the flat shader itself.
   */
  function bakeFar(entry, domain) {
    const tex = entry.far || createTex2D(gl, FAR_SIZE, FAR_SIZE, entry.isSrgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR_MIPMAP_LINEAR, gl.REPEAT, gl.LINEAR);
    if (!fieldFbo) { fieldFbo = gl.createFramebuffer(); totalFboAllocs += 1; }
    attachTex2D(gl, fieldFbo, tex);
    beginDomainDrawState(fieldFbo, FAR_SIZE, FAR_SIZE, true, entry.tex);
    gl.bindVertexArray(emptyVao);
    submitDomainEPass(domain, entry, {
      cx: 0, cy: 1, scaleE: 1, chartId: PLANE_ID, projR: 0, stereoR: 0, Rpx: 1, fboDpr: 1, riemannView: I3, W: 1, H: 1, invPxScaleX: 1 / FAR_SIZE, invPxScaleY: 1 / FAR_SIZE,
      Vi: [domain.e1[0], domain.e2[0], 0, domain.e1[1], domain.e2[1], 0], dstLinear: entry.isSrgb ? 1 : 0, groundLin: NO_GROUND, groundSrgb: NO_GROUND, noFar: true,
    });
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    applyAnisoParam(tex, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return tex;
  }

  function getOrBakeEntry(opts, domain, bakeSize) {
    let bakeInputOpts = opts;
    // (a colour symmetry: the collars are baked in its three inks, which the painter then permutes)
    const symColors = symCollarColors(domain, bakeInputOpts);
    if (symColors) bakeInputOpts = { ...bakeInputOpts, colors: symColors };
    const isTouch = bakeInputOpts && bakeInputOpts.isTouch !== undefined ? !!bakeInputOpts.isTouch : defaultIsTouch;
    const bakeZoom = domain.kind === 'H' ? computeHypBakeZoom(domain) : 1.0;
    // (the half-plane's bands come from a field, and its atlas has them as wide as the plane has: an entry of its own.
    // The disc's and Klein's atlas is as it was, with the field beside it, but where it holds the marks too: what is
    // drawn over the bands in it no field has. A funnel's tint the bands do not touch: on the disc they are laid over
    // the atlas there, and are nowhere narrower than its own, which they hide)
    const uhp = straightRim(bakeInputOpts.chart);   // (the band's too: both have a unit from no pixels to hundreds)
    const fields = mayField(bakeInputOpts, domain);
    // (the Rings' too in the half-plane, which rests with the other painter, and for a finer part of a picture that the Surface wears. The band rests with this one, from the atlas)
    const rings = isHalfPlane(bakeInputOpts.chart) || opts.finer > 1, bandsIn = (o) => fieldBandsOf(o, !uhp, rings);
    const wantBands = fields && !!bandsIn({ ...bakeInputOpts, cones: null }) && canRenderField();
    // (and the half-plane's thin lines: the atlas then goes without them. The disc's and Klein's once their width goes over to the other painter's: goesOver)
    const wantLines = fields && (uhp || !!opts.apart) && !wantBands && !!fieldLinesOf(bakeInputOpts) && canRenderField();
    // (and in a finer part the atlas has the lines at the funnels' waists no more: the shader's are all there are. So too once widths go over)
    const wantCuffs = domain.hasFunnel && (wantBands ? opts.finer > 1 || !!opts.apart : wantLines && !!opts.apart);
    const key = buildDomainBakeKey(bakeInputOpts, domain, bakeSize, bakeZoom) + (wantBands ? (uhp ? '|bands' : '|field') : wantLines ? '|lines' : '') + (wantCuffs ? '|waists' : '');
    const layField = (entry, bakeOpts, bands) => {
      entry.fields = bakeField(bakeOpts, bands);
      if (!entry.fields) return false;
      entry.bands = packBands(bands, entry.isSrgb);
      entry.atlasRpx = bakeOpts.Rpx;
      entry.tinted = !!(bakeOpts.funnels && bakeOpts.funnels.length);
      // (the lines at the funnels' waists lie over the bands: over the field's the shader lays them. Until Sat 26 Dec 2026 it did so in a finer part alone, and in the picture itself the line of 23f slipped behind
      // its Voronoi as the bands came from the field, from 1.9 times on at a phone's size, and was over them again where the other painter took over, at 2.8)
      entry.cuffs = packCuffs(bakeOpts, entry.isSrgb);
      return true;
    };
    const hit = bakeInputOpts.sliding && slid && slid.key === key ? slid : cache.get(key);
    if (hit) {
      applyAnisoParam(hit.tex, hit, isTouch);
      // (the picture without the marks may be wanted before the fields' programs are there, for the one with them asks for none: it has its field as soon as they are)
      if (hit.late && !fieldsToCome()) { hit.late = false; const cell = { ...discCell(bakeInputOpts, domain, bakeSize, hit.isSrgb, bakeZoom), nearer: 1 }; layField(hit, cell, bandsIn(cell)); }
      return { entry: hit, cacheHit: true };
    }
    if (!chainGL || typeof chainGL.renderToFbo !== 'function') return null;

    if (bakeInputOpts.sliding && !slid) slid = createBakeTarget(bakeSize);
    const entry = bakeInputOpts.sliding ? slid : createBakeTarget(bakeSize);
    entry.bakeZoom = bakeZoom; entry.cuffs = null;

    let bakeOpts = domain.kind === 'E' ? flatCell(bakeInputOpts, domain, bakeSize, entry.isSrgb) : discCell(bakeInputOpts, domain, bakeSize, entry.isSrgb, bakeZoom);
    if (domain.kind === 'E') entry.bakeScaleE = bakeOpts.scaleE * bakeOpts.dpr;
    // (the curves are as round as the atlas can show, which is looked at until one of its pixels is one of the screen's; but not where a slider makes another at every step)
    bakeOpts.nearer = bakeInputOpts.sliding ? 0 : 1;

    entry.late = wantBands && !uhp && !wantCuffs && fieldsToCome();
    const bands = wantBands && !entry.late ? bandsIn(bakeOpts) : null;
    if (bands && layField(entry, bakeOpts, bands)) {
      if (uhp) bakeOpts = { ...bakeOpts, wholeBands: true };
      if (wantCuffs && entry.cuffs) bakeOpts = { ...bakeOpts, noCuffs: true };
      // (nor its bands: they are all from the field, and the atlas is there for the funnel's tint alone. Stretched nine times its own looked out from under them, a saw along every edge of 33f: found Fri 25 Dec 2026)
      if (wantCuffs) bakeOpts = { ...bakeOpts, collar: [] };
    }
    // (what has lines under it has no ground of its own: the shader puts that under them both)
    if (wantLines && (entry.lines = bakeLines(bakeOpts, fieldLinesOf(bakeOpts)))) {
      if (wantCuffs) entry.cuffs = packCuffs(bakeOpts, entry.isSrgb);
      bakeOpts = { ...bakeOpts, noLines: true, drawGround: !entry.lines.under, noCuffs: !!entry.cuffs };
    }
    const ok = chainGL.renderToFbo(entry.fbo, bakeSize, bakeSize, bakeOpts);
    if (!ok) {
      deleteBakeEntry(entry);
      if (entry === slid) slid = null;
      return null;
    }

    gl.bindTexture(gl.TEXTURE_2D, entry.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    applyAnisoParam(entry.tex, entry, isTouch);
    gl.bindTexture(gl.TEXTURE_2D, null);

    if (entry === slid) { slid.key = key; return { entry, cacheHit: false }; }
    cache.put(key, entry);
    if (isTouch && bakeSize >= 2048) {
      while (cache.size > 4) {
        const oldestKey = cache.keys()[0];
        if (oldestKey === undefined || oldestKey === key) break;
        cache.delete(oldestKey);
        cache.evictions++;
      }
    }
    return { entry, cacheHit: false };
  }

  function canRender(opts) {
    return !lost && canDraw(opts, opts ? resolveDomain(opts) : null);
  }

  function isCrisp(opts) {
    if (!opts || !opts.W || !opts.H) return false;
    const dpr = dprOf(opts), bakeSize = resolvedBakeSize(opts), G = chartGeomOf(opts);
    if (opts.kind === 'H') {
      if (G.chartId === UHP_ID) return false; // UHP top can magnify arbitrarily
      // (a part of a picture that the Surface wears, disc.js, setPart: bands from a field are sharp at any size)
      const dom = resolveDomain(opts), { finer = 1 } = opts, large = finer > 1 && hasField(opts, dom, G) ? finer : 1;
      const stretch = atlasStretch(midRpx(G) / large, dpr, bakeSize, computeHypBakeZoom(dom), dom);
      return (straightId(G.chartId) ? stretch : worn(stretch, G.zoom / large)) <= 1;                 // (on the band the two have one width, and nothing to go over)
    }
    if (opts.kind === 'E') {
      if (lawOf(opts)) return true;
      const dom = resolveDomain(opts);
      if (!dom) return false;
      const { bakeScaleE } = computeEuclidBakeMetrics(dom, bakeSize);
      const scaleE = opts.scaleE || 100;
      return bakeScaleE >= 0.94 * scaleE * dpr;
    }
    return true;
  }

  /** Whether marks are laid over the picture, and so are to be in the list that it is handed. */
  const laysMarks = (opts) => { const domain = opts && !lost && isMade(opts.kind) ? resolveDomain(opts) : null, where = domain && marksOf(opts, domain); return !!where && where.laid > 0; };

  /** Whether the cell is so large that its picture is too coarse at its ends already at zoom 1, in any chart. */
  function isCoarse(opts) {
    if (!opts || opts.kind !== 'H' || !(opts.Rpx > 0)) return false;
    const dpr = dprOf(opts);
    const z = Number.isFinite(opts.zoom) && opts.zoom > 0 ? opts.zoom : 1, dom = resolveDomain(opts);
    return !!dom && farTexels(dom, resolvedBakeSize(opts), (opts.Rpx / z) * dpr) < FAR_TEXELS;
  }

  function beginDomainDrawState(fbo, w, h, clearTarget, tex, onTop = false) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, w, h);
    if (clearTarget || onTop) {
      gl.disable(gl.SCISSOR_TEST);
    } else {
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, 0, 1, 1);
    }
    // (over what the canvas has already)
    if (onTop) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); } else gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    if (clearTarget) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
  }

  function submitDomainHPass(domain, entry, p) {
    if (domain !== wallDomain) {
      const packed = packDomainWalls(domain, wallBuf);
      wallDomain = domain;
      wallCountCached = packed.wallCount;
      inradiusCoshCached = packed.inradiusCosh;
      wallUploads += 1;
      gl.bindBuffer(gl.UNIFORM_BUFFER, wallUbo);
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, wallBuf);
      gl.bindBuffer(gl.UNIFORM_BUFFER, null);
    }
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, wallUbo);
    const wallCount = wallCountCached;
    const inradiusCosh = inradiusCoshCached;

    const u = progH.u;
    gl.useProgram(progH.prog);
    gl.uniform1i(u.uBakeTex, 0);
    gl.uniform1i(u.uChart, p.chartId);
    gl.uniform4f(u.uUhp, p.y0, p.S, p.cosA, p.sinA);
    gl.uniform2f(u.uCenter, p.cx, p.cy);
    gl.uniform1f(u.uRpx, p.deep ? 1 : p.Rpx);
    bindDeepUniforms(gl, u, p.deep ? { deep: p.deep } : null);
    gl.uniform1f(u.uDpr, p.fboDpr);
    gl.uniform2f(u.uSize, p.W, p.H);
    gl.uniform2f(u.uInvPxScale, p.invPxScaleX, p.invPxScaleY);
    gl.uniformMatrix3fv(u.uPicToDom, false, mat3Buf);
    gl.uniform1i(u.uWallCount, wallCount);
    gl.uniform1i(u.uMaxFoldSteps, foldStepsForDomain(domain, inradiusCosh, p.chartId));
    gl.uniform1f(u.uInradiusCosh, inradiusCosh);
    gl.uniform1f(u.uBakeSize, entry.size);
    gl.uniform1f(u.uBakeZoom, entry.bakeZoom || 1.0);
    gl.uniform1f(u.uBakeLinear, entry.isSrgb ? 1.0 : 0.0);
    gl.uniform1f(u.uDstLinear, p.dstLinear);
    if (u.uOpaqueRim !== undefined && u.uOpaqueRim !== null) gl.uniform1f(u.uOpaqueRim, p.opaqueRim);
    gl.uniform3f(u.uGroundLin, p.groundLin[0], p.groundLin[1], p.groundLin[2]);
    gl.uniform3f(u.uGroundSrgb, p.groundSrgb[0], p.groundSrgb[1], p.groundSrgb[2]);
    if (u.uColorSym !== undefined && u.uColorSym !== null) gl.uniform1i(u.uColorSym, p.colorSym ? 1 : 0);
    if (u.uColorPerm0 !== undefined && u.uColorPerm0 !== null) gl.uniform3f(u.uColorPerm0, p.permD[0], p.permD[1], p.permD[2]);
    if (p.inkBasisD && u.uInk !== undefined && u.uInk !== null) gl.uniformMatrix3fv(u.uInk, false, p.inkBasisD.M);
    if (p.inkBasisD && u.uInkInv !== undefined && u.uInkInv !== null) gl.uniformMatrix3fv(u.uInkInv, false, p.inkBasisD.Minv);
    if (u.uDark !== undefined && u.uDark !== null) gl.uniform1f(u.uDark, p.dark ? 1.0 : 0.0);
    if (u.uMirror !== undefined && u.uMirror !== null) gl.uniform4f(u.uMirror, ...mirrorOf(p.mirrorInk, entry.isSrgb, p));
    if (u.uMirrorInk !== undefined && u.uMirrorInk !== null) gl.uniform4f(u.uMirrorInk, ...mirrorOf(p.mirrorInk, false, p));
    if (u.uMirrorPen !== undefined && u.uMirrorPen !== null) gl.uniform4f(u.uMirrorPen, p.folds ? mirrorPen(false, p.most) : 0, p.lays || 0, p.atlasRpx || 1, p.gone ?? 1);
    if (u.uMirrorLaw !== undefined && u.uMirrorLaw !== null) gl.uniform3f(u.uMirrorLaw, mirrorPen(false, p.most || MARK_MAX) / 2, crowdedAt(p.most || MARK_MAX).lo, Math.min(1e6, p.lineRoom || 1e6));
    setFadeZUniform(gl, u.uFadeZ, false, p, p.deep ? 0 : p.sceneR);   // (past 16 times it has no such ring: it goes over to the other painter's picture long before)
    if (u.uPrintMean !== undefined && u.uPrintMean !== null) {
      const { past, goes } = listedOf(p.sum, p.sceneR || 0, p.hasLight);
      gl.uniform4f(u.uPrintMean, ...meanInAtlas(p.hasLight ? p.sum : null, entry.isSrgb)); gl.uniform4f(u.uPast, ...past); gl.uniform1f(u.uGoes, goes);
    }
    if (u.uBandLaw !== undefined && u.uBandLaw !== null) gl.uniform4fv(u.uBandLaw, p.widths || AS_BAKED);
    const { bands, lines } = p;
    const cuffs = (bands || p.over === 2) && entry.cuffs ? entry.cuffs : null;
    if (u.uCuffs !== undefined && u.uCuffs !== null) {
      gl.uniform1i(u.uCuffs, cuffs ? cuffs.n : 0); gl.uniform1f(u.uBandOver, p.over || 0);
      if (cuffs) { gl.uniform3fv(u.uCuff, cuffs.way); gl.uniform3fv(u.uCuffInk, cuffs.ink); }
    }
    if (u.uBands !== undefined && u.uBands !== null) {
      gl.uniform1i(u.uBands, bands ? bands.n : 0);
      // (a sampler with nothing of its own to read looks at the atlas, which is bound)
      [u.uField, u.uField2, u.uField3, u.uField4].forEach((at, i) => gl.uniform1i(at, bands && entry.fields[i] ? 1 + i : 0));
    }
    if (bands) {
      gl.uniform3fv(u.uBand, bands.law);
      gl.uniform3fv(u.uBandInk, bands.ink);
      gl.uniform1f(u.uBandLeast, bands.least);
    }
    const held = bands ? entry.fields.slice() : lines ? [lines.way, lines.ink] : [];
    if (p.marked) held.push(p.marked.tex);
    if (u.uMarked !== undefined && u.uMarked !== null) { gl.uniform1f(u.uMarked, p.marked ? p.markedSeen : 0); gl.uniform1i(u.uMarkedTex, p.marked ? held.length : 0); }
    if (u.uLines !== undefined && u.uLines !== null) {
      gl.uniform1i(u.uLines, lines ? (lines.under ? 1 : 2) : 0);
      gl.uniform1i(u.uLineWay, lines ? 1 : 0);
      gl.uniform1i(u.uLineInk, lines ? 2 : 0);
      if (lines) gl.uniform2f(u.uLineLaw, lines.law[0], lines.law[1] * Math.max(1, p.zoom || 1));
    }
    for (let i = 0; i < held.length; i++) { gl.activeTexture(gl.TEXTURE1 + i); gl.bindTexture(gl.TEXTURE_2D, held[i]); }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    for (let i = 0; i < held.length; i++) { gl.activeTexture(gl.TEXTURE1 + i); gl.bindTexture(gl.TEXTURE_2D, null); }
    if (held.length) gl.activeTexture(gl.TEXTURE0);
  }

  function submitDomainEPass(domain, entry, p) {
    const u = progE.u;
    gl.useProgram(progE.prog);
    gl.uniform1i(u.uBakeTex, 0);
    gl.uniform2f(u.uCenter, p.cx, p.cy);
    gl.uniform1f(u.uScaleE, p.scaleE);
    if (u.uEuclidChart !== undefined && u.uEuclidChart !== null) gl.uniform1i(u.uEuclidChart, p.chartId);
    if (u.uEuclidParam !== undefined && u.uEuclidParam !== null) gl.uniform4f(u.uEuclidParam, p.chartId === PROJ_ID ? p.projR : 0, 0, 0, 0);
    if (u.uRpx !== undefined && u.uRpx !== null) gl.uniform1f(u.uRpx, p.Rpx);
    if (u.uDpr !== undefined && u.uDpr !== null) gl.uniform1f(u.uDpr, p.fboDpr);
    if (p.near) setBall(gl, u, p.near);
    gl.uniform2f(u.uSize, p.W, p.H);
    gl.uniform2f(u.uInvPxScale, p.invPxScaleX, p.invPxScaleY);
    gl.uniform3f(u.uVi0, p.Vi[0], p.Vi[1], p.Vi[2]);
    gl.uniform3f(u.uVi1, p.Vi[3], p.Vi[4], p.Vi[5]);
    gl.uniform4f(u.uInvLat, domain.inv[0], domain.inv[1], domain.inv[2], domain.inv[3]);
    gl.uniform2f(u.uE1, domain.e1[0], domain.e1[1]);
    gl.uniform2f(u.uE2, domain.e2[0], domain.e2[1]);
    gl.uniform1f(u.uBakeScaleRatio, entry.bakeScaleE / entry.size);
    gl.uniform1f(u.uBakeSize, entry.size);
    gl.uniform1f(u.uBakeLinear, entry.isSrgb ? 1.0 : 0.0);
    gl.uniform1f(u.uDstLinear, p.dstLinear);
    gl.uniform3f(u.uGroundLin, p.groundLin[0], p.groundLin[1], p.groundLin[2]);
    gl.uniform3f(u.uGroundSrgb, p.groundSrgb[0], p.groundSrgb[1], p.groundSrgb[2]);
    const law = p.law || null, marks = p.marks || null, far = p.noFar ? null : entry.far || null;
    gl.uniform1i(u.uLawN, law ? law.n : 0);
    if (law) {
      gl.uniform4fv(u.uLawFam, law.fam);
      gl.uniform4fv(u.uLawLine, law.line);
      gl.uniform3f(u.uLawShear, law.shear[0], law.shear[1], law.shear[2]);
      gl.uniform3fv(u.uLawTone, law.tone);
      gl.uniform3fv(u.uLawInk, law.ink);
    }
    gl.uniform1i(u.uMarkN, marks ? marks.lines : 0);
    gl.uniform1i(u.uMarkP, marks ? marks.points : 0);
    if (marks) {
      gl.uniform4fv(u.uMarkFam, marks.fam);
      gl.uniform4fv(u.uMarkWay, marks.way);
      gl.uniform2fv(u.uMarkFrom, marks.from);
      gl.uniform4fv(u.uMarkPt, marks.pt);
      gl.uniform2fv(u.uMarkTo, marks.to);
      gl.uniform4fv(u.uMarkInk, marks.inks);
      gl.uniform4f(u.uMarkPen, marks.pen[0], marks.pen[1], marks.pen[2], marks.pen[3]);
      gl.uniform1f(u.uMarkArrow, marks.arrow);
      gl.uniform3f(u.uMarkFade, marks.fade[0], marks.fade[1], marks.fade[2]);
    }
    gl.uniform1f(u.uOver, p.over ? 1 : 0);
    gl.uniform1f(u.uShade, p.shadeLater ? 0 : 1);
    gl.uniform1f(u.uOpen, p.opened ? 1 : 0);
    if (p.opened) { gl.uniform3f(u.uBallTurn, ...p.opened.turn); gl.uniform4f(u.uSlid, ...p.opened.slid); gl.uniform1f(u.uGrown, p.opened.grown); gl.uniform2f(u.uPivot, ...p.opened.about); }
    gl.uniform1f(u.uFar, far ? 1 : 0);
    // (a sampler with nothing of its own to read looks at the atlas, which is bound)
    gl.uniform1i(u.uFarTex, far ? 1 : 0);
    if (far) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, far); }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (far) { gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0); }
  }

  /**
   * The half-plane's marks and mirrors, and the band's, in no atlas (they would swell towards the top as its bands did): the still
   * picture's own painter lays those it is given (page-scene-reach.js, marksAlone) over the folded picture, and before the
   * shutter, so that they go through it with the print. Drawn over the finished frame they rode sharp on blurred bands,
   * against the rule he gave one layer at a time (3 Dec 2026 the mirror lines, 4 and 9 Dec the generators: "The
   * generators are exhibiting significant ghosting"; DESIGN_PRINCIPLES.md, principle 3).
   */
  function layMarks(opts, where, fbo, w, h, linear) {
    if (!where || !(where.laid > 0) || !chainGL || typeof chainGL.renderToFbo !== 'function') return false;
    const { folds, laid } = where, segs = folds ? null : opts.segs, lines = folds && opts.lines ? opts.lines.filter((l) => !l.mirror) : opts.lines;
    if (![opts.cones, lines, segs, opts.funnels].some((list) => list && list.length)) return folds;
    return !!chainGL.renderToFbo(fbo, w, h, {
      ...opts, lines, segs, laid, clear: false, drawGround: false, srgb: linear, drawCones: true, marksOff: opts.marks === false, noFunnelFill: true,
      frames: opts.frames || (opts.commas && opts.commas.frames) || null,
      collar: [], byF: null, scene: opts.scene || null, model: opts.model || null, view: opts.view || opts.model?.st?.view || null,
      rims: null, commas: null, weave: null, selC: null, selK: null, mark: null,
    });
  }

  const fail = (reason) => ({ rendered: false, reason });
  const chartGeomOf = (opts) => chartGeomAt(opts.chart || 'disc', opts.W, opts.H, opts.uhpAngle || 0, opts.cx, opts.cy, opts.Rpx, opts.zoom || 1, opts.deep || null);

  /** The globe is the chain's (sphere-gl.js): its answer in this painter's words. */
  function renderGlobe(opts) {
    if (!opts.sphereCanonScene || !chainGL || typeof chainGL.renderSphere !== 'function') return fail('sphere-unavailable');
    if (!chainGL.renderSphere(opts)) return fail('sphere-failed');
    const bi = chainGL.blurInfo ? chainGL.blurInfo() : {};
    return {
      rendered: true,
      kind: 'S',
      delegated: 'sphere-gl',
      cacheHit: true,
      blurActive: !!bi.blurActive,
      blurPasses: bi.blurPasses || 0,
      passes: bi.passes ?? bi.blurPasses ?? 0,
      blurTaps: bi.blurTaps || 0,
      effectiveTaps: bi.effectiveTaps || bi.blurTaps || 0,
      blurSteps: bi.blurSteps > 0 ? bi.blurSteps : (bi.blurActive ? 1 : 0),
      blurJitter: !!bi.blurJitter,
      jitter: !!(bi.jitter ?? bi.blurJitter),
      drewCones: true,
      drewLines: true,
      drewSegs: true,
      drewOverlay: true,
      drsScale: bi.drsScale || 1,
      pxPerCss: bi.pxPerCss || (opts.dpr || 1),
      sphereFaceSize: bi.sphereFaceSize || 0,
      ppt: Number.isFinite(bi.ppt) && bi.ppt > 0 ? bi.ppt : 1.0,
    };
  }

  /** The flat chart's geometry, where the caller has put it. */
  function flatGeomOf(opts, subtype, scaleE) {
    const { W, H } = opts, Ge = euclidChartGeom(opts.chart || 'plane', W, H, { subtype, zoom: opts.zoom || 1, scaleE, cellScale: opts.cellScale || 1, riemannView: opts.riemannView, fitW: opts.fitW || W });
    if (opts.cx !== undefined) Ge.cx = opts.cx;
    if (opts.cy !== undefined) Ge.cy = opts.cy;
    if (opts.Rpx !== undefined) Ge.Rpx = opts.Rpx;
    return Ge;
  }

  /** How far the picture goes over the frame's exposure, CSS px (Ge, echart, scaleE: the flat chart's); 0 for a frame that has none. */
  function shutterTravel(opts, G, Ge, echart, scaleE) {
    const { motion, W, H } = opts;
    if (!(motion && motion.open > 0 && (!motion.gate || motion.gate <= 0) && chainGL && typeof chainGL.applyBlurToFbo === 'function')) return 0;
    if (chainGL.canShut && !opts.marksAlone && !chainGL.canShut(!!echart)) return 0;        // (sharp until the shutter's programs are there)
    const zoomT = Number.isFinite(motion.zoomTravelPx) && motion.zoomTravelPx > 0 ? motion.zoomTravelPx : 0;
    let t0;
    if (Ge) {
      t0 = Ge.chartId === PLANE_ID ? eMaxTravelPx(motion.X, motion.open, W, H, Ge.cx, Ge.cy, scaleE)
        : echart ? chartTravelPx(echart, motion.X, motion.omega, motion.open)
          : -1;
      if (!(t0 >= 0)) return 0;
    } else if (G.deep) {
      // (past 16 times by a pass of its own. Until that is made the picture is painted on the canvas itself, sharp)
      if (!chainGL.prepareDeepShutter?.()) return 0;
      t0 = deepTravelPx(G.deep, W, H, motion.X, motion.open);
    } else {
      const rawT = psuMaxTravel(motion.X, motion.open) * (G.chartId === UHP_ID ? G.S : G.Rpx);
      t0 = G.chartId === BAND_ID ? bandMaxTravelPx(G, W, H, motion.X, motion.open) : G.chartId === UHP_ID ? Math.max(rawT, uhpMaxTravelPx(G, W, H, motion.X, motion.open)) : rawT;
    }
    return zoomT > 0 ? Math.hypot(t0, zoomT) : t0;
  }

  /** How many of the atlas's pixels stand for one of the screen's in the middle, to three places: 0 in the half-plane and on the flat discs. */
  function atlasPptOf(domain, entry, G, Ge, scaleE, dpr) {
    const raw = domain.kind === 'H'
      ? (G.chartId === UHP_ID ? 0 : (0.5 * entry.size * (entry.bakeZoom || 1)) / Math.max(1, midRpx(G) * dpr))
      : (Ge.chartId === PLANE_ID ? ((entry.bakeScaleE || 0) / Math.max(1, scaleE * dpr)) : 0);
    return Number.isFinite(raw) ? +raw.toFixed(3) : 0;
  }

  const fitCanvas = (w, h) => { if (gl.canvas) sizeCanvas(gl.canvas, w, h); };
  /** The canvas shows a frame with no shutter: the next moving frame's soft end has no way before it to reach back over. */
  function noteSharp() {
    if (chainGL && typeof chainGL.setVisible === 'function') chainGL.setVisible(true);
    if (chainGL && typeof chainGL.markDefaultFboDrawn === 'function') chainGL.markDefaultFboDrawn();
    if (chainGL && typeof chainGL.noteSharpFrame === 'function') chainGL.noteSharpFrame();
  }

  function render(opts) {
    if (!flag('domain.gl')) return fail('flag-off');
    if (!opts || !opts.W || !opts.H) return fail('invalid-size');

    if (lost) return fail('not-ready');
    if (opts.kind === 'S') return renderGlobe(opts);

    const domain = resolveDomain(opts);
    if (!canDraw(opts, domain)) return fail(isMade(opts.kind) ? 'cannot-render' : 'not-ready');

    // (`onTop`: the marks alone, laid on a print that chain-gl's shutter has just put on the canvas in this same frame, and has told of: disc.js, blurRound)
    const picToDom = resolvePicToDom(opts, domain), alone = !!opts.marksAlone, onTop = alone && !!opts.onTop;
    if (!picToDom) return fail('no-pic-to-dom');

    const { W, H } = opts;
    const dpr = opts.dpr || 1;
    const wPx = Math.max(2, Math.round(W * dpr));
    const hPx = Math.max(2, Math.round(H * dpr));
    const G = chartGeomOf(opts);
    const scaleE = opts.scaleE || 1;
    const subE = domain.kind === 'E' ? opts.euclidSubtype || euclidSubtype(opts.model) || 'wallpaper' : null;
    const Ge = domain.kind === 'E' ? flatGeomOf(opts, subE, scaleE) : null;

    const motion = opts.motion || null;
    // (the projective chart and Riemann's sphere: the plane's step carried through the chart, and the sphere's turn,
    // e-chart-motion.js. Until Mon 14 Dec 2026 the plane chart alone had a shutter here: n-1214-204840)
    const echart = echartOf(Ge, scaleE), near = echart && echart.near;
    const travel = shutterTravel(opts, G, Ge, echart, scaleE);
    const blurRamp = travel >= 0.75 ? blurOnsetRamp(travel) : 0;
    const useBlur = !(blurRamp <= 0.02);
    // (the blur coming on shortens the whole exposure: the open time, the frame's step and its zoom alike)
    const blurMotion = useBlur ? rampedMotion(motion, blurRamp) : motion;
    const effTravel = travel * blurRamp;

    const bakeSize = resolvedBakeSize(opts), law = domain.kind === 'E' && !alone ? lawOf(opts) : null, whole = wholePlane(opts);
    // (a colour symmetry has this painter at every zoom: nothing goes over)
    const widths = domain.kind === 'H' && !domain.colorSym ? bandLaw({ chartId: G.chartId, Rpx: G.Rpx, zoom: G.zoom, finer: opts.finer, dpr, bakeSize, bakeZoom: computeHypBakeZoom(domain), atlasRpx: resolveHypTargetRpx(opts, domain), domain }) : null;
    const where = marksOf(opts, domain), apart = goesOver(opts, domain, widths), baked = entryFor(opts, domain, bakeSize, law, where, apart), marks = whole && opts.marks !== false ? flatMarksOf(opts.model, domain, { omit: opts.omitGen && opts.omitGen.omit }) : null;
    if (!baked) return fail('bake-failed');
    const { entry, cacheHit } = baked;
    // (what the print comes to by the rim, once the picture goes over to the other painter's, which has that light in its ground on the disc; and how far out it goes where that ground is bare: chain-gl-rim.js, and for a flick chain-gl-kept.js)
    const isGoing = !!widths && widths[0] > 0, sum = isGoing ? sumOfPrint({ collar: opts.collar, commas: opts.commas, weave: opts.weave, colors: opts.colors, ribbon: opts.ribbon, edgeRgb: safeHexRgb(opts.edge, [0.07, 0.09, 0.09]), model: opts.model }) : null;
    const hasLight = !!sum && sum.isLit && G.chartId === DISC_ID && !G.deep, bareFrom = isGoing && !hasLight ? opts.sceneR || 0 : 0;

    let targetFbo = null;
    let targetW = wPx;
    let targetH = hPx;
    let dstLinear = 0;
    let sharpSlot = null;
    let drsScale = 1;

    // (the marks alone take their exposure in the pass that draws them, and go straight to the screen)
    const opened = alone && echart && motion && motion.open > 0 ? exposureOf(motion, Ge, near) : null;
    if (useBlur && !alone) {
      if (typeof chainGL.getBlurTarget === 'function') {
        sharpSlot = chainGL.getBlurTarget(wPx, hPx, opts.drsTier || 0, dpr, travel);
      }
      if (!sharpSlot) {
        sharpSlot = ensureFallbackBlurSlot(wPx, hPx);
      }
      targetFbo = sharpSlot.sharpFbo;
      targetW = sharpSlot.w;
      targetH = sharpSlot.h;
      dstLinear = sharpSlot.sharpSrgb ? 1 : 0;
      drsScale = targetW / wPx;
    } else {
      fitCanvas(wPx, hPx);
    }

    // (the ball's shade stands still while the pattern goes by under it: the shutter lays it, where the card has made that program.
    // The projective chart's disc has no shade: for a day, until Wed 23 Dec 2026, it got the ball's as a hand began to move it, a sixth
    // darker at the lower rim, and lost it as the hand let go)
    const shadeLater = !!(useBlur && near && !alone && chainGL.prepareChartShutter && chainGL.prepareChartShutter());

    const fboDpr = dpr * (targetW / wPx);
    const invPxScaleX = W / targetW;
    const invPxScaleY = H / targetH;
    const groundSrgb = safeHexRgb(opts.ground, opts.dark ? [0.035, 0.055, 0.062] : [0.953, 0.980, 0.973]);
    const groundLin = rgbToLin(groundSrgb);

    let blurActive = false;
    let blurPasses = 0;
    let blurTaps = 0;
    let effectiveTaps = 0;
    let blurSteps = 0;
    let blurJitter = false;
    let marksLaid = false;
    if (chainGL && typeof chainGL.beginGpuFrame === 'function') {
      chainGL.beginGpuFrame(Boolean(motion && motion.open > 0));
    }
    try {
      beginDomainDrawState(targetFbo, targetW, targetH, !onTop, entry.tex, onTop);
      gl.bindVertexArray(emptyVao);

      if (domain.kind === 'E') {
        // (the pattern's place is told at home, less whole steps of the cell that it repeats by: its colours', where they go by turns)
        const cell = whole ? printCell(opts, domain) : domain, Vi = picToDom.Vi && (whole ? poseAt(picToDom.Vi, near ? near.w0 : [0, 0], cell) : picToDom.Vi);
        if (!Vi) {
          gl.bindVertexArray(null);
          gl.bindTexture(gl.TEXTURE_2D, null);
          return fail('missing-vi');
        }
        submitDomainEPass(cell, entry, {
          cx: Ge.cx, cy: Ge.cy, scaleE, chartId: Ge.chartId, projR: Ge.projR, near,
          Rpx: Ge.Rpx, fboDpr, W, H, invPxScaleX, invPxScaleY,
          Vi, dstLinear, groundLin, groundSrgb, over: alone, shadeLater, opened, law: law && packLaw(law, { zoom: Ge.zoom, edge: opts.edge }),
          marks: marks && packMarks(marks, Ge, { cssScale: resolveEuclidTargetScale(opts) || scaleE, over: alone, dark: !!opts.dark, mirrorInk: opts.mirrorInk, ink: opts.ink, groundSrgb, groundLin, steps: Vi.slice(6) }),
        });
        if (!targetFbo) psoWarmedE = true;
      } else {
        const M = picToDom.M;
        if (!M) {
          gl.bindVertexArray(null);
          gl.bindTexture(gl.TEXTURE_2D, null);
          return fail('missing-M');
        }
        toColMajor3(M, mat3Buf);
        // (a mirror that the shader draws at every zoom is as the atlas would have it until the marks have gone over; the others come in as those over the picture do)
        const isBare = apart && domain.hasFunnel && !!(entry.fields || entry.cuffs), folds = !!where && where.folds, ink = folds || (straightId(G.chartId) && where) ? parseCssColor(opts.mirrorInk || null, mirrorInk4(!!opts.dark)) : null;
        submitDomainHPass(domain, entry, {
          chartId: G.chartId, zoom: G.zoom, y0: G.y0, S: G.S, cosA: G.cosA, sinA: G.sinA,
          cx: G.cx, cy: G.cy, Rpx: G.Rpx, deep: G.deep || null, sceneR: opts.sceneR || 0, fboDpr, W, H, invPxScaleX, invPxScaleY, dstLinear,
          opaqueRim: (useBlur && !G.deep && !straightId(G.chartId)) ? 1.0 : 0.0,
          sum, hasLight, groundLin, groundSrgb, most: markMost(W, H), lineRoom: lineRoom(opts.model), colorSym: domain.colorSym, permD: picToDom.colorPerm || [0, 1, 2],
          inkBasisD: domain.colorSym ? domain.colorSym.basis : null, dark: opts.dark,
          mirrorInk: ink && [ink[0], ink[1], ink[2], ink[3] * (where.up ? 1 : where.laid)],
          folds, lays: laysOf(opts.model), gone: folds && !where.up ? 1 : where ? where.gone : 1, atlasRpx: resolveHypTargetRpx(opts, domain), marked: baked.marked || null, markedSeen: where ? 1 - where.gone : 0,
          // (an atlas with its bands under a tint goes with the disc alone: Klein's chart is twice as large in the middle, so that there the atlas's
          // are the wider ones, and nothing laid over them would hide them. One that has none has the field's from the first on)
          widths: isBare ? [widths[0], 1, widths[2], widths[3]] : widths, over: isBare ? 2 : entry.tinted ? 1 : 0,
          bands: widths && entry.fields && (isBare || !(entry.tinted && G.chartId === KLEIN_ID)) ? entry.bands : null, lines: (widths && entry.lines) || null,
        });
        if (!targetFbo) psoWarmedH = true;
      }

    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    marksLaid = layMarks(opts, where, targetFbo, targetW, targetH, dstLinear > 0);

    if (useBlur && sharpSlot) {
      const bRes = chainGL.applyBlurToFbo(sharpSlot.sharpTex, null, wPx, hPx, {
        W, H, dpr,
        kind: domain.kind,
        chart: G.chart,
        uhpAngle: G.uhpAngle,
        cx: G.cx,
        cy: G.cy,
        Rpx: G.Rpx,
        scaleE,
        zoom: G.zoom,
        deep: G.deep || null,
        motion: blurMotion,
        echart,
        srcFlipY: 0,
        shade: shadeLater,
        srcLinear: sharpSlot.sharpSrgb ? 1 : 0,
        srcW: sharpSlot.w,
        srcH: sharpSlot.h,
        dstLinear: 0,
        tmpFbo: sharpSlot.tmpFbo,
        tmpTex: sharpSlot.tmpTex,
        tmpW: sharpSlot.w,
        tmpH: sharpSlot.h,
        tmpLinear: sharpSlot.tmpSrgb ? 1 : 0,
        travelPx: effTravel,
        pictureKey: opts.pictureKey, bareFrom,
        activate: true,
        drsScale,
        pxPerCss: fboDpr,
        drewCones: true,
        drewLines: true,
        drewSegs: true,
        drewOverlay: true,
      });
      if (bRes && bRes.blurred) {
        blurActive = true;
        blurPasses = bRes.passes || 0;
        blurTaps = bRes.taps || 0;
        effectiveTaps = bRes.effectiveTaps || bRes.effective || blurTaps;
        blurSteps = bRes.steps > 0 ? bRes.steps : 1;
        blurJitter = !!bRes.jitter;
      } else {
        // Fallback: blit sharpSlot to screen if blur unexpectedly skipped
        fitCanvas(wPx, hPx);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, sharpSlot.sharpFbo);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
        gl.viewport(0, 0, wPx, hPx);
        gl.blitFramebuffer(0, 0, targetW, targetH, 0, 0, wPx, hPx, gl.COLOR_BUFFER_BIT, gl.LINEAR);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
        noteSharp();
      }
    } else {
      if (onTop) gl.disable(gl.BLEND); else noteSharp();
      if (useBlur && opened) {
        if (!onTop && chainGL && chainGL.noteExposedFrame) chainGL.noteExposedFrame();
        blurActive = true; blurPasses = 1; blurSteps = 1;
      }
    }
    } finally {
      if (chainGL && typeof chainGL.endGpuFrame === 'function') chainGL.endGpuFrame();
    }

    const marksBaked = opts.marks !== false && (marksLaid || !(where && where.laid > 0));
    const atlasPpt = atlasPptOf(domain, entry, G, Ge, scaleE, dpr);
    const ppt = atlasPpt > 0 ? +(1 / atlasPpt).toFixed(3) : +(1 / Math.max(0.25, drsScale)).toFixed(3);
    return {
      rendered: true,
      kind: domain.kind,
      chart: domain.kind === 'H' ? G.chart : Ge.chart,
      cacheHit,
      bakeSize: entry.size,
      atlasPpt,
      ppt,
      blurActive,
      blurPasses,
      passes: blurPasses,
      blurTaps,
      effectiveTaps,
      blurSteps,
      blurJitter,
      jitter: blurJitter,
      drewCones: marksBaked,
      drewLines: marksBaked,
      drewSegs: marksBaked,
      drewOverlay: marksBaked,
      marks,                                             // (the group's marks as flat-marks.js says them, where the shader drew them; or null)
      drsScale,
      pxPerCss: fboDpr,
    };
  }

  const WARM_GLIN = [0.05, 0.07, 0.07];
  const WARM_GSRGB = [0.1, 0.14, 0.13];
  const WARM_PERM = [0, 1, 2];
  const WARM_VI = [1, 0, 0, 0, 1, 0];

  function warmScreenPso(domain, entry, emptyVao) {
    if (!domain || !entry || !entry.tex || !emptyVao) return;
    const isH = domain.kind === 'H';
    if (isH ? psoWarmedH : domain.kind === 'E' ? psoWarmedE : true) return;
    if (isH) psoWarmedH = true; else psoWarmedE = true;
    const cw = Math.max(2, gl.canvas ? gl.canvas.width : 2);
    const ch = Math.max(2, gl.canvas ? gl.canvas.height : 2);
    const submitWarm = (fbo, w, h, dstLinear) => {
      beginDomainDrawState(fbo, w, h, false, entry.tex);
      gl.bindVertexArray(emptyVao);
      if (isH) {
        mat3Buf.set(I3);
        submitDomainHPass(domain, entry, {
          chartId: DISC_ID, y0: 2, S: 1, cosA: 1, sinA: 0, cx: 1, cy: 1, Rpx: 1, fboDpr: 1,
          W: 2, H: 2, invPxScaleX: 1, invPxScaleY: 1, dstLinear, opaqueRim: 0.0,
          groundLin: WARM_GLIN, groundSrgb: WARM_GSRGB, colorSym: false, permD: WARM_PERM,
          inkBasisD: null, dark: false,
        });
      } else {
        submitDomainEPass(domain, entry, {
          cx: 1, cy: 1, scaleE: 1, chartId: PLANE_ID, projR: 0, Rpx: 1, fboDpr: 1, W: 2, H: 2, invPxScaleX: 1, invPxScaleY: 1, Vi: WARM_VI,
          dstLinear, groundLin: WARM_GLIN, groundSrgb: WARM_GSRGB,
        });
      }
      gl.disable(gl.SCISSOR_TEST);
    };
    if (!(chainGL && typeof chainGL.isActive === 'function' && chainGL.isActive())) {
      submitWarm(null, cw, ch, 0.0);
    }
    // Warm the SRGB8_ALPHA8 offscreen blur target format too so first motion never pays a Metal PSO compile.
    const blurTarget = chainGL && typeof chainGL.getBlurTarget === 'function' ? chainGL.getBlurTarget(cw, ch, 0) : null;
    if (blurTarget && blurTarget.sharpFbo && blurTarget.sharpSrgb) {
      submitWarm(blurTarget.sharpFbo, blurTarget.w || cw, blurTarget.h || ch, 1.0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  function warm(opts) {
    if (lost || !flag('domain.gl') || !opts || opts.kind === 'S') return false;
    const domain = resolveDomain(opts);
    if (!canDraw(opts, domain)) return false;
    const bakeSize = resolvedBakeSize(opts);
    const where = marksOf(opts, domain), baked = entryFor(opts, domain, bakeSize, domain.kind === 'E' ? lawOf(opts) : null, where);
    if (!baked || !baked.entry) return false;
    // (and its other picture, that without the marks or that with them, which a zoom goes over to: made in the zoom's own frame it took 23 to 70 ms)
    if (where && !straightRim(opts.chart)) entryFor(opts, domain, bakeSize, null, { ...where, gone: where.gone > 0 ? 0 : 1 });
    // (and the one without what the shader lays, from two thirds of the zoom on at which the other painter takes over)
    if (domain.kind === 'H' && isCrisp(opts) && goesOver(opts, domain, [1])) entryFor(opts, domain, bakeSize, null, where && { ...where, gone: 1 }, true);
    const emptyVao = chainGL && typeof chainGL.getEmptyVao === 'function' ? chainGL.getEmptyVao() : null;
    warmScreenPso(domain, baked.entry, emptyVao);
    return true;
  }

  return {
    isReady,
    /** Is the program of that kind on its way? */
    isComing: (kind) => !lost && !disposed && !isMade(kind) && (toBegin.has(kind) || !!jobs.get(kind)),
    /** The program of that kind of plane, or else of any, for a page that rests: true where it is begun now. (A press may bring a print that is folded, or a chart of the whole flat plane, and find it.) */
    prepare(only = '') { const next = ['H', 'E'].find((kind) => (!only || kind === only) && !isMade(kind) && !jobs.has(kind)); if (next) begin(next, true); return !!next; },
    canRender,
    isCrisp, widerAt,
    isCoarse, laysMarks,
    warm,
    render,
    cacheStats: () => cache.stats(),
    getMetrics: () => ({ totalCompiles, totalFboAllocs, wallUploads }),
    destroy() {
      disposed = true;
      const programs = [progH, progE];
      forgetPrograms();
      cache.clear();
      domainMemo.clear();
      try {
        for (const program of programs) if (program && program.prog) gl.deleteProgram(program.prog);
        if (wallUbo) gl.deleteBuffer(wallUbo);
        if (fieldFbo) gl.deleteFramebuffer(fieldFbo);
        if (bare) gl.deleteTexture(bare.tex);
        deleteBakeEntry(slid);
        deleteFallbackSlot();
      } catch {
        // ignore
      }
    },
  };
}
