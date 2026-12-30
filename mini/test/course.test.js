// play/course.js, and the fence of camera.js. Play follows its path however long it
// runs and wherever the hand has gone, and no picture is ever made of broken numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PERIOD } from '../clock.js';
import { I3, ORIGIN, apply, dot, minus, mul, placeOf, angleBetween, times } from '../math.js';
import { headingOf, speedOf } from '../play/course.js';
import { close, same, stand } from './kit.js';

function drag({ eye, step }, { G }, way, angle) {
  eye.transform((t) => G.slide(t * way, angle), 'pan');
  step(1);
}
const depth = ({ eye }, { G, center }) => G.dist(center, placeOf(eye.pose().matrix));

// Two lines that differ in the last digit are two ways after a hundred seconds.
test('a mirror and a handle stay under Play for six minutes', () => {
  const play = (sig, dir) => {
    const hand = stand(`#k=${sig}&dir=${dir}&play=1&rate=8`);
    hand.step(8);
    return { ...hand, ...hand.state };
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
      const p = placeOf(eye.pose().matrix);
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
    const hand = stand(`#k=${sig}&play=1`);
    const { state } = hand;
    const { G } = state.scene;
    // How much the path changes a view on it in a picture. No view near it goes further
    // than √3 times that.
    const usual = Math.hypot(...minus(state.path.motion(1 / 60), I3));
    const neighbors = [I3, ...state.scene.walls.map((w) => w.outward)];
    for (let i = 0; i < 40; i++) {
      hand.step(8);
      const [before, after] = [0, 1].map((n) => (hand.step(n), placeOf(hand.eye.pose().matrix)));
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
    const hand = stand(`#k=${sig}&dir=${dir}&play=1&rate=8`);
    const { state } = hand;
    const { G } = state.scene;
    // How far one picture takes the middle of the view, by the course that it is on.
    const pace = () => G.dist(ORIGIN, placeOf(headingOf(state, hand.eye.pose().course)(1 / 60)));
    hand.step(20);
    const before = hand.play.bearing() ?? 0;
    const along = pace();
    drag(hand, state.scene, 0.7, ((before + 90) * Math.PI) / 180);
    hand.step(20);
    const after = hand.play.bearing();
    if (dir !== 'spin') close(pace(), along * Math.cosh(0.7), sig, 1e-3);
    for (let i = 0; i < 6; i++) {
      hand.step(300);
      // Up a cusp it can have turned back, along the same line.
      const turned = ((hand.play.bearing() - after) * Math.PI) / 180;
      assert.ok(Math.abs(Math.sin(turned)) < 2e-4, `${sig} ${dir}`);
    }
  }
});

// How the view goes on in the next picture, across, up and round in a second.
function next({ state, eye, step }) {
  const { G } = state.scene;
  const { matrix } = eye.pose();
  const M = mul(G.inverse(mul(step().home, matrix)), eye.pose().matrix);
  return times(60, [M[2], M[5], M[3]]);
}
const speed = (v) => Math.hypot(...v);

test('on another way the picture bends and never leaps, after a turn at the end and to a clock that is late too', () => {
  for (const [hash, ways] of [
    ['k=fff&rate=16&dir=30', () => ['100', '250']],
    ['k=iii&rate=16&dir=30', () => ['100', 'horo.0']],
    ['k=*442&tc=t2.0.0.1', ({ play }) => play.ways().map(({ angle }) => String(angle))],
    ['k=2222&tc=t4.2.2.0', ({ play }) => play.ways().map(({ angle }) => String(angle))],
    ['k=2222&chart=riemann', () => ['30', '200']],
  ]) {
    const page = stand(`#${hash}&print=clocks&play=1`);
    const { state, play, step, change } = page;
    const start = play.bearing();
    if (state.rate > 1) for (let i = 0; i < 200 && angleBetween(play.bearing(), start) < 90; i++) step();
    change({ rate: 1 });
    for (const dir of ways(page)) {
      step(80);
      const before = next(page);
      page.follow(dir);
      const after = next(page);
      const off = speed(minus(after, before));
      if (state.path.id == null)
        assert.ok(off < 0.03 * speed(before) + 1e-6, `${hash} ${dir}: ${before} → ${after}`);
    }
  }
});

test('the view that goes home ends what a press on a dot had begun', () => {
  const page = stand('#k=*442&print=clocks&play=1');
  const { state, play, step, follow, reset } = page;
  for (const i of [0, 1]) {
    step(200);
    follow(String(play.ways()[i].angle));
  }
  step(6);
  reset();
  const most = 1.001 * speedOf(state.scene.G, state.path);
  for (let i = 0; i < 90; i++) assert.ok(speed(next(page)) < most, `picture ${i}`);
});

test('Play that nobody aimed takes a plane to the left when it starts, however a hand has turned it', () => {
  for (const sig of ['o', '333', '*442']) {
    const page = stand(`#k=${sig}&print=clocks`);
    for (const turn of [1.5, 1.5, 2]) {
      page.eye.turn([0, 0, 1], turn);
      page.step();
      page.change({ playing: true });
      page.step(9);
      assert.ok(next(page)[0] > -1e-6, `${sig} ${page.play.bearing()}`);
      page.change({ playing: false });
    }
  }
});

test('Play that was stopped goes on the same way', () => {
  for (const sig of ['*442', '333', '4*2', '*632', 'xx', '*642']) {
    const page = stand(`#k=${sig}&print=clocks&play=1`);
    for (const count of [70, 160, 250]) {
      page.step(count);
      const before = next(page);
      page.change({ playing: false });
      page.step(20);
      page.change({ playing: true });
      page.step(25);
      close(next(page), before, `${sig} ${count}`, 0.02);
    }
  }
});

test('on another chart Play has its pace at once', () => {
  const page = stand('#k=2222&print=clocks&play=1');
  page.step(60);
  page.change({ chart: 'riemann' });
  const steps = Array.from({ length: 40 }, () => page.step().step);
  assert.ok(Math.max(...steps) < 1.1 * steps.at(-1), `${steps[0]} and ${steps.at(-1)} px`);
});

test('another coloring leaves Play on its way, as a hand or the end of a funnel has turned it', () => {
  for (const [hash, tc, turn] of [
    ['k=2222', 't2.1.1.0', 3],
    ['k=2f*&rate=16&dir=30', 't2.1.1.0', 0],
  ]) {
    const { play, eye, step, change } = stand(`#${hash}&print=clocks&play=1`);
    if (turn) eye.turn([0, 0, 1], turn);
    else for (let i = 0; i < 200 && angleBetween(play.bearing(), 30) < 90; i++) step();
    step(10);
    const before = play.bearing();
    change({ tc });
    step(10);
    close(play.bearing(), before, hash, 1e-6);
  }
});

// The view of a strip goes home over walls that turn it round, and a link tells the copy where it stands.
test('Left and Right of a strip are those of the screen, in whatever copy a link opens it', () => {
  for (const sig of ['*ii', '22i', '2*i', '*22i'])
    for (const [dir, way] of [
      ['ccw', 1],
      ['cw', -1],
    ]) {
      const page = stand(`#k=${sig}&print=clocks&play=1&dir=${dir}`);
      for (let i = 0; i < 8; i++) {
        page.step(80);
        const other = stand(page.link());
        other.step(9);
        for (const one of [page, other]) assert.ok(way * next(one)[0] > 0, `${sig} ${dir} ${i}`);
      }
    }
});

test('Play turns back up a cusp, and the hand stops before the numbers fail', () => {
  const hand = stand('#k=*iii&dir=mirror.1&play=1&rate=4');
  const { state } = hand;
  const seen = new Set();
  const first = hand.play.bearing();
  for (let i = 0; i < 60; i++) {
    hand.step(30);
    seen.add(angleBetween(hand.play.bearing(), first) > 90);
    assert.ok(depth(hand, state.scene) < 2.1);
  }
  assert.equal(seen.size, 2, 'to and fro');
  // From further up, where a hand can go, it comes back too.
  const up = (hand.play.bearing() * Math.PI) / 180;
  for (let i = 0; i < 8; i++) drag(hand, state.scene, 0.9, up);
  assert.ok(depth(hand, state.scene) > 3);
  hand.step(600);
  assert.ok(depth(hand, state.scene) < 2.1);
  // Round a cusp it goes at any height, where the depth goes up and down by a hair.
  const about = stand('#k=iii&dir=horo.0&play=1');
  drag(about, about.state.scene, 2.5, -Math.PI / 2);
  const way = about.play.bearing();
  for (let i = 0; i < 60; i++) {
    about.step(3);
    assert.ok(angleBetween(about.play.bearing(), way) < 90);
  }
  // Nowhere else does it turn. A mirror goes all the way round a sphere.
  const round = stand('#k=*&play=1&rate=8');
  const bearing = round.play.bearing();
  for (let i = 0; i < 100; i++) {
    round.step(5);
    close(round.play.bearing(), bearing);
  }
  for (const sig of ['*iii', '23i', 'ff', '222f', 'oi']) {
    const hand = stand('#k=' + sig);
    const { state } = hand;
    const { G } = state.scene;
    for (let i = 0; i < 60; i++) drag(hand, state.scene, 0.9, 4.712);
    const { matrix } = hand.eye.pose();
    close(mul(G.inverse(matrix), matrix), I3, sig, 1e-6);
  }
});

test('cells that reach far keep their numbers, wherever a hand and Play go', () => {
  for (const sig of ['oo*53292', 'o*53343*7', '*553332x', 'i34*i55773', '*795533*93']) {
    const hand = stand(`#k=${sig}&play=1&rate=8`);
    const { state } = hand;
    for (const angle of [0.3, 1.9, 3.5, 5.1]) {
      hand.reset();
      for (let i = 0; i < 30; i++) {
        drag(hand, state.scene, 0.9, angle);
        hand.step(12);
        const { matrix, course } = hand.eye.pose();
        assert.ok([...matrix, ...course].every(Number.isFinite), `${sig} after ${i} drags`);
      }
    }
  }
});
