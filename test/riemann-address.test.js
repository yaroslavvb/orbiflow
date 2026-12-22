// riemann-address.test.js — restoring the Riemann sphere's turn from an address.
//
// His notes of Sat 12 Dec 2026, 21:57 and 21:59, were of the part round the plane's infinity. The address in the episode
// of the telemetry opened the sphere as it stands at first, with infinity behind it: no address had that turn.
import test from 'node:test';
import assert from 'node:assert/strict';

import { makeModel, piecesOf, cutsOf } from '../src/model.js';
import { build } from '../src/figure-layout.js';
import { euclidSubtype, defaultRiemannView, stepRiemannView } from '../src/euclid-chart.js';
import { quatToMat3 } from '../src/sphere.js';
import { ballToken, ballOf, fullAddress, lookOf } from '../src/page-address.js';

// (a spread of numbers that is the same at every run)
const spread = (seed) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };

test('the address restores a Riemann rotation and omits the default rotation', () => {
  const eye = { az: 0, el: 0, zoom: 1, roll: 0 };
  const chart = 'riemann';
  for (const sig of ['*2222', '442', '5.', '*3.']) {
    const m = makeModel(sig), sub = euclidSubtype(m) || 'wallpaper', open = defaultRiemannView(sub), viewOf = () => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
    const opts = { prints: ['jets', 'chain', 'clocks'], eye0: eye, flatChartOf: () => chart, clampPatZoom: (z) => z, defaultTabOf: () => 'pattern' };
    const state = {
      m, viewOf, fresh: { key: '', v: '', g: '' }, L: build(viewOf()), chartKind: 'disc', sphereChart: 'globe', activeEuclidChart: chart, opensIn: () => 'plane', print: { kind: 'clocks', theta: [0, 0, 0, 0] }, marksOn: true, marksDefault: true,
      jetsLook: 'glow', jetsViscosity: 0.25, waveInks: 'kind', patZoom: 2, riemannView: open, stageView: eye, eye0: eye, sel: [], mainTab: 'pattern', defaultTabOf: () => 'pattern',
      decomposing: false, aboutToken: '', toyAsked: false, toy: false, zipPos: null, unfPos: null, playPath: null, isPlayingGo: false,
    };
    assert.doesNotMatch(fullAddress(state), /ball=/, `${sig}: as it opens`);
    // (turned by the hand, as a drag turns it)
    const turned = stepRiemannView(stepRiemannView(open, [0.1, -0.5, 0.86], [0.3, 0.6, 0.74]), [0, -0.5, 0.86], [-0.2, 0.7, 0.68]);
    const a = fullAddress({ ...state, riemannView: turned }), look = lookOf('#' + a, m, opts);
    assert.match(a, /(^|&)ball=/, a);
    assert.ok(look.ball && look.ball.every((x, i) => Math.abs(x - turned[i]) < 1e-5), `${sig}: the same turn, to a hundredth of a pixel`);
    assert.equal(look.euclidChart, 'riemann');
    assert.equal(fullAddress({ ...state, riemannView: look.ball }).match(/ball=([^&]*)/)[1], a.match(/ball=([^&]*)/)[1], 'and the same address again');
    // Older addresses open with the default turn.
    const old = lookOf('#' + fullAddress(state), m, opts);
    assert.equal(old.ball, null);
  }
  // (whatever way the ball stands, what is written comes back as it is, and is the turn to a hundredth of a pixel at any zoom)
  const go = spread(5);
  for (let k = 0; k < 3000; k++) {
    const q = [go() - 0.5, go() - 0.5, go() - 0.5, k % 3 ? go() - 0.5 : 1e-4 * (go() - 0.5)], R = quatToMat3(q), text = ballToken(R), back = ballOf(text);
    assert.equal(ballToken(back), text, `${q}`);
    assert.ok(back.every((x, i) => Math.abs(x - R[i]) < 1e-6), text);
  }
  for (const bad of ['', '1_2_3', '1_2_3_x', '0_0_0_0', 'NaN_0_0_1', '1_2_3_4_5']) assert.equal(ballOf(bad), null, `"${bad}" is no turn`);
  assert.ok(ballOf('2_0_0_0').every((x, i) => x === [1, 0, 0, 0, -1, 0, 0, 0, -1][i]), 'four numbers of any length are a turn');
  assert.equal(ballToken(null), ''); assert.equal(ballToken([1, 0, 0]), '');
  // Only a Euclidean chart reads a Riemann rotation.
  const opts = { prints: ['clocks'], eye0: eye, flatChartOf: () => 'riemann', clampPatZoom: (z) => z, defaultTabOf: () => 'pattern' };
  const h = lookOf('#k=3333&ball=1_0_0_0', makeModel('3333'), opts);
  assert.equal(h.ball, null);
});
