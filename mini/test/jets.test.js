// prints/jets.js and its folder. The nozzles, their inks, the fluid and its film.
import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog } from '../catalog.js';
import { AGE, PERIOD, young } from '../clock.js';
import { compute } from '../compute.js';
import { apply, dot, mod, placeOf, range, total } from '../math.js';
import { clocksOf } from '../prints/jets/atlas.js';
import { stretchesOf } from '../prints/jets/film.js';
import { flowGLSL } from '../prints/jets/flow.js';
import { copiesOf, nozzles } from '../prints/jets/nozzles.js';
import { walkGLSL } from '../prints/jets/walk.js';
import { surface } from '../surface.js';
import { assign } from '../time-color.js';
import { close, jets } from './kit.js';

test('every feature of the catalog has a jet, and each jet stands in the tile', () => {
  for (const sig of catalog) {
    const s = surface(sig);
    const tc = assign(s);
    const jets = nozzles(s, tc);
    assert.deepEqual(new Set(jets.map((j) => j.feature)), new Set(s.features), sig);
    for (const jet of jets) {
      const copies = copiesOf(s, tc, jet);
      assert.ok(copies.flatMap((c) => [...c.place, ...c.copy]).every(Number.isFinite), sig);
      const [x, y, u, v] = copies[0].place;
      const f = 1 / (1 + (s.G.curvature * (x * x + y * y)) / 4);
      const p = apply(s.world, [x * f, y * f, 2 * f - 1]);
      assert.ok(
        s.walls.every((w) => dot(p, w.normal) <= 1e-5),
        sig,
      );
      assert.ok(Math.abs(Math.hypot(u, v) - 1) < 1e-9, sig);
      assert.ok(
        [x, y].every((z, i) => z > s.low[i] && z < s.low[i] + s.span[i]),
        sig + ' has a jet off its page',
      );
    }
  }
});

test('a plume runs on a mirror, where it is its own image, and a split one keeps its distance', () => {
  const s = surface('*642');
  // The copies of a jet nearest to it, over its distance to them in radii.
  const gap = (tc, jet) => {
    const [[x, y], ...others] = copiesOf(s, tc, jet).map((c) => c.place);
    const scale = 1 / (1 - (x * x + y * y) / 4);
    return Math.min(...others.map(([u, v]) => Math.hypot(u - x, v - y) * scale)) / jet.radius;
  };
  const plain = assign(s);
  const timed = { ...plain, shifts: plain.shifts.map((w) => w.with(1, 0.5)) };
  for (const tc of [plain, timed]) {
    for (const jet of nozzles(s, tc)) {
      const away = Math.min(...s.walls.map((w) => Math.abs(dot(w.normal, placeOf(jet.frame)))));
      assert.equal(away < 1e-9 && !jet.sway, tc === plain);
      // Six radii, or a little less where a thin jet was widened.
      assert.ok(gap(plain, jet) > 5.4 && gap(plain, jet) < 6.1);
    }
  }
});

test('large nozzles stand beside the mirrors, with a light in the middle of each flower', () => {
  for (const sig of ['*642', '*442', '*333', '*532', '*882', '632', '2*32']) {
    const s = surface(sig);
    const tc = assign(s);
    const [small, large] = [false, true].map((size) => nozzles(s, tc, size));
    // A nozzle is as wide at a thin jet as at the others.
    for (const { usual } of small) close(usual, Math.max(...small.map((jet) => jet.radius)));
    const lights = large.filter((jet) => !jet.push);
    assert.equal(large.length - lights.length, small.length);
    for (const [i, { feature, frame, radius, rhythm }] of small.entries()) {
      const pair = large[i];
      assert.ok(pair.rhythm === rhythm && Math.abs(pair.radius / radius - 1) < 0.1);
      const away = Math.min(...s.walls.map((w) => Math.abs(dot(w.normal, placeOf(pair.frame)))));
      if (feature.kind !== 'corner') assert.deepEqual(pair.frame, frame);
      else if (s.kind !== 'S' || feature.order > 2)
        assert.ok(away > 0.5 * radius && away < 1.3 * radius, `${sig} has a jet ${away / radius} radii off`);
      const [light, ...others] = lights.filter((jet) => jet.rhythm === rhythm);
      assert.ok(light && !others.length && light.frame === feature.home);
    }
    // A wall that moves the clock would split a light.
    const timed = { ...tc, shifts: tc.shifts.map((w) => w.with(1, 0.5)) };
    assert.ok(nozzles(s, timed, true).every((jet) => jet.push));
  }
});

test('no more than four copies of jets reach one place, as many as the list of a texel holds', () => {
  for (const sig of catalog) {
    const s = surface(sig);
    const tc = assign(s);
    const scale = (x, y) => 1 / Math.max(1e-4, 1 + (s.G.curvature * (x * x + y * y)) / 4);
    const [small, large] = [false, true].map((size) =>
      nozzles(s, tc, size).flatMap((jet) =>
        copiesOf(s, tc, jet).map(({ place: [x, y] }) => ({ x, y, reach: 2.7 * jet.radius })),
      ),
    );
    const side = range(64).map((i) => (i + 0.5) / 64);
    const [u, v] = [0, 1].map((k) => side.map((t) => s.low[k] + t * s.span[k]));
    for (const a of u) {
      for (const b of v) {
        // As nearby() has it, on the coarsest grid of the flow.
        const texel = (Math.hypot(...s.span) / 96 / 2) * scale(a, b);
        const gap = ({ x, y }) => Math.hypot(a - x, b - y) * Math.sqrt(scale(a, b) * scale(x, y));
        if (s.G.kind === 'H' && a * a + b * b > 3.8) continue;
        for (const copies of [small, large])
          assert.ok(copies.filter((c) => gap(c) < c.reach + texel).length <= 4, sig);
      }
    }
  }
});

test('the features take the inks in the order of the symbol, wherever the polygon starts', () => {
  for (const sig of catalog) {
    const numbers = surface(sig).features.map((f) => f.number);
    const sorted = numbers.toSorted((a, b) => a - b);
    assert.deepEqual(numbers, sorted, sig);
  }
  const inks = (hash) => jets(hash).uniforms;
  // Four corners, each with a jet and the light in the middle of its flower.
  assert.deepEqual(inks('#k=*2222').slots, [0, 1, 2, 3, 0, 1, 2, 3]);
  // A single crosscap has three jets, in an ink each.
  assert.deepEqual(inks('#k=x').slots, [0, 1, 2]);
  // A symmetry of two colors shifts two inks, also with a delay. A timing alone
  // keeps all of them.
  for (const token of ['c2.0.0.1', 'c2.0.0.1_t2.0.0.1']) {
    const { slots, planes, tones } = inks('#k=*642&tc=' + token);
    assert.deepEqual([slots.slice(0, 3), planes, tones.length], [[0, 1, 0], 2, 12]);
  }
  const { slots, planes, tones } = inks('#k=*642&tc=t2.0.0.1');
  assert.deepEqual([slots.slice(0, 3), planes, tones.length], [[0, 1, 2], 1, 48]);
});

test('three inks take more pages of the ink and none of the flow', () => {
  const grid = (hash) => jets(hash).draw({ pixels: 240 }).grid;
  const plain = grid('#k=**&tc=t6.0.0.1');
  const color = grid('#k=**&tc=c3.0.0.1_t6.0.0.1');
  assert.equal(color.simRes, plain.simRes);
  assert.ok(color.dyeRes > plain.dyeRes);
  assert.ok(color.dyeRes <= 1280);
});

test('a stage can go another way from the next step on without rebuilding either grid', () => {
  const calls = [];
  let passes = 0;
  let limit = 0;
  const pick = compute({
    available: (stage) => (stage === 'pressure' ? limit : 0),
    // Solve for the pressure again and again.
    alternatives: {
      pressure: [5, 3].map((times) => ({
        flops: ({ velocity }) => velocity.width ** 2 * times,
        run: (work, standard) => range(times).forEach(() => standard(work)),
      })),
    },
  });
  const run = (stage, ...args) => (calls.push(stage), pick(stage, ...args));
  const seen = (...[, , name]) => (passes += /fall|^freed|^farOf/.test(name));
  const { draw } = jets('#k=*642&tc=', { run, seen });
  assert.deepEqual(calls, ['grid', 'sheet']);
  for (const [i, cost] of [0, 4, 6].entries()) {
    limit = 160 ** 2 * cost;
    passes = calls.length = 0;
    assert.deepEqual(draw({ pixels: 200 }).grid, { simRes: 160, dyeRes: 640 });
    // The flow moves in two halves of a step. Each falls by the last far pressure and makes the next.
    assert.equal(passes, 2 * (1 + 2 * [1, 3, 5][i]));
    assert.deepEqual(calls, ['sheet', 'blow', 'pressure', 'blow', 'pressure', 'ink']);
  }
});

test('the sheet of ink follows the view, and a coarser one waits for a margin', () => {
  const { draw, live } = jets('#k=*642');
  const count = live();
  const sizes = [];
  for (const pixels of [300, 630, 650, 600, 520, 500, 900, 1100, 1500, 9000, 1500, 1000, 800, 100]) {
    const { grid, dye } = draw({ pixels });
    assert.equal(dye.width, grid.dyeRes);
    // A sheet that is out of use gives its memory back.
    assert.equal(live(), count);
    sizes.push(grid.dyeRes);
  }
  assert.deepEqual(sizes, [640, 640, 800, 800, 800, 640, 1024, 1280, 1600, 2048, 2048, 1280, 1024, 640]);
  // While the fluid stands still a zoom has nothing to add.
  const rest = (pixels) => draw({ delta: 0, paused: true, pixels }).grid.dyeRes;
  assert.deepEqual([rest(9000), rest(100)], [640, 640]);
});

test('the texels of the ink are squares, as long as both sides of a page have room', () => {
  for (const sig of ['*642', '3333', '*23i', '**', 'o', '*532']) {
    const { draw } = jets('#k=' + sig + '&tc=');
    const { span } = surface(sig);
    for (const pixels of [300, 900, 1700, 3000]) {
      const { width, height } = draw({ pixels }).dye;
      assert.ok(Math.max(width, height) <= 2048 && !(width % 2) && !(height % 2));
      const [x, y] = [width, height].map((n, i) => n / span[i]); // to a unit of length
      // The longer side stops at the limit, and the shorter one may go on.
      if (Math.max(width, height) < 2048) assert.ok(Math.abs(x / y - 1) < 0.01, sig);
      const enough = (0.99 * pixels) / Math.max(...span);
      assert.ok((x > enough || width === 2048) && (y > enough || height === 2048), sig);
    }
  }
});

test('every picture gets one step of the fluid, and a paused launch runs for a while first', () => {
  let halves = 0;
  const run = (stage, ...args) => ((halves += stage === 'blow'), compute()(stage, ...args));
  for (const paused of [false, true]) {
    const { draw } = jets('#k=*642', { run });
    const picture = (delta, paused = false) => {
      const before = halves;
      draw({ delta, paused });
      return (halves - before) / 2;
    };
    // That takes three seconds of the pattern at once.
    if (paused) assert.deepEqual([picture(0, true), picture(0, true)], [180, 0]);
    for (let i = 0; i < 3600; i++) assert.equal(picture(1 / 60), 1);
    // Another screen still runs the fluid at the same speed.
    const slower = range(720).map(() => picture(1 / 72));
    assert.ok(Math.max(...slower) === 1 && Math.abs(total(slower) - 600) <= 1);
    assert.deepEqual(new Set(range(60).map(() => picture(1 / 10))), new Set([6]));
  }
});

test('after a change of the nozzles a page that is paused flows on until its older ink has gone', () => {
  let steps = 0;
  const { draw } = jets('#k=*442', { seen: (_, __, name) => (steps += name === 'press(p)') });
  // How many steps of the flow so many pictures take. There are four quarters to a stretch, and two steps.
  const taken = (pictures, options) => {
    const before = steps;
    range(pictures).forEach(() => draw(options));
    return (steps - before) / 2;
  };
  assert.equal(taken(60), 60);
  const paused = { delta: 0, paused: true };
  assert.equal(taken(20, paused), 0);
  assert.equal(taken(500, { ...paused, nozzle: 0.5 }), 6 * 60);
  // It stops where the page goes on by itself.
  taken(30, { ...paused, nozzle: 0.7 });
  assert.equal(taken(10, { nozzle: 0.7 }), 10);
  assert.equal(taken(20, { ...paused, nozzle: 0.7 }), 0);
});

test('the rhythms of the jets go on unbroken for days, in the digits of a shader', () => {
  for (const day of [0, 1, 30]) {
    const long = day * 86400 + 4321.5;
    assert.equal(young(12.5), 12.5);
    assert.ok(young(long) < 2 * AGE * PERIOD);
    assert.ok(young(long) >= AGE * PERIOD || long < AGE * PERIOD, 'the jets wake only once');
    const periods = (long - young(long)) / PERIOD;
    assert.ok(Math.abs(periods - Math.round(periods)) < 1e-6, 'the clock comes round with them');
    // The lengths that jets.js asks for, in seconds.
    for (const length of [4.6, 5.03, 6.32, 7.9, 11.22, 20.5, 1.1]) {
      const rounds = (seconds) => (seconds / PERIOD) * (Math.round((PERIOD / length) * AGE) / AGE);
      const apart = rounds(long) - rounds(young(long));
      assert.ok(Math.abs(apart - Math.round(apart)) < 1e-6, `${length} s after ${day} days`);
    }
  }
});

test('a picture of another size comes from the same sheet of ink', () => {
  const draws = [];
  const { draw } = jets('#k=*642', { seen: (target, inputs) => draws.push({ target, inputs }) });
  for (let i = 0; i < 25; i++) draw();
  const { kept } = draws.at(-1).inputs;
  const { dye } = draw({ pixels: 900 });
  const { target, inputs } = draws.at(-1);
  assert.deepEqual([target.texture, inputs.kept], [dye.texture, kept]);
  assert.ok(kept.width < dye.width);
});

// A graphics card that notes the moment in seconds that each sheet belongs to, on the clocks of
// its own pages, and asks whether everything that is put together belongs to one moment. In a
// view where time turns round that is the law of the picture and of its flow.
function clockwork(hash) {
  const period = (seconds) => Math.abs(PERIOD * (seconds / PERIOD - Math.round(seconds / PERIOD)));
  const moment = new Map();
  const count = {};
  const pulls = [];
  const times = []; // of the pictures in a view where time turns round
  const reel = []; // of the sheets on film
  const cut = new Set(); // the pictures, which leave out thin ink
  const weights = []; // of the pictures, over the ones before
  let longest = 0;
  // The pull grows until the end of the film leads to its start. In the first tick there is none.
  const grows = () =>
    pulls.every((pull, i) => pull === 1 / (pulls.length - i) || (!pull && 3 * i < pulls.length));
  function seen(target, inputs, name = '') {
    const at = (field) => moment.get(field) ?? NaN; // nothing yet, which agrees with everything
    const agree = (a, b, what) => assert.ok(!(period(a - b) > 1e-9), `${what} of ${hash}: ${a} and ${b}`);
    const { velocity, seconds, shot, ahead, mirrored, sum, dt, far } = inputs ?? {};
    count[name] = (count[name] ?? 0) + 1;
    if (dt) agree(at(far), seconds - dt, 'the far pressure');
    // The other jets carry the flow with the wind of the middle of a stretch.
    if (dt && mirrored) {
      const middle = 4 * dt * (Math.ceil(seconds / (4 * dt) - 1e-6) - 0.5);
      agree(at(mirrored) + middle, PERIOD * sum, 'the wind that carries the flow');
    }
    if (seconds != null) moment.set(target, seconds);
    else if (velocity) moment.set(target, at(velocity));
    if (name === 'farOf(p)') moment.set(target, at(inputs.surplus));
    if (name === 'hold(p)') {
      pulls.push(inputs.pull);
      agree(at(shot) + PERIOD * ahead, at(velocity), 'the last tick');
    }
    if (name.startsWith('blown')) {
      moment.set(target, at(shot) + PERIOD * ahead);
      if (mirrored) agree(at(shot) + PERIOD * ahead + at(mirrored), PERIOD * sum, 'the wind');
    }
    if (name === 'read(kept,p)') {
      moment.set(target, at(inputs.kept));
      reel.push(at(inputs.kept));
      if (cut.has(inputs.kept)) cut.add(target);
    }
    if (/laid|meet|read\(kept/.test(name))
      assert.equal((target.width / target.layout.side[0]) % 2, 0, `a page of ${hash} has odd texels`);
    if (!/laid|meet/.test(name)) return;
    // Each walk leads to the moment of its sheet, through the middle of each stretch of time.
    const { kept, later, past, future, clocks = [0, 0] } = inputs;
    agree(at(kept) + PERIOD * clocks[0], seconds - total(past), 'the ink that is laid');
    if (later) agree(at(later) + seconds + total(future), PERIOD * clocks[1], 'the ink that is caught');
    if (later && inputs.show) {
      times.push(seconds);
      weights.push(inputs.weight);
    }
    assert.ok(!cut.has(kept) && !cut.has(later), 'ink flows on without its thin part');
    cut[inputs.show ? 'add' : 'delete'](target);
    assert.ok(seconds < 0.17 || moment.has(kept), 'a walk leads to an empty sheet');
    for (const [way, lengths] of [[-1, past], ...(later ? [[1, future]] : [])]) {
      let end = seconds;
      for (const [i, length] of lengths.entries()) {
        const wind = inputs['wind' + (5 + way * i)];
        assert.ok(wind || !length, `${hash} has a wind too few`);
        const middle = at(wind) - end - (way * length) / 2;
        if (length && middle) assert.ok(period(middle) < 0.0175, `a wind of ${hash}`);
        end += way * length;
      }
      longest = Math.max(longest, total(lengths));
    }
  }
  const { draw, ...rest } = jets(hash, { seen });
  function picture(options) {
    const shot = draw(options);
    assert.ok(cut.has(shot.dye), 'a picture has its thin ink');
    return shot;
  }
  return {
    ...rest,
    draw: picture,
    count,
    pulls,
    grows,
    times,
    weights,
    reel,
    period,
    longest: () => longest,
  };
}

test('the steps of a walk end at the same parts of a stretch, however much of it has gone by', () => {
  const [, rule] = walkGLSL.match(/ part = (.*);\n/);
  const partOf = Function('left', 'size', 'return ' + rule.replace(/ceil|max/g, 'Math.$&'));
  for (const m of [1, 7, 8, 11]) {
    const stretches = stretchesOf(m);
    // A picture at 60 or 120 a second need not come at a quarter of a stretch.
    for (const step of range(120 * PERIOD)) {
      const now = ((step + 1) * stretches) / (120 * PERIOD);
      const whole = ((now - Math.ceil(now) + 1) * PERIOD) / stretches;
      for (const [size, most] of [
        [whole, 1],
        [1 / 60, 2],
        [1 / 240, 8],
      ]) {
        let left = whole;
        for (let steps = 0; left > 1e-9; steps++) {
          const part = partOf(left, size);
          assert.ok(part > 0 && part < 1.2 * size && steps < most, `a step of ${part} s of ${left}`);
          left -= part;
          close(left / size, Math.round(left / size));
        }
        close(left, 0);
      }
    }
  }
});

test('where time turns round, two moments of the ink and of the flow add up to a turn of the clock', () => {
  // Two mirrors of ** a part of the period apart use every division.
  const most = range(11).map((i) => `**&tc=t${i + 2}.r0.r1.0`);
  const few = ['t2.0.0.r0', 't2.0.0.r1', 't4.r1.0.r2', 't12.r5.r5.r5'].map((tc) => '*642&tc=' + tc);
  for (const hash of [...most, ...few]) {
    const { draw, count, grows, times, weights, reel, period, longest, live, tc } = clockwork('#k=' + hash);
    draw();
    const fields = live();
    let pictures = 0;
    while (draw().solved < 1) assert.ok(pictures++ < 60);
    assert.ok(grows(), 'pulls');
    // The last picture of the flow stays while the ink is filmed, to the end of its fifth period.
    // The pattern then goes on from there.
    close(reel.at(-1), 30);
    assert.ok(times.at(-2) < 18.1 && period(times.at(-1) - times.at(-2)) < 1e-9);
    // From then on a picture is one pass and a small one, and every other one has a wind to find.
    const before = { ...count };
    for (let i = 0; i < 1500; i++) draw();
    // It goes on at the usual pace, and does not make up for the time of the solve.
    const last = times.slice(-1500);
    assert.ok(
      last.every((t, i) => !i || Math.abs(t - last[i - 1] - 1 / 60) < 1e-9),
      hash,
    );
    const passes = Object.keys(count).filter((name) => count[name] > before[name]);
    assert.deepEqual(passes.sort(), ['blown(p)+caught(p)', 'finish(meet(p))', 'spread(p)']);
    assert.equal(count['finish(meet(p))'] - before['finish(meet(p))'], 3000);
    assert.ok(count['blown(p)+caught(p)'] - before['blown(p)+caught(p)'] < 900);
    assert.ok(longest() < 0.172, `${hash} walks for ${longest()} s`);
    // After a change of the nozzles all of the ink on film is laid anew, two sheets at a picture or
    // fewer larger ones, while the pattern goes on and each picture lies thinly over the last one.
    // Then all is as before, with no sheet more.
    const old = { ...count, sheets: reel.length };
    const pause = reel.at(-1) - reel.at(-2);
    const sheets = Math.round((3 * PERIOD) / pause);
    const takes = Math.ceil((sheets * clocksOf(tc).divisions) / 2);
    range(takes).forEach(() => assert.ok(draw({ nozzle: 1 }).wet, hash));
    range(60).forEach(() => assert.ok(!draw({ nozzle: 1 }).wet, hash));
    const laid = [...range(takes).fill(0.2), ...range(60).fill(1)];
    assert.deepEqual(weights.slice(-takes - 61), [1, ...laid]);
    const anew = reel.slice(old.sheets - 1);
    anew.slice(1).forEach((time, i) => close(time - anew[i], pause, hash));
    close(anew.at(-1) - anew[0], 3 * PERIOD, hash);
    assert.equal(count['finish(meet(p))'] - old['finish(meet(p))'], 2 * (takes + 60));
    assert.equal(live(), fields);
  }
  // A paused launch is solved too, and the picture then follows the zoom.
  const { draw, weights } = clockwork('#k=*642&tc=t2.0.0.r0');
  let pictures = 0;
  while (draw({ delta: 0, paused: true }).solved < 1) assert.ok(pictures++ < 100);
  const width = (pixels) => draw({ delta: 0, paused: true, pixels }).dye.width;
  assert.deepEqual([width(300), width(900), width(300)], [1024, 2048, 1024]);
  // One of another size has nothing to lie over.
  weights.length = 0;
  for (const pixels of [900, 900, 300, 300]) draw({ delta: 0, nozzle: 0.9, pixels });
  assert.deepEqual(weights, [1, 0.2, 1, 0.2]);
});

test('large nozzles in the corners make another flow, for which a film is solved anew', () => {
  for (const token of ['t2.0.0.r0', 't2.0.0.r1', 't4.r1.0.r2', 't12.r5.r5.r5', 't2.0.0.1']) {
    const { draw, count, pulls, grows, period, times, live, tc } = clockwork('#k=*642&tc=' + token);
    const { turned, divisions } = clocksOf(tc);
    function solve(nozzle) {
      const [stood, shown, solved] = [times.at(-1), times.length, count['freed(p)']];
      pulls.length = 0;
      let pictures = 1;
      while (draw({ nozzle }).solved < 1) assert.ok(pictures++ < 100 && times.length === shown);
      if (!turned) while (count['freed(p)'] < solved + 3 * 4 * 180) draw({ nozzle });
      // The last picture stood all the while. The pattern goes on from there, and comes up by degrees.
      else assert.ok(pictures > 50 && period(times.at(-1) - stood) < 1e-9);
      // With delays alone no ink is on film, and none is laid anew, however long it goes on.
      const wet = range(turned ? 400 : 2000).map(() => +!!draw({ nozzle }).wet);
      assert.equal(1 + total(wet), turned ? 18 * divisions : 1);
      // From then on nothing is solved any more, and no ink is left to lay.
      assert.ok(grows() && !wet.at(-1), 'pulls');
      assert.equal(count['freed(p)'], solved + 3 * 4 * 180);
    }
    draw();
    const fields = live();
    range(1200).forEach(() => draw());
    solve(0.6);
    range(77).forEach(() => draw({ nozzle: 0.5 }));
    solve(1);
    assert.equal(live(), fields);
  }
  // A view that opens with small ones is solved for these at once, and leaves no other flow.
  const small = clockwork('#k=*642&tc=t2.0.0.r0');
  while (small.draw({ nozzle: 0.2 }).solved < 1);
  assert.ok(range(400).every(() => !small.draw({ nozzle: 0.2 }).wet));
  // The jets of a cone stay where they are, and only the ink on film is laid anew.
  const { draw } = clockwork('#k=432&tc=t2.r0.0');
  while (draw().solved < 1);
  assert.equal(draw({ nozzle: 1 }).solved, 1);
  assert.ok(draw({ nozzle: 1 }).wet);
});

test('a flow with a clock comes round after three periods, and is not solved any more', () => {
  for (const hash of ['#k=*642&tc=t2.0.0.1', '#k=**&tc=t7.0.0.1', '#k=**&tc=t11.0.0.2']) {
    const { draw, count, grows, tc } = clockwork(hash);
    for (let i = 0; i < 1090; i++) draw();
    const solved = count['freed(p)'];
    assert.ok(solved > 2100 && grows());
    for (let i = 0; i < 1000; i++) assert.equal(draw().solved, 1);
    assert.equal(count['freed(p)'], solved);
    const kept = Math.floor(2090 / Math.floor((5 * 360) / stretchesOf(tc.m)));
    assert.equal(
      count['finish(past[0]>0. ? laid(p,0.) : read(kept,p))'],
      2090 + kept,
      'a pass for each picture and each kept sheet',
    );
  }
});

test('each clock that a copy can have has a page, and nothing else does', () => {
  for (const hash of [
    '*642&tc=t2.0.0.1',
    '*642&tc=t4.2.0.2',
    '*442&tc=t2.0.0.r0',
    '*642&tc=t2.0.0.r1',
    '*642&tc=t4.r1.0.r2',
    '**&tc=t12.r1.r5.0',
  ]) {
    let layout;
    const { tc } = jets('#k=' + hash, { seen: (target) => (layout ??= target.layout) });
    // Walk from home over the walls until they lead to no new tick or direction.
    const clocks = new Set(['0,1']);
    for (const clock of clocks) {
      const [tick, way] = clock.split(',');
      for (const [, delay, turn] of tc.shifts)
        clocks.add(mod(Math.round(tick * turn + delay * tc.m), tc.m) + ',' + way * turn);
    }
    const { divisions, phases, first } = layout;
    const delay = (id) => (id % divisions) / divisions + (id < divisions ? 0 : first);
    const pages = range(phases).map(
      (id) => (Math.round(delay(id) * tc.m) % tc.m) + (id < divisions ? ',1' : ',-1'),
    );
    assert.deepEqual(pages.sort(), [...clocks].sort(), hash);
  }
});
