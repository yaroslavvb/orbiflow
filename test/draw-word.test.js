// A drawing as a word of the address (src/draw-word.js). DESIGN_PRINCIPLES.md, 5: "Every piece of state is in the address, so a link reopens what he saw." Until Sun 27 Dec 2026 a link of a drawing opened the reader's own, or the one that
// a surface comes with. Here: that whatever a hand can draw comes back, on a surface of each kind, within a part of its width; that what Solve has closed is closed; that the word is short, is the same again, and may be cut off.
import test from 'node:test';
import assert from 'node:assert/strict';
import { drawnWord, drawnFrom, WORD_MOST } from '../src/draw-word.js';
import { createDrawing, makeElement, makeStroke, packDrawing, unpackDrawing, foldItem, unfolded, thinLine } from '../src/draw-model.js';
import { angleTo, dist, distToStretch, fixPoint, someDir, step, turned } from '../src/draw-geom.js';
import { closeWheel, solveCannon, wheelSeam } from '../src/draw-motion.js';
import { lay, rnd, SURFACES } from './_draw-helpers.js';

const packed = (kind, ...items) => packDrawing(Object.assign(createDrawing(), { items }), kind);
const through = (kind, word) => unpackDrawing(drawnFrom(word, kind), kind);
/** Places all over a surface of each kind, near and far. */
const PLACES = { H: [[0, 0], [0.4, -0.7], [6, 3], [-80, 41]], E: [[0, 0], [3.21, -1.7], [-412.5, 77.7]], S: [[0, 0, 1], [0.6, 0, -0.8], [-1, 0, 0], [1, 1e-4, 0]] };
const at = (kind, p) => fixPoint(kind, [p[0], p[1], p[2] ?? 1]);
/** A line as a hand draws it from P: `n` places some px apart, at `scale` px to a length of the surface, and thinned as a finished one is. */
function handLine(kind, P, n, scale, u, style) {
  let a = 6 * u(), x = 0, y = 0;
  const pts = [];
  for (let i = 0; i < n; i++) { const d = Math.hypot(x, y), t = Math.atan2(y, x); pts.push(...step(kind, P, turned(kind, P, someDir(kind, P), t), d / scale)); a += 0.5 * (u() - 0.5); x += 5 * Math.cos(a) + 0.6 * (u() - 0.5); y += 5 * Math.sin(a) + 0.6 * (u() - 0.5); }
  return makeStroke(kind, thinLine(kind, pts, 0.35 / scale), style);
}
/** How far the points of `a` lie from the line `b`, at the most. */
function apart(kind, a, b) {
  let far = 0;
  for (let i = 0; i < a.length; i += 3) { let d = dist(kind, a.slice(i, i + 3), b.slice(0, 3)); for (let j = 3; j < b.length; j += 3) d = Math.min(d, distToStretch(kind, a.slice(i, i + 3), b.slice(j - 3, j), b.slice(j, j + 3))); far = Math.max(far, d); }
  return far;
}

test('a line of any pen comes back within a twelfth of its width, on every kind of surface, near its middle and far out, with its ink, its strength and its beads', () => {
  const u = rnd(5);
  let letters = 0, lines = 0;
  for (const kind of ['H', 'E', 'S']) for (const place of PLACES[kind]) for (const px of [1, 3, 6, 20, 40]) for (const [ink, a, beads, speed] of [['c0', 1, 0, 1], ['c7', 0.55, 3, -2], ['#f2b134', 0.1, 8, 1.25], ['#00000a', 0.95, 0, 1]]) {
    const scale = 300, st = handLine(kind, at(kind, place), 70, scale, u, { ink, w: px / scale, a, beads, speed }), word = drawnWord(packed(kind, st)), [back] = through(kind, word).items, says = `${kind} ${place}, ${px} px, ${ink}`;
    assert.deepEqual([back.type, back.ink, back.a, back.beads, beads ? back.speed : speed], ['stroke', ink, a, beads, speed], says);
    assert.ok(Math.abs(back.w / st.w - 1) < 0.008, `${says}: ${back.w} for ${st.w}`);
    const off = Math.max(apart(kind, st.raw, back.raw), apart(kind, back.raw, st.raw)) / st.w;
    assert.ok(off <= 1 / 12 + 1e-9, `${says}: off by ${off.toFixed(3)} of its width`);
    if (px === 6 && ink === 'c0') { letters += word.length; lines++; }
  }
  assert.ok(letters / lines < 150, `${letters / lines} letters for a line of 350 px`);
  // (and a dot is one)
  for (const kind of ['H', 'E', 'S']) { const [dot] = through(kind, drawnWord(packed(kind, makeStroke(kind, at(kind, PLACES[kind][1]), { ink: 'c3', w: 0.02 })))).items; assert.equal(dot.raw.length, 3); assert.ok(dist(kind, dot.raw, at(kind, PLACES[kind][1])) < 0.002); }
});

test('a wheel, a cannon and a pulse come back where they stood, heading as they did, with their counts, their pace and their size', () => {
  const u = rnd(11), near = (a, b, by, says) => assert.ok(Math.abs(a / b - 1) < by, `${says}: ${a} for ${b}`);
  for (const kind of ['H', 'E', 'S']) for (const place of PLACES[kind]) for (const size of [0.004, 0.1, 0.9]) for (const [type, more] of [
    ['wheel', { r: size, n: 5, speed: 1 }], ['wheel', { r: size, n: 12, speed: -2.75 }], ['wheel', { r: size, n: 7, speed: 3 / 7 }], ['wheel', { r: size, n: 1, speed: 0 }],
    ['cannon', { r: size / 9, n: 2, speed: 7.123456789 * size, life: 1 }], ['cannon', { r: size / 9, n: 11, speed: size, life: 2 + 1 / 11 + 1 / 6 }], ['pulse', { n: 6, speed: size, life: 1 }], ['pulse', { n: 1, speed: 2 * size, life: 3.4 }],
  ]) {
    const P = at(kind, place), D = turned(kind, P, someDir(kind, P), 6.28 * u()), it = makeElement(kind, type, P, D, { ink: 'c2', w: size / 12, a: 0.8, ...more }), says = `${kind} ${place}, a ${type} of ${size}`;
    const [back] = through(kind, drawnWord(packed(kind, it))).items, fine = type === 'cannon' ? 1e-8 : 1 / 300;
    assert.deepEqual([back.type, back.ink, back.a, back.n, back.phase], [type, 'c2', 0.8, it.n, 0], says);
    assert.ok(dist(kind, back.at, it.at) < fine * Math.max(size, type === 'cannon' ? 1 : 0) * (1 + Math.hypot(...place)), `${says}: ${dist(kind, back.at, it.at)} off its place`);
    assert.ok(Math.abs(angleTo(kind, it.at, it.aim, back.aim)) < (type === 'cannon' ? 1e-7 : 1e-3), `${says}: its heading`);
    if (type !== 'pulse') near(back.r, it.r, 1e-3, says);
    if (type === 'wheel') assert.ok(Math.abs(back.speed - it.speed) < 1e-12, `${says}: ${back.speed}`); else { near(back.speed, it.speed, type === 'cannon' ? 1e-8 : 1e-3, says); near(back.life, it.life, type === 'cannon' ? 1e-8 : 1e-3, says); }
  }
});

test('what Solve has closed is closed in the page that a link opens: a wheel\'s spokes come onto its spokes, and a cannon\'s ball onto its cannon, on every kind of surface, in a loop and without', () => {
  const u = rnd(3);
  let closed = 0;
  for (const [sig, text] of [...SURFACES.map((sig) => [sig, '']), ['*432', 't6.r3.r3.r3'], ['*442', 't2.1.0.0'], ['433', 't3.0.1'], ['*237', 't2.1.1.1'], ['o', 't2.1.0']]) {
    const { set, locate } = lay(sig, text), { kind } = set;
    for (let i = 0; i < 6; i++) {
      const P = step(kind, set.q, turned(kind, set.q, someDir(kind, set.q), 6.28 * u()), 0.4 * set.room * u()), cannon = makeElement(kind, 'cannon', P, turned(kind, P, someDir(kind, P), 6.28 * u()), { r: 0.05 * set.room, n: 1 + (i % 4), speed: (1 + 4 * u()) * set.room, life: 1 });
      const solved = solveCannon(set, locate, foldItem(cannon, set, locate), 6);
      if (!solved.ok) continue;
      const it = { ...cannon, ...unfolded(kind, solved.el), id: 'c' };
      if (!foldItem(it, set, locate).closed) continue;
      const [back] = through(kind, drawnWord(packed(kind, it))).items;
      assert.ok(foldItem(back, set, locate).closed, `${sig} ${text}: a cannon that flies ${it.speed} for ${it.life} periods`);
      closed++;
    }
    const wheel = closeWheel(makeElement(kind, 'wheel', set.q, null, { r: 0.2, n: 7, speed: 1.3 }));
    assert.equal(Math.abs(wheelSeam(through(kind, drawnWord(packed(kind, wheel))).items[0])) < 1e-9, true, sig);
  }
  assert.ok(closed > 60, `${closed} cannons`);
});

test('a page that a link has opened tells the same word again, and only what is drawn after that is new in it', () => {
  const u = rnd(8);
  for (const kind of ['H', 'E', 'S']) {
    const P = at(kind, PLACES[kind][1]), its = [handLine(kind, P, 40, 300, u, { w: 0.02 }), makeElement(kind, 'wheel', P, null, { r: 0.1 }), makeElement(kind, 'cannon', P, null, { speed: 0.7 }), makeElement(kind, 'pulse', P, null, { ink: '#ffffff' })];
    const word = drawnWord(packed(kind, ...its)), dr = through(kind, word);
    assert.equal(drawnWord(packDrawing(dr, kind)), word, kind);
    // (kept in the store and read there too)
    assert.equal(drawnWord(packDrawing(unpackDrawing(JSON.parse(JSON.stringify(packed(kind, ...its))), kind), kind)), word, `${kind}, from the store`);
    dr.items = [...dr.items, handLine(kind, P, 30, 300, u, { w: 0.02 })];
    const more = drawnWord(packDrawing(dr, kind));
    assert.ok(more.startsWith(word.slice(0, -1)) && more.length > word.length, kind);
    // two things on one spot are two, each with a name of its own
    assert.equal(new Set(through(kind, drawnWord(packed(kind, its[1], its[1]))).items.map((x) => x.id)).size, 2);
  }
  assert.equal(through('H', drawnWord(packed('H'))).items.length, 0, 'what he cleared is empty');
});

test('however much is drawn the word stays short: a long drawing is told more coarsely, and of one that is too long still the last things are in it', () => {
  const u = rnd(21), P = at('H', [0.3, 0.2]), lines = Array.from({ length: 90 }, () => handLine('H', step('H', P, turned('H', P, someDir('H', P), 6.28 * u()), 0.5 * u()), 20 + Math.floor(90 * u()), 400, u, { ink: 'c' + Math.floor(8 * u()), w: 6 / 400 }));
  let coarser = 0, was = 0;
  for (const n of [1, 5, 10, 15, 20, 25, 30, 60, 90]) {
    const word = drawnWord(packed('H', ...lines.slice(0, n))), back = through('H', word).items, own = lines.slice(n - back.length, n);
    assert.ok(word.length <= WORD_MOST, `${n} lines: ${word.length} letters`); assert.match(word, /^[A-Za-z0-9_-]*[A-Za-z0-9]$/);
    assert.deepEqual(back.map((x) => x.ink), own.map((x) => x.ink), `${n} lines: the last ${back.length}, in their order`);
    assert.ok(back.length === n || (back.length >= 20 && word.length > WORD_MOST - 60), `${n} lines: ${back.length} of them in ${word.length} letters`);
    const off = Math.max(...back.map((x, i) => apart('H', own[i].raw, x.raw) / own[i].w));
    assert.ok(off <= 1 / 3 + 1e-9, `${n} lines: off by ${off.toFixed(2)} of a width`); if (off > 1 / 12) coarser++;
    assert.ok(back.length >= Math.min(was, 20)); was = back.length;
    assert.equal(drawnWord(packDrawing(through('H', word), 'H')), word, `${n} lines: and the same again`);
  }
  assert.ok(coarser > 2);
  // one endless scribble does not empty the link of the rest, and where there is nothing else the link has no word of a drawing, and is no link to an empty one
  const endless = handLine('H', P, 9000, 400, u, { w: 6 / 400 });
  assert.deepEqual(through('H', drawnWord(packed('H', lines[0], lines[1], endless))).items.map((x) => x.ink), [lines[0].ink, lines[1].ink]);
  assert.equal(drawnWord(packed('H', endless)), '');
});

test('a word that was cut off on its way opens with what stands whole in it, and one that is none of ours opens nothing and throws nothing', () => {
  const u = rnd(2), P = at('E', [1, 1]), its = [handLine('E', P, 30, 300, u, { ink: 'c1', w: 0.02 }), makeElement('E', 'wheel', P, null, { ink: 'c2' }), handLine('E', P, 30, 300, u, { ink: 'c3', w: 0.02 })], word = drawnWord(packed('E', ...its)), seen = new Set();
  for (let n = 1; n <= word.length; n++) {
    const back = through('E', word.slice(0, n));
    assert.deepEqual(back.items.map((x) => x.ink), ['c1', 'c2', 'c3'].slice(0, back.items.length), `${n} letters of ${word.length}`);
    seen.add(back.items.length);
  }
  assert.deepEqual([...seen], [0, 1, 2, 3]);
  // (and one letter of it that was changed ends it there. A thing that is none of ours is taken for one in a sixtieth of the cases at the most: it has the right letter at its end by chance)
  const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', own = its.map((_, k) => drawnWord(packed('E', ...its.slice(0, k + 1))).slice(0, -1));
  let changed = 0, wrong = 0;
  for (let i = 1; i < word.length - 1; i++) for (const c of [LETTERS[(LETTERS.indexOf(word[i]) + 1) % 64], word[i].toLowerCase(), 'A', '_']) {
    if (c === word[i]) continue;
    const { items } = through('E', word.slice(0, i) + c + word.slice(i + 1)), whole = own.filter((w) => w.length <= i).length;
    assert.deepEqual(items.slice(0, whole).map((x) => x.ink), ['c1', 'c2', 'c3'].slice(0, whole), `letter ${i} is ${c}`);
    changed++; if (items.length !== whole) wrong++;
  }
  assert.ok(changed > 400 && wrong <= changed / 60, `${wrong} of ${changed}`);
  for (const none of ['', null, undefined, '2abc', 'A', ' 1', '{}']) assert.equal(through('E', none), null, String(none));
  const SIGNS = LETTERS + '%.';
  for (let i = 0; i < 3000; i++) for (const kind of ['H', 'E', 'S']) {
    const lot = '1' + Array.from({ length: Math.floor(120 * u()) }, () => (i % 9 ? SIGNS[Math.floor((i % 2 ? 66 : 64) * u())] : 'A')).join('');
    for (const it of through(kind, lot).items) { const nums = it.type === 'stroke' ? [...it.raw, it.w] : [...it.at, ...it.aim, it.speed, it.w]; assert.ok(nums.every(Number.isFinite), lot); }
  }
});
