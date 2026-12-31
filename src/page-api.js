// page-api.js — `window.orbiflow`: what the page answers to the checks, to the measuring tools and to a hand at the
// console, and the runner that plays a recorded episode again (repro.js).
//
// Each function below makes one slice of it, out of the parts it names (page.js); installPageApi registers them (api.js)
// and puts the whole on the window. A call that is given nothing says what stands; given something, it sets that.
//
//   engineApi, fluidApi, inkApi     the stages' times, the flags and knobs, the loop; the fluid's settings
//   timeColorApi, copiesApi         Time + Color; the Clocks and Draw
//   sceneApi                        the pattern's scene, and the weave as it is laid
//   cardsApi, guestsApi             the cards; the catalogue, Zip and Unfold
//   stateApi, motionApi             the page's state in one object; the shutter, the latency, the sync mark
//   meterApi                        the episode's log, its replay, the top line
//   handApi, pictureApi             what a press on the controls does; what stands in the two panes

import { loop, request } from './loop.js';
import { perf, playTrace, createDomTraceDrivers } from './perf.js';
import { defineFlag, flag, setFlags, resetFlags, getFlags, flagDefs } from './flags.js';
import { defineKnob, knob, setKnob, setKnobs, forceKnobs, clearForcedKnobs, getKnobs, knobDefs } from './knobs.js';
import { registerApi, extendApi, attachApi } from './api.js';
import { cutsOf, piecesOf, sigOf, sigText, endTokens } from './model.js';
import { bandOf } from './weave.js';
import { partOf, crossOf } from './weaving.js';
import { figureDiscs, discsMeeting } from './commas.js';
import { ORIGIN, apply } from './hyp.js';
import { keyOf } from './tree.js';
import { describe } from './describe.js';
import { isMotif } from './motifs.js';
import { geoWorker } from './geo-worker-client.js';
import { createReproRunner } from './repro.js';
import { tcSigOf, tcAddressText } from './fluid-domain.js';
import { copiesOn, sheetsOf } from './tc-inks.js';
import { tcGet, tcSet, tcClear, tcParse, tcInfo, tcLive, tcStep } from './tc-store.js';
import { shaderCompile } from './shader-compile.js';
import { subtilingInfo } from './subtiling.js';
import { PRINTS, figured, takesStep } from './print-kinds.js';
import { pantsInfo } from './pants-print.js';
import { isRadialChart, radialParam, radialStartNow } from './radial-chart.js';
import { roomsNow } from './rooms.js';

/** A call that asks when it is given nothing, and sets when it is given something. */
const askOrSet = (ask, set) => (v) => (v === undefined ? ask() : set(v));

const engineApi = ({ parts: { meters: { governor, holdTier } } }) => ({
  perf: {
    summary: (n) => perf.summary(n),
    ring: (n) => perf.ring(n),
    reset: () => perf.reset(),
    config: (patch) => (patch ? perf.setConfig(patch) : perf.getConfig()),
    stages: () => perf.stageNames(),
    gls: () => perf.glContexts(),
    finishGl: (opts) => perf.finishGl(opts),
    tier: askOrSet(() => governor.snapshot(), holdTier),
    playTrace,
    createDomTraceDrivers,
  },
  flags: {
    get: () => getFlags(),
    set: (patch) => setFlags(patch),
    reset: (opts) => resetFlags(opts),
    defs: () => flagDefs(),
    flag,
    define: defineFlag,
  },
  knobs: {
    get: () => getKnobs(),
    set: (patch) => setKnobs(patch),
    setOne: (name, val) => setKnob(name, val),
    force: (patch) => forceKnobs(patch),
    clearForced: (opts) => clearForcedKnobs(opts),
    defs: () => knobDefs(),
    knob,
    define: defineKnob,
  },
  rooms: () => roomsNow(),                                                       // (whose drawing contexts are open, away or asked for)
  loop: {
    stats: () => loop.stats(),
    stages: () => loop.stageNames(),
    request: (reason) => loop.request(reason),
    later: (k, fn, budgetMs) => loop.later(k, fn, budgetMs),
  },
});

/** What stands beside the fluid's own slice, on orbiflow.fluid. */
const fluidApi = ({ parts: { fluid, printMenu: { setNozzle, getViscosity, setViscosity, getMultiscale, setMultiscale } } }) => ({
  nozzle: askOrSet(() => fluid.getNozzle(), setNozzle),
  viscosity: askOrSet(getViscosity, setViscosity),
  multiscale: askOrSet(getMultiscale, setMultiscale),
  // ("Time + Color": the hand that draws the flow towards the film that has the law, fluid-hold-gl.js. With a number,
  // its strength a second (0: no hand); with null, as it opens. Gives what the hand is doing.)
  hold: (k) => { if (k !== undefined) fluid.setHold(k); return fluid.holdStats(); },
});

/** The jets' colours and wells, the Waves' equation with its numbers, and the Ripples' inks stand in the address: it is written as one is set. */
function inkSetters({ page, parts: { fluid, printMenu, url: { address } } }) {
  const told = (set) => (v) => { const got = set(v); if (page.view.m) address(); return got; };
  return { setJetStyle: told((patch) => fluid.setJetStyle(patch)), setJetWells: told((n) => fluid.setJetWells(n)), setWaveInks: told((mode) => fluid.setWaveInks(mode)), setFieldLook: told((patch) => printMenu.setFieldLook(patch ?? { equation: null, size: null, shape: null })) };
}
const inkApi = ({ setJetStyle, setJetWells, setWaveInks, setFieldLook, parts: { fluid } }) => ({
  jetStyle: askOrSet(() => fluid.getJetStyle(), setJetStyle),
  jetWells: askOrSet(() => fluid.getJetWells(), setJetWells),
  // (the Ripples' colours: `kind`, one for each kind of feature, or `own`, every feature its own)
  waveInks: askOrSet(() => fluid.getWaveInks(), setWaveInks),
  // (the Waves: { equation, size, shape }, the equation by its id, how large its waves are, and its own number, fields.js. What is given is set, and null, for one of them or for all, is as the page opens. What they are doing is orbiflow.fields())
  fieldLook: askOrSet(() => fluid.getFieldLook(), setFieldLook),
});

const timeColorApi = ({ page, parts: { fluid, timeColor: { tcDialog, tcOverlay, currentLoopProblem } } }) => ({
  // (tc-store.js: the assignment that is on, as an address says it. With a text, that one is put on for the surface that
  // is up; with '', none. `info` is what the fluid's builder had to say of it, `index` how many kinds of copy of the surface's
  // piece there are under it, `period` the time after which all of the picture is back and `beat` that after which the flow is (the same but where time by itself moves the colours, by `step` a beat), and `copies` how many of them the fluid's piece holds: all, or one for each time where its walls carry the colours, tc-inks.js. `sheets`: on how many sheets of its pictures those lie, fluid-sheets.js; 0 where they
  // lie side by side.)
  tc: (text) => {
    const m = page.view.m;
    if (text !== undefined && m) { const a = text ? tcParse(String(text)) : null; if (a) tcSet({ ...a, sig: tcSigOf(m) }); else tcClear(); }
    // (the Waves are on the surface's own piece, and have the plan in their set: fields.js)
    const a = tcGet(), d = fluid.getDomain(), on = d?.tc ?? fluid.getJetSet()?.tc ?? null;
    return {
      text: m ? tcAddressText(m) : '', sig: a.sig, n: a.n, m: a.m, set: a.set, generic: !!a.generic, step: tcStep(a),
      info: { ...tcInfo(), loopProblem: currentLoopProblem() || '' }, index: on ? on.N : 1, copies: copiesOn(d), sheets: sheetsOf(d), kind: d ? d.kind : null, period: on ? on.period * (takesStep(page.print.kind) ? on.beats : 1) : 0, beat: on ? on.period : 0,
      card: tcDialog.state(), over: tcOverlay.state(),
    };
  },
  // (where the generator that is drawn over the picture carries points of the picture's canvas, in css pixels:
  // tools/tc-period.mjs measures the film's symmetry with it. tc-over.js)
  tcCarry: (pts, reach) => tcOverlay.carry(pts, reach),
  // (the card itself: `tcCard('time')`, `tcCard('color')`, `tcCard('coupled')` open it at that tab, `tcCard(false)` closes it)
  tcCard: (tab) => {
    if (tab === false) tcDialog.close(false); else if (tab !== undefined) tcDialog.open(tab === 'color' || tab === 'coupled' ? tab : 'time');
    return tcDialog.state();
  },
});

/** What orbiflow.drawDo(what, arg) does, by name: what the bar's keys do, and what the drawing and its view answer. */
function drawDoings(view, ui) {
  const then = (act) => (arg) => { act(arg); return ui.state(); };
  const copyOf = (x) => JSON.parse(JSON.stringify(x));
  const at = (ask) => (arg) => ask(Number(arg && arg[0]), Number(arg && arg[1]));       // (a place of the window, [clientX, clientY])
  return {
    __proto__: null,
    tool: then((name) => ui.setTool(String(name))),
    ink: then((name) => ui.setInk(String(name))),
    set: then((arg) => ui.set(arg || {})),                                       // (the sizes and counts)
    undo: then(() => ui.undo()),
    redo: then(() => ui.redo()),
    clear: then(() => ui.clear()),
    solve: (arg) => ui.solve(arg || {}),                                         // (a promise of what was closed)
    save: () => { ui.saveNow(); return true; },
    items: () => copyOf(ui.items()),                                             // (the drawing as it is kept …
    folded: () => copyOf(ui.folded().map((f) => ({ ...f, of: undefined }))),     // … and as the piece has it)
    grip: at((x, y) => ui.gripAt(x, y)),   // (what a press there would take the chosen thing by: 'move', 'size' or '')
    hit: at((x, y) => ui.hitAt(x, y)),     // (the ids of the things of the tool in hand that it would be on: what a tap there chooses)
    copy: at((x, y) => ui.copyAt(x, y)),   // (the middle of the copy that a tap there would put the two places on)
    // (for a check, draw-view.js. 'tiles': which way the strokes are laid, 'auto', 'on' or 'off'; 'lose' takes the chip's
    // pictures away as a browser does. 'mesh': whether a moving frame is laid by the chip, 'auto' or
    // 'off'. 'beside': a promise of this moment's frame laid by the canvas and by the chip, and how far apart the two are)
    tiles: (way) => view.setTiles(String(way)),
    mesh: (way) => view.setMesh(String(way)),
    beside: (arg) => view.beside(arg || {}),
  };
}

/** The Clocks and Draw: what is drawn. At a time in seconds their moving things stand at that time; null lets them run again. */
function copiesApi({ parts: { copies: { clocksView, drawView, drawUi } } }) {
  const doings = drawDoings(drawView, drawUi);
  return {
    clocks: (t) => {
      if (t !== undefined) clocksView.seek(t);
      return clocksView.state();
    },
    draw: (t) => {
      if (t !== undefined) drawView.seek(t);
      return { ...drawView.state(), ui: drawUi.state() };
    },
    drawDo: (what, arg) => { const act = doings[what]; return act ? act(arg) : null; },
  };
}

function sceneApi({
  page,
  parts: {
    disc, pane, loop: pageLoop, layout: { shown2: isShown2 }, scene: { wv, evalKagomeStatus },
  },
}) {
  const { lodGov, draw2, setInLodStill, protoStats } = pageLoop;

  /** Draw the pattern once, at a level of detail and a tier that are given, for a test to look at. */
  function lodStill(lod = 0, tier = 0, motion = null) {
    if (!page.view.m || !isShown2() || pane.on) return false;
    const was = { lod: lodGov.lod, drsTier: lodGov.drsTier, hasDir: lodGov.hasDir, jsEma: lodGov.jsEma };
    lodGov.lod = Math.max(0, Math.min(1, Number(lod) || 0));
    lodGov.drsTier = tier === 2 ? 2 : tier === 1 ? 1 : 0;
    lodGov.hasDir = false;
    setInLodStill(true);
    try { draw2(null, motion && motion.X ? { ...motion } : null); }
    finally { setInLodStill(false); Object.assign(lodGov, was); }
    page.pane.dirty2 = true; request();
    return true;
  }

  /** The colour a class of lines wears: the one shown, or the one it was given. */
  const colourOf = (c) => (wv.memo.shown && wv.memo.shown.get(c.key)) || wv.memo.get(c.key) || null;
  /** The weave that is laid: its classes of lines, each with its band and its colour. */
  const weave = () => (wv.W ? {
    kind: wv.W.kind,
    lmin: wv.W.lmin,
    loose: wv.loose,
    stale: wv.W.stale,
    classes: (wv.W.classes || []).map((c, k) => ({
      key: c.key,
      len: c.len,
      cut: c.cut,
      half: bandOf(wv.W, k).half,
      color: colourOf(c),
      kind: wv.memo.get(c.key) || null,
      through: (wv.memo.fam && wv.memo.fam.get(c.key)) || 0,
      mirror: !!c.mirror,
    })),
    bands: (wv.W.bands || []).length,
  } : null);
  /** … and how each class parts the pieces, with the classes of its colour that it crosses. */
  function weaveParts() {
    if (!wv.W || !wv.last) return null;
    const { lines, pts, wit } = wv.last, seen = new Set(lines.map((l) => l.k)), out = [];
    wv.W.classes.forEach((c, k) => {
      if (!c || c.lost || !seen.has(k)) return;
      const part = wv.loose ? null : partOf(lines, k, pts, wv.nF, wit), side = [];
      if (part && part.sep) for (let f = 0; f < wv.nF; f++) if (part.mask >> f & 1) side.push(f);
      const cross = [];
      wv.W.classes.forEach((d, j) => { if (d && j !== k && !d.lost && seen.has(j) && colourOf(d) === colourOf(c) && crossOf(wv.W, c, d) === true) cross.push(d.key); });
      out.push({ key: c.key, len: c.len, color: colourOf(c), mirror: !!c.mirror, cut: c.cut, sep: part ? part.sep : null, side, cross });
    });
    return { nF: wv.nF, loose: wv.loose, colors: wv.colors.slice(), classes: out };
  }

  return {
    proto: protoStats,
    domainGL: () => disc.domainGLStats(),
    geoWorker: () => geoWorker.stats(),
    lodStill,
    kagome: () => (page.print.kind === 'kagome' && wv.picked ? wv.picked.map((p) => ({ color: p.color, classes: p.classes.map((c) => ({ ...c })) })) : null),
    kagomePile: () => (page.print.kind === 'kagome' && wv.pile ? wv.pile.map((g) => ({ color: g.color, over: g.over.slice() })) : null),
    kagomeStatus: () => ({ ...evalKagomeStatus(true) }),
    weave,
    weaveParts,
  };
}

const guestsApi = ({
  parts: {
    about: { about, setInfo }, catalog: { famous, bookStep, bookGo, slidingStats },
    guests: { zipUp, unfoldUp, getZipView, getUnfView },
  },
}) => ({
  about: about ? {
    state: () => about.state(),
    go: (t, o) => about.go(t, o),
    back: () => about.back(),
    open: (t) => setInfo(true, false, t),
    close: () => setInfo(false),
    token: () => about.token(),
  } : null,
  famous: famous ? {
    open: () => famous.open(),
    close: () => famous.close(),
    back: () => famous.back(),
    dive: () => famous.dive(),
    step: (d) => famous.step(d),
    walk: (d) => bookStep(d),
    slideStep: (d) => bookGo(d),
    sliding: slidingStats,
    where: () => famous.where(),
    go: (c, s) => famous.go(c, s),
    state: () => famous.state(),
    thrift: (v = null) => famous.thrift(v),
    tree: () => {
      const t = famous.tree();
      return {
        n: t.n,
        live: t.live,
        cats: t.cats.map((c) => ({ id: c.id, n: c.n, live: c.live, subs: c.subs.map((s) => ({ id: s.id, n: s.n, live: s.live })) })),
        entries: t.entries.map((e) => ({ id: e.id, sig: e.sig, ascii: e.ascii, live: e.live, text: e.text, cat: e.cat, sub: e.sub })),
      };
    },
  } : null,
  zip: {
    open: (at = 0) => zipUp(at),
    close: () => getZipView()?.close(),
    go: (d) => getZipView()?.go(d),
    play: () => getZipView()?.play(),
    pause: () => getZipView()?.pause(),
    to: (k) => getZipView()?.to(k),
    settle: () => getZipView()?.settle(),
    reset: () => getZipView()?.resetView(),
    state: () => getZipView()?.state() || { open: false },
  },
  unfold: {
    open: (at = null) => unfoldUp(at),
    close: () => getUnfView()?.close(),
    to: (j) => getUnfView()?.to(j),
    play: (dir) => getUnfView()?.play(dir),
    pause: () => getUnfView()?.pause(),
    probe: (p) => getUnfView()?.probe(p) ?? null,
    state: () => getUnfView()?.state() || { open: false },
  },
});

const stateApi = ({
  page, ask: { activeChart, isKind, marksOn }, dom: { $ },
  parts: {
    stage, disc, fluid, pane, play, input: { penTaps }, pen: getPenHover, about: { about }, theme: { isDark },
    layout: { shown2: isShown2, shown3: isShown3 }, url: { fullAddress }, scene: { evalKagomeStatus },
    guests: { unfoldKey, unfoldWhy, guestKinds }, chrome: { isFull }, surfaceViews,
    printMenu: { getListed, getViscosity, getMultiscale, isPrintTuning }, meters: { meter }, loop: { isFluidBare },
  },
}) => ({
  penTaps,
  penHover: getPenHover,
  state: () => {
    const m = page.view.m, print = page.print, chart = activeChart(), kagome = evalKagomeStatus(true);
    const openCard = document.querySelector('#cards .card[data-open="1"]'), figureWaits = isShown3() && stage.awaiting();
    return {
      sig: sigText(m),
      kind: m.kind,
      chart,
      // (a radial view's own number, and what this surface opens it with: null in any other view)
      chartParam: isKind('H') && isRadialChart(chart) ? { v: radialParam(chart), start: radialStartNow(chart) } : null,
      uhpAngle: page.view.uhpAngle,
      zoom: page.view.patZoom,
      feats: page.view.feats.map((x) => x.key),
      cuts: cutsOf(m),
      pieces: piecesOf(m),
      sel: page.choice.sel.map(keyOf),
      moving: page.figure.phases.length > 0 || !!page.hand.glide || !!play.getPlay() || disc.moving() || (isShown3() && (stage.wheeling() || stage.parting())),
      playWaits: play.isWaiting(),                                     // (Play is on and the pattern is out of sight)
      figureWaits,                                                     // (the Surface is in sight, and its figure's programs are still being made)
      address: fullAddress(),
      printPaused: play.isPrintPaused(),
      gliding: page.hand.glide ? page.hand.glide.id : null,
      pane: pane.on,
      chainGL: disc.chainGL(),
      print: print.kind,
      subtiling: print.kind === 'quotient' ? subtilingInfo(m) : null,
      // (the Pants layer: the cut shown by its name, the cuts this surface has, the pairs of pants and the filled pieces)
      pants: print.kind === 'pants' ? pantsInfo(m, print.cut) : null,
      surfacePrint: print.surfacePrint || '',
      zipSteps: page.figure.zipSteps,
      guest: guestKinds.state(),
      unfold: unfoldKey(),
      unfoldWhy: unfoldWhy(),
      prints: PRINTS.slice(),
      listed: getListed(),
      kagomeOk: !!kagome.ok,
      kagomeReason: kagome.reason || null,
      fluidMode: fluid.getMode(),
      jetsLook: fluid.getJetsLook(),
      jetsNozzle: fluid.getNozzle(),
      jetsViscosity: getViscosity(),
      jetsMultiscale: getMultiscale(),
      waveInks: fluid.getWaveInks(),
      fieldLook: fluid.getFieldLook(),
      printTuning: isPrintTuning(),
      quality: meter.qualityName(),
      meterFit: meter.getMeterFit(),
      fluidActive: fluid.isActive(),
      main: page.layout.mainTab,
      dec: page.layout.decomposing,
      marksOn: marksOn(),
      info: !!(about && about.isOpen()),
      infoAt: about ? about.token() : '',
      toy: page.layout.toy,
      full: isFull(),
      open: openCard ? Number(openCard.dataset.cut) : page.choice.openCut,
      dark: isDark(),
      settling: figureWaits || print.torusMode === 'coming' || (isShown3() && surfaceViews.coming()) || (isShown2() && !isFluidBare() && disc.namesPending()),
      theta: print.theta.slice(),
      canCut: !$('cut').disabled,
    };
  },
});

const motionApi = ({
  page,
  parts: {
    stage, disc, pane, pacer, loop: pageLoop, meters: { meter },
  },
}) => ({
  motion: {
    get: () => ({ ...pacer.snapshot(), draws: pageLoop.getFrameDrawCount(), blurredDraws: pageLoop.getBlurredDrawCount(), lastBlur: pageLoop.getLastFrameBlurred() }),
    set: (cfg) => { pacer.setConfig(cfg); stage.setMotion(cfg); page.pane.dirty2 = true; request(); return pacer.snapshot(); },
    blurInfo: () => (pane.on && pane.pane.state().glInfo ? pane.pane.state().glInfo : disc.blurInfo()),
    lod: () => ({ ...pageLoop.protoStats }),
    /** The sharp pictures that the Surface wears at rest (fine-coat.js). */
    coat: () => pageLoop.torusPrint.fine(),
  },
  latency: meter.latencyApi(),
  sync: meter.syncApi(),
});

/** The runner that plays a recorded episode again: what it asks of the page, and the hands it has on it (repro.js). */
const reproRunnerOf = ({
  page, ask: { activeChart, marksOn }, dom: { $, search, hash }, setJetStyle, setJetWells,
  parts: {
    fluid, play, meters, surfaceViews, chrome: { isFull, setFull },
    layout: { setMain, setDecompose, shown2: isShown2, shown3: isShown3 }, print: { setMarks, setPrint },
    charts: { setChart }, cuts: { choose, cutNow }, guests: { zipUp, unfoldUp, getZipView, getUnfView },
  },
}, tc) => createReproRunner({
  skipLog: meters.getSkipLog(),
  beginMotionReplay: meters.beginMotionReplay,
  search,
  hash,
  resetMetrics: () => meters.meter.resetReproMetrics(),
  getFidelity: meters.meter.fidelityApi().get,
  getSync: () => meters.syncStats(),
  getLatency: () => meters.latencyMeter.episodeStats(),
  getPerfSummary: (n) => perf.summary(n),
  getPerfFrames: () => perf.ring(),
  pendingShaders: () => shaderCompile.getState().active ? shaderCompile.whenIdle() : null,
  getView: () => {
    const m = page.view.m;
    return {
      sig: m ? sigText(m) : '',
      print: page.print.kind,
      chart: activeChart(),
      playing: !!(play.getPlay() && play.getPlay().kind === 'go'),
      decomposing: !!page.layout.decomposing,
    };
  },
  setDecompose: (on) => setDecompose(on),
  marksOn,
  setMarks: (on) => setMarks(on, true),
  jetStyle: setJetStyle,
  jetWells: setJetWells,
  tc: text => tcLive() && tcSigOf(page.view.m) ? tc(text).text : null,
  setMain: (tab) => setMain(tab),
  isFull, setFull,
  getMainTab: () => page.layout.mainTab,
  isShown2, isShown3,
  surfaceViews,
  cutSelection: () => page.choice.sel.map(endTokens(page.view.m).of).join(''),
  chooseEnd: token => {
    if (token === 'clear') { choose(null); return true; }
    const end = endTokens(page.view.m).end(token);
    if (!end) return false;
    choose(end);
    return true;
  },
  applyCut: () => {
    if ($('cut').disabled || getZipView()?.isOpen() || getUnfView()?.isOpen()) return false;
    cutNow();
    return page.choice.sel.length === 0;
  },
  guests: {
    zip: { open: () => zipUp(), close: () => getZipView()?.close(), isOpen: () => !!getZipView()?.isOpen() },
    unfold: { open: () => unfoldUp(), close: () => getUnfView()?.close(), isOpen: () => !!getUnfView()?.isOpen() },
  },
  setPrint: (kind) => setPrint(kind, true),
  setChart: (kind) => setChart(kind),
  setJetsLook: (name) => fluid.setJetsLook(name),
  setPlay: (on) => play.goOn(!!on),
  getPatternEl: () => $('c2'),
  // Zip receives gestures on its own canvas. Unfold listens on c3.
  getSurfaceEl: () => getZipView()?.isOpen() ? $('zipc') : $('c3'),
  getCardsEl: () => $('cards'),
  getPlayBtn: () => $('go2'),
});

function meterApi({ parts: { meters: { meter, getSkipLog, getIdleSleepCtrl, setTopline } } }, reproRunner) {
  const sleep = getIdleSleepCtrl();                                              // (null: the page has none)
  return {
    fidelity: meter.fidelityApi(),
    skipLog: getSkipLog().api(),
    repro: reproRunner.api(),
    idleSleep: {
      get: () => sleep?.stats() ?? null,
      pause: () => (sleep ? sleep.pauseNow('api') : false),
      wake: () => (sleep ? sleep.wake('api') : false),
    },
    topline: () => !meter.isToplineOff(),
    setTopline: (on, keep = true) => setTopline(!!on, keep),
  };
}

/** What a press on the page's controls does. */
const handApi = ({
  page,
  parts: {
    fluid, play, pane, printMenu, chrome, url: { address },
    cuts: { choose, cutNow, joinNow }, charts: { setChart, stepView }, camera: { setZoom }, print: { setPrint, setMarks },
    layout: { setMain, setDecompose, setToy, toyDue }, about: { setInfo }, theme: { setTheme, isDark }, places: { showCut },
  },
}) => ({
  choose: (k) => choose(k),
  setChart,
  setZoom,
  setPrint: (kind, listed = false) => setPrint(kind, !listed),
  // (the Pants layer's cut, by its name: pants-cuts.js. Without a name: the cut shown)
  pantsCut: askOrSet(() => page.print.cut, (name) => printMenu.setPantsCut(name)),
  setMain,
  setDecompose,
  setInfo,
  setToy: (on) => { page.layout.toyAsked = !!on; setToy(toyDue()); },
  setFull: (on, screen = false) => chrome.setFull(on, { screen }),
  setJetsLook: (name) => fluid.setJetsLook(name),
  setTheme,
  theme: (want) => { if (want === 'dark' || want === 'light') setTheme(want); return isDark() ? 'dark' : 'light'; },
  setMarks: (on) => setMarks(on),
  nextView: () => stepView(),
  cut: cutNow,
  join: joinNow,
  show: showCut,
  usePane: (on) => { pane.want = !!on; pane.paneBuild(false, true); page.pane.dirty2 = true; request(); },
  goOn: (on, until, speed) => play.goOn(on, until, speed),
  togglePrintPaused: () => play.togglePrintPaused(),
  setPrintPaused: (on, time) => { play.setPrintPaused(on, time); address(); return play.isPrintPaused(); },
});

/** The two cards of the pattern's keys: each is opened, put away, and says what it lists. */
const cardsApi = ({ parts: { play, centre: { centrePop }, paths: { pathPop, shareLink } } }) => ({
  centre: { open: () => centrePop.open(), close: () => centrePop.close(false), state: () => centrePop.state() },
  path: { get: () => play.getPath(), set: (p) => play.setPath(p), can: () => play.pathCan(), ticks: () => play.pathTicks(), open: () => pathPop.open(), close: () => pathPop.close(), state: () => pathPop.state(), link: () => shareLink() },
});

function pictureApi({
  page, ask: { styleOf }, times,
  parts: {
    disc, stage, pane, play, views, loop: pageLoop, coi, aim: { aim, aims, aimLook },
    figures: { figureTheta }, charts: { bandState }, pick: { playable, hitAt }, scene: { ensureScene },
    cuts: { promote, ensureGeoFresh, ensureLayoutFresh },
  },
}) {
  /** The figures of the print: their colours, sizes and places, and the discs that would meet. */
  function figures() {
    const m = page.view.m, print = page.print, feats = page.view.feats;
    if (!m || !figured(print.kind)) return null;
    ensureGeoFresh();
    const hyp = m.kind === 'H' && !m.st.elementary;
    const meeting = hyp ? discsMeeting(figureDiscs(m, print.size, figureTheta(), 3.6, print.cornerSize)) : [];
    return { print: print.kind, style: styleOf(), colors: feats.map((x) => x.color), kinds: feats.map((x) => x.kind), size: Array.from(print.size), shift: feats.map((_, i) => (isMotif(print.kind) && print.shift[i]) || 0), cornerSize: Array.from(print.cornerSize || []), meeting };
  }
  return {
    paintView: () => disc.paintView(),
    describe: () => describe(sigOf(page.view.m)),
    names: () => disc.names(),
    marks: () => disc.marks(),
    views: () => views.viewsApiState(),
    marksShown: () => disc.marksShown(),
    commaStats: () => disc.commaStats(),
    figures,
    shot: pageLoop.shot,
    pane: () => (pane.on ? pane.pane.state() : null),
    paneApi: () => pane.pane,
    layout: () => (ensureLayoutFresh(), page.figure.L),
    stage,
    disc,
    scene: () => ensureScene(),
    aim: () => ({ aims: aims(), top: aim.top, bot: aim.bot, loose: aim.loose, turns: aim.turns, off: aims() ? aimLook() : null }),
    // (the band, chart.js: the line the picture is upright by, how far the middle is above it, and the repeat along it; null on another chart)
    band: () => bandState(),
    model: () => page.view.m,
    collar: () => page.pane.collar,
    home: () => page.view.home.slice(),
    play: () => play.playSummary(),
    playable: (x, y) => {
      const at = disc.toPoint(x, y) || disc.toRimPoint(x, y), h = at ? playable(at.p, disc.unitAt(at.p)) : null;
      return h ? { kind: h.kind, total: h.total, swing: h.swing, d: h.d } : null;
    },
    /** The key of the mark a tap at this place of the pattern's canvas (CSS px) would choose with the scissors on, or null. */
    hit: (x, y) => { const at = disc.toPoint(x, y), end = at && at.p ? hitAt(at.p, disc.unitAt(at.p)) : null; return end ? keyOf(promote(end)) : null; },
    goLine: () => {
      const l = play.goLine();
      return l ? { len: l.len, F: l.F || null, t: l.t || null, axis: l.axis || null, spin: !!l.spin, pan: !!l.pan } : null;
    },
    gone: () => page.view.gone.slice(),
    trip: () => page.view.trip,
    place: () => apply(page.view.gone, ORIGIN),
    paneGap: pane.paneGap,
    times,
    shaders: () => shaderCompile.getState(),
    waitShaders: () => shaderCompile.whenIdle(),
    coi: () => coi.getState(),
  };
}

export function installPageApi(all) {
  const bag = { ...all, ...inkSetters(all) };
  registerApi(engineApi(bag));
  registerApi(bag.parts.fluid.apiSlice());
  extendApi('fluid', fluidApi(bag));
  const timeColor = timeColorApi(bag);
  for (const slice of [timeColor, copiesApi(bag), inkApi(bag), sceneApi(bag), guestsApi(bag), stateApi(bag), motionApi(bag)]) registerApi(slice);

  const reproRunner = reproRunnerOf(bag, timeColor.tc);
  reproRunner.init();
  for (const slice of [meterApi(bag, reproRunner), handApi(bag), cardsApi(bag), pictureApi(bag)]) registerApi(slice);

  attachApi(window, 'orbiflow');
  window.fn = window.orbiflow;
}
