// plan-waves.js: how much of a card the Waves may take, by its class (device-profile.js): the pixels of a picture (fields-gl.js), and the steps of an equation that go into one while its fields form (field-gl.js).
//
// A pixel costs as four fields do, and each field that it reads again: .35 ms for four megapixels on an M5 Max, and .08 for each field (Thu 31 Dec 2026), so that an M4 has 7 ms of a picture at the most, whatever the assignment. So a picture has
// all the pixels that a card of its class is good for (`all`), as many as the Jets' (plan-fluid.js, resolveMaxRenderArea), and fewer where each of them reads many fields (`work`). But a tablet's has its whole screen's: a net of light and a
// ring have thin lines, and a picture that is laid out larger than it was drawn has none.
//
// The steps are `passes` at the most, over so many `texels` in all. The passes are what costs: a desk's 256 take an M5 Max 1.3 ms and an M4 some 5, whatever the grid, and the texels little beside that: 1 to 3 ms of an M4 for four times as many.
// (With 4e6 of them eight colors that run both ways over two handles took 7 s to form on a tablet, for 2.7.) A card that comes late with them is given fewer, by itself.
//
// This file imports nothing, and touches no canvas, no GL, no DOM and no clock.

const ROWS = {
  desktop_high: { all: 12e6, work: 84e6, passes: 256, texels: 1e7 },
  tablet_high: { all: 5.7e6, work: 44e6, passes: 128, texels: 1e7 },
  desktop_igpu: { all: 1.65e6, work: 14e6, passes: 128, texels: 4e6 },
  mobile_mid: { all: 1.6e6, work: 14e6, passes: 128, texels: 4e6 },
  mobile_low: { all: 1.2e6, work: 9e6, passes: 128, texels: 4e6 },
};
const rowOf = (dev) => ROWS[dev?.gpuClass] ?? ROWS.mobile_mid;

/** How many pixels a picture may have, each of which reads so many `fields`; null while nobody knows the card. */
export function wavesPixels(dev, fields) { if (!dev?.gpuClass) return null; const { all, work } = rowOf(dev); return Math.min(all, work / (4 + fields)); }
/** What goes into one picture while the fields form: { passes, texels }. */
export const wavesSteps = rowOf;
