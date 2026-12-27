// Measure repeated contours in a Jets screenshot. A long band can belong
// to the flow itself. Compare like views before and after a change. This
// is a description of pixels, never a diagnosis or a pass/fail threshold.
// node tools/lib/jet-bands.mjs before.png after.png
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng } from './png.mjs';

import { measureJetBands, measureJetRibs } from '../../src/jet-bands.js';
export { measureJetBands, measureJetRibs };

/** How steep the sides of the ink are in a picture. Over its lit part (a neighbour 2 px off brighter than 24 of 255)
 * the change of brightness across 4 px is read at every second pixel of every second row, in levels of 255 a pixel:
 * `steep` is the 999th of a thousand of those changes and `p99` the 99th of a hundred, `lit` the lit share of the
 * places read. A soft spot's side is a few levels a pixel however far the picture is magnified; a side a few pixels
 * wide is tens. */
export function measureInkSides({ width, height, rgba }) {
  const luma = i => 0.2126 * rgba[4 * i] + 0.7152 * rgba[4 * i + 1] + 0.0722 * rgba[4 * i + 2];
  const eighths = new Uint32Array(1024);
  let sides = 0, read = 0, lit = 0;
  for (let y = 2; y < height - 2; y += 2) for (let x = 2; x < width - 2; x += 2) {
    const i = y * width + x, left = luma(i - 2), right = luma(i + 2), under = luma(i - 2 * width), over = luma(i + 2 * width);
    read++;
    if (luma(i) > 24) lit++;
    if (Math.max(left, right, under, over) < 24) continue;
    eighths[Math.min(1023, Math.round(2 * Math.hypot(right - left, over - under)))]++;
    sides++;
  }
  const at = share => { let seen = 0; for (let k = 0; k < 1024; k++) { seen += eighths[k]; if (seen >= share * sides) return k / 8; } return 0; };
  return { lit: read ? lit / read : 0, p99: sides ? at(0.99) : 0, steep: sides ? at(0.999) : 0 };
}

/** How far the side of one ribbon strays from an even line, in device pixels. `box` names a part of the picture by
 * shares of its width and height ({ x0, x1, y0, y1 }) in which one ribbon's side runs from left to right, nearer
 * level than upright, dark above it. In each column the side stands where the brightest channel first passes half of
 * the column's highest, read to a fraction of a pixel; `rms` is the root mean square of what a cubic through those
 * places leaves, and `found` the share of the columns that have a side. A side that is straight or evenly bent
 * leaves a tenth of a pixel. A side with a tooth to each of the fluid's steps leaves half a pixel and more: on Sat
 * 19 Dec 2026 a ribbon whose width went by each texel's own pace left 0.5 to 0.7, and the soft spots' row 1.0. */
export function measureSideWobble({ width, height, rgba }, box) {
  const x0 = Math.max(0, Math.round(box.x0 * width)), x1 = Math.min(width, Math.round(box.x1 * width));
  const y0 = Math.max(0, Math.round(box.y0 * height)), y1 = Math.min(height, Math.round(box.y1 * height));
  const light = (x, y) => { const i = 4 * (y * width + x); return Math.max(rgba[i], rgba[i + 1], rgba[i + 2]); };
  const n = x1 - x0, at = [];
  for (let x = x0; x < x1; x++) {
    let top = 0;
    for (let y = y0; y < y1; y++) top = Math.max(top, light(x, y));
    let side = NaN;
    if (top >= 48) {
      for (let y = y0 + 1; y < y1; y++) {
        const under = light(x, y), over = light(x, y - 1);
        if (under >= top / 2 && over < top / 2) { side = y - 1 + (top / 2 - over) / (under - over); break; }
      }
    }
    at.push(side);
  }
  const seen = at.filter(Number.isFinite).length;
  if (seen < 8) return { found: n > 0 ? seen / n : 0, rms: NaN };
  // (a cubic by least squares: the four normal equations, solved in place)
  const m = Array.from({ length: 4 }, () => new Array(5).fill(0));
  at.forEach((side, k) => {
    if (!Number.isFinite(side)) return;
    const u = k / n, row = [1, u, u * u, u * u * u];
    for (let i = 0; i < 4; i++) { for (let j = 0; j < 4; j++) m[i][j] += row[i] * row[j]; m[i][4] += row[i] * side; }
  });
  for (let i = 0; i < 4; i++) {
    let lead = i;
    for (let r = i + 1; r < 4; r++) if (Math.abs(m[r][i]) > Math.abs(m[lead][i])) lead = r;
    [m[i], m[lead]] = [m[lead], m[i]];
    if (Math.abs(m[i][i]) < 1e-12) return { found: seen / n, rms: NaN };
    for (let r = 0; r < 4; r++) {
      if (r === i) continue;
      const f = m[r][i] / m[i][i];
      for (let j = i; j < 5; j++) m[r][j] -= f * m[i][j];
    }
  }
  const c = m.map((row, i) => row[4] / row[i]);
  let sum = 0;
  at.forEach((side, k) => {
    if (!Number.isFinite(side)) return;
    const u = k / n;
    sum += (side - (c[0] + u * (c[1] + u * (c[2] + u * c[3])))) ** 2;
  });
  return { found: seen / n, rms: Math.sqrt(sum / seen) };
}

/** How whole the side of a nozzle's ink is. The nozzle stands at { x, y } in the picture, `r` device pixels wide from its
 * middle to its radius. Out from the middle, in every direction three degrees apart, the ink ends where the colour has
 * parted from the middle's by an eighth of the middle's light: `out`, in the nozzle's radii, 2.4 at the most. `dent` is the
 * most that it ends nearer in one direction than on both sides of it, within twelve degrees to either hand, and than it
 * ends in most directions. (So what goes out further is no matter: the stream on its one side, and the ink of another that
 * passes by.) null where the middle is dark or the nozzle stands half out of the picture. On Sat 26 Dec 2026 a nozzle whose
 * every texel asked for its own line had dents of a fifth of its radius and more while its jet blew. */
export function measureNozzleSide({ width, height, rgba }, { x, y, r }) {
  if (!(x - 2.4 * r > 1 && y - 2.4 * r > 1 && x + 2.4 * r < width - 2 && y + 2.4 * r < height - 2)) return null;
  const at = (px, py) => {
    const i = Math.floor(px), j = Math.floor(py), fx = px - i, fy = py - j, k = 4 * (j * width + i), w = 4 * width;
    return [0, 1, 2].map(c => (1 - fy) * ((1 - fx) * rgba[k + c] + fx * rgba[k + 4 + c]) + fy * ((1 - fx) * rgba[k + w + c] + fx * rgba[k + w + 4 + c]));
  };
  const mid = at(x - 0.5, y - 0.5), light = Math.max(...mid);
  if (light < 90) return null;
  const out = Array.from({ length: 120 }, (_, i) => {
    const a = i * Math.PI / 60, u = Math.cos(a), v = Math.sin(a);
    let s = 0.3 * r;
    while (s < 2.4 * r && at(x - 0.5 + s * u, y - 0.5 + s * v).every((c, k) => Math.abs(c - mid[k]) < light / 8)) s += 0.5;
    return s / r;
  });
  const beside = (i, way) => Math.max(...[1, 2, 3, 4].map(k => out[(i + way * k + 120) % 120]));
  const near = out.filter(s => s < 1.9).sort((a, b) => a - b), usual = near.length ? near[near.length >> 1] : 0;
  return { out, dent: Math.max(0, ...out.map((s, i) => Math.min(beside(i, 1), beside(i, -1), usual) - s)) };
}

/** Of a layer of light (one level of 255 a pixel, rows from the top) the pairs of pixels, side by side (`down` 0) or one over
 * the other (1), of which one is lit by 40 levels or more: [x, y, down, at once], the last whether the light goes from the
 * one to the other at once, by 40 levels or more and three times as much as between the pixels on both sides of the two. A
 * soft side a few pixels wide has no such step; light that is cut along a line has one in every row that the line crosses. */
export function lightSteps({ width, height, levels }) {
  const pairs = [];
  for (let y = 2; y < height - 2; y++) for (let x = 2; x < width - 2; x++) {
    const i = y * width + x;
    for (const down of [0, 1]) {
      const by = down ? width : 1, a = levels[i], b = levels[i + by];
      if (a < 40 && b < 40) continue;
      const step = Math.abs(a - b);
      pairs.push([x, y, down, step >= 40 && step > 3 * Math.max(Math.abs(levels[i - by] - a), Math.abs(levels[i + 2 * by] - b))]);
    }
  }
  return pairs;
}

// `ribs`: the profiles (rows, columns and both diagonals) that hold a stream's steps as a train of even ridges.
// `sides`: how steep the ink's sides are.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const path of process.argv.slice(2)) {
    const picture = decodePng(readFileSync(path));
    console.log(JSON.stringify({ ...measureJetBands(picture), ribs: measureJetRibs(picture), sides: measureInkSides(picture) }));
  }
}
