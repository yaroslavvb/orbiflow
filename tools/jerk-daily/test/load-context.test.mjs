// Class: all devices and views, exported and compact records, sessions with high,
// lower or unknown CPU pressure. Preserve the existing scored sample, a usable
// independent signal and every visual complaint. Offline synthetic data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { aggregate, slim, isZeroSkipSlow } from '../lib/telemetry.mjs';
import { joinNotes } from '../lib/notes.mjs';
import { score, rollHistory, fixQueueMarkdown } from '../lib/score.mjs';
import { renderPage } from '../lib/page.mjs';
import { episodeLoad, loadGroup, replayLoad, returnLoad, slimLoad, loadBreakdown } from '../lib/load-context.mjs';
import { DEVICES } from '../../lib/devices.mjs';

const config = JSON.parse(readFileSync(new URL('../config.json', import.meta.url)));
const ts = Date.parse('2026-12-16T18:30:00Z');
const laptop = DEVICES.find(d => d.id === 'laptop').viewport;
const high = {
  v: 1, logicalCores: 8, memoryGiB: 4, cpuStatus: 'observed', cpuPeak: 'critical',
  cpuLast: 'fair', cpuAgeMs: 400, cpuUpdates: 0, lagSamples: 10, lagMaxMs: 210,
  lagLate: 2, longTaskSupported: true, longTaskTotalMs: 65,
};
const low = { ...high, cpuPeak: 'fair' };
const stale = { ...high, cpuStatus: 'stale' };
const episode = (id, loadContext, opts = {}) => ({
  ...slim({
    id, ts, durationMs: 80_000, frames: 4800, skips: 24, pops: 2,
    primaryAction: 'drag', focused: true, app: 'orbiflow', host: 'github-pages',
    sig: '332', print: 'jets', chart: 'stereo', deviceLabel: 'macOS 26 · Chrome 158 · M5 Max',
    dpr: 2, vp: laptop.width + 'x' + laptop.height, buildId: 'abcdef1',
    urlHash: 'k=332&print=jets&chart=stereo', diagnostics: { loadContext }, ...opts,
  }, config),
  attended: true,
});
const daily = (eps, { date = '2026-12-16', history, notes } = {}) =>
  score({ agg: aggregate(eps, config, { date }), config, history, notes });
const history = ['13', '14', '15'].reduce((h, day) => rollHistory(h, daily(
  [episode(1, null, { skips: 0 })], { date: '2026-12-' + day })), null);

test('slim reads only the known device and load fields from exports and compact records', () => {
  const raw = { ...high, unrecognizedName: 'discard' };
  const exp = episode(1, raw);
  const compact = episode(2, null, { loadContext: raw });
  assert.deepEqual(exp.loadContext, high);
  assert.deepEqual(compact.loadContext, high);
  assert.deepEqual(slim(compact, config).loadContext, high);
  const { memoryGiB, logicalCores, ...rest } = high;
  assert.deepEqual(episode(3, { ...raw, memoryGiB: -1, logicalCores: '4' }).loadContext, rest);
  assert.equal(episode(4, { ...raw, v: 2 }).loadContext, undefined);
  assert.equal(episode(5, null).loadContext, undefined);
});

test('only an observed peak identifies CPU pressure, including a fresh reading with zero updates', () => {
  for (const cpuStatus of ['pending', 'stale', 'unsupported', 'blocked', 'error']) {
    assert.equal(loadGroup(episode(1, { ...high, cpuStatus }).loadContext), 'unknown');
  }
  for (const cpuPeak of [undefined, 'suspicious', 'nominal', 'fair', 'serious', 'critical']) {
    const c = episode(1, { ...high, cpuPeak }).loadContext;
    assert.equal(loadGroup(c), !c.cpuPeak ? 'unknown' : ['nominal', 'fair'].includes(cpuPeak) ? 'lower' : 'pressure');
  }
  assert.equal(loadGroup(null), 'unknown');
});

test('return pressure keeps the exact measured peak or a reason for uncertainty on the cited episode', () => {
  const check = context => returnLoad({ returnLoads: [{ episodeId: 7, ...context }] }, 7, 'lower');
  for (const cpuStatus of ['pending', 'stale', 'unsupported', 'blocked', 'error']) {
    const sample = check({ ...high, cpuStatus });
    assert.equal(sample.group, 'unknown');
    assert.equal(sample.peak, undefined);
    assert.ok(sample.detail.startsWith(cpuStatus));
    assert.match(sample.detail, /2\/10 timers late.*210 ms.*65 ms in long tasks/);
  }
  for (const cpuPeak of ['nominal', 'fair', 'serious', 'critical']) {
    const sample = check({ ...high, cpuPeak });
    assert.equal(sample.peak, cpuPeak);
    assert.equal(sample.group, ['serious', 'critical'].includes(cpuPeak) ? 'pressure' : 'lower');
  }
  assert.equal(check({ ...high, v: 2 }).group, 'unknown');
  assert.match(check({ ...high, cpuPeak: undefined }).detail, /^missing peak/);
  assert.equal(returnLoad({}, 7, 'pressure').group, 'pressure');
});

test('incomplete timer counts cannot dilute the proportion late or inflate its maximum', () => {
  const rows = [episode(0, high)];
  for (const lagLate of [undefined, 11, -2]) {
    const e = episode(rows.length, { ...high, lagLate, lagMaxMs: 700 });
    assert.doesNotMatch(episodeLoad(e.loadContext), /timers late/);
    rows.push(e);
  }
  const { frames, live: { load } } = daily(rows).devices.m5;
  assert.equal(frames, 4 * 4800);
  assert.deepEqual([load.lagSamples, load.lagLate, load.lagMaxMs], [10, 2, 210]);
});

test('device and view load buckets partition attended frames and counted skips without mixing views', () => {
  const eps = [episode(0, null), episode(1, stale), episode(2, high), episode(3, low),
    episode(4, low, { print: 'scrolls', skips: 0 }),
    { ...episode(5, high), attended: false }];
  const s = daily(eps);
  const d = s.devices.m5;
  assert.equal(d.frames, 24000);
  assert.equal(d.skips, 96);
  assert.equal(d.per1k, 4);
  assert.equal(d.unattended.frames, 4800);
  const load = d.live.load;
  assert.deepEqual(load.pressure, { episodes: 1, skips: 24, frames: 4800, pops: 2, per1k: 5 });
  assert.equal(load.unknown.frames, 9600);
  assert.equal(load.lower.frames, 9600);
  assert.equal(load.lower.per1k, 2.5);
  const jets = s.views.find(v => v.view === eps[0].view).perDevice.m5;
  assert.equal(jets.load.lower.frames, 4800);
  assert.equal(jets.load.unknown.skips + jets.load.lower.skips + jets.load.pressure.skips, jets.skips);
  assert.equal(jets.load.lagLate, 6);
  assert.equal(jets.load.longTaskTotalMs, 195);
  assert.equal(s.views.find(v => v.view === eps[4].view).perDevice.m5.load.pressure.frames, 0);
});

test('a pressure-dependent rise asks for a comparable replay while the raw rates remain on the page', () => {
  for (const eps of [[episode(1, high)], [episode(1, high), episode(2, low, { skips: 0 })]]) {
    const s = daily(eps, { history });
    assert.equal(s.devices.m5.verdict, 'red');
    assert.equal(s.regressions.length, 0);
    assert.equal(s.loadChecks.length, 2);
    assert.equal(s.fixQueue.length, 1);
    const q = s.fixQueue[0];
    assert.equal(q.kind, 'load-check');
    assert.match(q.prompt, /Discussion in the Orbiflow Hub/);
    assert.deepEqual(q.episodes, [1]);
    assert.match(q.prompt, /repro-episode\.mjs 1\b/);
    assert.match(q.prompt, /same device, browser, build, view and action/);
    assert.match(q.prompt, /serious or critical 24\/4800/);
    assert.doesNotMatch(q.prompt, /got worse|find the cause and fix|undo what/i);
    const html = renderPage({ summary: s, config });
    assert.match(html, /<dt>Serious or critical<\/dt><dd><strong>5<\/strong>/);
    assert.match(html, /24 skips in 4,800 frames/);
    assert.match(html, /Repeat at lower load/);
    for (const x of ['8 logical cores', '4 GiB reported', 'CPU pressure peaked at critical',
      '24/4800 (5 per 1000)', 'repeat at lower load', 'timers late', 'ms in long tasks']) assert.ok(html.includes(x), x);
    assert.doesNotMatch(html, /worse than the 7-day median of/);
  }
});

test('lower-pressure evidence still establishes a rise and missing readings preserve legacy scoring', () => {
  for (const eps of [[episode(1, low), episode(2, high)], [episode(1, stale)], [episode(1, null)]]) {
    const s = daily(eps, { history });
    assert.equal(s.regressions.length, 2);
    assert.equal(s.fixQueue[0].kind, 'red-view');
    assert.ok(s.fixQueue[0].also.includes('regression'));
    assert.equal(s.loadChecks, undefined);
  }
  const html = renderPage({ summary: daily([episode(1, null)]), config });
  assert.match(html, /System CPU pressure unknown/);
});

test('one high-pressure skip cannot hide a rise that remains with the unknown readings included', () => {
  for (const ctx of [null, stale, { v: 1, cpuStatus: 'unsupported' }]) {
    const issue = episode(2, ctx, { skips: 120 });
    for (const skips of [0, 1]) {
      const s = daily([episode(1, high, { skips }), issue], { history });
      assert.equal(s.regressions.length, 2, 'device and view');
      assert.equal(s.loadChecks, undefined);
      assert.equal(s.fixQueue[0].kind, 'red-view');
      assert.ok(s.fixQueue[0].also.includes('regression'));
      assert.equal(s.devices.m5.skips, 120 + skips);
      for (const load of [s.devices.m5.live.load, s.views[0].perDevice.m5.load]) {
        assert.equal(load.unknown.per1k, 25);
        assert.equal(load.lower.frames, 0);
        assert.equal(load.pressure.skips, skips);
      }
    }
  }
});

test('outside serious/critical episodes, add skips and frames before applying the usual sample and rate floors', () => {
  const half = 300;
  const sample = frames => daily([
    episode(1, high),
    episode(2, low, { frames: half, skips: 0 }),
    episode(3, stale, { frames, skips: 3 }),
  ], { history });
  const enough = sample(half);
  assert.equal(enough.regressions.length, 2);
  assert.equal(enough.loadChecks, undefined);
  assert.equal(enough.devices.m5.live.load.lower.skips, 0);
  assert.equal(enough.devices.m5.live.load.unknown.skips, 3);
  const short = sample(half - 1);
  assert.equal(short.regressions.length, 0);
  assert.equal(short.loadChecks.length, 2);
  assert.equal(short.fixQueue[0].kind, 'load-check');
  // Many unknown frames cannot dilute sufficient observed lower-pressure evidence.
  const lower = daily([episode(1, high), episode(2, low, { skips: 5 }),
    episode(3, stale, { skips: 0 })], { history });
  assert.equal(lower.regressions.length, 2);
});

test('high pressure cannot clear a visual complaint, reroute a detector or change the selected replay', () => {
  const surface = episode(7, high, { sig: 'o×', mode: 'surface', primaryAction: 'surface-turn', chart: 'uhp',
    urlHash: 'k=ox&chart=uhp&tab=surface' });
  const text = 'Feedback for Orbiflow. The blocky handle on OX is not registered by the meter.';
  const eps = [surface, episode(8, low, { skips: 0 })];
  const notes = joinNotes([{ id: 'n-test', text, ts }], eps, config);
  assert.equal(notes[0].category, 'visual');
  assert.equal(notes[0].episodeId, surface.id);
  assert.deepEqual(notes[0].loadContext, high);
  const s = daily(eps, { notes });
  assert.equal(s.notes.detector, 1);
  const q = s.fixQueue[0];
  assert.equal(q.kind, 'detector');
  assert.ok(q.also.includes('load-check'));
  assert.match(q.prompt, /repro-episode\.mjs 7\b/);
  assert.match(q.prompt, /Episode 7. System CPU pressure peak critical/);
  assert.match(q.prompt, /Make the instrument see a visual fault on Orbiflow that a voice note says the meter missed/);
});

test('a zero-skip hold is partial evidence on the selected replay and survives a worse view', () => {
  const text = 'Feedback for Orbiflow. Play is jerky on my laptop.';
  const timing = { pairs: 557, held: 3, lost: 0, gaps: 0, missing: 0, pending: 4,
    spacing: { intervals: 2, within1s: 1, maxMs: 2583, extra: 'omit' } };
  const raw = { frames: 561, skips: 0, diagnostics: { stood: { presentation: timing } } };
  assert.equal(isZeroSkipSlow(raw), true);
  const e = episode(7, high, { ...raw, primaryAction: 'play', pops: 0, by: 'shown',
    diagnostics: { ...raw.diagnostics, loadContext: high } });
  const notes = joinNotes([{ id: 'n-test', text, ts }], [e], config);
  assert.equal(notes[0].caught, 'partly', notes[0].why);
  assert.match(notes[0].why, /Episode 7 recorded 3 held and 0 co-presented pairs with 0 counted skips/);
  assert.doesNotMatch(notes[0].why, /no jerk anomaly/);
  assert.deepEqual(slim(e, config).presentation.spacing, { intervals: 2, within1s: 1, maxMs: 2583 });
  const s = daily([e, episode(8, low, { sig: '442', print: 'scrolls', chart: 'plane', skips: 300, by: 'shown' })], { notes });
  const q = s.fixQueue.find(i => i.noteIds.includes('n-test'));
  assert.equal(q.kind, 'timing');
  assert.match(q.prompt, /repro-episode\.mjs 7\b/);
  assert.match(q.prompt, /1\/2 intervals between events within 1 s during continuous timing, longest 2583 ms/);
  assert.match(renderPage({ summary: s, config }), /longest 2583 ms/);
  for (const spacing of [{ intervals: 3, within1s: 0, maxMs: 2000 }, { intervals: 1, within1s: 1, maxMs: 1001 },
    { intervals: 2, within1s: -1, maxMs: 0 }, { intervals: 2, within1s: 1, maxMs: '1001' }])
    assert.equal(slim({ ...e, presentation: { ...timing, spacing } }, config).presentation.spacing, undefined);
});

test('the daily queue separates observed holds from billed skips and missing data, even under load', () => {
  const timing = { pairs: 557, held: 3, lost: 0, missing: 0, gaps: 0, pending: 4,
    samples: [5102, 6019, 8602].map(tRelMs => ({ tRelMs, kind: 'held', dtMs: 24, extra: 'omit' })) };
  const ep = episode(7, high, { skips: 0, pops: 0, primaryAction: 'play', skipRuns: 0, lostPictures: 0.5, by: 'shown', drawHz: 60,
    stood: { by: [0, 0, 554, 3, 0], ms: 9284, hz: 120, presentation: timing } });
  const text = 'Feedback for Orbiflow. Play is jerky on my laptop and the meter missed it.';
  const notes = joinNotes([{ id: 'n-test', text, ts }], [ep], config);
  assert.equal(ep.lostPics, 0.5);
  assert.equal(notes[0].caught, 'no');
  assert.match(notes[0].why, /he says the meter.*Episode 7 recorded 3 held/);
  assert.deepEqual(slim(ep, config).presentation, ep.presentation);
  assert.deepEqual(notes[0].presentation.times, [5102, 6019, 8602]);
  assert.ok(!JSON.stringify(notes[0].presentation).includes('omit'));
  const s = daily([ep], { notes });
  assert.equal(s.devices.m5.slowness.zeroSkipSlowEpisodes, 1);
  assert.equal(s.fixQueue[0].kind, 'detector');
  assert.match(s.fixQueue[0].prompt, /3 held, 0 lost over 557 timed pairs.*\+5102, \+6019, \+8602 ms/);
  assert.match(renderPage({ summary: s, config }), /3 held, 0 lost in 557 browser pairs/);
  const old = episode(8, low, { by: 'shown', drawHz: 60, diagnostics: { stood: { hz: 120, ms: 3692, by: [3, 10, 198, 11, 1] } } });
  const matched = joinNotes([{ id: 'n-test', text, ts }], [old], config);
  assert.deepEqual(matched[0].presentation, { bins: [3, 10, 198, 11, 1] });
  assert.match(daily([old], { notes: matched }).fixQueue[0].prompt, /11 at 25 ms, 1 at 33 ms or longer.*Event spacing unknown/);
});

test('merged jerk and visual complaints keep each recording’s CPU reading in the queue, notes and handoff', () => {
  const visits = [episode(7, null, { skips: 0 }), episode(8, high)];
  const notes = [
    joinNotes([{ id: 'n-old', text: 'Feedback for Orbiflow. My drag was jerky and the meter missed it.', ts }], [visits[0]], config)[0],
    joinNotes([{ id: 'n-new', text: 'Feedback for Orbiflow. My picture is blurry and the meter missed it.', ts }], [visits[1]], config)[0],
  ];
  assert.deepEqual(notes.map(n => [n.category, n.episodeId]), [['jerk', 7], ['visual', 8]]);
  const s = daily(visits, { notes }), q = s.fixQueue.find(x => x.noteIds.includes('n-old'));
  assert.ok(q.noteIds.includes('n-new'));
  const old = 'Note n-old · Episode 7. System CPU pressure unknown (unreported)';
  const current = 'Note n-new · Episode 8. System CPU pressure peak critical';
  for (const copy of [q.evidence.join('\n'), q.prompt, fixQueueMarkdown(s)]) {
    assert.ok(copy.includes(old));
    assert.ok(copy.includes(current));
    assert.doesNotMatch(copy, /Episode 7\. System CPU pressure peak/);
  }
  assert.match(q.prompt, /Missing readings cannot rule out overload/);
  const html = renderPage({ summary: s, config });
  const note = id => html.split('data-ss-id="note-' + id + '"')[1].split('</li>')[0];
  assert.match(note('n-old'), /Episode 7(?:<\/a>)? · System CPU pressure unknown \(unreported\)/);
  assert.doesNotMatch(note('n-old'), /peak critical/);
  assert.match(note('n-new'), /Episode 8(?:<\/a>)? · System CPU pressure peak critical/);
});

test('only a selected problem recording supplies replay load, including unknown and malformed measurements', () => {
  const selected = { category: 'jerk', episodeId: 7, loadContext: high, otherJerk: { id: 8, loadContext: low } };
  for (const change of [{ episodeId: undefined }, { episodeId: 0 }, { episodeId: '7' }, { afterReach: true },
    { caught: 'no-telemetry' }, { category: 'request' }]) assert.equal(replayLoad({ ...selected, ...change }), '');
  for (const status of ['stale', 'blocked', 'pending', 'unsupported', 'error']) {
    const label = replayLoad({ ...selected, loadContext: { ...high, cpuStatus: status } });
    assert.ok(label.startsWith('System CPU pressure unknown (' + status + ')'));
    assert.doesNotMatch(label, /critical|peak fair/);
  }
  for (const ctx of [null, { ...high, v: 2 }, { ...high, cpuStatus: 'unsafe' }])
    assert.equal(replayLoad({ ...selected, loadContext: ctx }), 'System CPU pressure unknown (unreported)');
  assert.match(replayLoad({ ...selected, loadContext: { ...high, cpuPeak: 'invalid' } }), /unknown \(missing peak\)/);
});

test('external scheduler and timer load tracks in load.external, diverts timing regressions, and keeps visual complaints', () => {
  const cleaned = slimLoad({
    ...low, cpuPeak: 'nominal', cpuLast: 'nominal',
    lagLate: 0, lagLate16: 2, lagMaxMs: 28.4,
    schedLagCount: 3, schedLagMaxMs: 24.6,
    longTaskSupported: true, longTaskTotalMs: 0,
  });
  assert.equal(cleaned.lagLate16, 2);
  assert.equal(cleaned.schedLagCount, 3);
  assert.equal(cleaned.schedLagMaxMs, 24.6);
  assert.equal(slimLoad({ ...low, lagSamples: 0, lagLate16: 2, schedLagCount: 0, schedLagMaxMs: 20 }).lagLate16, undefined);
  assert.equal(slimLoad({ ...low, schedLagCount: 0, schedLagMaxMs: 20 }).schedLagMaxMs, undefined);

  // Baseline history for m5-jets so m5-jets jump triggers load-check vs regression
  const hist = ['13', '14', '15'].reduce((h, day) => rollHistory(h, daily([
    episode(1, { ...low, cpuPeak: 'nominal', lagMaxMs: 4, longTaskTotalMs: 0 }, { skips: 0, pops: 0, sig: '332', print: 'jets' }),
  ], { date: '2026-12-' + day })), null);

  // Episode 10: M5 Chrome nominal PressureObserver + client schedLag -> external load (lower group)
  const epSched = episode(10, {
    ...low, cpuPeak: 'nominal', cpuLast: 'nominal', lagLate: 0, lagLate16: 0, lagMaxMs: 4.5,
    schedLagCount: 2, schedLagMaxMs: 24.5, longTaskSupported: true, longTaskTotalMs: 0,
  }, { skips: 40, pops: 0, sig: '332', print: 'jets', urlHash: 'k=332&print=jets&chart=stereo' });

  // Episode 11: M5 Chrome historical Dec-16 rafLagMs without schedLagCount
  const epLegacyRaf = episode(11, {
    ...low, cpuPeak: 'nominal', cpuLast: 'nominal', lagLate: 0, lagMaxMs: 4.5,
    longTaskSupported: true, longTaskTotalMs: 0,
  }, {
    skips: 30, pops: 0, sig: '333', print: 'modular', urlHash: 'k=333&print=modular&chart=stereo',
    skipEvents: [{ t: 100, dt: 40, rafLagMs: 18.5, jsMs: 2.0, gpuMs: 1.0, gpuQueueMs: 0 }],
  });

  // Episode 12: Safari unsupported PressureObserver + unexplained >16ms timer lag
  const epSafari = episode(12, {
    v: 1, logicalCores: 8, cpuStatus: 'unsupported', cpuUpdates: 0,
    lagSamples: 12, lagLate: 0, lagLate16: 3, lagMaxMs: 31.4, longTaskSupported: false,
  }, {
    skips: 50, pops: 0, sig: '334', print: 'hyperbolic', urlHash: 'k=334&print=hyperbolic&chart=stereo',
    deviceLabel: 'macOS 26 · Safari 26.2 · M5 Max',
  });

  // Episode 13: Unloaded view with real skips -> should be preferred in worstViews / worstLiveView
  const epUnloaded = episode(13, {
    ...low, cpuPeak: 'nominal', cpuLast: 'nominal', lagLate: 0, lagLate16: 0, lagMaxMs: 4.2,
    longTaskSupported: true, longTaskTotalMs: 0,
  }, { skips: 12, pops: 0, sig: '335', print: 'punctured_torus', urlHash: 'k=335&print=punctured_torus&chart=stereo' });

  // Episode 14: Own JS stall (longTaskTotalMs > 0) -> NOT external load
  const epOwnJs = episode(14, {
    ...low, cpuPeak: 'nominal', cpuLast: 'nominal', lagLate: 1, lagMaxMs: 80.0,
    longTaskSupported: true, longTaskTotalMs: 120.0,
  }, { skips: 10, pops: 0, sig: '336', print: 'kleinian', urlHash: 'k=336&print=kleinian&chart=stereo' });

  assert.equal(epSched.machineLoad.loaded, true);
  assert.deepEqual(epSched.machineLoad.reasons, ['scheduler-lag']);
  assert.equal(epLegacyRaf.machineLoad.loaded, true);
  assert.deepEqual(epLegacyRaf.machineLoad.reasons, ['scheduler-lag']);
  assert.equal(epSafari.machineLoad.loaded, true);
  assert.deepEqual(epSafari.machineLoad.reasons, ['timer-lag']);
  assert.equal(epUnloaded.machineLoad, undefined);
  assert.equal(epOwnJs.machineLoad, undefined);

  // Check s.devices.m5.live.load.external, loadBreakdown, and fixQueue diversion on externally loaded regression
  const s = daily([epSched, epLegacyRaf, epSafari, epUnloaded, epOwnJs], { history: hist });
  assert.equal(s.devices.m5.live.load.external.episodes, 3);
  assert.equal(s.devices.m5.live.load.external.skips, 120);
  assert.match(loadBreakdown(s.devices.m5.live.load), /external machine load 120\/14400/);

  // worstViews and worstLiveView put unloaded punctured_torus (12 skips) ahead of externally loaded views (50 skips)
  assert.match(s.devices.m5.live.worstViews[0].view, /punctured_torus/);
  const devFix = s.fixQueue.find(q => q.devKey === 'm5' && /view/.test(q.kind));
  assert.ok(devFix);
  assert.match(devFix.view, /punctured_torus/);

  // When only externally loaded episodes regress, score diverts to load-check instead of regression
  const sLoadedOnly = daily([epSched], { history: hist });
  assert.equal(sLoadedOnly.loadChecks.length > 0, true);
  assert.equal(sLoadedOnly.regressions.length, 0);
  const loadedFix = sLoadedOnly.fixQueue.find(q => q.title.includes('jets'));
  assert.equal(loadedFix?.kind, 'load-check');

  // Principle 10: visual fault + complaint on an externally loaded episode stays non-load-check / never hidden
  const visualNote = joinNotes([{
    id: 'n-vis', text: 'Feedback for Orbiflow. The picture is blurry on my laptop.', ts,
  }], [epSched], config);
  const sVisual = daily([epSched, epUnloaded], { history: hist, notes: visualNote });
  const visFix = sVisual.fixQueue.find(q => q.noteIds?.includes('n-vis'));
  assert.ok(visFix);
  assert.notEqual(visFix.kind, 'load-check');
  const html = renderPage({ summary: s, config });
  assert.match(html, /<dt>External load<\/dt>/);
  assert.match(html, /external rAF lags/);
  assert.match(html, /machine load/);
});
