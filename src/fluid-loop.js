// fluid-loop.js — Fluid & Jets simulation orchestration, perf spans, and policy-free quality knobs.
//
// Extracts Fluid/Jets state and per-frame stepping out of `page.js` behind an explicit deps object.
// Registers granular `perf.js` spans (`fluid.domain`, `jets.feed`, `fluid.splat`, `fluid.pressure`,
// `fluid.advect`, `fluid.render`) + `fboPasses` counter and policy-free `knobs.js` hooks whose
// defaults preserve exact existing rendering and simulation behavior.

import { buildFluidDomain, domainShapeKey, tcAddressText, tcKeySuffix, foldPoint, picToDomMatrix, picToDomBefore, picToDomBeforeExact, strokeSplats, strokeEchoes, starterSplats } from './fluid-domain.js';
import { isRadialChart } from './radial-chart.js';
import { torusRaster } from './torus-raster.js';
import { euclidSubtype } from './euclid-chart.js';
import { chartGeom } from './chart.js';
import { createFluidGL, SPARK_EMITTERS, SPECK_N } from './fluid-gl.js';
import { createStrokeRound, strokePeriod, BRUSH_SLOTS } from './stroke-round.js';
import { MULTISCALE_DEFAULT } from './fluid-quality.js';
import { defaultJetStyle, jetOverrides, jetDyeFade } from './jet-style.js';
import { buildJets, carryJets, easeJets, jetPackets, jetRadius, setJetLook, tcRecolour, tcInk, TUNE as JET_TUNE, JET_ENGINE } from './jets.js';
import { turnFor, turnHues, turnSolveSteps, createTurnPace, TURN_SOLVE } from './tc-turn.js';
import { tcTurnSide } from './tc-kernel.js';
import { jetWellPresets } from './jet-wells.js';
import { tcInfo, tcUid } from './tc-store.js';
import { sigToken } from './model.js';
import { jetVelocityGrid } from './jet-velocity-grid.js';
import { JETS_VISCOSITY } from './viscosity.js';
import { untwistRgb } from './color-sym.js';
import { buildWaves, carryWaves, stepWaves, dropsAt, waveAt, groundPoint, WAVE_TUNE } from './waves.js';
import { createWavesGL } from './waves-gl.js';
import { fromDisc, mul, inv, apply, unitPt, dist } from './hyp.js';
import { perf as defaultPerf, readRealNow } from './perf.js';
import { defineFlag, flag } from './flags.js';
import { defineKnob, knob, knobDefs, onKnobsChange } from './knobs.js';
import { request as defaultRequest, later as defaultLater, cancelLater as defaultCancelLater } from './loop.js';
import { speedAfter, swipeGain } from './swipe-force.js';
import { PICK, canPick, pickBegin, pickRead, pickDrop, inkFor, isDim, sparkTint } from './paint-pick.js';
import { deviceView } from './device-profile.js';
import { isSphereDiscChart } from './sphere-chart.js';
import { radialTravelPx } from './exposure.js';
import { SLIDER_SLOW_WAIT, sliderWait, sliceSharesTurn } from './slider-pace.js';
import { engineRetuning, engineTuning, pieceBurst, jetsSlice, specksOn, sparkOff, shutterMostNext, belowBlur, shutterTaps, motionTarget, motionAlphaNext, enterBurst, brushSparksOff } from './plan-fluid-loop.js';

defineFlag('fluid.deferSliderDomain', true, { desc: 'Pace fluid domain and jets rebuilds during continuous slider drag, snapping immediately at rest' });
defineFlag('fluid.sliderDomainSlack', true, { desc: 'Run deferred slider domain, jets, and fold-LUT rebuilds in 2 post-frame slack slices via loop.later() after handover' });
defineFlag('fluid.coalescePaint', true, { desc: 'Coalesce high-rate pointermove paint events to one strokeSplats call per pointer per frame' });

const SLIDER_DOMAIN_STRIDE = 4;
// (the slack's own wait between two rebuilds: src/slider-pace.js, sliderWait; SLIDER_SLOW_WAIT where a rebuild is dear)
const NOOP_GPU = () => {};
const DARK_FLUID_INK = [0.04, 0.05, 0.09];
const JET_HOT = JET_TUNE.hot;      // (how white the ink of a jet's flash is on a dark ground: jets.js, TUNE.hot)
// The specks afloat in the Jets (his note of Sat 5 Dec 2026, 17:22; fluid-gl.js, setSpecks). On a dark ground a speck
// is a warm white that glints; on a light one white would not show, and it is a dark grain, with no ring to its glint.
const SPECK_NIGHT = { tint: [1, 0.97, 0.86], rest: 0.7, halo: 0.3 };
const SPECK_DAY = { tint: [0.13, 0.11, 0.08], rest: 0.7, halo: 0 };
/** A speck's radius is held between these, in the surface's units (a pixel or so at the middle of the picture, and two): a rosette's nozzle is wide, a small triangle's is fine. */
const SPECK_LEAST = 0.006, SPECK_MOST = 0.0125;
/**
 * How many specks a surface has (a part counts: fluid-gl.js): TUNE.specks to a unit of the area of the piece the ink
 * is kept on, which is the whole of a hyperbolic surface and one of a flat pattern's equal pieces. Every copy of
 * that piece in the picture shows them, so the picture has as many to a unit of area on any surface.
 */
/**
 * The pencil in the Jets paints narrower than in the Fluid print: 0.7 of that brush (his note of Sun 6 Dec 2026,
 * 07:08, on 4∗2: "when I edit the jets, the splotches I give are too large. Make them smaller, like maybe, maybe
 * make them, uh, thirty percent smaller").
 */
export const JETS_PEN = 0.7;
/**
 * The Jets' pencil, beside its width (JETS_PEN): `ink`, how wide its ink is laid, as a part of the reach of its
 * push (a jet's ink is narrower than its nozzle, which is what gives it an edge); `reach`, the reach of the push,
 * as a part of what it is; `push`, how hard, likewise. All 1: the pencil as he has it. Its size is his, three
 * times over: "make them, uh, thirty percent smaller" (6 Dec), "way too thick" on a phone (7 Dec), "a tiny, tiny
 * thing" zoomed out (8 Dec), and the checks of those notes hold it.
 *
 * His note of Fri 11 Dec 2026, 23:05: "the drawing turbulence are kind of diffuse. I want to have it behave more
 * like the jets ... sharper edges ... instead of having a flow go from the thing, so maybe it should follow the
 * tip a little bit." That asks for an edge, not for another size. An edge at this size needs another profile of
 * ink in the engine's shaders (five of them lay ink: a splat with a push is laid soft, one without is laid hard
 * and slowly), which is not written. What can be had with what there is: the ink laid narrower than the push.
 * Stills of one stroke on ×× (ink 1, 0.5 and 0.4; reach 1, 0.75 and 0.6) show the ink half as wide with an
 * edge, a ribbon a second later where the pencil as it is leaves a wash; and it is half the size he approved.
 * So it is not the pencil: it is an option of the address, `opt=pen.ink:0.5`, for him to try and say.
 */
export const JETS_PEN_LOOK = Object.freeze({ ink: 1, reach: 1, push: 1 });
defineFlag('pen.ink', 1, { type: 'number', min: 0.3, max: 1, desc: 'The Jets\' pencil: how wide its ink is laid, as a part of the reach of its push (1: as wide, the pencil as it is)' });
/**
 * The least the pencil's ink is wide on the screen (its radius, CSS px) where it is laid narrower than the push,
 * and never wider than the push: zoomed out on the iPad, or on a phone's wallpaper, the tile bounds the pencil
 * at under 5 px, and half of that is what his note of Tue 8 Dec 2026 called tiny.
 */
export const JETS_PEN_LEAST_PX = 3;

export function speckCount(domain, perArea = JET_TUNE.specks) {
  if (!domain || domain.kind === 'S' || !(perArea > 0)) return 0;
  // (a colouring or a timing is on, tc-kernel.js: the ink is kept on several copies of the surface's own piece, and
  // the specks are as many to a unit of area as without it)
  if (domain.tc && domain.tc.base) return Math.min(SPECK_N, speckCount(domain.tc.base, perArea) * (domain.kind === 'E' ? domain.tcCells || 1 : domain.tc.N));
  let area = Number.isFinite(domain.area) && domain.area > 0 ? domain.area : 2.5;
  if (domain.kind === 'E') {
    // (a rosette's fluid is the round middle of its square)
    if (domain.rosette) area = Math.PI * 0.25 * domain.rosette.fade * domain.rosette.fade * area;
    area /= Math.max(1, Array.isArray(domain.syms) ? domain.syms.length : 1);
  }
  return Math.max(0.35, Math.min(SPECK_N, perArea * area));
}

function domainTopologyKey(m, shapeKey) {
  if (!m || !shapeKey) return '';
  if (m.kind === 'H') {
    const p1 = shapeKey.indexOf('|'), p2 = p1 >= 0 ? shapeKey.indexOf('|', p1 + 1) : -1, p3 = p2 >= 0 ? shapeKey.indexOf('|', p2 + 1) : -1;
    return p3 >= 0 ? shapeKey.slice(0, p3) : shapeKey;
  }
  if (m.kind === 'E') {
    // (a colouring or a timing is on: the fluid's torus is another one, tcKeySuffix)
    return 'E|' + String(m.euclid && m.st ? (m.st.key || '') : (m.st && Array.isArray(m.st.pair) ? m.st.pair.join(',') : '')) + tcKeySuffix(m);
  }
  return shapeKey;
}

function hsvToRgb(h, s, v) {
  const x = (((h % 1) + 1) % 1) * 6, i = Math.floor(x), f = x - i;
  const p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
  return i === 0 ? [v, t, p] : i === 1 ? [q, v, p] : i === 2 ? [p, v, t] : i === 3 ? [p, q, v] : i === 4 ? [t, p, v] : [v, p, q];
}

/** Map a point from a prior frame's picture coordinates (`prevPt` under `prevPic`) into the current picture (`curPic`). */
function mapHeldPrevPt(m, domain, prevPt, prevPic, curPic) {
  if (!m || !domain || !prevPt || !prevPic || !curPic || prevPic.kind !== curPic.kind) return null;
  const before = picToDomBefore(curPic, prevPic, domain);
  if (!before) return null;
  if (curPic.kind === 'H') {
    const pPrev = prevPt.p || (prevPt.z ? fromDisc(prevPt.z[0], prevPt.z[1]) : null);
    if (!pPrev) return null;
    const q = apply(before.M, pPrev);
    const pNow = unitPt(apply(inv(curPic.M), q));
    if (!pNow || !pNow.every(Number.isFinite) || !(pNow[2] >= 1) || pNow[2] > 1e4) return null;
    const k = 1 / (1 + pNow[2]);
    return { p: pNow, z: [pNow[0] * k, pNow[1] * k] };
  }
  if (curPic.kind === 'E') {
    const pPrev = prevPt.p || (prevPt.z ? [prevPt.z[0], prevPt.z[1], 1] : null);
    if (!pPrev) return null;
    const w = apply(before.Vi, pPrev);
    const pNow = apply(m.st.view, w);
    if (!pNow || !Number.isFinite(pNow[0]) || !Number.isFinite(pNow[1])) return null;
    return { p: [pNow[0], pNow[1], 1], z: [pNow[0], pNow[1]] };
  }
  if (curPic.kind === 'S') {
    const pPrev = prevPt.p;
    if (!pPrev || pPrev.length < 3) return null;
    const A = curPic.view, B = before.view;
    if (!A || !B) return null;
    const q0 = B[0] * pPrev[0] + B[3] * pPrev[1] + B[6] * pPrev[2];
    const q1 = B[1] * pPrev[0] + B[4] * pPrev[1] + B[7] * pPrev[2];
    const q2 = B[2] * pPrev[0] + B[5] * pPrev[1] + B[8] * pPrev[2];
    const r0 = A[0] * q0 + A[1] * q1 + A[2] * q2;
    const r1 = A[3] * q0 + A[4] * q1 + A[5] * q2;
    const r2 = A[6] * q0 + A[7] * q1 + A[8] * q2;
    const len = Math.hypot(r0, r1, r2);
    if (!(len > 1e-9)) return null;
    const pNow = [r0 / len, r1 / len, r2 / len];
    return { p: pNow, z: [pNow[0], pNow[1]] };
  }
  return null;
}

function paintPtDist(kind, a, b) {
  if (!a || !b || !a.p || !b.p) return 0;
  if (kind === 'H') return dist(a.p, b.p);
  if (kind === 'S') return Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]);
  return Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1]);
}

/**
 * Create the Fluid & Jets controller.
 *
 * `deps`:
 *   canvas, stage2, fluidBarEl, fluidBtns
 *   getModel(), getPrintKind(), getChartKind(), getUhpAngle(), isDark(), isShown2(), isDecomposing()
 *   getProgramme()?   what the Jets' engine is fed while getPrintKind() says `jets`: `jets` (where there is none),
 *                     or `waves`, the Ripples print (waves.js), which has the Jets' place on the page and a renderer
 *                     of its own (waves-gl.js): the engine rests
 *   getDisc(), hitAt(p, unit), choose(item), promote(item)
 *   onSetPrint(kind), onPaneOff(), request(reason?), perf?
 */
export function createFluidLoop(deps) {
  const perf = deps.perf || defaultPerf;
  const reqFrame = deps.request || defaultRequest;
  const scheduleLater = typeof deps.later === 'function'
    ? deps.later
    : (typeof window !== 'undefined' ? defaultLater : null);
  const unscheduleLater = typeof deps.cancelLater === 'function'
    ? deps.cancelLater
    : (typeof window !== 'undefined' ? defaultCancelLater : null);
  const stage2 = deps.stage2 || null;
  const fluidBarEl = deps.fluidBarEl || null;
  const fluidBtns = deps.fluidBtns || [];
  const isPrintPaused = deps.isPrintPaused || (() => false);

  // Shared Fluid & Jets state
  let fluidMode = 'draw';
  let jetsMode = 'pan'; // the Jets start in pan; draw icon toggles pen mode
  let clocksMode = 'pan'; // the Clocks start in pan; draw icon toggles pen mode
  let hasOverlayInk = false;
  const inkMode = () => {
    const k = deps.getPrintKind();
    return k === 'jets' ? jetsMode : k === 'clocks' ? clocksMode : fluidMode;
  };
  const penScale = () => (deps.getPrintKind() === 'jets' || deps.getPrintKind() === 'clocks' ? JETS_PEN : 1);
  const PEN = { ...JETS_PEN_LOOK };                           // (tools may try other numbers: jetsTune({ pen }))
  const penOf = (push = 1) => (deps.getPrintKind() === 'jets' || deps.getPrintKind() === 'clocks'
    ? { radiusScale: JETS_PEN * PEN.reach, forceScale: push * PEN.push * brushKick(), inkScale: PEN.ink < 1 ? PEN.ink : flag('pen.ink'), inkLeastPx: JETS_PEN_LEAST_PX }
    : { radiusScale: 1, forceScale: push });
  let jetsLook = setJetLook('glow');
  let styleOverrides = {};
  const styledJets = () => deps.getPrintKind() === 'jets' && !isWaves();
  const brushKick = () => styledJets() ? styleOverrides.kick ?? 1 : 1;
  const getJetStyle = () => ({ ...defaultJetStyle(jetsLook), ...styleOverrides });
  function setJetStyle(patch, quiet = false) {
    styleOverrides = jetOverrides(jetsLook, styleOverrides, patch);
    if (!quiet) {
      if (styledJets()) applyEngineTuning('jet-style');
      deps.onJetStyle?.();
    }
    return getJetStyle();
  }
  let jetsViscosity = JETS_VISCOSITY;
  let jetsMultiscale = MULTISCALE_DEFAULT; // page-wide multiscale toggle (ONE_SCALE when false)
  let fluidDomain = null;
  let fluidDomainKey = '';
  let fluidDomainTopo = '';
  let fluidOverlayDirty = true;
  let fluidNeedsRender = true;
  let jetSet = null;
  let wellPlan = null, requestedWells = null;
  let scheduleProblem = '', feedbackProblem = '', statusUid = -1, nextFeedbackCheck = 0;
  // Keep an unsuccessful plan's reason with the committed picture. A different
  // print can ask the shared planner for the same surface at a higher limit.
  function scheduleStatus(m, set) {
    if (!set || set.waves || !tcAddressText(m)) return '';
    const tc = fluidDomain?.tc;
    if (!tc) return 'No solution found. ' + (tcInfo().problem || 'These offsets could not be applied.');
    if (tc.holdProblem) return tc.holdProblem;
    const perSource = new Map();
    for (const j of set.jets) perSource.set(j.src, (perSource.get(j.src) || 0) + 1);
    const partial = [...perSource.values()].some(n => n !== tc.N)
      ? 'No complete loop found. Some jet copies could not be placed.' : '';
    // (a symmetry that turns time round is no law of a flow, which loses its motion to friction whichever way its
    //  film is run: the sources keep it, each copy running its round backwards, and the flow is held to the
    //  symmetries that keep time's direction. Said on the picture, as every constraint the flow cannot keep is;
    //  and where the sources themselves are not all placed, that is said, for then they do not keep it either.
    //  Where the engine can, the copies whose value turns time round show the fluid of the others as a film run
    //  backwards, and nothing need be said: fluid-turn-gl.js. A sphere, a frieze and a rosette have the sources alone.)
    if (tc.turns) return partial || (turnFor(fluidDomain) ? '' : 'Only the sources follow the time reversal. The fluid does not run backwards on this surface yet.');
    if (!tc.hold || fluidDomain.frieze || fluidDomain.rosette)
      return 'Only the sources follow the offsets. Flow feedback is unavailable here.';
    return partial;
  }
  function loopProblem() {
    if (statusUid !== tcUid() || !jetSet || deps.getPrintKind() !== 'jets') return '';
    return scheduleProblem || feedbackProblem || wellPlan?.problem(jetSet.wells) || '';
  }
  function checkFeedback() {
    const tc = fluidDomain?.tc;
    if (!tc || (!tc.hold && !turnWanted()) || !jetSet || jetSet.waves || jetClock < nextFeedbackCheck) return;
    nextFeedbackCheck = jetClock + 0.5;
    // (a card that cannot keep the film: said once it is known, and the sources go on following the reversal alone)
    const turned = turnWanted() ? fluidGL.turnStats() : null;
    const message = (turned && turned.stuck ? 'Only the sources follow the time reversal. ' + turned.problem : '')
      || (tc.hold ? fluidGL.holdStats?.()?.problem : '') || '';
    if (message !== feedbackProblem) {
      feedbackProblem = message;
      deps.onLoopStatus?.();
    }
  }
  let jetClock = 0;
  let needsSeed = false, seedRemaining = 0, brushPending = false;
  // "Time + Color" with a time reversal, the Jets: the copies of the piece whose value turns time round show the
  // fluid of the others as a film run backwards (fluid-turn-gl.js), and the two are found together by the solve
  // (tc-turn.js, TURN_SOLVE): the fluid run on at several steps to a frame, with a bar that says how far it has come.
  //   turnGain    how much of the film is shown: nothing till the engine holds a period of it, then all of it
  //   turnBack    for each jet, whether its copy is one that is shown as a film: its nozzle then lays nothing
  //   solveLeft   the steps the solve has still to take, of solveTotal; solveArmedAt: when a piece that wants a
  //               solve came (the solve begins once it has stood a while: not under a slider), or -1
  let turnGain = 0, turnClockWas = 0, turnBack = null;
  let solveLeft = 0, solveTotal = 0, solveArmedAt = -1, solveFrameAt = 0, solveBeganAt = 0, solveToldAt = 0, solvePace = null, solveSaid = -1, solveDueMs = 1000 / 60;
  let solveDropped = false;                           // (the last solve was given up for a new piece, not run to its end)
  const solveSubs = new Set();
  const turnWanted = () => deps.getPrintKind() === 'jets' && !isWaves() && !!turnFor(fluidDomain);
  const solveState = () => ({
    active: solveLeft > 0, label: 'Solving the time reversal', doneLabel: 'Time reversal solved', counts: false,
    aria: 'Progress of the time reversal solve', total: solveTotal, done: Math.max(0, solveTotal - solveLeft), dropped: solveDropped && solveLeft <= 0,
    elapsedMs: solveLeft > 0 ? Math.max(0, readRealNow() - solveBeganAt) : 0,
  });
  /** The bar hears of the solve where it begins and ends, and at every twentieth of it. */
  function solveSay(force = false) {
    const part = solveLeft > 0 && solveTotal > 0 ? Math.floor((20 * (solveTotal - solveLeft)) / solveTotal) : -1;
    if (!force && part === solveSaid) return;
    solveSaid = part;
    if (!solveSubs.size) return;
    const snap = solveState();
    for (const fn of solveSubs) { try { fn(snap); } catch { /* a listener's own */ } }
  }
  /** What the progress bar listens to (shader-progress-ui.js): { subscribe(fn, { immediate }), getState() }. */
  const turnSolveProgress = {
    getState: solveState,
    subscribe(fn, { immediate = false } = {}) {
      if (typeof fn !== 'function') return () => {};
      solveSubs.add(fn);
      if (immediate) fn(solveState());
      return () => solveSubs.delete(fn);
    },
  };
  function solveBegin(steps) {
    solveLeft = solveTotal = Math.max(1, steps | 0);
    solveDropped = false;
    solveArmedAt = -1; solveFrameAt = 0; solveBeganAt = solveToldAt = readRealNow();
    // (a device under a finger takes fewer steps a frame: the film's own word for it, by which it is sized too)
    solvePace = createTurnPace(!!fluidGL.turnStats().touch);
    // (the page is told, now, twice a second while the solve runs and at its end: its frames are no measure of the
    // device, and a picture that runs on several steps a frame is no fault of the picture's)
    deps.onTurnSolve?.();
    solveSay(true);
  }
  function solveEnd() {
    if (solveLeft <= 0 && solveArmedAt < 0) return;
    const was = solveLeft > 0;
    solveLeft = 0; solveArmedAt = -1;
    if (was) { solveDropped = true; solveSay(true); }
  }
  /** Before each step of the fluid: the film's clock, and how much of the film is shown. */
  function turnDrive() {
    if (typeof fluidGL.setTurn !== 'function') return;
    if (!turnWanted()) {
      if (turnGain !== 0 || turnClockWas !== -1) { turnGain = 0; turnClockWas = -1; fluidGL.setTurn({ on: false, gain: 0 }); }
      return;
    }
    const st = fluidGL.turnStats();
    const gone = turnClockWas < 0 ? 0 : Math.max(0, Math.min(0.1, jetClock - turnClockWas));
    turnClockWas = jetClock;
    turnGain = st.ready ? Math.min(1, turnGain + gone / TURN_SOLVE.ramp) : 0;
    fluidGL.setTurn({ on: true, clock: jetClock, gain: turnGain, flip: 0, nozzle: jetSet && jetSet.radius > 0 ? jetSet.radius : 0 });
  }
  const paintShines = new Map();
  let shineListDirty = false;
  const discSize = () => {
    const r = deps.getDisc && deps.getDisc()?.rect();
    return { W: r && r.width > 0 ? r.width : 1, H: r && r.height > 0 ? r.height : 1 };
  };
  const syncPaintShine = (now) => {
    if (typeof fluidGL.setPaintShine !== 'function' || (paintShines.size === 0 && !shineListDirty)) return;
    const out = [], { W, H } = discSize();
    for (const [pid, s] of paintShines) {
      const age = (now - s.t) * 0.001, strength = s.strength * Math.exp(-age / 0.16);
      if (!(age >= 0 && age <= 0.45) || !(s.lx >= 0 && s.lx <= W && s.ly >= 0 && s.ly <= H) || strength < 0.04) {
        paintShines.delete(pid);
      } else {
        out.push({ u: s.lx / W, v: 1 - s.ly / H, radUv: s.radUv, strength, r: s.rgb[0], g: s.rgb[1], b: s.rgb[2] });
      }
    }
    shineListDirty = out.length > 0;
    fluidGL.setPaintShine(out);
  };
  const notePaintShine = (pid, lx, ly, rgb, isTap = false) => {
    if (!Array.isArray(rgb) || !Number.isFinite(lx) || !Number.isFinite(ly)) return;
    const { W, H } = discSize();
    paintShines.set(pid, { lx, ly, rgb, radUv: Math.max(0.025, Math.min(0.085, 22 / Math.max(120, Math.min(W, H)))), strength: isTap ? 1.25 : 1.05, t: readRealNow() });
    shineListDirty = true;
  };
  const isWaves = () => typeof deps.getProgramme === 'function' && deps.getProgramme() === 'waves';
  // (the Ripples, `waves`, use waves-gl.js, and have no pencil)
  const pencilHere = () => !isWaves();
  /** For the checks and for stills: the Ripples' clock stands at a moment that was asked for (fn.waves().seek). */
  let wavesHeld = false;
  const buildSet = (m, domain) => (isWaves()
    ? buildWaves(m, domain, null, jetSet && jetSet.waves ? jetSet : null)
    : buildJets(m, domain));
  /** A new set takes the old one's place: the jets keep their strength (jets.js), the pebbles their time. */
  const carrySet = (prev, next) => (next && next.waves ? carryWaves(prev, next) : carryJets(prev, next));

  // Keep the natural layout when no count was chosen. Apply the current
  // choice at commit, even if a slider rebuild started before the choice.
  function installSet(m, set) {
    wellPlan = set && !set.waves ? jetWellPresets(set, fluidDomain, sigToken(m)) : null;
    if (wellPlan && requestedWells !== null) set = { ...set, wells: applyWellCount(requestedWells) };
    jetSet = set && carrySet(jetSet, set);
    turnBack = null;
    const turn = jetSet && !jetSet.waves ? turnFor(fluidDomain) : null;
    if (turn) {
      const vals = fluidDomain.tc.vals;
      turnBack = jetSet.jets.map((j) => (vals[j.tcv] && vals[j.tcv].r ? 1 : 0));
      if (turn.p && turn.hues === undefined) turn.hues = turnHues(fluidDomain.tc.n, turn.p, tcInk);
    }
    statusUid = tcUid();
    scheduleProblem = scheduleStatus(m, jetSet);
    feedbackProblem = '';
    nextFeedbackCheck = 0;
    deps.onJetWells?.();
  }

  function applyWellCount(count) {
    const wells = wellPlan.choose(count);
    requestedWells = wells.length === wellPlan.natural ? null : wells.length;
    return wells;
  }

  function getJetWells() {
    return wellPlan ? { counts: wellPlan.counts.slice(), count: jetSet.wells.length, natural: wellPlan.natural } : null;
  }

  function setJetWells(count) {
    if (!wellPlan || (count !== null && !wellPlan.counts.includes(count))) return getJetWells();
    const wells = applyWellCount(count);
    if (jetSet.wells !== wells) {
      jetSet = carryJets(jetSet, { ...jetSet, wells });
      fluidNeedsRender = true;
      deps.onJetWells?.();
      reqFrame('jet-wells');
    }
    return getJetWells();
  }

  // Fluid shutter state (his note of Fri 4 Dec 2026: motion blur on scroll in Fluid & Jets)
  let fluidWas = null;
  let lastShutHold = null;
  let lastRenderedShut = false;
  const fluidShutLog = { shut: 0, apart: 0, most: 8 };
  const SHUT_MOST = { top: 8, least: 3, late: 0, fine: 0, wait: 240 };
  const shutMostIn = { was: null, p: null, SHUT_MOST, fluidShutLog }, shutMostOut = { top: 0, least: 0, late: 0, fine: 0, wait: 0, most: 0 };

  const ZOOM_SETTLE_MS = 160;
  let lastSeenZoom = null, lastZoomAt = -1e9, zoomSettleTimer = 0;

  // Slider domain pacing state
  let stepFrame = 0, lastDomainRebuildFrame = -999, lastDomainKeyChangeFrame = -999;
  let lastSeenDomainKey = '', deferredDomainPending = false, pendingOldPicToDom = null;
  let stagedRebuild = null, slackQueued = false, pendingSlackMs = 0;
  let slackSlices = 0, slackTotalMs = 0, slackMaxMs = 0, lastUiKey = '';
  // (what the rebuild that is staged has taken so far, and what the last whole one took: slider-pace.js goes by it)
  let rebuildCostMs = 0, lastRebuildCostMs = null, slackCommits = 0;

  let stepTick = 0, accumDt = 0;

  let motionEnv = 0, motionPeak = 0, motionRestMs = 0, lastFramePx = 0;

  const paintHue = new Map(), pendingPaintMoves = new Map(), heldPaint = new Map();
  let nextPaintHue = 0.08, paintStrokeCount = 0, paintSplatCount = 0;
  let paintRadius = 0, paintForce = 1, paintSpeed = null;
  let pickCount = 0, pickSeen = null, pickInk = null, pickLate = 0, paintLast = null, paintSpark = null, paintSparked = 0, paintInkRadius = 0;

  function fluidStrokeRgb(entry, advance = false) {
    if (entry && entry.ink) return entry.ink;
    if (entry && entry.dark) return styledJets() && deps.isDark?.() ? [0, 0, 0] : DARK_FLUID_INK;
    let hue = entry ? entry.hue : nextPaintHue;
    if (advance) {
      hue = (hue + 0.008) % 1;
      if (entry) entry.hue = hue;
    }
    return hsvToRgb(hue, 0.88, 0.95);
  }

  // Register perf stages upfront so column-major Float64Arrays are preallocated once
  const spanDomain = perf.registerStage('fluid.domain');
  const spanDomainSlack = perf.registerStage('fluid.domain.slack');
  const spanJetsFeed = perf.registerStage('jets.feed');

  // Policy-free drsScale override cache (zero per-frame allocations)
  let drsOverride = null;
  const refreshDrsOverride = () => {
    const d = knobDefs()['fluid.drsScale'];
    drsOverride = d && (d.isForced || d.value !== d.def) ? d.value : null;
  };

  const getKnobForGl = (name) => {
    if (name === 'fluid.drsScaleOverride') return drsOverride;
    return knob(name);
  };

  const handleShadersReady = () => {
    fluidNeedsRender = true;
    fluidOverlayDirty = true;
    reqFrame('shaders-ready');
  };
  const fluidGL = createFluidGL(deps.canvas, {
    perf,
    getKnob: getKnobForGl,
    asyncCompile: !!deps.asyncCompile,
    onReady: handleShadersReady,
  });
  const wavesGL = createWavesGL(deps.canvas, {
    asyncCompile: !!deps.asyncCompile,
    onReady: handleShadersReady,
  });
  /** Whether what draws this print is up: the fluid's engine, or under the Ripples their own renderer. */
  const engineLive = () => (isWaves() ? wavesGL.isActive() : fluidGL.isActive());
  /** One of the two is shown, or neither. */
  const showEngine = (on) => {
    const waves = !!on && isWaves();
    wavesGL.setVisible(waves);
    fluidGL.setVisible(!!on && !waves);
  };

  // Register policy-free Fluid quality knobs (defaulting to exact current device values)
  const glInitStats = fluidGL.stats();
  const baseIters = glInitStats.pressureIters;
  const isPhoneGl = !!glInitStats.isPhone;
  const isTabletGl = !isPhoneGl && ((typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) || (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1));
  // (what the levers of src/plan-fluid-loop.js are handed of the device: the view of the engine's own phone flag as its
  // stats hold it, with no touch and no class; that file's head says why)
  const devLoop = deviceView(glInitStats);
  // (for the shutter's taps: the loop's own tablet, as it is read from the browser above, goes to the lever)
  const tapsIn = { knobCap: 0, fluidShutLog, isTabletGl, fastShut: false, px: 0 };
  defineKnob('fluid.pressureIters', [14, 10, 8, 6, 5, 4], baseIters);
  defineKnob('fluid.dyeAdvect', ['maccormack', 'semilag'], 'maccormack');
  defineKnob('fluid.displayFilter', ['catmull', 'bilinear'], 'catmull');
  defineKnob('fluid.shutterTaps', [8, 6, 4, 2, 0], 8);
  defineKnob('fluid.stepRate', [1, 2], 1);
  defineKnob('fluid.drsScale', [1, 0.85, 0.75, 0.62, 0.5], 1);
  refreshDrsOverride();
  onKnobsChange((changed) => {
    if ('fluid.drsScale' in changed) refreshDrsOverride();
  });

  const isFluidPrint = () => {
    const k = deps.getPrintKind();
    return k === 'fluid' || k === 'jets';
  };
  const isClocksOverlay = () => deps.getPrintKind() === 'clocks' && !isWaves();
  const usesFluidLayer = () => isFluidPrint() || isClocksOverlay();
  const overlayEngaged = () => isClocksOverlay() && (clocksMode === 'draw' || hasOverlayInk);
  const isOverlayActive = () => isClocksOverlay() && !!fluidDomain && fluidGL.isActive() && (hasOverlayInk || paintHue.size > 0 || pendingPaintMoves.size > 0 || heldPaint.size > 0);

  const isJetsOn = () => deps.getPrintKind() === 'jets' && !!fluidDomain && !!jetSet && (jetSet.jets.length > 0 || (jetSet.wells && jetSet.wells.length > 0) || (!!jetSet.rays && jetSet.rays.length > 0) || (!!jetSet.waves && jetSet.sites.length > 0));

  function syncFluidUI() {
    const printKind = deps.getPrintKind();
    const isFluid = isFluidPrint() && !!fluidDomain;
    const isClocks = isClocksOverlay() && !!fluidDomain;
    const isJets = isFluid && printKind === 'jets';
    const curMode = inkMode();
    lastUiKey = `${printKind}|${isFluid || isClocks ? 1 : 0}|${curMode}`;
    if (stage2) {
      stage2.dataset.print = printKind;
      stage2.dataset.fluidMode = curMode;
      // (which of the two canvases shows: page.css)
      stage2.dataset.programme = isJets && typeof deps.getProgramme === 'function' ? deps.getProgramme() : '';
    }
    if (fluidBarEl) fluidBarEl.hidden = !(isFluid || isClocks) || !pencilHere();          // (the Jets and Clocks have the pencil too, not pressed until it is; the Ripples have none)
    for (const b of fluidBtns) {
      b.setAttribute('aria-pressed', String(b.dataset.fluidMode === curMode));
      if (b.dataset.fluidToggle === undefined) continue;
      const says = curMode === 'draw' ? 'Drawing: a drag paints.' : 'Draw: a drag slides the picture now.';
      b.title = `${says} Tap to ${curMode === 'draw' ? 'slide the picture instead' : 'paint with it instead'}.`;
      b.setAttribute('aria-label', `${says} Press to ${curMode === 'draw' ? 'slide the picture instead' : 'paint with it instead'}.`);
    }
    const c2 = deps.canvas;
    if (c2) {
      c2.setAttribute(
        'aria-label',
        isJets && isWaves()
          ? 'The pattern, ripples: a pebble falls on each special place of the surface in turn, and its rings spread over the water at one speed, in the colour of that kind of place. Drag to slide it. With the scissors on, tap a feature to choose it.'
          : isClocks
          ? (clocksMode === 'draw'
            ? 'The pattern, clocks: each scroll sweeps out its time, and you can paint in its colour on top. Drag to paint in the turbulence layer. With the scissors on, tap a feature to choose it.'
            : 'The pattern, clocks. Drag to slide it. With the scissors on, tap a feature to choose it.')
          : isJets
          ? (jetsMode === 'draw'
            ? 'The pattern, jets: every feature of the surface streams ink into a fluid simulation. Drag to paint more of it. With the scissors on, tap a feature to choose it.'
            : 'The pattern, jets: every feature of the surface streams ink into a fluid simulation. Drag to slide it. With the scissors on, tap a feature to choose it.')
          : isFluid
          ? (fluidMode === 'draw'
            ? 'The pattern, fluid simulation. Drag to paint symmetric fluid on the surface. With the scissors on, tap a feature to choose it.'
            : 'The pattern, fluid simulation. Drag to slide it. With the scissors on, tap a feature to choose it.')
          : printKind === 'draw'
          ? 'The pattern, your drawing: what is drawn in one copy of the surface stands in every copy. With a tool of the Draw bar, drag to draw, to rub out, or to stand a wheel, a cannon or a pulse; with its hand, drag to slide the picture. Two fingers always slide it.'
          : 'The pattern. Drag to slide it. With the scissors on, tap a collar or a belt to choose that feature.',
      );
    }
    deps.onUiSync?.();
  }

  /**
   * The engine's numbers under the Jets, on this domain. A rosette's plane has no ground to fill: it is dark where no
   * ink has come, and its ink thins out towards the edge of its fluid. A seep would lay a dim floor all the way to
   * that edge and draw it as a line.
   */
  const jetFade = () => strokeRound.dyeFade(styledJets() && styleOverrides.trail != null
    ? jetDyeFade(styleOverrides.trail) : JET_ENGINE.dyeFade);
  const jetEngineFor = (domain) => ({
    ...JET_ENGINE, viscosity: jetsViscosity, multiscale: jetsMultiscale, dyeOnly: false,
    seep: (domain && (domain.rosette || domain.hasFunnel)) || isClocksOverlay()
      || (styledJets() && deps.isDark?.() && jetsLook === 'glow') ? 0 : JET_ENGINE.seep,
    curl: styledJets() ? styleOverrides.curl ?? JET_ENGINE.curl : JET_ENGINE.curl,
    dyeFade: jetFade(),
  });
  /** What the Fluid print is told beyond its own numbers: the two things the list of prints sets for every ink. */
  const fluidTuning = () => ({ viscosity: jetsViscosity, multiscale: jetsMultiscale, dyeOnly: false });

  const retuningIn = { printKind: '', jetsTuning: null, fluidTuning: null };
  const applyEngineTuning = (reason) => {
    if (!usesFluidLayer()) return;
    if (isClocksOverlay() && !overlayEngaged()) { reqFrame(reason); return; }
    retuningIn.printKind = isClocksOverlay() ? 'jets' : deps.getPrintKind();
    retuningIn.jetsTuning = jetEngineFor(fluidDomain); retuningIn.fluidTuning = fluidTuning();
    const tuned = engineRetuning(devLoop, retuningIn);
    fluidGL.setTuning(isClocksOverlay() ? { ...tuned, seep: 0 } : tuned);
    fluidNeedsRender = true;
    reqFrame(reason);
  };

  /** Set normalized fluid/jets viscosity in [0, 1] (default JETS_VISCOSITY). */
  function setViscosity(v) {
    const next = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : JETS_VISCOSITY;
    jetsViscosity = next;
    JET_ENGINE.viscosity = next;
    applyEngineTuning('jets-viscosity');
    return jetsViscosity;
  }

  const getViscosity = () => jetsViscosity;

  function setMultiscale(on) {
    jetsMultiscale = typeof on === 'boolean' ? on : MULTISCALE_DEFAULT;
    applyEngineTuning('jets-multiscale');
    return jetsMultiscale;
  }

  const getMultiscale = () => jetsMultiscale;

  /**
   * The Ripples' colours: `kind`, one for each kind of feature (how the page opens), or `own`, every feature its
   * own (waves.js, WAVE_TUNE.inks). The page's, like the viscosity: it stays while surfaces and prints change. The
   * rings that are in the water take the new colours at once.
   */
  function setWaveInks(mode, quiet = false) {
    const next = mode === 'own' ? 'own' : 'kind';
    if (next !== WAVE_TUNE.inks) {
      WAVE_TUNE.inks = next;
      const m = deps.getModel();
      if (isWaves() && fluidDomain && m) { jetSet = carrySet(jetSet, buildSet(m, fluidDomain)); fluidNeedsRender = true; if (!quiet) reqFrame('wave-inks'); }
    }
    return WAVE_TUNE.inks;
  }
  const getWaveInks = () => (WAVE_TUNE.inks === 'own' ? 'own' : 'kind');

  /** Put a look of the Jets on (`glow` or `fill`). The ink that is in the picture stays, and goes on under the new rule. */
  function setJetsLook(name, quiet = false) {
    const next = name === 'fill' ? 'fill' : 'glow';
    if (next !== jetsLook || JET_TUNE.flash !== (next === 'glow' ? 1 : 0)) {
      jetsLook = setJetLook(next);
      if (deps.getPrintKind() === 'jets') { fluidGL.setTuning(jetEngineFor(fluidDomain)); fluidNeedsRender = true; reqFrame('jets-look'); }
    }
    syncFluidUI();
    if (!quiet && deps.onJetsLook) deps.onJetsLook(jetsLook);
    return jetsLook;
  }

  function activateClocksGL(dom, preserve = false, remapM = null) {
    if (!dom) return;
    if (!fluidGL.isActive()) showEngine(true);
    tuningIn.printKind = 'jets'; tuningIn.jetsTuning = jetEngineFor(dom); tuningIn.fluidTuning = fluidTuning();
    const tuned = engineTuning(devLoop, tuningIn);
    fluidGL.setTuning({ ...tuned, seep: 0 });
    fluidGL.setDomain(dom, {
      jetGrid: null,
      preserve: !!(preserve && hasOverlayInk),
      remapM,
      burst: false,
      chart: typeof deps.getChartKind === 'function' ? deps.getChartKind() : undefined,
    });
    if (!preserve || !hasOverlayInk) fluidGL.clear();
  }

  function setFluidMode(mode) {
    if (mode !== 'draw' && mode !== 'pan') return;
    if (!pencilHere() && mode === 'draw') return;                           // (water takes no ink, and the Geodesics have no pencil)
    if (mode === inkMode()) { syncFluidUI(); return; }
    const k = deps.getPrintKind();
    if (k === 'jets') jetsMode = mode;
    else if (k === 'clocks') clocksMode = mode;
    else fluidMode = mode;
    const disc = deps.getDisc ? deps.getDisc() : null;
    if (mode === 'draw') {
      if (disc) disc.stop();
      if (k === 'clocks') {
        const dom = ensureFluidDomain(false);
        if (dom && !fluidGL.isActive()) activateClocksGL(dom, false, null);
      }
    } else {
      forgetPicks(); paintHue.clear(); pendingPaintMoves.clear(); heldPaint.clear();
      if (k === 'clocks' && !hasOverlayInk) showEngine(false);
    }
    syncFluidUI();
    reqFrame('fluid-mode');
  }

  for (const b of fluidBtns) b.addEventListener('click', () => setFluidMode(b.dataset.fluidToggle !== undefined ? (inkMode() === 'draw' ? 'pan' : 'draw') : b.dataset.fluidMode));

  function captureOldPicToDom() {
    const m = deps.getModel();
    if (!usesFluidLayer() || !m || m.kind !== 'H' || !fluidDomain || fluidDomain.kind !== 'H') return null;
    return picToDomMatrix(m, fluidDomain);
  }

  function cancelSliderSlack() {
    if (slackQueued && unscheduleLater) unscheduleLater('fluid.domain');
    slackQueued = false;
    stagedRebuild = null;
  }

  function clearDeferredDomain() {
    cancelSliderSlack();
    deferredDomainPending = false;
    pendingOldPicToDom = null;
  }

  function resetDomainEmpty(nextKey) {
    fluidDomain = null;
    fluidDomainKey = nextKey;
    fluidDomainTopo = '';
    jetSet = wellPlan = null;
    deps.onJetWells?.();
    clearDeferredDomain();
    showEngine(false);
    syncFluidUI();
    return null;
  }

  const tuningIn = { printKind: '', jetsTuning: null, fluidTuning: null }, burstIn = { printKind: '' };
  function commitDomain(m, next, nextKey, nextTopo, preserve, remapM, prebuiltJets = null) {
    strokeRound.clear();                                        // (they were laid out in the piece that goes)
    fluidDomain = next;
    fluidDomainKey = nextKey;
    fluidDomainTopo = nextTopo;
    lastDomainRebuildFrame = stepFrame;
    const printKind = deps.getPrintKind();
    installSet(m, printKind === 'jets' ? prebuiltJets || buildSet(m, next) : null);
    if (printKind === 'clocks') {
      if (overlayEngaged() && !isWaves()) activateClocksGL(next, preserve, remapM);
      needsSeed = false;
      seedRemaining = 0;
    } else if (!isWaves()) {
      tuningIn.printKind = printKind; tuningIn.jetsTuning = jetEngineFor(next); tuningIn.fluidTuning = fluidTuning();
      fluidGL.setTuning(engineTuning(devLoop, tuningIn));
      burstIn.printKind = printKind;
      fluidGL.setDomain(next, {
        jetGrid: jetVelocityGrid(next, jetSet),
        preserve,
        remapM,
        burst: pieceBurst(devLoop, burstIn),
        chart: typeof deps.getChartKind === 'function' ? deps.getChartKind() : undefined,
      });
      if (!preserve) { needsSeed = true; seedRemaining = 0; }
    }
    // (the film is of the piece that went: the solve, where one ran, is over, and the new piece's begins when it has stood)
    solveEnd();
    if (turnWanted()) solveArmedAt = readRealNow();
    fluidNeedsRender = true;
  }

  function emitBrushSplats(splats, rgb, entry, pointerId, isTap) {
    attachBrushSparks(splats, rgb, entry, pointerId, isTap);
    for (const s of splats) fluidGL.queueSplat(s);
    if (splats.length) {
      brushPending = true;
      if (isClocksOverlay()) { hasOverlayInk = true; reqFrame('fluid-paint'); }
    }
    paintSplatCount += splats.length;
    // (the pieces of one stroke of the hand have one number: a stroke is let go whole, stroke-round.js)
    const stroke = entry ? entry.stroke || (entry.stroke = ++strokeNo) : ++strokeNo;
    echoBrushSplats(splats, stroke);
  }

  // "Time + Color", the pencil. His note of Fri 11 Dec 2026, 18:31: "When I have a time offset ... if there's a half
  // delay in the mirror, when I draw in one place, the stroke appears with a half cycle delay on another place."
  // The fluid's piece holds one copy of the surface for each kind of copy the assignment tells apart, and the law
  // of the film is that a symmetry carries the picture into the picture a part of the period later. A stroke is
  // laid where the pencil is. So that the film goes on having the law, the stroke is laid again in the copies of
  // every other kind, each time as the symmetry carries it, as many parts of the period later as that symmetry
  // costs. No solver: the copies are the assignment's own (tcMoves), and the wait is its own offset.
  // Where the assignment has colours, a copy is in the colour its symmetry gives: the stroke's ink with its hue
  // turned as far as the colour it is nearest to is moved on (tcRecolour); at once where the symmetry costs no time.
  // (He spoke at 4∗2 with six colours and half a period on the mirror: both.)
  //
  // Where the assignment has offsets in time the stroke comes round: it and its copies are laid again every period
  // (his note of that evening, 23:07: "the thing repeats exactly once. Is it possible to have ... periodic
  // animation? Like, how it continues repeating"), and a copy throws its sparks as the stroke did, in its own
  // colour (23:15: "when the time delayed copy appears, it's without sparkles"). What waits, what goes round, how
  // many at most and which emitter a copy's sparks fly from: stroke-round.js. A change of the fluid's piece (the
  // surface, a slider, the assignment) or a new start of its clock lets them all go.
  const strokeRound = createStrokeRound({ slot0: Math.max(0, SPARK_EMITTERS - BRUSH_SLOTS) });
  let strokeNo = 0;
  // The time a stroke is laid at, for its copies that run backwards. A symmetry that turns time round carries what is
  // laid at t into its offset less t, by the clock of the picture the copies stand in: the Jets' own under the Jets,
  // and over the Clocks the scrolls', which began with the page where the Jets' clock begins with the first stroke.
  // Told by the Jets' clock there, a copy came at a time its scroll did not show: off by twice what lies between the
  // two clocks. (A copy that runs on waits its own part of the period by either, and what waits is counted from now.)
  const echoNow = () => {
    if (!isClocksOverlay()) return jetClock;
    const view = typeof deps.getClocksView === 'function' ? deps.getClocksView() : null;
    const t = view && typeof view.time === 'function' ? view.time() : NaN;
    return Number.isFinite(t) ? t : jetClock;
  };
  function echoBrushSplats(splats, stroke) {
    if (!(isJetsOn() || isClocksOverlay()) || !fluidDomain || !fluidDomain.tc) return;
    const tc = fluidDomain.tc;
    let plan = null;
    try { plan = strokeEchoes(fluidDomain, splats, echoNow()); } catch (e) { plan = null; }
    if (!plan) return;
    const was = strokeRound.cycle;
    strokeRound.add(splats, plan, jetClock, strokePeriod(tc), stroke, (rgb, perm) => tcRecolour(tc.n, rgb, perm));
    if (strokeRound.cycle !== was) {
      if (isClocksOverlay()) {
        const tuned = engineTuning(devLoop, { printKind: 'jets', jetsTuning: jetEngineFor(fluidDomain), fluidTuning: fluidTuning() });
        fluidGL.setTuning({ ...tuned, seep: 0 });
      } else fluidGL.setTuning(jetEngineFor(fluidDomain));
    }
  }
  /** The copies and the returns of strokes that fall due by the Jets' clock are laid now (a few a step: stroke-round.js). */
  const feedBrushEchoes = dt => strokeRound.feed(jetClock, (s) => fluidGL.queueSplat(s), dt);

  /** Two pieces of one surface in one shape, whatever assignment each is for (domainShapeKey has the assignment's number in it). */
  const sameShapeH = (a, b) => !!(a && b && a.kind === 'H' && b.kind === 'H' && String(a.key).replace(/#tc\d+/, '') === String(b.key).replace(/#tc\d+/, ''));
  const computeRemapH = (prevDom, nextDom, oldPic, newPic = null, m = null) => {
    if (!prevDom || prevDom.kind !== 'H' || !nextDom || nextDom.kind !== 'H' || !oldPic || !oldPic.M) return null;
    const np = newPic || (m ? picToDomMatrix(m, nextDom) : null);
    return np && np.M ? mul(oldPic.M, inv(np.M)) : null;
  };

  const sliceIn = { printKind: '' };
  /** One slice of the staged rebuild. True: another slice is staged behind it. */
  function sliderSlice(m) {
    // Slice 1 (after Frame N handover): pure CPU domain + picToDom build, then yield so
    // Slice 1b (buildJets when in Jets mode) and Slice 2 (WebGL remap + LUT bake + commit)
    // each stay well inside a single 120 Hz touch slack window on mobile CPUs. (A flat
    // surface's three slices are short enough to share a turn: slider-pace.js.)
    if (!stagedRebuild) {
      const nextKey = domainShapeKey(m);
      if (nextKey === fluidDomainKey) {
        clearDeferredDomain();
        return false;
      }
      const nextTopo = domainTopologyKey(m, nextKey);
      if (nextTopo !== fluidDomainTopo) {
        stagedRebuild = null;
        return false;
      }
      const next = buildFluidDomain(m);
      if (!next) {
        resetDomainEmpty(nextKey);
        return false;
      }
      const printKind = deps.getPrintKind();
      let newPicToDom = null;
      if (fluidDomain.kind === 'H' && next.kind === 'H') {
        newPicToDom = picToDomMatrix(m, next);
      }
      sliceIn.printKind = printKind;
      stagedRebuild = {
        domain: next,
        key: nextKey,
        topo: nextTopo,
        newPicToDom,
        jets: null,
        needsJets: jetsSlice(devLoop, sliceIn),
      };
      return true;
    }

    // Slice 1b (Jets only): build new jet packets on its own slack turn so buildFluidDomain + buildJets never stack.
    if (stagedRebuild.needsJets) {
      stagedRebuild.needsJets = false;
      if (deps.getPrintKind() === 'jets') {
        stagedRebuild.jets = buildSet(m, stagedRebuild.domain);
      }
      return true;
    }

    // Slice 2: upload & remap GL domain and commit state.
    const staged = stagedRebuild;
    stagedRebuild = null;
    if (!fluidDomain || fluidDomain.kind !== staged.domain.kind || fluidDomainTopo !== staged.topo) {
      return false;
    }
    const prevHadDomain = !!fluidDomain;
    const remapM = computeRemapH(fluidDomain, staged.domain, pendingOldPicToDom, staged.newPicToDom);
    commitDomain(m, staged.domain, staged.key, staged.topo, true, remapM, staged.jets);
    const printKind = deps.getPrintKind();
    const nextUiKey = `${printKind}|${usesFluidLayer() && !!fluidDomain ? 1 : 0}|${inkMode()}`;
    if (!prevHadDomain || nextUiKey !== lastUiKey) syncFluidUI();

    const curKey = domainShapeKey(m);
    if (curKey !== staged.key) {
      deferredDomainPending = true;
      pendingOldPicToDom = staged.newPicToDom || captureOldPicToDom();
    } else {
      deferredDomainPending = false;
      pendingOldPicToDom = null;
    }
    slackCommits++;
    reqFrame('fluid-domain-slack');
    return false;
  }

  function runSliderSlackSlice() {
    slackQueued = false;
    const m = deps.getModel();
    if (!usesFluidLayer() || !engineLive() || !m || !fluidDomain || fluidDomain.kind !== m.kind) {
      clearDeferredDomain();
      rebuildCostMs = 0;
      return false;
    }

    const tSlack0 = readRealNow();
    perf.startSpan(spanDomainSlack);
    let more = false, closed = false;
    try {
      for (;;) {
        const commits = slackCommits;
        more = sliderSlice(m);
        slackSlices++;
        const turnMs = Math.max(0, readRealNow() - tSlack0);
        // (what a whole rebuild took: the turns before this one, and this one up to its upload)
        if (slackCommits !== commits) lastRebuildCostMs = rebuildCostMs + turnMs;
        if (!more) { closed = true; break; }                        // (made, or given up)
        if (!sliceSharesTurn(m.kind, turnMs)) break;                // (the next slice waits for the next frame's slack)
      }
      if (more) slackQueued = true;
      return more;
    } finally {
      perf.endSpan(spanDomainSlack, NOOP_GPU);
      const dtSlack = Math.max(0, readRealNow() - tSlack0);
      rebuildCostMs = closed ? 0 : rebuildCostMs + dtSlack;
      pendingSlackMs += dtSlack;
      slackTotalMs += dtSlack;
      if (dtSlack > slackMaxMs) slackMaxMs = dtSlack;
    }
  }

  function scheduleSliderSlack() {
    if (slackQueued || !scheduleLater) return;
    slackQueued = true;
    scheduleLater('fluid.domain', runSliderSlackSlice, 0.01);
  }

  // While the Jets run, a picture is carried into a piece under another assignment ("Time + Color") and the jets lay
  // the new one over it within seconds. While they are stopped nothing would: the picture would go on showing the old
  // offsets. It is then made anew, as a stopped print's first picture is (runFluidStep).
  const otherLaw = (a, b) => ((a && a.tc && a.tc.uid) || 0) !== ((b && b.tc && b.tc.uid) || 0)
    && ((a && a.tc && a.tc.text) || '') !== ((b && b.tc && b.tc.text) || '');

  function ensureFluidDomain(preserve = false, oldPicToDom = null, opts = null) {
    const m = deps.getModel();
    if (!usesFluidLayer() || !m) return null;
    const nextKey = domainShapeKey(m);
    if (fluidDomainKey === nextKey && (fluidDomain || !buildFluidDomain(m))) {
      clearDeferredDomain();
      lastSeenDomainKey = nextKey;
      return fluidDomain;
    }

    const force = !!(opts && opts.force);
    const nextTopo = domainTopologyKey(m, nextKey);
    if (nextKey !== lastSeenDomainKey) {
      lastSeenDomainKey = nextKey;
      lastDomainKeyChangeFrame = stepFrame;
    }

    // Ripples on a lattice or a tube only need the new analytic sites.
    // Waiting for the simulation's upload slot held the old lengths for
    // seven steps, then applied the whole change in one frame. General
    // hyperbolic pieces still need a wall search and a walk of the copies.
    const directWaves = isWaves() && (m.kind === 'E' || (m.kind === 'H' && m.st.elementary));
    if (
      !force &&
      preserve &&
      !directWaves &&
      flag('fluid.deferSliderDomain') &&
      fluidDomain &&
      fluidDomain.kind === m.kind &&
      fluidDomainTopo === nextTopo
    ) {
      const sinceRebuild = stepFrame - lastDomainRebuildFrame;
      const sinceChange = stepFrame - lastDomainKeyChangeFrame;
      if (flag('fluid.sliderDomainSlack') && scheduleLater) {
        if (!deferredDomainPending) {
          pendingOldPicToDom = oldPicToDom || captureOldPicToDom();
          deferredDomainPending = true;
        }
        // Start the next Ripples search as soon as the previous one is
        // done. It has no simulation texture to upload between searches.
        if (!slackQueued && (isWaves() || sinceRebuild >= sliderWait(m.kind, lastRebuildCostMs) || sinceChange >= 1)) {
          scheduleSliderSlack();
        }
        return fluidDomain;
      }
      if (sinceRebuild < SLIDER_DOMAIN_STRIDE && sinceChange < 1) {
        if (!deferredDomainPending) {
          pendingOldPicToDom = oldPicToDom || captureOldPicToDom();
          deferredDomainPending = true;
        }
        return fluidDomain;
      }
    }

    const effectiveOldPicToDom = pendingOldPicToDom || oldPicToDom;
    clearDeferredDomain();
    if (fluidDomainTopo !== nextTopo) lastRebuildCostMs = null;   // (another surface: its rebuild has not been timed)

    perf.startSpan(spanDomain);
    try {
      const prev = fluidDomain;
      const next = buildFluidDomain(m);
      if (!next) return resetDomainEmpty(nextKey);
      const keep = preserve && !(isPrintPaused() && isJetsOn() && !isWaves() && otherLaw(prev, next));
      // (another assignment on the same surface, "Time + Color": its piece may have a middle of its own, fluid-domain.js,
      // openDomainH, and the view may stand on another of the last piece's copies. So the ink goes over through the picture
      // as it stands. Taken over in the pieces' own coordinates, a press on fff or o∞ put another picture up in one frame)
      const stood = effectiveOldPicToDom || (keep && sameShapeH(prev, next) ? picToDomMatrix(m, prev) : null);
      const remapM = keep ? computeRemapH(prev, next, stood, null, m) : null;
      const engage = !isClocksOverlay() || overlayEngaged();
      if (engage && !engineLive()) showEngine(true);
      commitDomain(m, next, nextKey, nextTopo, keep, remapM);
      syncFluidUI();
      return next;
    } finally {
      perf.endSpan(spanDomain, fluidGL.finishGl);
    }
  }

  /** The specks of the surface that is up: asked of the engine before each of its steps. None off the Jets, none at the lowest level of quality. */
  const specksIn = { jetsOn: false, JET_TUNE, hasTier: false, tier: undefined };
  function feedSpecks() {
    if (typeof fluidGL.setSpecks !== 'function') return;
    specksIn.jetsOn = isJetsOn(); specksIn.hasTier = !!deps.getTier; specksIn.tier = deps.getTier ? deps.getTier() : undefined;
    const on = specksOn(devLoop, specksIn);
    const n = on ? speckCount(fluidDomain) : 0;
    if (!(n > 0)) { fluidGL.setSpecks({ n: 0 }); return; }
    const look = deps.isDark && !deps.isDark() ? SPECK_DAY : SPECK_NIGHT;
    const nozzle = jetSet && jetSet.radius > 0 ? jetSet.radius : jetRadius(fluidDomain);
    const isKleinH = !!(fluidDomain && fluidDomain.kind === 'H' && deps.getChartKind && deps.getChartKind() === 'klein');
    // Klein disc magnifies the centre by 2x relative to Poincare disc: halve the hyperbolic speck radius
    // in Klein so specks on 222i, o2, 3333 match the crisp Poincare disc & *237 visual size.
    const size = isKleinH
      ? Math.max(0.0038, Math.min(0.00625, 0.5 * JET_TUNE.speckSize * nozzle))
      : Math.max(SPECK_LEAST, Math.min(SPECK_MOST, JET_TUNE.speckSize * nozzle));
    fluidGL.setSpecks({ n, life: JET_TUNE.speckLife, size, tint: look.tint, rest: look.rest, halo: look.halo });
  }

  /** Specks telemetry: GL state, screen coords, lattice seats, and cross-slider drift. */
  function specksState(prev = null) {
    const look = typeof fluidGL.setSpecks === 'function' ? fluidGL.setSpecks() : null;
    const at = typeof fluidGL.readSpecks === 'function' ? fluidGL.readSpecks() : [];
    const d = fluidDomain, m = deps.getModel();
    let pic = null, off = null, seat = null;
    if (d && m && at.length) {
      if (d.kind === 'H') {
        const P = picToDomMatrix(m, d);
        if (P && P.M) {
          const Pi = inv(P.M), c = d.domCenter || [0, 0], r = d.rBox || 0.96, h = d.domHalf || [r, r];
          const qs = at.map((a) => fromDisc(c[0] + (2 * a[0] - 1) * h[0], c[1] + (2 * a[1] - 1) * h[1]));
          pic = qs.map((q0) => { const q = apply(Pi, q0), k = 1 / (1 + q[2]); return [q[0] * k, q[1] * k]; });
          // (how far each one is, on the surface, from the place it had in the picture a moment ago: that place is
          // brought onto the piece as it is now, and its copies across each wall are tried too, since the same
          // place may be another copy's now)
          if (prev && Array.isArray(prev.pic)) {
            off = qs.map((q0, k) => {
              const was = prev.pic[k];
              if (!was || !(was[0] * was[0] + was[1] * was[1] < 1)) return null;
              const f = foldPoint(d, apply(P.M, fromDisc(was[0], was[1]))).q;
              const across = (g, q) => { const n0 = g[0] * q[0] + g[1] * q[1] + g[2] * q[2], n1 = g[3] * q[0] + g[4] * q[1] + g[5] * q[2]; return [n0, n1, Math.hypot(1, n0, n1)]; };
              let best = dist(q0, f);
              // (two walls deep: at a corner of the piece the same place may be the copy after next)
              for (const wall of d.walls || []) {
                const f1 = across(wall.gInv, f), d1 = dist(q0, f1);
                if (d1 < best) best = d1;
                for (const wall2 of d.walls) { const d2 = dist(q0, across(wall2.gInv, f1)); if (d2 < best) best = d2; }
              }
              return best;
            });
          }
        }
      } else if (d.kind === 'E') {
        pic = at.map((a) => [a[0] * d.e1[0] + a[1] * d.e2[0], a[0] * d.e1[1] + a[1] * d.e2[1]]);
        // (the grid may be on another basis of the same lattice from one moment to the next: a place is told in the
        // basis the surface itself gives, [e1, e2] = [v1, v2] G)
        const G = Array.isArray(d.gaussU) ? d.gaussU : [1, 0, 0, 1];
        seat = at.map((a) => [G[0] * a[0] + G[1] * a[1], G[2] * a[0] + G[3] * a[1]]);
        if (prev && Array.isArray(prev.seat)) {
          const det = G[0] * G[3] - G[1] * G[2] || 1;
          const syms = Array.isArray(d.syms) && d.syms.length ? d.syms : [{ M: [1, 0, 0, 1], t: [0, 0] }];
          off = at.map((a, k) => {
            const was = prev.seat[k];
            if (!was) return null;
            const u = (G[3] * was[0] - G[1] * was[1]) / det, v = (-G[2] * was[0] + G[0] * was[1]) / det;
            let best = Infinity;
            for (const sy of syms) {
              let du = sy.M[0] * u + sy.M[1] * v + sy.t[0] - a[0], dv = sy.M[2] * u + sy.M[3] * v + sy.t[1] - a[1];
              du -= Math.round(du);
              if (!d.frieze) dv -= Math.round(dv);
              const len = Math.hypot(du * d.e1[0] + dv * d.e2[0], du * d.e1[1] + dv * d.e2[1]);
              if (len < best) best = len;
            }
            return best;
          });
        }
      }
    }
    return { look, at, pic, seat, off, kind: d ? d.kind : null, grid: d && d.kind === 'H' ? { walls: (d.walls || []).length, c: d.domCenter || [0, 0], h: d.domHalf || [d.rBox || 0.96, d.rBox || 0.96] } : null };
  }

  const sparkOffIn = { hasTier: false, tier: undefined };
  function feedJets(dt) {
    // (the Ripples: the loop's clock goes on, and that is all. Nothing is laid in the fluid.)
    if (isWaves()) { if (isJetsOn()) { jetClock += dt; if (!wavesHeld) stepWaves(jetSet, dt); } return; }
    if (isClocksOverlay()) {
      if (fluidDomain && fluidDomain.tc) { feedBrushEchoes(dt); jetClock += dt; }
      return;
    }
    feedSpecks();
    if (!isJetsOn()) return;
    perf.startSpan(spanJetsFeed);
    try {
      // As with the pencil itself, lay a copy at the start of the step.
      feedBrushEchoes(dt);
      jetClock += dt;
      easeJets(jetSet, dt);
      const onLight = !!(deps.isDark && !deps.isDark());
      JET_TUNE.hot = onLight ? 0 : JET_HOT;            // (white ink would be the colour of a light ground)
      JET_TUNE.sparkDay = onLight ? 1 : 0;             // (and so would a white spark: there it is its jet's colour, deep)
      sparkOffIn.hasTier = !!deps.getTier; sparkOffIn.tier = deps.getTier ? deps.getTier() : undefined;
      JET_TUNE.sparkOff = sparkOff(devLoop, sparkOffIn);
      // (a copy that is shown as a film is the film's to show, which has its partner's nozzle in it, run backwards: its
      // own lays nothing, and a site that copies reach from both ways of time lays what the forward ones bring. The
      // first packets are the jets', in their order: jets.js)
      const mute = turnGain > 0 && turnBack ? turnBack : null;
      const packets = jetPackets(jetSet, jetClock, dt, styledJets() ? styleOverrides.speed : undefined, !!mute);
      for (let i = 0; i < packets.length; i++) if (!(mute && mute[i])) fluidGL.queueSplat(packets[i]);
    } finally {
      perf.endSpan(spanJetsFeed, NOOP_GPU);
    }
  }

  function seedFluidBurst(count = 4) {
    if (!fluidDomain) return;
    const disc = deps.getDisc();
    const pv = disc.paintView();
    const domR = fluidDomain.kind === 'H' && fluidDomain.rMaxP > 0.05 && fluidDomain.rMaxP < 0.45
      ? Math.max(0.036, Math.min(fluidDomain.splatRadius, 0.165 * fluidDomain.rMaxP))
      : fluidDomain.splatRadius;
    const splats = starterSplats(fluidDomain, count, {
      radius: Math.min(domR, (1.15 * pv.targetPx) / Math.max(1, pv.originScale)),
    });
    if (typeof fluidGL.burst === 'function') fluidGL.burst(splats);
    else for (const s of splats) fluidGL.queueSplat(s);
    brushPending = true;
  }

  function fluidBurst(count = 4) {
    const m = deps.getModel();
    if (!m) return;
    if (deps.getPrintKind() !== 'fluid' && deps.onSetPrint) deps.onSetPrint('fluid');
    ensureFluidDomain(true);
    seedFluidBurst(count);
    reqFrame('fluid-burst');
  }

  function isIdentityStep(s, absFirst = true) {
    if (!s) return true;
    if (s.length === 4) {
      return Math.abs((absFirst ? Math.abs(s[0]) : s[0]) - 1) <= 1e-12
        && Math.abs(s[1]) <= 1e-12 && Math.abs(s[2]) <= 1e-12 && Math.abs(s[3]) <= 1e-12;
    }
    return s.length === 9
      && Math.abs(s[0] - 1) <= 1e-12 && Math.abs(s[4] - 1) <= 1e-12 && Math.abs(s[8] - 1) <= 1e-12
      && Math.abs(s[1]) <= 1e-12 && Math.abs(s[2]) <= 1e-12 && Math.abs(s[3]) <= 1e-12
      && Math.abs(s[5]) <= 1e-12 && Math.abs(s[6]) <= 1e-12 && Math.abs(s[7]) <= 1e-12;
  }

  function exactStepForPic(pic, frameMotion) {
    if (!frameMotion || !pic) return null;
    if (pic.kind === 'H') return [frameMotion.deltaH, frameMotion.S, frameMotion.frameAccH].find((s) => !isIdentityStep(s, true)) || null;
    if (pic.kind === 'E') return [frameMotion.deltaE, frameMotion.frameAccE].find((s) => !isIdentityStep(s, false)) || null;
    if (pic.kind === 'S') {
      const deltaS = !isIdentityStep(frameMotion.deltaS, true) ? frameMotion.deltaS : (!isIdentityStep(frameMotion.R, true) ? frameMotion.R : null);
      if (frameMotion.prevView == null && deltaS == null && frameMotion.prevPeircePan == null) return null;
      return { prevView: frameMotion.prevView || null, deltaS, prevPeircePan: frameMotion.prevPeircePan || null };
    }
    return null;
  }

  const belowIn = { px: 0, fastShut: false };
  function fluidShutter(pic, p, W, H, frameMotion = null) {
    lastFramePx = 0;
    const was = fluidWas, at = typeof performance !== 'undefined' ? performance.now() : 0;
    const chartKind = deps.getChartKind(), uhpAngle = deps.getUhpAngle();
    const disc = deps.getDisc ? deps.getDisc() : null;
    const zoom = disc && Number.isFinite(disc.zoom) ? disc.zoom : 1;
    const cx = disc && typeof disc.cx === 'function' ? disc.cx() : W * 0.5;
    const cy = disc && typeof disc.cy === 'function' ? disc.cy() : H * 0.5;
    const riemannView = deps.getRiemannView ? deps.getRiemannView() : null;
    const rvCopy = Array.isArray(riemannView) && riemannView.length === 9 ? riemannView.slice() : null;
    const deepNow = pic.kind === 'H' && disc && typeof disc.deep === 'function' ? disc.deep() : null;
    const radiusNow = (typeof disc?.Rpx === 'function' && disc.Rpx()) || 0.47 * Math.min(W, H) * zoom;
    const baseRadius = radiusNow / zoom;
    fluidWas = { pic, key: fluidDomainKey, chart: chartKind, uhp: uhpAngle, zoom, deep: !!deepNow, cx, cy, baseRadius, W, H, at, shut: false, riemannView: rvCopy };
    shutMostIn.was = was; shutMostIn.p = p;
    shutterMostNext(devLoop, shutMostIn, shutMostOut);
    SHUT_MOST.late = shutMostOut.late; SHUT_MOST.fine = shutMostOut.fine; SHUT_MOST.wait = shutMostOut.wait; fluidShutLog.most = shutMostOut.most;
    const shutterCfg = typeof deps.getMotionShutter === 'function' ? deps.getMotionShutter() : 0;
    const knobCap = knob('fluid.shutterTaps');
    if (Number.isFinite(knobCap) && knobCap < 2) { lastShutHold = null; return null; }
    if (!pic || !p || !(p.openSec > 0) || !(p.stepSec > 1e-6) || shutterCfg <= 0) { lastShutHold = null; return null; }
    const exactStep = exactStepForPic(pic, frameMotion);
    if (!was && exactStep === null) { lastShutHold = null; return null; }
    const dZoom = was ? Math.log(zoom / Math.max(1e-6, was.zoom)) : 0;
    // A pinch or wheel can change the projected radius without a pan or turn.
    // Only expose the step the gesture actually made. A reset, a new address or a missed frame
    // can put the previous picture at a different zoom. Ripples has its own fixed-radius shader.
    const riemannZoom = pic.kind === 'E' && chartKind === 'riemann';
    const sphereZoom = pic.kind === 'S';
    const zoomStep = dZoom !== 0 && !isWaves()
      && (riemannZoom || sphereZoom || (pic.kind === 'H' && (chartKind === 'disc' || chartKind === 'klein' || isRadialChart(chartKind))))
      && Number.isFinite(frameMotion?.zoomLogDelta) && frameMotion.zoomLogDelta !== 0
      && Math.abs(frameMotion.zoomLogDelta - dZoom) < 1e-8;
    const allowZoomChange = zoomStep || (exactStep !== null && Math.abs(dZoom) < 0.12);
    // A zoom about a pointer moves both the radius and centre. Match
    // their measured changes to the input accumulated since the last draw.
    // Holding a stationary pinch cannot reuse that displacement.
    const pivotZoom = zoomStep && (pic.kind === 'H' || riemannZoom);
    const deepFlip = !!deepNow !== !!(was && was.deep);
    const sameShutState = (obj, allowZoom = false) => !!obj
      && obj.key === fluidDomainKey && obj.chart === chartKind && obj.uhp === uhpAngle
      && obj.W === W && obj.H === H
      && ((deepNow || deepFlip) && allowZoom
        ? Math.abs(obj.baseRadius - baseRadius) < 1e-6
        : pivotZoom && allowZoom
          ? Math.abs(obj.baseRadius - baseRadius) < 1e-6
            && Math.abs(cx - obj.cx - (frameMotion.zoomDx ?? 0)) < 1e-6
            && Math.abs(cy - obj.cy - (frameMotion.zoomDy ?? 0)) < 1e-6
          : Math.abs(obj.cx - cx) < 0.25 && Math.abs(obj.cy - cy) < 0.25)
      && (obj.zoom === zoom || allowZoom);
    if (was && !sameShutState(was, allowZoomChange)) { lastShutHold = null; return null; }
    const gapMs = was ? (at - was.at) : 0;
    // Allow single late frames up to 200 ms with clamped exposure instead of flashing an unblurred mid-scroll frame.
    // When exactStep is provided, before comes from this frame's exact step delta so startup/shader-warmup gaps stay blurred.
    const exactMotion = exactStep !== null || zoomStep;
    if (was && !exactMotion && gapMs > 400) return null;
    let before = exactStep !== null
      ? picToDomBeforeExact(pic, was ? was.pic : null, exactStep, fluidDomain)
      : picToDomBefore(pic, was.pic, fluidDomain);
    let camPx = 0;
    if (was && pic.kind === 'E') {
      if (chartKind === 'riemann' && rvCopy && was.riemannView) {
        const A = rvCopy, B = was.riemannView;
        const tr = A[0] * B[0] + A[1] * B[1] + A[2] * B[2]
          + A[3] * B[3] + A[4] * B[4] + A[5] * B[5]
          + A[6] * B[6] + A[7] * B[7] + A[8] * B[8];
        const ang = Math.acos(Math.max(-1, Math.min(1, 0.5 * (tr - 1))));
        const rpx = (disc && typeof disc.Rpx === 'function' && disc.Rpx()) || 0.47 * Math.min(W, H);
        camPx = ang * rpx;
      }
      if (!before && camPx > 0 && (!was.pic || !was.pic.Vi || (pic.Vi && Math.hypot(pic.Vi[2] - was.pic.Vi[2], pic.Vi[5] - was.pic.Vi[5]) < 1e-6))) {
        before = { kind: 'E', Vi: pic.Vi, travel: 0 };
      }
    }
    if (!before) { fluidShutLog.apart++; lastShutHold = null; return null; }
    if (pic.kind === 'E') before = { ...before, riemannView: was ? was.riemannView : null };
    if (zoomStep) {
      if (pivotZoom) {
        if (deepNow || deepFlip) {
          before.zoomOffsetX = deepNow ? (frameMotion.zoomDx || 0) : 0;
          before.zoomOffsetY = deepNow ? (frameMotion.zoomDy || 0) : 0;
          camPx += radialTravelPx(dZoom, Math.hypot(W, H) * 0.5, cx, cy, W, H, before.zoomOffsetX, before.zoomOffsetY);
        } else {
          // C(t) = pivot + (C - pivot) exp(-t dZoom), with t=1
          // the previous draw. Keep this in CSS pixels until sampling.
          const fraction = -Math.expm1(-dZoom);
          before.zoomOffsetX = (cx - was.cx) / fraction;
          before.zoomOffsetY = (cy - was.cy) / fraction;
          const radius = (riemannZoom && disc.euclidGeom?.()?.Rpx) || radiusNow;
          camPx += radialTravelPx(dZoom, radius, cx, cy, W, H, before.zoomOffsetX, before.zoomOffsetY);
        }
      } else if (sphereZoom) {
        camPx += radialTravelPx(dZoom, isSphereDiscChart(chartKind) ? radiusNow : Infinity, cx, cy, W, H);
      } else {
        const Ge = disc.euclidGeom?.();
        const radius = Ge?.Rpx || radiusNow;
        camPx += Number.isFinite(Ge?.cx) && Number.isFinite(Ge?.cy)
          ? radialTravelPx(dZoom, radius, Ge.cx, Ge.cy, W, H) : Math.abs(dZoom) * radius;
      }
      before.zoomLogDelta = dZoom;
    }
    const gapLimitMs = Math.max(70, 3000 * p.stepSec);
    const gapScale = (!exactMotion && gapMs > gapLimitMs) ? gapLimitMs / Math.max(1, gapMs) : 1;
    const open = Math.min(2.5, (p.openSec / p.stepSec) * gapScale);
    // The part of the way back to `before` this frame is exposed over: the whole of the step the picture made, and
    // never beyond it; less under a shutter set shorter than a frame, or where a very late frame's exposure is cut
    // (gapScale). `open` alone does not say it: a frame one tick late on a 120 Hz screen has a step of a frame and a
    // half under a shutter of two frames, open 1.33, which read as "half of open" left the last third of the step out.
    const exposed = Math.min(1, p.openSec / p.stepSec) * gapScale;
    // (the band's middle line is drawn as a disc's of twice its unit is)
    const deepNowS = pic.kind === 'H' && disc && typeof disc.deep === 'function' ? disc.deep() : null;
    const effRadiusNow = deepNowS ? (deepNowS.mode === 2 ? Math.max(1, deepNowS.scalePx) : Math.max(1, deepNowS.vRefPx)) : radiusNow;
    const chartScale = deepNowS ? 1.0 : (pic.kind === 'H' && (chartKind === 'klein' || isRadialChart(chartKind)) ? 2.0 : pic.kind === 'H' && chartKind === 'band' ? (2 * chartGeom('band', W, H, 0, zoom).S) / radiusNow : 1.0);
    let px = 0;
    if (pic.kind === 'E' && chartKind === 'ring') {
      const Ge = disc && typeof disc.euclidGeom === 'function' ? disc.euclidGeom() : null;
      const rk = Ge && Ge.ringKappa > 0 ? Ge.ringKappa : (8 / Math.PI);
      const rMid = Ge && Ge.ringMid > 0 ? Ge.ringMid : (0.54 * ((disc && typeof disc.Rpx === 'function' && disc.Rpx()) || 0.47 * Math.min(W, H)));
      const r1 = rMid * Math.exp(((fluidDomain && fluidDomain.stripHalf) || 1.5) / rk);
      px = ((before.travel || 0) / rk) * r1 * open;
    } else {
      px = (before.travel * chartScale * (pic.kind === 'E' ? (disc && Number.isFinite(disc.scaleE) ? disc.scaleE : 1) : effRadiusNow) + camPx) * open;
    }
    lastFramePx = open > 0 ? px / open : 0;
    const fastShut = !!flag('fluid.fastShutter');
    const holding = !!(frameMotion && frameMotion.holding);
    belowIn.px = px; belowIn.fastShut = fastShut;
    if (belowBlur(devLoop, belowIn)) {
      if (holding && sameShutState(lastShutHold) && lastShutHold.picKind === pic.kind && lastShutHold.px >= 4.0 && (at - lastShutHold.at) <= 65 && lastShutHold.beats < 2) {
        lastShutHold.beats++;
        const decay = lastShutHold.beats === 1 ? 0.85 : 0.60;
        const holdOpen = lastShutHold.open * decay;
        const holdPx = lastShutHold.px * decay;
        lastFramePx = holdOpen > 0 ? holdPx / holdOpen : 0;
        fluidShutLog.shut++;
        fluidWas.shut = true;
        // (the held blur fades by the same part each beat: 0.85 of its exposure, then 0.60. Read from `open` alone
        //  the second beat, 1.2, was longer than the first, 0.85, and longer than the step it fades from.)
        return { before: lastShutHold.before, open: holdOpen, taps: lastShutHold.taps, exposed: lastShutHold.exposed * decay, shutter: shutterCfg };
      }
      lastShutHold = null;
      return null;
    }
    tapsIn.knobCap = knobCap; tapsIn.fastShut = fastShut; tapsIn.px = px;
    const taps = shutterTaps(devLoop, tapsIn);
    fluidShutLog.shut++;
    fluidWas.shut = true;
    // A stationary pinch must not replay the last change of radius during the hold.
    if (holding && !zoomStep) {
      lastShutHold = { key: fluidDomainKey, chart: chartKind, uhp: uhpAngle, zoom, cx, cy, W, H, picKind: pic.kind, at, before, open, exposed, taps, px, beats: 0 };
    } else {
      lastShutHold = null;
    }
    // (`shutter`: the motion setting, in frames, by which a fast frame's exposure gets its soft end: exposure.js)
    return { before, open, taps, exposed, shutter: shutterCfg };
  }

  function buildRenderOpts(W, H, dpr, picToDom, zoomVal, m, disc, extra = null) {
    return {
      W, H, dpr, chart: deps.getChartKind(), uhpAngle: deps.getUhpAngle(), zoom: zoomVal,
      fitW: disc && typeof disc.fitW === 'function' ? disc.fitW() : undefined,
      cx: disc && typeof disc.cx === 'function' ? disc.cx() : undefined,
      cy: disc && typeof disc.cy === 'function' ? disc.cy() : undefined,
      Rpx: disc && typeof disc.Rpx === 'function' ? disc.Rpx() : undefined,
      scaleE: disc ? disc.scaleE : undefined,
      picToDom, dark: deps.isDark(), jets: styledJets(), kind: m.kind, paused: isPrintPaused(),
      riemannView: deps.getRiemannView ? deps.getRiemannView() : null,
      cellScale: deps.getCellScale ? deps.getCellScale() : 1,
      subtype: euclidSubtype(m),
      deep: m.kind === 'H' && disc && typeof disc.deep === 'function' ? disc.deep() : null,
      ...(extra || {}),
    };
  }

  const SEED_STEPS = 72, SEED_RATE = 60, SEED_MAX_STEPS_PER_FRAME = 2, SEED_BUDGET_MS = 3.0;
  const seedStepOpts = {
    stepClock: null, movingTouch: false, playing: false, painting: false,
    motionAlpha: 0, swipeFast: false, zooming: false, sliderActive: false,
    px60: 0, tier: 0, forceStep: false, dyeOnly: false, seeding: true,
  };
  // One mutable reading per renderer. A displayed frame can have no
  // advection at all, or only its zoom patch can have advanced.
  const stepClock = { ms: 0, steps: 0, childMs: 0, childSteps: 0 };
  let renderedClock = null;
  function runFluidStep(dt, stepOpts) {
    if (fluidGL.isShadersReady && !fluidGL.isShadersReady()) return;
    // A paused print can still be dragged, zoomed, redrawn or captured.
    // Seed an empty field progressively within the frame budget (or synchronously
    // on shot capture). A new brush stroke can lay down ink, but neither it
    // nor a redraw starts the jets' clock or the echo cycle.
    const paused = isPrintPaused();
    if (!paused && seedRemaining > 0) seedRemaining = 0;
    if (paused && !needsSeed && seedRemaining <= 0 && solveLeft <= 0 && !brushPending) return;
    if (paused && needsSeed && isJetsOn()) {
      // (a piece half of whose copies show the fluid backwards: its stopped picture is the solve's, tc-turn.js)
      const solving = turnWanted();
      const steps = solving ? turnSolveSteps(fluidDomain.tc.turn.period) : SEED_STEPS;
      if (solving) { solveBegin(steps); seedRemaining = 0; } else seedRemaining = steps;
      // (a picture made anew while the print is stopped is the one of the moment it stopped at)
      jetClock = Math.max(0, jetClock - steps / SEED_RATE);
      needsSeed = false;
    }
    const solving = solveLeft > 0 && isJetsOn();
    // (the steps a frame of the solve takes: as many as its frames have borne, tc-turn.js; a shot waits for all of them)
    let solveSteps = 0;
    if (solving) {
      const now = readRealNow();
      solveSteps = solvePace.next(solveFrameAt > 0 ? now - solveFrameAt : NaN, solveDueMs);
      solveFrameAt = now;
      if (now - solveToldAt > 500) { solveToldAt = now; deps.onTurnSolve?.(); }
    }
    if (paused && (seedRemaining > 0 || solving) && isJetsOn()) {
      const syncSeed = !!(stepOpts && stepOpts.syncSeed);
      const seedDt = 1 / SEED_RATE;
      const t0 = syncSeed ? 0 : readRealNow();
      seedStepOpts.tier = stepOpts && Number.isFinite(stepOpts.tier) ? stepOpts.tier : 0;
      seedStepOpts.dyeOnly = !!(stepOpts && stepOpts.dyeOnly);
      let ran = 0;
      while (solving ? solveLeft > 0 : seedRemaining > 0) {
        feedJets(seedDt);
        fluidGL.setHoldClock(jetClock);
        turnDrive();
        if (!fluidGL.step(seedDt, seedStepOpts)) renderedClock = null;
        checkFeedback();
        if (solving) solveLeft--; else seedRemaining--;
        ran++;
        if (!syncSeed && (solving ? ran >= solveSteps : (ran >= SEED_MAX_STEPS_PER_FRAME || (readRealNow() - t0) >= SEED_BUDGET_MS))) break;
      }
      if (solving) { solveSay(solveLeft <= 0); if (solveLeft <= 0) deps.onTurnSolve?.(); }
      if (seedRemaining === 0 && solveLeft <= 0) brushPending = false;
      return;
    }
    if (!paused || needsSeed) feedJets(dt);
    else if (isClocksOverlay() && fluidDomain && fluidDomain.tc) feedBrushEchoes(0);
    fluidGL.setHoldClock(jetClock);                  // ("Time + Color": the period is counted on the jets' clock)
    turnDrive();
    if (!fluidGL.step(dt, stepOpts)) renderedClock = null;
    checkFeedback();
    needsSeed = brushPending = false;
    // (the solve while the print runs: this frame's own step, and the rest of the frame's share after it. What the
    // frame then shows is several steps on from the last, which is no reading of the fluid's pace.)
    if (solving && !paused) {
      seedStepOpts.tier = stepOpts && Number.isFinite(stepOpts.tier) ? stepOpts.tier : 0;
      seedStepOpts.dyeOnly = !!(stepOpts && stepOpts.dyeOnly);
      solveLeft--;
      for (let ran = 1; ran < solveSteps && solveLeft > 0; ran++) {
        feedJets(1 / SEED_RATE);
        fluidGL.setHoldClock(jetClock);
        turnDrive();
        fluidGL.step(1 / SEED_RATE, seedStepOpts);
        checkFeedback();
        solveLeft--;
      }
      renderedClock = null;
      solveSay(solveLeft <= 0);
      // (told once more at its end: the film then comes into the copies that run backwards over a little while)
      if (solveLeft <= 0) deps.onTurnSolve?.();
    }
  }

  /** What the Ripples' renderer is handed for one frame of the picture as it stands (W, H: the picture's size). */
  function wavesFrame(W, H, dpr, shut = null, pic = null) {
    const m = deps.getModel(), disc = deps.getDisc();
    return { W, H, dpr, dark: deps.isDark(), set: jetSet, domain: fluidDomain, picToDom: pic || picToDomMatrix(m, fluidDomain), view: disc.paintView(), tier: typeof deps.getTier === 'function' ? deps.getTier() : 0, shut };
  }

  const motionIn = { lastFramePx: 0, stepSec: 0, prevZoom: null, curZoom: 1, movingTouch: false }, motionOut = { px60: 0, targetAlpha: 0 };
  const envIn = { targetAlpha: 0, stepSec: 0, motionSurrogate: true, motionEnv: 0, motionPeak: 0, motionRestMs: 0 }, envOut = { motionEnv: 0, motionPeak: 0, motionRestMs: 0, motionAlpha: 0 };
  /** Advance one frame of Fluid/Jets simulation & render to the WebGL2 fluid canvas. */
  function stepAndRender(stepSec, pace = null, frameMotion = null) {
    renderedClock = null;
    lastRenderedShut = false;
    const clocksOver = isClocksOverlay();
    if ((!isFluidPrint() && !(clocksOver && (hasOverlayInk || paintHue.size > 0 || pendingPaintMoves.size > 0 || heldPaint.size > 0))) || !fluidDomain || !engineLive()) return false;
    if (!deps.isShown2()) return false;
    if (pendingSlackMs > 0 && typeof perf.addCount === 'function') {
      perf.addCount('fluidDomainSlackMs', pendingSlackMs);
      pendingSlackMs = 0;
    }
    ensureFluidDomain(true);
    if (!fluidDomain) return false;
    if (isWaves()) {
      // (the Ripples: the clock goes on by the frame's own step, and the frame is worked out whole)
      if (!jetSet || !jetSet.waves) return false;
      const m = deps.getModel(), disc = deps.getDisc(), r = disc.rect();
      const pic = picToDomMatrix(m, fluidDomain);
      const shut = fluidShutter(pic, pace, r.width, r.height, frameMotion);
      lastRenderedShut = !!shut;
      if (!wavesGL.isProgramReady || wavesGL.isProgramReady(fluidDomain.kind)) {
        if (!isPrintPaused()) feedJets(stepSec);
      }
      const drawn = wavesGL.render(wavesFrame(r.width, r.height, Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1), shut, pic));
      if (!drawn) {
        fluidNeedsRender = true;
        return false;
      }
      fluidNeedsRender = false;
      stepFrame++;
      return true;
    }
    if (fluidGL.isShadersReady && !fluidGL.isShadersReady()) {
      fluidNeedsRender = true;
      return false;
    }
    const m = deps.getModel();
    const disc = deps.getDisc();
    const pic = picToDomMatrix(m, fluidDomain);
    pickStep(false);
    stepHeldPaint(pic);
    flushPaintMoves();

    const r2 = disc.rect();
    const dpr2 = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    const prevZoom = lastSeenZoom;
    const curZoom = disc && Number.isFinite(disc.zoom) ? disc.zoom : 1;
    const nowZoom = readRealNow();
    if (lastSeenZoom !== null && Math.abs(curZoom - lastSeenZoom) > 1e-4) {
      lastZoomAt = nowZoom;
      clearTimeout(zoomSettleTimer);
      zoomSettleTimer = setTimeout(() => {
        zoomSettleTimer = 0;
        fluidNeedsRender = true;
        reqFrame('zoom-settle');
      }, ZOOM_SETTLE_MS + 8);
    }
    lastSeenZoom = curZoom;
    const zooming = (nowZoom - lastZoomAt) < ZOOM_SETTLE_MS;
    const shut = fluidShutter(pic, pace, r2.width, r2.height, frameMotion);

    const playing = !!(frameMotion && frameMotion.playing);
    const painting = !!(frameMotion && frameMotion.painting) || heldPaint.size > 0 || pendingPaintMoves.size > 0;
    const movingTouch = !playing && !painting && !!(frameMotion && frameMotion.movingTouch);
    motionIn.lastFramePx = lastFramePx; motionIn.stepSec = stepSec; motionIn.prevZoom = prevZoom; motionIn.curZoom = curZoom; motionIn.movingTouch = movingTouch;
    motionTarget(devLoop, motionIn, motionOut);
    const px60 = motionOut.px60, targetAlpha = motionOut.targetAlpha;
    envIn.targetAlpha = targetAlpha; envIn.stepSec = stepSec; envIn.motionSurrogate = flag('fluid.motionSurrogate');
    envIn.motionEnv = motionEnv; envIn.motionPeak = motionPeak; envIn.motionRestMs = motionRestMs;
    motionAlphaNext(devLoop, envIn, envOut);
    motionEnv = envOut.motionEnv; motionPeak = envOut.motionPeak; motionRestMs = envOut.motionRestMs;
    const motionAlpha = envOut.motionAlpha;
    const tierNow = typeof deps.getTier === 'function' ? deps.getTier() : 0;
    const swipeFast = !zooming && !playing && !painting && !!(frameMotion && (frameMotion.movingTouch || frameMotion.swiping));

    const sliderActive = !!(deferredDomainPending || stagedRebuild || (stepFrame - lastDomainKeyChangeFrame) <= 8);
    // (the time the pacer gives a picture, by which a frame of the solve is on time or late: motion-60hz.js)
    solveDueMs = pace && pace.hz > 0 ? (1000 * (pace.div > 0 ? pace.div : 1)) / pace.hz : 1000 / 60;
    // (the solve of a time reversal begins once its piece has stood a while: not at every step of a slider. A print
    // that is stopped keeps its picture, and solves when it is made anew or runs again.)
    if (solveArmedAt >= 0 && solveLeft <= 0 && !sliderActive && !isPrintPaused() && turnWanted()
      && readRealNow() - solveArmedAt >= TURN_SOLVE.standMs) solveBegin(turnSolveSteps(fluidDomain.tc.turn.period));
    // Reset before the outer cadence gate. A held draw is a measured
    // zero. A paused seed, a shot or a failed step is not a reading.
    stepClock.ms = stepClock.steps = stepClock.childMs = stepClock.childSteps = 0;
    if (!isPrintPaused()) renderedClock = stepClock;
    const stepOpts = {
      stepClock: renderedClock,
      movingTouch,
      playing,
      painting,
      motionAlpha,
      swipeFast,
      zooming,
      sliderActive,
      px60,
      tier: tierNow,
      forceStep: knob('fluid.stepRate') === 2,
      dyeOnly: false,
    };
    const rate = knob('fluid.stepRate') === 2 ? 2 : 1;
    if (rate <= 1 || isPrintPaused()) {
      accumDt = 0; stepTick = 0;
      runFluidStep(stepSec, stepOpts);
    } else {
      accumDt += stepSec;
      const runStep = (stepTick & 1) === 0;
      stepTick++;
      if (runStep) { const dt = accumDt; accumDt = 0; runFluidStep(dt, stepOpts); }
    }

    syncPaintShine(readRealNow());
    const frame = buildRenderOpts(r2.width, r2.height, dpr2, pic, curZoom, m, disc, {
      zooming, movingTouch, playing, painting, motionAlpha, tier: tierNow, dyeOnly: false, overlay: clocksOver, seeding: seedRemaining > 0 || solveLeft > 0, ...(shut || {}),
    });
    const rendered = fluidGL.render(torusRaster(frame, deps.getTorusCell?.()));
    lastRenderedShut = !!shut && rendered !== false && (fluidGL.wasShut?.() ?? !!fluidGL.stats?.().shut);
    pickStep(true, r2.width, r2.height);
    fluidNeedsRender = (rendered === false) || seedRemaining > 0 || solveLeft > 0;
    stepFrame++;
    return true;
  }

  /** Step & redraw for `shot()` snapshot capture. */
  function stepForShot(box, dpr) {
    renderedClock = null;
    const clocksOver = isClocksOverlay();
    if ((!isFluidPrint() && !(clocksOver && hasOverlayInk)) || !engineLive()) return;
    ensureFluidDomain(true, null, { force: true });
    if (isWaves()) {
      // (a snapshot reads the canvas in the turn it was drawn in: the moment as it stands, drawn again)
      if (fluidDomain && jetSet && jetSet.waves) wavesGL.render(wavesFrame(box.width, box.height, dpr));
      fluidNeedsRender = false;
      return;
    }
    flushPaintMoves();
    if ((fluidNeedsRender || needsSeed || seedRemaining > 0 || solveLeft > 0) && fluidDomain) {
      const m = deps.getModel();
      const disc = deps.getDisc ? deps.getDisc() : null;
      runFluidStep(1 / 60, { dyeOnly: false, syncSeed: true });
      syncPaintShine(readRealNow());
      fluidGL.render(buildRenderOpts(box.width, box.height, dpr, picToDomMatrix(m, fluidDomain), disc && Number.isFinite(disc.zoom) ? disc.zoom : 1, m, disc, { dyeOnly: false, overlay: clocksOver, seeding: false }));
      fluidNeedsRender = false;
    }
    fluidGL.redraw();
  }

  function resetFluidState({ resetRebuildFrames = false, resetStepClock = false } = {}) {
    renderedClock = null;
    hasOverlayInk = false;
    forgetPicks();
    paintHue.clear();
    pendingPaintMoves.clear();
    heldPaint.clear();
    if (fluidGL.isActive()) fluidGL.clear();
    fluidDomain = null;
    fluidDomainKey = '';
    fluidDomainTopo = '';
    lastSeenDomainKey = '';
    if (resetRebuildFrames) {
      lastDomainRebuildFrame = -999;
      lastDomainKeyChangeFrame = -999;
    }
    clearDeferredDomain();
    fluidWas = null;
    lastShutHold = null;
    lastRenderedShut = false;
    clearTimeout(zoomSettleTimer);
    zoomSettleTimer = 0;
    lastSeenZoom = null;
    lastZoomAt = -1e9;
    jetSet = wellPlan = null;
    wavesHeld = false;
    needsSeed = brushPending = false;
    seedRemaining = 0;
    solveEnd();
    turnBack = null;
    // (the film's pictures are let go with the piece they were of)
    turnGain = 0; turnClockWas = -1;
    if (typeof fluidGL.setTurn === 'function') fluidGL.setTurn({ on: false, gain: 0 });
    if (resetStepClock) {
      jetClock = 0;
      strokeRound.clear();
      stepTick = 0;
      accumDt = 0;
    }
  }

  function resetOnLoad(wells = null) {
    requestedWells = wells;
    resetFluidState({ resetRebuildFrames: true, resetStepClock: true });
    fluidOverlayDirty = true;
    fluidNeedsRender = true;
  }

  const enterIn = { dom: null, kind: '' };
  function enterFluidMode(kind, resetState = false, time = null) {
    if (kind === 'clocks') {
      clocksMode = 'pan';
      if (resetState) resetFluidState({ resetRebuildFrames: true, resetStepClock: true });
      else hasOverlayInk = false;
      ensureFluidDomain(false);
      showEngine(false);
      syncFluidUI();
      return;
    }
    if (deps.onPaneOff) deps.onPaneOff();
    const disc = resetState && kind === 'fluid' && deps.getDisc ? deps.getDisc() : null;
    if (disc) disc.stop();
    fluidMode = 'draw';
    jetsMode = 'pan';
    if (resetState) resetFluidState({ resetRebuildFrames: true, resetStepClock: true });
    const dom = ensureFluidDomain(false);
    if (isPrintPaused() && jetSet?.waves) jetSet.t = (time ?? 0.75) % jetSet.loop;
    showEngine(!!dom);
    enterIn.dom = dom; enterIn.kind = kind;
    if (enterBurst(devLoop, enterIn)) seedFluidBurst(4);
    syncFluidUI();
  }

  function applyOnLoad(time) {
    if (usesFluidLayer()) enterFluidMode(deps.getPrintKind(), false, time);
    else { showEngine(false); syncFluidUI(); }
  }

  function applyOnPrintChange(kind, wasFluid) {
    if (kind === 'fluid' || kind === 'jets') {
      enterFluidMode(kind, true);
      fluidOverlayDirty = true;
      fluidNeedsRender = true;
      return true;
    }
    if (kind === 'clocks') {
      if (wasFluid || fluidDomain || engineLive()) {
        showEngine(false);
        resetFluidState();
      }
      enterFluidMode('clocks', true);
      fluidOverlayDirty = true;
      fluidNeedsRender = true;
      return false;
    }
    if (wasFluid || fluidDomain || engineLive()) {
      showEngine(false);
      resetFluidState();
      fluidOverlayDirty = true;
    }
    syncFluidUI();
    return false;
  }

  // ---- Paint callbacks wired to disc.js
  const isPainting = () => usesFluidLayer() && !isWaves() && !!fluidDomain && inkMode() === 'draw';

  // Attach directional/radial sparkles to interactive user brush strokes in both Fluid and Jets Draw modes
  // (Hi-Q 2026-12-05 15:35). Respects Tier-2 sparkOff and uses the last 4 emitter slots reserved from Jets.
  const brushIn = { hasTier: false, tier: undefined };
  function attachBrushSparks(splats, rgb, entry, pointerId, isTap = false) {
    paintSpark = null;
    if (!splats || !splats.length || (entry && entry.dark)) return;
    brushIn.hasTier = !!deps.getTier; brushIn.tier = deps.getTier ? deps.getTier() : undefined;
    if (brushSparksOff(devLoop, brushIn)) return;
    const onLight = !!(deps.isDark && !deps.isDark());
    const w = 0.72;
    // (a stroke whose ink was taken from the picture throws sparks as bright as that ink: paint-pick.js, sparkTint)
    const tint = entry && entry.ink ? sparkTint(entry.ink, !onLight) : onLight
      ? [rgb[0] * 0.75, rgb[1] * 0.75, rgb[2] * 0.75]
      : [rgb[0] + (1 - rgb[0]) * w, rgb[1] + (1 - rgb[1]) * w, rgb[2] + (1 - rgb[2]) * w];
    const slot = Math.max(0, SPARK_EMITTERS - BRUSH_SLOTS + (Math.abs(pointerId | 0) & (BRUSH_SLOTS - 1)));
    const idx = splats.length - 1;
    const pk = splats[idx];
    if (!pk || pk.kind === 'S') return;
    // (a colour symmetry: the sparks are kept as the fluid's home triangle shows them, as the stroke's ink is)
    const laid = pk.symPerm && fluidDomain && fluidDomain.colorSym && fluidDomain.colorSym.basis ? untwistRgb(tint, pk.symPerm, fluidDomain.colorSym.basis) : tint;
    let spd = 0;
    if (pk.kind === 'E' && pk.v) spd = Math.hypot(pk.v[0], pk.v[1]);
    else if (pk.kind === 'H' && pk.copies && pk.copies[0] && pk.copies[0].v) {
      spd = Math.hypot(pk.copies[0].v[0], pk.copies[0].v[1]);
    }
    const r = pk.radius || (fluidDomain && fluidDomain.splatRadius) || 0.12;
    const count = isTap ? 5 : Math.max(2, Math.min(6, Math.round(1.1 + splats.length * 0.65 + spd * 0.3)));
    pk.sparks = count;
    paintSparked += count;
    pk.sparkFrom = slot;
    pk.sparkTint = laid;
    // (a copy in another colour throws its sparks from another of the pencil's emitters: stroke-round.js)
    strokeRound.hand(slot - Math.max(0, SPARK_EMITTERS - BRUSH_SLOTS), laid, jetClock);
    paintSpark = tint;
    pk.sparkSize = Math.max(0.006, Math.min(0.024, 0.20 * r));
    if (isTap) {
      pk.sparkRadial = 1;
      pk.sparkRho = 0.38 * r;
      pk.sparkKick = Math.min(1.1, 4.5 * r);
      pk.sparkSpread = Math.PI;
    } else {
      pk.sparkRho = 0.55 * r;
      pk.sparkKick = Math.min(3.4, 0.38 * spd + 3.0 * r);
      pk.sparkSpread = 0.65;
    }
  }

  function pushOf(pointerId) {
    const h = heldPaint.get(pointerId);
    if (!h) return 1;
    const pv = deps.getDisc().paintView();
    paintSpeed = h.v;
    return swipeGain(h.v, Math.min(pv.W, pv.H));
  }

  function clearPickEntry(entry) {
    const p = entry && entry.pick;
    if (!p) return null;
    entry.pick = null;
    if (p.timer) clearTimeout(p.timer);
    if (p.ticket) { pickDrop(fluidGL.gl, p.ticket); p.ticket = null; }
    return p;
  }

  // Sample initial Jets stroke color under pointer without blocking render frames (paint-pick.js).
  function pickAsk(pointerId, entry, localXY) {
    if (deps.getPrintKind() !== 'jets' || !entry || !canPick(fluidGL.gl)) return;
    if (!Array.isArray(localXY) || !Number.isFinite(localXY[0]) || !Number.isFinite(localXY[1])) return;
    const pick = { x: localXY[0], y: localXY[1], t: readRealNow(), ticket: null, held: null, end: null, timer: 0 };
    entry.pick = pick;
    if (typeof setTimeout === 'function') pick.timer = setTimeout(() => { if (entry.pick === pick) pickDone(pointerId, entry, null); }, PICK.wait + 40);
    reqFrame('fluid-pick');
  }

  function pickDone(pointerId, entry, rgb) {
    const p = clearPickEntry(entry);
    if (!p) return;
    if (rgb) {
      entry.ink = inkFor(rgb, deps.isDark());
      entry.dark = isDim(entry.ink);
      pickCount++; pickSeen = rgb; pickInk = entry.ink;
    } else pickLate++;
    if (p.held) applyPaintSegment(p.held.fromPt, p.held.toPt, pointerId, p.held.push);
    if (p.end) {
      if (paintHue.get(pointerId) === entry) paintHue.delete(pointerId);
      if (p.end.pt) splashAt(entry, pointerId, p.end.pt, p.end.screenXY);
    }
    reqFrame('fluid-paint');
  }

  function forgetPicks() { for (const e of paintHue.values()) clearPickEntry(e); }

  /**
   * Once a frame before its strokes are laid (after = false): the answers that have come. Once after it is drawn
   * (after = true; W, H the picture's size): the squares not asked for yet are asked out of that frame.
   */
  function pickStep(after, W = 0, H = 0) {
    if (paintHue.size === 0) return;
    const gl = fluidGL.gl, now = readRealNow();
    let waiting = false;
    for (const [pid, entry] of paintHue) {
      const p = entry.pick;
      if (!p) continue;
      let rgb;                                  // (undefined: not known yet)
      if (!gl) rgb = null;
      else if (p.ticket) { rgb = pickRead(gl, p.ticket); if (rgb !== undefined) p.ticket = null; }
      else if (after) { p.ticket = pickBegin(gl, p.x, p.y, W, H, PICK, typeof fluidGL.getSceneTex === 'function' ? fluidGL.getSceneTex() : null); if (!p.ticket) rgb = null; }
      if (rgb === undefined && now - p.t > PICK.wait) rgb = null;
      if (rgb === undefined) waiting = true; else pickDone(pid, entry, rgb);
    }
    if (waiting) reqFrame('fluid-pick');
  }

  function applyPaintSegment(fromPt, toPt, pointerId, push = 1) {
    const m = deps.getModel();
    if (!usesFluidLayer() || inkMode() !== 'draw' || !m || !fluidGL.isActive()) return;
    ensureFluidDomain(true);
    if (!fluidDomain) return;
    let entry = paintHue.get(pointerId);
    if (!entry) { entry = { dark: false, hue: nextPaintHue }; paintHue.set(pointerId, entry); }
    if (entry.pick) {                           // (its colour is on its way: what it draws meanwhile is kept, as one piece)
      const h = entry.pick.held;
      if (h) { h.toPt = toPt; h.push = push; } else entry.pick.held = { fromPt, toPt, push };
      return;
    }
    const rgb = fluidStrokeRgb(entry, true);
    paintLast = rgb;
    const brush = { ...deps.getDisc().paintView(), ...penOf(push) };
    const splats = strokeSplats(m, fluidDomain, fromPt, toPt, rgb, brush);
    if (splats.length) { const last = splats[splats.length - 1]; paintRadius = last.radius; paintInkRadius = last.dyeRadius || last.radius; paintForce = brush.forceScale; }
    emitBrushSplats(splats, rgb, entry, pointerId, false);
  }

  function flushPaintMoves(onlyPointerId = undefined) {
    if (pendingPaintMoves.size === 0) return;
    if (onlyPointerId !== undefined) {
      const seg = pendingPaintMoves.get(onlyPointerId);
      if (!seg) return;
      pendingPaintMoves.delete(onlyPointerId);
      applyPaintSegment(seg.fromPt, seg.toPt, onlyPointerId, pushOf(onlyPointerId));
      return;
    }
    for (const [pid, seg] of pendingPaintMoves) {
      applyPaintSegment(seg.fromPt, seg.toPt, pid, pushOf(pid));
    }
    pendingPaintMoves.clear();
  }

  function stepHeldPaint(curPic) {
    if (heldPaint.size === 0 || !usesFluidLayer() || inkMode() !== 'draw' || !fluidDomain || !fluidGL.isActive()) return;
    const m = deps.getModel();
    const disc = deps.getDisc ? deps.getDisc() : null;
    if (!m || !disc) return;
    const chart = deps.getChartKind();
    for (const [pid, h] of heldPaint) {
      const toPt = disc.toPoint(h.lx, h.ly);
      const resetHold = (tr = h.trailed) => { h.picPt = toPt; h.pic = curPic; h.domKey = fluidDomainKey; h.chart = chart; h.trailed = tr; };
      if (!toPt || !h.picPt || !h.pic || h.domKey !== fluidDomainKey || h.chart !== chart) { resetHold(h.trailed); continue; }
      const pend = pendingPaintMoves.get(pid);
      const fromPt = mapHeldPrevPt(m, fluidDomain, h.picPt, h.pic, curPic);
      if (pend) {
        if (fromPt) pend.fromPt = fromPt;
        pend.toPt = toPt;
        resetHold(true);
      } else if (!fromPt) {
        resetHold(h.trailed);
      } else if (paintPtDist(m.kind, fromPt, toPt) > 1e-4) {
        applyPaintSegment(fromPt, toPt, pid);
        resetHold(true);
      }
    }
  }

  function onPaintStart(at, pointerId, localXY, t) {
    // (a stroke of this pointer whose colour has not come yet will not wait for it behind a new one)
    const before = paintHue.get(pointerId);
    if (before && before.pick) pickDone(pointerId, before, null);
    pendingPaintMoves.delete(pointerId);
    paintStrokeCount++;
    const clocksOver = isClocksOverlay();
    if (clocksOver && inkMode() === 'draw') {
      const m = deps.getModel();
      if (m) {
        const dom = ensureFluidDomain(true);
        if (dom && !fluidGL.isActive()) activateClocksGL(dom, false, null);
      }
      const hasXY = Array.isArray(localXY) && Number.isFinite(localXY[0]) && Number.isFinite(localXY[1]);
      const near = hasXY && typeof deps.getClocksView === 'function' ? deps.getClocksView()?.nearestAt?.(localXY[0], localXY[1]) : null;
      if (near && Array.isArray(near.rgb)) {
        paintHue.set(pointerId, { dark: false, hue: nextPaintHue, ink: near.rgb, picked: true, clockVi: near.vi, clockColour: near.colour });
        paintLast = near.rgb;
        pickSeen = near.rgb;
        pickInk = near.rgb;
        pickCount++;
        notePaintShine(pointerId, localXY[0], localXY[1], near.rgb, false);
      } else {
        nextPaintHue = (nextPaintHue + 0.19) % 1;
        paintHue.set(pointerId, { dark: false, hue: nextPaintHue });
      }
    } else {
      const fresh = styledJets() && styleOverrides.fresh;
      if (!fresh && paintStrokeCount % 5 === 0) {
        paintHue.set(pointerId, { dark: true, hue: nextPaintHue });
      } else {
        nextPaintHue = (nextPaintHue + 0.19) % 1;
        paintHue.set(pointerId, { dark: false, hue: nextPaintHue });
      }
      // (in the Jets the stroke's colour is the picture's, where it begins; the wheel's is kept for where none can be taken)
      if (!fresh) pickAsk(pointerId, paintHue.get(pointerId), localXY);
    }
    if (Array.isArray(localXY) && Number.isFinite(localXY[0]) && Number.isFinite(localXY[1])) {
      const m = deps.getModel();
      if (usesFluidLayer() && m) ensureFluidDomain(true);
      const pic = fluidDomain && m ? picToDomMatrix(m, fluidDomain) : null;
      heldPaint.set(pointerId, {
        lx: localXY[0],
        ly: localXY[1],
        picPt: at || null,
        pic,
        domKey: fluidDomainKey,
        chart: deps.getChartKind(),
        trailed: false,
        // (when the finger was last heard of, and its speed since: none is known until it moves)
        t: Number.isFinite(t) ? t : readRealNow(),
        v: null,
      });
    } else {
      heldPaint.delete(pointerId);
    }
  }

  function onPaintMove(fromPt, toPt, pointerId, localXY, t) {
    const m = deps.getModel();
    if (!usesFluidLayer() || inkMode() !== 'draw' || !m || !fluidGL.isActive()) return;
    const h = heldPaint.get(pointerId);
    if (h && Array.isArray(localXY) && Number.isFinite(localXY[0]) && Number.isFinite(localXY[1])) {
      const tNow = Number.isFinite(t) ? t : readRealNow();
      h.v = speedAfter(h.v, Math.hypot(localXY[0] - h.lx, localXY[1] - h.ly), tNow - h.t);
      h.t = tNow;
      h.lx = localXY[0];
      h.ly = localXY[1];
      const entryNow = paintHue.get(pointerId);
      if (entryNow && !(entryNow.dark && (styledJets() || !entryNow.ink))) notePaintShine(pointerId, h.lx, h.ly, fluidStrokeRgb(entryNow, false), false);
    }
    if (flag('fluid.coalescePaint')) {
      const prev = pendingPaintMoves.get(pointerId);
      if (prev) prev.toPt = toPt;
      else pendingPaintMoves.set(pointerId, { fromPt, toPt });
      reqFrame('fluid-paint');
      return;
    }
    applyPaintSegment(fromPt, toPt, pointerId, pushOf(pointerId));
    if (h) {
      h.picPt = toPt;
      h.pic = fluidDomain ? picToDomMatrix(m, fluidDomain) : null;
      h.trailed = true;
    }
    reqFrame('fluid-paint');
  }

  function onPaintEnd(pointerId, wasTap, pt, unit, screenXY) {
    flushPaintMoves(pointerId);
    const held = heldPaint.get(pointerId);
    heldPaint.delete(pointerId);
    const entry = paintHue.get(pointerId);
    const m = deps.getModel();
    const tap = !!(wasTap && !(held && held.trailed) && pt && usesFluidLayer() && inkMode() === 'draw' && m);
    if (tap && deps.isDecomposing()) {
      const hit = deps.hitAt(pt.p, unit);
      if (hit) { clearPickEntry(entry); paintHue.delete(pointerId); deps.choose(deps.promote(hit)); return; }
    }
    // (a stroke whose colour is still on its way ends when it comes: what it kept is laid then, and a tap splashes then)
    if (entry && entry.pick) { entry.pick.end = tap ? { pt, screenXY } : {}; return; }
    paintHue.delete(pointerId);
    if (tap) splashAt(entry, pointerId, pt, screenXY);
  }

  /** A tap's splash: a burst of the stroke's ink where the pencil came down. */
  function splashAt(entry, pointerId, pt, screenXY) {
    const m = deps.getModel();
    if (!m || !usesFluidLayer() || inkMode() !== 'draw' || !fluidGL.isActive()) return;
    ensureFluidDomain(true);
    if (!fluidDomain) return;
    const rgb = fluidStrokeRgb(entry, false);
    paintLast = rgb;
    if (Array.isArray(screenXY) && Number.isFinite(screenXY[0]) && Number.isFinite(screenXY[1]) && !(entry && entry.dark && (styledJets() || !entry.ink))) {
      notePaintShine(pointerId, screenXY[0], screenXY[1], rgb, true);
    }
    const disc = deps.getDisc();
    const pv = disc.paintView();
    let toPt = null;
    if (Array.isArray(screenXY) && Number.isFinite(screenXY[0]) && Number.isFinite(screenXY[1])) {
      const dxPx = screenXY[0] >= pv.W / 2 ? -10 : 10;
      const dyPx = screenXY[1] >= pv.H / 2 ? -10 : 10;
      toPt = disc.toPoint(screenXY[0] + dxPx, screenXY[1] + dyPx) || disc.toPoint(screenXY[0] - dxPx, screenXY[1] - dyPx);
    }
    if (!toPt) {
      if (m.kind === 'H') {
        const r2 = pt.z[0] * pt.z[0] + pt.z[1] * pt.z[1];
        const step = 0.045 * Math.max(0.15, 1 - r2);
        const dx = pt.z[0] >= 0 ? -step : step, dy = pt.z[1] >= 0 ? -step : step;
        const z2 = [pt.z[0] + dx, pt.z[1] + dy];
        toPt = { z: z2, p: fromDisc(z2[0], z2[1]) };
      } else if (m.kind === 'S') {
        const u = pt.z[0], v = pt.z[1], step = 0.06;
        const u2 = u + (u >= 0 ? -step : step), v2 = v + (v >= 0 ? -step : step);
        const r2 = u2 * u2 + v2 * v2, k = r2 > 1 ? 1 / Math.sqrt(r2) : 1;
        const nu = u2 * k, nv = v2 * k;
        toPt = { z: [nu, nv], p: [nu, nv, Math.sqrt(Math.max(0, 1 - nu * nu - nv * nv))] };
      } else {
        toPt = { z: [pt.z[0] + 0.08, pt.z[1] + 0.06], p: [pt.p[0] + 0.08, pt.p[1] + 0.06, 1] };
      }
    }
    const splats = strokeSplats(m, fluidDomain, pt, toPt, rgb, { ...pv, radiusScale: 1.15 * penScale(), forceScale: 1.25 * brushKick(), maxSteps: 1 });
    if (splats.length) paintRadius = splats[splats.length - 1].radius;
    emitBrushSplats(splats, rgb, entry, pointerId, true);
    reqFrame('fluid-tap');
  }

  // ---- window.orbiflow API helpers
  const mapHueSlot = (arr, extra) => (arr || []).map((x) => ({
    f: x.fi, name: x.name, radius: x.radius,
    live: x.live === undefined ? 1 : x.live, copies: x.copies ? x.copies.length : 0,
    ...(x.hue ? { slot: x.cslot, hue: x.hue.name } : null), ...extra(x),
  }));

  function jetsState() {
    if (!jetSet) return null;
    return {
      on: isJetsOn(), clock: jetClock, kind: jetSet.kind, radius: jetSet.radius,
      ...(jetSet.tc?.coverage ? { coverage: { ...jetSet.tc.coverage } } : null),
      programme: jetSet.waves ? 'waves' : 'jets', step: jetSet.step || 0, unit: jetSet.unit || 0,
      jets: jetSet.jets.map((j) => ({
        name: j.name, kind: j.kind, order: j.order === Infinity ? 'inf' : j.order || 0, f: j.fi, ink: j.ink,
        ...(j.hue ? { slot: j.cslot, hue: j.hue.name, beside: j.beside } : null),
        radius: j.radius, wide: j.wide === undefined ? j.radius : j.wide, live: j.live === undefined ? 1 : j.live,
        moved: !!j.moved, copies: j.copies ? j.copies.length : 0,
        // (under "Time + Color": the part of the period it runs behind; on a flat piece, where it stands, in the piece's own sides)
        ...(j.tph !== undefined ? { part: j.tph } : null), ...(j.tback ? { back: true } : null), ...(j.uv ? { uv: [j.uv[0], j.uv[1]] } : null),
      })),
      // (a flat piece: its two sides in the plane, a jet standing at uv[0] of the first and uv[1] of the second, and
      // the piece's own symmetries, each as it moves such a pair: uv to M uv + t. Every image of a jet is a jet.)
      piece: fluidDomain && fluidDomain.kind === 'E' && fluidDomain.e1 && fluidDomain.e2 ? {
        sides: [[fluidDomain.e1[0], fluidDomain.e1[1]], [fluidDomain.e2[0], fluidDomain.e2[1]]],
        syms: (fluidDomain.syms || []).map((y) => ({ M: Array.from(y.M), t: Array.from(y.t) })),
      } : null,
      wells: mapHueSlot(jetSet.wells, (w) => ({ ink: w.ink, deep: !!w.deep })),
    };
  }

  function jetsTune(o = {}) {
    Object.assign(JET_TUNE, o.jets || {});
    Object.assign(JET_ENGINE, o.engine || {});
    Object.assign(WAVE_TUNE, o.waves || {});
    for (const k of ['ink', 'reach', 'push']) if (o.pen && o.pen[k] > 0) PEN[k] = Math.min(4, Number(o.pen[k]));
    if (o.sparks && typeof fluidGL.setSparkLook === 'function') fluidGL.setSparkLook(o.sparks);
    if (o.engine && Number.isFinite(o.engine.viscosity)) {
      jetsViscosity = Math.max(0, Math.min(1, o.engine.viscosity));
      JET_ENGINE.viscosity = jetsViscosity;
    }
    if (o.engine && typeof o.engine.multiscale === 'boolean') {
      jetsMultiscale = o.engine.multiscale;
      delete JET_ENGINE.multiscale;
    }
    if (deps.getPrintKind() === 'jets') {
      if (!isWaves()) {
        fluidGL.setTuning(jetEngineFor(fluidDomain));
      }
      const m = deps.getModel();
      if (fluidDomain && m) installSet(m, buildSet(m, fluidDomain));
      if (isWaves()) { fluidNeedsRender = true; reqFrame('waves-tune'); }
    } else if (o.engine && (Number.isFinite(o.engine.viscosity) || typeof o.engine.multiscale === 'boolean')) {
      fluidGL.setTuning(fluidTuning());
    }
    return { jets: { ...JET_TUNE }, engine: { ...JET_ENGINE }, waves: { ...WAVE_TUNE }, pen: { ...PEN }, sparks: typeof fluidGL.setSparkLook === 'function' ? fluidGL.setSparkLook() : null };
  }

  function jetsStep(n = 60, dt = 1 / 60) {
    ensureFluidDomain(true, null, { force: true });
    let k = 0;
    for (; k < n && isJetsOn() && engineLive(); k++) {
      feedJets(dt);
      fluidGL.setHoldClock(jetClock);
      if (!isWaves()) { turnDrive(); fluidGL.step(dt); }
    }
    fluidNeedsRender = true;
    reqFrame('jets-step');
    return k;
  }

  /**
   * "Time + Color" with a time reversal, for the checks: what the film run backwards is doing (fluid-turn-gl.js, stats),
   * how much of it the loop shows, how many of the jets stand in copies that are shown as a film (their nozzles lay
   * nothing), and the solve: { left, total, steps (a frame), armed }. With { solve: true } the solve is run to its end
   * now, as a shot does it; with { band } the band at the walls is another; with { at: [[x, y]…] }, points of the
   * picture in css pixels, `sides` says of each whether the copy it lies in runs backwards (1), forwards (0), or
   * that it is no point of the picture (-1).
   */
  function turnSideAt(x, y) {
    const m = deps.getModel(), d = fluidDomain, t = turnFor(d), disc = deps.getDisc ? deps.getDisc() : null, pt = disc ? disc.toPoint(x, y) : null;
    if (!t || !m || !pt || !pt.p) return -1;
    const pic = picToDomMatrix(m, d);
    const q = d.kind === 'H' ? foldPoint(d, apply(pic.M, pt.p)).q : apply(pic.Vi, [pt.p[0], pt.p[1], 1]);
    return q && q.every(Number.isFinite) ? tcTurnSide(t, q) : -1;
  }
  function jetsTurn(o = null) {
    if (o && o.band) fluidGL.setTurn({ band: o.band });
    if (o && o.solve && turnWanted() && engineLive()) {
      ensureFluidDomain(true, null, { force: true });
      if (solveLeft <= 0) solveBegin(turnSolveSteps(fluidDomain.tc.turn.period));
      while (solveLeft > 0 && isJetsOn()) {
        feedJets(1 / SEED_RATE);
        fluidGL.setHoldClock(jetClock);
        turnDrive();
        fluidGL.step(1 / SEED_RATE, seedStepOpts);
        solveLeft--;
      }
      solveEnd(); solveSay(true);
      fluidNeedsRender = true;
      reqFrame('jets-turn');
    }
    const st = typeof fluidGL.turnStats === 'function' ? fluidGL.turnStats() : null;
    return {
      ...(st || {}), wanted: turnWanted(), shown: turnGain, clock: jetClock,
      back: turnBack ? turnBack.reduce((a, b) => a + b, 0) : 0, jets: jetSet && jetSet.jets ? jetSet.jets.length : 0,
      solve: { left: solveLeft, total: solveTotal, steps: solvePace ? solvePace.n : 0, armed: solveArmedAt >= 0 },
      ...(o && Array.isArray(o.at) ? { sides: o.at.map((q) => turnSideAt(q[0], q[1])) } : null),
    };
  }

  /** Ripples simulation/evaluation state for tests and inspector overlays. */
  function wavesState() {
    const set = jetSet && jetSet.waves ? jetSet : null;
    if (!set) return { on: false, gl: wavesGL.stats() };
    const seek = (t) => { set.t = (((Number(t) || 0) % set.loop) + set.loop) % set.loop; wavesHeld = true; fluidNeedsRender = true; reqFrame('waves-seek'); return set.t; };
    const hold = (on) => { wavesHeld = !!on; reqFrame('waves-hold'); return wavesHeld; };
    const m = deps.getModel(), d = fluidDomain;
    const at = (x, y, t = null) => {
      const disc = deps.getDisc ? deps.getDisc() : null, pt = disc ? disc.toPoint(x, y) : null;
      if (!pt || !pt.p || !m || !d) return null;
      const pic = picToDomMatrix(m, d);
      let q = null;
      if (d.kind === 'H') q = apply(pic.M, pt.p);
      else if (d.kind === 'E') q = apply(pic.Vi, [pt.p[0], pt.p[1], 1]);
      else { const V = pic.view, p = pt.p; q = [V[0] * p[0] + V[3] * p[1] + V[6] * p[2], V[1] * p[0] + V[4] * p[1] + V[7] * p[2], V[2] * p[0] + V[5] * p[1] + V[8] * p[2]]; }
      if (!q.every(Number.isFinite)) return null;
      // (a frieze's band has two edges, and its picture ends there)
      if (d.kind === 'E' && d.frieze && Math.abs(d.inv[2] * q[0] + d.inv[3] * q[1]) > 0.47) return null;
      const g = groundPoint(d, q);
      return { ...waveAt(set, t === null ? set.t : t, g), ground: g };
    };
    return {
      on: isJetsOn() && isWaves(),
      kind: set.kind, loop: set.loop, beat: set.beat, t: set.t, unit: set.unit, gap: set.gap, width: set.width, speed: set.speed, part: set.part, count: set.count,
      sites: set.sites.map((s) => ({ f: s.fi, kind: s.kind, from: s.from, cls: s.cls, ink: s.ink, slot: s.slot, t0: s.t0, at: s.P.slice(), reach: s.reach, life: s.life, copies: s.copies.length })),
      drops: dropsAt(set).map((dr) => ({ site: dr.site.index, f: dr.site.fi, age: dr.age, r: dr.r, amp: dr.amp })),
      gl: wavesGL.stats(),
      held: wavesHeld || isPrintPaused(),
      at,
      seek,
      hold,
    };
  }

  function fluidState() {
    const g = fluidGL.stats();
    return {
      ...g,
      shutter: { ...fluidShutLog }, apart: fluidShutLog.apart, shutCount: fluidShutLog.shut, wasShut: lastRenderedShut,
      shutScale: g.shutScale, cuspCadence: g.cuspCadence, movingTouch: g.movingTouch,
      swipeSurrogateActive: !!g.swipeSurrogateActive, motionAlpha: motionEnv, flowTaps: g.flowTaps,
      viscosity: jetsViscosity, multiscale: jetsMultiscale,
    };
  }
  const paintedState = () => ({
    strokes: paintStrokeCount, splats: paintSplatCount, radius: paintRadius, inkRadius: paintInkRadius, force: paintForce, speed: paintSpeed,
    took: pickCount, seen: pickSeen ? pickSeen.slice() : null, ink: pickInk ? pickInk.slice() : null, late: pickLate,
    waiting: [...paintHue.values()].filter((e) => e.pick).length, last: paintLast ? Array.from(paintLast) : null,
    spark: paintSpark ? Array.from(paintSpark) : null,
    // (the sparks the hand's strokes have asked the engine for; their copies': orbiflow.fluid().echoes.sparked)
    sparked: paintSparked,
  });
  /**
   * What the pencil's strokes are doing under "Time + Color" (stroke-round.js, stats; `next` in seconds from now).
   * `at`: the time a stroke laid now is laid at, for its copies that run backwards (echoNow); `clock`: the Jets'
   * clock, which what waits is due by.
   */
  const strokeEchoStats = () => {
    const st = strokeRound.stats();
    return { ...st, next: st.next === null ? null : st.next - jetClock,
      cycle: strokeRound.cycle, dyeFade: jetFade(), at: echoNow(), clock: jetClock };
  };
  const engineStats = () => {
    const st = fluidGL.stats();
    const fm = typeof fluidGL.getFidelityMetrics === 'function' ? fluidGL.getFidelityMetrics() : null;
    const gm = typeof fluidGL.getGpuMetrics === 'function' ? fluidGL.getGpuMetrics() : null;
    const m = deps.getModel?.();
    const tc = m ? (tcAddressText(m) || '') : '';
    const rawPpt = Number(fm?.ppt ?? st.pxPerTexel ?? fm?.worstPpt);
    const pxPerTexel = Number.isFinite(rawPpt) && rawPpt > 0 ? +rawPpt.toFixed(2) : null;
    return {
      ...st,
      tier: Number.isFinite(gm?.tier) ? gm.tier : null,
      pxPerTexel,
      tc,
      viscosity: jetsViscosity,
      slackSlices, slackTotalMs, slackMaxMs, slackCommits, sliderCostMs: lastRebuildCostMs,
      sliderWait: fluidDomain ? sliderWait(fluidDomain.kind, lastRebuildCostMs) : SLIDER_SLOW_WAIT, echoes: strokeEchoStats(),
    };
  };
  const glCall = (name, fb = null) => (typeof fluidGL[name] === 'function' ? fluidGL[name]() : fb);
  const readShutLog = () => ({ ...fluidShutLog });

  return {
    gl: fluidGL, isFluidPrint, isOverlayActive, hasOverlay: () => isOverlayActive(), isActive: () => engineLive(), isWaves,
    isRunning: () => (isFluidPrint() || isOverlayActive()) && deps.isShown2() && engineLive() &&
      (isWaves() ? (!wavesGL.isProgramReady || !fluidDomain || wavesGL.isProgramReady(fluidDomain.kind)) : (!fluidGL.isShadersReady || fluidGL.isShadersReady())) &&
      ((!isPrintPaused() && (isJetsOn() || fluidGL.isAwake() || (isClocksOverlay() && strokeRound.stats().waiting > 0))) || needsSeed || seedRemaining > 0 || solveLeft > 0 || brushPending ||
       paintHue.size > 0 || heldPaint.size > 0 || pendingPaintMoves.size > 0 || deferredDomainPending || slackQueued || !!stagedRebuild),
    isJetsOn, isPainting, hasDomain: () => !!fluidDomain, getDomain: () => fluidDomain, getDomainKey: () => fluidDomainKey,
    hasActiveBrush: () => paintHue.size > 0 || heldPaint.size > 0 || pendingPaintMoves.size > 0,
    setHold: (k) => fluidGL.setHold(k), holdStats: () => fluidGL.holdStats(),
    getMode: () => inkMode(), setMode: setFluidMode,
    getJetsLook: () => jetsLook, setJetsLook, getViscosity, setViscosity, getMultiscale, setMultiscale,
    getJetStyle, setJetStyle,
    onThemeChange: () => { if (styledJets() && fluidDomain) applyEngineTuning('theme'); },
    getJetWells, setJetWells, loopProblem, wellOverride: () => requestedWells,
    getWaveInks, setWaveInks, wasShut: () => lastRenderedShut,
    getOverlayDirty: () => fluidOverlayDirty, setOverlayDirty: (v) => { fluidOverlayDirty = !!v; },
    getNeedsRender: () => fluidNeedsRender, setNeedsRender: (v) => { fluidNeedsRender = !!v; },
    markDirty() { fluidOverlayDirty = true; fluidNeedsRender = true; },
    invalidateSize: () => fluidGL.invalidateSize(), captureOldPicToDom, ensureDomain: ensureFluidDomain,
    feedJets, stepAndRender, stepForShot, seedBurst: seedFluidBurst, burst: fluidBurst,
    resetOnLoad, applyOnLoad, applyOnPrintChange, syncUI: syncFluidUI, onPaintStart, onPaintMove, onPaintEnd,
    stats: engineStats, state: fluidState,
    getFidelityMetrics: () => glCall('getFidelityMetrics'),
    getStepClock: () => renderedClock,
    getGpuMetrics: () => glCall('getGpuMetrics'),
    resetGpuMonitor: () => glCall('resetGpuMonitor', undefined),
    getSceneTex: () => glCall('getSceneTex'),
    getTcDye: () => glCall('getTcDye'),
    getGlContext: () => glCall('getGlContext'),
    consumeTransitions: () => glCall('consumeTransitions', []),
    jetsState, jetsTune, jetsStep, jetsTurn, turnSolveProgress, fluidShutter: readShutLog, painted: paintedState,
    getWaveTime: () => jetSet?.waves ? jetSet.t : null,
    apiSlice: () => ({
      setFluidMode, fluid: engineStats, fluidBurst, jets: jetsState, jetsTune, jetsStep, jetsTurn,
      waves: wavesState, specks: specksState, fluidShutter: readShutLog, painted: paintedState,
    }),
  };
}
