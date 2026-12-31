// two-taps.test.js — two taps on one place bring the picture nearer there, twice as large (src/two-taps.js): his note of Mon 28 Dec 2026, 18:19, "I should be able to, like, double-tap and zoom into the pattern". The page's own disc,
// hand and camera, by a clock turned by hand (_pattern-hand.js), over the charts of the page's own lists and every hand; and the same on what Unfold has laid open. The figure of the Surface and the patch of Zip it up are in
// two-taps-figure.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';

import { CHARTS } from '../src/chart.js';
import { RADIAL_CHARTS } from '../src/radial-chart.js';
import { SPHERE_CENTRO_CHARTS, SPHERE_NONCENTRO_CHARTS } from '../src/sphere-chart.js';
import { EUCLID_FRIEZE_CHARTS, EUCLID_ROSETTE_CHARTS, EUCLID_WALLPAPER_CHARTS } from '../src/euclid-chart.js';
import { DEEP_ENTER_LOG_Z } from '../src/hyp-deep-zoom.js';
import { createApproach, createTaps, GIVES, NEARER, TWICE_SAYS, WAY_MS } from '../src/two-taps.js';
import { apply, inv } from '../src/hyp.js';
import { createFluidUi } from '../src/fluid-ui.js';
import { createPageCuts } from '../src/page-cuts.js';
import { PRINTS } from '../src/print-kinds.js';
import { along, apart, clock, line, patternUnder } from './_pattern-hand.js';
import { openSheet, reader, twoFingers } from './_open-hand-helpers.js';

const FRAME = 1000 / 60, HANDS = ['touch', 'pen', 'mouse'];
/** The Pattern's pane on his phone, held upright, and on his laptop, CSS px (tools/lib/devices.mjs). */
const PANES = [[412, 700], [1705, 1082]];
/** Every chart of the page's lists, with a surface of its kind. */
const EVERY = [
  ...[...CHARTS, ...RADIAL_CHARTS].map((chart) => ['*642', chart]), ['3333', 'uhp'], ['23i', 'disc'],
  ...EUCLID_WALLPAPER_CHARTS.map((chart) => ['442', chart]), ...EUCLID_FRIEZE_CHARTS.map((chart) => ['*22i', chart]), ...EUCLID_ROSETTE_CHARTS.map((chart) => ['*6•', chart]),
  ...SPHERE_CENTRO_CHARTS.map((chart) => ['*532', chart]), ...SPHERE_NONCENTRO_CHARTS.map((chart) => ['332', chart]),
];
/** What a picture keeps still wherever the hand is: a rosette its point, a strip its own line. */
const point = (S) => (S.m.st.rosette && S.page.view.rosetteChart === 'plane' ? [S.size[0] / 2, S.size[1] / 2] : null), isStrip = (S) => !!S.m.st.frieze && S.page.view.friezeChart === 'plane';
const wait = (ms) => { clock.now += ms; };
/** A tap of a hand at a place: down for `held` ms, up; and `rest` ms after it. */
function tap(S, at, { type = 'touch', held = 50, rest = 110, id = 1, ...more } = {}) {
  S.say('pointerdown', id, at, { pointerType: type, ...more }); wait(held); S.say('pointerup', id, at, { pointerType: type, ...more }); wait(rest);
}
/** Two of them on one place. */
const twice = (S, at, more) => { tap(S, at, more); tap(S, at, { ...more, rest: 0 }); };
const zoomOf = (S) => S.page.view.patZoom, logOf = (S) => S.page.view.patLogZoom;
/** Where the place of the pattern that is at `at` now stands later, in a picture of any depth: by the way that the page keeps, which has the changes of the deep camera in it. */
const held = (S, at) => {
  if (S.m.kind !== 'H') return S.hold(at);
  const own = apply(inv(S.page.view.gone), S.disc.toPoint(...at).p);
  return () => S.disc.toScreen(apply(S.page.view.gone, own), at);
};
/** A place of the picture aside from its middle: inside the disc, on the ball, on the ring. */
function aside(S) {
  const [w, h] = S.size, { disc } = S;
  if (S.page.view.friezeChart === 'ring' && S.m.st.frieze) return [disc.cx() + 0.5 * disc.Rpx(), disc.cy() + 0.2 * disc.Rpx()];
  const R = Math.min(disc.Rpx(), 0.45 * Math.min(w, h));
  return [w / 2 + 0.5 * R, h / 2 - (isStrip(S) ? 0 : 0.35) * R];
}

test('of two taps those are one that lift within the time that the page gives a finger, and a system a mouse, on one place', () => {
  const of = (type, ms, px, how = {}) => { const T = createTaps(), first = { type, x: 100, y: 200, at: 1000, held: 60 }; assert.equal(T.isSecond(first), false, 'the first is none'); return T.isSecond({ ...first, x: 100 + px, at: 1000 + ms, ...how }); };
  for (const type of ['touch', 'pen']) assert.deepEqual([of(type, 150, 0), of(type, 380, 0), of(type, 381, 0), of(type, 200, 36), of(type, 200, 36.5)], [true, true, false, true, false], type);
  assert.deepEqual([of('mouse', 500, 0), of('mouse', 501, 0), of('mouse', 200, 5), of('mouse', 200, 5.5)], [true, false, true, false]);
  assert.deepEqual([of('touch', 200, 0, { held: 321 }), of('touch', 200, 0, { type: 'mouse' })], [false, false], 'nor one that is held, nor another hand\'s');
  // (and three of them are two and one)
  const T = createTaps(), at = (ms) => T.isSecond({ type: 'touch', x: 0, y: 0, at: ms, held: 50 });
  assert.deepEqual([at(0), at(200), at(400), at(600)], [false, true, false, true]);
  T.isSecond({ type: 'touch', x: 0, y: 0, at: 1200, held: 50 }); T.forget(); assert.equal(at(1300), false);
});

test('the way nearer is twice as large at its end, to the last digit, evenly gone, and one that is asked for on the way goes on from there', () => {
  const play = (A, dt = FRAME) => { const steps = []; while (A.isOn()) { assert.ok(steps.length < 400); steps.push(A.step(dt)); } return steps; }, sum = (list) => list.reduce((a, b) => a + b, 0);
  for (const dt of [FRAME, 1000 / 120, 33.4, 11, 2]) {
    const A = createApproach(); A.add(); const steps = play(A, dt);
    assert.ok(Math.abs(sum(steps) - Math.LN2) < 1e-12 && Math.abs(steps.length * dt - WAY_MS) <= dt, `${dt} ms: ${sum(steps)} in ${steps.length} steps`);
    assert.ok(Math.min(...steps) > 0 && Math.max(...steps) < 1.55 * (Math.LN2 / steps.length) && steps[0] < 0.35 * Math.max(...steps) && steps.at(-1) < 0.35 * Math.max(...steps), `${dt} ms: it sets off softly, comes to rest softly, and is never quick: ${steps.map((s) => s.toFixed(3)).join(' ')}`);
  }
  const A = createApproach(); A.add(); const steps = Array.from({ length: 12 }, () => A.step(FRAME)); A.add(); steps.push(...play(A));
  assert.ok(Math.abs(sum(steps) - 2 * Math.LN2) < 1e-12, 'four times as large after two');
  assert.ok(steps.slice(3, -4).every((s) => s > 0.01), `and there is no rest between them: ${steps.map((s) => s.toFixed(3)).join(' ')}`);
  assert.ok(Math.abs((A.add(), A.step(100), A.left()) - (Math.LN2 - Math.LN2 * (3 / 9 - 2 / 27))) < 1e-12);
  const G = createApproach(); G.give(); const way = play(G); let least = 0, at = 0; for (const s of way) { at += s; least = Math.min(least, at); }
  assert.ok(Math.abs(at) < 1e-12 && least < -0.95 * GIVES && least >= -GIVES, 'at the end it gives way and is there again');
  assert.equal(NEARER, Math.LN2);
});

test('two taps of a finger or a pencil, and two clicks of a mouse, make the picture twice as large in every chart, in a third of a second, and the place under the hand stays under it to the px all the way', () => {
  const said = [];
  for (const size of PANES) for (const [sig, chart] of EVERY) for (const type of HANDS) {
    const S = patternUnder(sig, { chart, size }), at = aside(S), P = held(S, point(S) ?? at), stood = point(S) ?? at, z = zoomOf(S), name = `${sig} on ${chart}, ${type}, ${size[0]} px wide`;
    // (a strip keeps its own line in the middle, and its places go along that alone)
    const off = () => (isStrip(S) ? Math.abs(P()[0] - stood[0]) : apart(P(), stood));
    twice(S, at, { type });
    let most = 0, n = 0, leap = 0, was = logOf(S);
    while (S.disc.moving() && n < 60) { S.frames(); n++; most = Math.max(most, off()); leap = Math.max(leap, logOf(S) - was); was = logOf(S); }
    // (the half-plane's zoom is told by where its rim stands: what grows there is looked for in the next test)
    const grown = zoomOf(S) / z, soft = chart === 'ring' ? 1.5 : 2;
    if (chart !== 'uhp' && !(grown > soft - 1e-9 && grown < 2 + 1e-9)) said.push(`${name}: ${grown.toFixed(4)} times as large`);
    if (!(most < 0.05)) said.push(`${name}: the place slips by ${most.toFixed(2)} px`);
    if (!(n >= 15 && n <= 20)) said.push(`${name}: ${n} pictures`);
    if (chart !== 'uhp' && !(leap < 0.075)) said.push(`${name}: ${leap.toFixed(3)} in one picture`);
  }
  assert.deepEqual(said, []);
});

test('the picture of after is the one that two fingers make of it which spread to twice their distance about that place', () => {
  const said = [];
  for (const [sig, chart] of EVERY) {
    const [one, two] = ['taps', 'a pinch'].map((how) => {
      const S = patternUnder(sig, { chart, size: PANES[1] }), at = aside(S), places = [at, [at[0] + 30, at[1]], [at[0], at[1] + 30], [at[0] - 60, at[1] - 20]].map((p) => held(S, p));
      if (how === 'taps') { twice(S, at); S.frames(30); } else { twoFingers(S, [[at[0] - 40, at[1]], [at[0] + 40, at[1]]], [[at[0] - 80, at[1]], [at[0] + 80, at[1]]])(); S.frames(40); }
      return [...places.map((p) => p()), [zoomOf(S), 0]];
    });
    const off = Math.max(...one.map((p, i) => apart(p, two[i]))); if (!(off < 0.5)) said.push(`${sig} on ${chart}: ${off.toFixed(2)} px apart, ${one.at(-1)[0]} and ${two.at(-1)[0]} times`);
  }
  assert.deepEqual(said, []);
});

test('at every depth of the endless zoom, and through 16 times', () => {
  const said = [];
  for (const [sig, charts] of [['*642', ['disc', 'klein', 'uhp', 'band']], ['3333', ['disc', 'band']]]) for (const chart of charts) for (const z of [9, 14.6, 60, 1e4, 1e9]) for (const type of ['touch', 'mouse']) {
    const S = patternUnder(sig, { chart, size: PANES[0] }); S.page.view.zoomAxis = null;
    for (let i = 0; i < 400 && logOf(S) < Math.log(z); i++) S.parts.camera.zoomPattern(1.25, 230, 300, Math.min(Math.log(1.25), Math.log(z) - logOf(S) + 1e-9)); S.frames(3);
    const at = [150, 420], P = held(S, at), was = logOf(S), deep = !!S.disc.deep(), name = `${sig} on ${chart} at ${z} times, ${type}`; let most = 0;
    twice(S, at, { type }); for (let i = 0; i < 24; i++) { S.frames(); most = Math.max(most, apart(P(), at)); }
    if (!(most < 0.1)) said.push(`${name}: the place slips by ${most.toFixed(2)} px`);
    if (chart !== 'uhp' && !(Math.abs(logOf(S) - was - Math.LN2) < 1e-6)) said.push(`${name}: by ${(logOf(S) - was).toFixed(4)}`);
    if (z === 14.6 && !(!deep && S.disc.deep() && logOf(S) > DEEP_ENTER_LOG_Z)) said.push(`${name}: not through 16`);
  }
  // (and into Riemann's sphere and the inverted plane, by the plane's infinity)
  for (const [chart, z] of [['riemann', 40], ['riemann', 3000], ['riemann', 2e6], ['inverted', 30], ['inverted', 4000]]) {
    const S = patternUnder('442', { chart, size: PANES[1] }); if (chart === 'riemann') { S.page.view.riemannView = [1, 0, 0, 0, -0.8, -0.6, 0, 0.6, -0.8]; S.frames(); }
    const G = S.disc.euclidGeom(), M = G.riemannView, at = [G.cx - G.Rpx * M[2] + 0.03, G.cy + G.Rpx * M[5] + 0.02];
    for (let i = 0; i < 200 && zoomOf(S) < z; i++) S.parts.camera.zoomPattern(1.25, ...at); S.frames(3);
    const P = S.hold(at), was = zoomOf(S); let most = 0; twice(S, at); for (let i = 0; i < 24; i++) { S.frames(); most = Math.max(most, apart(P(), at)); }
    if (!(most < 0.1 && Math.abs(zoomOf(S) / was - 2) < 1e-6)) said.push(`442 on ${chart} at ${z} times: ${(zoomOf(S) / was).toFixed(3)} times as large, ${most.toFixed(2)} px aside`);
  }
  assert.deepEqual(said, []);
});

test('two and three double taps on one place keep it there, one that comes in the middle of the way before it goes on from where that is, and one at another place holds that', () => {
  const said = [];
  for (const [sig, chart] of EVERY.filter(([, chart]) => chart !== 'ring')) for (const rest of [400, 60]) {
    const S = patternUnder(sig, { chart, size: PANES[0] }), at = aside(S), stood = point(S) ?? at, P = held(S, stood), z = zoomOf(S), name = `${sig} on ${chart}, ${rest} ms between them`; let most = 0;
    const off = () => (isStrip(S) ? Math.abs(P()[0] - stood[0]) : apart(P(), stood));
    for (let k = 0; k < 2; k++) { twice(S, at); for (let i = 0; i < rest / FRAME; i++) { S.frames(); most = Math.max(most, off()); } }
    for (let i = 0; i < 40; i++) { S.frames(); most = Math.max(most, off()); }
    if (!(most < 0.1)) said.push(`${name}: the place slips by ${most.toFixed(2)} px`);
    if (chart !== 'uhp' && !(zoomOf(S) / z > 4 - 1e-6 && zoomOf(S) / z < 4 + 1e-6)) said.push(`${name}: ${(zoomOf(S) / z).toFixed(3)} times`);
    // (elsewhere in the middle of a third)
    if (point(S) || isStrip(S)) continue;
    twice(S, at); S.frames(3); const there = [at[0] - 40, at[1] + 30]; tap(S, there); tap(S, there, { rest: 0 }); const Q = held(S, there); let far = 0; for (let i = 0; i < 40; i++) { S.frames(); far = Math.max(far, apart(Q(), there)); }
    if (!(far < 0.15)) said.push(`${name}: the second place slips by ${far.toFixed(2)} px`);
  }
  assert.deepEqual(said, []);
});

test('the half-plane as a catalogue opens it goes nearer about the place that was tapped as well, where a wheel has it go along its line', () => {
  for (const type of HANDS) for (const at of [[850, 300], [250, 640], [600, 700]]) {
    const S = patternUnder('3333', { chart: 'uhp' }); S.parts.charts.openAxis(false); assert.ok(S.page.view.zoomAxis);
    const P = held(S, at), Q = held(S, [at[0] + 20, at[1]]); let most = 0;
    twice(S, at, { type }); for (let i = 0; i < 24; i++) { S.frames(); most = Math.max(most, apart(P(), at)); }
    assert.ok(most < 0.1 && Math.abs(apart(P(), Q()) - 40) < 0.5, `${type} at ${at}: it slips by ${most.toFixed(2)} px, and 20 px are ${apart(P(), Q()).toFixed(1)}`);
  }
});

test('by the rim, and beside a disc or a ball, where nothing is, it is a zoom as a wheel makes it there', () => {
  for (const [sig, chart] of [['*642', 'disc'], ['*642', 'klein'], ['3333', 'soft'], ['442', 'proj'], ['442', 'riemann'], ['*532', 'globe'], ['332', 'lambert'], ['5•', 'riemann']]) for (const part of [0.97, 1.1]) for (const type of ['touch', 'mouse']) {
    const S = patternUnder(sig, { chart }), W = patternUnder(sig, { chart }), R = S.disc.Rpx(), at = [600 + part * R * Math.cos(0.7), 400 - part * R * Math.sin(0.7)], P = part < 1 ? held(S, at) : null, name = `${sig} on ${chart} at ${part} of its radius, ${type}`;
    twice(S, at, { type }); S.frames(30);
    // (a wheel that asks for as much, all of it by a pinch: no notch of a mouse)
    for (let i = 0; i < 10; i++) { W.say('wheel', 0, at, { deltaX: 0, deltaY: -Math.LN2 * 10, deltaMode: 0, ctrlKey: true }); W.frames(); } W.frames(40);
    assert.ok(Math.abs(zoomOf(S) - 2) < 1e-9, `${name}: ${zoomOf(S)} times`);
    if (P) assert.ok(apart(P(), at) < 0.1, `${name}: it slips by ${apart(P(), at).toFixed(2)} px`);
    assert.ok(apart([S.disc.cx(), S.disc.cy()], [W.disc.cx(), W.disc.cy()]) < 0.1 && Math.abs(zoomOf(W) - 2) < 1e-6, `${name}: its middle is at ${[S.disc.cx(), S.disc.cy()].map(Math.round)}, a wheel's at ${[W.disc.cx(), W.disc.cy()].map(Math.round)}`);
  }
});

test('a picture that is as near as it comes gives way a little and comes back: the tap is not dead, and the picture is where it was', () => {
  for (const [sig, chart] of EVERY.filter(([, chart]) => !['disc', 'klein', 'uhp', 'band'].includes(chart))) for (const type of ['touch', 'mouse']) {
    const S = patternUnder(sig, { chart, size: PANES[0] }), at = aside(S), name = `${sig} on ${chart}, ${type}`;
    let n = 0; for (; n < 60 && (n < 1 || S.near !== zoomOf(S)); n++) { S.near = zoomOf(S); S.parts.camera.zoomPattern(1.4, ...at); wait(20); }
    S.frames(40); const end = zoomOf(S), stood = point(S) ?? at, P = held(S, stood), off = () => (isStrip(S) ? Math.abs(P()[0] - stood[0]) : apart(P(), stood)); let least = end, most = 0, slips = 0; n = 0;
    twice(S, at, { type }); while (S.disc.moving() && n < 60) { S.frames(); n++; least = Math.min(least, zoomOf(S)); most = Math.max(most, zoomOf(S)); slips = Math.max(slips, off()); }
    assert.ok(least < 0.95 * end && least > 0.9 * end && Math.abs(zoomOf(S) / end - 1) < 1e-9 && most <= end * (1 + 1e-12), `${name}: from ${end} it goes to ${least}, and is at ${zoomOf(S)}`);
    assert.ok(slips < 0.1 && n < 24, `${name}: ${slips.toFixed(2)} px aside, ${n} pictures`);
  }
});

/** What a page hears of a hand, by name; and the choice that a tap under the scissors makes, as the page has it (page-cuts.js). */
function heard(sig, more = {}) {
  const S = patternUnder(sig, more), did = [], { parts, page } = S, note = (what, on, name, back) => { const own = on[name]; on[name] = (...v) => { did.push(what); return back ?? own?.(...v); }; };
  note('plays', parts.play, 'playAt', false); note('home', parts.places, 'wayHome');
  return { S, did, page, parts };
}

test('what a single tap does it does at once, and the second of the two does nothing but the zoom', () => {
  for (const type of HANDS) {
    const { S, did } = heard('*642', { chart: 'disc' }), at = [650, 420];
    tap(S, at, { type }); assert.deepEqual(did, ['plays'], `${type}: as it lifts, and no later`); assert.equal(zoomOf(S), 1);
    tap(S, at, { type }); S.frames(30); assert.deepEqual([did, +zoomOf(S).toFixed(9)], [['plays'], 2], `${type}: the second is a zoom alone, and takes nothing home`);
    // (a third by itself is a tap again)
    tap(S, at, { type }); S.frames(40); assert.deepEqual([did, +zoomOf(S).toFixed(9)], [['plays', 'plays'], 2], type);
  }
});

test('under the scissors two taps on one place choose nothing and let go of nothing: what was chosen before them is chosen still', () => {
  for (const [what, hit] of [['on a feature', { f: 2 }], ['on one that is chosen', { f: 0 }], ['beside all of them', null]]) for (const before of [[], [{ f: 0 }], [{ f: 0 }, { f: 1 }]]) for (const type of HANDS) {
    const S = patternUnder('3333', { chart: 'disc' }), { page, parts } = S, told = []; page.layout.decomposing = true;
    Object.assign(parts, { print: { ...parts.print, syncTorus() {} }, url: new Proxy({}, { get: () => () => { told.push(page.choice.sel.map((e) => e.f).join('')); } }) });
    const ask = { fluidy: () => false, viewOf: () => null, isFeat: () => true, onBand: () => false }, quiet = new Proxy({}, { get: () => () => {} });
    parts.cuts = createPageCuts({ page, ask, parts: { ...parts, aim: { aim: {} }, fluid: quiet, stage: quiet, words: quiet, cards: quiet, meters: { getSkipLog: () => null, fidelity: quiet }, loop: quiet, charts: quiet, scene: quiet, layout: quiet } });
    parts.pick = { hitAt: () => hit }; parts.cuts.promote = (x) => x;
    page.choice.sel = before.slice(); const name = `${type}, ${what}, with ${before.length} chosen`, at = [650, 420], names = () => page.choice.sel.map((e) => e.f).join('');
    tap(S, at, { type }); const once = names(), want = !hit ? '' : before.some((e) => e.f === hit.f) ? before.filter((e) => e.f !== hit.f).map((e) => e.f).join('') : [...before, hit].slice(-2).map((e) => e.f).join('');
    assert.equal(once, want, `${name}: the first tap does what a tap does, at once`);
    tap(S, at, { type }); assert.equal(names(), before.map((e) => e.f).join(''), `${name}: and after the second it is as it was`);
    if (once !== names()) assert.equal(told.at(-1), names(), `${name}: and the address says so`);
    S.frames(30); assert.ok(Math.abs(zoomOf(S) - 2) < 1e-9, name);
    // (and a tap that comes by itself later chooses, as ever)
    wait(700); tap(S, at, { type }); assert.equal(names(), want, name);
  }
});

test('two taps on two places, late ones, one that is held, a tap and a drag, a drag and a tap, and two of a mouse\'s other button are no double tap', () => {
  const at = [650, 420], hands = {
    'two places': (S, type) => { tap(S, at, { type }); tap(S, [at[0] + 40, at[1]], { type }); },
    'too late': (S, type) => { tap(S, at, { type, rest: 480 }); tap(S, at, { type }); },
    'the first is held': (S, type) => { tap(S, at, { type, held: 400 }); tap(S, at, { type }); },
    'the second is held': (S, type) => { tap(S, at, { type }); tap(S, at, { type, held: 520 }); },
    'a tap and a drag': (S, type) => { tap(S, at, { type }); S.say('pointerdown', 1, at, { pointerType: type }); for (let i = 1; i < 5; i++) { S.say('pointermove', 1, [at[0] + 6 * i, at[1]], { pointerType: type }); S.frames(); } S.frames(6); S.say('pointerup', 1, [at[0] + 24, at[1]], { pointerType: type }); },
    'a drag and a tap': (S, type) => { along(S, line([at[0] - 20, at[1]], at, 4), { type, stay: 1 })(); wait(60); tap(S, at, { type }); },
    'a tap, a flick and a tap': (S, type) => { tap(S, at, { type, rest: 40 }); along(S, line([at[0] - 30, at[1]], at, 3), { type, stay: 0 })(); wait(30); tap(S, at, { type }); },
    'a finger and a mouse': (S) => { tap(S, at, { type: 'touch' }); tap(S, at, { type: 'mouse' }); },
  };
  for (const [name, hand] of Object.entries(hands)) for (const type of HANDS) { const S = patternUnder('*642', { chart: 'disc' }); hand(S, type); S.frames(60); assert.equal(zoomOf(S), 1, `${name}, ${type}`); }
  // (a second button says a menu, and Control with the first is one on a Mac)
  for (const more of [{ button: 2 }, { ctrlKey: true }]) { const S = patternUnder('*642', { chart: 'disc' }); for (let i = 0; i < 2; i++) tap(S, at, { type: 'mouse', ...more }); S.frames(40); assert.equal(zoomOf(S), 1); }
  // (two fingers that come down and go up twice are no finger's two taps)
  const S = patternUnder('*642', { chart: 'disc' });
  for (let i = 0; i < 2; i++) { S.say('pointerdown', 1, at); S.say('pointerdown', 2, [at[0] + 90, at[1]]); wait(50); S.say('pointerup', 1, at); S.say('pointerup', 2, [at[0] + 90, at[1]]); wait(90); } S.frames(40);
  assert.equal(zoomOf(S), 1, 'two fingers, twice');
});

test('nor are two dabs of a hand that draws, a pencil\'s or a finger\'s: each is a dab', () => {
  for (const type of HANDS) {
    const S = patternUnder('*642', { chart: 'disc' }), did = []; S.parts.copies.painting = () => true;
    Object.assign(S.parts.fluid, { onPaintStart: () => did.push('down'), onPaintEnd: (id, wasTap) => did.push(wasTap ? 'dab' : 'stroke') });
    twice(S, [650, 420], { type }); S.frames(40);
    assert.deepEqual([did, zoomOf(S)], [['down', 'dab', 'down', 'dab'], 1], type);
  }
});

test('a tremble of the finger is a tap yet, and the picture comes nearer about where it lifts', () => {
  const S = patternUnder('442', { chart: 'plane' }), at = [500, 300], P = S.hold(at);
  tap(S, [508, 295]); S.say('pointerdown', 1, [498, 301]); wait(30); S.say('pointermove', 1, at); wait(20); S.say('pointerup', 1, at); S.frames(30);
  assert.ok(Math.abs(zoomOf(S) - 2) < 1e-9 && apart(P(), at) < 0.05, `${zoomOf(S)} times, ${apart(P(), at)} px aside`);
});

test('a flick that runs on is stopped by the first tap as ever, and the two of them bring it nearer', () => {
  for (const [sig, chart] of [['*642', 'disc'], ['442', 'plane'], ['*532', 'globe'], ['3333', 'band']]) for (const type of HANDS) {
    const { S, did } = heard(sig, { chart }); along(S, line([500, 420], [640, 380], 6), { type, stay: 0 })(); S.frames(4); assert.ok(S.disc.isAutonomous(), `${sig} on ${chart}, ${type}: it runs`);
    const at = [560, 380]; tap(S, at, { type }); const P = held(S, at); S.frames(); assert.ok(!S.disc.isAutonomous() && apart(P(), at) < 0.01, 'and stands under the first tap'); assert.deepEqual(did, [], 'which does nothing else');
    tap(S, at, { type, rest: 0 }); let most = 0; for (let i = 0; i < 24; i++) { S.frames(); most = Math.max(most, apart(P(), at)); }
    assert.ok(Math.abs(zoomOf(S) - 2) < 1e-9 && most < 0.05, `${sig} on ${chart}, ${type}: ${zoomOf(S)} times, ${most.toFixed(2)} px aside`);
  }
});

test('a hand that takes hold of the picture while it still comes nearer has the place under it, and keeps that', () => {
  const said = [];
  // (a tube's geodesic strip has it by its line, as the band: how far along that, and how far off it. A mouse's hold there was read as a place of the disc, the way nearer was led about that, and the picture went up and down by whole windows, as far as 1,069 px in one picture. Until
  // Wed 30 Dec 2026)
  for (const [sig, chart] of [['*642', 'disc'], ['*642', 'klein'], ['3333', 'band'], ...['ff', 'fx', 'f*', '22f'].map((sig) => [sig, 'geodesic']), ['442', 'plane'], ['442', 'inverted'], ['2222', 'riemann'], ['*532', 'globe'], ['332', 'stereo']]) for (const type of HANDS) for (const after of [1, 6, 12]) {
    const S = patternUnder(sig, { chart }), at = [680, 330], from = [520, 450], name = `${sig} on ${chart}, ${type}, ${after} pictures after them`; twice(S, at, { type }); S.frames(after);
    S.say('pointerdown', 1, from, { pointerType: type }); const P = held(S, from); let most = 0, leap = 0; S.frames(); most = Math.max(most, apart(P(), from));
    const to = (i) => [from[0] + 5 * i, from[1] - 3 * i]; for (let i = 1; i <= 14; i++) { const was = P(); S.say('pointermove', 1, to(i), { pointerType: type }); S.frames(); leap = Math.max(leap, apart(P(), was)); }
    if (!(leap < 10)) said.push(`${name}: what it holds goes ${leap.toFixed(0)} px in a picture in which the hand goes 6`);
    S.frames(30); const off = apart(P(), to(14)); S.say('pointerup', 1, to(14), { pointerType: type });
    // (a ball is turned by the way of the hand and zoomed about it in turns, and by its curve a px or two of that are left)
    if (!(most < 0.05 && off < (S.m.kind === 'S' || chart === 'riemann' || chart === 'inverted' ? 4 : 0.5))) said.push(`${name}: ${most.toFixed(2)} px aside as it stands there, ${off.toFixed(2)} px after its way`);
    if (chart !== 'ring' && !(Math.abs(zoomOf(S) - 2) < 1e-9)) said.push(`${name}: ${zoomOf(S)} times`);
  }
  assert.deepEqual(said, []);
});

test('Play goes on through it, about the middle of the picture, as under a wheel and a pinch', () => {
  for (const [sig, chart] of [['*642', 'disc'], ['*642', 'klein'], ['3333', 'band'], ['2222', 'plane'], ['2222', 'riemann'], ['*532', 'globe']]) for (const type of HANDS) {
    const S = patternUnder(sig, { chart, plays: true }), { play } = S.parts; play.goOn(true); S.frames(60); const q = play.getPlay(), z = zoomOf(S), was = q.done, mid = [S.disc.cx(), S.disc.cy()];
    twice(S, [744, 330], { type }); let least = Infinity, done = q.done; for (let i = 0; i < 30; i++) { S.frames(); least = Math.min(least, q.done - done); done = q.done; }
    assert.ok(play.getPlay() === q && done > was && least > 0, `${sig} on ${chart}, ${type}: Play has gone on, by ${least} a picture at the least`);
    assert.ok(Math.abs(zoomOf(S) / z - 2) < 1e-9 && apart([S.disc.cx(), S.disc.cy()], mid) < 0.01, `${sig} on ${chart}, ${type}: ${zoomOf(S) / z} times, its middle at ${[S.disc.cx(), S.disc.cy()]}`);
  }
});

test('a mark that is tapped twice is brought nearer and turns nothing: what the first tap has begun goes back. However often it is tapped, no turn is left in the middle', () => {
  // (the second tap began another turn from where the first had come to, and the pattern stood turned by the part between them. Gone on with, one turn took four times as long as the zoom, and under the prints that show their marks a
  // third of the picture lies on one)
  for (const [sig, chart] of [['2222', 'plane'], ['442', 'plane'], ['*532', 'globe'], ['*532', 'stereo'], ['*642', 'disc'], ['*642', 'klein'], ['3333', 'uhp'], ['3333', 'band'], ['2222', 'riemann']]) for (const taps of [1, 2, 3, 4, 6]) {
    const at = [690, 350], S = patternUnder(sig, { chart, plays: true, playable: (S) => ({ kind: 'turn', p: S.mark(), total: Math.PI, swing: 0.5 }) }); S.page.view.zoomAxis = null;
    // (the mark is a place of the pattern: where that stands now)
    const M = held(S, at); S.mark = () => { const q = S.disc.toPoint(...M()); return S.m.kind === 'E' ? q.z.slice(0, 2) : q.p.slice(); };
    const E = held(S, [at[0] + 3, at[1]]), z = logOf(S), finger = [at[0] + 6, at[1] + 5], F = held(S, finger);
    for (let i = 0; i < taps; i++) { tap(S, finger, { rest: 90 }); S.frames(1 + (i % 2)); }
    assert.ok(S.parts.play.getPlay(), `${sig} on ${chart}: it turns`); S.frames(300); assert.equal(S.parts.play.getPlay(), null);
    const m = M(), e = E(), turned = Math.atan2(m[1] - e[1], e[0] - m[0]), begun = taps % 2, want = begun * Math.PI, off = Math.abs(Math.atan2(Math.sin(turned - want), Math.cos(turned - want)));
    // (the angle is read over some px of a chart that bends lines)
    assert.ok(off < 0.05, `${sig} on ${chart}, ${taps} taps: ${begun} half turns, and it stands ${((off * 180) / Math.PI).toFixed(1)} degrees beside that`);
    // (and the place that was tapped is under the finger again. A ball is turned to keep it there, step by step, and by its curve there is a px left of that)
    if (!begun && S.m.kind !== 'S') assert.ok(apart(F(), finger) < 0.1, `${sig} on ${chart}, ${taps} taps: the place under the finger stands ${apart(F(), finger).toFixed(2)} px aside`);
    else if (!begun) assert.ok(apart(F(), finger) < 0.05 * 2 ** Math.floor(taps / 2) * apart(at, finger) * taps, `${sig} on ${chart}, ${taps} taps: ${apart(F(), finger).toFixed(2)} px aside`);
    // (the plane ends at 8 times, softly)
    if (chart !== 'uhp' && taps < 6) assert.ok(Math.abs(logOf(S) - z - Math.floor(taps / 2) * Math.LN2) < 1e-6, `${sig} on ${chart}, ${taps} taps: nearer by ${logOf(S) - z}`);
    // (and the mark goes from the hand as the zoom has it, on a ball less, and no farther)
    const far = apart(m, finger) / apart(at, finger), most = 2 ** Math.floor(taps / 2); if (taps < 6) assert.ok(far > 0.5 * most && far < 1.3 * most, `${sig} on ${chart}, ${taps} taps: the mark is ${far.toFixed(2)} times as far from the finger, for ${most}`);
  }
});

test('the way back of a tapped turn is soft: it slows down, turns round and rests with no leap, from a fifth of the turn at the most, and is over with the zoom', () => {
  for (const [sig, chart] of [['2222', 'plane'], ['*532', 'globe'], ['*642', 'disc']]) for (const rest of [60, 110, 200]) {
    const at = [690, 350], S = patternUnder(sig, { chart, plays: true, playable: (S) => ({ kind: 'turn', p: S.mark(), total: Math.PI, swing: 0.5 }) }), M = held(S, at); S.mark = () => { const q = S.disc.toPoint(...M()); return S.m.kind === 'E' ? q.z.slice(0, 2) : q.p.slice(); };
    const done = [0], went = () => { S.frames(); const q = S.parts.play.getPlay(); done.push(q ? q.done : 0); return q; };
    S.say('pointerdown', 1, at); wait(50); S.say('pointerup', 1, at); for (let i = 0; i < Math.round(rest / FRAME); i++) went(); S.say('pointerdown', 1, at); for (let i = 0; i < 3; i++) went(); S.say('pointerup', 1, at); const begun = done.length; let n = 0; while (went()) n++;
    const steps = done.slice(1).map((v, i) => v - done[i]), turns = steps.slice(1).map((v, i) => Math.abs(v - steps[i])), name = `${sig} on ${chart}, ${rest} ms between them`;
    assert.ok(n <= 20 && Math.max(...done) < 0.2 * Math.PI && Math.abs(done.at(-1)) < 1e-9, `${name}: it is over ${n} pictures after the second, and went as far as ${((Math.max(...done) * 180) / Math.PI).toFixed(1)} degrees`);
    // (from one picture to the next its pace changes by no more than a turn's own does as it sets out and lands, and a third)
    assert.ok(Math.max(...turns) < 0.03, `${name}: ${steps.slice(begun - 3).map((s) => ((s * 180) / Math.PI).toFixed(2)).join(' ')} degrees a picture`);
  }
  // (two slow clicks of a mouse: more than half of the turn is made, and it goes on to its own end)
  { const at = [690, 350], S = patternUnder('2222', { chart: 'plane', plays: true, playable: (S) => ({ kind: 'turn', p: S.mark(), total: Math.PI, swing: 0 }) }), M = S.hold(at), E = S.hold([at[0] + 30, at[1]]); S.mark = () => S.disc.toPoint(...M()).z.slice(0, 2); tap(S, at, { type: 'mouse', rest: 0 }); S.frames(27); S.say('pointerdown', 1, at, { pointerType: 'mouse' }); S.frames(2); S.say('pointerup', 1, at, { pointerType: 'mouse' }); let was = S.parts.play.getPlay().done; assert.ok(was > 0.5 * Math.PI && was < 0.8 * Math.PI, `${was}`); for (let q; (q = S.parts.play.getPlay()); was = q.done) { S.frames(); assert.ok(q.done >= was - 1e-12, 'and never back'); } S.frames(20); const m = M(), e = E(); assert.ok(Math.abs(Math.abs(Math.atan2(m[1] - e[1], e[0] - m[0])) - Math.PI) < 1e-6 && Math.abs(zoomOf(S) - 2) < 1e-9, 'half round, and twice as large'); }
  // (once round a cusp, which is a mark as well: the picture is where it was)
  for (const X0 of [[1, 0, 1], [-1.2, 1.6, 2]]) { const S = patternUnder('23i', { chart: 'disc', plays: true, playable: (S) => { const X = apply(S.page.view.gone, X0); return { kind: 'round', X: [X[0], X[1], Math.hypot(X[0], X[1])], total: 1, swing: 1 }; } }); let far = 0; tap(S, [690, 350], { rest: 0 }); for (let i = 0; i < 9; i++) S.frames(); tap(S, [690, 350], { rest: 0 }); for (let i = 0; i < 40; i++) { S.frames(); far = Math.max(far, S.page.view.gone[8]); } assert.ok(far > 1 + 1e-6 && S.page.view.gone.every((v, i) => Math.abs(v - (i % 4 ? 0 : 1)) < 1e-9) && !S.parts.play.getPlay() && Math.abs(zoomOf(S) - 2) < 1e-9, `round ${X0}: ${S.page.view.gone.map((v) => v.toFixed(4))}, ${zoomOf(S)} times`); }
  // (a mark whose turn is under way: two taps on it take back their own, and that one goes on to its end)
  const at = [690, 350], S = patternUnder('2222', { chart: 'plane', plays: true, playable: (S) => ({ kind: 'turn', p: S.mark(), total: Math.PI, swing: 0.5 }) }), M = S.hold(at), E = S.hold([at[0] + 30, at[1]]); S.mark = () => S.disc.toPoint(...M()).z.slice(0, 2);
  tap(S, at); S.frames(27); tap(S, at); S.frames(3); tap(S, at); S.frames(200); const m = M(), e = E(), turned = Math.atan2(m[1] - e[1], e[0] - m[0]);
  assert.ok(Math.abs(Math.abs(turned) - Math.PI) < 1e-6 && Math.abs(zoomOf(S) - 2) < 1e-9, `one half turn in all, and it stands at ${((turned * 180) / Math.PI).toFixed(1)} degrees, ${zoomOf(S)} times`);
});

test('a reader of the screen hears of it under every print, but where a drag draws and two taps are two dabs', () => {
  const said = (printKind, mode, { isWaves = false, has = true } = {}) => {
    let words = ''; const isEngine = ['jets', 'fluid'].includes(printKind), isClocks = printKind === 'clocks';
    createFluidUi({ deps: { getPrintKind: () => printKind, stage2: null, fluidBarEl: null, canvas: { setAttribute: (_, v) => { words = v; } } }, loop: { fluidDomain: has ? {} : null, jetsMode: mode, clocksMode: mode, fluidMode: mode }, ask: { inkMode: () => mode, isWaves: () => isWaves, isFields: () => false, standsIn: () => isWaves, pencilHere: () => !isWaves, isFluidPrint: () => isEngine, isClocksOverlay: () => isClocks && !isWaves, usesFluidLayer: () => isEngine || isClocks } }).sync();
    return words.includes(TWICE_SAYS);
  };
  // (the Fluid's own way, to draw, stands while any other print is on)
  for (const kind of PRINTS) { const paints = ['jets', 'fluid', 'clocks'].includes(kind); assert.deepEqual([said(kind, 'pan'), said(kind, 'draw')], kind === 'draw' ? [false, false] : [true, !paints], kind); }
  assert.ok(said('jets', 'draw', { isWaves: true }), 'the Ripples take no ink');
});

test('on what Unfold has laid open it is the same: the place stays under the hand, and nothing is taken back', () => {
  const said = [];
  for (const [sig, more] of [['*642', {}], ['3333', { chart: 'klein' }], ['442', {}], ['*532', {}], ['22i', {}], ['5•', {}], ['3333', { chart: 'band' }]]) for (const tile of [0, 0.3, 0.8]) for (const type of HANDS) {
    const S = openSheet(sig, { tile, ...more }), { mid, r } = S.picture(), z = zoomOf(S), name = `${sig} lying open, ${tile} of the copies' way, ${type}`, kept = /•/.test(sig), at = [mid[0] + (S.m.kind === 'S' ? 0.3 * r : 90), mid[1] - (/i$|∞$/.test(sig) ? 0 : 60)], stood = kept ? mid : at, own = S.under(stood); let most = 0;
    twice(S, at, { type }); for (let i = 0; i < 24; i++) { S.frames(); most = Math.max(most, apart(S.at(own), stood)); }
    if (!(Math.abs(zoomOf(S) / z - 2) < 1e-6 && most < 0.1)) said.push(`${name}: ${(zoomOf(S) / z).toFixed(3)} times, ${most.toFixed(2)} px aside`);
    if (!S.print.hand) said.push(`${name}: it is not a hand's`);
    // (the keys of Reload bring it back: page-layout.js, resetFigure)
    wait(600); S.parts.openHand.comeBack(); S.frames(90); if (S.print.hand || Math.abs(zoomOf(S) - z) > 1e-9) said.push(`${name}: it is not brought back`);
  }
  // (at the end of Unfold the Pattern itself stands there)
  for (const type of HANDS) { const S = openSheet('3333', { tile: 1 }); S.toEnd(); S.frames(5); const at = [700, 380], x = [at[0] - S.pane.corner[0], at[1] - S.pane.corner[1]], q = S.disc.toPoint(...x), own = apply(inv(S.page.view.gone), q.p); twice(S, at, { type }); S.frames(40); const now = S.disc.toScreen(apply(S.page.view.gone, own), x); if (!(Math.abs(zoomOf(S) - 2) < 1e-9 && apart(now, x) < 0.1)) said.push(`3333 at the end, ${type}: ${zoomOf(S)} times, ${apart(now, x).toFixed(2)} px aside`); }
  assert.deepEqual(said, []);
});

test('where he asks for less motion it is there in a tenth of a second', () => {
  reader.calm = true;
  try { const S = patternUnder('*642', { chart: 'disc' }), at = [650, 420], P = held(S, at); twice(S, at); let n = 0; while (S.disc.moving() && n < 60) { S.frames(); n++; } assert.ok(n <= Math.ceil(WAY_MS / 3 / FRAME) + 1 && Math.abs(zoomOf(S) - 2) < 1e-9 && apart(P(), at) < 0.05, `${n} pictures, ${zoomOf(S)} times`); }
  finally { reader.calm = false; }
});

test('nothing of it is left at rest: no frame is asked for before it and after it', () => {
  const S = patternUnder('442', { chart: 'plane' }); S.frames(5); assert.ok(!S.disc.moving());
  tap(S, [500, 300]); S.frames(6); assert.ok(!S.disc.moving(), 'one tap asks for none');
  wait(500); tap(S, [500, 300], { rest: 0 }); assert.equal(S.disc.moving(), false, 'nor one that is too late');
  wait(900); twice(S, [500, 300]); assert.ok(S.disc.moving()); S.frames(40); assert.ok(!S.disc.moving() && !S.disc.hasHand());
  assert.ok(clock.now > 0);
});
