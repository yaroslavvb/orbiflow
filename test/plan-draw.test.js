// plan-draw.test.js — the Draw print's plan (src/plan-draw.js): what a frame of Draw decides by its chart.
//
// The plan answers as the Clocks answer for their scrolls, because Draw walks the same copies and hands its moving frame
// to the same shutters: the two expressions below are the Clocks' own, as they stood in src/clocks-view.js until the
// Clocks came to ask this plan too, on Mon 21 Dec 2026 (the key of its walk, and the mode and the travel of its sphere's
// shutter), written out here over every chart the page has. A chart the page gains later is answered as the
// stereographic plane is.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { planDrawWalk, planDrawSphereShutter, planDrawPole } from '../src/plan-draw.js';

const HYP = ['disc', 'uhp', 'klein'], FLAT = ['plane', 'proj', 'riemann', 'ring'], SPHERE = ['globe', 'stereo', 'peirce', 'projdisc', 'lambert', 'lee', 'mercator'], SHEETS = ['peirce', 'lee', 'mercator'];

test('the walk of copies depends only on the half-plane angle and the Riemann sphere rotation', () => {
  const clocks = (kind, chart, euclidChart) => (kind === 'H' && chart === 'uhp' ? 'uhpAngle' : kind === 'E' && euclidChart === 'riemann' ? 'riemannView' : '');
  let asked = 0;
  for (const kind of ['H', 'E', 'S']) for (const chart of [...HYP, undefined]) for (const euclidChart of [...FLAT, undefined]) {
    assert.equal(planDrawWalk({ kind, chart, euclidChart }), clocks(kind, chart, euclidChart), `${kind} ${chart} ${euclidChart}`);
    asked++;
  }
  assert.equal(asked, 60);
  // (a chart of another geometry that the pane still remembers moves nothing)
  assert.equal(planDrawWalk({ kind: 'S', chart: 'uhp', euclidChart: 'riemann' }), '');
  assert.equal(planDrawWalk({ kind: 'E', chart: 'uhp', euclidChart: 'plane' }), '');
  assert.equal(planDrawWalk({ kind: 'H', chart: 'disc', euclidChart: 'riemann' }), '');
});

test('the sphere\'s shutter: Peirce\'s square slides, and its two sisters; the other charts turn, each in its mode and over its own length', () => {
  for (const chart of [...SPHERE, 'riemann', undefined]) {
    const p = planDrawSphereShutter(chart), sheet = SHEETS.includes(chart);
    assert.equal(p.slides, sheet, `${chart}: slides`);
    // (the Clocks' own: the mode before the chart is asked is Peirce's, 2)
    assert.equal(p.mode, sheet ? 2 : chart === 'globe' ? 0 : chart === 'projdisc' ? 3 : chart === 'lambert' ? 4 : 1, `${chart}: mode`);
    assert.equal(p.turned, sheet ? 6 : 0, `${chart}: and the ball itself turned on a sheet, by two fingers`);
    // (the Clocks' travel: angle * (mode === 0 ? G.Rpx : (mode === 3 || mode === 4 ? G.Rpx * 0.5 : G.S)))
    if (!p.slides) assert.equal(p.span, p.mode === 0 ? 'R' : (p.mode === 3 || p.mode === 4) ? 'halfR' : 'S', `${chart}: span`);
    assert.equal(p.globe, chart === 'globe', `${chart}: the ball itself`);
    assert.ok(Object.isFrozen(p), 'an answer is not written to');
  }
});

test('the pole is laid by itself on Riemann\'s sphere, of a pattern that fills the plane, and in no other chart', () => {
  // (a chart of another geometry that the pane still remembers asks nothing)
  for (const kind of ['H', 'E', 'S']) for (const euclidChart of [...FLAT, undefined]) for (const fills of [true, false]) {
    assert.equal(planDrawPole({ kind, euclidChart, fills }), kind === 'E' && euclidChart === 'riemann' && fills, `${kind} ${euclidChart}, ${fills ? 'the whole plane' : 'a strip or a rosette'}`);
  }
});

test('the view asks the plan, and holds none of these conditions itself', () => {
  const view = ['view', 'ink', 'paint', 'tiles', 'pole', 'chip', 'beside'].map((f) => fs.readFileSync(new URL(`../src/draw-${f}.js`, import.meta.url), 'utf8')).join('\n');
  assert.ok(view.includes('planDrawWalk({ kind, chart: disc.chart, euclidChart: disc.euclidChart })'), 'the walk\'s key');
  assert.equal(view.split('planDrawSphereShutter(disc.sphereChart)').length - 1, 1, 'the shutter\'s rehearsal');
  assert.ok(view.includes('stepOnBall(disc.sphereChart, G, motion,') && fs.readFileSync(new URL('../src/print-canvas.js', import.meta.url), 'utf8').includes('const plan = planDrawSphereShutter(chart)'), 'the shutter itself, asked for it and for the Clocks in one place');
  assert.ok(view.includes('planDrawPole({ kind: set.kind, euclidChart: disc.euclidChart, fills })'), 'the pole of Riemann\'s sphere');
  // (the pole's question stood in the view until Sun 27 Dec 2026, by the chart's name and by its number)
  assert.ok(!/[cC]hart\w*\s*[!=]==?\s*'|\b[A-Z]+_ID\b/.test(view), 'no chart is asked by its name or its number in src/draw-view.js and its parts');
});
