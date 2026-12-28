import { countView, openSite, openView } from '../../lib/budget-run.mjs';
import { NUMBERS } from '../../lib/budget.mjs';
import { baseFor, browser, errors, ok, section } from '../harness.mjs';

// ---- The budgets of a frame (tools/perf/budget.mjs, data/budgets.json) are held by what it asks for, and not by a time, which is as much the machine's: calls of the canvas and of the card, pixels, bytes, programs, lines of script. So the ruler is
// tried first: a thousand calls and 0, 2 and 6 ms are planted in each stage of a frame of the page, and pictures of so many pixels are drawn, and all of it has to be found, in its frame and in no other. The page is at rest meanwhile,
// in a print that then asks for nothing. (With a stand-in for the page the same is tried in test/frame-count.test.js)

/** In the page: what is planted, stage by stage. → { stage: { calls: [with 0, 1000 and 0 planted], took: [with 0, 2 and 6 ms planted, the least of five frames] } } */
async function planted() {
  const W = window.__w, C = window.__count, S = window.__step, two = document.createElement('canvas').getContext('2d'), gl = document.createElement('canvas').getContext('webgl2'), out = {};
  let n = 0, ms = 0;
  const work = () => { const t = W.realNow(); for (let i = 0; i < n; i++) { two.lineTo(i, i); gl.uniform1f(null, i); } while (W.realNow() - t < ms); };
  const message = () => { const ch = new MessageChannel(); ch.port1.onmessage = work; ch.port2.postMessage(0); }, STAGES = {
    'the hand\'s event': work, 'a timer': () => setTimeout(work, 5), 'the browser\'s frame': () => requestAnimationFrame(work), 'a task of the scheduler\'s': () => scheduler.postTask(work), 'a channel\'s message': message, 'a task that a frame leaves': () => requestAnimationFrame(() => scheduler.postTask(message)),
  };
  for (const [stage, way] of Object.entries(STAGES)) {
    const calls = [], took = [];
    for (n of [0, 1000, 0]) { C.open(); await S.frame(way); C.beat(); const { of } = C.shut(); calls.push(`${of.paint[0]} and ${of.calls[0]}`); }
    for (ms of [0, 2, 6]) { let least = Infinity; for (let k = 0; k < 5; k++) { const [sync, task] = await W.frame(way, { skipGpuSync: true }); least = Math.min(least, sync + task); } took.push(least); }
    ms = 0; out[stage] = { calls, took };
  }
  return out;
}

/** In the page: a piece of 100 by 50 px drawn on a canvas of its own, once, three times over itself, and cut by the scissors: how many pixels are counted, and what of the card's state is another afterwards. */
async function covered() {
  const C = window.__count, c = document.createElement('canvas'), gl = c.getContext('webgl2', { preserveDrawingBuffer: true }), p = gl.createProgram(), out = {}; c.width = 400; c.height = 300;
  for (const [type, text] of [[gl.VERTEX_SHADER, 'in vec2 at; uniform vec2 uSize; uniform float uTurn[2]; void main() { gl_Position = vec4(2. * (at * vec2(100., 50.) + 20. + uTurn[1]) / uSize - 1., 0., 1.); }'], [gl.FRAGMENT_SHADER, 'precision highp float; out vec4 o; void main() { if (gl_FragCoord.x < 60.) discard; o = vec4(1., 0., 0., 1.); }']]) { const s = gl.createShader(type); gl.shaderSource(s, `#version 300 es\n${text}`); gl.compileShader(s); gl.attachShader(p, s); }
  gl.linkProgram(p); gl.useProgram(p); gl.viewport(0, 0, 400, 300); gl.uniform2f(gl.getUniformLocation(p, 'uSize'), 400, 300); gl.uniform1fv(gl.getUniformLocation(p, 'uTurn'), [7, 10]);
  const vao = gl.createVertexArray(), at = gl.getAttribLocation(p, 'at'); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const state = () => [gl.getParameter(gl.CURRENT_PROGRAM) === p, gl.getParameter(gl.VERTEX_ARRAY_BINDING) === vao, gl.getParameter(gl.FRAMEBUFFER_BINDING), [...gl.getParameter(gl.VIEWPORT)], gl.isEnabled(gl.BLEND), gl.isEnabled(gl.SCISSOR_TEST), gl.getParameter(gl.TEXTURE_BINDING_2D), gl.getError()].join();
  const drawn = (f, cut = false) => { gl.disable(gl.SCISSOR_TEST); gl.clear(gl.COLOR_BUFFER_BIT); if (cut) gl.enable(gl.SCISSOR_TEST); const was = state(); C.open(); C.exact(true); f(); C.beat(); const { of } = C.shut(), px = new Uint8Array(4 * 400 * 300); gl.readPixels(0, 0, 400, 300, gl.RGBA, gl.UNSIGNED_BYTE, px); let red = 0; for (let i = 0; i < px.length; i += 4) if (px[i] > 200) red++; return { px: of.px[0], red, same: state() === was }; };
  gl.clearColor(0, 0, 0, 1);
  out.once = drawn(() => gl.drawArrays(gl.TRIANGLES, 0, 6)); out.thrice = drawn(() => gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, 3));
  gl.scissor(0, 0, 70, 300); out.cut = drawn(() => gl.drawArrays(gl.TRIANGLES, 0, 6), true);
  return out;
}

section('what a frame asks for is counted to the last call: a thousand calls and 0, 2 and 6 ms that are planted in each stage of a frame of the page are found in it, so many pixels as a piece covers, and two goes through one view have the same numbers', async () => {
  const site = await openSite(await (await fetch(baseFor({ shipped: true }))).text());
  try {
    const v = await openView(browser, site, { hash: 'k=3333&print=chain&dec=0', act: '' }, 'desktop'), at = await v.page.evaluate(planted), px = await v.page.evaluate(covered);
    for (const [stage, { calls, took }] of Object.entries(at)) {
      ok(calls.join('; ') === '0 and 0; 1000 and 1000; 0 and 0', `${stage}: a thousand calls of the canvas and of the card are counted in their frame, and none in the next`, calls.join('; '));
      ok(took[0] < 0.5 && Math.abs(took[1] - took[0] - 2) < 0.5 && Math.abs(took[2] - took[0] - 6) < 0.5, `${stage}: 0, 2 and 6 ms raise the frame's time by as much`, took.map((t) => t.toFixed(2)).join(', '));
    }
    ok(px.once.px === 5000 && px.thrice.px === 15000 && px.cut.px === 2000, 'a piece of 100 by 50 px is counted as 5000, three of them over each other as 15000, and what of one lies within the scissors as 2000', [px.once.px, px.thrice.px, px.cut.px].join(', '));
    ok(px.once.red === 3500 && px.cut.red === 500 && Object.values(px).every((o) => o.same), 'and the picture is what it was, and so is the card', JSON.stringify(px));
    errors.push(...v.errors); await v.close();
    // (the print of the page's own that asks for the most different things, at rest and under a hand)
    const view = { hash: 'k=*642&print=jets&dec=0', act: '', phases: ['rest', 'drag'] }, one = await countView(browser, site, view, 'desktop'), two = await countView(browser, site, view, 'desktop'), apart = [];
    for (const [phase, cell] of Object.entries(one.cells ?? {})) for (const k of NUMBERS) { const a = cell.n[k], b = two.cells?.[phase]?.n[k]; if (k === 'lines' ? Math.abs(a - b) > 0.02 * a + 50 : a !== b) apart.push(`${phase} ${k} ${a} and ${b}`); }
    ok(one.cells?.drag.n.passes > 10 && !apart.length, 'two goes through the Jets, at rest and under a drag, have the same numbers, each of them', one.note || apart.join('; '));
    errors.push(...one.errors, ...two.errors);
  } finally { site.close(); }
}, 25);
