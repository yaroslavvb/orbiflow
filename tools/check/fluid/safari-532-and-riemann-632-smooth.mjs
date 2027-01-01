import { contextOf, pick } from '../../lib/devices.mjs';
import { section, emit, errors, ok, openBare } from '../harness.mjs';
import { cardLate } from '../helpers/card-late.mjs';
import { frameClock } from '../helpers/frame-clock.mjs';
import { stepped } from '../helpers/stepped.mjs';

// ---- n-1212-194413 ("Smooth *532's Jets under Play in Safari on his MacBook; they skip a lot")
// and n-1213-160748 ("Stutter on the M5: Riemann's sphere zoomed (632)", ep 15013):
// 1. After rest warmup, *532 Jets Play x8 on globe and Peirce across laptop and iPad produces 0 lazy shader links / texture allocations and 0 pops.
// 2. Zoomed Riemann Jets (632 ep-15013 translated plane, 442, *2222, 333) place zoomGL at the displayed plane center, keep settled ppt <= 1.50 (sharp), and sustain wheel pans cleanly.
section('his notes of Fri 12 Dec (n-1212-194413) and Sat 13 Dec 2026 (n-1213-160748): *532 Jets Play x8 warms at rest without Play waits, and zoomed Riemann 632/442/*2222/333 Jets stay sharp and smooth', async () => {
  const err0 = errors.length;
  const ep15013Hash = 'k=632&chart=riemann&print=jets&tc=c6.1.2_t6.1.2&v=-5.9910369_-12.4696199_0&ball=-0.7756839_0.2659672_0.2174515_0.529425&z=1.663&theme=dark';

  // 0. Run live laptop wheel-pan check first on a clean solo browser before stepped contexts accumulate SwiftShader load.
  //    (The view takes the mini's card 17 ms a picture where nothing moves it, so what is lost under the wheel there goes by
  //    what else the card has to do: 3 pictures on a free one, 10 beside other lanes' browsers. Where they are too many the
  //    card is asked whether it has the time, card-late.mjs, and with that seen the hand pans once more. What keeps a picture
  //    under the wheel cheap is asked by the check's own clock, below. And so is the machine's frame clock, frame-clock.mjs: on
  //    an M5 beside other sessions' runs 9 to 16 pictures of 43 were handed over 5.5 to 8 ms after their frame's time, where a
  //    blank page's frames began 4.8 ms late and none of the page's own work was over its time. Where a picture's work is, or the card's own time over more than eight of them, that is the page's, whatever the clock does:
  //    work of 20 ms in each picture of the hand was told as 1 and 11 of 12)
  {
    const laptop = pick('laptop')[0];
    const panned = async () => {
      const { ctx, page } = await openBare(contextOf(laptop), ep15013Hash);
      try {
        await page.waitForFunction(() => {
          const f = window.orbiflow?.fidelity?.get?.();
          return window.orbiflow?.fluid?.()?.zoomActive && f?.childBlend > 0.98 && f?.ppt <= 1.5 && f?.grade === 'sharp';
        }, null, { timeout: 8000 });
        await page.waitForTimeout(300);
        return await page.evaluate(async () => {
          const O = window.orbiflow, c = document.getElementById('c2'), b = c.getBoundingClientRect();
          O.sync.reset();
          O.fidelity.reset();
          for (let i = 0; i < 12; i++) {
            c.dispatchEvent(new WheelEvent('wheel', {
              bubbles: true, cancelable: true, deltaY: -45, deltaMode: 0,
              clientX: b.left + b.width * 0.5, clientY: b.top + b.height * 0.5,
            }));
            await new Promise((res) => requestAnimationFrame(() => setTimeout(res, 0)));
          }
          const t0 = performance.now();
          while (performance.now() - t0 < 2500) {
            const f = O.fidelity.get();
            if (f.grade === 'sharp' && f.ppt <= 1.5 && performance.now() - t0 >= 500) break;
            await new Promise((res) => setTimeout(res, 100));
          }
          const sy = O.sync.get(), fid = O.fidelity.get();
          return { skips: sy.skips, over: sy.causeCounts?.['work-overrun'] || 0, gpu: sy.causeCounts?.gpu || 0, frames: sy.frames, pops: fid.events.length, events: fid.events.slice(0, 2), grade: fid.grade, ppt: fid.ppt };
        });
      } finally {
        await ctx.close();
      }
    };
    const inTime = (r) => r.over === 0 && r.skips <= 8;
    let r = await panned(), card = null, clock = null;
    if (!inTime(r)) { card = await cardLate(laptop); if (!card.busy) r = await panned(); }
    if (!inTime(r) && r.over === 0 && r.gpu <= 8 && !card.busy) clock = await frameClock();
    ok(r.pops === 0 && r.frames >= 15 && r.grade === 'sharp' && r.ppt <= 1.50, 'Zoomed 632 ep-15013 live wheel pan has 0 pops and settles sharp on laptop', JSON.stringify(r));
    const what = 'Zoomed 632 ep-15013 live wheel pan sustains bounded skips (<= 8) and 0 work-overruns on laptop';
    if (clock?.late) emit(`n/a  ${what}  ${JSON.stringify(r)}  (not judged: ${clock.why})`);
    else if (!inTime(r) && card?.busy) emit(`n/a  ${what}  ${JSON.stringify(r)}  (not judged: a canvas that a free card fills in half a picture's time came late here too, ${card.late} times in ${card.of} at ${card.fps} frames a second)`);
    else ok(inTime(r), what, JSON.stringify(r));
  }

  // 1. *532 Play x8 cold-wait sweep across charts, themes, and desktop/tablet sizes
  const badPlay = [];
  for (const [dev, chart, theme, rest] of [
    ['laptop', 'globe', 'dark', 12],
    ['laptop', 'peirce', 'dark', 12],
    ['laptop', 'peirce', 'light', 12],
    ['ipad-chrome', 'globe', 'dark', 30],
    ['ipad-chrome', 'peirce', 'dark', 30],
    ['ipad-chrome', 'peirce', 'light', 30],
  ]) {
    const { ctx, page } = await stepped(`k=*532&print=jets&chart=${chart}&tc=c5.1.2_t5.1.2&rate=8&theme=${theme}`, dev);
    await page.addInitScript(() => {});
    const res = await page.evaluate(async (restFrames) => {
      const S = window.__step, O = window.orbiflow;
      const P = WebGL2RenderingContext.prototype;
      const origLink = P.linkProgram, origTex = P.texImage2D;
      let on = false;
      const waits = [];
      P.linkProgram = function (...a) { if (on) waits.push('prog'); return origLink.apply(this, a); };
      P.texImage2D = function (...a) { if (on && a.length >= 9 && a[3] * a[4] > 60000) waits.push(`tex:${a[3]}x${a[4]}`); return origTex.apply(this, a); };
      try {
        await S.frames(restFrames);
        O.fidelity.reset();
        on = true;
        O.goOn(true);
        for (let i = 0; i < 24; i++) await S.frame();
        on = false;
        O.goOn(false);
        await S.frames(26);      // (a picture that moves is judged with those after it, or 400 ms later)
        const fid = O.fidelity.get();
        return { waits, pops: fid.events.length };
      } finally {
        P.linkProgram = origLink;
        P.texImage2D = origTex;
      }
    }, rest);
    await ctx.close();
    if (res.waits.length > 0 || res.pops > 0) badPlay.push(`${dev} ${chart} ${theme}: ${JSON.stringify(res)}`);
  }
  ok(badPlay.length === 0,
    '*532 Jets Play x8 after rest warmup allocates no programs or child FBOs during Play across globe/Peirce and laptop/iPad',
    badPlay.length ? badPlay.join(' | ') : '6 views clean (0 waits, 0 pops)');

  // 2. Zoomed Riemann Jets sharpness sweep across 632 (ep-15013), 442, *2222, and 333 (dark + light)
  const badZoom = [];
  const summary = [];
  for (const [label, hash, maxPpt] of [
    ['632-tc-1.66-dark', 'k=632&chart=riemann&print=jets&tc=c6.1.2_t6.1.2&v=-5.9910369_-12.4696199_0&ball=-0.7756839_0.2659672_0.2174515_0.529425&z=1.663&theme=dark', 1.50],
    ['632-tc-1.66-light', 'k=632&chart=riemann&print=jets&tc=c6.1.2_t6.1.2&v=-5.9910369_-12.4696199_0&ball=-0.7756839_0.2659672_0.2174515_0.529425&z=1.663&theme=light', 1.50],
    ['632-tc-3.0-dark', 'k=632&chart=riemann&print=jets&tc=c6.1.2_t6.1.2&v=-5.9910369_-12.4696199_0&ball=-0.7756839_0.2659672_0.2174515_0.529425&z=3.0&theme=dark', 1.50],
    ['442-1.82-dark', 'k=442&chart=riemann&print=jets&ball=0.9585849_0.2845909_-0.0013655_0.0110099&z=1.823&theme=dark', 1.50],
    ['*2222-2.0-dark', 'k=*2222&chart=riemann&print=jets&z=2.0&theme=dark', 1.50],
    ['333-2.0-dark', 'k=333&chart=riemann&print=jets&z=2.0&theme=dark', 1.50],
    ['333-8.0-dark', 'k=333&chart=riemann&print=jets&z=8.0&theme=dark', 1.50],
  ]) {
    const { ctx, page } = await stepped(hash, 'laptop');
    const r = await page.evaluate(async () => {
      const S = window.__step, O = window.orbiflow;
      await S.frames(40);
      await S.breathe();
      await S.frames(20);
      O.fidelity.reset();
      await S.frames(12);
      const f = O.fidelity.get(), fl = O.fluid();
      return { zoomActive: fl.zoomActive, ppt: f.ppt, grade: f.grade, span: fl.zoomSpan };
    });
    await ctx.close();
    summary.push(`${label}=${r.ppt.toFixed(2)}(${r.grade})`);
    if (!r.zoomActive || !(r.ppt <= maxPpt) || r.grade === 'blurry') {
      badZoom.push(`${label}: ${JSON.stringify(r)}`);
    }
  }
  ok(badZoom.length === 0,
    'Zoomed Riemann Jets stay sharp (ppt <= 1.50, not blurry) across 632 ep-15013, 442, *2222, and 333',
    badZoom.length ? badZoom.join(' | ') : summary.join(', '));

  // 3. Zoomed Riemann 632 (ep-15013) stepped wheel-pan smoothness: 0 pops, 0 ghosts, shutter covered, and settled sharpness
  {
    const { ctx, page } = await stepped(ep15013Hash, 'laptop');
    try {
      const r = await page.evaluate(async () => {
        const S = window.__step, O = window.orbiflow, c = document.getElementById('c2'), b = c.getBoundingClientRect();
        await S.frames(40);
        await S.breathe();
        await S.frames(20);
        O.fidelity.reset();
        // (sheet: the texels that the frame's one sharp picture was painted with, from which the moments are read)
        let moving = 0, covered = 0, sheet = 0, most = 0;
        for (const dy of [-80, -160]) {
          for (let i = 0; i < 8; i++) {
            await S.frame(() => c.dispatchEvent(new WheelEvent('wheel', {
              bubbles: true, cancelable: true, deltaY: dy, deltaMode: 0,
              clientX: b.left + b.width * 0.5, clientY: b.top + b.height * 0.5,
            })));
            const taps = O.fluid()?.flowTaps;
            if ((taps?.tentTravel || 0) > 1.5) {
              moving++;
              if ((taps?.total || 0) > 1) covered++;
              if ((taps?.sheet || 0) > 0) sheet++;
              most = Math.max(most, (taps?.sheet || 0) / (c.width * c.height));
            }
          }
        }
        await S.frames(25);
        const f = O.fidelity.get(), fl = O.fluid();
        return {
          pops: f.events.length,
          ghosts: f.ghost.ghostFrames,
          moving,
          covered,
          sheet,
          most: +most.toFixed(3),
          zoomActive: fl.zoomActive,
          ppt: f.ppt,
          grade: f.grade,
        };
      });
      ok(r.pops === 0 && r.moving >= 12 && r.covered >= r.moving - 1 && r.sheet > 0 && r.ghosts < r.moving / 2 && r.zoomActive && r.ppt <= 1.50 && r.grade !== 'blurry',
        'Zoomed 632 ep-15013 wheel pans (moderate + fast) sustain 0 pops, sheet shutter coverage, low ghosting, and settle sharp',
        JSON.stringify(r));
      // (what made the pan smooth on Wed 16 Dec 2026, and it can be counted: at most 0.32 of the picture's own pixels, where the
      //  sheet had 0.92 to 1.14 of them until then. By the clock the two cannot be told apart beside other browsers' work: on
      //  the mini a picture under the wheel took 0.5 to 1.6 times one at rest, and with the large sheet 1.0 to 2.0 times)
      ok(r.moving >= 12 && r.most > 0 && r.most <= 0.5, 'and what they are drawn from is painted with half of the picture\'s own pixels at the most', `(${r.most} of them)`);
    } finally {
      await ctx.close();
    }
  }

  ok(errors.length === err0, 'no errors logged across *532 Play and zoomed Riemann sweeps', errors.slice(err0, err0 + 4).join(' | '));
}, 45, { solo: true });
