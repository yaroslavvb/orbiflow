// A sheet pulled down by a finger (his notes of Sun 6 Dec 2026, 15:59 and 16:10).
import test, { beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { PULL, pullFar, pullMove, pullEnd, pullPace, attachPull } from '../src/sheet-pull.js';
import { fakeClock } from './_clock.js';

const s = { x: 200, y: 300, t: 0 };
// (the sheet's way out and back, PULL.ms, are timers: each test's timers are a clock of its own, which a wait moves on, so
// no test sleeps on the wall clock: _clock.js. The finger's own times are the rig's clock, below)
let clock = null;
beforeEach(() => { clock = fakeClock().install(['timers']); });
afterEach(() => { clock.uninstall(); });
const wait = (ms) => clock.tick(ms);

test('a finger that has not left its place is no pull yet, and a tap stays a tap', () => {
  assert.deepEqual(pullMove(s, { x: 203, y: 306, t: 30 }, null, true), { state: null, dy: 0 });
  assert.equal(pullEnd(s, { x: 203, y: 306, t: 60 }, null, 600), 'none');
});

test('a pull begins downward, steeper than it is wide, where the sheet is free; the sheet then follows the finger', () => {
  const a = pullMove(s, { x: 204, y: 330, t: 40 }, null, true);
  assert.equal(a.state, 'pull');
  assert.equal(a.dy, 30 - PULL.slop);
  // (once it is a pull it stays one, across or back up: the sheet goes no higher than its place)
  assert.deepEqual(pullMove(s, { x: 260, y: 360, t: 80 }, 'pull', true), { state: 'pull', dy: 60 - PULL.slop });
  assert.deepEqual(pullMove(s, { x: 260, y: 280, t: 120 }, 'pull', true), { state: 'pull', dy: 0 });
});

test('a sweep across, a move upward, and a board that is not at its top are no pull, and stay none for that touch', () => {
  assert.equal(pullMove(s, { x: 240, y: 320, t: 40 }, null, true).state, 'no', 'more across than down');
  assert.equal(pullMove(s, { x: 201, y: 270, t: 40 }, null, true).state, 'no', 'upward');
  assert.equal(pullMove(s, { x: 201, y: 340, t: 40 }, null, false).state, 'no', 'the board has been scrolled: the finger scrolls it back');
  assert.deepEqual(pullMove(s, { x: 201, y: 400, t: 80 }, 'no', true), { state: 'no', dy: 0 });
  assert.equal(pullEnd(s, { x: 201, y: 400, t: 90 }, 'no', 600), 'none');
});

test('let go far enough down, the sheet goes; short of it, it comes back', () => {
  assert.equal(pullFar(600), 132);
  assert.equal(pullFar(200), PULL.farMin, 'a low sheet asks for no less than 64 px');
  assert.equal(pullFar(2000), PULL.farMax, 'a tall one for no more than 180');
  assert.equal(pullFar(0), PULL.farMin);
  assert.equal(pullEnd(s, { x: 200, y: 300 + PULL.slop + 132, t: 400 }, 'pull', 600), 'go');
  assert.equal(pullEnd(s, { x: 200, y: 300 + PULL.slop + 131, t: 400 }, 'pull', 600), 'back');
  assert.equal(pullEnd(s, { x: 200, y: 290, t: 400 }, 'pull', 600), 'back', 'pushed back up');
});

test('a flick downward sends it off after a short way, and a slow short pull does not', () => {
  assert.equal(pullEnd(s, { x: 200, y: 300 + PULL.slop + 30, t: 90 }, 'pull', 600, 0.8), 'go');
  assert.equal(pullEnd(s, { x: 200, y: 300 + PULL.slop + 30, t: 400 }, 'pull', 600, 0.1), 'back');
  assert.equal(pullEnd(s, { x: 200, y: 300 + PULL.slop + 10, t: 40 }, 'pull', 600, 2), 'back', 'a flick of 10 px is a twitch');
  assert.equal(pullEnd(s, { x: 200, y: 300 + PULL.slop + 30, t: 90 }, 'pull', 600, -0.9), 'back', 'flicked back up');
});

test('the pace is taken from the finger\'s last tenth of a second', () => {
  assert.equal(pullPace([]), 0);
  assert.equal(pullPace([{ y: 0, t: 0 }]), 0);
  assert.equal(pullPace([{ y: 0, t: 0 }, { y: 50, t: 100 }]), 0.5);
  // (a slow start does not hide a fast end, nor a fast start a finger that came to rest)
  assert.equal(pullPace([{ y: 0, t: 0 }, { y: 5, t: 300 }, { y: 45, t: 350 }, { y: 85, t: 400 }]), 0.8);
  assert.equal(pullPace([{ y: 0, t: 0 }, { y: 200, t: 100 }, { y: 200, t: 250 }, { y: 200, t: 330 }]), 0);
  assert.equal(pullPace([{ y: 10, t: 5 }, { y: 10, t: 5 }]), 0, 'no time between them');
});

test('a finger that ends by going up has no pace downward, and a short pull let go that way comes back', () => {
  const pts = [{ y: 100, t: 0 }, { y: 180, t: 100 }, { y: 170, t: 160 }, { y: 150, t: 200 }, { y: 140, t: 220 }];
  const v = pullPace(pts);
  assert.ok(v < 0, `the pace is ${v}`);
  assert.equal(pullEnd({ x: 0, y: 100, t: 0 }, { x: 0, y: 140, t: 220 }, 'pull', 600, v), 'back');
});

test('where the last step alone took longer than a tenth of a second, the pace is that step\'s', () => {
  assert.equal(pullPace([{ y: 0, t: 0 }, { y: 30, t: 50 }, { y: 150, t: 250 }]), 120 / 200);
  assert.equal(pullPace([{ y: 0, t: 0 }, { y: 150, t: 400 }]), 150 / 400);
});

// ---- the sheet's listeners, on things that only look like a page's (his note of Mon 7 Dec 2026, 14:29: in an open bag
// of the catalog a pull moves the board under the head, and the page plays the push up to the kinds from where the
// finger left it)
if (typeof globalThis.Element === 'undefined') globalThis.Element = class Element {};
const thing = (h = 700) => ({ style: { transform: '', transition: '' }, getBoundingClientRect: () => ({ height: h }) });
function rig(opts = {}, sheetH = 700) {
  const on = {}, dlg = { addEventListener: (type, fn) => { (on[type] = on[type] || []).push(fn); } };
  const sheet = thing(sheetH), target = new globalThis.Element();
  let now = 0;
  const pull = attachPull(dlg, sheet, { clock: () => now, ...opts });
  const fire = (type, x, y, n = 1, timeStamp = 0) => { const t = { clientX: x, clientY: y }, ev = { target, timeStamp, touches: type === 'touchend' ? [] : Array(n).fill(t), changedTouches: [t], cancelable: true, prevented: 0, preventDefault() { this.prevented++; } }; for (const fn of on[type] || []) fn(ev); return ev; };
  // a finger: down at (200, 300), then to dy in steps 30 ms apart, slowly enough to be no flick
  const drag = (dy, lift = true) => { now += 1000; fire('touchstart', 200, 300); for (let k = 1; k <= 10; k++) { now += 60; fire('touchmove', 200, 300 + (dy * k) / 10); } if (lift) { now += 400; fire('touchend', 200, 300 + dy); } };
  return { pull, sheet, fire, drag, tick: (ms) => { now += ms; } };
}
const yOf = (el) => { const m = /translateY\(([-\d.]+)px\)/.exec(el.style.transform || ''); return m ? +m[1] : 0; };

test('a pull moves the sheet itself where the page names nothing else, and let go far enough the sheet goes: go() is called once it is out', async () => {
  let went = 0;
  const r = rig({ go: () => went++ });
  r.drag(200, false);
  assert.equal(yOf(r.sheet), 190, 'the sheet follows the finger, past the 10 px a tap may wander');
  assert.deepEqual([r.pull.state().pulling, r.pull.state().part, r.pull.state().pulls], [true, false, 1]);
  r.tick(400); r.fire('touchend', 200, 500);
  assert.equal(went, 0, 'not before the sheet is out of sight');
  assert.ok(yOf(r.sheet) > 700 && /transform/.test(r.sheet.style.transition), 'it goes on down, by a transition');
  await wait(PULL.ms + 60);
  assert.equal(went, 1);
  assert.deepEqual([r.sheet.style.transform, r.sheet.style.transition, r.pull.state().gone, r.pull.state().handed], ['', '', 1, 0]);
});

test('where the page names a thing on the sheet, that thing follows the finger and the sheet stays', () => {
  const board = thing(300);
  let begun = 0;
  const r = rig({ el: () => board, begin: () => begun++ });
  r.drag(120, false);
  assert.equal(yOf(board), 110); assert.equal(r.sheet.style.transform, '');
  assert.deepEqual([r.pull.state().part, begun], [true, 1], 'begin() is told once, when the pull is one');
  // let go short of the way: the thing comes back to its place, the sheet was never moved
  r.tick(400); r.fire('touchend', 200, 345);
  assert.equal(yOf(board), 0); assert.equal(r.sheet.style.transform, '');
  assert.equal(r.pull.state().gone, 0);
});

test('how far is far enough is the sheet\'s measure, whatever is moved: a short board asks for no shorter pull', async () => {
  // (a sheet of 700 px asks for 154 px; a board of 300 px by itself would ask for 66)
  assert.equal(pullFar(700), 154); assert.equal(pullFar(300), 66);
  const board = thing(300);
  let handed = 0;
  const r = rig({ el: () => board, hand: () => { handed++; return true; } });
  r.drag(120);
  assert.equal(handed, 0, '110 px down is short of 154');
  assert.equal(r.pull.state().busy, true, 'the board is on its way back to its place');
  await wait(PULL.ms + 80);
  assert.equal(r.pull.state().busy, false);
  r.drag(180);
  assert.equal(handed, 1);
});

test('let go far enough, the page is handed the thing where it stands: no way out is played, go() is not called', async () => {
  const board = thing(300);
  const seen = [];
  let went = 0;
  const r = rig({ el: () => board, go: () => went++, hand: (dy, el) => { seen.push([dy, el === board, el.style.transform]); return true; } });
  r.drag(200);
  assert.deepEqual(seen, [[190, true, 'translateY(190px)']], 'handed once, with how far down the thing stands, still standing there');
  assert.equal(board.style.transform, 'translateY(190px)', 'the pull leaves it where it is: the page moves it on from there');
  assert.equal(board.style.transition, '', 'and leaves no transition on it');
  assert.deepEqual([r.pull.state().pulling, r.pull.state().busy, r.pull.state().gone, r.pull.state().handed], [false, false, 1, 1]);
  await wait(PULL.ms + 60);
  assert.equal(went, 0);
  assert.equal(board.style.transform, 'translateY(190px)', 'nothing of the pull\'s touches it later');
  // the next finger is a new pull at once (nothing is busy)
  r.tick(100); r.drag(60, false);
  assert.equal(r.pull.state().pulling, true);
});

test('a page that does not take the thing (hand answers false) has the old way out, and go()', async () => {
  let went = 0, asked = 0;
  const r = rig({ go: () => went++, hand: () => { asked++; return false; } });
  r.drag(200);
  assert.equal(asked, 1);
  await wait(PULL.ms + 60);
  assert.equal(went, 1);
  assert.equal(r.pull.state().handed, 0);
});

test('what is moved is asked as each finger comes down: the board in an open bag, the sheet on the kinds', () => {
  const board = thing(300);
  let inBag = true;
  const r = rig({ el: () => (inBag ? board : null), hand: () => { if (!inBag) return false; inBag = false; return true; } });
  r.drag(200);                       // in the bag: the board, handed over (the page goes up to the kinds)
  assert.equal(yOf(board), 190); assert.equal(r.sheet.style.transform, '');
  board.style.transform = '';        // (the page's push has put it in place)
  r.tick(500); r.drag(120, false);   // on the kinds: the sheet
  assert.equal(yOf(r.sheet), 110); assert.equal(board.style.transform, '');
  assert.equal(r.pull.state().part, false);
});

test('less motion asked for: the thing is still handed over, and where the page does not take it the sheet goes at once', () => {
  const board = thing(300);
  let handed = 0, went = 0;
  const a = rig({ still: () => true, el: () => board, hand: () => { handed++; return true; }, go: () => went++ });
  a.drag(200);
  assert.deepEqual([handed, went], [1, 0]);
  const b = rig({ still: () => true, go: () => went++ });
  b.drag(200);
  assert.equal(went, 1, 'at once: no way out to wait for');
  assert.equal(b.sheet.style.transform, '');
});

// His note of Mon 7 Dec 2026, 22:16 ("the cards are a little bit jerky"): the page takes the board on from the pace
// the finger had, so the pull hands that over too.
test('with the time the finger let go, a finger that lay still before that has no pace', () => {
  const pts = [{ y: 0, t: 0 }, { y: 60, t: 40 }, { y: 120, t: 80 }];
  assert.equal(pullPace(pts, 100, 90), 1.5);
  assert.equal(pullPace(pts, 100, 160), 1.5);
  assert.equal(pullPace(pts, 100, 161), 0);
  assert.equal(pullPace(pts, 100, 161, 200), 1.5, 'the rest is its own number');
  assert.equal(pullPace(pts), 1.5, 'and without that time the pace is as it was');
});

test('the page is handed the finger\'s pace down as it let go: of a finger that went on to the last, its pace; of one that lay still first, none', async () => {
  const board = thing(300), seen = [];
  const r = rig({ el: () => board, hand: (dy, el, v) => { seen.push([dy, v]); return true; } });
  // (down 200 px in ten steps 60 ms apart, and let go 20 ms after the last: 20 px in 60 ms)
  r.tick(1000); r.fire('touchstart', 200, 300);
  for (let k = 1; k <= 10; k++) { r.tick(60); r.fire('touchmove', 200, 300 + 20 * k); }
  r.tick(20); r.fire('touchend', 200, 500);
  assert.equal(seen.length, 1);
  assert.equal(seen[0][0], 190);
  assert.ok(Math.abs(seen[0][1] - 20 / 60) < 1e-9, `${seen[0][1]} px a ms`);
  // (the same, let go 400 ms after the last move)
  r.tick(500); r.drag(200);
  assert.equal(seen.length, 2);
  assert.deepEqual(seen[1], [190, 0]);
});

// (each touch says when it was made. By when the page came to hear of them, until Fri 1 Jan 2027, 60 px in 80 ms that it heard of after half a second were a slow pull, which comes back; and a slow pull of which it heard all at once was a flick)
test('a page that was busy hears of a pull late, and takes the one that was made: a flick goes, and a slow pull of the same length comes back', () => {
  const real = performance.now.bind(performance); let away = 0;
  Object.defineProperty(performance, 'now', { configurable: true, writable: true, value: () => real() + away });
  const of = (ms, late) => {
    const r = rig({ clock: undefined, hand: () => true }), at = (type, y, t) => r.fire(type, 200, y, 1, t);
    at('touchstart', 300, 1000);
    for (let k = 1; k <= 4; k++) { away += late / 4; at('touchmove', 300 + 15 * k, 1000 + (ms * k) / 4); }
    at('touchend', 360, 1000 + ms);
    return r.pull.state().handed;
  };
  try { assert.deepEqual([of(80, 0), of(80, 500), of(900, 900), of(900, 0)], [1, 1, 0, 0]); } finally { delete performance.now; }
});
