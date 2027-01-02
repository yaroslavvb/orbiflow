// fluid-gl-canvas.test.js — the size of the engine's canvas (src/fluid-gl-canvas.js), which is a question to the card, and what a picture is painted on that cannot have it yet.
//
// His ask of Wed 23 Dec 2026: "Look at the fn-telemetry to see problems with rendering speed, drops in frames, hitches, fix the most impactful problems". On Wed 30 Dec a wheel on ∗442 in the Jets lost 106 pictures in five seconds on his laptop. Its card was 33 and then 74 ms behind, the picture was made softer for
// that, twice, and each time the page stood for 64 and 53 ms: for the size of the smaller canvas.
//
// The engine itself runs here, on a card that draws nothing and keeps what each draw wrote into (_fluid-card.js). What the whole page asks is in tab-asks.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { flatEngine } from './_fluid-card.js';
import { theLine } from '../src/card-line.js';
import { installCanvas } from '../src/fluid-gl-canvas.js';
import { buildFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { makeModel, parseSignature } from '../src/model.js';
import { resetFlags, setFlags } from '../src/flags.js';
import { SOFTER } from '../src/plan-late.js';

/** The engine with a surface up, and the page's line to its card, which is behind (`late`) until it is told that it is not. picture(how): a step and its picture; what it was drawn into, by whom it was sized. */
function stand(t, sig, { bloom = false } = {}) {
  const m = makeModel(parseSignature(sig)), piece = buildFluidDomain(m), told = { asked: 0, blits: [], cleared: 0 }, e = flatEngine('desktop', undefined, undefined, null, { askPicture: () => { told.asked++; } }), [W, H] = e.size, picToDom = picToDomMatrix(m, piece), { gl, canvas } = e;
  globalThis.WebGL2RenderingContext = class { drawArrays() {} };
  const pane = new WebGL2RenderingContext(); theLine.hears(pane);
  t.after(() => { theLine.cameTo(theLine.end()); delete globalThis.WebGL2RenderingContext; resetFlags(); e.restore(); });
  resetFlags(); setFlags({ 'fluid.bloom': bloom });
  let into = null, sized = [];
  const bind = gl.bindFramebuffer, onto = {};
  gl.bindFramebuffer = (what, f) => { bind(what, f); into = f; if (what !== gl.DRAW_FRAMEBUFFER) onto.read = f; if (what !== gl.READ_FRAMEBUFFER) onto.draw = f; };
  gl.blitFramebuffer = (...a) => { told.blits.push({ from: onto.read?.tex?.w, onto: onto.draw, size: [a[2], a[3]], to: [a[6], a[7]] }); };
  // (a canvas that is given a size is asked how large it is: each of the two is a question)
  for (const side of ['width', 'height']) { let is = canvas[side]; Object.defineProperty(canvas, side, { get: () => is, set(v) { is = v; sized.push(v); }, configurable: true }); }
  e.f.setDomain(piece, { preserve: false, burst: false, chart: m.kind === 'E' ? 'plane' : 'disc' });
  const own = m.kind === 'H' ? { chart: 'disc' } : { chart: 'plane', scaleE: 90 };
  return {
    ...e, W, H, told, begins: () => { theLine.pictureBegins(); },
    /** The card has more to do than there is time for; or it is through with all of it. */
    late() { pane.drawArrays(4, 0, 3); }, through() { theLine.cameTo(theLine.end()); },
    picture(how = {}) {
      e.draws.length = told.blits.length = sized.length = 0;
      e.f.step(1 / 60); e.wait(16);
      e.f.render({ W, H, dpr: 2, zoom: 1, dark: true, jets: true, picToDom, ...own, ...how });
      return { sized: sized.slice(), canvas: [canvas.width, canvas.height], onCanvas: e.draws.filter((d) => !d.into).length, blits: told.blits.slice() };
    },
  };
}

for (const [sig, bloom] of [['∗642', false], ['∗442', false], ['∗442', true], ['∗532', false]]) test(`${sig}${bloom ? ' with its glow' : ''}: a softer picture is painted on a sheet of its own size while the card is behind, and laid over the canvas; that has the size once the card is through`, (t) => {
  const S = stand(t, sig, { bloom }), { through, late, picture, begins } = S, whole = [2 * S.W, 2 * S.H], softer = whole.map((n) => Math.round(n * SOFTER[1].size));
  through();
  const first = picture();
  assert.deepEqual([first.canvas, first.onCanvas > 0, first.blits], [whole, true, []]);
  late();
  for (let i = 0; i < 3; i++) {
    const { sized, canvas, onCanvas, blits } = picture({ softer: 1 });
    assert.deepEqual([sized, canvas, onCanvas], [[], whole, 0], `picture ${i}: nothing is asked, and nothing painted past the sheet`);
    assert.deepEqual(blits, [{ from: softer[0], onto: null, size: softer, to: whole }], 'which is laid over all of the canvas');
  }
  assert.equal(S.told.asked, 0);
  // the card is through, and a picture begins with that: one more is asked for, for a view that stands may have no other
  through(); begins(); assert.equal(S.told.asked, 1);
  const then = picture({ softer: 1 });
  assert.deepEqual([then.sized, then.canvas, then.onCanvas > 0, then.blits], [softer, softer, true, []]);
  // and so on the way back, to a finer picture than the canvas has room for
  late();
  const finer = picture();
  assert.deepEqual([finer.sized, finer.canvas, finer.onCanvas, finer.blits], [[], softer, 0, [{ from: whole[0], onto: null, size: whole, to: softer }]]);
  through(); begins();
  assert.deepEqual([picture().canvas, S.told.asked], [whole, 2]);
});

test('a card that is never seen free has the sheet for a second, and then the canvas has the size all the same; a still has it at once', (t) => {
  const { picture, late, through, begins, W, H, told } = stand(t, '∗642'), softer = [2 * W, 2 * H].map((n) => Math.round(n * SOFTER[1].size));
  through(); picture(); late();
  let n = 0;
  for (; n < 200 && picture({ softer: 1 }).canvas[0] !== softer[0]; n++) { late(); begins(); late(); }
  assert.ok(n >= 60 && n <= 65, `after ${n} pictures of 16 ms`); assert.equal(told.asked, 1);
  const back = picture({ isShot: true });
  assert.deepEqual([back.canvas, back.blits], [[2 * W, 2 * H], []], 'nor is a still scaled, which is read in the turn that it is drawn in');
});

test('another pane, or the figure that wears it, has its picture on the canvas at once; and where the size is had before the step there is nothing left to ask', (t) => {
  const { picture, late, through, f, W, H, told } = stand(t, '∗642');
  through(); picture(); late();
  assert.deepEqual([picture({ W: 700, H: 500 }).canvas, picture({ W: 700, H: 500, dpr: 1 }).canvas], [[1400, 1000], [700, 500]]);
  f.fitAhead({ W, H, dpr: 2, tier: 0 });
  const after = picture();
  assert.deepEqual([after.sized, after.canvas, after.blits, told.asked], [[], [2 * W, 2 * H], [], 0]);
  // (a picture that goes back to the size that the canvas has needs no sheet, and nobody asks for one more)
  picture({ softer: 1 }); const back = picture();
  assert.deepEqual([back.sized, back.blits, back.onCanvas > 0], [[], [], true]);
});

test('there is one sheet at a time, of the size of the picture that is on it; it goes as the canvas has the size, and with a context that was taken away it is only forgotten', (t) => {
  const { gl, late, through, begins } = stand(t, '∗642'), made = [], gone = [], ctx = { gl, canvas: { width: 0, height: 0 }, askPicture() {} };
  const { createTexture, createFramebuffer } = gl;
  gl.createTexture = () => { const it = createTexture(); made.push(it); return it; }; gl.createFramebuffer = () => { const it = createFramebuffer(); made.push(it); return it; };
  gl.deleteTexture = gl.deleteFramebuffer = (it) => { gone.push(it); };
  installCanvas(ctx);
  const take = (part) => { ctx.takePaper({ W: 100, H: 50, dpr: 2, wPx: 200 * part, hPx: 100 * part }); return ctx.paper && [ctx.paper.w, ctx.paper.h]; };
  through(); assert.deepEqual([take(1), ctx.canvas], [null, { width: 200, height: 100 }]);
  late(); assert.deepEqual([take(0.8), take(0.8), made.length, take(0.5), made.length, gone.length], [[160, 80], [160, 80], 2, [100, 50], 2, 0], 'one picture and what it is drawn into by, in another size');
  through(); begins(); assert.deepEqual([take(0.5), ctx.canvas.width, gone.length], [null, 100, 2]);
  late(); take(0.8); const left = gone.length;
  ctx.losePaper(true); assert.deepEqual([ctx.paper, gone.length], [null, left], 'nothing is let go of on a context that is not there');
  assert.deepEqual([take(0.8), made.length], [[160, 80], 6], 'and the next one is made anew');
});
