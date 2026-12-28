// The Pattern as it stands on the screen, and how far apart two such pictures are: PNGs of one size.

/** What lies over the picture and is no part of it: the keys, the card of the title with its numbers, and the bars. */
const OVER = '#draw-bar, .win-bar, .ctrl-bar, #ctrl-bar, .app > .top, .fps-row, #shader-progress { visibility: hidden !important }';
export const patternShot = (page) => page.locator('#stage2').screenshot({ scale: 'device', style: OVER });

/**
 * { mean (of the largest difference of a pixel's three colours, of 255), over (the share of the pixels where that is more than 32), block (the same for the means of blocks of 8 by 8 pixels: the largest) }, as src/draw-beside.js says of the
 * canvas's frame and the chip's; `ink`: the share of the pixels of the first that are not its ground, the colour that most of them have.
 */
export const picturesBeside = (page, a, b) => page.evaluate(async ([a, b]) => {
  const read = async (text) => { const im = await createImageBitmap(await (await fetch('data:image/png;base64,' + text)).blob()), g = new OffscreenCanvas(im.width, im.height).getContext('2d'); g.drawImage(im, 0, 0); return g.getImageData(0, 0, im.width, im.height); };
  const A = await read(a), B = await read(b), w = A.width, h = A.height;
  if (B.width !== w || B.height !== h) return { mean: 255, over: 1, block: 255, ink: 0 };
  const p = A.data, q = B.data, wide = Math.ceil(w / 8), s = new Float64Array(3 * wide * Math.ceil(h / 8)), colours = new Map();
  let sum = 0, over = 0, block = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = 4 * (y * w + x), j = 3 * ((y >> 3) * wide + (x >> 3)), d = Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2])), c = (p[i] << 16) | (p[i + 1] << 8) | p[i + 2];
    sum += d; if (d > 32) over++;
    for (let k = 0; k < 3; k++) s[j + k] += p[i + k] - q[i + k];
    colours.set(c, (colours.get(c) || 0) + 1);
  }
  let ground = 0;
  for (const d of s) block = Math.max(block, Math.abs(d) / 64);
  for (const n of colours.values()) ground = Math.max(ground, n);
  return { mean: sum / (w * h), over: over / (w * h), block, ink: 1 - ground / (w * h) };
}, [a.toString('base64'), b.toString('base64')]);
