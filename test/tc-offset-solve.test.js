import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel } from '../src/model.js';
import { baseFluidDomain } from '../src/fluid-domain.js';
import { tcChecker, tcRows } from '../src/tc-kernel.js';
import { countOpen, offsetsFit, offsetsOpen, offsetsWith } from '../src/tc-group.js';
import { retimeOffsets, solveOffsets } from '../src/tc-offset-solve.js';

test('changing divisor preserves the exact phase or refuses the whole edit', () => {
  assert.deepEqual(retimeOffsets([0, 1], 2, 6), [0, 3]);
  assert.equal(retimeOffsets([0, 1], 2, 3), null);
  assert.equal(retimeOffsets([2, 3], 6, 3), null);
  for (let from = 1; from <= 12; from++) for (let to = 2; to <= 12; to++) {
    for (let x = 0; x < from; x++) {
      const result = retimeOffsets([0, x], from, to);
      if (x * to % from) assert.equal(result, null);
      else assert.deepEqual(retimeOffsets(result, to, from), [0, x]);
    }
  }
});

test('all eight mirrors of ∗33333333 can shift by a half-period together', () => {
  const oct = baseFluidDomain(makeModel('*33333333'));
  const rows = tcRows(oct), zero = Array(8).fill(0), half = Array(8).fill(1);
  assert.ok(tcChecker(oct, 0)(half.map(t => ({ p: [0], t })), 2).ok);
  assert.ok(countOpen(rows, 8, 2));
  for (let i = 0; i < 8; i++) {
    assert.deepEqual(offsetsWith(rows, zero, 2, i, 1), half);
    assert.deepEqual(offsetsWith(rows, half, 2, i, 0), zero);
    assert.deepEqual(offsetsOpen(rows, 8, 3, i), [0]);
    assert.deepEqual(offsetsOpen(rows, 8, 12, i), [0, 6]);
  }
});

test('linear fallback agrees with exhaustive edits, including noninvertible coefficients and composite periods', () => {
  const systems = [
    [[1,-1,0,0], [0,1,-1,0], [0,0,1,-1]],
    [[2,-2,0,0], [0,2,2,0], [0,0,-2,2]],
    [[3,0,-3,0], [0,3,0,-6], [0,0,3,3]],
    [[-2,3,1,4], [0,6,0,-2], [2,3,-1,0], [0,0,0,0]],
  ];
  for (let n = 2; n <= 12; n++) for (const rows of systems) {
    const valid = [];
    for (let code = 0; code < n ** 4; code++) {
      const d = Array.from({ length: 4 }, (_, c) => Math.floor(code / n ** c) % n);
      if (rows.every(row => row.reduce((s, a, j) => s + a * d[j], 0) % n === 0)) valid.push(d);
    }
    for (let i = 0; i < 4; i++) assert.deepEqual(offsetsOpen(rows, 4, n, i), [...new Set(valid.map(d => d[i]))].sort((a, b) => a - b), JSON.stringify({ rows, n, i }));
    const initial = [0, 1, n - 1, 1];
    for (let i = 0; i < 4; i++) for (let v = 0; v < n; v++) {
      const base = initial.slice(), others = [0, 1, 2, 3].filter(j => j !== i);
      base[i] = v;
      const choices = valid.filter(d => d[i] === v);
      const fit = solveOffsets(rows, base, others, n);
      const actual = offsetsWith(rows, initial, n, i, v);
      const label = JSON.stringify({ rows, n, i, v });
      for (const answer of [fit, actual]) {
        if (!choices.length) { assert.equal(answer, null, label); continue; }
        assert.ok(answer && answer[i] === v && offsetsFit(rows, answer, n), label);
        assert.ok(answer.every(x => Number.isInteger(x) && x >= 0 && x < n), label);
      }
      if (choices.length) {
        const edits = d => others.filter(j => base[j] !== d[j]).length;
        const fewest = Math.min(...choices.map(edits));
        if (fewest <= 2) assert.equal(edits(actual), fewest, label);
      }
    }
  }
});
