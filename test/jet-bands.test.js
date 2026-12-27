import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { measureJetBands, measureJetRibs, measureInkSides, measureSideWobble, measureNozzleSide, lightSteps } from '../tools/lib/jet-bands.mjs';

import { measureBandSample, bandBytes, ribLength, ribTrain, ribsFlagged, readRibs, RIB, RIB_PROFILES, SCENE_BANDS_GLSL } from '../src/jet-bands.js';
import { createJetMotion, PICTURE_COUNT, PICTURE_BYTES } from '../src/jet-motion.js';
import { hasVisualWarning } from '../src/skip-log-history.js';
import { readBands } from '../tools/jerk-daily/lib/bands.mjs';

// Three curved ridges about 40 pixels apart and a stronger boundary,
// on the scale observed in the zoomed Jets screenshot.
function swatch({ channel = 1, bands = 3, invert = false, transpose = false, sigma = 6, edge = 155, jitter = 0, drift = false } = {}) {
  const width = transpose ? 256 : 128, height = transpose ? 128 : 256;
  const rgba = new Uint8ClampedArray(4 * width * height);
  const bell = (x, radius) => Math.exp(-0.5 * (x / radius) ** 2);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 256; x++) {
    const z = x - Math.round(7 * Math.sin(y / 35));
    let value = 35 + edge * bell(z - 201, 7);
    for (let k = 0; k < bands; k++) {
      const offset = drift && ((y >> 3) & 1) ? 16 : 0;
      value += (16 + 5 * k) * bell(z - 40 - 44 * k - offset, sigma);
    }
    value += jitter * Math.cos(1.9 * x + 2.5 * y);
    const at = 4 * (transpose ? y * width + x : x * width + y);
    rgba[at + channel] = invert ? 255 - value : value;
    rgba[at + 3] = 255;
  }
  return { width, height, rgba };
}

test('tracks smooth parallel contours in either direction and any RGB channel', () => {
  for (const transpose of [false, true]) for (const invert of [false, true]) for (const channel of [0, 1, 2]) {
    const m = measureJetBands(swatch({ transpose, invert, channel, jitter: 2 }));
    assert.equal(m.profiles, 48);
    assert.equal(m.matched, 16);
    assert.equal(m.longestSpanPx, 120);
    assert.equal(m.longest.axis, transpose ? 'row' : 'column');
    assert.equal(m.longest.channel, 'RGB'[channel]);
    assert.equal(m.longest.sign, invert ? -1 : 1);
    assert.ok(m.longest.contrast > 140);
    for (const [i, v] of m.longest.swings.entries()) assert.ok(Math.abs(v - (26 - 5 * i)) < 4);
  }
});

test('a thin swirl, a smooth main edge, noise and weak stripes without a stronger boundary remain separate', () => {
  for (const opts of [{ sigma: 1 }, { bands: 0 }, { bands: 2 }, { bands: 0, jitter: 6 }, { edge: 26 }]) {
    const m = measureJetBands(swatch(opts));
    assert.equal(m.matched, 0);
    assert.equal(m.longest, null);
  }
});

test('isolated matches that move independently of the main edge do not form a parallel run', () => {
  const m = measureJetBands(swatch({ drift: true }));
  assert.ok(m.matched > 0);
  assert.equal(m.longestSpanPx, 0);
  assert.equal(m.longest, null);
});

test('a ridge present in all three channels counts only once per profile', () => {
  const img = swatch();
  for (let i = 0; i < img.rgba.length; i += 4) img.rgba[i] = img.rgba[i + 2] = img.rgba[i + 1];
  assert.equal(measureJetBands(img).matched, 16);
});

function strips(length, options = {}, include = () => true, diagonal = false) {
  const { rgba } = swatch({ ...options, transpose: true });
  const bytes = new Uint8Array(bandBytes(length));
  for (let i = 0; i < 16; i++) {
    if (!include(i)) continue;
    const src = i * 8 * 256 * 4;
    bytes.set(rgba.subarray(src, src + 256 * 4), (diagonal ? 16 * length + i * ribLength(length) : i * length) * 4);
  }
  return bytes;
}

test('packed RGB profiles keep no coordinates and never join unrelated groups', () => {
  for (const length of [320, 657, 1024]) for (const channel of [0, 1, 2]) for (const invert of [true, false]) {
    const m = measureBandSample(strips(length, { channel, invert, jitter: 2 }));
    assert.deepEqual(m, { profiles: 16, matched: 16, longestSpanPx: 24, ribs: { profiles: 32, ribbed: 0 } });
  }
  assert.deepEqual(measureBandSample(strips(400, {}, i => i === 3 || i === 4)),
    { profiles: 16, matched: 2, longestSpanPx: 0, ribs: { profiles: 32, ribbed: 0 } });
  // The four strips along the diagonals are read for ribs alone: the same contours there are no wide contour.
  assert.deepEqual(measureBandSample(strips(657, {}, () => true, true)),
    { profiles: 16, matched: 0, longestSpanPx: 0, ribs: { profiles: 32, ribbed: 0 } });
  assert.equal(measureBandSample(strips(657)).matched, 16);
  for (const opts of [{ sigma: 1 }, { edge: 26 }, { bands: 0 }, { bands: 2 }]) {
    assert.equal(measureBandSample(strips(400, opts)).matched, 0);
  }
  // A sample is sixteen profiles of its length and sixteen of three fifths of it, and nothing between two lengths.
  for (const bytes of [0, bandBytes(319), bandBytes(320) - 1, bandBytes(320) + 4, bandBytes(322) - 64, bandBytes(324) - 64, bandBytes(325) - 64, bandBytes(1025)]) {
    assert.equal(measureBandSample(new Uint8Array(bytes)), null, String(bytes));
  }
  for (const length of [320, 321, 322, 323, 324, 657, 1023, 1024]) {
    assert.equal(bandBytes(length), 64 * (length + Math.floor(0.6 * length)));
    assert.equal(bandBytes(length) % 64, 0);
    assert.deepEqual(measureBandSample(new Uint8Array(bandBytes(length))), { profiles: 16, matched: 0, longestSpanPx: 0, ribs: { profiles: 32, ribbed: 0 } });
  }
  // With the nine pictures before it, the longest sample stands in the 2048 rows every WebGL2 offers its textures.
  assert.ok(260 + 9 * 16 + bandBytes(1024) / 64 <= 2048);
});

test('a zoomed Jets burst can see broad contours with zero bright pairs and no automatic alert', () => {
  const events = [];
  for (const solver of ['sphere', 'flat', 'hyperbolic']) {
    const m = createJetMotion({ emit: kind => events.push(kind) });
    let start = 0;
    function send(w, zoom, tail) {
      let pic;
      for (let i = 0; i < PICTURE_COUNT; i++) {
        const t = start + i * 16;
        m.frame(t, solver, true, w, w, true);
        pic = m.picture(t, true, w, w, zoom);
        assert.equal(pic.bandLength, zoom && w >= 320 && i === 8 ? Math.min(1024, w) : 0);
      }
      const offset = PICTURE_COUNT * PICTURE_BYTES;
      const bytes = new Uint8Array(offset + tail.length);
      bytes.set(tail, offset);
      start += 1100;
      return () => pic.receive(bytes);
    }
    send(319, true, strips(320))();
    send(320, false, strips(320))();
    send(1600, true, strips(1024).subarray(1))();
    assert.equal(m.snapshot().bands, undefined);
    send(1600, true, strips(1024))();
    const first = m.snapshot();
    assert.equal(first.fringe.ridges, 0);
    assert.deepEqual(first.bands, { profiles: 16, matched: 16, longestSpanPx: 24 });
    assert.ok(hasVisualWarning({ frames: 9, jetMotion: { bands: first.bands } }));
    send(1600, true, strips(1024, { bands: 0 }))();
    assert.equal(first.bands.profiles, 16);
    assert.deepEqual(m.snapshot().bands, { profiles: 32, matched: 16, longestSpanPx: 24 });
    const stale = send(1600, true, strips(1024));
    m.reset();
    stale();
    assert.equal(m.snapshot()?.bands, undefined);
  }
  assert.deepEqual(events, []);
});

test('only complete groups and possible aligned spans can enter a tracker reading', () => {
  const sample = { profiles: 16, matched: 3, longestSpanPx: 16 };
  assert.deepEqual(readBands({ ...sample, pixels: [255] }), sample);
  for (const invalid of [{ profiles: 0 }, { profiles: 17 }, { profiles: 1e6 + 16 }, { matched: 17 },
    { matched: -1 }, { matched: 2 }, { longestSpanPx: 9 }, { longestSpanPx: 32 }]) {
    assert.equal(readBands({ ...sample, ...invalid }), null);
  }
});

// ---- Ribs: a stream that shows the fluid's steps as a row of spots (his typed note of Sat 19 Dec 2026, 13:07).

const his = JSON.parse(readFileSync(new URL('./fixtures/jet-ribs-2026-12-19.json', import.meta.url), 'utf8'));
const hisRgb = Uint8Array.from(Buffer.from(his.rgb, 'base64'));
/** One channel of one line of his strip, smoothed as the meter smooths a profile. */
function hisLine(line, channel) {
  const at = k => hisRgb[3 * (line * his.length + k) + channel], s = new Float32Array(his.length);
  s[0] = at(0); s[his.length - 1] = at(his.length - 1);
  for (let k = 1; k < his.length - 1; k++) s[k] = (at(k - 1) + at(k) + at(k + 1)) / 3;
  return s;
}
/** The sampler's thirty-two profiles, with these lines of his strip in one of its eight strips and nothing elsewhere.
 * The first four strips are as long as the sample, the four along the diagonals three fifths of it. */
function hisSample(strip, lines = [0, 1, 2, 3], length = 700, bytes = new Uint8Array(bandBytes(length))) {
  const along = strip < 4 ? length : ribLength(length), from = strip < 4 ? strip * 4 * length : 16 * length + (strip - 4) * 4 * along;
  assert.ok(along >= his.length, `a strip of ${along} cannot hold his ${his.length} samples`);
  for (let i = 3; i < bytes.length; i += 4) bytes[i] = 255;
  for (const line of lines) for (let k = 0; k < his.length; k++) {
    bytes.set(hisRgb.subarray(3 * (line * his.length + k), 3 * (line * his.length + k) + 3), 4 * (from + line * along + k));
  }
  return bytes;
}
const wave = (n, f) => Float32Array.from({ length: n }, (_, k) => f(k));
const bell = (x, radius) => Math.exp(-0.5 * (x / radius) ** 2);

test('the stream he zoomed into on Sat 19 Dec 2026 holds a train of ribs on each of four lines along it', () => {
  assert.equal(hisRgb.length, 3 * his.length * his.lines);
  for (let line = 0; line < his.lines; line++) {
    const train = ribTrain(hisLine(line, 2));
    assert.ok(train && train.peaks >= 7 && train.pitchPx >= 12 && train.pitchPx <= 15, `line ${line}: ${JSON.stringify(train)}`);
    // The stream is blue, and its red holds no train.
    assert.equal(ribTrain(hisLine(line, 0)), null);
  }
});

test('his strip counts as ribbed in any of the sampler\'s eight strips, at any length, and flags the episode', () => {
  assert.equal(RIB_PROFILES, 32);
  for (const strip of [0, 1, 2, 3, 4, 5, 6, 7]) for (const length of strip < 4 ? [400, 657, 1024] : [667, 801, 1024]) {
    const m = measureBandSample(hisSample(strip, [0, 1, 2, 3], length));
    // The meter of wide contours had read such a strip and found nothing in it: the page had no word for this.
    assert.deepEqual(m, { profiles: 16, matched: 0, longestSpanPx: 0, ribs: { profiles: 32, ribbed: 4 } });
    assert.ok(ribsFlagged(m.ribs));
  }
});

test('ribs count where three lines side by side hold a train: one line or two is a ragged side', () => {
  const count = lines => measureBandSample(hisSample(4, lines)).ribs.ribbed;
  assert.equal(RIB.run, 3);
  for (const lines of [[], [0], [3], [0, 1], [2, 3], [0, 2], [0, 3], [0, 1, 3], [0, 2, 3]]) assert.equal(count(lines), 0, lines.join());
  assert.equal(count([0, 1, 2]), 3);
  assert.equal(count([1, 2, 3]), 3);
  assert.equal(count([0, 1, 2, 3]), 4);
  // Two strips never join: the last two lines of one and the first of the next are not three in a row.
  assert.equal(measureBandSample(hisSample(5, [0], 700, hisSample(4, [2, 3]))).ribs.ribbed, 0);
  assert.equal(measureBandSample(hisSample(1, [0], 700, hisSample(0, [2, 3]))).ribs.ribbed, 0);
  assert.equal(measureBandSample(hisSample(4, [0], 700, hisSample(3, [2, 3]))).ribs.ribbed, 0);
  assert.equal(measureBandSample(hisSample(7, [0, 1, 2], 700, hisSample(0, [1, 2, 3]))).ribs.ribbed, 6);
});

test('an episode\'s rib counts are whole bursts, and one ribbed strip is enough to say so', () => {
  assert.deepEqual(readRibs({ profiles: 64, ribbed: 3, pixels: [255] }), { profiles: 64, ribbed: 3 });
  assert.deepEqual(readRibs({ profiles: 32, ribbed: 0 }), { profiles: 32, ribbed: 0 });
  for (const invalid of [null, undefined, [], 'ribs', {}, { profiles: 32 }, { profiles: 0, ribbed: 0 }, { profiles: 33, ribbed: 0 }, { profiles: 16, ribbed: 0 },
    { profiles: 1e6 + 32, ribbed: 0 }, { profiles: 32, ribbed: -1 }, { profiles: 32, ribbed: 1 }, { profiles: 32, ribbed: 2 },
    { profiles: 32, ribbed: 33 }, { profiles: 32, ribbed: 3.5 }, { profiles: '32', ribbed: 3 }]) {
    assert.equal(readRibs(invalid), null, JSON.stringify(invalid));
    assert.equal(ribsFlagged(invalid), false);
  }
  assert.equal(ribsFlagged({ profiles: 32, ribbed: 0 }), false);
  assert.equal(ribsFlagged({ profiles: 32, ribbed: 3 }), true);
});

test('a train of ribs is six even shallow ridges on one bright run, and nothing less', () => {
  const stream = k => 150 * bell(k - 150, 90);
  const ribs = (depth, pitch) => k => stream(k) * (1 - depth * (0.5 - 0.5 * Math.cos(2 * Math.PI * k / pitch)));
  const level = (depth, pitch, n = 300) => wave(n, k => 150 * (1 - depth * (0.5 - 0.5 * Math.cos(2 * Math.PI * k / pitch))));
  for (const pitch of [8, 13, 20]) {
    const train = ribTrain(wave(300, ribs(0.08, pitch)));
    assert.ok(train && train.peaks >= 6 && Math.abs(train.pitchPx - pitch) <= 1, `pitch ${pitch}: ${JSON.stringify(train)}`);
  }
  // A long level stream, as narrow and as wide a pitch as the meter takes.
  for (const pitch of [6, 40, 64]) assert.deepEqual(ribTrain(level(0.08, pitch, 12 * pitch)), { peaks: 12, pitchPx: pitch });
  const none = {
    'a smooth stream': wave(300, stream),
    'a ramp': wave(300, k => 20 + k / 2),
    'five ridges': wave(300, k => (k >= 100 && k < 190 ? 120 + 6 * Math.cos(2 * Math.PI * (k - 100) / 20) : 120)),
    'strokes with ground between them': wave(300, ribs(0.9, 20)),
    'a dim stream': wave(300, k => 0.2 * ribs(0.3, 20)(k)),
    'ripples below the swing': level(0.015, 20),
    'ridges closer than the least pitch': level(0.2, 4),
    'ridges wider than the greatest pitch': level(0.1, 80, 960),
    'uneven ridges': wave(300, k => 150 * (1 - 0.1 * (0.5 - 0.5 * Math.cos(2 * Math.PI * (k + 9 * Math.sin(k / 7)) / 20)))),
    'one valley five times as deep as the next': wave(300, k => 150 * (1 - (Math.floor(k / 20) % 2 ? 0.04 : 0.25) * (0.5 - 0.5 * Math.cos(2 * Math.PI * k / 20)))),
  };
  for (const [name, s] of Object.entries(none)) assert.equal(ribTrain(s), null, name);
  // Each of those is one step from a train: a sixth ridge, a brighter stream, a deeper ripple, a pitch the meter takes.
  assert.deepEqual(ribTrain(wave(300, k => (k >= 100 && k < 200 ? 120 + 6 * Math.cos(2 * Math.PI * (k - 100) / 20) : 120))), { peaks: 6, pitchPx: 20 });
  assert.ok(ribTrain(wave(300, k => 0.4 * ribs(0.3, 20)(k))));
  assert.ok(ribTrain(level(0.03, 20)));
  assert.ok(ribTrain(level(0.2, 6)));
  assert.ok(ribTrain(level(0.1, 64, 960)));
  // Only the first n samples are read.
  assert.equal(ribTrain(level(0.08, 20), 100), null);
  assert.ok(ribTrain(level(0.08, 20), 140));
});

// A ribbon 44 px wide along one direction, with or without ribs 18 px apart along it.
function ribbon({ along, ribs = true, size = 320 }) {
  const rgba = new Uint8ClampedArray(4 * size * size), [ax, ay] = along, norm = Math.hypot(ax, ay);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = x - size / 2, dy = y - size / 2;
    const t = (dx * ax + dy * ay) / norm, across = (dx * ay - dy * ax) / norm;
    const value = 170 * bell(across, 22) * bell(t, 220) * (ribs ? 1 - 0.07 * (0.5 - 0.5 * Math.cos(2 * Math.PI * t / 18)) : 1);
    const at = 4 * (y * size + x);
    rgba[at] = 0.3 * value; rgba[at + 1] = 0.6 * value; rgba[at + 2] = value; rgba[at + 3] = 255;
  }
  return { width: size, height: size, rgba };
}

test('a whole picture shows its ribs to the lines that run with the stream, rows and columns or either diagonal', () => {
  for (const along of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
    const ribbed = measureJetRibs(ribbon({ along })), smooth = measureJetRibs(ribbon({ along, ribs: false }));
    assert.ok(ribbed.ribbed >= RIB.run && ribbed.trains >= ribbed.ribbed, `${along}: ${JSON.stringify(ribbed)}`);
    assert.ok(Math.abs(ribbed.pitchPx - (along[0] && along[1] ? 18 / Math.SQRT2 : 18)) <= 1, `${along}: ${JSON.stringify(ribbed)}`);
    assert.deepEqual({ trains: smooth.trains, ribbed: smooth.ribbed, pitchPx: smooth.pitchPx }, { trains: 0, ribbed: 0, pitchPx: 0 });
    assert.equal(ribbed.profiles, smooth.profiles);
    // Rows and columns alone miss a stream on a diagonal: his were, and the page had counted none.
    assert.equal(measureJetRibs(ribbon({ along }), { diagonals: false }).ribbed > 0, !(along[0] && along[1]), String(along));
    assert.equal('ribbed' in measureJetBands(ribbon({ along })), false);
  }
});

// A band of white ink 120 px deep across a picture, each of its sides a ramp `side` px wide.
function band({ side, size = 240, deep = 120 }) {
  const rgba = new Uint8ClampedArray(4 * size * size);
  for (let y = 0; y < size; y++) {
    const value = 200 * Math.max(0, Math.min(1, (deep / 2 - Math.abs(y + 0.5 - size / 2)) / side + 0.5));
    for (let x = 0; x < size; x++) rgba.set([value, value, value, 255], 4 * (y * size + x));
  }
  return { width: size, height: size, rgba };
}

test('how sharp the ink\'s sides are: the steepest of them in levels a pixel, read where there is ink', () => {
  const soft = measureInkSides(band({ side: 40 })), sharp = measureInkSides(band({ side: 2 }));
  // (a ramp of 200 levels over 40 px; and one over 2 px, read across the 4 px that the measure looks over: no side
  // reads steeper than 255 / 4)
  assert.ok(Math.abs(soft.steep - 5) <= 0.5 && Math.abs(soft.p99 - 5) <= 0.5, JSON.stringify(soft));   // (whole levels: 5 or 5.25)
  assert.deepEqual([sharp.steep, sharp.p99], [50, 50], JSON.stringify(sharp));
  // (lit: where the ink is over 24 levels; a soft side reaches 15 px further out than a sharp one)
  assert.ok(Math.abs(sharp.lit - 0.5) < 0.05 && Math.abs(soft.lit - 150 / 240) < 0.05, JSON.stringify([soft.lit, sharp.lit]));
  // The same band in a picture four times as large: less of it lit, and its sides as steep, for the dark is not read.
  const far = measureInkSides(band({ side: 2, size: 480 }));
  assert.ok(Math.abs(far.lit - 0.25) < 0.03 && far.steep === sharp.steep && far.p99 === sharp.p99, JSON.stringify(far));
  assert.deepEqual(measureInkSides({ width: 64, height: 64, rgba: new Uint8ClampedArray(4 * 64 * 64) }), { lit: 0, p99: 0, steep: 0 });
});

// A ribbon of ink that runs down to the right across a picture, dark above it: its upper side a ramp 3 px wide that
// falls `slope` px a column and bends by `bend` px over the picture, with teeth `tooth` px high, one to `pitch` columns.
function slanted({ slope = 1.1, bend = 0, tooth = 0, pitch = 14, size = 320 }) {
  const rgba = new Uint8ClampedArray(4 * size * size);
  for (let x = 0; x < size; x++) {
    const u = x / size, saw = tooth * (2 * ((x % pitch) / pitch) - 1);
    const side = 40 + slope * x * 0.6 + bend * u * u + saw;
    for (let y = 0; y < size; y++) {
      const value = 220 * Math.max(0, Math.min(1, (y + 0.5 - side) / 3 + 0.5)) * (y < side + 90 ? 1 : 0);
      rgba.set([value, 0.6 * value, 0.2 * value, 255], 4 * (y * size + x));
    }
  }
  return { width: size, height: size, rgba };
}

test('how far a ribbon\'s side strays from an even line: a tenth of a pixel when it is straight or bent, the teeth when it has them', () => {
  const box = { x0: 0.1, x1: 0.9, y0: 0, y1: 1 };
  const straight = measureSideWobble(slanted({}), box), bent = measureSideWobble(slanted({ bend: 30 }), box);
  assert.equal(straight.found, 1);
  assert.ok(straight.rms < 0.05 && bent.rms < 0.05, JSON.stringify([straight, bent]));
  // A sawtooth of 1.3 px either way, one tooth to 14 columns (what a line by each texel's own pace drew on Sat 19 Dec
  // 2026): its root mean square is 1.3 / sqrt(3) = 0.75 px, and the measure reads it within a tenth.
  const teeth = measureSideWobble(slanted({ tooth: 1.3 }), box);
  assert.ok(Math.abs(teeth.rms - 1.3 / Math.sqrt(3)) < 0.1 && teeth.found === 1, JSON.stringify(teeth));
  // Small teeth read small: the measure is in pixels, and no count of anything.
  const fine = measureSideWobble(slanted({ tooth: 0.25 }), box);
  assert.ok(Math.abs(fine.rms - 0.25 / Math.sqrt(3)) < 0.05, JSON.stringify(fine));
  // A part of the picture with no ribbon in it says so, and gives no number.
  const none = measureSideWobble({ width: 64, height: 64, rgba: new Uint8ClampedArray(4 * 64 * 64) }, box);
  assert.equal(none.found, 0);
  assert.ok(Number.isNaN(none.rms));
  // A box that the ribbon leaves halfway is read where it has the side (the last columns see less than the ribbon's
  // whole height, and read their side a little low).
  const half = measureSideWobble(slanted({}), { x0: 0.1, x1: 0.9, y0: 0, y1: 0.4 });
  assert.ok(half.found > 0.3 && half.found < 0.9 && half.rms < 0.15, JSON.stringify(half));
});

test('the sampler reads two strips of rows, two of columns and two along each diagonal, inside any texture', () => {
  // The shader's own arithmetic, as GLSL does it (ints truncate, fract of a float).
  assert.match(SCENE_BANDS_GLSL, /int past = k - len \* 16;/);
  assert.match(SCENE_BANDS_GLSL, /int run = len \* 3 \/ 5, slant = past \/ \(run \* 4\);/);
  assert.match(SCENE_BANDS_GLSL, /slant % 2 == 0 \? along : run - 1 - along/);
  assert.match(SCENE_BANDS_GLSL, /bool vertical = groupId >= 2;/);
  const fract = x => x - Math.floor(x);
  function texel(k, phase, [w, h]) {
    const len = Math.min(1024, w, h), past = k - 16 * len;
    if (past >= 0) {
      const run = Math.floor(len * 3 / 5), slant = Math.floor(past / (run * 4)), along = past % run, line = (Math.floor(past / run) % 4) * 8;
      const sx = fract(phase * 0.75487766 + 0.125 + 0.25 * slant), sy = fract(phase * 0.56984029 + (4 + slant) * 0.38196601);
      const fx = Math.floor(sx * (Math.max(w - (run + 24), 0) + 1)) + line, fy = Math.floor(sy * (Math.max(h - run, 0) + 1));
      return [fx + along, fy + (slant % 2 === 0 ? along : run - 1 - along), 4 + slant, along];
    }
    const strip = Math.floor(k / (len * 4)), along = k % len, line = (Math.floor(k / len) % 4) * 8;
    const sx = fract(phase * 0.75487766 + strip * 0.5), sy = fract(phase * 0.56984029 + strip * 0.38196601);
    const [a, b] = strip >= 2 ? [h, w] : [w, h];
    const px = Math.floor(sx * (Math.max(a - len, 0) + 1)) + along, py = Math.floor(sy * (Math.max(b - 25, 0) + 1)) + line;
    return strip >= 2 ? [py, px, strip, along] : [px, py, strip, along];
  }
  for (const size of [[320, 581], [651, 337], [1027, 1100], [2494, 1354], [1354, 2494], [320, 320], [1024, 1024], [323, 4000]]) {
    const len = Math.min(1024, ...size), run = ribLength(len);
    // As many samples as the readback holds, in whole rows of sixteen.
    assert.equal(16 * (len + run) * 4, bandBytes(len));
    for (const phase of [1, 10, 19, 4096]) {
      const seen = [0, 0, 0, 0, 0, 0, 0, 0];
      for (let k = 0; k < 16 * (len + run); k += 1) {
        const [x, y, strip, along] = texel(k, phase, size);
        // No clamp is ever needed: every sample is a texel of its own, inside the texture.
        assert.ok(x >= 0 && y >= 0 && x < size[0] && y < size[1], `${size} phase ${phase} k ${k}: ${x},${y}`);
        seen[strip]++;
        if (along) {
          const [px, py] = texel(k - 1, phase, size);
          assert.deepEqual([x - px, y - py], [[1, 0], [1, 0], [0, 1], [0, 1], [1, 1], [1, -1], [1, 1], [1, -1]][strip], `${size} phase ${phase} k ${k}`);
        }
      }
      assert.deepEqual(seen, [4 * len, 4 * len, 4 * len, 4 * len, 4 * run, 4 * run, 4 * run, 4 * run]);
      // The four diagonal strips start at four places across a picture that has the room.
      const starts = new Set([0, 1, 2, 3].map(g => texel(16 * len + g * 4 * run, phase, size)[0]));
      if (size[0] >= run + 24 + 400) assert.equal(starts.size, 4, `${size} phase ${phase}: ${[...starts]}`);
    }
  }
});

test('an episode whose sampler reads his strip says so once, by name, and a ragged line never does', () => {
  for (const solver of ['sphere', 'flat', 'hyperbolic']) {
    const events = [];
    const m = createJetMotion({ emit: (kind, detail) => events.push({ kind, ...detail }) });
    let start = 0;
    function burst(tail) {
      let pic;
      for (let i = 0; i < PICTURE_COUNT; i++) {
        const t = start + i * 16;
        m.frame(t, solver, true, 1600, 1600, true);
        pic = m.picture(t, true, 1600, 1600, true);
      }
      const offset = PICTURE_COUNT * PICTURE_BYTES, bytes = new Uint8Array(offset + tail.length);
      bytes.set(tail, offset);
      start += 1100;
      pic.receive(bytes);
    }
    const seen = () => events.map(e => [e.kind, e.score, e.thresh, e.severity, e.source]);
    burst(hisSample(5, [1], 1024));
    burst(hisSample(4, [0, 3], 1024));
    assert.deepEqual(m.snapshot().ribs, { profiles: 64, ribbed: 0 });
    assert.deepEqual(seen(), []);
    assert.equal(hasVisualWarning({ frames: 18, jetMotion: { ribs: m.snapshot().ribs } }), false);
    burst(hisSample(5, [0, 1, 2, 3], 1024));
    burst(hisSample(1, [0, 1, 2], 1024));
    const { ribs, bands } = m.snapshot();
    assert.deepEqual(ribs, { profiles: 128, ribbed: 7 });
    // The wide contours' own count goes on as it was, by its sixteen profiles a burst.
    assert.deepEqual(bands, { profiles: 64, matched: 0, longestSpanPx: 0 });
    assert.deepEqual(readBands(bands), bands);
    assert.deepEqual(seen(), [['sampled-scene-ribs', 4, RIB.run, 'low', 'scene']]);
    assert.ok(hasVisualWarning({ frames: 36, jetMotion: { ribs } }));
    assert.ok(hasVisualWarning({ frames: 36, anomalies: [{ kind: 'sampled-scene-ribs' }] }));
    assert.equal(hasVisualWarning({ frames: 36, jetMotion: { ribs: { profiles: 128, ribbed: 2 } } }), false);
    // A snapshot is a copy, and the next episode starts its own count and says it again.
    burst(hisSample(0, [0, 1, 2, 3], 1024));
    assert.equal(ribs.ribbed, 7);
    m.reset();
    burst(hisSample(0, [0, 1, 2, 3], 1024));
    assert.deepEqual(m.snapshot().ribs, { profiles: 32, ribbed: 4 });
    assert.equal(seen().length, 2);
  }
});

/** A black picture with `ink(x, y)` of an orange at each pixel (0 to 1), or a colour of its own. */
function inked(width, height, ink) {
  const rgba = new Uint8ClampedArray(4 * width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const v = ink(x + 0.5, y + 0.5), i = 4 * (y * width + x); rgba.set(Array.isArray(v) ? [...v, 255] : [255 * v, 105 * v, 40 * v, 255], i); }
  return { width, height, rgba };
}
const within = (from, to, d) => Math.max(0, Math.min(1, (to - d) / (to - from)));   // (all of it up to `from`, none from `to` on)

test('a nozzle whose ink ends at an even line has no dent, with or without a stream on one side; a nick in its side is a dent as deep as it is', () => {
  const at = { x: 130, y: 120, r: 40 }, disc = (x, y) => within(47, 49, Math.hypot(x - at.x, y - at.y)), stream = (x, y) => (x > at.x ? within(35, 37, Math.abs(y - at.y)) : 0);
  const nick = (deep) => (x, y) => { const way = Math.atan2(y - at.y, x - at.x) * 180 / Math.PI; return Math.hypot(x - at.x, y - at.y) > 48 - deep && Math.abs(way - 100) < 4 ? 0 : disc(x, y); };
  const dentOf = (ink, n = at) => measureNozzleSide(inked(260, 240, ink), n)?.dent ?? null;
  assert.ok(dentOf(disc) < 0.03, String(dentOf(disc)));
  assert.ok(dentOf((x, y) => Math.max(disc(x, y), stream(x, y))) < 0.03);
  for (const deep of [6, 12]) assert.ok(Math.abs(dentOf((x, y) => Math.max(nick(deep)(x, y), stream(x, y))) - deep / 40) < 0.05, `${deep} px: ${dentOf(nick(deep))}`);
  // (another ink that comes up to it on both sides of a dark gap: the gap ends at the nozzle's own side)
  const other = (x, y) => (disc(x, y) > 0 ? disc(x, y) : x < at.x && Math.abs(y - at.y) > 5 ? [255, 160, 60] : 0);
  assert.ok(dentOf(other) < 0.05, String(dentOf(other)));
  assert.equal(dentOf((x, y) => 0.3 * disc(x, y)), null, 'a dark one is not asked');
  assert.equal(dentOf(disc, { x: 60, y: 120, r: 40 }), null, 'nor one that stands half out of the picture');
});

test('a star with a soft side has no step at once from one pixel to the next; one that is cut along a line has one in every row of the cut', () => {
  const width = 40, height = 30, star = (cut) => ({ width, height, levels: Uint8Array.from({ length: width * height }, (_, i) => { const x = (i % width) + 0.5 - 20.3, y = Math.floor(i / width) + 0.5 - 14.8; return cut && y > 0.35 * x ? 0 : 160 * within(4, 6.5, Math.hypot(x, y)); }) });
  const whole = lightSteps(star(false)), half = lightSteps(star(true));
  assert.ok(whole.length > 150 && whole.every(([, , , once]) => !once), `${whole.filter((p) => p[3]).length} of ${whole.length}`);
  assert.ok(half.filter(([, , , once]) => once).length >= 11, String(half.filter((p) => p[3]).length));
  // (the pairs beside it are named by the first of the two, and by the way that they lie)
  for (const [x, y, down] of half) assert.ok(x >= 2 && x < width - 2 && y >= 2 && y < height - 2 && (down === 0 || down === 1));
  assert.deepEqual(lightSteps({ width, height, levels: new Uint8Array(width * height).fill(39) }), []);
});
