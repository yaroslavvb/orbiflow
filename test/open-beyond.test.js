// What a surface has beyond the waist of an open funnel while its copies come (src/open-beyond.js): the bell's own colour goes over into the pattern's ground, and is there before the copies are.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { beyondInk, funnelInk } from '../src/open-beyond.js';

const model = (name) => makeModel(parseSignature(name)), SAND = [0.93, 0.85, 0.63];

test('a surface with open funnels has their colour, and one without has none', () => {
  const ink = funnelInk(model('of*x')).map((v) => Math.round(255 * v));
  assert.deepEqual(ink, [0x00, 0x9e, 0x73]);
  assert.ok(funnelInk(model('ff2')));
  for (const name of ['237', '*642', 'oo', '*i23']) assert.equal(funnelInk(model(name)), null, name);
});

test('what lies there begins as the bell and is the pattern\'s ground from three quarters of the copies\' way on, with no step', () => {
  const ink = funnelInk(model('of*x'));
  for (const [dark, end] of [[true, [0, 0.16 * 0x9e / 255, 0.16 * 0x73 / 255]], [false, [0.9 * 0xf3 / 255, 0.9 * 0xfa / 255 + 0.1 * 0x9e / 255, 0.9 * 0xf8 / 255 + 0.1 * 0x73 / 255]]]) {
    beyondInk(SAND, ink, dark, 0).forEach((v, i) => assert.ok(Math.abs(v - SAND[i]) < 1e-12));
    for (const made of [0.75, 1, 1.25]) beyondInk(SAND, ink, dark, made).forEach((v, i) => assert.ok(Math.abs(v - end[i]) < 1e-9, `${dark} at ${made}`));
    let last = SAND;
    for (let k = 1; k <= 60; k++) { const now = beyondInk(SAND, ink, dark, k / 60); now.forEach((v, i) => assert.ok(Math.abs(v - last[i]) < 0.04)); last = now; }
  }
  // (with no colour of its own there is the ground alone)
  beyondInk(SAND, null, true, 1).forEach((v) => assert.ok(Math.abs(v) < 1e-12));
});
