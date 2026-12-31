// fluid-gl-domain.js — the piece of surface the engine shows: the sizes of the grids it wants, its uniforms, and the change from one
// piece to another, with the fluid kept where the two are one surface's.

import { flag } from './flags.js';
import * as fluidPlan from './plan-fluid.js';
import { inkPitchH } from './fluid-ppt.js';
import { inkSide } from './plan-late.js';
import { inkAfterWorn } from './plan-surface.js';
import { jetVelocityRes } from './jet-velocity-grid.js';
import { cutRemap, unimodularLatticeRemap, tcLatticeRemap, shapeOfKey } from './fluid-domain.js';
import { ROSETTE_INK_OUT } from './fluid-sparks-gl.js';
import { DEFAULT_E_SYMS } from './fluid-gl-programs.js';
import { bindInks } from './fluid-display-uniforms.js';
import { copiesOnGrid, sheetsOf, specksBetween } from './tc-inks.js';
import { acrossOf, rowsOf } from './fluid-sheets.js';
import { sheetSide } from './plan-sheets.js';
import { fieldsNow, uploadWalls, bakeFold, runRemap, runRemapE, runSyncVel, runSyncDye } from './fluid-gl-fold.js';

/** The box of the disc (or of the torus) that the grids lie on: its centre and its half-widths. */
export function domainBox(domain) {
  if (!domain) return { cx: 0, cy: 0, hx: 0.96, hy: 0.96 };
  const r = domain.rBox || 0.96;
  const dc = domain.domCenter;
  const dh = domain.domHalf;
  return { cx: dc ? dc[0] : 0, cy: dc ? dc[1] : 0, hx: dh ? dh[0] : r, hy: dh ? dh[1] : r };
}

/** 0: a piece of the hyperbolic plane, 1: a flat one. */
const modeOfDomain = (domain) => (domain && domain.kind === 'E' ? 1 : 0);

export function installDomain(ctx) {
  // ---- the grids it wants

  // (src/plan-fluid.js, `gridDisplayFilter`: handed the flag's and the knob's values, and the view of the GL context's
  // class beside the engine's; the knob is read at every call, as reading it does nothing; the record is kept)
  const filterS = { perfGovernor: undefined, stepRate: undefined, displayFilterKnob: undefined, devGl: null };
  const adaptiveGridDisplayFilter = (stepRate) => {
    filterS.perfGovernor = flag('perf.governor'); filterS.stepRate = stepRate;
    filterS.displayFilterKnob = ctx.readKnob('fluid.displayFilter'); filterS.devGl = ctx.devGl;
    return fluidPlan.gridDisplayFilter(ctx.dev, filterS);
  };

  /** What a grid of `res` cells a side comes to where the piece has sheets, which share the card (plan-sheets.js). */
  const shared = (domain, what, res) => (sheetsOf(domain) ? sheetSide(ctx.dev, what, sheetsOf(domain), res) : res);

  /** The larger half-width of a piece of several copies ("Time + Color") that is not too many-sided for a finer grid; 0 for the others. */
  const tcReach = (domain) => (domain && domain.kind === 'H' && copiesOnGrid(domain) >= 2 && (!Array.isArray(domain.walls) || domain.walls.length < 12)
    ? (domain.domHalf ? Math.max(domain.domHalf[0], domain.domHalf[1]) : Math.max(ctx.domHx, ctx.domHy))
    : 0);

  // (the flow grid the engine wants: src/plan-fluid.js, `simRes`, handed the knob's step rate and the filter as read
  // here, and what its rules read of the engine; the record is kept)
  const simS = {
    domain: null, chart: 'disc', BASE_SIM_RES: ctx.BASE_SIM_RES, domHx: 0, domHy: 0, displayFilter: undefined, stepRate: undefined,
    tier: 0, lastCanvasW: 0, lastCanvasH: 0,
  };
  /**
   * The picture's two sides for the rules that go by how many pixels it has: as many as the whole one, where a late card has it softer (fluid-gl-frame.js, sizePicture). And one that is as long and as high as what a closed figure reads of it counts as the square
   * that it is as large as: by its shorter side a flat figure and a round one had the coarser grids of a small window.
   */
  const sidesFor = (w = ctx.lastCanvasW / ctx.softer.size, h = ctx.lastCanvasH / ctx.softer.size) => { const side = Math.sqrt(w * h); return ctx.isLaid ? [side, side] : [w, h]; };
  const wantAdaptiveSimRes = (domain, chart = 'disc') => {
    const stepRate = ctx.readKnob('fluid.stepRate');
    const displayFilter = adaptiveGridDisplayFilter(stepRate);
    // (a piece about another place, fluid-domain.js, pieceAbout, has the flow grid of the surface's own: the flow that goes over to it is no coarser there)
    simS.domain = domain?.own ?? domain; simS.chart = chart; simS.domHx = ctx.domHx; simS.domHy = ctx.domHy;
    simS.displayFilter = displayFilter; simS.stepRate = stepRate; simS.tier = ctx.lastRenderTier;
    [simS.lastCanvasW, simS.lastCanvasH] = sidesFor();
    const base = fluidPlan.simRes(ctx.dev, simS);
    const fine = displayFilter !== 'bilinear' && stepRate !== 2 && !ctx.dev.isPhone && ctx.lastRenderTier <= 1;
    const simTarget = fine && tcReach(domain) >= 0.44 ? Math.max(base, 224) : base;
    const res = shared(domain, 'flow', jetVelocityRes(ctx.dev, simS, ctx.jetGrid, simTarget));
    ctx.jetRadius = res > simTarget ? ctx.jetGrid.radius : 0;
    return res;
  };

  // (the ink grid the engine wants: src/plan-fluid.js, `dyeRes`, handed the knob's step rate and the filter as read
  // here, the arrow's parameters, what its rules read of the engine, and the GL renderer's test, read at every call
  // as reading it does nothing; the record is kept)
  const dyeS = {
    domain: null, chart: 'disc', zoom: 1, tier: 0, dyeOnlyNow: false, DYE_RES_FLAT: ctx.DYE_RES_FLAT, DYE_RES: 0, domHx: 0, domHy: 0,
    displayFilter: undefined, stepRate: undefined, lastCanvasW: 0, lastCanvasH: 0, powerVrD: false, inkPitch: 0,
  };
  const wantAdaptiveDyeRes = (domain, ...how) => shared(domain, 'ink', inkSide(wantDyeOf(domain, ...how), ctx.softer.ink));
  /** The same for a picture that is not softer. */
  const wholeDyeRes = (domain, ...how) => shared(domain, 'ink', wantDyeOf(domain, ...how));
  // (and no fewer than the closed figure asks for that wears a hyperbolic piece: plan-surface.js, coatInk)
  const wantDyeOf = (domain, ...how) => Math.max(shownDyeOf(domain, ...how), domain?.kind === 'H' ? ctx.worn : 0);
  const shownDyeOf = (domain, chart = 'disc', zoom = 1, tier = ctx.lastRenderTier, dyeOnlyNow = ctx.dyeOnly, lastCanvasW = ctx.lastCanvasW / ctx.softer.size, lastCanvasH = ctx.lastCanvasH / ctx.softer.size) => {
    const { isPhone, isTouch } = ctx.dev, { domHx, domHy } = ctx;
    const stepRate = ctx.readKnob('fluid.stepRate');
    const displayFilter = adaptiveGridDisplayFilter(stepRate);
    dyeS.domain = domain?.own ?? domain; dyeS.chart = chart; dyeS.zoom = zoom; dyeS.tier = tier; dyeS.dyeOnlyNow = dyeOnlyNow;
    dyeS.DYE_RES = ctx.DYE_RES / ctx.inkPart; dyeS.domHx = domHx; dyeS.domHy = domHy; dyeS.displayFilter = displayFilter; dyeS.stepRate = stepRate;
    [dyeS.lastCanvasW, dyeS.lastCanvasH] = sidesFor(lastCanvasW, lastCanvasH); dyeS.powerVrD = ctx.isPowerVrD;
    dyeS.inkPitch = domain?.kind === 'H' ? inkPitchH(chart, lastCanvasW, lastCanvasH, zoom, Math.max(domHx, domHy), ctx.DYE_RES_FLAT) : 0;
    const res = fluidPlan.dyeRes(ctx.dev, dyeS);
    if (domain && domain.kind === 'H' && !dyeOnlyNow && displayFilter !== 'bilinear' && stepRate !== 2 && tier <= 1) {
      if (chart === 'uhp') {
        if (isPhone) return Math.max(512, res);
        if (isTouch && Math.min(lastCanvasW, lastCanvasH) >= 950 && Math.max(domHx, domHy) >= 0.55) return Math.max(1024, res);
      }
      if (!isPhone && tcReach(domain) >= 0.55) return Math.max(1024, res);
    }
    return res;
  };

  /** The picture's size before there is a picture: the canvas's under it. */
  function seedCanvasDimsFromOverlay() {
    const { overlayCanvas } = ctx;
    if (ctx.lastCanvasW > 2 && ctx.lastCanvasH > 2) return;
    let w = Number(overlayCanvas.width) || 0, h = Number(overlayCanvas.height) || 0;
    if (!(w > 2 && h > 2)) {
      const dprGuess = (typeof window !== 'undefined' && Number(window.devicePixelRatio) > 0)
        ? Math.min(2, Number(window.devicePixelRatio))
        : 1;
      w = Math.round((Number(overlayCanvas.clientWidth) || 0) * dprGuess);
      h = Math.round((Number(overlayCanvas.clientHeight) || 0) * dprGuess);
      if (!(w > 2 && h > 2)) return;
    }
    ctx.lastCanvasW = w;
    ctx.lastCanvasH = h;
  }

  // ---- its uniforms

  const symMBuf = new Float32Array(12 * 4);
  const symTBuf = new Float32Array(12 * 2);
  const symABuf = new Float32Array(12 * 4);

  /** What a pass asks of the piece: the uniforms that its program has. (A half side is told as that of the whole picture: fluid-sheets.js.) */
  function setDomainModeUniforms(u, skipSymUpload = false) {
    const { gl, currentDomain, veil, across } = ctx;
    const mode = modeOfDomain(currentDomain), isE = mode === 1;
    if (u.uMode != null) gl.uniform1i(u.uMode, mode);
    if (u.uDomCenter != null) gl.uniform2f(u.uDomCenter, ctx.domCx, ctx.domCy);
    if (u.uDomHalf != null) gl.uniform2f(u.uDomHalf, across * ctx.domHx, across * ctx.domHy);
    if (u.uHasFunnel != null) {
      const flares = !isE && currentDomain && currentDomain.hasFunnel, veiled = flares && veil.on();
      gl.uniform1i(u.uHasFunnel, veiled ? 2 : flares ? 1 : 0);
      // (units 0 to 3 are the pass's own)
      if (u.uVeil != null) gl.uniform1i(u.uVeil, veiled ? veil.attach(gl, 4) : 0);
    }
    if (u.uMsCascade != null) gl.uniform1f(u.uMsCascade, ctx.multiscale ? 1.0 : 0.0);
    if (u.uColorSym != null || u.uSheets != null) {
      bindInks(gl, u, (!isE && currentDomain && currentDomain.colorSym) || null, null);
    }
    if (u.uRosette != null) {
      const ro = isE && currentDomain.rosette ? currentDomain.rosette : null;
      gl.uniform3f(u.uRosette, ro ? 0.5 * ro.rim : 0, ro ? 0.5 * ro.fade : 0, ro ? ROSETTE_INK_OUT : 0);
    }
    if (isE) setTorusUniforms(gl, u, currentDomain, skipSymUpload);
  }

  function setTorusUniforms(gl, u, { e1, e2, inv, Ginv, frieze, stripHalf, syms: own }, skipSymUpload) {
    if (u.uE1 != null) gl.uniform2f(u.uE1, e1[0], e1[1]);
    if (u.uE2 != null) gl.uniform2f(u.uE2, e2[0], e2[1]);
    if (u.uInv != null) gl.uniform4f(u.uInv, inv[0], inv[1], inv[2], inv[3]);
    if (u.uGinv != null) gl.uniform3f(u.uGinv, Ginv[0], Ginv[1], Ginv[2]);
    if (u.uFrieze != null) gl.uniform1i(u.uFrieze, frieze ? 1 : 0);
    if (u.uStripHalf != null) gl.uniform1f(u.uStripHalf, stripHalf || 0);
    const syms = Array.isArray(own) && own.length > 0 ? own : DEFAULT_E_SYMS;
    const symCount = Math.min(12, syms.length);
    if (u.uSymCount != null) gl.uniform1i(u.uSymCount, symCount);
    if (skipSymUpload || (u.uSymM == null && u.uSymT == null && u.uSymA == null)) return;
    symMBuf.fill(0); symTBuf.fill(0); symABuf.fill(0);
    for (let k = 0; k < symCount; k++) {
      const s = syms[k], o4 = k * 4, o2 = k * 2;
      symMBuf[o4] = s.M[0]; symMBuf[o4 + 1] = s.M[1]; symMBuf[o4 + 2] = s.M[2]; symMBuf[o4 + 3] = s.M[3];
      symTBuf[o2] = s.t[0]; symTBuf[o2 + 1] = s.t[1];
      symABuf[o4] = s.A[0]; symABuf[o4 + 1] = s.A[1]; symABuf[o4 + 2] = s.A[2]; symABuf[o4 + 3] = s.A[3];
    }
    if (u.uSymM != null) gl.uniform4fv(u.uSymM, symMBuf);
    if (u.uSymT != null) gl.uniform2fv(u.uSymT, symTBuf);
    if (u.uSymA != null) gl.uniform4fv(u.uSymA, symABuf);
  }

  // ---- another piece

  const setBox = (box) => { ctx.domCx = box.cx; ctx.domCy = box.cy; ctx.domHx = box.hx; ctx.domHy = box.hy; };
  function take(domain) {
    ctx.currentDomain = domain;
    setBox(domainBox(domain));
  }
  function resetSplatQueues() { ctx.splatQueue.length = 0; }
  function clearLastViews() {
    ctx.lastViewH = null;
    ctx.lastViewS = null;
    ctx.lastViewE = null;
  }

  /** Two pieces of one surface in one shape that lie about two places (fluid-domain.js, pieceAbout). Over one motion each place of the one lies on the same place of the other, and what is on it with it. */
  const isMovedTo = (a, b) => !!(a.own || b.own) && !a.tc && !b.tc && shapeOfKey(a.key) === shapeOfKey(b.key);

  /**
   * The grids for the piece `domain`, sized by its own box and not by that of the piece there still is. Null while they, or its programs, are not there; else `before`, the pictures there were, where the new piece's are laid out another way
   * (fluid-gl-grids.js, layOut), or have another size and the piece `isMoved`: read first into a grid of that size and then again into the piece the ink was softer by each.
   * (And the piece that the surface goes back to has the ink of a figure for as long as a frame leaves it that: plan-surface.js, inkAfterWorn)
   */
  function fitGrids(domain, preserve, isMoved) {
    seedCanvasDimsFromOverlay();
    if (domain.kind !== 'H') ctx.worn = 0;
    const was = { cx: ctx.domCx, cy: ctx.domCy, hx: ctx.domHx, hy: ctx.domHy };
    setBox(domainBox(domain));
    const wantSimRes = wantAdaptiveSimRes(domain, ctx.lastRenderChart);
    const least = wantAdaptiveDyeRes(domain, ctx.lastRenderChart, ctx.lastRenderZoom), wantDyeRes = isMoved && ctx.worn < 2 && ctx.wornRes === ctx.DYE_RES ? inkAfterWorn(least, ctx.DYE_RES, 0, ctx.lastRenderTier) : least;
    ctx.inkPart = ctx.softer.ink;
    const sheets = sheetsOf(domain);
    if (!ctx.resources2DReady) {
      ctx.SIM_RES = wantSimRes;
      ctx.DYE_RES = wantDyeRes;
      ctx.wornRes = ctx.worn > 0 ? wantDyeRes : 0;
      ctx.across = acrossOf(sheets);
      ctx.down = rowsOf(sheets);
    }
    setBox(was);
    if (!ctx.ensure2DResources(domain.kind, domain) || !ctx.ensureKindProgramsAsync(domain.kind, domain)) return null;
    ctx.stageCorePending(domain.kind);
    const before = ctx.layOut(sheets, wantSimRes, wantDyeRes, preserve && domain.kind === 'H');
    if (before) return { before };
    const were = isMoved && (wantSimRes !== ctx.SIM_RES || wantDyeRes !== ctx.DYE_RES) ? { ...fieldsNow(ctx), letGo() {} } : null;
    ctx.setSimGrid(wantSimRes, preserve);
    ctx.setDyeGrid(wantDyeRes, preserve, ctx.worn > 0 || wantDyeRes > least, !!were);
    return { before: were };
  }

  /** The fluid of the piece that was, made whole on the piece that is; or a clean ground, with starter ink if it is asked for. */
  function openFluid(kept, burst) {
    if (kept) {
      runSyncVel(ctx);
      runSyncDye(ctx);
    } else {
      resetSplatQueues();
      ctx.clearAllFbos();
      if (burst) ctx.burst();
    }
  }

  function openHyperbolic(domain, oldDomain, { kept, slides, isMoved, remapM, remapWays, over, burst, before }) {
    const { gl } = ctx, ways = remapWays || [{ M: remapM }];
    if (slides) ctx.runSlide(oldDomain, domain, ways, over.slide);
    else if (kept) runRemap(ctx, oldDomain, domain, ways, before, isMoved);
    take(domain);
    ctx.setSimWrap(gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE);
    uploadWalls(ctx, domain.walls);
    bakeFold(ctx, domain);
    openFluid(kept, burst);
    if (slides) { ctx.slideRow(oldDomain, domain, over.slide); ctx.sparks.layAgain(); }
    else if (kept) { ctx.sparks.remapH(oldDomain, domain, specksBetween(oldDomain, domain, ways[0]), ctx.mat3Scratch, null, isMoved); if (isMoved) ctx.sparks.layAgain(); }
    if (kept && over) ctx.hypZoomGL?.goesOver(domain, slides ? over : { from: over.from, to: over.to });
    if (Array.isArray(domain.cusps) && domain.cusps.length > 0) {
      const cg = ctx.ensureCuspGL();
      // (a cusp is the same in every shape, and its ink lies on it as it lay)
      if (cg) { cg.setDomain(domain, { preserve: kept, remapM: slides ? null : remapM, box: domainBox(domain) }); ctx.setVp(0, 0); }
    } else if (ctx.cuspGL) {
      ctx.cuspGL.setDomain(null);
    }
  }

  function openFlat(domain, oldDomain, { kept, burst }) {
    const { gl } = ctx;
    take(domain);
    ctx.setSimWrap(gl.REPEAT, domain.frieze ? gl.CLAMP_TO_EDGE : gl.REPEAT);
    bakeFold(ctx, domain);
    // (another torus of the same surface, under "Time + Color": the fields are laid over it as they lie on the
    // surface, not stretched to fit it; and so over that of 2222 after a Cut)
    const cut = kept ? cutRemap(oldDomain, domain) : null, remap = cut || (kept ? tcLatticeRemap(oldDomain, domain) || unimodularLatticeRemap(oldDomain, domain) : null);
    runRemapE(ctx, remap);
    openFluid(kept, burst);
    // (the finer window of a zoom lies in the plane of before. It knows its piece by the key, and some cuts later this is the first one's again: it was shown then as it had been left, with other colours)
    if (cut) ctx.invalidateZooms();
    if (remap) ctx.sparks.layAgain();
  }

  function openSphere(domain, { kept, burst }) {
    take(domain);
    const sg = ctx.ensureSphereGL();
    // (src/plan-fluid.js, `sphereLowTier`: both knobs read and handed in, as reading a knob does nothing)
    const lowTier = fluidPlan.sphereLowTier(ctx.dev, { stepRateKnob: ctx.readKnob('fluid.stepRate'), displayFilterKnob: ctx.readKnob('fluid.displayFilter') });
    if (ctx.asyncCompile) seedCanvasDimsFromOverlay();
    const [wPx, hPx] = sidesFor(), seen = ctx.asyncCompile && ctx.lastCanvasW > 2 ? { chart: ctx.lastRenderChart, wPx, hPx, tier: ctx.lastRenderTier } : null;
    if (sg) sg.setDomain(domain, { preserve: kept, lowTier, seen });
    ctx.setVp(0, 0);
    if (!kept) { resetSplatQueues(); if (burst) ctx.burst(); }
  }

  // (burst: false opens on a clean ground, with no starter ink: the Jets print brings its own)
  // (zoom: how near its first picture stands, if that is known: fluid-gl-compile.js, shortFor)
  // (worn: how many cells of ink a side a closed figure asks of this piece, 0 where none wears it: known here, and not with the next picture, for the ink goes over once. null: as it was)
  function setDomain(domain, { preserve = false, remapM = null, remapWays = null, over = null, burst = true, chart: domainChart, jetGrid = null, zoom = 1, worn = null } = {}) {
    if (!domain) return;
    ctx.zoomToCome = zoom;
    // A sphere or an already compiled geometry can be accepted while a
    // previous batch is still linking. Only the newest request may replay.
    ctx.pendingDomain = null;
    ctx.jetGrid = jetGrid;
    ctx.jetRadius = 0;
    if (domainChart) ctx.lastRenderChart = domainChart;
    const wait = (keep) => {
      ctx.pendingDomain = { domain, opts: { preserve: keep, remapM, remapWays, over, burst, chart: domainChart, jetGrid, zoom, worn } };
      take(domain);
    };
    if (!ctx.ready || ctx.lost) { wait(preserve); return; }
    const { kind } = domain, oldDomain = ctx.currentDomain;
    // (on a ball the ink stays where it is, whatever assignment is on: the same ball by its key without that one's number)
    const kept = !!(preserve && oldDomain && oldDomain.kind === kind && (kind !== 'S' || shapeOfKey(oldDomain.key) === shapeOfKey(domain.key)));
    if (kept && kind !== 'S') ctx.filmIntoInk();
    const isMoved = kept && kind === 'H' && isMovedTo(oldDomain, domain);
    if (worn !== null) ctx.worn = worn > 0 && ctx.windowHasAll ? 1 : worn;
    const fitted = kind === 'S' ? null : fitGrids(domain, kept, isMoved);
    // (the fluid goes back to the surface's own piece: nobody reads the next picture as a closed figure does, blitRows)
    if (isMoved && !domain.own) ctx.isLaid = false;
    if (kind !== 'S' && !fitted) { wait(ctx.resources2DReady ? preserve : false); return; }
    // (a slider keeps the specks and the sparks where they are on the surface. Where a hyperbolic piece goes over by one motion the sparks go out: but not to one of the same shape about another place, where that motion has each of them right)
    const slides = kept && kind === 'H' && !fitted.before && ctx.canSlide(oldDomain, over), keepsRow = slides || isMoved || (kept && kind === 'E' && !!oldDomain.frieze === !!domain.frieze);
    if (!keepsRow) ctx.sparks.kill(kept && kind === 'H');
    ctx.domainSeq++;
    // (the piece from which the ink goes on, picture by picture, under a slider and to another place: fluid-gl-frame.js, weighLight)
    if (!slides && !isMoved) ctx.inkSeq = ctx.domainSeq;
    ctx.rendersSinceDomain = 0;
    if (!kept) {
      ctx.resetPrevRenderInfo();
      ctx.gpuHot = false;
      ctx.gpuHotCoolFrames = 0;
    }
    ctx.uvCache.valid = false;
    if (!kept || kind !== 'H') {
      ctx.cuspState.visValid = false;
      ctx.cuspState.warmupFrames = 0;
      ctx.cuspState.tick = 0;
    }
    ctx.setPassState();

    clearLastViews();
    ctx.windFbo = null;
    if (kind !== 'H' && ctx.cuspGL) ctx.cuspGL.setDomain(null);
    ctx.veil.set(ctx.gl, domain);
    ctx.invalidateZooms(kept ? kind : null);
    if (!kept) ctx.dropShown();
    const how = { kept, slides, isMoved, remapM, remapWays, over, burst, before: fitted?.before };
    if (kind === 'H') openHyperbolic(domain, oldDomain, how);
    else if (kind === 'S') openSphere(domain, how);
    else openFlat(domain, oldDomain, how);
    fitted?.before?.letGo();
  }

  /** The piece that was asked for while its programs were being made, now that they are there. */
  function setPendingDomain() {
    if (!ctx.pendingDomain) return;
    const { domain, opts } = ctx.pendingDomain;
    ctx.pendingDomain = null;
    setDomain(domain, opts);
  }

  Object.assign(ctx, {
    domainBox, modeOfDomain, setDomainModeUniforms, wantAdaptiveSimRes, wantAdaptiveDyeRes, wholeDyeRes,
    resetSplatQueues, clearLastViews, setDomain, setPendingDomain,
  });
}
