// fluid-display-metrics.js — what a drawn frame tells the meters: how fine the ink stands on the screen, and which of its
// qualities changed since the frame before.

import { regionPpt } from './fluid-ppt.js';
import { nozzlesFit } from './jet-velocity-grid.js';

/** `n` more passes of this frame, for the meter. */
export function countPasses(ctx, n) {
  if (ctx.perfHooks && typeof ctx.perfHooks.addCount === 'function') ctx.perfHooks.addCount('fboPasses', n);
}

export function setFidelityOut(out, grid, parentGrid, childActive, childSpan, W, H) {
  out.fidelityRegionPpt = regionPpt(grid.samples, W, H);
  out.fidelityChildActive = childActive;
  out.fidelityChildSpan = childSpan;
  out.fidelityCenterPpt = grid.centerPpt;
  out.fidelityWorstPpt = grid.worstPpt;
  out.fidelityPpt = grid.worstPpt;
  out.fidelityParentWorstPpt = parentGrid.worstPpt;
  out.fidelitySimPpt = grid.simPpt;
  out.fidelityCenterSimPpt = grid.centerSimPpt;
}

/**
 * What a frame said of its picture, by the pixels of the screen. It counts by those of its canvas, and with the scissors on that has several to one of them: it is in sight then in the small pane, and has as many as the shape beside it needs,
 * which wears it (torus-print.js, fill): 2048 across 334 CSS px of his laptop, three to a pixel. By those a cell of the ink of ooo was 2.8 px wide there, and blurry in the top line; it is 0.9 of the screen's (Tue 29 Dec 2026).
 */
export function onScreen(fm) {
  const { finer } = fm, by = (px) => (px > 0 ? px / finer : px);
  if (!finer || finer === 1) return fm;
  const out = { ...fm, regionPpt: fm.regionPpt && Object.fromEntries(Object.entries(fm.regionPpt).map(([side, px]) => [side, by(px)])) };
  for (const name of ['ppt', 'centerPpt', 'worstPpt', 'parentWorstPpt', 'simPpt', 'centerSimPpt']) out[name] = by(fm[name]);
  return out;
}

/**
 * Whether the flow has nothing finer in it than its cells carry: no swirl is added to it, so that it has what its jets make and no more, as the Jets have been since Sat 26 Dec
 * 2026, and it has cells enough for each of its nozzles. How wide such a cell is on the screen says nothing of the picture then.
 */
const flowFits = (ctx, simRes) => !(ctx.curlStrength > 0) && nozzlesFit(ctx.jetGrid, simRes);

export function recordRenderTransitionsAndMetrics(
  ctx,
  frame,
  simRes,
  dyeRes,
  filterName,
  effBloom,
  childActive,
  childSpan,
  childBlend,
  ppt,
  centerPpt,
  worstPpt,
  source,
  parentWorstPpt = worstPpt,
  simPpt = null
) {
  const { W, H, wPx, hPx, tierR, activeDrs } = frame;
  const { prevRenderInfo, pendingTransitions } = ctx;
  const domainSeq = ctx.domainSeq;
  const cP = prevRenderInfo, area = wPx * hPx, prevArea = cP.wPx * cP.hPx;
  if (ctx.renderCount >= 2 && cP.domainSeq === domainSeq) {
    if (prevArea > 0 && cP.W === W && cP.H === H && Math.max(area / prevArea, prevArea / area) >= 1.20) {
      pendingTransitions.push({ kind: 'render-res', fromPx: `${cP.wPx}x${cP.hPx}`, toPx: `${wPx}x${hPx}`, areaRatio: +(area / prevArea).toFixed(2), tier: tierR, abrupt: false });
    }
    if ((cP.displayFilter && cP.displayFilter !== filterName) || (cP.bloomLevels && cP.bloomLevels !== effBloom)) {
      pendingTransitions.push({ kind: 'quality-switch', fromTier: cP.tier, toTier: tierR, fromFilter: cP.displayFilter, toFilter: filterName, fromBloom: cP.bloomLevels, toBloom: effBloom, abrupt: false });
    }
    if (!cP.childActive && childActive && !pendingTransitions.some((x) => x && x.kind === 'child-init')) {
      pendingTransitions.push({ kind: 'child-init', tier: tierR, prevBlend: +cP.childBlend.toFixed(3), toBlend: +childBlend.toFixed(3), initial: ctx.rendersSinceDomain <= 45, abrupt: false });
    } else if (cP.childActive && !childActive) {
      const trKind = cP.childBlend > 0.15 ? 'child-drop' : 'child-exit';
      if (!pendingTransitions.some((x) => x && x.kind === trKind)) {
        pendingTransitions.push({ kind: trKind, tier: tierR, prevBlend: +cP.childBlend.toFixed(3), abrupt: false });
      }
    }
  }
  Object.assign(cP, { W, H, wPx, hPx, dyeRes, simRes, tier: tierR, displayFilter: filterName, bloomLevels: effBloom, drsScale: activeDrs, childActive, childBlend, domainSeq });

  const pWorst = Number.isFinite(parentWorstPpt) && parentWorstPpt > 0 ? parentWorstPpt : worstPpt;
  const blendClamped = Math.max(0, Math.min(1, Number.isFinite(childBlend) ? childBlend : 0));
  const effWorstForSim = childActive ? (pWorst + (worstPpt - pWorst) * blendClamped) : worstPpt;
  const rawDpr = Number.isFinite(frame.args && frame.args.dpr) && frame.args.dpr > 0 ? frame.args.dpr : frame.curDpr;
  const canvasUpscale = frame.curDpr > 0 ? Math.max(1, rawDpr / frame.curDpr) : 1;
  const child = ctx.currentDomain.kind === 'H' ? ctx.hypZoomGL : ctx.currentDomain.kind === 'S' ? ctx.sphereZoomGL : ctx.zoomGL;
  ctx.lastFidelityMetrics = {
    dyeReprojections: child?.dyeReprojections?.() ?? 0,
    finer: frame.args?.finer > 0 ? frame.args.finer : 1,
    ppt,
    centerPpt,
    worstPpt,
    parentWorstPpt: pWorst,
    simPpt: simPpt ?? effWorstForSim * (dyeRes / Math.max(32, simRes)),
    flowFits: flowFits(ctx, simRes),
    canvasUpscale,
    simRes,
    dyeRes,
    drsScale: activeDrs,
    canvasW: wPx,
    canvasH: hPx,
    displayFilter: filterName,
    bloomLevels: effBloom,
    tier: tierR,
    childActive,
    childSpan,
    childBlend,
    wPx,
    hPx,
    source,
  };
}
