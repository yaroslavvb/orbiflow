// What a hand leaves of Play's way: a hand turns the picture under Play, drags it aside or swipes, and lets go. Where Play goes then is what the lit dot of its dial, the address and the next press on Play say (src/play-carry.js, src/play-dial.js, src/play-told.js, src/play-stop.js).
//
// His note of Sun 27 Dec 2026, 20:27, "I select the dot to go to the next six center", and of Tue 8 Dec, 13:35: "Every time I press play and stop, it starts scrolling in a different direction". Until Wed 30 Dec 2026 the dot of before was lit on the disc and the planes, up to half a round from where Play went,
// and a page that was opened again took the nearest copy of the line. (QUEUE.md, item 72. On a ball the dial and the address say it since the day before: test/play-ball.test.js)
//
// The class (principle 0): the hyperbolic plane in each chart where a way may lie at any angle, and on the band; the planes, the strips and the balls; the page's own line, each dot and each way of the list; a turn, a drag, a drag far aside, and a flick. That the page itself writes these words and reads
// them: test/play-way-link.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlayRig, kindsOf, bring } from './support/play-rig.js';
import { computePlayDirDeg } from '../src/play-meters.js';
import { pathOf, pathTokens } from '../src/play-path.js';
import { wayOf } from '../src/play-told.js';
import { applyView, viewToken } from '../src/model.js';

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

/** Every kind of surface, with the chart, for the two tests below. */
const VIEWS = [['*642', 'disc'], ['*642', 'klein'], ['*642', 'log'], ['3333', 'disc'], ['oo', 'disc'], ['*237', 'disc'], ['732', 'disc'], ['23i', 'disc'], ['of', 'disc'], ['*552', 'disc'], ['2*32', 'disc'], ['*642', 'band'], ['3333', 'band'], ['442', 'plane'], ['*632', 'plane'], ['4*2', 'plane'], ['xx', 'plane'], ['o', 'plane'], ['442', 'proj'],
  ['2*i', 'plane'], ['ix', 'plane'], ['ii', 'ring'], ['532', 'globe'], ['*532', 'globe'], ['432', 'stereo'], ['*225', 'globe'], ['x', 'globe'], ['532', 'peirce']];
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
const isSame = (a, b) => !!a && !!b && Math.hypot(...a.map((v, i) => v - b[i])) < 1e-4;

test('"Every time I press play and stop, it starts scrolling in a different direction" (his note of 8 Dec 2026), after a hand too: stopped and set going, Play goes along the very same line, the same way', () => {
  let rides = 0;
  for (const { rig, way, wayNow, what } of ridden(lot(5))) {
    rig.ctrl.stopPlay(); rig.ctrl.goOn(true); assert.ok(isSame(wayNow(), way), `${what}: ${wayNow()}, and it was ${way}`); rides++;
  }
  assert.ok(rides > 330, `${rides} rides`);
});

test('an address says which line Play goes along where the path alone would lead to another from there, and only there: opened again it goes the same way, along a line of the same length', () => {
  const seen = { rides: 0, short: 0, told: 0, itself: 0, byPixels: 0 };
  for (const { rig, q, way, sig, chart, wayNow, what } of ridden(lot(9))) {
    const { m, ctrl } = rig, words = pathTokens(ctrl.pathTold()), get = (k) => new URLSearchParams(words.join('&')).get(k), twin = (path) => { const other = createPlayRig(sig, { chart }); applyView(other.m, viewToken(m)); if (m.st.peircePan) other.m.st.peircePan = m.st.peircePan.slice(); other.ctrl.setPath(path, true); assert.equal(other.ctrl.goOn(true), true); other.run(3); return other; };
    const again = twin(pathOf(get)), said = words.find((w) => w.startsWith('way=')); seen.rides++;
    assert.ok(isSame(wayNow(again), way), `${what}: opened at ${words.join('&')} it goes ${wayNow(again)}, and went ${way}`);
    // (a line of a longer weave, that a cusp was gone round by, may be one that nobody finds again: then Play goes along it by the pixels)
    const { len } = again.ctrl.getPlay(); if (Math.abs((len || 0) - (q.len || 0)) > 1e-4) { assert.equal(len, 0, `${what}: ${len} long, and it was ${q.len}`); seen.byPixels++; }
    if (!said) { seen.short++; continue; }
    // (the word is needed: without it the page goes another way, or along a line of another length)
    const bare = twin({ ...pathOf(get), way: undefined }), other = bare.ctrl.getPlay(); assert.ok(!isSame(wayNow(bare), way) || Math.abs((other.len || 0) - (q.len || 0)) > 1e-5, `${what}: ${said} says nothing new`);
    assert.ok(said.length < 60, said); seen.told++; if (said.endsWith('_1')) seen.itself++;
  }
  assert.ok(seen.rides > 330 && seen.short > 100 && seen.told > 100 && seen.itself > 60 && seen.byPixels < 0.01 * seen.rides, JSON.stringify(seen));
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

test('the words of a way: three numbers of length one, as Orbiflow Mini has them, and a fourth, 1, for a line that the path does not lead to; anything else is none', () => {
  const read = (way) => pathOf((k) => ({ way, dir: '40' })[k] ?? null);
  assert.deepEqual(read('0.6_-0.8_0'), { rate: 1, dir: 40, way: [0.6, -0.8, 0] });
  assert.deepEqual(read('0.6_-0.8_0_1'), { rate: 1, dir: 40, way: [0.6, -0.8, 0], isItself: true });
  for (const none of ['', '0.6_-0.8', '0.6_-0.9_0', '0.6_-0.8_0_2', '0.6_-0.8_0_1_1', 'a_b_c', '0.6_-0.8_0_x']) assert.deepEqual(read(none), { rate: 1, dir: 40 }, none);
  assert.deepEqual(pathTokens({ rate: 2, dir: 40, way: [0.6, -0.8, 1e-12] }), ['rate=2', 'dir=40', 'way=0.6_-0.8_0']);
  assert.deepEqual(pathTokens({ rate: 1, dir: null, way: [0.6, -0.8, 0], isItself: true }), ['way=0.6_-0.8_0_1']);
  // (and by three numbers with an angle, or with no way chosen in the hyperbolic plane, a link of Mini's goes as it went: by the angle, or along the page's own line)
  for (const [sig, dir] of [['*642', 60], ['*642', null], ['532', 40]]) { const a = createPlayRig(sig), b = createPlayRig(sig), way = [0.36, 0.48, 0.8]; go(a, dir); b.ctrl.setPath({ rate: 1, dir, way }, true); b.ctrl.goOn(true); const [p, q] = [a, b].map((r) => r.ctrl.getPlay()); assert.deepEqual([q.F, q.axis, q.len], [p.F, p.axis, p.len], `${sig} ${dir}`); }
});
