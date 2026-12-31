// fluid-hyp-zoom-gl.js — Camera-tracked conformal Poincaré-disc nested fine-scale Navier-Stokes solver
// for zoomed hyperbolic orbifolds and wide multi-wall domains (e.g., 23i zoom and 22-wall oof at 1x).
// Where the window lies, and what becomes of it in a frame, is fluid-hyp-zoom-sync.js's; here its picture is filled, its
// splats are laid, its fluid is stepped, and a film run backwards is brought into it.

import { defineFlag } from './flags.js';
import { toColMajor3 } from './gl-math.js';
import { ONE_SCALE } from './fluid-quality.js';
import { needsFineProjection } from './jet-velocity-grid.js';
import { isPureCuspWell } from './fluid-gl-cusps.js';
import { deviceView, readMaxTexSize } from './device-profile.js';
import { hypZoomBase, hypAnchorCadence } from './plan-fluid-parts.js';
import { createZoomInk } from './fluid-gl-ink.js';
import { streamInkGap, streamInkLate, streamInkRate } from './stream-ink.js';
import { createZoomState, runSplatChunks, lockFactorNow, smoothCurlScale } from './fluid-zoom-core.js';
import { createSquareFbo, createZoomRuntime, createZoomFilm, bindFilm } from './fluid-zoom-runtime.js';
import { zoomPasses, bindZoomShiftExtras, bindStreamInk, tellLongs, prepareZoomStep, runZoomPdeStep } from './fluid-zoom-step.js';
import { createHypSync, goesRound, newHypWin, HYP_ZOOM_TAU_S, HYP_ZOOM_MIN_DWELL_S } from './fluid-hyp-zoom-sync.js';
import { createHypWalls, createCoarseSplat, createFilmFrame } from './fluid-hyp-zoom-parts.js';
import { createInkGrain, OWN_FADE } from './fluid-hyp-grain.js';
import {
  HYP_ZOOM_PASSES, HYP_ZOOM_SPLAT_VEL_FS, HYP_ZOOM_SPLAT_DYE_FS, SPLAT_BLIT_FS, HYP_ZOOM_INK, HYP_ZOOM_TURN_SHOW_FS,
} from './fluid-hyp-zoom-shaders.js';
import { I3, WIN_UHP, shrinkAt } from './fluid-hyp-window.js';
import { slideInWindow } from './fluid-domain-slide.js';
export { HYP_ZOOM_TAU_S };
export { HYP_ZOOM_SHADERS, HYP_ZOOM_SPLAT_SHADERS, HYP_ZOOM_INK_SHADERS } from './fluid-hyp-zoom-shaders.js';
export {
  poincareToHyp, hypToPoincare, uhpToHyp, hypToUhp, rectGridSize, snapHypSpan, findBestHypShift,
} from './fluid-hyp-window.js';

defineFlag('fluid.hypZoom', true, {
  desc: 'Conformal Poincare-disc nested fine-scale Navier-Stokes solver for zoomed hyperbolic orbifolds',
});

const IDENTITY_COL3 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
const ANCHOR_RATE = 0.85, ANCHOR_LOCK = 2.6, PARENT_CRISP = 0.45;
// (at most 12 packets and 48 copies a chunk of splats)
const MAX_PKTS = 12, MAX_COPIES = 48;

/** The numbers of a chunk of splats: its copies (q; vr: their push and radius; qr: their place and the ink's radius; long: by what each nozzle is longer than wide, inkLongs of jet-packets.js) and its packets. */
function createSplatPack() {
  const q = new Float32Array(MAX_COPIES * 3), vr = new Float32Array(MAX_COPIES * 3), qr = new Float32Array(MAX_COPIES * 4), long = new Float32Array(MAX_COPIES * 2);
  return {
    q, vr, qr, long, color: new Float32Array(MAX_PKTS * 4), range: new Float32Array(MAX_PKTS * 3),
    // (a packet's copies, and one copy into the buffers: runSplatChunks of src/fluid-zoom-core.js)
    copiesOf: (pkt) => pkt.copies || [],
    packCopy(slot, cp, push, r, dr) {
      const o3 = slot * 3;
      const o4 = slot * 4;
      q[o3] = cp.q[0]; q[o3 + 1] = cp.q[1]; q[o3 + 2] = cp.q[2];
      vr[o3] = push ? cp.v[0] : 0; vr[o3 + 1] = push ? cp.v[1] : 0; vr[o3 + 2] = r;
      const at = cp.ink || cp.q;
      qr[o4] = at[0]; qr[o4 + 1] = at[1]; qr[o4 + 2] = at[2]; qr[o4 + 3] = dr;
      long[slot * 2] = cp.long?.[0] || 0; long[slot * 2 + 1] = cp.long?.[1] || 0;
    },
  };
}

/**
 * Create the lazily-allocated conformal Poincaré-disc nested fine-scale hyperbolic zoom solver. `making`: how its programs are
 * made, and the vertex array and meters it shares (fluid-zoom-runtime.js: staggered, mayBegin, firstDraws; emptyVao, perf).
 */
export function createFluidHypZoomGL(
  gl,
  { velFmt, dyeFmt, scalarFmt, dev = deviceView(), tabletHigh = false, simRes = null, dyeRes = null, multiscale = true, ...making } = {},
) {
  // (the window's view of the device: the one it is handed (src/fluid-gl-children.js hands the view of the GL context's
  // class), and a desk's where none is handed. Its sizes are hypZoomBase of src/plan-fluid-parts.js, the old lines word for
  // word)
  const base = hypZoomBase(dev, { tabletHigh, simRes, dyeRes }, {});
  const { SIM_RES, BASE_DYE_RES, PRESSURE_ITERS, anchorRes } = base;
  const grid = { dyeRes: base.DYE_RES, dyeW: base.DYE_RES, dyeH: base.DYE_RES, simW: SIM_RES, simH: SIM_RES };
  const win = newHypWin();
  const maxTexSize = Math.min(4096, Math.max(256, readMaxTexSize(gl) || 4096));

  const progs = {};
  const splats = createZoomInk(gl, {
    tiles: HYP_ZOOM_INK,
    passes: BASE_DYE_RES > 1024 ? [HYP_ZOOM_SPLAT_VEL_FS, HYP_ZOOM_SPLAT_DYE_FS, SPLAT_BLIT_FS] : [HYP_ZOOM_SPLAT_VEL_FS, HYP_ZOOM_SPLAT_DYE_FS],
  });
  const walls = createHypWalls(gl, base.MAX_FOLD_STEPS);
  const coarse = createCoarseSplat(gl, dyeFmt);
  const frame = createFilmFrame(gl, dyeFmt);
  let anchorFbo = null;      // (the piece's ink in the window's frame, to which the window's is anchored)
  let projectedSize = 0;     // (the side of the picture that holds the piece's flow, where a step projected it finer than the grid)
  let sinceInk = 0;          // (for how long the dye was carried since ink was last laid into it: a stream's ink asks, zStreamCut)
  let inkRate = 1;           // (how many times as fast the streams of the queue at hand are laid: streamInkRate)

  const rt = createZoomRuntime(gl, {
    ...making,
    label: 'fluid-hyp-zoom-gl',
    coreFsList: zoomPasses(HYP_ZOOM_PASSES, multiscale), forFilm: 1,                     // (the first of them brings the film's two inks over to the window's frame: showFilm)
    simRes: SIM_RES, dyeRes: BASE_DYE_RES, velFmt, dyeFmt, scalarFmt, multiscale,
    splatBudget: 3, queueSplatEarly: true,
    onAssignCore: (made) => Object.assign(progs, made),
    ...splats.list,
    onAllocateExtraFbos: () => {
      anchorFbo = createSquareFbo(gl, anchorRes, dyeFmt);
      if (BASE_DYE_RES > 1024) coarse.make();
      return { textures: [walls.makeTex()], fbos: [anchorFbo, coarse.fbo()].filter(Boolean) };
    },
  });
  splats.setRuntime(rt);
  const film = createZoomFilm(gl, rt, HYP_ZOOM_TURN_SHOW_FS);
  coarse.setRuntime(rt);

  const { st, stands, pollReady, sideFor, rests, methods } = createZoomState(rt, { simRes: SIM_RES, dyeRes: BASE_DYE_RES, minDwellS: HYP_ZOOM_MIN_DWELL_S, activeCutoff: 0.002, film });
  const mat3Scratch = new Float32Array(9);
  const pack = createSplatPack();
  // (what the anchor's lever in step is handed, and its memory: hypAnchorCadence of src/plan-fluid-parts.js)
  const anchorS = { ...base, anchorDirty: true, iters: 0, anchorTick: 0, renewed: false, inkIn: false };
  const parentCrispNow = () => (st.multiscale ? PARENT_CRISP : ONE_SCALE.parentCrisp);
  const grain = createInkGrain();
  const sync = createHypSync({ rt, st, pollReady, sideFor, rests, dev, base, win, grid, walls, anchorS, maxTexSize, fill: fillWindow, grain });

  /** Where the window lies on its chart. */
  function bindWin(u) {
    if (u.uWinMode != null) gl.uniform1i(u.uWinMode, win.mode);
    if (u.uWinCenter != null) gl.uniform2f(u.uWinCenter, win.center[0], win.center[1]);
    if (u.uWinHalf != null) gl.uniform2f(u.uWinHalf, win.half[0], win.half[1]);
    if (u.uWinRound != null) gl.uniform1f(u.uWinRound, goesRound(win) ? win.round / (2 * win.half[0]) : 0);
  }

  const bindCamera = (u) => { gl.uniformMatrix3fv(u.uMNow, false, toColMajor3(win.M, mat3Scratch)); walls.bindInks(u, win.ink); };

  /** The window of the tiles' ink: the camera, how far it sees, and the walls by which a place comes home. */
  function setInkWindow(u) {
    walls.bind(rt, u, 0);
    bindWin(u);
    bindCamera(u);
    bindStreamInk(gl, u, flowOfInk(), 1, sinceInk, inkRate);
  }

  /** The flow that last carried the window's dye: the fine projection where the step made one at one scale, else the window's own. */
  const flowOfInk = () => (!st.multiscale && projectedSize && coarse.fbo() ? coarse.fbo() : rt.getFbos().vel.read);

  // (what a filling from the piece alone starts from: nothing of the window's own. The window lies where it lies)
  const nothing = { fresh: true, shiftM: I3, shiftDet: 1, mode: 0, center: win.center, half: win.half, w: 0, h: 0, ownTo: 0, round: 0 };
  function fromPiece() {
    nothing.mode = win.mode; nothing.center = win.center; nothing.half = win.half; nothing.w = grid.dyeW; nothing.h = grid.dyeH;
    return nothing;
  }

  /**
   * Fill a picture of the window, w by h: from what it held (selfRead) where the window lay before, `from` (fluid-hyp-zoom-sync.js),
   * and elsewhere, or where `from` is fresh, from the piece's picture. `plain`: with none of the fine eddies.
   */
  function fillWindow(target, parentTex, w, h, isVel, parentRes, from, simTime, plain = false, selfRead = target.read, crisp = parentCrispNow()) {
    const { prog, u } = progs.shiftInitP;
    gl.useProgram(prog);
    gl.uniform1i(u.uSelf, selfRead.attach(0));
    gl.uniform1i(u.uParent, rt.bindTex(parentTex, 1));
    walls.bind(rt, u, 2);
    rt.setUniform2i(u.uRes2, w, h);
    rt.setUniform2i(u.uPrevRes2, from.w, from.h);
    gl.uniform1i(u.uForceInit, from.fresh ? 1 : 0);
    gl.uniform1i(u.uIsVel, isVel ? 1 : 0);
    gl.uniform1f(u.uParentRes, walls.across() * parentRes);
    bindWin(u);
    if (u.uPrevWinMode != null) gl.uniform1i(u.uPrevWinMode, from.mode);
    if (u.uPrevWinCenter != null) gl.uniform2f(u.uPrevWinCenter, from.center[0], from.center[1]);
    if (u.uPrevWinHalf != null) gl.uniform2f(u.uPrevWinHalf, from.half[0], from.half[1]);
    if (u.uOwnTo != null) gl.uniform2f(u.uOwnTo, from.ownTo, OWN_FADE * from.ownTo);
    // (on a tube's ring what comes in on the one side has gone out on the other)
    if (u.uPrevRound != null) gl.uniform1f(u.uPrevRound, goesRound(from) ? from.round : 0);
    // (and one that did not go round has a little more of the picture than a round at the least)
    const joins = !from.fresh && goesRound(win) && from.mode === win.mode && !goesRound(from), over = from.half[0] / win.round - 0.5;
    if (u.uJoin != null) gl.uniform2f(u.uJoin, joins && over > 0 ? win.round : 0, 0.5 - Math.min(0.2, 0.9 * over));
    gl.uniformMatrix3fv(u.uShiftM, false, from.shiftM === I3 ? IDENTITY_COL3 : toColMajor3(from.shiftM, mat3Scratch));
    gl.uniform1f(u.uShiftDet, from.shiftDet);
    bindCamera(u);
    gl.uniform1f(u.uMNowDet, win.MDet);
    bindZoomShiftExtras(gl, u, st, {
      isVel, velBoxPx: target === coarse.fbo() ? 0 : ONE_SCALE.velBox,
      parentWidth: (parentTex && (parentTex.w || parentTex.width || parentTex.size)) || 0, parentCrisp: crisp,
      simRes: Math.max(grid.simW, grid.simH), plain, curlScale: smoothCurlScale(st.blendAlpha, st.detailTimer), cascadeCurlScale: 1, simTime,
    });
    rt.blit(target.write ? target.write.fbo : target.fbo, w, h);
    if (target.swap) target.swap();
  }

  // (`onSheet`: the one of the piece's sheets that the chunk's copies are on)
  function laySplatFlow({ prog, u }, copyCount, onSheet) {
    const { vel } = rt.getFbos();
    gl.useProgram(prog);
    gl.uniform1i(u.uTarget, vel.read.attach(0));
    walls.bind(rt, u, 1);
    rt.setUniform2i(u.uRes2, grid.simW, grid.simH);
    bindWin(u);
    bindCamera(u);
    gl.uniform1f(u.uMNowDet, win.MDet);
    gl.uniform1i(u.uSplatCount, copyCount);
    if (u.uOnSheet != null) gl.uniform1i(u.uOnSheet, onSheet);
    gl.uniform3fv(u.uSplatQ, pack.q);
    gl.uniform3fv(u.uSplatVR, pack.vr);
    rt.blit(vel.write.fbo, grid.simW, grid.simH);
    vel.swap();
  }

  /** The ink of a chunk, laid into the window's own picture, or, `coarsely`, on the small one and blended up from it. */
  function laySplatInk({ prog, u }, copyCount, pktCount, coarsely, onSheet) {
    const { dye } = rt.getFbos(), small = coarse.fbo();
    const w = coarsely ? small.size : grid.dyeW;
    const h = coarsely ? small.size : grid.dyeH;
    gl.useProgram(prog);
    gl.uniform1i(u.uTarget, dye.read.attach(0));
    walls.bind(rt, u, 1);
    rt.setUniform2i(u.uRes2, w, h);
    bindWin(u);
    bindCamera(u);
    gl.uniform1i(u.uCopyCount, copyCount);
    if (u.uOnSheet != null) gl.uniform1i(u.uOnSheet, onSheet);
    gl.uniform1i(u.uPktCount, pktCount);
    if (u.uAddOnly !== undefined && u.uAddOnly !== null) gl.uniform1i(u.uAddOnly, coarsely ? 1 : 0);
    gl.uniform4fv(u.uSplatQR, pack.qr);
    gl.uniform4fv(u.uPktColor, pack.color);
    gl.uniform3fv(u.uPktRange, pack.range);
    tellLongs(gl, u, pack.long, copyCount, 2);
    bindStreamInk(gl, u, flowOfInk(), 2, sinceInk, inkRate);
    if (coarsely) {
      rt.blit(small.fbo, w, h);
      coarse.blendInto(dye.read.fbo, grid.dyeW, grid.dyeH);
    } else {
      rt.blit(dye.write.fbo, w, h);
      dye.swap();
    }
  }

  /**
   * Bring the piece's ink into the window's frame, for the anchor, where this step is one that does (hypAnchorCadence). `inkIn`: it is of this step, and
   * was of the last one at that, so that what comes in over the border may be taken from it (cameIn, fluid-zoom-shaders.js).
   */
  function renewAnchor(parentDyeTex, parentDyeRes, simTime, iters) {
    anchorS.iters = iters;
    const renewed = hypAnchorCadence(dev, anchorS);
    if (renewed) {
      fillWindow(anchorFbo, parentDyeTex, anchorRes, anchorRes, false, parentDyeRes, fromPiece(), simTime, true, rt.getFbos().dye.read);
      anchorS.anchorDirty = false;
    }
    anchorS.inkIn = renewed && anchorS.renewed;
    anchorS.renewed = renewed;
    anchorS.anchorTick++;
  }

  const baseMethods = methods(() => {
    rt.releaseSpareDye();
    sync.forget();
    grain.forget();
    projectedSize = 0;
    sinceInk = 0;
    film.off();
  });
  return {
    ...baseMethods,
    get simRes() { return projectedSize || Math.max(grid.simW, grid.simH); },
    get dyeRes() { return grid.dyeRes; },
    /** The side of the ink that it was made with, a square's with as many texels: its longer side, dyeRes, goes by the shape of the picture too. */
    madeWith: BASE_DYE_RES,
    pressureIters: PRESSURE_ITERS,
    isSplatReady: splats.ready,
    halfR: () => win.halfR,
    winInfo: () => ({
      mode: win.mode,
      center: win.center,
      half: win.half,
      dyeW: grid.dyeW,
      dyeH: grid.dyeH,
      // (the grid that the ink goes by: the finer one, where the piece's flow is laid on that for a narrow nozzle)
      simW: projectedSize || grid.simW,
      simH: projectedSize || grid.simH,
      feather: win.feather,
      round: win.round,
    }),
    /** How many times further the window's next lay follows a stream back, and lists its copies (STREAM_INK.late). */
    inkLate: () => (st.active && st.valid ? streamInkLate(streamInkGap(sinceInk)) : 1),
    /** The least radius that a texel of the window gives a spot, at the window's worst corner. */
    leastInk: () => {
      const { mode, center, half } = win;
      if (!(half[0] > 0 && half[1] > 0)) return 0;
      const step = Math.max((2 * half[0]) / grid.dyeW, (2 * half[1]) / grid.dyeH);
      return 0.85 * step / Math.max(0.04, mode === WIN_UHP ? center[1] - half[1] : shrinkAt(mode, half[0], half[1]));
    },
    childInvC: () => win.Cinv,
    /**
     * Under a slider: the window as it lies on the picture, its ink (`own`; `shown`: the picture that shownTex gives), the picture that is to have it as the surface has gone on, and the tiles that lie over the window (fluid-slide-gl.js, layWindow); took: that is its ink from now on. null: there is none, or
     * it lies along the waist of a tube, and is drawn out with that (fluid-hyp-zoom-sync.js, goesOver).
     */
    slides(slide) {
      const { dye } = rt.getFbos();
      return stands() && win.halfR > 0 && !(win.round > 0) && dye ? { win, size: [grid.dyeW, grid.dyeH], own: dye.read, shown: film.tex(dye.read), to: dye.write, laid: slideInWindow(slide, win), took: () => dye.swap() } : null;
    },
    /** The part of the window's picture, 0 to 1, whose ink is coarse: what the page's meter asks (fluid-hyp-grain.js). */
    coarseInk: grain.coarse,
    /**
     * Before a frame is drawn: the window's ink with the film in it (shownTex), where a film is shown. `layers`: the
     * engine's (fluid-turn-gl.js, layers()), or null where none is shown; `warm`: a film may come, so the program is
     * begun. They are pictures of the piece: both are brought into the window's frame at
     * every call, as the piece's ink is for the anchor (plainly: they are not sharpened). Gives whether the picture was made.
     */
    showFilm(layers, simTime = 0, warm = false) {
      film.off();
      if (warm || layers) film.warm();
      if (!layers || !stands() || !(win.halfR > 0) || !progs.shiftInitP) return false;
      const { dye } = rt.getFbos(), { dyeW, dyeH } = grid;
      if (!dye) return false;
      // (the layers are of the piece's fineness, and the window shows a part of the piece: a picture as fine as the window's ink holds them, and under a finger twice the anchor's grid)
      if (!frame.make(Math.max(64, Math.min(dev.isTouch ? 2 * anchorRes : 1536, Math.max(dyeW, dyeH))))) return false;
      rt.setPassState();
      // (this picture is no part of the window's step: what the step wrote last stays what it wrote last)
      const last = rt.getLastFbo();
      const [blown, caught] = frame.layers(), side = frame.side();
      for (const [to, from] of [[blown, layers.blown], [caught, layers.caught]]) fillWindow(to, from, side, side, false, layers.sides[0], fromPiece(), simTime, true, dye.read, 0);
      rt.setLastFbo(last);
      st.isMoved = false;
      return film.show(dye.read, dyeW, dyeH, (u) => {
        // (how large a cell of the film is on the window, at the window's middle)
        const cell = walls.texelOf(layers.cells[0]) * shrinkAt(win.mode, win.center[0], win.center[1]), x = cell / (2 * win.half[0]), y = cell / (2 * win.half[1]);
        bindFilm(gl, rt, u, layers, blown, caught, 1, [x, y]);
        gl.uniform4f(u.uGrid, 1 / (x * dyeW), 0, 0, 1 / (y * dyeH));
      });
    },
    /** The ink the window shows: its own, or the picture with the film in it where showFilm made one for this frame. */
    shownTex: () => film.tex(baseMethods.dyeTex()),
    /** That picture is its own ink from now on. */
    filmIntoInk(piece) { if (st.isOld) this.renewInk(piece); else film.intoInk(); },
    /** Its own ink after it has rested: as the flat window's (fluid-zoom-gl.js). */
    renewInk({ parentVelTex, parentDyeTex, parentDyeRes, simTime = 0 }) {
      if (!st.isOld || !stands() || !rt.isReady() || !(win.halfR > 0)) return;
      const { vel, dye } = rt.getFbos(), { dyeW, dyeH, simW, simH } = grid, isShown = !st.isMoved && film.intoInk();
      st.isOld = false; projectedSize = 0; anchorS.anchorDirty = true;
      rt.setPassState();
      fillWindow(vel, parentVelTex, simW, simH, true, parentDyeRes, fromPiece(), simTime, true);
      if (!isShown) fillWindow(dye, parentDyeTex, dyeW, dyeH, false, parentDyeRes, fromPiece(), simTime, true);
    },
    trackPausedCamera: ({ M, C }) => sync.trackPaused(M, C),

    applySplatBatch(queue, opts = null) {
      if (!stands() || st.unseen || !Array.isArray(queue) || queue.length === 0) return false;
      inkRate = streamInkRate(queue);
      const tiles = opts && opts.ink && !st.multiscale ? splats.tiles() : false;
      if (tiles === null) return false;
      if (tiles) {
        const laid = splats.lay(tiles, opts.ink, rt.getFbos().dye.read.fbo, grid.dyeW, setInkWindow, grid.dyeH);
        if (laid) sinceInk = 0;
        return laid;
      }
      const passes = splats.passes();
      if (!passes) return false;
      const [splatVelP, splatDyeP, blitP] = passes;
      coarse.takeProgram(blitP);
      rt.setPassState();
      const cusps = opts && Array.isArray(opts.cusps) && opts.cusps.length > 0 ? opts.cusps : null;
      const dyeOnly = !!(opts && opts.dyeOnly), velOnly = !!(opts && opts.velOnly);
      let laidDye = false, onSheet = 0;
      const flushChunk = (copyCount, pktCount, hasPush) => {
        if (hasPush && st.multiscale && !dyeOnly) laySplatFlow(splatVelP, copyCount, onSheet);
        if (velOnly) return;
        laySplatInk(splatDyeP, copyCount, pktCount, st.multiscale && !dyeOnly && Math.max(grid.dyeW, grid.dyeH) >= 1024 && coarse.ready(), onSheet);
        laidDye = true;
      };
      // (a pure cusp well is left out)
      let didAny = false;
      walls.bySheet(walls.inOwnInks(queue)).forEach((list, s) => {
        onSheet = s;
        if (runSplatChunks(list, 'H', MAX_PKTS, MAX_COPIES, pack.copiesOf, isPureCuspWell, cusps, pack.packCopy, pack.color, pack.range, flushChunk)) didAny = true;
      });
      if (laidDye) sinceInk = 0;
      return didAny;
    },

    syncWindow: (domain, opts = {}) => sync.frame(domain, opts),
    /** Another piece takes the ink over: the window goes with it (fluid-hyp-zoom-sync.js). */
    goesOver: (domain, over) => sync.goesOver(domain, over),

    step({
      dt = 1 / 60, simTime = 0, velFade = 0.985, dyeFade = 0.9975, curlStrength = 28.0,
      viscosity = undefined, parentVelTex, parentDyeTex, parentDyeRes = 512,
      dyeAdvect = 'maccormack', pressureIters = undefined, dyeOnly = false, jetRadius = 0,
    } = {}) {
      if (!stands() || !(win.halfR > 0)) return false;
      const ps = prepareZoomStep(st, {
        dt, clampDt: true, velFade, dyeFade, curlStrength, viscosity,
        simRes: SIM_RES, blendTau: HYP_ZOOM_TAU_S, targetThreshold: 0.5,
        maxPressureIters: PRESSURE_ITERS, pressureIters, fadeAlphaCut: 0.002, fadeInclusive: true,
      });
      if (!ps) { st.blendAlpha = 0; st.active = false; st.valid = false; return false; }
      rt.setPassState();

      const { iters, vt, velDissip, dyeDissip } = ps, { dyeW, dyeH, simW, simH } = grid;
      const lockFrac = lockFactorNow(st.detailTimer);
      const oneScaleTaper = st.multiscale || win.halfR >= 0.15 ? 1.0 : Math.max(0.0, Math.min(1.0, (win.halfR - 0.03) / 0.12));
      const anchorRate = (st.multiscale ? ANCHOR_RATE : ONE_SCALE.anchorRate) * oneScaleTaper;
      grain.heal(Math.exp(-anchorRate * dt));
      const { vel } = rt.getFbos();

      // One scale projects parent flow, with no local velocity solve. The
      // multiscale splat target is idle here. Only a float target can store
      // signed velocity. Read the old velocity from a different attachment.
      const projectedVel = !st.multiscale && !dyeOnly && coarse.fbo()?.size > Math.max(simW, simH)
        && dyeFmt.type === gl.HALF_FLOAT && needsFineProjection(jetRadius, win.halfR, Math.max(simW, simH))
        ? coarse.fbo() : null;
      const project = (target, w, h) => fillWindow(target, parentVelTex, w, h, true, parentDyeRes, fromPiece(), simTime, true, vel.read);
      // On returning to a local solve the old double buffer no longer tracks
      // the parent. Refresh it before curl, even if splats reused the target.
      if (!dyeOnly) {
        if (projectedSize && st.multiscale) project(vel, simW, simH);
        projectedSize = projectedVel?.size || 0;
        sinceInk += dt;
      }
      if (st.unseen) { st.isOld = true; sinceInk = dt; return true; }
      runZoomPdeStep({
        gl, rt, progs, simW, simH, dyeW, dyeH, iters, dt, velDissip, dyeDissip,
        curlScale: smoothCurlScale(st.blendAlpha, st.detailTimer), vt,
        velLock: Math.min(0.85, (3.4 + 14.0 * lockFrac) * dt),
        dyeLock: Math.min(0.78, ((st.multiscale ? ANCHOR_LOCK : ONE_SCALE.anchorRate * oneScaleTaper) + 12.0 * lockFrac) * dt),
        anchorRate, seepRate: st.seepRate, seepCap: st.seepCap,
        simTime, dyeAdvect, multiscale: st.multiscale, useOneScaleVel: true, projectedVel, dyeOnly,
        onOneScaleVel: () => (projectedVel ? project(projectedVel, projectedSize, projectedSize) : project(vel, simW, simH)),
        bindExtent: bindWin,
        bindVorticityExtra: (u) => {
          gl.uniform1i(u.uParentVel, rt.bindTex(parentVelTex, 3));
          walls.bind(rt, u, 4);
          bindWin(u);
          bindCamera(u);
          gl.uniform1f(u.uMNowDet, win.MDet);
        },
        bindPressureSize: (u, w, h) => { rt.setUniform2i(u.uRes2, w, h); },
        onBeforeDyeAnchor: () => { if (!dyeOnly && parentDyeTex) renewAnchor(parentDyeTex, parentDyeRes, simTime, iters); },
        bindDyeAdvectExtra: (u) => { gl.uniform1i(u.uParentDye, anchorFbo.attach(2)); gl.uniform1f(u.uInkIn, anchorS.inkIn ? 1 : 0); },
        bindDyeMacCormackExtra: (u) => {
          gl.uniform1i(u.uParentDye, anchorFbo.attach(3));
          gl.uniform1f(u.uInkIn, anchorS.inkIn ? 1 : 0);
          rt.setUniform2i(u.uRes2, dyeW, dyeH);
        },
      });
      return true;
    },

    dispose() {
      const blitP = coarse.drop();
      frame.dispose();
      film.dispose();
      rt.dispose([...new Set([...splats.take(), blitP, film.take()].filter(Boolean))]);
      walls.forgetTex();
      anchorFbo = null;
      baseMethods.invalidate();
    },
  };
}
