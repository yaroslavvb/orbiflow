import { test } from 'node:test';
import assert from 'node:assert/strict';
import { poleRegion, poleContrast, createRiemannPoleMeter } from '../src/riemann-pole-meter.js';
import { readRiemannPole, recordedRiemannPole, riemannPoleGap } from '../src/riemann-pole.js';
import { createSkipLogger, summarizeSkipReports } from '../src/skip-log.js';
import { compactReportForStorage } from '../src/skip-log-format.js';
import { recordingResult } from '../tools/repro-episode.mjs';

const g = { chart: 'riemann', subtype: 'wallpaper', W: 400, H: 400, cx: 200, cy: 200,
  Rpx: 200, riemannView: [1,0,0, 0,-1,0, 0,0,-1] };
const value = { v: 1, probes: 3, holes: 2, radius: 10, inner: 1, outer: 230 };
const view = { sig: '**', kind: 'E', print: 'jets', chart: 'riemann', mode: 'pan' };

function crop(hole, blank = false) {
  const pixels = new Uint8ClampedArray(4096);
  for (let i = 0; i < 1024; i++) {
    const d = Math.hypot(i % 32 - 15.5, (i >> 5) - 15.5);
    const v = (hole && d < 6) || blank ? 0 : (i % 2) * 210;
    pixels.set([v, 0, 0, 255], i * 4);
  }
  return pixels;
}

test('center infinity only on visible wallpaper, including a zoom with a cropped reference ring', () => {
  assert.deepEqual(poleRegion(g), { x: 200, y: 200, radius: 10, W: 400, H: 400 });
  for (const patch of [{ chart:'proj' }, { subtype:'rosette' }, { subtype:'frieze' },
    { riemannView:[1,0,0, 0,1,0, 0,0,1] }, { Rpx:30 }, { cx:450 }]) {
    assert.equal(poleRegion({ ...g, ...patch }), null);
  }
  const r = poleRegion({ ...g, cx: 2, cy: 395 });
  assert.equal(r.radius, 10);
  assert.equal(poleContrast(crop(true), r).hole, true);
  const averaged = crop(false);
  for (let i = 0; i < 1024; i++) {
    if (Math.hypot(i % 32 - 15.5, (i >> 5) - 15.5) < 6) averaged[i * 4] = 105;
  }
  assert.deepEqual(poleContrast(averaged), { inner: 0, outer: 210, hole: false });
  const sparse = crop(true, true);
  sparse[4 * (16 * 32 + 29)] = 200;
  assert.deepEqual(poleContrast(sparse), { inner: 0, outer: 200, hole: false });
  assert.equal(poleContrast(crop(false)).hole, false);
  assert.equal(poleContrast(crop(true, true)).hole, false);
  assert.equal(poleContrast(new Uint8Array(4096)), null);
});

test('two separate flat centers or one known finite patch qualify, late pixels cannot enter a later visit', () => {
  const meter = createRiemannPoleMeter(), sent = [];
  const frame = (t, limited) => meter.frame({ t, geom: () => g, limited,
    canvas: { width: 400, height: 400, parentElement: { querySelector: () => null } },
    looker: { look(paint, receive) { sent.push(receive); } } });
  frame(0); frame(150); frame(540); frame(1020);
  assert.equal(sent.length, 2);
  sent[0](crop(true));
  assert.equal(riemannPoleGap(meter.snapshot()), false);
  sent[1](crop(true));
  assert.ok(riemannPoleGap(meter.snapshot()));
  frame(1600);
  meter.reset();
  sent[2](crop(true));
  assert.equal(meter.snapshot(), null);
  frame(1610, true);
  sent[3](crop(false));
  assert.equal(meter.snapshot().finite, 1);
  assert.ok(riemannPoleGap(meter.snapshot()));
});

// His note of Tue 22 Dec 2026, 12:10, the Quotient of ∗632: "there's a big hole in there". The page had looked six times in the
// minute he spoke of (radius 20, inner 0, outer 12) and counted none, for the hole was wider than all that it looked at.
test('a hole wider than the look is found by a wider one, and an even haze round infinity is none', () => {
  const R = 410, G = { ...g, W: 1200, H: 900, cx: 600, cy: 450, Rpx: R };
  const look = (picture) => {
    const meter = createRiemannPoleMeter(), radii = [];
    for (let i = 0; i < 6; i++) meter.frame({ t: 600 * i, geom: () => G, canvas: { width: 1200, height: 900, parentElement: { querySelector: () => null } }, looker: { look(paint, receive) {
      const px = new Uint8ClampedArray(4096);
      paint({ clearRect() {}, drawImage(src, x, y, w) {
        radii.push(w / 8);
        for (let j = 0; j < 1024; j++) px.set([...picture(x + (j % 32 + 0.5) * w / 32, y + ((j >> 5) + 0.5) * w / 32), 255], 4 * j);
      } });
      receive(px);
    } } });
    return { ...meter.snapshot(), radii };
  };
  const at = (x, y) => Math.hypot(x - 600, y - 450);
  // (light and deep pieces on the dark ground, on the light one; and figures with much paper between them)
  const pieces = (x, y) => ((Math.floor(x / 9) + Math.floor(y / 9)) % 2 ? [70, 135, 190] : [35, 85, 125]);
  const pale = (x, y) => ((Math.floor(x / 9) + Math.floor(y / 9)) % 2 ? [150, 200, 235] : [90, 150, 200]);
  const figures = (x, y) => ((x + 4000) % 47 < 13 && (y + 4000) % 47 < 13 ? [200, 90, 40] : [2, 3, 3]);
  for (const [name, print, paper] of [['dark', pieces, [2, 3, 3]], ['light', pale, [250, 251, 250]], ['figures', figures, [2, 3, 3]]]) {
    for (const reach of [0.27, 0.45]) {
      const seen = look((x, y) => (at(x, y) < reach * R ? paper : print(x, y)));
      assert.ok(seen.holes >= 2 && riemannPoleGap(seen), `${name}: a hole of ${reach} of the ball: ${JSON.stringify(seen)}`);
      assert.deepEqual(readRiemannPole(seen).radius > 20, true);
    }
  }
  // the same prints with their own mean there, from where they can no longer be told apart. (Of the figures' light a
  // fourteenth is left in it: dark, and still more than the stored values round it come to; and thin lines on a light paper
  // have a mean lighter than those. `near`: from close by infinity)
  for (const [name, print, mean] of [['dark', pieces, [55, 113, 161]], ['light', pale, [124, 177, 218]], ['figures', figures, [54, 22, 9]], ['few figures', (x, y) => ((x + 4000) % 47 < 7 && (y + 4000) % 47 < 7 ? [200, 90, 40] : [2, 3, 3]), [27, 11, 6]], ['lines on paper', (x) => ((x + 4000) % 41 < 4 ? [120, 130, 140] : [250, 251, 250]), [240, 242, 242]]]) for (const near of [0.27, 0.06]) {
    const seen = look((x, y) => (at(x, y) < near * R ? mean : print(x, y)));
    assert.equal(seen.holes, 0, `${name} from ${near}: ${JSON.stringify(seen)}`);
    assert.ok(seen.probes >= 2);
  }
});

test('validate actual visible Pattern readings, keep unknown distinct from a clean observation and replay', () => {
  const full = { ...view, frames: 0, diagnostics: { visiblePanes: 'both', riemannPole: value } };
  assert.deepEqual(recordedRiemannPole(full), value);
  for (const patch of [{v:0}, {probes:0}, {holes:4}, {outer:256}, {inner:-1}, {radius:2}, {finite:0}, {finite:4}]) {
    assert.equal(readRiemannPole({ ...value, ...patch }), null);
  }
  assert.equal(recordedRiemannPole({ ...view, frames:0, riemannPole:{...value, finite:1}, visiblePanes:'pattern' }), null);
  for (const patch of [{chart:'ring'}, {frames:null}, {diagnostics:{visiblePanes:'surface', riemannPole:value}}]) {
    assert.equal(recordedRiemannPole({...full,...patch}), null);
  }
  const replay = { frames: 0, riemannPole: value };
  const output = recordingResult(view, { original: replay, replay });
  assert.equal(output.original.riemannPole, undefined);
  assert.deepEqual(output.replay.riemannPole, value);
});

test('leaving a still guest-free pattern preserves coverage in both history formats and clears the next view', () => {
  let current = view, reading;
  const log = createSkipLogger({ getView: () => current, getVisiblePanes: () => 'pattern',
    storage: null, attachLifecycle:false, search:'?skiplog=off', getSync:() => ({ frames:0, skips:0 }),
    riemannPole: { snapshot: () => reading, reset: () => { reading = null; } } });
  try {
    log.onViewChange('init');
    reading = value;
    current = { ...view, chart:'plane' };
    log.onViewChange('chart');
    const ep = log.list().at(-1);
    assert.equal(reading, null);
    for (const r of [ep, compactReportForStorage(compactReportForStorage(ep))]) {
      assert.deepEqual(recordedRiemannPole(r), value);
      assert.equal(summarizeSkipReports([r]).byView.length, 1);
    }
    assert.equal(log.flush('marker').diagnostics.riemannPole, undefined);
  } finally { log.close(); }
});
