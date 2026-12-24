import { contextOf, pick } from '../../lib/devices.mjs';
import { errors, ok, openBare, pictured, state, waitFrames, section } from '../harness.mjs';

// Compare the picture independently of the transport's position. Use the
// centre, clear of the scrubber and guest buttons. A frozen image, blank
// plane or mirrored tile can otherwise pass every state assertion here.
async function picture(page) {
  const png = await page.locator('#slot-main').screenshot({ scale: 'css' });
  return page.evaluate(async data => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + data;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 80;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0.08*img.width, 0.15*img.height, 0.84*img.width, 0.65*img.height, 0, 0, 80, 80);
    return Array.from(ctx.getImageData(0, 0, 80, 80).data);
  }, png.toString('base64'));
}
const error = (a,b) => a.reduce((sum,v,i) => sum+Math.abs(v-b[i]),0) / (0.75*a.length);

section('Unfold on o takes the live donut through the tube and flat tile to the selected pattern and back', async () => {
  const err0 = errors.length;
  // Moving and static layers, including a shear, the mirrored six-phase
  // colouring and a hyperbolic disc. Rewind across both renderer handoffs.
  for (const [sig, lead, device, print, coat] of [
    ['o', 'torus', 'pixel-10', 'jets', 'jets'], ['o', 'torus', 'laptop', 'weave', 'weave'],
    ['o', 'torus', 'pixel-10', 'weave', 'plane'],
    // (its own figure is cut open from its front since Thu 24 Dec 2026: src/open-unfold.js)
    ['oo', 'petals', 'pixel-10', 'jets', 'jets'], ['oo', 'petals', 'laptop', 'weave', 'weave'],
    ['**', 'cylinder', 'pixel-10', 'jets', 'jets'], ['**', 'cylinder', 'laptop', 'weave', 'weave'],
  ]) {
    const plane = coat === 'plane';
    const view = sig === 'oo' ? '' : sig === 'o' ? '&e=1.6_0.32&v=0.39_-0.28_0.7&z=1.4'
      : print === 'jets' ? '&e=2&tc=p3.021.102.012_t6.0.0.1' : '&e=2&v=0.39_-0.28_0.7&z=1.4';
    const hash = `k=${sig}&print=${print}&tab=surface&unf=0` + view + (plane ? '&coat=plane' : '');
    const { ctx, page } = await openBare(contextOf(pick(device)[0]), hash);
    try {
      const before = await state(page), bad = [];
      const read = () => page.evaluate(() => {
        const O = window.orbiflow, u = O.unfold.state(), stage = document.getElementById('stage2');
        const scrub = document.getElementById('unf-scrub'), box = scrub.getBoundingClientRect();
        return {
          j: u.j, lead: u.lead, layer: u.print, print: O.state().print, stop: u.stop, t: u.t, tile: u.tile,
          mode: document.getElementById('work').dataset.torus, slot: stage.parentElement.id,
          reachable: scrub.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)),
          open: u.open && u.drawn, finite: u.nonFinite === 0, solid: u.solid, lines: u.cross?.lines,
        };
      });
      // Use the scrubber's events, including release, so the transition out of the full pattern
      // has to restore the off-screen stage while the Unfold controls are still in charge.
      const still = coat === 'weave';
      let tile, edge, end;
      for (const j of [0, 0.25, 0.5, 0.75, ...(still ? [0.999] : []), 1, 0.75, 0.5, 0]) {
        await page.locator('#unf-range').evaluate((range, position) => {
          range.value = String(position);
          range.dispatchEvent(new Event('input', { bubbles: true }));
          range.dispatchEvent(new Event('change', { bubbles: true }));
        }, j);
        await waitFrames(page, 4);
        if (j === 0.5 && !tile && !plane) {
          await pictured(page);
          tile = await picture(page);
          if (!still) {
            await page.waitForTimeout(350);
            const change = error(tile, await picture(page));
            ok(change > 0.2, 'Jets keeps moving while the journey rests on the tile', String(change));
          }
        }
        if (j === 0.999) { edge = await picture(page); continue; }
        // (the stage's last picture goes from over the Pattern in .34 s: torus-print.js, edgesOver)
        if (j === 1 && still) { await page.waitForTimeout(500); end = await picture(page); }
        const s = await read(), tiled = !plane && j === 1;
        const phase = j === 0 ? s.stop === 'surface' : j === 0.25 ? s.t === 0.5
          : j === 0.5 ? s.stop === 'tile' : j === 0.75 ? s.tile === 0.5 : s.stop === 'pattern';
        if (!(s.open && s.j === j && phase && s.reachable && s.finite && s.solid && s.lines === 0 && s.lead === lead
            && s.layer === coat && s.print === print && s.mode === (plane ? 'plane' : tiled ? 'tiled' : 'paint')
            && s.slot === (tiled ? 'slot-main' : 'slot-small'))) bad.push({ at: j, ...s });
      }
      ok(!bad.length, `${device}, ${coat} follows the ${lead}, tile and copies in both directions`, JSON.stringify(bad));
      await page.evaluate(() => window.orbiflow.unfold.close());
      await waitFrames(page, 5);
      const closed = await state(page);
      await page.click('#tab-pattern'); await waitFrames(page, 5);
      if (still) {
        const pattern = await picture(page);
        const diff = [tile, edge, end].map(frame => error(pattern, frame));
        ok(diff[0] > 4 && diff[1] < 5 && diff[2] < 1, 'the flat tile reaches Pattern at its actual position and scale', JSON.stringify(diff));
      }
      const back = await state(page), active = await page.locator('#slot-main > #stage2:not([inert])').isVisible();
      ok(closed.main === 'surface' && closed.surfacePrint === coat && back.main === 'pattern' && active && !back.surfacePrint
          && back.print === print && back.zoom === before.zoom && back.chart === before.chart,
        `${coat} returns to the same surface coating and the original flat print and camera`, back.address);
    } finally { await ctx.close(); }
  }
  ok(errors.length === err0, 'no errors during the live donut journey', errors.slice(err0, err0 + 3).join(' | '));
});
