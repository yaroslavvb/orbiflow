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
  assert.equal(mini.link(), '#k=3333&print=quotient&chart=log');
});

test('its print is drawn beside the others', async (t) => {
  assert.match(rings, /^\/\/ [A-Z]/); // as build.test.js asks of a module
  const { default: print } = await import('data:text/javascript,' + encodeURIComponent(rings));
  prints.push(print);
  t.after(() => prints.pop());
  const { canvas } = screen();
  let built = 0;
  const display = renderer(canvas, compute(), () => built++);
  const state = load('#k=*642&print=' + print.id);
  display.configure(state);
  display.draw(picture(state));
  assert.equal(built, 1);
});

test('its chart says its map four times', () => {
  const { zoom, edge, edgeGLSL } = charts.find((c) => c.id === 'plane');
  const chart = Function('infinite', 'return ' + near)({ zoom, edge, edgeGLSL });
  close(chart.fromModel(chart.toModel([0.4, -0.2])), [0.4, -0.2]);
  assert.match(chartGLSL(chart), /toModel\(vec2 z, mat3 ball\) \{ return vec3\(\.5\*z,1\.\); \}/);
  assert.match(chartGLSL(chart), /fromModel\(vec3 p, vec2 z, vec3 q\) \{ return 2\.\*p\.xy; \}/);
});

test('its shutter gives more light near the present', () => {
  const [, curve] = readme.match(/`shutter\((\(x, soft\) => [^`]+)\)`/);
  const lens = shutter(Function('return ' + curve)());
  lens.record({ at: (t) => ({ t }), pixels: 9 });
  // Beside the light in the middle.
  const [{ share }] = lens.expose({}, 900).passes(2);
  close(
    share,
    [0.9, 0.7, 0.3, 0.1].map((x) => x / 0.5),
  );
});

test('its allowance picks as fine a flow as it says', () => {
  const run = Function('compute', stages + '; return run')(compute);
  const texels = (run, hash) => jets(hash, { run }).draw().grid.simRes;
  assert.deepEqual([texels(run, ''), texels(run, '#k=*642'), texels(compute(), '#k=*642')], [226, 320, 160]);
});

test('its table of links has every key that a link can have', () => {
  const rows = [...readme.matchAll(/^\| (`\w+`(?:, `\w+`)*) \|/gm)];
  const told = new Set(rows.flatMap(([, keys]) => keys.match(/\w+/g)));
  const state = load('#k=3333&chart=log&print=clocks&dir=0&play=1&paused=1&marks=1&rate=4&nozzle=1');
  const link = encode(update(state, { tc: 't3.1.1.1' }), stand(state).eye.pose());
  const keys = [...new URLSearchParams(link.slice(1)).keys()];
  assert.equal(keys.length, 11);
  for (const key of keys) assert.ok(told.has(key), key);
});
