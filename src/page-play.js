// page-play.js — Play (play-controller.js) as the page has it: what it asks of the page, and what its start, its stop and a
// pause of the print do to it.
//   createPagePlay(…) → what createPlayController hands out
//   createPlayWarm(…) → { schedulePlayWarm, busy }: Play's line is looked for ahead of the press; does anything on the page move

import { request, later } from './loop.js';
import { ORIGIN } from './hyp.js';
import { deepTurn } from './hyp-deep-zoom.js';
import { isFrieze, isRosette } from './euclid-chart.js';
import { createPlayController } from './play-controller.js';
import { createPageTact } from './page-tact.js';
import { WEAVE } from './page-scene.js';

export function createPagePlay({ page, ask, parts, dom: { $, still } }) {
  const print = page.print;
  const { hasPattern, fluidy, activeSphereChart, activeEuclidChart } = ask;
  const { address, touch: touchAddress } = parts.url;
  const { shown2, bookOver } = parts.layout;
  const { orderAt, playable } = parts.pick;
  const { moveStep, movePattern, movePlane, turnPattern, fenceFlat } = parts.camera;
  const { settleAll, panePush } = parts.pane;
  const { refreshPreview, unslide, finishMoves } = parts.cuts;
  /**
   * What stands stopped is whole. A flow that a late card had made softer (governor-softer.js) stayed as soft as it was for as long as it was stopped, with nothing left for the card to do; and that is how he looks at a print, stopped and near.
   * When it goes on, a card that is late still shows it in half the time.
   */
  function standWhole() {
    const { governor } = parts.meters;
    if (!parts.play.isPrintPaused() || !(governor.snapshot().softer > 0)) return;      // (a page that falls asleep keeps its picture)
    governor.newView();
    if (!fluidy()) return;                                                              // (any other print is whole at rest)
    parts.fluid.setNeedsRender(true); request('print-stopped');
  }
  return createPlayController({
    getCatalogLine: () => page.view.zoomAxis?.line,
    deferPlay: (fn) => later('play.steps', fn, 0.35),
    deferStop: true,
    deferAddress: () => later('play.stop.address', () => parts.url.address()),
    getChartKind: () => page.view.chartKind, getSphereChart: () => activeSphereChart(), activeEuclidChart, 
    // (past 16 times the picture is told in a frame of its camera's own, hyp-deep-zoom.js: the half-plane stands upright in it, and it may stand turned on the screen)
    getUhpAngle: () => (parts.disc.deep() ? 0 : page.view.uhpAngle), getFrameTurn: () => deepTurn(parts.disc.deep()),
    getWeave: () => parts.scene.wv, getWeaveOpts: () => WEAVE, isFluidy: fluidy, isRosette, isFrieze, isShown2: shown2,
    // (while the page sleeps the pattern counts as covered: Play waits, and the picture that stays comes to rest as after any stop, page-sleep.js)
    isCovered: () => bookOver() || !!parts.meters?.getIdleSleepCtrl?.()?.isSleeping(),
    isStill: () => still, getDisc: () => parts.disc,
    getPaneState: () => ({ paneOn: parts.pane.on, paneB: parts.pane.B, setPaneB: (v) => { parts.pane.B = v; } }),
    resetGone: () => { page.view.gone = [1, 0, 0, 0, 1, 0, 0, 0, 1]; parts.camera.clocksCamAnew(); }, resetHome: () => { page.view.home = ORIGIN.slice(); },
    getSkipLog: () => parts.meters.getSkipLog(), getGoBtn: () => $('go2'), getAnimPauseBtn: () => $('anim-pause'),
    wokenByPress: () => !!parts.meters.getIdleSleepCtrl()?.wokenByPress(),
    isAnimatedPrint: () => hasPattern() && (print.kind === 'clocks' || print.kind === 'draw' || (fluidy() && parts.fluid.hasDomain() && parts.fluid.isActive())),
    onPrintPause: (on, time) => {
      parts.copies.clocksView.pause(on, time);
      parts.copies.drawView.pause(on, time);
      if (on) {
        parts.loop.torusPrint.rest();
        standWhole();
      } else {
        if (parts.fluid && (fluidy() || parts.fluid.isOverlayActive?.())) parts.fluid.setNeedsRender(true);
        request('print-resume');
      }
    },
    orderAt, playable, moveStep, movePattern, movePlane, turnPattern, fenceFlat, settleAll, panePush, refreshPreview,
    getPageBase: () => parts.timeColor.tcBase(),
    ...createPageTact({ page, ask, parts }),
    fluidMarkDirty: () => parts.fluid.markDirty(), markDirty2: () => { page.pane.dirty2 = true; }, request, address, touchAddress,
    clearGlide: () => { page.hand.glide = null; }, unslide, finishMoves, looseWeave: () => parts.scene.looseWeave(),
    onPlayDirFlip: (d) => {
      if (!d) return;
      parts.meters.fidelity.recordAnomaly('play-dir-flip', { prevDirDeg: d.prevDirDeg, nextDirDeg: d.nextDirDeg, deltaDeg: d.deltaDeg, severity: 'medium', source: print ? print.kind : '' });
    },
    page,
  });
}

export function createPlayWarm({ page, ask: { hasPattern }, parts, dom: { activeAllPtrs } }) {
  const needless = () => !hasPattern() || parts.play.hasWarmLine();
  /** Does anything on the page move, or is a hand on it: the pattern, the figure, the guest that stands over it? */
  const busy = () => !!(parts.disc.moving() || parts.disc.holding() || page.hand.glide || parts.play.getPlay() || page.hand.pendingSlide || activeAllPtrs.size > 0 ||
    page.figure.phases.length || parts.stage.loopState(performance.now()).animating || parts.guests.unfNow()?.busy() || parts.guests.zipNow()?.busy());
  /** `go`, but in a moment when nothing moves and no hand is on the page: until there is one, all of it is put off again. */
  const whenIdle = (go) => () => { if (needless()) return; if (busy()) schedulePlayWarm(350); else go(); };
  const prewarm = whenIdle(() => parts.play.prewarmPlay()), look = whenIdle(() => later('play.prewarm', prewarm, 1.5));

  let playWarmTimer = 0;
  /** Play's line is looked for ahead of the press, `delayMs` from now. */
  function schedulePlayWarm(delayMs = 420) {
    if (playWarmTimer) { clearTimeout(playWarmTimer); playWarmTimer = 0; }
    if (needless()) return;
    playWarmTimer = setTimeout(() => { playWarmTimer = 0; look(); }, delayMs);
  }
  return { schedulePlayWarm, busy };
}
