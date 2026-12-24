import assert from 'node:assert/strict';
import test from 'node:test';
import { askedOf, counted, curveOf, finish, judge, limitOf, passes, rateOf, settle, sharpest, strong, usual } from '../predict.js';
import { method, start } from '../settings.js';

const flat = { k: 0, size: [1381, 1082], rim: 469, unit: 540, lens: [690, 499, 270], dpr: 2 };
const disc = { k: -1, size: [1381, 1082], rim: 469, unit: 469, lens: [690, 499, 469], dpr: 2 };
const state = (more) => ({ ...structuredClone(start), ...more });
const spin = (more) => state({ kind: 'spin', ...more });
const ask = (it, shutter, look = flat) => finish(judge(it, shutter, look));
const near = (a, b, error) => assert.ok(Math.abs(a - b) <= error, `${a} is not ${b}`);

test('a side draws as often as it asks, as far as the screen can', () => {
  const at = (rate, hz) => rateOf({ rate }, hz);
  assert.deepEqual([at(120, 120), at(120, 60), at(60, 120), at(30, 120), at(60, 144), at(120, 144)], [120, 60, 60, 30, 72, 144]);
  // Its numbers can be had on a slower screen too.
  const asked = (rate, hz) => askedOf({ rate }, hz);
  assert.deepEqual([asked(120, 60), asked(120, 120), asked(60, 144)], [120, 120, 72]);
});

test('the step is that of the dot, on a slide and on a wheel', () => {
  for (const kind of ['slide', 'spin']) near(settle(state({ kind, speed: 1200 }), method('one', 60), flat).step, 20, 1e-6);
});

test('just enough blur keeps the ghosts under the line, and a bit less does not', () => {
  for (const [it, look] of [[state(), flat], [state({ dot: 'stays' }), disc], [spin({ dot: 'stays' }), flat], [spin(), flat]]) // prettier-ignore
    for (const rate of [60, 120])
      for (const speed of [400, 900, 1500]) {
        const now = { ...it, speed };
        const { point, blur, ...is } = ask(now, method('least', rate), look);
        const seen = (one) => (it.dot === 'moves' ? Math.max(one.tracked, one.still) : one.still);
        const name = `${it.kind} ${it.dot} ${look.k} ${rate} fps ${speed}: ${blur}`;
        assert.equal(strong(seen(is), usual), !point[2], name);
        if (!point[2]) near(blur, 2, 1e-9);
        else if (blur > 0.1) assert.ok(strong(seen(ask(now, { ...method('least', rate), blur: blur - 0.1 }, look)), usual), name + ' is more than enough');
      }
});

test('the curve keeps them there at every speed between its points', () => {
  for (const it of [state({ dot: 'stays' }), spin({ dot: 'stays' })]) {
    const shutter = method('least', 60);
    const curve = finish(curveOf(it, shutter, flat));
    for (let speed = 250; speed < 6000; speed *= 1.13) {
      const { blur } = settle({ ...it, speed }, shutter, flat, curve);
      const { still } = ask({ ...it, speed }, { ...shutter, blur });
      if (curve.find(([step]) => step >= speed / 60)[2]) assert.ok(still < 1.03 * usual, `${it.kind} ${speed}: ${still} at ${blur}`);
    }
  }
});

test('halfway leaves out as much of the way of the dot as eyes at rest let pass', () => {
  const it = spin({ speed: 900 });
  const half = method('half', 120);
  const { follow, tracked, still, edge } = ask(it, half);
  assert.ok(follow > 0.4 && follow < 0.8, follow);
  assert.ok(!strong(tracked, usual) && !strong(still, usual));
  assert.ok(strong(ask(it, { ...half, follow: follow + 0.1 }).still, usual));
  assert.ok(edge < 0.8 * ask(it, method('two', 120)).edge);
  // It goes by eyes at rest. At 60 fps and faster one that tracks has ghosts under it all the same.
  const slow = ask(spin({ speed: 1400 }), method('half', 60));
  assert.ok(!strong(slow.still, usual) && strong(slow.tracked, usual));
});

test('a slide has no ghosts for an eye that tracks, but on the disc places go past it, and some faster', () => {
  const at = (look, more) => ask(state({ ...more, speed: 1400 }), method('none', 60), look);
  assert.equal(at(flat).tracked, 0);
  assert.ok(at(disc).tracked > 2);
  assert.ok(at(disc).still > 1.3 * at(flat).still);
});

test('a wheel has the numbers that were worked out apart from this code', () => {
  const it = spin({ speed: 1400 });
  const at = (id, rate) => ask(it, method(id, rate));
  // Twice the pictures is half the step, and the edge goes with that.
  near(at('none', 60).edge / at('none', 120).edge, 2, 0.05);
  near(at('eye', 60).edge, at('none', 60).edge, 1e-6);
  near(at('one', 60).tracked, 24, 1);
  near(at('one', 60).still, 9.9, 0.5);
  near(at('eye', 60).tracked, 1, 0.3);
  near(at('eye', 60).still, 76, 3);
});

test('the line is that of the eyes that were asked, and goes on beyond their speeds', () => {
  const mine = [[500, 3], [2000, 12]]; // prettier-ignore
  near(passes({ mine: [] }, 900), usual, 0);
  near(passes({ mine }, 100), 3, 0);
  near(passes({ mine }, 1000), 7.5, 1e-9);
  near(passes({ mine }, 9000), 12, 0);
  // They need more blur where they let less pass.
  const blur = (more) => ask(state({ dot: 'stays', speed: 1400, ...more }), method('least', 60)).blur;
  assert.ok(blur({ mine: [[1400, 3]] }) > blur({ mine: [] }) && blur({ mine: [] }) > blur({ mine: [[1400, 40]] })); // prettier-ignore
});

test('what counts for a pair of eyes goes by where they look', () => {
  const answer = { tracked: 5, still: 20, follow: 0.9 };
  near(counted(answer, { dot: 'stays' }), 20, 0);
  near(counted(answer, { dot: 'moves' }), 5, 0);
  near(counted({ ...answer, follow: 0 }, { dot: 'moves' }), 20, 0);
});

test('the best is the sharpest without strong ghosts, and the first of equals', () => {
  const [a, b, c, d] = [[9, 1, 80], [12, 1, 5], [11.95, 2, 6], [8, 20, 1]].map(([edge, tracked, still]) => ({ edge, tracked, still })); // prettier-ignore
  assert.deepEqual(sharpest([a, b, c, d], 8), { tracked: 0, still: 1 });
  assert.deepEqual(sharpest([d], 8), { tracked: -1, still: -1 });
});

test('no eye is asked to keep up with more than it can', () => {
  near(limitOf(state(), { ...flat, size: [6000, 3000] }), 2700, 0);
  near(limitOf(state(), flat), 1381 / 0.6, 1);
  near(limitOf(state({ angle: 90 }), flat), 1082 / 0.6, 1);
  near(limitOf(spin(), flat) / (2 * Math.PI * 0.6 * flat.rim), 0.67, 1e-9);
});
