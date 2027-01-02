// Lane D's proof (the head of tools/lib/plan-proof.mjs, step 5): every lever of src/plan-fluid-sphere.js against its
// old lines (./legacy/plan-fluid-sphere.mjs, git's at df5c945), on every device the proof knows and on the phone with
// no touch that a unit test makes when it dresses the factory by hand (`createSphereFluidGL(gl, { isPhone: true })`),
// and that the finer window's factory makes of every phone (it is given no touch flag).
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import * as plan from '../src/plan-fluid-sphere.js';
import * as legacy from './legacy/plan-fluid-sphere.mjs';
import { DEVICE_ROWS } from '../src/device-profile.js';
import { proveLevers, freeOf, DRESSED_ROWS, cutOf, repoOf, hasCommit } from '../tools/lib/plan-proof.mjs';

// The spoilings of the plan that change nothing (node tools/plan-mutate.mjs src/plan-fluid-sphere.js), each by its id,
// with the reason a reader can check.
export const CHANGES_NOTHING = {
  // shutterMoments: the helper it calls has a default its one caller never leaves to it (the lever's odd says so).
  'chooseSphereFluidTentPlan: false -> true #1': 'the default of lowBlur is never taken: the helper\'s one caller, shutterMoments, hands it `isPhone || tier >= 1` every time',
  'dyeFaceRes: || -> ?? #4': 'in (wPx || 0) >= 900 the two part only where wPx is 0, NaN, false or an empty string, and each then gives 0 or that value, none of them 900 or more',
  'dyeFaceRes: 0 -> (-1) #3': 'in (wPx || 0) >= 900 a missing width gives -1 for 0, and neither is 900 or more',
  'dyeFaceRes: 0 -> 1 #3': 'in (wPx || 0) >= 900 a missing width gives 1 for 0, and neither is 900 or more',
};

// dyeFaceRes diverged for n-1205-153852 / n-1214-161241: hiTablet lifts *532/532 (G >= 60) and touch desktop_high to
// 768 on tier 0 so tablet spherical Jets match *642 sharpness without altering phone 256 stereo window thresholds;
// test/legacy/plan-fluid-sphere.mjs remains untouched at df5c945 for cut verification.
function dyeFaceResUpdated({ isPhone, isTouch, gpuClass, curLowTier, tier, G, Gs, wPx, BASE_DYE_RES, reversed, vast }) {
  const t = tier || 0;
  const hiDesk = !curLowTier && !isPhone && !isTouch && gpuClass === 'desktop_high' && t <= 1;
  const hiTablet = !curLowTier && !isPhone && (gpuClass === 'tablet_high' || (isTouch && gpuClass === 'desktop_high')) && t === 0;
  // (Sat 19 Dec 2026: a desk gives the sphere with no symmetry, the group of order 1, the large cube too)
  const anyGroup = hiDesk ? G >= 1 : G >= 2;
  // (Wed 23 Dec 2026: at level 3, which a small card alone is given, the ink's cube is 320 at the most. No other cell moves)
  const least = t === 3 && BASE_DYE_RES > 320 ? 320 : BASE_DYE_RES;
  // (Sun 27 Dec 2026: a desk gives two of the three flat maps, Lee's 5 and Mercator's 6, the large cube too; and since Fri 1 Jan 2027 one of Apple's largest cards the third, Peirce's 2, but for a ball whose time runs backwards somewhere)
  const map = [2, 5, 6].includes(Gs.chartId), small = Gs.chartId === 2 && !(vast && !reversed);
  return (((hiDesk && !small) || (hiTablet && !map)) && anyGroup && (wPx || 0) >= 900) ? 768 : least;
}

// stepCadence says one thing more since Thu 31 Dec 2026: which of the thinner steps are put off by turns. At BASE all of them were, so on a phone
// and on a weak card at level 1 every one of them at rest; now those do so from level 2 on, and where several steps go to one picture.
function stepCadenceUpdated({ inPairs, ...cell }) {
  const was = legacy.stepCadence(cell), strong = ['desktop_high', 'tablet_high'].includes(cell.gpuClassNow);
  return { ...was, putsOff: was.surrogateActive && (strong || was.tierNow > 1 || inPairs) };
}

// The four sides of a face that src/fluid-sphere-gl.js gave out at BASE (its lines 37-40). They moved into the plan
// with the lever that reads them; the old lines are handed these, so that a spoiled size in the plan is seen.
const SIZES_AT_BASE = Object.freeze({ SPHERE_SIM_RES_DESKTOP: 96, SPHERE_SIM_RES_PHONE: 64, SPHERE_DYE_RES_DESKTOP: 512, SPHERE_DYE_RES_PHONE: 256 });

test('plan-fluid-sphere.js: the sizes the old lines of base are handed are git\'s lines 37-40 at BASE', (t) => {
  const repo = repoOf(fileURLToPath(new URL('.', import.meta.url)));
  if (!hasCommit(repo, plan.BASE)) { t.diagnostic(`NOT SET AGAINST GIT: git has no commit ${plan.BASE} here`); return; }
  const [lines] = cutOf(repo, plan.BASE, 'src/fluid-sphere-gl.js:37-40');
  const said = Object.fromEntries([...lines.matchAll(/^export const (\w+) = (\d+);$/gm)].map((m) => [m[1], Number(m[2])]));
  assert.deepEqual(said, { ...SIZES_AT_BASE });
});

proveLevers(test, {
  plan,
  legacy: { ...legacy, dyeFaceRes: dyeFaceResUpdated, stepCadence: stepCadenceUpdated },
  planFile: new URL('../src/plan-fluid-sphere.js', import.meta.url),
  legacyFile: new URL('./legacy/plan-fluid-sphere.mjs', import.meta.url),
  rows: [...DEVICE_ROWS, ...DRESSED_ROWS],
  free: {
    base: (dev, s) => ({ ...freeOf(dev, s), ...SIZES_AT_BASE }),
  },
});

test('plan-fluid-sphere.js: a desk gives the sphere with no symmetry the large cube, as it gives every group', () => {
  const view = (isPhone, isTouch, cls) => DEVICE_ROWS.find((r) => r.view.isPhone === isPhone && r.view.isTouch === isTouch && r.view.gpuClass === cls).view;
  const desk = view(false, false, 'desktop_high'), tablet = view(false, true, 'tablet_high'), phone = view(true, true, 'mobile_mid');
  const args = { curLowTier: false, tier: 0, G: 1, Gs: { chartId: 0 }, wPx: 3410, BASE_DYE_RES: 512 };
  // (and Peirce's square, 2, on one of Apple's largest cards alone, where no time runs backwards)
  for (const chartId of [0, 1, 2, 3, 4, 5, 6]) for (const vast of [false, true]) for (const reversed of [false, true]) {
    assert.equal(plan.dyeFaceRes(desk, { ...args, Gs: { chartId }, vast, reversed }), chartId !== 2 || (vast && !reversed) ? 768 : 512, `chart ${chartId}, ${vast ? 'one of the largest cards' : 'a strong card'}${reversed ? ', time runs backwards' : ''}`);
  }
  for (const [dev, more] of [[tablet, { G: 12 }], [phone, { BASE_DYE_RES: 256 }]]) for (const chartId of [0, 1, 2, 3, 4, 5, 6]) assert.equal(plan.dyeFaceRes(dev, { ...args, ...more, Gs: { chartId }, vast: true }), plan.dyeFaceRes(dev, { ...args, ...more, Gs: { chartId } }), `whatever the card of a hand\'s device is called, chart ${chartId}`);
  assert.equal(plan.dyeFaceRes(desk, { ...args, tier: 1 }), 768, 'the desk\'s first lowered level');
  for (const chartId of [2, 5, 6]) assert.equal(plan.dyeFaceRes(tablet, { ...args, G: 12, Gs: { chartId } }), 512, `a tablet keeps the small cube on the flat map ${chartId}`);
  assert.equal(plan.dyeFaceRes(desk, { ...args, wPx: 899 }), 512, 'a narrow picture');
  assert.equal(plan.dyeFaceRes(desk, { ...args, tier: 2 }), 512, 'a level lowered twice');
  assert.equal(plan.dyeFaceRes(tablet, args), 512, 'a tablet keeps the small cube for the group of order 1');
  assert.equal(plan.dyeFaceRes(tablet, { ...args, G: 2 }), 768, 'a tablet, a group');
  assert.equal(plan.dyeFaceRes(phone, { ...args, BASE_DYE_RES: 256 }), 256, 'a phone');
});

test('plan-fluid-sphere.js: at the lowest level the ink\'s cube has the share of a small card\'s that its picture has, and at the levels above it what it had', () => {
  const view = (isPhone, isTouch, cls) => DEVICE_ROWS.find((r) => r.view.isPhone === isPhone && r.view.isTouch === isTouch && r.view.gpuClass === cls).view;
  const cubes = (dev, base) => [0, 1, 2, 3].map((tier) => plan.dyeFaceRes(dev, { curLowTier: false, tier, G: 12, Gs: { chartId: 0 }, wPx: 1335, BASE_DYE_RES: base }));
  for (const [isTouch, cls] of [[false, 'desktop_igpu'], [true, 'mobile_mid'], [true, 'mobile_low']]) assert.deepEqual(cubes(view(false, isTouch, cls), 512), [512, 512, 512, 320], cls);
  assert.deepEqual(cubes(view(true, true, 'mobile_low'), 256), [256, 256, 256, 256], 'a phone\'s is less already');
});
