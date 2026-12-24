import assert from 'node:assert/strict';
import test from 'node:test';
import { askedOf, atDot, curveOf, finish, judge, limitOf, lineOf, passes, rateOf, settle, sharpest, strong, usual } from '../predict.js';
import { method, start } from '../settings.js';

const flat = { k: 0, size: [1381, 1082], rim: 469, unit: 177, cell: 1, lens: [690, 499, 88], dpr: 2 };
const disc = { k: -1, size: [1381, 1082], rim: 469, unit: 469, cell: 1, lens: [690, 499, 469], dpr: 2 };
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
  const it = spin({ speed: 700 });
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

test('small cells and thin lines have more ghosts, and the numbers go by what is drawn', () => {
  const still = (cell, more) => ask(state({ dot: 'stays', ...more }), method('one', 60), { ...flat, cell }).still;
  assert.ok(still(0.35) > 1.2 * still(1) && still(1) > 1.2 * still(2));
  assert.ok(still(1, { lines: true }) > 1.5 * still(1));
  // On the disc the cells are smaller the closer they are to the rim, and none is too small to have a number.
  for (const lines of [false, true]) assert.ok(isFinite(ask(state({ lines }), method('one', 60), disc).tracked));
});

test('a wheel has the edge of its dot, and few ghosts for an eye that sees it blurred past itself alone', () => {
  const it = spin({ speed: 886 });
  const at = (id, rate) => ask(it, method(id, rate));
  // Twice the pictures is half the step, and the edge goes with that.
  near(at('none', 60).edge / at('none', 120).edge, 2, 0.05);
  near(at('eye', 60).edge, at('none', 60).edge, 1e-6);
  assert.ok(at('none', 60).tracked > 3 * usual && at('one', 60).tracked > 1.5 * usual && at('two', 60).tracked > usual);
  assert.ok(at('eye', 60).tracked < usual / 2 && at('eye', 60).still > 8 * usual);
});

test('an eye that rests looks into the corners of the window too, where a wheel goes faster than at its rim', () => {
  const [near, wide] = [{ ...flat, size: [2 * flat.rim, 0] }, flat]; // the first ends at the rim
  const at = (look, id) => ask(spin({ speed: 475 }), method(id, 120), look);
  assert.ok(at(wide, 'one').still > 1.2 * at(near, 'one').still);
  assert.equal(at(wide, 'one').tracked, at(near, 'one').tracked); // for one that tracks they are too far from the dot
  assert.ok(at(wide, 'least').blur > at(near, 'least').blur + 0.1);
  assert.ok(at(wide, 'least').still <= usual);
});

test('what moves past the dot is blurred a whole frame at the least', () => {
  // Less costs an eye on the dot nothing, but one that goes elsewhere would see more ghosts for no reason.
  for (const speed of [300, 886, 2400])
    for (const id of ['eye', 'eye-crisp']) assert.ok(ask(spin({ speed }), method(id, 120)).blur >= 1, id + ' ' + speed);
  assert.ok(ask(spin({ speed: 2400 }), method('eye-crisp', 60)).blur > 1.1); // and more where that is needed
  assert.ok(ask(spin({ speed: 2400, mine: [[2400, 3]] }), method('eye', 60)).blur > 1.1); // prettier-ignore
  assert.ok(ask(spin({ speed: 300 }), method('least', 120)).blur < 0.9);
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

test('the line of a pair of eyes goes by what they see where they were asked to look', () => {
  const both = (it, blur, look) => [finish(atDot(it, { ...method('none', 120), blur }, look)), ask(it, { ...method('none', 120), blur }, look)];
  // On a wheel they go with the dot, and nobody has asked them what an eye at rest sees.
  const [seen, all] = both(spin({ speed: 712 }), 0, flat);
  near(seen, all.tracked, 1e-9);
  assert.ok(all.still > 5 * seen);
  // With a dot that stays they look at the middle. A flat pattern goes everywhere as fast as there, and the disc does not.
  const rests = state({ dot: 'stays', speed: 960 });
  const [middle, flatly] = both(rests, 0.8, flat);
  near(middle, flatly.still, 1e-9);
  const [inside, anywhere] = both(rests, 0.8, disc);
  assert.ok(inside < anywhere.still / 2);
});

test('an end of the scale is no answer, unless there is no other', () => {
  assert.deepEqual(lineOf([[1, 0], [2, 0.8], [3, 2]], [6, 20, 15]), [[2, 20]]); // prettier-ignore
  assert.deepEqual(lineOf([[1, 0], [2, 0], [3, 0]], [2, 11, 6]), [[2, 11]]); // prettier-ignore
  assert.deepEqual(lineOf([[1, 2], [2, 2]], [9, 7]), [[2, 7]]); // prettier-ignore
  assert.deepEqual(lineOf([[1, 0], [2, 0], [3, 2], [4, 2]], [2, 11, 9, 15]), [[2, 11]]); // prettier-ignore
});

test('where the line rises with the speed there can be an answer again beyond some without one', () => {
  const mine = [[480, 8], [960, 8], [1920, 11.3], [3840, 16]]; // prettier-ignore
  const curve = finish(curveOf(state({ kind: 'hand', mine }), method('least', 60), disc));
  const answers = curve.map(([, , does]) => does);
  assert.ok(answers.lastIndexOf(true) > answers.indexOf(false) + 1);
  assert.ok(curve.find(([step]) => step === 68)[1] < 1.1);
});

test('on a disc that is larger than the wheel what lies beyond the rim counts too', () => {
  const at = (unit) => ask(spin({ speed: 478 }), method('least', 120), { ...disc, unit, cell: unit / disc.unit });
  assert.ok(at(2 * disc.unit).blur > at(disc.unit).blur + 0.05);
  assert.ok(at(2 * disc.unit).still <= usual);
});

test('the best is the sharpest without strong ghosts, and of equals the one with the fewest', () => {
  const [a, b, c, d, e, f] = [[9, 1, 80], [12, 1, 5], [11.95, 2, 6], [8, 20, 1], [9.05, 1, 30], [9.05, 0.2, 90]].map(([edge, tracked, still]) => ({ edge, tracked, still })); // prettier-ignore
  assert.deepEqual(sharpest([a, b, c, d], 8), { tracked: 0, still: 1 });
  assert.deepEqual(sharpest([d], 8), { tracked: -1, still: -1 });
  // First those that show while an eye tracks, for there it is meant for.
  assert.equal(sharpest([a, e], 8).tracked, 1);
  assert.equal(sharpest([a, e, f], 8).tracked, 2);
});

test('on a wheel the star is not on a shutter with ghosts where another is as sharp without them', () => {
  for (const speed of [400, 700, 900])
    for (const rate of [60, 120]) {
      const all = ['none', 'none-crisp', 'one', 'eye', 'eye-crisp'].map((id) => ask(spin({ speed }), method(id, rate)));
      const star = all[sharpest(all, passes(spin(), speed)).tracked];
      for (const one of all) assert.ok(one.edge > 1.01 * star.edge || Math.round(one.tracked) >= Math.round(star.tracked));
    }
});

test('no eye is asked to keep up with more than it can', () => {
  near(limitOf(state(), { ...flat, size: [6000, 3000] }), 2700, 0);
  near(limitOf(state(), flat), 1381 / 0.6, 1);
  near(limitOf(state({ angle: 90 }), flat), 1082 / 0.6, 1);
  near(limitOf(spin(), flat) / (2 * Math.PI * 0.6 * flat.rim), 0.67, 1e-9);
  // The way goes under the panel too, which can be put away. By hand there is no way to run out of.
  near(limitOf(state(), { ...flat, page: [1705, 1082] }), 2700, 0);
  near(limitOf(state(), { ...flat, page: [1500, 1082] }), 1500 / 0.6, 1);
  near(limitOf(state({ kind: 'hand' }), { ...flat, size: [443, 700] }), 2700, 0);
});
