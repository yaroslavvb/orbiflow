// What the page's meters say of a hand that slides what Unfold has laid open (src/page-open-hand.js).
//
// Asked on Thu 24 Dec 2026 whether from the flat tile on a drag should slide the picture, he said: "Slide it". The hand is the Pattern's own there, and the Pattern stands behind the stage, out of
// sight. So the meters judged the wrong picture: of 110 pictures of an even slide, all well exposed, they counted 110 as severe ghosts, on each of the four surfaces tried in Chromium that evening, by
// px of a pane that nobody saw; and with the stage's own shutter switched off they counted no other number. How far a hand has taken what is in sight is the stage's to say (gl3.js, slid).
//
// The class: a slide, a run, a zoom and a turn on the disc, the plane and the globe; the shutter on and off; a hand that holds still, one that sets out and one that stops; a picture that leaps, one that comes home at a stroke, one
// brought so near that a piece of it fills the pane, and one that is not drawn at all. What the page's tracker makes of the looks is in open-hand-looks.test.js, and what the whole page does by its own lines in open-hand-page.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createProxyMockGl } from './_gl-mock.js';
import { fakeClock } from './_clock.js';
import { swapGlobals } from './_dom.js';
import { CELL, shapeOf } from './_open-helpers.js';
import { withPage } from './support/page-of.js';
import { createPageState } from '../src/page-state.js';
import { createPageStage } from '../src/page-stage.js';
import { createPageFidelity } from '../src/page-fidelity.js';
import { createCameraAccumulator } from '../src/camera-accumulator.js';
import { createMotionPacer } from '../src/vendor/motion/motion-60hz.js';
import { backTo, eyeLeft, farthest, printFrame, printedUnfold } from '../src/printed-unfold.js';
import { between, moved } from '../src/open-hand.js';
import { PLANES, mul } from '../src/three-planes.js';
import { posedAs } from '../src/gl3-model.js';
import { makeModel, parseSignature } from '../src/model.js';
import { torusSheet } from '../src/torus-unfold.js';
import { skinPrint } from '../src/skin-print.js';
import { torusCell } from '../src/torus-print.js';
import { createSurfaceGhosts, ghostExposureFields } from '../src/surface-ghost.js';
import { createSurfaceQuality } from '../src/surface-quality.js';
import { createFidelityTracker } from '../src/fidelity.js';
import { createFrameTravel } from '../src/frame-travel.js';
import { createPrintMeter } from '../src/fidelity-printed.js';
import { createPageOpenHand } from '../src/page-open-hand.js';
import { createSkipLogger } from '../src/skip-log.js';
import { throughCollector } from './support/visual-report.js';

const FRAME = 1000 / 60, W = 1000, H = 800;
/** The motion of the plane of that geometry that takes its middle by d to the right, and one that turns it. */
const slide = (kappa, d) => { const [c, s] = kappa > 0 ? [Math.cosh(d), Math.sinh(d)] : kappa ? [Math.cos(d), Math.sin(d)] : [1, d]; return [c, 0, s, 0, 1, 0, kappa ? (kappa > 0 ? s : -s) : 0, 0, c]; };
const turn = (a) => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1];

const S0 = { zoom: 1, off: [0, 0] };

/** The page's stage with a surface laid open on it, on a card that keeps nothing. show(hand, more): it lies so from now on; turns(n): so many turns of the loop -> what the stage says after each. */
function openStage(t, sig, { tile = 1e-9, shutter = 2 } = {}) {
  const heard = {}, clock = fakeClock({ now: 1000 }).install(['timers', 'performance', 'frames']), gl = createProxyMockGl(), pacer = createMotionPacer({ rate: '60hz', shutter }), pane = { width: W, height: H };
  const canvas = {
    width: 0, height: 0, style: {}, parentElement: null, setAttribute() {}, setPointerCapture() {}, releasePointerCapture() {}, addEventListener: (type, f) => { heard[type] = f; },
    getContext: (k) => (k === 'webgl2' ? gl : null), getBoundingClientRect: () => ({ left: 0, top: 0, ...pane }),
  };
  gl.canvas = canvas;
  const panel = { left: null }, globals = swapGlobals({
    window: { devicePixelRatio: 1, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) },
    document: { documentElement: { classList: { contains: (c) => c === 'bleed' && panel.left !== null } }, getElementById: () => null, querySelector: () => ({ getBoundingClientRect: () => ({ left: panel.left, width: 300 }) }), createElement: () => ({ getContext: () => null, style: {} }) },
  });
  t.after(() => { clock.uninstall(); globals.restore(); });
  const page = createPageState(), parts = { loop: { fstate: {} }, pacer, url: { touch() {} }, cuts: {}, meters: { recordFrame() {}, endStreak() {}, syncMon: { idle() {} }, getSkipLog: () => null } };
  const stage = parts.stage = createPageStage({ page, parts, dom: { $: (id) => (id === 'c3' ? canvas : null) } });
  const model = makeModel(parseSignature(sig)), shape = sig === 'o' ? torusSheet(model, torusCell(model, 'weave')) : sig === '**' ? printedUnfold(model, CELL) : shapeOf(model), kappa = shape.kappa ?? 0;
  const stood = { zoom: 1, off: [0, 0], goes: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
  let hand = null;
  const show = (next = hand, more = {}) => { hand = next; stage.setTorusUnfold({ t: 0, tile, zoom: 1, off: [0, 0], cell: null, cellScale: 1, lit: 1, ...more, hand, shape }); };
  stage.setPose(posedAs(shape.id, [0, 0, 0], 1));
  show();
  const turns = (n, act = () => {}) => Array.from({ length: n }, (_, i) => { clock.tick(FRAME); act(i); stage.tick(clock.now(), pacer.step(clock.now(), { policy: 'catch' })); return { ...stage.blurInfo(), slid: stage.slid(), shaping: stage.loopState(clock.now()).shaping }; });
  // (its first picture makes the figure, and its second goes through every pass with no way to go: gl3.js, warming)
  turns(6); show(); turns(6);
  /** Two fingers slide over the canvas, so many px. */
  const wheel = (deltaX, deltaY) => heard.wheel({ deltaX, deltaY, deltaMode: 0, timeStamp: clock.now(), preventDefault() {} });
  return { stage, kappa, shape, stood, show, turns, wheel, wait: (ms) => clock.tick(ms), by: (M) => show(moved(hand, M, stood)), sized: (width, height = H, beside = null) => { Object.assign(pane, { width, height }); panel.left = beside; stage.invalidateRect(); } };
}
/** The longest way that a place of the pane has gone between two pictures, CSS px: by a row of places every ten px. */
function longest(way) {
  const { back, now, then, kappa, pole } = way, to = (x, y, z) => [0, 3, 6].map((r) => back[r] * x + back[r + 1] * y + back[r + 2] * z);
  let far = 0;
  for (let i = 0; i <= W / 10; i++) for (let j = 0; j <= H / 10; j++) {
    const X = i / (W / 20) - 1, Y = j / (H / 20) - 1, x = (X - now[2]) / now[0], y = (Y - now[3]) / now[1], r = x * x + y * y;
    if (kappa && r > 0.96 ** 2) continue;
    const q = kappa > 0 ? to(...(pole ? [2 * x, 2 * y, 1 + r] : [x, y, 1])) : to(x, y, kappa ? Math.sqrt(1 - r) : 1), k = kappa > 0 ? (pole ? q[2] + 1 - r : q[2]) : 1;
    far = Math.max(far, Math.hypot((X - (q[0] / k) * then[0] - then[2]) * W, (Y - (q[1] / k) * then[1] - then[3]) * H) / 2);
  }
  return far;
}

test('how far a flat picture goes is told by the places of it that the pane shows, however near it has been brought, and wherever its middle is', () => {
  // (a tile brought twenty times nearer was said to go 500 px in a picture of a pinch, by places far outside the pane: its shutter was too short of moments, and the meter had a step that nobody saw)
  const frame = (kappa, pole, zoom, shift, camera) => ({ kappa, pole, x: (zoom * 0.94 * H) / W, y: zoom * 0.94, shift, camera });
  for (const [kappa, pole] of [[1, 1], [1, 0], [0, 1], [-1, 1]]) for (const [zoom, shift] of [[1, [0, 0]], [1, [0.3, -0.2]], [6, [0, 0]], [6, [4, 0]], [20, [0, 0]], [20, [13.5, 3]]]) {
    const cam = slide(kappa, 0.3), now = frame(kappa, pole, zoom, shift, cam);
    for (const [what, d, a, k] of [['a slide', 0.05 / zoom, 0, 1], ['a turn', 0, 0.03 / zoom, 1], ['a zoom', 0, 0, 1.05]]) {
      const way = backTo(frame(kappa, pole, zoom / k, shift.map((v) => v / k), mul(turn(a), mul(slide(kappa, d), cam))), now), px = (farthest(way) * W) / 2, far = longest(way);
      assert.ok(px <= far * 1.03 && px >= far * 0.86, `${what} of ${kappa}, ${pole}, ${zoom} times as near, its middle at ${shift}: ${px} of ${far}`);
    }
  }
  // (and no place of a disc goes farther than that is wide, where the numbers of two motions give out too: from nineteen units on the steps came out 9,000 px long, or endless)
  for (const pole of [1, 0]) for (let d = 12; d < 24; d++) for (const a of [0.3, 1, 2]) { const at = (x) => frame(1, pole, 1, [0, 0], mul(turn(a), slide(1, x))), px = (farthest(backTo(at(d), at(d + 0.05))) * W) / 2; assert.ok(px <= 0.94 * H + 1e-6, `${d} units away: ${px} px`); }
});

for (const [sig, d] of [['3333', 0.04], ['442', 0.05], ['532', 0.05], ['**', 0.05], ['o', 0.05]]) test(`how far a hand takes the open tile of ${sig} is said by the stage, its shutter open or not, and it is nowhere where the hand holds still`, (t) => {
  for (const shutter of [2, 0]) {
    const S = openStage(t, sig, { shutter }), M = slide(S.kappa, d), at = (hand, zoom = 1) => printFrame({ shape: S.shape, t: 0, tile: 1e-9, zoom, off: [0, 0], cellScale: 1, hand }, W, H);
    assert.deepEqual([S.stage.slid().stepPx, S.stage.slid().zoomPx], [0, 0], 'nobody has touched it');
    let was = null;
    for (const [i, x] of S.turns(10, () => S.by(M)).entries()) {
      const px = longest(backTo(at(was), at(was = moved(was, M, S.stood))));
      assert.ok(px > 6 && Math.abs(x.slid.stepPx - px) < 0.14 * px && (S.kappa < 0 ? x.slid.zoomPx < 0.5 * px : x.slid.zoomPx === 0), `picture ${i}: ${x.slid.stepPx} of ${px}, and ${x.slid.zoomPx} by a zoom`);   // (a small ball draws back as it turns: open-ball.js)
      assert.ok(Math.abs(x.slid.wentPx - x.slid.stepPx) < 1e-6, 'and nothing else moves it');
      assert.equal(x.screenFixed && x.blurActive, shutter > 0, 'it is exposed where the shutter is on'); assert.equal(x.shaping, false, 'and no way of Unfold\'s own goes on');
      assert.ok(shutter ? Math.abs(x.slid.openPx - x.steps * x.slid.stepPx) < 0.06 * x.slid.openPx : x.slid.openPx === 0, `picture ${i}: open for ${x.slid.openPx} px, of ${x.steps} steps of ${x.slid.stepPx}`);
      // (the Pattern is seen in it through what is left of the eye's own way, in the hyperbolic plane alone)
      if (S.kappa > 0) x.slid.throughEye.forEach((v, k) => assert.ok(Math.abs(v - eyeLeft(S.shape, S.shape.camera(1e-9))[k]) < 1e-9)); else assert.equal(x.slid.throughEye, null);
      // (one moment as fine as the canvas, while the gather has taps for all of the way. Each is spread along it, and of the strip between two mirrors they counted as one sample each until that night)
      if (shutter) assert.ok(x.moments >= 1 && x.taps >= 12 && x.samples === x.moments * x.taps && x.steps >= 1 && (x.moments > 1 || !x.small), `each of its moments is spread along the way: ${JSON.stringify(x)}`);
    }
    // (the last of them was a sharp one already, where the shutter is off, and no other is drawn while the hand holds still)
    const { draws } = S.stage.blurInfo();
    for (const x of S.turns(6)) assert.ok(shutter ? x.slid.stepPx === 0 && x.slid.openPx === 0 && x.slid.wentPx < 1e-6 && !x.blurActive : x.draws === draws, `the hand holds still: ${JSON.stringify(x)}`);
    let zoom = 1;
    for (const x of S.turns(4, () => S.show(undefined, { zoom: (zoom *= 1.05) }))) assert.ok(x.slid.zoomPx > (S.kappa < 0 ? 5 : 15) && x.slid.stepPx > (S.kappa < 0 ? 7 : 10), `it is brought nearer: ${JSON.stringify(x.slid)}`);
    // (a fast one: the shutter is open for one step of the first picture, and then for two of each. To the page's tracker that was one pace, and the light of the second picture a pop: at a phone's size at every third start)
    S.turns(4);
    if (shutter) { const [first, , third] = S.turns(3, () => S.by(slide(S.kappa, 4 * d))).map((x) => x.slid.openPx / x.slid.stepPx); assert.ok(Math.abs(first - 1) < 0.03 && third > 1.85, `open for ${first} steps, and then for ${third}`); }
    // (and what is no hand's: the tile stands elsewhere at a stroke)
    S.turns(4);
    const [leapt] = S.turns(1, () => S.show(undefined, { zoom, off: [0.02, 0] }));
    assert.ok(leapt.slid.wentPx > 4, `it has leapt by ${leapt.slid.wentPx}`);
  }
});

test('one piece of the print may fill the pane once a hand has brought what lies open so near, and at no other time', (t) => {
  // (the gap between the Pebbles of 3333 fills the pane at twelve times, and the meter said that the picture had vanished. It held its tongue after any slide as well, for as long as the picture lay so: where the stage drew nothing any more nobody said it)
  for (const sig of ['3333', '442', '532']) {
    const S = openStage(t, sig), hand = moved(null, slide(S.kappa, 0.05), S0), far = moved(null, slide(S.kappa, S.kappa < 0 ? 1.4 : 3), S0), one = (part, zoom) => { S.show(part, { zoom }); return S.turns(2).at(-1).slid.onePiece; };
    assert.deepEqual([one(null, 1), one(hand, 1), one(hand, 2), one(hand, 7), one(far, 1), one(null, 7)], [false, false, false, true, false, false], sig);
  }
});

test('what a hand holds may be taken out of the pane, and the stage says so: a pane that shows none of it is blank of right, and one that shows some of it is not', (t) => {
  // (what is held goes where the hand takes it since the morning of Fri 25 Dec 2026, page-open-hand.js, and till then a wall had kept it in the pane. A finger that begins beside the tile takes it out at the other side, and by the rim of the disc
  // it is a speck: after one second to three of that the page said that its picture had vanished)
  // (so far it is in sight still, and so far no more: of the pane, whose half is 500 px by 400, or of the disc. In sight is a twentieth of the pane, for of less a look at 32 px may see nothing)
  for (const [sig, still, out] of [['3333', 1.8, 4.5], ['ooo', 1.5, 6], ['532', 0.6, 1.2], ['442', 3.1, 5.5], ['**', 2.8, 5.5], ['o', 3.5, 5.5]]) for (const dir of [0, Math.PI / 2]) {
    const S = openStage(t, sig), at = (d, tile = 0) => { S.show(d ? moved(null, mul(turn(dir), mul(slide(S.kappa, d), turn(-dir))), S0) : null, { tile }); return S.turns(2).at(-1).slid.inSight(); };
    assert.deepEqual([at(0), at(still), at(out), at(20)], [true, true, false, S.kappa < 0 ? at(20) : false], `${sig}, toward ${dir}`);
    // (some of its copies lie where it was, and once they are all out the plane has no end)
    assert.equal(at(out, 0.9), true, sig); if (!S.kappa) assert.equal(at(40, 1 - 1e-9), true, sig);
    // (and there some places of the pane lie on it still, two and more, but no twentieth)
    if (!dir && /^(3333|442)$/.test(sig)) assert.equal(at(sig === '442' ? 4.1 : 2.8), false, sig);
  }
  // (and where the picture's own middle stands aside, or higher, it goes out that way sooner than the other)
  for (const [off, dir] of [[[0.5, 0], 0], [[0, 0.5], Math.PI / 2]]) {
    const S = openStage(t, '442'), to = (d) => { S.show(moved(null, mul(turn(dir), slide(0, d)).map((v, i) => (i % 3 < 2 ? +(i % 4 === 0) : v)), S0), { off, tile: 0 }); const [{ slid }] = S.turns(1), { x, y, width, height } = S.stage.sheetSeen(); return [slid.inSight(), x - width / 2, height / 2 - y]; };
    const [one, x, y] = to(3.2), [other] = to(-3.2), first = (dir ? y : x) > 0;
    assert.ok(Math.abs(dir ? y : x) > 40, `it stands aside: ${x}, ${y}`); assert.deepEqual([one, other], [!first, first], `${off}`);
  }
});

test('how far a hand takes it is told wherever it has it, and nothing is told where the numbers have run out', (t) => {
  for (const sig of ['3333', '442', '532', 'o']) {
    const S = openStage(t, sig), M = slide(S.kappa, 0.25), all = S.turns(S.kappa > 0 ? 40 : 24, () => S.by(M));
    // (no place of a disc has gone farther than it is wide)
    for (const [i, { slid, blurActive }] of all.entries()) assert.ok(slid.stepPx > 1 && slid.stepPx <= 2 * Math.min(W, H) && Math.abs(slid.wentPx - slid.stepPx) < 1e-3 && blurActive, `${sig}, picture ${i}: ${JSON.stringify(slid)}`);
    // (from fifteen units of the hyperbolic plane on: under Plain the picture was said to leap by the width of the disc, five times in a row. A hand goes no farther than eleven now: page-open-hand.js)
    if (S.kappa > 0) for (const { slid, blurActive } of S.turns(32, () => S.by(M)).slice(-4)) assert.deepEqual([slid.stepPx, slid.wentPx, slid.openPx, blurActive], [0, 0, 0, false], 'it is drawn sharp there');
  }
});

test('the stage answers for the picture that is there, whatever it has been told since', (t) => {
  // (with Unfold shut, or folding up, and the next picture not drawn yet, it was asked how a shape that it no longer had lay in the pane, and threw)
  for (const sig of ['3333', '442', '532', '**', 'o']) for (const since of [(S) => S.stage.setTorusUnfold(null), (S) => S.show(null, { t: 0.4, tile: 0 }), (S) => S.show(null, { zoom: 9 }), (S) => S.show(moved(null, slide(S.kappa, S.kappa < 0 ? 1.3 : 15), S0), { tile: 0 })]) {
    const S = openStage(t, sig, { tile: 0.4 }), told = () => { const { stepPx, zoomPx, openPx, wentPx, onePiece, throughEye, inSight } = S.stage.slid(), worn = S.stage.printSampling(); return { stepPx, zoomPx, openPx, wentPx, onePiece, throughEye, sight: inSight(), camera: worn.lies.camera, hand: worn.frame.hand, id: worn.frame.shape.id, size: [worn.size, worn.high] }; };
    S.stage.setTorusTile({ width: 1120, height: S.kappa ? 1120 : 2520 });
    S.turns(3, () => S.by(slide(S.kappa, 0.05)));
    const was = told();
    assert.ok(was.stepPx > 3 && was.hand && was.sight, sig); assert.deepEqual(was.size, [1120, S.kappa ? 1120 : 2520], 'and the picture that it wears is as large as it is, one way and the other');
    since(S);
    assert.deepEqual(told(), was, sig);
  }
});

test('in a pane that has another size since the picture before a hand has taken what lies open nowhere: that is another picture, and no ghost of the last', (t) => {
  // (a phone that was turned, or a panel that went, under a hand that slid: one severe ghost each time. Walks by lot found it)
  const S = openStage(t, '442'), go = () => S.turns(1, () => S.by(slide(0, 0.05)))[0];
  assert.ok(go().slid.stepPx > 6);
  S.sized(700);
  const { slid, blurActive } = go();
  assert.deepEqual([slid.stepPx, slid.wentPx, blurActive], [0, 0, false]);
  assert.ok(go().slid.stepPx > 4, 'and the next one goes on');
  // (nor has it leapt where the pane is as wide and not as high, where a panel stands beside it now, or where another surface lies there)
  const stands = () => { S.show(); return S.turns(1)[0].slid.wentPx; };
  S.turns(4); assert.equal(stands(), 0);
  S.sized(700, 500); assert.equal(stands(), 0); assert.equal(stands(), 0);
  S.sized(700, 500, 520); assert.equal(stands(), 0);
  const other = shapeOf(makeModel(parseSignature('632')));
  S.stage.setTorusUnfold({ t: 0, tile: 0.3, zoom: 1.4, off: [0.2, 0], cell: null, cellScale: 1, lit: 1, hand: null, shape: other }); assert.equal(S.turns(1)[0].slid.wentPx, 0);
});

test('a print that is a rule has no texels, on what lies open as on a closed figure', (t) => {
  const S = openStage(t, '3333'), rule = skinPrint(makeModel(parseSignature('3333')), 'quotient', { dark: true });
  S.stage.setTorusTile({ width: 2048, height: 2048 }); S.by(slide(1, 0.05)); S.turns(2);
  assert.ok(S.stage.printSampling().lies);
  S.stage.setSkin(rule); S.turns(1); assert.ok(S.stage.printSampling() === null);
});

test('at the end of Unfold, where the stage has the edges alone and the Pattern itself is brought nearer, nothing is thrown and nothing is a hand\'s', (t) => {
  // (with every zoom there, till that evening, the stage threw in the middle of the page's frame, and neither the edges nor the Pattern were drawn)
  const none = { hand: null, zoom: 1, off: [0, 0] };
  assert.equal(between(none, { ...none, zoom: 1.1, off: [0.1, 0] }, 1), null);
  // (and as the way sets out from there the hand's part is dropped, and the picture stands: it was smeared along all that the hand had done)
  assert.equal(between({ ...none, hand: moved(null, slide(1, 0.6), { zoom: 1, off: [0, 0] }) }, none, 1), null);
  for (const sig of ['3333', '442', '532']) {
    const S = openStage(t, sig, { tile: 1 });
    let zoom = 1;
    assert.equal(S.stage.edges(), null, 'it has its picture there still');
    for (const x of S.turns(5, () => S.show(null, { zoom: (zoom *= 1.05), lines: true }))) assert.deepEqual([x.slid.stepPx, S.stage.edges().exposed], [0, false], sig);
    // (and they go through a shutter where the stage is told how the Pattern went under them. They stay so whatever has it drawn again, till it is told that they stand; and that asks for no other picture by itself: page-loop.js has them sharp
    // when the Pattern is)
    const went = { by: slide(S.kappa, 0.06), zoom, off: [0, 0] }, stands = () => S.show(null, { zoom, lines: true });
    const seen = S.turns(3, () => S.show(null, { zoom, lines: true, went })).map((x) => [x.blurActive, S.stage.edges()]);
    assert.deepEqual(seen.map(([smeared, e]) => [smeared, e.exposed, e.step > 8, e.steps >= 1]), Array(3).fill([false, true, true, true]), `${sig}: ${JSON.stringify(seen)}`);
    const { draws } = S.stage.blurInfo(); S.turns(4); assert.deepEqual([S.stage.blurInfo().draws, S.stage.edges().exposed], [draws, true], `${sig}: under a hand that holds still they stay as they are`);
    S.turns(1, () => S.stage.request()); assert.deepEqual([S.stage.blurInfo().draws, S.stage.edges().exposed], [draws + 1, true]);
    S.turns(1, stands); assert.deepEqual([S.stage.edges().exposed, S.stage.edges().steps], [false, 0], sig);
  }
});

test('and as Unfold is shut nothing is thrown: the next picture has nothing that lies open, and it was asked for a hand\'s way there', (t) => {
  // (the scissors shut it, and the stage threw in the middle of the page's frame. A walk by lot found it, Fri 25 Dec 2026)
  for (const sig of ['3333', '442', '532', 'o']) for (const by of [0, 0.2]) {
    const S = openStage(t, sig, { tile: 0.4 });
    if (by) S.by(slide(S.kappa, by));
    S.turns(2); S.stage.setTorusUnfold(null);
    assert.deepEqual(S.turns(3).map((x) => x.slid), [null, null, null], sig);
  }
});

test('on the way home each picture is where it should be, to the last, from as far as a hand may take it: no picture there leaps, and none is drawn out', (t) => {
  // (each step undid what the picture had come to, and did what was to be left. A motion that is a little off is off twice as far then, and so with every picture: after 40 of them, from three units away, by all of the way.
  // Eleven units is the most that a hand may take it, page-open-hand.js)
  const clock = fakeClock({ now: 1000 }).install(['performance', 'frames']);
  t.after(() => clock.uninstall());
  for (const [kind, kappa] of [['H', 1], ['S', -1], ['E', 0]]) for (const d of [0.5, 3, 11]) {
    const page = createPageState(), st = { view: [1, 0, 0, 0, 1, 0, 0, 0, 1], root: 0 }, print = { flat: true, isLaidOpen: true, hand: null, movedBy(M, was, left = null) { print.hand = left ? { ...print.hand, by: left } : moved(print.hand, M ?? turn(0), { ...was, goes: turn(0) }); }, stoodAnew() {}, letGo() { print.hand = null; }, layAnew() {}, unfold() {} };
    page.view.m = { kind, st };
    const parts = {
      loop: { torusPrint: print }, disc: { placed: () => ({ off: [0, 0] }), seenAs: (_, act) => act(), isElsewhere: () => false, step: () => false, hasHand: () => false, moving: () => false, stop() {}, letGo() {} }, stage: { sheetSeen: () => ({}) }, pane: { nameAgain() {} }, url: { touch() {} }, print: { lent: () => false },
      camera: { carryBy(M) { st.view = mul(M, st.view); open.moved(M); }, placeAt() {} },
    };
    const open = createPageOpenHand({ page, ask: {}, parts, dom: { $: () => ({}), stage3El: { addEventListener() {} } } });
    for (let i = 0; i < 60; i++) print.movedBy(mul(turn(0.01 * i), mul(slide(kappa, d / 60), turn(-0.01 * i))), S0);
    const far = PLANES[kappa].dist([0, 0, 1], [2, 5, 8].map((i) => print.hand.by[i])), much = [];
    assert.ok(open.comeBack() > 0.3, 'it takes its time');
    while (print.hand && much.length < 100) {
      clock.tick(FRAME); open.step(clock.now(), FRAME);
      const { by } = print.hand ?? { by: turn(0) }, back = PLANES[kappa].inv(by), one = mul(by, back);
      assert.ok(one.every((v, i) => Math.abs(v - +(i % 4 === 0)) < 1e-6 * (1 + Math.abs(by[8]) ** 2)), `${kind}, from ${d} away, picture ${much.length}: no motion any more, ${by}`);
      much.push(PLANES[kappa].dist([0, 0, 1], [2, 5, 8].map((i) => by[i])));
    }
    assert.equal(print.hand, null, 'and it is home');
    assert.ok(much.every((v, i) => v <= (much[i - 1] ?? far) + 1e-6), `${kind}, from ${d} away, nearer with every picture`);
    assert.ok(much.at(-2) < 0.02 * far, `the last step of it is a small one: ${much.at(-2)} of ${far}`);
  }
});

// ---- the page's meters, a whole frame of them, over a stage that says what a real one says
const EXPOSED = { blurActive: true, moments: 6, taps: 12, samples: 72, steps: 1.6 }, SHARP = { blurActive: false, moments: 0, taps: 0, samples: 0, steps: 0 };
/**
 * So many pictures under a hand: the Pattern's view goes by `px` of its own pane each, out of sight, and what lies open by `slid` (null: nothing lies open, the closed figure is up). at the end: how the Pattern has it there;
 * edges: and how the stage has the edges of the tiles over it.
 * -> { ghost, anomalies, steps: what a drag's cadence was told, camera: and what the episode was, of each picture }
 */
function hand({ frames = 40, both = false, px = 12, slid = { stepPx: 20, zoomPx: 0, wentPx: 20 }, blur = EXPOSED, end = false, edges = null, drew = true, holding = true } = {}) {
  const camAcc = createCameraAccumulator(), model = { kind: 'E', st: { key: '442', view: [1, 0, 0, 0, 1, 0, 0, 0, 1] } }, steps = [], camera = [];
  const fstate = { didMove: true, zoomChanged: false, hadSlide: false, hadPhase: false, restSnap: false, fluidRunning: false, fluidShutNow: false, drewNonFluid2: false, drewSurface3: false, fastCollar: false, inLodStill: false, hasConsumedInputSeq: false };
  const pf = createPageFidelity(withPage({
    rootEl: { classList: { toggle() {}, add() {}, contains: () => false } }, fpsBtn: null, fpsCanvas: null, c2El: { width: 640, height: 480 }, c3El: { width: 1600, height: 1200, clientWidth: 800, clientHeight: 600 }, isDark: () => true,
    getModel: () => model, getPrint: () => ({ kind: 'weave' }),
    getDisc: () => ({
      rect: () => ({ width: 320, height: 240 }), Rpx: () => 110, scaleE: 48, cellScale: 1, moving: () => !holding, holding: () => holding, hasHand: () => holding, renderPath: () => 'chain-gl', lodState: () => null, lodInfo: () => ({ drsScale: 1, patScale: 1 }),
      blurInfo: () => ({ blurActive: end, effectiveTaps: 40, blurTaps: 40, blurPasses: 2, blurSteps: 1, drewCones: true }), marksShown: () => ({ off: true }), names: () => [], isGlActive: () => false,
    }),
    getFluid: () => ({ hasDomain: () => false, isActive: () => false, isPainting: () => false, isRunning: () => false, getGlContext: () => null }),
    getChainGl: () => null, getMotionPacer: () => ({ snapshot: () => ({ hz: 60, div: 1, drawHz: 60 }), hz: () => 60, div: () => 1, drawHz: () => 60 }),
    getStage: () => ({ camera: () => ({ q: [0, 0, 0, 1], zoom: 1, margin: 1.02 }), rect: () => ({ width: 800, height: 600 }), blurInfo: () => ({ screenFixed: !!slid, ...blur }), slid: () => slid, edges: () => edges, loopState: () => ({ animating: holding, shaping: false }) }),
    getPaneBridge: () => ({ on: false, getGl: () => null }), getPane: () => null, getPlayCtrl: () => ({ getPlay: () => null, isPrintPaused: () => false }), getFluidInitStats: () => ({ isMobile: false, isPhone: false }), getFstate: () => fstate,
    getLodGov: () => ({ drsTier: 0, velEma: 0.4, lod: 0, justRestored: false }), getGlide: () => null, getPendingSlide: () => null, getSlideUntil: () => 0, getSlideSettleFrames: () => 0, decSlideSettleFrames: () => {}, getFrameDrawCount: () => 10,
    getLastFrameBlurred: () => true, getLastWheelAt: () => -1e9, isInTick: () => false, isShown2: () => end || both, isShown3: () => !end, fluidy: () => false, activeChart: () => 'plane', isRosette: () => false, getPatZoom: () => 1, getUhpAngle: () => 0,
    getRiemannView: () => null, getUnfView: () => ({ isOpen: () => true, onTorus: () => true, pos: () => 0.5 }), getZipView: () => null, getTimes: () => ({ scene: 0, paint: 0, weave: 0, collars: 0 }), fitMain: () => {}, request: () => {},
  }));
  const sample = pf.fidelity.sampleDragCadence;
  pf.fidelity.sampleDragCadence = (c) => { steps.push(c.stepPx); return sample(c); };
  let t = performance.now() + 5000;
  for (let i = 0; i < frames; i++) {
    t += FRAME;
    camAcc.addE([1, 0, px / 48, 0], true);
    if (px) model.st.view = [1, 0, (px / 48) * (i + 1), 0, 1, 0, 0, 0, 1];
    if (!end && drew) { pf.recordFrame('surface', t, { hz: 60, div: 1, stepSec: 1 / 60 }); fstate.drewSurface3 = true; }
    pf.afterFrameFidelity({ t, dtSec: 1 / 60, pace: { hz: 60, div: 1 } }, { blurNow: end, activeDraw: true, camAcc, cameraSnap: {} });
  }
  const g = pf.fidelity.get();
  return { ghost: g.ghost, anomalies: g.anomalies.map((a) => a.kind), sources: g.anomalies.map((a) => a.source ?? ''), steps, camera };
}

test('of an even slide of what lies open no picture is a ghost, and every one is where its shutter is off: the hidden Pattern is asked nothing', () => {
  const even = hand();
  assert.equal(even.ghost.ghostFrames, 0, `${even.ghost.ghostFrames} of ${even.ghost.samples} pictures`);
  assert.deepEqual([even.ghost.movingFrames, even.ghost.shutterCoveredFrames, even.ghost.stepPx, even.anomalies], [39, 39, 20, []], 'all of them moved, and were exposed, the stage\'s own way');
  const sharp = hand({ blur: SHARP });
  assert.ok(sharp.ghost.ghostFrames >= 38 && sharp.ghost.samples === 39 && sharp.anomalies.includes('severe-ghosting'), `with no shutter: ${sharp.ghost.ghostFrames} of ${sharp.ghost.samples}`);
  // (moments that are not spread along the way leave as many pictures of it)
  const sparse = hand({ blur: { ...EXPOSED, moments: 4, samples: 4, steps: 1 } });
  assert.ok(sparse.ghost.ghostFrames >= 38, `four sharp moments, five px apart: ${sparse.ghost.ghostFrames}`);
  const still = hand({ px: 0, slid: { stepPx: 0, zoomPx: 0, wentPx: 0 }, blur: SHARP });
  assert.equal(still.ghost.samples, 0, 'a hand that holds still');
  // (its exposure is told as the turned figure's is: by how many samples lie along a step)
  const snap = { blurActive: true, blurTaps: 32, blurSamples: 192, blurSteps: 2 }, flat = ghostExposureFields({ ...snap, paneKey: 'flat' }, 120);
  assert.deepEqual([flat.blurTaps, flat.blurSteps, flat.blurBox], [96, 2, false]); assert.deepEqual(flat, ghostExposureFields({ ...snap, paneKey: 'gl3' }, 120));
});

// A figure that opens comes to face the eye as it does, and ever less of a turn is seen of it. Its shutter goes by the way that its picture really goes, and leaves one that stands sharp; and the meter took the eye's turn, as if the figure stood
// shut: of a swipe over ∗642, two fifths open, 280 of 431 pictures were told as ghosts, in red, and not one pixel of it had moved by more than a level (Sun 27 Dec 2026, by a reader).
test('of a figure that stands part of the way open the way that its picture went is counted, which the stage says, its shutter open or not; and of one that is shut its eye\'s', (t) => {
  for (const [open, shutter] of [[0.5, 2], [0.5, 0], [1, 2]]) {
    const S = openStage(t, '*642', { shutter }), ghosts = [], says = `${open} shut, ${shutter ? 'the shutter on' : 'and off'}`;
    const G = createSurfaceGhosts({ c3El: { width: W, height: H }, meter: { syncMon: { drawHz: () => 60 } }, tell: { ghost: (g, x) => ghosts.push({ ...g, on: x.blurActive }) }, guests: { canvas: () => ({}), view: () => null }, getStage: () => S.stage, isShown3: () => true });
    S.show(null, { t: open, tile: 0 }); S.turns(6);
    let at = 5000, was = S.stage.camera().q;
    const eyes = [], look = () => { const { q } = S.stage.camera(), half = Math.min(1, Math.abs(q.reduce((s, v, i) => s + v * was[i], 0))); eyes.push((2 * Math.acos(half) * H) / 2 / 1.02); was = q; G.frame((at += FRAME)); };
    look();
    const said = [];
    for (let i = 0; i < 12; i++) { said.push(...S.turns(1, () => S.wheel(20, 8))); look(); }
    const went = said.slice(4).map((x) => x.went), eye = eyes.slice(5), told = ghosts.slice(4).map((g) => g.stepPx);
    assert.ok(eye.every((px) => px > 20), `${says}: the eye turns by ${eye.map((v) => v.toFixed(0))} px`);
    if (open === 1) { assert.ok(went.every((v) => v === null) && told.every((v, i) => Math.abs(v - eye[i]) < 0.1), `${says}: ${told} for ${eye}`); continue; }
    assert.ok(went.every((v) => v > 0.1 && v < 0.5 * eye[0]), `${says}: its picture went ${went.map((v) => v.toFixed(2))} px, for ${eye.map((v) => v.toFixed(1))} of its eye`);
    assert.ok(told.length === went.length && told.every((v, i) => Math.abs(v - went[i]) < 1e-9), `${says}: and that is told, ${told}`);
    assert.equal(said.at(-1).blurActive, shutter > 0, says);
  }
});

test('the eye of the closed figure may stand elsewhere once what lay open folds up, and that is no turn that anybody saw', () => {
  const ghosts = [], eye = { q: [0, 0, 0, 1], slid: null }, stage = { camera: () => ({ q: eye.q, zoom: 1, margin: 1.02 }), rect: () => ({ width: 800, height: 600 }), blurInfo: () => ({ screenFixed: !!eye.slid, ...SHARP }), slid: () => eye.slid };
  const G = createSurfaceGhosts({ c3El: { width: 1600, height: 1200 }, meter: { syncMon: { drawHz: () => 60 } }, tell: { ghost: (g) => ghosts.push(g.stepPx) }, guests: { canvas: () => ({}), view: () => null }, getStage: () => stage, isShown3: () => true });
  const at = (i, q, slid) => { Object.assign(eye, { q, slid }); G.frame(1000 + i * FRAME); }, turned = [0, Math.sin(0.2), 0, Math.cos(0.2)];
  at(0, [0, 0, 0, 1], { stepPx: 0, zoomPx: 0 }); at(1, [0, 0, 0, 1], { stepPx: 14, zoomPx: 0 }); assert.deepEqual(ghosts.splice(0), [14]);
  at(2, turned, null); assert.deepEqual(ghosts, []);
  at(3, [0, 0, 0, 1], null); assert.equal(ghosts.length, 1, 'and from then on a turn is one again');
});

test('at the end, and with the closed figure up, the Pattern\'s own way is counted as ever', () => {
  const end = hand({ end: true });
  assert.deepEqual([end.ghost.samples, end.ghost.ghostFrames, end.ghost.shutterCoveredFrames], [40, 0, 40]);
  assert.ok(Math.abs(end.steps.at(-1) - 12) < 0.01, `${end.steps.at(-1)} px of its own pane`);
  assert.ok(Math.abs(hand({ slid: null }).steps.at(-1) - 12) < 0.01);
  // (and where the scissors have the Pattern in sight beside what lies open the hand's way is told in that, which it is)
  assert.ok(Math.abs(hand({ both: true }).steps.at(-1) - 12) < 0.01);
});

test('and the edges of the tiles, which the stage lays over the Pattern there, are part of the picture: where they ride sharp over it every one is a ghost, and told as theirs', () => {
  // (they had no shutter, the Pattern under them had one, and nobody asked the stage: of a minute of swipes of up to 800 px a picture 0 were counted. His note of Sat 26 Dec 2026, 13:41)
  const sharp = hand({ end: true, edges: { exposed: false } }), exposed = hand({ end: true, edges: { exposed: true } });
  assert.ok(sharp.ghost.ghostFrames >= 38 && sharp.ghost.samples === 40, `${sharp.ghost.ghostFrames} of ${sharp.ghost.samples}`);
  assert.deepEqual([[...new Set(sharp.anomalies)], [...new Set(sharp.sources)]], [['severe-ghosting'], ['edges']], 'and not as the generators\'');
  assert.deepEqual([exposed.ghost.samples, exposed.ghost.ghostFrames, exposed.ghost.shutterCoveredFrames, exposed.anomalies], [40, 0, 40, []]);
  assert.equal(hand({ end: true, edges: { exposed: false }, px: 0 }).ghost.ghostFrames, 0, 'and a picture that stands has none');
});

test('a drag\'s rhythm on what lies open goes by the way of the picture in sight, and by none where the stage drew no picture', () => {
  assert.deepEqual([...new Set(hand().steps)], [20]);
  assert.deepEqual([...new Set(hand({ drew: false }).steps)], [0]);
});

test('the rhythm of a drag and the time to its first picture go by the step of the picture in sight, and the Pattern that turns behind it has no part in them', () => {
  const first = [], beats = [], wheels = [], travel = createFrameTravel({
    page: { hand: { lastWheelAt: -1e9 }, view: {} }, tell: { pop() {} }, activeChart: () => 'plane', isRosette: () => false, getSkipLog: () => ({ noteCameraFrame: (...v) => first.push(v) }),
    meter: { fidelity: { pops: () => 0, sampleDragCadence: (c) => { beats.push([c.drew, c.stepPx, c.turnPx]); wheels.push(c.wheeling); return null; } }, noteDragCadenceFrame() {} },
  });
  for (const [slid, shown2Now] of [[{ stepPx: 0 }, false], [{ stepPx: 17 }, false], [null, true], [null, false]]) {
    const f = { t: 1, dtMs: FRAME, slid, shown2Now, fstate: { didMove: true, zoomChanged: false }, camMotion: { zoomRatio: 1, turnPx: 80, shiftUv: [0, 0] }, stepPx: 60, fidSnap: { E: [1, 0.1, 0, 0] }, isFluidNow: false, activeDraw: true, holdingNow: true, slidingNow: false, box: null, disc: { moving: () => false }, playCtrl: { getPlay: () => null } };
    travel.measureTravel(f); travel.sampleDrag(f);
  }
  assert.deepEqual(first, [[0, 0], [17, 0], [80, 0.1]], 'and a closed figure has none');
  assert.deepEqual(beats, [[true, 0, 0], [true, 17, 0], [true, 80, 80], [false, 80, 80]]);
  // (a swipe that has come to the wall is stopped dead there, and its events go on: the rhythm ends. Until noon of Fri 25 Dec 2026 such a one could be told as a broken one, and his daily count of jerks had it)
  wheels.length = 0;
  for (const walled of [false, true]) travel.sampleDrag({ t: 1, dtMs: FRAME, slid: { stepPx: 0 }, walled, wheelActiveNow: true, shown2Now: false, fstate: { didMove: true }, camMotion: null, stepPxCombined: 0, turnPx: 0, activeDraw: true, holdingNow: false, slidingNow: false, box: null, disc: { moving: () => false, wheelKind: () => 'pad' }, playCtrl: { getPlay: () => null } });
  assert.deepEqual(wheels, [true, false]);
});

/** The look at the Surface: what its probe is told of a picture, and the pops that need no look. */
const inSight = () => true;
function lookAt() {
  const told = [], popped = [], page = { view: { m: { st: { view: [1] } }, patZoom: 1 } };
  let animating = false, at = 0.5;
  const stage = { loopState: () => ({ animating, shaping: false }), handleStats: () => null };
  const quality = createSurfaceQuality({
    page, c3El: { width: 900, height: 900 }, getStage: () => stage, getSkipLog: () => null, isShown3: () => true, isDark: () => true, isPageHiddenNow: () => false,
    guests: { active: () => false, view: (k) => (k === 'unf' ? { onTorus: () => true, pos: () => at } : null) },
    meter: { fidelity: { observeSurfaceAlias() {}, noteLocalFigurePop: (d) => popped.push(d) }, clearSurfaceProbe() {}, maybeScheduleSurfaceProbe: (c) => told.push(c) },
  });
  const look = (slid, { held = false, moves = false, nearer = false, way = at, fluid = false } = {}) => {
    animating = held; at = way; if (moves) page.view.m.st.view = [1]; if (nearer) page.view.patZoom *= 1.1;
    quality.look({ t: 1, m: page.view.m, stage, shown2Now: false, fstate: { fluidRunning: fluid }, slidingNow: false, slid: slid && { zoomPx: 0, wentPx: slid.stepPx, openPx: 2 * slid.stepPx, onePiece: false, inSight, ...slid } }, null);
    return told.pop();
  };
  look(null);
  return { look, popped, rest: quality.rest };
}

test('the look at what lies open is told how far the hand took it, and a picture that stands under a hand is one at rest', (t) => {
  t.mock.method(globalThis, 'setTimeout', () => 0);
  const { look, popped } = lookAt(), said = (c) => { assert.ok(c.flat, 'and that it lies flat'); return [c.moving, c.stepPx, c.zooming, c.alive, c.flat.onePiece]; };
  assert.deepEqual(look({ stepPx: 10 }, { moves: true }).flat, { gonePx: 10, openPx: 20, onePiece: false, inSight }, 'how far it has gone in all, and how far while the shutter was open');
  assert.deepEqual(said(look({ stepPx: 31 }, { held: true, moves: true })), [true, 31, false, false, false], 'the first of a drag');
  assert.deepEqual(said(look({ stepPx: 0.02 }, { moves: true })), [true, 0.02, false, false, false], 'the last of its run');
  assert.deepEqual(said(look({ stepPx: 0 }, { held: true })), [false, 0, false, false, false], 'the sharp one after it, with the hand still down');
  assert.deepEqual(said(look({ stepPx: 40, zoomPx: 22 }, { moves: true })), [true, 40, true, false, false]);
  assert.deepEqual(said(look({ stepPx: 9 }, { moves: true, way: 0.6 })), [true, 9, false, true, false], 'the way goes on under the hand: nobody says how far the copies went');
  assert.deepEqual(said(look({ stepPx: 0, onePiece: true }, { fluid: true })), [false, 0, false, true, true]);
  // (from one look to the next the page knows how far it went, however many pictures lie between them: 10 px, 31, 0.02 and 40, and all of its way where Unfold goes on under the hand)
  assert.ok(Math.abs(look({ stepPx: 9, wentPx: 60 }, { moves: true, way: 0.7 }).flat.gonePx - 150.02) < 1e-9);
  // (little motion asked for: it is home at a stroke, and no hand has a part in it any more. To the meter it stood, and was another picture)
  assert.deepEqual(said(look({ stepPx: 0, wentPx: 310 }, { moves: true, way: 0.7 })), [true, 310, false, false, false]);
  assert.deepEqual(said(look({ stepPx: 0, wentPx: 0 }, { moves: true, way: 0.7 })), [false, 0, false, false, false], 'the Pattern has another name for the place where it stands');
  assert.deepEqual(said(look({ stepPx: 0, wentPx: 60 }, { moves: true, way: 0.8 })), [true, 0, false, true, false], 'the way of Unfold alone, as it sets out from the end: nobody says how far the copies went');
  assert.deepEqual(popped, []); assert.equal(look(null).flat, null, 'a figure that is turned has none of this');
});

test('the look at a figure\'s handles waits till the hand rests', (t) => {
  const asked = t.mock.method(globalThis, 'setTimeout', () => 1), { look, rest } = lookAt();
  rest(); asked.mock.resetCalls(); look({ stepPx: 12 }, { moves: true }); assert.equal(asked.mock.callCount(), 0); look({ stepPx: 0 }); assert.equal(asked.mock.callCount(), 1);
});

test('the donut under a flow is as sharp as its open tile is seen, by a picture that is as long as its sides are, and any other print is asked in the same way', (t) => {
  // (its picture is 1120 texels by 2520, and the page said one pixel to a texel, sharp, at any zoom)
  const S = openStage(t, 'o'), said = [], c3El = { width: 3410, height: 2052 }, m = { kind: 'E', st: { key: 'o', view: turn(0) } };
  const quality = createSurfaceQuality({ page: { view: { m } }, c3El, getStage: () => S.stage, guests: { active: () => false }, meter: { fidelity: { sampleMetrics: (x) => said.push(x.ppt) } } });
  const ppt = (kind, [width, height], zoom = 1) => { S.stage.setTorusTile({ width, height }); S.show(moved(null, slide(0, 0.05), S0), { zoom }); S.turns(2); quality.sample({ stage: S.stage, m, print: { kind, torusMode: 'paint' }, fluid: null }); return said.pop(); };
  // (so many px of the canvas the whole picture is wide where the tile is seen, and so many high: by one that has so few texels one way that they are the larger there)
  const near = (a, b) => assert.ok(Math.abs(a / b - 1) < 1e-3, `${a}, and not ${b}`), wide = 10 * ppt('jets', [10, 1e6]), high = 10 * ppt('jets', [1e6, 10]);
  assert.ok(wide > 300 && high > 300, `${wide} by ${high}`);
  for (const [w, h] of [[1120, 1120], [1120, 2520], [2520, 1120]]) for (const kind of ['jets', 'weave']) { near(ppt(kind, [w, h]), Math.max(wide / w, high / h)); near(ppt(kind, [w, h], 5), 5 * Math.max(wide / w, high / h)); }
  // (and each side by its own: of a tile whose repeat is three times as long one way, on the screen that is a third)
  for (const [w, h] of [[1120, 2520], [2520, 1120], [500, 2520]]) { ppt('jets', [w, h]); const s = S.stage.printSampling(); near(createPrintMeter()({ ...s, frame: { shape: { view: mul([1, 0, 0, 0, 3, 0, 0, 0, 1], s.frame.shape.view) } } }, c3El.width, c3El.height).ppt, Math.max(wide / w, high / 3 / h)); }
  // (the Pattern tells the stage beside its picture how many texels of it one repeat has where a flow is drawn more coarsely than that: page-wide on the plane. In the disc and on the globe that number is of no repeat, and until it was
  // left out there a football under the Jets had 58 px to a texel, and not 9)
  const given = (S, w, h) => { S.stage.setTorusTile({ width: 2000, height: 2000 }, w, h); S.show(moved(null, slide(0, 0.05), S0)); S.turns(2); const { size, high } = S.stage.printSampling(); return [size, high]; };
  assert.deepEqual(given(S, 300, 500), [300, 500]); assert.deepEqual(given(S, Infinity, Infinity), [2000, 2000]);
  for (const sig of ['3333', '532']) { const other = openStage(t, sig); assert.deepEqual(given(other, 300, 300), [2000, 2000], sig); }
  // (and with no hand it is asked in the same way. Until Fri 25 Dec 2026 that was one, whatever was seen: what came back from the end of Unfold brought nearer had twelve)
  S.stage.setTorusTile({ width: 1120, height: 2520 }); S.show(null); S.turns(2); quality.sample({ stage: S.stage, m, print: { kind: 'jets', torusMode: 'paint' }, fluid: null });
  near(said.pop(), Math.max(wide / 1120, high / 2520));
  // (nor is the donut asked as it folds up, where its own meter has nothing to say: that is no flat picture)
  const folds = { torusSampling: () => null, printSampling: () => ({ vp: new Float64Array(16), corners: new Float32Array(36), stride: 12, size: 1120, get frame() { assert.fail('it is not to be read'); } }) };
  quality.sample({ stage: folds, m, print: { kind: 'jets', torusMode: 'paint' }, fluid: null }); assert.equal(said.pop(), 1);
  assert.ok(S.stage.printSampling().lies, 'where no hand has touched it that says how it lies too');
});

test('a slide that is stopped at once is no step of colour: what lies open flat is judged as the pattern\'s own lines, and what has another colour in the next picture is one', () => {
  // (of 22 slides stopped from 45 px a picture 8 to 10 were such steps to the meter, in Chromium: its last look at the slide was seven pictures old, and a quarter of what the shutter does to the pattern was allowed for)
  const tile = (x0, turned = false) => {
    const a = new Uint8Array(32 * 32 * 4);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) a.set([...(x < x0 || x >= x0 + 14 || y < 9 || y >= 23 ? [19, 19, 23] : (x - x0 < 7) !== turned ? [178, 76, 60] : [40, 116, 150]), 255], 4 * (32 * y + x));
    return a;
  };
  const pops = (looks, flat) => {
    let now = 5000;
    const meter = createFidelityTracker({ nowFn: () => now });
    for (const [picture, x0, stepPx, turned] of looks) {
      now = 5000 + picture * FRAME;
      meter.sampleCanvasPixels(tile(x0, turned), 32, 32, { source: 'surface', picture, moving: stepPx > 0, motionOnset: false, restSnap: !(stepPx > 0), stepPx, zooming: false, sliding: false, alive: false, flat, t: now });
    }
    now += 500;
    return meter.get().events.map((e) => e.channel);
  };
  const stopped = [[1, 3, 45], [2, 4, 45], [3, 5, 45], [10, 9, 0]];
  assert.deepEqual(pops(stopped, true), [], 'the slide');
  assert.deepEqual(pops(stopped, false), ['chroma-pop'], 'and a figure that is turned as ever');
  assert.deepEqual(pops([[1, 9, 0], [2, 9, 0], [3, 9, 0, true]], true), ['chroma-pop'], 'its two colours change places while it stands');
});

test('what lies open and goes some px though nothing has moved it is a pop; under a hand, on the way, or by less than two px it is none', (t) => {
  t.mock.method(globalThis, 'setTimeout', () => 0);
  const { look, popped } = lookAt(), still = { stepPx: 0, wentPx: 0 };
  look(still); look({ stepPx: 0, wentPx: 1.5 }); look({ stepPx: 25 }, { moves: true }); look({ stepPx: 0, wentPx: 60 }, { way: 0.7 }); look(still);
  assert.deepEqual(popped, []);
  look({ stepPx: 0, wentPx: 30 }, { nearer: true }); assert.deepEqual(popped, [], 'it was brought nearer at a stroke');
  look({ stepPx: 0, wentPx: 2.5 }); look(still);
  look({ stepPx: 9 }, { held: true });                     // (the hand's part changed, and the Pattern did not)
  assert.deepEqual(popped.map((p) => [p.channel, p.px, p.source]), [['layout', 2.5, 'surface'], ['layout', 9, 'surface']]);
  look(null); look({ stepPx: 0, wentPx: 80 });
  assert.equal(popped.length, 2, 'the first picture of it has nothing before it');
});

/** An episode of a Surface that lies open, or is a closed figure. event(type, at, x, late, more): the browser's, heard `late` ms after; draw(at, px): a picture that went so far. */
function episodeOf(t, takes) {
  let time = 2200, frames = 0;
  const target = new EventTarget(), log = createSkipLogger({
    now: () => 10_000 + time, perfNow: () => time, getSync: () => ({ frames, skips: 0 }), getFidelity: () => ({ pops: 0 }), getView: () => ({ sig: '3333', chart: 'uhp', kind: 'H', print: 'jets', mode: 'unfold' }),
    storage: null, sessionStorage: null, attachLifecycle: false, visitDwellMs: 0, batchDelayMs: 0, idleFlushDelayMs: 0,
  });
  t.after(() => log.close());
  log.attachGestureCapture({ surfaceEl: target, getSurfaceRect: () => ({ left: 0, top: 0, width: 936, height: 864 }), slidesOpen: takes });
  log.onViewChange('init');
  const event = (type, at, x = 300, late = 0, more = {}) => { time = at + late; const ev = Object.assign(new Event(type), { pointerId: 1, pointerType: 'mouse', clientX: x, clientY: 280, deltaX: 12, deltaY: 0, ...more }); Object.defineProperty(ev, 'timeStamp', { value: at }); target.dispatchEvent(ev); };
  const draw = (at, px) => { time = at; if (px === undefined) return; frames++; log.noteFrameRendered(null, { pane: 'surface' }); log.noteCameraFrame(px); };
  return { log, event, draw, camera: (px) => log.noteCameraFrame(px) };
}

test('from the hand\'s first event to the picture that it moved: on what lies open as on the Pattern, and never of an event that moves nothing there', async (t) => {
  for (const open of [true, false]) {
    const asked = new Set(), { log, event, draw } = episodeOf(t, (ev) => { asked.add(ev.type); return open; });
    // (the picture is told whether a hand had moved it or not. Until Fri 25 Dec 2026 the closed figure was told of none here, and no time could have come out whatever was timed)
    event('pointerdown', 2300); event('pointermove', 2320, 303, 4); draw(2330, 0); event('pointermove', 2340, 330, 5); draw(2352, 24); event('pointerup', 2400, 330);
    event('wheel', 2600, 300, 2); draw(2616, 11);
    // (two fingers: from the first move of either, once both are down, on the row of the second)
    const finger = (n) => ({ pointerId: 4 + n, pointerType: 'touch' });
    event('pointerdown', 3000, 300, 0, finger(1)); event('pointerdown', 3010, 500, 0, finger(2)); event('pointermove', 3020, 290, 3, finger(1)); draw(3040, 9);
    event('pointermove', 3050, 520, 3, finger(2)); draw(3056, 9); event('pointerup', 3100, 290, 0, finger(1)); event('pointerup', 3110, 520, 0, finger(2));
    const report = log.flush('manual'), kept = throughCollector ? throughCollector(report) : report, [drag, wheel] = ['surface-drag', 'wheel'].map((op) => report.trace.find((s) => s.op === op));
    assert.deepEqual([drag.ms, drag.actualMs, wheel.ms, wheel.actualMs], open ? [4, 32, 2, 16] : [undefined, undefined, undefined, undefined]);
    assert.deepEqual(report.trace.filter((s) => s.ptr === 'touch').map((s) => [s.op, s.actualMs, s.touchPair]), [['surface-drag', undefined, undefined], ['surface-drag', open ? 20 : undefined, undefined]]);
    assert.deepEqual([...asked].sort(), ['pointerdown', 'pointermove', 'wheel'], 'each is asked by itself: the end of a swipe that has turned the figure moves nothing on the tile');
    if (open) assert.equal((kept.trace || kept.raw?.trace || report.trace).find((s) => s.op === 'surface-drag').actualMs, 32, 'and the collector keeps it');
  }
});

test('that time goes into the next report where the picture comes after this one, a press ends the one that waits, and the smallest slide that moved the picture is kept', (t) => {
  const { log, event, draw, camera } = episodeOf(t, () => true);
  event('pointerdown', 2300); event('pointermove', 2320, 330, 4); event('pointerup', 2400, 330);
  const first = log.flush('marker'); assert.equal(first.trace.find((s) => s.op === 'surface-drag').actualMs, undefined);
  draw(2440, 12);
  const [late] = log.flush('marker').trace.filter((s) => s.op === 'pointer-motion'); assert.deepEqual([late.kind, late.target, late.actualMs, late.ms], ['surface-drag', 'surface', 120, 4]);
  // (a hand that comes down catches what the wheel had still to go)
  event('wheel', 2600, 300, 2); event('pointerdown', 2610); draw(2626, 11); event('pointerup', 2700);
  assert.equal(log.flush('marker').trace.find((s) => s.op === 'wheel').actualMs, undefined);
  // (six px, and no frame counted as yet)
  event('pointerdown', 3000); event('pointermove', 3016, 306, 2); camera(6); event('pointerup', 3040, 306);
  const small = log.flush('periodic'); assert.ok(small, 'the report is kept'); assert.ok(small.trace.find((s) => s.op === 'surface-drag').actualMs > 0);
});

// (The edges at the end of Unfold go through a shutter of their own, and the pictures of a slide with them never came to the guard on late frames: on a card for which they were too much every slide came late, and nothing was given up. Sun 27 Dec 2026)
test('a card that comes late with the edges of a slow slide is given coarser ones, whatever the pace, and the fine ones again after a calm while; and what a swift slide has is no matter of the card\'s', (t) => {
  const S = openStage(t, '442'), step = slide(0, 0.01), swift = slide(0, 0.2), fine = [];
  /** So many pictures of a slide, each `of` of them a refresh late: were the edges of each as fine as the canvas? */
  const slides = (n, M, of = 0) => { fine.length = 0; S.turns(n, (i) => { if (of && i % of === of - 1) S.wait(FRAME); S.show(null, { tile: 1, lines: true, went: { by: M, zoom: 1, off: [0, 0] } }); if (i) fine.push(S.stage.edges().fine); }); assert.ok(S.stage.edges().exposed); return fine.slice(); };
  const px = () => S.stage.edges().step;
  assert.ok(slides(80, step, 20).every(Boolean) && px() > 1 && px() < 8, `one picture in twenty late, at ${px()} px: nothing is given up`);
  const late = slides(60, step, 6);
  assert.ok(late[0] && !late.at(-1), 'one in six late: they are drawn coarser');
  assert.ok(slides(200, step).every((v) => !v), 'and stay so for a while');
  assert.ok(slides(150, step).at(-1), 'and as nothing is late they are fine again');
  assert.ok(slides(6, swift).slice(2).every((v) => !v) && slides(6, step).at(-1), `a swift one has coarse ones, at ${px()} px, and the next slow one fine`);
  slides(60, step, 6); S.stage.setMotion({}); assert.ok(slides(4, step).at(-1), 'what the page sets anew gives all of it back');
});
