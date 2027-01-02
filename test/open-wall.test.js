// How far what Unfold has laid open may be thrown (src/open-wall.js), under every kind of hand: what is held stays under the hand wherever that takes it, and what is thrown, slid on a trackpad or let go of comes to rest in
// sight. (Until Fri 25 Dec 2026 a wall held the hand too, and each of these had a way in which it went wrong. A reader who tried to break it found them: read each test's own words)
// And since Mon 28 Dec 2026 nothing is held while more than half of it is in the pane: a small tile stopped with nearly all of it there, and that is felt as a hand that is stuck.
// So it is on the plane and on the hyperbolic plane. A ball has no wall since Sun 27 Dec 2026, and turns as the Pattern's globe does: open-ball.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { apart, clock, drag, notches, openSheet, swipe, twoFingers } from './_open-hand-helpers.js';
import { PLANES, apply, mul } from '../src/three-planes.js';
import { LANDS } from '../src/printed-unfold.js';
import { SIGHT } from '../src/open-wall.js';
import { geometry, cloneState } from '../src/tree.js';
import { makeModel, parseSignature, restand } from '../src/model.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { tcSigOf } from '../src/fluid-domain.js';

const KAPPA = { H: 1, E: 0, S: -1 }, turned = (a, [x, y] = [1, 0]) => [Math.cos(a) * x - Math.sin(a) * y, Math.sin(a) * x + Math.cos(a) * y];
/** One surface of each kind that opens, and those that a fault was found on: on the sides of ∗442, 4∗2, ∗632, 3∗3 and 2∗3 lies the pane's middle, and 23∞, 237∞ and ∗22∞ have needles without an end. */
const BENT = ['3333', '*237', 'ooo', 'oo', '2223', '23i', '237i', '*642', '*22222', 'o3', '333333', '4*3'], FLAT = ['442', '*442', '4*2', '*632', '3*3', '632', '333', '2222', 'o', '**', '22*', '*x', '22x'], ROUND = ['532', '*532', '33', '22', '2*3', 'x', '3*2'];
const ALL = [...BENT, ...FLAT, ...ROUND], WALLED = [...BENT, ...FLAT], chartsOf = (sig) => (BENT.includes(sig) || KAPPA[makeModel(parseSignature(sig)).kind] > 0 ? ['disc', 'klein'] : [null]);
const middleOf = (S) => S.picture().mid, far = (S) => (S.print.hand ? PLANES[KAPPA[S.m.kind]].dist([0, 0, 1], PLANES[KAPPA[S.m.kind]].unit([S.print.hand.by[2], S.print.hand.by[5], S.print.hand.by[8]])) : 0);
/** Every picture from here on: how far the tile's middle goes in it, px. */
function watched(S) {
  const { frames } = S, steps = []; let last = S.at([0, 0, 1]);
  S.frames = (n = 1, each) => { let more; for (let i = 0; i < n; i++) { more = frames(1, each); const now = S.at([0, 0, 1]); steps.push(apart(now, last)); last = now; } return more; };
  return steps;
}
/** The frames until nothing moves any more, at most so many. */
const rests = (S, most = 400) => { let n = 0; do { S.frames(); n++; } while (S.disc.moving() && n < most); return n; };

/**
 * How far out of sight the nearest place of what lies open is, px: told here from the places themselves, by where the page shows them. Of the tile and of the copies at rest, along the sides of the triangles that they are
 * drawn of. In sight is so much of half the pane's shorter side about its middle as open-wall.js says (SIGHT); along the plane's longer side, as near to its ends; and about the middle of a disc that stands
 * aside, or is smaller, or else anywhere in the pane that is not by its rim.
 */
const sampled = new WeakMap(), HAIR = 0.03;
function outOfSight(S) {
  const { shape, tile } = S.told, kappa = KAPPA[S.m.kind], plane = PLANES[kappa], { uv, tri } = shape.flat, { size: [W, H], corner: [left, top], openW } = S.pane, { r, mid } = S.picture();
  if (!sampled.has(shape.copies)) {
    const at = (i) => (kappa ? plane.lift(uv[2 * i], uv[2 * i + 1]) : [uv[2 * i], uv[2 * i + 1], 1]), every = Math.max(1, Math.floor(tri.length / 480)), parts = tri.length < 60 ? 24 : 8, all = [];
    for (let t = 0; t < tri.length; t += 3 * every) for (let j = 0; j < 3; j++) for (let q = 0; q < parts; q++) { const a = at(tri[t + j]), b = at(tri[t + ((j + 1) % 3)]); all.push(plane.unit(a.map((v, i) => v + (q / parts) * (b[i] - v)))); }
    sampled.set(shape.copies, all.filter((p) => p.every(Number.isFinite)));
  }
  const some = sampled.get(shape.copies), few = some.filter((_, i) => i % Math.max(1, Math.floor(some.length / 150)) === 0), out = shape.copies.landed(kappa ? Math.min(1, tile / LANDS[kappa]) : tile);
  const high = H * 0.92, half = Math.min(openW, high) / 2, x = left + openW / 2, y = top + high / 2, near = (SIGHT[kappa] + HAIR) * half, off = kappa ? Math.hypot(mid[0] - x, mid[1] - y) : 0, small = r < 1.1 * half;
  const beyond = ([u, v]) => {
    if (!kappa) return Math.max(0, Math.abs(u - x) - (openW / 2 - half + near), Math.abs(v - y) - (high / 2 - half + near));
    const own = Math.hypot(u - mid[0], v - mid[1]);
    if (off < 0.1 * half) return Math.max(0, small ? own - Math.min(near, (0.6 + HAIR) * r) - off : Math.hypot(u - x, v - y) - near - off);
    return Math.max(0, own - (small ? 0.78 : 0.93) * r, Math.abs(u - x) - openW / 2, Math.abs(v - y) - high / 2);
  };
  let least = Infinity;
  for (let i = 0; i < out && least > 0; i++) { const g = shape.copies.at(i, 1); for (const p of i ? few : some) {
    const xy = S.at(apply(g, p));
    if (xy.every(Number.isFinite)) least = Math.min(least, beyond(xy));
  } }
  return least;
}

/**
 * How much of all that lies open is in the pane, by the px that it has there: { share: of all the px that it has, px }. By a grid on each of the triangles that it is drawn of, or of many copies on some of them.
 * What is not in sight by its nearest place (outOfSight) is so by this: some of it is, up to half, and at the least a sixth. A small tile goes out of the pane as far as that, and no farther.
 */
function inPane(S) {
  const { shape, tile } = S.told, kappa = KAPPA[S.m.kind], plane = PLANES[kappa], { uv, tri } = shape.flat, { size: [, H], corner: [left, top], openW } = S.pane, count = shape.copies.landed(kappa ? Math.min(1, tile / LANDS[kappa]) : tile), picture = S.picture();
  const corners = Array.from({ length: uv.length / 2 }, (_, i) => (kappa ? plane.lift(uv[2 * i], uv[2 * i + 1]) : [uv[2 * i], uv[2 * i + 1], 1])), hop = 3 * Math.max(1, Math.floor(tri.length / 3 / (count > 40 ? 24 : count > 8 ? 60 : 400)));
  let all = 0, inside = 0;
  for (let i = 0; i < count; i++) { const g = shape.copies.at(i, 1); for (let t = 0; t < tri.length; t += hop) {
    const [a, b, c] = [0, 1, 2].map((j) => picture.at(apply(g, corners[tri[t + j]]))), [e, f] = [b, c].map((p) => [p[0] - a[0], p[1] - a[1]]), px = Math.abs(e[0] * f[1] - e[1] * f[0]) / 2, n = px > 4000 ? 12 : 2; let hit = 0;
    if (!(px >= 0)) continue;
    for (let k = 0; k < n * n; k++) { let [u, v] = [((k % n) + 0.5) / n, (Math.floor(k / n) + 0.5) / n]; if (u + v > 1) [u, v] = [1 - u, 1 - v]; const x = a[0] + u * e[0] + v * f[0] - left, y = a[1] + u * e[1] + v * f[1] - top; if (x > 0 && x < openW && y > 0 && y < 0.92 * H) hit++; }
    all += px; inside += (px * hit) / (n * n);
  } }
  return { share: inside / all, px: (inside * hop) / 3 };
}
/** px that it is out of sight by the one measure, and none where it is in sight by the other. */
const lost = (S) => (inPane(S).share > 1 / 6 ? 0 : outOfSight(S));

test('nothing is held while more than half of it is in the pane, on the plane and in both discs, of one tile and among its copies', () => {
  // (∗237 on his laptop stopped after 462 px of a slide with 98 % of it there, ∗642 with 91 %, and on the plane, which knew both sides of the pane, ∗632 with 78 % and 3∗3 with 81. Among its copies 22222222 stopped with more of it in the pane
  // than at first. Two fingers slide on a trackpad six panes far, on his laptop beside the panel, on his iPad and on a phone)
  const SIZES = [[[1717, 908], 1357], [[1376, 838], 1376], [[432, 438], 432]], left = [];
  for (const [n, sig] of [...WALLED, '*2223', '334', '2*32', '22222222', 'oo2', '237', '2*22', 'xx', '2*i', 'ix'].entries()) for (const [c, chart] of chartsOf(sig).entries()) for (const [j, tile] of [0, 0.22, 0.5, 0.76].entries()) {
    if ((n + c + j) % 2) continue;
    const [size, openW] = SIZES[(n + j) % 3], S = openSheet(sig, { tile, chart, size, openW, corner: [0, 0] }), first = inPane(S).px, [x, y] = turned(S.disc.euclidSubtype === 'frieze' ? n * Math.PI : 0.4 + n + 2.1 * j, [0.25 * openW, 0]);
    clock.now += 400; swipe(S, 24, -x, -y, middleOf(S)); rests(S);
    if (S.parts.stage.sheetSeen().wall.room(200 * x, 200 * y) < 30) left.push([inPane(S).px / first, `${sig}${chart ? ` in ${chart}` : ''} at ${tile}, ${size.join(' × ')}`, KAPPA[S.m.kind] > 0 ? Math.acosh(S.told.hand.by[8]) : 0]);
  }
  // (Klein's disc is full of the copies of ooo by then, whichever way they have gone: it is held there once it is five units and more from where it was, with nearly all of the pane covered in some of the ways)
  left.sort((a, b) => b[0] - a[0]); const early = left.find(([share, , gone]) => share >= 0.6 && !(gone > 4));
  assert.ok(!early, early && `${early[1]}: it is held with ${(100 * early[0]).toFixed(0)} % of it in the pane`);
  assert.ok(left.length > 80, `${left.length} came to the end of the room that they have`);
});

test('and what is slid away among its copies leaves a good part of them in the pane, in both discs: it is held before nearly all of it has gone', () => {
  // (the first draft of the rule above had the picture go seven units from the tile, on its way too, and of a disc that had been full of copies a tenth was left, by its rim, in the middle one of such slides; before it was three fifths. A hand
  // that throws it sees the pattern go out. And in Klein's disc a large tile was reckoned for a quarter of what is there: ooo was held with more of it in the pane than at first)
  const SIZES = [[[1717, 908], 1357], [[1376, 838], 1376], [[432, 438], 432]], left = [];
  for (const [n, sig] of ['3333', '*642', '22222222', '334', 'oo2', '2223', 'o3', '*22222', '333333', '23i', 'oo', '4*3'].entries()) for (const [c, chart] of ['disc', 'klein'].entries()) {
    const [size, openW] = SIZES[(n + c) % 3], S = openSheet(sig, { tile: 0.77, chart, size, openW, corner: [0, 0] }), first = inPane(S).px, [x, y] = turned(1.1 + 1.9 * n + c, [0.25 * openW, 0]);
    clock.now += 400; swipe(S, 24, -x, -y, middleOf(S)); rests(S); left.push([inPane(S).px / first, `${sig} in ${chart}, ${size.join(' × ')}`]);
  }
  left.sort((a, b) => a[0] - b[0]); const middle = left[left.length >> 1][0];
  assert.ok(middle > 0.3 && left[0][0] > 0.05, `the middle one leaves ${(100 * middle).toFixed(0)} % of it in the pane, and ${left[0][1]} ${(100 * left[0][0]).toFixed(0)} %`);
});

test('a finger has the picture under it whichever way it goes, on every kind of surface: none is held back, and none leaps', () => {
  // (the wall had the pane's middle on the tile. On ∗442, 4∗2, ∗632, 3∗3 and 2∗3 that lies on a side of it from the start: a stroke of 160 px one way moved the picture by 2)
  for (const sig of ALL) for (const chart of chartsOf(sig)) for (const tile of [0, 0.4]) {
    const S = openSheet(sig, { tile, chart }), kappa = KAPPA[S.m.kind], open = openSheet(sig, { tile, chart, fenced: false }), says = `${sig}${chart === 'klein' ? ' in klein' : ''} at ${tile}`;
    // (eight ways, and on the hyperbolic plane, where a sheet takes the longest, four of them at the tile and the others among the copies)
    for (let k = tile && kappa > 0 ? 1 : 0; k < 8; k += kappa > 0 ? 2 : 1) {
      const [A, off] = [middleOf(S), turned((k * Math.PI) / 4 + 0.05, [190, 0])], B = [A[0] + off[0], A[1] + off[1]], held = S.under(A), free = open.under(A), steps = watched(S), was = watched(open);
      const lift = drag(S, A, B, { moves: 14, stay: 24 }); drag(open, A, B, { moves: 14, stay: 24 })();
      assert.ok(apart(S.at(held), B) < Math.max(0.01, apart(open.at(free), B) + 1e-6), `${says}, way ${k}: what it held is ${apart(S.at(held), B).toFixed(1)} px from it`);
      assert.ok(Math.max(...steps) <= Math.max(...was) + 1e-6, `${says}, way ${k}: it goes ${Math.max(...steps).toFixed(0)} px in one picture`);
      lift(); S.frames(60); for (const Q of [S, open]) { Q.parts.openHand.comeBack(); Q.frames(60); }
      assert.ok(!S.print.hand && kappa === KAPPA[S.m.kind], `${says}: it is home`);
    }
  }
});

test('two fingers that draw it back at the side of the pane keep what is between them, and its lift moves nothing far', () => {
  // (the disc stands aside of the pane's middle then, and that had no place of it any more: the picture went to the disc's rim, by up to 360 px and 180 in one picture)
  for (const sig of ['3333', '*237', 'ooo', 'oo', '2223', '23i', '*642', '442', 'o', '*632']) for (const tile of [0, 0.25, 0.6, 0.9]) for (const [x, wide, to] of [[380, 170, 85], [-420, 170, 75], [260, 170, 75]]) {
    const size = [1376, 836], S = openSheet(sig, { tile, size, corner: [0, 0] }), C = [688 + x, 400], says = `${sig} at ${tile}, ${x} px beside the middle`;
    let held = S.under(C); if (!held.every(Number.isFinite)) held = null;
    const lift = twoFingers(S, [[C[0] - wide, C[1]], [C[0] + wide, C[1]]], [[C[0] - to, C[1]], [C[0] + to, C[1]]]);
    assert.ok(S.page.view.patZoom < 0.6 && (!held || apart(S.at(held), C) < 0.05), `${says}: ${held && apart(S.at(held), C).toFixed(1)} px from them`);
    const stood = S.at([0, 0, 1]); lift(); S.frames(80);
    // (the tile was in the disc's middle, and is there still: from there it has nowhere to come in to. That of ∗237 lies in a disc six times as large as the pane, and goes with the fingers)
    assert.ok(apart(S.at([0, 0, 1]), stood) < (sig === '*237' ? 30 : 2) && !S.disc.moving() && outOfSight(S) < 8, `${says}: let go of, it goes ${apart(S.at([0, 0, 1]), stood).toFixed(0)} px, ${outOfSight(S).toFixed(0)} out of sight`);
  }
});

test('a finger that comes to the rim of the disc and stays there has the picture still', () => {
  // (the picture was brought in again at each step, and by the rim a px of the finger is many units: with that it whirled, by up to 176 px a picture while the finger stood)
  for (const sig of BENT) for (const chart of ['disc', 'klein']) for (const [i, tile] of [0, 0.2, 0.6].entries()) for (let k = i % 2; k < 6; k += 2) {
    const S = openSheet(sig, { tile, chart, size: [1000, 1000] }), { mid, r } = S.picture(), a = (k * Math.PI) / 3 + 0.07, on = (s) => [mid[0] + s * r * Math.cos(a), mid[1] + s * r * Math.sin(a)], says = `${sig} in ${chart} at ${tile}, way ${k}`;
    if (r > 480) continue;
    // (as with no wall, picture by picture: the place under the finger comes to it, a little slower than that goes, and the tile with it)
    const open = openSheet(sig, { tile, chart, size: [1000, 1000], fenced: false }), held = S.under(on(0.72)), steps = watched(S), free = watched(open), off = (Q) => apart(Q.at(held), on(0.985));
    for (const Q of [S, open]) { drag(Q, on(0.72), on(0.985), { moves: 14, stay: 0 }); Q.frames(30); }
    steps.forEach((v, i) => assert.ok(Math.abs(v - free[i]) < 1e-3, `${says}: in picture ${i + 1} it goes ${v.toFixed(0)} px, and with no wall ${free[i].toFixed(0)}`));
    // (into a cusp the Pattern itself goes so far and no farther)
    assert.ok(off(S) < Math.max(1.5, off(open) + 1e-3) && steps.at(-1) < 0.05, `${says}: what it held is ${off(S).toFixed(1)} px from it`);
  }
});

test('what is thrown, slid on a trackpad or let go of out of sight comes to rest in sight, on every kind of surface but a ball and all along the way', () => {
  // (one swipe at an ordinary pace, whose run goes 600 px on, had left nothing in the pane; and two strong ones nothing of the disc)
  const HANDS = {
    throw: (S, m, w) => { const [x, y] = turned(w, [90, 0]); for (let i = 0; i < 3; i++) { drag(S, [m[0] - x, m[1] - y], [m[0] + x, m[1] + y], { moves: 5, stay: 0 })(); S.frames(10); } },
    swipe: (S, m, w) => { clock.now += 400; swipe(S, 40, ...turned(w, [30, 0]), [m[0] + 30, m[1] - 20]); },
    'let go of far out': (S, m, w) => { const [x, y] = turned(w, [330, 0]); for (let i = 0; i < 2; i++) { drag(S, [m[0] - x, m[1] - y], [m[0] + x, m[1] + y], { moves: 20, stay: 6 })(); S.frames(4); } },
  };
  let met = 0;
  for (const [n, sig] of [...WALLED, '22i', '*22i', 'ii', '22*'].entries()) for (const chart of chartsOf(sig)) for (const [j, tile] of [0, 0.3, 0.6].entries()) for (const [i, [name, hand]] of Object.entries(HANDS).entries()) {
    const size = [[1200, 800], [420, 700]][(n + i) % 2], S = openSheet(sig, { tile, chart, size, openW: j === 1 && size[0] > 1000 ? 860 : size[0] }), says = `${sig}${chart === 'klein' ? ' in klein' : ''} at ${tile}, ${name}`;
    hand(S, middleOf(S), S.disc.euclidSubtype === 'frieze' ? (n % 2) * Math.PI : 0.7 * n + 2.1 * i + 0.4 * j);
    const more = rests(S), out = lost(S);
    if (S.parts.stage.sheetSeen().wall?.room(200, 0) < 200 || S.parts.stage.sheetSeen().wall?.room(-200, 0) < 200) met++;
    // (what has room for all of three throws goes on for three seconds, as the Pattern does)
    assert.ok(out < 25 && more < 230, `${says}: ${out.toFixed(0)} px out of sight with ${(100 * inPane(S).share).toFixed(0)} % in the pane, and still after ${more} pictures`);
    assert.ok(S.print.hand.by.every(Number.isFinite) && S.parts.stage.sheetSeen().wall.over < 2e-3, says);
    // (a frieze goes along its strip alone, wherever it is sent back)
    if (S.disc.euclidSubtype === 'frieze') assert.equal(S.print.hand.by[5], 0, says);
  }
  assert.ok(met > 100, `${met} came to the end of the room that they have`);
});

test('what is let go of far out sets off softly, and comes in no faster than a strong flick goes', () => {
  // (from seven units off it set off with 44, 96 and 131 px a picture, and the meter of the page counted a pop of it)
  for (const [sig, tile, chart, moves] of [['3333', 0.9, 'disc', 8], ['3333', 0, 'disc', 8], ['*237', 0, 'klein', 6], ['ooo', 0, 'klein', 6], ['442', 0, null, 3]]) {
    const S = openSheet(sig, { tile, chart, size: [1000, 1000] }), { mid, r } = S.picture(), R = 0.95 * Math.min(r || 420, 420), wall = () => S.parts.stage.sheetSeen().wall, says = `${sig} at ${tile}`; let lift = null;
    // (two strokes from side to side, the second before the picture is home)
    for (const a of [1.13, 1.2]) { lift?.(); lift = drag(S, [mid[0] - R * Math.cos(a), mid[1] - R * Math.sin(a)], [mid[0] + R * Math.cos(a), mid[1] + R * Math.sin(a)], { moves, stay: 14 }); }
    // (how far the picture goes in one: by which place is in its middle. What is wanting may be less at a stroke, as the shorter way back is another one)
    const middle = () => S.under(S.picture().mid), { dist } = PLANES[KAPPA[S.m.kind]];
    // (from farther off it is as much quicker: page-open-hand.js, AFAR)
    let was = wall(), stood = middle(), pace = 0, most = 0, n = 0; const quick = Math.max(1, (was.over * was.px) / 1400); assert.ok(was.over * was.px > 300, `${says}: ${(was.over * was.px).toFixed(0)} px out of sight`);
    lift();
    for (; n < 90; n++) {
      S.frames(); const now = wall(), here = middle(), goes = dist(stood, here) * now.px; stood = here;
      assert.ok(goes - pace < 9 * quick, `${says}: ${pace.toFixed(0)} px in a picture, and ${goes.toFixed(0)} in the next`);
      most = Math.max(most, goes); pace = goes; was = now;
      if (n > 2 && !S.disc.moving()) break;
    }
    assert.ok(most > 40 && most < 51 * quick && n < 70 && was.over < 2e-3, `${says}: ${most.toFixed(0)} px in a picture at the most, ${n} pictures, ${was.over} out of sight`);
  }
});

test('and from much farther off, where it has been brought many times nearer, it takes no longer', () => {
  // (two fingers take hold by the rim of a disc that has been drawn back, and part: it is ten times nearer then, and up to 13,600 px out of sight. At a flick's pace that took it 289 pictures, with nothing in the pane)
  for (const [sig, chart, at, a] of [['3333', 'disc', 0.93, 2.5], ['2223', 'disc', 0.8, 0.3], ['2223', 'disc', 0.93, 2.5], ['*642', 'klein', 0.93, 2.5]]) {
    const S = openSheet(sig, { tile: 0, chart, size: [1000, 1000] }), says = `${sig}, two fingers at ${at} of the radius`; notches(S, -4, S.picture().mid); S.frames(60);
    const { mid, r } = S.picture(), c = [mid[0] + at * r * Math.cos(a), mid[1] + at * r * Math.sin(a)], pair = (d) => [[c[0] - d, c[1]], [c[0] + d, c[1]]], lift = twoFingers(S, pair(14), pair(260), { moves: 30, stay: 14 });
    const { over, px } = S.parts.stage.sheetSeen().wall; assert.ok(over * px > 4000, `${says}: ${(over * px).toFixed(0)} px out of sight`);
    lift(); let n = 0; do { S.frames(); n++; } while (S.disc.moving() && n < 400);
    assert.ok(n < 65 && outOfSight(S) < 8, `${says}: from ${(over * px).toFixed(0)} px off it was in after ${n} pictures, and is ${outOfSight(S).toFixed(0)} px out of sight`);
  }
});

test('how much farther it may go some way is told in px of the picture’s middle: so far it is in sight, and a little farther on it is not', () => {
  // (in the hyperbolic plane on 3333, whose tile lies in the middle of the Pattern: a finger takes that along a straight line, and a middle beside it along a bent one. And before its copies lie there: between two of them
  // a straight way may lead out and in again)
  for (const [sig, tile, chart] of [['442', 0], ['*442', 0.3], ['o', 0], ['22i', 0], ['3333', 0], ['3333', 0, 'klein'], ['3333', 0.15]]) for (const a of sig === '22i' ? [0, Math.PI] : [0.4, 2, 4.1, 5.8]) {
    const S = openSheet(sig, { tile, chart, size: [1000, 1000] }), kappa = KAPPA[S.m.kind], { f, r, mid } = S.picture(), half = kappa > 0 && f.pole ? 2 : 1, says = `${sig} at ${tile}, ${a}`, wall = () => S.parts.stage.sheetSeen().wall, [x, y] = [Math.cos(a), Math.sin(a)];
    // (a hand has to have a part in it)
    S.parts.openHand.put({ by: [1, 0, 1e-6, 0, 1, 0, kappa * 1e-6, 0, 1] }); S.frames(3);
    const room = wall().room(3000 * x, 3000 * y);
    // a finger that takes the middle there: where the disc has the place that is so far from it
    const to = (px) => { const d = kappa ? r * Math.tanh(px / r) : px; return [mid[0] + d * x, mid[1] + d * y]; }, over = (px) => { drag(S, mid, to(px), { moves: 6, stay: 30 }); const it = (wall().over * r) / half; S.say('pointerup', 1, to(px)); S.parts.openHand.comeBack(); S.frames(60); return it * (kappa ? 1 : Math.hypot(f.camera[0], f.camera[3])); };
    assert.ok(room > 60, `${says}: ${room} px`);
    // (the finger is on the picture's middle, and the pane's is some px beside that)
    assert.ok(over(room - 12) < 0.5, `${says}: ${room.toFixed(0)} px are told, and 12 short of them it is out of sight`);
    // (so far by the shortest way back, which may go aside)
    const beyond = over(room + 30);
    assert.ok(beyond > 5 && beyond < 42, `${says}: ${room.toFixed(0)} px are told, and 30 farther on it is out of sight by ${beyond.toFixed(1)}`);
  }
});

test('the plane goes as far as its pane is long, one way and the other; and only as far as the panel leaves it clear', () => {
  const roomIn = (size, openW, a) => { const S = openSheet('442', { size, openW }); S.parts.openHand.put({ by: [1, 0, 1e-6, 0, 1, 0, 0, 0, 1] }); S.frames(3); return S.parts.stage.sheetSeen().wall.room(3000 * Math.cos(a), 3000 * Math.sin(a)); };
  for (const [a, long, short] of [[0, [1400, 700], [700, 700]], [Math.PI, [1400, 700], [700, 700]], [Math.PI / 2, [700, 1400], [700, 700 / 0.92]]]) {
    const more = roomIn(long, long[0], a) - roomIn(short, short[0], a), by = (Math.max(...long) - Math.max(...short)) / 2;
    assert.ok(Math.abs(more - by) < 60, `${long.join(' × ')}, way ${a.toFixed(1)}: ${more.toFixed(0)} px more than in a square, and it is ${by.toFixed(0)} longer to each side`);
  }
  for (const a of [0, Math.PI]) assert.ok(Math.abs(roomIn([1400, 700], 1000, a) - roomIn([1000, 700], 1000, a)) < 2, 'beside the panel it is as in a pane that ends there');
});

test('where the eye’s own way leads farther than a hand may go, a hand has it there, and has room round about', () => {
  // (with Time + Color on, the tile is the one that has its own colours, wherever he has the Pattern: here sixty of the plane's units off, and at this place of the way the eye is eight from it and beyond the copies)
  for (const [sig, words, tile] of [['2222', 'c2.0.0.1_t2.0.0.1', 0.75], ['442', 't4.1.1', 0.72]]) try {
    const S = openSheet(sig, { tile, kind: 'scrolls', ready: (m) => { tcSet({ ...tcParse(words), sig: tcSigOf(m) }); m.st.view = mul([1, 0, 60, 0, 1, 12, 0, 0, 1], m.st.view); } }), m = middleOf(S), B = [m[0] + 50, m[1] - 20], says = `${sig} at ${tile}`, held = S.under(m), { camera } = S.picture().f;
    assert.ok(!S.told.shape.alike() && Math.hypot(camera[2], camera[5]) > 3, `${says}: the eye is ${Math.hypot(camera[2], camera[5]).toFixed(1)} from the tile`);
    drag(S, m, B, { moves: 8, stay: 14 })(); S.frames(40);
    assert.ok(apart(S.at(held), B) < 0.5 && !S.disc.moving(), `${says}: let go of, it goes ${apart(S.at(held), B).toFixed(0)} px`);
    for (const a of [0, 1.6, 3.1, 4.7]) { const room = S.parts.stage.sheetSeen().wall.room(3000 * Math.cos(a), 3000 * Math.sin(a)); assert.ok(room > 60, `${says}, way ${a}: ${room} px of room`); }
  } finally { tcClear(); }
});

test('a throw slows down before the place that it may not pass, ends there and says that it is over', () => {
  for (const [sig, tile, way] of [['442', 0, 0.2], ['3333', 0, 0.2], ['o', 0, 2.9], ['*442', 0, 0.8], ['oo', 0.4, 4], ['*237', 0.6, 1]]) {
    const size = [900, 760], S = openSheet(sig, { tile, size }), m = middleOf(S), [x, y] = turned(way, [120, 0]), steps = watched(S), says = `${sig} at ${tile}`;
    const open = openSheet(sig, { tile, size, fenced: false }), free = watched(open);
    for (const Q of [S, open]) drag(Q, m, [m[0] + x, m[1] + y], { moves: 3, stay: 0 })();
    steps.length = free.length = 0; const n = rests(S, 200); open.frames(n);
    const last = steps.filter((v) => v > 0.05), word = `${says}: ${last.map((v) => v.toFixed(0)).join(' ')}`;
    // (it is there where a hand that goes on that way brings it no farther)
    assert.ok(S.parts.stage.sheetSeen().wall.room(x, y) < 3, `${word}; ${S.parts.stage.sheetSeen().wall.room(x, y).toFixed(0)} px of the way are left`);
    assert.ok(far(S) < 0.9 * far(open), `${word}; it has gone ${far(S).toFixed(1)} units, and with nothing in its way ${far(open).toFixed(1)}`);
    // (by the hyperbolic plane's rim a place goes fewer px of itself, and faster as it comes from there)
    assert.ok(Math.max(...last.slice(4).map((v, i) => v - last[i + 3])) < 1 && Math.max(...last.slice(1).map((v, i) => last[i] - v)) < 9 && Math.max(...last.slice(-3)) < 3.5, `${word}: it stops at a stroke`);
    assert.ok(n < 110, `${says}: it says for ${n} pictures that it goes`);
  }
});

test('the disc drawn back at the side and slid on a trackpad goes evenly, and the numbers hold', () => {
  // (by the rim of a disc that stood aside the wall sent the tile to and fro by 40 to 130 px a picture. And the pointer at the very rim, where a px is a hundred units: the hand's part was 1e69, and its link opened with no
  // hand in it. The reader's own two, and one of a walk on the page)
  for (const [sig, chart, tile, P, n, v, H] of [['oo', 'klein', 0, [262, 163], 8, [-21, 16], [57, 50]], ['23i', 'disc', 0.97, [284, -10], 7, [13, -22], [106, 110]], ['3333', 'klein', 0, [-250, 180], 8, [18, -9], [-60, 40]], ['3333', 'disc', 0, [0, 0], 0, [24, -7], [0, 368]]]) {
    const S = openSheet(sig, { tile, chart }), at = ([x, y]) => [640 + x, 460 + y]; if (n) notches(S, -n, at(P));
    const steps = watched(S); clock.now += 300; swipe(S, 40, ...v, at(H)); const more = rests(S), { by } = S.print.hand, says = `${sig} in ${chart} at ${tile}`;
    assert.ok(by[8] < Math.cosh(7.5) && Math.abs(by[8] ** 2 - by[2] ** 2 - by[5] ** 2 - 1) < 1e-6 * by[8] ** 2, `${says}: a hand's part of ${by[8]}`);
    // (by the rim no more than a unit in one picture, which is half of Poincaré's radius and all of Klein's, nor than eight times as far as the fingers)
    const { f, r } = S.picture();
    assert.ok(Math.max(...steps) < 1.05 * Math.min(8 * Math.hypot(...v), f.pole ? r / 2 : r) && more < 60 && lost(S) < 8, `${says}: ${Math.max(...steps).toFixed(0)} px in one picture, ${outOfSight(S).toFixed(0)} out of sight`);
  }
});

test('a disc that stands half out of the pane has what lies open in the half that is seen', () => {
  // (brought nearer at the one side of a phone's pane and drawn back at the other, it stands there, as the Pattern's own does)
  let half = 0;
  for (const [sig, chart] of [['3333', 'disc'], ['*237', 'klein'], ['ooo', 'klein'], ['oo', 'disc'], ['2223', 'disc']]) for (const tile of [0, 0.6]) for (const way of [1, -1]) {
    const size = [700, 900], S = openSheet(sig, { tile, chart, size, corner: [0, 0] }), says = `${sig} in ${chart} at ${tile}, ${way > 0 ? 'left' : 'right'}`;
    notches(S, 9, [350 + way * 310, 420]); notches(S, -9, [350 - way * 310, 420]);
    const { mid, r } = S.picture(), out = Math.max(-mid[0], mid[0] - 700); if (!(out > 0 && out < 0.7 * r)) continue;
    half++;
    for (let i = 0; i < 3; i++) { drag(S, [350, 420], [350 - way * 170, 400 + 60 * i], { moves: 5, stay: 0 })(); S.frames(12); }
    rests(S);
    // (px of the pane that the nearest of it is from its edge: more than a finger's breadth of a hundred, or as much as there is of the disc)
    const { shape } = S.told, few = sampled.get(shape.copies) ?? (outOfSight(S), sampled.get(shape.copies)), n = shape.copies.landed(Math.min(1, tile / LANDS[1])); let most = -Infinity;
    for (let i = 0; i < n; i++) for (const p of few) { const [u] = S.at(apply(shape.copies.at(i, 1), p)); most = Math.max(most, Math.min(u, 700 - u)); }
    // (or a good part of a small tile is there, and that is less)
    assert.ok(most > 0.2 * (r - out) || inPane(S).share > 0.18, `${says}: ${out.toFixed(0)} px of a radius of ${r.toFixed(0)} are out of the pane, and what lies open comes ${most.toFixed(0)} into it, ${(100 * inPane(S).share).toFixed(0)} % of it`);
  }
  assert.ok(half > 5, `${half} stood half out`);
});

test('a hand that goes from rim to rim of the disc a dozen times keeps all of its digits: what lies open and the Pattern stay one', () => {
  // (the hand's part was a product with single steps of ten units, and of steps that were no motions to their last digits: after a few of them nothing was left of it, and the end of Unfold showed another place)
  let seed = 11, most = 0; const lot = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (const sig of ['3333', '*237', 'oo', '23i', 'o3']) for (const chart of ['disc', 'klein']) for (const how of ['mouse', 'touch', 'two']) {
    const S = openSheet(sig, { tile: 0.3, chart }), { mid, r } = S.picture(), place = () => { const a = 6.283 * lot(), s = 0.85 + 0.2 * lot(); return [mid[0] + s * r * Math.cos(a), mid[1] + s * r * Math.sin(a)]; }, more = { pointerType: how === 'mouse' ? 'mouse' : 'touch' }, two = how === 'two', says = `${sig} in ${chart}, ${how}`;
    let [p, q] = [place(), place()]; S.say('pointerdown', 1, p, more); if (two) S.say('pointerdown', 2, q, more); S.frames();
    for (let i = 0; i < 12; i++) { const [a, b] = [place(), place()], n = 1 + Math.floor(5 * lot()); for (let k = 1; k <= n; k++) { const on = (u, v) => u.map((x, j) => x + ((v[j] - x) * k) / n); S.say('pointermove', 1, on(p, a), more); if (two) S.say('pointermove', 2, on(q, b), more); S.frames(); most = Math.max(most, far(S)); } p = a; q = b; }
    S.say('pointerup', 1, p, more); if (two) S.say('pointerup', 2, q, more); rests(S);
    assert.ok(most < 11.001, `${says}: it has been ${most.toFixed(1)} units off`);
    const { hand } = S.print, V = mul(hand.by, hand.view), st = cloneState(S.m.st);
    assert.ok(restand({ kind: 'H', st, geo: geometry(st) }, V, hand.root, 2e-4 * Math.max(1, V[8])), `${says}: the hand's motion after the view of before is not the Pattern's`);
    // (two fingers that zoom now here and now there may take the disc itself out of the pane, as they may the Pattern's: then nothing in it is in sight)
    const at = S.picture(), beside = Math.max(0, Math.abs(at.mid[0] - 640) - 600, at.mid[1] - 796, 60 - at.mid[1]);
    if (beside < 0.6 * at.r) assert.ok(lost(S) < 25, `${says}: ${outOfSight(S).toFixed(0)} px out of sight, at ${S.page.view.patZoom} times`);
  }
  assert.ok(most > 10, `${most.toFixed(1)} units at the most`);
});

test('where the picture lies well in sight the way of Unfold asks no copy where it is', () => {
  // (the wall gathered all that were out for each place of the way: 2 ms a picture on 23∞ while Play or the thumb went on, for a slide that was over)
  for (const sig of ['23i', '3333', '442']) {
    const S = openSheet(sig, { tile: 0.3 }), m = middleOf(S); drag(S, m, [m[0] + 60, m[1] - 20], { moves: 8, stay: 8 })(); rests(S);
    const { copies } = S.told.shape, { at } = copies, { unfold } = S.print; let asked = 0, own = false;
    // (not what the picture itself asks)
    S.print.unfold = (...w) => { own = true; try { return unfold(...w); } finally { own = false; } };
    copies.at = (...w) => { if (!own) asked++; return at(...w); };
    try { for (let tile = 0.3; tile < 0.75; tile += 0.01) S.way(0, tile); } finally { copies.at = at; }
    assert.ok(asked < 45 * 12, `${sig}: ${asked} times in 45 places of the way, of ${copies.count} copies`);
  }
});
