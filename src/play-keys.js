// play-keys.js — the two keys as they stand: Play's own, and the one that holds an animated print still.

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
    const m = deps.page.view.m;
    const sphereChart = deps.getSphereChart();
    const on = isOn();
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    const globe = !!m && m.kind === 'S';
    const rosette = deps.isRosette(m);
    const map = globe && sphereChart === 'peirce';
    b.setAttribute('aria-label', on ? 'Stop the pattern' : map ? 'Let the map slide on' : globe ? 'Let the globe turn on' : rosette ? 'Let the rosette turn on' : 'Let the pattern slide on');
    b.title = on ? 'Stop the pattern' : map ? 'Let the map slide on, across the picture' : globe ? 'Let the globe turn on, about its axis' : rosette ? 'Let the rosette turn on, about its point' : 'Let the pattern slide on, along its shortest closed geodesic';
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
