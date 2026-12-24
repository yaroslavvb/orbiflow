// camera/course.js, and the fence of camera.js. Play follows its path however long it
// runs and wherever the hand has gone, and no picture is ever made of broken numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PERIOD } from '../clock.js';
import { I3, ORIGIN, apply, dot, minus, mul } from '../math.js';
import { headingOf } from '../camera/course.js';
import { close, load, same, stand } from './kit.js';

function drag({ eye, step }, { G }, way, angle) {
  eye.transform((t) => G.slide(t * way, angle), 'pan');
  step(1);
}
const depth = ({ eye }, { G, center }) => G.dist(center, apply(eye.pose().matrix, ORIGIN));

// Two lines that differ in the last digit are two ways after a hundred seconds.
test('a mirror and a handle stay under Play for six minutes', () => {
  const play = (sig, dir) => {
    const state = load(`#k=${sig}&dir=${dir}&play=1&rate=8`);
    const hand = stand(state);
    hand.eye.reset({ dir });
    hand.step(8);
    return { ...hand, ...state };
  };
  // The last three go round five and seven corners, or from one cusp to another.
  for (const [sig, dir] of [
    ['*642', 'mirror.0'],
    ['*237', 'mirror.1'],
    ['*2233', 'mirror.0'],
    ['*99999', 'mirror.2'],
    ['*7777777', 'mirror.1'],
    ['3*i45', 'mirror.0'],
  ]) {
    const { eye, step, scene } = play(sig, dir);
    for (let i = 0; i < 9; i++) {
      step(300);
      const p = apply(eye.pose().matrix, ORIGIN);
      const nearest = Math.min(...scene.walls.map((w) => Math.abs(dot(w.normal, p))));
      assert.ok(nearest < 1e-6, `${sig} has left its mirror by ${nearest}`);
    }
  }
  // A handle leads back to the same view once in a period.
  for (const [sig, dir] of [
    ['oo', 'handle.0'],
    ['ooooooo', 'handle.5'],
  ]) {
    const { eye, step } = play(sig, dir);
    step(40); // until Play has its pace
    const { matrix } = eye.pose();
    step((3600 * PERIOD) / 8);
    assert.ok(same(matrix, eye.pose().matrix, 1e-3), sig);
  }
});

test('Play goes on at its own pace wherever a hand has left the view, and from every opening', () => {
  for (const sig of ['*642', '*237', '3333', 'ooo', '222f', 'fff', '*iii', 'o*i', 'ooooooo', '2222']) {
    const state = load(`#k=${sig}&play=1`);
    const hand = stand(state);
    const { G } = state.scene;
    // How much the path changes a view on it in a picture. No view near it goes further
    // than √3 times that.
    const usual = Math.hypot(...minus(state.path.motion(1 / 60), I3));
    const neighbors = [I3, ...state.scene.walls.map((w) => w.outward)];
    for (let i = 0; i < 40; i++) {
      hand.step(8);
      const [before, after] = [0, 1].map((n) => (hand.step(n), apply(hand.eye.pose().matrix, ORIGIN)));
      // It can have gone over a wall.
      const way = Math.min(...neighbors.map((M) => G.dist(apply(M, after), before)));
      assert.ok(way < 1.8 * usual, `${sig} after ${i} drags: ${way} units a picture, usually ${usual}`);
      drag(hand, state.scene, 0.9, 1.2);
    }
  }
});

test('a short drag leaves Play on its line, and at its pace', () => {
  for (const [sig, dir] of [
    ['*642', 'mirror.0'],
    ['*642', 'spin'],
    ['*237', 'mirror.1'],
    ['*732', 'mirror.2'],
    ['*23i', 'mirror.1'],
  ]) {
    const state = load(`#k=${sig}&dir=${dir}&play=1&rate=8`);
    const hand = stand(state);
    const { G } = state.scene;
    // How far one picture takes the middle of the view, by the course that it is on.
    const pace = () => G.dist(ORIGIN, apply(headingOf(state, hand.eye.pose().course)(1 / 60), ORIGIN));
    hand.eye.reset({ dir });
    hand.step(20);
    const before = hand.eye.bearing() ?? 0;
    const along = pace();
    drag(hand, state.scene, 0.7, ((before + 90) * Math.PI) / 180);
    hand.step(20);
    const after = hand.eye.bearing();
    if (dir !== 'spin') close(pace(), along * Math.cosh(0.7), sig, 1e-3);
    for (let i = 0; i < 6; i++) {
      hand.step(300);
      // Up a cusp it can have turned back, along the same line.
      const turned = ((hand.eye.bearing() - after) * Math.PI) / 180;
      assert.ok(Math.abs(Math.sin(turned)) < 2e-4, `${sig} ${dir}`);
    }
  }
});

test('Play turns back up a cusp, and the hand stops before the numbers fail', () => {
  const state = load('#k=*iii&dir=mirror.1&play=1&rate=4');
  const hand = stand(state);
  hand.eye.reset({ dir: 'mirror.1' });
  const seen = new Set();
  for (let i = 0; i < 60; i++) {
    hand.step(30);
    seen.add(hand.eye.pose().way);
    assert.ok(depth(hand, state.scene) < 2.1);
  }
  assert.equal(seen.size, 2, 'to and fro');
  // From further up, where a hand can go, it comes back too.
  const up = (hand.eye.bearing() * Math.PI) / 180;
  for (let i = 0; i < 8; i++) drag(hand, state.scene, 0.9, up);
  assert.ok(depth(hand, state.scene) > 3);
  hand.step(600);
  assert.ok(depth(hand, state.scene) < 2.1);
  // Nowhere else does it turn. A mirror goes all the way round a sphere.
  const round = stand(load('#k=*&play=1&rate=8'));
  for (let i = 0; i < 100; i++) {
    round.step(5);
    assert.equal(round.eye.pose().way, 1);
  }
  for (const sig of ['*iii', '23i', 'ff', '222f', 'oi']) {
    const state = load('#k=' + sig);
    const { G } = state.scene;
    const hand = stand(state);
    for (let i = 0; i < 60; i++) drag(hand, state.scene, 0.9, 4.712);
    const { matrix } = hand.eye.pose();
    close(mul(G.inverse(matrix), matrix), I3, sig, 1e-6);
  }
});

test('cells that reach far keep their numbers, wherever a hand and Play go', () => {
  for (const sig of ['oo*53292', 'o*53343*7', '*553332x', 'i34*i55773', '*795533*93']) {
    const state = load(`#k=${sig}&play=1&rate=8`);
    const hand = stand(state);
    for (const angle of [0.3, 1.9, 3.5, 5.1]) {
      hand.eye.reset();
      for (let i = 0; i < 30; i++) {
        drag(hand, state.scene, 0.9, angle);
        hand.step(12);
        const { matrix, course } = hand.eye.pose();
        assert.ok([...matrix, ...course].every(Number.isFinite), `${sig} after ${i} drags`);
      }
    }
  }
});
