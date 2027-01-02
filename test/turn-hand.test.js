// turn-hand.test.js — Shift, or Cmd, with a drag turns the picture about its middle, and it comes to rest where the pattern stands upright (turn-hand.js; turn-stops.test.js has where that is). His notes of Sat 19 Dec 2026, 12:59:
// "If I do shift-drag, it should rotate the circle, and it should snap to points of interest. So if there are points of symmetry, it should automatically snap to them"; and Tue 22 Dec, 17:24: "maybe a command drag will rotate
// around a center. and also add snapping". The Pattern is the page's own disc, hand, camera and what it finds in the picture, by a clock turned by hand (_pattern-hand.js).
import test from 'node:test';
import assert from 'node:assert/strict';

import { patternUnder } from './_pattern-hand.js';
import { FIXED_STOPS, HOLDS, PULLS, asksForTurn, drawnTo, wentRound } from '../src/turn-hand.js';
import { wrapTurn } from '../src/gl-math.js';

const DEG = Math.PI / 180, KEYS = [['Shift', { shiftKey: true }], ['Cmd', { metaKey: true }]], SHIFT = KEYS[0][1];
/** Every chart that a hand turns, with a surface of each kind that it shows. */
const TURNED = [['*642', 'disc'], ['3333', 'klein'], ['23i', 'uhp'], ['3333', 'equi'], ['*642', 'log'], ['237', 'area'], ['*23i', 'soft'], ['442', 'plane'], ['*632', 'proj'], ['2222', 'riemann'], ['*6.', 'plane'], ['5.', 'plane'], ['5.', 'riemann'], ['*22i', 'ring'],
  ...['globe', 'stereo', 'projdisc', 'peirce', 'lee', 'mercator'].map((c) => ['*532', c]), ['332', 'lambert']];
const middleOf = ({ disc }) => [disc.cx(), disc.cy()], round = ([x, y], a, r = 220) => [x + r * Math.cos(a), y - r * Math.sin(a)], deg = (a) => (a / DEG).toFixed(3);
/** The surface in that chart, and `turned`, how far its picture has been turned in all as the camera was told, radians. */
function turnable(sig, chart, more) {
  const S = patternUnder(sig, { chart, picks: true, ...more }), { camera } = S.parts, own = camera.turnPattern;
  S.turned = 0;
  camera.turnPattern = (p, a, ...rest) => { S.turned += a; return own(p, a, ...rest); };
  return S;
}
/** A hand with that key held goes round the middle by `by` radians in so many frames and rests for `stay` more, `seen` asked after each. → its lift */
function turns(S, by, { key = SHIFT, pointerType = 'mouse', frames = Math.max(1, Math.ceil(Math.abs(by) / (0.5 * DEG))), stay = 40, from = 0.3, r = 220, seen = () => {} } = {}) {
  const c = middleOf(S), more = { pointerType, ...key };
  S.say('pointerdown', 1, round(c, from, r), more); S.frames();
  for (let i = 1; i <= frames; i++) { S.say('pointermove', 1, round(c, from + (by * i) / frames, r), more); S.frames(); seen(); }
  for (let i = 0; i < stay; i++) { S.frames(); seen(); }
  return () => S.say('pointerup', 1, round(c, from + by, r), more);
}
/** The stops as the picture stands, from 0 once round, and one of them that is a way off from the hand, with nothing else near it. */
const stopsOf = (S, mid = middleOf(S)) => S.parts.pick.turnStops(...mid).map(({ by }) => (by + 4 * Math.PI) % (2 * Math.PI)).sort((a, b) => a - b), aStop = (S, mid) => stopsOf(S, mid).find((by) => by > 40 * DEG);

test('a press asks for a turn with Shift or with Cmd, whatever the pointer; not with Control or Alt beside it, nor with a side button; and a flag of the system that no key gave is not believed', () => {
  for (const [name, key] of KEYS) {
    for (const pointerType of ['mouse', 'touch', 'pen']) assert.ok(asksForTurn({ button: 0, pointerType, ...key }), `${name}, a ${pointerType}`);
    for (const more of [{ ctrlKey: true }, { altKey: true }, { button: 2 }]) assert.ok(!asksForTurn({ button: 0, pointerType: 'mouse', ...key, ...more }), `${name} with ${JSON.stringify(more)}`);
    // (after Cmd and Tab a system may tell of the key for as long as the window is in front: then every drag would turn the picture)
    globalThis.document.hasFocus = () => true;
    try { assert.ok(!asksForTurn({ button: 0, pointerType: 'mouse', isTrusted: true, ...key }), `${name}: a stuck flag`); } finally { delete globalThis.document.hasFocus; }
  }
  assert.ok(!asksForTurn({ button: 0, pointerType: 'mouse' }) && !asksForTurn(null));
});

test('how far the picture stands from a stop goes by where the hand is, evenly: nothing within three degrees of it, the hand\'s own way from seven on, never back, and nowhere more than two and a half times as fast', () => {
  assert.equal(drawnTo(0), 0); assert.equal(drawnTo(HOLDS), 0); assert.equal(drawnTo(-PULLS), -PULLS); assert.equal(drawnTo(PULLS + 0.3), PULLS + 0.3);
  const step = 1e-4;
  let fast = 0;
  for (let d = -PULLS - 10 * step; d < PULLS + 10 * step; d += step) { const by = drawnTo(d + step) - drawnTo(d); assert.ok(by >= 0, `back at ${d}`); fast = Math.max(fast, by / step); }
  assert.ok(fast > 1.5 && fast < 2.5, `${fast.toFixed(2)} times as fast`);
  for (const d of [PULLS, -PULLS]) assert.ok(Math.abs((drawnTo(d) - drawnTo(d - Math.sign(d) * step)) / (Math.sign(d) * step) - 1) < 0.01, 'where it comes to the hand it goes at its pace');
});

test('on every chart that a hand turns, with Shift and with Cmd alike, the picture comes to rest at a stop, and stays there as it is let go', () => {
  for (const [sig, chart] of TURNED) for (const [name, key] of KEYS) {
    const S = turnable(sig, chart), by = aStop(S), says = `${sig} on ${chart}, ${name}`;
    const lift = turns(S, by + 1.4 * DEG, { key });
    assert.ok(Math.abs(S.turned - by) < 1e-6, `${says}: with the hand 1.4 degrees past the stop at ${deg(by)} the picture is at ${deg(S.turned)}`);
    lift(); S.frames(30);
    assert.ok(Math.abs(S.turned - by) < 1e-6 && !S.disc.moving() && S.disc.turnHand() === null, `${says}: it stays: ${deg(S.turned)}`);
  }
});

test('beside the stops the picture is where the hand has it, and what it took hold of is under it', () => {
  for (const [sig, chart] of [['*642', 'disc'], ['3333', 'klein'], ['*23i', 'soft'], ['442', 'plane'], ['*632', 'proj'], ['2222', 'riemann'], ['*22i', 'ring'], ['*532', 'globe'], ['*532', 'stereo']]) {
    const S = turnable(sig, chart), all = stopsOf(S), gaps = all.map((by, i) => ({ by, wide: (all[(i + 1) % all.length] - by + 2 * Math.PI) % (2 * Math.PI) })), { by, wide } = gaps.sort((a, b) => b.wide - a.wide)[0], to = wrapTurn(by + wide / 2);
    const c = middleOf(S), r = chart === 'ring' ? S.disc.euclidGeom().ringMid : 220, held = S.hold(round(c, 0.3, r));
    turns(S, to, { stay: 60 })(); S.frames(30);
    const [x, y] = held(), [u, v] = round(c, 0.3 + to, r);
    assert.ok(Math.abs(wrapTurn(S.turned - to)) < 1e-6 && Math.hypot(x - u, y - v) < 1e-3, `${sig} on ${chart}: the hand went ${deg(to)}, the picture ${deg(S.turned)}, and the place is ${Math.hypot(x - u, y - v).toFixed(3)} px from the hand`);
  }
});

test('it never leaps: a slow hand that goes by a stop has the picture stand and come after it, no faster than two and a half times its pace, and never back; and from beside a stop it glides there', () => {
  for (const [sig, chart] of [['*642', 'disc'], ['237', 'disc'], ['3333', 'uhp'], ['442', 'plane'], ['*532', 'globe']]) {
    const S = turnable(sig, chart), by = aStop(S), way = [];
    // (a quarter of a degree a picture, 15 a second)
    turns(S, by + 9 * DEG, { frames: Math.round((by + 9 * DEG) / (0.25 * DEG)), seen: () => way.push(S.turned) })();
    const steps = way.map((v, i) => v - (i ? way[i - 1] : 0)).slice(20), stood = way.filter((v) => Math.abs(v - by) < 1e-9).length;
    assert.ok(Math.max(...steps) < 0.62 * DEG && Math.min(...steps) > -1e-9, `${sig} on ${chart}: steps of ${deg(Math.min(...steps))} to ${deg(Math.max(...steps))} degrees where the hand goes 0.25`);
    assert.ok(stood >= 22, `${sig} on ${chart}: it stands at the stop for ${stood} pictures of the 24 in which the hand goes by it`);
  }
  // (the picture of 2*32 opens with a stop a degree beside it)
  const S = turnable('2*32', 'klein'), near = stopsOf(S).map(wrapTurn).sort((a, b) => Math.abs(a) - Math.abs(b))[0], way = [];
  assert.ok(Math.abs(near) > 0.3 * DEG && Math.abs(near) < HOLDS, `the nearest stop is ${deg(near)} from how it opens`);
  turns(S, Math.sign(near) * 1.8 * DEG, { frames: 9, seen: () => way.push(S.turned) });
  const most = Math.max(...way.map((v, i) => Math.abs(v - (i ? way[i - 1] : 0))));
  // (the first five px of a hand may be a tap, and come at once when it goes on: as in every drag)
  assert.ok(most < 0.8 * DEG && Math.abs(S.turned - near) < 1e-6, `it goes there by ${deg(most)} degrees a picture at the most, and is at ${deg(S.turned)}`);
});

test('a fast hand feels nothing of the stops, and one that comes to rest near one has the picture glide into it', () => {
  for (const [sig, chart] of [['*642', 'disc'], ['*532', 'globe'], ['442', 'plane']]) {
    // (three degrees a picture, 180 a second, over half a turn)
    const S = turnable(sig, chart), way = [], by = aStop(S) + Math.PI, start = by - 1.2 * DEG;
    const lift = turns(S, start, { frames: Math.round(start / (3 * DEG)), stay: 0, seen: () => way.push(S.turned) }), steps = way.map((v, i) => v - (i ? way[i - 1] : 0)).slice(8);
    assert.ok(Math.min(...steps) > 2.85 * DEG && Math.max(...steps) < 3.15 * DEG, `${sig} on ${chart}: steps of ${deg(Math.min(...steps))} to ${deg(Math.max(...steps))} degrees where the hand goes 3`);
    const from = S.turned, rest = [];
    for (let i = 0; i < 40; i++) { S.frames(); rest.push(S.turned); }
    const long = rest.findIndex((v) => Math.abs(v - by) < 1e-6), glide = rest.map((v, i) => Math.abs(v - (i ? rest[i - 1] : from)));
    assert.ok(long > 5 && long < 25 && Math.max(...glide.slice(2)) < 0.8 * DEG, `${sig} on ${chart}: it is at the stop after ${long} pictures, by ${deg(Math.max(...glide.slice(2)))} degrees a picture at the most`);
    lift(); S.frames(10); assert.ok(Math.abs(S.turned - by) < 1e-6);
  }
});

test('how far round a hand goes, drawn straight from one place to another: out of the circle the angle between the two, in it no faster than on it, and in so many steps the same as in one', () => {
  const R = 48, at = (r, a) => [r * Math.cos(a), r * Math.sin(a)], steps = (a, b, n) => Array.from({ length: n }, (_, i) => wentRound(a.map((v, k) => v + ((b[k] - v) * i) / n), a.map((v, k) => v + ((b[k] - v) * (i + 1)) / n), R)), sum = (all) => all.reduce((s, v) => s + v, 0);
  for (let i = 0; i < 60; i++) { const a = i / 9, b = a + Math.sin(i) * 1.2, r = 80 + 3 * i; assert.ok(Math.abs(wentRound(at(r, a), at(r, b), R) - (b - a)) < 1e-12, `outside: ${a} to ${b}`); }
  for (let i = 0; i < 200; i++) {
    const a = at(20 + ((37 * i) % 180), i), b = at(10 + ((53 * i) % 190), 1.7 * i), long = Math.hypot(a[0] - b[0], a[1] - b[1]), many = steps(a, b, 64);
    assert.ok(Math.abs(sum(many) - wentRound(a, b, R)) < 1e-9, `${i}: ${sum(many)} in steps, ${wentRound(a, b, R)} in one`); assert.ok(Math.max(...many.map(Math.abs)) <= (1 + 1e-9) * (long / 64 / R), `${i}: faster than on the circle`);
  }
  assert.equal(wentRound([3, 4], [3, 4], R), 0); assert.ok(Math.abs(wentRound([-200, 0], [200, 0], R)) < 1e-12, 'straight through the middle it goes no way round');
});

test('on every chart a hand that goes by close beside the middle, or through it, turns the picture no faster than on a circle of 48 px round that. (Nine px beside it, 12 px a picture, it went 45 degrees in one, and straight through it 96: until Fri 1 Jan 2027)', () => {
  const said = [], more = { pointerType: 'mouse', ...SHIFT };
  for (const [sig, chart] of TURNED) for (const [px, past] of [[12, 9], [12, 0], [24, 3], [6, 20]]) {
    const S = turnable(sig, chart), [x, y] = middleOf(S); let was = 0, most = 0;
    S.say('pointerdown', 1, [x - 198, y - past], more); S.frames(); for (let u = -198 + px; u <= 198; u += px) { S.say('pointermove', 1, [x + u, y - past], more); S.frames(); most = Math.max(most, Math.abs(S.turned - was)); was = S.turned; }
    if (!(most <= 1.15 * (px / 48) + 2 * DEG)) said.push(`${sig} on ${chart}, ${px} px a picture and ${past} beside the middle: ${deg(most)} degrees in one, where the circle has ${deg(px / 48)}`);
  }
  assert.deepEqual(said, []);
});

test('that circle goes by the picture, a sixth of its radius at the most: in the small Pattern beside the scissors, and on a phone, what a hand takes hold of near the middle stays under it as it goes round', () => {
  for (const [size, r] of [[[334, 328], 30], [[443, 771], 40], [[1200, 800], 52]]) for (const [sig, chart] of [['*642', 'disc'], ['442', 'plane'], ['332', 'lambert']]) {
    const S = turnable(sig, chart, { size }), by = (S.parts.pick.turnStops(...middleOf(S)).map(({ by }) => by).filter((by) => by > 40 * DEG).sort((a, b) => a - b)[0] ?? 90 * DEG) + 20 * DEG; turns(S, by, { r, stay: 20 })();
    assert.ok(Math.abs(wrapTurn(S.turned - by)) < 7 * DEG, `${sig} on ${chart}, ${size}: round by ${deg(by)} at ${r} px it turned by ${deg(S.turned)}`);
  }
});

test('a hand that is lifted in the middle of a glide leaves the picture to end it, and one that comes down stops it where it is', () => {
  const S = turnable('*642', 'disc'), by = aStop(S), lift = turns(S, by + 1.5 * DEG, { frames: 12, stay: 0 });
  lift(); assert.ok(S.disc.moving(), 'it is on its way'); S.frames(40);
  assert.ok(Math.abs(S.turned - by) < 1e-6 && !S.disc.moving(), `at ${deg(S.turned)}, and the stop at ${deg(by)}`);
  const T = turnable('*642', 'disc'); turns(T, by + 1.5 * DEG, { frames: 12, stay: 0 })(); T.frames(1);
  const at = T.turned; T.say('pointerdown', 1, [700, 300], { pointerType: 'mouse' }); T.frames(20);
  assert.ok(T.disc.turnHand() === null && T.turned === at, `it stays at ${deg(T.turned)}`);
});

test('a pattern with nothing to go by, and one that Play has slide, keep the fixed stops from where the hand began', () => {
  for (const [sig, chart, playing] of [['ii', 'ring', false], ['*642', 'disc', true]]) {
    const S = turnable(sig, chart); if (playing) S.parts.play = { ...S.parts.play, getPlay: () => ({ kind: 'go' }) };
    assert.ok(!S.parts.pick.turnStops(...middleOf(S))?.length, sig);
    turns(S, 1.5 * DEG + 45 * DEG)(); S.frames(30); assert.ok(Math.abs(S.turned - 45 * DEG) < 1e-6, `${sig}: ${deg(S.turned)}`);
    turns(S, 90 * DEG - 1.5 * DEG)(); S.frames(30); assert.ok(Math.abs(S.turned - 135 * DEG) < 1e-6, `${sig}: ${deg(S.turned)}`);
  }
  assert.ok(FIXED_STOPS.every(({ by }, i) => FIXED_STOPS.every((s, k) => k === i || Math.abs(wrapTurn(s.by - by)) > 2 * PULLS)), 'no two of them draw the picture at once');
});

test('what lies level is turned by no key: a drag with Shift or Cmd slides the band and a frieze\'s strip as any drag does', () => {
  for (const [sig, chart] of [['3333', 'band'], ['*22i', 'plane']]) for (const [name, key] of [['no key', {}], ...KEYS]) {
    const S = turnable(sig, chart), place = S.hold([640, 400]);
    S.say('pointerdown', 1, [640, 400], { pointerType: 'mouse', ...key }); S.frames();
    for (let i = 1; i <= 10; i++) { S.say('pointermove', 1, [640 - 8 * i, 400], { pointerType: 'mouse', ...key }); S.frames(); }
    S.frames(30);
    assert.ok(S.turned === 0 && Math.hypot(place()[0] - 560, place()[1] - 400) < 0.01, `${sig} on ${chart}, ${name}: the place under the hand is at ${place()}`);
  }
});

test('a click with either key is a click, and a second finger takes the picture from the first', () => {
  for (const [name, key] of KEYS) {
    const S = turnable('*642', 'disc'); let taps = 0; S.parts.play = { ...S.parts.play, playAt: () => { taps++; } };
    S.say('pointerdown', 1, [700, 300], { pointerType: 'mouse', ...key }); S.frames(3); S.say('pointerup', 1, [701, 300], { pointerType: 'mouse', ...key }); S.frames(3);
    assert.ok(taps === 1 && S.turned === 0 && !S.disc.moving(), `${name}: ${taps} taps, turned by ${S.turned}`);
  }
  const S = turnable('*642', 'disc'); turns(S, 20 * DEG, { pointerType: 'touch', stay: 0 }); S.say('pointerdown', 2, [500, 500], { pointerType: 'touch' });
  assert.ok(S.disc.twin() && S.disc.turnHand() === null, 'two fingers hold it');
});

test('a wheel that zooms about another place in the middle of such a drag moves the picture\'s middle, and the hand goes on by the stops of what stands there then', () => {
  const S = turnable('*642', 'disc'), c = middleOf(S); let asked = 0; const own = S.parts.pick.turnStops; S.parts.pick.turnStops = (...at) => { asked++; return own(...at); };
  turns(S, 12 * DEG, { stay: 10 }); assert.equal(asked, 1, 'once for a drag');
  for (let i = 0; i < 6; i++) { S.say('wheel', 0, [c[0] + 260, c[1] - 90], { deltaX: 0, deltaY: -4.000244, deltaMode: 0, wheelDeltaY: 120, metaKey: true }); S.frames(6); } S.frames(40);
  // (the hand goes on about the place of the pane that it began with, though the disc's own middle has gone from there)
  const at = S.turned, by = aStop(S, c), way = [at]; asked = 0;
  for (let i = 1, n = Math.ceil((by + 1.2 * DEG) / DEG); i <= n; i++) { S.say('pointermove', 1, round(c, 0.3 + 12 * DEG + ((by + 1.2 * DEG) * i) / n), { pointerType: 'mouse', ...SHIFT }); S.frames(); way.push(S.turned); }
  S.frames(30); assert.equal(asked, 1, 'and once more after the wheel');
  assert.ok(Math.abs(S.turned - at - by) < 1e-6, `the stop is at ${deg(by)} from how the wheel left it, and the picture at ${deg(S.turned - at)}`);
  assert.ok(Math.max(...way.slice(1).map((v, i) => Math.abs(v - way[i]))) < 2.5 * DEG, 'and it does not leap there');
});

test('where the deep camera tells the picture in another frame under such a drag, no sign is told in the old one, and the stops are asked for again', () => {
  // (past 16 times: page-camera.js, applyDeepShift. The two came together on Sun 27 Dec 2026)
  const S = turnable('*642', 'disc'), own = S.parts.pick.turnStops; let asked = 0; S.parts.pick.turnStops = (...at) => { asked++; return own(...at); };
  const by = aStop(S); turns(S, by); assert.ok(S.disc.turnSign(), 'the hand rests at a stop, and what stands upright is shown'); assert.equal(asked, 2);
  S.disc.reframe([1, 0, 0, 0, 1, 0, 0, 0, 1]); assert.equal(S.disc.turnSign(), null);
  S.say('pointermove', 1, round(middleOf(S), 0.3 + by + 0.5 * DEG), { pointerType: 'mouse', ...SHIFT }); S.frames(4); assert.equal(asked, 3);
});

test('a wheel with Shift turns a frieze\'s ring from its middle too, where there is no place of the strip', () => {
  const by = [0, 260].map((aside) => {
    const S = turnable('*22i', 'ring'), [x, y] = middleOf(S);
    for (let i = 0; i < 4; i++) { S.say('wheel', 0, [x + aside, y], { deltaX: 0, deltaY: 4.000244, deltaMode: 0, wheelDeltaY: -120, shiftKey: true }); S.frames(6); } S.frames(60);
    return S.turned;
  });
  assert.ok(Math.abs(by[0]) > 0.05 && Math.abs(by[0] - by[1]) < 1e-3, `turned by ${by.map((v) => v.toFixed(3))}`);
});
