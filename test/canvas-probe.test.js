import test from 'node:test';
import assert from 'node:assert/strict';
import { createProbeReader, createPatientReader, createCardLook, createLooker, createShrinker, shrink, laid, STRIP } from '../src/canvas-probe.js';
import { createFidelityTracker } from '../src/fidelity.js';
import { turnsOf } from '../src/first-draw.js';
import { theLine } from '../src/card-line.js';

function setup(t) {
  const oldCanvas = globalThis.OffscreenCanvas, oldWorker = globalThis.Worker;
  t.after(() => {
    if (oldCanvas) globalThis.OffscreenCanvas = oldCanvas; else delete globalThis.OffscreenCanvas;
    if (oldWorker) globalThis.Worker = oldWorker; else delete globalThis.Worker;
  });
  const state = { failed: 0, stopped: 0, closed: 0, sent: [] };
  globalThis.OffscreenCanvas = class {
    constructor(w, h) { assert.deepEqual([w, h], [32, 32 * STRIP]); }
    getContext() { return { drawImage(image) { state.restored = image; }, save() {}, restore() {}, translate(x, y) { state.at = [x, y]; } }; }
    transferToImageBitmap() { return { close: () => state.closed++ }; }
  };
  globalThis.Worker = class {
    constructor() { state.worker = this; }
    postMessage({ image, n }, transfers) {
      assert.deepEqual(transfers, [image]);
      state.sent.push(image); state.looks = n;
      if (state.blocked) throw new Error('transfer unavailable');
    }
    terminate() { state.stopped++; }
  };
  state.reader = createProbeReader(() => state.failed++);
  return state;
}

test('the reader pairs each transferred frame with its own metadata, in order', (t) => {
  const s = setup(t), seen = [];
  for (const view of ['clocks', 'waves', 'scrolls']) {
    assert.ok(s.reader.read(bytes => seen.push([view, bytes[0]])));
  }
  assert.equal(s.sent.length, 3);
  assert.equal(seen.length, 0);
  for (const x of [10, 11, 12]) s.worker.onmessage({ data: new Uint8ClampedArray([x]) });
  assert.deepEqual(seen, [['clocks', 10], ['waves', 11], ['scrolls', 12]]);
});

test('an unavailable or blocked worker falls back to the original frame', (t) => {
  const s = setup(t);
  s.blocked = true;
  assert.equal(s.reader.read(assert.fail), false);
  assert.equal(s.restored, s.sent[0]);
  assert.equal(s.closed, 1);
  assert.equal(s.stopped, 1);
  globalThis.Worker = class { constructor() { throw new Error('blocked'); } };
  assert.equal(createProbeReader(assert.fail), null);
  delete globalThis.Worker;
  assert.equal(createProbeReader(assert.fail), null);
});

test('a failed reader requests a fresh sample and cannot deliver its stale pixels', (t) => {
  const s = setup(t);
  assert.ok(s.reader.read(assert.fail));
  s.worker.onerror();
  s.worker.onmessage({ data: new Uint8ClampedArray(4096) });
  assert.equal(s.failed, 1);
  assert.equal(s.stopped, 1);
  assert.equal(s.reader.read(assert.fail), false);
});

test('a stalled reader bounds outstanding images and falls back to a local read', (t) => {
  const s = setup(t);
  for (let i = 0; i < 4; i++) assert.ok(s.reader.read(assert.fail));
  assert.equal(s.reader.read(assert.fail), false);
  assert.equal(s.sent.length, 4);
  assert.equal(s.stopped, 1);
});

test('meter resets and switches invalidate outstanding canvas samples', () => {
  const f = createFidelityTracker();
  for (const reset of [f.reset, f.resetMetrics, f.suppress]) {
    const before = f.canvasGeneration();
    reset();
    assert.notEqual(f.canvasGeneration(), before);
  }
});

test('a parked measurement cannot mix new pixels with a previous view or reset', async (t) => {
  const { createPageMeter } = await import('../src/page-meter.js');
  let source = 'clocks', reads = 0;
  t.mock.method(globalThis, 'setTimeout', () => 0);
  const meter = createPageMeter({
    rootEl: { classList: { toggle() {}, add() {} } }, getFrameDrawCount: () => 0,
    getModel: () => ({ kind: 'H' }), getDisc: () => ({ isGlActive: () => false }),
    getPrint: () => ({ kind: source }), getFluid: () => null,
    isShown2: () => true, isInTick: () => false, activeChart: () => 'uhp', fluidy: () => false,
    getC2El: () => { reads++; return null; },
  });
  for (const change of [meter.markViewSwitch, meter.fidelity.reset, meter.fidelity.suppress, () => { source = 'pebbles'; }]) {
    meter.maybeScheduleNonFluidProbe({ force: true, source });
    change();
    meter.runNonFluidProbe();
    assert.equal(reads, 0);
  }
  meter.maybeScheduleNonFluidProbe({ force: true, source });
  meter.runNonFluidProbe();
  assert.equal(reads, 1);
});

// (442's Kagome after 2222's, his own turn from the one to the other: the last look at the first came with the second up, and the
// second's own first look was a pop beside it, now and then, on main too)
test('nor can one that the pane\'s own card read: a look of the view before is not the first of the next', async (t) => {
  const { createPageMeter } = await import('../src/page-meter.js');
  t.mock.method(globalThis, 'setTimeout', () => 0);
  const asked = [], buf = new Uint8Array(32 * 32 * 4).fill(120);
  const meter = createPageMeter({
    rootEl: { classList: { toggle() {}, add() {} } }, getFrameDrawCount: () => 0,
    getModel: () => ({ kind: 'E' }), getPrint: () => ({ kind: 'kagome' }), getFluid: () => null,
    getDisc: () => ({
      isGlActive: () => true, kickGlProbe: (meta) => asked.push(meta), hasGlProbePending: () => asked.length > 0,
      pollGlProbe: () => ({ results: asked.splice(0).map((meta) => ({ buf, w: 32, h: 32, meta })) }),
    }),
    isShown2: () => true, isInTick: () => false, activeChart: () => 'plane', fluidy: () => false, getC2El: () => null,
  });
  // (a view from past 16 times is told as one: it ends at no disc)
  for (const isDeep of [true, false]) { meter.maybeScheduleNonFluidProbe({ force: true, source: 'kagome', isDeep }); assert.equal(asked.at(-1).isDeep, isDeep); meter.runNonFluidProbe(); }
  const looks = () => meter.fidelity.get().readbacks, look = () => meter.maybeScheduleNonFluidProbe({ force: true, source: 'kagome' });
  const another = () => { meter.fidelity.resetMetrics(); meter.markViewSwitch(); };      // (as src/page-meters.js tells of another view)
  for (const change of [another, meter.fidelity.reset, meter.fidelity.suppress]) {
    look();
    assert.equal(asked.length, 1);
    change();
    const had = looks();
    meter.runNonFluidProbe();
    assert.equal(looks(), had, 'of the view before');
    look(); meter.runNonFluidProbe();
    assert.equal(looks(), had + 1, 'and one of the view that is up is taken');
  }
});

// (his Scrolls on *532's globe, turned by the wheel: the first look at the marks' own canvas, after one at the print, was "the ground went out")
test('a look at a turning ball\'s marks alone is compared with its like, and not with one at the print', () => {
  const picture = (ground) => new Uint8Array(32 * 32 * 4).map((_, i) => (i % 4 === 3 ? 255 : (i >> 2) % 7 ? ground : 235));
  const counted = (turning) => {
    const f = createFidelityTracker();
    const look = (ground, t, renderPath, how) => f.sampleCanvasPixels(picture(ground), 32, 32, { source: 'scrolls', t, renderPath, moving: true, stepPx: 4, ...how });
    look(90, 1000, '2d'); look(0, 1090, '2d-blur', turning); look(0, 1180, '2d-blur', turning); look(90, 1600, '2d');
    return f.get().pops;
  };
  assert.equal(counted({ marksOnly: true }), 0);
  assert.ok(counted({}) > 0, 'where the print itself lost its ground it is a pop still');
});

// ---- the looks that wait for the card (the reason for each way stands at the top of src/canvas-probe.js)

/** A page that gives a frame when it is told to, and 2D canvases whose picture is one gray. */
function screen(t) {
  const S = { at: 0, made: [], reads: [], frames: [], locked: false };
  for (const [name, value] of Object.entries({
    document: { createElement: () => canvas() }, requestAnimationFrame: (f) => S.frames.push(f),
  })) {
    const had = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    t.after(() => { if (had) Object.defineProperty(globalThis, name, had); else delete globalThis[name]; });
  }
  t.mock.method(performance, 'now', () => S.at);
  function canvas() {
    const c = { width: 0, height: 0, gray: 0, scaled: 1, strip: [0], look: 0 };
    const ctx = {
      // (a picture is one gray, and a strip has one for each of its looks: they stand under one another, 32 units high)
      canvas: c, scale(k) { c.scaled = k; }, save() { c.kept = c.look; }, translate(x, y) { c.look += y / 32; }, restore() { c.look = c.kept; },
      drawImage(from) { if (from.strip) c.strip = [...from.strip]; else c.strip[c.look] = from.gray; c.gray = c.strip[0]; },
      getImageData(x, y, w, h) {
        if (S.locked) throw new Error('not yours to read');
        const data = new Uint8ClampedArray(w * h * 4), each = data.length / (h / w);
        for (let i = 0; i < data.length; i++) data[i] = i % 4 === 3 ? 255 : c.strip[Math.floor(i / each)];
        S.reads.push({ at: S.at, gray: c.gray, looks: h / w });
        return { data };
      },
    };
    c.getContext = (kind) => (kind === '2d' ? ctx : c.gl || null);
    S.made.push(c);
    return c;
  }
  S.canvas = canvas;
  S.frame = (ms = 1000 / 60) => { S.at += ms; for (const f of S.frames.splice(0)) f(S.at); };
  S.gray = (n) => (g) => { g.canvas.strip[g.canvas.look] = n; g.canvas.gray = g.canvas.strip[0]; };
  return S;
}

test('with no worker a picture is read in the third frame after it, no sooner than 45 ms, and never two in one frame', (t) => {
  for (const [hz, frames] of [[120, 6], [90, 5], [60, 3], [30, 3]]) {
    const S = screen(t), reader = createPatientReader(), seen = [];
    assert.deepEqual([reader.canvas.width, reader.canvas.height, reader.canvas.scaled], [128, 128 * STRIP, 4], 'drawn four times as fine, and painted on as 32 by 32');
    S.gray(10)(reader.ctx); assert.ok(reader.read((p) => seen.push([p.length, p[0], p[3]])));
    S.gray(20)(reader.ctx); assert.ok(reader.read((p) => seen.push([p.length, p[0], p[3]])));
    S.gray(99)(reader.ctx);
    for (let i = 1; i < frames; i++) { S.frame(1000 / hz); assert.equal(S.reads.length, 0, `${hz} Hz: nothing in frame ${i}`); }
    S.frame(1000 / hz);
    assert.deepEqual(seen, [[4096, 10, 255]], `${hz} Hz: the first in frame ${frames}, as it was when it was handed over`);
    S.frame(1000 / hz);
    assert.deepEqual(seen.map((x) => x[1]), [10, 20]);
    S.frame(1000 / hz); S.frame(1000 / hz);
    assert.equal(S.frames.length, 0, 'and then it asks for no more frames');
  }
});

test('where no frame comes the oldest look gives way, and no canvas is made that is there already', (t) => {
  const S = screen(t), reader = createPatientReader(), seen = [];
  for (let n = 1; n <= 9; n++) { S.gray(n)(reader.ctx); reader.read((p) => seen.push(p[0])); }
  assert.ok(S.made.length <= 5, `its own and four: ${S.made.length}`);
  for (let i = 0; i < 12; i++) S.frame();
  assert.deepEqual(seen, [6, 7, 8, 9]);
  const made = S.made.length;
  for (let n = 10; n < 30; n++) { S.gray(n)(reader.ctx); reader.read((p) => seen.push(p[0])); for (let i = 0; i < 4; i++) S.frame(); }
  assert.equal(S.made.length, made);
  assert.equal(seen.at(-1), 29);
  // a picture that may not be read is let go, and the next is read
  S.locked = true; reader.read(assert.fail); for (let i = 0; i < 5; i++) S.frame();
  S.locked = false; S.gray(40)(reader.ctx); reader.read((p) => seen.push(p[0])); for (let i = 0; i < 5; i++) S.frame();
  assert.equal(seen.at(-1), 40);
});

test('a picture is made small by the mean of what each pixel covers, as a 2D canvas says it', () => {
  const px = (w, h, of) => { const b = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) b.set(of(x, y), (y * w + x) * 4); return b; };
  const at = (p, x, y) => [...p.slice((y * 32 + x) * 4, (y * 32 + x) * 4 + 4)];
  // stripes of one pixel are gray, where one pixel picked out of them would be black or white
  assert.deepEqual(at(shrink(px(64, 64, (x) => (x % 2 ? [255, 255, 255, 255] : [0, 0, 0, 255])), 64, 64), 5, 5), [128, 128, 128, 255]);
  // a size that is no multiple: every bit of it is counted once
  for (const [w, h] of [[43, 59], [32, 32], [86, 64], [1376 >> 5, 1032 >> 5]]) {
    let sum = 0; const b = px(w, h, (x, y) => { const v = (x * 37 + y * 91 + x * y * 5) % 256; sum += v; return [v, v, v, 255]; });
    const out = shrink(b, w, h); let got = 0; for (let i = 0; i < out.length; i += 4) got += out[i];
    assert.ok(Math.abs(got / 1024 - sum / (w * h)) < 0.6, `${w} by ${h}: ${got / 1024} for ${sum / (w * h)}`);
  }
  // WebGL's rows come from the foot, a 2D canvas' own from the top
  const ramp = px(32, 32, (x, y) => [y * 8, 0, 0, 255]);
  assert.equal(at(shrink(ramp, 32, 32), 0, 0)[0], 248); assert.equal(at(shrink(ramp, 32, 32, { straight: true }), 0, 0)[0], 0);
  // half of it missing: the colour itself, or the colour on its ground
  const half = px(32, 32, () => [60, 30, 0, 128]);
  assert.deepEqual(at(shrink(half, 32, 32), 9, 9), [120, 60, 0, 128]);
  assert.deepEqual(at(shrink(half, 32, 32, { ground: [100, 100, 100] }), 9, 9), [110, 80, 50, 255]);
  assert.deepEqual(at(shrink(px(32, 32, () => [0, 0, 0, 0]), 32, 32), 9, 9), [0, 0, 0, 0]);
  // and a colour that is not there does not count
  assert.deepEqual(at(shrink(px(64, 64, (x) => (x % 2 ? [255, 0, 0, 255] : [0, 0, 255, 0])), 64, 64, { straight: true }), 3, 3), [255, 0, 0, 128]);
});

test('one small picture is laid over another as a canvas lays them', () => {
  const on = (a, b) => [...laid(Uint8ClampedArray.from(a), Uint8ClampedArray.from(b))];
  assert.deepEqual(on([9, 8, 7, 255], [50, 60, 70, 255]), [9, 8, 7, 255]);
  assert.deepEqual(on([9, 8, 7, 0], [50, 60, 70, 99]), [50, 60, 70, 99]);
  assert.deepEqual(on([200, 0, 0, 51], [0, 100, 0, 255]), [40, 80, 0, 255]);
  assert.deepEqual(on([0, 0, 0, 0], [5, 5, 5, 0]), [0, 0, 0, 0]);
});

const THEIRS = { tex: 'theirs', read: 'theirs too', draw: 'and this', pack: null };
/** As much of WebGL2 as the card's look asks for. Its picture is one gray; nothing is copied before it is asked for. */
function card(S, { w = 2048, h = 1536, alpha = true, antialias = true } = {}) {
  const gl = {
    TEXTURE_2D: 'tex', READ_FRAMEBUFFER: 'read', DRAW_FRAMEBUFFER: 'draw', PIXEL_PACK_BUFFER: 'pack', TEXTURE_BINDING_2D: 'tex', READ_FRAMEBUFFER_BINDING: 'read', DRAW_FRAMEBUFFER_BINDING: 'draw', PIXEL_PACK_BUFFER_BINDING: 'pack',
    NO_ERROR: 0, RGBA8: 'rgba8', RGB8: 'rgb8', TIMEOUT_EXPIRED: 'not yet', ALREADY_SIGNALED: 'was', CONDITION_SATISFIED: 'is', WAIT_FAILED: 'no',
    drawingBufferWidth: w, drawingBufferHeight: h, gray: 0, bound: { ...THEIRS }, asked: 0, blits: 0, errors: [], lost: false, ready: true, alive: new Set(), sizes: [],
    canvas: { heard: {}, addEventListener(k, f) { this.heard[k] = f; } },
    getContextAttributes: () => ({ alpha, antialias }), getParameter: (k) => gl.bound[k], isContextLost: () => gl.lost,
    bindTexture: (k, v) => { gl.bound.tex = v; }, bindFramebuffer: (k, v) => { assert.ok(k === 'read' || k === 'draw'); gl.bound[k] = v; }, bindBuffer: (k, v) => { gl.bound.pack = v; },
    texStorage2D: (k, levels, format, W, H) => { gl.sizes.push([levels, format, W, H]); }, texParameteri() {}, framebufferTexture2D: (a, b, c, tex, level) => { Object.assign(gl.bound[a], { of: tex, level }); },
    blitFramebuffer(x0, y0, x1, y1, X0, Y0, X1, Y1, what, how) {
      assert.ok(!antialias, 'WebGL gives an antialiased picture in its own size alone');
      assert.deepEqual([gl.bound.read, x1, y1, X1, Y1, gl.bound.draw.level, how], [null, gl.drawingBufferWidth, gl.drawingBufferHeight, 256, 256, 0, 'linear']);
      gl.bound.draw.of.gray = gl.gray; gl.blits++;
    },
    LINEAR: 'linear', COLOR_BUFFER_BIT: 'colour',
    getError: () => { gl.asked++; return gl.lost ? 'lost' : gl.errors.shift() || 0; },
    copyTexSubImage2D() { assert.equal(gl.bound.read, null, 'what the canvas shows'); gl.bound.tex.gray = gl.gray; }, generateMipmap() {},
    bufferData(k, size) { gl.bound.pack.size = size; },
    readPixels(x, y, W, H, f, type, to) {
      assert.equal(typeof to, 'number', 'into a buffer, never to the page'); assert.equal(gl.bound.pack.size, W * H * 4 * STRIP);
      (gl.bound.pack.strip ||= [])[to / (W * H * 4)] = gl.bound.read.of.gray; gl.each = W * H * 4;
    },
    fenceSync: () => made({}), clientWaitSync: (f, flags, wait) => { assert.equal(wait, 0); return gl.ready ? 'is' : 'not yet'; },
    getBufferSubData(k, at, bytes) {
      const { strip } = gl.bound.pack; S.reads.push({ at: S.at, gray: strip[0], looks: bytes.length / gl.each });
      for (let i = 0; i < bytes.length; i++) bytes[i] = i % 4 === 3 ? 255 : strip[Math.floor(i / gl.each)];
    },
  };
  const made = (o) => { gl.alive.add(o); return o; }, gone = (o) => gl.alive.delete(o);
  Object.assign(gl, { createTexture: () => made({}), createFramebuffer: () => made({}), createBuffer: () => made({}), deleteTexture: gone, deleteFramebuffer: gone, deleteBuffer: gone, deleteSync: gone });
  return gl;
}

test('the card\'s own copy of a WebGL picture comes some frames later, and leaves the painter\'s state as it was', (t) => {
  const S = screen(t), gl = card(S), seen = [], look = createCardLook(gl), frames = (n) => { for (let i = 0; i < n; i++) { S.frame(); assert.deepEqual(gl.bound, THEIRS); } };
  gl.gray = 30; assert.ok(look.look((p) => seen.push([p.length, p[0]])));
  assert.deepEqual(gl.bound, THEIRS);
  gl.gray = 60; frames(2); assert.equal(S.reads.length, 0, 'not in the frame, nor in the two after it');
  frames(1); assert.deepEqual(seen, [[4096, 30]], 'the picture of its own frame');
  // the least of the mips that has 32 px each way: 1536 halved five times is 48
  assert.deepEqual(gl.sizes, [[6, 'rgba8', 2048, 1536]]);
  const asked = gl.asked;
  for (let i = 0; i < 5; i++) { look.look((p) => seen.push(p[0])); frames(4); }
  assert.equal(gl.asked, asked, 'getError waits for the card: once for a size');
  assert.equal(gl.sizes.length, 1); assert.equal(seen.length, 6);
  gl.drawingBufferWidth = 1376; gl.drawingBufferHeight = 1032; look.look((p) => seen.push(p[0])); frames(4);
  assert.deepEqual(gl.sizes[1], [6, 'rgba8', 1376, 1032]); assert.ok(gl.asked > asked); assert.equal(seen.length, 7);
  assert.equal(gl.alive.size, 3, 'one texture, one framebuffer and one buffer: what the old size had is given back');
  assert.equal(createCardLook(card(S, { w: 31, h: 900 })).look(assert.fail), false, 'too small to look at');
  const solid = card(S, { alpha: false }); createCardLook(solid).look(() => {}); assert.equal(solid.sizes[0][1], 'rgb8', 'a canvas with no alpha is copied to a texture with none');
});

// The browser check "a stroke over the ball at the iPad's size makes no texture" (Clocks, Wed 30 Dec 2026): the first look at the ball in its size was let go, so that nothing was asked in the middle of a picture, and the texture was left to
// the look after it, which came in the hand's stroke.
// (and that was asked as the next picture began: the second or the third of the Surface after a press of its tab, where the card had the ones before in its line still. The page stood for them, 7 to 12 ms in each of his three openings that lost pictures on 30 Dec 2026)
test('what a look at a new size needs is made as a picture begins that finds the card free, or after a second, and not at the next look, which may come in a hand\'s stroke', (t) => {
  const S = screen(t), seen = [];
  globalThis.WebGL2RenderingContext = class { drawArrays() {} };
  t.after(() => { delete globalThis.WebGL2RenderingContext; theLine.cameTo(theLine.end()); });
  const pane = new WebGL2RenderingContext(); theLine.hears(pane);
  let isBehind = false;                                       // (is the card at the picture before as the next one begins? A fence tells the line: gpu-monitor.js)
  const picture = (inIt = () => {}) => { S.frame(); if (!isBehind) theLine.cameTo(theLine.end()); theLine.pictureBegins(); pane.drawArrays(4, 0, 3); inIt(); theLine.pictureEnds(); };
  const see = (look) => () => assert.ok(look.look((p) => seen.push(p[0])));
  for (const antialias of [true, false]) {
    const gl = card(S, { antialias }), look = createCardLook(gl); seen.length = 0; gl.gray = 40; gl.errors = ['left by others'];
    picture(see(look)); assert.deepEqual([gl.sizes.length, gl.asked], [0, 0], 'in the middle of a picture nothing is asked, and the look is let go');
    picture(); assert.deepEqual([gl.sizes.length, gl.bound], [1, THEIRS], 'the next begins with it');
    const asked = gl.asked, alive = gl.alive.size;
    for (let i = 0; i < 30; i++) picture();
    picture(see(look)); picture(see(look)); assert.deepEqual([gl.sizes.length, gl.asked], [1, asked + 1], 'the hand finds it there; whether the card took the first look is asked once, as the picture after that begins');
    for (let i = 0; i < 4; i++) picture();
    assert.deepEqual([seen, gl.asked], [[40, 40], asked + 1]); assert.ok(gl.alive.size > alive, 'a buffer for the strips');
    // another size, and one more before the next picture has begun: made once, for the picture as large as it is by then
    gl.drawingBufferWidth = 1376; gl.drawingBufferHeight = 1032;
    picture(() => { see(look)(); gl.drawingBufferWidth = 1032; gl.drawingBufferHeight = 1376; see(look)(); });
    picture(); assert.deepEqual(gl.sizes.slice(1), antialias ? [[6, 'rgba8', 1032, 1376]] : [], 'the small picture is as large as before');
  }
  // a card that is behind is asked nothing for a second, and then all the same: without looks the meter sees nothing
  const late = card(S), its = createCardLook(late), looks = () => [late.sizes.length, late.asked];
  isBehind = true;
  picture(see(its)); for (let i = 0; i < 59; i++) picture(see(its)); assert.deepEqual(looks(), [0, 0], 'a second of pictures, and none is looked at');
  for (let i = 0; i < 2; i++) picture(); assert.deepEqual(looks(), [1, 1]);
  picture(see(its)); picture(); assert.deepEqual(looks(), [1, 1], 'nor whether the card took the first look');
  isBehind = false; picture(); assert.deepEqual(looks(), [1, 2], 'until it is through');
  // one that the card refuses is known at the next picture's beginning, and that canvas is looked at the old way from then on
  const no = card(S), refused = createCardLook(no);
  picture(see(refused)); picture(() => { no.errors = ['INVALID_OPERATION']; see(refused)(); }); picture();
  assert.equal(refused.look(assert.fail), false); assert.equal(no.alive.size, 0);
});

test('a picture that is not antialiased is made small as it is copied, and the painter has all of its state again', (t) => {
  const S = screen(t), gl = card(S, { antialias: false }), seen = [], look = createCardLook(gl);
  gl.gray = 77; assert.ok(look.look((p) => seen.push([p.length, p[0]])));
  assert.deepEqual(gl.bound, THEIRS);
  for (let i = 0; i < 4; i++) S.frame();
  assert.deepEqual(seen, [[4096, 77]]); assert.deepEqual([gl.blits, gl.sizes], [1, [[4, 'rgba8', 256, 256]]]);
  assert.equal(gl.alive.size, 4, 'one texture, two framebuffers and one buffer');
  // (a zoom or a level gives the canvas another size, and the small picture is as large as before: nothing is made, and the card is asked nothing)
  const asked = gl.asked; gl.drawingBufferWidth = 1376; gl.drawingBufferHeight = 1032; look.look((p) => seen.push(p[0])); for (let i = 0; i < 4; i++) S.frame();
  assert.deepEqual([gl.blits, gl.sizes.length, gl.asked, seen.length], [2, 1, asked, 2]); gl.drawingBufferHeight = 1536; seen.length = 1; gl.blits = 1;
  // one that is smaller than that is copied as it is
  gl.drawingBufferWidth = 200; look.look((p) => seen.push(p[0])); for (let i = 0; i < 4; i++) S.frame();
  assert.deepEqual([gl.blits, gl.sizes[1], seen.length], [1, [3, 'rgba8', 200, 1536], 2]);
});

test('a card that is behind is waited for, never by the page, and not for ever', (t) => {
  const S = screen(t), gl = card(S), seen = [], look = createCardLook(gl);
  gl.ready = false;
  for (let n = 1; n <= 7; n++) { gl.gray = n; assert.ok(look.look((p) => seen.push(p[0])), 'the fifth and those after it are let go'); S.frame(); }
  for (let i = 0; i < 60; i++) S.frame();
  assert.deepEqual([S.reads.length, seen.length], [0, 0]);
  gl.ready = true; for (let i = 0; i < 6; i++) S.frame();
  assert.deepEqual(seen, [1, 2, 3, 4]);
  gl.ready = false; gl.gray = 8; look.look(assert.fail); for (let i = 0; i < 130; i++) S.frame();
  assert.equal(S.frames.length, 0, 'no fence in two seconds: the look is given up');
  gl.ready = true; gl.gray = 9; look.look((p) => seen.push(p[0])); for (let i = 0; i < 4; i++) S.frame();
  assert.equal(seen.at(-1), 9);
});

test('a card that is taken away and given back is looked at again; one that cannot do it is left alone', (t) => {
  const S = screen(t), gl = card(S), seen = [], look = createCardLook(gl);
  look.look(assert.fail); gl.lost = true; gl.canvas.heard.webglcontextlost(); S.frame(); S.frame(); S.frame(); S.frame();
  assert.equal(look.look(assert.fail), false);
  gl.lost = false; gl.gray = 12; assert.ok(look.look((p) => seen.push(p[0]))); for (let i = 0; i < 4; i++) S.frame();
  assert.deepEqual(seen, [12]); assert.equal(gl.sizes.length, 2);
  const no = card(S), refused = createCardLook(no);
  no.errors = [0, 'INVALID_OPERATION'];      // (nothing left by others, then its own)
  assert.equal(refused.look(assert.fail), false); assert.equal(no.alive.size, 0);
  const asked = no.asked; assert.equal(refused.look(assert.fail), false); assert.equal(no.asked, asked);
  for (let i = 0; i < 5; i++) S.frame();
});

test('each browser is looked at its own way: a worker, the card\'s own copy in WebKit, and patience where there is neither', (t) => {
  const s = setup(t), S = screen(t), seen = [], frames = (n) => { for (let i = 0; i < n; i++) S.frame(); };
  // WebKit: never a worker, and a WebGL canvas by its own card
  const wk = createLooker({ webkit: true }), stage = S.canvas();
  stage.gl = card(S); stage.gl.gray = 70;
  wk.look(S.gray(5), (p) => seen.push(p[0])); assert.ok(wk.lookAt(stage, null, (p) => seen.push(p[0]))); frames(5);
  assert.deepEqual(seen.sort((a, b) => a - b), [5, 70]); assert.equal(s.sent.length, 0);
  assert.equal(wk.lookAt(S.canvas(), null, assert.fail), false, 'a canvas with no WebGL');
  // what stands above it: both of one frame, and one answer, whichever comes first
  for (const ready of [true, false]) {
    seen.length = 0; stage.gl.ready = ready; stage.gl.gray = 80;
    assert.ok(wk.lookAt(stage, null, (p) => seen.push(p[0]), S.gray(200))); frames(5); stage.gl.ready = true; frames(3);
    assert.deepEqual(seen, [200], 'the marks are opaque here');
  }
  // Chromium: the worker, and the card's own copy too (since Thu 24 Dec 2026, a third of what a look at the Surface by the worker costs)
  seen.length = 0; let failed = 0; const ch = createLooker({ webkit: false, onFailure: () => failed++ });
  stage.gl.gray = 44; assert.ok(ch.lookAt(stage, null, (p) => seen.push(p[0]))); frames(4); assert.deepEqual(seen.splice(0), [44]);
  const worker = () => s.worker, pixels = (n) => ({ data: new Uint8ClampedArray(4096).fill(n) });
  assert.ok(ch.look(() => {}, (p) => seen.push(p[0]))); worker().onmessage(pixels(33)); assert.deepEqual(seen, [33]);
  // it dies: the page is told, and the next look waits for the card instead
  worker().onerror(); assert.equal(failed, 1);
  assert.ok(ch.look(S.gray(6), (p) => seen.push(p[0]))); frames(5); assert.deepEqual(seen, [33, 6]);
  // it cannot keep up: the same picture goes the other way, and is not painted again
  const slow = createLooker({ webkit: false }); let painted = 0;
  for (let i = 0; i < 4; i++) assert.ok(slow.look(() => painted++, assert.fail));
  assert.ok(slow.look(() => painted++, (p) => seen.push(p.length))); frames(5);
  assert.deepEqual([painted, seen.at(-1)], [5, 4096]);
  delete globalThis.Worker; delete globalThis.requestAnimationFrame;
  assert.equal(createLooker({ webkit: false }).look(assert.fail, assert.fail), false, 'nobody waits: the caller reads it itself');
});

// Thu 24 Dec 2026: a look at every picture that moves costs what one in seven did, because eight of them go as one.
test('looks at pictures that come one after the other go to the card as one, and come back each to its own', (t) => {
  for (const webkit of [false, true]) {
    const s = setup(t), S = screen(t), looker = createLooker({ webkit }), seen = [], frames = (n) => { for (let i = 0; i < n; i++) S.frame(); };
    const note = (i) => (p) => seen.push([i, p.length, p[0], p.at(-4)]), gray = (n) => (webkit ? S.gray(n) : () => {});      // (the worker's answer is written below)
    // 2D canvases: through the worker, or the patient reader
    for (let i = 0; i < STRIP - 1; i++) { assert.ok(looker.look(gray(10 + i), note(i), false)); S.frame(); }
    frames(6);
    assert.deepEqual([s.sent.length, S.reads.length, seen.length], [0, 0, 0], 'nothing is handed over while another may follow');
    looker.look(gray(10 + STRIP - 1), note(STRIP - 1), false);
    if (webkit) { frames(4); assert.deepEqual(S.reads.map((r) => r.looks), [STRIP], 'read at one go'); } else {
      assert.deepEqual([s.sent.length, s.looks], [1, STRIP], 'one message for a full strip');
      s.worker.onmessage({ data: Uint8ClampedArray.from({ length: 4096 * STRIP }, (_, i) => 10 + Math.floor(i / 4096)) });
    }
    assert.deepEqual(seen, Array.from({ length: STRIP }, (_, i) => [i, 4096, 10 + i, 10 + i]));
    // the last one says so, or close() does
    for (const last of [true, false]) {
      seen.length = 0; const had = s.sent.length;
      looker.look(gray(1), note('a'), false); looker.look(gray(2), note('b'), last); if (!last) looker.close(); looker.close();
      if (webkit) frames(4); else { assert.equal(s.sent.length, had + 1); s.worker.onmessage({ data: Uint8ClampedArray.from({ length: 8192 }, (_, i) => 1 + (i >> 12)) }); }
      assert.deepEqual(seen.map(([k, , gray]) => [k, gray]), [['a', 1], ['b', 2]]);
    }
    // a WebGL canvas: one buffer and one fence for a strip, in either browser
    const stage = S.canvas(), gl = stage.gl = card(S); let fences = 0; const fence = gl.fenceSync; gl.fenceSync = (...a) => { fences++; return fence(...a); };
    seen.length = 0; S.reads.length = 0;
    for (let i = 0; i < STRIP + 2; i++) { gl.gray = 50 + i; assert.ok(looker.lookAt(stage, null, note(i), null, false)); S.frame(); }
    frames(5);
    assert.deepEqual([fences, S.reads.map((r) => r.looks)], [1, [STRIP]]);
    looker.close(); frames(4);
    assert.deepEqual([fences, S.reads.map((r) => r.looks)], [2, [STRIP, 2]]);
    assert.deepEqual(seen.map((x) => x[2]), Array.from({ length: STRIP + 2 }, (_, i) => 50 + i));
  }
});

test('a picture is made small by halves, and what stands under it stays', (t) => {
  const S = screen(t), drawn = [];
  const of = (c) => (c.width >= 1000 ? 'the picture' : c.width);
  const make = S.canvas; globalThis.document.createElement = () => { const c = make(), g = c.getContext('2d'); g.drawImage = (from, x, y, w, h) => drawn.push([of(from), w, h, g.globalCompositeOperation, g.imageSmoothingQuality]); return c; };
  const target = { canvas: { width: 32 }, imageSmoothingQuality: 'high', drawImage: (from, x, y, w, h) => drawn.push([of(from), w, h, target.globalCompositeOperation, target.imageSmoothingQuality]) };
  const f = createShrinker(), big = Object.assign(make(), { width: 1600, height: 1200 });
  f(target, big);
  assert.deepEqual(drawn, [['the picture', 256, 256, 'copy', 'low'], [256, 128, 128, 'copy', 'low'], [128, 64, 64, 'copy', 'low'], [64, 32, 32, undefined, 'low']]);
  assert.equal(target.imageSmoothingQuality, 'high');
  const made = S.made.length; f(target, big); assert.equal(S.made.length, made, 'and with canvases of its own, made once');
  // painted on finer than 32 px it is not made smaller than that; a small canvas is drawn as it is; an empty one not at all
  for (const [width, layer, first] of [[128, big, [['the picture', 256], [256, 32]]], [32, Object.assign(make(), { width: 60, height: 40 }), [[60, 32, 32]]], [32, Object.assign(make(), { width: 0, height: 0 }), []]]) {
    drawn.length = 0; target.canvas.width = width; f(target, layer);
    assert.deepEqual(drawn.map(([a, w]) => [a, w]).slice(0, first.length), first.map(([a, w]) => [a, w])); assert.equal(drawn.length, first.length);
  }
});

test('a look at the Surface that comes when its view has gone is dropped', async (t) => {
  const { createPageMeter } = await import('../src/page-meter.js');
  const S = screen(t); t.mock.method(globalThis, 'setTimeout', () => 0);
  let shown2 = false, got = null;
  const gray = new Uint8ClampedArray(4096).map((_, i) => (i % 4 === 3 ? 255 : (i * 7) % 256));
  const meter = createPageMeter({
    rootEl: { classList: { toggle() {}, add() {} } }, getFrameDrawCount: () => 0, looker: { lookAt: (c, ground, done) => { got = done; return true; }, look: assert.fail },
    getModel: () => ({ kind: 'S' }), getDisc: () => null, getPrint: () => ({ kind: 'pebbles' }), getFluid: () => null,
    isShown2: () => shown2, isShown3: () => true, isInTick: () => false, isDark: () => true, activeChart: () => 'globe', fluidy: () => false,
    getC2El: () => null, getC3El: () => Object.assign(S.canvas(), { width: 900, height: 900 }),
  });
  const looks = () => meter.fidelity.get().readbacks, ask = () => { got = null; assert.ok(meter.maybeScheduleSurfaceProbe({ drawn: true, force: true })); assert.ok(got); return got; };
  ask()(gray); assert.equal(looks(), 1, 'a look that comes in time counts');
  const late = [['another view', () => meter.markViewSwitch()], ['a reset', () => meter.fidelity.reset()], ['the pattern\'s pane', () => { shown2 = true; }]];
  for (const [what, change] of late) { shown2 = false; const done = ask(), n = looks(); change(); const m = looks(); done(gray); assert.equal(looks(), m, what); assert.ok(m <= n); }
});

test('looks are handed on in the order of their pictures, a late one is waited for, and none longer than three tenths of a second', async (t) => {
  const { createPageMeter } = await import('../src/page-meter.js');
  const S = screen(t), asked = [], told = []; t.mock.method(globalThis, 'setTimeout', () => 0);
  let disc = 0;
  const meter = createPageMeter({
    rootEl: { classList: { toggle() {}, add() {} } }, getFrameDrawCount: () => 0, looker: { look: (paint, done) => asked.push(done) > 0, lookAt: assert.fail },
    getModel: () => ({ kind: 'H' }), getPrint: () => ({ kind: 'clocks' }), getFluid: () => null,
    getDisc: () => ({ isGlActive: () => disc > 0, hasGlProbePending: () => disc > 0, pollGlProbe: () => ({ results: [{ buf: [disc], w: 32, h: 32 }] }) }),
    isShown2: () => true, isInTick: () => false, activeChart: () => 'disc', fluidy: () => false, getC2El: () => Object.assign(S.canvas(), { width: 900, height: 900 }),
  });
  meter.fidelity.sampleCanvasPixels = (pixels) => told.push(pixels[0]);
  // the two roads of a picture to the meter: a look that waits for the card, and the disc's own probe, there at once
  const look = () => { meter.maybeScheduleNonFluidProbe({ force: true, source: 'clocks' }); const n = asked.length; assert.ok(meter.runNonFluidProbe()); assert.equal(asked.length, n + 1); return asked.at(-1); };
  const probe = (n) => { disc = n; assert.ok(meter.runNonFluidProbe()); disc = 0; };
  // (the Clocks under a hand that turns back: one picture without the shutter, and the next through it again)
  const one = look(); probe(2); assert.deepEqual(told, [], 'the later picture waits'); one([1]); assert.deepEqual(told, [1, 2]);
  const three = look(), four = look(); four([4]); probe(5); assert.deepEqual(told, [1, 2]); three([3]); assert.deepEqual(told, [1, 2, 3, 4, 5]);
  const never = look(); S.at += 301; probe(7); assert.deepEqual(told.splice(0), [1, 2, 3, 4, 5, 7], 'a look that does not come is not waited for');
  never([6]); assert.deepEqual(told, [], 'and is not told when it comes after all');
  for (const change of [meter.markViewSwitch, meter.fidelity.reset, meter.fidelity.suppress]) {
    const gone = look(); change(); gone([8]); assert.deepEqual(told, []);
    probe(9); assert.deepEqual(told.splice(0), [9], 'what comes after a change waits for nothing from before it');
  }
});

test('non-fluid Clocks WebGL underlayer (shutter or ball) uses lookAt with c2El overlay instead of WebGL->2D drawImage, and falls back when lookAt returns false', async (t) => {
  const { createPageMeter } = await import('../src/page-meter.js');
  const S = screen(t);
  t.mock.method(globalThis, 'setTimeout', () => 0);
  const oldDoc = globalThis.document;
  const drawn = [];
  const fake2d = () => ({ clearRect() {}, fillRect() {}, drawImage(src) { drawn.push(src); } });
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: fake2d }) };
  t.after(() => { if (oldDoc) globalThis.document = oldDoc; else delete globalThis.document; });

  const shutter = Object.assign(S.canvas(), { width: 900, height: 900, id: 'clocks-gl' });
  const c2El = Object.assign(S.canvas(), {
    width: 900, height: 900, id: 'c2',
    parentElement: { querySelector: (sel) => (sel.includes('clocks-gl') ? shutter : null) },
  });
  let lookAtCalls = [], lookCalls = [];
  let allowLookAt = true;
  const meter = createPageMeter({
    rootEl: { classList: { toggle() {}, add() {} } }, getFrameDrawCount: () => 0,
    looker: {
      lookAt(canvas, ground, done, over) {
        lookAtCalls.push({ canvas, ground, over });
        if (!allowLookAt) return false;
        if (over) over(fake2d());
        done(new Uint8ClampedArray(4096).fill(120));
        return true;
      },
      look(paint, done) {
        lookCalls.push(paint);
        paint(fake2d());
        done(new Uint8ClampedArray(4096).fill(90));
        return true;
      },
    },
    getModel: () => ({ kind: 'E' }), getPrint: () => ({ kind: 'clocks' }), getFluid: () => null,
    getDisc: () => ({ isGlActive: () => false, hasGlProbePending: () => false }),
    isShown2: () => true, isInTick: () => false, activeChart: () => 'riemann', fluidy: () => false,
    getC2El: () => c2El,
  });

  meter.maybeScheduleNonFluidProbe({ force: true, source: 'clocks' });
  assert.ok(meter.runNonFluidProbe());
  assert.equal(lookAtCalls.length, 1);
  assert.equal(lookAtCalls[0].canvas, shutter);
  assert.equal(lookAtCalls[0].ground, null);
  assert.equal(typeof lookAtCalls[0].over, 'function');
  assert.equal(lookCalls.length, 0);
  assert.ok(!drawn.includes(shutter), 'WebGL shutter/ball must not be drawImage-drawn onto 2D when lookAt succeeds');
  assert.ok(drawn.includes(c2El), '2D marks canvas over shutter still renders into over');

  // Chromium fallback: lookAt returns false -> falls back cleanly to look(paint, got)
  allowLookAt = false;
  drawn.length = 0;
  meter.maybeScheduleNonFluidProbe({ force: true, source: 'clocks' });
  assert.ok(meter.runNonFluidProbe());
  assert.equal(lookAtCalls.length, 2);
  assert.equal(lookCalls.length, 1);
  assert.ok(drawn.includes(shutter), 'Chromium look fallback draws shutter onto 2D probe');
});

// His ask of Wed 23 Dec 2026, 12:40 ("drops in frames, hitches"): asked in a visitor's first seconds, the card answered the meters when it
// was through with the programs it was making, and the page stood until then.
test('what the meters ask the card waits while programs are made, and is asked once when they are', async () => {
  const { afterPrograms } = await import('../src/meter-probes.js'), { shaderCompile } = await import('../src/shader-compile.js');
  let n = 0;
  const again = () => { n++; };
  assert.deepEqual([afterPrograms(again), n], [false, 0], 'nothing is made: it asks now');
  const task = shaderCompile.beginTask('programs', 1, { quiet: true });
  assert.deepEqual([afterPrograms(again), afterPrograms(again), n], [true, true, 0]);
  task.finish();
  await new Promise((done) => { setTimeout(done, 5); });
  assert.deepEqual([n, afterPrograms(again)], [1, false]);

  const other = busyCard();
  assert.deepEqual([afterPrograms(again), n], [true, 1], 'nor while the card is at the first draw with one, for whichever canvas');
  other.through = true;
  await new Promise((done) => { setTimeout(done, 60); });
  assert.deepEqual([n, afterPrograms(again)], [2, false]);
});

/** Another canvas of the page, with a program's first draw at the card until `through`. */
function busyCard() {
  const card = { through: false };
  turnsOf({ SYNC_GPU_COMMANDS_COMPLETE: 1, TIMEOUT_EXPIRED: 2, ALREADY_SIGNALED: 3, fenceSync: () => ({}), clientWaitSync: () => (card.through ? 3 : 2), deleteSync() {}, flush() {} }).sent();
  return card;
}

test('the card\'s own copy is not asked for while the card is at the first draw of another canvas, and no new one is begun', (t) => {
  const S = screen(t), gl = card(S), seen = [], look = createCardLook(gl);
  gl.gray = 30; look.look((p) => seen.push(p[0]));
  const other = busyCard(), wait = gl.clientWaitSync, had = gl.alive.size;
  let asked = 0;
  gl.clientWaitSync = (...a) => { asked++; return wait.apply(gl, a); };
  for (let i = 0; i < 20; i++) S.frame();
  assert.ok(look.look(assert.fail), 'let go');
  assert.deepEqual([asked, seen, gl.alive.size], [0, [], had]);
  other.through = true;
  for (let i = 0; i < 4; i++) S.frame();
  assert.deepEqual([seen, asked], [[30], 1]);
});
