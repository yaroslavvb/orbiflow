// page-draw2.js — a frame of the Pattern: what it has on every kind of surface. What the page knows is read once, into a
// record (frameOf); the collars are seen to (page-collars.js); the pane is told the surface. Then the sphere's painters
// draw (page-draw2-sphere.js), or the two planes' (page-draw2-plane.js). What both of them want stands here too: what a
// scene cost, the marks of the generators, and what is made ahead once a picture rests.

import { perf } from './perf.js';
import { encode, badDiagram } from './model.js';
import { keyOf } from './tree.js';
import { usesScrollLayout } from './print-kinds.js';
import { ask, planCanvas, planBase, planWarmDue, planPlayWarm } from './plan-pattern.js';
import { cardIsBusy } from './first-draw.js';
import { theLinks } from './card-programs.js';
import { createPageCollars } from './page-collars.js';
import { createPageDraw2Sphere } from './page-draw2-sphere.js';
import { createPageDraw2Plane } from './page-draw2-plane.js';

export function createPageDraw2(deps, {
  fstate, lodGov, last, coat, wv, answers, finishRestTimer, scheduleRestRedraw, tendTiler,
  chartOnDisc, turnOnDisc, tellDisc, invalidateBareFluidRimKey,
}) {
  const {
    page, disc, fluid, sceneCtrl, spans, finishChainGl, getTimes, getSphereChart, getPatZoom, getOmitGen, ensureGeoFresh,
    fluidy, strandy, figured, isDark, shown2, isPaneSeen, isFeat,
  } = deps;
  const { spanDiscDraw } = spans;
  const { moving, play } = answers;

  let inLodStill = false;
  function isInLodStill() { return inLodStill; }
  function setInLodStill(v) { inLodStill = !!v; fstate.inLodStill = inLodStill; }

  const { collarsOf } = createPageCollars({ page, fluid, fluidy, shown2, sceneCtrl, spans, answers, fstate });
  const shared = {
    fstate, answers, finishRestTimer, recordConesTiming, onGeneratorDraw, omitGenOf, omitKeyOf, chosenFeatures, firstRestOf, warmSoon, warmForHand, warmPlay,
  };
  const { drawSphere, invalidateSphereCaches } = createPageDraw2Sphere(deps, shared, { wv, coat });
  const { protoStats, drawPlane, invalidateMarkUnits } = createPageDraw2Plane(deps, shared, {
    lodGov, last, coat, scheduleRestRedraw, tendTiler, chartOnDisc, turnOnDisc,
  });

  function draw2(preRaw = null, motion = null, allowOnlyLines = false) {
    // A frame of the pattern. What it is drawn by, from what scene, with what over it, and what is warmed after it, is
    // the plan's to say (plan-pattern.js): draw2 gathers what the page knows, asks, and carries the answer out. It
    // builds and it draws; it holds no condition that chooses.
    invalidateBareFluidRimKey();
    page.pane.scStale = false;
    ensureGeoFresh();
    const f = frameOf(preRaw, motion, allowOnlyLines);
    fstate.fastCollar = Boolean(f.base.fastCollar);
    fstate.inLodStill = Boolean(f.inLodStill);
    if (f.base.world === 'bad') { drawBad(f); return; }
    f.collars = collarsOf(f);
    f.subE = tellDisc(f.m, f.uhpAngle, f.riemannView);
    if (f.base.world === 'sphere') drawSphere(f);
    else drawPlane(f);
  }

  /** What a frame is drawn from: the page's state as it stands, and what the plan makes of it for any surface (planBase). */
  function frameOf(preRaw, motion, allowOnlyLines) {
    const m = page.view.m;
    const feats = page.view.feats;
    const featAt = page.view.featAt;
    const print = page.print;
    const sel = page.choice.sel;
    const active = page.choice.active;
    const pv = page.choice.pv;
    const probe = page.hand.probe;
    const moves = page.view.moves;
    const movedAt = page.view.movedAt;
    const slideUntil = page.hand.slideUntil;
    const pendingSlide = page.hand.pendingSlide;
    const glide = page.hand.glide;
    const chartKind = page.view.chartKind;
    const sphereChart = getSphereChart();
    const uhpAngle = page.view.uhpAngle;
    const riemannView = page.view.riemannView;
    const patZoom = getPatZoom();
    const decomposing = page.layout.decomposing;
    const times = getTimes();
    const scrollLayout = usesScrollLayout(print.kind), fluidyPrint = fluidy();
    const fluidOn = ask(planCanvas({ fluidy: fluidyPrint, scrollLayout }), answers).fluidOn;
    const encKey = encode(m), t0 = performance.now();
    const figuredPrint = figured(print.kind);
    const base = planBase({ kind: m.kind, print: print.kind, fluidy: fluidyPrint, strandy: strandy(), figured: figuredPrint, fluidOn, inLodStill, now: t0, slideUntil });
    return {
      preRaw, motion, allowOnlyLines, m, feats, featAt, print, sel, active, pv, probe, moves, movedAt, pendingSlide, glide,
      chartKind, sphereChart, uhpAngle, riemannView, patZoom, decomposing, times, scrollLayout, fluidyPrint, encKey, t0,
      figuredPrint, inLodStill, base, key: base.collarOf + '|' + encKey,
      // (and what draw2 finds out on its way: collarsOf, tellDisc)
      collars: null, subE: null,
    };
  }

  function drawBad({ m, feats, patZoom }) {
    disc.kind = 'B';
    const badSc = { kind: 'B', cones: [], lines: [] };
    page.pane.sc = badSc;
    perf.startSpan(spanDiscDraw);
    try {
      disc.draw({ kind: 'B', bad: badDiagram(m.st), scene: badSc, collar: [], colors: feats.map((x) => x.color), names: [], dark: isDark(), zoom: patZoom });
    } finally {
      perf.endSpan(spanDiscDraw, finishChainGl);
    }
  }

  function recordConesTiming(scNow, tStart) {
    const times = getTimes();
    times.scene = tStart === null ? 0 : performance.now() - tStart;
    times.cones = scNow.cones.length;
    perf.setCount('cones', scNow.cones.length);
  }

  // A scene list can contain rear-facing or culled marks. Only a fresh
  // painter can say whether this frame issued mark draw commands.
  // (`drawn` 'hidden': it did, under a canvas that covers them: page-copies.js)
  function onGeneratorDraw(drawn, exposed = false, line = null) {
    fstate.generatorDraw = drawn === 'hidden' ? drawn : drawn ? (exposed ? 'exposed' : 'sharp') : 'empty';
    fstate.generatorLine = drawn ? line : null;
  }

  /** The marks the frame leaves out (page-time-color.js draws them), and what a picture is told apart by for it. */
  function omitGenOf(marks) {
    return marks && typeof getOmitGen === 'function' ? getOmitGen() : null;
  }
  function omitKeyOf(omitGen) {
    return omitGen && omitGen.omit ? '|' + omitGen.omit.key : '';
  }

  function chosenFeatures({ sel, featAt }) {
    return new Set(sel.filter(isFeat).map((e) => featAt.get(keyOf(e)).i));
  }

  // What is made ahead at rest, once for each picture that comes to rest: is it this key's first rest, then; and 16 ms
  // on, if the picture still stands (planWarmDue), what `more` makes. (It may open a painter's context, and
  // ask what the card can: while that is at a program or at a first draw the page would stand for the answer, so it comes again.)
  function firstRestOf(warmKey) {
    if (draw2.warmedKey === warmKey) return false;
    draw2.warmedKey = warmKey;
    return true;
  }
  /** Has the card enough to do? A card that links beside its line is not held by it, but while the fluid is at the programs of its first picture that waits for all the hands there are. */
  const isCardTaken = () => cardIsBusy() || (theLinks.worksBeside() && !!fluid.gl?.isActive?.() && !!fluid.gl.isCompiling?.());
  function warmSoon(warmKey, more, wait = 16) {
    setTimeout(() => {
      if (!ask(planWarmDue(), { model: answers.model, sameKey: () => draw2.warmedKey === warmKey, moving, glide: answers.glide, play }).due) return;
      if (isCardTaken()) { warmSoon(warmKey, more, 50); return; }
      more();
    }, wait);
  }
  /**
   * What a hand on the Pattern draws with: its painter's targets, and what `more` makes. That is while it is in sight: behind the Surface they were made after the pictures that this wears, and so in the first of all after a press of its tab, with a question to the card for the size of their canvas (until Thu 31 Dec
   * 2026). The first picture at rest that is seen has them made. (The painter itself the Surface has a use for as well: until it is there the 2D canvas paints what a closed figure wears.)
   */
  function warmForHand(warmKey, more) {
    warmSoon(warmKey, () => {
      const isForHand = isPaneSeen();
      if (!isForHand) draw2.warmedKey = '';
      try { if (isForHand) disc.prepareGLTargets?.(); else disc.prepareGL?.(); } catch { /* ignore */ }
      if (isForHand) more();
    });
  }
  function warmPlay(rest, m) {
    if (ask(planPlayWarm({ rest, kind: m.kind }), answers).warm) deps.schedulePlayWarm(380);
  }

  return { protoStats, invalidateMarkUnits, invalidateSphereCaches, isInLodStill, setInLodStill, draw2 };
}
