// What a frame asks of the browser is counted to the last call (tools/lib/frame-count.mjs), on the ruler's clock (tools/perf/stepped-cost.mjs). A gate can be held to such numbers, for a load on the machine moves none of them. The class:
// every way that work of the page's comes to be run in a frame (the hand's event, a timer, the browser's frame, a task of the scheduler's, a channel's message, a promise), and every number that is told. A thousand calls, and 0, 2 and 6 ms,
// are planted in each and found there, in their own frame and in no other. The page itself is asked in a browser: tools/check/meters/what-a-frame-asks-for-is-counted-to-the-last-call.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Session } from 'node:inspector/promises';
import vm from 'node:vm';
import { countingPage, linesRun, mapOf, OF_THE_WHOLE, UNITS } from '../tools/lib/frame-count.mjs';
import { virtualClockInitScript } from '../tools/perf/stepped-cost.mjs';

const PAGE = 'http://page.test/', COUNTED = { skipGpuSync: true };       // (the ruler waits for the card at a frame's end, by calls of its own)
/** A page with next to nothing in it, on the ruler's clock, with a card and a canvas that do nothing: its realm, the clock, the counters, and `burn(ms)`, which takes so much of the machine's time. */
function world() {
  let wall = 0;
  const tasks = [], port = () => ({ onmessage: null, postMessage(data) { tasks.push(() => this.peer.onmessage?.({ data })); } });
  function Channel() { const a = port(), b = port(); a.peer = b; b.peer = a; return { port1: a, port2: b }; }
  const page = vm.createContext({ console, setImmediate, performance: { now: () => wall }, setTimeout: (f) => { setImmediate(f); return 0; }, clearTimeout() {}, setInterval() {}, clearInterval() {}, location: { origin: PAGE.slice(0, -1) }, MessageChannel: Channel, scheduler: { postTask: (f) => new Promise((ok, no) => { tasks.push(() => { try { ok(f()); } catch (e) { no(e); } }); }) } });
  vm.runInContext(`var window = this;
    window.WebGL2RenderingContext = class { constructor(canvas) { this.canvas = canvas; } getParameter() { return null; } getAttachedShaders() { return []; } isContextLost() { return false; } getExtension() { return { COMPLETION_STATUS_KHR: 0x91b1 }; } getProgramParameter() { return true; } };
    for (const m of ['viewport', 'scissor', 'enable', 'disable', 'useProgram', 'linkProgram', 'deleteProgram', 'drawArrays', 'drawElements', 'drawArraysInstanced', 'uniform1f', 'uniform4fv', 'uniformMatrix3fv', 'bufferData', 'bufferSubData', 'texStorage2D', 'texImage2D', 'texSubImage2D', 'generateMipmap', 'blitFramebuffer', 'readPixels', 'finish', 'fenceSync']) WebGL2RenderingContext.prototype[m] = function () {};
    Object.assign(WebGL2RenderingContext.prototype, { TRIANGLES: 4, SCISSOR_TEST: 3089, TEXTURE_2D: 3553, RGBA8: 32856, RGBA16F: 34842, R8: 33321, VIEWPORT: 2978, ACTIVE_TEXTURE: 34016, TEXTURE_BINDING_2D: 32873, MAX_TEXTURE_SIZE: 3379 });
    window.CanvasRenderingContext2D = class { constructor(canvas) { this.canvas = canvas; } fill() {} lineTo() {} fillRect() {} getImageData() {} getTransform() { return { a: 2, b: 0, c: 0, d: 2 }; } };
    window.HTMLCanvasElement = class { constructor(id) { this.id = id; this.w = 300; this.h = 150; } get width() { return this.w; } set width(v) { this.w = v; } get height() { return this.h; } set height(v) { this.h = v; } getContext(kind) { return kind === '2d' ? new CanvasRenderingContext2D(this) : new WebGL2RenderingContext(this); } toDataURL() {} toBlob() {} };`, page);
  Object.assign(page, { tasks, burn: (ms) => { wall += ms; } });
  vm.runInContext(`(${virtualClockInitScript})({ quietWarnings: true, document: null, onDrainTick: () => { const t = tasks.shift(); if (!t) return false; t(); return true; } });\n(${countingPage})();`, page);
  // (what is planted is the page's own: it has the page's address)
  const plant = (text) => vm.runInContext(text, page, { filename: PAGE });
  plant(`const pane = new HTMLCanvasElement('pane'), gl = pane.getContext('webgl2'), over = new HTMLCanvasElement('over').getContext('2d');`);
  return { page, plant, clock: page.__w, count: page.__count };
}

/** Each way that work comes to be run in a frame: what the hand's event of the frame does, with `work()` in it. */
const STAGES = {
  'the hand\'s event': 'work()',
  'a promise': 'Promise.resolve().then(work)',
  'a timer': 'setTimeout(work, 5)',
  'the browser\'s frame': 'requestAnimationFrame(work)',
  'a task of the scheduler\'s': 'scheduler.postTask(work)',
  'a channel\'s message': '{ const ch = new MessageChannel(); ch.port1.onmessage = work; ch.port2.postMessage(0); }',
  'a task that a frame leaves': 'requestAnimationFrame(() => scheduler.postTask(() => { const ch = new MessageChannel(); ch.port1.onmessage = work; ch.port2.postMessage(0); }))',
};

test('a thousand calls that are planted in any stage of a frame are counted, all of them, in that frame and in no other', async () => {
  for (const [stage, way] of Object.entries(STAGES)) {
    const { plant, clock, count } = world(), of = [];
    plant('var n = 0, work = () => { for (let i = 0; i < n; i++) { gl.uniform1f(null, i); over.lineTo(i, i); } gl.viewport(0, 0, 100, 50); if (n) gl.drawArrays(4, 0, 3); }');
    for (const n of [0, 1000, 0]) { plant(`n = ${n}`); count.open(true); await clock.frame(plant(`() => { ${way}; }`), COUNTED); count.beat(); of.push(count.shut().of); }
    assert.deepEqual(of.map((o) => o.paint[0]), [0, 1000, 0], stage);
    assert.deepEqual(of.map((o) => o.calls[0]), [1, 1002, 1], `${stage}: and those of the card, with the one that sets the viewport and the draw`);
    assert.deepEqual(of.map((o) => o.px[0]), [0, 5000, 0], stage);
  }
});

test('a time of 0, 2 and 6 ms that is planted in any stage is found in its frame to the last digit, and what waits between two tasks is none of it', async () => {
  for (const [stage, way] of Object.entries(STAGES)) {
    // (what a promise of the hand's event does the ruler does not time: it runs after the event is over. It is counted, above)
    if (stage === 'a promise') continue;
    const { plant, clock } = world(), took = [];
    plant('var ms = 0, work = () => burn(ms);');
    for (const ms of [0, 2, 6, 0]) { plant(`ms = ${ms}`); const [sync, task] = await clock.frame(plant(`() => { burn(1); ${way}; }`)); took.push(sync + task); }
    assert.deepEqual(took, [1, 3, 7, 1], stage);
  }
});

test('each number is what it says: pixels within the scissors, corners, bytes, programs, what is asked and waited for, and by whom', async () => {
  const { plant, clock, count } = world();
  const asked = async (text) => { count.open(true); await clock.frame(plant(`() => { (function draws() { ${text} })(); }`), COUNTED); count.beat(); const { of, who } = count.shut(); return { of: Object.fromEntries(Object.entries(of).filter(([, [n]]) => n).map(([k, [n]]) => [k, n])), who }; };
  assert.deepEqual(Object.keys((await asked('')).of), []);
  assert.deepEqual(Object.keys(count.shut().of), Object.keys(UNITS), 'the page has the units in the tool\'s order');
  assert.deepEqual((await asked('gl.viewport(0, 0, 400, 300); gl.enable(gl.SCISSOR_TEST); gl.scissor(100, 100, 1000, 100); gl.drawArrays(4, 0, 3); gl.disable(gl.SCISSOR_TEST); gl.drawArrays(4, 0, 3);')).of, { passes: 2, px: 300 * 100 + 400 * 300, corners: 6, calls: 6 });
  assert.deepEqual((await asked('gl.drawArraysInstanced(4, 0, 6, 50); gl.drawElements(4, 90, 0, 0);')).of, { passes: 2, corners: 390, calls: 2 }, 'a mesh has corners. How many pixels it covers is asked of a real card');
  assert.deepEqual((await asked('gl.uniform4fv(null, new Float32Array(80)); gl.uniformMatrix3fv(null, false, new Float32Array(9)); gl.bufferSubData(1, 0, new Float32Array(100), 10, 5);')).of, { calls: 3, sent: 4 * 89 + 20 });
  assert.deepEqual((await asked('gl.bufferData(1, 1000, 2); gl.bufferData(1, new Uint8Array(24), 2); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, 64, 32); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 10, 10, 0, 0, 0, new Uint8Array(100));')).of, { calls: 4, sent: 124, allotted: 1000 + 24 + 64 * 32 * 8 + 100 });
  assert.deepEqual((await asked('gl.linkProgram({}); gl.finish(); gl.readPixels(0, 0, 1, 1, 1, 1, new Uint8Array(4)); gl.readPixels(0, 0, 1, 1, 1, 1, 0); over.getImageData(0, 0, 1, 1); pane.toDataURL();')).of, { calls: 4, paint: 1, waits: 4, programs: 1 }, 'a picture that is read into a buffer of the card\'s waits for nothing; and what the clock asks of a program is none of the page\'s');
  assert.deepEqual((await asked('for (const k of [gl.ACTIVE_TEXTURE, gl.TEXTURE_BINDING_2D, gl.MAX_TEXTURE_SIZE]) gl.getParameter(k); gl.getParameter(gl.VIEWPORT);')).of, { calls: 4, waits: 1 }, 'what is bound the browser knows by itself');
  assert.deepEqual((await asked('gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 90, 10); gl.blitFramebuffer(0, 0, 10, 10, 5, 5, 25, 35, 1, 1); gl.generateMipmap(gl.TEXTURE_2D);')).of, { calls: 3, allotted: 3600, passes: 1, px: 20 * 30 + 900 / 3 }, 'what is copied, and what is made smaller, is shaded too');
  assert.deepEqual((await asked('over.fillRect(0, 0, 20, 10); over.fillRect(0, 0, 1e4, 1e4);')).of, { px: 800 + 300 * 150, paint: 2 }, 'in the canvas\'s own pixels, and no more than it has');
  assert.deepEqual((await asked('pane.width = 600; pane.width = 600; pane.height = 100;')).of, { allotted: 4 * (600 * 150 + 600 * 100) }, 'a canvas that is given the size that it has stands');
  const { who } = await asked('gl.viewport(0, 0, 10, 10); gl.drawArrays(4, 0, 3); for (let i = 0; i < 128; i++) over.fill();');
  assert.deepEqual(Array.from(who, (w) => [w.on, w.at.split('@')[0], w.passes ?? 0, w.paint ?? 0]).sort(), [['#over', 'draws', 0, 128], ['#pane', 'draws', 1, 0]], 'by the canvas and the function');
});

test('a frame\'s mean and its most, over several; and the whole of what is made', async () => {
  const { plant, clock, count } = world();
  plant('var n = 0, work = () => { n++; for (let i = 0; i < n; i++) over.fill(); if (n === 2) gl.linkProgram({}); }');
  count.open(); for (let i = 0; i < 4; i++) { await clock.frame(plant('work'), COUNTED); count.beat(); }
  const { beats, of } = count.shut();
  assert.equal(beats, 4); assert.deepEqual([...of.paint], [2.5, 4]); assert.deepEqual([...of.programs], [1, 1]); assert.deepEqual(OF_THE_WHOLE.map((k) => typeof UNITS[k]), ['string', 'string']);
  await clock.frame(plant('work'), COUNTED); count.open(); count.beat();
  assert.deepEqual([...count.shut().of.paint], [0, 0], 'what is asked while nobody counts is not told');
  count.open(); await clock.frame(plant('work'), COUNTED); count.shut(); count.open(); count.beat();
  assert.deepEqual([...count.shut().of.paint], [0, 0], 'nor what a frame that was never over has asked');
});

test('the lines of script that are run are V8\'s own count, block by block: a loop\'s body as often as it is run, and by the file that it is in', async () => {
  const script = `(() => {
  // src/two.js
  function lays(n) { let s = 0; for (let i = 0; i < n; i++) { s += Math.sqrt(i) * 2 + 1; } return s; }

  // src/sub/one.js
  var outer = function walks(n) { const each = (i) => { return i % 2 ? lays(3) : 0; }; for (let i = 0; i < n; i++) each(i); };
  globalThis.walks = outer; globalThis.lays = lays;
})();`, html = `<!doctype html><script>var a = 1;</script>\n<script type="x">${script}</script>`, map = mapOf(html), begins = new Map(), page = vm.createContext({}), s = new Session();
  s.connect();
  try {
    await s.post('Profiler.enable'); await s.post('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
    vm.runInContext(script, page, { filename: PAGE });
    const lines = async (text) => { vm.runInContext(text, page, { filename: 'the tool' }); return linesRun((await s.post('Profiler.takePreciseCoverage')).result, map, PAGE, begins); };
    await lines('0');
    const signs = (text) => text.replace(/\s/g, '').length / 30, body = signs('{ s += Math.sqrt(i) * 2 + 1; }'), near = (is, want, what) => assert.ok(Math.abs(is - want) < 1e-9, `${what}: ${is}, not ${want}`);
    const none = await lines('lays(0)'), some = await lines('lays(1000)');
    near(some.lines - none.lines, 1000 * body, 'a thousand times round');
    assert.deepEqual(Object.keys(some.by), ['src/two.js lays']);
    const both = await lines('walks(10)');
    near(both.by['src/two.js lays'], 5 * (none.lines + 3 * body), 'five times, with three rounds each');
    near(both.by['src/sub/one.js each'], 10 * signs('(i) => { return i % 2 ? lays(3) : 0; }') - 5 * signs(': 0') - 5 * signs('? lays(3) '), 'a function in another is its own, and of a choice only the way that was taken');
    assert.equal((await lines('0')).lines, 0);
  } finally { s.disconnect(); }
  assert.deepEqual(map.ofCaller('sqrt@1 lays@4 walks@7'), { file: 'src/two.js', name: 'lays' });
  assert.equal(map.named, true); assert.equal(mapOf('<script>var a</script>').named, false);
});

test('who asked is the painter, and not the small thing that it drew through', () => {
  const map = mapOf('<script>\n  // src/gl-utils.js\n  a;\n  // src/deep/disc.js\n  b;\n  c;\n</script>');
  assert.deepEqual(map.ofCaller('drawFullscreen@3 <anonymous>@5 paint@6'), { file: 'src/deep/disc.js', name: 'paint' });
  assert.deepEqual(map.ofCaller('compile@2 drawFullscreen@3'), { file: 'src/gl-utils.js', name: 'drawFullscreen' }, 'where all are such, the one that began it');
  assert.deepEqual(map.ofCaller(''), { file: '', name: '' });
});
