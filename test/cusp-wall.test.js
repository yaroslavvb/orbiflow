// cusp-wall.test.js — what a hand threw runs on into a cusp while Play goes on (src/page-camera.js, movePattern; src/page-disc.js, onPan). Play finds its way out of a cusp anew in each picture, and the wall of the cusp let an eighth of each step of the run through, or refused Play's own after it: so the
// picture shivered, 1 to 7 px in and as far out again, for as long as the run would have lasted, up to two and a half seconds. Found in a pass over the page, Wed 30 Dec 2026 (Hub #664 and #673): on the source before in 107 of 948 flicks and swipes.
// The page's own camera, hand and Play, by a clock turned by hand (_pattern-hand.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { apply } from '../src/hyp.js';
import { looseWeave } from '../src/page-weave.js';
import { patternUnder, undoing } from './_pattern-hand.js';

const LAPTOP = [1705, 1082], PHONE = [443, 771];
function under(sig, { size = LAPTOP, chart = 'disc', rate = 2, plays = true } = {}) {
  const S = patternUnder(sig, { size, chart, plays: true }), { play, scene } = S.parts, mid = size.map((v) => v / 2); scene.looseWeave = () => looseWeave(S.m); S.frames(3);
  if (plays) { play.setPath({ ...play.getPath(), rate }); assert.ok(play.goOn(true)); S.frames(50); }
  S.hold([mid[0], mid[1] + 1]);
  const ways = [], picture = () => { const own = apply(undoing.H(S.gone()), S.disc.toPoint(...mid).p); S.frames(); const [x, y] = S.disc.toScreen(apply(S.gone(), own)); ways.push([x - mid[0], y - mid[1]]); };
  /** How often the picture went back against the picture before. */
  const backs = () => ways.filter((v, i) => i && Math.min(Math.hypot(...v), Math.hypot(...ways[i - 1])) > 0.4 && v[0] * ways[i - 1][0] + v[1] * ways[i - 1][1] < -0.2 * Math.hypot(...v) * Math.hypot(...ways[i - 1])).length;
  return Object.assign(S, { ways, picture, backs, mid });
}
const aside = (deg, by) => [by * Math.cos((deg * Math.PI) / 180), by * Math.sin((deg * Math.PI) / 180)], PACE = [0.2, 0.4, 0.6, 0.8, 1, 1, 1, 1];
/** A hand sets off, goes eight pictures and lets go: a mouse, a finger, or two fingers. */
function flick(S, deg, { type = 'mouse', pair = false, px = 26 } = {}) {
  let [x, y] = S.mid; const say = (what) => { for (const [id, dx] of pair ? [[1, -50], [2, 50]] : [[1, 0]]) S.say(what, id, [x + dx, y], { pointerType: type }); };
  say('pointerdown'); S.frames(); for (const v of PACE) { const [dx, dy] = aside(deg, px * v); x += dx; y += dy; say('pointermove'); S.frames(); } say('pointerup');
}
/** Two fingers on a trackpad: eleven pictures of theirs, and what the system plays on; `from` and `to`, which of the pictures. */
const swipe = (S, deg, from = 1, to = 110) => { for (let i = from; i <= to; i++) { const v = 26 * (i < 6 ? i / 5 : i < 12 ? 1 : Math.exp(-(i - 12) / 22)), [dx, dy] = aside(deg, v); if (v > 0.4) S.say('wheel', 0, S.mid, { deltaX: -dx, deltaY: -dy, deltaMode: 0, wheelDeltaX: 3 * dx, wheelDeltaY: 3 * dy }); S.picture(); } };

test('a flick, a pair of fingers and a trackpad that send the picture into a cusp while Play goes on: it comes to the wall and goes on with Play, and shivers nowhere', () => {
  // (the ways in which it shivered: 23 to 108 pictures went back against the picture before)
  const CASES = [['23i', { rate: 2 }, {}, [60, 90, 180, 300, 330]], ['23i', { rate: 2 }, { type: 'touch', pair: true }, [60, 90, 270, 300]], ['2ii', { rate: 1 }, {}, [60, 120, 240]], ['23i', { rate: 1, size: PHONE }, { type: 'touch', px: 14 }, [7]], ['iii', { rate: 2, size: PHONE }, { type: 'touch', px: 14 }, [37, 307]],
    ['iii', { rate: 2, chart: 'klein' }, {}, [67]]];
  for (const [sig, how, hand, ways] of CASES) for (const deg of ways) {
    const S = under(sig, how); flick(S, deg, hand); for (let i = 0; i < 190; i++) S.picture();
    assert.ok(S.backs() <= 4, `${sig} ${JSON.stringify({ ...how, ...hand })}, a flick at ${deg} degrees: ${S.backs()} pictures go back against the one before`);
    assert.ok(S.parts.play.isOn(), `${sig} at ${deg} degrees: and Play goes on`);
  }
  for (const [sig, deg] of [['23i', 60], ['23i', 300], ['2ii', 97], ['2ii', 247]]) { const S = under(sig); swipe(S, deg); for (let i = 0; i < 60; i++) S.picture(); assert.ok(S.backs() <= 4, `${sig}, a swipe at ${deg} degrees: ${S.backs()} pictures go back`); }
});

test('and only then: without Play a flick runs on against the wall for as long as ever, and at the end of a funnel under Play too; and with Play one that leads out again, or passes the cusp by', () => {
  const lasts = (S) => { let n = 0; S.pressed = 0; for (let i = 0; i < 200; i++) { S.picture(); if (S.disc.isAutonomous()) n = i + 1; if (S.parts.camera.isAtCusp()) S.pressed++; } return n; };
  // (straight into the cusp: by other ways, as this asked at first, a flick without Play comes to no wall)
  for (const [sig, deg] of [['23i', 0], ['23i', 90], ['2ii', 0], ['iii', 90]]) { const S = under(sig, { plays: false }); flick(S, deg, { px: sig === '23i' ? 26 : 60 }); const n = lasts(S); assert.ok(n > 140 && S.pressed > 60 && !S.backs(), `${sig} at ${deg} degrees without Play: the run lasts ${n} pictures, ${S.pressed} of them at the wall, and ${S.backs()} go back`); }
  for (const [sig, deg] of [['23f', 0], ['23f', 120], ['fff', 195]]) { const S = under(sig); flick(S, deg); const n = lasts(S); assert.ok(n > 140 && S.parts.play.isOn(), `${sig} at ${deg} degrees under Play, into a funnel: the run lasts ${n} pictures`); }
  for (const [sig, deg] of [['23i', 0], ['23i', 120], ['23i', 240], ['2ii', 0], ['2ii', 90]]) { const S = under(sig, { rate: sig === '23i' ? 2 : 1 }); flick(S, deg); const n = lasts(S); assert.ok(n > 140, `${sig} at ${deg} degrees under Play: the run lasts ${n} pictures`); }
  // (Play is at the wall, and a flick takes the picture away from it: it runs on)
  const S = under('23i'); flick(S, 60); for (let i = 0; i < 24; i++) S.picture(); assert.ok(!S.disc.isAutonomous(), 'the run in is over'); flick(S, 240); const n = lasts(S); assert.ok(n > 100, `the one out lasts ${n} pictures`);
});

test('what a trackpad plays on of a swipe that the wall has refused is not heard; fingers that go another way are, at once', () => {
  const S = under('23i'); swipe(S, 60, 1, 40); const goes = () => Math.hypot(...S.ways.at(-1)), own = goes();
  assert.ok(own < 8, `the swipe is over: ${own.toFixed(1)} px a picture, Play's own`);
  // (another way: ten pictures of a hand on the pad in the same stream of events, back out, and along the wall)
  for (const deg of [240, 150, 330]) {
    const R = under('23i'); swipe(R, 60, 1, 40); const n = R.ways.length; swipe(R, deg, 1, 10); const out = Math.max(...R.ways.slice(n).map((v) => Math.hypot(...v)));
    assert.ok(out > 12, `fingers that go at ${deg} degrees after it: ${out.toFixed(1)} px a picture`);
  }
});
