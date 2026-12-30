// A copy across a wall that turns time has to show the film of its neighbor
// backwards. What it shows at step s the neighbor showed at the step that adds
// up with s to a turn of the clock. Read both at the same points of the cell.
//   node test/mini-backwards.browser.mjs [page.html]
import assert from 'node:assert/strict';
import { apply, dot, range } from '../mini/math.js';
import { PERIOD, pictureHz } from '../mini/clock.js';
import { withPage } from '../mini/prints/jets/page.js';
import { periods } from '../mini/prints/jets/time.js';
import { load } from '../mini/test/kit.js';
import { probe, share } from './mini-probe.mjs';

// Some with very small nozzles. Their ink stands in thin lines.
// The z is that of the full app. It brings a plane nearer than it opens, and with it its thin lines.
const views = [
  '*442&tc=t2.0.0.r0&z=1.88',
  '*244&tc=t2.0.0.r0&z=1.88',
  '*2222&tc=t2.0.0.0.r0&z=1.66&nozzle=.2',
  '**&tc=t2.0.r0.0&z=1.18',
  '*632&tc=t2.r0.r0.r0&z=2.88&nozzle=.2',
  'o&tc=t2.0.r0&z=1.18',
  '22x&tc=t2.r0.0&z=1.66&nozzle=.2',
  '*222&tc=t2.r0.0.0',
  '*642&tc=t2.0.0.r1',
  '*642&tc=t4.r1.0.r2&nozzle=.2',
  '*642&tc=t6.r1.r1.r1',
  '*iii&tc=t3.r1.r1.r1',
  'ii&tc=t2.r0',
  '*22i&tc=t2.r0.0.0&nozzle=.2',
  '*4.&tc=t2.r1.0',
];

// The light at each point in 36 readings, a quarter of a second apart, once it
// is solved. The fluid has taken the steps of the solve then, and takes one in
// every picture after it.
function read({ pairs, stride, solve }) {
  let last; // the picture that ended the solve
  const steps = () => solve + mini.frame().id - last;
  draw(2);
  for (let left = 400; mini.frame().solved < 1; left--)
    if (left) last = draw().id;
    else return { error: 'it is never solved' };
  while (steps() % stride) draw();
  const gl = document.querySelector('canvas').getContext('webgl2'),
    px = new Uint8Array(4 * 9);
  const {
      center: [cx, cy],
      radius,
    } = mini.frame().pose,
    height = gl.drawingBufferHeight;
  const look = ([x, y]) => {
    gl.readPixels(
      Math.round(devicePixelRatio * (cx + radius * x)) - 1,
      Math.round(height - devicePixelRatio * (cy - radius * y)) - 1,
      3,
      3,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      px,
    );
    return [0, 1, 2].map((k) => px.reduce((sum, v, i) => sum + ((i % 4 === k) * v) / 9, 0));
  };
  const start = steps() / stride,
    light = [];
  for (let i = 0; i < 36; i++, draw(stride)) light.push(pairs.map(({ seen }) => seen.map(look)));
  return { start, light, error: gl.getError() };
}

const solve = periods.ink * PERIOD * pictureHz;
await probe(async (open) => {
  const failed = [];
  for (const view of share(views)) {
    const hash = '#k=' + view + '&print=jets',
      { scene, chart, tc } = load(hash);
    // With one pixel to a point a thin stream is two of them wide, and places rounded to pixels miss it.
    const page = await open(hash, { viewport: { width: 900, height: 900 }, deviceScaleFactor: 2 });
    // The camera of the opening view, and points of the cell beside their
    // images behind each wall that turns time.
    const { G, low, span, world, walls } = withPage(scene);
    const { matrix, radius } = await page.evaluate(() => draw().pose),
      back = G.inverse(matrix);
    const edge = { H: 0.95, E: 445 / radius, S: 0.93 }[G.kind];
    // A globe hides what is behind it.
    const placeOf = (p) => (chart.id === 'globe' && p[2] < 0 ? null : chart.fromModel(p));
    const points = range(576)
      .map((i) => [((i % 24) + 0.5) / 24, (Math.floor(i / 24) + 0.5) / 24])
      .map(([u, v]) => {
        const x = low[0] + span[0] * u,
          y = low[1] + span[1] * v,
          f = 1 / (1 + (G.curvature * (x * x + y * y)) / 4);
        return apply(world, [x * f, y * f, 2 * f - 1]);
      })
      .filter((p) => walls.every(({ normal }) => dot(normal, p) < 0));
    const pairs = walls
      .flatMap(({ outward }, w) =>
        tc.shifts[w][2] < 0
          ? points.map((p) => ({
              turn: 24 * tc.shifts[w][1],
              seen: [p, apply(outward, p)].map((q) => placeOf(apply(back, q))),
            }))
          : [],
      )
      .filter(({ seen }) => seen.every((q) => q && Math.hypot(...q) < edge));
    const result =
      pairs.length > 20
        ? await page.evaluate(read, { pairs, stride: 15, solve })
        : { error: pairs.length + ' points' };
    await page.close();
    if (result.error) {
      failed.push(view);
      console.log(view, result.error);
      continue;
    }
    const { start, light } = result;
    // A point behind the wall against the one before it, at the reading that
    // each moment asks for.
    function off(partner) {
      let sum = 0,
        n = 0;
      for (const [k, { turn }] of pairs.entries())
        for (let i = 0; i < 36; i++)
          for (let j = 0; j < 36; j++) {
            if (Math.abs(((((partner(start + i, turn) - start - j) % 24) + 36) % 24) - 12) > 1e-6) continue;
            for (const c of [0, 1, 2]) {
              sum += Math.abs(light[i][k][1][c] - light[j][k][0][c]);
              n++;
            }
          }
      return sum / n;
    }
    const law = off((s, turn) => turn - s),
      onward = off((s, turn) => turn + s);
    console.log(
      view.padEnd(26),
      String(pairs.length).padStart(4),
      'points, off the film played backwards by',
      law.toFixed(1),
      'and played forwards by',
      onward.toFixed(1),
    );
    if (!(law < onward / 4)) failed.push(view);
  }
  assert.deepEqual(failed, [], 'these do not run backwards');
});
