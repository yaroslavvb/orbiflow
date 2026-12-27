// Replay evidence across transport budgets, trace support and older app builds.
// Synthetic records only. The app runner uses an in-memory clock.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createReproRunner, visualReadings } from '../src/repro.js';
import { listed } from '../src/surface-views.js';
import { buildTargetUrl, formatReproReport, recordingResult, sanitizeEpisodeFixture } from '../tools/repro-episode.mjs';

const trim = { v: 1, reason: 'request', originalBytes: 79000, traceDropped: 1, swipesDropped: 2,
  anomaliesDropped: 3, popsDropped: 4, skipsDropped: 5 };
const ep = { id: 'fixture', durationMs: 100, frames: 6, skips: 4, trace: [{ op: 'idle', t: 0, dt: 100 }] };
const replay = (episode, options = {}) => {
  let now = 0;
  return createReproRunner({
    now: () => now,
    requestAnimationFrame: cb => cb(now += 16),
    setTimeout: (cb, ms) => { now += ms; cb(); },
  }).run(episode, { mount: false, settleAfterMs: 0, ...options });
};

// Lift order differs from press order. The zoom summary can arrive
// before both and must never start two extra contacts.
const first = { op: 'drag', ptr: 'touch', t: 10, dt: 70, touchPair: 5, touchSlot: 0,
  touchPath: [[0, .25, .5], [10, .3, .4], [50, .4, .2], [70, .4, .2]] };
const second = { op: 'drag', ptr: 'touch', t: 20, dt: 40, touchPair: 5, touchSlot: 1,
  touchPath: [[0, .75, .5], [0, .7, .6], [25, .6, .8], [40, .6, .8]] };
const zoom = { op: 'zoom-pinch', t: 25, dt: 25, from: 1, to: 2, x: 240, y: 1 };
const turn = { ...ep, actions: ['drag', 'turn', 'zoom-pinch'], trace: [{ ...zoom, touchPair: 5 }, second, first] };

async function runContacts(record, options = {}, stopAfter = Infinity) {
  let now = 0;
  const events = [];
  const runner = createReproRunner({
    now: () => now, requestAnimationFrame: cb => cb(now += 16),
    setTimeout: (cb, ms) => { now += ms; cb(); },
    getPatternEl: () => ({
      getBoundingClientRect: () => ({ left: 31, top: 19, width: 400, height: 200 }),
      dispatchEvent(e) {
        events.push([now, e.type, e.pointerId, e.clientX, e.clientY, e.isPrimary, e.buttons]);
        if (events.length === stopAfter) runner.stop();
      },
    }),
  });
  const result = await runner.run(record, { mount: false, settleAfterMs: 0, ...options });
  for (const row of events) row[0] -= result.timeline.originMs;
  return { events, result };
}

test('two touch paths replay one timed turn on an offset canvas without doubling the zoom', async () => {
  const { events, result } = await runContacts(turn);
  assert.equal(result.parity, 'full');
  assert.deepEqual(result.expectedActions, ['drag']);
  assert.deepEqual(result.executedActions, ['drag']);
  assert.equal(result.timeline.steps[0].index, 0);
  assert.equal(result.timeline.steps[0].touchPair, 5);
  assert.equal(result.timeline.steps[0].scheduledEndMs, 80);
  assert.deepEqual(events, [
    [10, 'pointerdown', 1, 131, 119, true, 1],
    [20, 'pointerdown', 2, 331, 119, false, 1],
    [20, 'pointermove', 1, 151, 99, true, 1],
    [20, 'pointermove', 2, 311, 139, false, 1],
    [45, 'pointermove', 2, 271, 179, false, 1],
    [60, 'pointermove', 1, 191, 59, true, 1],
    [60, 'pointerup', 2, 271, 179, false, 0],
    [80, 'pointerup', 1, 191, 59, true, 0],
  ]);
  assert.equal(recordingResult(turn, result).parity, 'full');
  const legacy = recordingResult(turn, { status: 'done', parity: 'full' });
  assert.equal(legacy.parity, 'partial', 'older runners lack evidence of simultaneous dispatch');
  const cancel = await runContacts({ ...turn, trace: [first, { ...second, cancelled: true }] });
  assert.equal(cancel.events.at(-2)[1], 'pointercancel');
  assert.equal(cancel.events.at(-1)[1], 'pointerup');
  assert.equal(cancel.result.parity, 'full');
});

test('a tied release keeps recorded order even after reordering presses', async () => {
  const lift = { ...second, dt: 60, cancelled: true, touchPath: [[0, .7, .6], [60, .6, .8]] };
  for (const trace of [[first, lift], [lift, first]]) {
    const { events } = await runContacts({ ...turn, trace });
    assert.deepEqual(events.slice(-2).map(e => e[2]), trace.map(s => s.touchSlot + 1));
  }
});

test('a cap, late start or stop cannot leave either finger down', async () => {
  const late = { ...turn, trace: [{ op: 'idle', t: 0, dt: 25 }, ...turn.trace] };
  for (const [record, opts, stop, at] of [
    [turn, { maxDurationMs: 34 }, Infinity, 34],
    [late, { maxDurationMs: 49 }, Infinity, 49],
    [turn, {}, 2, 20],
  ]) {
    const { events, result } = await runContacts(record, opts, stop);
    assert.equal(result.parity, stop === Infinity ? 'partial' : 'aborted');
    assert.deepEqual(events.slice(-2).map(row => row.slice(0, 3)), [[at, 'pointercancel', 1], [at, 'pointercancel', 2]]);
    assert.equal(events.some(row => row[1] === 'pointerup'), false);
    if (record === late) {
      assert.equal(events[1][0] - events[0][0], 10);
      assert.equal(events.some(row => row[3] === 271), false, 'late start cannot compress movement');
    }
  }
});

test('missing, ambiguous or malformed pairs cannot produce a synthetic completed turn', async () => {
  for (const trace of [[first], [first, first, second], [first, { ...second, touchPair: 6 }],
    [first, { ...second, touchSlot: 0 }], [first, { ...second, t: 80 }],
    [first, { ...second, touchPath: undefined }], [first, { ...second, touchPath: [[0, .3, .4], [40, 10, .3]] }],
    [first, { ...second, touchPath: [[0, .3, .4], [39, .2, .3]] }], [{ ...zoom, touchPair: 5 }]]) {
    const { result, events } = await runContacts({ ...turn, trace });
    assert.equal(result.parity, 'partial');
    assert.match(result.partialReason, /incomplete paired touch path/);
    assert.deepEqual(events, []);
  }
});

test('legacy turns and multi-touch approximations stay partial, with CSS pixel anchors in bounds', async () => {
  const oldDrag = { op: 'drag', t: 0, dt: 50, ptr: 'touch' };
  const single = await runContacts({ ...ep, primaryAction: 'turn', trace: [oldDrag] });
  assert.equal(single.result.parity, 'partial');
  assert.match(single.result.partialReason, /turn path unavailable/);
  const legacy = { ...ep, trace: [oldDrag, { ...oldDrag, t: 10 }] };
  assert.equal(recordingResult(legacy, { parity: 'full', status: 'done' }).parity, 'partial');
  assert.equal((await runContacts(legacy)).result.parity, 'partial');
  const { result, events } = await runContacts({ ...ep, trace: [zoom] });
  assert.equal(result.parity, 'partial');
  assert.deepEqual([3, 4].map(i => (events[0][i] + events[1][i]) / 2), [271, 20]);
});

// Fullscreen is absent from the address. Cover a recording begun inside
// it, both transition directions, and incomplete or blocked controls.
test('fullscreen exit preserves the touch layout and observes the rest of Play', async () => {
  let now = 0, full = false;
  const changes = [], presses = [];
  const runner = createReproRunner({
    now: () => now, requestAnimationFrame: cb => cb(now += 16),
    setTimeout: (cb, ms) => { now += ms; cb(); },
    isFull: () => full,
    setFull(on, opts) { changes.push([now, on, opts.screen]); full = on; },
    getPatternEl: () => ({ dispatchEvent(e) {
      if (e.type === 'pointerdown') presses.push([now, e.pointerType, full]);
    } }),
    getView: () => ({ playing: true }),
    setPlay: () => assert.fail('Play is already running from the address'),
    getFidelity: () => ({ pops: now >= 3500 ? 1 : 0 }),
  });
  const result = await runner.run({ durationMs: 3832, playing: true, mode: 'pattern',
    startUrlHash: 'k=442&print=scrolls&rate=16&dir=270&play=1', trace: [
      { op: 'drag', t: 227, dt: 77, ptr: 'touch' },
      { op: 'drag', t: 983, dt: 31, ptr: 'touch' },
      { op: 'fullscreen', t: 1116, dt: 0, to: 'off' },
    ] }, { mount: false, settleAfterMs: 0 });
  assert.equal(result.status, 'done');
  assert.equal(result.parity, 'partial');
  assert.match(result.partialReason, /native viewport unverified/);
  assert.deepEqual(result.executedActions, ['drag', 'drag', 'fullscreen']);
  const t = result.timeline.originMs;
  assert.deepEqual(presses, [[t + 227, 'touch', true], [t + 983, 'touch', true]]);
  assert.deepEqual(changes, [[0, true, false], [t + 1116, false, false]]);
  assert.equal(result.replayedDurationMs, 3832);
  assert.equal(result.replay.visual.pops, 1);
});

test('fullscreen controls respect native sessions, unavailable layouts and partial recordings', async () => {
  const edge = (to, t = 0) => ({ op: 'fullscreen', to, t, dt: 0 });
  let now = 0, full = false;
  const states = [];
  const run = (trace, extra = {}, data = {}) => createReproRunner({
    now: () => now, requestAnimationFrame: cb => cb(now += 16),
    setTimeout: (cb, ms) => { now += ms; cb(); },
    isFull: () => full, setFull(on, { screen }) { states.push([on, screen]); full = on; },
    ...extra,
  }).run({ ...ep, trace, ...data }, { mount: false, settleAfterMs: 0, maxDurationMs: 90 });
  const capped = await run([edge('on', 10), edge('off', 50)]);
  assert.equal(capped.parity, 'partial');
  assert.match(capped.partialReason, /native viewport unverified.*capped/);
  assert.deepEqual(states, [[true, false], [false, false]]);
  states.length = 0;
  const trimmed = await run([edge('off')], {}, { diagnostics: { transportTrim: trim } });
  assert.match(trimmed.partialReason, /recording trimmed/);
  assert.deepEqual(states, [], 'missing trace steps preclude inferring the starting layout');
  assert.equal((await run([edge('unknown')])).status, 'unsupported');
  assert.equal((await run([edge('on')], { setFull() {} })).status, 'unsupported');
  assert.equal((await replay({ ...ep, trace: [edge('off')] })).status, 'unsupported');
  full = true;
  for (const key of ['fullscreenElement', 'webkitFullscreenElement']) {
    assert.equal((await run([edge('off')], { document: { [key]: {} } })).status, 'unsupported');
  }
  assert.deepEqual(states, []);
});

// Assignment traces include time offsets, cyclic and permuted colours, a
// change of generator set, and a clear. Card clicks share their op name.
test('Time + Color replay applies assignments on the trace clock without restarting a loaded assignment', async () => {
  let now = 0, current = 't2.1';
  const writes = [];
  const runner = createReproRunner({
    now: () => now, requestAnimationFrame: cb => cb(now += 16),
    setTimeout: (cb, ms) => { now += ms; cb(); },
    tc(text) {
      if (text !== undefined) { writes.push([now, text]); current = text; }
      return current;
    },
  });
  const run = trace => runner.run({ ...ep, trace }, { mount: false, settleAfterMs: 0 });
  const change = { op: 'tc', t: 10, from: 't2.1', to: 'c2.1_t2.1' };
  const result = await run([change,
    { op: 'tc', t: 20, from: change.to, to: 'g1_p2.10' },
    { op: 'tc', t: 30, from: 'g1_p2.10', to: '' },
    { op: 'tc', t: 40, to: 't2.1' }, // Older traces omitted empty from.
  ]);
  assert.equal(result.parity, 'full');
  assert.deepEqual(result.executedActions, Array(4).fill('tc'));
  const t = result.timeline.originMs;
  assert.deepEqual(writes, [[t + 10, change.to], [t + 20, 'g1_p2.10'], [t + 30, ''], [t + 40, 't2.1']]);
  current = change.to;
  assert.equal((await run([change])).parity, 'full');
  assert.equal(writes.length, 4);
});

test('Time + Color replay leaves ambiguous, malformed and unavailable assignments unsupported', async () => {
  let now = 0;
  const writes = [];
  const step = { op: 'tc', t: 0, from: 't2.1', to: 'c2.1' };
  const runner = createReproRunner({
    now: () => now, requestAnimationFrame: cb => cb(now += 16),
    setTimeout: (cb, ms) => { now += ms; cb(); },
    tc(text) { if (text !== undefined) writes.push(text); return 't2.1'; },
  });
  const run = patch => runner.run({ ...ep, trace: [{ ...step, ...patch }] }, { mount: false, settleAfterMs: 0 });
  for (const patch of [
    { to: undefined }, { to: null }, { to: 0 }, { to: 'open' }, { from: 'open', to: '' },
    { id: 'print-tc' }, { label: 'Clear' }, { to: 'p2.00' }, { to: 't2.3' }, { to: 't2.0' },
    { from: 't3.1' }, { to: 'c2' + '.1'.repeat(23) },
  ]) assert.equal((await run(patch)).status, 'unsupported', JSON.stringify(patch));
  assert.deepEqual(writes, []);
  assert.equal((await run({})).status, 'unsupported', 'the setter failed to apply the target');
  assert.deepEqual(writes, ['c2.1']);
  assert.equal((await replay({ ...ep, trace: [step] })).status, 'unsupported');
});

test('replay restores the pane, drawing and guest states without rewinding an open guest', async () => {
  let now = 0, tab = 'pattern', drawing = 'figure', decomposing = false;
  const guest = () => {
    let at = 0.63;
    return { isOpen: () => at != null, open: () => { at = 0; }, close: () => { at = null; }, pos: () => at };
  };
  const guests = { zip: guest(), unfold: guest() };
  const ids = listed().map(d => d.id).concat('figure');
  const runner = createReproRunner({
    now: () => now, requestAnimationFrame: cb => cb(now += 16),
    setTimeout: (cb, ms) => { now += ms; cb(); },
    getView: () => ({ decomposing }), setDecompose: on => { decomposing = on; },
    getMainTab: () => tab, setMain: name => { tab = name; }, guests,
    surfaceViews: { front: () => drawing, set: id => ids.includes(id) && (drawing = id) },
  });
  const run = (op, to) => runner.run({ ...ep, trace: [{ op, to, t: 0, dt: 0 }] }, { mount: false, settleAfterMs: 0 });
  for (const op of ['zip', 'unfold']) {
    assert.equal((await run(op, 'open')).parity, 'full');
    assert.equal(guests[op].pos(), 0.63);
    assert.equal((await run(op, 'close')).parity, 'full');
    assert.equal(guests[op].pos(), null);
    assert.equal((await run(op, 'open')).parity, 'full');
    assert.equal(guests[op].pos(), 0);
    await run(op, 'close');
  }
  assert.equal((await run('surface-view', ids[0])).status, 'unsupported');
  assert.equal((await run('tab', 'surface')).parity, 'full');
  for (const id of ids) {
    assert.deepEqual((await run('surface-view', id)).executedActions, ['surface-view']);
    assert.equal(drawing, id);
  }
  for (const to of ['on', 'off']) {
    assert.equal((await run('decompose', to)).parity, 'full');
    assert.equal(decomposing, to === 'on');
  }
  for (const op of ['zip', 'unfold', 'surface-view', 'decompose', 'tab']) {
    assert.equal((await run(op, 'bad')).status, 'unsupported');
    assert.equal((await replay({ ...ep, trace: [{ op, to: 'open' }] })).status, 'unsupported');
  }
});

test('the entry drawing wins over a stale address but the eye and hidden choice survive', () => {
  const at = (overrides = {}) => new URLSearchParams(buildTargetUrl('https://example.test/', {
    startUrlHash: '#k=x&eye=1_2_3&sv=boy', diagnostics: { surfaceView: 'roman' }, ...overrides,
  }).split('#')[1]);
  assert.deepEqual([...at().getAll('sv')], ['roman']);
  assert.equal(at().get('eye'), '1_2_3');
  assert.equal(at().get('tab'), 'surface');
  assert.equal(at({ diagnostics: { surfaceView: 'figure' } }).has('sv'), false);
  for (const state of [{ mode: 'zip' }, { mode: 'unfold' }, { decomposing: true },
    { diagnostics: {} }, { diagnostics: { surfaceView: 'roman&k=bad' } }]) {
    assert.equal(at(state).get('sv'), 'boy');
    assert.equal(at(state).get('tab'), null);
  }
});

test('a drawing choice followed by menu dismissal and a drag uses the visible Surface', async () => {
  let now = 0, drawing = 'boy', shown = true, open = false, toggles = 0, starts = 0;
  const runner = createReproRunner({
    now: () => now, requestAnimationFrame: cb => cb(now += 16),
    setTimeout: (cb, ms) => { now += ms; cb(); }, getMainTab: () => 'pattern', isShown3: () => shown,
    surfaceViews: { front: () => drawing, set: id => (drawing = id) },
    document: { getElementById: id => id === 'sv-key' && {
      getAttribute: () => String(open), click() { open = !open; toggles++; },
    } },
    getSurfaceEl: () => ({ dispatchEvent(e) { if (e.type === 'pointerdown') starts++; } }),
  });
  const drag = { op: 'surface-drag', t: 20, dt: 60 };
  const go = trace => runner.run({ ...ep, diagnostics: { surfaceView: 'roman' }, trace }, { mount: false, settleAfterMs: 0 });
  const choose = { op: 'surface-view', t: 0, dt: 0, to: 'roman' };
  assert.equal((await go([drag])).status, 'unsupported');
  assert.equal((await go([choose, { op: 'surface-views', to: 'close', t: 10, dt: 0 }, drag])).parity, 'full');
  assert.deepEqual([drawing, toggles, open, starts], ['roman', 2, false, 1]);
  shown = false;
  for (const op of ['surface-drag', 'surface-turn', 'wheel', 'zoom-pinch']) {
    assert.equal((await go([{ ...drag, op, target: 'surface' }])).status, 'unsupported');
  }
  assert.equal(starts, 1);
});

test('replay checks each selected end and never invents a cut from an old button press', async () => {
  let now = 0, ends = '', cuts = 0;
  const runner = createReproRunner({
    now: () => now, requestAnimationFrame: cb => cb(now += 16),
    setTimeout: (cb, ms) => { now += ms; cb(); }, getView: () => ({ decomposing: true }),
    cutSelection: () => ends,
    chooseEnd: token => {
      if (token === 'clear') ends = '';
      else if (['a', 'A', '0', '1'].includes(token)) ends = ends.includes(token) ? ends.replace(token, '') : (ends + token).slice(-2);
      else return false;
      return true;
    },
    applyCut() { cuts++; ends = ''; return true; },
  });
  const press = { op: 'cut', label: 'cut' };
  const select = (cutId, to) => ({ op: 'cut-select', cutId, to: 's=' + to });
  const apply = { op: 'cut', label: 'apply', cutId: '01' };
  const startUrlHash = 'k=o**&p=aAd.dbc&c=2_0_1&dec=1';
  const run = (trace, urlHash = startUrlHash + '&s=aA') => runner.run({ ...ep, startUrlHash, urlHash,
    trace: trace.map((step, i) => ({ ...step, t: i * 10, dt: 0 })) }, { mount: false, settleAfterMs: 0 });
  assert.equal((await run([press])).parity, 'partial');
  assert.deepEqual([ends, cuts], ['aA', 0]);
  assert.equal((await run([press], 'k=o**&p=other&s=aA')).status, 'unsupported');
  assert.equal((await run([apply])).status, 'unsupported');
  const exact = await run([select('a', 'A'), select('clear', ''), select('0', '0'), select('1', '01'), apply]);
  assert.equal(exact.parity, 'full');
  assert.deepEqual([ends, cuts], ['', 1]);
  assert.equal((await run([select('x', 'x')])).status, 'unsupported');
  assert.equal((await run([select('1', '0')])).status, 'unsupported');
});

test('late WebKit starts stay on the recording when replayed without a WebKit clock', async () => {
  const record = { ...ep, skips: 0, diagnostics: { webkitBegunLate: 2 } };
  const res = await replay(record);
  assert.equal(res.original.webkitBegunLate, 2);
  assert.equal(res.replay.webkitBegunLate, undefined);
  assert.match(formatReproReport(1, 1, record, { original: { skips: 0 } }), /Late WebKit starts · recorded 2 · replay unknown/);
  assert.doesNotMatch(formatReproReport(1, 1, ep, { original: {} }), /Late WebKit/);
});

test('a cold replay also reports preparation time before there are two draws', async () => {
  for (const ready of [false, true]) {
    let t = 0, finish;
    const waiting = new Promise(resolve => { finish = resolve; });
    const result = await createReproRunner({
      now: () => t, requestAnimationFrame: cb => cb(t += 16),
      setTimeout: (cb, ms) => { t += ms; if (ready) finish(); cb(); },
      pendingShaders: () => waiting,
    }).run(ep, { mount: false, settleAfterMs: 0 });
    assert.equal(result.status, 'done');
    if (ready) assert.ok(result.replay.shadersReadyMs > 0);
    else assert.equal(result.replay.shadersReadyMs, null);
    assert.match(formatReproReport(1, 1, ep, result), ready ? /preparation continued/ : /preparation was still pending/);
  }
});

test('longest replay gap retains its own endpoints through long and overlapping traces', async () => {
  const run = async (stream, events, coldStartEvents, frames) => {
    let t = 0;
    return createReproRunner({
      now: () => t, requestAnimationFrame: cb => cb(t += 16),
      setTimeout: (cb, ms) => { t += ms; cb(); },
      getSync: () => ({ events, coldStartEvents }),
      getLatency: () => ({ drawGap: { t: 310, stream, dt: 233.3, targetBeatMs: 16.67 } }),
      getPerfFrames: () => frames,
    }).run({ ...ep, durationMs: 5300 }, { mount: false, settleAfterMs: 0 });
  };
  const clockTiming = { at: 310, drawGapMs: 233.3, prevWorkMs: 1.6, callback: 'none' };
  const after = { tRaf: 310, scriptTotalMs: 2.1, stages: { scene: 0, 'disc.draw': 1.4 } };
  const res = await run('pattern', [{ clockTiming }], [], [
    { tRaf: 76.7, scriptTotalMs: 1, stages: { a: 0.2, b: 0.75 }, meta: { unrelated: true } },
    after, ...Array.from({ length: 200 }, (_, i) => ({ tRaf: 327 + i * 16, scriptTotalMs: 8 })),
  ]);
  assert.deepEqual(res.replay.gapTiming, {
    endMs: 278, prevWorkMs: 1.6, callback: 'none',
    before: { scriptMs: 1, stage: 'b', stageMs: 0.75 },
    after: { scriptMs: 2.1, stage: 'disc.draw', stageMs: 1.4 },
  });
  const report = formatReproReport(1, 1, ep, recordingResult(ep, res));
  assert.match(report, /Replay gap ended at 278 ms · intervening callback none · prior frame work 1.6 ms .*disc.draw 1.4 ms/);
  const cold = await run('shape', [{ clockTiming: { ...clockTiming, drawGapMs: 50 } }],
    [{ at: 310, clockMs: 233.3 }], [{ tRaf: 260, scriptTotalMs: 9 }, after]);
  assert.deepEqual(cold.replay.gapTiming, { endMs: 278, coldStart: true, after: res.replay.gapTiming.after });
});

test('motion observations cover the trace only and close even after a failed snapshot', async () => {
  let t = 0, paused = false, fail = false;
  const calls = [];
  const observed = { panDrift: { samples: 3 }, jetMotion: { frames: 6 }, sceneAlerts: [] };
  const runner = createReproRunner({
    now: () => t, requestAnimationFrame: cb => cb(t += 16),
    setTimeout: (cb, ms) => { t += ms; cb(); },
    skipLog: { beginReplay() { paused = true; } },
    resetMetrics() { calls.push(['reset', t]); },
    getSync: () => ({ frames: t < 600 ? 6 : 42, skips: 1, stood: { hz: 60, ms: 100, by: [1, 4, 1, 0, 0] } }),
    getLatency: () => ({ n: 5, fps: t < 600 ? 60 : 30, recentFps: 20,
      drawGap: { stream: 'pattern', dt: 44, targetBeatMs: 1000 / 60 } }),
    beginMotionReplay() {
      assert.ok(paused);
      calls.push(['begin', t]);
      return {
        detach() { calls.push(['detach', t]); },
        snapshot() {
          calls.push(['snapshot', t]);
          if (fail) throw new Error('missing context');
          return observed;
        },
        close() { calls.push(['close', t]); },
      };
    },
  });
  const run = () => runner.run(ep, { mount: false, settleAfterMs: 600 });
  const first = await run();
  assert.equal(first.status, 'done');
  assert.deepEqual(calls, [['reset', 32], ['begin', 32], ['detach', t - 600], ['snapshot', t], ['close', t]]);
  assert.ok(calls[2][1] >= 132);
  assert.equal(first.replayedFrames, 6);
  assert.equal(first.replay.drawIntervals, 5);
  assert.equal(first.replay.fps, 60);
  assert.equal(first.replay.fpsMotion, 50);
  assert.deepEqual(first.replay.drawGap, { source: 'pattern', durationMs: 44, thresh: 33.33 });
  const result = recordingResult(ep, { ...first, hostLoad: { highCpu: false, headless: true } });
  assert.deepEqual(result.timingCautions, ['headless-replay']);
  assert.match(formatReproReport(1, 1, ep, result), /Motion rate from picture holds · recorded unknown · replay 50 fps/);
  for (const [name, value] of Object.entries(observed)) {
    assert.deepEqual(first.replay[name], value);
    assert.equal(first.original[name], undefined);
  }
  fail = true;
  assert.equal((await run()).status, 'error');
  assert.deepEqual(calls.slice(5).map(([op]) => op), ['reset', 'begin', 'detach', 'snapshot', 'close']);
  const empty = await replay(ep);
  assert.equal(empty.replay.fps, null);
  assert.match(formatReproReport(1, 1, ep, empty), /Replay:.*unknown fps/);
});

test('zero-skip replay reports visual observations separately from unmeasured or trimmed evidence', async () => {
  let t = 0, n = 0;
  const runner = createReproRunner({
    now: () => t, requestAnimationFrame: cb => cb(t += 16),
    setTimeout: (cb, ms) => { t += ms; cb(); },
    getFidelity: () => (n++ % 2 === 0
      ? { generation: n, readbacks: 18, droppedComparisons: 9, copyChecks: 8, unalignedChecks: 3, visibleCopyChecks: 2, patternViewportFits: 4, surfaceViewportFits: 1,
        surfaceAliasQueued: 2, surfaceAliasChecks: 1, surfaceAliasRisks: 1 }
      : { generation: n === 2 ? 1 : 4, readbacks: 24, droppedComparisons: 11, blankProbes: 1,
        patternViewportFits: 6, surfaceViewportFits: 1,
        surfaceAliasQueued: 5, surfaceAliasChecks: 3, surfaceAliasRisks: 1,
        copyChecks: 25, unalignedChecks: 5, visibleCopyChecks: 10, pops: 3, events: [{ kind: 'flicker-pop' }, { kind: 'flicker-pop' }], anomalyCount: 0, anomalies: [] }),
  });
  const record = { ...ep, skips: 0, pops: 42, popEvents: [{ kind: 'scrolls-copies' }],
    nearMissPops: [{ kind: 'ignored' }], fidelity: { blankProbes: 0 } };
  const go = () => runner.run(record, { mount: false, settleAfterMs: 0 });
  const first = await go();
  assert.deepEqual(first.original.visual, { pops: 42, popKinds: ['scrolls-copies'], blankProbes: 0 });
  assert.deepEqual(first.replay.visual, { pops: 3, popKinds: ['flicker-pop'], anomalyCount: 0, blankProbes: 1,
    popReadbacks: 6, droppedComparisons: 2, copyChecks: 17, unalignedChecks: 2, visibleCopyChecks: 8, patternViewportFits: 2, surfaceViewportFits: 0,
    surfaceAliasQueued: 3, surfaceAliasChecks: 2, surfaceAliasRisks: 0 });
  assert.equal((await go()).replay.visual.resetDuringRun, true);
  const text = formatReproReport(1, 1, record, first);
  assert.match(text, /Recorded visual checks .*42 pops.*scrolls-copies.*\nThe recorded pops are of the old rule\. .*do not compare/);
  assert.doesNotMatch(formatReproReport(1, 1, { ...record, popRule: 2 }, first), /old rule/);
  assert.ok(text.includes('17 copy comparisons (2 unaligned), 8 with visible copies'));
  assert.ok(text.includes('upper outline · 2/3 crops read · 0 with aliasing risk'));
  assert.match(text, /Replay visual checks .*confirmed viewport fits · Pattern 2 · Surface 0/);
  assert.match(text, /Replay visual checks .*3 pops.*2 comparisons dropped.*flicker-pop/);
  assert.doesNotMatch(text, /ignored/);
  const older = formatReproReport(1, 1, record, { status: 'done', replay: { skips: 0 } });
  assert.match(older, /Replay visual checks · unavailable/);
});

test('a recorded entry verifies the loaded view and observes motion after the last input', async () => {
  const view = { sig: 'oooo', print: 'scrolls', chart: 'disc' };
  for (const [op, to] of [['print', view.print], ['chart', view.chart], ['orbifold', view.sig]]) {
    let now = 0;
    const runner = createReproRunner({
      now: () => now, requestAnimationFrame: cb => cb(now += 16),
      setTimeout: (cb, ms) => { now += ms; cb(); }, getView: () => view,
      getFidelity: () => ({ pops: now >= 2000 ? 1 : 0 }),
    });
    const entry = { op, to, t: 0, dt: 0 };
    const run = (step, maxDurationMs) => runner.run({ ...ep, durationMs: 2001, trace: [step,
      { op: 'idle', t: 501, dt: 86 }] }, { mount: false, settleAfterMs: 600, maxDurationMs });
    const full = await run(entry);
    assert.equal(full.replayedDurationMs, 2001);
    assert.equal(full.parity, 'full');
    assert.equal(full.replay.visual.pops, 1);
    now = 0;
    const capped = await run(entry, 1500);
    assert.equal(capped.replayedDurationMs, 1500);
    assert.equal(capped.parity, 'partial');
    assert.equal(capped.replay.visual.pops, 0, 'settling after the run cannot add visual observations');
    assert.equal((await run({ ...entry, t: 1 })).parity, 'full');
    for (const invalid of [{ to: 'other' }, { chart: 'other' }, { t: 300 }]) {
      assert.equal((await run({ ...entry, ...invalid })).status, 'unsupported');
    }
  }
});

test('marks replay sets each state explicitly and reports refused or malformed controls', async () => {
  let t = 0, enabled = false;
  const seen = [];
  const opts = { now: () => t, requestAnimationFrame: cb => cb(t += 16),
    setTimeout: (cb, ms) => { t += ms; cb(); }, marksOn: () => enabled,
    setMarks: on => { enabled = on; seen.push(on); } };
  const run = (deps, values) => createReproRunner(deps).run({ ...ep, skips: 0,
    trace: values.map((to, i) => ({ op: 'marks', t: 10 * i, dt: 0, to })) },
    { mount: false, settleAfterMs: 0 });
  const result = await run(opts, ['off', 'on', 'off']);
  assert.deepEqual(result.executedActions, ['marks', 'marks', 'marks']);
  assert.deepEqual(seen, [false, true, false]);
  for (const change of [{ setMarks: undefined }, { marksOn: undefined }, { setMarks() {} }]) {
    assert.equal((await run({ ...opts, ...change }, ['on'])).missingOp, 'marks');
  }
  assert.equal((await run(opts, ['toggle'])).missingOp, 'marks');
  assert.equal(seen.length, 3);
});

test('replay compares estimated ghosting across all samples without requiring generator marks', async () => {
  let t = 0;
  const runner = createReproRunner({
    now: () => t, requestAnimationFrame: cb => cb(t += 16),
    setTimeout: (cb, ms) => { t += ms; cb(); },
    getFidelity: () => ({ generation: 3, ghost: t === 32 ? { generation: 7, samples: 0 } : {
      generation: 7, samples: 6, ghostFrames: t > 200 ? 2 : 0, maxScore: 0.128, stepPx: 32.5,
      movingFrames: 4, shutterCoveredFrames: 3,
    } }),
  });
  const original = { ghostSamples: 228, ghostFrames: 8, ghostMax: 0.498, ghostStepPx: 457,
    ghostMovingFrames: 228, ghostShutterFrames: 227, shutterCoveredPct: 100, ghostLostDetail: true };
  const record = { ...ep, frames: 228, print: 'jets', fidelity: original };
  const result = await runner.run(record, { mount: false });
  assert.deepEqual(result.original.visual, { ...original, shutterCoveredPct: 99.56 });
  assert.deepEqual(result.replay.visual, { ghostSamples: 6, ghostFrames: 0, ghostMax: 0.128, ghostStepPx: 32.5,
    ghostMovingFrames: 4, ghostShutterFrames: 3, shutterCoveredPct: 75 });
  const text = formatReproReport(1, 1, record, result);
  assert.match(text, /Recorded estimated ghosting · 8 of 228 samples at risk \(partial\).*peak score 0.498.*largest step 457 CSS px.*227\/228/);
  assert.match(text, /Replay estimated ghosting · 0 of 6 samples at risk.*3\/4/);
  assert.doesNotMatch(text, /generator marks/);
});

test('15764 shape on an older runner preserves ghost peaks and marks all nine missing wheel paths', () => {
  const old = { status: 'done', parity: 'full', partial: false, original: { visual: { pops: 1 } } };
  const fidelity = { ghostMax: 1.2, ghostStepPx: 481.96, shutterCoveredPct: 100 };
  const trace = Array.from({ length: 9 }, (_, i) => ({ op: 'wheel', t: i * 100, dt: 40, events: 3, dx: 0, dy: 120 }));
  const record = { print: 'jets', trace, fidelity };
  const result = recordingResult(record, old);
  assert.deepEqual(result.original.visual, { pops: 1, ...fidelity });
  assert.equal(result.parity, 'partial');
  assert.equal(result.partialReason, 'wheel path unavailable, using totals');
  const report = formatReproReport(1, 1, record, old);
  assert.match(report, /done\/partial/);
  assert.match(report, /Wheel path unavailable in 9 batches/);
  assert.match(report, /Recorded estimated ghosting · sample count unknown · peak score 1.2 · largest step 481.96 CSS px · reported shutter coverage 100% \(count unknown\)/);
  assert.doesNotMatch(report, /0 of .* samples at risk/);
  assert.deepEqual(visualReadings({ ghostMax: 0, ghostStepPx: 0, shutterCoveredPct: 100 }), {});
  assert.deepEqual(visualReadings({ ghostMax: 0, ghostStepPx: 50, shutterCoveredPct: 100 }), { visual: { ghostStepPx: 50 } });
  assert.deepEqual(visualReadings({ ghostMax: 1.2, ghostStepPx: -1 }), { visual: { ghostMax: 1.2 } });
  assert.deepEqual(visualReadings({ fidelity: { ghostMax: 9, ghostStepPx: Infinity } }), {});
});

test('the CLI qualifies missing and combined wheel paths even if an older bundle said full', () => {
  const old = { status: 'done', parity: 'full', partial: false };
  for (const op of ['wheel', 'zoom']) {
    const step = { op, t: 0, dt: 12, dx: 0, dy: 6 };
    const wheelPath = [[0, 0, 4], [12, 0, 2]];
    const combined = { ...step, events: 3, wheelPath, wheelTruncated: true };
    assert.equal(recordingResult({ trace: [combined] }, old).partialReason, 'wheel inputs coalesced');
    const invalid = { ...combined, dy: 10 };
    assert.match(formatReproReport(1, 1, { trace: [invalid] }, old), /done\/partial[\s\S]*Wheel path unavailable in 1 batch\./);
    const exact = { trace: [step, { ...step, events: 1 }, { ...step, events: 2, wheelPath }] };
    assert.equal(recordingResult(exact, old).parity, 'full');
    assert.doesNotMatch(formatReproReport(1, 1, exact, old), /Wheel path unavailable/);
  }
});

test('older replay bundles can recover the recorded ghost window without inventing motion coverage', () => {
  const old = { status: 'done', original: { visual: { pops: 2 } }, replay: { skips: 0 } };
  const measured = { ghostSamples: 5, ghostFrames: 0, ghostMax: 0, ghostStepPx: 14, shutterCoveredPct: 100 };
  assert.deepEqual(recordingResult(measured, old).original.visual, { pops: 2, ...measured });
  const text = formatReproReport(1, 1, measured, old);
  assert.match(text, /Recorded estimated ghosting · 0 of 5 samples at risk.*reported shutter coverage 100% \(count unknown\)/);
  assert.match(text, /Replay estimated ghosting · unavailable/);
  const none = { ...measured, ghostSamples: 0 };
  assert.deepEqual(visualReadings(none), { visual: { ghostSamples: 0 } });
  assert.match(formatReproReport(1, 1, none, old), /0 samples · risk unavailable/);
  for (const extra of [{ ghostMovingFrames: 0, ghostShutterFrames: 0 }, { ghostStepPx: 2 }, { ghostStepPx: null }]) {
    assert.equal(visualReadings({ ...measured, ...extra }).visual.shutterCoveredPct, undefined);
  }
  assert.equal(visualReadings({ ...measured, shutterCoveredPct: 0 }).visual.shutterCoveredPct, 0);
});

test('ghost totals require a complete valid window and an uninterrupted replay baseline', () => {
  const counts = { ghostSamples: 10, ghostFrames: 2 };
  for (const change of [{ ghostFrames: -1 }, { ghostFrames: 11 }, { ghostSamples: 3.5 }, { ghostFrames: '0' },
    { ghostSamples: undefined }, { ghostFrames: undefined }, { ghostSamples: 0 }]) {
    assert.deepEqual(visualReadings({ ...counts, ...change }), {});
  }
  assert.deepEqual(visualReadings({ ...counts, ghostLostDetail: 'false', ghostMax: Infinity, ghostStepPx: -2,
    ghostMovingFrames: 7, ghostShutterFrames: 10, shutterCoveredPct: 90 }), { visual: counts });
  const start = { generation: 1, ghost: { generation: 5, samples: 0 } };
  const end = { generation: 1, ghost: { generation: 5, samples: 10, ghostFrames: 2,
    movingFrames: 0, shutterCoveredFrames: 0, shutterCoveredPct: 100 } };
  assert.deepEqual(visualReadings(end), {}, 'a running meter alone supplies no window');
  assert.equal(visualReadings(end, start).visual.shutterCoveredPct, undefined);
  assert.deepEqual(visualReadings(end, { ghost: start.ghost }), {}, 'missing meter generation');
  for (const change of [{ samples: 1 }, { serial: 2 }, { ghostFrames: 1 }, { movingFrames: 1 }, { generation: null }]) {
    assert.deepEqual(visualReadings(end, { ...start, ghost: { ...start.ghost, ...change } }), {});
  }
  const reset = visualReadings({ ...end, ghost: { ...end.ghost, generation: 6 } }, start);
  assert.deepEqual(reset.visual, { ghostResetDuringRun: true });
  assert.match(formatReproReport(1, 1, counts, { replay: reset }), /Replay estimated ghosting · unavailable after meter reset/);
  assert.deepEqual(visualReadings({ ...end, generation: 2 }, start), { visual: { resetDuringRun: true } });
});

test('a marks toggle before flush keeps the original and replay draw windows separate', () => {
  const marks = { samples: 12, drawn: 8, empty: 2, sharp: 6, exposed: 1, ghostFrames: 4 };
  const record = { ui: { marksOn: false }, fidelity: { ghostFrames: 6, ghostSamples: 15, ghostLostDetail: true,
    generatorMarks: { ...marks, extra: 'discard' } } };
  const start = { generation: 1, ghost: { generation: 2, samples: 0 } };
  const live = { ...marks, sharp: 0, exposed: 8, ghostFrames: 0 };
  const end = { generation: 1, ghost: { generation: 2, samples: 13, ghostFrames: 0, generatorMarks: live } };
  const original = visualReadings(record), replay = visualReadings(end, start);
  assert.deepEqual(original.visual.generatorMarks, marks);
  assert.deepEqual(replay.visual.generatorMarks, live);
  assert.equal(visualReadings(end).visual, undefined, 'a legacy running total is not an episode');
  assert.equal(visualReadings(end, end).visual, undefined, 'unreset replay');
  assert.equal(visualReadings({ ...end, generation: 2 }, start).visual.generatorMarks, undefined);
  const text = formatReproReport(1, 1, record, { status: 'done', original, replay });
  assert.match(text, /Recorded generator marks · 12 samples \(partial\).*2 empty · 2 unverified.*6 sharp over blur.*4 at risk/);
  assert.match(text, /Replay generator marks .*0 sharp over blur · 8 exposed · 0 at risk/);
});

test('wheel summary relates a slow dispatch to the event pair for that gap, or says timing is unknown', () => {
  const batch = { op: 'wheel', events: 298, dt: 5063, t: 7701, maxGapMs: 60 };
  const other = { op: 'zoom', events: 8, t: 300, dt: 500, maxGapMs: 30, gapAtMs: 70, gapEventMs: 30, gapDispatchMs: 0 };
  const report = step => formatReproReport(1, 1, { ...ep, trace: [other, step] }, { status: 'done', parity: 'full' });
  assert.match(report(batch), /Recorded wheel dispatch gap · 60 ms · event timing unknown/);
  assert.match(report({ ...batch, gapAtMs: 2444, gapEventMs: 16, gapDispatchMs: 45 }),
    /60 ms at episode \+10145 ms · browser events 16 ms apart · later event waited 45 ms/);
});

test('CPU pressure is a caution about timing, independent of action parity and visual observations', async () => {
  const clean = { status: 'done', parity: 'full', replay: { visual: { pops: 8 } } };
  const pressure = { diagnostics: { loadContext: { v: 1, cpuStatus: 'observed', cpuPeak: 'serious' } } };
  const busy = { ...clean, hostLoad: { highCpu: true } };
  assert.equal(recordingResult({}, clean).timingCautions, undefined);
  assert.deepEqual(recordingResult(pressure, clean).timingCautions, ['recorded-cpu-pressure']);
  assert.deepEqual(recordingResult({}, busy).timingCautions, ['replay-host-busy']);
  const both = recordingResult(pressure, busy);
  assert.deepEqual(both.timingCautions, ['recorded-cpu-pressure', 'replay-host-busy']);
  assert.equal(both.replay.visual.pops, 8);
  assert.equal(both.parity, 'full');
  assert.match(formatReproReport(1, 1, pressure, clean), /Timing uncertain.*recorded-cpu-pressure/);
});

test('finishing all remaining actions cannot make a trimmed recording complete', async () => {
  const original = await replay(ep);
  assert.equal(original.parity, 'full');
  assert.equal(recordingResult(ep, original), original);
  const metadataOnly = { v: 1, reason: 'outbox', originalBytes: 410000, traceDropped: 0, swipesDropped: 0,
    anomaliesDropped: 0, popsDropped: 0, skipsDropped: 0 };
  for (const recording of [{ ...ep, diagnostics: { transportTrim: trim } }, { ...ep, transportTrim: metadataOnly }]) {
    const result = await replay(recording);
    assert.equal(result.status, 'done');
    assert.deepEqual(result.executedActions, original.executedActions);
    assert.equal(result.parity, 'partial');
    assert.equal(result.partial, true);
    assert.match(result.partialReason, /recording trimmed/);
    assert.equal(recordingResult(recording, result).partialReason, result.partialReason);
  }
});

test('transport trimming preserves caps and unsupported inputs', async () => {
  const recording = { ...ep, diagnostics: { transportTrim: trim } };
  const capped = await replay(recording, { maxDurationMs: 25 });
  assert.match(capped.partialReason, /capped at 25 ms.*recording trimmed/);
  const unsupported = await replay({ ...recording, trace: [{ op: 'unknown-input' }] });
  assert.equal(unsupported.parity, 'unsupported');
  assert.equal(unsupported.missingOp, 'unknown-input');
  const report = formatReproReport(1, 1, recording, unsupported);
  assert.match(report, /UNSUPPORTED/);
  assert.match(report, /PARTIAL REPLAY/);
});

test('CLI text, JSON and saved fixtures retain only validated recording omissions even on old bundles', () => {
  const old = { status: 'done', parity: 'full', partial: false };
  for (const reason of ['request', 'outbox']) {
    const transportTrim = { ...trim, reason, extra: 'discard-me' };
    for (const raw of [{ ...ep, diagnostics: { transportTrim } }, { ...ep, transportTrim }]) {
      const fixture = sanitizeEpisodeFixture(raw);
      const json = JSON.stringify(recordingResult(fixture, old));
      const result = JSON.parse(json);
      assert.equal(result.parity, 'partial');
      assert.equal(result.partial, true);
      assert.deepEqual(result.transportTrim, { ...trim, reason });
      const report = formatReproReport(1, 1, raw, old);
      assert.match(report, /done\/partial/);
      assert.match(report, /79000 bytes.*trace 1, swipes 2, anomalies 3, pops 4, skips 5/);
      assert.ok(report.includes('recording trimmed (' + reason + ')'));
      assert.match(report, /does NOT clear device report/);
      assert.doesNotMatch(JSON.stringify(fixture) + report + json, /discard-me/);
    }
  }
  for (const change of [{ reason: 'discard-me' }, { traceDropped: 'discard-me' }, { skipsDropped: -1 }, { v: 2 }]) {
    const malformed = { ...ep, diagnostics: { transportTrim: { ...trim, ...change } } };
    assert.equal(recordingResult(malformed, old), old);
    assert.doesNotMatch(JSON.stringify(sanitizeEpisodeFixture(malformed)), /discard-me/);
  }
});

test('ring replay keeps new observations separate from an unmeasured visit', () => {
  const view = { chart: 'ring', print: 'jets', frames: 120, visiblePanes: 'pattern' };
  const join = { v: 1, copies: 8, period: 15, colors: 3, moved: 3, steps: 5, shift: 3,
    probes: 3, rows: 96, jumps: 22, hits: 2 };
  const result = { original: { ringWrap: join }, replay: { ringWrap: { ...join, extra: 1 } } };
  const run = recordingResult(view, result);
  assert.equal(run.original.ringWrap, undefined);
  assert.deepEqual(run.replay.ringWrap, join);
  assert.match(formatReproReport(1, 1, view, result), /Ring join · recorded unmeasured\nRing join · replay 8 base copies.*22 of 96/);
  for (const recorded of [{ ...view, ringWrap: join }, { ...view, diagnostics: { ringWrap: join } }]) {
    assert.deepEqual(recordingResult(recorded, {}).original.ringWrap, join);
    assert.equal(recordingResult({ ...recorded, visiblePanes: 'surface' }, result).original.ringWrap, undefined);
  }
  assert.equal(recordingResult({ ...view, chart: 'strip' }, result).replay.ringWrap, undefined);
});

test('dye well replay uses actual counts including zero and refuses unavailable stops', async () => {
  let now = 0;
  const writes = [];
  const runner = createReproRunner({
    now: () => now, requestAnimationFrame: cb => cb(now += 16),
    setTimeout: (cb, ms) => { now += ms; cb(); },
    jetWells(n) { if (![0, 4, 44].includes(n)) return null; writes.push(n); return { count: n }; },
  });
  const run = values => runner.run({ ...ep, trace: values.map((to, i) => ({ op: 'wells', t: i * 10, to })) },
    { mount: false, settleAfterMs: 0 });
  assert.equal((await run([4, 0, 44])).parity, 'full');
  for (const n of [-1, 0.5, '', null, 2]) assert.equal((await run([n])).status, 'unsupported');
  assert.deepEqual(writes, [4, 0, 44]);
});

test('Jets turbulence round trips all slider stops as a single bounded replay event', async () => {
  const { JET_TRAILS, JET_KICK, defaultJetStyle, jetStyleToken, parseJetStyle } = await import('../src/jet-style.js');
  const { formatUiEventStep } = await import('../src/skip-log-format.js');
  let now = 0;
  const writes = [];
  const runner = createReproRunner({
    now: () => now, requestAnimationFrame: cb => cb(now += 16),
    setTimeout: (cb, ms) => { now += ms; cb(); },
    jetStyle(style) { writes.push(style); return style; },
  });
  const run = trace => runner.run({ ...ep, trace }, { mount: false, settleAfterMs: 0 });
  const values = JET_TRAILS.map(trail => ({ ...JET_KICK, trail }));
  const trace = values.map((to, i) => formatUiEventStep('jetStyle', { from: defaultJetStyle(), to }, i * 10, 0));
  assert.equal(trace[0].from, '0_28_1_2.56_0');
  assert.equal(trace[1].to, '12_28_2.5_0.7_1');
  assert.equal((await run(trace)).parity, 'full');
  const token = jetStyleToken(JET_KICK);
  for (const to of ['', token + '0', 'NaN_28_1_0_1', '25_28_1_0_1', '0_27_1_0_1', '6_28_4.25_0_0', '6_28_1_1_0', '6_28_1_0_2']) {
    assert.equal(parseJetStyle(to), null);
    assert.equal((await run([{ op: 'jetStyle', to, t: 0 }])).status, 'unsupported');
  }
  assert.deepEqual(writes, values);
  // (a record from before Sat 26 Dec 2026 tells the swirl that stood there, which nobody had asked for: it is played as the look's own now, and is no gap)
  assert.equal((await run([{ op: 'jetStyle', to: '6_28_2.75_2.56_0', t: 0 }])).parity, 'full');
  assert.deepEqual(writes.at(-1), { ...defaultJetStyle(), kick: 2.75 });
  assert.equal((await run([{ op: 'jetStyle', to: '06_28_1_2.56_0', t: 0 }])).parity, 'full');
  assert.equal(writes.at(-1).curl, 6);
});

test('a delayed wheel report replays between the original marks changes and keeps its trace index', async () => {
  // A wheel is written when the burst ends. The next press may already
  // have been recorded even though the wheel started and ended before it.
  const trace = [
    { op: 'marks', t: 5, to: 'on' },
    { op: 'marks', t: 70, to: 'off' },
    { op: 'wheel', t: 20, dt: 20, events: 2, dy: 8, dx: 0, wheelPath: [[0, 0, 3], [20, 0, 5]] },
    { op: 'wheel', t: 70, dt: 10, events: 2, dy: -8, dx: 0, wheelPath: [[0, 0, -3], [10, 0, -5]] },
  ];
  const run = async opts => {
    let now = 0, on = false;
    const states = [];
    const runner = createReproRunner({
      now: () => now, requestAnimationFrame: cb => cb(now += 16),
      setTimeout: (cb, ms) => { now += ms; cb(); },
      setMarks: value => { on = value; }, marksOn: () => on,
      getPatternEl: () => ({
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 200 }),
        dispatchEvent: e => states.push([on, e.deltaY]),
      }),
    });
    const res = await runner.run({ ...ep, trace }, { mount: false, settleAfterMs: 0, ...opts });
    return { res, states };
  };
  const { res, states } = await run();
  assert.deepEqual(states, [[true, 3], [true, 5], [false, -3], [false, -5]]);
  assert.deepEqual(res.timeline.steps.map(s => s.index), [0, 2, 1, 3]);
  assert.equal(res.parity, 'full');
  assert.deepEqual(res.timeline.overlaps, []);
  const capped = await run({ maxDurationMs: 60 });
  assert.deepEqual(capped.states, states.slice(0, 2));
  assert.deepEqual(trace.map(s => s.t), [5, 70, 20, 70]);

  // A command inside the burst still has to wait for its final sample.
  trace[1].t = 30;
  const overlap = await run();
  assert.equal(overlap.res.timeline.overlaps[0].overlapMs, 10);
  assert.equal(overlap.res.parity, 'partial');
  assert.match(overlap.res.partialReason, /overlapping wheel/);
});

test('late paired contact records keep their source index when they run before a later action', async () => {
  const trace = [{ op: 'idle', t: 85, dt: 10 }, ...turn.trace];
  const { events, result } = await runContacts({ ...turn, trace });
  assert.equal(result.parity, 'full');
  assert.deepEqual(result.timeline.steps.map(s => s.index), [1, 0]);
  assert.equal(result.timeline.steps[0].touchPair, 5);
  assert.deepEqual(events, (await runContacts(turn)).events);
});

test('untimed legacy steps separate timed groups and tied timestamps retain file order', async () => {
  const trace = [50, 40, undefined, 20, 10, 10].map(t => ({ op: 'idle', t, dt: 1 }));
  const result = await replay({ ...ep, trace });
  assert.deepEqual(result.timeline.steps.map(s => s.index), [1, 0, 2, 4, 5, 3]);
});
