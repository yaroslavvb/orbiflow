// fluid-gl-record.js — the engine's record, `ctx`: everything the parts of the fluid's engine (fluid-gl*.js) share. It is made once
// (fluid-gl.js) and handed to every one of them; each part puts its own functions on it (`install…`), and calls the others' there.

import { deviceView } from './device-profile.js';
import * as fluidPlan from './plan-fluid.js';
import { SOFTER } from './plan-late.js';
import { SPHERE_SIM_RES_DESKTOP, SPHERE_SIM_RES_PHONE, SPHERE_DYE_RES_DESKTOP, SPHERE_DYE_RES_PHONE } from './fluid-sphere-gl.js';
import { MAX_FLUID_WALLS, MAX_SPLAT_COPIES, MAX_BATCH_COPIES, MAX_BATCH_JETS } from './fluid-shaders-sim.js';
import { FLOW_MAX_TAPS } from './chain-gl-shaders.js';
import { detectDevice } from './fluid-gl-programs.js';
import { createCuspState } from './fluid-gl-cusps.js';

/** What the Fluid print runs on; the Jets print sets its own with setTuning. */
export const TUNING = { velFade: 0.985, dyeFade: 0.9975, curl: 28.0, viscosity: 0.5, seep: 0, seepCap: 0.7, seepReach: 2, multiscale: true };

/** The frame drawn last, before there is one (what the display compares a new frame's sizes and levels with). */
export const NO_FRAME = Object.freeze({
  W: 0, H: 0, wPx: 0, hPx: 0,
  dyeRes: 0, simRes: 0, tier: -1,
  displayFilter: '', bloomLevels: 0, drsScale: 1,
  childActive: false, childBlend: 0, domainSeq: -1,
});

export function createFluidRecord(overlayCanvas, opts) {
  const detected = detectDevice();
  // (the device as the view of the detector's two flags alone: what the levers of the engine's making are handed, for the
  // engine holds no class until `dev` below. It is the very object of those two flags.)
  const devHead = deviceView(detected);
  // (the sizes at the making: src/plan-fluid.js, `base`)
  const { BASE_SIM_RES, DYE_RES_FLAT, SPHERE_SIM_FACE_RES, SPHERE_DYE_FACE_RES, PRESSURE_ITERS, MAX_FOLD_STEPS } = fluidPlan.base(devHead, {
    SPHERE_SIM_RES_PHONE, SPHERE_SIM_RES_DESKTOP, SPHERE_DYE_RES_PHONE, SPHERE_DYE_RES_DESKTOP,
  }, {});
  return {
    // ---- what the engine was made with
    BASE_SIM_RES, DYE_RES_FLAT, PRESSURE_ITERS, MAX_FOLD_STEPS, SPHERE_SIM_FACE_RES, SPHERE_DYE_FACE_RES,
    overlayCanvas,
    canvas: null,                                        // (its own, under the page's)
    detected, devHead,
    // The device under the class the engine goes by: a caller's (opts.gpuClass), or the card's once there is one. A frame
    // may name a class of its own (frame.devNow). `devGl`, the device under the class read from the card, is what
    // the GL context's and the sphere solver's levers are handed (fluid-gl.js).
    dev: deviceView(devHead, fluidPlan.classBeforeGl(devHead, { opts })),
    classGiven: !!(opts && opts.gpuClass),
    asyncCompile: !!(opts && opts.asyncCompile),
    onShadersReady: opts && typeof opts.onReady === 'function' ? opts.onReady : null,
    holdOff: opts && typeof opts.holdOff === 'function' ? opts.holdOff : null,   // (whether the programs' first draws wait, though the card is free: first-draw.js)
    pictureNow: opts && typeof opts.pictureNow === 'function' ? opts.pictureNow : null,   // (how large the picture is that comes: fluid-gl-frame.js, sizeAhead)
    askPicture: opts && typeof opts.askPicture === 'function' ? opts.askPicture : () => {},   // (one more picture is to be drawn, though nothing in it is another: fluid-gl-canvas.js)
    // (whether a hand is where one press asks for what no picture needs yet: at the 'surfaces' to choose from, at the 'views', at the 'sliders', or at the tab of the 'figure'; and whether it is at anything 'else' than the picture)
    handNear: opts && typeof opts.handNear === 'function' ? opts.handNear : () => false,
    onGlChange: opts && typeof opts.onGl === 'function' ? opts.onGl : null,
    isKept: opts && typeof opts.isKept === 'function' ? opts.isKept : () => false,    // (whether its ink waits out of sight for its print to come back)
    knobsGetter: opts && typeof opts.getKnob === 'function' ? opts.getKnob : null,
    perfHooks: opts && opts.perf ? opts.perf : null,
    spanSplat: -1, spanPressure: -1, spanAdvect: -1, spanRender: -1,

    // ---- the GL context and what the card can (fluid-gl-context.js)
    gl: null, ready: false, active: false, activeWant: false, lost: false,
    glRenderer: (opts && typeof opts.renderer === 'string') ? opts.renderer : '',
    glMaxTextureSize: 0, parallelExt: null, hasParallelCompile: false,
    simFormatName: 'none', simIsFloat: false, rgba32fNearestCap: false, srgbFboCap: false,
    velFmt: null, scalarFmt: null, dyeFmt: null, lutFmt: null, foldDyeFmt: null, displayUvFmt: null, displayUvCuspFmt: null,
    emptyVao: null, wallUbo: null, splatUbo: null,

    // ---- the programs, by name (fluid-gl-compile.js)
    programs: {},
    inkGL: null, inkFailed: false,

    // ---- the pictures (fluid-gl-grids.js)
    // (how fine the piece itself is, in cells a side: its flow and its ink. Where it has sheets, fluid-sheets.js, that is a square of a picture, of which there are `across` in a row and `down` in a column that have any)
    SIM_RES: BASE_SIM_RES, DYE_RES: DYE_RES_FLAT, across: 1, down: 1,
    resources2DReady: false, fbosClean2D: false,
    velFbo: undefined, windFbo: null, pressureFbo: undefined, divFbo: undefined, curlFbo: undefined, foldSimFbo: undefined,
    dyeFbo: undefined, dyeTmpFbo: undefined, foldDyeFbo: undefined,
    shutSharpFbo: null, shutTmpFbo: null, shutTmpSrgb: false,
    uvCache: { key: new Float64Array(31), uhpPeriod: 0, valid: false, cusps: false, fbo: null },
    curVpW: 0, curVpH: 0,                                // (the viewport as it was set last; 0: not known)
    lastWrittenFbo: null, lastWrittenIsFloat: false,
    dyeEpoch: 0,                                         // (how often the ink was begun anew)
    unseen: false,                                       // (is the film of a time reversal all that is seen of the ink, in this step or in this frame? What the fluid carries by itself rests then: fluid-gl-film.js, readUnseen)

    // ---- the piece of surface, and the engines made for it (fluid-gl-domain.js, fluid-gl-children.js)
    currentDomain: null, pendingDomain: null, domainSeq: 0, inkSeq: 0, rendersSinceDomain: 0,
    domCx: 0, domCy: 0, domHx: 0.96, domHy: 0.96,
    inradiusCosh: 1.0,
    jetGrid: null, jetRadius: 0,
    sphereGL: null, cuspGL: null, zoomGL: null, hypZoomGL: null, sphereZoomGL: null, bloomPass: null, shockPass: null,
    cuspState: createCuspState(),
    lastCuspCadence: 'auto',
    lastViewE: null, lastViewH: null, lastViewS: null,
    ballGate: { chart: '', zoom: 0, W: 0, H: 0, cx: 0, cy: 0, stood: 0, halfR: 0 },    // (by which side a near ball's window comes and goes, and how the ball stood in its pane then: fluid-display-sphere.js, gateSide)
    // (whether a flat piece is so near, in whatever chart, that it would have a window of finer ink, film or no film: fluid-display-flat-child.js)
    flatNear: false,
    skippedHypChildDt: 0, skippedFlatChildDt: 0,

    // ---- what the fluid runs on (setTuning)
    velFade: TUNING.velFade, dyeFade: TUNING.dyeFade, curlStrength: TUNING.curl, viscosity: TUNING.viscosity,
    seepRate: TUNING.seep, seepCap: TUNING.seepCap, seepReach: TUNING.seepReach,
    multiscale: TUNING.multiscale,                       // (whether a window that follows a zoom makes eddies of its own; opens at one scale per fluid-quality.js)
    dyeOnly: false,
    farOn: false,                                        // (whether the pressure has its far part: fluid-gl-far.js)
    holdClock: 0, holdRate: undefined,                   // (fluid-gl-film.js; no rate: as the hand opens)
    paintShine: [],

    // ---- the splats that wait, and the step (fluid-gl-step.js)
    splatQueue: [],
    brushQueued: 0,                                      // (how many splats of the pencil's there have been)
    simTime: 0, awakeUntilSim: 0, energy: 0,
    sinceInk: 0,                                         // (for how long the ink was carried since it was last laid: a stream that is laid as a ribbon asks, fluid-gl-splats.js, ribbonOf)
    inkFor: 1 / 60,                                      // (for how long the flow carries the ink from one lay of it to the next, seconds: a narrow nozzle's is laid along that way, fluid-gl-splats.js)
    stepCount: 0,
    lastStepDt: 1 / 60,
    lastSwipeSurrogateActive: false,
    swipeSurrogateFrames: 0,
    surrogate2DTick: 0,
    surrogate2DAccumDt: 0,
    fastTouchDragActive: false,

    // ---- the pace (fluid-gl-pace.js)
    activeMovingTouch: false, gpuHot: false, gpuHotCoolFrames: 0,
    drsScale: 1.0, emaFrameMs: 16.67,
    longInParts: false,                                  // (the card has the time for a long frame in parts)

    // ---- the frame (fluid-gl-frame.js, fluid-gl-render.js)
    lastCanvasW: 0, lastCanvasH: 0,                         // (the picture's: the canvas may have those of another for some pictures more, fluid-gl-canvas.js)
    paper: null,                                            // (… and what it is painted on then, { fbo, tex, w, h }; null: its canvas)
    softer: SOFTER[0],                                      // (how much softer the page has made the picture for a card that is late: { size, ink }, plan-late.js)
    inkPart: 1,                                             // (what the ink's grid has of its side by that: it is given to it while the picture rests)
    isLaid: false,                                          // (is it a picture that is laid over what a closed figure reads of it, as long and as high as that? torus-print.js, overSheet)
    wornAsks: 0, wornWithin: [1, 1], windowHasAll: false,        // (what a figure that wears the picture asks for on the highest level of the quality, and how far across and up from its middle it reads that; and whether a window of finer ink has all of it: fluid-display-hyp-child.js)
    worn: 0, wornRes: 0,                                    // (how many cells a side a closed figure of the hyperbolic plane that wears the picture asks of the piece's ink: plan-surface.js, coatInk. 0: none does. And how many the grid was given for that: fluid-gl-frame.js, fitGrids)
    lastRenderArgs: null, lastRenderChart: 'disc', lastRenderZoom: 1, lastRenderTier: 0,
    renderCount: 0, shutCount: 0,
    curShutScale: 1.0, leastShutScale: 1.0,              // (the moving picture's size, and the least it may have)
    lastShut: null, lastFlowTaps: null,
    riemannSheet: null,                                   // (the sheet of a turning Riemann sphere: fluid-riemann-sheet-gl.js)
    cuspsAwaited: false,                                  // (whether the next picture waits for the cusps' programs: fluid-gl-compile.js)
    smear: 0,                                             // (how far the exposure of this frame goes along the flow, in the plane's own unit; 0 where no flow drew it)
    prevTravelPx: 0,                                     // (how far the exposure of the frame before this one went, CSS px; 0 where it had none)
    // How far the picture went over the step of the frame drawn last, CSS px, and when that was drawn: the soft end of
    // the next frame's exposure reaches no further back than that (exposure.js). 0 for a frame drawn sharp.
    stepNowPx: 0,
    stepZoomDelta: 0, stepZoomPx: 0,
    stepZoomPivotX: 0,
    stepZoomPivotY: 0,
    stepNowAt: -Infinity,
    lastHypFlow: { at: -1, domain: -1, chart: -1, angle: 0, X: null, radial: 0 },
    lastPlaneFlow: { at: -1, domain: -1, chart: -1, x: 0, y: 0, spin: 0, swell: 0 },
    prevRenderInfo: { ...NO_FRAME },
    pendingTransitions: [],
    lastSceneTex: null,
    shockActive: false,
    shockStrength: 0,
    lastFidelityMetrics: null,

    // ---- buffers that are filled again and again
    wallBuf: new Float32Array(MAX_FLUID_WALLS * 4 * 4),
    splatUboBuf: new Float32Array((MAX_BATCH_COPIES * 2 + MAX_BATCH_JETS * 2) * 4),
    splatQBuf: new Float32Array(MAX_SPLAT_COPIES * 3),
    splatVBuf: new Float32Array(MAX_SPLAT_COPIES * 2),
    mat3Scratch: new Float32Array(9),
    flowTapsBuf: new Float32Array(FLOW_MAX_TAPS * 4),
    flowLightBuf: new Float32Array(FLOW_MAX_TAPS),
  };
}
