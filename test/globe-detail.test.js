import test from 'node:test';
import assert from 'node:assert/strict';
import { createFidelityTracker, fidelityMark, fidelityTitle } from '../src/fidelity.js';

test('visible globe exposure softens an otherwise sharp picture without changing the grid measurement', () => {
  for (const source of ['chain', 'pebbles', 'fluid-s', 'waves']) {
    const f = createFidelityTracker(), sample = { source, ppt: 0.977, simPpt: source === 'fluid-s' ? 4.69 : 0.977 };
    f.sampleMetrics(sample);
    assert.equal(f.grade(), 'sharp');
    f.sampleMetrics(sample, 2.81);
    const st = f.get();
    assert.equal(st.grade, 'soft');
    assert.equal(fidelityMark(st).grade, st.grade);
    assert.match(fidelityTitle(st), /softened by motion over 2.8 CSS px/);
    assert.equal(st.ppt, sample.ppt);
    assert.equal(st.worstPpt, sample.ppt);
    assert.equal(st.simPpt, sample.simPpt);
    assert.equal(st.pops, 0);
    f.sampleMetrics(sample);
    assert.equal(f.grade(), 'sharp', 'stopping or disabling the shutter restores the grid grade');
    assert.doesNotMatch(fidelityTitle(f.get()), /softened by motion/);
  }
});

test('motion grading resists jitter, clears on reset and never hides worse measured resolution', () => {
  const f = createFidelityTracker();
  for (const [travel, expected] of [[0, 'sharp'], [2.4, 'sharp'], [2.6, 'soft'], [2.4, 'soft'], [1.9, 'sharp']]) {
    f.sampleMetrics({ ppt: 1 }, travel);
    assert.equal(f.grade(), expected);
  }
  f.sampleMetrics({ ppt: 3.1 }, 4);
  assert.equal(f.grade(), 'blurry');
  f.resetMetrics();
  assert.equal(f.get().motionSoft, false);
  assert.equal(f.grade(), 'sharp');
});
