// Compare complete GPU histories with the original skip logger. An episode
// boundary clears the visible metrics but carries source cursors forward.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cutFaults, repoOf, seeded, watched } from '../tools/lib/plan-proof.mjs';
import { BASE, CUTS, oldGpuEpisode } from './legacy/episode-card.mjs';
import { createGpuEpisode } from '../src/episode-fields.js';

test('the GPU reference is the original logger at the branch point', t => {
  const file = fileURLToPath(new URL('./legacy/episode-card.mjs', import.meta.url));
  const result = cutFaults({ legacyText: readFileSync(file, 'utf8'), levers: CUTS, base: BASE, repo: repoOf(file) });
  assert.deepEqual(result.faults, []);
  if (result.skipped) return t.skip(result.skipped);
  assert.equal(result.compared, 3);
});

function twin() {
  const original = oldGpuEpisode(), current = createGpuEpisode();
  let step = 0;
  function compare() {
    const snapshot = e => [e.summary(), e.summary({ zeroFrames: true }), e.range()];
    const want = snapshot(original), got = snapshot(current);
    assert.deepEqual(got, want, `values at step ${step}`);
    assert.equal(JSON.stringify(got), JSON.stringify(want), `wire order at step ${step}`);
    return got[0];
  }
  compare();
  return {
    reset() {
      step++;
      original.reset();
      current.reset();
      compare();
    },
    sample(card, switched = false, batch) {
      step++;
      function observe(episode) {
        const reads = [];
        const fields = batch === undefined ? card : {
          ...card,
          _readSamplesSince(seq, generation) {
            reads.push(['samples', seq, generation]);
            return batch;
          },
        };
        const input = fields && watched(fields, field => reads.push(field));
        assert.equal(episode.sample(input, switched), input, `sample identity at step ${step}`);
        return reads;
      }
      const expected = observe(original);
      assert.deepEqual(observe(current), expected, `reads at step ${step}`);
      return compare();
    },
  };
}

test('the timer ring rolls over independently of lifetime peaks, percentiles and episode counts', () => {
  const { sample, reset } = twin();
  sample(null);
  sample({ gpuMsP95: 8 });
  for (let i = 0; i < 133; i++) {
    sample({ gpuMs: i === 0 ? 500 : i / 3, gpuMsP95: 48, gpuMsMax: 500, gpuQueueMsMax: 50 });
  }
  reset();
  sample({ gpuMsMax: 500, gpuQueueMsMax: 50, gpuMs: 0 });
  sample({ gpuMsMax: 501, gpuQueueMsMax: 51, gpuMs: '2.123' });
});

test('late GPU readings stay attached to the right source, frame interval and generation', () => {
  const { sample, reset } = twin();
  const first = { source: 'fluid', gpuGeneration: 1, gpuFrameSeq: 9, gpuFenceSeq: 3, gpuQueueMs: 6 };
  sample(first, false, [{ seq: 1, ms: 4, sourceFrame: 8 }]);
  sample({ ...first, source: 'chain', gpuFrameSeq: 25 });
  reset();
  const next = { ...first, gpuFrameSeq: 10, gpuMissingResults: 4, gpuDisjointCount: 3, gpuTimedOutResults: 2 };
  const summary = sample(next, false, [
    null, { seq: 2, ms: 300, sourceFrame: 9 }, { seq: 3, ms: 400, sourceFrame: 10, source: 'chain' },
    { seq: 4, ms: 5, sourceFrame: 10, source: 'fluid' },
  ]);
  assert.equal(summary.gpuLateResults, 2);
  assert.equal(summary.gpuMsMax, 5);
  sample({ ...next, gpuSampleSeq: 4, gpuMs: 50, gpuQueueMs: 80 });
  sample({ ...next, gpuSampleSeq: 5, gpuLastResultFrame: 9, gpuFenceGen: 2, gpuFenceSeq: 1 });
  sample({ ...next, source: 'chain', gpuSampleSeq: 6, gpuSampleFrame: 25, gpuMs: 40 });
  sample({ ...next, gpuGeneration: 2, gpuFrameSeq: 1, gpuSampleSeq: 1, gpuSampleFrame: 1, gpuMs: 3 });
  sample({ ...next, gpuFenceGeneration: 3, gpuFencePollSeq: 0, gpuQueueMs: 0 });
  reset();
  sample({ gpuGeneration: 0, gpuQueueMs: 0 });
  sample({ gpuGeneration: 0, gpuQueueMs: 99 });
});

test('per-source compilation and allocation baselines survive source changes, counter resets and view switches', () => {
  const { sample, reset } = twin();
  const a = { source: 'a', totalCompiles: 9, totalFboAllocs: 12, compiledThisFrame: 2, fboAllocThisFrame: true };
  sample(a);
  sample({ source: 'b', compiles: 5, fboAllocs: 8 }, true);
  sample({ ...a, totalCompiles: 10, totalFboAllocs: 14 }, true);
  reset();
  sample({ ...a, totalCompiles: 2, totalFboAllocs: 1 }, true);
  sample({ ...a, totalCompiles: 0, totalFboAllocs: 0 }, true);
  sample({ source: 'b', compiledThisFrame: true, fboAllocThisFrame: 2 }, true);
  reset();
  sample({ source: 'b', compiles: 6, fboAllocs: 9 }, true);
});

test('mixed cards preserve field reads and output after each frame, even for missing and malformed measurements', () => {
  const random = seeded(0xe1);
  const pick = (...values) => values[Math.floor(random() * values.length)];
  const metric = () => pick(undefined, null, NaN, Infinity, -1, 0, 0.45, 1, 2.5, '3.75', 128);
  const { sample, reset } = twin();
  for (let i = 0; i < 384; i++) {
    if (i % 11 === 0) reset();
    const card = {
      source: pick(undefined, '', 'fluid', 'chain', 'source name longer than twenty-four characters'),
      fboPasses: metric(), drawCalls: metric(), simRes: metric(), dyeRes: metric(), childActive: pick(true, false),
      childRes: metric(), cuspCount: metric(), bloomLevels: metric(), shutTaps: metric(), renderW: metric(), renderH: metric(),
      totalCompiles: metric(), compiledThisFrame: pick(true, false, 2), totalFboAllocs: metric(), fboAllocThisFrame: metric(),
      timerSupported: pick(undefined, true, false), gpuMs: metric(), gpuMsMax: metric(), gpuMsP95: metric(),
      gpuQueueMs: metric(), gpuQueueMsMax: metric(), gpuInFlight: metric(),
    };
    if (i % 3) Object.assign(card, {
      gpuGeneration: pick(0, 1), gpuFrameSeq: metric(), gpuFenceSeq: metric(), gpuFencePollSeq: metric(),
      gpuSampleSeq: metric(), gpuSampleFrame: metric(), gpuSampleSource: pick(undefined, 'fluid'),
      gpuMissingResults: metric(), gpuTimedOutResults: metric(), gpuDisjointCount: metric(), lifetimeGpuQueueMsMax: metric(),
    });
    sample(card, i >= 100);
  }
});

test('GPU results longer than wall time remain in the raw episode and are counted separately', () => {
  const e = createGpuEpisode(), ring = [
    { seq: 1, sourceFrame: 1, ms: 28, overWall: true },
    { seq: 2, sourceFrame: 2, ms: 4, overWall: false },
  ];
  const gm = { source: 'fluid-gl', gpuGeneration: 1, gpuFrameSeq: 2,
    gpuSampleSeq: 2, _readSamplesSince: seq => ring.filter(s => s.seq > seq) };
  e.sample(gm);
  e.sample(gm);
  assert.equal(e.summary().gpuOverWallResults, 1);
  assert.equal(e.summary().gpuMsMax, 28);
  assert.equal(e.summary().gpuTimerSamples, 2);
  e.reset();
  ring.push({ seq: 3, sourceFrame: 2, ms: 30, overWall: true });
  e.sample({ ...gm, gpuFrameSeq: 3, gpuSampleSeq: 3 });
  assert.equal(e.summary().gpuLateResults, 1);
  assert.equal(e.summary().gpuOverWallResults, undefined);
  ring.push({ seq: 4, sourceFrame: 3, ms: 5, overWall: false });
  e.sample({ ...gm, gpuFrameSeq: 4, gpuSampleSeq: 4 });
  assert.equal(e.summary().gpuOverWallResults, 0);
});
