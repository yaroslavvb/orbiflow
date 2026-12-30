// play/ways.js, the laps of surface/paths.js and how long they take. Play goes from center to center.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lapse } from '../play/course.js';
import { waysOf } from '../play/ways.js';
import { catalog } from '../catalog.js';
import { PERIOD } from '../clock.js';
import { fold, homeOf } from '../fold.js';
import { ORIGIN, TAU, angleBetween, apply, mod, mul, placeOf, range } from '../math.js';
import { keeps } from '../motions.js';
import { surface } from '../surface.js';
import { close, fingers, same, stand } from './kit.js';

// How far a frame is from the nearest center of a kind.
function off(scene, frame, place) {
  const here = placeOf(homeOf(scene, frame));
  return Math.min(...place.copies().map((p) => scene.G.dist(here, p)));
}
const centersIn = ({ places }) => places.filter((p) => p.order < Infinity);

test('a dot leads to a center of the same kind in a period, and from an even one on to the next', () => {
  const typed = ['*22(10)', '22(13)', '*2.3.99', '33333333', '*23456', '2f*554'];
  for (const sig of [...catalog, ...typed]) {
    const scene = surface(sig);
    if (scene.figure) continue;
    for (const place of centersIn(scene)) {
      const matrix = mul(scene.G.lift(place.point), scene.G.slide(0.02, 1));
      const ways = waysOf(scene, { matrix }, place);
      const angles = ways.map(({ angle }) => angle).sort((a, b) => a - b);
      const said = `${sig} ${place.label} ${angles}`;
      if (catalog.includes(sig)) {
        assert.equal(new Set(angles).size, angles.length, said);
        // They look the same after a turn about it.
        for (const a of angles.map((a) => a + 360 / place.order))
          assert.ok(
            angles.some((b) => angleBetween(a, b) < 1.01),
            said,
          );
      }
      for (const { frame, motion } of ways) {
        // An error in the last digit grows on the way, and Play takes the line anew at every wall.
        const step = motion(PERIOD);
        const far = scene.G.dist(ORIGIN, placeOf(step));
        const count = place.order % 2 || !catalog.includes(sig) ? 1 : Math.ceil(10 / far);
        let at = frame;
        for (let n = 1; n <= count; n++) {
          at = homeOf(scene, mul(at, step));
          assert.ok(off(scene, at, place) < 1e-3, `${said} after ${n}`);
        }
      }
    }
  }
});

test('the dots of ∗642 lead to the twelve ∗6 around one, six of them through ∗2 and six through ∗4', () => {
  const scene = surface('*642');
  const [six, four, two] = scene.places;
  const ways = waysOf(scene, { matrix: scene.opening }, six);
  assert.deepEqual(
    ways.map(({ angle }) => angle).sort((a, b) => a - b),
    range(12).map((i) => 30 * i),
  );
  for (const { angle, frame, motion } of ways)
    assert.ok(off(scene, mul(frame, motion(PERIOD / 2)), angle % 60 ? four : two) < 1e-6);
  assert.equal(waysOf(scene, { matrix: four.frame }, four).length, 8);
});

test('a mirror takes a period from its highest corner to the next of that kind, or from the jet of a bare rim', () => {
  let count = 0;
  let rims = 0;
  for (const sig of catalog) {
    const scene = surface(sig);
    const { G, generators, paths } = scene;
    for (const { id, frame, motion, generator } of paths.filter((p) => /^mirror/.test(p.id))) {
      const on = scene.places.filter((p) => (p.order ?? 0) < Infinity && keeps(generators[generator], p));
      const [highest] = on.sort((a, b) => (b.order ?? 0) - (a.order ?? 0));
      const { from: start, to: end } = scene.walls[generators[generator].wall];
      if (!highest || start?.ideal || end?.ideal) continue;
      const [x, , z] = apply(G.inverse(frame), highest.point);
      const from = Math.sign(x) * G.dist(ORIGIN, [x, 0, z]);
      const lap = 100 * G.dist(ORIGIN, placeOf(motion(PERIOD / 100)));
      rims += highest.order ? 0 : 1;
      if (G.curvature > 0 && !highest.order) {
        close([lap], [TAU], sig); // a ball goes round whole, as Spin turns it
        continue;
      }
      // It is one lap ahead or one behind, and there is no other on the way.
      const seen = [1, -1].map((way) =>
        range(21).map((i) => off(scene, mul(frame, G.slide(from + (way * i * lap) / 20)), highest)),
      );
      const right = seen.some((way) => way[20] < 1e-4 && way.slice(1, 20).every((far) => far > 0.02 * lap));
      assert.ok(right, `${sig} ${id} from ${highest.label}, ${lap}`);
      count++;
    }
  }
  assert.ok(count > 90 && rims > 10, `${count}, ${rims} of them bare`);
});

test('Play goes from flower to flower along a dot, whatever else changes, and a link takes it up again', () => {
  const app = stand('#k=*642&print=clocks');
  const { state, eye, play, step } = app;
  const isAtSix = ({ state, eye }) => off(state.scene, eye.pose().matrix, state.scene.places[0]) < 0.02;
  app.follow('60');
  app.change({ playing: true });
  const way = state.path;
  assert.equal(way.place.label, '∗6');
  step(10); // Play has gathered its pace
  for (const patch of [{ print: 'pebbles' }, { chart: 'log' }, { marks: true }, { tc: 'c2.1.0.0' }]) {
    step(360);
    assert.ok(isAtSix(app), JSON.stringify(patch));
    app.change(patch);
    assert.equal(state.path, way);
  }
  // Half way to the next one a link has the same way.
  step(180);
  app.save();
  const other = stand(location.hash);
  assert.equal(other.state.path.angle, 60);
  step(180);
  other.step(180 + 10);
  assert.ok(isAtSix(app) && isAtSix(other));
  assert.ok(same(other.play.bearing(), play.bearing(), 1e-3));
  // Once Play has stopped, the dots are those of the center that is nearest.
  app.change({ playing: false });
  for (const place of state.scene.places) {
    app.change({ placeId: place.id });
    app.reset();
    assert.equal(play.ways()[0].place, place);
  }
});

test('a hand that turns the view turns the way of a dot with it, and a link says where that goes now', () => {
  const round = (side) => (ms) => {
    const angle = 1.4 * Math.min(1, ms / 400);
    return [150 * side * Math.cos(angle), 150 * side * Math.sin(angle)];
  };
  for (const sig of ['*442', '*642', '3333']) {
    const page = stand(`#k=${sig}&print=clocks&play=1`);
    const { angle } = page.play.ways()[1];
    page.follow(String(angle));
    page.step(80);
    page.touch(fingers([round(1), round(-1)], 500), 600);
    const bearing = page.play.bearing();
    assert.ok(
      Math.abs(angleBetween(bearing, angle) - 80) < 5,
      `${sig} is turned by ${angleBetween(bearing, angle)}`,
    );
    assert.ok(angleBetween(stand(page.link()).play.bearing(), bearing) < 1, sig);
  }
});

test('Play brings a view onto the line of a dot without a leap', () => {
  for (const sig of ['*642', '*442', '2223', '*532']) {
    const { state, eye, play, step, follow, change } = stand(`#k=${sig}&print=clocks`);
    eye.turn([0, 0, 1], 0.2);
    eye.transform((t) => state.scene.G.slide(0.2 * t, 2), 'drag');
    step(1);
    for (const i of [0, 3, 1, 4]) {
      const { angle } = play.ways()[i];
      const { matrix } = eye.pose();
      follow(String(angle));
      assert.deepEqual(eye.pose().matrix, matrix, 'a press moves nothing at once');
      change({ playing: true });
      const steps = range(80).map(() => step().step);
      assert.ok(Math.max(...steps) < 60, `${sig} goes ${Math.max(...steps)} px in a picture`);
      assert.ok(
        Math.min(...waysOf(state.scene, eye.pose(), state.path.place).map((way) => way.aside)) < 1e-9,
        sig,
      );
      assert.ok(angleBetween(play.bearing(), angle) < 12, `${sig} ${play.bearing()} for ${angle}`);
      step(50 * i);
    }
  }
});

test('centers go on to stand in the middle at every period, whichever dot is pressed and whenever', () => {
  for (const [sig, rate] of [
    ['*642', 1],
    ['*442', 1],
    ['3333', 1],
  ]) {
    const { state, eye, play, step, follow, change, reset } = stand(`#k=${sig}&print=clocks&rate=${rate}`);
    change({ placeId: centersIn(state.scene)[0].id });
    reset();
    const { place } = play.ways()[0];
    const press = (i) => follow(String(play.ways()[i].angle));
    press(0);
    change({ playing: true });
    step(10); // Play has gathered its pace
    for (const [i, when] of [0.55, 0.2, 0.75, 0.4].entries()) {
      step(Math.round(360 * when));
      press(i + 1);
      step(Math.round(360 * (1 - when)));
      if (when > 0.7) step(360); // the view is still on its way to the new line
      assert.ok(off(state.scene, eye.pose().matrix, place) < 0.03, `${sig} ${rate} ${when}`);
    }
  }
});

test('at pace 1 a flower comes to the middle when it is as the last one was there', () => {
  const samples = [
    ['*642', 't2.0.0.1', '30'],
    ['*642', 't2.0.0.1', '60'],
    ['*642', 't2.0.0.1', 'mirror.1'],
    ['*442', 't2.0.0.1', '90'],
    ['2222', 't4.2.2.0', '45'],
    ['o', 't5.1.2', 'handle.0'],
    ['o', 't5.1.2', 'handle.1'],
    ['ii', 't3.1', 'cw'],
    ['ii', 't3.1', 'ccw'],
  ];
  for (const [sig, tc, dir] of samples) {
    const { state, eye, step, follow, change } = stand(`#k=${sig}&tc=${tc}&print=clocks`);
    const { G } = state.scene;
    follow(dir);
    change({ playing: true });
    step(60);
    // What stands beside the middle, and the time of its clock in periods.
    function look(periods) {
      const { matrix, copy } = eye.pose();
      const home = fold(state.scene, state.tc, { matrix: mul(matrix, G.slide(0.03, 0.7)), copy });
      return { matrix: home.matrix, time: home.copy[2] * periods + home.copy[1] };
    }
    const periods = lapse(state, 1);
    const first = look(0);
    step(Math.round(360 * periods));
    const then = look(periods);
    const said = `${sig} ${tc} ${dir}, ${periods}`;
    assert.ok(periods >= 0.5 && periods < 1.5 && same(then.matrix, first.matrix, 0.02), said);
    assert.ok(Math.abs(mod(then.time - first.time + 0.5, 1) - 0.5) < 0.01, said);
  }
});
