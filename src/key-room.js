// key-room.js — the room of a closed figure under the key that stands over it, "Unfold!" or "Zip it up!" (page-guest-kinds.js): how much lower it stands for that key, and how much smaller. No WebGL and no DOM here.
//
// The key is at the very top of the picture, in the middle: his word of Mon 21 Dec 2026, 12:19, "at the very top, center … so that people know to click it". A figure is fitted into all of its pane, and the key lay over the top corner of
// ∗333, ∗237, 22222 and their kind with the sign of that corner, over the upper rim of ∗∗ and the top of the ball: 25 of the 148 shapes on his phone upright, 33 on its side, eight on the laptop. The famous drawings
// have their room since 28 Dec (gl3-model.js, ABOVE).
//
// What he likes about how large a shape is and where it stands stays: one that the key does not cover has all of its room as before, to the pixel. One that it covers goes down by as little as clears it, and only where the pane has no room for
// that below it is it a little smaller too. It goes by the figure as it stands at home, and never by how a hand has turned it: nothing moves under a hand. The stage lets the room go as the figure opens (gl3.js, placeShare), for the key goes
// then, and what lies open has a rule of its own for the strip of keys below it (printed-unfold.js, clearOf).

/** The room of a figure that no key covers. */
export const ALL_ROOM = Object.freeze({ size: 1, down: 0 });
/** So far below the key a figure stands that goes down for it, px; so much of the pane stays free below that; and it is no smaller than so much. */
export const GAP = 5;
const FOOT = 0.03, LEAST = 0.8;

/**
 * key: the key's box in the pane, [left, top, right, bottom], px;   mid: where the figure's middle stands with nothing over it, [x, y];   high: the pane's height
 * edges(line): calls line(x0, y0, x1, y1) for each edge of the figure, px from its middle, y down (one that is all lower than GAP below the key may be left out);   lowest(): how far down it reaches, asked where it is to go down alone;
 * rounds: its balls and beads, [x, y, radius] each;   signs: the marks beside it, [x, y, half its width, half its height] each: these keep their size in a smaller figure
 * → { size, down }: how much of its size it has, and how much lower it stands, px
 */
export function roomUnderKey({ key, mid, high, edges = () => {}, lowest = () => -Infinity, rounds = [], signs = [] }) {
  const half = (key[2] - key[0]) / 2 + Math.abs((key[0] + key[2]) / 2 - mid[0]), ends = key[3] - mid[1], foot = high * (1 - FOOT) - mid[1];
  // How far up the figure reaches at so many px beside its middle, to either side. (Of a smaller one more is under the key, for all of it is nearer to the middle)
  const wide = Math.ceil(half / LEAST), up = new Float64Array(wide + 1).fill(Infinity);
  const put = (x, y) => { const c = Math.floor(Math.abs(x)); if (c <= wide && y < up[c]) up[c] = y; };
  edges((x0, y0, x1, y1) => {
    if (y0 >= ends + GAP && y1 >= ends + GAP) return;
    put(x0, y0); put(x1, y1);
    const [a, b] = x0 < x1 ? [x0, x1] : [x1, x0];
    if (b - a > 1) for (let x = Math.max(-wide, Math.ceil(a)); x <= Math.min(wide, b); x++) put(x, y0 + ((y1 - y0) * (x - x0)) / (x1 - x0));
  });
  for (const [x, y, r] of rounds) {
    if (y - r < ends + GAP) for (let c = Math.max(-wide, Math.ceil(x - r)); c <= Math.min(wide, x + r); c++) put(c, y - Math.sqrt(Math.max(0, r * r - (c - x) ** 2)));
  }
  for (let c = 1; c <= wide; c++) up[c] = Math.min(up[c], up[c - 1]);
  /** By how much a figure of that size, where it stood, reaches above the line `to` under the key. */
  const above = (size, to) => signs.reduce((most, [x, y, w, h]) => (Math.abs(size * x) - w < half ? Math.max(most, to - (size * y - h)) : most), to - size * up[Math.min(wide, Math.floor(half / size))]);
  // (a px of it at the key's lower edge is not seen to be under the key: 8× on the laptop)
  if (!(above(1, ends) > 1)) return ALL_ROOM;
  const low = rounds.reduce((most, [, y, r]) => Math.max(most, y + r), lowest());
  /** And how much lower one may stand. */
  const may = (size) => signs.reduce((least, [, y, , h]) => Math.min(least, foot - (size * y + h)), foot - size * low);
  let size = 1;
  while (size > LEAST && above(size, ends + GAP) > may(size)) size -= 0.005;
  return { size, down: Math.max(0, above(size, ends + GAP)) };
}
