import { pick as pickDevices } from '../../lib/devices.mjs';
import { pictureOf, picturesApart, sharpnessOf } from '../../lib/stepped-page.mjs';
import { section, errors, ok } from '../harness.mjs';
import { HIS_3333 } from '../helpers/his-3333.mjs';
import { HIS_632 } from '../helpers/his-632.mjs';
import { steppedAt } from '../helpers/stepped-at.mjs';

section('his note of Fri 11 Dec 2026, 17:57 ("When the quality setting drops, and the meter flags ghosting, well, this should be fixed. Maybe the quality should drop gradually"), and of Mon 7 Dec, 14:31 ("I don\'t want to have these sharp transitions between qualities while I\'m looking at the picture"): the quality\'s step in the middle of a drag is not seen, nor the end of a drag', async () => {
  const err0 = errors.length, [ipad, pixel] = pickDevices('ipad-chrome,pixel-9');
  // Two pages under one hand; at one frame the second goes to the lower quality. How far the two are apart then, and in
  // the frame after it (a flow that from there on takes every second step shows it there), is the step alone, and beside
  // it what the drag itself changes in a frame.
  const SLOW = { period: 240, span: 0.1 }, FAST = { period: 48, span: 0.42 };
  // (a hand goes so many pixels however wide the picture is: these are parts of the iPad's picture as it was when they
  // were chosen, 923 CSS px, and it is the whole window since his notes of Fri 11 Dec 2026, 16:38 and 18:24)
  const handOf = (device, sway) => ({ ...sway, span: device === ipad ? sway.span * 923 / device.viewport.width : sway.span });
  const rows = [], said = [];
  for (const [name, hash, sway, most, device = ipad, from = 0] of [
    ['Jets on the disc, slow', 'k=3333&chart=disc&print=jets&tc=t3.1.0.0', SLOW, 0.1], ['Jets in Klein\'s disc, slow', 'k=3333&chart=klein&print=jets&tc=t3.1.0.0', SLOW, 0.3],
    ['Jets in the half-plane, slow', HIS_3333 + '&tc=t3.1.0.0', SLOW, 0.1], ['Jets on 632, slow', HIS_632 + '&tc=t6.1.2', SLOW, 0.1],
    ['Jets in the half-plane, fast', HIS_3333 + '&tc=t3.1.0.0', FAST, 0.1], ['Jets on the disc, fast', 'k=3333&chart=disc&print=jets&tc=t3.1.0.0', FAST, 0.1],
    ['Jets on the globe, slow', 'k=332&chart=globe&print=jets&tc=t3.1.2', SLOW, 0.25], ['Jets on the globe, fast', 'k=332&chart=globe&print=jets&tc=t3.1.2', FAST, 0.1],
    // (and the other prints, whose shutter went from two passes to one with the step: so many copies of the picture)
    ['Voronoi on 23∞, fast', 'k=23i&chart=disc&print=chain', FAST, 0.4], ['Voronoi in the half-plane, fast', 'k=3333&chart=uhp&print=chain', FAST, 0.4], ['Scrolls, fast', 'k=3333&chart=disc&print=scrolls', FAST, 0.1],
    ['Commas, fast', 'k=3333&chart=disc&print=drops', FAST, 0.1], ['Pebbles, fast', 'k=3333&chart=disc&print=pebbles', FAST, 0.1], ['Clocks, fast', 'k=3333&chart=disc&print=clocks', FAST, 0.1], ['Weave on 333, fast', 'k=333&print=weave', FAST, 0.1],
    ['Voronoi on the stereographic sphere, fast', 'k=532&chart=stereo&print=chain', FAST, 0.1], ['Voronoi in Peirce\'s square, fast', 'k=532&chart=peirce&print=chain', FAST, 0.1],
    // (a phone goes down to a third quality, which has no sparks: they fade)
    ['Jets in the half-plane on the Pixel 9, slow, to the third quality', HIS_3333 + '&tc=t3.1.0.0', SLOW, 0.1, pixel, 1], ['Jets on 632 on the Pixel 9, slow, to the third', HIS_632 + '&tc=t6.1.2', SLOW, 0.1, pixel, 1],
    ['Voronoi on the Pixel 9, fast', 'k=3333&chart=disc&print=chain', FAST, 0.1, pixel], ['Voronoi on the Pixel 9, fast, to the third', 'k=3333&chart=disc&print=chain', FAST, 0.1, pixel, 1],
  ]) {
    const pages = [await steppedAt(device, hash, `tier=${from}`), await steppedAt(device, hash, `tier=${from}`)];
    for (const { page } of pages) await page.evaluate(async (sway) => { const S = window.__step; await S.frames(90); S.hand = S.sway(sway); await S.frames(20, () => S.hand()); }, handOf(device, sway));
    let before = await pictureOf(pages[0].page, { hand: true });
    const alike = picturesApart(before, await pictureOf(pages[1].page, { hand: true })).mean;
    await pages[1].page.evaluate((to) => { window.orbiflow.perf.tier(to); }, from + 1);
    const at = [];
    for (let k = 0; k < 2; k++) {
      const a = await pictureOf(pages[0].page, { hand: true }), b = await pictureOf(pages[1].page, { hand: true });
      if (!before || !a || !b) { rows.push(`${name}${k ? ', the frame after it' : ''}: no picture was drawn in ${!before ? 'the frame before the step' : !a ? 'the frame as it was' : 'the frame of the step'}`); before = a; continue; }
      at.push({ step: picturesApart(a, b).mean, motion: picturesApart(before, a).mean, sharper: sharpnessOf(b) / sharpnessOf(a) - 1 });
      before = a;
    }
    for (const { ctx: xc } of pages) await xc.close();
    const tell = (x) => `${x.step.toFixed(2)} of ${x.motion.toFixed(1)}, ${(100 * x.sharper).toFixed(1)} %`;
    said.push(`${name}: ${at.map(tell).join(', then ')}`);
    if (alike > 0.02) rows.push(`${name}: the two pages were ${alike.toFixed(2)} apart before the step`);
    // (On Sat 19 Dec 2026 the step changed nothing in the Jets on the disc. Since Thu 24 Dec a tablet at the second quality draws
    //  a long smear from a picture of .62 of the size, for his iPad lost 6 of a hundred pictures there under a quick finger, and 16 on the band: that is 4.2 parts in a
    //  hundred softer, and 4.7 in the plain fluid of Sat 26 Dec. Since Sat 2 Jan 2027 the ink is read
    //  sharp, and it is 5.1: .587 before the step and .557 after it, where the page before had .574 and .546, so that every picture is sharper than it was. The drag itself changes the sharpness by up to 10 from one frame to the next)
    at.forEach((x, k) => { if (!(x.motion > 0.5 && x.step <= most * x.motion && Math.abs(x.sharper) <= 0.055)) rows.push(`${name}${k ? ', the frame after it' : ''}: the step changes ${x.step.toFixed(2)} levels where the drag changes ${x.motion.toFixed(2)} in a frame, and the picture is ${(100 * x.sharper).toFixed(1)} % sharper`); });
  }
  ok(rows.length === 0 && said.length === 21, 'at the iPad\'s size and the Pixel 9\'s the frame in which the quality steps down in a drag, and the one after it, differ from the same frames without the step by a small part of what the drag itself changes, and are as sharp, within 5.5 in a hundred: the Jets on each chart, on the plane and on the globe, and every print that is laid over the step of a frame',
    rows.length ? rows.join('; ') : `(levels that the step changes, of what a frame of the drag changes, and the change of sharpness: ${said.join('; ')})`);

  // The end of a drag: a hand that goes evenly and then stands. The last moving frame and the first still one.
  const ends = [], heard = [];
  for (const [name, hash] of [['the half-plane', HIS_3333], ['the half-plane, a third', HIS_3333 + '&tc=t3.1.0.0'], ['the disc', 'k=3333&chart=disc&print=jets']]) {
    for (const px of [2, 8]) {
      const { ctx: xc, page: P } = await steppedAt(ipad, hash, 'tier=0');
      // (the shutter closes about ten frames after the hand has stopped: the page follows a hand through a filter)
      const [w, s] = await P.evaluate(async (px) => {
        const S = window.__step, s = [];
        await S.frames(90);
        const r = document.getElementById('c2').getBoundingClientRect(), step = px / (r.width * window.devicePixelRatio);
        let i = 0;
        S.hand = () => { S.pointer(i ? 'pointermove' : 'pointerdown', 0.4 + step * Math.min(i, 14), 0.55); i++; };
        await S.frames(13, () => S.hand());
        for (let k = 0; k < 16; k++) s.push(await S.sharp(() => S.hand()));
        return [r.width, s];
      }, px);
      await xc.close();
      const jump = Math.max(...s.slice(1).map((v, k) => v / s[k] - 1));
      heard.push(`${name} at ${px} px a frame ${(100 * jump).toFixed(1)} %`);
      if (!(w > 600 && jump <= 0.125)) ends.push(`${name}, ${px} px a frame: one frame is ${(100 * jump).toFixed(1)} % sharper than the frame before (${s.map((v) => (100 * v / s[0]).toFixed(0)).join(' ')} of a hundred)`);
    }
  }
  ok(ends.length === 0 && heard.length === 6, 'and a drag that slows to a stand gives its picture back a little at a time: no frame is an eighth sharper than the one before it', ends.length ? ends.join('; ') : `(the sharpest step: ${heard.join('; ')})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 12);
