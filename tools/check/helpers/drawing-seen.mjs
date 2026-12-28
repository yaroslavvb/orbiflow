// The drawing as it stands on the screen, whichever canvas has it: Draw's own, which is clear where there is no ink, or
// over that the one on which the graphics card lays a drawing of many things that move (src/draw-view.js, layAtRest),
// which has the ground too.

/** In the page: that canvas (`lit`: it is the card's), or null where the print is not up. */
const CANVAS = `() => {
  const own = document.getElementById('drawing'), lit = !!window.orbiflow.draw().mesh?.atRest, cv = lit ? [...document.querySelectorAll('canvas.clocks-gl')].find((c) => !c.hidden) : own;
  return cv && !cv.hidden && cv.width ? { cv, lit } : null;
}`;
/** … and what it shows there: r, g, b and how strong, of w by h pixels from (x, y) on. */
const READ = `(cv, x, y, w, h) => {
  const g = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true });
  g.drawImage(cv, -x, -y);
  return g.getImageData(0, 0, w, h).data;
}`;

/** How many of the pixels of its middle half have ink, of every 16th; −1 where the print is not up. (The ground is the colour that most of them have.) */
export const inkOfDrawing = (P) => P.evaluate(`(() => {
  const up = (${CANVAS})();
  if (!up) return -1;
  const w = up.cv.width, h = up.cv.height, px = (${READ})(up.cv, w >> 2, h >> 2, w >> 1, h >> 1), many = new Map();
  let ink = 0;
  if (!up.lit) { for (let i = 3; i < px.length; i += 64) if (px[i] > 24) ink++; return ink; }
  const key = (i) => (px[i] << 16) | (px[i + 1] << 8) | px[i + 2];
  for (let i = 0; i < px.length; i += 64) many.set(key(i), (many.get(key(i)) || 0) + 1);
  const [ground] = [...many].sort((a, b) => b[1] - a[1])[0];
  for (let i = 0; i < px.length; i += 64) if (Math.max(Math.abs(px[i] - (ground >> 16)), Math.abs(px[i + 1] - ((ground >> 8) & 255)), Math.abs(px[i + 2] - (ground & 255))) > 24) ink++;
  return ink;
})()`);

/** Its colour at a place of the window, [r, g, b, a]; null where that is off it, or the print is not up. */
export const inkAt = (P, [x, y]) => P.evaluate(`(() => {
  const up = (${CANVAS})();
  if (!up) return null;
  const r = up.cv.getBoundingClientRect(), k = up.cv.width / Math.max(1, r.width), px = Math.round((${x} - r.left) * k), py = Math.round((${y} - r.top) * k);
  return px < 0 || py < 0 || px >= up.cv.width || py >= up.cv.height ? null : Array.from((${READ})(up.cv, px, py, 1, 1));
})()`);
