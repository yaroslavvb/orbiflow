import * as FRAMES from '../../lib/frames.mjs';
import { pick, contextOf } from '../../lib/devices.mjs';
import { section, emit, errors, ok, openBare } from '../harness.mjs';
import { cardLate } from '../helpers/card-late.mjs';
import { stepped } from '../helpers/stepped.mjs';

// Hub #316 (n-1211-112423) & #317 (n-1208-142309):
// 1. Pre-warmed sphere pipelines compile 0 programs on 632 -> *532 switch and across *532/442/332/2222/632 charts;
//    zooming 1 -> 8 on *532 allocates 0 textures/FBOs/renderbuffers mid-gesture.
// 2. Playing *532 Voronoi (chain) at deep zoom (z=3.5) and sweeping all 7 globe prints under Play on the laptop
//    produces zero GPU skips and zero work-overrun skips. By the check's own clock, on any machine: Play makes nothing on
//    the card, and a zoomed ball's finer patch is not painted anew for each picture, which is what cost the 24 skips
//    there were (14.6 ms a picture on the mini's card for 8.7). And by the machine's, where its card has the time.
section('his notes of Tue 8 Dec and Fri 11 Dec 2026 (n-1208-142309, n-1211-112423): globe switch warms shaders ahead, zooming allocates no targets mid-gesture, and *532 Play sweeps without GPU or work-overrun skips', async () => {
  const err0 = errors.length;

  // Part 1: 632 -> *532 switch, peer orbifolds & charts, and zoom 1 -> 8 allocation check
  {
    const { ctx, page } = await stepped('k=632&print=chain&marks=1', 'ipad-chrome');
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
    try {
      await page.evaluate(async () => {
        await window.__step.frames(80);
        await window.__step.breathe();
        await window.__step.made();      // (what one press can bring, begun in these frames)
        window.__made.take();
      });

      const sw = await page.evaluate(async () => {
        location.hash = 'k=*532&print=chain&marks=1';
        await window.__step.breathe();
        await window.__step.frames(1);
        const f0 = window.__made.take();
        await window.__step.frames(47);
        await window.__step.made();
        const rest = window.__made.take();
        return { f0, rest };
      });
      ok(sw.f0.programs === 0, 'switching 632 -> *532 compiles 0 GL programs on the switch frame',
        `f0=${JSON.stringify(sw.f0)} rest=${JSON.stringify(sw.rest)}`);

      const t1 = await FRAMES.turnRead(page, cdp);
      await page.evaluate(() => window.__step.frames(60));
      const t2 = await FRAMES.turnRead(page, cdp);
      const top1 = Math.max(...t1.ms), top2 = Math.max(...t2.ms);
      ok(t1.programs === 0 && t1.textures === 0 && top1 - top2 <= 8,
        'first turn after 632 -> *532 switch creates 0 textures/programs and stays within 8 ms of second turn',
        `turn1=${top1.toFixed(1)}ms tex=${t1.textures} prog=${t1.programs} turn2=${top2.toFixed(1)}ms`);

      const zSweep = await page.evaluate(async () => {
        const S = window.__step, fn = window.orbiflow;
        window.__made.take();
        let textures = 0, mb = 0, programs = 0;
        for (let i = 0; i < 110; i++) {
          await S.frame(() => {
            const c = document.getElementById('c2'), r = c.getBoundingClientRect();
            c.dispatchEvent(new WheelEvent('wheel', {
              bubbles: true, cancelable: true, deltaY: -3, deltaMode: 0, ctrlKey: true,
              clientX: r.left + r.width / 2, clientY: r.top + r.height / 2,
            }));
          });
          const m = window.__made.take();
          textures += m.textures || 0;
          mb += m.mb || 0;
          programs += m.programs || 0;
        }
        return { endZ: +fn.state().zoom.toFixed(2), textures, mb: +mb.toFixed(2), programs };
      });
      ok(zSweep.endZ >= 7.5 && zSweep.textures === 0 && zSweep.mb === 0 && zSweep.programs === 0,
        'zooming *532 1 -> 8 allocates 0 textures, 0 MB targets, and 0 programs mid-gesture',
        JSON.stringify(zSweep));

      const chartBad = [];
      for (const [label, cmd] of [
        ['*532 stereo', 'window.orbiflow.setChart("stereo")'],
        ['*532 peirce', 'window.orbiflow.setChart("peirce")'],
        ['442', 'location.hash = "k=442&print=chain&marks=1"'],
        ['332 globe', 'location.hash = "k=332&print=chain&marks=1"'],
        ['2222', 'location.hash = "k=2222&print=chain&marks=1"'],
        ['632 disc', 'location.hash = "k=632&print=chain&marks=1"'],
      ]) {
        await page.evaluate(async (c) => {
          eval(c);
          await window.__step.breathe();
          await window.__step.frames(48);
          await window.__step.made();
          window.__made.take();
        }, cmd);
        const t = await FRAMES.turnRead(page, cdp);
        if (t.programs || t.textures) chartBad.push(`${label}: prog=${t.programs} tex=${t.textures}`);
      }
      ok(chartBad.length === 0, 'peer orbifolds and charts (*532 stereo/peirce, 442, 332, 2222, 632) turn warm with 0 programs/textures',
        chartBad.join('; ') || 'all clean');
    } finally {
      await ctx.close();
    }
  }

  // Part 2: Play on *532 Voronoi (z=3.5 + z=1) and all 8 globe prints at laptop size
  const laptop = pick('laptop')[0];
  const playCases = [
    ['chain z=3.5', 'k=*532&print=chain&z=3.5&rate=4', 2000],
    ['chain z=1', 'k=*532&print=chain&rate=4', 1200],
    ['scrolls', 'k=*532&print=scrolls&rate=4', 1200],
    ['clocks', 'k=*532&print=clocks&rate=4', 1200],
    ['weave', 'k=*532&print=weave&rate=4', 1200],
    ['pebbles', 'k=*532&print=pebbles&rate=4', 1200],
    ['drops', 'k=*532&print=drops&rate=4', 1200],
    ['waves', 'k=*532&print=waves&rate=4', 1200],
    ['fields', 'k=*532&print=fields&rate=4', 1200],
  ];

  // (a) what Play makes on the card, in forty pictures of each. (A picture that is painted anew has its smaller copies made
  // anew too: chain at z=3.5 makes them 4 times, the prints that move by themselves 10 to 12 times, the others never. With the
  // patch painted anew for every picture, as until Wed 16 Dec 2026, 40 times)
  {
    const MOST = 20, anew = [], notes = [];
    const countMips = () => { const P = WebGL2RenderingContext.prototype, own = P.generateMipmap; window.__mips = 0; P.generateMipmap = function (...a) { window.__mips++; return own.apply(this, a); }; };
    for (const [label, hash] of playCases) {
      const { ctx, page } = await stepped(hash, 'laptop', [countMips]);
      const r = await page.evaluate(async () => {
        const S = window.__step;
        window.orbiflow.goOn(true);
        await S.frames(30);
        window.__made.take(); window.__mips = 0;
        await S.frames(40);
        return { ...window.__made.take(), mips: window.__mips, on: !!window.orbiflow.play() };
      });
      await ctx.close();
      const said = `${label}: ${r.programs} programs, ${r.textures} textures, ${r.mb.toFixed(1)} MB, painted anew ${r.mips} times`;
      notes.push(said);
      if (!r.on || r.programs || r.textures || r.mb || r.mips > MOST) anew.push(said + (r.on ? '' : ', and Play did not go on'));
    }
    ok(!anew.length, 'under Play *532 makes no program and no texture at z=3.5 nor in any of the 8 globe prints, and paints nothing anew for every picture', `(${(anew.length ? anew : notes).join('; ')})`);
  }

  // (b) and what the page counts by the machine's own clock. A print that the card was late with is asked once more, and
  // that the card has the time for it is seen by a canvas of the check's own in between (card-late.mjs).
  {
    const bad = [], notes = [], busy = [];
    const { ctx, page } = await openBare(contextOf(laptop), playCases[0][1] + '&play=1&perf=1');
    const played = async (label, hash, waitMs) => {
      await page.evaluate((h) => { location.hash = h; }, hash + '&play=1&perf=1');
      await page.waitForTimeout(500);
      await page.evaluate(() => { window.orbiflow?.sync?.reset?.(); });
      await page.waitForTimeout(waitMs);
      const s = await page.evaluate(() => window.orbiflow?.sync?.get?.()), c = s?.causeCounts || {}, r = { frames: s?.frames || 0, gpu: c.gpu || 0, over: c['work-overrun'] || 0 };
      return { ...r, fine: r.frames >= 30 && !r.gpu && !r.over, said: `${label}: frames=${r.frames} gpu=${r.gpu} over=${r.over} worst=${s?.worstMs?.toFixed?.(1) ?? '?'}` };
    };
    try {
      for (const one of playCases) {
        let r = await played(...one);
        if (!r.fine) {
          await page.evaluate(() => { location.hash = 'k=2222&print=chain'; });      // (a picture that stands still meanwhile)
          await page.waitForTimeout(600);
          const card = await cardLate(laptop);
          if (card.busy) { busy.push(`${one[0]} ${card.late} of ${card.of} at ${card.fps} frames a second`); notes.push(r.said); continue; }
          r = await played(...one);
        }
        notes.push(r.said);
        if (!r.fine) bad.push(r.said);
      }
    } finally {
      await ctx.close();
    }
    const what = '*532 Play at laptop size runs with 0 GPU skips and 0 work-overrun skips at z=3.5 and across all 7 globe prints';
    if (!bad.length && busy.length) emit(`n/a  ${what}  ${notes.join(' | ')}  (not judged: beside these a canvas that a free card fills in half a picture's time came late as well: ${busy.join(', ')})`);
    else ok(!bad.length, what, (bad.length ? bad : notes).join(bad.length ? '; ' : ' | '));
  }

  ok(errors.length === err0, 'no page or console errors during sphere switch/zoom/Play sweep', errors.slice(err0, err0 + 3).join(' | '));
}, 45);
