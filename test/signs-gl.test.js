// signs-gl.test.js — the signs of a figure in a picture that the stage exposes (src/signs-gl.js): each drawn at its place in every moment, and its
// way drawn among the figure's, as long and in the direction that it went. (How they look, and how near a whole exposure comes to the light of
// sharp pictures, is measured in a browser: tools/check/sphere3d/on-a-turn-of-the-3d-figure-its-marks-are-smeared-as-the.mjs.)
import test from 'node:test';
import assert from 'node:assert/strict';

import fs from 'node:fs';
import { createSigns, signLook } from '../src/signs-gl.js';
import { createFigureNames } from '../src/gl3-names.js';
import { createStage3 } from '../src/gl3.js';
import { createMotionPacer } from '../src/vendor/motion/motion-60hz.js';
import { makeModel, parseSignature, piecesOf, cutsOf } from '../src/model.js';
import { build } from '../src/figure-layout.js';
import { pose } from '../src/figure.js';
import { createProxyMockGl } from './_gl-mock.js';
import { fakeClock } from './_clock.js';
import { swapGlobals } from './_dom.js';
import { eyeAt } from './_eye.js';

const W = 800, H = 600;

/** The signs on a card that draws nothing, with what it was asked to draw: each square's uniforms as they stood. pictures: how many looks were drawn into the texture;  sheet: that, as { size, laid: the last picture put there }. dense: the screen's; pixel(part): what a pixel of a canvas has. */
function onCard(run, { dense = 2, pixel = () => [0, 0, 0, 0] } = {}) {
  const gl = createProxyMockGl(), drawn = [], now = {}, counts = { pictures: 0 };
  for (const f of ['uniform4f', 'uniform3f', 'uniform2f', 'uniform1f']) gl[f] = (u, ...v) => { now[u.name] = v; };
  gl.uniformMatrix4fv = (u, _, m) => { now[u.name] = [...m]; };
  gl.useProgram = (p) => { now.program = p; };
  gl.drawArrays = () => { drawn.push({ ...now }); };
  const sheet = { size: null, laid: null };
  gl.texSubImage2D = (_, lod, x, y, w, h, format, type, laid) => { counts.pictures++; Object.assign(sheet, { laid, w, h }); };
  gl.texStorage2D = (_, n, format, ...size) => { sheet.size = size; };
  let part = null;
  const g = new Proxy({ canvas: { width: 0, height: 0 }, measureText: (s) => ({ width: 8 * s.length }), setTransform() { part = 'words'; }, fillText() { if (this.shadowColor === '#fff') part = 'glow'; }, getImageData: (x, y, w, h) => ({ data: Uint8ClampedArray.from({ length: 4 * w * h }, (_, i) => pixel(part)[i % 4]) }) }, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  const page = swapGlobals({ window: { devicePixelRatio: dense }, document: { createElement: () => ({ getContext: () => g, style: {}, append() {}, remove() {}, getBoundingClientRect: () => ({ top: 0, bottom: 14 }) }), documentElement: {}, body: { append() {} } }, getComputedStyle: () => ({ fontFamily: 'sans-serif', getPropertyValue: () => '#131317' }), Path2D: class {} });
  const u = (...names) => Object.fromEntries(names.map((name) => [name, { name }])), program = { p: 'signs', u: u('uAt', 'uCell', 'uLeft', 'uSigns') };
  const hull = { p: 'hull', u: u('uVP', 'uVPs', 'uBall', 'uPrevBall', 'uBack', 'uRight', 'uUp', 'uHalf', 'uStepScale', 'uOut') };
  try { const signs = createSigns(gl); signs.give(program); run({ signs, drawn, counts, hull, sheet }); } finally { page.restore(); }
}
const two = [{ look: signLook({ sym: 3, ink: '#e69f00' }), left: 1 }, { look: signLook({ sym: 2, text: 'A2' }), left: 0.3 }];
const close = (a, b, says) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-4, `${says}: ${a} for ${b}`));

test('a sign is laid about its place in the pane, as much of it as there is, and one behind the eye is not', () => onCard(({ signs, drawn, counts }) => {
  signs.paint(two, [200, 150, 600, 450], W, H);
  assert.equal(drawn.length, 2);
  close(drawn[0].uAt.slice(0, 2), [-0.5, 0.5], 'a quarter across and down');
  close(drawn[1].uAt.slice(0, 2), [0.5, -0.5], 'three quarters');
  assert.deepEqual(drawn.map((d) => d.uLeft[0]), [1, 0.3]);
  assert.equal(counts.pictures, 2, 'a picture for each look');
  signs.paint(two, [210, 150, NaN, NaN], W, H);
  assert.equal(drawn.length, 3, 'the one without a place has nothing');
  assert.equal(counts.pictures, 2, 'and what was drawn once is not drawn again');
  signs.night = true;
  signs.paint(two, [210, 150, 1, 1], W, H);
  assert.equal(counts.pictures, 4, 'by night it has other colours');
  signs.paint([{ ...two[0], left: 0.01 }], [210, 150], W, H);
  assert.equal(drawn.length, 5, 'and what has faded away is not drawn');
}));

test('its way among the figure\'s: a square from where it was to where it is, that says how far it went', () => onCard(({ signs, drawn, hull }) => {
  for (const [dx, dy] of [[30, 0], [0, -24], [18, 24], [-40, 9], [0, 0]]) {
    drawn.length = 0;
    signs.ways(hull, two.slice(0, 1), [300 - dx, 200 - dy], [300, 200], W, H, [2 * W / 2, 2 * H / 2], 0.25);
    const [d] = drawn, says = `a way of ${dx}, ${dy}`;
    assert.equal(d.program, 'hull');
    /** A corner of the square as the program has it: where the one matrix and the other put it, in px of the pane, and is it left where the sign was? */
    const corner = (x, y) => {
      const put = (m) => [((m[0] * x + m[4] * y + m[12]) * W) / 2, (-(m[1] * x + m[5] * y + m[13]) * H) / 2], a = put(d.uVP), b = put(d.uVPs), way = [a[0] - b[0], a[1] - b[1]];
      const n = [d.uRight[0] * x + d.uRight[1] * y, d.uUp[0] * x + d.uUp[1] * y];
      return { way, at: n[0] * way[0] - n[1] * way[1] < 0 ? b : a };
    };
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map((c) => corner(...c));
    for (const { way } of corners) close(way, [dx, dy], says);
    // (what it covers: the round of the sign wherever it stood on the way, at least)
    const along = Math.hypot(dx, dy) || 1, [ex, ey] = [dx / along || 0, dy / along || 0], mid = [300 - dx / 2 - W / 2, 200 - dy / 2 - H / 2];
    const across = corners.map(({ at }) => [(at[0] - mid[0]) * ex + (at[1] - mid[1]) * ey, (at[0] - mid[0]) * -ey + (at[1] - mid[1]) * ex]);
    if (dx || dy) assert.ok(Math.max(...across.map((c) => c[0])) > along / 2 + 6 && Math.min(...across.map((c) => c[0])) < -along / 2 - 6 && Math.max(...across.map((c) => c[1])) > 6, says);
    assert.deepEqual([d.uHalf, d.uStepScale], [[W, H], [0.25]], 'told in px of the picture that is smeared, a quarter of it at a time');
  }
}));

// (A phone's screen has 2.4 to 3 pixels to a css px, and their pictures had two: the names went soft as a turn began, and sank by up to 0.7 css px. Sun 27 Dec 2026)
test('their pictures are as fine as the screen, within bounds, and made anew where the page comes to one that is finer', () => {
  for (const [dense, fine] of [[1, 2], [2, 2], [2.44, 2.44], [3, 3], [3.5, 3]]) onCard(({ signs, drawn, counts, sheet }) => {
    signs.paint(two.slice(0, 1), [200, 150], W, H);
    assert.deepEqual(sheet.size, [512, 256].map((v) => Math.round(fine * v)), `a screen of ${dense}`);
    // (as large on the page, whatever it is drawn with)
    const [, , w, h] = drawn[0].uAt; assert.ok(Math.abs(w * W - 29) < 1 && Math.abs(h * H - 36) < 1 && Math.abs(sheet.h / fine - 36) < 1, `${w * W} by ${h * H}`);
    globalThis.window.devicePixelRatio = 1; const was = counts.pictures;
    signs.paint(two.slice(0, 1), [200, 150], W, H);
    assert.equal(counts.pictures - was, fine > 2 ? 1 : 0, `from ${dense} to 1`);
  }, { dense });
});

// (A canvas that is read keeps a colour times how much of it there is, rounded down. The glow of a name, the page's own dark ground laid twice, came out up to four levels darker than that ground: a shade round every name that moved)
test('the glow round a name has the whole of its colour, however little of it there is', () => {
  for (const a of [4, 20, 81, 174, 209]) onCard(({ signs, sheet }) => {
    signs.paint(two.slice(1), [200, 150], W, H);
    const laid = [...sheet.laid.slice(0, 4)], ground = [19, 19, 23];
    assert.equal(laid[3], a);
    // (over the ground it is the ground)
    ground.forEach((v, k) => assert.ok(Math.abs(laid[k] + (1 - a / 255) * v - v) <= 0.51, `${a} of 255: ${laid}`));
  }, { pixel: (part) => (part === 'glow' ? [255, 255, 255, a] : [0, 0, 0, 0]) });
});

test('until the card has made what they are drawn with, and where the page has no canvas to draw them on, nothing is drawn', () => {
  onCard(({ signs, drawn, hull }) => { signs.give(null); signs.paint(two, [1, 1, 2, 2], W, H); signs.ways(hull, two, [1, 1, 2, 2], [1, 1, 2, 2], W, H, [1, 1]); assert.equal(drawn.length, 0); });
  onCard(({ signs, drawn }) => { document.createElement = () => ({}); signs.paint(two, [1, 1, 2, 2], W, H); assert.equal(drawn.length, 0); });
});

test('on the Surface: a frame that is exposed has its signs in every moment, with their elements put away, and the next still has the elements again', () => {
  const clock = fakeClock({ now: 1000 }).install(['timers', 'performance', 'frames']), gl = createProxyMockGl(), layer = { style: {}, children: [], appendChild(el) { this.children.push(el); } };
  const g = new Proxy({ canvas: {}, measureText: () => ({ width: 9 }), getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(4 * w * h) }) }, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  const element = () => ({ style: {}, dataset: {}, classList: { contains: () => false }, insertAdjacentHTML() {}, remove() {}, getContext: () => g });
  const page = swapGlobals({ window: { devicePixelRatio: 1, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) }, document: { createElement: element, documentElement: element(), body: {}, getElementById: () => null, querySelector: () => null }, getComputedStyle: () => ({ fontFamily: 'sans-serif', getPropertyValue: () => '#ffffff' }), Path2D: class {} });
  let program = null, signs = 0;
  gl.useProgram = (p) => { program = p; };
  gl.drawArrays = () => { if (program?.uniforms?.some((name) => name.startsWith('uSigns'))) signs++; };
  try {
    const canvas = { width: 0, height: 0, clientWidth: W, clientHeight: H, style: {}, addEventListener() {}, setAttribute() {}, getAttribute: () => null, hasAttribute: () => false, closest: () => null, getBoundingClientRect: () => ({ left: 0, top: 0, width: W, height: H }), getContext: (k) => (k === 'webgl2' ? gl : null) };
    gl.canvas = canvas;
    const S = createStage3(canvas, layer, { loop: { request() {} }, pacer: createMotionPacer({ rate: '60hz' }) }), m = makeModel(parseSignature('3333')), v = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) };
    S.setPose(pose(build(v), v), { color: () => [0.9, 0.6, 0], name: () => '', order: (f) => m.st.orders[f], port: () => null, twisting: null, selected: new Set(), loop: null, cutNo: () => '', cutSide: () => -1, guest: false });
    for (let i = 0; i < 4; i++) { clock.tick(17); S.render(clock.now()); }
    const A = { ...S.view }, B = { ...A, az: A.az + 0.12 }, shown = () => (layer.style.visibility === 'hidden' ? 0 : layer.children.filter((el) => el.style.visibility !== 'hidden').length);
    S.expose(B);
    const at = layer.children.map((el) => el.style.transform), n = shown();
    assert.ok(n >= 2, `${n} of its four cone points are seen`);
    signs = 0;
    S.expose(B, A);
    const { moments, blurActive } = S.blurInfo();
    assert.ok(blurActive && moments >= 1);
    assert.deepEqual([signs, shown(), S.markInfo().smeared], [n * moments, 0, n], 'each in every moment, and no element over them');
    signs = 0;
    S.expose(B);
    assert.deepEqual([signs, shown(), S.markInfo().smeared], [0, n, 0]);
    assert.deepEqual(layer.children.map((el) => el.style.transform), at, 'where they stood');
  } finally { page.restore(); clock.uninstall(); }
});

// (The yellow plate of a chosen name is set aside by the margin of its element. In a moving picture it stood 6 px right of that and 3 below: two chosen names leapt as a turn began, and back as it ended. Sun 27 Dec 2026)
test('a name stands in a moving picture where its element does at rest, a chosen one with its plate among them', () => {
  const margin = fs.readFileSync(new URL('../src/page.css', import.meta.url), 'utf8').match(/\.fig-label\.is-on \{[^}]*margin: (-?\d+)px (-?\d+)px/).slice(1).map(Number);
  const layer = { style: {}, children: [], appendChild(el) { this.children.push(el); } }, page = swapGlobals({ document: { createElement: () => ({ style: {}, insertAdjacentHTML() {}, remove() {} }) } });
  try {
    const m = makeModel(parseSignature('3333')), v = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) }, names = createFigureNames(layer, 0.5), eye = eyeAt(0, [0, 0], 12);
    const deco = { color: () => [0.9, 0.6, 0], name: (f) => 'PQRS'[f] + 3, order: (f) => m.st.orders[f], port: () => null, selected: new Set(['f0', 'f1']), loop: null, cutNo: () => '', cutSide: () => -1 };
    names.look(eye, W, H, null); names.tell(pose(build(v), v), deco, 2, null); names.place(false);
    const { list, at } = names.signs(), stands = at(eye, null), chosen = list.filter(({ look }) => look.plate === 'is-on').length;
    assert.ok(list.length >= 3 && chosen >= 1 && chosen < list.length, `${list.map(({ look }) => look.text + (look.plate ? '*' : ''))}`);
    list.forEach(({ look }, i) => {
      const [x, y] = layer.children[i].style.transform.match(/translate3d\((-?[\d.]+)px, (-?[\d.]+)px/).slice(1).map(Number), [up, left] = look.plate ? margin : [0, 0];
      assert.ok(Math.abs(stands[2 * i] - x - left) <= 0.13 && Math.abs(stands[2 * i + 1] - y - up) <= 0.13, `${look.text}: ${stands.slice(2 * i, 2 * i + 2)} for ${x + left}, ${y + up}`);
    });
  } finally { page.restore(); }
});
