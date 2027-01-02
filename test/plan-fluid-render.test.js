// The proof of lane C, fluid-render: the levers of ../src/plan-fluid-render.js against their old lines
// (./legacy/plan-fluid-render.mjs), which are git's lines of src/fluid-gl-render.js at df5c945.
// The steps: the head of tools/lib/plan-proof.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as plan from '../src/plan-fluid-render.js';
import * as legacy from './legacy/plan-fluid-render.mjs';
import { proveLevers, freeOf } from '../tools/lib/plan-proof.mjs';
import { DEVICE_ROWS } from '../src/device-profile.js';
import { SPHERE_CHARTS } from '../src/sphere-chart.js';
import { CHARTS } from '../src/chart.js';
import { RADIAL_CHARTS } from '../src/radial-chart.js';
import { computeViewportPptGrid } from '../src/fluid-ppt.js';
import { SPHERE_CHILD_PPT_THRESHOLD } from '../src/fluid-quality.js';
import { buildFluidDomain } from '../src/fluid-domain.js';
import { makeModel, parseSignature } from '../src/model.js';
import { DEVICES } from '../tools/lib/devices.mjs';

// The spoilings of the plan that change nothing (node tools/plan-mutate.mjs src/plan-fluid-render.js), each by its id,
// with the reason.
export const CHANGES_NOTHING = {
  // flatFlowBudget: `flowXE.k || 0` against `flowXE.k ?? 0`. They part only on a k that is falsy and not null or
  // undefined (0, -0, NaN, '', false), which ?? keeps; Math.abs of each is 0 or NaN, and neither is over 1e-4, as 0 is not.
  'flatFlowBudget: || -> ?? #1': 'the falsy values ?? keeps instead of 0 (0, -0, NaN, \'\', false) are each 0 or NaN under Math.abs, never over 1e-4',
  // flowPasses: floors that decide where the spoiled number would. (Searched: tentTravel from -2 to 30 by 0.0005, all
  // the lever's other edges, every pair of flags under six class names: no cell tells either apart.)
  'flowPasses: 2 -> 1 #1': 'on a phone n1Raw is 1.5 at least, which Math.round makes 2: a floor of 1 under it is never the larger (the lever\'s odd)',
  'flowPasses: 0 -> 1 #2': 'Math.max(1, t) parts from Math.max(0, t) only below a travel of 1, where n1Raw is under 2.55 either way and rounds to 3 at most: the floor of 3 decides',
  'flowPasses: 0 -> 1 #3': 'Math.max(1, t) parts from Math.max(0, t) only below a travel of 1, where n1Raw is under 2.55 either way and rounds to 3 at most: the floor of 3 decides',
};

/**
 * How a cell fills the names the old lines left free. `ctx` is the engine's record: its two flags (the view's), every
 * fact of s under its own name, and readKnob answering the two knobs the lines ask from s. `frame` is render's record:
 * every fact of s, and the frame's class under gpuClassNow. `flag` answers perf.governor from s. `more` gives a lever's
 * stand-ins for the calls its lines make.
 */
const ctxOf = (dev, s) => ({
  isPhone: dev.isPhone,
  isTouch: dev.isTouch,
  ...s,
  readKnob: (name) => (name === 'fluid.displayFilter' ? s.displayFilterKnob : (name === 'fluid.stepRate' ? s.stepRateKnob : undefined)),
});
const frameOf = (dev, s) => ({ ...s, gpuClassNow: dev.gpuClass });
const flagOf = (s) => (name) => (name === 'perf.governor' ? s.perfGovernor : undefined);
const cellOf = (more = () => ({})) => (dev, s) => ({ ...freeOf(dev, s), ctx: ctxOf(dev, s), frame: frameOf(dev, s), flag: flagOf(s), ...more(dev, s) });

/** The stand-ins of a lever whose lines make or warm a window, set a uniform or call a helper. */
const STAND_INS = {
  // the sphere has a warmStep (the line's last term is the engine's)
  warmAfterFrames: () => ({ sg: { warmStep() {} } }),
  // the sphere's window: there or not, and what its isActive() answers
  sphereParentUnderChild: (dev, s) => ({ sphereZoomGL: s.sphereZoomGL ? { isActive: () => s.sphereZoomActive } : null }),
};

proveLevers(test, {
  plan,
  // The device budget stays identical. Travel no longer depends on the
  // budget. fluid-soft-end proves the distance from the exposed step.
  legacy: { ...legacy, bloomFast({ ctx, frame }) {
    // (Wed 23 Dec 2026: the glow is the same in motion and at rest, so a motion is no reason any more. On a tablet the answer
    //  had no use left: its glow has two mips, fast or not, test/plan-fluid-parts.test.js)
    return ctx.isPhone && frame.tierR >= 1;
  }, hypChildEnterPpt(cell) {
    // For a high-wall disc on a full-quality desktop, expect the same
    // thresholds as the ordinary disc. Keep the historical inputs and
    // thresholds for every other combination.
    // (Sat 19 Dec 2026: and on that desktop every disc opens its window where the page begins to call the picture
    //  soft, 1.65, whatever its ink grid and its walls: the old lines gave that to a 512² grid under twelve walls
    //  alone, so they are asked as for such a disc. test/legacy/plan-fluid-render.mjs stays as it was at df5c945.)
    // (Sun 27 Dec 2026: and in every other chart there as in the disc, the half-plane apart, whose window goes by a
    //  pair of its own: the log-radial disc and the band had 2.15, and 4.5 from twelve walls on.)
    const { chart, frame, wallCountH, DYE_RES, tierR } = cell;
    const fineDesk = chart !== 'uhp' && !frame.args?.dyeOnly && frame.gpuClassNow === 'desktop_high' && tierR === 0;
    const centerDetail = fineDesk && wallCountH >= 12 && DYE_RES >= 1024;
    const reference = fineDesk ? { ...cell, chart: 'disc', wallCountH: Math.min(wallCountH, 11), DYE_RES: 512 } : cell;
    return { ...legacy.hypChildEnterPpt(reference), centerDetail, fineDesk };
  }, hypChildEnter(cell) {
    // (Sun 27 Dec 2026: a window opens where its ink is finer than the piece's own under it, by 3 in 100 at the least and without a zoom by 5, and
    //  goes where it is no more. The old lines opened one from a zoom of 1.38 on, whichever of the two was the finer)
    const was = legacy.hypChildEnter(cell);
    return { ...was, wantHypEnter: was.wantHypEnter && cell.winGain > (cell.zoom > 1.38 ? 1.03 : 1.05), wantHypStay: was.wantHypStay && cell.winGain > 1 };
  }, flowShortPasses(cell) {
    const { tabletUhpFlow, shortPasses } = legacy.flowShortPasses(cell);
    return { tabletUhpFlow, shortPasses };
  }, childIdleWarmCadence(cell) {
    // (Wed 23 Dec 2026: where the card does not say when a program is linked, no window is made ahead of need, for the picture
    //  stood for 0.7 to 2.6 s while one was, in a visitor's first seconds. The old lines waited for the sixth frame, and made it)
    return cell.hasParallelCompile && legacy.childIdleWarmCadence(cell);
  }, euclidChildEnter(cell) {
    // (the same day, for the same: there Riemann's sphere opens none at zoom 1)
    const { euclidChartId, hasParallelCompile, zoom } = cell, old = legacy.euclidChildEnter(cell);
    return { ...old, wantChildE: old.wantChildE && (euclidChartId !== 2 || hasParallelCompile || zoom > 1.25) };
  }, sphereChildEnter(cell) {
    // (Thu 31 Dec 2026: a ball's window opens where its ink is the finer by 3 in 100, as the discs' does. The old lines opened it from a zoom of 1.48 on, whichever of the two was the finer)
    const was = legacy.sphereChildEnter(cell);
    return { ...was, wantSphereEnter: was.wantSphereEnter && cell.winGain > 1.03 };
  } },
  planFile: new URL('../src/plan-fluid-render.js', import.meta.url),
  legacyFile: new URL('./legacy/plan-fluid-render.mjs', import.meta.url),
  free: Object.fromEntries(Object.keys(plan.LEVERS).map((name) => [name, cellOf(STAND_INS[name])])),
});

// The class of the note that set 1.65 for one case (3333 in a wide laptop frame, a 512² grid): a resting disc that the
// page calls soft gets its window on a desk at the full level, whatever the grid and the walls; and, since Sun 27 Dec
// 2026, whatever the chart, but for the half-plane. Nothing else moved.
test('plan-fluid-render.js: on a desk at the full level every view but the half-plane\'s opens its window at 1.65, where the page begins to call it soft', () => {
  const view = (isPhone, isTouch, cls) => DEVICE_ROWS.find((r) => r.view.isPhone === isPhone && r.view.isTouch === isTouch && r.view.gpuClass === cls).view;
  const desk = view(false, false, 'desktop_high'), touchDesk = view(false, true, 'desktop_high'), tablet = view(false, true, 'tablet_high'), phone = view(true, true, 'mobile_mid');
  const at = (dev, more) => plan.hypChildEnterPpt(dev, { chart: 'disc', args: null, cuspCount: 0, zoom: 1, wallCountH: 8, DYE_RES: 1024, tierR: 0, ...more }, {});
  for (const chart of [...CHARTS, ...RADIAL_CHARTS].filter((c) => c !== 'uhp')) for (const DYE_RES of [512, 1024, 1536]) for (const wallCountH of [3, 8, 11, 12, 18]) {
    const got = at(desk, { chart, DYE_RES, wallCountH });
    assert.equal(got.enterPptH, 1.65, `${chart}, ${DYE_RES}², ${wallCountH} walls`);
    assert.ok(Math.abs(got.stayPptH - 1.35) < 1e-9, `${chart} stays to 1.35, ${DYE_RES}², ${wallCountH} walls`);
  }
  // (the half-plane, a lowered level, the ink-only mode and the other devices keep what they had)
  assert.equal(at(desk, { chart: 'uhp' }).enterPptH, 2.15);
  assert.equal(at(desk, { chart: 'klein', wallCountH: 12, tierR: 1 }).enterPptH, 4.5);
  assert.equal(at(desk, { tierR: 1 }).enterPptH, 2.15);
  assert.equal(at(desk, { args: { dyeOnly: true } }).enterPptH, 3.5);
  assert.equal(at(touchDesk, {}).enterPptH, 2.05);
  assert.equal(at(tablet, {}).enterPptH, 2.05);
  assert.equal(at(phone, {}).enterPptH, 2.75);
});

// (his typed ask of Thu 24 Dec 2026, 20:11: a pass over the full app for faults, Hub #570. In the stereographic view the window of finer ink stood open at a zoom of 1 at every
// screen: the picture's sides are its coarse part, and none of that lies under the window, which has a sixth of the picture in the middle, where a texel is a third of a
// pixel. On an iPad the ball's own ink went down a level for it, and the sides with it)
test('plan-fluid-render.js: near a zoom of 1 a ball has no finer window where only the sides of the picture are coarse, for it would stand in the middle', () => {
  const domain = buildFluidDomain(makeModel(parseSignature('532'))), view = [1, 0, 0, 0, 1, 0, 0, 0, 1], opens = {};
  for (const { id, viewport: { width, height }, dpr, touch } of DEVICES) for (const chart of SPHERE_CHARTS) for (const zoom of [0.6, 0.8, 1, 1.15, 1.3, 1.5]) {
    const phone = width < 600, W = width, H = phone ? width : height, dyeFaceRes = phone ? 256 : 768;
    const parentGridS = computeViewportPptGrid(domain, chart, { W, H, fitW: W, zoom, dpr, dyeRes: 2 * dyeFaceRes, dyeFaceRes, view });
    const opensBy = (winGain) => plan.sphereChildEnter({ isPhone: phone, isTouch: touch }, { chart, zoom, parentGridS, lowTierS: false, sphereFlagOn: true, SPHERE_CHILD_PPT_THRESHOLD, winGain }, {}).wantSphereEnter, wantSphereEnter = opensBy(1.04);
    const at = `${chart} at ${zoom}, ${id}: ${parentGridS.centerPpt.toFixed(2)} px to a texel in the middle, ${parentGridS.worstPpt.toFixed(2)} at the worst`;
    // (until Thu 31 Dec 2026 it opened at 1.5 whichever of the two inks was the finer: test/ball-window.test.js asks where that is)
    assert.equal(opensBy(1.03), false, `${at}: with ink that is no finer than the ball's own it opens nowhere`);
    if (zoom === 1.5) assert.equal(wantSphereEnter, true, `${at}: zoomed in it opens in every chart, where its ink is the finer`);
    // (the globe and the two round discs lie under the window nearly whole, and are asked at their worst place)
    else if (!['globe', 'projdisc', 'lambert'].includes(chart)) assert.equal(wantSphereEnter, false, at);
    else if (wantSphereEnter) opens[chart] = true;
  }
  assert.ok(opens.globe, 'on a phone the globe has it from a zoom of 1 on');
});
