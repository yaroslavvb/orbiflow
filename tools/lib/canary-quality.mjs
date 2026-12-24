// Run with page.evaluate(qualityProbe, changed) after the other readings on a
// warmed ownScreen page. This checks the pixel probe through the local episode.
// It resets fidelity, including the ghost count, and leaves the painter alone.
export function qualityProbe(changed) {
  const { fidelity, skipLog } = window.orbiflow;
  if (!window.__screen || skipLog.getEndpoint() !== '') {
    throw new Error('The quality probe requires a controlled screen with telemetry transport off');
  }

  // The sharp and coarse Voronoi grids from test/fidelity.test.js. In the
  // control the same resolution change is announced but the pixels stay sharp.
  const side = 32, sharp = new Uint8Array(side * side * 4), coarse = new Uint8Array(sharp.length);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const i = 4 * (y * side + x);
      const edge = Math.min(x % 8, 8 - x % 8, y % 8, 8 - y % 8);
      sharp.fill(edge === 0 ? 25 : 235, i, i + 3);
      coarse.fill(edge <= 2 ? 70 + edge * 55 : 235, i, i + 3);
      sharp[i + 3] = coarse[i + 3] = 255;
    }
  }

  // End the warmup and clear the previous pop's cooldown. A fresh source
  // keeps the first sample from being compared with the last painted frame.
  // A picture that moves is judged with the ones beside it (src/fidelity.js):
  // two pictures before the switch, the switch, and three after it.
  skipLog.flush('marker');
  fidelity.reset();
  const before = fidelity.get(), t = performance.now(), P = 1000 / 60;
  const meta = { source: 'canary-' + before.generation, renderPath: 'domain-gl', moving: true };
  for (let k = 0; k < 6; k++) {
    if (k === 2) fidelity.noteTransition('lod-switch', { fromReduced: false, toReduced: true, fromScale: 1, toScale: 0.72 });
    fidelity.sampleCanvasPixels(changed && k >= 2 ? coarse : sharp, side, side, {
      ...meta, t: t - (5 - k) * P, ...(k < 2 ? { drsScale: 1, ppt: 1 } : { drsScale: 0.72, ppt: 1.39 }), lodChanged: k === 2,
    });
  }

  const after = fidelity.get(), episode = skipLog.flush('marker');
  const readbacks = after.readbacks - before.readbacks, pops = after.pops - before.pops;
  const reported = episode?.pops ?? null, events = episode?.popEvents ?? [];
  const switches = events.filter((event) => event.kind === 'lod-switch').length;
  const expected = changed ? 1 : 0;
  const ok = readbacks === 6 && pops === expected && reported === expected
    && events.length === expected && switches === expected;
  return { ok, pops, reported, switches, readbacks };
}
