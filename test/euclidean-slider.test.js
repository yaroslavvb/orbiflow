import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EUCLID_WALLPAPERS, defaultEuclid, setTwistEuclid, setLengthEuclid, collarsEuclid,
} from '../src/euclidean.js';

// Fixed directions let the vertex count and the first vertex change freely.
// Inspect the same rounded radii the prints use, separately from the raw cell.
function samples(key, len, tw) {
  const st = defaultEuclid(key);
  setLengthEuclid(st, len);
  setTwistEuclid(st, tw);
  const cells = collarsEuclid(st, undefined, null, {
    make: (cell) => cell.kind === 'cone' ? cell.round(cell.rs) : [],
  });
  return cells.flat().filter(r => r != null);
}

function compare(key, len, tw, dl, dt) {
  const base = samples(key, len, tw);
  for (const sign of [-1, 1]) {
    const other = samples(key, len + sign * dl, tw + sign * dt);
    assert.equal(other.length, base.length);
    const shift = Math.max(0, ...base.map((r, i) => Math.abs(r - other[i])));
    assert.ok(shift < 1e-4, key + ' length ' + len + ' twist ' + tw + ' moved ' + shift);
  }
}

test('rounded wallpaper cells remain continuous when a side appears or vanishes', () => {
  for (const key of EUCLID_WALLPAPERS) {
    if (!defaultEuclid(key).dim) continue;
    for (const len of [0.9, 1, Math.SQRT2, 2, Math.sqrt(8), 4, 4.9]) {
      compare(key, len, 0, 1e-7, 0);
      if (defaultEuclid(key).dim === 2) compare(key, len, 0, 0, 1e-7);
    }
  }
});

test('the sheared torus passes through another rectangular basis without losing a corner', () => {
  // For basis a=(L,0), b=(L*twist,2/L), b and a+b are perpendicular here.
  for (const len of [2.1, 2.5, 3, 4, 4.9, 5]) {
    const twist = (Math.sqrt(1 - 16 / len ** 4) - 1) / 2;
    for (const t of [twist, -twist]) {
      compare('o', len, t, 0, 1e-7);
      compare('o', len, t, 1e-7, 0);
    }
  }
});

test('a rectangular torus keeps its full straight sides and quadratic round corners', () => {
  for (const len of [0.8, 1, Math.SQRT2, 2, 4, 5]) {
    const rs = samples('o', len, 0);
    assert.equal(rs.length, 144);
    const a = 0.84 * len / 2, b = 0.84 / len;
    assert.ok(Math.abs(rs[0] - a) < 1e-8);
    assert.ok(Math.abs(rs[36] - b) < 1e-8);
    if (len === Math.SQRT2) assert.ok(Math.abs(rs[18] - 0.735) < 1e-8);
  }
});
