// draw-tile-gl.test.js: the chip's part for a heavy drawing and for the pole's cell is made between the pictures (src/draw-tile-gl.js, programs-ahead.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTileGl } from '../src/draw-tile-gl.js';
import { createDrawTiles } from '../src/draw-tiles.js';
import { lay } from './_draw-helpers.js';
import { shaderCompile } from '../src/shader-compile.js';
import { createProxyMockGl } from './_gl-mock.js';

/** A document whose canvases have such a context, and what was made with them. */
function page() {
  const n = { contexts: 0, links: 0, draws: 0, asked: 0, error: 0 }, canvases = [];
  const context = () => {
    const mock = createProxyMockGl(), canvas = new EventTarget();
    let lost = false;
    canvas.lose = (v) => { lost = v; canvas.dispatchEvent(new Event(v ? 'webglcontextlost' : 'webglcontextrestored', { cancelable: true })); };
    return new Proxy(mock, { get: (t, k) => (k === 'canvas' ? canvas : k === 'isContextLost' ? () => lost : k === 'linkProgram' ? () => { n.links++; } : k === 'getError' ? () => { n.asked++; return n.error; } : k === 'NO_ERROR' ? 0 : /^draw(Arrays|Elements)$/.test(k) ? () => { n.draws++; } : t[k]) });
  };
  const doc = { createElement: () => {
    const gl = context(), cv = Object.assign(gl.canvas, { width: 0, height: 0, getContext: () => { n.contexts++; return gl; } });
    canvases.push(cv);
    return cv;
  } };
  return { doc, n, context, canvases };
}

test('a frame that asks for tiles is answered at once, with nothing opened and nothing linked; the pole\'s part is made when it is asked for', async () => {
  const p = page();
  let told = 0;
  const T = createTileGl(p.doc, null, () => { told++; });
  assert.deepEqual([T.ok(), T.ok(), p.n.contexts, p.n.links, T.counts().made], [null, null, 0, 0, 0]);
  await shaderCompile.whenIdle();
  assert.deepEqual([T.ok(), p.n.contexts, p.n.links, p.n.draws, told, T.counts().made], [true, 1, 1, 1, 1, 1], 'one program, and its first draw where nobody sees it');
  assert.deepEqual([T.canPole(), T.setPole({ width: 256, height: 256 }), p.n.links], [null, false, 1]);
  await shaderCompile.whenIdle();
  assert.deepEqual([T.canPole(), p.n.contexts, p.n.links, p.n.draws, told > 1, T.counts().made], [true, 1, 2, 2, true, 2], 'and a picture at rest knows by the count that there is more to draw with');
});

// By that count a picture that stands is laid anew (src/draw-view.js, its key). Until Thu 31 Dec 2026 it went up with the first of the steps in which the program is made, and `ok` said so with the last, a turn or more later: a drawing that was laid in between
// had its strokes one by one, and kept them so till something about it changed. On ∗632 in the projective chart its small copies far out had other light then than in every later picture.
test('the count says that there is more to draw with in the very turn in which there is, for the tiles and for the pole\'s cell', async () => {
  const p = page(), T = createTileGl(p.doc), seen = [], say = () => { const now = `${T.counts().made} of ${T.ok() === true}, ${T.canPole() === true}`; if (now !== seen.at(-1)) seen.push(now); };
  say(); const turns = setInterval(say, 0), was = globalThis.setTimeout;
  try { for (let i = 0; i < 400 && T.canPole() !== true; i++) { await new Promise((r) => was(r)); say(); } } finally { clearInterval(turns); }
  assert.deepEqual(seen, ['0 of false, false', '1 of true, false', '2 of true, true']);
});

test('a drawing of many strokes has its tiles in the first picture that asks: the painter would lay every stroke into every copy until they are there', () => {
  const pts = (n) => Array.from({ length: 3 * n }, (_, i) => [0.01 * i, 0, 1][i % 3]), was = globalThis.document;
  const plan = (strokes) => {
    const p = page(), { set } = lay('*237'), state = { set, tilesWant: 'auto', reach: 0.3, live: null, last: {}, lastTiles: null };
    globalThis.document = p.doc;
    const tiles = createDrawTiles(state, () => {}, null, () => {});
    const items = Array.from({ length: strokes }, (_, i) => ({ type: 'stroke', id: i, w: 0.02, a: 1, parts: [1, 2, 3].map(() => ({ pts: pts(4) })) }));
    const got = tiles.plan({ kind: 'H', copies: Array.from({ length: 1400 }, () => ({ px: 20, off: false })), items, C: { limb: null }, N: 1, rev: 1, dark: false, mul: [0] });
    return [!!got, p.n.links, state.lastTiles?.why || ''];
  };
  try {
    assert.deepEqual(plan(12), [true, 1, ''], '50 400 parts');
    assert.deepEqual(plan(3), [false, 0, 'no WebGL 2, or it is being made'], '12 600: a few pictures of the painter cost less than one that waits for the program');
    assert.deepEqual(plan(0), [false, 0, 'no strokes']);
  } finally { globalThis.document = was; }
});

test('its context lost, or another module\'s and given back: made anew, by the next to ask', async () => {
  const p = page(), T = createTileGl(p.doc);
  T.ok(); await shaderCompile.whenIdle();
  assert.equal(T.ok(), true);
  p.canvases[0].lose(true);
  assert.deepEqual([T.ok(), T.canPole()], [null, null], 'on a canvas of its own, and nobody waits for the first one');
  await shaderCompile.whenIdle();
  assert.deepEqual([T.ok(), p.n.contexts, T.counts().made], [true, 2, 2]);
  p.canvases[0].lose(false);
  assert.deepEqual([T.ok(), p.n.contexts], [true, 2], 'nor does it matter that it comes back after all');

  const gl = p.context(), was = p.n.links, E = createTileGl(p.doc, gl);
  assert.equal(E.ok(), null); await shaderCompile.whenIdle();
  assert.deepEqual([E.ok(), p.n.links - was, p.n.contexts], [true, 2, 2], 'the tile and the layer over the frame, in the context it was given');
  gl.canvas.lose(true); assert.equal(E.ok(), false);
  gl.canvas.lose(false); assert.equal(E.ok(), null);
  await shaderCompile.whenIdle(); assert.equal(E.ok(), true);
});

test('the card is asked whether it had room for a picture that is new or of another size, and not at every upload: under Play the pole\'s cell is new in each frame', async () => {
  const p = page(), T = createTileGl(p.doc), side = (width) => ({ width, height: width });
  T.ok(); await shaderCompile.whenIdle(); T.canPole(); await shaderCompile.whenIdle();
  const asks = (f) => { const was = p.n.asked; return [f(), p.n.asked - was]; };
  assert.deepEqual(asks(() => T.setPole(side(256))), [true, 1]);
  assert.deepEqual(asks(() => [1, 2, 3].every(() => T.setPole(side(256)))), [true, 0]);
  p.n.error = 0x0505;                                     // (no room)
  assert.deepEqual(asks(() => T.setPole(side(512))), [false, 1]);
  assert.deepEqual(asks(() => T.setPole(side(512))), [false, 1], 'and asked again until there is');
  p.n.error = 0;
  assert.deepEqual([asks(() => T.setPole(side(512))), asks(() => T.setPole(side(512)))], [[true, 1], [true, 0]]);
});
