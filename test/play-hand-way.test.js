// What a hand leaves of Play's way: a hand turns the picture under Play, drags it aside or swipes, and lets go. Where Play goes then is what the lit dot of its dial, the address and the next press on Play say (src/play-carry.js, src/play-dial.js, src/play-told.js, src/play-stop.js).
//
// His note of Sun 27 Dec 2026, 20:27, "I select the dot to go to the next six center", and of Tue 8 Dec, 13:35: "Every time I press play and stop, it starts scrolling in a different direction". Until Wed 30 Dec 2026 the dot of before was lit on the disc and the planes, up to half a round from where Play went,
// and a page that was opened again took the nearest copy of the line. (QUEUE.md, item 72. On a ball the dial and the address say it since the day before: test/play-ball.test.js)
//
// The class (principle 0): the hyperbolic plane in each chart where a way may lie at any angle, and on the band; the planes, the strips and the balls; the page's own line, each dot and each way of the list; a turn, a drag, a drag far aside, and a flick. That the page itself writes these words and reads
// them: test/play-way-link.test.js.
//
// A way of the list has a name, and until Thu 31 Dec 2026 it kept that whatever a swipe had done: ∗642 round ∗6, 532 round P5 and oo along o₁ all went on at −56 degrees after one, and the list lit the old name (QUEUE.md, item 72). Whether Play goes along a way is told here by the surface's group: support/along-way.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlayRig, kindsOf, bring } from './support/play-rig.js';
import { goesAlong } from './support/along-way.js';
import { computePlayDirDeg } from '../src/play-meters.js';
import { pathOf, pathTokens } from '../src/play-path.js';
import { isAlong, wayOf } from '../src/play-told.js';
import { applyView, viewToken } from '../src/model.js';
import { apply3, norm3, transpose3 } from '../src/gl-math.js';
import { TC_PERIOD } from '../src/tc-store.js';

const apart = (a, b) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);
/** Some numbers by lot, the same at every run. */
function lot(seed) { let s = seed; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; }
const go = ({ ctrl }, dir, rate = 1) => { ctrl.setPath({ rate, dir }, true); assert.equal(ctrl.goOn(true), true); return ctrl.getPlay(); };
const goes = ({ m, ctrl }) => computePlayDirDeg({ kind: 'go', ...ctrl.getPlay() }, m.kind);
/** The dot that is lit, as the card has it (path-dial.js, reading): the angle that it stands at. */
function litOf({ ctrl }) {
  const { ticks, tickPoints, lit } = ctrl.pathDial(), { dir } = ctrl.getPath(), at = lit ?? ticks.reduce((best, x) => (apart(x, dir) < apart(best, dir) ? x : best));
  return tickPoints.find(({ deg }) => deg === at);
}
const HANDS = { turn: { turn: 0.7 }, 'turn back': { turn: -2.4 }, drag: { far: 0.35, way: 0.9 }, both: { turn: 0.7, far: 0.35, way: 0.9 } }, FLICK = [-0.6, 0.8];
const hand = (rig, by) => { if (by === 'flick') rig.flick(FLICK); else rig.drag(HANDS[by]); rig.run(90); };

test('after a hand the path has the angle at which Play goes, and the dot that is lit stands there: on the disc, in Klein\'s and the radial views, and on the planes; a dot of its own where no other is', () => {
  let rides = 0, own = 0;
  for (const [sig, mid, charts] of [['*642', 'k0', ['disc', 'klein', 'log', 'equi']], ['3333', 'f0', ['disc']], ['*237', 'k2', ['disc']], ['23i', 'f1', ['disc']], ['732', 'f0', ['disc', 'klein']], ['oo', null, ['disc']], ['442', 'f0', ['plane', 'proj']], ['*632', 'f0', ['plane']], ['2222', 'f0', ['plane']], ['o', null, ['plane']], ['xx', null, ['plane']], ['2*i', 'f0', ['plane', 'ring']], ['ix', null, ['plane']]]) for (const chart of charts) {
    const make = () => { const rig = createPlayRig(sig, { chart }); if (mid) bring(rig.m, kindsOf(rig.m).find((x) => x.id === mid).p); return rig; }, dots = make().ctrl.pathLineTicks();
    for (const by of [...Object.keys(HANDS), 'flick']) for (const dir of [dots[0], dots[Math.floor(dots.length / 3)]]) for (const rate of [1, -2]) {
      const rig = make(), what = `${sig} ${chart}, ${dir} at ${rate}, ${by}`; go(rig, dir, rate); rig.run(60); assert.equal(rig.ctrl.getPath().dir, dir, `${what}: as long as no hand has moved it`);
      hand(rig, by); const says = rig.ctrl.getPath().dir, at = goes(rig) + (rate < 0 ? 180 : 0), lit = litOf(rig);
      assert.ok(apart(at, says) <= 0.76, `${what}: Play goes at ${at.toFixed(1)}, and the path says ${says}`);
      assert.ok(lit && apart(lit.angle, at) <= 0.6, `${what}: Play goes at ${at.toFixed(1)}, and the dot at ${lit?.angle} is lit`);
      rides++; if (rig.ctrl.pathTicks().includes(says) && !make().ctrl.pathTicks().includes(says)) own++;
      // (Reload brings the picture home, and Play goes by the dot that he chose)
      rig.ctrl.asChosen(); assert.equal(rig.ctrl.getPath().dir, dir, `${what}: as he chose it`);
    }
  }
  assert.ok(rides > 300 && own > 100, `${rides} rides, ${own} of them to where no dot had been`);
});

test('the dial, the number and the next press go by a swipe while the picture still runs on from it: on the disc and on the planes, both ways round', () => {
  let rides = 0;
  for (const [sig, charts] of [['442', ['plane', 'proj']], ['*632', ['plane']], ['2222', ['plane']], ['o', ['plane']], ['4*2', ['plane']], ['3333', ['disc', 'klein']], ['*642', ['disc', 'log']], ['732', ['disc']]]) for (const chart of charts) for (const at of [20, 62, 137, 251, 318]) for (const rate of [1, -2]) {
    const rig = createPlayRig(sig, { chart }), dots = rig.ctrl.pathLineTicks(), dir = dots[1], a = (at * Math.PI) / 180, what = `${sig} ${chart}, ${dir} at ${rate}, swiped to ${at}`; go(rig, dir, rate); rig.run(40); rig.flick([Math.cos(a), Math.sin(a)], false);
    const says = rig.ctrl.getPath().dir + (rate < 0 ? 180 : 0), lit = litOf(rig); assert.ok(apart(goes(rig), at) < 10 && apart(says, goes(rig)) <= 0.51, `${what}: Play goes at ${goes(rig)}, and the path says ${says}`);
    assert.ok(lit && apart(lit.angle + (rate < 0 ? 180 : 0), at) < (rig.m.kind === 'E' ? 10 : 25), `${what}: the dot at ${lit?.angle} is lit`);
    // (his key, pressed twice while it runs)
    rig.ctrl.stopPlay(); rig.ctrl.goOn(true); assert.ok(apart(goes(rig), at) < (rig.m.kind === 'E' ? 1e-6 : 25), `${what}: stopped and set going it goes at ${goes(rig)}`); rides++;
  }
  assert.equal(rides, 110);
});

test('an angle that means a line beside it keeps its number while no hand is at the picture, and its line is lit; and Left and Right of a strip change places as a swipe turns it about', () => {
  for (const [sig, dir, line] of [['333', 17, 30], ['*632', 47, 60], ['442', 100, 90]]) { const rig = createPlayRig(sig); go(rig, dir); rig.run(400); assert.equal(rig.ctrl.getPath().dir, dir); assert.ok(apart(litOf(rig).angle, line) < 1e-6 && apart(goes(rig), line) < 0.06, `${sig} ${dir}: ${JSON.stringify(litOf(rig))}`);
    // (nor when it is told to go the other way along it)
    rig.ctrl.setPath({ rate: -1, dir }); rig.run(100); assert.equal(rig.ctrl.getPath().dir, dir); assert.ok(apart(goes(rig), line + 180) < 0.06, `${sig} ${dir}, turned round: ${goes(rig)}`); }
  // (an angle on no line of the disc: Play goes straight that way, and it has a dot of its own)
  { const rig = createPlayRig('3333'); go(rig, 7); rig.run(60); const lit = litOf(rig); assert.ok(lit.deg === 7 && !lit.line && apart(goes(rig), 7) < 0.1, JSON.stringify(lit)); }
  for (const sig of ['2*i', 'ii', 'ix', '*ii', '22i']) for (const chart of ['plane', 'ring']) for (const [dir, way, then] of [['cw', [-1, 0], 'ccw'], ['ccw', [1, 0], 'cw'], ['cw', [1, 0], 'cw'], [0, [-1, 0], 180], [180, [1, 0], 0]]) {
    const rig = createPlayRig(sig, { chart }); go(rig, dir); rig.run(30); rig.flick(way);
    assert.ok(rig.ctrl.getPlay().t[0] * way[0] > 0 && rig.ctrl.getPath().dir === then, `${sig} ${chart}, ${dir}, swiped ${way[0] > 0 ? 'right' : 'left'}: ${rig.ctrl.getPath().dir}`);
  }
});

test('the half-plane\'s dial has the four points of the compass, and by any other angle, from an address or from another chart, one dot more, which is lit where Play goes; a band\'s and a strip\'s has two, and the right one is lit', () => {
  // (until Thu 31 Dec 2026 the nearest of the four was lit, up to 45 degrees beside it)
  let rides = 0;
  for (const sig of ['*642', '3333', '23i', 'oo', 'of']) for (const dir of [0, 20, 90, 130, 200, 290]) for (const chart of ['uhp', 'disc']) {
    const rig = createPlayRig(sig, { chart }); go(rig, dir); rig.run(20); if (chart !== 'uhp') { rig.take('uhp'); rig.run(20); }
    const lit = litOf(rig), ticks = rig.ctrl.pathTicks(), what = `${sig}, ${dir} from the ${chart}`; assert.ok(lit && apart(lit.angle, goes(rig)) <= 0.6, `${what}: Play goes at ${goes(rig)}, and the dot at ${lit?.angle} is lit`);
    assert.deepEqual(ticks.filter((deg) => deg !== dir || deg % 90 === 0), [0, 90, 180, 270], what); rides++;
  }
  assert.equal(rides, 60);
  // (and where there are two, straight up and down are as near to the one as to the other)
  for (const [sig, chart] of [['*642', 'band'], ['23i', 'band'], ['ff', 'ring'], ['ii', 'plane'], ['2*i', 'ring']]) for (const dir of [90, 270, 100, 260, 40]) for (const rate of [1, -1]) {
    const rig = createPlayRig(sig, { chart }); go(rig, dir, rate); rig.run(20); const lit = litOf(rig), at = goes(rig) + (rate < 0 ? 180 : 0); assert.deepEqual(rig.ctrl.pathTicks(), [0, 180]);
    assert.ok(apart(lit.angle, at) < 0.6, `${sig} ${chart}, ${dir} at ${rate}: Play goes at ${goes(rig)}, and the dot at ${lit.angle} is lit`);
  }
});

/** Every kind of surface, with the chart, for the tests below. */
const VIEWS = [['*642', 'disc'], ['*642', 'klein'], ['*642', 'log'], ['3333', 'disc'], ['oo', 'disc'], ['*237', 'disc'], ['732', 'disc'], ['23i', 'disc'], ['of', 'disc'], ['*552', 'disc'], ['2*32', 'disc'], ['*642', 'band'], ['3333', 'band'], ['442', 'plane'], ['*632', 'plane'], ['4*2', 'plane'], ['xx', 'plane'], ['o', 'plane'], ['442', 'proj'],
  ['2*i', 'plane'], ['ix', 'plane'], ['ii', 'ring'], ['532', 'globe'], ['*532', 'globe'], ['432', 'stereo'], ['*225', 'globe'], ['x', 'globe'], ['532', 'peirce']];
/** What a person does while Play goes along a way of the list, at the angle `at` on the screen. */
const rad = (deg) => (deg * Math.PI) / 180, aim = (deg) => [Math.cos(rad(deg)), Math.sin(rad(deg))];
const STROKES = {
  'a flick across': (rig, at) => rig.flick(aim(at + 100)),
  'a flick the other way': (rig, at) => rig.flick(aim(at + 176)),
  'a flick across and one back': (rig, at) => { rig.flick(aim(at + 100)); rig.run(60); rig.flick(aim(at)); },
  'a flick that still runs on': (rig, at) => rig.flick(aim(at + 100), false),
  'a slow drag': (rig, at) => rig.drag({ far: 0.3, way: rad(at + 70) }),
  'a drag that comes back': (rig, at) => { for (const to of [70, 250]) rig.drag({ far: 0.5, way: rad(at + to) }); },
  'a pause': (rig) => rig.drag({}),
  'a turn right round': (rig) => rig.drag({ turn: -2.4 }),
  'two fingers': (rig, at) => { rig.setZoom(1.7); rig.drag({ turn: 0.25, far: 0.15, way: rad(at + 40) }); },
};
const isSame = (a, b) => !!a && !!b && Math.hypot(...a.map((v, i) => v - b[i])) < 1e-4;
/** One way of each kind that the list has, and each of the two that undo each other. */
const oneOfEach = (rig) => { const seen = new Set(); return rig.ctrl.pathWays().map((w) => w.id).filter((id) => { const kind = id.replace(/\..*/, ''); return !seen.has(kind) && seen.add(kind); }); };
/** Play goes along a way of the list and a hand has been at it: { rig, id, by, says: what the path says since }. strokes(n): those of the nth way. */
function* stroked(views, strokes) {
  let n = 0;
  for (const [sig, chart] of views) for (const id of oneOfEach(createPlayRig(sig, { chart }))) for (const by of strokes(n++)) {
    const rig = createPlayRig(sig, { chart }); go(rig, id); rig.run(70); STROKES[by](rig, goes(rig) ?? 0); rig.run(150);
    yield { rig, id, by, sig, chart, says: rig.ctrl.getPath().dir, what: `${sig} ${chart}, ${id}, ${by}` };
  }
}

test('a way of the list has its name lit for as long as Play goes along it, whichever copy a hand has brought it to, and no longer: after a swipe off it the path is an angle, and that is where Play goes', () => {
  // (each way of a kind under a flick across, one of the other three flicks, and three of the hands that throw nothing, by turns)
  const flicks = Object.keys(STROKES).slice(1, 4), others = Object.keys(STROKES).slice(4), still = ['a pause', 'a turn right round'], seen = { rides: 0, named: 0, led: 0, unknown: 0 }, across = { H: 0, E: 0, S: 0 };
  for (const { rig, id, by, sig, says, what } of stroked([...VIEWS, ['442', 'riemann'], ['*632', 'riemann'], ['*2223', 'disc'], ['fx', 'disc'], ['o3', 'disc'], ['*7.', 'plane']], (n) => ['a flick across', flicks[n % 3], ...[0, 1, 2].map((k) => others[(n + k) % others.length])])) {
    seen.rides++; const isOn = goesAlong(rig, typeof says === 'string' ? says : id); if (isOn === null) seen.unknown++;
    if (typeof says === 'string') { assert.notEqual(isOn, false, `${what}: ${says} is lit, and Play goes along another line`); seen.named++; continue; }
    // (the cut that o∗∞'s list has beside its mirror is one line from one place and another from the next: play-way-near.js, cutLineNear)
    if (`${sig} ${id}` !== 'of cut.1') assert.notEqual(isOn, true, `${what}: Play goes along it, and the path says ${says}`);
    assert.ok(!still.includes(by), `${what}: that leaves the way as it was, and the path says ${says}`);
    const lit = litOf(rig); assert.ok(apart(goes(rig), says) <= 0.76 && lit && apart(lit.angle, goes(rig)) <= 0.76, `${what}: Play goes at ${goes(rig)}, the path says ${says}, and the dot at ${lit?.angle} is lit`);
    seen.led++; if (by === 'a flick across') across[rig.m.kind]++;
  }
  assert.ok(seen.rides > 330 && seen.named > 240 && across.H > 20 && across.S > 10 && seen.unknown < 0.05 * seen.rides, JSON.stringify({ ...seen, across }));
});

test('a way that has no line in this view has its name for as long as Play goes along the page\'s own line for it, and a swipe puts that name out too: round a mirror\'s corner at infinity on the disc, and along the half-plane\'s horocycle there', () => {
  // (until the evening of Thu 31 Dec 2026 a swipe left that name lit, and a press on it was a dead one: Play went on as the swipe had it)
  for (const [sig, chart, then] of [['*23i', ''], ['*iii', ''], ['22*i', ''], ['o*i', ''], ['333*i', ''], ['*642', 'uhp', 'disc']]) {
    const rig = createPlayRig(sig, { chart }), { ctrl } = rig, says = () => ctrl.getPath().dir; go(rig, 'horo'); rig.run(60); if (then) { rig.take(then); rig.run(60); } assert.equal(says(), 'horo', sig); rig.drag({ far: 0.3, way: 1, turn: 0.4 }); rig.run(90); assert.equal(says(), 'horo', `${sig}, after a drag`);
    rig.flick(aim((goes(rig) ?? 0) + 100)); rig.run(150); const at = goes(rig), lit = litOf(rig); assert.ok(typeof says() === 'number' && lit && apart(lit.angle, at) < 0.76 && apart(says(), at) < 0.76, `${sig}, after a swipe: ${says()}, Play goes at ${at}, and the dot at ${lit?.angle} is lit`);
    ctrl.stopPlay(); ctrl.goOn(true); rig.run(30); assert.ok(typeof says() === 'number' && apart(goes(rig), at) < 0.2, `${sig}, stopped and set going: ${says()}, ${goes(rig)}`);
    ctrl.setPath({ rate: 1, dir: 'horo' }); rig.run(200); assert.ok(says() === 'horo' && apart(goes(rig), at) > 5, `${sig}, pressed again: ${says()}, and Play goes at ${goes(rig)}, and went at ${at}`);
  }
});

test('a sheet of a ball that slides by an angle turns about nothing, and so it goes along no way of the ball; under the turns of a name it does', () => {
  for (const chart of ['mercator', 'peirce']) {
    const rig = createPlayRig('532', { chart }), ride = (dir) => { rig.ctrl.clearPlay(); return { ...go(rig, dir) }; }, slides = ride(40), five = ride('orbit.5'), three = ride('orbit.3');
    assert.ok(slides.pan && !slides.axis && five.axis && three.axis, chart); assert.deepEqual([slides, five, three].map((q) => isAlong(rig.m, q, five)), [false, true, false], chart);
  }
});

test('a link that says a name and which copy of its way it is, as this page and Orbiflow Mini write it, has the name lit, wherever a hand had the picture', () => {
  // (of a mirror that runs up a cusp nobody finds a length, and for one of ∗22222 once eleven times its own: told by their lengths they were no copies of themselves)
  let rides = 0;
  for (const [sig, ids] of [['*23i', ['mirror.0', 'mirror.1', 'mirror.2', 'glide']], ['*iii', ['mirror.0']], ['*22222', ['mirror.3']], ['*22*', ['mirror.2']], ['2f*', ['mirror']], ['*642', ['mirror.1', 'glide']], ['oo', ['handle.1']], ['*532', ['mirror.1']], ['*632', ['mirror.0']], ['4*2', ['glide.0']]]) for (const id of ids) for (const [turn, far, way] of [[0, 0, 0], [0.9, 0.3, 2.4], [-1.7, 0.6, 5.1]]) {
    const rig = createPlayRig(sig), other = createPlayRig(sig), { m, ctrl } = rig; go(rig, id); rig.run(10); rig.drag({ turn, far, way }); rig.run(20); const told = wayOf(ctrl.getPlay(), m, null), what = `${sig}, ${id}, turned by ${turn} and dragged by ${far}`;
    if (ctrl.getPlay().blend) continue;                                      // (it goes round a cusp by itself, along another line)
    rides++; assert.equal(ctrl.getPath().dir, id, what);
    applyView(other.m, viewToken(m)); other.ctrl.setPath({ rate: 1, dir: id, way: told }, true); other.ctrl.goOn(true); other.run(4);
    assert.ok(isSame(wayOf(other.ctrl.getPlay(), other.m, null), told), `${what}: it opens along ${told}`); assert.equal(other.ctrl.getPath().dir, id, what);
  }
  assert.ok(rides > 30, `${rides} rides`);
});

test('and so it has where Play has gone on for some seconds, with no hand at all too: on a surface of four handles, along a mirror whose length is found three times over from one place and five times from the next, and along one that runs into a funnel', () => {
  // (until the afternoon of Thu 31 Dec 2026 a reload put the name out in all of these. The piece of a surface with many pairs of pants is laid over the picture some hundredths beside now and then, and the axis of a handle with it)
  for (const [sig, id, late, turn, far, way, then] of [['oooo', 'handle.9', 70, 0, 0, 0, 110], ['oooo', 'handle.9', 70, -1.7, 0.6, 5.1, 110], ['oooo', 'handle.9', 70, 1.3, 0.2, 5.8, 110], ['*22222', 'mirror.3', 70, 0, 0, 0, 20], ['*22222', 'mirror.3', 10, 0.9, 0.3, 2.4, 60], ['*222222', 'mirror.2', 70, 2.3, 0.5, 3.6, 60], ['*|*|*', 'mirror.1', 70, 0, 0, 0, 60], ['*|*|*', 'mirror.2', 70, 0, 0, 0, 60], ['*|*|*', 'mirror.1', 70, 0.9, 0.3, 2.4, 60]]) {
    const rig = createPlayRig(sig), { m, ctrl } = rig, what = `${sig}, ${id}, ${late + then} pictures on, turned by ${turn} and dragged by ${far}`; go(rig, id); rig.run(late); rig.drag({ turn, far, way }); rig.run(then); assert.equal(ctrl.getPath().dir, id, what);
    // (by the page's own address, and by Orbiflow Mini's, which says the way in any case)
    const words = pathTokens(ctrl.pathTold()).join('&'), told = wayOf(ctrl.getPlay(), m, null);
    for (const path of [pathOf((k) => new URLSearchParams(words).get(k)), { rate: 1, dir: id, way: told }]) {
      const other = createPlayRig(sig); applyView(other.m, viewToken(m)); other.ctrl.setPath(path, true); other.ctrl.goOn(true); other.run(4);
      assert.ok(isSame(wayOf(other.ctrl.getPlay(), other.m, null), told), `${what}: ${JSON.stringify(path)} opens the same motion`); assert.equal(other.ctrl.getPath().dir, id, `${what}: ${JSON.stringify(path)}`);
    }
  }
});

test('a press on the old name takes Play back to that way, and so does Reload, which goes by what he chose; and a dot that he presses is what he chose from then on, the one that is lit too', () => {
  let rides = 0;
  for (const back of ['press', 'reload', 'dot', 'lit dot']) for (const { rig, id, sig, chart, says, what } of stroked([['*642', 'disc'], ['*642', 'klein'], ['3333', 'disc'], ['oo', 'disc'], ['2*32', 'disc'], ['532', 'globe'], ['*532', 'globe'], ['432', 'stereo'], ['o', 'plane'], ['4*2', 'plane']], () => ['a flick across'])) {
    if (typeof says === 'string') continue;                                  // (a plane goes round its point after a swipe too)
    const { ctrl } = rig, isDot = back.endsWith('dot'), dot = back === 'dot' ? ctrl.pathLineTicks().find((deg) => apart(deg, says) > 5) : litOf(rig).deg; assert.equal(ctrl.chosenDir(), id, what);
    // (a press on the dial: path-pop.js and page-pops.js, onAimed)
    if (back === 'press') ctrl.setPath({ rate: 1, dir: id }); else if (back === 'reload') rig.goHome(); else { ctrl.setPath({ rate: 1, dir: dot }); ctrl.aimAgain(); }
    rig.run(240); const now = ctrl.getPath().dir;
    if (isDot) { const lit = litOf(rig); assert.ok(typeof now === 'number' && ctrl.chosenDir() === dot && lit && apart(lit.angle, goes(rig)) <= 0.76, `${what}, then the ${back} at ${dot}: ${now}, Play goes at ${goes(rig)}, and the dot at ${lit?.angle} is lit`); continue; }
    assert.equal(now, id, `${what}, then ${back}`); assert.notEqual(goesAlong(rig, id), false, `${what}, then ${back}: Play goes along it again`); rides++;
  }
  assert.ok(rides > 30, `${rides} rides`);
});

test('an address that is opened in the same tab means what it says, also where it has the very angle to which a swipe has led Play', () => {
  const rig = createPlayRig('*642'), { ctrl } = rig; go(rig, 'orbit.6'); rig.run(40); rig.flick(aim(200)); rig.run(150); const { dir } = ctrl.getPath(); assert.ok(typeof dir === 'number' && ctrl.chosenDir() === 'orbit.6');
  ctrl.setPath({ rate: 1, dir }, true); assert.equal(ctrl.chosenDir(), dir); ctrl.clearPlay(); assert.equal(ctrl.takeUp({}), true); rig.run(60); assert.ok(!ctrl.getPlay().orbit && apart(goes(rig), dir) < 20 && ctrl.getPath().dir === dir, `${goes(rig)}`);
});

test('a swipe off a way with a name leaves Play the pace of such a way, once along its line in a period, as before the path said the angle', () => {
  // (by an angle a glide of a plane would be gone along by the pixels, more than three times as fast; and a line of 3333 seven units long in three periods of a print that has short ones, of 2 s here)
  const short = { getTact: () => ({ tc: null, beats: 1, now: NaN, bloomAt: () => ({ every: 2, at: 0 }) }), tactMark: () => 1 };
  for (const [sig, chart, id, deps] of [['532', 'globe', 'orbit.5'], ['*532', 'globe', 'mirror.0'], ['223', 'stereo', 'orbit.3'], ['xx', 'plane', 'glide.0'], ['3333', 'disc', 'orbit.3.0', short]]) for (const rate of [1, 2]) {
    const rig = createPlayRig(sig, { chart, deps }), { ctrl } = rig; go(rig, id, rate); rig.run(70); const at = goes(rig); rig.flick(aim(at + 100)); rig.run(200); const { v, len, genLen } = ctrl.getPlay(), once = genLen > 0 ? genLen : len;
    assert.ok(typeof ctrl.getPath().dir === 'number' && once > 0 && Math.abs(v - (rate * once) / (deps ? 2 : TC_PERIOD)) < 0.01 * v, `${sig}, ${id} at ${rate}: ${v} a second, and once along its line is ${once}`);
  }
});

test('the dot that is lit after a swipe off a way with a name, pressed, is a dot like any other, and Play has the pace of one: on the page where the swipe was, and on the one that is opened at its address', () => {
  // (until the afternoon of Thu 31 Dec 2026 a ball on the page that was opened went on once round in a period, four times as fast as after the same press on the page before)
  let fast = 0;
  for (const [sig, chart, id] of [['532', 'globe', 'orbit.5'], ['*532', 'globe', 'mirror.0'], ['432', 'stereo', 'orbit.4'], ['3333', 'disc', 'orbit.3.0'], ['xx', 'plane', 'glide.0']]) for (const to of [100, 137, 251]) {
    const rig = createPlayRig(sig, { chart }), other = createPlayRig(sig, { chart }); go(rig, id); rig.run(70); rig.flick(aim((goes(rig) ?? 0) + to)); rig.run(150); if (typeof rig.ctrl.getPath().dir === 'string') continue;
    const words = pathTokens(rig.ctrl.pathTold()).join('&'); applyView(other.m, viewToken(rig.m)); other.ctrl.setPath(pathOf((k) => new URLSearchParams(words).get(k)), true); other.ctrl.goOn(true); other.run(1); const { v } = rig.ctrl.getPlay(); assert.match(words, /_2$/, sig);
    const [was, now] = [rig, other].map((r) => { const { deg } = litOf(r); r.ctrl.setPath({ rate: 1, dir: deg }); r.ctrl.aimAgain(); r.run(240); return { v: r.ctrl.getPlay().v, at: goes(r), byName: !!r.ctrl.pathTold().byName }; });
    assert.ok(Math.abs(Math.log(now.v / was.v)) < 0.02 && apart(now.at, was.at) < 0.6 && !was.byName && !now.byName, `${sig}, ${id}: ${JSON.stringify(now)} on the page that ${words} opens, and ${JSON.stringify(was)} on the one before`); if (v / now.v > 2) fast++;
  }
  assert.ok(fast >= 3, `${fast} of them went more than twice as fast by the name`);
});

test('a line that Play takes anew is that of the way he chose, and the name is lit again: in a chart of another kind, after a stop with the picture moved, and after a stop of a picture that still ran on; and at rest the card says already where it will go', () => {
  // (as Play went before the path said the angle. A swipe off a dot leaves nothing to go back to)
  const other = { H: ['uhp', 'disc'], S: ['peirce', 'globe'], E: ['riemann', 'plane'] }; let rides = 0;
  for (const { rig, id, says, what } of stroked([['*642', 'disc'], ['3333', 'disc'], ['oo', 'disc'], ['532', 'globe'], ['*532', 'globe'], ['o', 'plane'], ['4*2', 'plane']], () => ['a flick across'])) {
    if (typeof says === 'string' || id === 'spin') continue;                 // (Spin is no way of a sheet)
    const { m, ctrl } = rig, told = (then, dir) => { assert.equal(ctrl.getPath().dir, dir, `${what}, ${then}`); if (typeof dir === 'string') assert.notEqual(goesAlong(rig, dir), false, `${what}, ${then}: Play goes along it`); rides++; }, at = goes(rig);
    // (as the picture stands Play goes on along the very line, and the card says its angle)
    ctrl.stopPlay(); assert.equal(ctrl.getPath().dir, says, `${what}, at rest`); ctrl.goOn(true); rig.run(30); told('stopped and set going', says); assert.ok(apart(goes(rig), at) < 0.2, `${what}: ${goes(rig)}, and it went ${at}`);
    ctrl.stopPlay(); rig.drag({ far: 0.2, way: 1 }); assert.equal(ctrl.getPath().dir, id, `${what}, at rest, and a hand has moved it`); assert.equal(ctrl.pathTold().dir, id); ctrl.goOn(true); rig.run(60); told('a stop, a hand and a start', id);
    // (all the glides of a hyperbolic surface have one name, and a swipe may come upon another)
    rig.flick(aim((goes(rig) ?? 0) + 100), false); assert.equal(typeof ctrl.getPath().dir, 'number', `${what}, swiped again`); rig.run(6); ctrl.stopPlay(); rig.rest(0.1); assert.equal(ctrl.getPath().dir, id, `${what}, stopped as it ran`); ctrl.goOn(true); rig.run(60); told('stopped as it ran', id);
    rig.flick(aim((goes(rig) ?? 0) + 100)); rig.run(60); if (typeof ctrl.getPath().dir === 'string') continue; const [there, back] = other[m.kind]; rig.take(there); rig.run(60); assert.equal(ctrl.getPath().dir, id, `${what}, in another chart`); rig.take(back); rig.run(60); told('and back', id);
  }
  assert.ok(rides >= 36, `${rides} rides`);
});

test('the address is told as soon as Play goes by something else than it said: once a swipe has led it off its way, as it sets out along that again, and in another chart', () => {
  // (the page writes its bar when Play says so, and not at every picture: stopped while a swipe still ran and set going, Play went round ∗6 again, and the bar had the angle of the swipe)
  let rides = 0;
  for (const [sig, chart, id, other] of [['*642', 'disc', 'orbit.6', 'band'], ['oo', 'disc', 'handle.0', 'uhp'], ['3333', 'klein', 'orbit.3.0', 'band'], ['532', 'globe', 'orbit.5', 'peirce'], ['*532', 'globe', 'mirror.0', 'peirce'], ['4*2', 'plane', 'mirror.0', 'riemann'], ['ii', 'plane', 'cw', 'ring']]) {
    let rig = null, told = null; rig = createPlayRig(sig, { chart, deps: { address: () => { told = rig && rig.ctrl.pathTold(); } } }); const { ctrl } = rig;
    const is = (then) => { const now = ctrl.pathTold(); assert.equal(told?.dir, now.dir, `${sig}, ${id}, ${then}: the bar has ${JSON.stringify(told)}, and Play goes by ${JSON.stringify(now)}`); assert.ok(!told.way === !now.way && (!now.way || isSame(told.way, now.way)), `${sig}, ${id}, ${then}: ${told.way}, and ${now.way}`); rides++; };
    const swipe = (settles) => rig.flick(aim((goes(rig) ?? 0) + (sig === 'ii' ? 180 : 100)), settles);
    ctrl.setPath({ rate: 1, dir: id }); ctrl.goOn(true); rig.run(60); is('as it is chosen'); swipe(true); rig.run(150); is('after a swipe');
    swipe(false); rig.run(6); ctrl.stopPlay(); rig.rest(0.1); ctrl.goOn(true); rig.run(60); is('stopped as a swipe still ran, and set going');
    swipe(true); rig.run(150); rig.take(other); rig.run(60); is('in another chart'); assert.equal(told.dir, sig === 'ii' ? ctrl.getPath().dir : id, `${sig}: the name again`);
  }
  assert.equal(rides, 28);
});

test('with no hand at all the address is told once, as the name goes out: a mirror of ∗∞∞∞ runs up a cusp, and Play is bent from one line to the next there every few seconds', () => {
  // (every address has the browser draw its bar anew, while the picture moves: on the morning of Fri 1 Jan 2027 it was told fourteen times a minute so)
  for (const [sig, id] of [['*iii', 'mirror.1'], ['*iii', 'mirror.2'], ['*23i', 'mirror.0'], ['22*i', 'mirror']]) {
    let tells = 0, told = null, rig = null; const seen = new Set(); rig = createPlayRig(sig, { deps: { address: () => { tells++; told = rig && rig.ctrl.pathTold(); } } }); const { ctrl } = rig; ctrl.setPath({ rate: 1, dir: id }); ctrl.goOn(true); tells = 0;
    for (let i = 0; i < 70; i++) { rig.run(60); seen.add(ctrl.getPath().dir); }
    assert.ok(seen.has(id) && seen.size > (sig === '*iii' ? 4 : 1), `${sig}, ${id}: the path said ${[...seen]}`); assert.equal(tells, 1, `${sig}, ${id}: told ${tells} times in 70 s, of ${[...seen]}`); assert.ok(typeof told.dir === 'number' && told.byName, `${sig}, ${id}: ${JSON.stringify(told)}`);
    // (and a press on the name, and a swipe, are told as ever)
    ctrl.setPath({ rate: 1, dir: id }); rig.run(4); assert.equal(told.dir, id); const was = tells; rig.flick(aim((goes(rig) ?? 0) + 90)); rig.run(150); assert.ok(tells > was && told.dir === ctrl.getPath().dir, `${sig}, ${id}, swiped: told ${JSON.stringify(told)}`);
  }
});

test('a hand slides the hyperbolic plane while Play waits, on what Unfold has laid open say: the card and the address have the name again, for by that Play goes on', () => {
  // (after a swipe off ∗6 the address said 125 degrees there and no more, and a page opened at it went straight that way, as fast as by a dot, while this one went round ∗6 again)
  for (const [sig, id] of [['*642', 'orbit.6'], ['oo', 'handle.0'], ['3333', 'orbit.3.0']]) {
    let isShown = true; const rig = createPlayRig(sig, { deps: { isShown2: () => isShown } }), { ctrl } = rig; go(rig, id); rig.run(40); rig.flick(aim(125)); rig.run(150); const { dir } = ctrl.getPath(); assert.equal(typeof dir, 'number', sig);
    isShown = false; ctrl.sightChanged(); assert.deepEqual([ctrl.getPath().dir, ctrl.pathTold().dir], [dir, dir], `${sig}, as it waits`); rig.drag({ far: 0.5, way: 1 }); assert.deepEqual([ctrl.getPath().dir, ctrl.pathTold().dir], [id, id], `${sig}, and a hand has slid it`);
    isShown = true; ctrl.sightChanged(); rig.run(60); assert.equal(ctrl.getPath().dir, id); assert.notEqual(goesAlong(rig, id), false, `${sig}: Play goes along it`);
  }
});

test('a drag that presses Play against a cusp is told once more as the bend is over, for the page has written its bar by then', () => {
  // (the bar is written as the picture rests. It had 333 degrees then, and half a second later Play went at 126)
  let bends = 0;
  for (const [to, far, way] of [[40, 1.8, 2.8], [130, 1.8, 2.8], [220, 1.8, 2], [340, 1.3, 4.3], [340, 1.8, 0.5]]) {
    let told = null, rig = null; rig = createPlayRig('*23i', { deps: { address: () => { told = rig && rig.ctrl.pathTold(); } } }); const { ctrl } = rig; ctrl.setPath({ rate: 1, dir: 'horo' }); ctrl.goOn(true); rig.run(40); rig.flick(aim(to)); rig.run(150); assert.equal(typeof ctrl.getPath().dir, 'number');
    rig.drag({ far, way }); rig.run(1); if (!ctrl.getPlay().blend) continue; bends++; told = ctrl.pathTold(); rig.run(90); const now = ctrl.pathTold(); assert.ok(!ctrl.getPlay().blend && apart(now.dir, goes(rig)) <= 0.76); assert.deepEqual([told.dir, told.byName], [now.dir, true], `swiped to ${to}, dragged by ${far} the way ${way}`);
  }
  assert.ok(bends >= 4, `${bends} bends`);
});

test('round a point too: with the picture dragged far up a cusp the page refuses the turn, under the hand or some seconds later, Play goes on along a line, and the name is out', () => {
  for (const [way, secs] of [[2.1, 5], [5.2, 8]]) {
    const rig = createPlayRig('23i'), { ctrl } = rig; go(rig, 'orbit.3'); rig.run(30); for (let i = 0; i < 4; i++) rig.drag({ far: 0.8, way }); assert.equal(ctrl.getPath().dir === 'orbit.3', ctrl.getPlay().orbit, `dragged the way ${way}: ${ctrl.getPath().dir}`);
    rig.run(60 * secs); const q = ctrl.getPlay(), { dir } = ctrl.getPath(), what = `dragged the way ${way}, ${secs} s on`; assert.ok(q && q.F && !q.orbit, `${what}: it goes along a line`); assert.ok(typeof dir === 'number' && apart(dir, goes(rig)) <= 0.76, `${what}: the path says ${dir}, and Play goes at ${goes(rig)}`); assert.equal(ctrl.chosenDir(), 'orbit.3');
  }
});

test('on the band too a name goes out where a cusp on its way has bent Play off it, and the dot that is lit then stands where Play goes', () => {
  // (until Fri 1 Jan 2027 the mirrors of ∗∞∞∞ had their names lit there for as long as Play went, from the first cusp on along other lines: an angle was said on the disc alone)
  let looks = 0, off = 0;
  for (const [sig, id] of [['*iii', 'mirror.0'], ['*iii', 'mirror.2'], ['22*i', 'mirror'], ['*iiii', 'mirror.0']]) for (const hand of [null, { far: 0.5, way: 1.3 }]) {
    const rig = createPlayRig(sig, { chart: 'band' }), { ctrl } = rig; go(rig, id); rig.run(60); if (hand) rig.drag(hand);
    for (let i = 0; i < 40; i++) {
      rig.run(45); const { blend, lead, resync } = ctrl.getPlay(), { dir } = ctrl.getPath(), what = `${sig}, ${id}, ${hand ? 'dragged' : 'no hand'}, after ${1 + 0.75 * (i + 1)} s`; if (blend || lead || resync) continue; looks++;
      if (typeof dir === 'string') assert.notEqual(goesAlong(rig, dir), false, `${what}: ${dir} is lit, and Play goes at ${goes(rig)}`); else { off++; assert.ok(apart(litOf(rig).angle, goes(rig)) < 0.6, `${what}: the dot at ${litOf(rig).angle} is lit, and Play goes at ${goes(rig)}`); assert.equal(ctrl.chosenDir(), id); }
    }
  }
  assert.ok(looks > 200 && off > 80, `${looks} looks, ${off} of them off the way`);
});

test('a way is the same one under the turns of the surface: a swipe that leads along another copy of it leaves its name lit, and one that leads two degrees beside that does not: along the mirrors and the glides of the planes, and round the axes of a ball', () => {
  // (a mirror of ∗442 comes again at every quarter of a turn. Three quarters of a degree count as that way: play-told.js, HEADS)
  let same = 0, beside = 0;
  for (const [sig, id, step] of [['*442', 'mirror.0', 90], ['*632', 'mirror.0', 60], ['4*2', 'mirror', 90], ['4*2', 'glide.0', 90]]) for (let turn = step; turn < 360; turn += step) for (const by of [0, 0.5, -0.5, 2, -2]) {
    const rig = createPlayRig(sig), { ctrl } = rig; go(rig, id); rig.run(70); rig.flick(aim(goes(rig) + turn + by)); rig.run(150); const { dir } = ctrl.getPath(), what = `${sig}, ${id}, swiped by ${turn} and ${by} degrees`;
    if (Math.abs(by) < 1) { assert.equal(dir, id, `${what}: Play goes along another copy of it`); same++; } else { assert.equal(typeof dir, 'number', `${what}: ${dir} is lit`); beside++; }
  }
  // (a swipe over a ball meets another copy by chance alone: so it is asked of the axes themselves)
  for (const [sig, id] of [['532', 'orbit.5'], ['*532', 'mirror.0'], ['*432', 'orbit.3'], ['223', 'orbit.3']]) {
    const rig = createPlayRig(sig), { m } = rig; rig.drag({ turn: 1, far: 0.6, way: 2 }); const own = { axis: go(rig, id).axis }, V = m.st.view, [x, y, z] = own.axis, side = norm3([y - z, z - x, x - y]), by = (deg) => { const a = (deg * Math.PI) / 180; return own.axis.map((v, i) => Math.cos(a) * v + Math.sin(a) * side[i]); };
    for (const { M } of m.st.group) for (const deg of [0, 0.5, 2, 4]) { assert.equal(isAlong(m, { axis: apply3(V, apply3(M, apply3(transpose3(V), by(deg)))) }, own), deg < 1, `${sig}, ${id}, another copy of it, ${deg} degrees beside`); if (deg < 1) same++; else beside++; }
  }
  assert.ok(same > 200 && beside > 200, `${same} along a copy, ${beside} beside one`);
});

test('while Play waits for the pattern to be in sight, on the Surface say, the card shows the way that it will go on: the dot that is lit stands there, and the arrow', () => {
  // (with the Surface in front the card asked the path which line that was, and by the path it is the way that he chose: a swipe had led oo off o₁ to 114 degrees, and the dot was lit at -152; and the arrow of a line that a hand had carried aside went over to the nearest one)
  let rides = 0;
  for (const [sig, chart, id] of [['*642', 'disc', 'orbit.6'], ['oo', 'disc', 'handle.0'], ['3333', 'klein', 'orbit.3.0'], ['*23i', 'disc', 'mirror.1'], ['532', 'globe', 'orbit.5'], ['*532', 'stereo', 'mirror.0'], ['532', 'mercator', 'orbit.5'], ['*442', 'plane', 'mirror.0'], ['o', 'plane', 'handle.0']]) for (const path of [id, 'dot', null]) for (const to of [100, 217]) for (const rate of [1, -1]) {
    let isShown = true; const rig = createPlayRig(sig, { chart, deps: { isShown2: () => isShown } }), { ctrl } = rig, what = `${sig} ${chart}, ${path ?? 'its own line'} at ${rate}, swiped by ${to}`; go(rig, path === 'dot' ? ctrl.pathTicks()[1] : path, rate); rig.run(60); rig.flick(aim((goes(rig) ?? 0) + to)); rig.run(120);
    const says = () => { const { dir } = ctrl.getPath(); return { dir, at: typeof dir === 'number' ? (litOf(rig)?.angle ?? NaN) + (rate < 0 ? 180 : 0) : ctrl.activeDir() }; }, was = says();
    isShown = false; ctrl.sightChanged(); assert.ok(ctrl.isWaiting(), what); const now = says(); isShown = true; ctrl.sightChanged(); const at = goes(rig); if (at === null) continue;
    assert.equal(now.dir, was.dir, what); assert.ok(apart(now.at, at) < 0.7, `${what}: the card has it at ${now.at} while Play waits, and then it goes at ${at}`); rides++;
  }
  assert.ok(rides > 90, `${rides} rides`);
});

/** Play goes along the page's own line, a dot or a way of the list, from anywhere, and a hand has been at the picture. */
function* ridden(roll) {
  for (const [sig, chart] of VIEWS) for (const kind of ['own', 'dot', 'name']) for (const by of ['', 'drag', 'turn', 'far', 'flick']) {
    const rig = createPlayRig(sig, { chart }), { m, ctrl } = rig; rig.drag({ turn: roll(), far: 1.2 * roll(), way: 6 * roll() });
    const list = kind === 'own' ? [null] : kind === 'dot' ? ctrl.pathTicks() : ctrl.pathWays().map((w) => w.id), dir = list[Math.floor(list.length * roll())]; if (dir === undefined) continue;
    go(rig, dir); rig.run(40 + Math.floor(200 * roll()));
    if (by === 'flick') { const a = 6 * roll(); rig.flick([Math.cos(a), Math.sin(a)]); } else if (by) rig.drag({ turn: by === 'turn' ? 1.2 * roll() - 0.6 : 0, far: by === 'far' ? 0.6 + 0.6 * roll() : 0.4 * roll(), way: 6 * roll() });
    rig.run(150); const q = ctrl.getPlay(), disc = { euclidGeom: () => rig.paintView().euclidGeom }, way = q && wayOf(q, m, disc);
    if (way) yield { rig, q, way, sig, chart, dir, by, wayNow: (r = rig) => wayOf(r.ctrl.getPlay(), r.m, disc), what: `${sig} ${chart}, ${dir ?? 'its own line'}, ${by || 'no hand'}` };
  }
}

test('"Every time I press play and stop, it starts scrolling in a different direction" (his note of 8 Dec 2026), after a hand too: stopped and set going, Play goes along the very same line, the same way', () => {
  let rides = 0;
  for (const { rig, way, wayNow, what } of ridden(lot(5))) {
    rig.ctrl.stopPlay(); rig.ctrl.goOn(true); assert.ok(isSame(wayNow(), way), `${what}: ${wayNow()}, and it was ${way}`); rides++;
  }
  assert.ok(rides > 330, `${rides} rides`);
});

test('an address says which line Play goes along where the path alone would lead to another from there, and only there: opened again it goes the same way, along a line of the same length', () => {
  const seen = { rides: 0, short: 0, told: 0, itself: 0, byName: 0, byPixels: 0 };
  for (const { rig, q, way, sig, chart, wayNow, what } of ridden(lot(9))) {
    const { m, ctrl } = rig, words = pathTokens(ctrl.pathTold()), get = (k) => new URLSearchParams(words.join('&')).get(k), twin = (path) => { const other = createPlayRig(sig, { chart }); applyView(other.m, viewToken(m)); if (m.st.peircePan) other.m.st.peircePan = m.st.peircePan.slice(); other.ctrl.setPath(path, true); assert.equal(other.ctrl.goOn(true), true); other.run(3); return other; };
    const again = twin(pathOf(get)), said = words.find((w) => w.startsWith('way=')); seen.rides++;
    assert.ok(isSame(wayNow(again), way), `${what}: opened at ${words.join('&')} it goes ${wayNow(again)}, and went ${way}`);
    // (a line of a longer weave, that a cusp was gone round by, may be one that nobody finds again: then Play goes along it by the pixels)
    const { len } = again.ctrl.getPlay(); if (Math.abs((len || 0) - (q.len || 0)) > 1e-4) { assert.equal(len, 0, `${what}: ${len} long, and it was ${q.len}`); seen.byPixels++; }
    if (!said) { seen.short++; continue; }
    // (the word is needed: without it the page goes another way, or along a line of another length, or at another pace: 2 is said where a swipe has led Play off a way with a name, by which it has its pace)
    const byName = said.endsWith('_2'), bare = twin({ ...pathOf(get), way: undefined, isItself: false, byName: false }), other = bare.ctrl.getPlay(); assert.ok(byName || !isSame(wayNow(bare), way) || Math.abs((other.len || 0) - (q.len || 0)) > 1e-5, `${what}: ${said} says nothing new`);
    assert.equal(byName, typeof ctrl.chosenDir() === 'string' && typeof ctrl.getPath().dir === 'number', `${what}: ${said}`);
    assert.ok(said.length < 60, said); seen.told++; if (/_[12]$/.test(said)) seen.itself++; if (!byName) continue;
    // (as fast too. But no address says how long a glide is that a swipe has led Play off on a plane: there it goes by the pixels, opened again)
    seen.byName++; again.run(90); rig.run(93); const [now, then] = [rig, again].map((r) => r.ctrl.getPlay().v); if (m.kind !== 'E' || !/^glide/.test(ctrl.chosenDir())) assert.ok(Math.abs(Math.log(then / now)) < 0.02, `${what}: opened at ${words.join('&')} it goes ${then} a second, and went ${now}`);
  }
  assert.ok(seen.rides > 330 && seen.short > 100 && seen.told > 100 && seen.itself > 60 && seen.byName > 20 && seen.byPixels < 0.01 * seen.rides, JSON.stringify(seen));
});

test('along a cut between two mirrors, which the pattern has both ways round, an address says which way Play goes, and opened again it goes that way', () => {
  // (until Thu 31 Dec 2026 more than one address in four along a cut of ∗|∗|∗ opened with Play going back)
  for (const id of ['cut.0', 'cut.1', 'cut.2']) for (const hand of [null, { turn: 0.8, far: 0.2, way: 1 }, { turn: -1.9, far: 0.5, way: 4 }, { far: 0.4, way: 2.5 }]) for (const frames of [30, 160]) {
    const rig = createPlayRig('*|*|*'), other = createPlayRig('*|*|*'), { m, ctrl } = rig; go(rig, id); rig.run(frames); if (hand) { rig.drag(hand); rig.run(60); }
    const words = pathTokens(ctrl.pathTold()), way = ctrl.wayNow(), what = `${id}, ${JSON.stringify(hand)}, ${words.join('&')}`; assert.ok(way && apart((Math.atan2(way[1], way[0]) * 180) / Math.PI, goes(rig)) < 0.2, `${what}: Play goes at ${goes(rig)}, and the way is ${way}`);
    applyView(other.m, viewToken(m)); other.ctrl.setPath(pathOf((k) => new URLSearchParams(words.join('&')).get(k)), true); other.ctrl.goOn(true); other.run(4); assert.ok(apart(goes(other), goes(rig)) < 0.2, `${what}: it opens at ${goes(other)}, and went at ${goes(rig)}`);
  }
});

test('round a cusp too: however far a hand has carried it, a link leads about the very same one, and a step round it is as long', () => {
  // (a cusp is told by where it lies on the rim, in three numbers, and the step is looked for in the pattern there)
  const roll = lot(23), step = ({ len, X }) => (len || 0) * (X ? Math.hypot(...X) : 1); let rides = 0, told = 0, far = 0;
  for (const sig of ['23i', '2ii', 'iii', '2223i', 'oi', 'ii*', '*23i', '*iii']) for (let n = 0; n < 8; n++) {
    const rig = createPlayRig(sig), { m, ctrl } = rig; rig.drag({ turn: roll(), far: 1.5 * roll(), way: 6 * roll() });
    const cusps = ctrl.pathWays().map((w) => w.id).filter((id) => id.startsWith('horo')); go(rig, cusps[Math.floor(cusps.length * roll())]); rig.run(60);
    rig.drag({ turn: 0.6 * roll(), far: roll(), way: 6 * roll() }); rig.run(120); const q = ctrl.getPlay(), words = pathTokens(ctrl.pathTold()), get = (k) => new URLSearchParams(words.join('&')).get(k);
    const other = createPlayRig(sig); applyView(other.m, viewToken(m)); other.ctrl.setPath(pathOf(get), true); other.ctrl.goOn(true); const p = other.ctrl.getPlay(), what = `${sig}, ${words.join('&')}`;
    assert.ok(isSame(wayOf(p, other.m, null), wayOf(q, m, null)), `${what}: about ${p.X}, and it went about ${q.X}`); assert.ok(Math.abs(step(p) - step(q)) < 1e-5, `${what}: a step of ${step(p)}, and it was ${step(q)}`);
    rides++; if (q.X?.[2] > 4) far++; if (get('way')) { told++; assert.equal(get('way').split('_').length, 3, what); }
  }
  assert.ok(rides === 64 && told > 5 && far > 10, `${rides} rides, ${told} told, ${far} far`);
});

test('the words of a way: three numbers of length one, as Orbiflow Mini has them, and a fourth, 1, for a line that the path does not lead to, or 2, for one that is gone along at the pace of a way with a name; anything else is none', () => {
  const read = (way) => pathOf((k) => ({ way, dir: '40' })[k] ?? null);
  assert.deepEqual(read('0.6_-0.8_0'), { rate: 1, dir: 40, way: [0.6, -0.8, 0] });
  assert.deepEqual(read('0.6_-0.8_0_1'), { rate: 1, dir: 40, way: [0.6, -0.8, 0], isItself: true });
  assert.deepEqual(read('0.6_-0.8_0_2'), { rate: 1, dir: 40, way: [0.6, -0.8, 0], isItself: true, byName: true });
  for (const none of ['', '0.6_-0.8', '0.6_-0.9_0', '0.6_-0.8_0_3', '0.6_-0.8_0_0', '0.6_-0.8_0_1_1', '0.6_-0.8_0_2_1', 'a_b_c', '0.6_-0.8_0_x']) assert.deepEqual(read(none), { rate: 1, dir: 40 }, none);
  assert.deepEqual(pathTokens({ rate: 2, dir: 40, way: [0.6, -0.8, 1e-12] }), ['rate=2', 'dir=40', 'way=0.6_-0.8_0']);
  assert.deepEqual(pathTokens({ rate: 1, dir: null, way: [0.6, -0.8, 0], isItself: true }), ['way=0.6_-0.8_0_1']);
  assert.deepEqual(pathTokens({ rate: 1, dir: 40, way: [0.6, -0.8, 0], isItself: true, byName: true }), ['dir=40', 'way=0.6_-0.8_0_2']);
  // (and by three numbers with an angle, or with no way chosen in the hyperbolic plane, a link of Mini's goes as it went: by the angle, or along the page's own line)
  for (const [sig, dir] of [['*642', 60], ['*642', null], ['532', 40]]) { const a = createPlayRig(sig), b = createPlayRig(sig), way = [0.36, 0.48, 0.8]; go(a, dir); b.ctrl.setPath({ rate: 1, dir, way }, true); b.ctrl.goOn(true); const [p, q] = [a, b].map((r) => r.ctrl.getPlay()); assert.deepEqual([q.F, q.axis, q.len], [p.F, p.axis, p.len], `${sig} ${dir}`); }
});
