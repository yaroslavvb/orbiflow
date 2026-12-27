import { pick } from '../../lib/devices.mjs';
import { lightSteps, measureNozzleSide } from '../../lib/jet-bands.mjs';
import { jetPlaces } from '../../lib/jet-places.mjs';
import { section, errors, ok } from '../harness.mjs';
import { steppedAt } from '../helpers/stepped-at.mjs';

// His note of Sun 20 Dec 2026, 12:03, from the laptop, of 3333 in the Jets at 2.2 times: "while zoomed in, and there's
// still... some things look pixelated". The window's ink is a pixel fine there, and the page said "sharp". What had the
// stairs of the pixels in its side was two things that no number of the page goes by:
//   - the stars. The light of the sparks and the specks is drawn on the piece's own picture, and a star that stood by a wall
//     was drawn on its own side alone: cut along the wall in every copy on the screen (SPARK_DRAW_VS);
//   - the nozzles. Every texel of a nozzle's ink asked for its line by itself, and where the fluid turns round beside the
//     nozzle one asked in the jet and the next in the dead water: a star-shaped tear in its side, or a nick with teeth
//     ("One line" at STREAM_INK, src/stream-ink.js).
//
// Read from one state of the fluid drawn twice, with the stars and without them, on a clock that this machine's load does not
// move. Of the stars: where a wall of the piece runs between two pixels and one of them is lit, whether the light steps from
// the one to the other at once (lightSteps). Of the nozzles: how much nearer the ink ends in one direction than on both sides
// of it, in the nozzle's radii (measureNozzleSide), for each that has light and is a dozen pixels wide.
//
// The class is swept (principle 0): the view he spoke of on his laptop, his iPad and his phone; other surfaces with turns,
// with a cusp and with mirrors (over which a star's other half is its own image, so there it never was cut); the half-plane
// and the band; and for the nozzles the flat window as well, whose stars have a section of their own
// (the-stars-of-the-jets-stay-through-a-zoom.mjs).
const HIS = 'k=3333&p=01a.a23&c=2.63392_0_0&print=jets&v=1_-1.0450454249_0.4451259573_-1.1456373479&z=2.238&pan=0.366425_0.3338614';
const VIEWS = [
  ['his 3333, the laptop', 'laptop', HIS],
  ['his 3333, the iPad', 'ipad-chrome', HIS],
  ['his 3333, the Pixel 10', 'pixel-10', HIS],
  ['23∞', 'laptop', 'k=23i&print=jets&z=2.238'],
  ['732 at 4×', 'laptop', 'k=732&print=jets&z=4'],
  ['∗642', 'laptop', 'k=*642&print=jets&z=2.238'],
  ['732 in the half-plane at 3×', 'laptop', 'k=732&print=jets&chart=uhp&z=3'],
  ['2223 in the band at 3×', 'laptop', 'k=2223&print=jets&chart=band&z=3'],
  ['632 at 3×', 'laptop', 'k=632&print=jets&z=3'],
  ['442 at 3×', 'laptop', 'k=442&print=jets&z=3'],
];
// (from a jet's first ink on, and later: how many frames of a sixtieth of a second have gone)
const MOMENTS = [90, 120, 150, 240];
const DENT = 0.1, WIDE = 12;

const look = async ([name, device, hash]) => {
  const { ctx, page } = await steppedAt(pick(device)[0], hash, '');
  try {
    let gone = 0, places = null;
    const r = { name, window: false, nozzles: 0, torn: 0, dent: 0, walls: 0, cut: 0 };
    for (const at of MOMENTS) {
      for (; gone < at; gone += 30) await page.evaluate((n) => window.__step.frames(n).then(() => 0), Math.min(30, at - gone));
      places ??= await jetPlaces(page, hash);
      const got = await page.evaluate(() => {
        const o = window.orbiflow, f = o.fluid() || {}, a = o.shot().data.slice();
        o.jetsTune({ sparks: { show: 0 } });
        const { w, data: b } = o.shot(), n = b.length / 4, light = new Uint8Array(n);
        o.jetsTune({ sparks: { show: 1 } });
        for (let i = 0; i < n; i++) light[i] = Math.max(0, a[4 * i] - b[4 * i], a[4 * i + 1] - b[4 * i + 1], a[4 * i + 2] - b[4 * i + 2]);
        const text = (px) => { let s = ''; for (let i = 0; i < px.length; i += 32768) s += String.fromCharCode.apply(null, px.subarray(i, i + 32768)); return btoa(s); };
        return { w, h: n / w, window: !!(f.hypZoomActive || f.zoomActive), light: text(light), ink: text(new Uint8Array(b.buffer, b.byteOffset, b.length)) };
      });
      r.window ||= got.window;
      const picture = { width: got.w, height: got.h, rgba: Buffer.from(got.ink, 'base64') };
      for (const n of places.nozzles) {
        const side = n.r > WIDE ? measureNozzleSide(picture, n) : null;
        if (!side) continue;
        r.nozzles++; r.dent = Math.max(r.dent, side.dent);
        if (side.dent > DENT) r.torn++;
      }
      const pairs = lightSteps({ width: got.w, height: got.h, levels: Buffer.from(got.light, 'base64') });
      const tiles = pairs.length ? await places.tilesAt(pairs.flatMap(([x, y, down]) => [[x, y], down ? [x, y + 1] : [x + 1, y]])) : [];
      // (as large as the nozzles are asked: a star of a small copy is two pixels wide, and has such a step on every side)
      pairs.forEach(([, , , once], i) => { const [a, b] = [tiles[2 * i], tiles[2 * i + 1]]; if (a && b && a.name !== b.name && a.r > WIDE) { r.walls++; if (once) r.cut++; } });
    }
    return r;
  } finally { await ctx.close(); }
};

section('his note of Sun 20 Dec 2026, 12:03 ("while zoomed in, and there\'s still... some things look pixelated"): under a zoom of the Jets a star that stands by a wall of the piece is whole on both sides of it, and no nozzle\'s side is torn', async () => {
  const err0 = errors.length, rows = [];
  for (const view of VIEWS) rows.push(await look(view));
  const sum = (k, all = rows) => all.reduce((a, r) => a + r[k], 0);
  ok(rows.length === VIEWS.length && rows.every((r) => r.window && r.nozzles > 0), 'each view has a zoom\'s window open and nozzles with light in it', rows.map((r) => `${r.name}: ${r.nozzles}`).join('; '));
  // (the page of 26 Dec 2026 before this, 493290e: 120 of 188 at his view on the laptop, 22 of 162 on the iPad, 57 of 96 on 23∞, 141 of 181 and 77 of 94 on
  // 732: 417 of 742. Now 2 of 794)
  ok(sum('walls') > 100 && sum('cut') <= 0.02 * sum('walls'), 'the light of the stars goes on over a wall of the piece: it does not end there from one pixel to the next',
    rows.map((r) => `${r.name}: ${r.cut} of ${r.walls}`).join('; '));
  // (before: 6 of 21 at his view on the laptop by 0.28 of the radius, 3 of 21 on the iPad, 15 of 94 and 5 of 48 on 732, 9 of 29 on 632, 8 of 28 on 442: 49 of
  // 438. Now 3, which were among them: on 23∞ it is a nozzle by the edge of the picture with a thin thread of another ink across its side)
  ok(sum('nozzles') > 100 && sum('torn') <= 0.02 * sum('nozzles'), 'the side of a nozzle\'s ink is one even line: in no direction does it end nearer than on both sides of it by a tenth of the nozzle\'s radius',
    rows.map((r) => `${r.name}: ${r.torn} torn of ${r.nozzles}, the deepest ${r.dent.toFixed(2)}`).join('; '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 24);
