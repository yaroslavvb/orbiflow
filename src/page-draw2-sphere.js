// page-draw2-sphere.js — a frame of the Pattern on the sphere. A turn changes nothing of the surface itself: its scene
// about its own axes, its figures and its weave are worked out once (sphereCanonCache), and the painter turns them. The
// scene of the view, which the 2D painter and a hit test want, is walked where the plan asks for it (planSphere).

import { perf } from './perf.js';
import { flag } from './flags.js';
import { scene, ribOf } from './pattern.js';
import { weave } from './weave.js';
import { weaveStrands } from './weave-strands.js';
import { commasSphere } from './commas.js';
import { I3 } from './hyp.js';
import { sceneSphere } from './sphere.js';
import { isSheetChart } from './sphere-chart.js';
import { linesOfChosen, ordersOf } from './scene-by-feature.js';
import { allBut } from './gen-omit.js';
import { ask, planSphere, planSphereRest, planSphereWarm } from './plan-pattern.js';
import { NAME_REST } from './page-lod.js';
import { isFlow } from './print-kinds.js';
import { NO_INK } from './marks.js';
import { density } from './browser.js';

const NOOP_GPU = () => {};

export function createPageDraw2Sphere(deps, {
  fstate, answers, finishRestTimer, recordConesTiming, onGeneratorDraw, omitGenOf, omitKeyOf, chosenFeatures, firstRestOf, warmSoon, warmForHand, warmPlay,
}, { wv, coat }) {
  const { page, disc, spans, finishChainGl, woven, styleOf, marksOn, isDark } = deps;
  const { spanDiscDraw, spanScene, spanWeave } = spans;
  const { moving, holding, play } = answers;

  let sphereCanonCache = null;
  let sphereViewSceneCache = null;
  function invalidateSphereCaches() { sphereCanonCache = null; sphereViewSceneCache = null; }

  function drawSphere(f) {
    const { m, feats, motion, glide, pendingSlide, movedAt, sphereChart, patZoom, base, collars, times } = f;
    const sKey = m.st.key || f.encKey;
    if (!sphereCanonCache || sphereCanonCache.key !== sKey) {
      sphereCanonCache = {
        key: sKey,
        canonScene: sceneSphere({ ...m.st, view: I3.slice() }),
        commas: null,
        weave: null,
      };
    }
    // (with the group's marks off what is chosen is shown all the same: gen-omit.js, allBut)
    const marks = marksOn() || f.sel.length > 0;
    const spherePlan = ask(planSphere(base, { marks, decomposing: f.decomposing, motion, glide, sphereGL: flag('sphere.gl'), print: f.print.kind, figured: f.figuredPrint, woven: woven() }), answers);
    const t1 = performance.now();
    const sc = sceneInView(f, sKey, spherePlan.skipViewScene, t1);
    const t2 = performance.now();
    const cones = chosenFeatures(f), sel = { cones, cuts: new Set(linesOfChosen(feats, cones)) };
    const sphereCommas = spherePlan.commas ? commasOnSphere(m) : null;
    const sphereWeave = spherePlan.weave ? weaveOnSphere(m) : null;
    noteWeave(f, sphereWeave, spherePlan.kagome);
    const rest = ask(planSphereRest({ glide, pendingSlide, restAfter: NAME_REST }), { moving, holding, play, sinceMoved: () => performance.now() - movedAt }).rest;
    const omitGen = marksOn() ? omitGenOf(marks) : marks ? { omit: allBut(sel) } : null;
    const drawOpts = {
      kind: 'S', sphereChart, peircePan: m.st.peircePan, scene: spherePlan.skipViewScene ? null : sc, sphereCanonScene: sphereCanonCache.canonScene,
      sphereView: m.st.view, sphereCommas, sphereWeave: (sphereWeave && coat.inStrands && weaveStrands(m, sphereWeave)) || sphereWeave,
      woven: spherePlan.kagome,
      collar: base.wantCollar ? collars.inHand : [],
      ribbon: ribOf(m),
      colors: feats.map((x) => x.color),
      orders: ordersOf(feats),
      sel,
      names: feats.map((x) => (!spherePlan.named ? null : x.name)),
      dark: isDark(), motion, rest,
      // (a mirror of a ball is dashed. Under the Checkerboard it is the border of two tiles already, which the dashes only fray)
      ...(f.print.kind === 'checker' ? { mirrorInk: NO_INK } : null),
      fluid: base.fluidOn, marks, zoom: patZoom,
      ...(omitGen ? { omitGen } : null),
      onGeneratorDraw: (f.fluidyPrint || f.scrollLayout) && marksOn() ? onGeneratorDraw : null,
    };
    perf.startSpan(spanDiscDraw);
    try {
      disc.draw(drawOpts);
    } finally {
      perf.endSpan(spanDiscDraw, finishChainGl);
    }
    if (base.nonFluidDraw) fstate.drewNonFluid2 = true;
    const tEnd = performance.now();
    finishRestTimer(rest, tEnd, base.fluidOn);
    if (planSphereWarm(base, { flows: isFlow(f.print.kind), marks, canWarmMarks: !!disc.warmSphereMarks }, rest).marks) warmMarks(f, omitGen, drawOpts);
    if (coat.inBoth && sphereWeave) warmOther(f, { ...drawOpts, sphereWeave: coat.inStrands ? sphereWeave : weaveStrands(m, sphereWeave), marks: false });
    warmPlay(rest, m);
    times.paint = tEnd - t2;
  }

  /** The scene of the view: the last one, where the plan skips it; the one kept, where the view is the same; or walked now. */
  function sceneInView({ m, times }, sKey, skip, t1) {
    let sc = page.pane.sc;
    if (skip) {
      page.pane.scStale = true;
      times.scene = 0;
      return sc;
    }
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
    return sc;
  }

  function commasOnSphere(m) {
    if (!sphereCanonCache.commas || sphereCanonCache.commasStyle !== styleOf()) { sphereCanonCache.commas = commasSphere(m.st, styleOf()); sphereCanonCache.commasStyle = styleOf(); }
    return sphereCanonCache.commas;
  }

  function weaveOnSphere(m) {
    if (!sphereCanonCache.weave) {
      perf.startSpan(spanWeave);
      try {
        sphereCanonCache.weave = weave(m);
      } finally {
        perf.endSpan(spanWeave, NOOP_GPU);
      }
    }
    return sphereCanonCache.weave;
  }

  /** The weave in hand, for the page's words: its bands, and in a Kagome their colours and which lies over which. */
  function noteWeave({ encKey, times }, sphereWeave, kagome) {
    if (!sphereWeave) { wv.W = null; wv.picked = null; wv.pile = null; return; }
    wv.W = sphereWeave; wv.at = encKey; times.bands = (sphereWeave.bands || []).length;
    perf.setCount('bands', times.bands);
    if (!kagome) { wv.picked = null; wv.pile = null; return; }
    const byCol = new Map();
    for (const b of sphereWeave.bands || []) {
      let g = byCol.get(b.color);
      if (!g) byCol.set(b.color, (g = { color: b.color, classes: [] }));
      g.classes.push({ key: 'S:' + b.index, k: b.index, len: 2 * Math.PI, drawn: 1, fade: 1 });
    }
    wv.picked = [...byCol.values()];
    const cols = wv.picked.map((g) => g.color);
    wv.pile = cols.map((c, i) => ({ color: c, over: cols.filter((_, j) => j !== i && (cols.length === 3 ? (i + 1) % 3 === j : j > i)) }));
  }

  /** The marks of the view at rest are made ahead, so that a turn that begins finds them: all at once, or over a fluid, whose picture goes on meanwhile, a part at a time ('more'). */
  function warmMarks({ encKey, print, sphereChart, patZoom }, omitGen, drawOpts) {
    const box = disc.rect();
    const dpr = density();
    // (on a sheet a mark has the size of the place it stands at: sphere-gl.js, sheetInk)
    const stands = isSheetChart(sphereChart) ? '|' + drawOpts.sphereView.map((x) => x.toFixed(3)).join() : '';
    // (each zoom that comes to rest: whether the marks' size has changed by it the painter says, and has nothing to do where it has not. By halves of the zoom, as
    // it was until Thu 24 Dec 2026, a smaller one left the marks to the first picture of the next turn)
    const warmKey = `${encKey}|${print.kind}|${sphereChart}|${isDark() ? 1 : 0}|${marksOn() ? 1 : 0}${omitKeyOf(omitGen)}|${[...drawOpts.sel.cones].join()}|${Math.round(box.width)}|${Math.round(box.height)}|${dpr}|${patZoom.toFixed(3)}${stands}`;
    if (!firstRestOf(warmKey)) return;
    const make = () => {
      try { if (disc.warmSphereMarks && disc.warmSphereMarks(drawOpts) === 'more') warmForHand(warmKey, make); } catch { /* ignore */ }
    };
    warmForHand(warmKey, make);
  }
  /** Of a weave that is to be had with one colour to a strand and with the Pattern's own, the set of faces that is not worn now is painted while the page rests, and not in the middle of the fold. */
  function warmOther({ encKey }, drawOpts) {
    const warmKey = `${encKey}|the other weave|${isDark() ? 1 : 0}|${density()}|${!!drawOpts.sphereWeave.strands}`;
    if (firstRestOf(warmKey)) warmSoon(warmKey, () => { try { disc.warmSphereMarks?.(drawOpts); } catch { /* ignore */ } });
  }

  return { drawSphere, invalidateSphereCaches };
}
