import test from 'node:test';
import assert from 'node:assert/strict';
import { CLOCK_DOT, CLOCK_WHOLE, SCROLLS, emptyRgbOf, fillRungs, fillShare } from '../src/clocks.js';
import { createClockMesh } from '../src/clocks-mesh-gl.js';

const ground = [19, 19, 23];
const paint = (phase, ink) => ({
  ink, part: fillShare(phase), span: SCROLLS.map(m => fillRungs(phase, m)),
});
const copy = (lod, px, offset = 0) => ({
  lod, px, pts: Float32Array.from(SCROLLS[lod].poly.flatMap(([x, y]) => [offset + x * px, y * px])),
});

function compare(items, classes) {
  const mesh = createClockMesh();
  const blank = () => items.map(() => []);
  const layout = { items, flats: blank(), slid: blank(), dotList: blank() };
  const build = skipCoveredEmpty => mesh.build(layout, classes, true, -1,
    { emptyFirst: true, rimBg: ground, skipCoveredEmpty }).slice();
  return [build(false), build(true)];
}

// Keep the exact Float32 bits of each triangle in draw order. Ignore only
// zero-area triangles, including the repeated vertices between strips.
function triangles(words) {
  const xy = new Float32Array(words.buffer, words.byteOffset, words.length);
  const out = [];
  for (let i = 6; i < words.length; i += 3) {
    const ax = xy[i - 6], ay = xy[i - 5];
    const area = (xy[i - 3] - ax) * (xy[i + 1] - ay) - (xy[i - 2] - ay) * (xy[i] - ax);
    if (area === 0) continue;
    const color = words[i + 2];
    assert.ok(color === words[i - 1] && color === words[i - 4], 'no bridge between strips');
    const shape = [words[i - 6], words[i - 5], words[i - 3], words[i - 2], words[i], words[i + 1]].join(',');
    out.push({ shape, color });
  }
  return out;
}

test('only triangles with an identical opaque fill disappear under the two moving fronts', () => {
  // Two colours half a period apart, as in the time-offset Clocks view.
  const classes = [paint(0.213, [1, 0, 0]), paint(0.713, [0, 1, 0])];
  // (the empty part of each is its own colour, thin on the ground)
  const thin = new Set(classes.map(({ ink }) => { const [r, g, b] = emptyRgbOf(ink, ground, true).map(x => Math.round(255 * x)); return (r | (g << 8) | (b << 16) | (255 << 24)) >>> 0; }));
  for (const [lod, m] of SCROLLS.entries()) {
    for (const px of [CLOCK_WHOLE, 6000]) {
      const last = m.rl.length - 1;
      const items = [[copy(lod, px)], [{ ...copy(lod, px, 3 * px), runs: [0, last] }]];
      const [full, trimmed] = compare(items, classes);
      const label = `lod ${lod}, reach ${px}`;
      assert.ok(trimmed.length < full.length, label);
      const all = triangles(full);
      const opaque = new Set(all.filter(t => t.color === 0xff0000ff || t.color === 0xff00ff00).map(t => t.shape));
      // The fractional rung has different geometry on the two passes.
      // Removing even one uncovered triangle there would leave a hole.
      const expected = all.filter(t => !thin.has(t.color) || !opaque.has(t.shape));
      assert.deepEqual(triangles(trimmed), expected, label);
    }
  }
});

test('a clock barely starting or finishing still needs the entire empty band', () => {
  for (const phase of [0, 0.00001, 0.99999]) {
    const items = SCROLLS.map((_, lod) => copy(lod, 24, 60 * lod));
    const [full, trimmed] = compare([items], [paint(phase, [1, 0, 0])]);
    assert.deepEqual(trimmed, full, `phase ${phase}`);
  }
});

test('partial fills preserve all underlying geometry on fading, clipped and globe copies', () => {
  const lod = 2, m = SCROLLS[lod], whole = copy(lod, 20);
  const back = new Uint8Array(m.n);
  back[m.tip] = 1;
  const items = [
    copy(lod, (CLOCK_DOT + CLOCK_WHOLE) / 2),
    { ...whole, runs: [0, 5, 9, m.rl.length - 1] },
    { ...whole, back },
    { ...whole, limb: { cx: 0, cy: 0, R: 24 } },
    { lod, px: 20, cells: [0, 0, 2, 0, 2, 2, 0, 2, 0, m.rl.length - 1, 0, 0] },
  ];
  for (const phase of [0.213, 0.713]) {
    const [full, trimmed] = compare([items], [paint(phase, [1, 0, 0])]);
    assert.deepEqual(trimmed, full, `phase ${phase}`);
  }
});
