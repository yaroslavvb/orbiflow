// fluid-sphere-zoom-gl.js — Camera-tracked conformal stereographic tangent-plane nested
// fine-scale Navier-Stokes child solver for zoomed spherical orbifolds (*532, 532, *432, etc.).
// The table by which a place comes home, and the ball's cubes, are fluid-sphere-zoom-parts.js's; its shaders are
// fluid-sphere-zoom-shaders.js's.

import { defineFlag, flag } from './flags.js';
import { atOneScale, fluidDarkMode, inkKind } from './fluid-shaders-common.js';
import { sphereChartGeom } from './sphere-chart.js';
import { SPHERE_CHART_PACE, sphereChartPace } from './fluid-sphere-shaders.js';
import { toColMajor3, transpose3 } from './gl-math.js';
import { ONE_SCALE } from './fluid-quality.js';
import { deviceView } from './device-profile.js';
import { zoomBase } from './plan-fluid-sphere.js';
import {
  DETAIL_TAU_S, createZoomState, runSplatChunks, advanceEnterRamp, evaluateSyncGate, lockFactorNow, smoothCurlScale,
  snapHalfSpan, stepShutFade,
} from './fluid-zoom-core.js';
import { createZoomRuntime, createZoomFilm, bindFilm } from './fluid-zoom-runtime.js';
import {
  zoomPasses, bindZoomShiftExtras, tellLongs, prepareZoomStep, finishZoomReproject, runZoomPdeStep,
} from './fluid-zoom-step.js';
import { createHomeTable, createCubeSlots } from './fluid-sphere-zoom-parts.js';
import { wallsOf, spotReach, liesBeside } from './fluid-sphere-splats.js';
import {
  SPHERE_ZOOM_BAKE_FOLD_FS, SPHERE_ZOOM_PASSES, SPHERE_ZOOM_COMPOSITE_FS, SPHERE_ZOOM_SPLAT_VEL_FS, SPHERE_ZOOM_SPLAT_DYE_FS, SPHERE_ZOOM_TURN_SHOW_FS, SPHERE_HOP,
} from './fluid-sphere-zoom-shaders.js';
export { MAX_SPHERE_ZOOM_GROUP, SPHERE_ZOOM_SHADERS, SPHERE_ZOOM_SPLAT_SHADERS } from './fluid-sphere-zoom-shaders.js';

defineFlag('fluid.sphereZoom', true, {
  desc: 'Conformal stereographic tangent-plane nested fine-scale Navier-Stokes solver for zoomed spherical orbifolds',
});

export const SPHERE_ZOOM_TAU_S = 0.26;

const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export function stereoToS2(w) {
  const r2 = w[0] * w[0] + w[1] * w[1];
  const s = 1 / (1 + r2);
  return [2 * w[0] * s, 2 * w[1] * s, (1 - r2) * s];
}

export function s2ToStereo(q) {
  const k = 1 / Math.max(1e-4, 1 + q[2]);
  return [q[0] * k, q[1] * k];
}

/** Half a side of the window, for what the picture asks, by steps of a third of an octave; that of the last picture (`prevHalfR`) is held for as long as it will do. So has it the picture that a closed figure reads. */
const bySteps = (wantHalfR, prevHalfR) => snapHalfSpan(wantHalfR, prevHalfR, 3, 1.12, 0.4);
/** The same over a pane while a zoom goes on; there one that opens has just what is asked, and one that has come to rest as good as that (fluid-zoom-core.js, createSide). */
export const snapSphereSpan = (wantHalfR, prevHalfR = 0) => (prevHalfR > 0 ? bySteps(wantHalfR, prevHalfR) : Math.max(0.011, Math.min(0.92, wantHalfR)));

const ENTER_ZOOM = 1.48;
const EXIT_ZOOM = 1.24;
const ENTER_PPT = 1.85;
const EXIT_PPT = 1.50;
/** So many times as fine as the ball's own the window's ink is to be for it to open, and to stay (fluid-ppt.js, ballWindowGain). */
const ENTER_GAIN = 1.03, EXIT_GAIN = 1;
const MIN_DWELL_S = 0.35;
const ANCHOR_RATE = 0.85, PARENT_CRISP = 0.45;
// (at most 8 packets and 24 copies a chunk of splats)
const MAX_PKTS = 8, MAX_COPIES = 24;
/** For so many pictures the ball has stood once a turn of it is over (as many as a zoom's rest takes: fluid-zoom-core.js, RESTED). */
const STOOD = 12;
/** So far beside the piece a place may stand that has come home by the window's table, which has 128 by 128 places (createHomeTable). */
const HOME_OFF = 0.04;

/** The numbers of a chunk of splats: its copies (pr: their place and the ink's radius; ir: where their ink is laid, and that radius; long: by what each nozzle is longer than wide, inkLongs of jet-packets.js; v3: their push, `scale` times) and its packets. */
function createSplatPack() {
  const pr = new Float32Array(MAX_COPIES * 4), ir = new Float32Array(MAX_COPIES * 4), v3 = new Float32Array(MAX_COPIES * 3), long = new Float32Array(MAX_COPIES * 3), round = [0, 0, 0];
  const pack = {
    pr, ir, v3, long, scale: 1, color: new Float32Array(MAX_PKTS * 4), range: new Float32Array(MAX_PKTS * 3),
    // (a packet's copies, and one copy into the buffers: runSplatChunks of src/fluid-zoom-core.js)
    copiesOf: (pkt) => pkt.splats || pkt.copies || [],
    packCopy(slot, cp, push, r, dr) {
      const o4 = slot * 4;
      const o3 = slot * 3;
      pr[o4] = cp.p[0]; pr[o4 + 1] = cp.p[1]; pr[o4 + 2] = cp.p[2]; pr[o4 + 3] = dr;
      ir.set(cp.ink || cp.p, o4); ir[o4 + 3] = dr;
      long.set(cp.long || round, o3);
      v3[o3] = push ? cp.v[0] * pack.scale : 0;
      v3[o3 + 1] = push ? cp.v[1] * pack.scale : 0;
      v3[o3 + 2] = push ? cp.v[2] * pack.scale : 0;
    },
  };
  return pack;
}

/** How much of the window a moving frame shows (1: all of it): less the wider its shutter is open (`open`), or the more its pictures move and are averaged. */
function shutterShare(motionAlpha, nTaps, travelPx, activePlay, open) {
  if (motionAlpha >= 0 || nTaps >= 0 || travelPx > 0) {
    const travelOver = (nTaps > 1 && travelPx > 2.5) ? Math.min(1, (travelPx - 2.5) / 4.5) : 0;
    if (activePlay) {
      const mOver = motionAlpha > 0.78 ? Math.min(1, (motionAlpha - 0.78) / 0.22) : 0;
      return Math.max(0, 1 - Math.min(1, Math.max(mOver, travelOver)));
    }
    if (!(nTaps >= 6 || motionAlpha > 0.45 || travelOver > 0)) return 1;
    const tapOver = nTaps >= 6 ? Math.max(0, (nTaps - 5) / 3) : 0;
    const mOver = motionAlpha > 0.45 ? Math.max(0, (motionAlpha - 0.45) / 0.40) : 0;
    return Math.max(0, 1 - Math.min(1, Math.max(tapOver, mOver, travelOver)));
  }
  return open > 1.35 ? Math.max(0, 1 - Math.min(1, (open - 1.35) / 0.45)) : 1;
}

/**
 * Create the lazily-allocated conformal stereographic tangent-plane nested spherical zoom solver. `making`: how its programs are
 * made, and the vertex array and meters it shares (fluid-zoom-runtime.js: staggered, mayBegin, firstDraws; emptyVao, perf).
 */
export function createFluidSphereZoomGL(
  gl,
  { velFmt, dyeFmt, scalarFmt, lutFmt = null, dev = deviceView(), simRes = null, dyeRes = null, multiscale = true, ...making } = {},
) {
  // (the view it is handed (src/fluid-gl-children.js hands the view of the engine's detector's two flags), and a desk's
  // where none is handed; the plan's zoomBase is handed it)
  const { SIM_RES, DYE_RES, PRESSURE_ITERS } = zoomBase(dev, { simRes, dyeRes }, {});

  const progs = {};
  const home = createHomeTable(gl, lutFmt || dyeFmt);
  const cubes = createCubeSlots(gl);
  // (at one scale a splat pushes nothing in the window, whose flow is the ball's)
  const splats = [
    ...(multiscale ? [{ name: 'splatVelP', into: 'vel', fs: SPHERE_ZOOM_SPLAT_VEL_FS }] : []), { name: 'splatDyeP', into: 'dye', fs: SPHERE_ZOOM_SPLAT_DYE_FS },
  ];
  const isSplatReady = () => splats.every(({ name }) => progs[name]);

  const rt = createZoomRuntime(gl, {
    ...making,
    label: 'fluid-sphere-zoom-gl',
    coreFsList: [
      { name: 'bakeP', into: 'dye', fs: SPHERE_ZOOM_BAKE_FOLD_FS }, { name: 'compositeP', into: 'over', fs: multiscale ? SPHERE_ZOOM_COMPOSITE_FS : atOneScale(SPHERE_ZOOM_COMPOSITE_FS) },
      ...zoomPasses(SPHERE_ZOOM_PASSES, multiscale),
    ],
    forFilm: 2,                                          // (a film too needs the table by which a place of the window comes home, and what lays it over the ball)
    getSplatFsList: () => splats,
    simRes: SIM_RES, dyeRes: DYE_RES, velFmt, dyeFmt, scalarFmt, multiscale,
    // Pre-warm splat shaders alongside core shaders at rest on tablets/desktop so the first Play or drag
    // frame never blocks on lazy compilation; phones still step them one at a time via warmStep.
    splatBudget: 2, queueSplatEarly: !dev.isPhone, requireReadyForSplat: false,
    onAssignCore: (made) => { Object.assign(progs, made); home.takeProgram(progs.bakeP); },
    onAssignSplat: (idx, compiled) => { progs[splats[idx].name] = compiled; },
    onSplatReady: isSplatReady,
    onAllocateExtraFbos: () => {
      const { foldOctFbo, groupTex } = home.make();
      return { fbos: [foldOctFbo], textures: [groupTex, cubes.make()] };
    },
  });

  const film = createZoomFilm(gl, rt, SPHERE_ZOOM_TURN_SHOW_FS, dyeFmt);
  const { st, stands, pollReady, sideFor, methods } = createZoomState(rt, { simRes: SIM_RES, dyeRes: DYE_RES, minDwellS: MIN_DWELL_S, activeCutoff: 0.005, film });
  // (where the window lies: half its side on the stereographic chart about the middle of the view, and the view's frame then)
  let curHalfR = 0, curB = I3.slice();
  // (how much of it is seen: its part of the last picture, and what a frame's shutter leaves of it)
  let lastEffBlend = 0, sphereShutFade = 1;
  // (held as it is while the picture moves; and then to be filled anew when it rests)
  let suppressedByMotion = false, needsResync = false;
  let asked = I3, stood = 0;                               // (the frame asked for in the last picture, and for how many pictures it has stood)
  let oneScaleVelFresh = false, lastParentVelTex = null, parentVelRes = 0;
  // (for how long the window's ink was carried since a lay of it: a narrow nozzle's asks, NARROW_INK_GLSL)
  let sinceInk = 0;
  let activeChart = 'globe';
  const mat3Scratch = new Float32Array(9);
  const pack = createSplatPack();
  let walls = [];                                          // (of the piece that the ball has: wallsOf)
  /**
   * Of a packet's copies those whose ink can lie on a place that has come home, as the ball's own cube has them (fluid-sphere-splats.js). Every texel of the window asks each copy how far off it is, and of the 49 of 432 twelve are near: until Thu 31 Dec 2026 three
   * passes went over all of the window for them at every step, the dearest thing that a zoomed ball had.
   */
  function nearCopies(pkt) {
    const copies = pack.copiesOf(pkt), reach = spotReach(pkt.dyeRadius || pkt.radius || 0.14, inkKind(pkt), (3.4 * curHalfR) / DYE_RES) + HOME_OFF;
    return walls.length ? copies.slice(0, 12).filter((cp) => !liesBeside(walls, cp.ink || cp.p, reach)) : copies;
  }
  function bindParentDye(u, cube, unit) {
    gl.uniform1i(u.uParentDye, cubes.bind(cube, unit));
    gl.uniform1i(u.uHasParentDye, cube ? 1 : 0);
  }
  const bindView = (u) => gl.uniformMatrix3fv(u.uBNow, false, toColMajor3(curB, mat3Scratch));

  // (what a filling starts from: the window's picture where it lay (halfR, B); or, `fresh`, the ball's alone)
  const from = { fresh: false, halfR: 0, B: curB };
  function startFrom(fresh) { from.fresh = fresh; from.halfR = curHalfR; from.B = curB; }

  /** Fill a picture of the window, `size` by `size`, from what it held and from the ball's cubes. `plain`: with none of the fine eddies. */
  function fillWindow(targetDbl, parentCubeTex, parentVelCubeTex, size, isVel, simTime, plain) {
    const { prog, u } = progs.shiftInitP;
    gl.useProgram(prog);
    gl.uniform1i(u.uSelf, targetDbl.read.attach(0));
    gl.uniform1i(u.uParentDye, cubes.bind(parentCubeTex, 1));
    if (u.uParentVel !== undefined && u.uParentVel !== null) {
      gl.uniform1i(u.uParentVel, cubes.bind(parentVelCubeTex, 3));
      gl.uniform1i(u.uHasParentVel, parentVelCubeTex ? 1 : 0);
    }
    home.bind(u, 2, 4);
    gl.uniform1i(u.uHasParentDye, parentCubeTex ? 1 : 0);
    gl.uniform1i(u.uUseFold, home.useFold());
    gl.uniform1i(u.uRes, size);
    gl.uniform1i(u.uForceInit, from.fresh ? 1 : 0);
    gl.uniform1i(u.uIsVel, isVel ? 1 : 0);
    gl.uniform1f(u.uHalfR, curHalfR);
    gl.uniform1f(u.uPrevHalfR, from.halfR);
    bindView(u);
    gl.uniformMatrix3fv(u.uBPrev, false, toColMajor3(from.B, mat3Scratch));
    bindZoomShiftExtras(gl, u, st, {
      isVel, velBoxPx: ONE_SCALE.velBox, parentWidth: parentVelRes, velBoxScale: 2,
      parentCrisp: st.multiscale ? PARENT_CRISP : ONE_SCALE.parentCrisp,
      simRes: SIM_RES, plain, curlScale: smoothCurlScale(st.blendAlpha, st.detailTimer), cascadeCurlScale: 1, simTime,
    });
    rt.blit(targetDbl.write.fbo, size);
    targetDbl.swap();
  }

  function bindForSplats(u, target, size) {
    gl.uniform1i(u.uTarget, target.read.attach(0));
    gl.uniform1i(u.uRes, size);
    gl.uniform1f(u.uHalfR, curHalfR);
    bindView(u);
    home.bind(u, 1, 2);
    gl.uniform1i(u.uUseFold, home.useFold());
  }

  function laySplatFlow({ prog, u }, copyCount) {
    const { vel } = rt.getFbos();
    gl.useProgram(prog);
    bindForSplats(u, vel, SIM_RES);
    gl.uniform1i(u.uSplatCount, copyCount);
    gl.uniform4fv(u.uSplatPR, pack.pr);
    gl.uniform3fv(u.uSplatV3, pack.v3);
    rt.blit(vel.write.fbo, SIM_RES);
    vel.swap();
    oneScaleVelFresh = false;
  }

  /** `way`: for how long the flow has carried the ink since the lay before, where a nozzle is narrower than the full size, else 0. */
  function laySplatInk({ prog, u }, copyCount, pktCount, way) {
    const { dye, vel } = rt.getFbos();
    gl.useProgram(prog);
    bindForSplats(u, dye, DYE_RES);
    gl.uniform1i(u.uInkFlow, vel.read.attach(3));
    gl.uniform1f(u.uInkWay, way);
    gl.uniform1i(u.uCopyCount, copyCount);
    gl.uniform1i(u.uPktCount, pktCount);
    gl.uniform4fv(u.uSplatPR, pack.ir);
    gl.uniform4fv(u.uPktColor, pack.color);
    gl.uniform3fv(u.uPktRange, pack.range);
    tellLongs(gl, u, pack.long, copyCount, 3);
    rt.blit(dye.write.fbo, DYE_RES);
    dye.swap();
  }

  /** Nothing is held and nothing is owed: the window goes by the next frame alone. */
  function letGo() {
    suppressedByMotion = false; needsResync = false; oneScaleVelFresh = false;
  }

  function shut(clearValid) {
    st.active = false; st.blendAlpha = 0; lastEffBlend = 0; sphereShutFade = 1;
    letGo();
    st.targetBlend = 0; st.detailTimer = 0;
    if (clearValid) { st.valid = false; st.stateAge = MIN_DWELL_S; }
    return false;
  }

  /** Whether the window opens, stays, fades or is shut: by the zoom, by how many pixels a texel of the ball fills, and by how many times as fine its ink is as the ball's own (`gain`). */
  function askGate(domain, sameDomain, zoom, parentPpt, gain, dt, forceFadeOut) {
    return evaluateSyncGate(st, {
      sameOrFamily: sameDomain,
      wantEnter: !forceFadeOut && gain > ENTER_GAIN && (zoom >= ENTER_ZOOM || parentPpt > ENTER_PPT),
      wantStay: !forceFadeOut && ((gain >= EXIT_GAIN && (zoom >= EXIT_ZOOM || parentPpt > EXIT_PPT)) || st.stateAge < MIN_DWELL_S),
      strongOverride: !forceFadeOut && (zoom >= 2.1 || parentPpt > 2.2),
      sameDomainKey: st.domainKey === domain.key,
      dt, tau: SPHERE_ZOOM_TAU_S, minDwellS: MIN_DWELL_S, targetThreshold: 0.5, fadeCutoff: 0.005, fadeCompareInclusive: true, clearValidOnFadeOut: true,
    });
  }

  /** The shutter's fade one frame on. */
  function fadeNext(motionAlpha, nTaps, travelPx, activePlay, open) {
    const share = shutterShare(motionAlpha, nTaps, travelPx, activePlay, open);
    return !activePlay && (nTaps >= 8 || motionAlpha >= 0.85) ? share : stepShutFade(sphereShutFade, share);
  }
  /** It goes on so, and with it the window's part of this frame's picture: 0 where nothing of it is to be seen. */
  function shutterStep(motionAlpha, nTaps, travelPx, activePlay, open) {
    sphereShutFade = fadeNext(motionAlpha, nTaps, travelPx, activePlay, open);
    const weight = st.blendAlpha * sphereShutFade;
    if (weight <= 0.002) {
      if (!activePlay && sphereShutFade <= 0.01) suppressedByMotion = true;
      return 0;
    }
    suppressedByMotion = false;
    return weight;
  }

  const baseMethods = methods(() => {
    lastEffBlend = 0; curHalfR = 0; curB = I3.slice(); sphereShutFade = 1;
    letGo(); lastParentVelTex = null; sinceInk = 0; film.off();
  });
  /** Whether anything of the window can be seen. (Held under a fast Play it still stands where it lay when it faded out, with that moment's ink: it shows from its next filling on) */
  const isSeen = (activePlay) => stands() && curHalfR > 0 && st.blendAlpha > 0.002 && !(activePlay && suppressedByMotion);
  /** The ink the window shows: its own, or the picture with the film in it where showFilm made one for this frame. */
  const shownTex = () => film.tex(baseMethods.dyeTex());
  return {
    ...baseMethods,
    shownTex,
    /**
     * Before a frame is drawn: the window's ink with the film in it (shownTex), where a film is shown. `layers`: the film's two inks and what goes
     * with them, pictures of the ball's page (fluid-turn-gl.js, layers()), or null where none is shown; `warm`: a film may come, so the program
     * is begun. A place of the window comes home by the window's own table. Gives whether the picture was made.
     */
    showFilm(layers, simTime = 0, warm = false) {
      film.off();
      if (warm || layers) film.warm();
      if (!layers?.page || !stands() || !(curHalfR > 0)) { film.rest(); return false; }
      const side = Math.max(DYE_RES, layers.finer || 0);
      st.isMoved = false;
      return film.show(baseMethods.dyeTex(), DYE_RES, DYE_RES, (u) => {
        bindFilm(gl, rt, u, layers, layers.blown, layers.caught, 1);
        layers.tellPartner(u, 5);
        gl.uniformMatrix3fv(u.uPage, false, layers.page.cols);
        gl.uniform2f(u.uHalf, layers.page.half[0], layers.page.half[1]);
        home.bind(u, 3, 4);
        gl.uniform1i(u.uUseFold, home.useFold());
        gl.uniform1f(u.uWinHalf, curHalfR);
        bindView(u);
        // (a step on the page is √2 of itself in angle, and one of the window's own chart twice, at the middle of each)
        const [along, up] = layers.page.half.map((half, i) => 4 * curHalfR / side / (2 * Math.SQRT2 * half / layers.cells[i]));
        gl.uniform4f(u.uGrid, along, 0, 0, up);
      }, side);
    },
    /** Its own ink after it has rested: as the flat window's (fluid-zoom-gl.js). (What the last frame showed may have been a finer picture than its ink has.) */
    renewInk({ parentVelTex, parentDyeTex, simTime = 0 }) {
      if (!st.isOld || !stands() || !rt.isReady() || !(curHalfR > 0)) return;
      const { vel, dye } = rt.getFbos(), isShown = !st.isMoved && !film.side() && film.intoInk();
      st.isOld = oneScaleVelFresh = false;
      rt.setPassState();
      startFrom(true);
      fillWindow(vel, parentDyeTex, parentVelTex, SIM_RES, true, simTime, true);
      if (!isShown) fillWindow(dye, parentDyeTex, parentVelTex, DYE_RES, false, simTime, true);
    },
    pressureIters: PRESSURE_ITERS,
    isSplatReady,
    isSuppressed: () => suppressedByMotion,
    isShutFaded: () => sphereShutFade <= 0.01,
    effectiveBlendWeight: () => (stands() ? lastEffBlend : 0),
    halfR: () => curHalfR,
    /** How many texels a side the picture has that it shows: its ink's, or its picture's of a film. */
    shownRes: () => film.side() || DYE_RES,
    basis: () => curB,
    /**
     * Asked before a still picture of the ball is painted: where the window of this same frame hides it wholly (composite), as { B, halfR }, its frame and half its side; or null where it is not laid at its full weight, for it comes in, fades or goes.
     */
    covers: ({ motionAlpha = -1, nTaps = -1, activePlay = false, open = 0 } = {}) => (
      isSeen(activePlay) && st.blendAlpha * fadeNext(motionAlpha, nTaps, 0, activePlay, open) > 0.9995 ? { B: curB, halfR: curHalfR } : null),

    applySplatBatch(queue, opts = null) {
      if (!stands() || st.unseen || !Array.isArray(queue) || queue.length === 0) return false;
      const dyeOnly = !!(opts && opts.dyeOnly);
      if (!rt.ensureSplatProgs()) return false;
      rt.setPassState();
      const way = queue.some((p) => p && inkKind(p) < 0) ? sinceInk : 0;
      const flushChunk = (copyCount, pktCount, hasPush) => {
        if (hasPush && st.multiscale && !dyeOnly) laySplatFlow(progs.splatVelP, copyCount);
        laySplatInk(progs.splatDyeP, copyCount, pktCount, way);
        sinceInk = 0;
      };
      const lay = (pkts, scale) => {
        pack.scale = scale;
        return runSplatChunks(pkts, 'S', MAX_PKTS, MAX_COPIES, st.multiscale ? pack.copiesOf : nearCopies, null, null, pack.packCopy, pack.color, pack.range, flushChunk);
      };
      // Advection dt already scales jet motion by pace; only inverse-scale pointer strokes.
      const pace = sphereChartPace(activeChart);
      if (pace === 1 || !queue.some((p) => p && p.isBrush)) return lay(queue, 1);
      const jetPkts = queue.filter((p) => p && !p.isBrush);
      const brushPkts = queue.filter((p) => p && p.isBrush);
      const laidJets = jetPkts.length > 0 && lay(jetPkts, 1);
      return lay(brushPkts, 1 / Math.max(1e-3, pace)) || laidJets;
    },

    syncWindow(domain, {
      B = I3, wantHalfR = 0.35, zoom = 1, parentPpt = 0, gain = Infinity, view = null,
      parentVelTex = null, parentDyeTex = null, simTime = 0, dt = 1 / 60, forceFadeOut = false,
      suppress = false, dyeOnly = false,
    } = {}) {
      if (!flag('fluid.sphereZoom') || !domain || domain.kind !== 'S') return shut(true);
      if (!pollReady()) return shut(false);

      const safeDt = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 1 / 60));
      st.stateAge = Math.min(10, st.stateAge + safeDt);
      const sameDomain = st.valid && st.domainKey === domain.key;
      const gate = askGate(domain, sameDomain, zoom, parentPpt, gain, safeDt, forceFadeOut);
      if (gate !== 'active') {
        if (gate === 'inactive') { lastEffBlend = 0; sphereShutFade = 1; suppressedByMotion = false; needsResync = false; }
        return gate === 'fading';
      }

      const nextB = Array.isArray(B) && B.length === 9 ? B.slice() : I3.slice();
      const poleDrift = Math.acos(Math.max(-1, Math.min(1, curB[2] * nextB[2] + curB[5] * nextB[5] + curB[8] * nextB[8]))), drifts = poleDrift > SPHERE_HOP * curHalfR;
      // (a window that is held as it is hears nothing of a rest, for it would let the one picture pass in which that gives it its side. And one over a pane that is laid anew because its middle has gone aside has just what is asked there, and no side of the steps: on a sheet the wish is another at every place)
      const isWorn = !!view?.wornWithin, held = sameDomain && (isWorn || !drifts) ? curHalfR : 0, nextHalfR = isWorn ? bySteps(wantHalfR, held) : sideFor(snapSphereSpan, wantHalfR, held, suppress ? null : view);
      if (st.domainKey !== domain.key) { home.bake(rt, domain); walls = wallsOf(domain); }

      const coldInit = !sameDomain || !(curHalfR > 0);
      // (`octaveChanged`: a step that the meter is told of. A side that is a little another because the window lies at another place of a sheet is none)
      const resized = sameDomain && Math.abs(nextHalfR - curHalfR) > 1e-6, octaveChanged = resized && Math.abs(Math.log(nextHalfR / curHalfR)) > 0.05;
      // (as a hand turns the ball the window stays where it is until the middle asked for stands .15 of its half aside. Until Thu 31 Dec 2026 it stayed so once the hand had gone, and a strip along one side of the picture, up to a sixth of it, was the ball's own ink. When
      //  the frame asked for has stood for STOOD pictures the window is laid just there, once, out of its own ink as at any other step)
      stood = !isWorn && asked.every((x, i) => Math.abs(x - nextB[i]) < 1e-6) ? stood + 1 : 0; asked = nextB;
      const moved = coldInit || resized || (stood === STOOD ? curB.some((x, i) => Math.abs(x - nextB[i]) > 0.01 * curHalfR) : drifts);

      if (!sameDomain) st.pendingTransition = { kind: 'init', prevSpan: st.valid ? 2 * curHalfR : 0, newSpan: 2 * nextHalfR, abrupt: false };
      else if (octaveChanged && !suppress) st.pendingTransition = { kind: 'octave', prevSpan: 2 * curHalfR, newSpan: 2 * nextHalfR, abrupt: false };
      if (coldInit) {
        st.blendAlpha = 0; lastEffBlend = 0; sphereShutFade = 1; st.detailTimer = 0; st.stateAge = 0;
        letGo();
      } else {
        if (!st.active || st.targetBlend <= 0.5) st.stateAge = 0;
        if (octaveChanged && nextHalfR > curHalfR) st.detailTimer = Math.min(st.detailTimer, DETAIL_TAU_S * 0.60);
      }
      st.targetBlend = 1;
      advanceEnterRamp(st, safeDt, SPHERE_ZOOM_TAU_S);
      st.domainKey = domain.key;
      st.active = true;

      suppressedByMotion = !!suppress && !coldInit;
      const isAnew = coldInit || (st.isOld && !st.unseen);              // (or its ink rested while it was held, or shut)
      if (suppressedByMotion) {
        if (moved) needsResync = true;
      } else if (moved || needsResync || isAnew) {
        startFrom(isAnew);
        curHalfR = nextHalfR;
        curB = nextB;
        letGo();
        const { vel, dye } = rt.getFbos();
        finishZoomReproject(
          rt, st, SIM_RES, coldInit, coldInit,
          dyeOnly ? null : () => fillWindow(vel, parentDyeTex, parentVelTex, SIM_RES, true, simTime, false),
          () => fillWindow(dye, parentDyeTex, parentVelTex, DYE_RES, false, simTime, false),
        );
      }
      st.valid = true;
      return true;
    },

    step({
      dt = 1 / 60, simTime = 0, velFade = 0.985, dyeFade = 0.9975, curlStrength = 28.0,
      viscosity = undefined, parentDyeTex = null, parentVelTex = null, parentSimRes = 0,
      parentStepped = true, dyeAdvect = 'maccormack', pressureIters = undefined, dyeOnly = false, suppress = false,
      chart = undefined,
    } = {}) {
      if (!stands() || !(curHalfR > 0)) return false;
      if (chart && SPHERE_CHART_PACE[chart]) activeChart = chart;
      if (parentSimRes > 0) parentVelRes = parentSimRes;
      if (parentStepped || parentVelTex !== lastParentVelTex) {
        oneScaleVelFresh = false;
        lastParentVelTex = parentVelTex;
      }
      const ps = prepareZoomStep(st, {
        dt, clampDt: true, velFade, dyeFade, curlStrength, viscosity,
        simRes: SIM_RES, blendTau: SPHERE_ZOOM_TAU_S, targetThreshold: 0.5,
        maxPressureIters: PRESSURE_ITERS, pressureIters, fadeTargetCut: 0.001, fadeAlphaCut: 0.005, fadeInclusive: true, skipAdvanceIfZeroDt: true,
      });
      if (!ps) {
        st.blendAlpha = 0; lastEffBlend = 0; st.active = false; st.valid = false; st.stateAge = 0;
        letGo();
        return false;
      }
      if (suppressedByMotion || suppress) {
        suppressedByMotion = true;
        needsResync = true;
        oneScaleVelFresh = false;
        return false;
      }
      const { iters, vt, velDissip, dyeDissip, safeDt } = ps;
      const advDt = Math.min(1 / 12, safeDt) * sphereChartPace(activeChart);
      if (st.unseen) { st.isOld = true; sinceInk = advDt; return true; }
      rt.setPassState();

      const lockFrac = lockFactorNow(st.detailTimer);
      const anchorRate = st.multiscale ? ANCHOR_RATE : ONE_SCALE.anchorRate;
      const { vel } = rt.getFbos();

      if (!dyeOnly) sinceInk += advDt;
      runZoomPdeStep({
        gl, rt, progs, simW: SIM_RES, simH: SIM_RES, dyeW: DYE_RES, dyeH: DYE_RES, iters, dt: advDt, velDissip, dyeDissip,
        curlScale: smoothCurlScale(st.blendAlpha, st.detailTimer), vt,
        velLock: Math.min(0.85, (1.8 + 12.0 * lockFrac) * advDt),
        dyeLock: Math.min(0.78, (anchorRate + 12.0 * lockFrac) * advDt),
        anchorRate, seepRate: st.seepRate, seepCap: st.seepCap,
        simTime, dyeAdvect, dyeOnly, multiscale: st.multiscale, useOneScaleVel: !!parentVelTex,
        onOneScaleVel: () => {
          if (oneScaleVelFresh) return;
          startFrom(true);
          fillWindow(vel, parentDyeTex, parentVelTex, SIM_RES, true, simTime, true);
          oneScaleVelFresh = true;
        },
        bindExtent: (u) => { gl.uniform1f(u.uHalfR, curHalfR); },
        bindVorticityExtra: (u) => {
          home.bind(u, 3, 4);
          gl.uniform1i(u.uUseFold, home.useFold());
          gl.uniform1f(u.uHalfR, curHalfR);
          bindView(u);
        },
        bindPressureSize: (u, w) => { gl.uniform1i(u.uRes, w); },
        bindDyeAdvectExtra: (u) => {
          bindParentDye(u, parentDyeTex, 2);
          bindView(u);
        },
        bindDyeMacCormackExtra: (u) => {
          bindParentDye(u, parentDyeTex, 3);
          gl.uniform1i(u.uRes, DYE_RES);
          bindView(u);
        },
      });
      return true;
    },

    /** Lay the window over the ball's picture (targetFbo, wPx by hPx for W by H of the page's): whether anything of it is seen. */
    composite({
      targetFbo = null, wPx, hPx, W, H, fitW = 0, cx, cy, Rpx, curDpr = 1, chart = 'globe', zoom = 1,
      dark = false, jets = false, picToDom = null, simTime = 0, filter = 0, open = 0,
      motionAlpha = -1, nTaps = -1, activePlay = false, travelPx = 0, dyeOnly = false,
    } = {}) {
      const weight = isSeen(activePlay) ? shutterStep(motionAlpha, nTaps, travelPx, activePlay, open) : 0;
      if (!weight) { lastEffBlend = 0; return false; }

      const Gs = sphereChartGeom(chart, W, H, picToDom && picToDom.peircePan, zoom, fitW || W);
      activeChart = Gs.chart || 'globe';
      const V = (picToDom && picToDom.view) || I3;
      const { prog, u } = progs.compositeP;

      rt.setPassState();
      gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo);
      gl.viewport(0, 0, wPx, hPx);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      gl.useProgram(prog);
      gl.uniform1i(u.uChildDye, shownTex().attach(0));
      gl.uniform1i(u.uSphereChart, Gs.chartId);
      gl.uniform1f(u.uSphereScale, Gs.S);
      gl.uniform2f(u.uPeircePan, Gs.ox, Gs.oy);
      gl.uniform2f(u.uCenter, cx, cy);
      gl.uniform1f(u.uRpx, Rpx);
      gl.uniform1f(u.uDpr, curDpr);
      gl.uniform2f(u.uSize, W, H);
      gl.uniform2f(u.uInvPxScale, W / wPx, H / hPx);
      gl.uniformMatrix3fv(u.uPicToDom, false, toColMajor3(transpose3(V), mat3Scratch));
      gl.uniformMatrix3fv(u.uBInv, false, toColMajor3(transpose3(curB), mat3Scratch));
      gl.uniform1f(u.uHalfR, curHalfR);
      gl.uniform1f(u.uBlendWeight, weight);
      gl.uniform1f(u.uDark, fluidDarkMode(dark, jets));
      if (u.uOverlay != null) gl.uniform1f(u.uOverlay, 0.0);
      if (u.uMsCascade != null) gl.uniform1f(u.uMsCascade, st.multiscale ? 1.0 : 0.0);
      gl.uniform1f(u.uChildDyeRes, film.side() || DYE_RES);
      gl.uniform1i(u.uFilter, filter ? 1 : 0);
      gl.uniform1f(u.uSimTime, simTime);
      if (u.uDyeOnly != null) gl.uniform1i(u.uDyeOnly, dyeOnly ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.BLEND);
      gl.bindTexture(gl.TEXTURE_2D, null);
      lastEffBlend = weight;
      return true;
    },

    dispose() {
      film.dispose();
      rt.dispose([...splats.map(({ name }) => progs[name]), film.take()]);
      for (const { name } of splats) progs[name] = null;
      home.forget();
      cubes.forget();
      baseMethods.invalidate();
    },
  };
}
