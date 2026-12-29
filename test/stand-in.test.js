// The 2D canvas's picture until the card has its painter (src/stand-in.js, euclid-draw.js: thinned): it holds neither the page nor that painter.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createStandIn } from '../src/stand-in.js';
import { createEuclidDrawer } from '../src/euclid-draw.js';
import { euclidChartGeom, defaultRiemannView, riemannConeRadius } from '../src/euclid-chart.js';
import { makeModel, parseSignature, featuresOf } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { printOf } from '../src/prints.js';
import { swapGlobals } from './_dom.js';

/** A page whose time goes by with what is done, and whose pictures take `cost` ms. */
function page(cost) {
  const S = { t: 0, comes: true, painted: [], asked: 0, wake: null };
  const one = createStandIn({ comes: () => S.comes, ask: () => { S.asked++; }, now: () => S.t, wait: (fn, ms) => { S.wake = { fn, at: S.t + ms }; return 1; } });
  S.paint = (key = 'a') => one.paint(key, (isBrief) => { S.painted.push({ at: S.t, isBrief }); S.t += cost; });
  S.go = (ms) => { const end = S.t + ms; while (S.wake && S.wake.at <= end) { const { fn, at } = S.wake; S.t = Math.max(S.t, at); S.wake = null; fn(); } S.t = Math.max(S.t, end); };
  S.leave = one.leave;
  return S;
}

test('a picture of a second, asked for at every frame, has a fifth of the time and no more, and one that takes no time is painted each time', () => {
  const S = page(1000);
  while (S.t < 12000) { S.paint(); S.go(16); }
  assert.ok(S.painted.length >= 2 && S.painted.length <= 3, `${S.painted.length} pictures in twelve seconds`);
  assert.ok(S.painted.every((p) => p.isBrief));
  const quick = page(2);
  for (let i = 0; i < 30; i++) { quick.paint(); quick.go(16); }
  assert.equal(quick.painted.length, 30);
});

test('another picture is painted at once, and the one that a hand moved meanwhile is asked for when its time has come', () => {
  const S = page(100);
  S.paint(); S.paint('b');
  assert.equal(S.painted.length, 2);
  S.go(20); assert.equal(S.paint('b'), false);
  S.go(200); assert.equal(S.asked, 0);
  S.go(300); assert.equal(S.asked, 1);
  assert.equal(S.paint('b'), true);
});

test('once nothing is on its way the picture is asked for and painted whole; and nobody asks where the card has it, or waits for a painter that never comes', () => {
  const S = page(100);
  S.paint(); S.comes = false; S.go(100);
  assert.equal(S.asked, 1); S.paint(); assert.equal(S.painted.at(-1).isBrief, false);
  S.go(500); assert.equal(S.asked, 1);
  const T = page(100);
  T.paint(); T.leave(); T.comes = false; T.go(500); assert.equal(T.asked, 0);
  const U = page(100);
  U.paint(); U.go(21000); assert.equal(U.asked, 1); U.paint(); assert.equal(U.painted.at(-1).isBrief, false);
});

/** What the 2D painter lays of a print on the inverted plane, far in: the points of its outlines, and how often it closes one that is not alone in its path. */
function laid(sig, print, zoom, isBrief) {
  const said = { points: 0, closed: 0, ground: null };
  class Path { n = 0; moveTo() { this.n++; said.points++; } lineTo() { this.n++; said.points++; } quadraticCurveTo() { this.n++; said.points++; } arc() {} rect() {} closePath() { if (this.n > 200) said.closed++; } }
  const make = () => new Proxy({ measureText: () => ({ width: 24 }), createRadialGradient: () => ({ addColorStop() {} }), getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(4 * w * h).fill(90) }), fill(path) { if (!path) said.ground ??= this.fillStyle; } }, { get: (o, k) => o[k] ?? (() => {}), set: (o, k, v) => { o[k] = v; return true; } });
  const was = swapGlobals({ Path2D: Path, document: { createElement: () => ({ getContext: make }) } });
  try {
    const m = makeModel(parseSignature(sig)), feats = featuresOf(m), G = euclidChartGeom('inverted', 1300, 800, { subtype: 'wallpaper', zoom, riemannView: defaultRiemannView('wallpaper', 'inverted') });
    const collar = printOf(m, feats.map(() => 0), print), sc = scene(m, 20, { coneR: riemannConeRadius(G), lineR: 0 });
    createEuclidDrawer(null)(make(), { euclidGeom: G, scene: sc, collar, model: m, print, colors: collar.map(() => '#c04020'), n: collar.length, marksOff: true, dark: true, zoom, isBrief });
  } finally { was.restore(); }
  return said;
}

test('far in on the inverted plane a stand-in lays so many points and no more, over the light of the print; whole it lays them all, and closes no outline in a path of many', () => {
  for (const [sig, print] of [['333', 'quotient'], ['*442', 'pebbles'], ['22*', 'quotient']]) {
    const whole = laid(sig, print, 8, false), brief = laid(sig, print, 8, true);
    assert.equal(whole.closed, 0, `${sig}: closePath() over a path of many`);
    assert.ok(whole.points > 1.4 * brief.points && brief.points > 1e5 && brief.points < 1e6, `${sig}: ${brief.points} points of ${whole.points}`);
    assert.match(String(brief.ground), /^rgb\(/, `${sig}: the ground of a stand-in is the print's light`);
  }
});
