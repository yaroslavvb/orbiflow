// Check the model, not just a simulated offset. The projected point
// must survive the real hyperbolic camera rebasing as the root moves.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPanDrift } from '../src/pan-drift.js';
import { compactReportForStorage, formatAnomaliesBatch, summarizeSkipReports } from '../src/skip-log-format.js';
import { fromDisc, I3, ORIGIN, straightStep, toDisc } from '../src/hyp.js';
import { bandMotion, chartGeom, project, uhpBorelMotion } from '../src/chart.js';
import { makeModel, parseSignature, pan, settle, shift } from '../src/model.js';
import { pick } from '../tools/lib/devices.mjs';

function harness(frame) {
  const alerts = [];
  let t = 0;
  const meter = createPanDrift({ frame, now: () => t, emit: (kind, e) => alerts.push({ kind, ...e }) });
  function step(m, disc, from, to, move, { source = 'wheel', dt = 16, accepted = true, exclude = false } = {}) {
    t += dt;
    const sample = meter.begin(m, disc, source);
    if (disc.chart === 'uhp') sample.halfPlane = true;
    if (disc.chart === 'band') sample.band = true;
    if (exclude) sample.excluded = true;
    move();
    meter.finish(sample, m, disc, from, to, accepted);
  }
  return { alerts, meter, step };
}

function hyper(chart, device, zoom = 1) {
  const { width, height } = pick(device)[0].viewport;
  const g = chartGeom(chart, width, height, 0.4, zoom);
  return { kind: 'H', chart, hypGeom: () => g, toScreen: p => project(g, p) };
}

test('a measured pan alert stays discoverable through two saves with no retained event or skip', () => {
  const pan = { v: 1, samples: 3, wheelSamples: 1, skipped: 2, flagged: 1, maxErrorPx: 9, maxDxPx: -9, maxDyPx: 0 };
  const save = row => JSON.parse(JSON.stringify(compactReportForStorage(row)));
  const check = (diagnostics, listed, anomalies = []) => {
    const input = { frames: 12, skips: 0, pops: 0, anomalies, diagnostics };
    const stored = save(save(input));
    for (const row of [input, stored]) {
      const summary = summarizeSkipReports([row]);
      assert.equal(summary.byView.length, Number(listed));
      assert.equal(summary.totalSkips, 0);
      assert.equal(summary.totalDragCadenceJerks, 0);
    }
    return stored;
  };
  for (const visiblePanes of [undefined, 'pattern', 'both', 'surface', 'covered', 'mixed', 'unknown', null, 'bad']) {
    const shown = visiblePanes === undefined || visiblePanes === 'pattern' || visiblePanes === 'both';
    const stored = check({ visiblePanes, panDrift: pan }, shown);
    assert.deepEqual(stored.panDrift, pan);
    check({ visiblePanes }, shown, [{ kind: 'pan-drift', source: 'drag' }]);
  }
  for (const delta of [{ v: 2 }, { samples: 0 }, { samples: 0.5 }, { flagged: 0 }, { flagged: -1 },
    { flagged: undefined }, { flagged: '1' }, { flagged: 4 }, { flagged: 0.5 }]) {
    check({ panDrift: { ...pan, ...delta } }, false);
  }
});

test('real compact hyperbolic steps survive root changes, camera rebases and reversed curves at multiple scales', () => {
  for (const [chart, device, zoom] of [['disc', 'laptop', 1.3], ['klein', 'ipad-chrome', 2], ['uhp', 'pixel-10', 1]]) {
    const m = makeModel(parseSignature('*732'));
    const d = hyper(chart, device, zoom);
    const { meter, alerts, step } = harness();
    let mid = ORIGIN;
    for (let i = 0; i < 200; i++) {
      const from = chart === 'uhp' ? [0, 1] : [0.1, -0.02];
      const to = chart === 'uhp' ? [0.18, 1.14] : [0.18, 0.035 * Math.sin(i / 3)];
      const s = chart === 'uhp' ? uhpBorelMotion(0.4, from, to) :
        straightStep(mid, fromDisc(...from), fromDisc(...to));
      if (s.mid) mid = s.mid;
      step(m, d, from, to, () => shift(m, s.S), { source: i < 80 ? 'wheel' : 'drag' });
      settle(m);
    }
    assert.ok(m.geo.camEpoch > 0, chart);
    assert.deepEqual(meter.snapshot(), { v: 1, samples: 200, wheelSamples: 80, skipped: 0,
      flagged: 0, maxErrorPx: 0, maxDxPx: 0, maxDyPx: 0 });
    assert.equal(alerts.length, 0);
  }
});

// His 642 on the band, Wed 23 Dec 2026, 17:42 (episode 40106 on the iPad): the meter told of a drift of up to 50 px in a
// drag that held to a millionth of one. It read the band's places as Poincaré's disc has them.
test('an exact slide on the band is told as one, level and upright, over the whole picture and at every zoom; a real miss is still seen', () => {
  let upright = 0;
  for (const device of ['ipad-chrome', 'laptop', 'pixel-10', 'pixel-9']) for (const zoom of [1, 3, 12]) {
    const m = makeModel(parseSignature('642')), d = hyper('band', device, zoom), g = d.hypGeom();
    const { meter, alerts, step } = harness();
    if (g.upright) upright++;
    const at = (x, y) => (g.upright ? [(g.cy - y) / g.S, (g.cx - x) / g.S] : [(x - g.cx) / g.S, (g.cy - y) / g.S]);
    let depth = 0, slid = 0;
    for (let i = 0; i < 240; i++) {
      const [x, y] = [g.W * (0.5 + 0.4 * Math.sin(i / 7)), g.H * (0.5 + 0.35 * Math.cos(i / 11))], from = at(x, y), to = at(x + 9 * Math.cos(i / 5), y + 24 * Math.sin(i / 9));
      const s = bandMotion(depth, from, to);
      if (!s) continue;
      step(m, d, from, to, () => shift(m, s.S), { source: 'drag' });
      depth = s.depth;
      settle(m);
      slid++;
    }
    const told = meter.snapshot(), where = `${device} at zoom ${zoom}${g.upright ? ', upright' : ''}`;
    assert.ok(slid > 200 && told.samples > 0.5 * slid, `${where}: ${told.samples} of ${slid} slides were looked at`);
    assert.ok(told.maxErrorPx < 0.01 && !alerts.length, `${where}: an exact slide is told ${told.maxErrorPx} px off`);
    // (the hand goes on 12 px and the picture stays)
    const mid = at(g.W / 2, g.H / 2), on = at(g.W / 2 + 12, g.H / 2);
    step(m, d, mid, on, () => {}, { source: 'drag' });
    assert.ok(Math.abs(meter.snapshot().maxErrorPx - 12) < 0.02, `${where}: a miss of 12 px is told as ${meter.snapshot().maxErrorPx}`);
    assert.equal(alerts.length, 1, where);
  }
  assert.equal(upright, 6, 'both phones hold the strip upright');
});

test('a dropped model update is visible even when the tile cache advances, and vice versa', () => {
  const m = makeModel(parseSignature('*732')), d = hyper('disc', 'laptop');
  const { meter, alerts, step } = harness();
  shift(m, I3);
  const from = [0, 0], to = [0.2, 0], S = straightStep(ORIGIN, ORIGIN, fromDisc(...to)).S;
  step(m, d, from, to, () => { shift(m, S); m.geo.cam = I3; });
  assert.equal(meter.snapshot().maxErrorPx, 0, 'a stationary cache alone is harmless');
  const view = m.st.view;
  Object.defineProperty(m.st, 'view', { get: () => view, set() {} });
  step(m, d, from, to, () => shift(m, S));
  assert.notDeepEqual(m.geo.cam, I3);
  assert.equal(alerts.length, 1);
  assert.ok(meter.snapshot().maxDxPx < -10);
});

test('slow substeps from one animation tick cannot confirm a small drift', () => {
  const m = makeModel(parseSignature('*732')), d = hyper('disc', 'laptop');
  let tick = 0;
  const { alerts, step } = harness(() => tick);
  const miss = () => step(m, d, [0,0], [3 / d.hypGeom().Rpx, 0], () => {});
  miss(); miss();
  assert.equal(alerts.length, 0);
  tick++; miss();
  assert.equal(alerts.length, 1);
});

test('a busy episode retains both pan sources, with separate cooldowns', () => {
  const m = makeModel(parseSignature('*732')), d = hyper('disc', 'laptop');
  const { alerts, step } = harness();
  for (const source of ['drag', 'drag', 'wheel', 'wheel']) {
    step(m, d, [0,0], [0.2, 0], () => {}, { source });
  }
  assert.equal(alerts.length, 2);
  const busy = Array.from({ length: 22 }, (_, i) => ({ kind: 'blank-screen', t: i }));
  const samples = formatAnomaliesBatch([...busy, ...alerts], 0, 0);
  assert.equal(samples.length, 16);
  assert.deepEqual(samples.filter(a => a.kind === 'pan-drift').map(a => a.source), ['drag', 'wheel']);
});

test('signed projected errors produce evidence independently of skips and frame cadence', () => {
  const m = makeModel(parseSignature('*732')), d = hyper('disc', 'laptop');
  const { meter, alerts, step } = harness();
  const R = d.hypGeom().Rpx;
  const to = toDisc([0, 0, 1]);
  const bad = (dx, dy, opts) => step(m, d, [0, 0], to, () => {
    const s = straightStep(ORIGIN, ORIGIN, fromDisc(dx / R, -dy / R));
    shift(m, s.S);
  }, opts);
  bad(-3, 1);
  bad(-3, 1, { dt: 0 });
  assert.equal(alerts.length, 0, 'substeps within a frame');
  bad(-3, 1, { dt: 200 });
  assert.equal(alerts.length, 0, 'a break ends the previous streak');
  bad(-3, 1);
  assert.equal(alerts[0].kind, 'pan-drift');
  assert.equal(alerts[0].source, 'wheel');
  assert.equal(alerts[0].samples, 2);
  assert.equal(alerts[0].driftPx, 3.16);
  assert.equal(alerts[0].dyPx, 1);
  bad(6, -8, { source: 'drag' });
  assert.equal(alerts[1].source, 'drag');
  assert.deepEqual(meter.snapshot(), { v: 1, samples: 5, wheelSamples: 4, skipped: 0,
    flagged: 2, maxErrorPx: 10, maxDxPx: 6, maxDyPx: -8 });
  meter.reset();
  assert.equal(meter.snapshot(), null);
});

test('constrained moves, missing projections, reset epochs, hidden sides and a new episode cannot establish drift', () => {
  const m = makeModel(parseSignature('*732')), d = hyper('klein', 'laptop');
  const { meter, alerts, step } = harness();
  const miss = (change, opt) => step(m, d, [0, 0], [0.2, 0.1], change, opt);
  miss(() => {}, { accepted: false });
  miss(() => {}, { exclude: true });
  miss(() => { m.geo.camEpoch = 8; m.geo.cam = I3; m.geo.camPrev = null; });
  miss(() => { d.chart = 'uhp'; });
  miss(() => { d.toScreen = () => null; });
  assert.deepEqual(meter.snapshot(), { v: 1, samples: 0, wheelSamples: 0, skipped: 5, flagged: 0 });
  miss(() => meter.reset());
  assert.equal(meter.snapshot(), null);
  assert.deepEqual(alerts, []);
});

test('a flat translation and a spherical rotation track the grabbed point and skip constrained projections', () => {
  const { meter, alerts, step } = harness();
  for (const kind of ['E', 'S']) {
    const m = { kind, st: { view: I3.slice() } };
    const disc = { kind, euclidChart: 'plane', sphereChart: 'globe', toScreen: p => [200 * p[0], -200 * p[1]] };
    const from = [0, 0], to = [0.2, 0.1];
    step(m, disc, from, to, () => pan(m, from, to));
    assert.equal(meter.snapshot().maxErrorPx, 0);
    step(m, disc, from, to, () => pan(m, to, from));
    disc.euclidChart = 'riemann';
    disc.sphereChart = 'peirce';
    step(m, disc, from, to, () => {});
    meter.reset();
  }
  assert.equal(alerts.length, 2);
});

test('at the wall of what Unfold has laid open the hand goes on and the picture stays, and that is no drift; short of it a miss is still one', () => {
  // (disc.js, wall: how far a hand may still take it, px, where a hand is on the open tile. A stroke that ended at the wall was told as a drift, one of three px or of forty)
  const m = makeModel(parseSignature('3333')), disc = hyper('disc', 'laptop'), from = [0, 0], to = [0.05, 0.02];
  const miss = (wall) => { const { alerts, meter, step } = harness(); disc.wall = wall; for (let k = 0; k < 6; k++) step(m, disc, from, to, () => {}, { source: 'drag' }); return [alerts.length, meter.snapshot().samples]; };
  assert.deepEqual(miss({ room: 0 }), [0, 0]); assert.deepEqual(miss({ room: 0.4 }), [0, 0]);
  for (const wall of [undefined, null, { room: 60 }]) { const [told, samples] = miss(wall); assert.ok(told > 0 && samples === 6, `${JSON.stringify(wall)}: ${told} told of ${samples}`); }
});
