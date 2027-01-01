// page-draw2-plane.js — a frame of the Pattern on the two planes. In the plan's order (plan-pattern.js): is the picture at
// rest, and what is the view (lookOf); which painter may have it (painterOf); may the last sharp picture be shown again,
// moved (showAgain); then what is chosen, the scene (noScene, walkScene), what the painters are told (optionsOf), the
// picture itself (paintPlane), what it cost (noteCosts), and what is made ahead at rest (warmPlane).

import { perf } from './perf.js';
import { flag } from './flags.js';
import { protoStats as sceneStats } from './pattern.js';
import { rippleStep } from './prints.js';
import { fixedEuclidFigures, CORNER_SIZE, usesRimsFor } from './commas.js';
import { I3 } from './hyp.js';
import { areaOfState, cusped } from './tree.js';
import { psuMaxTravel } from './vendor/motion/motion-60hz.js';
import { psuI, psuInv } from './vendor/psu.js';
import { markUnits, isRingOrder } from './marks.js';
import { isMotif } from './motifs.js';
import { makeEmptyScene, EMPTY_COMMAS } from './page-scene.js';
import { linesOfChosen, mirrorCorners, ordersWith } from './scene-by-feature.js';
import {
  ask, planPhase, planPainter, planReproject, planLines, planScene, planTiler, planDraw, planFallback, planRedraw, planAnchor,
  planLoad, planWarm,
} from './plan-pattern.js';
import { NAME_REST, untilRest } from './page-lod.js';
import { density } from './browser.js';

const NOOP_GPU = () => {};

export function createPageDraw2Plane(deps, {
  fstate, answers, finishRestTimer, recordConesTiming, onGeneratorDraw, omitGenOf, omitKeyOf, chosenFeatures, firstRestOf, warmSoon, warmPlay,
}, { lodGov, last, coat, scheduleRestRedraw, tendTiler, chartOnDisc, turnOnDisc }) {
  const {
    page, disc, fluid, paneBridge, sceneCtrl, spans, finishChainGl, ensureCommas, figureTheta, woven, styleOf, marksOn, isDark, shown2,
    activeEuclidChart, isFrieze, isRosette, isFeat, carvedSide, hint, movedInSight,
  } = deps;
  const { spanDiscDraw, spanScene, spanWeave } = spans;
  const { weaveOf, buildSceneForCurrent, cuspsNow } = sceneCtrl;
  const { fading, canReproject, mobile } = answers;

  let markUnitsFor = '';
  let markUnitsCached = null;
  function invalidateMarkUnits() { markUnitsFor = ''; markUnitsCached = null; }

  const protoStats = {
    name: 'incremental+motion-lod',
    minScale: 1,
    avgScale: 1,
    avgCones: 0,
    blurPasses: 0,
    _scaleSum: 0,
    _coneSum: 0,
    _frames: 0,
    get culledTrailing() { return sceneStats.culledTrailing || 0; },
    set culledTrailing(v) { sceneStats.culledTrailing = v; },
    get frames() { return sceneStats.frames; },
    get reusedTiles() { return sceneStats.reusedTiles; },
    get addedTiles() { return sceneStats.addedTiles; },
    get evictedTiles() { return sceneStats.evictedTiles; },
    get fullRebuilds() { return sceneStats.fullRebuilds; },
    get aheadSwaps() { return sceneStats.aheadSwaps; },
    get lastRebuildWhy() { return sceneStats.lastRebuildWhy; },
    get reuseRatio() { return sceneStats.reuseRatio; },
    reset() {
      this.minScale = 1;
      this.avgScale = 1;
      this.avgCones = 0;
      this.blurPasses = 0;
      this._scaleSum = 0;
      this._coneSum = 0;
      this._frames = 0;
      sceneStats.culledTrailing = 0;
      sceneStats.reset();
    },
  };

  function drawPlane(f) {
    const { probe, base, times } = f;
    const t1 = performance.now();
    const look = lookOf(f, t1);
    const { view, phase } = look;
    const painter = painterOf(f, look);
    look.folds = painter.folds || '';
    if (!coat.apart && showAgain(f, look, painter, t1)) return;
    last.reproj = false;
    const linesPlan = ask(planLines(view, phase), answers);
    const chosen = chosenOf(f), cones = chosen.cones.size;
    const scenePlan = ask(planScene(view, phase, painter, linesPlan, { cones, cuts: chosen.cuts.size, markUnitsFor, markUnits: markUnitsCached }), answers);
    const built = scenePlan.scene === 'none' ? noScene(f, look, scenePlan) : walkScene(f, look, scenePlan, t1);
    const scNow = page.pane.sc;
    if (probe) { page.hand.probe = null; if (shown2()) hint(probe.id, movedInSight(probe.before, scNow.cones)); }
    const t2 = performance.now();
    const drawPlan = planDraw(base, view, phase, painter, scenePlan, {
      onlyLinesUsed: !!built.onlyLines, fixedFigures: !!built.euclidCommas, cones, markUnitsFor, markUnits: markUnitsCached, lod: lodGov.lod, drsTier: lodGov.drsTier,
    });
    const drawOpts = optionsOf(f, look, chosen, built, scNow, drawPlan);
    const scDrawn = paintPlane(f, look, scenePlan, drawPlan, drawOpts, t1);
    times.paint = performance.now() - t2;
    // (a picture for the Surface alone, torus-print.js, paintFine: it is no frame of the page's, and nothing follows on it. But one that has the frame to itself is that frame's, and comes once more, whole, at rest)
    if (coat.apart && !coat.alone) return;
    noteCosts(f, scDrawn);
    if (base.nonFluidDraw) fstate.drewNonFluid2 = true;
    finishRestTimer(phase.rest, performance.now(), base.fluidOn);
    warmPlane(look, painter, scenePlan, drawOpts);
    warmPlay(phase.rest, f.m);
  }

  function lookOf(f, t1) {
    const { m, print, sel, motion, pendingSlide, patZoom, encKey, base } = f;
    const extraCorners = mirrorCorners(m);
    const phase = ask(planPhase({ motion, glide: f.glide, pendingSlide, zoomChanged: fstate.zoomChanged, sinceMoved: t1 - f.movedAt, restAfter: NAME_REST }), answers);
    const box = disc.rect();
    const dpr = density();
    const chartNow = chartOnDisc();
    const marks = marksOn();
    const omitGen = omitGenOf(marks);
    // (what a sharp picture of the view is told apart by: showAgain, keepAnchor, warmPlane, and the shutter of a flick, chain-gl-kept.js)
    const anchorKey = `${encKey}|${print.kind}|${chartNow}|${isDark() ? 1 : 0}|${marks ? 1 : 0}${omitKeyOf(omitGen)}|${Math.round(box.width)}|${Math.round(box.height)}|${dpr}`;
    // What the view is, in plain values: every stage of the two planes reads it (plan-pattern.js, planPainter).
    const view = {
      kind: m.kind, st: m.st, euclid: m.euclid, cusped: m.kind === 'H' && cusped(m.st), encKey,
      chart: chartNow, chartKind: f.chartKind, euclidChart: activeEuclidChart(), frieze: isFrieze(m), rosette: isRosette(m), zoom: patZoom,
      print: print.kind, figured: f.figuredPrint, woven: woven(), motif: isMotif(print.kind), scrollLayout: f.scrollLayout, fluidOn: base.fluidOn,
      marks: marksOn(), decomposing: f.decomposing, pane: paneBridge.on,
      selected: sel.length, active: f.active, preview: f.pv, probe: f.probe,
      motion, pendingSlide, zoomChanged: fstate.zoomChanged, sliding: base.sliding, inLodStill: f.inLodStill, preRaw: f.preRaw, allowOnlyLines: f.allowOnlyLines,
      hasFolding: !!disc.canUseDomainGL, worn: !!coat.px, refolds: !!disc.folded, domainGL: flag('domain.gl'), commasGlRest: flag('commas.glRest'),
    };
    return { extraCorners, phase, box, chartNow, omitGen, anchorKey, view };
  }

  function painterOf({ m, feats, riemannView, base, collars }, { chartNow, view, phase }) {
    // (what the folding painter is asked about: made when the plan first asks it, and not before)
    let domProbeOpts = null;
    const answered = {
      folding: () => disc.canUseDomainGL(domProbeOpts = {
        kind: m.kind,
        chart: chartNow,
        model: m,
        domain: fluid.domain ? fluid.domain() : null,
        marks: marksOn(),
        fluid: base.fluidOn,
        print: view.print,
        over: paneBridge.on,
        sel: { cones: new Set(), cuts: new Set() },
        preview: null,
        names: null,
        collar: base.wantCollar ? collars.inHand : [],
        ...(m.kind === 'E' ? { riemannView, cellScale: disc.cellScale, euclidSubtype: 'wallpaper' } : null),
      }),
      crisp: () => disc.isDomainGLCrisp && disc.isDomainGLCrisp(domProbeOpts),
      ringOrders: () => feats.some((x) => (x.kind === 'cone' || x.kind === 'corner') && isRingOrder(x.order)),
      coarse: () => disc.isDomainGLCoarse && disc.isDomainGLCoarse(domProbeOpts),
      laid: () => disc.laysMarks && disc.laysMarks(domProbeOpts),
      cellArea: () => areaOfState(m.st),
    };
    const plan = ask(planPainter(view, phase), answered);
    // (will it have this picture, once the card has made it? As the same plan has it then. What the Surface wears is painted once, by whoever is there)
    const then = m.kind === 'H' && plan.askFolding && !plan.domainGLSupported && !coat.apart && !view.worn ? disc.willFold?.(domProbeOpts) : null;
    const willFold = then && ask(planPainter(view, phase), { ...answered, folding: () => true, crisp: () => then.crisp, coarse: () => then.coarse, laid: () => false }).useDomainGLNow;
    return willFold ? { ...plan, folds: phase.movingOverlay || !then.stays ? 'moves' : 'stands' } : plan;
  }

  /** The last sharp picture, moved, in place of a drawn one, where the plan lets it stand (planReproject): was it shown. */
  function showAgain(f, look, painter, t1) {
    const { m, motion, moves, times } = f;
    const sharpAnchor = page.pane.sharpAnchor;
    const reprojectPlan = ask(planReproject(look.view, look.phase, painter, { anchor: sharpAnchor, anchorKey: look.anchorKey, geo: m.geo, moves, builtCollars: f.collars.built, jsEma: lodGov.jsEma }), {
      fading,
      canReproject,
      travelPx: () => {
        const d = typeof disc.deep === 'function' ? disc.deep() : null;
        return psuMaxTravel(motion.X, motion.open) * (d ? d.scalePx : disc.Rpx());
      },
      mobile,
    });
    if (!reprojectPlan.reproject) return false;
    const reprojPsu = psuInv(sharpAnchor.accH);
    let ok = false;
    perf.startSpan(spanDiscDraw);
    try {
      ok = disc.reprojectGL({
        chart: f.chartKind,
        uhpAngle: f.uhpAngle,
        dark: isDark(),
        // (a pinch that also drags has its own drag, as the drawn frames on either side of this one have)
        motion,
        zoom: f.patZoom,
        reprojPsu,
      });
    } finally {
      perf.endSpan(spanDiscDraw, finishChainGl);
    }
    if (!ok) return false;
    sharpAnchor.reused++;
    page.pane.scStale = true;
    last.reproj = true;
    times.scene = 0;
    times.weave = 0;
    times.paint = performance.now() - t1;
    perf.addCount('reprojFrames', 1);
    noteBlurPasses();
    if (f.base.nonFluidDraw) fstate.drewNonFluid2 = true;
    scheduleRestRedraw(untilRest(performance.now(), f.movedAt), false);
    return true;
  }

  /** What is chosen: the features, with those a chosen cut carves off and a chosen crown's corners; the cuts; and the lines that are lit for it, the cuts' and a chosen mirror's or cross-cap's own (until Mon 28 Dec 2026 such a one was shown by its band in the Chain, and in no other print). */
  function chosenOf(f) {
    const { sel, feats } = f;
    const cones = chosenFeatures(f), cuts = new Set(sel.filter((e) => !isFeat(e)).map((e) => e.c)), lines = new Set([...cuts, ...linesOfChosen(feats, cones)]);
    for (const c of cuts) for (const i of carvedSide(c)) cones.add(i);
    for (const x of feats) if (x.kind === 'crown' && cones.has(x.i)) for (const k of x.corners) cones.add(feats.length + k);
    return { cones, cuts, lines };
  }

  /** An empty scene in the scene's place, in the form that buildSceneForCurrent gives (page-scene.js), with how far out a walked one would go: by the rim the folding painter comes to the picture that the strands' has there (chain-gl-rim.js). */
  function noScene({ m, times }, { chartNow, phase }, scenePlan) {
    const raw = makeEmptyScene(m.kind);
    page.pane.sc = raw;
    const euclidCommas = scenePlan.fixedFigures ? fixedEuclidFigures(m.st, styleOf()) : null;
    page.pane.scStale = true;
    times.scene = 0;
    times.cones = 0;
    // (but for the cusps, whose marks are no painter's: disc.js, layCusps)
    if (scenePlan.cusps) { const t0 = performance.now(); raw.ideal = cuspsNow(); times.scene = performance.now() - t0; }
    if (!coat.apart) tendTiler(planTiler(scenePlan, phase, false), chartNow);
    return { raw, frames: [], euclidCommas, onlyLines: false, rBase: 0, rFade: m.kind === 'H' ? sceneCtrl.sceneEnd() : 0 };
  }

  function walkScene({ preRaw, base }, { chartNow, phase }, scenePlan, t1) {
    perf.startSpan(spanScene);
    try {
      const built = buildSceneForCurrent(preRaw, base.sliding, phase.movingOverlay, scenePlan.useOnlyLines, scenePlan.marksAlone);
      if (!built.kept && !coat.apart) tendTiler(planTiler(scenePlan, phase, !!built.onlyLines), chartNow, built.rBase);     // (the kept marks and the kept tiles walk none of the tiler's list)
      recordConesTiming(page.pane.sc, t1);
      return built;
    } finally {
      perf.endSpan(spanScene, NOOP_GPU);
    }
  }

  /** The figures: none, the flat surface's fixed ones, or the print's own, fitted to the features (planDraw, commas). */
  function figuresOf({ m, feats, print }, extraCorners, { frames, euclidCommas }, { commas, bare, fixedUnder }) {
    if (commas === 'none') return EMPTY_COMMAS;
    if (commas === 'fixed') {
      return {
        polys: bare ? euclidCommas.polys.map(() => null) : euclidCommas.polys,
        frames: euclidCommas.frames,
        size: euclidCommas.size,
        usesRims: euclidCommas.usesRims,
        under: fixedUnder ? euclidCommas.under : null,
      };
    }
    if (!bare) ensureCommas();
    // (a crown has no figure of its own: its corners have theirs, behind the features')
    const notCrowns = (pp, i) => (feats[i] && feats[i].kind === 'crown' ? null : pp);
    const polysSrc = bare ? null : print.polys;
    return {
      polys: (polysSrc ? polysSrc : feats.map(() => null)).map(notCrowns).concat(bare ? extraCorners.map(() => null) : print.corner),
      frames: frames.concat(extraCorners.map(() => I3)),
      size: print.size.concat(extraCorners.map((_, k) => print.cornerSize[k] ?? CORNER_SIZE)),
      usesRims: usesRimsFor(m).concat(extraCorners.map(() => false)),
      under: bare || !print.under ? null : print.under.map(notCrowns).concat(print.cornerUnder || extraCorners.map(() => null)),
    };
  }

  /** The weave's bands by their colours, those of a chosen cut lit. */
  function bandGroupsOf({ active, times }, cuts, raw) {
    const t3 = performance.now(), lit = new Set([...cuts].map(String));
    if (active !== null) lit.add(String(active));
    perf.startSpan(spanWeave);
    try {
      const groups = weaveOf(raw, lit, coat.inStrands);
      times.weave = performance.now() - t3;
      perf.setCount('bands', times.bands);
      return groups;
    } finally {
      perf.endSpan(spanWeave, NOOP_GPU);
    }
  }

  function makeMarkUnits({ m, feats, encKey }, extraCorners, sc) {
    markUnitsCached = markUnits(sc.cones, feats.length + extraCorners.length, m.kind === 'H');
    markUnitsFor = encKey;
  }

  /** All that the painters are told of the frame. */
  function optionsOf(f, { extraCorners, chartNow, omitGen, anchorKey, folds }, { cones, cuts, lines }, built, sc, drawPlan) {
    const { m, feats, print, active, motion, fluidyPrint, base } = f;
    const commas = figuresOf(f, extraCorners, built, drawPlan);
    let bandGroups = null;
    if (drawPlan.weaving) bandGroups = bandGroupsOf(f, cuts, built.raw);
    else f.times.weave = 0;
    const marked = active !== null ? new Set(carvedSide(active)) : null, mark = drawPlan.markChosen ? new Set([...cones, ...(marked || [])]) : marked;
    if (drawPlan.makeMarkUnits) makeMarkUnits(f, extraCorners, sc);
    const thetaNow = figureTheta();
    const fluidDomainNow = fluid.domain ? fluid.domain() : null;
    const crownOf = (k) => feats.find((x) => x.kind === 'crown' && x.corners.includes(k));
    // (the commas' own pane has two tones, by night as by day, and past 16 times they are drawn here in the same: page-pane.js. The names over them stay as they are over the pane)
    const tones = paneBridge.tones?.() ?? null;
    return {
      kind: m.kind, chart: chartNow, uhpAngle: turnOnDisc(f.uhpAngle), scene: sc, weave: bandGroups, woven: drawPlan.kagome,
      ...(m.kind === 'E' ? { euclidSubtype: f.subE || 'wallpaper', riemannView: f.riemannView, cellScale: disc.cellScale } : null),
      collar: base.wantCollar ? f.collars.inHand : [],
      // (the Surface shows its far places from nearer by than the picture has them: they keep their rings)
      levelGap: drawPlan.ripples ? rippleStep(m) * (coat.px && coat.px[1] < 1 ? 4 : 1) : 0,
      commas,
      colors: tones ? [...feats, ...extraCorners].map(() => tones[1]) : feats.map((x) => x.color).concat(extraCorners.map((_, k) => (crownOf(k) || { color: '#555' }).color)),
      orders: ordersWith(feats, extraCorners),
      markUnit: drawPlan.needMarkUnits && markUnitsFor === f.encKey ? markUnitsCached : null, sel: { cones, cuts: lines }, mark,
      preview: drawPlan.preview ? f.pv : null,
      names: feats.map((x) => (!drawPlan.named || coat.apart === 'plain' || coat.names === 'none' || x.kind === 'crown' ? null : x.name)).concat(extraCorners.map(() => null)),
      ...(coat.names === 'last' && { beforeNames: coat.beforeNames }),
      carryNames: drawPlan.carryNames,
      rest: drawPlan.rest, dark: isDark() && !tones, ...(tones && { ground: tones[0], nameLook: { dark: isDark(), colors: feats.map((x) => x.color) } }), over: paneBridge.on, cutInk: page.pane.cutInkCached,
      motion: drawPlan.keepTent ? { ...motion, keepTent: true } : motion,
      lod: drawPlan.lod,
      drsTier: drawPlan.drsTier, fluid: base.fluidOn, fluidOverlaySkip: false, marks: marksOn(), zoom: f.patZoom, sceneR: built.rFade || 0,
      ...(omitGen ? { omitGen } : null),
      onGeneratorDraw: fluidyPrint && marksOn() ? onGeneratorDraw : null,
      // Only a moving print whose own camera shutter ran needs a second,
      // transparent pass for the marks on top.
      exposeGenerators: fluidyPrint && marksOn() && fstate.fluidShutNow,
      captureSharp: drawPlan.captureSharp, pictureKey: anchorKey,
      model: m, theta: thetaNow, domain: fluidDomainNow, print: print.kind, st: m.st,
      useDomainGL: drawPlan.useDomainGL, sliding: base.sliding, ...(coat.px && { px: coat.px }), ...(folds && { folds }),
    };
  }

  /** The picture is drawn, and what the next frames may take from it is kept. The scene it was drawn from is the answer. */
  function paintPlane(f, look, scenePlan, drawPlan, drawOpts, t1) {
    let sc = drawOpts.scene, seedTags = drawPlan.seedTags;
    perf.startSpan(spanDiscDraw);
    try {
      drawOpts.comesAgain = scenePlan.skippedSceneForDomain;              // (where the folding painter does not draw it: the next line)
      disc.draw(drawOpts);
      if (ask(planFallback(scenePlan), answers).redraw) ({ sc, seedTags } = paintWithScene(f, look, scenePlan, drawPlan, drawOpts, t1));
      if (seedTags && coat.apart !== 'plain') page.pane.tagsSeeded = true;
      keepAnchor(f, look);
    } finally {
      perf.endSpan(spanDiscDraw, finishChainGl);
    }
    return sc;
  }

  /** The folding painter was planned with no scene, and did not draw: the scene is walked after all, for the other one. */
  function paintWithScene(f, look, scenePlan, drawPlan, drawOpts, t1) {
    const built = buildSceneForCurrent(f.preRaw, f.base.sliding, look.phase.movingOverlay, scenePlan.useOnlyLines);
    const redraw = planRedraw(look.view, drawPlan, { onlyLinesUsed: !!built.onlyLines, markUnitsFor, markUnits: markUnitsCached });
    if (!coat.apart) tendTiler(redraw.tiler, look.chartNow, built.rBase);
    const sc = page.pane.sc;
    recordConesTiming(sc, t1);
    if (redraw.makeMarkUnits) makeMarkUnits(f, look.extraCorners, sc);
    disc.draw({ ...drawOpts, comesAgain: false, scene: sc, markUnit: redraw.needMarkUnits ? markUnitsCached : null, sceneR: built.rFade || 0, useDomainGL: redraw.useDomainGL });
    return { sc, seedTags: redraw.seedTags };
  }

  /** The picture just drawn is kept as the sharp one, for showAgain, where the plan has a use for it (planAnchor). */
  function keepAnchor({ m, moves, patZoom }, { view, box, anchorKey }) {
    const anchorPlan = ask(planAnchor(view, box), answers);
    page.pane.sharpAnchor = anchorPlan.keep ? {
      key: anchorKey,
      geo: m.geo,
      moves,
      accH: psuI(),
      zoom: patZoom,
      Rpx: anchorPlan.rpx,
      fullDisc: anchorPlan.fullDisc,
      reused: 0,
    } : null;
  }

  /** What the painter says of its exposure (disc.js, lodInfo), its passes counted. */
  function noteBlurPasses() {
    const li = disc.lodInfo ? disc.lodInfo() : { blurPasses: 0, drsScale: 1, patScale: 1 };
    protoStats.blurPasses += li.blurPasses || 0;
    if (li.blurPasses) perf.addCount('blurPasses', li.blurPasses);
    return li;
  }

  /** What the frame cost the script, for the level of detail (page-lod.js), and at what scale it was drawn, for the page's report. */
  function noteCosts({ motion, glide, collars, times }, sc) {
    const jsFrame = times.scene + times.paint + times.weave + times.collars;
    if (ask(planLoad({ motion, glide, builtCollars: collars.built, collarsMs: times.collars }), answers).feedJsEma) {
      lodGov.jsEma = 0.25 * jsFrame + 0.75 * lodGov.jsEma;
    }
    const li = noteBlurPasses();
    const actualScale = Math.min(li.drsScale || 1, li.patScale || 1);
    if (actualScale < protoStats.minScale) protoStats.minScale = actualScale;
    protoStats._scaleSum += actualScale;
    protoStats._coneSum += sc.cones.length;
    protoStats._frames++;
    protoStats.avgScale = protoStats._scaleSum / protoStats._frames;
    protoStats.avgCones = protoStats._coneSum / protoStats._frames;
  }

  /** Ahead of the first moving frame: the folding painter's pictures of the cell, and the marks that are laid over it (planWarm). */
  function warmPlane({ phase, anchorKey, view }, painter, scenePlan, drawOpts) {
    const warmPlan = planWarm(view, phase, painter, scenePlan, { canPrepare: !!disc.prepareGLTargets });
    if (!warmPlan.warm || !firstRestOf(anchorKey)) return;
    const warmOpts = warmPlan.folding ? { ...drawOpts, motion: null, useDomainGL: true } : null;
    warmSoon(anchorKey, () => {
      try { if (warmOpts && disc.warmDomainGL) disc.warmDomainGL(warmOpts); } catch { /* ignore */ }
      try { if (warmPlan.marksAhead) buildSceneForCurrent(null, false, true, false, 'ahead'); } catch { /* ignore */ }
    });
  }

  return { protoStats, drawPlane, invalidateMarkUnits };
}
