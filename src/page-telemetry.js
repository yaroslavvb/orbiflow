// page-telemetry.js — What the page reports of itself, and what it does where nobody watches: the episodes' logger with the questions it asks of the
// page, the sleep, the watch on the layout, and the watch for a newer build.

import { createSkipLogger, DEFAULT_TELEMETRY_ENDPOINT } from './skip-log.js';
import { watchViewportFidelity } from './viewport-fidelity.js';
import { mountBuildWatch, STILL_MS } from './build-watch.js';
import { isLocalDevHost } from './page-meter.js';
import { createPageReport } from './page-report.js';
import { whenTaken } from './rooms.js';
import { theLine } from './card-line.js';
import { createPageSleep } from './page-sleep.js';

/**
 * Starts all of it, once the page is up.
 * `deps`: the page's parts, as page-fidelity.js is handed them. `host`: that file's own; `host.made` is where each thing made here is put as soon
 * as it is there, for the host and for the others here to ask. `given`: what the page hands with the telemetry.
 */
export function startPageTelemetry(deps, host, given) {
  const { page, rootEl, c2El, c3El, p2El, zipcEl, unfcEl, getDisc, getFluid, getStage, getPlayCtrl, getMotionPacer, isShown2, isShown3, fluidy, request, zoomTold } = deps;
  const { made, meter, governor, guests, sceneMeters, surfaceQuality, paintMode, fluidMotion, activeGpuMetrics, isMoving, syncLateGlDevice, redrawSurface } = host;
  const { app, search, hash, perf, loop, cardsEl, newBuildBtn, beforeLeave, handAt } = given;
  const { fidelity, syncMon, latencyMeter } = meter;

  /** Back on the tab, or a page that the browser had put away: the Surface is drawn again, and the pattern looked at. */
  function onTabReturn(info) {
    if (!info) return;
    fidelity.suppress(450);
    fidelity.recordAnomaly(info.kind || (info.reload ? 'tab-return-reload' : 'tab-return'), {
      tabReturnMs: Number.isFinite(info.hiddenMs) ? Math.round(info.hiddenMs) : 0,
      severity: info.reload ? 'high' : 'low', source: page.print.kind,
    });
    if (redrawSurface('tab-return') || !isShown2()) return;
    request('tab-return');
    if (!fluidy() && !getDisc()?.isGlActive?.()) meter.triggerImmediateProbe();
  }

  /** What the fluid's engine says of itself, for an episode's grid and its thickness. Under a print with a renderer of its own, the Waves or the Ripples, it rests, and has the law of the colors alone to say. */
  function engineSays() {
    const fluid = getFluid(), says = fluid?.stats?.() || null;
    return says && fluid.standsIn?.() ? { tc: says.tc } : says;
  }

  const { getFramePhase, ...says } = createPageReport(deps, host, given);
  // (the meters' tape numbers these in the order they stand in: tools/meter-tape.mjs)
  const log = createSkipLogger({
    ...sceneMeters.own,
    getVisiblePanes: () => made.viewportWatch?.visiblePanes?.(isShown2(), isShown3()) ?? 'unknown',
    app, defaultEndpoint: DEFAULT_TELEMETRY_ENDPOINT, search, hash,
    getSync: () => meter.syncStats(), getSyncCursor: () => syncMon.cursor(),
    getSyncWindowMax: (since, opts) => syncMon.windowMax(since, opts),
    getPresentation: syncMon.getPresentation, resetPresentation: syncMon.resetPresentation,
    getLatency: () => latencyMeter.stats(),
    getEpisodeLatency(opts) {
      if (!sceneMeters.isReplaying()) return latencyMeter.episodeStats(opts);
      // The paused logger can still flush locally. The trace owns the
      // counters until it ends, even across normal episode boundaries.
      if (opts?.reset && opts.endView) latencyMeter.breakStreak();
      return null;
    },
    getPerfStages: () => perf.summary(180).stages, getCardWaits: () => theLine.takeWaits(),
    getFidelity: () => fidelity.get({ episode: true }),
    readFidelityGrade: fidelity.readFidelityGrade,
    resetImageWindow: fidelity.resetImageWindow,
    resetFidelityWindow() { fidelity.resetReportWindow(); made.viewportWatch?.check(); },
    getGhostWindowMax: (since, opts) => fidelity.ghostWindowMax(since, opts),
    getGovernor: () => governor.snapshot() || null, getMarkFace: () => meter.meterFace().text,
    getSkipMeter: meter.getSkipMeter, resetSkipMeterWindow: meter.resetSkipMeterWindow,
    getPacer: () => getMotionPacer()?.snapshot() || null, getFluidStats: engineSays,
    getFluidMotion: () => fluidMotion(getFluid()),
    getZoom: zoomTold, getWheelKind: () => getDisc()?.wheelKind?.() || '',
    getPlaySummary: () => getPlayCtrl()?.playSummary?.() || null, getPaintState: () => getFluid()?.painted?.() || null,
    ...says,
    getDeviceClass: () => governor.snapshot()?.gpuClass || '', getGpuMetrics: activeGpuMetrics, getSurfaceStats: surfaceQuality.getStats,
    onTabReturn,
    onNoopClick(detail) {
      fidelity.recordAnomaly('noop-click', {
        control: detail?.control || detail?.id || '', reason: detail?.reason || detail?.note || '', sig: detail?.sig || '',
        severity: 'low', source: page.print.kind,
      });
    },
    getFramePhase, getGpuRenderer: () => governor.snapshot()?.renderer || '',
    ...(loop?.afterPicture && { onReportDue: () => loop.afterPicture('report', () => { log.report(); }, 0.5), onHistoryDue: () => loop.afterPicture('history', log.keepHistory, 0.5) }),
  });
  made.skipLog = log;
  // (a picture in sight whose drawing context the browser takes stands empty until it has it again. Where all of them have gone at once, as an iPad takes them from a page that was put away, that is one thing and is told once: `all`)
  whenTaken((who, wasUsed, isAll) => { if (wasUsed) fidelity.recordAnomaly('context-lost', { context: who, severity: isAll ? 'medium' : 'high', source: page.print.kind, ...(isAll ? { all: true } : { cooldownMs: 0 }) }); });
  made.idleSleep = createPageSleep(deps, host, given);

  const others = (own, els) => { const rest = els.filter((el) => el && el !== own); return rest.length ? rest : null; };
  const patternEls = others(c2El, [p2El]), surfaceEls = others(c3El, [zipcEl, unfcEl]);
  log.attachGestureCapture({
    patternEl: c2El, ...(patternEls && { patternEls }), getPatternRect: () => getDisc().rect(),
    surfaceEl: c3El, ...(surfaceEls && { surfaceEls }), getSurfaceRect: getStage()?.ok ? () => getStage().rect() : null,
    cardsEl, isPainting: paintMode, slidesOpen: deps.slidesOpen,
  });
  // A clipped pane can stay still for the rest of the visit. Observe layout
  // independently of the draw loop. The meter's onPop/onAnomaly hooks also
  // wake the logger for an episode without any further rendered frames.
  made.viewportWatch = watchViewportFidelity({ rootEl, report: (info) => fidelity.noteViewportFault(info),
    onFit: (pane) => { log.noteVisiblePanes(); fidelity.noteViewportFit(pane); } });
  log.onViewChange('init');
  rootEl?.ownerDocument?.defaultView?.addEventListener('pagehide', (event) => {
    if (!event.persisted) made.viewportWatch.destroy();
  });
  syncLateGlDevice();

  // Nothing moves: for a second no hand has been on the page and no pane has drawn a picture. The Jets, the Waves and the
  // Ripples flow by themselves and never come to rest, so there it is that nothing but the flow moves: no coast, no slide, no
  // Play, and no shape that turns, unfolds or zips up (Unfold and Zip it up draw only as they move. What opens on the
  // stage is no guest's picture there, and the stage's own loop knows nothing of it: the view says that it plays, and that
  // it rests at the tile and goes on).
  const still = () => {
    const now = performance.now();
    if (isMoving() || page.figure.phases.length > 0 || guests.view('unf')?.busy?.() || now - handAt() <= STILL_MS) return false;
    if (now - meter.lastFrameAt() > STILL_MS) return true;
    if (!fluidy() || !getFluid().isRunning()) return false;
    return guests.active() ? now - meter.lastFrameAt('surface') > STILL_MS : !(isShown3() && getStage().loopState(now).animating);
  };
  made.buildWatch = mountBuildWatch({ btn: newBuildBtn, isLocal: isLocalDevHost, beforeLeave, still, asleep: host.isAsleep });
  return { skipLog: log, idleSleepCtrl: made.idleSleep };
}
