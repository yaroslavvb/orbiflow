// plan-sheets.js: how fine the fluid is on a piece whose pictures have sheets, one for each time of "Time + Color" (fluid-sheets.js), by the device.
//
//   sheetSide(dev, what, sheets, side)     so many cells a side each of `sheets` sheets has of the `what`, 'ink' or 'flow', where the surface itself would have `side`
//
// A sheet is a whole fluid of the surface's own: eight times cost eight times its memory and its card's time. So they share what a card carries: up to
// that each is as fine as the surface without the offsets, and beyond it all of them are coarser alike. This file imports nothing but the device's view, and touches no canvas, no GL, no DOM and no clock.

/** The cells that all the sheets together may have, of the ink and of the flow: four of a strong desk's finest, two of a strong tablet's, and on a phone eight of its ordinary ones. */
const CELLS = Object.freeze([
  Object.freeze(['desktop_high', Object.freeze({ ink: 4 * 1024 ** 2, flow: 8 * 224 ** 2 })]),
  Object.freeze(['tablet_high', Object.freeze({ ink: 2 * 1024 ** 2, flow: 4 * 224 ** 2 })]),
  Object.freeze(['phone', Object.freeze({ ink: 8 * 256 ** 2, flow: 4 * 160 ** 2 })]),
  Object.freeze(['any', Object.freeze({ ink: 4 * 512 ** 2, flow: 4 * 160 ** 2 })]),
]);
/** Never fewer than so many a side; and by steps of so many, for a square is cut in the tiles that the ink is laid in, and halved again and again for its coarser copies. */
const LEAST = Object.freeze({ ink: 256, flow: 96 }), STEP = Object.freeze({ ink: 64, flow: 16 });

export function sheetSide({ isPhone, gpuClass }, what, sheets, side) {
  const [, cells] = CELLS.find(([group]) => group === 'any' || (group === 'phone' ? isPhone : group === gpuClass));
  const fits = STEP[what] * Math.floor(Math.sqrt(cells[what] / sheets) / STEP[what]);
  return Math.min(side, Math.max(LEAST[what], fits));
}
