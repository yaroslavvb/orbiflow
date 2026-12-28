// prints/jets/ribbon.js, the ink of a jet, and how jets.js sees a place. Their shaders, run as JavaScript.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PERIOD } from '../clock.js';
import { TAU, clamp, mix, range, sum, unit } from '../math.js';
import { close, jets } from './kit.js';

// An operator of JavaScript takes numbers. So it gets one part of a vector at a time, and `whole`
// asks for all four in turn.
let part = 0;
const whole = (f) => range(4).map((i) => ((part = i), +f()));
function vector(...parts) {
  const [x, y, z, w] = parts;
  return { x, y, z, w, zw: w != null && vector(z, w), valueOf: () => parts[part] };
}
const language = {
  ...Object.fromEntries(Object.getOwnPropertyNames(Math).map((name) => [name, Math[name]])),
  ...{ TAU, PERIOD, clamp, mix, vec2: vector, float: Number, int: Math.trunc },
  vec4: (rgb, a = rgb) => (part < 3 ? rgb : a),
  length: ({ x, y }) => Math.hypot(x, y),
  distance: (a, b) => Math.hypot(a.x - b.x, a.y - b.y),
  bar: ({ x, y }) => vector(x, -y),
  times: (a, b) => vector(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x),
  smoothstep: (a, b, x) => ((t) => t * t * (3 - 2 * t))(clamp((x - a) / (b - a), 0, 1)),
};
let code;
jets('#k=*642', { made: (name, text) => name.startsWith('finish') && (code = text) });
// Some functions of the shader, with all that they call and read. What still shows is a list of one,
// for lay() changes it.
function shader(names, given) {
  const functions = names.map((name) => {
    const [, args, body] = code.match(RegExp(`\\n  \\w+ ${name}\\((.*)\\) (\\{.*\\}|\\{[^]*?\\n  \\})\\n`));
    const lines = body
      .replace(/\b(float|int|vec\d) (?=\w)/g, 'let ')
      .replace(/\bshows\b(?!\))/g, 'shows[0]')
      .replace('let shows[0] =', 'const shows = [];\nshows[0] =');
    return `function ${name}(${args.replace(/(inout )?\w+ (?=\w)/g, '')}) ${lines}`;
  });
  const all = { ...language, ...given };
  return Function(...Object.keys(all), `${functions.join('\n')}\nreturn {${names}}`)(...Object.values(all));
}

test('a ribbon has all that crossed its line, each part since the moment when it did', () => {
  const [speed, soft, began] = [20, 0.04, 10]; // radii a second, a texel in radii, and a moment
  const jet = { owners: [0], copies: [vector(0, 0.2, 1, 1)], phases: 1, HALF: 1, SLIT: 1.6 };
  const sheet = (_, __, time, across) => ({ rgb: vector(time, across, 1), a: 1 });
  const same = (p) => p;
  const places = { spotOf: same, spotFrom: (_, q) => q, wayTo: same, seen: same, grain: () => soft };
  for (const way of [1, -1]) {
    const clockAt = () => vector(0.3, way);
    const { lay } = shader(['lay', 'timeOf'], { ...jet, ...places, clockAt, sheet });
    const list = [1, 0, 0, 0];
    for (const y of [-1.1, -0.9, 0, 0.5]) {
      for (let x = 0.5; x < 3; x += 0.01) {
        // A walk of some steps, as in walk.js.
        let [at, seconds, shows, ink] = [x, began, [1], [0, 0, 0, 0]];
        for (const dt of [1 / 90, 1 / 240, 1 / 60, 1 / 60]) {
          const [before, from] = [shows, at - speed * dt];
          const step = () =>
            lay(list, vector(at, y), vector(from, y), 1, way, seconds, dt, (shows = [...before]));
          ink = sum(ink, whole(step));
          [at, seconds] = [from, seconds - way * dt];
        }
        const [time, across, , cover] = ink;
        if (x < 1 - soft || at > 1 + 3 * soft || Math.abs(y) > 1 + soft)
          assert.equal(cover, 0, `ink at ${x}`);
        else if (x > 1 + soft && at < 1 + soft) {
          close([cover, across], [1, y], `a gap at ${x}`);
          const late = time * PERIOD - (way * began - (x - 1) / speed + 0.5 * PERIOD);
          assert.ok(Math.abs(late) < soft / speed, `the ink at ${x} is ${late} s off`);
        }
        // In the air it goes from the slit to the line. What is higher is wider and darker, and lands later.
        const here = vector(x - 2.1, y);
        if (Math.abs(y) > 1 || here.x < soft - 1.6 || here.x > 1 + soft) continue;
        const [later, aside, light, there] = whole(() => lay(list, here, here, -1.6, 0, began, 0, [1]));
        assert.ok(Math.abs(there - 1) < 1e-9 && light <= 1, `a gap in the air at ${here.x}`);
        assert.ok(Math.abs(aside / light) <= Math.abs(y) + 1e-9, 'it opens upward');
        assert.ok(later / light > (way * began) / PERIOD + 0.5 - 1e-9, 'it lands later');
      }
    }
    // Two steps that see one crossing cover as much of a rim as one does, and what goes back takes none.
    const over = (y, ...from) => {
      const shows = [1];
      for (const x of from) lay(list, vector(x[0], y), vector(x[1], y), 1, way, began, 1 / 240, shows);
      return 1 - shows[0];
    };
    const [once, twice] = [
      [[1.06, 0.7]],
      [
        [1.3, 1.06],
        [1.06, 0.7],
      ],
    ].map((steps) => over(1, ...steps));
    assert.ok(once > 0.4 && once < 0.6 && Math.abs(twice - once) < 0.02, `a rim of ${once} and ${twice}`);
    assert.equal(over(0, [1.02, 1.06]), 0);
  }
});

test('a place belongs to the nearest jet, in whatever order they stand in a list', () => {
  const two = { owners: [0, 1], copies: Array(2).fill(vector(0, 0.2, 1, 1)), phases: 1, HALF: 1, SLIT: 1.6 };
  const same = (p) => p;
  const wayTo = (z, i) => vector(z.x, z.y - i); // the second one stands to the left
  const { lay } = shader(['lay', 'timeOf'], {
    ...{ ...two, wayTo, spotOf: same, spotFrom: same, seen: same, grain: () => 0.04 },
    clockAt: () => vector(0.3, 1),
    sheet: (_, i) => ({ rgb: vector(i), a: 1 }),
  });
  for (const y of [0.1, 0.4, 0.6, 0.9]) {
    const here = vector(0, y);
    for (const list of ['1200', '2100'].map((text) => [...text].map(Number)))
      assert.equal(whole(() => lay(list, here, here, -1.6, 0, 10, 0, [1]))[0] > 0, y > 0.5);
  }
});

test('what hangs in the air covers the ink of a picture, and is not in a sheet that is kept', () => {
  const ink = (a) => Object.assign(vector(a / 2, a / 4, 0, a), { a });
  for (const cover of [0, 0.3, 1]) {
    // All sheets hang from the slit on, whatever way their time goes, and nothing flows meanwhile.
    function lay(list, p, q, start, way, seconds, dt, shows) {
      assert.deepEqual([p, start, way, seconds, dt, shows[0]], [q, -1.6, 0, 7, 0, 1]);
      shows[0] -= cover;
      return cover;
    }
    const given = { seconds: 7, SLIT: 1.6, listAt: () => [1, 0, 0, 0], lay };
    const finish = (show, a) =>
      whole(() => shader(['finish', 'visible'], { ...given, show }).finish(0, ink(a)));
    close(finish(0, 0.1), [0.05, 0.025, 0, 0.1]);
    close(finish(1, 0.1), range(4).fill(cover), 'thin ink stays');
    const thick = [0.4, 0.2, 0, 0.8].map((v) => cover + (1 - cover) * v);
    close(finish(1, 0.8), thick);
  }
});

test('a jet and its image see a place on the wall between them alike', () => {
  const { uniforms } = jets('#k=*442');
  const four = (list) => range(list.length / 4).map((i) => vector(...list.slice(4 * i, 4 * i + 4)));
  const [places, copies, all] = [uniforms.places, uniforms.copies, uniforms.jets].map(four);
  const { seen } = shader(['seen', 'aheadOf', 'rounds'], {
    ...uniforms,
    places,
    copies,
    jets: all,
    phases: 1,
    HALF: 1,
    wayTo: (p) => p,
  });
  let images = 0;
  for (const [i, a] of places.entries()) {
    for (const [j, b] of places.entries()) {
      if (uniforms.owners[i] !== uniforms.owners[j] || copies[i].w <= copies[j].w) continue;
      // They are images if the mirror half way between them turns the one direction into the other.
      const [u, v] = unit([b.x - a.x, b.y - a.y]);
      const over = 2 * (a.z * u + a.w * v);
      if (Math.hypot(a.z - over * u - b.z, a.w - over * v - b.w) > 1e-6) continue;
      images++;
      for (const time of [0, 0.4, 3.3]) {
        const [x, y] = [(a.x + b.x) / 2 - 0.1 * time * v, (a.y + b.y) / 2 + 0.1 * time * u];
        const from = (c, i) => whole(() => seen(vector(x - c.x, y - c.y), i, time)).slice(0, 2);
        close(from(a, i), from(b, j), 'the wall between two sheets', 1e-6);
      }
    }
  }
  assert.ok(images > 3);
});
