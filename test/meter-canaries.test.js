// Exercise the test instrument without launching any browser. The filtered
// ratchet section supplies the independent second half with real page meters.
import test from 'node:test';
import assert from 'node:assert/strict';
import { canaryCells } from '../tools/lib/canary-cells.mjs';
import { judge } from '../tools/meter-canaries.mjs';
import { judgeExposure } from '../tools/lib/canary-exposure.mjs';
import { judgeScale } from '../tools/lib/canary-render-scale.mjs';
import { GHOST_COUNT_JND } from '../src/ghost-model.js';
import { PRINTS, runsOn } from '../src/print-kinds.js';

test('captured frames, ghost counter and saved episodes must agree in both shutter states', () => {
  for (const off of [false, true]) {
    const ghosts = off ? 12 : 0, jnd = GHOST_COUNT_JND - (off ? 0 : 1);
    const row = { jnd, ghosts, reported: ghosts, frames: 12, captured: 12, samples: 12, windows: 3,
      aligned: true, shutterSet: true };
    assert.deepEqual(judgeExposure(row, off), []);
    for (const spoil of [
      { jnd: NaN }, { jnd: null }, { windows: 0 }, { aligned: false }, { shutterSet: false },
      { samples: 0 }, { samples: 11 }, { lostDetail: true }, { frames: 0, captured: 0 },
      { ghosts: 12 - ghosts, reported: 12 - ghosts }, { frames: 11 }, { reported: null },
      { ghosts: 13, reported: 13 }, { jnd: off ? 0 : 40, ghosts: 12 - ghosts, reported: 12 - ghosts },
    ]) assert.ok(judgeExposure({ ...row, ...spoil }, off).length, JSON.stringify(spoil));
  }
});

test('an actual resolution step has an independent canvas, meter and episode witness', () => {
  const size = (w, scale) => ({ width: w, height: w, area: w * w, canvasW: w, canvasH: w, drsScale: scale });
  const event = { kind: 'render-res', detail: '843x843->422x422', canvasPx: '422x422', drsScale: 0.5 };
  for (const changed of [false, true]) {
    const before = { ...size(843, 1), frames: 10, stepCount: 8 };
    const after = { ...(changed ? size(422, 0.5) : size(843, 1)), frames: 25, stepCount: 23 };
    const reported = { frames: 15, pops: 0, events: changed ? [event] : [] };
    const row = { before, after, draws: 15, pops: 0, reported };
    assert.deepEqual(judgeScale(row, changed), []);
    if (!changed) assert.ok(judgeScale({ ...row, pops: 1, reported: { ...reported, pops: 1 } }, false)
      .includes('unexpected control pop'));
    for (const bad of [
      { after: { ...after, stepCount: 8 } }, { after: { ...after, canvasW: 0 } }, { pops: 1 },
      { after: { ...after, width: 100, canvasW: 100 } }, { reported: { ...reported, frames: 14 } },
      { reported: { ...reported, events: [event, event] } },
      { reported: { ...reported, events: [{ ...event, detail: 'different' }] } },
      { reported: { ...reported, events: changed ? [] : [event] } },
    ]) assert.ok(judgeScale({ ...row, ...bad }, changed).length, JSON.stringify(bad));
  }
});

test('the three reported views and the two Play ×16 controls remain in the sweep', () => {
  const sample = canaryCells(), all = canaryCells({ full: true });
  assert.equal(new Set(all.map(c => c.id)).size, all.length);
  assert.ok(sample.some(c => c.sig === '*2222' && c.chart === 'riemann' && c.print === 'scrolls' && c.motion === 'play'));
  assert.ok(sample.some(c => c.sig === '*237' && c.pane === 'surface' && c.hash.includes('dec=1')));
  assert.ok(sample.some(c => c.sig === 'x' && c.print === 'clocks' && c.motion === 'rest' && c.ambient));
  assert.deepEqual(sample.filter(c => c.motion === 'play16').map(c => c.sig), ['237', '442']);
  // (by the page's own table, whether the bar lists a print or a link alone opens it, as it does the Ripples since Tue 15 Dec 2026)
  const runs = PRINTS.filter(runsOn);
  assert.ok(['jets', 'waves', 'draw', 'clocks'].every(p => runs.includes(p)));
  for (const print of PRINTS) for (const motion of ['rest', 'play']) assert.ok(all.some(c => c.print === print && c.motion === motion && c.ambient === runs.includes(print)), print + ' ' + motion);
  for (const c of all) {
    const hash = new URLSearchParams(c.hash);
    assert.equal(hash.get('k'), c.sig);
    assert.equal(hash.get('chart'), c.chart);
    assert.equal(hash.get('print'), c.print);
    assert.ok(!hash.has('skiplog'));
    if (c.motion === 'play16') assert.equal(hash.get('rate'), '16');
    if (c.pane === 'surface') assert.equal(hash.get('tab'), 'surface');
  }
});

const clean = { draws: 60, skips: 0, pops: 0, ghosts: 0, shutter: 2, step: 8,
  reported: { frames: 60, skips: 0, pops: 0, ghosts: 0 } };
test('a clean control needs both a working counter and the same local report', () => {
  const opts = { moving: true, shutter: true };
  assert.deepEqual(judge(clean, opts), []);
  for (const k of ['pops', 'skips', 'ghosts']) {
    assert.ok(judge({ ...clean, [k]: 1 }, opts).length, k);
    assert.ok(judge({ ...clean, reported: { ...clean.reported, [k]: 1 } }, opts).length, k);
  }
  assert.ok(judge({ ...clean, reported: null }, opts).length);
  assert.ok(judge({ ...clean, draws: 0 }, opts).length);
  assert.ok(judge({ ...clean, step: 0 }, opts).length);
  assert.ok(judge({ ...clean, shutter: 0 }, { moving: true, shutter: false }).includes('ghost count'));
});

test('an absent stall or missing frames cannot look like a passing screen', () => {
  for (const held of [1, 2]) {
    const opts = { moving: true, held };
    const row = { ...clean, draws: 60 - held, gap: 1 + held, lost: held, skips: held,
      reported: { ...clean.reported, frames: 60 - held, skips: held } };
    assert.deepEqual(judge(row, opts), []);
    for (const k of ['lost', 'gap', 'skips']) assert.ok(judge({ ...row, [k]: 0 }, opts).length);
    assert.ok(judge({ ...row, reported: clean.reported }, opts).length);
  }
});
