// fluid-hyp-zoom-sync.js — A frame of the hyperbolic zoom window (fluid-hyp-zoom-gl.js): whether it is open, where the camera
// wants it, how large its grids and its texels are to be, whether its picture can stay as it lies or is to be filled anew,
// and the record of where it lies (`win`) and of its grids (`grid`), which it alone writes.

import { flag } from './flags.js';
import { det as hypDet, inv as hypInv, mul as hypMul } from './hyp.js';
import { maxAbsDiff3 } from './gl-math.js';
import { hypGateTimes, hypWindowShrink, hypZoomFrameNext, hypZoomDyeRes } from './plan-fluid-parts.js';
import { DETAIL_TAU_S, advanceEnterRamp, evaluateSyncGate } from './fluid-zoom-core.js';
import { finishZoomReproject } from './fluid-zoom-step.js';
import { I3, WIN_BAND, WIN_DISC, rectGridSize, snapHypSpan, snapPitch, maxWinTravel } from './fluid-hyp-window.js';
import { ownInkTo } from './fluid-hyp-grain.js';
import { longerBy } from './fluid-ring-round.js';

export const HYP_ZOOM_TAU_S = 0.26;
export const HYP_ZOOM_MIN_DWELL_S = 0.45;
const ENTER_ZOOM = 1.25;
const EXIT_ZOOM = 1.08;
const ENTER_PPT = 1.45;
const EXIT_PPT = 1.22;
/** The window asked for is so many times as wide as the view needs, for its steps let it be so much too small (fluid-child-plan.js, HYP_WIN_OPAQUE). */
const SPARE = 1.03;
/** How far the shape of a new grid is ahead of the window's own as one comes nearer (the logarithm of so much), how many pictures a zoom is taken to go on, and for how long the last grid is held, ms: fitGrid. */
const SHAPE_AHEAD = 0.16, PICTURES_AHEAD = 4, HELD_MS = 1000;

/**
 * Where a window lies: its chart (`mode`: WIN_DISC, WIN_UHP or WIN_BAND, fluid-hyp-window.js), its middle and the halves of its two sides
 * there, the longer half, how wide its picture fades at the border, the side of its texel; and the piece's camera under it
 * (M and its determinant's sign, and where walls change the colours those of the copy it stands on, ink) with the way from the screen back into the window's picture (Cinv). round: on a tube's ring, after how much of the band its picture
 * comes again (fluid-ring-round.js, windowRound), or 0; and goesRound says of it whether it lies over all of that.
 */
export const newHypWin = () => ({ round: 0, mode: 0, center: [0, 0], half: [0, 0], halfR: 0, feather: 0.085, pitch: 0, M: I3.slice(), MDet: 1, Cinv: I3.slice(), ink: null });

/** Does a window lie over a whole round of its picture? What flows out of it on the one side comes in on the other then. */
export const goesRound = ({ round, half }) => round > 0 && 2 * half[0] > round;

const isMat3 = (m) => Array.isArray(m) && m.length === 9;
const signOf = (M) => (hypDet(M) < 0 ? -1 : 1);
/** The surface and its form in a piece's key: two pieces of one family differ in their sliders alone. */
const familyOf = (key) => key.split('|').slice(0, 3).join('|');

/**
 * `base`: the sizes the window was made with (hypZoomBase); `walls`: createHypWalls; `anchorS`: the record of the step's
 * anchor, whose anchorDirty is set where the window's picture has moved; `sideFor`: its side in a picture, as a zoom goes on and once it rests, and `rests`, whether it does (fluid-zoom-core.js, createSide); `fill(target, parentTex, w, h, isVel, parentRes,
 * from, simTime)`: the pass that fills a picture of the window anew; `grain`: how coarse its ink is (fluid-hyp-grain.js).
 */
export function createHypSync({ rt, st, pollReady = rt.pollReady, sideFor, rests = () => false, dev, base, win, grid, walls, anchorS, maxTexSize, fill, grain }) {
  let lastCamera = I3, lastMiddle = I3, pausedAnchor = null, lastRequested = null, stood = grid.dyeRes, wentTo = null, isNewly = false, zoomWas = 0, hasZoomed = false, home = 0, chosen = [0, 0];   // (stood, zoomWas, hasZoomed: since it opened, home, chosen: fitGrid)
  // (what the gate's lever is handed, with the window's own thresholds, and its answers: hypGateTimes)
  const gateS = { domain: null, enterPpt: ENTER_PPT, exitPpt: EXIT_PPT, ENTER_PPT, EXIT_PPT, minDwellS: HYP_ZOOM_MIN_DWELL_S, exitCooldownS: 0 };
  const gateOut = { wallCountDom: 0, highWall: false, effEnterPpt: ENTER_PPT, effExitPpt: EXIT_PPT, effMinDwell: HYP_ZOOM_MIN_DWELL_S, effExitCooldown: 1.0 };
  // The frame, one record written anew at each: what the levers of src/plan-fluid-parts.js read of it, with hypZoomBase's
  // answers (stillFrames and deepRest1024 are hypZoomFrameNext's memory; maxDyeRes stays 0: no caller caps the grid) …
  const f = {
    ...base, dyeOnly: false, highWall: false, forceFadeOut: false, zoom: 1, cameraStill: false,
    sameDomain: false, sameFamily: false, stillFrames: 0, deepRest1024: false, maxDyeRes: 0, isUhp: false,
    wantHalfR: 0.5, curHalfR: 0, wantRes: 0, inkRes: 0, even: false, paneAr: 0,
    // … the piece and the camera of this frame, and where the frame wants the window (aim)
    domain: null, view: null, dt: 0, kin: false, wasActive: false, hasPrev: false, shrink: false, M: I3, MDet: 1, Cinv: I3, ink: null,
    round: 0, keepsInk: false, whole: null, mode: 0, custom: false, wantHalfX: 0, wantHalfY: 0, wantAr: 1, center: null, feather: 0.085,
    // … and what becomes of it (fitGrid, snapSides, judgeMove). was: the picture that a window has kept whose grid is another now
    resized: false, anew: false, was: null, halfX: 0, halfY: 0, halfR: 0, preserve: false, coldInit: false, octaveChanged: false, keepGrid: false, reproject: false,
  };
  // (what a filling starts from: the window's picture as it lay, `fresh` where there is none, the piece's shift since, and how
  //  coarse its ink may have lain and still be the window's own; ink: that picture, where it is not the one that is filled)
  const from = { fresh: false, shiftM: I3, shiftDet: 1, mode: 0, center: win.center, half: win.half, w: 0, h: 0, ownTo: 0, round: 0, ink: null };

  /** Whether the window opens, stays, fades or is shut: by the zoom, and by how many pixels a texel of the piece fills. */
  function askGate(parentPpt) {
    // (what the gate is given, longer on a piece of twelve walls or more: hypGateTimes of src/plan-fluid-parts.js)
    hypGateTimes(dev, gateS, gateOut);
    const { highWall, effEnterPpt, effExitPpt, effMinDwell, effExitCooldown } = gateOut;
    const { domain, zoom, forceFadeOut } = f;
    f.highWall = highWall;
    f.sameDomain = st.valid && st.domainKey === domain.key;
    f.sameFamily = !f.sameDomain && st.valid && st.active && typeof st.domainKey === 'string' && typeof domain.key === 'string'
      && familyOf(st.domainKey) === familyOf(domain.key);
    f.kin = f.sameDomain || f.sameFamily;
    return evaluateSyncGate(st, {
      sameOrFamily: f.kin,
      wantEnter: !forceFadeOut && (zoom > ENTER_ZOOM || parentPpt > effEnterPpt),
      wantStay: !forceFadeOut && (zoom > EXIT_ZOOM || parentPpt > effExitPpt || (st.stateAge < effMinDwell && (zoom > 1.04 || parentPpt > Math.min(1.22, effExitPpt)))),
      strongOverride: !forceFadeOut && (zoom >= 1.55 || parentPpt >= (highWall ? 3.2 : Math.max(1.85, effEnterPpt + 0.4))),
      sameDomainKey: st.domainKey === domain.key,
      dt: f.dt, tau: HYP_ZOOM_TAU_S, minDwellS: effMinDwell, exitCooldownS: effExitCooldown, targetThreshold: 0.5, fadeCutoff: 0.002, fadeCompareInclusive: true, clearValidOnFadeOut: true,
    });
  }

  /**
   * The way from the camera `to` back to the camera `from`, over the walls where that is shorter. Each is told about the picture's middle (C):
   * past 16 times a camera may stand by the rim (hyp-deep-zoom.js), and by its own middle the way in and out of there was as long as any, and the
   * window was carried off to another copy.
   */
  const wayBack = (from, fromC, to, toC) => hypMul(fromC, hypMul(walls.shiftOf(walls.homeOf(hypMul(from, fromC)), walls.homeOf(hypMul(to, toC))), hypInv(toC)));

  function followFade(gate, camera, middle) {
    // The fading texture stays in its old chart. Move the lookup with the camera,
    // including changes of representative at walls. Taking each step separately
    // keeps the patch attached to the same copy even after a long swipe.
    if (gate === 'fading' && maxAbsDiff3(lastCamera, camera) > 1e-10) {
      win.Cinv = hypMul(win.Cinv, wayBack(lastCamera, lastMiddle, camera, middle));
      lastCamera = camera.slice(); lastMiddle = middle;
    }
    lastRequested = null;
    f.stillFrames = 0;
    f.deepRest1024 = false;
    anchorS.anchorDirty = true;
    return gate === 'fading';
  }

  /** Where this frame wants the window: the camera under it, the piece's shift since the window was filled, its chart and sides. aside: it is about a place beside the chart's middle, or in the picture of a camera by the rim (fluid-child-plan.js). */
  function aim(camera, { C = I3, Cinv = null, isUhp = false, isBand = false, aside = C?.[8] > 1, winMode = 0, winCenter = null, winHalf = null, whole = null, feather = 0.085, perm = null, round = 0, keepsInk = false, paneAr = 0 }) {
    const childC = isMat3(C) ? C : I3;
    lastCamera = camera.slice(); lastMiddle = childC;
    f.Cinv = isMat3(Cinv) ? Cinv.slice() : hypInv(childC);
    f.wasActive = f.kin && st.active;
    // The visible crop can shrink much faster than the whole disc.
    // Use the half-plane's two-step resize hysteresis for it too.
    const shiftedDisc = !isUhp && !isBand && aside;
    f.isUhp = isUhp || shiftedDisc; f.curHalfR = win.halfR;
    f.shrink = hypWindowShrink(dev, f);
    f.isUhp = isUhp;   // (the grid's lever, in fitGrid, asks for the chart itself)
    if (!walls.are(f.domain)) {
      // (the window's own camera goes with the piece's frame: under a slider another middle was a leap of its picture)
      const into = walls.upload(f.domain);
      if (into && wentTo !== f.domain) { win.M = hypMul(into, win.M); lastRequested &&= hypMul(into, lastRequested); }
      wentTo = null;
    }
    const under = childC === I3 ? camera.slice() : hypMul(camera, childC);
    f.M = walls.homeOf(under);
    f.ink = walls.inkOf(under, perm);
    f.MDet = signOf(f.M);

    f.hasPrev = f.kin && win.halfR > 0;
    from.shiftM = f.hasPrev ? walls.shiftOf(win.M, f.M) : I3.slice();
    from.shiftDet = signOf(from.shiftM);
    f.custom = !!(winHalf && winHalf[0] > 0 && winHalf[1] > 0);
    f.mode = f.custom ? winMode : WIN_DISC;
    f.even = f.mode === WIN_BAND;
    f.round = f.even ? round : 0;
    f.keepsInk = f.even && keepsInk;
    f.wantHalfX = f.custom ? winHalf[0] : f.wantHalfR;
    f.wantHalfY = f.custom ? winHalf[1] : f.wantHalfR;
    f.center = (f.custom && winCenter) ? [winCenter[0], winCenter[1]] : [0, 0];
    f.feather = f.custom && feather > 0 ? feather : 0.085;
    f.paneAr = paneAr; f.whole = whole;
    f.wantAr = f.custom ? Math.max(0.25, Math.min(4, f.wantHalfX / Math.max(1e-5, f.wantHalfY))) : 1;
  }

  /** The side of a texel by which a window has these halves in it, on the grid as it stands; that which the frame's own sides ask for; and that of one that has all of the picture, which `whole` tells where those leave the picture's ends out. */
  const sideOn = ([x, y]) => Math.max((2 * x) / grid.dyeW, (2 * y) / grid.dyeH), wantPitch = () => sideOn([f.wantHalfX, f.wantHalfY]), needPitch = () => f.whole?.((x, y) => sideOn([x, y]), win.pitch, walls.texelOf(f.inkRes)) ?? wantPitch() / SPARE;
  const needHalfR = () => f.whole?.(Math.max, win.halfR, 0.5 * grid.dyeW * walls.texelOf(f.inkRes)) ?? f.wantHalfR / SPARE;
  /** The least shift that counts: half a texel of the window. */
  const leastShift = () => Math.max(1e-4, 0.5 * (win.halfR || 0.5) / Math.max(64, grid.dyeRes));

  /** A tablet's deep rest, a rule with memory: hypZoomFrameNext of src/plan-fluid-parts.js. */
  function noteRest() {
    const eps = leastShift();
    const sameShape = f.hasPrev && f.sameDomain && f.mode === win.mode
      && (f.custom
        ? (win.pitch > 0 && Math.abs(snapPitch(wantPitch(), !f.shrink ? win.pitch : 0) - win.pitch) <= 1e-6
            && Math.abs(Math.log(f.wantAr / (grid.dyeW / Math.max(1, grid.dyeH)))) < 0.22)
        : Math.abs(snapHypSpan(f.wantHalfR, !f.shrink && f.kin ? win.halfR : 0) - win.halfR) <= 1e-6);
    // Small pans move the lookup but can leave the window's camera behind
    // permanently. Measure tablet rest against the last requested view in
    // that case.
    f.cameraStill = sameShape
      && (maxAbsDiff3(from.shiftM, I3) <= eps || (lastRequested !== null && maxAbsDiff3(lastRequested, f.M) <= eps));
    lastRequested = base.isTabletHigh ? f.M : null;
    hypZoomFrameNext(dev, f, f);   // (it reads all that it is asked before it answers, so one record is both)
  }

  /**
   * The grids the frame wants (the ink's, capped: hypZoomDyeRes of src/plan-fluid-parts.js), and their pictures at that size.
   *
   * A window over a round of the picture has another shape than one over all that the pane shows, which the geodesic strip has where a round is too long for one (fluid-child-plan.js, stripWindow), and its shape goes more with a zoom, for it stays as long as it is. Begun
   * anew at each change it was the piece's ink again, soft at a stroke and for a second: three times on the way to a zoom of 4. So on the strip, and on a tube's ring (`keepsInk`), its picture is kept, and laid into the new grid. (Not that of one that
   * was on its way out.)
   *
   * And one that is made anew is so much memory asked of the browser, for a desktop's three pictures of ink 157 MB, and in the disc it begins from the piece's ink still. So a grid stays while it is of about the size and the shape that are wanted; one made under
   * a zoom has the shape a little ahead; and the grid of a moment ago is taken back where that will do. Until Tue 29 Dec 2026 a zoom of Klein's disc in and out had six new ones, 687 MB in 24 pictures.
   */
  function fitGrid() {
    // (while the zoom stands another grid has the ink too. A tablet has its finer one some six pictures into a rest: until Thu 31 Dec 2026 the window came in anew there, over the piece's own soft ink, for half a second after every zoom)
    const { custom, wantAr, highWall } = f, { SIM_RES } = base, isRest = rests(f.view), keeps = (f.keepsInk || f.zoom === zoomWas) && f.wasActive && st.targetBlend > 0.5 && win.halfR > 0;
    // (the grid as it stands, in the lever's own terms: a side of the square with as many texels. By the longer side of a window that is wider than high
    // the grid was made anew at 1.45 times and again at 1.60. Between the two a desk's window keeps the one that it has, the lesser or the greater, so that a zoom goes over them once. One that comes to rest there has the greater, as where a link opens it, and
    // its picture is laid into that: until Thu 31 Dec 2026 3333 at one and a half times stood at 1.8 px of the screen to a texel of ink for a link's 1.1)
    f.DYE_RES = isRest ? base.BASE_DYE_RES : stood;
    const budget = hypZoomDyeRes(dev, f);
    f.resized = false; f.was = null;
    const sideCap = highWall && !f.even ? Math.min(maxTexSize, budget) : maxTexSize;
    // (as many texels as a grid of this shape may have: a long one of twelve walls or more, whose side is capped, has fewer than the budget. Asked by
    // the budget alone it was made anew each time its shape changed by a texel block, and the window began again from the piece's ink)
    const fullOf = (ar, side = budget) => Math.min(side * side, sideCap * sideCap * Math.min(ar, 1 / ar));
    // (`shape`: a logarithm, 0 a square's; `comes`: what it goes to below twice the size. As one comes nearer that is the pane's own shape, `paneAr`, and a window in the disc is wider still on the way there, Klein's most of all; on the way out it is the
    // shape that the window had there last: `home`, the square about all of the disc. A window that opens knows of no way)
    if (!f.wasActive) { zoomWas = home = 0; hasZoomed = false; }
    const shape = Math.log(wantAr), pace = zoomWas > 0 ? f.zoom / zoomWas : 1, near = f.zoom < 2 && !highWall && f.paneAr > 0;
    const comes = near && pace > 1 ? (f.even ? 1 : 1.25) * Math.log(f.paneAr) : near && pace < 1 ? home : shape;
    if (f.zoom <= ENTER_ZOOM) home = shape;
    const goesOver = hypZoomDyeRes(dev, { ...f, zoom: f.zoom * pace ** PICTURES_AHEAD }) !== budget;
    // Will a grid do that is so large? It has as many texels as the budget, and about the shape. That may be further off for the moment where the window comes to it, or where all of them go for finer ones in a few pictures; and in one with more texels than a
    // window at rest has here, as between 1.45 and 1.60 times on the way out, for it shows the window no coarser.
    const willDo = ([w, h]) => {
      const ar = w / h, off = Math.abs(shape - Math.log(ar)), over = Math.log((w * h) / fullOf(ar, hypZoomDyeRes(dev, { ...f, atRest: true })));
      return custom && Math.abs(Math.log((w * h) / fullOf(ar))) < 0.25 && (off < 0.22 + Math.max(0, over) || (off < 0.55 && (goesOver || Math.abs(comes - Math.log(ar)) < 0.22)));
    };
    hasZoomed ||= pace !== 1; zoomWas = f.zoom;
    // (`chosen`: the shape and the budget for which the side of a texel was chosen last. A grid was made anew whenever the shape had gone on by a fifth, and with it that side was: where the grid stays the side is chosen anew all the same, by what a window that zooms in
    // needs there. Held by snapPitch alone it stood up to 1.4 times as large as before once such a zoom had come to rest)
    f.anew = custom && f.sameDomain && (Math.abs(shape - chosen[0]) >= 0.22 || Math.abs(2 * Math.log(chosen[1] / budget)) >= 0.25);
    if (f.anew || !f.sameDomain) chosen = [shape, budget];
    if (f.sameDomain && willDo([grid.dyeW, grid.dyeH])) return;
    // (one that is made anew has the shape a little on the way there, and on the way out it has that shape at once)
    const way = comes - shape, ahead = pace > 1 ? Math.max(-SHAPE_AHEAD, Math.min(SHAPE_AHEAD, way)) : Math.abs(way) < 0.55 ? way : 0;
    const last = f.sameDomain ? rt.spareDye?.() : null, spare = last && [last.w, last.h], [dyeW, dyeH] = spare && willDo(spare) ? spare : custom ? rectGridSize(budget, Math.exp(shape + ahead), sideCap, 256, 64) : [budget, budget];
    const [simW, simH] = custom ? rectGridSize(SIM_RES, dyeW / dyeH, Math.max(256, SIM_RES * 2), 64, 16) : [SIM_RES, SIM_RES];
    if (dyeW === grid.dyeW && dyeH === grid.dyeH && simW === grid.simW && simH === grid.simH) return;
    // (a pinch goes over such a size and back: a desktop holds the last grid for as long as that takes. Phones, tablets and the smaller high-wall cap opt out)
    const keepDye = !dev.isPhone && !base.isTabletHigh && !highWall;
    if (!rt.resizeGrid(dyeW, dyeH, simW, simH, keepDye ? HELD_MS : keeps ? 120 : 0)) return;
    const [nw, nh] = rt.getDyeSize();
    const [sw, sh] = rt.getSimSize();
    f.resized = nw !== grid.dyeW || nh !== grid.dyeH || sw !== grid.simW || sh !== grid.simH;
    if (keeps && f.resized) {
      // (where its flow's grid alone is another its ink lies where it lay: `ink` null)
      const isMoved = nw !== grid.dyeW || nh !== grid.dyeH, ink = isMoved ? rt.spareDye() : null;
      if (ink || !isMoved) f.was = { ink, w: grid.dyeW, h: grid.dyeH, spare: keepDye };
    }
    stood = budget; chosen = [shape, budget];
    grid.dyeW = nw; grid.dyeH = nh; grid.dyeRes = Math.max(nw, nh);
    grid.simW = sw; grid.simH = sh;
  }

  /** The window's sides, in steps of a sixth of an octave with hysteresis, so that a gentle zoom never churns. */
  function snapSides() {
    // (on another grid the side is chosen anew, and after a zoom it has all of the picture's ends too there that it had on the last. A tablet has its finer grid some pictures before the rest is told: until its window went by this too a fifteenth of the pane went soft there in one
    // picture, on Klein's disc beside the open controls)
    const goesOver = f.resized && f.was && hasZoomed && f.mode === win.mode;
    if (!f.custom) {
      const side = sideFor(snapHypSpan, f.wantHalfR, !f.shrink && f.kin && !goesOver ? win.halfR : 0, f.view, needHalfR);
      f.halfR = f.halfX = f.halfY = goesOver ? Math.max(side, Math.min(needHalfR(), win.halfR)) : side;
      win.pitch = (2 * f.halfR) / grid.dyeW;
      return;
    }
    // (by the pitch, 2 * half / res, which its two sides have alike)
    const allowHyst = !f.shrink && f.kin && f.mode === win.mode && !f.resized && !f.anew && win.pitch > 0;
    let pitch = sideFor(snapPitch, wantPitch(), allowHyst ? win.pitch : 0, f.view, needPitch);
    if (goesOver) pitch = Math.max(pitch, Math.min(needPitch(), sideOn(win.half)));
    // (a whole number of texels goes into a round of the picture: a texel past its end is one of the window's own again, and no mean of two)
    if (f.round > 0 && 2 * f.wantHalfX > f.round) pitch = f.round / Math.ceil(f.round / pitch - 1e-6);
    f.halfX = 0.5 * pitch * grid.dyeW;
    f.halfY = 0.5 * pitch * grid.dyeH;
    // Clamp disc mode corners strictly inside the unit disc while preserving equal texel pitch.
    if (f.mode === WIN_DISC) {
      const lim = 0.92;
      if (f.halfX > lim || f.halfY > lim) {
        const s = lim / Math.max(f.halfX, f.halfY);
        f.halfX *= s; f.halfY *= s;
      }
    }
    win.pitch = Math.max((2 * f.halfX) / grid.dyeW, (2 * f.halfY) / grid.dyeH);
    f.halfR = Math.max(f.halfX, f.halfY);
  }

  /** Whether the picture can stay as it lies, or is to be filled anew: from itself, or (coldInit) from the piece alone. */
  function judgeMove() {
    f.preserve = f.kin && (!f.resized || !!f.was);
    f.coldInit = !f.preserve || !(win.half[0] > 0 && win.half[1] > 0);
    const modeChanged = f.preserve && f.mode !== win.mode;
    f.octaveChanged = f.preserve && (Math.abs(f.halfX - win.half[0]) > 1e-6 || Math.abs(f.halfY - win.half[1]) > 1e-6);
    const centerChanged = f.preserve && (Math.abs(f.center[0] - win.center[0]) > 0.04 * f.halfX || Math.abs(f.center[1] - win.center[1]) > 0.04 * f.halfY);
    // In a moving window, let the lookup follow small camera
    // steps without filtering the whole dye grid on each step.
    const changed = f.coldInit || f.resized || modeChanged || f.octaveChanged || centerChanged;
    // (the first time on a piece that a slider has made its camera and its colours are told anew)
    f.keepGrid = f.sameDomain && !isNewly && !changed && maxWinTravel(from.shiftM, win) < 0.016;
    isNewly = false;
    f.reproject = !f.keepGrid && (changed || maxAbsDiff3(from.shiftM, I3) > leastShift());
    if (f.reproject || !f.sameDomain) anchorS.anchorDirty = true;
  }

  /** The window's coming in, one frame on: from nothing where it is new, and its fine detail a little back where it changed. */
  function comeIn() {
    if (f.coldInit) { st.blendAlpha = 0; st.detailTimer = 0; }
    if (!f.wasActive || st.targetBlend <= 0.5) st.stateAge = 0;
    if (!f.coldInit && st.multiscale) {
      if (f.sameFamily) st.detailTimer = Math.min(st.detailTimer, DETAIL_TAU_S * 0.40);
      else if (f.octaveChanged && f.halfR > win.halfR) st.detailTimer = Math.min(st.detailTimer, DETAIL_TAU_S * 0.60);
    }
    st.targetBlend = 1;
    advanceEnterRamp(st, f.dt, HYP_ZOOM_TAU_S);
  }

  /** The window lies where the frame wants it; where its picture stays, only the way into the picture moves. */
  function take() {
    const wasHalfR = win.halfR;
    from.fresh = f.coldInit;
    from.mode = win.mode; from.center = win.center; from.half = win.half; from.round = win.round;
    ({ ink: from.ink = null, w: from.w, h: from.h } = f.was || { w: grid.dyeW, h: grid.dyeH });
    st.domainKey = f.domain.key; win.round = f.round;
    if (f.keepGrid) {
      win.Cinv = hypMul(from.shiftM, f.Cinv);
    } else {
      win.halfR = f.halfR; win.mode = f.mode; win.center = f.center; win.half = [f.halfX, f.halfY]; win.feather = f.feather;
      win.M = f.M; win.MDet = f.MDet; win.Cinv = f.Cinv; win.ink = f.ink;
    }
    st.active = true;
    if (!f.preserve) st.pendingTransition = { kind: 'init', prevSpan: st.valid ? 2 * wasHalfR : 0, newSpan: 2 * win.halfR, abrupt: false };
    else if (f.octaveChanged) st.pendingTransition = { kind: 'octave', prevSpan: 2 * wasHalfR, newSpan: 2 * win.halfR, abrupt: false };
  }

  /**
   * On a tube's ring and on its strip, where the waist is so many times as long by now, the window lies as much longer along it, about the place that the slider holds, which stands in the middle of the picture: so each texel of its ink is where its like has
   * gone, as the picture had it before (fluid-ring-round.js, ownScale), and none is sampled. (Laid anew over as much of the waist as it had, as the window of any other view is, it lacked what the pull had made room for: at the ends of a round there was the piece's
   * own ink, soft, and on a stopped print it stayed: four edges in ten were gone there with a Length of 2.4 made 4.5. Wed 30 Dec 2026) Its texels are longer along the waist then, and as high as they were: `pitch` stays, and by that a print that runs has its window
   * laid in the next picture. By the longer side each new piece of a pull had it coarser, both ways, for as long as the pull went on.
   */
  function drawOut(by) {
    const held = Math.asinh(win.Cinv[2]);
    win.round *= by; win.center = [held + by * (win.center[0] - held), win.center[1]]; win.half = [by * win.half[0], win.half[1]]; win.halfR = Math.max(...win.half);
  }

  return {
    /**
     * A frame's window. `opts`: the camera (M; C and Cinv: the crop's own), the zoom, the sides wanted (`whole`: what tells the side of one that has all of the picture, where those have not), the piece's pictures, and
     * how many CSS px the plane's unit takes in the window's middle (unitPx), how many texels a side show the window sharp
     * at a zoom of 1 (wantRes: hypZoomDyeRes), and the frame that asks (view: createSide).
     */
    frame(domain, opts) {
      const {
        M = I3, wantHalfR = 0.5, zoom = 1, parentPpt = 0, parentVelTex, parentDyeTex, parentDyeRes = 512, simTime = 0, dt = 1 / 60,
        forceFadeOut = false, dyeOnly = false, enterPpt = ENTER_PPT, exitPpt = EXIT_PPT, minDwellS = HYP_ZOOM_MIN_DWELL_S, exitCooldownS = 0, unitPx = 0, wantRes = 0, view = null,
      } = opts;
      if (!flag('fluid.hypZoom') || !domain || domain.kind !== 'H' || !pollReady()) {
        st.active = false; st.blendAlpha = 0; st.targetBlend = 0; st.detailTimer = 0;
        st.stateAge = HYP_ZOOM_MIN_DWELL_S; st.needsStepAfterShift = false;
        return false;
      }
      f.domain = domain; f.view = view; f.wantHalfR = wantHalfR; f.zoom = zoom; f.forceFadeOut = forceFadeOut; f.dyeOnly = dyeOnly; f.wantRes = wantRes; f.inkRes = parentDyeRes;
      f.dt = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 1 / 60));
      gateS.domain = domain; gateS.enterPpt = enterPpt; gateS.exitPpt = exitPpt; gateS.minDwellS = minDwellS; gateS.exitCooldownS = exitCooldownS;
      st.stateAge = Math.min(10, st.stateAge + f.dt);
      pausedAnchor = null;
      const camera = isMat3(M) ? M : I3, gate = askGate(parentPpt);
      if (gate !== 'active') return followFade(gate, camera, isMat3(opts.C) ? opts.C : lastMiddle);

      aim(camera, opts);
      noteRest();
      fitGrid();
      snapSides();
      judgeMove();
      comeIn();
      take();
      const isAnew = f.coldInit || (st.isOld && !st.unseen);             // (or its ink rested while it was shut: fluid-zoom-core.js)
      if ((f.reproject || isAnew) && parentVelTex && parentDyeTex) {
        const { vel, dye } = rt.getFbos();
        from.fresh = isAnew;
        const ownTo = ownInkTo(walls.texelOf(parentDyeRes), unitPx);
        // (all that goes into another grid is laid where it lay, as coarse as it was there)
        from.ownTo = f.was ? 1e3 : ownTo;
        finishZoomReproject(
          rt, st, Math.max(grid.simW, grid.simH), f.coldInit, f.coldInit,
          // (another grid of the flow is empty: that is the piece's until the window's next step)
          dyeOnly ? null : () => { from.fresh = isAnew || f.resized; fill(vel, parentVelTex, grid.simW, grid.simH, true, parentDyeRes, from, simTime); from.fresh = isAnew; },
          () => fill(dye, parentDyeTex, grid.dyeW, grid.dyeH, false, parentDyeRes, from, simTime, false, from.ink || dye.read),
        );
        from.ownTo = ownTo;
        grain.fill(from, win);
      }
      if (f.was && !f.was.spare) rt.releaseSpareDye();
      from.ink = f.was = null;
      st.valid = true;
      return true;
    },

    /**
     * The piece `domain` takes the ink over as it and the last one lie under one picture: `from` and `to` are the ways from that picture into the last one and into this one (fluid-loop-domain.js, goesOver). The window's ink is not laid anew, and its
     * cameras go over the same way. Until Mon 28 Dec 2026 they stayed as they were, and under a slider that leaves the picture's middle where it is the window's picture leapt with each new piece, by some 60 px.
     * `slide`: its ink has gone over tile by tile (fluid-slide-gl.js), and the window is the new piece's from here on: a print that is stopped goes on showing it.
     */
    goesOver(domain, { from, to, slide = null }) {
      if (!(win.halfR > 0) || walls.are(domain)) return;
      const over = (M) => hypMul(to, walls.shiftOf(from, M));
      win.M = over(win.M); lastCamera = over(lastCamera); lastRequested &&= over(lastRequested);
      if (pausedAnchor) pausedAnchor.camera = over(pausedAnchor.camera);
      if (!slide) { wentTo = domain; return; }
      if (win.round > 0) drawOut(longerBy(slide.from, domain));
      walls.upload(domain);
      st.domainKey = domain.key; isNewly = true;
    },

    // Resolve wall crossings relative to the camera at pause. The grid
    // itself can be far off-centre, so using its own camera could
    // select a different copy on the very first pixel of travel.
    trackPaused(M, C = lastMiddle) {
      if (maxAbsDiff3(lastCamera, M) <= 1e-10) return;
      pausedAnchor ??= { camera: lastCamera, middle: lastMiddle, lookup: win.Cinv };
      win.Cinv = hypMul(pausedAnchor.lookup, wayBack(pausedAnchor.camera, pausedAnchor.middle, M, C));
      lastCamera = M.slice(); lastMiddle = C;
    },

    /** The window is let go: it lies nowhere, and what was asked of it last is forgotten. */
    forget() { pausedAnchor = null; lastRequested = null; Object.assign(win, newHypWin()); },
  };
}
