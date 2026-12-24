// first-draw.test.js: a program's first draw, made ahead of the picture that needs it (src/first-draw.js). What it leaves on the card;
// how much the card is given at a time; and the compile queue, which is done only when its programs have been drawn with.
// What the page does with them, frame by frame, is in fluid-first-draws.test.js.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createTurns, drawFirst, forgetTurns, turnsOf } from '../src/first-draw.js';
import { createShaderCompileManager } from '../src/shader-compile.js';
import { createZoomRuntime } from '../src/fluid-zoom-runtime.js';
import { createMockGl } from './_gl-mock.js';

/** A stand-in card with a clock of its own, which is through with its work when `card.through` says so. khr: whether it says when a program is linked. */
function slowCard({ khr = true, fences = true } = {}) {
  const card = { at: 0, through: true, linked: true, links: 0, calls: [], made: [] };
  const { gl } = createMockGl({
    own: () => ({
      SYNC_GPU_COMMANDS_COMPLETE: 1, TIMEOUT_EXPIRED: 2, ALREADY_SIGNALED: 3, MAX: 0x8008, FUNC_ADD: 0x8006, TEXTURE_2D_ARRAY: 0x8c1a,
      ...(fences ? { fenceSync: () => ({}), clientWaitSync: () => (card.through ? 3 : 2), deleteSync() {} } : {}),
      getExtension: () => (khr ? { COMPLETION_STATUS_KHR: 0x91B1 } : null),
    }),
  });
  const query = gl.getProgramParameter;
  gl.getProgramParameter = (p, key) => { if (key === 0x91B1) return card.linked; if (key === gl.LINK_STATUS) card.links++; return query(p, key); };
  return { gl, card, now: () => card.at };
}

/** `n` first draws for the turns, each a thousand characters of source long. */
const some = (card, n, how = {}) => Array.from({ length: n }, (_, i) => ({ weight: 1000, draw: () => card.made.push(i), ...how }));

test('a page that waits for its picture has the card make as many at a time as take it some 40 ms, by how long the last took', () => {
  const { gl, card, now } = slowCard(), turns = createTurns(gl, { now });
  assert.equal(turns.busy(), false, 'nothing waits');
  for (const one of some(card, 10)) turns.add(one);
  assert.ok(turns.busy());
  assert.equal(card.made.length, 1, 'the first alone: nobody knows yet how quick the card is');
  card.through = false; card.at = 400;
  assert.ok(turns.busy());
  assert.equal(card.made.length, 1, 'the card is still at it');
  card.through = true; card.at = 410;
  assert.ok(turns.busy());
  assert.equal(card.made.length, 2, '410 ms for one: one more');
  card.at += 10; turns.busy();
  assert.equal(card.made.length, 6, '10 ms for one: four of them take 40');
  card.at += 40; turns.busy();
  assert.deepEqual(card.made, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.ok(turns.busy() === false && card.made.length === 10, 'and it is through');
});

test('under a picture that moves it makes one at a time, however quick it is', () => {
  const { gl, card, now } = slowCard(), turns = createTurns(gl, { now });
  for (const one of [...some(card, 3, { running: true }), ...some(card, 2)]) turns.add(one);
  for (const n of [1, 2, 3]) { assert.ok(turns.busy()); assert.equal(card.made.length, n); }
  turns.busy();
  assert.equal(card.made.length, 4, 'what was asked for before a picture comes after them');
});

test('they wait for as long as the page says so, though the card is free, and go on after that', () => {
  const { gl, card, now } = slowCard(), turns = createTurns(gl, { now });
  let moves = true;
  turns.holdWhile(() => moves);
  assert.deepEqual([turns.isHeld(), turns.busy()], [false, false], 'nothing waits');
  for (const one of some(card, 3)) turns.add(one);
  assert.deepEqual([turns.busy(), turns.busy(), turns.isHeld(), card.made.length], [true, true, true, 0]);
  moves = false;
  assert.deepEqual([turns.busy(), turns.isHeld(), card.made.length], [true, false, 1]);
  moves = true; card.at += 400;
  assert.deepEqual([turns.busy(), card.made.length], [true, 1], 'a hand has come between two of them');
  moves = false;
  while (turns.busy()) card.at += 400;
  assert.deepEqual(card.made, [0, 1, 2]);
});

test('a card without fences has them one after another too; one that fails is passed over; and a lost context has none', () => {
  const { gl, card } = slowCard({ fences: false }), turns = createTurns(gl);
  for (const one of some(card, 3, { running: true })) turns.add(one);
  assert.deepEqual([turns.busy(), turns.busy(), turns.busy(), turns.busy()], [true, true, false, false]);
  assert.equal(card.made.length, 3);

  turns.add({ weight: 1, draw() { throw new Error('no such target'); } });
  turns.add(some(card, 1)[0]);
  while (turns.busy());
  assert.equal(card.made.length, 4);

  assert.equal(turnsOf(gl), turnsOf(gl), 'one queue on a context, whoever asks');
  turnsOf(gl).add(some(card, 1)[0]);
  forgetTurns(gl);
  assert.equal(turnsOf(gl).busy(), false);
  assert.equal(card.made.length, 4);
});

test('a first draw goes into one pixel of a picture of its own, and leaves the card as it was, in the middle of a picture too', () => {
  const { gl, card } = slowCard(), made = { textures: 0, targets: 0 };
  const told = (name) => { const was = gl[name]; gl[name] = (...a) => { card.calls.push([name, ...a]); return was?.(...a); }; };
  for (const name of ['drawArrays', 'scissor', 'viewport', 'checkFramebufferStatus', 'texImage3D', 'drawBuffers', 'blendEquation', 'uniform1i', 'clear']) told(name);
  for (const [name, by, kind] of [['createTexture', 1, 'textures'], ['deleteTexture', -1, 'textures'], ['createFramebuffer', 1, 'targets'], ['deleteFramebuffer', -1, 'targets']]) { const was = gl[name]; gl[name] = (...a) => { made[kind] += by; return was(...a); }; }
  const on = new Set(), bound = {};
  gl.enable = (what) => on.add(what); gl.disable = (what) => on.delete(what);
  let unit = gl.TEXTURE0;
  gl.activeTexture = (u) => { unit = u; };
  gl.bindTexture = (target, tex) => { bound[unit + ' ' + target] = tex; };
  gl.bindFramebuffer = (_, fbo) => { bound.target = fbo; };
  gl.bindVertexArray = (vao) => { bound.corners = vao; };
  Object.assign(gl, { FRAMEBUFFER_BINDING: 0x8ca6, VERTEX_ARRAY_BINDING: 0x85b5, getParameter: (what) => (what === 0x8ca6 ? bound.target : what === 0x85b5 ? bound.corners : null) ?? null });

  const u = { uCube: 'cube', uStack: 'stack', uDye: 'dye' }, types = { uCube: gl.SAMPLER_CUBE, uStack: gl.SAMPLER_2D_ARRAY, uDye: gl.SAMPLER_2D };
  const half = { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT };
  drawFirst(gl, 'corners', { prog: 'p', u, types }, { into: [half, half], blend: ['ONE', 'ONE'], max: true, points: true });
  const did = (name) => card.calls.filter(([n]) => n === name).map(([, ...a]) => a);
  assert.deepEqual(did('drawArrays'), [[gl.POINTS, 0, 3]]);
  assert.deepEqual(did('scissor'), [[0, 0, 1, 1]]);
  assert.equal(did('drawBuffers')[0][0].length, 2, 'into both at once');
  assert.deepEqual(did('uniform1i'), [['cube', 1], ['stack', 2], ['cube', 0], ['stack', 0]], 'a cube and a stack are read from units of their own');
  assert.deepEqual(did('blendEquation').at(-1), [gl.FUNC_ADD]);
  assert.deepEqual([did('checkFramebufferStatus').length, did('viewport').length], [0, 0], 'nothing is asked of the card, and the engines keep their viewports');
  assert.ok(Object.values(bound).every((b) => b === null), 'nothing is left bound');
  assert.deepEqual([on.size, made.textures, made.targets], [0, 0, 0]);

  // (the chart of a sphere asks for its programs when the glow's scene is bound already: the picture went on the bare canvas in each
  //  frame that made one of its first draws, and the empty scene was laid over it)
  Object.assign(bound, { target: 'the scene', corners: 'its corners' });
  drawFirst(gl, 'corners', { prog: 'p' }, { into: half });
  assert.deepEqual([bound.target, bound.corners], ['the scene', 'its corners'], 'what was bound is bound again');

  // (where the canvas is what it draws on, its corner is emptied)
  drawFirst(gl, 'corners', { prog: 'p' }, { into: null });
  assert.deepEqual([did('drawArrays').at(-1)[0], did('clear').length, on.size, made.textures], [gl.TRIANGLES, 1, 0, 0]);
});

/** The page's timers, one step at a time. */
function steps() {
  let now = 0, id = 0;
  const waiting = new Map();
  return {
    now: () => now,
    schedule: (fn, ms = 0) => { waiting.set(++id, { fn, at: now + ms }); return id; },
    clearSchedule: (which) => waiting.delete(which),
    step() {
      const [next] = [...waiting].sort(([, a], [, b]) => a.at - b.at);
      if (!next) return false;
      waiting.delete(next[0]); now = Math.max(now, next[1].at); next[1].fn();
      return true;
    },
  };
}

for (const khr of [true, false]) {
  test(`a batch of programs is done when each has been drawn with${khr ? '' : ', also where the card does not say when one is linked'}`, async () => {
    const { gl, card } = slowCard({ khr }), clock = steps(), queue = createShaderCompileManager(clock);
    let results = null;
    const ways = [2, 0, 1], drawn = [];
    queue.compileBatchAsync(gl, [['v', 'a'], ['v', 'b'], ['v', 'c']], {
      finalizeSliceMs: 6, onDone(all) { results = all; },
      firstDraws: (idx, made) => Array.from({ length: ways[idx] }, (_, i) => ({ weight: 1, draw() { assert.ok(made.prog); drawn.push(idx + '.' + i); card.through = false; } })),
    });
    for (let n = 0; n < 40 && !drawn.length; n++) clock.step();
    const links = card.links;
    assert.deepEqual(drawn, ['0.0']);
    for (let n = 0; n < 10; n++) clock.step();
    assert.deepEqual([drawn.length, card.links, results], [1, links, null], 'while the card is at one, it is asked nothing');
    // (as the page's own clock goes on, the card is through with it by the next look)
    for (let n = 0; n < 60 && !results; n++) { card.through = true; clock.step(); }
    assert.deepEqual([...drawn].sort(), ['0.0', '0.1', '2.0']);
    assert.ok(results?.length === 3 && results.every((made) => made?.prog));
    assert.deepEqual([queue.getState().done, queue.getState().active], [3, false]);
  });
}

test('a batch that is let go draws with nothing more', () => {
  const { gl, card } = slowCard(), clock = steps(), queue = createShaderCompileManager(clock);
  const drawn = [];
  const job = queue.compileBatchAsync(gl, [['v', 'a'], ['v', 'b']], { firstDraws: (idx) => [{ weight: 1, running: true, draw() { drawn.push(idx); card.through = false; } }] });
  for (let n = 0; n < 40 && !drawn.length; n++) clock.step();
  job.cancel();
  card.through = true;
  while (turnsOf(gl).busy());
  assert.deepEqual(drawn, [0]);
});

// (On a phone the window of finer ink of a curved surface has another size in the half-plane, and is made anew as the chart changes: 24 Dec 2026.)
test('nor does a window of finer ink that is let go', () => {
  const { gl, card } = slowCard(), drawn = [], deleted = new Set(), kind = { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR };
  gl.deleteProgram = (prog) => { deleted.add(prog); };
  const rt = createZoomRuntime(gl, {
    label: 'window', coreFsList: ['a', 'b', 'c'], getSplatFsList: () => [], staggered: true, onAssignCore() {}, onAssignSplat() {}, onSplatReady: () => true,
    firstDraws: (_, { prog }) => [{ weight: 1, running: true, draw() { drawn.push(deleted.has(prog) ? 'with one that is deleted' : 'first'); card.through = false; } }],
    simRes: 8, dyeRes: 8, velFmt: kind, dyeFmt: kind, scalarFmt: kind, multiscale: false,
  });
  for (let n = 0; n < 40 && !drawn.length; n++) rt.warmStep(1, true);
  assert.deepEqual(drawn, ['first'], 'the other two wait for the card');
  rt.dispose();
  for (let n = 0; n < 9; n++) { card.through = true; turnsOf(gl).busy(); }
  assert.deepEqual([drawn, deleted.size], [['first'], 3]);
});
