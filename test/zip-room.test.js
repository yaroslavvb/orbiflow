// zip-room.test.js — all of the body of Zip it up is in sight, clear of the strip of keys over the pane's foot and of the window's edges, at every step and on the way from one to the next, and no smaller than that asks for (src/zip-room.js; render3d-camera.js,
// leastFrame). Until Wed 30 Dec 2026 the eye reckoned with cone points and corners alone, and the lowest handle of oo, ooo and oof lay behind the strip in the end; in Spacesheep's frame the window's edge cut the left one of oooo (found by a pass over the live page;
// his ask of Sat 26 Dec, "go through requests and keep improving the main orbiflow app").
import test from 'node:test';
import assert from 'node:assert/strict';
import { createProxyMockGl } from './_gl-mock.js';
import { swapGlobals } from './_dom.js';
import { rng } from './support.js';
import { handlesOf } from '../src/zip-room.js';
import { createZipView, stepsOf } from '../src/zipview.js';
import { patchOf } from '../src/zipword.js';
import { parseSignature, makeModel, featuresOf } from '../src/model.js';
import { cameraMatrices, leastFrame, makeCamera, viewFromAzEl } from '../src/vendor/zipper/render3d-camera.js';

/** The pane of Zip it up on his five screens, and in Spacesheep's frame: how wide and high it is, how much of it is open beside the controls, and how much of its foot the strip of keys covers (measured in Chrome at the sizes of tools/lib/devices.mjs). And an iPad held upright, a phone on its side. */
const PANES = {
  laptop: [1705, 1082, 1345, 44], 'iPad, Chrome': [1376, 894, 1016, 72], 'iPad, Safari': [1376, 900, 1016, 72], 'Pixel 10': [421, 421, 421, 44], 'Pixel 9': [426, 426, 426, 44], 'laptop, in the frame': [1325, 1082, 1009, 44], 'laptop, in a wide frame': [1920, 929, 1560, 44], 'iPad, in the frame': [1376, 836, 1016, 72],
  'iPad upright': [649, 649, 649, 44], 'phone on its side': [543, 321, 543, 44],
};
const patchFor = (sig) => patchOf(featuresOf(makeModel(parseSignature(sig))));

/** The view on a pane: { view, size(pane, quiet) }, quiet: and the browser says nothing of it. */
function viewOn(t, name) {
  let pane = PANES[name], heard = [];
  const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height }), whole = () => rect(0, 0, pane[0], pane[1]), gl = createProxyMockGl();
  const el = (own) => ({ style: { setProperty() {} }, dataset: {}, get clientWidth() { return pane[0]; }, get clientHeight() { return pane[1]; }, getBoundingClientRect: whole, addEventListener() {}, setAttribute() {}, hasAttribute: () => true, focus() {}, appendChild() {}, remove() {}, children: [], get firstChild() { return el(); }, classList: { add() {}, remove() {}, toggle() {} }, ...own });
  const app = { getBoundingClientRect: () => rect(pane[2], 0, pane[0] - pane[2], 160) }, page = swapGlobals({
    window: { addEventListener(type, fn) { if (type === 'resize') heard.push(fn); } }, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    document: { documentElement: { classList: { contains: (c) => c === 'bleed' && pane[2] < pane[0] } }, getElementById: () => null, querySelector: (q) => (q === 'main.app' ? app : null), createElement: () => el() },
  });
  const view = createZipView({ root: el(), canvas: el({ getContext: () => gl, parentElement: el() }), nav: el({ getBoundingClientRect: () => rect(8, pane[1] - pane[3], pane[0] - 16, 36) }), cap: el(), next: el(), count: el() });
  t.after(() => { view.close({ now: true }); page.restore(); });
  return { view, size(name, quiet = false) { pane = PANES[name]; if (!quiet) for (const fn of heard) fn(); } };
}
/** The least room on each side, over all that is on the ball: at each step, and at the places `on` of the way to the next. [down, up, left, right] */
function roomOf(view, on) {
  const { pre, steps } = view.state(), least = [Infinity, Infinity, Infinity, Infinity], eyes = new Set();
  // (the first zip of all blows the flat patch up, and the eye goes back with it)
  for (let k = pre + 1; k <= steps; k++) for (const u of k < steps ? [0, ...on] : [0]) { view.to(k + u); const { room, eye } = view.state(); room.forEach((v, i) => { least[i] = Math.min(least[i], v); }); eyes.add(eye); }
  return { least, eyes: [...eyes] };
}

test('every handle is clear of the strip and of the edges on his five screens and in the frame, at each step and on the way to it, with one eye for all of them; and it is as large as it can be', (t) => {
  const { view, size } = viewOn(t, 'laptop');
  // (the eye's frame about a bare ball: view.js, slots)
  const bare = 1.42;
  let far = 0;
  for (const sig of ['oo', 'ooo', 'oooo', 'oof', 'o**', 'ooff', 'ooo*', 'oo33']) for (const name of Object.keys(PANES)) {
    size(name); view.open(patchFor(sig), { at: 0 });
    // (a handle hangs lowest on the phone, and stands widest in the frame)
    const { least, eyes } = roomOf(view, /10$|in the frame$/.test(name) ? [0.3, 0.6, 0.72, 0.85] : []), words = `${sig} on the ${name}: ${least.map((v) => v.toFixed(1))} px, the eye ${eyes}`;
    assert.equal(eyes.length, 1, `${words}: no step moves the eye`);
    assert.ok(Math.min(...least) > 5, words);
    // (where a handle has sent the eye farther off than the ball alone asks for, it comes just as near to one edge as it may: 8 px, at some moment; of these places the nearest)
    if (eyes[0] > bare * 1.001 && sig !== 'oo33') { far++; assert.ok(Math.min(...least) < 13, `${words}: it need not be so small`); } else if (sig !== 'oo33') assert.equal(eyes[0], bare, words);
  }
  assert.ok(far > 50, `${far} pictures are farther off than the ball alone asks for`);
});

test('what has no handle, or one alone, is as large as it was on each of them', (t) => {
  const { view, size } = viewOn(t, 'Pixel 10');
  for (const sig of ['237', '2222', 'o', 'o33', 'o*', 'x', 'xxx', '*22*', '23i']) {
    const all = Object.keys(PANES).map((name) => { size(name); view.open(patchFor(sig), { at: 0 }); view.to(view.state().steps); return view.state().eye; });
    assert.equal(new Set(all).size, 1, `${sig}: ${all}`);
    if (!/[2i*]/.test(sig)) assert.equal(all[0], 1.42, sig);
  }
});

test('the window is made another size while the view is up: the eye goes to where that pane asks for it, at a step, in the middle of one, and while the flat patch is blown up', (t) => {
  const { view, size } = viewOn(t, 'laptop'), patch = patchFor('ooo');
  for (const at of [7, 5.4, 6.9]) {
    size('laptop'); view.open(patch, { at }); const wide = view.state();
    size('Pixel 10'); const { eye, room } = view.state();
    view.open(patch, { at }); const anew = view.state();
    assert.ok(eye > 1.1 * wide.eye && Math.abs(eye - anew.eye) < 1e-12, `${at}: ${wide.eye}, ${eye}, ${anew.eye}`);
    room.forEach((v, k) => assert.ok(Math.abs(v - anew.room[k]) < 1e-3, `${at}: ${room} and ${anew.room}`));
  }
  // (on its way out from the flat patch, which the first zip blows up: where the eye is there goes by where it is to come to)
  const flatAt = view.state().pre;
  for (const on of [0.3, 0.6, 0.9]) {
    size('laptop'); view.open(patch, { at: flatAt }); view.to(flatAt + on); size('Pixel 9'); const now = view.state().room; view.open(patch, { at: flatAt }); view.to(flatAt + on);
    view.state().room.forEach((v, k) => assert.ok(Math.abs(v - now[k]) < 1e-3, `${on} of the way out: ${now} and ${view.state().room}`));
  }
  // (and where the page's controls go and the canvas stays as it is, for the picture has the whole window: the page says so, page-chrome.js)
  PANES['the whole window'] = [1325, 1082, 1325, 44]; size('laptop, in the frame'); view.open(patchFor('oooo'), { at: 7 }); const { eye: was, ball: stood } = view.state();
  size('the whole window', true); assert.equal(view.state().eye, was, 'not told'); view.fit(); const { eye, ball } = view.state();
  assert.ok(ball.c[0] === 662.5 && Math.abs(stood.c[0] - 504.5) < 0.2 && eye < was, `${stood.c} and ${ball.c}, ${was} and ${eye}`);
  // (and where nobody says so, the next picture finds it)
  size('laptop, in the frame'); view.open(patchFor('oooo'), { at: 7 }); size('the whole window', true); view.to(6); const later = view.state();
  assert.deepEqual([later.eye, later.ball.c[0]], [eye, 662.5]);
  delete PANES['the whole window'];
  // (and flat it lies as it lay)
  size('laptop'); view.open(patch, { at: 0 }); size('Pixel 10'); const flat = view.state().room; view.open(patch, { at: 0 }); assert.deepEqual(view.state().room, flat);
});

test('the least frame is the least: every ball is in sight, and with a frame smaller by a hundredth one is not', () => {
  const r = rng(3), some = (a, b) => a + (b - a) * r(), M = makeCamera(), opens = viewFromAzEl(0, 90).q;
  for (let i = 0; i < 300; i++) {
    const wide = some(300, 1700), high = some(300, 1100), foot = some(0, 72), gap = some(0, 12), balls = Array.from({ length: 6 }, () => [some(-1.4, 1.4), some(-1.4, 1.4), some(-1, 1), some(0.05, 0.3)]);
    // (points all over each ball, as the camera shows them from straight above: x right, y up, z toward the eye)
    const left = (radius) => {
      cameraMatrices(opens, 1, [0, 0, 0], radius, wide / high, M);
      return Math.min(...balls.flatMap(([x, y, z, q]) => Array.from({ length: 900 }, (_, k) => {
        const c = 1 - (2 * k + 1) / 900, a = 2.399963 * k, s = Math.sqrt(1 - c * c), p = [x + q * s * Math.cos(a), y + q * s * Math.sin(a), z + q * c, 1], at = (row) => p.reduce((sum, v, j) => sum + v * M.pv[4 * j + row], 0), X = (at(0) / at(3)) * wide / 2, Y = (at(1) / at(3)) * high / 2;
        return Math.min(wide / 2 - gap - Math.abs(X), high / 2 - gap - Y, high / 2 - gap - foot + Y);
      })));
    }, least = leastFrame(balls, { wide, high, foot, gap });
    assert.ok(left(least) > -1e-3 && left(least) < 1.2 && left(least * 0.99) < 0.2, `${wide} by ${high}: ${left(least)}, ${left(least * 0.99)}`);
  }
  assert.equal(leastFrame([], { wide: 900, high: 700 }), 0);
  assert.ok(leastFrame([[0, -1.4, 0, 0.15]], { wide: 400, high: 90, foot: 44, gap: 8 }) < 9, 'a pane with hardly more in it than the strip still has a body to be seen');
});

test('the handles are told where they are: along each tube, in every picture that has it and on the ball\'s way there, and there are none where there is no handle', () => {
  assert.deepEqual([handlesOf(stepsOf(patchFor('2222'))), handlesOf(stepsOf(patchFor('xx')))], [[], []]);
  for (const [sig, n] of [['o', 1], ['oo', 2], ['ooo', 3]]) {
    const all = stepsOf(patchFor(sig)), balls = handlesOf(all), tubes = all.steps.reduce((sum, s) => sum + (s.looksAfter[0].tubes?.length || 0), 0);
    assert.ok(tubes >= n && balls.length % tubes === 0, `${sig}: ${balls.length} for ${tubes}`);
    // (each begins and ends on the ball, and reaches 0.45 of its radius and more out of it)
    const out = balls.map(([x, y, z]) => Math.hypot(x, y, z));
    assert.ok(Math.abs(Math.min(...out) - 1) < 1e-9 && Math.max(...out) > 1.4 && Math.max(...out) < 1.6, `${sig}: from ${Math.min(...out)} to ${Math.max(...out)}`);
  }
});
