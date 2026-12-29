// The plan of a card that stays late (src/plan-late.js): what lies past the last level of its class, and by what evidence it is given it.
// His ask of Wed 23 Dec 2026: "Look at the fn-telemetry to see problems with rendering speed, drops in frames, hitches, fix the most
// impactful problems". The cards and the times below are that telemetry's. What is held: a card is behind only where it is the card that
// is late; and between two levels there is room, so that none is given and taken back in turn. His own devices were given nothing here
// until Mon 28 Dec 2026; since then every one of them has a softer picture, by his yes of Fri 25 Dec ("Regarding the question yes to
// all"), and none of them another level by it. How the governor goes by it: test/governor.test.js, and by the softer picture
// test/governor-softer.test.js and test/late-card.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pastClass, arrears, hasRoom, inkSide, lateness, paneShare, softerAt, softest, SOFTER } from '../src/plan-late.js';
import { classifyGpu, deviceView, DEVICE_ROWS, GPU_CLASSES } from '../src/device-profile.js';
import { createPageLod } from '../src/page-lod.js';
import { createGovernor } from '../src/governor.js';
import { density } from '../src/browser.js';

const LOOKS = 2 * 60;                                        // a minute of looks at the meter
/** How many looks alike it takes until the card is behind by 1: the governor's sum. Infinity: a minute does not do. */
function looksToAct(gpuClass, look) {
  let behind = 0;
  for (let i = 1; i <= LOOKS; i++) if ((behind = Math.max(0, behind + arrears({ gpuClass }, look))) >= 1) return i;
  return Infinity;
}
/** A look of half a second in which `share` of the thirty pictures were lost, and a picture took the card `cardMs`. */
const look = (share, cardMs = 0) => ({ dFrames: Math.round(30 * (1 - share)), dLost: Math.round(30 * share), cardMs });
const past = (renderer, flags) => pastClass(deviceView(flags, classifyGpu(renderer, { ...flags, maxTextureSize: 16384 }).gpuClass), renderer);
const DESK = { isPhone: false, isTouch: false }, TABLET = { isPhone: false, isTouch: true }, PHONE = { isPhone: true, isTouch: true };

test('his own devices get a softer picture past their class and no other level, whatever name the browser has for the card', () => {
  for (const [who, renderer, flags] of [
    ['the laptop, Chrome', 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5, Unspecified Version)', DESK],
    ['the laptop, Safari', 'Apple GPU', DESK],
    ['the laptop, Firefox', 'Apple M1, or similar', DESK],
    ['an iPad', 'Apple GPU', TABLET],
    ['an iPad with a mouse', 'Apple GPU', DESK],
    ['the Pixel 9', 'ANGLE (ARM, Mali-G715, OpenGL ES 3.2)', PHONE],
    ['the Pixel 10', 'ANGLE (Imagination Technologies, PowerVR D-Series DXT-48-1536, OpenGL ES 3.2)', PHONE],
    ['any of them, before a context has named the card', '', DESK],
    ['any of them, before a context has named the card', '', TABLET],
    ['any of them, before a context has named the card', '', PHONE],
  ]) assert.equal(past(renderer, flags), renderer ? 'softer' : '', `${who}: ${renderer || 'no name'}`);
  // and no name of Apple's is given anything else under any class that a rule may have for it
  for (const { view } of DEVICE_ROWS) for (const name of ['Apple GPU', 'Apple M9', 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5 Max, Unspecified Version)', '', undefined]) {
    assert.equal(pastClass(view, name), name ? 'softer' : '', `${view.formFactor} ${view.gpuClass}: ${name}`);
  }
});

test('a small card has level 3 past its class, a locked desk the levels of an integrated card, and a phone of the middle class a softer picture', () => {
  for (const [renderer, flags, want] of [
    ['ANGLE (Intel, Mesa Intel(R) UHD Graphics 600 (GLK 2), OpenGL 4.6)', DESK, 'least'],
    ['Intel(R) HD Graphics, or similar', DESK, 'least'],
    ['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)', DESK, 'least'],
    ['Adreno (TM) 650, or similar', PHONE, 'least'],
    ['ANGLE (ARM, Mali-G78, OpenGL ES 3.2)', PHONE, 'least'],
    ['ANGLE (ARM, Mali-G615, OpenGL ES 3.2)', TABLET, 'least'],
    // (a laptop's card that shares its memory and says so nowhere, and two that are what their names say)
    ['ANGLE (Intel, Intel(R) Arc(TM) 140T GPU (32GB) (0x00007D51) Direct3D11 vs_5_0 ps_5_0, D3D11)', DESK, 'small'],
    ['ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)', DESK, 'small'],
    ['ANGLE (NVIDIA, NVIDIA GeForce RTX 5080 (0x00002C02) Direct3D11 vs_5_0 ps_5_0, D3D11)', DESK, 'small'],
    ['ANGLE (Qualcomm, Adreno (TM) 740, OpenGL ES 3.2)', PHONE, 'softer'],
  ]) assert.equal(past(renderer, flags), want, renderer);
});

test('a picture gets softer by its pixels first and then by its ink, a tenth of the width at a time at the most', () => {
  assert.deepEqual(SOFTER[0], { size: 1, ink: 1 });
  SOFTER.slice(1).forEach(({ size, ink }, k) => {
    const was = SOFTER[k];
    assert.ok(size <= was.size && ink <= was.ink && size * ink < was.size * was.ink && was.size - size < 0.1001, `step ${k + 1}`);
    assert.ok(ink === was.ink || size === was.size, `step ${k + 1} changes one of the two`);
  });
  // (his iPad's whole picture is 2237 px wide, and its level 2 has 1594: the softest is as small, and no smaller)
  assert.ok(Math.abs(2237 * SOFTER.at(-1).size - 1594) < 40);
  assert.deepEqual([softest(DESK), softest(TABLET), softest(PHONE), softest(PHONE, true)], [4, 4, 3, 2]);
  // (level 2 of a desk or a tablet has as few pixels by itself; a phone's levels draw as many as level 0)
  for (const tier of [0, 1, 2, 3]) assert.deepEqual([DESK, TABLET, PHONE].map((dev) => softerAt(dev, tier, 3)), tier < 2 ? [3, 3, 3] : [0, 0, 3], `level ${tier}`);
  for (const res of [256, 512, 576, 768, 1024, 1536, 2048]) {
    assert.equal(inkSide(res, 1), res);
    assert.ok(inkSide(res, 0.75) % 64 === 0 && Math.abs(inkSide(res, 0.75) - 0.75 * res) <= 32, `${res}`);
  }
});

test('a card whose picture may get softer is behind by how often it was late, and a desk only where its card was at work', () => {
  /** How long until a step, in seconds, for a card that is late with `share` of sixty pictures a second, once each time (`cardMs`: what it says that a picture took it, 0: nothing). */
  const until = (dev, share, dAtWork = -1, steps = 0, cardMs = 0) => {
    let behind = 0, owed = 0;
    for (let i = 1; i <= 2 * 120; i++) {
      owed += 30 * share;
      const dCardLate = Math.floor(owed); owed -= dCardLate;
      if ((behind = Math.max(0, behind + lateness(dev, { dFrames: 30, dCardLate, dAtWork, cardMs }, steps))) >= 1) return i / 2;
    }
    return Infinity;
  };
  for (const [share, sooner, later] of [[0, Infinity, Infinity], [0.0065, Infinity, Infinity], [0.01, 5, 25], [0.02, 3, 6], [1 / 6, 1.5, 1.5]]) {
    const at = until(TABLET, share);
    assert.ok(at >= sooner && at <= later, `a tablet, ${(100 * share).toFixed(1)} % late: ${at} s`);
  }
  // for a picture that is softer already a little more is let go, and never so much that a sixth of the pictures would pass
  for (let steps = 1; steps < SOFTER.length; steps++) assert.ok(until(TABLET, 0.02, -1, steps) >= until(TABLET, 0.02, -1, steps - 1) && until(TABLET, 1 / 6, -1, steps) <= 2.5, `step ${steps}`);
  // in Chrome: only while its card was at work with the picture before as most of them were begun. In Safari, and on a phone, one time in every half second is let go
  for (const dev of [DESK, PHONE]) assert.deepEqual([until(dev, 1 / 6, 30), until(dev, 1 / 6, 14), until(dev, 1 / 6, 0)], [1.5, Infinity, Infinity]);
  for (const [dev, dAtWork, want] of [[DESK, -1, Infinity], [PHONE, 30, Infinity], [DESK, 30, 2.5]]) assert.equal(until(dev, 1 / 30, dAtWork), want);
  // and a card that tells its time is late only while that is long: his M5 takes 3 ms for his Jets, whatever else holds a picture up
  for (const dev of [DESK, PHONE]) assert.deepEqual([3, 5.9, 6, 18].map((ms) => until(dev, 1 / 6, 30, 0, ms)), [Infinity, Infinity, 1.5, 1.5]);
  // however bad one look is, it does not do alone
  for (const dev of [DESK, TABLET, PHONE]) assert.ok(lateness(dev, { dFrames: 5, dCardLate: 9, dAtWork: 5 }) < 0.5);
});

test('a card is behind while it is the card that is late, sooner the later it is', () => {
  // [the class, what was lost, what the card took for a picture (0: not told)], and the looks it takes, two a second
  for (const [who, gpuClass, share, cardMs, want] of [
    ['a UHD 600, the Jets under Play', 'desktop_igpu', 0.75, 55, 3],
    ['a UHD 600, the Jets at rest', 'desktop_igpu', 0.27, 14.9, 6],
    ['a UHD 600, a print that costs it little', 'desktop_igpu', 0.07, 8.6, Infinity],
    ['the same with more lost, by what else goes on in the machine', 'desktop_igpu', 0.5, 8.6, Infinity],
    ['a UHD 620 that waits for the page\'s script', 'desktop_igpu', 0.5, 5, Infinity],
    ['a UHD 620 while a battery saver holds the clock at 30 Hz', 'desktop_igpu', 0.5, 12, Infinity],
    ['a UHD 620 while something else in the machine takes a third of its pictures', 'desktop_igpu', 1 / 3, 12, Infinity],
    ['one that needs a quarter of a second for a picture, and draws two in a look', 'desktop_igpu', 0.9, 260, 3],
    ['an HD Graphics in Firefox', 'desktop_igpu', 0.4, 0, 4],
    ['an HD Graphics in Firefox, a quarter lost', 'desktop_igpu', 0.25, 0, 10],
    ['an HD Graphics in Firefox, one picture in eight lost', 'desktop_igpu', 1 / 8, 0, Infinity],
    ['an Adreno 650 in Firefox', 'mobile_low', 0.25, 0, 10],
    ['an Arc 140T, held at level 0', 'desktop_high', 0.6, 47.5, 3],
    ['a strong card in a slow machine', 'desktop_high', 0.6, 4, Infinity],
    ['a strong card, just late, on a very large window', 'desktop_high', 0.3, 15, Infinity],
    ['a desk that does not tell, a fifth lost', 'desktop_high', 0.2, 0, Infinity],
    ['a desk that does not tell, most of them lost', 'desktop_high', 0.8, 0, 4],
  ]) assert.equal(looksToAct(gpuClass, look(share, cardMs)), want, who);
  // (Chrome has a timer, and the Clocks, the Ripples or a figure alone do not ask it: the lock of a strong desk holds)
  assert.equal(looksToAct('desktop_high', { ...look(0.5), canTell: true }), Infinity);
  // a look in which all were drawn takes some of it back, and one with no picture due says nothing for the card
  for (const gpuClass of GPU_CLASSES) {
    assert.ok(arrears({ gpuClass }, look(0, 30)) < 0, gpuClass);
    assert.ok(arrears({ gpuClass }, { dFrames: 0, dLost: 0, cardMs: 0 }) < 0, gpuClass);
    // (however bad one look is, it does not do alone: a stall is not a card that stays late)
    assert.ok(arrears({ gpuClass }, look(1, 400)) < 0.5, gpuClass);
  }
  // Four seconds in which something else had the machine, on a card that does not tell: a Voronoi that lost one picture in twenty over the
  // minute was given level 3 for them, and lost no fewer there.
  let behind = 0;
  for (const [dFrames, dLost] of [[60, 4], [54, 10], [51, 17], [45, 17], [45, 26], [59, 6], [58, 7]]) for (let k = 0; k < 2; k++) {
    behind = Math.max(0, behind + arrears({ gpuClass: 'desktop_igpu' }, { dFrames, dLost, cardMs: 0 }));
    assert.ok(behind < 1, `${dLost} of ${dFrames + dLost} lost: behind by ${behind.toFixed(2)}`);
  }
});

test('between two levels there is room: a card that is given the level above again is not behind there, by the time it told', () => {
  // Level 2 has 1 / .62 / .62 = 2.6 times the pixels of level 3, and a desk's level 0 can cost six times its level 1.
  for (let ms = 0.5; ms < 60; ms += 0.1) {
    if (hasRoom(3, { cardMs: ms })) assert.ok(arrears({ gpuClass: 'desktop_igpu' }, look(0.5, ms * 2.5)) < 0, `level 3 at ${ms} ms`);
    if (hasRoom(1, { cardMs: ms })) assert.ok(arrears({ gpuClass: 'desktop_high' }, look(0.5, ms * 6)) < 0, `a desk's level 1 at ${ms} ms`);
  }
  assert.ok(hasRoom(3, { cardMs: 3.9, winLost: 90, winFrames: 90 }) && !hasRoom(3, { cardMs: 4 }));
  assert.ok(hasRoom(1, { cardMs: 2.4, winLost: 90, winFrames: 90 }) && !hasRoom(1, { cardMs: 2.5 }));
  // a card that does not tell is tried while it loses no more than any card: a picture in a hundred is no reason to keep it softer
  for (const tier of [1, 3]) for (const [winLost, winFrames, want] of [[0, 180, true], [2, 178, true], [14, 166, true], [15, 165, false], [90, 90, false]]) {
    assert.equal(hasRoom(tier, { cardMs: 0, winLost, winFrames }), want, `level ${tier}, ${winLost} lost of ${winLost + winFrames}`);
  }
});

test('a print that is no fluid moves with fewer pixels at level 3, never under a finger, and with as many as its picture is soft by', () => {
  for (const tier of [0, 1, 2, 3]) for (const isTouch of [false, true]) for (const isFluid of [false, true]) {
    const want = tier === 3 && !isTouch && !isFluid ? 0.7 : 1;
    assert.equal(paneShare(tier, { isTouch, isFluid }), want, `level ${tier}, touch ${isTouch}, fluid ${isFluid}`);
    for (const { size } of SOFTER) assert.equal(paneShare(tier, { isTouch, isFluid, size }), isFluid ? 1 : Math.min(size, want), `the same, ${size} of its size`);
  }
});

test('a picture is drawn whole once it has rested, and not in the middle of a stroke that slides it with none drawn, as a hand slides the open tile', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const asked = globalThis.requestAnimationFrame; globalThis.requestAnimationFrame = () => 1;
  let now = 5000, drawn = 0; t.mock.method(performance, 'now', () => now);
  const page = { pane: { dirty2: false }, view: { movedAt: now } }, lod = createPageLod({ page, disc: { fading: () => false } });
  const goes = (frames, moves) => { for (let i = 0; i < frames; i++) { now += 16; if (moves) page.view.movedAt = now; t.mock.timers.tick(16); if (page.pane.dirty2) { page.pane.dirty2 = false; drawn++; lod.finishRestTimer(now - page.view.movedAt >= 180, now, false); } } };
  try {
    // (the governor has asked for one picture as the stroke begins)
    page.pane.dirty2 = true; goes(90, true); assert.equal(drawn, 1, 'in a stroke of a second and a half');
    goes(10, false); assert.equal(drawn, 1, 'and it has rested for 160 ms'); goes(3, false); assert.equal(drawn, 2, 'whole, once it has rested'); goes(60, false); assert.equal(drawn, 2, 'and that is all');
  } finally { globalThis.requestAnimationFrame = asked; }
});

test('the page moves such a print with .7 of the screen\'s pixels each way at level 3, through a run of strokes, and has all of them again at rest', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const asked = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = () => 1;
  // (the disc says for 80 ms after a hand has moved that it holds the picture, and the governor that a finger is down for as long as it is)
  let tier = 3, isTouch = false, isFluid = false, resized = 0, now = 1000, size, isHeld = false, isGoing = false, isDown = false;
  const page = { pane: { dirty2: false }, view: { m: { kind: 'E', st: { orders: [6, 3, 2] } }, chartKind: 'plane', movedAt: 0 }, print: { kind: 'chain' }, figure: { phases: [] }, hand: {} };
  const lod = createPageLod({
    page, fluid: { setOverlayDirty() {} }, playCtrl: { getPlay: () => null }, camAcc: { frame: { E: [1, 0, 3, 0] } },
    disc: { invalidateSize: () => { resized++; }, moving: () => isGoing, holding: () => isHeld, scaleE: 100, Rpx: () => 300, renderPath: () => 'chain-gl' },
    governor: { snapshot: () => ({ tier, isTouch, gpuClass: 'desktop_igpu', mode: 'auto', size, touchActive: isDown }), noteMotion() {}, noteRest: () => false, restDueIn: () => Infinity },
    fluidy: () => isFluid, activeChart: () => 'plane',
  });
  const moves = (frames) => { for (let i = 0; i < frames; i++) { lod.noteMotion(now += 16, { stepSec: 1 / 60 }, page.view.m, null); t.mock.timers.tick(16); } };
  try {
    // three strokes, a third of a second and more apart: one change for all of them, and the picture stands small between two
    for (let stroke = 0; stroke < 3; stroke++) {
      moves(20);
      assert.deepEqual([density(), resized], [0.7, 1], `stroke ${stroke}`);
      t.mock.timers.tick(400);
      assert.deepEqual([density(), resized], [0.7, 1], `after stroke ${stroke}`);
    }
    page.pane.dirty2 = lod.lodGov.justRestored = false;
    t.mock.timers.tick(400);
    // (and it is drawn again then, as a picture that a rest has sharpened)
    assert.deepEqual([density(), resized, page.pane.dirty2, lod.lodGov.justRestored], [1, 2, true, true]);
    t.mock.timers.tick(5000);
    assert.equal(resized, 2);
    // a print that goes on by itself (the Clocks, Draw's wheels) does not rest when the picture stands
    moves(3);
    for (let i = 0; i < 200; i++) { lod.noteOwnFrame(); t.mock.timers.tick(16); }
    assert.deepEqual([density(), resized], [0.7, 3]);
    t.mock.timers.tick(1000);
    assert.deepEqual([density(), resized], [1, 4]);
    // the level goes up in the middle of a motion: whole in the next frame
    moves(3);
    tier = 2;
    moves(1);
    assert.deepEqual([density(), resized], [1, 6]);
    // nothing of it at the other levels, for a fluid, or under a finger
    for ([tier, isTouch, isFluid] of [[0, false, false], [1, false, false], [2, false, false], [3, true, false], [3, false, true], [3, true, true]]) {
      moves(5);
      lod.noteOwnFrame();
      assert.equal(density(), 1, JSON.stringify([tier, isTouch, isFluid]));
      t.mock.timers.tick(2000);
      assert.deepEqual([density(), resized], [1, 6], JSON.stringify([tier, isTouch, isFluid]));
    }
    // a card that is late and is no small one (plan-late.js, SOFTER): under Play and in a print's own frames its picture has as many pixels as it is soft by, at rest all of them
    [tier, isTouch, isFluid, size] = [0, true, false, 0.9];
    moves(3); assert.deepEqual([density(), resized], [0.9, 7]);
    size = 0.8; moves(3); assert.deepEqual([density(), resized], [0.8, 8]);
    t.mock.timers.tick(1000); assert.deepEqual([density(), resized], [1, 9]);
    lod.noteOwnFrame(); assert.deepEqual([density(), resized], [0.8, 10]);
    t.mock.timers.tick(1000); assert.deepEqual([density(), resized], [1, 11]);
    // and under a finger it keeps through a stroke what the stroke began with
    isHeld = true; moves(3); size = 0.7; moves(3); assert.deepEqual([density(), resized], [0.8, 12]);
    isHeld = false; moves(1); assert.deepEqual([density(), resized], [0.7, 13]);
    isHeld = true; size = 0.8; moves(3); assert.deepEqual([density(), resized], [0.8, 14]);
    // Nothing changes under a finger that stands still on the picture, however long, and what a step has done meanwhile waits as well. Once it is up the picture is whole in the first that stands: it stood soft for 0.7 s and then leapt
    const stands = (ms) => { for (let i = 0; i < ms; i += 20) { now += 20; t.mock.timers.tick(20); } }, real = t.mock.method(performance, 'now', () => now);
    isDown = true; size = 0.7; stands(80); isHeld = false; lod.noteStill(now += 16); stands(3000); assert.deepEqual([density(), resized], [0.8, 14], 'the finger stands still');
    isHeld = true; moves(3); assert.deepEqual([density(), resized], [0.8, 14], 'and goes on');
    isHeld = isDown = false; lod.lodGov.justRestored = false; lod.noteStill(now += 16); assert.deepEqual([density(), resized, lod.lodGov.justRestored], [1, 15, true]);
    stands(2000); assert.equal(resized, 15, 'and that is all');
    // (or a tenth of a second after the last picture that moved, where none that stands is drawn)
    isHeld = isDown = true; moves(3); stands(1000); isHeld = isDown = false; assert.deepEqual([density(), resized], [0.7, 16]); page.pane.dirty2 = false; stands(120); assert.deepEqual([density(), resized, page.pane.dirty2], [1, 17, true]);
    // a coast goes on by itself, however late its next picture is
    moves(3); isGoing = true; lod.noteStill(now += 16); stands(400); assert.deepEqual([density(), resized], [0.7, 18], 'a coast');
    isGoing = false; lod.noteStill(now += 16); assert.deepEqual([density(), resized], [1, 19]);
    // a wheel's motion has gaps, and a print's own frames may be far apart: there it waits as long as before; so does the small card
    isTouch = false; moves(3); lod.noteStill(now += 16); stands(600); assert.deepEqual([density(), resized], [0.7, 20], 'a wheel');
    stands(200); assert.deepEqual([density(), resized], [1, 21]);
    isTouch = true; moves(1); lod.noteOwnFrame(); lod.noteStill(now += 16); stands(600); assert.deepEqual([density(), resized], [0.7, 22], 'a frame of its own'); stands(200);
    [tier, size, isTouch] = [3, 1, false]; moves(3); lod.noteStill(now += 16); stands(600); assert.deepEqual([density(), resized], [0.7, 24], 'the small card');
    real.mock.restore();
  } finally {
    globalThis.requestAnimationFrame = asked;
  }
});

// Until Mon 28 Dec 2026 the page asked once, 0.7 s after a motion, and a rest counts for the governor after four: so what one quick drag had cost a
// phone or an iPad stayed until another print or surface came (docs/reports/fixes-that-wait/quality-controllers.md, qc-1: fourteen of his episodes).
test('what a quick drag has cost comes back when the picture has rested, for the page asks until it is due', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let now = 10000, isHeld = false, isFluid = false;
  t.mock.method(performance, 'now', () => now);
  const goes = (ms) => { for (let k = 0; k < ms; k += 20) { now += 20; t.mock.timers.tick(20); } };
  const page = { pane: { dirty2: false }, view: { m: { kind: 'E', st: { orders: [6, 3, 2] } }, chartKind: 'plane', movedAt: 0 }, print: { kind: 'chain' }, figure: { phases: [] }, hand: {} };
  const governor = createGovernor({ renderer: 'ANGLE (ARM, Mali-G715, OpenGL ES 3.2)', ...PHONE, search: '', hash: '' });
  const lod = createPageLod({
    page, fluid: { setOverlayDirty() {} }, playCtrl: { getPlay: () => null }, camAcc: { frame: { E: [1, 0, 3, 0] } }, governor, fluidy: () => isFluid, activeChart: () => 'plane',
    disc: { invalidateSize() {}, moving: () => false, holding: () => isHeld, scaleE: 100, Rpx: () => 300, renderPath: () => 'chain-gl' },
  });
  const drag = () => { governor.noteMotion(now, { workloadKey: 'a', hardMotion: true }); lod.noteMotion(now, { stepSec: 1 / 60 }, page.view.m, null); };
  try {
    drag(); assert.equal(governor.tier, 1);
    goes(3900); assert.equal(governor.tier, 1);
    goes(300); assert.equal(governor.tier, 0, 'after four seconds of rest');
    // a finger that stands still on the picture is no rest, and it is over when the finger is up, with no motion after it
    goes(30000); drag(); isHeld = true; goes(9000); assert.equal(governor.tier, 1);
    isHeld = false; goes(800); assert.equal(governor.tier, 0);
    // a flow goes on while the picture stands. What a quick drag had cost it comes back too, for no late frame had asked for it
    goes(30000); isFluid = true; drag(); goes(4200); assert.equal(governor.tier, 0);
  } finally { governor.dispose(); }
});
