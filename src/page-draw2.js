// page-draw2.js — a frame of the Pattern.

import { request } from './loop.js';
import { perf } from './perf.js';
import { flag } from './flags.js';
import { encode, badDiagram } from './model.js';
import { scene, ribOf, protoStats as sceneStats } from './pattern.js';
import { rippleStep } from './prints.js';
import { weave } from './weave.js';
import { fixedEuclidFigures, commasSphere, CORNER_SIZE, usesRimsFor } from './commas.js';
import { I3 } from './hyp.js';
import { keyOf, areaOfState } from './tree.js';
import { psuMaxTravel } from './vendor/motion/motion-60hz.js';
import { psuI, psuInv } from './vendor/psu.js';
import { sceneSphere } from './sphere.js';
import { markUnits, isRingOrder } from './marks.js';
import { isMotif, usesScrollLayout } from './motifs.js';
import { geoWorker, serializeModel } from './geo-worker-client.js';
import { rimsMapToCollar, makeEmptyScene, EMPTY_COMMAS } from './page-scene.js';
import {
  ask, planCanvas, planBase, planCollar, planSphere, planSphereRest, planSphereWarm, planPhase, planPainter, planReproject,
  planLines, planScene, planTiler, planDraw, planFallback, planRedraw, planAnchor, planLoad, planWarm, planWarmDue, planPlayWarm,
} from './plan-pattern.js';
import { NAME_REST } from './page-lod.js';

const NOOP_GPU = () => {};

export function createPageDraw2(deps, {
  fstate, lodGov, last, wv, answers, finishRestTimer, scheduleRestRedraw, scheduleTilerEpochSyncIfNeeded, noteTilerSceneBuilt,
  chartOnDisc, turnOnDisc, tellDisc, invalidateBareFluidRimKey,
}) {
  const {
    page, disc, fluid, paneBridge, sceneCtrl, spans, finishChainGl, getTimes, getSphereChart, getPatZoom, getOmitGen,
    ensureGeoFresh, ensureCommas, figureTheta, fluidy, strandy, woven, figured, styleOf, marksOn, isDark, shown2,
    activeEuclidChart, isFrieze, isRosette, isFeat, carvedSide, hint, movedInSight,
  } = deps;
  const { spanDiscDraw, spanCollars, spanScene, spanWeave } = spans;
  const { weaveOf, chainOf, buildSceneForCurrent } = sceneCtrl;
  const { moving, holding, play, fading, canReproject, mobile } = answers;

  let inLodStill = false;
  let sphereCanonCache = null;
  let sphereViewSceneCache = null;
  let markUnitsFor = '';
  let markUnitsCached = null;

  const workerCollarCache = { key: '', fast: false, collar: null };
  let geoWorkerSeq = 0;
  geoWorker.setOnResult((res) => {
    const m = page.view.m;
    if (!res || !res.ok || !res.rims || !m || m.kind !== 'H') return;
    const print = page.print;
    const curKey = (fluidy() && !fluid.hasDomain() ? 'chain' : print.kind) + '|' + encode(m);
    if (res.key !== curKey) return;
    const converted = rimsMapToCollar(res.rims, page.view.feats);
    workerCollarCache.key = res.key;
    workerCollarCache.fast = !!res.fast;
    workerCollarCache.collar = converted;
    if (page.pane.collarFor === curKey && page.pane.collarFast && !res.fast) {
      page.pane.collar = converted;
      page.pane.collarFor = curKey;
      page.pane.collarFast = false;
      fstate.fastCollar = false;
      if (shown2()) { page.pane.dirty2 = true; request(); }
    }
  });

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
  function invalidateMarkUnits() { markUnitsFor = ''; markUnitsCached = null; }
  function invalidateSphereCaches() { sphereCanonCache = null; sphereViewSceneCache = null; }
  function isInLodStill() { return inLodStill; }
  function setInLodStill(v) { inLodStill = !!v; fstate.inLodStill = inLodStill; }
  function recordConesTiming(scNow, tStart) {
    const times = getTimes();
    times.scene = tStart === null ? 0 : performance.now() - tStart;
    times.cones = scNow.cones.length;
    perf.setCount('cones', scNow.cones.length);
  }

  // A scene list can contain rear-facing or culled marks. Only a fresh
  // painter can say whether this frame issued mark draw commands.
  function onGeneratorDraw(drawn, exposed = false, line = null) {
    fstate.generatorDraw = drawn ? (exposed ? 'exposed' : 'sharp') : 'empty';
    fstate.generatorLine = drawn ? line : null;
  }

  function draw2(preRaw = null, motion = null, allowOnlyLines = false) {
    // A frame of the pattern. What it is drawn by, from what scene, with what over it, and what is warmed after it, is
    // the plan's to say (plan-pattern.js): draw2 gathers what the page knows, asks, and carries the answer out. It
    // builds and it draws; it holds no condition that chooses.
    invalidateBareFluidRimKey();
    page.pane.scStale = false;
    ensureGeoFresh();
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
    const { wantCollar, outlineStrands, fastCollar, sliding } = base;
    const key = base.collarOf + '|' + encKey;
    fstate.fastCollar = Boolean(fastCollar);
    fstate.inLodStill = Boolean(inLodStill);
    if (base.world === 'bad') {
      disc.kind = 'B';
      const badSc = { kind: 'B', cones: [], lines: [] };
      page.pane.sc = badSc;
      perf.startSpan(spanDiscDraw);
      try {
        disc.draw({ kind: 'B', bad: badDiagram(m.st), scene: badSc, collar: [], colors: feats.map((x) => x.color), names: [], dark: isDark(), zoom: patZoom });
      } finally {
        perf.endSpan(spanDiscDraw, finishChainGl);
      }
      return;
    }
    const collarPlan = ask(planCollar(base, { key, worker: workerCollarCache, sliderWorker: flag('slider.worker') }), answers);
    const builtCollars = collarPlan.builtCollars;
    if (builtCollars) {
      perf.startSpan(spanCollars);
      try {
        if (collarPlan.source === 'worker') {
          page.pane.collar = workerCollarCache.collar;
          page.pane.collarFor = key;
          page.pane.collarFast = false;
          times.collars = performance.now() - t0;
        } else {
          page.pane.collar = chainOf({ ...(fastCollar ? { fast: true, slider: true } : null), ...(outlineStrands ? { outlines: true } : null) });
          page.pane.collarFor = key;
          page.pane.collarFast = fastCollar;
          times.collars = performance.now() - t0;
          if (collarPlan.refine) {
            const starts = {};
            for (const x of feats) starts[x.key] = print.theta[x.i] || 0;
            geoWorker.warmUp();
            geoWorker.submit({ key, m: serializeModel(m), starts, wantRims: true, wantDomain: false, seq: ++geoWorkerSeq });
          }
        }
      } finally {
        perf.endSpan(spanCollars, NOOP_GPU);
      }
    } else times.collars = 0;
    if (!wantCollar) { page.pane.collarFast = false; fstate.fastCollar = false; }
    const collar = page.pane.collar;
    const subE = tellDisc(m, uhpAngle, riemannView);
    if (base.world === 'sphere') {
      const sKey = m.st.key || encode(m);
      if (!sphereCanonCache || sphereCanonCache.key !== sKey) {
        sphereCanonCache = {
          key: sKey,
          canonScene: sceneSphere({ ...m.st, view: I3.slice() }),
          commas: null,
          weave: null,
        };
      }
      const marksS = marksOn();
      const spherePlan = ask(planSphere(base, { marks: marksS, decomposing, motion, glide, sphereGL: flag('sphere.gl'), print: print.kind, figured: figuredPrint, woven: woven() }), answers);
      const skipViewScene = spherePlan.skipViewScene;
      const t1 = performance.now();
      let sc = page.pane.sc;
      if (skipViewScene) {
        page.pane.scStale = true;
        times.scene = 0;
      } else {
        const vS = m.st.view;
        const cv = sphereViewSceneCache && sphereViewSceneCache.view;
        const hitViewSc = !!(sphereViewSceneCache && sphereViewSceneCache.key === sKey && vS && cv && vS.every((v, i) => v === cv[i]));
        if (hitViewSc) {
          sc = sphereViewSceneCache.sc;
          page.pane.sc = sc;
          recordConesTiming(sc, null);
        } else {
          perf.startSpan(spanScene);
          try {
            sc = scene(m, 2);
            page.pane.sc = sc;
            sphereViewSceneCache = { key: sKey, view: vS ? vS.slice() : null, sc };
            recordConesTiming(sc, t1);
          } finally {
            perf.endSpan(spanScene, NOOP_GPU);
          }
        }
      }
      const t2 = performance.now();
      const cones = new Set(sel.filter(isFeat).map((e) => featAt.get(keyOf(e)).i));
      let sphereCommas = null;
      if (spherePlan.commas) {
        if (!sphereCanonCache.commas || sphereCanonCache.commasStyle !== styleOf()) { sphereCanonCache.commas = commasSphere(m.st, styleOf()); sphereCanonCache.commasStyle = styleOf(); }
        sphereCommas = sphereCanonCache.commas;
      }
      let sphereWeave = null;
      if (spherePlan.weave) {
        if (!sphereCanonCache.weave) {
          perf.startSpan(spanWeave);
          try {
            sphereCanonCache.weave = weave(m);
          } finally {
            perf.endSpan(spanWeave, NOOP_GPU);
          }
        }
        sphereWeave = sphereCanonCache.weave;
      }
      if (sphereWeave) {
        wv.W = sphereWeave; wv.at = encKey; times.bands = (sphereWeave.bands || []).length;
        perf.setCount('bands', times.bands);
        if (spherePlan.kagome) {
          const byCol = new Map();
          for (const b of sphereWeave.bands || []) {
            let g = byCol.get(b.color);
            if (!g) byCol.set(b.color, (g = { color: b.color, classes: [] }));
            g.classes.push({ key: 'S:' + b.index, k: b.index, len: 2 * Math.PI, drawn: 1, fade: 1 });
          }
          wv.picked = [...byCol.values()];
          const cols = wv.picked.map((g) => g.color);
          wv.pile = cols.map((c, i) => ({ color: c, over: cols.filter((_, j) => j !== i && (cols.length === 3 ? (i + 1) % 3 === j : j > i)) }));
        } else {
          wv.picked = null; wv.pile = null;
        }
      } else {
        wv.W = null; wv.picked = null; wv.pile = null;
      }
      const restS = ask(planSphereRest({ glide, pendingSlide, restAfter: NAME_REST }), { moving, holding, play, sinceMoved: () => performance.now() - movedAt }).rest;
      const omitGenS = marksS && typeof getOmitGen === 'function' ? getOmitGen() : null;
      const sphereDrawOpts = {
        kind: 'S', sphereChart, peircePan: m.st.peircePan, scene: skipViewScene ? null : sc, sphereCanonScene: sphereCanonCache.canonScene,
        sphereView: m.st.view, sphereCommas, sphereWeave,
        woven: spherePlan.kagome,
        collar: wantCollar ? collar : [],
        ribbon: ribOf(m),
        colors: feats.map((x) => x.color),
        orders: feats.map((x) => ((x.kind === 'cone' || x.kind === 'corner') && Number.isFinite(x.order) ? x.order : 0)),
        sel: { cones, cuts: new Set() },
        names: feats.map((x) => (!spherePlan.named ? null : x.name)),
        dark: isDark(), motion, rest: restS,
        fluid: fluidOn, marks: marksOn(), zoom: patZoom,
        ...(omitGenS ? { omitGen: omitGenS } : null),
        onGeneratorDraw: (fluidyPrint || scrollLayout) && marksOn() ? onGeneratorDraw : null,
      };
      perf.startSpan(spanDiscDraw);
      try {
        disc.draw(sphereDrawOpts);
      } finally {
        perf.endSpan(spanDiscDraw, finishChainGl);
      }
      if (base.nonFluidDraw) fstate.drewNonFluid2 = true;
      const tEndS = performance.now();
      finishRestTimer(restS, tEndS, fluidOn);
      if (planSphereWarm(base, { marks: marksS, canWarmMarks: !!disc.warmSphereMarks }, restS).marks) {
        const box2S = disc.rect();
        const dprS = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
        // (the zoom by halves: the marks of a zoomed globe are cut anew at each, sphere-gl.js)
        const omitKeyS = omitGenS && omitGenS.omit ? '|' + omitGenS.omit.key : '';
        const warmKeyS = `${encKey}|${print.kind}|${sphereChart}|${isDark() ? 1 : 0}|${marksOn() ? 1 : 0}${omitKeyS}|${Math.round(box2S.width)}|${Math.round(box2S.height)}|${dprS}|${Math.round(patZoom * 2)}`;
        if (draw2.warmedKey !== warmKeyS) {
          draw2.warmedKey = warmKeyS;
          setTimeout(() => {
            if (ask(planWarmDue(), { model: answers.model, sameKey: () => draw2.warmedKey === warmKeyS, moving, glide: answers.glide, play }).due) {
              try { if (disc.prepareGLTargets) disc.prepareGLTargets(); } catch { /* ignore */ }
              try { if (disc.warmSphereMarks) disc.warmSphereMarks(sphereDrawOpts); } catch { /* ignore */ }
            }
          }, 16);
        }
      }
      if (ask(planPlayWarm({ rest: restS, kind: m.kind }), answers).warm) deps.schedulePlayWarm(380);
      times.paint = tEndS - t2;
      return;
    }

    const t1 = performance.now();
    let raw, frames, euclidCommas = null, onlyLinesUsed = false, sceneR = 0;
    const nF = feats.length;
    const isMD = m.kind === 'H' && !!m.st.mirrorDouble;
    const extraCorners = m.kind === 'H' && !isMD ? m.st.corners || [] : [];
    const crownOf = (k) => feats.find((x) => x.kind === 'crown' && x.corners.includes(k));
    const phase = ask(planPhase({ motion, glide, pendingSlide, zoomChanged: fstate.zoomChanged, sinceMoved: t1 - movedAt, restAfter: NAME_REST }), answers);
    const { movingOverlay, rest } = phase;
    const box2 = disc.rect();
    const dpr2 = Math.min(2, window.devicePixelRatio || 1);
    const chartNow = chartOnDisc();
    const marksAnchor = marksOn();
    const omitGen = marksAnchor && typeof getOmitGen === 'function' ? getOmitGen() : null;
    const omitKey = omitGen && omitGen.omit ? '|' + omitGen.omit.key : '';
    const anchorKey = `${encKey}|${print.kind}|${chartNow}|${isDark() ? 1 : 0}|${marksAnchor ? 1 : 0}${omitKey}|${Math.round(box2.width)}|${Math.round(box2.height)}|${dpr2}`;
    // What the view is, in plain values: every stage of the two planes reads it (plan-pattern.js, planPainter).
    const view = {
      kind: m.kind, st: m.st, euclid: m.euclid, encKey,
      chart: chartNow, chartKind, euclidChart: activeEuclidChart(), frieze: isFrieze(m), rosette: isRosette(m), zoom: patZoom,
      print: print.kind, figured: figuredPrint, woven: woven(), motif: isMotif(print.kind), scrollLayout, fluidOn,
      marks: marksOn(), decomposing, pane: paneBridge.on,
      selected: sel.length, active, preview: pv, probe,
      motion, pendingSlide, zoomChanged: fstate.zoomChanged, sliding, inLodStill, preRaw, allowOnlyLines,
      hasFolding: !!disc.canUseDomainGL, domainGL: flag('domain.gl'), commasGlRest: flag('commas.glRest'),
    };
    // (what the folding painter is asked about: made when the plan first asks it, and not before)
    let domProbeOpts = null;
    const painter = ask(planPainter(view, phase), {
      folding: () => disc.canUseDomainGL(domProbeOpts = {
        kind: m.kind,
        chart: chartNow,
        model: m,
        domain: fluid.domain ? fluid.domain() : null,
        marks: marksOn(),
        fluid: fluidOn,
        over: paneBridge.on,
        sel: { cones: new Set(), cuts: new Set() },
        preview: null,
        names: null,
        collar: wantCollar ? collar : [],
        ...(m.kind === 'E' ? { riemannView, cellScale: disc.cellScale, euclidSubtype: 'wallpaper' } : null),
      }),
      crisp: () => disc.isDomainGLCrisp && disc.isDomainGLCrisp(domProbeOpts),
      ringOrders: () => feats.some((x) => (x.kind === 'cone' || x.kind === 'corner') && isRingOrder(x.order)),
      coarse: () => disc.isDomainGLCoarse && disc.isDomainGLCoarse(domProbeOpts),
      cellArea: () => areaOfState(m.st),
    });
    const sharpAnchor = page.pane.sharpAnchor;
    const reprojectPlan = ask(planReproject(view, phase, painter, { anchor: sharpAnchor, anchorKey, geo: m.geo, moves, builtCollars, jsEma: lodGov.jsEma }), {
      fading,
      canReproject,
      travelPx: () => {
        const d = typeof disc.deep === 'function' ? disc.deep() : null;
        return psuMaxTravel(motion.X, motion.open) * (d ? (d.mode === 2 ? d.scalePx : d.vRefPx) : disc.Rpx());
      },
      mobile,
    });
    if (reprojectPlan.reproject) {
      const reprojPsu = psuInv(sharpAnchor.accH);
      let ok = false;
      perf.startSpan(spanDiscDraw);
      try {
        ok = disc.reprojectGL({
          chart: chartKind,
          uhpAngle,
          dark: isDark(),
          // (a pinch that also drags has its own drag, as the drawn frames on either side of this one have)
          motion,
          zoom: patZoom,
          reprojPsu,
        });
      } finally {
        perf.endSpan(spanDiscDraw, finishChainGl);
      }
      if (ok) {
        sharpAnchor.reused++;
        page.pane.scStale = true;
        last.reproj = true;
        times.scene = 0;
        times.weave = 0;
        times.paint = performance.now() - t1;
        perf.addCount('reprojFrames', 1);
        const liR = disc.lodInfo ? disc.lodInfo() : { blurPasses: 0, drsScale: 1, patScale: 1 };
        protoStats.blurPasses += liR.blurPasses || 0;
        if (liR.blurPasses) perf.addCount('blurPasses', liR.blurPasses);
        if (base.nonFluidDraw) fstate.drewNonFluid2 = true;
        scheduleRestRedraw(Math.max(16, NAME_REST - (performance.now() - movedAt)) + 8, false);
        return;
      }
    }
    last.reproj = false;
    const linesPlan = ask(planLines(view, phase), answers);
    const useOnlyLines = linesPlan.useOnlyLines;
    const cones = new Set(sel.filter(isFeat).map((e) => featAt.get(keyOf(e)).i)), cuts = new Set(sel.filter((e) => !isFeat(e)).map((e) => e.c));
    for (const c of cuts) for (const f of carvedSide(c)) cones.add(f);
    for (const x of feats) if (x.kind === 'crown' && cones.has(x.i)) for (const k of x.corners) cones.add(nF + k);
    const scenePlan = ask(planScene(view, phase, painter, linesPlan, { cones: cones.size, cuts: cuts.size, markUnitsFor, markUnits: markUnitsCached }), answers);
    const { marksAlone } = scenePlan;
    if (scenePlan.scene === 'none') {
      const emptySc = makeEmptyScene(m.kind);
      page.pane.sc = emptySc;
      raw = emptySc;
      frames = [];
      euclidCommas = scenePlan.fixedFigures ? fixedEuclidFigures(m.st, styleOf()) : null;
      onlyLinesUsed = false;
      sceneR = 0;
      page.pane.scStale = true;
      times.scene = 0;
      times.cones = 0;
      if (planTiler(scenePlan, phase, onlyLinesUsed) === 'sync') scheduleTilerEpochSyncIfNeeded(chartNow);
    } else {
      perf.startSpan(spanScene);
      try {
        const built = buildSceneForCurrent(preRaw, sliding, movingOverlay, useOnlyLines, marksAlone);
        raw = built.raw;
        frames = built.frames;
        euclidCommas = built.euclidCommas;
        onlyLinesUsed = !!built.onlyLines;
        sceneR = built.rBase || 0;
        const tiler = planTiler(scenePlan, phase, onlyLinesUsed);
        if (tiler === 'sync') scheduleTilerEpochSyncIfNeeded(chartNow);
        else if (tiler === 'note') noteTilerSceneBuilt(built.rBase);
        recordConesTiming(page.pane.sc, t1);
      } finally {
        perf.endSpan(spanScene, NOOP_GPU);
      }
    }
    let scNow = page.pane.sc;
    if (probe) { const pr = probe; page.hand.probe = null; if (shown2()) hint(pr.id, movedInSight(pr.before, scNow.cones)); }
    const t2 = performance.now();
    const drawPlan = planDraw(base, view, phase, painter, scenePlan, {
      onlyLinesUsed, fixedFigures: !!euclidCommas, cones: cones.size, markUnitsFor, markUnits: markUnitsCached, lod: lodGov.lod, drsTier: lodGov.drsTier,
    });
    const { weaving, bare, needMarkUnits, captureSharp } = drawPlan;
    let commasArg;
    if (drawPlan.commas === 'none') {
      commasArg = EMPTY_COMMAS;
    } else if (drawPlan.commas === 'fixed') {
      commasArg = {
        polys: bare ? euclidCommas.polys.map(() => null) : euclidCommas.polys,
        frames: euclidCommas.frames,
        size: euclidCommas.size,
        usesRims: euclidCommas.usesRims,
        under: drawPlan.fixedUnder ? euclidCommas.under : null,
      };
    } else {
      if (!bare) ensureCommas();
      const polysSrc = bare ? null : print.polys;
      const polys = (polysSrc ? polysSrc : feats.map(() => null)).map((pp, i) => (feats[i] && feats[i].kind === 'crown' ? null : pp)).concat(bare ? extraCorners.map(() => null) : print.corner);
      commasArg = {
        polys,
        frames: frames.concat(extraCorners.map(() => I3)),
        size: print.size.concat(extraCorners.map((_, k) => print.cornerSize[k] ?? CORNER_SIZE)),
        usesRims: usesRimsFor(m).concat(extraCorners.map(() => false)),
        under: bare || !print.under ? null : print.under.map((pp, i) => (feats[i] && feats[i].kind === 'crown' ? null : pp)).concat(print.cornerUnder || extraCorners.map(() => null)),
      };
    }
    let wovenGroups = null;
    if (weaving) {
      const t3 = performance.now(), lit = new Set([...cuts].map(String));
      if (active !== null) lit.add(String(active));
      perf.startSpan(spanWeave);
      try {
        wovenGroups = weaveOf(raw, lit);
        times.weave = performance.now() - t3;
        perf.setCount('bands', times.bands);
      } finally {
        perf.endSpan(spanWeave, NOOP_GPU);
      }
    } else times.weave = 0;
    const marked = active !== null ? new Set(carvedSide(active)) : null, mark = drawPlan.markChosen ? new Set([...cones, ...(marked || [])]) : marked;
    if (drawPlan.makeMarkUnits) {
      markUnitsCached = markUnits(scNow.cones, nF + extraCorners.length, m.kind === 'H');
      markUnitsFor = encKey;
    }
    const thetaNow = figureTheta();
    const fluidDomainNow = fluid.domain ? fluid.domain() : null;
    const drawOptsBase = {
      kind: m.kind, chart: chartNow, uhpAngle: turnOnDisc(uhpAngle), scene: scNow, weave: wovenGroups, woven: drawPlan.kagome,
      ...(m.kind === 'E' ? { euclidSubtype: subE || 'wallpaper', riemannView, cellScale: disc.cellScale } : null),
      collar: wantCollar ? collar : [],
      levelGap: drawPlan.ripples ? rippleStep(m) : 0,
      commas: commasArg,
      colors: feats.map((x) => x.color).concat(extraCorners.map((_, k) => (crownOf(k) || { color: '#555' }).color)),
      orders: feats.map((x) => ((x.kind === 'cone' || x.kind === 'corner') && Number.isFinite(x.order) ? x.order : 0)).concat(extraCorners.map((p) => (Number.isFinite(p) ? p : 0))),
      markUnit: needMarkUnits && markUnitsFor === encKey ? markUnitsCached : null, sel: { cones, cuts }, mark,
      preview: drawPlan.preview ? pv : null,
      names: feats.map((x) => (!drawPlan.named || x.kind === 'crown' ? null : x.name)).concat(extraCorners.map(() => null)),
      carryNames: drawPlan.carryNames,
      rest: drawPlan.rest, dark: isDark(), over: paneBridge.on, cutInk: page.pane.cutInkCached,
      motion: drawPlan.keepTent ? { ...motion, keepTent: true } : motion,
      lod: drawPlan.lod,
      drsTier: drawPlan.drsTier, fluid: fluidOn, fluidOverlaySkip: false, marks: marksOn(), zoom: patZoom, sceneR,
      ...(omitGen ? { omitGen } : null),
      onGeneratorDraw: fluidyPrint && marksOn() ? onGeneratorDraw : null,
      // Only a moving print whose own camera shutter ran needs a second,
      // transparent pass for the marks on top.
      exposeGenerators: fluidyPrint && marksOn() && fstate.fluidShutNow,
      captureSharp,
      model: m, theta: thetaNow, domain: fluidDomainNow, print: print.kind, st: m.st,
      useDomainGL: drawPlan.useDomainGL,
    };
    perf.startSpan(spanDiscDraw);
    try {
      disc.draw(drawOptsBase);
      let seedTags = drawPlan.seedTags;
      if (ask(planFallback(scenePlan), answers).redraw) {
        const built = buildSceneForCurrent(preRaw, sliding, movingOverlay, useOnlyLines);
        raw = built.raw;
        frames = built.frames;
        euclidCommas = built.euclidCommas;
        onlyLinesUsed = !!built.onlyLines;
        sceneR = built.rBase || 0;
        const redraw = planRedraw(view, drawPlan, { onlyLinesUsed, markUnitsFor, markUnits: markUnitsCached });
        if (redraw.tiler === 'note') noteTilerSceneBuilt(built.rBase);
        scNow = page.pane.sc;
        recordConesTiming(scNow, t1);
        if (redraw.makeMarkUnits) {
          markUnitsCached = markUnits(scNow.cones, nF + extraCorners.length, m.kind === 'H');
          markUnitsFor = encKey;
        }
        disc.draw({ ...drawOptsBase, scene: scNow, markUnit: redraw.needMarkUnits ? markUnitsCached : null, sceneR, useDomainGL: redraw.useDomainGL });
        seedTags = redraw.seedTags;
      }
      if (seedTags) page.pane.tagsSeeded = true;
      const anchorPlan = ask(planAnchor(view, box2), answers);
      if (anchorPlan.keep) {
        page.pane.sharpAnchor = {
          key: anchorKey,
          geo: m.geo,
          moves,
          accH: psuI(),
          zoom: patZoom,
          Rpx: anchorPlan.rpx,
          fullDisc: anchorPlan.fullDisc,
          reused: 0,
        };
      } else {
        page.pane.sharpAnchor = null;
      }
    } finally {
      perf.endSpan(spanDiscDraw, finishChainGl);
    }
    times.paint = performance.now() - t2;
    const jsFrame = times.scene + times.paint + times.weave + times.collars;
    if (ask(planLoad({ motion, glide, builtCollars, collarsMs: times.collars }), answers).feedJsEma) {
      lodGov.jsEma = 0.25 * jsFrame + 0.75 * lodGov.jsEma;
    }
    const li = disc.lodInfo ? disc.lodInfo() : { blurPasses: 0, drsScale: 1, patScale: 1 };
    const actualScale = Math.min(li.drsScale || 1, li.patScale || 1);
    protoStats.blurPasses += li.blurPasses || 0;
    if (li.blurPasses) perf.addCount('blurPasses', li.blurPasses);
    if (actualScale < protoStats.minScale) protoStats.minScale = actualScale;
    protoStats._scaleSum += actualScale;
    protoStats._coneSum += scNow.cones.length;
    protoStats._frames++;
    protoStats.avgScale = protoStats._scaleSum / protoStats._frames;
    protoStats.avgCones = protoStats._coneSum / protoStats._frames;
    if (base.nonFluidDraw) fstate.drewNonFluid2 = true;
    finishRestTimer(rest, performance.now(), fluidOn);
    const warmPlan = planWarm(phase, painter, scenePlan, { canPrepare: !!disc.prepareGLTargets });
    if (warmPlan.warm) {
      const warmKey = anchorKey;
      if (draw2.warmedKey !== warmKey) {
        draw2.warmedKey = warmKey;
        const warmOpts = warmPlan.folding ? { ...drawOptsBase, motion: null, useDomainGL: true } : null;
        setTimeout(() => {
          if (ask(planWarmDue(), { model: answers.model, sameKey: () => draw2.warmedKey === warmKey, moving, glide: answers.glide, play }).due) {
            try { if (disc.prepareGLTargets) disc.prepareGLTargets(); } catch { /* ignore */ }
            try { if (warmOpts && disc.warmDomainGL) disc.warmDomainGL(warmOpts); } catch { /* ignore */ }
            try { if (warmPlan.marksAhead) buildSceneForCurrent(null, false, true, false, 'ahead'); } catch { /* ignore */ }
          }
        }, 16);
      }
    }
    if (ask(planPlayWarm({ rest, kind: m.kind }), answers).warm) deps.schedulePlayWarm(380);
  }

  return { protoStats, invalidateMarkUnits, invalidateSphereCaches, isInLodStill, setInLodStill, draw2 };
}
