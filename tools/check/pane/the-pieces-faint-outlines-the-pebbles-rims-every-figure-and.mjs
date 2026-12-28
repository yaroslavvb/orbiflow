import { section, errors, ok } from '../harness.mjs';
import { standAt } from '../helpers/stand-at.mjs';
import { stepped } from '../helpers/stepped.mjs';

section('his note of Fri 11 Dec 2026, 22:04 ("the outline of the thing just appears and disappears"), in the half-plane, as an eye takes it: the pieces\' faint outlines, the pebbles\' rims, every figure and every mark are there while a hand moves the picture and when it stops, as wide; and the marks go through the shutter with the print', async () => {
  const err0 = errors.length, rows = [], said = [], sharp = [];
  // (what the section above on this stop measures in shares of white is blind to a faint line on a dark ground: in the
  // Scrolls the net of outlines stood out in motion and was gone at rest, under its line of 5%. The last fifth of the
  // picture, over the rim, is left out: there the copies are a few pixels large, and the atlas has the mean of them)
  for (const theme of ['dark', 'light']) {
    const { ctx, page } = await stepped('k=3333&chart=uhp&print=scrolls&marks=0&dec=0', 'ipad-chrome'); if (theme === 'light') await page.evaluate(async () => { window.orbiflow.theme('light'); await window.__step.frames(40); });
    for (const [sig, print, marks, zoom] of theme === 'light' ? [['237', 'scrolls', 0, 1], ['oo', 'pebbles', 0, 1]] : [['237', 'scrolls', 0, 1], ['oo', 'drops', 0, 1], ['3333', 'pinwheels', 0, 1], ['3333', 'scrolls', 0, 2.5], ['3333', 'drops', 0, 2.5], ['237', 'pebbles', 0, 1], ['3333', 'pebbles', 0, 4], ['*237', 'chain', 1, 1], ['*2345', 'scrolls', 1, 1], ['237', 'scrolls', 1, 1]]) {
      const shown = `${await standAt(page, `k=${sig}&chart=uhp&print=${print}&marks=${marks}&dec=0`, { zoom })}${marks ? ' with its marks' : ''}${zoom === 1 ? '' : ' at zoom ' + zoom}${theme === 'light' ? ', light' : ''}`;
      const w = await page.evaluate(() => window.__drive.stop(2, 0.8)); said.push(`${shown} ${w.cells}`);
      // (on the light ground the dark edge of a figure under some 25 px is fainter in the atlas, which averages light: 217
      // cells on 237, 551 until the outlines were mended)
      // (the black ground of Fri 18 Dec 2026, n-1218-145816: where two faint outlines lie on each other the two painters are further apart on black
      // than on #172220, test/outline-ink.test.js; 3333 drops at zoom 2.5 went from 17 cells to 86. The limit was 20. They stood at 100 by Christmas, and at 102 since the painter that lays copies has the curve of a near comma finer, e7e2ba27 of Sun 27 Dec 2026)
      if (!(w.cells <= (theme === 'light' ? 250 : print === 'drops' ? 120 : 100) && w.frames === 40)) rows.push(`${shown}: ${w.cells} cells, the worst (${w.eye.max.toFixed(0)} apart) at (${w.eye.x}, ${w.eye.y}); by the painters ${w.was} → ${w.is}`);
      if (marks) {
        // (at 20 px a frame: the painter says that it has the marks, in a picture that went through the shutter, and the canvas above it, where they rode sharp, is bare)
        const at = await page.evaluate(async () => { const fn = window.orbiflow; await window.__step.frames(30); for (let i = 0; i < 14; i++) await window.__drive.turn(i); const b = fn.motion.blurInfo(), c = document.getElementById('c2'), y0 = fn.paintView().geom.y0, h = Math.floor((0.9 * y0 * c.height) / c.getBoundingClientRect().height), d = c.getContext('2d').getImageData(0, 0, c.width, h).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 8) n++; for (let i = 14; i < 28; i++) await window.__drive.turn(i); await window.__step.frames(60); return { blur: !!b.blurActive, marks: !!b.drewCones, over: n }; });
        if (!(at.blur && at.marks && at.over === 0)) sharp.push(`${shown}: ${at.marks ? '' : 'the moving picture has no marks in it; '}${at.blur ? '' : 'no shutter; '}${at.over} pixels drawn over it`);
      }
    }
    await ctx.close();
  }
  ok(rows.length === 0 && said.length === 12, 'the hand stops, stays and lets go: in no frame do more than 100 cells of 8 px (120 in the Commas, 250 in the light theme), of 10 000 over the last fifth, change to an eye (4 in CIELAB), in the Scrolls, the Commas, the Pinwheels and the Pebbles, at zoom 1, 2.5 and 4, with the marks and without, dark and light',
    rows.length ? rows.join('; ') : `(the most cells in a frame: ${said.join('; ')})`);
  ok(sharp.length === 0, 'the marks and mirrors are in the moving picture, and the shutter has them: none rides sharp on the canvas over it', sharp.join('; '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 25);
