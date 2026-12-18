import test from 'node:test';
import assert from 'node:assert/strict';
import { PATH, PATH0, RATE_SLIDER, RATE_DETENTS, exactRate, normPath, parseWayDir, isOwnPath, pathTokens, pathOf, rateOfSlider, sliderOfRate, pathCan, pickDir, dirTicks, applyPath } from '../src/play-path.js';

const mul = (A, B) => { const C = new Array(9).fill(0); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) C[i * 3 + j] += A[i * 3 + k] * B[k * 3 + j]; return C; };
const tx = (s) => [Math.cosh(s), 0, Math.sinh(s), 0, 1, 0, Math.sinh(s), 0, Math.cosh(s)];
const near = (A, B, eps = 1e-12) => A.every((v, i) => Math.abs(v - B[i]) < eps);

test('a path is made of anything: the pace within its bounds and never 0, the direction a whole degree, a named way, or none', () => {
  assert.deepEqual(normPath(null), { rate: 1, dir: null });
  assert.deepEqual(normPath({ rate: 'x', dir: '' }), { rate: 1, dir: null });
  assert.deepEqual(normPath({ rate: 'x', dir: 'bogus' }), { rate: 1, dir: null });
  assert.deepEqual(normPath({ rate: 0 }), { rate: 1, dir: null });
  assert.deepEqual(normPath({ rate: 99, dir: -30.4 }), { rate: PATH.max, dir: 330 });
  assert.deepEqual(normPath({ rate: -99 }), { rate: -PATH.max, dir: null });
  assert.deepEqual(normPath({ rate: 9 }), { rate: 9, dir: null });
  assert.deepEqual(normPath({ rate: -0.01, dir: 725 }), { rate: -PATH.min, dir: 5 });
  assert.deepEqual(normPath({ rate: '1.456', dir: '0' }), { rate: 1.46, dir: 0 });
  assert.deepEqual(normPath({ rate: 2, dir: 'HORO' }), { rate: 2, dir: 'horo' });
  assert.deepEqual(normPath({ rate: -4, dir: 'orbit.3' }), { rate: -4, dir: 'orbit.3' });
  assert.deepEqual(parseWayDir('orbit.3'), { kind: 'orbit', param: 3, index: null, token: 'orbit.3' });
  assert.deepEqual(parseWayDir('orbit.4.1'), { kind: 'orbit', param: 4, index: 1, token: 'orbit.4.1' });
  assert.deepEqual(parseWayDir('mirror.2'), { kind: 'mirror', param: 2, index: null, token: 'mirror.2' });
  assert.deepEqual(parseWayDir('handle.0'), { kind: 'handle', param: 0, index: null, token: 'handle.0' });
  assert.deepEqual(parseWayDir('slide'), { kind: 'slide', param: null, index: null, token: 'slide' });
  assert.deepEqual(parseWayDir('slide.1'), { kind: 'slide', param: 1, index: null, token: 'slide.1' });
  assert.deepEqual(parseWayDir('trans.0'), { kind: 'trans', param: 0, index: null, token: 'trans.0' });
  assert.ok(isOwnPath(PATH0) && isOwnPath(normPath({})) && !isOwnPath(normPath({ rate: -1 })) && !isOwnPath(normPath({ dir: 0 })) && !isOwnPath(normPath({ dir: 'horo' })));
});

test('the address says a path only where it is not the page\'s own, and reads back the same', () => {
  assert.deepEqual(pathTokens(PATH0), []);
  assert.deepEqual(pathTokens(normPath({ rate: 1.5 })), ['rate=1.5']);
  assert.deepEqual(pathTokens(normPath({ dir: 0 })), ['dir=0']);
  assert.deepEqual(pathTokens(normPath({ dir: 'horo' })), ['dir=horo']);
  for (const p of [{ rate: -2, dir: 40 }, { rate: 0.25, dir: null }, { rate: 0.33, dir: 'slide' }, { rate: -0.33, dir: 'orbit.6' }, { rate: 0.5, dir: 'orbit.3' }, { rate: 1, dir: 359 }, { rate: 3.33, dir: 0 }, { rate: 16, dir: null }, { rate: -11.31, dir: 90 }, { rate: 4, dir: 'horo' }, { rate: -2, dir: 'orbit.4.1' }, { rate: 1, dir: 'mirror.2' }, { rate: 1, dir: 'handle.0' }, { rate: 1, dir: 'slide.1' }]) {
    const q = new URLSearchParams(pathTokens(normPath(p)).join('&'));
    assert.deepEqual(pathOf((k) => q.get(k)), normPath(p));
  }
});

// His note of Wed 9 Dec 2026, 13:41: "Right now, it's maximum times four. Make it maximum times sixteen."
test('the pace slider: a quarter to sixteen times, the page\'s own held at nought, four times where it was', () => {
  assert.equal(PATH.max, 16);
  assert.deepEqual({ ...RATE_SLIDER }, { min: -1, max: 2 });
  assert.equal(rateOfSlider(-1), 0.25);
  assert.equal(rateOfSlider(1), 4);
  assert.equal(rateOfSlider(0.5), 2);
  assert.equal(rateOfSlider(1.5), 8);
  assert.equal(rateOfSlider(2), 16);
  assert.equal(rateOfSlider(0.05), 1);
  assert.equal(rateOfSlider(-0.05), 1);
  assert.notEqual(rateOfSlider(0.1), 1);
  // Snaps at ×⅓ (u=log2(1/3)/2), ×½ (u=-0.5), ×1 (u=0), ×4 (u=1), and ×8 (u=1.5): his notes of Mon 14 Dec 21:59, Wed 16 Dec 10:34 & 13:51
  assert.deepEqual([...RATE_DETENTS], [0.33, 0.5, 1, 4, 8]);
  assert.equal(exactRate(0.33), 1 / 3);
  assert.equal(exactRate(-0.33), -1 / 3);
  assert.equal(exactRate(0.5), 0.5);
  const uThird = Math.log2(1 / 3) / 2;
  assert.ok(Math.abs(sliderOfRate(0.33) - uThird) < 1e-12);
  assert.equal(rateOfSlider(uThird), 0.33);
  assert.equal(rateOfSlider(uThird - 0.05), 0.33);
  assert.equal(rateOfSlider(uThird + 0.05), 0.33);
  assert.notEqual(rateOfSlider(uThird - 0.09), 0.33);
  assert.notEqual(rateOfSlider(uThird + 0.09), 0.33);
  assert.equal(rateOfSlider(-0.55), 0.5);
  assert.equal(rateOfSlider(-0.45), 0.5);
  assert.notEqual(rateOfSlider(-0.6), 0.5);
  assert.notEqual(rateOfSlider(-0.4), 0.5);
  assert.equal(rateOfSlider(0.95), 4);
  assert.equal(rateOfSlider(1.05), 4);
  assert.notEqual(rateOfSlider(0.9), 4);
  assert.notEqual(rateOfSlider(1.1), 4);
  assert.equal(rateOfSlider(1.45), 8);
  assert.equal(rateOfSlider(1.55), 8);
  assert.notEqual(rateOfSlider(1.4), 8);
  assert.notEqual(rateOfSlider(1.6), 8);
  assert.equal(rateOfSlider(7), 16);
  assert.equal(rateOfSlider(-7), 0.25);
  for (const r of [0.25, 0.33, 0.5, 1, 2, 4, 8, 16]) assert.ok(Math.abs(rateOfSlider(sliderOfRate(r)) - r) < 1e-9);
  assert.equal(sliderOfRate(-2), 0.5);
  assert.equal(sliderOfRate(16), 2);
  assert.equal(sliderOfRate(-16), 2);
  assert.equal(sliderOfRate(1000), 2);
  assert.equal(sliderOfRate(0.001), -1);
  // (every step of the slider is a pace of its own, each more than the last, and none is over the bound)
  let last = 0;
  for (let i = 0; i <= 60; i++) {
    const r = rateOfSlider(-1 + i * 0.05);
    assert.ok(r >= last && r >= PATH.min && r <= PATH.max, `step ${i}: ${r} after ${last}`);
    last = r;
  }
  assert.equal(last, 16);
});

test('what a path may set: direction on every active geometry; no turning round the half-plane\'s own slide via negative rate alone', () => {
  assert.deepEqual(pathCan({ kind: 'H' }), { rate: true, reverse: true, dir: true });
  assert.deepEqual(pathCan({ kind: 'H', uhp: true }), { rate: true, reverse: false, dir: true });
  assert.deepEqual(pathCan({ kind: 'E' }), { rate: true, reverse: true, dir: true });
  assert.deepEqual(pathCan({ kind: 'E', frieze: true }), { rate: true, reverse: true, dir: true });
  assert.deepEqual(pathCan({ kind: 'E', rosette: true }), { rate: true, reverse: true, dir: true });
  assert.deepEqual(pathCan({ kind: 'S' }), { rate: true, reverse: true, dir: true });
  assert.deepEqual(pathCan({ kind: 'B' }), { rate: false, reverse: false, dir: false });
});

const DIRS = [{ t: [1, 0], len: 1 }, { t: [-1, 0], len: 1 }, { t: [0, 1], len: 2 }, { t: [0, -1], len: 2 }, { t: [Math.SQRT1_2, Math.SQRT1_2], len: 3 }, { t: [1, 0], len: 5 }];

test('the closed line nearest a direction; of equals the shortest; the dial\'s ticks', () => {
  assert.deepEqual(pickDir(DIRS, 10).t, [1, 0]);
  assert.equal(pickDir(DIRS, 10).len, 1);
  assert.deepEqual(pickDir(DIRS, 30).t, [Math.SQRT1_2, Math.SQRT1_2]);
  assert.deepEqual(pickDir(DIRS, 100).t, [0, 1]);
  assert.deepEqual(pickDir(DIRS, 185).t, [-1, 0]);
  assert.deepEqual(pickDir(DIRS, 350).t, [1, 0]);
  assert.deepEqual(pickDir(DIRS, 280).t, [0, -1]);
  assert.equal(pickDir([{ t: [1, 0], len: 5 }, { t: [1, 0], len: 1 }, { t: [1, 0], len: 3 }], 10).len, 1);
  assert.equal(pickDir([], 10), null);
  assert.deepEqual(dirTicks(DIRS), [0, 45, 90, 180, 270]);
});

test('the page\'s own path leaves the line as it is: the very same', () => {
  const line = { t: [-1, 0], len: 1 };
  assert.equal(applyPath(line, PATH0, { kind: 'E', dirs: DIRS }), line);
  assert.equal(applyPath(null, normPath({ rate: -1 }), { kind: 'E' }), null);
  const customResolved = { orbit: true, len: Math.PI / 3 };
  assert.deepEqual(applyPath(null, normPath({ dir: 'orbit.6' }), { kind: 'H', resolveDir: () => customResolved }), customResolved);
  assert.equal(applyPath(line, normPath({ rate: 2 }), { kind: 'E', dirs: DIRS }), line);
});

test('a direction on a wallpaper takes that closed line with its own length; nowhere else', () => {
  const line = { t: [-1, 0], len: 1 };
  assert.deepEqual(applyPath(line, normPath({ dir: 85 }), { kind: 'E', dirs: DIRS }), { t: [0, 1], len: 2 });
  assert.deepEqual(line, { t: [-1, 0], len: 1 });
  assert.equal(applyPath(line, normPath({ dir: 85 }), { kind: 'E', frieze: true, dirs: DIRS }), line);
  assert.equal(applyPath(line, normPath({ dir: 85 }), { kind: 'E', dirs: [] }), line);
  const pan = { t: [-1, 0], len: 1, pan: true };
  assert.equal(applyPath(pan, normPath({ dir: 85 }), { kind: 'S', dirs: DIRS }), pan);
  // (with the other way as well: that line, backwards)
  assert.deepEqual(applyPath(line, normPath({ dir: 85, rate: -1 }), { kind: 'E', dirs: DIRS }), { t: [0, -1], len: 2 });
});

test('the other way: a flat line and a sphere\'s axis turned round; a hyperbolic frame whose step is the step back', () => {
  assert.deepEqual(applyPath({ t: [-1, 0], len: 1 }, normPath({ rate: -1 }), { kind: 'E' }), { t: [1, 0], len: 1 });
  assert.deepEqual(applyPath({ axis: [0, 0, 1], len: 2 }, normPath({ rate: -2 }), { kind: 'S' }), { axis: [0, 0, -1], len: 2 });
  assert.deepEqual(applyPath({ t: [-1, 0], len: 3, pan: true }, normPath({ rate: -1 }), { kind: 'S' }), { t: [1, 0], len: 3, pan: true });
  const F = mul(tx(0.3), [Math.cos(0.7), -Math.sin(0.7), 0, Math.sin(0.7), Math.cos(0.7), 0, 0, 0, 1]);
  const Fi = mul([Math.cos(0.7), Math.sin(0.7), 0, -Math.sin(0.7), Math.cos(0.7), 0, 0, 0, 1], tx(-0.3));
  assert.ok(near(mul(F, Fi), [1, 0, 0, 0, 1, 0, 0, 0, 1]));
  const line = { F, Fi, len: 1.2 }, back = applyPath(line, normPath({ rate: -1 }), { kind: 'H' });
  assert.ok(near(mul(back.F, back.Fi), [1, 0, 0, 0, 1, 0, 0, 0, 1]));
  assert.ok(near(mul(back.F, mul(tx(0.4), back.Fi)), mul(F, mul(tx(-0.4), Fi))));
  assert.equal(back.len, 1.2);
  assert.ok(near(line.F, F) && back.F !== line.F);
  // (not in the half-plane without an explicit dir; a rosette reverses its spin sense)
  assert.equal(applyPath(line, normPath({ rate: -1 }), { kind: 'H', uhp: true }), line);
  const spin = { t: [-1, 0], len: 1, spin: true };
  assert.deepEqual(applyPath(spin, normPath({ rate: -1 }), { kind: 'E', rosette: true }), { t: [-1, 0], len: 1, spin: true, sense: -1 });
});
