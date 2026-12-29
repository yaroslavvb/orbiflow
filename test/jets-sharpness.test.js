import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decode } from '../src/model.js';
import { survey } from '../tools/jets-sharpness.mjs';
import { precoded } from '../tools/jets-list.mjs';
import { RING_KAPPA, euclidSubtype, euclidChartsFor } from '../src/euclid-chart.js';
import { sphereSubtype, sphereChartsFor } from '../src/sphere-chart.js';
import { CHARTS } from '../src/chart.js';

test('Jets survey covers each preset once per chart and names unavailable rosettes', () => {
  const { rows, skipped, summary } = survey();
  const seen = new Set(rows.map(r => r.sig));
  assert.deepEqual(skipped.map(r => r.sig).sort(), ['*7.', '*8.']);
  assert.deepEqual(new Set([...seen, ...skipped.map(r => r.sig)]), new Set(precoded()));
  assert.equal(new Set(rows.map(r => r.sig + '/' + r.chart)).size, rows.length);
  for (const r of rows) {
    assert.ok(r.n > 0 && r.p10 > 0 && r.p10 <= r.p50 && r.p50 <= r.p90 && r.p90 <= r.p95);
    if (r.chart === 'plane') assert.equal(r.spread, 1);
    if (r.chart === 'globe') assert.ok(r.spread > 1); // cube-face foreshortening
    if (r.chart === 'ring') assert.equal(r.top, r.bottom);
  }
  // (the charts by the page's own lists: the number of them that stood here, 12, went stale when the band came)
  for (const sig of seen) {
    const m = decode('k=' + sig), offered = m.kind === 'H' ? CHARTS : m.kind === 'S' ? sphereChartsFor(sphereSubtype(m)) : euclidChartsFor(euclidSubtype(m));
    assert.deepEqual(rows.filter(r => r.sig === sig).map(r => r.chart), offered, sig);
    if (m.st?.rosette) assert.deepEqual(offered, ['plane', 'riemann'], sig);
  }
  assert.deepEqual(new Set(summary.map(r => r.chart)), new Set(rows.map(r => r.chart)));
  // (the report "The State of Sharpness" keeps the survey of its day, which its words count: a chart that came later is not in it,
  // and every view it names is one the survey still gives, or one of ∗238c, which left the lists on Mon 28 Dec 2026)
  const saved = readFileSync(new URL('../docs/reports/sharpness/profiles.js', import.meta.url), 'utf8');
  const keys = list => list.map(r => r.sig + '/' + r.chart).sort();
  for (const profile of Object.values(JSON.parse(saved.slice(saved.indexOf('{'), saved.lastIndexOf('}') + 1)))) {
    const now = new Set(keys(rows)), gone = keys(profile.rows).filter(k => !now.has(k) && !k.startsWith('*238c/'));
    assert.deepEqual(gone, [], 'the report names a view that is no more: rerun node tools/jets-sharpness.mjs --write, and mend its words');
  }
  const uhp = summary.find(r => r.chart === 'uhp');
  assert.ok(uhp.top > uhp.bottom);
});

test('saved ring pitch follows radius on both grids and reflects the colour/time cell', () => {
  const { example } = survey('pixel-10', []);
  const { cell, points } = example.profile;
  assert.deepEqual(cell, [6, 3]);
  const near = points[0], far = points.at(-1);
  const ratio = Math.exp((far.stripY - near.stripY) / RING_KAPPA);
  for (const axis of [0, 1]) {
    for (const key of ['dye', 'velocity']) {
      assert.ok(Math.abs(far[key][axis] / near[key][axis] - ratio) < 0.0001);
    }
  }
  assert.ok(Math.abs(far.dye[0] * example.dyeRes - far.velocity[0] * example.simRes) < 0.01);
});
