// camera.js and shutter.js. Where the viewer stands, and over what a picture is exposed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { charts } from '../charts.js';
import { compute } from '../compute.js';
import { homeOf } from '../fold.js';
import { I3, ORIGIN, apply, compose, inv, mul, placeOf, range, rotation, total } from '../math.js';
import { counting, shutter } from '../shutter.js';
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
  const step = () => eye.expose(0.03, () => 6).step;
  // It gathers its pace in a third of a second.
  const starts = range(12).map(step);
  assert.ok(starts.every((way, i) => !i || way >= starts[i - 1] - 1e-9) && starts[0] < 0.1 * starts[11]);
  const back = step();
  state.rate = 0.33;
  assert.ok(back > 0.5 && Math.abs(step() - back) < 0.05);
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
  eye.expose(1 / 60, () => 1);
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
    eye.expose(1 / 60, () => 1);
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
      for (let i = 0; i < 3; i++) eye.expose(0.01, () => 1);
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
    eye.expose(0.05, () => 6);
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
    const { scale } = eye.expose(1 / 60, () => 1);
    assert.ok(Math.abs((scale * over) / eye.view().radius - 1) < 1e-5, hash);
  }
});

test('an exposure is one step long, behind the picture, with soft ends on a long step', () => {
  const lens = shutter();
  const record = (at, pixels, dt = 1 / 60) => lens.record({ at, pixels, dt });
  const at = (open = 1) => {
    const { poses, pixels, passes } = lens.expose({ x: 99 }, open, 864, () => 4);
    const light = poses.map((p) => p.light);
    return { x: poses.map((p) => p.x), light, pixels, passes: passes(2).length };
  };
  // At rest and with the shutter shut the view is sharp, where it stands.
  assert.deepEqual(at(), { x: [99], light: [1], pixels: 0, passes: 0 });
  record((t) => ({ x: 10 * t }), 10);
  assert.deepEqual(at(0).x, [99]);
  assert.deepEqual(at(0.5).x, [9.375, 8.125, 6.875, 5.625]);
  // The first moving picture has its whole step, evenly, and no older pose.
  let shot = at();
  assert.deepEqual([shot.x, shot.light, shot.pixels], [[8.75, 6.25, 3.75, 1.25], [1, 1, 1, 1], 10]);
  // A step of two 72nds of the height goes on over the whole step before.
  record((t) => ({ x: 10 + 24 * t }), 24);
  record((t) => ({ x: 34 + 24 * t }), 24);
  // Its light rises from nothing at one end, and falls back to it at the other.
  shot = at();
  close(shot.x, [48.4, 38.8, 29.2, 19.6]);
  close(shot.light, [0.4, 0.8, 0.8, 0.4]);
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
    const { pixels } = lens.expose({}, 1, side, () => 4);
    assert.ok(Math.abs(pixels - 1.5 * 1.5 * long) < 1e-9);
  }
  // The picture after a stop is sharp at once.
  record(() => ({}), 0);
  assert.deepEqual(at().x, [99]);
});

test('the passes spread the instants over the whole exposure, with the light of the curve', () => {
  // Put a point at each instant, and let every pass take it to its other places too.
  function lightOf({ poses, passes }, apart) {
    const list = passes(apart);
    const spread = list.map(({ to, from, share }) => {
      const [far, ...others] = from.map(({ x }) => x - to.x);
      const ways = others.length ? [far, ...others] : [far, far / 2, -far / 2, -far];
      return [[0, 1], ...ways.map((way, i) => [way, share[i]])];
    });
    const points = spread.reduce(
      (all, places) => all.flatMap(([x, light]) => places.map(([way, share]) => [x + way, light * share])),
      poses.map(({ x, light }) => [x, light]),
    );
    const whole = total(points.map(([, light]) => light));
    return { passes: list.length, points: points.map(([x, light]) => [x, light / whole]) };
  }
  for (const hz of [60, 120])
    for (const count of [1, 2, 3, 5])
      for (const [speed, most] of [
        [0.5, 0],
        [6, 1],
        [12.5, 2],
        [15, 2],
        [18, 2],
        [24, 3],
        [60, 4],
        [400, 5],
      ]) {
        // So many pixels in a 60th of a second, on a screen where 12 are a long step.
        const lens = shutter();
        const step = (speed * 60) / hz;
        for (let i = 0; i < 4; i++)
          lens.record({ at: (t) => ({ x: step * (i + t) }), pixels: step, dt: 1 / hz });
        const soft = Math.min(1, Math.max(0, speed / 12 - 1));
        const shot = lens.expose({}, 1, 864, () => count);
        close(shot.pixels, speed * (1 + soft));
        assert.equal(shot.poses.length, count);
        if (count === 1) close(shot.poses[0].x, 4 * step - shot.pixels / 2);
        const { passes, points } = lightOf(shot, 2);
        assert.ok(passes <= most, `${passes} passes for ${speed} pixels`);
        // How much of the light has come by each part of the way, beside what the curve says.
        const curve = (u) => Math.min(1, u / soft, (1 + soft - u) / soft);
        const parts = range(200).map((i) => ((i + 0.5) / 200) * (1 + soft));
        const sum = total(parts.map(curve));
        const off = range(41).map((i) => {
          const x = 4 * step - (i / 40) * shot.pixels;
          const seen = total(points.filter(([at]) => at > x).map(([, light]) => light));
          return Math.abs(seen - total(parts.filter((u) => u < (i / 40) * (1 + soft)).map(curve)) / sum);
        });
        // The points are up to 2 pixels apart. A few instants with a soft end leave a little more
        // to be seen than one that is spread over all of it.
        const edge = 1 / shot.pixels + (count > 1 ? 0.07 : 0.005);
        assert.ok(Math.max(...off) < edge, `${count} at ${speed}: ${Math.max(...off)}`);
        // Nothing stands apart from the rest.
        const all = points.map(([x]) => x).sort((a, b) => a - b);
        assert.ok(all.every((x, i) => !i || x - all[i - 1] <= 2 + 1e-9));
      }
});

test('the blur of a slow hand comes in softly', () => {
  // How much of the light comes from other places than the middle.
  const others = (pixels) => {
    const lens = shutter();
    lens.record({ at: (t) => ({ x: pixels * t }), pixels, dt: 1 / 60 });
    const [pass] = lens.expose({}, 1, 864, () => 1).passes(2);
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
  for (let i = 0; i < 4; i++) lens.record({ at: (t) => round(0.2 * (i + t)), pixels: 20, dt: 1 / 120 });
  const { poses, passes } = lens.expose({}, 1, 864, () => 1);
  const widest = passes(2).at(-1);
  close([poses[0].x, poses[0].y], Object.values(round(0.4)));
  const times = [1, 2, 4, 5].map((i) => 0.8 * (1 - i / 6));
  widest.from.forEach(({ x, y }, i) => close([x, y], Object.values(round(times[i]))));
  close(
    widest.share,
    [2 / 3, 1 / 3, 1 / 3, 2 / 3].map((x) => 1 - x),
  );
  // And the narrow ones follow the path in the middle of it.
  const [{ to, from }] = passes(2);
  const [dx, dy] = [from[0].x - to.x, from[0].y - to.y];
  assert.ok(Math.abs(dx * poses[0].x + dy * poses[0].y) < 0.1 * Math.hypot(dx, dy));
});

test('motion is as soft at 120 pictures a second as at 60, and a lost picture leaves no gap', () => {
  const lens = shutter();
  const seen = () => {
    const { poses, pixels } = lens.expose({}, 1, 864, () => 4);
    return { x: poses.map((p) => p.x), pixels };
  };
  // Two pictures of 5 px each are in it, and four where the ends are soft.
  for (const x of [0, 5, 10, 15]) lens.record({ at: (t) => ({ x: x + 5 * t }), pixels: 5, dt: 1 / 120 });
  assert.deepEqual(seen(), { x: [18.75, 16.25, 13.75, 11.25], pixels: 10 });
  for (const x of [0, 12, 24, 36]) lens.record({ at: (t) => ({ x: x + 12 * t }), pixels: 12, dt: 1 / 120 });
  assert.deepEqual(seen().pixels, 48);
  close(seen().x, [38.4, 28.8, 19.2, 9.6]);
  // One that came two or three times later than it should have covers all of that way.
  for (const late of [2, 3]) {
    lens.record({ at: (t) => ({ x: 10 * t }), pixels: 10, dt: late / 120 });
    assert.equal(seen().pixels, 10);
  }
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
      // A pattern with a clock asks for four instants, moving or not.
      let shot = eye.expose(1 / 60, (pixels, least) => least, { instants: 4 });
      assert.equal(shot.views.length, 4);
      // Play gathers its pace first.
      for (let i = 0; i < 20; i++) eye.expose(1 / 60, () => 2);
      const before = eye.view();
      shot = eye.expose(1 / 60, () => 2);
      // Carry the points of a dense grid through the chart, and find the step
      // that seven in eight of them do not exceed.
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
      const step = ways[Math.floor(0.88 * ways.length)];
      // Some maps repeat the ball, and fromModel knows the first one only.
      if (!pans)
        assert.ok(
          shot.step > 0.7 * step && shot.step < 1.4 * step,
          `${id} at ${zoom}: ${shot.step} for ${step}`,
        );
      for (let i = 1; i < 4; i++) shot = eye.expose(1 / 60, () => 2);
      assert.ok(shot.exposure.pixels >= shot.step && shot.exposure.pixels <= 2 * shot.step + 1e-9, id);
      state.playing = false;
      shot = eye.expose(1 / 60, () => 2);
      assert.deepEqual([shot.views.length, shot.step, shot.exposure.pixels, shot.smear(1)], [1, 0, 0, []]);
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
      const shot = eye.expose(1 / hz, () => 1);
      if (eye.pose().copy !== copy) crossed++;
      ({ copy } = eye.pose());
      // What the middle of the picture showed at any place of the way stands no further off
      // than the whole way.
      for (const { turns } of shot.smear(1))
        for (const turn of turns) {
          const [u, v] = chart.fromModel(apply(turn, chart.toModel([0, 0])));
          const off = Math.hypot(u, v) * eye.view().radius;
          assert.ok(off < 1.5 * shot.exposure.pixels, `${hash} at ${i}: ${off} for ${shot.exposure.pixels}`);
        }
    }
    assert.ok(crossed > 3, `${hash} crossed ${crossed} walls`);
  }
});

test('a shut shutter draws one instant', () => {
  const { eye } = stand(load('#k=332&play=1&rate=4&shutter=0'), wide);
  for (let i = 0; i < 9; i++) eye.expose(1 / 60, () => 2);
  const shot = eye.expose(1 / 60, () => 2);
  assert.ok(shot.step > 0);
  assert.deepEqual([shot.views.length, shot.smear(1)], [1, []]);
});

test('a pass looks where the picture has what a pixel showed at another time', () => {
  for (const [hash, pan] of [
    ['#k=*642', 0.05],
    ['#k=2222', 0.02],
    ['#k=*532&chart=globe', 0.05],
  ]) {
    const state = load(hash);
    const { chart, scene } = state;
    const { G } = scene;
    // A pan, a turn and a zoom at once, for so many pictures and a part of one.
    function go(pictures) {
      const { eye } = stand(state, wide);
      let shot;
      for (let left = pictures; left > 1e-9; left--) {
        const part = Math.min(1, left);
        eye.transform((t) => G.slide(pan * part * t, 0.4), 'pan');
        eye.turn(ORIGIN, 0.03 * part);
        eye.zoom(1.02 ** part, [900, 400]);
        shot = eye.expose(1 / 120, () => 1);
      }
      return { shot, view: eye.view() };
    }
    // From a pixel to the model that a view shows there, and back.
    const seen = ([x, y, r], [u, v]) => chart.toModel([(u - x) / r, (y - v) / r]);
    const shown = ([x, y, r], p) => {
      const [u, v] = chart.fromModel(p);
      return [x + u * r, y - v * r];
    };
    const { shot } = go(20);
    const { lens, lenses, turns } = shot.smear(1).at(-1);
    // Four pictures lie in this exposure, and both its ends are dark.
    assert.equal(turns.length, 4);
    [1, 2, 4, 5].forEach((sixth, i) => {
      const { center, radius, matrix } = go(20 - (4 * sixth) / 6).view;
      for (const pixel of [
        [860, 480],
        [700, 300],
        [1000, 650],
      ]) {
        const back = mul(G.inverse(shot.views[0].matrix), matrix);
        const [x, y] = shown(lens, apply(back, seen([...center, radius], pixel)));
        const look = shown(lenses.slice(3 * i, 3 * i + 3), apply(turns[i], seen(lens, pixel)));
        const off = Math.hypot(look[0] - x, look[1] - y);
        const way = Math.hypot(pixel[0] - x, pixel[1] - y);
        assert.ok(way > 3 && off < 0.06 * way, `${hash}: ${off} px off after ${way}`);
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
    shot = eye.expose(1 / 60, () => 1);
  }
  const turns = shot.smear(1).flatMap((pass) => pass.turns);
  assert.ok(turns.length > 4);
  for (const turn of turns) close(turn, I3, '', 1e-12);
});

test('a view that moves draws one instant, and a pattern can ask for more', () => {
  const count = counting(compute());
  assert.deepEqual([count(0.4, 1), count(200, 1), count(200, 4), count(0, 4)], [1, 1, 4, 4]);
  // An experiment can have its way, within what the shader takes.
  const other = (n) => counting((stage, work) => (assert.equal(stage, 'shutter'), n))(10, 4);
  assert.deepEqual([1000, 2.5, 0, NaN].map(other), [5, 2, 1, 4]);
});
