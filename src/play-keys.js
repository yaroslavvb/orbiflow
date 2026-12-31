// play-keys.js — the two keys as they stand: Play's own, and the one that holds an animated print still.
//
// While the page is asleep (page-sleep.js) both say that all stands still, whatever he chose, and the address keeps his
// choice. His note of Sun 20 Dec 2026, 20:03: "when the animation stops automatically after 5 minutes, the little pause play
// icon at the bottom should also update to reflect that it's been paused." A press on either then brings the motion back:
// it wakes the page, and what only slept goes on by that.

import { isSheetChart } from './chart-kinds.js';

/** What Play's key says for each thing that it sets going: its name, and the words shown at it. */
const GO_SAYS = {
  map: ['Let the map slide on', 'Let the map slide on, across the picture'],
  globe: ['Let the globe turn on', 'Let the globe turn on, about its axis'],
  rosette: ['Let the rosette turn on', 'Let the rosette turn on, about its point'],
  pattern: ['Let the pattern slide on', 'Let the pattern slide on, along its shortest closed geodesic'],
};
const STOP_SAYS = ['Stop the pattern', 'Stop the pattern'];

export function createPlayKeys({ deps, isOn, isAimed }) {
  let printPaused = false;                              // (the print itself held still: Space, pausePattern)
  let asleep = false;                                   // (nothing moves until the page wakes)

  function syncAnimPause() {
    const b = deps.getAnimPauseBtn?.();
    if (!b) return;
    const m = deps.page.view.m;
    const show = !!m && m.kind !== 'B' && !!deps.isAnimatedPrint?.();
    b.hidden = !show;
    if (!show) return;
    const stands = printPaused || asleep;
    b.setAttribute('aria-pressed', String(stands));
    const label = stands ? 'Resume animation' : 'Pause animation';
    b.setAttribute('aria-label', label);
    b.title = `${label} (Space)`;
  }

  function syncGo() {
    syncAnimPause();
    const b = deps.getGoBtn();
    if (!b) return;
    const m = deps.page.view.m, on = isOn() && !asleep;
    const what = m && m.kind === 'S' ? (isSheetChart(deps.getSphereChart()) ? 'map' : 'globe') : deps.isRosette(m) ? 'rosette' : 'pattern';
    const [name, title] = on ? STOP_SAYS : GO_SAYS[what];
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.setAttribute('aria-label', name);
    // (the words after the name are of the page's own path; with another one chosen in Play's card they would be false)
    b.title = isAimed() ? name : title;
  }

  const canPausePrint = () => {
    const m = deps.page.view.m;
    return !!m && m.kind !== 'B' && deps.isShown2() && !(deps.isCovered && deps.isCovered()) && !!deps.isAnimatedPrint?.();
  };

  function setPrintPaused(on, time) {
    if (printPaused === !!on && (!on || time === undefined)) return;
    printPaused = !!on;
    deps.onPrintPause?.(printPaused, time);
    syncAnimPause();
  }

  function togglePrintPaused() {
    if (!canPausePrint()) return false;
    if (!printPaused && deps.wokenByPress?.()) return true;                  // (the key said Resume, and waking was all it took)
    setPrintPaused(!printPaused);
    deps.address();
    deps.getSkipLog()?.recordEvent?.('print-pause', { to: printPaused ? 'on' : 'off' });
    return true;
  }

  /** The page falls asleep, or wakes: the prints that go by the clock hold their time meanwhile, so that they go on from the picture that stood. */
  function restAsleep(on) {
    asleep = on;
    if (!printPaused) deps.onPrintPause?.(on);
    syncGo();
  }

  return { syncAnimPause, syncGo, setPrintPaused, togglePrintPaused, isPrintPaused: () => printPaused, isAsleep: () => asleep, restAsleep };
}
