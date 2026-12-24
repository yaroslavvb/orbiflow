// README.md. Its links lead somewhere, and its examples run as they stand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { chartGLSL, charts } from '../charts.js';
import { compute } from '../compute.js';
import { prints } from '../prints.js';
import { renderer } from '../render.js';
import { shutter } from '../shutter.js';
import { encode } from '../viewer/link.js';
import { update } from '../viewer/state.js';
import { close, jets, load, stand } from './kit.js';
import { picture, screen } from './webgl.js';

const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const [rings, near, stages, patches] = [...readme.matchAll(/```js\n([\s\S]*?)```/g)].map((m) => m[1]);

test('its links lead to files', () => {
  const paths = [...readme.matchAll(/\]\((?!https?:|#)([^)#]+)/g)].map(([, path]) => path);
  assert.ok(paths.length > 60);
  // The teaching example stands outside this folder, which works without it.
  for (const path of paths.filter((path) => !path.startsWith('..')))
    assert.ok(existsSync(new URL('../' + path, import.meta.url)), path);
});

test('its patches change a view from the console', () => {
  let state = load('');
  const mini = { change: (patch) => (state = update(state, patch)), link: () => encode(state) };
  Function('mini', patches)(mini);
  assert.equal(mini.link(), '#k=3333&print=quotient&chart=log&reach=5');
});

test('its print is drawn beside the others', async (t) => {
  const { default: print } = await import('data:text/javascript,' + encodeURIComponent(rings));
  prints.push(print);
  t.after(() => prints.pop());
  const { canvas } = screen();
  const display = renderer(canvas, compute());
  const state = load('#k=*642&print=' + print.id);
  assert.ok(display.configure(state));
  display.draw(picture(state));
});

test('its chart says its map four times', () => {
  const { edge, edgeGLSL } = charts.find((c) => c.id === 'plane');
  const chart = Function('infinite', 'return ' + near)({ edge, edgeGLSL });
  close(chart.fromModel(chart.toModel([0.4, -0.2])), [0.4, -0.2]);
  assert.match(chartGLSL(chart), /toModel\(vec2 z\) \{ return vec3\(\.5\*z,1\.\); \}/);
  assert.match(chartGLSL(chart), /fromModel\(vec3 p, vec2 z, vec3 q\) \{ return 2\.\*p\.xy; \}/);
});

test('its shutter gives more light near the present', () => {
  const [, curve] = readme.match(/`shutter\((\(x, soft\) => [^`]+)\)`/);
  const lens = shutter(Function('return ' + curve)());
  lens.record({ at: (t) => ({ t }), pixels: 9, dt: 1 / 60 });
  const { poses } = lens.expose({}, 1, 900, () => 4);
  const light = poses.map((p) => p.light);
  assert.deepEqual(light, [0.875, 0.625, 0.375, 0.125]);
});

test('its allowance picks as many sweeps of the pressure as it says', () => {
  const run = Function('compute', stages + '; return run')(compute);
  const sweeps = (run, hash) => {
    let passes = 0;
    const { draw } = jets(hash, { run, seen: (_, { retain }) => (passes += retain != null) });
    passes = 0;
    draw();
    return passes / 2; // of a step's halves, each with two sweeps to a pass
  };
  assert.deepEqual([sweeps(run, ''), sweeps(run, '#k=*642'), sweeps(compute(), '')], [6, 10, 5]);
});

test('its table of links has every key that a link can have', () => {
  const rows = [...readme.matchAll(/^\| (`\w+`(?:, `\w+`)*) \|/gm)];
  const told = new Set(rows.flatMap(([, keys]) => keys.match(/\w+/g)));
  const state = load(
    '#k=3333&chart=log&reach=5&print=clocks&dir=0&play=1&paused=1&marks=1&rate=4&shutter=35',
  );
  const link = encode(update(state, { tc: 't3.1.1.1' }), stand(state).eye.pose());
  const keys = [...new URLSearchParams(link.slice(1)).keys()];
  assert.equal(keys.length, 12);
  for (const key of keys) assert.ok(told.has(key), key);
});
