// Unit tests for tools/webkit-fps-gate.mjs pure quantization, min1sFps, floor verdict, and case matrix logic (n-1212-195231).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_FLOORS,
  LAPTOP_WEBKIT_CASES,
  frameSlotMs,
  computeMin1sFps,
  summarizeFrameWork,
  evaluateGateCase,
  evaluateGateReport,
  selectGateCases,
  parseGateArgs,
} from '../tools/webkit-fps-gate.mjs';

test('frameSlotMs quantizes frame work durations onto 60 Hz display beats', () => {
  const beat = 1000 / 60;
  assert.ok(Math.abs(frameSlotMs(0) - beat) < 1e-9);
  assert.ok(Math.abs(frameSlotMs(5.2) - beat) < 1e-9);
  assert.ok(Math.abs(frameSlotMs(beat) - beat) < 1e-9);
  assert.ok(Math.abs(frameSlotMs(19.5) - 2 * beat) < 1e-9, '19.5 ms misses 1 vsync -> 33.33 ms (30 fps)');
  assert.ok(Math.abs(frameSlotMs(45.2) - 3 * beat) < 1e-9, '45.2 ms misses 2 vsyncs -> 50.00 ms (20 fps)');
});

test('summarizeFrameWork and evaluateGateReport distinguish 60 fps pass from c0b1dc2 26.6 fps and marks=1 30 fps regressions', () => {
  // Smooth 60 fps run (all frames <= 10 ms)
  const smooth = summarizeFrameWork({
    cpuMs: Array(90).fill(4.5),
    gpuMs: Array(90).fill(2.1),
    c2dMs: Array(90).fill(0.1),
  });
  assert.equal(smooth.fps, 60);
  assert.equal(smooth.min1sFps, 60);
  assert.equal(smooth.skips, 0);
  assert.equal(smooth.p50Ms, 6.7);
  assert.equal(evaluateGateCase({ id: 'smooth', print: 'scrolls', moved: true, said: [], ...smooth }).pass, true);

  // Unfixed marks=1 30 fps stall (~20 ms/frame -> 2 beats/frame)
  const marks1 = summarizeFrameWork({
    cpuMs: Array(90).fill(17.5),
    gpuMs: Array(90).fill(2.5),
    c2dMs: Array(90).fill(0.2),
  });
  assert.equal(marks1.fps, 30);
  assert.equal(marks1.min1sFps, 30);
  assert.equal(marks1.skips, 90);
  const vMarks1 = evaluateGateCase({ id: 's532-scrolls-marks1-wheel', print: 'scrolls', moved: true, said: [], ...marks1 });
  assert.equal(vMarks1.pass, false);
  assert.ok(vMarks1.reasons.some((r) => /fps 30\.0 < floor/.test(r)));
  assert.ok(vMarks1.reasons.some((r) => /min1sFps 30\.0 < floor/.test(r)));
  assert.ok(vMarks1.reasons.some((r) => /p95 .* > budget/.test(r)));

  // Historical c0b1dc2 26.6 fps stall (~45 ms/frame -> 3 beats/frame)
  const hist = summarizeFrameWork({
    cpuMs: Array(90).fill(42.5),
    gpuMs: Array(90).fill(4.0),
    c2dMs: Array(90).fill(0.1),
  });
  assert.equal(hist.fps, 20);
  assert.equal(hist.min1sFps, 20);

  // A transient 1-second dip inside a 3-second run keeps overall fps > 55? No: 1s at 30fps + 2s at 60fps -> min1sFps catches it!
  const dipDts = [
    ...Array(60).fill(1000 / 60),
    ...Array(30).fill(2000 / 60),
    ...Array(60).fill(1000 / 60),
  ];
  const min1s = computeMin1sFps(dipDts);
  assert.ok(min1s <= 31.5 && min1s >= 29.5, `1-second dip to 30 fps is caught by min1sFps (${min1s.toFixed(1)})`);

  // Frozen view or logged console error fails even at 60 fps
  assert.equal(evaluateGateCase({ id: 'frozen', print: 'scrolls', moved: false, said: [], ...smooth }).pass, false);
  assert.equal(evaluateGateCase({ id: 'err', print: 'scrolls', moved: true, said: ['error: boom'], ...smooth }).pass, false);

  // Aggregated report
  const repPass = evaluateGateReport([{ id: 'a', print: 'scrolls', moved: true, said: [], ...smooth }]);
  assert.equal(repPass.ok, true);
  assert.equal(repPass.worstFps, 60);
  const repFail = evaluateGateReport([
    { id: 'a', print: 'scrolls', moved: true, said: [], ...smooth },
    { id: 'b', print: 'clocks', moved: true, said: [], ...marks1 },
  ]);
  assert.equal(repFail.ok, false);
  assert.equal(repFail.failed, 1);
  assert.equal(repFail.worstMin1sFps, 30);
});

test('LAPTOP_WEBKIT_CASES sweeps all 10 menu prints and supports --only filtering and CLI parsing', () => {
  const prints = new Set(LAPTOP_WEBKIT_CASES.map((c) => c.print));
  for (const p of ['scrolls', 'clocks', 'jets', 'fields', 'chain', 'drops', 'pebbles', 'waves', 'weave', 'draw']) {
    assert.ok(prints.has(p), `laptop WebKit gate covers print "${p}"`);
  }
  assert.ok(LAPTOP_WEBKIT_CASES.some((c) => c.id === 's532-scrolls-marks0-wheel' && c.hash.includes('k=*532')));
  assert.ok(LAPTOP_WEBKIT_CASES.some((c) => c.id === 's532-scrolls-marks1-wheel' && c.hash.includes('marks=1')));
  assert.ok(LAPTOP_WEBKIT_CASES.some((c) => c.id === '532-scrolls-marks1-drag' && c.hash.includes('k=532')));
  assert.ok(LAPTOP_WEBKIT_CASES.some((c) => c.id === 's532-clocks-marks1-wheel' && c.print === 'clocks'));

  assert.equal(selectGateCases(['clocks']).length, 1);
  assert.ok(selectGateCases(['scrolls']).length >= 4);
  assert.equal(selectGateCases(null).length, LAPTOP_WEBKIT_CASES.length);

  const parsed = parseGateArgs(['--build', '--only', 'scrolls,clocks', '--frames', '60', '--min-fps', '58', '--min-1s-fps', '52', '--max-p95', '15', '--json']);
  assert.equal(parsed.build, true);
  assert.deepEqual(parsed.only, ['scrolls', 'clocks']);
  assert.equal(parsed.frames, 60);
  assert.equal(parsed.minFps, 58);
  assert.equal(parsed.min1sFps, 52);
  assert.equal(parsed.maxP95Ms, 15);
  assert.equal(parsed.json, true);
  assert.equal(DEFAULT_FLOORS.minFps, 55);
  assert.equal(DEFAULT_FLOORS.min1sFps, 50);
  assert.throws(() => parseGateArgs(['--bogus']), /unknown argument/);
});
