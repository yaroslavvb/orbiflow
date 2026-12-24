// prints/jets.js and its folder. The nozzles, their inks, the fluid and its film.
import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog } from '../catalog.js';
import { AGE, PERIOD, young } from '../clock.js';
import { compute } from '../compute.js';
import { apply, dot, mod, range, total } from '../math.js';
import { copiesOf, nozzles } from '../prints/jets/nozzles.js';
import { surface } from '../surface.js';
import { assign } from '../time-color.js';
import { jets } from './kit.js';

test('every feature of the catalog has a jet, and each jet stands in the tile', () => {
  for (const sig of catalog) {
    const s = surface(sig);
    const tc = assign(s);
    const jets = nozzles(s, tc);
    assert.deepEqual(new Set(jets.filter((j) => j.push > 0).map((j) => j.feature)), new Set(s.features), sig);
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

test('a plume along a mirror has its image beside it, and a split one keeps its distance', () => {
  const s = surface('*642');
  // The copies of a jet nearest to it, over its distance to them in radii.
  const gap = (tc, jet) => {
    const [[x, y], ...others] = copiesOf(s, tc, jet).map((c) => c.place);
    const scale = 1 / (1 - (x * x + y * y) / 4);
    return Math.min(...others.map(([u, v]) => Math.hypot(u - x, v - y) * scale)) / jet.radius;
  };
  const blowing = (tc) => nozzles(s, tc).filter((j) => j.push);
  const plain = assign(s);
  for (const jet of blowing(plain)) assert.ok(gap(plain, jet) < 4);
  const timed = { ...plain, shifts: plain.shifts.map((w) => w.with(1, 0.5)) };
  for (const jet of blowing(timed)) {
    // Six radii, or a little less where a thin nozzle was widened.
    assert.ok(gap(plain, jet) > 5.4 && gap(plain, jet) < 6.1);
  }
});

test('the features take the inks in the order of the symbol, wherever the polygon starts', () => {
  for (const sig of catalog) {
    const numbers = surface(sig).features.map((f) => f.number);
    const sorted = numbers.toSorted((a, b) => a - b);
    assert.deepEqual(numbers, sorted, sig);
  }
  const inks = (hash) => jets(hash).uniforms;
  // Four corners, each with a jet and a light at its point.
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
  const grid = (hash) => jets(hash).settle({ delta: 0, pixels: 240 }).grid;
  const plain = grid('#k=**&tc=t6.0.0.1');
  const color = grid('#k=**&tc=c3.0.0.1_t6.0.0.1');
  assert.equal(color.simRes, plain.simRes);
  assert.ok(color.dyeRes > plain.dyeRes);
  assert.ok(color.dyeRes <= 1280);
});

test('a pressure alternative can change on the next step without rebuilding either grid', () => {
  const calls = [];
  const passes = [];
  let limit = 0;
  const pick = compute({
    available: (stage) => (stage === 'pressure' ? limit : 0),
    alternatives: {
      pressure: [5, 3].map((iterations) => ({
        flops: ({ velocity }) => velocity.width ** 2 * iterations,
        run: (work, project) => project({ ...work, iterations }),
      })),
    },
  });
  const run = (stage, ...args) => (calls.push(stage), pick(stage, ...args));
  const { draw } = jets('#k=*642&tc=', {
    run,
    seen: (_, { divergence, pressure }) => divergence && passes.push(pressure),
  });
  // The first step is taken when the fluid is made.
  assert.deepEqual(calls.slice(0, 3), ['grid', 'sheet', 'force']);
  assert.equal(calls.at(-1), 'ink');
  for (const [i, cost] of [0, 4, 6].entries()) {
    limit = 160 ** 2 * cost;
    passes.length = calls.length = 0;
    assert.deepEqual(draw({ pixels: 200 }).grid, { simRes: 160, dyeRes: 640 });
    // The flow moves in two halves of a step, with two sweeps to a pass.
    assert.equal(passes.length, 2 * [5, 2, 3][i]);
    assert.equal(new Set(passes).size, 2);
    const half = ['force', 'stir', 'pressure', 'advect'];
    assert.deepEqual(calls, ['sheet', ...half, ...half, 'ink']);
  }
});

test('the sheet of ink follows the view, and a coarser one waits for a margin', () => {
  const { draw, settle, live } = jets('#k=*642');
  const count = live();
  // A sheet has four textures. Each picture makes one, and the last shows it.
  const { dye } = draw({ pixels: 900 });
  assert.equal(live(), count + 1);
  for (const more of [2, 3]) {
    assert.equal(draw({ pixels: 900 }).dye, dye);
    assert.equal(live(), count + more);
  }
  assert.deepEqual([draw({ pixels: 900 }).grid.dyeRes, live()], [1024, count]);
  const sizes = [];
  for (const pixels of [300, 630, 650, 600, 520, 500, 900, 1100, 1500, 9000, 1500, 1000, 800, 100]) {
    const { grid, dye } = settle({ pixels });
    assert.equal(dye.width, grid.dyeRes);
    // A sheet that is out of use gives its memory back.
    assert.equal(live(), count);
    sizes.push(grid.dyeRes);
  }
  assert.deepEqual(sizes, [640, 640, 800, 800, 800, 640, 1024, 1280, 1600, 2048, 2048, 1280, 1024, 640]);
  // While the fluid stands still a zoom has nothing to add.
  const rest = (pixels) => settle({ delta: 0, paused: true, pixels }).grid.dyeRes;
  assert.deepEqual([rest(9000), rest(100)], [640, 640]);
});

test('every picture gets one step of the fluid, and a paused launch runs for a while', () => {
  let steps = 0;
  const run = (stage, ...args) => ((steps += stage === 'ink'), compute()(stage, ...args));
  for (const paused of [false, true]) {
    const { draw } = jets('#k=*642', { run });
    const picture = (delta, paused = false) => {
      const before = steps;
      draw({ delta, paused });
      return steps - before;
    };
    // It runs for 1.2 seconds, a few steps to a picture.
    if (paused) {
      const launch = range(30).map(() => picture(0, true));
      assert.equal(total(launch), 72);
      assert.ok(Math.max(...launch) <= 4 && launch.at(-1) === 0);
    }
    for (let i = 0; i < 3600; i++) assert.equal(picture(1 / 60), 1);
    // Another screen still runs the fluid at the same speed.
    const slower = range(720).map(() => picture(1 / 72));
    assert.ok(Math.max(...slower) === 1 && Math.abs(total(slower) - 600) <= 1);
  }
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

test('a new sheet starts from the ink of the last one, and a delayed page follows the last tick', () => {
  const draws = [];
  const seen = (target, inputs) => draws.push([target, inputs]);
  const plain = jets('#k=*642', { seen });
  const { dye } = plain.draw();
  draws.length = 0;
  const next = plain.settle({ pixels: 900 }).dye;
  assert.notEqual(next, dye);
  assert.ok(draws.some(([target, inputs]) => target === next && inputs.dye === dye));

  const timed = jets('#k=*642&tc=t2.0.0.1', { seen });
  draws.length = 0;
  for (let i = 0; i < 240; i++) timed.draw();
  const pulls = draws.map(([, { pull }]) => pull).filter((p) => p != null);
  assert.equal(pulls.length, 40);
  assert.ok(pulls.slice(0, 30).every((p) => p === 0) && pulls.at(-1) > 0);
});

test('where time turns round, now and the moment on film add up to a turn of the clock', () => {
  // A graphics card that notes at which step each shot of the film was taken.
  const watch = (hash) => {
    const taken = new Map();
    const looks = [];
    const clocks = [];
    const pulls = [];
    let now = 0;
    function seen(target, inputs) {
      // Some passes work at the moment on film.
      now = Math.max(now, Math.round(60 * (inputs.seconds ?? 0)));
      taken.set(target, now);
      // The flow of a shot is pulled toward the one that was taken a tick ago.
      if (inputs.pull) assert.ok(Math.abs(now - taken.get(inputs.past) - 720 / inputs.phases) < 1, hash);
      const at = [inputs.inkBefore, inputs.inkAfter].map((shot) => taken.get(shot));
      if (inputs.dye && inputs.gaps) looks.push({ now, ...inputs, at });
      if (inputs.phases) clocks.push(inputs.phases);
      if (inputs.pull != null) pulls.push(inputs.pull);
    }
    return { ...jets(hash, { seen }), looks, pulls, pages: () => clocks.at(-1) };
  };
  // Two mirrors of ** a part of the period apart use every division.
  const most = range(11).map((i) => `**&tc=t${i + 2}.r0.r1.0`);
  const few = ['t2.0.0.r0', 't2.0.0.r1', 't4.r1.0.r2', 't12.r5.r5.r5'];
  for (const tc of [...most, ...few.map((tc) => '*642&tc=' + tc)]) {
    const film = watch('#k=' + tc);
    const { looks, pulls } = film;
    const { m, time, rev } = film.tc;
    let pictures = 0;
    while (film.draw().solved < 1) assert.ok(pictures++ < 200);
    // The film comes in once it is full. A picture that is counted has a step or
    // two, and those with more belong to the solve.
    assert.deepEqual([looks[40].shown, looks.at(-1).shown], [0, 1]);
    assert.ok(looks.at(-1).now - looks.at(-2).now < 3);
    for (let i = 0; i < 1500; i++) film.draw();
    // The flow repeats the film from then on.
    assert.deepEqual([pulls[0], pulls.at(-1)], [0, 1]);
    const offset = (time[rev.indexOf(1)] * 360) / m;
    const tick = 720 / film.pages();
    for (const { now, gaps, at, sum } of looks.slice(-1500)) {
      // The shots around that moment were taken, on both sides of it.
      const then = at.map((step, i) => step - 60 * gaps[i]);
      assert.ok(Math.abs(then[0] - then[1]) < 1e-6 && gaps[0] <= 0 && gaps[1] > 0 && at[1] <= now, tc);
      // It keeps the law, also between two steps.
      const ticks = (now + then[0] - offset) / tick;
      assert.ok(Math.abs(ticks - Math.round(ticks)) * tick < 1e-6, tc);
      assert.ok(Math.abs(Math.sin(Math.PI * (sum - (now + then[0]) / 360))) < 1e-6, tc);
      assert.ok(now - then[0] <= 371, tc);
    }
  }
  // A paused launch is solved too, and a sheet that is out of use goes.
  const { draw, looks, live } = watch('#k=*642&tc=t2.0.0.r0');
  const before = live();
  let steps = 0;
  for (let i = 0; i < 300; i++) steps += draw({ delta: 0, paused: true }).solved < 1;
  assert.ok(steps > 80 && steps < 200);
  assert.equal(looks.at(-1).now, 793);
  assert.equal(live(), before);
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
