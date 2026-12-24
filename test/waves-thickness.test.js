// A stationary camera with expanding Ripples sampled several frames apart.
// The same changes must remain detectable when consecutive frames jump,
// at a known transition, and when the two measurements show a real loss.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFidelityTracker } from '../src/fidelity.js';
import { formatPopAndNearMissBatch } from '../src/skip-log-format.js';

function grid(dark, lit, value) {
  const pixels = new Uint8Array(32 * 32 * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    // Spread the rings' tones across the probe rather than changing one edge.
    const k = (i / 4 * 613) % 1024;
    pixels.fill(k < dark ? 13 : k < dark + lit ? value : 23, i, i + 3);
    pixels[i + 3] = 255;
  }
  return pixels;
}

function measure(before, after, options = {}, gap = 183) {
  const meter = createFidelityTracker({ nowFn: () => 5000 });
  for (const [i, pixels] of [before, before, after].entries()) {
    meter.sampleCanvasPixels(pixels, 32, 32, {
      source: 'waves', renderPath: 'waves-gl', moving: true, t: 1000 + i * gap,
      ...(options.restSnap ? { picture: i + 1 } : {}),      // (the picture that rests, and the one before it)
      ...options,
    });
  }
  return meter.get();
}

test('Ripples retain uncertain thickness readings without reporting a pop', () => {
  // At the 15th percentile the background estimate steps between two tones.
  // At the foreground boundary a gentle fade changes many pixel weights at once.
  for (const [a, b, reason] of [
    [grid(160, 125, 115), grid(148, 125, 115), 'waves-background-shift'],
    [grid(0, 350, 64), grid(0, 350, 56), 'waves-coverage-only'],
  ]) {
    const s = measure(a, b);
    assert.equal(s.pops, 0);
    const batch = formatPopAndNearMissBatch(s.events, s.nearMisses, 0, s, 30, 1000, 1000);
    const near = batch.nearMissPops.find(e => e.kind === 'thickness-pop' && e.suppressed);
    assert.equal(near?.reason, reason);
    assert.ok(near.score >= near.thresh && Number.isFinite(near.dFg) && Number.isFinite(near.dInk));
    for (const control of [measure(a, b, {}, 16), measure(a, b, { restSnap: true }),
      measure(a, b, { stepPx: 8 }, 16), measure(a, b, { source: 'chain' })]) {
      assert.ok(control.events.some(e => e.kind === 'thickness-pop'));
    }
  }
});

test('when contrast and coverage change together a Ripples pop still counts', () => {
  const thick = grid(0, 220, 90), thin = grid(0, 105, 90);
  for (const s of [measure(thick, thin), measure(thin, thick)]) {
    assert.ok(s.events.some(e => e.kind === 'thickness-pop'));
  }
});
