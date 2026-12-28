// What the page's tracker makes of its looks at what Unfold has laid open (src/fidelity.js, src/meter-probes.js), what the drift meter makes of the hand there, and which of a hand's events the page counts from.
//
// A second reader tried the meters of his "Slide it" (Thu 24 Dec 2026, 22:32) in the night after, at a phone's size and in deeds that nobody had named: 28 pops in 243 slides, runs and ways home that had none, a stage that drew nothing
// and nobody said so, and a drift of 2 to 5 px told of a hand that held what it held. The class: a look at a hand's first picture, at the next one, over a gap of half a second, at one place and at two; a pane that one piece of the
// print fills, a third of one, and one with nothing on it; a hand on the disc, the plane and the globe; and each of the events that move nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { swapGlobals } from './_dom.js';
import { clock, drag, openSheet, reader, swipe } from './_open-hand-helpers.js';
import { createFidelityTracker } from '../src/fidelity.js';
import { createCanvasProbes } from '../src/meter-probes.js';
import { createPanDrift } from '../src/pan-drift.js';
import { createReleaseTurnMeter } from '../src/release-turn-meter.js';
import { I3, fromDisc, inv, mul, rot, toDisc, tx } from '../src/hyp.js';
import { so21StepToPSU } from '../src/vendor/motion/motion-60hz.js';

const FRAME = 1000 / 60, SIDE = 32, BLACK = [0, 0, 0], GROUND = { dark: [23, 34, 32], light: [243, 250, 248] };
/** A look whose pixel (x, y) has the colour of(x, y). */
const lookOf = (of) => { const a = new Uint8Array(SIDE * SIDE * 4); for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) a.set([...of(x, y), 255], 4 * (SIDE * y + x)); return a; };
/** The tracker's pops and what it says of blank pictures, after these looks: [picture, the pixels, what it is told with them]. */
function told(looks) {
  let now = 0;
  const meter = createFidelityTracker({ nowFn: () => now });
  for (const [picture, pixels, { stepPx = 0, ...more } = {}] of looks) {
    now = 5000 + picture * FRAME;
    meter.sampleCanvasPixels(pixels, SIDE, SIDE, { source: 'surface', picture, moving: stepPx > 0, motionOnset: false, restSnap: false, stepPx, zooming: false, sliding: false, alive: false, t: now, ...more });
  }
  now += 500;
  const { events, anomalies } = meter.get();
  return [...events.map((e) => e.channel || e.kind), ...anomalies.map((a) => a.kind).filter((k) => /blank|vanish/.test(k))];
}

/**
 * A light weave on a dark pane 426 px wide, as on a phone, seen through a shutter that was open for so many px of a slide across half of its lines. Light is averaged, and a look is the mean of the values as they are stored: so the longer
 * that is open the lighter it reads, with as much light in it.
 */
function weave(openPx, at, [PITCH, WIDE, LIGHT] = [70, 6, 150]) {
  const linear = (v) => ((v / 255 + 0.055) / 1.055) ** 2.4, stored = (l) => 255 * (1.055 * l ** (1 / 2.4) - 0.055), LINE = linear(LIGHT), DARK = linear(18), N = 426;
  const edge = (i) => Math.floor((i * N) / SIDE), mean = (of) => Array.from({ length: SIDE }, (_, i) => { let s = 0; for (let j = edge(i); j < edge(i + 1); j++) s += of(j); return s / (edge(i + 1) - edge(i)); }), n = Math.max(1, Math.round(openPx));
  const isLine = (x) => +((((x + at) % PITCH) + PITCH) % PITCH < WIDE), crossed = mean((x) => { let s = 0; for (let k = 0; k < n; k++) s += isLine(x - k); return stored(DARK + ((LINE - DARK) * s) / n); }), along = mean((y) => +(y % PITCH < WIDE));
  return lookOf((x, y) => { const v = Math.round(along[y] * stored(LINE) + (1 - along[y]) * crossed[x]); return [v, v, v]; });
}

test('the blur that grows from one step to two as a hand sets out is no step of the light, and as much more light with the same blur is one', () => {
  // (the pace is the same in both pictures, and the tracker allowed for the pace alone)
  const PACES = [[24, 24], [23.5, 41], [24, 48], [24, 48], [24, 48]], slide = (from, says, print) => PACES.map(([stepPx, openPx], i) => [i + 1, weave(openPx, from + 23.5 * i, print), { stepPx, flat: true, gonePx: 23.5 * (i + 1), ...(says && { openPx }) }]);
  // (the slide begun at ten places of the weave)
  const among = (looks) => Array.from({ length: 10 }, (_, k) => told(looks(7 * k)).length).filter(Boolean).length;
  assert.equal(among((from) => slide(from, true)), 0); assert.ok(among((from) => slide(from, false)) >= 3, 'by the pace alone some of them are: what the page said till Fri 25 Dec 2026');
  // (nor does light that comes with a longer blur count whole, where the hand has slowed a little meanwhile)
  assert.equal(among((from) => slide(from, true, [60, 4, 240])), 0);
  // (and pictures a quarter lighter than the one before, from the fourth on, with a blur of one length)
  assert.equal(among((from) => slide(from, true).map(([n, pixels, more], i) => [n, i < 3 ? pixels : pixels.map((v, k) => (k % 4 < 3 ? Math.min(255, v * 1.25) : v)), more])), 10);
});

/** Two colours side by side on a dark ground, their middle at x. */
const pair = (x0, turned = false) => lookOf((x, y) => (x < x0 - 6 || x >= x0 + 6 || y < 9 || y >= 23 ? [19, 19, 23] : (x < x0) !== turned ? [178, 76, 60] : [40, 116, 150]));

test('two looks half a second apart are of one place only where the picture has gone nowhere between them', () => {
  // (on a phone the meter looks at three pictures and then for half a second at none. The open tile sets out slowly for home and comes there slowly: at both ends it hardly moved, and it had gone 100 px)
  const home = (gonePx) => [[1, pair(12), { stepPx: 1.6, flat: true, gonePx: 1.6, openPx: 1.6 }], [30, pair(18), { flat: true, gonePx, openPx: 0, restSnap: true }]];
  assert.deepEqual(told(home(105)), []);
  assert.deepEqual(told(home(1.6)), ['chroma-pop'], 'where it stood, and is another picture, that is a pop');
  // (and where nobody says how far it went it is judged as ever: a figure that is turned)
  assert.deepEqual(told(home(105).map(([n, p, { gonePx, openPx, flat, ...more }]) => [n, p, more])), ['chroma-pop']);
});

test('a pane that one piece of the print fills, or a third of one, is neither blank nor emptied; and each is where no piece is so large', () => {
  const print = lookOf((x, y) => ((x >> 2) + (y >> 2)) % 2 ? [213, 158, 178] : [60, 44, 50]), black = lookOf(() => BLACK), foot = lookOf((x, y) => (y >= 21 ? BLACK : (x >> 2) % 2 ? [213, 158, 178] : [60, 44, 50]));
  const near = (skipBlank) => ({ flat: true, gonePx: 0, openPx: 0, skipBlank }), rest = (pixels, more, n = 5) => Array.from({ length: n }, (_, i) => [2 + 6 * i, pixels, more]);
  // (the gap between the Pebbles is black)
  assert.deepEqual(told([[1, print, near(true)], ...rest(black, near(true))]).filter((k) => /blank|vanish/.test(k)), []);
  assert.deepEqual(told([[1, print, near(false)], ...rest(black, near(false))]), ['blank-pop', 'content-vanished']);
  assert.deepEqual(told([[1, print, near(true)], ...rest(foot, near(true))]).filter((k) => /blank/.test(k)), []);
  assert.deepEqual(told([[1, print, near(false)], ...rest(foot, near(false))]).filter((k) => /blank/.test(k)), ['partial-blank-pop', 'partial-blank']);
});

test('over a gap in which it has gone on the pane shows another place of what lies open, and may have less at its foot', () => {
  const print = lookOf((x, y) => ((x >> 2) + (y >> 2)) % 2 ? [213, 158, 178] : [60, 44, 50]), foot = lookOf((x, y) => (y >= 21 ? BLACK : ((x >> 2) + (y >> 2)) % 2 ? [213, 158, 178] : [60, 44, 50]));
  const pinch = (picture, gonePx) => [[1, print, { stepPx: 24, zooming: true, flat: true, gonePx: 24, openPx: 48 }], [picture, foot, { stepPx: 12, zooming: true, flat: true, gonePx, openPx: 24 }]];
  assert.deepEqual(told(pinch(13, 280)).filter((k) => /blank/.test(k)), []);
  assert.deepEqual(told(pinch(2, 48)).filter((k) => /blank/.test(k)), ['partial-blank-pop'], 'from one picture to the next it is a pop');
  assert.deepEqual(told(pinch(13, 24)).filter((k) => /blank/.test(k)), ['partial-blank-pop'], 'and where it stood');
  // (and all of the pane may be of one colour there)
  const black = lookOf(() => BLACK), emptied = (picture, gonePx) => told([[1, print, { stepPx: 24, flat: true, gonePx: 24, openPx: 48 }], [picture, black, { stepPx: 12, flat: true, gonePx, openPx: 24 }]]).filter((k) => /blank/.test(k));
  assert.deepEqual([emptied(13, 280), emptied(2, 36), emptied(13, 24)], [[], ['blank-pop'], ['blank-pop']]);
  // (of a tile so near that one piece may fill the pane another place has more of that piece, or less: on a phone the lit part went from 0.38 of the pane to 0.15 between two looks at one pinch)
  const lit = (part) => lookOf((x) => (x < part * SIDE ? [52, 52, 52] : BLACK)), covers = (skipBlank) => told([[1, lit(0.38), { stepPx: 10, flat: true, gonePx: 40, openPx: 20, skipBlank }], [13, lit(0.14), { stepPx: 10, flat: true, gonePx: 132, openPx: 20, skipBlank }]]);
  assert.deepEqual([covers(true), covers(false)], [[], ['thickness-pop']]);
});

test('one piece may fill the pane, and the page says that it is blank all the same where nothing is drawn on it', () => {
  const globals = swapGlobals({ document: { createElement: () => ({ getContext: () => null }) } });
  try {
    for (const dark of [true, false]) {
      const said = [], show = { pixels: null };
      const probes = createCanvasProbes({
        looker: { lookAt: (el, ground, got) => { assert.deepEqual(ground, GROUND[dark ? 'dark' : 'light']); got(show.pixels); return true; } }, isShown2: () => false, isShown3: () => true, getC3El: () => ({ width: 900, height: 700 }), isDark: () => dark, isInTick: () => false, getDisc: () => null,
      }, { fidelity: createFidelityTracker(), sample: (p, w, h, o) => said.push(o), readBack() {}, printKind: () => '', isMobile: () => false, isIdleMobile: () => false });
      let sight = true;
      const look = (pixels, flat) => { show.pixels = pixels; said.length = 0; probes.viewChanged(); assert.equal(probes.maybeScheduleSurfaceProbe({ drawn: true, moving: true, stepPx: 9, t: 1, force: true, flat }), true); return said[0]; };
      const one = lookOf(() => (dark ? BLACK : [255, 255, 255])), nothing = lookOf(() => GROUND[dark ? 'dark' : 'light']), flat = (onePiece) => ({ gonePx: 70, openPx: 18, onePiece, inSight: () => sight });
      assert.equal(look(one, flat(true)).skipBlank, true); assert.equal(look(nothing, flat(true)).skipBlank, false, 'the page\'s own ground, and nothing on it');
      assert.ok(!look(one, flat(false)).skipBlank && !look(one, null).skipBlank && !look(one, undefined).skipBlank);
      // (a hand that holds it may have taken it out of the pane, and then nothing is drawn there of right)
      sight = false; assert.equal(look(nothing, flat(true)).skipBlank, true); assert.equal(look(nothing, flat(false)).skipBlank, true); sight = true; assert.equal(look(nothing, flat(false)).skipBlank, false);
      // (and what the tracker is told with a look at what lies open, and of a figure that is turned)
      const { flat: lies, gonePx, openPx, stepPx, moving } = look(one, flat(false));
      assert.deepEqual([lies, gonePx, openPx, stepPx, moving], [true, 70, 18, 9, true]);
      assert.deepEqual(['flat', 'gonePx', 'openPx', 'skipBlank'].filter((k) => k in look(one, null)), []);
      probes.reset();
    }
  } finally { globals.restore(); }
});

test('a run against the drag is measured in the picture that is in sight, through the rest of the eye\'s own way', () => {
  // (the disc as the open tile lies in it, 400 px for its radius)
  const disc = { kind: 'H', chart: 'disc', Rpx: () => 400, toPoint: (x, y) => { const u = (x - 500) / 400, v = (400 - y) / 400; return u * u + v * v < 1 ? { p: fromDisc(u, v) } : null; }, toScreen: (p) => { const [u, v] = toDisc(p); return [500 + 400 * u, 400 - 400 * v]; } }, box = { width: 1000, height: 800 }, m = { kind: 'H', geo: {}, st: { view: I3 } };
  const along = (a, d) => mul(mul(rot(a), tx(d)), rot(-a)), seen = (steps, eye) => { const meter = createReleaseTurnMeter(() => 0); steps.forEach((S, i) => meter.frame(100 + 16 * i, { source: 'touch', seq: 1, held: !i }, m, disc, 'open', box, { H: so21StepToPSU(S) }, eye)); return meter.snapshot(); };
  // (a drag to the right, and a run that leaves it by a third of a right angle)
  const steps = [along(0, 0.05), along(Math.PI / 6, 0.05)], eye = mul(along(1, 1.1), rot(0.7)), through = seen(steps, eye), told = seen(steps.map((S) => mul(eye, mul(S, inv(eye)))), null), plain = seen(steps, null);
  for (const k of ['angleDeg', 'beforePx', 'afterPx']) assert.ok(Math.abs(through[k] - told[k]) < 0.11, `${k}: ${through[k]}, and as the eye has it ${told[k]}`);
  assert.equal(through.at, told.at); assert.ok(through.beforePx > 1.3 * plain.beforePx, `${through.beforePx} px, and in the Pattern ${plain.beforePx}`); assert.ok(through.angleDeg > 25);
});

// ---- the hand, through the page's own parts
/** The drift meter of the page over a surface that lies open. short: the camera takes the picture so much less far than the hand asks. */
function drifts(sig, { tile = 0, short = 0, px = 14 } = {}) {
  const S = openSheet(sig, { tile }), alerts = [], meter = createPanDrift({ emit: (kind, e) => { alerts.push(e.driftPx); return true; }, now: () => clock.now, frame: () => clock.now }), { movePattern } = S.parts.camera;
  S.parts.meters.getPanDrift = () => meter;
  if (short) S.parts.camera.movePattern = (from, to, ...more) => movePattern(from, to.map((v, i) => v + short * (from[i] - v)), ...more);
  drag(S, [560, 430], [560 + 9 * px, 430 + 3 * px], { moves: 9, stay: 30 })();
  S.frames(30);
  return { alerts, ...meter.snapshot() };
}

test('what a hand holds of the open picture stands under it, and the page tells of no drift; and a camera that falls behind is told', () => {
  // (the meter took the hand's places for places of the Pattern, and on oo, 23i and ∗642 the rest of the eye's own way lies between the two: of ten drags by lot four were told as a drift, up to 100 px on xxx)
  for (const [sig, tile] of [['oo', 0], ['oo', 0.5], ['23i', 0], ['*642', 0], ['3333', 0], ['442', 0.5], ['532', 0]]) {
    const even = drifts(sig, { tile });
    assert.ok(even.samples >= 9 && even.maxErrorPx < 0.05 && !even.flagged && !even.alerts.length, `${sig}, ${tile}: ${JSON.stringify(even)}`);
    const short = drifts(sig, { tile, short: 0.4, px: 26 });
    assert.ok(short.flagged > 0 && short.maxErrorPx > 2, `${sig}, ${tile}, two fifths behind: ${JSON.stringify(short)}`);
  }
});

test('the hand counts how often the wall has held what was slid on a trackpad, and never what a hand holds, nor a ball, which has none', () => {
  for (const sig of ['3333', '442', '532']) {
    const S = openSheet(sig), { openHand } = S.parts, was = openHand.walls;
    swipe(S, 6, 6, 2, [600, 430]); S.frames(30); assert.equal(openHand.walls, was, `${sig}: a short one`);
    for (let i = 0; i < 4; i++) { swipe(S, 20, 60, 10, [600, 430]); S.frames(20); }
    const met = openHand.walls; assert.ok(sig === '532' ? met === was : met > was + 4, `${sig}: a long one, ${met - was} times`);
    drag(S, [300, 430], [900, 440])(); assert.equal(openHand.walls, met, `${sig}: a hand takes it where it goes`);
  }
});

test('home at a stroke, where little motion is asked for, the page says itself that another picture comes, and in its own time it does not', () => {
  // (as the Pattern's own way home does. Till then 16 of 24 were a pop)
  for (const calm of [true, false]) {
    const S = openSheet('3333'), said = []; S.parts.meters.fidelity.suppress = (ms) => said.push(ms); reader.calm = calm;
    try {
      drag(S, [560, 430], [700, 470])(); S.frames(60); assert.ok(S.told.hand); assert.deepEqual(said, []);
      assert.equal(S.parts.openHand.comeBack() > 0, !calm); assert.deepEqual(said, calm ? [450] : []); S.frames(60); assert.equal(S.told.hand, null);
      S.parts.openHand.comeBack(); assert.equal(said.length, +calm, 'and nothing where it is home already');
    } finally { reader.calm = false; }
  }
});

test('the hand says beforehand which event will move what lies open, for the time to its picture: the end of a swipe that has turned the figure will not', () => {
  for (const sig of ['3333', '442', '532']) {
    const S = openSheet(sig, { t: 0.2 }), { openHand } = S.parts, at = [600, 430], byNow = () => JSON.stringify(S.told.hand?.by ?? null), pointer = (type, id) => ({ type, pointerId: id, timeStamp: clock.now });
    /** What it says of the next event of a wheel, and whether that moves the picture. */
    const wheel = (dx) => { const says = openHand.takes({ type: 'wheel', timeStamp: clock.now }), was = byNow(); swipe(S, 1, dx, 3, at); S.frames(3); return [says, byNow() !== was]; };
    assert.deepEqual(wheel(9), [false, false], `${sig}: over the figure`);
    S.way(0, 0);
    // (the system goes on with a swipe for a second and more. A key that was pressed after it stopped its clock: 1.9 s from the hand to its picture)
    for (let i = 0; i < 4; i++) assert.deepEqual(wheel(6), [false, false], `${sig}: it began on the figure, and runs on over the tile`);
    S.frames(20);
    assert.deepEqual(wheel(6), [true, true], `${sig}: another swipe`);
    S.frames(20);
    // (a finger that was down on the figure takes hold with its next move once the tile lies flat, and one that is down on the tile has it)
    const T = openSheet(sig, { t: 0.2 }), says = (type, id) => T.parts.openHand.takes(pointer(type, id));
    assert.equal(says('pointerdown', 1), false); T.say('pointerdown', 1, at); assert.equal(says('pointermove', 1), false);
    T.way(0, 0); T.frames(2);
    assert.deepEqual([says('pointermove', 1), says('pointerdown', 2), says('pointermove', 2)], [true, true, false]);
    T.say('pointermove', 1, [604, 430]); T.frames(2); assert.equal(says('pointermove', 1), true); T.say('pointerup', 1, [604, 430]); assert.equal(says('pointermove', 1), false);
    // (on the way home a finger that was let go of holds nothing)
    drag(T, at, [700, 460])(); T.frames(60);
    const lift = drag(T, at, [640, 440]); assert.ok(T.parts.openHand.comeBack() > 0); T.frames(2); assert.equal(says('pointermove', 1), false, 'it is on its way home'); lift();
  }
});
