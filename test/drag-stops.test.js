// A mouse that drags the picture slowly and holds still: the picture comes to where the mouse is in steps that get shorter, and the last of them are too short for the shutter. So what stands under the hand then is a sharp picture, in every view.
// (On the inverted plane the last step was as long as the ones before it until Wed 30 Dec 2026: its smear stood for two pictures, and went at a stroke. src/pattern-gestures.js, stepHardDrag; the page waits 48 ms for the rest of a hand that holds: frame-state.js, afterStep)
import test from 'node:test';
import assert from 'node:assert/strict';
import { patternUnder } from './_pattern-hand.js';
import { CHARTS } from '../src/chart.js';
import { RADIAL_CHARTS } from '../src/radial-chart.js';
import { EUCLID_FRIEZE_CHARTS, EUCLID_ROSETTE_CHARTS, EUCLID_WALLPAPER_CHARTS } from '../src/euclid-chart.js';
import { SPHERE_CENTRO_CHARTS, SPHERE_NONCENTRO_CHARTS } from '../src/sphere-chart.js';

const VIEWS = Object.entries({ 3333: [...CHARTS, ...RADIAL_CHARTS], ff: ['geodesic', 'ring'], 632: EUCLID_WALLPAPER_CHARTS, '∞∞': EUCLID_FRIEZE_CHARTS, '5.': EUCLID_ROSETTE_CHARTS, '*532': SPHERE_CENTRO_CHARTS, 532: SPHERE_NONCENTRO_CHARTS })
  .flatMap(([sig, charts]) => charts.flatMap((chart) => (/riemann|inverted/.test(chart) && sig === '632' ? [1, 40, 3000] : [1]).map((zoom) => [sig, chart, zoom])));

/** How far the picture goes in each frame once a slow mouse has stopped, and how far it went in the ones before, px. */
function stops(sig, chart, zoom) {
  const S = patternUnder(sig, { chart }), { page, disc } = S, mouse = { pointerType: 'mouse' };
  if (zoom !== 1) { page.view.patZoom = zoom; disc.setZoom(zoom); }
  // (from the middle, or on a ring from beside the hole that it has there: close by that a hand goes round it, and what is under it stays behind)
  const [x, y] = [...(chart === 'ring' ? [] : [[560, 380]]), [560, 640], [560, 720]].find(([u, v]) => disc.toPoint(u, v)), at = (k) => [x + 1.5 * k, y + 0.5 * k];
  S.say('pointerdown', 1, at(0), mouse); S.frames();
  const where = S.hold(at(0)), steps = []; let was = where();
  const go = () => { S.frames(); const now = where(); steps.push(Math.hypot(now[0] - was[0], now[1] - was[1])); was = now; };
  for (let k = 1; k <= 24; k++) { S.say('pointermove', 1, at(k), mouse); go(); }
  const usual = Math.max(...steps.splice(0).slice(8));
  for (let k = 0; k < 24; k++) go();
  S.say('pointerup', 1, at(24), mouse);
  return { usual, steps: steps.slice(0, steps.findLastIndex((s) => s > 1e-6) + 1) };
}
test('a slow drag that holds still ends in steps too short to be exposed, in every view and however near', () => {
  for (const [sig, chart, zoom] of VIEWS) {
    const { usual, steps } = stops(sig, chart, zoom), words = `${sig}, ${chart}, ${zoom} times: ${steps.map((s) => s.toFixed(2)).join(', ')} px, after steps of ${usual.toFixed(2)}`;
    assert.ok(usual > 0.4, words);
    assert.ok(steps.length > 1 && steps.at(-1) < 0.4, words);
    for (let k = 1; k < steps.length; k++) assert.ok(steps[k] < steps[k - 1] + 0.05, words);
  }
});
