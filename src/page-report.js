// page-report.js — What an episode says of the page (skip-log.js): the view that is up, the state of its controls, the build, the address, and what
// the last frame's time went into.

import { sigText } from './model.js';
import { undrawn } from './page-address.js';

const inBar = () => (typeof location !== 'undefined' ? undrawn(location.hash || '') : '');
const windowSays = (name) => (typeof window !== 'undefined' && window[name] ? String(window[name]) : '');

/**
 * The logger's questions that the page answers, by the logger's own names.
 * `deps`: the page's parts, then the meters' host's own, as page-fidelity.js has them; last, what the page hands with the telemetry.
 */
export function createPageReport(deps, { meter, governor, paintMode, getFrameResChanged, isAsleep }, { perf, getCatalogOpenSnap, getUiFlags, addressNow = () => deps.page.layout.addrLast }) {
  const { page, isDark, getDisc, getFluid, getStage, getPlayCtrl, getFstate, getTimes, isShown3, fluidy, activeChart, zoomTold = () => page.view.patZoom } = deps;

  /** How thick the fluid is, and whether its grids are nested. Not where a print with a renderer of its own is in the engine's seat, the Waves or the Ripples: the engine rests, and these are the Jets'. */
  const flowSettings = (ui) => (getFluid()?.standsIn?.() ? {} : { visc: ui.visc, multiscale: ui.multiscale });

  function uiState() {
    const box = getDisc()?.rect?.(), catalog = getCatalogOpenSnap(), ui = getUiFlags(), doc = typeof document !== 'undefined' ? document : null;
    return {
      mainTab: ui.mainTab, theme: isDark() ? 'dark' : 'light', framed: !!ui.framedElsewhere,
      marksOn: ui.marksOn, full: !!ui.full, ...flowSettings(ui),
      fluidMode: fluidy() ? (getFluid().getMode() || '') : '', toplineOn: !meter.isToplineOff(),
      ...meter.toplineReading(),
      cssPx: box?.width > 0 ? `${Math.round(box.width)}x${Math.round(box.height)}` : '',
      catalogOpen: !!catalog, catalogCat: catalog?.cat || '',
      printMenuOpen: !!ui.printMenuOpen, printTuning: !!ui.printTuning, viewsNoteOpen: !!ui.viewsNoteOpen,
      infoOpen: !!ui.infoOpen, zipOpen: !!ui.zipOpen, unfoldOpen: !!ui.unfoldOpen,
      focused: typeof doc?.hasFocus === 'function' ? !!doc.hasFocus() : undefined, hidden: doc ? !!doc.hidden : undefined,
      idleSleep: isAsleep(),
    };
  }

  /**
   * Which sheets are open: all of it that an event of the hand asks for (skip-log.js, readTrackedSnapshot). The rest is the episode's, and reads the top line anew.
   * (The pattern's box is asked for first, as the whole state asks for it: its canvases take their new size when somebody asks, and the event that opens Unfold is
   * where they do. What Unfold draws goes by that size: tools/page-twin.mjs, "folding views", Wed 30 Dec 2026.)
   */
  function openNow() { getDisc()?.rect?.(); const { unfoldOpen, zipOpen } = getUiFlags(); return { unfoldOpen: !!unfoldOpen, zipOpen: !!zipOpen }; }

  function view() {
    const m = page.view.m, print = page.print, fluid = getFluid(), playCtrl = getPlayCtrl(), ui = getUiFlags();
    return {
      sig: m ? sigText(m) : '', kind: m ? m.kind : '', print: print.surfacePrint || print.kind, chart: m ? activeChart() : '',
      mode: ui.unfoldOpen ? 'unfold' : ui.zipOpen ? 'zip' : ui.full ? 'full' : (fluidy() && !print.surfacePrint ? fluid.getMode() : ui.mainTab),
      jetsLook: print.kind === 'jets' ? (fluid.getJetsLook() || '') : '', zoom: zoomTold(),
      tier: governor.tier, toy: !!ui.toy, decomposing: !!ui.decomposing,
      surfaceView: ui.surfaceView,
      playing: playCtrl.getPlay()?.kind === 'go', url: inBar(),
    };
  }

  /** What the page was doing in its last frame, the time that its script took of it, and the stage that took the most. */
  function framePhase() {
    const rec = perf?.ring?.(1)[0], times = getTimes(), disc = getDisc(), playCtrl = getPlayCtrl(), fstate = getFstate();
    let stage = '', topMs = 0;
    if (rec?.stages) for (const [name, ms] of Object.entries(rec.stages)) if (ms > topMs) { topMs = ms; stage = name; }
    const jsMs = +(Number.isFinite(rec?.scriptTotalMs) ? rec.scriptTotalMs : (times.scene + times.paint + times.weave + times.collars) || 0).toFixed(2);
    const phase = paintMode() ? 'paint' : playCtrl.getPlay()?.kind === 'go' ? 'play'
      : (page.hand.glide || playCtrl.getPlay()) ? 'glide' : fstate.zoomChanged ? 'zoom' : disc.holding() ? 'drag'
      : disc.moving() ? 'swipe' : (page.hand.pendingSlide || fstate.hadSlide) ? 'slide'
      : (page.figure.phases.length > 0 || (isShown3() && getStage().loopState(performance.now()).wantTick)) ? 'surface'
      : (fluidy() && getFluid().isRunning?.()) ? 'fluid' : 'rest';
    return { phase, jsMs, stage, resChanged: getFrameResChanged() };
  }

  return {
    getUiState: uiState, getOpenNow: openNow,
    getBuildId: () => windowSays('__ORBIFLOW_BUILD__'),
    getBuildTs: () => windowSays('__ORBIFLOW_BUILD_TS__') || String(globalThis.__ORBIFLOW_BUILD_TS__ || ''),
    getBuildMark: () => windowSays('__ORBIFLOW_BUILD_MARK__'),
    getAddressHash: () => { const now = addressNow(); return now ? '#' + undrawn(now) : inBar(); },
    getView: view, getFramePhase: framePhase,
  };
}
