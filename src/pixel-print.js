// pixel-print.js — a print that is worked out at every pixel, in WebGL2, on a canvas of its own under the page's marks: the Ripples (waves-gl.js)
// and the Waves (fields-gl.js). A pixel is a point of the picture; pixel-place.js finds the place of the surface there, and the print's own text says
// what is there at this moment. So it is as fine at any zoom, in any chart. Here are the canvas and its context, the programs and their first
// draws, what a shader is told of the chart and the ground, and the shutter: the picture is drawn into one off the screen and blurred along its step.
//
//   createPixelPrint(overlayCanvas, opts, print) -> { canvas, isActive(), setVisible(on), render(args), redraw(), stats() }
//   render({ W, H, dpr, dark, set, t, domain, picToDom, view, tier })   view: disc.js's paintView()
//
// `print` is what is each print's own:
//   context, css          the name of its context (rooms.js), and its canvas's class
//   label, word, title    how its programs are told apart, and what the bar and the console call it
//   sources               its shader for each geometry, { H, E, S }, made of PLACE (pixel-place.js)
//   takes(set)            whether a set is one of its own
//   ground?(args)         the walls that a place is folded home over, where they are not those of the domain: { walls: [{ w, gInv, flip, vi }], … }. On a flat surface and a
//                         ball too, which else have none; `vi`, the number of the copy over a wall, stands in the second row of the way back
//   scale?(), isTimed?()  the part of the screen's own pixels that it is drawn at; whether each frame waits for the card, for measuring
//   most?(args)           how many pixels a picture may have, where the print has a rule of its own (areaMost)
//   told?(part)           what its stats have besides
//   part(gl)              what it keeps on a context, made anew with each:
//       rows              its uniform buffers, bound from slot 1 on (0 is the ground's walls)
//       bind(p)           a program of its own is new
//       wants?(set)       the programs that it draws with elsewhere for this set and has not got yet: [{ name, spec, into(gl) }] (gl-utils.js, stageProgramSpec; first-draw.js, drawFirst). They are made then, beside the picture,
//                         and take(names, programs) is handed them; until they are there no picture is drawn, and the last one stands
//       before?(args)     before a picture: what is to be drawn elsewhere first
//       isForming?()      whether what it draws there goes on by itself, while the print is stopped too
//       tell(u, args, { K, drawDpr, globeView })   its uniforms for this picture; gives { count, culled } for the log. `globeView`: the view, on a globe

import { sheetStep } from './sphere-chart.js';
import { riemannTurnPx, isInverted, seenScale } from './euclid-chart.js';
import { planeStood } from './riemann-sheet.js';
import { ballOf, poseAt, setBall, turnFrom, turnPx } from './ball-near.js';
import { bindDeepUniforms, deepStepPx } from './hyp-deep-zoom.js';
import { bindRadialUniform } from './radial-chart.js';
import { isStripGeom } from './strip-chart.js';
import { isRingGeom } from './ring-chart.js';
import { bindRingStep, pieceRound } from './fluid-ring-round.js';
import { inv3, mul3, toColMajor3, turnAngle } from './gl-math.js';
import {
  QUAD_VS, compileProgramWithUniforms, stageProgramSpec, finalizeStagedProgram, cleanupStagedPrograms,
  createGlBuffer, createColorTex, attachTex2D, sizeCanvas, isLinked,
} from './gl-utils.js';
import { createGpuFenceTracker, fenceMetrics } from './gpu-monitor.js';
import { coarsePointer, nowMs } from './browser.js';
import { BLUR_H, BLUR_E, BLUR_S } from './pixel-place.js';
import { MAX_FLUID_WALLS as MAX_WALLS } from './domain-capacity.js';
import { shaderCompile } from './shader-compile.js';
import { noteUse, openContext } from './rooms.js';
import { drawFirst, nameOfTexts } from './first-draw.js';
import { theLinks } from './card-programs.js';
import { UHP_ID, BAND_ID, PLANE_ID, PROJ_ID, RIEMANN_ID, RING_ID, GLOBE_ID, PROJDISC_ID, LAMBERT_ID } from './chart-ids.js';

const VS = QUAD_VS;

// One exposure sample per 2/3 of a source pixel suffices on a short
// orthographic turn. Keep long and non-uniform projections in two passes.
export function shortGlobeTaps(step) {
  return step > 0 && step <= 6 ? Math.max(4, Math.ceil(1.5 * step)) : 0;
}

/** How many moments the first of two passes lays along a step of so many px. */
const tentTaps = (travel, slow) => (slow ? (travel <= 24 ? 5 : travel <= 54 ? 7 : 9) : travel <= 12 ? 5 : travel <= 28 ? 7 : travel <= 52 ? 9 : travel <= 84 ? 11 : 13);

const BLUR_SOURCES = { H: BLUR_H, E: BLUR_E, S: BLUR_S };
/** The ball's record, where the flat chart Ge is Riemann's sphere; or null. */
const nearIn = (Ge) => (Ge && Ge.chartId === RIEMANN_ID ? ballOf(Ge) : null);
/** The plane's step from the pose B to the pose V (six numbers each), V^-1 B, as it takes on a place that is told from (x, y): the ball's anchor (ball-near.js, w0), or the plane's own middle. */
function stepBetween(V, B, [x, y]) {
  const d = V[0] * V[4] - V[1] * V[3] || 1, back = (u, v) => [(V[4] * u - V[1] * v) / d, (V[0] * v - V[3] * u) / d], a = back(B[0], B[3]), b = back(B[1], B[4]), t = back(B[2] - V[2], B[5] - V[5]);
  return [a[0], b[0], t[0] + (a[0] - 1) * x + b[0] * y, a[1], b[1], t[1] + a[1] * x + (b[1] - 1) * y];
}

/** How many pixels a frame may have (a phone's picture is drawn smaller than a desk's, as the fluid's is). */
function areaMost() {
  return coarsePointer() ? 2.2e6 : 4.2e6;
}

/**
 * The renderer of one such print. `overlayCanvas`: the page's canvas of marks; this one's canvas is put in under it.
 * Without a document (the tests) everything is there and nothing draws.
 */
export function createPixelPrint(overlayCanvas, opts, print) {
  const { sources: SOURCES, label } = print;
  const asyncCompile = !!(opts && opts.asyncCompile);
  const onShadersReady = opts && typeof opts.onReady === 'function' ? opts.onReady : null;
  const log = {
    frames: 0, count: 0, w: 0, h: 0, kind: '', chart: '', ms: 0, ppt: 1, scale: 1, failed: '',
    shutTaps: 0, shutN1: 0, shutN2: 0, blurActive: false, blurTaps: 0, blurPasses: 0, blurJitter: false,
    fboPasses: 0, compiles: 0, totalCompiles: 0, fboAllocs: 0, totalFboAllocs: 0,
  };
  const emptyStats = () => ({ ...log, ready: false, active: false });
  const emptyBlur = () => ({ blurActive: false, blurTaps: 0, effectiveTaps: 0, blurPasses: 0, blurJitter: false });
  if (typeof document === 'undefined' || !overlayCanvas) {
    return { canvas: null, isReady: () => false, isProgramReady: () => false, isForming: () => false, isActive: () => false, setVisible: () => {}, prewarm: () => false, prepare: () => false, render: () => false, redraw: () => false, blurInfo: emptyBlur, stats: emptyStats };
  }
  function newCanvas() {
    const canvas = document.createElement('canvas');
    canvas.className = print.css;
    canvas.setAttribute('aria-hidden', 'true');
    canvas.setAttribute('data-ss-comments', 'off');
    canvas.style.visibility = 'hidden';
    return canvas;
  }
  let canvas = newCanvas();
  if (overlayCanvas.parentElement) overlayCanvas.parentElement.insertBefore(canvas, overlayCanvas);

  let gl = null, tried = false, ready = false, lost = false, active = false, wanted = false;
  let vao = null, wallUbo = null, part = null, last = null, wallsOf = null, wallCount = 0, inradiusCosh = 1, maxFoldSteps = 96;
  let shutFbo = null, shutTmpFbo = null, shutTurn = 0, parallelExt = null, warmTimer = 0, frameCompiles = 0, frameFboAllocs = 0;
  const progs = {}, blurProgs = {}, stagedBlur = {}, shutPool = [], shutTmpPool = [];
  const compilingMain = {}, compilingBlur = {};
  const wallBuf = new Float32Array(MAX_WALLS * 16), mat = new Float32Array(9), scratchA = new Float32Array(9), scratchB = new Float32Array(9), onePx = new Uint8Array(4);

  function cancelWarm() {
    if (warmTimer) { clearTimeout(warmTimer); warmTimer = 0; }
  }
  function cancelCompiles() {
    for (const map of [compilingMain, compilingBlur]) {
      for (const k of Object.keys(map)) {
        try { map[k].cancel(); } catch { /* ignore */ }
        delete map[k];
      }
    }
  }
  function keepProgram(kind, cache, p) {
    frameCompiles++; log.totalCompiles++;
    cache[kind] = p;
  }
  function tellUnbuilt(kind, err, isMain) {
    if (isMain) log.failed = `${kind}: ${String(err && err.message ? err.message : err).slice(0, 300)}`;
    if (typeof console === 'undefined') return;
    if (isMain) console.warn(`${print.title}' shader did not build:`, log.failed);
    else console.warn(`${print.title} blur shader did not build:`, err);
  }
  function stageBlur(kind) {
    if (!gl || !BLUR_SOURCES[kind] || blurProgs[kind] !== undefined || stagedBlur[kind] || compilingBlur[kind]) return;
    try {
      stagedBlur[kind] = stageProgramSpec(gl, [VS, BLUR_SOURCES[kind], { label: `${label}-blur` }]);
    } catch {
      stagedBlur[kind] = null;
    }
  }
  /**
   * The first draws with the programs of a ground (first-draw.js), each in a turn of its own. With the rings' that onto the canvas, as long
   * as none are there: their first picture waits for it, and for no more. With the blur's, which is made once they are up, both into a
   * picture of the screen's kind, as they draw while the pattern moves: the first move of a hand made these two in one picture, and the
   * blur's onto the canvas, some 280 ms on an iPad.
   */
  function firstDrawsOf(kind, made, isMain) {
    const first = (srcText, into, program) => ({
      key: nameOfTexts(VS, srcText) + (into ? 'shown' : 'canvas'), weight: VS.length + srcText.length,
      draw() {
        const p = program();
        if (!p || (!into && log.frames)) return false;
        [wallUbo, ...part.rows].forEach((rows, i) => gl.bindBufferBase(gl.UNIFORM_BUFFER, i, rows));
        drawFirst(gl, vao, p, { into });
      },
    });
    if (isMain) { part.bind(made); return [first(SOURCES[kind], null, () => made)]; }
    const shown = { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE };
    return [first(SOURCES[kind], shown, () => progs[kind]), first(BLUR_SOURCES[kind], shown, () => made)];
  }
  let elsewhere = null;
  /** The programs of those that the card would not have, by name: a set that needs one of them has no picture, and the others go on. */
  const refused = new Set();
  /** Are the programs there that the print draws with elsewhere for this set? Those that are not are begun. */
  function hasElsewhere(set) {
    const list = part.wants?.(set) ?? [], names = list.map((it) => it.name);
    if (!list.length) return true;
    if (elsewhere || names.some((name) => refused.has(name))) return false;
    const refuse = (i, err) => { refused.add(names[i]); tellUnbuilt(names[i], err, true); };
    if (!asyncCompile) {
      list.forEach(({ name, spec: [vs, fs, how] }, i) => { try { part.take([name], [compileProgramWithUniforms(gl, vs, fs, how)]); } catch (err) { refuse(i, err); } });
      return !names.some((name) => refused.has(name));
    }
    elsewhere = shaderCompile.compileBatchAsync(gl, list.map((it) => it.spec), {
      label: `Compiling ${print.word} steps`, priority: 2, quiet: !active, patient: false, allowItemError: true, isCancelled: () => lost || !gl || !ready,
      firstDraws: (i, made) => { const { spec: [vs, fs], into } = list[i]; return [{ key: `${nameOfTexts(vs, fs)}elsewhere`, weight: vs.length + fs.length, draw() { drawFirst(gl, vao, made, { into: into(gl) }); } }]; },
      onDone(made, errors) { elsewhere = null; if (lost || !gl || !ready) return; made.forEach((p, i) => { if (p) part.take([names[i]], [p]); else refuse(i, errors[i]); }); if (onShadersReady) onShadersReady(); },
      onCancel() { elsewhere = null; },
    });
    return false;
  }
  function compileCached(kind, cache, srcText, isMain) {
    if (cache[kind] !== undefined) return cache[kind];
    if (asyncCompile) {
      const cmap = isMain ? compilingMain : compilingBlur;
      if (cmap[kind]) return null;
      let spec;
      if (!isMain && stagedBlur[kind]) {
        spec = { st: stagedBlur[kind] };
        delete stagedBlur[kind];
      } else {
        spec = [VS, srcText, { wall: isMain && kind === 'H', label: isMain ? label : `${label}-blur` }];
      }
      cmap[kind] = shaderCompile.compileBatchAsync(gl, [spec], {
        label: `Compiling ${print.word}${isMain ? '' : ' motion'} shader`,
        priority: isMain ? 2 : 0,
        // (what is made before anybody has pressed the print is told to nobody)
        quiet: !active,
        patient: !isMain,
        isCancelled: () => lost || !gl || !ready,
        firstDraws: (i, made) => firstDrawsOf(kind, made, isMain),
        onDone([p]) {
          delete cmap[kind];
          if (lost || !gl || !ready) return;
          keepProgram(kind, cache, p);
          if (isMain && onShadersReady) onShadersReady();
        },
        onError(err) {
          delete cmap[kind];
          cache[kind] = null;
          tellUnbuilt(kind, err, isMain);
        },
        onCancel() {
          delete cmap[kind];
        },
      });
      return null;
    }
    const staged = isMain ? null : stagedBlur[kind];
    if (staged) delete stagedBlur[kind];
    cache[kind] = null;
    try {
      const p = staged ? finalizeStagedProgram(gl, staged) : compileProgramWithUniforms(gl, VS, srcText, { wall: isMain && kind === 'H', label });
      if (isMain) part.bind(p);
      keepProgram(kind, cache, p);
    } catch (err) {
      if (staged) cleanupStagedPrograms(gl, [staged]);
      tellUnbuilt(kind, err, isMain);
    }
    return cache[kind];
  }
  const programFor = (kind) => compileCached(kind, progs, SOURCES[kind], true);
  const blurProgramFor = (kind) => compileCached(kind, blurProgs, BLUR_SOURCES[kind], false);

  function allocShutTarget(pool, w, h) {
    const hit = pool.findIndex((t) => t.w === w && t.h === h);
    if (hit >= 0) {
      const [found] = pool.splice(hit, 1);
      pool.push(found);
      return found;
    }
    if (pool.length >= 4) {
      const old = pool.shift();
      gl.deleteFramebuffer(old.fbo);
      gl.deleteTexture(old.tex);
    }
    const tex = createColorTex(gl, w, h);
    const fbo = gl.createFramebuffer();
    attachTex2D(gl, fbo, tex);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    frameFboAllocs++; log.totalFboAllocs++;
    const entry = { fbo, tex, w, h };
    pool.push(entry);
    return entry;
  }
  function ensureShutFbo(w, h) {
    shutFbo = allocShutTarget(shutPool, w, h);
    shutTmpFbo = allocShutTarget(shutTmpPool, w, h);
    return shutFbo;
  }
  function prewarm(kind = null, wPx = 0, hPx = 0) {
    if (!ready || lost) return false;
    const k = kind || (last && last.domain && last.domain.kind) || null;
    if (k && SOURCES[k]) {
      programFor(k);
      blurProgramFor(k);
    }
    if (wPx >= 2 && hPx >= 2) ensureShutFbo(wPx, hPx);
    return true;
  }
  function scheduleWarm(kind, wPx, hPx) {
    if (warmTimer || (blurProgs[kind] !== undefined && shutFbo && shutFbo.w === wPx && shutFbo.h === hPx)) return;
    if (parallelExt) stageBlur(kind);
    warmTimer = setTimeout(() => {
      warmTimer = 0;
      if (!active || !ready || lost) return;
      if (stagedBlur[kind] && parallelExt && typeof gl.getProgramParameter === 'function') {
        const st = stagedBlur[kind];
        if (parallelExt.COMPLETION_STATUS_KHR && !isLinked(gl, st)) {
          warmTimer = setTimeout(() => { warmTimer = 0; if (active && ready && !lost) prewarm(kind, wPx, hPx); }, 16);
          return;
        }
      }
      prewarm(kind, wPx, hPx);
    }, 16);
  }
  function init() {
    if (tried) return ready;
    tried = true;
    gl = openContext(canvas, print.context, { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' }, {
      isUsed: () => active, letGo,
      lost() { cancelWarm(); cancelCompiles(); lost = true; ready = false; if (fence) fence.onContextLost(); },
      back() { forget(); if (wanted && api.setVisible(true)) { if (last) api.render(last); onShadersReady?.(); } },
    });
    if (!gl) { log.failed = 'no WebGL2'; return false; }
    parallelExt = typeof gl.getExtension === 'function' ? gl.getExtension('KHR_parallel_shader_compile') : null;
    vao = gl.createVertexArray();
    wallUbo = createGlBuffer(gl, gl.UNIFORM_BUFFER, wallBuf.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.UNIFORM_BUFFER, null);
    part = print.part(gl);
    wallsOf = null;
    if (fence) fence.reinit(gl);
    else fence = createGpuFenceTracker(gl);
    ready = true;
    return true;
  }
  let fence = null, gpuFrameSeq = 0;
  /** Nothing is held of what was made on the context. */
  function forget() {
    cancelWarm(); cancelCompiles();
    elsewhere?.cancel(); elsewhere = null;
    lost = false; tried = false; ready = false; vao = null; wallUbo = null; part = null; wallsOf = null; shutFbo = null; shutTmpFbo = null;
    shutPool.length = 0; shutTmpPool.length = 0;
    for (const map of [progs, blurProgs, stagedBlur]) for (const k of Object.keys(map)) delete map[k];
  }
  /** The context is let go of, and the canvas with it (rooms.js): another has its place in the pane, and the print opens its own on that one when it is put on again. */
  function letGo() { forget(); const old = canvas; canvas = newCanvas(); old.replaceWith(canvas); gl = last = null; log.frames = 0; }

  /** A hyperbolic ground's walls, as the shader folds across them (the fluid's own layout: fluid-shaders-sim.js), and in the second row of a way back what kind of copy lies over it, where the ground says so (field-piece.js). */
  function packWalls(domain) {
    if (wallsOf === domain) return;
    wallsOf = domain;
    const walls = (domain && domain.walls) || [];
    wallCount = Math.min(MAX_WALLS, walls.length);
    let least = Infinity;
    wallBuf.fill(0);
    for (let i = 0; i < wallCount; i++) {
      const w = walls[i].w, g = walls[i].gInv, o = 4 * i;
      if (w[2] < least) least = w[2];
      wallBuf[o] = w[0]; wallBuf[o + 1] = w[1]; wallBuf[o + 2] = w[2]; wallBuf[o + 3] = walls[i].flip ? -1 : 1;
      for (let c = 0; c < 3; c++) {
        const at = MAX_WALLS * 4 * (c + 1) + o;
        wallBuf[at] = g[c]; wallBuf[at + 1] = g[3 + c]; wallBuf[at + 2] = g[6 + c]; wallBuf[at + 3] = c === 1 ? walls[i].vi || 0 : 0;
      }
    }
    // (within the circle that touches the nearest wall, a point is on the ground and is not folded at all)
    inradiusCosh = wallCount > 0 && least < Infinity && domain.kind === 'H' ? Math.max(1, Math.sqrt(0.5 * (least + 1)) * (1 - 1e-4)) : 1;
    const inrad = inradiusCosh > 1.002 ? Math.acosh(inradiusCosh) : 0;
    const rDom = domain && domain.rMaxP > 0 && domain.rMaxP < 0.99 ? 2 * Math.atanh(domain.rMaxP) : 2.5;
    maxFoldSteps = (!domain || domain.hasIdeal || domain.hasFunnel || !(inrad > 0.08))
      ? 96
      : Math.max(24, Math.min(96, Math.ceil(((15.0 + rDom) / inrad) * 1.25) + 8));
    gl.bindBuffer(gl.UNIFORM_BUFFER, wallUbo);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, wallBuf);
    gl.bindBuffer(gl.UNIFORM_BUFFER, null);
  }
  const colMajor = (M) => toColMajor3(M, mat);
  function setEuclidUniforms(u, view, Ge) {
    // Each projection needs the parameters from its chart geometry.
    const id = Ge?.chartId ?? PLANE_ID;
    gl.uniform2f(u.uCenter, Ge ? Ge.cx : view.cx, Ge ? Ge.cy : view.cy);
    gl.uniform1f(u.uRpx, Ge ? Ge.Rpx : view.Rpx);
    gl.uniform1f(u.uScaleE, view.scaleE);
    gl.uniform1i(u.uEuclidChart, id);
    if (id === PROJ_ID) gl.uniform4f(u.uEuclidParam, Ge.projR, 0, 0, 0);
    else if (id === RING_ID) gl.uniform4f(u.uEuclidParam, Ge.ringKappa, Ge.ringMid, 0, 0);
    else gl.uniform4f(u.uEuclidParam, 0, 0, 0, 0);
    const near = nearIn(Ge);
    if (near) setBall(gl, u, near);
  }

  function setHypUniforms(u, G) {
    gl.uniform2f(u.uCenter, G.cx, G.cy);
    gl.uniform1f(u.uRpx, G.deep ? 1 : G.Rpx);
    gl.uniform1i(u.uChart, G.chartId);
    gl.uniform4f(u.uUhp, G.y0, G.S, G.cosA, G.sinA);
    bindRadialUniform(gl, u, G);
  }
  function setSphereUniforms(u, Gs) {
    gl.uniform2f(u.uCenter, Gs.cx, Gs.cy);
    gl.uniform1f(u.uRpx, Gs.Rpx);
    gl.uniform1i(u.uSphereChart, Gs.chartId);
    gl.uniform1f(u.uSphereScale, Gs.S);
    gl.uniform2f(u.uPeircePan, Gs.ox, Gs.oy);
  }
  /** Where a pixel is on the surface: the chart, and the ground. */
  function setGround(u, domain, picToDom, view, ground) {
    if (ground !== domain || domain.kind === 'H') {
      packWalls(ground);
      gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, wallUbo);
      gl.uniform1i(u.uWallCount, wallCount);
    }
    if (domain.kind === 'H') {
      setHypUniforms(u, view.geom);
      bindDeepUniforms(gl, u, view.geom);
      gl.uniformMatrix3fv(u.uPicToDom, false, colMajor(picToDom.M));
      bindRingStep(gl, u, pieceRound(domain, picToDom.M, view.geom));
      gl.uniform1i(u.uMaxFoldSteps, maxFoldSteps);
      gl.uniform1f(u.uInradiusCosh, inradiusCosh);
    } else if (domain.kind === 'E') {
      const near = nearIn(view.euclidGeom), Vi = near ? poseAt(picToDom.Vi, near.w0, domain.rosette || domain.frieze ? null : domain) : picToDom.Vi;
      setEuclidUniforms(u, view, view.euclidGeom);
      gl.uniform4f(u.uVi0, Vi[0], Vi[1], Vi[2], 0);
      gl.uniform4f(u.uVi1, Vi[3], Vi[4], Vi[5], 0);
      gl.uniform4f(u.uInv, domain.inv[0], domain.inv[1], domain.inv[2], domain.inv[3]);
      gl.uniform2f(u.uE1, domain.e1[0], domain.e1[1]);
      gl.uniform2f(u.uE2, domain.e2[0], domain.e2[1]);
      gl.uniform1i(u.uFrieze, domain.frieze ? 1 : 0);
      gl.uniform1f(u.uStripHalf, domain.stripHalf || 0);
      gl.uniform1f(u.uRosette, domain.rosette ? 1 : 0);
    } else {
      setSphereUniforms(u, view.sphereGeom);
      // (the picture's view takes the sphere to the screen; its transpose brings a point of the screen back)
      mat.set(picToDom.view);
      gl.uniformMatrix3fv(u.uPicToDom, false, mat);
    }
  }
  /** The picture's step since the frame before (`bef`), told to the blur's program. -> how far it goes on the screen, CSS px. */
  function setStep(bu, args, bef) {
    // (a zoom of the same step is one of the screen, about the chart's middle or the point under the hand: fluid-shutter.js, zoomTravelPx)
    // (past 16 times that is told from the pane's middle)
    const { view } = args, G = view.geom || view.euclidGeom || view.sphereGeom || {}, cx = G.deep ? 0.5 * args.W : G.cx ?? view.cx ?? 0.5 * args.W, cy = G.deep ? 0.5 * args.H : G.chartId === UHP_ID && args.domain.kind === 'H' ? G.y0 - G.S : G.cy ?? view.cy ?? 0.5 * args.H;
    // (none under a tenth of a pixel in the farthest corner: the last pictures of a pinch that runs out zoom by a hundred-millionth, and the card's exp(x) - 1 is 0 there, by which the moments divide)
    const grown = Math.abs(bef.zoomLogDelta) > 1e-4 ? bef.zoomLogDelta : 0;
    gl.uniform1f(bu.uGrown, grown);
    // (with no zoom any place does. A chart that is zoomed into has its middle so far off that a card may lose the picture's own digits beside it: mix(x, y, 1.0) is x + (y - x) to some)
    gl.uniform2f(bu.uPivot, grown ? cx - (bef.zoomOffsetX || 0) : 0, grown ? cy - (bef.zoomOffsetY || 0) : 0);
    return setSurfaceStep(bu, args, bef) + (bef.zoomPx || 0);
  }
  function setSurfaceStep(bu, { W, H, domain, picToDom, view }, bef) {
    if (domain.kind === 'H') {
      const G = view.geom;
      setHypUniforms(bu, G);
      bindDeepUniforms(gl, bu, G);
      // The shutter looks back: at a place it wants what stood there on the way from the frame before, and that
      // is now farther on, where the step carried it. So the map given is the step itself (before -> now), and the
      // taps walk from the place along it. (Until Sat 12 Dec 2026 the map was its inverse and the taps took what
      // was still to come: the smear lay ahead of the picture by a frame, tools/perf/motion-naturalness.mjs.)
      const P = bef.M || picToDom.M, Q = picToDom.M;
      mul3(inv3(Q, scratchA), P, scratchB);
      gl.uniformMatrix3fv(bu.uPrevFromNow, false, colMajor(scratchB));
      if (G.deep) return deepStepPx(G.deep, W, H, scratchB).far;
      const d0 = Math.acosh(Math.max(1, scratchB[8]));
      const dRot = Math.abs(Math.atan2(scratchB[3] - scratchB[1], scratchB[0] + scratchB[4]));
      // (on a tube's ring a step along the waist turns the picture, and the rim goes the farthest)
      return (d0 + dRot) * (isRingGeom(G) ? G.rn * G.Rpx : G.chartId === UHP_ID || G.chartId === BAND_ID || isStripGeom(G) ? G.S : G.Rpx);
    }
    if (domain.kind === 'E') {
      const Ge = view.euclidGeom, near = nearIn(Ge), Vi = picToDom.Vi, Vb = bef.Vi || Vi;
      setEuclidUniforms(bu, view, Ge);
      // (the step itself, before -> now, as on the hyperbolic plane above. Where the plane stood it is told as that to the last digit: on Riemann's sphere the shader asks no more of it then)
      const [a, b, x, c, d, y] = planeStood(Vi, Vb) ? [1, 0, 0, 0, 1, 0] : stepBetween(Vi, Vb, near ? near.w0 : [0, 0]);
      gl.uniform4f(bu.uPrevVi0, a, b, x, 0);
      gl.uniform4f(bu.uPrevVi1, c, d, y, 0);
      // (and of Riemann's sphere, as of the sphere below)
      const rvPrev = near && (bef.riemannView || Ge.riemannView);
      if (near) gl.uniform3f(bu.uBallTurn, ...turnPx(turnFrom(rvPrev, Ge.riemannView), 1, Ge.Rpx));
      const scE = isInverted(Ge) ? seenScale(Ge) : (Ge && Ge.chartId === RIEMANN_ID && Ge.Rpx && Ge.stereoR) ? (2 * Ge.Rpx / Ge.stereoR) : view.scaleE;
      const dPan = Math.hypot(Vi[2] - Vb[2], Vi[5] - Vb[5]) * scE;
      const dRot = Math.abs(Math.atan2(Vi[3], Vi[0]) - Math.atan2(Vb[3], Vb[0])) * 0.4 * Math.hypot(W, H);
      return Math.max(dPan + dRot, near ? riemannTurnPx(Ge, rvPrev, W, H) : 0);
    }
    const Gs = view.sphereGeom, V = picToDom.view, Vb = bef.view || V;
    setSphereUniforms(bu, Gs);
    // (the step itself here too: the sheet's slide carried on by as much again, and the turn before -> now. The slide
    // is brought back by whole periods, and the frame in which that happened is told from it by the nearest one)
    const slid = sheetStep(Gs.chartId, bef.peircePan || [Gs.ox, Gs.oy], [Gs.ox, Gs.oy]);
    gl.uniform2f(bu.uPrevPeircePan, Gs.ox + slid[0], Gs.oy + slid[1]);
    // mat = Vb * V^T so GLSL mat * pScreen computes V * Vb^T * pScreen: where what stood at pScreen a frame ago stands now
    mul3(Vb, toColMajor3(V, scratchA), mat);
    gl.uniformMatrix3fv(bu.uPrevFromNow, false, mat);
    const panPx = Math.hypot(slid[0], slid[1]) * Gs.S;
    return Math.max(turnAngle(V, Vb) * (Gs.chartId === GLOBE_ID ? Gs.Rpx : (Gs.chartId === PROJDISC_ID || Gs.chartId === LAMBERT_ID ? 0.5 * Gs.Rpx : Gs.S)), panPx);
  }

  const api = {
    get canvas() { return canvas; },
    isReady: () => ready && !lost,
    /** Are the programs there for a picture of this ground, and those that `set` draws with elsewhere: the one that is to come, where that is another than the last? */
    isProgramReady: (kind, set = last?.set) => Boolean(ready && !lost && progs[kind] && !(set && part.wants?.(set).length)),
    /** Whether what it draws elsewhere goes on by itself: the page comes to rest once it does not. */
    isForming: () => !!(ready && !lost && active && part.isForming?.()),
    isActive: () => active && ready && !lost,
    setVisible(on) {
      const was = active;
      wanted = !!on; active = wanted && init();
      canvas.style.visibility = active ? '' : 'hidden';
      // (it still has the picture that it was put away with, of another surface it may be, and stands over the one that is to stay until its first: fluid-loop.js, oldStands)
      if (active && !was && log.frames) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
      if (!active) cancelWarm();
      else if (parallelExt && theLinks.isBeside()) {          // (in its line a card would have them before the rings' own)
        if (last && last.domain) stageBlur(last.domain.kind);
        else { stageBlur('H'); stageBlur('E'); stageBlur('S'); }
      }
      return active;
    },
    prewarm,
    /**
     * Its programs for the ground `kind`, and those that a set like `set` draws with elsewhere, before anybody has pressed the print: nothing of this is seen. -> whether something of it is still on its way: asked again and again,
     * it begins nothing twice, and says no once all is there, or the card would not have it.
     */
    prepare(kind, set = null) {
      if (!init() || lost || !SOURCES[kind] || log.failed) return false;
      const p = programFor(kind), isWhole = !set || hasElsewhere(set);
      return !log.failed && !(p && isWhole);
    },
    /** One frame. -> whether it was drawn. */
    render(args) {
      if (!active || !ready || lost || !args || !args.set || !args.domain || !args.view) return false;
      noteUse(gl);
      const { W, H, dpr = 1, size = 1, dark = true, set, domain, picToDom, view } = args;
      if (!(W > 0) || !(H > 0) || !print.takes(set)) return false;
      const K = domain.kind;
      // Validate geometry before resizing canvas or clearing targets so incomplete state never emits a blank frame.
      if (K === 'H') {
        if (!view.geom || !picToDom || !picToDom.M) return false;
      } else if (K === 'E') {
        if (!picToDom || !picToDom.Vi) return false;
      } else if (!view.sphereGeom || !picToDom || !picToDom.view) {
        return false;
      }
      frameCompiles = 0; frameFboAllocs = 0;
      const t0 = nowMs();
      const raw = W * H * dpr * dpr, most = print.most?.(args) ?? areaMost();
      // Keep the canvas swapchain size fixed across governor tier changes so WebKit/Android never reallocates or clears it mid-drag; scale the blur FBO when slow.
      const tier = Number.isFinite(args.tier) ? args.tier : 0;
      // (and so where the page has made the picture softer for a card that is late, `size` of its width: plan-late.js, SOFTER. At rest it is one pass)
      const shutSlow = (tier >= 2 ? 0.72 : tier >= 1 ? 0.84 : 1) * size;
      const eff = dpr * (raw > most ? Math.sqrt(most / raw) : 1) * clampScale(print.scale?.());
      const wPx = Math.max(2, Math.round(W * eff)), hPx = Math.max(2, Math.round(H * eff));
      // (as long as nothing stands on it the canvas has its size before the program is begun, and not in the first picture: the page stood there until the card was through with what the others had begun)
      if (!log.frames) sizeCanvas(canvas, wPx, hPx);
      const p = programFor(K), isWhole = hasElsewhere(set);
      if (!p || !isWhole) return false;
      last = args;
      part.before?.(args);
      sizeCanvas(canvas, wPx, hPx);
      const u = p.u;
      const shut = args.shut;
      const canShut = !!(shut && shut.open > 0 && shut.taps > 1 && shut.before);
      const useShut = !!(canShut && blurProgramFor(K));
      // (nor is a film as sharp then that runs in a picture that stands. One that is stopped is whole)
      const isSoft = !useShut && size < 1 && !!args.runs, share = useShut ? shutSlow : isSoft ? size : 1;
      const bwPx = Math.max(2, Math.round(wPx * share)), bhPx = Math.max(2, Math.round(hPx * share));
      const fbo = useShut || isSoft ? ensureShutFbo(bwPx, bhPx) : null;
      const drawW = fbo ? bwPx : wPx, drawH = fbo ? bhPx : hPx;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo ? fbo.fbo : null);
      gl.viewport(0, 0, drawW, drawH);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(p.prog);

      const globeView = K === 'S' && view.sphereGeom.chartId === GLOBE_ID ? picToDom.view : null, drawDpr = drawW / W;
      gl.uniform1f(u.uDark, dark ? 1 : 0);
      gl.uniform1f(u.uDpr, drawDpr);
      const { count = 0, culled = 0 } = part.tell(u, args, { K, drawDpr, globeView }) || {};
      gl.uniform2f(u.uSize, W, H);
      gl.uniform2f(u.uInvPxScale, W / drawW, H / drawH);
      setGround(u, domain, picToDom, view, print.ground?.(args) ?? domain);
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      let shutTaps = 0, shutN1 = 0, shutN2 = 0, blurPasses = 0, blurJitter = false;
      if (isSoft) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fbo.fbo);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
        gl.blitFramebuffer(0, 0, bwPx, bhPx, 0, 0, wPx, hPx, gl.COLOR_BUFFER_BIT, gl.LINEAR);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        scheduleWarm(K, bwPx, bhPx);
      } else if (fbo) {
        const bp = blurProgramFor(K);
        const bu = bp.u;
        shutTurn = (shutTurn + 1) % 1024;
        // The part of the step this frame is exposed over: the whole of it, and less only under a shutter set shorter
        // than a frame or where a late frame's exposure is cut (the loop's `exposed`; `open` alone does not say it).
        const tentT = Number.isFinite(shut.exposed) ? shut.exposed : (shut.open > 1.25 ? 0.5 * shut.open : shut.open);

        gl.useProgram(bp.prog);
        gl.uniform1i(bu.uShutTex, 0);
        gl.uniform1f(bu.uTurn, shutTurn);
        gl.uniform2f(bu.uSize, W, H);
        gl.uniform2f(bu.uInvPxScale, W / drawW, H / drawH);
        const travelPx = setStep(bu, args, shut.before) * tentT;

        const effTravel = Math.max(travelPx, (shut.taps || 0) * 2.0);
        const shortTaps = globeView ? shortGlobeTaps(travelPx * drawDpr) : 0;
        const useTwoPass = !shortTaps && !!shutTmpFbo;
        const n1 = useTwoPass ? tentTaps(effTravel, tier >= 2) : shortTaps || Math.max(2, Math.min(16, Math.ceil(effTravel / 2)));
        const n2 = useTwoPass ? n1 + 1 : 0;
        // One frame's way, evenly: the first pass lays n1 moments along the step, a pitch of step / n1 apart, and the
        // second fills one pitch with n2 more, so the n1 * n2 moments stand at equal distances and reach over the whole
        // step: the next frame's begin where this one's end, with no gap and none shown twice. (Two passes of the
        // whole step each made a tent over two steps, the older of them never travelled, whose moments bunch in the
        // middle and stand apart at the ends: copies. And a first pass of n1 / (n1 + 1) of the step, as this stood for
        // an hour on Sat 12 Dec 2026, left a pitch of every step unshown.)
        const open1 = tentT;
        const open2 = useTwoPass ? tentT / n1 : 0;

        const runBlurDraw = (srcTex, dstFbo, dstW, dstH, passOpen, passTaps, passJitter) => {
          gl.bindFramebuffer(gl.FRAMEBUFFER, dstFbo);
          gl.viewport(0, 0, dstW, dstH);
          gl.uniform2f(bu.uInvPxScale, W / dstW, H / dstH);
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, srcTex);
          gl.uniform1f(bu.uOpen, passOpen);
          gl.uniform1i(bu.uTaps, passTaps);
          if (bu.uJitter !== undefined && bu.uJitter !== null) gl.uniform1f(bu.uJitter, passJitter);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        };

        if (useTwoPass) {
          runBlurDraw(fbo.tex, shutTmpFbo.fbo, bwPx, bhPx, open1, n1, 0);
          runBlurDraw(shutTmpFbo.tex, null, wPx, hPx, open2, n2, 0);
          shutTaps = n1 * n2; shutN1 = n1; shutN2 = n2; blurPasses = 2; blurJitter = false;
        } else {
          runBlurDraw(fbo.tex, null, wPx, hPx, open1, n1, shortTaps ? 0 : 1);
          shutTaps = n1; shutN1 = n1; shutN2 = 0; blurPasses = 1; blurJitter = !shortTaps;
        }
      } else {
        scheduleWarm(K, bwPx, bhPx);
      }
      gl.bindVertexArray(null);
      if (fence) { fence.poll(); fence.push(); }
      gpuFrameSeq += 1;
      // (for measuring: a pixel read back makes the frame's time the time the graphics card took over it)
      if (print.isTimed?.()) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, onePx);
      const fullW = Math.max(1, W * dpr), seenW = isSoft ? bwPx : wPx;
      log.frames++; log.count = count; log.culled = culled; log.w = wPx; log.h = hPx; log.kind = K; log.chart = K === 'S' ? view.sphereGeom.chart : view.chart || '';
      log.scale = +(seenW / fullW).toFixed(3);
      log.ppt = +(fullW / Math.max(1, seenW)).toFixed(3);
      log.ms = nowMs() - t0;
      log.shutTaps = shutTaps; log.shutN1 = shutN1; log.shutN2 = shutN2;
      log.blurActive = shutTaps > 0; log.blurTaps = shutTaps; log.blurPasses = blurPasses; log.blurJitter = blurJitter;
      log.fboPasses = fbo ? (blurPasses + 1) : 1;
      log.compiles = frameCompiles; log.fboAllocs = frameFboAllocs;
      return true;
    },
    /** The last frame again (a snapshot reads the canvas in the turn it was drawn in). */
    redraw() { return last ? api.render({ ...last, goesOn: false, whole: false }) : false; },
    blurInfo: () => ({ blurActive: log.blurActive, blurTaps: log.blurTaps, effectiveTaps: log.blurTaps, blurPasses: log.blurPasses, blurJitter: log.blurJitter }),
    getGpuMetrics() {
      if (!ready || lost || !gl || !fence) return null;
      const m = fenceMetrics(label, fence, gpuFrameSeq);
      m.fboPasses = log.fboPasses || 0; m.drawCalls = log.frames > 0 ? Math.max(1, log.fboPasses || 1) : 0;
      m.totalCompiles = log.totalCompiles || 0; m.totalFboAllocs = log.totalFboAllocs || 0;
      m.compiles = log.compiles || 0; m.fboAllocs = log.fboAllocs || 0;
      m.shutTaps = log.shutTaps || 0;
      m.renderW = log.w || 0; m.renderH = log.h || 0;
      return m;
    },
    stats: () => ({ ...log, ready: ready && !lost, active: active && ready && !lost, ...print.told?.(part) }),
  };
  return api;
}

function clampScale(x) { return Number.isFinite(x) && x > 0 ? Math.max(0.25, Math.min(1, x)) : 1; }
