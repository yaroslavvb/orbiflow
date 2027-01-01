// The canvas of the Jets taken as bytes, one picture late, in WebKit (src/canvas-bytes.js). His ask of Wed 23 Dec 2026, 12:40:
// "Look at the fn-telemetry to see problems with rendering speed, drops in frames, hitches, fix the most impactful problems".
// On his iPad the page stood still for 13 to 25 ms of every picture in one call, the copy of that canvas into the figure's
// texture; most of the pictures lost there that day were lost so.
//
// What is held: a picture that runs is worn with the next one, whole and the right way up, and the page asks nothing that it
// would have to wait for; wherever a late picture could be seen the canvas itself is taken, at once; the last one of a run
// comes by itself; one fetch serves two textures; the engine's own context is left as it was; and in any other browser
// nothing at all is asked of it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bytesOf, createCanvasBytes, onItsWay, placeOf } from '../src/canvas-bytes.js';
import { theLine } from '../src/card-line.js';
import { installPace } from '../src/fluid-gl-pace.js';
import { deviceView } from '../src/device-profile.js';
import { createTorusTile } from '../src/gl3-torus-tile.js';
import { createTorusPrint } from '../src/torus-print.js';
import { makeOpen } from '../src/open-unfold.js';
import { whole } from '../src/in-steps.js';
import { decode } from '../src/model.js';
import { createMockGl } from './_gl-mock.js';

/**
 * An engine's canvas on a card that keeps its pictures: the canvas, the textures and the buffer hold bytes, their rows from the
 * foot as a card has them, and the one program there is draws what the module's shader says. show(ink): the engine draws a picture,
 * ink(column, row from the top) → [r, g, b, a], premultiplied. `calls`: the names of the calls, in order. `at`: what is bound.
 * `refuses`: it takes no picture back. `lays: false`: the program draws nothing (a tile of 1024 by 1024 takes a while here).
 */
function card(w, h, { refuses = false, lays = true } = {}) {
  const calls = [], made = [], given = {}, units = { 0: 'the engine\'s texture' }, at = { read: null, draw: null, pack: null, prog: 'its program', vao: 'its arrays', unit: 0x84c0 + 3, port: [1, 2, 3, 4], blend: true };
  const state = { lost: false, error: 0, screen: null, linked: true, links: () => true };
  const px = (n) => new Uint8Array(4 * n), pictureOf = (fbo) => (fbo ? fbo.tex : state.screen);
  const own = (gl) => ({
    READ_FRAMEBUFFER: 'read', DRAW_FRAMEBUFFER: 'draw', PIXEL_PACK_BUFFER: 'pack', STREAM_READ: 1, NO_ERROR: 0,
    TEXTURE_BINDING_2D: 'texture', READ_FRAMEBUFFER_BINDING: 'read', DRAW_FRAMEBUFFER_BINDING: 'draw', PIXEL_PACK_BUFFER_BINDING: 'pack', VIEWPORT: 'port', ACTIVE_TEXTURE: 'unit', CURRENT_PROGRAM: 'prog', VERTEX_ARRAY_BINDING: 'vao',
    getExtension: (name) => (name === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: 'linked' } : null), isContextLost: () => state.lost, getError: () => { const e = state.error; state.error = 0; return e; }, flush() {},
    getParameter: (name) => (name === 'texture' ? units[at.unit - gl.TEXTURE0] ?? null : at[name]),
    isEnabled: (what) => (assert.equal(what, gl.BLEND), at.blend), enable: () => { at.blend = true; }, disable: () => { at.blend = false; },
    activeTexture: (u) => { at.unit = u; }, bindTexture: (t, tex) => { units[at.unit - gl.TEXTURE0] = tex; },
    bindFramebuffer: (t, f) => { if (t !== 'draw') at.read = f; if (t !== 'read') at.draw = f; }, bindBuffer: (t, b) => { at[t] = b; },
    viewport: (...v) => { at.port = v; }, useProgram: (p) => { at.prog = p; }, bindVertexArray: (v) => { at.vao = v; },
    texImage2D: (t, l, f, W, H) => { made.push(Object.assign(units[at.unit - gl.TEXTURE0], { w: W, h: H, px: px(W * H) })); },
    framebufferTexture2D: (t, a, k, tex) => { at.draw.tex = tex; },
    bufferData: (t, size) => { made.push(Object.assign(at[t], { px: px(size / 4) })); },
    blitFramebuffer(x0, y0, x1, y1, X0, Y0, X1, Y1) {
      const from = pictureOf(at.read), to = pictureOf(at.draw);
      assert.deepEqual([x0, y0, x1, y1, X0, X1, Math.abs(Y1 - Y0)], [0, 0, from.w, from.h, 0, to.w, to.h], 'the whole of the one onto the whole of the other');
      for (let y = 0; y < from.h; y++) to.px.set(from.px.subarray(4 * from.w * y, 4 * from.w * (y + 1)), 4 * from.w * (Y0 > Y1 ? from.h - 1 - y : y));
    },
    uniform1i: (l, v) => { given[l.name] = v; }, uniform3fv: (l, v) => { given[l.name] = v; }, uniformMatrix3fv: (l, turned, v) => { given[l.name] = v; },
    drawArrays() {
      const from = units[given.uPicture], to = pictureOf(at.draw), m = given.uPlace, g = given.uGround;
      assert.ok(from !== to && !at.blend && at.port.join() === [0, 0, to.w, to.h].join());
      if (!lays) return;
      const texel = (x, y, c) => from.px[4 * (Math.min(from.h - 1, Math.max(0, y)) * from.w + Math.min(from.w - 1, Math.max(0, x))) + c];
      for (let j = 0; j < to.h; j++) for (let i = 0; i < to.w; i++) {
        const u = m[0] * (i + 0.5) + m[3] * (j + 0.5) + m[6], v = m[1] * (i + 0.5) + m[4] * (j + 0.5) + m[7], on = u >= 0 && u <= 1 && v >= 0 && v <= 1;
        const X = u * from.w - 0.5, Y = v * from.h - 0.5, x = Math.floor(X), y = Math.floor(Y), fx = X - x, fy = Y - y;
        const p = [0, 1, 2, 3].map((c) => (on ? (texel(x, y, c) * (1 - fx) + texel(x + 1, y, c) * fx) * (1 - fy) + (texel(x, y + 1, c) * (1 - fx) + texel(x + 1, y + 1, c) * fx) * fy : 0));
        for (let c = 0; c < 3; c++) to.px[4 * (j * to.w + i) + c] = Math.round(p[c] + 255 * g[c] * (1 - p[3] / 255));
        to.px[4 * (j * to.w + i) + 3] = 255;
      }
    },
    readPixels(x, y, W, H, f, t, at0) { const from = pictureOf(at.read); assert.deepEqual([x, y, W, H, at0], [0, 0, from.w, from.h, 0]); at.pack.px.set(from.px); if (refuses) state.error = 0x502; },
    getBufferSubData: (t, from, out) => { out.set(at.pack.px); },
    deleteTexture: (t) => { assert.ok(t.px, 'freed once'); t.px = null; },
  });
  const { gl } = createMockGl({ own }), said = gl.getProgramParameter;
  gl.getProgramParameter = (p, what) => (what === 'linked' ? state.linked : what === gl.LINK_STATUS ? state.links() : said(p, what));
  for (const [name, f] of Object.entries(gl)) if (typeof f === 'function') gl[name] = (...a) => { calls.push(name); return f(...a); };
  const canvas = Object.assign(new EventTarget(), { width: w, height: h, getContext: (kind) => { calls.push('getContext'); assert.equal(kind, 'webgl2'); return gl; } });
  gl.canvas = canvas;
  return {
    canvas, gl, calls, at, units, state,
    show(ink) {
      state.screen = { w: canvas.width, h: canvas.height, px: px(canvas.width * canvas.height) };
      for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) state.screen.px.set(ink(x, y), 4 * ((canvas.height - 1 - y) * canvas.width + x));
    },
    /** The frame is over: a browser keeps nothing of the canvas. */
    over() { state.screen = { w: canvas.width, h: canvas.height, px: px(canvas.width * canvas.height) }; },
    /** The card is lost, and all that was made on it. */
    lose() { state.lost = true; canvas.dispatchEvent(new Event('webglcontextlost')); for (const it of made) it.px = null; },
  };
}
/** Bytes as a texture has them, their first row the picture's top. */
const rowsOf = (w, h, ink) => { const out = new Uint8Array(4 * w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out.set(ink(x, y), 4 * (y * w + x)); return out; };
/** The k-th picture: no two of its pixels are alike, nor two pictures. */
const picture = (k) => (x, y) => [10 * k + x, 100 + y, k, 255];

/** A print that runs: pictures so many ms apart, each drawn, taken, and gone when the frame is over; `wears`: which was put on, when, and by what. */
function print({ c = card(5, 4), lay = null, worn = lay ? { width: lay.size, height: lay.size } : c.canvas, by = { webkit: true } } = {}) {
  const s = { c, lay, worn, layer: c.canvas, by: ['dark', 'a view'], t: 1000, k: 0, wears: [], took: [] };
  const late = s.late = createCanvasBytes({ ...by, now: () => s.t });
  s.next = (ms = 16.7) => {
    s.t += ms;
    const k = ++s.k, wear = () => { const bytes = bytesOf(s.worn); s.wears.push([k, s.k, bytes ? 'bytes' : 'canvas', bytes?.slice()]); };
    s.c.show(picture(k));
    s.took.push(late.take(s.worn, s.layer, s.lay, s.by, wear));
    if (!s.took.at(-1)) wear();
    s.c.over();
    return s.took.at(-1);
  };
  s.say = () => s.wears.map(([k, at, how]) => `${k} at ${at} by ${how}`);
  return s;
}

test('a picture that runs is worn with the next one, whole and the right way up', () => {
  const s = print();
  for (let k = 0; k < 6; k++) s.next();
  assert.deepEqual(s.took, [false, true, true, true, true, true]);
  assert.deepEqual(s.say(), ['1 at 1 by canvas', '2 at 3 by bytes', '3 at 4 by bytes', '4 at 5 by bytes', '5 at 6 by bytes']);
  s.late.rest();
  assert.equal(s.say().at(-1), '6 at 6 by bytes', 'and the last of them where no other comes');
  for (const [k, , how, px] of s.wears) if (how === 'bytes') assert.deepEqual(px, rowsOf(5, 4, picture(k)), `picture ${k}`);
  s.late.rest();
  assert.equal(s.wears.length, 6, 'once');
});

test('where the picture that is worn is right until the next one comes, that comes a picture late from the first on, whatever it goes by', () => {
  // (the copies that a hand slides under Unfold: each picture of the pattern is read where they lay as it was drawn)
  const s = print(), { late } = s, { take } = late;
  late.take = (...a) => take(...a, s.k > 1);
  s.next(); s.next(400); s.by = ['dark', 'another view']; s.next(150); s.by = ['dark', 'a third']; s.next(300);
  assert.deepEqual(s.took, [false, true, true, true]);
  // (no other picture follows at once: a frame without one fetches it)
  assert.deepEqual(s.say(), ['1 at 1 by canvas', '2 at 3 by bytes', '3 at 4 by bytes']);
  s.late.rest();
  assert.equal(s.say().at(-1), '4 at 4 by bytes');
  for (const [k, , how, px] of s.wears) if (how === 'bytes') assert.deepEqual(px, rowsOf(5, 4, picture(k)), `picture ${k}`);
});

test('a picture that runs asks nothing the page would have to wait for but its own bytes, once', () => {
  // (each of these holds the page in WebKit until the card has taken in all that was asked of it before)
  const waits = ['getError', 'isEnabled', 'checkFramebufferStatus', 'getProgramParameter', 'clientWaitSync', 'fenceSync', 'finish'];
  for (const lay of [null, { size: 6, to: [1, 0, 0, 1], mid: [3, 3], where: [0, 0, 6, 6], ground: [0, 0, 0] }]) {
    const s = print({ lay });
    for (let k = 0; k < 4; k++) s.next();
    s.c.calls.length = 0;
    s.next();
    const n = (name) => s.c.calls.filter((x) => x === name).length, was = s.c.calls;
    assert.deepEqual(['getBufferSubData', 'blitFramebuffer', 'readPixels', 'flush', 'drawArrays'].map(n), [1, 1, 1, 1, lay ? 1 : 0]);
    assert.deepEqual(was.filter((x) => waits.includes(x)), lay ? ['isEnabled'] : []);
    assert.ok(was.indexOf('getBufferSubData') < was.indexOf('blitFramebuffer'), 'the one before is fetched before the card gets more to do');
    assert.ok(!was.some((x) => /^(create|delete|texImage|bufferData)/.test(x)), 'and nothing is made anew');
  }
});

test('where a late picture could be seen the canvas itself is taken, at once, and the one on its way is let go', () => {
  const LAY = () => ({ size: 6, to: [1, 0, 0, 1], mid: [3, 3], where: [0, 0, 6, 6], ground: [0, 0, 0] });
  const changes = {
    'after a rest': (s) => { s.t += 90; },
    'the other theme': (s) => { s.by = ['light', s.by[1]]; },
    'another place of the view': (s) => { s.by = [s.by[0], {}]; },
    'a canvas of another size': (s) => { s.c.canvas.width = 7; },
    'another engine\'s canvas': (s) => { s.c = card(5, 4); if (s.worn === s.layer) s.worn = s.c.canvas; s.layer = s.c.canvas; },
    'a tile of another size': (s) => { if (s.lay) s.lay = { ...s.lay, size: s.worn.width = s.worn.height = 9 }; else s.c.canvas.height = 9; },
  };
  for (const lay of [null, LAY()]) for (const [name, change] of Object.entries(changes)) {
    const s = print({ lay });
    for (let k = 0; k < 4; k++) s.next();
    change(s);
    assert.equal(s.next(), false, name);
    assert.equal(bytesOf(s.worn), null, name);
    // (and it goes on as before from there; the fourth is not put on, over the fifth or later)
    assert.deepEqual([s.next(), s.next(), s.next()], [true, true, true], name);
    assert.deepEqual(s.say().slice(2), ['3 at 4 by bytes', '5 at 5 by canvas', '6 at 7 by bytes', '7 at 8 by bytes'], name);
    assert.equal(s.wears.at(-1)[3].length, 4 * (s.lay ? s.lay.size ** 2 : s.c.canvas.width * s.c.canvas.height), name);
  }
  // a picture that is two canvases, one over the other, is painted as it was: every time
  const s = print({ lay: LAY() });
  for (let k = 0; k < 4; k++) s.next();
  s.layer = undefined; s.lay = undefined;
  assert.deepEqual([s.next(), s.next(), s.next()], [false, false, false]);
  // and so is one that is no run: what a hand asks for now and then
  const still = print();
  for (let k = 0; k < 5; k++) still.next(150);
  assert.deepEqual(still.took, [false, false, false, false, false]);
  assert.ok(!still.c.calls.includes('readPixels'));
});

test('the last picture of a run comes by itself when no frame follows it', () => {
  const own = globalThis.setTimeout;
  let due = null;
  globalThis.setTimeout = (f, ms) => { due = { f, ms }; return 1; };
  try {
    const s = print();
    s.next(); s.next(); s.next();
    assert.equal(s.say().at(-1), '2 at 3 by bytes');
    assert.ok(due.ms > 34 && due.ms <= 120, `soon, and not before the next picture could come (${due.ms} ms)`);
    due.f();
    assert.equal(s.say().at(-1), '3 at 3 by bytes');
    assert.deepEqual(s.wears.at(-1)[3], rowsOf(5, 4, picture(3)));
    // (the page draws the print once more in the frame that this wakes: that one is taken at once, or a print that is paused would wake the page for ever)
    assert.equal(s.next(due.ms), false);
  } finally { globalThis.setTimeout = own; }
});

test('and where the card is late with it, once that is through: the page does not stand for it', (t) => {
  const own = globalThis.setTimeout, due = [];
  let isLate = true;
  globalThis.setTimeout = (f) => due.push(f);
  globalThis.WebGL2RenderingContext = class { drawArrays() {} };
  t.after(() => { theLine.cameTo(theLine.end()); globalThis.setTimeout = own; delete globalThis.WebGL2RenderingContext; });
  const pane = new WebGL2RenderingContext(), s = print(), fetched = () => s.c.calls.filter((x) => x === 'getBufferSubData').length;
  theLine.hears(pane); theLine.isFenced(() => { if (!isLate) theLine.cameTo(theLine.end()); return isLate; });
  s.next(); s.next(); pane.drawArrays(4, 0, 3);
  due.at(-1)();
  for (let k = 0; k < 3; k++) { assert.deepEqual([fetched(), s.say().length], [0, 1], `look ${k}`); due.at(-1)(); }
  isLate = false; due.at(-1)();
  assert.deepEqual([fetched(), s.say().at(-1)], [1, '2 at 2 by bytes']);
});

test('laid on the tile by the card, a picture lies where a 2D canvas draws it, over the same ground', () => {
  // (the two ways a tile is laid: a disc's box fitted to it, and a flat cell sheared, turned and turned over)
  const w = 200, h = 160, spot = (x, y) => [x + 20, y + 20, 200, 255];
  for (const lay of [
    { size: 60, to: [60 / 100, 0, 0, 60 / 100], mid: [55, 50], where: [0, 0, 110, 100], ground: [1, 1, 1] },
    { size: 48, to: [0.5, 0.13, -0.21, 0.44], mid: [55, 50], where: [3, -4, 110, 100], ground: [20 / 255, 20 / 255, 24 / 255] },
    { size: 48, to: [-0.2, 0.5, 0.6, 0.1], mid: [55, 50], where: [0, 0, 110, 100], ground: [0, 0, 0] },
  ]) {
    const { size, to: [a, b, c, d], mid, where } = lay, s = print({ c: card(w, h), lay });
    s.next();
    const inks = [spot, spot, (x, y) => (y < h / 2 ? spot(x, y) : [0, 0, 0, 0])];
    for (const ink of inks) { s.t += 16.7; s.c.show(ink); s.late.take(s.worn, s.layer, lay, s.by, () => { s.got = bytesOf(s.worn).slice(); }); s.late.rest(); }
    let on = 0, off = 0, bare = 0;
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      const [r, g, u, all] = s.got.subarray(4 * (j * size + i));
      assert.equal(all, 255);
      // the half that the engine left clear, and what lies beside its canvas, show the ground
      if (u !== 200) { if (u === Math.round(255 * lay.ground[2]) && r === Math.round(255 * lay.ground[0])) bare++; else off++; continue; }
      // where the 2D canvas draws the pixel of the picture whose colour this is
      const X = where[0] + (r - 20 + 0.5) * where[2] / w - mid[0], Y = where[1] + (g - 20 + 0.5) * where[3] / h - mid[1];
      const far = Math.hypot(a * X + c * Y + size / 2 - (i + 0.5), b * X + d * Y + size / 2 - (j + 0.5));
      if (far < 0.5) on++; else off++;
    }
    assert.ok(on > 0.2 * size * size && bare > 0.2 * size * size && off < 0.05 * size * size, `${lay.to}: ${on} in their place, ${bare} of the ground, ${off} neither (the edge between them)`);
  }
  assert.deepEqual(placeOf({ size: 10, to: [1, 0, 0, 1], mid: [5, 5], where: [0, 0, 10, 10] }).map((v) => +v.toFixed(12)), [0.1, 0, 0, 0, 0.1, 0, 0, 0, 1]);
});

test('while the card still makes the program that lays it, the canvas is taken', () => {
  const s = print({ lay: { size: 6, to: [1, 0, 0, 1], mid: [3, 3], where: [0, 0, 6, 6], ground: [0, 0, 0] } });
  s.c.state.linked = false;
  for (let k = 0; k < 4; k++) s.next();
  assert.deepEqual(s.took, [false, false, false, false]);
  s.c.state.linked = true;
  s.next(); s.next();
  assert.deepEqual(s.say().slice(3), ['4 at 4 by canvas', '5 at 6 by bytes']);
  // (made once: another size, and another print on the same engine, find it there)
  s.lay = { ...s.lay, size: s.worn.width = s.worn.height = 9 };
  for (let k = 0; k < 3; k++) s.next();
  s.late.drop();
  for (let k = 0; k < 3; k++) s.next();
  assert.deepEqual(s.took.slice(4), [true, true, false, true, true, false, true, true]);
  assert.equal(s.c.calls.filter((x) => x === 'linkProgram').length, 1);
});

test('before a press that may bring the figure the way is gone once for a picture of four pixels, a step as each picture begins; and then nothing is asked with the second and the third that it wears, but once the card is free whether it had room for them', (t) => {
  const lay = { size: 6, to: [1, 0, 0, 1], mid: [3, 3], where: [0, 0, 6, 6], ground: [0, 0, 0] }, asks = ['getError', 'checkFramebufferStatus', 'getProgramParameter', 'clientWaitSync', 'fenceSync', 'finish'];
  // (the page's line to its card, with pictures in it: a question that can wait does)
  globalThis.WebGL2RenderingContext = class { drawArrays() {} };
  t.after(() => { theLine.cameTo(theLine.end()); delete globalThis.WebGL2RenderingContext; });
  const pane = new WebGL2RenderingContext(); theLine.hears(pane);
  const s = print({ lay }), { calls, canvas, at, units } = s.c, as = () => JSON.stringify([at, units]), steps = [];
  s.c.over(); units[3] = 'its fourth';
  const was = as();
  for (let k = 0; k < 9 && steps.at(-1) !== false; k++) { steps.push(s.late.ahead(canvas)); assert.equal(as(), was, 'the engine finds its context as it left it'); }
  assert.deepEqual([steps.length < 4, steps.at(-1)], [true, false], 'a step to begin the program, and one with it');
  assert.deepEqual([calls.filter((x) => x === 'drawArrays').length, s.late.ahead(canvas), bytesOf(s.worn)], [1, false, null], 'once');
  calls.length = 0;
  const picture = () => { theLine.pictureBegins(); pane.drawArrays(4, 0, 3); const is = s.next(); theLine.pictureEnds(); return is; };
  for (let k = 0; k < 4; k++) picture();
  assert.deepEqual([s.took, calls.filter((x) => asks.includes(x))], [[false, true, true, true], []]);
  theLine.cameTo(theLine.end()); picture();
  assert.deepEqual(calls.filter((x) => asks.includes(x)), ['getError']);
  // (and a card that had no room has its canvas read from then on)
  s.c.state.error = 0x505; s.lay = { ...lay, size: s.worn.width = s.worn.height = 9 };
  for (let k = 0; k < 3; k++) picture();
  theLine.cameTo(theLine.end());
  assert.deepEqual([picture(), picture(), bytesOf(s.worn)], [false, false, null]);
  // nor is anything tried in another browser, or for a print that is on no such canvas
  const chrome = print({ lay, by: { webkit: false } }); assert.deepEqual([chrome.late.ahead(chrome.c.canvas), chrome.c.calls, print().late.ahead(null)], [false, [], false]);
});

test('the engine finds its context as it left it', () => {
  for (const lay of [null, { size: 6, to: [1, 0, 0, 1], mid: [3, 3], where: [0, 0, 6, 6], ground: [0, 0, 0] }]) {
    const s = print({ lay }), { at, units } = s.c;
    Object.assign(at, { read: { tex: { w: 1 } }, draw: { tex: { w: 1 } }, pack: { px: 'its buffer' } });
    units[3] = 'its fourth';
    const as = () => JSON.stringify([at, units]), was = as();
    for (let k = 0; k < 4; k++) { s.next(); assert.equal(as(), was, `picture ${k + 1}`); }
    s.late.rest();
    assert.equal(as(), was);
  }
});

test('one fetch serves the figure and the sheet beside it, and the canvas serves them where there is none', () => {
  const s = print(), got = [];
  const texture = (name) => createTorusTile({ ...createMockGl().gl, canvas: new EventTarget(), isContextLost: () => false, getParameter: () => 8, texParameterf() {}, pixelStorei() {}, generateMipmap() {}, texSubImage2D: (...a) => got.push([name, a.length, a.at(-1) === s.worn ? 'canvas' : a.at(-1), a.slice(4, 6)]) }, () => {});
  const figure = texture('figure'), sheet = texture('sheet');
  s.next(); figure(s.worn); sheet(s.worn);
  assert.deepEqual(got.map(([n, count, what]) => [n, count, what]), [['figure', 7, 'canvas'], ['sheet', 7, 'canvas']]);
  s.next(); s.next(); got.length = 0; s.c.calls.length = 0; figure(s.worn); sheet(s.worn);
  assert.deepEqual(got.map(([n, count, , size]) => [n, count, size]), [['figure', 9, [5, 4]], ['sheet', 9, [5, 4]]]);
  assert.ok(got[0][2] === got[1][2] && got[0][2] instanceof Uint8Array, 'the same bytes');
  assert.deepEqual(got[0][2], rowsOf(5, 4, picture(2)));
  assert.deepEqual(s.c.calls, [], 'with nothing more asked of the engine\'s context');
});

test('the engine is not taken for hot by a card that has still to make the picture on its way', () => {
  // (the page waited for the card in each of those pictures before, and found it done with the last. In WebKit, which has no timer,
  // nothing cooled the latch: the Jets of the figure were softer from the first hiccup on, 14 % on o and 19 % on 2222)
  let queue = 16.7;
  const s = print(), ctx = { canvas: s.c.canvas, devGl: deviceView({}, 'tablet_high'), gpuHot: false, gpuHotCoolFrames: 0, gpuMonitor: { snapshot: () => ({ gpuMs: 0, gpuQueueMs: queue }) } };
  installPace(ctx);
  for (let k = 0; k < 3; k++) s.next();
  assert.deepEqual([onItsWay(s.c.canvas), ctx.updateGpuHot()], [true, false]);
  s.late.rest();
  assert.deepEqual([onItsWay(s.c.canvas), ctx.updateGpuHot()], [false, true], 'with none on its way it is, as on the Pattern alone');
  s.next(); s.next();
  assert.deepEqual([onItsWay(s.c.canvas), ctx.updateGpuHot()], [true, true], 'and it stays what it was');
  // (hot as the figure put it on, it stayed so until Fri 25 Dec 2026 for as long as that wore it)
  queue = 2; let hot = 0;
  while (ctx.updateGpuHot() && hot < 1000) hot++;
  assert.deepEqual([onItsWay(s.c.canvas), hot], [true, 119], 'until its queue has been calm for a second');
  queue = 16.7;
  assert.equal(ctx.updateGpuHot(), false, 'cool, it is not taken for hot there');
});

test('a context that is lost takes the picture on its way with it, and the next run begins anew', () => {
  const s = print();
  for (let k = 0; k < 4; k++) s.next();
  s.c.lose();
  s.c.calls.length = 0;
  assert.equal(s.next(), false);
  assert.equal(bytesOf(s.worn), null);
  assert.deepEqual(s.c.calls.filter((x) => !/^(getContext|isContextLost)$/.test(x)), []);
  s.c.state.lost = false;
  s.next(); s.next(); s.next();
  assert.deepEqual(s.say().slice(-2), ['6 at 7 by bytes', '7 at 8 by bytes']);
  assert.deepEqual(s.wears.at(-1)[3], rowsOf(5, 4, picture(7)));
});

test('a card that refuses a step gets the canvas, that time and from then on', () => {
  const s = print({ c: card(5, 4, { refuses: true }) });
  for (let k = 0; k < 6; k++) s.next();
  assert.deepEqual(s.took, [false, true, false, false, false, false]);
  assert.ok(s.wears.every(([, , how]) => how === 'canvas'));
  assert.equal(s.c.calls.filter((x) => x === 'readPixels').length, 1);
});

test('a card that refuses on one surface leaves no old picture to the figure of another', () => {
  // 3333, whose figure wears a tile of its own; then o, whose figure wears the engine's canvas, and the card has no room for its bytes
  const s = print({ lay: { size: 6, to: [1, 0, 0, 1], mid: [3, 3], where: [0, 0, 6, 6], ground: [0, 0, 0] } }), tile = { lay: s.lay, worn: s.worn };
  for (let k = 0; k < 4; k++) s.next();
  assert.ok(bytesOf(tile.worn), 'the tile is worn as bytes');
  Object.assign(s, { lay: null, worn: s.c.canvas });
  const { readPixels } = s.c.gl;
  s.c.gl.readPixels = (...a) => { readPixels(...a); s.c.state.error = 0x505; };
  for (let k = 0; k < 4; k++) s.next();
  // and 3333 again: the tile as it is painted, not the bytes it had
  Object.assign(s, tile);
  s.next();
  assert.deepEqual([s.took.at(-1), bytesOf(tile.worn), s.say().at(-1)], [false, null, '9 at 9 by canvas']);
});

test('a card that will not have the program gets the canvas from then on, and one that was lost meanwhile is asked again', () => {
  for (const lost of [false, true]) {
    const s = print({ lay: { size: 6, to: [1, 0, 0, 1], mid: [3, 3], where: [0, 0, 6, 6], ground: [0, 0, 0] } }), n = (name) => s.c.calls.filter((x) => x === name).length;
    s.c.state.links = () => { s.c.state.lost = lost; return false; };
    for (let k = 0; k < 4; k++) s.next();
    assert.deepEqual(s.say(), [1, 2, 3, 4].map((k) => `${k} at ${k} by canvas`));
    assert.deepEqual([n('linkProgram'), n('deleteProgram'), n('readPixels')], [1, 1, 0]);
    Object.assign(s.c.state, { links: () => true, lost: false });
    for (let k = 0; k < 4; k++) s.next();
    assert.deepEqual([s.took.slice(4), n('linkProgram')], lost ? [[true, true, true, true], 2] : [[false, false, false, false], 1]);
  }
});

test('no other browser is asked for anything', () => {
  // (as it is told, and as it finds for itself: this is no WebKit)
  for (const by of [{ webkit: false }, {}]) {
    const s = print({ by });
    for (let k = 0; k < 6; k++) s.next();
    s.late.rest(); s.late.drop();
    assert.ok(s.took.every((x) => x === false) && s.wears.length === 6 && s.wears.every(([k, at, how]) => k === at && how === 'canvas'));
    assert.deepEqual(s.c.calls, []);
  }
});

/** The painter goes by a clock of the test's, a sixtieth of a second to a picture: by the machine's own, a busy one (a load of 180, Tue 29 Dec 2026) takes a tenth of a second over a picture, and that is the end of a run. */
const clock = { at: 1000 };
function onTheClock(f) { performance.now = () => clock.at; try { f(); } finally { delete performance.now; } }
/** The painter of the figure (torus-print.js) with a stage, a disc and canvases that write down what they are told; `above`: is something drawn over the fluid? */
function painter(sig, { above = false, kind = 'jets', by = 'fluid-gl', drawApart } = {}) {
  const drawn = [], worn = [], told = { paints: 0 }, box = { left: 10, top: 20, width: 60, height: 60 }, size = () => box;
  const layer = (canvas, id, name) => Object.assign(canvas, { id, hidden: false, style: { display: 'block', visibility: 'visible' }, classList: { contains: (c) => c === name }, getBoundingClientRect: size });
  const c = card(60, 60, { lays: false }), fluid = layer(c.canvas, '', by), marks = layer({ width: 60, height: 60 }, 'c2', '');
  const ctx = new Proxy({}, { get: (t, k) => (...a) => { drawn.push([k, ...a.map((x) => (x === fluid ? 'the fluid' : x === marks ? 'the marks' : x))]); }, set: (t, k, v) => { drawn.push([k, v]); return true; } });
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
  globalThis.getComputedStyle = (e) => e.style;
  const page = { view: { m: decode(`k=${sig}`), chartKind: 'disc' }, print: { kind, cut: 'own', torusMode: 'paint' }, layout: { decomposing: false, mainTab: 'surface' } };
  const disc = { cellScale: 1, scaleE: 20, setChart() {}, setZoom() {}, invalidateSize() {} };
  const stage = { setTorusUnfold() {}, setSkin() {}, setTorusTile: (t, w, h) => { if (t) worn.push([bytesOf(t) ? 'bytes' : 'canvas', t === fluid ? 'the fluid' : 'the tile', w, h]); }, card: () => 'desktop' };
  // (of a class whose pictures are as large in the one browser as in the other: plan-surface.js, coatPixels)
  const stage2 = { querySelectorAll: () => [fluid, marks], querySelector: () => fluid, getBoundingClientRect: size };
  const print = createTorusPrint({ stage, stage2, disc, page, isDark: () => true, fluidAlone: () => !above, onPaint: () => { told.paints++; }, drawApart });
  print.reset('paint', 1);
  let k = 0;
  const next = () => { clock.at += 1000 / 60; c.show(picture(++k)); drawn.length = worn.length = told.paints = 0; print.paint(true); c.over(); return { drawn: drawn.slice(), worn: worn.slice(), paints: told.paints }; };
  const rest = (by = () => print.paint(false)) => { drawn.length = worn.length = told.paints = 0; by(); return { drawn: drawn.slice(), worn: worn.slice(), paints: told.paints }; };
  return { print, page, next, rest, c };
}

test('the figure\'s painter: an engine\'s canvas that has the picture to itself goes by the card, two are painted as they were', () => onTheClock(() => {
  const vendor = Object.getOwnPropertyDescriptor(globalThis.navigator, 'vendor'), had = { document: globalThis.document, getComputedStyle: globalThis.getComputedStyle };
  const inWebKit = (on) => Object.defineProperty(globalThis.navigator, 'vendor', { value: on ? 'Apple Computer, Inc.' : 'Google Inc.', configurable: true });
  try {
    // o: the fluid makes the whole tile itself, and nothing is painted; **: a flat cell, with the canvas of the marks under it; 3333: a disc
    for (const [sig, layers] of [['o', []], ['**', ['the fluid', 'the marks']], ['3333', ['the fluid']]]) for (const above of sig === '**' ? [false, true] : [false]) {
      inWebKit(false);
      const then = painter(sig, { above }), once = then.next(), was = [once, then.next(), then.next()];
      assert.deepEqual(once.drawn.filter(([f]) => f === 'drawImage').map(([, l, ...where]) => [l, ...where]), layers.map((l) => [l, 0, 0, 60, 60]), sig);
      assert.deepEqual(once.drawn.map(([f]) => f), sig === 'o' ? [] : ['resetTransform', 'fillStyle', 'fillRect', 'setTransform', 'translate', ...layers.map(() => 'drawImage')], `${sig}: as they were`);
      for (const r of was) assert.deepEqual([r.drawn, r.worn.map(([how]) => how)], [once.drawn, ['canvas']], `${sig}, no WebKit: every picture by its canvas`);
      assert.deepEqual(then.c.calls, [], `${sig}, no WebKit: the engine is asked for nothing`);

      inWebKit(true);
      const s = painter(sig, { above }), first = s.next(), runs = [s.next(), s.next(), s.next()], end = s.rest();
      assert.deepEqual([first.drawn, first.worn, first.paints], [once.drawn, once.worn, once.paints], `${sig}: the first at once, as anywhere`);
      if (above) { for (const r of runs) assert.deepEqual([r.drawn, r.worn], [once.drawn, once.worn], `${sig} with marks over the fluid: painted as they were`); continue; }
      assert.deepEqual(runs.map((r) => r.drawn), [[], [], []], `${sig}: nothing is painted`);
      // (each is worn with the size of its own ink, and what waits for it is told of it then)
      const [[, what, ...pitch]] = once.worn, one = ['bytes', what, ...pitch];
      assert.deepEqual([...runs, end].map((r) => r.worn), [[], [one], [one], [one]], sig);
      assert.deepEqual([...runs, end].map((r) => r.paints), [0, 1, 1, 1].map((n) => n * once.paints), sig);
      // (the print is stopped, and no frame is sure to come: the last one is worn there and then)
      s.next(); s.next();
      assert.deepEqual([s.rest(s.print.rest).worn, s.rest().worn], [[one], []], sig);
      // (another drawing on the stage, as a slider asks for one after another: what was on its way is not its picture, and the card makes nothing anew for it; with no picture to come all of it goes)
      s.next(); s.next();
      s.c.calls.length = 0;
      s.print.reset('paint', 1);
      assert.deepEqual(s.rest().worn, [], sig);
      assert.deepEqual([s.next(), s.next(), s.next()].map((r) => r.worn.map(([how]) => how)), [['canvas'], [], ['bytes']], sig);
      const made = () => s.c.calls.filter((x) => /^(create|delete)/.test(x));
      assert.deepEqual(made(), [], sig);
      s.print.reset('', 1);
      assert.deepEqual(made(), Array(sig === 'o' ? 1 : 2).fill(['deleteTexture', 'deleteFramebuffer']).flat(), sig);
      s.print.reset('paint', 1);
      if (sig !== '3333') continue;
      // (the stage laid anew, as the figure begins to open and goes over to the picture of its one tile: the picture that stands on it as it is laid now is worn at once)
      whole(makeOpen(decode('k=3333')));
      s.next(); s.next();
      s.print.unfold({ t: 1, tile: 0 });
      assert.deepEqual([s.next(), s.next(), s.next()].map((r) => r.worn.map(([how]) => how)), [['canvas'], [], ['bytes']], sig);
    }
    // (the Ripples and the Waves run too, each by an engine of its own; the strands are drawn anew only where a hand has asked for another picture, and it is not to wait)
    for (const [kind, by, how] of [['waves', 'waves-gl', ['canvas', undefined, 'bytes']], ['fields', 'fields-gl', ['canvas', undefined, 'bytes']], ['pebbles', 'chain-gl', ['canvas', 'canvas', 'canvas']]]) {
      const s = painter('3333', { kind, by });
      assert.deepEqual([s.next(), s.next(), s.next()].map((r) => r.worn[0]?.[0]), how, kind);
    }
  } finally {
    if (vendor) Object.defineProperty(globalThis.navigator, 'vendor', vendor); else delete globalThis.navigator.vendor;
    Object.assign(globalThis, had);
  }
}));

test('a still print whose picture is painted apart, beside the scissors, is read from its canvas after one that ran there, and not from what that has left', () => onTheClock(() => {
  // (a link followed in the same tab, from the Jets to a Weave with the scissors on: until Tue 29 Dec 2026 the shape kept the last picture of the Jets, in WebKit, for as long as the scissors were on. Seen by a reader before it was live)
  const vendor = Object.getOwnPropertyDescriptor(globalThis.navigator, 'vendor'), had = { document: globalThis.document, getComputedStyle: globalThis.getComputedStyle };
  Object.defineProperty(globalThis.navigator, 'vendor', { value: 'Apple Computer, Inc.', configurable: true });
  try {
    for (const [sig, kind] of [['2222', 'weave'], ['*442', 'pebbles'], ['xx', 'weave']]) {
      const s = painter(sig, { drawApart: () => true });
      assert.deepEqual([s.next(), s.next(), s.next(), s.next()].at(-1).worn.map(([how]) => how), ['bytes'], `${sig}: the Jets run`);
      s.page.view.m = decode(`k=${sig}`); s.page.print.kind = kind; s.page.layout.decomposing = true; s.print.reset('paint', 1);
      const [a, b] = [s.next(), s.next()];
      assert.deepEqual([...a.worn, ...b.worn].map(([how]) => how), ['canvas', 'canvas'], `${sig}: and then ${kind}, with the scissors on`);
    }
  } finally {
    if (vendor) Object.defineProperty(globalThis.navigator, 'vendor', vendor); else delete globalThis.navigator.vendor;
    Object.assign(globalThis, had);
  }
}));
