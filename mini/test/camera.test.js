// camera.js and shutter.js. Where the viewer stands, and over what a picture is exposed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lapse } from '../play/course.js';
import { charts } from '../charts.js';
import { homeOf } from '../fold.js';
import { I3, ORIGIN, TAU, apply, compose, inv, minus, mul, placeOf, range, rotation } from '../math.js';
import { spaces, total, unit } from '../math.js';
import { seenElsewhere } from '../render/smear.js';
import { shutter } from '../shutter.js';
import { surface } from '../surface.js';
import {} from '../viewer/link.js';
import { update } from '../viewer/state.js';
import { close, example, load, sampleFor, shaped, spaceOf, stand } from './kit.js';

const wide = { width: 1728, height: 963 };

test('a chart change keeps the camera, and Play gathers its pace', () => {
  const state = load('#k=*642&chart=disc');
  const { eye } = stand(state);
  eye.reset({ zoom: 2, pan: [0.2, -0.1] });
  const before = eye.pose();
  const { chart } = state;
  Object.assign(state, update(state, { chart: 'log', rate: 0.33, playing: true }));
  eye.refit(chart);
  assert.deepEqual(eye.pose(), before);
  const step = () => eye.expose(0.03).step;
  // It gathers its pace in a third of a second.
  const starts = range(12).map(step);
  assert.ok(starts.every((way, i) => !i || way >= starts[i - 1] - 1e-9) && starts[0] < 0.1 * starts[11]);
  assert.ok(step() > 0.5);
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
    return placeOf(homeOf(scene, scene.G.lift(p)));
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
  eye.expose(1 / 60);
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

test('a ball stays as a hand has turned it on another chart, and leans back again at the start', () => {
  for (const sig of ['*442', '5.']) {
    const state = load(`#k=${sig}&chart=riemann&paused=1`);
    const { eye, step } = stand(state);
    const { ball: start, matrix } = eye.pose();
    eye.turn([0.36, 0.48, 0.8], 2);
    step();
    const { ball } = eye.pose();
    assert.notDeepEqual(ball, start);
    for (const id of ['plane', 'riemann']) {
      const last = state.chart;
      Object.assign(state, update(state, { chart: id }));
      eye.refit(last);
      close([...eye.pose().ball, ...eye.pose().matrix], [...ball, ...matrix], id);
    }
    eye.reset();
    assert.deepEqual(eye.pose().ball, start);
  }
});

test('a band and a strip start at their own height, wherever the last chart had gone', () => {
  for (const [sig, from, to] of [
    ['*642', 'disc', 'band'],
    ['22i', 'ring', 'strip'],
  ]) {
    const state = load(`#k=${sig}&chart=${from}&paused=1`);
    const { eye } = stand(state);
    eye.zoom(3, [800, 60]);
    eye.expose(1 / 60);
    assert.ok(eye.pose().pan[1] > 0.5, from);
    const last = state.chart;
    Object.assign(state, update(state, { chart: to }));
    eye.refit(last);
    assert.deepEqual(eye.pose().pan, [0, 0], to);
  }
});

test('a round picture stands beside the toolbar, and one without an end in the whole window', () => {
  const beside = 362;
  for (const { id, kind, opposite, round } of shaped) {
    const { eye, step } = stand(load(`#k=${sampleFor({ kind, opposite })}&chart=${id}&paused=1`), wide);
    const whole = eye.view();
    eye.resize(beside);
    eye.reset(); // which keeps that, as every new surface does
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
    eye.expose(1 / 60);
  }
  const { pan } = eye.pose();
  close(pan[1], 0.94);
  assert.ok(pan[0] > 2);
});

test('a dial angle tells where the picture goes on the screen, on each geometry and after a turn', () => {
  for (const sig of [example.S, example.E, example.H])
    for (const dir of [0, 45, 90, 180, 315]) {
      const state = load('#k=' + sig + '&dir=' + dir + '&play=1');
      const { eye } = stand(state);
      const frame = mul(state.scene.world, rotation(0.75));
      eye.reset({ pose: { matrix: frame } });
      for (let i = 0; i < 3; i++) eye.expose(0.01);
      // The view goes against the picture.
      const step = mul(inv(eye.pose().matrix), frame);
      const d = Math.hypot(step[2], step[5]);
      const angle = (dir * Math.PI) / 180;
      assert.ok(d > 0);
      close([step[2] / d, step[5] / d], [Math.cos(angle), Math.sin(angle)], sig);
    }
});

test('the picture of a strip goes to the left or to the right and stays level, whatever wall it crosses', () => {
  for (const sig of ['ii', 'ix', 'i*', '*ii', '22i', '2*i', '*22i'])
    for (const [dir, name, way] of [
      ['ccw', 'Left', -1],
      ['cw', 'Right', 1],
    ]) {
      const state = load(`#k=${sig}&dir=${dir}&play=1`);
      const { eye } = stand(state);
      assert.equal(state.path.name.label, name);
      for (const { frame } of state.scene.places) close([frame[1], frame[3], frame[5]], [0, 0, 0], sig);
      for (let i = 0; i < 300; i++) {
        const before = eye.pose().matrix;
        const { step } = eye.expose(1 / 60);
        const { matrix } = eye.pose();
        close([matrix[1], matrix[3], matrix[5]], [0, 0, 0], sig);
        // A period in six seconds, once it has its pace.
        if (i > 30) close(step, (eye.view().radius * 2) / 2.35 / 360, sig, 1e-2);
        // Where the middle of the last picture stands now, unless the view came home over a wall.
        const [, , x] = mul(inv(matrix), before);
        if (Math.abs(x) < 0.1) assert.ok(x * way > 0, sig + ' ' + name);
      }
    }
  // Unasked it goes to the left. The full app has other names for the ways, too, and the link then has ours.
  assert.equal(load('#k=i*&dir=mirror').dir, 'cw');
  const nameOf = (more) => load('#k=i*' + more).path.name.label;
  assert.deepEqual(['', '&dir=100', '&dir=180'].map(nameOf), ['Left', 'Left', 'Left']);
  assert.deepEqual(['&dir=0', '&dir=300', '&dir=mirror'].map(nameOf), ['Right', 'Right', 'Right']);
});

test('a rosette turns to the left or to the right about its point', () => {
  for (const sig of ['.', '*.', '2.', '*5.', '8.'])
    for (const [dir, way] of [
      ['ccw', 1],
      ['cw', -1],
    ]) {
      const state = load(`#k=${sig}&dir=${dir}&play=1`);
      const { eye, step } = stand(state);
      step(60);
      const { matrix } = eye.pose();
      step(60);
      // Two radians in six seconds.
      const turned = mul(inv(eye.pose().matrix), matrix);
      close([Math.atan2(turned[3], turned[0]), turned[8]], [way / 3, 1], sig, 0.01);
    }
});

test('Play turns a rosette about its own point on a ball that was rolled, whichever wall it crosses', () => {
  for (const sig of ['5.', '*4.', '2.'])
    for (const dir of ['ccw', 'cw']) {
      const state = load(`#k=${sig}&chart=riemann&play=1&dir=${dir}`);
      const { eye, step } = stand(state);
      const { G } = state.scene;
      step(30);
      eye.transform((t) => G.slide(0.8 * t, 1), 'drag');
      step(30);
      // Where its point stands on the ball, and one beside it.
      const seen = (p) => apply(inv(mul(eye.pose().matrix, eye.pose().ball)), p);
      const [point, beside] = [ORIGIN, G.polar(0.3, 1)].map(seen);
      step(600);
      close(seen(ORIGIN), point, sig, 1e-6);
      assert.ok(G.dist(seen(G.polar(0.3, 1)), beside) > 0.02, sig);
    }
});

// How Play turns the ball that a plane lies on in so many pictures: its axis on the ball, and the angle.
function rolled({ eye, step }, count, hand) {
  const { ball } = eye.pose();
  let by = I3; // what the hand adds to it
  for (let i = 0; i < count; i++) {
    if (hand) eye.transform((t) => spaces.S.slide(t * hand, 1 + i / 50), 'drag');
    if (hand) by = mul(by, spaces.S.slide(hand, 1 + i / 50));
    step();
  }
  const R = hand ? compose(eye.pose().ball, inv(by), inv(ball)) : mul(eye.pose().ball, inv(ball));
  const axis = [R[7] - R[5], R[2] - R[6], R[3] - R[1]];
  return { axis: unit(axis), angle: Math.atan2(Math.hypot(...axis), R[0] + R[4] + R[8] - 1) };
}

test('Play rolls the ball that a plane lies on, about an axis that stays in place on it', () => {
  for (const sig of ['o', '22x', '*442', '333', '*632'])
    for (const { id, place } of surface(sig).paths) {
      const state = load(`#k=${sig}&chart=riemann&play=1&dir=${id}`);
      const on = stand(state);
      on.step(30);
      const { matrix } = on.eye.pose();
      const { axis, angle } = rolled(on, 60);
      const label = `${sig} ${id}`;
      // A turn goes about its center, which the path has in the middle, by its own angle in a period. All else goes once
      // round the ball, over the pole of far points.
      const turns = place || id === 'spin';
      close(Math.abs(axis[2]), turns ? 1 : 0, label, 1e-6);
      close(angle, TAU / (place?.order ?? 1) / 6, label, 1e-6);
      close(on.eye.pose().matrix, matrix, label);
    }
});

test('on a way without a name the middle of the ball goes 100 pixels a second, and up when nobody asked', () => {
  for (const zoom of [0.7, 1, 6])
    for (const dir of ['', '&dir=0', '&dir=90', '&dir=225']) {
      const state = load(`#k=2222&chart=riemann&play=1&rate=2&z=${zoom}${dir}`);
      const on = stand(state);
      on.step(30);
      const { axis, angle } = rolled(on, 30);
      close(angle * on.eye.view().radius, 100, `${zoom}${dir}`, 1e-6);
      const way = (Number(dir.slice(5) || 90) * TAU) / 360;
      close(axis, [Math.sin(way), -Math.cos(way), 0], dir, 1e-6);
    }
  // Another chart and a setting leave the path as it is.
  const state = load('#k=442&chart=plane&play=1');
  for (const patch of [{ chart: 'riemann' }, { nozzle: 0.5 }]) assert.equal(update(state, patch).path, state.path);
});

test('Play turns back at the end of a funnel, and goes forward on the next way that is chosen', () => {
  const state = load('#k=fff&play=1&rate=16&dir=30');
  const { eye, step } = stand(state);
  let pictures = 0;
  while (Math.abs(eye.bearing() - 30) < 1 && pictures++ < 100) step();
  close(eye.bearing(), -150);
  step(30);
  Object.assign(state, update(state, { rate: 1, dir: '100' }));
  close(eye.bearing(), 100);
  step(30);
  close(eye.bearing(), 100);
});

test('a hand that rolls the ball under Play takes its axis along', () => {
  for (const dir of ['mirror.0', 'orbit.4.1', '30']) {
    const [alone, held] = [0, 0.02].map((hand) => {
      const on = stand(load(`#k=*442&chart=riemann&play=1&dir=${dir}`));
      on.step(30);
      return rolled(on, 1, hand);
    });
    close([...held.axis, held.angle], [...alone.axis, alone.angle], dir, 1e-3);
  }
});

test('the camera knows how fast a ring goes, however many periods close it', () => {
  for (const tc of ['', 'c5.1_t12.1', 'c7.1_t9.1']) {
    const state = load(`#k=ii&chart=ring&play=1&tc=${tc}`);
    const { eye, step } = stand(state);
    // On the middle line, where a period of the strip takes as long as its clock is late.
    const k = state.chart.uniforms.setting;
    const way = (0.54 * eye.view().radius * 2) / k / 360 / lapse(state, 1);
    const shot = step(40);
    assert.ok(shot.step > 0.99 * way && shot.step < 1.6 * way, `${tc}: ${shot.step} for ${way}`);
  }
});

test('transported trajectory stays finite through several minutes of hyperbolic motion', () => {
  const { eye } = stand(load('#k=*642&dir=mirror.1&play=1&rate=4'));
  for (let i = 0; i < 3600; i++) {
    eye.expose(0.05);
    assert.ok(eye.pose().matrix.every((x) => Math.abs(x) < 100));
  }
});

test('the camera gives the pixels to a unit of length in the middle of each chart', () => {
  for (const [hash, over] of [
    ['#k=*642', 2],
    ['#k=*532', 1],
    ['#k=2222', 1],
  ]) {
    const { eye } = stand(load(hash));
    const { scale } = eye.expose(1 / 60);
    assert.ok(Math.abs((scale * over) / eye.view().radius - 1) < 1e-5, hash);
  }
});

test('an exposure is one step long, behind the picture, with soft ends on a long step', () => {
  const lens = shutter();
  const record = (at, pixels) => lens.record({ at, pixels });
  const at = () => {
    const { middle, pixels, passes } = lens.expose({ x: 99 }, 864);
    // The five places of the last pass, with their light beside that of the one in the middle.
    const [a, b, c, d] = passes(0.1).at(-1)?.from ?? [];
    const x = (a ? [a, b, middle, c, d] : [middle]).map((p) => p.x);
    const light = passes(0.1).at(-1)?.share.toSpliced(2, 0, 1) ?? [1];
    return { x, light, pixels, passes: passes(2).length };
  };
  // At rest the view is sharp, where it stands.
  assert.deepEqual(at(), { x: [99], light: [1], pixels: 0, passes: 0 });
  record((t) => ({ x: 10 * t }), 10);
  // The first moving picture has its whole step, evenly, and no older pose.
  let shot = at();
  close([shot.x, shot.light, shot.pixels].flat(), [9, 7, 5, 3, 1, 1, 1, 1, 1, 1, 10]);
  // A step of two 72nds of the height goes on over the whole step before.
  record((t) => ({ x: 10 + 24 * t }), 24);
  record((t) => ({ x: 34 + 24 * t }), 24);
  // Its light rises from nothing at one end, and falls back to it at the other.
  shot = at();
  close(shot.x, [50, 42, 34, 26, 18]);
  close(shot.light, [1 / 3, 2 / 3, 1, 2 / 3, 1 / 3]);
  assert.equal(shot.pixels, 48);
  // It never reaches further back than the picture came, nor by more than its
  // own step when that brakes.
  for (const [before, now] of [
    [1, 24],
    [96, 24],
  ]) {
    record((t) => ({ x: before * t }), before);
    record((t) => ({ x: before + now * t }), now);
    assert.ok(Math.abs(at().pixels - now * (1 + Math.min(before / now, now / before))) < 1e-9);
  }
  // A step is long from 4.8 px on a small screen, and from 15 px on a large one.
  for (const [side, long] of [
    [200, 346 / 72],
    [3000, 15],
  ]) {
    record(() => ({}), 1.5 * long);
    record(() => ({}), 1.5 * long);
    const { pixels } = lens.expose({}, side);
    assert.ok(Math.abs(pixels - 1.5 * 1.5 * long) < 1e-9);
  }
  // The picture after a stop is sharp at once.
  record(() => ({}), 0);
  assert.deepEqual(at().x, [99]);
});

test('the passes spread a picture over the whole exposure, with the light of the curve', () => {
  // Put a point in the middle, and let every pass take it to its other places too.
  function lightOf({ middle, passes }, apart) {
    const list = passes(apart);
    const spread = list.map(({ from, share }) => {
      const [far, ...others] = from.map(({ x }) => x - middle.x);
      const ways = others.length ? [far, ...others] : [far, far / 2, -far / 2, -far];
      return [[0, 1], ...ways.map((way, i) => [way, share[i]])];
    });
    const points = spread.reduce(
      (all, places) => all.flatMap(([x, light]) => places.map(([way, share]) => [x + way, light * share])),
      [[middle.x, 1]],
    );
    const whole = total(points.map(([, light]) => light));
    return { passes: list.length, points: points.map(([x, light]) => [x, light / whole]) };
  }
  for (const [step, most] of [
    [0.5, 0],
    [6, 1],
    [12.5, 2],
    [15, 2],
    [18, 2],
    [24, 3],
    [60, 4],
    [400, 5],
  ]) {
    // So many pixels a picture, on a screen where 12 are a long step.
    const lens = shutter();
    for (let i = 0; i < 4; i++) lens.record({ at: (t) => ({ x: step * (i + t) }), pixels: step });
    const soft = Math.min(1, Math.max(0, step / 12 - 1));
    const shot = lens.expose({}, 864);
    close(shot.pixels, step * (1 + soft));
    close(shot.middle.x, 4 * step - shot.pixels / 2);
    const { passes, points } = lightOf(shot, 2);
    assert.ok(passes <= most, `${passes} passes for ${step} pixels`);
    // How much of the light has come by each part of the way, beside what the curve says.
    const curve = (u) => Math.min(1, u / soft, (1 + soft - u) / soft);
    const parts = range(200).map((i) => ((i + 0.5) / 200) * (1 + soft));
    const sum = total(parts.map(curve));
    const off = range(41).map((i) => {
      const x = 4 * step - (i / 40) * shot.pixels;
      const seen = total(points.filter(([at]) => at > x).map(([, light]) => light));
      return Math.abs(seen - total(parts.filter((u) => u < (i / 40) * (1 + soft)).map(curve)) / sum);
    });
    // The points are up to 2 pixels apart.
    assert.ok(Math.max(...off) < 1 / shot.pixels + 0.005, `at ${step}: ${Math.max(...off)}`);
    // Nothing stands apart from the rest.
    const all = points.map(([x]) => x).sort((a, b) => a - b);
    assert.ok(all.every((x, i) => !i || x - all[i - 1] <= 2 + 1e-9));
  }
});

test('the blur of a slow hand comes in softly', () => {
  // How much of the light comes from other places than the middle.
  const others = (pixels) => {
    const lens = shutter();
    lens.record({ at: (t) => ({ x: pixels * t }), pixels });
    const [pass] = lens.expose({}, 864).passes(2);
    return pass ? total(pass.share) / (1 + total(pass.share)) : 0;
  };
  const parts = range(41).map((i) => others(1.6 * 1.03 ** i));
  assert.equal(parts[0], 0);
  close(parts.at(-1), 0.8);
  const steps = parts.slice(1).map((x, i) => x - parts[i]);
  assert.ok(Math.min(...steps) >= 0 && Math.max(...steps) < 0.08, `${steps.map((x) => x.toFixed(2))}`);
});

test('the widest pass goes through the places where the view was, also on an arc', () => {
  const lens = shutter();
  const round = (time) => ({ x: Math.cos(time), y: Math.sin(time) });
  for (let i = 0; i < 4; i++) lens.record({ at: (t) => round(0.2 * (i + t)), pixels: 24 });
  const { middle, passes } = lens.expose({}, 864);
  const widest = passes(2).at(-1);
  close([middle.x, middle.y], Object.values(round(0.6)));
  const times = [1, 2, 4, 5].map((i) => 0.8 - (0.4 * i) / 6);
  widest.from.forEach(({ x, y }, i) => close([x, y], Object.values(round(times[i]))));
  close(
    widest.share,
    [2 / 3, 1 / 3, 1 / 3, 2 / 3].map((x) => 1 - x),
  );
  // And the narrow ones follow the path in the middle of it.
  const [{ from }] = passes(2);
  const [dx, dy] = [from[0].x - middle.x, from[0].y - middle.y];
  assert.ok(Math.abs(dx * middle.x + dy * middle.y) < 0.1 * Math.hypot(dx, dy));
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
        `#k=${{ H: '*642', E: '2222', S: opposite ? '*532' : '332', strip: 'ii', rosette: '5.' }[kind]}&chart=${id}&play=1&rate=2`,
      );
      // Without walls the pose stays in one tile.
      state.scene = { ...state.scene, walls: [] };
      const {
        chart,
        scene: { G },
      } = state;
      const { eye } = stand(state, wide);
      eye.reset({ zoom, pan });
      // Play gathers its pace first.
      for (let i = 0; i < 21; i++) eye.expose(1 / 60);
      const before = eye.view();
      let shot = eye.expose(1 / 60);
      // Carry the points of a dense grid through the chart, and find the step
      // that seven in eight of them do not exceed.
      const {
        matrix,
        center: [x, y],
        radius,
      } = eye.view();
      const back = mul(G.inverse(before.matrix), matrix);
      const spots = across
        .flatMap((u) => across.map((v) => [(u * width - x) / radius, (y - v * height) / radius]))
        .filter((z) => chart.edge(z) * radius > 2);
      const ways = spots
        .map((z) => apply(back, chart.toModel(z, eye.view().ball)))
        .map((p, i) => radius * Math.hypot(...minus(spots[i], chart.fromModel(p, before.ball))))
        .sort((a, b) => a - b);
      const step = ways[Math.floor(0.88 * ways.length)];
      // Some maps repeat the ball, and fromModel knows the first one only.
      if (!pans)
        assert.ok(
          shot.step > 0.7 * step && shot.step < 1.4 * step,
          `${id} at ${zoom}: ${shot.step} for ${step}`,
        );
      for (let i = 1; i < 4; i++) shot = eye.expose(1 / 60);
      assert.ok(shot.blur >= shot.step && shot.blur <= 2 * shot.step + 1e-9, id);
      state.playing = false;
      shot = eye.expose(1 / 60);
      assert.deepEqual([shot.step, shot.blur, shot.smear(1)], [0, 0, []]);
    }
});

test('the way of an exposure goes on over a wall', () => {
  for (const [hash, hz] of [
    ['#k=*642', 120],
    ['#k=*642', 60],
    ['#k=2222', 120],
    ['#k=*532&chart=globe', 60],
  ]) {
    const state = load(hash);
    const { chart, scene } = state;
    const { eye } = stand(state, wide);
    let crossed = 0;
    let copy = eye.pose().copy;
    for (let i = 0; i < 3 * hz; i++) {
      eye.transform((t) => scene.G.slide((3 * t) / hz, i / (2 * hz)), 'pan');
      const shot = eye.expose(1 / hz);
      if (eye.pose().copy !== copy) crossed++;
      ({ copy } = eye.pose());
      // What the middle of the picture showed at any place of the way stands no further off
      // than the whole way.
      for (const { from } of shot.smear(1))
        for (const { matrix } of from) {
          const turn = mul(scene.G.inverse(shot.pose.matrix), matrix);
          const [u, v] = chart.fromModel(apply(turn, chart.toModel([0, 0])));
          const off = Math.hypot(u, v) * eye.view().radius;
          assert.ok(off < 1.5 * shot.blur, `${hash} at ${i}: ${off} for ${shot.blur}`);
        }
    }
    assert.ok(crossed > 3, `${hash} crossed ${crossed} walls`);
  }
});

test('a pass looks where the picture has what a pixel showed at another time', () => {
  for (const [hash, pan] of [
    ['#k=*642', 0.05],
    ['#k=2222', 0.02],
    ['#k=*532&chart=globe', 0.05],
    ['#k=2222&chart=riemann', 0.02],
    ['#k=5.&chart=riemann', 0.02],
  ]) {
    const state = load(hash);
    const { chart, scene } = state;
    const { G } = scene;
    // A pan, a turn and a zoom at once, for so many pictures and a part of one. Under a ball that turns the
    // model goes its own way, as in Play.
    function go(pictures) {
      const { eye } = stand(state, wide);
      let shot;
      for (let left = pictures; left > 1e-9; left--) {
        const part = Math.min(1, left);
        eye.transform((t) => spaceOf(state).slide(pan * part * t, 0.4), 'pan');
        eye.turn(ORIGIN, 0.03 * part);
        state.chart = { ...chart, ball: undefined };
        if (chart.ball) eye.transform((t) => G.rotate(G.polar(0.4, 2), 0.03 * part * t), 'play');
        state.chart = chart;
        eye.zoom(1.02 ** part, [900, 400]);
        shot = eye.expose(1 / 120);
      }
      return { shot, view: eye.view() };
    }
    // From a pixel to the model that a view shows there, and back.
    const seen = ([x, y, r], ball, [u, v]) => chart.toModel([(u - x) / r, (y - v) / r], ball);
    const shown = ([x, y, r], ball, p) => {
      const [u, v] = chart.fromModel(p, ball);
      return [x + u * r, y - v * r];
    };
    const { shot } = go(20);
    const { lenses, turns, balls } = seenElsewhere(G, shot.pose, shot.smear(1).at(-1));
    const { center, radius, ball } = shot.pose;
    const lens = [...center, radius];
    // Two pictures lie in this exposure, and both its ends are dark.
    assert.equal(turns.length, 4);
    [1, 2, 4, 5].forEach((sixth, i) => {
      const { center, radius, matrix, ball: was } = go(20 - (2 * sixth) / 6).view;
      for (const pixel of [
        [860, 480],
        [700, 300],
        [1000, 650],
      ]) {
        const back = mul(G.inverse(shot.pose.matrix), matrix);
        const [x, y] = shown(lens, ball, apply(back, seen([...center, radius], was, pixel)));
        const look = shown(
          lenses.slice(3 * i, 3 * i + 3),
          ball,
          apply(turns[i], seen(lens, balls[i], pixel)),
        );
        const off = Math.hypot(look[0] - x, look[1] - y);
        const way = Math.hypot(pixel[0] - x, pixel[1] - y);
        assert.ok(way > 1 && off < 0.06 * way, `${hash}: ${off} px off after ${way}`);
      }
    });
  }
});

test('where a drag or a zoom moves only the lens, every pass leaves the model as it is', () => {
  const state = load('#k=*532&chart=peirce');
  const { eye } = stand(state, wide);
  let shot;
  for (let i = 0; i < 4; i++) {
    eye.shift(30, 10, 'drag');
    eye.zoom(1.05, [900, 400]);
    shot = eye.expose(1 / 60);
  }
  const turns = shot.smear(1).flatMap((pass) => seenElsewhere(state.scene.G, shot.pose, pass).turns);
  assert.ok(turns.length > 4);
  for (const turn of turns) close(turn, I3, '', 1e-12);
});
