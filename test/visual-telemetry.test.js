// Verify the entire wire format with the real meter, logger and collector.
// None of these entries leaves this process.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compactReportForStorage } from '../src/skip-log-format.js';
import { createSkipLogger } from '../src/skip-log.js';
import { hasVisualWarning } from '../src/skip-log-history.js';
import { createSkipMeterAudit } from '../src/skip-meter-audit.js';
import { returnMeasurement } from '../tools/jerk-daily/lib/return-reading.mjs';
import { dailyReport, reportDetector, throughCollector, visit } from './support/visual-report.js';
import { viewportFault } from '../src/viewport-fidelity.js';
import { matchingClips } from '../tools/jerk-daily/lib/notes.mjs';
import { pick } from '../tools/lib/devices.mjs';
import { listed } from '../src/surface-views.js';
import { createJetMotion, PICTURE_BYTES, PICTURE_COUNT } from '../src/jet-motion.js';
import { generatorLineSample, mirrorInk4, transInk4 } from '../src/marks.js';
import { rgbaOverGroundToLin } from '../src/chain-gl-geom.js';
import { parseHexRgb, rgbToLin } from '../src/gl-math.js';

// #371. Replay the old shader inputs even after the renderer is corrected.
// An opaque-ground conversion roughly halved the alpha of the night mirror.
for (const dark of [true, false]) test('generator ink survives a pan through the telemetry pipeline, dark=' + dark, () => {
  const { tracker, tick, logger } = visit({ sig: '*642', zoom: 13.913, printPaused: true });
  const ground = parseHexRgb(dark ? '#000000' : '#f3faf8'), ink = mirrorInk4(dark, true);
  const sample = (color, linear) => generatorLineSample('mirror', color, dark, linear, 600, 500, -10, 10, 480, 10);
  const sharp = sample(ink, false), faded = sample(rgbaOverGroundToLin(ink, ground, rgbToLin(ground)), true);
  const observe = (line, path) => tracker.observeGeneratorLine(tick(), line, path, '*642', 'jets', 'disc');
  try {
    observe(sharp, 'sharp');
    tracker.suppress(350, { keepGeneratorLine: true });
    observe(faded, 'exposed');
    observe(sharp, 'sharp');
    assert.equal(tracker.pops(), 1, 'blink and immediate return count once');
    const ep = logger.flush('burst');
    assert.equal(ep.pops, 1);
    const full = throughCollector(ep), compact = throughCollector(ep, true);
    for (const e of [full.popEvents[0], full.anomalies[0], compact.anomalies[0]]) {
      assert.equal(e.kind, 'generator-brightness-pop');
      assert.equal(e.source, 'generators');
      assert.equal(e.renderPathFrom, 'sharp');
      assert.equal(e.renderPathTo, 'exposed');
      assert.equal(e.direction, dark ? 'drop' : 'restore');
      assert.equal(e.px, 480);
    }
    assert.ok(Math.abs(full.popEvents[0].dInk) > 0.1);
    assert.equal(logger.flush('burst'), null);
  } finally { logger.close(); }
});

// n-1223-125114. Episode 39637 told of 104 frames with the marks exposed that nobody could see: they lay under the
// Clocks' own canvas (src/page-copies.js says so now).
test('marks that lay under the print\'s own canvas reach the report as hidden frames and as a pop each way', () => {
  const seen = visit({ sig: '*332', kind: 'S', print: 'clocks' }, { getGhostWindowMax: (since, opts) => seen.tracker.ghostWindowMax(since, opts) });
  const { tracker, tick, logger, sync } = seen;
  const frame = (drawn, stepPx) => {
    const t = tick();
    sync.frame('pattern', t);
    tracker.observeGeneratorLine(t, null, drawn, '*332', 'clocks', 'globe');
    tracker.sampleGhosting({ stepPx, dtMs: 1000 / 60, drawHz: 60, screenHz: 60, blurActive: stepPx > 0, blurTaps: 24, blurSteps: 1, generatorDraw: drawn, t });
  };
  try {
    frame('sharp', 0);
    tick(4000);                                                                // (it stands: the page draws nothing)
    for (let i = 0; i < 30; i++) frame('hidden', 12);
    frame('sharp', 0);
    assert.equal(tracker.pops(), 2);
    const ep = logger.flush('burst');
    for (const e of [ep, throughCollector(ep), throughCollector(ep, true)]) {
      assert.deepEqual(e.generatorMarks, { samples: 32, drawn: 2, empty: 0, sharp: 0, exposed: 0, ghostFrames: 0, hidden: 30 });
      assert.equal(e.pops, 2);
    }
    assert.deepEqual(throughCollector(ep).popEvents.map((e) => [e.kind, e.direction, e.renderPathFrom, e.renderPathTo]),
      [['generator-brightness-pop', 'drop', 'sharp', 'hidden'], ['generator-brightness-pop', 'restore', 'hidden', 'sharp']]);
    assert.equal(hasVisualWarning({ ...ep, pops: 0, anomalies: [] }), true, 'hidden frames alone are a warning of the picture');
  } finally { logger.close(); }
});

test('generator meter ignores motion, theme changes, subpixel or clipped marks, empty draws and resets', () => {
  const { tracker, logger, tick } = visit();
  const see = (line, path = 'sharp', model = 'o') => tracker.observeGeneratorLine(tick(), line, path, model, 'jets', 'plane');
  const sample = (ax, bx) => generatorLineSample('translation', transInk4(true, true), true, false, 500, 400, ax, 100, bx, 100);
  const bright = sample(50, 450), dim = { ...bright, ink: 0.1 };
  try {
    assert.equal(sample(-40, -10), null);
    assert.equal(sample(-40, 10), null);
    assert.equal(sample(253, 253.1), null);
    see(bright);
    see(sample(-60, 250), 'exposed');
    see(null);
    see(dim);
    see({ ...bright, dark: false });
    see(dim);
    tracker.reset();
    see(bright);
    tracker.suppress(350);
    see(dim);
    see(bright, 'sharp', 'other');
    for (let i = 0; i <= 10; i++) see({ ...bright, ink: 0.5 - i * 0.04 });
    assert.equal(tracker.pops(), 0);
    see(bright);
    assert.equal(tracker.pops(), 1, 'an abrupt change can occur within the same painter');
  } finally { logger.close(); }
});

test('an earlier counter update seals once with zero to nine new draws, including before a view change', () => {
  for (const frames of [0, 1, 9, 10]) for (const switchView of [false, true]) {
    const audit = createSkipMeterAudit(() => 'on');
    const st = { frames: 10, skips: 0, events: [] };
    let time = 100;
    const { logger, change, tick } = visit({}, { getSync: () => st, resetSkipMeterWindow: audit.resetWindow,
      getSkipMeter: () => audit.snapshot(st.skips, time) });
    try {
      audit.submitted(0, 90);
      audit.changed(0, ++st.skips, time);
      time += 50; tick(50);
      const first = logger.flush('periodic');
      assert.equal(first.diagnostics.skipMeter.pendingMs, 50);
      const frozen = JSON.stringify(first);
      assert.equal(logger.flush('periodic'), null, 'a pending wait alone must not create another report');
      time += 100; tick(100);
      st.frames += frames;
      audit.submitted(1, time);
      if (switchView) change();
      else logger.flush('idle');
      const list = logger.list();
      assert.equal(list.length, 2, frames + ' draws, switch=' + switchView);
      const receipt = list.find(e => e !== first && e.skips === 0);
      assert.equal(receipt.chart, 'disc');
      assert.equal(receipt.frames, frames);
      assert.equal(receipt.diagnostics.skipMeter.carriedWaitMs, 150);
      assert.deepEqual(throughCollector(receipt).diagnostics.skipMeter, { mode: 'on', account: 1, canvas: 1,
        writes: 0, carriedWaitMs: 150 });
      assert.equal(JSON.stringify(first), frozen);
      assert.equal(logger.flush('periodic'), null);
    } finally { logger.close(); }
  }
});

test('a delayed counter submission schedules a final report even at rest', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const audit = createSkipMeterAudit(() => 'on');
  const st = { frames: 30, skips: 0 };
  const { logger, sent, tick } = visit({}, { getSync: () => st, resetSkipMeterWindow: audit.resetWindow,
    getSkipMeter: () => audit.snapshot(st.skips, 150) });
  try {
    audit.changed(0, ++st.skips, 100);
    logger.flush('periodic');
    if (audit.submitted(1, 250)) logger.onSkipMeterSubmitted();
    tick(1200); t.mock.timers.tick(1200);
    assert.equal(sent.length, 2);
    assert.equal(sent[1].diagnostics.skipMeter.carriedWaitMs, 150);
    t.mock.timers.tick(60000);
    assert.equal(sent.length, 2);
  } finally { logger.close(); }
});

test('a counter wait cannot cross a tab, visibility, replay, reset or real view boundary', () => {
  for (const end of ['tab', 'hidden', 'pagehide', 'idle-sleep', 'reset', 'chart', 'pause', 'replay']) {
    const audit = createSkipMeterAudit(() => 'on');
    const st = { frames: 10, skips: 0 };
    const { logger, change } = visit({}, { getSync: () => st, resetSkipMeterWindow: audit.resetWindow,
      getSkipMeter: () => audit.snapshot(st.skips, 150) });
    try {
      audit.submitted(0, 90);
      audit.changed(0, ++st.skips, 100);
      logger.flush('periodic');
      if (end === 'chart') change();
      else if (end === 'tab') logger.onViewChange('tab');
      else if (end === 'pause') logger.setPaused(true);
      else if (end === 'replay') logger.beginReplay();
      else if (end === 'reset') logger.onSyncReset();
      else logger.flush(end);
      audit.submitted(1, 250);
      assert.deepEqual(audit.snapshot(1, 260), { mode: 'on', account: 1, canvas: 1, writes: 0 }, end);
    } finally { logger.close(); }
  }
});

test('skip units around the first Play start survive both recording caps and stop at the seal', () => {
  for (const busy of [false, true]) {
    const sync = { frames: 0, skips: 0, events: [] };
    const { logger, tick } = visit({}, { getSync: () => sync });
    try {
      tick(60);
      if (busy) for (let i = 0; i < 48; i++) logger.recordEvent('zoom', { from: 1, to: 2 });
      tick(40);
      logger.recordEvent('play', { to: 'on' });
      tick(100);
      logger.recordEvent('play', { to: 'off' });
      tick(35);
      logger.recordEvent('play', { to: 'on' });
      tick(200);
      sync.frames = 26;
      // One group reported late has an earlier frame timestamp. A tie
      // belongs on the Play side. Zero charges do not increase either count.
      sync.events = [...Array.from({ length: 12 }, (_, i) => ({ at: 1100 + i, n: 1 })),
        { at: 1797272834000 + 1099, n: 2 }, { at: 1090, n: 1 }, { n: 0 }].map((e, i) => ({ ...e, id: i + 1 }));
      sync.skips = 15;
      const ep = logger.flush('manual');
      assert.equal(ep.skipEvents.length, 12);
      assert.equal(ep.trace.some(e => e.op === 'play'), !busy);
      const boundary = { atMs: 100, before: 3, total: 15 };
      assert.deepEqual(ep.diagnostics.playBoundary, boundary);
      assert.deepEqual(throughCollector(ep).diagnostics.playBoundary, boundary);
      tick(150);
      sync.frames += 9;
      sync.skips++;
      sync.events.push({ id: 16, at: 1500, n: 1 });
      assert.equal(logger.flush('manual').diagnostics.playBoundary, undefined);
    } finally { logger.close(); }
  }
});

test('incomplete skip accounting cannot manufacture a split from fewer or clamped timestamps', () => {
  for (const bad of [{ at: undefined }, { at: 999 }, { at: 1600 }, { n: 1 }, { n: undefined }, { n: -1 }]) {
    const sync = { frames: 0, skips: 0, events: [] };
    const { logger, tick } = visit({}, { getSync: () => sync });
    try {
      tick(100); logger.recordEvent('play', { to: 'on' }); tick(250);
      Object.assign(sync, { frames: 20, skips: 2, events: [{ at: 1070, n: 2, ...bad }] });
      const ep = logger.flush('manual');
      assert.deepEqual(throughCollector(ep).diagnostics.playBoundary, { atMs: 100, total: 2, before: null });
    } finally { logger.close(); }
  }
});

test('settled cut observations retain one whole sample, including warnings, then reset on seal', () => {
  const { tracker, logger, tick } = visit({ mode: 'surface', decomposing: true });
  const smooth = { checked: 3, handleEnds: 2, jagged: 0, jaggedEnds: 0, maxPx: 0, selection: '01' };
  const teeth = { checked: 1, handleEnds: 1, jagged: 1, jaggedEnds: 1, maxPx: 0.37, selection: 'aA' };
  try {
    for (const samples of [[smooth], [teeth, smooth], [smooth, teeth], []]) {
      for (const sample of samples) { tick(250); tracker.observeCutBands(sample); }
      tick(150);
      const ep = throughCollector(logger.flush('marker'));
      assert.deepEqual(ep.diagnostics.cutBands, samples.includes(teeth) ? teeth : samples[0]);
    }
    tick(120);
    tracker.observeCutBands(smooth);
    const still = logger.flush('idle');
    assert.equal(still?.frames, 0);
    assert.deepEqual(throughCollector(still).diagnostics.cutBands, smooth);
    assert.equal(logger.flush('idle'), null);
  } finally { logger.close(); }
});

test('flush takes the submitted counter before starting the next measurement window', () => {
  const before = { mode: 'on', account: 12, canvas: 10, pendingMs: 57, writes: 1, maxWaitMs: 3 };
  const after = { mode: 'on', account: 12, canvas: 12, writes: 0 };
  let meter;
  const { logger, tick } = visit({}, {
    getMarkFace: () => '60 fps · 12 skips', getSkipMeter: () => meter,
    resetSkipMeterWindow: () => { meter = after; },
  });
  try {
    for (const expected of [before, after]) {
      if (expected === before) meter = before;
      tick(500);
      logger.recordEvent('zoom', { from: 1, to: 1.5 });
      const report = throughCollector(logger.flush('manual'));
      assert.deepEqual(report.diagnostics.skipMeter, expected);
      assert.match(report.markFace, /12 skips/);
    }
  } finally { logger.close(); }
});

test('the two selected ends survive ingest even when their address is a leading-zero pair', () => {
  const { logger, tick } = visit({ decomposing: true });
  for (const [cutId, to] of [['0', 's=0'], ['1', 's=01'], ['clear', 's=']]) {
    tick(); logger.recordEvent('cut-select', { cutId, to });
  }
  const ep = throughCollector(logger.flush('cut-select'));
  assert.deepEqual(ep.trace.map(t => [t.op, t.cutId, t.to]), [
    ['cut-select', '0', 's=0'], ['cut-select', '1', 's=01'], ['cut-select', 'clear', 's='],
  ]);
});

test('copy changes keep size and direction, and failed alignment is a coverage gap only', () => {
  for (const print of ['scrolls', 'clocks']) {
    const { logger, tracker, tick } = visit({ print });
    const change = { abrupt: true, source: print, copies: 3, gained: 0, lost: 3, px: 12.625 };
    tracker.noteCopyCheck(false, true);
    tracker.noteCopyCheck(true, false);
    tracker.noteCopyCheck(true, true);
    tracker.noteTransition(print + '-copies', { ...change, t: tick() });
    tracker.suppress(60);
    tracker.noteTransition(print + '-copies', { ...change, gained: 3, lost: 0, t: tick() });
    const ep = throughCollector(logger.flush('copies'));
    assert.deepEqual([ep.pops, ep.diagnostics.copyChecks, ep.diagnostics.unalignedChecks, ep.diagnostics.visibleCopyChecks], [1, 3, 1, 1]);
    const fields = p => [p.kind, p.px, p.copies, p.gained, p.lost];
    assert.deepEqual(fields(ep.popEvents[0]), [print + '-copies', 12.625, 3, 0, 3]);
    assert.deepEqual(fields(ep.nearMissPops[0]), [print + '-copies', 12.625, 3, 3, 0]);
    tracker.recordAnomaly('shown-freeze', { t: tick(2000) });
    const fresh = throughCollector(logger.flush('later'));
    assert.equal(fresh.pops, 0);
    assert.equal(fresh.diagnostics.copyChecks, 0);
    assert.equal(fresh.diagnostics.visibleCopyChecks, 0);
    tracker.noteLayoutCheck(0);
    tracker.noteLayoutCheck(21);
    tracker.recordAnomaly('shown-freeze', { t: tick(2000) });
    const d = throughCollector(logger.flush('cached')).diagnostics;
    assert.deepEqual([d.copyChecks, d.unalignedChecks, d.layoutChecks, d.figureChecks], [0, 0, 2, 21]);
  }
});

test('a switch seals the old drawing, including its signed measurements and replay address', () => {
  for (const { id } of listed()) {
    const view = { surfaceView: id, mode: 'surface', url: '#k=x&tab=surface&sv=' + id };
    const v = visit(view);
    try {
      const fields = { dL: -0.4, dHF: -0.188, dFine: -0.128, dInk: -0.2, dOpp: -0.1,
        blkColorDelta: 0.225, dOuterRimC: -0.354, d2Fine: -0.007 };
      v.tracker.noteTransition('rim-intensity-pop', { abrupt: true, t: v.tick(), ...fields });
      view.surfaceView = 'figure';
      view.url = '#k=x&tab=surface';
      v.logger.onViewChange('surface-view');
      v.logger.recordEvent('surface-view', { to: 'figure' });
      v.logger.onViewChange('surface-view'); // the first draw acknowledges the same switch
      v.tracker.recordAnomaly('surface-faceting', { t: v.tick(), handleErrorPx: 3 });
      const second = throughCollector(v.logger.flush('manual'));
      const entries = v.logger.api().list();
      assert.equal(entries.length, 2);
      const sealed = entries.find(e => e.reason === 'surface-view');
      assert.deepEqual([sealed.maxPopDL, sealed.maxPopDHF, sealed.maxPopDFine], [0.4, 0.188, 0.128]);
      const first = throughCollector(sealed);
      assert.equal(first.surfaceView, id);
      assert.equal(first.startUrlHash, 'k=x&tab=surface&sv=' + id);
      assert.equal(first.urlHash, first.startUrlHash);
      assert.equal(first.pops, 1);
      for (const [k, value] of Object.entries(fields)) assert.equal(first.popEvents[0][k], value, k);
      assert.equal(second.surfaceView, 'figure');
      assert.equal(second.diagnostics.prevView.surfaceView, id);
      assert.equal(second.startUrlHash, 'k=x&tab=surface');
      assert.deepEqual(second.trace.filter(e => e.op === 'surface-view').map(e => e.to), ['figure']);
      assert.equal(second.pops, 0);
      assert.equal(second.anomalies[0].kind, 'surface-faceting');
    } finally { v.logger.close(); }
  }
});

test('Cut, Zip and Unfold keep the chosen tile in the address but put the figure in front', () => {
  // A guest may cover the canvas completely. Leaving Cut can deliver
  // onMotionEnd with the new UI before the next draw (M1 Safari).
  const home = '#k=x&tab=surface&sv=roman';
  for (const guest of ['dec=1', 'zip=0', 'unf=0']) {
    const stage = guest.startsWith('zip') ? 'zip' : guest.startsWith('unf') ? 'unfold' : 'surface';
    const view = { surfaceView: 'roman', mode: 'surface', url: home };
    const v = visit(view);
    try {
      for (const enter of [true, false]) {
        const previous = view.url;
        v.tracker.injectPop({ t: v.tick(), kind: 'rim-intensity-pop', dInk: -0.075 });
        Object.assign(view, { url: enter ? home + '&' + guest : home, surfaceView: enter ? 'figure' : 'roman',
          mode: enter ? stage : 'surface', decomposing: enter && guest === 'dec=1' });
        v.logger.onMotionEnd();
        v.logger.onAddressChange(previous);
        const prior = throughCollector(v.logger.list().at(-1));
        assert.equal(prior.surfaceView, enter ? 'roman' : 'figure');
        assert.equal(prior.startUrlHash, previous.slice(1));
        assert.equal(prior.urlHash, previous.slice(1));
        assert.equal(prior.popEvents[0].dInk, -0.075);
        const after = throughCollector(v.logger.recordMarker());
        assert.equal(after.surfaceView, view.surfaceView);
        assert.equal(after.startUrlHash, view.url.slice(1));
        assert.equal(after.mode, view.mode);
        assert.equal(after.pops, 0);
      }
    } finally { v.logger.close(); }
  }
});

test('outgoing pane and viewport survive incoming controls, a cached device and a delayed address', () => {
  const previous = globalThis.window;
  const resize = device => {
    const { viewport: { width, height }, dpr } = pick(device)[0];
    globalThis.window = { innerWidth: width, innerHeight: height, devicePixelRatio: dpr };
    return [width + 'x' + height, dpr];
  };
  const view = { print: 'scrolls', mode: 'full', decomposing: true, url: '#k=oooo&print=scrolls' };
  let pane = 'pattern';
  const first = resize('ipad-chrome');
  const { logger, tracker, tick } = visit(view, { getVisiblePanes: () => pane,
    getUiState: () => ({ mainTab: pane, full: true }) });
  try {
    logger.recordMarker(); // populate the device cache
    // The hidden renderer may be the one that submits this frame.
    logger.noteFrameRendered(null, { pane: 'surface' });
    tracker.injectPop({ t: tick(), kind: 'local-figure-pop' });
    const next = resize('pixel-10');
    pane = 'surface';
    view.surfaceView = 'figure';
    logger.onMotionEnd();
    logger.onViewChange('tab');
    const outgoing = logger.list().at(-1);
    assert.equal(outgoing.diagnostics.ui.mainTab, 'surface');
    assert.equal(outgoing.diagnostics.visiblePanes, 'pattern');
    const incoming = logger.recordMarker();
    for (const compact of [false, true]) {
      const a = throughCollector(outgoing, compact), b = throughCollector(incoming, compact);
      assert.deepEqual([a.visiblePanes, a.vp, a.dpr], ['pattern', ...first]);
      assert.deepEqual([b.visiblePanes, b.vp, b.dpr], ['surface', ...next]);
      if (!compact) assert.equal(b.diagnostics.prevView.visiblePanes, 'pattern');
    }
  } finally {
    logger.close();
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  }
});

test('a changed pane stays mixed until the window closes, including a switch back and a quiet rebase', () => {
  let panes = 'both';
  const { logger, tick } = visit({ print: 'scrolls' }, { getVisiblePanes: () => panes });
  try {
    const draw = value => { panes = value; logger.noteFrameRendered(null, { pane: 'pattern' }); };
    draw('both'); draw('pattern'); draw('both');
    assert.equal(logger.flush('periodic'), null);
    assert.equal(logger.flush('marker').diagnostics.visiblePanes, 'mixed');
    for (const value of ['both', 'pattern', 'surface', 'covered', 'unknown', 'invalid']) {
      draw(value);
      assert.equal(logger.flush('marker').diagnostics.visiblePanes, value === 'invalid' ? 'unknown' : value);
    }
    draw('surface');
    tick(61000);
    draw('pattern');
    assert.equal(logger.flush('marker').diagnostics.visiblePanes, 'pattern');
  } finally { logger.close(); }
});

test('a delayed tab address belongs to its own view and eye movement does not split it', () => {
  const addr = '#k=x&sv=roman', view = { url: addr, mode: 'pattern' };
  const v = visit(view);
  try {
    v.tracker.injectPop({ t: v.tick() });
    view.surfaceView = 'roman';
    view.mode = 'surface';
    v.logger.onViewChange('tab');
    view.url += '&tab=surface';
    v.logger.onAddressChange(addr);
    const start = view.url;
    v.tracker.injectPop({ t: v.tick() });
    view.url += '&eye=0.20_0.30';
    v.logger.onAddressChange(start);
    const ep = v.logger.recordMarker();
    assert.equal(v.logger.list().length, 2);
    assert.equal(ep.startUrlHash, start);
    assert.equal(ep.url, view.url);
    assert.equal(ep.pops, 1);
  } finally { v.logger.close(); }
});

test('the first fault survives more than one ring of a different kind, even across multiple seals', () => {
  const { tracker, logger, tick } = visit();
  for (const reset of [false, false, true]) {
    if (reset) tracker.reset();
    const edge = reset ? 'left' : 'right';
    tracker.noteViewportFault({ t: tick(2000), pane: 'surface', edge, offsetPx: 35 });
    for (let i = 0; i < 45; ++i) {
      tracker.recordAnomaly('moderate-ghosting', { t: tick(40), cooldownMs: 0 });
      tracker.noteTransition('scrolls-copies', { t: tick(1), abrupt: true, copies: 3 });
    }
    const report = logger.flush('burst');
    assert.equal(report.anomalyCount, 46);
    assert.equal(report.fidelity.anomalyCount, 46);
    assert.equal(report.pops, 46);
    const ep = throughCollector(report);
    assert.equal(ep.anomalyCount, 46);
    for (const list of [ep.anomalies, ep.popEvents]) {
      assert.equal(list.length, 16);
      assert.equal(list[0].kind, 'viewport-clip');
      assert.equal(list[0].edge, edge);
      assert.equal(list.filter(a => a.kind === 'viewport-clip').length, 1);
    }
    assert.equal(logger.flush('burst'), null);
    tracker.recordAnomaly('shown-freeze', { t: tick(2000) });
    const clean = logger.flush('burst');
    assert.equal(clean.anomalyCount, 1);
    assert.equal(clean.pops, 0);
    assert.deepEqual(clean.anomalies.map(e => e.kind), ['shown-freeze']);
  }
  logger.close();
});

test('viewport fits are per episode on all prints and same-time pane faults survive both histories', () => {
  for (const print of ['jets', 'scrolls']) {
    const { tracker, logger, tick } = visit({ print });
    try {
      tracker.noteViewportFit('pattern');
      tracker.noteViewportFit('pattern');
      tick(500);
      logger.recordEvent('zoom', { from: 1, to: 1.5 });
      const first = throughCollector(logger.flush('manual'));
      assert.equal(first.diagnostics.patternViewportFits, 2);
      assert.equal(first.diagnostics.surfaceViewportFits, 0);
      tracker.noteViewportFit('surface');
      const t = tick(1000);
      const faults = [
        { pane: 'pattern', edge: 'bottom', direction: 'overflow', topPx: -52, bottomPx: 52, offsetPx: 52 },
        { pane: 'surface', edge: 'bottom', direction: 'gap', bottomPx: -44, offsetPx: 44 },
      ];
      for (const fault of faults) tracker.noteViewportFault({ t, source: 'stage', ...fault });
      const ep = throughCollector(logger.flush('manual'));
      assert.equal(ep.diagnostics.patternViewportFits, 0);
      assert.equal(ep.diagnostics.surfaceViewportFits, 1);
      assert.equal(ep.pops, 2);
      for (const list of [ep.anomalies, ep.popEvents]) {
        assert.equal(list.length, 2);
        assert.equal(list[0].tRelMs, list[1].tRelMs);
        for (const [i, fault] of faults.entries()) {
          for (const [key, value] of Object.entries(fault)) assert.equal(list[i][key], value, key);
        }
      }
    } finally { logger.close(); }
  }
});

test('rare panes, edges and motion sources survive both sampling limits independently', () => {
  const { tracker, logger, tick } = visit();
  const rare = [{kind: 'pan-drift', source: 'wheel'}, {kind: 'pan-drift', source: 'drag'},
    {kind: 'viewport-clip', pane: 'pattern', edge: 'right'}, {kind: 'viewport-clip', pane: 'pattern', edge: 'top'},
    {kind: 'viewport-clip', pane: 'surface', edge: 'top'}, {kind: 'motion-cadence-jerk', mode: 'coast'},
    {kind: 'motion-cadence-jerk', mode: 'slide'}];
  const record = ({kind, ...fields}) => tracker.recordAnomaly(kind, { t: tick(15), cooldownMs: 0, ...fields });
  for (let i = 0; i < 40; i++) record({kind:'moderate-ghosting'});
  rare.forEach(record);
  for (let i = 0; i < 40; i++) record({kind:'moderate-ghosting'});
  const ep = throughCollector(logger.flush('burst'), true);
  assert.equal(ep.anomalyCount, 87);
  for (const expected of rare) assert.ok(ep.anomalies.some(a => Object.keys(expected).every(k => a[k] === expected[k])));
  logger.close();
});

test('cooldowns and bounded samples distinguish successive motion modes and input devices', () => {
  const { tracker, logger, tick } = visit();
  try {
    const cases = [['visual-stall', 'mode', 'play', 'coast'], ['pan-drift', 'source', 'wheel', 'drag'],
      ['motion-cadence-jerk', 'mode', 'slide', 'turn']];
    for (const [kind, field, a, b] of cases) {
      for (const value of [a, b, a]) tracker.recordAnomaly(kind, { t: tick(10), [field]: value });
    }
    for (let i = 0; i < 50; i++) tracker.recordAnomaly('moderate-ghosting', { t: tick(10), cooldownMs: 0 });
    const ep = throughCollector(logger.flush('burst'), true);
    assert.equal(ep.anomalyCount, 56);
    for (const [kind, field, a, b] of cases) {
      assert.deepEqual(ep.anomalies.filter(e => e.kind === kind).map(e => e[field]), [a, b]);
    }
  } finally { logger.close(); }
});

test('a settled alert on a previous view cannot suppress the next view or repeat within the same view', () => {
  const { tracker, logger, tick, change } = visit();
  try {
    const kinds = ['cut-band-jagged', 'surface-faceting', 'disc-rim-gap', 'viewport-clip', 'surface-alias-risk'];
    const measure = () => kinds.forEach(kind => tracker.recordAnomaly(kind, { t: tick(5), cooldownMs: 2000 }));
    measure();
    change();
    tracker.resetMetrics();
    measure();
    measure();
    const ep = throughCollector(logger.flush('burst'));
    assert.equal(ep.chart, 'uhp');
    assert.deepEqual(ep.anomalies.map(e => e.kind), kinds);
  } finally { logger.close(); }
});

test('a single blank sample survives a zero-frame switch or hide without confirming a blank screen', () => {
  for (const reason of ['hidden', 'pagehide', 'chart']) {
    const { tracker, logger, tick, change, sent } = visit();
    tracker.sampleCanvasPixels(new Uint8Array(64 * 64 * 4), 64, 64, { t: tick() });
    assert.equal(tracker.get().blankFrames, 1);
    if (reason === 'chart') change();
    else logger.flush(reason);
    const record = sent.at(-1)?.episodes?.at(-1) ?? sent.at(-1);
    assert.equal(record?.chart, 'disc');
    const ep = throughCollector(record);
    assert.equal(ep.blankFrames, 1);
    assert.equal(ep.fidelity.blankProbes, 1);
    assert.equal(ep.anomalyCount, 0);
    assert.equal(logger.flush('burst'), null);
    logger.close();
  }
});

test('an earlier low resolution peak cannot leak into a later sharp window', () => {
  const { tracker, logger, tick } = visit();
  for (const peak of [4, 1, 2.5, 1]) {
    tracker.sampleMetrics({ ppt: 1, worstPpt: peak, t: tick() });
    tracker.sampleMetrics({ ppt: 1, worstPpt: 1, t: tick() });
    const ep = logger.flush('marker');
    assert.equal(ep.fidWorstPpt, peak);
    assert.equal(ep.fidelity.worstPpt, peak);
    assert.equal(tracker.get().worstPpt, 4, 'top bar keeps its original reset lifetime');
  }
  logger.close();
});

test('concurrent clips on different edges have independent cooldowns', () => {
  const { tracker, logger } = visit();
  for (const [pane, edge] of [['pattern','top'], ['surface','top'], ['surface','left'], ['surface','top']]) {
    tracker.noteViewportFault({ pane, edge, offsetPx: 8 });
  }
  const ep = throughCollector(logger.flush('burst'));
  assert.deepEqual(ep.anomalies.map(e => e.pane + '/' + e.edge), ['pattern/top', 'surface/top', 'surface/left']);
  assert.equal(ep.pops, 3);
  logger.close();
});

test('a resting viewport and an interior figure change reach full and compact collector reads', () => {
  const { tracker, logger, tick } = visit();
  tick(500);
  tracker.noteViewportFault({ pane: 'surface', source: 'canvas', edge: 'bottom', offsetPx: 52, viewportH: 894, score: 52, thresh: 3, ignored: 'discard' });
  const clip = logger.flush('burst');
  assert.equal(clip.frames, 0);
  tick(600);
  tracker.noteLocalFigurePop({ source: 'scrolls', channel: 'layout', lost: 10, gained: 21, px: 41.6, score: 41.6, thresh: 12 });
  const pop = logger.flush('burst');
  for (const [entry, fields] of [[clip, { kind: 'viewport-clip', pane: 'surface', edge: 'bottom', offsetPx: 52, viewportH: 894 }],
    [pop, { kind: 'local-figure-pop', source: 'scrolls', channel: 'layout', lost: 10, gained: 21, px: 41.6 }]]) {
    assert.equal(entry.pops, 1);
    const full = throughCollector(entry), compact = throughCollector(entry, true);
    for (const sample of [full.popEvents[0], full.anomalies[0], compact.anomalies[0]]) {
      for (const [key, value] of Object.entries(fields)) assert.equal(sample[key], value, key);
      assert.equal(sample.ignored, undefined);
    }
  }
  logger.close();
});

test('new anomaly survives a full ring, a burst of another kind and an immediate chart switch', () => {
  const { tracker, logger, tick, change, sent } = visit();
  for (let i = 0; i < 24; i++) tracker.recordAnomaly('moderate-ghosting', { t: tick(50), cooldownMs: 0 });
  const prior = logger.flush('burst');
  assert.equal(prior.anomalies.length, 16);
  tracker.recordAnomaly('shown-freeze', { t: tick(), dtMs: 700 });
  const next = logger.flush('burst');
  assert.equal(throughCollector(next, true).anomalies[0].dtMs, 700);
  assert.equal(logger.flush('burst'), null);
  for (let i = 0; i < 18; i++) tracker.recordAnomaly('moderate-ghosting', { t: tick(50), cooldownMs: 0 });
  tracker.recordAnomaly('visual-stall', { t: tick(), mode: 'play', durationMs: 67 });
  change();
  const last = sent.at(-1)?.episodes?.at(-1) || sent.at(-1);
  assert.equal(last.chart, 'disc');
  assert.equal(last.anomalies.at(-1).kind, 'visual-stall');
  assert.equal(logger.flush('burst'), null);
  logger.close();
});

function play(steps, {hz = 60, div = 1, ...opts} = {}) {
  const v = visit();
  const dtMs = 1000 * div / hz;
  for (const stepPx of steps) {
    const t = v.tick(dtMs), moving = stepPx > 0;
    v.sync.frame('pattern', t, hz, div);
    const { jerk, stall } = v.tracker.sampleDragCadence({ playing: true, moving, stepPx, dtMs, t, ...opts });
    v.sync.noteDragFrame(t, { moving, drew: true, jerk, stall, stepPx });
  }
  const entry = v.logger.flush('burst');
  v.logger.close();
  return throughCollector(entry);
}

test('a reversal leaves its cause on the history, and is no pop: it reads no picture', () => {
  for (const spin of [true, false]) {
    const v = visit();
    try {
      for (const step of [...Array(16).fill(2), -2]) {
        v.tracker.sampleDragCadence({ t: v.tick(), playing: true, moving: true,
          stepPx: Math.abs(step), ...(spin ? { turnPx: step } : { dxPx: step }) });
      }
      const ep = throughCollector(v.logger.flush('manual'));
      assert.equal(ep.anomalies[0].kind, 'motion-cadence-jerk');
      assert.equal(ep.anomalies[0].headingJump, true);
      assert.equal(ep.anomalies[0].prevStepPx, 2);
      assert.equal(ep.pops, 0);
    } finally { v.logger.close(); }
  }
});

test('steady Play at small steps counts recovered steps on 60 Hz and divided 120 Hz, even while Jets draws', () => {
  for (const [hz, div] of [[60,1], [120,2]]) for (const step of [1.35, 2, 3, 6]) for (const held of [1,2,3]) {
    const result = play([...Array(14).fill(step), ...Array(held).fill(0), step * (held + 1)], {hz, div});
    assert.equal(result.skips, held, [hz, div, step, held].join('/'));
    assert.equal(result.anomalies.filter(a => a.kind === 'motion-cadence-jerk').length, 1);
    assert.equal(result.pops, 0, 'the picture stood, and then went as far as it had to: that is a skip, not a pop');
  }
});

test('one sustained Play hold is visible even with no catch-up, without inventing screen skips', () => {
  const steady = Array(14).fill(1.35), freeze = Array(42).fill(0);
  const result = play([...steady, ...freeze]);
  assert.equal(result.skips, 0);
  assert.equal(result.anomalies.length, 1);
  const [event] = result.anomalies;
  assert.equal(event.kind, 'visual-stall');
  assert.equal(event.mode, 'play');
  assert.equal(event.heldFrames, 4);
  assert.equal(event.durationMs, 67);
  for (const opts of [{drew:false}, {sliding:true}, {holding:true}, {coasting:true}, {playing:false}]) {
    assert.ok(!play([...steady, ...freeze], opts).anomalies.some(a => a.kind === 'visual-stall'));
  }
  for (const steps of [steady, freeze, [...Array(14).fill(0.4), ...freeze], [...steady, 0, 0, 0]]) {
    assert.ok(!play(steps).anomalies.some(a => a.kind === 'visual-stall'));
  }
});

test('a visibility return is counted once when a frame has no writable session storage', () => {
  const doc = globalThis.document;
  const page = new EventTarget();
  const blocked = () => { throw Error('no storage'); };
  let clock = 2000;
  const events = [];
  globalThis.document = page;
  let logger;
  try {
    logger = createSkipLogger({
      storage: null, sessionStorage: { getItem: blocked, setItem: blocked, removeItem: blocked },
      getSync: () => ({ frames: 0, skips: 0 }), getView: () => ({ sig: '332', print: 'jets', chart: 'stereo' }),
      now: () => clock, perfNow: () => clock, send: () => {}, onTabReturn: event => events.push(event),
    });
    logger.onViewChange('init');
    function change(state) {
      page.visibilityState = state;
      page.hidden = state === 'hidden';
      page.dispatchEvent(new Event('visibilitychange'));
    }
    change('visible');
    change('hidden');
    clock += 6714;
    change('visible');
    change('visible');
    change('hidden');
    clock += 31_000;
    change('visible');
    assert.deepEqual(events.map(e => [e.kind, e.hiddenMs, e.prevSig]), [['tab-return',6714,'332']]);
  } finally {
    logger?.close();
    if (doc === undefined) delete globalThis.document;
    else globalThis.document = doc;
  }
});

test('a sharp Surface retains its independent geometry measurement in the collector', () => {
  const v = visit();
  v.tracker.recordAnomaly('surface-faceting', { source: 'surface', handleErrorPx: 3.31, handleSegments: 44, t: v.tick() });
  const entry = v.logger.flush('burst');
  const full = throughCollector(entry), compact = throughCollector(entry, true);
  for (const episode of [full, compact]) {
    assert.equal(episode.anomalies[0].kind, 'surface-faceting');
    assert.equal(episode.anomalies[0].handleErrorPx, 3.31);
    assert.equal(episode.anomalies[0].handleSegments, 44);
    assert.equal(episode.skips, 0);
    assert.equal(episode.pops, 0);
  }
  v.logger.close();
});

test('Surface crops require a completed read in the same visible view and reporting window', () => {
  const { tracker, tick, logger } = visit({ mode: 'surface', surfaceView: 'figure' });
  const risk = { aliasTeeth: 6, aliasPeriodPx: 13, aliasContrast: 8 };
  const counts = d => [d.surfaceAliasQueued, d.surfaceAliasChecks, d.surfaceAliasRisks];
  const sample = (valid = true) => {
    let finish;
    const stage = { probeAlias(t, done) { finish = done; return true; } };
    tracker.observeSurfaceAlias(stage, tick(400), false, () => valid);
    return finish;
  };
  try {
    tracker.observeSurfaceAlias({ probeAlias: () => false }, tick(), false, () => true);
    assert.deepEqual(counts(tracker.get()), [0, 0, 0]);
    sample(false)(risk);
    sample()(null);
    sample()(risk);
    sample()(risk); // The second hit is inside the two-second cooldown.
    const late = sample();
    const first = throughCollector(logger.flush('manual'));
    assert.deepEqual(counts(first.diagnostics), [5, 3, 2]);
    assert.deepEqual(first.anomalies.map(a => a.kind), ['surface-alias-risk']);
    late(risk);
    assert.deepEqual(counts(tracker.get({ episode: true })), [0, 0, 0]);
    for (const reset of ['reset', 'resetMetrics', 'resetReportWindow']) {
      const stale = sample();
      tracker[reset]();
      const before = counts(tracker.get());
      stale(risk);
      assert.deepEqual(counts(tracker.get()), before);
    }
    sample()(null);
    logger.recordEvent('surface-turn', {});
    const next = throughCollector(logger.flush('manual'));
    assert.deepEqual(counts(next.diagnostics), [1, 1, 0]);
    assert.equal(next.anomalies?.length ?? 0, 0);
  } finally { logger.close(); }
});

test('motion, cut and label evidence survive both forms of collector read in one visit', () => {
  const v = visit();
  v.tick(2200);
  v.tracker.noteLabelJump({ t: v.tick(), px: 212, copies: 2, meanStepPx: 3.5, channel: 'label', score: 212, thresh: 40 });
  v.tracker.recordAnomaly('cut-band-jagged', { t: v.tick(), bandsChecked: 4, bandsJagged: 2, bandErrorPx: 2.73 });
  v.tracker.recordAnomaly('surface-alias-risk', { t: v.tick(), aliasTeeth: 6, aliasPeriodPx: 23.97, aliasContrast: 13 });
  const entry = v.logger.flush('burst');
  for (const compact of [false, true]) {
    const episode = throughCollector(entry, compact);
    assert.equal(episode.pops, 1);
    assert.equal(episode.skips, 0);
    const [label, band, spin] = episode.anomalies;
    assert.deepEqual([label.kind, label.px, label.copies, label.meanStepPx], ['feature-label-jump', 212, 2, 3.5]);
    assert.deepEqual([band.kind, band.bandsChecked, band.bandsJagged, band.bandErrorPx], ['cut-band-jagged', 4, 2, 2.73]);
    assert.deepEqual([spin.kind, spin.aliasTeeth, spin.aliasPeriodPx, spin.aliasContrast], ['surface-alias-risk', 6, 23.97, 13]);
  }
  v.logger.close();
});

test('image reads belong to one view and episode even when blank checking is disabled', () => {
  const { tracker, logger, tick } = visit();
  const bytes = new Uint8Array(32 * 32 * 4);
  for (let i = 0; i < bytes.length; i += 4) bytes.fill((i >> 2) % 2 ? 115 : 228, i, i + 4);
  const sample = () => tracker.sampleCanvasPixels(bytes, 32, 32, { t: tick(), skipBlank: true });
  try {
    assert.equal(tracker.sampleCanvasPixels(null, 0, 0), null);
    assert.equal(tracker.get({ episode: true }).imageSamples, 0);
    sample();
    assert.equal(logger.flush('burst'), null, 'a quiet reading by itself does not force a report');
    sample();
    const record = logger.flush('marker');
    assert.equal(record.imageSamples, 2);
    assert.equal(record.imageSource, 'canvas');
    assert.equal(record.blankProbes, 0);
    assert.ok(record.lumaMean > 0);
    const ep = throughCollector(record);
    for (const item of [ep, ep.fidelity, compactReportForStorage(record)]) {
      assert.equal(item.imageSamples, 2);
      assert.equal(item.imageSource, 'canvas');
      assert.equal(item.lumaMean, record.lumaMean);
    }
    assert.ok(tracker.get().spatial.valid, 'keep the detector baseline');
    for (const reset of ['resetReportWindow', 'reset', 'resetMetrics']) {
      sample();
      tracker[reset]();
      const empty = logger.flush('marker');
      assert.equal(empty.imageSamples, 0, reset);
      assert.equal(empty.imageSource, undefined);
      assert.equal(empty.lumaMean, 0);
      assert.equal(throughCollector(empty).lumaMean, null);
      assert.equal(throughCollector(empty).fidelity.imageSamples, 0);
    }
  } finally { logger.close(); }
});

test('a completed surface warning in cooldown survives with zero frames and no alert', () => {
  for (const reason of ['pagehide', 'manual', 'hidden']) {
    const { tracker, tick, logger } = visit({ mode: 'surface', surfaceView: 'figure' });
    const hit = () => tracker.observeSurfaceAlias({
      probeAlias(_t, done) { done({ aliasTeeth: 6, aliasPeriodPx: 13, aliasContrast: 8 }); return true; },
    }, tick(250), false, () => true);
    try {
      hit();
      assert.equal(logger.flush('manual').anomalyCount, 1);
      hit();
      const second = logger.flush(reason);
      assert.ok(second, reason);
      const ep = throughCollector(second);
      assert.equal(ep.frames, 0);
      assert.equal(ep.anomalyCount, 0);
      assert.equal(ep.diagnostics.surfaceAliasRisks, 1);
      const saved = compactReportForStorage(compactReportForStorage(second));
      assert.equal(saved.surfaceAliasRisks, 1);
      assert.equal(saved.surfaceAliasChecks, 1);
      assert.equal(logger.flush('manual'), null);
    } finally { logger.close(); }
  }
});

test('an idle restart retires a quiet image but keeps pending visual evidence', () => {
  for (const alert of [false, true]) {
    const { tracker, logger, tick } = visit();
    try {
      tracker.sampleCanvasPixels(new Uint8Array(32 * 32 * 4), 32, 32, { t: tick(), skipBlank: true });
      if (alert) tracker.recordAnomaly('edge-color-band', { edge: 'top', t: tick() });
      tick(65000);
      logger.recordEvent('idle-wake');
      const record = logger.flush('marker');
      assert.equal(record.imageSamples, alert ? 1 : 0);
      assert.equal(record.anomalyCount, alert ? 1 : 0);
    } finally { logger.close(); }
  }
});

// No note, whole skip or second detector should be needed for a warning.
function checkWarning({ full, compact, alerts }, label) {
  for (const row of [full, compact]) assert.deepEqual([alerts.checked, row.skips, row.pops], [1, 0, 0]);
  assert.deepEqual(alerts.groups.map(g => [g.label, g.rows.map(r => r.id)]), label ? [[label, [42]]] : []);
}

test('ranked Jets and Scrolls drags with perfect frame timing still report uneven steps without a note', () => {
  for (const view of [{ sig: '642', print: 'jets', chart: 'disc' }, { sig: '442', print: 'scrolls', chart: 'plane' }]) {
    for (const uneven of [false, true]) {
      const result = reportDetector(view, ({ tracker, tick }) => {
        for (let i = 0; i < 20; i++) {
          const stepPx = uneven ? (i % 2) * 24 : 12;
          tracker.sampleDragCadence({ t: tick(), holding: true, moving: stepPx > 0, stepPx, dtMs: 1000 / 60 });
        }
        assert.equal(tracker.get().anomalies.some(a => a.kind === 'drag-cadence-jerk'), uneven);
      }, { frames: 20 });
      checkWarning(result, uneven ? 'Uneven drag movement' : null);
    }
  }
});

test('one brightness pulse on a fixed Jets camera reaches the daily report independently of frame rate', () => {
  for (const pulse of [false, true]) {
    let emit;
    const jetMotion = createJetMotion({ emit: (k, d) => emit(k, d) });
    const result = reportDetector({ sig: 'x', chart: 'projdisc', print: 'jets', kind: 'S' }, ({ tracker, tick }) => {
      emit = tracker.recordAnomaly;
      const pixels = new Uint8Array(PICTURE_BYTES * PICTURE_COUNT);
      for (let i = 0; i < PICTURE_COUNT; i++) {
        const t = tick(), base = i * PICTURE_BYTES;
        jetMotion.frame(t, 'sphere', true, 800, 600, true);
        const req = jetMotion.picture(t, true, 800, 600);
        for (let k = 0; k < PICTURE_BYTES; k += 4)
          pixels.fill((k % 8 ? 100 : 20) + i + (pulse && i >= 6 ? 9 : 0), base + k, base + k + 3);
        if (i + 1 === PICTURE_COUNT) req.receive(pixels);
      }
      assert.equal(tracker.get().anomalies.some(a => a.kind === 'sampled-scene-pulse'), pulse);
    }, { frames: PICTURE_COUNT, action: 'zoom', jetMotion });
    checkWarning(result, pulse ? 'Brightness pulse in sampled images' : null);
  }
});

test('a moved half-plane reports the clipped edge on the correct pane, once across both histories', () => {
  const [{ viewport: { width, height } }] = pick('laptop');
  const box = { width, height, top: 0, left: 0, right: width, bottom: height };
  for (const dy of [0, 2, 42, -42]) {
    const clipped = Math.abs(dy) > 4;
    // A settled measurement can arrive after the last draw. Preserve
    // both the zero-frame flush and the clip during active drawing.
    const frames = dy < 0 ? 0 : 60;
    const { full, compact, alerts } = reportDetector({ sig: 'i*i', print: 'jets', chart: 'uhp', mode: 'pattern',
      url: '#k=i*i&chart=uhp&print=jets' }, ({ tracker, tick }) => {
      const detail = viewportFault({ pane: 'pattern', viewportW: width, viewportH: height, slot: box,
        stage: box, canvases: [{ ...box, top: dy, bottom: height + dy }], fixed: true });
      if (detail) tracker.noteViewportFault({ ...detail, t: tick() });
      else tracker.noteViewportFit('pattern');
    }, { frames });
    const clips = (alerts.withCounters?.groups ?? []).filter(g => g.label === 'Clipped view');
    assert.deepEqual(clips.flatMap(g => g.rows.map(r => [r.id, r.skips, r.pops])), clipped ? [[full.id, 0, 1]] : []);
    assert.equal(alerts.checked, clipped ? 0 : 1);
    assert.equal(alerts.groups.length, 0);
    for (const row of [full, compact]) {
      assert.equal(row.frames, frames);
      const hits = (pane, edge) => matchingClips(row, { pane, edges: [edge], overflow: true });
      assert.equal(hits('pattern', 'bottom'), +(dy > 4));
      assert.equal(hits('pattern', 'top'), +(dy < -4));
      assert.equal(hits('surface', 'bottom'), 0);
      if (clipped) {
        assert.equal(row.viewportClips.length, 1);
        assert.equal(row.viewportClips[0].offsetPx, Math.abs(dy));
      } else assert.equal(row.patternViewportFits, 1);
    }
  }
});

test('Jets counter follow-ups keep submitted and pending counts separate on the disc and stereo chart', () => {
  const note = { category: 'jerk', symptoms: ['skips'], meterMissedClaim: true };
  for (const view of [{ sig: '2*32', chart: 'disc', kind: 'H' }, { sig: '332', chart: 'stereo', kind: 'S' }]) {
    for (const pending of [false, true]) {
      const audit = createSkipMeterAudit(() => 'on');
      const st = { frames: 0, skips: 0, events: [] };
      const v = visit({ ...view, print: 'jets', url: '#k=' + view.sig + '&chart=' + view.chart + '&print=jets' }, {
        hostname: 'yaroslavvb.github.io', getSync: () => st, resetSkipMeterWindow: audit.resetWindow,
        getSkipMeter: () => audit.snapshot(st.skips, 287),
      });
      try {
        v.logger.recordAction('drag');
        audit.submitted(0, 90);
        audit.changed(0, ++st.skips, 200);
        if (!pending) audit.submitted(1, 210);
        v.tick(287);
        st.frames = 17;
        v.logger.flush('marker');
        const { full, compact } = dailyReport(v.sent[0]);
        for (const row of [full, compact]) {
          const reading = returnMeasurement(note, {}, [row]);
          assert.equal(row.skips, 1);
          assert.equal(row.chart, view.chart);
          assert.equal(reading.episodeId, 42);
          assert.match(reading.detail, pending ? /canvas 0 · pending 87 ms/ : /canvas 1 · 1 counter update/);
          assert.match(reading.detail, /does not establish display time/);
        }
      } finally { v.logger.close(); }
    }
  }
});

test('half-plane edge evidence survives sealing, both SQL reads and a quiet daily review exactly once', () => {
  const risk = { n: 10, left: 5, right: 4, unknown: 0, limit: 28, periodPx: 0, views: 1 };
  const reduced = { ...risk, left: 0, right: 0, periodPx: 12.876 };
  for (const print of ['jets', 'fluid']) for (const pane of ['pattern', 'both', 'surface', 'unknown']) {
    const st = { frames: 0, skips: 0, clockHz: 60, events: [] };
    const { tracker, logger, sent, tick } = visit({ sig: '*iii', chart: 'uhp', print }, {
      hostname: 'yaroslavvb.github.io', getSync: () => st, getVisiblePanes: () => pane,
    });
    try {
      logger.recordAction('drag');
      const frame = uhpFold => {
        tracker.sampleMetrics({ source: 'fluid-h', uhpFold });
        st.frames++; tick(); logger.noteFrameRendered(null, { pane: 'pattern' });
      };
      frame(risk); frame(risk); frame(reduced);
      const entry = logger.flush('marker');
      assert.equal(sent.length, 1);
      if (pane === 'pattern' || pane === 'both') {
        const { full, compact, alerts } = dailyReport(sent[0]);
        const expected = { ...risk, views: 2 };
        assert.deepEqual(full.uhpFold, expected);
        assert.deepEqual(compact.uhpFold, expected);
        assert.equal(alerts.measuredOnly, 1);
        assert.equal(alerts.flagged, 0);
        assert.match(alerts.groups[0].label, /Half-plane edge/);
      } else assert.equal(entry.fidelity.uhpFold, undefined);
      frame(reduced);
      assert.equal(logger.flush('marker').fidelity.uhpFold, undefined);
      frame({ ...reduced });
      if (pane === 'pattern') assert.deepEqual(logger.flush('marker').fidelity.uhpFold, reduced);
    } finally { logger.close(); }
  }
});

test('one quiet half-plane draw keeps a fold overrun without manufacturing a skip, pop or second episode', () => {
  const base = { n: 10, left: 0, right: 0, unknown: 0, limit: 40, periodPx: 0, views: 1 };
  for (const patch of [{ left: 1 }, { right: 1 }, { unknown: 1 }, {}]) {
    const st = { frames: 0, skips: 0, clockHz: 60, events: [] };
    const { tracker, logger, tick } = visit({ chart: 'uhp' }, { getSync: () => st, getVisiblePanes: () => 'pattern' });
    try {
      tracker.sampleMetrics({ source: 'fluid-h', uhpFold: { ...base, ...patch } });
      tick(); st.frames++; logger.noteFrameRendered(null, { pane: 'pattern' });
      const entry = logger.flush('periodic');
      if (Object.keys(patch).length) {
        assert.deepEqual(entry.fidelity.uhpFold, { ...base, ...patch });
        assert.deepEqual([entry.skips, entry.pops], [0, 0]);
      } else assert.equal(entry, null);
      assert.equal(logger.flush('periodic'), null);
    } finally { logger.close(); }
  }
});
