// How far in one may go on a flat surface goes by the place (src/euclid-chart.js, euclidZoomEnd; n-1218-100234), and the end is soft
// (src/chart-common.js, zoomToward). Here the page's own camera (src/page-camera.js) and hand (src/pattern-gestures.js) go in on
// Riemann's sphere with a surface and a pane: what stands under the pointer stays there, whatever the hand, and a picture that
// stands further in than its place would let it is never thrown about.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDisc } from '../src/disc.js';
import { createPageCamera } from '../src/page-camera.js';
import { createPageAsk } from '../src/page-ask.js';
import { createPageState } from '../src/page-state.js';
import { onBall, zoomToward } from '../src/chart-common.js';
import { computeCameraFidelityMotion } from '../src/fidelity.js';
import { turnAngle } from '../src/gl-math.js';
import { euclidChartGeom, euclidZoomEnd, euclidZoomMax, defaultRiemannView, projectEuclid, unprojectEuclid, riemannTurnPx, spinRiemannView, stepRiemannView } from '../src/euclid-chart.js';
import { EUCLID_WALLPAPERS } from '../src/euclid-rosette.js';
import { makeModel } from '../src/model.js';
import { modelOfEuclid } from '../src/euclid-model.js';
import { fullAddress, lookOf } from '../src/page-address.js';
import { createFrameTravel } from '../src/frame-travel.js';
import { createDrawView } from '../src/draw-view.js';
import { baseFluidDomain } from '../src/fluid-domain.js';
import { createFluidShutter } from '../src/fluid-shutter.js';
import { swapGlobals, fakeCanvas } from './_dom.js';

const noop = () => {}, quiet = () => new Proxy({}, { get: () => noop });
const near = (a, b) => Math.abs(a / b - 1) < 1e-9;
/** Riemann's sphere with the plane's infinity towards the eye, and a little aside. */
const FAR_AHEAD = [1, 0, 0, 0, -1, 0, 0, 0, -1], FAR_ASIDE = stepRiemannView(FAR_AHEAD, [0, 0], [0.45, 0.3]);
const SIZES = { laptop: [1705, 1082], phone: [412, 860] };

const scaleOf = (m) => { const det = m.euclid ? modelOfEuclid(m.st).det : 0; return det > 4.01 ? 2 / Math.sqrt(det) : 1; };

/** A flat surface on a canvas of the page, with the page's camera and a hand on it. */
function picture(sig, { chart = 'riemann', ball = FAR_ASIDE, size = SIZES.laptop, fluid = quiet(), loop = {} } = {}) {
  const [W, H] = size, m = makeModel(sig), box = () => ({ left: 0, top: 0, width: W, height: H });
  const canvas = () => fakeCanvas({ ctx2d: quiet, width: W, height: H, getBoundingClientRect: box });
  const clock = { now: 1000 }, globals = swapGlobals({
    document: { createElement: canvas }, window: { devicePixelRatio: 1, addEventListener: noop, matchMedia: () => ({ matches: false }) },
    performance: { now: () => clock.now }, requestAnimationFrame: () => 1, cancelAnimationFrame: noop,
  });
  const page = createPageState(), none = quiet();
  Object.assign(page.view, { m, wallpaperChart: chart, rosetteChart: chart, friezeChart: chart, riemannView: ball });
  const ask = createPageAsk(page, { fluidHasPiece: () => false });
  let camera = null, play = null;
  const disc = createDisc(canvas(), {
    onPan: (from, to, batch, anew) => camera.movePattern(from, to, batch, anew), onTurn: (p, a) => camera.turnPattern(p, a),
    onZoom: (factor, x, y, twin, source, by) => camera.zoomPattern(factor, x, y, by, source === 'asked'),
  });
  disc.kind = 'E'; disc.setEuclidSubtype(m.st.rosette ? 'rosette' : m.st.frieze ? 'frieze' : 'wallpaper'); disc.setCellScale(scaleOf(m)); disc.setChart(chart); disc.setRiemannView(ball);
  camera = createPageCamera({
    page, ask,
    parts: {
      disc, fluid, url: none, cuts: none, play: { getPlay: () => play }, charts: {}, pane: { pane: none, settleAll: noop, panePush: noop },
      meters: { governor: none }, loop: { camAcc: none, isFluidBare: () => false, isBareFluidRimCurrent: () => false, beforePan: noop, torusPrint: {}, ...loop }, openHand: none, aim: {},
    },
  });
  const pic = Object.assign(clock, {
    W, H, m, page, ask, disc, camera, z: () => page.view.patZoom,
    playing: () => { play = { kind: 'go' }; }, rest: () => { clock.now += 400; },
    /** A frame or more of what the hand has asked for, until it is made. */
    run() { for (let i = 0; i < 400; i++) { clock.now += 1000 / 60; if (!disc.step(clock.now, 1000 / 60)) return i; } return 400; },
    wheel(notches, x, y) { for (let i = 0; i < Math.abs(notches); i++) { const d = notches > 0 ? -4.000244 : 4.000244; disc.wheel({ clientX: x, clientY: y, deltaX: 0, deltaY: d, deltaMode: 0, wheelDeltaY: d < 0 ? 120 : -120, timeStamp: clock.now, preventDefault: noop }); for (let k = 0; k < 4; k++) { clock.now += 1000 / 60; disc.step(clock.now, 1000 / 60); } } this.run(); },
    /** The place of the ball at (x, y), as a point of the plane's own sphere, which no turn of the view changes. */
    at(x, y) { const s = disc.toPoint(x, y)?.s2, R = page.view.riemannView; return s && [0, 1, 2].map((i) => R[i] * s[0] + R[3 + i] * s[1] + R[6 + i] * s[2]); },
    /** Where that place stands on the screen. */
    where(p) { const R = page.view.riemannView, s = [0, 1, 2].map((i) => R[3 * i] * p[0] + R[3 * i + 1] * p[1] + R[3 * i + 2] * p[2]); return [disc.cx() + disc.Rpx() * s[0], disc.cy() - disc.Rpx() * s[1]]; },
    say(type, x, y, more = {}) { disc.pointer({ type, pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y, button: 0, timeStamp: clock.now, preventDefault: noop, ...more }); },
    /** How far the places a and b are from each other on the screen, px, where the picture has them side by side. */
    apart: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * disc.Rpx(),
    end: () => globals.restore(),
  });
  return pic;
}

test('the end is the zoom at which a piece of the surface is as high as the picture, by the place; no less than 8, and in the plane 8', () => {
  for (const sig of ['2222', ...EUCLID_WALLPAPERS]) for (const [W, H] of Object.values(SIZES)) {
    const m = makeModel(sig), opts = { subtype: 'wallpaper', cellScale: scaleOf(m), riemannView: FAR_AHEAD }, area = m.euclid ? modelOfEuclid(m.st).area : 2;
    const flat = euclidChartGeom('plane', W, H, opts);
    for (const [x, y] of [[0, 0], [W / 2, H / 3]]) assert.equal(euclidZoomEnd(flat, x, y), 8, `${sig}, the plane`);
    const G = euclidChartGeom('riemann', W, H, opts), R0 = G.RpxBase, ends = [0.9, 0.6, 0.34, 0.2, 0.1, 0.06].map((r) => [r, euclidZoomEnd(G, G.cx + r * R0, G.cy)]);
    for (const [r, end] of ends) {
      // the piece as it is drawn at that zoom: a square of its area about the place, the longer way (towards the ball's edge it is seen aslant)
      const w = unprojectEuclid(G, G.cx + r * R0, G.cy).p, h = Math.sqrt(area) / 2, N = euclidChartGeom('riemann', W, H, { ...opts, zoom: end });
      const far = (dx, dy) => Math.hypot(...[0, 1].map((i) => projectEuclid(N, [w[0] + dx, w[1] + dy])[i] - projectEuclid(N, [w[0] - dx, w[1] - dy])[i]));
      const high = Math.max(far(h, 0), far(0, h));
      if (end > 8 && end < euclidZoomMax('riemann')) assert.ok(high > 0.88 * Math.min(W, H) && high < 1.12 * Math.min(W, H), `${sig}, ${r} of the radius from infinity: at ${end.toFixed(0)} times a piece is ${high.toFixed(0)} px in a picture of ${W} by ${H}`);
      else assert.ok(end === 8 ? high >= 0.88 * Math.min(W, H) : high <= 1.12 * Math.min(W, H), `${sig}, ${r}: ${end}`);
    }
    for (let i = 1; i < ends.length; i++) assert.ok(ends[i][1] >= ends[i - 1][1], `${sig}: nearer to infinity it is no sooner`);
    assert.equal(euclidZoomEnd(G, G.cx, G.cy), euclidZoomMax('riemann'), `${sig}: at infinity itself the chart's own end`);
  }
  // the numbers of the note's plan, at the laptop's size on 2222
  const G = euclidChartGeom('riemann', ...SIZES.laptop, { subtype: 'wallpaper', riemannView: FAR_AHEAD });
  assert.ok(Math.abs(euclidZoomEnd(G, G.cx + 174, G.cy) - 53) < 1 && Math.abs(euclidZoomEnd(G, G.cx, G.cy - 300) - 17) < 1);
});

test('the end belongs to the place: the zoom it is asked at and where the ball is on the screen do not change it, and beside the ball it is the edge\'s', () => {
  const [W, H] = SIZES.laptop, opts = { subtype: 'wallpaper', riemannView: FAR_ASIDE }, one = euclidChartGeom('riemann', W, H, opts);
  for (const [x, y] of [[1000, 400], [1090, 390], [700, 800]]) {
    const end = euclidZoomEnd(one, x, y);
    for (const zoom of [0.5, 8, 130, 990]) {
      const G = euclidChartGeom('riemann', W, H, { ...opts, zoom, panX: (x - one.cx) * (1 - zoom), panY: (y - one.cy) * (1 - zoom) });
      assert.ok(Math.abs(euclidZoomEnd(G, x, y) / end - 1) < 1e-6, `at ${zoom} times: ${euclidZoomEnd(G, x, y)}, and at 1 ${end}`);
    }
  }
  for (const a of [0, 1, 2.5, 4]) {
    const at = (r) => euclidZoomEnd(one, one.cx + r * one.Rpx * Math.cos(a), one.cy + r * one.Rpx * Math.sin(a));
    assert.ok(Math.abs(at(1.3) / at(0.9989) - 1) < 0.02 && at(1.3) === at(5), `beside the ball at ${a}`);
  }
  // no end by the place: a rosette, whose one piece goes from the middle to infinity, a frieze, and the other charts
  for (const [chart, subtype, end] of [['riemann', 'rosette', 8], ['plane', 'rosette', 8], ['plane', 'frieze', 8], ['ring', 'frieze', 3.2], ['proj', 'wallpaper', 8]]) {
    const G = euclidChartGeom(chart, W, H, { subtype, riemannView: FAR_AHEAD });
    for (const [x, y] of [[G.cx, G.cy], [G.cx + 90, G.cy - 200]]) assert.equal(euclidZoomEnd(G, x, y), end, `${chart}, ${subtype}`);
  }
});

test('the soft end: the hand\'s own pace as far as a third of the way short of it, then slower and slower, the same however the frames cut it, and exactly there', () => {
  assert.equal(zoomToward(1, 1.3, 50), 1.3);
  assert.equal(zoomToward(20, 1.5, 50), 30);
  let z = 30, last = 1;
  for (let i = 0; i < 60; i++) {
    const next = zoomToward(z, Math.exp(0.02), 50), pace = Math.log(next / z) / 0.02;
    assert.ok(next >= z && next <= 50 && pace <= last + 1e-9, `${z} to ${next}`);
    z = next; last = pace;
  }
  assert.equal(z, 50);
  for (const n of [1, 3, 40]) { let at = 30; for (let i = 0; i < n; i++) at = zoomToward(at, Math.exp(0.6 / n), 50); assert.ok(Math.abs(at - zoomToward(30, Math.exp(0.6), 50)) < 1e-9, `in ${n} parts`); }
  // out of it at the hand's own pace, from the first step
  assert.equal(zoomToward(50, 0.9, 50), 45);
  // a picture that stands further in: it stays, and comes out as the hand goes
  assert.equal(zoomToward(500, 1.2, 50), 500);
  assert.equal(zoomToward(500, 0.9, 50), 450);
  assert.equal(zoomToward(450, 1.05, 50, 500), 472.5);
  assert.equal(zoomToward(450, 1.5, 50, 500), 500);
});

test('a wheel on Riemann\'s sphere: at an even pace to the end of the place, what stands under the pointer stays there, and the same way back', () => {
  for (const sig of ['2222', '442', '*632', 'o']) for (const [name, size] of Object.entries(SIZES)) {
    const pic = picture(sig, { size });
    try {
      const { W, H, disc } = pic, far = projectFar(pic);
      for (const [dx, dy] of [[0, 0], [0.3, 0.1], [-0.12, 0.2], [0.02, 0], [-2e-4, 1e-4]]) {
        const x = far[0] + dx * disc.RpxBase(), y = far[1] + dy * disc.RpxBase(), was = pic.at(x, y), end = pic.camera.zoomEnd(x, y), what = `${sig}, ${name}, ${dx},${dy}: to ${end.toFixed(0)}`;
        const steps = [];
        for (let i = 0; i < 180 && !near(pic.z(), end); i++) { const z = pic.z(); pic.wheel(1, x, y); if (pic.z() < end / 1.5) steps.push(Math.log(pic.z() / z)); }
        assert.ok(near(pic.z(), end), `${what}, ${pic.z()}`);
        assert.ok(steps.every((s) => Math.abs(s - 0.14) < 1e-6), `${what}: a notch is a notch, ${steps.map((s) => s.toFixed(3))}`);
        // (ten thousand million times in a double says where the ball's middle is to a thousandth of a px, and 700 pictures of a zoom add up some of those)
        const least = Math.max(0.01, 1e-11 * end); assert.ok(pic.apart(pic.at(x, y), was) < least, `${what}: the place went ${pic.apart(pic.at(x, y), was)} px`);
        pic.wheel(3, x, y);
        assert.ok(near(pic.z(), end), `${what}: no further, ${pic.z()}`);
        // back out, about the same place, to where it began
        pic.rest(); pic.wheel(-Math.round(Math.log(end) / 0.14), x, y);
        assert.ok(Math.abs(pic.z() - Math.exp(Math.log(end) % 0.14)) < 0.3 && pic.apart(pic.at(x, y), was) < 0.01, `${what}, and back at ${pic.z()}`);
        const off = disc.middle(); assert.ok(Math.hypot(disc.cx() - off[0], disc.cy() - off[1]) < 0.35 * Math.hypot(W, H), `${what}: the ball is back in the picture`);
        pic.camera.setZoom(1); disc.setViewOffset(0, 0);
      }
    } finally { pic.end(); }
  }
});

/** Where the plane's infinity stands on the screen. */
function projectFar({ page, disc }) { const R = page.view.riemannView; return [disc.cx() - disc.Rpx() * R[2], disc.cy() + disc.Rpx() * R[5]]; }

test('a place that lets one go less far: the pointer or the picture goes there and nothing is thrown; no nearer from there, and out at once', () => {
  const pic = picture('442');
  try {
    const { disc, camera } = pic, [fx, fy] = projectFar(pic);
    pic.wheel(180, fx, fy);
    assert.equal(pic.z(), euclidZoomMax('riemann'));
    // a slide of the picture, by a trackpad, a finger's way and two fingers: until infinity is far off
    const at = pic.at(700, 500);
    for (let i = 0; i < 40; i++) camera.movePattern(disc.toPoint(700, 500).s2, disc.toPoint(760, 520).s2);
    assert.ok(pic.apart(at, pic.at(700, 500)) > 2000 && pic.z() === euclidZoomMax('riemann'));
    camera.setZoom(300);
    const end = camera.zoomEnd(200, 200);
    pic.rest();
    if (end < 300) { pic.wheel(4, 200, 200); assert.equal(pic.z(), 300, `the place ends at ${end}`); }
    pic.rest(); pic.wheel(-1, 200, 200);
    assert.ok(Math.abs(pic.z() - 300 * Math.exp(-0.14)) < 1e-6);
  } finally { pic.end(); }
  // the plane's own infinity behind the ball: 8 is the end under the pointer, and a picture at 500 stands there (an address had it so)
  const front = picture('442', { ball: defaultRiemannView('wallpaper') });
  try {
    front.camera.setZoom(500);
    assert.equal(front.z(), 500);
    assert.equal(front.camera.zoomEnd(850, 540), 8);
    front.wheel(5, 850, 540);
    assert.equal(front.z(), 500);
    // two fingers that slide and tremble there: every step in is refused and every step out is made, and the picture would shrink
    let part = 0;
    for (let i = 0; i < 90; i++) { const to = 0.04 * Math.sin(i / 3); front.camera.zoomPattern(Math.exp(to - part), 850, 540, to - part); part = to; }
    assert.ok(front.z() > 500 * Math.exp(-0.081) && front.z() <= 500, `it stands at ${front.z()}`);
  } finally { front.end(); }
});

test('fingers that tremble at the end do not wear the zoom down', () => {
  const pic = picture('2222');
  try {
    const x = projectFar(pic)[0] + 170, y = projectFar(pic)[1], end = pic.camera.zoomEnd(x, y);
    pic.wheel(50, x, y);
    assert.ok(near(pic.z(), end));
    for (let i = 0; i < 600; i++) { const by = 0.002 * (i % 2 ? 1 : -1); pic.camera.zoomPattern(Math.exp(by), x, y, by); }
    assert.ok(pic.z() > end * 0.99, `after ten seconds ${pic.z()} of ${end}`);
  } finally { pic.end(); }
});

test('two fingers on the ball: what they hold stays between them as they part, slide and turn, near its middle and near its edge', () => {
  for (const [sig, ball] of [['442', FAR_ASIDE], ['*632', FAR_AHEAD], ['2222', stepRiemannView(FAR_AHEAD, [0, 0], [0.8, -0.3])]]) {
    const pic = picture(sig, { ball });
    try {
      const { disc } = pic, [fx, fy] = projectFar(pic);
      let x = fx + 60, y = fy - 30, half = 60, a = 0.4;
      const ends = () => [[x - half * Math.cos(a), y - half * Math.sin(a)], [x + half * Math.cos(a), y + half * Math.sin(a)]];
      const tell = (type) => ends().forEach(([cx, cy], i) => disc.pointer({ type, pointerId: i + 1, pointerType: 'touch', clientX: cx, clientY: cy, button: 0, timeStamp: performance.now(), preventDefault: noop }));
      tell('pointerdown');
      const was = pic.at(x, y);
      for (let i = 0; i < 45; i++) { x += 0.6; y += 0.9; half *= 1.04; a += 0.006; tell('pointermove'); pic.now += 1000 / 60; disc.step(pic.now, 1000 / 60); }
      pic.run();
      assert.ok(pic.z() > 4, `${sig}: ${pic.z()} times`);
      assert.ok(pic.apart(pic.at(x, y), was) < 3, `${sig}: at ${pic.z().toFixed(1)} times the place between the fingers went ${pic.apart(pic.at(x, y), was).toFixed(1)} px`);
      tell('pointerup');
    } finally { pic.end(); }
  }
});

test('a turn is about the place that its hand means: Shift and a mouse\'s drag turns the ball where it stands (n-1219-125937), or, far in, about the middle of the picture', () => {
  for (const sig of ['442', '5.']) for (const [what, go] of [['as it opens', () => {}], ['the ball aside', (pic) => { pic.wheel(5, 500, 400); pic.wheel(-4, 1100, 700); }], ['far in', (pic) => { pic.camera.zoomPattern(8, projectFar(pic)[0], projectFar(pic)[1]); }]]) {
    const pic = picture(sig);
    try {
      go(pic);
      const { disc, W, H } = pic, own = [disc.cx(), disc.cy()], stands = own[0] > 0 && own[0] < W && own[1] > 0 && own[1] < H, [cx, cy] = stands ? own : [W / 2, H / 2];
      assert.equal(stands, what !== 'far in', `${sig}, ${what}: the ball's middle at ${own}`);
      const at = (a) => [cx + 200 * Math.cos(a), cy + 200 * Math.sin(a)], held = pic.at(...at(0)), mid = pic.at(cx, cy);
      pic.say('pointerdown', ...at(0), { shiftKey: true });
      for (let i = 1; i <= 45; i++) { pic.say('pointermove', ...at((Math.PI / 2) * i / 45), { shiftKey: true }); pic.now += 1000 / 60; disc.step(pic.now, 1000 / 60); }
      pic.say('pointerup', ...at(Math.PI / 2), { shiftKey: true }); pic.run();
      const off = (p, [x, y]) => { const q = pic.where(p); return Math.hypot(q[0] - x, q[1] - y); };
      assert.ok(off(mid, [cx, cy]) < 0.01, `${sig}, ${what}: the place it turns about went ${off(mid, [cx, cy]).toFixed(1)} px`);
      // (far in the ball is seen aslant there, and a circle on it is an ellipse)
      assert.ok(off(held, at(Math.PI / 2)) < (stands ? 0.01 : 70), `${sig}, ${what}: the place taken hold of is ${off(held, at(Math.PI / 2)).toFixed(1)} px from the pointer`);
    } finally { pic.end(); }
  }
});

test('two fingers that let go of the ball as they turn and slide: it goes on as they had it, about the place that stood still under them', () => {
  for (const zoom of [1, 100]) for (const [turn, part, slide] of [[0.05, 1.05, 6], [0.05, 1, 2], [0, 1, 6]]) {
    const pic = picture('442');
    try {
      const { disc } = pic; let [x, y] = projectFar(pic), half = 80, a = 0.4;
      pic.camera.zoomPattern(zoom, x, y); y -= 30;
      const tell = (type) => [-1, 1].forEach((s, i) => pic.say(type, x + s * half * Math.cos(a), y + s * half * Math.sin(a), { pointerId: i + 1, pointerType: 'touch' }));
      tell('pointerdown');
      for (let i = 0; i < 13; i++) { x += slide; half *= part; a += turn; tell('pointermove'); pic.now += 1000 / 60; disc.step(pic.now, 1000 / 60); }
      tell('pointerup');
      const was = pic.at(x, y); pic.now += 1000 / 60; disc.step(pic.now, 1000 / 60);
      const [px, py] = pic.where(was), way = [px - x, py - y];
      assert.ok(way[0] > 0.8 * slide && way[0] < 1.3 * slide && Math.abs(way[1]) < 0.5 * slide, `at ${zoom} times they slid ${slide} px a frame, and the first picture without them goes by ${way.map((v) => v.toFixed(1))}`);
    } finally { pic.end(); }
  }
});

test('a thousand times in, a slide of two fingers on a trackpad comes to rest as it does at 1, told at every frame or at every second one, and a mouse\'s drag is as smooth', () => {
  for (const zoom of [1, 1000]) for (const every of [1, 2]) {
    const pic = picture('442');
    try {
      const { disc, camera } = pic, [x, y] = [900, 500], step = () => { const was = pic.at(x, y); pic.now += 1000 / 60; const more = disc.step(pic.now, 1000 / 60); return [pic.apart(was, pic.at(x, y)), more]; };
      camera.setZoom(zoom);
      let px = [];
      for (let i = 0; i < 12; i++) { disc.wheel({ clientX: x, clientY: y, deltaX: 9, deltaY: 4, deltaMode: 0, timeStamp: pic.now, preventDefault: noop }); for (let k = 0; k < every; k++) px.push(step()[0]); }
      for (let i = 0; i < 160; i++) { const [far, more] = step(); px.push(far); if (!more) break; }
      const gone = px.reduce((a, b) => a + b, 0), last = px.filter((d) => d > 0).slice(-6);
      assert.ok(Math.abs(gone / (12 * Math.hypot(9, 4)) - 1) < 0.03, `${zoom}: it went ${gone.toFixed(1)} px`);
      assert.ok(last.every((d, i) => !i || d < last[i - 1] + 0.05) && last.at(-1) < 0.2, `${zoom}: the last steps are ${last.map((d) => d.toFixed(2))} px`);
      const say = (type, cx) => disc.pointer({ type, pointerId: 1, pointerType: 'mouse', clientX: cx, clientY: y, button: 0, timeStamp: pic.now, preventDefault: noop });
      say('pointerdown', x); say('pointermove', x + 9);
      px = [];
      for (let i = 0; i < 6; i++) px.push(step()[0]);
      assert.ok(px[0] > 2 && px[0] < 8 && px.reduce((a, b) => a + b, 0) > 8.5, `${zoom}: nine px of a mouse are made as ${px.map((d) => d.toFixed(1))}`);
    } finally { pic.end(); }
  }
});

test('at any depth a slide on a trackpad whose events come late, four of them at once, goes on as evenly as it does near by', () => {
  // (what is held back of such a burst is let out by and by: by numbers told in the ball's radius all of it came in one picture from a hundred thousand times on, a step of 18 px after one of 9)
  const steps = [3, 1e4, 1e6, 1e10].map((zoom) => {
    const pic = picture('442');
    try {
      const { disc, camera } = pic, [x, y] = [852, 541], px = [], swipe = (n) => { for (let k = n; k--;) disc.wheel({ clientX: x, clientY: y, deltaX: -9, deltaY: 5, deltaMode: 0, wheelDeltaX: 27, wheelDeltaY: -15, timeStamp: pic.now - 16 * k, preventDefault: noop }); };
      camera.setZoom(zoom);
      for (let i = 0; i < 24; i++) { pic.now += 1000 / 60; swipe(i < 8 || i > 11 ? 1 : i < 11 ? 0 : 4); const was = pic.at(x, y); disc.step(pic.now, 1000 / 60); px.push(pic.apart(was, pic.at(x, y))); }
      return px;
    } finally { pic.end(); }
  });
  for (const far of steps.slice(1)) assert.ok(far.every((v, i) => Math.abs(v - steps[0][i]) < 0.4), `near by ${steps[0].map((v) => v.toFixed(1)).join(' ')}, and far in ${far.map((v) => v.toFixed(1)).join(' ')}`);
});

test('at any depth a hand holds what it has: ten thousand times in as ten thousand million, a drag, a trackpad\'s slide and two fingers take the place under them along, and the wheel brings it back out', () => {
  for (const [notches, dx] of [[66, 3], [115, 0.1], [180, 0]]) {
    const pic = picture('442');
    try {
      const { disc } = pic, [fx, fy] = projectFar(pic), x = fx + dx, y = fy, first = pic.at(x, y);
      pic.wheel(notches, x, y); const z = pic.z(), what = `at ${z.toExponential(1)}`;
      assert.ok(z > (notches > 100 ? 9e6 : 9e3) && pic.apart(pic.at(x, y), first) < 0.05, `${what}: in the way there the place under the pointer went ${pic.apart(pic.at(x, y), first)} px`);
      const held = pic.at(700, 500); pic.rest();
      pic.say('pointerdown', 700, 500);
      for (let i = 1; i <= 20; i++) { pic.say('pointermove', 700 + 14 * i, 500 - 7 * i); pic.now += 1000 / 60; disc.step(pic.now, 1000 / 60); }
      for (let i = 0; i < 40; i++) { pic.now += 1000 / 60; disc.step(pic.now, 1000 / 60); }
      assert.ok(pic.apart(pic.at(980, 360), held) < 0.05, `${what}: a drag of 313 px left the place it took hold of ${pic.apart(pic.at(980, 360), held)} px from the pointer`);
      pic.say('pointerup', 980, 360); pic.run(); pic.rest();
      const two = pic.at(900, 600), ends = (r, a) => [[900 - r * Math.cos(a), 600 - r * Math.sin(a)], [900 + r * Math.cos(a), 600 + r * Math.sin(a)]], tell = (type, r, a) => ends(r, a).forEach(([cx, cy], i) => pic.say(type, cx, cy, { pointerId: i + 1, pointerType: 'touch' }));
      tell('pointerdown', 150, 0.2); for (let i = 1; i <= 30; i++) { tell('pointermove', 150 - 2 * i, 0.2 + 0.03 * i); pic.now += 1000 / 60; disc.step(pic.now, 1000 / 60); }
      pic.run(); tell('pointerup', 90, 1.1); pic.run();
      assert.ok(Math.abs(pic.z() / z - 0.6) < 0.01 && pic.apart(pic.at(900, 600), two) < 1, `${what}: two fingers that close and turn have it at ${pic.z() / z} of that, the place between them ${pic.apart(pic.at(900, 600), two)} px off`);
      pic.rest(); const out = pic.at(500, 700), from = pic.z(); pic.wheel(-30, 500, 700);
      assert.ok(Math.abs(Math.log(from / pic.z()) - 30 * 0.14) < 1e-6 && pic.apart(pic.at(500, 700), out) < 0.05, `${what}: and out again, from ${from} to ${pic.z()}, the place ${pic.apart(pic.at(500, 700), out)} px off`);
    } finally { pic.end(); }
  }
});

test('what a shutter is told of a hand that takes the whole ball along, and of the last pictures of a zoom, is what the picture goes, at any depth: the ball\'s own middle goes thousands of px in those', () => {
  for (const zoom of [1, 8, 100, 1000, 1e6, 1e10]) {
    const pic = picture('442');
    try {
      const { disc, camera, page, m, W, H } = pic, [fx, fy] = projectFar(pic), V = [1, 0, 0, 0, 1, 0, 0, 0, 1], corners = [[0, 0], [W, 0], [0, H], [W, H], [W / 2, H / 2]];
      if (zoom > 1) camera.zoomPattern(zoom, fx, fy, NaN, true);
      const shutter = createFluidShutter({
        deps: { getChartKind: () => 'riemann', getUhpAngle: () => 0, getRiemannView: () => page.view.riemannView, getDisc: () => disc, getMotionShutter: () => 2 }, loop: { fluidDomainKey: 'k', fluidDomain: { kind: 'E' } }, isWaves: () => false, devLoop: { isPhone: false },
      });
      // (a picture drawn: what the pane's own painters are told of the step to it, and what the fluid is; each as a zoom by so much about a place of the screen)
      let was = null;
      const told = () => {
        const o = { kind: 'E', chart: 'riemann', model: m, fluid: true, marks: false, fluidOverlaySkip: true, underPaint: noop, colors: [], names: [], motion: null }, now = [disc.cx(), disc.cy(), disc.zoom]; disc.draw(o); pic.now += 1000 / 60;
        const ink = shutter.expose({ kind: 'E', Vi: V, M: V }, { openSec: 2 / 60, stepSec: 1 / 60, frameT: 1 / 60 }, W, H, was && { zoomLogDelta: Math.log(now[2] / was[2]), zoomDx: now[0] - was[0], zoomDy: now[1] - was[1] })?.before; was = now;
        const goes = (log, x, y) => corners.map((c) => [x, y].map((v, i) => -Math.expm1(-log) * (c[i] - v))), s = o.shown;
        return [s?.zoomLog ? goes(s.zoomLog, disc.cx() + s.zoomAbout[0], disc.cy() + s.zoomAbout[1]) : null, ink?.zoomLogDelta ? goes(ink.zoomLogDelta, disc.cx() - ink.zoomOffsetX, disc.cy() - ink.zoomOffsetY) : null];
      };
      assert.deepEqual(told(), [null, null]);
      camera.movePlace(24, -10);
      told().forEach((ways, i) => assert.ok(ways && ways.every(([x, y]) => Math.hypot(x - 24, y + 10) < 1.1), `at ${zoom}, ${i ? 'the fluid' : 'the pane'}: a slide by 24, -10 px is told as ${ways?.map((w) => w.map((v) => v.toFixed(1)))}`));
      // (a zoom runs out: by a three thousandth, about a place of the picture, whose corners it takes a third of a px along)
      camera.zoomPattern(Math.exp(3e-4), 0.3 * W, 0.4 * H, NaN, true);
      told().forEach((ways, i) => assert.ok(!ways || ways.every((w) => Math.hypot(...w) < 1), `at ${zoom}, ${i ? 'the fluid' : 'the pane'}: the last hair of a zoom is told as ${ways?.map((w) => w.map((v) => v.toFixed(1)))}`));
      // and a zoom that is one, about the place that it is made about
      if (zoom < 1e10) { camera.zoomPattern(1.05, 0.3 * W, 0.4 * H, NaN, true); told().forEach((ways, i) => assert.ok(ways && ways.every((w, k) => Math.hypot(w[0] - (corners[k][0] - 0.3 * W) * (1 - 1 / 1.05), w[1] - (corners[k][1] - 0.4 * H) * (1 - 1 / 1.05)) < 0.01), `at ${zoom}, ${i ? 'the fluid' : 'the pane'}: a zoom by a twentieth, ${ways}`)); }
    } finally { pic.end(); }
  }
});

test('the slider and the keys go in about the middle of the picture, and so does a wheel under Play', () => {
  for (const how of ['zoomBy', 'play']) {
    const pic = picture('442');
    try {
      const { disc, camera, W, H } = pic, [fx, fy] = projectFar(pic);
      pic.wheel(20, fx + 40, fy);                                             // (the ball's own middle is a long way out of the picture now)
      const mid = disc.middle(), was = pic.at(...mid), z = pic.z();
      assert.ok(Math.abs(mid[0] - W / 2) < 1 && Math.abs(mid[1] - H / 2) < 1 && Math.hypot(disc.cx() - W / 2, disc.cy() - H / 2) > 1000);
      if (how === 'zoomBy') for (let i = 0; i < 6; i++) disc.zoomBy(-Math.log(1.2)); else { pic.playing(); pic.wheel(-8, 200, 300); }
      pic.run();
      assert.ok(pic.z() < z / 2.5 && pic.apart(pic.at(...mid), was) < 0.01, `${how}: from ${z} to ${pic.z()}, the middle's place went ${pic.apart(pic.at(...mid), was)} px`);
      // to a number that is asked for: there, with no soft end short of it
      if (how === 'zoomBy') {
        const end = camera.zoomEnd(), to = (z) => { disc.zoomBy(Math.log(z / pic.z()), undefined, undefined, 'asked'); pic.run(); };
        to(end); assert.ok(near(pic.z(), end), `${pic.z()} of ${end}`);
        to(2 * end); assert.ok(near(pic.z(), end));
        // (the keys' own steps come to it as a hand's do, slower and slower)
        to(end / 3); const steps = [];
        for (let i = 0; i < 12; i++) { const was = pic.z(); disc.zoomBy(Math.log(1.2)); pic.run(); steps.push(Math.log(pic.z() / was)); }
        assert.ok(near(pic.z(), end) && steps[0] > 0.18 && steps.every((s, i) => !i || s < steps[i - 1] + 1e-9) && steps.filter((s) => s > 1e-6 && s < 0.17).length > 3, `the keys: ${steps.map((s) => s.toFixed(3))}`);
        to(end / 3);
      }
      disc.turnBy(0.3); pic.run();
      assert.ok(pic.apart(pic.at(...mid), was) < 0.5, 'and a turn by the card is about it too');
    } finally { pic.end(); }
  }
});

test('what the shutters and the meters take for the way of a turn, a slide and a zoom is what the picture shows of it, and not what the ball\'s far edge goes', () => {
  const [W, H] = SIZES.laptop, one = euclidChartGeom('riemann', W, H, { riemannView: FAR_ASIDE });
  for (const zoom of [0.5, 1, 4, 60, 1000, 1e5, 1e8, 1e10]) for (const [x, y] of [[W / 2, H / 2], [600, 700], [1250, 300]]) for (const what of ['turn', 'slide', 'zoom']) {
    // (the ball as a zoom about (x, y) has it, then a step of the hand there)
    const was = euclidChartGeom('riemann', W, H, { riemannView: FAR_ASIDE, zoom, panX: (x - one.cx) * (1 - zoom), panY: (y - one.cy) * (1 - zoom) }), by = what === 'zoom' ? 1.01 : 1;
    const on = (G, px, py) => onBall((px - G.cx) / G.Rpx, (G.cy - py) / G.Rpx), held = on(was, x, y), R = what === 'turn' ? spinRiemannView(FAR_ASIDE, 0.01, held) : what === 'slide' ? stepRiemannView(FAR_ASIDE, held, on(was, x + 6, y + 4)) : FAR_ASIDE;
    const G = euclidChartGeom('riemann', W, H, { riemannView: R, zoom: zoom * by, panX: (x - one.cx) * (1 - zoom * by), panY: (y - one.cy) * (1 - zoom * by) });
    let far = 0;
    for (let i = 0; i <= 24; i++) for (let j = 0; j <= 24; j++) {
      const px = (W * i) / 24, py = (H * j) / 24, p = on(G, px, py); if (!p[2]) continue;
      const q = [0, 1, 2].map((k) => R[k] * p[0] + R[3 + k] * p[1] + R[6 + k] * p[2]), b = [0, 1].map((k) => FAR_ASIDE[3 * k] * q[0] + FAR_ASIDE[3 * k + 1] * q[1] + FAR_ASIDE[3 * k + 2] * q[2]);
      far = Math.max(far, Math.hypot(was.cx + was.Rpx * b[0] - px, was.cy - was.Rpx * b[1] - py));
    }
    const says = riemannTurnPx(G, FAR_ASIDE, W, H), met = computeCameraFidelityMotion({ kind: 'E', chart: 'riemann', W, H, Rpx: G.Rpx, zoom: zoom * by, prevZoom: zoom, riemannView: R, prevRiemannView: FAR_ASIDE, ballAt: [G.cx, G.cy] }), name = `${zoom} times, a ${what} at ${x}, ${y}: ${far.toFixed(1)} px`;
    if (what === 'zoom') { if (zoom >= 4) assert.ok(met.zoomPx > 0.8 * far && met.zoomPx < 2.6 * far, `${name}, the meter ${met.zoomPx.toFixed(1)}`); assert.equal(says, 0); continue; }
    assert.ok(says > 0.999 * far && says < 1.5 * far + 0.1 && Math.abs(met.flowPx / says - 1) < (zoom > 1e6 ? 1e-3 : 1e-9), `${name}, says ${says.toFixed(1)}, the meter ${met.flowPx.toFixed(1)}`);
    if (zoom <= 1) assert.ok(Math.abs(says / (turnAngle(R, FAR_ASIDE) * G.Rpx) - 1) < 1e-6, `${name}: all of the ball is in the picture, and its edge counts`);
  }
});

test('far in, the page\'s own meter and a first drawing go by the middle of the picture, and not by the ball\'s, half a million px outside it', () => {
  const pic = picture('442');
  try {
    const { disc, page, m, W, H } = pic, [fx, fy] = projectFar(pic);
    pic.camera.zoomPattern(300, fx + 60, fy);
    assert.ok(Math.hypot(disc.cx() - W / 2, disc.cy() - H / 2) > 5000);
    // two fingers turn it a hundredth about its middle
    const travel = createFrameTravel({ page, meter: { fidelity: {} }, tell: {}, activeChart: () => 'riemann', isRosette: () => false, getSkipLog: () => null }), was = page.view.riemannView;
    travel.setZoom(pic.z());
    pic.camera.turnPattern(disc.toPoint(W / 2, H / 2).s2, 0.01);
    const f = { t: 1000, m, disc, box: { width: W, height: H }, fidSnap: { prevRiemannView: was }, patZoom: pic.z(), activeDraw: true, shown2Now: true, dtSec: 1 / 60 };
    travel.measureCamera(f);
    assert.ok(f.stepPx > 5 && f.stepPx < 15, `the corners go ${(0.005 * Math.hypot(W, H)).toFixed(1)} px, the meter says ${f.stepPx.toFixed(1)}`);
    // Draw put on there: its first drawing is as large as it is at 1, a part of the picture (draw-model.js, startPlace)
    const draw = createDrawView({ canvas: fakeCanvas({ ctx2d: quiet, width: W, height: H, getBoundingClientRect: () => ({ left: 0, top: 0, width: W, height: H }) }), getModel: () => m, getBase: () => baseFluidDomain(m), getPlan: () => null, getDisc: () => disc, isShown: () => true, dark: () => true });
    const px = () => { const at = draw.frame(); return at.start().r * at.scaleAt(disc.toPoint(W / 2, H / 2).p); };
    const deep = px();
    pic.camera.setZoom(1); disc.setViewOffset(0, 0); disc.setRiemannView((page.view.riemannView = defaultRiemannView('wallpaper')));
    assert.ok(deep > 0.05 * H && deep < 0.5 * H, `it is ${deep.toFixed(0)} px of ${H}, and at 1 ${px().toFixed(0)}`);
  } finally { pic.end(); }
});

test('an address opens no nearer than its chart goes', () => {
  for (const [sig, chart, most] of [['442', 'plane', 8], ['442', 'proj', 8], ['442', 'riemann', 1e10], ['5.', 'riemann', 8], ['5.', 'plane', 8], ['*ii', 'ring', 3.2]]) {
    const pic = picture(sig, { chart });
    try {
      const look = lookOf(`#k=${sig}&chart=${chart}&z=5e12`, pic.m, { prints: ['jets'], eye0: ADDRESS.eye0, flatChartOf: () => chart, defaultTabOf: () => 'pattern' });
      assert.equal(pic.ask.clampPatZoom(look.zoom), most, `${sig} in ${chart}`);
      assert.ok(pic.camera.zoomEnd(700, 500) <= most, 'and a hand goes no further');
    } finally { pic.end(); }
  }
});

test('an address opens a picture that is far in as it was, on the screen it was made on', () => {
  for (const [sig, notches, dx, dy] of [['2222', 60, 0, 9], ['442', 40, 25, 9], ['*632', 24, -80, 9], ['442', 100, 0.2, 0.1], ['o', 170, 0, -0.01]]) {
    const pic = picture(sig);
    try {
      const { disc, page, m } = pic, [fx, fy] = projectFar(pic), places = [[200, 300], [900, 540], [1500, 900]];
      pic.wheel(notches, fx + dx, fy + dy);
      const was = places.map((p) => pic.at(...p)), z = pic.z();
      const words = fullAddress({ ...ADDRESS, m, print: { ...page.print, kind: 'jets' }, riemannView: page.view.riemannView, patZoom: z, viewOffset: disc.viewOffset() });
      const look = lookOf('#' + words, m, { prints: ['jets'], eye0: ADDRESS.eye0, flatChartOf: () => 'riemann', defaultTabOf: () => 'pattern' });
      assert.ok(z > (notches > 99 ? 1e6 : 25) && Math.abs(look.zoom / z - 1) < 1e-7, `${sig}: at ${z}, ${words}`);
      page.view.patZoom = pic.ask.clampPatZoom(look.zoom); page.view.riemannView = look.ball; disc.setRiemannView(look.ball);
      disc.setViewOffset(...look.viewOffset); disc.setZoom(page.view.patZoom);
      assert.equal(pic.z(), look.zoom);
      places.forEach((p, i) => { const now = pic.at(...p); assert.ok(!was[i] === !now && (!now || pic.apart(now, was[i]) < 0.02), `${sig} at ${z.toFixed(0)}: the place at ${p} is ${now && pic.apart(now, was[i]).toFixed(2)} px off`); });
    } finally { pic.end(); }
  }
});
const ADDRESS = {
  viewOf: () => ({ orders: [], pieces: [], cuts: [] }), fresh: { key: '', v: '', g: '' }, L: { pieces: [] }, chartKind: 'disc', sphereChart: 'globe', activeEuclidChart: 'riemann', opensIn: () => 'plane',
  marksOn: false, marksDefault: false, jetsLook: 'glow', tc: '', stageView: null, eye0: { az: 0, el: 0, zoom: 1, roll: 0 }, sel: [], mainTab: 'pattern', defaultTabOf: () => 'pattern', decomposing: false,
};

// (the page's own zoom, which an episode is played again with: until Thu 24 Dec 2026 the outline of Riemann's sphere stayed as large as it was round the Jets)
test('a zoom that the page sets has the rim round a fluid drawn again where it is not the rim of this size, on every chart', () => {
  for (const chart of ['riemann', 'proj', 'plane']) for (const good of [false, true]) {
    const said = [], pic = picture('632', { chart, fluid: { markDirty: () => said.push('with its rim'), setNeedsRender: () => said.push('alone') }, loop: { isFluidBare: () => true, isBareFluidRimCurrent: () => good } });
    pic.camera.setZoom(0.7, true); pic.end();
    assert.deepEqual(said, [good ? 'alone' : 'with its rim'], `${chart}: a rim that is ${good ? 'still good' : 'of another size'}`);
  }
});
