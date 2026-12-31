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
import { VS_BALL, FS_BALL } from '../src/gl3-shaders.js';
import { nameOfTexts, thePace } from '../src/first-draw.js';

// (what the browser kept for the page: on an earlier visit its card made the first draw with the balls' program)
const KNOWN = nameOfTexts(VS_BALL, FS_BALL) + '3d';
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: () => JSON.stringify({ browser: globalThis.navigator?.userAgent || '', met: [KNOWN] }), setItem() {} }, configurable: true, writable: true });

const COMPLETION = 0x91B1;
/**
 * A context whose programs are linked once they have been asked three times whether they are, and whose card's process is
 * `card.behind` looks from the last fence. `waits`: whatever else was asked while one was not, or while that process was behind;
 * `early`: the programs that were finished before they were linked; `beside`: how many were begun when each mesh was handed over;
 * `ways`: each draw onto the canvas, by its program, the slots of its corners, whether it is laid over what is there, and whether it has colour;
 * `gone`: what was used after a loss of the context (card.life) that had been made before it. `refused`: the programs that drew into the very picture that is bound where a program reads its own, which a card does not do. `aside`: those that drew into a frame with no picture of its own, as a moment is drawn in, and how that was laid over what is there. `card.reset`: it is being reset,
 * and tells of no program that it linked; the page hears of the loss later.
 */
function makeGl(canvas, { parallel = true } = {}) {
  const names = new Map(), given = new Set(), log = [], waits = [], early = [], begun = [], beside = [], ways = [], asked = new Map(), gone = [], refused = [], aside = new Set(), card = { behind: 0, life: 1, lost: false, reset: false };
  const linked = (p) => !parallel || asked.get(p) >= 3, busy = () => begun.some((p) => !linked(p));
  let using = null, onto = null, corners = null, laid = false, colour = true, unit = null, read = null, by = '';
  const ask = (what) => { log.push(what); if (busy() || card.behind) waits.push(what); };
  const draw = () => { if (onto?.picture && onto.picture === read) refused.push(using.id); if (onto && !onto.picture) aside.add(`${using.id}${laid ? ` by ${by}` : ''}`); if (!onto) { log.push('drawn by ' + using.id); ways.push(`${using.id}: ${[...corners?.slots ?? []].sort()}${laid ? ', laid over' : ''}${colour ? '' : ', with no colour'}`); } };
  const use = (x) => { if (x && x.life !== card.life) gone.push(x.make || 'Program'); return x; };
  const own = {
    canvas, log, waits, early, begun, beside, ways, ask, card, gone, refused, aside, blendFunc: (a, b) => { by = [a, b].map((v) => [...names].find(([, n]) => n === v)?.[0]).join(); },
    isContextLost: () => card.lost,
    createShader: (type) => ({ type }), shaderSource: (s, src) => { s.src = src; }, attachShader: (p, s) => { (p.shaders ??= []).push(s); },
    createProgram: () => ({ id: begun.length + 1, life: card.life }),
    linkProgram: (p) => { begun.push(p); log.push('begun'); },
    getProgramParameter: (p, what) => {
      if (what === COMPLETION) { card.looked?.(); asked.set(p, (asked.get(p) || 0) + 1); return linked(p); }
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
    bindFramebuffer: (_, f) => { onto = use(f); }, bindBuffer: (_, b) => { use(b); }, activeTexture: (n) => { unit = n; }, bindTexture: (_, x) => { use(x); if (unit === null || unit === gl.TEXTURE0) read = x; }, framebufferTexture2D: (_, at, kind, x) => { if (onto) onto.picture = x; },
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
    // (those that are linked are finished together: the first question has waited for the card's process, and the others find it free)
    assert.ok(now.length <= 1 || now.every((x) => x === 'finished'), `turn ${turns} begins one program, or finishes some: ${now}`);
  }
  assert.ok(turns < 200, 'and it comes to an end');
  assert.equal(gl.begun.length, 16, 'the figure, its shutter, the signs on it, the print it may wear with the edges of its open tile and their own shutter, the copies of it that wear none, the last picture that goes over it, what a turn of it lights and the shutter of a ball that one sees into, and the rule a torus may');
  assert.equal(gl.log.filter((x) => x === 'finished').length, 16);
  assert.deepEqual([gl.waits, gl.early], [[], []]);
  const size = (p) => p.shaders.reduce((n, { src }) => n + src.length, 0), sizes = gl.begun.map(size);
  assert.ok(Math.min(sizes[0], sizes[9]) > Math.max(...sizes.slice(1, 9), ...sizes.slice(10)), `the large one that a torus wears is begun first, and last the one that it does not, with its edges: ${sizes}`);
  assert.equal(Math.min(...gl.beside), 16, 'before the meshes, all of them: they are linked beside that');
  assert.deepEqual([...new Set(gl.log.slice(opened))], ['framebuffer', 'begun', 'finished'], 'what else there is to ask was asked as the page was made; the canvas has its size when a figure is drawn, and not the one it stands at now');
});

test('its canvas can have the size of the pane that it is about to come to while it still stands in the small slot, and the press finds it there', (t) => {
  const { stage, gl } = openStage(t), { canvas, log } = gl, sizes = () => log.splice(0).filter((x) => x === 'canvas').length;
  canvas.getBoundingClientRect = () => ({ left: -2000, top: 0, width: 340, height: 320 });
  stage.rect(); assert.deepEqual([canvas.width, canvas.height, sizes()], [680, 640, 0], 'as small as its slot');
  stage.sizeAhead({ width: 1200, height: 700 }); assert.deepEqual([canvas.width, canvas.height, sizes()], [2400, 1400, 2]);
  stage.sizeAhead({ width: 1200, height: 700 }); stage.sizeAhead({ width: 0, height: 0 }); stage.sizeAhead(undefined);
  assert.deepEqual([canvas.width, canvas.height, sizes()], [2400, 1400, 0], 'once, and not for a pane that is not there');
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1200, height: 700 });
  stage.invalidateRect(); stage.rect();
  assert.deepEqual([canvas.width, canvas.height, sizes()], [2400, 1400, 0], 'the card is asked nothing as it comes');
});

test('where its pane has another size, the picture that stands keeps its shape and its place until the next one is drawn for it', (t) => {
  let told = null;
  globalThis.ResizeObserver = class { constructor(tell) { told = tell; } observe() {} };
  t.after(() => { delete globalThis.ResizeObserver; });
  const { stage, gl: { canvas } } = openStage(t), stands = () => [canvas.width, canvas.height, canvas.style.objectFit || '', canvas.style.objectPosition || ''];
  stage.rect();
  assert.deepEqual(stands(), [1600, 1200, '', '']);
  // (the scissors go, and the small pane's width comes to the figure's: until Thu 24 Dec 2026 the old picture stood in the middle of the new pane for one picture, 180 px beside the names of its ends)
  for (const [box, fit, place, size] of [
    [{ left: 0, top: 0, width: 1200, height: 600 }, 'contain', '0.00px 0.00px', [2400, 1200]],
    [{ left: 0, top: 0, width: 1200, height: 300 }, 'cover', '0.00px 0.00px', [2400, 600]],
    [{ left: 60, top: 40, width: 1200, height: 450 }, 'contain', '-60.00px -40.00px', [2400, 900]],
  ]) {
    canvas.getBoundingClientRect = () => box;
    const drawn = [canvas.width, canvas.height];
    told();   // (the browser tells of it after the layout and before it paints: this frame has the old picture yet)
    assert.deepEqual(stands().slice(0, 3), [...drawn, fit], 'it is not drawn out to the new pane');
    assert.equal(stands()[3], place, 'nor laid elsewhere');
    stage.rect();
    assert.deepEqual(stands(), [...size, '', ''], 'and at rest nothing is said of it: the picture has the size of its pane');
  }
});

test('where the browser cannot say whether a program is linked, none is asked for before a figure is to be seen', async (t) => {
  const { stage, gl } = openStage(t, { parallel: false });
  let turns = 0; while ((stage.warm(true) || stage.firstDraw(true)) && turns < 200) turns++;
  assert.equal(gl.begun.length, 16);
  assert.ok(!gl.log.includes('finished') && !gl.ways.length, 'nor drawn with');
  stage.setPose(modelPose('torus')); stage.render(900);
  await settled();
  assert.equal(gl.log.filter((x) => x === 'finished').length, 8);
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
    assert.deepEqual([gl.waits, gl.early], [[], []]); assert.deepEqual(gl.refused, [], 'and none that the card refuses, for then it builds nothing');
    // (into a moment's picture too: the sheet that lies open; and, of a ball that one sees into, its far half is told there and the page's ground is laid: gl3.js, tellFar)
    for (const by of ['ONE,ONE_MINUS_SRC_ALPHA', 'ZERO,CONSTANT_ALPHA', 'ONE_MINUS_DST_ALPHA,ONE']) assert.ok([...gl.aside].some((way) => way.endsWith(by)), `and by ${by} into a moment's picture: ${[...gl.aside].join(' | ')}`);
    stage.setPose(pose); dress(stage); stage.render(900);
    const seen = gl.ways.slice(n);
    assert.ok(seen.length > 0, `${what} is drawn`);
    assert.deepEqual(seen.filter((way) => !ahead.has(way)), [], what);
  }
});

// On his Pixel 10 the program of the Surface's print held the card for 0.40 to 0.67 s a third of a second after the Jets' first picture (24 to 26 Dec 2026).
test('on a card that links in its line a long program is not begun ahead under a picture that moves: when nobody would see it, or a hand comes to the tab', async (t) => {
  const size = (p) => p.shaders.reduce((n, { src }) => n + src.length, 0), all = (work) => { let n = 0; while (work() && n < 300) n++; assert.ok(n < 300, 'it comes to an end'); };
  // (it takes its time over them, half a second each, and the page has seen so by those of another figure)
  let clock = performance.now(); t.mock.method(performance, 'now', () => clock);
  const slow = () => { const it = openStage(t); it.gl.card.looked = () => { clock += 150; }; return it; };
  { const { stage } = slow(); all(() => stage.warm(false, true)); }
  for (const how of ['at rest', 'a hand']) {
    const { stage, gl } = slow();
    all(() => stage.warm(false, false));
    const short = gl.begun.length;
    assert.ok(short >= 5 && gl.begun.every((p) => size(p) < 3000), `the ${short} short ones`);
    assert.deepEqual([stage.isHeld(false), stage.firstDraw(false, false), gl.ways.length], [true, false, 0], 'and the page is told that more is to come');
    if (how === 'at rest') { all(() => stage.warm(false, true)); assert.equal(gl.log.filter((x) => x === 'finished').length, 15); }
    else { stage.near(false); assert.equal(gl.begun.length, 15, 'all at once'); await settled(); }
    assert.deepEqual([gl.begun.length, stage.isHeld(false), gl.waits, gl.early], [15, false, [], []], how);
  }
});

test('under a print that never rests only those first draws are made ahead that the card made on an earlier visit; the others wait for a rest, or a hand at the tab', (t) => {
  const { stage, gl } = openStage(t);
  for (let n = 0; stage.warm(false, true) && n < 300; n++);
  assert.deepEqual([stage.firstDraw(false, false), stage.firstDraw(false, false), stage.hasFirstDraws(), gl.ways.length], [true, false, true, 1]);
  let n = 0; while (stage.firstDraw(false, true) && n < 60) n++;
  assert.deepEqual([stage.hasFirstDraws(), new Set(gl.ways).size], [false, gl.ways.length], 'and each is made once');
});

// (a press of the tab stood for 0.2 s on his M5, and for 0.5 s on a visitor's card: the meter asked the card for its errors behind the first draws of that picture)
test('the first picture that is drawn in some way tells the page\'s line to its card of it, and the ones after it do not', async (t) => {
  const { stage, gl } = openStage(t), { fenceSync } = gl;
  let fences = 0; const picture = (at) => { fences = 0; stage.render(at); return fences; };
  gl.fenceSync = () => { fences++; return fenceSync(); };
  stage.setPose(modelPose('torus')); stage.render(900); await settled();
  const more = Array.from({ length: 9 }, (_, i) => picture(2000 + 100 * i));
  assert.deepEqual([more.at(-1), Math.max(...more)], [1, 2], `the painter's own fence behind each, and one more: ${more}`);
});

// (a phone's card keeps the programs of a visit and builds what they draw with anew: the largest of them is 38,000 signs long, and the second picture of a figure, which tries every pass, had it into the shutter's frame with seven more, 0.05 s behind the first. Wed 30 Dec 2026)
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
  assert.equal(gl.begun.length, what.startsWith('the print') ? 15 : 9, 'the figure\'s own programs, the shutter\'s, the signs\' and the print\'s (its edges\' and that of their shutter, its bare copies\', the last picture\'s, that of what a turn lights and a ball\'s own shutter with it) are begun side by side');
  assert.deepEqual(drawn(), [], 'and what the canvas shows goes on standing');
  assert.equal(stage.awaiting(), true, 'which the page is told, and does not take for its rest');
  stage.veil(true); assert.equal(stage.awaiting(), false, 'under a sheet nobody waits for it'); stage.veil(false);
  gl.isContextLost = () => true; assert.equal(stage.awaiting(), false, 'nor in a context that is lost'); gl.isContextLost = () => false;
  await settled();
  assert.equal(stage.awaiting(), false);
  assert.equal(drawn()[0], 'drawn by 9', 'the first picture has the print on it');
  assert.deepEqual([gl.waits.filter((x) => x !== 'finished'), gl.early], [[], []], 'and nobody has waited for it');
});

// (a phone's card keeps the programs of a visit and builds what they draw with anew: the largest of them is 38,000 signs long, and the second picture of a figure, which tries every pass, had it into the shutter's frame with seven more, 0.05 s behind the first. Wed 30 Dec 2026.
//  And of the four draws into that frame that are made ahead two are other figures': the first of these mends had all of them made behind the first picture of any, and a press of the tab on the second visit lost 8 pictures for three that no visit had needed, where it had lost one)
test('what a figure is smeared with has its first draws one behind each picture, once the card is through with the last, and the picture that tries every pass comes after them; what only another figure is smeared with is not made for it', async (t) => {
  const isBack = t.mock.method(thePace, 'isBack', () => true), seen = async ([pose, dress]) => {
    const { stage, gl } = openStage(t), grew = [];
    stage.setPose(pose); dress(stage); stage.render(900); await settled();
    for (let i = 0, had = gl.aside.size; i < 14; i++) { if (i === 2) gl.card.behind = 3; stage.render(1000 + 17 * i); grew.push(gl.aside.size - had); had = gl.aside.size; }
    return grew.filter(Boolean);
  }, printed = WEARS['the print of its own shape'], railed = [printed[0], (stage) => stage.setTorusUnfold({ shape: { ...sheet, rims: { verts: new Float32Array(12), tri: new Uint32Array([0, 1, 2]), lay() {}, pales: false } }, t: 0.5, tile: 0, zoom: 1 })], bare = [modelPose('torus'), () => {}];
  assert.deepEqual([await seen(printed), await seen(railed), await seen(bare)], [[1], [1, 1], [1]], 'its print; its print, and its mirrors\' lines behind the next; and one without a print has it in that one picture');
  isBack.mock.mockImplementation(() => false);
  assert.deepEqual([await seen(printed), await seen(railed), await seen(bare)], [[1], [2], [1]], 'where they are new to the card it is all in that one picture: each is a quarter of a second then, and the pane beside waits for its own');
});

// (found Sun 27 Dec 2026: the donut in the Jets is drawn with the figure's own programs, and the scissors have it cut with the print's. They make the pane narrower with the same press, and until the print's had come, at the first press
// on a card that never saw them, the Surface stood empty)
for (const [what, [pose, dress]] of Object.entries(WEARS)) test(`while a figure waits for its programs the picture that stands there stays, though its pane has another size by now: ${what}`, async (t) => {
  let told = null;
  globalThis.ResizeObserver = class { constructor(tell) { told = tell; } observe() {} };
  t.after(() => { delete globalThis.ResizeObserver; });
  const { stage, gl } = openStage(t), { canvas } = gl, from = () => gl.log.length, since = (n) => gl.log.slice(n).filter((x) => x === 'canvas' || x.startsWith('drawn'));
  stage.setPose(modelPose('torus')); stage.render(900); await settled(); stage.render(1000);
  assert.deepEqual([stage.awaiting(), canvas.width, canvas.height], [false, 1600, 1200]);
  const n = from(), box = { left: 0, top: 0, width: 600, height: 600 };
  canvas.getBoundingClientRect = () => box; stage.invalidateRect(); told();
  stage.setPose(pose); dress(stage);
  for (let at = 1016; at < 1100; at += 16) { stage.render(at); stage.rect(); }
  assert.equal(stage.awaiting(), true, 'it is not to be drawn yet');
  assert.deepEqual([since(n), canvas.width, canvas.height], [[], 1600, 1200], 'and the canvas has not been given another size, which would have emptied it');
  assert.equal(canvas.style.objectFit, 'cover', 'the picture on it stands as it was drawn');
  await settled();
  assert.deepEqual([stage.awaiting(), canvas.width, canvas.height, canvas.style.objectFit], [false, 1200, 1200, ''], 'with its programs it has the size of its pane');
  assert.ok(since(n).at(-1).startsWith('drawn'), 'and is drawn in the same turn');
  assert.deepEqual([gl.waits.filter((x) => x !== 'finished'), gl.early], [[], []], 'and nobody has waited for the card');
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

test('as another picture of the figure comes, in another pane, the last one goes over it, and the figure goes from where it stood', async (t) => {
  let told = null;
  globalThis.ResizeObserver = class { constructor(tell) { told = tell; } observe() {} };
  t.after(() => { delete globalThis.ResizeObserver; });
  const { stage, gl } = openStage(t), { canvas } = gl, [pose, dress] = WEARS['a rule, on a torus'], over = [], copied = [];
  stage.canOpen();
  stage.setPose(pose); dress(stage); stage.render(900); await settled(); stage.render(1000);
  let much = 0, eye = null;
  gl.blendColor = (r, g, b, a) => { much = a; };
  gl.uniform4f = (_, ...box) => { over.push({ much, box }); };
  gl.drawArrays = () => { over.at(-1).much = much; };
  gl.uniformMatrix4fv = (_, __, M) => { eye = Array.from(M); };
  gl.copyTexImage2D = (...a) => { copied.push(a.slice(5, 7)); };
  /** Where the figure's middle is on the page, and how large a unit of it across the eye's way, px. */
  const stands = ({ left, top, width, height }) => {
    const on = (p) => { const w = eye[3] * p[0] + eye[7] * p[1] + eye[11] * p[2] + eye[15]; return [left + (width * (1 + (eye[0] * p[0] + eye[4] * p[1] + eye[8] * p[2] + eye[12]) / w)) / 2, top + (height * (1 - (eye[1] * p[0] + eye[5] * p[1] + eye[9] * p[2] + eye[13]) / w)) / 2]; };
    const { target, q } = stage.camera(), [x, y, z, w] = q, right = [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)], mid = on(target), out = on(target.map((v, i) => v + 0.1 * right[i]));
    return [...mid, Math.hypot(out[0] - mid[0], out[1] - mid[1])];
  };
  const before = canvas.getBoundingClientRect(), now = { left: 40, top: 90, width: 500, height: 300 };
  stage.render(1016);
  const from = stands(before);
  over.length = 0;
  stage.keepLast(true);
  assert.deepEqual(copied, [[canvas.width, canvas.height]], 'the canvas as it is, all of it');
  canvas.getBoundingClientRect = () => now; told();
  const near = (a, b, by, why) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < by, `${why}: ${a.map((x) => x.toFixed(2))} and not ${b.map((x) => x.toFixed(2))}`));
  const way = [];
  for (let at = 1032; at < 1700; at += 1000 / 60) { over.length = 0; stage.render(at); way.push({ at, much: over[0]?.much ?? 0, box: over[0]?.box ?? null, stands: stands(now) }); }
  near(way[0].stands, from, 0.05, 'in the first picture for the new pane it stands where it stood, as large');
  assert.equal(way[0].much, 1, 'under the last one of before');
  // (that lies where it lay on the page)
  const [x0, y0, x1, y1] = way[0].box, page = [now.left + (now.width * (1 + x0)) / 2, now.top + (now.height * (1 - y1)) / 2, now.left + (now.width * (1 + x1)) / 2, now.top + (now.height * (1 - y0)) / 2];
  near(page, [before.left, before.top, before.left + before.width, before.top + before.height], 0.05, 'the old canvas');
  for (let i = 1; i < way.length; i++) {
    assert.ok(way[i].much <= way[i - 1].much && way[i - 1].much - way[i].much < 0.1, `the last picture goes a little at a time: ${way[i - 1].much.toFixed(2)} to ${way[i].much.toFixed(2)}`);
    assert.ok(Math.hypot(way[i].stands[0] - way[i - 1].stands[0], way[i].stands[1] - way[i - 1].stands[1]) < 0.09 * Math.hypot(from[0] - 290, from[1] - 240), 'and so does the figure to its place');
  }
  const end = way.at(-1);
  assert.equal(end.box, null, 'then nothing lies over it');
  stage.render(2000);
  near(end.stands, stands(now), 1e-9, 'and it is there');
  near(end.stands.slice(0, 2), [290, 240], 0.05, 'in the middle of its pane');
});

test('what is seen under the stage is laid on a canvas as large as its own, which is given back once the card has its copy', async (t) => {
  const { stage, gl } = openStage(t), [pose, dress] = WEARS['a rule, on a torus'], had = globalThis.document, made = [], over = [];
  t.after(() => { globalThis.document = had; });
  stage.canOpen(); stage.setPose(pose); dress(stage); stage.render(900); await settled(); stage.render(1000); stage.render(1016);
  // (another part of the page may make canvases of its own: those are none of these)
  globalThis.document = { ...had, createElement: () => { const o = { width: 300, height: 150, getContext: () => ({ of: o }) }; made.push(o); return o; } };
  gl.texImage2D = (...a) => { const o = a.at(-1); if (made.includes(o)) over.push([o.width, o.height]); };
  const laid = [], size = [gl.canvas.width, gl.canvas.height];
  for (const alone of [false, true, false]) stage.keepLast(false, 420, { alone, lay: (g, box, k) => { laid.push([g.of.width, g.of.height]); assert.ok(Math.abs(k * box.width - size[0]) < 1e-9); } });
  assert.deepEqual([laid, over], [[size, size, size], [size, size, size]], 'laid at the size of the stage, and handed to the card so');
  assert.deepEqual(made.map((o) => o.width * o.height), [0, 0, 0], 'and none of them holds a picture afterwards');
});

test('a context that is taken away takes the last picture with it: nothing is laid over the figure as it comes back', async (t) => {
  const { stage, gl, lose } = openStage(t), [pose, dress] = WEARS['a rule, on a torus'];
  let over = 0; gl.uniform4f = (_, x) => { if (x < -0.99) over++; };             // (its box, which is all of the pane: the shutter's are not)
  stage.canOpen(); stage.setPose(pose); dress(stage); stage.render(900); await settled(); stage.render(1000); stage.render(1016);
  stage.keepLast(); stage.render(1032);
  assert.ok(over > 0, 'the picture of before lies over the figure');
  // (it goes over in a third of a second, and all of this is within that)
  lose(true); stage.keepLast(true); lose(false);
  stage.render(1048); await settled(); over = 0;
  for (let at = 1064; at < 1300; at += 16) stage.render(at);
  assert.equal(over, 0);
  assert.deepEqual([stage.ok, stage.awaiting(), gl.gone], [true, false, []]);
});
