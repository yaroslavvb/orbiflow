// programs-ahead.test.js: a painter's programs are made between the pictures, and a picture that asks for them is answered at once (src/programs-ahead.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { painterAhead, programsAhead } from '../src/programs-ahead.js';
import { createShaderCompileManager } from '../src/shader-compile.js';
import { firstBusy } from '../src/shader-progress-ui.js';
import { createMockGl, GL_ENUMS } from './_gl-mock.js';

const DONE = 0x91B1;
const SPECS = [['vertex 1', 'fragment 1'], ['vertex 2', 'fragment 2']];

/** A page with a card in it: its turns between pictures (`turn` runs the next of them), its timers, and what was asked of the card before it was done. */
function page({ parallel = true, refuses = '' } = {}) {
  const between = new Map(), timers = [], calls = { links: 0, early: [], polls: 0 };
  const card = createMockGl({
    ext: 'parallel', parallel, completion: true,
    own: (gl) => {
      const { linkProgram, getProgramParameter } = gl;
      let done = !parallel;
      return {
        canvas: Object.assign(new EventTarget(), {}), isContextLost: () => false,
        linkProgram: (p) => { calls.links++; linkProgram(p); },
        getProgramParameter: (p, what) => {
          if (what === DONE) { calls.polls++; return (done = card.done || done); }
          if (!done) calls.early.push(what);
          return what === GL_ENUMS.LINK_STATUS ? !(refuses && p.src.includes(refuses)) : getProgramParameter(p, what);
        },
        getUniformLocation: (p, name) => { if (!done) calls.early.push(name); return { p, name }; },
        attachShader: (p, s) => { p.src = (p.src || '') + s.src; },
      };
    },
  });
  const compiler = createShaderCompileManager({ schedule: (fn) => { timers.push(fn); return timers.length; }, clearSchedule: () => {}, now: () => 0 });
  const turn = () => {
    const [key, fn] = between.entries().next().value || [];
    if (fn) { between.delete(key); if (fn() === true && !between.has(key)) between.set(key, fn); return true; }   // (as loop.js, later: true comes again)
    const t = timers.shift();
    if (t) t();
    return !!t;
  };
  return {
    gl: card.gl, calls, compiler, with: { compiler, later: (key, fn) => { between.set(key, fn); } }, turn,
    /** The card is through with all it was given. */
    linked() { card.done = true; },
    rest(most = 40) { while (most-- > 0 && turn()); return most; },
  };
}
const quietly = (t) => { const said = []; t.mock.method(console, 'warn', (...a) => { said.push(a.join(' ')); }); return said; };

test('who asks is answered at once: nothing is linked in its turn, and nothing asked of the card before it says that it is done', () => {
  const p = page(), made = [];
  let opened = 0, told = 0;
  const ahead = programsAhead({ context: () => { opened++; return p.gl; }, specs: SPECS, furnish: (programs) => [() => made.push(programs.length)] }, p.with);
  for (let picture = 0; picture < 5; picture++) assert.equal(ahead.ask(() => { told++; }), null);
  assert.deepEqual([opened, p.calls.links, p.compiler.getState().active], [0, 0, true], 'five pictures: no context, no program, and the page knows that something is being made');
  p.rest(12);
  assert.deepEqual([opened, p.calls.links, p.calls.early, made], [1, 2, [], []], 'made once, between pictures, and waited for by the question that does not wait');
  assert.ok(p.calls.polls > 1); assert.equal(ahead.ask(), null, 'and still nothing to draw with');
  p.linked(); p.rest();
  assert.deepEqual([made, told > 0, p.calls.early, p.compiler.getState().active], [[2], true, [], false]);
  const programs = ahead.ask(() => { told = -1; });
  assert.deepEqual([programs.length, p.calls.links, ahead.ask() === programs, told > 0], [2, 2, true, true], 'the same programs from then on, and nobody is told of what he is given');
});

test('one step to a turn, sent in that turn, and one that answers true comes again', () => {
  const p = page(), ran = [];
  p.linked();
  p.gl.flush = () => { ran.push('!'); };                 // (what a step has the card do is sent in its own turn: a hidden canvas sends nothing before its first picture)
  let more = 2;
  const ahead = programsAhead({ context: () => p.gl, specs: SPECS, furnish: () => [() => { ran.push('a'); }, () => { ran.push('b'); return more-- > 0; }, () => { ran.push('c'); }] }, p.with);
  ahead.ask();
  const each = [];
  while (p.turn()) { if (ran.length) each.push(ran.splice(0).join('')); }
  assert.deepEqual(each, ['a!', 'b!', 'b!', 'b!', 'c!']);
  assert.ok(ahead.ask());
});

test('and in the page\'s own queue: a task to each step, so that a picture can come between two of them', async () => {
  const { shaderCompile } = await import('../src/shader-compile.js');
  const card = createMockGl({ own: () => ({ canvas: new EventTarget(), isContextLost: () => false }) }), tasks = [];
  let task = null;
  const step = (what) => () => { if (!task) { tasks.push(task = []); queueMicrotask(() => { task = null; }); } task.push(what); };
  programsAhead({ context: () => card.gl, specs: SPECS, furnish: () => ['a', 'b', 'c'].map(step) }).ask();
  await shaderCompile.whenIdle();
  assert.deepEqual(tasks, [['a'], ['b'], ['c']]);
});

test('pictures that each take longer than the screen\'s beat leave the queue no turn: after a while the steps have turns of their own', (t) => {
  const p = page(), ran = [], steps = () => [() => { ran.push('a'); }, () => { ran.push('b'); }];
  p.linked();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const starved = programsAhead({ context: () => p.gl, specs: SPECS, furnish: steps }, { ...p.with, later: () => {} });
  starved.ask(); t.mock.timers.tick(100); assert.equal(p.calls.links, 0, 'a tenth of a second is waited: the queue has the better turns');
  t.mock.timers.tick(100); p.rest(); assert.equal(p.calls.links, 2);
  t.mock.timers.tick(200); assert.deepEqual([ran.join(''), starved.ask()?.length], ['ab', 2]);
  const served = programsAhead({ context: () => p.gl, specs: SPECS, furnish: steps }, p.with);
  served.ask(); p.rest(); assert.deepEqual([ran.join(''), served.ask()?.length], ['abab', 2]);
  t.mock.timers.tick(1000); assert.equal(ran.join(''), 'abab', 'and where it gives them turns, nothing is done twice');
});

test('refused by the card, no context, or a step that throws: false, said once, and not tried again at every picture', (t) => {
  const said = quietly(t);
  const refused = page({ refuses: 'fragment 2' }), none = page(), threw = page();
  for (const [p, o] of [[refused, { context: () => refused.gl }], [none, { context: () => null }], [threw, { context: () => threw.gl, furnish: () => [() => { throw new Error('no such format'); }] }]]) {
    p.linked();
    const ahead = programsAhead({ specs: SPECS, ...o }, p.with);
    assert.equal(ahead.ask(), null);
    p.rest();
    const links = p.calls.links;
    assert.deepEqual([ahead.ask(), ahead.ask(), p.rest(), p.calls.links, p.compiler.getState().active], [false, false, 39, links, false]);
  }
  assert.equal(said.length, 2, 'a card without a context is no fault'); assert.match(said[1], /no such format/);
});

test('a browser without the extension polls nothing: a program to a turn, and an end', () => {
  const p = page({ parallel: false });
  const ahead = programsAhead({ context: () => p.gl, specs: SPECS }, p.with);
  assert.deepEqual([ahead.ask(), p.calls.links], [null, 0]);
  assert.ok(p.rest() > 25, 'it ends by itself');
  assert.deepEqual([p.calls.links, p.calls.polls, ahead.ask().length, p.compiler.getState().active], [2, 0, 2, false]);
});

test('the context lost: what was half made is let go, and the next to ask begins anew', () => {
  const p = page();
  let told = 0;
  const ahead = programsAhead({ context: () => p.gl, specs: SPECS }, p.with);
  ahead.ask(() => { told++; }); p.rest(6);
  ahead.forget();
  assert.equal(p.compiler.getState().jobs.filter((j) => j.total === 1).length, 0, 'nobody waits for it any more');
  assert.equal(ahead.ask(() => { told += 100; }), null);
  p.linked(); p.rest();
  assert.deepEqual([ahead.ask().length, told, p.compiler.getState().active], [2, 100, false]);
});

test('one painter to a context, for all who paint there; gone with it, and they are told', async () => {
  const { shaderCompile } = await import('../src/shader-compile.js');
  const card = createMockGl({ own: () => ({ canvas: new EventTarget(), isContextLost: () => false }) }), order = [];
  const painter = painterAhead({ specs: SPECS, before: () => { order.push('before'); }, make: (gl, programs) => { order.push('make'); return { programs }; }, rehearse: ['rehearse', 'again'].map((what) => () => { order.push(what); }) });
  let a = 0, b = 0;
  assert.equal(painter(null), false);
  assert.deepEqual([painter(card.gl, () => { a++; }), painter(card.gl, () => { b++; })], [null, null]);
  await shaderCompile.whenIdle();
  const it = painter(card.gl);
  assert.deepEqual([it.programs.length, painter(card.gl) === it, order, a, b, card.events.programsCompiled], [2, true, ['before', 'make', 'rehearse', 'again'], 1, 1, 2]);
  card.gl.canvas.dispatchEvent(new Event('webglcontextlost'));
  assert.deepEqual([a, b, painter(card.gl)], [2, 2, null]);
  await shaderCompile.whenIdle();
  assert.notEqual(painter(card.gl), it);
});

test('what is made ahead of any picture shows no progress bar, and does not count in one that shows', () => {
  const p = page(), bar = firstBusy(p.compiler), ahead = programsAhead({ context: () => p.gl, specs: SPECS }, p.with);
  ahead.ask(); p.rest(5);
  assert.deepEqual([p.compiler.getState().active, bar.getState().active], [true, false]);
  const loud = p.compiler.beginTask('Compiling fluid shaders', 4);
  loud.advance(1);
  assert.deepEqual([bar.getState().active, bar.getState().done, bar.getState().total, bar.getState().label], [true, 1, 4, 'Compiling fluid shaders']);
  loud.finish();
  assert.deepEqual([p.compiler.getState().active, bar.getState().active], [true, false]);
  p.linked(); p.rest();
  assert.equal(p.compiler.getState().active, false);
});
