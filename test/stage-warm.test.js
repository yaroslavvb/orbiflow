// The Surface's stage as it is made (src/gl3.js, "what the stage is made of, and when"), on a graphics card of the test's own
// that says what it was asked, and when.
//
// His ask of Wed 23 Dec 2026: "drops in frames, hitches". The page made the stage ready in one turn, 0.6 s into an opening: eight
// programs begun, and behind them the canvas given its size, which asks, and waits for all of them; and the program of a print was
// asked for in the draw, linked or not. What is held here: while a program is being linked, or the card's process is behind with
// what others sent there, the card is asked nothing but whether it is through; and a figure that wears a print is not seen without
// it while the print's program is being made.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createStage3 } from '../src/gl3.js';
import { createMotionPacer } from '../src/vendor/motion/motion-60hz.js';
import { shaderCompile } from '../src/shader-compile.js';
import { makeModel } from '../src/model.js';
import { parseSignature } from '../src/signature.js';
import { skinPrint } from '../src/skin-print.js';
import { modelPose, posedAs } from '../src/gl3-model.js';

const COMPLETION = 0x91B1;
/**
 * A context whose programs are linked once they have been asked three times whether they are, and whose card's process is
 * `card.behind` looks from the last fence. `waits`: whatever else was asked while one was not, or while that process was behind;
 * `early`: the programs that were finished before they were linked; `beside`: how many were begun when each mesh was handed over;
 * `ways`: each draw onto the canvas, by its program, the slots of its corners, whether it is laid over what is there, and whether it has colour;
 * `gone`: what was used after a loss of the context (card.life) that had been made before it. `card.reset`: it is being reset,
 * and tells of no program that it linked; the page hears of the loss later.
 */
function makeGl(canvas, { parallel = true } = {}) {
  const names = new Map(), given = new Set(), log = [], waits = [], early = [], begun = [], beside = [], ways = [], asked = new Map(), gone = [], card = { behind: 0, life: 1, lost: false, reset: false };
  const linked = (p) => !parallel || asked.get(p) >= 3, busy = () => begun.some((p) => !linked(p));
  let using = null, onto = null, corners = null, laid = false, colour = true;
  const ask = (what) => { log.push(what); if (busy() || card.behind) waits.push(what); };
  const draw = () => { if (!onto) { log.push('drawn by ' + using.id); ways.push(`${using.id}: ${[...corners?.slots ?? []].sort()}${laid ? ', laid over' : ''}${colour ? '' : ', with no colour'}`); } };
  const use = (x) => { if (x && x.life !== card.life) gone.push(x.make || 'Program'); return x; };
  const own = {
    canvas, log, waits, early, begun, beside, ways, ask, card, gone,
    isContextLost: () => card.lost,
    createShader: (type) => ({ type }), shaderSource: (s, src) => { s.src = src; }, attachShader: (p, s) => { (p.shaders ??= []).push(s); },
    createProgram: () => ({ id: begun.length + 1, life: card.life }),
    linkProgram: (p) => { begun.push(p); log.push('begun'); },
    getProgramParameter: (p, what) => {
      if (what === COMPLETION) { asked.set(p, (asked.get(p) || 0) + 1); return linked(p); }
      if (what === gl.LINK_STATUS) { ask('finished'); if (!linked(p)) early.push(p.id); return !card.reset; }
      return 0;
    },
    // (the browser knows these two answers by itself, and an extension that it has given before)
    getExtension: (name) => {
      if (name === 'KHR_parallel_shader_compile') return parallel ? { COMPLETION_STATUS_KHR: COMPLETION } : null;
      if (!given.has(name)) { given.add(name); ask(name); }
      return { MAX_TEXTURE_MAX_ANISOTROPY_EXT: 'slant', TEXTURE_MAX_ANISOTROPY_EXT: 'read so' };
    },
    getParameter: (what) => { if (what === gl.MAX_SAMPLES || what === gl.MAX_TEXTURE_SIZE) return what === gl.MAX_SAMPLES ? 4 : 4096; ask('parameter'); return what === 'slant' ? 16 : 'Apple GPU'; },
    checkFramebufferStatus: () => { ask('framebuffer'); return gl.FRAMEBUFFER_COMPLETE; },
    getError: () => { ask('error'); return 0; },
    fenceSync: () => ({}), clientWaitSync: () => { if (!card.behind) return gl.ALREADY_SIGNALED; card.behind--; return gl.TIMEOUT_EXPIRED; },
    bufferData: () => { beside.push(begun.length); },
    useProgram: (p) => { using = use(p); },
    bindFramebuffer: (_, f) => { onto = use(f); }, bindBuffer: (_, b) => { use(b); }, bindTexture: (_, x) => { use(x); },
    bindVertexArray: (v) => { corners = use(v); },
    enableVertexAttribArray: (i) => { (corners.slots ??= new Set()).add(i); }, disableVertexAttribArray: (i) => { corners.slots.delete(i); },
    enable: (what) => { if (what === gl.BLEND) laid = true; }, disable: (what) => { if (what === gl.BLEND) laid = false; }, colorMask: (r) => { colour = r; },
    drawElements: draw, drawArrays: draw, drawArraysInstanced: draw, drawElementsInstanced: draw,
  };
  for (const make of ['VertexArray', 'Buffer', 'Texture', 'Framebuffer', 'Renderbuffer']) own['create' + make] = () => ({ make, life: card.life });
  const gl = new Proxy(own, { get(t, k) { if (k in t) return t[k]; if (!/^[A-Z0-9_]+$/.test(String(k))) return () => null; if (!names.has(k)) names.set(k, 0x10000 + names.size); return names.get(k); } });
  return gl;
}

/** A stage in a page as small as can be, which draws the figure when it is told that programs have come (page-stage.js). */
function openStage(t, glOpts) {
  const before = { HTMLCanvasElement: globalThis.HTMLCanvasElement, window: globalThis.window };
  class Canvas {
    #size = { width: 680, height: 640 };
    get width() { return this.#size.width; } set width(v) { this.#size.width = v; gl.ask('canvas'); }
    get height() { return this.#size.height; } set height(v) { this.#size.height = v; gl.ask('canvas'); }
    style = {}; parentElement = null;
    heard = {}; addEventListener(what, f) { (this.heard[what] ??= []).push(f); } setAttribute() {}
    getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 600 }; }
    getContext() { return gl; }
  }
  globalThis.HTMLCanvasElement = Canvas;
  globalThis.window = { devicePixelRatio: 2, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) };
  t.after(() => Object.assign(globalThis, before));
  const canvas = new Canvas(), gl = makeGl(canvas, glOpts);
  const stage = createStage3(canvas, { appendChild() {}, style: {} }, {
    pacer: createMotionPacer(), loop: { request() {} }, onShadersReady: () => stage.render(at += 16),
  });
  let at = 1000;
  /** The browser takes the context away, or gives it back. Tells whether the page asked for it. */
  const lose = (lost) => {
    let asked = false;
    if (!lost) gl.card.life++;
    gl.card.lost = lost;
    for (const f of canvas.heard[lost ? 'webglcontextlost' : 'webglcontextrestored'] || []) f({ preventDefault() { asked = true; } });
    return asked;
  };
  return { stage, gl, lose };
}
const settled = async () => { do await new Promise((r) => setTimeout(r, 20)); while (shaderCompile.getState().active); };

test('the stage is made a little at a time, and the card is asked nothing while a program is being linked or its process is behind', (t) => {
  const { stage, gl } = openStage(t), opened = gl.log.length;
  let turns = 0;
  for (let at = opened, more = true; more && turns < 200; turns++, at = gl.log.length) {
    if (turns === 0 || turns === 9 || turns === 30) gl.card.behind = 5;   // (the pattern's own pictures are being got ready)
    more = stage.warm(true);
    const now = gl.log.slice(at).filter((x) => x === 'begun' || x === 'finished');
    assert.ok(now.length <= 1, `turn ${turns} begins one program, or finishes one: ${now}`);
  }
  assert.ok(turns < 200, 'and it comes to an end');
  assert.equal(gl.begun.length, 11, 'the figure, its shutter, the print it may wear with the edges of its open tile and the copies of it that wear none, and the rule a torus may');
  assert.equal(gl.log.filter((x) => x === 'finished').length, 11);
  assert.deepEqual([gl.waits, gl.early], [[], []]);
  const size = (p) => p.shaders.reduce((n, { src }) => n + src.length, 0), sizes = gl.begun.map(size);
  assert.ok(Math.min(sizes[0], sizes[8]) > Math.max(...sizes.slice(1, 8), ...sizes.slice(9)), `the large one that a torus wears is begun first, and last the one that it does not, with its edges: ${sizes}`);
  assert.equal(Math.min(...gl.beside), 11, 'before the meshes, all of them: they are linked beside that');
  assert.deepEqual([...new Set(gl.log.slice(opened))], ['framebuffer', 'begun', 'finished'], 'what else there is to ask was asked as the page was made; the canvas has its size when a figure is drawn, and not the one it stands at now');
});

test('where its pane has another size, the picture that stands keeps its shape until the next one is drawn for it', (t) => {
  let told = null;
  globalThis.ResizeObserver = class { constructor(tell) { told = tell; } observe() {} };
  t.after(() => { delete globalThis.ResizeObserver; });
  const { stage, gl: { canvas } } = openStage(t), stands = () => [canvas.width, canvas.height, canvas.style.objectFit || ''];
  stage.rect();
  assert.deepEqual(stands(), [1600, 1200, '']);
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 300 });
  told();   // (the browser tells of it after the layout and before it paints: this frame has the old picture yet)
  assert.deepEqual(stands(), [1600, 1200, 'contain'], 'it is not drawn out to the new pane');
  stage.rect();
  assert.deepEqual(stands(), [1600, 600, ''], 'and at rest nothing is said of it: the picture has the size of its pane');
});

test('where the browser cannot say whether a program is linked, none is asked for before a figure is to be seen', async (t) => {
  const { stage, gl } = openStage(t, { parallel: false });
  let turns = 0; while ((stage.warm(true) || stage.firstDraw(true)) && turns < 200) turns++;
  assert.equal(gl.begun.length, 11);
  assert.ok(!gl.log.includes('finished') && !gl.ways.length, 'nor drawn with');
  stage.setPose(modelPose('torus')); stage.render(900);
  await settled();
  assert.equal(gl.log.filter((x) => x === 'finished').length, 7);
});

test('where no picture is due each program has its first draw ahead, one in a turn, and a figure finds all of it built', (t) => {
  const figures = {
    'the print of its own shape': [posedAs('sheet', [0, 0, 0], 1), (stage) => stage.setTorusUnfold({ shape: sheet, t: 0.5, tile: 0, zoom: 1 })],
    'the same, worn as a rule': [posedAs('sheet', [0, 0, 0], 1), (stage) => { stage.setTorusUnfold({ shape: sheet, t: 0.5, tile: 0, zoom: 1 }); stage.setSkin(skinPrint(makeModel(parseSignature('o')), 'quotient')); }],
    'a torus': [modelPose('torus'), () => {}],
    'a torus that wears a rule': [modelPose('torus'), (stage) => stage.setSkin(skinPrint(makeModel(parseSignature('o')), 'quotient'))],
  };
  for (const [what, [pose, dress]] of Object.entries(figures)) {
    const { stage, gl } = openStage(t);
    let turns = 0;
    for (let at = 0, more = true; more && turns < 200; turns++, at = gl.ways.length) {
      more = stage.warm(true) || stage.firstDraw(true);
      assert.ok(gl.ways.length - at <= 1, `${what}: one in turn ${turns}`);
    }
    assert.ok(turns < 200, 'and it comes to an end');
    const ahead = new Set(gl.ways), n = gl.ways.length;
    assert.ok(n >= 6 && ahead.size === n, `each way once: ${gl.ways.join(' | ')}`);
    assert.deepEqual([gl.waits, gl.early], [[], []]);
    stage.setPose(pose); dress(stage); stage.render(900);
    const seen = gl.ways.slice(n);
    assert.ok(seen.length > 0, `${what} is drawn`);
    assert.deepEqual(seen.filter((way) => !ahead.has(way)), [], what);
  }
});

// ---- the first picture of a figure

/** A sheet of one triangle, as a printed shape has it (gl3-printed.js). */
const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1], triangle = { pos: new Float32Array(9), norm: new Float32Array(9), uv: new Float32Array(6), tri: new Uint16Array([0, 1, 2]) };
const sheet = { id: 'sheet', mesh: { at: () => triangle }, flat: triangle, view: I3, camera: () => I3, copies: { count: 0 } };
const WEARS = {
  'the print of its own shape': [posedAs('sheet', [0, 0, 0], 1), (stage) => stage.setTorusUnfold({ shape: sheet, t: 0.5, tile: 0, zoom: 1 })],
  'a rule, on a torus': [modelPose('torus'), (stage) => stage.setSkin(skinPrint(makeModel(parseSignature('o')), 'quotient'))],
};
for (const [what, [pose, dress]] of Object.entries(WEARS)) test(`a figure is not seen before what it wears is there: ${what}`, async (t) => {
  const { stage, gl } = openStage(t), drawn = () => gl.log.filter((x) => x.startsWith('drawn'));
  stage.setPose(pose); dress(stage);
  assert.equal(stage.awaiting(), true, 'a figure is due, and there is nothing to draw it with');
  for (let at = 900; at < 1000; at += 16) stage.render(at);
  assert.equal(gl.begun.length, what.startsWith('the print') ? 10 : 8, 'the figure\'s own programs, the shutter\'s and the print\'s (its edges\' and its bare copies\' with it) are begun side by side');
  assert.deepEqual(drawn(), [], 'and what the canvas shows goes on standing');
  assert.equal(stage.awaiting(), true, 'which the page is told, and does not take for its rest');
  stage.veil(true); assert.equal(stage.awaiting(), false, 'under a sheet nobody waits for it'); stage.veil(false);
  gl.isContextLost = () => true; assert.equal(stage.awaiting(), false, 'nor in a context that is lost'); gl.isContextLost = () => false;
  await settled();
  assert.equal(stage.awaiting(), false);
  assert.equal(drawn()[0], 'drawn by 8', 'the first picture has the print on it');
  assert.deepEqual([gl.waits.filter((x) => x !== 'finished'), gl.early], [[], []], 'and nobody has waited for it');
});

for (const [what, [pose, dress]] of Object.entries(WEARS)) for (const drawnBefore of [true, false]) test(`a context that was taken away is asked for again, and the figure comes back with it: ${what}, ${drawnBefore ? 'once it was drawn' : 'while its programs were being linked'}`, async (t) => {
  const { stage, gl, lose } = openStage(t), drawn = () => gl.log.filter((x) => x.startsWith('drawn')).length;
  stage.setPose(pose); dress(stage); stage.render(900);
  if (drawnBefore) await settled();
  const n = drawn();
  assert.equal(n > 0, drawnBefore);
  assert.equal(lose(true), true, 'asked for');
  stage.render(2000);
  await settled();
  assert.deepEqual([stage.ok, stage.awaiting(), drawn()], [true, false, n], 'nothing is drawn meanwhile, nothing is waited for, and nothing is given up');
  lose(false);
  assert.equal(stage.awaiting(), true, 'the figure is due again');
  stage.render(3000);
  await settled();
  assert.equal(stage.awaiting(), false);
  assert.ok(drawn() > n, 'and drawn');
  assert.deepEqual(gl.gone, [], 'with nothing that was made before');
});

// (the second reader of that change, Thu 24 Dec 2026)
test('what a card said of its programs while it was being reset is not held against the Surface once the context is back', async (t) => {
  const { stage, gl, lose } = openStage(t);
  gl.card.reset = true;
  stage.setPose(modelPose('torus')); stage.render(900);
  await settled();
  assert.equal(stage.ok, false, 'none was linked, by its word');
  lose(true); gl.card.reset = false; lose(false);
  stage.render(3000);
  await settled();
  assert.deepEqual([stage.ok, stage.awaiting(), gl.log.at(-1).startsWith('drawn')], [true, false, true]);
});

test("the card's queue is another after a loss, and says so: the page's meter would wait until as many pictures were drawn as before it", async (t) => {
  const { stage, lose } = openStage(t);
  stage.setPose(modelPose('torus')); stage.render(900);
  await settled();
  for (let at = 1000; at < 1200; at += 16) stage.render(at);
  const before = stage.getGpuMetrics();
  lose(true); lose(false);
  stage.render(3000);
  await settled();
  const after = stage.getGpuMetrics();
  assert.ok(after.gpuFenceSeq < before.gpuFenceSeq && after.gpuFrameSeq > before.gpuFrameSeq, 'its fences are numbered from the first again, and its pictures are not');
  assert.notEqual(after.gpuFenceGen, before.gpuFenceGen, 'so it has another number (page-meter.js, noteGpuMetrics)');
});
