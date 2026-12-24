// frame-state.js — the frame's state: what the page's loop (src/page-loop.js) knows of the frame it is drawing, in one
// record made once with the loop (createFrameState), and the table of where each field came from (FRAME_STATE).
//
// Why (docs/reports/skips-ghosts-refactors, request r2, "one frame state: what the hand is doing, worked out once a
// frame"; the spec, docs/reports/refactor/design/spec-state.md, section 1 and lane G): "is the picture moving?" had at
// least eight answers in the loop, each worked out anew where it was needed. Their record is here, so that a tool can
// list it and a reader can find every form of the question in one table. The record's fields were the loop's own
// `fstate` literal, moved whole: the same names, in the same order, with the same first values (the meters read these
// names: src/page-fidelity.js, src/page-ui-input.js, src/page.js, through pageLoop.fstate).
//
// The rule of this file: it imports nothing, and names no window, document, clock or GL (the purity of
// tools/lib/plan-proof.mjs, rulesOf). It decides nothing about drawing, so it is no plan-*.js file.
//
// test/frame-state.test.js holds it: the record against the old literal (test/legacy/frame-state.mjs, cut from git at
// BASE), and FRAME_STATE against the lines it names.

/** The commit every `from` and `home` below is a line of (git show <BASE>:<file>). */
export const BASE = '0a3b838';

/**
 * The frame's state, as a table.
 *   fields     each field of the record, and the line of the loop's old `fstate` literal at BASE it was (`from`)
 *   stages     each stage of this file: the old lines it is (`from`, at BASE), the record of its answers (`record`, a
 *              sub-record of the frame's state, made once with it), and every answer it writes, in order (`writes`:
 *              `<record>.<name>`, or a field of the frame's state itself where the old line wrote fstate's)
 *   elsewhere  every other form of "is the picture moving?", each in its home (spec-state, section 5): `form` is the
 *              name it goes by there (a constant, a function, or the call it guards), `home` the lines at BASE
 */
export const FRAME_STATE = Object.freeze({
  fields: Object.freeze({
    hadSlide: Object.freeze({ from: 'src/page-loop.js:324' }),
    hadPhase: Object.freeze({ from: 'src/page-loop.js:325' }),
    fluidRunning: Object.freeze({ from: 'src/page-loop.js:326' }),
    fluidShutNow: Object.freeze({ from: 'src/page-loop.js:327' }),
    generatorDraw: Object.freeze({ from: 'src/page-loop.js:328' }),
    animating: Object.freeze({ from: 'src/page-loop.js:329' }),
    preScene: Object.freeze({ from: 'src/page-loop.js:330' }),
    moved0: Object.freeze({ from: 'src/page-loop.js:331' }),
    didMove: Object.freeze({ from: 'src/page-loop.js:332' }),
    zoomChanged: Object.freeze({ from: 'src/page-loop.js:333' }),
    zoomLogDelta: Object.freeze({ from: 'src/page-loop.js:334' }),
    motion: Object.freeze({ from: 'src/page-loop.js:335' }),
    keepMoving: Object.freeze({ from: 'src/page-loop.js:336' }),
    restSnap: Object.freeze({ from: 'src/page-loop.js:337' }),
    drewNonFluid2: Object.freeze({ from: 'src/page-loop.js:338' }),
    drewPattern2: Object.freeze({ from: 'src/page-loop.js:339' }),
    drewSurface3: Object.freeze({ from: 'src/page-loop.js:340' }),
    notifiedSurface3: Object.freeze({ from: 'src/page-loop.js:341' }),
    consumedInputSeq: Object.freeze({ from: 'src/page-loop.js:342' }),
    hasConsumedInputSeq: Object.freeze({ from: 'src/page-loop.js:343' }),
    fastCollar: Object.freeze({ from: 'src/page-loop.js:344' }),
    inLodStill: Object.freeze({ from: 'src/page-loop.js:345' }),
  }),
  stages: Object.freeze({
    // beforeFrame, as the browser's frame begins: is there work for this frame, and of what kind (the pattern moving,
    // its picture stale, a rest to sharpen, the surface's turn, the picture moving of itself)
    gate: Object.freeze({
      from: 'src/page-loop.js:1229-1240',
      record: 'gate',
      writes: Object.freeze(['gate.fluidRunning', 'gate.patAnim', 'gate.fluidDirty', 'gate.patDirty', 'gate.needRestSnap', 'gate.st3', 'gate.surfActive', 'gate.surfWant', 'gate.isAutonomous', 'gate.hasRealWork']),
    }),
    // input.step, after the hand, the glide and Play have stepped: does the picture keep moving; is the frame a rest
    // that sharpens the last blurred picture (a hand held still within 48 ms of its last move is not yet at rest)
    afterStep: Object.freeze({ from: 'src/page-loop.js:1454-1456', record: 'step', writes: Object.freeze(['keepMoving', 'restSnap', 'step.heldGrace']) }),
    // afterFrame, as the frame is done: is the fluid still running, and was this a frame drawn for motion (the meters'
    // activeDraw: the hand, a zoom, a slide or a phase, the rest's sharpening, the fluid)
    drawn: Object.freeze({ from: 'src/page-loop.js:1292-1293', record: 'end', writes: Object.freeze(['end.fluidActiveNow', 'end.activeDraw']) }),
    // afterFrame, last: does the loop ask for another frame (loop.js's keepGoing, which the frame's end info copies)
    keep: Object.freeze({ from: 'src/page-loop.js:1335-1336', record: 'end', writes: Object.freeze(['end.keepGoing', 'end.surfKeep']) }),
  }),
  elsewhere: Object.freeze([
    // draw2's four, each a stage of the pattern's plan: the sphere's rest; the moving overlay and the rest of a phase;
    // the fluid's rest, which may leave draw2 out of a frame. draw2 runs outside a frame too (an answer of it in this
    // record would be another moment's)
    Object.freeze({ form: 'restS', home: 'src/plan-pattern.js:156' }),
    Object.freeze({ form: 'movingOverlay', home: 'src/plan-pattern.js:173' }),
    Object.freeze({ form: 'rest', home: 'src/plan-pattern.js:174' }),
    Object.freeze({ form: 'restNow', home: 'src/plan-pattern.js:548' }),
    // the meters': still and idle, moving, a DRS snap during motion, a LOD or quality switch during motion, sliding
    Object.freeze({ form: 'isFidelitySteadyIdleNow', home: 'src/page-fidelity.js:174-180' }),
    Object.freeze({ form: 'isMovingNow', home: 'src/page-fidelity.js:215-218' }),
    Object.freeze({ form: 'duringMotion', home: 'src/page-fidelity.js:625' }),
    Object.freeze({ form: 'duringMotion', home: 'src/page-fidelity.js:632' }),
    Object.freeze({ form: 'slidingNow', home: 'src/page-fidelity.js:673' }),
    // asked outside a frame, where the frame's record holds another moment's answer: the governor's rest timer; the
    // warming's timers (asked from src/page-loop.js:816 and :1093); Play's warming; the Clocks' and Draw's pane; the
    // idle warming of src/page-ui-input.js
    Object.freeze({ form: 'noteRest', home: 'src/page-loop.js:416-417' }),
    Object.freeze({ form: 'planWarmDue', home: 'src/plan-pattern.js:529-531' }),
    Object.freeze({ form: 'schedulePlayWarm', home: 'src/page.js:1449,1452' }),
    Object.freeze({ form: 'paneAnimating', home: 'src/page.js:2054,2086' }),
    Object.freeze({ form: 'isWarmBusy', home: 'src/page-ui-input.js:698-710' }),
    // the fluid's hand (fluid.step), whose answers have one reader, the fluid's step; test/pebbles-3star3.test.js pins
    // both lines word for word in page-loop.js
    Object.freeze({ form: 'movingTouchNow', home: 'src/page-loop.js:1501' }),
    Object.freeze({ form: 'swipingNow', home: 'src/page-loop.js:1502' }),
  ]),
});

/**
 * The frame's state, made once with the loop: the loop's old `fstate` literal, its fields as they were at BASE (the
 * meters read them by these names; the record is one object for the loop's life, handed out as pageLoop.fstate).
 */
export function createFrameState() {
  return {
    hadSlide: false,
    hadPhase: false,
    fluidRunning: false,
    fluidShutNow: false,
    generatorDraw: null,
    animating: false,
    preScene: null,
    moved0: 0,
    didMove: false,
    zoomChanged: false,
    zoomLogDelta: 0,
    motion: null,
    keepMoving: false,
    restSnap: false,
    drewNonFluid2: false,
    drewPattern2: false,
    drewSurface3: false,
    notifiedSurface3: false,
    // (the Pattern is drawn outside of a frame, for a picture that the Surface alone wears: page-loop.js, drawApart. 'plain': with no names)
    apart: '',
    // (and how wide its painters' px is there: torus-print.js, penOf)
    px: null,
    consumedInputSeq: 0,
    hasConsumedInputSeq: false,
    fastCollar: false,
    inLodStill: false,
    // the stages' answers, each worked out once a frame at its old moment, under the name of that moment (null until
    // the stage has run)
    gate: { fluidRunning: null, patAnim: null, fluidDirty: null, patDirty: null, needRestSnap: null, st3: null, surfActive: null, surfWant: null, isAutonomous: null, hasRealWork: null },
    step: { heldGrace: null },
    end: { fluidActiveNow: null, activeDraw: null, keepGoing: null, surfKeep: null },
  };
}

// The stages. Each is its old lines of src/page-loop.js word for word (FRAME_STATE.stages names them at BASE), in the
// levers' form (tools/lib/plan-proof.mjs): a preamble that binds the names the lines leave free and nothing else, the
// lines in their order, then its answers into its record.
//   s    the loop's own values the lines read, filled by the loop before the call (a record the loop keeps: a frame
//        allocates nothing), and the records the lines read and write (the frame's state, lodGov)
//   ask  the questions the lines ask, made once with the loop: the page's functions and the parts, so that each
//        question is asked where it was asked before, as often, and in the same order
//   out  the stage's record in the frame's state (FRAME_STATE.stages: `record`)

/**
 * The gate (beforeFrame, as the browser's frame begins): is there work for this frame, and of what kind. The pattern
 * is moving (patAnim), its picture is stale (patDirty), a rest is to sharpen the last blurred or reprojected picture
 * (needRestSnap), the surface wants its turn and has work in it (surfWant, surfActive), the picture moves of itself,
 * by the glide, Play, a coast or the surface (isAutonomous), and whether there is any work at all (hasRealWork). Writes
 * them, with the fluid's and the surface's answers they were worked out from, into `gate`.
 */
export function gate(s, ask, out) {
  const { t, lastFrameBlurred, lastFrameReproj, lodGov } = s;
  const { fluid, getPhases, getGlide, playCtrl, disc, getPendingSlide, fluidy, getDirty2, getDirty3, shown2, shown3, stage } = ask;
  const fluidRunning = fluid.isRunning();
  const patAnim = getPhases().length > 0 || !!getGlide() || !!playCtrl.getPlay() || disc.moving() || disc.holding() || !!getPendingSlide() || fluidRunning;
  const fluidDirty = fluidy() && fluid.getNeedsRender();
  const dirty2 = getDirty2(), dirty3 = getDirty3();
  const patDirty = ((dirty2 || fluidDirty || lodGov.justRestored) && shown2()) || (dirty3 && shown3());
  const needRestSnap = !patAnim && (lastFrameBlurred || lastFrameReproj);
  // (under Unfold's opaque sheet the stage still has its turns: its eye is the sheet's. It draws nothing there: gl3.js, S.veil)
  const st3 = shown3() ? stage.loopState(t) : null;
  const surfActive = !!(st3 && st3.wantTick && (st3.dirty || st3.animating || st3.smeared));
  const surfWant = !!(st3 && st3.wantTick);
  const isAutonomous = !getPendingSlide() && (!!getGlide() || !!playCtrl.getPlay() || disc.isAutonomous() || (surfActive && st3.autonomous)) && !disc.hasHand();
  const hasRealWork = patAnim || patDirty || needRestSnap || surfActive;
  out.fluidRunning = fluidRunning;
  out.patAnim = patAnim;
  out.fluidDirty = fluidDirty;
  out.patDirty = patDirty;
  out.needRestSnap = needRestSnap;
  out.st3 = st3;
  out.surfActive = surfActive;
  out.surfWant = surfWant;
  out.isAutonomous = isAutonomous;
  out.hasRealWork = hasRealWork;
}

/**
 * After the step (input.step, once the hand, the glide and Play have stepped the picture): does the picture keep
 * moving, and is this frame the rest that sharpens the last blurred or reprojected picture. A hand held still within
 * 48 ms of its last move is not yet at rest. Writes keepMoving and restSnap into the frame's state, as the old lines
 * did, and heldGrace into `step`.
 */
export function afterStep(s, ask, out) {
  const { fstate, phases, gliding, swiping, playing, didMove, lastFrameBlurred, lastFrameReproj, lodGov } = s;
  // (`performance` is the clock the loop hands: it is read where the old line read it)
  const { disc, performance, getMovedAt } = ask;
  fstate.keepMoving = phases.length > 0 || gliding || swiping || playing;
  const heldGrace = disc.holding() && (performance.now() - getMovedAt() < 48);
  fstate.restSnap = !didMove && !fstate.zoomChanged && !heldGrace && (lastFrameBlurred || lastFrameReproj || lodGov.justRestored);
  out.heldGrace = heldGrace;
}

/**
 * As the frame is done (afterFrame, before the meters' turn): is the fluid still running, and was this a frame drawn
 * for motion (the meters' activeDraw). Writes both into `end`.
 */
export function drawn(s, ask, out) {
  const { fstate, animatedScrollFallback, lodGov } = s;
  const { fluid, shown2 } = ask;
  const fluidActiveNow = fluid.isRunning();
  const activeDraw = fstate.didMove || fstate.zoomChanged || animatedScrollFallback || (shown2() && (fstate.hadSlide || fstate.hadPhase)) || (shown2() && (fstate.restSnap || lodGov.justRestored)) || fstate.fluidRunning;
  out.fluidActiveNow = fluidActiveNow;
  out.activeDraw = activeDraw;
}

/**
 * Last in the frame (afterFrame, after the meters' turn): does the loop ask for another frame. The old line wrote the
 * answer into the frame's end info for loop.js; here it writes it into `end`, and the loop copies it there.
 */
export function keep(s, ask, out) {
  const { fstate, t, blurNow, lastFrameReproj, fluidActiveNow, fidRes } = s;
  const { shown3, stage } = ask;
  const _endInfo = out;
  const surfKeep = shown3() && stage.loopState(t).wantTick;
  _endInfo.keepGoing = fstate.keepMoving || blurNow || lastFrameReproj || fstate.fluidShutNow || fluidActiveNow || (fidRes.lastActiveAt > 0 && fidRes.idleTicks < 2 && t - fidRes.lastActiveAt < 45) || surfKeep;
  out.surfKeep = surfKeep;
}
