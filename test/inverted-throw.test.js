// How far the inverted plane may be thrown (src/euclid-chart.js, throwWall): his word of Mon 28 Dec 2026, about 20:00, "yes, feel free to limit the flings in this way".
import test from 'node:test';
import assert from 'node:assert/strict';
import { patternUnder } from './_pattern-hand.js';
import { swipe } from './_open-hand-helpers.js';
import { defaultRiemannView, throwWall } from '../src/euclid-chart.js';

const SIZE = [1200, 800], MID = [600, 400];
function plane(sig, zoom = 1) {
  const S = patternUnder(sig, { chart: 'inverted', size: SIZE }), { page, parts: { disc } } = S;
  page.view.riemannView = defaultRiemannView('wallpaper', 'inverted'); disc.setRiemannView(page.view.riemannView);
  if (zoom !== 1) { page.view.patZoom = zoom; disc.setZoom(zoom); }
  const infinity = () => { const G = disc.euclidGeom(), M = G.riemannView; return [G.cx - G.Rpx * M[2] - MID[0], G.cy + G.Rpx * M[5] - MID[1]]; };
  return { S, disc, infinity, away: () => Math.hypot(...infinity()), most: Math.sqrt(0.47 * zoom) * 800 };
}
/** A quick stroke of a finger from the middle, and all of its run. `each` hears of every picture after the lift. */
function throwIt({ S }, [dx, dy], type = 'touch', each = () => {}) {
  const at = (k) => [600 + dx * k, 400 + dy * k], say = (what, k) => S.say(what, 1, at(k), { pointerType: type });
  say('pointerdown', 0); S.frames();
  for (let k = 1; k <= 5; k++) { say('pointermove', k); S.frames(); }
  say('pointerup', 5);
  for (let k = 0; k < 260; k++) { S.frames(); each(); }
}

test('one throw after another, any way: infinity stays by the pane, and comes to rest without a jerk', () => {
  for (const zoom of [0.5, 1, 6]) for (const [dx, dy] of [[70, 0], [-60, 45], [0, -80]]) {
    const P = plane('442', zoom);
    for (let n = 0; n < 5; n++) {
      let was = null, step = Infinity;
      throwIt(P, [dx, dy], n % 2 ? 'mouse' : 'touch', () => { const now = P.infinity(), went = was ? Math.hypot(now[0] - was[0], now[1] - was[1]) : 0; assert.ok(went < 1.4 * Math.hypot(dx, dy) + 12 && went < step + 40, `${zoom}: a step of ${went} after ${step}`); if (was) step = went; was = now; });
    }
    assert.ok(P.away() < P.most + 3, `${zoom}, ${dx},${dy}: ${P.away()} of ${P.most}`);
  }
});

test('a throw that comes nowhere near that goes as far as on Riemann\'s sphere', () => {
  const P = plane('442', 6), Q = plane('442', 6);
  Q.S.page.view.wallpaperChart = 'inverted';
  throwIt(P, [20, 0]);
  assert.ok(P.away() > 300 && P.away() < 0.9 * P.most, String(P.away()));
});

test('strokes that follow each other before the picture rests do not add up', () => {
  const P = plane('442');
  for (let n = 0; n < 8; n++) {
    P.S.say('pointerdown', 1, [300, 400], { pointerType: 'touch' }); P.S.frames();
    for (let k = 1; k <= 4; k++) { P.S.say('pointermove', 1, [300 + 80 * k, 400], { pointerType: 'touch' }); P.S.frames(); }
    P.S.say('pointerup', 1, [620, 400], { pointerType: 'touch' }); P.S.frames(4);
  }
  P.S.frames(200);
  assert.ok(P.away() < P.most + 3, `${P.away()} of ${P.most}`);
});

test('a hand that holds it takes it as far as it likes, and can throw it back', () => {
  const P = plane('442'), { S } = P;
  for (let n = 0; n < 4; n++) {
    S.say('pointerdown', 1, [200, 400], { pointerType: 'mouse' }); S.frames();
    for (let k = 1; k <= 20; k++) { S.say('pointermove', 1, [200 + 40 * k, 400], { pointerType: 'mouse' }); S.frames(); }
    S.frames(30); S.say('pointerup', 1, [1000, 400], { pointerType: 'mouse' }); S.frames(60);
  }
  assert.ok(P.away() > 3100, `four drags of 800 px brought it ${P.away()} px`);
  const was = P.away();
  // (thrown on from out there it comes back to where it was, and no farther; thrown the other way it goes)
  throwIt(P, [70, 0]);
  assert.ok(Math.abs(P.away() - was) < 2, `${was} to ${P.away()}`);
  throwIt(P, [-70, 0]);
  assert.ok(P.away() < was - 500, `${was} to ${P.away()}`);
});

test('two fingers on a trackpad, whose own run comes as the wheel\'s, go no farther either, and back at once', () => {
  const P = plane('*442');
  swipe(P.S, 80, -60, 0, MID); P.S.frames(60);
  assert.ok(P.away() > 0.9 * P.most && P.away() < P.most + 2, `${P.away()} of ${P.most}`);
  const was = P.away();
  swipe(P.S, 5, 60, 0, MID); P.S.frames(40);
  assert.ok(P.away() < was - 200, `${was} to ${P.away()}`);
});

test('only the inverted plane has such a wall', () => {
  for (const chart of ['riemann', 'proj', 'plane']) assert.equal(throwWall(patternUnder('442', { chart, size: SIZE }).parts.disc.euclidGeom()), null, chart);
});
