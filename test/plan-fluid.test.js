// The proof of src/plan-fluid.js, lane A of the levers' wave: every lever against its old lines
// (./legacy/plan-fluid.mjs), which are git's at df5c945 in src/fluid-gl.js, src/fluid-quality.js and
// src/fluid-gl-programs.js. The steps: the head of tools/lib/plan-proof.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as plan from '../src/plan-fluid.js';
import * as legacy from './legacy/plan-fluid.mjs';
import { proveLevers, freeOf } from '../tools/lib/plan-proof.mjs';
import { DEVICE_ROWS } from '../src/device-profile.js';

// The spoilings of the plan that change nothing (node tools/plan-mutate.mjs src/plan-fluid.js), each by its id, with
// the reason a reader can check.
export const CHANGES_NOTHING = {
  // isWideEuclidPlane: where a cell has no two sides, eMax is the fallback, which only 2.5 is set against.
  'isWideEuclidPlane: 0 -> 1 #3': 'a cell without e1 and e2 has eMax 0, or 1 when spoiled: both under 2.5, so the picture\'s size alone decides either way',
  'isWideEuclidPlane: 0 -> (-1) #3': 'a cell without e1 and e2 has eMax 0, or -1 when spoiled: both under 2.5, so the picture\'s size alone decides either way',
  // wantAdaptiveSimRes (moved whole; its lever is simGrid)
  'wantAdaptiveSimRes: \'disc\' -> \'disc~\' #1': 'the default chart is named by no comparison of the function: \'disc\' and \'disc~\' are both none of proj, ring, riemann and klein, and are taken alike',
  'wantAdaptiveSimRes: || -> ?? #1': '`!domain` is a boolean, so ?? keeps its value and a sphere is not returned on that line: it then meets no other arm (each asks for E or H) and the last line gives it its base, the same (the lever\'s odd)',
  'wantAdaptiveSimRes: \'S\' -> \'S~\' #1': 'a sphere that is not returned on that line meets no other arm (each asks for E or H) and the last line gives it its base, the same (the lever\'s odd)',
  'wantAdaptiveSimRes: 0.96 -> 0.95 #1': 'the fallback half-width is only set against 0.36 and 0.88: 0.95, 0.96 and 0.97 are over both',
  'wantAdaptiveSimRes: 0.96 -> 0.97 #1': 'the fallback half-width is only set against 0.36 and 0.88: 0.95, 0.96 and 0.97 are over both',
  'wantAdaptiveSimRes: 0.96 -> 0.95 #2': 'the fallback half-height is only set against 0.36 and 0.88: 0.95, 0.96 and 0.97 are over both',
  'wantAdaptiveSimRes: 0.96 -> 0.97 #2': 'the fallback half-height is only set against 0.36 and 0.88: 0.95, 0.96 and 0.97 are over both',
  // wantAdaptiveDyeRes (moved whole; its lever is dyeGrid)
  'wantAdaptiveDyeRes: 1 -> 0 #1': 'the default zoom is only set against 1.55 and 1.75: 0 and 1 are under both',
  'wantAdaptiveDyeRes: 0.96 -> 0.95 #1': 'the fallback half-width is only set against 0.36 and WIDE_PIECE (0.85): 0.95, 0.96 and 0.97 are over both',
  'wantAdaptiveDyeRes: 0.96 -> 0.97 #1': 'the fallback half-width is only set against 0.36 and WIDE_PIECE (0.85): 0.95, 0.96 and 0.97 are over both',
  'wantAdaptiveDyeRes: 0.96 -> 0.95 #2': 'the fallback half-height is only set against 0.36 and WIDE_PIECE (0.85): 0.95, 0.96 and 0.97 are over both',
  'wantAdaptiveDyeRes: 0.96 -> 0.97 #2': 'the fallback half-height is only set against 0.36 and WIDE_PIECE (0.85): 0.95, 0.96 and 0.97 are over both',
  // hypZoomChild: the size keeps the card's limit under 2560 and is 2560 otherwise; the two meet at 2560.
  'hypZoomChild: < -> <= #1': 'it differs only at a limit of 2560, where the arm that keeps the limit gives 2560 and the other gives 2560 too',
  'hypZoomChild: 2560 -> 2561 #1': 'it differs only at a limit of 2560, where the arm that keeps the limit gives 2560 and the other gives 2560 too',
  // keepSharp: of the filter only 'bilinear' is asked.
  'keepSharp: \'catmull\' -> \'catmull~\' #1': 'the filter is only asked whether it is \'bilinear\': \'catmull\' and \'catmull~\' both give 0 (the lever\'s odd)',
  // resolveMaxRenderArea (moved whole; its lever is maxRenderArea)
  'resolveMaxRenderArea: \'\' -> \'~\' #1': 'the renderer that stands in for one that is no string is only tested against the D-Series\' name: \'\' and \'~\' both fail it',
  // dyeResUnderChild
  'dyeResUnderChild: < -> <= #1': 'it differs only where the wanted grid is the one there is, and then both arms give that grid',
  // shutterTapCap
  'shutterTapCap: 8 -> 9 #1': 'rawTapCap is at most 8: the engine\'s line before this one clamps the knob to 8, so a cap of 9 is never the smaller (the lever\'s odd)',
  // bloomLevels (as the fixture of the tools has it): the arm that gives 2 names three classes, and the arm after it
  // gives every class but desktop_high 2 as well. So no one of those names decides anything (the lever's odd).
  'bloomLevels: \'mobile_low\' -> \'mobile_low~\' #2': 'a class that is not named in this arm reaches the last arm, which gives 2 to every class but desktop_high',
  'bloomLevels: \'mobile_mid\' -> \'mobile_mid~\' #1': 'a class that is not named in this arm reaches the last arm, which gives 2 to every class but desktop_high',
  'bloomLevels: \'desktop_igpu\' -> \'desktop_igpu~\' #1': 'a class that is not named in this arm reaches the last arm, which gives 2 to every class but desktop_high',
  'bloomLevels: || -> && #3': 'it joins two class names, which then name no class: both reach the last arm, which gives them 2 as well',
  'bloomLevels: || -> && #4': 'it joins two class names, which then name no class: both reach the last arm, which gives them 2 as well',
  // movingLeastNext (as the fixture of the tools has it): two ramps that begin at 1.0 where their comparison turns,
  // and end where their floor begins.
  'movingLeastNext: <= -> < #1': 'at 0.15 itself the ramp of the other arm gives 1.0 too: it begins there',
  'movingLeastNext: 1 -> 2 #1': 'past 0.70, where the ramp would go on down, the floor 0.67 is the larger either way',
  'movingLeastNext: > -> >= #2': 'at 0.20 itself the ramp gives 1.0, which is what `least` is without it',
  'movingLeastNext: 0.78 -> 0.77 #1': 'the ramp ends at 1.0 - 0.22, which is 0.78: a floor under it is never the larger',
  'movingLeastNext: 1 -> 2 #3': 'past 0.55, where the ramp would go on down, the floor 0.78 is the larger either way',
  'movingLeastNext: <= -> < #2': 'the two differ where back is 0.02 to the last bit, and no two sizes between 0.5 and 1 are that far apart: their difference is a multiple of 2^-53, which 0.02 as a double is not',
};

// A strip in the plane has a wallpaper's flow and ink since Sun 27 Dec 2026, on every device: its cells are held to the old lines of the wallpaper
// that has its sides. (Until then it had a flow of 160 on a desk, and 256 for 384 texels of ink on a phone.)
const asWallpaper = (domain) => (domain?.frieze ? { ...domain, frieze: false } : domain);
// (and a piece whose walls carry the colours of an assignment, `times`, has the grids of the surface without them: his ask of the same day for oo in two colours)
const bare = (domain) => (domain?.times ? { ...domain, colorSym: undefined } : domain);
const simResUpdated = (cell) => legacy.simRes({ ...cell, domain: asWallpaper(bare(cell.domain)) });
// (the inverted plane, of Mon 28 Dec 2026, is Riemann's sphere from over infinity: it takes the ball's grids)
const onTheBall = (cell) => (cell.chart === 'inverted' ? { ...cell, chart: 'riemann' } : cell);
const simGridUpdated = (cell) => legacy.simGrid(onTheBall(cell));
const dyeGridUpdated = (cell) => legacy.dyeGrid(onTheBall(cell.opts.isPhone ? { ...cell, domain: asWallpaper(cell.domain) } : cell));

// dyeRes intentionally diverged from df5c945 for n-1216-144741: tablet_high (>= 950 px short side, tier <= 1)
// upgrades hyperbolic charts to >= 1024 dyeRes regardless of domHalf so *2223 tc (maxH=0.44) and peers match desktop sharpness;
// test/legacy/plan-fluid.mjs stays untouched at df5c945 while proveLevers verifies the updated rule here.
function dyeResUpdated(args) {
  const { wantAdaptiveDyeResCfg, chart, zoom, DYE_RES_FLAT, DYE_RES, isPhone, domHx, domHy, displayFilter, stepRate, dyeOnlyNow, isTouch, gpuClass, tier, lastCanvasW, lastCanvasH, fullGrids, isWideEuclidPlane, isPowerVrD, inkPitch } = args, domain = bare(args.domain);
  const full = wantAdaptiveDyeResCfg(domain, chart, zoom, {
    dyeResFlat: DYE_RES_FLAT, currentDyeRes: DYE_RES, isPhone, domHx, domHy, displayFilter, stepRate, dyeOnly: dyeOnlyNow,
  });
  // (Wed 23 Dec 2026: at level 3, which a small card alone is given, 384 for 512 and 512 for 1024. No other cell moves)
  const least = { 1024: 512, 768: 384, 512: 384 };
  const base = tier === 3 && least[full] ? least[full] : full;
  if (!domain || displayFilter === 'bilinear' || stepRate === 2) return base;
  if (
    domain.rosette && !isPhone && !isTouch && gpuClass === 'desktop_high' && tier === 0
    && Math.min(lastCanvasW, lastCanvasH) >= 1800
  ) return Math.max(1536, base);
  if (
    domain.kind === 'H' && domain.colorSym
    && !isPhone && (gpuClass === 'desktop_high' || gpuClass === 'tablet_high')
    && fullGrids(tier)
  ) return Math.max(1024, base);
  // (Sun 27 Dec 2026: on a desk at the full level the hyperbolic plane has 1024 wherever the base's ink would be soft, 1.5 px to a
  //  texel of the piece's middle and more at its sides, whatever the chart's name; the half-plane, and the disc in a large window, had it before)
  if (
    ((domain.kind === 'H' && (inkPitch > 1.5 || (lastCanvasW >= 2500 && lastCanvasH >= 1900)))
      || (domain.kind === 'E' && domain.frieze && chart === 'ring' && lastCanvasW >= 1200 && lastCanvasH >= 1000))
    && !isPhone && !isTouch && gpuClass === 'desktop_high' && tier === 0
  ) return Math.max(1024, base);
  if (
    domain.kind === 'H' && !isPhone && isTouch && tier <= 1 && Math.min(lastCanvasW, lastCanvasH) >= 950
    && (gpuClass === 'tablet_high' || (chart === 'disc' && Math.max(domHx, domHy) >= 0.55))
  ) return Math.max(1024, base);
  if (domain.kind === 'H' && chart === 'klein' && isPhone && fullGrids(tier)) return Math.max(512, base);
  if (
    domain.kind === 'E' && !domain.rosette && chart === 'plane'
    && !isPhone && (gpuClass === 'desktop_high' || gpuClass === 'tablet_high')
    && tier <= 1 && isWideEuclidPlane(domain)
  ) {
    // (a strip as a wallpaper: on a desk at the full level since Sat 19 Dec 2026, at the level under it and on a tablet since Sun 27
    //  Dec. And from then on, on a strong desk at the full level, the least of three grids of which no texel is wider than 1.35 px of the
    //  picture, before a zoom: a strip is two units long for each of the surface's own in it, and a unit .2 of the picture's shorter side)
    // (and since Thu 31 Dec 2026 a wallpaper too, where 1024 texels would be over 1.65 px each: a unit of one whose own cell has more than 4 units of area is
    //  as much smaller as makes the cell of all the same; but not under a time reversal, whose film is the picture)
    const unit = 0.2 * Math.min(lastCanvasW, lastCanvasH), isFine = !isTouch && gpuClass === 'desktop_high' && tier === 0;
    let long = isFine && domain.frieze ? Math.max(3, 2 * (domain.tcCells ?? 1)) * unit : 0;
    if (isFine && !domain.frieze && !domain.tc?.turn) {
      const [a, b] = [domain.e1, domain.e2], own = Math.abs(a[0] * b[1] - a[1] * b[0]) / (domain.tcCells ?? 1), side = Math.max(Math.hypot(...a), Math.hypot(...b)) * unit * (own > 4.01 ? Math.sqrt(4 / own) : 1);
      if (side / 1024 > 1.65 + 1e-9) long = side;
    }
    return Math.max([1024, 1536, 2048].find((n) => long / n <= 1.35 + 1e-9) ?? 2560, base);
  }
  if (isPowerVrD() && !dyeOnlyNow) {
    return Math.min(base, domain.kind === 'E' ? (domain.rosette ? 512 : 256) : 384);
  }
  return base;
}

// movingLeastNext intentionally diverged from df5c945 for n-1205-164909: on tablet_high hyperbolic
// charts (wPx*hPx > 1.35e6, mAlphaR > 0.20), activeMovingTouch now shares the smooth 0.78 shutter scale ramp
// with inertial fling/wheel instead of holding 1.0 (3.25 Mpx) during touch drag and snapping on release.
// Its second value, the least size under a long smear, is of Wed 23 Dec 2026 and has no old line: a tablet of the strongest
// class at a lowered level, and no other device, nor any at level 0, nor under Play or the brush.
function movingLeastNextUpdated(args) {
  const { currentDomain, shut, wideTabletUhpShut, activeMovingTouch, playOrPaintR, isPhone, mAlphaR, tierR, gpuClassNow, wPx, hPx } = args;
  let { leastShutScale } = args;
  const hyp = currentDomain.kind === 'H';
  let least = 1.0;
  if (!shut || !hyp) leastShutScale = 1.0;
  else {
    if (wideTabletUhpShut) least = 0.68;
    else if (activeMovingTouch && isPhone) least = mAlphaR <= 0.15 ? 1.0 : Math.max(0.67, 1.0 - 0.33 * Math.min(1, (mAlphaR - 0.15) / 0.55));
    else if (activeMovingTouch && tierR >= 1 && gpuClassNow !== 'tablet_high') least = 0.75;
    else if ((!activeMovingTouch || gpuClassNow === 'tablet_high') && wPx * hPx > 1.35e6 && mAlphaR > 0.20) least = Math.max(0.78, 1.0 - 0.22 * Math.min(1, (mAlphaR - 0.20) / 0.35));
    const back = least - leastShutScale;
    leastShutScale = back <= 0.02 ? least : leastShutScale + 0.35 * back;
  }
  return { leastShutScale, farShutScale: gpuClassNow === 'tablet_high' && tierR >= 1 && shut && hyp && !playOrPaintR ? 0.62 : 1.0 };
}

// gpuHotNext intentionally diverged from df5c945 on Fri 25 Dec 2026: where the browser tells no time of the card (ms 0: WebKit, so
// every iPad) its queue alone cools it, in 120 readings. What heats it, and every cell with a time in it, is the old lines'.
function gpuHotNextUpdated({ ms, qMs, gpuHot, gpuHotCoolFrames }) {
  if (ms > 0 || !gpuHot || !(qMs < 10)) return legacy.gpuHotNext({ ms, qMs, gpuHot, gpuHotCoolFrames });
  return gpuHotCoolFrames + 1 < 120 ? { gpuHot, gpuHotCoolFrames: gpuHotCoolFrames + 1 } : { gpuHot: false, gpuHotCoolFrames: 0 };
}

test('a card that tells no time of its own is cool again a second after its last late picture, and one that does in thirty readings', () => {
  const card = () => ({ gpuHot: false, gpuHotCoolFrames: 0 });
  /** `n` readings of these two times → in how many of them the card was hot. */
  const read = (it, ms, qMs, n = 1) => { let hot = 0; for (let i = 0; i < n; i++) { plan.gpuHotNext(null, { ...it, ms, qMs }, it); hot += it.gpuHot; } return hot; };
  const ipad = card();
  assert.equal(read(ipad, 0, 2, 50), 0, 'its queue is calm');
  assert.equal(read(ipad, 0, 16.7), 1, 'one late picture');
  assert.equal(read(ipad, 0, 2, 600), 119, 'and then calm for ten seconds');
  assert.equal(read(ipad, 0, 16.7), 1);
  assert.equal(read(ipad, 0, 0, 100), 100, 'not cool yet');
  assert.equal(read(ipad, 0, 16.7), 1, 'late again: the count begins anew');
  assert.equal(read(ipad, 0, 0, 600), 119);
  assert.equal(read(ipad, 0, 16.7), 1);
  assert.equal(read(ipad, 0, 12, 600), 600, 'a queue that is neither long nor calm cools nothing');
  const desk = card();
  assert.equal(read(desk, 4, 16.7), 1);
  assert.equal(read(desk, 4, 2, 600), 29);
});

proveLevers(test, {
  plan,
  legacy: { ...legacy, simGrid: simGridUpdated, simRes: simResUpdated, dyeGrid: dyeGridUpdated, dyeRes: dyeResUpdated, movingLeastNext: movingLeastNextUpdated, gpuHotNext: gpuHotNextUpdated },
  planFile: new URL('../src/plan-fluid.js', import.meta.url),
  legacyFile: new URL('./legacy/plan-fluid.mjs', import.meta.url),
  free: {
    // The old lines ask the flag and the knob by their names: the cell answers as the engine's readers did.
    gridDisplayFilter: (dev, s) => ({
      ...freeOf(dev, s),
      flag: (name) => (name === 'perf.governor' ? s.perfGovernor : undefined),
      readKnob: (name) => (name === 'fluid.displayFilter' ? s.displayFilterKnob : undefined),
    }),
    lowExtras: (dev, s) => ({ ...freeOf(dev, s), flag: (name) => (name === 'perf.governor' ? s.perfGovernor : undefined) }),
    lowSparks: (dev, s) => ({ ...freeOf(dev, s), flag: (name) => (name === 'perf.governor' ? s.perfGovernor : undefined) }),
    keepSharp: (dev, s) => ({ ...freeOf(dev, s), flag: (name) => (name === 'perf.governor' ? s.perfGovernor : undefined) }),
    // The function's three parameters, its options as the lever beside it hands them; POWERVR_D_RE as
    // src/fluid-gl-programs.js had it at df5c945, line 35 (test/device-profile.test.js holds it to that line too).
    maxRenderArea: (dev, s) => ({ gpuClass: dev.gpuClass, tier: s.tier, opts: { renderer: s.renderer }, POWERVR_D_RE: /PowerVR D-Series/i }),
    // The cusps' engine where s says it is made, with the count s gives; ctx with its last cadence.
    bloomHeavy: (dev, s) => ({
      ...freeOf(dev, s),
      cuspGL: s.cuspGL ? { count: () => s.cuspCount } : null,
      ctx: { lastCuspCadence: s.lastCuspCadence },
    }),
    sphereLowTier: (dev, s) => ({
      ...freeOf(dev, s),
      readKnob: (name) => (name === 'fluid.stepRate' ? s.stepRateKnob : (name === 'fluid.displayFilter' ? s.displayFilterKnob : undefined)),
    }),
    // The function's three parameters, its options as the lever beside it hands them.
    simGrid: (dev, s) => ({
      domain: s.domain, chart: s.chart,
      opts: { baseSimRes: s.baseSimRes, isPhone: s.isPhone, domHx: s.domHx, domHy: s.domHy, displayFilter: s.displayFilter, stepRate: s.stepRate },
    }),
    // The function's four parameters, its options as the lever beside it hands them; WIDE_PIECE as src/fluid-quality.js
    // had it at df5c945, line 16 (`export const WIDE_PIECE = 0.85;`; test/fluid-quality.test.js holds the value too).
    dyeGrid: (dev, s) => ({
      domain: s.domain, chart: s.chart, zoom: s.zoom, WIDE_PIECE: 0.85,
      opts: {
        dyeResFlat: s.dyeResFlat, currentDyeRes: s.currentDyeRes, isPhone: s.isPhone, domHx: s.domHx, domHy: s.domHy,
        displayFilter: s.displayFilter, stepRate: s.stepRate, dyeOnly: s.dyeOnly,
      },
    }),
    // The helpers the old lines call are their own old lines, as the engine had them (each proven as a lever too).
    simRes: (dev, s) => ({
      ...freeOf(dev, s),
      wantAdaptiveSimResCfg: (domain, chart, opts) => simGridUpdated({ domain, chart, opts }),
      fullGrids: (tier) => legacy.fullGrids({ gpuClass: dev.gpuClass, tier }),
      lastRenderTier: s.tier,
      isWideEuclidPlane: (domain) => legacy.isWideEuclidPlane({ domain, lastCanvasW: s.lastCanvasW, lastCanvasH: s.lastCanvasH }),
    }),
    dyeRes: (dev, s) => ({
      ...freeOf(dev, s),
      wantAdaptiveDyeResCfg: (domain, chart, zoom, opts) => dyeGridUpdated({ domain, chart, zoom, opts, WIDE_PIECE: 0.85 }),
      fullGrids: (tier) => legacy.fullGrids({ gpuClass: dev.gpuClass, tier }),
      isWideEuclidPlane: (domain) => legacy.isWideEuclidPlane({ domain, lastCanvasW: s.lastCanvasW, lastCanvasH: s.lastCanvasH }),
      // (the GL renderer's test, a capability: its answer is the cell's)
      isPowerVrD: () => s.powerVrD,
    }),
  },
});

test('plan-fluid.js: tablet_high upgrades hyperbolic dyeRes to >= 1024 across disc, uhp, klein, band (including *2223 tc) while keeping 834x1194 at 512', () => {
  const tablet = DEVICE_ROWS.find((r) => !r.view.isPhone && r.view.isTouch && r.view.gpuClass === 'tablet_high').view;
  const baseArgs = {
    domain: { kind: 'H', domHalf: [0.245, 0.440] },
    zoom: 1, tier: 0, dyeOnlyNow: false, DYE_RES_FLAT: 512, DYE_RES: 512,
    domHx: 0.245, domHy: 0.440, displayFilter: 'catmull', stepRate: 1,
    lastCanvasW: 2236, lastCanvasH: 1453, powerVrD: false,
  };
  for (const chart of ['disc', 'uhp', 'klein', 'band']) {
    for (const [hx, hy] of [[0.245, 0.440], [0.245, 0.247], [0.318, 0.161], [0.375, 0.380], [0.525, 0.664]]) {
      assert.equal(plan.dyeRes(tablet, { ...baseArgs, chart, domHx: hx, domHy: hy, domain: { kind: 'H', domHalf: [hx, hy] } }), 1024, `${chart} ${hx}x${hy}`);
    }
  }
  assert.equal(plan.dyeRes(tablet, { ...baseArgs, chart: 'disc', lastCanvasW: 834, lastCanvasH: 1194 }), 512, '834x1194 dpr=1 preserves 512');
});

test('plan-fluid.js: at the lowest level the ink is as fine as the smaller picture shows, on every small card, and at the levels above it what it was', () => {
  const view = (isPhone, isTouch, cls) => DEVICE_ROWS.find((r) => r.view.isPhone === isPhone && r.view.isTouch === isTouch && r.view.gpuClass === cls).view;
  const args = {
    domain: { kind: 'H', domHalf: [0.4, 0.4] }, chart: 'disc', zoom: 1, dyeOnlyNow: false, DYE_RES_FLAT: 512, DYE_RES: 512, domHx: 0.4, domHy: 0.4,
    displayFilter: 'catmull', stepRate: 1, lastCanvasW: 1335, lastCanvasH: 749, powerVrD: false,
  };
  const ink = (dev, more = {}) => [0, 1, 2, 3].map((tier) => plan.dyeRes(dev, { ...args, ...more, tier }));
  const small = view(false, false, 'desktop_igpu'), tablet = view(false, true, 'mobile_mid'), low = view(false, true, 'mobile_low');
  const flat = { domain: { kind: 'E', e1: [1, 0], e2: [0, 1] }, chart: 'plane', domHx: 0.96, domHy: 0.96 };
  const wide = { domain: { kind: 'H', domHalf: [0.9, 0.9] }, domHx: 0.9, domHy: 0.9 };
  assert.deepEqual(ink(small), [512, 512, 512, 384], 'a small desk');
  assert.deepEqual(ink(small, flat), [512, 512, 512, 384], 'a small desk, a wallpaper');
  assert.deepEqual(ink(small, wide), [1024, 1024, 1024, 512], 'a small desk, a wide piece');
  assert.deepEqual(ink(tablet), [512, 512, 512, 384], 'a small tablet');
  assert.deepEqual(ink(low, { displayFilter: 'bilinear' }), [512, 512, 512, 384], 'the smallest class, whose grids go by the plain filter');
  assert.deepEqual(ink(tablet, { ...flat, powerVrD: true }), [256, 256, 256, 256], 'a card whose ink is less than that already');
  assert.deepEqual(ink(view(true, true, 'mobile_low'), { DYE_RES_FLAT: 256, DYE_RES: 256, displayFilter: 'bilinear' }), [256, 256, 256, 256], 'a phone\'s is less already');
});

test('plan-fluid.js: a strip in the plane has the flow and the ink of a wallpaper on every device and at every level, and on a strong desk so much ink that no texel is wider than 1.35 px, of two and of three strips in one piece too, and of four at the most he has', () => {
  const piece = (n, more) => ({ kind: 'E', e1: [2 * n, 0], e2: [0, 3], ...(n > 1 ? { tcCells: n } : null), ...more });
  const args = (dev, more) => ({
    chart: 'plane', zoom: 1, tier: 0, dyeOnlyNow: false, DYE_RES_FLAT: dev.isPhone ? 256 : 512, DYE_RES: dev.isPhone ? 256 : 512, BASE_SIM_RES: dev.isPhone ? 128 : 160,
    domHx: 0.96, domHy: 0.96, displayFilter: 'catmull', stepRate: 1, lastCanvasW: 2854, lastCanvasH: 1926, powerVrD: false, ...more,
  });
  // (his screens as the engine draws them there: the laptop's window, the one he had on Sat 26 Dec, the iPad, two phones, a small pane)
  const pictures = [[3410, 2164], [2854, 1926], [2237, 1453], [862, 1684], [587, 1021], [700, 500]];
  let finer = 0;
  for (const { id, view: dev } of DEVICE_ROWS) for (const [lastCanvasW, lastCanvasH] of pictures) for (const tier of [0, 1, 2, 3]) for (const powerVrD of [false, true]) for (const n of [1, 2, 3, 4, 12]) {
    const how = args(dev, { tier, lastCanvasW, lastCanvasH, powerVrD }), at = `${id}, ${lastCanvasW} by ${lastCanvasH}, level ${tier}, ${n} strips`;
    const strip = { ...how, domain: piece(n, { frieze: true }) }, wall = { ...how, domain: piece(n) };
    assert.equal(plan.simRes(dev, strip), plan.simRes(dev, wall), `${at}: the flow`);
    const ink = plan.dyeRes(dev, strip), its = plan.dyeRes(dev, wall), wide = (Math.max(3, 2 * n) * 0.2 * Math.min(lastCanvasW, lastCanvasH)) / ink;
    if (tier === 0 && !dev.isPhone && !dev.isTouch && dev.gpuClass === 'desktop_high') {
      assert.ok(ink >= its && (wide <= 1.35 + 1e-9 || (n > 3 && ink === 2560)), `${at}: ${ink} texels of ink, ${wide.toFixed(2)} px each`);
      if (ink > its) finer++;
    } else assert.equal(ink, its, `${at}: the ink`);
  }
  assert.ok(finer > 10, `${finer} finer than a wallpaper's`);
  const row = (isPhone, isTouch, cls) => DEVICE_ROWS.find((r) => r.view.isPhone === isPhone && r.view.isTouch === isTouch && r.view.gpuClass === cls).view;
  const grids = (dev, n, more) => { const s = { ...args(dev, more), domain: piece(n, { frieze: true }) }; return [plan.simRes(dev, s), plan.dyeRes(dev, s)]; };
  const desk = row(false, false, 'desktop_high'), tablet = row(false, true, 'tablet_high'), phone = row(true, true, 'mobile_mid');
  const laptop = { lastCanvasW: 3410, lastCanvasH: 2164 }, ipad = { lastCanvasW: 2237, lastCanvasH: 1453 }, pixel = { lastCanvasW: 862, lastCanvasH: 1684 };
  // (before: 160 and 1024 for every n)
  assert.deepEqual([1, 2, 3, 4].map((n) => grids(desk, n, laptop)), [[448, 1024], [448, 1536], [448, 2048], [448, 2560]], 'the laptop');
  assert.deepEqual([1, 2, 3, 4].map((n) => grids(desk, n)), [[448, 1024], [448, 1536], [448, 2048], [448, 2560]], 'the window that ∞∞ stood in on Sat 26 Dec');
  assert.deepEqual([1, 2, 3].map((n) => grids(desk, n, { lastCanvasW: 900, lastCanvasH: 700 })), [[448, 1024], [448, 1024], [448, 1024]], 'a small pane shows no more');
  assert.deepEqual([1, 2].map((n) => grids(desk, n, { ...laptop, tier: 1 })), [[160, 1024], [160, 1024]], 'a lowered level');
  // (before: 160 and 512; 128 and 256)
  assert.deepEqual([1, 2, 3].map((n) => grids(tablet, n, ipad)), [[224, 1024], [224, 1024], [224, 1024]], 'the iPad');
  assert.deepEqual([1, 2].map((n) => grids(phone, n, pixel)), [[128, 384], [128, 384]], 'a phone');
  assert.deepEqual(grids(phone, 1, { ...pixel, powerVrD: true }), [128, 256], 'one with a small card');
  // (on its ring it has what it had)
  assert.deepEqual([1, 2].map((n) => grids(desk, n, { ...laptop, chart: 'ring' })), [[224, 1024], [224, 1024]], 'the laptop, the ring');
  assert.deepEqual([1, 2].map((n) => grids(tablet, n, { ...ipad, chart: 'ring' })), [[224, 512], [224, 512]], 'the iPad, the ring');
});

test('plan-fluid.js: the ink of a flat piece on a strong desk, to the number: a wallpaper\'s from 1.65 px to a texel of 1,024 on and a strip\'s from 1.35, in steps of 512 good for 1.35 px, 2,560 at the most; a unit is a fifth of the picture\'s shorter side, and less where the surface\'s own cell is larger than 2222\'s', () => {
  // (over the catalogue, its assignments and its sliders: test/flat-ink.test.js)
  const desk = DEVICE_ROWS.find((r) => r.view.gpuClass === 'desktop_high' && !r.view.isPhone && !r.view.isTouch).view;
  const HOW = { chart: 'plane', zoom: 1, tier: 0, dyeOnlyNow: false, DYE_RES_FLAT: 512, DYE_RES: 512, domHx: 0.96, domHy: 0.96, displayFilter: 'catmull', stepRate: 1, powerVrD: false, inkPitch: 0 };
  const ink = (e1, e2, px, more) => plan.dyeRes(desk, { ...HOW, domain: { kind: 'E', frieze: false, e1: [e1, 0], e2: [0, e2], ...more }, lastCanvasW: 2 * px, lastCanvasH: px });
  // (2222's own cell twice: four units long)
  assert.deepEqual([2112, 2113, 2592, 2592.5, 3456, 3457, 4320, 4321, 9000].map((px) => ink(4, 2, px, { tcCells: 2, tc: {} })), [1024, 1536, 1536, 2048, 2048, 2560, 2560, 2560, 2560]);
  assert.equal(ink(4, 2, 9000, { tcCells: 2, tc: { turn: {} } }), 1024, 'a time reversal: the picture is the film\'s');
  // (cells of 16 units, three of them: twelve long, and drawn at half the size)
  assert.deepEqual([1408, 1409, 1728, 1729].map((px) => ink(12, 4, px, { tcCells: 3, tc: {} })), [1024, 1536, 1536, 2048]);
  assert.deepEqual([1408, 1409, 1728, 1729].map((px) => ink(4, 12, px, { tcCells: 3, tc: {} })), [1024, 1536, 1536, 2048], 'whichever of its sides is the longer');
  // (a slanted cell of 8 units: its sides are √10 long)
  assert.deepEqual([3778, 3779].map((px) => plan.dyeRes(desk, { ...HOW, domain: { kind: 'E', frieze: false, e1: [3, 1], e2: [1, 3] }, lastCanvasW: 2 * px, lastCanvasH: px })), [1024, 1536]);
  // (and a cell is taken for 2222's up to 4.01)
  assert.deepEqual([ink(4.01, 1, 2108), ink(4.02, 1, 2105), ink(4.02, 1, 2108)], [1536, 1024, 1536]);
  // (a strip is never drawn smaller, however large its cell)
  assert.deepEqual([2304, 2304.5].map((px) => ink(2, 3, px, { frieze: true })), [1024, 1536]);
  assert.deepEqual([1728, 1729].map((px) => ink(4, 3, px, { frieze: true, tcCells: 2, tc: {} })), [1024, 1536]);
  assert.equal(ink(4, 3, 9000, { frieze: true, tcCells: 2, tc: { turn: {} } }), 2560, 'a strip under a time reversal has what it had');
});
