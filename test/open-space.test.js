import test from 'node:test';
import assert from 'node:assert/strict';

import { isOpenCenteredView, openCanvasBounds } from '../src/open-space.js';
import { chartGeom, chartGeomAt } from '../src/chart.js';
import { sphereChartGeom } from '../src/sphere-chart.js';
import { euclidChartGeom } from '../src/euclid-chart.js';
import { ROSETTE_VIEW, ROSETTE_WHOLE, rosetteWhole } from '../src/euclid-rosette.js';
import { makeModel, parseSignature } from '../src/model.js';
import { DEVICES } from '../tools/lib/devices.mjs';
import { patternOf } from './_open-hand-helpers.js';

test('isOpenCenteredView keeps unbounded infinite-plane views full-window and centers round/bounded views', () => {
  // Hyperbolic
  assert.equal(isOpenCenteredView({ kind: 'H', chart: 'disc' }), true);
  assert.equal(isOpenCenteredView({ kind: 'H', chart: 'klein' }), true);
  assert.equal(isOpenCenteredView({ kind: 'H', chart: 'uhp' }), false);

  // Spherical
  assert.equal(isOpenCenteredView({ kind: 'S', sphereChart: 'globe' }), true);
  assert.equal(isOpenCenteredView({ kind: 'S', sphereChart: 'projdisc' }), true);
  assert.equal(isOpenCenteredView({ kind: 'S', sphereChart: 'lambert' }), true);
  assert.equal(isOpenCenteredView({ kind: 'S', sphereChart: 'stereo' }), false);
  assert.equal(isOpenCenteredView({ kind: 'S', sphereChart: 'peirce' }), false);

  // Euclidean & rosettes
  assert.equal(isOpenCenteredView({ kind: 'E', euclidChart: 'plane' }), false);
  assert.equal(isOpenCenteredView({ kind: 'E', euclidChart: 'plane', kept: true }), true);
  assert.equal(isOpenCenteredView({ kind: 'E', euclidChart: 'proj' }), true);
  assert.equal(isOpenCenteredView({ kind: 'E', euclidChart: 'riemann' }), true);
  assert.equal(isOpenCenteredView({ kind: 'E', euclidChart: 'ring' }), true);

  // Bad orbifolds
  assert.equal(isOpenCenteredView({ kind: 'B', chart: 'disc' }), true);
});

test('chartGeom, sphereChartGeom, euclidChartGeom, and chartGeomAt respect fitW on bounded charts only', () => {
  const W = 1114, H = 883, fitW = 814;

  // Hyperbolic disc/klein center at fitW/2 with Rpx from min(fitW, H); UHP ignores fitW
  const gDisc = chartGeom('disc', W, H, 0, 1, fitW);
  assert.equal(gDisc.cx, fitW / 2);
  assert.equal(gDisc.cy, H / 2);
  assert.ok(Math.abs(gDisc.Rpx - 0.47 * Math.min(fitW, H)) < 1e-6);

  const gKlein = chartGeom('klein', W, H, 0, 1, fitW);
  assert.equal(gKlein.cx, fitW / 2);
  assert.ok(Math.abs(gKlein.Rpx - 0.47 * Math.min(fitW, H)) < 1e-6);

  const gUhp = chartGeom('uhp', W, H, 0, 1, fitW);
  assert.equal(gUhp.cx, W / 2);

  // Spherical globe/projdisc/lambert center at fitW/2; stereo/peirce stay at W/2
  for (const c of ['globe', 'projdisc', 'lambert']) {
    const sg = sphereChartGeom(c, W, H, null, 1, fitW);
    assert.equal(sg.cx, fitW / 2, c);
    assert.ok(Math.abs(sg.Rpx - 0.47 * Math.min(fitW, H)) < 1e-6, c);
  }
  for (const c of ['stereo', 'peirce']) {
    const sg = sphereChartGeom(c, W, H, null, 1, fitW);
    assert.equal(sg.cx, W / 2, c);
  }

  // Euclidean proj/riemann/ring and bounded rosettes center at fitW/2; infinite wallpaper/frieze plane stays at W/2
  for (const [c, subtype] of [['proj', 'wallpaper'], ['riemann', 'wallpaper'], ['ring', 'frieze']]) {
    const eg = euclidChartGeom(c, W, H, { subtype, fitW });
    assert.equal(eg.cx, fitW / 2, c);
    assert.ok(Math.abs(eg.Rpx - 0.47 * Math.min(fitW, H)) < 1e-6, c);
  }
  const egWall = euclidChartGeom('plane', W, H, { subtype: 'wallpaper', fitW });
  assert.equal(egWall.cx, W / 2);
  const egFrieze = euclidChartGeom('plane', W, H, { subtype: 'frieze', fitW });
  assert.equal(egFrieze.cx, W / 2);
  const egRosette = euclidChartGeom('plane', W, H, { subtype: 'rosette', fitW });
  assert.equal(egRosette.cx, fitW / 2);

  // chartGeomAt preserves explicit cx/Rpx overrides without mutating RpxBase
  const ga = chartGeomAt('disc', W, H, 0, 407, 441.5, 382, 2);
  assert.equal(ga.cx, 407);
  assert.equal(ga.cy, 441.5);
  assert.equal(ga.Rpx, 382);
  assert.equal(ga.zoom, 2);
});

test('openCanvasBounds falls back to full width outside a DOM bleed layout', () => {
  assert.deepEqual(openCanvasBounds(null, 1376, 894), { openW: 1376, cx: 688, shiftX: 0 });
});

// (`QUEUE.md`, item 72: from 3∗2 to ∗332 by an arrow through the book the figure was 624 px high in the laptop's window inside Spacesheep's frame, and 580 in a page of its own. The next surface comes while the board is a whole width out,
//  and what was read of the pane's place there was kept: until Tue 29 Dec 2026 no free room beside the controls on a wide window, and on the Pixel 10 ten px of what is no control of its own)
test('the free room beside the controls is the same wherever a board stands on its way from one surface to the next', (t) => {
  const el = (left, width, more = {}) => ({ getBoundingClientRect: () => ({ left, top: 0, width, height: 1082, right: left + width, bottom: 1082 }), ...more });
  for (const [k, v] of Object.entries({ document: null })) { const was = Object.getOwnPropertyDescriptor(globalThis, k); globalThis[k] = v; t.after(() => { if (was) Object.defineProperty(globalThis, k, was); else delete globalThis[k]; }); }
  for (const [W, H, home, app, bleed] of [[1325, 1082, 0, 1008, true], [1705, 1082, 0, 1345, true], [1376, 894, 0, 1016, true], [421, 421, 11, 0, true], [421, 421, 11, 0, false]]) {
    globalThis.document = { documentElement: { classList: { contains: (c) => c === 'bleed' && bleed } }, getElementById: () => ({ dataset: {} }), querySelector: () => el(app, W - app) };
    /** The canvas while the board stands `x` px from its place. */
    const canvas = (x) => el(home + x, W, { closest: (sel) => (sel === '.slot-main' ? { style: { transform: x ? `translate3d(${x.toFixed(2)}px, 0, 0)` : '' } } : null) }), at = openCanvasBounds(canvas(0), W, H);
    assert.equal(at.openW, app > home ? app : W, `${W} by ${H}: beside the controls at ${app}`);
    for (const x of [-W, -0.6 * W, -7.25, 3, 0.31 * W, W]) assert.ok(Math.abs(openCanvasBounds(canvas(x), W, H).openW - at.openW) < 0.01, `${W} by ${H}, the board ${x} px from its place: ${openCanvasBounds(canvas(x), W, H).openW} px, and ${at.openW} at rest`);
  }
  // (a canvas on the small stage beside it, and one on no stage, stand where they stand)
  assert.equal(openCanvasBounds(el(0, 1325, { closest: () => null }), 1325, 1082).openW, openCanvasBounds(el(0, 1325), 1325, 1082).openW);
});

// His note of Sat 5 Dec 2026, 17:03: "the dot should just be an infinite Euclidean plane, not a circle". The ink of its fluid is whole as far as ROSETTE_VIEW from its middle, so no
// corner of the window may stand farther out than that. From 16 to 27 Dec it was put beside the controls, as the round pictures are, and fitted to that room alone: the window's right
// corners stood 3.8 to 4.2 out at his screens, and the last quarter of the window was bare.
test('the plain plane has the whole window under the controls too, a plane to its corners; a rosette stands about its point in the room beside them', () => {
  const wide = DEVICES.filter((d) => d.viewport.width > 1000);
  assert.ok(wide.length >= 5, 'his wide screens');
  for (const { id, viewport: { width: W, height: H } } of wide) for (const sig of ['.', '5.', '*6.', '*.', '*7.', '(13).', '2222', '22i']) {
    const m = makeModel(parseSignature(sig)), openW = W - 360, disc = patternOf(m, { size: [W, H], openW, chart: 'plane' }), at = `${sig} at ${id}`;
    const cx = disc.cx(), s = disc.scaleE, kept = /\.$/.test(sig) && sig !== '.', room = kept ? openW : W;
    assert.ok(Math.abs(cx - room / 2) < 1e-9 && Math.abs(disc.cy() - H / 2) < 1e-9, `${at}: its middle at ${cx} of ${W} px`);
    assert.equal(disc.fitW(), room, at);
    // (whole: the nearer side of that room; one that has no fluid, and the plain plane: its corners)
    if (kept && rosetteWhole(m.st.rosette)) assert.ok(Math.abs(Math.min(room, H) / (2 * s) - ROSETTE_WHOLE) < 1e-9, at);
    else if (/\.$/.test(sig)) assert.ok(Math.abs(Math.hypot(room, H) / (2 * s) - ROSETTE_VIEW) < 1e-9, at);
    if (sig === '.') assert.ok(Math.hypot(Math.max(cx, W - cx), H / 2) / s < ROSETTE_VIEW + 1e-9, `${at}: the farthest corner of the window`);
  }
});
