import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, open } from '../harness.mjs';

// A handle of the zipped body reaches 0.6 of the ball's radius out of it, and leans down on the screen. Until Wed 30 Dec 2026 the eye of the patch reckoned with cone points and corners alone, and the lowest handle of oo, ooo and oof lay behind the strip of keys as the zip was done;
// in Spacesheep's frame the window's edge cut the left one of oooo (src/zip-room.js, which node holds to every surface and pane: test/zip-room.test.js; his ask of Sat 26 Dec, "go through requests and keep improving the main orbiflow app").
/** What lies over the pane, and is no part of the body: the strip and the keys, the name on the ground, the pieces' words, and what says that programs are being made. It keeps its place, and is not seen. */
const FURNITURE = '#zip-nav, .guest > .guest-keys, .zip-name, #zip-labels, #zip-cap, [id^="shader-progress"], .toast';

section('the whole body of Zip it up is in sight on each of his screens and in Spacesheep\'s frame, at every step: no handle under the strip of keys, and none past the window\'s edge', async () => {
  const err0 = errors.length, out = [], leaps = [], under = [], said = [], beside = [];
  for (const id of ['laptop', 'ipad-chrome', 'pixel-10', 'pixel-9', 'laptop-frame', 'ipad-frame']) {
    const { ctx, page: P } = await open({ ...contextOf(pickDevices(id)[0], { colorScheme: 'dark' }), deviceScaleFactor: 1 }, 'k=oo&tab=surface&gk=zip&zip=99', true, true);
    await P.addStyleTag({ content: `:is(${FURNITURE}), :is(${FURNITURE}) * { visibility: hidden !important; }` });
    for (const sig of ['oo', 'ooo', 'oooo', 'oof']) {
      await P.evaluate((h) => { location.hash = h; }, `k=${sig}&tab=surface&gk=zip&zip=99`);
      // (and the Surface's own figure has gone from under it)
      await P.waitForFunction((sig) => { const z = window.orbiflow.zip.state(); return z.open && z.drawn && z.pos === z.steps && !z.busy && !document.getElementById('zip-stage').style.opacity && document.getElementById('c3').style.opacity === '0' && window.orbiflow.state().address.includes(`k=${sig}&`); }, sig, { timeout: 30000 }).catch(() => null);
      await waitFrames(P, 3);
      const at = `${sig} on ${id}`, { steps, pre } = await P.evaluate(() => { const { steps, pre } = window.orbiflow.zip.state(); return { steps, pre }; }), eyes = new Set();
      // by the picture first, as the zip is done: nothing but the ground where the strip and its keys stand
      const nav = await P.evaluate(() => { const c = document.getElementById('zipc').getBoundingClientRect(), { top } = document.getElementById('zip-nav').getBoundingClientRect(); return { x: c.left, y: top, width: c.width, height: c.bottom - top }; });
      const px = await P.evaluate(async (b64) => {
        const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
        const o = document.createElement('canvas'); o.width = img.width; o.height = img.height; const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
        const { data } = g.getImageData(0, 0, img.width, img.height), corner = 4 * (img.width * (img.height - 2) + 2), ground = data.slice(corner, corner + 3); let n = 0;
        for (let i = 0; i < data.length; i += 4) if (Math.max(...ground.map((v, k) => Math.abs(v - data[i + k]))) > 40) n++;
        return n;
      }, (await P.screenshot({ clip: nav })).toString('base64'));
      if (px > 0) under.push(`${at}: ${px} px`);
      for (let k = steps; k > pre; k--) {
        const { room, eye } = await P.evaluate((k) => { window.orbiflow.zip.to(k); const { room, eye } = window.orbiflow.zip.state(); return { room, eye }; }, k);
        eyes.add(eye); said.push(Math.min(...room)); if (Math.min(...room) < 5) out.push(`${at} at step ${k} of ${steps}: ${room.map((v) => v.toFixed(0)).join(', ')} px left under it, over it, to its left and to its right`);
      }
      if (eyes.size !== 1) leaps.push(`${at}: ${[...eyes].map((e) => e.toFixed(3)).join(', ')}`);
    }
    // the picture takes the whole window, and gives it back: the canvas keeps its size, and what is open of it does not
    if (id === 'laptop-frame') for (const [on, words] of [[true, 'the whole window'], [false, 'the window with its controls']]) {
      await P.evaluate((on) => window.orbiflow.setFull(on), on); await waitFrames(P, 3);
      const { x, middle } = await P.evaluate((on) => { const c = document.getElementById('zipc').getBoundingClientRect(); return { x: window.orbiflow.zip.state().ball.c[0], middle: (on ? c.width : document.querySelector('main.app').getBoundingClientRect().left - c.left) / 2 }; }, on);
      if (Math.abs(x - middle) > 1) beside.push(`${words}: the ball stands at ${x} for ${middle}`);
    }
    await ctx.close();
  }
  ok(said.length > 100 && out.length === 0, 'at each step from the first ball on all of the body is 5 px and more from the strip, from the pane\'s top and from both edges of what is open', out.length ? out.slice(0, 6).join('; ') : `(${said.length} pictures, ${Math.min(...said).toFixed(0)} px at the least)`);
  ok(leaps.length === 0, 'and the eye stands still from step to step', leaps.slice(0, 6).join('; '));
  ok(under.length === 0, 'by the picture there is nothing but the ground behind the strip as the zip is done', under.slice(0, 6).join('; '));
  ok(beside.length === 0, 'and where the picture takes the whole window, and gives it back, the ball stands in the middle of what is open at once', beside.join('; '));
  ok(errors.length === err0, 'no error on the page through it', errors.slice(err0, err0 + 4).join(' | '));
}, 16);
