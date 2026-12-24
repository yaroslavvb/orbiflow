import { section, errors, ok, openBare, rest, waitFrames, base } from '../harness.mjs';

// His note of Tue 22 Dec 2026, of oo in the Quotient with the scissors on: "It's not showing the patterns view … the
// surface visualization, is completely black in the right pane". With the scissors on both pictures are up. The class:
// every surface that wears its print, with either picture in front, and the screens where the small pane is put away.
const HIS = 'k=oo&p=aAc.cbB&c=2_0_1_o0/2_0.139_2_o1/3.6_0.361_3&print=quotient&marks=0&eye=-0.522_-0.74_1_0.449&sv=double';
const PAINTED = [['oo, his view', HIS], ['ooo', 'k=ooo&print=quotient'], ['o', 'k=o&print=quotient'], ['**', 'k=**&print=quotient'], ['2222', 'k=2222&print=chain'], ['3333', 'k=3333&print=quotient']];

/** Of a box of the page: the share of it that is not its ground, and of that the share that has a colour. */
async function look(page, sel) {
  const png = (await (await page.$(sel)).screenshot()).toString('base64');
  return page.evaluate(async (src) => {
    const im = new Image(); im.src = 'data:image/png;base64,' + src; await im.decode();
    const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = im.width; c.height = im.height; x.drawImage(im, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data, seen = new Map(); let n = 0, dyed = 0;
    for (let i = 0; i < d.length; i += 28) {
      const k = (d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | d[i + 2] >> 3; seen.set(k, (seen.get(k) || 0) + 1); n++;
      if (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 40) dyed++;
    }
    const ink = 1 - Math.max(...seen.values()) / n;
    return { ink, dyed: dyed / n / Math.max(ink, 1e-6) };
  }, png);
}
/**
 * How much of the figure is green, by the stage's own canvas, at the size that it has without the scissors: with them it is seen from a twentieth farther off, for the pieces to have room.
 * (Until Thu 24 Dec 2026 it was the green in the box beside the blue. The shape that he looks at is the one that is cut since then, its pieces stand apart, and through the open neck one sees into the blue one.)
 */
const greenOf = (page) => page.evaluate(() => {
  const S = window.orbiflow.stage, c = S.canvas, o = document.createElement('canvas'), x = o.getContext('2d');
  S.dropLast?.(); S.expose({ ...S.view }); o.width = c.width; o.height = c.height; x.drawImage(c, 0, 0);
  const d = x.getImageData(0, 0, o.width, o.height).data; let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 40 && d[i + 1] > d[i + 2]) n++;
  return n * S.pose.radius ** 2;
});
const pct = (v) => (100 * v).toFixed(0) + '%';

section('his note of Tue 22 Dec 2026: with the scissors on, the small pane beside a painted surface has its picture', async () => {
  const err0 = errors.length;
  const { ctx, page } = await openBare({ viewport: { width: 1512, height: 900 }, colorScheme: 'dark' }, HIS + '&tab=surface&dec=0');
  await rest(page); await waitFrames(page, 6);
  const whole = await greenOf(page);
  for (const [name, hash] of PAINTED) for (const tab of ['surface', 'pattern']) {
    await page.goto('about:blank'); await page.goto(`${base}#${hash}&dec=1&tab=${tab}`);
    await page.waitForFunction(() => !!window.orbiflow?.state?.().sig); await rest(page); await waitFrames(page, 6);
    const small = await look(page, '.slot-small');
    ok(small.ink > 0.1, `${name}, the ${tab} in front: the small pane is drawn`, `(${pct(small.ink)} of it)`);
    if (name !== PAINTED[0][0] || tab !== 'surface') continue;
    // (the white cuff at its neck lies on a thirtieth of it)
    const worn = await greenOf(page);
    ok(whole > 0 && worn > 0.9 * whole, 'the scissors take no paint off the green handle', `(${pct(worn / whole)} of its green is there beside the cuffs)`);
    const at = await (await page.$('.slot-small')).boundingBox(), x = at.x + at.width / 2, y = at.y + at.height / 2;
    const view = () => page.evaluate(() => window.orbiflow.state().address), was = await view();
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 40, y + 15, { steps: 6 }); await page.mouse.up();
    await rest(page);
    ok((await view()) !== was, 'a hand slides the small pattern');
  }
  await ctx.close();
  const phone = await openBare({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true, colorScheme: 'dark' }, HIS + '&dec=1&tab=surface');
  await rest(phone.page); await waitFrames(phone.page, 6);
  const worn = await look(phone.page, '.slot-main');
  ok(worn.dyed > 0.5, 'on a phone on its side, where the small pane is put away, the surface is painted too', `(${pct(worn.dyed)})`);
  await phone.ctx.close();
  ok(errors.length === err0, 'no console errors', errors.slice(err0).join(' | '));
});
