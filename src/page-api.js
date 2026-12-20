// page-api.js — `lodStill`, `reproRunner`, and `window.orbiflow` API assembly for checks & perf harnesses.

import { loop } from './loop.js';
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
import { tcGet, tcSet, tcClear, tcParse, tcInfo, tcLive } from './tc-store.js';
import { shaderCompile } from './shader-compile.js';
import { subtilingInfo } from './subtiling.js';
import { pantsInfo } from './pants-print.js';
import { isRadialChart, radialParam, radialStartNow } from './radial-chart.js';

export function installPageApi(deps) {
  const {
    $, INITIAL_SEARCH, INITIAL_HASH, PRINTS, stage, disc, fluid, paneBridge, pane, paneGap,
    motionPacer, playCtrl, viewsUI, sceneCtrl, pageFidelity, pageLoop, printMenuUI, catalogUI,
    chromeUI, pathUI, centreUI, viewUI, getPenTaps, getPenHover, getAbout, getZipView, getUnfView, getPrint, getMainTab, isDark, isShown2,
    isShown3, activeChart, figured, styleOf, figureTheta, marksOn, fullAddress, ensureGeoFresh,
    ensureLayoutFresh, ensureScene, evalKagomeStatus, unfoldKey, unfoldWhy, aim, aims, aimLook, bandState,
    playable, goOn, goLine, choose, setChart, setZoom, setMain, setDecompose, setInfo, setTheme,
    setMarks, setPrint, stepView, cutNow, joinNow, showCut, zipUp, unfoldUp, hitKey,
    toyDue, setToy, request, coiCtrl, getTimes,
    page,
  } = deps;

  const { meter, governor, holdTier, latencyMeter, syncStats, setTopline, getSkipLog, getIdleSleepCtrl } = pageFidelity;
  const skipLog = getSkipLog();
  const idleSleepCtrl = getIdleSleepCtrl();
  const { protoStats, lodGov, isFluidBare, draw2, shot, getFrameDrawCount, getBlurredDrawCount, getLastFrameBlurred, setInLodStill } = pageLoop;
  const { wv } = sceneCtrl;
  const { getViscosity, setViscosity, getMultiscale, setMultiscale, isPrintTuning, getListed } = printMenuUI;
  const { famous, bookStep, bookGo, slidingStats } = catalogUI;
  const { isFull, setFull } = chromeUI;
  const { pathPop, shareLink } = pathUI;

  /** Draw the pattern once at a fixed motion LOD/tier for test inspection. */
  function lodStill(lod = 0, tier = 0, motion = null) {
    if (!page.view.m || !isShown2() || paneBridge.on) return false;
    const was = [lodGov.lod, lodGov.drsTier, lodGov.hasDir, lodGov.jsEma];
    lodGov.lod = Math.max(0, Math.min(1, Number(lod) || 0));
    lodGov.drsTier = tier === 2 ? 2 : tier === 1 ? 1 : 0;
    lodGov.hasDir = false;
    setInLodStill(true);
    try { draw2(null, motion && motion.X ? { ...motion } : null); }
    finally {
      setInLodStill(false);
      lodGov.lod = was[0]; lodGov.drsTier = was[1]; lodGov.hasDir = was[2]; lodGov.jsEma = was[3];
    }
    page.pane.dirty2 = true; request();
    return true;
  }

  registerApi({
    perf: {
      summary: (n) => perf.summary(n),
      ring: (n) => perf.ring(n),
      reset: () => perf.reset(),
      config: (patch) => (patch ? perf.setConfig(patch) : perf.getConfig()),
      stages: () => perf.stageNames(),
      gls: () => perf.glContexts(),
      finishGl: (opts) => perf.finishGl(opts),
      tier: (next) => (next === undefined ? governor.snapshot() : holdTier(next)),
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
    loop: {
      stats: () => loop.stats(),
      stages: () => loop.stageNames(),
      request: (reason) => loop.request(reason),
      later: (k, fn, budgetMs) => loop.later(k, fn, budgetMs),
    },
  });

  registerApi(fluid.apiSlice());
  extendApi('fluid', {
    viscosity: (v) => (v === undefined ? getViscosity() : setViscosity(v)),
    multiscale: (on) => (on === undefined ? getMultiscale() : setMultiscale(on)),
    // ("Time + Color": the hand that draws the flow towards the film that has the law, fluid-hold-gl.js. With a number,
    // its strength a second (0: no hand); with null, as it opens. Gives what the hand is doing.)
    hold: (k) => { if (k !== undefined && typeof fluid.setHold === 'function') fluid.setHold(k); return typeof fluid.holdStats === 'function' ? fluid.holdStats() : null; },
  });
  // ("Time + Color", tc-store.js: the assignment that is on, as an address says it. With a text, that one is put on
  // for the surface that is up; with '', none. `info` is what the fluid's builder had to say of it, `index` how many
  // copies of the surface's piece the fluid's piece holds.)
  const { tc } = registerApi({
    tc: (text) => {
      const m = page.view.m;
      if (text !== undefined && m) { const a = text ? tcParse(String(text)) : null; if (a) tcSet({ ...a, sig: tcSigOf(m) }); else tcClear(); }
      const a = tcGet(), d = fluid.getDomain();
      return {
        text: m ? tcAddressText(m) : '', sig: a.sig, n: a.n, m: a.m, set: a.set, generic: !!a.generic,
        info: { ...tcInfo(), loopProblem: deps.currentLoopProblem?.() || '' }, index: d && d.tc ? d.tc.N : 1, kind: d ? d.kind : null, period: d && d.tc ? d.tc.period : 0,
        card: deps.tcDialog ? deps.tcDialog.state() : { open: false }, over: deps.tcOverlay ? deps.tcOverlay.state() : { on: false },
      };
    },
    // (where the generator that is drawn over the picture carries points of the picture's canvas, in css pixels:
    // tools/tc-period.mjs measures the film's symmetry with it. tc-over.js)
    tcCarry: (pts, reach) => (deps.tcOverlay && typeof deps.tcOverlay.carry === 'function' ? deps.tcOverlay.carry(pts, reach === undefined ? Infinity : reach) : null),
    // (the Clocks print, clocks-view.js: what is drawn. `clocks(t)` stands the commas at the time t, in seconds;
    // `clocks(null)` lets them run again.)
    clocks: (t) => {
      if (!deps.clocksView) return { on: false };
      if (t !== undefined) deps.clocksView.seek(t);
      return deps.clocksView.state();
    },
    // (the Draw print, draw-view.js and draw-ui.js. `draw()` says what is drawn and what the bar says; `draw(t)`
    // stands its moving things at the time t, in seconds, and `draw(null)` lets them run again. `drawDo(what, arg)`
    // does what the bar's keys do: 'tool', 'ink', 'set' (the sizes and counts), 'undo', 'redo', 'clear', 'solve'
    // (a promise of what was closed); 'items' and 'folded' give the drawing as it is kept and as the piece has it;
    // 'grip' says what a press at a place of the window would take the chosen thing by, 'hit' which things it would
    // be on, and 'copy' where the copy stands that a tap there would put the two places on.)
    draw: (t) => {
      if (!deps.drawView || !deps.drawUi) return { on: false };
      if (t !== undefined) deps.drawView.seek(t);
      return { ...deps.drawView.state(), ui: deps.drawUi.state() };
    },
    drawDo: (what, arg) => {
      const ui = deps.drawUi;
      if (!ui) return null;
      if (what === 'tool') { ui.setTool(String(arg)); return ui.state(); }
      if (what === 'ink') { ui.setInk(String(arg)); return ui.state(); }
      if (what === 'set') { ui.set(arg || {}); return ui.state(); }
      if (what === 'undo') { ui.undo(); return ui.state(); }
      if (what === 'redo') { ui.redo(); return ui.state(); }
      if (what === 'clear') { ui.clear(); return ui.state(); }
      if (what === 'solve') return ui.solve(arg || {});
      if (what === 'items') return JSON.parse(JSON.stringify(ui.items()));
      if (what === 'folded') return JSON.parse(JSON.stringify(ui.folded().map((f) => ({ ...f, of: undefined }))));
      if (what === 'save') { ui.saveNow(); return true; }
      // ('grip': what a press at [clientX, clientY] would take the chosen thing by: 'move', 'size' or '')
      if (what === 'grip') return ui.gripAt(Number(arg && arg[0]), Number(arg && arg[1]));
      // ('hit': the ids of the things of the tool in hand that a press at [clientX, clientY] would be on: what a tap there chooses)
      if (what === 'hit') return ui.hitAt(Number(arg && arg[0]), Number(arg && arg[1]));
      // ('copy': the middle of the copy, as a place of the window, that a tap at [clientX, clientY] would put the two places on)
      if (what === 'copy') return ui.copyAt(Number(arg && arg[0]), Number(arg && arg[1]));
      // ('tiles': which way the strokes are laid, 'auto', or 'on' and 'off' for a check; 'lose' takes the chip's
      // pictures away as a browser does and gives them back: draw-view.js, setTiles)
      if (what === 'tiles') return deps.drawView ? deps.drawView.setTiles(String(arg)) : 'off';
      // ('mesh': whether a moving frame is laid by the chip, 'auto', or 'off' for a check: draw-view.js, setMesh)
      if (what === 'mesh') return deps.drawView ? deps.drawView.setMesh(String(arg)) : 'off';
      // ('beside': this moment's frame laid by the canvas and by the chip, and how far apart the two are: draw-view.js, beside)
      if (what === 'beside') return deps.drawView ? deps.drawView.beside(arg || {}) : null;
      return null;
    },
    // (the card itself: `tcCard('time')`, `tcCard('color')` open it at that tab, `tcCard(false)` closes it)
    tcCard: (tab) => {
      if (deps.tcDialog && tab !== undefined) { if (tab === false) deps.tcDialog.close(false); else deps.tcDialog.open(tab === 'color' ? 'color' : 'time'); }
      return deps.tcDialog ? deps.tcDialog.state() : { open: false };
    },
  });
  // (the Ripples' colours: `kind`, one for each kind of feature, or `own`, every feature its own)
  registerApi({ jetStyle: patch => patch === undefined ? fluid.getJetStyle() : deps.setJetStyle(patch) });
  registerApi({ jetWells: n => n === undefined ? fluid.getJetWells() : deps.setJetWells(n) });
  registerApi({ waveInks: (mode) => (mode === undefined ? fluid.getWaveInks() : (typeof deps.setWaveInks === 'function' ? deps.setWaveInks(mode) : fluid.setWaveInks(mode))) });

  registerApi({
    proto: protoStats,
    domainGL: () => (disc.domainGLStats ? disc.domainGLStats() : null),
    geoWorker: () => geoWorker.stats(),
    lodStill,
    kagome: () => {
      const print = getPrint();
      return print.kind === 'kagome' && wv.picked ? wv.picked.map((p) => ({ color: p.color, classes: p.classes.map((c) => ({ ...c })) })) : null;
    },
    kagomePile: () => {
      const print = getPrint();
      return print.kind === 'kagome' && wv.pile ? wv.pile.map((g) => ({ color: g.color, over: g.over.slice() })) : null;
    },
    kagomeStatus: () => ({ ...evalKagomeStatus(true) }),
    weave: () => (wv.W ? {
      kind: wv.W.kind,
      lmin: wv.W.lmin,
      loose: wv.loose,
      stale: wv.W.stale,
      classes: (wv.W.classes || []).map((c, k) => ({
        key: c.key,
        len: c.len,
        cut: c.cut,
        half: bandOf(wv.W, k).half,
        color: (wv.memo.shown && wv.memo.shown.get(c.key)) || wv.memo.get(c.key) || null,
        kind: wv.memo.get(c.key) || null,
        through: (wv.memo.fam && wv.memo.fam.get(c.key)) || 0,
        mirror: !!c.mirror,
      })),
      bands: (wv.W.bands || []).length,
    } : null),
    weaveParts: () => {
      if (!wv.W || !wv.last) return null;
      const { lines, pts, wit } = wv.last, seen = new Set(lines.map((l) => l.k)), out = [];
      const colourOf = (c) => (wv.memo.shown && wv.memo.shown.get(c.key)) || wv.memo.get(c.key) || null;
      wv.W.classes.forEach((c, k) => {
        if (!c || c.lost || !seen.has(k)) return;
        const part = wv.loose ? null : partOf(lines, k, pts, wv.nF, wit), side = [];
        if (part && part.sep) for (let f = 0; f < wv.nF; f++) if (part.mask >> f & 1) side.push(f);
        const cross = [];
        wv.W.classes.forEach((d, j) => { if (d && j !== k && !d.lost && seen.has(j) && colourOf(d) === colourOf(c) && crossOf(wv.W, c, d) === true) cross.push(d.key); });
        out.push({ key: c.key, len: c.len, color: colourOf(c), mirror: !!c.mirror, cut: c.cut, sep: part ? part.sep : null, side, cross });
      });
      return { nF: wv.nF, loose: wv.loose, colors: wv.colors.slice(), classes: out };
    },
  });

  const about = getAbout();
  registerApi({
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

  registerApi({
    penTaps: getPenTaps,
    penHover: getPenHover,
    state: () => {
      const m = page.view.m;
      const feats = page.view.feats;
      const print = getPrint();
      const ks = evalKagomeStatus(true);
      const ab = getAbout();
      return {
        sig: sigText(m),
        kind: m.kind,
        chart: activeChart(),
        // (a radial view's own number, and what this surface opens it with: null in any other view)
        chartParam: m.kind === 'H' && isRadialChart(activeChart()) ? { v: radialParam(activeChart()), start: radialStartNow(activeChart()) } : null,
        uhpAngle: page.view.uhpAngle,
        zoom: page.view.patZoom,
        feats: feats.map((x) => x.key),
        cuts: cutsOf(m),
        pieces: piecesOf(m),
        sel: page.choice.sel.map(keyOf),
        moving: page.figure.phases.length > 0 || !!page.hand.glide || !!playCtrl.getPlay() || disc.moving() || (isShown3() && stage.wheeling()),
        playWaits: playCtrl.isWaiting(),                                     // (Play is on and the pattern is out of sight)
        address: fullAddress(),
        printPaused: playCtrl.isPrintPaused(),
        gliding: page.hand.glide ? page.hand.glide.id : null,
        pane: paneBridge.on,
        chainGL: disc.chainGL(),
        print: print.kind,
        subtiling: print.kind === 'quotient' ? subtilingInfo(m) : null,
        // (the Pants layer: the cut shown by its name, the cuts this surface has, the pairs of pants and the filled pieces)
        pants: print.kind === 'pants' ? pantsInfo(m, print.cut) : null,
        surfacePrint: print.surfacePrint || '',
        zipSteps: page.figure.zipSteps,
        guest: typeof deps.getGuest === 'function' ? deps.getGuest() : null,
        unfold: unfoldKey(),
        unfoldWhy: unfoldWhy ? unfoldWhy() : '',
        prints: PRINTS.slice(),
        listed: getListed(),
        kagomeOk: !!ks.ok,
        kagomeReason: ks.reason || null,
        fluidMode: fluid.getMode(),
        jetsLook: fluid.getJetsLook(),
        jetsViscosity: getViscosity(),
        jetsMultiscale: getMultiscale(),
        waveInks: fluid.getWaveInks(),
        printTuning: isPrintTuning(),
        quality: meter.qualityName(),
        meterFit: meter.getMeterFit(),
        fluidActive: fluid.isActive(),
        main: page.layout.mainTab,
        dec: page.layout.decomposing,
        marksOn: marksOn(),
        info: !!(ab && ab.isOpen()),
        infoAt: ab ? ab.token() : '',
        toy: page.layout.toy,
        full: isFull(),
        open: (() => { const c = document.querySelector('#cards .card[data-open="1"]'); return c ? Number(c.dataset.cut) : null; })() ?? page.choice.openCut,
        dark: isDark(),
        settling: isShown2() && !isFluidBare() && disc.namesPending(),
        theta: print.theta.slice(),
        canCut: !$('cut').disabled,
      };
    },
    motion: {
      get: () => ({ ...motionPacer.snapshot(), draws: getFrameDrawCount(), blurredDraws: getBlurredDrawCount(), lastBlur: getLastFrameBlurred() }),
      set: (cfg) => { motionPacer.setConfig(cfg); if (stage.setMotion) stage.setMotion(cfg); page.pane.dirty2 = true; request(); return motionPacer.snapshot(); },
      blurInfo: () => (paneBridge.on && pane && pane.state().glInfo ? pane.state().glInfo : disc.blurInfo()),
      lod: () => ({
        ...protoStats,
        culledTrailing: protoStats.culledTrailing,
        reuseRatio: protoStats.reuseRatio,
        frames: protoStats.frames,
        reusedTiles: protoStats.reusedTiles,
        addedTiles: protoStats.addedTiles,
        evictedTiles: protoStats.evictedTiles,
        fullRebuilds: protoStats.fullRebuilds,
      }),
    },
    latency: meter.latencyApi(),
    sync: meter.syncApi(),
  });

  const reproRunner = createReproRunner({
    skipLog,
    beginMotionReplay: pageFidelity.beginMotionReplay,
    search: INITIAL_SEARCH,
    hash: INITIAL_HASH,
    resetMetrics: () => meter.resetReproMetrics(),
    getFidelity: meter.fidelityApi().get,
    getSync: () => syncStats(),
    getLatency: () => latencyMeter.episodeStats(),
    getPerfSummary: (n) => perf.summary(n),
    getPerfFrames: () => perf.ring(),
    pendingShaders: () => shaderCompile.getState().active ? shaderCompile.whenIdle() : null,
    getView: () => {
      const m = page.view.m;
      return {
        sig: m ? sigText(m) : '',
        print: getPrint().kind,
        chart: activeChart(),
        playing: !!(playCtrl.getPlay() && playCtrl.getPlay().kind === 'go'),
        decomposing: !!page.layout.decomposing,
      };
    },
    setDecompose: (on) => setDecompose(on),
    marksOn,
    setMarks: (on) => setMarks(on, true),
    jetStyle: deps.setJetStyle,
    jetWells: deps.setJetWells,
    tc: text => tcLive() && tcSigOf(page.view.m) ? tc(text).text : null,
    setMain: (tab) => setMain(tab),
    isFull, setFull,
    getMainTab,
    isShown2, isShown3: deps.isShown3,
    surfaceViews: deps.surfaceViews,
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
    setPlay: (on) => goOn(!!on),
    getPatternEl: () => $('c2'),
    // Zip receives gestures on its own canvas. Unfold listens on c3.
    getSurfaceEl: () => getZipView()?.isOpen() ? $('zipc') : $('c3'),
    getCardsEl: () => $('cards'),
    getPlayBtn: () => $('go2'),
  });
  reproRunner.init();

  registerApi({
    fidelity: meter.fidelityApi(),
    skipLog: skipLog.api(),
    repro: reproRunner.api(),
    idleSleep: {
      get: () => idleSleepCtrl?.stats() ?? null,
      pause: () => (idleSleepCtrl ? idleSleepCtrl.pauseNow('api') : false),
      wake: () => (idleSleepCtrl ? idleSleepCtrl.wake('api') : false),
    },
    topline: () => !meter.isToplineOff(),
    setTopline: (on, keep = true) => setTopline(!!on, keep),
    choose: (k) => choose(k),
    setChart,
    setZoom,
    setPrint: (kind, listed = false) => setPrint(kind, !listed),
    // (the Pants layer's cut, by its name: pants-cuts.js. Without a name: the cut shown)
    pantsCut: (name) => (name === undefined ? getPrint().cut : printMenuUI.setPantsCut(name)),
    paintView: () => disc.paintView(),
    setMain,
    setDecompose,
    setInfo,
    setToy: (on) => { page.layout.toyAsked = !!on; setToy(toyDue()); },
    setFull: (on, screen = false) => setFull(on, { screen }),
    setJetsLook: (name) => fluid.setJetsLook(name),
    describe: () => describe(sigOf(page.view.m)),
    setTheme,
    theme: (want) => { if (want === 'dark' || want === 'light') setTheme(want); return isDark() ? 'dark' : 'light'; },
    setMarks: (on) => setMarks(on),
    names: () => disc.names(),
    marks: () => disc.marks(),
    nextView: () => stepView(),
    views: () => viewsUI.viewsApiState(),
    marksShown: () => disc.marksShown(),
    commaStats: () => disc.commaStats(),
    figures: () => {
      const m = page.view.m;
      const print = getPrint();
      const feats = page.view.feats;
      if (!m || !figured(print.kind)) return null;
      ensureGeoFresh();
      const hyp = m.kind === 'H' && !m.st.elementary;
      const meeting = hyp ? discsMeeting(figureDiscs(m, print.size, figureTheta(), 3.6, print.cornerSize)) : [];
      return { print: print.kind, style: styleOf(), colors: feats.map((x) => x.color), kinds: feats.map((x) => x.kind), size: Array.from(print.size), shift: feats.map((_, i) => (isMotif(print.kind) && print.shift[i]) || 0), cornerSize: Array.from(print.cornerSize || []), meeting };
    },
    cut: cutNow,
    join: joinNow,
    show: showCut,
    shot,
    pane: () => (pane && paneBridge.on ? pane.state() : null),
    usePane: (on) => { paneBridge.want = !!on; deps.paneBuild(false, true); page.pane.dirty2 = true; request(); },
    paneApi: () => pane,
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
    play: () => playCtrl.playSummary(),
    playable: (x, y) => {
      const at = disc.toPoint(x, y) || (disc.toRimPoint && disc.toRimPoint(x, y)), h = at ? playable(at.p, disc.unitAt(at.p)) : null;
      return h ? { kind: h.kind, total: h.total, swing: h.swing, d: h.d } : null;
    },
    /** The key of the mark a tap at this place of the pattern's canvas (CSS px) would choose with the scissors on, or null. */
    hit: (x, y) => { const at = disc.toPoint(x, y); return at && at.p && hitKey ? hitKey(at.p, disc.unitAt(at.p)) : null; },
    goOn: (on, until, speed) => goOn(on, until, speed),
    togglePrintPaused: () => playCtrl.togglePrintPaused(),
    setPrintPaused: (on, time) => { playCtrl.setPrintPaused(on, time); deps.address?.(); return playCtrl.isPrintPaused(); },
    /** Reload's list of places (centre-pop.js): open it, put it away, and what it lists and which place a hand is on. */
    centre: { open: () => centreUI.centrePop.open(), close: () => centreUI.centrePop.close(false), state: () => centreUI.centrePop.state() },
    /** The view's card (view-pop.js): open it, put it away, and what it shows. */
    viewCard: { open: () => viewUI.viewPop.open(), close: () => viewUI.viewPop.close(false), state: () => viewUI.viewPop.state() },
    path: { get: () => playCtrl.getPath(), set: (p) => playCtrl.setPath(p), can: () => playCtrl.pathCan(), ticks: () => playCtrl.pathTicks(), open: () => pathPop.open(), close: () => pathPop.close(), state: () => pathPop.state(), link: () => shareLink() },
    goLine: () => {
      const l = goLine();
      return l ? { len: l.len, F: l.F || null, t: l.t || null, axis: l.axis || null, spin: !!l.spin, pan: !!l.pan } : null;
    },
    gone: () => page.view.gone.slice(),
    trip: () => page.view.trip,
    place: () => apply(page.view.gone, ORIGIN),
    paneGap,
    times: getTimes(),
    shaders: () => shaderCompile.getState(),
    waitShaders: () => shaderCompile.whenIdle(),
    coi: () => coiCtrl.getState(),
  });

  attachApi(window, 'orbiflow');
  if (typeof window !== 'undefined') window.fn = window.orbiflow;
}
