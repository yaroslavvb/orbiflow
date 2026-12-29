// prints/jets/stream.js, the ink of a jet, and where source.js lets it look. The functions of their shader run here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PERIOD } from '../clock.js';
import { clamp, range, total, unit } from '../math.js';
import { functionsOf } from './glsl.js';
import { close, jets } from './kit.js';

let code;
jets('#k=*642', { made: (name, text) => name.startsWith('finish') && (code = text) });
const same = (p) => p;
// Two jets of a radius and a push of one, where p is the way from them, and a clock that is late.
const usual = {
  ...{
    jets: [1, 1, 0, 0, 1, 1, 0, 0],
    rhythms: [0, 1],
    owners: [0, 1],
    copies: [0, 0.2, 1, 1, 0, 0.2, 1, 1],
  },
  ...{
    phases: 1,
    spotOf: same,
    spotFrom: (_, q) => q,
    wayTo: same,
    grain: () => 0.04,
    clockAt: () => [0.3, 1],
  },
};
const shader = (given) => functionsOf(code, { ...usual, ...given });

test('what has passed under a nozzle has its ink, of the moment when it did', () => {
  const [speed, soft, began] = [20, 0.04, 10]; // radii a second, a texel in radii, and a moment
  const inkOf = (_, __, time) => [time, 1, 1];
  const mouth = () => [1, 1];
  const left = { v: 1 };
  for (const way of [1, -1]) {
    const [{ lay, over }, { lay: other }] = [way, -way].map((clock) =>
      shader({ nozzle: 0.2, inkOf, mouth, clockAt: () => [0.3, clock] }),
    );
    for (const y of [-1.1, -1, -0.98, 0, 0.5]) {
      for (let x = -1.5; x < 3; x += 0.01) {
        // A walk of some steps, as in walk.js.
        let [at, seconds, ink] = [x, began, [0, 0, 0, 0]];
        for (const dt of [1 / 90, 1 / 240, 1 / 60, 1 / 60]) {
          const from = at - speed * dt;
          const step = [[1, 0, 0, 0], [at, y], [from, y], way, seconds, dt, left];
          assert.equal(other(...step)[3], 0, 'ink of a jet whose time goes the other way');
          [ink, at, seconds] = [over(ink, lay(...step)), from, seconds - way * dt];
        }
        // All steps together cover as much of a texel at the rim as the one that came nearest. What was
        // nearest before the first of them has its ink from the sheet that the walk leads to.
        const nearest = Math.hypot(Math.min(0, x), y);
        const rim = clamp((nearest - 1 + soft) / (2 * soft), 0, 1);
        const cover = at > 1e-9 ? 0 : 1 - rim * rim * (3 - 2 * rim);
        close(ink[3], cover, `the ink at ${x}, ${y}`);
        // It has the color of the moment when it was nearest.
        const taken = x - speed * (way * began + (0.5 - ink[0]) * PERIOD);
        if (ink[3] === 1) close(taken, Math.min(0, x), `the time at ${x}, ${y}`);
      }
    }
  }
});

test('where two balls overlap their inks melt into each other, in whatever order they stand in a list', () => {
  const { lay } = shader({
    nozzle: 1,
    wayTo: ([x, y], i) => [x, y - i], // the second one stands to the left
    inkOf: (_, i) => [i, 0, 0],
    mouth: () => [0.8, 1],
  });
  const colors = [0, 0.2, 0.4, 0.5, 0.6, 0.8, 1].map((y) => {
    const here = [0, y];
    const [one, two] = ['1200', '2100'].map((text) =>
      lay([...text].map(Number), here, here, 1, 10, 0, { v: 1 }),
    );
    close(one, two);
    assert.ok(one[3] > 0.9, 'the middle is covered');
    return one[0] / one[3];
  });
  assert.ok(colors[0] < 0.02 && colors.at(-1) > 0.98);
  colors.reduce((a, b) => (assert.ok(b > a && b - a < 0.4), b));
  close(colors[3], 0.5);
});

test('a small nozzle keeps its size, and a ball swells with the flash and is dark for half of a round', () => {
  // The first jet has the usual radius, and the second is a thin one.
  const given = { usual: 0.06, jets: [0.06, 1, 0, 0, 0.03, 1, 0, 0], progress: (_, time) => time };
  const round = range(1000).map((i) => i / 1000);
  // How wide each is, and how much ink it gives.
  function read(nozzle, id = 0) {
    const { mouth } = shader({ ...given, nozzle });
    return round.map((time) => mouth(id, time));
  }
  for (const size of read(0.2)) close(size, [0.27, 1]);
  // On the surface it is as large as that of the others.
  for (const size of read(0.2, 1)) close(size, [0.54, 1]);
  const ball = read(1);
  const wide = ball.map(([wide]) => wide);
  const [least, most] = [Math.min(...wide), Math.max(...wide)];
  assert.ok(least > 1.1 && most < 1.9 && most > 1.4 * least, `a ball of ${least} to ${most} radii`);
  // It is dark in the second half of a round, and at a smaller size for a shorter time.
  assert.deepEqual(
    [0, 200, 440, 510, 890, 950].map((i) => ball[i][1]),
    [1, 1, 1, 0, 0, 1],
  );
  const dark = (sizes) => 1 - total(sizes.map(([, ink]) => ink)) / round.length;
  const pauses = [0.2, 0.35, 0.5, 0.7, 1].map((nozzle) => dark(read(nozzle)));
  pauses.reduce((a, b) => (assert.ok(b > a + 0.005, `${pauses}`), b));
  assert.ok(pauses[0] === 0 && pauses[4] > 0.4 && pauses[4] < 0.5, `${pauses}`);
  // A thin jet has a thinner ball.
  read(1, 1).forEach((size, i) => close(size, ball[i]));
  // From one end of the slider to the other it only grows.
  const sizes = range(19).map((i) => read(0.1 + 0.05 * i)[250][0]);
  assert.ok(sizes.every((wide, i) => !i || wide > sizes[i - 1]));
});

test('a dark nozzle wipes what passes, a ball swallows the ink of the other kind, and a light glows slowly', () => {
  // What is laid at a place so far from the middle, and what is left there of the rest.
  function lay({ nozzle, open = 1, x = 0, way = 1, push = 1 }) {
    const look = { inkOf: () => [0.5, 0, 0], mouth: () => [1, open], jets: [1, push, 0, 0] };
    const left = { v: 0.8 };
    const laid = shader({ ...look, nozzle }).lay([1, 0, 0, 0], [x, 0], [x, 0], way, 0, 1 / 60, left);
    return [laid[3], left.v];
  }
  // The ink of a small nozzle has a clean side and lies over the rest, see over(). A ball covers it, but
  // for a trace.
  close(lay({ nozzle: 0.2 }), [0.8, 0.8]);
  close(lay({ nozzle: 0.2, x: 1.1 }), [0, 0.8]);
  const [ink, rest] = lay({ nozzle: 1 });
  assert.ok(ink > 0.79 && rest < 0.01 && Math.abs(ink + rest - 0.8) < 1e-6);
  for (const nozzle of [0.2, 0.5, 1]) {
    const [none, wiped] = lay({ nozzle, open: 0 });
    assert.ok(!none && wiped < 0.01, `${wiped} is left under a dark nozzle of ${nozzle}`);
  }
  // Where the time of a jet goes the other way.
  close(lay({ nozzle: 0.2, way: -1 }), [0, 0.8]);
  assert.ok(lay({ nozzle: 1, way: -1 })[1] < 0.01);
  // A light takes a quarter of a second.
  const [glow] = lay({ nozzle: 1, push: 0 });
  assert.ok(glow > 0.05 && glow < 0.15, `${glow}`);
});

test('a page shows an ink as the copies with its shift do, white at first and then in bands of two tones', () => {
  // The two tones of ink 0 are red and green, and those of ink 1 green and red. White has some blue.
  const [red, green] = [
    [1, 0, 0],
    [0, 1, 0],
  ];
  const look = { tones: [red, green, green, red].flat(), shifted: (ink, by) => (ink + by) % 2 };
  const [here, shifted] = [0, 1].map((shift) => {
    const { inkOf } = shader({ ...look, slots: [1], copies: [1, 0, 1, 1], planes: 2, shiftAt: () => shift });
    return range(400).map((i) => inkOf(0, 0, i / 400));
  });
  // This copy shifts ink 1 on to ink 0, and on the page of the next shift it shows as ink 1 again.
  shifted.forEach(([x, y, z], i) => close(here[i], [y, x, z]));
  const most = [0, 1, 2].map((k) => Math.max(...here.map((color) => color[k])));
  assert.ok(most[0] > 0.95 && most[1] > 0.95 && most[2] > 0.5, `the tones and the white reach ${most}`);
  for (const [deep, light, white] of here) close(deep + light - white, 1);
});

test('a picture leaves out the thin ink of small nozzles, a kept sheet does not, and fresh ink is stronger', () => {
  const ink = (a) => [a / 2, a / 4, 0, a];
  const [kept, shown] = [0, 1].map((show) => shader({ show, nozzle: 0.2 }));
  for (const a of [0.04, 0.8]) close(kept.finish(ink(a)), ink(a));
  close(shown.finish(ink(0.04)), [0, 0, 0, 0]);
  close(shown.finish(ink(0.8)), ink(0.8));
  // That of balls fades away.
  close(shader({ show: 1, nozzle: 1 }).finish(ink(0.04)), ink(0.04));
  const strengths = [0.1, 0.3, 0.6, 0.9, 1].map((a) => shown.strength(ink(a)));
  assert.equal(strengths[0], 0);
  assert.ok(strengths.every((s, i) => !i || s > strengths[i - 1]));
});

test('a jet and its image look alike from both sides of the wall between them', () => {
  const { uniforms } = jets('#k=*442');
  const four = (list) => range(list.length / 4).map((i) => list.slice(4 * i, 4 * i + 4));
  const [places, copies] = [uniforms.places, uniforms.copies].map(four);
  const { aheadOf } = functionsOf(code, { ...uniforms, phases: 1 });
  let images = 0;
  for (const [i, a] of places.entries()) {
    for (const [j, b] of places.entries()) {
      if (uniforms.owners[i] !== uniforms.owners[j] || copies[i][3] <= copies[j][3]) continue;
      // They are images if the mirror half way between them turns the one direction into the other.
      const [u, v] = unit([b[0] - a[0], b[1] - a[1]]);
      const mirrored = (x, y) => [x - 2 * (x * u + y * v) * u, y - 2 * (x * u + y * v) * v];
      const [z, w] = mirrored(a[2], a[3]);
      if (Math.hypot(z - b[2], w - b[3]) > 1e-6) continue;
      images++;
      for (const time of [0, 0.4, 3.3]) {
        const [here, there] = [i, j].map((copy) => aheadOf(copy, time));
        close(mirrored(...here), there, 'a jet and its image', 1e-6);
      }
    }
  }
  assert.ok(images > 3);
});
