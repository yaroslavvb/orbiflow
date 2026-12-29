// How the picture feels under a hand, which is how it feels in the full app. gestures.js has
// what that makes of the same fingers.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  I3,
  ORIGIN,
  apply,
  bearingOf,
  blend,
  inv,
  minus,
  mod,
  mul,
  placeOf,
  range,
  shortest,
  times,
  total,
} from '../math.js';
import { viewer } from '../viewer.js';
import { update } from '../viewer/state.js';
import { close, fingers, heldBy, load, same, sampleFor, shaped, stand } from './kit.js';
import { gestures, ipad, played, way } from './gestures.js';

const line = (far, [x, y], [across, down]) => [(t) => [x + across * far(t), y + down * far(t)]];
const pinch = (half, [x, y] = [0, 0], turned = () => 0) =>
  [-1, 1].map((side) => (t) => {
    const r = side * half(t);
    return [x + r * Math.cos(turned(t)), y + r * Math.sin(turned(t))];
  });
const fast = way(1.5);

// A chart on an iPad, at 120 pictures a second. Without walls the pose stays in one tile.
function glass(chart, { link = '&paused=1', walls = [], ...options } = {}) {
  const state = load(`#k=${sampleFor(chart)}&chart=${chart.id}&print=quotient${link}`);
  if (walls) state.scene = { ...state.scene, walls };
  const hand = stand(state, ipad, { hz: 120, ...options });
  const { G } = state.scene;
  const lens = () => {
    const { center, radius } = hand.eye.view();
    return [center[0] - ipad.width / 2, center[1] - ipad.height / 2, radius];
  };
  // The point of the model under a place of the screen, and the place where it stands now.
  function under([x, y]) {
    const [cx, cy, r] = lens();
    const { matrix, ball } = hand.eye.pose();
    return apply(matrix, state.chart.toModel([(x - cx) / r, (cy - y) / r], ball));
  }
  function placeOf(point) {
    const [cx, cy, r] = lens();
    const { matrix, ball } = hand.eye.pose();
    const [x, y] = state.chart.fromModel(apply(G.inverse(matrix), point), ball);
    return [cx + r * x, cy - r * y];
  }
  // How many pixels of the middle it is from a point there before to the one there now.
  const gone = (point) => G.dist(point, under([0, 0])) * hand.step().scale;
  return { ...hand, state, under, placeOf, lens, gone };
}
const plane = shaped.find((c) => c.id === 'plane');
// Those that a hand can take any way. A strip only goes along, and a rosette round.
const free = shaped.filter((c) => !c.along);
const strips = shaped.filter((c) => c.kind === 'strip');
const balls = shaped.filter((c) => c.id === 'riemann'); // that lie under a plane or a rosette
const apart = ([x, y], [u, v]) => Math.hypot(x - u, y - v);
const radial = ({ centered, kind }) => centered && kind === 'H';
const ball = ({ kind, pans }) => kind === 'S' && !pans;

test('the same fingers take the picture as far as in the full app, and turn and zoom it as much', () => {
  for (const [name, gesture] of Object.entries(gestures)) {
    if (!gesture.full) continue;
    const [gone, to, zoom, turned] = gesture.full;
    // As many pictures and reports a second as an iPad has, and half as many.
    for (const options of [{ hz: 120 }, { hz: 60 }, { rate: 60 }]) {
      const got = played(gesture, options);
      const said = `${name}: ${got.map((x) => x.toFixed(2))}, in the full app ${gesture.full}`;
      const part = options.rate ? 0.1 : 0.055;
      assert.ok(Math.abs(got[0] - gone) < part * gone + 4, said);
      if (gone > 9) assert.ok(Math.abs(got[1] - to) < 1, said);
      assert.ok(Math.abs(got[2] / zoom - 1) < part, said);
      assert.ok(Math.abs(got[3] - turned) < part * turned + 1, said);
    }
  }
});

test('two fingers run on the same however far apart they lift, and a finger that stays takes hold', () => {
  const half = (t) => 80 + way(1)(t);
  const zoomAfter = (gap) => played({ ways: pinch(half), lifts: [200, 200 + gap] })[2];
  const once = zoomAfter(0);
  // Its own way after the first lift is no pinch any more.
  for (const gap of [1, 9, 17, 30, 60]) close(zoomAfter(gap), once, `${gap} ms`, 0.04);
  // The last one goes on alone, and the picture with it.
  const { play, under, eye } = glass(shaped[0]);
  const ways = [() => [-100, 0], (t) => [100 + way(0.4)(t), 40]];
  const events = fingers(ways, [150, 700]).filter(([ms, type]) => ms < 600 || type !== 'up');
  play(events.filter(([ms]) => ms < 300));
  const { radius } = eye.view();
  const place = events
    .filter(([ms, , id]) => id === 2 && ms < 300)
    .at(-1)
    .slice(3);
  play([[0, 'move', 2, ...place]], 400);
  const held = under(place);
  play([[0, 'move', 2, place[0] + 80, place[1] - 30]], 400);
  close(under([place[0] + 80, place[1] - 30]), held, 'the point under it', 1e-6);
  close(eye.view().radius, radius, 'no zoom', 1e-3);
});

test('a tap, a finger that rests and a slow one let go of nothing', () => {
  const runs = (ways, lifts, type) => {
    const { play, eye } = glass(shaped[0]);
    const before = eye.view();
    const shots = play(fingers(ways, lifts), 1500, type);
    const last = [lifts].flat().at(-1) + 8;
    return { gone: total(shots.filter(({ ms }) => ms > last + 120).map(({ step }) => step)), before, eye };
  };
  // A fingertip that rolls by up to 5 px is a tap.
  const { before, eye } = runs([(t) => [Math.min(4, t / 10), 0]], 90);
  assert.deepEqual(eye.view(), before);
  for (const [name, ways, lifts] of [
    ['slower than 80 px a second', line(way(0.06), [0, 0], [1, 0]), 600],
    ['stopped for 60 ms', line(way(1, { slow: 200, down: 1 }), [0, 0], [1, 0]), 262],
    ['slowed down to a stop', line(way(1, { slow: 150, down: 130 }), [0, 0], [1, 0]), 280],
    ['two that rest', pinch(() => 120), 300],
  ])
    assert.ok(runs(ways, lifts).gone < 4, `${name}: ${runs(ways, lifts).gone} px`);
  const hooks = (t) => [t < 150 ? 1.5 * t : 225 - 0.5 * (t - 150), 0];
  const stops = (t) => [Math.min(t, 200), 0];
  for (const [name, way, lift] of [
    ['hooks back as it lifts', hooks, 190],
    ['stops and stands still', stops, 260],
  ]) {
    const { gone } = runs([way], lift, 'pen');
    assert.ok(gone < 12, `a pencil that ${name}: ${gone} px`);
  }
  // One that rolls back a pixel or two as it lifts keeps its throw.
  const flick = fingers(line(way(1), [0, 0], [1, 0]), 160);
  const [, , , x] = flick.at(-1);
  const rolled = [...flick.slice(0, -1), [167, 'move', 1, x - 1, 0], [175, 'up', 1, x - 2, 0]];
  const far = (events) => {
    const { play, placeOf, under } = glass(plane);
    const point = under([0, 0]);
    play(events, 4000);
    return placeOf(point)[0];
  };
  assert.ok(far(rolled) > 0.6 * far(flick), `${far(rolled)} px, and ${far(flick)} without`);
});

test('a flick never speeds up or stops short, wherever it is and whatever the chart', () => {
  for (const chart of shaped)
    for (const [place, direction] of [
      [
        [0, 0],
        [0.8, -0.6],
      ],
      [
        [-260, 60],
        [1, 0],
      ],
      [
        [260, 40],
        [1, 0],
      ],
      [
        [330, 0],
        [0, -1],
      ],
      [
        [0, 300],
        [0, 1],
      ],
    ]) {
      const { play } = glass(chart, { walls: null });
      const shots = play(fingers(line(fast, place, direction), 150), 900);
      const name = `${chart.id} from ${place} to ${direction}`;
      // The ends of a chart take or bring points, so look at the fastest of eight pictures.
      const runs = shots.filter(({ ms }) => ms > 158 + 60).map(({ step }) => step);
      const speeds = range(9).map((i) => Math.max(...runs.slice(8 * i, 8 * i + 8)));
      for (let i = 1; i < speeds.length; i++)
        assert.ok(speeds[i] < 1.12 * speeds[i - 1] + 0.3, `${name}: ${speeds.map((x) => x.toFixed(1))}`);
      if (chart.round) assert.ok(Math.max(...runs) < 80, `${name}: ${Math.max(...runs)} px in a picture`);
    }
});

test('a flick up a cusp or out in a funnel comes to its end softly, and does not go on later', () => {
  for (const chart of shaped.filter(({ id }) => ['disc', 'band'].includes(id)))
    for (const sig of ['iii', '22f']) {
      const { play, step } = stand(load(`#k=${sig}&chart=${chart.id}&paused=1`), ipad, { hz: 120 });
      for (let i = 0; i < 3; i++) {
        play(fingers(line(way(2), [0, 0], [0, 1]), 130));
        const steps = range(240).map(() => step().step);
        const stood = steps.indexOf(0);
        const more = stood < 0 ? 0 : Math.max(...steps.slice(stood));
        assert.ok(more < 0.5, `${sig} in ${chart.id}: ${more} px after it stood`);
      }
    }
});

test('the picture comes close behind two fingers from their first pixel on', () => {
  const { play } = glass(plane);
  const shots = play(
    fingers(
      pinch((t) => 80 + 0.5 * t),
      400,
    ),
  );
  // How long ago they were as far apart as the picture shows them.
  const late = shots.map(({ ms, scale }) => ms - 160 * (scale / shots[0].scale - 1));
  assert.ok(Math.max(...late) < 23, `${late.map((x) => x.toFixed(0))} ms`);
});

test('the picture goes evenly under a hand, and starts and stops softly', () => {
  // A flat picture goes as many pixels as the hand. At most a share of its pace is new in one
  // picture, as in the full app, whose filter has two stages of 24 ms too.
  for (const [hz, rate, most] of [
    [120, 120, 0.13],
    [120, 60, 0.17],
    [60, 120, 0.26],
    [60, 60, 0.26],
  ]) {
    const { play } = glass(plane, { hz });
    const go = way(1, { up: 1, slow: 300, down: 1 });
    const shots = play(fingers(line(go, [-200, 0], [1, 0]), 700, rate));
    const each = 1000 / hz;
    const steps = shots.map(({ step }) => step / each);
    const middle = steps.filter((_, i) => shots[i].ms > 170 && shots[i].ms < 300);
    const off = Math.sqrt(total(middle.map((x) => (x - 1) ** 2)) / middle.length);
    const said = `${hz} pictures and ${rate} reports a second`;
    assert.ok(off < 0.05, `${said}: off by ${(100 * off).toFixed(1)} %`);
    const jumps = steps.map((x, i) => Math.abs(x - (steps[i - 1] ?? 0)));
    assert.ok(Math.max(...jumps) < most, `${said}: ${Math.max(...jumps)} of the pace is new`);
    assert.ok(
      steps.every((x) => x < 1.06),
      `${said}: ${Math.max(...steps)} of the pace`,
    );
  }
});

// A finger that goes from place to place, 400 ms for each part of the way.
const round = (places) => (t) => {
  const i = Math.min(places.length - 2, Math.floor(t / 400));
  const u = Math.min(1, t / 400 - i);
  return blend(places[i], places[i + 1], u * u * (3 - 2 * u));
};

test('a point stays under the finger in every chart, over the rim and back too', () => {
  for (const chart of free) {
    const { eye, play, under, gone } = glass(chart);
    const [side, edge] = [0.85, 0.9].map((part) => Math.round(part * eye.view().radius));
    // Near the middle, then in from the rim, then beyond it and back the same way.
    for (const places of [
      [
        [-60, 40],
        [80, -50],
      ],
      [
        [-side, 40],
        [-200, -50],
      ],
      [
        [edge - 30, 20],
        [edge + 90, 60],
        [edge - 30, 20],
      ],
    ]) {
      const [from] = places;
      const last = places.at(-1);
      const middle = under([0, 0]);
      const held = under(from);
      const events = fingers([round(places)], 400 * (places.length - 1));
      play([...events.slice(0, -1), [events.at(-1)[0], 'move', 1, ...last]], 300);
      // Peirce repeats its square, and the point may be seen in another one.
      const error = places.length < 3 ? 1e-6 : 0.02;
      if (!radial(chart)) close(under(last), held, `${chart.id} from ${from}`, error);
      // Where a disc is too narrow far out, its middle goes as far as the finger.
      else if (places.length < 3) close(gone(middle), apart(from, last), chart.id, 0.02);
      play([[0, 'up', 1, ...last]], 200);
    }
  }
});

test('a strip goes along with a finger from anywhere and lies level, and a ring turns round its middle', () => {
  assert.equal(strips.length, 2);
  // On the picture, beside it, and over the rim and back.
  for (const chart of strips)
    for (const places of [
      [
        [0, -0.55],
        [0.45, -0.35],
      ],
      [
        [0.7, -0.75],
        [-0.3, -0.9],
      ],
      [
        [-0.4, -0.35],
        [-0.8, 0.6],
        [0.3, 0.45],
      ],
    ]) {
      const [stroke, two] = [glass(chart), glass(chart)];
      const [from, ...ways] = places.map((z) => times(stroke.eye.view().radius, z));
      const last = ways.at(-1);
      // How far what is under a place now is from what was under another one, round the ring too.
      const off = ({ under }, place, [x]) => mod(under(place)[0] - x + 8, 16) - 8;
      const [held, between] = [stroke, two].map(({ under }) => under(from));
      const events = fingers([round([from, ...ways])], 400 * ways.length);
      stroke.play([...events.slice(0, -1), [events.at(-1)[0], 'move', 1, ...last]], 300);
      // Two that part and turn keep what is between them there, and turn a ring only by their share.
      const parted = pinch(
        (t) => 60 + t / 10,
        from,
        (t) => t / 900,
      );
      two.play(
        fingers(parted, 300).filter(([, type]) => type !== 'up'),
        300,
      );
      for (const [hand, place, before] of [
        [stroke, last, held],
        [two, from, between],
      ]) {
        const far = off(hand, place, before);
        assert.ok(
          Math.abs(far) < (hand === two && !chart.level ? 0.4 : 0.02),
          `${chart.id} from ${from}: ${far}`,
        );
        const [, b, , c, , y] = hand.eye.pose().matrix;
        close([b, c, y], [0, 0, 0], chart.id);
      }
      assert.ok(two.eye.view().zoom > 1.4);
    }
});

test('two fingers that go round the middle of a ring or a rosette turn it as much, wherever they are', () => {
  const round = (r, from) => (t) => times(r, [Math.sin(from + t / 400), -Math.cos(from + t / 400)]);
  for (const chart of shaped.filter((c) => c.along && !c.level))
    for (const [name, ...ways] of [
      ['the middle between them', round(90, 1), round(90, 1 + Math.PI)],
      ['a thumb on the middle', () => [0, 0], round(260, 0.5)],
      ['both on one side', round(150, 0), round(240, 0.7)],
      ['one close to the middle', round(60, 0)],
    ]) {
      const { play, under } = glass(chart);
      const top = under([0, -220]);
      const events = fingers(ways, 300).map(([ms, type, ...at]) => [
        ms,
        type === 'up' ? 'move' : type,
        ...at,
      ]);
      play(events, 300);
      const said = `${chart.kind}, ${name}`;
      close(under(times(220, [Math.sin(0.75), -Math.cos(0.75)])), top, said, 0.05);
    }
});

test('a rosette goes round with a finger, and its point stays in the middle', () => {
  const chart = shaped.find((c) => c.along && c.kind === 'rosette');
  const { play, under, lens, eye, state } = glass(chart);
  const round = (t) => times(220, [Math.sin(t / 400), -Math.cos(t / 400)]);
  const held = under(round(0));
  const events = fingers([round], 1200);
  play([...events.slice(0, -1), [1200, 'move', 1, ...round(1200)]], 300);
  close(under(round(1200)), held, 'the point under it', 0.01);
  play([[0, 'up', 1, ...round(1200)]], 2000);
  const { matrix } = eye.pose();
  close(placeOf(matrix), ORIGIN, 'the middle');
  // Two fingers with the point between them bring it nearer and turn it, and still it stands there.
  const parted = pinch(
    (t) => 60 + t / 10,
    [50, 30],
    (t) => t / 900,
  );
  play(fingers(parted, 300), 1000);
  assert.ok(eye.view().zoom > 1.4 && !same(eye.pose().matrix, matrix, 0.1));
  close(lens().slice(0, 2), [0, 0]);
  close(placeOf(eye.pose().matrix), ORIGIN);
  // On its ball it goes any way, and is turned about its point as it was before. Back on the plane that is in the
  // middle again.
  const turned = eye.pose().matrix;
  for (const id of ['riemann', 'plane']) {
    const last = state.chart;
    Object.assign(state, update(state, { chart: id }));
    eye.refit(last);
    close(eye.pose().matrix, turned, id);
    play(fingers(line(fast, [0, 0], [0.8, 0.6]), 200), 500);
    const middle = under(lens().slice(0, 2));
    assert.equal(same(middle, ORIGIN, 0.1), id === 'plane', id);
  }
});

test('a hand rolls a ball right round, any way, and what lies on it stays there', () => {
  for (const chart of balls)
    for (const [across, down] of [
      [1, 0],
      [0, -1],
      [0.6, 0.8],
    ]) {
      const { eye, play, under } = glass(chart);
      const { matrix, ball } = eye.pose();
      const said = `${chart.kind} to ${[across, down]}`;
      // Six strokes, each a sixth of the way round. The farthest point comes by in front.
      const [from, to] = [-240, 240].map((x) => [x * across, x * down]);
      const turns = range(6).map(() => {
        const held = under(from);
        play([...fingers([round([from, to])], 400).slice(0, -1), [400, 'move', 1, ...to]], 300);
        close(under(to), held, said, 1e-6);
        play([[0, 'up', 1, ...to]], 200);
        return eye.pose().ball;
      });
      assert.ok(Math.min(...turns.map((turn) => turn[8])) < -0.8, said);
      const once = mul(inv(ball), turns[0]);
      const all = turns.reduce((turn) => mul(turn, once), ball);
      close(turns[5], all, said, 1e-6);
      assert.deepEqual(eye.pose().matrix, matrix, said);
    }
});

test('a hand that holds the farthest point takes it along, and a flick runs on over it', () => {
  for (const chart of balls) {
    const { eye, play, lens } = glass(chart);
    const { matrix } = eye.pose();
    eye.reset({ ball: [1, 0, 0, 0, -1, 0, 0, 0, -1] });
    const events = fingers(line(way(0.4), [0, 0], [0.8, -0.6]), 400);
    play(events.slice(0, -1), 300);
    // Where the south pole of the ball stands on the screen.
    const { ball } = eye.pose();
    close(times(lens()[2], [-ball[6], ball[7]]), events.at(-2).slice(3), chart.kind, 0.01);
    play([[0, ...events.at(-1).slice(1)]], 100);
    const steps = play(fingers(line(fast, [-200, 20], [1, 0]), 150), 900).map(({ step }) => step);
    assert.ok(Math.max(...steps) > 5 && Math.max(...steps) < 60, `${chart.kind}: ${Math.max(...steps)} px`);
    assert.deepEqual(eye.pose().matrix, matrix, chart.kind);
  }
});

test('a round of strokes leaves the picture as it was, and a band is always level', () => {
  for (const chart of shaped.filter((c) => c.kind === 'H' && !radial(c))) {
    const { eye, play, state } = glass(chart);
    const start = eye.pose();
    const { G } = state.scene;
    // Round a triangle, in three strokes. Where the same point is in the middle again the
    // picture stands as it did.
    const corners = [
      [-150, 100],
      [150, 60],
      [20, -160],
      [-150, 100],
    ];
    for (let i = 0; i < 3; i++) play(fingers([round([corners[i], corners[i + 1]])], 480), 400);
    const way = () => mul(G.inverse(start.matrix), eye.pose().matrix);
    const [x, y] = apply(way(), ORIGIN);
    close(way(), G.slide(G.dist(ORIGIN, apply(way(), ORIGIN)), Math.atan2(y, x)), chart.id, 0.01);
    if (!chart.level) continue;
    // Any way in it goes along its line, and then straight up or down from there.
    play(
      fingers(
        [
          round([
            [-200, 100],
            [250, -160],
            [-100, 200],
          ]),
        ],
        800,
      ),
      400,
    );
    const [u, v, w] = apply(way(), ORIGIN);
    close(way(), mul(G.slide(Math.atanh(u / w)), G.slide(Math.asinh(v), Math.PI / 2)), chart.id);
  }
});

test('a band goes on and on, up as well as down', () => {
  const band = shaped.find((c) => c.level);
  for (const down of [1, -1]) {
    const { play, eye, state } = glass(band, { walls: null });
    const stroke = fingers(line(way(1), [10, -150 * down], [0, down]), 300);
    const ways = range(30).map(() => total(play(stroke, 700).map(({ step }) => step)));
    for (const [i, far] of ways.entries()) close(far, ways[0], `stroke ${i}`, 0.03);
    const { matrix } = eye.pose();
    close(mul(state.scene.G.inverse(matrix), matrix), I3, 'the view is still a motion', 1e-6);
  }
});

test('what begins beside the picture holds nothing, and runs on by its middle', () => {
  for (const chart of free.filter((c) => c.round && !radial(c))) {
    const { eye, play } = glass(chart);
    const before = eye.view();
    const events = fingers(line(way(1), [600, 160], [0, -1]), 300);
    play(events.slice(0, -1));
    assert.deepEqual(heldBy(chart, eye.view()), heldBy(chart, before), chart.id);
    // As in the full app, where such a flick is not lost.
    const shots = play([[0, 'up', 1, ...events.at(-1).slice(3)]], 1500);
    assert.ok(total(shots.map(({ step }) => step)) > 100, chart.id);
  }
});

test('a flick that comes and goes between two pictures takes the picture along', () => {
  for (const chart of shaped) {
    const { send, step } = glass(chart);
    // Some go round their middle, and only beside it.
    const y = chart.along && !chart.level ? -220 : 0;
    for (const [ms, type, pointerId, ...at] of fingers(line(fast, [0, y], [1, 0]), 100))
      send('pointer' + type, { pointerId, pointerType: 'touch', button: 0, at, time: ms - 8 });
    const far = total(range(200).map(() => step().step));
    assert.ok(far > 300, `${chart.id}: ${far} px`);
  }
});

test('two fingers slide the middle, and pinch and twist about the place between them', () => {
  for (const chart of free) {
    const { eye, play, under, placeOf, lens, gone } = glass(chart);
    // A slide goes as far as the fingers, wherever they are. On a ball that they turn they hold what is between them.
    if (!chart.pans && !chart.level) {
      const middle = under([0, 0]);
      const between = under([180, 120]);
      const slide = [-1, 1].map((side) => (t) => [180 + 90 * side, 120 - way(0.4)(t)]);
      const events = fingers(slide, 400).filter(([, type]) => type !== 'up');
      play(events, 300);
      const [x, y] = placeOf(middle);
      const far = way(0.4)(events.at(-1)[0]);
      if (chart.ball) close(under([180, 120 - far]), between, chart.id, 0.01);
      else {
        assert.ok(y < 0 && Math.abs(x) < 1, `${chart.id}: to ${[x, y]}`);
        close(gone(middle), far, chart.id, 0.02);
      }
      play(
        [
          [0, 'up', 1, 90, 120 - far],
          [0, 'up', 2, 270, 120 - far],
        ],
        100,
      );
      eye.reset();
    }
    // A pinch with a twist about a place keeps the point there, and a ball or a band stays where it is.
    const at = [120, -80];
    const held = under(at);
    const stood = lens();
    const zoom = eye.view().zoom;
    const half = (t) => 100 + 50 * Math.min(1, t / 300);
    const twist = (t) => Math.min(0.4, t / 700);
    const pinched = fingers(pinch(half, at, twist), 500).filter(([, type]) => type !== 'up');
    play(pinched, 300);
    close(eye.view().zoom / zoom, 1.5, chart.id, 0.01);
    if (ball(chart) || chart.level) close(lens().slice(0, 2), stood.slice(0, 2), chart.id);
    if (!radial(chart) || !chart.centered) close(under(at), held, `${chart.id}, what is between them`, 0.02);
  }
});

test('the picture goes on from the hand into its run without a leap, and keeps up after a pause', () => {
  for (const hz of [60, 120])
    for (const rate of [60, 120, 240]) {
      const { play } = glass(plane, { hz });
      const shots = play(fingers(line(way(1), [-100, 0], [1, 0]), 300, rate), 200);
      const steps = shots.filter(({ ms }) => ms > 200 && ms < 420).map(({ step }) => (step * hz) / 1000);
      const said = `${hz} pictures and ${rate} reports a second: ${steps.map((x) => x.toFixed(2))}`;
      assert.ok(Math.min(...steps) > 0.75 && Math.max(...steps) < 1.06, said);
    }
  // Two that slide, and one of them lifts late.
  for (const late of [9, 40, 60]) {
    const side = [-100, 100].map((x) => (t) => [x + way(1)(t) - 150, 0]);
    const shots = glass(plane).play(fingers(side, [300, 300 + late]), 200);
    const steps = shots.filter(({ ms }) => ms > 200 && ms < 420).map(({ step }) => (step * 120) / 1000);
    assert.ok(Math.min(...steps) > 0.72, `${late} ms apart: ${steps.map((x) => x.toFixed(2))}`);
  }
  // A hand that stops for 40 ms on the way. The picture stays about 50 ms behind it.
  const go = (t) => Math.min(t, 150) + Math.max(0, t - 190);
  const { play } = glass(plane);
  const events = fingers([(t) => [go(t) - 200, 0]], 500).filter(([ms]) => ms < 150 || ms > 190);
  let gone = 0;
  for (const { ms, step } of play(events)) {
    gone += step;
    if (ms > 60) assert.ok(go(ms) - gone < 62, `${go(ms) - gone} px behind at ${ms}`);
  }
});

test('whoever asks for less motion gets the way of the finger, and no run', () => {
  globalThis.matchMedia = () => ({ matches: true });
  const { play, under, placeOf } = glass(plane);
  const middle = under([0, 0]);
  const events = fingers(line(way(1), [0, 0], [1, 0]), 200);
  play(events, 1000);
  delete globalThis.matchMedia;
  close(placeOf(middle), events.at(-2).slice(3));
});

test('two fingers side by side neither zoom nor turn, and a third one changes nothing', () => {
  const side = [100, 200].map((x) => (t) => [x + way(0.5)(t), 60]);
  const slid = (ways, lifts) => {
    const { play, eye, turned } = glass(plane);
    const { zoom } = eye.view();
    play(fingers(ways, lifts), 3000);
    close([eye.view().zoom, turned()], [zoom, 0]);
    return eye.view();
  };
  const two = slid(side, 300);
  assert.deepEqual(slid([...side, () => [-300, -200]], 300), two);
});

// The whole page without its screen, with Play on. It tells where the picture goes in a second:
// its middle, across and down in pixels, the direction of that in degrees from east, and as far
// as its fastest parts.
function playing(chart, link = '&play=1') {
  globalThis.location = { hash: `#k=${sampleFor(chart)}&chart=${chart.id}${link}` };
  globalThis.history = { replaceState: (_, title, to) => (location.hash = to) };
  const canvas = Object.assign(new EventTarget(), {
    clientWidth: ipad.width,
    clientHeight: ipad.height,
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
  });
  const app = viewer(canvas, { configure() {}, draw() {} }, () => {});
  app.open();
  let now = 0;
  const { G } = app.state.scene;
  const under = (z) => apply(app.eye.pose().matrix, app.state.chart.toModel(z, app.eye.pose().ball));
  function step(n = 1) {
    const shots = [];
    while (n--) {
      now += 1000 / 120;
      const middle = under([0, 0]);
      const back = app.eye.pose();
      const picture = app.step(now, { at: now, dt: 1 / 120 });
      const { matrix, ball } = app.eye.pose();
      const z = chart.fromModel(apply(G.inverse(matrix), middle), ball);
      const crossed = app.eye.pose().copy !== back.copy;
      const [to, by] = crossed ? [null, null] : [bearingOf(z), times(120 * app.eye.view().radius, z)];
      shots.push({ to, by, speed: 120 * picture.step, ms: now });
    }
    return shots;
  }
  function play(events, more = 0) {
    const shots = [];
    const start = now;
    for (const [ms, type, pointerId, x, y] of events) {
      while (now - start < ms + 8) shots.push(...step());
      const at = { clientX: ipad.width / 2 + x, clientY: ipad.height / 2 + y };
      const event = new Event('pointer' + type);
      Object.assign(event, { pointerId, pointerType: 'touch', button: 0, ...at });
      Object.defineProperty(event, 'timeStamp', { value: start + ms });
      canvas.dispatchEvent(event);
    }
    return [...shots, ...step(Math.ceil((more * 120) / 1000))];
  }
  return { app, step, play };
}

test('Play starts softly, and goes on under a hand that rests', () => {
  for (const chart of shaped) {
    const { step, play } = playing(chart);
    const speeds = step(120).map(({ speed }) => speed);
    const [pace] = speeds.slice(-1);
    assert.ok(pace > 1 && speeds[1] < 0.02 * pace, `${chart.id} begins at ${speeds[1]} of ${pace} px/s`);
    const leaps = speeds.map((x, i) => Math.abs(x - (speeds[i - 1] ?? 0)));
    assert.ok(Math.max(...leaps) < 0.08 * pace, `${chart.id} leaps by ${Math.max(...leaps)} of ${pace} px/s`);
    const held = play([[0, 'down', 1, 20, 10]], 500).map(({ speed }) => speed);
    assert.ok(Math.min(...held) > 0.9 * pace, `${chart.id}: ${Math.min(...held)} of ${pace} px/s`);
  }
});

test('Play bends into another way, and turns no corner', () => {
  for (const chart of shaped.filter(({ slide, kind }) => !slide && kind !== 'rosette'))
    // Along the path that it takes unasked, and along one that was asked for.
    for (const link of ['&play=1', '&play=1&dir=0']) {
      const { step, app } = playing(chart, link);
      const [start] = step(120).slice(-1);
      app.follow('90');
      const ways = [start, ...step(60)].map(({ by }) => by);
      const pace = Math.hypot(...ways.findLast(Boolean));
      const news = ways.map((way, i) => (way && ways[i - 1] ? apart(way, ways[i - 1]) / pace : 0));
      assert.ok(Math.max(...news) < 0.13, `${chart.id} ${link}: ${Math.max(...news)} of its pace is new`);
    }
});

test('a finger that is down holds the picture again, whatever else happens to that', () => {
  for (const [name, happens] of Object.entries({
    'Play starts': (app) => app.change({ playing: true }),
    'back to the start': (app) => app.reset(),
    'another chart': (app) => app.change({ chart: 'log' }),
  })) {
    const { app, play } = playing(shaped[0], '');
    play([
      [0, 'down', 1, 0, 0],
      [20, 'move', 1, 20, 0],
    ]);
    happens(app);
    const shots = play([[0, 'move', 1, 100, 0]], 300);
    const gone = total(shots.map(({ speed }) => speed / 120));
    assert.ok(gone > 60, `${name}: ${gone} px`);
  }
});

test('a flick aims Play the way that it went', () => {
  for (const chart of shaped.filter(({ slide, ball }) => !slide && !ball))
    for (const angle of [20, 110, 250]) {
      const { step, play, app } = playing(chart);
      step(60);
      const [x, y] = [Math.cos((angle * Math.PI) / 180), -Math.sin((angle * Math.PI) / 180)];
      play(fingers(line(way(1.5), [0, 0], [x, y]), 120), 4000);
      const went = step(30).filter(({ to }) => to !== null);
      const said = `${chart.id}: a flick to ${angle}°, and Play goes to ${went.map(({ to }) => to.toFixed(0))}`;
      assert.equal(app.state.path.bearing != null, true, said);
      assert.ok(
        went.every(({ to }) => Math.abs(shortest(to - angle)) < 2),
        said,
      );
    }
});

test('a flick turns the Play of a strip or a rosette round, by the way that it takes round the middle', () => {
  const [strip, ring] = strips;
  const rosette = shaped.find((c) => c.kind === 'rosette');
  for (const [chart, y, across, dir] of [
    [strip, 0, 1, 'cw'],
    [strip, 300, -1, 'ccw'],
    [ring, -220, 1, 'cw'],
    [ring, 220, -1, 'cw'],
    [ring, 220, 1, 'ccw'],
    [rosette, -220, 1, 'cw'],
    [rosette, 220, -1, 'cw'],
    [rosette, 220, 1, 'ccw'],
  ]) {
    const { step, play, app } = playing(chart);
    step(60);
    const said = `${chart.kind} ${chart.id}: a flick by ${across} at ${y}`;
    assert.equal(app.state.path.id, 'ccw', said);
    // The other way first, or a flick along would change nothing.
    if (dir === 'ccw') app.change({ dir: 'cw' });
    play(fingers(line(way(1.5), [0, y], [across, 0]), 120), 4000);
    assert.equal(app.state.path.id, dir, said);
    const { matrix } = app.eye.pose();
    step(10);
    const went = mul(app.state.scene.G.inverse(app.eye.pose().matrix), matrix);
    assert.ok((chart === rosette ? -went[3] : went[2]) * (dir === 'ccw' ? -1 : 1) > 0, said);
  }
});

// As in the full app, by his word: Play spins the ball about an axis of its own, and a hand only shifts that.
test('a flick rolls a ball, and Play goes on along the ball as it went', () => {
  for (const chart of balls)
    for (const link of ['&play=1', '&play=1&dir=60']) {
      const [app, alone] = [0, 1].map(() => {
        const { step, play, app } = playing(chart, link);
        step(60);
        return { ...app, play };
      });
      const { path } = app.state;
      const { ball } = app.eye.pose();
      app.play(fingers(line(way(1.5), [0, 0], [0.6, -0.8]), 120), 3000);
      alone.play([[120, 'none', 1, 0, 0]], 3000);
      const said = `${chart.kind} ${link}`;
      assert.equal(app.state.path, path, said);
      assert.ok(!same(app.eye.pose().ball, ball, 0.5), said);
      close(app.eye.pose().matrix, alone.eye.pose().matrix, said, 1e-6);
    }
});

test('two fingers on a trackpad move what is under the pointer, and a pinch and a twist run on', () => {
  for (const chart of free) {
    if (radial(chart) || chart.pans) continue;
    const { send, step, under, placeOf } = glass(chart);
    // A short scroll, for a long one would bend with the picture.
    const at = [-200, 120];
    const point = under(at);
    for (let i = 0; i < 6; i++) {
      send('wheel', { at, deltaX: -1.5, deltaY: 0.75 });
      step();
    }
    step(60);
    const [x, y] = minus(placeOf(point), at);
    assert.ok(Math.hypot(x - 9, y + 4.5) < 0.6, `${chart.id}: ${[x, y]}`);
  }
  const { send, step, eye, turned } = glass(plane);
  const { zoom } = eye.view();
  const seen = () => [eye.view().zoom / zoom, turned()];
  send('gesturestart', { scale: 1, rotation: 0 });
  for (let i = 1; i <= 24; i++) {
    step();
    send('gesturechange', { scale: 1 + i / 60, rotation: i });
  }
  step();
  send('gestureend', { scale: 1.4, rotation: 24 });
  const [size, angle] = seen();
  step(300);
  assert.ok(seen()[0] > 1.15 * size && seen()[1] < 1.5 * angle, `${[size, angle]}, then ${seen()}`);
});

test('in the app a slide on the trackpad runs on as far as a flick, unless the fingers stood', () => {
  const {
    ways: [to],
    lifts,
  } = gestures['a flick'];
  const start = to(0);
  const flick = glass(plane);
  const point = flick.under(start);
  flick.play(fingers([to], lifts), 4000);
  const landed = flick.placeOf(point);
  assert.ok(apart(landed, to(lifts)) > 700);
  for (const rest of [1, 11]) {
    const { send, step, placeOf } = glass(plane);
    let [x, y] = start;
    for (let ms = 8; ms <= lifts; ms += 8) {
      const [u, v] = to(ms);
      send('wheel', { at: start, deltaX: x - u, deltaY: y - v });
      [x, y] = [u, v];
      step();
    }
    step(rest - 1);
    send('slideend');
    step(500);
    const goal = rest > 1 ? [x, y] : landed;
    const said = `a rest of ${8 * rest} ms: ${placeOf(point)}, and not ${goal}`;
    assert.ok(apart(placeOf(point), goal) < 0.05 * apart(goal, start), said);
  }
  // Fingers that only rest there stop it, and so do a new slide and a finger on the glass.
  for (const [type, news] of Object.entries({
    slidestart: {},
    wheel: { deltaX: 0.5 },
    pointerdown: { pointerId: 1, button: 0 },
  })) {
    const { send, step, eye } = glass(plane);
    for (let i = 0; i < 12; i++) {
      send('wheel', { deltaX: 9 });
      step();
    }
    send('slideend');
    step(20);
    send(type, news);
    step(60);
    const { matrix } = eye.pose();
    step(60);
    assert.deepEqual(eye.pose().matrix, matrix, type);
  }
});
