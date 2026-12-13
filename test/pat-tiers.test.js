// 2D pattern blur-tier sizing (disc.js: PAT_TIER_FACTORS, PAT_MAX_SIDE, PAT_PX_PER_CSS_MIN, patDprOf).
import test from 'node:test';
import assert from 'node:assert/strict';
import { PAT_TIER_FACTORS, PAT_MAX_SIDE, PAT_PX_PER_CSS_MIN, patDprOf } from '../src/disc.js';

const CASES = [
  { name: 'Desktop 2x', w: 806, h: 683, dpr: 2 },
  { name: 'iPad 2x', w: 798, h: 640, dpr: 2 },
  { name: 'Phone 2x', w: 390, h: 500, dpr: 2 },
  { name: 'Plain 1x', w: 800, h: 683, dpr: 1 },
  { name: '4K 2x', w: 1600, h: 1000, dpr: 2 },
  // (the whole window of his wide screens: his notes of Fri 11 Dec 2026, 16:38 and 18:24)
  { name: 'iPad 2x, the whole window', w: 1376, h: 894, dpr: 2 },
  { name: 'Laptop 2x, the whole window', w: 1705, h: 1082, dpr: 2 },
  { name: 'Laptop 2x, in a wide frame', w: 1920, h: 929, dpr: 2 },
];

test('2D blur tier constants match expected values', () => {
  assert.deepEqual(PAT_TIER_FACTORS, [1.0, 0.85, 0.74]);
  assert.equal(PAT_MAX_SIDE, 1200);
  assert.equal(PAT_PX_PER_CSS_MIN, 1.1);
});

test('patDprOf preserves the >= 1.1 px/CSS min floor (the cap on the side gives way to it), monotonicity, and <= dpr across viewports', () => {
  for (const { name, w, h, dpr } of CASES) {
    const capDpr = PAT_MAX_SIDE / Math.max(w, h);
    const tiers = [0, 1, 2].map((i) => patDprOf(i, dpr, w, h));

    assert.ok(tiers[0] >= tiers[1] && tiers[1] >= tiers[2], `${name}: Tier 0 >= Tier 1 >= Tier 2 (${tiers})`);

    for (let i = 0; i < tiers.length; i++) {
      assert.ok(tiers[i] <= dpr + 1e-12, `${name} tier ${i}: ${tiers[i]} <= ${dpr}`);
      assert.ok(
        tiers[i] >= Math.min(dpr, PAT_PX_PER_CSS_MIN) - 1e-12,
        `${name} tier ${i}: ${tiers[i]} >= ${Math.min(dpr, PAT_PX_PER_CSS_MIN)}`
      );
      assert.ok(tiers[i] <= Math.max(capDpr, PAT_PX_PER_CSS_MIN) + 1e-12, `${name} tier ${i}: ${tiers[i]}, no more than the cap or the floor asks`);
    }
  }
});

test('Desktop 2x (806x683) tier 0 is >= 1.45 px/CSS px and tier 2 >= 1.1 px/CSS px', () => {
  const t0 = patDprOf(0, 2, 806, 683);
  const t2 = patDprOf(2, 2, 806, 683);
  assert.ok(t0 >= 1.45, `Desktop 2x tier 0: ${t0} >= 1.45`);
  assert.ok(t2 >= 1.1, `Desktop 2x tier 2: ${t2} >= 1.1`);
});
