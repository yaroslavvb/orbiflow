// play-keys.js — the two keys as they stand: Play's own, and the one that holds an animated print still.

import { isSheetChart } from './chart-kinds.js';

/** What Play's key says for each thing that it sets going: its name, and the words shown at it. */
const GO_SAYS = {
  map: ['Let the map slide on', 'Let the map slide on, across the picture'],
  globe: ['Let the globe turn on', 'Let the globe turn on, about its axis'],
  rosette: ['Let the rosette turn on', 'Let the rosette turn on, about its point'],
  pattern: ['Let the pattern slide on', 'Let the pattern slide on, along its shortest closed geodesic'],
};
const STOP_SAYS = ['Stop the pattern', 'Stop the pattern'];

export function createPlayKeys({ deps, isOn }) {
  let printPaused = false;                              // (the print itself held still: Space, pausePattern)

  function syncAnimPause() {
    const b = deps.getAnimPauseBtn?.();
    if (!b) return;
    const m = deps.page.view.m;
    const show = !!m && m.kind !== 'B' && !!deps.isAnimatedPrint?.();
    b.hidden = !show;
    if (!show) return;
    b.setAttribute('aria-pressed', String(printPaused));
    const label = printPaused ? 'Resume animation' : 'Pause animation';
    b.setAttribute('aria-label', label);
    b.title = `${label} (Space)`;
  }

  function syncGo() {
    syncAnimPause();
    const b = deps.getGoBtn();
    if (!b) return;
    const m = deps.page.view.m, on = isOn();
    const what = m && m.kind === 'S' ? (isSheetChart(deps.getSphereChart()) ? 'map' : 'globe') : deps.isRosette(m) ? 'rosette' : 'pattern';
    const [name, title] = on ? STOP_SAYS : GO_SAYS[what];
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.setAttribute('aria-label', name);
    b.title = title;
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
    setPrintPaused(!printPaused);
    deps.address();
    deps.getSkipLog()?.recordEvent?.('print-pause', { to: printPaused ? 'on' : 'off' });
    return true;
  }

  return { syncAnimPause, syncGo, setPrintPaused, togglePrintPaused, isPrintPaused: () => printPaused };
}
