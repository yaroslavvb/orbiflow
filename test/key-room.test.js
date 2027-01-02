// The room of a closed figure under the key that stands over it, "Unfold!" (src/key-room.js). A figure is fitted into all of its pane, and the key at the top of that lay over the top corner of ∗333, ∗237, 22222 and their kind with the sign of the
// corner, over the rim of ∗∗ and the top of the ball: found on Wed 30 Dec 2026 at his phone's size. What he likes about how large a figure is and where it stands is to stay, so most of these say what does not move.
//
// The rule first, then the stage by it, on a card that draws nothing. What is seen of it is asked in a browser: tools/check/ui/what-a-finger-opens-hides-nothing-of-what-it-is-for.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_ROOM, roomUnderKey } from '../src/key-room.js';
import { createStage3 } from '../src/gl3.js';
import { createKeyOver } from '../src/page-stage.js';
import { createFigureMesh } from '../src/gl3-figure.js';
import { posedAs } from '../src/gl3-model.js';
import { build } from '../src/figure-layout.js';
import { pose } from '../src/figure.js';
import { cutsOf, makeModel, parseSignature, piecesOf } from '../src/model.js';
import { createMotionPacer } from '../src/vendor/motion/motion-60hz.js';
import { fakeClock } from './_clock.js';
import { swapGlobals } from './_dom.js';
import { createProxyMockGl } from './_gl-mock.js';
import { CELL, shapeOf } from './_open-helpers.js';
import { printedUnfold } from '../src/printed-unfold.js';

/** His phone upright: the figure's pane, and the key in it. */
const PANE = { key: [149, 8, 272, 50], mid: [210.5, 210.5], high: 421 };
/** A figure of straight edges from point to point. */
const shape = (...points) => ({ edges: (tell) => points.forEach((p, i) => { const q = points[(i + 1) % points.length]; tell(...p, ...q); }), lowest: () => Math.max(...points.map(([, y]) => y)) });
/** What stands under the key, or nearer to its lower side than `gap`, of points and discs of a figure in its room. */
function under({ key, mid }, { size, down }, { points = [], rounds = [], signs = [] }, gap = 0) {
  const half = (key[2] - key[0]) / 2, to = key[3] - mid[1] + gap - 1e-9;
  return [...points.filter(([x, y]) => Math.abs(size * x) < half && size * y + down < to), ...rounds.filter(([x, y, r]) => Math.abs(size * x) < half && size * (y - r) + down < to),
    ...signs.filter(([x, y, w, h]) => Math.abs(size * x) - w < half && size * y - h + down < to)];
}

test('a figure that the key does not lie over has all of its room, to the pixel, however near the key it comes', () => {
  const key = PANE.key[3] - PANE.mid[1];                                                      // (the key's lower side, from the figure's middle)
  for (const [what, figure] of Object.entries({
    'a triangle one pixel below it': shape([0, key + 1], [180, 150], [-180, 150]),
    'one that goes under it by less than a pixel': shape([0, key - 0.6], [180, 150], [-180, 150]),
    'a ball that ends right under it': { rounds: [[0, 0, -key]] },
    'one with two horns, to the left and to the right of it': shape([-120, -195], [0, -100], [120, -195], [0, 190]),
    'a sign beside it': { ...shape([0, -90], [90, 90], [-90, 90]), signs: [[90, -185, 12, 12]] },
    'nothing at all': {},
  })) assert.equal(roomUnderKey({ ...PANE, ...figure }), ALL_ROOM, what);
});

test('one that it covers goes down by as little as clears it, and is as large as it was', () => {
  const points = [[0, -200], [178, 103], [-178, 103]], room = roomUnderKey({ ...PANE, ...shape(...points) });
  assert.equal(room.size, 1);
  assert.ok(Math.abs(room.down - (PANE.key[3] + 5 - PANE.mid[1] + 200)) < 1.01, `${room.down} px down: five px are left between them`);
  assert.deepEqual(under(PANE, room, { points }), []);
  // (an edge that goes by under the key's corner counts there, and not at its own ends)
  const slope = [[-200, -60], [0, -200], [200, -60], [0, 130]], by = roomUnderKey({ ...PANE, ...shape(...slope) });
  assert.deepEqual(under(PANE, by, { points: Array.from({ length: 81 }, (_, i) => [-80 + 2 * i, -200 + (140 * Math.abs(-80 + 2 * i)) / 200]) }), []);
  // (and a key that stands to one side of the middle has as much room there)
  const aside = { ...PANE, key: [250, 8, 374, 50] };
  assert.deepEqual(roomUnderKey({ ...aside, ...shape([90, -200], [130, 130], [-130, 130]) }), { size: 1, down: 44.5 });
});

test('where the pane has no room for that below, it is smaller too, by as little as does it: a ball that fills it, on his phone on its side', () => {
  const side = { key: [239, 8, 361, 50], mid: [300, 171], high: 342 }, ball = { rounds: [[0, 0, 168]] }, room = roomUnderKey({ ...side, ...ball });
  assert.ok(room.size < 1 && room.size >= 0.8, `${room.size} of its size`);
  assert.deepEqual(under(side, room, ball), []);
  assert.ok(side.mid[1] + room.down + 168 * room.size <= 342 * 0.97 + 1e-6, 'and all of it is in the pane');
  const more = { size: room.size + 0.005 };
  assert.ok(50 + 5 - 171 + 168 * more.size > 342 * 0.97 - 171 - 168 * more.size, 'one step larger would not do');
});

test('a sign keeps its size in a smaller figure, and comes clear as the figure does', () => {
  const sign = [[0, -180, 14, 14]], points = [[0, -155], [150, 130], [-150, 130]], room = roomUnderKey({ ...PANE, ...shape(...points), signs: sign });
  assert.ok(room.size === 1 && room.down > 0, JSON.stringify(room));
  assert.deepEqual(under(PANE, room, { points, signs: sign }), []);
});

test('figures at random: none is under the key afterwards that has the room, none is moved that was clear, and one that moves is a pixel or so from the key', () => {
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646, R = (a, b) => a + (b - a) * rnd();
  let moved = 0, smaller = 0;
  for (let n = 0; n < 400; n++) {
    const points = Array.from({ length: 3 + Math.floor(R(0, 5)) }, (_, i, all) => { const a = R(0, 2 * Math.PI), r = R(100, 205); return [r * Math.cos(a), r * Math.sin(a)]; }).sort((p, q) => Math.atan2(p[1], p[0]) - Math.atan2(q[1], q[0]));
    const dense = points.flatMap((p, i) => { const q = points[(i + 1) % points.length]; return Array.from({ length: 200 }, (_, k) => [p[0] + ((q[0] - p[0]) * k) / 200, p[1] + ((q[1] - p[1]) * k) / 200]); });
    const room = roomUnderKey({ ...PANE, ...shape(...points) }), was = under(PANE, ALL_ROOM, { points: dense }, -1);
    if (!was.length) { assert.ok(room === ALL_ROOM || room.down <= 7.1, `clear of it, and moved by ${room.down}`); continue; }
    moved++; if (room.size < 1) smaller++;
    if (room.size > 0.8) assert.deepEqual(under(PANE, room, { points: dense }), [], JSON.stringify([points, room]));
    if (room.size === 1) assert.ok(under(PANE, { ...room, down: room.down - 7.1 }, { points: dense }).length > 0, 'by as little as does it');
  }
  assert.ok(moved > 60 && smaller > 0, `${moved} moved, ${smaller} of them smaller`);
});

test('where the key stands is read off the page; while Unfold is open it is where it was, and in a pane of another size, for the screen has been turned meanwhile, where it has it there', () => {
  // (his phone upright, his iPad upright and on its side: the pane, and the key as the page lays it there. Until Thu 31 Dec 2026 a shape that was folded up after a turn stood 6 px beside its place, or at the key's place on the other screen)
  const PHONE = { pane: [11, 104, 421, 421], key: [160, 112, 123, 42] }, UPRIGHT = { pane: [187, 111, 660, 660], key: [454.5, 119, 124, 42] }, SIDE = { pane: [0, 0, 1376, 894], key: [440, 8, 136, 48], clear: 1016 };
  let on = PHONE, isOpen = false, hidden = false, away = false;
  const box = ([left, top, width, height]) => ({ left, top, width, height, right: left + width, bottom: top + height });
  const at = createKeyOver({ key: () => ({ hidden, getClientRects: () => (away || isOpen ? [] : [1]), getBoundingClientRect: () => box(on.key) }), pane: () => ({ getBoundingClientRect: () => box(on.pane) }), isOpen: () => isOpen, middle: () => (on.clear ?? on.pane[2]) / 2 });
  const near = (a, b, what) => assert.ok(a && a.every((v, i) => Math.abs(v - b[i]) <= 1.5), `${what}: ${a} for ${b}`);
  near(at(), [149, 8, 272, 50], 'read off the page');
  isOpen = true; near(at(), [149, 8, 272, 50], 'where it was');
  on = SIDE; near(at(), [440, 8, 576, 56], 'the screen turned'); on = UPRIGHT; near(at(), [268, 8, 392, 50], 'and turned again'); on = PHONE; near(at(), [149, 8, 272, 50], 'and back');
  isOpen = false; on = UPRIGHT; near(at(), [268, 8, 392, 50], 'shut there'); isOpen = true; near(at(), [268, 8, 392, 50], 'open again');
  isOpen = false; away = true; assert.equal(at(), null, 'the scissors have none'); away = false; hidden = true; assert.equal(at(), null);
  isOpen = true; near(at(), [268, 8, 392, 50], 'one that nobody has seen yet, as an address opens Unfold');
});

// ---------------------------------------------------------------------------------------------- the stage

const DECO = { color: () => [0.9, 0.6, 0], name: () => '', order: () => 0, port: () => null, twisting: null, selected: new Set(), loop: null, cutNo: () => '', cutSide: () => -1, guest: false };
/** The Surface's stage in his phone's pane, by a clock turned by hand. `put(sig)` lays a closed figure; `key` is where the key stands, and `tell()` says that it has come, gone or moved; `top()`: the highest that the figure is seen under the key, px. */
function stage({ calm = false } = {}) {
  const clock = fakeClock({ now: 1000 }).install(['timers', 'performance', 'frames']), page = swapGlobals({ window: { devicePixelRatio: 1, addEventListener() {}, matchMedia: () => ({ matches: calm, addEventListener() {} }) } });
  const heard = {}, gl = createProxyMockGl(), rect = { left: 11, top: 104, width: 421, height: 421 };
  const canvas = gl.canvas = { width: 0, height: 0, style: {}, clientWidth: 421, clientHeight: 421, getContext: (kind) => (kind === 'webgl2' ? gl : null), addEventListener(type, fn) { (heard[type] ??= []).push(fn); }, setAttribute() {}, setPointerCapture() {}, getBoundingClientRect: () => rect };
  const T = { key: PANE.key, mesh: null, rect, isZipped: false }, S = createStage3(canvas, null, { loop: { request() {} }, pacer: createMotionPacer({ rate: '60hz' }), keyOver: () => T.key, roomStays: () => T.isZipped });
  let beat = clock.now();
  return Object.assign(T, {
    S, end() { page.restore(); clock.uninstall(); }, tell() { S.invalidateRect(); S.request(); },
    /** anew: it is framed at once, as another surface or another drawing is */
    put(sig, anew = true) {
      const m = makeModel(parseSignature(sig)), v = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) }, P = pose(build(v), v); T.mesh = createFigureMesh();
      S.setPose(P, DECO); S.setCuff(false, true); S.frame(P.centre, P.radius, anew); T.mesh.clear(); T.mesh.lay(P, { ...DECO, openCusps: true }, S.theme, { cuff: 0, coarse: false, printed: null, bare: null, tubeLines: [] }); S.request();
    },
    /** The page does something else for `ms`, and no picture comes. */
    late(ms) { beat += ms; clock.tick(beat - clock.now()); },
    frame() { const to = beat + 1000 / 60; clock.tick(to - clock.now()); beat = to; return S.tick(clock.now(), { draw: true, stepSec: 1 / 60 }); },
    middle: () => S.project(S.camera().target).y,
    say(type, [clientX, clientY]) { for (const fn of heard[type] || []) fn({ type, target: canvas, pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: clientX + 11, clientY: clientY + 104, button: 0, buttons: type === 'pointerup' ? 0 : 1, timeStamp: clock.now(), preventDefault() {}, stopPropagation() {} }); },
    top() { let y = Infinity; for (let i = 0; i < T.mesh.pn; i++) { const o = 12 * i, q = S.project([T.mesh.pverts[o], T.mesh.pverts[o + 1], T.mesh.pverts[o + 2]]); if (q && Math.abs(q.x - 210.5) < 61.5 && q.y < y) y = q.y; } return y; },
  });
}
const on = (more, act) => { const T = stage(more); try { return act(T); } finally { T.end(); } };

test('the stage puts a closed figure clear of the key from its first picture on, and leaves one alone that the key does not cover', () => {
  let went = 0;
  for (const sig of ['oooo', '*333', '*237', '2*', '*222', 'o33', 'oof', 'ff', 'o', '22222', '532', '*532', '3333', '632', 'ooo', 'xx', '*642']) {
    const free = on({}, (T) => { T.key = null; T.put(sig); T.frame(); T.frame(); return T.top(); });
    on({}, (T) => {
      T.put(sig); T.frame(); T.frame(); const top = T.top(), room = T.S.keyRoom();
      if (free < PANE.key[3] - 1) { went++; assert.ok(top > PANE.key[3] && top < PANE.key[3] + 30, `${sig}: from ${free.toFixed(0)} px to ${top.toFixed(0)}`); }
      else if (room.down === 0) assert.ok(Math.abs(top - free) < 0.01 && room.size === 1, `${sig}: ${free} and ${top}`);
      for (let i = 0; i < 40; i++) T.frame();
      assert.ok(Math.abs(T.top() - top) < 0.6, `${sig} stands where it stood in its first picture`);
    });
  }
  assert.equal(went, 9, 'of them would lie under it');
});

test('it is clear of the key as it is seen from its home, and a print that has its ink on another side gives the eye another one', () => {
  // (the Swirls and the Scrolls do, on 30 of 148 shapes: S.homeAt, with the lane that brings it. Until then a stage has the one home, and this one is told of another)
  const live = (S, eye) => { if (S.homeAt) S.homeAt(eye); else S.home = { zoom: 1, ...eye }; S.view = { ...S.view, zoom: 1, ...eye }; };
  let went = 0, stay = 0;
  for (const eye of [{ az: 2.1, el: 0.2 }, { az: 1.25, el: 1.1 }]) for (const sig of ['ff', 'o33', 'oooo', '*333', '532', 'oof']) {
    const free = on({}, (T) => { T.key = null; live(T.S, eye); T.put(sig); T.frame(); T.frame(); return T.top(); });
    on({}, (T) => {
      live(T.S, eye); T.put(sig); T.frame(); T.frame(); const top = T.top(), { down, size } = T.S.keyRoom(), at = `${sig} from ${eye.az}, ${eye.el}: ${free.toFixed(1)} px, then ${top.toFixed(1)}`;
      if (free < PANE.key[3] - 1) { went++; assert.ok(top > PANE.key[3] + 3 && top < PANE.key[3] + 13, at); } else if (free > PANE.key[3] + 1) { stay++; assert.ok(down === 0 && size === 1, `${at}, ${down} px lower`); }
    });
  }
  assert.ok(went > 2 && stay > 2, `${went} make room, and ${stay} have it`);
});

test('a figure in sight goes to its new room by and by as its key comes, or goes: under the scissors and out of them; and at once where the reader asks for less motion', () => {
  for (const calm of [false, true]) on({ calm }, (T) => {
    T.put('oooo'); T.frame(); T.frame();
    const at = T.top(), ways = [[null, 'goes'], [PANE.key, 'comes']];
    for (const [key, does] of ways) {
      T.key = key; T.tell();
      const tops = [T.top()]; for (let i = 0; i < 40; i++) { T.frame(); tops.push(T.top()); }
      const steps = tops.slice(1).map((y, i) => Math.abs(y - tops[i])), most = Math.max(...steps), all = Math.abs(tops.at(-1) - tops[0]);
      assert.ok(all > 15, `it ${does}: the figure goes ${all.toFixed(1)} px`);
      assert.ok(calm ? most > 0.99 * all : most < 0.12 * all, `it ${does}, ${calm ? 'less motion' : 'as a rule'}: ${most.toFixed(1)} px in one picture of ${all.toFixed(1)}`);
      assert.equal(steps.at(-1), 0, 'and it is there');
    }
    assert.ok(Math.abs(T.top() - at) < 0.01, 'the key back, it stands where it stood');
  });
});

test('and so where its pane becomes another one with that, as on a phone, whose page is laid out anew for the scissors: the pane is there at once, and the room goes by and by', () => {
  // (for a day the shape leapt by 22 to 38 px there, both ways: only in a pane that had stayed as it was did it go by and by. Found by a second reader, Thu 31 Dec 2026)
  on({}, (T) => {
    T.put('oooo'); for (let i = 0; i < 40; i++) T.frame();
    for (const [high, key] of [[361, null], [421, PANE.key]]) {
      const was = T.middle(), pane = (high - T.rect.height) / 2;
      T.rect.height = high; T.key = key; T.tell(); T.frame(); T.frame();
      const at = [T.middle()]; for (let i = 0; i < 40; i++) { T.frame(); at.push(T.middle()); }
      const all = Math.abs(at.at(-1) - was - pane), most = Math.max(...at.slice(1).map((y, i) => Math.abs(y - at[i])));
      assert.ok(Math.abs(at[0] - was - pane) < 2, `the pane's own ${pane} px, and not ${(at[0] - was).toFixed(1)}`);
      assert.ok(all > 15 && most < 0.12 * all, `then ${most.toFixed(1)} px in one picture of ${all.toFixed(1)}`);
    }
  });
});

test('a picture that comes late takes no more of that way with it than a tenth of a second has: with many cuts the scissors stand the page still for longer than all of it', () => {
  on({}, (T) => {
    T.put('oooo'); T.frame(); T.frame(); T.key = null; T.tell(); T.frame();
    const from = T.top(); T.late(600); T.frame(); const then = T.top(); for (let i = 0; i < 40; i++) T.frame();
    const all = Math.abs(T.top() - from); assert.ok(all > 15 && Math.abs(then - from) < 0.25 * all, `${Math.abs(then - from).toFixed(1)} px in the picture after 0.6 s, of ${all.toFixed(1)}`);
  });
});

test('the same surface in another figure, as Plain has one, goes to the room of that by and by; another surface stands in its own at once', () => {
  // (Plain has the bare figure, whose outline is not that of the shape that wears a print. On his phone ∗2225 leapt by 14 px as Plain was chosen, and back again with the next print: found by a second reader, Thu 31 Dec 2026)
  for (const isSame of [true, false]) on({}, (T) => {
    T.put('oooo'); for (let i = 0; i < 40; i++) T.frame();
    const was = T.middle(); T.put('3333', !isSame);
    const at = [was]; for (let i = 0; i < 40; i++) { T.frame(); at.push(T.middle()); }
    const all = Math.abs(at.at(-1) - was), most = Math.max(...at.slice(1).map((y, i) => Math.abs(y - at[i])));
    assert.equal(T.S.keyRoom().down, 0); assert.ok(all > 15, `the middle goes ${all.toFixed(1)} px`);
    assert.ok(isSame ? most < 0.12 * all : most > 0.9 * all, `${isSame ? 'the same surface' : 'another one'}: ${most.toFixed(1)} px in one picture of ${all.toFixed(1)}`);
  });
});

test('as the scissors go the room is found as the key is back and once the cuffs are in, and not in every picture between', () => {
  // (the mesh is another one in each of them, and by each the room was worked out, of some tens of thousands of points: 23 times in the third of a second after the scissors)
  on({}, (T) => {
    let asked = 0; const key = new Proxy([...PANE.key], { get: (a, i) => { if (i === '3') asked++; return a[i]; } });         // (where the key ends is read once in a picture, and more often as the room is worked out)
    T.put('oooo'); for (let i = 0; i < 6; i++) T.frame();
    T.key = null; T.tell(); T.S.setCuff(true, true); for (let i = 0; i < 40; i++) T.frame();
    T.key = key; T.tell(); T.S.setCuff(false); const all = []; for (let i = 0; i < 40; i++) { asked = 0; T.frame(); if (asked) all.push(asked); }
    assert.ok(all.length > 15 && all[0] > 1, `${all.length} pictures`); assert.ok(all.filter((n) => n > 1).length <= 2, `the room is worked out in ${all.filter((n) => n > 1).length} of ${all.length} pictures`);
    assert.ok(T.S.keyRoom().down > 15);
  });
});

test('another surface stands clear of the key at once, and a hand that turns the figure moves nothing of its room', () => {
  on({}, (T) => {
    T.put('3333'); T.frame(); T.frame(); T.put('oooo'); T.frame(); const first = T.top(); for (let i = 0; i < 40; i++) T.frame();
    assert.ok(first > PANE.key[3] && Math.abs(T.top() - first) < 0.6, `its first picture has it at ${first.toFixed(1)} px, and the last at ${T.top().toFixed(1)}`);
    const room = JSON.stringify(T.S.keyRoom()), q = T.S.camera().q.slice();
    T.say('pointerdown', [200, 250]); for (let i = 1; i <= 20; i++) { T.say('pointermove', [200 + 6 * i, 250 + 2 * i]); T.frame(); assert.equal(JSON.stringify(T.S.keyRoom()), room); }
    T.say('pointerup', [320, 290]); for (let i = 0; i < 60; i++) T.frame();
    assert.notDeepEqual(T.S.camera().q, q, 'the hand has turned it'); assert.equal(JSON.stringify(T.S.keyRoom()), room);
  });
});

/** The surface in its print, as Unfold has it: t of the way is still to go to the flat tile. isAnew: it is put up so, another surface than the one before. */
function opens(T, sig, isAnew = false) {
  const m = makeModel(parseSignature(sig)), shape = T.shape?.of === sig ? T.shape : Object.assign(sig === '**' ? printedUnfold(m, CELL) : shapeOf(m), { of: sig });
  T.shape = shape;
  if (isAnew) { T.S.setPose(posedAs(shape.id, [0, 0, 0], 1.1), DECO); T.S.frame([0, 0, 0], 1.1, true); }
  return (t) => { T.S.setTorusUnfold({ t, tile: 0, zoom: 1, off: [0, 0], cell: null, cellScale: 1, lit: 1, hand: null, shape }); };
}

test('how much of its size the key leaves a figure goes with its place as Unfold opens it, and is no way of the eye: no picture of that is smeared', () => {
  // (∗∗ and 2∗ are smaller for the key on his phone. Back at the figure at a stroke, from a place of the way, the eye was farther away than in the picture before, and the shutter was open for that: a picture that was 2 px larger all round)
  on({}, (T) => {
    T.key = [130, 8, 291, 84]; T.put('3333'); for (let i = 0; i < 6; i++) T.frame();          // (a larger key than his phone has, so that this one is smaller for it)
    const to = opens(T, '2*', true); to(1); for (let i = 0; i < 40; i++) T.frame();
    const { size } = T.S.keyRoom(); assert.ok(size < 0.99, `${size} of its size`);
    for (const t of [0.5, 1, 0.2, 0.9, 1]) { to(t); T.frame(); const { blurActive, travel } = T.S.blurInfo(); assert.deepEqual([blurActive, travel], [false, 0], `at ${t}`); assert.equal(T.S.keyRoom().size, size); }
    T.S.view = { ...T.S.view, az: 0.4 }; T.frame(); T.S.zoomBy(1.2); let smears = 0; for (let i = 0; i < 6; i++) { T.frame(); if (T.S.blurInfo().blurActive) smears++; }
    assert.ok(smears > 0, 'and an eye that goes nearer is exposed as ever');
  });
});

test('a surface that is put up while Unfold is open has no room of the one before: all of the pane, until it shuts', () => {
  on({}, (T) => {
    T.put('oooo'); for (let i = 0; i < 6; i++) T.frame();
    assert.ok(T.S.keyRoom().down > 15);
    const to = opens(T, '**', true); to(0.4); for (let i = 0; i < 4; i++) T.frame();
    assert.deepEqual(T.S.keyRoom(), { ...ALL_ROOM }, 'the strip has no closed mesh there');
    to(1); for (let i = 0; i < 40; i++) T.frame();
    assert.ok(T.S.keyRoom().down > 5 || T.S.keyRoom().size < 1, 'and shut it makes room for the key');
  });
});

test('as Zip it up goes over a figure that stays where it stood, though the press takes its print off and the bare one has another outline; and what is put up under the patch has its own room as that is shut', () => {
  // (in one picture oo went 27 px down on his phone, and ∗∗ as much up; six more of 147 shapes went by less, and ∗∗ by 15 px on the laptop: found by the reader of the joined tree, Thu 31 Dec 2026, before it was live)
  for (const [shut, words] of [['oooo', 'the same surface'], ['o33', 'another']]) on({}, (T) => {
    T.put('oooo'); for (let i = 0; i < 6; i++) T.frame();
    const room = T.S.keyRoom(); assert.ok(room.down > 15);
    T.isZipped = true; T.put('3333'); for (let i = 0; i < 6; i++) { T.frame(); assert.deepEqual(T.S.keyRoom(), room, 'under the patch'); }
    if (shut !== 'oooo') { T.put(shut); T.frame(); }
    T.isZipped = false; T.put(shut); T.frame(); const at = T.middle(), then = T.S.keyRoom();
    assert.ok(shut === 'oooo' ? then.down === room.down : then.down !== room.down && then.down > 0, `${words}: ${then.down} px down, for ${room.down}`);
    for (let i = 0; i < 40; i++) T.frame();
    assert.ok(Math.abs(T.middle() - at) < 0.01, `${words} is there in its first picture`);
  });
});
