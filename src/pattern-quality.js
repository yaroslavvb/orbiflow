// pattern-quality.js — The pattern's picture where no flow draws it: its resolution and its painter's switches of quality, frame by frame, and the
// look at its canvas.

export function createPatternQuality({
  page, meter, getDisc, getFstate, getLodGov, c2El, getLastFrameBlurred, isRosette, getSkipLog, noteResChanged,
  isClocksBallActive, activeRenderPath, isPageHiddenNow,
}) {
  const { fidelity, markMetaDirty, schedulePaintLatency, maybeScheduleNonFluidProbe } = meter;

  let prevNonFluidDrs = 1.0, prevNonFluidPpt = 1.0, prevNonFluidPrint = '', prevNonFluidPath = '';
  let prevLodReduced = null, prevFastCollar = null, prevInLodStill = null, prevNonFluidSliding = null;
  let lastNonFluidTransitionKind = '';
  function sampleNonFluidFidelity({ slidingNow = false, exposurePx = 0, t } = {}) {
    const disc = getDisc(), m = page.view.m, print = page.print, fstate = getFstate(), lodGov = getLodGov();
    const ls = disc?.lodState ? disc.lodState() : null;
    const li = disc?.lodInfo ? disc.lodInfo() : { drsScale: 1, patScale: 1 };
    const sc = Number.isFinite(ls?.scale) && ls.scale > 0
      ? Math.max(0.25, ls.scale)
      : Math.max(0.25, Math.min(li.drsScale || 1, li.patScale || 1));
    const pKind = print ? print.kind : 'chain', pathNow = isClocksBallActive(pKind) ? 'clocks-ball-gl' : (ls?.renderPath || disc?.renderPath?.() || '');
    const bInfo = disc?.blurInfo?.() || null;
    const faceSize = bInfo?.sphereFaceSize;
    const faceSz = Number.isFinite(faceSize) ? faceSize : 0;
    const dpr = Math.min(2, typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1);
    const rpx = disc?.Rpx?.() || 0;
    let ppt = Number.isFinite(ls?.ppt) && ls.ppt > 0
      ? ls.ppt
      : (Number.isFinite(li?.ppt) && li.ppt > 0 ? li.ppt : (1 / sc));
    if (!ls && !(Number.isFinite(li?.ppt) && li.ppt > 0)) {
      if (pathNow === 'domain-gl' && Number.isFinite(bInfo?.atlasPpt) && bInfo.atlasPpt > 0) {
        ppt = Math.max(ppt, 1 / bInfo.atlasPpt);
      }
      if (m?.kind === 'S' && pathNow === 'sphere-gl' && faceSz > 0 && rpx > 0) {
        ppt = Math.max(ppt, (2 * rpx * dpr) / faceSz);
      }
    }
    const simPpt = Number.isFinite(ls?.simPpt) && ls.simPpt > 0 ? ls.simPpt : ppt;
    const gradeBefore = fidelity.grade();
    fidelity.sampleMetrics({
      ppt, simPpt, drsScale: sc, source: pKind,
      canvasW: c2El?.width || 0, canvasH: c2El?.height || 0, dyeRes: faceSz,
    }, exposurePx);
    if (fidelity.grade() !== gradeBefore) { markMetaDirty(); schedulePaintLatency(true); }

    const fastCollarNow = Boolean(ls?.coarseCollar || fstate?.fastCollar);
    const inLodStillNow = Boolean(fstate?.inLodStill);
    const reducedNow = ls
      ? Boolean(ls.reduced || fastCollarNow || inLodStillNow)
      : Boolean(fastCollarNow || inLodStillNow || sc < 0.97 || ppt > 1.12 || pathNow === 'reproj');
    const lodSourceNow = ls?.source || (fastCollarNow ? 'coarse-collar' : inLodStillNow ? 'lod-still' : pathNow === 'reproj' ? 'reproj' : sc < 0.97 ? 'drs' : 'full');

    lastNonFluidTransitionKind = '';
    if (pKind !== prevNonFluidPrint) {
      prevNonFluidPrint = pKind; prevNonFluidDrs = sc; prevNonFluidPpt = ppt; prevNonFluidPath = pathNow;
      prevLodReduced = reducedNow; prevFastCollar = fastCollarNow; prevInLodStill = inLodStillNow; prevNonFluidSliding = slidingNow;
    } else {
      if (pathNow && prevNonFluidPath && pathNow !== prevNonFluidPath) {
        fidelity.noteTransition('render-path-switch', { t, fromPath: prevNonFluidPath, toPath: pathNow });
        lastNonFluidTransitionKind = 'render-path-switch';
      }
      prevNonFluidPath = pathNow;
      const reducedChanged = prevLodReduced !== null && reducedNow !== prevLodReduced;
      const collarChanged = prevFastCollar !== null && fastCollarNow !== prevFastCollar;
      const lodStillChanged = prevInLodStill !== null && inLodStillNow !== prevInLodStill;
      const slidingChanged = prevNonFluidSliding !== null && slidingNow !== prevNonFluidSliding && (collarChanged || reducedChanged);
      if (sc !== prevNonFluidDrs) noteResChanged();
      const drsSnapJump = Math.abs(sc - prevNonFluidDrs) >= 0.15;
      const scaleOrPptJump = Math.abs(sc - prevNonFluidDrs) >= 0.08
        || (prevNonFluidPpt > 0 && Math.abs(ppt - prevNonFluidPpt) / Math.max(1, prevNonFluidPpt) >= 0.14);

      if (drsSnapJump) {
        const fromDrs = +prevNonFluidDrs.toFixed(2), toDrs = +sc.toFixed(2);
        const lastFrameBlurred = getLastFrameBlurred();
        const duringMotion = !!(fstate.didMove || fstate.keepMoving || fstate.animating || fstate.restSnap || lastFrameBlurred);
        fidelity.noteTransition('drs-snap', { t, fromScale: fromDrs, toScale: toDrs, abrupt: false, duringMotion });
        getSkipLog()?.recordTierChange({ kind: 'drs-snap', fromDrs, toDrs, reason: (fstate.restSnap || lodGov.justRestored) ? 'rest-snap' : 'lod-drs' });
        lastNonFluidTransitionKind = 'drs-snap';
      } else if (reducedChanged || collarChanged || lodStillChanged || slidingChanged || scaleOrPptJump) {
        const trKind = (reducedChanged || collarChanged || lodStillChanged || slidingChanged) ? 'lod-switch' : 'quality-switch';
        const fromDrs = +prevNonFluidDrs.toFixed(2), toDrs = +sc.toFixed(2);
        const duringMotion = !!(fstate.didMove || fstate.keepMoving || fstate.animating || slidingNow);
        fidelity.noteTransition(trKind, {
          t, fromReduced: prevLodReduced, toReduced: reducedNow, fromScale: fromDrs, toScale: toDrs,
          fromPpt: +prevNonFluidPpt.toFixed(2), toPpt: +ppt.toFixed(2), lodSource: lodSourceNow, renderPath: pathNow, duringMotion,
        });
        getSkipLog()?.recordTierChange({ kind: trKind, fromDrs, toDrs, reason: lodSourceNow });
        lastNonFluidTransitionKind = trKind;
      }
      prevLodReduced = reducedNow;
      prevFastCollar = fastCollarNow;
      prevInLodStill = inLodStillNow;
      prevNonFluidSliding = slidingNow;
    }
    prevNonFluidDrs = sc;
    prevNonFluidPpt = ppt;
    return { ppt, simPpt, drsScale: sc, transitionKind: lastNonFluidTransitionKind };
  }

  let prevProbeRenderPath = '', prevDomainAtlasPpt = 1, prevProbeMoving = false, prevProbeBlur = false, prevProbeDrs = 1.0;
  /** The pattern's own look, where no flow draws it: what its painter switched since the frame before, handed to the probe that reads the canvas. */
  function probePattern(f) {
    const { ctx, t, m, print, disc, fstate, blurNow, activeDraw, stepPx, discMask, isHyperbolicDisc, isUhPlane, isRound, isFluidNow, shown2Now, slidingNow, fidZoomingNow, nonFluidZoomSettled, drewNonFluid2ThisFrame } = f;
    if (isFluidNow || !shown2Now) return;
    if (activeDraw || drewNonFluid2ThisFrame) {
      const cStats = disc.commaStats?.();
      if (cStats && Number.isFinite(cStats.maxSpanFrac) && cStats.maxSpanFrac > 0.85) {
        fidelity.recordAnomaly('comma-screen-fill', { maxSpanFrac: +cStats.maxSpanFrac.toFixed(3), severity: 'high', source: print ? print.kind : '' });
      }
      const renderPathNow = activeRenderPath(disc, print?.kind) || '2d', bInfoNow = disc.blurInfo?.();
      if (renderPathNow === 'domain-gl') {
        if (Number.isFinite(bInfoNow?.atlasPpt) && bInfoNow.atlasPpt > 0) prevDomainAtlasPpt = bInfoNow.atlasPpt;
      } else if (prevProbeRenderPath === 'domain-gl' && (renderPathNow === 'chain-gl' || renderPathNow === '2d')) {
        if (prevDomainAtlasPpt > 0 && prevDomainAtlasPpt < 0.72) {
          fidelity.recordAnomaly('zoom-quality-pop', {
            fromPath: 'domain-gl', toPath: renderPathNow, atlasPpt: +prevDomainAtlasPpt.toFixed(3),
            severity: prevDomainAtlasPpt < 0.5 ? 'high' : 'medium', source: print ? print.kind : '',
          });
        }
        prevDomainAtlasPpt = 1;
      }
      const renderPathChanged = prevProbeRenderPath !== '' && renderPathNow !== prevProbeRenderPath;
      prevProbeRenderPath = renderPathNow;
      const movingNow = !!(fstate.didMove || fstate.zoomChanged || fstate.hadSlide || fstate.hadPhase);
      const motionOnset = movingNow && !prevProbeMoving; prevProbeMoving = movingNow;
      const blurChanged = blurNow !== prevProbeBlur; prevProbeBlur = blurNow;
      const liProbe = disc.lodInfo ? disc.lodInfo() : { drsScale: 1, patScale: 1 };
      const lsProbe = disc.lodState ? disc.lodState() : null;
      const drsNow = Number.isFinite(lsProbe?.scale) && lsProbe.scale > 0
        ? Math.max(0.25, lsProbe.scale)
        : Math.max(0.25, Math.min(liProbe.drsScale || 1, liProbe.patScale || 1));
      const drsChanged = Math.abs(drsNow - prevProbeDrs) >= 0.05; prevProbeDrs = drsNow;
      const lodChangedNow = Boolean(lastNonFluidTransitionKind) || drsChanged || renderPathChanged;
      const probeHint = lastNonFluidTransitionKind || (nonFluidZoomSettled ? 'quality-switch' : '');
      lastNonFluidTransitionKind = '';
      if (!isPageHiddenNow() && c2El && c2El.width >= 32 && c2El.height >= 32) {
        maybeScheduleNonFluidProbe({
          source: print ? print.kind : '', renderPath: renderPathNow, renderPathChanged, motionOnset,
          moving: movingNow, restSnap: !!fstate.restSnap, blurChanged, drsChanged,
          lodChanged: lodChangedNow, zoomSettled: nonFluidZoomSettled, causeHint: probeHint,
          blurActive: blurNow, drsScale: drsNow, ppt: fidelity.ppt() || (1 / drsNow),
          discMask, isHyperbolicDisc, isUhPlane,
          isCircularOrRosette: isRound || isRosette(m),
          stepPx,
          zooming: fidZoomingNow, sliding: slidingNow,
          lateFrame: Boolean((ctx.handoverMs || 0) >= 4 || (ctx.dtSec || 0) > 0.025), t,
        });
      }
    }
    disc.clearGlFrameDrawn?.();
  }

  return { sampleNonFluidFidelity, probePattern };
}
