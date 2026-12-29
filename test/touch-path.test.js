// Two fingers on the pattern can turn, zoom and pan in the same frame.
// Exercise the real logger and collector locally, including a seal during a turn.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSkipLogger } from '../src/skip-log.js';
import { createReproRunner, replayParity } from '../src/repro.js';
import { normalizeIngestPayload } from '../collector/src/stats-ingest.js';
import { rowToEpisode } from '../collector/src/stats-episodes.js';
import { validTouchPath } from '../collector/src/touch-path.js';
import { pick } from '../tools/lib/devices.mjs';

function rig(t, device = 'ipad-chrome') {
  const rect = { left: 61, top: 25, ...pick(device)[0].viewport };
  let clock = 0, frames = 0;
  const logger = createSkipLogger({
    attachLifecycle: false, storage: null, now: () => 1797287740000 + clock, perfNow: () => 1000 + clock,
    getSync: () => ({ skips: 0, frames, clockHz: 120, events: [] }),
    getView: () => ({ sig: '238', kind: 'H', print: 'jets', chart: 'disc', zoom: 1, url: '#k=238' }),
  });
  const canvas = new EventTarget();
  logger.attachGestureCapture({ patternEl: canvas, getPatternRect: () => rect });
  logger.onViewChange('init');
  t.after(() => logger.close());
  const send = (type, at, id, u, v) => {
    clock = at;
    const event = Object.assign(new Event('pointer' + type), {
      pointerId: 8010 + id, pointerType: 'touch',
      clientX: rect.left + u * rect.width, clientY: rect.top + v * rect.height,
    });
    Object.defineProperty(event, 'timeStamp', { value: 1000 + at - 2 });
    canvas.dispatchEvent(event);
  };
  const draw = at => {
    clock = at;
    frames++;
    logger.noteFrameRendered();
    logger.noteCameraFrame(0, 0.1);
  };
  const seal = () => {
    draw(clock + 10);
    const raw = logger.flush('manual');
    const payload = normalizeIngestPayload(JSON.stringify(raw));
    assert.ok(payload.ok, payload.error);
    return rowToEpisode(payload.items[0].episode);
  };
  return { send, draw, seal, logger, rect };
}

test('238 Jets, touch turn and pinch survive capture and ingest, then replay once at the recorded offsets', async t => {
  for (const device of ['ipad-chrome', 'ipad-safari', 'pixel-10']) {
    const { send, draw, seal, logger, rect } = rig(t, device);
    const events = [
      ['down', 10, 1, 0.25, 0.5], ['move', 13, 1, 0.251, 0.5],
      ['down', 19, 2, 0.75, 0.5], ['move', 26, 2, 0.7, 0.4],
      ['move', 30, 1, 0.35, 0.7], ['move', 58, 2, 0.75, 0.5],
      ['move', 62, 1, 0.25, 0.5], ['up', 71, 2, 0.75, 0.5], ['up', 95, 1, 0.25, 0.5],
    ];
    for (const event of events) {
      send(...event);
      if (event[1] === 30) {
        draw(34);
        logger.recordAction('turn');
        logger.recordZoom(0.84, 0.525, 0.55, true);
      }
    }
    const ep = seal();
    const touches = ep.trace.filter(s => s.op === 'drag');
    assert.equal(touches.length, 2);
    assert.ok(touches.every(validTouchPath));
    assert.equal(touches.filter(s => s.actualMs === 10 && s.ms === 2).length, 1);
    assert.equal(touches[0].touchSlot, 1);
    assert.equal(touches[1].touchSlot, 0);
    assert.ok(ep.trace.every(s => s.touchPair === touches[0].touchPair && !('pointerId' in s)));
    assert.equal(ep.trace.find(s => s.op === 'zoom-pinch').x, 0.525);
    const sent = [];
    let now = 0;
    const runner = createReproRunner({
      now: () => now, requestAnimationFrame: fn => fn(now),
      setTimeout(fn, ms) { now += ms; fn(); }, clearTimeout() {},
      getPatternEl: () => ({
        getBoundingClientRect: () => rect,
        dispatchEvent(e) {
          const unit = v => Math.round(v * 10000) / 10000;
          sent.push([e.type.slice(7), now, e.pointerId, unit((e.clientX - rect.left) / rect.width), unit((e.clientY - rect.top) / rect.height)]);
        },
      }),
    });
    const result = await runner.run({ trace: ep.trace, primaryAction: 'turn' }, { mount: false, settleAfterMs: 0 });
    assert.equal(result.parity, 'full', result.partialReason);
    assert.deepEqual(sent, events);
  }
});

test('separate pairs use separate pinch summaries and honor cancellation', t => {
  const { send, seal, logger } = rig(t);
  for (const shift of [0, 100]) {
    send('down', shift + 2, 1, 0.2, 0.4);
    send('down', shift + 4, 2, 0.8, 0.4);
    send('move', shift + 17, 2, 0.7, 0.4);
    logger.recordZoom(shift ? 0.9 : 0.8, 0.45, 0.4, true);
    send(shift ? 'cancel' : 'up', shift + 35, 1, 0.2, 0.4);
    send('up', shift + 44, 2, 0.7, 0.4);
  }
  const ep = seal();
  assert.deepEqual(ep.trace.filter(s => s.op === 'zoom-pinch').map(s => s.touchPair), [1, 2]);
  assert.equal(ep.trace.filter(s => s.cancelled === true).length, 1);
});

// (a zoom that is written down beside the taps would be made twice over by a replay: once of the taps, and once of itself)
test('two taps that bring the picture nearer are the two taps in the record, and no pinch beside them; the zoom that they came to is there', t => {
  const { send, draw, seal, logger } = rig(t);
  send('down', 20, 1, 0.4, 0.5); send('up', 70, 1, 0.4, 0.5); send('down', 170, 1, 0.402, 0.5); send('up', 220, 1, 0.402, 0.5);
  for (let i = 1; i <= 18; i++) { draw(220 + i * 16); logger.recordZoom(2 ** (i / 18), 0.402, 0.5, false, 'tap'); }
  const ep = seal(), ops = ep.trace.map(s => s.op);
  assert.equal(ep.trace.filter(s => s.op === 'zoom-pinch').length, 0, `${ops}`);
  assert.deepEqual(ep.trace.map(s => [s.touchPair, s.x ?? s.x0 ?? s.u]), [[undefined, 0.4], [undefined, 0.402]], JSON.stringify(ep.trace));
  assert.equal(ep.diagnostics.zoomRange.max, 2);
});

test('a lone drag and the first move with both fingers down keep separate camera clocks', t => {
  const { send, draw, seal } = rig(t);
  send('down', 1, 1, .2, .4);
  send('move', 5, 1, .4, .4);
  draw(8);
  send('down', 15, 2, .8, .4);
  send('move', 20, 1, .5, .4);
  draw(31);
  send('up', 35, 2, .8, .4);
  send('up', 37, 1, .5, .4);
  assert.deepEqual(seal().trace.map(s => [s.touchSlot, s.actualMs]), [[1, 13], [0, 5]]);
});

test('a wholly omitted turn after a complete pair makes just that episode partial', t => {
  const { send, seal } = rig(t);
  function pair(i) {
    send('down', i + 1, 1, .2, .4);
    send('down', i + 2, 2, .8, .4);
    send('move', i + 3, 1, .3, .5);
    send('up', i + 4, 1, .3, .5);
    send('up', i + 5, 2, .8, .4);
  }
  for (let i = 0; i < 25; i++) pair(i * 10);
  const ep = seal();
  assert.equal(ep.trace.length, 48);
  assert.ok(ep.trace.every(validTouchPath));
  const trim = ep.diagnostics.transportTrim;
  assert.deepEqual(trim, { v: 1, reason: 'capture', traceDropped: 2 });
  assert.equal(replayParity({ status: 'done' }, trim).parity, 'partial');
  pair(300);
  assert.equal(seal().diagnostics.transportTrim, undefined);
});

test('an interrupted, offscreen or oversized pair never exports a pretend complete path', t => {
  for (const mode of ['seal', 'outside', 'overflow', 'third']) {
    const { send, seal } = rig(t);
    send('down', 10, 1, 0.25, 0.5);
    send('down', 15, 2, 0.75, 0.5);
    send('move', 25, 1, mode === 'outside' ? -0.1 : 0.2, 0.51);
    if (mode === 'overflow') {
      for (let i = 0; i < 221; i++) send('move', 30 + i, 2, 0.7, 0.5 + i / 1000);
    }
    if (mode === 'third') {
      send('down', 30, 3, 0.4, 0.4);
      send('up', 40, 3, 0.4, 0.4);
    }
    send('up', 300, 1, 0.2, 0.51);
    if (mode === 'seal') assert.ok(seal().trace.every(s => !s.touchPath));
    send('move', 320, 2, 0.71, 0.5);
    send('up', 335, 2, 0.71, 0.5);
    const ep = seal();
    assert.ok(ep.trace.length && ep.trace.every(s => !s.touchPath), mode);
  }
});
