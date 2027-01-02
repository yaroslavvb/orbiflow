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
import { posedAs } from '../src/gl3-model.js';
import { createSurfaceQuality } from '../src/surface-quality.js';

const FRAME = 1000 / 60;

/**
 * The page's Surface with a figure on it. turn(hand): one turn of the loop -> { drawn: how often the canvas was drawn onto, said: is it
 * told as a picture }. linked: are the stage's programs there?
 */
function openSurface(t, { sig = 'ooo', linked = () => true } = {}) {
  const clock = fakeClock({ now: 1000 }).install(['timers', 'performance', 'frames']), heard = new Map(), n = { drawn: 0, told: 0 };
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
    loop: { fstate }, pacer, url: { touch() { n.told++; } }, cuts: {},
    meters: { recordFrame() {}, endStreak() {}, syncMon: { idle() {} }, getSkipLog: () => null },
  };
  const stage = parts.stage = createPageStage({ page, parts, dom: { $: (id) => (id === 'c3' ? canvas : null) } });
  const surface = createPageDraw3({
    page, stage, still: false, RGB: [[1, 0, 0]], spans: {}, ensureLayoutFresh() {}, viewOf, cutNo: () => '', getDrawing: null, shown3: () => true, touch() {},
    pageFidelity: { getLastGlRendererSeen: () => true },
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
  return { page, parts, stage, clock, fire, turn, turns, told: () => n.told };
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

// (a figure opens on the side that the eye sees, and what there is to make for its other side takes 2.5 million lines of script: under the hand that was some in each of its pictures, for seventy thousand. With a print that runs every turn is a picture, and the stage
// is never idle: until Sat 2 Jan 2027, before it was live, nothing was made there. That the page itself has it by then: test/open-side-page.test.js)
for (const [print, runs] of [['a print that stands', false], ['a print that runs', true]]) test(`turned round by a hand, the figure in ${print} has its other side made once it rests, and nothing of that while the hand turns it, or holds it still`, (t) => {
  const { page, parts, stage, fire, turns } = openSurface(t), n = { asked: 0, made: 0 }, at = (x) => ({ clientX: x, clientY: 300 }), go = (k, hand = () => {}) => turns(k, (i) => { if (runs) page.pane.dirty3 = true; hand(i); }); let isRound = false;
  parts.loop.torusPrint = { looksRound: () => { n.asked++; return isRound; } }; parts.print = { makeOpening: () => { n.made++; } };
  go(40); n.asked = 0;
  fire('pointerdown', at(400)); go(1, () => fire('pointermove', at(410)));
  go(30, (k) => { isRound ||= k === 9; fire('pointermove', at(420 + 9 * k)); }); go(40);
  assert.deepEqual(n, { asked: 0, made: 0 }, 'under the hand');
  fire('pointerup', at(681)); go(400);
  assert.deepEqual(n, { asked: 1, made: 1 }, 'once it rests, and once');
  // (an eye that is set, by a key or a link, has turned it too; and where it is the same side there is nothing to make)
  isRound = false; stage.view = { ...stage.view, az: 1 }; stage.request(); go(20);
  assert.deepEqual(n, { asked: 2, made: 1 });
});

// (a way that sets out while the figure still runs on from a flick is to open on the side that one sees once it rests: src/torus-print.js, seesBack)
test('where the eye will stand once the figure has run on from a hand, or come round by itself, is known from the moment that the hand lets go', (t) => {
  const { stage, fire, turns } = openSurface(t), off = (a, b) => (2 * Math.asin(Math.min(1, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 2)) * 180) / Math.PI, rests = () => off(stage.eyeAtRest(), stage.eye()) < 1e-3;
  turns(20); assert.ok(rests(), 'a figure at rest stays where it is');
  for (const pointerType of ['mouse', 'pen', 'touch']) for (const [what, dx, dy, bent, most] of [['straight across', 7, 1, 0, 1.5], ['aslant', 6, -5, 0, 1.5], ['in a bow', 7, -5, 0.5, 20]]) {
    let x = 400, y = 300; const at = () => ({ pointerType, clientX: x, clientY: y });
    fire('pointerdown', at()); turns(14, (k) => { x += dx; y += dy + bent * (k + 1); fire('pointermove', at()); }); fire('pointerup', at());
    turns(1); const from = stage.eye(), told = stage.eyeAtRest(); turns(8); const later = stage.eyeAtRest(); turns(600);
    const its = stage.eye(), why = `${pointerType}, ${what}: it runs on by ${off(from, its).toFixed(1)} degrees, and is ${off(told, its).toFixed(1)} from where that was told to end, and ${off(later, its).toFixed(1)} from where a little later`;
    assert.ok(off(from, its) > 40 && off(told, its) < most && off(later, its) < most && rests(), why);
  }
  stage.view = { az: -0.32, el: 0.2, zoom: 1, roll: 0 }; stage.homeAt(null); turns(2); stage.homeAt({ az: 2, el: 0.4 }, true); turns(3);
  const told = stage.eyeAtRest(); assert.ok(off(told, stage.eye()) > 60, 'on its way to another home'); turns(200); assert.ok(off(told, stage.eye()) < 1e-3 && rests());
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

// ---- the figure's own motion, which the meter asks for beside the eye's (src/surface-quality.js, look)
// Two hundred of the 1,128 pops that his devices counted from 22 to 23 Dec 2026 had no hand near them: Unfold was on its way on oo's or
// ooo's printed figure, the eye stood still, and the way was looked at as a picture at rest is: every 480 ms, and judged by the rest's limits.
const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1], triangle = { pos: new Float32Array(9), norm: new Float32Array(9), uv: new Float32Array(6), tri: new Uint16Array([0, 1, 2]) };
const sheet = { id: 'sheet', mesh: { at: () => triangle }, flat: triangle, view: I3, camera: () => I3, copies: { count: 0 } };

test('a figure that changes from picture to picture is told as moving, whoever moves it, and one that has changed once is not', (t) => {
  const { page, stage, clock, turns } = openSurface(t);
  const moves = () => { const s = stage.loopState(clock.now()); return [s.animating, s.shaping]; };
  turns(30);
  assert.deepEqual(moves(), [false, false], 'a figure at rest');
  turns(1, () => { page.pane.dirty3 = true; });
  assert.deepEqual(moves(), [false, false], 'another figure at a stroke: a step, and no way');
  turns(30);
  turns(4, () => { page.pane.dirty3 = true; });
  assert.deepEqual(moves(), [false, true], 'a slider under the hand, or a cut that opens');
  turns(12);
  assert.deepEqual(moves(), [false, false], 'and it stands again');
  // (a phone with 55 ms a picture)
  for (let i = 0; i < 4; i++) { turns(2); turns(1, () => { page.pane.dirty3 = true; }); }
  assert.deepEqual(moves(), [false, true], 'the same at eighteen pictures a second');
  turns(30);
  // Unfold on a printed shape draws on this stage, and poses no figure anew: its way is the journey's
  page.view.m = null;                                        // (nothing of the page is posed from here on)
  stage.setPose(posedAs('sheet', [0, 0, 0], 1));
  const way = (at) => stage.setTorusUnfold({ shape: sheet, t: 1 - at, tile: 0, zoom: 1 }), step = () => { clock.tick(FRAME); stage.render(clock.now()); };
  way(0); step(); clock.tick(300); step();
  assert.deepEqual(moves(), [false, false]);
  for (let i = 1; i <= 5; i++) { way(i / 100); step(); }
  assert.deepEqual(moves(), [false, true], 'the way of Unfold');
  clock.tick(300); step();
  for (let i = 0; i < 6; i++) { way(0.05); step(); }
  assert.deepEqual(moves(), [false, false], 'a print that is told anew where it stands (a flow, a zoom of the pattern) moves no figure');
});

test('the look at the Surface is told of either motion, and the rest after it waits for its handles', (t) => {
  const clock = fakeClock({ now: 1000 }).install(['timers', 'performance']), asked = [], does = { animating: false, shaping: false };
  t.after(() => clock.uninstall());
  let looked = 0;
  const stage = { loopState: () => does, handleStats: () => { looked++; return null; } }, m = { kind: 'H' };
  const quality = createSurfaceQuality({
    page: { view: { m } }, c3El: { width: 800, height: 600 }, getStage: () => stage, getSkipLog: () => null, isShown3: () => true, isDark: () => true, isPageHiddenNow: () => false,
    guests: { active: () => false, view: () => null },
    meter: { fidelity: { observeSurfaceAlias() {} }, clearSurfaceProbe() {}, maybeScheduleSurfaceProbe: ({ moving }) => { asked.push(moving); } },
  });
  for (const [animating, shaping] of [[false, false], [true, false], [false, true], [true, true]]) { Object.assign(does, { animating, shaping }); quality.look({ t: clock.now(), m, stage, shown2Now: false, fstate: {} }); }
  assert.deepEqual(asked, [false, true, true, true]);
  clock.tick(200);
  assert.equal(looked, 1, 'the handles are looked at once the eye stands, as before');
});

test('two fingers that have pinched the figure, and go on together, take it along: the address hears of that, though it is neither turned nor any nearer by it', (t) => {
  const F = openSurface(t), say = (type, e, x) => [-e, e].forEach((d, i) => F.fire(type, { pointerId: i + 1, pointerType: 'touch', clientX: 380 + x + d, clientY: 300 }));
  F.turns(4); say('pointerdown', 60, 0); F.turns(10, (i) => say('pointermove', 63 + 3 * i, 0)); F.turns(60); const was = F.stage.view, told = F.told(); F.turns(10); assert.equal(F.told(), told, 'at rest it hears nothing');
  F.turns(10, (i) => say('pointermove', 90, 6 + 6 * i)); F.turns(60); const is = F.stage.view;
  assert.deepEqual([is.zoom, is.az, is.el, is.roll], [was.zoom, was.az, was.el, was.roll]); assert.ok(is.x - was.x > 0.15 && F.told() > told, `${is.x - was.x} aside, told ${F.told() - told} times`);
});
