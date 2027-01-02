// place-hand.test.js — Alt with a drag, or three fingers: the whole picture goes along in its pane, and the surface lies still in it (place-hand.js). His note of Sat 26 Dec 2026, 21:34, of Riemann's sphere, which a zoom had
// left nearly a radius beside the middle: "I want to be able to Alt, Drag, to move it to a better place." The Pattern is the page's own disc, hand and camera by a clock turned by hand (_pattern-hand.js), the Surface its own
// stage (gl3.js), Zip it up its own hand (zipview-hand.js).
import test from 'node:test';
import assert from 'node:assert/strict';

import { along, apart, line, opens, patternUnder } from './_pattern-hand.js';
import { clock, notches, openSheet, panel } from './_open-hand-helpers.js';
import { swapGlobals } from './_dom.js';
import { createProxyMockGl } from './_gl-mock.js';
import { FRAME, turned } from './_figure-hand.js';
import { fakeClock } from './_clock.js';
import { IN_SIGHT, asksForPlace, createPlaceHand, keptInSight, placePx } from '../src/place-hand.js';
import { openingZ } from '../src/sphere-chart.js';
import { SLIDE_AS_ZOOM, zoomOrSlide } from '../src/exposure.js';
import { stepOnBall } from '../src/print-canvas.js';
import { createStage3 } from '../src/gl3.js';
import { createMotionPacer } from '../src/vendor/motion/motion-60hz.js';
import { createPatchHand } from '../src/zipview-hand.js';
import { createCameraMotion, restingCamera } from '../src/vendor/zipper/render3d-motion.js';
import { cameraBetween } from '../src/vendor/zipper/render3d-shutter.js';
import { installHand } from '../src/vendor/zipper/render3d-hand.js';
import { makeCamera } from '../src/vendor/zipper/render3d-camera.js';
import { setFramesAhead } from '../src/ahead.js';
import { fullAddress, lookOf } from '../src/page-address.js';
import { makeModel } from '../src/model.js';
import { I3, apply, mul } from '../src/hyp.js';
import { isInSight } from '../src/open-wall.js';

/** Every chart whose picture has a place of its own in the pane, and those whose picture fills it from rim to rim. */
const ROUND = [['*642', 'disc'], ['3333', 'klein'], ['3333', 'soft'], ['*642', 'equi'], ['*642', 'area'], ['3333', 'log'], ['442', 'proj'], ['2222', 'riemann'], ['*22i', 'ring'], ['5•', 'plane'], ['*6•', 'plane'],
  ...['globe', 'stereo', 'projdisc'].map((c) => ['*532', c]), ['332', 'lambert']];
const FULL = [['442', 'plane'], ['3333', 'uhp'], ['3333', 'band'], ...['peirce', 'lee', 'mercator'].map((c) => ['*532', c])];
const HANDS = ['a mouse', 'a pencil', 'three fingers'], FINGERS = [[-40, 12], [0, -30], [40, 18]];

/** That hand holds the picture at `from` and goes to `to`, some frames on the way, and rests there. → its lift. (The place of three fingers is their middle) */
function takes(S, how, from, to, { n = 12, stay = 60, frame = () => S.frames() } = {}) {
  const three = how === 'three fingers', more = three ? { pointerType: 'touch' } : { pointerType: how === 'a pencil' ? 'pen' : 'mouse', altKey: true }, at = (p) => (three ? FINGERS.map(([x, y]) => [p[0] + x, p[1] + y]) : [p]);
  const all = (type, p) => at(p).forEach((q, i) => S.say(type, i + 1, q, more));
  if (three) at(from).forEach((q, i) => { S.say('pointerdown', i + 1, q, more); frame(); }); else { all('pointerdown', from); frame(); }
  for (const p of line(from, to, n).slice(1)) { all('pointermove', p); frame(); }
  for (let i = 0; i < stay; i++) frame();
  return () => all('pointerup', to);
}
const still = (M) => Math.hypot(...M.map((v, i) => v - (i % 4 ? 0 : 1)));
/** Three fingers on an iPad, which spread and turn as they go by (-60, 40): WebKit tells of them in gesture events of its own as well, from the second finger on. `frame` draws one. */
function onAnIpad(S, from, frame) {
  const touch = { pointerType: 'touch' }, tells = (type, k) => S.say(type, 0, from, { scale: 1 + 0.05 * k, rotation: 4 * k }), at = (i, k) => FINGERS[i].map((v, j) => from[j] + v * (1 + 0.05 * k) + [-6, 4][j] * k);
  for (const i of [0, 1, 2]) { S.say('pointerdown', i + 1, at(i, 0), touch); if (i === 1) tells('gesturestart', 0); frame(); }
  for (let k = 1; k <= 10; k++) { for (const i of [0, 1, 2]) S.say('pointermove', i + 1, at(i, k), touch); tells('gesturechange', k); frame(); }
  for (const i of [0, 1, 2]) { S.say('pointerup', i + 1, at(i, 10), touch); tells(i ? 'gestureend' : 'gesturechange', 11 + i); frame(); }
}

test('on every chart whose picture stands in the pane it goes with the hand, px for px, and the surface lies still in it', () => {
  for (const [sig, chart] of ROUND) for (const how of HANDS) {
    const S = patternUnder(sig, { chart }), from = [660, 350], to = [540, 440], place = S.disc.toPoint(...from) ? S.hold(from) : null, was = [S.disc.cx(), S.disc.cy()], says = `${sig} on ${chart}, ${how}`;
    const lift = takes(S, how, from, to), went = [S.disc.cx() - was[0], S.disc.cy() - was[1]];
    assert.ok(apart(went, [-120, 90]) < 1e-6, `${says}: the middle went ${went}`);
    assert.ok(still(S.gone()) < 1e-12 && S.page.view.patZoom === 1, `${says}: the surface has not turned in it`);
    if (place) assert.ok(apart(place(), to) < 1e-6, `${says}: the place under the hand is ${apart(place(), to)} px from it`);
    lift(); S.frames(90);
    assert.ok(apart([S.disc.cx() - was[0], S.disc.cy() - was[1]], [-120, 90]) < 1e-6 && !S.disc.moving(), `${says}: and what is put down stays there`);
  }
});

test('where the picture fills the pane from rim to rim that hand slides it as one finger does, and a strip goes up and down as well: no hand is dead', () => {
  for (const [sig, chart] of FULL) for (const how of HANDS) {
    const S = patternUnder(sig, { chart }), from = [660, 350], to = [600, chart === 'band' ? 350 : 390], place = S.hold(from), was = [S.disc.cx(), S.disc.cy()];
    takes(S, how, from, to)(); S.frames(60);
    assert.ok(apart(place(), to) < 1 && apart(was, [S.disc.cx(), S.disc.cy()]) === 0, `${sig} on ${chart}, ${how}: the place under the hand is ${apart(place(), to).toFixed(2)} px from it`);
  }
  for (const how of HANDS) {
    const S = patternUnder('*22i', { chart: 'plane' }), place = S.hold([660, 400]);
    takes(S, how, [660, 400], [600, 290])(); S.frames(60);
    assert.ok(apart(place(), [600, 290]) < 1e-6 && apart([S.disc.cx(), S.disc.cy()], [600, 290]) < 1e-6, `a frieze's strip, ${how}: ${place()}`);
    notches(S, 2, [600, 300]); S.frames(60); assert.ok(Math.abs(S.disc.cy() - 290) < 1e-6 && Math.abs(place()[1] - 290) < 1e-6, 'and a zoom goes about the height it stands at');
  }
});

test('and past 16 times, whose camera knows zooms alone, all of the picture goes along, its rim too', () => {
  for (const [sig, chart] of [['*642', 'disc'], ['3333', 'klein']]) for (const how of HANDS) {
    const S = patternUnder(sig, { chart }); for (let i = 0; i < 40; i++) notches(S, 1, [600 + 0.93 * 376, 400]);
    // (the camera's own frame goes along with it, and what the disc keeps is carried from one to the next: so are the places here)
    let M = I3; const { carry } = S.disc; S.disc.carry = (by) => { M = mul(by, M); carry(by); };
    const z = S.page.view.patLogZoom, places = [[660, 350], [420, 520], [600, 300]].filter((p) => S.disc.toPoint(...p)).map((p) => [p, S.disc.toPoint(...p).p]); assert.ok(S.disc.deep() && places.length && S.page.view.patZoom > 16);
    const rim = () => { const { h0Px, nx, ny } = S.disc.deep(); return [nx, ny].map((v) => v * h0Px); }, stood = rim();
    takes(S, how, [660, 350], [590, 410])(); S.frames(60);
    for (const [[x, y], own] of places) { const now = S.disc.toScreen(apply(M, own)); assert.ok(apart(now, [x - 70, y + 60]) < 0.05, `${sig} on ${chart}, ${how}: a place is ${apart(now, [x - 70, y + 60]).toFixed(3)} px from where the hand has taken it`); }
    const [nx, ny] = [S.disc.deep().nx, S.disc.deep().ny], to = rim();
    assert.ok(Math.abs((to[0] - stood[0] + 70) * nx + (to[1] - stood[1] - 60) * ny) < 0.5 && S.page.view.patLogZoom === z, `${sig} on ${chart}, ${how}: the rim went from ${stood.map(Math.round)} to ${to.map(Math.round)}, and it is as large as it was`);
    takes(S, how, [660, 350], [660, 350 + 9000])(); takes(S, how, [660, 350], [660 - 9000, 350])(); S.frames(60);
    const d = S.disc.deep(); assert.ok(d.h0Px + 600 * Math.abs(d.nx) + 400 * Math.abs(d.ny) >= IN_SIGHT - 1, 'and some of it stays in sight');
  }
});

/** How far the picture's middle stands beside the pane, px. */
const beside = ({ disc, size }) => { const at = [disc.cx(), disc.cy()]; return apart(at, at.map((v, i) => Math.min(size[i], Math.max(0, v)))); };
test('it cannot be lost: 48 px of a disc or a ball stay in the pane, however far the hand goes, and the middle of what has no rim there, a frieze\'s ring and a rosette; and it comes back with the hand', () => {
  // (the stereographic map has no rim and fills the pane wherever it stands. It goes as far as the disc took it that it had until Wed 30 Dec 2026, for a link may have it there: sphere-chart.js, openingZ)
  // (what is printed in a ring and on a rosette's plane does not reach the rim of the disc that they are fitted into, and with 48 px of that in the pane there was nothing to be seen)
  for (const [sig, chart] of ROUND) for (const [dx, dy] of [[5000, 0], [-5000, 300], [900, -4000], [2600, 2600]]) for (const zoom of [0.6, 1]) {
    const S = patternUnder(sig, { chart }), { disc } = S; disc.setZoomAbout(zoom); S.page.view.patZoom = zoom;
    const more = { pointerType: 'mouse', altKey: true }, most = /plane|ring/.test(chart) ? 0 : disc.Rpx() * openingZ(chart) - IN_SIGHT;
    S.say('pointerdown', 1, [600, 400], more); S.frames();
    for (let i = 1; i <= 10; i++) { S.say('pointermove', 1, [600 + (dx * i) / 10, 400 + (dy * i) / 10], more); S.frames(); } S.frames(60);
    assert.ok(Math.abs(beside(S) - most) < 1e-6, `${sig} on ${chart} at ${zoom} by ${dx},${dy}: its middle stands ${beside(S).toFixed(1)} px beside the pane, of ${most.toFixed(1)}`);
    S.say('pointermove', 1, [640, 430], more); S.frames(60);
    assert.ok(apart([disc.cx(), disc.cy()], [640, 430]) < 1e-6, `and it is under the hand again as that comes back: ${[disc.cx(), disc.cy()]}`);
  }
  // (a ring that is zoomed in goes out as far as a zoom about a place of it takes it, and there no wheel is held back: with its middle kept in the pane the place under the pointer slipped by 150 px)
  for (const at of [[600, 100], [870, 400], [330, 640]]) { const S = patternUnder('*22i', { chart: 'ring' }), place = S.hold(at); notches(S, 8, at); assert.ok(S.page.view.patZoom > 2.5 && apart(place(), at) < 0.01, `a ring under a wheel at ${at}: the place there slips by ${apart(place(), at).toFixed(1)} px`); }
  // (nor by a link, or a pane of another shape: it is seen there, and its place is kept)
  const S = patternUnder('*642', { chart: 'disc' }); S.disc.setViewOffset(9, 0); assert.ok(S.disc.cx() - S.disc.Rpx() <= 1200 - IN_SIGHT + 1e-6); assert.deepEqual(S.disc.viewOffset(), [9, 0]);
  assert.deepEqual(keptInSight([100, 100], 12, [400, 300]), [100, 100]); assert.deepEqual(keptInSight([500, 100], 12, [400, 300]), [412, 100]); assert.deepEqual(keptInSight([500, 100], -30, [400, 300]), [400, 100]);
  assert.deepEqual(placePx([0, 0], 1, [200, 150], [400, 300]), [0, 0]); assert.deepEqual(placePx([9, -9], 1, [200, 150], [400, 300]), [200, -150]); assert.deepEqual(placePx([9, 0], 1, [200, 150], [400, 300], [500, 300]), [300, 0]);
});

test('beside the panel it goes on to the end of the window, for beneath the panel the ground is free; and where nothing has moved it it stands in the middle of what is clear', () => {
  panel.left = 900;
  try {
    for (const [sig, chart] of [['2222', 'riemann'], ['*642', 'disc'], ['*532', 'globe'], ['5•', 'plane'], ['*22i', 'ring']]) {
      const S = patternUnder(sig, { chart }), { disc } = S; notches(S, -5, [450, 400]); assert.deepEqual([disc.cx(), disc.cy()], [450, 400], `${sig} on ${chart}`);
      takes(S, 'a mouse', [450, 400], [1190, 560])(); S.frames(30); assert.ok(apart([disc.cx(), disc.cy()], [1190, 560]) < 1e-6, `${sig} on ${chart}: a hand takes it to ${[disc.cx(), disc.cy()].map(Math.round)}`);
    }
  } finally { panel.left = null; }
});

test('in a pane that has become narrower the hand moves it from the first picture on, and it does not leap', () => {
  for (const [sig, chart] of [['2222', 'riemann'], ['*642', 'disc'], ['*532', 'globe'], ['5•', 'plane']]) {
    const S = patternUnder(sig, { chart, size: [1400, 900] }), { disc } = S, more = { pointerType: 'mouse', altKey: true }; notches(S, -6, [700, 450]); takes(S, 'a mouse', [700, 450], [1380, 450])(); S.frames(30);
    // (an iPad that is turned: its place is kept, and what is seen of it stands at the new edge)
    disc.canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 900 }); disc.resize(); S.frames(3); const from = disc.cx(), way = [];
    S.say('pointerdown', 1, [700, 450], more); S.frames(); for (let i = 1; i <= 20; i++) { S.say('pointermove', 1, [700 - 10 * i, 450], more); S.frames(); way.push(disc.cx()); } S.frames(40); S.say('pointerup', 1, [500, 450], more);
    const steps = way.map((x, i) => (i ? way[i - 1] : from) - x); assert.ok(steps[0] > 3 && Math.max(...steps) < 10.5 && Math.abs(from - disc.cx() - 200) < 1e-6, `${sig} on ${chart}: ${steps.map((v) => v.toFixed(1)).join(' ')}, in all ${(from - disc.cx()).toFixed(1)}`);
  }
});

test('a bad surface\'s diagram is none of it: Alt and a drag there does what a drag does, and three fingers do nothing', () => {
  for (const how of HANDS) {
    const S = patternUnder('23'), { disc } = S, was = [disc.cx(), disc.cy()], heard = disc.pointer({ type: 'pointerdown', pointerId: 9, pointerType: how === 'three fingers' ? 'touch' : 'mouse', altKey: true, button: 0, clientX: 600, clientY: 400, timeStamp: clock.now });
    disc.pointer({ type: 'pointerup', pointerId: 9, clientX: 600, clientY: 400 }); takes(S, how, [600, 400], [700, 330])(); S.frames(30);
    assert.ok(heard === (how === 'three fingers') && apart([disc.cx(), disc.cy()], was) === 0 && !disc.hasHand() && !disc.moving(), `${how}: ${[disc.cx(), disc.cy()]}`);
  }
});

test('what a hand has put somewhere stays there: a zoom goes by the pointer alone, and from the keys it grows where it stands', () => {
  for (const [sig, chart] of [['*642', 'disc'], ['2222', 'riemann'], ['442', 'proj'], ['3333', 'soft']]) {
    // (linked: in the page that its link opens. That tells by how far aside the picture stands that a hand has put it there)
    for (const linked of [false, true]) for (const side of [1, -1]) {
      let S = patternUnder(sig, { chart }); notches(S, -9, [600, 400]); const z = S.page.view.patZoom; assert.ok(z < 0.5);
      takes(S, 'a mouse', [600, 400], [1130, 160])(); S.frames(30); const far = apart([S.disc.cx(), S.disc.cy()], [600, 400]) / S.disc.RpxBase(); assert.ok(far > 1.4, `${sig} on ${chart}: ${far} radii aside`);
      if (linked) { const off = S.disc.viewOffset(); S = patternUnder(sig, { chart }); opens(S, `k=${sig}&chart=${chart}&print=pebbles&z=${z}&pan=${off.join('_')}`); assert.ok(Math.abs(S.page.view.patZoom - z) < 1e-9 && S.disc.placed().byHand); }
      const at = [1130 + side * 0.4 * S.disc.Rpx(), 160 - side * 0.3 * S.disc.Rpx()], place = S.hold(at);
      for (const n of [2, -2, 3]) { notches(S, n, at); S.frames(60); assert.ok(apart(place(), at) < 0.01, `${sig} on ${chart}${linked ? ', from its link' : ''}, ${n} notches: the place under the pointer is ${apart(place(), at).toFixed(2)} px from it`); }
    }
    const T = patternUnder(sig, { chart }); notches(T, -9, [600, 400]); takes(T, 'a mouse', [600, 400], [1130, 160])(); T.frames(30);
    for (const by of [1.2, 1 / 1.2]) { T.disc.zoomBy(Math.log(by)); T.frames(90); assert.ok(apart([T.disc.cx(), T.disc.cy()], [1130, 160]) < 0.01, `${sig} on ${chart}, by the keys: its middle is ${[T.disc.cx(), T.disc.cy()]}`); }
  }
});

test('a link that is zoomed in is none that a hand has put aside, in whatever page it is opened: a wheel out has the picture come in, as it does where the zoom was made', () => {
  // (the page's load tells the disc the place before the zoom. Judged by the zoom of before, a link at 5 times was a hand\'s, and an ordinary wheel out left the picture half out of the pane; and a hand\'s at 0.4 times, opened in a
  // tab that stood at 6 times, was not)
  for (const was of [1, 6, 0.4]) {
    for (const [sig, chart, z, pan, at] of [['2222', 'riemann', 5, [-3, 2], [30, 780]], ['*642', 'disc', 6, [3, 2], [1180, 780]], ['442', 'proj', 3, [1.4, -2], [900, 20]]]) {
      const S = patternUnder(sig, { chart }), { disc } = S; disc.setZoom(was); Object.assign(S.page.view, { patZoom: was, patLogZoom: Math.log(was) }); opens(S, `k=${sig}&chart=${chart}&print=pebbles&z=${z}&pan=${pan.join('_')}`);
      assert.ok(S.page.view.patZoom === z && !disc.placed().byHand && apart(disc.viewOffset(), pan) < 1e-9, `${sig} on ${chart}: opened at ${S.page.view.patZoom}, ${disc.viewOffset()}`);
      notches(S, -40, at); const off = apart([disc.cx(), disc.cy()], [600, 400]) / disc.RpxBase(); assert.ok(off < 1 + 1e-6 && beside(S) === 0, `${sig} on ${chart}, from a page at ${was} times: zoomed out its middle is ${off.toFixed(2)} radii aside`);
    }
    const S = patternUnder('*642', { chart: 'disc' }); S.disc.setZoom(was); Object.assign(S.page.view, { patZoom: was, patLogZoom: Math.log(was) }); opens(S, 'k=*642&chart=disc&print=pebbles&z=0.4&pan=1.5_-0.4');
    const at = [S.disc.cx() - 40, S.disc.cy() + 30], place = S.hold(at); notches(S, 3, at); assert.ok(S.disc.placed().byHand && apart(place(), at) < 0.01, `a hand's at 0.4 times, opened in a page at ${was}: the place under the pointer slips by ${apart(place(), at).toFixed(1)} px`);
  }
});

/** How much of the pane shows the picture, %. */
const shows = ({ disc, size: [W, H] }) => { let n = 0, all = 0; for (let x = 10; x < W; x += 20) for (let y = 10; y < H; y += 20) { all++; if (disc.toPoint(x, y)) n++; } return (100 * n) / all; };
test('where the pane\'s middle is bare the keys take no picture out of the pane: − brings more of it in, and + makes more of it of what a hand has put half out', () => {
  const key = (S, by, n) => Array.from({ length: n }, () => { S.disc.zoomBy(by * Math.log(1.2)); S.frames(90); return shows(S); }), told = (all) => all.map((v) => v.toFixed(1)).join(' ');
  // (a wheel alone, by a place outside of the rim, has the rim come to the pane's middle, past 16 times too. They went by the chart's own middle there, 16 radii away, and one press of − left the pane empty)
  for (const [sig, chart] of [['*642', 'disc'], ['3333', 'klein'], ['2222', 'riemann'], ['442', 'proj'], ['*642', 'soft']]) for (const n of [12, 24]) {
    const S = patternUnder(sig, { chart }); notches(S, n, [1150, 400]); const all = [shows(S), ...key(S, -1, 3)];
    assert.ok(all.every((v, i) => !i || v > Math.min(40, all[i - 1] + 0.5)), `${sig} on ${chart}, ${n} notches in beside the rim, then −: ${told(all)} % of the pane, and half of it is what the rim leaves at the middle`);
  }
  // (and a hand can bare it at any zoom)
  for (const [sig, chart] of [['*642', 'disc'], ['3333', 'klein'], ['2222', 'riemann'], ['*532', 'globe'], ['332', 'lambert'], ['3333', 'soft']]) for (const n of [6, 10, 24]) for (const way of [[-1, 0], [1, 0], [0, 1], [0.7, -0.7]]) {
    const S = patternUnder(sig, { chart }), { disc } = S; notches(S, n, [600, 400]); for (let k = 0; k < 20 && shows(S) > 9; k++) takes(S, 'a mouse', [600, 400], [600 + 2400 * way[0], 400 + 2400 * way[1]], { n: 4, stay: 30 })(); S.frames(30);
    const all = [shows(S), ...key(S, -1, 3)]; assert.ok(all[0] < 9 && all.every((v, i) => !i || v > all[i - 1]), `${sig} on ${chart} at ${n} notches, taken aside by ${way}, then −: ${told(all)} % of the pane`);
  }
  for (const [sig, chart] of [['*642', 'disc'], ['2222', 'riemann'], ['*532', 'globe'], ['442', 'proj']]) for (const n of [-9, 0, 5]) for (const to of [[1300, 400], [-90, 300], [600, 5000]]) {
    const S = patternUnder(sig, { chart }); notches(S, n, [600, 400]); takes(S, 'a mouse', [600, 400], to)(); S.frames(30); const all = [shows(S), ...key(S, 1, 4)];
    assert.ok(all.every((v, i) => !i || v > all[i - 1]), `${sig} on ${chart} at ${n} notches, half out of the pane at ${to}, then +: ${told(all)} % of the pane`);
  }
  // (a wheel over a ball zooms it about its own middle wherever it is, and that may be out of the pane)
  const S = patternUnder('*532', { chart: 'globe' }); takes(S, 'a mouse', [600, 400], [1350, 400])(); S.frames(30); assert.ok(beside(S) > 100); notches(S, -6, [1150, 400]); assert.ok(beside(S) < 1, `the ball's middle is ${beside(S).toFixed(1)} px beside the pane as it is zoomed out`);
});

test('a drag, a turn, a pinch and Play go on from there as they do anywhere, and with an ordinary hand the picture stays where it was put', () => {
  for (const [sig, chart] of [['*642', 'disc'], ['2222', 'riemann'], ['*532', 'globe'], ['*532', 'stereo']]) {
    const S = patternUnder(sig, { chart }), { disc } = S; takes(S, 'three fingers', [600, 400], [760, 330])(); S.frames(30);
    const place = S.hold([790, 350]), at = [disc.cx(), disc.cy()]; along(S, line([790, 350], [740, 390]), { type: 'mouse' })(); S.disc.stop();
    assert.ok(apart(place(), [740, 390]) < 0.5 && apart([disc.cx(), disc.cy()], at) < 1e-9, `${sig} on ${chart}: a drag takes the place under it along, ${apart(place(), [740, 390]).toFixed(2)} px off`);
    if (chart !== 'riemann') assert.ok(still(S.gone()) > 0.01, 'and turns the surface');     // (that ball turns by itself, and the plane on it lies still)
  }
});

test('two fingers slide and pinch as before; the third one takes the whole of it over, and then no finger pinches or turns it till all are up', () => {
  const S = patternUnder('*642', { chart: 'disc' }), touch = { pointerType: 'touch' }, { disc } = S, own = () => still(S.gone());
  S.say('pointerdown', 1, [540, 400], touch); S.say('pointerdown', 2, [660, 400], touch); S.frames();
  for (let i = 1; i <= 6; i++) { S.say('pointermove', 1, [540 + 4 * i, 400], touch); S.say('pointermove', 2, [660 + 4 * i, 400], touch); S.frames(); }
  S.say('pointerdown', 3, [600, 330], touch); S.frames(20); const slid = own(), was = [disc.cx(), disc.cy()]; assert.ok(slid > 0.01 && apart(was, [600, 400]) === 0 && !disc.twin(), 'what the two did is made, and is theirs');
  for (let i = 1; i <= 10; i++) { S.say('pointermove', 1, [564 - 6 * i, 400 + 3 * i], touch); S.say('pointermove', 2, [684 + 6 * i, 400 + 3 * i], touch); S.say('pointermove', 3, [600, 330 + 3 * i], touch); S.frames(); }
  S.frames(40); assert.ok(Math.abs(own() - slid) < 1e-12 && S.page.view.patZoom === 1 && apart([disc.cx(), disc.cy()], [600, 430]) < 1e-6, `it went by their middle alone: ${[disc.cx(), disc.cy()]}, zoom ${S.page.view.patZoom}`);
  S.say('pointerup', 2, [744, 430], touch); S.frames(5); S.say('pointermove', 1, [474, 430], touch); S.frames(40);
  assert.ok(apart([disc.cx(), disc.cy()], [585, 430]) < 1e-6 && Math.abs(own() - slid) < 1e-12, `two that stay go on holding it: ${[disc.cx(), disc.cy()]}`);
  S.say('pointerup', 1, [474, 430], touch); S.say('pointerup', 3, [600, 360], touch); S.frames(90); assert.ok(apart([disc.cx(), disc.cy()], [585, 430]) < 1e-6 && !disc.moving() && !disc.hasHand(), 'and it lies where they left it');
});

test('nor do the gesture events in which an iPad tells of the same fingers once more', () => {
  for (const [sig, chart] of [['*642', 'disc'], ['2222', 'riemann'], ['*532', 'globe'], ['442', 'plane']]) {
    const S = patternUnder(sig, { chart }), { disc } = S, was = [disc.cx(), disc.cy()], hold = chart === 'plane' ? S.hold([600, 400]) : null;
    onAnIpad(S, [600, 400], () => S.frames()); S.frames(90); const went = hold ? hold() : [disc.cx() - was[0] + 600, disc.cy() - was[1] + 400];
    assert.ok(S.page.view.patZoom === 1 && (hold || still(S.gone()) < 1e-12) && apart(went, [540, 440]) < 0.01 && !disc.moving(), `${sig} on ${chart}: zoom ${S.page.view.patZoom}, turned by ${still(S.gone())}, at ${went}`);
  }
});

test('while a drag would paint, or the scissors choose, that hand does neither: the picture alone goes', () => {
  for (const how of HANDS) {
    const S = patternUnder('*642', { chart: 'disc' }), did = []; S.parts.copies = { painting: () => true, drawUi: {} };
    Object.assign(S.parts, { fluid: new Proxy({}, { get: (o, k) => (...v) => { if (/^onPaint/.test(k)) did.push([k, v[1]]); } }), cuts: new Proxy({}, { get: (o, k) => () => { if (k === 'choose') did.push([k]); } }) });
    S.page.print.kind = 'fluid'; S.page.layout.decomposing = true;
    takes(S, how, [660, 350], [600, 400])(); S.frames(30); const strokes = did.filter(([k]) => k === 'onPaintStart').length;
    assert.ok(apart([S.disc.cx(), S.disc.cy()], [540, 450]) < 1e-6 && strokes === (how === 'three fingers' ? 1 : 0) && !did.some(([k]) => k === 'choose'), `${how}: ${JSON.stringify(did)}`);
    if (how === 'three fingers') assert.ok(did.every(([k]) => k !== 'onPaintMove'), 'the first of three fingers had come down to paint, and drew nothing');
    const more = { pointerType: 'mouse', altKey: true }; did.length = 0; S.say('pointerdown', 1, [600, 400], more); S.frames(); S.say('pointerup', 1, [600, 400], more); S.frames(5); assert.deepEqual(did, [], 'nor has a press with no way a dot of paint, or a choice');
  }
});

test('an ordinary drag is none of it: not under a flag of Alt that is stuck, nor with another key, nor by another button', () => {
  const press = (more) => ({ altKey: true, pointerType: 'mouse', button: 0, ...more }), page = swapGlobals({ document: { hasFocus: () => true } });
  try {
    assert.ok(asksForPlace(press({})) && asksForPlace(press({ pointerType: 'touch' })), 'an event that a program made says what it says');
    for (const more of [{ altKey: false }, { button: 2 }, { ctrlKey: true }, { metaKey: true }]) assert.equal(asksForPlace(press(more)), false, JSON.stringify(more));
    assert.equal(asksForPlace(press({ isTrusted: true })), false, 'a browser\'s own with Alt, of a page that has the keyboard and saw no such key go down');
    globalThis.document.hasFocus = () => false; assert.equal(asksForPlace(press({ isTrusted: true })), true, 'and of one that had no keyboard until this press: a frame in another page');
  } finally { page.restore(); }
});

test('the hand by itself: it ends where the pointer does, one that joins or leaves moves nothing, and what an edge kept back is made up first', () => {
  const ev = (pointerId, clientX, clientY, pointerType = 'mouse') => ({ pointerId, clientX, clientY, pointerType });
  for (const type of ['mouse', 'touch']) {
    const H = createPlaceHand(), at = [0, 0], go = (n, most = Infinity) => { for (let i = 0; i < n; i++) H.play(FRAME, (dx, dy) => { const was = at[0]; at[0] = Math.min(most, at[0] + dx); at[1] += dy; return [at[0] - was, dy]; }); };
    H.take(ev(1, 100, 100, type)); for (let i = 1; i <= 5; i++) { H.goes(ev(1, 100 + 9 * i, 100 - 3 * i, type)); go(1); } assert.ok(H.on() && at[0] > 20 && at[0] < 45, `${type}: smoothed, ${at}`);
    H.lifts(ev(1, 145, 85, type)); go(60); assert.ok(apart(at, [45, -15]) < 1e-9 && !H.on(), `${type}: it ends under the pointer: ${at}`);
    H.take(ev(1, 0, 0, type)); H.goes(ev(1, 100, 0, type)); go(60, 60); assert.equal(at[0], 60); H.goes(ev(1, 30, 0, type)); go(60, 60); assert.equal(at[0], 60, 'beyond the edge yet'); H.goes(ev(1, 5, 0, type)); go(60, 60); assert.ok(Math.abs(at[0] - 50) < 1e-9, `${type}: ${at[0]}`);
  }
  const H = createPlaceHand(), at = [0, 0], go = () => { while (H.play(FRAME, (dx, dy) => { at[0] += dx; at[1] += dy; })); };
  for (const [id, x] of [[1, 0], [2, 90], [3, 180]]) { H.take(ev(id, x, 0, 'touch')); go(); assert.deepEqual(at, [0, 0]); } assert.deepEqual(H.at(), [90, 0]);
  H.goes(ev(2, 90, 30, 'touch')); go(); assert.ok(Math.abs(at[1] - 10) < 1e-9, 'a third of the way of one of three'); H.lifts(ev(2, 90, 30)); go(); assert.ok(Math.abs(at[1] - 10) < 1e-9); H.letGo(); assert.ok(!H.held() && !H.on());
});

test('to a shutter it is a zoom by a hair about a place far off; for the prints that stand in every copy of a ball, a slide', () => {
  assert.deepEqual([zoomOrSlide(0, 24, -10, 3000), zoomOrSlide(0, 0, 0, 3000), zoomOrSlide(0.02, 9, 9, 3000)], [SLIDE_AS_ZOOM, 0, 0.02]);
  // (a zoom that dies away takes the middle along, and is itself to the last; and a hand's slide in a picture of it is a slide)
  assert.deepEqual([zoomOrSlide(-1e-5, 0.02, 0.01, 3000), zoomOrSlide(1e-4, 0.7, 0, 15000), zoomOrSlide(-1e-5, 9, 9, 3000), zoomOrSlide(9e-5, 9, 9, 15000)], [-1e-5, 1e-4, SLIDE_AS_ZOOM, SLIDE_AS_ZOOM]);
  const far = -Math.expm1(-SLIDE_AS_ZOOM), motion = { kind: 'S', open: 1 / 60, step: 1 / 60, zoomLog: SLIDE_AS_ZOOM, zoomAbout: [-24 / far, 10 / far] }, G = { cx: 500, cy: 300, Rpx: 200, S: 200 };
  for (const chart of ['globe', 'stereo', 'projdisc', 'lambert']) { const s = stepOnBall(chart, G, motion, 1 / 60, 1000, 600); assert.ok(s.mode === 2 && !s.grown && !s.why && apart(s.slide, [24, -10]) < 1e-9 && Math.abs(s.travel - 26) < 1e-9, `${chart}: ${JSON.stringify(s)}`); }
  const turns = stepOnBall('globe', G, { ...motion, omega: { wx: 0, wy: 20, wz: 0, radPerSec: 20 } }, 1 / 60, 1000, 600); assert.ok(turns.mode === 0 && turns.angle > 0 && !turns.grown, 'a ball that turns faster under it has the turn\'s');
});

/** The Surface's stage under a hand, with a card that draws nothing. */
function figure() {
  const clock = fakeClock({ now: 1000 }).install(['timers', 'performance', 'frames']), page = swapGlobals({ window: { devicePixelRatio: 1, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) }, document: { hidden: false, addEventListener() {}, createElement: () => ({ style: {}, getContext: () => null, width: 0, height: 0 }) } });
  const heard = {}, gl = createProxyMockGl(), rect = { left: 0, top: 0, width: 800, height: 600 };
  const canvas = gl.canvas = { width: 0, height: 0, style: {}, clientWidth: 800, clientHeight: 600, getContext: (kind) => (kind === 'webgl2' ? gl : null), addEventListener(type, fn) { (heard[type] ??= []).push(fn); }, getBoundingClientRect: () => rect, setPointerCapture() {}, focus() {} };
  const S = createStage3(canvas, null, { loop: { request() {} }, pacer: createMotionPacer({ rate: '60hz' }) }); S.veil(true); S.render(clock.now());
  return {
    S, end() { page.restore(); clock.uninstall(); }, frames(n = 1) { for (let i = 0; i < n; i++) { clock.tick(FRAME); S.tick(clock.now(), { draw: true, stepSec: 1 / 60 }); } },
    say(type, pointerId, [clientX, clientY], more = {}) { for (const fn of heard[type] || []) fn({ type, pointerId, pointerType: 'touch', clientX, clientY, button: 0, buttons: /up|cancel/.test(type) ? 0 : 1, timeStamp: clock.now(), preventDefault() {}, stopPropagation() {}, target: canvas, ...more }); },
  };
}

test('the Surface has the same hand: the figure goes along in its pane, the eye stays, its place is told with the view, and what brings that home brings it home', () => {
  const R = 0.47 * 600;
  for (const how of HANDS) {
    const F = figure();
    try {
      const { S } = F, q = S.camera().q.slice(), frame = () => F.frames();
      takes(F, how, [400, 300], [490, 240], { frame })(); F.frames(60); const { x, y } = S.view;
      assert.ok(Math.abs(x * R - 90) < 1e-6 && Math.abs(y * R + 60) < 1e-6 && turned(q, S.camera().q) === 0 && S.camera().zoom === 1, `${how}: ${x * R}, ${y * R}`);
      const { at, middle, r, size } = S.aside(); assert.ok(at.every((v, i) => Math.abs(v - [90, -60][i]) < 1e-6) && middle.join() === '400,300' && size.join() === '800,600' && Math.abs(r - S.figurePx()) < 1e-6, `${how}: and the stage says so to the meter, ${at}, ${r} px`);
      // (its middle stays in the pane: how far a figure reaches from there within its frame no one knows, and with 48 px of the frame in the pane most of them were wholly out of it)
      for (const [dx, dy] of [[9000, 0], [-9000, 200], [0, 9000], [-100, -9000]]) { takes(F, how, [400, 300], [400 + dx, 300 + dy], { frame })(); F.frames(60); const at = [400 + S.view.x * R, 300 + S.view.y * R], far = Math.abs(dx) > 5000 ? 0 : 1; assert.ok(Math.abs(at[far] - (dx + dy > 0 ? [800, 600][far] : 0)) < 1e-6 && at[1 - far] >= 0 && at[1 - far] <= [600, 800][far], `${how} by ${dx}, ${dy}: ${at}`); }
      takes(F, 'a mouse', [400, 300], [400, 300], { frame })(); F.say('pointerdown', 1, [400, 300], { pointerType: 'mouse' }); for (let i = 1; i < 9; i++) { F.say('pointermove', 1, [400 + 9 * i, 300], { pointerType: 'mouse' }); F.frames(); } const kept = S.view.x;
      assert.ok(turned(q, S.camera().q) > 20 && S.view.x === kept, `${how}: an ordinary drag turns it where it stands`); S.resetView(); assert.deepEqual([S.view.x, S.view.y, S.view.zoom, S.aside()], [0, 0, 1, null]);
      const eye = S.camera().q.slice(); onAnIpad(F, [400, 300], frame); F.frames(60);
      assert.ok(S.view.zoom === 1 && turned(eye, S.camera().q) === 0 && Math.abs(S.view.x * R + 60) < 0.01 && Math.abs(S.view.y * R - 40) < 0.01, `on an iPad: zoom ${S.view.zoom}, at ${S.view.x * R}, ${S.view.y * R}`);
      S.view = { az: 0.2, el: 0.1, zoom: 1.2, x: 0.3, y: -0.2 }; assert.deepEqual([S.view.x, S.view.y], [0.3, -0.2]); S.view = { az: 0.2, el: 0.1, zoom: 1.2 }; assert.deepEqual([S.view.x, S.view.y], [0, 0], 'a view is set whole');
    } finally { F.end(); }
  }
});

test('a figure that opens under that hand goes along by what is seen of its place: closed again it stands no farther out than four times the way, and once it lies flat the hand is the Pattern\'s', () => {
  const unit = 0.47 * 800, more = { pointerType: 'mouse', altKey: true };
  for (const [t, far] of [[1, 1], [0.7, 1 / 0.784], [0.35, 1 / 0.28175], [0.1, 4], [0.02, 4]]) {
    const S = openSheet('3333', { t }), { stage } = S.parts, all = () => { S.wake(); S.frames(); stage.render(clock.now, { draw: true, stepSec: 1 / 60 }); }; stage.veil(true);
    S.say('pointerdown', 1, [600, 420], more); all(); for (let i = 1; i <= 12; i++) { S.say('pointermove', 1, [600 + 5 * i, 420 - 3 * i], more); all(); } for (let i = 0; i < 40; i++) all();
    const { x, y } = stage.view; assert.ok(Math.abs(x * unit - 60 * far) < 0.5 && Math.abs(y * unit + 36 * far) < 0.5, `${t} open: ${x * unit}, ${y * unit}, and not ${60 * far}, ${-36 * far}`);
    // (it opens flat, and the copies come, while the hand still holds)
    S.way(0, 0); S.frames(3); S.way(0, 0.8); S.frames(3); const { mid } = S.picture(); for (let i = 1; i <= 12; i++) { S.say('pointermove', 1, [660 + 5 * i, 384 - 3 * i], more); all(); } for (let i = 0; i < 40; i++) all();
    assert.deepEqual([stage.view.x, stage.view.y], [x, y], `${t} open: and the figure stands where it stood`); assert.ok(apart(S.picture().mid, [mid[0] + 55, mid[1] - 33]) < 0.5, `${t} open: ${S.picture().mid} from ${mid}`); S.say('pointerup', 1, [720, 348], more);
  }
});

test('and so has the patch of Zip it up, whose place is the figure\'s; its frames are exposed along the way', () => {
  let now = 5000, asked = [], put = [0, 0], plays = false, drawn = 0; const heard = {}, listener = (where) => ({ addEventListener(type, fn) { (heard[`${where} ${type}`] ||= []).push(fn); } }), canvas = { ...listener('canvas'), parentElement: listener('stage'), setPointerCapture() {}, releasePointerCapture() {}, style: {}, hasAttribute: () => true, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) };
  const own = performance.now, was = swapGlobals({ requestAnimationFrame: (cb) => { asked.push({ cb }); return asked.length; }, cancelAnimationFrame: (id) => { if (asked[id - 1]) asked[id - 1].cb = null; } });
  performance.now = () => now; setFramesAhead(false);
  const pane = { canvas, surf: {}, cam: restingCamera(), M: makeCamera(), expo: {}, input: { pointers: new Map(), hist: [] }, cssW: 800, cssH: 600, openW: 800, shiftX: 0, camVersion: 0 }, R = { ...createCameraMotion(pane, { schedule() {}, invalidate() {}, settleLabels() {} }), render() { drawn++; }, reducedMotion: false };
  installHand(pane, { ...R, schedule() {}, invalidate() {} });
  try {
    const hand = createPatchHand({ canvas, root: listener('root') }, { stageNow: () => ({ R }), isOpen: () => true, isBusy: () => plays, figurePlace: { now: () => put, put: (v) => { put = v; } } }, { onFrame() {}, onStill() {}, onIdle() {} }); hand.listen();
    const Z = { say(type, pointerId, [clientX, clientY], more = {}) { let on = true; const ev = { type, pointerId, pointerType: 'touch', target: canvas, clientX, clientY, button: 0, timeStamp: now, stopPropagation() { on = false; }, preventDefault() {}, ...more }; for (const where of ['root', 'canvas', 'stage']) if (on) for (const fn of heard[`${where} ${type}`] || []) fn(ev); } };
    const frame = () => { now += FRAME; const list = asked; asked = []; for (const { cb } of list) cb?.(now); }, unit = 0.47 * 600;
    for (const how of HANDS) {
      hand.firstView(true); assert.deepEqual(put, [0, 0]); const { q } = R.getView();
      takes(Z, how, [400, 300], [460, 270], { frame })(); for (let i = 0; i < 60; i++) frame();
      assert.ok(Math.abs(put[0] * unit - 60) < 1e-6 && Math.abs(put[1] * unit + 30) < 1e-6 && turned(q, R.getView().q) < 1e-6, `${how}: ${put.map((v) => v * unit)}, turned by ${turned(q, R.getView().q)}`);
      R.updateMatrices(); assert.ok(Math.abs(pane.M.proj[8] + 60 / 400) < 1e-6 && Math.abs(pane.M.proj[9] - -30 / 300) < 1e-6, `${how}: the picture itself stands there: ${pane.M.proj[8]}, ${pane.M.proj[9]}`);
    }
    // (a step of the zip that plays draws every picture itself, and this hand none: of two in one frame the second had gone no way, and was sharp)
    for (plays of [true, false]) { hand.firstView(true); drawn = 0; takes(Z, 'a mouse', [400, 300], [460, 270], { frame })(); for (let i = 0; i < 60; i++) frame(); assert.ok(Math.abs(put[0] * unit - 60) < 1e-6 && (plays ? drawn === 0 : drawn > 12), `${plays ? 'as a step plays' : 'by itself'}: ${drawn} pictures of the hand's own, and the patch went ${put[0] * unit} px`); }
    let heardOfIt = 0; canvas.addEventListener('gesturechange', () => { heardOfIt++; }); hand.firstView(true); onAnIpad(Z, [400, 300], frame);
    assert.equal(heardOfIt, 0, 'and on an iPad the renderer\'s own hand hears of no pinch while the patch is held so');
    const half = cameraBetween({ q: [0, 0, 0, 1], zl: 0, center: [0, 0, 0], radius: 1, put: [0.2, 0] }, { q: [0, 0, 0, 1], zl: 0, center: [0, 0, 0], radius: 1, put: [0.4, 0.1] }, 0.5, { q: [0, 0, 0, 1], center: [0, 0, 0] }); assert.ok(apart(half.put, [0.3, 0.05]) < 1e-12);
    // (nor is it taken out of the pane, as the figure is not)
    hand.firstView(true); for (const [dx, dy, i, end] of [[9000, 0, 0, 400], [-9000, 0, 0, -400], [0, -9000, 1, -300], [0, 9000, 1, 300]]) { takes(Z, 'a mouse', [400, 300], [400 + dx, 300 + dy], { frame })(); for (let k = 0; k < 60; k++) frame(); assert.ok(Math.abs(put[i] * unit - end) < 1e-6 && Math.abs(put[1 - i] * unit) <= 400, `by ${dx}, ${dy}: ${put.map((v) => v * unit)}`); }
    // (the key 0 brings it home, which glides, and with it the figure's place and the address, which goes by that. A patch that had only been put aside, and neither turned nor zoomed, came home alone: closed, the figure stood where the patch had been)
    hand.firstView(true); takes(Z, 'a mouse', [400, 300], [460, 270], { frame })(); for (let i = 0; i < 60; i++) frame(); assert.ok(apart(put, [0, 0]) > 0.2);
    Z.say('keydown', 0, [430, 300], { key: '0' }); frame();
    for (let i = 0; i < 60; i++) { frame(); R.advance(now); } assert.ok([...put, ...R.getView().put].every((v) => v === 0), `the key 0: the patch is at ${R.getView().put}, and the figure is told ${put}`);
  } finally { performance.now = own; setFramesAhead(true); was.restore(); }
});

test('it has the same hand on what Unfold has laid open, and there too the surface lies still', () => {
  for (const [sig, chart] of [['*642', 'disc'], ['3333', 'klein'], ['*532', null]]) for (const how of HANDS) {
    const S = openSheet(sig, { tile: 0.8, chart }), { mid } = S.picture(), view = S.m.st.view.slice();
    takes(S, how, [mid[0] + 20, mid[1] - 10], [mid[0] + 90, mid[1] - 60])(); S.frames(60); const now = S.picture().mid;
    assert.ok(apart(now, [mid[0] + 70, mid[1] - 50]) < 0.5 && S.m.st.view.every((v, i) => Math.abs(v - view[i]) < 1e-9), `${sig}, ${how}: its middle went ${[now[0] - mid[0], now[1] - mid[1]]}`);
  }
});

// (48 px of the disc stayed in the pane, and there was nothing in them: on 3333 the pane was bare after one long stroke, with the tile alone and with its first copies)
test('nor can that be lost: of the disc and the globe there is the tile alone as yet, and the few copies that have come, so its middle stays in the pane; and a wheel over the bare ground takes it no farther out than it has grown', () => {
  // (is there so much of it in any sixteenth part of the pane as a square of 53 px?)
  const PARTS = Array.from({ length: 16 }, (_, i) => [((i % 4) - 1.5) / 2, ((i >> 2) - 1.5) / 2]), isSeen = (S) => { const { f } = S.picture(); return PARTS.some(([x, y]) => isInSight(S.told.shape, S.told.tile || 1e-9, { ...f, x: 4 * f.x, y: 4 * f.y, shift: [4 * (f.shift[0] - x), 4 * (f.shift[1] - y)] })); };
  for (const [sig, tile] of [['3333', 0], ['3333', 0.3], ['*642', 0], ['oo', 0.2], ['*532', 0], ['532', 0.2]]) for (const [how, by] of [['a mouse', [-3000, 0]], ['three fingers', [3000, 3000]], ['a pencil', [300, -3000]]]) {
    const S = openSheet(sig, { tile }), { mid } = S.picture(), out = () => { const [x, y] = S.picture().mid; return Math.hypot(Math.max(0, 40 - x, x - 1240), Math.max(0, 60 - y, y - 860)); }, says = `${sig}, ${tile} of the copies' way, ${how}`;
    takes(S, how, mid, [mid[0] + by[0], mid[1] + by[1]])(); S.frames(120);
    assert.ok(out() < 0.5 && isSeen(S), `${says}: its middle stands ${out().toFixed(0)} px beside the pane, and ${isSeen(S) ? 'some' : 'none'} of it is seen`);
    const { r } = S.picture(); notches(S, 5, [640 - 300 * Math.sign(by[0]), 460 - 200 * Math.sign(by[1])]);
    assert.ok(S.picture().r > 1.2 * r && out() < S.picture().r - r + 0.5 && isSeen(S), `${says}, and then a wheel: ${out().toFixed(0)} px beside it, where it has grown by ${(S.picture().r - r).toFixed(0)}, and ${isSeen(S) ? 'some' : 'none'} of it is seen`);
  }
});

test('nor does a flag of Alt that is stuck take what lies open along, where the press was there before it lay flat', () => {
  for (const isTrusted of [true, false]) {
    const S = openSheet('*642', { t: 0.4 }), more = { pointerType: 'mouse', altKey: true, isTrusted }; S.say('pointerdown', 1, [600, 420], more); S.way(0, 0); S.frames(3); S.way(0, 0.8); S.frames(3);
    const { mid } = S.picture(), view = S.m.st.view.slice(); S.say('pointermove', 1, [600, 420], more); S.frames();
    for (let i = 1; i <= 10; i++) { S.say('pointermove', 1, [600 + 6 * i, 420 - 3 * i], more); S.frames(); } S.frames(60);
    const went = apart(S.picture().mid, mid), turned = Math.max(...S.m.st.view.map((v, i) => Math.abs(v - view[i])));
    assert.ok(isTrusted ? went < 0.5 && turned > 0.01 : went > 60 && turned < 1e-9, `${isTrusted ? 'the browser\'s own' : 'one that a program made'}: its middle went ${went.toFixed(2)} px, and the surface by ${turned}`);
    S.say('pointerup', 1, [660, 390], more);
  }
});

test('a link has the place of the picture and of the figure, and one without has neither', () => {
  const m = makeModel('2222'), eye0 = { az: -0.32, el: 0.2, zoom: 1, roll: 0 }, state = { m, viewOf: () => ({ orders: m.st.orders, pieces: [], cuts: [] }), L: null, fresh: { key: '', v: '', g: '' }, chartKind: 'riemann', activeEuclidChart: 'riemann', opensIn: () => 'plane', print: { kind: 'jets', theta: [] }, sel: [], mainTab: 'surface', defaultTabOf: () => 'pattern', decomposing: false, eye0, patZoom: 0.4, viewOffset: [1.31, -0.42] };
  const read = (words) => lookOf('#' + words, m, { prints: ['jets'], eye0, flatChartOf: () => 'riemann', defaultTabOf: () => 'pattern' });
  const words = fullAddress({ ...state, stageView: { ...eye0, x: 0.3041, y: -0.122 } }); assert.match(words, /&pan=1.31_-0.42/); assert.match(words, /&put=0.304_-0.122/);
  const look = read(words); assert.deepEqual([look.viewOffset, look.eye.x, look.eye.y, look.eye.az], [[1.31, -0.42], 0.304, -0.122, eye0.az]);
  assert.doesNotMatch(fullAddress({ ...state, stageView: { ...eye0, x: 0, y: 0 } }), /put=/);
  for (const bad of ['', '&put=1', '&put=x_1', '&put=1e9_0', '&put=1_2_3']) assert.deepEqual([read('k=2222' + bad).eye.x, read('k=2222' + bad).eye.y], [0, 0], bad);
});
