import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SLIDE, GLIDE, BOOK_SLIDE, slideEase, slidePlan, slideBlur, slideFollow, slideGoes, slideSpan, slidePace, runSlide, runBookSlide, glideLeft, glidePace, glidePlan, glideBlur, glideTop, glideThrift } from '../src/slide.js';
import { uiSrc } from './support/page-src.js';

test('the push eases from 0 to 1, quick at first, and never back', () => {
  assert.equal(slideEase(0), 0); assert.equal(slideEase(1), 1); assert.equal(slideEase(-1), 0); assert.equal(slideEase(2), 1);
  let was = 0; for (let k = 1; k <= 20; k++) { const p = slideEase(k / 20); assert.ok(p > was); was = p; }
  assert.ok(slideEase(0.5) > 0.8, 'most of the way in half the time');
});

test('the two stand a width apart all the way: one leaves from where the finger had it, the next ends in place', () => {
  for (const [x0, dir, w] of [[0, 1, 400], [-90, 1, 400], [0, -1, 400], [120, -1, 500]]) {
    const a = slidePlan(x0, dir, w, 0), b = slidePlan(x0, dir, w, 1), m = slidePlan(x0, dir, w, 0.4);
    assert.equal(a.out, x0); assert.equal(a.in, x0 + dir * w);
    assert.equal(b.out, -dir * w); assert.equal(b.in, 0);
    assert.ok(Math.abs(m.in - m.out - dir * w) < 1e-9);
    assert.ok(dir > 0 ? m.out < x0 || x0 <= -w : m.out > x0 || x0 >= w, 'it goes away from the side the next comes from');
  }
});

test('the blur is the shutter\'s box of the travel, none when slow, and bounded', () => {
  assert.equal(slideBlur(0), 0);
  assert.equal(slideBlur(2), 0, 'under the least it is not blurred at all');
  assert.ok(Math.abs(slideBlur(60) - (0.3 * 60) / Math.sqrt(12)) < 1e-12);
  assert.equal(slideBlur(-60), slideBlur(60));
  assert.equal(slideBlur(1e4), SLIDE.most);
});

test('a board follows the finger whole where there is a next, and a part of the way where there is none', () => {
  assert.equal(slideFollow(-80, true), -80);
  assert.equal(slideFollow(-80, false), -80 * SLIDE.drag);
  assert.ok(Math.abs(slideFollow(80, false)) < 80);
});

test('fingers that let go go on after a sweep, or far enough across, and not short of it', () => {
  assert.equal(slideGoes(60, 400, true), true);
  assert.equal(slideGoes(60, 400, false), false);
  assert.equal(slideGoes(-SLIDE.far * 400, 400, false), true);
  assert.equal(slideGoes(SLIDE.far * 400 - 1, 400, false), false);
});

const fake = () => { let t = 0; const q = []; return { raf: (f) => { q.push(f); return q.length; }, caf: () => { q.length = 0; }, clock: () => t, step: (ms) => { t += ms; const f = q.shift(); if (f) f(); }, left: () => q.length }; };

test('a push is played from 0 to 1, with blur while it is fast and none at its end, and says when it is over', () => {
  const F = fake(), seen = []; let over = 0;
  const r = runSlide({ width: 400, place: (p, s) => seen.push([p, s]), done: () => over++, raf: F.raf, caf: F.caf, clock: F.clock });
  assert.deepEqual(seen[0], [0, 0]);
  for (let k = 0; k < 40 && r.running(); k++) F.step(1000 / 60);
  assert.equal(over, 1); assert.equal(r.running(), false);
  assert.deepEqual(seen[seen.length - 1], [1, 0]);
  for (let k = 1; k < seen.length; k++) assert.ok(seen[k][0] >= seen[k - 1][0], 'never back');
  assert.ok(Math.max(...seen.map((x) => x[1])) > 3, 'blurred while it is fast');
  const n = Math.round(SLIDE.ms / (1000 / 60));
  assert.ok(seen.length >= n - 2 && seen.length <= n + 3, `about ${n} frames: ${seen.length}`);
});

test('where no motion is wanted it is over at once; a push cancelled ends in place, once', () => {
  let over = 0; const seen = [];
  const r = runSlide({ width: 400, place: (p, s) => seen.push([p, s]), done: () => over++, still: true, raf: () => { throw new Error('no frame'); } });
  assert.equal(over, 1); assert.deepEqual(seen, [[1, 0]]); assert.equal(r.running(), false);
  const F = fake(); let over2 = 0; const seen2 = [];
  const r2 = runSlide({ width: 400, place: (p, s) => seen2.push([p, s]), done: () => over2++, raf: F.raf, caf: F.caf, clock: F.clock });
  F.step(16); F.step(16); r2.cancel(); r2.cancel(); F.step(16);
  assert.equal(over2, 1); assert.deepEqual(seen2[seen2.length - 1], [1, 0]);
});

test('the blur does not depend on the screen\'s rate: a frame twice as long, twice the step, the same blur', () => {
  const run = (ms) => { const F = fake(), seen = []; const r = runSlide({ width: 400, place: (p, s) => seen.push([p, s]), raf: F.raf, caf: F.caf, clock: F.clock }); for (let k = 0; k < 200 && r.running(); k++) F.step(ms); return Math.max(...seen.map((x) => x[1])); };
  const a = run(1000 / 120), b = run(1000 / 60);
  assert.ok(Math.abs(a - b) < 0.25 * b, `${a} and ${b}`);
});

test('a push with its own ease and its own way is blurred by that way', () => {
  const F = fake(), seen = [];
  // (the way jumps by a width at the middle: that jump is no speed, the caller leaves it out)
  const way = (p) => (p < 0.5 ? 400 * 4 * p * p : 400 + 400 * (1 - (2 - 2 * p) * (2 - 2 * p)));
  const r = runSlide({ width: 400, ms: SLIDE.through, ease: (u) => Math.max(0, Math.min(1, u)), way, place: (p, s) => seen.push([p, s]), raf: F.raf, caf: F.caf, clock: F.clock });
  for (let k = 0; k < 60 && r.running(); k++) F.step(1000 / 60);
  const mid = seen.filter((x) => x[0] > 0.4 && x[0] < 0.6), ends = seen.filter((x) => x[0] < 0.06 || x[0] > 0.97);
  assert.ok(Math.min(...mid.map((x) => x[1])) > 4, 'fast in the middle');
  assert.ok(Math.max(...ends.map((x) => x[1])) < 2, 'slow at both ends');
  for (let k = 1; k < seen.length; k++) assert.ok(Math.abs(seen[k][0] - seen[k - 1][0]) < 0.06 || k === seen.length - 1, 'the time goes evenly');
});

test('with a stall set, a frame that came late counts for no more than that: nothing of the way is jumped over', () => {
  const run = (stall) => { const F = fake(), seen = []; let over = 0; const r = runSlide({ width: 400, ms: 400, stall, ease: (u) => Math.max(0, Math.min(1, u)), place: (p) => seen.push(p), done: () => over++, raf: F.raf, caf: F.caf, clock: F.clock }); F.step(0); F.step(16); F.step(16); F.step(300); F.step(16); return { seen, over: () => over, r, F }; };
  const a = run(0), b = run(50);
  // (no stall: the late frame lands at 332 of 400 ms; with one of 50 ms: at 82)
  assert.ok(Math.abs(a.seen[a.seen.length - 2] - 332 / 400) < 1e-9 && Math.abs(a.seen[a.seen.length - 1] - 348 / 400) < 1e-9);
  assert.ok(Math.abs(b.seen[b.seen.length - 2] - 82 / 400) < 1e-9 && Math.abs(b.seen[b.seen.length - 1] - 98 / 400) < 1e-9);
  assert.equal(b.over(), 0);
  for (let i = 0; i < 40 && b.r.running(); i++) b.F.step(16);
  assert.ok(!b.r.running() && b.over() === 1 && b.seen[b.seen.length - 1] === 1);
  assert.equal(SLIDE.stall, 50);
});

// His note of Mon 7 Dec 2026, 14:29: "an animation where I swipe ... down to return to the top card". The step up to
// the kinds is a push down a room: the bag's board goes down and out, the kinds come in from above.
test('a push up or down: the two stand a room apart, and further where one of them is taller than the room or was scrolled', () => {
  assert.equal(slideSpan(500), 500);
  assert.equal(slideSpan(500, 120, 400), 500, 'two boards that fit: a room, as two pages one over the other');
  assert.equal(slideSpan(500, 12, 500), 500);
  assert.equal(slideSpan(500, -288, 400), 788, 'the one that leaves was scrolled 288 px past the room\'s top: that much further');
  assert.equal(slideSpan(500, 12, 640), 640, 'the one that comes is taller than the room: its whole height');
  assert.equal(slideSpan(500, -288, 900), 900);
  assert.equal(slideSpan(500, -500, 700), 1000);
});

test('with that span the board that leaves is out of the room at the end, and the one that comes is not in it at the start', () => {
  for (const [room, outTop, outH, inTop, inH] of [[500, 150, 200, 100, 300], [500, -288, 900, 12, 320], [460, 12, 300, 12, 700], [460, -120, 800, 12, 700], [844, 40, 760, 30, 780]]) {
    const span = slideSpan(room, outTop, inTop + inH);
    // (down a room is the push "from above": dir -1, the one that comes stands a span over the one that leaves)
    const a = slidePlan(0, -1, span, 0), b = slidePlan(0, -1, span, 1);
    assert.equal(a.out, 0); assert.equal(b.in, 0);
    assert.ok(outTop + b.out >= room, `the board that leaves ends at or under the room's foot (${outTop + b.out} of ${room})`);
    assert.ok(inTop + inH + a.in <= 0, `the board that comes begins over the room's top (${inTop + inH + a.in})`);
    for (const pp of [0.2, 0.5, 0.9]) { const m = slidePlan(0, -1, span, pp); assert.ok(Math.abs(m.out - m.in - span) < 1e-9, 'a span apart all the way'); assert.ok(m.out > 0 && m.in < 0); }
  }
  // (from under a finger: the board that leaves begins where the finger has it, and never comes back up)
  const span = slideSpan(500, 60, 400), y0 = 140;
  let was = y0;
  for (let k = 0; k <= 10; k++) { const m = slidePlan(y0, -1, span, k / 10); assert.ok(m.out >= was - 1e-9); was = m.out; }
  assert.equal(slidePlan(y0, -1, span, 0).out, y0); assert.equal(slidePlan(y0, -1, span, 1).out, span);
});

// His note of Mon 7 Dec 2026, 22:16: "If I'm in the catalog card view and I swipe left and right, the cards are a
// little bit jerky. It should be made more smooth, maybe with motion blur." The catalog's boards glide by a spring
// that begins at the finger's pace; the browser plays the places it is handed.
const stepsOf = (plan, D) => plan.left.slice(1).map((r, i) => (plan.left[i] - r) * D);

test('a glide from rest: all of the way is left at first and none at the end, it never goes back, and a hundredth of it is left after a quarter of a second', () => {
  assert.equal(glideLeft(0), 1); assert.equal(glideLeft(-50), 1);
  let was = 1;
  for (let t = 5; t <= 700; t += 5) { const r = glideLeft(t); assert.ok(r < was && r > 0, `at ${t} ms: ${r}`); was = r; }
  assert.ok(glideLeft(240) < 0.01 && glideLeft(230) > 0.01, `${glideLeft(230)} and ${glideLeft(240)}`);
  assert.ok(glideLeft(700) < 1e-6);
  assert.equal(GLIDE.omega, 28);
});

test('a glide begins at the pace it is given, from rest at none, and its pace is the slope of what is left', () => {
  assert.equal(glidePace(0, 0), 0);
  for (const nu of [0, 2, 7.5, 20, 28, 60]) {
    assert.ok(Math.abs(glidePace(0, nu) - nu) < 1e-12, `at first the pace is ${nu}`);
    for (const t of [0, 10, 40, 120, 300]) {
      const slope = (glideLeft(t, nu) - glideLeft(t + 0.01, nu)) / 0.00001;
      assert.ok(Math.abs(slope - glidePace(t + 0.005, nu)) < 1e-3 * Math.max(1, nu), `nu ${nu}, ${t} ms: ${slope} and ${glidePace(t + 0.005, nu)}`);
    }
  }
});

test('a glide that begins fast, faster than the spring would take it, still never passes its end and never goes back', () => {
  for (const nu of [28, 40, 120, 600]) {
    let was = 1;
    for (let t = 1; t <= 400; t += 1) { const r = glideLeft(t, nu); assert.ok(r <= was && r >= 0, `nu ${nu} at ${t} ms: ${r}`); was = r; }
    assert.ok(glideLeft(400, nu) < 1e-4);
  }
  // (the faster it begins, the sooner it is there)
  assert.ok(glidePlan(500, 30000 > GLIDE.fast ? GLIDE.fast : 0).ms < glidePlan(500, 2000).ms && glidePlan(500, 2000).ms < glidePlan(500, 0).ms);
});

test('a glide that begins going away from its end goes on a little, turns, and comes to its end: by no more than a fifth of the way, however fast', () => {
  const peak = (nu) => { let m = 0; for (let t = 0; t <= 300; t += 0.5) m = Math.max(m, glideLeft(t, nu)); return m; };
  assert.ok(peak(-10) > 1.02 && peak(-10) < 1.1, `${peak(-10)}`);
  assert.ok(peak(-28) > 1.2 && peak(-28) < 1.22, `${peak(-28)}`);
  assert.equal(peak(-500), peak(-28), 'no faster away than the spring is stiff');
  assert.ok(glidePace(0, -10) < 0 && glidePace(60, -10) > 0, 'away at first, toward its end after');
  const p = glidePlan(100, -2000);
  assert.equal(p.left[p.left.length - 1], 0);
  assert.ok(Math.max(...p.left) > 1.05 && Math.abs(p.left[p.left.length - 2]) * 100 < 2);
});

test('the places handed to the browser: from all of the way to none, a hundred and twenty to the second, ending within half a pixel, never longer than 700 ms', () => {
  for (const [D, v0] of [[700, 0], [362, 0], [540, 1500], [540, 5000], [30, 0], [30, 2500], [100, -1500], [700, 8000], [2000, 0]]) {
    const p = glidePlan(D, v0), n = p.left.length - 1;
    assert.equal(p.left[0], 1); assert.equal(p.left[n], 0);
    assert.ok(Math.abs(p.ms - n * (1000 / 120)) < 1e-9, 'evenly, 8.33 ms apart');
    assert.ok(p.ms <= GLIDE.most + 1e-9 && p.ms > 0);
    assert.ok(Math.abs(p.left[n - 1]) * D < Math.max(1.5, 0.02 * D) || p.ms > GLIDE.most - 10, `the last step is small: ${p.left[n - 1] * D} px of ${D}`);
    if (D * GLIDE.omega * GLIDE.omega * 0.0001 < 1e9 && p.ms < GLIDE.most - 10) assert.ok(Math.abs(glideLeft(p.ms, p.nu)) * D < GLIDE.eps, 'the spring itself is within half a pixel by then');
  }
  assert.deepEqual(glidePlan(0), { ms: 0, nu: 0, left: [0] });
  assert.deepEqual(glidePlan(-0), { ms: 0, nu: 0, left: [0] });
  assert.equal(glidePlan(-300, 0).ms, glidePlan(300, 0).ms, 'the way is a length');
  assert.equal(glidePlan(500, 1e6).nu, GLIDE.fast / 500, 'no finger is taken to be faster than GLIDE.fast');
});

test('a board\'s width from rest takes about a third of a second, gathers speed for a few frames and then only slows', () => {
  const p = glidePlan(700, 0), st = stepsOf(p, 700);
  assert.ok(p.ms > 300 && p.ms < 380, `${p.ms} ms`);
  const top = st.indexOf(Math.max(...st));
  assert.ok(top >= 2 && top <= 6, `fastest at the ${top + 1}th place`);
  for (let i = 1; i <= top; i++) assert.ok(st[i] > st[i - 1], 'faster and faster up to there');
  for (let i = top + 1; i < st.length - 1; i++) assert.ok(st[i] < st[i - 1], 'and slower and slower after');
  assert.ok(st[0] > 5 && st[0] < 30, `it moves in its first 8 ms: ${st[0]} px`);
  assert.ok(Math.max(...st) * 2 > 100 && Math.max(...st) * 2 < 140, `at its fastest about 120 px a frame of sixty: ${Math.max(...st) * 2}`);
});

test('a glide that goes on from a finger begins at the finger\'s pace: the finger\'s way goes on, on top of the spring\'s own, and fades with it', () => {
  const dt = 1000 / 120, fade = Math.exp((-GLIDE.omega * dt) / 1000);
  for (const [D, v0] of [[540, 600], [540, 1500], [540, 3000], [200, 1000], [362, 2400]]) {
    const p = glidePlan(D, v0), st = stepsOf(p, D), rest = stepsOf(glidePlan(D, 0), D), finger = (v0 * dt) / 1000;
    assert.ok(Math.abs(glidePace(0, p.nu) * D - v0) < 1e-9, 'at first its pace is the finger\'s');
    assert.ok(Math.abs(st[0] - (rest[0] + finger * fade)) < 1e-9, `${D} px at ${v0} px/s: the first place is ${st[0]} px on; from rest ${rest[0]}, the finger went ${finger}`);
    assert.ok(st[0] > finger * fade && st[0] > rest[0], 'so it stands still in no frame, and is ahead of a glide from rest');
    for (const x of st) assert.ok(x > -1e-9, 'never back');
    assert.ok(p.ms <= glidePlan(D, 0).ms, 'and it is there no later');
  }
  // (a slow finger far from the end is taken up by the spring; a fast one near it only slows)
  const slow = stepsOf(glidePlan(540, 300), 540), fast = stepsOf(glidePlan(60, 3000), 60);
  assert.ok(Math.max(...slow) > 3 * slow[0]);
  for (let i = 1; i < fast.length - 1; i++) assert.ok(fast[i] <= fast[i - 1] + 1e-9);
});

test('the blur is drawn at a few strengths: none under 20 px a frame, else the nearest of 2.5, 5 and 10 px by ratio', () => {
  assert.deepEqual([...GLIDE.steps], [2.5, 5, 10]);
  assert.equal(glideBlur(0), 0); assert.equal(glideBlur(0.9), 0); assert.equal(glideBlur(1.76), 0); assert.equal(glideBlur(1.78), 2.5);
  assert.equal(glideBlur(slideBlur(20)), 0); assert.equal(glideBlur(slideBlur(21)), 2.5);
  for (const s of GLIDE.steps) { assert.equal(glideBlur(s), s); assert.equal(glideBlur(s * 1.4), s); assert.equal(glideBlur(s / 1.4), s); }
  assert.equal(glideBlur(3.5), 2.5); assert.equal(glideBlur(3.6), 5);
  assert.equal(glideBlur(7), 5); assert.equal(glideBlur(7.1), 10); assert.equal(glideBlur(16), 10); assert.equal(glideBlur(1e6), 10);
  let was = 0; for (let s = 0; s <= 20; s += 0.01) { const b = glideBlur(s); assert.ok(b >= was && (b === 0 || GLIDE.steps.includes(b))); was = b; }
});

test('in a push the blur is redrawn a handful of times, not at every frame: it comes on, is strongest where the board is fastest, and is off at the end', () => {
  const run = (D, v0) => { const p = glidePlan(D, v0), seen = []; for (let t = 0; t <= p.ms; t += 1000 / 60) seen.push(glideBlur(slideBlur((Math.abs(glidePace(t + GLIDE.grid, p.nu)) * D) / 60))); seen.push(0); return seen; };
  const changes = (a) => a.filter((x, i) => i > 0 && x !== a[i - 1]).length;
  const desk = run(700, 0), phone = run(362, 0), flick = run(540, 2400);
  assert.equal(Math.max(...desk), 10); assert.equal(Math.max(...phone), 5);
  assert.ok(desk[0] >= 2.5, `a board that sets off is blurred in its first frame: ${desk[0]}`);
  assert.equal(flick[0], glideBlur(slideBlur((Math.abs(glidePace(GLIDE.grid, 2400 / 540)) * 540) / 60)));
  assert.ok(flick[0] >= 2.5, 'a board let go at speed is blurred from its first frame');
  for (const a of [desk, phone, flick]) {
    assert.equal(a[a.length - 1], 0);
    assert.ok(changes(a) >= 2 && changes(a) <= 5, `${changes(a)} strengths in ${a.length} frames: ${a.join(' ')}`);
    const top = a.indexOf(Math.max(...a));
    for (let i = top + 1; i < a.length; i++) assert.ok(a[i] <= a[i - 1], 'after its strongest it only fades');
  }
});

test('where a redraw of the blur costs a frame it is drawn at one strength: the step under the strongest the glide asks for, on once and off once', () => {
  assert.equal(glideTop(glidePlan(700, 0), 700), 10); assert.equal(glideTop(glidePlan(362, 0), 362), 5);
  assert.equal(glideTop(glidePlan(60, 0), 60), 0, 'a short way back asks for none');
  assert.equal(glideTop(glidePlan(540, 2400), 540), 10);
  assert.equal(glideThrift(10, 10), 5); assert.equal(glideThrift(5, 10), 5); assert.equal(glideThrift(2.5, 10), 0); assert.equal(glideThrift(0, 10), 0);
  assert.equal(glideThrift(5, 5), 2.5); assert.equal(glideThrift(2.5, 5), 2.5); assert.equal(glideThrift(0, 5), 0);
  assert.equal(glideThrift(2.5, 2.5), 2.5, 'never under the least strength'); assert.equal(glideThrift(0, 2.5), 0);
  assert.equal(glideThrift(10, 0), 0); assert.equal(glideThrift(0, 0), 0);
  for (const [D, v0] of [[700, 0], [362, 0], [540, 2400], [540, 600], [200, 0]]) {
    const p = glidePlan(D, v0), top = glideTop(p, D), seen = [];
    for (let t = 0; t <= p.ms; t += 1000 / 60) seen.push(glideThrift(glideBlur(slideBlur((Math.abs(glidePace(t + GLIDE.grid, p.nu)) * D) / 60)), top));
    seen.push(0);
    const changes = seen.filter((x, i) => i > 0 && x !== seen[i - 1]).length + (seen[0] ? 1 : 0);
    assert.ok(new Set(seen.filter((x) => x)).size <= 1, 'one strength');
    assert.ok(top === 0 ? changes === 0 : changes === 2, `${D} px at ${v0}: it comes on and goes off, ${changes} redraws: ${seen.join(' ')}`);
    if (top) assert.ok(seen.indexOf(Math.max(2.5, top / 2)) <= 3, 'on within the first frames');
  }
  assert.equal(GLIDE.dear, 25);
});

test('the glide\'s numbers are the ones the README gives', () => {
  assert.deepEqual({ ...GLIDE, steps: [...GLIDE.steps] }, { omega: 28, eps: 0.5, grid: 1000 / 120, most: 700, fast: 8000, lead: 1000 / 60, span: 100, rest: 80, turn: 300, dear: 25, steps: [2.5, 5, 10] });
  assert.ok(Object.isFrozen(GLIDE) && Object.isFrozen(GLIDE.steps));
});

test('a finger\'s pace across is taken from its last tenth of a second, and is none where it lay still before it let go', () => {
  assert.equal(slidePace([]), 0); assert.equal(slidePace([{ x: 0, t: 0 }]), 0);
  assert.equal(slidePace([{ x: 0, t: 0 }, { x: -50, t: 100 }]), -0.5);
  assert.equal(slidePace([{ x: 0, t: 0 }, { x: 5, t: 300 }, { x: 45, t: 350 }, { x: 85, t: 400 }]), 0.8, 'a slow start does not hide a fast end');
  assert.equal(slidePace([{ x: 0, t: 0 }, { x: 200, t: 100 }, { x: 200, t: 250 }, { x: 200, t: 330 }]), 0, 'nor a fast start a finger that came to rest');
  assert.equal(slidePace([{ x: 0, t: 0 }, { x: 30, t: 50 }, { x: 150, t: 250 }]), 120 / 200, 'the last step alone where it took longer');
  assert.equal(slidePace([{ x: 10, t: 5 }, { x: 10, t: 5 }]), 0, 'no time between them');
  const pts = [{ x: 0, t: 0 }, { x: -60, t: 40 }, { x: -120, t: 80 }];
  assert.equal(slidePace(pts, 90), -1.5, 'let go 10 ms after its last move: the pace it had');
  assert.equal(slidePace(pts, 80 + GLIDE.rest), -1.5);
  assert.equal(slidePace(pts, 80 + GLIDE.rest + 1), 0, 'let go after it lay still: none');
  assert.equal(slidePace(pts, 1000), 0);
  assert.equal(slidePace(pts), -1.5, 'asked without the time it let go: the pace of its moves');
});

test('runBookSlide: decoupled compositor-only slide-out -> off-screen swap + 1 rAF paint settle -> slide-in spans 24+ smooth frames with zero big post-swap jump (14:43:14)', () => {
  assert.equal(BOOK_SLIDE.outMs, 180);
  assert.equal(BOOK_SLIDE.inMs, 240);
  assert.equal(BOOK_SLIDE.stall, 18);

  for (const dir of [1, -1]) {
    const F = fake();
    const frames = [];
    let swaps = 0, dones = 0, swappedAtIdx = -1;
    const r = runBookSlide({
      dir,
      width: 900,
      place: (x, op) => frames.push({ x, op, swapped: swaps > 0 }),
      swap: () => { swaps++; swappedAtIdx = frames.length; },
      done: () => { dones++; },
      raf: F.raf,
      caf: F.caf,
      clock: F.clock,
    });
    assert.equal(r.running(), true);
    assert.equal(swaps, 0, 'swap must not run before slide-out finishes');
    for (let k = 0; k < 60 && r.running(); k++) F.step(1000 / 60);
    assert.equal(r.running(), false);
    assert.equal(swaps, 1, 'swap called exactly once');
    assert.equal(dones, 1, 'done called exactly once');
    assert.deepEqual(frames[frames.length - 1], { x: 0, op: 1, swapped: true });

    const outFrames = frames.slice(0, swappedAtIdx);
    const inFrames = frames.slice(swappedAtIdx);
    assert.ok(outFrames.length >= 10, `dir=${dir}: slide-out spans >= 10 frames (${outFrames.length})`);
    assert.ok(inFrames.length >= 14, `dir=${dir}: slide-in spans >= 14 frames (${inFrames.length})`);
    assert.ok(outFrames.length + inFrames.length >= 24, `dir=${dir}: total spans 24+ smooth frames (${outFrames.length + inFrames.length})`);
    // Slide-out goes monotonically from 0 toward -dir*width
    for (let i = 1; i < outFrames.length; i++) {
      assert.ok(outFrames[i].x * -dir >= outFrames[i - 1].x * -dir - 1e-9, 'out monotonic');
    }
    assert.equal(outFrames[outFrames.length - 1].x, -dir * 900, 'off-screen at swap');
    assert.equal(outFrames[outFrames.length - 1].op, 0, 'invisible at swap');
    // Slide-in starts off-screen at +dir*width, opacity 0, then moves monotonically to 0
    assert.equal(inFrames[0].x, dir * 900);
    assert.equal(inFrames[0].op, 0);
    for (let i = 1; i < inFrames.length; i++) {
      assert.ok(inFrames[i].x * dir <= inFrames[i - 1].x * dir + 1e-9, 'in monotonic');
    }
  }

  // Heavy 150ms WebGL swap/first-paint stall must NOT jump 25% of slide-in
  {
    const F = fake();
    const inX = [];
    let swapped = false;
    const r = runBookSlide({
      dir: 1,
      width: 1000,
      place: (x, op) => { if (swapped && op > 0) inX.push(x); },
      swap: () => { swapped = true; },
      done: () => {},
      raf: F.raf,
      caf: F.caf,
      clock: F.clock,
    });
    for (let k = 0; k < 20 && !swapped; k++) F.step(1000 / 60);
    assert.equal(swapped, true);
    // Simulate 150ms heavy WebGL canvas creation/paint stall across the off-screen hold rAF and first slide-in tick
    F.step(150);
    F.step(120);
    F.step(120);
    // Because slide-in uses stall=18ms over 240ms, first visible frame moves at most ~15% from 1000px (x > 840)
    assert.ok(inX.length >= 1 && inX[0] > 840, `first visible slide-in frame stays near edge after heavy stall: x=${inX[0]}`);
    for (let k = 0; k < 60 && r.running(); k++) F.step(1000 / 60);
    assert.equal(r.running(), false);
  }

  // Cancel during slide-out, during off-screen hold rAF, and during slide-in swaps once and cleans up
  for (const cancelAt of ['out', 'hold', 'in']) {
    const F = fake();
    let swaps = 0, dones = 0, last = null;
    const r = runBookSlide({
      dir: 1,
      width: 800,
      place: (x, op) => { last = { x, op }; },
      swap: () => { swaps++; },
      done: () => { dones++; },
      raf: F.raf,
      caf: F.caf,
      clock: F.clock,
    });
    if (cancelAt === 'out') {
      F.step(16); F.step(16);
    } else if (cancelAt === 'hold') {
      for (let k = 0; k < 20 && swaps === 0; k++) F.step(1000 / 60);
      assert.equal(swaps, 1);
    } else {
      for (let k = 0; k < 20 && swaps === 0; k++) F.step(1000 / 60);
      F.step(16); F.step(16); F.step(16);
    }
    r.cancel();
    r.cancel();
    F.step(16);
    assert.equal(r.running(), false, `cancel(${cancelAt}) stops slide`);
    assert.equal(swaps, 1, `cancel(${cancelAt}) swaps exactly once`);
    assert.equal(dones, 1, `cancel(${cancelAt}) calls done exactly once`);
    assert.deepEqual(last, { x: 0, op: 1 });
  }

  // Reduced motion completes synchronously
  {
    let swaps = 0, dones = 0, last = null;
    const r = runBookSlide({
      dir: 1,
      width: 800,
      still: true,
      place: (x, op) => { last = { x, op }; },
      swap: () => { swaps++; },
      done: () => { dones++; },
      raf: () => { throw new Error('no raf when still'); },
    });
    assert.equal(r.running(), false);
    assert.equal(swaps, 1);
    assert.equal(dones, 1);
    assert.deepEqual(last, { x: 0, op: 1 });
  }

  // Source contract: bookGo drops per-frame SVG/CSS filter blur on #slot-main and uses compositor-only transform + opacity
  const ui = uiSrc();
  const css = fs.readFileSync(new URL('../src/page.css', import.meta.url), 'utf8');
  const bookGoSlice = ui.slice(ui.indexOf('function bookGo'), ui.indexOf('const slidingStats'));
  assert.ok(bookGoSlice.includes('runBookSlide'), 'bookGo uses decoupled runBookSlide');
  assert.ok(!bookGoSlice.includes('orbiflow-slide-blur') && !bookGoSlice.includes('fn-slide-blur'), 'bookGo must not mutate SVG blur filter per rAF');
  assert.ok(!bookGoSlice.includes('style.filter'), 'bookGo must not set CSS filter on live WebGL slot');
  assert.match(css, /\.win\[data-sliding\]\s+\.slot-main\s*\{\s*will-change:\s*transform,\s*opacity;\s*\}/);
});
