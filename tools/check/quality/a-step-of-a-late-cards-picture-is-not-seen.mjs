import { pick as pickDevices } from '../../lib/devices.mjs';
import { pictureOf } from '../../lib/stepped-page.mjs';
import { section, errors, ok } from '../harness.mjs';
import { steppedAt } from '../helpers/stepped-at.mjs';
import { SOFTER, softest } from '../../../src/plan-late.js';

// "I'm looking at, 2222 on my iPad, and I see significant jitteriness" (Mon 28 Dec 2026, 15:13): with the device warm its card needed 19.5 ms
// for a picture of the Jets with every generator turning time round. A card that is late gets a softer picture since then, a step at a time
// (src/plan-late.js, SOFTER: fewer pixels, then ink on a coarser grid), by his yes of Fri 25 Dec; and "I don't want to have these sharp transitions
// between qualities while I'm looking at the picture" (Mon 7 Dec, 21:55) holds for each. When a step is taken is played in test/late-card.test.js.
// Here, on every kind of view and device, at rest and under a hand: the picture has the pixels that the step says, and the one in which a step is
// taken shows what the same picture shows without it.

/** The light of a picture by squares, so many across: what an eye takes in of it, whatever the size of the canvas. (Read between the pixels, at the same places of the picture for every size: by whole pixels the edge of a square lies elsewhere in a smaller one.) */
function squaresOf({ w, h, px }, across = 160, fine = 6) {
  const down = Math.round((across * h) / w), nx = across * fine, ny = down * fine, out = new Float64Array(across * down), light = (x, y) => { const i = 4 * (y * w + x); return 0.3 * px[i] + 0.6 * px[i + 1] + 0.1 * px[i + 2]; };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = Math.max(0, Math.min(w - 1.001, ((i + 0.5) * w) / nx - 0.5)), y = Math.max(0, Math.min(h - 1.001, ((j + 0.5) * h) / ny - 0.5)), X = Math.floor(x), Y = Math.floor(y), u = x - X, v = y - Y;
    out[Math.floor(j / fine) * across + Math.floor(i / fine)] += ((1 - v) * ((1 - u) * light(X, Y) + u * light(X + 1, Y)) + v * ((1 - u) * light(X, Y + 1) + u * light(X + 1, Y + 1))) / (fine * fine);
  }
  return out;
}
const apart = (a, b) => { const d = a.map((x, k) => Math.abs(x - b[k])).sort((x, y) => x - y); return { mean: d.reduce((s, x) => s + x, 0) / d.length, most: d[Math.floor(0.995 * d.length)] }; };
const REVERSED = 'k=2222&e=01.32_2_0_0&print=jets&tc=t2.r0.r0.r0', SLOW = { period: 240, span: 0.07 }, FAST = { period: 48, span: 0.28 };

section('his note of Mon 28 Dec 2026, 15:13 ("2222 on my iPad, and I see significant jitteriness"), and his yes of Fri 25 Dec to a softer picture where the card cannot keep up: a step of it has the pixels that it says, and the picture in which it is taken, there or back, is the same one', async () => {
  const err0 = errors.length, [ipad, laptop, pixel] = pickDevices('ipad-chrome,laptop,pixel-9'), sizes = [], rows = [], said = [];
  for (const [name, hash, device, sway] of [
    ['2222 with every generator turning time round, the iPad', REVERSED, ipad, null], ['the same under a slow hand', REVERSED, ipad, SLOW],
    ['3333 on the disc under a quick one', 'k=3333&chart=disc&print=jets', ipad, FAST], ['432 on the globe, the laptop', 'k=432&print=jets', laptop, null],
    ['∗642 on the band, the laptop', 'k=*642&chart=band&print=jets', laptop, null], ['3333 on the Pixel 9 under a slow hand', 'k=3333&print=jets', pixel, SLOW],
  ]) {
    const pages = [await steppedAt(device, hash, 'tier=0'), await steppedAt(device, hash, 'tier=0')], [a, b] = pages.map((p) => p.page), last = softest({ isPhone: device === pixel });
    for (const page of [a, b]) await page.evaluate(async (sway) => { const S = window.__step; await S.frames(200); if (sway) S.hand = S.sway(sway); await S.frames(20, S.hand ? () => S.hand() : null); }, sway);
    const take = (page, step) => page.evaluate((step) => { window.orbiflow.knobs.force({ 'fluid.softer': step }); }, step);
    const next = async (page) => pictureOf(page, { hand: !!sway }), go = (page, n) => page.evaluate((n) => { const S = window.__step; return S.frames(n, S.hand ? () => S.hand() : null).then(() => 0); }, n);
    let whole = 0; const here = [];
    for (const [from, to] of [...SOFTER.slice(1, last + 1).map((_, k) => [k, k + 1]), [last, last - 1]]) {
      const before = await next(a); await next(b);
      await take(b, to);
      const A = await next(a), B = await next(b);
      if (!before || !A || !B) { rows.push(`${name}, ${from} to ${to}: no picture was drawn`); break; }
      whole ||= A.w;
      if (Math.abs(B.w / whole - SOFTER[to].size) > 0.015) sizes.push(`${name}, step ${to}: ${B.w} px of ${whole}`);
      const step = apart(squaresOf(A), squaresOf(B)), itself = apart(squaresOf(before), squaresOf(A));
      here.push(`${from} to ${to}: ${step.mean.toFixed(2)}, ${step.most.toFixed(1)} at the most, and ${itself.mean.toFixed(2)}, ${itself.most.toFixed(1)} by itself`);
      // (levels of 255 by squares of 8 px: a difference of one is under what an eye can tell in a picture that stands. The most that a step changed on six views is .32,
      // and 2.4 in the two hundredth square)
      if (!(step.mean < Math.max(0.4, 0.5 * itself.mean) && step.most < Math.max(3, itself.most))) rows.push(`${name}, ${here.at(-1)}`);
      await take(a, to);
      for (const page of [a, b]) await go(page, 6);
    }
    for (const { ctx } of pages) await ctx.close();
    said.push(`${name}: ${here.join('; ')}`);
  }
  ok(sizes.length === 0 && said.length === 6, `a softer picture has ${SOFTER.slice(1).map((s) => s.size).join(', ')} of the width of the whole one, on an iPad, the laptop and a phone, at rest and in motion`, sizes.join('; '));
  ok(rows.length === 0, 'the picture in which a step is taken shows what it shows without the step, by squares of 8 px, there and back', (rows.length ? rows : said).join('\n      '));
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
}, 40);
