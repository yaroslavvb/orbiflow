// The colour a stroke takes from the picture where it begins (his note of Mon 7 Dec 2026, 22:11).
import test from 'node:test';
import assert from 'node:assert/strict';
import { PICK, SHADE, SPARK, luma, squareColor, shownAs, inkFor, isDim, sparkShare, sparkTint, squareAt, canPick, pickBegin, pickRead, pickDrop } from '../src/paint-pick.js';
import { FLUID_SHADERS } from '../src/fluid-shaders-display.js';
import { SPHERE_FLUID_SHADERS } from '../src/fluid-sphere-shaders.js';
import { createFluidLoop } from '../src/fluid-loop.js';
import { createPaintShine } from '../src/fluid-paint-light.js';
import { makeModel, parseSignature } from '../src/model.js';
import { resetFlags } from '../src/flags.js';
const near = (a, b, eps, what) => assert.ok(a.every((v, i) => Math.abs(v - b[i]) <= eps), `${what}: ${a.map((v) => v.toFixed(3))} against ${b.map((v) => v.toFixed(3))}`);
/** A square of n by n pixels of one colour (parts 0 to 1, cover 0 to 1), as the drawing keeps it: colour times cover. */
const square = (n, rgb, a = 1) => { const out = new Uint8Array(4 * n * n); for (let i = 0; i < n * n; i++) { for (let k = 0; k < 3; k++) out[4 * i + k] = Math.round(255 * rgb[k] * a); out[4 * i + 3] = Math.round(255 * a); } return out; };
const put = (bytes, i, rgb, a = 1) => { for (let k = 0; k < 3; k++) bytes[4 * i + k] = Math.round(255 * rgb[k] * a); bytes[4 * i + 3] = Math.round(255 * a); };

test('a square of one colour is that colour: "if I hit ... bright blue, it should keep painting bright blue"', () => {
  const blue = [0.1, 0.3, 0.95];
  near(squareColor(square(7, blue)), blue, 0.003, 'bright blue');
  near(squareColor(square(7, [0.035, 0.055, 0.062])), [0.035, 0.055, 0.062], 0.003, 'the dark ground');
  near(squareColor(square(7, [0, 0, 0])), [0, 0, 0], 0, 'black');
});

test('a spark or a speck that crosses the square is not taken for the ink under it: the middle value of each part', () => {
  const b = square(7, [0.1, 0.3, 0.9]);
  for (let i = 0; i < 20; i++) put(b, i, [1, 1, 1]);                 // (20 of 49 pixels are a white spark)
  near(squareColor(b), [0.1, 0.3, 0.9], 0.003, 'under a spark over two fifths of it');
  const half = square(6, [0.2, 0.2, 0.2]);
  for (let i = 0; i < 18; i++) put(half, i, [0.6, 0.6, 0.6]);        // (an even count, half and half: the middle of the two)
  near(squareColor(half), [0.4, 0.4, 0.4], 0.003, 'half one grey, half another');
});

test('the drawing keeps a colour times its cover: at the picture\'s soft rim the colour is still the colour', () => {
  near(squareColor(square(7, [0.2, 0.6, 0.8], 0.75)), [0.2, 0.6, 0.8], 0.01, 'three quarters covered');
});

test('beyond the picture\'s rim there is no colour to take: fewer than half of the square is picture', () => {
  assert.equal(squareColor(square(7, [0, 0, 0], 0)), null);
  const b = square(7, [0, 0, 0], 0);
  for (let i = 0; i < 24; i++) put(b, i, [0.9, 0.2, 0.2]);           // (24 of 49: under half)
  assert.equal(squareColor(b), null);
  put(b, 24, [0.9, 0.2, 0.2]);                                       // (25 of 49: over half)
  near(squareColor(b), [0.9, 0.2, 0.2], 0.003, 'just over half is picture');
  assert.equal(squareColor(new Uint8Array(0)), null);
  assert.equal(squareColor(null), null);
  assert.equal(PICK.least, 0.5);
});

test('the ink that shows as a colour, shown, is that colour again: on a dark ground and on a light one', () => {
  const colours = [[0.1, 0.3, 0.95], [0.95, 0.2, 0.1], [0.2, 0.85, 0.3], [0.5, 0.5, 0.5], [0.035, 0.055, 0.062], [0.3, 0.1, 0.6], [0, 0, 0]];
  for (const dark of [true, false]) {
    for (const c of colours) {
      const seen = dark ? c : c.map((v) => Math.min(v, SHADE.jewel));          // (on a light ground nothing shows brighter than the jewel's 0.9)
      near(shownAs(inkFor(seen, dark), dark), seen, 0.004, `${dark ? 'dark' : 'light'} ground`);
    }
  }
});

test('on a dark ground a dim colour is its own ink, and a bright one\'s ink is a little under it (the picture lifts bright inks)', () => {
  near(inkFor([0.035, 0.055, 0.062], true), [0.035, 0.055, 0.062], 1e-9, 'the ground\'s own colour');
  near(inkFor([0.05, 0.1, 0.4], true), [0.05, 0.1, 0.4], 1e-9, 'a dim blue (under the lift\'s threshold)');
  const y = inkFor([0.95, 0.9, 0.2], true);
  assert.ok(y.every((v, i) => v < [0.95, 0.9, 0.2][i] && v > 0.8 * [0.95, 0.9, 0.2][i]), `a bright yellow's ink: ${y}`);
  const w = inkFor([1, 1, 1], true);
  assert.ok(w.every((v) => v <= 1 && v > 0.84), `white's ink: ${w}`);
});

test('on a light ground the ink is brighter than what shows (the jewel\'s curve undone), and never over 1', () => {
  const k = inkFor([0.45, 0.45, 0.45], false);
  assert.ok(k.every((v) => v > 0.45 && v < 0.62), `grey's ink: ${k}`);
  assert.deepEqual(inkFor([0.953, 0.98, 0.973], false), [1, 1, 1]);
  assert.deepEqual(inkFor([0, 0, 0], false), [0, 0, 0]);
});

test('the shading that is undone is the one the picture is drawn with', () => {
  // (the numbers of SHADE are the display shaders' own: read from the shaders the picture is drawn with, the flat and
  // hyperbolic ones and the sphere's, so that a change there fails here)
  const LIFT = /vec3\s+litInk\s*=\s*inkCol\s*\*\s*\(\s*1\.0\s*\+\s*([\d.]+)\s*\*\s*smoothstep\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*lum\s*\)/;
  const JEWEL = /vec3\s+jewel\s*=\s*pow\(\s*inkCol\s*,\s*vec3\(\s*([\d.]+)\s*\)\s*\)\s*\*\s*\(?\s*([\d.]+)/;
  const families = { 'the flat and hyperbolic displays': FLUID_SHADERS, 'the sphere\'s display': SPHERE_FLUID_SHADERS };
  for (const [f, table] of Object.entries(families)) {
    const shading = Object.entries(table).filter(([, src]) => typeof src === 'string' && /\blitInk\b|\bjewel\b/.test(src));
    assert.ok(shading.length >= 1, `${f}: shaders that shade the ink`);
    for (const [name, src] of shading) {
      const lift = LIFT.exec(src), jewel = JEWEL.exec(src);
      assert.ok(lift && +lift[1] === SHADE.lift && +lift[2] === SHADE.from && +lift[3] === SHADE.to, `${f}, ${name}: the lift of a bright ink on a dark ground (${lift && lift.slice(1)})`);
      assert.ok(jewel && +jewel[1] === SHADE.power, `${f}, ${name}: the jewel's power on a light ground (${jewel && jewel[1]})`);
      assert.ok(jewel && +jewel[2] === SHADE.jewel, `${f}, ${name}: the jewel's 0.9 (${jewel && jewel[2]})`);
    }
  }
  assert.deepEqual({ ...SHADE }, { lift: 0.18, from: 0.15, to: 0.75, power: 1.18, jewel: 0.9 });
  assert.ok(Object.isFrozen(SHADE) && Object.isFrozen(PICK));
});

test('a dark ink is one no brighter than 0.12: "if I hit black, it should keep painting black" (and it throws no sparks)', () => {
  assert.equal(isDim([0.035, 0.055, 0.062]), true);
  assert.equal(isDim([0, 0, 0]), true);
  assert.equal(isDim([0.04, 0.05, 0.09]), true);          // (the dark ink strokes had until now)
  assert.equal(isDim([0.1, 0.3, 0.95]), false);
  assert.equal(isDim([0.12, 0.12, 0.12]), true);
  assert.equal(isDim([0.13, 0.13, 0.13]), false);
  assert.ok(Math.abs(luma([1, 1, 1]) - 1) < 1e-12 && Math.abs(luma([0, 1, 0]) - 0.587) < 1e-12);
  assert.equal(PICK.dim, 0.12);
});

test('the square is read with the press at its middle, in the drawing\'s own pixels, whose rows count from the bottom', () => {
  // a picture 400 by 300 px drawn 800 by 600: a press at (100.25, 50.25) is the drawing's pixel (200, 499)
  assert.deepEqual(squareAt(100.25, 50.25, 400, 300, 800, 600), [197, 496, 7]);
  // (a drawing at fewer pixels than the screen's, as a slow machine's is)
  assert.deepEqual(squareAt(100.25, 50.25, 400, 300, 400, 300), [97, 246, 7]);
  // at the corners the square is kept inside the drawing
  assert.deepEqual(squareAt(0, 0, 400, 300, 800, 600), [0, 593, 7]);
  assert.deepEqual(squareAt(400, 300, 400, 300, 800, 600), [793, 0, 7]);
  // a drawing smaller than the square is read whole
  assert.deepEqual(squareAt(1, 1, 4, 4, 4, 4), [0, 0, 4]);
  // no drawing, or no press: nothing to read
  assert.equal(squareAt(10, 10, 0, 300, 800, 600), null);
  assert.equal(squareAt(10, 10, 400, 300, 0, 0), null);
  assert.equal(squareAt(NaN, 10, 400, 300, 800, 600), null);
  assert.equal(PICK.box, 7);
});

test('a stroke waits no longer than 150 ms for its colour', () => {
  assert.equal(PICK.wait, 150);
});

// ---- Asking the drawing ------------------------------------------------------------------------------------------

/**
 * A drawing that remembers what was asked of it. fill: the pixel it is full of (bytes); after: how many times it
 * must be asked before its answer is there; fb, pb: what is bound for reading and for packing when the ask comes.
 */
test('a stroke of an ink taken from the picture throws sparks as bright as that ink: flecks of itself from a dim one, a wheel stroke\'s from a bright one', () => {
  // a spark is a fleck of ink laid over the picture's: of a dim ink, a fleck of that ink
  assert.deepEqual(sparkTint([0.1, 0.15, 0.2], true), [0.1, 0.15, 0.2], 'no whiter than the ink');
  assert.equal(sparkShare([0.035, 0.055, 0.062]), 0);
  assert.equal(sparkShare([0.12, 0.12, 0.12]), 0, 'at the brightness a dark ink ends at, none yet');
  assert.equal(sparkShare([0.2, 0.1, 0.0]), 0);
  // a dim blue (the one seen on Tue 8 Dec 2026 under a string of white lights): flecks a little lighter than it, and blue
  const dim = [0.109, 0.264, 0.381], td = sparkTint(dim, true), wheel = dim.map((v) => v + (1 - v) * 0.72);
  assert.ok(td.every((v, i) => v >= dim[i] && v - dim[i] < 0.13) && td[2] > td[1] && td[1] > td[0], `a dim ink's flecks are near it and of its hue: ${td.map((v) => v.toFixed(3))}`);
  assert.ok(luma(td) < 0.45 * luma(wheel), `and far from the white ones a wheel stroke's were: ${luma(td).toFixed(3)} against ${luma(wheel).toFixed(3)}`);
  // from `full` on, a wheel stroke's sparks: the ink drawn 0.72 of the way to white. A bright blue is such an ink,
  // though its luma is low
  const bright = [0.07, 0.62, 0.95];
  assert.ok(Math.max(...bright) >= SPARK.full && luma(bright) < 0.5);
  near(sparkTint(bright, true), bright.map((v) => v + (1 - v) * 0.72), 1e-12, 'a bright ink');
  assert.equal(sparkShare([1, 1, 1]), 1);
  // between the two it rises without a step
  let was = 0;
  for (let l = 0; l <= 1.0001; l += 0.01) { const b = sparkShare([l, l, l]); assert.ok(b >= was - 1e-12 && b - was < 0.04, `at ${l.toFixed(2)}`); was = b; }
  // on a light ground a fleck is the ink, three quarters as bright: as it was
  near(sparkTint([0.4, 0.6, 0.8], false), [0.3, 0.45, 0.6], 1e-12, 'by day');
  assert.deepEqual({ ...SPARK }, { white: 0.72, none: 0.2, full: 0.85, deep: 0.75 });
  assert.ok(Object.isFrozen(SPARK));
});

test('a stroke shines as bright as its ink: a dim one next to not at all, a wheel stroke\'s as before', () => {
  // (the light under the pencil is nearly white, fluid-bloom-gl.js. As strong on a dim ink, it made the dim stroke a pale one: 0.38 off the colour that was hit, Sun 27 Dec 2026)
  let told = null;
  const shine = createPaintShine({ deps: { getDisc: () => ({ rect: () => ({ width: 1000, height: 800 }) }) }, fluidGL: { setPaintShine: (list) => { told = list; } } });
  const lightOf = (rgb, isTap = false) => { shine.note(7, 500, 400, rgb, isTap); shine.sync(performance.now()); return told[0]?.strength ?? 0; };
  const close = (a, b, what) => assert.ok(Math.abs(a - b) < 0.02 * b, `${what}: ${a.toFixed(3)} against ${b.toFixed(3)}`);
  close(lightOf([0.95, 0.114, 0.4]), 1.05, 'a hue of the wheel');
  close(lightOf([0.95, 0.114, 0.4], true), 1.25, 'and its tap');
  close(lightOf([0.07, 0.62, 0.95]), 1.05, 'a bright blue taken from the picture');
  const dim = [0.35, 0.21, 0.07];
  close(lightOf(dim), 1.05 * sparkShare(dim), 'a dim ink, by as much as its sparks are whitened');
  assert.ok(lightOf(dim) < 0.16);
  assert.equal(lightOf([0.18, 0.1, 0.05]), 0, 'none on an ink that is nearly dark');
  let was = 0;
  for (let l = 0; l <= 1.0001; l += 0.05) { const b = lightOf([l, l, l]); assert.ok(b >= was - 0.01, `never less on a brighter ink: at ${l.toFixed(2)}`); was = b; }
});

/**
 * The Jets' loop on a page that draws nothing, on a dark or a light ground, with a card that can read its picture back
 * (every pixel `fill`) or one that cannot. `stroke(pid)` lays one stroke of the hand, a press and a move, and gives the
 * loop's frames time to bring the colour in; `painted()` is what the loop says of it.
 */
function sparkLoop({ dark, pickable, fill = [90, 60, 40, 255] }) {
  let id = 1, pack = null;
  const names = new Map(), known = {
    PIXEL_PACK_BUFFER: 0x88eb, PIXEL_PACK_BUFFER_BINDING: 0x88ed, READ_FRAMEBUFFER: 0x8ca8, READ_FRAMEBUFFER_BINDING: 0x8caa,
    ALREADY_SIGNALED: 0x911a, CONDITION_SATISFIED: 0x911c, drawingBufferWidth: 800, drawingBufferHeight: 600,
    getExtension: () => ({}), getError: () => 0, isContextLost: () => false,
    getParameter: (name) => (name === known.PIXEL_PACK_BUFFER_BINDING ? pack : name === known.READ_FRAMEBUFFER_BINDING ? null : 16384),
    getShaderParameter: () => true, getShaderInfoLog: () => '', getProgramInfoLog: () => '', getUniformBlockIndex: () => 0,
    shaderSource: (sh, src) => { sh.uniforms = [...src.matchAll(/uniform\s+\w+\s+(\w+)(?:\[[^\]]+\])?\s*;/g)].map((x) => x[1]); },
    attachShader: (p, sh) => { p.uniforms = [...new Set([...(p.uniforms || []), ...(sh.uniforms || [])])]; },
    getProgramParameter: (p, what) => (what === gl.ACTIVE_UNIFORMS ? (p.uniforms || []).length : true),
    getActiveUniform: (p, i) => ({ name: p.uniforms[i] }), getUniformLocation: (p, name) => ({ name }),
    checkFramebufferStatus: () => gl.FRAMEBUFFER_COMPLETE,
    // (the read back: into the buffer bound for packing, answered at once)
    createBuffer: () => ({ id: id++, data: null }),
    bindBuffer: (target, b) => { if (target === known.PIXEL_PACK_BUFFER) pack = b; },
    readPixels: (x, y, w, h, fmt, type, dst) => { if (pack && typeof dst === 'number') { const d = new Uint8Array(4 * w * h); for (let i = 0; i < w * h; i++) d.set(fill, 4 * i); pack.data = d; } },
    fenceSync: pickable ? () => ({ id: id++ }) : undefined,
    clientWaitSync: pickable ? () => known.ALREADY_SIGNALED : undefined,
    getBufferSubData: pickable ? (target, off, out) => { if (pack && pack.data) out.set(pack.data); } : undefined,
  };
  const gl = new Proxy(known, {
    get(t, k) {
      if (k in t || typeof k !== 'string') return t[k];
      if (/^[A-Z][A-Z0-9_]*$/.test(k)) { if (!names.has(k)) names.set(k, 0x4000 + names.size); return names.get(k); }
      return k.startsWith('create') ? () => ({ id: id++ }) : () => {};
    },
  });
  const canvas = () => ({ style: {}, width: 0, height: 0, setAttribute() {}, getAttribute() {}, addEventListener() {}, getContext: (kind) => (kind === 'webgl2' ? gl : null) });
  const before = globalThis.document;
  globalThis.document = { createElement: () => canvas() };
  const m = makeModel(parseSignature('*632'));
  const loop = createFluidLoop({
    canvas: { parentElement: { insertBefore() {} }, setAttribute() {} }, getModel: () => m, getPrintKind: () => 'jets', getChartKind: () => 'disc',
    getUhpAngle: () => 0, isDark: () => dark, isShown2: () => true, isDecomposing: () => false, request: () => {},
    getDisc: () => ({ rect: () => ({ width: 800, height: 600 }), stop: () => {}, paintView: () => ({ W: 800, H: 600, targetPx: 20, originScale: 200, scaleE: 240 }), toPoint: () => null }),
  });
  loop.applyOnLoad();
  loop.setMode('draw');
  const from = { z: [0, 0], p: [0, 0, 1] }, to = { z: [0.3, 0.1], p: [0.3, 0.1, 1] };
  const stroke = (pid) => {
    loop.onPaintStart(from, pid, [400, 300], 1000);
    loop.onPaintMove(from, to, pid, [430, 310], 1016);
    for (let i = 0; i < 4; i++) loop.stepAndRender(1 / 60);
    loop.onPaintEnd(pid, false, to);
    return loop.painted();
  };
  return { loop, stroke, restore() { if (before === undefined) delete globalThis.document; else globalThis.document = before; } };
}

test('the sparks of a stroke that took no colour are as they were: the page keeps its own rule for those', () => {
  const near = (a, b, what) => assert.ok(a && b && a.length === 3 && a.every((v, i) => Math.abs(v - b[i]) < 1e-9), `${what}: ${a} against ${b}`);
  resetFlags();
  for (const dark of [true, false]) {
    const ground = dark ? 'on a dark ground' : 'by day';
    // a stroke that took no colour (the card cannot be asked): the wheel's ink, its sparks by the page's own rule
    const wheel = sparkLoop({ dark, pickable: false });
    try {
      const got = wheel.stroke(2);
      assert.ok(got.took === 0 && got.ink === null && got.last && got.spark, `${ground}: a stroke of the wheel's ink, with sparks`);
      const rgb = got.last, w = 0.72;
      near(got.spark, dark ? rgb.map((v) => v + (1 - v) * w) : rgb.map((v) => v * 0.75), `${ground}: a wheel stroke's sparks, ${dark ? 'its ink 0.72 of the way to white, the rule sparkTint ends in' : 'three quarters of it'}`);
    } finally {
      wheel.restore();
    }
    // only a stroke with an ink of its own asks paint-pick.js (a brown: not dim, and far from bright, where sparkTint's
    // rule and the wheel's part)
    const picked = sparkLoop({ dark, pickable: true });
    try {
      const got = picked.stroke(2);
      assert.ok(got.took === 1 && got.ink, `${ground}: the stroke took its colour from the picture (${JSON.stringify(got)})`);
      near(got.spark, sparkTint(got.ink, dark), `${ground}: its sparks are sparkTint's of its ink`);
      if (dark) assert.ok(got.spark.some((v, i) => Math.abs(v - (got.ink[i] + (1 - got.ink[i]) * 0.72)) > 1e-3), 'which is not the wheel\'s rule for this ink');
    } finally {
      picked.restore();
    }
  }
  resetFlags();
});

function mockGl({ w = 800, h = 600, fill = [26, 77, 242, 255], texFill = [200, 100, 50, 255], after = 2, fb = null, pb = null, lacks = null } = {}) {
  const calls = [];
  const gl = {
    calls,
    drawingBufferWidth: w, drawingBufferHeight: h,
    READ_FRAMEBUFFER: 0x8ca8, READ_FRAMEBUFFER_BINDING: 0x8caa, PIXEL_PACK_BUFFER: 0x88eb, PIXEL_PACK_BUFFER_BINDING: 0x88ed,
    RGBA: 0x1908, UNSIGNED_BYTE: 0x1401, STREAM_READ: 0x88e1, SYNC_GPU_COMMANDS_COMPLETE: 0x9117,
    COLOR_ATTACHMENT0: 0x8ce0, TEXTURE_2D: 0x0de1,
    ALREADY_SIGNALED: 0x911a, TIMEOUT_EXPIRED: 0x911b, CONDITION_SATISFIED: 0x911c, WAIT_FAILED: 0x911d,
    state: { fb, pb }, bufs: 0, syncs: 0, readers: 0,
    getParameter(name) { return name === gl.READ_FRAMEBUFFER_BINDING ? gl.state.fb : name === gl.PIXEL_PACK_BUFFER_BINDING ? gl.state.pb : undefined; },
    bindFramebuffer(target, f) { assert.equal(target, gl.READ_FRAMEBUFFER, 'only what is read from is rebound: what is drawn into stays'); calls.push(['fb', f]); gl.state.fb = f; },
    createFramebuffer() { gl.readers++; return { reader: gl.readers, tex: null }; },
    framebufferTexture2D(target, where, kind, tex, level) {
      assert.equal(target, gl.READ_FRAMEBUFFER); assert.equal(where, gl.COLOR_ATTACHMENT0); assert.equal(kind, gl.TEXTURE_2D); assert.equal(level, 0);
      assert.ok(gl.state.fb && gl.state.fb.reader, 'a texture is hung on the pick\'s own frame buffer, never on one of the page\'s');
      calls.push(['tex', tex ? tex.id : null]); gl.state.fb.tex = tex;
    },
    // (asking the drawing how it is makes the page wait for the graphics card's answer: never done)
    checkFramebufferStatus() { assert.fail('no status is asked for'); },
    getError() { assert.fail('no error is asked for'); },
    createBuffer() { gl.bufs++; return { id: gl.bufs, data: null, size: 0 }; },
    deleteBuffer(b) { gl.bufs--; calls.push(['deleteBuffer', b.id]); },
    bindBuffer(target, b) { assert.equal(target, gl.PIXEL_PACK_BUFFER); calls.push(['pb', b ? b.id : null]); gl.state.pb = b; },
    bufferData(target, size, usage) { assert.equal(usage, gl.STREAM_READ); gl.state.pb.size = size; },
    readPixels(x, y, pw, ph, fmt, type, dst) {
      assert.equal(typeof dst, 'number', 'the read goes into the drawing\'s own buffer: nothing waits for it');
      assert.ok(gl.state.pb, 'a buffer is bound for the read');
      assert.ok(gl.state.fb === null || (gl.state.fb.reader && gl.state.fb.tex), 'what is read is the drawing itself, or the frame the engine keeps');
      assert.equal(gl.state.pb.size, 4 * pw * ph);
      calls.push(['read', x, y, pw, ph]);
      const d = new Uint8Array(4 * pw * ph);
      for (let i = 0; i < pw * ph; i++) d.set(gl.state.fb ? texFill : fill, 4 * i);
      gl.state.pb.data = d;
    },
    fenceSync() { gl.syncs++; return { asked: 0 }; },
    deleteSync() { gl.syncs--; calls.push(['deleteSync']); },
    flush() { calls.push(['flush']); },
    clientWaitSync(sync, flags, timeout) { assert.equal(timeout, 0, 'never waits'); sync.asked++; return sync.asked >= after ? gl.ALREADY_SIGNALED : gl.TIMEOUT_EXPIRED; },
    getBufferSubData(target, off, out) { assert.ok(gl.state.pb && gl.state.pb.data, 'the ticket\'s buffer is bound'); out.set(gl.state.pb.data); },
  };
  if (lacks) delete gl[lacks];
  return gl;
}

test('a drawing that cannot be asked without waiting is not asked: the stroke is drawn as strokes were', () => {
  assert.equal(canPick(null), false);
  assert.equal(canPick(mockGl()), true);
  for (const lacks of ['fenceSync', 'clientWaitSync', 'getBufferSubData', 'PIXEL_PACK_BUFFER', 'readPixels', 'framebufferTexture2D']) {
    const gl = mockGl({ lacks });
    assert.equal(canPick(gl), false, lacks);
    assert.equal(pickBegin(gl, 100, 50, 400, 300), null);
    assert.equal(gl.calls.length, 0);
  }
});

test('the square under the press is asked out of the frame just drawn, into a buffer of the drawing\'s own, and what was bound is bound again', () => {
  const gl = mockGl();
  const t = pickBegin(gl, 100.25, 50.25, 400, 300);
  assert.ok(t && t.n === 7 && t.buf && t.sync);
  assert.deepEqual(gl.calls, [['pb', 1], ['read', 197, 496, 7, 7], ['pb', null], ['flush']]);
  assert.equal(gl.state.fb, null);
  assert.equal(gl.state.pb, null);
  // with something else bound for reading and for packing, as a page's other readers leave it
  const other = { id: 'fbo' }, pack = { id: 9, data: null, size: 0 };
  const g2 = mockGl({ fb: other, pb: pack });
  const t2 = pickBegin(g2, 0, 0, 400, 300);
  assert.ok(t2);
  assert.deepEqual(g2.calls, [['fb', null], ['pb', 1], ['read', 0, 593, 7, 7], ['pb', 9], ['fb', other], ['flush']]);
  assert.equal(g2.state.fb, other);
  assert.equal(g2.state.pb, pack);
});

test('where the engine keeps the frame as it is before its glow, that frame is read: through a frame buffer of the pick\'s own, and the texture is let go of', () => {
  const gl = mockGl({ fill: [70, 255, 255, 255], texFill: [46, 176, 242, 255], after: 1 });
  const scene = { id: 'scene' };
  const t = pickBegin(gl, 100.25, 50.25, 400, 300, PICK, scene);
  assert.ok(t);
  const reader = gl.calls[0][1];
  assert.ok(reader && reader.reader === 1);
  assert.deepEqual(gl.calls, [['fb', reader], ['tex', 'scene'], ['pb', 1], ['read', 197, 496, 7, 7], ['pb', null], ['tex', null], ['fb', null], ['flush']]);
  assert.equal(reader.tex, null, 'the engine may resize or delete its frame: nothing of the pick holds it');
  assert.equal(gl.state.fb, null);
  near(pickRead(gl, t), [46 / 255, 176 / 255, 242 / 255], 1e-9, 'the colour before the glow, not the brighter one the screen shows');
  // what was bound for reading is bound again, here too
  const other = { id: 'fbo' };
  const g2 = mockGl({ fb: other });
  assert.ok(pickBegin(g2, 0, 0, 400, 300, PICK, scene));
  assert.equal(g2.state.fb, other);
  assert.deepEqual(g2.calls.map((c) => c[0]), ['fb', 'tex', 'pb', 'read', 'pb', 'tex', 'fb', 'flush']);
});

test('one frame buffer of the pick\'s own for each drawing, however many strokes', () => {
  const gl = mockGl(), scene = { id: 'scene' };
  for (let i = 0; i < 5; i++) pickDrop(gl, pickBegin(gl, 10 + i, 10, 400, 300, PICK, scene));
  assert.equal(gl.readers, 1);
  const g2 = mockGl();
  pickDrop(g2, pickBegin(g2, 10, 10, 400, 300, PICK, scene));
  assert.equal(g2.readers, 1, 'another drawing has its own');
  assert.equal(gl.readers, 1);
  // without a kept frame none is made
  const g3 = mockGl();
  pickDrop(g3, pickBegin(g3, 10, 10, 400, 300));
  assert.equal(g3.readers, 0);
});

test('the answer is fetched once the drawing says it is there, never by waiting; then the ticket is spent', () => {
  const gl = mockGl({ fill: [26, 77, 242, 255], after: 3 });
  const t = pickBegin(gl, 200, 150, 400, 300);
  assert.equal(pickRead(gl, t), undefined);
  assert.equal(pickRead(gl, t), undefined);
  assert.equal(gl.bufs, 1);
  near(pickRead(gl, t), [26 / 255, 77 / 255, 242 / 255], 1e-9, 'the colour of the square');
  assert.equal(gl.bufs, 0, 'its buffer is given back');
  assert.equal(gl.syncs, 0, 'and its marker');
  assert.equal(gl.state.pb, null);
});

test('a press beyond the picture has no colour: the answer is null, and the ticket is spent all the same', () => {
  const gl = mockGl({ fill: [0, 0, 0, 0], after: 1 });
  const t = pickBegin(gl, 2, 2, 400, 300);
  assert.equal(pickRead(gl, t), null);
  assert.equal(gl.bufs, 0);
  assert.equal(gl.syncs, 0);
});

test('a ticket that will not be read gives its buffer and marker back; no drawing, no ticket: nothing happens', () => {
  const gl = mockGl();
  const t = pickBegin(gl, 10, 10, 400, 300);
  pickDrop(gl, t);
  assert.equal(gl.bufs, 0);
  assert.equal(gl.syncs, 0);
  pickDrop(null, t);
  pickDrop(gl, null);
  assert.equal(pickBegin(mockGl({ w: 0, h: 0 }), 10, 10, 400, 300), null);
});
