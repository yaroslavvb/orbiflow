import { contextOf, pick } from '../../lib/devices.mjs';
import { errors, ok, openBare, section, waitFrames } from '../harness.mjs';

// His notes of Tue 22 Dec 2026: 12:28 ("for the triple O the pattern is not being used") and 12:02 ("maybe change the orientation so
// that you need to do less rotation in the end"). The middle of the picture, clear of the rail and the keys, 80 by 80.
// (Since Thu 24 Dec 2026 every surface opens so, src/open-unfold.js, and the edges of the tiles stay on the pattern at its end: they are put away here where the end is set beside the Pattern's own picture)
async function picture(page) {
  const png = await page.locator('#slot-main').screenshot({ scale: 'css' });
  return page.evaluate(async (data) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + data;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 80;
    const ctx = canvas.getContext('2d'), side = 0.5 * Math.min(img.width, img.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 80, 80);
    return Array.from(ctx.getImageData(0, 0, 80, 80).data);
  }, png.toString('base64'));
}
const apart = (a, b) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / (0.75 * a.length);

section('ooo and the hyperbolic pillows unfold in the print they wear, by copies of the tile, and end on the pattern without a turn', async () => {
  const err0 = errors.length;
  // (still: at this view the open tile already lies where the pattern has it, so that its last way is no way at all)
  for (const [sig, form, device, print, view, still] of [
    ['ooo', 'triple', 'laptop', 'weave', '', false], ['ooo', 'triple', 'pixel-10', 'quotient', '', false],
    // (strong Twists shear the tile: its copies' ink has to be read pixel by pixel, not mixed from the corners of its triangles)
    ['ooo', 'triple', 'laptop', 'quotient', '&p=aAd.bBe.cCf.def&c=1.4_0.3_1_o0/3_-0.25_2_o1/2_0.1_3_o2/4.68_0.4_0/2.88_-0.35_0/4.32_0.2_0', false],
    ['3333', 'hyp-pillow', 'laptop', 'weave', '', true], ['2223', 'hyp-pillow', 'pixel-10', 'weave', '', true],
    ['237', 'hyp-pillow', 'laptop', 'weave', '&v=0.2_-0.1_0.7', false],
  ]) {
    const { ctx, page } = await openBare(contextOf(pick(device)[0]), `k=${sig}&print=${print}&tab=surface&unf=0&sv=${form}${view}`);
    try {
      const to = async (j) => { await page.evaluate((x) => window.orbiflow.unfold.to(x), j); await waitFrames(page, 4); };
      const read = () => page.evaluate(() => {
        const u = window.orbiflow.unfold.state();
        return { j: u.j, lead: u.lead, worn: u.print, print: window.orbiflow.state().print, stop: u.stop, tile: u.tile, mode: document.getElementById('work').dataset.torus, shown: u.shown, drawn: u.own && u.open && u.drawn && u.solid && u.nonFinite === 0 };
      });
      const bad = [], seen = {}, out = [], all = await page.evaluate(() => { const { a, out } = window.orbiflow.unfold.state(); return a + (1 - a) * out; }), just = all - 1e-5, then = all + 1e-5;
      for (const j of [0, 0.25, 0.5, 0.6, 0.75, just, then, 0.95, 0.999, 1, 0.75]) {
        await to(j);
        const s = await read(), back = seen[j];
        out.push(s.shown);
        if (!(s.drawn && s.j === j && s.lead === 'petals' && s.worn === print && s.print === print && s.mode === (j === 1 ? 'tiled' : 'paint'))) bad.push(s);
        if (j === 1) { await page.waitForTimeout(500); seen.edged = await picture(page); await page.evaluate(() => { document.getElementById('c3').style.visibility = 'hidden'; }); }
        seen[j] = await picture(page);
        if (j === 1) await page.evaluate(() => { document.getElementById('c3').style.visibility = ''; });
        // (four frames after a leap from the end, on purpose: a press on the rail shows the copies as they are there, and nothing of the end over them. For a day, till Tue 29 Dec 2026, that took 420 ms to go: src/torus-print.js, GONE_BY)
        if (back) ok(apart(back, seen[j]) < 1, `${sig} on ${device}: on its way back the same picture stands at the same place`, String(apart(back, seen[j])));
      }
      const told = await page.evaluate(() => window.orbiflow.unfold.state().told);
      ok(told.fold === 'petals' && told.geo === 'h' && !told.endless && !told.far, `${sig}: the view tells the card behind the ⓘ that it is cut open, and that it is of the hyperbolic plane`, JSON.stringify(told));
      ok(!bad.length, `${sig} on ${device}: ${print} stays on the figure through the opening, the tile and its copies`, JSON.stringify(bad));
      ok(apart(seen[0.5], seen[then]) > 4 && out[2] <= 1 && out[3] > 1 && out[4] > out[3] && out[5] > out[4] && out[10] === out[4], `${sig} on ${device}: copies of the tile come one after another`, JSON.stringify([apart(seen[0.5], seen[then]), ...out]));
      // (where they are all out the pattern itself takes the picture over from the tile and its copies: a tile that wore another part of it, or lay askew, would jump there)
      ok(apart(seen[just], seen[then]) < 1.2, `${sig} on ${device}: the copies, all landed, are the pattern that takes over from them`, String(apart(seen[just], seen[then])));
      // (from the end of Unfold over to the Pattern, which comes to the front as it stands there. Shut otherwise, Unfold has it where its surface opens again: src/page-open-hand.js, lead)
      await to(1);
      await page.click('#tab-pattern');
      await waitFrames(page, 5);
      await page.evaluate(() => window.orbiflow.waitShaders());      // (on a first visit the 2D canvas draws the pattern until its painter's programs are made, with other edges)
      await waitFrames(page, 2);
      const pattern = await picture(page), off = [then, 0.95, 0.999, 1].map((j) => apart(pattern, seen[j])), lined = apart(seen[1], seen.edged);
      // (the Quotient's edges are softer in the texture than on the Pattern's own canvas, and until the end the picture has the edges of its tiles)
      ok(off[2] < (print === 'quotient' ? 8 : 5) + lined && off[3] < 1 && lined > 0.05 && (!still || (off[0] < 5 + lined && off[1] < 5 + lined)), `${sig} on ${device}: it ends on the pattern itself${still ? ', where its copies already lay' : ''}, with the edges of its tiles over it`, JSON.stringify([...off, lined]));
    } finally { await ctx.close(); }
  }
  ok(errors.length === err0, 'no errors on the way', errors.slice(err0, err0 + 3).join(' | '));
});
