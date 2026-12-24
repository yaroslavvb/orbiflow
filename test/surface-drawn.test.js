// A turn of the Surface's stage is a picture where the stage drew one, and nowhere else.
//
// His ask of Wed 23 Dec 2026, 22:53: "go through the telemetry and look at the hitches and pops. Try to come up with some common causes
// and go ahead and fix them." His laptop had counted the Surface empty and full again under a hand that held the figure: six times in nine
// seconds, with ooo's figure whole on the screen all the while. A hand that holds still keeps the stage's turns, and nothing is drawn in
// them; the page took each turn for a picture and looked at it, and a canvas whose picture has gone to the screen reads empty.
//
// The class: every turn that the stage takes (a hand that turns the figure, one that holds it still, one that has let go; a mouse, a
// finger, a wheel; a figure made anew, and one whose programs are not there yet), with the stage as page-stage.js makes it and the page's
// own drawing of it (page-draw3.js), on a WebGL that counts what is drawn onto the canvas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createProxyMockGl } from './_gl-mock.js';
import { fakeClock } from './_clock.js';
import { swapGlobals } from './_dom.js';
import { createPageState } from '../src/page-state.js';
import { createPageStage } from '../src/page-stage.js';
import { createPageDraw3 } from '../src/page-draw3.js';
import { createMotionPacer } from '../src/vendor/motion/motion-60hz.js';
import { makeModel, parseSignature, piecesOf, cutsOf } from '../src/model.js';
import { build } from '../src/figure-layout.js';

const FRAME = 1000 / 60;

/**
 * The page's Surface with a figure on it. turn(hand): one turn of the loop -> { drawn: how often the canvas was drawn onto, said: is it
 * told as a picture }. linked: are the stage's programs there?
 */
function openSurface(t, { sig = 'ooo', linked = () => true } = {}) {
  const clock = fakeClock({ now: 1000 }).install(['timers', 'performance', 'frames']), heard = new Map(), n = { drawn: 0 };
  const gl = createProxyMockGl(), LINKED = 0x91B1, ask = gl.getProgramParameter;
  gl.getExtension = (name) => (name === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: LINKED } : {});
  gl.getProgramParameter = (p, what) => (what === LINKED ? linked() : ask(p, what));
  let target = null;
  gl.bindFramebuffer = (_, f) => { target = f; };
  for (const f of ['drawElements', 'drawArrays', 'drawArraysInstanced', 'drawElementsInstanced']) gl[f] = () => { if (!target) n.drawn++; };
  const canvas = {
    width: 0, height: 0, style: {}, parentElement: null, setAttribute() {}, setPointerCapture() {}, releasePointerCapture() {},
    addEventListener: (type, f) => heard.set(type, [...(heard.get(type) || []), f]),
    getContext: (k) => (k === 'webgl2' ? gl : null), getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
  };
  gl.canvas = canvas;
  const globals = swapGlobals({ window: { devicePixelRatio: 2, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) } });
  t.after(() => { clock.uninstall(); globals.restore(); });

  const page = createPageState(), fstate = { drewSurface3: false }, pacer = createMotionPacer({ rate: '60hz' });
  page.view.m = makeModel(parseSignature(sig));
  const viewOf = () => ({ orders: page.view.m.st.orders, pieces: piecesOf(page.view.m), cuts: cutsOf(page.view.m) });
  page.layout.decomposing = false;
  page.figure.L = page.figure.now3 = build(viewOf());
  const parts = {
    loop: { fstate }, pacer, url: { touch() {} }, cuts: {},
    meters: { recordFrame() {}, endStreak() {}, syncMon: { idle() {} }, getSkipLog: () => null },
  };
  const stage = parts.stage = createPageStage({ page, parts, dom: { $: (id) => (id === 'c3' ? canvas : null) } });
  const surface = createPageDraw3({
    page, stage, still: false, RGB: [[1, 0, 0]], spans: {}, ensureLayoutFresh() {}, viewOf, cutNo: () => '', getDrawing: null, shown3: () => true, touch() {},
    pageFidelity: { getLastGlRendererSeen: () => true }, fstate,
  });
  const fire = (type, own) => { for (const f of heard.get(type) || []) f({ type, pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, timeStamp: clock.now(), preventDefault() {}, stopPropagation() {}, ...own }); };
  function turn(hand = null) {
    clock.tick(FRAME);
    hand?.();
    fstate.drewSurface3 = false; n.drawn = 0;
    surface.renderSurface({ t: clock.now(), pace: pacer.step(clock.now(), { policy: 'catch' }) });
    return { drawn: n.drawn, said: fstate.drewSurface3 };
  }
  const turns = (k, hand) => Array.from({ length: k }, (_, i) => turn(hand && (() => hand(i))));
  return { page, stage, clock, fire, turn, turns };
}
const drawnIn = (all) => all.filter((x) => x.drawn > 0).length, held = (all, what) => { for (const [i, x] of all.entries()) assert.equal(x.said, x.drawn > 0, `${what}, turn ${i}: ${x.drawn} drawings onto the canvas, told as ${x.said ? 'a picture' : 'none'}`); return drawnIn(all); };

for (const pointerType of ['mouse', 'touch', 'pen']) test(`under a ${pointerType} that turns the figure, holds it still and lets it go, what is told as a picture is what was drawn`, (t) => {
  const { fire, turns } = openSurface(t);
  let x = 400;
  const at = () => ({ pointerType, clientX: x, clientY: 300 });
  assert.ok(held(turns(12), 'the figure comes up') >= 1);
  fire('pointerdown', at());
  assert.ok(held(turns(20, () => { x += 6; fire('pointermove', at()); }), 'the hand turns it') >= 18);
  turns(40);                                     // (a finger's turn is played out, and the last blurred picture is followed by a sharp one)
  const still = turns(90);
  assert.equal(drawnIn(still), 0, 'nothing is drawn while it holds still');
  held(still, 'the hand holds it still');
  assert.ok(held(turns(12, () => { x -= 9; fire('pointermove', at()); }), 'and turns it again') >= 10);
  fire('pointerup', at());
  assert.ok(held(turns(60), 'it runs on') >= 20);
  held(turns(600), 'and comes to rest');
});

test('a wheel over the figure, and a figure made anew in one turn or in every turn', (t) => {
  const { page, fire, turn, turns } = openSurface(t);
  turns(12);
  assert.ok(held(turns(20, () => fire('wheel', { deltaX: 12, deltaY: 5, deltaMode: 0, clientX: 400, clientY: 300 })), 'a wheel turns it') >= 18);
  held(turns(200), 'its run');
  const once = turn(() => { page.pane.dirty3 = true; });
  assert.ok(once.drawn > 0 && once.said, 'a figure made anew is a picture');
  held(turns(30), 'and the turns that the stage keeps for the next one are none');
  assert.equal(held(turns(30, () => { page.pane.dirty3 = true; }), 'a slider under the hand'), 30);
});

test('a figure under a sheet is no picture', (t) => {
  const { page, stage, turns } = openSurface(t);
  turns(12);
  stage.veil(true);
  assert.equal(held(turns(10, () => { page.pane.dirty3 = true; }), 'under a sheet'), 0);
  stage.veil(false);
  assert.ok(held(turns(10), 'seen again') >= 1);
});

test('nor one that waits for its programs', async (t) => {
  let there = false;
  const { clock, turns } = openSurface(t, { linked: () => there });
  assert.equal(held(turns(10), 'the programs are being linked'), 0);
  there = true;
  await clock.run(200);
  assert.ok(held(turns(10), 'they are there') >= 1);
});
