// pattern-hand.test.js — what two fingers, a mouse and a trackpad do to the Pattern, on every surface's charts: the page's own disc, hand and camera, by a clock turned by hand (_pattern-hand.js). One finger's way,
// which is to stay as it is, is the measure of the others here. The faults were found in a pass over the page of Thu 24 and Fri 25 Dec 2026.
import test from 'node:test';
import assert from 'node:assert/strict';

import { apply, inv } from '../src/hyp.js';
import { looseWeave } from '../src/page-weave.js';
import { WHEEL } from '../src/wheel-kind.js';
import { along, apart, clock, line, patternUnder, round } from './_pattern-hand.js';
import { notches, openSheet, twoFingers } from './_open-hand-helpers.js';

const FRAME = 1000 / 60, wrap = (deg) => ((((deg + 180) % 360) + 360) % 360) - 180;
const FLAT = [['442', 'plane'], ['2222', 'proj'], ['2222', 'riemann'], ['*22i', 'plane']], BALL = ['globe', 'stereo', 'projdisc', 'lambert', 'peirce', 'lee', 'mercator'].map((chart) => ['*532', chart]);
const PLANE = [['*642', 'disc'], ['*642', 'klein'], ['3333', 'uhp'], ['3333', 'band']], RADIAL = [['*642', 'soft'], ['*642', 'equi'], ['*642', 'area'], ['3333', 'log']];
/** Numbers by lot between -1 and 1, the same ones each time. */
const lot = (s = 77) => () => { s = (s * 16807) % 2147483647; return (2 * s) / 2147483647 - 1; };
/** A place beside the middle of the picture, on it in every chart. */
const beside = (S) => { const R = Math.min(S.disc.Rpx(), 380); return [600 + 0.35 * R, 400 - 0.15 * R]; };
/** Two fingers on a trackpad go along `way`, a place for each frame, over the place `at`. */
const swiped = (S, way, at) => {
  for (let i = 1; i < way.length; i++) {
    const [dx, dy] = [way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1]];
    S.say('wheel', 0, at, { deltaX: -dx, deltaY: -dy, deltaMode: 0, wheelDeltaX: 3 * dx, wheelDeltaY: 3 * dy }); S.frames();
  }
  S.frames(60);
};

/** By how many degrees the picture is seen to turn about its middle, in all, while a hand goes along `way` and lets go. */
function swung(S, way, type) {
  const more = { pointerType: type === 'pair' ? 'touch' : type }, [x0, y0] = way[0];
  let sum = 0;
  const say = (what, [x, y]) => { if (type === 'pair') { S.say(what, 1, [x - 40, y], more); S.say(what, 2, [x + 40, y], more); } else S.say(what, 1, [x, y], more); };
  // (by a place on either side of the middle: a slide past one place beside it turns the line to that)
  const frame = () => { const left = S.hold([580, 400]), right = S.hold([620, 400]); S.frames(); const a = left(), b = right(); sum += (Math.atan2(a[1] - b[1], b[0] - a[0]) * 180) / Math.PI; };
  if (type !== 'trackpad') { say('pointerdown', way[0]); frame(); }
  for (let i = 1; i < way.length; i++) {
    if (type !== 'trackpad') say('pointermove', way[i]);
    else { const dx = way[i][0] - way[i - 1][0], dy = way[i][1] - way[i - 1][1]; S.say('wheel', 0, [x0, y0], { deltaX: -dx, deltaY: -dy, deltaMode: 0, wheelDeltaX: 3 * dx, wheelDeltaY: 3 * dy }); }
    frame();
  }
  for (let i = 0; i < 30; i++) frame();
  if (type !== 'trackpad') { say('pointerup', way.at(-1)); for (let i = 0; i < 20; i++) frame(); }
  return sum;
}

test('two fingers that slide take the picture as one finger does at the place between them, on every chart', () => {
  // (they slid it as they would have at its middle, until Fri 25 Dec 2026: the place between them slipped by 21 px in 90 beside the middle of the disc, by 67 in the half-plane)
  for (const [sig, chart] of [...PLANE, ...RADIAL, ...FLAT, ...BALL]) for (const [name, way] of [['a slant', (c) => line(c, [c[0] + 60, c[1] - 70])], ['a round', (c) => round([c[0] - 40, c[1]], 40)]]) {
    const [one, two] = ['touch', 'pair'].map((type) => {
      const S = patternUnder(sig, { chart }), c = beside(S), places = [c, [c[0] + 40, c[1]], [c[0], c[1] + 40]].map((p) => S.hold(p));
      along(S, way(c), { type });
      return places.map((p) => p());
    });
    // (a finger's way is smoothed, and a round of the smoothed way is another round to a radial view, which goes by its middle)
    const off = Math.max(...one.map((p, i) => apart(p, two[i])));
    assert.ok(off < (RADIAL.some((r) => r[1] === chart) && name === 'a round' ? 0.5 : 0.1), `${sig} on ${chart}, ${name}: ${off.toFixed(2)} px apart`);
  }
});

/** How a pair's line turns on the way, radians, in frame i of n: a thumb and a finger do not hold it still. It stands as it began when they stop. */
const LINES = { pair: () => 0, trembling: (i, n, by) => (i && i < n ? (by() * 1.5 * Math.PI) / 180 : 0), swinging: (i, n) => 0.5 * Math.sin((6 * Math.PI * i) / n) };

test('what goes round and comes back leaves the plane as it was, however the line between two fingers trembles or swings on the way', () => {
  // (each step of two fingers forgot home, and three rounds of 60 px left the disc turned by 58 degrees; where each of their turns alone forgets it, however small, it is as much, and so it is where home is turned along
  // with them and the line swings by half a radian)
  for (const [sig, chart] of PLANE.filter(([, chart]) => chart !== 'band')) for (const type of ['touch', 'mouse', ...Object.keys(LINES)]) {
    const S = patternUnder(sig, { chart }), way = round(beside(S), 60, 3), by = lot(), still = S.hold([600, 400]), turned = S.turning();
    const shake = way.map((_, i) => LINES[type]?.(i, way.length - 1, by) ?? 0);
    along(S, way, { type: LINES[type] ? 'pair' : type, half: [60, 20], shake: (i) => shake[i] })(); S.frames(60);
    const deg = turned(), off = apart(still(), [600, 400]);
    assert.ok(Math.abs(deg) < 0.5 && off < 2, `${sig} on ${chart}, ${type}: turned by ${deg.toFixed(1)} degrees, ${off.toFixed(1)} px off`);
  }
  // (nor beside the disc, where two fingers have the middle go as they do)
  { const S = patternUnder('*642', { chart: 'disc' }), turned = S.turning(); along(S, round([1040, 400], 60, 3), { type: 'pair' })(); S.frames(60); assert.ok(Math.abs(turned()) < 1, `beside the disc: turned by ${turned().toFixed(1)} degrees`); }
  // (and on what Unfold has laid open, whose middle is not the Pattern's as long as the copies come)
  for (const [sig, more] of [['*642', {}], ['3333', { chart: 'klein' }]]) for (const tile of [0.3, 0.95]) for (const type of Object.keys(LINES)) {
    const S = openSheet(sig, { tile, ...more }), { mid: [x, y] } = S.picture(), places = [[x, y], [x + 40, y]].map((p) => S.under(p)), way = round([x + 40, y - 20], 60, 3), by = lot(), shake = way.map((_, i) => LINES[type](i, way.length - 1, by));
    along(S, way, { type: 'pair', half: [50, 15], shake: (i) => shake[i] })(); S.frames(60);
    const [a, b] = places.map((p) => S.at(p)), deg = wrap((Math.atan2(a[1] - b[1], b[0] - a[0]) * 180) / Math.PI);
    assert.ok(Math.abs(deg) < 0.5 && apart(a, [x, y]) < 2, `${sig} lying open, ${tile} of the copies' way, ${type}: turned by ${deg.toFixed(1)} degrees, ${apart(a, [x, y]).toFixed(1)} px off`);
  }
});

test('and so does a round made of several strokes, by one finger, by two, or by one and two in turn', () => {
  // (that is how one pans where one finger paints. Each pair that came down took a home of its own and left none: a square of four strokes turned the disc by 111 to 160 degrees, where a finger's leaves two)
  for (const [sig, chart] of [['*642', 'disc'], ['3333', 'klein'], ['fff', 'disc'], ['oo', 'disc']]) for (const types of [['touch'], ['pair'], ['pair', 'touch']]) for (const leg of [230, 300]) {
    const S = patternUnder(sig, { chart }), turned = S.turning();
    [[1, 0], [0, -1], [-1, 0], [0, 1]].forEach(([dx, dy], i) => { const a = [600 - (dx * leg) / 2, 400 - (dy * leg) / 2]; along(S, line(a, [a[0] + dx * leg, a[1] + dy * leg]), { type: types[i % types.length] })(); S.frames(40); });
    assert.ok(Math.abs(wrap(turned())) < 4, `${sig} on ${chart}, ${types.join(' and ')}, four strokes of ${leg} px: turned by ${wrap(turned()).toFixed(1)} degrees`);
  }
});

test('while Play goes on two fingers have the picture as one finger has it', () => {
  // (three rounds of 60 px left it 81 px from where one finger's left it)
  for (const [sig, chart] of [['*642', 'disc'], ['*642', 'klein'], ['3333', 'uhp']]) {
    const [one, two] = ['touch', 'pair'].map((type) => {
      const S = patternUnder(sig, { chart, plays: true }), { play } = S.parts; play.goOn(true); S.frames(60);
      const places = [[600, 400], [680, 400], [600, 480]].map((p) => S.hold(p)); along(S, round([660, 390], 60, 3), { type, stay: 20 });
      assert.ok(play.getPlay(), `${sig} on ${chart}: Play is on`);
      return places.map((p) => p());
    });
    const off = Math.max(...one.map((p, i) => apart(p, two[i])));
    assert.ok(off < 8, `${sig} on ${chart}: ${off.toFixed(1)} px apart`);
  }
});

test('a radial view is hardly turned by a hand that goes round and comes back, and no hand swings it faster than the disc turns under one', () => {
  // (each of its steps took home anew: three rounds of 60 px turned the soft disc of *642 by 138 degrees)
  for (const [sig, chart] of RADIAL) for (const type of ['touch', 'pen', 'mouse', 'pair', 'trackpad']) {
    const S = patternUnder(sig, { chart }), c = beside(S), turned = S.turning();
    if (type === 'trackpad') swiped(S, round(c, 60, 3), c); else { along(S, round(c, 60, 3), { type })(); S.frames(60); }
    const deg = turned();
    assert.ok(Math.abs(deg) < 5, `${sig} on ${chart}, ${type}: turned by ${deg.toFixed(1)} degrees`);
    // (a square has straight sides, and on a trackpad each step of a straight stretch took home anew: one swipe round 200 px left the soft disc turned by 157)
    const Q = patternUnder(sig, { chart }), t = Q.turning(), square = [[0, 0], [200, 0], [200, -200], [0, -200], [0, 0]].flatMap((p, i, all) => (i ? line(all[i - 1], p).slice(1) : [p])).map(([x, y]) => [500 + x, 500 + y]);
    if (type === 'trackpad') swiped(Q, square, [600, 400]); else { along(Q, square, { type })(); Q.frames(60); }
    assert.ok(Math.abs(wrap(t())) < 14, `${sig} on ${chart}, ${type}: a square of 200 px leaves it turned by ${wrap(t()).toFixed(1)} degrees`);
    if (type !== 'pair') continue;
    // (such a view is turned about its middle, and home goes round with it: with home left where it stood a line that swings by half a radian in a round left the soft disc turned by 13)
    const W = patternUnder(sig, { chart }), u = W.turning(), once = round(c, 60);
    along(W, once, { type, half: [55, 10], shake: (i) => LINES.swinging(i, 3 * (once.length - 1)) })(); W.frames(60);
    assert.ok(Math.abs(u()) < 5, `${sig} on ${chart}, two fingers whose line swings: turned by ${u().toFixed(1)} degrees`);
  }
  // (on a surface whose tile is large a hand's stroke is many units long. Home kept for all of it had a stroke of 300 px with a bow of 15 swing the picture by 44 degrees and on: it is on a leash there, radial-chart.js)
  const bowed = Array.from({ length: 41 }, (_, i) => [450 + 7.5 * i, 400 + (60 * i * (40 - i)) / 1600]);
  for (const [sig, chart] of [['oooooo', 'equi'], ['oooooo', 'soft'], ...RADIAL, ['*642', 'disc']]) for (const type of ['touch', 'mouse', 'pair', 'trackpad']) {
    const S = patternUnder(sig, { chart }), swing = swung(S, bowed, type);
    assert.ok(Math.abs(swing) < 12, `${sig} on ${chart}, ${type}: a stroke that is all but straight swings it by ${swing.toFixed(1)} degrees`);
    // (and each hand that comes down takes home anew there: a stroke across the first swings nothing)
    if (chart === 'disc') continue;
    const next = swung(S, line([600, 520], [600, 320], 20), type);
    assert.ok(Math.abs(next) < 0.1, `${sig} on ${chart}, ${type}: a straight stroke after another swings it by ${next.toFixed(1)} degrees`);
  }
});

test('two fingers that let go in motion send the picture on as one finger does, from the place between them', () => {
  // (their run went by the middle too: in the half-plane it went 668 px where a finger's goes 418, on the globe straight where a finger's bends)
  for (const [sig, chart] of [...PLANE, ...FLAT, ['*532', 'globe'], ['*532', 'peirce'], ['*532', 'lee'], ['*532', 'mercator']]) {
    const [one, two] = ['touch', 'pair'].map((type) => {
      const S = patternUnder(sig, { chart }), c = beside(S), lift = along(S, line([c[0] - 48, c[1] + 64], c, 8), { type, stay: 0 }), P = S.hold(c);
      lift(); S.frames(90);
      const p = P(); return [p[0] - c[0], p[1] - c[1]];
    });
    const far = Math.hypot(...two) / Math.hypot(...one), bend = wrap(((Math.atan2(two[1], two[0]) - Math.atan2(one[1], one[0])) * 180) / Math.PI);
    assert.ok(far > 0.85 && far < 1.1 && Math.abs(bend) < 5, `${sig} on ${chart}: ${(100 * far).toFixed(0)} % as far as one finger's, ${bend.toFixed(1)} degrees aside`);
  }
});

test('a frieze\'s ring goes round with two fingers wherever on it they are, and runs on that way', () => {
  // (they pushed it by how far they went to the right: the wrong way at the foot of the ring, not at all at its sides, and it never ran on)
  for (const [where, part] of [['at its right', 0], ['between', 0.25], ['at the top', 0.5], ['at its left', 1], ['at the foot', 1.5]]) for (const way of [1, -1]) for (const type of ['touch', 'pair']) {
    const S = patternUnder('ii', { chart: 'ring' }), R = 0.55 * S.disc.Rpx(), a = part * Math.PI, c = [600 + R * Math.cos(a), 400 - R * Math.sin(a)], go = [-64 * way * Math.sin(a), -64 * way * Math.cos(a)];
    const lift = along(S, line([c[0] - go[0], c[1] - go[1]], c, 8), { type, stay: 0, half: [30, 0] }), slid = S.gone()[2];
    lift(); S.frames(90);
    const ran = S.gone()[2] - slid, { kind, dir } = S.disc.swipeInfo();
    assert.ok(kind === 'fling' && dir[0] === -way, `${type}, ${where}: and Play is told that it was thrown ${way > 0 ? 'against the clock' : 'with the clock'}`);
    assert.ok(-way * slid > 0.5 && -way * slid < 0.9 && -way * ran > 2.5 && -way * ran < 3.2, `${type}, ${where}, ${way > 0 ? 'against the clock' : 'with the clock'}: slid by ${slid.toFixed(2)} of a repeat, ran on by ${ran.toFixed(2)}`);
  }
});

test('and as far as they go: by their way and by the line between them it goes round once and not twice, while they hold it, in the frame of the lift and after it', () => {
  // (each of the two counted in full: two fingers that went round with the ring had it go twice as far, and at their lift it fell back to half. It goes now as comes nearest to both, as a rosette does)
  const deg = 180 / Math.PI;
  for (const half of [30, 100, 200]) for (const at of [0.7, 3.3, 4.71]) for (const [name, go, turn] of [['level', 3, 0], ['with the ring', 3, 3], ['that only twist', 0, 3], ['one each way', -2, 2]]) {
    const S = patternUnder('ii', { chart: 'ring' }), R = 0.54 * S.disc.Rpx(), steps = [], due = (R * R * go + half * half * turn) / (R * R + half * half);
    const place = (i, s) => { const a = at + (go * i) / deg, b = at + 1.5 + (turn * i) / deg; return [600 + R * Math.cos(a) + s * half * Math.cos(b), 400 - R * Math.sin(a) - s * half * Math.sin(b)]; }, say = (what, i) => { S.say(what, 1, place(i, -1)); S.say(what, 2, place(i, 1)); };
    const P = S.hold([600, 400 - R]), angle = () => { const [x, y] = P(); return Math.atan2(400 - y, x - 600) * deg; }; let was = angle();
    const frame = () => { S.frames(); const now = angle(); steps.push(wrap(now - was)); was = now; };
    say('pointerdown', 0); S.frames(); for (let i = 1; i <= 12; i++) { S.wait(9); say('pointermove', i); if (i === 12) say('pointerup', i); frame(); } frame(); frame();
    // (what is slower than a hand's run at its slowest does not run on)
    const last = steps.slice(9), most = Math.max(...last.map((s) => Math.abs(s - due)));
    assert.ok(most < 0.05 + 0.08 * Math.abs(due) || (Math.abs(due) < 0.35 && most < 0.36), `two ${2 * half} px apart, ${name}, at ${at}: ${last.map((s) => s.toFixed(2)).join(' ')} for ${due.toFixed(2)} a frame`);
  }
});

/** The px a place in the middle of the pane goes in each frame as a hand goes by v px a frame and lets go: the last three frames of the hand, that of the lift, and the three after it. at, up: when in its frame the last move came, and the lift. */
function letGo(sig, chart, type, at, up, { v = 20, gap = 0 } = {}) {
  const S = patternUnder(sig, { chart }), more = { pointerType: type === 'pair' ? 'touch' : type }, steps = [];
  let x = 600 - 7 * v;
  const say = (what) => { if (type !== 'pair') S.say(what, 1, [x, 400], more); else { S.say(what, 1, [x - 60, 400], more); if (!(gap && what === 'pointerup')) S.say(what, 2, [x + 60, 400], more); } };
  const frame = (each) => { const P = S.hold([600, 400]); each(); S.frames(); steps.push(apart(P(), [600, 400])); };
  say('pointerdown'); S.frames();
  for (let i = 0; i < 12; i++) frame(() => { S.wait(at); x += v; say('pointermove'); });
  frame(() => { S.wait(at); x += v; say('pointermove'); if (up < FRAME) { S.wait(up - at); say('pointerup'); } });
  if (up >= FRAME) frame(() => { S.wait(up - FRAME); say('pointerup'); });
  if (gap) frame(() => { S.wait(4); S.say('pointerup', 2, [x + 60, 400], more); });
  for (let i = 0; i < 3; i++) frame(() => {});
  return steps.slice(9);
}

test('the picture in which a hand lets go goes on at the hand\'s pace: by a mouse, a finger, a pen and two fingers, whenever in the frame the last move and the lift come', () => {
  // (what the drag's filter had kept back was made at once, and the run began in the same frame: 38 px where the hand went 20)
  const said = [];
  for (const [sig, chart] of [['*642', 'disc'], ['442', 'plane'], ['*532', 'globe'], ['3333', 'band'], ['3333', 'uhp'], ['2222', 'riemann']]) for (const type of ['touch', 'pen', 'mouse', 'pair']) for (const [when, at, up, more] of [['late in it', 15, 15.5], ['early in it', 1, 2], ['half way', 8, 9], ['in the next', 15, FRAME + 2], ['a finger a frame after the other', 15, 15.5, { gap: 1 }]]) {
    if (more && type !== 'pair') continue;
    const steps = letGo(sig, chart, type, at, up, more);
    if (Math.max(...steps) > 22.5 || Math.min(...steps) < 17) said.push(`${sig} on ${chart}, ${type}, ${when}: ${steps.map((s) => s.toFixed(1)).join(' ')}`);
  }
  assert.deepEqual(said, []);
});

test('so does a turn, a pinch and the two at once, by two fingers and by a trackpad in Safari, whatever each of the two did in the last move', () => {
  // (their last step was made at the lift and the run began in the same frame: 5.7 degrees where the fingers turned 2.9. How much of that frame is spent is each one's own: told as one number for both, a pinch in Safari stood
  // still for a frame, for its zoom is played out later than its twist, and so did a turn whose last move had only parted the fingers. t0: at a million ms a rest of a rounding's size was taken for the zoom's end)
  const LAST = [['', 1, 1], [', the last move without a turn', 0, 1], [', the last move of half the zoom', 1, 0.5]];
  for (const [sig, chart] of [['*642', 'disc'], ['442', 'plane'], ['*532', 'globe']]) for (const what of ['turn', 'pinch', 'both', 'twist', 'pinch and twist']) for (const [when, at] of [['late in it', 15], ['early in it', 1]]) for (const t0 of [5000, 1e6]) for (const [said, a1, d1] of what === 'both' ? LAST : LAST.slice(0, 1)) {
    clock.now = t0;
    const S = patternUnder(sig, { chart }), deg = S.turning(), turned = [], grew = [], pad = /twist/.test(what), turns = what !== 'pinch', grows = /pinch|both/.test(what);
    let a = 0.3, d = 90, was = 0, z = 1;
    const place = (s) => [600 + s * d * Math.cos(a), 400 + s * d * Math.sin(a)], go = (da = 1, dd = 1) => { if (turns) a += 0.05 * da; if (grows) d *= 1.03 ** dd; };
    const say = (w) => { if (pad) S.say({ pointerdown: 'gesturestart', pointermove: 'gesturechange', pointerup: 'gestureend' }[w], 0, [600, 400], { rotation: ((a - 0.3) * 180) / Math.PI, scale: d / 90 }); else { S.say(w, 1, place(1)); S.say(w, 2, place(-1)); } };
    const frame = () => { S.frames(); const t = deg(), n = S.page.view.patZoom; turned.push(Math.abs(wrap(t - was))); grew.push(100 * Math.log(n / z)); was = t; z = n; };
    say('pointerdown'); S.frames(); was = deg();
    for (let i = 0; i < 12; i++) { S.wait(at); go(); say('pointermove'); frame(); }
    S.wait(at); go(a1, d1); say('pointermove'); say('pointerup'); frame();
    for (let i = 0; i < 3; i++) frame();
    for (const [on, steps, pace] of [[turns, turned, 0.05 * 180 / Math.PI], [grows, grew, 100 * Math.log(1.03)]]) if (on) {
      const last = steps.slice(9);
      assert.ok(Math.max(...last) < 1.12 * pace && Math.min(...last) > 0.7 * pace, `${sig} on ${chart}, ${what}, let go ${when}${said}, at ${t0} ms: ${last.map((s) => s.toFixed(2)).join(' ')} for ${pace.toFixed(2)} a frame`);
    }
  }
});

test('a rosette that a mouse throws round goes on turning evenly, from wherever the hand before let go; and a mouse that stops and lets go leaves it at the hand', () => {
  // (the last step was told at the lift of the hand of before: none at all, or one the other way)
  for (const sig of ['*6•', '5•']) for (const from of [0, Math.PI, 2]) for (const way of [1, -1]) for (const stops of [false, true]) {
    const S = patternUnder(sig, {}), deg = S.turning(), more = { pointerType: 'mouse' }, steps = [], at = (q) => [600 + 220 * Math.cos(q), 400 - 220 * Math.sin(q)], pace = (12 / 220) * (180 / Math.PI);
    let a = 1, was = 0;
    const frame = () => { S.frames(); const t = deg(); steps.push(way * wrap(t - was)); was = t; }, move = () => { a += (way * 12) / 220; S.say('pointermove', 1, at(a), more); };
    S.say('pointerdown', 1, at(a), more); S.frames(); for (let i = 0; i < 4; i++) { move(); S.frames(); } S.frames(20); S.say('pointerup', 1, at(a), more); S.frames(40);
    a = from; const began = deg(); was = began;
    S.say('pointerdown', 1, at(a), more); S.frames();
    for (let i = 0; i < 9; i++) { S.wait(9); move(); frame(); }
    if (stops) S.wait(60); else { S.wait(9); move(); }
    S.say('pointerup', 1, at(a), more); frame();
    for (let i = 0; i < 3; i++) frame();
    const name = `${sig} from ${from.toFixed(1)}, ${way > 0 ? 'against the clock' : 'with the clock'}: ${steps.slice(6).map((s) => s.toFixed(2)).join(' ')} for ${pace.toFixed(2)} a frame`;
    if (stops) { S.frames(40); assert.ok(Math.abs(wrap(deg() - began) - way * 9 * pace) < 0.2, `${name}, and it stands ${(wrap(deg() - began)).toFixed(2)} from where it began for ${(way * 9 * pace).toFixed(2)}`); }
    else assert.ok(Math.max(...steps.slice(6)) < 1.12 * pace && Math.min(...steps.slice(6)) > 0.85 * pace, name);
  }
});

/** Two fingers spread, or a wheel turned, over a place: the picture k times as large. */
const ZOOMS = {
  'two fingers': (S, [x, y], k) => { const from = k > 1 ? 40 : 40 / k, to = from * k; twoFingers(S, [[x - from, y], [x + from, y]], [[x - to, y], [x + to, y]])(); S.frames(60); },
  'a wheel': (S, at, k) => notches(S, Math.round((9 * Math.log(k)) / Math.log(4)), at),
};

test('a zoom in about one place and out again about another, three times, leaves the picture in the pane, and on the way in the place under the hand stays', () => {
  // (each round took it a radius farther, until it was out of the pane, where no hand reaches it: a tap on Centre or the key 0 alone brought it back)
  for (const [sig, chart] of [['*642', 'disc'], ['3333', 'klein'], ['*642', 'soft'], ['oooooo', 'equi'], ['2222', 'proj'], ['2222', 'riemann'], ['5•', 'riemann'], ['ii', 'ring']]) for (const [how, zoom] of Object.entries(ZOOMS)) {
    const S = patternUnder(sig, { chart }), R = S.disc.Rpx(), aside = 0.7 * Math.min(R, 380), name = `${sig} on ${chart}, ${how}`;
    for (let k = 1; k <= 3; k++) {
      zoom(S, [600 - aside, 400], 4); zoom(S, [600 + aside, 400], 1 / 4);
      const far = Math.hypot(S.disc.cx() - 600, S.disc.cy() - 400) / R;
      assert.ok(far <= Math.max(1, S.page.view.patZoom) + 1e-9, `${name}, round ${k}: its middle is ${far.toFixed(2)} radii from the pane's`);
    }
    // (from wherever it stands: a place of the picture by lot, and in)
    const by = lot(5);
    for (let k = 0; k < 4; k++) {
      S.page.view.patZoom < 1 && zoom(S, [S.disc.cx(), S.disc.cy()], 4);
      let at; do at = [600 + 560 * by(), 400 + 360 * by()]; while (Math.hypot(at[0] - S.disc.cx(), at[1] - S.disc.cy()) > 0.9 * S.disc.Rpx());
      const P = S.hold(at); zoom(S, at, 1.6);
      assert.ok(apart(P(), at) < 0.1, `${name}: the place under the hand at ${at.map(Math.round)} slips by ${apart(P(), at).toFixed(2)} px at zoom ${S.page.view.patZoom.toFixed(2)}`);
      zoom(S, [600 + 300 * by(), 400], 1 / 1.6);
    }
  }
});

// (until Sun 27 Dec 2026 this was looked for in the text of the page's zoom, by test/wheel-zoom.test.js; on Mon 21 Dec that text had become three functions)
test('the half-plane as a catalogue opens it, at 1 times, is zoomed along its closed line, which has no end; nearer, slid aside or under Play a wheel zooms it as any picture', () => {
  const at = [850, 300], opened = () => { const S = patternUnder('3333', { chart: 'uhp' }); S.parts.charts.openAxis(false); assert.ok(S.page.view.zoomAxis, 'it has a line'); return S; };
  // every place goes from the line's foot in the rim by what the wheel says, and the picture is no larger
  const S = opened(), { cx, y0 } = S.disc.hypGeom(), places = [at, [430, 520]], where = places.map(S.hold), k = Math.exp(3 * WHEEL.zoom);
  notches(S, 3, at);
  places.forEach(([x, y], i) => { const want = [cx + k * (x - cx), y0 + k * (y - y0)]; assert.ok(apart(where[i](), want) < 0.01, `${x}, ${y} goes to ${where[i]()}, and not to ${want}`); });
  for (const n of [70, -140, 70]) { notches(S, n, at); assert.ok(S.page.view.zoomAxis && S.page.view.patZoom === 1, `${n} notches on it is on its line, at ${S.page.view.patZoom} times`); }
  const others = { nearer: (c) => c.parts.camera.setZoom(1.4), 'slid aside': (c) => along(c, line([500, 400], [580, 390]), { type: 'mouse' })(), 'under Play': (c) => { c.parts.play.getPlay = () => ({ kind: 'go' }); } };
  for (const [how, first] of Object.entries(others)) {
    const c = opened(); first(c); c.frames(30);
    const z = c.page.view.patZoom, held = c.hold(at); notches(c, 3, at);
    assert.ok(c.page.view.patZoom > 1.2 * z, `${how}: from ${z} to ${c.page.view.patZoom} times`);
    // (Play has the picture by its middle)
    if (how !== 'under Play') assert.ok(apart(held(), at) < 0.1, `${how}: the place under the pointer slips by ${apart(held(), at).toFixed(2)} px`);
  }
});

test('a wheel over a disc makes the picture larger, and rolls none of its tiles', () => {
  for (const [sig, chart] of [['3333', 'disc'], ['23i', 'disc'], ['*642', 'klein']]) {
    const S = patternUnder(sig, { chart }), stood = S.m.st.view.slice();
    notches(S, 4, [700, 330]);
    assert.ok(S.page.view.patZoom > 1.5, `${sig} in ${chart}: ${S.page.view.patZoom} times`);
    assert.deepEqual(S.m.st.view, stood, `${sig} in ${chart}: the pattern has moved on the plane`);
  }
});

test('the keys + and − zoom about the middle of the pane, wherever a wheel has been before them, past 16 times too', () => {
  // (on a disc of the hyperbolic plane they went by the chart's own middle, which a zoom about another place takes out of the pane: + took what stood in the middle of the pane from it, and − left the pane empty. Met in
  // the pass of Thu 24 Dec 2026, Hub #570)
  /** Where the place that is at `at` now stands later: by the way that the page keeps, which has the changes of the deep camera in it. */
  const holdH = (S, at) => { const own = apply(inv(S.page.view.gone), S.disc.toPoint(...at).p); return () => S.disc.toScreen(apply(S.page.view.gone, own), at); };
  let past16 = 0;
  for (const [sig, chart] of [['3333', 'disc'], ['*642', 'klein'], ['*642', 'soft'], ['oooooo', 'equi'], ['3333', 'band'], ['23i', 'uhp'], ['532', 'globe'], ['432', 'stereo'], ['2222', 'plane'], ['2222', 'riemann'], ['2222', 'proj'], ['ii', 'ring']]) for (const k of [5, 12, 300]) {
    const S = patternUnder(sig, { chart }), zoom = () => S.page.view.patZoom, was = new Set();
    while (zoom() < k && !was.has(zoom())) { was.add(zoom()); notches(S, 1, [744, 330]); }
    for (const by of [Math.log(1.2), -Math.log(1.2), -Math.log(1.2)]) {
      const P = (S.m.kind === 'H' ? holdH : S.hold)(S.m.kind === 'H' ? S : [600, 400], [600, 400]), z = zoom();
      for (let i = 0; i < (by > 0 ? 4 : 9); i++) { S.disc.zoomBy(by); S.frames(30); }
      const [x, y] = P(), off = Math.hypot(x - 600, y - 400); past16 += zoom() > 16;
      assert.ok(off < 0.5, `${sig} on ${chart}, ${by > 0 ? '+' : '−'} from ${z.toFixed(1)} to ${zoom().toFixed(1)} times: what stood in the middle of the pane is ${off.toFixed(1)} px beside it`);
    }
  }
  assert.ok(past16 > 10);
});

test('and so they do while Play goes, and a wheel with them: the disc keeps to the pane as it grows and shrinks', () => {
  // (Play has the picture by its middle, wherever the hand is. A hyperbolic disc that had been zoomed into beside that went by its own middle then, and out of the pane: until Sat 26 Dec 2026, with the keys above)
  for (const [sig, chart] of [['3333', 'disc'], ['*642', 'klein'], ['*642', 'soft'], ['2222', 'riemann'], ['2222', 'proj']]) for (const how of ['the keys', 'a wheel']) {
    const S = patternUnder(sig, { chart, plays: true }), zoom = () => S.page.view.patZoom, { play } = S.parts;
    while (zoom() < 4) notches(S, 1, [744, 330]);
    play.goOn(true); S.frames(50); assert.ok(play.getPlay(), `${sig} on ${chart} plays`);
    /** How far the disc's own middle stands from the pane's, for its size: a zoom about the pane's middle leaves that as it is. */
    const aside = () => [(S.disc.cx() - 600) / zoom(), (S.disc.cy() - 400) / zoom()], was = aside(), z = zoom(); assert.ok(Math.hypot(...was) > 40);
    for (const by of [1, -1]) {
      for (let i = 0; i < (by > 0 ? 3 : 7); i++) { if (how === 'the keys') S.disc.zoomBy(by * Math.log(1.2)); else notches(S, by, [744, 330]); S.frames(20); }
      const now = aside(); assert.ok(Math.hypot(now[0] - was[0], now[1] - was[1]) < 0.2 && zoom() !== z, `${sig} on ${chart}, ${how} from ${z.toFixed(1)} to ${zoom().toFixed(1)}: its middle was ${was.map(Math.round)} px aside for its size, and is ${now.map(Math.round)}`);
    }
  }
});

test('and what stands farther aside than that, out of the deep camera or by an old link, comes in with the zoom, and does not leap', () => {
  // (the deep camera has no such bound: zoomed in at the rim to 16 times and more, and out again elsewhere, the picture went up to 291 px aside in the frame in which it came out of it. An old link went 765 at its first notch)
  const rimOf = (disc) => { const d = disc.deep(), [w, h] = [disc.rect().width, disc.rect().height]; if (d) return w / 2 + d.h0Px / d.nx; const dy = h / 2 - disc.cy(); return disc.cx() + Math.sqrt(Math.max(0, disc.Rpx() ** 2 - dy * dy)); };
  /** One notch of a wheel at a place: the most that the rim went in a frame beside the way that the zoom has it go. */
  const notch = (S, n, at) => { let most = 0; const d = n > 0 ? -4.000244 : 4.000244; S.say('wheel', 0, at, { deltaX: 0, deltaY: d, deltaMode: 0, wheelDeltaY: d < 0 ? 120 : -120 }); for (let j = 0; j < 4; j++) { const x = rimOf(S.disc), z = S.page.view.patLogZoom; S.frames(); most = Math.max(most, Math.abs(at[0] + Math.exp(S.page.view.patLogZoom - z) * (x - at[0]) - rimOf(S.disc))); } return most; };
  for (const [sig, chart] of [['*642', 'disc'], ['3333', 'klein']]) for (const u of [0.9, 0.985]) for (const k of [32, 44]) for (const v of [-0.9, 0]) {
    const S = patternUnder(sig, { chart }), R = S.disc.Rpx(); let most = 0, deep = false;
    for (let i = 0; i < k; i++) most = Math.max(most, notch(S, 1, [600 + u * R, 400])); deep = S.page.view.patZoom > 16;
    for (let i = 0; i < k + 4; i++) most = Math.max(most, notch(S, -1, [600 + v * R, 400]));
    S.frames(60); const far = Math.hypot(S.disc.cx() - 600, S.disc.cy() - 400) / R;
    assert.ok(deep && most < 30 && far < 1.02, `${sig} on ${chart}, in at ${u} of the radius and out at ${v}: ${most.toFixed(0)} px aside in a frame, and it ends ${far.toFixed(2)} radii from the middle`);
  }
  const S = patternUnder('*642', { chart: 'disc' }), R = S.disc.Rpx(), far = () => Math.hypot(S.disc.cx() - 600, S.disc.cy() - 400) / R;
  S.disc.setViewOffset(3.04, 0); const most = [1, 1, -1, -1, -1, -1, -1, -1, -1].map((n) => notch(S, n, [500, 400]));
  assert.ok(Math.max(...most) < 90 && far() < 2, `an old link, 3.04 radii aside: ${most.map((v) => v.toFixed(0)).join(' ')} px in a frame, and it comes in to ${far().toFixed(2)}`);
});

test('so it does on the open tile, and at the end of Unfold', () => {
  for (const [sig, more = {}] of [['*642'], ['3333', { chart: 'klein' }], ['3333', { chart: 'soft' }]]) for (const [how, zoom] of Object.entries(ZOOMS)) {
    const S = openSheet(sig, { tile: 0.7, ...more }), { mid, r } = S.picture(), far = () => { const now = S.picture(); return Math.hypot(now.mid[0] - mid[0], now.mid[1] - mid[1]) / Math.max(r, now.r); };
    for (let k = 1; k <= 3; k++) { zoom(S, [mid[0] - 330, mid[1]], 2.3); zoom(S, [mid[0] + 330, mid[1]], 1 / 2.3); assert.ok(far() < 1.001, `${sig}, ${how}, round ${k}: the picture's middle is ${far().toFixed(2)} radii from where it stood`); }
    S.toEnd(); S.frames(5);
    const { width, height } = S.disc.rect(), end = Math.hypot(S.disc.cx() - width / 2, S.disc.cy() - height / 2) / Math.max(S.disc.Rpx(), S.disc.RpxBase());
    assert.ok(end < 1.001, `${sig}, ${how}: at the end it is ${end.toFixed(2)} radii from the pane's middle`);
  }
});

test('a rosette stands with its point in the middle of the pane, wherever it is zoomed, on the Pattern and lying open', () => {
  // (his notes of Sat 5 Dec 2026, 17:19, and Sun 6 Dec, 16:00. A slide has kept it there since; a zoom about a place aside took it along)
  for (const sig of ['*6•', '5•', '*7•']) for (const [how, zoom] of Object.entries(ZOOMS)) {
    const S = patternUnder(sig, {}), point = S.hold([600, 400]);
    for (const [at, k] of [[[380, 300], 3], [[900, 600], 1 / 3], [[700, 200], 2], [[60, 60], 1 / 4]]) { zoom(S, at, k); assert.ok(apart(point(), [600, 400]) < 0.01, `${sig}, ${how} at ${at}: its point is ${apart(point(), [600, 400]).toFixed(1)} px from the middle`); }
    const O = openSheet(sig, { tile: 0.7 }), { mid } = O.picture(), own = O.under(mid);
    zoom(O, [mid[0] - 330, mid[1]], 2.3); zoom(O, [mid[0] + 300, mid[1] + 100], 1 / 2.3);
    assert.ok(apart(O.at(own), mid) < 0.01, `${sig} lying open, ${how}: ${apart(O.at(own), mid).toFixed(1)} px from the middle`);
  }
});

test('Play goes on after a flick, whichever way it goes, on the surfaces with funnels', () => {
  // (Play came to the end of a funnel, or into a cusp, under the hand's own run, and went out by itself some seconds later: after seven flicks in eight on fff. Where the picture came to rest there it had no line to go on by
  // either: on 222f after one flick in three, and in two on the band, which goes level where both ways lead deeper. At a funnel's end it goes on round the funnel; in a cusp, fii's, it waits for the hand. far: half the
  // flick's way, px)
  const all = (n) => Array.from({ length: n }, (_, k) => (360 * (k + 0.5)) / n);
  for (const [sig, chart, angles = all(4), far = 72] of [['fff', 'disc'], ['23f', 'disc'], ['oof', 'klein'], ['fff', 'soft'], ['222f', 'disc', all(8)], ['fii', 'band', [195, 200], 153], ...['fff', '23f', '2ff', 'f*2', 'offf', 'ff'].map((sig) => [sig, 'band', all(8)])]) for (const [k, deg] of angles.entries()) {
    const S = patternUnder(sig, { chart, plays: true }), a = (deg * Math.PI) / 180, { play } = S.parts, way = line([600 - far * Math.cos(a), 400 - far * Math.sin(a)], [600 + far * Math.cos(a), 400 + far * Math.sin(a)], 9), name = `${sig} on ${chart}, a flick at ${Math.round(deg)} degrees`;
    play.goOn(true); S.frames(50);
    assert.ok(play.getPlay(), `${sig} on ${chart} plays`);
    along(S, way, { stay: 0 })();
    let was = null, turned = 0; const pace = [];
    for (let i = 1; i <= 340; i++) {
      const P = S.hold([600, 400]); S.frames(); assert.ok(play.getPlay(), `${name}: Play went out ${i} frames after it`);
      const [x, y] = P(), now = [x - 600, y - 400]; pace.push(Math.hypot(...now)); if (was && !S.disc.moving()) turned = Math.max(turned, Math.abs(wrap(((Math.atan2(now[1], now[0]) - Math.atan2(was[1], was[0])) * 180) / Math.PI))); was = S.disc.moving() ? null : now;
    }
    // (and round it the way that it was going, as nearly as that can be: it does not turn back; and evenly, also while the hand's run presses on against the funnel's end)
    assert.ok(turned < 100, `${name}: its way turns by ${turned.toFixed(0)} degrees from one frame to the next`);
    const stumbles = pace.filter((v, i) => v < 0.2 && pace[i - 1] > 1 && pace[i + 1] > 1).length; assert.equal(stumbles, 0, `${name}: it stumbles ${stumbles} times`);
    if (chart !== 'band' || k % 4) continue;
    // (nor is it a dead key where the picture stands then)
    play.stopPlay(); S.frames(3); play.goOn(true); const P = S.hold([600, 400]); S.frames(40);
    assert.ok(play.getPlay() && apart(P(), [600, 400]) > 10, `${sig} on ${chart}, pressed after a flick at ${Math.round(deg)} degrees: Play is ${play.getPlay() ? 'on' : 'off'}, and the picture has gone ${apart(P(), [600, 400]).toFixed(0)} px`);
  }
});

// (The ride took the line of the flick and kept the center that it had gone round, or the cusp, by which its steps are made first: so it went on round the place of the screen where that had been, 0.2 to 0.7 of a unit beside any center
// of the pattern. Found by a reader of the change that has M go on the way that Play goes, Tue 29 Dec 2026)
test('a flick takes Play off the center or the cusp that it goes round, and it goes on along a closed line the way of the flick', () => {
  for (const [sig, dir] of [['*642', 'orbit.6'], ['3333', 'orbit.3.1'], ['23i', 'orbit.3'], ['23i', 'horo']]) {
    const S = patternUnder(sig, { plays: true }), { play } = S.parts;
    S.parts.scene.looseWeave = () => looseWeave(S.m);
    play.setPath({ rate: 1, dir }); play.goOn(true); S.frames(50); assert.ok(play.getPlay().orbit || play.getPlay().horo, `${sig} goes round by ${dir}`);
    along(S, line([550, 420], [650, 380], 9), { stay: 0 })(); S.frames(300);
    const q = play.getPlay(), P = S.hold([600, 400]); assert.ok(q && q.F && !q.orbit && !q.horo && q.len > 0, `${sig} ${dir}: ${JSON.stringify({ orbit: q?.orbit, horo: q?.horo, len: q?.len })}`);
    S.frames(4); const [x, y] = P(), off = Math.abs(wrap(((Math.atan2(400 - y, x - 600) - Math.atan2(40, 100)) * 180) / Math.PI));
    assert.ok(off < 25, `${sig} ${dir}: it goes ${off.toFixed(0)} degrees beside the flick`);
  }
});

// (The camera tells the picture in another frame with every step of a zoom past 16 times, and what a mouse held was a place of the frame before: as a wheel was turned under it the picture was thrown 116 px aside at 60 times, and 144 down,
// and crept back in the pictures after. Found by a reader of the pane's change, Sun 27 Dec 2026, Hub #570)
test('a mouse that holds the picture past 16 times has it in hand as a wheel zooms it, too', () => {
  for (const chart of ['disc', 'klein', 'band']) for (const z of [30, 60, 400]) {
    const S = patternUnder('3333', { chart, size: [1180, 820] }), mouse = { pointerType: 'mouse' }; let [x, y] = [470, 330];
    for (let i = 0; i < 90 && S.page.view.patZoom < z; i++) S.parts.camera.zoomPattern(1.1, 640, 300); S.frames(5);
    const go = (n) => { const ways = []; for (let i = 0; i < n; i++) { const held = S.hold([x, y]), was = [x, y]; x += 5; S.say('pointermove', 1, [x, y], mouse); S.frames(); const at = held(); ways.push([at[0] - was[0], at[1] - was[1]]); } return ways; };
    S.say('pointerdown', 1, [x, y], mouse); S.frames(); go(12);
    S.say('wheel', 0, [x, y], { deltaX: 0, deltaY: -40, deltaMode: 0, ctrlKey: true }); S.frames(12);
    for (const [dx, dy] of go(8)) assert.ok(dx > -1 && dx < 9 && Math.abs(dy) < 3, `${chart}, ${z} times: the picture goes ${dx.toFixed(0)}, ${dy.toFixed(0)} px in a frame in which the mouse goes 5, 0`);
    S.say('pointerup', 1, [x, y], mouse);
  }
});

// (The way in and out of that camera is a change of the kind of place that a hand holds on the band and in the half-plane: there a wheel turned out through 15.5 times under a mouse that held the picture threw the half-plane's 451 px aside,
// and the band's 4,200. Found by a reader, Sun 27 Dec 2026)
test('a mouse that holds the picture has it in hand as a wheel takes it through 16 times, in and out, in every chart', () => {
  for (const sig of ['3333', '23∞']) for (const chart of ['disc', 'klein', 'band', 'uhp']) for (const [from, notch] of [[14.6, -40], [16.9, 40]]) {
    const S = patternUnder(sig, { chart, size: [1180, 820] }), mouse = { pointerType: 'mouse' }; let [x, y] = [470, 330]; S.page.view.zoomAxis = null;
    for (let i = 0; i < 200 && S.page.view.patZoom < from; i++) S.parts.camera.zoomPattern(1.03, 640, 300); S.frames(3);
    const go = (n) => { const ways = []; for (let i = 0; i < n; i++) { const held = S.hold([x, y]), was = [x, y]; x += 5; S.say('pointermove', 1, [x, y], mouse); S.frames(); const at = held(); ways.push([at[0] - was[0], at[1] - was[1]]); } return ways; };
    S.say('pointerdown', 1, [x, y], mouse); S.frames(); go(10); const deep = !!S.disc.deep();
    for (let k = 0; k < 2; k++) { S.say('wheel', 0, [x, y], { deltaX: 0, deltaY: notch, deltaMode: 0, ctrlKey: true }); S.frames(2); } S.frames(12);
    const at = `${sig}, ${chart}, from ${from} to ${S.page.view.patZoom.toFixed(1)} times`; assert.notEqual(!!S.disc.deep(), deep, `${at}: through 16`);
    for (const [dx, dy] of go(8)) assert.ok(dx > -2 && dx < 12 && Math.abs(dy) < 4, `${at}: the picture goes ${dx.toFixed(0)}, ${dy.toFixed(0)} px in a frame in which the mouse goes 5, 0`);
    S.say('pointerup', 1, [x, y], mouse);
  }
});
