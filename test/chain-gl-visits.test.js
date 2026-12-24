// chain-gl-visits.test.js: the painter of the strands on a visit after the first: what it draws for the first time while the page
// rests (src/chain-gl.js, firstDraw), where the card made some of it before (src/first-draw.js, createMet).
// (In a file of its own: that record is read once, as the page opens.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createChainGL } from '../src/chain-gl.js';
import { FLOW_CHART_FS, FLOW_CHART_VS } from '../src/chain-gl-shaders.js';
import { nameOfTexts } from '../src/first-draw.js';
import { shaderCompile } from '../src/shader-compile.js';
import { watchFirstDraws } from '../tools/lib/first-draws.mjs';
import { fakeCanvas, swapGlobals } from './_dom.js';
import { createMockGl } from './_gl-mock.js';

// (his ask of Wed 23 Dec 2026, "drops in frames, hitches": the row ended at the first draw that the card had met. A first visit that he left
// after 3.3 s kept 20 names, and on every visit from then on 25 more waited for his hand; and so after each build that changes some of the texts)
test('at rest a first draw that the card made on an earlier visit does not end the row: those behind it are made too', async (t) => {
  const box = { 'orbiflow.card': JSON.stringify({ browser: globalThis.navigator?.userAgent || '', met: [nameOfTexts(FLOW_CHART_VS, FLOW_CHART_FS) + 'light'] }) };
  const had = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => box[k] ?? null, setItem(k, v) { box[k] = v; } }, configurable: true, writable: true });
  t.after(() => { if (had) Object.defineProperty(globalThis, 'localStorage', had); else delete globalThis.localStorage; });
  let sent = 0;
  const { gl } = createMockGl({
    shaders: null, ext: 'parallel', without: ['getUniformBlockIndex', 'uniformBlockBinding'],
    own: () => ({ SRGB8_ALPHA8: 0x8c43, ARRAY_BUFFER: 0x8892, checkFramebufferStatus: () => 0x8cd5, deleteBuffer() {}, enableVertexAttribArray() {}, vertexAttribPointer() {}, vertexAttribDivisor() {}, pixelStorei() {}, scissor() {}, drawArrays() {}, flush() { sent++; } }),
  });
  const canvas = fakeCanvas({ gl, width: 1800, height: 1400, className: 'chain-gl' }), watch = watchFirstDraws(gl);
  t.after(swapGlobals({ document: { createElement: () => canvas } }).restore);
  const chain = createChainGL(fakeCanvas({ width: 1800, height: 1400, parentElement: canvas.parentElement, without: ['style', 'remove'] }), { asyncCompile: true });
  chain.foresee({ kind: 'H', chart: 'disc', cones: [{}], lines: [{}] });
  chain.open();
  for (let i = 0; i < 8 && !chain.isInitialized(); i++) { await shaderCompile.whenIdle(); await new Promise((r) => setTimeout(r, 5)); }
  chain.setVisible(true);
  watch.take(); sent = 0;
  assert.deepEqual([chain.firstDraw(), watch.take().length], [true, 1], 'the other charts\' shutter, which the card has met: there may be more');
  assert.equal(sent, 1, 'and it is sent: it draws nothing on the canvas, and stayed with the page until its next picture');
  let made = 0;
  while (made < 200 && chain.firstDraw()) made += watch.take().length;
  assert.ok(made > 20 && made < 200, `${made} more`);
});
