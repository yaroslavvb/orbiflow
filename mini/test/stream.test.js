// prints/jets/stream.js, the ink of a jet, and where jets.js lets it look. Their shaders, run as JavaScript.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PERIOD } from '../clock.js';
import { TAU, clamp, mix, mod, range, total, unit } from '../math.js';
import { close, jets } from './kit.js';

// An operator of JavaScript takes numbers. So it gets one part of a vector at a time, and `whole`
// asks for all four in turn.
let part = 0;
const whole = (f) => range(4).map((i) => ((part = i), +f()));
function vector(...parts) {
  const [x, y, z, w] = parts;
  return { x, y, z, w, a: w, zw: w != null && vector(z, w), valueOf: () => parts[part] };
}
const language = {
  ...Object.fromEntries(Object.getOwnPropertyNames(Math).map((name) => [name, Math[name]])),
  ...{ TAU, PERIOD, clamp, mix, mod, vec2: vector, vec3: vector, float: Number, int: Math.trunc },
  fract: (x) => mod(x, 1),
  dot: (a, b) => a.x * b.x + a.y * b.y,
  vec4: (rgb, a = rgb) => (part < 3 ? rgb : a),
  length: ({ x, y }) => Math.hypot(x, y),
  bar: ({ x, y }) => vector(x, -y),
  times: (a, b) => vector(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x),
  smoothstep: (a, b, x) => ((t) => t * t * (3 - 2 * t))(clamp((x - a) / (b - a), 0, 1)),
};
let code;
jets('#k=*642', { made: (name, text) => name.startsWith('finish') && (code = text) });
// Some functions of the shader, with all that they call and read. Those take sums of vectors apart.
function shader(names, given) {
  const functions = names.map((name) => {
    const [, args, body] = code.match(RegExp(`\\n  \\w+ ${name}\\((.*)\\) (\\{.*\\}|\\{[^]*?\\n  \\})\\n`));
    const lines = body
      .replace(/\b(float|int|vec\d) (?=\w)/g, 'let ')
      .replace(/\bleft\b/g, 'left.now') // what a function hands back in one of its arguments
      .replace('a-wayTo(spotFrom(p,q),i)', 'less(a,wayTo(spotFrom(p,q),i))')
      .replace('a-ago*b', 'less(a,vector(ago*b.x,ago*b.y))');
    return `function ${name}(${args.replace(/\w+ (?=\w)/g, '')}) ${lines}`;
  });
  const less = (a, b) => vector(a.x - b.x, a.y - b.y);
  const all = { ...language, vector, less, ...given };
  return Function(...Object.keys(all), `${functions.join('\n')}\nreturn {${names}}`)(...Object.values(all));
}

test('what has passed under a nozzle has its ink, of the moment when it did', () => {
  const [speed, soft, began] = [20, 0.04, 10]; // radii a second, a texel in radii, and a moment
  const same = (p) => p;
  const places = { spotOf: same, spotFrom: (_, q) => q, wayTo: same, grain: () => soft };
  const jet = { owners: [0], copies: [vector(0, 0.2, 1, 1)], phases: 1, ...places };
  const inkOf = (_, __, time) => vector(time, 1, 1);
  const mouth = () => vector(1, 1);
  const left = { now: 1 };
  for (const way of [1, -1]) {
    const [{ lay, over }, { lay: other }] = [way, -way].map((clock) =>
      shader(['lay', 'timeOf', 'over'], { ...jet, inkOf, mouth, clockAt: () => vector(0.3, clock) }),
    );
    for (const y of [-1.1, -1, -0.98, 0, 0.5]) {
      for (let x = -1.5; x < 3; x += 0.01) {
        // A walk of some steps, as in walk.js.
        let [at, seconds, ink] = [x, began, vector(0, 0, 0, 0)];
        for (const dt of [1 / 90, 1 / 240, 1 / 60, 1 / 60]) {
          const from = at - speed * dt;
          const step = [[1, 0, 0, 0], vector(at, y), vector(from, y), way, seconds, dt, left];
          assert.equal(whole(() => other(...step))[3], 0, 'ink of a jet whose time goes the other way');
          const laid = vector(...whole(() => lay(...step)));
          const both = whole(() => over(ink, laid));
          [ink, at, seconds] = [vector(...both), from, seconds - way * dt];
        }
        // All steps together cover as much of a texel at the rim as the one that came nearest. What was
        // nearest before the first of them has its ink from the sheet that the walk leads to.
        const nearest = Math.hypot(Math.min(0, x), y);
        const cover = at > 1e-9 ? 0 : 1 - language.smoothstep(1 - soft, 1 + soft, nearest);
        close(ink.a, cover, `the ink at ${x}, ${y}`);
        // It has the color of the moment when it was nearest.
        const taken = x - speed * (way * began + (0.5 - ink.x) * PERIOD);
        if (ink.a === 1) close(taken, Math.min(0, x), `the time at ${x}, ${y}`);
      }
    }
  }
});

test('a place belongs to the nearest jet, in whatever order they stand in a list', () => {
  const same = (p) => p;
  const { lay } = shader(['lay', 'timeOf'], {
    ...{ owners: [0, 1], copies: Array(2).fill(vector(0, 0.2, 1, 1)), phases: 1 },
    ...{ spotOf: same, spotFrom: same, grain: () => 0.04, clockAt: () => vector(0.3, 1) },
    wayTo: (z, i) => vector(z.x, z.y - i), // the second one stands to the left
    inkOf: (_, i) => vector(i),
    mouth: () => vector(1, 1),
  });
  for (const y of [0.1, 0.4, 0.6, 0.9]) {
    const here = vector(0, y);
    for (const list of ['1200', '2100'].map((text) => [...text].map(Number)))
      assert.equal(whole(() => lay(list, here, here, 1, 10, 0, { now: 1 }))[0] > 0, y > 0.5);
  }
});

test('a small nozzle keeps its size, and a ball swells with the flash and is shut for half of a round', () => {
  // The first jet has the usual radius, the second is a thin one, and the third stands on a mirror.
  const jets = [vector(0.06, 1, 0.4), vector(0.03, 1, 0.4), vector(0.06, 1, 0)];
  const given = { usual: 0.06, jets, progress: (_, time) => time };
  const round = range(1000).map((i) => i / 1000);
  function read(nozzle, id = 0) {
    const { mouth } = shader(['mouth', 'flash'], { ...given, nozzle });
    return round.map((time) => whole(() => mouth(id, time)).slice(0, 2));
  }
  for (const size of read(0.2)) close(size, [0.27, 0.27]);
  // On the surface it is as large as that of the others.
  for (const size of read(0.2, 1)) close(size, [0.54, 0.54]);
  const ball = read(1);
  const mouths = ball.map(([, mouth]) => mouth);
  const [least, most] = [Math.min(...mouths), Math.max(...mouths)];
  assert.ok(least > 1.1 && most < 1.9 && most > 1.4 * least, `a ball of ${least} to ${most} radii`);
  // It is shut in the second half of a round, and at a smaller size for a shorter time.
  assert.ok(ball.every(([ink, mouth]) => ink >= 0 && ink <= mouth) && ball[700][0] === 0);
  const shut = (sizes) => total(sizes.map(([ink, mouth]) => 1 - ink / mouth)) / round.length;
  const pauses = [0.2, 0.35, 0.5, 0.7, 1].map((nozzle) => shut(read(nozzle)));
  assert.ok(pauses[0] === 0 && pauses[1] > 0.005 && pauses[2] > pauses[1] + 0.1, `${pauses}`);
  assert.ok(pauses[3] > 0.4 && pauses[3] < 0.5 && pauses[4] === pauses[3], `${pauses}`);
  // A thin jet has a thinner ball. One on a mirror has a larger one, but no larger than as far as a
  // place looks for jets.
  read(1, 1).forEach((size, i) => close(size, ball[i]));
  read(1, 2).forEach(([, mouth], i) => close(mouth, Math.min(2.6, 1.5 * mouths[i])));
  // From one end of the slider to the other it only grows.
  const sizes = range(19).map((i) => read(0.1 + 0.05 * i)[250][1]);
  assert.ok(sizes.every((wide, i) => !i || wide > sizes[i - 1]));
});

test('what comes under a mouth that is shut loses the ink that it had', () => {
  const same = (p) => p;
  const jet = { owners: [0], copies: [vector(0, 0, 1, 1)], phases: 1, inkOf: () => vector(0.5, 0, 0) };
  const place = { spotOf: same, spotFrom: same, wayTo: same, grain: () => 0.04, clockAt: () => vector(0, 1) };
  // How wide the ink is, how far a place is from the middle, and what is laid there and left of the rest.
  for (const [wide, x, ink, rest] of [
    [1, 0, 0.8, 0.8],
    [0.5, 0, 0.8, 0.8],
    [0.5, 0.7, 0, 0],
    [0, 0.3, 0, 0],
    [0, 1.2, 0, 0.8],
  ]) {
    const { lay } = shader(['lay', 'timeOf'], { ...jet, ...place, mouth: () => vector(wide, 1) });
    const here = vector(x, 0);
    let left;
    const laid = whole(() => lay([1, 0, 0, 0], here, here, 1, 0, 0, (left = { now: 0.8 })));
    close([laid[3], left.now], [ink, rest], `an ink of ${wide} radii at ${x}`);
  }
});

test('an ink stands on its own page alone, white at first and then in bands of its two tones', () => {
  const names = ['inkOf', 'progress', 'rounds', 'flash'];
  const jet = { slots: [1], copies: [vector(1)], owners: [0], phases: 1, planes: 2 };
  // Its own page is that of ink 0, for this copy shifts the inks by one.
  const [own, other] = [0, 1].map((page) => {
    const pages = { shifted: (ink, by) => (ink + by) % 2, inkAt: () => page };
    const { inkOf } = shader(names, { ...jet, ...pages });
    return range(400).map((i) => whole(() => inkOf(0, 0, i / 400)).slice(0, 3));
  });
  assert.ok(!other.flat().some(Boolean), 'an ink on the page of another');
  const most = [0, 1, 2].map((k) => Math.max(...own.map((color) => color[k])));
  assert.ok(most[0] > 0.95 && most[1] > 0.95 && most[2] > 0.5, `the tones and the white reach ${most}`);
  for (const [deep, light, white] of own) close(deep + light + white, 1);
});

test('a picture leaves out thin ink, a kept sheet does not, and fresh ink is stronger than old', () => {
  const ink = (a) => vector(a / 2, a / 4, 0, a);
  const [kept, shown] = [0, 1].map((show) => shader(['finish', 'strength', 'visible'], { show }));
  for (const a of [0.04, 0.8])
    close(
      whole(() => kept.finish(ink(a))),
      [a / 2, a / 4, 0, a],
    );
  close(
    whole(() => shown.finish(ink(0.04))),
    [0, 0, 0, 0],
  );
  close(
    whole(() => shown.finish(ink(0.8))),
    [0.4, 0.2, 0, 0.8],
  );
  const strengths = [0.1, 0.3, 0.6, 0.9, 1].map((a) => shown.strength(ink(a)));
  assert.equal(strengths[0], 0);
  assert.ok(strengths.every((s, i) => !i || s > strengths[i - 1]));
});

test('a jet and its image look alike from both sides of the wall between them', () => {
  const { uniforms } = jets('#k=*442');
  const four = (list) => range(list.length / 4).map((i) => vector(...list.slice(4 * i, 4 * i + 4)));
  const [places, copies, all] = [uniforms.places, uniforms.copies, uniforms.jets].map(four);
  const { aheadOf } = shader(['aheadOf', 'rounds'], { ...uniforms, places, copies, jets: all, phases: 1 });
  let images = 0;
  for (const [i, a] of places.entries()) {
    for (const [j, b] of places.entries()) {
      if (uniforms.owners[i] !== uniforms.owners[j] || copies[i].w <= copies[j].w) continue;
      // They are images if the mirror half way between them turns the one direction into the other.
      const [u, v] = unit([b.x - a.x, b.y - a.y]);
      const mirrored = (x, y) => [x - 2 * (x * u + y * v) * u, y - 2 * (x * u + y * v) * v];
      const [z, w] = mirrored(a.z, a.w);
      if (Math.hypot(z - b.z, w - b.w) > 1e-6) continue;
      images++;
      for (const time of [0, 0.4, 3.3]) {
        const [here, there] = [i, j].map((copy) => aheadOf(copy, time));
        close(mirrored(here.x, here.y), [there.x, there.y], 'a jet and its image', 1e-6);
      }
    }
  }
  assert.ok(images > 3);
});
