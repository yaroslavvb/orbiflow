// fluid-zoom-gl.js — Camera-tracked nested fine-scale Navier-Stokes child solver for zoomed Euclidean domains
// (its shaders are fluid-flat-zoom-shaders.js's).

import { ONE_SCALE } from './fluid-quality.js';
import { deviceView } from './device-profile.js';
import { flatZoomBase } from './plan-fluid-parts.js';
import { createZoomInk } from './fluid-gl-ink.js';
import {
  DETAIL_TAU_S, createZoomState, encodeSplatGain, evaluateSyncGate, lockFactorNow, smoothCurlScale, advanceBlend,
} from './fluid-zoom-core.js';
import { createZoomRuntime, createZoomFilm, bindFilm, setUniform1fIf } from './fluid-zoom-runtime.js';
import {
  zoomPasses, bindZoomShiftExtras, bindStreamInk, tellLongs, prepareZoomStep, finishZoomReproject, runZoomPdeStep,
} from './fluid-zoom-step.js';
import { streamInkRate } from './stream-ink.js';
import { ZOOM_PASSES, ZOOM_SPLAT_VEL_FS, ZOOM_SPLAT_DYE_FS, ZOOM_INK, ZOOM_TURN_SHOW_FS } from './fluid-flat-zoom-shaders.js';
export { ZOOM_SHADERS, ZOOM_SPLAT_SHADERS, ZOOM_INK_SHADERS } from './fluid-flat-zoom-shaders.js';

/** The side of the window's square on the plane, in quarter octaves with hysteresis: for the wish `wantSpan`, `curSpan` the side that it has, 0 where it has none. */
export function snapSpan(wantSpan, curSpan = 0) {
  const safeWant = Math.max(0.04, wantSpan);
  if (curSpan > 0 && !(safeWant > curSpan * 1.03 || safeWant < curSpan * 0.62)) return curSpan;
  return Math.pow(2, Math.ceil(4 * Math.log2(safeWant)) / 4);
}
/** That square about a place, its corner on a cell of the window's flow. */
function squareAbout(camX, camY, span, simRes) {
  const simDx = span / simRes;
  const ox = Math.round((camX - 0.5 * span) / simDx) * simDx;
  const oy = Math.round((camY - 0.5 * span) / simDx) * simDx;
  return { originX: ox, originY: oy, span, simDx };
}
/** Both together (exported for unit tests and the tools). */
export const snapZoomWindow = (camX, camY, wantSpan, simRes, curSpan = 0) => squareAbout(camX, camY, snapSpan(wantSpan, curSpan), simRes);

const BLEND_TAU = 0.28;
const MIN_DWELL_S = 0.55;
const ANCHOR_RATE = 0.85, PARENT_CRISP = 0.45;
// (the window opens where its ink is so much finer than the piece's)
const ENTER_GAIN = 1.12;
// (as many splats as the shaders lay in a pass)
const MAX_SPLATS = 16;

/** The cell the window shows, as the shaders are told it: its kind (0 a wallpaper's, 1 a strip's, 2 a rosette's), its lattice and its symmetries. */
function createFlatCell(gl) {
  const symM = new Float32Array(12 * 4), symT = new Float32Array(12 * 2), symA = new Float32Array(12 * 4);
  let kind = 0, symCount = 1, turns = 1, rosette = [0, 0], inv = [1, 0, 0, 1], e1 = [1, 0], e2 = [0, 1], domCenter = [0.5, 0.5];
  return {
    load(domain) {
      const syms = domain.syms || [{ M: [1, 0, 0, 1], t: [0, 0], A: [1, 0, 0, 1] }];
      symCount = Math.min(12, Math.max(1, syms.length));
      turns = Math.min(12, syms.filter(({ A }) => A[0] * A[3] > A[1] * A[2]).length);
      for (let k = 0; k < 12; k++) {
        const s = k < symCount ? syms[k] : syms[0];
        symM.set(s.M, k * 4);
        symT.set(s.t, k * 2);
        symA.set(s.A, k * 4);
      }
      kind = domain.frieze ? 1 : domain.rosette ? 2 : 0;
      const ro = domain.rosette || null;
      rosette = ro ? [0.5 * (ro.rim ?? 0.96), 0.5 * (ro.fade ?? 0.9)] : [0, 0];
      inv = domain.inv || [1, 0, 0, 1];
      e1 = domain.e1 || [1, 0];
      e2 = domain.e2 || [0, 1];
      domCenter = (kind === 2 && symCount === 1)
        ? [0.5, 0.5]
        : (domain.domCenter || domain.uv0 || (kind === 2 ? [0.5, 0.71] : [0.5, 0.5]));
    },
    bind(u) {
      gl.uniform1i(u.uDomainType, kind);
      gl.uniform2f(u.uRosette, rosette[0], rosette[1]);
      gl.uniform4f(u.uInv, inv[0], inv[1], inv[2], inv[3]);
      gl.uniform2f(u.uE1, e1[0], e1[1]);
      gl.uniform2f(u.uE2, e2[0], e2[1]);
    },
    /** What asks for every image of a place in the cell is told its symmetries too. */
    bindWithSyms(u) {
      this.bind(u);
      gl.uniform2f(u.uDomCenter, domCenter[0], domCenter[1]);
      gl.uniform1i(u.uSymCount, symCount);
      gl.uniform4fv(u.uSymM, symM);
      gl.uniform2fv(u.uSymT, symT);
      gl.uniform4fv(u.uSymA, symA);
    },
    /** What reads the piece's own ink (inkRes by inkRes) at a place of the window, whose corner is at x, y and whose side is `side`. */
    bindForInk(u, inkRes, x, y, side) {
      gl.uniform4f(u.uInv, inv[0], inv[1], inv[2], inv[3]);
      gl.uniform1f(u.uParentRes, inkRes);
      gl.uniform1i(u.uDomainType, kind);
      gl.uniform2f(u.uRosette, rosette[0], rosette[1]);
      if (kind !== 2) return;
      // (all of a rosette's petals are carried as one where the window has them whole: onePetal, fluid-flat-zoom-shaders.js. The turns stand before the mirrors in the list: rosetteSyms, fluid-domain-flat.js)
      const lo = (0.5 - rosette[0]) / inv[0], hi = (0.5 + rosette[0]) / inv[0];
      gl.uniform1i(u.uTurns, Math.max(x, y) <= lo && Math.min(x, y) + side >= hi ? turns : 1);
      gl.uniform4fv(u.uSymM, symM);
    },
    /** The steps of the cell that bring a place of the plane near to where that lies. A strip and a rosette stay where they are. */
    stepsTo(x, y) {
      if (kind !== 0) return [0, 0];
      const i = Math.round(inv[0] * x + inv[1] * y), j = Math.round(inv[2] * x + inv[3] * y);
      return [i * e1[0] + j * e2[0], i * e1[1] + j * e2[1]];
    },
    /** How many cells of a picture of it, `sides` = [along, up], a pixel of the window goes that is `per` long on the plane. */
    bindGrid(u, [along, up], per) { gl.uniform4f(u.uGrid, along * per * inv[0], along * per * inv[1], up * per * inv[2], up * per * inv[3]); },
  };
}

/**
 * Create the lazily-allocated nested fine-scale Euclidean wallpaper zoom solver. `making`: how its programs are made, and the
 * vertex array and meters it shares (fluid-zoom-runtime.js: staggered, mayBegin, firstDraws; emptyVao, perf).
 */
export function createFluidZoomGL(gl, { velFmt, dyeFmt, scalarFmt, dev = deviceView(), dyeRes = null, multiscale = true, ...making } = {}) {
  // (the window's view of the device: the one it is handed (src/fluid-gl-children.js hands the view of the engine's
  // detector's two flags), and a desk's where none is handed. Its sizes are flatZoomBase of src/plan-fluid-parts.js, the
  // old lines word for word)
  const { SIM_RES, DYE_RES, PRESSURE_ITERS } = flatZoomBase(dev, { dyeRes }, {});

  const progs = {};
  const splats = createZoomInk(gl, { tiles: ZOOM_INK, passes: [ZOOM_SPLAT_VEL_FS, ZOOM_SPLAT_DYE_FS] });

  const rt = createZoomRuntime(gl, {
    ...making,
    label: 'fluid-zoom-gl',
    coreFsList: zoomPasses(ZOOM_PASSES, multiscale),
    simRes: SIM_RES,
    dyeRes: DYE_RES,
    velFmt,
    dyeFmt,
    scalarFmt,
    multiscale,
    splatBudget: 2,
    queueSplatEarly: true,
    onAssignCore: (made) => Object.assign(progs, made),
    ...splats.list,
  });
  splats.setRuntime(rt);
  const film = createZoomFilm(gl, rt, ZOOM_TURN_SHOW_FS);

  const { st, stands, pollReady, sideFor, methods } = createZoomState(rt, { simRes: SIM_RES, dyeRes: DYE_RES, minDwellS: MIN_DWELL_S, activeCutoff: 0.005, film });
  const cell = createFlatCell(gl);
  // (where the window lies on the plane: the corner of its square, and its side)
  let originX = 0;
  let originY = 0;
  let span = 0;
  let suppressedByMotion = false;
  let sinceInk = 0;   // (for how long the dye was carried since ink was last laid into it: a stream's ink asks, zStreamCut)
  const splatUvrBuf = new Float32Array(MAX_SPLATS * 4), splatInkBuf = new Float32Array(MAX_SPLATS * 4);  // (where each blows, with its radius and the ink's; and where its ink is laid, how many times as fast, and that radius)
  const splatVelBuf = new Float32Array(MAX_SPLATS * 2);
  const splatColHBuf = new Float32Array(MAX_SPLATS * 4), splatLongBuf = new Float32Array(MAX_SPLATS * 2);   // (by what each nozzle is longer than wide: inkLongs, jet-packets.js)
  let inkRate = 1;    // (how many times as fast the streams of the queue at hand are laid: streamInkRate)
  const anchorRateNow = () => (st.multiscale ? ANCHOR_RATE : ONE_SCALE.anchorRate);
  const parentCrispNow = () => (st.multiscale ? PARENT_CRISP : ONE_SCALE.parentCrisp);

  // (told less whole steps of the cell: the programs ask only where in that a place lies, and by the infinity of Riemann's sphere, as far out
  //  on the plane as a deep zoom goes, a float has no digits left for it)
  function bindWindow(u) {
    const [x, y] = cell.stepsTo(originX, originY);
    gl.uniform2f(u.uOrigin, originX - x, originY - y);
    gl.uniform1f(u.uSpan, span);
  }

  /** The window of the tiles' ink: where it lies on the plane, and the cell. */
  function setInkWindow(u) {
    bindWindow(u);
    cell.bind(u);
    bindStreamInk(gl, u, rt.getFbos().vel.read, 0, sinceInk, inkRate);
  }

  // What a filling starts from: the window's own picture, so many texels of the flow's grid on; or, `fresh`, the piece's, and
  // where the window's square changed size, first the picture it had at that size (prev).
  const from = { fresh: false, shiftX: 0, shiftY: 0, prev: false, prevX: 0, prevY: 0, prevSpan: 0 };
  const piece = Object.freeze({ fresh: true, shiftX: 0, shiftY: 0, prev: false, prevX: 0, prevY: 0, prevSpan: 0 });

  /** Fill a picture of the window, `size` by `size`, from what it held and from the piece's. `plain`: with none of the fine eddies. */
  function fillWindow(targetDbl, parentTex, size, isVel, parentRes, start, simTime, plain) {
    const { prog, u } = progs.shiftInitP, per = size / SIM_RES;
    gl.useProgram(prog);
    gl.uniform1i(u.uSelf, targetDbl.read.attach(0));
    gl.uniform1i(u.uParent, parentTex.attach(1));
    gl.uniform1i(u.uPrevTex, targetDbl.read.attach(2));
    rt.setUniform2i(u.uSize, size, size);
    rt.setUniform2i(u.uShiftTexels, start.shiftX * per, start.shiftY * per);
    gl.uniform1i(u.uForceInit, start.fresh ? 1 : 0);
    gl.uniform1i(u.uIsVel, isVel ? 1 : 0);
    gl.uniform1f(u.uParentRes, parentRes);
    bindWindow(u);
    gl.uniform1i(u.uHasPrevChild, !start.prev ? 0 : st.isRest ? 2 : 1);
    const [x, y] = cell.stepsTo(originX, originY);
    gl.uniform2f(u.uPrevOrigin, start.prevX - x, start.prevY - y);
    gl.uniform1f(u.uPrevSpan, start.prevSpan);
    const cs = smoothCurlScale(st.blendAlpha);
    bindZoomShiftExtras(gl, u, st, {
      isVel, velBoxPx: ONE_SCALE.velBox, parentWidth: (parentTex && (parentTex.w || parentTex.width || parentTex.size)) || 0, parentCrisp: parentCrispNow(),
      simRes: SIM_RES, plain, curlScale: cs, cascadeCurlScale: cs, simTime,
    });
    cell.bindWithSyms(u);
    rt.blit(targetDbl.write.fbo, size);
    targetDbl.swap();
  }

  /** How much finer than the piece's ink, parentRes texels to its longer side, the window's is where its side is `side`. */
  function gainOf(domain, parentRes, side) {
    const parentDyeDx = Math.max(Math.hypot(domain.e1[0], domain.e1[1]), Math.hypot(domain.e2[0], domain.e2[1])) / Math.max(64, parentRes);
    return parentDyeDx / Math.max(1e-7, side / DYE_RES);
  }

  /** Whether the window opens, stays, fades or is shut: by its gain, and once it is open by the zoom besides. */
  function askGate(domain, sameDomain, gain, zoom, dt, forceFadeOut) {
    return evaluateSyncGate(st, {
      sameOrFamily: sameDomain,
      wantEnter: !forceFadeOut && gain >= ENTER_GAIN,
      wantStay: !forceFadeOut && (gain >= 0.88 || (zoom > 1.05 && gain >= 0.82) || (st.stateAge < MIN_DWELL_S && gain >= 0.72)),
      strongOverride: !forceFadeOut && gain >= 1.45,
      sameDomainKey: st.domainKey === domain.key,
      dt, tau: BLEND_TAU, minDwellS: MIN_DWELL_S, targetThreshold: 0.001, fadeCutoff: 0.005, fadeCompareInclusive: false, clearValidOnFadeOut: false,
    });
  }

  function packSplat(slot, pkt) {
    const uv = pkt.uv || [0.5, 0.5];
    const v = pkt.v || [0, 0];
    const col = pkt.color || [0.3, 0.85, 0.8];
    const r = pkt.radius || 0.14;
    const push = !pkt.inkOnly;
    const o4 = slot * 4;
    const o2 = slot * 2;
    splatUvrBuf[o4] = uv[0]; splatUvrBuf[o4 + 1] = uv[1];
    splatUvrBuf[o4 + 2] = r; splatUvrBuf[o4 + 3] = pkt.dyeRadius || r;
    splatInkBuf.set(pkt.inkUv || uv, o4); splatInkBuf[o4 + 2] = pkt.inkRate || 1; splatInkBuf[o4 + 3] = pkt.dyeRadius || r;
    splatVelBuf[o2] = push ? v[0] : 0; splatVelBuf[o2 + 1] = push ? v[1] : 0;
    splatColHBuf[o4] = col[0]; splatColHBuf[o4 + 1] = col[1]; splatColHBuf[o4 + 2] = col[2];
    splatColHBuf[o4 + 3] = encodeSplatGain(pkt, push);
    splatLongBuf[o2] = pkt.inkLong?.[0] || 0; splatLongBuf[o2 + 1] = pkt.inkLong?.[1] || 0;
    return push;
  }

  /** The splats packed so far, laid into one picture of the window: its flow or its ink, as `bindOwn` tells the program. */
  function laySplats({ prog, u }, target, size, count, places, bindOwn) {
    gl.useProgram(prog);
    gl.uniform1i(u.uTarget, target.read.attach(0));
    rt.setUniform2i(u.uSize, size, size);
    bindWindow(u);
    cell.bindWithSyms(u);
    gl.uniform1i(u.uSplatCount, count);
    gl.uniform4fv(u.uSplatUVR, places);
    bindOwn(u);
    rt.blit(target.write.fbo, size);
    target.swap();
  }
  const bindSplatFlow = (u) => gl.uniform2fv(u.uSplatVel, splatVelBuf);
  const bindSplatInk = (u) => {
    gl.uniform4fv(u.uSplatColH, splatColHBuf);
    tellLongs(gl, u, splatLongBuf, MAX_SPLATS, 2);
    bindStreamInk(gl, u, rt.getFbos().vel.read, 1, sinceInk, inkRate);
  };

  const baseMethods = methods(() => { span = 0; suppressedByMotion = false; sinceInk = 0; film.off(); });
  return {
    ...baseMethods,
    isSplatReady: splats.ready,
    rect: () => ({ originX, originY, span, invSpan: span > 0 ? 1 / span : 0 }),
    /** Whether the window would open over ink of parentRes texels, asked before it is made. */
    wouldOpen: (domain, wantSpan, parentRes) => gainOf(domain, parentRes, snapZoomWindow(0, 0, wantSpan, SIM_RES).span) >= ENTER_GAIN,

    /**
     * Before a frame is drawn: the window's ink with the film in it (shownTex), where a film is shown. `layers`: the
     * engine's (fluid-turn-gl.js, layers()), or null where none is shown; `warm`: a film may come, so the program is
     * begun. Gives whether the picture was made.
     */
    showFilm(layers, simTime = 0, warm = false) {
      film.off();
      if (warm || layers) film.warm();
      if (!layers || !stands() || !(span > 0)) return false;
      const { dye } = rt.getFbos(), size = rt.getDyeSize();
      if (!dye) return false;
      st.isMoved = false;
      return film.show(dye.read, size[0], size[1], (u) => {
        bindFilm(gl, rt, u, layers, layers.blown, layers.caught, 1);
        bindWindow(u);
        cell.bind(u);
        cell.bindGrid(u, layers.cells, span / DYE_RES);
      });
    },
    /** The ink the window shows: its own, or the picture with the film in it where showFilm made one for this frame. */
    shownTex: () => film.tex(baseMethods.dyeTex()),
    /** That picture is its own ink from now on. */
    filmIntoInk(piece) { if (st.isOld) this.renewInk(piece); else film.intoInk(); },
    /** Its own ink is seen again, or read, after it has rested (st.unseen): it is what the last frame showed here, or where that lies elsewhere by now it begins from the piece's, as that of a window that opens; its flow is the piece's as ever. */
    renewInk({ parentVelTex, parentDyeTex, parentDyeRes, simTime = 0 }) {
      if (!st.isOld || !stands() || !rt.isReady() || !(span > 0)) return;
      const { vel, dye } = rt.getFbos(), isShown = !st.isMoved && film.intoInk();
      st.isOld = false;
      rt.setPassState();
      fillWindow(vel, parentVelTex, SIM_RES, true, parentDyeRes, piece, simTime, true);
      if (!isShown) fillWindow(dye, parentDyeTex, DYE_RES, false, parentDyeRes, piece, simTime, true);
    },

    applySplatBatch(queue, opts = null) {
      if (!stands() || st.unseen || !Array.isArray(queue) || queue.length === 0) return false;
      inkRate = streamInkRate(queue);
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
      const withInk = !(opts && opts.velOnly);
      let didAny = false;
      let count = 0;
      let hasPush = false;
      const flushChunk = () => {
        if (hasPush && st.multiscale) laySplats(splatVelP, vel, SIM_RES, count, splatUvrBuf, bindSplatFlow);
        if (withInk) laySplats(splatDyeP, dye, DYE_RES, count, splatInkBuf, bindSplatInk);
        didAny = true;
        count = 0;
        hasPush = false;
      };
      for (let i = 0; i < queue.length; i++) {
        const pkt = queue[i];
        if (!pkt || pkt.kind !== 'E') continue;
        if (count >= MAX_SPLATS) flushChunk();
        if (packSplat(count, pkt)) hasPush = true;
        count++;
      }
      if (count > 0) flushChunk();
      if (didAny && withInk) sinceInk = 0;
      return didAny;
    },

    // (`inkPart`: what the piece's ink has of its side on a softer picture, plan-late.js, SOFTER. The window goes by how fine the whole one's is: over the coarser ink of the last step it opened where the whole picture has none, and the step that was to spare a late card cost it another fluid)
    // (`view`: the frame that asks, by which a zoom is told from its rest, and `needSpan` gives the span that has all of the pane, where the one asked for has not: fluid-zoom-core.js, createSide)
    syncWindow(domain, { camX, camY, wantSpan, needSpan = null, zoom = 1, view = null, dt = 0, parentVelTex, parentDyeTex, parentDyeRes, inkPart = 1, simTime = 0, forceFadeOut = false, suppress = false }) {
      suppressedByMotion = false;
      if (!domain || domain.kind !== 'E') { baseMethods.invalidate(); return false; }
      if (!pollReady()) { st.active = false; st.blendAlpha = 0; st.targetBlend = 0; return false; }
      const sameDomain = st.valid && st.domainKey === domain.key;
      if (suppress && sameDomain && st.active && !forceFadeOut) {
        suppressedByMotion = true;
        return true;
      }
      // (for how long it has been shut is counted as in the other two windows, for one that has just gone waits a little before it comes back: evaluateSyncGate. Until Thu 31 Dec 2026 that time stood still, and once a window of the plane had gone the next came only where it was half as fine again as the piece's ink)
      if (!st.active) st.stateAge = Math.min(10, st.stateAge + dt);
      // (one that is shut holds no side: until Thu 31 Dec 2026 the next one began with that of the last, and on an iPad, where by that side it was no finer than the piece's ink, none came: 442 brought to eight times had 4.5 px of the screen to a texel of ink, and as a link opens it 2.7)
      // (at a rest it is no wider for the ends of the pane than so that it is shown whole, with 1.6 times the piece's texels: targetBlend below)
      const isOpen = sameDomain && st.active, own = parentDyeRes / inkPart, need = needSpan && (() => Math.max(wantSpan, Math.min(needSpan(), gainOf(domain, own, 1) / 1.6)));
      const snapped = squareAbout(camX, camY, sideFor(snapSpan, wantSpan, isOpen ? span : 0, view, need), SIM_RES);
      const gain = gainOf(domain, own, snapped.span);
      const gate = askGate(domain, sameDomain, gain, zoom, dt, forceFadeOut);
      if (gate !== 'active') return gate === 'fading';

      // (one that opens begins with the piece's ink, which is what the picture shows. Its own stood still for as long as it was shut)
      const prevSpan = span, octaveChanged = isOpen && Math.abs(snapped.span - prevSpan) > 1e-7;
      const slid = isOpen && !octaveChanged;
      from.shiftX = slid ? Math.round((snapped.originX - originX) / snapped.simDx) : 0;
      from.shiftY = slid ? Math.round((snapped.originY - originY) / snapped.simDx) : 0;
      from.fresh = !slid || Math.abs(from.shiftX) >= SIM_RES || Math.abs(from.shiftY) >= SIM_RES || (st.isOld && !st.unseen);     // (or its ink rested while it was shut)
      from.prev = octaveChanged && !st.isOld;
      from.prevX = octaveChanged ? originX : 0; from.prevY = octaveChanged ? originY : 0; from.prevSpan = octaveChanged ? prevSpan : 0;

      if (!sameDomain) {
        cell.load(domain);
        st.blendAlpha = 0; st.detailTimer = 0; st.stateAge = 0;
        st.pendingTransition = { kind: 'init', prevSpan: st.valid ? prevSpan : 0, newSpan: snapped.span, abrupt: false };
      } else {
        if (!st.active || st.targetBlend <= 0.001) st.stateAge = 0;
        if (octaveChanged) {
          if (st.multiscale && !st.isRest) st.detailTimer = Math.min(st.detailTimer, DETAIL_TAU_S * 0.25);
          st.pendingTransition = { kind: 'octave', prevSpan, newSpan: snapped.span, abrupt: false };
        }
      }
      st.targetBlend = Math.max(0.25, Math.min(1, (gain - 0.96) / 0.64));
      advanceBlend(st, dt, BLEND_TAU, 0.001);
      st.domainKey = domain.key; originX = snapped.originX; originY = snapped.originY; span = snapped.span; st.active = true;

      if (from.fresh || from.shiftX !== 0 || from.shiftY !== 0) {
        const { vel, dye } = rt.getFbos();
        finishZoomReproject(
          rt, st, SIM_RES, false, from.fresh,
          () => fillWindow(vel, parentVelTex, SIM_RES, true, parentDyeRes, from, simTime, octaveChanged),
          () => fillWindow(dye, parentDyeTex, DYE_RES, false, parentDyeRes, from, simTime, octaveChanged),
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
      if (!stands() || !(span > 0) || suppressedByMotion) return false;
      const ps = prepareZoomStep(st, {
        dt, clampDt: false, velFade, dyeFade, curlStrength, viscosity,
        simRes: SIM_RES, blendTau: BLEND_TAU, targetThreshold: 0.001,
        maxPressureIters: PRESSURE_ITERS, pressureIters, fadeAlphaCut: 0.005, fadeInclusive: false,
      });
      if (!ps) { st.blendAlpha = 0; st.active = false; return false; }
      // (as if it had been laid and carried in this step: a stream that is laid next asks for how long that was)
      if (st.unseen) { st.isOld = true; sinceInk = dt; return true; }
      gl.bindVertexArray(rt.vao);
      const { iters, vt, velDissip, dyeDissip } = ps;
      const invSpan = 1 / span;
      const lockFrac = lockFactorNow(st.detailTimer);
      const anchorRate = anchorRateNow();
      const parentCrisp = parentCrispNow();
      const { vel } = rt.getFbos();

      sinceInk += dt;
      runZoomPdeStep({
        gl, rt, progs, simW: SIM_RES, simH: SIM_RES, dyeW: DYE_RES, dyeH: DYE_RES, iters, dt, velDissip, dyeDissip,
        curlScale: smoothCurlScale(st.blendAlpha), vt,
        velLock: Math.min(0.85, (3.4 + 14.0 * lockFrac) * dt),
        dyeLock: Math.min(0.78, (anchorRate + 12.0 * lockFrac) * dt),
        anchorRate, seepRate: st.seepRate, seepCap: st.seepCap, simTime, dyeAdvect, multiscale: st.multiscale, useOneScaleVel: true,
        onOneScaleVel: () => fillWindow(vel, parentVelTex, SIM_RES, true, parentDyeRes, piece, simTime, true),
        bindExtent: (u) => setUniform1fIf(gl, u.uInvSpan, invSpan),
        bindVorticityExtra: (u) => {
          gl.uniform1i(u.uParentVel, parentVelTex.attach(3));
          bindWindow(u);
          cell.bindWithSyms(u);
        },
        bindPressureSize: (u, w, h) => { rt.setUniform2i(u.uSize, w, h); },
        bindDyeAdvectExtra: (u, anchored) => {
          gl.uniform1i(u.uParentDye, parentDyeTex.attach(2));
          bindWindow(u);
          cell.bindForInk(u, parentDyeRes, originX, originY, span);
          if (anchored) setUniform1fIf(gl, u.uParentCrisp, parentCrisp);
        },
        bindDyeMacCormackExtra: (u) => {
          gl.uniform1i(u.uParentDye, parentDyeTex.attach(3));
          rt.setUniform2i(u.uSize, DYE_RES, DYE_RES);
          bindWindow(u);
          cell.bindForInk(u, parentDyeRes, originX, originY, span);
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
