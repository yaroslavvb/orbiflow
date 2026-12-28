// open-hand-disc.test.js — a hand on the Pattern where another stage shows it (src/disc.js, seenAs): what lies under a finger, a mouse, a pen, two fingers and a wheel stays under it, on every kind of surface that
// Unfold opens, from the flat tile on; and when the hand's call is over the disc is as it was before it, whatever happened there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { apart, clock, drag, notches, openSheet, patternOf, showsAs, stopsOn, swipe, twoFingers } from './_open-hand-helpers.js';
import { makeModel, parseSignature } from '../src/model.js';
import { enterDeepFromChart } from '../src/hyp-deep-zoom.js';

/** Surfaces of each kind, and Klein's disc; some of them reach under the strip of keys, and are drawn smaller for it. */
const SURFACES = [['3333'], ['3333', { chart: 'klein' }], ['*642'], ['oo'], ['442'], ['22i'], ['o'], ['**'], ['.'], ['*4.'], ['532'], ['3*2'], ['x']], TILES = [0, 0.3, 0.7, 0.95];
const round = (S, [x, y]) => { const { mid } = S.picture(); return [mid[0] + x, mid[1] + y]; };
const each = (what) => { for (const [sig, how = {}] of SURFACES) for (const tile of TILES) { const open = () => openSheet(sig, { tile, ...how }); what(open, open().m, `${sig}${how.chart ? ` in ${how.chart}` : ''} at ${tile}`); } };

test('what a finger, a pen or a mouse has hold of is under it still when it has gone 190 px', () => {
  each((open, m, says) => {
    // (a rosette with a point is turned about it, and is not slid)
    if (m.st.rosette && m.st.rosette !== '.') return;
    // (what lies open stays in sight, open-wall.js: the first copies of ∗642 end sooner. A ball goes all the way round)
    const k = says === '*642 at 0.3' ? 0.4 : 1;
    for (const pointerType of ['touch', 'pen', 'mouse']) {
      const S = open(), A = round(S, [-60 * k, 40 * k]), B = round(S, [110 * k, -50 * k]), held = S.under(A);
      drag(S, A, B, { pointerType });
      const [x, y] = S.at(held);
      // (a strip goes along itself alone)
      assert.ok(Math.abs(x - B[0]) < 0.01 && Math.abs(y - (m.st.frieze ? A[1] : B[1])) < 0.01, `${says}, ${pointerType}: it stands at ${x.toFixed(1)}, ${y.toFixed(1)}, and the hand is at ${B}`);
    }
  });
});

test('and what two fingers have hold of that slide, part and turn at once, as nearly as a slide, a zoom and a turn can have it', () => {
  each((open, m, says) => {
    if (m.st.rosette && m.st.rosette !== '.') return;
    const S = open(), A = [round(S, [-90, 0]), round(S, [70, m.st.frieze ? 0 : 20])], B = [round(S, [-130, m.st.frieze ? 0 : -40]), round(S, [120, m.st.frieze ? 0 : 60])], held = A.map(S.under);
    twoFingers(S, A, B);
    // (on the plane that is all there is to it. On the disc and on the globe two places so far apart go not quite so: half a px, as on the Pattern itself, below)
    held.forEach((p, i) => { const off = apart(S.at(p), B[i]); assert.ok(off < (m.kind === 'E' ? 0.01 : 0.75), `${says}: finger ${i + 1} is ${off.toFixed(2)} px off what it held`); });
    assert.ok(S.page.view.patZoom > 1.5, `${says}: they have parted, and it is ${S.page.view.patZoom} times as large`);
  });
});

test('a wheel brings it nearer about the pointer, and farther; the globe about its middle and a rosette about its point, as the Pattern has them', () => {
  each((open, m, says) => {
    for (const n of [3, -2]) {
      // (a rosette's point stands in the middle of the picture for good: his note of Sun 6 Dec 2026, 16:00. Until Fri 25 Dec a zoom beside it took it along, here and on the Pattern)
      const S = open(), P = m.kind === 'S' ? round(S, [0, 0]) : round(S, [90, m.st.frieze ? 0 : -70]), stays = m.st.rosette && m.st.rosette !== '.' ? round(S, [0, 0]) : P, held = S.under(stays);
      notches(S, n, P);
      assert.ok(n > 0 ? S.page.view.patZoom > 1.4 : S.page.view.patZoom < 0.8, says);
      assert.ok(apart(S.at(held), stays) < 0.01, `${says}: ${n} notches took it ${apart(S.at(held), stays).toFixed(1)} px away`);
    }
  });
});

/** What a hand can do with a picture: each of them on the open tile, and the same on the Pattern in the same pane at the end of Unfold. */
const at = (x, y) => [40 + 600 + x, 60 + 400 + y];
const HANDS = {
  'a finger that lets go as it runs': (S) => { drag(S, at(-60, 40), at(110, -50), { stay: 0 })(); S.frames(150); },
  'a mouse that does': (S) => { drag(S, at(-60, 40), at(110, -50), { stay: 0, pointerType: 'mouse' })(); S.frames(150); },
  'two fingers that slide, part, turn and let go': (S) => { twoFingers(S, [at(-90, 0), at(70, 20)], [at(-130, -40), at(120, 60)], { stay: 0 })(); S.frames(150); },
  'a mouse with Shift, which turns it': (S) => { drag(S, at(-90, 0), at(20, -100), { pointerType: 'mouse', shiftKey: true })(); S.frames(40); },
  "a mouse's wheel": (S) => notches(S, 3, at(90, -70)),
  'a swipe on a trackpad': (S) => { swipe(S, 14, 9, -5, at(50, 60)); S.frames(60); },
  "Safari's two fingers on a trackpad": (S) => {
    const turnedBy = (k) => ({ scale: 1 + 0.03 * k, rotation: 2 * k });
    S.say('gesturestart', 0, at(60, 30), turnedBy(0));
    for (let k = 1; k <= 12; k++) { S.say('gesturechange', 0, at(60, 30), turnedBy(k)); S.frames(); }
    S.say('gestureend', 0, at(60, 30), turnedBy(12)); S.frames(240);
  },
};

test('it is the Pattern’s own hand: whatever it does, with its run, the Pattern stands as after the same hand at the end', () => {
  for (const [sig, how = {}] of SURFACES) for (const [name, hand] of Object.entries(HANDS)) {
    // (so late that the disc and the globe are as large as they will be: the globe is that at the very end alone. And where the tile does not lie in the middle of the Pattern, a place that is held on it is
    // where it was held in the Pattern once nothing is left of the eye's way)
    const late = { tile: /^(532|3\*2|x|oo|\*642|22\*3)$/.test(sig) ? 1 - 1e-9 : 0.95, ...how }, S = openSheet(sig, late), E = openSheet(sig, late);
    E.toEnd(); E.frames(2);
    hand(S); hand(E);
    const a = S.stands(), b = E.stands(), off = Math.max(...a.view.map((v, i) => Math.abs(v - b.view[i])), Math.abs(a.zoom - b.zoom), ...a.off.map((v, i) => Math.abs(v - b.off[i])));
    assert.ok(off < 1e-9 && a.root === b.root, `${sig}, ${name}: they are ${off} apart`);
    assert.ok(!S.disc.moving() && !S.disc.hasHand(), `${sig}, ${name}: and it is over`);
  }
});

test('a turn with Shift comes to rest where what is seen on the open disc stands upright, by what of it is in the pane: where the Pattern does that shows the same places as large', () => {
  // (until Sun 27 Dec 2026 it went by what was out of the pane too: a small tile is drawn large, and its disc is larger than the pane)
  const pane = { size: [1357, 908], corner: [0, 0], picks: true };
  for (const sig of ['*237', '3333', '2223', 'ooo']) {
    const P = openSheet(sig, { tile: 0.7, ...pane }); P.toEnd(); P.frames(40);
    for (const tile of [0, 0.3]) for (const way of [[90, -120], [-140, 40]]) {
      const S = openSheet(sig, { tile, ...pane }); drag(S, [679, 454], [679 + way[0], 454 + way[1]], { stay: 0 })(); S.frames(150);
      const a = stopsOn(S), b = stopsOn(showsAs(P, S));
      assert.ok(a.length > 3 && a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 0.05), `${sig} at ${tile}: ${a.map((v) => v.toFixed(1))} there, and ${b.map((v) => v.toFixed(1))} on the Pattern that shows the same`);
    }
  }
});

test('a finger or a mouse that only rests while the copies come, and the picture is drawn smaller, does not slide it, and its lift throws nothing', () => {
  for (const [sig, how = {}] of [['3333'], ['3333', { chart: 'klein' }], ['*642'], ['442'], ['o'], ['532']]) for (const pointerType of ['touch', 'mouse']) for (const goesOn of [false, true]) {
    const S = openSheet(sig, how), A = round(S, [130, -80]), was = S.stands(), { r } = S.picture(), says = `${sig}, ${pointerType}`;
    S.say('pointerdown', 1, A, { pointerType });
    for (let k = 1; k <= 40; k++) { S.way(0, (0.75 * k) / 40); S.frames(); }
    assert.ok(S.disc.hasHand() && (S.m.kind === 'E' || S.picture().r < 0.99 * r), `${says}: it is held, and drawn smaller`);
    if (goesOn) {
      // (what is under it by now is what it has hold of. A mouse's last px was told as the place that it had come down on, and with its next the picture would leap back to that)
      const held = S.under(A), B = [A[0] + 24, A[1] + 9];
      for (let k = 1; k <= 8; k++) { S.say('pointermove', 1, [A[0] + 3 * k, A[1] + (9 * k) / 8], { pointerType }); S.frames(); }
      S.frames(20);
      assert.ok(apart(S.at(held), B) < 0.01, `${says}: when it goes on, ${apart(S.at(held), B).toFixed(2)} px off`);
      continue;
    }
    S.say('pointerup', 1, A, { pointerType }); S.frames(60);
    assert.deepEqual([S.stands(), S.print.hand, S.disc.moving()], [was, null, false], `${says}: it has not been slid, nor thrown`);
  }
});

/** All that a disc says of how it stands. */
const saysOf = (D) => {
  const { chart, uhpAngle, sphereChart, euclidChart, lockY, zoom, scaleE, kind } = D;
  return structuredClone({
    chart, uhpAngle, sphereChart, euclidChart, lockY, zoom, scaleE, rect: D.rect(), cx: D.cx(), cy: D.cy(), Rpx: D.Rpx(), RpxBase: D.RpxBase(), fitW: D.fitW(), off: D.viewOffset(), placed: D.placed(), deep: D.deep(), half: D.halfE(),
    places: [[10, 20], [290, 290], [400, 330]].map(([x, y]) => D.toPoint(x, y)), geom: kind === 'H' ? D.hypGeom() : kind === 'S' ? D.sphereGeom() : D.euclidGeom(), elsewhere: D.isElsewhere(),
  });
};
/** A picture elsewhere: a pane that stands aside of the disc's own, twice as large, with its middle not in the middle. */
const SEEN = { left: 40, top: 60, width: 1200, height: 800, openW: 900, x: 430, y: 370, r: 640, chart: 'klein', zoom: 1.7 };
const DISCS = [['3333', 'disc'], ['3333', 'disc', 'deep'], ['3333', 'uhp'], ['3333', 'band'], ['532', 'peirce'], ['532', 'globe'], ['442', 'riemann'], ['442', 'plane'], ['22i', 'ring'], ['22i', 'plane'], ['*4.', 'plane']];
function discOf(sig, chart, laid, deep) {
  const m = makeModel(parseSignature(sig)), D = patternOf(m, { size: [580, 580], chart, zoom: 1.7, off: [0.2, -0.1] });
  if (chart === 'uhp') D.setChart(chart, 0.4);
  // (past 16 times it has a camera of its own: hyp-deep-zoom.js)
  if (deep) D.setDeep(enterDeepFromChart(D.hypGeom(), 580, 580, Math.log(20)).deep);
  D.lockY = chart === 'plane' && !!m.st.frieze;
  // (laid for the picture that the figure wears, torus-print.js: the Pattern's own middle is put aside)
  if (laid) { D.putAside(); D.setChart(m.kind === 'E' ? 'plane' : m.kind === 'S' ? 'projdisc' : 'disc', 0); D.setZoom(3); }
  return D;
}

test('for the time of the call the disc is the picture as it is seen there, on a disc, on the globe or on the plane, whichever chart he has it in', () => {
  for (const [sig, chart, deep = ''] of DISCS) for (const laid of [false, true]) {
    const D = discOf(sig, chart, laid, deep), says = `${sig} in ${chart} ${deep}${laid ? ', laid for a picture of its own' : ''}`, { scaleE } = patternOf(makeModel(parseSignature(sig)), { size: [1200, 800], openW: 900, chart: 'plane', zoom: 1.7 });
    let ran = 0;
    D.seenAs(SEEN, () => {
      ran++;
      assert.equal(D.isElsewhere(), true); assert.deepEqual(D.rect(), { left: 40, top: 60, width: 1200, height: 800 }, says);
      assert.ok(Math.abs(D.cx() - 430) < 1e-9 && Math.abs(D.cy() - 370) < 1e-9, `${says}: its middle is at ${D.cx()}, ${D.cy()}`);
      assert.deepEqual([D.chart, D.sphereChart, D.euclidChart, D.lockY, D.deep()], [D.kind === 'H' ? 'klein' : D.chart, D.kind === 'S' ? 'globe' : D.sphereChart, D.kind === 'E' ? 'plane' : D.euclidChart, D.euclidSubtype === 'frieze' && D.kind === 'E', null], says);
      if (D.kind === 'E') assert.ok(Math.abs(D.scaleE / scaleE - 1) < 1e-12, `${says}: a px of it is a px of the Pattern`); else assert.equal(Math.round(D.Rpx()), 640, says);
      const mid = D.toPoint(430, 370);
      assert.ok(Math.hypot(mid.p[0], mid.p[1]) < 1e-12, says);
      // (a hand's call may call on the stage's hand again)
      D.seenAs({ ...SEEN, x: 0, y: 0 }, () => { ran++; assert.equal(D.cx(), 430); });
    });
    assert.equal(ran, 2, says);
  }
});

test('and after it the disc is as it was, its place, its chart, what is put aside and its lock too; and so it is where the hand’s call threw', () => {
  for (const [sig, chart, deep = ''] of DISCS) for (const laid of [false, true]) for (const throws of [false, true]) {
    const D = discOf(sig, chart, laid, deep), was = saysOf(D), says = `${sig} in ${chart} ${deep}${laid ? ', laid' : ''}${throws ? ', thrown' : ''}`;
    const act = () => { D.setChart('disc', 1); D.lockY = !D.lockY; D.invalidateRect(); D.rect(); D.pointer({ type: 'pointerdown', pointerId: 4, pointerType: 'touch', clientX: 300, clientY: 300, button: 0, timeStamp: clock.now, preventDefault() {} }); if (throws) throw new Error('in the hand’s call'); return 'done'; };
    if (throws) assert.throws(() => D.seenAs(SEEN, act), /in the hand/); else assert.equal(D.seenAs(SEEN, act), 'done');
    const now = saysOf(D);
    for (const key of Object.keys(was)) assert.deepEqual(now[key], was[key], `${says}: ${key}`);
  }
});

test('what the hand brings nearer and shifts is the Pattern as it is to stand at the end, and not the picture that the disc is laid for', () => {
  for (const [sig, chart] of [['3333', 'disc'], ['*4.', 'plane']]) for (const laid of [false, true]) {
    const D = discOf(sig, chart, laid), was = saysOf(D), says = `${sig}${laid ? ', laid' : ''}`;
    let off = null;
    D.seenAs(SEEN, () => { D.setZoomAbout(3.4, 700, 200); off = D.viewOffset(); });
    assert.deepEqual(D.placed().off, off, says); assert.ok(Math.hypot(off[0] - 0.2, off[1] + 0.1) > 0.1, says);
    if (laid) { for (const key of ['zoom', 'cx', 'cy', 'Rpx', 'scaleE', 'off', 'chart']) assert.deepEqual(saysOf(D)[key], was[key], `${says}: ${key}`); assert.deepEqual(D.viewOffset(), [0, 0]); } else { assert.equal(D.zoom, 3.4, says); assert.deepEqual(D.viewOffset(), off, says); }
    D.takeBack(3.4);
    assert.deepEqual(D.viewOffset(), off, `${says}: and so it stands when it is the Pattern’s again`);
  }
});

test('a pane that has moved meanwhile is looked for again, after the hand’s call as before it', () => {
  const m = makeModel(parseSignature('3333')), S = openSheet('3333');
  const { disc } = S, canvas = disc.canvas, place = { left: 0, top: 0, width: 580, height: 580 };
  canvas.getBoundingClientRect = () => ({ ...place });
  disc.resize(); place.left = 33; disc.invalidateRect();
  disc.seenAs(SEEN, () => assert.equal(disc.rect().left, 40));
  assert.equal(disc.rect().left, 33); assert.equal(m.kind, 'H');
});
