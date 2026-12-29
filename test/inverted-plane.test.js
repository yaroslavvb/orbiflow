// The inverted plane (src/euclid-chart.js): his typed ask of Mon 28 Dec 2026, by Simone Conradi's picture of the Engel map.
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultRiemannView, euclidChartGeom, euclidChartName, euclidChartOf, euclidChartsFor, euclidScaleAt, euclidZoomEnd, projectEuclid, stepRiemannView, unprojectEuclid } from '../src/euclid-chart.js';
import { ballFrom, ballWords } from '../src/ball-words.js';
import { ballOf, ballToken } from '../src/page-address.js';
import { decode } from '../src/model.js';
import { createFluidShutter } from '../src/fluid-shutter.js';
import { computeCameraFidelityMotion } from '../src/fidelity-math.js';
import { axisTurn, mul3 } from '../src/gl-math.js';

const W = 1400, H = 900, R = 0.47 * H, at = (more = {}) => euclidChartGeom('inverted', W, H, more);

test('a wallpaper group has it, after Riemann\'s sphere, and no strip or rosette', () => {
  assert.equal(euclidChartsFor('wallpaper').at(-1), 'inverted');
  for (const s of ['frieze', 'rosette']) assert.ok(!euclidChartsFor(s).includes('inverted'));
  assert.equal(euclidChartName('inverted'), 'Inverted plane');
  assert.equal(euclidChartOf('#k=442&chart=inverted'), 'inverted');
});

test('it is w = 1/z to a tenth of a pixel in the whole pane, a third of one as small as it goes, and there and back again', () => {
  for (const zoom of [0.4, 1, 3, 8]) for (const cellScale of [1, 0.7]) {
    const G = at({ zoom, cellScale });
    for (let i = 0; i < 200; i++) {
      const x = ((i * 37) % 200) / 200 * W, y = ((i * 71) % 200) / 200 * H, z = [(x - W / 2) / R / zoom, (H / 2 - y) / R / zoom], l = z[0] ** 2 + z[1] ** 2;
      if (l * R * R < 4) continue;
      const { p } = unprojectEuclid(G, x, y), want = [z[0] / l / cellScale, -z[1] / l / cellScale], back = projectEuclid(G, want);
      assert.ok(Math.hypot(back[0] - x, back[1] - y) < (zoom < 1 ? 0.35 : 0.1), `${zoom}: ${x},${y} came to ${back}`);
      const own = projectEuclid(G, p);
      assert.ok(Math.hypot(own[0] - x, own[1] - y) < 1e-6);
    }
  }
});

test('a hand slides it: infinity goes where the finger does', () => {
  const G = at(), from = [0, 0], k = G.Rpx, to = [120 / k, 50 / k], V = stepRiemannView(defaultRiemannView('wallpaper', 'inverted'), from, to), N = at({ riemannView: V });
  const far = projectEuclid(N, [1e9, 1e9]);
  assert.ok(Math.hypot(far[0] - (W / 2 + 120), far[1] - (H / 2 - 50)) < 0.01, String(far));
});

test('an address has nothing to say of it as it opens, and says how it was slid, near by and far in', () => {
  const home = defaultRiemannView('wallpaper', 'inverted');
  assert.equal(ballToken(home, 'wallpaper', 'inverted'), '');
  const m = decode('k=o&e=1_0') ?? decode('o'), V = stepRiemannView(home, [0, 0], [0.0011, -0.0004]);
  const near = ballOf(ballToken(V, 'wallpaper', 'inverted')), px = (R_) => projectEuclid(at({ riemannView: R_ }), [2.5, 1.5]);
  assert.ok(Math.hypot(...[0, 1].map((i) => px(near)[i] - px(V)[i])) < 0.1);
  // (a slide of a px or two too, and as near as an address has the ball's turn: 8 times)
  for (const step of [2, 0.5]) {
    const G = at({ zoom: 8 }), V = stepRiemannView(home, [0, 0], [step / G.Rpx, 0]), read = ballOf(ballToken(V, 'wallpaper', 'inverted')) ?? home, [a, b] = [V, read].map((R_) => projectEuclid(at({ zoom: 8, riemannView: R_ }), [2.5, 1.5]));
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.1, `${step} px: ${a} came back as ${b}`);
  }
  const look = { zoom: 300, off: [40, -25], ball: V }, q = new URLSearchParams(ballWords(m, { ...look, chart: 'inverted' }).join('&')), got = ballFrom(q, m, 'inverted');
  assert.ok(got && Math.abs(got.zoom / 300 - 1) < 1e-6);
  // (by the picture, for the shift and the turn are told together: what is seen of a place near the pane's middle)
  const seen = ({ zoom, off, ball }) => at({ zoom, riemannView: ball, panX: off[0] * R, panY: off[1] * R }), G = seen(look), { p } = unprojectEuclid(G, W / 2 + 90, H / 2 - 60);
  const [x, y] = projectEuclid(seen(got), p);
  assert.ok(Math.hypot(x - W / 2 - 90, y - H / 2 + 60) < 0.5, `${x}, ${y}`);
});

test('a hand can go in on it: farther by infinity than elsewhere', () => {
  const G = at();
  assert.equal(euclidZoomEnd(G, 0, 0), 8);
  assert.ok(euclidZoomEnd(G, W / 2 + 5, H / 2) > 1000);
});

test('the fluid is told how far a slide of the plane takes the picture where that is widest, by the corners: a slow Play is exposed there', () => {
  const W = 1512, H = 900, G = euclidChartGeom('inverted', W, H, { zoom: 1 }), clock = performance.now;
  const disc = { zoom: 1, scaleE: G.scaleE, cx: () => G.cx, cy: () => G.cy, Rpx: () => G.Rpx, euclidGeom: () => G };
  const shutter = createFluidShutter({ deps: { getChartKind: () => 'inverted', getUhpAngle: () => 0, getRiemannView: () => G.riemannView, getDisc: () => disc, getMotionShutter: () => 2 }, loop: { fluidDomainKey: 'k', fluidDomain: { kind: 'E' } }, isWaves: () => false, devLoop: { isPhone: false } });
  let at = 1000; performance.now = () => at;
  try {
    const way = 0.002, picture = (x) => { at += 1000 / 60; return shutter.expose({ kind: 'E', Vi: [1, 0, x, 0, 1, 0, 0, 0, 1] }, { openSec: 2 / 60, stepSec: 1 / 60, frameT: 1 / 60 }, W, H, x ? { deltaE: [1, 0, -way, 0] } : null); };
    picture(0); const said = picture(way), wide = [[0, 0], [W, H]].map(([x, y]) => euclidScaleAt(G, unprojectEuclid(G, x, y).p));
    assert.ok(way * G.scaleE < 0.5 && wide.every((s) => way * s > 3), `${way * G.scaleE} px in the plane, and ${wide.map((s) => way * s)} by the corners`);
    assert.ok(said && Math.abs(said.before.wayPx / (way * wide[0]) - 1) < 0.02, `told as ${said?.before.wayPx} px`);
  } finally { performance.now = clock; }
});

test('the meter takes a slider\'s step, and a hand\'s, for as long as on the ball: by the picture, not by the size of what it is drawn from', () => {
  const W = 1512, H = 900, of = (chart, more) => { const G = euclidChartGeom(chart, W, H, { zoom: 1 }); return computeCameraFidelityMotion({ kind: 'E', chart, W, H, Rpx: G.Rpx, scaleE: G.scaleE, ballAt: [G.cx, G.cy], riemannView: G.riemannView, prevRiemannView: more.px ? mul3(axisTurn(0, 1, 0, -more.px / G.Rpx), G.riemannView) : G.riemannView, ...more }); };
  assert.ok(Math.abs(of('inverted', { hadSlide: true, slideDelta: 0.01 }).speedPx - of('riemann', { hadSlide: true, slideDelta: 0.01 }).speedPx) < 1e-6);
  const slid = of('inverted', { px: 12 });
  assert.ok(Math.abs(slid.shiftUv[0] * W - 12) < 0.01 && Math.abs(slid.speedPx - 12) < 0.1 && Math.abs(slid.rotRad) < 1e-6, JSON.stringify(slid));
});
