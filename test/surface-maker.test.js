// The drawings of a surface are made beside the page, by a worker (src/surface-maker.js, surface-worker.js, surface-made.js): the board of the torus has twenty of them, and one may take half a second.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMaker } from '../src/surface-maker.js';
import { answerTo } from '../src/surface-made.js';
import { SURFACE_WORKER_SOURCE } from '../src/surface-worker-data.js';
import { SHAPES } from '../src/surface-shapes.js';
import { madeOf, meshOf, ROUGH } from '../src/surface-mesh.js';
import { listed } from '../src/surface-views.js';

/** A worker that answers when it is told to. */
function slow() {
  const asked = [], w = { url: '', terminated: false, postMessage: (ask) => asked.push(ask), terminate() { w.terminated = true; } };
  return { w, asked, answer: (it = { id: asked.at(-1).id, fine: !asked.at(-1).coarse }, error = '') => w.onmessage({ data: { it, error } }) };
}
const said = ({ want, id, coarse }) => (want === 'picture' ? `picture ${id}` : `${coarse ? 'coarse' : 'fine'} ${id}`);

test('what is needed now is made first, then the pictures, then what may be needed next; one at a time', () => {
  const { w, asked, answer } = slow(), came = [], pics = [], maker = createMaker({ start: () => w, onMade: (id, fine) => came.push(`${id}${fine ? '' : '~'}`) });
  maker.picture({ id: 'a', px: 64, inks: {} }, () => pics.push('a'));
  maker.picture({ id: 'b', px: 64, inks: {} }, () => pics.push('b'));
  maker.ahead(['a', 'b']);
  assert.deepEqual(asked.map(said), ['picture a'], 'the worker has one question, and the rest wait on the page, where they can still change places');
  maker.want('b');
  assert.equal(maker.have('b'), null);
  answer(new Uint8ClampedArray(4)); answer(); answer(); answer(new Uint8ClampedArray(4)); answer();
  assert.deepEqual(asked.map(said), ['picture a', 'coarse b', 'fine b', 'picture b', 'fine a'], 'b is not made twice');
  assert.deepEqual([came, pics], [['b~', 'b', 'a'], ['a', 'b']]);
  assert.ok(maker.have('b').fine && maker.have('a').fine);
  // asked again it is there
  maker.want('b');
  assert.equal(asked.length, 5);
});

test('a board that is put away takes its questions with it, and not the drawing that was pressed, nor the picture on the key, nor those of the card', () => {
  const { w, asked, answer } = slow(), maker = createMaker({ start: () => w });
  for (const id of ['a', 'b', 'c']) maker.picture({ id, of: 'board' }, () => {});
  maker.picture({ id: 'd', of: 'card' }, () => {}); maker.picture({ id: 'c', of: 'key' }, () => {});
  maker.ahead(['a', 'b', 'c']); maker.want('c');
  maker.rest('board');
  for (let i = 0; i < 5; i++) answer();
  assert.deepEqual(asked.map(said), ['picture a', 'coarse c', 'fine c', 'picture c', 'picture d']);
  assert.equal(maker.state().waiting, 0);
  // (and a card that is left takes its own)
  for (const [id, of] of [['e', 'card'], ['f', 'card'], ['g', 'board']]) maker.picture({ id, of }, () => {});
  maker.rest('card'); answer(); answer();
  assert.deepEqual(asked.slice(5).map(said), ['picture e', 'picture g']);
});

test('a worker that falls over, or none at all: the same program runs on the page, and nothing is lost', () => {
  const { w, asked } = slow(), came = [], here = (ask) => ({ it: { id: ask.id, fine: !ask.coarse }, error: '' });
  const maker = createMaker({ start: () => w, onMade: (id) => came.push(id), source: 'self.onmessage = ({ data }) => self.postMessage({ it: { id: data.id, fine: !data.coarse }, error: "" });' });
  maker.want('a');
  assert.equal(asked.length, 1);
  w.onerror({ preventDefault() {} });
  assert.deepEqual([came, w.terminated, maker.state().here, maker.have('a').fine], [['a', 'a'], true, true, true]);
  // (with none the answer is there at once)
  const alone = createMaker({ start: () => null, source: 'self.onmessage = ({ data }) => self.postMessage({ it: { id: data.id, fine: !data.coarse }, error: "" });' });
  alone.want('b');
  assert.ok(alone.have('b').fine);
  const own = createMaker({ answer: here }); own.want('c');
  assert.ok(own.have('c').fine);
});

test('a drawing that cannot be made is no drawing: it is said once, and not asked for again', (t) => {
  const warned = []; t.mock.method(console, 'warn', (m) => warned.push(m));
  let n = 0;
  const maker = createMaker({ answer: () => { n++; return { it: null, error: 'no such surface' }; } });
  assert.equal(maker.failed('a'), false);
  maker.want('a'); maker.want('a');
  maker.ahead(['a']);
  assert.deepEqual([maker.have('a'), maker.failed('a'), n, warned.length], [null, true, 1, 1]);
});

test('the fine mesh stands just where the coarse one stood, so that nothing jumps when it comes', () => {
  for (const id of ['boy', 'lawson', 'costa', 'coffee_mug']) {
    const coarse = answerTo({ want: 'mesh', id, coarse: true }), fine = answerTo({ want: 'mesh', id });
    assert.deepEqual([coarse.fine, fine.fine, coarse.centre, coarse.radius], [false, true, fine.centre, fine.radius], id);
    assert.ok(fine.tri.length > 1.5 * coarse.tri.length, id);
    assert.deepEqual(meshOf(SHAPES[id], ROUGH).frame, meshOf(SHAPES[id]).frame, id);
  }
  // one that has flat faces alone has one mesh for both
  assert.equal(answerTo({ want: 'mesh', id: 'cube', coarse: true }).fine, true);
  assert.equal(answerTo({ want: 'mesh', id: 'nothing' }), null);
});

test('of the drawings that are pressed one after another the last is made first: it is the one in front', () => {
  const { w, asked, answer } = slow(), maker = createMaker({ start: () => w });
  for (const id of ['a', 'b', 'c', 'd']) maker.want(id);
  for (let i = 0; i < 7; i++) answer();
  assert.deepEqual(asked.map(said).slice(0, 4), ['coarse a', 'coarse d', 'coarse c', 'coarse b']);
});

test('one that cannot be made is said to the page, so that its own shape stands: by the worker\'s word, and where nothing may run at all', () => {
  const { w, answer } = slow(), came = [], maker = createMaker({ start: () => w, onMade: (id, fine) => came.push([id, fine, maker.failed(id)]) }), warn = console.warn;
  console.warn = () => {};
  try {
    maker.want('a'); answer(null, 'out of memory');
    assert.deepEqual([came, maker.have('a')], [[['a', false, true]], null]);
    const none = createMaker({ start: () => null, source: 'no program (' }); none.want('b');
    assert.deepEqual([none.failed('b'), none.have('b')], [true, null]);
  } finally { console.warn = warn; }
});

test('the program that the worker is given is the one of these sources, and knows every drawing that is listed', async () => {
  // (as it was made, letter for letter, where the bundler is there to make it again: what a page built with --skip-gen would have)
  let made = null;
  try { const [{ bundleGeoWorker, ROOT }, { renderSurfaceWorkerData }] = await Promise.all([import('../tools/build-geo-worker.mjs'), import('../tools/build-surface-worker.mjs')]); made = renderSurfaceWorkerData(await bundleGeoWorker(`${ROOT}/src/surface-worker.js`)); } catch { made = null; }
  if (made !== null) assert.ok(made === fs.readFileSync(new URL('../src/surface-worker-data.js', import.meta.url), 'utf8'), 'src/surface-worker-data.js is stale: node tools/build-surface-worker.mjs');
  assert.equal(/<\/script/i.test(SURFACE_WORKER_SOURCE), false);
  assert.equal(/\bhttps?:\/\//i.test(SURFACE_WORKER_SOURCE), false);
  for (const { id } of listed()) assert.match(SURFACE_WORKER_SOURCE, new RegExp(`\\b${id}\\b`), id);
  const maker = createMaker({ start: () => null });
  for (const id of ['bottle', 'icosahedron', 'lawson', 'borromean_film']) {
    maker.want(id);
    const got = maker.have(id), own = answerTo({ want: 'mesh', id });
    assert.deepEqual([got.tri.length, got.rims.length, got.lines.length, got.seams.length, got.closed, got.sides, got.ends, got.both], [own.tri.length, own.rims.length, own.lines.length, own.seams.length, own.closed, own.sides, own.ends, own.both], id);
    assert.deepEqual(Array.from(got.pos), Array.from(own.pos), id);
  }
  // the donut is the page's own, and is there without being asked for
  assert.deepEqual(Array.from(maker.have('torus').pos), Array.from(madeOf(SHAPES.torus).pos));
});
