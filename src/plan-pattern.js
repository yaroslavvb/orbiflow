// plan-pattern.js — the plan of a frame of the Pattern pane: which painter draws it, what scene is built for it, what
// is laid over it, and what is warmed once it stands.
//
// Until Sun 13 Dec 2026 this was some forty conditions inside draw2 (page-loop.js), between its builds and its draws,
// and a change to any one of them moved the painter of views nobody had named. His words that day: "The 706 places to
// decide how to draw frame is too much. It needs to be centralized, and the contexting needs to be reduced
// significantly." Each condition is here as it stood, under the comment that records the note of his that made it.
// draw2 gathers what the page knows, asks, and carries the answer out: it holds no condition that chooses. The move
// changed no frame: test/plan-pattern.test.js keeps the conditions as they stood at df5c945 and sets them against
// these, field for field and question for question, over every combination of what a stage reads.
//
// This file imports nothing, and touches no canvas, no GL, no DOM and no clock.
//
// FACTS AND QUESTIONS. A stage is given FACTS: plain values that draw2 has in hand (the page's own variables, what
// follows from the print's and the surface's names, the flags, whether a painter has a method at all). What is asked
// of a painter or of Play, what costs a walk and what reads the clock is a QUESTION, and a question is asked only where
// the conditions before it hold, as draw2 asked it: disc.js makes the folding painter the first time it is asked
// whether it can draw, and a hold reads the clock. So a stage that has questions is written as steps (`function*`):
// where it comes to a question it gives the question's name and stops, and it goes on with the answer. It cannot ask
// anything itself.
//   ask(steps, page)        draw2's way. `page` has a function for each question, called when the steps come to it,
//                           each time they do, and never otherwise.
//   settle(steps, answers)  a tool's way, and a test's: every answer in hand, as a plain value. The stage is then a
//                           pure function of plain values.
// A stage's result is a frozen plain record. `planX.asks` lists the questions of a stage that has steps.
//
// WHAT A RESULT HOLDS. A name for what was decided (painter: 'folding' | 'strands' | 'reproject' | 'sphere-gl' |
// 'sphere-2d' | 'bad'; scene: 'full' | 'marks-only' | 'only-lines' | 'none'; and so on), and under their old names the
// very values draw2 goes on to hand to the painters (useDomainGLNow, skippedSceneForDomain, carryNames, ...), of the
// kind they were: disc.js tells `useDomainGL: false` from one that is not set.
// A painter's name is what is planned, not what was drawn. 'folding' is domain-gl.js (it folds the plane onto one cell
// and reads the cell's atlas). 'strands' is the other one, the painter of the still picture (chain-gl.js, or the 2D
// canvas: which of the two, disc.js still finds by trying). A 'folding' frame that its painter could not draw is drawn
// again by the other (planFallback). On the sphere disc.js finds the painter by trying too: the plan's name there is
// what the scene of a moving view goes by.
//
// THE STAGES, in the order draw2 comes to them:
//   every kind of surface    planCanvas, planBase, planCollar
//   the sphere               planSphere, planSphereRest, planSphereWarm
//   the hyperbolic plane     planPhase, planPainter, planReproject, planLines, planScene, planTiler, planDraw,
//   and the flat one         planFallback, planRedraw, planAnchor, planLoad, planWarm
//   once a picture stands    planWarmDue (the warming's timer), planPlayWarm
//   the fluid's own frames   planFluidSkip (the stage 'pattern.render': may draw2 be left out)

const done = Object.freeze;

/** The prints of whole pieces side by side: print-kinds.js, fillsPlane, whose list this is (test/checkerboard.test.js). */
export const isFill = (print) => print === 'quotient' || print === 'pants' || print === 'checker';

// The painter, scene padding and Play must agree on which chart uses the
// upper half-plane's orientation and framing.
export const isHalfPlane = chart => chart === 'uhp';
const straightRim = chart => chart === 'uhp' || chart === 'band';

/** draw2's way: each question is asked of the page when the steps come to it, each time they do, and never otherwise. */
export function ask(steps, page) {
  let step = steps.next();
  while (!step.done) {
    const answer = page[step.value];
    if (typeof answer !== 'function') throw new Error(`plan-pattern: the plan asks "${step.value}", and the page was given no answer to it`);
    step = steps.next(answer());
  }
  return step.value;
}

/** A tool's way, and a test's: every answer in hand as a plain value. `heard`, if given, is told each question as it is asked. */
export function settle(steps, answers, heard = null) {
  let step = steps.next();
  while (!step.done) {
    if (!(step.value in answers)) throw new Error(`plan-pattern: the plan asks "${step.value}", and no answer was given`);
    if (heard) heard(step.value);
    step = steps.next(answers[step.value]);
  }
  return step.value;
}

// ───────────────────────────────────────────── every kind of surface ─────────────────────────────────────────────

/**
 * Whose canvas holds the picture: the pane's own, or one under the marks (`fluidOn`), which leaves the pane the marks
 * alone. The fluid is asked whether it has its domain only for a print of the fluid's.
 * Facts: fluidy, scrollLayout (of the print).
 */
export function* planCanvas(f) {
  // Clocks and Scrolls share a canvas under the marks, as the fluid prints do.
  const fluidOn = (f.fluidy && (yield 'fluidDomain')) || f.scrollLayout;
  return done({ fluidOn });
}
planCanvas.asks = done(['fluidDomain']);

/**
 * What the print wants of the pane, before anything is built.
 * Facts: kind 'H' | 'E' | 'S' | 'B'; print (its name); fluidy, strandy, figured (of that print); fluidOn (planCanvas's:
 * a canvas under the marks holds the picture, the fluid's with its domain, or the Clocks' and the Scrolls');
 * inLodStill (a still is being taken); now and slideUntil (ms, one clock).
 */
export function planBase(f) {
  const effectiveStrands = f.strandy || (f.fluidy && !f.fluidOn);
  const outlineStrands = !effectiveStrands && f.figured && !f.fluidOn && f.kind !== 'B';
  const wantCollar = effectiveStrands || outlineStrands;
  const sliding = !f.inLodStill && f.now < f.slideUntil;
  // Only hyperbolic Voronoi uses the shorter neighbour search. Other
  // prints have no worker refinement, so keep the ordinary outlines.
  const fastCollar = effectiveStrands && sliding && f.kind === 'H' && (f.fluidy || f.print === 'chain');
  return done({
    // whose painters draw: the bad orbifold's diagram, the sphere's, or the two planes'
    world: f.kind === 'B' ? 'bad' : f.kind === 'S' ? 'sphere' : 'plane',
    painter: f.kind === 'B' ? 'bad' : null,
    fluidOn: f.fluidOn,
    effectiveStrands,
    outlineStrands,
    wantCollar,
    // whose outlines the collar holds: the first part of its key
    collarOf: f.fluidy && !f.fluidOn ? 'chain' : outlineStrands ? 'outlines' : f.print,
    sliding,
    fastCollar,
    // the pane itself drew the picture (the meter's `drewNonFluid2`): not over a canvas of the fluid's, and not for a still
    nonFluidDraw: !f.fluidOn && !f.inLodStill,
  });
}

/**
 * The outlines (the collar): are those in hand this view's, and where do new ones come from.
 * Facts: c.key (this view's); c.worker (what the worker last sent: { key, fast, collar }); c.sliderWorker (the flag
 * 'slider.worker').
 */
export function* planCollar(base, c) {
  const builtCollars = base.wantCollar && (c.key !== (yield 'collarFor') || (yield 'collarFast') !== base.fastCollar);
  const fromWorker = !!(builtCollars && !base.fastCollar && c.worker.key === c.key && !c.worker.fast && c.worker.collar);
  return done({
    builtCollars,
    // 'kept': those in hand; 'worker': the full ones the worker made after a slider's fast ones; 'walk': made now
    source: !builtCollars ? 'kept' : fromWorker ? 'worker' : 'walk',
    // the fast ones of a slider go to the worker, to be made in full
    refine: !!(builtCollars && !fromWorker && base.fastCollar && c.sliderWorker),
  });
}
planCollar.asks = done(['collarFor', 'collarFast']);

// ──────────────────────────────────────────────────── the sphere ─────────────────────────────────────────────────

/**
 * The sphere's frame: its painter, and whether the scene of the view is walked.
 * Facts: marks, decomposing, motion, glide; sphereGL (the flag 'sphere.gl'); print, figured, woven.
 */
export function* planSphere(base, s) {
  const useSphereGL = !base.fluidOn && (yield 'chainGL') && s.sphereGL;
  const skipViewScene = (useSphereGL || (base.fluidOn && !s.marks && !s.decomposing)) && !!(s.motion || (yield 'moving') || s.glide || (yield 'play'));
  return done({
    painter: useSphereGL ? 'sphere-gl' : 'sphere-2d',
    scene: skipViewScene ? 'none' : 'full',
    useSphereGL,
    skipViewScene,
    commas: !!(s.figured && !base.fluidOn),
    weave: !!(s.woven && !base.fluidOn),
    kagome: s.print === 'kagome',
    named: s.decomposing,
  });
}
planSphere.asks = done(['chainGL', 'moving', 'play']);

/** Is the sphere at rest. It is asked once the scene stands, and reads the clock last. Facts: glide, pendingSlide, restAfter (ms). */
export function* planSphereRest(s) {
  const restS = !(yield 'moving') && !(yield 'holding') && !s.glide && !(yield 'play') && !s.pendingSlide && (yield 'sinceMoved') >= s.restAfter;
  return done({ rest: restS });
}
planSphereRest.asks = done(['moving', 'holding', 'play', 'sinceMoved']);

/** Are the sphere's marks made ahead, at rest. Facts: flows (the print is one of the fluid's: a turning ball has its marks from the same faces); marks; canWarmMarks (the pane has the method). */
export function planSphereWarm(base, s, rest) {
  return done({ marks: !!(rest && (!base.fluidOn || s.flows) && s.marks && s.canWarmMarks) });
}

// ─────────────────────────────────────── the hyperbolic plane and the flat one ────────────────────────────────────

/**
 * What the hand is doing: does the picture move, is it at rest.
 * Facts: motion, glide, pendingSlide, zoomChanged; sinceMoved and restAfter (ms).
 */
export function* planPhase(h) {
  const movingOverlay = !!(h.motion || (yield 'moving') || (yield 'holding') || h.glide || (yield 'play') || h.zoomChanged);
  const rest = !(yield 'moving') && !(yield 'holding') && !h.glide && !(yield 'play') && !h.pendingSlide && h.sinceMoved >= h.restAfter;
  return done({ movingOverlay, rest });
}
planPhase.asks = done(['moving', 'holding', 'play']);

function* manyFigures(v) {
  const area = v.figured && !isHalfPlane(v.chart) ? (yield 'cellArea') : 0;
  return area > 0 && area < 1;
}

/**
 * Which painter draws the pattern: the folding one, or the other.
 * Facts, the view (the same record goes to every stage of the two planes):
 *   kind, st (the surface's state: elementary, colorSym, F, halfFunnels and cuts are read), euclid, encKey
 *   chart (the one shown), chartKind (the hyperbolic plane's setting), euclidChart, frieze, rosette, zoom
 *   print, figured, woven, motif, scrollLayout, fluidOn
 *   marks, decomposing, pane (the commas' pane is over the picture)
 *   selected (how many), active (a cut, or null), preview, probe
 *   motion, pendingSlide, zoomChanged, sliding, inLodStill, preRaw, allowOnlyLines
 *   hasFolding (the pane can ask the folding painter); domainGL, commasGlRest (the flags 'domain.gl', 'commas.glRest')
 */
export function* planPainter(v, phase) {
  const { rest, movingOverlay } = phase;
  const isWallpaper = v.kind === 'E' && !v.frieze && !v.rosette;
  // (the two charts that show the whole of a flat surface's plane, to infinity. The folding painter draws every print there, a
  // slider's way too: a list of copies ends somewhere, and a hole came round infinity as a slider moved. The prints of
  // whole pieces side by side it has as a law, flat-law.js: which piece a pixel lies in is worked out there and then. And
  // over a print that has a canvas of its own, a fluid's or the Clocks', it draws the group's marks, flat-marks.js:
  // marksFolded)
  const wholePlane = isWallpaper && v.euclidChart !== 'plane';
  const fills = (v.kind === 'H' || v.kind === 'E') && isFill(v.print), lawDrawn = fills && wholePlane;
  const marksFolded = !!(wholePlane && v.fluidOn && v.marks && v.domainGL && v.hasFolding && !v.inLodStill && !v.pane);
  // may the folding painter be asked at all (draw2 makes what it is asked about, and asks, only then)
  const askFolding = (
    v.domainGL &&
    v.hasFolding &&
    !v.inLodStill &&
    !v.fluidOn &&
    !v.pane &&
    (!v.woven || (wholePlane && (v.print === 'weave' || (v.print === 'kagome' && !v.euclid)))) &&
    !v.probe &&
    ((!v.sliding && !v.pendingSlide) || wholePlane) &&
    (v.kind === 'H' || (isWallpaper && !(v.euclidChart === 'plane' && v.zoom < 0.6)))
  );
  const domainGLSupported = !!(askFolding && (yield 'folding'));
  const isDomainGLCrisp = !!(domainGLSupported && (yield 'crisp'));
  // (the number in the ring of an order of 10 or more, and the ticks across the waist of a surface with two ends:
  // the pane lays them over the picture at rest, and the folding painter has neither in its picture of one cell. So
  // the pane needs the list of their places, at every rest)
  const ringsAtRest = !!(rest && v.marks && (yield 'ringOrders'));
  const ticksAtRest = !!(rest && v.kind === 'H' && v.st && v.st.elementary && v.marks && v.print === 'chain');
  const allowFiguredRest = !(rest && v.figured && !v.commasGlRest);
  // (a colour symmetry, color-sym.js: the folding painter is the one that knows which triangle shows which
  // permutation of the inks. So it paints the pattern at every zoom and at rest too: where its picture of the
  // ground is stretched it is a little soft, and still in the right colours. Until Wed 9 Dec 2026 the other
  // painter took over there, and the colouring went out as the zoom came in.)
  const symPainted = !!(v.kind === 'H' && v.st && v.st.colorSym);
  // (the half-plane moves by the folding painter, whose bands and thin lines come out as wide there as in the still
  // picture, domain-gl.js, bakeField and bakeLines. A funnel's tint and the line at its edge are in no such field: they
  // swelled as a hand came down. Where a surface has one, the painter of the still picture draws the moving one too, in
  // every print: there are few copies to draw.)
  const onePainter = v.kind === 'H' && straightRim(v.chart) && !symPainted && !!v.st && ((v.st.F || 0) > 0 || (v.st.halfFunnels || 0) > 0);
  const zoomStretchedDom = !isDomainGLCrisp && !symPainted && ((v.kind === 'H' && !isHalfPlane(v.chart)) || (v.kind === 'E' && v.euclidChart === 'plane'));
  // ONE PAINTER FOR THE PICTURE AT REST AND IN MOTION: the two do not draw one thickness (a band is held to 11 px on
  // the screen by the one, and in the cell's own picture by the other), so wherever one took over from the other the
  // bands, the marks and the outlines changed. Until Sat 12 Dec 2026 the folding one drew every motion and the other
  // one the rest: with the scissors on (since Thu 10 Dec: 4 to 28 % of the picture changed as a hand came down and
  // again when it let go, and the chosen features lost their yellow line meanwhile), and with them off where an
  // order is 10 or more (5 to 10 %) and on the surfaces with two ends (1 %). Now the folding one draws both wherever
  // it is sharp enough for rest.
  // Except with the scissors on where there is a cut, seen or not yet: a slider makes a new surface at every step, too
  // fast for an atlas of its cell, so the other painter draws a slider's way, and with it the rest before and after
  // and every drag. It costs no more there (the copies are walked at each frame for their names), but for the prints
  // with figures on the few smallest mirror surfaces (*2223, 2*23 and their like), where it draws so many that the
  // folding one keeps them, in the charts where that one draws the rest too.
  // And except where the cell is so large that its picture is coarse at the cell's ends (domain-bake.js, farTexels): the
  // other painter draws such a surface always. It has few copies in the picture.
  const cellTooLarge = !!(domainGLSupported && v.kind === 'H' && !symPainted && (yield 'coarse'));
  // (the Pants in the flat plane too: its cut is a line held to a few pixels on the screen, which the folding painter
  // draws as wide as it is in the cell's own picture: a motion would begin and end with the lines changing. And the
  // Quotient there, since Sun 20 Dec 2026: its pieces are whole triangles of a bigger group given to one feature's
  // copies, with such lines between them, and a cut in ink on 2222, ∗2222 and 2∗22. Where the whole plane is in the
  // picture the folding painter has no cell's picture of them, and draws them always: lawDrawn)
  // (nor what the Surface wears, whose bands go by the plane's measure, torus-print.js, penOf: the folding painter's are as wide as in the cell's own picture. But a finer part of a picture that this
  // one drew it draws too, where it is as sharp: disc.js, setPart)
  const strandsOnly = cellTooLarge || (v.worn && !v.figured && !symPainted && !(v.refolds && isDomainGLCrisp)) || (fills && !lawDrawn) || (v.decomposing && (v.kind === 'E'
    ? isWallpaper && v.euclidChart === 'plane'
    : v.kind === 'H' && !symPainted && !!v.st.cuts && Object.keys(v.st.cuts).length > 0 && !(yield* manyFigures(v))));
  // The Voronoi of the hyperbolic plane and of the flat one goes by one rule under Play, in its last exposure and at
  // rest (n-1208-141348: "3333's Voronoi animation pops when paused"). On the half-plane too the folding painter draws
  // it at rest and in motion where no mark is shown, with the bands as wide as the other painter has them (domain-gl.js,
  // bakeField). With the marks shown it draws the motion, the marks over it (marksOverUhp), and the other one the rest:
  // that one takes four times as long for a frame of a drag there.
  // The band rests with the painter it moves with, the marks shown or not. From its first day, Wed 16 Dec 2026, to Tue
  // 22 Dec it rested with the other one where they were shown: ∗642's Rings lost 11 of L* across the strip in the frame
  // in which a slide began and its Ripples gained 10, the marks' key (G) did the same to them, and two walks were made of
  // the plane, one for each painter.
  const steadyVoronoi = v.print === 'chain' && (v.kind === 'H' || v.chart === 'plane');
  const useDomainGLNow = domainGLSupported && !strandsOnly && !onePainter && (symPainted || (steadyVoronoi
    ? (isDomainGLCrisp || v.chart === 'band' || (isHalfPlane(v.chart) && (!v.marks || !rest || movingOverlay)))
    : (!rest && !zoomStretchedDom)
    || (movingOverlay && !zoomStretchedDom)
    || (allowFiguredRest && isDomainGLCrisp)
    || (v.kind === 'E' && v.euclidChart !== 'plane')
  ));
  // (on the disc and on Klein's chart the marks are in its picture of the cell, and swell with every zoom: from some zoom on they are laid over it, domain-gl.js, marksOf)
  const marksLaid = !!(useDomainGLNow && v.marks && v.kind === 'H' && !straightRim(v.chart) && (yield 'laid'));
  return done({
    painter: useDomainGLNow ? 'folding' : 'strands',
    isWallpaper,
    askFolding: !!askFolding,
    domainGLSupported,
    isDomainGLCrisp,
    ringsAtRest,
    ticksAtRest,
    allowFiguredRest,
    symPainted,
    onePainter,
    zoomStretchedDom,
    cellTooLarge,
    strandsOnly,
    steadyVoronoi,
    useDomainGLNow,
    marksFolded,
    marksLaid,
  });
}
planPainter.asks = done(['folding', 'crisp', 'ringOrders', 'coarse', 'cellArea', 'laid']);

const NO_REPROJECT = done({
  painter: null, why: null, mayReproject: false, reproject: false,
  pureRot: false, fastDragAlt: false, zoomAlt: false, slowOrTouchReproj: false,
});

/**
 * May the last sharp picture be shown again, moved, in place of a drawn frame (the painter 'reproject').
 * Facts: the view, the phase, the painter's plan; r.anchor (the sharp picture kept: { key, geo, moves, accH, zoom,
 * fullDisc, reused }, or null), r.anchorKey, r.geo and r.moves (this view's), r.builtCollars, r.jsEma (the frame's
 * own work, ms, averaged).
 */
export function* planReproject(v, phase, painter, r) {
  const sharpAnchor = r.anchor;
  // (what is laid tile by tile is drawn in every picture. It is a few draws since Tue 22 Dec 2026, chain-gl-sheets.js. Until
  // then one picture in three was drawn on a touch screen, 7.7 million corners of it on ∗842, and two were the last one
  // moved: the card was late with every third. "It's quite slow, but it's still showing up as 60 fps", Sat 19 Dec, his iPad)
  const mayReproject =
    !isFill(v.print) &&
    !painter.useDomainGLNow &&
    v.kind === 'H' &&
    (v.chartKind === 'disc' || v.chartKind === 'klein') &&
    !v.fluidOn &&
    !v.pane &&
    !v.decomposing &&
    !v.selected &&
    v.active === null &&
    !v.preview &&
    !v.probe &&
    !phase.rest &&
    !v.sliding &&
    !v.pendingSlide &&
    !v.inLodStill &&
    !(yield 'fading') &&
    !r.builtCollars &&
    sharpAnchor &&
    sharpAnchor.key === r.anchorKey &&
    sharpAnchor.geo === r.geo &&
    sharpAnchor.moves === r.moves &&
    sharpAnchor.fullDisc &&
    (yield 'canReproject');
  if (!mayReproject) return NO_REPROJECT;
  const acc = sharpAnchor.accH;
  const dCum = 2 * Math.asinh(Math.hypot(acc[2], acc[3]));
  const zRatio = v.zoom / Math.max(1e-6, sharpAnchor.zoom);
  const travelPx = v.motion && v.motion.open > 0 ? (yield 'travelPx') : 0;
  const isRotGen = !!(v.motion && v.motion.X && Math.abs(v.motion.X.k || 0) > 1e-4 && Math.hypot(v.motion.X.br || 0, v.motion.X.bi || 0) <= 0.25 * Math.abs(v.motion.X.k || 0));
  const pureRot = isRotGen && dCum <= 0.08 && Math.abs(zRatio - 1) < 1e-4 && travelPx >= 0.75;
  const slowOrTouchReproj = (r.jsEma > 4.5) || (yield 'mobile');
  const fastDragAlt = slowOrTouchReproj && !!v.motion && travelPx >= 1.5 && v.zoom <= 1.05 && Math.abs(zRatio - 1) < 1e-4 && dCum <= 0.35 && sharpAnchor.reused < 2;
  const zoomAlt = v.zoomChanged && v.zoom <= 1.15 && zRatio >= 0.85 && zRatio <= 1.18 && dCum <= 0.22 && sharpAnchor.reused < 1;
  const reproject = !!(pureRot || fastDragAlt || zoomAlt);
  return done({
    painter: reproject ? 'reproject' : null,
    // a turn about a point; a fast drag on a slow or a touch device; a small step of the zoom
    why: pureRot ? 'turn' : fastDragAlt ? 'fast-drag' : zoomAlt ? 'zoom' : null,
    mayReproject: true,
    reproject,
    pureRot,
    fastDragAlt,
    zoomAlt,
    slowOrTouchReproj,
  });
}
planReproject.asks = done(['fading', 'canReproject', 'travelPx', 'mobile']);

/** May the scene be its lines alone (the fluid's own overlay, in motion, with nothing marked or chosen). */
export function* planLines(v, phase) {
  const useOnlyLines = !!(
    v.allowOnlyLines &&
    !v.inLodStill &&
    v.fluidOn &&
    !v.marks &&
    !v.selected &&
    v.active === null &&
    !v.preview &&
    !v.probe &&
    !(yield 'fading') &&
    !phase.rest &&
    (!v.decomposing || (yield 'tagsSeeded'))
  );
  return done({ useOnlyLines });
}
planLines.asks = done(['fading', 'tagsSeeded']);

/**
 * What scene is built, and what is laid over the painter's picture.
 * Facts: the view, the phase, the painter's plan and the lines'; c.cones and c.cuts (how many features and cuts are
 * chosen, with what a chosen cut carves off); c.markUnitsFor and c.markUnits (the mark units in hand, and whose).
 */
export function* planScene(v, phase, painter, lines, c) {
  const { rest, movingOverlay } = phase;
  const { useDomainGLNow, ringsAtRest, ticksAtRest } = painter;
  const needMarkUnitsNow = v.marks || c.cones > 0 || v.active !== null;
  // (the half-plane's marks are never in the folding painter's picture: they are drawn over it, from a scene of the
  // marks alone. Until Sat 12 Dec 2026 it moved without one, and the marks went as a hand came down and came back when
  // it let go.)
  const marksOverUhp = v.marks && v.kind === 'H' && (straightRim(v.chart) || painter.marksLaid);
  const needSceneForMore = !!(v.decomposing || c.cones > 0 || c.cuts > 0 || v.active !== null || (v.selected === 2 && v.preview) || (yield 'fading') || ringsAtRest || ticksAtRest);
  // The pillow's Weave identifies each band's colour by which cones it
  // separates. Keep the cones for its live selection and the 2D fallback.
  const needOverlayScene = marksOverUhp || needSceneForMore || (useDomainGLNow && v.woven && !v.euclid);
  const marksAlone = useDomainGLNow && marksOverUhp && !needSceneForMore && !v.preRaw && !rest;
  // (the marks over a fluid's canvas need no copies either: the painter has them for one cell, flat-marks.js)
  const skippedSceneForDomain = (useDomainGLNow && !needOverlayScene && (!rest || !needMarkUnitsNow || (v.encKey === c.markUnitsFor && !!c.markUnits)))
    || (painter.marksFolded && !needSceneForMore);
  // Clocks walks its own tiles. An unmarked view needs no second walk
  // while its only labels are settled points already moved by disc.carry.
  // Rebuild at rest to pick new labels, and before any hit test.
  const simpleMovingScrolls = v.scrollLayout && movingOverlay && !rest &&
    !v.inLodStill && !v.pane && !v.preRaw && !v.sliding && !v.pendingSlide &&
    !needMarkUnitsNow && !v.selected && !v.preview && !v.probe && !(yield 'fading') && !(yield 'structuralOverlay');
  const carryNames = simpleMovingScrolls && v.decomposing && v.kind === 'H' && !!v.motion &&
    !v.zoomChanged && (yield 'tagsSeeded') && (yield 'canCarryNames');
  const noScene = !!(skippedSceneForDomain || (simpleMovingScrolls && (!v.decomposing || carryNames)));
  return done({
    // 'none': an empty scene stands in; 'marks-only': the marks' copies alone; 'only-lines': the lines alone, if the
    // builder finds it can (it says so: onlyLines); 'full'
    scene: noScene ? 'none' : marksAlone ? 'marks-only' : lines.useOnlyLines ? 'only-lines' : 'full',
    // what is laid over the folding painter's picture from the scene: nothing, the half-plane's marks, or more (names,
    // what is chosen, a preview, a name still fading, the rings and ticks of a rest)
    overlay: needSceneForMore ? 'more' : marksOverUhp ? 'marks' : 'none',
    useOnlyLines: lines.useOnlyLines,
    needMarkUnitsNow,
    marksOverUhp,
    needSceneForMore,
    needOverlayScene,
    marksAlone,
    skippedSceneForDomain,
    simpleMovingScrolls,
    carryNames,
    // with no scene, the marks of the cusps have a list of their own: the folding painter has all others in its picture
    cusps: !!(skippedSceneForDomain && v.marks && v.cusped),
    // with no scene, a flat surface's figures are the fixed ones
    fixedFigures: !!(noScene && v.kind === 'E' && v.euclid && v.figured),
  });
}
planScene.asks = done(['fading', 'structuralOverlay', 'tagsSeeded', 'canCarryNames']);

/**
 * What the tiler is told once the scene is in hand (page-tiler.js keeps its list of tiles in step with the camera):
 * 'sync' (the list is made again at rest: nothing walked the tiles here), 'note' (this walk is the list's), 'leave'.
 */
export function planTiler(scene, phase, onlyLinesUsed) {
  if (scene.scene === 'none') return phase.rest ? 'sync' : 'leave';
  return onlyLinesUsed ? 'sync' : scene.marksAlone ? 'leave' : 'note';
}

/**
 * What the painter is told, once the scene stands.
 * Facts: the base, the view, the phase, the painter's plan and the scene's; d.onlyLinesUsed (the builder's word),
 * d.fixedFigures (the flat surface's fixed figures are in hand), d.cones (how many are chosen), d.markUnitsFor and
 * d.markUnits (the mark units in hand, and whose), d.lod and d.drsTier (the motion's levers as the governor has them).
 */
export function planDraw(base, v, phase, painter, scene, d) {
  const weaving = v.woven, bare = base.effectiveStrands || weaving || v.fluidOn;
  const needMarkUnits = !d.onlyLinesUsed && (v.marks || d.cones > 0 || v.active !== null);
  const captureSharp = !!(
    v.zoomChanged &&
    v.kind === 'H' &&
    (v.chartKind === 'disc' || v.chartKind === 'klein') &&
    !v.fluidOn &&
    !v.pane &&
    !v.decomposing &&
    !v.selected &&
    v.active === null &&
    !v.preview &&
    v.zoom <= 1.05
  );
  // The pane takes the Clocks at full resolution throughout the shutter (disc.js).
  // Keep the marks in that same detail tier. In particular, a change of speed
  // should not resample their curves or switch the labels to a coarser layout.
  const fullOverlay = v.scrollLayout;
  return done({
    weaving,
    bare,
    // the figures: none (a scene of lines alone), the flat surface's fixed ones, or the print's own, fitted to the features
    commas: d.onlyLinesUsed ? 'none' : d.fixedFigures ? 'fixed' : 'fitted',
    fixedUnder: !(bare || !v.motif),
    // in a weave the chosen features are marked with the active cut's side
    markChosen: !!(weaving && d.cones),
    needMarkUnits,
    makeMarkUnits: !!(needMarkUnits && !scene.skippedSceneForDomain && (v.encKey !== d.markUnitsFor || !d.markUnits)),
    captureSharp,
    fullOverlay,
    kagome: v.print === 'kagome',
    ripples: v.print === 'ripples',
    preview: v.selected === 2,
    named: v.decomposing,
    keepTent: !!(fullOverlay && v.motion),
    lod: fullOverlay ? 0 : d.onlyLinesUsed ? Math.max(d.lod, 0.3) : d.lod,
    drsTier: fullOverlay ? 0 : d.drsTier,
    useDomainGL: painter.useDomainGLNow,
    carryNames: scene.carryNames,
    rest: phase.rest,
    seedTags: !!(!d.onlyLinesUsed && v.decomposing),
  });
}

/** The folding painter was planned with no scene: did it draw. If not, the other one draws the frame, with its scene. */
export function* planFallback(scene) {
  return done({ redraw: !!(scene.skippedSceneForDomain && !(yield 'glDrew')) });
}
planFallback.asks = done(['glDrew']);

/** What that second draw is told. Facts: the view, the first draw's plan; d.onlyLinesUsed, d.markUnitsFor, d.markUnits as they now stand. */
export function planRedraw(v, draw, d) {
  return done({
    tiler: d.onlyLinesUsed ? 'leave' : 'note',
    needMarkUnits: draw.needMarkUnits,
    makeMarkUnits: !!(draw.needMarkUnits && (v.encKey !== d.markUnitsFor || !d.markUnits)),
    useDomainGL: false,
    seedTags: !!(!d.onlyLinesUsed && v.decomposing),
  });
}

const NO_ANCHOR = done({ keep: false, rpx: 0, fullDisc: false });

/** Is the picture just drawn kept as the sharp one, to be shown again (planReproject). Facts: the view; box (the pane's, CSS px). */
export function* planAnchor(v, box) {
  const keep =
    v.kind === 'H' &&
    (v.chartKind === 'disc' || v.chartKind === 'klein') &&
    !v.fluidOn &&
    !v.pane &&
    !v.decomposing &&
    !v.selected &&
    v.active === null &&
    !v.preview &&
    (yield 'canReproject');
  if (!keep) return NO_ANCHOR;
  const rpxNow = yield 'rpx';
  return done({ keep: true, rpx: rpxNow, fullDisc: 2 * rpxNow <= Math.min(box.width, box.height) - 4 });
}
planAnchor.asks = done(['canReproject', 'rpx']);

/** Does this frame's own time go into the average the motion's levers go by. Facts: motion, glide, builtCollars, collarsMs. */
export function* planLoad(l) {
  const feed = (!!l.motion || (yield 'moving') || !!l.glide || !!(yield 'play')) && !l.builtCollars && l.collarsMs === 0;
  return done({ feedJsEma: !!feed });
}
planLoad.asks = done(['moving', 'play']);

/** What is warmed at rest. Facts: the view, the phase, the painter's plan and the scene's; w.canPrepare (the pane can make its GL targets ahead). */
export function planWarm(v, phase, painter, scene, w) {
  const warm = phase.rest && (painter.domainGLSupported || w.canPrepare);
  // (what the folding painter will move: nothing, where the painter of the still picture moves it too)
  const folding = painter.domainGLSupported && !painter.useDomainGLNow && !painter.strandsOnly && !painter.onePainter;
  // (and its picture of the cell with the marks and the one without, of which a zoom goes from the one to the other: marksLaid. Made in the zoom's own frame either took 23 to 70 ms)
  const both = !!(painter.useDomainGLNow && v.marks && v.kind === 'H' && !straightRim(v.chart));
  return done({
    warm: !!warm,
    folding: folding || both,
    // the marks' scene for the half-plane's first moving frame, or for that zoom, walked while nothing moves
    marksAhead: !!((folding && scene.marksOverUhp) || (both && !scene.marksOverUhp)),
  });
}

// ─────────────────────────────────────────────── once a picture stands ───────────────────────────────────────────

/** The warming's timer has come: is the page still on the view it was set for, and still at rest. */
export function* planWarmDue() {
  return done({ due: !!((yield 'model') && (yield 'sameKey') && !(yield 'moving') && !(yield 'glide') && !(yield 'play')) });
}
planWarmDue.asks = done(['model', 'sameKey', 'moving', 'glide', 'play']);

/** Is Play's line made ahead. Facts: rest, kind. */
export function* planPlayWarm(p) {
  return done({ warm: !!(p.rest && p.kind !== 'B' && !(yield 'warmLine')) });
}
planPlayWarm.asks = done(['warmLine']);

// ─────────────────────────────────────────────── the fluid's own frames ──────────────────────────────────────────

/**
 * The fluid draws itself; draw2 is for what the pane lays over it. May that be left out of this frame (a slider is
 * on its way and nothing over the fluid would change). Facts: inLodStill, now and restAfter (ms), hadSlide, didMove,
 * zoomChanged.
 */
export function* planFluidSkip(f) {
  const restNow = !(yield 'moving') && !(yield 'glide') && !(yield 'play') && !(yield 'pendingSlide') && f.now - (yield 'movedAt') >= f.restAfter;
  const canSkipFluidDraw2 = !!(
    !f.inLodStill &&
    !(yield 'structuralOverlay') &&
    !(yield 'marks') &&
    !(yield 'selected') &&
    (yield 'active') === null &&
    !(yield 'preview') &&
    !(yield 'probe') &&
    !(yield 'fading') &&
    (!(yield 'decomposing') || (yield 'tagsSeeded')) &&
    (f.hadSlide || f.now < (yield 'slideUntil')) &&
    !f.didMove &&
    !f.zoomChanged &&
    !restNow
  );
  return done({ restNow, canSkipFluidDraw2 });
}
planFluidSkip.asks = done(['moving', 'glide', 'play', 'pendingSlide', 'movedAt', 'structuralOverlay', 'marks', 'selected', 'active', 'preview', 'probe', 'fading', 'decomposing', 'tagsSeeded', 'slideUntil']);

// ─────────────────────────────────────────────── what the page's meter looks at ───────────────────────

/**
 * Of a picture that moves on an iPad or a phone, so many in a row are looked at, every half second (src/meter-probes.js): half of an
 * iPad's, and a quarter of a phone's, whose card nobody has asked yet what it takes for a look.
 */
export const looksInARow = (device) => (device.isPhone ? 8 : 15);
