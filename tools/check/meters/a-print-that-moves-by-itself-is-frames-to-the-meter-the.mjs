import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';

// ---- A print that moves by itself is frames to the meter ----
// The Clocks' hands, and Draw's wheels and balls, move with no hand on the page, in a loop of the print's own. That
// loop asked the browser for its frames itself and told no meter of them: a minute of the Clocks at rest was no
// frame to the top line and none to the telemetry, so a print that was slow by itself could not be found there. It
// was mended for the Clocks on Mon 14 Dec 2026 (the telemetry's reading mr-06, commit 504503a). Draw's loop had been
// written from the Clocks' the day before, with the same hole, and is wired the same way. The class is the prints
// with a loop of their own (test/pacer-beats.test.js lists the files that ask the browser for frames): the Clocks
// and Draw, each on a hyperbolic surface, a flat one and a sphere. The count read here is the meter's own, of the
// times between the pattern's pictures (latency.js, byStream).
section('A print that moves by itself is frames to the meter: the Clocks\' hands and a wheel of Draw\'s are counted while no hand is on the page, a drawing in which nothing moves is not, and a print that is held ends the count', async () => {
  const err0 = errors.length;
  const [laptop] = pickDevices('laptop');
  const wrong = [], said = [];
  // (how many of the pattern's pictures the meter counted over so many of the browser's frames: read in the page, at
  //  the first of them and at the last, so that no frame goes by between the reading and the count)
  const over = (P, frames) => P.evaluate((k) => new Promise((done) => {
    const count = () => window.orbiflow.latency.get().byStream.pattern;
    let a = -1;
    const step = () => { if (a < 0) a = count(); if (--k < 0) done(count() - a); else requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }), frames);
  const held = (P) => P.evaluate(() => !!window.orbiflow.state().printPaused);
  for (const sig of ['*237', '*632', '*532']) {
    for (const print of ['clocks', 'draw']) {
      const { ctx, page: P } = await openBare(contextOf(laptop), `k=${encodeURIComponent(sig)}&print=${print}&marks=0`);
      let still = null, things = null;
      if (print === 'draw') {
        await P.waitForFunction(() => { const d = window.orbiflow && window.orbiflow.draw && window.orbiflow.draw(); return d && d.on && d.ui && d.ui.sig; }, null, { timeout: 30000 });
        await rest(P);
        const mid = await P.evaluate(() => { const r = document.getElementById('c2').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
        const moving = () => P.evaluate(() => window.orbiflow.drawDo('items').filter((x) => ['wheel', 'cannon', 'pulse'].includes(x.type)).length);
        // One line and nothing that moves: the picture is drawn once and left.
        await P.evaluate(() => { window.orbiflow.drawDo('clear'); window.orbiflow.drawDo('tool', 'pen'); });
        await P.mouse.move(mid[0] - 60, mid[1] - 40); await P.mouse.down(); await waitFrames(P, 2);
        for (let i = 1; i <= 6; i++) { await P.mouse.move(mid[0] - 60 + 20 * i, mid[1] - 40 + 9 * i); await waitFrames(P, 1); }
        await P.mouse.up();
        await rest(P); await waitFrames(P, 8);
        things = await moving();
        still = await over(P, 60);
        // A wheel, stood by a press and a short drag: it turns from then on.
        await P.evaluate(() => window.orbiflow.drawDo('tool', 'wheel'));
        await P.mouse.move(mid[0] + 50, mid[1] + 30); await P.mouse.down(); await waitFrames(P, 2);
        for (let i = 1; i <= 6; i++) { await P.mouse.move(mid[0] + 50 + 5 * i, mid[1] + 30 + 3 * i); await waitFrames(P, 1); }
        await P.mouse.up();
        await rest(P); await waitFrames(P, 8);
        things = [things, await moving()];
      } else {
        await P.waitForFunction(() => Number.isFinite(window.orbiflow.clocks().t), null, { timeout: 30000 });
        await rest(P); await waitFrames(P, 8);
      }
      const running = await over(P, 90);
      await P.keyboard.press('Space'); await waitFrames(P, 6);
      const stopped = [await held(P), await over(P, 60)];
      // (Space lets a held print go as it held it, and Play leaves it as it is: since Wed 16 Dec 2026 the print has a key of
      // its own beside Play's, and Space is that key's. Until then Play let it go)
      await P.keyboard.press('Space');
      await rest(P); await waitFrames(P, 8);
      const again = [await held(P), await over(P, 60)];
      const name = `${sig} ${print === 'clocks' ? 'the Clocks' : 'Draw'}`;
      // (a picture in each of the browser's frames, and never two: 90 frames have 90 times between them, and a frame the
      //  pacer passes over on a loaded machine is one fewer. One count more than none is left to the frame in which a
      //  print stops)
      if (!(running >= 60 && running <= 91 && stopped[0] && stopped[1] <= 1 && !again[0] && again[1] >= 40 && again[1] <= 61)) wrong.push(`${name}: ${running} pictures counted in 90 frames of its own motion; held (${stopped[0] ? 'held' : 'NOT held'}) ${stopped[1]} in 60; let go (${again[0] ? 'STILL held' : 'running'}) ${again[1]} in 60`);
      if (print === 'draw' && !(things[0] === 0 && things[1] === 1 && still <= 1)) wrong.push(`${name}: with ${things[0]} things that move the meter counted ${still} pictures in 60 frames of a picture that stood (a wheel stood then: ${things[1]})`);
      said.push(`${name}: ${running} of 90${print === 'draw' ? `, ${still} of 60 with one line and no wheel` : ''}, ${stopped[1]} of 60 held, ${again[1]} of 60 let go`);
      await ctx.close();
    }
  }
  ok(wrong.length === 0, 'on a hyperbolic surface, a flat one and a sphere, the meter counts the pictures the Clocks and a wheel of Draw\'s make by themselves, none of a drawing in which nothing moves, none while the print is held, and counts again when it is let go',
    wrong.length ? wrong.join('; ') : said.join('; '));
  ok(errors.length === err0, 'and nothing is logged', errors.slice(err0, err0 + 3).join(' | '));
}, 5);
