// camera.js and shutter.js. Where the viewer stands, and over what a picture is exposed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { charts } from '../charts.js';
import { compute } from '../compute.js';
import { homeOf } from '../fold.js';
import { apply, compose, inv, mul, range, rotation } from '../math.js';
import { sampling, shutter } from '../shutter.js';
import { update } from '../viewer/state.js';
import { close, example, load, sampleFor, stand } from './kit.js';

const wide = { width: 1728, height: 963 };

test('a chart change keeps the camera and reverse playback counts positive travel', () => {
  const state = load('#k=*642&chart=disc');
  const { eye } = stand(state);
  eye.reset({ zoom: 2, pan: [0.2, -0.1] });
  const before = eye.pose();
  Object.assign(state, update(state, { chart: 'log', rate: -0.33, playing: true }));
  eye.refit();
  assert.deepEqual(eye.pose(), before);
  const back = eye.expose(200, 0.03, () => 6).step;
  state.rate = 0.33;
  assert.ok(back > 0.5 && Math.abs(eye.expose(230, 0.03, () => 6).step - back) < 0.05);
});

test('the globe opens where the endless squares of Peirce were left', () => {
  const state = load('#k=*532&chart=peirce&paused=1');
  const { eye } = stand(state);
  eye.reset({ zoom: 0.5, pan: [7.3, -11.6] });
  // The point in the middle of the screen, in the cell.
  function middle() {
    const { matrix, zoom, pan } = eye.pose();
    const [x, y] = pan;
    const { chart, scene } = state;
    const p = apply(matrix, chart.toModel([-x / zoom, y / zoom]));
    return apply(homeOf(scene, scene.G.lift(p)), scene.G.origin);
  }
  const { chart, scene } = state;
  const before = middle();
  const { pan } = eye.pose();
  eye.refit(chart);
  assert.deepEqual(eye.pose().pan, pan, 'the same chart keeps its pan');
  Object.assign(state, update(state, { chart: 'globe' }));
  eye.refit(chart);
  assert.deepEqual(eye.pose().pan, [0, 0]);
  close(middle(), before);
  // Play goes on along a copy of its path.
  const { matrix, course } = eye.pose();
  const { G, world } = scene;
  const copy = compose(state.path.frame, course, G.inverse(matrix), world);
  close(homeOf(scene, copy), world, 'a motion of the group', 1e-6);
});

test('a plane and the balls it goes on show the pattern as near as the other did', () => {
  const state = load('#k=*442&paused=1');
  const { eye } = stand(state);
  const start = eye.view().zoom;
  eye.zoom(2, [30, 40]);
  eye.expose(20, 1 / 60, () => 1);
  for (const [id, zoom, middle] of [
    ['proj', 2, true],
    ['riemann', 2, true],
    ['plane', 2 * start],
  ]) {
    const last = state.chart;
    Object.assign(state, update(state, { chart: id }));
    eye.refit(last);
    close(eye.pose().zoom, zoom, id);
    if (middle) assert.deepEqual(eye.pose().pan, [0, 0], id);
  }
});

test('a round picture stands beside the toolbar, and one without an end in the whole window', () => {
  const beside = 362;
  for (const { id, kind, opposite, round } of charts) {
    const { eye, step } = stand(load(`#k=${sampleFor({ kind, opposite })}&chart=${id}&paused=1`), wide);
    const whole = eye.view();
    eye.resize(beside);
    eye.resize(); // as when the page comes back into sight
    const { center, radius } = eye.view();
    close(center, [(wide.width - (round ? beside : 0)) / 2, wide.height / 2], id);
    if (round) assert.ok(center[0] + radius <= wide.width - beside, id);
    // A zoom holds the point under the pointer there too, and the toolbar can go away.
    const at = [center[0] + 0.3 * radius, center[1] + 0.2 * radius];
    const under = ({ center, radius }) => at.map((v, i) => (v - center[i]) / radius);
    eye.zoom(1.5, at);
    step();
    close(under(eye.view()), [0.3, 0.2], id);
    eye.reset();
    eye.resize(0);
    close([...eye.view().center, eye.view().radius], [...whole.center, whole.radius], id);
  }
  // A window hardly wider than the toolbar leaves a smaller disc.
  const { eye } = stand(load('#k=*642'), { width: 956, height: 660 });
  eye.resize(beside);
  close(eye.view().radius, 0.47 * (956 - beside));
});

test("Mercator's map keeps its equator on the screen", () => {
  const { eye } = stand(load('#k=*532&chart=mercator&paused=1'));
  for (let i = 0; i < 20; i++) {
    eye.shift(100, 100, 'drag');
    eye.expose(20 * i, 1 / 60, () => 1);
  }
  const { pan } = eye.pose();
  close(pan[1], 0.94);
  assert.ok(pan[0] > 2);
});

test('dial bearings move in screen coordinates after a turn on each geometry', () => {
  for (const sig of Object.values(example))
    for (const dir of [0, 45, 90, 180, 315]) {
      const state = load('#k=' + sig + '&dir=' + dir + '&play=1');
      const { eye } = stand(state);
      const frame = mul(state.scene.world, rotation(0.75));
      eye.reset({ frame });
      eye.expose(500, 0.01, () => 1);
      const step = mul(inv(frame), eye.pose().matrix);
      const d = Math.hypot(step[2], step[5]);
      const angle = (dir * Math.PI) / 180;
      assert.ok(d > 0);
      close([step[2] / d, step[5] / d], [Math.cos(angle), Math.sin(angle)], sig);
    }
});

test('transported trajectory stays finite through several minutes of hyperbolic motion', () => {
  const { eye } = stand(load('#k=*642&dir=mirror.1&play=1&rate=4&shutter=0'));
  for (let i = 0; i < 3600; i++) {
    eye.expose(500 + i * 50, 0.05, () => 6);
    assert.ok(eye.pose().matrix.every((x) => Math.abs(x) < 100));
  }
});

test('the camera gives the pixels to a unit of length in the middle of each chart', () => {
  for (const [hash, over] of [
    ['#k=*642', 2],
    ['#k=*642&chart=klein', 1],
    ['#k=*532', 1],
    ['#k=2222', 1],
  ]) {
    const { eye } = stand(load(hash));
    const { scale } = eye.expose(0, 1 / 60, () => 1);
    assert.ok(Math.abs((scale * over) / eye.view().radius - 1) < 1e-5, hash);
  }
});

test('an exposure is one step long, behind the picture, with soft ends on a long step', () => {
  const lens = shutter();
  const at = (open = 1) => {
    const { poses, pixels, gap } = lens.expose({ x: 99 }, open, 864, () => 4);
    return { x: poses.map((p) => p.x), light: poses.map((p) => p.light), pixels, gap };
  };
  // At rest and with the shutter shut the view is sharp, where it stands.
  assert.deepEqual(at(), { x: [99], light: [1], pixels: 0, gap: undefined });
  lens.record({ at: (t) => ({ x: 10 * t }), pixels: 10 });
  assert.deepEqual(at(0).x, [99]);
  assert.deepEqual(at(0.5).x, [9.375, 8.125, 6.875, 5.625]);
  // The first moving picture has its whole step, evenly, and no older pose.
  let shot = at();
  assert.deepEqual([shot.x, shot.light, shot.pixels], [[8.75, 6.25, 3.75, 1.25], [1, 1, 1, 1], 10]);
  assert.deepEqual([shot.gap.at(0).x, shot.gap.at(1).x, shot.gap.pixels], [7.5, 10, 2.5]);
  // A step of two 72nds of the height goes on over the whole step before.
  lens.record({ at: (t) => ({ x: 10 + 24 * t }), pixels: 24 });
  lens.record({ at: (t) => ({ x: 34 + 24 * t }), pixels: 24 });
  // Its light rises from nothing at one end, and falls back to it at the other.
  shot = at();
  close(shot.x, [48.4, 38.8, 29.2, 19.6]);
  close(shot.light, [0.4, 0.8, 0.8, 0.4]);
  assert.deepEqual([shot.pixels, shot.gap.fades], [48, true]);
  // It never reaches further back than the picture came, nor by more than its
  // own step when that brakes.
  for (const [before, now] of [
    [1, 24],
    [96, 24],
  ]) {
    lens.record({ at: (t) => ({ x: before * t }), pixels: before });
    lens.record({ at: (t) => ({ x: before + now * t }), pixels: now });
    assert.ok(Math.abs(at().pixels - now * (1 + Math.min(before / now, now / before))) < 1e-9);
  }
  // A step is long from 4.8 px on a small screen, and from 15 px on a large one.
  for (const [side, long] of [
    [200, 346 / 72],
    [3000, 15],
  ]) {
    const step = { at: () => ({}), pixels: 1.5 * long };
    lens.record(step);
    lens.record(step);
    const { pixels } = lens.expose({}, 1, side, () => 4);
    assert.ok(Math.abs(pixels - 1.5 * step.pixels) < 1e-9);
  }
  // The picture after a stop is sharp at once.
  lens.record(null);
  assert.deepEqual(at().x, [99]);
});

test('a moving picture has a blur of one step in every chart, and a stop is sharp', () => {
  const { width, height } = wide;
  const across = range(49).map((i) => (i + 0.5) / 49);
  // A small chart in the middle of the screen or far to its side, and a close look.
  for (const { id, kind, pans, opposite } of charts)
    for (const [zoom, pan] of [
      [0.3, [0, 0]],
      [0.3, [1.2, -0.6]],
      [1, [0, 0]],
      [4, [0, 0]],
    ]) {
      const state = load(
        `#k=${{ H: '*642', E: '2222', S: opposite ? '*532' : '332' }[kind]}&chart=${id}&play=1&rate=2`,
      );
      // Without walls the pose stays in one tile.
      state.scene = { ...state.scene, walls: [] };
      const {
        chart,
        scene: { G },
      } = state;
      const { eye } = stand(state, wide);
      eye.reset({ zoom, pan });
      const before = eye.view();
      // A pattern with a clock asks for four instants, moving or not.
      let shot = eye.expose(500, 1 / 60, (pixels, least) => least, { instants: 4 });
      assert.equal(shot.views.length, 4);
      // Carry the points of a dense grid through the chart, and find the step
      // that four in five of them do not exceed.
      const {
        matrix,
        center: [x, y],
        radius,
      } = eye.view();
      const back = mul(G.inverse(before.matrix), matrix);
      const ways = across
        .flatMap((u) => across.map((v) => [(u * width - x) / radius, (y - v * height) / radius]))
        .filter((z) => chart.edge(z) * radius > 2)
        .map((z) => [z, chart.fromModel(apply(back, chart.toModel(z)))])
        .map(([z, old]) => (old ? radius * Math.hypot(z[0] - old[0], z[1] - old[1]) : 0))
        .sort((a, b) => a - b);
      const step = ways[Math.floor(0.8 * ways.length)];
      // Some maps repeat the ball, and fromModel knows the first one only.
      if (!pans)
        assert.ok(
          shot.step > 0.7 * step && shot.step < 1.4 * step,
          `${id} at ${zoom}: ${shot.step} for ${step}`,
        );
      for (let i = 1; i < 4; i++) shot = eye.expose(500 + 17 * i, 1 / 60, () => 2);
      assert.ok(shot.exposure.pixels >= shot.step && shot.exposure.pixels <= 2 * shot.step + 1e-9, id);
      state.playing = false;
      shot = eye.expose(600, 1 / 60, () => 2);
      assert.deepEqual([shot.views.length, shot.step, shot.exposure.pixels, shot.smear], [1, 0, 0, null]);
    }
});

test('the lateness of a callback moves nothing, and a shut shutter draws', () => {
  const states = [0, 3].map((late) => {
    const { eye } = stand(load('#k=332&play=1&rate=4'), wide);
    for (let i = 0; i < 9; i++) eye.expose(500 + 17 * i + late * (i % 2), 1 / 60, () => 2);
    return eye.pose().matrix;
  });
  assert.deepEqual(...states);
  const { eye } = stand(load('#k=332&play=1&rate=4&shutter=0'), wide);
  const shot = eye.expose(500, 1 / 60, () => 2);
  assert.deepEqual([shot.views.length, shot.smear], [1, null]);
});

test('the way sets the number of instants, and a tight graphics card lowers it for a while', () => {
  const taps = sampling(compute());
  const count = taps.choose;
  assert.deepEqual(
    [0.4, 6, 10, 24, 200].map((p) => count(p)),
    [1, 1, 2, 4, 5],
  );
  assert.deepEqual([count(14, 5), count(0, 4)], [5, 4]);
  assert.deepEqual(
    [1000, 0, NaN].map((n) => sampling(() => n).choose(10)),
    [5, 1, 2],
  );
  const beat = { dt: 1 / 60 };
  const drawn = (instants, ms, cause) =>
    taps.observe({ exposure: { instants }, work: { ms, done: ms }, cause, beat });
  drawn(1, 40, 'gpu');
  drawn(5, 14);
  assert.equal(count(200), 5);
  // Two answers for pictures that were already on their way count as one.
  drawn(5, 16);
  drawn(5, 16);
  assert.equal(count(200), 3);
  // Three took so long that four would not fit.
  for (let i = 0; i < 999; i++) drawn(3, 12);
  assert.equal(count(200), 3);
  for (let i = 0; i < 120; i++) drawn(3, 9);
  assert.equal(count(200), 5);
  // Without a timer only a skip tells, whatever it is put down to.
  drawn(5, undefined, 'clock');
  drawn(4, undefined, 'handover');
  drawn(3, undefined, 'clock');
  assert.equal(count(200), 3);
});
