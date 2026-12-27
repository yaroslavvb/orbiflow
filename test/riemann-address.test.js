// riemann-address.test.js — restoring the Riemann sphere's turn from an address.
//
// His notes of Sat 12 Dec 2026, 21:57 and 21:59, were of the part round the plane's infinity. The address in the episode
// of the telemetry opened the sphere as it stands at first, with infinity behind it: no address had that turn.
import test from 'node:test';
import assert from 'node:assert/strict';

import { makeModel, piecesOf, cutsOf, decode, setLen, setTw } from '../src/model.js';
import { build } from '../src/figure-layout.js';
import { euclidSubtype, euclidChartGeom, euclidZoomMax, defaultRiemannView, stepRiemannView } from '../src/euclid-chart.js';
import { quatToMat3 } from '../src/sphere.js';
import { ballToken, ballOf, fullAddress, lookOf } from '../src/page-address.js';
import { ballOf as recordOf, nearOf, placeAt } from '../src/ball-near.js';
import { invE, modelOfEuclid } from '../src/euclid-model.js';
import { modelOf } from '../src/flat.js';
import { standing, angleFor } from './_ball-truth.js';

// (a spread of numbers that is the same at every run)
const spread = (seed) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };

test('the address restores a Riemann rotation and omits the default rotation', () => {
  const eye = { az: 0, el: 0, zoom: 1, roll: 0 };
  const chart = 'riemann';
  for (const sig of ['*2222', '442', '5.', '*3.']) {
    const m = makeModel(sig), sub = euclidSubtype(m) || 'wallpaper', open = defaultRiemannView(sub), viewOf = () => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
    const opts = { prints: ['jets', 'chain', 'clocks'], eye0: eye, flatChartOf: () => chart, defaultTabOf: () => 'pattern' };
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
  const opts = { prints: ['clocks'], eye0: eye, flatChartOf: () => 'riemann', defaultTabOf: () => 'pattern' };
  const h = lookOf('#k=3333&ball=1_0_0_0', makeModel('3333'), opts);
  assert.equal(h.ball, null);
});

// ---- far in

const W = 1705, H = 1082, EYE = { az: 0, el: 0, zoom: 1, roll: 0 }, OPTS = { prints: ['jets', 'clocks'], eye0: EYE, flatChartOf: (hash) => /chart=(\w+)/.exec(hash)?.[1] ?? 'plane', defaultTabOf: () => 'pattern' };
const latticeOf = (m) => (m.euclid ? modelOfEuclid(m.st) : modelOf(m.st));
/** (disc.js, D.cellScale: a cell wider than 2222's is drawn smaller) */
const scaleOf = (m) => { const { v1, v2 } = latticeOf(m), det = Math.abs(v1[0] * v2[1] - v1[1] * v2[0]); return m.euclid && det > 4.01 ? 2 / Math.sqrt(det) : 1; };
/** The address of the surface m on Riemann's sphere, as far in, as far aside and turned so. */
const addressOf = (m, zoom, off, ball) => {
  const viewOf = () => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
  return fullAddress({
    m, viewOf, fresh: { key: '', v: '', g: '' }, L: build(viewOf()), chartKind: 'disc', sphereChart: 'globe', activeEuclidChart: 'riemann', opensIn: () => 'plane', print: { kind: 'clocks', theta: [0, 0, 0, 0] }, marksOn: true, marksDefault: true,
    jetsLook: 'glow', jetsViscosity: 0.25, waveInks: 'kind', patZoom: zoom, viewOffset: off, riemannView: ball, stageView: EYE, eye0: EYE, sel: [], mainTab: 'pattern', defaultTabOf: () => 'pattern', decomposing: false, aboutToken: '', toyAsked: false, toy: false, zipPos: null, unfPos: null, playPath: null, isPlayingGo: false,
  });
};
/** A page that is opened at it: { m, zoom, off, ball }. */
const openedAt = (address) => { const m = decode(address), look = lookOf('#' + address, m, OPTS); return { m, zoom: look.zoom, off: look.viewOffset, ball: look.ball }; };
const pictureOf = ({ m, zoom, off, ball }) => { const base = 0.47 * H; return euclidChartGeom('riemann', W, H, { cellScale: scaleOf(m), zoom, riemannView: ball, panX: off[0] * base, panY: off[1] * base }); };
/** Which place of the pattern a pixel shows, in steps of the surface's lattice: what the picture's own anchor has, and what comes to that; and how many px a unit of the plane has there. */
function shows(pic, x, y) {
  const N = recordOf(pictureOf(pic)), at = placeAt(N, x, y), { v1, v2 } = latticeOf(pic.m), V = invE(pic.m.st.view), det = v1[0] * v2[1] - v1[1] * v2[0];
  const steps = (w, t) => { const p = [V[0] * w[0] + V[1] * w[1] + t * V[2], V[3] * w[0] + V[4] * w[1] + t * V[5]]; return [(v2[1] * p[0] - v2[0] * p[1]) / det, (v1[0] * p[1] - v1[1] * p[0]) / det]; };
  return at && { own: steps(N.w0, 1), more: steps(at.w, 0), px: at.px };
}
/** How far apart two pages show one place of the pattern, px, at the most; and whether every copy is the same copy, whatever the coloring. */
function apart(A, B) {
  const { v1, v2 } = latticeOf(A.m); let off = 0, same = true, n = 0;
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
    const a = shows(A, ((i + 0.5) / 5) * W, ((j + 0.5) / 5) * H), b = shows(B, ((i + 0.5) / 5) * W, ((j + 0.5) / 5) * H); if (!a || !b) { same &&= !a === !b; continue; }
    const d = [0, 1].map((k) => a.own[k] - b.own[k] + (a.more[k] - b.more[k])), whole = d.map(Math.round), r = d.map((v, k) => v - whole[k]);
    off = Math.max(off, Math.hypot(r[0] * v1[0] + r[1] * v2[0], r[0] * v1[1] + r[1] * v2[1]) * a.px); same &&= whole.every((v) => v % 720720 === 0); n++;
  }
  return { off, same, n };
}
/** Do two addresses say the same, but for a last digit that a rounding turned over? */
const alike = (a, b) => { const [x, y] = [a, b].map((t) => t.split(/[&=_]/)); return x.length === y.length && x.every((t, i) => t === y[i] || Math.abs(Number(t) - Number(y[i])) < 1.5e-7); };
/** Surfaces as a hand leaves them: lengths with more digits than an address tells, and the plane turned and slid, on one of them turned over too. */
const SURFACES = ['2222', '442', '*632', 'o', '4*2', '22*'].map((sig, i) => {
  const m = makeModel(sig), a = 0.7 + i, f = sig === '*632' ? -1 : 1;
  if (['2222', 'o', '22*'].includes(sig)) { setLen(m, 1, 1.2345678 + 0.1 * i); if (sig !== '22*') setTw(m, 1, 0.1234567); }
  m.st.view = [Math.cos(a), -f * Math.sin(a), 0.3 - i, Math.sin(a), f * Math.cos(a), 0.12345678, 0, 0, 1]; return [sig, m];
});

test('far in, an address says in a few short words where on Riemann\'s sphere the picture is, and opens it to a hundredth of a px, with every copy the same one, to ten thousand million times', () => {
  let n = 0;
  for (const [sig, m] of SURFACES) for (const Z of [8.5, 100, 1e4, 1e6, 1e8, 1e10]) for (const [cell, side, tilt] of [[900, 1, 0.3], [120, -1, 1.2], [500, 0, 0.05]]) {
    const S = 2.1 / scaleOf(m), d = angleFor(2, S, Z, cell); if (d === null) continue;
    const v = standing({ W, H, Z, d, side, tilt, stereoR: S }), was = { m, zoom: Z, off: [(v.cx - W / 2) / v.RpxBase, (v.cy - H / 2) / v.RpxBase], ball: v.riemannView };
    const words = addressOf(m, Z, was.off, was.ball), now = openedAt(words), { off, same } = apart(was, now), own = words.match(/bz=.*/)?.[0] ?? '';
    assert.ok(off < 0.01 && same, `${sig} at ${Z}: ${off} px off, ${same ? 'every' : 'not every'} copy itself, by ${words}`);
    assert.ok(own.length > 0 && own.length < 125 && !/[&](?:z|ball|pan)=/.test(words), own);
    // (a length is told to five places: where the surface has any, the place is the same one of a pattern a hair wider, and from then on it is told the same)
    const next = (at) => addressOf(at.m, at.zoom, at.off, at.ball), once = next(now);
    if (Z <= 1e6) assert.ok(alike(next(openedAt(once)), once) && (/[&]e=/.test(words) || alike(once, words)), `and the page that it opens says the same again: ${once}`);
    n++;
  }
  assert.ok(n > 60, `${n} pictures`);
});

test('the picture\'s middle may be beside the ball, or be infinity itself or the plane\'s own origin; and words that are no picture\'s are none', () => {
  const [, m] = SURFACES[1];
  for (const Z of [12, 5000]) for (const by of [0.1, 0.4]) {
    // (the ball's edge `by` of its radius at zoom 1 from the pane's middle, which is outside)
    const v = standing({ W, H, Z, d: 0.2, tilt: 1.45, stereoR: 2.1 }), l = Math.hypot(v.cx - W / 2, v.cy - H / 2), was = { m, zoom: Z, off: [v.cx - W / 2, v.cy - H / 2].map((x) => (x / l) * (Z + by)), ball: v.riemannView };
    const now = openedAt(addressOf(m, Z, was.off, was.ball)), { off, same, n } = apart(was, now);
    assert.ok(off < 0.01 && same && n > 2, `at ${Z}, the middle ${by} beside the ball: ${off} px off over ${n} places`);
  }
  for (const Z of [9, 1e4, 1e10]) {
    const far = openedAt(addressOf(m, Z, [0, 0], [1, 0, 0, 0, -1, 0, 0, 0, -1])), { b } = nearOf(pictureOf(far), [W / 2, H / 2]);
    assert.ok(1 / Math.hypot(...b) < 1e-3, `infinity itself at ${Z}: ${1 / Math.hypot(...b)} px from the middle`);
    const home = openedAt(addressOf(m, Z, [0, 0], [1, 0, 0, 0, 1, 0, 0, 0, 1])); assert.ok(Math.hypot(...recordOf(pictureOf(home)).w0) < 1e-6 && home.ball.every((x, i) => Math.abs(x - (i % 4 ? 0 : 1)) < 1e-6), `the origin itself at ${Z}: ${home.ball}`);
  }
  // one that says it is nearer than the chart goes opens at its end, on the same place
  const words = addressOf(m, 1e8, [2e7, 3e7], standing({ Z: 1e8, d: 1e-4 }).riemannView), deep = openedAt(words.replace(/bz=[^&]*/, 'bz=25').replace(/bf=([^_]*)/, (_, x) => 'bf=' + (Number(x) + 25 - Math.log(1e8)))), here = openedAt(words);
  assert.equal(deep.zoom, euclidZoomMax('riemann'));
  assert.ok(Math.abs(Math.hypot(...recordOf(pictureOf(deep)).w0) / Math.hypot(...recordOf(pictureOf(here)).w0) - 1) < 1e-6);
  const none = (hash) => { const { zoom, viewOffset, ball } = lookOf(hash, decode(hash), OPTS); return [zoom, viewOffset, ball]; };
  for (const bad of [words.replace(/&bp=.*/, ''), words.replace(/bm=[^&]*/, 'bm=1'), words.replace(/bz=[^&]*/, 'bz=x'), words.replace('chart=riemann', 'chart=proj'), words.replace(/bz=[^&]*/, 'bz=800'), words.replace(/bz=[^&]*/, 'bz=-800'), words.replace(/bm=[^&]*/, 'bm=1e12_0'), words.replace(/bf=[^&]*/, 'bf=-900_1')]) assert.deepEqual(none('#' + bad), [1, [0, 0], null], bad);
  assert.deepEqual(none('#k=5.&chart=riemann&' + words.match(/bz=.*/)[0]), [1, [0, 0], null], 'a rosette has no such zoom');
  // and a link that was made before Sun 27 Dec 2026 opens as ever
  assert.deepEqual(none('#k=442&chart=riemann&print=jets&ball=0.6_0_0.8_0&z=600&pan=-245.3116848_177.3612557'), [600, [-245.3116848, 177.3612557], quatToMat3([0.6, 0, 0.8, 0])]);
});
